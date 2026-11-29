# Starter templates: review sheets (SHR-05a, issue #72)

Prepared for the maintainer. Nothing here is approved: approval is a human decision (`needs:maintainer`).

## What was run

A throwaway Postgres 16 and the real catalogue: the raw store with the 2026-2027 DTU pages plus the cached v1 history, `run --sources v1,info,grades,evals --years 2020-2021..2026-2027 --no-fetch --publish`, then `python -m dtuca.pipeline templates draft --start-year 2027`. The release has no embeddings (no model on the machine); templates do not use them. Result: 20 programmes drafted, 19 balanced (Biomedical Engineering has 25 ECTS in semester 1). Catalogue year used: 2026-2027.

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
| General Engineering | `253a0303-78e2-5759-81d0-e22922090f8c` | 30 / 30 | Not ready. | [general-engineering.md](general-engineering.md) |
| Human Life Science Engineering | `65ba8076-ca91-507e-9f7a-4651cfd0b7d3` | 30 / 30 | Needs changes. | [human-life-science-engineering.md](human-life-science-engineering.md) |
| Data Science and Management | `5479d072-d427-5b39-afc6-a8cbe3dea53b` | 30 / 30 | Needs changes. | [data-science-and-management.md](data-science-and-management.md) |
| Software Technology | `131105e8-c964-5db5-82d1-d2e46e7bcb2a` | 30 / 30 | Not ready. | [software-technology.md](software-technology.md) |

## Reading the sheets

Every sheet lists the proposed courses per semester with ECTS, which are `suggested` (electives the student is expected to swap), the courses that were left out and why, and the checker's warnings. The suspected gaps are the preparer's reading of the catalogue data, not of the study regulations (CAT-16 is not built): check them against the regulations on sdb.dtu.dk before approving.

One cause explains most gaps, so know it before you read them: Mathematics 1a and 1b list six slots each, and the plan checker counts every listed slot as occupied, so almost every other course in the same semester is rejected as a schedule clash. Only courses that happen to avoid those slots get placed, and the rest of the semester is filled with whatever fits, marked `suggested`. If those slot lists include alternative exercise sessions, the clashes are false and the generator should be changed (for example to compare lecture slots only) before more templates are approved.

## Approve commands

Template ids are deterministic (`uuid5` of programme code and start term), so these ids are the ones a fresh production database gets from `templates draft`. Run the commands in production, in the Dokploy `compass-pipeline` container, after the first release is published. If a draft already exists there from before ids were deterministic, use the `--programme` form: it finds the draft by programme and start year.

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
