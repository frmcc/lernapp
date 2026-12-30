-- NotebookLM as a user-flippable preference (mirrors chemMode).
-- Nullable on purpose: NULL means "follow the existing grants", so every
-- existing row keeps its current behaviour without a backfill.
ALTER TABLE "AppConfig" ADD COLUMN "notebookLmMode" BOOLEAN;
