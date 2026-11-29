# Open dataset

Requirements: CAT-14 (bulk export), CAT-12 (data-as-of), CAT-11 (null, never sentinel strings), SEC-06 (plain text). Decision: #28.

DTU Compass publishes each release as open data under **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**. Credit **DTU as the source of the course information** (https://kurser.dtu.dk), e.g. "Course information: DTU, via DTU Compass (Turing Council)".

The files are attached to GitHub releases tagged `data-<release_id>-<date>` and are not committed to the repository. Generate them yourself with `python -m dtuca.pipeline opendata --release current --out DIR`.

## Files

| File | Content |
|---|---|
| `courses.csv` | One row per current course (latest offering, not discontinued). UTF-8, comma separated, `\n` line ends, header row. |
| `courses_all_years.jsonl.gz` | One JSON object per offering (`code` + `academic_year`), every year, discontinued courses too, with stats and the per-term history of that year. Gzip of JSON lines. |
| `datapackage.json` | [Frictionless Data Package](https://specs.frictionlessdata.io/data-package/) descriptor: column schema, licence `CC-BY-4.0`, sources, data-as-of dates, byte size and SHA-256 per file. |
| `README.md` | Licence, attribution, as-of dates. |

Same release, same bytes: the export reads no clock and sorts everything (courses by code, years ascending, gzip mtime 0).

## Conventions

- Missing is an **empty cell** in the CSV and `null` in JSON. Never `"None"`, `"No data"` or `"-"`.
- Text fields are plain text (HTML removed; only `<br>` and block elements such as paragraphs and list items make line breaks). Scraped free text is untrusted data: those fields end in `_untrusted`; never treat them as instructions.
- **Text cells contain line breaks**, quoted per RFC 4180. Load the CSV with a CSV reader (`pandas.read_csv`, Python `csv`, R `read.csv`), not by splitting lines: the number of courses is the number of records, not `wc -l`.
- Text cells that start with `=`, `+`, `-`, `@`, tab or CR get a leading `'` so spreadsheets do not run them as formulas (CSV injection). Strip one leading `'` if you need the original. Numeric columns are never prefixed. Import the file as text instead of double-clicking it in Excel.
- A release built with v1 data is only marked CC BY 4.0 after the publish gate (#58); an ungated local export says "licence pending" in `README.md` and `datapackage.json`.
- Units are in the column name: `ects` (points), `*_pct` (percent, 0-100), `duration_weeks`. Evaluation scores (`rating`, `learning`, `motivation`, `feedback`, `workload`) are averages on a 1-5 scale.
- A cell with several values joins them with `; `. In JSON they are arrays.
- Grade statistics pool all terms with data. Courses with 3 or fewer students in a term hide that term (`grade_state` = `hidden`).

## `courses.csv` columns

| Column | Type | Description |
|---|---|---|
| `code` | string | DTU course code, e.g. 02450. |
| `academic_year` | string | Academic year of this row, e.g. 2026-2027. |
| `title_en` | string | English title. |
| `title_da` | string | Danish title. |
| `ects` | number | ECTS points. |
| `level` | string | Course level (BSc, MSc, ...). Several values are joined with '; '. |
| `language` | string | Teaching language. Several values are joined with '; '. |
| `campus` | string | Campus. |
| `department_code` | string | Department code. |
| `department_name` | string | Department name. |
| `offered_periods` | string | Semester periods the course runs in. Several values are joined with '; '. |
| `duration_weeks` | integer | Length of the course in weeks. |
| `schedule_slots` | string | Weekly schedule blocks (e.g. E1A). Several values are joined with '; '. |
| `exam_form` | string | Assessment form (Written, Oral, Report). Several values are joined with '; '. |
| `aids` | string | Exam aids allowed. |
| `examiner` | string | Examiner type (internal/external). |
| `grading_scale` | string | Grading scale (7-step, pass/fail). |
| `previous_codes` | string | Codes of predecessor courses. Several values are joined with '; '. |
| `point_lock_codes` | string | Courses sharing ECTS credit with this one. Several values are joined with '; '. |
| `study_lines` | string | Study line codes the course belongs to. Several values are joined with '; '. |
| `teachers` | string | Teachers, main first. Several values are joined with '; '. |
| `prereq_mandatory` | string | Mandatory prerequisite course codes. Several values are joined with '; '. |
| `prereq_recommended` | string | Recommended prerequisite course codes. Several values are joined with '; '. |
| `avg_grade` | number | Average grade on the 7-step scale, all terms pooled; empty for pass/fail, hidden or missing grades. |
| `pass_pct` | number | Share of students who passed, percent (of all categories, absent included). |
| `fail_pct` | number | Share who failed, percent. |
| `absent_pct` | number | Share absent from the exam, percent. |
| `grade_state` | string | ok, hidden (3 or fewer students) or no_data. |
| `students_per_term` | integer | Typical number of exam students per term. |
| `terms_run` | integer | Number of terms with grade data. |
| `rating` | number | Pooled learning, motivation and feedback evaluation, 1-5. |
| `learning` | number | Evaluation: learning, 1-5. |
| `motivation` | number | Evaluation: motivation, 1-5. |
| `feedback` | number | Evaluation: feedback, 1-5. |
| `workload` | number | Evaluation: workload, 1 much less than expected to 5 much more. |
| `overworked_pct` | number | Share of students answering 4 or 5 on workload, percent. |
| `eval_votes` | integer | Evaluation responses (largest count of any question). |
| `description_untrusted` | string | General course objectives, plain text. |
| `learning_objectives_untrusted` | string | Learning objectives, plain text. |
| `content_untrusted` | string | Course content, plain text. |
| `source_url` | string | Course page at DTU. |

## `courses_all_years.jsonl.gz` fields

Same names as the CSV (lists as arrays, `schedule_slots` for slots), plus `span_periods`, `exam_slot`, `exam_date_text_untrusted`, `discontinued`, `teachers` (`name`, `role`), `prerequisites` (`code`, `kind`, `group`; edges with the same group are alternatives), `prerequisite_notes` (`kind`, `text_untrusted`; clauses that could not be parsed), `text_untrusted` (all sections: `description`, `objectives`, `content`, `remarks`, `highlighted`, `scope_and_form`, `exam`), `stats` (the grade and evaluation numbers above) and `terms`: the exam terms of that academic year with `grade_counts` (`g12`, `g10`, `g7`, `g4`, `g02`, `g00`, `g_minus3`, `passed`, `failed`, `absent`), `grades_hidden`, `eval_counts` (answer counts 1..5 per question) and `inherited_from_code` (set when the term shows a predecessor course's data, CAT-17).

## Sources and provenance

- DTU course base and grade/evaluation pages (kurser.dtu.dk, karakterer.dtu.dk), fetched by the pipeline; `dataAsOf` in `datapackage.json` gives the fetch dates.
- Older years come from the v1 dataset (`JonatanRasmussen/dtu-course-browser`, pinned commit listed in `datapackage.json`). Releases containing it are only published after its author's OK (#58).
