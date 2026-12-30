/**
 * The queue policy of the Konzept-Lernen team engine (docs/concepts-team.md): role deadlines,
 * the claim order, the slice launch rule, which lane may take which task (the single-login
 * sitting rule and its two bounded exceptions), failure classes and what each one does, park
 * ladders and the runs' housekeeping ages. The night and week periods, the poll kick and the
 * grading priority: `src/lib/concepts/concept-team-periods.ts` (R17, P9i2).
 *
 * Pure: no I/O, no model call, no billing import and no llm import but the pure quota-text
 * (`src/lib/llm/gemini-cli-quota-text.ts`: [P9i2] the login bench and these classes read agy's
 * quota texts one way) — a failure is matched by its `name` and its lower-cased message (a
 * SubscriptionOnlyError by its „Grund:“ reason), so the class names of src/lib/llm,
 * src/lib/billing, src/lib/jobs and src/lib/team are read as strings here. Every tunable number
 * comes from `src/lib/concepts/concept-policy.ts › CONCEPT_POLICY` (passed as `team`, so the
 * suites and the semester simulation can vary it); the rest are the fixed rules of the design
 * (clamp bounds, the housekeeping ages).
 */
// SECTIONS (grep "^// §"): §1 deadlines and order · §2 lanes · §3 failures · §4 runs: resume, housekeeping
import { runErrorText } from "@/lib/concepts/concept-error-text";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import {
  CODE_ROLES, PRIORITY_CLASS, ROLE_STATIC, SHORT_DEADLINE_ROLES,
  type CodeRole, type ParkReason, type TaskRole, type TeamRole,
} from "@/lib/concepts/concept-team-contract";
import { nextNightStart } from "@/lib/concepts/concept-team-periods";
import { isContentBlock } from "@/lib/concepts/concept-transcribe";
import { QUOTA_REPROBE_MS, QUOTA_RESET_SLACK_MS, QUOTA_WORDS, loginLines, resetInMs } from "@/lib/llm/gemini-cli-quota-text";

type TeamPolicy = ConceptPolicy["team"];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// §1 deadlines and order

/** A role's deadline is clamp(3 × p95, 4 min, 20 min) (ROLE_STATIC's priors). */
export const DEADLINE_P95_FACTOR = 3;
export const DEADLINE_MIN_MS = 4 * MINUTE;
export const DEADLINE_MAX_MS = 20 * MINUTE;

const CODE_ROLE_SET: ReadonlySet<string> = new Set(CODE_ROLES);
export function isCodeRole(role: string): role is CodeRole {
  return CODE_ROLE_SET.has(role);
}

/**
 * [P9e, third-run Could 4; re-based 2026-10-15] The transcriber's deadline: the Abo serves
 * ≈ 95–145 tokens a second since 2026-10-06 (≈ 375 before), so run 12's largest transcript
 * (61.9k tokens, 10 pages) needs ≈ 9 min; 20 min (was 10, 5). Whole minutes, since agy's
 * `--print-timeout` counts in them. A transcriber that times out fails at once
 * (`failureAction`), so its pages are read again in groups — never resent whole.
 */
export const TRANSCRIBER_DEADLINE_MS = DEADLINE_MAX_MS;

/** How long one call of the role may take before it counts as timed out; it also sets the
 *  task lease (deadline + `taskLeaseSlackMs`) and the agy `--print-timeout`. A code step has
 *  no model call and gets the floor; the transcriber has its own (`TRANSCRIBER_DEADLINE_MS`).
 *  A role this build no longer knows (a stored row of a removed role, e.g. the Hörsaal story's,
 *  2026-10-19) gets the floor too: the executor fails it before any call. */
