/**
 * The runs of the Konzept-Lernen team engine (docs/concepts-team.md): creating a run with its
 * start tasks, the periodic night and week runs, settling a run once its tasks have ended (its
 * job), stop and resume (O4), the lectures still being built, the lecture
 * delete's cancel, and housekeeping.
 *
 * A run groups tasks under one call cap (`TEAM_RUN_CAPS`); upload, import and sheet runs share
 * their id with their BackgroundJob. Periodic runs are unique per `(userId, kind, periodKey)`, so
 * the team tick, a deck read and a deferring reducer can all ensure the same night: the
 * first creates it, the rest find it, and its start tasks re-enqueue as "already there". Library
 * code only enqueues; the caller (a route) kicks the drain. No `$transaction` (root rule 5).
 */
import type { ConceptRun } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { ROLE_STATIC, teamRunCap, type RunKind, type RunStatus, type TeamRole } from "@/lib/concepts/concept-team-contract";
import type { NewTask, RunRecord } from "@/lib/concepts/concept-team-types";
import { RUN_CLASS, nightStart, sprintStart, weekStart } from "@/lib/concepts/concept-team-dag";
import { nextNight, nightPeriodKey, periodicRunsDue, sprintPeriodKey, weekPeriodKey } from "@/lib/concepts/concept-team-periods";
import { RESUME_CAP_FACTOR, RUN_KEEP_DAYS, TASK_OUTPUT_KEEP_DAYS, TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import { attemptIdsOf, cancelWaitingTasks, enqueueTasks, parseJson, refreshReadiness } from "@/lib/concepts/concept-team-queue";
import { armUploadImages } from "@/lib/concepts/concept-image-store";

const DAY_MS = 24 * 3_600_000;
const WAITING = ["queued", "parked"];
const OPEN_TASK = ["queued", "parked", "running", "reducing"];
const TERMINAL_RUN: RunStatus[] = ["done", "degraded", "failed", "cancelled"];

/* ── create ── */

type RunRow = {
  id: string; userId: string; kind: string; status: string; jobId: string | null; periodKey: string | null; language: string;
  subjectMain: string | null; priorityClass: number; callCap: number; callCount: number; input: string;
};
function toRunRecord(row: RunRow): RunRecord {
  return {
    id: row.id, userId: row.userId, kind: row.kind as RunKind, status: row.status as RunStatus, jobId: row.jobId, periodKey: row.periodKey,
    language: row.language === "english" ? "english" : "german", subjectMain: row.subjectMain, priorityClass: row.priorityClass,
    callCap: row.callCap, callCount: row.callCount, input: parseJson<Record<string, unknown>>(row.input, {}),
  };
}

export async function readRun(runId: string): Promise<RunRecord | null> {
  const row = await prisma.conceptRun.findUnique({ where: { id: runId } });
  return row ? toRunRecord(row) : null;
}

export interface CreateRunInput {
  userId: string; kind: RunKind;
  /** Upload, import and sheet runs: the BackgroundJob id, which is also the run id. */
  jobId?: string | null;
  /** Periodic and per-object runs: night:<day>, week:<yyyy-Www>, import:<lectureId>, runde:<id>, mock:<id>, regrade:<attemptId>. */
  periodKey?: string | null;
  label?: string; subjectMain?: string | null; language?: "german" | "english";
  /** Default `RUN_CLASS[kind]`. */ priorityClass?: number;
  /** Default `teamRunCap(kind, runCapPages(textPages, capPages))`; `textPages` is kept in the run's
   *  summary (its output budget, `concept-team-tokens.ts › tokenBudgetOf`). */ callCap?: number; textPages?: number;
  /** [P9h5, X15 c] An upload's content pages (`concept-pages.ts › contentPagesOf`, summed by
   *  `src/lib/quiz/concept-team-intake.ts › teamUploadIntake`): read only by the default call cap
   *  (`› runCapPages`), never written to the summary. */ capPages?: number;
  /** Calls a run's start tasks add on top of the default cap (an upload's goal reader: 1,
   *  `concept-goals.ts › planGoalsTask`), so they never take one from the knowledge. */ extraCalls?: number;
  input?: Record<string, unknown>;
}

/**
 * [P9h5, X15 c] The page count a new run's default call cap is sized by (`teamRunCap`): the larger of
 * its text pages and its cap pages (an upload's content pages, picture-body pages among them), either
 * alone when the other is no finite number, neither → undefined (`teamRunCap` counts 1 page, as
 * before). Prod's upload cap counted text pages only (SYS-13 ≡ speed-SP11-3): in prod's shape
 * (knowledge, items and linkers in one run) run 11 (Psychosomatik, 31 text of 49 content pages) made
 * 33 + 17 + 3 = 53 calls under its cap of 80 — at 30 text pages the cap is 40 and the run stops before
 * items and links; run 10 (Statistik I, 28 text pages) made 33 of its 40, run 9 (Hämatologie, 65 text
 * pages) 46 knowledge and 17 item calls of 120. The larger keeps the text-page cap as a floor:
 * `contentPagesOf` leaves out exact repeats and body-sparse pages, so 31 text pages with two repeated
 * agenda slides keep 80, never 40.
 */
export function runCapPages(textPages?: number, capPages?: number): number | undefined {
  const counts = [textPages, capPages].filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  return counts.length ? Math.max(...counts) : undefined;
}

/**
 * Create a run and enqueue its start tasks (the DAG template of its kind). Idempotent: a run
 * whose id (= job id) or period key already exists is returned as is (`created: false`) and the
 * start tasks are enqueued again, which only adds what is missing.
 */
export async function createRun(spec: CreateRunInput, tasks: readonly NewTask[] = [], now: Date = new Date()): Promise<{ run: RunRecord; created: boolean }> {
  let row: RunRow | null = null;
  let created = false;
  try {
    row = await prisma.conceptRun.create({
      data: {
        ...(spec.jobId ? { id: spec.jobId } : {}), userId: spec.userId, kind: spec.kind, jobId: spec.jobId ?? null, periodKey: spec.periodKey ?? null,
        label: spec.label ?? "", subjectMain: spec.subjectMain ?? null, language: spec.language ?? "german",
        priorityClass: spec.priorityClass ?? RUN_CLASS[spec.kind], callCap: spec.callCap ?? teamRunCap(spec.kind, runCapPages(spec.textPages, spec.capPages)) + Math.max(0, spec.extraCalls ?? 0),
        input: JSON.stringify(spec.input ?? {}),
        // The text pages size the output budget (`concept-team-tokens.ts › runTextPages`); [P9h5, X15 c] the call cap
        // counts the larger of them and the cap pages (`runCapPages`), which the summary does not keep.
        ...(typeof spec.textPages === "number" && Number.isFinite(spec.textPages) ? { summary: JSON.stringify({ textPages: spec.textPages }) } : {}),
      },
    });
    created = true;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    row = spec.jobId
      ? await prisma.conceptRun.findUnique({ where: { id: spec.jobId } })
      : await prisma.conceptRun.findFirst({ where: { userId: spec.userId, kind: spec.kind, periodKey: spec.periodKey ?? null } });
    if (!row || row.userId !== spec.userId) throw err;
  }
  if (tasks.length) await enqueueTasks(row, tasks, now);
  return { run: toRunRecord(row), created };
}

/** The run of a period (night, week, a Runde's grading, an import, a mock), created with its
 *  start tasks when missing. */
export async function ensureRun(spec: CreateRunInput & { periodKey: string }, tasks: readonly NewTask[] = [], now: Date = new Date()): Promise<{ run: RunRecord; created: boolean }> {
  const row = await prisma.conceptRun.findFirst({ where: { userId: spec.userId, kind: spec.kind, periodKey: spec.periodKey } });
  if (!row) return createRun(spec, tasks, now);
  if (tasks.length) await enqueueTasks(row, tasks, now);
  return { run: toRunRecord(row), created: false };
}

async function languageOf(userId: string): Promise<"german" | "english"> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  return cfg?.language === "english" ? "english" : "german";
}

