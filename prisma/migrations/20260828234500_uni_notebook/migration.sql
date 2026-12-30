-- Uni-Portal: NotebookLM notebooks made from mirrored portal material.
--
-- One row per (folder | single file) the owner has turned into a notebook, so
-- the Materialien list can show "open" instead of "create" — and can go back to
-- "create a new one" once the folder's contents no longer match what went in.
-- Implementation: src/lib/uni-notebook.ts, route src/app/api/uni/notebook.
--
-- Additive only: one new table. An account without the grant is byte-identical
-- to before.
CREATE TABLE "UniNotebook" (
  "id"              TEXT NOT NULL PRIMARY KEY,
  "userId"          TEXT NOT NULL,
  -- "folder" | "material"
  "scope"           TEXT NOT NULL,
  -- The folder name, or the material's did.
  "scopeKey"        TEXT NOT NULL,
  "title"           TEXT NOT NULL,
  "notebookId"      TEXT,
  "notebookUrl"     TEXT,
  -- Derived from the sources' DURABLE identity (did + portal date + size).
  -- Never from lastSeenAt (rewritten every sync) or isNew (flips on viewing).
  "sourceSignature" TEXT NOT NULL DEFAULT '',
  "sourceCount"     INTEGER NOT NULL DEFAULT 0,
  -- pending | ready | error
  "status"          TEXT NOT NULL DEFAULT 'pending',
  "error"           TEXT,
  "createdAt"       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt"     DATETIME,
  "updatedAt"       DATETIME NOT NULL,
  CONSTRAINT "UniNotebook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- One notebook per folder / per file at a time: the guard that makes a
-- double-tapped button harmless.
CREATE UNIQUE INDEX "UniNotebook_userId_scope_scopeKey_key" ON "UniNotebook"("userId", "scope", "scopeKey");
CREATE INDEX "UniNotebook_userId_scope_idx" ON "UniNotebook"("userId", "scope");