export function roleDeadlineMs(role: TaskRole): number {
  if (isCodeRole(role)) return DEADLINE_MIN_MS;
  if (role === "transcriber") return TRANSCRIBER_DEADLINE_MS;
  if (ROLE_STATIC[role as TeamRole] && !SHORT_DEADLINE_ROLES.has(role as TeamRole)) return DEADLINE_MAX_MS;
  const p95 = ROLE_STATIC[role as TeamRole]?.p95Ms ?? 0;
  return Math.min(DEADLINE_MAX_MS, Math.max(DEADLINE_MIN_MS, DEADLINE_P95_FACTOR * p95));
}

/** The claim order: priorityClass ascending, priority descending, oldest first. */
export function taskOrder(
  a: { priorityClass: number; priority: number; createdAt: Date | number },
  b: { priorityClass: number; priority: number; createdAt: Date | number },
): number {
  if (a.priorityClass !== b.priorityClass) return a.priorityClass - b.priorityClass;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return +a.createdAt - +b.createdAt;
}

/** A slice launches a call only while it is younger than `sliceLaunchMs` (45 min) AND the
 *  call's deadline still ends inside `sliceHardMs` (55 min); otherwise the next slice takes it. */
export function launchAllowed(sliceStartMs: number, nowMs: number, deadlineMs: number, team: TeamPolicy = CONCEPT_POLICY.team): boolean {
  const elapsed = nowMs - sliceStartMs;
  return elapsed < team.sliceLaunchMs && elapsed + deadlineMs <= team.sliceHardMs;
}

// §2 lanes

/** One sequential loop of the drainer: one agy session slot of an Abo login, the API, or code
 *  steps. `index` is the lane's position among the Abo lanes, which run slot-major (every
 *  login's slot 0 first, `src/lib/team/team-drain.ts › lanesFor`): lane 0 is the first login's
 *  slot 0, kept for interactive work. */
export interface LaneSpec { id: string; kind: "abo" | "api" | "code"; loginId: string | null; email: string | null; index: number }

/** Lane ids as stored in `ConceptTask.laneId`: `abo:<loginId>` (an Abo login's slot 0, the id
 *  of the one lane per login before P9i), `abo:<loginId>:<k>` (its slot k ≥ 1), `api:<n>`,
 *  `code`. A login id is a cuid or "builtin", never with a ':'. Stale recovery reads the login
 *  back out of the id (`laneLoginId`) to set `avoidLoginId`. */
export const CODE_LANE_ID = "code";
export function aboLaneId(loginId: string, slot = 0): string {
  return slot > 0 ? `abo:${loginId}:${slot}` : `abo:${loginId}`;
}
export function apiLaneId(index: number): string {
  return `api:${index}`;
}
/** The Gemini login a lane id names: `abo:<loginId>` and every slot `abo:<loginId>:<k>` →
 *  loginId; the API and code lanes name none; any other non-empty id is taken as a bare login id. */
export function laneLoginId(laneId: string | null | undefined): string | null {
  if (!laneId) return null;
  if (laneId.startsWith("abo:")) return laneId.slice(4).replace(/:\d+$/, "") || null;
  if (laneId === CODE_LANE_ID || laneId.startsWith("api:")) return null;
  return laneId;
}

/** What the drainer knows about the student and the login when a lane picks. */
export interface LaneContext {
  /** Abo lanes of this slice: logins × session slots (0 when the account has no Abo login); [P9i2, K3] the drainer
   *  counts only unbenched ones, and an Abo lane's `index` is its place among them (`team-drain.ts › Slice.accepts`). */
  aboLanes: number;
  /** [P9i2, O2] Distinct logins among those lanes; absent = 1. */
  aboLogins?: number;
  /** His last activity is younger than `sittingMs` (`isSitting`). */
  sitting: boolean;
  /** This lane's login made ≥ `loginBackgroundCallsPerHour` background calls in the last hour
   *  (all its slots together: the budget is the login's, not the lane's). */
  paced: boolean;
  /** Polite yield: he has a live pipeline job of his own that uses the same Abo. */
  yielding: boolean;
  /** `ConceptDrainer.quotaPauseUntil` lies in the future, or [P9h3] has passed with a probe running (`› quotaHold`). */
  quotaPaused: boolean;
  /** An interactive task (class 0: a grade, an appeal, the Runde's own authoring) is queued
   *  or running for him. Unknown (undefined) never opens exception (a). */
  interactiveOpen?: boolean;
  /** Milliseconds since his last submitted attempt (null = none known). */
  sinceLastAttemptMs?: number | null;
  /** How long the oldest ready background task (class ≥ 1) has waited (null = none ready). */
  oldestBackgroundWaitMs?: number | null;
  /** [owner, 2026-11-04] A Runde or mock is open within `sittingMs` of its start or his last answer. */
  inRunde?: boolean;
}

