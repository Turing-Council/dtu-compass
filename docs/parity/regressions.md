# §5 regression tests (DQ-03)

Every bug of [`01-requirements.md` §5](../rebuild/01-requirements.md) has a test named
`test_bugNN_*` (web: `bugNN:`), so `pytest -k bug07` finds the one for #7. This table is the
index; keep it current when a test moves.

| # | v1 bug | Test (what it asserts) |
|---|---|---|
| 1 | Study-line keys (`BENG_CE`, `BENG_ITE2`, `BSC_BI`, `BSC_MT1`) match nothing | `tests/catalogue/test_regressions.py::test_bug01_every_study_line_key_selects_its_courses`: every canonical study line gets a unique key, the keys the data lists are the facet values, and each selects its course |
| 2 | Recommender language filter sends `Danish`/`English`, data keys are `dk`/`eng` | `tests/catalogue/test_regressions.py::test_bug02_language_filter_values_are_the_data_values`: normaliser, facets and the shared `CourseFilter` use the same two values |
| 3 | Recommender ignores July and August | `tests/catalogue/test_regressions.py::test_bug03_july_and_august_periods_are_kept_and_filterable` (schedule text to `offered_periods` to the `periods` filter) |
| 4 | Letter codes (`KU181`): search not upper-cased and needs 5 characters, `/course/<id>` case-sensitive, `\d{5}` extraction | `tests/domain/test_domain_codes_ects.py::test_bug04_extract_codes_finds_codes_with_letters`, `tests/catalogue/test_regressions.py::test_bug04_search_finds_letter_codes_in_any_case_and_prefix`, `tests/api/test_regressions_api.py::test_bug04_course_lookup_is_case_insensitive`; web: e2e `lower-case codes redirect to the canonical URL` (`web/e2e/smoke.spec.ts`) |
| 5 | Search text passed to pandas as a regular expression | `tests/catalogue/test_regressions.py::test_bug05_search_text_is_never_a_regular_expression` (`.*`, `(`, `[a-z`, `(a+)+$` ...) |
| 6 | `sort_by=course_numbers` returns 0 results; "sort by responsible" sorts by photo URL | `tests/catalogue/test_regressions.py::test_bug06_sort_by_code_works_and_there_is_no_sort_by_photo` |
| 7 | Objectives row always renders and can print "None" | `tests/pipeline/test_pipeline_regressions.py::test_bug07_*`: a missing section is `null` (the text "None" never reaches the payload, which also refuses it); web: e2e `bug07` (a null section is left out of the course page, never printed as "None") |
| 8 | `gradegraph.js` missing: 404 on every course page, bars sized wrong | `web/tests/regressions.test.mjs` `bug08`: the chart is server-rendered SVG with no script file, and shares add up to 100. The route-level check is the e2e `pages run with zero CSP violations` |
| 9 | Overworked % divides by learning votes | `tests/domain/test_domain_metrics.py::test_bug09_overworked_uses_workload_votes`; parity: `bug09_overworked_denominator` (26 of the 50 reference courses), `tests/pipeline/test_pipeline_parity.py::test_bug09_overworked_uses_workload_not_learning_votes` |
| 10 | Average stats leave out courses with 0% fail | `tests/domain/test_domain_metrics.py::test_bug10_summary_includes_zero_percent_fail_courses`; parity: the averages table, `test_averages_include_courses_with_zero_percent_fail` |
| 11 | ECTS `7,5` read as `75` and divided by 10 to hide it | `tests/domain/test_domain_codes_ects.py::test_bug11_ects_decimal_comma`, `::test_bug11_ects_comma_is_not_thousands`; parity: `bug11_decimal_ects`, `tests/pipeline/test_pipeline_parity.py::test_bug11_decimal_ects_read_as_ten_times` |
| 12 | `Spring E7` vs `Spring F7`: F7 never matches | `tests/domain/test_domain_slots.py::test_bug12_spring_evening_slot_matches`, `::test_bug12_autumn_not_double_prefixed` |
| 13 | Grade label "Ikke Godkendt" never matches (capitalisation) | `tests/domain/test_domain_metrics.py::test_bug13_ikke_godkendt_counts_as_absent`; parity: `test_bug13_more_absent_counts_only_for_pages_we_fetched` |
| 14 | Mandatory prerequisites left out of the embedding text; clean-up strips digits and æ/ø/å | `tests/pipeline/test_pipeline_normalise.py::test_bug14_mandatory_prerequisites_are_kept`, `::test_bug14_no_digit_or_danish_letter_stripping` (the prerequisite data and its text). Embedding text: `tests/catalogue/test_embeddings.py::test_bug14_embedding_text_keeps_digits_danish_letters_and_mandatory_prereqs`; `tests/db/test_embed_db.py::test_bug14_embedding_text_of_a_release_has_the_mandatory_prerequisites` |
| 15 | Historical years show today's teachers | `tests/pipeline/test_pipeline_normalise.py::test_bug15_each_year_has_its_own_teachers`; `tests/db/test_pipeline_release_db.py` (per-year teachers through the database) |
| 16 | Unknown courses return 200, JSON errors return 200 | `tests/api/test_regressions_api.py::test_bug16_*` (404, 422, 405 and 503 are real statuses with a JSON body); web: e2e `unknown course is a real 404 with suggestions` |
| 17 | `offschedule` used in two categories, the query parser cannot tell them apart | `tests/domain/test_domain_regressions.py::test_bug17_*`: "special schedule" is one flag, never a slot or a period |
| 18 | Grade bars: Pass and 7 share a colour, percentage labels are transparent | `web/tests/regressions.test.mjs` `bug18`: failing bars have their own colour and a hatch (colour is never the only signal), labels are not transparent; the rendered check is the e2e `bug18` (hatch on failing bars only, visible label); contrast of both chart colours is in `web/tests/tokens.test.mjs`. Passing grades share one fill by design (colour never carries the grade, UX-01), so Pass and 7 are told apart by their labels |
| 19 | No grade data shown (and sorted) as "0% fail" | `tests/domain/test_domain_metrics.py::test_bug19_no_grade_data_is_none_not_zero_percent_fail`, `::test_bug19_hidden_grades_differ_from_no_data`; `tests/catalogue/test_search.py::test_no_data_course_is_not_zero_percent_fail`; parity: `test_bug19_hidden_grades_are_not_a_number` |

