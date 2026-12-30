# src/lib/reviews — Statistik, exam rows, calendar feeds

What is left of the review ladder since v1 left (2026-11-29, `docs/decisions.md`): the interval labels
old ReviewLog rows carry (`src/lib/reviews/srs.ts › intervalLabelFor`), the Statistik reads and its
filter (`src/lib/reviews/stats-query.ts`, `src/lib/reviews/stats-filter.ts`), the dashboard's 30-day
pass rate (`src/lib/reviews/review-query.ts › fetchPassRate30`), the Exam rows' client helpers
(`src/lib/reviews/exam-dates.ts`) and the calendar feeds (`src/lib/reviews/ics.ts`,
`src/lib/reviews/calendar-token.ts`). Konzept-Lernen schedules its own rows:
`src/lib/concepts/AGENTS.md`, `src/lib/team/AGENTS.md`.

## Invariants

- Root rules 4 and 5 apply to every date writer (the concept and team notes list them). The
  `SRSItem` rows v1 wrote stay in the database, unread by the app.
- Calendar tokens are read-only and revocable. `/api/calendar` (v1's due list) is an empty
  calendar kept for subscribers; `/api/calendar/done` lists every graded review.
- The Statistik filter (`src/lib/reviews/stats-filter.ts`: a reset point and hidden module names) is a VIEW: it never deletes
  or flags a ReviewLog row. Only `src/lib/reviews/stats-query.ts › fetchStatsPayload` and `src/lib/reviews/review-query.ts ›
  fetchPassRate30` apply it; the Abendkapitel and the done feed read all. By name and time, never per row.
- Two dueness rules exist: the Statistik panel's local day, and Konzept-Lernen's study days that
  begin at 04:00 Berlin (`src/lib/concepts/concept-days.ts › studyTomorrow`).

## Mirrors

- ~ `src/components/reviews/StatsPanel.tsx › startOfLocalDay` ↔ `src/lib/concepts/concept-days.ts › studyTomorrow`
- = `src/lib/concepts/concept-commit.ts › REVIEW_FEEDBACK_MAX` ↔ `src/lib/concepts/concept-review-log.ts › REVIEW_FEEDBACK_MAX`

## Tests

`statsfilter`.
