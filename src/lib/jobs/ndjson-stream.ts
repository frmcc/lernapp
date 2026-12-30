// NDJSON streaming client for Konzept-Lernen's streams (/api/concepts/upload, /api/concepts/grade, /api/concepts/sheet):
// event shape, reader, timeout, fallback error copy.

/** MC-3: bilingual, blame-free fallback when a stream error event carries no message. */
export const fallbackErrorMsg = (language: string) =>
  language === "german" ? "Etwas ist schiefgelaufen — bitte erneut versuchen." : "Something went wrong — please try again.";

interface NdjsonEvent {
  event: "job" | "progress" | "done" | "error" | "superseded";
  data: {
    step?: number;
    message?: string;
    /** First event of every Konzept-Lernen stream (upload, grade, sheet): the BackgroundJob id the
     *  tray's stop button (and the admin debug panel) posts to /api/jobs/cancel. */
    jobId?: string;
    /** On "error": true when the run ended because the user pressed stop —
     *  a clean abort, not a failure. */
    cancelled?: boolean;
    /** On "error": a machine-readable cause. Only `"insufficient_credits"` so
     *  far — the mid-run credit wall. The HTTP status is 200 long before the
     *  wall is reached, so the 402 branch never sees it and the recognition has
     *  to travel IN the event (the stream routes say so at the send site). */
    code?: string;
    success?: boolean;
    /** /api/concepts/upload under the team engine only: the job event says `"team"`, so the
     *  tray task (BgTask.engine) and the upload screen label the team's steps. */
    engine?: "team";
    /** Team engine: the ConceptRun that builds this upload (its id is the job id). */
    runId?: string;
    /** Team engine, on "done": the stream closed while the rest of the build goes on in the
     *  background (the desk's „Im Bau“ and the queue show it); the tray row completes here. */
    continued?: boolean;
  };
}

/**
 * Hard cap per NDJSON stream so a hung connection can never spin forever.
 *
 * 55 min, not 6: a capable model reads the whole source PDF on EVERY
 * pipeline step (~112k input tokens for a 49-page deck), so an upload
 * legitimately runs far past six minutes — and the old cap aborted the fetch
 * mid-run and showed "Zeitüberschreitung" even though the server was still
 * working fine. Sits just under Cloud Run's 60 min request ceiling
 * (deploy-gcp.sh --timeout=3600). The rented server has no such ceiling:
 * there this abort is the only cap.
 */
export const STREAM_TIMEOUT_MS = 55 * 60 * 1000;

/**
 * Reads an NDJSON stream line by line. Partial lines are buffered across
 * chunk boundaries (split on "\n", trailing fragment stays in the buffer).
 * Resolves with `true` if a terminal `done`/`error` event arrived before the
 * stream ended — `false` means the stream died silently.
 */
export async function readNdjsonStream(
  res: Response,
  onEvent: (evt: NdjsonEvent) => void
): Promise<boolean> {
  if (!res.body) throw new Error("No response body");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawTerminalEvent = false;

  const handleLine = (line: string) => {
    if (!line.trim()) return;
    try {
      const evt = JSON.parse(line) as NdjsonEvent;
      if (evt.event === "done" || evt.event === "error" || evt.event === "superseded") sawTerminalEvent = true;
      onEvent(evt);
    } catch {
      // Not a complete JSON line — the server writes one JSON object per line.
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || ""; // keep the trailing fragment for the next chunk
    for (const line of lines) handleLine(line);
    if (sawTerminalEvent) {
      try { await reader.cancel(); } catch { /* ignore */ }
      break;
    }
  }
  buffer += decoder.decode(); // flush any multi-byte remainder
  if (buffer.trim()) handleLine(buffer); // final line without trailing \n

  return sawTerminalEvent;
}
