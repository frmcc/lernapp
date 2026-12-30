-- Brings the migration history in line with schema.prisma.
--
-- Several columns were declared in schema.prisma and are read/written by the
-- generated Prisma client, but NO earlier migration ever created them — they
-- were applied out-of-band via `scripts/reconcile-existing-db.mjs` /
-- `prisma/reconcile-existing-db.sql`. Without this migration a clean
-- `prisma migrate deploy` (or any fresh migrate-based environment) produces a
-- DB missing these columns, and the queries below throw "no such column":
--
--   * SRSItem.version               — monotonic optimistic-lock counter, selected
--                                     on every grade (grading-pipeline.ts).
--   * SRSItem.comprehension* (×5)   — the comprehension-check feature
--                                     (comprehension-quiz.ts, grading-pipeline.ts).
--   * AppConfig.aiModel             — the user-selectable AI model setting; read
--                                     on every grade (grading-pipeline.ts reads
--                                     `appConfig?.aiModel`).
--
-- The types/defaults below match schema.prisma exactly (all additive; the NOT
-- NULL columns carry defaults, the comprehension columns are nullable), so
-- applying this to a fresh DB is safe.
--
-- ⚠️ Existing databases (the production Turso DB and any local dev.db already
-- reconciled) ALREADY have these columns. SQLite has no `ADD COLUMN IF NOT
-- EXISTS`, so running this migration against them would fail with "duplicate
-- column name". On those databases mark this migration as already-applied
-- instead of running it:
--     prisma migrate resolve --applied 20260709130000_reconcile_schema_drift
-- Fresh databases apply it normally. The existing `reconcile-existing-db.mjs`
-- deploy step remains idempotent and continues to work unchanged.

ALTER TABLE "SRSItem" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionScore" REAL;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionPassed" BOOLEAN;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionAt" DATETIME;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionFeedback" TEXT;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionQuizText" TEXT;

ALTER TABLE "AppConfig" ADD COLUMN "aiModel" TEXT NOT NULL DEFAULT 'gemini-3.5-flash';
