// The formulas on /methodology (ADM-01), kept in one place and written from the backend's, not invented.
// Each section names the functions in backend/dtuca/domain/metrics.py (and catalogue/search.py) it describes:
// change a formula there and the matching text here, in both languages, in the same PR.
// The page is hand-written text for now; a follow-up exposes the formulas through get_dataset_info so it can
// render them from the API (issue #63).
//
//   grades        metrics.grade_stats, normalise_grade_label, sum_grade_counts
//   hidden        metrics.GradeState.HIDDEN (<= 3 students), web MIN_SHARE_N / SMALL_SAMPLE / FEW_VOTES
//   evaluations   metrics.eval_stats, summarise_evals (rating = pooled learning + motivation + feedback), overworked_pct
//   students      metrics.term_activity, reexam_only, _real_runs
//   best-value    catalogue/search.py: best_value = z(rating) - z(workload); snapshot.MIN_VOTES_BEST_VALUE = 10
//   limits        (no formula)
import type { Locale, Section } from "./i18n";

export const METHODOLOGY: Record<Locale, Section[]> = {
  en: [
    {
      id: "grades",
      title: "Grades",
      paras: [
        "Grades come from karakterer.dtu.dk as a count of students per grade for each exam term. DTU groups sick, no-show and not approved together as “absent”.",
      ],
      list: [
        "Average grade = Σ(grade × students) ÷ students with a 7-step grade. The 7-step grades are 12, 10, 7, 4, 02, 00 and −3. Rounded to 2 decimals, shown with 1.",
        "Passed = 12, 10, 7, 4, 02 and “passed”. Failed = 00, −3 and “failed”.",
        "Pass rate and fail rate = passed or failed ÷ all categories, including students who were absent. Rounded to 1 decimal, shown as whole percentages.",
        "A course counts as pass/fail when students with a 7-step grade are at most one tenth of those graded pass or fail. It then has no average.",
        "For a whole course, counts from all terms are added together first. Averages of averages are never used.",
      ],
    },
    {
      id: "hidden",
      title: "Hidden and too few",
      paras: ["Small groups say little about a course, so we are careful with them."],
      list: [
        "Hidden: DTU withholds the grades of a term when 3 or fewer students took the exam. We say so and show nothing.",
        "Too few: below 5 students we show counts but no average, pass rate or percentage shares.",
        "Small sample: below 30 students or responses a number is marked with a dot and the words “small sample”.",
        "Fewer than 10 evaluation responses: a short warning is shown under the question.",
        "No data and 0 are different things. A missing number is shown as “No data”, and is left out of averages and sorting.",
      ],
    },
    {
      id: "evaluations",
      title: "Evaluations",
      paras: ["Evaluations come from evaluering.dtu.dk. Each question has answers from 1 to 5."],
      list: [
        "Average of a question = Σ(answer × responses) ÷ responses, rounded to 2 decimals.",
        "Rating = the average of the learning, motivation and feedback answers pooled together. Workload is not part of the rating.",
        "Workload = the average answer to “the time I spent on the course was…”: 1 is much less than expected for the ECTS, 3 as expected and 5 much more.",
        "Overworked = students who answered 4 or 5 on workload ÷ students who answered the workload question, with 1 decimal. It is only shown from 10 responses.",
        "Evaluations of all terms are pooled, so a term with more responses counts for more.",
      ],
    },
    {
      id: "students",
      title: "Students per term",
      paras: [
        "A course can have a big exam in the main term and a small re-exam later. To not mix them up, a term counts as a real run when its students are more than the mean of all terms × (0.05 + the mean share who did not pass) × 1.5. The largest term always counts.",
        "Students per term is the rounded mean of the real runs. Re-exam-only terms are labelled in the grade history.",
      ],
    },
    {
      id: "best-value",
      title: "Best value",
      paras: [
        "“Best value” is a way to sort search results: it is the rating's z-score minus the workload's z-score, so high rating and light workload come first. The z-scores use the mean and standard deviation of all courses with at least 10 evaluation responses and both averages. Courses outside that group have no best-value score and come last.",
      ],
    },
    {
      id: "limits",
      title: "What the numbers can't tell you",
      paras: [
        "Grades and evaluations describe the students who took a course before you, in the terms DTU published. Teachers, exams and course content change. Use the numbers to compare and to ask better questions, not as a promise.",
      ],
    },
  ],
  da: [
    {
      id: "grades",
      title: "Karakterer",
      paras: [
        "Karaktererne kommer fra karakterer.dtu.dk som antal studerende pr. karakter for hver eksamenstermin. DTU samler syge, udeblevne og ikke godkendte som “fraværende”.",
      ],
      list: [
        "Karaktergennemsnit = Σ(karakter × studerende) ÷ studerende med en 7-trinskarakter. 7-trinskaraktererne er 12, 10, 7, 4, 02, 00 og −3. Afrundet til 2 decimaler, vist med 1.",
        "Bestået = 12, 10, 7, 4, 02 og “bestået”. Ikke bestået = 00, −3 og “ikke bestået”.",
        "Beståelses- og dumpeprocent = bestået eller ikke bestået ÷ alle kategorier, også fraværende. Afrundet til 1 decimal, vist som hele procenter.",
        "Et kursus regnes som bestået/ikke bestået, når studerende med en 7-trinskarakter højst udgør en tiendedel af dem, der er bedømt bestået eller ikke bestået. Så har det intet gennemsnit.",
        "For et helt kursus lægges antallene fra alle terminer sammen først. Gennemsnit af gennemsnit bruges aldrig.",
      ],
    },
    {
      id: "hidden",
      title: "Skjult og for få",
      paras: ["Små grupper siger ikke meget om et kursus, så vi er forsigtige med dem."],
      list: [
        "Skjult: DTU tilbageholder karaktererne for en termin, når 3 studerende eller færre gik til eksamen. Så skriver vi det og viser ingen tal.",
        "For få: under 5 studerende viser vi antal, men intet gennemsnit, beståelsesprocent eller andele i procent.",
        "Lille stikprøve: under 30 studerende eller besvarelser er et tal markeret med en prik og ordene “lille stikprøve”.",
        "Færre end 10 evalueringsbesvarelser: der vises en kort advarsel under spørgsmålet.",
        "Ingen data og 0 er to forskellige ting. Et manglende tal vises som “Ingen data” og springes over i gennemsnit og sortering.",
      ],
    },
    {
      id: "evaluations",
      title: "Evalueringer",
      paras: ["Evalueringerne kommer fra evaluering.dtu.dk. Hvert spørgsmål har svar fra 1 til 5."],
      list: [
        "Gennemsnit af et spørgsmål = Σ(svar × besvarelser) ÷ besvarelser, afrundet til 2 decimaler.",
        "Vurdering = gennemsnittet af svarene om læring, motivation og feedback lagt sammen. Arbejdsbyrde indgår ikke i vurderingen.",
        "Arbejdsbyrde = det gennemsnitlige svar på “den tid, jeg brugte på kurset, var…”: 1 er meget mindre end forventet efter ECTS, 3 som forventet og 5 meget mere.",
        "Overbelastet = studerende, der svarede 4 eller 5 på arbejdsbyrde ÷ studerende, der svarede på spørgsmålet om arbejdsbyrde, med 1 decimal. Vises først fra 10 besvarelser.",
        "Evalueringer fra alle terminer lægges sammen, så en termin med flere besvarelser vejer tungere.",
      ],
    },
    {
      id: "students",
      title: "Studerende pr. termin",
      paras: [
        "Et kursus kan have en stor eksamen i hovedterminen og en lille reeksamen senere. For ikke at blande dem sammen regnes en termin som et rigtigt forløb, når dens studerende er flere end gennemsnittet af alle terminer × (0,05 + gennemsnitsandelen, der ikke bestod) × 1,5. Den største termin tæller altid.",
        "Studerende pr. termin er det afrundede gennemsnit af de rigtige forløb. Terminer med kun reeksamen er mærket i karakterhistorikken.",
      ],
    },
    {
      id: "best-value",
      title: "Bedste værdi",
      paras: [
        "“Bedste værdi” er en måde at sortere søgeresultater på: det er vurderingens z-værdi minus arbejdsbyrdens z-værdi, så høj vurdering og lav arbejdsbyrde kommer først. Z-værdierne bruger gennemsnit og standardafvigelse for alle kurser med mindst 10 evalueringsbesvarelser og begge gennemsnit. Kurser uden for den gruppe har ingen score for bedste værdi og kommer til sidst.",
      ],
    },
    {
      id: "limits",
      title: "Hvad tallene ikke kan fortælle dig",
      paras: [
        "Karakterer og evalueringer beskriver de studerende, der tog kurset før dig, i de terminer DTU har offentliggjort. Undervisere, eksamener og indhold ændrer sig. Brug tallene til at sammenligne og til at stille bedre spørgsmål, ikke som et løfte.",
      ],
    },
  ],
};
