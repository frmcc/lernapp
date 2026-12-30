// Background-task registry shapes (tasks, LLM call rows) and the merge of rows restored from the server.

/** One in-flight (or just-finished) background AI task — upload or grading.
 *  The registry powers full parallelism: any number of uploads/gradings run
 *  concurrently, each streaming progress into its entry; the corner tray
 *  renders them like a browser's download shelf. */
export interface BgTask {
  id: string;
  kind: "upload" | "grade";
  /** "Chemie" / "Chemie — Alkene" — what the user recognises it by. */
  label: string;
  step: number;
  totalSteps: number;
  message: string;
  status: "running" | "done" | "error";
  error?: string;
  /** BackgroundJob id from the stream's first event — the stop button's
   *  address (POST /api/jobs/cancel). Absent on runs whose job row failed. */
  jobId?: string;
  /** Stop requested; the server aborts at the next step boundary. */
  stopping?: boolean;
  /** Konzept-Lernen (v2) grade tasks: the ConceptBatch id (= the job id), set by the
   *  stream's job event. A row click opens that batch's assessment on the dashboard. */
  batchId?: string;
  /** Konzept-Lernen uploads under the team engine: `"team"`, set from the stream's job event.
   *  UploadTab labels the steps by it (conceptUploadSteps); absent = the ladder's. */
  engine?: "team";
  /** Uploads whose live stream broke before its last event (a locked iPad, Safari in the
   *  background): "running" after the server's job event — the run goes on server-side, so the
   *  task is done without the failure banner; "unknown" before it — an error whose upload may
   *  have arrived anyway (src/hooks/useUploadPipeline.ts › useUploadPipeline). */
  streamLost?: "running" | "unknown";
  startedAt: number;
  finishedAt?: number;
  /** Finished grading the student hasn't opened yet. The entry STAYS in the
   *  tray in a distinct "ready to review" style instead of auto-tidying —
   *  a graded assessment is unread work, not a receipt to throw away. Cleared
   *  (dismissed) the moment the assessment is actually opened. */
  reviewPending?: boolean;
  /** Removed from the tray but kept for the hidden debug panel. */
  dismissed?: boolean;
  /** A row restored from the server after a reload (`mergeActive`): what it stands for, and its stable key. It has no
   *  stream: GET /api/jobs/active keeps it current and dismisses it once the work ended. */
  server?: ActiveWorkItem["source"];
  serverKey?: string;
  /** Timeline of progress messages (auto-appended) — the task queue's per-run
   *  story: which provider/model served each step, where it fell back, errors. */
  log?: { at: number; text: string }[];
}

/** One LLM call row from /api/debug/llm-calls (admin-only). */
export interface LlmCallRow {
  action: string;
  model: string | null;
  backend: string | null;
  inputTokens: number;
  outputTokens: number;
  creditsDeducted: number;
  createdAt: string;
}

/** What still runs server-side for him (GET /api/jobs/active, `src/lib/jobs/active-work.ts › activeWork`): a reload
 *  empties the registry, not the server — these come back as tray rows (`mergeActive`). */
export interface ActiveWorkItem {
  /** Stable across reads: `job:<id>`, `run:<id>`, `notebooks`. */
  key: string;
  source: "job" | "run" | "notebooks";
  kind: BgTask["kind"];
  /** job: its BackgroundJob type; run: its RunKind; notebooks: "notebooks". */
  type: string;
  /** What he recognises it by: the subject (and part), the run's label. */
  label: string;
  /** job: its id; run: the job it carries (upload, Nachbauen, Übungsblatt) — what a live stream's row is matched by. */
  jobId?: string;
  /** run only: how many runs of its kind this row stands for (several Nachbauen at once are one row). */
  count?: number;
  /** run only: waiting for quota or a sign-in (status parked). */
  parked?: boolean;
  /** notebooks only: rows being made now, rows waiting (queued or deferred). */
  making?: number;
  waiting?: number;
  startedAt: string;
}

/** The page's clock and the server's may disagree this much when a live run's start is matched to a job's. */
const UNNAMED_SLACK_MS = 5_000;

