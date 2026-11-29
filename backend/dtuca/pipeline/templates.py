"""Starter templates (SHR-05a): draft them from the catalogue, list them, approve them.

``python -m dtuca.pipeline templates draft --start-year 2027`` builds a draft first-year plan per
BSc programme from the current release (``dtuca.domain.starter`` picks and places the courses) and
stores it as an unreviewed ``plan`` row (``template_kind='starter'``, no owner, ADR-005). Nothing
unreviewed is ever listed or served: a human reads the printed report, fixes what is off, and runs
``templates review --id <id> --approve``.

The study-line *category* of a course ("Polytechnical foundation (BSc), <programme>" or "Programme
specific course (BSc), <programme>") is dropped when the pipeline normalises a course page into
``course_study_line``, so it is read again from the raw store pages of the release's newest year
(``--raw-store``), with the same vocabulary the pipeline used. Re-running replaces a programme's
unreviewed draft in place (same id) and never touches a reviewed one.
"""

import re
from dataclasses import dataclass
from urllib.parse import urlsplit
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import Snapshot, current_release_id, load_data
from dtuca.db.models import Plan, PlanItem
from dtuca.domain.codes import normalise_code
from dtuca.domain.plan import CourseInfo
from dtuca.domain.starter import Candidate, Draft, draft_first_year
from dtuca.domain.terms import Period, Term, parse_academic_year
from dtuca.pipeline import vocabulary
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.fetch.sources import classify
from dtuca.pipeline.normalise.offering import make_vocabulary, study_line_row, vocab_key
from dtuca.pipeline.records import CourseRecord
from dtuca.tools.plans import course_info

STARTER = "starter"
_FOUNDATION = re.compile(r"^polytechnical foundation \(bsc\),")
_PROGRAMME = re.compile(r"^programme[ -]specific course \(bsc\),")
DESCRIPTION = (
    "First-year starter plan for {name} (BSc), drafted from the course catalogue. Check it against "
    "the study regulations on sdb.dtu.dk. Items marked suggested are electives to swap for your "
    "own pick."
)


class TemplateError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class DraftResult:
    programme_code: str
    programme_name: str
    template_id: UUID | None  # None on a dry run or when a reviewed template was kept
    action: str  # created | replaced | kept_reviewed | dry_run
    draft: Draft
    candidates: int


def categories(store: RawStore, year: str, vocab: dict[str, str]) -> dict[str, dict[str, bool]]:
    """``{BSc programme code: {course code: is polytechnical foundation}}`` from the raw pages of
    ``year`` (an academic year like ``2026-2027``). Other categories are not first-year material."""
    out: dict[str, dict[str, bool]] = {}
    for doc in store.iter_latest():
        found = classify(doc.url)
        segs = [s for s in urlsplit(doc.url).path.split("/") if s]
        if found is None or found[0] != "info" or segs[1] != year or doc.status >= 400:
            continue
        record = found[1](doc.text()).record
        if not isinstance(record, CourseRecord):
            continue
        code = normalise_code(segs[2]) or normalise_code(record.code)
        for raw in record.study_lines or []:
            key = vocab_key(raw)
            canonical = vocab.get(key)
            if not code or not canonical or not canonical.startswith("BSc, "):
                continue
            foundation = bool(_FOUNDATION.match(key))
            if foundation or _PROGRAMME.match(key):
                out.setdefault(study_line_row(canonical)["code"], {})[code] = foundation
    return out


def _view(snap: Snapshot, codes: list[str]) -> dict[str, CourseInfo]:
    view = {c: course_info(snap.latest[c]) for c in codes if c in snap.latest}
    for info in list(view.values()):  # prerequisites outside the pool, so a missing one shows
        for group in info.prereqs:
            view.update({c: course_info(snap.latest[c]) for c in group.codes if c in snap.latest})
    return view


