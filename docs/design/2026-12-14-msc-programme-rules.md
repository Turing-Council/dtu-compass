# MSc programme rules in the planner (CAT-16)

Status: plan of 2026-12-14. Phases 0 to 6 are built, except the drift check, the draft generator and `includes` of phase 5. [Which programmes have rules](#coverage-2026-12-24), [how to add one](#adding-or-changing-a-programme).

## Goal

A student picks their MSc programme, and the planner then shows two things:

- **What the programme requires,** in words:
  - what is mandatory ("Required: one of 12100 / 12101 / 12105 / 12106");
  - what must be chosen ("Choose 2 of these 6 core courses");
  - what fills the rest ("Fill the remaining 30 ECTS from 36 courses").
- **How far the plan has come,** as a ring chart in DTU's category colours: programme-specific, polytechnical foundation, electives and thesis. It fills as courses are planned and passed.

Each course in the plan also says which category it counts in. MSc comes first, starting with Computer Science and Engineering (CSE) end to end, then the other MSc programmes. BSc comes later.

## Facts this plan rests on (checked 2026-12-14)

1. **The MSc shape is DTU-wide.** 120 ECTS: polytechnical foundation 10, programme-specific 50, electives 30, thesis 30. Source: dtu.dk/english/education/graduate/programme-structure. One exception, found later: Technology Entrepreneurship asks for 5 and 55.
   - The CSE programme specification adds three things:
     - the figures are minimums;
     - ECTS above a group's requirement count as electives;
     - the thesis may be 30, 32.5 or 35 ECTS.
2. **DTU draws this structure as a donut** (same page, image `msc-structure.png`). The colours are DTU design-guide secondary colours, read from the image's pixels and not re-checked by the reviewer:

   | Category | Colour |
   |---|---|
   | Programme-specific | blue `#2F3EEA` |
   | Polytechnical foundation | bright green `#1FD082` |
   | Electives | orange `#FC7634` |
   | Thesis | red `#E83F48` |
3. **Where the rules live.**
   - 32 of DTU's 34 own MSc programmes have a static curriculum page at `/english/education/graduate/msc-programmes/<slug>/curriculum`.
   - The authoritative text, including **previous intake years**, is the programme specification at `student.dtu.dk/en/programme-specifications/master-of-science-in-engineering/<slug>`.
   - There is no API. Course pages on kurser.dtu.dk don't say which programme a course is mandatory for.
   - Our `course_study_line.category` only knows "foundation" or "programme", which cannot express a rule like "choose 2 of these 6".
4. **CSE rules by intake** (verified in the programme specification). There is one base curriculum (Sept 2026 and later), plus courses that can *also* count for older intakes:
   - **before Sept 2026:**
     - 02285;
     - the 42500 / 42501 / 42504 and 42502 / 42503 / 42505 innovation courses as polytechnical foundation;
   - **before Sept 2025:**
     - 02239 as a core course;
     - 02233, 02238, 02255 and 02263;
   - **before Sept 2024:**
     - 38105 and 38108 for innovation II;
     - 02223 as a core course;
     - 02204, 02224 and 02257.

   Older cohorts:
   - The Sept 2023 and Feb 2024 intakes had foundation 5 / programme-specific 55. With the 3-year limit, only Feb 2024 students remain, until Feb 2027, so this variant is left out.
   - Admissions before Sept 2023 used an older structure (general competences / technological specialisation, 30 each). Those students are past the 3-year limit, so this is left out too.
5. **Rule kinds across programmes** (survey of 32 curriculum pages). Inside programme-specific, programmes use:
   - choose N ECTS or N courses from a list;
   - min and max ranges;
   - "the rest of the list";
   - overflow to electives (38103 is 10 ECTS, but only 5 count);
   - cascades, where a course counts downwards but not upwards (Electrical Engineering, EE: INNO → CORE 1 → CORE 2 → AVANC);
   - "from at least two groups";
   - packages of courses;
   - courses that count in one block only.

   CSE's "at most one 38xxx course counts in programme-specific" rule needs nothing new: 38xxx courses only appear in innovation II, so `max_ects: 5` on that group covers it, including the 38103 split.
6. **Specialisations are optional** in CSE, EE and Business Analytics. They are recommended course bundles that can add a title to the diploma. Students are admitted to the programme, not to a specialisation.
7. **Electives.**
   - Any MSc course counts.
   - At most 10 ECTS of bachelor courses *and general engineering courses together*.
   - BEng courses are not allowed.
8. **Thesis.** The thesis may start only when 15 ECTS or fewer are outstanding besides the thesis. An exemption can be applied for, so we show this as a warning, not an error.

## Design

### Inputs

- **Programme.**
  - The key is the existing study-line code, e.g. `msc-computer-science-and-engineering`.
  - `plan.programme` stays free text (`tools/plans.py:100`). Rules apply only when it exactly matches a covered key; anything else gets no rules and no error.
- **Intake.**
  - Taken from `plan.start_term` with the PLAN-05 semester rule: autumn or January means a September intake; spring through August means a February intake.
  - The MSc programme picker sets `start_term` to the intake term.
  - Plan items before the intake (e.g. BSc courses kept in the same plan) are left out of the evaluation.

### Rule model (pure, `backend/dtuca/domain/curriculum.py`)

```
Curriculum(programme_code, intake_from: Term, total_ects=120, source_url, checked_on,
           categories: [Category], notes_untrusted: [str])
Category(kind: foundation|programme|elective|thesis, min_ects, groups: [Group])
Group(id, label, codes: [str], also_before: {Term: [str]},   # older-intake additions (fact 4)
      includes: [group id],                                  # cascade (phase 5, EE); unused for CSE
      min_ects?, max_ects?, min_courses?)
```

- **Rule sentences come from the fields,** in English and Danish: "Required: one of…", "Choose 2 of 6", "Fill the remaining N ECTS". The page's raw rule sentence is kept only as `rule_text_untrusted`, for reviewers.
- **Anything the model can't express** goes in `notes_untrusted` and appears under "Check yourself". Notes are never pass or fail. Examples:
  - the 38401 / 38403 / 38405 alternative is for students with "advanced innovation competences";
  - PhD courses;
  - general engineering courses.
- **A group without a course for the intake is left out** (`groups_for`): a list only for older intakes asks a newer student for nothing.
- **The model grows only when a programme being added needs it.**

**`evaluate(plan, view, curriculum) -> Progress`**, greedy and deterministic:

1. **Pick the items that count.**
   - Take items from the intake term onwards.
   - Drop failed items.
   - Remove duplicate codes, keeping a passed copy. This also fixes `validate`'s `GroupEcts` double count (`plan.py:579`).
   - Of point-locked pairs, count only the first.
   - An unknown code, or a course with `ects=None`, goes to `not_counted`.
   - A multi-period course counts its full ECTS once.
2. **Order the courses.** Fewest eligible groups first, then passed before planned, then by code.
3. **Assign.** Put each course into the first group, in declared order, that still needs ECTS or courses. ECTS above `max_ects` move on to the next group that accepts them, then to electives.
4. **Cap each category at its minimum;** the surplus goes to electives. Electives count every MSc course, with the BSc cap.
5. **Return:**
   - ECTS per category and per group, planned and passed;
   - unmet constraints;
   - `{item_id: category}` for the board;
   - new issues:
     - `bsc_elective_cap` (warning);
     - `beng_not_allowed` (warning);
     - `thesis_too_early` (warning; phase 6).

**Course level** (`CourseInfo` gains `levels`, filled from `course.level[]`):
- a course is MSc when 'MSc' is among its levels;
- it counts towards the BSc cap when it is BSc without MSc;
- `beng_not_allowed` applies only when BEng is its only level;
- PhD courses go to notes.

**Tests:**
- the CSE cases:
  - 38103 split;
  - 02266 + 38102 (fewest-options-first puts 38102 in INNO and 02266 in the rest);
  - core 2-of-6 overlapping the rest list;
  - two courses from the 12100 series;
  - BSc cap;
  - an older intake's extra courses;
- a property test: greedy equals brute force on small random plans;
- ≥ 90% coverage of `domain/` (OPS-02).

### Data: reviewed files in the package

- **Files.** `backend/dtuca/curricula/<programme_code>.json`: the base lists plus `also_before` additions. They are written by hand from the specification and reviewed in a PR. A wrong rule would tell a student they're on track when they aren't, and the rules are prose, so we don't scrape them.
- **Loading.** The api loads the files at start-up into an immutable map, and they deploy on merge (ADR-008). There is no table and no migration: ADR-005 already rejected release-bound storage for reviewed content because fixes then wait for a release.
- **Checks.**
  - CI validates each file against the domain model. It also plans 150 random sets of courses per file and intake and compares `evaluate` with an exact solver: when every rule can be met, `evaluate` must find it (`backend/tests/catalogue/test_curricula.py`). Two rules that ask for something may share courses as long as that holds.
  - The pipeline's validation report warns when a curriculum code is missing from the published release, and that programme is then hidden. Publishing never stops because of a hand-written file.
- **Not built yet, and due now that many programmes are covered:**
  - a drift check that compares each `/curriculum` page's codes with the file;
  - a draft generator.

### Tools (AGT-05: defined once, so REST, MCP and the assistant all get them)

- **`get_curriculum(programme, start_term?)`** returns:
  - the categories, groups, codes, rule sentences and notes for that intake;
  - or "not covered for this intake".

  It is public `GET` with the standard 5-minute `s-maxage`. The rules are not release-bound, so the ETag carries a fingerprint of the rule files and a fix shows within `s-maxage` of the deploy. The `release` cache tag stays on the response (a per-tool tag would need new REST plumbing).
- **`validate_plan`** returns `requirements` (the progress above) when the plan's programme is covered.
  - Its description changes to: progress per category, not a graduation verdict.
  - The ad-hoc `groups` argument stays.
- **`get_dataset_info`** lists `programmes[]` (code, name, intakes covered, source URL). This is the one place to discover what is covered.
- **Also:**
  - a `CAPABILITIES` row in `tools/capabilities.py` (AGT-13);
  - the tool count in §5.1 of the architecture doc;
  - regenerate the OpenAPI client with the `just` recipe.

### Web

- **Programme picker.**
  - "New plan" and plan settings get an MSc programme select that lists only covered programmes and asks for the intake (Sept or Feb, plus the year).
  - A plan whose intake is not covered shows one line saying so.
- **Ring** (`web/components/programme-ring.tsx`).
  - Hand-rolled SVG like `grade-distribution.tsx`; no chart library.
  - Four segments sized by required ECTS, with 1–2 px separators between them.
  - Within each segment: a solid fill for passed ECTS, a tint for planned ones.
  - The centre shows `x / 120 ECTS`. The thesis segment shows "30 ECTS · not placed" until phase 6.
  - **Text labels are compulsory** (name and `planned / required`), and there is a table fallback for screen readers. Colour is never the only signal (UX-01, WCAG 1.4.11).
  - Works in light and dark themes and from 320 px wide.
- **Requirements panel.**
  - One section per category.
  - Each group shows a badge built from its fields ("Required: one of", "Choose 2 of 6", "Fill remaining 30 ECTS") and its progress.
  - Course chips are "in plan", "passed" or `+ Plan` (the existing add flow).
  - Long lists (36 courses) fold away and can be filtered by code or title.
  - "Check yourself" lists the notes.
- **Board.** Each card gets a small mono tag (`POLY` / `PROG` / `ELEC`). **Not a coloured dot:** the card dot is already the status dot (`board.tsx:46`), and `passed` is `#1fd082` in dark mode, the same green as polytechnical foundation.
- **i18n.** English and Danish (UX-04), using DTU's Danish terms (polyteknisk grundlag, programspecifikke kurser, valgfrie kurser, speciale).

### Colour: option A chosen (maintainer, 2026-12-14), recorded in [ADR-014](../decisions/014-msc-programme-rules.md)

DTU's colours collide with three DESIGN.md rules:

- "never use study-line colours" in arcs and rings (`DESIGN.md:144`);
- "one accent per element" (`:98`);
- all four together "only for whole-council motifs" (`:184`).

Green and orange also mean OK and warning (`:99`).

Contrast is low in both themes:

| Colour | Background | Contrast |
|---|---|---|
| Blue `#2F3EEA` | dark | 2.8:1 |
| Green `#1FD082` | white | 2.0:1 |
| Orange `#FC7634` | white | 2.7:1 |

Thesis red is also close to the `error` colour.

- **Option A (recommended).** Use DTU's colours, in the ring and its legend only. An ADR names the three exceptions. Separators and text labels carry the meaning. The colours are used nowhere else.
- **Option B.** Draw the categories on the lilac ramp. This needs no exception, but loses the DTU recognition.

## Coverage (2026-12-24)

32 programmes have rules: 31 of the 34 MSc study lines in the catalogue, and Design and Innovation, which has no study line there. The five of phases 2 and 5 came first; the other 27 were written on 2026-12-24 from both pages of each programme and compared with them again by readers who had not written them. Writers and readers were AI agents, so the review by a person that phase 5 asks for is still open for these 27. Every course code in the files is in the current release.

Without rules:

| Programme | Why |
|---|---|
| Sustainable Energy | Stopped. Its page has no rules any more |
| Transport and Logistics; Quantitative Biology and Disease Modelling | Stopped. The pages describe the 5/55 structure of September 2023 and spring 2024, which no file covers |
| Arctic Engineering | The page asks for a mandatory course without giving its number, and its ECTS for 12852, 12853 and 41525 are not those of the course base. The planner would say wrong things |
| Biomanufacturing | An Industry MSc over four years with a structure of its own |
| Quantum Information Science; Business Administration and Bioentrepreneurship | No curriculum page at DTU |

A plan without rules still works: the planner checks clashes, prerequisites and ECTS, and says that it does not know the rules.

## Adding or changing a programme

1. Read both of DTU's pages: the curriculum page and the programme specification (`source_url` and `spec_url` in the files). The specification also has the older intakes.
2. Write `backend/dtuca/curricula/<study line code>.json`; a programme without a study line gets a code of the same form. The lists are those of today's intake. Courses that only count for students who started earlier go in `also_before`.
3. `intake_from` is the first intake that the lists describe fully. Say in the last note who is not covered.
4. Put narrower rules before wider ones, and the rule without a number ("the rest of the list") last. A course goes to the first rule that still needs it.
5. What the fields cannot say goes in `notes_untrusted`, in one or two plain sentences each: the planner shows them under "Check yourself". When DTU's page is unclear, write what it says and what the planner does. Never guess.
6. Ask `get_courses` for every code. One code that the release does not know hides the whole programme.
7. Run `uv run pytest tests/catalogue/test_curricula.py` in `backend/`, set `checked_on`, and have somebody else compare the file with both pages.

## Phases (one or more PRs each, tests included; `just lint test` passes)

| # | What | Done when |
|---|---|---|
| 0 | ADR-014 (Accepted 2026-12-14): rule model, reviewed files in the package, colour exceptions. On acceptance: a DESIGN.md line pointing to it, and spec updates: CAT-16 (source is dtu.dk and student.dtu.dk, not the login-gated sdb.dtu.dk), PLAN-06 P2, and a new PLAN-13 (programme progress and requirements) | Maintainer approves |
| 1 | `domain/curriculum.py`: model, `evaluate`, level rules, issues; `CourseInfo.levels`; the dedup fix | Tests above pass; ≥ 90% coverage |
| 2 | CSE JSON file (base plus 3 `also_before` steps), loader, CI schema check, pipeline warning on missing codes | The file loads, and a missing code hides CSE with a warning |
| 3 | `get_curriculum`, `validate_plan.requirements`, `get_dataset_info.programmes`, capabilities row, regenerated client | REST and MCP parity tests; an agent gets rules and progress in 2 calls |
| 4 | Web: picker, ring, requirements panel, board tags, en/da | e2e: pick CSE (Sept 2025 intake), add 12100 + 38400, and foundation is full; check with 3 CSE students |
| 5 | Other MSc programmes: DTU Compute's (MMC, HCAI, Business Analytics) first, then by size. Add `includes` for EE, "at least two groups" and packages only when needed. Build the drift check and draft generator here | Each file is reviewed against its specification by a person |
| 6 | Thesis placement: `thesis {start_term, ects}` across every storage path (DB `plan`, `PlanJsonIn`, the `v1.` link payload, localStorage plans, `plan_version.meta_json`, the `get_plan` diff, exports) and `thesis_too_early` (outstanding = 120 − thesis ECTS − ECTS of non-failed items that end before the thesis term) | Parity tests on every path |
| 7 | Specialisations as optional bundles | Later |
| 8 | BSc: different blocks (foundation 55 / programme-specific 55 / projects 25, including the BSc project / electives); colours not verified | Later; needs its own research |

## Not doing (and why)

- **Scraping the rules live:** it would guess wrong silently.
- **A rule table per release:** fixes would wait for a release (ADR-005).
- **The pre-2023 structure and the 5/55 2023 variant:** past or nearly past the 3-year limit.
- **A graduation verdict:** exemptions, credit transfer and Head of Studies approvals are invisible to us.
- **Overlap rules beyond point locks:** point locks are already checked (PLAN-05).

## Open questions

1. ~~Colour: option A or B?~~ A (DTU colours, ring only), 2026-12-14.
2. Is phase 6 (thesis placement) worth it, or is "30 ECTS · not placed" enough?
3. After CSE, the order of phase 5 programmes: DTU Compute's first?

## Sources

- CSE curriculum: https://www.dtu.dk/english/education/graduate/msc-programmes/computer-science-and-engineering/curriculum
- CSE programme specification: https://student.dtu.dk/en/programme-specifications/master-of-science-in-engineering/computer-science-and-engineering
- EE curriculum (cascade; lists 34848 and 46745 in both INNO and AVANC despite its own exclusion note): https://www.dtu.dk/english/education/graduate/msc-programmes/electrical-engineering/curriculum
- MSc structure and donut: https://www.dtu.dk/english/education/graduate/programme-structure
- DTU colours: https://designguide.dtu.dk/colours
- Programme index (37 programmes): https://www.dtu.dk/english/education/graduate/msc-programmes
- Not verified:
  - the specialisation subpages;
  - whether every programme's DOM matches CSE's;
  - the last ~155 KB of the CSE specification;
  - BSc figures for Software Technology.
