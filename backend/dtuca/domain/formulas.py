# ruff: noqa: RUF001
"""The metric formulas as text, en + da (ADM-01, AGT-05).

One list, built from the constants in `metrics.py`, so the wording and the numbers in it change
with the code. `get_dataset_info` returns it; `/methodology`, the MCP server and the assistant all
explain the numbers from it. The id prefix (`grades.`, ...) is the section on /methodology.
"""

from dataclasses import dataclass

from dtuca.domain import metrics as m


@dataclass(frozen=True, slots=True)
class Formula:
    id: str
    name_en: str
    name_da: str
    formula_en: str
    formula_da: str
    thresholds: tuple[str, ...] = ()  # names of the `metrics` constants the text depends on


def _da(x: float) -> str:
    return str(x).replace(".", ",")  # Danish decimal comma


FORMULAS: tuple[Formula, ...] = (
    Formula(
        "grades.average",
        "Average grade",
        "Karaktergennemsnit",
        "Σ(grade × students) ÷ students with a 7-step grade. The 7-step grades are 12, 10, 7, 4, "
        "02, 00 and −3. Rounded to 2 decimals, shown with 1.",
        "Σ(karakter × studerende) ÷ studerende med en 7-trinskarakter. 7-trinskaraktererne er 12, "
        "10, 7, 4, 02, 00 og −3. Afrundet til 2 decimaler, vist med 1.",
    ),
    Formula(
        "grades.passed_failed",
        "Passed and failed",
        "Bestået og ikke bestået",
        "Passed = 12, 10, 7, 4, 02 and “passed”. Failed = 00, −3 and “failed”.",
        "Bestået = 12, 10, 7, 4, 02 og “bestået”. Ikke bestået = 00, −3 og “ikke bestået”.",
    ),
    Formula(
        "grades.rates",
        "Pass rate and fail rate",
        "Beståelses- og dumpeprocent",
        "Passed or failed ÷ all categories, including students who were absent. Rounded to 1 "
        "decimal, shown as whole percentages.",
        "Bestået eller ikke bestået ÷ alle kategorier, også fraværende. Afrundet til 1 decimal, "
        "vist som hele procenter.",
    ),
    Formula(
        "grades.pass_fail_only",
        "Pass/fail course",
        "Bestået/ikke bestået-kursus",
        f"A course counts as pass/fail when students with a 7-step grade are at most one in "
        f"{m.PASS_FAIL_ONLY_RATIO} of those graded pass or fail. It then has no average.",
        f"Et kursus regnes som bestået/ikke bestået, når studerende med en 7-trinskarakter "
        f"højst udgør én ud af {m.PASS_FAIL_ONLY_RATIO} af dem, der er bedømt bestået eller ikke "
        f"bestået. "
        f"Så har det intet gennemsnit.",
        ("PASS_FAIL_ONLY_RATIO",),
    ),
    Formula(
        "grades.pooling",
        "Whole course",
        "Hele kurset",
        "Counts from all terms are added together first. Averages of averages are never used.",
        "Antallene fra alle terminer lægges sammen først. Gennemsnit af gennemsnit bruges aldrig.",
    ),
    Formula(
        "hidden.hidden",
        "Hidden",
        "Skjult",
        f"DTU withholds a term's grades when {m.HIDDEN_MAX_STUDENTS} students or fewer sat the "
        f"exam. We say so and show no numbers.",
        f"DTU tilbageholder karaktererne for en termin, når {m.HIDDEN_MAX_STUDENTS} studerende "
        f"eller færre gik til eksamen. Så skriver vi det og viser ingen tal.",
        ("HIDDEN_MAX_STUDENTS",),
    ),
    Formula(
        "hidden.few",
        "Too few",
        "For få",
        f"Under {m.MIN_SHARE_N} students we show the count, but no average, pass rate or "
        f"percentage shares.",
        f"Under {m.MIN_SHARE_N} studerende viser vi antal, men intet gennemsnit, beståelsesprocent "
        f"eller andele i procent.",
        ("MIN_SHARE_N",),
    ),
    Formula(
        "hidden.small_sample",
        "Small sample",
        "Lille stikprøve",
        f"Under {m.SMALL_SAMPLE} students or responses, a number is marked with a dot and the "
        f"words “small sample”.",
        f"Under {m.SMALL_SAMPLE} studerende eller besvarelser er et tal markeret med en prik og "
        f"ordene “lille stikprøve”.",
        ("SMALL_SAMPLE",),
    ),
    Formula(
        "hidden.few_responses",
        "Few evaluation responses",
        "Få evalueringsbesvarelser",
        f"Under {m.FEW_RESPONSES} evaluation responses, a short warning appears under the "
        f"question.",
        f"Under {m.FEW_RESPONSES} evalueringsbesvarelser vises der en kort advarsel under "
        f"spørgsmålet.",
        ("FEW_RESPONSES",),
    ),
    Formula(
        "hidden.no_data",
        "No data",
        "Ingen data",
        "No data and 0 are different things. A missing number shows as “No data” and is skipped "
        "in averages and sorting.",
        "Ingen data og 0 er to forskellige ting. Et manglende tal vises som “Ingen data” og "
        "springes over i gennemsnit og sortering.",
    ),
    Formula(
        "evaluations.average",
        "Average of a question",
        "Gennemsnit af et spørgsmål",
        "Σ(answer × responses) ÷ responses, rounded to 2 decimals.",
        "Σ(svar × besvarelser) ÷ besvarelser, afrundet til 2 decimaler.",
    ),
    Formula(
        "evaluations.rating",
        "Rating",
        "Vurdering",
        "The average of the answers about learning, motivation and feedback, pooled together. "
        "Workload is not part of the rating.",
        "Gennemsnittet af svarene om læring, motivation og feedback lagt sammen. Arbejdsbyrde "
        "indgår ikke i vurderingen.",
    ),
    Formula(
        "evaluations.workload",
        "Workload",
        "Arbejdsbyrde",
        "The average answer to “the time I spent on the course was…”: 1 is much less than "
        "expected from the ECTS, 3 as expected and 5 much more.",
        "Det gennemsnitlige svar på “den tid, jeg brugte på kurset, var…”: 1 er meget mindre end "
        "forventet efter ECTS, 3 som forventet og 5 meget mere.",
    ),
    Formula(
        "evaluations.overworked",
        "Overworked",
        "Overbelastet",
        f"Students who answered 4 or 5 on workload ÷ students who answered the workload "
        f"question, to 1 decimal. Shown from {m.FEW_RESPONSES} responses.",
        f"Studerende, der svarede 4 eller 5 på arbejdsbyrde ÷ studerende, der svarede på "
        f"spørgsmålet om arbejdsbyrde, med 1 decimal. Vises først fra {m.FEW_RESPONSES} "
        f"besvarelser.",
        ("FEW_RESPONSES",),
    ),
    Formula(
        "evaluations.pooling",
        "All terms",
        "Alle terminer",
        "Evaluations from all terms are added together, so a term with more responses weighs more.",
        "Evalueringer fra alle terminer lægges sammen, så en termin med flere besvarelser vejer "
        "tungere.",
    ),
    Formula(
        "students.real_run",
        "A real run of the course",
        "Et rigtigt forløb",
        f"A term counts as a real run when its students are more than the mean over all terms × "
        f"({m.REAL_RUN_BASE} + the mean share who did not pass) × {m.REAL_RUN_FACTOR}. The "
        f"largest term always counts. This keeps a small re-exam from being mixed up with the "
        f"main exam.",
        f"En termin regnes som et rigtigt forløb, når dens studerende er flere end gennemsnittet "
        f"af alle terminer × ({_da(m.REAL_RUN_BASE)} + gennemsnitsandelen, der ikke bestod) × "
        f"{_da(m.REAL_RUN_FACTOR)}. Den største termin tæller altid. Så bliver en lille reeksamen "
        f"ikke blandet sammen med hovedeksamen.",
        ("REAL_RUN_BASE", "REAL_RUN_FACTOR"),
    ),
    Formula(
        "students.per_term",
        "Students per term",
        "Studerende pr. termin",
        "The rounded mean of the real runs. Re-exam-only terms are labelled in the grade history.",
        "Det afrundede gennemsnit af de rigtige forløb. Terminer med kun reeksamen er mærket i "
        "karakterhistorikken.",
    ),
    Formula(
        "best_value.score",
        "Best value",
        "Bedste værdi",
        "z-score of the rating minus z-score of the workload, so a high rating and a light "
        "workload come first. Used to sort search results.",
        "Vurderingens z-værdi minus arbejdsbyrdens z-værdi, så høj vurdering og lav arbejdsbyrde "
        "kommer først. Bruges til at sortere søgeresultater.",
    ),
    Formula(
        "best_value.pool",
        "Who is scored",
        "Hvem får en score",
        f"The z-scores use the mean and standard deviation of all courses with at least "
        f"{m.MIN_VOTES_BEST_VALUE} evaluation responses and both averages. Courses outside that "
        f"group have no best-value score and come last.",
        f"Z-værdierne bruger gennemsnit og standardafvigelse for alle kurser med mindst "
        f"{m.MIN_VOTES_BEST_VALUE} evalueringsbesvarelser og begge gennemsnit. Kurser uden for den "
        f"gruppe har ingen score for bedste værdi og kommer til sidst.",
        ("MIN_VOTES_BEST_VALUE",),
    ),
)
