/**
 * The build queue of the Konzept-Lernen team engine (book §4.7 „Stop“, §5.5, §6.1;
 * docs/concepts-team.md): what GET /api/concepts/queue shows — his lectures still being built
 * (the desk's „Im Bau“ and the library's badges) with what he studies of each upload once it is
 * stored, his answers waiting for a grade, his background queue — and what its POST does: stop a
 * lecture's build, a run or part of his queue, resume a stopped run („Fortsetzen“), retry a failed
 * one („Nochmal bauen“).
 *
 * Stop and resume go through `src/lib/concepts/concept-team-runs.ts` (`cancelRunTasks`,
 * `cancelUserTasks`, `resumeRun`; P2-SPEC-06). Those take no userId, so every target is checked to
 * be his first. An upload stopped before any fact of it was verified leaves nothing behind
 * (`src/lib/concepts/concept-upload-store.ts › cancelUploadKnowledge`), as the tray's stop does.
 * Library code only enqueues: the route kicks the drain after a resume or retry (D41). No
 * `$transaction` (root rule 5).
 */
import { prisma } from "@/lib/db";
import { rearmImportRead } from "@/lib/concepts/concept-backfill";
import { ungradedAnswers } from "@/lib/concepts/concept-runde-queue";
import type { RunKind, RunStatus } from "@/lib/concepts/concept-team-contract";
import { buildingLectureIds, cancelRunTasks, cancelUserTasks, resumeRun, runIdsForLecture } from "@/lib/concepts/concept-team-runs";
import { studiedViews } from "@/lib/concepts/concept-team-studied";
import { lectureBuildView, waitingOf } from "@/lib/concepts/concept-team-view";
import { cancelUploadKnowledge } from "@/lib/concepts/concept-upload-store";
import type { LectureBuildView, QueueControlRequest, QueueStatusView } from "@/lib/concepts/library-views";

// SECTIONS (grep "^// §"): §1 the queue view · §2 the request · §3 stop, resume, retry

type Action = QueueControlRequest["action"];
type Scope = NonNullable<QueueControlRequest["scope"]>;

/** The run states each action acts on: a stop on an open run, „Fortsetzen“ on a stopped one,
 *  „Nochmal bauen“ on one that failed or ended with failed steps. */
const ACTS_ON: Record<Action, RunStatus[]> = {
  stop: ["queued", "running", "parked"],
  resume: ["cancelled"],
  retry: ["failed", "degraded"],
};
const ACTIONS: readonly Action[] = ["stop", "resume", "retry"];
const SCOPES: readonly Scope[] = ["background", "grading"];
const OPEN_TASK = ["queued", "parked", "running", "reducing"];
/** A chain step waits pending, without a grade task, for its chain's last step: no grade is in work
 *  for it yet, so it is not counted (as `src/lib/concepts/concept-plan-queries.ts › dayView` counts). */
const WAITING_STEP = { status: "pending", stepId: { not: null }, gradeTaskId: null };
/** Run and lecture ids are cuids; anything longer is no id of his. */
const MAX_ID_CHARS = 200;

// §1 the queue view

/** His UI language: build lines speak it, whatever language the material has. */
async function languageOf(userId: string): Promise<"german" | "english"> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  return cfg?.language === "english" ? "english" : "german";
}

/**
 * GET /api/concepts/queue. `lectures`: his lectures still being built
 * (`src/lib/concepts/concept-team-runs.ts › buildingLectureIds`, oldest first — the desk's „Im
 * Bau“), or with `lectureId` that one lecture of his whatever its state (a foreign, unknown or never
 * team-built lecture: none), each as its build run shows it
 * (`src/lib/concepts/concept-team-view.ts › lectureBuildView`) in his UI language; a lecture whose
 * upload stored its studied coverage carries it, the same on every topic lecture of that upload
 * (`src/lib/concepts/concept-team-studied.ts › studiedViews`, one read for every run listed).
 * `pendingGrades` / `ungraded`: his practice answers waiting for a grade and those left ungraded
 * (one per item and Runde, `src/lib/concepts/concept-runde-queue.ts › ungradedAnswers`), as the day
 * view counts them. `background`: his tasks of class ≥ 1 — how many wait, how many are parked, and
 * what the queue waits for while none of them runs or is ready. Reads only.
 */
