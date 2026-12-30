// The code role `plan_night` (book §4.4 code roles, §4.6 „night“; §5.3.8, §5.4.5, §5.4.6, D61): what the night run
// writes and re-checks for the study day ahead, planned by code from the day plan and the day's answers. Suite: teamnight.
// SECTIONS (grep "^// §"):
//   §1 Inputs and the calls left · §2 Relearn and the key re-check · §3 The module
import { prisma } from "@/lib/db";
import { isIsoDay, dayOfIso, isoOfDay } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ItemSecret } from "@/lib/concepts/concept-item-types";
import { planRelearnTask, keyRecheckTasks, relearnWant, type RelearnTarget } from "@/lib/concepts/concept-item-dag";
import type { MinutePlan } from "@/lib/concepts/concept-minutes";
import { fetchDayPlan } from "@/lib/concepts/concept-plan-queries";
import { readProjectModules, readSprintModules } from "@/lib/concepts/concept-project-scope";
import { authoringDemand, pairPartnerOf } from "@/lib/concepts/concept-rounds";
import { THREE_LEVEL_FAMILIES, factsToRecheck } from "@/lib/concepts/concept-session";
import { CODE_ROLES, PRIORITY_CLASS, type TaskStatus } from "@/lib/concepts/concept-team-contract";
import { resolveKey } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, RunRecord, TaskRecord } from "@/lib/concepts/concept-team-types";
import { keyFactIds } from "@/lib/concepts/concept-items-store";
import { refreshCaseTwins } from "@/lib/concepts/concept-case-twin-store";
import { setConfidentError } from "@/lib/concepts/concept-attempt-grade";
import { retryMerges } from "@/lib/concepts/concept-merge-store";
import { autoMergeRepeats } from "@/lib/concepts/concept-merge-auto";
import { reconcileFocus } from "@/lib/concepts/concept-focus-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { trustFigureFacts } from "@/lib/concepts/concept-tracking";
import type { KeyAttempt, ResolveInput } from "@/lib/team/team-resolve";
import { relearnCarryOver } from "@/lib/team/team-depth-reducers";
import { settleStaleAudits } from "@/lib/team/team-grade-reducers";
import { NIGHT_CALLS, NightBudget, authoringTasks, joinNeeds, nightNeeds } from "@/lib/team/team-night-authoring";
import { demoteChronicDebt, knowledgeRetries, reportRetries, staleItems } from "@/lib/team/team-night-upkeep";
import { rebookStandIns, serveOpenCores } from "@/lib/team/team-item-standin";
import { planLead } from "@/lib/team/team-lead-reducer";
import { planTutors } from "@/lib/team/team-tutor-reducers";

