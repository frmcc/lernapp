/**
 * The Konzept-Lernen team engine's flow-map nodes of the night run (P9) — the night's code planner
 * and the depth and relearn authors it enqueues; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-grading.ts` (book D32): `./concept-team-flow.ts` holds
 * the types, the prompt ids and the phases and joins these lists into `CONCEPT_TEAM_FLOW_NODES` —
 * the planner before P8's closed author (`./concept-team-flow-items.ts`), the authors after it. Same
 * rule as the map: no prompt literals — the client-half pin of `tests/test-concept-flow.ts` reads
 * every `concept-team-flow*.ts` of this folder.
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Schedule: the night run's code planner (before P8's closed author). */
export const CONCEPT_TEAM_NIGHT_PLAN_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_plan_night",
    phase: "schedule",
    kind: "system",
    role: "plan_night",
    title: { de: "Nachtplan", en: "The night plan" },
    tagline: {
      de: "Code plant den nächsten Lerntag und stellt nur ein, was dafür fehlt",
      en: "Code plans the next study day and queues only what it lacks",
    },
    detail: {
      de: "Kein KI-Schritt. Einmal je Lerntag — nachts, oder sobald du deine Lernzeit erreicht hast — liest Code den Plan für morgen: Jede Einheit ohne passende freigegebene Frage wird ein Auftrag (Kurzfragen, geschlossene Fragen, Tiefenfragen), außer ein offener Auftrag oder ein Entwurf in Prüfung deckt sie schon. Dazu kommen genau ein Nachlern-Auftrag und genau ein Stapel Schlüssel-Nachprüfungen je Lerntag, gemeldete oder veraltete Fragen und ein zweiter Versuch für Einheiten, deren Aufbau beim Upload scheiterte.\n\nVorher räumt Code auf: Einheiten, die zu lange auf Wiederholung oder erstes Lernen warten, gehen in die Wiederholung vor der Klausur (der geplante Tag bleibt gespeichert); eine Zweitbewertung, die seit 24 Stunden aussteht, zählt als einfacher Pass. Alles wird gegen die Aufrufe des Nachtlaufs gerechnet, mit einer Reserve für Wiederholungen; was nicht passt, bleibt ein Bedarf für die nächste Nacht.",
      en: "Not an AI step. Once per study day — at night, or as soon as you reach your day's study time — code reads tomorrow's plan: every unit without a fitting released question becomes an order (quick questions, closed questions, deep questions) unless an open order or a draft under check already covers it. Added to that: exactly one relearn call and exactly one batch of key re-checks per study day, reported or stale questions, and a second try for units whose build failed at upload.\n\nFirst code tidies up: units that have waited too long for their review or first learning move to the pre-exam review (the planned day stays stored); a second grading still out after 24 hours counts as a plain single pass. Everything is weighed against the night run's calls, with a reserve for retries; what does not fit stays a need for the next night.",
    },
    inputs: [
      { de: "Der Plan für morgen", en: "Tomorrow's plan" },
      { de: "Die Antworten und Meldungen des Tages", en: "The day's answers and reports" },
    ],
    outputs: [{ de: "Die Aufträge des Nachtlaufs", en: "The night run's orders" }],
    built: true,
  },
  {
    id: "team_plan_sprint",
    phase: "schedule",
    kind: "system",
    role: "plan_sprint",
    title: { de: "Nachschub im Klausur-Sprint", en: "The exam sprint's refill" },
    tagline: {
      de: "Nach jeder Sprint-Runde stellt Code die Tiefenfragen ein, die der nächsten Stunde fehlen",
      en: "After every sprint round code queues the deep questions the next hour lacks",
    },
    detail: {
      de: "Kein KI-Schritt. Wenn eine Runde im Klausur-Sprint endet — und beim Einschalten —, plant Code die nächste gute Stunde des Moduls. Fehlt schon der nächsten halben Stunde eine Tiefenfrage, gehen die fehlenden sofort an den Autor für Tiefenfragen statt erst in der Nacht: höchstens 4 Aufrufe auf einmal und 24 am Tag, für alle Sprints zusammen. Deine Bewertungen gehen immer vor. Was morgen fehlt, schreibt weiter die Nacht.",
      en: "Not an AI step. When a round of an exam sprint ends — and when it is switched on — code plans the module's next hour or so. If the next half hour already lacks a deep question, the missing ones go to the deep-question author right away instead of at night: at most 4 calls at a time and 24 a day, for all sprints together. Your grades always come first. What tomorrow lacks the night still writes.",
    },
    inputs: [
      { de: "Der Plan für die nächste Stunde des Sprints", en: "The plan for the sprint's next hour" },
      { de: "Was gerade schon geschrieben wird", en: "What is being written already" },
    ],
    outputs: [{ de: "Die Aufträge für fehlende Tiefenfragen", en: "The orders for missing deep questions" }],
    built: true,
  },
];

