-- Additive only: the Uni-Portal files' archive subfolder and the app's own read state (owner, 2026-10-24: „Option, alles
-- als gelesen zu markieren“, „Unterschied zwischen Vorlesung und Seminar sehen“, src/lib/uni/AGENTS.md).
-- subfolder: the TraiNex archive subfolder a file sits in ("Seminar", "Allgemein"), "" until the next sync fills it.
-- readAt: when he opened the file or marked it read in the app. The sync never writes it and TraiNex never learns it.
-- The UPDATE counts every portal file he already opened as a Hörsaal deck (origin 'uni', originId = did) as read,
-- from the day its first deck was made, so his opened lectures do not come back as unread.

ALTER TABLE "UniMaterial" ADD COLUMN "subfolder" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UniMaterial" ADD COLUMN "readAt" DATETIME;
UPDATE "UniMaterial" SET "readAt" = (
    SELECT MIN("d"."createdAt") FROM "ConceptHallDeck" AS "d"
    WHERE "d"."userId" = "UniMaterial"."userId" AND "d"."origin" = 'uni' AND "d"."originId" = "UniMaterial"."did"
) WHERE "readAt" IS NULL AND EXISTS (
    SELECT 1 FROM "ConceptHallDeck" AS "d"
    WHERE "d"."userId" = "UniMaterial"."userId" AND "d"."origin" = 'uni' AND "d"."originId" = "UniMaterial"."did"
);
