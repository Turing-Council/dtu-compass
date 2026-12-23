# UI craft guidelines

Thirty interaction and visual details, merged from three short-form design videos (December
2026) and expanded into rules for DTU Compass. The videos were 50–60 seconds each and showed
every tip as a before/after demo with a one-line caption or a line of CSS; this document spells
out what each tip means, why it works, how to build it here, and where it applies.

[`DESIGN.md`](../../DESIGN.md) stays the design authority. [ADR-015](../decisions/015-ui-craft-and-motion-library.md)
records the decisions taken for these guidelines (the `motion` library, which motion rules in
`DESIGN.md` changed). [ADR-016](../decisions/016-campus-redesign.md) took some of them back: nothing springs or
bounces, and seven of the thirty tips are not used any more (2.4, 2.6 to 2.9, 5.4 and 5.5, marked below). Where this file and `DESIGN.md` disagree, `DESIGN.md` wins and this file is
the bug.

Sources (transcribed and read frame by frame, then merged):

1. *10 design tips for better UI/UX*: pulse to confirm, expand the same element, crossfade icons
   with blur, rubber-band past the edge, reveal with masks, stage the focus, frequency of use,
   Fitts's law, Hick's law, Doherty threshold.
2. *10 high-craft transitions AI won't do unless you ask*: toggle squash, hold to confirm,
   magnetic button, tab pill glide, skeleton handoff, button to progress, origin-aware menu,
   search expand, velocity tilt, liquid heart.
3. *10 niche design hacks*: tabular numbers, optical centering, concentric radius, alpha borders,
   layered shadows, balanced headlines, origin-aware popovers, strong ease-out, masked scroll
   edges, tactile buttons.

"Origin-aware menu" appears in both video 2 and video 3, and several tips are the same idea seen
from different sides, so the thirty are grouped by the principle underneath them.

## The principles underneath

1. **Objects persist.** On screen, as in the world, a thing does not vanish and get replaced by a
   different thing. When state changes, the same element changes shape, size or content, so the
   eye can follow it. (Expand the same element, skeleton handoff, button to progress, search
   expand, tab pill glide, origin-aware menus.)
2. **Feedback is felt, not read.** A label that changes from "Save" to "Saved" is information; a
   check that draws is confirmation. Every press, success and danger
   gets a physical answer. (Confirm success, tactile buttons, hold to confirm, crossfade with blur.)
3. **Motion has a budget.** The more often something happens, the less it should animate; a
   thing used a hundred times a day should feel instant. Everything else is fast, eases out, and
   is gone under reduced motion. (Frequency of use, strong ease-out, Doherty threshold.)
4. **Attention is a scarce resource.** If everything is loud, nothing is. Dim what is not the
   task, cut what is not needed, and make the needed thing big and close. (Stage the focus,
   Hick's law, Fitts's law, masked edges.)
5. **Trust your eyes over the maths.** Geometric correctness often looks wrong: digits of
   different widths jitter, centred triangles look left-heavy, equal radii on nested shapes look
   uneven, a single orphaned word
   looks like a mistake. (Tabular numbers, optical centering, concentric radius, balanced text.)

## Shared rules for everything below

- **Reduced motion.** Under `prefers-reduced-motion: reduce` nothing moves: no scale, translate,
  wipe or shimmer. A short opacity fade (120 ms) may stay. Feedback that
  carries meaning (the check in "Added", the fill of a hold-to-confirm) must still be visible as
  a state, just without the movement. The `motion` library reads the media query through
  `<MotionConfig reducedMotion="user">`; CSS uses `@media (prefers-reduced-motion: reduce)`.
- **Properties.** Animate `transform` and `opacity`. `filter: blur()` is allowed on small
  elements (icons, labels) for at most 180 ms, and `clip-path` / `mask-position` for reveals.
  Never `transition: all`, never width/height/top/left (use `transform` or a layout animation,
  which the library turns into transforms).
- **Durations.** 120 ms (`--duration-fast`) for colours and presses, 180 ms (`--duration-base`) for menus,
  ticks and tabs, 260 ms (`--duration-slow`) for windows, sheets and moving courses. Exits are faster than
  entries. Only the compass on Home takes longer.
