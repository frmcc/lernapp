# src/lib/prompts — the server's prompt text

One file per key: `quiz-<key>.prompt.ts` / `grade-<key>.prompt.ts`, each exporting
exactly one `{ de, en }` const. `quiz-prompts.ts` and `grade-prompts.ts` assemble them
into the exports Konzept-Lernen imports; `chem-prompts.ts`, `math-prompts.ts`,
`psych-prompts.ts` are the graders' addenda. Nothing here may ever be reachable from client
code. v1's prompts (quiz_tag_*, blueprint, examiners, tutor, podcast, ledger) left on
2026-11-29: legacy/v1/README.md, outside build and deploy.

## Change a prompt

Edit BOTH halves of its pair file, then `npm run test:snapshot -- --update` and
`npm run test:parity`, `npm run test:prompts`. **Adding** one is a new pair file plus its
assembler key — an unassembled pair file fails `test:parity`.

A prompt's length is a product decision: never cut or split one to fit a file size. Over the size cap
it is allowlisted (`npm run size:ratchet -- --add --why "…"`).

## Traps

- Composition per role: base [+ notation addendum] [+ student context] + language
  instruction; the team composes in `src/lib/quiz/team-prompts.ts › composeTeamSystem`.
- The graders keep v1's per-task labels (`src/lib/grading/AGENTS.md`).
- Language quirks, do not "fix": the resolvers default to German, and `"englisch"` passes the
  allow-lists but selects German.

## Prompt text outside this folder

A census, not a licence: three copies of the language instruction, the English-only
`src/lib/reading/daily-reading.ts › SHORTLIST_SYSTEM`, `› JUDGE_SYSTEM` and
`src/lib/reading/library.ts › CATALOGUE_SYSTEM_INSTRUCTION`, and the Abo framing
`src/lib/llm/gemini-cli-agent.ts › NO_SHELL_NOTE` (with the system-instruction wrapper
and the read-completely demand in `› geminiCliSpawn`).

## Recipes

`docs/recipes.md › R3` add a new prompt key.