/** The model ids the Abo serves (the `gemini-cli-*` family; mirrors
 *  `src/lib/llm/gemini-cli-models.ts › isGeminiCliModel`, which this pure module cannot import:
 *  that file asserts its model table at load). */
export function isAboModel(model: string | null | undefined): boolean {
  return !!model && model.startsWith("gemini-cli-");
}

export function isSitting(lastActiveAtMs: number | null, nowMs: number, team: TeamPolicy = CONCEPT_POLICY.team): boolean {
  return lastActiveAtMs !== null && nowMs - lastActiveAtMs < team.sittingMs;
}

function quietAnswers(ctx: LaneContext, team: TeamPolicy): boolean {
  const since = ctx.sinceLastAttemptMs ?? null;
  return ctx.interactiveOpen === false && (since === null || since > team.sittingQuietMs);
}

/**
 * The two bounded exceptions to the single-login sitting rule: a background role may still
 * start under him when (a) no interactive task is queued or running AND his last attempt is
 * older than `sittingQuietMs` (3 min), or (b) the oldest ready background task has waited
 * longer than `backgroundMaxWaitMs` (20 min). A started call is never preempted.
 */
export function sittingException(ctx: LaneContext, team: TeamPolicy = CONCEPT_POLICY.team): boolean {
  const starved = ctx.oldestBackgroundWaitMs != null && ctx.oldestBackgroundWaitMs > team.backgroundMaxWaitMs;
  return quietAnswers(ctx, team) || starved;
}

/** [owner, 2026-11-04] Exception (a) and no Runde or mock open: he only watches the desk. */
export function quietAtDesk(ctx: LaneContext, team: TeamPolicy = CONCEPT_POLICY.team): boolean {
  return ctx.inRunde === false && quietAnswers(ctx, team);
}

/**
 * May this lane start this task now? Code tasks run only on the code lane (which takes every
 * class); a task resolved to an Abo model only on Abo lanes, any other model only on the API
 * lane. Class 0 (interactive) is never held back. Background classes (≥ 1):
 * - any LLM lane: not while the Abo quota pause holds; Abo lanes also not while polite yield
 *   or pacing holds;
 * - ≥ 2 Abo lanes (every live login's every slot counts; [P9i2, K3] a benched login's do not,
 *   `team-drain.ts › Slice.accepts`): lane 0 — the first live login's slot 0 — only a
 *   short role (p95 ≤ `singleLaneSittingP95Ms`) and only while he is not sitting; the other Abo
 *   lanes everything in queue order. So one session of his first login stays free for his
 *   interactive work; on ONE login of width W the other W − 1 slots take background even while
 *   he sits (P9i: W sessions measured side by side without slowing each other). [P9i2, O2] With
 *   two or more logins (`aboLogins`) lane 0 also takes long roles while he is away: before, only
 *   grader_micro (p95 36 s) was short, so every long role and the login's 40/h pacing fell on
 *   login 2 (the 2026-10-03 investigation); one login at any width keeps the rule above.
 *   [owner, 2026-11-04] Watching the desk (`quietAtDesk`) is away (its 1-min poll kept him
 *   sitting); a Runde he then starts may wait for one call;
 * - 1 Abo lane (one login, width 1, or the one live lane): while he sits only a short role,
 *   unless `sittingException` holds (K-U4, orchestrator note 5).
 */
