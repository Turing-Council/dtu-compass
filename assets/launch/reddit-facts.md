# Facts for the r/DTU post

The maintainer writes the post. This file only lists facts that were checked against production
on 2026-12-12, and the screenshots to attach. Numbers move with each data release, so re-run the
checks below on the day you post.

Link for the post: `https://compass.turingcouncil.com/?utm_source=reddit&utm_medium=social&utm_campaign=launch`

## What it is

- Site: https://compass.turingcouncil.com, made by Turing Council ("The voice of DTU Compute").
- Free. Looking things up needs no account; signing in is only for saving plans.
- Open source, MIT licence: https://github.com/Turing-Council/dtu-compass (public repo).
- The dataset is published under CC-BY-4.0 (`licence` in `get_dataset_info`).
- How every number is calculated: https://compass.turingcouncil.com/methodology. The formulas
  live in `backend/dtuca/domain/formulas` in the repo.

## Data (source: `GET /api/v1/get_dataset_info`, release 3)

| Fact | Value |
|---|---|
| Courses in the catalogue, incl. discontinued | 2,819 |
| Current courses (what Explore lists by default) | 1,755 (Explore shows "1,755 courses") |
| Course offerings (course × term) | 12,126 |
| Study lines | 73 |
| Teachers | 1,518 |
| Academic years covered | 2020-2021 to 2026-2027 (7 years) |
| Data as of | course info 2026-12-07; grades and evaluations 2026-11-29 |

Coverage of current courses (source: `POST /api/v1/search_courses` with a filter, `total`):

| Fact | Value | Filter used |
|---|---|---|
| Current courses with grade data (pass rate) | 1,559 of 1,755 | `pass_pct_min: 0` |
| Current courses with a 7-step average | 1,296 | `avg_grade_min: -3` |
| Current courses with course evaluations | 1,412 | `min_votes: 1` |
| All courses incl. discontinued with grade data | 2,428 of 2,819 | `include_discontinued, pass_pct_min: 0` |

Sources of the data (from the site footer and /methodology):

- Course information: kurser.dtu.dk
- Grades: karakterer.dtu.dk
- Evaluations: evaluering.dtu.dk
- DTU itself hides a term's grades when 3 students or fewer sat the exam; the site shows those as
  hidden instead of guessing.

## Worked example: 02105 Algorithms and Data Structures 1

Source: https://compass.turingcouncil.com/course/02105 and
`GET /api/v1/get_courses?codes=02105&detail=stats`.

- Spring 2026: 387 students graded (62 × 12, 93 × 10, 124 × 7, 33 × 4, 14 × 02, 61 × 00, 0 × -3),
  plus 38 registered who didn't show up. Shares on the page: 16 / 24 / 32 / 8 / 4 / 16 / 0 %.
- All terms together: 2,811 graded, average 6.6, pass rate 77 %.
- Rating 4.0/5 (n = 1,755 responses); workload 3.1/5 (n = 583), and 24 % said it took much more
  time than its ECTS suggest.
- Grade history on the page goes back to autumn 2020 (hidden by DTU) and spring 2021.

## Explore example

Source: https://compass.turingcouncil.com/search, typing the query below, and
`POST /api/v1/parse_search_intent`.

- "machine learning, not too heavy, autumn, no Friday classes" → three filters shown as chips
  (Autumn, Not on Friday, Workload ≤ 3) plus a search by meaning for the rest → 14 courses.
- Known gap: in Danish, "efterår" and "ikke fredag" become filters, but "ikke for tungt" / "lav
  arbejdsbyrde" do not (no workload filter). Worth knowing before someone tries it in the thread.

## Planner and MCP

- /plan shows a read-only example: a first year of the Software Technology BSc with real courses,
  30/30 ECTS in autumn 2027 and spring 2028. It checks clashes, prerequisites and ECTS.
- MCP connector: https://compass.turingcouncil.com/connect has setup steps for Claude Code, Claude
  (desktop/claude.ai), ChatGPT, Cursor and VS Code.
  - Public server `https://compass.turingcouncil.com/mcp/public`: read-only, no account.
  - Signed-in connector (second URL on /connect): reads and edits your own plans.
  - A signed-in edit from Claude or ChatGPT has not been tried by a human yet, so the kit only
    claims "search courses and read your plan". Try one real edit before claiming edits.

## Screenshots to attach (in `screenshots/`, light theme, taken from production 2026-12-12)

| File | What it shows | Size |
|---|---|---|
| `course-02105-en-light.png` | Course page: tiles with n, spring 2026 grade chart, workload | 2560×1950 |
| `course-02105-grades-en-light.png` | Just the grade chart with n = 387 | 1840×750 |
| `course-02105-grades-da-light.png` | Same chart in Danish | 1840×750 |
| `explore-ml-query-en-light.png` | Explore: the plain-words query, its filter chips, 14 courses | 2380×1086 |
| `planner-example-en-light.png` | Planner: the example plan's autumn 2027 semester, 4 courses, 30/30 ECTS | 1540×1390 |
| `course-02105-da-light.png` | Same course page in Danish | 2560×1950 |

None of them show personal data: they were taken signed out.

## Not checked

- r/DTU's self-promotion rules: reddit.com blocked the automated request, so read the sidebar
  rules yourself before posting.
