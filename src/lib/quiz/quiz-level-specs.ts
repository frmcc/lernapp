/**
 * The cognitive-operation vocabulary the item parsers read (COGNITIVE_OPS, cognitiveOpFromLabel) and v1's
 * per-interval quiz specification — the NUMBERS its five `quiz_tag_*` prompts stated in prose. v1 left on
 * 2026-11-29 (its prompts: legacy/v1/README.md); the minutes estimate (`formatWorkingMinutes`) lost its last
 * reader on 2026-12-30, Statistik's „Heute fällig“. The rest of this header is the history of the table.
 *
 * Why this exists: the prompts demand a task band, an AQU band, a working-time
 * band, a short-recall cap and a cognitive mix, and nothing in the app has ever
 * checked whether the model met any of them (`===QUIZ_METADATA===` and
 * `===SELF_AUDIT===` are generated and read by nobody). A validator can only be
 * written against numbers it can reach, so the numbers move here — and
 * `tests/test-prompt-contract.ts` asserts this table still says exactly what
 * the prompts say, in BOTH languages, so the two can never drift.
 *
 * What did NOT move: the prose. `QUIZ_PROMPTS_DE/EN.quiz_tag_*` stay verbatim
 * and keep serving the single-call pipeline — the pedagogy around these numbers
 * was expensive to get right and is not something to paraphrase. This file
 * started out additive. It is now read AT RUNTIME by `quiz-generators5.ts` — the
 * architect plans against these bands under the `generators5` grant — so
 * changing a number here changes generated quizzes. (`quiz-audit.ts` reads it
 * too, but nothing calls `auditQuiz` in production yet; see its header.)
 *
 * `level` is the ladder index of v1's quiz levels, `INTERVAL_LABELS[level]` in srs.ts.
 * Use `intervalLabelFor(level, language)` for the human label — deliberately not
 * duplicated here.
 *
 * Mastery (Tag 180/365) and the remedial quiz are NOT in this table: they come
 * from `GRADE_PROMPTS.mastery_quiz` / `retry_quiz_fail`, which have a different
 * shape and no AQU band.
 */

/**
 * The cognitive-operation vocabulary. Not invented here — this is the exact
 * list the coverage ledger already pins ("Nutze als kognitive Stufen" /
 * "Use as cognitive levels"), so a plan that labels its tasks with these can be
 * carried straight into the ledger without a translation step.
 */
export const COGNITIVE_OPS = [
  "recall",
  "explanation",
  "comparison",
  "differentiation",
  "application",
  "vignette",
  "integration",
  "transfer",
  "critique",
  "synthesis",
] as const;

export type CognitiveOp = (typeof COGNITIVE_OPS)[number];

/** The ledger's own wording per operation, both languages. */
export const COGNITIVE_OP_LABELS: Record<CognitiveOp, { de: string; en: string }> = {
  recall:          { de: "Abruf",       en: "Recall" },
  explanation:     { de: "Erklärung",   en: "Explanation" },
  comparison:      { de: "Vergleich",   en: "Comparison" },
  differentiation: { de: "Abgrenzung",  en: "Differentiation" },
  application:     { de: "Anwendung",   en: "Application" },
  vignette:        { de: "Vignette",    en: "Vignette" },
  integration:     { de: "Integration", en: "Integration" },
  transfer:        { de: "Transfer",    en: "Transfer" },
  critique:        { de: "Kritik",      en: "Critique" },
  synthesis:       { de: "Synthese",    en: "Synthesis" },
};

/**
 * Every canonical operation named in a label, in the order they appear.
 *
 * Deliberately a substring search rather than an exact match: measured against
 * 15 real generated quizzes, models almost never write a bare operation. They
 * write compounds ("Erklärung + Exemplifikation", "Abgrenzung / Vergleich") and
 * annotate them ("Abruf (Definition, Benennung der Größen)"). An exact matcher
 * recognised barely a third of them and reported the rest as unknown, which
 * would have made every mix measurement meaningless.
 *
 * Returns [] for a template placeholder — a bracketed value, or one naming four
 * or more operations, is the ledger's own "[Abruf / Erklärung / Vergleich / …]"
 * line echoed instead of answered, not a task that does all of them.
 */
