-- Per-step model overrides (VIP-only).
ALTER TABLE "AppConfig" ADD COLUMN "stepModels" TEXT NOT NULL DEFAULT '{}';