export function laneAccepts(
  lane: LaneSpec,
  task: { priorityClass: number; role: TaskRole; model: string | null },
  ctx: LaneContext,
  team: TeamPolicy = CONCEPT_POLICY.team,
): boolean {
  if (isCodeRole(task.role)) return lane.kind === "code";
  if (lane.kind === "code" || !task.model) return false;
  if (lane.kind === "abo" ? !isAboModel(task.model) : isAboModel(task.model)) return false;
  if (task.priorityClass <= PRIORITY_CLASS.interactive) return true;
  if (ctx.quotaPaused) return false;
  if (lane.kind === "api") return true;
  if (ctx.yielding || ctx.paced) return false;
  // A role this build no longer knows counts as short: claimed at once, the executor fails it before any call.
  const short = (ROLE_STATIC[task.role as TeamRole]?.p95Ms ?? 0) <= team.singleLaneSittingP95Ms;
  if (ctx.aboLanes >= 2) return lane.index !== 0 || ((!ctx.sitting || quietAtDesk(ctx, team)) && (short || (ctx.aboLogins ?? 1) >= 2));
  if (!ctx.sitting) return true;
  return short || sittingException(ctx, team);
}

/** A task that should avoid its last login prefers another lane when there is one. */
export function prefersOtherLane(lane: LaneSpec, avoidLoginId: string | null, aboLanes: number): boolean {
  return lane.kind === "abo" && aboLanes >= 2 && !!avoidLoginId && lane.loginId === avoidLoginId;
}

// §3 failures

export type FailureClass = "cancelled" | "fenced" | "quota" | "long_park" | "credits" | "timeout" | "cut_off" | "denied" | "permanent" | "transient";

const NAME_CLASS: Record<string, FailureClass> = {
  PipelineCancelledError: "cancelled",
  DrainerFencedError: "fenced",
  InsufficientCreditsError: "credits",
  CallTimeoutError: "timeout",
  TimeoutError: "timeout",
  // src/lib/team/team-registry.ts › notBuiltModule: a role whose phase has not landed.
  TeamRoleNotBuiltError: "permanent",
  // [2026-11-28] src/lib/concepts/concept-team-types.ts › NothingToWriteError: a composer with nothing left to ask.
  NothingToWriteError: "permanent",
  // src/lib/llm/gemini-api-key.ts: no API key, or one Google refuses — it waits until he enters one
  // (src/lib/team/team-quota-pause.ts › wakeParked).
  GeminiApiKeyError: "long_park",
};
/** [P9h2, K6] One agy session lost its reply: cut off at the output-token limit. Run 7's gap:0 hit it (attempt 1), then a
 *  denied tool (attempt 2, `DENIED_TEXTS`); its third, last attempt served 16 facts. */
const CUT_OFF_TEXTS = ["exceeded the output token limit"];
/** [P9h6, run-13 S7 — speed-SP13-1, fixes-ACC13-5; run-12 SP12-2/SP12-3, ACC12-8] The model asked for the shell's
 *  „command“ permission despite `src/lib/llm/gemini-cli-agent.ts › NO_SHELL_NOTE`, headless agy auto-denied it and
 *  returned nothing after a full generation: a class of its own (`denied`; before P9h6 `cut_off`, which hid it from the
 *  policy and the measure). Run 13: 4 denials in 34 attempts, 11.9 of its 34.8 min (one item redo denied 3 of 3); run 12
 *  1 of 64 (verify:settle:15, 185 s); run 10 3 of 31; run 11 0 of 50. Both texts, since a failover line keeps 160
 *  characters of a login's reason: „headless mode cannot prompt“ survives that cut, „auto-denied“ does not. */
const DENIED_TEXTS = ["auto-denied", "headless mode cannot prompt"];
/** No subscription can serve him until the owner changes something: the account may not use
 *  the provider, or its login pool is empty (`src/lib/llm/gemini-cli-agent.ts ›
 *  geminiCliGenerate`'s refusal). */