export async function fetchQueueStatus(userId: string, lectureId?: string | null, now: Date = new Date()): Promise<QueueStatusView> {
  const [language, ids, pending, ungraded, background] = await Promise.all([
    languageOf(userId),
    lectureId ? Promise.resolve([lectureId]) : buildingLectureIds(userId),
    prisma.conceptAttempt.count({ where: { userId, mode: "practice", status: "pending", NOT: WAITING_STEP } }),
    ungradedAnswers(userId, 0),
    prisma.conceptTask.findMany({ where: { userId, priorityClass: { gte: 1 }, status: { in: OPEN_TASK } }, select: { status: true, depsPending: true, notBefore: true, parkReason: true } }),
  ]);
  const views = (await Promise.all(ids.map((id) => lectureBuildView(id, { userId, now, language })))).filter((v): v is LectureBuildView => !!v);
  const runIds = [...new Set(views.flatMap((v) => (v.runId ? [v.runId] : [])))];
  const runs = runIds.length ? await prisma.conceptRun.findMany({ where: { userId, id: { in: runIds } }, select: { id: true, jobId: true, kind: true } }) : [];
  const studied = await studiedViews(runs);
  const wait = waitingOf(background, now);
  return {
    lectures: views.map((v) => {
      const s = v.runId ? studied.get(v.runId) : undefined;
      return s ? { ...v, studied: s } : v;
    }),
    pendingGrades: pending,
    ungraded: ungraded.count,
    background: {
      queued: background.filter((t) => t.status === "queued").length,
      parked: background.filter((t) => t.status === "parked").length,
      waiting: wait ? { reason: wait.reason, until: wait.until?.toISOString() ?? null } : null,
    },
  };
}

// §2 the request

/** What POST /api/concepts/queue answers a body of another shape with (400). */
export const QUEUE_CONTROL_SHAPE = 'Expected {action:"stop"|"resume"|"retry"} with exactly one of runId, lectureId or scope ("background"|"grading", stop only)';

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= MAX_ID_CHARS;
/** A target sent as null is absent. */
const present = (v: unknown): boolean => v !== undefined && v !== null;

/**
 * POST /api/concepts/queue's body as `controlQueue` reads it; null when it is no object, its action
 * is none of the three, a target is set but no id, or its scope is none of the two. A target sent
 * as null counts as absent. Which targets go together is `controlQueue`'s rule (400).
 */
export function queueControlRequestOf(b: unknown): QueueControlRequest | null {
  if (typeof b !== "object" || b === null || Array.isArray(b)) return null;
  const o = b as Record<string, unknown>;
  const action = ACTIONS.find((a) => a === o.action);
  const scope = SCOPES.find((s) => s === o.scope);
  if (!action || (present(o.runId) && !isId(o.runId)) || (present(o.lectureId) && !isId(o.lectureId)) || (present(o.scope) && !scope)) return null;
  return {
    action,
    ...(isId(o.runId) ? { runId: o.runId } : {}),
    ...(isId(o.lectureId) ? { lectureId: o.lectureId } : {}),
    ...(scope ? { scope } : {}),
  };
}

// §3 stop, resume, retry

export type QueueControlResult =
  | { ok: true; view: QueueStatusView; kick: boolean; removed: string[] }
  | { ok: false; status: 400 | 404 | 409; error: string };

/**
 * Book §4.7: an upload stopped before any fact of it was verified leaves nothing behind — its
 * lectures, sources and archived files go
 * (`src/lib/concepts/concept-upload-store.ts › cancelUploadKnowledge`), as the tray's stop does
 * (`src/lib/quiz/concept-team-upload.ts › watchUpload`); after a verified fact the committed stages
 * stay and the lecture shows what is missing („gestoppt“, „Fortsetzen“). Answers the lectures it
 * removed (the desk says „Gestoppt — nichts gespeichert.“ for those only). A failed cleanup is
 * logged: the stop itself stands.
 */
async function cleanUpStoppedUploads(userId: string, runIds: readonly string[], now: Date): Promise<string[]> {
  if (!runIds.length) return [];
  const uploads = await prisma.conceptRun.findMany({ where: { userId, id: { in: [...runIds] }, kind: "upload" }, select: { id: true } });
  const removed: string[] = [];
  for (const { id } of uploads) {
    if ((await prisma.conceptFact.count({ where: { userId, runId: id, status: "verified" } })) > 0) continue;
    const lectures = await prisma.conceptLecture.findMany({ where: { userId, uploadId: id, lane: "team" }, select: { id: true } });
    const gone = await cancelUploadKnowledge(userId, id, now).catch((err) => { console.error("[concept-queue] stop cleanup failed:", err); return null; });
    if (gone?.removed) removed.push(...lectures.map((l) => l.id));
  }
  return removed;
}

/** Build runs revive only while a lecture they build is still there (book §4.7): an upload or a
 *  sheet's run while a lecture names it, a Nachbauen run while its anchor (`import:<lectureId>`) or
 *  a topic lecture it builds (`buildRunId`, P11) exists — a stop's cleanup or a delete took the
 *  material, so a resume would only fail on it. */
