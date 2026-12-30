// A reducer's long pure pass, in steps with the event loop turning between them. Suite: teamstall
// (tests/test-team-reduce-stall.ts).
/**
 * Why (2026-11-25/26, four uploads degraded): the quick author's draft pass screens every spelling of every reverse key
 * against the whole module lexicon (check 9, `src/lib/concepts/concept-mutations.ts › screenAcceptForms`), all in one
 * synchronous stretch — 7–11 s on his larger modules. Nothing else ran meanwhile: no other request, no lease heartbeat,
 * and Turso closed the idle HTTP socket, so the reducer's next query died with „fetch failed“ (`other side closed`) on
 * every retry. The pass is the same work in the same order; it only gives the loop a turn whenever its steps have taken
 * `PACE_MS`, and after its last step, so no query ever follows a long stretch directly. The database client has its own
 * guard for every other caller (`src/lib/db.ts › turnFirstFetch`).
 */
import type { ReduceContext } from "@/lib/concepts/concept-team-types";

/** The steps since the last turn may take this long before the loop gets its next turn. */
export const PACE_MS = 200;
/** One step alone that takes this long is said in the log and the task's warnings: its module has outgrown the step. */
export const PACE_WARN_MS = 2_000;

/** One full turn of the event loop: a timer, then the loop's I/O (a closed socket is noticed there), then back. */
export const loopTurn = (): Promise<void> => new Promise((resolve) => { setTimeout(() => setImmediate(resolve), 0); });

/** The steps in one stretch, no turn between them: the pure callers and the suites. */
export function unpaced<R>(steps: Generator<void, R, void>): R {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/**
 * The steps of a pure pass (a generator that yields between its units of work), the loop turning whenever the steps
 * since the last turn took `PACE_MS` — after the last one too. The turn is the executor's (`ReduceContext.pause`: its
 * clock, so a suite's manual clock stays in charge) followed by the loop's I/O phase; a context without one (a suite
 * calling a reducer directly) takes a real `loopTurn`. A pass that never reaches `PACE_MS` never waits.
 */
export async function paced<R>(ctx: Pick<ReduceContext, "pause" | "warn" | "taskId">, steps: Generator<void, R, void>): Promise<R> {
  let since = performance.now();
  for (;;) {
    const before = performance.now();
    const s = steps.next();
    const now = performance.now();
    if (now - before >= PACE_WARN_MS) {
      const line = `a reduce step held the event loop ${Math.round(now - before)} ms`;
      console.warn(`[team] task ${ctx.taskId}: ${line}`);
      ctx.warn(line);
    }
    if (now - since >= PACE_MS) {
      if (ctx.pause) { await ctx.pause(); await new Promise<void>((resolve) => { setImmediate(resolve); }); } else await loopTurn();
      since = performance.now();
    }
    if (s.done) return s.value;
  }
}
