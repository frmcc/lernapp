-- Additive only: a seminar for the whole module (owner, 2026-11-05: „upload a seminar tagged as seminar in the upload menu
-- for a module … a good signal on what is important“; docs/concepts-attach.md › "Seminare eines Moduls").
-- scope: "upload" (every row before this: one file at one team upload, as always) or "module" (kind seminar, mapped onto
-- every team lecture of its semester and subject; uploadId holds "module:<semester>|<subjectMain>", so the unique index
-- refuses the same file twice per module). A module seminar puts its concepts in front and never anything in the background.

ALTER TABLE "ConceptAttachment" ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'upload';
