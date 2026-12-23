import type { ReactNode, SVGProps } from "react";

// Our own drawings, for what lucide-react does not have. Used like a lucide icon: size with `className`, colour with
// the text colour, always decorative (the word beside it says it).

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export const TriangleUpIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 6L18.5 17H5.5L12 6Z" fill="currentColor" />
  </Icon>
);

export const TriangleDownIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 18L5.5 7H18.5L12 18Z" fill="currentColor" />
  </Icon>
);

/** The mark of a problem, inside a round signal. */
export const BangIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 5.5V13.5M12 18.5H12.01" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </Icon>
);

export const StarFilledIcon = (props: IconProps) => (
  <Icon {...props}>
    <path
      d="M12 4L14.5 9.2L20.2 10L16.1 14L17.1 19.7L12 17L6.9 19.7L7.9 14L3.8 10L9.5 9.2L12 4Z"
      className="fill-star stroke-star-edge"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </Icon>
);

/** Three bars, `level` of them full: how much work a course is. */
export const BarsIcon = ({ level, ...props }: IconProps & { level: 1 | 2 | 3 }) => (
  <Icon {...props}>
    {[
      [3, 15, 6],
      [9.5, 9, 12],
      [16, 3, 18],
    ].map(([x, y, height], i) => (
      <rect key={x} x={x} y={y} width="5" height={height} rx="1.5" fill="currentColor" opacity={i < level ? undefined : 0.3} />
    ))}
  </Icon>
);
