-- Abendkapitel: the private reading library and the nightly recommendation.
-- See docs/daily-reading.md; the parser these tables describe is src/lib/epub.ts.
--
-- SINGLE-TENANT BY DESIGN. Cutting one chapter out of a book you own, for
-- yourself, is fine; doing it as a service for other people is not. The grant
-- at the bottom of this file is what keeps it the former — default false, no
-- user-facing half, the same shape as ledgerStepOverride.
--
-- Additive only: three new tables and one new column. Nothing existing changes,
-- so an account that never gets the grant is byte-identical to before.

CREATE TABLE "LibraryBook" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "userId"      TEXT NOT NULL,
  "title"       TEXT NOT NULL,
  "author"      TEXT NOT NULL DEFAULT '',
  "format"      TEXT NOT NULL DEFAULT 'epub',
  "fileUrl"     TEXT NOT NULL,
  "driveFileId" TEXT,
  -- "ncx" | "nav.xhtml" | "spine". "spine" means the book named no chapters and
  -- they were derived from its document splits, so a chapter may run on into
  -- the next one — reliability over precision, by design.
  "navKind"     TEXT NOT NULL DEFAULT 'ncx',
  "pageCount"   INTEGER,
  -- pdf only, printed page -> file page. Never guessed: a wrong offset serves
  -- twenty pages of the wrong chapter and nothing downstream notices.
  "pageOffset"  INTEGER,
  "status"      TEXT NOT NULL DEFAULT 'pending',
  "error"       TEXT,
  "wordCount"   INTEGER NOT NULL DEFAULT 0,
  "indexedAt"   DATETIME,
  "createdAt"   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LibraryBook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Re-running the indexer over the same file must update, not duplicate.
CREATE UNIQUE INDEX "LibraryBook_userId_fileUrl_key" ON "LibraryBook"("userId", "fileUrl");
CREATE INDEX "LibraryBook_userId_status_idx" ON "LibraryBook"("userId", "status");

CREATE TABLE "LibraryChapter" (
  "id"           TEXT NOT NULL PRIMARY KEY,
  "bookId"       TEXT NOT NULL,
  -- Index into the parsed book's chapter list. Byte offsets are deliberately
  -- NOT stored: the book is re-parsed from GCS when a chapter is cut, so a fix
  -- to the boundary logic reaches every chapter at once, with no re-indexing.
  "ordinal"      INTEGER NOT NULL,
  "title"        TEXT NOT NULL,
  "wordCount"    INTEGER NOT NULL DEFAULT 0,
  "startPage"    INTEGER,
  "endPage"      INTEGER,
  "summary"      TEXT NOT NULL DEFAULT '',
  "tags"         TEXT NOT NULL DEFAULT '[]',
  "lastServedAt" DATETIME,
  CONSTRAINT "LibraryChapter_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "LibraryBook" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "LibraryChapter_bookId_ordinal_key" ON "LibraryChapter"("bookId", "ordinal");
CREATE INDEX "LibraryChapter_bookId_idx" ON "LibraryChapter"("bookId");

CREATE TABLE "DailyReading" (
  "id"             TEXT NOT NULL PRIMARY KEY,
  "userId"         TEXT NOT NULL,
  "forDate"        DATETIME NOT NULL,
  -- Soft reference to LibraryChapter, the same stance as ReviewLog.itemId: a
  -- re-indexed library must not delete the reading history.
  "chapterId"      TEXT NOT NULL,
  "rationale"      TEXT NOT NULL DEFAULT '',
  "focusQuestions" TEXT NOT NULL DEFAULT '[]',
  "candidatesJson" TEXT NOT NULL DEFAULT '[]',
  "extractUrl"     TEXT,
  "driveFileId"    TEXT,
  "revealAt"       DATETIME NOT NULL,
  "status"         TEXT NOT NULL DEFAULT 'pending',
  "error"          TEXT,
  "readAt"         DATETIME,
  "createdAt"      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DailyReading_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- The idempotency guard the nightly job leans on. With the subscriptionOnly
-- grant a failed subscription call FAILS instead of being billed, so Cloud
-- Scheduler's retry is doing real work — and must never leave two chapters for
-- the same evening behind.
CREATE UNIQUE INDEX "DailyReading_userId_forDate_key" ON "DailyReading"("userId", "forDate");
CREATE INDEX "DailyReading_userId_forDate_idx" ON "DailyReading"("userId", "forDate");

-- The grant. NOT NULL DEFAULT false, so every existing account is unchanged.
ALTER TABLE "AppConfig" ADD COLUMN "dailyReadingOverride" BOOLEAN NOT NULL DEFAULT false;
