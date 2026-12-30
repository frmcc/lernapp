# Konzept-Lernen — the team's models per role (engine `team`)

Which model and thinking level a team task runs on, and where the owner sets both. Split from
`docs/concepts-team.md` along the size cap (2026-11-19), whole: nothing reworded. The role table, the run caps and the
Abo lanes stay in `docs/concepts-team.md`; the provider side — catalogue picks, thinking levels, the one place in
Settings — is `docs/llm-providers.md`. Pinned by `node tests/run.mjs teamdrain` (`tests/test-team-models.ts`).

## Modelle je Rolle

Every role resolves its model through an EXISTING step key of
`src/lib/llm/step-models.ts › PIPELINE_STEPS` unless it has its own pick; the role table is
`src/lib/concepts/concept-team-contract.ts › ROLE_STATIC`.

**A role's own pick [owner, 2026-11-06]:** Settings › „KI“ › „Je Aufgabe ein eigenes Modell“
sets a role to Flash, Argon or a catalogue pick, on the paid API to Flash, Flash-Lite or Pro (`src/lib/team/team-role-picks.ts`: key `team:<role>`, rules in its header); it beats everything below at either tier (`src/lib/team/team-models.ts › teamModelFor`).

**Every role on the team's flash (owner override 2, 2026-10-01):** `src/lib/team/team-models.ts ›
TEAM_ALL_FLASH` (`true`) runs every role on the team's flash through „Themen-Scan“
(`› teamModelFor`; a pro pick there runs its flash), never below `› TEAM_ABO_FLASH_FLOOR`
(3.8, the opt-in `flashFloor` of `src/lib/llm/gemini-retry.ts › generateContentWithRetry`: no
demotion, no ladder to the pinned 3.6, a failed call back to the queue's backoff; the ladder
engine never passes it; it binds Argon). `ROLE_STATIC`'s tiers stay the role structure (risk classes, batching), so
`false` is the one edit back. A rule that says „pro“ means the team's verify model: a
picture-read fact is verified with its page image, risk facts go to the verifier; `verifiedBy`
"pro" is the stored label, the task's `servedModel` the model that served.

**Per-role exception [P9g]:** `src/lib/team/team-models.ts › TEAM_PRO_ROLES`, beside
`TEAM_ALL_FLASH`, empty by default. A role listed there resolves as before override 2 (its task's
or `ROLE_STATIC`'s tier through its family's picker; on an Abo default with no pick its pro tier
runs `gemini-cli-pro-latest`, which the floor never binds), every other role stays on the flash
≥ 3.8. Run 5's recommendation „builders back to pro“ is the one-line edit `TEAM_PRO_ROLES = ["builder"]`
(every builder family, gap and repair builds).
**The owner chose „stay on Flash“ (2026-10-02): the list stays empty.** teamdrain pins
both states (`tests/test-team-models.ts`).

**How the owner picks:** Settings › „KI“ (`docs/llm-providers.md › "One place"`; resolved per
account as in `src/lib/llm/model-resolution.ts › resolveStepModels`): „Modell“ is the „Themen-Scan“ key,
„Je Aufgabe“ a role's own pick and level. The pickers below have no control any more; a stored key still counts. Under TEAM_ALL_FLASH only those two move the team; the default model
decides the provider of „Standard“, nothing else. Switched off, with no pick and an Abo default,
pro roles run `gemini-cli-pro-latest` and flash roles `gemini-cli-flash-latest`, and:

| picker | team roles it moves |
|---|---|
| „Blueprint“ | reading and building: reader, transcriber, every builder family, verifier, linker, reviser |
| „Nächstes Quiz“ | authoring: depth, closed, relearn, holdout, procedure, integration, pro item check |
| „Co-Prüfer (alle)“ | graders: deep, audit, appeal |
| „Themen-Scan“ | EVERY flash-tier task: goal reader, Kontrollfragen-Zuordnung (attach reader), item check, quick author, micro grader |

**Decision (c), off with it:** the verifier and the construct builder on pro — in the
Hämatologie run a flash construct builder wrote 16.1k output tokens per kept fact against pro's
1.7k, a flash verify call took 82 s against 29 s; `src/lib/concepts/concept-team-contract.ts ›
KNOWLEDGE_PRO_TIERS` (`› knowledgeTier`) moves both.

**Warning:** each picker also moves the ladder's upload, writer and grader (v1's steps and its
comparison mode left on 2026-11-29). A paid API pick bills. A task-level tier override (verifier high-risk or
recheck, escalations) follows its family's key unless the role is flash-only.

**The Abo flash is one constant:** `src/lib/team/team-models.ts › TEAM_ABO_FLASH_MODEL`
(`"latest"`; a newer flash is welcome). A concrete `gemini-cli-…` id there moves every flash
task that would run the Abo's floating flash; another pick still wins, the ladder never reads it, and
every Abo call runs at `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_EFFORT` (a `-medium` id
pins the version, not the thinking). Measure a candidate with
`scripts/concept-team-preview.ts --flash <id>` (`servedModel`, `outputTokens` per task).
