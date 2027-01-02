// Executing one claimed team task (book §4.5): cap bump, compose, the model call, the saved reply, the
// parse with its one format reminder, the reducer and its follow-ups — and every failure class. Suite: teamdrain.
// SECTIONS (grep "^// §"):
//   §1 What a composer may read · §2 The environment of one execution · §3 Execute · §4 Failures
import { prisma } from "@/lib/db";
import { makeCancelChecker } from "@/lib/jobs/pipeline-cancel";
import { assertCredits } from "@/lib/billing/metering";
import { downloadFile } from "@/lib/platform/blob-storage";
import { buildPagesPdf } from "@/lib/concepts/concept-pages";
import type { ConceptPolicy } from "@/lib/concepts/concept-policy";
import { ROLE_STATIC, type ParkReason, type TeamRole } from "@/lib/concepts/concept-team-contract";
import type {
  CodeTaskModule, ComposeContext, NewTask, ParseResult, ReduceContext, ReduceOutcome, RunRecord, ServedCall, TaskRecord,
  TeamClock, TeamGenerate, TeamRequest, TeamRoleModule, TeamRoleRegistry,
} from "@/lib/concepts/concept-team-types";
import { NothingToWriteError } from "@/lib/concepts/concept-team-types";
import { narrowKey, splitsOnTimeout } from "@/lib/concepts/concept-team-dag";
import {
  PARSE_MISS_ERROR, TEAM_TASK_ERRORS, classifyFailure, failureAction, isSignInFailure, refundsNoReply, roleDeadlineMs, storedFailureClass, type FailureClass,
  type LaneSpec,
} from "@/lib/concepts/concept-team-policy";
import {
  TASK_OUTPUT_MAX_CHARS, bumpCallCount, enqueueTasks, finishTask, markReduceFailed, parkTask, readTask, refreshReadiness, requeueTask, saveCallCost,
  saveParsed, saveTaskOutput,
} from "@/lib/concepts/concept-team-queue";
import { cancelRunTasks, readRun, settleRun } from "@/lib/concepts/concept-team-runs";
import { assertNotFenced, type DrainerLease } from "@/lib/team/team-lease";
import { TeamRoleNotBuiltError, isNotBuilt, registryEntry } from "@/lib/team/team-registry";
import { callWithDeadline } from "@/lib/team/team-call-deadline";
import { parseCapped } from "@/lib/team/team-reply-cap";
import { TEAM_ABO_FLASH_FLOOR } from "@/lib/team/team-models";
import { NO_SHELL_NOTE } from "@/lib/llm/gemini-cli-agent";
import { causeText, errText } from "@/lib/platform/error-cause";

/**
 * The queue never builds prompt text and no model decides what runs next: a role's IO composes
 * its request from the task's refs and the current database, its reducer checks and commits the
 * parse and returns the follow-ups, and this file only sequences them (book §4.5):
 *
 *   1. the model was resolved at claim (the lane needed it); the deadline is the role's;
 *   2. credits (billed accounts) and the run's call cap are checked BEFORE the call;
 *   3. compose → the call (the lane's login pinned, under `src/lib/team/team-call-deadline.ts ›
 *      callWithDeadline`, never below `src/lib/team/team-models.ts › TEAM_ABO_FLASH_FLOOR`) → the
 *      reply is saved on the task by compare-and-set on our drainer id, so a task recovered
 *      elsewhere refuses it;
 *   4. parse (`src/lib/team/team-reply-cap.ts › parseCapped`: a throw is a miss, a runaway reply is cut):
 *      a TOTAL miss gets exactly one immediate second call with the format reminder
 *      (one more cap bump, not an attempt); a PARTIAL parse continues, and the missing keys get
 *      ONE targeted follow-up `<key>:r1` (never `:r2`) whose input carries `onlyKeys`;
 *   5. reducing → reduce → follow-ups enqueued → done → readiness recount → the run settles.
 *
 * Coalesced micro grades (D19): the lead's call serves every sibling; each sibling gets its own
 * share of the parse (`splitCoalesced`) and its own reduce; a sibling whose block is missing is
 * requeued alone. A failure is classified once (concept-team-policy.ts › classifyFailure) and
 * applied to every member (failureAction); a grader that ends without grading is refunded where
 * it ends (concept-team-queue.ts › finishTask).
 */

