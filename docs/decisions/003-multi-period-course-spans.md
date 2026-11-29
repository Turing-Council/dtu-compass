# ADR-003: Multi-period course spans

- **Status:** Accepted (decided by the orchestrating agent on the maintainer's standing instruction to proceed; it states the intent of PLAN-12)
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `#48`, `PLAN-12`, `PLAN-05`, `02-architecture.md` §3.2

## Context

A plan item has a start term and `span_periods`. The normaliser stores `13 + 13` and `26 weeks` courses as `span_periods = 2`, `duration_weeks = 26`, `offered_periods = [autumn]`. Read as "2 consecutive periods" that is autumn then January, which gives wrong answers: a false clash with every January course, no clash in the spring slot, dependants of the course counted as satisfied while it still runs, ECTS taken from spring and put on January, and the exam checked in January. An integer span alone cannot tell autumn + January (13 + 3 = 16 weeks) from autumn + spring (13 + 13 = 26 weeks).

## Decision

`span_periods` counts periods of the same kind. `domain.terms.span_terms(start, n, main_only=False)` walks consecutive periods by default (`Autumn + January`, `Spring + June`). With `main_only=True`, a start in autumn or spring steps through the 13-week periods only: autumn, spring, next autumn.

`domain.plan` picks `main_only` per item from the course's `duration_weeks` (`CourseInfo.duration_weeks`): 26 or more and divisible by 13. Everything else, including 16 weeks and unknown durations, stays consecutive. All checks use the resulting terms: clashes, prerequisites (satisfied only after the last spanned term), ECTS split by duration (13 / 13), and the exam (last spanned term).

## Alternatives Considered

- **Store the spanned terms in the catalogue:** exact, but needs a pipeline and schema change for what is one rule. Rejected for now.
- **Make the normaliser emit span 3 (autumn, January, spring) for 13 + 13:** keeps "consecutive" but then occupies January, which is the false clash. Rejected.
- **Leave it and flag the course as ambiguous:** the normaliser flag already exists, but a validator that errors on most first-year plans cannot wait for a human look.

## Consequences

Plans with 26-week courses validate correctly. The rule keys on `duration_weeks`, so a course with a wrong duration gets wrong spans. The normaliser's `shortcut:` note and the "not adjacent" ambiguity flag for the autumn + spring pair become stale and should be removed in a pipeline follow-up.

## Revisit Trigger

A course whose real run does not fit these two shapes (for example 39 weeks over three semesters, or a start in a 3-week period with a long duration), or the catalogue storing explicit spanned periods.
