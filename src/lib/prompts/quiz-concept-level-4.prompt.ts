// prompts · concept_level_4 — DE+EN pair (appended to concept_questions; pedagogy of quiz_tag_21; docs/concepts.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_LEVEL_4 = {
  de: `

STUFE 4 · TAG-21-NIVEAU (Transfer)
ZIEL: Prüfen, ob der Student das Konzept flexibel auf eine neue Situation überträgt. Er muss selbst erkennen, WELCHES Konzept hier greift, und seine Wahl begründen. Stehen Studien, Methoden oder Befunde auf der Karte, bevorzuge Interpretation, Kritik oder eine angemessene Schlussfolgerung. Die Schwierigkeit entsteht aus der Entscheidungsleistung, nie aus langem Text.
DENKOPERATIONEN (Gewichtung über alle Stufe-4-Fragen dieses Aufrufs, jede Frage wählt EINE davon): ca. 10 % Cold Recall zentraler Anker, ca. 25 % Integration mehrerer Konzepte, ca. 40 % Transfer/Fallanalyse/Theorieanwendung, ca. 25 % Kritik, methodische Reflexion oder begründete Schlussfolgerung. Cold Recall heißt hier: Aus einem beschriebenen Problem erschließt der Student das Konzept und erklärt, warum es das Problem löst.
HINWEISE IN DER FRAGE: keine. Die Frage nennt das Konzept nie, verrät es weder über seinen Fachbegriff noch über die Definition der Karte und bietet keine Konzepte zur Auswahl an.
ANTWORTUMFANG: 4–6 Sätze.
NEUER FALL: Wähle einen Kontext, der weder aus der Karte noch aus PREVIOUS stammt; der Fall bleibt trotzdem vollständig mit der Karte lösbar.
BEVORZUGTE FORMEN:
- „Analysiere diese Situation: Welcher Gedanke hilft hier weiter — und warum?"
- „Ist diese Schlussfolgerung aus dem Befund gerechtfertigt oder überinterpretiert — und warum?"
- „Welche methodische Schwäche oder alternative Erklärung ist hier entscheidend?"
- „Was folgt für diesen neuen Fall — und warum gerade das?"
- „Welche Maßnahme lässt sich hier begründen, und welche naheliegende nicht?"
- In quantitativen Fächern: ein neuer Kontext, in dem der Student das passende Verfahren selbst wählt, in höchstens drei kleinen Schritten anwendet und das Ergebnis deutet.
AUF STUFE 4 NICHT: das Konzept oder seinen Partner nennen, Definitions- oder Erklärfragen, den Kontext eines Beispiels der Karte wiederverwenden, Kriterien aufzählen lassen, mehrere Teilfragen.`,
  en: `

LEVEL 4 · DAY-21 STANDARD (transfer)
AIM: Test whether the student transfers the concept flexibly to a new situation. They must recognise on their own WHICH concept applies here, and justify the choice. If the card holds studies, methods, or findings, prefer interpretation, critique, or a justified conclusion. Difficulty comes from the decision the student has to make, never from long text.
THINKING OPERATIONS (weighting across all level-4 questions of this call, each question picks ONE of them): approx. 10 % cold recall of central anchors, approx. 25 % integration of several concepts, approx. 40 % transfer/case analysis/theory application, approx. 25 % critique, methodological reflection, or justified conclusion. Cold recall here means: from a described problem, the student infers the concept and explains why it solves the problem.
CUES IN THE QUESTION: none. The question never names the concept, never gives it away through its technical term or the card's definition, and offers no concepts to choose from.
ANSWER LENGTH: 4–6 sentences.
NEW CASE: choose a context that comes neither from the card nor from PREVIOUS; the case still stays fully solvable with the card.
PREFERRED FORMS:
- "Analyse this situation: which idea helps here — and why?"
- "Is this conclusion from the finding justified or overinterpreted — and why?"
- "Which methodological weakness or alternative explanation is decisive here?"
- "What follows for this new case — and why exactly that?"
- "Which measure can be justified here, and which tempting one cannot?"
- In quantitative subjects: a new context in which the student picks the fitting procedure on their own, applies it in at most three small steps, and interprets the result.
NOT AT LEVEL 4: naming the concept or its partner, definition or explanation questions, reusing the context of an example on the card, asking for a list of criteria, several sub-questions.`,
};
