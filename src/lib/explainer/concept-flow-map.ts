/**
 * The Konzept-Lernen (v2) in-app flow map — structure only, no prompt text.
 *
 * It stays free of prompt literals so a client that imports it never pulls in the DE+EN prompt
 * modules. The prompt TEXT is resolved one id at a time by `./concept-flow-prompts.ts`
 * (SERVER ONLY). v1's own explainer (pipeline-map, the Settings flowchart) left with v1 on
 * 2026-11-29 (docs/decisions.md); this map is pinned by its suites and not yet drawn in the app.
 *
 * `docs/concepts.md` (§4 call budget, §6 run lifecycle) is the source of truth for what each
 * node does; this file only turns that design into data a panel can render. Every node also
 * carries `built`: true once its code exists and runs for real today — the upload phase since
 * step 3, the study/grade/schedule loop since step 4 (the grade run
 * `src/lib/grading/concept-batch.ts › runConceptBatch`, the refill
 * `src/lib/quiz/concept-writer.ts › runQuestionRefill`). A node a later step adds starts false.
 *
 * No node here is a model-pinnable `PipelineNode` from `./pipeline-map.ts` — v2 dispatches
 * through the SAME `src/lib/llm/step-models.ts` keys (`stepKey`), but through its own prompt
 * pair files, so the two maps are pinned by their own suites (`pipeline`, `conceptflow`) and
 * never merged into one list.
 *
 * SECTIONS (grep "^// §"):
 *   §1 Prompt ids §2 Phase and node types §3 Phases §4 Nodes
 */

/** German/English pair — the shape the flow maps use for data-driven labels. */
export interface Bilingual {
  de: string;
  en: string;
}
import type { ConceptMeterLabel } from "@/lib/concepts/concept-contract";

// §1 Prompt ids
/**
 * Every concept_* prompt key the flow map can name. Kept as an explicit allow-list, the same
 * way `PIPELINE_PROMPT_IDS` is: `tests/test-concept-flow.ts` checks it against every concept_*
 * key of `QUIZ_PROMPTS_DE`/`GRADE_PROMPTS_DE`, so a new pair file with no node update fails
 * loudly instead of shipping an unreachable prompt.
 */
export const CONCEPT_FLOW_PROMPT_IDS = [
  "concept_inventory",
  "concept_questions",
  "concept_level_1",
  "concept_level_2",
  "concept_level_3",
  "concept_level_4",
  "concept_level_5",
  "concept_relearn",
  "concept_language",
  "concept_grade",
] as const;

export type ConceptFlowPromptId = (typeof CONCEPT_FLOW_PROMPT_IDS)[number];

// §2 Phase and node types
export type ConceptFlowPhaseId = "upload" | "study" | "grade" | "schedule";

/** `llm` = a Gemini call · `system` = the app itself · `student` = you. */
export type ConceptFlowNodeKind = "llm" | "system" | "student";

export interface ConceptFlowPhase {
  id: ConceptFlowPhaseId;
  title: Bilingual;
  summary: Bilingual;
}

export interface ConceptFlowNode {
  /** Unique id for this node in the flow map. */
  id: string;
  phase: ConceptFlowPhaseId;
  kind: ConceptFlowNodeKind;
  title: Bilingual;
  /** One line under the title on the card. */
  tagline: Bilingual;
  /** The paragraph in the detail sheet. */
  detail: Bilingual;
  inputs: Bilingual[];
  outputs: Bilingual[];
  /** True when this step is sent the lecture PDF itself. */
  carriesSource?: boolean;
  /** AI calls this node makes in one run; only meaningful for `kind: "llm"`. */
  calls?: number;
  /** The `stepModels` key this node dispatches through (`src/lib/llm/step-models.ts ›
   *  PIPELINE_STEPS`) — v2 reuses v1's keys, it does not mint its own. */
  stepKey?: string;
  /** The TokenUsageLog action label this call meters under. */
  meterLabel?: ConceptMeterLabel;
  /** The concept_* prompt keys this node's system instruction composes from, in order. */
  promptIds?: ConceptFlowPromptId[];
  /** True once this node's code exists and runs for real today; false for a later step's part. */
  built: boolean;
}

