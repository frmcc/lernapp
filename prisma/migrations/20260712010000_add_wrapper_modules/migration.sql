-- Per-module wrapper on/off: JSON map { "<module name>": true }. Replaces the
-- old global 3-way wrapperMode (kept for migration safety). VIP-gated: non-VIP
-- users never route through the proxy no matter what is ticked. The native File
-- API upload still runs on any native/fallback call, so fallback works
-- regardless of these toggles.
ALTER TABLE "AppConfig" ADD COLUMN "wrapperModules" TEXT NOT NULL DEFAULT '{}';