const LONG_PARK_TEXTS = ["provider not available", "no gemini-abo login is available"];
/** [P9i2, K2] agy's own sign-in failure („authentication failed or timed out“): a failover line that says it waits
 *  like a quota line, as the whole text „every Gemini-Abo login failed — …“ did before P9i2; [bug sweep #49] a one-line
 *  text too (raw, subscriptionOnly's or floored), so a stale token parks until the owner renews it instead of failing. */
const AUTH_TEXTS = ["authentication failed", "authentication required"];

/** The text a failure is judged by: a SubscriptionOnlyError wraps every Abo failure and names
 *  the real one after its (first) „Grund:“, so its fixed prefix never matches; anything else
 *  by its message. Lower-cased. */
function failureText(err: unknown): { name: string; text: string } {
  const e = (err && typeof err === "object" ? err : {}) as { name?: unknown; message?: unknown };
  const name = typeof e.name === "string" ? e.name : "";
  let text = typeof e.message === "string" ? e.message : typeof err === "string" ? err : "";
  if (name === "SubscriptionOnlyError") {
    const at = text.indexOf("Grund:");
    if (at >= 0) text = text.slice(at + "Grund:".length);
  }
  return { name, text: text.toLowerCase() };
}

/** The class one text names (after `NAME_CLASS`): a refusal the Abo can never serve is permanent; a provider the
 *  account may not use, or an empty login pool (every login reserved, paused or removed in Settings), waits for the
 *  night; „every Gemini-Abo login failed“ (a one-line failover) is a quota wait even when its line says „timed out“
 *  (agy's auth failure reads „authentication failed or timed out“), and so is a one-line `AUTH_TEXTS` text; [P9h6]
 *  `DENIED_TEXTS` → `denied` (a failover's login line too, `lineClass`); [P9h2] `CUT_OFF_TEXTS` → `cut_off`. */
function textClass(text: string): FailureClass {
  // First: a refused prompt's byte count can read „429“ (a quota word).
  if (/not cli-servable|prompt too large/.test(text)) return "permanent";
  if (LONG_PARK_TEXTS.some((t) => text.includes(t))) return "long_park";
  if (text.includes("every gemini-abo login failed")) return "quota";
  // [bug sweep #49] An unlabelled pool (the server login alone) throws the sign-in failure raw: before „timed out“.
  if (AUTH_TEXTS.some((t) => text.includes(t))) return "quota";
  if (/timed out|print timeout/.test(text)) return "timeout";
  if (QUOTA_WORDS.some((w) => text.includes(w))) return "quota";
  if (DENIED_TEXTS.some((t) => text.includes(t))) return "denied";
  if (CUT_OFF_TEXTS.some((t) => text.includes(t))) return "cut_off";
  return "transient";
}

/** [P9i2, K2, SK-10] One login's line of a failover: its sign-in failure is "auth"; its „timed out“ is that login's own
 *  answer, not the executor's deadline (a one-line text), so it retries as transient — never a transcriber's read timeout. */
function lineClass(line: string): FailureClass | "auth" {
  if (AUTH_TEXTS.some((t) => line.includes(t))) return "auth";
  const cls = textClass(line);
  return cls === "timeout" ? "transient" : cls;
}

/**
 * The failure class of a thrown task call (D45): names first, then the text (`textClass`). [P9i2, K2] A failover's
 * text with two or more login lines (`src/lib/llm/gemini-cli-quota-text.ts › loginLines`) is a quota wait only when
 * every line is a quota or a sign-in failure, else the class of its first other line. Read whole, its first quota
 * word decided: the 2026-10-03 probe classified [A weekly quota | B empty reply] as quota, parked it 98 h, and the
 * drainer paused all his background work as long.
 */
export function classifyFailure(err: unknown): FailureClass {
  const { name, text } = failureText(err);
  const byName = NAME_CLASS[name];
  if (byName) return byName;
  const lines = loginLines(text);
  if (lines.length < 2) return textClass(text);
  for (const line of lines) {
    const cls = lineClass(line);
    if (cls !== "quota" && cls !== "auth") return cls;
  }
  return "quota";
}

