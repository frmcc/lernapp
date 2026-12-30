// The code role `resolve` (book §4.4, §4.6 „reverify“, „appeal“ and the night's key re-check; §5.3.7, §5.3.8, D61):
// reports, stale items, the key re-check batch and appeal patches, decided by code from the checks' replies. Suite: teamnight.
// SECTIONS (grep "^// §"):
//   §1 Inputs · §2 Reports and stale items · §3 The key re-check batch · §4 The module and its re-check tasks
import { prisma } from "@/lib/db";
import type { ItemStatus } from "@/lib/concepts/concept-item-contract";
import { PRIORITY_CLASS, type TaskStatus } from "@/lib/concepts/concept-team-contract";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { appealKey, itemCheckKey, keyRecheckKey, patchVerifyKey, recheckVerifyKey, resolveKey } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import type { VerifierTaskInput, VerifyClaim } from "@/lib/concepts/concept-verify";
import { setItemStatus } from "@/lib/concepts/concept-items-store";
import { resolveConfidentError } from "@/lib/concepts/concept-session";
import { setConfidentError, voidAttempt } from "@/lib/concepts/concept-attempt-grade";
import type { VerifierReply } from "@/lib/quiz/team-knowledge-parse";
import { fixWrongFacts, itemCheckResult, keepFacts, recheckResults, reverifyTries, type FactResult } from "@/lib/team/team-resolve-facts";
import { resolveAppeal, type AppealPatch, type AppealResolveInput } from "@/lib/team/team-resolve-appeal";
import { resolveMerge } from "@/lib/team/team-graph-reducers";

/**
 * Code decides, never a model (book §4.9): a check's reply only counts once code has checked it
 * (`team-resolve-facts.ts`: a fact re-check through the upload's verify rules, an item check
 * through its reducer's note on the item).
 *
 *   reverify  („Frage melden“, „Folie sagt etwas anderes“, a stale item): a wrong fact is dropped —
 *             its answers graded against it no longer count, its items go stale, the card gets a
 *             revision `fix` —, a confirmed one is pro-verified (a suspended one and its items come
 *             back), a faulty reported item is retired with its answers voided (a faulty stale one
 *             only retired), a reported sound item stays out of service, a stale sound one goes
 *             live; the flag is resolved once every check answered (the night retries the rest,
 *             the last try dismisses it; [bug sweep #18] an item an earlier run retired gets only its
 *             open facts' re-check, its item side counts as decided).
 *   key       the night's ONE key re-check batch (D61, K-M2): per confident error its item check
 *             and its key facts' re-checks → `confirmed` (next-day priority) or `refuted` (a check
 *             failed: void, item suspended); a check still out waits for the next night, and on its
 *             last night the gate is dropped unjudged (`no`: the answer counts as graded, the item
 *             stays — never refuted without a failed check, like an absent audit).
 *   appeal    a CARD_WRONG patch (`team-resolve-appeal.ts › resolveAppeal`).
 *   merge     his accepted merge (P15): the run's reviser parts go to the one merge writer
 *             (`team-graph-reducers.ts › resolveMerge` → `concept-merge-apply.ts › applyMerge`).
 *
 * A re-check that answered only part of its claims has a `:r1`; resolve then waits for it once
 * (`<key>:w`). Every write is row by row with CAS on `version`, never a `$transaction`; a repeat
 * finds its work done.
 */

// §1 Inputs

/** A confident error of the night's batch: its item, its key facts, whether its item was checked
 *  (a set, a statement or a single choice on a cue day is checked by its facts alone), and how
 *  many earlier nights held it. */
export interface KeyAttempt { attemptId: string; itemId: string; factIds: string[]; itemChecked: boolean; nights: number }
export type ResolveInput =
  | { mode: "reverify"; itemId: string; reason: string }
  | { mode: "key"; studyDay: string; attempts: KeyAttempt[] }
  | ({ mode: "appeal" } & AppealResolveInput)
  | { mode: "merge"; edgeId: string };

/** Nights a key re-check may take before an open check drops the gate unjudged. */
export const KEY_RECHECK_NIGHTS = 2;
/** Runs that may hold a report's re-check (its own and the night's retries) before an open check dismisses it. */
export const REVERIFY_TRIES = 3;
/** Item statuses a report's retry still reads as out of service — the night retries those (and, facts only, a retired one's). */
export const REPORTED_STATUSES: readonly ItemStatus[] = ["reported", "suspended"];
const OPEN: TaskStatus[] = ["queued", "parked", "running", "reducing"];
const TRUSTED = new Set(["pro", "student"]);
const done = (warnings: string[] = [], commits: Record<string, number> = {}, followUps: NewTask[] = []): ReduceOutcome => ({ status: "done", followUps, warnings, commits });

