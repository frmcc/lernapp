-- AI Studio wrapper (VIP-only; gated by WRAPPER_ALLOWED_EMAILS). Two per-user
-- settings mirroring the personal app: how a VIP's Gemini calls are routed
-- (proxy-first vs official) and how file bytes travel through the proxy.
-- Additive with defaults, so existing rows are unaffected and non-VIP users
-- never consult these columns.
ALTER TABLE "AppConfig" ADD COLUMN "wrapperMode" TEXT NOT NULL DEFAULT 'all';
ALTER TABLE "AppConfig" ADD COLUMN "fileTransport" TEXT NOT NULL DEFAULT 'inline';
