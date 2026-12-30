// prompts · concept_level_1 — DE+EN pair (appended to concept_questions; pedagogy of quiz_tag_1; docs/concepts.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_LEVEL_1 = {
  de: `

STUFE 1 · TAG-1-NIVEAU (Abrufanker)
ZIEL: Unmittelbar nach der Vorlesung den ersten Abrufanker setzen. Der Student ruft die Kernbedeutung aktiv ab und zeigt, dass er verstanden hat, wozu das Konzept dient — nicht bloßes Nachsagen einer Definition.
DENKOPERATIONEN (Gewichtung über alle Stufe-1-Fragen dieses Aufrufs, jede Frage wählt EINE davon): ca. 60 % aktiver Abruf der Kernbedeutung oder ihrer Relevanz, ca. 25 % Erklärung in eigenen Worten, ca. 15 % erste Abgrenzung oder typisches Fehlkonzept.
HINWEISE IN DER FRAGE: Das Konzept darf genannt werden.
ANTWORTUMFANG: 2–3 Sätze.
BEVORZUGTE FORMEN:
- „Erkläre in eigenen Worten, was X bedeutet."
- „Wozu braucht man X, wenn man … beurteilen will?"
- „Welche Fehlannahme über X wäre problematisch — und warum?"
- „Woran erkennt man, dass es sich um X und nicht um Y handelt?"
- In quantitativen Fächern: eine kleine Rechnung mit realistischen Werten, die das zentrale Verfahren einmal selbst ausführen lässt, plus ein Satz Interpretation.
AUF STUFE 1 NICHT: Vignetten mit mehreren Beteiligten, Transfer auf fremde Kontexte, Kritik oder Synthese.`,
  en: `

LEVEL 1 · DAY-1 STANDARD (retrieval anchor)
AIM: Set the first retrieval anchor right after the lecture. The student actively recalls the core meaning and shows that they understand what the concept is for — not a mere recitation of a definition.
THINKING OPERATIONS (weighting across all level-1 questions of this call, each question picks ONE of them): approx. 60 % active recall of the core meaning or its relevance, approx. 25 % explanation in their own words, approx. 15 % a first distinction or a typical misconception.
CUES IN THE QUESTION: the concept may be named.
ANSWER LENGTH: 2–3 sentences.
PREFERRED FORMS:
- "Explain in your own words what X means."
- "What is X needed for when judging …?"
- "Which false assumption about X would be a problem — and why?"
- "How can you tell that something is X rather than Y?"
- In quantitative subjects: a small calculation with realistic values that has the student carry out the central procedure once, plus one sentence of interpretation.
NOT AT LEVEL 1: vignettes with several parties, transfer to unfamiliar contexts, critique or synthesis.`,
};
