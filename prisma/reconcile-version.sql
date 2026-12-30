-- srs-saas: bring an EXISTING database up to schema.prisma after the
-- grading-correctness port (optimistic-lock column).
--
-- ⚠️ This is the SAAS database (quiz1Url…, User/TokenUsageLog tables).
-- Do NOT run srs-app's reconcile script here — its column set differs
-- (quiz1DocId…, AppConfig) and would add wrong columns.
--
-- SQLite has no ADD COLUMN IF NOT EXISTS: if the column already exists this
-- statement fails with "duplicate column name" — that error is harmless and
-- means the DB is already reconciled.
--
-- Run BEFORE deploying the ported code; without this column every grading
-- throws ConcurrentGradingError.

ALTER TABLE "SRSItem" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
