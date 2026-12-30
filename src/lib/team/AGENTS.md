# src/lib/team — Konzept-Lernen team engine

Design: `docs/concepts-team.md`. Queue, policy: `src/lib/concepts/`; role IO: `src/lib/quiz/`,
`src/lib/grading/`.

## Invariants

- Nothing in `src/lib` imports this domain; library code only enqueues, routes kick
  (`src/lib/team/team-kick.ts › startDrainIfIdle` in `after()`).
- One drainer per user (`ConceptDrainer` lease + fence), `sessionsPerLogin()` agy calls per
  login (`withGeminiCliLogin` in `withAgySessionGate`); only code expands the DAG.
- Idempotent reducers: row-by-row creates (a unique clash = there: `src/lib/db.ts › isUniqueViolation`, never a bare P2002 test), date CAS, no `$transaction` or
  raw-text fallback. A pure pass over a module's lexicon runs in steps
  (`src/lib/team/team-pace.ts › paced`): a held event loop kills the next query
  (`docs/concepts-team-queue.md › "Drainer"`).
- Code owns keys, dates, caps (`src/lib/concepts/concept-policy.ts › CONCEPT_POLICY`); AI
  VERDICTs grade typed answers; no grader sees confidence; no override joins ACCEPT.
- Team code never writes the ladder's `Concept` columns; team-lane concepts stay
  `tracked=false`; no route sends a key before its attempt is stored.
- Date writers (root rule 4): `docs/concepts-team.md › "Date writers"`; window/mask writes never
  touch `ladderDueDate`.

## Mirrors

- ~ `src/lib/concepts/concept-contract.ts › CONCEPT_METER_LABELS` ↔ `src/lib/concepts/concept-team-contract.ts › ROLE_STATIC` ↔ `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`
- ~ `src/lib/concepts/concept-team-contract.ts › TEAM_RUN_CAPS` ↔ `docs/concepts-team.md › "Run caps"`
- ~ `src/lib/concepts/concept-normalize.ts › trigramSimilarity` ↔ `src/lib/quiz/concept-questions.ts › trigramJaccard`
- ~ `src/lib/quiz/team-knowledge-io.ts › readerIO` ↔ `src/lib/quiz/team-knowledge-parse.ts › parseReaderReply` ↔ `src/lib/prompts/quiz-concept-read.prompt.ts › CONCEPT_READ` ↔ `src/lib/prompts/quiz-concept-build.prompt.ts › CONCEPT_BUILD` ↔ `src/lib/prompts/quiz-concept-build-output.prompt.ts › CONCEPT_BUILD_OUTPUT` ↔ `src/lib/prompts/quiz-concept-verify.prompt.ts › CONCEPT_VERIFY` ↔ `src/lib/prompts/quiz-concept-link.prompt.ts › CONCEPT_LINK` ↔ `src/lib/concepts/concept-anchor.ts › IMAGE_TEXT_MARK`
- ~ `src/lib/concepts/concept-facts.ts › KIND_FACETS` ↔ `src/lib/prompts/quiz-concept-build-study.prompt.ts › CONCEPT_BUILD_STUDY`
- ~ `src/lib/concepts/concept-item-checks.ts › checkDeepText` ↔ `src/lib/quiz/concept-questions.ts › rejectQuestion`
- ~ `src/lib/quiz/team-items-io.ts › quickIO` ↔ `src/lib/prompts/quiz-concept-quick-author.prompt.ts › CONCEPT_QUICK_AUTHOR` ↔ `src/lib/prompts/quiz-concept-item-check.prompt.ts › CONCEPT_ITEM_CHECK`
- ~ `src/lib/grading/team-grade-io.ts › deepIO` ↔ `src/lib/prompts/grade-concept-deep-grade.prompt.ts › CONCEPT_DEEP_GRADE` ↔ `src/lib/prompts/grade-concept-micro-grade.prompt.ts › CONCEPT_MICRO_GRADE`
- ~ `src/lib/quiz/team-depth-io.ts › depthIO` ↔ `src/lib/prompts/quiz-concept-depth-author.prompt.ts › CONCEPT_DEPTH_AUTHOR`
- ~ `src/lib/concepts/concept-dial-schedule.ts › recomputeUserWindows` ↔ `src/app/api/exams/route.ts › safeRecomputeDials`
- ~ `src/lib/quiz/team-tutor-io.ts › tutorIO` ↔ `src/lib/prompts/quiz-concept-tutor.prompt.ts › CONCEPT_TUTOR`
- ~ `src/lib/quiz/team-tutor-io.ts › followIO` ↔ `src/lib/prompts/quiz-concept-follow-author.prompt.ts › CONCEPT_FOLLOW_AUTHOR`
- ~ `src/lib/quiz/team-lead-io.ts › leadIO` ↔ `src/lib/prompts/quiz-concept-lead.prompt.ts › CONCEPT_LEAD`
- ~ `src/lib/quiz/team-transcribe-io.ts › parseTranscriberReply` ↔ `src/lib/prompts/quiz-concept-transcribe.prompt.ts › CONCEPT_TRANSCRIBE` ↔ `src/lib/concepts/concept-transcribe.ts › ILLEGIBLE_MARKS` ↔ `src/lib/concepts/concept-transcribe.ts › checkTranscripts`
- ~ `src/lib/quiz/team-procedure-io.ts › procedureIO` ↔ `src/lib/prompts/quiz-concept-procedure-author.prompt.ts › CONCEPT_PROCEDURE_AUTHOR`
- ~ `src/lib/quiz/team-graph-io.ts › reviserIO` ↔ `src/lib/quiz/team-graph-parse.ts › parseReviserReply` ↔ `src/lib/prompts/quiz-concept-revise.prompt.ts › CONCEPT_REVISE`

## Tests

`docs/concepts-team.md › "Suites"`.
