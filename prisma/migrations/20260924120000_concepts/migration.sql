-- Additive only: Konzept-Lernen (v2) tables and columns (docs/concepts.md)
-- Per-concept spaced repetition beside v1, switched on per user by the admin grant
-- `concepts`. New tables and defaulted or nullable columns only, so the running
-- revision keeps working during the deploy window. Foreign keys only to User and
-- inside the new tables, all cascading. Nothing references SRSItem.

-- The grant (default off, so every account is unchanged) and the owner's two
-- workload defaults: questions per day and A concepts per upload.
ALTER TABLE "AppConfig" ADD COLUMN "conceptsOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppConfig" ADD COLUMN "conceptDailyCap" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "AppConfig" ADD COLUMN "conceptACap" INTEGER NOT NULL DEFAULT 6;

-- Who wrote a review-log row: null = v1, 'concepts' = v2 (itemId is then the lecture).
ALTER TABLE "ReviewLog" ADD COLUMN "source" TEXT;

-- One topic of an uploaded lecture (1-3 per upload), never an SRSItem.
CREATE TABLE "ConceptLecture" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL DEFAULT 1,
    "subjectMain" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "notation" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL DEFAULT 'german',
    "status" TEXT NOT NULL DEFAULT 'building',
    "sourceMaterialContent" TEXT,
    "legacyItemId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptLecture_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ConceptLecture_userId_semester_subjectMain_idx" ON "ConceptLecture"("userId", "semester", "subjectMain");
CREATE INDEX "ConceptLecture_userId_createdAt_idx" ON "ConceptLecture"("userId", "createdAt");
CREATE INDEX "ConceptLecture_uploadId_idx" ON "ConceptLecture"("uploadId");

-- The scheduled card: ladderDueDate = pristine plan, nextReviewDate = derived.
CREATE TABLE "Concept" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rank" TEXT NOT NULL,
    "rankBeforeSameAs" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'Other',
    "tricky" BOOLEAN NOT NULL DEFAULT false,
    "card" TEXT NOT NULL,
    "sameAsId" TEXT,
    "tracked" BOOLEAN NOT NULL DEFAULT false,
    "trackedReason" TEXT,
    "level" INTEGER NOT NULL DEFAULT 1,
    "phase" TEXT NOT NULL DEFAULT 'review',
    "maintenance" INTEGER NOT NULL DEFAULT 0,
    "lapseCount" INTEGER NOT NULL DEFAULT 0,
    "lapseStreak" INTEGER NOT NULL DEFAULT 0,
    "cycle" INTEGER NOT NULL DEFAULT 1,
    "cycleSize" INTEGER NOT NULL DEFAULT 1,
    "ladderDueDate" DATETIME,
    "nextReviewDate" DATETIME,
    "examKey" TEXT,
    "examConsolidateDay" DATETIME,
    "examRefreshDay" DATETIME,
    "examConsolidatedAt" DATETIME,
    "examRefreshedAt" DATETIME,
    "lastMastery" INTEGER,
    "lastOutcome" TEXT,
    "lastGradedAt" DATETIME,
    "lastGapNote" TEXT,
    "nextFocus" TEXT,
    "rideScores" TEXT NOT NULL DEFAULT '[]',
    "writeFailCount" INTEGER NOT NULL DEFAULT 0,
    "lastWriteFailAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Concept_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "ConceptLecture" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Concept_userId_tracked_nextReviewDate_idx" ON "Concept"("userId", "tracked", "nextReviewDate");
CREATE INDEX "Concept_userId_semester_subjectMain_idx" ON "Concept"("userId", "semester", "subjectMain");
CREATE UNIQUE INDEX "Concept_lectureId_handle_key" ON "Concept"("lectureId", "handle");

-- A disposable rendering of a concept at a Stufe. History is kept.
CREATE TABLE "ConceptQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "slot" INTEGER NOT NULL DEFAULT 1,
    "rev" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'normal',
    "angle" TEXT,
    "operation" TEXT,
    "alsoTests" TEXT NOT NULL DEFAULT '[]',
    "text" TEXT NOT NULL,
    "expected" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "claimJobId" TEXT,
    "claimedAt" DATETIME,
    "batchId" TEXT,
    "answerText" TEXT,
    "mastery" INTEGER,
    "coreGap" BOOLEAN,
    "coreGapNote" TEXT,
    "alsoScores" TEXT,
    "feedback" TEXT,
    "model" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gradedAt" DATETIME,
    CONSTRAINT "ConceptQuestion_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ConceptQuestion_userId_status_idx" ON "ConceptQuestion"("userId", "status");
CREATE INDEX "ConceptQuestion_conceptId_createdAt_idx" ON "ConceptQuestion"("conceptId", "createdAt");
CREATE INDEX "ConceptQuestion_batchId_idx" ON "ConceptQuestion"("batchId");
CREATE INDEX "ConceptQuestion_lectureId_idx" ON "ConceptQuestion"("lectureId");
CREATE UNIQUE INDEX "ConceptQuestion_conceptId_cycle_slot_rev_key" ON "ConceptQuestion"("conceptId", "cycle", "slot", "rev");

-- One graded batch = one grader call. Its id is the BackgroundJob id of the run.
CREATE TABLE "ConceptBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'grading',
    "examMode" BOOLEAN NOT NULL DEFAULT false,
    "language" TEXT NOT NULL DEFAULT 'german',
    "questionIds" TEXT NOT NULL DEFAULT '[]',
    "questionCount" INTEGER NOT NULL DEFAULT 0,
    "gradedCount" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "outcomes" TEXT NOT NULL DEFAULT '[]',
    "sketches" TEXT,
    "missing" INTEGER NOT NULL DEFAULT 0,
    "spent" REAL NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    CONSTRAINT "ConceptBatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ConceptBatch_userId_createdAt_idx" ON "ConceptBatch"("userId", "createdAt");
