-- Exam-aware scheduling: exams per module + the pristine ladder date the
-- effective nextReviewDate is derived from. Both additive and optional --
-- without exams nothing changes anywhere.
CREATE TABLE "Exam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Klausur',
    "date" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Exam_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Exam_userId_semester_subjectMain_idx" ON "Exam"("userId", "semester", "subjectMain");
ALTER TABLE "SRSItem" ADD COLUMN "ladderDueDate" DATETIME;
-- recomputeModuleSchedule filters SRSItem by exactly this triple on every
-- exam create/edit/delete; without it the query scans all of a user's items.
CREATE INDEX "SRSItem_userId_semester_subjectMain_idx" ON "SRSItem"("userId", "semester", "subjectMain");
