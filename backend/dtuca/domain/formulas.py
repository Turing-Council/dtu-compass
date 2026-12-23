# ruff: noqa: RUF001
"""The metric formulas as text, en + da (ADM-01, AGT-05).

One list, built from the constants in `metrics.py`, so the wording and the numbers in it change
with the code. `get_dataset_info` returns it; `/methodology`, the MCP server and the assistant all
explain the numbers from it. The id prefix (`grades.`, ...) is the section on /methodology.

The text says it in words. When there is a formula to show, it is the last line, after a line break:
/methodology puts that line in a box.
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
        "Add up the grades and divide by the number of students who got one. "
        "The grades are 12, 10, "
        "7, 4, 02, 00 and −3. We show one decimal."
        "\nΣ(grade × students) ÷ students with a grade",
        "Læg karaktererne sammen, og del med antallet af studerende, der fik en. Karaktererne er "
        "12, 10, 7, 4, 02, 00 og −3. Vi viser én decimal."
        "\nΣ(karakter × studerende) ÷ studerende med en karakter",
    ),
    Formula(
        "grades.rates",
        "Pass rate",
        "Beståelsesprocent",
        "The share of all sign-ups that passed, with absent students counted too. A sign-up is one "
        "student in one exam term. Passed is 02 or better, or “passed”. The fail rate is made the "
        "same way from 00, −3 and “failed”."
        "\nsign-ups that passed ÷ all sign-ups",
        "Andelen af alle tilmeldte, der bestod, hvor fraværende også tæller med. En tilmeldt er én "
        "studerende i én eksamenstermin. Bestået er 02 eller bedre, eller “bestået”. "
        "Dumpeprocenten regnes på samme måde ud fra 00, −3 og “ikke bestået”."
        "\ntilmeldte, der bestod ÷ alle tilmeldte",
    ),
    Formula(
        "grades.pass_fail_only",
        "Pass or fail courses",
        "Kurser med bestået/ikke bestået",
        f"If at most 1 graded student in {m.PASS_FAIL_ONLY_RATIO} got a grade on the 7-step scale, "
        f"we call it a pass or fail course. It has no average.",
        f"Hvis højst 1 ud af {m.PASS_FAIL_ONLY_RATIO} bedømte studerende fik en karakter på "
        f"7-trinsskalaen, kalder vi det et kursus med bestået/ikke bestået. Det har intet "
        f"gennemsnit.",
        ("PASS_FAIL_ONLY_RATIO",),
    ),
    Formula(
        "grades.pooling",
        "Whole course",
        "Hele kurset",
        "We add up the students from all terms first, then calculate. We never take the average of "
        "averages.",
        "Vi lægger de studerende fra alle terminer sammen først og regner "
        "bagefter. Vi tager aldrig "
        "gennemsnittet af gennemsnit.",
    ),
    Formula(
        "levels.words",
        "Low and high",
        "Lav og høj",
        "Low and Light are about the lowest quarter of the courses, High and Heavy are about the "
        "highest quarter. The rest is Normal. “Usual” is the course in the middle: half of the "
        "courses are above it and half are below.",
        "Lav og Let er omkring den laveste fjerdedel af kurserne, Høj og Tung er omkring den "
        "højeste fjerdedel. Resten er Normal. “Normalt” er kurset i midten: halvdelen af kurserne "
        "ligger over det og halvdelen under.",
    ),
    Formula(
        "hidden.hidden",
        "Hidden",
        "Skjult",
        f"DTU hides the grades when {m.HIDDEN_MAX_STUDENTS} students or fewer took the exam.",
        f"DTU skjuler karaktererne, når {m.HIDDEN_MAX_STUDENTS} studerende eller færre var til "
        f"eksamen.",
        ("HIDDEN_MAX_STUDENTS",),
    ),
    Formula(
        "hidden.few",
        "Too few to say",
        "For få til at sige noget",
        f"Under {m.MIN_SHARE_N} students we show how many there were, but no "
        "average and no shares.",
        f"Under {m.MIN_SHARE_N} studerende viser vi, hvor mange der var, men intet gennemsnit og "
        f"ingen andele.",
        ("MIN_SHARE_N",),
    ),
    Formula(
        "hidden.small_sample",
        "Small sample",
        "Lille stikprøve",
        f"With fewer than {m.SMALL_SAMPLE} grades or answers we show the number with this label "
        f"instead of the word.",
        f"Med færre end {m.SMALL_SAMPLE} karakterer eller svar viser vi tallet med denne tekst i "
        f"stedet for ordet.",
        ("SMALL_SAMPLE",),
    ),
    Formula(
        "hidden.few_responses",
        "Few answers",
        "Få svar",
        f"Under {m.FEW_RESPONSES} evaluation answers you see an extra warning.",
        f"Under {m.FEW_RESPONSES} evalueringssvar ser du en ekstra advarsel.",
        ("FEW_RESPONSES",),
    ),
    Formula(
        "hidden.no_data",
        "No data yet",
        "Ingen data endnu",
        "DTU has not published it. We leave it out of averages and put the course last when you "
        "sort.",
        "DTU har ikke offentliggjort det. Vi tager det ikke med i gennemsnit, og kurset kommer "
        "sidst, når du sorterer.",
    ),
    Formula(
        "evaluations.rating",
        "Rating",
        "Vurdering",
        "The average of the answers about learning, motivation and feedback together. Workload is "
        "not part of it."
        "\nΣ(answer × number of answers) ÷ all answers",
        "Gennemsnittet af svarene om læring, motivation og feedback tilsammen. "
        "Arbejdsbyrde er ikke "
        "med."
        "\nΣ(svar × antal svar) ÷ alle svar",
    ),
    Formula(
        "evaluations.pooling",
        "All terms",
        "Alle terminer",
        "We add up the answers from all terms, so a term with more answers counts more.",
        "Vi lægger svarene fra alle terminer sammen, så en termin med flere svar tæller mere.",
    ),
    Formula(
        "workload.average",
        "Average workload",
        "Gennemsnitlig arbejdsbyrde",
        "The average answer to “the time I spent on the course was…”. 1 is much less than its ECTS "
        "points suggest, 3 is as expected and 5 is much more."
        "\nΣ(answer × number of answers) ÷ all answers",
        "Det gennemsnitlige svar på “den tid, jeg brugte på kurset, var…”. 1 er meget mindre, end "
        "ECTS-pointene lægger op til, 3 er som forventet, og 5 er meget mere."
        "\nΣ(svar × antal svar) ÷ alle svar",
    ),
    Formula(
        "workload.overworked",
        "More time than expected",
        "Mere tid end forventet",
        f"The share of students who answered 4 or 5. Shown when there are at least "
        f"{m.FEW_RESPONSES} answers."
        f"\nanswers 4 and 5 ÷ all answers about workload",
        f"Andelen af studerende, der svarede 4 eller 5. Vises, når der er mindst "
        f"{m.FEW_RESPONSES} svar."
        f"\nsvarene 4 og 5 ÷ alle svar om arbejdsbyrde",
        ("FEW_RESPONSES",),
    ),
    Formula(
        "students.per_term",
        "Average per term",
        "Gennemsnit pr. termin",
        "The number of students in the real terms, divided by how many real terms there were."
        "\nstudents in real terms ÷ number of real terms",
        "Antallet af studerende i de rigtige terminer delt med, hvor mange "
        "rigtige terminer der var."
        "\nstuderende i rigtige terminer ÷ antal rigtige terminer",
    ),
    Formula(
        "students.real_run",
        "What counts as a real term",
        "Hvad der tæller som en rigtig termin",
        f"The term with the most students always counts. Another term counts when it has more "
        f"students than this limit."
        f"\naverage students per term × ({m.REAL_RUN_BASE} + average share who did not pass) × "
        f"{m.REAL_RUN_FACTOR}",
        f"Terminen med flest studerende tæller altid. En anden termin tæller, når den har flere "
        f"studerende end denne grænse."
        f"\ngennemsnitligt antal studerende pr. termin × ({_da(m.REAL_RUN_BASE)} + gennemsnitlig "
        f"andel, der ikke bestod) × {_da(m.REAL_RUN_FACTOR)}",
        ("REAL_RUN_BASE", "REAL_RUN_FACTOR"),
    ),
    Formula(
        "best_value.score",
        "Score",
        "Score",
        f"We measure how far each number is from the average course, in standard deviations. "
        f"Courses with fewer than {m.MIN_VOTES_BEST_VALUE} answers get no score and come last."
        f"\ndistance of the rating − distance of the workload",
        f"Vi måler, hvor langt hvert tal er fra det gennemsnitlige kursus, i standardafvigelser. "
        f"Kurser med færre end {m.MIN_VOTES_BEST_VALUE} svar får ingen score og kommer sidst."
        f"\nvurderingens afstand − arbejdsbyrdens afstand",
        ("MIN_VOTES_BEST_VALUE",),
    ),
)
