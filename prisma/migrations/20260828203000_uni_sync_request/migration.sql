-- Uni-Portal: cross-machine sync requests. Cloud Run cannot reach TraiNex
-- (Cloudflare challenges datacenter IPs), so the deployed app records the wish
-- and the Mac-side agent (scripts/uni-sync-agent.ts) fulfils it — the database
-- is the queue, same pattern as BackgroundJob.cancelRequested. A request is
-- pending while syncRequestedAt > lastSyncAt.
ALTER TABLE "UniPortalAccount" ADD COLUMN "syncRequestedAt" DATETIME;
