/**
 * The Konzept-Lernen client contract (docs/concepts.md §6): the shapes the /api/concepts/*
 * routes return, the upload step list the upload tab and the route share, the fixed call
 * budget and the metering labels. Client-safe: imports only the pure card module (and
 * type-only views), so a "use client" file may import it (tests/guards/client-safe.json).
 *
 * Two engines share it (docs/concepts-team.md): "ladder" = today's review ladder, the
 * default; "team" = the queued agent team. Everything the team adds here is additive and
 * optional, so the ladder path of every export stays byte-identical.
 */
import type { ConceptCard, Stufe } from "@/lib/concepts/concept-card";
import type { ConceptDayView } from "@/lib/concepts/study-views";
import type { ConceptLectureSummary, ConceptModuleSummary } from "@/lib/concepts/library-views";

/** Owner decision (root rule 7): AI calls per run, never one per concept or question.
 *  The ladder engine's budget; team runs are bounded by their run caps
 *  (`src/lib/concepts/concept-team-contract.ts › TEAM_RUN_CAPS`). */
export const CONCEPT_CALL_BUDGET = { upload: 2, batch: 2, refill: 1, appeal: 1 } as const;

/** TokenUsageLog action labels of every v2 call (the stepLabel the pipelines pass): the
 *  ladder's four, then one per team role (`concept-team-contract.ts › ROLE_STATIC`; the
 *  team's appeal role reuses `concept_appeal`). */
export const CONCEPT_METER_LABELS = [
  "concept_inventory", "concept_questions", "concept_grade", "concept_appeal",
  "concept_team_reader", "concept_team_builder", "concept_team_verifier", "concept_team_linker", "concept_team_reviser",
  "concept_team_quick", "concept_team_depth", "concept_team_closed", "concept_team_relearn", "concept_team_holdout",
  "concept_team_procedure", "concept_team_integration", "concept_team_check", "concept_team_micro", "concept_team_grader",
  "concept_team_audit", "concept_team_transcriber", "concept_team_goals", "concept_team_hall_memo",
  "concept_team_attach", "concept_team_lead", "concept_team_brief_design", "concept_team_tutor", "concept_team_follow",
] as const;
export type ConceptMeterLabel = (typeof CONCEPT_METER_LABELS)[number];

/** The account's Konzept-Lernen engine: `AppConfig.conceptEngine`, resolved only by
 *  `src/lib/access/access.ts › accessForUser` ("team" needs the `concepts` grant). */
export type ConceptEngine = "ladder" | "team";

/**
 * The study day (docs/concepts.md §5): a Konzept-Lernen day begins at 04:00 Berlin wall clock,
 * as in Anki, so an upload or an answer at 00:30 still counts to the evening before and
 * "tomorrow" is the morning the student wakes up to. Stored dates stay the start of a Berlin
 * calendar day; a question dated D is due from 04:00 on D. The server
 * (`src/lib/concepts/concept-days.ts`) and the client labels share the helpers below.
 */
export const STUDY_DAY_START_HOUR = 4;

const BERLIN_CLOCK = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});

/** The Berlin wall clock of an instant: its calendar date (yyyy-mm-dd) and hour (0–23). */
export function berlinClock(at: Date): { date: string; hour: number } {
  const parts = BERLIN_CLOCK.formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) % 24 };
}

/** The study day of an instant as yyyy-mm-dd: its Berlin date, or the date before between
 *  00:00 and 03:59 Berlin. */
