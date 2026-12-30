# src/app — routes only

Pages, layouts, `route.ts` handlers and route-private `_components/`. Views live in
`src/components/<domain>/`, logic in `src/lib/<domain>/` (root layout table).

## Invariants

- Next 16 special files (`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`,
  `not-found.tsx`, `route.ts`): read `node_modules/next/dist/docs/` before changing one.
- A `_components/` folder is private: only its own segment imports it.
- Never put a `route.ts` beside a `page.tsx`. API handlers go under `src/app/api/`
  (`src/app/api/AGENTS.md`).
- `src/app/layout.tsx` and `src/app/not-found.tsx` stay at the root.
- `src/app/loading.tsx` wraps every segment, the dashboard included. That is known —
  do not "fix" it.
- `src/app/layout.tsx` writes its `<head>` meta by hand (the iOS `theme-color` must come
  before the appearance script that rewrites it). Keep it one meta, in that order.
- `test:reading` regex-reads the text of `src/app/page.tsx` and
  `src/app/api/library/daily/route.ts` (`tests/suites.json` textPins): an edit there can
  turn it red without any behaviour change.
- A grant with a user-facing half must be in the `select` of `src/app/page.tsx` (the
  prop it passes to the dashboard) as well as in `src/lib/access/access.ts › readAccess`
  — a miss fails closed silently (`src/lib/access/AGENTS.md`).
- The dev server can serve a stale CSS chunk after a `globals.css` edit: stop it,
  `rm -rf .next/dev`, restart, and check the served chunk before you trust a screenshot.

## Mirrors

- ~ `src/app/page.tsx › "uniPortalOverride: true"` ↔ `src/lib/access/access.ts › readAccess`
- ~ `src/hooks/useAppShell.ts › SIDEBAR_KEY` ↔ `src/app/layout.tsx › "srsSidebar"`
- ~ `src/lib/llm/gemini-cli-quota-text.ts › QUOTA_RESET_SLACK_MS` ↔ `src/app/admin/_components/AdminCliLoginsPanel.tsx › "bis dahin + 2 Minuten"` ↔ `docs/llm-providers.md › "+ 2 min (≤ 7 d)"`
- ~ `src/lib/llm/gemini-cli-quota-text.ts › QUOTA_REPROBE_MS` ↔ `src/app/admin/_components/AdminCliLoginsPanel.tsx › "ohne Zeitangabe 30 Minuten"` ↔ `docs/llm-providers.md › "naming none 30 min"`
- ~ `src/lib/llm/gemini-cli-logins.ts › LOGIN_BENCH_MAX_MS` ↔ `docs/llm-providers.md › "(≤ 7 d)"`

## Tests

`reading` (text pins), `structure` (route and contract guards). Route table:
`docs/map/app.md`.
