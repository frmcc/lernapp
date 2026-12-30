-- Additive only: „Nur T1“ per module in the Bibliothek (owner, 2026-11-01: „pro Modul in der Bibliothek entscheiden, ob ich
-- ‚nur T1-Konzepte' einschalte, sodass es wirklich nur die wichtigsten Dinge sind“; src/lib/concepts/concept-t1-only.ts).
-- conceptT1Only: JSON { "<semester>|<subjectMain>": { "on": boolean, "at": ISO } }, NULL = every module plans as always.
-- A read-time rule, never a write: while on, a memory row of that module that is neither a core nor tier T1 rests (the
-- planner, the windows and the night's chronic debt leave it alone); no ConceptMemory row or date is touched.

ALTER TABLE "AppConfig" ADD COLUMN "conceptT1Only" TEXT;
