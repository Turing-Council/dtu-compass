import { GradeDistribution } from "@/components/grade-distribution";
import { Badge } from "@/components/ui/badge";
import type { I18n } from "@/lib/i18n";
import { SAMPLE_COURSE } from "@/lib/sample-data";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";

/**
 * Home hero visual (DESIGN.md "Home"): three glass cards on a CSS `perspective` tilt inside a glowing orbit ring,
 * drawn from the fictional sample course only and labelled "Sample data". Only the front card (the course) has
 * text; the two behind it (evaluations, prerequisites) are blurred shapes, so no text ever sits on a blur.
 * Pure CSS: nothing to load. Hidden below `lg`; the tilt is flattened under reduced motion and the orbit stops.
 */
export function HeroStack({ i18n }: { i18n: I18n }) {
  const { t } = i18n;
  return (
    <div className="relative mx-auto hidden aspect-[1/1.2] w-full max-w-[34rem] [perspective:1400px] lg:block">
      <div aria-hidden className="absolute inset-x-[3%] top-[8%] aspect-square rounded-full border border-glow/30 shadow-[0_0_90px_-24px_var(--glow),inset_0_0_70px_-36px_var(--glow)]" />
      <div aria-hidden className="absolute inset-x-[3%] top-[8%] aspect-square motion-safe:animate-[spin_60s_linear_infinite]">
        <span className="absolute top-0 left-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-glow shadow-[0_0_18px_var(--glow)]" />
      </div>
      <div className="absolute inset-0 [transform-style:preserve-3d] [transform:rotateX(9deg)_rotateY(-15deg)] motion-reduce:[transform:none]">
        {/* Back: prerequisites, as outlined nodes on a line. */}
        <div aria-hidden className="glass absolute top-[1%] left-[2%] flex h-[15%] w-[56%] items-center justify-between gap-3 rounded-lg border px-5 opacity-80 blur-[3px] [transform:translateZ(-140px)]">
          <span className="h-7 w-14 rounded-md border border-border-strong" />
          <span className="h-px flex-1 bg-border-strong" />
          <span className="h-7 w-14 rounded-md border border-glow/60 bg-glow/20" />
          <span className="h-px flex-1 bg-border-strong" />
          <span className="h-7 w-14 rounded-md border border-border-strong" />
        </div>
        {/* Middle: evaluations, as meters. */}
        <div aria-hidden className="glass absolute top-[11%] right-[1%] flex h-[19%] w-[58%] flex-col justify-center gap-3.5 rounded-lg border px-6 opacity-90 blur-[2px] [transform:translateZ(-70px)]">
          {[84, 66, 48].map((w) => (
            <span key={w} className="h-2 rounded-full bg-border-strong">
              <span className="block h-full rounded-full bg-gradient-to-r from-glow to-foreground" style={{ width: `${w}%` }} />
            </span>
          ))}
        </div>
        {/* Front: the course. */}
        <div className="glass absolute right-[2%] bottom-[5%] left-[4%] rounded-lg border p-5 shadow-[0_24px_60px_-24px_var(--focus-shadow)] [transform:translateZ(20px)]">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold">
              <span className="label-mono mr-1.5 rounded-md border bg-glass-hover px-1.5 py-0.5">{SAMPLE_COURSE.code}</span>
              {t.home.sampleTitle}
            </p>
            <Badge variant="neutral">{t.home.sampleBadge}</Badge>
          </div>
          <GradeDistribution grades={SAMPLE_COURSE.grades} caption={t.home.sampleCaption} className="mt-4" i18n={i18n} thresholds={FALLBACK_THRESHOLDS} />
        </div>
      </div>
    </div>
  );
}
