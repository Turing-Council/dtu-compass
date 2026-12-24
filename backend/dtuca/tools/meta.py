"""Dataset tools: ``get_dataset_info`` (AGT-02): release, freshness and the valid filter values."""

import os
from dataclasses import asdict
from typing import Literal, get_args

from pydantic import BaseModel, ConfigDict, Field

from dtuca.catalogue.curricula import served
from dtuca.catalogue.search import SortKey
from dtuca.catalogue.snapshot import DataAsOf, Snapshot
from dtuca.domain import metrics
from dtuca.domain.formulas import FORMULAS
from dtuca.domain.slots import Weekday
from dtuca.pipeline.opendata import LICENCE
from dtuca.tools.registry import ToolCtx, section, tool


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class GetDatasetInfoIn(_Model):
    include: list[Literal["formulas", "workloads"]] = Field(
        default_factory=list,
        max_length=2,
        description="formulas: add how each metric is computed (en and da) with its thresholds. "
        "workloads: add every current course with a workload, for drawing them all (large).",
    )


class DatasetCounts(_Model):
    courses: int = Field(description="Distinct course codes, discontinued included.")
    current_courses: int = Field(description="Courses whose latest offering is not discontinued.")
    offerings: int = Field(description="Course-years.")
    study_lines: int
    teachers: int


class StudyLineOut(_Model):
    code: str = Field(description="Use in filter.study_lines.")
    name: str
    level: str | None


class ProgrammeOut(_Model):
    code: str = Field(description="Use as `programme` in get_curriculum and in a plan.")
    name: str
    level: str
    intake_from: str = Field(description="Earliest intake with rules, e.g. 2024-autumn.")
    source_url: str = Field(description="DTU's curriculum page.")


class DepartmentOut(_Model):
    code: str = Field(description="Use in filter.departments.")
    name: str | None


class DatasetDownloads(_Model):
    csv: str = Field(description="courses.csv: one row per current course.")
    json_gz: str = Field(description="courses_all_years.jsonl.gz: every offering with history.")
    datapackage: str = Field(description="datapackage.json: schema, licence and sources.")
    readme: str


class ThresholdOut(_Model):
    name: str = Field(description="Constant in dtuca/domain/metrics.py.")
    value: int | float


class FormulaOut(_Model):
    id: str = Field(
        description="Section.metric, e.g. grades.average, hidden.few, best_value.score."
    )
    name_en: str
    name_da: str
    formula_en: str = Field(
        description="How the number is computed, in words; the formula itself, if there is one, is "
        "the last line. Quote it when explaining."
    )
    formula_da: str
    thresholds: list[ThresholdOut] = Field(description="Cut-offs the formula depends on.")


class MetricLimitsOut(_Model):
    metric: metrics.LevelMetric = Field(description="Same names as in search_courses.")
    low_max: float = Field(description="Low (workload: Light) at this shown value or lower.")
    high_min: float = Field(description="High (workload: Heavy) at this shown value or higher.")
    usual: float = Field(description="The median DTU course: half are above it, half below.")
    decimals: int = Field(
        description="Round the number half up to this many decimals before comparing."
    )
    min_sample: int = Field(
        description="Below this sample say small sample, not a word. The sample is every grade of "
        "the course for avg_grade and pass_pct (stats.grade.students, grade_students in search), "
        "evaluation answers (votes) for rating and workload."
    )


class CourseWorkloadOut(_Model):
    code: str
    title_en: str | None
    title_da: str | None
    department_code: str | None
    workload: float = Field(
        description="1 much less time than expected .. 5 much more, as the pages show it (1 "
        "decimal, rounded half up)."
    )
    avg_grade: float | None = Field(
        description="7-step scale; null without one, or with too few students to show it."
    )
    votes: int = Field(description="Evaluation answers; see metric_limits.min_sample.")


class GetDatasetInfoOut(_Model):
    release_id: int
    licence: str = Field(description="Licence of the open dataset; credit DTU as the source.")
    downloads: DatasetDownloads | None = Field(
        description="URLs of the latest published open-data files (CAT-14); null when none is "
        "published."
    )
    data_as_of: DataAsOf
    embedding_model: str | None = Field(
        description="Model that made the course vectors (semantic search, recommend_courses); "
        "null when the release has none."
    )
    counts: DatasetCounts
    academic_years: list[str] = Field(description="Newest first.")
    study_lines: list[StudyLineOut]
    programmes: list[ProgrammeOut] = Field(
        default_factory=list,
        description="Programmes with rules (CAT-16): get_curriculum answers for them and "
        "validate_plan returns `requirements` for a plan whose programme is one of these codes.",
    )
    departments: list[DepartmentOut]
    languages: list[str]
    levels: list[str]
    periods: list[str]
    slots: list[str]
    exam_forms: list[str]
    grading_scales: list[str]
    campuses: list[str]
    aids: list[str]
    examiners: list[str]
    durations_weeks: list[int]
    weekdays: list[str] = Field(description="Values for filter.exclude_days.")
    sort_keys: list[str] = Field(description="Values for search_courses.sort.")
    metric_limits: list[MetricLimitsOut] = Field(
        description="The fixed limits behind the words Low, Normal and High (workload: Light, "
        "Normal, Heavy) and 'usual at DTU', one entry per number (CRS-02). Use these words."
    )
    formulas: list[FormulaOut] = Field(
        default_factory=list,
        description="Only with include=['formulas']: how each metric is computed, en and da; "
        "the same text as /methodology.",
    )
    workloads: list[CourseWorkloadOut] | None = section(
        "Only with include=['workloads']: every current course that has a workload, by code."
    )
    next_steps: list[str]


