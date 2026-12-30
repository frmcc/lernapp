-- Additive only: the Hörsaal-Modus step 2, the story (owner, 2026-10-16; docs/concepts-hall.md › "Step 2: the story").
-- A deck keeps its current team run of kind "hall", its generation and the checked script; one slide row per page holds
-- the text code extracted before any call and the story that run wrote for it.

-- AlterTable
ALTER TABLE "ConceptHallDeck" ADD COLUMN "storyRunId" TEXT;
ALTER TABLE "ConceptHallDeck" ADD COLUMN "storyGen" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ConceptHallDeck" ADD COLUMN "storyScript" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "ConceptHallSlide" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deckId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL DEFAULT '',
    "tableText" TEXT NOT NULL DEFAULT '',
    "textless" BOOLEAN NOT NULL DEFAULT false,
    "skip" BOOLEAN NOT NULL DEFAULT false,
    "exam" BOOLEAN NOT NULL DEFAULT false,
    "chapter" INTEGER,
    "dogma" TEXT NOT NULL DEFAULT '',
    "story" TEXT NOT NULL DEFAULT '',
    "plain" TEXT NOT NULL DEFAULT '',
    "runId" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ConceptHallSlide_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "ConceptHallDeck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ConceptHallSlide_deckId_page_key" ON "ConceptHallSlide"("deckId", "page");
