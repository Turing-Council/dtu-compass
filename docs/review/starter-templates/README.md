# Starter templates: review sheets (SHR-05a, issue #72)

A starter template is a suggested first-year plan for one BSc programme. Once approved, a student sees it on `/plan` under "From my programme" and can copy it into their own plan. Nothing here is approved yet: approval is a human decision (`needs:maintainer`), and an unapproved draft is never listed or served (ADR-005).

## Data source

Release-2-equivalent, built locally on 2026-12-01, the same inputs as the production release:

- v1 history 2020-2021 to 2026-2027: the 49 manifest-verified files from the pinned v1 repository (`backend/dtuca/pipeline/sources/v1/manifest.json`);
- live DTU pages for 2026-2027, fetched 2026-12-01: course info (1756 pages) and grades (no 2026-2027 grades are out yet, so the seat counts come from the v1 history, as in production);
- `run --no-fetch --sources v1,info,grades --years 2020-2021..2026-2027 --publish`, then `templates draft --start-year 2027 --dry-run`. Catalogue year 2026-2027. No embeddings (templates do not use them).

Not reproduced: the live 2026-2027 evaluation pages (`evals`), which the generator does not read, and production's own fetch date (2026-11-29; course pages can change in between). Result: 20 programmes drafted, all 20 balanced (27.5 to 32.5 ECTS per semester).

These sheets replace the earlier ones, which came from a local release without the v1 history: that release had no seat counts for Statistics 02402 or Physics 10060, so the choice of foundation courses fell back to course code. With the history, most programmes now get Physics 10060 and Statistics 02402 instead of a chemistry variant.

## How a draft is made

`dtuca.domain.starter.draft_first_year`, per programme, from the courses listed under "Polytechnical foundation (BSc)" and "Programme specific course (BSc)" for that programme on the course pages:

1. At most 20 ECTS of polytechnical foundation per semester. Foundation courses that another course of the programme needs come first, then the most taken (students per term). The rest are left out with the reason "not picked".
2. Then the programme's own courses, most taken first, as long as the timetable, exam slots and recommended prerequisites allow, up to 32.5 ECTS per semester.
3. A semester still under 27.5 ECTS is filled with courses marked suggested (a programme course or a popular course of another programme) for the student to swap.

Semester 1 is autumn plus January, semester 2 is spring plus June to August. Physics 10060 runs over two terms and counts 5 ECTS in each semester. The draft cannot read the study regulations (CAT-16 is not built), so the foundation subset is a heuristic: check it against sdb.dtu.dk.

## Sheets