async function buildsLiveLecture(userId: string, run: { id: string; kind: string; periodKey: string | null }): Promise<boolean> {
  const kind = run.kind as RunKind;
  if (kind === "import") {
    const lectureId = run.periodKey?.startsWith("import:") ? run.periodKey.slice("import:".length) : null;
    return (await prisma.conceptLecture.count({ where: { userId, OR: [...(lectureId ? [{ id: lectureId }] : []), { buildRunId: run.id }] } })) > 0;
  }
  if (kind !== "upload" && kind !== "sheet") return true;
  return (await prisma.conceptLecture.count({ where: { userId, OR: [{ uploadId: run.id }, { buildRunId: run.id }] } })) > 0;
}

/**
 * POST /api/concepts/queue (O4). Exactly one target — `runId`, `lectureId` or, with "stop" only,
 * `scope` — else 400. A run or lecture must be his (a lecture: one of lane "team", or a ladder
 * lecture a Nachbauen builds — its `buildRunId`, P11), else 404. A lecture's runs are the ones that
 * build it (`src/lib/concepts/concept-team-runs.ts › runIdsForLecture`: its build run, its upload's
 * run, its Nachbauen run); the action takes those of them in a state it acts on (`ACTS_ON`), none →
 * 409 `{error:"state"}`.
 * - stop: their waiting tasks are cancelled, running ones finish and keep their results
 *   (`› cancelRunTasks`); `scope` stops every background task or every waiting grade
 *   (`› cancelUserTasks`); then each stopped upload without a verified fact is cleaned up.
 * - resume, retry: `› resumeRun` revives their cancelled, failed and skipped tasks — a Nachbauen whose
 *   join committed nothing reads again first (`concept-backfill.ts › rearmImportRead`) —; `kick` asks the
 *   route to start the drain. A `runId` whose lectures are gone (an upload the stop's cleanup
 *   removed, a deleted lecture's Nachbauen) answers 404 `{error:"lecture"}` (`buildsLiveLecture`).
 * Answers the full queue view (`fetchQueueStatus` without a lecture) — a lecture the stop removed is
 * gone from it — and `removed`, those lectures.
 */
export async function controlQueue(userId: string, req: QueueControlRequest, now: Date = new Date()): Promise<QueueControlResult> {
  const { action, runId, lectureId, scope } = req;
  const shapeOk = ACTIONS.includes(action) && [runId, lectureId, scope].filter(present).length === 1
    && (!present(runId) || isId(runId)) && (!present(lectureId) || isId(lectureId))
    && (!present(scope) || (action === "stop" && SCOPES.includes(scope as Scope)));
  if (!shapeOk) return { ok: false, status: 400, error: QUEUE_CONTROL_SHAPE };
  if (scope) {
    const stopped = await cancelUserTasks(userId, scope, now);
    const removed = await cleanUpStoppedUploads(userId, stopped.runIds, now);
    return { ok: true, view: await fetchQueueStatus(userId, null, now), kick: false, removed };
  }
  let candidates: string[];
  if (runId) {
    const run = await prisma.conceptRun.findFirst({ where: { id: runId, userId }, select: { id: true, kind: true, periodKey: true } });
    if (!run) return { ok: false, status: 404, error: "run" };
    if (action !== "stop" && !(await buildsLiveLecture(userId, run))) return { ok: false, status: 404, error: "lecture" };
    candidates = [run.id];
  } else if (lectureId) {
    const lecture = await prisma.conceptLecture.findFirst({
      where: { id: lectureId, userId, OR: [{ lane: "team" }, { lane: "ladder", buildRunId: { not: null } }] }, select: { id: true },
    });
    if (!lecture) return { ok: false, status: 404, error: "lecture" };
    candidates = await runIdsForLecture(userId, lecture.id);
  } else {
    return { ok: false, status: 400, error: QUEUE_CONTROL_SHAPE };
  }
  const runIds = candidates.length
    ? (await prisma.conceptRun.findMany({
      where: { userId, id: { in: candidates }, status: { in: ACTS_ON[action] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true },
    })).map((r) => r.id)
    : [];
  if (!runIds.length) return { ok: false, status: 409, error: "state" };
  let removed: string[] = [];
  if (action === "stop") {
    for (const id of runIds) await cancelRunTasks(id, now);
    removed = await cleanUpStoppedUploads(userId, runIds, now);
  } else {
    for (const id of runIds) {
      await rearmImportRead(userId, id);
      await resumeRun(id, now);
    }
  }
  return { ok: true, view: await fetchQueueStatus(userId, null, now), kick: action !== "stop", removed };
}