/**
 * Code decides, never a model: `plan_night` reads, demotes and enqueues; the calls it plans run
 * after it in the night run (class 3, cap `TEAM_RUN_CAPS.night`), cheapest decisions first:
 *   debt       chronic debt (K-L3): `concept-minutes.ts › chronicDebt` over the day that just ended →
 *              `concept-memory-store.ts › markSweepOnly` (the ladder day stays);
 *   audits     an audit still pending 24 h after its grade settles as a plain single pass
 *              (`team-grade-reducers.ts › settleStaleAudits`, D18) — before relearn reads the fails;
 *   knowledge  a failed builder's `unbuilt` units and a failed linker get ONE night retry in their
 *              upload run; a degraded lecture whose units all got their card is `ready` again;
 *   merges     an accepted merge whose run ended unapplied (a reviser part failed) starts a new run, one an apply
 *              left cut resumes, a merge two runs did not apply is offered again (≤ 4 edges a night,
 *              `concept-merge-store.ts › retryMerges`, P15); [owner, 2026-10-20] with the graph off
 *              (`CONCEPT_POLICY.connections`) it also merges certain repeats itself, no tap (`concept-merge-auto.ts ›
 *              autoMergeRepeats`, ≤ 4 a night);
 *   figures    [owner, 2026-11-01] with his „Stimmt“ off (`CONCEPT_POLICY.pictureTaps`) code confirms the figure facts of
 *              built units, 0 calls (`concept-tracking.ts › trustFigureFacts`) — before the needs, which then plan them;
 *   focus      the Kontrollfragen and seminar focus after the merges, 0 calls (`concept-focus-store.ts ›
 *              reconcileFocus`): a row a merge moved or a unit built since the attach follows the plan, an attachment
 *              whose upload lost its lectures is released and deleted; nothing attached → two counts, no write;
 *   cases      [owner, 2026-11-24] „Fall zum Ankreuzen“, 0 calls (`concept-case-twin-store.ts › refreshCaseTwins`): after the
 *              merges, a ticked case twin whose source or option concept is gone is retired and the twins of the
 *              modules that tick cases are derived — before the day plan, which may then tick a Kern's refresh; a
 *              failed refresh is a warning, never the night's failure (twins are an optimisation);
 *   key        the study day's ONE key re-check batch (D61, K-M2) + its `resolve`; a confident error
 *              whose key facts are all pro- or student-verified by now is confirmed without a call;
 *   reports    a report whose checks left its flag open gets its re-check again (≤ `REVERIFY_TRIES`);
 *   relearn    the study day's ONE `author_relearn` (`ra:<studyDay>`): what earlier calls still owe
 *              (`team-depth-reducers.ts › relearnCarryOver`) first, then deep fails not yet targeted;
 *   stand-ins  [P9h2 review] a Kern whose booked core stand-in retired books its next live card
 *              (`team-item-standin.ts › rebookStandIns`, 0 calls) — before the needs, so none asks a core; [2026-11-28] so
 *              does a Kern no call can write a core for and the upload's sweep never booked (`› serveOpenCores`): its
 *              live card, else no core call but one forward of a core fact among the quick calls (`coreForwards`), else
 *              its line alone (`coresOpen`) — such a core call failed every night with nothing to write;
 *   needs      the day plan (`fetchDayPlan`, planned slots and those dropped for want of an item):
 *              each slot's selector need plus `authoringDemand` → depth, quick and closed calls; [owner, 2026-11-30]
 *              then the same of each active Referat project's own plan (`concept-project-scope.ts`), joined after his day's;
 *   stale      a stale item citing a gone fact is retired, one with sound facts re-checked;
 *   tutors     [owner, 2026-12-30] the module tutors (docs/concepts-tutors.md): one call per module he answered in, on calls of
 *              their own (`TUTOR_CALLS`); follow-up questions he has not met yet move to the new day (0 calls);
 *   lead       [owner, 2026-11-28] the team lead (docs/concepts-lead.md): tonight's brief is counted and stored, and its ONE
 *              call is planned only when his inputs changed (`team-lead-reducer.ts › planLead`), after the tutors — notes and
 *              the answers it comes back to, nothing else.
 * The authoring lives in `team-night-authoring.ts`, the upkeep (debt, knowledge, reports, stale
 * items) in `team-night-upkeep.ts`. Every planned call is weighed against the run's calls left
 * (`team-night-authoring.ts › NightBudget`); what does not fit stays a need for the next night. A
 * repeat (stale recovery re-runs a code task) re-enqueues the same keys, which the queue keeps
 * (P2002); every write is CAS or an idempotent `updateMany`.
 */

// §1 Inputs and the calls left

export interface NightInput { studyDay: string }
/** [2026-12-30] The calls of the tutors, kept out of the authors' budget: ≤ `tutor.modulesPerNight` modules, the head tutor,
 *  the follow-up author, its blind check, and one retry (`TEAM_RUN_CAPS.night` grew by as many). */
export const TUTOR_CALLS = CONCEPT_POLICY.tutor.modulesPerNight + 4;
/** Calls a night keeps free: `:r1` retries, format reminders and re-authors of rejected drafts (4), and the tutors'. */
export const NIGHT_RESERVE_CALLS = 4 + TUTOR_CALLS;
/** Deep fails older than this many days wait for the concept's next deep item, not for relearn. */
export const RELEARN_LOOKBACK_DAYS = 7;
const OPEN: TaskStatus[] = ["queued", "parked", "running", "reducing"];
const DAY_MS = 86_400_000;
const DEEP_FAMILIES = ["deep", "chain"];
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The run's calls left for planning: its cap less what it spent, the reserve and the model tasks
 *  already waiting in it (work deferred „to the night“ by a reducer). */