export function studyDayIso(at: Date = new Date()): string {
  const { date, hour } = berlinClock(at);
  if (hour >= STUDY_DAY_START_HOUR) return date;
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Estimated minutes per question at each Stufe (docs/concepts.md §5); relearn = 1.0. */
export const CONCEPT_MINUTES: Record<Stufe, number> = { 1: 1.0, 2: 1.2, 3: 1.5, 4: 1.8, 5: 2.0 };
export const RELEARN_MINUTES = 1.0;

/**
 * The upload run's progress steps (1…5); the done step is 6 (CONCEPT_UPLOAD_DONE_STEP, the tray task's
 * totalSteps in src/hooks/useUploadPipeline.ts). Steps 1 and 4 are the two
 * AI calls; step 3 is commit point 1 (nothing is lost after it).
 */
export const CONCEPT_UPLOAD_STEPS = {
  de: [
    "Konzepte und Karten aus deinem Material",
    "Im Archiv gespeichert",
    "Konzepte gespeichert",
    "Erste Fragen geschrieben",
    "Geplant",
  ],
  en: [
    "Concepts and cards from your material",
    "Saved to your archive",
    "Concepts saved",
    "First questions written",
    "Scheduled",
  ],
} as const;
export const CONCEPT_UPLOAD_DONE_STEP = CONCEPT_UPLOAD_STEPS.de.length + 1;

/**
 * The team engine's upload steps (1…5): pages extracted in the request, the Reader joined,
 * the builders' facts, the Verifier's checks, cards committed and planned. Same count as the
 * ladder's, so CONCEPT_UPLOAD_DONE_STEP and the tray's progress math are shared; the stream
 * ends there while the rest of the build continues in the background.
 */
export const CONCEPT_TEAM_UPLOAD_STEPS = {
  de: [
    "Folien Seite für Seite gelesen",
    "Vorlesung kartiert",
    "Fakten aus den Folien",
    "Gegen die Folien geprüft",
    "Karten gebaut und geplant",
  ],
  en: [
    "Slides read page by page",
    "Lecture mapped",
    "Facts from your slides",
    "Checked against the slides",
    "Cards built and scheduled",
  ],
} as const;

/** The upload step labels in the account's language (English only for "english"); the
 *  team's labels only for engine "team" (the upload job event's `engine`), else the ladder's. */
export function conceptUploadSteps(language: string, engine?: ConceptEngine): readonly string[] {
  const steps = engine === "team" ? CONCEPT_TEAM_UPLOAD_STEPS : CONCEPT_UPLOAD_STEPS;
  return language === "english" ? steps.en : steps.de;
}

/** One concept as the library shows it. Question texts are never sent before they are due. */
export interface ConceptView {
  id: string;
  handle: string;
  name: string;
  rank: "A" | "B" | "C";
  kind: string;
  tracked: boolean;
  /** rank | promoted | user | muted, or null for a never-tracked B/C concept. */
  trackedReason: string | null;
  level: Stufe;
  phase: "review" | "relearn";
  maintenance: number;
  /** ISO timestamps (start of a Berlin day), null while untracked. */
  nextReviewDate: string | null;
  lastMastery: number | null;
  lapseCount: number;
  card: ConceptCard;
  /** Open questions waiting for this concept (their text stays hidden until due). */
  openQuestions: number;
  /** Graded questions, newest first (empty until step 4). */
  history: { level: Stufe; text: string; mastery: number | null; gradedAt: string }[];
}

/** One lecture (one topic of an upload) with its concepts, A first. */
export interface ConceptLectureView {
  id: string;
  uploadId: string;
  semester: number;
  subjectMain: string;
  title: string;
  summary: string;
  status: "building" | "ready";
  createdAt: string;
  /** True when the archived material can be opened via /api/concepts/source/[id]. */
  hasSource: boolean;
  concepts: ConceptView[];
}

/** GET /api/concepts/library under engine "ladder" (engine absent or "ladder"). It keeps this
 *  name and shape so its ladder callers compile unchanged; the union by engine every team
 *  caller narrows is `ConceptLibraryResponse` below. */
export interface ConceptLibraryData {
  engine?: "ladder";
  lectures: ConceptLectureView[];
}

/** GET /api/concepts/library under engine "team": module cards and lecture summaries; the
 *  lecture detail is fetched lazily (`src/lib/concepts/library-views.ts`). */
export interface ConceptTeamLibraryData {
  engine: "team";
  modules: ConceptModuleSummary[];
  lectures: ConceptLectureSummary[];
}

/** Everything GET /api/concepts/library can answer, told apart by `engine` (narrow on
 *  `engine === "team"`; the ladder variant has it absent or "ladder"). */
export type ConceptLibraryResponse = ConceptLibraryData | ConceptTeamLibraryData;

/* ── Step 4: the daily loop (deck, grading, refill) ─────────────────────────────────────── */

/** Answers per graded batch: one grader output stays inside the per-attempt API timeout. */
export const MAX_BATCH_QUESTIONS = 20;
/** Images per graded batch (scribbles + R plots): the route refuses more (400), so the
 *  client leaves answers that would overflow it as drafts, like the answer cap. */
export const MAX_BATCH_IMAGES = 20;
/** Question slots one writer call fills (grading stage 5 and refill). */
export const MAX_WRITE_SLOTS = 30;
/** Default daily cap (owner decision 1: 10 × the A cap); AppConfig.conceptDailyCap overrides. */
export const DAILY_CAP_DEFAULT = 60;

/**
 * The grade run's progress steps (1…5); done = 6. Step 1 claims (nothing spent), 2 is the
 * grader call, 3 is commit A (grades final: the client now fetches
 * GET /api/concepts/batches/<jobId> and shows the assessment), 4 is the writer call, 5 is
 * commit B. One entry per system/llm node of the flow map's grade phase.
 */
export const CONCEPT_GRADE_STEPS = {
  de: [
    "Antworten übernommen",
    "Der Prüfer bewertet",
    "Bewertet — dein Ergebnis ist da",
    "Nächste Fragen geschrieben",
    "Gespeichert",
  ],
  en: [
    "Answers taken over",
    "The examiner is grading",
    "Graded — your result is ready",
    "Next questions written",
    "Saved",
  ],
} as const;
export const CONCEPT_GRADE_DONE_STEP = CONCEPT_GRADE_STEPS.de.length + 1;
/** The step whose progress event means "the assessment can be fetched now". */
export const CONCEPT_GRADE_RESULT_STEP = 3;

/** The grade step labels in the account's language (English only for "english"). */
export function conceptGradeSteps(language: string): readonly string[] {
  return language === "english" ? CONCEPT_GRADE_STEPS.en : CONCEPT_GRADE_STEPS.de;
}

/** localStorage key of a typed v2 answer draft; never collides with v1's srs-draft-<itemId>-L<n>. */
export function conceptDraftKey(questionId: string): string {
  return `srs-cq-draft-${questionId}`;
}

export type ConceptQuestionKind = "first" | "normal" | "relearn" | "maintenance";
export type ConceptOutcome = "up" | "skip" | "maintain" | "relearned" | "lapse";

/** One due question on the desk. Never carries EXPECTED; only due concepts' questions appear. */
export interface ConceptDeckQuestion {
  id: string;
  conceptId: string;
  conceptName: string;
  rank: "A" | "B" | "C";
  lectureId: string;
  lectureTitle: string;
  subjectMain: string;
  semester: number;
  level: Stufe;
  kind: ConceptQuestionKind;
  /** 1 | 2, and how many slots the concept's cycle has. */
  slot: number;
  cycleSize: number;
  text: string;
  /** "grading" = claimed by a running batch: rendered locked ("wird bewertet"). */
  status: "open" | "grading";
  batchId: string | null;
  /** Estimated minutes (CONCEPT_MINUTES, RELEARN_MINUTES for relearn). */
  minutes: number;
  /** Due because of a planned exam pull (refresh or consolidation). */
  examPulled: boolean;
}

/** One sitting ("Runde"): about 10 questions of one module, lectures interleaved. */
export interface ConceptRound {
  key: string;
  subjectMain: string;
  semester: number;
  questions: ConceptDeckQuestion[];
}

/** GET /api/concepts/deck */
export interface ConceptDeckData {
  /** Berlin date of the deck, yyyy-mm-dd. */
  today: string;
  dailyCap: number;
  /** Questions graded today (Berlin day); the budget is dailyCap − gradedToday. */
  gradedToday: number;
  /** Today's planned rounds (within the budget, exam pulls near an exam always included). */
  rounds: ConceptRound[];
  /** Due questions left out by the cap (view-only deferral: no date written). */
  deferred: number;
  /** Sum of the planned questions' minutes. */
  minutes: number;
  /** Question debt of due tracked concepts: slots with no usable question. */
  debt: number;
  /** Concepts that need a question but are in write backoff (24 h after 2 failed writes). */
  backoff: number;
  /** Concepts without a final refresh before their module's next exam (the day cap was full). */
  unplacedExam: { subjectMain: string; semester: number; count: number; examDate: string }[];
  /** Live grading runs of the user (their questions render locked). */
  runningBatches: string[];
  /** A refill (concept_questions) run is live. */
  refillRunning: boolean;
  /** Tracked concepts falling due on each of the next 7 Berlin days, tomorrow first
   *  (yyyy-mm-dd): the empty desk says when the next questions come. */
  upcoming: { date: string; count: number }[];
  /** The account's engine; absent = "ladder" (every field above keeps its ladder meaning). */
  engine?: ConceptEngine;
  /** Engine "team": today's day view (minutes, Runden, results, exams). `rounds` stays the
   *  ladder's and is empty under "team". */
  day?: ConceptDayView;
}

/** POST /api/concepts/grade (JSON body; the reply is NDJSON). */
export interface ConceptGradeRequest {
  answers: { questionId: string; text: string }[];
  /** Scribbles: questionId of the question they belong to, a label ("Skizze 1") and a data
   *  URL or bare base64 PNG/JPEG/WebP. */
  sketches: { questionId: string; label: string; image: string }[];
  language: string;
}

/** One concept's result in a batch: dates, never the next question's text. */
export interface ConceptOutcomeView {
  conceptId: string;
  conceptName: string;
  lectureTitle: string;
  subjectMain: string;
  /** null while a sibling question of the cycle is still unanswered (the concept waits). */
  outcome: ConceptOutcome | null;
  mastery: number | null;
  before: { level: Stufe; phase: "review" | "relearn"; maintenance: number };
  after: { level: Stufe; phase: "review" | "relearn"; maintenance: number } | null;
  /** ISO start of the Berlin day the concept is next due, null while undecided. */
  nextDate: string | null;
  /** The next date is an exam pull (earlier than the ladder). */
  examPulled: boolean;
  /** B/C concepts that ride-along scores promoted into tracking in this batch. */
  promoted: { conceptId: string; name: string }[];
  leech: boolean;
}

/** One graded (or released/voided) question of a batch. */
export interface ConceptBatchQuestionView {
  id: string;
  conceptId: string;
  conceptName: string;
  lectureTitle: string;
  level: Stufe;
  kind: ConceptQuestionKind;
  text: string;
  answerText: string;
  /** graded | void (the grader flagged the question: replaced, never scored) | open (released). */
  status: "graded" | "void" | "open";
  mastery: number | null;
  coreGap: boolean;
  feedback: string;
  /** Retained images of this answer (sketches, R plots); empty once pruned. */
  sketches: { label: string; data: string; mimeType: string }[];
  /** An image existed but is no longer retained ("Skizze nicht mehr gespeichert"). */
  sketchDropped: boolean;
}

/** GET /api/concepts/batches/[id] */
export interface ConceptBatchView {
  id: string;
  status: "grading" | "graded" | "done" | "error" | "cancelled";
  createdAt: string;
  completedAt: string | null;
  questionCount: number;
  gradedCount: number;
  summary: string | null;
  /** Slots the writer stage left as question debt (repair heals them). */
  missing: number;
  questions: ConceptBatchQuestionView[];
  outcomes: ConceptOutcomeView[];
}
