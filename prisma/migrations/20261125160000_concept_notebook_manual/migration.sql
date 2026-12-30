-- Additive only: whether HE asked for a NotebookLM row (owner, 2026-11-25: „too many signals to the account … I want that
-- still to be a disable-able option, and the one where I choose to create a video about a Konzept I can still do“).
-- manual = true: a press of his (a Konzept's „Video erstellen“, a lecture's „Kern-Videos erstellen“, the port, „nochmal“,
-- „Abgebrochene neu starten“); false: armed by the upload's close. His switch „NotebookLM automatisch“ holds back only the
-- automatic videos (docs/concepts-notebooklm.md › "Gate"). NOT NULL DEFAULT false: every row before this was armed by
-- the old rule (every T1 concept) and counts as automatic, so none of them starts while the switch is off.
ALTER TABLE "ConceptNotebook" ADD COLUMN "manual" BOOLEAN NOT NULL DEFAULT false;