export function cognitiveOpsFromLabel(raw: string | null | undefined): CognitiveOp[] {
  const value = (raw || "").trim();
  if (!value || /^\[.*\]$/.test(value)) return [];
  const haystack = value.toLowerCase();
  const hits: { op: CognitiveOp; at: number }[] = [];
  for (const op of COGNITIVE_OPS) {
    const { de, en } = COGNITIVE_OP_LABELS[op];
    const at = [de, en]
      .map((label) => haystack.indexOf(label.toLowerCase()))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b)[0];
    if (at !== undefined) hits.push({ op, at });
  }
  if (hits.length >= 4) return []; // template echo, not a real answer
  return hits.sort((a, b) => a.at - b.at).map((h) => h.op);
}

/**
 * The PRIMARY canonical operation of a label — the first one named. One task
 * counts towards one bucket, so mix percentages stay interpretable; use
 * `cognitiveOpsFromLabel` when the secondary operations matter.
 *
 * Returns null for anything unrecognised: callers must decide what an unknown
 * operation means rather than get a silently wrong bucket.
 */
export function cognitiveOpFromLabel(raw: string | null | undefined): CognitiveOp | null {
  return cognitiveOpsFromLabel(raw)[0] ?? null;
}

/**
 * Atomic Question Units. The scale is shared by all five intervals (the "1 AQU
 * = … 4 AQU = …" block is identical in every prompt), and rule 7 pins each
 * task's point value to its AQU value — so these are also the only legal
 * per-task point values.
 */
export const AQU_MIN_PER_TASK = 1;
export const AQU_MAX_PER_TASK = 4;

/**
 * One slice of an interval's cognitive mix. `pct` is machine-checked against
 * the prompt; `ops` is NOT — the prompts describe their buckets in prose and
 * never name the ledger's operations, so the mapping from bucket to canonical
 * operation is an interpretation added here for the validator's benefit. It is
 * the one part of this file that is a judgement rather than a transcription.
 */
export interface CognitiveBucket {
  /** Target share of the quiz, in percent. Verified against the prompt. */
  pct: number;
  /** Canonical operations that count towards this bucket (interpretation). */
  ops: readonly CognitiveOp[];
  /** The prompt's own wording for this bucket, for prompt assembly + logs. */
  de: string;
  en: string;
}

export interface QuizLevelSpec {
  /** The ladder index (INTERVAL_LABELS). */
  level: 0 | 1 | 2 | 3 | 4;
  /** The legacy prompt key this row was transcribed from. */
  promptKey: "quiz_tag_1" | "quiz_tag_3" | "quiz_tag_7" | "quiz_tag_21" | "quiz_tag_60";
  /** Inclusive [min, max] number of tasks. */
  tasks: readonly [number, number];
  /** Inclusive [min, max] total AQU across the quiz. */
  aqu: readonly [number, number];
  /** Inclusive [min, max] estimated working time in minutes. */
  minutes: readonly [number, number];
  /** Hard cap on tasks that are pure short recall. */
  maxShortRecall: number;
  /** Target cognitive mix; percentages sum to 100. */
  mix: readonly CognitiveBucket[];
  /** The STUDENT_QUIZ heading line, verbatim from the prompt template. */
  heading: { de: string; en: string };
  /** The per-task target-length line, verbatim from the prompt template. */
  targetLength: { de: string; en: string };
}