def _workloads(snap: Snapshot) -> list[CourseWorkloadOut]:
    out = []
    for code in sorted(snap.current):
        o = snap.latest[code]
        if (workload := o.stats.eval.workload.average) is None:
            continue
        students = o.stats.grade.total_students or 0
        out.append(
            CourseWorkloadOut(
                code=code,
                title_en=o.title_en,
                title_da=o.title_da,
                department_code=o.department_code,
                workload=metrics.shown(workload, "workload"),
                # no counts in this list, so the "too few to show" rule is applied here
                avg_grade=o.stats.grade.average if students >= metrics.MIN_SHARE_N else None,
                votes=o.stats.votes or 0,
            )
        )
    return out


def _downloads() -> DatasetDownloads | None:
    base = os.environ.get("OPENDATA_BASE_URL", "").strip().rstrip("/")
    if not base:
        return None
    return DatasetDownloads(
        csv=f"{base}/courses.csv",
        json_gz=f"{base}/courses_all_years.jsonl.gz",
        datapackage=f"{base}/datapackage.json",
        readme=f"{base}/README.md",
    )


@tool(
    "get_dataset_info",
    """
    Describe the loaded DTU catalogue: release id, `data_as_of` dates (course info, grades,
    evaluations), counts, and every valid value for search_courses filter fields: study lines
    (code, name, level), `programmes` (the MSc programmes with rules for get_curriculum and
    validate_plan's `requirements`: code, name, level, intake_from, source_url), departments,
    languages, levels, periods, schedule slots, exam forms, grading scales, campuses, aids,
    examiners, durations, weekdays and sort keys, plus `metric_limits`: when an average grade,
    pass rate, rating or workload is called Low or High (Light or Heavy) and what is usual at DTU;
    use those words, not your own. Pass
    include=["formulas"] to also get `formulas`: how every metric is computed (en and da) with
    its thresholds; use that wording to explain numbers. include=["workloads"] adds every current
    course with a workload (code, titles, department, workload, average grade, answers): more than
    a thousand entries, only for drawing them all; to find light courses use search_courses with
    filter.workload_max. Call it once at the start of a session
    instead of guessing values; filters match these strings exactly.
    Typical sequence: get_dataset_info -> search_courses -> get_courses.
    """,
    cost=1,
)
def get_dataset_info(ctx: ToolCtx, inp: GetDatasetInfoIn) -> GetDatasetInfoOut:
    snap = ctx.snapshot
    facet = snap.facets

    def values(name: str) -> list[str]:
        return sorted(facet[name])

    names = {
        o.department_code: o.department_name for o in snap.latest.values() if o.department_code
    }
    return GetDatasetInfoOut(
        release_id=snap.release_id,
        licence=LICENCE,
        downloads=_downloads(),
        data_as_of=ctx.data_as_of,
        embedding_model=snap.embeddings.model if snap.embeddings else None,
        counts=DatasetCounts(
            courses=len(snap.all_codes),
            current_courses=len(snap.current),
            offerings=len(snap.offerings),
            study_lines=len(snap.study_lines),
            teachers=len(snap.teachers),
        ),
        academic_years=sorted({y for ys in snap.years.values() for y in ys}, reverse=True),
        study_lines=[
            StudyLineOut(code=s.code, name=s.name, level=s.level)
            for s in sorted(snap.study_lines.values(), key=lambda s: s.code)
        ],
        programmes=[
            ProgrammeOut(
                code=c.programme_code,
                name=c.name,
                level=c.level,
                intake_from=str(c.intake_from),
                source_url=c.source_url,
            )
            for c in served(snap).values()
        ],
        departments=[DepartmentOut(code=c, name=names.get(c)) for c in values("departments")],
        languages=values("languages"),
        levels=values("levels"),
        periods=values("periods"),
        slots=values("slots"),
        exam_forms=values("exam_forms"),
        grading_scales=values("grading_scales"),
        campuses=values("campuses"),
        aids=values("aids"),
        examiners=values("examiners"),
        durations_weeks=sorted(int(d) for d in facet["durations"]),
        weekdays=[d.value for d in Weekday],
        sort_keys=list(get_args(SortKey)),
        metric_limits=[MetricLimitsOut(**asdict(x)) for x in metrics.METRIC_LIMITS.values()],
        formulas=[
            FormulaOut(
                **{
                    **asdict(f),
                    "thresholds": [
                        ThresholdOut(name=n, value=getattr(metrics, n)) for n in f.thresholds
                    ],
                },
            )
            for f in FORMULAS
        ]
        if "formulas" in inp.include
        else [],
        workloads=_workloads(snap) if "workloads" in inp.include else None,
        next_steps=["search_courses(filter={...}) with these values to find courses."],
    )
