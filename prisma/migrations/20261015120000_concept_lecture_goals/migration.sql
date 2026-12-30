-- Additive only: a team upload's lecturer goals (Lernziele and Prüffragen the slides print; the owner's
-- request of 2026-10-15, src/lib/concepts/concept-goals.ts). The goal reader copies them verbatim, code keeps
-- what stands on the slides; at K1 each topic lecture stores its share with the ids of its units that name them.
-- Default '[]': every existing lecture (ladder or team) shows no goals and behaves exactly as before.
ALTER TABLE "ConceptLecture" ADD COLUMN "goals" TEXT NOT NULL DEFAULT '[]';
