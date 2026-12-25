---
name: DTU Compass
# Light theme first; `-dark` is the same token in the dark theme. All tokens: web/app/tokens.css.
colors:
  background: '#F6F4F4'
  background-dark: '#141213'
  card: '#FFFFFF'
  card-dark: '#1E1A1B'
  muted: '#F1EDED'
  muted-dark: '#2A2526'
  inverse: '#1A1717'
  inverse-dark: '#F5F1F1'
  footer: '#0F0D0D'
  footer-dark: '#0C0A0B'
  foreground: '#1A1717'
  foreground-dark: '#F5F1F1'
  muted-foreground: '#5F5757'
  muted-foreground-dark: '#B9AEAE'
  primary: '#990000'
  primary-dark: '#F0626A'
  primary-foreground: '#FFFFFF'
  primary-foreground-dark: '#210A0C'
  link: '#990000'
  link-dark: '#F68289'
  accent: '#FBF3F3'
  accent-dark: '#301C1E'
  border: '#E3DADA'
  border-dark: '#3A3132'
  border-strong: '#CFC3C3'
  border-strong-dark: '#54484A'
  input: '#8C8282'
  input-dark: '#908485'
  good: '#316BAF'
  good-dark: '#6BA6E5'
  bad: '#C2511F'
  bad-dark: '#EB8252'
  check: '#E0A100'
  check-dark: '#E9B949'
  star: '#E9B100'
  star-dark: '#F2C744'
  chart-fail: '#9A8F8F'
  chart-fail-dark: '#8F8485'
  cat-programme: '#2F3EEA'
  cat-programme-dark: '#7B86F5'
  cat-foundation: '#0E8757'
  cat-foundation-dark: '#62D9A0'
  cat-elective: '#C9548C'
  cat-elective-dark: '#D9588C'
  cat-thesis: '#79238E'
  cat-thesis-dark: '#E4AAFE'
typography:
  display: { fontFamily: Outfit, fontWeight: '600', fontSize: 72px, lineHeight: 72px, letterSpacing: -0.025em }
  title: { fontFamily: Outfit, fontWeight: '600', fontSize: 40px, lineHeight: 48px, letterSpacing: -0.015em }
  section: { fontFamily: Outfit, fontWeight: '600', fontSize: 28px, lineHeight: 36px, letterSpacing: -0.01em }
  card-title: { fontFamily: Outfit, fontWeight: '600', fontSize: 22px, lineHeight: 28px, letterSpacing: -0.005em }
  number: { fontFamily: Outfit, fontWeight: '600', fontSize: 30px, lineHeight: 36px, letterSpacing: -0.02em }
  course: { fontFamily: Inter, fontWeight: '600', fontSize: 17px, lineHeight: 24px }
  body: { fontFamily: Inter, fontWeight: '400', fontSize: 15px, lineHeight: 22px }
  small: { fontFamily: Inter, fontWeight: '400', fontSize: 13px, lineHeight: 18px }
  tiny: { fontFamily: Inter, fontWeight: '400', fontSize: 12px, lineHeight: 16px }
  code: { fontFamily: JetBrains Mono, fontWeight: '400', fontSize: 13px, lineHeight: 20px }
rounded:
  xs: 4px
  sm: 6px
  md: 8px
  lg: 10px
  xl: 12px
  2xl: 14px
  full: 9999px
spacing:
  gutter-phone: 16px
  gutter-tablet: 32px
  gutter: 80px
  card-pad: 20px
  page-end: 72px
---

## Overview

DTU Compass is the Turing Council's course explorer and degree planner for DTU students. Students use it to decide what to study, so the look is calm, dense and specific (`UX-06`): warm grey paper, white cards with a line around them, black text, and red only for what you can press. Hierarchy comes from type, spacing and real content, not from effects.

Three rules carry the design:

1. **Every colour has one job**, and never works alone: a word, an icon or a pattern says the same thing (`UX-01`).
2. **One part for one thing.** If two screens need it, both use the same part.
3. **Numbers are honest.** They come with what they are based on, and missing is not zero (`UX-05`, `CAT-11`).