/** A re-check that answered part of its claims has a `:r1` still running: wait for it once (`<key>:w`). */
async function waitForNarrow(task: TaskRecord<ResolveInput>): Promise<NewTask | null> {
  if (task.key.endsWith(":w") || !task.deps.length) return null;
  const open = await prisma.conceptTask.findMany({ where: { runId: task.runId, key: { in: task.deps.map((d) => `${d}:r1`) }, status: { in: OPEN } }, select: { key: true } });
  if (!open.length) return null;
  return { key: `${task.key}:w`, role: "resolve", deps: open.map((o) => o.key), onDepFail: "run", priorityClass: task.priorityClass, priority: task.priority, input: { ...task.input } };
}

// §2 Reports and stale items

export interface ReverifyDecision { item: "retire" | "live" | "keep"; voidAnswers: boolean; flag: "resolved" | "open" | "dismissed" }
/**
 * What a report's checks decide (book §5.3.8): a faulty item (its check failed, or a fact behind it
 * is wrong) is retired, and a reported one's answers are void („Diese Frage war fehlerhaft“; a
 * stale item's answers were graded while its facts stood, and those a wrong fact counted against
 * are voided with the fact); a sound reported item stays out of service (a replacement is written
 * on the unit's next need), a sound stale one goes live again. The flag is resolved once every
 * check answered, stays open for the night's retry while one is out, and is dismissed on the last try.
 * [bug sweep #18] An item an earlier run already `retired` stays retired and needs no item check: once
 * the facts its retry re-checks (`team-night-upkeep.ts › reportRetries`) all answered, the flag is resolved.
 */
export function decideReverify(x: { reason: string; itemOk: boolean | null; facts: readonly (boolean | null)[]; lastTry: boolean; retired?: boolean }): ReverifyDecision {
  const faulty = x.itemOk === false || x.facts.some((f) => f === false);
  const complete = (x.itemOk !== null || x.retired === true) && x.facts.every((f) => f !== null);
  return {
    item: faulty || x.retired ? "retire" : x.reason === "stale" && complete ? "live" : "keep", voidAnswers: faulty && x.reason !== "stale",
    flag: complete ? "resolved" : x.lastTry ? "dismissed" : "open",
  };
}

async function resolveReverify(ctx: ReduceContext, task: TaskRecord<ResolveInput>, input: Extract<ResolveInput, { mode: "reverify" }>): Promise<ReduceOutcome> {
  const { userId } = ctx;
  const item = await prisma.conceptItem.findFirst({ where: { id: input.itemId, userId }, select: { id: true, status: true } });
  if (!item) return done([`resolve: item ${input.itemId} is gone`]);
  const [itemOk, facts, tries] = await Promise.all([
    itemCheckResult(userId, task.runId, itemCheckKey(input.itemId), input.itemId, "report"),
    recheckResults(userId, task.runId, recheckVerifyKey(input.itemId), ctx.language),
    reverifyTries(userId, input.itemId),
  ]);
  const claimed = parseJson<{ claims?: VerifyClaim[] }>((await prisma.conceptTask.findFirst({ where: { runId: task.runId, key: recheckVerifyKey(input.itemId) }, select: { input: true } }))?.input, {}).claims ?? [];
  const results = claimed.flatMap((c) => (c.factId ? [facts.get(c.factId) ?? { factId: c.factId, result: null, quote: null, note: null, taskId: "" }] : []));
  const d = decideReverify({ reason: input.reason, itemOk, facts: results.map((r) => r.result), lastTry: tries >= REVERIFY_TRIES, retired: item.status === "retired" });
  const fixed = await fixWrongFacts(ctx, results.filter((r) => r.result === false), "fix", { note: ctx.language === "english" ? "fact corrected after a report" : "Fakt nach Meldung korrigiert" });
  const kept = await keepFacts(userId, results.filter((r) => r.result === true));
  let voided = 0;
  if (d.item === "retire") {
    await setItemStatus(userId, input.itemId, "retired", { from: ["reported", "suspended", "stale", "live", "verifying"], reason: itemOk === false ? "report: item check failed" : "report: fact wrong" });
    if (d.voidAnswers) {
      for (const a of await prisma.conceptAttempt.findMany({ where: { userId, itemId: input.itemId, status: { in: ["graded", "pending"] } }, select: { id: true, status: true, signalSentAt: true, gradeTaskId: true } })) {
        await voidAttempt(userId, a, ctx.now);
        voided++;
      }
    }
  } else if (d.item === "live") await setItemStatus(userId, input.itemId, "live", { from: ["stale"] });
  if (d.flag !== "open") {
    const result = results.some((r) => r.result === false) ? "fixed" : d.item === "retire" ? "retired" : d.flag === "resolved" ? "kept" : "unchecked";
    const pages = new Map((await prisma.conceptFact.findMany({ where: { userId, id: { in: results.map((r) => r.factId) } }, select: { id: true, page: true } })).map((f) => [f.id, f.page]));
    await prisma.conceptItemFlag.updateMany({
      where: { userId, itemId: input.itemId, kind: { in: ["report", "slide_differs"] }, status: "open" },
      data: {
        status: d.flag, resolvedAt: ctx.now,
        resolution: JSON.stringify({ result, item: itemOk, facts: results.map((r) => ({ factId: r.factId, result: r.result, page: pages.get(r.factId) ?? null, quote: r.quote, note: r.note })), taskId: task.id }),
      },
    });
  }
  return done([], { ...fixed, ...kept, voided, retired: d.item === "retire" ? 1 : 0, live: d.item === "live" ? 1 : 0, flagOpen: d.flag === "open" ? 1 : 0 });
}

