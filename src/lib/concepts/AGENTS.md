# src/lib/concepts — Konzept-Lernen: concepts, cards, rules

Design, decisions, build status: `docs/concepts.md` (it wins over drafts).

## Invariants

- No prompt text, no model call (concept-* files in `src/lib/quiz/`, `src/lib/grading/`;
  ST-graph FE2). Call budget: root rule 7.
- Model output: marked blocks keyed by a field (never position), no raw-text fallback
  (`src/lib/concepts/concept-blocks.ts › splitMarkedBlocks`).
- Code owns handles, ranks after the cap (`src/lib/concepts/concept-ladder.ts ›
  applyRankCap`), a question's Stufe and kind.
- Two commit points (upload: `src/lib/concepts/concept-store.ts › createLectureWithConcepts`;
  batch: `src/lib/concepts/concept-commit.ts › commitGrades`); after the first, a run always
  ends `done`.
- Both dates on every write (root rules 4, 5): per-row CAS on `version`, ≤ 2 retries; the
  exam layer never writes `ladderDueDate`.
- Claims, deck and writer see only the latest rev per slot of the CURRENT cycle
  (`src/lib/concepts/concept-slots.ts › slotStates`).
- No route returns `expected` or an open question's text
  (`src/lib/concepts/concept-queries.ts › fetchConceptLibrary`).
- Cards: versioned JSON, `src/lib/concepts/concept-card.ts › parseCard` is loud.
- Changing WHAT, WHEN or HOW MUCH he studies (a rule that rests rows, a cap, a share, a dial or planner number): follow
  `docs/concepts-algorithm.md` first — one rest rule for every reader, the lever's row, its simulator variant, the
  comparison at his 10 uploads a week (suite `conceptsim` fails a change that skips it).

## Mirrors

- ~ `src/lib/concepts/concept-sprint.ts › planSprint` ↔ `src/lib/concepts/concept-plan-candidates.ts › planInputFor` ↔ `scripts/concept-semester-sim.ts › sprintDay`
- ~ `src/lib/concepts/concept-t1-only.ts › restsUnderT1Only` ↔ `src/lib/concepts/concept-past.ts › pastModulesOf` ↔ `src/lib/concepts/concept-profile.ts › practiceShares` ↔ `scripts/concept-semester-sim-variants.ts › LEVERS`
- ~ `src/lib/concepts/concept-schedule.ts › recomputeConceptSchedule` ↔ `src/app/api/exams/route.ts › safeRecomputeConcepts`
- ~ `src/lib/quiz/concept-inventory.ts › parseInventory` ↔ `src/lib/prompts/quiz-concept-inventory.prompt.ts › CONCEPT_INVENTORY`
- ~ `src/lib/quiz/concept-questions.ts › parseQuestions` ↔ `src/lib/quiz/concept-prompt.ts › composeWriterPrompt` ↔ `src/lib/prompts/quiz-concept-questions.prompt.ts › CONCEPT_QUESTIONS` ↔ `src/lib/prompts/quiz-concept-level-1.prompt.ts › CONCEPT_LEVEL_1`
- ~ `src/lib/grading/concept-grader.ts › parseGraderReply` ↔ `src/lib/prompts/grade-concept-grade.prompt.ts › CONCEPT_GRADE` ↔ `src/lib/prompts/grade-prompts.ts › CONCEPT_GRADE_PRIMARY_ONLY`
- ~ `src/lib/grading/feedback-parse.ts › goodAnswerBullets` ↔ `src/lib/prompts/grade-concept-grade.prompt.ts › "Was eine gute Antwort zeigen müsste"`
- ~ `src/lib/quiz/concept-upload.ts › draftInventory` ↔ `src/lib/quiz/concept-upload.ts › runConceptUpload` ↔ `scripts/concept-preview.ts › main` ↔ `scripts/concept-report.ts › renderGradeReport`
- ~ `src/lib/concepts/concept-contract.ts › CONCEPT_UPLOAD_STEPS` ↔ `src/app/api/concepts/upload/route.ts › POST` ↔ `src/components/upload/UploadTab.tsx › UploadTab` ↔ `src/hooks/useUploadPipeline.ts › useUploadPipeline`
- ~ `src/lib/concepts/concept-contract.ts › CONCEPT_CALL_BUDGET` ↔ `src/lib/explainer/concept-flow-map.ts › CONCEPT_FLOW_NODES` ↔ `src/lib/explainer/concept-flow-prompts.ts › conceptFlowPromptText`
- ~ `src/lib/concepts/concept-contract.ts › CONCEPT_GRADE_STEPS` ↔ `src/lib/grading/concept-batch.ts › runConceptBatch` ↔ `src/app/api/concepts/grade/route.ts › POST` ↔ `src/hooks/useConceptGrading.ts › useConceptGrading`
- ~ `src/lib/concepts/concept-contract.ts › CONCEPT_METER_LABELS` ↔ `src/lib/quiz/concept-upload.ts › CONCEPT_METER` ↔ `src/lib/grading/concept-grader.ts › GRADER_METER`
- ~ `src/hooks/useConceptDesk.ts › useConceptDesk` ↔ `src/hooks/useConceptLibrary.ts › useConceptLibrary` ↔ `src/components/concepts/ConceptLibrary.tsx › ConceptLibrary`
- ~ `src/lib/concepts/widget-feed.ts › emptyLine` ↔ `src/components/concepts/ConceptDesk.tsx › dayLine` ↔ `src/lib/concepts/widget-feed.ts › rowOf` ↔ `src/components/concepts/ConceptDayRunden.tsx › rundenByModule`

## Tests

`conceptparse`, `concepts`, `conceptgrade`, `conceptflow`, `conceptstore`, `conceptbatch`, `conceptsprint`.
