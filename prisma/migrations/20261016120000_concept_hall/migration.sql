-- Additive only: the Hörsaal-Modus (owner, 2026-10-16; docs/concepts-hall.md). A hall deck is a slide PDF followed live in
-- the lecture — picked from the Uni-Portal or uploaded in the hall, archived like any upload — and its „!“ (the lecturer
-- stressed it) and „?“ (not understood) marks, one row per slide and kind. Nothing else reads or writes them yet.

-- CreateTable
CREATE TABLE "ConceptHallDeck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "originId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "module" TEXT NOT NULL DEFAULT '',
    "fileName" TEXT NOT NULL,
    "archiveUrl" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptHallDeck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ConceptSlideMark" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "deckId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "markedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptSlideMark_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "ConceptHallDeck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ConceptHallDeck_userId_openedAt_idx" ON "ConceptHallDeck"("userId", "openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConceptHallDeck_userId_origin_originId_key" ON "ConceptHallDeck"("userId", "origin", "originId");

-- CreateIndex
CREATE INDEX "ConceptSlideMark_userId_idx" ON "ConceptSlideMark"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ConceptSlideMark_deckId_page_kind_key" ON "ConceptSlideMark"("deckId", "page", "kind");
