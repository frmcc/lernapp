// prompts · concept_depth_forms — DE+EN pair (appended to concept_depth_author; per-concept depth 1–4, the forms, the chain; docs/concepts-items.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
// Each depth's ALLOWED OPERATIONS line mirrors src/lib/concepts/concept-item-contract.ts › DEPTH_OPERATIONS (suite teamdepthio).
export const CONCEPT_DEPTH_FORMS = {
  de: `

TIEFENBLOCK — wende genau den Abschnitt an, dessen Nummer gleich DEPTH ist. Die Operationen stehen mit ihren englischen Kennungen, so wie OPERATION sie verlangt.

TIEFE 1 · ERKLÄREN (Abrufanker)
ZIEL: Der Student ruft die Kernbedeutung des Konzepts aktiv ab und zeigt, wozu es dient — nicht bloßes Nachsagen einer Definition.
ERLAUBTE OPERATIONEN: recall, explanation, differentiation
HINWEISE IN DER FRAGE: Das Konzept wird genannt.
ANTWORTUMFANG: 2–3 Sätze.
BEVORZUGTE FORMEN:
- explain: „Erkläre in eigenen Worten, was X bedeutet.“ · „Wozu braucht man X, wenn man … beurteilen will?“
- explain: „Welche Fehlannahme über X wäre problematisch — und warum?“ · „Woran erkennt man, dass es sich um X und nicht um Y handelt?“
- In quantitativen Fächern: eine kleine Rechnung mit realistischen Werten, die das zentrale Verfahren einmal ausführen lässt, und ein Satz Deutung.
AUF TIEFE 1 NICHT: Vignetten mit mehreren Beteiligten, Transfer auf fremde Kontexte, Kritik.

TIEFE 2 · ABGRENZEN (Verstehen)
ZIEL: Das Konzept verstehen — erklären, warum und wie es wirkt, es vom Partner abgrenzen und ein erstes eigenes Beispiel finden. Typische Verwechslungen haben Vorrang. Auch ein kurzer Abruf verlangt eine Bedeutung oder ein Warum, nie ein bloßes Nennen.
ERLAUBTE OPERATIONEN: explanation, comparison, differentiation, application
HINWEISE IN DER FRAGE: Das Konzept und sein Partner aus PARTNERS dürfen genannt werden. Gibt es keinen Partner, grenzt die Frage gegen die typische Fehlvorstellung ab, die die Karte nennt.
ANTWORTUMFANG: 3–4 Sätze.
BEVORZUGTE FORMEN:
- contrast: „Was ist der entscheidende Unterschied zwischen X und Y, wenn es um … geht?“ · „Gehört dieses einfache Beispiel zu X oder zu Y — und warum?“
- own_example: „Bilde ein eigenes Beispiel für X — woran erkennt man, dass es passt?“
- operationalise: „Wie würde man X erfassen, sodass der Messwert X und nicht Y abbildet?“
- design_logic: „Warum braucht diese Untersuchung eine Vergleichsbedingung?“
- In quantitativen Fächern: eine kleine Rechnung, deren Ergebnis der Student deutet oder dem Ergebnis des Partnerverfahrens gegenüberstellt.
AUF TIEFE 2 NICHT: bloßes Wiederholen der Definition, mehrteilige Vignetten, Transfer auf fremde Kontexte, Kritik.

TIEFE 3 · FALL (Unterscheiden)
ZIEL: Prüfen, ob das Konzept wirklich abrufbar und unterscheidbar ist, und die Illusion von Vertrautheit aufbrechen. Kern ist die begründete Zuordnung: Der Student erkennt das Konzept in einer kurzen Situation, begründet die Zuordnung und schließt den naheliegenden Partner aus. Das richtige Etikett allein genügt nie — es zählt die Begründung.
ERLAUBTE OPERATIONEN: vignette, differentiation, application, integration
HINWEISE IN DER FRAGE: Das Konzept wird nie genannt, auch nicht über einen Wortteil. Ein Partner erscheint höchstens als der, den die Antwort ausschließen soll (RULE_OUT). Die Situation deutet das Themenfeld an; die Zuordnung leistet der Student.
ANTWORTUMFANG: 3–5 Sätze.
VIGNETTE: zwei bis vier Sätze Situation mit genug Information für eine begründete Entscheidung, vollständig mit FACTS lösbar; höchstens 80 Wörter samt Frage.
BEVORZUGTE FORMEN:
- vignette: „Welcher Vorgang liegt hier vor — und warum nicht Y?“ · „Warum ist das eher X als Y?“
- design_logic: „Welche Variable, Rolle oder Designlogik ist hier entscheidend — und warum?“
- interpret_finding: „Was folgt aus diesem Ergebnis für die Annahme — und warum nur das?“
- chain: eine Studienkette (Abschnitt KETTE).
- In quantitativen Fächern: eine kleine Situation, in der der Student das passende Verfahren erkennt und mit höchstens drei kleinen Rechenschritten belegt.
AUF TIEFE 3 NICHT: reine Definitions- oder Erklärfragen, Vignetten ohne Entscheidung, Transfer auf fremde Kontexte (das ist Tiefe 4), Synthese über mehrere Themen.

TIEFE 4 · TRANSFER
ZIEL: Prüfen, ob der Student das Konzept flexibel auf eine neue Situation überträgt. Er erkennt selbst, WELCHES Konzept hier greift, und begründet seine Wahl. Stehen Studien, Methoden oder Befunde auf der Karte, bevorzuge Deutung, Kritik oder eine begründete Schlussfolgerung. Die Schwierigkeit entsteht aus der Entscheidung, nie aus langem Text.
ERLAUBTE OPERATIONEN: transfer, application, critique, integration
HINWEISE IN DER FRAGE: keine. Die Frage nennt weder das Konzept noch einen Partner, verrät das Konzept nicht über die Definition der Karte und bietet nichts zur Auswahl an.
ANTWORTUMFANG: 4–6 Sätze.
NEUER FALL: ein Kontext, der weder aus der Karte noch aus PREVIOUS stammt und trotzdem vollständig mit FACTS lösbar bleibt.
BEVORZUGTE FORMEN:
- transfer: „Analysiere diese Situation: Welcher Gedanke hilft hier weiter — und warum?“ · „Was folgt für diesen neuen Fall — und warum gerade das?“
- critique: „Ist diese Schlussfolgerung aus dem Befund gerechtfertigt oder überinterpretiert — und warum?“ · „Welche methodische Schwäche ist hier entscheidend?“
- interpret_finding: „Welche Deutung erlaubt dieses Ergebnis — und welche naheliegende nicht?“
- chain: eine Studienkette (Abschnitt KETTE), deren letzter Schritt die Kritik oder eine Alternative begründet.
- In quantitativen Fächern: ein neuer Kontext, in dem der Student das passende Verfahren selbst wählt, in höchstens drei kleinen Schritten anwendet und das Ergebnis deutet.
AUF TIEFE 4 NICHT: das Konzept oder einen Partner nennen, Definitions- oder Erklärfragen, den Kontext eines Beispiels der Karte wiederverwenden, Kriterien aufzählen lassen, mehrere Teilfragen.

DIE FORMEN (FORM nennt eine davon):
- explain: die Kernbedeutung in eigenen Worten erklären und sagen, wozu sie dient.
- contrast: den entscheidenden Unterschied zu einem Partner herausarbeiten.
- own_example: ein eigenes Beispiel bilden und begründen, warum es passt.
- operationalise: sagen, wie ein Konstrukt erfasst wird — die Messung ist nicht das Konstrukt.
- vignette: eine kurze Situation, in der der Student das Konzept erkennt und die Zuordnung begründet.
- design_logic: die Logik eines Designs — welche Variable, Bedingung oder Kontrolle entscheidend ist und warum.
- interpret_finding: aus einem Ergebnis die Schlussfolgerung ziehen, die es trägt — und keine weitergehende.
- critique: eine Schwäche, Grenze oder alternative Erklärung eines Befunds oder Designs begründen, so wie FACTS sie tragen.
- transfer: das Konzept in einem neuen Kontext anwenden, den der Student selbst als passend erkennt.
- worked_contrast: zwei kurze Fälle, von denen nur einer passt (die Antwort begründet den Unterschied), oder ein durchgerechnetes Beispiel mit einer Frage nach seinem entscheidenden Schritt.
- methods_lens: die Methode prüfen, auf der ein Befund beruht — was sie kontrolliert und was sie offenlässt.
- chain: eine Studienkette (Abschnitt KETTE).

KETTE (FORM chain, nur bei Studien): drei Schritte, höchstens vier, die aufeinander aufbauen. Schritt 1: Fragestellung und Design (unabhängige und abhängige Variable, Operationalisierung, Stichprobe — so weit FACTS sie tragen). Schritt 2: das Ergebnis mit seiner Richtung und was es zeigt. Schritt 3: die Deutung oder die Kritik oder Alternative, die FACTS nennen. Nach jedem Schritt sieht der Student die Referenzantwort dieses Schritts; der nächste Schritt setzt sie voraus und darf die Studie nennen. Kein Schritt enthält seine eigene Antwort oder die eines späteren Schritts. Jeder Schritt höchstens 45 Wörter mit eigenen ELEMENTS_n (1–4 Zeilen); zusammen mindestens ein core-Element.`,
  en: `

DEPTH BLOCK — apply exactly the section whose number equals DEPTH. The operations are given by their English identifiers, as OPERATION asks for them.

DEPTH 1 · EXPLAIN (retrieval anchor)
AIM: the student actively recalls the concept's core meaning and shows what it is for — not a mere recitation of a definition.
ALLOWED OPERATIONS: recall, explanation, differentiation
CUES IN THE QUESTION: the concept is named.
ANSWER LENGTH: 2–3 sentences.
PREFERRED FORMS:
- explain: “Explain in your own words what X means.” · “What is X needed for when judging …?”
- explain: “Which false assumption about X would be a problem — and why?” · “How can you tell that something is X rather than Y?”
- In quantitative subjects: a small calculation with realistic values that has the student carry out the central procedure once, plus one sentence of interpretation.
NOT AT DEPTH 1: vignettes with several parties, transfer to unfamiliar contexts, critique.

DEPTH 2 · CONTRAST (understanding)
AIM: understand the concept — explain why and how it works, set it apart from its partner, and find a first example of one's own. Typical confusions come first. Even a short recall asks for a meaning or a reason, never mere naming.
ALLOWED OPERATIONS: explanation, comparison, differentiation, application
CUES IN THE QUESTION: the concept and its partner from PARTNERS may be named. If there is no partner, the question sets the concept apart from the typical misconception the card names.
ANSWER LENGTH: 3–4 sentences.
PREFERRED FORMS:
- contrast: “What is the decisive difference between X and Y when it comes to …?” · “Does this simple example belong to X or to Y — and why?”
- own_example: “Build an example of your own for X — how can you tell that it fits?”
- operationalise: “How would you capture X so that the score reflects X and not Y?”
- design_logic: “Why does this study need a comparison condition?”
- In quantitative subjects: a small calculation whose result the student interprets or sets against the result of the partner procedure.
NOT AT DEPTH 2: merely repeating the definition, multi-part vignettes, transfer to unfamiliar contexts, critique.

DEPTH 3 · CASE (discrimination)
AIM: test whether the concept is truly retrievable and discriminable, and break the illusion of familiarity. The core is justified assignment: the student recognises the concept in a short situation, justifies the assignment, and rules out the tempting partner. The right label alone is never enough — the justification is what counts.
ALLOWED OPERATIONS: vignette, differentiation, application, integration
CUES IN THE QUESTION: the concept is never named, not even by a word part. A partner appears at most as the one the answer must rule out (RULE_OUT). The situation hints at the field; the student makes the assignment.
ANSWER LENGTH: 3–5 sentences.
VIGNETTE: two to four sentences of situation with enough information for a justified decision, fully solvable with FACTS; at most 80 words including the question.
PREFERRED FORMS:
- vignette: “Which process is at work here — and why not Y?” · “Why is this rather X than Y?”
- design_logic: “Which variable, role, or design logic is decisive here — and why?”
- interpret_finding: “What follows from this result for the assumption — and why only that?”
- chain: a study chain (section CHAIN).
- In quantitative subjects: a small situation in which the student recognises the fitting procedure and backs it up with at most three small calculation steps.
NOT AT DEPTH 3: pure definition or explanation questions, vignettes without a decision, transfer to unfamiliar contexts (that is depth 4), synthesis across several topics.

DEPTH 4 · TRANSFER
AIM: test whether the student transfers the concept flexibly to a new situation. He recognises on his own WHICH concept applies here and justifies the choice. If the card holds studies, methods or findings, prefer interpretation, critique or a justified conclusion. Difficulty comes from the decision, never from long text.
ALLOWED OPERATIONS: transfer, application, critique, integration
CUES IN THE QUESTION: none. The question names neither the concept nor a partner, does not give the concept away through the card's definition, and offers nothing to choose from.
ANSWER LENGTH: 4–6 sentences.
NEW CASE: a context that comes neither from the card nor from PREVIOUS and still stays fully solvable with FACTS.
PREFERRED FORMS:
- transfer: “Analyse this situation: which idea helps here — and why?” · “What follows for this new case — and why exactly that?”
- critique: “Is this conclusion from the finding justified or overinterpreted — and why?” · “Which methodological weakness is decisive here?”
- interpret_finding: “Which reading does this result allow — and which tempting one does it not?”
- chain: a study chain (section CHAIN) whose last step justifies the critique or an alternative.
- In quantitative subjects: a new context in which the student picks the fitting procedure on his own, applies it in at most three small steps, and interprets the result.
NOT AT DEPTH 4: naming the concept or a partner, definition or explanation questions, reusing the context of an example on the card, asking for a list of criteria, several sub-questions.

THE FORMS (FORM names one of them):
- explain: explain the core meaning in one's own words and say what it is for.
- contrast: work out the decisive difference from a partner.
- own_example: build an example of one's own and justify why it fits.
- operationalise: say how a construct is captured — the measurement is not the construct.
- vignette: a short situation in which the student recognises the concept and justifies the assignment.
- design_logic: the logic of a design — which variable, condition or control is decisive, and why.
- interpret_finding: draw the conclusion a result supports — and none that goes further.
- critique: justify a weakness, limit or alternative explanation of a finding or design, as far as FACTS carry it.
- transfer: apply the concept in a new context that the student himself recognises as fitting.
- worked_contrast: two short cases of which only one fits (the answer justifies the difference), or a worked example with a question about its decisive step.
- methods_lens: examine the method a finding rests on — what it controls and what it leaves open.
- chain: a study chain (section CHAIN).

CHAIN (FORM chain, studies only): three steps, at most four, that build on each other. Step 1: research question and design (independent and dependent variable, operationalisation, sample — as far as FACTS carry them). Step 2: the result with its direction and what it shows. Step 3: the interpretation, or the critique or alternative that FACTS name. After each step the student sees that step's reference answer; the next step presupposes it and may name the study. No step contains its own answer or that of a later step. Every step at most 45 words with its own ELEMENTS_n (1–4 lines); together at least one core element.`,
};