This file is the design authority for the web app ([ADR-016](docs/decisions/016-campus-redesign.md)). It says how things look and behave. Every value lives once, as a CSS variable in `web/app/tokens.css`: use the token, never a hex value. The styleguide (`/styleguide`) shows the parts.

## Colors

Pick a colour by its job, never by how it looks. Most hues have a solid (marks), a `-text` (words) and a `-surface` (tint) token.

| Colour | Tokens | Its job | Never for |
|---|---|---|---|
| Red | `primary`, `primary-hover`, `link`, `accent`, `ring` | What you can press, and where you are | Bad news |
| Blue | `good`, `good-text`, `good-surface` | Good, and information | Links and buttons |
| Orange | `bad`, `bad-text`, `bad-surface` | Bad, or heavy | Decoration |
| Yellow | `check`, `check-text`, `check-surface` | A warning you can live with. Rating stars have their own yellow, `star` | Errors |
| Grey | `muted-foreground`, `chart-*` | Normal values, failed grades, text that matters less | Good or bad news |
| Blue, green, pink, purple | `cat-programme`, `cat-foundation`, `cat-elective`, `cat-thesis` | The four parts of a degree, in the programme ring, its list, and the small square before the number of a course | Anything that is not about a plan |

- **Surfaces:** `background` behind everything, `card` for cards, menus, windows and the header, `muted` for quiet boxes inside a card (course codes, empty slots), `field` inside anything you fill in, `inverse` for black buttons and short messages, `footer` for the footer. The footer is dark in both themes.
- **Text:** `foreground` for what you read first, `muted-foreground` for times, notes and sample sizes. On red use `primary-foreground`.
- **Both themes are equal** and ship together (`UX-03`). Light is the default, whatever the device is set to. The menu offers Same as device, Light and Dark. In the dark theme red is lighter and carries dark text.
- **Contrast:** text has at least 4.5:1 on every surface it stands on, main text 7:1. Marks, control edges and the focus ring have at least 3:1. `web/tests/tokens.test.mjs` checks the pairs in both themes.
- **Study lines have no colours.** The Turing Council logo keeps its own.

## Typography

- **Outfit SemiBold** for headings and the big numbers. **Inter** for everything else, in Regular, Medium and SemiBold.
- **JetBrains Mono** only for code: addresses, commands, formulas and tokens. Course codes, dates, hours and key hints are Inter.
- Sizes are named by use, and there are no others. Phones get the smaller value; it changes once, at 1024 px.

| Token | Desktop | Phone | For |
|---|---|---|---|
| `text-display` | 72/72 | 44/46 | The question on the home page |
| `text-title` | 40/48 | 30/36 | Page title, one per page |
| `text-section` | 28/36 | 24/30 | Big blocks on a page |
| `text-card-title` | 22/28 | 20/26 | Title in a card or window |
| `text-number`, `text-number-sm` | 30/36, 22/28 | 24/30, 19/26 | The number of a tile, the average on a card |
| `text-course` | 17/24 | 17/24 | Name of a course on a card |
| `text-control`, `text-control-lg` | 15/20, 17/24 | 16/22, 16/24 | Inside a field. 16 px for fingers, so the page does not zoom |
| `text-body`, `text-button` | 15/22, 15/20 | same | Running text, buttons |
| `text-detail`, `text-small` | 14/20, 13/18 | same | Second line, sample sizes, tags |
| `text-tiny` | 12/16 | same | Days and hours in the week. Never sentences, and nothing is smaller |

