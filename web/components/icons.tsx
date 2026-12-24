import type { SVGProps } from "react";

/*
 * The seven icons that are our own drawings; every other icon comes from lucide-react (24 px box, stroke 1.75).
 * They take the colour of the text. Decorative unless you give them a name: the words beside them carry the meaning.
 */

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" fill="currentColor" aria-hidden={props["aria-label"] ? undefined : true} role={props["aria-label"] ? "img" : undefined} {...props}>
      {children}
    </svg>
  );
}

/** Rating. The fill is the text colour; the thin edge is --star-edge, so the yellow star is seen on white. */
export function StarFilled(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="m12 4 2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" stroke="var(--star-edge)" strokeWidth={1.2} />
    </Icon>
  );
}

/** Higher than normal. */
export function TriangleUp(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M12 6l6.5 11h-13z" />
    </Icon>
  );
}

/** Lower than normal. */
export function TriangleDown(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M12 18 5.5 7h13z" />
    </Icon>
  );
}

/** The exclamation mark in the round mark of a problem. */
export function Bang(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M12 5.5v8M12 18.5h.01" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
    </Icon>
  );
}

function Bars({ on, ...props }: SVGProps<SVGSVGElement> & { on: 1 | 2 | 3 }) {
  return (
    <Icon {...props}>
      <rect x={3} y={15} width={5} height={6} rx={1.5} />
      <rect x={9.5} y={9} width={5} height={12} rx={1.5} opacity={on > 1 ? undefined : 0.3} />
      <rect x={16} y={3} width={5} height={18} rx={1.5} opacity={on > 2 ? undefined : 0.3} />
    </Icon>
  );
}

/** Workload: light. */
export const Bars1 = (props: SVGProps<SVGSVGElement>) => <Bars on={1} {...props} />;
/** Workload: normal. */
export const Bars2 = (props: SVGProps<SVGSVGElement>) => <Bars on={2} {...props} />;
/** Workload: heavy. */
export const Bars3 = (props: SVGProps<SVGSVGElement>) => <Bars on={3} {...props} />;
