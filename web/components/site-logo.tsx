import { CompassMark } from "@/components/compass-mark";

/** Mark and name, for the header and the footer (`dark`: on a dark surface, without the mark's tile). */
export function SiteLogo({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-heading text-lg leading-7 font-semibold tracking-[-0.005em] whitespace-nowrap lg:text-[1.375rem]">
      <CompassMark small tile={!dark} className="size-8" />
      DTU Compass
    </span>
  );
}