// §1 What a composer may read

export type SourceReader = Pick<ComposeContext, "pdf" | "pageTexts">;

/** How many archived source files one slice keeps in memory (a lecture PDF is read per task). */
const SOURCE_CACHE_FILES = 2;

/**
 * The cut PDFs and page texts of one user's sources, for one slice: the archived file is
 * downloaded once and kept (the last SOURCE_CACHE_FILES), cut per call by the page intake's one
 * cutter, `src/lib/concepts/concept-pages.ts › buildPagesPdf` (pages 1-based, in the order
 * asked, duplicates and pages outside the file dropped). Tenant-scoped: another user's source id
 * reads as missing.
 */
export function createSourceReader(userId: string): SourceReader {
  const files = new Map<string, Promise<Uint8Array>>();
  const bytesOf = (sourceId: string): Promise<Uint8Array> => {
    const hit = files.get(sourceId);
    if (hit) return hit;
    const load = (async () => {
      const src = await prisma.conceptSource.findFirst({ where: { id: sourceId, userId }, select: { name: true, format: true, archiveUrl: true } });
      if (!src) throw new Error(`Quelle ${sourceId} nicht gefunden`);
      if (src.format !== "pdf") throw new Error(`Quelle „${src.name}“ ist kein PDF`);
      if (!src.archiveUrl) throw new Error(`Quelle „${src.name}“ ist nicht archiviert`);
      return new Uint8Array(await downloadFile(src.archiveUrl));
    })();
    load.catch(() => files.delete(sourceId));
    files.set(sourceId, load);
    while (files.size > SOURCE_CACHE_FILES) files.delete(files.keys().next().value as string);
    return load;
  };
  return {
    async pdf(sourceId, pages) {
      const bytes = await bytesOf(sourceId);
      if (!pages) return Buffer.from(bytes);
      try {
        return Buffer.from(await buildPagesPdf(bytes, pages));
      } catch (err) {
        throw new Error(`Quelle ${sourceId}: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
      }
    },
    async pageTexts(sourceId, pages) {
      const rows = await prisma.conceptSourcePage.findMany({
        where: { sourceId, userId, page: { in: [...pages] } }, select: { page: true, text: true, tableText: true },
      });
      return new Map(rows.map((r) => [r.page, { text: r.text, tableText: r.tableText }]));
    },
  };
}

// §2 The environment of one execution

export interface ExecEnv {
  lane: LaneSpec;
  /** Resolved at claim; null for a code task. */
  model: string | null;
  clock: TeamClock;
  generate: TeamGenerate;
  registry: TeamRoleRegistry;
  lease: DrainerLease;
  team: ConceptPolicy["team"];
  sources: SourceReader;
  /** grader_micro: the siblings claimed with this lead (one call serves all). */
  siblings?: TaskRecord[];
  /** A task was parked (the drainer turns two quota parks close together into a pause). */
  onPark?: (reason: ParkReason, untilMs: number) => void | Promise<void>;
}

export type ExecOutcome = "done" | "degraded" | "failed" | "retry" | "requeued" | "parked" | "cancelled" | "lost";
export interface ExecResult {
  outcome: ExecOutcome;
  /** Model calls made (the format reminder counts). */
  calls: number;
  failure: FailureClass | "parse_miss" | "cap" | null;
}

class CapReachedError extends Error {
  constructor() {
    super(TEAM_TASK_ERRORS.cap);
    this.name = "CapReachedError";
  }
}
class ParseMissError extends Error {
  constructor() {
    super(PARSE_MISS_ERROR);
    this.name = "ParseMissError";
  }
}

// §3 Execute

/**
 * Run one claimed task (status `running`, claimed by this drainer) to its next state: done,
 * degraded (done with a reducer's warnings), failed, back in the queue (retry / requeued),
 * parked, cancelled — or `lost` when a compare-and-set shows another slice owns it now. A task
 * claimed for reduce only (status `reducing`, `claimReduce`) skips the call.
 */
export async function executeTask(task: TaskRecord, env: ExecEnv): Promise<ExecResult> {
  // A run deleted under the task (its lecture was deleted) took the task row with it.
  const run = await readRun(task.runId);
  if (!run) return { outcome: "lost", calls: 0, failure: null };
  const entry = registryEntry(env.registry, task.role);
  if (!entry || isNotBuilt(entry.mod)) {
    // A role whose phase has not landed (or one this build does not know): no cap, no call.
    const err = new TeamRoleNotBuiltError(task.role);
    return { outcome: await applyFailure([task], "permanent", err, run, env, null), calls: 0, failure: "permanent" };
  }
  if (entry.kind === "code") return runCodeTask(task, entry.mod, run, env);
  if (task.status === "reducing") return reduceOnly(task, entry.mod, run, env);
  return runModelTask(task, entry.role, entry.mod, run, env);
}

/** What a final failure needs (the executor's env, or the drainer's at recovery). */
export type FailureEnv = Pick<ExecEnv, "registry" | "clock">;

const now = (env: Pick<ExecEnv, "clock">) => new Date(env.clock.now());

function reduceContext(run: RunRecord, taskId: string, served: ServedCall | null, env: Pick<ExecEnv, "clock">, warnings: string[]): ReduceContext {
  return { userId: run.userId, language: run.language, now: now(env), run, served, taskId, warn: (m) => warnings.push(m), pause: () => env.clock.sleep(0) };
}

/** Enqueue a finished task's follow-ups, mark it done, recount, settle. */
async function complete(task: TaskRecord, run: RunRecord, outcome: ReduceOutcome, warnings: string[], env: ExecEnv, extra: NewTask[] = []): Promise<ExecOutcome> {
  const followUps = [...outcome.followUps, ...extra];
  if (followUps.length) await enqueueTasks({ id: run.id, userId: run.userId }, followUps, now(env));
  const degraded = outcome.status === "degraded";
  const all = [...warnings, ...outcome.warnings, ...(degraded ? ["reduce: degraded"] : [])];
  const done = await finishTask(task.id, { status: "done", drainerId: env.lease.holder, warnings: all, now: now(env) });
  await refreshReadiness(run.id, now(env));
  await settleRun(run.id, now(env));
  if (!done) return "lost";
  return degraded ? "degraded" : "done";
}

/** A code step: no model, no cap; its module runs and returns follow-ups like a reducer. */
async function runCodeTask(task: TaskRecord, mod: CodeTaskModule<unknown>, run: RunRecord, env: ExecEnv): Promise<ExecResult> {
  const warnings: string[] = [];
  let outcome: ReduceOutcome;
  try {
    outcome = await mod.run(reduceContext(run, task.id, null, env, warnings), task);
  } catch (err) {
    const failure = classifyFailure(err);
    return { outcome: await applyFailure([task], failure, err, run, env, null), calls: 0, failure };
  }
  return { outcome: await complete(task, run, outcome, warnings, env), calls: 0, failure: null };
}

/** The served call as stored on the task (a reduce-only pass rebuilds it from the row). */
async function storedServed(taskId: string): Promise<ServedCall | null> {
  const row = await prisma.conceptTask.findUnique({
    where: { id: taskId }, select: { model: true, servedModel: true, provider: true, loginEmail: true, inputTokens: true, outputTokens: true, role: true },
  });
  if (!row?.servedModel) return null;
  const provider = row.provider === "abo" || row.provider === "codex" || row.provider === "muse" ? row.provider : "api";
  const step = (ROLE_STATIC as Record<string, { meterLabel: string } | undefined>)[row.role]?.meterLabel ?? row.role;
  return {
    step, requested: row.model ?? row.servedModel, served: row.servedModel, provider,
    ...(row.loginEmail ? { login: row.loginEmail } : {}),
    ...(row.inputTokens !== null ? { inputTokens: row.inputTokens } : {}),
    ...(row.outputTokens !== null ? { outputTokens: row.outputTokens } : {}),
  };
}

/** Reduce one member whose parse is saved (status `reducing`); a throwing reducer leaves it
 *  `reducing` for the next slice (REDUCE_MAX_TRIES, then failed with its output kept). */
async function reduceMember(
  task: TaskRecord, mod: TeamRoleModule<unknown, unknown>, parsed: unknown, run: RunRecord, served: ServedCall | null,
  env: ExecEnv, extra: NewTask[], warnings: string[],
): Promise<ExecOutcome> {
  let outcome: ReduceOutcome;
  try {
    outcome = await mod.reduce(reduceContext(run, task.id, served, env, warnings), task, parsed);
  } catch (err) {
    const why = causeText(err);
    console.warn(`[team] reduce of ${task.key} (${task.role}) threw: ${why}`);
    const next = await markReduceFailed(task.id, env.lease.holder, why, now(env));
    if (next === "failed") {
      await afterFinalFailure([task], run, env);
      await refreshReadiness(run.id, now(env));
      await settleRun(run.id, now(env));
      return "failed";
    }
    return next === "retry" ? "retry" : "lost";
  }
  return complete(task, run, outcome, warnings, env, extra);
}

/** A task recovered with a saved reply (or whose reducer threw before): reduce again, no call. */
async function reduceOnly(task: TaskRecord, mod: TeamRoleModule<unknown, unknown>, run: RunRecord, env: ExecEnv): Promise<ExecResult> {
  const served = await storedServed(task.id);
  let parsed = task.parsed;
  const warnings: string[] = [];
  if (parsed === null) {
    const result = task.output !== null ? parseCapped(mod, task.output, task, TASK_OUTPUT_MAX_CHARS) : null;
    const share = result?.ok ? await coalescedShare(task, mod, result.value) : null;
    if (!result?.ok || !share) {
      // The dead slice's reply is unusable, or holds no block for this coalesced answer: the
      // task needs a fresh call of its own, not a reduce.
      const back = await prisma.conceptTask.updateMany({
        where: { id: task.id, drainerId: env.lease.holder, status: "reducing" },
        data: { status: "queued", notBefore: now(env), drainerId: null, leaseUntil: null, leadTaskId: null, output: null, parsed: null },
      });
      await refreshReadiness(run.id, now(env));
      return { outcome: back.count ? "requeued" : "lost", calls: 0, failure: result?.ok ? null : "parse_miss" };
    }
    parsed = share.value;
    warnings.push(...result.warnings);
    if (!(await saveParsed(task.id, env.lease.holder, parsed, result.warnings))) return { outcome: "lost", calls: 0, failure: null };
  }
  return { outcome: await reduceMember(task, mod, parsed, run, served, env, [], warnings), calls: 0, failure: null };
}

/**
 * A recovered member of a coalesced call (its slice died after saving the shared reply) takes
 * only its own share: the same `splitCoalesced` the live call used, over the lead and every
 * task claimed with it. Null when the reply has no block for it; a task that was not part of
 * a coalesced call keeps the whole parse.
 */
async function coalescedShare(task: TaskRecord, mod: TeamRoleModule<unknown, unknown>, value: unknown): Promise<{ value: unknown } | null> {
  if (!mod.splitCoalesced) return { value };
  const leadId = task.leadTaskId ?? task.id;
  const group = await prisma.conceptTask.findMany({ where: { leadTaskId: leadId }, select: { id: true } });
  if (!group.length) return { value };
  const lead = leadId === task.id ? task : await readTask(leadId);
  if (!lead) return null;
  const siblings = (await Promise.all(group.map((g) => (g.id === task.id ? task : readTask(g.id))))).filter((t): t is TaskRecord => t !== null);
  const shares = mod.splitCoalesced(value, lead, siblings);
  return shares.has(task.id) ? { value: shares.get(task.id) } : null;
}

/** The `onlyKeys` an `:r1` task was enqueued with (the executor writes them into its input). */
function onlyKeysOf(task: TaskRecord): string[] | null {
  if (!task.key.endsWith(":r1")) return null;
  const keys = (task.input as { onlyKeys?: unknown } | null)?.onlyKeys;
  return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : null;
}

/** The one targeted follow-up for a partial parse: `<key>:r1` with the missing keys. */
function narrowFollowUp(task: TaskRecord, mod: TeamRoleModule<unknown, unknown>, missingKeys: string[]): NewTask | null {
  const key = narrowKey(task.key);
  if (!key || !missingKeys.length || !mod.narrow) return null;
  const narrowed = mod.narrow(task, missingKeys);
  if (!narrowed) return null;
  const input = narrowed.input && typeof narrowed.input === "object" ? (narrowed.input as Record<string, unknown>) : {};
  return {
    ...narrowed, key, role: narrowed.role ?? task.role, priorityClass: narrowed.priorityClass ?? task.priorityClass,
    input: { ...input, onlyKeys: missingKeys },
  };
}

/**
 * [P9h6, run-13 S7 — speed-SP13-1, fixes-ACC13-5; run-12 SP12-2] A retry after a denied shell tool resent the same prompt
 * (run 13: an item redo denied 3 of 3, then K-R8's re-run). An attempt whose task kept a denial as its last error
 * (`concept-team-policy.ts › storedFailureClass`) repeats NO_SHELL_NOTE as the LAST part of its request's last user
 * content, after the compose (a format reminder's too); the first attempt and every other retry are byte-identical.
 */
function withShellNote(request: TeamRequest): TeamRequest {
  const last = request.contents.length - 1;
  return { ...request, contents: request.contents.map((c, i) => (i === last ? { ...c, parts: [...c.parts, { text: NO_SHELL_NOTE }] } : c)) };
}

/** [P9h6, run-13 S7 — speed-SP13-4] A no-reply attempt after a no-reply attempt of the same task, or a sign-in failure, gives its call back
 *  (`concept-team-policy.ts › refundsNoReply`, `› isSignInFailure`): a conditional decrement of the run's count, never below 0. */
async function refundCall(runId: string): Promise<void> {
  await prisma.conceptRun.updateMany({ where: { id: runId, callCount: { gt: 0 } }, data: { callCount: { decrement: 1 } } });
}

async function runModelTask(task: TaskRecord, role: TeamRole, mod: TeamRoleModule<unknown, unknown>, run: RunRecord, env: ExecEnv): Promise<ExecResult> {
  const members = [task, ...(env.siblings ?? [])];
  const shellNote = storedFailureClass(task.error) === "denied";
  const stat = ROLE_STATIC[role];
  const deadlineMs = roleDeadlineMs(role);
  const holder = env.lease.holder;
  const cancelJob = makeCancelChecker(run.jobId ?? undefined, run.language);
  const throwIfCancelled = async () => {
    assertNotFenced(env.lease);
    await cancelJob();
  };
  let calls = 0;
  let replied = false;
  let served: ServedCall | null = null;

  /** One model call: cap, compose, call, save on every member. */
  const callOnce = async (formatReminder: boolean): Promise<ParseResult<unknown>> => {
    await throwIfCancelled();
    if (!(await bumpCallCount(run.id))) throw new CapReachedError();
    calls++;
    const ctx: ComposeContext = {
      userId: run.userId, language: run.language, now: now(env), run, ...env.sources,
      formatReminder, onlyKeys: onlyKeysOf(task), coalesced: env.siblings?.length ? env.siblings : null,
    };
    const composed = await mod.compose(ctx, task).catch(async (err: unknown) => {
      // [2026-11-28] nothing left to write: no call was made, so its slot goes back to the run's cap (it fails at once)
      if (err instanceof NothingToWriteError) { calls--; await refundCall(run.id); }
      throw err;
    });
    const request = shellNote ? withShellNote(composed.request) : composed.request;
    const keyMap = composed.keyMap ?? null;
    let credits = 0;
    const started = env.clock.now();
    const reply = await callWithDeadline(env, deadlineMs, throwIfCancelled, (check) => env.generate({
      model: env.model as string, request, stepLabel: stat.meterLabel, userId: run.userId, language: run.language,
      loginId: env.lane.kind === "abo" ? env.lane.loginId : null, timeoutMin: Math.ceil(deadlineMs / 60_000), flashFloor: TEAM_ABO_FLASH_FLOOR,
      avoidLoginId: task.avoidLoginId, throwIfCancelled: check, onSpend: (c) => { credits += c; },
      // Status lines of the dispatcher (a login's gate is busy, a fallback) are for streams; a
      // queued task shows its state through the run view instead.
      progress: () => {},
    })).catch(async (err: unknown) => {
      // A call without a reply still took its time: kept on the lead's row (P9b Should 8).
      await saveCallCost(task.id, holder, { ms: env.clock.now() - started, calls: 1 }).catch(() => false);
      throw err;
    });
    replied = true;
    served = reply.served ?? served;
    const saved = await Promise.all(members.map((m, i) => saveTaskOutput(m.id, holder, {
      output: reply.text, promptHash: composed.promptHash, servedModel: served?.served ?? null, provider: served?.provider ?? null,
      loginEmail: served?.login ?? null, inputTokens: i === 0 ? served?.inputTokens ?? null : null,
      outputTokens: i === 0 ? served?.outputTokens ?? null : null, credits: i === 0 ? credits : 0,
      ms: env.clock.now() - started, calls: i === 0 ? 1 : 0, keyMap,
    })));
    if (!saved[0]) throw new LostError();
    return parseCapped(mod, reply.text, task);
  };

  let parsed: ParseResult<unknown>;
  try {
    await assertCredits(run.userId);
    parsed = await callOnce(false);
    if (!parsed.ok) {
      parsed = await callOnce(true);
      if (!parsed.ok) throw new ParseMissError();
    }
  } catch (err) {
    if (err instanceof LostError) return { outcome: "lost", calls, failure: null };
    const failure: FailureClass | "parse_miss" | "cap" = err instanceof CapReachedError ? "cap" : err instanceof ParseMissError ? "parse_miss" : classifyFailure(err);
    if (calls > 0 && !replied && (refundsNoReply(task.error, failure) || (failure === "quota" && isSignInFailure(err)))) await refundCall(run.id);
    return { outcome: await applyFailure(members, failure, err, run, env, env.lane.loginId), calls, failure };
  }

  // One parse, shared out: the lead alone, or every coalesced member its own block.
  const shares = new Map<string, unknown>();
  if (members.length === 1) shares.set(task.id, parsed.value);
  else if (mod.splitCoalesced) for (const [id, value] of mod.splitCoalesced(parsed.value, task, env.siblings ?? [])) shares.set(id, value);
  else shares.set(task.id, parsed.value);

  const outcomes: ExecOutcome[] = [];
  for (const member of members) {
    const memberRun = member.runId === run.id ? run : await readRun(member.runId);
    if (!shares.has(member.id) || !memberRun) {
      // Its block is missing from the shared reply: back to the queue alone (no `:r1`).
      await requeueTask(member.id, holder, { notBefore: now(env) });
      if (memberRun) await refreshReadiness(memberRun.id, now(env));
      outcomes.push("requeued");
      continue;
    }
    const warnings = [...parsed.warnings];
    if (!(await saveParsed(member.id, holder, shares.get(member.id), parsed.warnings))) {
      outcomes.push("lost");
      continue;
    }
    const narrow = members.length === 1 ? narrowFollowUp(task, mod, parsed.missingKeys) : null;
    if (parsed.truncated) warnings.push("truncated");
    outcomes.push(await reduceMember(member, mod, shares.get(member.id), memberRun, served, env, narrow ? [narrow] : [], warnings));
  }
  return { outcome: outcomes[0], calls, failure: null };
}

class LostError extends Error {
  constructor() {
    super("task lost to another slice");
    this.name = "LostError";
  }
}

// §4 Failures

/**
 * Apply one failure class to every member of a call (a coalesced call fails for all). The
 * attempt that just ran is counted on each member already (claim); failureAction decides from
 * it: a stop cancels (and stops the whole run when its job was cancelled), a fence gives the
 * task back with the attempt refunded, quota/credits/provider park it (refunded), a timeout or
 * transient error or a parse miss retries on another login until maxAttempts, the rest fail.
 * [P9h2, K6/K8; P9h6] A cut-off or a denied tool retries at once like a timeout; a park lasts until the policy's
 * time (`notBeforeMs`: a quota failure that names its reset waits for it + 2 min, run 8's „Resets in 2h3m18s“), and
 * the drainer's quota pause (`onPark`) reads the same time.
 */
async function applyFailure(
  members: TaskRecord[], failure: FailureClass | "parse_miss" | "cap", err: unknown, run: RunRecord, env: ExecEnv, loginId: string | null,
): Promise<ExecOutcome> {
  const at = now(env);
  const holder = env.lease.holder;
  const message = errText(err);
  const outcomes: ExecOutcome[] = [];
  const failed: TaskRecord[] = [];
  const runIds = new Set<string>([run.id]);
  for (const m of members) {
    runIds.add(m.runId);
    // A builder chunk's or verify batch's first timeout fails it at once: smaller calls follow (`splitsOnTimeout`).
    const action = failure === "cap" ? { kind: "fail" as const, error: TEAM_TASK_ERRORS.cap }
      : failure === "timeout" && splitsOnTimeout(m) ? { kind: "fail" as const, error: TEAM_TASK_ERRORS.timeout } : failureAction(failure, m, at.getTime(), env.team, err);
    switch (action.kind) {
      case "cancel": {
        const ok = await finishTask(m.id, { status: "cancelled", drainerId: holder, error: message, now: at });
        outcomes.push(ok ? "cancelled" : "lost");
        break;
      }
      case "requeue":
        outcomes.push((await requeueTask(m.id, holder, { notBefore: at, refund: true })) ? "requeued" : "lost");
        break;
      case "park": {
        const until = await parkTask(m, holder, action.reason, at, env.team, action.notBeforeMs);
        // A fenced slice's park never pauses the new holder's background work.
        if (until && !env.lease.fenced) await env.onPark?.(action.reason, until.getTime());
        outcomes.push(until ? "parked" : "lost");
        break;
      }
      case "retry": {
        const ok = await requeueTask(m.id, holder, {
          notBefore: new Date(action.notBeforeMs), error: message,
          ...(loginId ? { avoidLoginId: loginId } : {}),
        });
        outcomes.push(ok ? "retry" : "lost");
        break;
      }
      case "fail": {
        // The stored reason is one of TEAM_TASK_ERRORS (the views translate it); the provider's
        // own message goes to the task's warnings for the admin's debug view.
        const ok = await finishTask(m.id, { status: "failed", drainerId: holder, error: action.error, warnings: [message], now: at });
        if (ok) failed.push(m);
        outcomes.push(ok ? "failed" : "lost");
        break;
      }
    }
  }
  // A stop of the run's job (the tray's „Stoppen“) stops the whole run, not just this call.
  if (failure === "cancelled" && err instanceof Error && err.name === "PipelineCancelledError") await cancelRunTasks(run.id, at);
  if (failed.length) await afterFinalFailure(failed, run, env);
  for (const id of runIds) {
    await refreshReadiness(id, at);
    await settleRun(id, at);
  }
  return outcomes[0] ?? "lost";
}

/**
 * What a finally failed task leaves behind besides its answer and credits (finishTask did those):
 * the role's `onFailed` (degrade: its follow-ups, e.g. units marked unbuilt for the night). A
 * `fail_run` role (the reader) failing before any verified fact fails the whole run when it
 * settles (concept-team-runs.ts › settleRun).
 */
async function afterFinalFailure(tasks: readonly TaskRecord[], run: RunRecord, env: FailureEnv): Promise<void> {
  for (const task of tasks) {
    const entry = registryEntry(env.registry, task.role);
    if (entry?.kind !== "llm") continue;
    const mod = entry.mod;
    if (!isNotBuilt(mod) && mod.onFailed) {
      const warnings: string[] = [];
      try {
        const taskRun = task.runId === run.id ? run : await readRun(task.runId);
        if (taskRun) {
          const outcome = await mod.onFailed(reduceContext(taskRun, task.id, null, env, warnings), task);
          if (outcome.followUps.length) await enqueueTasks({ id: taskRun.id, userId: taskRun.userId }, outcome.followUps, now(env));
        }
      } catch (err) {
        console.warn(`[team] onFailed of ${task.key} (${task.role}) threw: ${errText(err)}`);
      }
    }
  }
}

/**
 * Tasks that stale recovery failed (concept-team-queue.ts › recoverStaleTasks ungraded and
 * refunded them): the role's `onFailed`, the recount (dependants skip, barriers open) and the
 * settle, so neither they nor their run hang.
 */
export async function afterRecoveredFailures(tasks: readonly TaskRecord[], env: FailureEnv): Promise<void> {
  const byRun = new Map<string, TaskRecord[]>();
  for (const t of tasks) byRun.set(t.runId, [...(byRun.get(t.runId) ?? []), t]);
  for (const [runId, failed] of byRun) {
    const run = await readRun(runId);
    if (!run) continue;
    await afterFinalFailure(failed, run, env);
    await refreshReadiness(runId, now(env));
    await settleRun(runId, now(env));
  }
}
