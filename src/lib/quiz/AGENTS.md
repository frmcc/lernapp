# src/lib/quiz — Konzept-Lernen's generation: uploads, readers, authors

The ladder engine's upload: `src/lib/quiz/concept-upload.ts › runConceptUpload` (two calls), its
question writer `src/lib/quiz/concept-writer.ts`. The team engine's roles: `team-*-io.ts` (the
prompt half), `team-*-parse.ts` (replies), `team-*-reads.ts` (what a role reads), its uploads
`concept-team-*.ts`. Shared intake shapes: `src/lib/quiz/quiz-generator.ts` (languages, the file
on disk, temp cleanup), `src/lib/quiz/quiz-stage.ts › QuizPart`, `src/lib/quiz/upload-contract.ts`
(accepted extensions). v1's one-quiz-per-lecture pipeline left on 2026-11-29 (`docs/decisions.md`;
its prompts in legacy/v1/README.md, its code at the git tag `v1-final`).

## Invariants

- Call budgets: root rule 7 (`docs/concepts.md`, `docs/concepts-team.md`); a task DAG is expanded
  by code, never by an LLM.
- `quiz-generator.ts` and `quiz-stage.ts` keep their v1 basenames (root rule 9) but hold only the
  shared shapes above.
- Progress events carry the step contract the client labels
  (`src/lib/concepts/concept-contract.ts › CONCEPT_UPLOAD_STEPS`, Mirrors in `src/lib/concepts/AGENTS.md`).

## Mirrors

- ~ `src/lib/concepts/concept-kern-repair.ts › missingFacetRecords` ↔ `src/lib/prompts/quiz-concept-build.prompt.ts › CONCEPT_BUILD`
- ~ `src/lib/quiz/team-integrator-io.ts › integratorIO` ↔ `src/lib/quiz/team-integrator-parse.ts › parseIntegratorReply` ↔ `src/lib/prompts/quiz-concept-integrator.prompt.ts › CONCEPT_INTEGRATOR`

## Tests

`conceptparse`, `conceptstore`, `teamupload`, `teamknowio`, `teamitemsio`, `teamdepthio`.
