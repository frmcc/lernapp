# tests — offline suites and guards

Run from the repo root. Every suite is LLM-free, reads no dotenv and runs with the Turso
env stripped; test content follows root rule 12.

## Invariants

- `npm test` is the deploy preflight (behaviour suites + HARD guards); a passed run of every suite on a
  clean commit is remembered for a day, so `deploy-gcp.sh` skips it then (`node tests/run.mjs --tested`);
  `deploy-vps.sh` alone never reads that stamp (`docs/flat-rate-server.md › "Commands"`).
- Done (root note): while you work, `node tests/run.mjs --strict <the aliases --affected printed>`; once before the
  work goes to main, every suite — `npm run test:strict -- --base main`. `--strict` fails on WARNs whose path or →
  detail name a changed file, others print as `INHERITED`; after a commit nothing is changed against HEAD any more,
  hence the base.
  `node tests/run.mjs --strict=all` fails on every WARN.
- The runner's options (`<alias…>`, `--affected <path>`, `--list`, `--base <rev>`) and what `FLAKY`,
  `SKIP` and `INHERITED` mean: the header of `tests/run.mjs`.
- Text pins come from `tests/suites.json` (`textPins`). Prefer importing a symbol over
  regex-reading a file.
- `npm run lint:new` prints findings missing from `tests/guards/lint-baseline.json`.

## Which JSON to edit for which failure

| failure | edit | never |
|---|---|---|
| ST-domains | `tests/guards/domains.json` + `docs/INDEX.md` + `docs/glossary.md` | a synonym folder |
| ST-client | check its imports, add it to `tests/guards/client-safe.json` | a server module |
| ST-contracts | restore the path | shrink `tests/guards/contracts.json` |
| ST-manifest | the file's `// @suite <alias>` line, then `npm run fix:generated` | rename an alias |
| SZ-cap / SZ-allow | split the file, or one command: `npm run size:ratchet -- --add --why "…"` (over the cap), `-- --raise <path>` (outgrew its entry) | trim, skip a fix or scatter code to stay under; hand-set `maxBytes` |
| DC-budget | move the oldest or most derivable block one level down, whole: note → its doc → `docs/archive/` (Mirrors rows are not counted) | reword to fit, leave the new fact out |
| MP (map stale) | `npm run map` | hand-edit `docs/map/` |
| DC-anchors / DC-mirrors | move the anchor to the symbol's new home | delete a Mirrors row |
| DC-mirror-drift | change every side of the row (or make it `~` with a why) | edit one side |
| ST-hooks | pass the value down as a prop | call the hook twice |
| ST-keys | the Escape cascade; a new listener → `tests/guards/key-listeners.json` | a modal Escape listener |
| `lint:new` finding | fix it; a verbatim-move finding → `npx tsx scripts/lint-new.ts --write-baseline`, reason in the commit | edit deps, `eslint-disable` |
| INHERITED | nothing — not yours | widen your diff |

## Recipes

`docs/recipes.md › R13` add a test file or a suite.
