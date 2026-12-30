# src/hooks — React state hooks, flat

One hook per file (`useName.ts`), flat — no domain folders. The hook-to-domain table comes
from each file's header and is generated in `docs/map/components-hooks.md`.

Where a NEW hook is called decides how long its state lives. A tab's view unmounts when the
tab changes, so state that must outlive a tab switch, or that several tabs read, is called in
the orchestrator; a feature's own state is called by its top view
(`src/components/concepts/ConceptGraph.tsx`, `src/components/uni/UniPortalPanel.tsx`,
`src/components/reviews/StatsPanel.tsx`) or composed inside its feature hook
(`src/hooks/useConceptDesk.ts`). Most features add little or nothing to the orchestrator;
state that already lives there stays there (X5).

## Invariants

1. **Call order in `src/components/shell/DashboardClient.tsx` is effect order — never
   reorder hook calls.** A value a later hook provides reaches an earlier hook through a
   `latestXRef` assigned right after the provider hook, never by moving the call. A new
   hook's call there goes where its providers already exist (the orchestrator's `§2`/`§4`
   banners). The `§3` bootstrap effect stays inline: it calls the setters of six hooks
   in one promise callback (one batched render).
2. Each hook has exactly one calling file: a second call is a second copy of its state and
   effects. Need its values elsewhere? Pass them down as props. A helper hook with no state
   of its own may have many callers — list it in `tests/guards/domains.json › sharedHooks`
   rather than pasting it (`useIsoLayoutEffect` stands in eight hook files today).
3. Contract: one params object keyed by the provider's identifier names (shorthand), a
   plain object back, the caller destructures the same names;
   `export type UseXResult = ReturnType<typeof useX>`.
4. Header line: `// <domain> · <purpose>` (domains: `docs/INDEX.md › "Domains"`).
5. "Is the user watching?" checks read live refs (`activeTabRef`, …) passed as ref
   objects, never a captured value.
6. Sketches are never persisted.
7. Call `refreshBalance` after every metered run.
8. (v1's sequential reveal; left with v1 on 2026-11-29 — the number stays, code cites 9 and 10.)
9. `useIsoLayoutEffect` keeps the hydration pass (design-audit PP-1) — do not swap it for
   `useEffect`.
10. Expected lint findings from a verbatim extraction (`react-hooks/exhaustive-deps` on a
    setter or ref, `set-state-in-effect`, `immutability` on ref params) are recorded in
    `tests/guards/lint-baseline.json`. Never "fix" one without a behaviour review;
    `npm run lint:new` shows only new findings.

## Recipes

`docs/recipes.md › R7` user setting (state, setter and handler in the owning hook) ·
`docs/recipes.md › R16` overlay (its open state in the owning hook, never in the view) ·
`docs/recipes.md › R15` tab or nav item.

## Tests

`structure` (one calling file per hook), `docs`. The wake-lock shim in
`src/lib/ui/browser-media.ts` (the Hörsaal's) has no suite — check it in the browser.
