/**
 * The run contract of the Konzept-Lernen team engine (docs/concepts-team.md): the roles of the
 * agent team and the code steps between them, the task and run lifecycles, the static facts of
 * every role (model tier, step key, meter label, prompt keys, latency priors, failure mode),
 * the call cap of every run kind, and the run views the queue badge and the admin read.
 *
 * Pure: no I/O, and only the policy object as a value import, so client code may import it.
 * No LLM decides anything here; the DAG, the caps and the lanes are code (concept-team-dag.ts,
 * concept-team-policy.ts). The ladder engine's call budget stays
 * `src/lib/concepts/concept-contract.ts › CONCEPT_CALL_BUDGET`.
 */
import type { ConceptMeterLabel } from "@/lib/concepts/concept-contract";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";

/* ── roles, tiers, statuses ───────────────────────────────────────────────────────────── */

/** The LLM roles: knowledge (reader, transcriber … reviser), authors, the item checker, graders, the Hörsaal memo and the
 *  attach reader; [2026-11-28] the team lead; [2026-11-29] the brief director; [2026-12-30] a module's tutor and the author
 *  of the follow-up questions (appended last). */
export const TEAM_ROLES = [
  "goal_reader", "reader", "transcriber", "builder", "verifier", "linker", "reviser",
  "author_quick", "author_depth", "author_closed", "author_relearn", "author_holdout",
  "author_procedure", "author_integration", "item_check",
  "grader_micro", "grader_deep", "grader_audit", "appeal",
  "hall_memo",
  "attach_reader",
  "lead",
  "brief_design",
  "tutor", "author_follow",
] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
/** [owner, 2026-10-19] The graders' priors re-based (micro 20/36 s, deep, audit, appeal 60/108 s before): the Entwicklungspsychologie
 *  test's micro calls took a median 180 s (p90 234 s) on the Abo at high effort, 8 of 121 ran into the old 4 min and left their answers
 *  ungraded; now 90/160 s, so 8 min. The roles whose deadline stays clamp(3 × p95, 4 min, 20 min)
 *  (`concept-team-policy.ts › roleDeadlineMs`): the graders and the appeal (he waits for them), the
 *  Hörsaal memo and the brief director (one short reply, his press waits for it). Every other model role may run the 20 min ceiling — at high effort the Abo's
 *  flash writes up to ≈ 46k tokens a builder call, and 4 of the first 6 builder calls of a 21-page
 *  preview (agy 1.3.1) ran into the old 11 min (3 × p95), one chunk on all three attempts. */
export const SHORT_DEADLINE_ROLES: ReadonlySet<TeamRole> = new Set<TeamRole>(["grader_micro", "grader_deep", "grader_audit", "appeal", "hall_memo", "brief_design"]);
/** The code steps of a run (the code lane; no model call). */
export const CODE_ROLES = ["intake", "barrier", "plan_night", "plan_week", "assemble_mock", "resolve"] as const;
export type CodeRole = (typeof CODE_ROLES)[number];
export type TaskRole = TeamRole | CodeRole;
export type ModelTier = "pro" | "flash";
/** The EXISTING PIPELINE_STEPS key a role's PRO tier resolves through (D9): reading and
 *  building → blueprint, authoring → next_quiz, grading → copruefer. */
export type TeamStepKey = "blueprint" | "next_quiz" | "copruefer";
/** Every flash-tier task resolves through this key, whatever its role. */
export const FLASH_STEP_KEY = "topic_scan" as const;

export type TaskStatus = "queued" | "running" | "reducing" | "done" | "failed" | "parked" | "cancelled" | "skipped";
/** `parked` is open: it resumes by itself once its notBefore has passed. */
export const TERMINAL_TASK_STATUSES: readonly TaskStatus[] = ["done", "failed", "cancelled", "skipped"];
/** A task is ready (claimable) now: no pending dep and no notBefore in the future — the queue's claims and counts
 *  (`concept-team-queue.ts`, a where clause). */
export const readyWhere = (now: Date) => ({ depsPending: 0, OR: [{ notBefore: null }, { notBefore: { lte: now } }] });
/** [owner, 2026-10-23] D4: a practice micro grade waits `CONCEPT_POLICY.team.microHoldMs` (its notBefore) for the answers
 *  he gives meanwhile (`concept-grade-hold.ts`). A held task is FRESH — queued, never claimed (attempts 0), never parked —
 *  and only such a task is taken early as a coalesced sibling (`siblingWhere`) or flushed: a parked or backed-off task
 *  keeps its own wait. */
