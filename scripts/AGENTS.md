# scripts — owner and dev tooling, flat

## Invariants

- First comment line: `<ops|dev|prov|relay|tooling> · purpose`; the list is generated in
  `docs/map/tooling.md`.
- `ops` scripts reach the real server or database through `.env`: run by the owner, or by an agent
  on their explicit word (`SETUP.md` is that word for its own commands).
  `scripts/personal-local.sh` runs on prod data (root rule 3).
- `prov` scripts are one-time and never part of a deploy: `scripts/new-env.mjs` writes `.env`
  and never prints a value (`SETUP.md`).
- `relay` files are inert (`docs/llm-providers.md` §3).
- `scripts/index-library.ts` is named in admin UI copy, and `.claude/launch.json` pins
  script paths: never rename a script.
- `scripts/sync-obsidian.ts` runs on the owner's Mac from a LaunchAgent that pins its path, with an
  API token over HTTPS — no `.env` (`docs/concepts-obsidian.md`).
- A file over the size cap is split with the proof tools (`npm run locate-range`,
  `cut-range`, `verify-move`, `compare-exports`), never retyped.

## Mirrors

- = `scripts/concept-preview-login.ts › ABO_WIDTH_MAX` ↔ `src/lib/llm/gemini-cli-runtime.ts › SESSIONS_PER_LOGIN_MAX`
- ~ `src/lib/llm/gemini-cli-runtime.ts › sessionsPerLogin` ↔ `scripts/concept-preview-login.ts › "GEMINI_CLI_SESSIONS_PER_LOGIN"` ↔ `docs/llm-providers.md › "GEMINI_CLI_SESSIONS_PER_LOGIN"`
- ~ `src/lib/notebooklm/nlm-relogin.ts › NLM_LIBRARY_LATEST` ↔ `scripts/patch-nlm-wrapper.sh › NLM_PY_VERSION`

## Recipes

`docs/recipes.md › R17` split a file that crossed the size cap.
