import { Plus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Signal } from "@/components/signal";
import { ectsText, fill, type Locale } from "@/lib/plan-text";
import { cn } from "@/lib/utils";

/** The dashed row that adds something: a course, the thesis, a semester. */
export function AddRow({ children, className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex min-h-(--control-md) w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-input px-3 py-2 text-detail font-semibold text-link tactile hover:bg-accent disabled:text-muted-foreground",
        className,
      )}
    >
      <Plus aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
      {children}
    </button>
  );
}

/** A three-week period under a semester: its courses (`children`, `PlanItem`s) and "Add 3-week course" (`onAdd`), which names the period (`name`) for a screen reader. `look`: a course held over it may be dropped. */
export function ShortPeriod({ title, name, onAdd, look, children, s, ...props }: { title: string; name?: string; onAdd?: () => void; look?: "drop"; children?: ReactNode; s: Record<string, string> } & Omit<ComponentProps<"section">, "title">) {
  return (
    <section aria-label={title} {...props} className={`flex flex-col gap-2 rounded-[0.625rem] p-3 ${look ? "bg-accent outline outline-primary" : "bg-muted"}`}>
      <h3 className="text-detail font-semibold">{title}</h3>
      {children && <ul className="flex flex-col gap-2">{children}</ul>}
      {onAdd && (
        <button type="button" onClick={onAdd} className="hit-pad min-h-6 flex w-fit items-center gap-1 rounded-xs text-left text-detail font-semibold text-link underline-offset-4 hover:underline">
          <Plus aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
          <span>
            {s.addShort}
            {name && <span className="sr-only">, {name}</span>}
          </span>
        </button>
      )}
    </section>
  );
}

const LOOK = {
  plain: "",
  /** A course is held over it and may be dropped */
  drop: "lg:border-primary lg:bg-accent lg:outline lg:outline-primary",
  /** A course is held that can't go here: its name and the reason (`notice`) stay clear, what is in it turns pale and says it is not active */
  off: "",
};

/**
 * One semester: its name and ECTS, its week, its courses (`children`, `PlanItem`s), the row that adds one (`add`) and the
 * three-week periods after it (`shorts`, `ShortPeriod`s). On a computer it is one white card; on a phone the week has its
 * own card and the courses lie on the page.
 * `titleId` goes on the title, which can take the focus (`tabIndex -1`). `note`: a quiet line ("Teaching is over").
 */
export function SemesterCard({
  title,
  titleId,
  ects,
  target,
  week,
  weekLink,
  note,
  notice,
  add,
  shorts,
  look = "plain",
  children,
  s,
  locale,
  className,
  ...props
}: {
  title: string;
  titleId: string;
  ects: number;
  target: number;
  week: ReactNode;
  /** "Open timetable", only on a phone */
  weekLink?: ReactNode;
  note?: ReactNode;
  /** Why a held course can't go here, over the courses */
  notice?: ReactNode;
  add?: ReactNode;
  shorts?: ReactNode;
  look?: keyof typeof LOOK;
  s: Record<string, string>;
  locale: Locale;
} & Omit<ComponentProps<"section">, "title">) {
  const pale = (className = "") => (look === "off" ? ({ role: "group", "aria-disabled": true, className: `${className} opacity-50` } as const) : { className });
  return (
    <section aria-labelledby={titleId} {...props} className={cn("flex min-w-0 flex-col gap-3.5 lg:rounded-xl lg:border lg:bg-card lg:p-4", LOOK[look], className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id={titleId} tabIndex={-1} className="rounded-xs text-section outline-offset-4 lg:text-card-title">
          {title}
        </h2>
        <SemesterEcts ects={ects} target={target} s={s} locale={locale} />
      </div>
      <div {...pale("max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:px-3.5 max-lg:pt-3.5 max-lg:pb-0.5")}>
        {week}
        <div className="flex min-h-11 items-center empty:min-h-3 lg:hidden">{weekLink}</div>
      </div>
      {(notice || children || note || add) && (
        <div className="flex flex-col gap-2">
          {notice && <p className="text-detail text-muted-foreground">{notice}</p>}
          {(children || note || add) && (
            <div {...pale("flex flex-col gap-2")}>
              {children && <ul className="flex flex-col gap-2">{children}</ul>}
              {note && <p className="text-detail text-muted-foreground">{note}</p>}
              {add}
            </div>
          )}
        </div>
      )}
      {shorts && <div {...pale("mt-auto flex flex-col gap-2")}>{shorts}</div>}
    </section>
  );
}

/** "15 of 30 ECTS"; nothing planned: "30 ECTS free"; more than 5 over the target: with a warning mark. */
function SemesterEcts({ ects, target, s, locale }: { ects: number; target: number; s: Record<string, string>; locale: Locale }) {
  if (!ects) return <p className="text-detail text-muted-foreground tabular-nums">{fill(s.ectsFree, { n: ectsText(target, locale) })}</p>;
  return (
    <p className="flex items-center gap-1 text-detail tabular-nums">
      {ects > target + 5 && <Signal kind="warning" size="sm" label={s.warning} />}
      <strong className="font-semibold">{ectsText(ects, locale)}</strong> {fill(s.ofEcts, { n: ectsText(target, locale) })}
    </p>
  );
}
