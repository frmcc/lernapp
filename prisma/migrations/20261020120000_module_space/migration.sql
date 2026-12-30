-- Additive only: the Modul-Space (owner, 2026-10-20; src/lib/modules/AGENTS.md). One page per module: his decision which
-- TraiNex module a Konzept-Lernen subject belongs to, and the to-dos and notes he writes there, each under the anchor it was
-- written to ("c:M24" or "s:1|Statistik I"). Read by no prompt, tutor, grader or planner.

-- CreateTable
CREATE TABLE "ModuleLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "subjectMain" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ModuleLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ModuleTodo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "anchor" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "dueDay" TEXT,
    "doneAt" DATETIME,
    "ref" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ModuleTodo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ModuleNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "anchor" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ModuleNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ModuleLink_userId_semester_subjectMain_key" ON "ModuleLink"("userId", "semester", "subjectMain");

-- CreateIndex
CREATE INDEX "ModuleTodo_userId_anchor_idx" ON "ModuleTodo"("userId", "anchor");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleTodo_userId_rowKey_key" ON "ModuleTodo"("userId", "rowKey");

-- CreateIndex
CREATE INDEX "ModuleNote_userId_anchor_idx" ON "ModuleNote"("userId", "anchor");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleNote_userId_rowKey_key" ON "ModuleNote"("userId", "rowKey");
