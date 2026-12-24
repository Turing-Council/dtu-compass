"""'In short' for 2 to 4 courses side by side (PLAN-11), in English and Danish.

At most two sentences, from codes, numbers and teaching periods only: grades first, then workload,
then pass rate, then when the courses are taught. No opinions. A number that is missing or rests on
a small sample is never used, and a number is told only when every course has one that may be used:
a sentence never speaks for a course it did not look at. The one about teaching names its courses.
Here, and not in the web app, so an assistant says the same words.
"""

from collections.abc import Sequence
from dataclasses import dataclass, field

from dtuca.domain.metrics import Level, LevelMetric, level, shown
from dtuca.domain.terms import Period

MIN_COURSES, MAX_COURSES, MAX_SENTENCES = 2, 4, 2


@dataclass(frozen=True, slots=True)
class Compared:
    code: str
    avg_grade: float | None
    pass_pct: float | None
    workload: float | None
    grade_students: int | None  # the sample behind avg_grade and pass_pct
    votes: int | None  # the sample behind workload
    periods: tuple[str, ...]  # empty: not known, or no longer taught


@dataclass(frozen=True, slots=True)
class InShort:
    en: str
    da: str
    # The numbers a sentence names courses for: those courses are not the same there.
    named: tuple[LevelMetric, ...] = field(default=(), compare=False)


@dataclass(frozen=True, slots=True)
class _Words:
    metric: LevelMetric
    apart: float  # shown numbers closer than this are "about the same"
    best: int  # 1: the highest number is named, -1: the lowest
    best_en: str
    best_da: str
    name_en: str  # in a list of numbers that are about the same
    name_da: str
    alone_en: str  # when it is the only one that is about the same
    alone_da: str


_METRICS = (  # in the order they are told
    _Words(
        "avg_grade",
        0.5,
        1,
        "the highest grades",
        "de højeste karakterer",
        "grades",
        "karakterer",
        "The grades are",
        "Karaktererne er",
    ),
    _Words(
        "workload",
        0.3,
        -1,
        "the lightest workload",
        "den letteste arbejdsbyrde",
        "workload",
        "arbejdsbyrde",
        "The workload is",
        "Arbejdsbyrden er",
    ),
    _Words(
        "pass_pct",
        5,
        1,
        "the highest pass rate",
        "den højeste beståelsesprocent",
        "pass rate",
        "beståelsesprocent",
        "The pass rates are",
        "Beståelsesprocenterne er",
    ),
)

_PERIOD_EN = {
    Period.AUTUMN: "autumn",
    Period.JAN: "January",
    Period.SPRING: "spring",
    Period.JUN: "June",
    Period.JUL: "July",
    Period.AUG: "August",
}
_PERIOD_DA = {
    Period.AUTUMN: "om efteråret",
    Period.JAN: "i januar",
    Period.SPRING: "om foråret",
    Period.JUN: "i juni",
    Period.JUL: "i juli",
    Period.AUG: "i august",
}


def _list(items: Sequence[str], and_: str) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} {and_} {items[-1]}"


def _numbers(courses: Sequence[Compared], w: _Words) -> dict[str, float]:
    """Code -> shown number, for the courses whose number may be used."""
    out = {}
    for c in courses:
        value: float | None = getattr(c, w.metric)
        sample = c.votes if w.metric == "workload" else c.grade_students
        if value is not None and level(w.metric, value, sample) is not Level.SMALL_SAMPLE:
            out[c.code] = shown(value, w.metric)
    return out


def _teaching(courses: Sequence[Compared]) -> InShort | None:
    """Who runs when; ``None`` when they all run at the same time of the year."""
    groups: dict[tuple[Period, ...], list[str]] = {}
    for c in courses:
        if periods := tuple(p for p in Period if p in c.periods):
            groups.setdefault(periods, []).append(c.code)
    if len(groups) < 2:
        return None
    en, da = [], []
    for i, (periods, codes) in enumerate(groups.items()):
        verb_en = ("run " if len(codes) > 1 else "runs ") if i == 0 else ""
        verb_da = "kører " if i == 0 else ""
        when_en = _list([_PERIOD_EN[p] for p in periods], "and")
        when_da = _list([_PERIOD_DA[p] for p in periods], "og")
        en.append(f"{_list(codes, 'and')} {verb_en}in {when_en}")
        da.append(f"{_list(codes, 'og')} {verb_da}{when_da}")
    return InShort(f"{', '.join(en)}.", f"{', '.join(da)}.")


def in_short(courses: Sequence[Compared]) -> InShort | None:
    """``None`` when there is nothing to say, or not 2 to 4 courses."""
    if not MIN_COURSES <= len(courses) <= MAX_COURSES:
        return None
    facts: list[InShort | None] = []  # None marks the place of the "about the same" sentence
    same: list[_Words] = []
    for w in _METRICS:
        numbers = _numbers(courses, w)
        if len(numbers) < len(courses):
            continue
        top = max(numbers.values(), key=lambda v: v * w.best)
        # rounded: 3.8 - 3.5 is a hair under 0.3 as floats
        leaders = [c for c, v in numbers.items() if round(abs(top - v), 1) < w.apart]
        if len(leaders) == len(numbers):
            if not same:
                facts.append(None)
            same.append(w)
        else:
            have = "has" if len(leaders) == 1 else "have"
            facts.append(
                InShort(
                    f"{_list(leaders, 'and')} {have} {w.best_en}.",
                    f"{_list(leaders, 'og')} har {w.best_da}.",
                    (w.metric,),
                )
            )
    if len(same) == 1:
        alike = InShort(
            f"{same[0].alone_en} about the same.", f"{same[0].alone_da} nogenlunde ens."
        )
        facts[facts.index(None)] = alike
    elif same:
        en = _list([w.name_en for w in same], "and")
        da = _list([w.name_da for w in same], "og")
        facts[facts.index(None)] = InShort(
            f"{en.capitalize()} are about the same.", f"{da.capitalize()} er nogenlunde ens."
        )
    if teaching := _teaching(courses):
        facts.append(teaching)
    told = [f for f in facts if f][:MAX_SENTENCES]
    if not told:
        return None
    en, da = " ".join(f.en for f in told), " ".join(f.da for f in told)
    return InShort(en, da, tuple(m for f in told for m in f.named))
