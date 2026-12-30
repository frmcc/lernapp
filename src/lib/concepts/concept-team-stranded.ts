/**
 * Runs a killed writer left stranded (audit 2026-11-03, critic.1). A task ends with `finishTask`, then the run's recount
 * (`concept-team-queue.ts › refreshReadiness`), then its settle (`concept-team-runs.ts › settleRun`); a process killed
 * between those steps (a deploy mid-slice) leaves a run that nothing restarts, since none of its tasks runs or waits ready:
 *
 *   - `blocked` (a): every waiting task still counts a pending dep — one that ended, never recounted — and none runs;
 *   - `ended` (b): every task ended, the run never closed: no job end, no „Konzepte gespeichert“, no Kern videos;
 *   - `job` (c): the run closed, its BackgroundJob stayed open.
 *
 * `strandedRuns` finds them: only after `STRANDED_GRACE_MS` without a change of the run or its tasks (a live writer may be
 * between two steps), never a run without tasks, and only runs active within `STRANDED_WINDOW_MS` — an older one must not
 * push or arm videos days late; `scripts/concept-team-stranded-runs.ts` lists every one by age for the owner. `healStranded`
 * runs at slice start under the drainer lease (`tidyRuns` in `src/lib/team/team-drain.ts › runDrainSlice`) and re-runs the
 * compare-and-sets the writer never reached; `src/lib/team/team-kick.ts › hasRecoverableWork` counts the runs, so any
 * kick, a stale poll or the tick starts that slice. Suite: teamdrain (`tests/test-team-stranded.ts`).
 *
 * A request killed BEFORE its run existed (bug sweep 2026-11-26: a deploy cuts the upload's stream while it archives and
 * saves sources) leaves only its BackgroundJob, open for good: no run to heal, the tray drops it as done, and nothing
 * tells him. `strandedJobs` finds such a team upload or Übungsblatt once its heartbeat is dead (`concept-slots.ts ›
 * STALE_JOB_MS`) and within the same window; `healStrandedJobs` removes what it stored, closes it `error` and pushes once
 * (`› failStrandedUpload`), beside `healStranded` at slice start.
 */
import { prisma } from "@/lib/db";
import { STALE_JOB_MS } from "@/lib/concepts/concept-slots";
import type { RunStatus } from "@/lib/concepts/concept-team-contract";
import { refreshReadiness } from "@/lib/concepts/concept-team-queue";
import { closeRunJob, housekeepRuns, settleRun } from "@/lib/concepts/concept-team-runs";
import { removeUpload, type UploadCleanupOptions } from "@/lib/concepts/concept-upload-store";
import { deleteFile } from "@/lib/platform/blob-storage";
import { sendPushNotification } from "@/lib/platform/push";

/** No change of the run or its tasks for this long: its writer is gone, not between two steps. */
export const STRANDED_GRACE_MS = 2 * 60_000;
/** Only a run active this recently heals by itself; an older one waits for the owner. */
export const STRANDED_WINDOW_MS = 48 * 3_600_000;

export type StrandedState = "blocked" | "ended" | "job";
export interface StrandedRun {
  runId: string; kind: string; status: string; state: StrandedState; jobId: string | null;
  /** The last state change of the run or a task (its creation, claim or end); its age is `now` minus it. */
  lastActiveAt: Date;
}

/** The statuses `settleRun` closes a run from. */
const CLOSABLE = ["queued", "running", "parked", "cancelled", "failed"];
const WAITING = ["queued", "parked"];
const ACTIVE = ["running", "reducing"];
const OPEN_JOB = ["pending", "processing"];
const RUN_SELECT = { id: true, kind: true, status: true, jobId: true, updatedAt: true } as const;
type RunRow = { id: string; kind: string; status: string; jobId: string | null; updatedAt: Date };
interface Tally { tasks: number; active: number; waiting: number; changedMs: number; activeMs: number }

const latest = (...dates: (Date | null | undefined)[]) => Math.max(-Infinity, ...dates.map((d) => (d ? new Date(d).getTime() : -Infinity)));

