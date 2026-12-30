# src/lib/access — grants, plans, the owner's allowlist

`src/lib/access/access.ts › accessFor` turns a user and their `AppConfig` row into one
`EffectiveAccess`; `› accessForUser` loads both. Grants are columns: the
owner's account (`ADMIN_EMAILS`) gets its own at the first visit (`src/lib/access/owner-setup.ts › setUpOwner`).

## Invariants

- The resolver fails closed: a missing user or a failed lookup returns
  `src/lib/access/access.ts › FAIL_CLOSED`. A failed lookup is retried once and never
  cached (`› cachedAccessPick`: the last answer read serves, else FAIL_CLOSED for that call).
- Grant name ≠ file name: `uniPortal` →
  `src/lib/uni/`, `concepts` → Konzept-Lernen (`docs/concepts.md`).
- A new grant column must be in the `select` of `› readAccess` (the read behind `accessForUser`) — a miss turns the grant
  off everywhere, without an error. The `select` of `src/app/page.tsx` matters only for a
  grant with a user-facing half (a prop the page passes to the dashboard); a miss there
  turns only the UI half off. Pipeline-only grants are not in it (`docs/recipes.md › R1`).
- The grants are written, not assumed by the resolver: the clock finds accounts by the columns
  (`src/lib/team/team-kick.ts › teamUsers`).
- `selfModels` (flag `modelOverride`, "Eigene Modelle") decides who may pick models: the
  settings UI and the dispatcher both read it. It is also half of the Abo gate
  (`src/lib/llm/AGENTS.md`).
- v1's pipeline grants (`ledgerStep`, `coExaminers5`, `generators5`, `blueprint4`) and
  `pipelinePrompts` left with v1 on 2026-11-29; their `AppConfig` columns stay, unread.

## Recipes

`docs/recipes.md › R1` add a grant end to end.

## Tests

`access`.
