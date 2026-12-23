// The brand mark, a ring with a needle whose red half points up and right, and the colours of files that can't read CSS
// variables (icons, share images). Drawn once here: components/compass-mark.tsx, the share image and
// scripts/brand-icons.mjs use it. No framework imports, so node can load this file directly.

/** Hex values of the light theme's tokens; `redOnDark` is the needle on dark ground in both themes. */
export const BRAND = {
  ink: "#1A1717", // --foreground
  inkSoft: "#5F5757", // --muted-foreground
  well: "#F1EDED", // --muted
  white: "#FFFFFF", // --card
  red: "#990000", // --primary
  redOnDark: "#F0626A", // --footer-accent
} as const;

/** The mark in a 32 px box; `disc` is the white ground inside the ring, for files only. */
export const MARK = {
  box: 32,
  ring: { r: 13, width: 2.4 },
  disc: 12.8,
  red: "M22.2 9.8L18 18L14 14Z",
  dark: "M9.8 22.2L14 14L18 18Z",
} as const;

/** The small mark in a 16 px box, for icon files up to 32 px: the ring fills the file and the needle is wider. */
export const MARK_SMALL = {
  box: 16,
  ring: { r: 7.25, width: 1.5 },
  disc: 7.25,
  red: "M12.4 3.6L9.6 9.6L6.4 6.4Z",
  dark: "M3.6 12.4L6.4 6.4L9.6 9.6Z",
} as const;
