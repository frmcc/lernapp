/**
 * The tray's (and the debug panel's) stop button, server side.
 *
 * A running generation or grading is a single long streaming request; the
 * client aborting its fetch deliberately does NOT stop it ("you can leave
 * this page"). Stopping is therefore an explicit, out-of-band act: the stop
 * endpoint sets `BackgroundJob.cancelRequested`, and the pipeline polls that
 * flag BETWEEN steps through the checker below, aborting with
 * `PipelineCancelledError` — which the routes turn into a "cancelled" job
 * status and a clean stream error.
 *
 * WHAT A STOP COSTS — this used to claim "nothing is persisted", and that is
 * false in both directions:
 *   • v1's upload (removed 2026-11-29) cut a lecture into one module per topic
 *     and ran them in parallel: whatever finished before the stop was already
 *     committed. Konzept-Lernen's runs keep their own commit points
 *     (docs/concepts.md), so a stop never rolls back what was committed.
 *   • Credits are metered per LLM call, and nothing refunds them on a stop —
 *     the repo's only refund is the concurrent-grading optimistic-lock branch.
 * The user-facing copy in the dashboard's task tray (src/components/jobs/BgTaskTray.tsx › BgTaskTray) says all three things
 * (aborts at the next step boundary · finished modules stay · spent credits
 * are not refunded); keep it and this note in step.
 *
 * A DB flag rather than in-process state, on purpose: the stop POST and the
 * running pipeline can land on different Cloud Run instances, and a flag in
 * one process's memory would make the button work only sometimes — worse
 * than no button.
 *
 * WHAT "STOP" MEANS, stated plainly: the check runs between pipeline steps,
 * before each call of the sequential ensembles (blueprint builders, quiz
 * authors), and — for calls handed the checker via `opts.throwIfCancelled`
 * (generateContentWithRetry) — as each queued call ACQUIRES the agy session
 * gate and before each API retry attempt. An LLM call already in flight is
 * not killed — it completes and its result is discarded. Worst case is
 * therefore ONE call's latency. The gate checkpoint is what makes that true
 * for the co-examiner fan-out: with agy sessions serialised, "one step" had
 * quietly become five calls back to back, and a grading stop was measured
 * taking 4+ minutes (2026-08-27) — the queued examiners now refuse to spawn
 * instead (`npm run test:cliserial` pins it).
 */
import { prisma } from "@/lib/db";

export class PipelineCancelledError extends Error {
  constructor(language?: string) {
    // Deliberately says only WHEN the run ended, never what survived it: this
    // message is also the base `runLectureUpload` appends "— N of M modules
    // were created and saved" to, so the old "nothing was saved" contradicted
    // the very sentence it prefixed. The tray's toast carries the full story.
    super(language === "english"
      ? "Stopped at the end of the current step."
      : "Gestoppt am Ende des aktuellen Schritts.");
    this.name = "PipelineCancelledError";
  }
}

/** How stale a cached "not cancelled" may be before the next check reads the
 *  DB again. Long enough that a retry-storm of progress steps cannot turn
 *  into a DB-read storm; short enough that a click lands within one step. */
const CHECK_INTERVAL_MS = 2_000;

/**
 * Build the `throwIfCancelled` a route hands its pipeline. Without a jobId it
 * is a permanent no-op — every existing caller that passes nothing keeps its
 * exact old behaviour. The flag is read at most once per CHECK_INTERVAL_MS,
 * and a cancellation, once seen, is sticky: every later call throws without
 * another read.
 */
export function makeCancelChecker(
  jobId: string | undefined,
  language: string,
  /** Injectable for tests; defaults to the BackgroundJob flag. */
  readFlag?: (jobId: string) => Promise<boolean>,
): () => Promise<void> {
  if (!jobId) return async () => {};
  const read =
    readFlag ??
    (async (id: string) => {
      try {
        const row = await prisma.backgroundJob.findUnique({ where: { id }, select: { cancelRequested: true } });
        return row?.cancelRequested ?? false;
      } catch (err) {
        // A failed read must never kill a healthy run — the button degrades,
        // the pipeline does not.
        console.warn("[pipeline-cancel] flag read failed:", err instanceof Error ? err.message : err);
        return false;
      }
    });

  let cancelled = false;
  let lastCheck = 0;
  return async () => {
    if (cancelled) throw new PipelineCancelledError(language);
    const now = Date.now();
    if (now - lastCheck < CHECK_INTERVAL_MS) return;
    lastCheck = now;
    if (await read(jobId)) {
      cancelled = true;
      throw new PipelineCancelledError(language);
    }
  };
}
