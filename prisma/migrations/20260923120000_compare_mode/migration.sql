-- Comparison mode (Vergleichsmodus): an owner-only dev option that repeats every
-- generation and grading once per selected model (src/lib/llm/compare-lanes.ts).
--
-- Additive only. With compareMode false (the default for every account) nothing
-- reads the new columns, and the new table stays empty.

-- The switch and the selected models (JSON array of model ids, lead first).
ALTER TABLE "AppConfig" ADD COLUMN "compareMode" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppConfig" ADD COLUMN "compareModels" TEXT NOT NULL DEFAULT '[]';

-- A module generated in a comparison lane: its model (every later AI step of the
-- module stays on it) and the id shared by the lanes of that upload.
ALTER TABLE "SRSItem" ADD COLUMN "compareModel" TEXT;
ALTER TABLE "SRSItem" ADD COLUMN "compareGroup" TEXT;

-- One model's run inside a comparison. Shadow gradings live here and nowhere else.
CREATE TABLE "CompareRun" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL,
  "groupId"     TEXT NOT NULL,
  -- upload | grade | comprehension_quiz | comprehension_grade
  "kind"        TEXT NOT NULL,
  "model"       TEXT NOT NULL,
  "ownSettings" BOOLEAN NOT NULL DEFAULT false,
  "primary"     BOOLEAN NOT NULL DEFAULT false,
  -- running | done | error
  "status"      TEXT NOT NULL DEFAULT 'running',
  "error"       TEXT,
  "itemId"      TEXT,
  "itemIds"     TEXT,
  "label"       TEXT,
  "isPass"      BOOLEAN,
  "score"       REAL,
  "feedback"    TEXT,
  "output"      TEXT,
  "served"      TEXT,
  "durationMs"  INTEGER,
  "createdAt"   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" DATETIME,
  CONSTRAINT "CompareRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CompareRun_userId_createdAt_idx" ON "CompareRun"("userId", "createdAt");
CREATE INDEX "CompareRun_groupId_idx" ON "CompareRun"("groupId");
CREATE INDEX "CompareRun_itemId_kind_idx" ON "CompareRun"("itemId", "kind");
