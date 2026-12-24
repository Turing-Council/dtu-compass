import { type CompassCourse, packCourses, scatter } from "@/lib/compass";
import { EN } from "@/lib/i18n";

// Fictional (made-up codes 00001…, DESIGN.md) in the shape of get_dataset_info(include=["workloads"]) and `metric_limits`.
const limits = { low_max: 3.1, high_min: 3.7, decimals: 1, min_sample: 30 };
const SIZES = { KU: 5, "01": 13, "02": 64, "10": 28, "12": 32, "22": 34, "23": 18, "25": 26, "26": 20, "27": 17, "28": 28, "30": 21, "34": 50, "41": 78, "42": 24, "46": 28, "47": 14, "62": 70 };

const courses: CompassCourse[] = Object.entries(SIZES)
  .flatMap(([department_code, n]) => Array<string>(n).fill(department_code))
  .map((department_code, i) => {
    const code = String(i + 1).padStart(5, "0");
    const bell = (scatter(`${code}a`) + scatter(`${code}b`) + scatter(`${code}c`)) / 3;
    return { code, department_code, workload: Math.round((1.9 + bell * 3) * 10) / 10, votes: Math.round(400 * scatter(`${code}d`) ** 3) };
  });

const names: Record<string, string> = EN.t.compass.names;
export const COMPASS_SAMPLE = {
  pack: packCourses(courses, limits, 5),
  departments: Object.entries(SIZES).map(([code, count]) => ({ code, name: names[code] ?? null, count })),
  limits,
  best: "00300",
};