/** Per run: its tasks, the running and the waiting ones, their last change (the grace: any write) and their last state
 *  change (the window: a creation, claim or end — housekeeping's clear of an old reply moves only `updatedAt`). */
async function tallies(runIds: readonly string[]): Promise<Map<string, Tally>> {
  const out = new Map<string, Tally>();
  if (!runIds.length) return out;
  const groups = await prisma.conceptTask.groupBy({
    by: ["runId", "status"], where: { runId: { in: [...runIds] } }, _count: { _all: true },
    _max: { updatedAt: true, createdAt: true, claimedAt: true, finishedAt: true },
  });
  for (const g of groups) {
    const t = out.get(g.runId) ?? { tasks: 0, active: 0, waiting: 0, changedMs: -Infinity, activeMs: -Infinity };
    t.tasks += g._count._all;
    if (ACTIVE.includes(g.status)) t.active += g._count._all;
    if (WAITING.includes(g.status)) t.waiting += g._count._all;
    t.changedMs = Math.max(t.changedMs, latest(g._max.updatedAt));
    t.activeMs = Math.max(t.activeMs, latest(g._max.createdAt, g._max.claimedAt, g._max.finishedAt));
    out.set(g.runId, t);
  }
  return out;
}

/** The user's stranded runs, oldest first: quiet for the grace, with tasks, active within `withinMs` (the owner's script
 *  passes Infinity). Read only. */
export async function strandedRuns(userId: string, now: Date, withinMs: number = STRANDED_WINDOW_MS): Promise<StrandedRun[]> {
  const quietBefore = now.getTime() - STRANDED_GRACE_MS, since = now.getTime() - withinMs;
  const quiet = (run: RunRow, t: Tally | undefined): Date | null => {
    if (!t?.tasks || run.updatedAt.getTime() > quietBefore || t.changedMs > quietBefore) return null;
    const last = Math.max(run.updatedAt.getTime(), t.activeMs);
    return last >= since ? new Date(last) : null;
  };
  const out: StrandedRun[] = [];
  const add = (run: RunRow, state: StrandedState, lastActiveAt: Date) =>
    out.push({ runId: run.id, kind: run.kind, status: run.status, state, jobId: run.jobId, lastActiveAt });

  // (a), (b): open runs none of whose tasks runs
  const open = await prisma.conceptRun.findMany({ where: { userId, completedAt: null, status: { in: CLOSABLE } }, select: RUN_SELECT });
  const counts = await tallies(open.map((r) => r.id));
  const idle = open.flatMap((run) => {
    const t = counts.get(run.id);
    const at = t && t.active === 0 ? quiet(run, t) : null;
    return at && t ? [{ run, t, at }] : [];
  });
  const waiting = idle.filter((c) => c.t.waiting > 0).map((c) => c.run.id);
  const ready = new Set(waiting.length ? (await prisma.conceptTask.groupBy({
    by: ["runId"], where: { runId: { in: waiting }, status: { in: WAITING }, depsPending: 0 }, _count: { _all: true },
  })).map((g) => g.runId) : []);
  for (const c of idle) {
    if (c.t.waiting === 0) add(c.run, "ended", c.at);
    else if (!ready.has(c.run.id)) add(c.run, "blocked", c.at);
  }

  // (c): closed runs whose job is still open
  const jobs = await prisma.backgroundJob.findMany({ where: { userId, status: { in: OPEN_JOB } }, select: { id: true } });
  if (jobs.length) {
    const closed = await prisma.conceptRun.findMany({ where: { userId, jobId: { in: jobs.map((j) => j.id) }, completedAt: { not: null } }, select: RUN_SELECT });
    const closedCounts = await tallies(closed.map((r) => r.id));
    for (const run of closed) {
      const at = quiet(run, closedCounts.get(run.id));
      if (at) add(run, "job", at);
    }
  }
  return out.sort((a, b) => a.lastActiveAt.getTime() - b.lastActiveAt.getTime());
}

/** A kick's look (`team-kick.ts › hasRecoverableWork`): is a run stranded? A failing look counts as none, so it never
 *  keeps an ordinary kick (a held grade, an expired lease) from its slice. */
