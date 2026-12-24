# ADR-014: MSc programme rules as reviewed files; DTU's category colours in the programme ring

- **Status:** Accepted (maintainer, 2026-12-14). Partly superseded by [ADR-016](016-campus-redesign.md): the ring keeps four category colours, but in the site's own values instead of DTU's, and planned ECTS are hatched.
- **Date:** 2026-12-14
- **Related Issue / Requirement:** `CAT-16`, `PLAN-06` (P2 part), new `PLAN-13`, `AGT-05`, `AGT-13`, `SEC-06`, `UX-01`, `UX-03`. Plan: [`docs/design/2026-12-14-msc-programme-rules.md`](../design/2026-12-14-msc-programme-rules.md). Amends DESIGN.md §Colors (lines 98, 144 and 184) for one component.

## Context

Students should pick their MSc programme and see what it requires: what is mandatory, what must be chosen, and how far their plan has got. CAT-16 planned this as P2 from "DTU study regulations (sdb.dtu.dk)". sdb.dtu.dk is login-gated.

The public sources, checked 2026-12-14, are:

- the dtu.dk curriculum page of each programme (32 of DTU's 34 own MSc programmes have one);
- the student.dtu.dk programme specification, which also holds the rules for previous intakes.

Neither has an API. Course pages on kurser.dtu.dk don't say which programme a course is mandatory for.

Every MSc programme has the same four blocks: polytechnical foundation 10, programme-specific 50, electives 30 and thesis 30 ECTS. The rules inside programme-specific vary between programmes and are written as prose:

- choose N ECTS or N courses;
- min and max ranges;
- "the rest of the list";
- overflow to electives;
- cascades (EE);
- "from at least two groups";
- packages.

The rules also differ by intake. CSE allows extra courses for students admitted before Sept 2026, before 2025 and before 2024.

DTU draws the MSc structure as a donut, in design-guide colours:

| Block | Colour |
|---|---|
| Programme-specific | blue `#2F3EEA` |
| Polytechnical foundation | bright green `#1FD082` |
| Electives | orange `#FC7634` |
| Thesis | red `#E83F48` |

These are the same values DESIGN.md uses as study-line accents (CSE, AS, HCAI) and as status colours (green means OK, orange means warning). DESIGN.md also says:

- arcs and rings never use study-line colours (line 144);
- one accent per element (line 98);
- all four accents together only for whole-council motifs (line 184).

## Decision

1. **Rules are hand-written, reviewed JSON files in the backend package** (`backend/dtuca/curricula/<study-line code>.json`; the backend has no YAML library). They are not scraped.
   - Each file holds a base curriculum plus `also_before` additions for older intakes.
   - The api loads the files at start-up and they deploy on merge (ADR-008).
   - There is no table and no migration, so a correction doesn't wait for a release (the reason ADR-005 gives).
   - CI validates every file against the domain model.
   - The pipeline's validation report warns when a curriculum code is missing from the published release, and the programme is then hidden. Publishing never stops because of these files.
2. **The rule model is small and grows per programme.**
   - The pure model in `domain/curriculum.py` has categories (`foundation | programme | elective | thesis`) and groups (`codes`, `also_before`, `min_ects`, `max_ects`, `min_courses`; later `includes` for cascades).
   - Anything it cannot express is a `notes_untrusted` entry shown as "Check yourself", never pass or fail.
   - Courses are assigned to groups by a deterministic greedy rule (fewest eligible groups first, then passed before planned, then by code). A property test checks it against brute force.
   - The output is progress per category. It is never a graduation verdict.
3. **One registry definition per tool** (AGT-05):
   - a new `get_curriculum`;
   - `validate_plan` gains `requirements`;
   - `get_dataset_info` lists the covered programmes.

   Text taken from DTU pages is `*_untrusted` (SEC-06).
4. **The programme ring uses DTU's four category colours**, as an exception to DESIGN.md lines 98, 144 and 184 that applies to this one component.
   - The colours appear in the ring, its legend and the requirements panel's category-heading dots only. They are never used for other charts, the board or text.
   - On the board, the category is a mono text tag (`POLY` / `PROG` / `ELEC`), not a dot, because the board's dot is the status dot.
   - Every segment has a text label (name and `planned / required`), 1–2 px separators, and a table fallback for screen readers. This keeps colour from being the only signal (UX-01, WCAG 1.4.11), because the raw colours fall below 3:1 in places:

     | Colour | Background | Contrast |
     |---|---|---|
     | Blue | dark | 2.8:1 |
     | Green | white | 2.0:1 |
     | Orange | white | 2.7:1 |

   - Planned ECTS use a tint of the same colour, and passed ECTS the full colour.
   - The thesis segment's label says "thesis", so its red is not read as `error`.

## Alternatives Considered

- **Scrape the rules from the curriculum pages on each pipeline run:** no review step, but the rules are prose. A wrong parse would tell a student they are on track when they are not, and nobody would notice.
- **A `curriculum` table per release:** rollback would come for free, but every correction would wait for a release, and it needs a migration plus snapshot changes.
- **Categories on the lilac ramp (DESIGN.md as written):** no exception needed, but students would lose the colours DTU uses in its own programme diagram, which the maintainer chose to keep.

## Consequences

- Adding a programme means writing and reviewing a file against its specification. Coverage grows by hand, programme by programme, starting with CSE.
- When DTU changes a list, we find out from the pipeline warning (missing codes) or a reader's report. A drift check against the curriculum pages comes later, once several programmes are covered.
- DESIGN.md gets one line pointing to this ADR. Reviewers must reject the category colours anywhere outside the programme ring, its legend and the requirements panel's category-heading dots.
- The rules are not tied to a release. A plan checked yesterday and today can differ after a merge, and that is intended.

## Revisit Trigger

Any of these:

- DTU publishes curricula in a machine-readable form.
- More than about 10 programmes are covered and keeping the files by hand becomes the bottleneck.
- The TC brand book defines its own category colours.

2026-12-24: 32 programmes are covered, so the second one is close. The next step is the drift check, which tells us when DTU changes a page ([coverage](../design/2026-12-14-msc-programme-rules.md#coverage-2026-12-24)).