- Sentence case everywhere. No capitals for labels.
- Emphasise with weight, not colour. Left-aligned; centre only a short empty state.
- Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`. A heading never breaks inside a word.
- Numbers in a column, tile or counter, or that change in place, use `tabular-nums`.

## Layout

- Content is at most 1280 px wide, running text 680 px. The space at the sides is 16 px, 32 px from 768 and 80 px from 1280.
- Everything else grows once, at 1024 px: below it is the phone layout, with two columns of course cards from 768.
- It works from 320 px with no sideways page scroll. Nothing is dropped on a small screen and no word is cut: rows wrap. Danish words are longer, so every fixed width has to hold them.
- Controls are 40 px high (36 small, 48 for the main action) with a mouse and at least 44 px for fingers, on tablets too (`UX-02`).
- Cards have 20 px inside (16 on phones) and 16 to 24 px between them. Not everything needs a card: lists, tables and plain sections stand on the page. No card inside a card.
- **Header:** logo, places, search, person menu. On phones a top bar, and a tab bar at the bottom.
- **Home:** one question, the search field and the compass: a tilted dial held by two hinges, every dot a real course. It stands still until you search, point or scroll. The rules of ADR-012 for 3D hold: not in first-load JS, a still server-drawn version first, real data only.
- **Results:** filters beside the cards on desktop, in a sheet on phones. "Show 24 more" is a normal link; the page never loads more by itself.
- **Course page:** four tabs (overview, student evaluations, prerequisites, official description), with cards at the side on desktop. Years and exam terms use one picker, never a row of chips.
- **Planner:** two semesters in a row on desktop, never more, so a course number fits in the week; one at a time on phones; and the same plan as a timetable.
- Windows open in the middle on desktop and as sheets from below on phones. A sheet is at most 90% of the height and 640 px wide; its head and foot stay while it scrolls.

## Elevation & Depth

- A card has a line (`border`) and no shadow. The page is one step darker than the card, in both themes.
- `border` goes around cards and between rows. `border-strong` is for empty places you can pick and joining lines. `input` goes around everything you press or fill in. Lines are solid colours.
- Only what floats has a shadow: `shadow-low` under the big search field, `shadow-mid` under menus and short messages, `shadow-high` under windows and sheets. One soft, neutral shadow, never a glow.
- Behind an open window the page gets darker (`scrim`). Surfaces are solid: no glass, no blur.
- **Focus:** a 2 px `ring` outline with 2 px of space, on everything, for people who use the keyboard. A focused field also has a soft halo.
- From low to high: page, sticky head and compare bar, tab bar, menus, scrim, windows, short messages, tooltips.

## Shapes

- 4 px ticks and bars, 6 px tags, codes and slots, 8 px buttons, fields and rows, 10 px messages, 12 px cards and menus, 14 px windows.
- Round only for round things: switches, dots, avatars. Buttons and tags are not pills. The one exception is the link in the bar for AI assistants.
- A round corner inside another is smaller: outer radius minus the space between them.

## Components

- **Logo:** a ring and a needle whose red half points up and right, beside "DTU" (Outfit Light) and "Compass" (SemiBold). On the site the ring takes the text colour and the red comes from the theme (`components/compass-mark.tsx`). Icon files stand on white; up to 32 px they use the small mark, a thicker ring and a wider needle. Never redraw, tilt or recolour it. The Turing Council logo comes from its brand kit.
- **Buttons:** Primary is red, one in each view. Dark is black, Secondary is white with an `input` line, Ghost has no line. The label says what happens: "Add 2 courses".
- **Course card:** code, name, when it runs, the average with its grade bars, pass rate, rating and workload. The whole card opens the course; Save and Compare are icon buttons whose name stays the same when pressed.
- **Tags** are flat or lightly tinted, with a word. At most the tone changes: neutral, good, bad, warning.
- **Fields** have a label. An error says what happened and what you can do.
- **Icons:** Lucide, 24 px box, 1.75 px line. An icon alone has a name for screen readers.
- **Beta tag:** a small plate cut from the ring of the big compass, with its scale and a red mark. It stands right of the logo in the header, where a press says what beta means, and in the footer. It goes away with the beta (`BETA` in `web/lib/beta.ts`).
- **Bar for AI assistants:** a slim bar under the header with a row of logos, a round link and a cross.
- **Assistant:** says exactly what it does ("Ask about this course"). A change it proposes waits for a press.
- **Short messages** stand at the bottom, stay 6 seconds, longer while the pointer or focus is on them.
- **Loading, empty and error** are states of the same part, at the same size, so nothing jumps (CLS ≈ 0). Loading shapes show only after 300 ms.

## Charts

- **Grades:** seven bars, from −3 to 12. Passed bars are solid blue, failed bars hollow grey, never orange or red. The words Failed and Passed stand below. The highest bar is as high as the chart.
- **Answers of students:** five steps from orange over grey to blue (`scale-1` to `scale-5`), worst to best. The question stands beside the bar.
- **Low, High, Light, Heavy:** a word beside the number, blue for good, orange for bad or heavy, grey for normal. The limits come from the API. Heavy means time, not difficulty.
- **Programme ring:** a donut in the four `cat-*` colours. Solid is passed, hatched is planned, the grey track is missing. Names and numbers stand beside it.
- **Week:** Monday to Friday in DTU's own slots. Two courses in one slot are marked with an icon and a word.
- Every chart is drawn on the server, fills its card and is read out as one sentence with its numbers or as a table (`UX-01`, `PERF-03`).

## Motion

The details are in [`docs/design/ui-craft-guidelines.md`](docs/design/ui-craft-guidelines.md) (ADR-015, changed by ADR-016).

- Motion says where something came from or where it went. If it says nothing, leave it out.
- **Nothing bounces:** nothing goes past its end point and comes back. No springs, no wobble, no button that follows the pointer.
- Three speeds: 120 ms (`--duration-fast`) for colours and presses, 180 ms (`--duration-base`) for menus, ticks and tabs, 260 ms (`--duration-slow`) for windows, sheets and a course that moves to another semester. Only the compass takes longer.
- One curve, `--ease-out`: fast start, soft end. Leaving is quicker than coming.
- Animate `transform` and `opacity`; colours may change over 120 ms. Name the properties, never `transition: all`.
- A menu grows from 98% out of its button. A window rises 8 px. A sheet slides from its edge and follows the finger.
- What opens from the keyboard appears at once. The more often something is used, the less it moves.
- Nothing moves by itself, except the row of logos in the bar for AI assistants, and loading shapes while something loads.
- With `prefers-reduced-motion: reduce` nothing moves, turns or shimmers. Things fade in 120 ms or simply appear, and the compass needle jumps to its course.

## Words

- Short and plain, and we say "you". No idioms, no jokes, no marketing ("Unlock", "Seamless", "AI-powered"), no emoji.
- Use the words of students: workload, pass rate, passed. Both languages say the same (`UX-04`).
- Name what a press does, not the technology behind it.
- Say what is wrong and what to do: "We can't check your plan right now. Try again."
- Missing is said in words, "No data yet" or "No grades yet", never 0 or a dash. Fewer than 30 answers or grades: "Small sample" takes the place of Low, High, Light and Heavy.

## Do's and Don'ts

Data and honesty:
- Do say on the course page how many answers or grades a number is based on. Cards and Compare say it where there is room, and always mark a small sample.
- Do use real courses and real numbers. An example that must be made up uses `00000 Example course` and says "Sample data".
- Don't invent numbers in answers of the assistant. Every claim names its source and its sample size.
- Do show the product instead of describing it.

Anti-slop (every UI change is reviewed against this list):
- Don't decorate: no glow, aurora, gradient text, glass, blurred shapes, pulsing dots or bit grids.
- Don't use sparkle icons or any sign that stands for "AI".
- Don't build the generic landing page: small label, gradient headline, three cards, three steps, button.
- Don't make every block the same card, and don't put a coloured bar at the side of one.
- Do give each page one most important thing. The rest steps back.

Colour and access:
- Don't use red for errors, failed grades or anything heavy.
- Don't use a colour without a word, an icon or a pattern.
- Don't type a colour, size or shadow by hand, and don't write separate dark styles: the tokens hold both themes.
- Do try every page in both themes, at 320 px, in Danish, with the keyboard, and with less motion.
- Don't use stock photos or other fonts.

Performance:
- Do load anything heavy late (the compass, the assistant, windows). First paint never waits for it; first-load JS stays under 200 KB per page (`PERF-03`).
