# src/lib/access — per-user grants (Freigaben), plans, admin allowlist

`src/lib/access/access.ts › accessFor` turns a user and their `AppConfig` row into one
`EffectiveAccess`; `› accessForUser` loads both. Grants are admin toggles on `/admin`.

## Invariants

- The resolver fails closed: a missing user or a failed lookup returns
  `src/lib/access/access.ts › FAIL_CLOSED`. A failed lookup is retried once and never
  cached (`› cachedAccessPick`: the last answer read serves, else FAIL_CLOSED for that call).
- Grant name ≠ file name: `dailyReading` → `src/lib/reading/daily-reading.ts`, `uniPortal` →
  `src/lib/uni/`, `concepts` → Konzept-Lernen (`docs/concepts.md`).
- A new grant column must be in the `select` of `› readAccess` (the read behind `accessForUser`) — a miss turns the grant
  off everywhere, without an error. The `select` of `src/app/page.tsx` matters only for a
  grant with a user-facing half (a prop the page passes to the dashboard); a miss there
  turns only the UI half off. Pipeline-only grants are not in it (`docs/recipes.md › R1`).
- The admin grant lists agree: `src/app/api/admin/models/route.ts › FLAGS` is derived from
  `USER_GRANTS`; `GrantFlag` and `UserRow` are type-checked against it (the row passes
  `g.flag` without a cast). A new grant also needs a section in
  `src/lib/access/admin-grants.ts › GRANT_SECTIONS` (`access` fails on a grant in none).
- „Konzept-Lernen“ is one switch: on also writes `conceptEngine` "team"
  (`src/lib/access/admin-grants.ts › grantFlagWrite`), off writes only the grant and leaves the
  account nothing to study (v1 left on 2026-11-29). The engine never joins `USER_GRANTS`.
- `selfModels` (flag `modelOverride`, "Eigene Modelle") decides who may pick models: the
  settings UI and the dispatcher both read it. It is also half of the Abo gate
  (`src/lib/llm/AGENTS.md`).
- v1's pipeline grants (`ledgerStep`, `coExaminers5`, `generators5`, `blueprint4`) and
  `pipelinePrompts` left with v1 on 2026-11-29; their `AppConfig` columns stay, unread.

## Mirrors

- ~ `src/app/admin/_components/AdminModelsPanel.tsx › GrantFlag` ↔ `src/app/api/admin/models/route.ts › FLAGS` ↔ `src/lib/access/plans.ts › USER_GRANTS` ↔ `src/lib/access/admin-grants.ts › GRANT_SECTIONS`

## Recipes

`docs/recipes.md › R1` add an admin grant end to end.

## Tests

`access`.