/** The run of a night, with its `plan_night` start (02:00 of that night). */
export async function ensureNightRun(userId: string, studyDay: string, startsAt: Date, now: Date = new Date()): Promise<RunRecord> {
  const language = await languageOf(userId);
  return (await ensureRun({ userId, kind: "night", periodKey: nightPeriodKey(studyDay), language, input: { studyDay } }, nightStart(studyDay, startsAt), now)).run;
}

/**
 * [owner, 2026-12-30] „finish a session, let the orchestrators do stuff and then start again when they are finished“: the refill
 * of a running „Klausur-Sprint“ (docs/concepts-sprint.md › "Between two sittings"), its `plan_sprint` start ready at once. `by`
 * = what asked for it (`runde:<id>`, `on:<module key>`): asked twice, it is one run. Enqueue only; the step itself decides
 * what is missing, and that nothing is when the sprint does not run (any more).
 */
export async function ensureSprintRun(userId: string, sprint: { key: string; studyDay: string; by: string }, now: Date = new Date()): Promise<RunRecord> {
  const { key, studyDay, by } = sprint, language = await languageOf(userId);
  return (await ensureRun({ userId, kind: "sprint", periodKey: sprintPeriodKey(studyDay, by), language, subjectMain: key.slice(key.indexOf("|") + 1), input: { key, studyDay } }, sprintStart({ key, studyDay }), now)).run;
}