/** [P9h6] What a retry after a parse miss stores (`src/lib/team/team-exec.ts › ParseMissError`): that call had a reply. */
export const PARSE_MISS_ERROR = "Antwort ohne verwertbaren Block — auch nach der Formaterinnerung";

/** [P9h6, run-13 S7] The classes whose attempt ends without a reply: a cut-off, a denied tool, a timeout, a transient
 *  error (a content block among them). */
export const NO_REPLY_CLASSES: ReadonlySet<FailureClass> = new Set<FailureClass>(["cut_off", "denied", "timeout", "transient"]);

/** [P9h6, run-13 S7] The class a task's stored error names — what its last retry kept (`concept-team-queue.ts ›
 *  requeueTask`: the provider's message, cut to 500 characters), read as the drainer read the failure, a „Grund:“ text as
 *  a SubscriptionOnlyError's (as `scripts/concept-team-calls.ts › failedClassOf` reads the measure's rows); a parse
 *  miss's own text "parse_miss"; null without one. A park, a fence and a stale recovery keep the error before them. */
export function storedFailureClass(error: string | null | undefined): FailureClass | "parse_miss" | null {
  if (!error) return null;
  if (error === PARSE_MISS_ERROR) return "parse_miss";
  return classifyFailure({ name: error.includes("Grund:") ? "SubscriptionOnlyError" : "", message: error });
}

/**
 * [P9h6, run-13 S7 — speed-SP13-4] A no-reply attempt counts once per task: an attempt that ended without a reply
 * (`NO_REPLY_CLASSES`) gives its call back to the run's cap when the error its task kept before it (`storedFailureClass`)
 * named such a failure too — the executor's conditional decrement, never below 0, once per call (the lead's). Never after
 * a parse miss (that call had a reply) and never for a cap, a stop, a fence or a quota, credits or long_park park (but a
 * sign-in failure's: `isSignInFailure`).
 * [denied, denied, denied] counts 1, [denied, served] 2. Run 13 in prod's shape: 36 of its 40 calls, 7 of them failures
 * (the redo's chain alone 4: 3 denied + K-R8's re-run); run 10 33 of 40 with 4.
 */
export function refundsNoReply(previousError: string | null | undefined, failure: FailureClass | "parse_miss" | "cap"): boolean {
  if (failure === "parse_miss" || failure === "cap" || !NO_REPLY_CLASSES.has(failure)) return false;
  const before = storedFailureClass(previousError);
  return before !== null && before !== "parse_miss" && NO_REPLY_CLASSES.has(before);
}

/** [credits-run review] A sign-in failure (`AUTH_TEXTS`, a failover's login line too) reached no model: its parked probe gives its
 *  call back (`src/lib/team/team-exec.ts › runModelTask`), so the run's cap outlasts the wait for the renewal. */
export const isSignInFailure = (err: unknown) => AUTH_TEXTS.some((t) => failureText(err).text.includes(t));

/** [P9h2, K8] The reset a quota failure names („… Resets in 2h3m18s“, run 8's items at 06:07 UTC) + the slack
 *  (`QUOTA_RESET_SLACK_MS`); null when it names none. [P9i2, K2] A text with two or more login lines waits for the
 *  soonest only when every line names one ([A weekly | B 5-h window] → B's, 2.09 h: the probe parked it 98 h on A's
 *  line alone); a line without one → null: the 15/60/30-min ladder, no pause. */
export function quotaResetAt(err: unknown, nowMs: number): number | null {
  const { text } = failureText(err);
  const lines = loginLines(text);
  let soonest = Infinity;
  for (const ms of (lines.length >= 2 ? lines : [text]).map(resetInMs)) {
    if (ms === null) return null;
    soonest = Math.min(soonest, ms);
  }
  return nowMs + soonest + QUOTA_RESET_SLACK_MS;
}