## v1 parity (DQ-02)

[`report.md`](report.md) (and `report.json`) compare our derived metrics for 50 reference courses
with v1's final website table, `website/static/csv_files/course_df.csv` at the pinned v1 commit
(sha256 in `dtuca/pipeline/sources/v1/files.py`; the CSV is never replaced by a pickle). Every
difference is equal within tolerance, explained by a reproduced reason, or `UNEXPLAINED`.
`tests/pipeline/test_pipeline_parity.py` runs the comparison on the committed fixture
`backend/tests/fixtures/parity/` (the same 50 courses) with no database or network, fails on any
`UNEXPLAINED` difference, and fails when `report.json` or `report.md` differ from what the code produces from the fixture (byte for byte).

What CI does not cover: it runs on the frozen fixture, so a change to parsing, normalising or the v1 pin shows up only when someone regenerates the report; and `select_courses` runs over just the 50 fixture courses (it returns all of them), so a change to the selection rule is caught by regenerating, not by CI.

The reference set only contains courses whose v1 table matches the data v1 scraped for them; the report says how many of v1's 1744 courses do not (49), and that comparing them anyway leaves cells unexplained.

Regenerate after a change to `domain/metrics.py`, the normaliser or the v1 pin (about 1 minute,
under 100 MB of disk). Use a fresh raw store: a store with DTU pages makes the release not
v1-only, and then newer data shows up as differences.

```sh
docker run -d --rm --name parity-pg -e POSTGRES_PASSWORD=parity -e POSTGRES_DB=dtuca -p 55433:5432 postgres:16-alpine
cd backend
export DATABASE_URL=postgresql+psycopg://postgres:parity@127.0.0.1:55433/dtuca RAW_STORE_DIR="$(mktemp -d)"
uv run alembic upgrade head
uv run python -m dtuca.pipeline fetch --sources v1 --years 2020-2021..2026-2027
uv run python -m dtuca.pipeline run --no-fetch --sources v1 --years 2020-2021..2026-2027
uv run python -m dtuca.pipeline parity --release 1 --write-fixture tests/fixtures/parity
docker stop parity-pg
```

`parity --release current` does the same for the live release (a release with DTU pages is
compared as is, and the report says so). `--reference FILE` uses another table; its sha256 is
printed in the report.
