import { Input } from "@/components/ui/input";
import type { DatasetInfo } from "@/lib/api/client";
import { periodLabel } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { FILTERS, type FilterKey, type SearchState } from "@/lib/search-params";

export function deptName(info: DatasetInfo, code: string) {
  const name = info.departments.find((d) => d.code === code)?.name;
  return name ? `${code} ${name}` : code;
}

/**
 * The shared course filters (SRCH-02/03, REC-03) as plain form fields named like the /search URL keys
 * (lib/search-params.ts): level, language, period, rating and workload; the rarely used rest (ECTS, department, exam,
 * …) under "More filters", open when one of them is set (Hick, T9).
 * Used by Explore (/search). `counts` (facet counts) is optional.
 */
export function FilterFields({
  info,
  state,
  counts,
  i18n,
}: {
  info: DatasetInfo;
  state: SearchState;
  counts?: Record<string, Record<string, number>>;
  i18n: I18n;
}) {
  const { t, label } = i18n;
  const s18 = t.searchPage;
  return (
    <>
      <Facet title={s18.level} field="level" values={info.levels} state={state} counts={counts} label={label} />
      <Facet title={s18.language} field="lang" values={info.languages} state={state} counts={counts} label={label} />
      <Facet title={s18.period} field="period" values={info.periods} state={state} counts={counts} label={(p) => periodLabel(p, t.periods)} />
      {/* SRCH-03: rating and workload (1–5). The intent box sets these from "highly rated" and "not too heavy". */}
      <div className="grid grid-cols-2 gap-3 border-t py-4">
        <Range name="rating_min" label={t.explore.rating} value={state.rating_min?.[0]} options={["3", "3.5", "4", "4.5"]} any={t.explore.any} />
        <Range name="workload_max" label={t.explore.workload} value={state.workload_max?.[0]} options={["2", "2.5", "3", "3.5", "4"]} any={t.explore.any} />
      </div>
      <details className="border-t py-4" open={["ects_min", "ects_max", "dept", "exam", "scale", "slot", "xday", "campus"].some((k) => state[k])}>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">{s18.more}</summary>
        <fieldset className="border-t py-4">
          <legend className="label-mono float-left mb-3 w-full text-muted-foreground">{s18.ects}</legend>
          <div className="clear-left flex items-center gap-2">
            <NumberInput name="ects_min" label={s18.minEcts} value={state.ects_min?.[0]} placeholder={s18.min} />
            <span aria-hidden className="text-muted-foreground">–</span>
            <NumberInput name="ects_max" label={s18.maxEcts} value={state.ects_max?.[0]} placeholder={s18.max} />
          </div>
        </fieldset>
        <Facet
          title={s18.department}
          field="dept"
          values={info.departments.map((d) => d.code)}
          state={state}
          counts={counts}
          label={(code) => deptName(info, code).replace(/\bDepartment of /i, "")}
          scroll
        />
        <Facet title={s18.exam} field="exam" values={info.exam_forms} state={state} counts={counts} label={label} />
        <Facet title={s18.scale} field="scale" values={info.grading_scales} state={state} counts={counts} label={label} />
        <Facet title={s18.campus} field="campus" values={info.campuses} state={state} counts={counts} label={label} />
        <Facet title={s18.slot} field="slot" values={info.slots} state={state} counts={counts} columns />
        <Facet
          title={s18.notOn}
          field="xday"
          values={info.weekdays.filter((d) => d in t.weekdays)}
          state={state}
          label={(d) => t.weekdays[d]}
        />
      </details>
    </>
  );
}

function Facet({
  title,
  field,
  values,
  state,
  counts,
  label = (v) => v,
  scroll,
  columns,
}: {
  title: string;
  field: FilterKey;
  values: string[];
  state: SearchState;
  counts?: Record<string, Record<string, number>>;
  label?: (v: string) => string;
  scroll?: boolean;
  columns?: boolean;
}) {
  if (values.length === 0) return null;
  const chosen = state[field] ?? [];
  const known = counts?.[FILTERS[field].api];
  return (
    <fieldset className="border-t py-4">
      <legend className="label-mono float-left mb-3 w-full text-muted-foreground">{title}</legend>
      {/* Each value is a pill. The checkbox is an empty ring laid over it (so it keeps its native role, keyboard and
          focus ring); a checked pill gets a tick as well as a tint (a glyph, not an icon component, so it stays plain markup), so colour is never the only signal. The padding
          cancelled by a negative margin leaves room for the focus ring inside a scrolling list. */}
      <ul className={`clear-left -m-1.5 flex flex-wrap gap-2 p-1.5 ${scroll ? "edge-fade-y max-h-64 overflow-y-auto" : ""}`}>
        {values.map((v) => {
          const n = known ? (known[v] ?? 0) : null;
          const on = chosen.includes(v);
          return (
            <li key={v} className={scroll ? "w-full" : "max-w-full"}>
              {/* Long names (departments, in the scrolling list) get full-width rows: a wrapped pill reads as a blob. */}
              <label className={`group/pill relative min-h-9 max-w-full items-center gap-1.5 border px-3 text-caption pointer-coarse:min-h-11 ${scroll ? "flex w-full rounded-lg py-1.5" : "inline-flex rounded-full"} has-checked:border-glow/70 has-checked:bg-glow/20 ${n === 0 && !on ? "border-border text-muted-foreground opacity-60" : `cursor-pointer border-border-strong hover:bg-glass-hover ${scroll ? "transition-colors" : "tactile-sm"}`}`}>
                <input type="checkbox" name={field} value={v} defaultChecked={on} disabled={n === 0 && !on} className={`absolute inset-0 size-full cursor-[inherit] appearance-none ${scroll ? "rounded-lg" : "rounded-full"}`} />
                {/* T3: once the island is live, a tick fades in (120 ms: filters are frequent) when the pill is checked; it is new to
                    the layout, hence @starting-style. Server-rendered ticks never animate. */}
                <span aria-hidden className="hidden shrink-0 group-has-checked/pill:inline [[data-live]_&]:transition-opacity [[data-live]_&]:duration-120 [[data-live]_&]:starting:opacity-0">
                  ✓
                </span>
                <span className={`min-w-0 ${columns ? "font-mono" : ""}`}>{label(v)}</span>
                {n !== null && !columns && <span className="ml-auto pl-2 font-mono text-label text-muted-foreground tabular-nums">{n}</span>}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function Range({ name, label, value, options, any }: { name: string; label: string; value?: string; options: string[]; any: string }) {
  // A value from the URL that isn't one of the steps (e.g. 3.2 from an agent's link) is still shown, not silently dropped.
  const all = value && !options.includes(value) ? [...options, value] : options;
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="label-mono text-muted-foreground">{label}</span>
      <select name={name} defaultValue={value ?? ""} data-default="" className="h-11 rounded-full border border-border-strong bg-transparent px-3 text-caption text-foreground sm:pointer-fine:h-9">
        <option value="">{any}</option>
        {all.map((v) => (
          <option key={v} value={v}>
            {v} / 5
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberInput({ name, label, value, placeholder }: { name: string; label: string; value?: string; placeholder: string }) {
  return (
    <label className="min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <Input type="number" name={name} min={0} step={0.5} inputMode="decimal" defaultValue={value} placeholder={placeholder} className="h-9 rounded-full px-4 pointer-coarse:h-11" />
    </label>
  );
}