/** How long a task waits for credits before it tries again. */
export const CREDITS_PARK_MS = HOUR;

/**
 * When a parked task may run again. `parkCount` = the task's parks BEFORE this one: quota
 * waits `quotaParkLadderMs` (15 min, then 60 min), then [P9h3, R5] `QUOTA_REPROBE_MS` (30 min) a time, not the
 * night (run 8's credits-only parks: 02:00 Berlin, ≈ 16 h past the 07:58 reset); a
 * provider that is not available waits for the night; missing credits wait an hour. [P9h2, K8]
 * A quota `err` naming its reset waits for it (`quotaResetAt`).
 */
export function parkUntil(reason: ParkReason, parkCount: number, nowMs: number, team: TeamPolicy = CONCEPT_POLICY.team, err?: unknown): number {
  if (reason === "credits") return nowMs + CREDITS_PARK_MS;
  if (reason === "long_park") return nextNightStart(nowMs);
  const reset = err === undefined ? null : quotaResetAt(err, nowMs);
  if (reset !== null) return reset;
  const ladder = team.quotaParkLadderMs;
  const step = Math.max(0, parkCount);
  return nowMs + (step < ladder.length ? ladder[step] : QUOTA_REPROBE_MS);
}

/** The German reasons a failed or skipped task carries (stored on the row; the admin's debug
 *  view shows the row, every other view `taskErrorText`; `TEAM_TASK_ERRORS_EN` in English). */
export const TEAM_TASK_ERRORS = {
  permanent: "Datei zu groß für das Abo",
  timeout: "Zeitüberschreitung nach allen Versuchen",
  transient: "Fehlgeschlagen nach allen Versuchen",
  parse: "Antwort nach allen Versuchen nicht lesbar",
  cap: "Aufrufgrenze erreicht",
  notBuilt: "noch nicht gebaut",
  reduce: "Auswertung nach allen Versuchen fehlgeschlagen",
  depMissing: "Vorgänger fehlt",
  depFailed: "Vorgänger fehlgeschlagen",
  runFailed: "Lauf abgebrochen",
  contentBlock: "Vom Inhaltsfilter blockiert",
  readTimeout: "Zeitüberschreitung beim Lesen der Bildseiten",
  nothingLeft: "Nichts mehr zu schreiben",
} as const;
export type TeamTaskErrorKey = keyof typeof TEAM_TASK_ERRORS;
export const TEAM_TASK_ERRORS_EN: Record<TeamTaskErrorKey, string> = {
  permanent: "File too large for the subscription",
  timeout: "Timed out after every attempt",
  transient: "Failed after every attempt",
  parse: "Reply unreadable after every attempt",
  cap: "Call limit reached",
  notBuilt: "not built yet",
  reduce: "Processing failed after every attempt",
  depMissing: "Predecessor missing",
  depFailed: "Predecessor failed",
  runFailed: "Run aborted",
  contentBlock: "Blocked by the content filter",
  readTimeout: "Timed out reading the picture pages",
  nothingLeft: "Nothing left to write",
};
/** [SEC-03] A stored run or task error as a student may read it, never as stored (`concept-error-text.ts ›
 *  runErrorText`: a reason above in either language, the needs-PDF text, a refusal; else the generic phrase). */
export function taskErrorText(stored: string | null, language: string): string | null {
  return runErrorText(stored, language, { de: TEAM_TASK_ERRORS, en: TEAM_TASK_ERRORS_EN });
}

/** A reducer that throws leaves its task `reducing`; the next slice retries, this many times
 *  in total, then the task fails with its output kept. */
export const REDUCE_MAX_TRIES = 3;

/** What the drainer does with a failed call (§4.5 table). `parse_miss` = no usable block even
 *  after the one format reminder. */
export type FailureAction =
  | { kind: "cancel" }
  | { kind: "requeue"; refund: true }
  | { kind: "park"; reason: ParkReason; notBeforeMs: number }
  | { kind: "retry"; notBeforeMs: number; avoidLogin: true }
  | { kind: "fail"; error: string };