async function callsLeft(run: RunRecord, taskId: string): Promise<number> {
  const waiting = await prisma.conceptTask.count({ where: { runId: run.id, id: { not: taskId }, status: { in: OPEN }, role: { notIn: [...CODE_ROLES] } } });
  return Math.max(0, run.callCap - run.callCount - NIGHT_RESERVE_CALLS - waiting);
}

// §2 Relearn and the key re-check

/**
 * The study day's ONE relearn call (book §7.11, K-M2, K-P4): his graded deep and chain fails of the
 * last `RELEARN_LOOKBACK_DAYS` days with an error route, none whose audit, confident-error check or
 * appeal is still open (a „sicher“ fail waits for its audit, D18 rule d). First what earlier calls
 * still owe (`relearnCarryOver`: a target left unanswered, or a form rejected once — never re-authored
 * the same day), with the forms still owed; then the fails no relearn call has named yet, one per item
 * (a chain's latest failed step), confirmed confident errors first, then by grading priority, oldest
 * first; ≤ `relearn.targetsPerDay`, the rest next day. A carried target whose answer left the window
 * (older, voided, raised by an appeal) is dropped.
 */
async function relearnFor(userId: string, studyDay: string, day: number, now: Date): Promise<{ task: NewTask | null; deferred: number }> {
  const [fails, earlier] = await Promise.all([
    prisma.conceptAttempt.findMany({
      where: {
        userId, status: "graded", mode: "practice", verdict: "fail", errorRoute: { in: ["memory", "confusion", "application", "method"] }, studyDay: { gte: day - RELEARN_LOOKBACK_DAYS },
        audit: { notIn: ["pending", "disputed"] }, confidentError: { notIn: ["checking", "refuted"] }, appeal: { not: "pending" }, item: { family: { in: DEEP_FAMILIES } },
      },
      orderBy: { submittedAt: "desc" }, select: { id: true, itemId: true, errorRoute: true, priority: true, submittedAt: true, confidentError: true },
    }),
    prisma.conceptTask.findMany({ where: { userId, role: "author_relearn" }, select: { input: true } }),
  ]);
  const targeted = new Set(earlier.flatMap((t) => parseJson<{ targets?: { attemptId?: unknown }[] }>(t.input, {}).targets?.map((x) => str(x.attemptId)) ?? []));
  const open = new Map(fails.map((a) => [a.id, a]));
  const items = new Set<string>();
  const owed = (await relearnCarryOver(userId, new Date(now.getTime() - RELEARN_LOOKBACK_DAYS * DAY_MS)))
    .filter((t) => { const a = open.get(t.attemptId); return !!a && !items.has(a.itemId) && !!items.add(a.itemId); });
  const fresh = fails.filter((a) => !targeted.has(a.id) && !items.has(a.itemId) && items.add(a.itemId))
    .sort((a, b) => Number(b.confidentError === "confirmed") - Number(a.confidentError === "confirmed") || b.priority - a.priority || a.submittedAt.getTime() - b.submittedAt.getTime());
  const targets: RelearnTarget[] = [...owed, ...fresh.map((a) => ({ attemptId: a.id, route: a.errorRoute as RelearnTarget["route"], want: relearnWant(a.errorRoute as RelearnTarget["route"]) }))];
  const plan = planRelearnTask(studyDay, targets);
  return { task: plan.task, deferred: plan.deferred.length };
}

/**
 * The study day's ONE key re-check batch (D61, K-M2; `concept-item-dag.ts › keyRecheckTasks`): his
 * keyed confident errors still `checking` and in no open batch. One whose key facts are all pro-
 * or student-verified by now is `confirmed` at once, as the gate would; the rest bring their item
 * (checked by the batch's item check when it fits the day's mode) and their facts not checked yet
 * (each once, never a trusted one). An answer whose item or facts did not fit waits for the next
 * night; the others go to `resolve` (mode key) with the nights that held them before.
 */
