import Link from "next/link";
import { cn } from "@/lib/utils";

const LOOK = {
  md: "min-w-[3.625rem] px-1.5 py-[3px] text-detail",
  lg: "px-3 py-1.5 text-body",
};

/** A course code. With `href` it is a link: at most one link to a course in one card, so inside a card it stays plain. */
export function CourseCode({ code, size = "md", dark, href, className }: { code: string; size?: keyof typeof LOOK; dark?: boolean; href?: string; className?: string }) {
  const cls = cn(
    "inline-block w-fit shrink-0 rounded-sm text-center font-semibold whitespace-nowrap tabular-nums",
    LOOK[size],
    dark ? "bg-inverse text-inverse-foreground" : "bg-muted",
    href && "relative text-primary underline-offset-2 hover:text-primary-hover hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-[9px]",
    className,
  );
  return href ? (
    <Link prefetch={false} href={href} className={cls}>
      {code}
    </Link>
  ) : (
    <span className={cls}>{code}</span>
  );
}