/** For a reducer that defers work „to the night“: the next night's run, and the `notBefore`
 *  its tasks take. */
export async function ensureNextNightRun(userId: string, now: Date = new Date()): Promise<{ run: RunRecord; notBefore: Date }> {
  const night = nextNight(now.getTime());
  const notBefore = new Date(night.startMs);
  return { run: await ensureNightRun(userId, night.studyDay, notBefore, now), notBefore };
}

/**
 * Enqueue only: the night run in the Berlin hours [02:00, 04:00), or on his first deck read of a
 * study day that lacks one (the deck route notes his activity first); the week run from Saturday
 * 02:00 — [owner, 2026-10-20] only while `CONCEPT_POLICY.connections.on`. Called by the drain tick for every team account and
 * by the deck read.
 */
export async function ensurePeriodicRuns(userId: string, now: Date | number = new Date()): Promise<{ nights: string[]; week: string | null }> {
  const at = typeof now === "number" ? new Date(now) : now;
  const drainer = await prisma.conceptDrainer.findUnique({ where: { userId }, select: { lastActiveAt: true } });
  const due = periodicRunsDue(at.getTime(), drainer?.lastActiveAt?.getTime() ?? null);
  for (const n of due.nights) await ensureNightRun(userId, n.studyDay, new Date(n.startMs), at);
  const week = due.week;
  if (week) {
    await ensureRun({ userId, kind: "week", periodKey: weekPeriodKey(week), language: await languageOf(userId), input: { week } }, weekStart(week), at);
  }
  return { nights: due.nights.map((n) => nightPeriodKey(n.studyDay)), week: week ? weekPeriodKey(week) : null };
}

/* ── settle ── */

const JOB_STATUS: Record<RunStatus, string> = {
  done: "done", degraded: "done", failed: "error", cancelled: "cancelled", queued: "processing", running: "processing", parked: "processing",
};

/**
 * Bring the run row in line with its tasks, after every task ending. While tasks are open the run
 * is `running` (`parked` when every open task is parked; `queued` before anything started). Once
 * all have ended it closes: `failed` when a `fail_run` role (the reader) failed before any fact
 * was verified and no other task of its role read or still reads — which also cancels what is
 * still waiting — `cancelled` after a run-level stop,
 * `degraded` when a task failed, was skipped or was cancelled on its own, else `done`. Closing
 * completes its BackgroundJob; when that job was still open, an upload closed done or degraded arms
 * its Merkbilder (`concept-image-store.ts › armUploadImages` never throws).
 */
