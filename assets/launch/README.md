# DTU Compass launch kit (I-8, WP-K)

Made on 2026-12-12 from production (https://compass.turingcouncil.com) with the `tc-brand` skill.
Every screenshot is the live site, light theme, signed out; every number is real and listed with
its source in `reddit-facts.md`. Nothing here has been printed, posted or sent.

## Files

| File | Format | Size | What it is |
|---|---|---|---|
| `tc-flyer-dtu-compass-en-a4.pdf` | PDF, A4, 1 page, fonts embedded | 271 KB | English flyer: course page screenshot (02105), three counts, QR code |
| `tc-flyer-dtu-compass-da-a4.pdf` | PDF, A4, 1 page, fonts embedded | 272 KB | Danish flyer, same layout, Danish screenshot |
| `tc-post-dtu-compass-1-grades-dark-1080x1350.png` | PNG 1080×1350 | 151 KB | Instagram post 1: 02105 grade distribution, n = 387 |
| `tc-post-dtu-compass-2-explore-dark-1080x1350.png` | PNG 1080×1350 | 132 KB | Instagram post 2: Explore turning words into filters |
| `tc-post-dtu-compass-3-planner-dark-1080x1350.png` | PNG 1080×1350 | 123 KB | Instagram post 3: planner example + Compass connector |
| `captions.md` | Markdown | | Caption for each post (EN + DA) and its bio link with UTM tags |
| `reddit-facts.md` | Markdown | | Verified facts and screenshot list for the r/DTU post |
| `screenshots/course-02105-en-light.png` | PNG 2560×1950 | 281 KB | Course page, English |
| `screenshots/course-02105-da-light.png` | PNG 2560×1950 | 279 KB | Course page, Danish |
| `screenshots/course-02105-grades-en-light.png` | PNG 1660×890 | 103 KB | Grade chart only |
| `screenshots/explore-ml-query-en-light.png` | PNG 2380×1100 | 180 KB | Explore with a plain-words query |
| `screenshots/planner-example-en-light.png` | PNG 2230×1120 | 115 KB | Planner example, autumn semester |

## Links and UTM tags

| Channel | URL |
|---|---|
| Flyer EN (QR) | `https://compass.turingcouncil.com/?utm_source=flyer&utm_medium=print&utm_campaign=launch&utm_content=en` |
| Flyer DA (QR) | `https://compass.turingcouncil.com/?utm_source=flyer&utm_medium=print&utm_campaign=launch&utm_content=da` |
| Instagram | `utm_source=instagram&utm_medium=social&utm_campaign=launch&utm_content=post1-grades` (etc., see `captions.md`) |
| Reddit | `https://compass.turingcouncil.com/?utm_source=reddit&utm_medium=social&utm_campaign=launch` |

Both QR codes were decoded from the finished PDFs (rendered at 300 dpi, decoded with
`zxing-cpp`) and match the URLs above exactly.

## How it was made

Screenshots: Playwright (Chromium) at 1280×900, device scale 2, `colorScheme: light`, from
`/course/02105`, `/search` (query typed in), `/plan`, and the `/da` versions. Layouts: HTML with
Poppins and JetBrains Mono, rendered by Chromium to PDF (flyers) and PNG (posts). Posts start
from the brand-kit background `05-social/background/tc-bg-instagram-portrait-1080x1350.png`;
flyers use `assets/brand/dtu-compass-lockup-light.svg` (vector). The scripts were throwaway and
are not committed; re-shoot when the UI changes.

## Still needs a human

- **Approval (D8).** The TC Head of Marketing & Communications approves the material, and the
  DTU Compass mark itself is still a draft pending their approval (`docs/design/README.md`, #26).
- **Printing.** The flyers have a white background and no bleed, so any office printer works; the
  screenshot image is about 390 dpi at print size. Print a test page and scan both QR codes with
  a phone before printing a stack. Putting them up on campus is manual.
- **Posting.** Instagram posts and captions go out from the TC account, by a person. Set the bio
  link per post (`captions.md`).
- **Reddit.** The maintainer writes the r/DTU post from `reddit-facts.md`, after reading the
  sub's self-promotion rules (not checked: reddit blocked the automated request). Re-check the
  numbers on the day.
- **Signed-in MCP edit.** Post 3 says Claude or ChatGPT can read and edit your plan through the
  connector. Try one real edit before posting it.
- **9:16 video.** Not in this kit; it comes from the separate video step (I-6 / WP-J).
- **Landing page.** Not used: on 2026-12-12 production still showed the old home page (the 3D
  grade terrain, PR #191, was not merged yet). No asset here depends on it.
- **Anti-slop review.** WP-K asks for a separate agent to review the copy against the I-8 rules
  before the maintainer sees it.