export const HELD_TASK = { role: "grader_micro", status: "queued", attempts: 0, parkCount: 0 } as const;
/** The siblings a lead may take along (`concept-team-queue.ts › claimSiblingsForCoalescing`): ready ones
 *  (`readyWhere`), and for a grader_micro lead also a held one whatever its notBefore (`HELD_TASK`). */
export function siblingWhere(role: string, now: Date) {
  const ready = readyWhere(now);
  return role === "grader_micro" ? { ...ready, OR: [...ready.OR, HELD_TASK] } : ready;
}
export type ParkReason = "quota" | "long_park" | "credits";
export type RunKind = "upload" | "import" | "sheet" | "grade" | "mock" | "appeal" | "merge" | "night" | "week" | "reverify" | "hall" | "attach" | "brief";
export type RunStatus = "queued" | "running" | "parked" | "done" | "degraded" | "failed" | "cancelled";
/** Why a drain was started or noted (`ConceptDrainer.kickReason`). */
export type KickReason = "upload" | "grade" | "deck" | "poll" | "tick" | "continue" | "resume" | "appeal" | "report" | "tap" | "import" | "sheet" | "regrade" | "hall" | "attach" | "brief";
/** Claim order: lower first. 0 = he waits for it (graders, appeal, equivalence checks). */
export const PRIORITY_CLASS = { interactive: 0, uploadFirst: 1, upload: 2, night: 3, week: 4, backfill: 5 } as const;
export type PriorityClass = (typeof PRIORITY_CLASS)[keyof typeof PRIORITY_CLASS];
/** What a role's final failure does: degrade the run (the role's onFailed) or fail it. */
export type OnFail = "degrade" | "fail_run";
export type TeamPhaseKey = "read" | "facts" | "check" | "quick" | "link" | "depth" | "closed" | "grade" | "audit" | "author" | "integrate" | "hall" | "tutor" | "lead";

/* ── the role table (book §4.4) ───────────────────────────────────────────────────────── */

/**
 * Decision (c) of the Hämatologie review (2026-09-29): the two knowledge roles that ran flash
 * until P9b — the source verifier (every claim chunk, not only the high-risk ones) and the
 * construct builder family — run on the pro TIER. ONE edit flips either back: every place that
 * sets their tier reads it through `knowledgeTier` (ROLE_STATIC.verifier here,
 * `concept-knowledge.ts › planBuilderTasks` and its repair task, `concept-verify.ts ›
 * planVerifyTasks`, `team-knowledge-reducers.ts › tierFor`; the flow map's two nodes follow by
 * hand, `tests/test-concept-flow.ts` pins them).
 *
 * [P9f, owner override 2, 2026-10-01] The tier is the role structure (risk classes, batching), not
 * the model: under `src/lib/team/team-models.ts › TEAM_ALL_FLASH` every tier — this one too — runs
 * the team's flash (≥ 3.8, `› TEAM_ABO_FLASH_FLOOR`); decision (c)'s revert rule is gone, run 5
 * measures all-flash against run 4's pro and the owner decides. Where a rule says „pro“ it means
 * the team's verify model: a picture-read fact is verified with its page image, risk facts go to
 * the verifier. A fact's `verifiedBy` "pro" stays the stored label for „verified by the team
 * verifier“ — no rename, no migration —; the model that served it is its task's `servedModel`.
 */
export const KNOWLEDGE_PRO_TIERS: Readonly<{ verifier: boolean; constructBuilder: boolean }> = { verifier: true, constructBuilder: true };
/** The tier a knowledge role of KNOWLEDGE_PRO_TIERS runs on: pro while its flag is set, else flash. */
export function knowledgeTier(role: keyof typeof KNOWLEDGE_PRO_TIERS): ModelTier {
  return KNOWLEDGE_PRO_TIERS[role] ? "pro" : "flash";
}
/** Both knowledge tiers at once: the construct builder's and the low-risk verifier's. */
export interface KnowledgeTiers { construct: ModelTier; verifier: ModelTier }
export const knowledgeTiers = (): KnowledgeTiers => ({ construct: knowledgeTier("constructBuilder"), verifier: knowledgeTier("verifier") });

