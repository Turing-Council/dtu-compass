// Fictional sample data for the landing page and /styleguide. The course code and title are made up
// on purpose so invented numbers are never attached to a real DTU course.
export const SAMPLE_COURSE = {
  code: "00000",
  title: "Example course",
  ects: 7.5,
  level: "Bachelor",
  grades: { "12": 38, "10": 61, "7": 84, "4": 52, "02": 29, "00": 21, "-3": 9 },
  caption: "Sample data · fictional exam term",
} as const;

// Fictional semester plan for the home page preview: [code, ECTS] per course, one list per semester.
export const SAMPLE_PLAN: readonly (readonly (readonly [string, number])[])[] = [
  [["00000", 7.5], ["00001", 7.5], ["00002", 5]],
  [["00003", 7.5], ["00004", 7.5], ["00005", 5]],
  [["00006", 7.5], ["00007", 5]],
];