export async function settleRun(runId: string, now: Date = new Date()): Promise<RunStatus | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId } });
  if (!run) return null;
  const byStatus = new Map<string, number>();
  for (const g of await prisma.conceptTask.groupBy({ by: ["status"], where: { runId }, _count: { _all: true } })) byStatus.set(g.status, g._count._all);
  const n = (...s: string[]) => s.reduce((sum, k) => sum + (byStatus.get(k) ?? 0), 0);
  let status = run.status as RunStatus;
  let error = run.error;

  if (n("failed") && status !== "failed") {
    const failed = await prisma.conceptTask.findMany({ where: { runId, status: "failed" }, select: { role: true, error: true } });
    const fatal = failed.find((t) => ROLE_STATIC[t.role as TeamRole]?.onFail === "fail_run");
    // A failed reader part fails the run only while no part of its role read or still reads: the
    // join builds K1 from the parts that did (book §5.2.5 „Reader“) — and fails it itself when none has units.
    const alive = fatal ? await prisma.conceptTask.count({ where: { runId, role: fatal.role, status: { in: ["done", ...OPEN_TASK] } } }) : 0;
    if (fatal && !alive && (await prisma.conceptFact.count({ where: { runId, status: "verified" } })) === 0) {
      const res = await prisma.conceptRun.updateMany({ where: { id: runId, status: { in: ["queued", "running", "parked", "cancelled"] } }, data: { status: "failed", error: fatal.error ?? TEAM_TASK_ERRORS.runFailed } });
      if (res.count) {
        status = "failed";
        error = fatal.error ?? TEAM_TASK_ERRORS.runFailed;
        const stopped = await cancelWaiting({ runId }, now);
        byStatus.set("cancelled", n("cancelled") + stopped.cancelled);
        for (const s of WAITING) byStatus.delete(s);
      }
    }
  }

  const active = n("running", "reducing");
  const open = n(...OPEN_TASK);
  if (open > 0) {
    if (status === "cancelled" || status === "failed") return status;
    const next: RunStatus = active === 0 && n("parked") === open ? "parked" : active > 0 || run.startedAt || n("done", "failed", "cancelled", "skipped") ? "running" : "queued";
    if (next !== status) {
      await prisma.conceptRun.updateMany({ where: { id: runId, status: run.status }, data: { status: next, ...(next === "running" && !run.startedAt ? { startedAt: now } : {}) } });
    }
    return next;
  }

  // Only a run-level stop closes a run `cancelled` (later tasks then land cancelled too); tasks
  // cancelled one by one (a grading stop, a deleted lecture's tasks) leave it `degraded`, so the
  // next answer of that Runde or the next deferral to that night still runs.
  const final: RunStatus = status === "failed" ? "failed"
    : status === "cancelled" ? "cancelled"
      : n("failed", "skipped", "cancelled") ? "degraded" : "done";
  const summary = { ...parseJson<Record<string, unknown>>(run.summary, {}), tasks: Object.fromEntries(byStatus) };
  const closed = await prisma.conceptRun.updateMany({
    where: { id: runId, completedAt: null, status: { in: ["queued", "running", "parked", "cancelled", "failed"] } },
    data: { status: final, completedAt: now, error, summary: JSON.stringify(summary), ...(run.startedAt ? {} : { startedAt: now }) },
  });
  if (!closed.count) return ((await prisma.conceptRun.findUnique({ where: { id: runId }, select: { status: true } }))?.status as RunStatus) ?? null;
  await closeRunJob(run, final, error, now);
  return final;
}

/** The run row's fields its closing needs. */
type ClosedRun = Pick<ConceptRun, "id" | "userId" | "kind" | "jobId">;

/** The closed run's job ends with it, once (its CAS): only the call that ends it arms the videos. A run
 *  closed by a writer killed before this heals here (`concept-team-stranded.ts › healStranded`). */
export async function closeRunJob(run: ClosedRun, final: RunStatus, error: string | null, now: Date): Promise<boolean> {
  if (!run.jobId) return false;
  const job = await prisma.backgroundJob.updateMany({
    where: { id: run.jobId, status: { in: ["pending", "processing"] } },
    data: { status: JOB_STATUS[final], completedAt: now, ...(final === "failed" ? { error: error ?? TEAM_TASK_ERRORS.runFailed } : {}) },
  });
  if (!job.count) return false;
  await armUploadImages(run, final);
  return true;
}

/* ── stop and resume (O4) ── */

export interface StopResult { cancelled: number; ungraded: number; runIds: string[] }

/** Cancel the waiting tasks `where` names (their answers `ungraded`, graders' credits back:
 *  concept-team-queue.ts › cancelWaitingTasks); the caller settles the runs. */
async function cancelWaiting(where: Record<string, unknown>, now: Date): Promise<StopResult> {
  const rows = await prisma.conceptTask.findMany({ where: { ...where, status: { in: WAITING } }, select: { id: true, runId: true } });
  if (!rows.length) return { cancelled: 0, ungraded: 0, runIds: [] };
  const res = await cancelWaitingTasks(rows.map((r) => r.id), now);
  return { ...res, runIds: [...new Set(rows.map((r) => r.runId))] };
}

