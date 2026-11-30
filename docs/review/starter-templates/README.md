# Starter templates: review sheets (SHR-05a, issue #72)

**Re-draft on the production release before approving; these sheets come from a local release without v1 history.**

Prepared for the maintainer. Nothing here is approved: approval is a human decision (`needs:maintainer`).

## What was run

A throwaway Postgres 16 and the real catalogue: the raw store with the 2026-2027 DTU pages plus the cached v1 history, `run --sources v1,info,grades,evals --years 2020-2021..2026-2027 --no-fetch --publish`, then `python -m dtuca.pipeline templates draft --start-year 2027`. The release has no embeddings (no model on the machine); templates do not use them. Result: 20 programmes drafted, all 20 balanced. Catalogue year used: 2026-2027. The sheets were regenerated after #97 (alternative schedule slots, migration 0006) landed: the first version was drafted with every listed slot of a course treated as occupied (19 of 20 balanced). The template ids did not change.

The four sheets were regenerated after the foundation cap (#135, #106): see "Regenerated sheets" below. They come from the raw-store release without v1 history described under "Before and after, all 20 programmes", not from this first release, and each sheet says so in its header.

## How the programmes were chosen

The catalogue has no enrolment per programme. Each BSc programme's courses come from the 'Polytechnical foundation (BSc)' and 'Programme specific course (BSc)' headings on the course pages (2026-2027, courses not discontinued). Popularity here is the sum of `students_per_term` over a programme's own (programme-specific) courses, i.e. how many seats per term its specific content fills; the foundation courses are shared by all programmes and say nothing about one of them. The number of courses breaks ties. The top five, plus the programmes named in #72:

| Rank | Programme | Programme-specific courses | Foundation courses | Students/term, programme-specific | Students/term, all courses |
|---:|---|---:|---:|---:|---:|
| 1 | General Engineering | 49 | 18 | 4940 | 12247 |
| 2 | Human Life Science Engineering | 28 | 10 | 2503 | 8432 |
| 3 | Data Science and Management | 16 | 13 | 2278 | 9151 |
| 4 | Cybertechnology | 17 | 12 | 2019 | 8665 |
| 5 | Software Technology | 10 | 13 | 1668 | 7561 |
| 19 | Design and Innovation | 10 | 12 | 801 | 7447 |

General Engineering, Human Life Science Engineering and Data Science and Management lead on this measure (and General Engineering and Human Life Science Engineering also have the most courses). Software Technology (rank 5) is not in the top three, but #72 names it, so its sheet is included as a fourth. Design and Innovation (rank 19) has no sheet.

## Sheets

| Programme | Template id | ECTS (sem 1 / sem 2) | Preparer's read | Sheet |
|---|---|---|---|---|
| General Engineering | `253a0303-78e2-5759-81d0-e22922090f8c` | 30 / 30 | Usable with a look, but Physics 10060 is gone. | [general-engineering.md](general-engineering.md) |
| Human Life Science Engineering | `65ba8076-ca91-507e-9f7a-4651cfd0b7d3` | 30 / 30 | Usable with a look, but Physics 10060 and Chemistry for life sciences 26050 are gone. | [human-life-science-engineering.md](human-life-science-engineering.md) |
| Data Science and Management | `5479d072-d427-5b39-afc6-a8cbe3dea53b` | 30 / 30 | Needs changes, less than before (Statistics lands in June; chemistry and bioengineering still in). | [data-science-and-management.md](data-science-and-management.md) |
| Software Technology | `131105e8-c964-5db5-82d1-d2e46e7bcb2a` | 30 / 30 | Usable with a look, but 26021 Chemistry looks off (was: not ready). | [software-technology.md](software-technology.md) |

## Reading the sheets

Every sheet lists the proposed courses per semester with ECTS, which are `suggested` (electives the student is expected to swap), the courses that were left out and why, and the checker's warnings. The suspected gaps are the preparer's reading of the catalogue data, not of the study regulations (CAT-16 is not built): check them against the regulations on sdb.dtu.dk before approving. The "left out" reasons in the sheets come from adding each course to the finished draft, so they can differ from the reason the `templates draft` report prints (which is the generator's own, from when it tried the course).

Before and after #97 (four programmes). Before, Mathematics 1a/1b counted six slots each as occupied, so almost every other course was rejected as a clash: General Engineering 10 courses placed (5 programme-specific, 57 left out), Human Life Science Engineering 10 (4 programme + 2 suggested, 29 left out), Data Science and Management 10 (4 programme, 19 left out), Software Technology 9 (0 programme-specific, 3 suggested, 17 left out). After: Physics, Chemistry, Statistics and Bioengineering now fit, but the draft places every foundation course first (55 of 60 ECTS) and the 32.5 ECTS cap then keeps out most programme-specific courses: General Engineering 9 placed (1 programme-specific, 58 left out), Human Life Science Engineering 9 (1 programme-specific, 29 left out), Data Science and Management 9 (1 programme-specific, 20 left out), Software Technology 8 (0 programme-specific, 1 suggested, 16 left out).

So the remaining gap is no longer false clashes but the generator's rule that every course under the 'Polytechnical foundation' heading is mandatory. If that heading is a menu, the drafts over-fill with foundation and should pick a subset before more templates are approved. There is no command to edit a draft, only to approve or withdraw it.

## Choosing a subset of the foundation (#106)

The generator (`dtuca.domain.starter.draft_first_year`) no longer places every foundation course. Without the study regulations (CAT-16) it uses this rule:

1. **At most 20 ECTS of polytechnical foundation per semester** (`FOUNDATION_CAP_ECTS`). A two-semester course counts its share in each semester (Physics 10060: 5 + 5). That leaves at least 10 of the 30 ECTS per semester for the programme's own courses. The cap also holds when a short semester is filled with suggested courses.
2. **Foundation order:** first the foundation courses that another candidate of the programme names as a prerequisite (Mathematics 1a for 1b, statistics for a data science course), then the rest. Within each group, the most seats per term first (`students_per_term`), then course code. So the result is deterministic. Placement runs group by group, so a wanted course that waits for its own prerequisite (Mathematics 1b waits for 1a) keeps its room under the cap.
3. Programme-specific courses then go in as before. A semester still short of 27.5 ECTS is filled with `suggested` courses.
4. A foundation course left out because of the cap gets the reason `foundation cap: 20 ECTS of polytechnical foundation per semester`. The `templates draft` report lists every left-out foundation course of a programme on its own line, `foundation not placed: <code> (<reason>), ...`, so a reviewer can swap one in by hand.

Known limits: the order uses catalogue-wide seats, not this programme's enrolment, so a programme can get chemistry where its regulations ask for physics (or the reverse). Duplicate-code variants (01003 for 01001, 26021/26022 for 26020) now show the cap as their reason. Check the subset against sdb.dtu.dk before approving.

### Before and after, all 20 programmes

Dry run of `templates draft --start-year 2027` on the same local release, first with the generator on `main` and then with this rule. This release was built from the raw store (`run --sources info,grades,evals --years 2020-2021..2026-2027 --no-fetch --publish`, catalogue year 2026-2027) without the v1 history. Seat counts can therefore differ a little from the release the sheets were drafted from. The "before" column matches the sheets above: 9 courses placed and 1 programme-specific for General Engineering. "Programme-specific" counts the programme's own courses, including any marked `suggested`. "Other programmes" counts suggested courses from other programmes. Both runs: 20 programmes drafted, all 20 balanced.

| Programme | Foundation ECTS placed | Programme-specific placed | Other programmes (suggested) | Foundation courses left out by the cap |
|---|---|---|---|---:|
| Architectural Engineering | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 6 |
| Artificial Intelligence and Data | 55 → 40 | 1 (5 ECTS) → 3 (20 ECTS) | 0 → 0 | 6 |
| Biomedical Engineering | 55 → 40 | 1 (5 ECTS) → 2 (10 ECTS) | 0 → 2 (10 ECTS) | 10 |
| Biotechnology | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 5 |
| Chemistry and Technology | 50 → 40 | 3 (12.5 ECTS) → 5 (22.5 ECTS) | 0 → 0 | 6 |
| Civil Engineering | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 6 |
| Computer Engineering | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 8 |
| Cybertechnology | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 6 |
| Data Science and Management | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 6 |
| Design and Innovation | 55 → 40 | 1 (5 ECTS) → 3 (15 ECTS) | 0 → 1 (5 ECTS) | 6 |
| Earth and Space Physics and Engineering | 45 → 40 | 3 (15 ECTS) → 4 (20 ECTS) | 0 → 0 | 7 |
| Electrical Engineering | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 7 |
| Engineering Physics | 45 → 40 | 3 (15 ECTS) → 3 (15 ECTS) | 0 → 1 (5 ECTS) | 6 |
| Environmental Engineering | 50 → 40 | 2 (10 ECTS) → 2 (15 ECTS) | 0 → 1 (5 ECTS) | 4 |
| General Engineering | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 10 |
| Human Life Science Engineering | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 4 |
| Mathematics and Technology | 55 → 40 | 1 (5 ECTS) → 4 (20 ECTS) | 0 → 0 | 6 |
| Mechanical Engineering | 55 → 40 | 1 (5 ECTS) → 3 (20 ECTS) | 0 → 0 | 8 |
| Software Technology | 55 → 40 | 0 → 4 (20 ECTS) | 1 (5 ECTS) → 0 | 8 |
| Sustainable Energy Design | 55 → 40 | 1 (5 ECTS) → 3 (20 ECTS) | 0 → 0 | 7 |

Every programme keeps Mathematics 1a and 1b (01001, 01002). The four programmes with sheets, after the change:

| Programme | Autumn semester (incl. January) | Spring semester (incl. June, August) |
|---|---|---|
| General Engineering | 01001, 02002, 26020, 01017, 26805 (Jan) | 01002, 02402, 10080, 42621 (Jun), 01035 (Aug) |
| Human Life Science Engineering | 01001, 02002, 27002, 23220, 23214 (Jan) | 01002, 02402, 23256, 26400, 42621 (Jun) |
| Data Science and Management | 01001, 02002, 26020, 42009, 42010 | 01002, 27020, 02170, 02403 (Jun), 63852 (Aug) |
| Software Technology | 01001, 02100, 01017, 02104 (Jan) | 01002, 26021, 02105, 02161, 02403 (Jun) |

### Regenerated sheets (#106)

The four sheets were regenerated from `templates draft --start-year 2027 --dry-run` on that same raw-store release (info, grades and evals; no v1 history; DTU pages fetched 2026-11-29, release built 2026-11-30). The first drafts came from the full release with the v1 history (PR #95), so the comparison below mixes two causes: the cap, and a release that has no grade counts, hence no seat counts, for courses such as Statistics 02402, Physics 10060 and Chemistry for life sciences 26050 (shown as `n/a` in the sheets, counted as 0 in the foundation order, ties by course code). The "before" columns of the 20-programme table above were measured on this same release and match the first sheets' course counts, so the cap is the main change; the one visible data effect is the choice among equivalent or tied foundation courses (Human Life Science Engineering loses 26050, Data Science and Management gets Statistics as 02403 in June, Software Technology gets Chemistry 26021 and 02403). Run `templates draft` on the production release and compare with the sheets before approving.

| Programme | Courses placed, first draft | Now | Programme-specific | Foundation ECTS | Left out (of candidates) |
|---|---|---|---|---|---|
| General Engineering | 9 | 10 | 1 → 4 (01017, 26805, 10080, 01035) | 55 → 40 | 58 → 57 of 67 |
| Human Life Science Engineering | 9 | 10 | 1 → 4 (23220, 23214, 23256, 26400) | 55 → 40 | 29 → 28 of 38 |
| Data Science and Management | 9 | 10 | 1 → 4 (42009, 42010, 02170, 63852) | 55 → 40 | 20 → 19 of 29 |
| Software Technology | 8 | 9 | 0 → 4 (01017, 02104, 02105, 02161) | 55 → 40 | 16 → 14 of 23 |

Every sheet now has a "Changes since the first draft" section. Open points per programme: General Engineering and Human Life Science Engineering lose Physics (10060), and Human Life Science Engineering also its chemistry (26050); Data Science and Management still has chemistry and bioengineering in and Statistics too late for its data science courses; Software Technology has chemistry 26021 where a software student probably wants something else. All four still need the regulations (CAT-16) for a final subset.

## Approve commands

**Re-draft on the production release before approving; these sheets come from a local release without v1 history.**

Template ids are deterministic (`uuid5` of programme code and start term), so these ids are the ones a fresh production database gets from `templates draft`. Run the commands in production, in the Dokploy `compass-pipeline` container, and only after production has published a release (it needs one) and `python -m dtuca.pipeline templates draft --start-year 2027` has been run there; until then no template row exists to approve. If a draft already exists there from before ids were deterministic, use the `--programme` form: it finds the draft by programme and start year.

```sh
# 1. in the compass-pipeline container, once the first release is live:
python -m dtuca.pipeline templates draft --start-year 2027
python -m dtuca.pipeline templates list            # ids and DRAFT / reviewed

# 2. approve only the ones you have read and accept:
python -m dtuca.pipeline templates review --id 253a0303-78e2-5759-81d0-e22922090f8c --approve   # General Engineering
python -m dtuca.pipeline templates review --id 65ba8076-ca91-507e-9f7a-4651cfd0b7d3 --approve   # Human Life Science Engineering
python -m dtuca.pipeline templates review --id 5479d072-d427-5b39-afc6-a8cbe3dea53b --approve   # Data Science and Management
python -m dtuca.pipeline templates review --id 131105e8-c964-5db5-82d1-d2e46e7bcb2a --approve   # Software Technology

# or by programme, whatever the id is:
python -m dtuca.pipeline templates review --programme bsc-general-engineering --start-year 2027 --approve
python -m dtuca.pipeline templates review --programme bsc-human-life-science-engineering --start-year 2027 --approve
python -m dtuca.pipeline templates review --programme bsc-data-science-and-management --start-year 2027 --approve
python -m dtuca.pipeline templates review --programme bsc-software-technology --start-year 2027 --approve

# withdraw one again: replace --approve with --unapprove
```

Re-running `templates draft` replaces an unreviewed draft in place (same id) and never touches an approved one, so approve only once the generator is final.
