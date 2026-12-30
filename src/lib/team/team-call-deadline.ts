// One team model call under its task's deadline (book §4.5): the executor's backstop behind the
// dispatcher's timeouts, and the abandoned call that never spawns again. Suite: teamdrain.
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import type { ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { TeamClock } from "@/lib/concepts/concept-team-types";
import type { DrainerLease } from "@/lib/team/team-lease";

/** What the deadline reads of an execution (`src/lib/team/team-exec.ts › ExecEnv`). */
export interface DeadlineEnv {
  clock: TeamClock;
  team: ConceptPolicy["team"];
  lease: DrainerLease;
}

/** The executor's own backstop behind the dispatcher's timeouts ("timed out" → class timeout). */
class TaskDeadlineError extends Error {
  constructor(ms: number) {
    super(`Team-Aufruf timed out nach ${Math.round(ms / 60_000)} min`);
    this.name = "TaskDeadlineError";
  }
}
/** An abandoned call's checker throws this: a PipelineCancelledError, which every llm layer
 *  passes through untouched (no bench, no ladder, no API fallback). */
class CallAbandonedError extends PipelineCancelledError {
  constructor() {
    super();
    this.message = "Team-Aufruf aufgegeben (timed out)";
    this.name = "CallAbandonedError";
  }
}

/**
 * One model call under the task's deadline (+ slack), on the drainer's clock. It counts from the
 * call's first check, which the dispatcher runs as the call acquires its login's agy gate (where
 * agy arms its own timeout) or starts an API attempt: queueing behind another session does not
 * count, as long as the call could still end inside the slice. A call given up is ABANDONED: its
 * checker throws from then on, so it never spawns agy and never retries.
 */
export function callWithDeadline<T>(
  env: DeadlineEnv, deadlineMs: number, check: () => Promise<void>, work: (check: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const { clock, team, lease } = env;
  const launched = clock.now();
  let abandoned = false;
  let started = false;
  let handle: unknown = null;
  let giveUp: (err: Error) => void = () => {};
  const timeout = new Promise<never>((_, reject) => { giveUp = reject; });
  const arm = (ms: number) => {
    clock.clearInterval(handle);
    handle = clock.setInterval(() => {
      clock.clearInterval(handle);
      abandoned = true;
      giveUp(new TaskDeadlineError(deadlineMs));
    }, Math.max(0, ms));
  };
  arm(Math.max(lease.sliceStartedAt + team.sliceHardMs - deadlineMs, launched + team.taskLeaseSlackMs) - launched);
  const guarded = async () => {
    if (abandoned) throw new CallAbandonedError();
    if (!started) {
      started = true;
      arm(deadlineMs + team.taskLeaseSlackMs);
    }
    await check();
  };
  return Promise.race([work(guarded), timeout]).finally(() => clock.clearInterval(handle));
}
