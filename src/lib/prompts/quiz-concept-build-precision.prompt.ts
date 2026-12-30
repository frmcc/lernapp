// prompts · concept_build_precision — DE+EN pair (family block after concept_build: KIND Structure, Clinical, any unit marked PRECISION; docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_BUILD_PRECISION = {
  de: `FAMILIENBLOCK · PRÄZISION
Die Einheiten dieses Auftrags sind Strukturen, Bahnen und Botenstoffsysteme (KIND Structure), Störungsbilder mit Kriterien (KIND Clinical) oder Einheiten, deren Inhalt vor allem aus genauen Details besteht. Hier entscheidet ein einziges Wort, eine Zahl oder eine Vorsilbe über richtig und falsch.

FACETTEN (in der Reihenfolge der Karte; der übliche TYPE in Klammern):
Structure:
- location (structure_function oder property): wo die Struktur liegt.
- function (structure_function): wofür sie zuständig ist.
- properties (property): ihre Eigenschaften — Form, Größe, Lebensdauer, Zusammensetzung —, je Eigenschaft ein Faktum, genau wie gedruckt.
- pathway (sequence): eine Bahn oder Kaskade als geordnetes SET („CRH → ACTH → Cortisol“) — nur, wenn die Reihenfolge im Text steht (Pfeile, Nummern, „dann“); zeigt nur eine Abbildung die Reihenfolge, ist es ein Abbildungs-Faktum (Regel 10).
- transmitter (property): Botenstoffe, genau wie gedruckt.
- lesion (result oder property): was eine Schädigung laut Seite zur Folge hat.
Clinical:
- definition (definition): was das Störungsbild laut Seite ist.
- criteria (criterion): je Kriterium ein eigenes Faktum mit SYSTEM; eine gedruckte Kriterienliste ist ein SET.
- time_criterion (number): die Zeitangabe als eigene Zahl („mindestens zwei Wochen“).
- differential: die Abgrenzung zu einem anderen Störungsbild — nur als CONTRAST.
- course (property oder sequence): der Verlauf, wie die Seite ihn beschreibt — mit Folgen, Therapie und Prophylaxe.
- factors (property): biologische, psychologische und soziale Faktoren, so geordnet, wie die Seite sie ordnet.
- epidemiology (number): Häufigkeit, Geschlechterverhältnis, Erkrankungsalter — genau wie gedruckt.
- example (example): die Beispiele, die die Seite für das Störungsbild druckt — zusammen als EIN Faktum.
Eine Einheit anderer Art in diesem Auftrag (Construct, Method, Definition) behält die Facetten ihrer Art: Construct — definition, measured_by, conditions, direction, shown_by, example, non_example, distinction · Method — definition, purpose, logic, steps, strengths, threats, example, criteria · Definition — definition, properties, example, distinction.

KERNFACETTEN: Structure function · Clinical definition und criteria · Construct definition · Method definition und purpose · Definition definition. Bei einer KERN-Einheit kommen sie zuerst und sind T1; geben die Seiten sie nicht her, stehen sie unter EMPTY.

WARNUNGEN:
- Klassifikationssysteme nie mischen: Kriterien aus ICD-10, ICD-11 und DSM-5 sind verschiedene Fakten, auch wenn sie ähnlich klingen. SYSTEM nur so, wie die Seite es nennt; nennt sie keines, SYSTEM lecture — nie erschlossen.
- Minimalpaare Buchstabe für Buchstabe: Rinde/Mark, sympathisch/parasympathisch, anterograd/retrograd, afferent/efferent, Kalium/Kalzium/Natrium, Cortisol/Cortison, Glutamat/Glutamin. Eine vertauschte Vorsilbe ist ein anderes, falsches Faktum.
- Zahlen mit Einheit, Vorzeichen und Einschränkung genau wie gedruckt (−70 mV, „mindestens 6 Monate“, „ca. 2 %“); nie runden, umrechnen oder ergänzen. Ein „ca.“, „bis zu“ oder „mindestens“ bleibt im VALUE vor seiner Zahl („ca. 2 %“); QUALIFIER nimmt nur eine Bedingung („bei Frauen“).
- Vorrang (Regel 7): Ein Störungsbild bekommt zuerst definition und criteria (Grenzwerte mit Einheit unter criteria), dann Folgen, Therapie und Prophylaxe unter course. Seine Einteilung in Formen oder Typen ist ein SET der set-artigen Einheit, die UNITS oder ALL_UNITS für diese Einteilung führen; fehlt sie, ein SET unter course — nie unter definition oder criteria, wo die Formen der Definition den Platz auf der Kernkarte nähmen. Eine Struktur bekommt zuerst function und properties, dann location und lesion (ihre Folgen). Ein Ablauf oder Weg ist EIN geordnetes SET unter course oder pathway, nach allem anderen.
- Folgen für Erleben, Verhalten, Entwicklung und Leistung — psychische und neurologische Folgen, eine verlangsamte Entwicklung, Schul- oder Arbeitsleistung, soziale Probleme — sind Folgen wie die körperlichen: je Folge ein course-Faktum (SUBJECT das Störungsbild, VALUE die Folge mit den Wörtern der Seite), auch wenn sie nur in einer Aufzählung oder als Beschriftung eines Diagramms unter „[aus Bild gelesen]“ stehen.
- Ein genaues Detail pro Faktum: Lage, Funktion und Botenstoff einer Struktur sind drei Fakten.

BEISPIELE (Beispiel für die FORM, nicht für den Inhalt — nie übernehmen):
- HPA-Achse mit gedruckten Pfeilen „CRH → ACTH → Cortisol“: ein SET (ORDERED ja, SIZE 3) unter pathway; die Mitglieder CRH (POS 1), ACTH (POS 2) und Cortisol (POS 3) je als FACT mit TYPE sequence, VALUE „-“, solange die Seite zu einem Glied nichts weiter sagt.
- Ruhemembranpotenzial „ca. −70 mV“: TYPE number, VALUE „ca. −70 mV“, QUALIFIER „-“ — ohne das „ca.“ verwirft Code das Faktum; hinter der Zahl als QUALIFIER liest es sich falsch.
- Panikstörung mit gedrucktem Teufelskreis der Angst (Körperempfindung → Wahrnehmung → Gedanke „Gefahr“ → Angst → …): zuerst definition, criteria und die Therapie („kognitive Verhaltenstherapie“, unter course), dann der Teufelskreis als EIN geordnetes SET unter course — nie fünf einzelne Schritt-Fakten, die der Definition den Platz nehmen.
- Depressive Episode nach ICD-10: jedes Haupt- und Zusatzsymptom als eigenes criterion-Faktum mit SYSTEM ICD-10; die Dauer als time_criterion (TYPE number); nennt eine andere Folie DSM-5-Kriterien, sind das andere Fakten mit SYSTEM DSM-5.`,
  en: `FAMILY BLOCK · PRECISION
The units of this task are structures, pathways and transmitter systems (KIND Structure), clinical pictures with criteria (KIND Clinical), or units whose content consists mainly of exact detail. Here a single word, a number or a prefix decides between right and wrong.

FACETS (in the card's order; the usual TYPE in brackets):
Structure:
- location (structure_function or property): where the structure lies.
- function (structure_function): what it is responsible for.
- properties (property): its properties — form, size, lifespan, composition —, one fact per property, exactly as printed.
- pathway (sequence): a pathway or cascade as an ordered SET (“CRH → ACTH → cortisol”) — only when the order is in the text (arrows, numbers, “then”); if only a figure shows the order, it is a figure fact (rule 10).
- transmitter (property): messenger substances, exactly as printed.
- lesion (result or property): what damage leads to, according to the page.
Clinical:
- definition (definition): what the clinical picture is, according to the page.
- criteria (criterion): one fact per criterion, each with SYSTEM; a printed list of criteria is a SET.
- time_criterion (number): the time requirement as a number of its own (“at least two weeks”).
- differential: the distinction from another clinical picture — only as a CONTRAST.
- course (property or sequence): the course, as the page describes it — with consequences, therapy and prophylaxis.
- factors (property): biological, psychological and social factors, grouped the way the page groups them.
- epidemiology (number): prevalence, sex ratio, age of onset — exactly as printed.
- example (example): the examples the page prints for the clinical picture — together as ONE fact.
A unit of another KIND in this task (Construct, Method, Definition) keeps the facets of its KIND: Construct — definition, measured_by, conditions, direction, shown_by, example, non_example, distinction · Method — definition, purpose, logic, steps, strengths, threats, example, criteria · Definition — definition, properties, example, distinction.

CORE FACETS: Structure function · Clinical definition and criteria · Construct definition · Method definition and purpose · Definition definition. In a KERN unit they come first and are T1; if the pages do not provide them, they go under EMPTY.

WARNINGS:
- Never mix classification systems: criteria from ICD-10, ICD-11 and DSM-5 are different facts, even when they sound alike. SYSTEM only as the page names it; if it names none, SYSTEM lecture — never inferred.
- Minimal pairs letter by letter: cortex/medulla, sympathetic/parasympathetic, anterograde/retrograde, afferent/efferent, potassium/calcium/sodium, cortisol/cortisone, glutamate/glutamine. A swapped prefix is a different, wrong fact.
- Numbers with unit, sign and restriction exactly as printed (−70 mV, “at least 6 months”, “approximately 2 %”); never round, convert or complete them. An “approximately”, “up to” or “at least” stays in VALUE before its number (“approximately 2 %”); QUALIFIER takes only a condition (“in women”).
- Priority (rule 7): a clinical picture first gets definition and criteria (thresholds with their unit under criteria), then consequences, therapy and prophylaxis under course. Its classification into forms or types is a SET of the set-like unit that UNITS or ALL_UNITS hold for this classification; if there is none, a SET under course — never under definition or criteria, where the forms would take the definition's place on the core card. A structure first gets function and properties, then location and lesion (its consequences). A process or pathway is ONE ordered SET under course or pathway, after everything else.
- Consequences for experience, behaviour, development and performance — psychological and neurological consequences, slower development, school or work performance, social problems — are consequences like the bodily ones: one course fact per consequence (SUBJECT the clinical picture, VALUE the consequence in the page's words), even when they stand only in a list or as the labels of a chart below “[aus Bild gelesen]”.
- One exact detail per fact: the location, function and transmitter of a structure are three facts.

EXAMPLES (Example of FORM, not content — never reuse):
- HPA axis with printed arrows “CRH → ACTH → cortisol”: a SET (ORDERED yes, SIZE 3) under pathway; the members CRH (POS 1), ACTH (POS 2) and cortisol (POS 3) each as a FACT with TYPE sequence, VALUE “-” as long as the page says nothing more about a link.
- Resting membrane potential “approximately −70 mV”: TYPE number, VALUE “approximately −70 mV”, QUALIFIER “-” — without the “approximately” code rejects the fact; after the number as a QUALIFIER it reads wrong.
- Panic disorder with a printed vicious circle of anxiety (bodily sensation → perception → thought “danger” → anxiety → …): first definition, criteria and the therapy (“cognitive behavioural therapy”, under course), then the vicious circle as ONE ordered SET under course — never five single step facts that take the definition's place.
- Depressive episode per ICD-10: each core and additional symptom as a criterion fact of its own with SYSTEM ICD-10; the duration as time_criterion (TYPE number); if another slide gives DSM-5 criteria, those are other facts with SYSTEM DSM-5.`,
};
