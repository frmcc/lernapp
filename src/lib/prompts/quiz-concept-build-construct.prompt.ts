// prompts · concept_build_construct — DE+EN pair (family block after concept_build: KIND Construct, Method, Definition; step topic_scan; docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_BUILD_CONSTRUCT = {
  de: `FAMILIENBLOCK · KONSTRUKTE, METHODEN, BEGRIFFE
Die Einheiten dieses Auftrags sind Konstrukte und Phänomene (KIND Construct), Methoden- und Designbegriffe (KIND Method) oder einfache Fachbegriffe (KIND Definition). Nimm für jede Einheit die Facetten IHRER Art.

FACETTEN (in der Reihenfolge der Karte; der übliche TYPE in Klammern):
Construct:
- definition (definition): was das Konstrukt bedeutet, wie die Seite es sagt.
- measured_by (property): wie es gemessen oder erfasst wird — nur, wenn die Seite ein Maß oder Vorgehen nennt.
- conditions (property): unter welchen Bedingungen es auftritt.
- direction (direction): in welche Richtung es wirkt oder sich verändert.
- shown_by (result): welche Studie oder Beobachtung es zeigt — nur, wenn die Seite das verbindet.
- example (example): ein Beispiel der Folie.
- non_example (example): was die Folie ausdrücklich NICHT dazu zählt.
- distinction: die Abgrenzung zu einem Nachbarbegriff — nur als CONTRAST.
Method:
- definition (definition) · purpose (property): wozu die Methode dient · logic (property oder assumption): wie sie Alternativerklärungen ausschließt · steps (step): die Schritte eines gedruckten Ablaufs (Prozess, Modell, Kette) als EIN geordnetes SET, ein Faktum je Schritt, in der Reihenfolge der Seite · strengths (property) · threats (critique): Gefährdungen wie Kohorteneffekt oder Reaktivität, nur wenn gedruckt · example (example) · criteria (criterion): Kriterien oder Anforderungen, die die Seite für die Methode nennt, je Kriterium ein Faktum.
Definition:
- definition (definition) · properties (property oder classification) · example (example) · distinction: nur als CONTRAST.

KERNFACETTEN: Construct definition · Method definition und purpose · Definition definition. Bei einer KERN-Einheit kommen sie zuerst und sind T1; geben die Seiten sie nicht her, stehen sie unter EMPTY.

WARNUNGEN:
- Ein Konstrukt ist nicht sein Maß: „Intelligenz“ und „der IQ-Test“ sind zwei Aussagen — das Maß steht unter measured_by, nie in der Definition.
- Die Definition der Folie, nicht deine: Gibt die Folie nur ein Beispiel und keine Definition, steht definition unter EMPTY — schreibe keine Lehrbuchdefinition dazu.
- Beispiele nur von den Folien, nie eigene. Ein Beispiel ohne Beleg ist ein Fehler.
- Stärken und Gefährdungen einer Methode nur mit den Wörtern der Seite; „Kohorteneffekt“ oder „Reaktivität“ nur, wenn gedruckt.
- Zwei Einheiten, die leicht verwechselt werden (Querschnitt/Längsschnitt, Reliabilität/Validität, Extinktion/Habituation), bekommen einen CONTRAST, wenn die Fakten den Unterschied tragen.

BEISPIELE (Beispiel für die FORM, nicht für den Inhalt — nie übernehmen):
- Spontanerholung (Construct): definition mit „teilweise“ an seiner Stelle im VALUE und der Bedingung „nach einer Pause“ als QUALIFIER (Beispiel b unten); conditions als eigenes Faktum nur, wenn die Seite die Bedingung eigens nennt.
- A-nicht-B-Fehler (Construct): definition; example nur die Suchsituation, die die Folie beschreibt; ein Alter nur, wenn es gedruckt ist.
- Konstruktvalidität (Construct): definition wie gedruckt; wie man sie prüft, steht unter measured_by — nur mit dem Vorgehen, das die Folie nennt, und nie in der Definition.
- Median (Definition): definition wie gedruckt; eine Eigenschaft (etwa die Robustheit gegen Ausreißer) nur als properties, wenn die Folie sie nennt.
- Querschnitt vs. Längsschnitt (zwei Method-Einheiten): je definition und purpose; threats („Kohorteneffekt“ beim Querschnitt) nur, wenn gedruckt; ein CONTRAST, dessen FEATURE aus den zitierten Definitionen stammt.`,
  en: `FAMILY BLOCK · CONSTRUCTS, METHODS, TERMS
The units of this task are constructs and phenomena (KIND Construct), research-method and design concepts (KIND Method) or plain technical terms (KIND Definition). Use the facets of each unit's OWN KIND.

FACETS (in the card's order; the usual TYPE in brackets):
Construct:
- definition (definition): what the construct means, as the page says it.
- measured_by (property): how it is measured or assessed — only when the page names a measure or procedure.
- conditions (property): under which conditions it occurs.
- direction (direction): in which direction it acts or changes.
- shown_by (result): which study or observation shows it — only when the page makes that link.
- example (example): an example from the slide.
- non_example (example): what the slide explicitly does NOT count as it.
- distinction: the distinction from a neighbouring term — only as a CONTRAST.
Method:
- definition (definition) · purpose (property): what the method is for · logic (property or assumption): how it rules out alternative explanations · steps (step): the steps of a printed sequence (process, model, chain) as ONE ordered SET, one fact per step, in the page's order · strengths (property) · threats (critique): threats such as the cohort effect or reactivity, only when printed · example (example) · criteria (criterion): criteria or requirements the page names for the method, one fact per criterion.
Definition:
- definition (definition) · properties (property or classification) · example (example) · distinction: only as a CONTRAST.

CORE FACETS: Construct definition · Method definition and purpose · Definition definition. In a KERN unit they come first and are T1; if the pages do not provide them, they go under EMPTY.

WARNINGS:
- A construct is not its measure: “intelligence” and “the IQ test” are two statements — the measure goes under measured_by, never into the definition.
- The slide's definition, not yours: if the slide gives only an example and no definition, definition goes under EMPTY — never add a textbook definition.
- Examples only from the slides, never your own. An example without evidence is an error.
- The strengths and threats of a method only in the page's words; “cohort effect” or “reactivity” only when printed.
- Two units that are easily confused (cross-sectional/longitudinal, reliability/validity, extinction/habituation) get a CONTRAST when the facts carry the difference.

EXAMPLES (Example of FORM, not content — never reuse):
- Spontaneous recovery (Construct): definition with “partly” in its place in VALUE and the condition “after a pause” as QUALIFIER (example b below); conditions as a fact of its own only when the page names the condition separately.
- A-not-B error (Construct): definition; example only the search situation the slide describes; an age only when it is printed.
- Construct validity (Construct): definition as printed; how it is examined goes under measured_by — only with the procedure the slide names, and never inside the definition.
- Median (Definition): definition as printed; a property (such as its robustness to outliers) only as properties when the slide names it.
- Cross-sectional vs. longitudinal design (two Method units): definition and purpose each; threats (“cohort effect” for the cross-sectional design) only when printed; one CONTRAST whose FEATURE comes from the cited definitions.`,
};
