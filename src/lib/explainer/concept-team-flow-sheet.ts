/**
 * The Konzept-Lernen team engine's flow-map nodes of an Übungsblatt (P14) — his sheet upload in the
 * library, the procedure author and the code that builds the calculation items; structure only, no
 * prompt text.
 *
 * A stage sibling like `./concept-team-flow-exam.ts` (book D32): `./concept-team-flow.ts` holds the
 * types, the prompt ids and the phases and joins this list right after the upload's fact nodes into
 * `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt literals — the client-half pin of
 * `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. All three are
 * built: the team registry runs `author_procedure` (`src/lib/team/team-registry.ts ›
 * TEAM_ROLE_MODULES`), the route `POST /api/concepts/sheet` starts the run.
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Upload, second door: his Übungsblatt with its Musterlösung → the procedure author → code's items. */
export const CONCEPT_TEAM_SHEET_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_sheet_upload",
    phase: "upload",
    kind: "student",
    title: { de: "Übungsblatt hinzufügen", en: "Adding an exercise sheet" },
    tagline: {
      de: "Ein Übungsblatt mit Musterlösung in die Bibliothek des Moduls",
      en: "An exercise sheet with its model solution into the module's library",
    },
    detail: {
      de: "In der Bibliothek zeigt die Karte eines Moduls „Übungsblatt hinzufügen“, sobald deine Vorlesungen dort ein Rechenverfahren haben. Du wählst das Übungsblatt und seine Musterlösung, je eine PDF- oder Word-Datei. Code liest beide noch in der Anfrage Seite für Seite.\n\nWas nicht gehen kann, lehnt die Anfrage ab, bevor ein Modell gerufen wird: zweimal dieselbe Datei, eine Datei ohne Textebene, zu viele Seiten zusammen, ein Modul ohne Rechenverfahren aus deinen Vorlesungen, ein Blatt, das schon in deiner Bibliothek ist. Sonst läuft der Auftrag im Hintergrund weiter; du kannst ihn stoppen.",
      en: "In the library, a module's card shows “Übungsblatt hinzufügen” once your lectures there hold a calculation procedure. You pick the exercise sheet and its model solution, one PDF or Word file each. Code reads both page by page inside the request.\n\nWhat cannot work, the request refuses before any model is called: the same file twice, a file without a text layer, too many pages together, a module without a procedure from your lectures, a sheet already in your library. Otherwise the order runs on in the background; you can stop it.",
    },
    inputs: [{ de: "Übungsblatt und Musterlösung (PDF oder Word)", en: "Exercise sheet and model solution (PDF or Word)" }],
    outputs: [
      { de: "Beide Dateien Seite für Seite, im Archiv des Moduls", en: "Both files page by page, archived with the module" },
      { de: "Ein Auftrag an den Rechenaufgaben-Autor", en: "One order to the procedure author" },
    ],
    built: true,
  },
  {
    id: "team_procedure",
    phase: "upload",
    kind: "llm",
    role: "author_procedure",
    stepKey: "next_quiz",
    meterLabel: "concept_team_procedure",
    promptIds: ["concept_procedure_author", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "ein Aufruf je Übungsblatt",
      en: "one call per sheet",
    },
    title: { de: "Rechenaufgaben-Autor", en: "Procedure author" },
    tagline: {
      de: "Überträgt jede Teilaufgabe — jede Zahl mit ihrer Fundstelle in der Musterlösung",
      en: "Transfers every sub-task — each number with where the model solution prints it",
    },
    detail: {
      de: "Bekommt Übungsblatt und Musterlösung Seite für Seite und die Rechenverfahren, die deine Vorlesungen des Moduls kennen. Für jede Teilaufgabe mit einer gedruckten Zahl im Ergebnis gibt es die Aufgabenstellung im Wortlaut des Blatts zurück, die Rechenschritte mit ihren Ergebnissen aus der Musterlösung und je die Seite, auf der sie stehen — dazu das passende Verfahren, die gewählte Variante, den Deutungssatz der Lösung und eine Warum-Frage an dich.\n\nDas Modell rechnet nichts selbst nach: Steht eine Zahl nicht so in der Musterlösung, verliert seine Teilaufgabe ihre Aufgaben, das übrige Blatt bleibt.",
      en: "Gets the sheet and the model solution page by page and the procedures your lectures of the module know. For each sub-task with a printed number in its result it returns the statement in the sheet's wording, the calculation steps with their results from the model solution and the page each stands on — plus the matching procedure, the variant chosen, the solution's interpreting sentence and a why-question for you.\n\nThe model recomputes nothing: if a number does not stand like that in the model solution, its sub-task loses its items, the rest of the sheet stays.",
    },
    inputs: [
      { de: "Übungsblatt und Musterlösung, Seite für Seite", en: "Exercise sheet and model solution, page by page" },
      { de: "Die Rechenverfahren deiner Vorlesungen des Moduls", en: "The procedures of your lectures in the module" },
    ],
    outputs: [{ de: "Je Teilaufgabe: Aufgabenstellung, Schritte, Endergebnis — mit Seitenangabe", en: "Per sub-task: statement, steps, final result — with page references" }],
    built: true,
  },
  {
    id: "team_procedure_items",
    phase: "upload",
    kind: "system",
    title: { de: "Rechenaufgaben bauen", en: "Building the calculation items" },
    tagline: {
      de: "Code findet jede Zahl auf ihrer Seite und baut vorgerechnete, lückenhafte und freie Aufgaben",
      en: "Code finds every number on its page and builds worked, faded and full items",
    },
    detail: {
      de: "Kein KI-Schritt. Jede Zahl, die der Autor aus dem Blatt übernimmt, muss dort stehen, jedes Ergebnis wörtlich auf der Seite der Musterlösung, die er angibt; fehlt eine, fällt nur diese Teilaufgabe weg. Aus einer belegten Teilaufgabe entstehen ein vorgerechnetes Beispiel mit allen Schritten, Aufgaben, in denen die letzten Schritte fehlen, und die Aufgabe ganz allein. Nichts, was ein Modell schrieb, erscheint ungeprüft: Blatt und Musterlösung sind die Wahrheit, eine Modellprüfung gibt es hier nicht.\n\nDeine Rechnung bewertet ein Modell gegen die Musterlösung, wohlwollend: Derselbe Wert zählt auch anders geschrieben oder vernünftig gerundet; was Code in deinen Zahlen liest, bekommt es nur als Hinweis, und „Prüfen“ zeigt dir die Zeilen der Musterlösung. Wie oft du übst, entscheidet das Gedächtnis des Rechenverfahrens: erst vorgerechnet, dann mit Lücken, dann frei — ein Fehler führt einen Schritt zurück, nie unter die Lücken, wenn du sie schon erreicht hast. Eine Wiederholung nimmt lieber eine Teilaufgabe, die du zwei Wochen nicht gesehen hast; eine nie gezeigte freie Aufgabe kann einen Rechen- oder Output-Platz einer Probeklausur füllen.",
      en: "Not an AI step. Every number the author takes from the sheet must stand there, every result verbatim on the model-solution page it cites; if one is missing, only that sub-task drops out. A sub-task that checks out becomes a worked example with all steps, items with the last steps hidden, and the task entirely on its own. Nothing a model wrote appears unchecked: sheet and model solution are the truth, there is no model check here.\n\nA model grades your calculation against the model solution, leniently: the same value counts in another notation or reasonably rounded too; what code reads in your numbers it gets only as a hint, and “Prüfen” shows you the model solution's lines. How often you practise is the procedure's memory dial: worked first, then faded, then full — a miss steps back one, never below faded once you reached it. A re-solve prefers a sub-task you have not seen for two weeks; a never-shown full item can fill a calculation or output slot of a mock exam.",
    },
    inputs: [
      { de: "Die Teilaufgaben des Autors", en: "The author's sub-tasks" },
      { de: "Übungsblatt und Musterlösung als Seiten", en: "Sheet and model solution as pages" },
    ],
    outputs: [
      { de: "Rechenaufgaben: vorgerechnet, mit Lücken, frei", en: "Calculation items: worked, faded, full" },
      { de: "Je weggefallener Teilaufgabe ihr Grund", en: "For each dropped sub-task, its reason" },
    ],
    built: true,
  },
];
