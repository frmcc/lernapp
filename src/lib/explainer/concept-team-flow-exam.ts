/**
 * The Konzept-Lernen team engine's flow-map nodes of the exam layer (P12) — a mock exam's blueprint,
 * the author of its new questions, the sitting and its scoring; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-night.ts` (book D32): `./concept-team-flow.ts` holds the
 * types, the prompt ids and the phases and joins this list last into `CONCEPT_TEAM_FLOW_NODES`. Same
 * rule as the map: no prompt literals — the client-half pin of `tests/test-concept-flow.ts` reads
 * every `concept-team-flow*.ts` of this folder.
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Exam: the blueprint (code) → the holdout author → his sitting → the scoring. */
export const CONCEPT_TEAM_EXAM_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_mock_assemble",
    phase: "exam",
    kind: "system",
    role: "assemble_mock",
    title: { de: "Bauplan der Probeklausur", en: "The mock exam's blueprint" },
    tagline: {
      de: "Code verteilt Punkte und Minuten nach dem Format deiner Klausur",
      en: "Code splits points and minutes by your exam's format",
    },
    detail: {
      de: "Kein KI-Schritt. Neun Tage vor dem Termin der Probeklausur — gut zwei Wochen vor der Klausur — teilt Code die Dauer aus deinem Modulprofil (ohne Profil 60 Minuten) nach dessen Formatmix in Plätze: Einfachwahl, Aussagen, Kurzantworten, Fälle, Langantworten, Rechnen, jeder mit seinen Punkten von 100. Die Plätze verteilen sich über die Vorlesungen der Klausur, jede mindestens einmal, wenn die Zahl es erlaubt: geschlossene Fragen und Kurzantworten aus den Fakten, T1 am stärksten gewichtet, Fälle und Langantworten aus den Kernkonzepten.\n\nFür einen Platz nimmt Code zuerst eine geprüfte Übungsfrage, die du noch nie gesehen hast, und legt sie für die Probeklausur zurück; jeder andere Platz geht an den Probeklausur-Autor. Rechen- und Output-Plätze nehmen nur die freie Rechenaufgabe eines Übungsblatts, die du nie gesehen hast und deren Teilaufgabe seit mindestens 14 Tagen ruht, am liebsten aus einer Vorlesung, die eine solche hat; ihre Zahlen schreibt kein Modell, ohne sie fällt der Platz weg. Ein Bauplan bleibt, wie er steht; ein Platz, der beim Start keine geprüfte Frage hat, fällt weg: Seine Punkte gehen an die übrigen, und die Zeit wird entsprechend kürzer.",
      en: "Not an AI step. Nine days before the mock exam's date — a good two weeks before the exam — code splits the duration from your module profile (60 minutes without one) into slots by its format mix: single choice, statements, short answers, cases, long answers, calculations, each with its points out of 100. The slots spread over the exam's lectures, each at least once when the count allows: closed questions and short answers from the facts, weighted towards T1, cases and long answers from the core concepts.\n\nFor a slot code first takes a verified practice question you have never seen and sets it aside for the mock exam; every other slot goes to the mock exam author. Calculation and output slots take only an exercise sheet's full calculation item you have never seen whose sub-task has rested for at least 14 days, preferably from a lecture that has one; no model writes their numbers, and without one the slot drops out. A blueprint stays as it is; a slot without a verified question at the start drops out: its points go to the rest, and the time shortens accordingly.",
    },
    inputs: [
      { de: "Modulprofil und Klausurtermin", en: "Module profile and exam date" },
      { de: "Die Einheiten der Klausur und ihre ungesehenen Übungsfragen", en: "The exam's units and their unseen practice questions" },
    ],
    outputs: [
      { de: "Der Bauplan: Plätze mit Format und Punkten", en: "The blueprint: slots with format and points" },
      { de: "Je neuem Platz ein Auftrag an den Autor", en: "One order to the author per new slot" },
    ],
    built: true,
  },
  {
    id: "team_holdout",
    phase: "exam",
    kind: "llm",
    role: "author_holdout",
    stepKey: "next_quiz",
    meterLabel: "concept_team_holdout",
    promptIds: ["concept_holdout_author", "concept_depth_forms", "concept_kind_forms", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Bis 8 Plätze und 15 Fakten je Aufruf, nur für die neuen Plätze eines Bauplans; im Lauf der Probeklausur ab der folgenden Nacht; einen Platz, den die Antwort auslässt, fragt Code einmal nach",
      en: "Up to 8 slots and 15 facts per call, only for a blueprint's new slots; in the mock exam's run from the following night; a slot the reply leaves out is asked once more",
    },
    title: { de: "Probeklausur-Autor", en: "Mock exam author" },
    tagline: {
      de: "Neue Fragen, die nur die Probeklausur stellt",
      en: "New questions only the mock exam asks",
    },
    detail: {
      de: "Schreibt für jeden neuen Platz genau eine Frage in der Familie, die Code festlegt — Kurzfrage, Aufzählung, Einfachwahl, Aussage oder Fall- und Langantwort in der Tiefe, die das Format verlangt —, nach den Regeln der Autoren für Kurz-, geschlossene und Tiefenfragen, aber im Ton einer schriftlichen Klausur und mit „Sie“. Es bekommt die Fakten, Listen und Karten der Plätze, die falschen Werte, die Code für Einfachwahl und Aussagen gebildet hat, und die Übungsfragen ihrer Vorlesungen: Keine neue Frage darf eine von ihnen umformulieren, und Fakten, die noch keine Übungsfrage nutzt, haben Vorrang.\n\nCode prüft jeden Entwurf wie sonst und verwirft dazu jeden, der einer Übungsfrage zu sehr ähnelt; danach sieht ihn die blinde Prüferin. Eine bestandene Frage bleibt zurückgelegt: Sie erscheint in keiner Runde, nur in dieser Probeklausur. Ein abgelehnter Platz bekommt keine Neufassung — er fällt beim Start weg.",
      en: "Writes exactly one question per new slot in the family code sets — quick question, list, single choice, statement, or case and long answer at the depth the format asks for —, by the rules of the quick, closed and depth authors, but in the tone and the formal register of a written exam. It gets the slots' facts, lists and cards, the wrong values code has built for single choice and statements, and the practice questions of their lectures: no new question may reword one of them, and facts no practice question uses yet come first.\n\nCode checks every draft as usual and also rejects any draft too close to a practice question; then the blind checker sees it. A passed question stays set aside: it appears in no round, only in this mock exam. A rejected slot gets no rewrite — it drops out at the start.",
    },
    inputs: [
      { de: "Die neuen Plätze: Familie, Format, Punkte", en: "The new slots: family, format, points" },
      { de: "Fakten, Listen, Karten, Kandidaten, die Übungsfragen", en: "Facts, lists, cards, candidates, the practice questions" },
    ],
    outputs: [{ de: "Probeklausur-Fragen (noch in Prüfung)", en: "Mock exam questions (still under check)" }],
    built: true,
  },
  {
    id: "team_mock_sit",
    phase: "exam",
    kind: "student",
    title: { de: "Probeklausur schreiben", en: "Sitting the mock exam" },
    tagline: {
      de: "Erst deine Prognose, dann läuft die Zeit — wie in der Klausur",
      en: "First your forecast, then the clock runs — as in the exam",
    },
    detail: {
      de: "An ihrem Tag ist die Probeklausur Pflicht im Tagesplan; starten kannst du sie jederzeit vorher, nur sagt deine Prognose dann weniger. Einen vorgeschlagenen Termin übernimmst du; einen geplanten oder vorgeschlagenen legst du auf einen anderen Lerntag vor der Klausur. Vor dem Start schätzt du, wie viel Prozent der Punkte du erreichst.\n\nDann läuft die Zeit aus dem Bauplan: keine Rückmeldung, kein Nachlernen, keine Angabe, wie sicher du bist; du springst frei zwischen den Aufgaben, R bleibt aus. Deine Antworten bleiben versiegelt, bis du abgibst. Ist die Zeit um, fragt die Probeklausur nur nach — abgeben tust du selbst; eine offene Probeklausur eines früheren Lerntags gibt Code für dich ab.",
      en: "On its day the mock exam is mandatory in the day plan; you can start it any time before, only then your forecast says less. A proposed date you accept; a planned or proposed one you move to another study day before the exam. Before the start you estimate what percentage of the points you will reach.\n\nThen the clock from the blueprint runs: no feedback, no relearning, no saying how sure you are; you jump freely between the tasks, R stays off. Your answers stay sealed until you hand in. When the time is up, the mock exam only asks — handing in is yours; an open mock exam of an earlier study day is handed in by code for you.",
    },
    inputs: [
      { de: "Der Bauplan mit seinen geprüften Fragen", en: "The blueprint with its verified questions" },
      { de: "Deine Prognose in Prozent", en: "Your forecast in percent" },
    ],
    outputs: [{ de: "Deine versiegelten Antworten, mit der Abgabe freigegeben", en: "Your sealed answers, released when you hand in" }],
    built: true,
  },
  {
    id: "team_mock_score",
    phase: "exam",
    kind: "system",
    title: { de: "Auswertung der Probeklausur", en: "Scoring the mock exam" },
    tagline: {
      de: "Code vergleicht, was du angetippt hast, die Prüfer bewerten den Rest — jede Tiefenantwort zweimal",
      en: "Code compares what you tapped, the graders grade the rest — every deep answer twice",
    },
    detail: {
      de: "Kein eigener KI-Schritt. Mit der Abgabe vergleicht Code, was du angetippt hast: Einfachwahl und das bloße Urteil einer Aussage. Jede getippte Antwort — ein Begriff, eine Aufzählung, eine Rechnung, eine Begründung, eine Vorwärtsfrage, eine Tiefenantwort — wird genau eine Bewertungsaufgabe vor aller übrigen Arbeit, ohne Wartezeit, und jede Tiefenantwort bekommt ausnahmslos eine zweite Bewertung. Gezählt wird je Platz: eine richtige Antwort voll, eine teilweise richtige halb, eine Tiefenantwort nach ihrer Bewertung, Unbeantwortetes null; solange Bewertungen ausstehen, ist das Ergebnis vorläufig.\n\nNeben dem Ergebnis stehen deine Prognose, die Prozente je Format und die schwachen Stellen. Jede Antwort geht an das Gedächtnis: Ein Treffer festigt nur schwach, ein Fehler zählt als vergessen, die Tiefe ändert die Probeklausur nie.",
      en: "No AI step of its own. With the hand-in, code compares what you tapped: single choice and a statement's bare verdict. Every typed answer — a term, a list, a calculation, a reason, a forward question, a deep answer — becomes exactly one grading task ahead of all other work, without a wait, and every deep answer gets a second grading without exception. Points count per slot: a right answer in full, a partly right one half, a deep answer by its grade, an unanswered one zero; while gradings are still out, the score is provisional.\n\nBeside the score stand your forecast, the percentages per format and the weak spots. Every answer reaches the memory dial: a hit strengthens only weakly, a miss counts as forgotten, and the mock exam never changes the depth.",
    },
    inputs: [{ de: "Deine abgegebenen Antworten", en: "Your handed-in answers" }],
    outputs: [
      { de: "Ergebnis neben deiner Prognose, je Format", en: "The score beside your forecast, per format" },
      { de: "Ein Signal je Antwort an das Gedächtnis", en: "One signal per answer to the memory dial" },
    ],
    built: true,
  },
];
