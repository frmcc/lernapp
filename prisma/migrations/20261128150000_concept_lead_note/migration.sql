-- Additive only: the team lead's logbook (docs/concepts-lead.md) — one new table. Each night code writes the facts the
-- lead call sees (kind brief) and the call's notes (kind note, one row per topic). Nothing reads it but the Heute desk
-- and the next night, so the running revision keeps working during the deploy window. No literal below holds a double
-- dash or a semicolon (migrate-turso.mjs strips comments and splits on semicolons).
CREATE TABLE "ConceptLeadNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "studyDay" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'team',
    "author" TEXT NOT NULL DEFAULT 'lead',
    "topic" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL DEFAULT '',
    "why" TEXT NOT NULL DEFAULT '',
    "data" TEXT NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'open',
    "model" TEXT,
    "taskId" TEXT,
    "expiresAt" DATETIME,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptLeadNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConceptLeadNote_userId_key_key" ON "ConceptLeadNote"("userId", "key");
CREATE INDEX "ConceptLeadNote_userId_kind_status_idx" ON "ConceptLeadNote"("userId", "kind", "status");
