-- Additive only: the Statistik filter (owner, 2026-10-25: reset the statistics or take a module out of them, without
-- breaking anything; src/lib/reviews/AGENTS.md). A view, never a delete: no ReviewLog row is touched.
-- statsFilter: JSON { "since": ISO | null, "hidden": [module names] }, NULL = count everything. `since` is the reset point
-- (the Statistik tab and the dashboard's pass-rate card count only reviews completed at or after it); `hidden` are module
-- names (ReviewLog.subjectMain) both leave out.

ALTER TABLE "AppConfig" ADD COLUMN "statsFilter" TEXT;