/**
 * The action for one failure class: a stop cancels; a fenced slice gives the task back with
 * the attempt refunded; credits, quota and an unavailable provider park it (attempt refunded,
 * the park ladder); a timeout retries at once on another login, a transient error or a parse
 * miss after `retryDelayMs` — each until `maxAttempts`, then the task fails; a permanent
 * refusal fails at once (a role that is not built yet says so). `attempts` counts the current
 * one; `err` (optional) picks the permanent reason and — [P9d review P9D-FID-6, live-run Must 1] —
 * fails a transcriber's content-safety block at once (`concept-transcribe.ts › isContentBlock`): the
 * same pages sent again are blocked again or answered with invented text, so its `onFailed` reads them
 * in groups right away (`src/lib/team/team-transcribe-reducer.ts`) instead of after every attempt.
 * [P9e, Could 4] A transcriber's timeout fails at once too (`TEAM_TASK_ERRORS.readTimeout`): the
 * blocked call ran past any real one, and resending the same pages would wait out the deadline again.
 * [P9h2] `cut_off` retries at once like a timeout (run 7's gap:0 sat 300 s idle at the settle
 * barrier); a quota park reads its reset from `err` (K8), and the drainer parks to `notBeforeMs`.
 * [P9h6, run-13 S7] `denied` retries at once on another login too, until maxAttempts — its retry repeats NO_SHELL_NOTE last
 * (`src/lib/team/team-exec.ts › runModelTask`); a transcriber's content block and read timeout still fail at once.
 */
export function failureAction(
  cls: FailureClass | "parse_miss",
  task: { attempts: number; maxAttempts: number; parkCount: number; role?: string },
  nowMs: number,
  team: TeamPolicy = CONCEPT_POLICY.team,
  err?: unknown,
): FailureAction {
  if (cls === "transient" && task.role === "transcriber" && isContentBlock(failureText(err).text)) return { kind: "fail", error: TEAM_TASK_ERRORS.contentBlock };
  if (cls === "timeout" && task.role === "transcriber") return { kind: "fail", error: TEAM_TASK_ERRORS.readTimeout };
  switch (cls) {
    case "cancelled": return { kind: "cancel" };
    case "fenced": return { kind: "requeue", refund: true };
    case "credits": case "quota": case "long_park":
      return { kind: "park", reason: cls, notBeforeMs: parkUntil(cls, task.parkCount, nowMs, team, err) };
    case "permanent": {
      const name = failureText(err).name;
      return { kind: "fail", error: name === "TeamRoleNotBuiltError" ? TEAM_TASK_ERRORS.notBuilt : name === "NothingToWriteError" ? TEAM_TASK_ERRORS.nothingLeft : TEAM_TASK_ERRORS.permanent };
    }
    default: {
      if (task.attempts >= task.maxAttempts) {
        return { kind: "fail", error: cls === "timeout" ? TEAM_TASK_ERRORS.timeout : cls === "parse_miss" ? TEAM_TASK_ERRORS.parse : TEAM_TASK_ERRORS.transient };
      }
      if (cls === "timeout" || cls === "cut_off" || cls === "denied") return { kind: "retry", notBeforeMs: nowMs, avoidLogin: true };
      const delays = team.retryDelayMs;
      const delay = delays.length ? delays[Math.min(delays.length - 1, Math.max(0, task.attempts - 1))] : 0;
      return { kind: "retry", notBeforeMs: nowMs + delay, avoidLogin: true };
    }
  }
}

// §4 runs: resume, housekeeping

/** „Fortsetzen“ raises a stopped run's call cap once by this factor. */
export const RESUME_CAP_FACTOR = 1.5;
/** Terminal runs completed longer ago are deleted (their tasks cascade). */
export const RUN_KEEP_DAYS = 180;
/** Raw replies and parses of tasks finished longer ago are nulled. */
export const TASK_OUTPUT_KEEP_DAYS = 30;