/**
 * Stop a run: its waiting (queued/parked) tasks become `cancelled`; running ones finish and keep
 * their results. The run is marked `cancelled` first, so a finishing reducer's follow-ups land
 * cancelled too; it closes once the last running task has ended. A cancelled grade task leaves
 * its answer `ungraded` (never counts; one tap regrades it) and refunds what its calls cost.
 */
export async function cancelRunTasks(runId: string, now: Date = new Date()): Promise<StopResult> {
  await prisma.conceptRun.updateMany({ where: { id: runId, status: { notIn: TERMINAL_RUN } }, data: { status: "cancelled" } });
  const result = await cancelWaiting({ runId }, now);
  await settleRun(runId, now);
  return { ...result, runIds: [runId] };
}

/**
 * Stop part of his queue: `background` = every class ≥ 1 task, and the background runs themselves
 * (run class ≥ 1: uploads, imports, sheets, merges, nights, weeks, re-checks) are marked
 * `cancelled` first, so a running reducer's follow-ups land cancelled too — his grading runs
 * (class 0) stay open and only lose their waiting audits; `grading` = the waiting graders and
 * appeals, task by task, so his next answer is graded as usual. The touched runs settle;
 * „Fortsetzen“ (`resumeRun`) revives a run.
 */
export async function cancelUserTasks(userId: string, scope: "background" | "grading", now: Date = new Date()): Promise<StopResult> {
  let stopped: string[] = [];
  if (scope === "background") {
    const open = await prisma.conceptRun.findMany({ where: { userId, priorityClass: { gte: 1 }, status: { notIn: TERMINAL_RUN } }, select: { id: true } });
    stopped = open.map((r) => r.id);
    if (stopped.length) await prisma.conceptRun.updateMany({ where: { id: { in: stopped }, status: { notIn: TERMINAL_RUN } }, data: { status: "cancelled" } });
  }
  const result = await cancelWaiting(scope === "background"
    ? { userId, priorityClass: { gte: 1 } }
    : { userId, role: { in: ["grader_micro", "grader_deep", "grader_audit", "appeal"] } }, now);
  const runIds = [...new Set([...stopped, ...result.runIds])];
  for (const id of runIds) await settleRun(id, now);
  return { ...result, runIds };
}

/**
 * „Fortsetzen“ (O4): the run's cancelled, failed and skipped tasks go back to `queued` with fresh
 * attempts (their answers back to `pending`), the run and its job reopen (`cancelRequested`
 * cleared), and the call cap rises once by 50 %. Revived tasks with deps wait for the recount.
 * A revived unit build's `unbuilt` units turn `pending` (its reduces commit their cards, as the
 * night's `knowledgeRetries`). The caller kicks the drain.
 */
export async function resumeRun(runId: string, now: Date = new Date()): Promise<{ revived: number; capRaised: boolean } | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { callCap: true, summary: true, jobId: true } });
  if (!run) return null;
  const dead = await prisma.conceptTask.findMany({ where: { runId, status: { in: ["cancelled", "failed", "skipped"] } }, select: { id: true, role: true, input: true, deps: true } });
  if (!dead.length) return { revived: 0, capRaised: false };
  const fresh = {
    status: "queued", attempts: 0, notBefore: null, error: null, finishedAt: null, parkCount: 0, parkReason: null, reduceTries: 0,
    leaseUntil: null, drainerId: null, leadTaskId: null, parsed: null, reducedAt: null,
  };
  const units = dead.flatMap((d) => { const i = parseJson<{ mode?: string; unitIds?: string[] }>(d.input, {}); return d.role === "builder" && i.mode === "units" ? i.unitIds ?? [] : []; });
  if (units.length) await prisma.concept.updateMany({ where: { id: { in: units }, buildState: "unbuilt", mergedIntoId: null }, data: { buildState: "pending" } });
  const ids = (withDeps: boolean) => dead.filter((d) => (parseJson<string[]>(d.deps, []).length > 0) === withDeps).map((d) => d.id);
  const blocked = await prisma.conceptTask.updateMany({ where: { id: { in: ids(true) } }, data: { ...fresh, depsPending: 1 } });
  const free = await prisma.conceptTask.updateMany({ where: { id: { in: ids(false) } }, data: { ...fresh, depsPending: 0 } });
  const answers = attemptIdsOf(dead);
  if (answers.length) await prisma.conceptAttempt.updateMany({ where: { id: { in: answers }, status: "ungraded" }, data: { status: "pending" } });
  const summary = parseJson<Record<string, unknown>>(run.summary, {});
  const capRaised = summary.capRaised !== true;
  await prisma.conceptRun.update({
    where: { id: runId },
    data: {
      status: "running", completedAt: null, error: null,
      ...(capRaised ? { callCap: Math.ceil(run.callCap * RESUME_CAP_FACTOR), summary: JSON.stringify({ ...summary, capRaised: true }) } : {}),
    },
  });
  if (run.jobId) {
    await prisma.backgroundJob.updateMany({ where: { id: run.jobId }, data: { status: "processing", cancelRequested: false, completedAt: null, error: null } });
  }
  await refreshReadiness(runId, now);
  return { revived: blocked.count + free.count, capRaised };
}