- **Easing.** Ease out (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`). No springs: nothing goes past
  its end point and comes back. Never `linear` for UI movement (only for progress that tracks real time,
  such as a hold-to-confirm fill or an upload bar) and never ease-in.
- **Keyboard and frequency.** Nothing opened from the keyboard animates (⌘K palette, shortcuts).
  Things repeated constantly (list keyboard navigation, filter toggles, tab switches) get the
  smallest motion that still shows continuity.
- **Input types.** Hover-only effects (hover dims) sit behind
  `@media (hover: hover) and (pointer: fine)`. Touch gets the press feedback instead.
- **Cost.** Heavy motion (layout animations, drag) uses the lazily loaded `motion`
  features (ADR-015). Static rules (numbers, radii, borders, shadows, text wrapping) are plain
  CSS and cost nothing.

---

## 1. Objects persist

### 1.1 Expand the same element (shared layout)

*Video 1, tip 2: "Don't swap it out, grow it, so your eye never loses it." Demo: a "Project brief"
card; before, the expanded view replaces the card (a disconnected swap); after, the same card grows
into the detail, captioned "shared layoutId".*

When a small thing opens into a big thing (a card into its detail, a chip into a panel, a row into
an editor), animate the same element's bounds from the small size to the big one instead of
unmounting one and mounting the other. The eye tracks the object, so the user never has to find
their place again. Build it with `motion`'s `layout` / `layoutId` (FLIP under the hood, so only
transforms move), or with the View Transitions API (`view-transition-name`) across a route change.
Content inside should crossfade, not stretch: give text its own `layout="position"`.

Use it where a thing becomes a bigger version of itself: course card → course page hero (view
transition on the code chip and title), planner course chip → its detail/edit popover, a metric
tile → its expanded chart, a collapsed "show more" section → the full section.

### 1.2 Skeleton handoff

*Video 2, tip 5: "The shimmer itself reveals the content, with no hard swap."*

A skeleton has the exact shape of what is coming (`DESIGN.md` already demands that). When the data
arrives, do not cut from grey blocks to content; let the content fade and un-blur in place over
180 ms while the placeholder fades out, so the shimmer appears to *become* the content. Each
streamed tile hands off on its own (Suspense boundary per tile), with the 30–60 ms stagger
`DESIGN.md` allows. Reduced motion: an opacity fade only.

### 1.3 Button to progress

*Video 2, tip 6: "The button becomes the bar, and then it turns back." Demo: an "Upload" pill
collapses into a thin progress bar with a percentage, then becomes a button again.*

For an action that takes longer than about a second and has measurable progress (import, export,
a multi-step save), the button that started it morphs into the progress indicator (same element,
same position), and morphs back into a button (with a confirmation, see 2.1) when done. The user's
eye is already on the button, so the progress is where they look. Without real progress, use an
indeterminate bar inside the pill; never fake a percentage.

### 1.4 Search expand

*Video 2, tip 8: "The icon unrolls into the field and slides aside." Demo: a round search button
widens into a field whose icon moves to the left edge, then the query types in.*

A collapsed search affordance (an icon button) grows horizontally into the input; the magnifier
slides to the field's leading edge rather than disappearing. Use it where space is tight (the
header on phones, the planner's add-course search). The command palette itself does not animate
when opened from ⌘K (frequency rule).

### 1.5 Tab pill glide

*Video 2, tip 4: "The front edge moves first, and then the back catches up." Demo: a
Day/Week/Month/Year segmented control.*

The active indicator of tabs and segmented controls is one element that slides between options,
not a highlight that blinks from one to the next. For a premium feel the leading edge moves first
and the trailing edge follows ~40–60 ms later, so the pill stretches in the direction of travel
and contracts on arrival (two transitions with different delays on `left`/`right` expressed as
`clip-path: inset()` or `scaleX` + `translateX`; or a `layoutId` indicator that eases out). Use it
for every tabs component and segmented control (grade term tabs, year/term pickers, theme and
locale switches, view toggles).

### 1.6 Origin-aware menus and popovers

*Video 2, tip 7 and video 3, tip 7: "It grows from the button that you clicked, not from
nowhere." CSS shown: `.menu { transform-origin: top left; }`.*

Popovers, dropdowns, tooltips and menus scale in from 0.98 (and fade) with `transform-origin` set
to the side of the trigger they are anchored to, so they visibly come *out of* the trigger. Base UI
exposes the right origin as `--transform-origin`; use it rather than hard-coding `top left`.
Centred modals are the exception: they have no trigger on screen and scale from the centre.

## 2. Feedback is felt

### 2.1 Confirm success

*Video 1, tip 1: "Don't just say saved, make them actually feel it." Demo: a green "Saved" button;
before, the label swaps instantly; after, the check draws itself and the button pulses once.*

On success (added to plan, copied, saved, shared, reported), animate a check mark drawing in
(`stroke-dashoffset` on the SVG path, 180 ms). The button itself does not pulse
(ADR-016). Then hold the success state ~1.5 s before returning to
idle, or keep it if the state persists ("In plan"). Reduced motion: the check and label appear
at once.

### 2.2 Tactile buttons

*Video 3, tip 10: "A colour change isn't a click. Shrink it a little on press and add a tiny top
highlight. Now it feels real." CSS shown: `.btn:active { transform: scale(.96); }`.*

Every pressable thing scales down on `:active` (`DESIGN.md` uses 0.97 for buttons; 0.96 for small
icon buttons and chips), with a 120 ms ease-out. Buttons are flat: no inner highlight (ADR-016).
Whole clickable cards get a gentler press (0.985). Disabled controls do not press.

### 2.3 Hold to confirm

*Video 2, tip 2: "If you let go early, it drains back. This way you have safer deletes." Demo: a
red "Hold to delete" pill fills from the left while held.*

Destructive, irreversible actions in the account and in approvals (delete account, revoke an access key)
use press-and-hold instead of a confirm dialog. Deleting a plan asks in a window instead (ADR-016). Holding fills the button over
~1.2 s (linear, because it tracks time), releasing early drains it back quickly (260 ms
ease-out), and completing fires the action and draws the check. It is one deliberate gesture
instead of two clicks and a modal. Accessibility: keyboard holds work with Space/Enter held down;
the button's label says "Hold to delete"; screen readers get a description, and there must be a
non-timed alternative for people who cannot hold (a second confirm step on keyboard activation is
acceptable). Reduced motion still shows the fill, because the fill *is* the information.

### 2.4 Toggle squash (not used any more, ADR-016)

*Video 2, tip 1: "The knob stretches as it slides, then lands round."*

A switch knob elongates (scaleX ~1.25) while travelling and returns to a circle on arrival, like
something with mass. On press the knob widens slightly even before release. Use it on every
on/off switch (sharing, settings, theme if shown as a switch).

### 2.5 Crossfade icons with scale and blur

*Video 1, tip 3: "A hard swap looks like a glitch, but a blur looks like a morph." Caption:
"Crossfade icons with scale + blur".*

When one icon replaces another in the same place (copy → check, sun → moon, plus → check, menu →
close, chevron states), overlay them and transition: outgoing goes opacity 1 → 0, scale 1 → 0.25,
blur 0 → 4px; incoming does the reverse; 180 ms. Two different glyphs then read as one icon
changing.

### 2.6 Liquid heart (not used any more, ADR-016)

*Video 2, tip 10: "It feels like a glass: sloshes, then settles."*

A favourite/like/pin toggle deserves a reaction with character: on activation the icon squashes
(scaleY down, scaleX up), overshoots, wobbles once or twice with decreasing amplitude and settles,
while the fill rises from the bottom (a clip-path or mask moving up) like liquid. On deactivation
it simply drains. Use it on DTU Compass's save/favourite-style toggles (a course in the plan, a
pinned course, starring, "helpful" votes), not on generic buttons.

### 2.7 Magnetic button (not used any more, ADR-016)

*Video 2, tip 3: "It leans towards your cursor, and then the label leans further."*

A hero call to action is pulled a few pixels toward the pointer when the pointer is near
(translate up to ~6–8 px, spring), and its label is pulled further (~1.5×), giving depth. Release
springs back. Fine pointers only; never on dense UI. Use on the one primary CTA per expressive
page (Home, empty states, the plan setup's start button).

### 2.8 Velocity tilt (not used any more, ADR-016)

*Video 2, tip 9: "The bubble swings with how fast you actually drag it." Demo: a slider whose
value bubble tilts while the thumb is dragged.*

A dragged element rotates slightly in the direction of travel in proportion to drag velocity
(clamped to ±8–12°) and springs upright when the drag slows. Use it on value bubbles of range
sliders (filters such as workload or ECTS ranges) and on cards being dragged on the planner board.

### 2.9 Rubber-band past the edge (not used any more, ADR-016)

*Video 1, tip 4: "A hard stop feels broken, resistance feels real." Caption: "Rubber-band past
bounds, then spring back."*

When a drag or scroll hits a limit, let it keep moving with increasing resistance (move ≈ the
square root of the overshoot, or `motion`'s `dragElastic` ~0.15–0.2) and spring back on release.
Native scroll containers do this on Apple platforms already; custom draggables (planner cards, the
landing terrain's rotation limits, sheets and drawers, drag-to-dismiss) must add it themselves.

## 3. Motion has a budget

### 3.1 Strong ease-out

*Video 3, tip 8: "Linear animation feels robotic. Start fast, land soft; your whole website feels
instantly snappier." CSS shown: `transition: transform .4s cubic-bezier(.22, 1, .36, 1)`.*

UI motion starts at full speed (the response is immediate) and decelerates into place. Use the
house curve `--ease-out` everywhere; `ease`, `ease-in-out`, `linear` and the Tailwind default
`cubic-bezier(.4,0,.2,1)` are not used for movement.

### 3.2 Frequency of use

*Video 1, tip 7: "The more you use it, the less it should animate." Demo: a command menu; before,
the list animates on every open; after, it is instant.*

Rank every animated element by how often a person meets it. Rare and meaningful (first landing,
a success, a hold to delete) can be expressive; frequent (opening the palette, moving the
keyboard selection, switching filters, hovering cards) is instant or nearly so. If an animation
would be annoying on the fiftieth time, cut it or make it shorter.

### 3.3 Doherty threshold

*Video 1, tip 10: "Respond in under 400 milliseconds or it feels broken." Demo: a like counter;
before, it waits on the server; after, it responds instantly.*

Productivity collapses when a system answers slower than ~400 ms. Every interaction answers
visually within 100 ms and completes (or shows progress) within 400 ms: optimistic updates for
plan edits, likes and toggles (roll back with an error toast on failure), `useTransition` /
`useOptimistic` for server actions, pending states on buttons and forms, prefetch on hover, and
skeletons when a wait passes 300 ms (`DESIGN.md`).

## 4. Attention is scarce

### 4.1 Stage the focus

*Video 1, tip 6: "If everything's loud, nothing is. Dim the rest." Demo: a "Rename project"
dialog; before, it fights with a colourful grid behind it; after, the background steps back
(dimmed and slightly desaturated).*

When a modal, palette, sheet or drawer is open, the page behind steps back behind the
`scrim` from `DESIGN.md`. It does not scale.
Also within a page: while one card is dragged or edited, its siblings dim to ~60% opacity.

### 4.2 Hick's law

*Video 1, tip 9: "Every extra choice slows people down. Cut the menu." Caption: "fewer choices,
faster decisions"; demo: eight menu items cut to three.*

Decision time grows with the number of options. Show the few choices that matter and put the rest
behind progressive disclosure ("More filters", an overflow menu, an advanced section). Order
options by use. Defaults should be right for most people so the choice can be skipped.

### 4.3 Fitts's law

*Video 1, tip 8: "Big and close beats tiny and far. Every single time." Demo: a "Welcome back"
card; before, a tiny × in the far corner; after, a large "Got it" button where the pointer
already is.*

The time to hit a target depends on its size and distance. Primary actions are large and placed
where the eye and pointer already are (next to the content they act on, at the end of the reading
path). Dismiss with a big labelled button, not only a small corner ×. Touch targets are at least
44×44 px (the visible part can be smaller with an invisible padded hit area). Make whole cards
and rows clickable rather than only their title.

### 4.4 Masked scroll edges

*Video 3, tip 9: "Hard edges on the scroller look broken. Fade them out and people know there's
more to swipe." CSS shown: `mask-image: linear-gradient(90deg, #0000, #000 15% 85%, #0000)`.*

Horizontally scrolling rows (filter chips, term pickers, the planner rail, tabs on phones) fade
out at the edges that have more content, instead of cutting chips in half. Fade only the side that
can still scroll (toggle the mask with a scroll listener or a scroll-driven animation), so a row
at its start has a hard left edge and a soft right one.

### 4.5 Reveal with masks

*Video 1, tip 5: "Fades are fine, but a wipe makes it a real entrance." Caption: "Use masks to
reveal, not just fades."*

For entrances of large or meaningful content (charts drawing on first view, the hero, a section
the user just expanded), a mask or `clip-path: inset()` wipe in the reading direction (left to
right, or bottom up for bars) reads as the content being *revealed*, where an opacity fade reads
as it *loading*. Charts draw once on first view, never on re-render (`DESIGN.md`).

## 5. Trust your eyes over the maths

### 5.1 Tabular numbers

*Video 3, tip 1: "Your numbers are dancing. Every digit is a different width. Tabular numbers lock
them in place." CSS shown: `font-variant-numeric: tabular-nums`.*

Proportional digits make columns ragged and make changing numbers jitter as they count. Every
number that sits in a column, a table, a tile, a meter or that changes in place (ECTS totals,
grades, percentages, counts, `n = 214`, prices, timers) uses `tabular-nums`. Prose numbers can stay
proportional.

### 5.2 Optical centering

*Video 3, tip 2: "This play button is perfectly centred and it still looks wrong. Nudge it to the
right. Trust your eyes, not the math." CSS shown: `.play-icon { transform: translateX(15%); }`.*

Asymmetric glyphs (play triangles, arrows, chevrons, the compass needle) have their visual weight
off their bounding-box centre. Inside a circle or a square button, shift them toward their light
side (a play triangle ~8–15% to the right; a chevron-right ~1px right; a chevron-down ~1px down)
until they look centred.

### 5.3 Concentric radius

*Video 3, tip 3: "Rounded corners inside rounded corners shouldn't match. Make the inner radius
equal the outer radius minus the padding." CSS shown:
`border-radius: calc(var(--outer-r) - var(--pad))`.*

A rounded element nested inside another with padding `p` gets radius `R − p` (never below ~4 px),
so the gap between the two curves stays even. Applies to images inside cards, buttons inside
input groups, pills inside segmented controls, chips inside a rounded container.

### 5.4 Alpha borders (not used any more, ADR-016: lines are solid tokens)

*Video 3, tip 4: "Grey borders look pasted on the second you add colour. Make them transparent
and they blend with anything." CSS shown: `border-color: rgb(0 0 0 / .12)`.*

Borders and dividers are a translucent version of the text colour (white 10–15% on navy, navy
10–12% on paper), never an opaque grey. On coloured or tinted surfaces they then pick up the
surface's hue instead of drawing a dead grey line. `DESIGN.md`'s "white-10% hairline" already says
this; it must hold for every border, including inputs, tables and focus-adjacent outlines.

### 5.5 Layered shadows (not used any more, ADR-016: one soft shadow per level)

*Video 3, tip 5: "One big shadow looks fake. Stack three or four faint ones; that's how real
lighting works." CSS shown: three stacked shadows like `0 1px 2px #0001, 0 4px 8px #0001,
0 16px 32px #0001`.*

Real objects cast a tight dark contact shadow and a wide soft ambient one. Where a shadow is used
(the light theme's floating elements, popovers, the dragged planner card, the assistant dock,
modals), use a stack of 3–4 neutral, low-alpha shadows with doubling offsets and blurs, defined
once as tokens (`--shadow-sm`, `--shadow-md`, `--shadow-lg`). In the dark theme, depth still comes
mainly from surface steps (`DESIGN.md`); shadows there use navy, not black, and never glow or
colour.

### 5.6 Balanced headlines and pretty paragraphs

*Video 3, tip 6: "See that one lonely word on the last line? One line of CSS and you get text-wrap
balance." CSS shown: `h1 { text-wrap: balance; }`.*

Headings and short centred lines use `text-wrap: balance` so lines are of similar length; body
paragraphs use `text-wrap: pretty` so the last line is never a single orphaned word. Set both
globally in the base layer.

---

## Checklist for UI pull requests

- [ ] State changes keep the same element on screen (expand, handoff, morph) rather than swapping.
- [ ] Every press scales; every success confirms with a drawn check; every
      irreversible action is held or asked about in a window.
- [ ] Icon swaps crossfade with scale and blur; menus and popovers grow from their trigger.
- [ ] Motion eases out, never bounces, stays within the durations above, and frequent or
      keyboard-opened things barely animate.
- [ ] Everything answers within 100 ms visually and 400 ms in substance (optimistic, pending).
- [ ] Hit targets are at least 44 px; primary actions are big and near; options are few.
- [ ] Numbers that align or change use tabular figures; glyphs are optically centred; nested radii
      are concentric; lines and shadows come from the tokens; headings balance.
- [ ] Scrolling rows fade at the edges that can still scroll.
- [ ] Under reduced motion nothing moves, and the state is still clear.