/** A server row's caption, label and line, in his language. */
function activeText(item: ActiveWorkItem, de: boolean): { label: string; message: string } {
  if (item.source === "notebooks") {
    const parts = [
      item.making ? (de ? `${item.making} ${item.making === 1 ? "entsteht" : "entstehen"}` : `${item.making} in progress`) : "",
      item.waiting ? (de ? `${item.waiting} ${item.waiting === 1 ? "wartet" : "warten"}` : `${item.waiting} waiting`) : "",
    ].filter(Boolean);
    return { label: de ? "Videos & Notebooks" : "Videos & notebooks", message: parts.join(" · ") };
  }
  if (item.source === "run") {
    const doing: Record<string, readonly [string, string]> = {
      upload: ["Wird gebaut", "Being built"], import: ["Wird nachgebaut", "Being rebuilt"],
      sheet: ["Übungsblatt wird gelesen", "Reading the exercise sheet"], attach: ["Kontrollfragen werden angehängt", "Attaching the review questions"],
    };
    const [d, e] = doing[item.type] ?? doing.upload;
    const label = item.count && item.count > 1 ? (de ? `${item.count} Vorlesungen` : `${item.count} lectures`) : item.label;
    return { label, message: item.parked ? (de ? `${d} — wartet auf Kontingent` : `${e} — waiting for quota`) : (de ? `${d}…` : `${e}…`) };
  }
  return { label: item.label, message: de ? "Läuft auf dem Server weiter…" : "Still running on the server…" };
}

/**
 * The registry after a read of GET /api/jobs/active. A new item → a running row (`server`, `serverKey`; a v2 grading's
 * `batchId`, so a click opens its assessment; never a stop address: the Shortcut's and the scheduler's jobs ignore a stop,
 * and before this a reload left no stop either); a known one → its text updated. A server row whose work ended, or whose
 * job a live row shows now → done and dismissed, a v2 grading's → done as a receipt to open (`reviewPending`, as
 * `useGrading` leaves one); `useBackgroundTasks` keys the tray's pop on a server row's id alone, so neither pops it. A
 * live row owns its job while it shows, running or not (the upload tab's „fertig“ screen, an iPad's cut stream, a
 * grading's receipt): only once it is dismissed does the server's row for that job appear. Live rows are never touched.
 * `nextId` mints ids as `newBgTask` does. Pure; an unchanged read returns `prev` itself.
 */
export function mergeActive(prev: BgTask[], items: readonly ActiveWorkItem[], de: boolean, nextId: () => string, now: number): BgTask[] {
  const owned = new Set(prev.filter((t) => !t.server && !t.dismissed && t.jobId).map((t) => t.jobId));
  // A live run whose stream has not named its job yet owns whatever job started with or after it (no twin row).
  const unnamed = prev.filter((t) => !t.server && !t.dismissed && t.status === "running" && !t.jobId).map((t) => t.startedAt);
  const since = unnamed.length ? Math.min(...unnamed) - UNNAMED_SLACK_MS : Infinity;
  const shown = items.filter((i) => !(i.jobId && (owned.has(i.jobId) || Date.parse(i.startedAt) >= since)));
  const keys = new Set(shown.map((i) => i.key));
  let changed = false;
  const next = prev.map((t) => {
    if (!t.server || t.dismissed || t.status !== "running" || keys.has(t.serverKey ?? "")) return t;
    changed = true;
    return t.batchId ? { ...t, status: "done" as const, reviewPending: true, finishedAt: now } : { ...t, status: "done" as const, dismissed: true, finishedAt: now };
  });
  for (const item of shown) {
    const { label, message } = activeText(item, de);
    const at = next.findIndex((t) => t.server && !t.dismissed && t.serverKey === item.key);
    if (at >= 0) {
      if (next[at].label !== label || next[at].message !== message) { next[at] = { ...next[at], label, message }; changed = true; }
      continue;
    }
    const startedAt = Date.parse(item.startedAt);
    next.push({
      id: nextId(), kind: item.kind, label, step: 0, totalSteps: 0, message, status: "running",
      ...(item.type === "concept_grade" && item.jobId ? { batchId: item.jobId } : {}),
      server: item.source, serverKey: item.key, startedAt: Number.isNaN(startedAt) ? now : startedAt, log: [],
    });
    changed = true;
  }
  return changed ? next : prev;
}

/** What makes a row news to the tray: its id and status — a row restored from the server its id alone (it leaves quietly). */
export const trayKeyOf = (t: BgTask): string => (t.server ? t.id : t.id + t.status);

/** Does this change open the tray? Any does (a new task, done, an error), except news of the one run he is already
 *  watching on the upload screen (`watchedId`). `seen` = the keys at the last change. */
export function trayPops(seen: ReadonlySet<string>, tasks: readonly BgTask[], watchedId: string | null): boolean {
  if (!tasks.length) return false;
  const news = tasks.filter((t) => !seen.has(trayKeyOf(t)));
  return !(news.length > 0 && news.every((t) => t.id === watchedId));
}
