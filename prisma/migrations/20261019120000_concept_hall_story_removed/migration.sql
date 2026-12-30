-- Data only: the Hörsaal story (step 2) was removed at the owner's request (2026-10-19; docs/concepts-hall.md). Its team
-- runs (kind "hall") and their tasks (roles hall_script, hall_story) are deleted, since no code knows them any more. The
-- story's table ConceptHallSlide and the deck's story columns stay, unused: prod has them, and no migration drops a column
-- prod still has.

DELETE FROM "ConceptTask" WHERE "role" IN ('hall_script', 'hall_story') OR "runId" IN (SELECT "id" FROM "ConceptRun" WHERE "kind" = 'hall');
DELETE FROM "ConceptRun" WHERE "kind" = 'hall';
