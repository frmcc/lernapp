// The item tasks of a team run whose reduce failed with their reply kept, reduced again without a model call
// (owner tool, 2026-11-26). Suite: teamstall (tests/test-team-reduce-stall.ts).
/**
 * A reducer that throws three times fails its task with its reply kept (`concept-team-queue.ts › markReduceFailed`), and
 * nothing reduces it again: „Fortsetzen“ (`concept-team-runs.ts › resumeRun`) puts every dead task back in the queue for a
 * NEW call and raises the call cap. When the reduce failed for a reason outside the reply — 2026-11-25/26: Turso's socket
 * had died while the reducer held the event loop (`src/lib/db.ts › turnFirstFetch`) — the kept reply is good, and the
 * task only needs its reduce:
 *
 *   - which: an item task (`ITEM_ROLES`) of the run, `failed`, its stored error the reduce failure's
 *     (`TEAM_TASK_ERRORS.reduce`), its reply kept;
 *   - one per call: a failed flash call was re-run on pro (`<key>:pro`, `src/lib/quiz/team-items-parse.ts ›
 *     proRerunTask`), so two tasks may hold a reply for the same facts, and two reduces would write every draft twice
 *     (a draft's dedupe key carries its author task). The pro re-run is the one the normal flow would have reduced; the
 *     first call is taken only when its re-run kept no reply, and neither when the other finished or is still open;
 *   - how: the task goes back to `reducing` with its tries reset, the run reopens as an enqueue reopens it; the next
 *     drain slice reduces it (`src/lib/team/team-exec.ts › reduceOnly`). No call for the reduce itself — the blind
 *     checks and the one re-author its drafts may need are the run's usual follow-ups, inside its call cap, which
 *     stays as it is. The run's job stays closed, so no second push and no second arming of its videos.
 *
 * Never a grader's task: its failure ungraded an answer and gave credits back (`concept-team-queue.ts › finishTask`).
 * Row by row, each a compare-and-set on `failed` (root rule 5).
 */
import { prisma } from "@/lib/db";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import { refreshReadiness } from "@/lib/concepts/concept-team-queue";

/** The roles whose reduce only writes drafts and verdicts (re-runnable from the kept reply). */
const ITEM_ROLES = ["author_quick", "author_closed", "item_check"];
const OPEN = ["queued", "parked", "running", "reducing"];
const PRO = /:pro((?::r1)?)$/;

/** A failed reduce of the run: `revive` whether `reduceAgain` takes it, `why` in one line. */
export interface FailedReduce { id: string; key: string; role: string; error: string; replyChars: number; revive: boolean; why: string }

/** The key of a call's other task: its pro re-run's for a first call, the first call's for a pro re-run. */
function twinKey(key: string): string {
  if (PRO.test(key)) return key.replace(PRO, "$1");
  return key.endsWith(":r1") ? `${key.slice(0, -":r1".length)}:pro:r1` : `${key}:pro`;
}

/** The run's failed reduces with their kept replies, in key order, each with what `reduceAgain` would do (read only). */
export async function failedReduces(runId: string): Promise<FailedReduce[]> {
  const prefix = `${TEAM_TASK_ERRORS.reduce}:`;
  const tasks = await prisma.conceptTask.findMany({ where: { runId }, select: { id: true, key: true, role: true, status: true, error: true, output: true }, orderBy: { key: "asc" } });
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const failed = (t: typeof tasks[number] | undefined) => !!t && t.status === "failed" && !!t.output && !!t.error?.startsWith(prefix);
  return tasks.filter(failed).map((t) => {
    const twin = byKey.get(twinKey(t.key));
    const why = !ITEM_ROLES.includes(t.role) ? `role ${t.role} is no item role`
      : twin?.status === "done" ? `${twin.key} finished`
        : twin && OPEN.includes(twin.status) ? `${twin.key} is still open`
          : !PRO.test(t.key) && failed(twin) ? `its pro re-run ${twin?.key} is reduced instead`
            : null;
    return { id: t.id, key: t.key, role: t.role, error: t.error ?? "", replyChars: t.output?.length ?? 0, revive: why === null, why: why ?? "reduced again from its kept reply" };
  });
}

/**
 * Put the run's revivable failed reduces (`failedReduces`) back to `reducing` and reopen the run; the caller kicks the drain,
 * or the next tick finds them (`src/lib/team/team-tick-gate.ts`: „recover“). Null for an unknown run; a stopped or failed
 * run is left alone. Idempotent: a second call finds nothing failed.
 */
export async function reduceAgain(runId: string, now: Date = new Date()): Promise<{ revived: string[]; left: FailedReduce[] } | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { status: true } });
  if (!run) return null;
  const all = await failedReduces(runId);
  if (run.status === "cancelled" || run.status === "failed") return { revived: [], left: all };
  const revived: string[] = [];
  for (const t of all.filter((x) => x.revive)) {
    const res = await prisma.conceptTask.updateMany({
      where: { id: t.id, status: "failed" }, data: { status: "reducing", reduceTries: 0, error: null, finishedAt: null, leaseUntil: null, drainerId: null },
    });
    if (res.count) revived.push(t.key);
  }
  if (revived.length) {
    await prisma.conceptRun.updateMany({ where: { id: runId, status: { in: ["done", "degraded"] } }, data: { status: "queued", completedAt: null } });
    await refreshReadiness(runId, now);
  }
  return { revived, left: all.filter((x) => !revived.includes(x.key)) };
}
