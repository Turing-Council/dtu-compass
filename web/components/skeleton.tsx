export type SkeletonOf = "course-card" | "row" | "tile" | "text" | "semester" | "plan-head";

const Bone = ({ className }: { className: string }) => <span className={`skeleton block max-w-full rounded-sm ${className}`} />;
const CARD = "rounded-xl border bg-card";

/**
 * The shape of something that is loading, at the size of the real thing, so nothing jumps. It shows after 300 ms (a fast
 * answer never flashes) and does not shimmer when the reader asks for less motion. Hidden from screen readers: the place
 * that loads says so itself (`aria-busy`, or a status with words).
 */
export function Skeleton({ of, className = "" }: { of: SkeletonOf; className?: string }) {
  return (
    <div aria-hidden className={`skeleton-late ${className}`}>
      {SHAPE[of]()}
    </div>
  );
}

const semesterCourse = (key: number) => (
  <div key={key} className="flex flex-col gap-2 rounded-md border p-3">
    <Bone className="h-4 w-28" />
    <Bone className="h-5 w-48" />
  </div>
);

const SHAPE: Record<SkeletonOf, () => React.ReactNode> = {
  "course-card": () => (
    <div className={`${CARD} flex flex-col gap-2.5 p-4 lg:h-64 lg:gap-3`}>
      <Bone className="h-6 w-16" />
      <Bone className="h-5 w-56 lg:h-4.5" />
      <Bone className="hidden h-4.5 w-40 lg:block" />
      <Bone className="h-3.5 w-44" />
      <div className="mt-auto flex items-end justify-between pt-1 lg:pt-0">
        <Bone className="h-4.5 w-27 lg:h-12" />
        <Bone className="h-5.5 w-24 lg:h-7 lg:w-14" />
      </div>
    </div>
  ),
  row: () => (
    <div className="flex items-center gap-3 border-b px-4 py-3">
      <Bone className="h-6 w-14 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Bone className="h-4 w-60" />
        <Bone className="h-3 w-35" />
      </div>
      <Bone className="h-5 w-12 shrink-0" />
    </div>
  ),
  tile: () => (
    <div className={`${CARD} flex flex-col gap-3.5 p-4`}>
      <Bone className="h-3.5 w-22" />
      <Bone className="h-8 w-28" />
      <Bone className="h-2.5 w-42" />
      <Bone className="h-3 w-30" />
      <Bone className="h-3 w-22" />
    </div>
  ),
  text: () => (
    <div className="flex flex-col gap-2.5">
      <Bone className="h-3.5 w-full" />
      <Bone className="h-3.5 w-19/20" />
      <Bone className="h-3.5 w-3/5" />
    </div>
  ),
  semester: () => (
    <div className="flex flex-col gap-3.5 lg:rounded-xl lg:border lg:bg-card lg:p-4">
      <div className="flex items-center justify-between">
        <Bone className="h-7 w-36 lg:h-6 lg:w-30" />
        <Bone className="h-4 w-20" />
      </div>
      <div className="flex gap-1 max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:p-3.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Bone key={i} className="h-23 flex-1 rounded-xs lg:h-18" />
        ))}
      </div>
      <div className="flex flex-col gap-2 lg:gap-3.5">
        {[0, 1, 2].map((i) => semesterCourse(i))}
        <Bone className="h-11 w-full rounded-md lg:h-10" />
      </div>
    </div>
  ),
  "plan-head": () => (
    <div className="flex flex-col gap-3 border-b lg:gap-5">
      <div className="flex items-center justify-between gap-3 lg:flex-col lg:items-start">
        <Bone className="h-8 w-48 lg:h-10 lg:w-70" />
        <Bone className="h-4 w-14 lg:w-110" />
      </div>
      <div className="flex items-center gap-4 lg:gap-8">
        <span className="skeleton block size-22 shrink-0 rounded-full mask-[radial-gradient(closest-side,transparent_72%,#000_73%)] lg:size-32" />
        <div className="grid flex-1 gap-2 lg:grid-cols-4 lg:gap-8">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Bone className="h-3.5 w-full lg:h-4 lg:w-32" />
              <Bone className="hidden h-6 w-16 lg:block" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-between py-3.5 lg:justify-start lg:gap-6 lg:pt-2 lg:pb-4">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-4 w-12 lg:w-18 lg:nth-[n+3]:hidden" />
        ))}
      </div>
    </div>
  ),
};
