/**
 * The Konzept-Lernen team engine's flow-map nodes of the item roles and the Runde (P8) — the
 * first questions of an upload, their blind check, the Runde with its code grading and the night's
 * closed items; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-knowledge.ts` (book D32): `./concept-team-flow.ts`
 * holds the types, the prompt ids and the phases and spreads these nodes into
 * `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt literals — the client-half pin of
 * `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. The graders
 * that finish the Runde's LLM-graded answers are `./concept-team-flow-grading.ts`, the night's planner
 * and its other authors `./concept-team-flow-night.ts` (P9).
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Upload: quick author → blind check → release; study: the Runde and its code grading; schedule: the closed author. */
export const CONCEPT_TEAM_ITEM_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_quick",
    phase: "upload",
    kind: "llm",
    role: "author_quick",
    stepKey: "topic_scan",
    meterLabel: "concept_team_quick",
    promptIds: ["concept_quick_author", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Bis 6 Fakten je Aufruf, T1 zuerst, dann nach Seite (T3 nie); Liste, Studie und Kernabruf im Aufruf ihres Konzepts; ein Aufruf, sobald 6 Fakten ohne Frage sind oder nichts mehr baut; je abgelehnter Form eine Neufassung",
      en: "Up to 6 facts per call, T1 first, then by page (T3 never); a list, study and core recall in their concept's call; a call once 6 facts lack a question or nothing is building any more; one rewrite per rejected form",
    },
    title: { de: "Autor für Kurzfragen", en: "Quick-question author" },
    tagline: {
      de: "Schreibt die ersten Abruffragen — den Schlüssel setzt Code",
      en: "Writes the first recall questions — code sets the key",
    },
    detail: {
      de: "Schreibt je Fakt genau die Formen, die Code anfragt: eine Rückwärtsfrage, die Beziehung und Wert in eigenen Worten umschreibt und nach dem Begriff fragt, und eine Vorwärtsfrage, die den Begriff nennt und nach dem Wert fragt; dazu je Liste eine Aufzählfrage, je Studie mit geprüftem Design- und Ergebnisfakt einen Steckbrief und je Kern-Konzept seinen Kernabruf. Das Modell schreibt nur den Wortlaut — Schlüssel, zulässige Schreibweisen und die Elemente einer Vorwärtsfrage legt Code aus den geprüften Fakten fest.\n\nJeder Entwurf läuft zuerst durch die Autorenprüfungen: Verrät die Frage die Antwort, übernimmt sie fünf Wörter der Folie, widerspricht sie ihrem Fakt, nennt sie Folie oder Vorlesung? Ein abgelehnter Entwurf bekommt eine Neufassung mit dem Grund; wird dieselbe Form eines Fakts zweimal abgelehnt, fragt Code ihn künftig in der anderen Form ab. Scheitert ein Aufruf endgültig, läuft er noch einmal — solange alle Rollen auf Flash laufen, wieder auf Flash.",
      en: "Writes exactly the forms code asks for per fact: a reverse cue that rephrases relation and value in its own words and asks for the term, and a forward cue that names the term and asks for the value; plus one list question per list, one brief per study with a verified design and result fact, and one core recall per Kern concept. The model only writes the wording — the key, the accepted spellings and a forward cue's elements are set by code from the verified facts.\n\nEvery draft first passes the authoring checks: does the question give away the answer, copy five words of the slide, contradict its fact, mention the slide or the lecture? A rejected draft gets one rewrite with the reason; if the same form of a fact is rejected twice, code asks that fact in the other form from then on. A call that fails for good runs once more — on flash again while every role runs on flash.",
    },
    inputs: [
      { de: "Geprüfte Fakten mit Belegstelle und angefragten Formen", en: "Verified facts with their anchor and the requested forms" },
      { de: "Listen, Studien und Kern-Konzepte der Vorlesung", en: "The lecture's lists, studies and Kern concepts" },
      { de: "Partner-Konzepte, die die Frage nicht nennen darf", en: "Partner concepts the question must not name" },
    ],
    outputs: [
      { de: "Frage-Entwürfe (noch nicht sichtbar)", en: "Question drafts (not shown yet)" },
      { de: "Abgelehnte Entwürfe mit Grund", en: "Rejected drafts with their reason" },
    ],
    built: true,
  },
  {
    id: "team_item_check",
    phase: "upload",
    kind: "llm",
    role: "item_check",
    stepKey: "topic_scan",
    meterLabel: "concept_team_check",
    promptIds: ["concept_item_check", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Je Autorenaufruf nach Prüfart: bis 40 Rückwärtsfragen, bis 20 Fragen zum Lösen (davon höchstens 8 tiefe), bis 15 Einfachwahlen je Blick; dazu je „Ich meinte das“ und je gemeldete Frage ein Aufruf",
      en: "Per author call by check mode: up to 40 reverse cues, up to 20 questions to solve (at most 8 of them deep), up to 15 single choices per lens; plus one call per “Ich meinte das” and per reported question",
    },
    title: { de: "Blinde Frageprüfung", en: "Blind question check" },
    tagline: {
      de: "Eine Studentin ohne Lösungsschlüssel prüft jede neue Frage",
      en: "A student without the answer key checks every new question",
    },
    detail: {
      de: "Bekommt jede neue Frage, bevor du sie siehst — nie den Schlüssel, die Schreibweisen, die Elemente oder die Begründungen. Eine Rückwärtsfrage kommt mit einer gemischten Liste aller Begriffe des Moduls derselben Art (bis 200, je mit einer Zeile Definition); sie nennt jeden Begriff, der passt, nicht nur den besten. Vorwärtsfragen, Aufzählungen, Steckbriefe und Aussagen beantwortet sie aus den Fakten des Konzepts und seiner Partner und meldet, ob die Frage die Antwort verrät, zwei Dinge auf einmal fragt, etwas außerhalb des Stoffs verlangt oder eine zweite Antwort zulässt. Einfachwahlen prüft sie zweimal: nur mit dem Stoff und mit Fachwissen.\n\nDieselbe Rolle klärt, ob das Wort hinter deinem „Ich meinte das“ wirklich den gesuchten Begriff meint, und prüft eine gemeldete Frage erneut.",
      en: "Gets every new question before you see it — never the key, the spellings, the elements or the reasons. A reverse cue comes with a shuffled list of every term of the module of the same kind (up to 200, each with a one-line definition); it names every term that fits, not only the best one. Forward cues, lists, briefs and statements it answers from the facts of the concept and its partners, and it flags whether the question gives the answer away, asks two things at once, asks for something outside the material or allows a second answer. Single choices it checks twice: by the material only and by subject knowledge.\n\nThe same role settles whether the word behind your “Ich meinte das” really means the term asked for, and re-checks a reported question.",
    },
    inputs: [
      { de: "Frage-Entwürfe ohne Schlüssel", en: "Question drafts without their key" },
      { de: "Begriffsliste des Moduls oder die Fakten des Konzepts", en: "The module's term list or the concept's facts" },
    ],
    outputs: [{ de: "Je Frage: passende Begriffe oder eine Antwort mit Befunden", en: "Per question: the fitting terms, or an answer with findings" }],
    built: true,
  },
  {
    id: "team_items_release",
    phase: "upload",
    kind: "system",
    title: { de: "Freigabe oder Neufassung", en: "Release or rewrite" },
    tagline: {
      de: "Code vergleicht das Prüfergebnis mit dem Schlüssel, den nur er kennt",
      en: "Code compares the check with the key only it knows",
    },
    detail: {
      de: "Kein KI-Schritt. Eine Rückwärtsfrage wird nur frei, wenn die Prüferin genau den Schlüssel als passend nennt — ein zweiter passender Begriff verwirft sie. Eine Frage zum Lösen fällt bei jedem Befund und wenn die Antwort der Prüferin den gefragten Fakt verfehlt; eine Einfachwahl, wenn der Stoff nicht genau eine Option (den Schlüssel) trägt oder eine Ablenkung im Fach stimmt. Widerspricht nur das Fachwissen dem Schlüssel, bleibt die Frage und beginnt mit „Laut Vorlesung:“.\n\nFreigegebene Fragen sind ab sofort in einer Runde möglich; die Aufnahme ins Gedächtnis entscheidet der Planer. Eine verworfene Frage wird mit Grund zurückgezogen und bekommt eine Neufassung; eine ungeprüfte bleibt unsichtbar, bis ihre Prüfung durch ist. Scheitert der Kernabruf eines Kern-Konzepts endgültig, vertritt ihn ohne neuen Aufruf eine freigegebene, noch unbeantwortete Frage zu einem seiner Kernfakten (vorwärts vor rückwärts).",
      en: "Not an AI step. A reverse cue is released only when the checker names exactly the key as fitting — a second fitting term rejects it. A question to solve fails on any finding and when the checker's answer misses the fact asked for; a single choice when the material does not carry exactly one option (the key) or a distractor is true in the field. If only subject knowledge contradicts the key, the question stays and starts with “Laut Vorlesung:”.\n\nReleased questions can come up in a round from now on; the planner decides when a unit is introduced. A rejected question is retired with its reason and gets a rewrite; an unchecked one stays invisible until its check is done. If a Kern concept's core recall fails for good, a released question on one of its core facts that is still unanswered stands in for it, without a new call (forward before reverse).",
    },
    inputs: [
      { de: "Die Befunde der Prüfung", en: "The check's findings" },
      { de: "Schlüssel und Elemente jeder Frage", en: "Every question's key and elements" },
    ],
    outputs: [
      { de: "Freigegebene Fragen", en: "Released questions" },
      { de: "Neufassungen; Formen, die ein Fakt nicht mehr bekommt", en: "Rewrites; forms a fact no longer gets" },
    ],
    built: true,
  },
  {
    id: "team_runde",
    phase: "study",
    kind: "student",
    title: { de: "Die Runde", en: "The round" },
    tagline: {
      de: "10–12 Minuten eines Moduls, Frage für Frage",
      en: "10–12 minutes of one module, question by question",
    },
    detail: {
      de: "Du startest eine Runde aus der Tagesansicht. Der Server friert beim Start ihre Liste ein: die fälligen Einheiten des Moduls in der Reihenfolge des Planers, neue Einheiten zum ersten Lernen, jede mit der Frage, die der Auswähler für sie wählt. Die erste Runde des Tages nimmt nur Fragen, die schon fertig sind; eine Einheit, deren Frage noch geschrieben wird, wartet auf eine spätere Runde, statt diese aufzuhalten.\n\nKurzfragen beantwortest du frei, ohne Hinweis; Einfachwahl und „Stimmt das?“ kommen nur im Übungsanteil, nachdem du den Fakt einmal frei abgerufen hast. Eine neue Einheit kannst du dir erst ansehen. „Weiß ich nicht“ zählt als verfehlt, nie als sicherer Fehler. Jede Antwort wird genau einmal gespeichert, auch wenn sie zweimal gesendet wird; eine unterbrochene Runde setzt du später dort fort, wo du warst.",
      en: "You start a round from the day view. At the start the server freezes its list: the module's due units in the planner's order and new units to learn for the first time, each with the question the selector picks for it. The day's first round takes only questions that are already written; a unit whose question is still being written waits for a later round instead of holding this one up.\n\nYou answer short questions freely, without hints; single choice and “Stimmt das?” come only within the practice share, after you have recalled the fact freely once. A new unit you may look at first. “Weiß ich nicht” counts as missed, never as a confident error. Every answer is stored exactly once, even when it is sent twice; an interrupted round resumes where you left it.",
    },
    inputs: [{ de: "Der Tagesplan des Moduls", en: "The module's plan for the day" }],
    outputs: [{ de: "Deine Antworten, einmal gespeichert", en: "Your answers, stored once" }],
    built: true,
  },
  {
    id: "team_code_grade",
    phase: "study",
    kind: "system",
    title: { de: "Antwort einreihen & Wiederholen in der Runde", en: "Queueing an answer & repeats in the round" },
    tagline: {
      de: "Jede getippte Antwort geht an ein Modell — nur ein Antippen vergleicht Code sofort",
      en: "Every typed answer goes to a model — only a tap is compared by code at once",
    },
    detail: {
      de: "Kein KI-Schritt. Eine angetippte Option und ein bloßes „Stimmt“ oder „Stimmt nicht“ vergleicht Code sofort mit dem Schlüssel; ein leeres Feld und „Weiß ich nicht“ zählen ohne Aufruf als verfehlt. Jede getippte Antwort — Begriff, Aufzählung, Satz, Begründung, Rechnung, Tiefenantwort — reiht der Server als genau eine Bewertungsaufgabe ein (eine Studienkette nach ihrem letzten Schritt), und das Modell entscheidet. Eine Kurzantwort wartet 30 Sekunden, damit bis zu acht einen Aufruf teilen; endet die Runde oder ist nichts anderes mehr offen, geht sie sofort. Code gleicht einen Begriff trotzdem ab: Ein Minimalpaar (Kovarianz statt Varianz) oder ein näher liegender Begriff des Moduls steht für das Modell bei den Verwechslungen.\n\nWährend bewertet wird, lernst du weiter; unter der Antwort steht, was die Folie dazu sagt. Eine verfehlte Kurzfrage kommt nach 3–5 anderen Fragen in derselben Runde wieder, bis sie sitzt (eine neue T1-Einheit zweimal); jedes Ergebnis geht genau einmal an das Gedächtnis. Unter einem verfehlten Begriff zählt „Ich meinte das“ ihn für die Runde als richtig — für das Gedächtnis nur schwach — und lässt die Prüferin klären, was dein Wort meint; „Frage melden“ nimmt die Frage aus dem Verkehr, macht deine Antworten auf sie in dieser Runde ungültig und stellt eine Nachprüfung ein.",
      en: "Not an AI step. A tapped option and a bare “Stimmt” or “Stimmt nicht” code compares with the key at once; an empty field and “Weiß ich nicht” count as missed without a call. Every typed answer — a term, a list, a sentence, a reason, a calculation, a deep answer — becomes exactly one grading task on the server (a study chain after its last step), and the model decides. A short answer waits 30 seconds so that up to eight share one call; when the round ends or nothing else is left to answer, it goes at once. Code still matches a term: a minimal pair (Kovarianz for Varianz) or a closer term of the module stands among the confusions for the model.\n\nWhile it is graded you study on; below the answer stands what the slide says. A missed quick question comes back after 3–5 other questions in the same round until it sticks (a new T1 unit twice); every result reaches the memory dial exactly once. Below a missed term, “Ich meinte das” counts it as correct for the round — only weakly for memory — and has the checker settle what your word means; “Frage melden” takes the question out of use, voids your answers to it in this round and queues a re-check.",
    },
    inputs: [
      { de: "Deine Antwort", en: "Your answer" },
      { de: "Schlüssel, Schreibweisen und Begriffe des Moduls", en: "The key, its spellings and the module's terms" },
    ],
    outputs: [
      { de: "Ein Antippen sofort bewertet, die Belegstelle der Folie", en: "A tap graded at once, the slide's anchor" },
      { de: "Wiederholungen in der Runde; je offene Bewertung eine Aufgabe", en: "Repeats in the round; one task per open grading" },
    ],
    built: true,
  },
  {
    id: "team_closed",
    phase: "schedule",
    kind: "llm",
    role: "author_closed",
    stepKey: "next_quiz",
    meterLabel: "concept_team_closed",
    promptIds: ["concept_closed_author", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Bis 15 Ziele je Aufruf, nach Modul; nachts für die Einfachwahlen und Aussagen, die der nächste Lerntag braucht",
      en: "Up to 15 targets per call, by module; at night for the single choices and statements the next study day needs",
    },
    title: { de: "Autor für geschlossene Fragen", en: "Closed-question author" },
    tagline: {
      de: "Einfachwahl und „Stimmt das?“ — die falschen Optionen wählt Code",
      en: "Single choice and “Stimmt das?” — code picks the wrong options",
    },
    detail: {
      de: "Schreibt Einfachwahlen und Aussagen nur im Wortlaut: Welche Option richtig ist und welche falschen in Frage kommen, hat Code aus den geprüften Fakten des Moduls bestimmt — ein Wert eines Geschwisterfakts, der Nachbar in einer Reihe, die umgekehrte Richtung, ein anderer Autor des Moduls, eine andere Zahl derselben Folien. Hat ein Fakt keine zwei solchen Kandidaten, bekommt er keine Einfachwahl; das Modell erfindet nie eine Ablenkung. Eine Aussage ist wahr oder trägt genau die eine Änderung, die Code vorgibt, und über ein Konzept bleiben wahre und falsche Aussagen etwa hälftig.\n\nZu jeder falschen Option schreibt es einen Satz, warum sie falsch ist, mit dem Fakt, den es zitiert; eine Zeile, deren Wörter nicht aus den zitierten Fakten stammen, ersetzt Code durch den Fakt selbst. Geschlossene Fragen kommen nur im Übungsanteil und erst, nachdem du den Fakt einmal frei abgerufen hast; die Prüferin sieht jede vorher.",
      en: "Writes single choices and statements in wording only: which option is right and which wrong ones qualify, code has decided from the module's verified facts — a sibling fact's value, the neighbour in a sequence, the opposite direction, another author of the module, another number from the same slides. A fact without two such candidates gets no single choice; the model never invents a distractor. A statement is true or carries exactly the one change code prescribes, and across a concept true and false statements stay about even.\n\nFor each wrong option it writes one sentence on why it is wrong, citing its fact; a line whose words do not come from the cited facts is replaced by code with the fact itself. Closed questions come only within the practice share and only after you have recalled the fact freely once; the checker sees each one first.",
    },
    inputs: [
      { de: "Zielfakt, Format und die Kandidaten von Code", en: "Target fact, format and code's candidates" },
      { de: "Die zuletzt gestellten Fragen zum Konzept", en: "The concept's most recent question stems" },
    ],
    outputs: [{ de: "Einfachwahl- und Aussagen-Entwürfe mit Begründung je Option", en: "Single-choice and statement drafts with a reason per option" }],
    built: true,
  },
];
