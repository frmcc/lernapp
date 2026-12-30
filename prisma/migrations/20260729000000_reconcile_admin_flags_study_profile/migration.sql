-- Reconcile schema drift: these four columns exist in schema.prisma (and prod,
-- via the one-off scripts/migrate-study-profile.mjs and migrate-admin-flags.mjs)
-- but were never captured in a migration — a fresh DB built from prisma/migrations
-- was missing them, and every AppConfig/TokenUsageLog query then failed at runtime.
-- Idempotent under migrate-turso.mjs ("duplicate column name" is tolerated), so
-- re-applying against the already-patched prod DB is a no-op.
ALTER TABLE "AppConfig" ADD COLUMN "studyProfile" TEXT NOT NULL DEFAULT 'universal';
ALTER TABLE "AppConfig" ADD COLUMN "wrapperOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppConfig" ADD COLUMN "notebookLmOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TokenUsageLog" ADD COLUMN "backend" TEXT;
