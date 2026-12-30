-- Feedback history: keep every review's Remediation Brief instead of only the
-- latest one on the SRSItem. itemId is a soft reference (no FK) so logs survive
-- module deletion. (Ported from the personal app, tenant-scoped indexes added.)
ALTER TABLE "ReviewLog" ADD COLUMN "feedback" TEXT;
ALTER TABLE "ReviewLog" ADD COLUMN "itemId" TEXT;

CREATE INDEX IF NOT EXISTS "ReviewLog_itemId_idx" ON "ReviewLog"("itemId");
CREATE INDEX IF NOT EXISTS "ReviewLog_userId_completedAt_idx" ON "ReviewLog"("userId", "completedAt");