/* ── lectures, housekeeping ── */

/** The runs that build a lecture: its `buildRunId`, its upload's run, its Nachbauen run. */
export async function runIdsForLecture(userId: string, lectureId: string): Promise<string[]> {
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { uploadId: true, buildRunId: true } });
  const ids = [lecture?.buildRunId, lecture?.uploadId].filter((x): x is string => !!x);
  const runs = await prisma.conceptRun.findMany({
    where: { userId, OR: [{ id: { in: ids } }, { kind: "import", periodKey: `import:${lectureId}` }] }, select: { id: true },
  });
  return runs.map((r) => r.id);
}

const BUILDING_STATES = ["building", "facts", "importing"];
const OPEN_RUN: RunStatus[] = ["queued", "running", "parked"];
/** Open runs, and stopped ones: a lecture whose newest build run he stopped stays under „Im Bau“ with
 *  „gestoppt“ and „Fortsetzen“ (book §4.7: the committed stages stay, the lecture shows what is missing). */
const LISTED_RUN: RunStatus[] = [...OPEN_RUN, "cancelled"];
const IMPORT_KEY = "import:";

/**
 * The lectures still being built — the desk's „Im Bau“ and GET /api/concepts/queue list exactly
 * these: his lane-"team" lectures whose buildState is building, facts or importing, or whose build
 * run (`runIdsForLecture`'s three: its `buildRunId`, its upload's run, its Nachbauen run) is still
 * queued, running or parked — the deep stage goes on after the link settled the lecture — or was
 * stopped and is the newest of the three (as `concept-team-view.ts › lectureBuildView` picks it: a
 * later Nachbauen that finished takes the lecture out); [P11] his lane-"ladder" lectures only
 * through such a run their `buildRunId` names (Nachbauen), never by buildState alone (a failed
 * import's stay out). Oldest first (createdAt, then id). Reads: his open and stopped runs, the
 * lectures they or a state name, and the runs of those that only a stopped run named.
 */
