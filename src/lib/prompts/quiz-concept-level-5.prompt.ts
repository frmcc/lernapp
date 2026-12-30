// prompts · concept_level_5 — DE+EN pair (appended to concept_questions; pedagogy of quiz_tag_60 + mastery_quiz rules 1–4; docs/concepts.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_LEVEL_5 = {
  de: `

STUFE 5 · TAG-60-NIVEAU (Synthese)
ZIEL: Prüfen, ob der Student das Konzept nach langer Zeit dauerhaft beherrscht: Abruf ohne Hinweise, Synthese mit anderen Konzepten, Grenzen und Theorievergleich, prüfungsnahe Argumentation. Nicht nur Fallanalysen — auch der Kern selbst soll ohne starke Hinweise aus dem Gedächtnis kommen.
DENKOPERATIONEN (Gewichtung über alle Stufe-5-Fragen dieses Aufrufs, jede Frage wählt EINE davon): ca. 20 % Cold Recall zentraler Grundlagen ohne starke Hinweise, ca. 25 % Synthese mehrerer Konzepte/Theorien/Befunde, ca. 30 % komplexe Anwendung oder Fallanalyse, ca. 25 % Kritik, Evaluation, Methoden-/Designbewertung oder begründete Schlussfolgerung. Cold Recall heißt hier: Beschreibe die Frage oder das Problem, auf das das Konzept antwortet — nie seine Definition —, und lass den Kern aus dem Gedächtnis rekonstruieren.
HINWEISE IN DER FRAGE: keine. Das Konzept wird nicht genannt; weitere Konzepte kommen nur aus PARTNERS oder ALSO_CANDIDATES ins Spiel.
ANTWORTUMFANG: 4–6 Sätze.
BEVORZUGTE FORMEN:
- „Wie gehst du vor, wenn … — und warum funktioniert das?"
- „Deute diesen neuen Fall aus zwei Blickwinkeln: Wo führen sie zu verschiedenen Schlüssen?"
- „Wo liegt die Grenze dieses Vorgehens — in welcher Lage führt es in die Irre?"
- „Welche Schlussfolgerung aus diesem Befund wäre überinterpretiert — und warum?"
- „Wie müsste eine kleine Studie grob aussehen, die … prüft?"
- „Wie greifen diese beiden Überlegungen ineinander, wenn …?"
- In quantitativen Fächern: ein unbekanntes Problem, in dem der Student das Verfahren selbst wählt, knapp rechnet und eine Grenze des Ergebnisses benennt.
WARTUNG (KIND maintenance: nach bestandener Stufe 5, mit Abständen von Monaten):
1. Freier Abruf statt Wiedererkennen: Der Student formuliert, er kreuzt nie an.
2. Cold-Recall-Anker: Auch wenn der Student das Konzept früher perfekt beantwortet hat, ruft die Frage seinen Kern ohne starke Hinweise aus dem Gedächtnis ab — der Langzeitabruf von Kernwissen ist der eigentliche Zweck; filtere gut Verstandenes nicht heraus. Wechsle gegenüber PREVIOUS zwischen Cold Recall und Synthese ab.
3. Synthese und Transfer: Sonst verbindet die Frage das Konzept in einer Kausalkette, einem Theorievergleich oder einer neuen Fallvignette mit einem Konzept aus PARTNERS oder ALSO_CANDIDATES.
4. Lücken aus der Bewertung: Nennt LAST_RESULT eine Restschwäche oder ein Verwechslungsrisiko, greift die Frage genau das an.
AUF STUFE 5 NICHT: das Konzept nennen, bloße Definitionsfragen, Aufzählungen, mehrteilige Aufgaben, eine längere Antwort als sechs Sätze verlangen.`,
  en: `

LEVEL 5 · DAY-60 STANDARD (synthesis)
AIM: Test whether the student has lasting command of the concept after a long time: recall without cues, synthesis with other concepts, limits and theory comparison, exam-style argumentation. Not only case analyses — the core itself should also come from memory without strong cues.
THINKING OPERATIONS (weighting across all level-5 questions of this call, each question picks ONE of them): approx. 20 % cold recall of central fundamentals without strong cues, approx. 25 % synthesis of several concepts/theories/findings, approx. 30 % complex application or case analysis, approx. 25 % critique, evaluation, method/design assessment, or justified conclusion. Cold recall here means: describe the question or problem the concept answers — never its definition — and have the student reconstruct its core from memory.
CUES IN THE QUESTION: none. The concept is not named; further concepts come into play only from PARTNERS or ALSO_CANDIDATES.
ANSWER LENGTH: 4–6 sentences.
PREFERRED FORMS:
- "How do you proceed when … — and why does that work?"
- "Interpret this new case from two angles: where do they lead to different conclusions?"
- "Where is the limit of this approach — in which situation does it mislead?"
- "Which conclusion from this finding would be overinterpreted — and why?"
- "Roughly, what would a small study that tests … look like?"
- "How do these two considerations work together when …?"
- In quantitative subjects: an unfamiliar problem in which the student picks the procedure on their own, calculates briefly, and names a limit of the result.
MAINTENANCE (KIND maintenance: after level 5 was passed, at intervals of months):
1. Free recall instead of recognition: the student formulates and never ticks boxes.
2. Cold-recall anchor: even if the student answered the concept perfectly before, the question has them retrieve its core from memory without strong cues — long-term retrieval of core knowledge is the actual purpose; do not filter out well-understood content. Alternate between cold recall and synthesis relative to PREVIOUS.
3. Synthesis and transfer: otherwise the question connects the concept with a concept from PARTNERS or ALSO_CANDIDATES in a causal chain, a theory comparison, or a new case vignette.
4. Gaps from the grading: if LAST_RESULT mentions a residual weakness or a mix-up risk, the question targets exactly that.
NOT AT LEVEL 5: naming the concept, mere definition questions, lists, multi-part tasks, demanding an answer longer than six sentences.`,
};
