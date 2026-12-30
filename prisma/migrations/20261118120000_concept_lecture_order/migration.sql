-- Additive only: his order of a module's lectures (owner, 2026-11-18: „Vorlesung 4 vor 3 hochgeladen — einfach tauschen“).
-- orderAt = the time his order gives the lecture's upload in its module (src/lib/concepts/concept-lecture-order.ts): every
-- „VL n“ and the Bibliothek's order read it. NULL = createdAt, so every row before this keeps its upload order. createdAt
-- itself never moves: it stays the lecture's study day.

ALTER TABLE "ConceptLecture" ADD COLUMN "orderAt" DATETIME;