// §3 Phases
export const CONCEPT_FLOW_PHASES: ConceptFlowPhase[] = [
  {
    id: "upload",
    title: { de: "Vom Material zum ersten Quiz", en: "From material to the first quiz" },
    summary: {
      de: "Läuft einmal je Upload, mit der Freischaltung `concepts`. Am Ende stehen Vorlesungen mit Konzepten und den ersten Fragen für jedes getrackte A-Konzept.",
      en: "Runs once per upload, with the `concepts` grant. It ends with lectures holding concepts and the first questions for every tracked A concept.",
    },
  },
  {
    id: "study",
    title: { de: "Lernen", en: "Studying" },
    summary: {
      de: "Der Teil, den du machst: die fälligen Konzepte, dein Tagesplan, deine Antworten.",
      en: "The part you do: the due concepts, your daily plan, your answers.",
    },
  },
  {
    id: "grade",
    title: { de: "Bewertung", en: "Grading" },
    summary: {
      de: "Läuft bei jeder Abgabe: ein Prüfer bewertet den Stapel und schreibt dabei gleich die nächsten Fragen.",
      en: "Runs on every submission: one examiner grades the batch and writes the next questions along the way.",
    },
  },
  {
    id: "schedule",
    title: { de: "Planung", en: "Scheduling" },
    summary: {
      de: "Kein KI-Schritt für die Leiter selbst — nur der Nachschub blockierter Fragen braucht einen Aufruf.",
      en: "No AI for the ladder itself — only refilling stuck questions needs a call.",
    },
  },
];