/** Schedule: the night's authors of deep questions and relearn items (after P8's closed author). */
export const CONCEPT_TEAM_NIGHT_AUTHOR_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_depth",
    phase: "schedule",
    kind: "llm",
    role: "author_depth",
    stepKey: "next_quiz",
    meterLabel: "concept_team_depth",
    promptIds: ["concept_depth_author", "concept_depth_forms", "concept_kind_forms", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Bis 8 Plätze je Aufruf (höchstens 3 Ketten), nach Modul; nachts für die Tiefenfragen, die der nächste Lerntag braucht; je abgelehntem Platz eine Neufassung",
      en: "Up to 8 slots per call (at most 3 chains), by module; at night for the deep questions the next study day needs; one rewrite per rejected slot",
    },
    title: { de: "Autor für Tiefenfragen", en: "Deep-question author" },
    tagline: {
      de: "Eine Frage je Platz — Tiefe, Form und Nachbarbegriff wählt Code",
      en: "One question per slot — code picks depth, form and partner",
    },
    detail: {
      de: "Schreibt je Platz genau eine Frage in der Tiefe, die das Tiefenrad verlangt — Erklären, Abgrenzen, Anwenden in einer kurzen Vignette, Übertragen —, in einer der bis zu drei Formen, die Code aus der Art des Konzepts wählt (Studie, Theorie, Konstrukt, Methode …). Es bekommt die Karte, die geprüften Fakten, die vollen Karten der Nachbarbegriffe, die zuletzt gestellten Fragen und dein letztes Ergebnis, damit die neue Frage deine Schwäche aufgreift, ohne die Tiefe zu senken. Eine Studienkette fragt Schritt für Schritt: Frage und Design, Ergebnis mit Richtung, Deutung.\n\nJede Frage nennt 2–4 Elemente, die eine gute Antwort zeigen muss, jedes mit den Fakten, auf die es sich stützt; ab Tiefe 3 nennt die Frage den Begriff nicht mehr, und eine Vignette verlangt die Zuordnung, die Code selbst bewertet. Autorenprüfungen und blinde Prüferin sehen jede Frage, bevor du sie bekommst. Ein abgelehnter Platz bekommt eine Neufassung mit dem Grund; beim zweiten Mal wird der beste Entwurf noch einmal geprüft, und bis dahin kommt der Kernabruf.",
      en: "Writes exactly one question per slot at the depth the depth dial asks for — explain, differentiate, apply in a short vignette, transfer — in one of up to three forms code picks from the concept's kind (study, theory, construct, method …). It gets the card, the verified facts, the neighbouring terms' full cards, the most recent questions and your last result, so the new question takes up your weakness without lowering the depth. A study chain asks step by step: question and design, result with its direction, interpretation.\n\nEvery question names 2–4 elements a good answer must show, each with the facts it rests on; from depth 3 on the question no longer names the term, and a vignette asks for the assignment, which code grades itself. The authoring checks and the blind checker see every question before you get it. A rejected slot gets one rewrite with its reason; the second time the best draft is checked once more, and until then the core recall comes instead.",
    },
    inputs: [
      { de: "Platz: Konzept, Tiefe, Formen, Zweck, Nachbar", en: "Slot: concept, depth, forms, purpose, partner" },
      { de: "Karte, Fakten, Nachbarkarten, letzte Fragen, dein letztes Ergebnis", en: "Card, facts, partner cards, recent questions, your last result" },
    ],
    outputs: [{ de: "Tiefenfragen und Ketten mit Elementen (noch in Prüfung)", en: "Deep questions and chains with their elements (still under check)" }],
    built: true,
  },
  {
    id: "team_relearn",
    phase: "schedule",
    kind: "llm",
    role: "author_relearn",
    stepKey: "next_quiz",
    meterLabel: "concept_team_relearn",
    promptIds: ["concept_relearn_author", "concept_kind_forms", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Genau ein Aufruf je Lerntag über alle Module, bis 8 verfehlte Tiefenantworten; was offen bleibt, kommt zuerst in den Aufruf des nächsten Tages",
      en: "Exactly one call per study day across all modules, up to 8 failed deep answers; whatever stays open goes first into the next day's call",
    },
    title: { de: "Nachlern-Autor", en: "Relearn author" },
    tagline: {
      de: "Greift genau den Irrtum an — ohne das Urteil zu verraten",
      en: "Attacks exactly the misconception — without giving the verdict away",
    },
    detail: {
      de: "Nimmt die verfehlten Tiefenantworten der letzten Tage, deren Fehlerweg feststeht (Erinnern, Verwechseln, Anwenden, Methode) und deren Zweitbewertung oder Einspruch nicht mehr aussteht; Kurzfragen behebt Code selbst. Zu jeder schreibt es eine Aussage zum Prüfen („Stimmt das? Begründe.“), die genau das angreift, was du falsch glaubst: den verwechselten Nachbarbegriff oder den vergessenen Fakt, wahr oder mit der einen Änderung, die Code vorgibt. Ein Anwendungsfehler bekommt dazu eine Gegenüberstellung eine Tiefe tiefer: zwei kurze Fälle, und nur zu einem passt der Begriff.\n\nDas Urteil steht nie in der Frage; eine Aussage, die es verrät, verwirft Code. Nach einem sicheren Fehler kommt die Aussage als Erstes, sobald die Einheit wieder dran ist. Was der Aufruf offen lässt oder einmal abgelehnt wird, bekommt am selben Tag keinen zweiten Aufruf, sondern geht zuerst in den des nächsten Tages; zweimal abgelehnt, bekommt der Fakt diese Form nicht mehr.",
      en: "Takes the failed deep answers of the last days whose error route is settled (memory, confusion, application, method) and whose second grading or appeal is no longer out; quick questions code remedies itself. For each it writes a statement to check (“Stimmt das? Begründe.”) that attacks exactly what you wrongly believe: the confused neighbouring term or the forgotten fact, true or with the one change code prescribes. An application error also gets a contrast one depth lower: two short cases, and the term fits only one of them.\n\nThe verdict is never in the question; a statement that gives it away is rejected by code. After a confident error the statement comes first as soon as the unit is due again. Whatever the call leaves open or has rejected once gets no second call the same day but goes first into the next day's call; rejected twice, the fact no longer gets that form.",
    },
    inputs: [
      { de: "Verfehlte Tiefenantworten mit Fehlerweg und Zitat", en: "Failed deep answers with their error route and quote" },
      { de: "Fakten, Nachbarkarten, die Kandidaten von Code", en: "Facts, partner cards, code's candidates" },
    ],
    outputs: [{ de: "Nachlern-Aussagen und Gegenüberstellungen (noch in Prüfung)", en: "Relearn statements and contrasts (still under check)" }],
    built: true,
  },
];
