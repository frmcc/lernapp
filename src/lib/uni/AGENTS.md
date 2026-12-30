# src/lib/uni — Uni-Portal: the TraiNex mirror (server side)

Grant `uniPortal` (default off, no user-facing half). Tabs Stundenplan, Materialien,
Mitteilungen, Aktuelles; their UI lives in `src/components/uni/`
(`src/components/AGENTS.md`). No LLM calls anywhere here.

## Invariants

- **THE REGION TRAP.** Cloudflare in front of TraiNex blocks by datacentre: in the original's
  probes only Google's `europe-west3` (Frankfurt) passed; its rented server was refused.
  `VPS_PROBE=1 ./deploy-vps.sh` asks from this one (`docs/flat-rate-server.md`).
- There is no second service (the original's Frankfurt worker was removed): this server scrapes itself, and
  its cron calls `src/app/api/uni/worker/route.ts` every hour.
- A blocked sync writes `syncRequestedAt` and answers 202; `npm run uni:agent` on a computer at home serves it. The
  panel waits 3 min for `lastSyncAt` to move, then blames the Mac agent. A blocked credential save or
  download fails with 502.
- Credentials are AES-sealed at rest (`src/lib/platform/uni-crypto.ts`, key from
  `NEXTAUTH_SECRET` unless `UNI_PORTAL_SECRET` is set) and write-only in the API.
- The scraper (`src/lib/uni/trainex.ts`) harvests the session-token triple from pages and
  never constructs it; downloads re-resolve the volatile `did_sec` live.
- TraiNex sends no event UIDs, so the sync's reconcile-delete is load-bearing
  (`src/lib/uni/uni-sync.ts`).
- „Gelesen“ (`UniMaterial.readAt`) is app-side only: set by opening a file (`/api/uni/file`)
  or a uni deck, and by `POST /api/uni/read` (`src/lib/uni/uni-material-read.ts`). The sync
  never writes it; TraiNex never learns it. Unread: `src/lib/uni/uni-material-kinds.ts › isUnread`.
- The archive (`src/lib/uni/trainex.ts › parseArchive`, pinned on the raw page of 2026-08-28): a file's `folderName`
  is the Thema header its container's id names (`<a name="t<id>">`), else the nearest header above; its `subfolder`
  the label of the container's own row („Allgemein“ is the portal's default section, never a folder). No fallback
  word: an unnamed folder is `src/lib/uni/uni-material-kinds.ts › UNFILED_FOLDER`. `folderName` keys notebooks and
  decks: a parser change re-files the rows on the next sync.
- Stundenplan module colours: `src/lib/uni/uni-schedule.ts › assignSlots` hands out
  `PALETTE_SIZE` slots, and each slot is a `--mod-N` custom property that §12 of
  `src/app/globals.css` defines for both themes. Change the count and the CSS together:
  `test:unischedule` checks that each theme block defines exactly `--mod-1`…`--mod-PALETTE_SIZE`.

## Mirrors

- ~ `src/lib/uni/uni-schedule.ts › PALETTE_SIZE` ↔ `src/app/globals.css › "--mod-8"`

## Recipes

`docs/recipes.md › R9` Uni-Portal change.

## Tests

`uni`, `unischedule`.

## Deep dive

`docs/infrastructure.md` (the Frankfurt uni worker, Cloud Scheduler).