export async function hasStrandedRuns(userId: string, now: Date): Promise<boolean> {
  try {
    return (await strandedRuns(userId, now)).length > 0;
  } catch (err) {
    console.warn(`[team] stranded look for ${userId} failed: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/**
 * Slice start, under the drainer lease: each stranded run gets the compare-and-sets its writer never reached — the recount
 * and the settle (`blocked`, `ended`; the settle closes the job, arms the videos and pushes), or the job's close (`job`,
 * `concept-team-runs.ts › closeRunJob`). Each heals once: the next look finds nothing, and the push rides on the job's
 * CAS, so it goes out once. One run's error never stops the others.
 */
export async function healStranded(userId: string, now: Date): Promise<StrandedRun[]> {
  const stranded = await strandedRuns(userId, now);
  for (const s of stranded) {
    try {
      let outcome: string;
      if (s.state === "job") {
        const run = await prisma.conceptRun.findUnique({ where: { id: s.runId } });
        outcome = run?.completedAt && (await closeRunJob(run, run.status as RunStatus, run.error, now)) ? "job closed" : "job closed elsewhere";
      } else {
        await refreshReadiness(s.runId, now);
        outcome = `run ${(await settleRun(s.runId, now)) ?? "gone"}`;
      }
      console.warn(`[team] stranded run ${s.runId} (${s.kind}, ${s.state}, quiet since ${s.lastActiveAt.toISOString()}): ${outcome}`);
    } catch (err) {
      console.warn(`[team] heal of stranded run ${s.runId} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return stranded;
}

/** The job types whose request stores before its run exists: `concept-team-upload.ts › TEAM_UPLOAD_JOB_TYPE` and
 *  `concept-team-sheet.ts › TEAM_SHEET_JOB_TYPE` (named here: lib/concepts never imports lib/quiz). */
export const PRE_RUN_JOB_TYPES: readonly string[] = ["concept_team_upload", "concept_team_sheet"];

export interface StrandedJob { jobId: string; type: string; subjectMain: string; lastBeatAt: Date }

/** The user's team uploads and Übungsblätter killed before their run existed, oldest first: open, no beat for
 *  `STALE_JOB_MS`, the last within `withinMs` (the owner's look passes Infinity), and no run carries the job. Read only. */
export async function strandedJobs(userId: string, now: Date, withinMs: number = STRANDED_WINDOW_MS): Promise<StrandedJob[]> {
  const t = now.getTime();
  const jobs = await prisma.backgroundJob.findMany({
    where: {
      userId, type: { in: [...PRE_RUN_JOB_TYPES] }, status: { in: OPEN_JOB },
      updatedAt: { lt: new Date(t - STALE_JOB_MS), ...(Number.isFinite(withinMs) ? { gte: new Date(t - withinMs) } : {}) },
    },
    select: { id: true, type: true, subjectMain: true, updatedAt: true }, orderBy: { updatedAt: "asc" },
  });
  if (!jobs.length) return [];
  const ids = jobs.map((j) => j.id);
  const [runs, lectures] = await Promise.all([
    prisma.conceptRun.findMany({ where: { userId, jobId: { in: ids } }, select: { jobId: true } }),
    prisma.conceptLecture.findMany({ where: { userId, uploadId: { in: ids } }, select: { uploadId: true } }),
  ]);
  // a run carries it (the run heal's), or it built lectures — never a request that died before its run
  const carried = new Set<string | null>([...runs.map((r) => r.jobId), ...lectures.map((l) => l.uploadId)]);
  return jobs.filter((j) => !carried.has(j.id)).map((j) => ({ jobId: j.id, type: j.type, subjectMain: j.subjectMain, lastBeatAt: j.updatedAt }));
}

/** A kick's look (`team-kick.ts › hasRecoverableWork`), fail-soft like `hasStrandedRuns`. */
export async function hasStrandedJobs(userId: string, now: Date): Promise<boolean> {
  try {
    return (await strandedJobs(userId, now)).length > 0;
  } catch (err) {
    console.warn(`[team] stranded-job look for ${userId} failed: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/**
 * A team upload or Übungsblatt whose request died before its run existed (a deploy mid-archive; bug sweep 2026-11-26,
 * `› strandedJobs`): what it stored goes first (its sources and their archived files, `concept-upload-store.ts ›
 * removeUpload`; objects archived before the sources were saved are named nowhere and stay), then its job ends `error`
 * by a compare-and-set on the dead heartbeat (`updatedAt` before `quietBefore`), and only the call that closed it pushes
 * the failure. A throw before the close leaves the job open, so the next slice tries again. Nothing while a run carries the
 * job (the run heal owns it) or a lecture has its id (only a run builds one). Returns whether this call closed the job.
 */
export async function failStrandedUpload(userId: string, jobId: string, quietBefore: Date, now: Date = new Date(), opts: Omit<UploadCleanupOptions, "error"> = {}): Promise<boolean> {
  const [runs, lectures] = await Promise.all([prisma.conceptRun.count({ where: { userId, jobId } }), prisma.conceptLecture.count({ where: { userId, uploadId: jobId } })]);
  if (runs + lectures > 0) return false;
  await removeUpload(userId, jobId, opts.removeFile ?? deleteFile);
  const [job, config] = await Promise.all([
    prisma.backgroundJob.findFirst({ where: { id: jobId, userId }, select: { type: true, subjectMain: true } }),
    prisma.appConfig.findUnique({ where: { userId }, select: { language: true } }),
  ]);
  const en = config?.language === "english", sheet = job?.type === "concept_team_sheet";
  const text = en
    ? `The server restarted before the ${sheet ? "exercise sheet" : "upload"} was set up — please upload it again.`
    : `Der Server wurde neu gestartet, bevor ${sheet ? "das Übungsblatt" : "der Upload"} angelegt war — bitte lade ${sheet ? "es" : "ihn"} erneut hoch.`;
  const closed = await prisma.backgroundJob.updateMany({
    where: { id: jobId, userId, status: { in: ["pending", "processing"] }, updatedAt: { lt: quietBefore } },
    data: { status: "error", error: text, completedAt: now },
  });
  if (!closed.count) return false;
  await (opts.push ?? sendPushNotification)({
    title: en ? (sheet ? "❌ Exercise sheet failed" : "❌ Concept upload failed") : (sheet ? "❌ Übungsblatt fehlgeschlagen" : "❌ Konzept-Upload fehlgeschlagen"),
    body: `${job?.subjectMain ?? ""}: ${text}`, tag: `concept-upload-error-${jobId}`, userId,
  }).catch((e) => console.error("[concept-upload-store] push failed:", e));
  return true;
}

/** Slice start: each stranded job's upload is removed, the job closed `error` and one push sent — the close is a
 *  compare-and-set on the dead heartbeat, so two heals push once. One job's error never stops the others. */
export async function healStrandedJobs(userId: string, now: Date): Promise<StrandedJob[]> {
  const stranded = await strandedJobs(userId, now);
  const quietBefore = new Date(now.getTime() - STALE_JOB_MS);
  for (const j of stranded) {
    try {
      const closed = await failStrandedUpload(userId, j.jobId, quietBefore, now);
      console.warn(`[team] stranded job ${j.jobId} (${j.type}, ${j.subjectMain}, last beat ${j.lastBeatAt.toISOString()}): ${closed ? "closed, pushed" : "closed elsewhere"}`);
    } catch (err) {
      console.warn(`[team] heal of stranded job ${j.jobId} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return stranded;
}

/** Slice start, after stale recovery (`team-drain.ts › runDrainSlice`): heal the stranded runs and jobs — a failing look
 *  never stops the slice —, then housekeep (`concept-team-runs.ts › housekeepRuns`). */
export async function tidyRuns(userId: string, now: Date): Promise<{ runsDeleted: number; outputsCleared: number }> {
  await healStranded(userId, now).catch((err) => console.warn(`[team] stranded look for ${userId} failed: ${err instanceof Error ? err.message : String(err)}`));
  await healStrandedJobs(userId, now).catch((err) => console.warn(`[team] stranded-job look for ${userId} failed: ${err instanceof Error ? err.message : String(err)}`));
  return housekeepRuns(userId, now);
}
