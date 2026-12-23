// The prose around the formulas on /methodology (ADM-01). The formulas themselves, in both languages, and
// the thresholds they use come from get_dataset_info (`formulas[]`, built in backend/dtuca/domain/formulas.py);
// each one is shown under the section named by its id prefix (`grades.average` -> "grades").
import type { Locale, Section } from "./i18n";

export const METHODOLOGY_PROSE: Record<Locale, Section[]> = {
  en: [
    {
      id: "grades",
      title: "Grades",
      paras: [
        "Grades come from karakterer.dtu.dk as a count of students per grade for each exam term. DTU groups sick, no-show and not approved together as “absent”.",
      ],
    },
    {
      id: "levels",
      title: "Low and high",
      paras: ["The rule looks at the number you see on the page."],
    },
    {
      id: "hidden",
      title: "Hidden and too few",
      paras: ["Small groups say little about a course, so we are careful with them."],
    },
    {
      id: "evaluations",
      title: "Evaluations",
      paras: ["Evaluations come from evaluering.dtu.dk. Each question has answers from 1 to 5."],
    },
    {
      id: "students",
      title: "Students per term",
      paras: [
        "A course can have a big exam in the main term and a small re-exam later. A term counts as a real run when it has clearly more students than the average term, and the largest term always counts. Students per term is the average over the real runs.",
      ],
    },
    {
      id: "best-value",
      title: "Best value",
      paras: [
        "“Best value” is a way to sort search results: a high rating and a light workload come first. Courses with too few evaluation responses have no score and come last.",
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
    },
    {
      id: "levels",
      title: "Lav og høj",
      paras: ["Reglen ser på det tal, du ser på siden."],
    },
    {
      id: "hidden",
      title: "Skjult og for få",
      paras: ["Små grupper siger ikke meget om et kursus, så vi er forsigtige med dem."],
    },
    {
      id: "evaluations",
      title: "Evalueringer",
      paras: ["Evalueringerne kommer fra evaluering.dtu.dk. Hvert spørgsmål har svar fra 1 til 5."],
    },
    {
      id: "students",
      title: "Studerende pr. termin",
      paras: [
        "Et kursus kan have en stor eksamen i hovedterminen og en lille reeksamen senere. En termin regnes som et rigtigt forløb, når den har tydeligt flere studerende end en gennemsnitlig termin, og den største termin tæller altid. Studerende pr. termin er gennemsnittet af de rigtige forløb.",
      ],
    },
    {
      id: "best-value",
      title: "Bedste værdi",
      paras: [
        "“Bedste værdi” er en måde at sortere søgeresultater på: høj vurdering og lav arbejdsbyrde kommer først. Kurser med for få evalueringsbesvarelser har ingen score og kommer til sidst.",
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
