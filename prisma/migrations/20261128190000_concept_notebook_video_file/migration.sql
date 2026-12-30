-- Additive only: a finished Konzept video is kept in the app's own storage (owner, 2026-11-28: „use the download artifact
-- feature so that in library for the kern konzepts I have beside it a button that when I press it I can watch the video“).
-- videoFile: the MP4's storage URL once the sweep downloaded it from NotebookLM (NULL: not fetched, the chip links the
-- notebook as before); videoBytes: its size; fetchTries / fetchAfter: failed downloads and the next try (the fifth
-- failure is final). Every row before this has no file: the sweep fetches the ready Kern videos and the ones he pressed
-- for, one at a time (docs/concepts-video-files.md).
ALTER TABLE "ConceptNotebook" ADD COLUMN "videoFile" TEXT;
ALTER TABLE "ConceptNotebook" ADD COLUMN "videoBytes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ConceptNotebook" ADD COLUMN "fetchTries" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ConceptNotebook" ADD COLUMN "fetchAfter" DATETIME;