// §3 The key re-check batch

/** One confident error's checks (D61): its item check when it had one, then each key fact — true
 *  when trusted now (pro- or student-verified), else its re-check's outcome. */
export function keyChecks(a: KeyAttempt, itemOk: boolean | null, facts: ReadonlyMap<string, FactResult>, trusted: ReadonlySet<string>): (boolean | null)[] {
  return [...(a.itemChecked ? [itemOk] : []), ...a.factIds.map((id) => (trusted.has(id) ? true : facts.get(id)?.result ?? null))];
}
/** The gate's end (`concept-session.ts › resolveConfidentError`: only a failed check refutes); on
 *  its last night a check still out drops the gate unjudged (`dropped`). */
export function keyVerdict(checks: readonly (boolean | null)[], lastNight: boolean): "checking" | "confirmed" | "refuted" | "dropped" {
  const state = resolveConfidentError(checks);
  return state === "checking" && lastNight ? "dropped" : state;
}

async function resolveKeyBatch(ctx: ReduceContext, task: TaskRecord<ResolveInput>, input: Extract<ResolveInput, { mode: "key" }>): Promise<ReduceOutcome> {
  const { userId } = ctx;
  const facts = await recheckResults(userId, task.runId, recheckVerifyKey(input.studyDay), ctx.language);
  const all = [...facts.values()];
  const fixed = await fixWrongFacts(ctx, all.filter((r) => r.result === false), "fix", { note: ctx.language === "english" ? "fact corrected by the key re-check" : "Fakt durch die Schlüsselprüfung korrigiert" });
  const kept = await keepFacts(userId, all.filter((r) => r.result === true));
  const factIds = [...new Set(input.attempts.flatMap((a) => a.factIds))];
  const trusted = new Set((await prisma.conceptFact.findMany({ where: { userId, id: { in: factIds } }, select: { id: true, verifiedBy: true } })).filter((f) => f.verifiedBy && TRUSTED.has(f.verifiedBy)).map((f) => f.id));
  const counts = { confirmed: 0, refuted: 0, checking: 0, dropped: 0 };
  for (const a of input.attempts) {
    const row = await prisma.conceptAttempt.findFirst({ where: { id: a.attemptId, userId }, select: { status: true, confidentError: true } });
    if (!row || row.confidentError !== "checking") continue;
    if (row.status === "void") {
      // a wrong key fact already voided it (fixWrongFacts): the gate ends refuted, nothing more to undo
      const cas = await prisma.conceptAttempt.updateMany({ where: { id: a.attemptId, userId, confidentError: "checking" }, data: { confidentError: "refuted", version: { increment: 1 } } });
      counts.refuted += cas.count;
      continue;
    }
    const itemOk = a.itemChecked ? await itemCheckResult(userId, task.runId, keyRecheckKey(input.studyDay), a.itemId, "key_recheck") : null;
    const state = keyVerdict(keyChecks(a, itemOk, facts, trusted), a.nights + 1 >= KEY_RECHECK_NIGHTS);
    counts[state]++;
    if (state === "dropped") {
      // no check failed: the answer keeps its grade and the item stays live, only the next-day priority is off
      await prisma.conceptAttempt.updateMany({ where: { id: a.attemptId, userId, confidentError: "checking" }, data: { confidentError: "no", version: { increment: 1 } } });
    } else if (state !== "checking") await setConfidentError(userId, a.attemptId, state);
  }
  return done([], { ...counts, ...fixed, ...kept });
}

