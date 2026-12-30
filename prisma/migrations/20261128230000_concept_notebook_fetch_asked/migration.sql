-- Owner 2026-11-28 (evening): „make sure it is really always shown there — for one I was just linked to the notebook,
-- that should not happen“. fetchAsked: when he pressed „Video ansehen“ on a video whose file was not stored yet; the sweep
-- fetches those first, whatever their tier, and the player waits for it (docs/concepts-video-files.md).
ALTER TABLE "ConceptNotebook" ADD COLUMN "fetchAsked" DATETIME;
-- Every failed download before this migration was Cloud Run's 32 MiB response limit on the wrapper (its log: „Response
-- size was too large“ for each one); the app now fetches a video in ranges below it. Those rows get their tries back,
-- so the next sweep fetches them instead of waiting out a back-off or staying a link after the fifth.
UPDATE "ConceptNotebook" SET "fetchTries" = 0, "fetchAfter" = NULL WHERE "kind" = 'video' AND "videoFile" IS NULL AND "fetchTries" > 0;