def draft_all(
    session: Session,
    store: RawStore,
    start_year: int,
    *,
    programmes: list[str] | None = None,
    dry_run: bool = False,
) -> tuple[int, str, list[DraftResult]]:
    """Draft every BSc programme (or ``programmes``); returns release id, the catalogue year the
    courses come from, and one result per programme."""
    release = current_release_id(session)
    if release is None:
        raise TemplateError("no release is published: run the pipeline first")
    snap = Snapshot.build(load_data(session, release))
    years = {o.academic_year for o in snap.data.offerings if parse_academic_year(o.academic_year)}
    year = max(years, key=lambda y: parse_academic_year(y) or 0)
    by_programme = categories(store, year, make_vocabulary(vocabulary.load(session)))
    if not by_programme:
        raise TemplateError(
            f"the raw store has no {year} course pages with BSc study lines (--raw-store?)"
        )
    # Electives to fill a short semester: courses of other programmes that need nothing before them.
    popular = {
        c: float(snap.rows[c].students_per_term or 0)
        for members in by_programme.values()
        for c in members
        if c in snap.current and not snap.latest[c].prereqs
    }
    results: list[DraftResult] = []
    for code, members in sorted(by_programme.items()):
        if programmes and code not in programmes:
            continue
        name = snap.study_lines[code].name if code in snap.study_lines else code
        pool = [
            Candidate(
                c,
                foundation,
                snap.latest[c].span_periods or 1,
                float(snap.rows[c].students_per_term or 0),
            )
            for c, foundation in sorted(members.items())
            if c in snap.current
        ]
        electives = [
            Candidate(c, False, snap.latest[c].span_periods or 1, p)
            for c, p in sorted(popular.items())
            if c not in members
        ]
        view = _view(snap, [c.code for c in (*pool, *electives)])
        draft = draft_first_year(pool, view, start_year, electives)
        existing = session.scalar(
            select(Plan).where(
                Plan.template_kind == STARTER,
                Plan.programme_code == code,
                Plan.start_term == str(Term(start_year, Period.AUTUMN)),
            )
        )
        if dry_run:
            action, template_id = "dry_run", None
        elif existing is not None and existing.reviewed:
            action, template_id = "kept_reviewed", None
        else:
            plan = _store(session, existing, code, name, start_year, release, draft)
            action = "created" if existing is None else "replaced"
            template_id = plan.id
        results.append(DraftResult(code, name, template_id, action, draft, len(pool)))
    session.commit()
    return release, year, results


def _store(
    session: Session,
    existing: Plan | None,
    code: str,
    name: str,
    start_year: int,
    release: int,
    draft: Draft,
) -> Plan:
    plan = existing or Plan(template_kind=STARTER, visibility="public")
    plan.title = f"{name} (BSc): first year, autumn {start_year}"
    plan.description = DESCRIPTION.format(name=name)
    plan.programme_code = code
    plan.start_term = str(Term(start_year, Period.AUTUMN))
    plan.tags = ["first-year"]
    plan.reviewed = False
    plan.source_release_id = release
    if existing is None:
        session.add(plan)
    else:
        session.execute(delete(PlanItem).where(PlanItem.plan_id == plan.id))
    session.flush()
    session.add_all(
        PlanItem(
            plan_id=plan.id,
            item_id=f"i{n}",
            course_code=i.code,
            start_term=str(i.start_term),
            span_periods=i.span_periods,
            suggested=i.suggested,
            position=n,
        )
        for n, i in enumerate(draft.items, start=1)
    )
    return plan


def set_reviewed(session: Session, template_id: UUID, approved: bool) -> Plan:
    plan = session.get(Plan, template_id)
    if plan is None or plan.template_kind is None:
        raise TemplateError(f"no template with id {template_id}")
    plan.reviewed = approved
    session.commit()
    return plan


def all_templates(session: Session) -> list[Plan]:
    return list(
        session.scalars(
            select(Plan)
            .where(Plan.template_kind.is_not(None))
            .order_by(Plan.programme_code, Plan.start_term)
        )
    )


def format_report(
    release: int, year: str, results: list[DraftResult], start_year: int
) -> list[str]:
    """What a reviewer reads: per programme the courses per semester, ECTS and what to check."""
    lines = [
        f"Draft starter templates for autumn {start_year}, from release {release} "
        f"(catalogue year {year}). Unreviewed: nothing is served until approved.",
        "",
    ]
    for r in results:
        d = r.draft
        flags = []
        if not d.balanced:
            flags.append("ECTS per semester outside 27.5-32.5")
        if sum(1 for i in d.items if not i.suggested) < 4:
            flags.append("thin: fewer than 4 core courses")
        if any(i.severity.value == "error" for i in d.issues):
            flags.append("errors remain")
        ids = str(r.template_id) if r.template_id else f"({r.action})"
        lines.append(
            f"{r.programme_name}  [{r.programme_code}]  {ids}  "
            f"autumn {d.ects_by_semester[0]:g} ECTS, spring {d.ects_by_semester[1]:g} ECTS"
            + (f"  CHECK: {'; '.join(flags)}" if flags else "")
        )
        for i in d.items:
            lines.append(f"    {i.start_term}  {i.code}{'  (suggested)' if i.suggested else ''}")
        shown = [f"{c} ({why})" for c, why in sorted(d.left_out.items())][:8]
        lines.append(
            f"    {r.candidates} candidates, left out: {len(d.left_out)}"
            + (f" e.g. {', '.join(shown)}" if shown else "")
        )
        remaining = [i for i in d.issues if i.severity.value != "info"]
        lines += [f"    note: {i.message}" for i in remaining[:5]]
    placed = sum(1 for r in results if r.draft.items)
    lines += [
        "",
        f"{len(results)} programmes drafted, {placed} with courses, "
        f"{sum(1 for r in results if r.draft.balanced)} balanced.",
    ]
    return lines