export const QUIZ_LEVEL_SPECS: readonly QuizLevelSpec[] = [
  {
    level: 0,
    promptKey: "quiz_tag_1",
    tasks: [10, 14],
    aqu: [14, 18],
    minutes: [18, 25],
    maxShortRecall: 4,
    mix: [
      { pct: 60, ops: ["recall"], de: "aktiver Abruf von Kernbegriffen, Definitionen, Modellen, Befunden", en: "active recall of core terms, definitions, models, findings" },
      { pct: 25, ops: ["explanation"], de: "Erklärung in eigenen Worten", en: "explanation in one's own words" },
      { pct: 15, ops: ["differentiation"], de: "erste Abgrenzung/Fehlkonzept-Erkennung", en: "first differentiation/misconception recognition" },
    ],
    heading: {
      de: "QUIZ TAG 1 — ABRUFANKER UND GRUNDSTRUKTUR",
      en: "QUIZ DAY 1 — RETRIEVAL ANCHORS AND CORE STRUCTURE",
    },
    targetLength: {
      de: "Zielumfang: ca. 2–4 Sätze oder 3–5 Stichpunkte.",
      en: "Target length: approx. 2–4 sentences or 3–5 bullet points.",
    },
  },
  {
    level: 1,
    promptKey: "quiz_tag_3",
    tasks: [8, 12],
    aqu: [15, 19],
    minutes: [20, 25],
    maxShortRecall: 2,
    mix: [
      { pct: 25, ops: ["recall"], de: "kurzer Abruf zentraler Anker", en: "short recall of central anchors" },
      { pct: 35, ops: ["explanation"], de: "Verständnis und Erklärung", en: "understanding and explanation" },
      { pct: 25, ops: ["comparison", "differentiation"], de: "Vergleich/Abgrenzung", en: "comparison/differentiation" },
      { pct: 15, ops: ["application"], de: "einfache Anwendung oder eigenes Beispiel", en: "simple application or own example" },
    ],
    heading: {
      de: "QUIZ TAG 3 — VERSTÄNDNIS UND ERSTE VERKNÜPFUNG",
      en: "QUIZ DAY 3 — UNDERSTANDING AND FIRST CONNECTIONS",
    },
    targetLength: {
      de: "Zielumfang: ca. 4–6 Sätze oder strukturierte Stichpunkte.",
      en: "Target length: approx. 4–6 sentences or structured bullet points.",
    },
  },
  {
    level: 2,
    promptKey: "quiz_tag_7",
    tasks: [7, 10],
    aqu: [16, 20],
    minutes: [25, 30],
    maxShortRecall: 2,
    mix: [
      { pct: 15, ops: ["recall"], de: "Cold Recall zentraler Anker", en: "cold recall of central anchors" },
      { pct: 25, ops: ["differentiation", "comparison"], de: "Abgrenzung/Diskrimination ähnlicher Konzepte", en: "differentiation/discrimination of similar concepts" },
      { pct: 35, ops: ["vignette", "application"], de: "kleine Fallvignetten, Zuordnung und Begründung", en: "small case vignettes, assignment, and justification" },
      { pct: 25, ops: ["integration"], de: "Integration mehrerer Konzepte/Befunde", en: "integration of several concepts/findings" },
    ],
    heading: {
      de: "QUIZ TAG 7 — INTEGRATION UND DISKRIMINATION",
      en: "QUIZ DAY 7 — INTEGRATION AND DISCRIMINATION",
    },
    targetLength: {
      de: "Zielumfang: ca. 5–8 Sätze, besonders bei Vignetten.",
      en: "Target length: approx. 5–8 sentences, especially for vignettes.",
    },
  },
  {
    level: 3,
    promptKey: "quiz_tag_21",
    tasks: [6, 8],
    aqu: [17, 22],
    minutes: [30, 35],
    maxShortRecall: 1,
    mix: [
      { pct: 10, ops: ["recall"], de: "Cold Recall zentraler Anker", en: "cold recall of central anchors" },
      { pct: 25, ops: ["integration"], de: "Integration mehrerer Konzepte", en: "integration of several concepts" },
      { pct: 40, ops: ["transfer", "application", "vignette"], de: "Transfer/Fallanalyse/Theorieanwendung", en: "transfer/case analysis/theory application" },
      { pct: 25, ops: ["critique"], de: "Kritik, methodische Reflexion oder begründete Schlussfolgerung", en: "critique, methodological reflection, or justified conclusion" },
    ],
    heading: {
      de: "QUIZ TAG 21 — TRANSFER UND PRÜFUNGSNAHE ANWENDUNG",
      en: "QUIZ DAY 21 — TRANSFER AND EXAM-STYLE APPLICATION",
    },
    targetLength: {
      de: "Zielumfang: ca. 7–10 Sätze oder strukturierte Fallanalyse.",
      en: "Target length: approx. 7–10 sentences or a structured case analysis.",
    },
  },
  {
    level: 4,
    promptKey: "quiz_tag_60",
    tasks: [5, 7],
    aqu: [18, 24],
    minutes: [35, 45],
    maxShortRecall: 1,
    mix: [
      { pct: 20, ops: ["recall"], de: "Cold Recall zentraler Grundlagen ohne starke Hinweise", en: "cold recall of central fundamentals without strong cues" },
      { pct: 25, ops: ["synthesis"], de: "Synthese mehrerer Konzepte/Theorien/Befunde", en: "synthesis of several concepts/theories/findings" },
      { pct: 30, ops: ["application", "vignette"], de: "komplexe Anwendung oder Fallanalyse", en: "complex application or case analysis" },
      { pct: 25, ops: ["critique"], de: "Kritik, Evaluation, Methoden-/Designbewertung oder begründete Schlussfolgerung", en: "critique, evaluation, method/design assessment, or justified conclusion" },
    ],
    heading: {
      de: "QUIZ TAG 60 — LANGFRISTIGE SYNTHESE UND BACHELOR-MASTERY",
      en: "QUIZ DAY 60 — LONG-TERM SYNTHESIS AND BACHELOR-LEVEL MASTERY",
    },
    targetLength: {
      de: "Zielumfang: ca. 8–12 Sätze bei großen Aufgaben, gerne mit Unterpunkten.",
      en: "Target length: approx. 8–12 sentences for large tasks, sub-points welcome.",
    },
  },
] as const;

