# src/lib/grading — Bewertung: Konzept-Lernen's graders

The ladder engine grades a batch in ONE call (`src/lib/grading/concept-batch.ts › runConceptBatch`,
its request and reply in `src/lib/grading/concept-grader.ts`); the team engine's graders are
`src/lib/grading/team-grade-io.ts` (prompts), `team-grade-micro.ts`, `team-grade-parse.ts` (replies)
and `team-grade-reads.ts` (reads). Feedback text: `src/lib/grading/feedback-parse.ts`. UI: the
concept views (`src/components/concepts/`), the ladder's result card
`src/components/grading/TaskReviewCard.tsx`. v1's grading (co-examiners, chief examiner,
Verständnis-Check, comparison shadows) left on 2026-11-29: `docs/decisions.md`, its prompts in
legacy/v1/README.md.

## Invariants

- Budgets: root rule 7 (`docs/concepts-team.md`); the AI's lenient verdict grades every typed
  answer, code compares a tap (`docs/concepts-grading.md`).
- The grader's feedback keeps v1's per-task labels, so
  `src/lib/grading/feedback-parse.ts › goodAnswerBullets` reads both engines unchanged; change
  a heading together with it (the Mirrors row in `src/lib/concepts/AGENTS.md`).
- Dates: root rule 4 (the writers: `src/lib/concepts/AGENTS.md`, `src/lib/team/AGENTS.md`).

## Tests

`conceptgrade`, `conceptbatch`, `teamgrading`, `teamgradeio`.