export interface RoleStatic {
  /** Default tier; a task may carry an override (the verifier's recheck and patch tasks,
   *  escalations, the construct builder by `knowledgeTier`). */
  tier: ModelTier;
  /** The family's pro key; a flash task resolves through FLASH_STEP_KEY instead. */
  stepKey: TeamStepKey;
  meterLabel: ConceptMeterLabel;
  /** Pair-file prompt keys in composition order. `{family}` is filled from the task input
   *  (builder: study|theory|precision|construct|procedure), `{scope}` from the attachment (attach reader: "" a lecture's file,
   *  "_module" a module seminar). Addenda the composer adds by rule
   *  — `studentContextFor`, the grade notation and R addenda — are not keys and not listed. */
  promptKeys: readonly string[];
  /** Latency priors [J]; a short role's deadline is clamp(3 × p95, 4 min, 20 min), every other
   *  model role's the 20 min ceiling (`› SHORT_DEADLINE_ROLES`). Measurements
   *  of the team preview runs on real lectures replace them. */
  p50Ms: number; p95Ms: number;
  maxAttempts: number;
  onFail: OnFail;
  /** The run view's phase when a task has no groupKey. */
  phase: TeamPhaseKey;
  /** grader_micro only: sibling answers joined into one call at claim. */
  coalesce?: { max: number };
}

const S = 1000;
const role = (
  tier: ModelTier, stepKey: TeamStepKey, meterLabel: ConceptMeterLabel, promptKeys: readonly string[],
  p50s: number, p95s: number, phase: TeamPhaseKey, onFail: OnFail = "degrade",
): RoleStatic => ({ tier, stepKey, meterLabel, promptKeys, p50Ms: p50s * S, p95Ms: p95s * S, maxAttempts: 3, onFail, phase });

/**
 * Every role's static facts. The builder's priors are the pro family's (a flash construct
 * builder, when KNOWLEDGE_PRO_TIERS sends it back, is faster: 75/135 s); the verifier's tier is
 * `knowledgeTier("verifier")` (its priors the flash ones, remeasured by the re-run), the item
 * check runs flash and escalates to its family's pro key; the transcriber reads the upload's
 * picture-body pages beside the Reader (decision (b), one call per source, split above
 * `CONCEPT_POLICY.team.transcribePagesPerCall`; up to 12 page images a call, hence the builder's
 * priors) and degrades — its pages stay figure facts — instead of failing the run; the team's
 * appeal meters under the ladder's `concept_appeal`. [2026-10-15] The verifier's, item check's and
 * quick author's p95 are re-based to the Abo's ≈ 95–145 tok/s since 2026-10-06 (deadlines 11, 7
 * and 9 min then; were 5, 5 and 7; [owner, 2026-10-19] every long role's is the 20 min ceiling now). [2026-10-15] The goal reader (owner's request: the lecturer's own
 * objectives and check questions, `concept-goals.ts`) is one flash call over the upload's slide text
 * before the readers; it degrades — the readers then go without LECTURER_GOALS — instead of failing.
 */
