/**
 * One written answer as the graders read it (book §6.4, K-A5): the typed text, then a note pointing
 * at the scribble — composed exactly as v1 composes a task. The ladder's Bewerten
 * (src/hooks/useConceptGrading.ts) and the team engine's Runde send the same text. Moved verbatim
 * out of that hook; pure and client-safe.
 */
import type { ConceptGradeRequest } from "@/lib/concepts/concept-contract";

/** Answered = typed text or a scribble — the same test v1 applied before it sent a sheet. */
export function hasAnswer(id: string, answers: Record<string, string>, sketches: Record<string, string>): boolean {
  return !!(answers[id] ?? "").trim() || !!sketches[id];
}

/**
 * One question's answer as the grader reads it, composed as v1 composed a task:
 * the typed text, then a note pointing at the
 * scribble. The image travels beside it, labelled by the name the note uses.
 */
export function composeAnswer(questionId: string, typed: string, sketch: string | undefined, de: boolean) {
  const sketches: ConceptGradeRequest["sketches"] = [];
  let text = typed.trim();
  if (sketch) {
    const label = de ? "Skizze 1" : "Sketch 1";
    sketches.push({ questionId, label, image: sketch });
    const note = de ? `[Antwort handschriftlich gescribbelt — siehe Bild „${label}“ unten]` : `[Answer scribbled by hand — see image "${label}" below]`;
    text = text ? `${text}\n${note}` : note;
  }
  return { text, sketches };
}
