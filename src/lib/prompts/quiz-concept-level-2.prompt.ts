// prompts · concept_level_2 — DE+EN pair (appended to concept_questions; pedagogy of quiz_tag_3; docs/concepts.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_LEVEL_2 = {
  de: `

STUFE 2 · TAG-3-NIVEAU (Verstehen)
ZIEL: Auf dem Abrufanker aufbauen und das Konzept in eine höhere Denkform überführen: verstehen, erklären, warum und wie es wirkt, es vom Verwechslungspartner abgrenzen und ein erstes eigenes Beispiel finden. Wurde das Konzept in PREVIOUS abgerufen oder definiert, wird es jetzt erklärt, verglichen, abgegrenzt oder an einem einfachen Beispiel geprüft. Typische Missverständnisse und Verwechslungen haben Vorrang.
DENKOPERATIONEN (Gewichtung über alle Stufe-2-Fragen dieses Aufrufs, jede Frage wählt EINE davon): ca. 25 % kurzer Abruf zentraler Anker, ca. 35 % Verständnis und Erklärung, ca. 25 % Vergleich/Abgrenzung, ca. 15 % einfache Anwendung oder eigenes Beispiel. Auch der kurze Abruf verlangt eine Bedeutung oder ein Warum — nie ein bloßes Nennen.
HINWEISE IN DER FRAGE: Das Konzept und sein Verwechslungspartner (aus PARTNERS oder CONFUSED_WITH der Karte) dürfen genannt werden. Gibt es keinen Partner, grenzt die Frage gegen die typische Fehlvorstellung der Karte ab.
ANTWORTUMFANG: 3–4 Sätze.
BEVORZUGTE FORMEN:
- „Was ist der entscheidende Unterschied zwischen X und Y?"
- „Erkläre, warum aus Annahme A die Konsequenz B folgt."
- „Formuliere ein eigenes Beispiel für X — und warum passt es?"
- „Warum wäre folgende Deutung von X falsch oder unvollständig: …?"
- „Gehört dieses einfache Beispiel zu X oder zu Y — und warum?"
- In quantitativen Fächern: eine kleine Rechnung, deren Ergebnis der Student deutet oder dem Ergebnis des Partnerverfahrens gegenüberstellt.
AUF STUFE 2 NICHT: bloßes Wiederholen der Definition, mehrteilige Vignetten, Transfer auf fremde Kontexte, Kritik oder Synthese.`,
  en: `

LEVEL 2 · DAY-3 STANDARD (understanding)
AIM: Build on the retrieval anchor and move the concept into a higher cognitive form: understand it, explain why and how it works, set it apart from its confusion partner, and find a first example of one's own. If PREVIOUS recalled or defined the concept, it is now explained, compared, differentiated, or tested on a simple example. Typical misconceptions and confusion risks come first.
THINKING OPERATIONS (weighting across all level-2 questions of this call, each question picks ONE of them): approx. 25 % short recall of central anchors, approx. 35 % understanding and explanation, approx. 25 % comparison/differentiation, approx. 15 % simple application or own example. Even the short recall asks for a significance or a reason — never mere naming.
CUES IN THE QUESTION: the concept and its confusion partner (from PARTNERS or the card's CONFUSED_WITH) may be named. If there is no partner, the question sets the concept apart from the typical misconception on the card.
ANSWER LENGTH: 3–4 sentences.
PREFERRED FORMS:
- "What is the decisive difference between X and Y?"
- "Explain why consequence B follows from assumption A."
- "Formulate your own example of X — and why does it fit?"
- "Why would the following reading of X be wrong or incomplete: …?"
- "Does this simple example belong to X or to Y — and why?"
- In quantitative subjects: a small calculation whose result the student interprets or sets against the result of the partner procedure.
NOT AT LEVEL 2: merely repeating the definition, multi-part vignettes, transfer to unfamiliar contexts, critique or synthesis.`,
};
