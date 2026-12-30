-- Additive only: a Referat or project he prepares (docs/concepts-project.md) — one new table. A project is a module of
-- its own, read by the planner's scope and the Referat section. A revision without this table plans every module as
-- always, so the running revision keeps working during the deploy window. No literal below holds a double dash or a
-- semicolon (migrate-turso.mjs strips comments and splits on semicolons).
CREATE TABLE "ConceptProject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "parentSubject" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "task" TEXT NOT NULL DEFAULT '',
    "dueDate" DATETIME,
    "minutes" INTEGER NOT NULL DEFAULT 20,
    "status" TEXT NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptProject_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConceptProject_userId_semester_subjectMain_key" ON "ConceptProject"("userId", "semester", "subjectMain");
CREATE INDEX "ConceptProject_userId_status_idx" ON "ConceptProject"("userId", "status");