export async function buildingLectureIds(userId: string): Promise<string[]> {
  const listed = await prisma.conceptRun.findMany({ where: { userId, status: { in: LISTED_RUN } }, select: { id: true, kind: true, periodKey: true, status: true } });
  const runIds = listed.map((r) => r.id);
  const lectureOf = (r: { kind: string; periodKey: string | null }) => (r.kind === "import" && r.periodKey?.startsWith(IMPORT_KEY) ? r.periodKey.slice(IMPORT_KEY.length) : null);
  const imported = listed.flatMap((r) => { const id = lectureOf(r); return id ? [id] : []; });
  const lectures = await prisma.conceptLecture.findMany({
    where: {
      userId,
      OR: [
        {
          lane: "team",
          OR: [
            { buildState: { in: BUILDING_STATES } },
            ...(runIds.length ? [{ uploadId: { in: runIds } }, { buildRunId: { in: runIds } }] : []),
            ...(imported.length ? [{ id: { in: imported } }] : []),
          ],
        },
        ...(runIds.length ? [{ lane: "ladder", buildRunId: { in: runIds } }] : []),
      ],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, uploadId: true, buildRunId: true, buildState: true, lane: true },
  });
  const open = new Set(listed.filter((r) => OPEN_RUN.includes(r.status as RunStatus)).map((r) => r.id));
  const openImports = new Set(listed.filter((r) => open.has(r.id)).flatMap((r) => { const id = lectureOf(r); return id ? [id] : []; }));
  const live = (l: (typeof lectures)[number]) => (l.lane === "team"
    && (BUILDING_STATES.includes(l.buildState) || open.has(l.uploadId) || openImports.has(l.id))) || (!!l.buildRunId && open.has(l.buildRunId));
  const onlyStopped = lectures.filter((l) => !live(l));
  if (!onlyStopped.length) return lectures.map((l) => l.id);
  // A stopped run keeps its lecture only while it is that lecture's newest build run.
  const runs = await prisma.conceptRun.findMany({
    where: {
      userId,
      OR: [
        { id: { in: onlyStopped.flatMap((l) => [l.uploadId, ...(l.buildRunId ? [l.buildRunId] : [])]) } },
        { kind: "import", periodKey: { in: onlyStopped.map((l) => `${IMPORT_KEY}${l.id}`) } },
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, kind: true, periodKey: true, status: true },
  });
  const newest = (l: (typeof lectures)[number]) => runs.find((r) => r.id === l.uploadId || r.id === l.buildRunId || lectureOf(r) === l.id);
  const stopped = new Set(onlyStopped.filter((l) => newest(l)?.status === "cancelled").map((l) => l.id));
  return lectures.filter((l) => live(l) || stopped.has(l.id)).map((l) => l.id);
}

/**
 * The lecture delete (call it before the row goes): stop the runs that build it (`runIdsForLecture`)
 * but one another remaining lecture still names (`uploadId` or `buildRunId`: an upload's or a
 * Nachbauen's other topics), and cancel every waiting task elsewhere whose input names the lecture
 * (a link, an author chunk) — never a kept run's intake, barrier or reader (an import's name its anchor).
 */
export async function cancelRunsForLecture(userId: string, lectureId: string, now: Date = new Date()): Promise<StopResult> {
  const runIds = await runIdsForLecture(userId, lectureId);
  const others = runIds.length ? await prisma.conceptLecture.findMany({
    where: { userId, id: { not: lectureId }, OR: [{ uploadId: { in: runIds } }, { buildRunId: { in: runIds } }] }, select: { uploadId: true, buildRunId: true },
  }) : [];
  const kept = runIds.filter((id) => others.some((l) => l.uploadId === id || l.buildRunId === id));
  const total: StopResult = { cancelled: 0, ungraded: 0, runIds: [] };
  for (const runId of runIds) {
    if (kept.includes(runId)) continue;
    const r = await cancelRunTasks(runId, now);
    total.cancelled += r.cancelled; total.ungraded += r.ungraded; total.runIds.push(runId);
  }
  const named = await cancelWaiting({
    userId, input: { contains: lectureId }, ...(kept.length ? { NOT: { runId: { in: kept }, role: { in: ["intake", "barrier", "reader"] } } } : {}),
  }, now);
  for (const id of named.runIds) await settleRun(id, now);
  return { cancelled: total.cancelled + named.cancelled, ungraded: total.ungraded + named.ungraded, runIds: [...new Set([...total.runIds, ...named.runIds])] };
}

/** Slice start: runs closed more than 180 days ago go (their tasks cascade); raw replies and
 *  parses of tasks finished more than 30 days ago are cleared. Two statements, no loop. */
export async function housekeepRuns(userId: string, now: Date = new Date()): Promise<{ runsDeleted: number; outputsCleared: number }> {
  const runs = await prisma.conceptRun.deleteMany({
    where: { userId, status: { in: TERMINAL_RUN }, completedAt: { lt: new Date(now.getTime() - RUN_KEEP_DAYS * DAY_MS) } },
  });
  const outputs = await prisma.conceptTask.updateMany({
    where: { userId, finishedAt: { lt: new Date(now.getTime() - TASK_OUTPUT_KEEP_DAYS * DAY_MS) }, OR: [{ output: { not: null } }, { parsed: { not: null } }] },
    data: { output: null, parsed: null },
  });
  return { runsDeleted: runs.count, outputsCleared: outputs.count };
}
