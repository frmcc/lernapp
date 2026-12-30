/**
 * The Runde store of the Konzept-Lernen team engine (book §5.5, §6.4, D21, D64): a Runde started
 * from the day's plan (`concept-plan-queries.ts › planRoundItems`: its items frozen with their
 * exposure, the study day's RETRYs whose result he has seen first), resumed on any device by its
 * key, ended (tomorrow's night run enqueued once the day's budget is reached, K-U3) — by him, or by the last grade a
 * Runde he left waited for (`closeRunde`) —, and the
 * `RundeView` he works from — items without secrets, the queue in code order with pending items
 * skipped forward, his attempts, the quiet „Bewertungen können sich kurz verzögern“ flag (K-U4) and
 * the summary once the queue is empty.
 *
 * The first Runde of a day holds only live items (K-U3): `planRoundItems` hands over only slots
 * with a servable item, and a unit still being written waits for a later Runde. A Runde left open
 * on an earlier study day is `abandoned` when he starts the next one; an ended or abandoned Runde
 * leaves a chain he did not finish `ungraded` (`concept-runde-queue.ts › closeUnfinishedChains`).
 * Library code only enqueues (D41); CAS on `version`, never a `$transaction`; every query scoped
 * by userId.
 */
// SECTIONS (grep "^// §"): §1 start, fetch, end · §2 the view
import type { ConceptRunde } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { budgetFor, isoOfDay } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { fetchDayPlan, planRoundItems } from "@/lib/concepts/concept-plan-queries";
import { withRetriesFirst } from "@/lib/concepts/concept-session";
import { FOLLOW_PREFIX } from "@/lib/concepts/concept-tutor";
import { readyWhere } from "@/lib/concepts/concept-team-contract";
import { PLAN_NIGHT_KEY } from "@/lib/concepts/concept-team-dag";
import { ensureNightRun, ensureSprintRun } from "@/lib/concepts/concept-team-runs";
import { bumpExposure } from "@/lib/concepts/concept-items-store";
import { closeUnfinishedChains, entriesOf, flushHeldGrades, followUpEntry, queueOf, updateRunde, type RundeEntry } from "@/lib/concepts/concept-runde-queue";
import { DEEPISH } from "@/lib/concepts/concept-attempt-grade";
import { displayQueue, entryViews, readAttemptViews } from "@/lib/concepts/concept-attempt-views";
import { minutesDoneToday } from "@/lib/concepts/concept-attempts";
import { finishOrphans } from "@/lib/concepts/concept-attempt-finish";
import { inScope, modulesApart, planScopeOfRunde, sprintOf, type PlanScope } from "@/lib/concepts/concept-project-scope";
import type { RundeSummaryView, RundeView } from "@/lib/concepts/study-views";

// §1 start, fetch, end

/** Today's RETRYs that wait for his next Runde (K-U2): live, of this study day, their result seen,
 *  not yet answered and in no open Runde. Oldest grade first. [owner, 2026-11-30] Of the Runde's own scope
 *  (`concept-project-scope.ts`): a project's retry waits for that project's next Runde, never for one of his day. [2026-12-30]
 *  A follow-up question of the tutors was written only once he knew the result (`concept-tutor-store.ts › followSources`). */
async function waitingRetries(userId: string, today: number, scope: PlanScope): Promise<string[]> {
  const retries = inScope(await prisma.conceptItem.findMany({
    where: { userId, family: "retry", status: "live", expiresDay: today }, orderBy: { createdAt: "asc" }, select: { id: true, parentAttemptId: true, dedupeKey: true, semester: true, subjectMain: true },
  }), scope);
  if (!retries.length) return [];
  const ids = retries.map((r) => r.id);
  const [seen, answered, open] = await Promise.all([
    prisma.conceptAttempt.findMany({ where: { userId, id: { in: retries.map((r) => r.parentAttemptId ?? "") }, seen: true }, select: { id: true } }),
    prisma.conceptAttempt.findMany({ where: { userId, itemId: { in: ids }, status: { not: "void" } }, select: { itemId: true } }),
    prisma.conceptRunde.findMany({ where: { userId, status: "open" }, select: { items: true } }),
  ]);
  const seenIds = new Set(seen.map((s) => s.id));
  const done = new Set(answered.map((a) => a.itemId));
  const held = new Set(open.flatMap((r) => entriesOf(r).map((e) => e.itemId)));
  return retries.filter((r) => r.parentAttemptId && (seenIds.has(r.parentAttemptId) || r.dedupeKey.startsWith(FOLLOW_PREFIX)) && !done.has(r.id) && !held.has(r.id)).map((r) => r.id);
}

/** Study Runden still open from an earlier study day: `abandoned` (an answer a failed request left without its grade
 *  task gets it, `finishOrphans`; their unfinished chains `ungraded`), so nothing waits on a day that is over. Returns
 *  how many were closed. */