async function keyBatch(userId: string, runId: string, studyDay: string): Promise<{ tasks: NewTask[]; confirmed: number; waiting: number }> {
  const [rows, batches, rechecks] = await Promise.all([
    prisma.conceptAttempt.findMany({ where: { userId, confidentError: "checking", status: "graded" }, orderBy: { submittedAt: "asc" }, select: { id: true, itemId: true, item: { select: { family: true, targets: true, secret: true } } } }),
    prisma.conceptTask.findMany({ where: { userId, role: "resolve", key: { startsWith: "resolve:key:" } }, select: { runId: true, status: true, input: true } }),
    prisma.conceptTask.findMany({ where: { userId, role: "verifier", status: { in: OPEN }, key: { startsWith: "verify:recheck:" } }, select: { input: true } }),
  ]);
  // the nights (runs) whose batch held an answer; one still open, or tonight's, keeps it out
  const held = new Map<string, Set<string>>(), open = new Set<string>();
  for (const b of batches) {
    for (const a of parseJson<{ attempts?: KeyAttempt[] }>(b.input, {}).attempts ?? []) {
      if (OPEN.includes(b.status as TaskStatus) || b.runId === runId) open.add(a.attemptId);
      else held.set(a.attemptId, (held.get(a.attemptId) ?? new Set<string>()).add(b.runId));
    }
  }
  const queued = new Set(rechecks.flatMap((t) => (parseJson<{ claims?: { factId?: unknown }[] }>(t.input, {}).claims ?? []).map((c) => str(c.factId))));
  const quick = rows.filter((a) => !open.has(a.id) && !THREE_LEVEL_FAMILIES.has(a.item.family as ItemFamily));
  const keysOf = new Map(quick.map((a) => {
    const secret = parseJson<ItemSecret | null>(a.item.secret, null);
    return [a.id, secret ? keyFactIds(secret, { targets: a.item.targets }) : []];
  }));
  const trust = new Map((await prisma.conceptFact.findMany({ where: { userId, id: { in: [...new Set([...keysOf.values()].flat())] } }, select: { id: true, verifiedBy: true } })).map((f) => [f.id, f]));
  let confirmed = 0;
  const pending: typeof quick = [];
  const facts: string[] = [];
  for (const a of quick) {
    const keyFacts = (keysOf.get(a.id) ?? []).map((id) => ({ id, verifiedBy: trust.get(id)?.verifiedBy ?? null }));
    if (!keyFacts.length) continue;
    const todo = factsToRecheck(keyFacts, queued);
    if (!todo.length && keyFacts.every((f) => f.verifiedBy === "pro" || f.verifiedBy === "student")) {
      if (await setConfidentError(userId, a.id, "confirmed")) confirmed++;
      continue;
    }
    todo.forEach((id) => { queued.add(id); facts.push(id); });
    pending.push(a);
  }
  const items = [...new Map(pending.map((a) => [a.itemId, { itemId: a.itemId, family: a.item.family as ItemFamily }])).values()];
  const plan = keyRecheckTasks(studyDay, items, facts);
  const late = new Set([...plan.deferredItems]), lateFacts = new Set(plan.deferredFacts), checked = new Set(items.map((i) => i.itemId).filter((id) => !late.has(id) && !plan.factOnlyItems.includes(id)));
  const attempts: KeyAttempt[] = pending.filter((a) => !late.has(a.itemId) && !(keysOf.get(a.id) ?? []).some((id) => lateFacts.has(id)))
    .map((a) => ({ attemptId: a.id, itemId: a.itemId, factIds: keysOf.get(a.id) ?? [], itemChecked: checked.has(a.itemId), nights: held.get(a.id)?.size ?? 0 }));
  if (!attempts.length) return { tasks: [], confirmed, waiting: pending.length };
  const input: ResolveInput = { mode: "key", studyDay, attempts };
  const resolve: NewTask = { key: resolveKey(`key:${studyDay}`), role: "resolve", deps: plan.tasks.map((t) => t.key), onDepFail: "run", priorityClass: PRIORITY_CLASS.night, input: { ...input } };
  return { tasks: [...plan.tasks, resolve], confirmed, waiting: pending.length - attempts.length };
}

