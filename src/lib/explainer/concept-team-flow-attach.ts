/**
 * The Konzept-Lernen team engine's flow-map nodes of an attached file (Kontrollfragen or seminar slides, owner 2026-10-27;
 * docs/concepts-attach.md) — attaching a file to a lecture, then two calls (two independent passes, owner B1) that map it
 * onto the lecture's slides and units; and a seminar of the whole module (owner 2026-11-05), the same two calls over every
 * team lecture's units; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-sheet.ts`: `./concept-team-flow.ts` holds the types, the prompt ids and the
 * phases and joins this list after the Übungsblatt's into `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt
 * literals — the client-half pin of `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. No
 * role-less system node: the focus the mapping gives is code inside the reader's reduce and the night. The role is built:
 * the team registry runs it (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`).
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** A lecture's attached file → two mapping calls (its passes). */
export const CONCEPT_TEAM_ATTACH_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_attach_file",
    phase: "upload",
    kind: "student",
    title: { de: "Kontrollfragen oder Seminar anhängen", en: "Attaching check questions or a seminar" },
    tagline: {
      de: "Eine PDF- oder Word-Datei an einer fertigen Vorlesung — aus deinen Dateien oder dem Uni-Portal",
      en: "A PDF or Word file on a finished lecture — from your files or the Uni-Portal",
    },
    detail: {
      de: "Im Überblick einer Vorlesung aus Konzept-Lernen hängst du eine Datei an und sagst, ob sie die Kontrollfragen des Dozenten oder die Folien des Seminars enthält. Code liest ihre Seiten einmal und reiht einen Auftrag mit genau zwei Aufrufen ein — zwei unabhängige Durchgänge derselben Zuordnung; es entsteht keine neue Vorlesung und kein neues Konzept.\n\nSobald die Zuordnung steht, lernst du vor allem, wonach gefragt wird. „Fokus aus“ oder „Entfernen“ bringt deinen Plan zurück, wie er vorher war; deine Antworten bleiben.",
      en: "In a Konzept-Lernen lecture's overview you attach a file and say whether it holds the lecturer's check questions or the seminar's slides. Code reads its pages once and queues one order with exactly two calls — two independent passes of the same mapping; no new lecture and no new concept come of it.\n\nOnce the mapping stands, you mainly study what is asked. “Fokus aus” or “Entfernen” brings your plan back to how it was; your answers stay.",
    },
    inputs: [{ de: "Eine PDF- oder Word-Datei, höchstens 40 Seiten", en: "A PDF or Word file, at most 40 pages" }],
    outputs: [{ de: "Ein Auftrag: zwei Aufrufe je Datei", en: "One order: two calls per file" }],
    built: true,
  },
  {
    id: "team_attach_reader",
    phase: "upload",
    kind: "llm",
    carriesSource: true,
    role: "attach_reader",
    stepKey: "topic_scan",
    meterLabel: "concept_team_attach",
    promptIds: ["concept_attach", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Zwei Aufrufe je angehängter Datei (zwei Durchgänge)", en: "Two calls per attached file (two passes)" },
    title: { de: "Kontrollfragen zuordnen", en: "Mapping the check questions" },
    tagline: {
      de: "Findet zu jeder Frage der Datei die Folien und Einheiten, deren Stoff eine Antwort braucht",
      en: "Finds for every question of the file the slides and units whose material an answer needs",
    },
    detail: {
      de: "Bekommt die Seiten der Datei, die Folien der Vorlesung mit Handles und ihre Einheiten, dazu die Folien von bis zu zwei späteren Vorlesungen des Moduls. Es kopiert jede Frage wörtlich, mit ihren Unterpunkten, und nennt die Folien und Einheiten, die eine gute Antwort braucht — nie die Antwort selbst. Sätze, mit denen die Datei etwas wichtig oder nicht klausurrelevant nennt, gibt es wörtlich weiter.\n\nZwei Durchgänge lesen dieselbe Datei unabhängig (der zweite sieht die Einheiten in umgekehrter Reihenfolge). Code behält je Durchgang nur, was wörtlich in der Datei steht, verwirft unbekannte Handles und eine Folie, die nur die Frage wiederholt, erkennt Übungsfragen selbst und vereinigt dann beide. Erst wenn beide fertig sind, rückt in den Vordergrund, was gefragt wird; scheitert einer, wirkt der andere allein, scheitern beide, ändert sich an deinem Plan nichts.",
      en: "Gets the file's pages, the lecture's slides with handles and its units, plus the slides of up to two later lectures of the module. It copies every question verbatim, with its sub-items, and names the slides and units a good answer needs — never the answer itself. Sentences in which the file calls something important or not exam-relevant it passes on verbatim.\n\nTwo passes read the same file independently (the second sees the units in reverse order). Per pass, code keeps only what stands verbatim in the file, drops unknown handles and a slide that only repeats the question, spots practice questions itself, and then unites both. Only once both are done does what is asked move to the front; if one fails, the other acts alone, if both fail, nothing in your plan changes.",
    },
    inputs: [{ de: "Die Seiten der Datei, die Folien und Einheiten der Vorlesung", en: "The file's pages, the lecture's slides and units" }],
    outputs: [{ de: "Je Frage: ihre Folien und Einheiten; Vordergrund und Hintergrund im Lernplan", en: "Per question: its slides and units; foreground and background in the study plan" }],
    built: true,
  },
  {
    id: "team_seminar_file",
    phase: "upload",
    kind: "student",
    title: { de: "Ein Seminar fürs ganze Modul hochladen", en: "Uploading a seminar for the whole module" },
    tagline: {
      de: "Im Upload-Menü „Seminar“ wählen — gilt für jede Vorlesung des Moduls",
      en: "Pick “Seminar” in the upload menu — it counts for every lecture of the module",
    },
    detail: {
      de: "Seminare üben oft Stoff aus mehreren Vorlesungen und zeigen mit Beispielfragen, wie gut du ihn können sollst. Statt die Datei an eine Vorlesung zu hängen, lädst du sie für das Modul hoch (im Upload-Menü oder in der Bibliothek unter „Seminare“). Code liest ihre Seiten einmal und reiht wieder genau zwei Aufrufe ein; es entsteht weder eine Vorlesung noch ein Konzept.\n\nDas Seminar holt nur nach vorn, was es fragt — nichts rückt seinetwegen in den Hintergrund, denn ein Seminar behandelt nie alles. „Fokus aus“ oder „Entfernen“ stellt den Plan wieder her; deine Antworten bleiben.",
      en: "Seminars often practise material from several lectures and show with example questions how well you should know it. Instead of hanging the file on one lecture, you upload it for the module (in the upload menu or in the library under “Seminars”). Code reads its pages once and again queues exactly two calls; no lecture and no concept come of it.\n\nThe seminar only brings forward what it asks — nothing moves to the background because of it, since a seminar never covers everything. “Fokus aus” or “Entfernen” restores the plan; your answers stay.",
    },
    inputs: [{ de: "Eine PDF- oder Word-Datei, höchstens 40 Seiten, und das Modul", en: "A PDF or Word file, at most 40 pages, and the module" }],
    outputs: [{ de: "Ein Auftrag: zwei Aufrufe je Seminar", en: "One order: two calls per seminar" }],
    built: true,
  },
  {
    id: "team_seminar_reader",
    phase: "upload",
    kind: "llm",
    carriesSource: true,
    role: "attach_reader",
    stepKey: "topic_scan",
    meterLabel: "concept_team_attach",
    promptIds: ["concept_attach_module", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Zwei Aufrufe je Seminar, gleich wie viele Vorlesungen", en: "Two calls per seminar, however many lectures" },
    title: { de: "Ein Seminar dem Modul zuordnen", en: "Mapping a seminar onto the module" },
    tagline: {
      de: "Findet zu jeder Seminarfrage die Konzepte aller Vorlesungen, nach denen sie fragt",
      en: "Finds for every seminar question the concepts of all lectures it asks about",
    },
    detail: {
      de: "Bekommt die Seiten des Seminars, die Liste aller Vorlesungen des Moduls, ihre Einheiten (Konzepte) mit der Nummer ihrer Vorlesung und, soweit Platz ist, eine Übersicht der Folientitel. Die vollen Folien eines ganzen Moduls passen in keinen Aufruf; die Einheiten sind deshalb das Wichtigste, die Folien nur Lesehinweise.\n\nCode prüft wie beim Anhängen: nur Wörtliches bleibt, unbekannte Handles fallen weg, beide Durchgänge werden vereinigt. In den Vordergrund kommen die Einheiten, nach denen eine Frage fragt (nur ohne Einheit die Konzepte ihrer Folien). Kommt danach eine Vorlesung dazu, bietet die Karte „Neu zuordnen“ an.",
      en: "Gets the seminar's pages, the list of all lectures of the module, their units (concepts) with the number of their lecture and, while there is room, an index of the slide titles. The full slides of a whole module fit into no call; the units therefore come first, the slides are only reading pointers.\n\nCode checks as for an attached file: only what is verbatim stays, unknown handles go, both passes are united. The units a question asks about move to the front (only without a unit the concepts of its slides). If a lecture arrives afterwards, the card offers “Neu zuordnen”.",
    },
    inputs: [{ de: "Die Seiten des Seminars, die Einheiten aller Vorlesungen, die Folientitel", en: "The seminar's pages, the units of all lectures, the slide titles" }],
    outputs: [{ de: "Je Frage: ihre Einheiten; nur Vordergrund im Lernplan", en: "Per question: its units; foreground only in the study plan" }],
    built: true,
  },
];
