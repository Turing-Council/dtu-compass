"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ProgrammeRing } from "@/components/programme-ring";
import { ects } from "@/lib/format";
import { ordinal } from "@/lib/plan";
import { codeStatus, curriculumCodes, intakeName, intakeTerms, type Programme, pickProgramme, type Requirements } from "@/lib/programme";
import { courseInfo } from "./actions";
import { RequirementsPanel } from "./requirements";
import { type Info, PHONE, type S, SELECT } from "./shared";

/**
 * "MSc programme" and "Intake" (PLAN-13): the programmes with rules (get_dataset_info) and September or February of a
 * year. Choosing them sets the plan's `programme` and its first term, the intake the rules are taken for. `row`: the
 * fields sit in the plan options row, not in a form's column.
 */
export function ProgrammeFields({ s, programmes, programme, start, onChange, row }: { s: S; programmes: Programme[]; programme: string | null; start: string; onChange: (v: { programme: string | null; start_term: string }) => void; row?: boolean }) {
  const chosen = programmes.find((p) => p.code === programme);
  const label = row ? "flex w-48 min-w-0 flex-col gap-1 max-md:w-full" : "flex min-w-0 flex-col gap-1";
  const intakes = chosen ? [...new Set([...intakeTerms(chosen.intake_from, new Date()), start])].sort((a, b) => ordinal(a) - ordinal(b)) : [];
  return (
    <>
      <label className={label}>
        <span className="label-mono text-muted-foreground">{s.prog_mscProgramme}</span>
        <select className={`${SELECT} h-11`} value={chosen?.code ?? ""} onChange={(e) => onChange(pickProgramme(programmes, e.target.value, start, new Date()))}>
          <option value="">{s.prog_noProgramme}</option>
          {programmes.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {chosen && (
        <label className={label}>
          <span className="label-mono text-muted-foreground">{s.prog_intake}</span>
          <select className={`${SELECT} h-11`} value={start} onChange={(e) => onChange({ programme: chosen.code, start_term: e.target.value })}>
            {intakes.map((t) => (
              <option key={t} value={t}>
                {intakeName(s, t)}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

/**
 * Programme progress above the board (PLAN-13): the ring, and the requirements panel behind a disclosure. On phones the
 * card starts folded to one line (programme and ECTS planned), so the board stays within reach. The panel's titles and
 * the courses' periods (for `onAdd`'s term) are fetched once, when the panel is first opened.
 */
export function ProgressCard({ s, locale, req, items, onAdd }: { s: S; locale: "en" | "da"; req: Requirements; items: { code: string; status: string }[]; onAdd: (code: string, periods: string[]) => void }) {
  const id = useId();
  const [open, setOpen] = useState(() => !matchMedia(PHONE).matches);
  const [wanted, setWanted] = useState(false);
  const [courses, setCourses] = useState<Info>({});
  const asked = useRef(new Set<string>());
  const codes = useMemo(() => curriculumCodes(req), [req]);
  useEffect(() => {
    if (!wanted) return;
    const todo = codes.filter((c) => !asked.current.has(c));
    todo.forEach((c) => asked.current.add(c));
    for (let n = 0; n < todo.length; n += 100) {
      const batch = todo.slice(n, n + 100); // get_courses takes up to 100 codes
      const undo = () => batch.forEach((c) => asked.current.delete(c));
      courseInfo(batch).then((res) => (Array.isArray(res) ? setCourses((old) => ({ ...old, ...Object.fromEntries(res.map((c) => [c.code, c])) })) : undo()), undo);
    }
  }, [wanted, codes]);
  const titles = useMemo(() => Object.fromEntries(Object.values(courses).flatMap((c) => (c.title ? [[c.code, c.title]] : []))), [courses]);
  const planned = req.categories.reduce((a, c) => a + c.planned_ects, 0);
  return (
    <section aria-labelledby={`${id}-h`} className="glass mt-6 rounded-lg border p-5 max-md:p-4">
      <h2 id={`${id}-h`}>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-3 text-left select-none">
          <span className="mr-auto min-w-0">
            <span className="font-semibold">{s.prog_ringTitle}</span>
            <span className="block truncate text-caption font-normal text-muted-foreground">{req.programme_name}</span>
          </span>
          <span className="label-mono whitespace-nowrap tabular-nums">
            {ects(planned, locale)} / {ects(req.total_ects, locale)}
            <span className="max-md:sr-only"> ECTS</span>
          </span>
          <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      <div id={`${id}-body`} className={`${open ? "flex" : "hidden"} mt-4 flex-col gap-6`}>
        <ProgrammeRing req={req} s={s} locale={locale} />
        <details onToggle={(e) => e.currentTarget.open && setWanted(true)}>
          <summary className="cursor-pointer py-1 text-caption text-link underline underline-offset-4 max-md:min-h-11 max-md:py-2.5">{s.prog_requirements}</summary>
          <div className="mt-4">
            <RequirementsPanel req={req} s={s} locale={locale} titles={titles} status={codeStatus(items)} onAdd={(code) => onAdd(code, courses[code]?.periods ?? [])} />
          </div>
        </details>
      </div>
    </section>
  );
}
