/**
 * The Konzept-Lernen team engine's flow-map nodes of the module graph (P15) — his merge tap, the card
 * reviser and the code that applies a merge, then the week run: `plan_week`, the cross-module linker
 * and the integration author; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-sheet.ts` (book D32): `./concept-team-flow.ts` holds the
 * types, the prompt ids and the phases and joins this list after the night's authors into
 * `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt literals — the client-half pin of
 * `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. All six are built:
 * the team registry runs `reviser`, `author_integration` and `plan_week`
 * (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`), `resolve` applies a merge
 * (`src/lib/concepts/concept-merge-apply.ts › applyMerge`), the route `POST /api/concepts/graph`
 * takes his tap and the week run starts on Saturdays (`concept-team-dag.ts › weekStart`).
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Schedule: a merge (his tap → the reviser → code), then the week's integration items. */
export const CONCEPT_TEAM_GRAPH_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_merge_tap",
    phase: "schedule",
    kind: "student",
    title: { de: "Zusammenführen oder getrennt lassen", en: "Merge or keep apart" },
    tagline: {
      de: "Abgeschaltet: doppelte Karten führt die Nacht selbst zusammen",
      en: "Switched off: the night merges duplicate cards itself",
    },
    detail: {
      de: "Abgeschaltet seit dem 20. Oktober 2026: Es gibt keine Vorschläge, keine Zeile im Tagesplan und keinen Bereich „Zusammenhänge“ mehr. Greift eine spätere Vorlesung ein Konzept wieder auf, das du schon lernst, führt die Nacht die beiden Karten selbst zusammen — aber nur, wenn Code sie am Namen als dasselbe Konzept erkennt. Eine Vorlesung, die ein Konzept nur ausbaut, bleibt eine eigene Karte.",
      en: "Switched off since 20 October 2026: there are no proposals, no line in the day plan and no “Zusammenhänge” section any more. When a later lecture takes up a concept you already study again, the night merges the two cards itself — but only when code recognises them by name as the same concept. A lecture that only extends a concept stays a card of its own.",
    },
    inputs: [{ de: "Ein Vorschlag: dasselbe Konzept oder baut es aus", en: "A proposal: the same concept, or extends it" }],
    outputs: [
      { de: "Ein Zusammenführ-Auftrag im Hintergrund", en: "A merge order in the background" },
      { de: "Oder ein endgültiges Nein", en: "Or a final no" },
    ],
    built: true,
  },
  {
    id: "team_reviser",
    phase: "schedule",
    kind: "llm",
    role: "reviser",
    stepKey: "blueprint",
    meterLabel: "concept_team_reviser",
    promptIds: ["concept_revise", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "ein Aufruf je Zusammenführung; über 60 Fakten zusammen zwei Aufrufe mit je höchstens 30 neuen",
      en: "one call per merge; above 60 facts together two calls of at most 30 new ones each",
    },
    title: { de: "Karten-Überarbeiter", en: "Card reviser" },
    tagline: {
      de: "Vergleicht die Fakten der späteren Vorlesung mit der Karte, die du lernst",
      en: "Compares the later lecture's facts with the card you study",
    },
    detail: {
      de: "Bekommt die ältere Karte mit ihren Fakten, die Fakten der späteren Vorlesung und die Paare, die Code schon als Wiederholung erkannt hat. Er meldet nur, wo diese Entscheidung nicht reicht: ein neuer Fakt, der einen alten genauer fasst; zwei Angaben, die sich widersprechen; ein Paar, das Code für gleich hielt und das sich doch unterscheidet.\n\nWas er nicht meldet, entscheidet Code. Kommt auch nach den Wiederholungen keine Antwort im Format, bleibt die Zusammenführung angenommen und die Nacht versucht es erneut — nichts ist bis dahin verschoben.",
      en: "Gets the older card with its facts, the later lecture's facts and the pairs code has already recognised as repeats. It reports only where that decision is not enough: a new fact that states an old one more precisely; two statements that contradict each other; a pair code took for equal that differs after all.\n\nWhat it does not report, code decides. If no reply in the format comes even after the retries, the merge stays accepted and the night tries again — nothing has moved until then.",
    },
    inputs: [
      { de: "Die ältere Karte mit ihren Fakten", en: "The older card with its facts" },
      { de: "Die Fakten der späteren Vorlesung", en: "The later lecture's facts" },
      { de: "Die Wiederholungen, die Code erkannt hat", en: "The repeats code recognised" },
    ],
    outputs: [{ de: "Präzisierungen, Widersprüche und Unterschiede", en: "Refinements, conflicts and differences" }],
    built: true,
  },
  {
    id: "team_merge_apply",
    phase: "schedule",
    kind: "system",
    role: "resolve",
    title: { de: "Zusammenführung anwenden", en: "Applying a merge" },
    tagline: {
      de: "Code legt die Karten zusammen — eine neue Kartenfassung, beide Daten jeder Einheit unverändert",
      en: "Code joins the cards — a new card revision, both dates of every unit unchanged",
    },
    detail: {
      de: "Kein KI-Schritt. Code entscheidet über alle Fakten der älteren Karte, was neu ist und was Wiederholung, und nimmt die Meldungen des Überarbeiters dazu: Ein genauerer Fakt ersetzt den alten, ein Widerspruch zeigt dir beide Seiten, bis du wählst, eine Wiederholung bleibt weg. Die Fakten der späteren Vorlesung behalten ihre Vorlesung und Seite.\n\nDann zieht alles auf die ältere Karte um: Lerneinheiten mit ihrem Gedächtnis und ohne neues Datum, Fragen samt Antworten, ein Rechenverfahren — es geht im vorhandenen auf —, die Kern-Markierung, wenn die ältere Karte keine hat, und die übrigen Kanten. Eine laufende Probeklausur bleibt unberührt. Daraus wird genau eine neue Kartenfassung. Bricht der Lauf mittendrin ab, setzt der Nachtlauf dort fort; schlägt er zweimal fehl, kommt der Vorschlag zurück.",
      en: "Not an AI step. Over all facts of the older card code decides what is new and what repeats, and adds the reviser's reports: a more precise fact replaces the old one, a conflict shows you both sides until you choose, a repeat stays out. The later lecture's facts keep their lecture and page.\n\nThen everything moves onto the older card: study units with their memory and no new date, questions with their answers, a calculation procedure — it folds into the existing one —, the Kern mark when the older card has none, and the other edges. A mock exam in progress stays untouched. All of it becomes exactly one new card revision. If the run breaks off midway, the night run resumes there; if it fails twice, the proposal comes back.",
    },
    inputs: [
      { de: "Die Meldungen des Überarbeiters", en: "The reviser's reports" },
      { de: "Beide Karten, ihre Fakten, Fragen und Einheiten", en: "Both cards, their facts, questions and units" },
    ],
    outputs: [
      { de: "Eine Karte in neuer Fassung", en: "One card in a new revision" },
      { de: "Widersprüche zum Entscheiden im Tagesplan", en: "Conflicts to decide in the day plan" },
    ],
    built: true,
  },
  {
    id: "team_plan_week",
    phase: "schedule",
    kind: "system",
    role: "plan_week",
    title: { de: "Wochenplan", en: "The week plan" },
    tagline: {
      de: "Abgeschaltet: kein Wochenlauf, keine Verknüpfungsfragen mehr",
      en: "Switched off: no week run, no integration questions any more",
    },
    detail: {
      de: "Abgeschaltet seit dem 20. Oktober 2026: Code legt keinen Wochenlauf mehr an, also auch keinen Verknüpfer über Module und keine Verknüpfungsfragen. So lief er vorher: Kein KI-Schritt. Der Wochenlauf begann samstags ab 2 Uhr. Zuerst zieht Code Verknüpfungsfragen zurück, die niemand beantwortet hat: Jede bleibt für ihren Samstag und einmal für den nächsten, dann ist sie weg. Ist der Samstag ein Lerntag, wählt Code der Reihe nach bis zu zwei Module mit gebauten Karten und einer brauchbaren Kante — je Modulkürzel eines, keines in den letzten sieben Tagen vor seiner Klausur.\n\nJe Modul stellt Code einen Verknüpfer über die anderen Module ein und danach einen Autor für bis zu zwei Fragen. Diese Fragen kommen nie in eine Probeklausur und heben die Tiefe einer einzelnen Karte nicht an; beantwortet wiederholen sie die Kern-Einheiten, die sie verbinden.",
      en: "Switched off since 20 October 2026: code creates no week run any more, so no linker across modules and no integration questions. This is how it ran before: not an AI step. The week run started on Saturdays from 2 a.m. First code retires integration questions nobody answered: each stays for its Saturday and once for the next, then it is gone. If the Saturday is a study day, code picks in turn up to two modules with built cards and a usable edge — one per module code, none in the last seven days before its exam.\n\nPer module code queues a linker across the other modules, then an author for up to two questions. These questions never go into a mock exam and never raise a single card's depth; answered, they review the Kern units they connect.",
    },
    inputs: [
      { de: "Deine Module, ihre Kanten und Klausurtermine", en: "Your modules, their edges and exam dates" },
      { de: "Die offenen Verknüpfungsfragen", en: "The open integration questions" },
    ],
    outputs: [{ de: "Je Modul ein Verknüpfer- und ein Autor-Auftrag", en: "Per module a linker and an author order" }],
    built: true,
  },
  {
    id: "team_link_cross",
    phase: "schedule",
    kind: "llm",
    role: "linker",
    stepKey: "blueprint",
    meterLabel: "concept_team_linker",
    promptIds: ["concept_link", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "ein Aufruf je gewähltem Modul, nur wenn andere Module passende Karten haben",
      en: "one call per chosen module, only when other modules hold fitting cards",
    },
    title: { de: "Verknüpfer über Module", en: "Cross-module linker" },
    tagline: {
      de: "Kanten von den Karten des Moduls zu denen anderer Module",
      en: "Edges from the module's cards to those of other modules",
    },
    detail: {
      de: "Abgeschaltet seit dem 20. Oktober 2026 (kein Wochenlauf mehr). Derselbe Verknüpfer wie beim Upload, diesmal über die Modulgrenze: Er bekommt die gebauten Karten des Moduls, Kern zuerst, und als Kandidaten nur gebaute Karten anderer Module — nie das eigene Modul. Code prüft jede Kante wie beim Upload; scheitert der Aufruf, schreibt der Autor mit den Kanten, die es schon gibt.",
      en: "Switched off since 20 October 2026 (no week run any more). The same linker as at upload, this time across the module boundary: it gets the module's built cards, Kern first, and as candidates only built cards of other modules — never the module itself. Code checks every edge as at upload; if the call fails, the author writes with the edges that already exist.",
    },
    inputs: [
      { de: "Die gebauten Karten des Moduls", en: "The module's built cards" },
      { de: "Kandidaten aus anderen Modulen", en: "Candidates from other modules" },
    ],
    outputs: [{ de: "Neue Kanten zwischen Modulen", en: "New edges between modules" }],
    built: true,
  },
  {
    id: "team_integration",
    phase: "schedule",
    kind: "llm",
    role: "author_integration",
    stepKey: "next_quiz",
    meterLabel: "concept_team_integration",
    promptIds: ["concept_integrator", "concept_kind_forms", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "ein Aufruf je gewähltem Modul, für bis zu zwei Fragen",
      en: "one call per chosen module, for up to two questions",
    },
    title: { de: "Autor für Verknüpfungsfragen", en: "Integration author" },
    tagline: {
      de: "Fragen, die zwei verbundene Konzepte zugleich brauchen",
      en: "Questions that need two connected concepts at once",
    },
    detail: {
      de: "Abgeschaltet seit dem 20. Oktober 2026 (kein Wochenlauf mehr). Bekommt die Kanten des Moduls — bestätigte zuerst, unbestätigte Erklärungs- und Beleg-Kanten danach —, die Karten ihrer Enden und die letzten Verknüpfungsfragen. Daraus schreibt er Fragen in vorgegebenen Formen: zwei Theorien gegeneinander, eine Kette von der Studie zur Theorie, eine Methode auf ein Konzept angewandt, ein Versuchsplan, ein kurzer Fall, eine Gesamtschau, bei offenem Klausurformat eine Langantwort mit Bewertungsraster.\n\nCode prüft jede Frage, bevor die blinde Frageprüfung sie sieht: ihr Paar, ihre Knoten, die zitierten Fakten, die Teile der Antwort. Was durchkommt, gilt für diesen Samstag und den nächsten.",
      en: "Switched off since 20 October 2026 (no week run any more). Gets the module's edges — confirmed ones first, unconfirmed explanation and evidence edges after —, the cards at their ends and the latest integration questions. From these it writes questions in set forms: two theories against each other, a chain from study to theory, a method applied to a concept, a study design, a short case, an overall view, with an open exam format a long answer with a marking scheme.\n\nCode checks each question before the blind question check sees it: its pair, its nodes, the cited facts, the parts of the answer. What passes counts for this Saturday and the next.",
    },
    inputs: [
      { de: "Die Kanten des Moduls und die Karten ihrer Enden", en: "The module's edges and the cards at their ends" },
      { de: "Die letzten Verknüpfungsfragen", en: "The latest integration questions" },
    ],
    outputs: [{ de: "Bis zu zwei Verknüpfungsfragen zur Prüfung", en: "Up to two integration questions for checking" }],
    built: true,
  },
];