| Programme | Template id | Preparer's note (not an approval) |
|---|---|---|
| [Architectural Engineering](architectural-engineering.md) | `5b0ebae6-8b8c-5755-90da-80a330275cde` | Looks plausible, no warnings. |
| [Artificial Intelligence and Data](artificial-intelligence-and-data.md) | `28184824-750a-5049-ada4-d95765d7d613` | Fillers 02465 and 02445 need 02450, which is not in the plan; Intro to ML 02451 left out. |
| [Biomedical Engineering](biomedical-engineering.md) | `16fee198-54ce-5003-b4a7-0843aa986859` | Three of five programme courses are fillers with unmet prerequisites (01037 is a Summer University course placed in autumn); chemistry only in August. |
| [Biotechnology](biotechnology.md) | `9d087c1c-be9c-573f-95d4-aa9468a52ed5` | Filler 22111 needs 27002 in an earlier term (both autumn); no programming course. |
| [Chemistry and Technology](chemistry-and-technology.md) | `b61d2294-5ff4-5618-800a-b94e4f7c8d80` | Semester 1 at the 32.5 ECTS maximum; filler 26220 needs 26200; no programming course. |
| [Civil Engineering](civil-engineering.md) | `ff101a81-4c8d-56f7-9f91-273ac52ed583` | Looks plausible, no warnings. |
| [Computer Engineering](computer-engineering.md) | `45215832-ba13-5fcc-8e9b-bf55670e7cca` | Chemistry 26022 in August and Organic Chemistry 26400 as a filler; 02105 Algorithms left out. |
| [Cybertechnology](cybertechnology.md) | `d0e34ea4-4245-5e0b-9c7c-0f433f69d67a` | Looks plausible, no warnings. |
| [Data Science and Management](data-science-and-management.md) | `5479d072-d427-5b39-afc6-a8cbe3dea53b` | No warnings, but Physics is in and 02451, 02105, 02170 are out. |
| [Design and Innovation](design-and-innovation.md) | `a999c651-af05-506e-b77f-34b204c5ef18` | Looks plausible, no warnings. |
| [Earth and Space Physics and Engineering](earth-and-space-physics-and-engineering.md) | `808d7e65-7a00-5a9e-9d0a-0897d907eb90` | Statistics left out; chemistry in August. |
| [Electrical Engineering](electrical-engineering.md) | `36507bb9-dc5a-5552-853f-ab59ea4bd36e` | Looks plausible, no warnings. |
| [Engineering Physics](engineering-physics.md) | `e3a80d9d-c6df-53f7-82db-cce82e13fba3` | Foundation physics 10033 left out; STS 42620 in January and chemistry in August. |
| [Environmental Engineering](environmental-engineering.md) | `26e54d8a-0170-5ea1-96c4-5f4b43f88c0c` | Looks plausible, no warnings; chemistry 26050 left out. |
| [General Engineering](general-engineering.md) | `253a0303-78e2-5759-81d0-e22922090f8c` | Looks plausible, no warnings; 13 foundation variants left out. |
| [Human Life Science Engineering](human-life-science-engineering.md) | `65ba8076-ca91-507e-9f7a-4651cfd0b7d3` | Foundation 27002 and chemistry 26050 left out for Physics; check. |
| [Mathematics and Technology](mathematics-and-technology.md) | `60315174-4e79-54da-a41a-bf3852ccca80` | Filler 02601 needs 01002 earlier; Project Management 63852 as a filler. |
| [Mechanical Engineering](mechanical-engineering.md) | `f016120b-f2b4-5e79-8946-2dd7fcfa6098` | Filler 41789 has three unmet prerequisites. |
| [Software Technology](software-technology.md) | `131105e8-c964-5db5-82d1-d2e46e7bcb2a` | Algorithms 02105 and Software Engineering 02161 left out; filler 02141 needs 02105; chemistry in August. |
| [Sustainable Energy Design](sustainable-energy-design.md) | `7b6ed055-e571-5315-9b8a-df176ad3f042` | Looks plausible, no warnings. |

Every sheet has the plan by semester (with why each course is there), the foundation and programme courses left out with the reason, the plan checker's warnings, and a reviewer checklist. "Timetable or exam clash, or a recommended course is not before it" is the generator's own wording; check the course on kurser.dtu.dk for the exact blocker.

## How to approve

There is no command to edit a draft's courses: a template is approved as it is, or left unapproved. A requested change goes into the generator (or the regulations data) and the programme is drafted again.

Template ids are deterministic (uuid5 of programme and start term), so the ids above are the ones production gets. In the Dokploy `compass-pipeline` container:

```sh
python -m dtuca.pipeline templates draft --start-year 2027   # stores the drafts
python -m dtuca.pipeline templates list                      # ids and DRAFT / reviewed

# approve only the ones the reviewer accepted, by id or by programme:
python -m dtuca.pipeline templates review --id <template id> --approve
python -m dtuca.pipeline templates review --programme bsc-software-technology --start-year 2027 --approve

# withdraw one again: replace --approve with --unapprove
```

Compare the `templates draft` report in production with the sheet before approving: production's course pages were fetched on a different day. Re-running `templates draft` replaces an unreviewed draft in place (same id) and never touches an approved one.