// §4 Nodes
export const CONCEPT_FLOW_NODES: ConceptFlowNode[] = [
  /* ── Upload ───────────────────────────────────────────────────────────── */
  {
    id: "inventory",
    phase: "upload",
    kind: "llm",
    carriesSource: true,
    calls: 1,
    stepKey: "blueprint",
    meterLabel: "concept_inventory",
    promptIds: ["concept_inventory", "concept_language"],
    title: { de: "Konzept-Inventar", en: "Concept inventory" },
    tagline: {
      de: "Ein Foliendeck wird zu Themen, Konzepten und Karten",
      en: "One deck becomes topics, concepts and cards",
    },
    detail: {
      de: "Liest das komplette Material einmal und schreibt 1–3 Themen sowie 10–20 Konzepte mit Rang A/B/C. Jedes Konzept bekommt eine vollständige Karte: Definition, Kernpunkte, Belegstellen, bei Verfahren ein Rechenbeispiel, Prüfungsrelevanz, eine Plan-Zeile je Stufe 1–5 und was zu vermeiden ist. Die Nutzernachricht nennt zusätzlich bis zu 80 dem Studenten schon bekannte Konzeptnamen, damit ein Wiederauftauchen als SAME_AS erkannt wird.\n\nCode, nicht das Modell, vergibt danach die Handles K1…Kn in Ausgabereihenfolge; die KEYs des Modells dienen nur der Auflösung von DEPENDS_ON und CONFUSED_WITH.",
      en: "Reads the whole material once and writes 1–3 topics plus 10–20 concepts ranked A/B/C. Every concept gets a full card: definition, key points, evidence, a worked example for procedures, exam relevance, one plan line per level 1–5, and what to avoid. The user message also names up to 80 concepts the student already knows, so a repeat is recognised as SAME_AS.\n\nCode, not the model, then assigns the handles K1…Kn in output order; the model's own KEYs are only used to resolve DEPENDS_ON and CONFUSED_WITH.",
    },
    inputs: [
      { de: "Dein Vorlesungsmaterial", en: "Your lecture material" },
      { de: "Bereits bekannte Konzeptnamen (≤ 80)", en: "Concept names you already know (≤ 80)" },
    ],
    outputs: [
      { de: "Themen mit Zusammenfassung", en: "Topics with a summary" },
      { de: "Konzepte mit Rang und Karte", en: "Concepts with rank and card" },
    ],
    built: true,
  },
  {
    id: "archive",
    phase: "upload",
    kind: "system",
    title: { de: "Parsen, Rang-Deckel & Archivieren", en: "Parse, rank cap & archive" },
    tagline: {
      de: "Code entscheidet, was A wird — und sichert das Material",
      en: "Code decides what becomes A — and archives the material",
    },
    detail: {
      de: "Kein KI-Schritt. Die Antwort wird geparst, danach wendet applyRankCap SAME_AS, den A-Deckel je Upload (Standard 6, höchstens 10, mindestens eines je Thema) und den TRICKY-Deckel an. Anschließend wandert das Quellmaterial ins Archiv, im selben JSON-Format wie v1s sourceMaterialContent.",
      en: "Not an AI step. The reply is parsed, then applyRankCap applies SAME_AS, the per-upload A cap (6 by default, 10 at most, at least one per topic) and the TRICKY cap. The source material then goes to the archive, in the same JSON shape as v1's sourceMaterialContent.",
    },
    inputs: [
      { de: "Die Inventar-Antwort", en: "The inventory reply" },
      { de: "Bekannte Konzeptnamen", en: "Known concept names" },
    ],
    outputs: [
      { de: "Konzepte mit endgültigem Rang", en: "Concepts with their final rank" },
      { de: "Archiviertes Material", en: "Archived material" },
    ],
    built: true,
  },
  {
    id: "save_concepts",
    phase: "upload",
    kind: "system",
    title: { de: "Speichern: Vorlesungen & Konzepte", en: "Commit: lectures & concepts" },
    tagline: {
      de: "Commit 1 — ab hier geht nichts mehr verloren",
      en: "Commit 1 — nothing is lost from here on",
    },
    detail: {
      de: "Kein KI-Schritt. Legt eine ConceptLecture je Thema an und eine Concept-Zeile je Konzept; jedes getrackte A-Konzept startet auf Stufe 1, fällig morgen. Bricht der Lauf davor ab, bleibt nichts Halbfertiges zurück — danach endet der Lauf immer mit done, auch wenn die nächsten Fragen fehlschlagen.",
      en: "Not an AI step. Creates one ConceptLecture per topic and one Concept row per concept; every tracked A concept starts at level 1, due tomorrow. If the run fails before this point nothing half-built is left behind — after it the run always ends done, even if the next call fails.",
    },
    inputs: [
      { de: "Konzepte mit endgültigem Rang", en: "Concepts with their final rank" },
      { de: "Themen", en: "Topics" },
    ],
    outputs: [{ de: "ConceptLecture- und Concept-Zeilen", en: "ConceptLecture and Concept rows" }],
    built: true,
  },
  {
    id: "questions",
    phase: "upload",
    kind: "llm",
    calls: 1,
    stepKey: "next_quiz",
    meterLabel: "concept_questions",
    promptIds: ["concept_questions", "concept_level_1", "concept_language"],
    title: { de: "Erste Fragen", en: "First questions" },
    tagline: {
      de: "Eine Frage je getracktem A-Konzept — zwei bei TRICKY",
      en: "One question per tracked A concept — two for a TRICKY one",
    },
    detail: {
      de: "Ein reiner Textaufruf ohne PDF: schreibt die Stufe-1-Frage für jedes getrackte A-Konzept, zwei für ein TRICKY-Konzept (höchstens 3 je Upload). Code, nicht das Modell, legt Stufe und Art der Frage fest; eine Frage, die die Validierung nicht besteht (zu kurz, Multiple Choice, Lückentext, Fast-Duplikat), bleibt als Fragenschuld offen statt gespeichert zu werden.",
      en: "A plain text call with no PDF: writes the level-1 question for every tracked A concept, two for a TRICKY one (at most 3 per upload). Code, not the model, fixes the question's level and kind; a question that fails validation (too short, multiple choice, cloze, near-duplicate) is left as question debt instead of being stored.",
    },
    inputs: [
      { de: "Getrackte Konzepte mit Karte", en: "Tracked concepts with their card" },
      { de: "Die Vorlesungen dieses Uploads", en: "This upload's lectures" },
    ],
    outputs: [
      { de: "Erste Fragen", en: "First questions" },
      { de: "Fragenschuld für abgelehnte Slots", en: "Question debt for a rejected slot" },
    ],
    built: true,
  },
  {
    id: "save_questions",
    phase: "upload",
    kind: "system",
    title: { de: "Speichern: Fragen & Zeitplan", en: "Commit: questions & schedule" },
    tagline: {
      de: "Commit 2 — geplant, egal wie viele Fragen fehlen",
      en: "Commit 2 — scheduled, however many questions are missing",
    },
    detail: {
      de: "Kein KI-Schritt. Speichert die geschriebenen Fragen; eine fehlende bleibt Fragenschuld und wird später nachgeschrieben („N Fragen fehlen — erstellen“), nie als Fehler gemeldet. Eine Vorlesung, die nach 15 Minuten noch baut, wird beim nächsten Deck- oder Bibliotheks-Read gelöscht.",
      en: "Not an AI step. Saves the written questions; a missing one stays question debt and is written later (“N questions missing — create”), never reported as an error. A lecture still building after 15 minutes is deleted on the next deck or library read.",
    },
    inputs: [
      { de: "Geschriebene Fragen", en: "Written questions" },
      { de: "Fragenschuld", en: "Question debt" },
    ],
    outputs: [
      { de: "ConceptQuestion-Zeilen", en: "ConceptQuestion rows" },
      { de: "Ein Bibliothekseintrag", en: "A library entry" },
    ],
    built: true,
  },

  /* ── Study ────────────────────────────────────────────────────────────── */
  {
    id: "due_list",
    phase: "study",
    kind: "student",
    title: { de: "Fällige Konzepte", en: "Due concepts" },
    tagline: { de: "Serverseitig, in Lerntagen ab 4 Uhr gerechnet", en: "Server-side, counted in study days from 4 am" },
    detail: {
      de: "Kein KI-Schritt. Ein getracktes Konzept ist fällig, wenn sein nextReviewDate vor dem nächsten Lerntag liegt. Ein Lerntag beginnt um 4 Uhr Berliner Zeit, wie bei Anki: ein Upload oder eine Antwort um 0:30 zählt noch zum Vorabend, also kommt „morgen“ an dem Morgen, an dem du aufwachst.",
      en: "Not an AI step. A tracked concept is due when its nextReviewDate falls before the next study day. A study day begins at 4 am Berlin time, as in Anki: an upload or an answer at 00:30 still counts to the evening before, so \"tomorrow\" is the morning you wake up to.",
    },
    inputs: [
      { de: "Getrackte Konzepte", en: "Tracked concepts" },
      { de: "Der heutige Lerntag", en: "Today's study day" },
    ],
    outputs: [{ de: "Die fällige Liste", en: "The due list" }],
    built: true,
  },
  {
    id: "daily_plan",
    phase: "study",
    kind: "student",
    title: { de: "Tagesplan", en: "Daily plan" },
    tagline: { de: "Budget, Priorität, gemischte Module", en: "Budget, priority, mixed modules" },
    detail: {
      de: "Kein KI-Schritt. Budget = Tagesdeckel minus heute schon bewertete Fragen. Priorität: halb entschiedene und Relearn-Zyklen → Klausur-Pulls binnen 3 Tagen → Rang A → befördert → selbst getrackt → niedrigere Stufe → länger überfällig → ältere Vorlesung. Runden von rund 10 Fragen, Vorlesungen gemischt, die zwei Fragen eines Konzepts nie benachbart.",
      en: "Not an AI step. Budget = the daily cap minus questions already graded today. Priority: half-decided and relearn cycles → exam pulls within 3 days → rank A → promoted → user-tracked → lower level → more overdue → older lecture. Rounds of about 10 questions, lectures interleaved, a concept's two questions never adjacent.",
    },
    inputs: [
      { de: "Die fällige Liste", en: "The due list" },
      { de: "Der Tagesdeckel", en: "The daily cap" },
    ],
    outputs: [{ de: "Die geordnete Fragenmenge des Tages", en: "The day's ordered question set" }],
    built: true,
  },
  {
    id: "answer",
    phase: "study",
    kind: "student",
    title: { de: "Du beantwortest", en: "You answer" },
    tagline: { de: "Eine Frage, ein Konzept, eine Stufe", en: "One question, one concept, one level" },
    detail: {
      de: "Du tippst, diktierst, fotografierst einen Zettel oder skizzierst — pro fälliger Frage. Die App wartet hier; erst „Bewerten” startet die Bewertung.",
      en: "You type, dictate, photograph a sheet or sketch — per due question. The app waits here; only “Bewerten” starts grading.",
    },
    inputs: [{ de: "Die Fragenmenge des Tages", en: "The day's question set" }],
    outputs: [{ de: "Deine Antworten", en: "Your answers" }],
    built: true,
  },

  /* ── Grade ────────────────────────────────────────────────────────────── */
  {
    id: "submit",
    phase: "grade",
    kind: "student",
    title: { de: "Bewerten", en: "Submit for grading" },
    tagline: { de: "Deine Antworten gehen an den Prüfer", en: "Your answers go to the examiner" },
    detail: {
      de: "Du reichst einen Stapel beantworteter Fragen ein, höchstens 20 je Bewertung. Eine unbeantwortete Frage wird nie mitgeschickt und nie bewertet.",
      en: "You submit a batch of answered questions, at most 20 per grading run. An unanswered question is never sent along and never graded.",
    },
    inputs: [{ de: "Deine Antworten", en: "Your answers" }],
    outputs: [{ de: "Ein Bewertungs-Batch", en: "A grading batch" }],
    built: true,
  },
  {
    id: "claim",
    phase: "grade",
    kind: "system",
    title: { de: "Beanspruchen", en: "Claim" },
    tagline: {
      de: "Nur offene Fragen fälliger Konzepte — ausgegeben wird noch nichts",
      en: "Only open questions of due concepts — nothing spent yet",
    },
    detail: {
      de: "Kein KI-Schritt. Der Batch beansprucht seine Fragen (die ConceptBatch-Zeile ist die Job-ID, damit Aufgabenleiste und Stopp-Knopf unverändert funktionieren). Ein alter Claim wird per Heartbeat freigegeben, nie über sein Alter.",
      en: "Not an AI step. The batch claims its questions (the ConceptBatch row is the job id, so the task tray and the stop button work unchanged). A stale claim is released by heartbeat, never by its age.",
    },
    inputs: [{ de: "Die eingereichten Antworten", en: "The submitted answers" }],
    outputs: [{ de: "Ein beanspruchter Batch", en: "A claimed batch" }],
    built: true,
  },
  {
    id: "grader",
    phase: "grade",
    kind: "llm",
    calls: 1,
    stepKey: "copruefer",
    meterLabel: "concept_grade",
    promptIds: ["concept_grade", "concept_language"],
    title: { de: "Prüfer", en: "Grader" },
    tagline: { de: "Ein Aufruf für den ganzen Stapel", en: "One call for the whole batch" },
    detail: {
      de: "Bewertet jede Antwort gegen die Karte des Konzepts statt gegen eine Musterlösung: MASTERY, eine mögliche Kernlücke, ein mögliches Aufgabenproblem und Feedback je Frage, dazu eine kurze Stapel-Zusammenfassung. Ein Block ohne lesbares MASTERY wird nie erfunden bewertet, sondern als offen zurückgegeben (released). MASTERY und CORE_GAP gelten ausschließlich dem Hauptkonzept; ein mitgeprüftes ALSO_CARDS-Konzept bekommt eine eigene Zahl, die daran nichts ändert.",
      en: "Grades every answer against the concept's card instead of a model solution: MASTERY, a possible core gap, a possible task problem and feedback per question, plus a short batch summary. A block with no readable MASTERY is never scored by guesswork — it comes back released, still open. MASTERY and CORE_GAP always speak about the concept the question was about; an ALSO_CARDS concept tested along the way gets its own separate number that leaves them untouched.",
    },
    inputs: [
      { de: "Die Vorlesungen, Karten und Fragen", en: "The lectures, cards and questions" },
      { de: "Deine Antworten (Text und Skizzen)", en: "Your answers (text and sketches)" },
    ],
    outputs: [
      { de: "Eine Bewertung je Frage", en: "One assessment per question" },
      { de: "Eine Stapel-Zusammenfassung", en: "One batch summary" },
    ],
    built: true,
  },
  {
    id: "commit_a",
    phase: "grade",
    kind: "system",
    title: { de: "Speichern A", en: "Commit A" },
    tagline: {
      de: "Noten stehen — jetzt siehst du dein Ergebnis",
      en: "Grades are final — now you see your result",
    },
    detail: {
      de: "Kein KI-Schritt. Speichert Noten, Ergebnisse, Ride-Along-Scores und Beförderungen sowie eine ReviewLog-Zeile je betroffener Vorlesung. Ab hier endet der Lauf immer mit done — ein Abbruch danach kostet höchstens die noch fehlenden Fragen, nie die schon vergebenen Noten.",
      en: "Not an AI step. Saves grades, outcomes, ride-along scores and promotions, plus one ReviewLog row per lecture touched. From here the run always ends done — a failure after this costs at most the still-missing questions, never the grades already given.",
    },
    inputs: [{ de: "Die Bewertungen des Prüfers", en: "The grader's assessments" }],
    outputs: [
      { de: "Aktualisierte Konzepte", en: "Updated concepts" },
      { de: "ReviewLog-Zeilen", en: "ReviewLog rows" },
    ],
    built: true,
  },
  {
    id: "writer",
    phase: "grade",
    kind: "llm",
    calls: 1,
    stepKey: "next_quiz",
    meterLabel: "concept_questions",
    promptIds: ["concept_questions", "concept_level_1", "concept_level_2", "concept_level_3", "concept_level_4", "concept_level_5", "concept_relearn", "concept_language"],
    title: { de: "Fragen-Autor", en: "Question writer" },
    tagline: { de: "Schreibt die nächsten Fragen gleich mit", en: "Writes the next questions along the way" },
    detail: {
      de: "Derselbe Fragen-Autor wie beim Upload, jetzt für entschiedene Zyklen dieses Batches, Beförderungen und ersetzte ungültige Fragen — bis zu 30 Slots, mit bis zu 10 Reparaturen. Er bekommt nur die Stufenblöcke der Stufen, die im Aufruf vorkommen, dazu den Nacharbeitsblock, sobald eine Relearn-Frage dabei ist; ein hartnäckiges Konzept bekommt eine neue Darstellung, und nach zwei gescheiterten Versuchen wird die Duplikatprüfung lockerer.",
      en: "The same question writer as at upload, now for this batch's decided cycles, promotions and replaced void questions — up to 30 slots, with up to 10 repairs. It gets only the level blocks of the levels present in the call, plus the relearn block whenever a relearn question is among them; a stubborn concept gets a new representation, and after two failed attempts the duplicate check loosens.",
    },
    inputs: [{ de: "Entschiedene Zyklen, Beförderungen, Reparaturen", en: "Decided cycles, promotions, repairs" }],
    outputs: [{ de: "Die nächsten Fragen", en: "The next questions" }],
    built: true,
  },
  {
    id: "commit_b",
    phase: "grade",
    kind: "system",
    title: { de: "Speichern B", en: "Commit B" },
    tagline: { de: "Kredit nur bei einem Lauf ohne jede Note", en: "Credit only on a run with zero grades" },
    detail: {
      de: "Kein KI-Schritt. Speichert die neu geschriebenen Fragen. Ein Stopp, eine SubscriptionOnlyError oder ein Fehler hier kostet nichts zurück — nur ohne jede gespeicherte Note wird der Betrag erstattet (refundCredits, Aktion concept_grade_refund).",
      en: "Not an AI step. Saves the newly written questions. A stop, a SubscriptionOnlyError or a failure here refunds nothing — only a run with zero grades saved is refunded (refundCredits, action concept_grade_refund).",
    },
    inputs: [{ de: "Die neuen Fragen", en: "The new questions" }],
    outputs: [{ de: "ConceptQuestion-Zeilen", en: "ConceptQuestion rows" }],
    built: true,
  },
  {
    id: "assessment",
    phase: "grade",
    kind: "student",
    title: { de: "Deine Rückmeldung", en: "Your assessment" },
    tagline: {
      de: "Nie die erwarteten Punkte, nie die nächste Frage",
      en: "Never the expected points, never the next question",
    },
    detail: {
      de: "Zeigt Beherrschung, Feedback und die neuen Termine je Konzept. Kein Endpunkt liefert je EXPECTED oder den Text einer noch nicht fälligen Frage — vorgeschriebene Fragen bleiben unsichtbar, bis ihr Konzept fällig ist.",
      en: "Shows mastery, feedback and the new dates per concept. No route ever returns EXPECTED or the text of a question that is not yet due — pre-written questions stay unseen until their concept is due.",
    },
    inputs: [{ de: "Aktualisierte Konzepte", en: "Updated concepts" }],
    outputs: [{ de: "Beherrschung, Feedback, nächste Termine", en: "Mastery, feedback, next dates" }],
    built: true,
  },

  /* ── Schedule ─────────────────────────────────────────────────────────── */
  {
    id: "ladder",
    phase: "schedule",
    kind: "system",
    title: { de: "Die Leiter", en: "The ladder" },
    tagline: { de: "Bestanden hebt die Stufe, wiederholen hält sie", en: "A pass lifts the level, a repeat holds it" },
    detail: {
      de: "Kein KI-Schritt. Bestanden hebt eine Stufe (Lücken 1/3/7/21/60 Tage, danach Wartung 180/365); wiederholen bleibt auf der Stufe und bringt in 1, 2 oder 3 Tagen zurück, je nach Ergebnis. ladderDueDate bleibt der reine Plan, nextReviewDate ist abgeleitet — beide immer zusammen geschrieben.",
      en: "Not an AI step. A pass lifts one level (gaps 1/3/7/21/60 days, then maintenance 180/365); a repeat stays on the level and returns in 1, 2 or 3 days depending on the result. ladderDueDate stays the pristine plan, nextReviewDate is derived — both are always written together.",
    },
    inputs: [{ de: "Das Ergebnis und die aktuelle Stufe", en: "The outcome and the current level" }],
    outputs: [{ de: "Der reine Leiter-Termin", en: "The pure ladder date" }],
    built: true,
  },
  {
    id: "exam_planner",
    phase: "schedule",
    kind: "system",
    title: { de: "Klausur-Planer", en: "Exam planner" },
    tagline: { de: "Höchstens zwei Pulls je Konzept und Klausur", en: "At most two pulls per concept and exam" },
    detail: {
      de: "Kein KI-Schritt, eigener Try/Catch neben v1s Klausur-Kompression. Je Klausur höchstens zwei Pulls pro getracktem Konzept: eine Auffrischung in [E−7, E−1] und höchstens eine Konsolidierung, nie vor morgen und nie über die Klausur hinaus. Schreibt nie ladderDueDate; eine gelöschte Klausur stellt beide Termine wieder her.",
      en: "Not an AI step, its own try/catch beside v1's exam compression. At most two pulls per tracked concept per exam: one refresh in [E−7, E−1] and at most one consolidation, never before tomorrow and never past the exam. Never writes ladderDueDate; deleting the exam restores both dates.",
    },
    inputs: [
      { de: "Der reine Leiter-Termin", en: "The pure ladder date" },
      { de: "Deine Klausurtermine", en: "Your exam dates" },
    ],
    outputs: [{ de: "Der Termin, den du siehst", en: "The date you actually see" }],
    built: true,
  },
  {
    id: "refill",
    phase: "schedule",
    kind: "llm",
    calls: 1,
    stepKey: "next_quiz",
    meterLabel: "concept_questions",
    promptIds: ["concept_questions", "concept_level_1", "concept_level_2", "concept_level_3", "concept_level_4", "concept_level_5", "concept_relearn", "concept_language"],
    title: { de: "Nachschub", en: "Refill" },
    tagline: { de: "Ein Aufruf für jede blockierte Fragenschuld", en: "One call for every stuck question debt" },
    detail: {
      de: "Schreibt jede Fragenschuld außerhalb der Schreib-Rückstellung nach, bis zu 30 Slots in einem Aufruf; Single-Flight — ein laufender concept_questions- oder concept_grade-Lauf desselben Studenten lässt jeden weiteren Versuch busy zurückkommen, ohne etwas auszugeben.",
      en: "Writes every question debt outside its write backoff, up to 30 slots in one call; single-flight — a live concept_questions or concept_grade run of the same student answers busy for any further attempt, spending nothing.",
    },
    inputs: [{ de: "Offene Fragenschuld", en: "Open question debt" }],
    outputs: [{ de: "Die nachgereichten Fragen", en: "The refilled questions" }],
    built: true,
  },
];