export const ROLE_STATIC: Record<TeamRole, RoleStatic> = {
  goal_reader: role("flash", "blueprint", "concept_team_goals", ["concept_goals", "concept_grounding"], 40, 120, "read"),
  reader: role("pro", "blueprint", "concept_team_reader", ["concept_read", "concept_read_goals", "concept_grounding"], 150, 270, "read", "fail_run"),
  transcriber: role("pro", "blueprint", "concept_team_transcriber", ["concept_transcribe", "concept_grounding"], 120, 216, "read"),
  builder: role("pro", "blueprint", "concept_team_builder", ["concept_build", "concept_build_{family}", "concept_build_output", "concept_grounding"], 120, 216, "facts"),
  verifier: role(knowledgeTier("verifier"), "blueprint", "concept_team_verifier", ["concept_verify", "concept_grounding"], 50, 220, "check"),
  linker: role("pro", "blueprint", "concept_team_linker", ["concept_link", "concept_grounding"], 80, 144, "link"),
  reviser: role("pro", "blueprint", "concept_team_reviser", ["concept_revise", "concept_grounding"], 50, 90, "integrate"),
  author_quick: role("flash", "next_quiz", "concept_team_quick", ["concept_quick_author", "concept_language"], 70, 180, "quick"),
  author_depth: role("pro", "next_quiz", "concept_team_depth", ["concept_depth_author", "concept_depth_forms", "concept_kind_forms", "concept_language"], 130, 234, "depth"),
  author_closed: role("pro", "next_quiz", "concept_team_closed", ["concept_closed_author", "concept_language"], 120, 216, "closed"),
  author_relearn: role("pro", "next_quiz", "concept_team_relearn", ["concept_relearn_author", "concept_kind_forms", "concept_language"], 90, 162, "author"),
  author_holdout: role("pro", "next_quiz", "concept_team_holdout", ["concept_holdout_author", "concept_depth_forms", "concept_kind_forms", "concept_language"], 150, 270, "author"),
  author_procedure: role("pro", "next_quiz", "concept_team_procedure", ["concept_procedure_author", "concept_language"], 150, 270, "author"),
  author_integration: role("pro", "next_quiz", "concept_team_integration", ["concept_integrator", "concept_kind_forms", "concept_language"], 120, 216, "integrate"),
  item_check: role("flash", "next_quiz", "concept_team_check", ["concept_item_check", "concept_language"], 50, 140, "check"),
  grader_micro: {
    ...role("flash", "copruefer", "concept_team_micro", ["concept_micro_grade", "concept_language"], 90, 160, "grade"),
    coalesce: { max: CONCEPT_POLICY.team.microCoalesce },
  },
  grader_deep: role("pro", "copruefer", "concept_team_grader", ["concept_deep_grade", "concept_language"], 90, 160, "grade"),
  grader_audit: role("pro", "copruefer", "concept_team_audit", ["concept_deep_grade", "concept_language"], 90, 160, "audit"),
  appeal: role("pro", "copruefer", "concept_appeal", ["concept_appeal", "concept_language"], 90, 160, "grade"),
  // [2026-10-19] The Hörsaal memo (docs/concepts-hall.md › "Step 2: Zum Merken"): one slide as a one-page PDF, one short
  // reply. Degrades: a slide without a memo says so, never a failed run. Priors until the first Abo runs measure them.
  hall_memo: role("flash", "next_quiz", "concept_team_hall_memo", ["concept_hall_memo", "concept_language"], 45, 120, "hall"),
  // [2026-10-28] Kontrollfragen and seminar slides attached to a lecture
  // (docs/concepts-team-upload.md › "Kontrollfragen und Seminare"): two independent calls (passes, owner B1) map the file
  // onto the lecture's slides and units, code unions them. Degrades: a failed pass leaves the other's mapping, both nothing.
  attach_reader: role("flash", "blueprint", "concept_team_attach", ["concept_attach{scope}", "concept_grounding"], 40, 120, "read"),
  // [2026-11-28] The team lead (docs/concepts-lead.md): at most one call a night, planned by `plan_night` only when his
  // inputs changed (`concept-lead-brief.ts › leadDue`); it reads code's brief and the tutors' pictures, writes notes and picks the answers to ask back about. Degrades: a
  // failed call leaves no note that night. Its model and level: /admin › „Modelle“ › „Je Rolle“ › „Haupttutor“.
  lead: role("flash", "next_quiz", "concept_team_lead", ["concept_lead", "concept_language"], 60, 150, "lead"),
  // [2026-11-29] The brief director (docs/concepts-brief.md): ONE call per lecture brief — it reads the
  // lecture's stored line of argument, Kern and learning goals (no file) and writes the creative direction NotebookLM's
  // short video or audio brief gets as its instruction. Degrades: a failed call leaves the brief row with a retryable
  // error, never a brief without a direction. Priors until the first Abo runs measure them.
  brief_design: role("flash", "next_quiz", "concept_team_brief_design", ["concept_brief_design", "concept_language"], 30, 90, "author"),
  // [2026-12-30] The tutors (docs/concepts-tutors.md): a module's tutor reads his real answers and says how he thinks — one
  // call per module he answered in, planned by `plan_night`; the follow-up author writes the questions the head tutor (role
  // `lead`) comes back with, ONE call a night. Both degrade: no picture or no follow-up that night, everything else as always.
  tutor: role("flash", "next_quiz", "concept_team_tutor", ["concept_tutor", "concept_language"], 90, 220, "tutor"),
  author_follow: role("flash", "next_quiz", "concept_team_follow", ["concept_follow_author", "concept_language"], 45, 120, "author"),
};

/* ── run caps (the one call budget of a run; docs/concepts-team.md › "Run caps") ─────── */

