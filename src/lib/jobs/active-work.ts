// jobs · activeWork: what still runs server-side for one user — the tray's rows after a reload (GET /api/jobs/active)
/*
 * The tray's registry lives in the page (`src/hooks/useBackgroundTasks.ts`): a reload empties it while the work goes on.
 * Three sources say what does: his uploads and gradings as BackgroundJob rows still pending or processing with a fresh
 * heartbeat (a dead instance's row stops beating and drops out; the scheduler's Abendkapitel, library and podcast jobs
 * and the automatic question refill are not his to wait for), his open team runs he started (upload, Nachbauen,
 * Übungsblatt, Kontrollfragen: queued, running or parked; several Nachbauen are one row), and his NotebookLM rows while
 * one is being made (a queue that only waits — for quota, a sign-in — is the library's „warten bis“, not a spinner). A
 * job an open run stands for is listed once, as the run. Read only; every query scoped by userId.
 */
import { prisma } from "@/lib/db";
import type { ActiveWorkItem } from "@/lib/jobs/bg-tasks";
import { HEARTBEAT_MS } from "@/lib/jobs/job-heartbeat";

/** The stale-job rule of `src/app/api/quiz/submit/route.ts`: three missed beats and a minute. */
const STALE_MS = 3 * HEARTBEAT_MS + 60_000;
/** The run kinds he starts himself and waits for, besides Nachbauen (read apart: one per ladder lecture, one row for all);
 *  the night, week, grading and appeal runs have their own surfaces. */
const RUN_KINDS = ["upload", "sheet", "attach"];
const OPEN_RUN = ["queued", "running", "parked"];
const GRADE_JOBS = new Set(["grading", "concept_grade"]);
/** The BackgroundJob types of the uploads and gradings he starts (`prisma/schema.prisma › BackgroundJob`); a Nachbauen job
 *  closes with its run, so its run's row stands for it. */
const HIS_JOBS = ["quiz_generation", "concept_upload", "concept_team_upload", "concept_team_sheet", ...GRADE_JOBS];
/** Rows per source at most: the tray is a glance, not a log. */
const LIMIT = 12;
const RUN_SELECT = { id: true, kind: true, status: true, jobId: true, label: true, subjectMain: true, createdAt: true } as const;

/** His work still under way, oldest first per source: open runs, live jobs no run stands for, then his NotebookLM rows. */
export async function activeWork(userId: string, now: Date = new Date()): Promise<ActiveWorkItem[]> {
  const order = [{ createdAt: "asc" as const }, { id: "asc" as const }];
  const [built, imports, jobs, notebooks] = await Promise.all([
    prisma.conceptRun.findMany({ where: { userId, kind: { in: RUN_KINDS }, status: { in: OPEN_RUN } }, select: RUN_SELECT, orderBy: order, take: LIMIT }),
    prisma.conceptRun.findMany({ where: { userId, kind: "import", status: { in: OPEN_RUN } }, select: RUN_SELECT, orderBy: order }),
    prisma.backgroundJob.findMany({
      where: { userId, type: { in: HIS_JOBS }, status: { in: ["pending", "processing"] }, updatedAt: { gte: new Date(now.getTime() - STALE_MS) } },
      select: { id: true, type: true, subjectMain: true, subjectSub: true, createdAt: true },
      orderBy: order, take: LIMIT,
    }),
    prisma.conceptNotebook.findMany({
      where: { userId, status: { in: ["pending", "rendering"] } },
      select: { status: true, notBefore: true, leaseUntil: true, createdAt: true },
      orderBy: order,
    }),
  ]);
  const runs = imports.length === 1 ? [...built, ...imports].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()) : built;
  const byRun = new Set(runs.map((r) => r.jobId).filter(Boolean));
  const items: ActiveWorkItem[] = runs.map((r) => ({
    key: `run:${r.id}`, source: "run", kind: "upload", type: r.kind, label: r.label || r.subjectMain || "Konzept-Lernen",
    ...(r.jobId ? { jobId: r.jobId } : {}), parked: r.status === "parked", startedAt: r.createdAt.toISOString(),
  }));
  if (imports.length > 1) {
    items.push({
      key: "runs:import", source: "run", kind: "upload", type: "import", label: imports[0].subjectMain || "Konzept-Lernen", count: imports.length,
      parked: imports.every((r) => r.status === "parked"), startedAt: imports[0].createdAt.toISOString(),
    });
  }
  for (const j of jobs) {
    if (byRun.has(j.id)) continue;
    const label = j.subjectSub && j.subjectSub !== "Module" ? `${j.subjectMain} — ${j.subjectSub}` : j.subjectMain;
    items.push({ key: `job:${j.id}`, source: "job", kind: GRADE_JOBS.has(j.type) ? "grade" : "upload", type: j.type, label, jobId: j.id, startedAt: j.createdAt.toISOString() });
  }
  // Being made: rendering, or a kickoff under its live lease; the rest waits (queued or deferred).
  const making = notebooks.filter((n) => n.status === "rendering" || (n.leaseUntil !== null && n.leaseUntil > now)).length;
  if (making > 0) {
    items.push({
      key: "notebooks", source: "notebooks", kind: "upload", type: "notebooks", label: "NotebookLM", making, waiting: notebooks.length - making,
      startedAt: notebooks[0].createdAt.toISOString(),
    });
  }
  return items;
}
