"use client";

import { useState } from "react";
import { ProgrammeRing } from "@/components/programme-ring";
import type { CodeStatus, Requirements } from "@/lib/programme";
import { RequirementsPanel } from "../plan/requirements";

const codes = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i).padStart(5, "0"));
const group = (id: string, label: string, list: string[], rest: object = {}) => ({
  id, label, codes: list, min_ects: null, max_ects: null, min_courses: null, planned_ects: 0, passed_ects: 0, courses: [], met: false, ...rest,
});

// Fictional (made-up codes 00001…, DESIGN.md): a programme in the shape `validate_plan` returns as `requirements`.
const SAMPLE: Requirements = {
  programme: "msc-example",
  programme_name: "MSc Example programme (sample data)",
  intake: "2025-autumn",
  total_ects: 120,
  source_url: "https://www.dtu.dk/",
  spec_url: "https://student.dtu.dk/",
  categories: [
    { kind: "foundation", required_ects: 10, planned_ects: 10, passed_ects: 10, groups: [group("inno", "Innovation", ["00045", "00046"], { min_ects: 10, max_ects: 10, planned_ects: 10, passed_ects: 10, courses: ["00045"], met: true })] },
    {
      kind: "programme",
      required_ects: 50,
      planned_ects: 30,
      passed_ects: 10,
      groups: [
        group("core", "Core courses", codes(1, 6), { min_courses: 2, planned_ects: 10, passed_ects: 5, courses: ["00001", "00002"], met: true }),
        group("bridge", "Bridge course", codes(7, 2), { min_courses: 1, planned_ects: 5, courses: ["00007"], met: true }),
        group("rest", "Other programme courses", codes(9, 36), { planned_ects: 15, passed_ects: 5, courses: ["00009", "00010", "00011"] }),
      ],
    },
    { kind: "elective", required_ects: 30, planned_ects: 12.5, passed_ects: 0, groups: [group("free", "Free electives", [], { planned_ects: 12.5 })] },
    { kind: "thesis", required_ects: 30, planned_ects: 0, passed_ects: 0, groups: [] },
  ],
  item_category: [],
  not_counted: ["00099"],
  notes_untrusted: ["Courses from other universities need approval. <b>Plain text only</b>, never HTML."],
};

const TITLES = Object.fromEntries(codes(1, 60).map((c) => [c, `Example course ${c}`]));
const START: CodeStatus = { "00001": "passed", "00002": "planned", "00007": "planned", "00009": "passed", "00010": "planned", "00011": "planned", "00045": "passed" };

/** The ring and the panel on fixture data; "+ Plan" marks a course as in plan so reviewers can click through. */
export function ProgrammeDemo({ s }: { s: Record<string, string> }) {
  const [status, setStatus] = useState<CodeStatus>(START);
  return (
    <div className="flex flex-col gap-8">
      <ProgrammeRing req={SAMPLE} s={s} locale="en" />
      <RequirementsPanel req={SAMPLE} s={s} locale="en" titles={TITLES} status={status} onAdd={(c) => setStatus((p) => ({ ...p, [c]: "planned" }))} />
    </div>
  );
}