async function abandonStale(userId: string, today: number, now: Date): Promise<number> {
  const stale = await prisma.conceptRunde.findMany({ where: { userId, status: "open", mode: "study", studyDay: { lt: today } }, select: { id: true } });
  let closed = 0;
  for (const { id } of stale) {
    const r = await updateRunde(userId, id, (x) => (x.status === "open" ? { status: "abandoned", endedAt: now } : null));
    if (r?.status !== "abandoned") continue;
    await finishOrphans(userId, r, now);
    await closeUnfinishedChains(userId, r);
    closed++;
  }
  return closed;
}

/**
 * POST /api/concepts/runde {action:"start", key} (book §6.4): an open or finished Runde of `key`
 * is returned as it is (idempotent, any device); else today's planned round of that key is
 * frozen — its items, their unit, criterion, minutes key and serve exposure — behind the study
 * day's waiting RETRYs, and each item's exposure goes up. Null when today has no round of that
 * key, or nothing in it can be served yet.
 */
export async function startRunde(userId: string, key: string, now: Date = new Date()): Promise<RundeView | null> {
  const existing = await prisma.conceptRunde.findUnique({ where: { userId_key: { userId, key } } });
  if (existing) return rundeView(userId, existing, now);
  const today = studyDayNumber(now);
  await abandonStale(userId, today, now);
  const round = await planRoundItems(userId, key, now);
  const retries = round ? await waitingRetries(userId, today, await planScopeOfRunde(userId, key, today)) : [];
  const slots = round?.items ?? [];
  if (!round || (!slots.length && !retries.length)) return null;
  const items = await prisma.conceptItem.findMany({ where: { userId, id: { in: [...new Set([...slots.map((s) => s.itemId), ...retries])] } }, select: { id: true, exposures: true } });
  const exposures = new Map(items.map((i) => [i.id, i.exposures]));
  const planned: RundeEntry[] = slots.filter((s, i) => exposures.has(s.itemId) && slots.findIndex((x) => x.itemId === s.itemId) === i).map((s) => ({
    itemId: s.itemId, unitKind: s.unitKind, unitId: s.unitId, planKind: s.planKind, criterion: Math.max(1, s.criterion), formKey: s.formKey, minutes: s.minutes,
    exp: (exposures.get(s.itemId) ?? 0) + 1, nonPromoting: s.nonPromoting, examFormat: s.examFormat,
  }));
  const retryEntries = retries.filter((id) => exposures.has(id) && !planned.some((e) => e.itemId === id)).map((id) => followUpEntry(id, "retry", (exposures.get(id) ?? 0) + 1));
  const entries = [...retryEntries, ...planned];
  if (!entries.length) return null;
  let runde: ConceptRunde;
  try {
    runde = await prisma.conceptRunde.create({
      data: {
        userId, key, mode: "study", semester: round.semester, subjectMain: round.subjectMain, studyDay: today, startedAt: now,
        items: JSON.stringify(entries), queue: JSON.stringify(withRetriesFirst(planned.map((e) => e.itemId), retryEntries.map((e) => e.itemId))), requeues: "[]",
      },
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return rundeView(userId, await prisma.conceptRunde.findUniqueOrThrow({ where: { userId_key: { userId, key } } }), now);
  }
  await bumpExposure(userId, entries.map((e) => e.itemId), now);
  return rundeView(userId, runde, now);
}

/** GET /api/concepts/runde/[id]: his Runde as he works from it, or null (unknown or foreign). An open Runde's answers a failed
 *  request left `pending` without their grade task get it and their move first (`concept-attempt-finish.ts › finishOrphans`). */
export async function fetchRunde(userId: string, rundeId: string, now: Date = new Date()): Promise<RundeView | null> {
  const where = { id: rundeId, userId };
  let runde = await prisma.conceptRunde.findFirst({ where });
  if (runde?.status === "open" && (await finishOrphans(userId, runde, now))) runde = await prisma.conceptRunde.findFirst({ where });
  return runde ? rundeView(userId, runde, now) : null;
}

/**
 * The Runde is `done` (answers still being graded keep grading — [owner, 2026-10-23] D4: their holds lifted now,
 * `concept-runde-queue.ts › flushHeldGrades`, so the next drain takes them —; an open criterion stays open for the deck; a
 * chain he did not finish is left `ungraded`; an answer a failed request left without its grade task gets it,
 * `concept-attempt-finish.ts › finishOrphans`). When his minutes today reach the day's budget, the
 * night run of the NEXT study day is enqueued and its `plan_night` may start now instead of 02:00 (K-U3), so tomorrow's items are
 * written while he is done — the study day's, never the clock's: at 02:30 (still yesterday's study
 * day) that is the night already due, not the one after it (P8 review C03). [2026-12-30] A Klausur-Sprint's Runde instead has
 * the team write what the sprint's next hour lacks (`concept-team-runs.ts › ensureSprintRun`). Without the view, so without the day plan's
 * ~200 queries: his end (`endRunde`) adds those, and a grader's reducer closes a Runde he left while its summary waited
 * („Wird noch bewertet …“) when the last grade it waited for lands (`concept-attempts.ts › landGrade`'s `drained`,
 * `src/lib/team/team-grade-reducers.ts`; backend sweep C3). `ifDrained`: only while its queue is still empty (in the CAS: a
 * RETRY he appended since keeps it open), and a Runde already over is left as it is. The row and, for a study Runde
 * this call closed or ended, its plan scope; null when unknown.
 */
export async function closeRunde(userId: string, rundeId: string, now: Date = new Date(), opts: { ifDrained?: boolean } = {}): Promise<{ runde: ConceptRunde; scope: PlanScope | null } | null> {
  let closing = false;
  const runde = await updateRunde(userId, rundeId, (r) => {
    closing = r.status === "open" && (!opts.ifDrained || (r.mode === "study" && !queueOf(r).length));
    return closing ? { status: "done", endedAt: now } : null;
  });
  if (!runde) return null;
  if (runde.mode !== "study" || (opts.ifDrained && !closing)) return { runde, scope: null };
  await finishOrphans(userId, runde, now);
  await flushHeldGrades(userId, now);
  await closeUnfinishedChains(userId, runde);
  // [owner, 2026-11-30] a project's Runde (`concept-project-scope.ts`) never ends his day: its minutes are its own, so the
  // night's early start reads his day's minutes without any project's, and only a Runde of his day asks for it
  // [owner, 2026-12-29] nor does a running sprint's: he studies there as long as he likes
  const scope = await planScopeOfRunde(userId, runde.key, now);
  const planning = dialPlanningFor(userId, now);
  const { calendar, examDays } = await planning.study();
  const budget = budgetFor(planning.today, calendar, examDays);
  // [owner, 2026-12-30] …but the team writes on for it at once: what the sprint's next hour lacks is no matter for the night
  const sprint = sprintOf(scope);
  if (sprint) await ensureSprintRun(userId, { key: sprint.key, studyDay: isoOfDay(planning.today), by: `runde:${rundeId}` }, now);
  if (!scope.only && budget > 0 && (await minutesDoneToday(userId, now, modulesApart(scope))) >= budget) {
    const night = await ensureNightRun(userId, isoOfDay(planning.today + 1), now, now);
    await prisma.conceptTask.updateMany({ where: { userId, runId: night.id, key: PLAN_NIGHT_KEY, status: "queued", notBefore: { gt: now } }, data: { notBefore: now } });
  }
  return { runde, scope };
}

/**
 * POST /api/concepts/runde/[id] {action:"end"}: `closeRunde` (the route's kick drains the grades it lifted), and the
 * summary names the day plan's next Runde that can start. Idempotent: a Runde a landing grade closed already ends alike. Null
 * when unknown.
 */
export async function endRunde(userId: string, rundeId: string, now: Date = new Date()): Promise<RundeView | null> {
  const closed = await closeRunde(userId, rundeId, now);
  if (!closed) return null;
  const { runde, scope } = closed;
  if (runde.mode !== "study" || !scope) return rundeView(userId, runde, now);
  // the next Runde: the first round of the same plan — his day's, or the project's — (started ones are skipped) with an item to serve
  const plan = await fetchDayPlan(userId, now, { view: false, project: scope.only?.key ?? null });
  const round = plan.rounds.find((r) => r.key !== runde.key && r.items.some((i) => plan.slots.get(i.key)?.itemId));
  const next = round ? { key: round.key, moduleCode: round.moduleCode, moduleName: round.subjectMain, estMin: Math.max(1, Math.round(round.minutes)) } : null;
  return rundeView(userId, runde, now, { next });
}

// §2 the view

/** The Runde's summary (book §6.5 „Runde fertig“): minutes, first-try and relearned items, deep
 *  grades graded / in work / not graded, „Bei ‚sicher‘: r/n richtig“. Study exposures never count.
 *  [2026-12-30] First tries count over the items whose first answer is graded: one still in work, or never graded, is no miss („0/2“ after two deep answers).
 *  An integration item is no deep question (VIS15-1): its own graded / in-work counts, only when either is > 0. */
function summaryOf(rows: readonly { itemId: string; status: string; verdict: string | null; confidence: string | null; answerMs: number | null; revealedAt: Date | null; submittedAt: Date; stepId: string | null }[],
  families: ReadonlyMap<string, string>, next: RundeSummaryView["next"]): RundeSummaryView {
  const real = rows.filter((a) => !a.revealedAt).sort((x, y) => x.submittedAt.getTime() - y.submittedAt.getTime());
  const byItem = new Map<string, typeof real>();
  for (const a of real) if (a.status !== "void") byItem.set(a.itemId, [...(byItem.get(a.itemId) ?? []), a]);
  const right = (a: { verdict: string | null }) => a.verdict === "correct" || a.verdict === "pass";
  const lists = [...byItem.values()].filter((l) => l[0].status === "graded");
  const familyOf = (a: { itemId: string }) => families.get(a.itemId) ?? "";
  const deep = real.filter((a) => DEEPISH.has(familyOf(a)) && familyOf(a) !== "integration" && (familyOf(a) !== "chain" || a.stepId !== null));
  const linked = real.filter((a) => familyOf(a) === "integration");
  const sure = real.filter((a) => a.confidence === "sure" && a.status === "graded");
  const itemsIn = (xs: typeof real, status: string) => new Set(xs.filter((a) => a.status === status).map((a) => a.itemId)).size;
  const [integrationGraded, integrationPending] = [itemsIn(linked, "graded"), itemsIn(linked, "pending")];
  return {
    minutes: Math.round(real.reduce((s, a) => s + (a.answerMs ?? 0), 0) / 60_000), total: lists.length, firstTry: lists.filter((l) => right(l[0])).length,
    relearned: lists.filter((l) => !right(l[0]) && l.some(right)).length,
    deepGraded: itemsIn(deep, "graded"), deepPending: itemsIn(deep, "pending"),
    ...(integrationGraded > 0 || integrationPending > 0 ? { integrationGraded, integrationPending } : {}),
    ungraded: new Set(real.filter((a) => a.status === "ungraded").map((a) => a.itemId)).size, sure: { n: sure.length, right: sure.filter(right).length }, next,
  };
}

/**
 * The RundeView (book §6.4): every frozen item (`entryViews`), the queue as he sees it, his answers
 * but the study exposures, how many are still being graded, `gradingDelayed` (K-U4: a grade of
 * this Runde, ready to run, waits while background work holds his Abo lane — no grade runs anywhere,
 * so no lane is free for it) and — once it is done or its queue is empty — the summary (`next`: the day
 * plan's next Runde, when the caller has it). A mock's countdown and result belong to its store (P12);
 * an open mock sitting stays sealed (SEC12-01): its queue as frozen, nothing pending, no summary — which
 * answers wait for a grade would tell him which ones code already graded.
 */
export async function rundeView(userId: string, runde: ConceptRunde, now: Date = new Date(), opts: { next?: RundeSummaryView["next"] } = {}): Promise<RundeView> {
  const rows = await prisma.conceptAttempt.findMany({
    where: { userId, rundeId: runde.id }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    select: { id: true, itemId: true, status: true, verdict: true, confidence: true, answerMs: true, revealedAt: true, submittedAt: true, stepId: true },
  });
  const busy = ["running", "reducing"];
  const [items, attempts, waiting, background, grading] = await Promise.all([
    entryViews(userId, runde, null, now),
    readAttemptViews(userId, rows.filter((a) => !a.revealedAt).map((a) => a.id), now),
    // a grade waiting on its own notBefore (the 30 s hold, a backoff) waits for no lane ([owner, 2026-10-23])
    prisma.conceptTask.count({ where: { userId, priorityClass: 0, status: { in: ["queued", "parked"] }, ...readyWhere(now), run: { kind: "grade", periodKey: `runde:${runde.id}` } } }),
    prisma.conceptTask.count({ where: { userId, priorityClass: { gte: 1 }, status: { in: busy }, laneId: { startsWith: "abo:" } } }),
    prisma.conceptTask.count({ where: { userId, priorityClass: 0, status: { in: busy } } }),
  ]);
  const sealed = runde.mode === "mock" && runde.status === "open";
  const queue = sealed ? queueOf(runde) : displayQueue(queueOf(runde), rows);
  const pending = sealed ? 0 : rows.filter((a) => a.status === "pending").length;
  const families = new Map(items.map((i) => [i.id, i.family as string]));
  return {
    id: runde.id, key: runde.key, mode: runde.mode === "mock" ? "mock" : "study", moduleCode: items[0]?.moduleCode || moduleCodeOf(runde.subjectMain), moduleName: runde.subjectMain,
    serverNow: now.toISOString(), startedAt: runde.startedAt.toISOString(), endsAt: runde.endsAt ? runde.endsAt.toISOString() : null, predicted: runde.predicted,
    items, queue, attempts, pending, gradingDelayed: pending > 0 && waiting > 0 && background > 0 && grading === 0,
    summary: !sealed && (runde.status !== "open" || !queue.length) ? summaryOf(rows, families, opts.next ?? null) : null, mockResult: null,
  };
}
