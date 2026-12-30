-- Additive only: Kontrollfragen and seminar slides attached to a team upload (owner, 2026-10-27; docs/concepts-team-upload.md › "Kontrollfragen und Seminare").
-- ConceptMemory.focus: '' | 'fg' | 'bg' | 'up' | 'add' — 'fg' = a spaced row of a foreground concept (marked only), 'bg' = the focus layer
-- made this spaced row sweep-only, 'up' = it lifted this born-sweep row to spaced, 'add' = it created this row; focusAt = it last changed
-- this row's study role (sweep, restore, lift, add or release).
-- ConceptAttachment: the attached file's extracted pages and the attach reader's verified mapping onto the upload's topic lectures.
-- It creates no ConceptLecture, Concept or ConceptSource.

-- AlterTable
ALTER TABLE "ConceptMemory" ADD COLUMN "focus" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ConceptMemory" ADD COLUMN "focusAt" DATETIME;

-- CreateTable
CREATE TABLE "ConceptAttachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "uniDid" TEXT,
    "pageCount" INTEGER NOT NULL,
    "pages" TEXT NOT NULL DEFAULT '[]',
    "gen" INTEGER NOT NULL DEFAULT 1,
    "runId" TEXT,
    "focusOn" BOOLEAN NOT NULL DEFAULT true,
    "mapping" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptAttachment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ConceptAttachment_userId_uploadId_sha256_key" ON "ConceptAttachment"("userId", "uploadId", "sha256");

-- CreateIndex
CREATE INDEX "ConceptAttachment_userId_semester_subjectMain_idx" ON "ConceptAttachment"("userId", "semester", "subjectMain");
