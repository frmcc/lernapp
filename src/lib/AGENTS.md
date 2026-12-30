# src/lib — all non-React code, one domain folder level

Domains: `docs/INDEX.md › "Domains"`. `src/lib/db.ts` and `src/lib/auth.ts` stay at the root.

## Invariants

- No React here. Root rules 5, 8 and 9 apply.
- Module-load side effects: `src/lib/db.ts` builds the client (on Turso with its loop
  heartbeat, `src/lib/db.ts › turnFirstFetch`), `src/lib/platform/push.ts`
  sets VAPID, `src/lib/llm/gemini-cli-models.ts` asserts its model table and throws,
  `src/lib/reviews/calendar-token.ts` snapshots secrets.
- A module-level `let` lives in the file of its writer.
- The lib domain import graph is acyclic (`structure` ST-graph). Fix a violation by moving
  code into the domain the others import, never by editing the rule.
- Big files: grep `^// §`.

## Mirrors

- ~ `src/lib/jobs/ndjson-stream.ts › NdjsonEvent` ↔ `src/lib/quiz/concept-upload.ts › runConceptUpload`
- = `src/lib/billing/credit-packs.ts › CREDITS_PER_MODULE` ↔ `src/lib/billing/module-credits.ts › CREDITS_PER_MODULE`
- ~ `src/lib/concepts/concept-settle.ts › settleTiers` ↔ `src/lib/concepts/concept-build-reduce.ts › reduceBuild` ↔ `src/lib/prompts/quiz-concept-build.prompt.ts › CONCEPT_BUILD` ↔ `scripts/concept-semester-sim-sets.ts › uploadRowsOf`
- ~ `src/lib/concepts/concept-facts.ts › isRowMember` ↔ `src/lib/concepts/concept-item-terms.ts › memberNamesOf` ↔ `src/lib/quiz/team-items-reads.ts › askableMembers` ↔ `src/lib/concepts/concept-fact-rows.ts › setRowPlan` ↔ `src/lib/concepts/concept-fact-rows.ts › memberRowsOf`
- ~ `src/lib/team/team-code-roles.ts › isCoreFact` ↔ `src/lib/concepts/concept-fact-rows.ts › hasCoreToAsk` ↔ `src/lib/quiz/team-items-reads.ts › soleCoreOf`
- ~ `src/lib/concepts/concept-memory.ts › setHitsNeeded` ↔ `src/lib/concepts/concept-keyed-grade.ts › gradeSet` ↔ `scripts/concept-semester-sim.ts › drawSet`