/** Calls per run. An upload's cap grows with the larger of its text and content pages (`teamRunCap`), a Hörsaal
 *  deck's with its pages (`hallRunCap`, `hall` its cap for one page); every other kind is fixed (`attach`: its two mapping
 *  passes, each with one retry or format reminder; `brief`: one lecture brief's one direction call and its two retries). „Fortsetzen“ raises a
 *  stopped run's cap once by 50 %. [owner, 2026-10-23] A Runde's grade run 80 (was 40): every typed answer reaches the AI.
 *  [2026-12-30] A night 38 (was 30): the tutors' ≤ 7 calls and one retry come on top, never out of the authors' 30. */
export const TEAM_RUN_CAPS: Record<RunKind, number> = {
  upload: 40, import: 40, sheet: 20, grade: 80, mock: 40, appeal: 3, merge: 4, night: 38, week: 12, reverify: 10, hall: 2, attach: 4, brief: 3,
};
/** An upload gets TEAM_RUN_CAPS.upload per started block of this many pages (the larger of its
 *  text and content pages) … */
export const TEAM_UPLOAD_CAP_PAGES = 30;
/** … up to this many calls. */
export const TEAM_UPLOAD_CAP_MAX = 120;

/**
 * The call cap of a new run: upload 40 × ceil(max(1, pages) / 30), at most 120 (a missing or
 * broken page count counts as 1 page); every other kind its fixed cap. `pages` is the larger of
 * the upload's text and content pages (`concept-team-runs.ts › runCapPages`, read by `› createRun`).
 *
 * [P9h5, X15 c] Content pages (`concept-pages.ts › contentPagesOf`: picture-body pages too) size the
 * cap beside the text pages (SYS-13 ≡ speed-SP11-3): in prod's shape (knowledge, items and linkers in
 * one run) run 10 (Statistik I) needed 33 of its 40 calls and run 11 (Psychosomatik) 53 of its 80 — a
 * deck of Psychosomatik's shape at 30 text pages would get 40 and stop mid-items; run 9 (Hämatologie, 65
 * text and 66 content pages) gets 120 either way. The larger of both keeps the text-page cap as a
 * floor: content pages leave out exact repeats and body-sparse pages.
 */
export function teamRunCap(kind: RunKind, pages?: number): number {
  const base = TEAM_RUN_CAPS[kind];
  if (kind !== "upload") return base;
  const count = typeof pages === "number" && Number.isFinite(pages) ? Math.max(1, pages) : 1;
  return Math.min(TEAM_UPLOAD_CAP_MAX, base * Math.ceil(count / TEAM_UPLOAD_CAP_PAGES));
}

/**
 * [2026-10-19] The `hall_memo` calls of a Hörsaal deck (docs/concepts-hall.md › "Step 2: Zum Merken"): one per page, at
 * most `CONCEPT_POLICY.hall.maxPages`; a missing or broken page count counts as 1 page.
 */
export function hallMemoPages(pageCount: number): number {
  const n = Number.isFinite(pageCount) ? Math.floor(pageCount) : 0;
  return Math.min(CONCEPT_POLICY.hall.maxPages, Math.max(1, n));
}

/** A Hörsaal deck's call cap: twice its calls, so every slide may be asked once more — 24 pages make 24 calls under a cap
 *  of 48, the most 2 × 120 = 240 (`concept-team-runs.ts › createRun` takes it as `callCap`). */
export function hallRunCap(pageCount: number): number {
  return TEAM_RUN_CAPS.hall * hallMemoPages(pageCount);
}

/* ── [P16, SYS-13 ≡ X15 c] the item and link allowance of an upload or import run ─────── */

/** Calls per Reader topic (one topic lecture of the upload) that its first questions, their blind checks and its
 *  linkers may use beyond what the knowledge spent: run 10 used 7 (2 topics, 12 item + 2 link calls). */
export const TEAM_ITEM_LINK_CALLS_PER_TOPIC = 10;
/** … and never fewer: run 11 (Psychosomatik, 49 pages) used 17 item attempts + 3 linkers (53 of 80 in prod's shape),
 *  run 13 (Statistik I, 28 text pages) 14 item attempts, 3 of them failed, + 2 linkers. */
export const TEAM_ITEM_LINK_CALLS_MIN = 24;

/**
 * The allowance an upload or import run grants its items and links: max(MIN, PER_TOPIC × topics), the topic count at
 * least 1 (a missing or broken count counts 1). The run's first item plan and its c2 barrier each raise the call cap to
 * at least the calls already made plus this (`src/lib/concepts/concept-team-allowance.ts › grantItemLinkAllowance`),
 * so knowledge that used its page-sized cap never starves the items, and a runaway item loop still stops.
 */
