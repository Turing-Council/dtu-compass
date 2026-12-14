"""Does a course fit a plan? (SRCH-04, PLAN-07; 02-architecture §5.1.)

The glue between a snapshot and ``dtuca.domain.plan.PlanIndex``: ``course_info`` turns a latest
offering into what the plan checks need, and ``PlanFit`` answers "which of these terms could this
course start in, with its mandatory prerequisites met?" for the courses of a search. Pure given the
snapshot and the plan.
"""

import hashlib
from collections import defaultdict
from collections.abc import Sequence

from dtuca.catalogue.snapshot import Offering, Snapshot
from dtuca.domain.plan import CourseInfo, Plan, PlanIndex
from dtuca.domain.prereqs import PrereqGroup, PrereqKind
from dtuca.domain.terms import Period, Term


def course_info(o: Offering) -> CourseInfo:
    groups: dict[int, list[str]] = defaultdict(list)
    kinds: dict[int, PrereqKind] = {}
    for p in o.prereqs:
        groups[p.group_id].append(p.from_code)
        kinds[p.group_id] = (
            PrereqKind.MANDATORY if p.kind == "mandatory" else PrereqKind.RECOMMENDED
        )  # legacy = the old "recommended" field
    return CourseInfo(
        code=o.code,
        ects=o.ects,
        duration_weeks=o.duration_weeks,
        span_periods=o.span_periods or 1,
        offered_periods=tuple(Period(p) for p in o.offered_periods if p in Period),
        slots=o.slots,
        schedule_groups=o.schedule_groups,
        exam_slot=o.exam_slot,
        point_locks=o.point_lock_codes,
        prereqs=tuple(PrereqGroup(tuple(sorted(c)), kinds[g]) for g, c in sorted(groups.items())),
        levels=o.level,
    )


class PlanFit:
    """``terms`` are the terms to try (``CourseFilter.fits_terms``); ``prereqs`` also requires the
    mandatory prerequisites to be met by then, or, with no terms, by the plan as a whole."""

    def __init__(self, snap: Snapshot, plan: Plan, terms: Sequence[Term], prereqs: bool) -> None:
        self._snap, self._terms, self._prereqs = snap, tuple(terms), prereqs
        view = {
            i.code: course_info(snap.latest[i.code]) for i in plan.items if i.code in snap.latest
        }
        self._index = PlanIndex(plan, view)
        self._infos: dict[str, CourseInfo] = {}
        raw = repr(
            [(i.code, str(i.start_term), i.span_periods, i.status.value) for i in plan.items]
        )
        self.key = hashlib.blake2s(raw.encode(), digest_size=6).hexdigest()  # fingerprints cursors

    def _info(self, code: str) -> CourseInfo:
        if code not in self._infos:
            self._infos[code] = course_info(self._snap.latest[code])
        return self._infos[code]

    def fits(self, code: str) -> list[str] | None:
        """The requested terms the course fits (empty when none); None when no terms were asked."""
        if not self._terms:
            return None
        info = self._info(code)
        return [
            str(t)
            for t in self._terms
            if self._index.fits(info, t) and (not self._prereqs or self._index.prereqs_met(info, t))
        ]

    def accepts(self, code: str) -> bool:
        """The course passes ``fits_terms`` (fits any of them) and ``prereqs_met``."""
        if (fits := self.fits(code)) is not None:
            return bool(fits)
        return not self._prereqs or self._index.prereqs_met(self._info(code))
