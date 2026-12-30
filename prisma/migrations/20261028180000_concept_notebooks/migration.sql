-- Additive only: NotebookLM notebooks from Konzept lectures (owner, 2026-10-28; docs/concepts-notebooklm.md).
-- kind 'video' = one notebook per T1 concept of a team upload: the lecture PDF plus one Video Overview that explains only
-- that concept; kind 'lecture' = the Bibliothek's port of a lecture or a whole module, one notebook per lecture titled like it.
-- The rows double as the work queue (lease, step, notBefore); the notebooks themselves live in the NotebookLM account and are never deleted.

-- CreateTable
CREATE TABLE "ConceptNotebook" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL DEFAULT '',
    "conceptKey" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "step" TEXT NOT NULL DEFAULT '',
    "notebookId" TEXT,
    "notebookUrl" TEXT,
    "taskId" TEXT,
    "style" TEXT,
    "sourceCount" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "misses" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "notBefore" DATETIME,
    "leaseUntil" DATETIME,
    "checkedAt" DATETIME,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptNotebook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ConceptNotebook_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "ConceptLecture" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ConceptNotebook_userId_kind_status_idx" ON "ConceptNotebook"("userId", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ConceptNotebook_notebookId_key" ON "ConceptNotebook"("notebookId");

-- CreateIndex
CREATE UNIQUE INDEX "ConceptNotebook_lectureId_kind_conceptId_key" ON "ConceptNotebook"("lectureId", "kind", "conceptId");

