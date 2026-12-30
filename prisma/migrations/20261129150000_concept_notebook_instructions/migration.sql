-- Owner 2026-11-29 („Yes, start it“): a lecture's short NotebookLM brief (video or audio), the way into a new lecture before
-- its first questions. Its row is a ConceptNotebook of kind brief_video | brief_audio; the instruction NotebookLM gets is
-- written by one team call (role brief_design) into this column before the sweep may claim the row
-- (docs/concepts-brief.md). Additive; NULL on every existing row.
ALTER TABLE "ConceptNotebook" ADD COLUMN "instructions" TEXT;