// §4 The module and its re-check tasks

async function runResolve(ctx: ReduceContext, task: TaskRecord<ResolveInput>): Promise<ReduceOutcome> {
  const input = task.input;
  const wait = await waitForNarrow(task);
  if (wait) return done([`resolve ${task.key} waits for ${wait.deps?.join(", ")}`], {}, [wait]);
  switch (input.mode) {
    case "reverify": return resolveReverify(ctx, task, input);
    case "key": return resolveKeyBatch(ctx, task, input);
    case "appeal": return resolveAppeal(ctx, task.runId, input);
    case "merge": return resolveMerge(ctx, task, input);
    default: throw new Error(`resolve: unknown mode ${(input as { mode?: string }).mode ?? "-"}`);
  }
}

/** The code role `resolve` (reports, re-checks, appeal patches; merges in P15). */
export const resolveModule: CodeTaskModule<ResolveInput> = { role: "resolve", run: runResolve };

/** A fact re-check task (mode recheck, pro): one claim per fact under a call-local key (C1…, the
 *  verifier's own key shape — a fact id would be dropped by its parser); it names no unit and no
 *  page, so the knowledge verifier's unit completion never touches it. */
export function recheckTask(key: string, factIds: readonly string[], priorityClass: number, extra: Partial<NewTask> = {}): NewTask<VerifierTaskInput> {
  return {
    key, role: "verifier", tier: "pro", priorityClass, ...extra,
    input: { tier: "pro", rerun: true, mode: "recheck", claims: [...new Set(factIds)].map((factId, i) => ({ key: `C${i + 1}`, factId })), unitIds: [], pages: [] },
  };
}

/** The appeal reducer's follow-ups on CARD_WRONG with PATCH lines (book §4.6 „appeal“, §5.3.7): ONE
 *  pro re-check of the facts the patches name AND of the corrections code accepted
 *  (`team-resolve-appeal.ts › stagePatches`, stored unverified), then `resolve` with the patches
 *  as code read them (else it reads them off the appeal task's reply). */
export function appealPatchTasks(attemptId: string, factIds: readonly string[], priorityClass: number = PRIORITY_CLASS.interactive, candidates: readonly string[] = [],
  patches: readonly AppealPatch[] = []): NewTask[] {
  if (!factIds.length) return [];
  const verify = recheckTask(patchVerifyKey(attemptId), [...factIds, ...candidates], priorityClass, { deps: [appealKey(attemptId)] });
  const input: ResolveInput = { mode: "appeal", attemptId, ...(patches.length ? { patches: patches.map((p) => ({ ...p })) } : {}) };
  return [verify, { key: resolveKey(attemptId), role: "resolve", deps: [verify.key], onDepFail: "run", priorityClass, input }];
}

/**
 * The verifier in mode `recheck` (a report's, the night's, an appeal patch's): its verdicts stay on
 * the task — `resolve` applies them with code's quote and slot checks — so its reduce writes
 * nothing and never touches an upload's units; a final failure leaves the facts as they are.
 */
export const recheckReducer: TeamRoleReducer<VerifierTaskInput, VerifierReply> = {
  tierFor: (task) => task.tier ?? "pro",
  reduce: async (_ctx, task, parsed) => done([], { claims: task.input.claims.filter((c) => c.factId).length, verdicts: parsed.verdicts.length }),
  onFailed: async (_ctx, task) => ({ status: "degraded", followUps: [], warnings: [`${task.key} failed — its facts stay as they are, resolve decides without it`] }),
};
/** The knowledge verifier's reducer with recheck tasks routed to `recheckReducer` (the registry's
 *  verifier entry wraps `team-knowledge-reducers.ts › verifierReducer` with it). */
export function withRecheck(base: TeamRoleReducer<VerifierTaskInput, VerifierReply>): TeamRoleReducer<VerifierTaskInput, VerifierReply> {
  const recheck = (task: TaskRecord<VerifierTaskInput>) => task.input?.mode === "recheck";
  return {
    tierFor: (task) => (recheck(task) ? task.tier ?? "pro" : base.tierFor ? base.tierFor(task) : task.tier ?? task.input.tier ?? "flash"),
    reduce: (ctx, task, parsed) => (recheck(task) ? recheckReducer.reduce(ctx, task, parsed) : base.reduce(ctx, task, parsed)),
    onFailed: async (ctx, task) => (recheck(task) ? (recheckReducer.onFailed as NonNullable<typeof recheckReducer.onFailed>)(ctx, task)
      : base.onFailed ? base.onFailed(ctx, task) : { status: "degraded", followUps: [], warnings: [] }),
  };
}