export function itemLinkAllowance(topics: number): number {
  const n = Number.isFinite(topics) ? Math.max(1, Math.floor(topics)) : 1;
  return Math.max(TEAM_ITEM_LINK_CALLS_MIN, TEAM_ITEM_LINK_CALLS_PER_TOPIC * n);
}

/** The six stages an upload run shows (the queue badge's dots, in this order; „Verknüpfen“ only while `CONCEPT_POLICY.linker.on`). */
export const TEAM_UPLOAD_PHASES: readonly { key: TeamPhaseKey; de: string; en: string }[] = [
  { key: "read", de: "Lesen", en: "Reading" },
  { key: "facts", de: "Karten & Fakten", en: "Cards & facts" },
  { key: "check", de: "Prüfen", en: "Checking" },
  { key: "quick", de: "Erste Fragen", en: "First questions" },
  { key: "link", de: "Verknüpfen", en: "Linking" },
  { key: "depth", de: "Tiefenfragen", en: "Deep questions" },
];

/* ── run views (GET /api/concepts/team/runs, …/runs/[id]) ─────────────────────────────── */

/** One phase of a run: its tasks grouped by groupKey (fallback ROLE_STATIC.phase). */
export interface TeamPhaseView { key: TeamPhaseKey; label: string; status: "queued" | "running" | "done" | "error"; done: number; total: number; note: string | null }
/** Admin only: one task with what served it. `tier` = the task's override or its role's default
 *  (null for a code step); tokens and `ms` sum every call of the task (P9b: retries included). */
export interface TeamTaskDebugView {
  key: string; role: TaskRole; status: TaskStatus; attempts: number; calls: number;
  login: string | null; model: string | null; servedModel: string | null; provider: "abo" | "api" | "muse" | null;
  tier: ModelTier | null; inputTokens: number | null; outputTokens: number | null;
  ms: number | null; warnings: string[]; error: string | null;
}
/** One role's calls of a run at one tier, with the tokens they reported. */
export interface TeamRoleTokens { role: TeamRole; tier: ModelTier; calls: number; input: number; output: number }
/** The tokens a run's calls reported: in total and per role and tier (roles in TEAM_ROLES order,
 *  pro before flash; a role without a call is left out). A build (upload, import) carries its
 *  output budget (`concept-team-tokens.ts › tokenBudgetOf`: the floor
 *  `CONCEPT_POLICY.team.lectureOutputTokenBudget` or a rate per text page); over it, `overBudget`
 *  warns — never a stop. Other runs: budget null. */
export interface TeamRunTokens { input: number; output: number; byRole: TeamRoleTokens[]; budget: number | null; overBudget: boolean }
/** Upload and import runs (P9b Should 9): what he studies — teachable T1/T2 facts; T3 is the
 *  library — per topic lecture, and the Reader-T1 units without a studied fact, from the coverage
 *  the upload's lectures store (`concept-upload-store.ts › computeAndStoreCoverage`); [P9c] per
 *  topic its set rows and their studied members, per studied tier its memory rows by kind and the
 *  slots they weigh (`concept-settle-coverage.ts › StudiedRows`). */
export interface TeamStudiedView {
  topics: { lectureId: string; title: string; t1: number; t2: number; t3: number; units: number; studiedUnits: number; sets: number; setMembers: number }[];
  t1UnitsWithout: string[]; studiedFacts: number;
  rows: Record<"T1" | "T2", { fact: number; set: number; core: number; procedure: number; slots: number }>;
}
/** One run as the queue and the admin see it. Never carries keys, `expected` or item text. */
export interface TeamRunView {
  id: string; jobId: string | null; kind: RunKind; status: RunStatus; label: string;
  createdAt: string; completedAt: string | null;
  phases: TeamPhaseView[];
  waiting: { reason: ParkReason; until: string | null } | null;
  counts: { factsVerified: number; factsDropped: number; itemsLive: number; itemsRejected: number; graded: number; pending: number; ungraded: number };
  /** What its calls spent, per role and in total, with the lecture budget's warning. */
  tokens: TeamRunTokens;
  /** A build run whose upload stored its coverage: what he studies (absent otherwise). */
  studied?: TeamStudiedView;
  /** Code-built, in the UI language (a build over its token budget says so). */
  message: string;
  /** Grade and mock runs: the attempt ids graded so far. */
  graded?: string[];
  /** Admin only. */
  tasks?: TeamTaskDebugView[];
}
export interface TeamRunsData { runs: TeamRunView[] }
