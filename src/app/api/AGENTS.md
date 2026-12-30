# src/app/api — HTTP handlers, URLs frozen

One `route.ts` per URL. The route table (URL · methods · auth · file) is generated in
`docs/map/app.md`.

## Invariants

- **URLs never change** — callers outside this repo hold them: the server's cron
  (`scripts/vps-cron.sh`: `uni/worker`, `concepts/team/drain`, which the drainer's
  own re-kick calls too), Stripe
  (`webhook/stripe`), old iPhone Shortcuts (`quiz`, `quiz/submit`, `grade/shortcut`: 410 Gone since v1
  left on 2026-11-29), the
  owner's TV sticks (`tv/status`), his phone's „Heute“ widget (`widget/today`, and it opens `/?runde=`
  and `/#widget=`: `src/lib/concepts/widget-link.ts`),
  the Obsidian sync on his Mac (`concepts/obsidian`: `scripts/sync-obsidian.ts`),
  shared `/quiz/[id]` and
  `/tutor/[id]` links (both land on the dashboard since v1 left), NextAuth
  (`auth/[...nextauth]`). `public/sw.js` never caches `/api/`.
- `concepts/team/gate` belongs to a second service this copy does not run
  (`src/lib/platform/service-role.ts`): it answers 404 here.
- Auth kinds — copy the one you need from the example route:
  - session → 401: `src/app/api/stats/route.ts`
  - session + grant → 403: `src/app/api/concepts/obsidian/route.ts`
  - owner (`ADMIN_EMAILS`): `admin/*` answers 403, `debug/llm-calls` answers 401 — keep both as they are
  - session or Bearer `apiToken`: `src/app/api/settings/route.ts`
  - read-only key of its own scope (`readTokenFor`), else session, + grant: `src/app/api/concepts/obsidian/route.ts`
  - widget token, stored as its SHA-256 (`widgetUserOf`): `src/app/api/widget/today/route.ts`
  - Bearer secret compared with `timingSafeEqual` (an unset env var closes the route):
    `src/app/api/uni/worker/route.ts`
  - Stripe signature: `src/app/api/webhook/stripe/route.ts`
  - Uni-Portal: `src/lib/uni/uni-gate.ts › uniGate`
  - credit gate → 402: `src/lib/billing/metering.ts › assertCredits`,
    `src/lib/billing/module-credits.ts › assertCanAffordModule`
- Some routes call SDKs directly (checkout, webhook/stripe) instead of going
  through `src/lib/llm/`.
- `maxDuration` has no effect under the standalone server (the rented server and
  Cloud Run alike); the real limits are
  the timeout chain in `docs/infrastructure.md`.
- The check that an AI is set up (`src/lib/llm/ai-setup.ts › aiMissing`) answers a different status per route
  (400 or 500) — preserve each one.

## Recipes

`docs/recipes.md › R8` add an API route · `docs/recipes.md › R12` run lifecycle
(stop, heartbeat, credits, timeouts).

## Tests

`structure` pins every URL against `tests/guards/contracts.json`.