/** The spec for a generation stage. Throws rather than silently clamping: a
 *  caller asking for stage 5 wants the mastery prompt, which is not this table. */
export function quizLevelSpec(level: number): QuizLevelSpec {
  const spec = QUIZ_LEVEL_SPECS[level];
  if (!spec) throw new Error(`No quiz level spec for level ${level} (table covers 0–4)`);
  return spec;
}

/**
 * The AQU total a quiz of exactly `taskCount` tasks can actually reach, given
 * that every task is worth 1–4 AQU. Intersected with the interval's own band.
 *
 * Needed because the two bands are stated independently in the prompt and their
 * corners do not all meet: Tag 60 asks for 5–7 tasks AND 18–24 AQU, but five
 * tasks cap out at 20 AQU. A validator that checked the raw band would demand
 * an impossible plan. Returns null when no total satisfies both.
 */
export function aquRangeForTaskCount(spec: QuizLevelSpec, taskCount: number): [number, number] | null {
  const lo = Math.max(spec.aqu[0], taskCount * AQU_MIN_PER_TASK);
  const hi = Math.min(spec.aqu[1], taskCount * AQU_MAX_PER_TASK);
  return lo <= hi ? [lo, hi] : null;
}

/**
 * The working-time band the app should quote for ONE quiz at `level` —
 * the same [min, max] the interval's prompt states, in minutes.
 *
 * Additive: nothing above this line changes. It exists because the dashboard
 * and the Statistik tab used to quote a flat 7 minutes per due card, which the
 * app's own specification contradicts by a factor of three at every level.
 *
 * Off-table levels (mastery, Tag 180/365, and any future level) fall back to
 * the DEEPEST band: the mastery quiz asks for 5–7 tasks, exactly Tag 60's size,
 * so that band is a measured neighbour rather than an invented number. A
 * nonsense level lands on the same conservative row instead of throwing —
 * quoting a study estimate must never be able to break a dashboard.
 */
export function workingMinutesForLevel(level: number): readonly [number, number] {
  return (QUIZ_LEVEL_SPECS[level] ?? QUIZ_LEVEL_SPECS[QUIZ_LEVEL_SPECS.length - 1]).minutes;
}

/**
 * Total working time for a set of due quizzes, summed over their levels.
 * Returns the band, not a point estimate — a Tag-1 and a Tag-21 quiz differ by
 * ten minutes each, so a single number would be false precision.
 */
export function estimateWorkingMinutes(levels: Iterable<number>): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const level of levels) {
    const [lo, hi] = workingMinutesForLevel(level);
    min += lo;
    max += hi;
  }
  return { min, max };
}

/**
 * The same band as one finished SENTENCE FRAGMENT, e.g. "etwa 18–25 Minuten".
 *
 * Why a formatter and not just the numbers: the dashboard greeting and the
 * Statistik tile both quote this band, and each used to assemble its own
 * wording around `estimateWorkingMinutes`. They drifted — the tile said
 * "~18–25 Minuten" while the greeting said "etwa 18–25 Minuten" for the very
 * same due list, which reads like two different estimates. One formatter, one
 * phrasing.
 *
 * `language` follows the app-wide convention: English only for the explicit
 * "english" account language, German for everything else (the UI default).
 */
export function formatWorkingMinutes(levels: Iterable<number>, language: string): string {
  const { min, max } = estimateWorkingMinutes(levels);
  const en = language === "english";
  // NBSP between the figure and the unit throughout, exactly as both call sites
  // already wrote it (DIN 5008 in German; the English line matched it on
  // purpose) — the band must never wrap away from its unit.
  //
  // Nothing due gets no approximation word: "etwa 0 Minuten" reads like a hedge
  // about an exact zero.
  if (max === 0) return en ? "0\u00a0minutes" : "0\u00a0Minuten";
  const about = en ? "about" : "etwa";
  // A degenerate band (one level whose min equals its max) must not print
  // "18–18", and one single minute needs the singular noun in both languages.
  const value = min === max ? `${min}` : `${min}–${max}`;
  const unit = min === max && max === 1 ? (en ? "minute" : "Minute") : (en ? "minutes" : "Minuten");
  return `${about} ${value}\u00a0${unit}`;
}