// §3 The module

/** The discrimination pairs the depth dial recorded (`ConceptMemory.pairKey` on a core) of the
 *  concepts the day plans. */
async function discriminationPairs(userId: string, plan: MinutePlan): Promise<{ conceptId: string; partnerId: string }[]> {
  const concepts = [...new Set(plan.planned.flatMap((i) => (i.conceptId ? [i.conceptId] : [])))];
  if (!concepts.length) return [];
  const rows = await prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", unitId: { in: concepts }, pairKey: { not: null } }, select: { unitId: true, pairKey: true } });
  return rows.flatMap((r) => { const partnerId = pairPartnerOf(r.pairKey, r.unitId); return partnerId ? [{ conceptId: r.unitId, partnerId }] : []; });
}

async function runPlanNight(ctx: ReduceContext, task: TaskRecord<NightInput>): Promise<ReduceOutcome> {
  const studyDay = task.input?.studyDay;
  if (!isIsoDay(studyDay)) throw new Error(`plan_night: study day „${String(studyDay)}“ is no ISO date`);
  // a night that runs late plans the study day it runs in
  const day = Math.max(dayOfIso(studyDay), studyDayNumber(ctx.now));
  const { userId } = ctx;
  const budget = new NightBudget(await callsLeft(ctx.run, task.id));
  const demoted = await demoteChronicDebt(userId, day - 1, ctx.now);
  const auditsSettled = await settleStaleAudits(userId, ctx.now);
  const knowledge = await knowledgeRetries(userId, studyDay, ctx.now);
  const merges = await retryMerges(userId, ctx.now);
  // [owner, 2026-10-20] no merge taps while the graph is off: the night merges certain repeats itself
  const autoMerged = CONCEPT_POLICY.connections.on ? 0 : await autoMergeRepeats(userId, ctx.now);
  // [owner, 2026-11-01] no „Stimmt“ on figure facts: the night confirms them itself, before the day plan and its authors
  const figuresTrusted = CONCEPT_POLICY.pictureTaps.on ? 0 : await trustFigureFacts(userId, ctx.now);
  const focus = await reconcileFocus(userId, ctx.now);
  // an optimisation, never a gate: a failed refresh leaves the twins as they are and the night goes on
  const caseError: string[] = [];
  const cases = await refreshCaseTwins(userId, day).catch((err: unknown) => {
    caseError.push(`plan_night ${studyDay}: case twins not refreshed — ${err instanceof Error ? err.message : String(err)}`);
    return { created: 0, revived: 0, retired: 0, restored: 0 };
  });
  const key = await keyBatch(userId, ctx.run.id, studyDay);
  const keyTasks = key.tasks.length && budget.take(NIGHT_CALLS.key) ? key.tasks : [];
  const reports = await reportRetries(userId, budget, ctx.now);
  const relearn = await relearnFor(userId, studyDay, day, ctx.now);
  const relearnTasks = relearn.task && budget.take(NIGHT_CALLS.relearn) ? [relearn.task] : [];
  let waiting = (key.tasks.length && !keyTasks.length ? 1 : 0) + (relearn.task && !relearnTasks.length ? 1 : 0);
  const standIns = await rebookStandIns(userId);
  // [2026-11-28] a Kern the upload's sweep missed: its card (0 calls), else no core call — a forward of a core fact below
  const cores = await serveOpenCores(userId);

  const { plan, slots } = await fetchDayPlan(userId, ctx.now, { day, view: false });
  let needs = nightNeeds(plan, slots, authoringDemand(plan, await discriminationPairs(userId, plan), []));
  // [owner, 2026-11-30] his Referat projects (docs/concepts-project.md): each active one is planned alone, on its own
  // minutes, and its needs join his day's — after them, so the night's calls go to his day first. None → `needs` as it was.
  const projectModules = await readProjectModules(userId), projects = [...projectModules.values()].filter((p) => p.active);
  const needsOf = async (key: string) => {
    const own = await fetchDayPlan(userId, ctx.now, { day, view: false, project: key });
    return nightNeeds(own.plan, own.slots, authoringDemand(own.plan, await discriminationPairs(userId, own.plan), []));
  };
  for (const p of projects) needs = joinNeeds(needs, await needsOf(p.key));
  // [owner, 2026-12-29] his running „Klausur-Sprints“ (docs/concepts-sprint.md), planned alone as well (`sprint.nightMinutes`):
  // BEFORE his day's — their exam is at most a month off, and a question missing tomorrow is one he cannot practise
  const sprints = [...(await readSprintModules(userId, day)).values()].filter((s) => s.runs && !projectModules.has(s.key));
  for (const s of sprints) needs = joinNeeds(await needsOf(s.key), needs);
  const { depth, quick, closed, waiting: authoring, coreForwards, coreLines } = await authoringTasks(userId, needs, budget, cores.open);
  waiting += authoring;
  const stale = await staleItems(userId, budget);
  // [2026-12-30] the module tutors read what he wrote, on calls of their own
  const tutors = await planTutors(userId, isoOfDay(day), day);
  // [2026-11-28] the team lead, last: tonight's brief (0 calls) and its ONE call — only when his inputs changed, never from
  // the authors' budget (it takes a call of the run's cap; a night at its cap asks again the next night). It waits for the tutors.
  const lead = await planLead(userId, isoOfDay(day), day, ctx.now, () => ctx.run.callCap - ctx.run.callCount >= 1, tutors.tasks.map((t) => t.key));

  const followUps = [...tutors.tasks, ...keyTasks, ...reports.tasks, ...relearnTasks, ...depth, ...quick, ...closed, ...stale.tasks, ...(lead.task ? [lead.task] : [])];
  return {
    status: "done", followUps,
    warnings: [
      ...standIns, ...cores.lines, ...coreLines, ...caseError, ...(waiting ? [`plan_night ${studyDay}: ${waiting} call(s) did not fit the night's calls — they wait for the next night`] : []),
      ...(merges.resumed || merges.reopened ? [`plan_night ${studyDay}: ${merges.resumed} cut merge(s) resumed, ${merges.reopened} merge(s) offered again after two runs`] : []),
      ...tutors.warnings, ...lead.warnings,
    ],
    commits: {
      demoted, auditsSettled, ...knowledge, mergesRestarted: merges.restarted, mergesResumed: merges.resumed, mergesReopened: merges.reopened, autoMerged, figuresTrusted, focus: focus.written,
      keyChecks: keyTasks.length ? 1 : 0, keyConfirmed: key.confirmed, keyWaiting: key.waiting, reports: reports.tasks.filter((t) => t.role === "resolve").length,
      reportsDismissed: reports.dismissed, relearn: relearnTasks.length, relearnDeferred: relearn.deferred, depth: depth.length, quick: quick.length, closed: closed.length,
      callsWaiting: waiting, stale: stale.tasks.filter((t) => t.role === "resolve").length, staleRetired: stale.retired, standIns: standIns.length + cores.lines.length, callsLeft: budget.left,
      coreForwards, coresOpen: coreLines.length, tutors: tutors.tasks.length, followsCarried: tutors.carried, followsDropped: tutors.dropped, lead: lead.task ? 1 : 0,
      caseTwins: cases.created + cases.revived, caseRetired: cases.retired, caseRestored: cases.restored,
      ...(projects.length ? { projects: projects.length } : {}), ...(sprints.length ? { sprints: sprints.length } : {}),
    },
  };
}

/** The code role `plan_night` (the night run's start, book §4.6). */
export const planNightModule: CodeTaskModule<NightInput> = { role: "plan_night", run: runPlanNight };
