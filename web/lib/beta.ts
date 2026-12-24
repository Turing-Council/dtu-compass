// The Beta tag (UX-06): its switch and its drawing, for components/beta-tag.tsx and the share image of a course. No
// framework imports, so node can load this file directly.

/**
 * While the site is a beta. `false` takes away every tag, the box behind the header's tag and the part on the Help page.
 * Only app/opengraph-image.png is a finished picture: replace it with docs/design/img/share-image-after-beta.png then.
 */
export const BETA: boolean = true;

/** One tick every 3 px, and every fifth is long. */
const STEP = 3;
const LONG = 5;
/** How far the scale glides under the pointer: from one long tick to the next, so it always rests with one at the mark. */
export const BETA_GLIDE = STEP * LONG;

const ticks = (long: boolean) => {
  let path = "";
  // The first long tick starts one glide to the left, out of sight.
  for (let n = 0; 1.5 - BETA_GLIDE + n * STEP < 48; n++) if ((n % LONG === 0) === long) path += `M${1.5 - BETA_GLIDE + n * STEP} 5v${long ? 6 : 4}`;
  return path;
};

/**
 * A plate cut from the outer ring of the big compass, in a box of 50 × 28: slanted sides, the scale along its upper edge and
 * a red mark that points at a long tick. Straight lines lie on half pixels, so they are sharp on every screen.
 */
export const BETA_PLATE = {
  w: 50,
  h: 28,
  plate: "M.6 5.5H49.4L46 27.5H4Z",
  mark: "M28 0h7l-3.5 5z",
  short: ticks(false),
  long: ticks(true),
  /** The part of the box where ticks show, inside the slanted sides. */
  scale: { x: 3, y: 5, width: 44, height: 7 },
  word: { x: 25, y: 23, size: 13 },
};
