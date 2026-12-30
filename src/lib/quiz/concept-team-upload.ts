/**
 * An upload under the Konzept-Lernen team engine (docs/concepts-team.md › "Upload-Ablauf", book
 * §4.6 „upload“, §4.7 „Upload stream“): the part that runs inside the upload request, after the
 * intake before any spend (`concept-team-intake.ts`).
 *
 *   1. the archive (every file, `concept-upload.ts › archiveMaterial`; a failed file is an upload
 *      error: nothing stored, retryable), the `ConceptSource` rows with their pages, and the run
 *      (id = job id = uploadId) with its caps (the T1 cap split by the intake's content pages,
 *      P9b; [P9h5, X15 c] the call cap from the larger of its text and content pages,
 *      `concept-team-runs.ts › runCapPages`; +1 for the goal reader), the goal reader (the lecturer's own
 *      objectives and check questions, `concept-goals.ts`; its reader tasks wait for it), its reader tasks,
 *      the transcriber tasks of its picture-body pages (P9b decision (b): only when it has any) and the first barrier — then
 *      `onEnqueued`, where the route kicks the drain (library code only enqueues, D41);
 *   2. the stream's watch over the run (every 2 s): the five team steps with code-built lines,
 *      ending at the earliest of — the Kern cards committed and a first question live (or the
 *      upload's first path through read, build and verify finished), 15 minutes, or every open
 *      task parked for 5 minutes — with `done{continued}` and „— der Rest läuft im Hintergrund
 *      weiter“; the job stays `processing` until the run settles. An `error` only before K1 (or a
 *      run that failed); the tray's stop cancels the run and, before any verified fact, removes
 *      what the upload stored;
 *   3. the NDJSON events of all this (`streamTeamUpload`), so the route stays a thin handler.
 *
 * No model call, no prompt text.
 *
 * SECTIONS (grep "^// §"): §1 The upload run · §2 The stream's watch · §3 Lines and messages · §4 The stream
 */
import { prisma } from "@/lib/db";
import { deleteFile } from "@/lib/platform/blob-storage";
import { sendPushNotification } from "@/lib/platform/push";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { queuedMessage } from "@/lib/llm/progress-tags";
import { CONCEPT_TEAM_UPLOAD_STEPS } from "@/lib/concepts/concept-contract";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { GROUP, uploadStart } from "@/lib/concepts/concept-team-dag";
import { TEAM_TASK_ERRORS, taskErrorText } from "@/lib/concepts/concept-team-policy";
import { cancelRunTasks, createRun } from "@/lib/concepts/concept-team-runs";
import { waitingText } from "@/lib/concepts/concept-team-view";
import type { ParkReason } from "@/lib/concepts/concept-team-contract";
import { saveSources } from "@/lib/concepts/concept-knowledge-store";
import { transcriberPagesOf } from "@/lib/concepts/concept-page-model";
import { planTranscribeTasks } from "@/lib/concepts/concept-transcribe";
import { afterGoals, planGoalsTask } from "@/lib/concepts/concept-goals";
import { cancelUploadKnowledge, failUploadBeforeK1 } from "@/lib/concepts/concept-upload-store";
import { archiveMaterial, firstDuePhrase } from "@/lib/quiz/concept-upload";
import { countOf as n, intakeLine, projectCapsFor, teamLanguage, uploadCapsFor, type TeamUploadIntake } from "@/lib/quiz/concept-team-intake";

/** The BackgroundJob type of a team upload: never one of the drainer's polite-yield types, so
 *  the upload's own background tasks do not wait for its stream. */
export const TEAM_UPLOAD_JOB_TYPE = "concept_team_upload";
/** The watch reads the run this often. */
export const TEAM_UPLOAD_POLL_MS = 2_000;
/** Every open task parked this long: the stream ends, the run waits in the background. */
export const TEAM_UPLOAD_PARKED_MS = 5 * 60_000;
/** No task of the run running this long: the step line says the Abo is busy elsewhere. */
export const TEAM_UPLOAD_QUEUED_MS = 10_000;

const OPEN_TASK = ["queued", "parked", "running", "reducing"];
/** The groups of an upload's first path: while a task of these is open, the stream waits. */
const FIRST_PATH_GROUPS: string[] = [GROUP.read, GROUP.build, GROUP.verify, GROUP.quick, GROUP.check];
const STORED_FACT = ["anchored", "verified", "figure_pending", "unverified", "conflicted", "suspended"];

// §1 The upload run

type ArchiveInput = Parameters<typeof archiveMaterial>[0];

/** A clock the watch polls on (suites pass their own). */
export interface UploadWatchClock { now(): number; sleep(ms: number): Promise<void> }
const REAL_CLOCK: UploadWatchClock = { now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

export interface TeamUploadParams {
  userId: string;
  /** The `concept_team_upload` BackgroundJob: its id is the run's id and every lecture's uploadId. */
  jobId: string;
  subjectMain: string;
  /** The form's subjectSub, possibly "": the archive folder and the lecture title's fallback. */
  subjectSub: string;
  language?: string;
  intake: TeamUploadIntake;
  /** [owner, 2026-11-30] A source of a Referat or project (docs/concepts-project.md): the upload lands in the project's
   *  own module — `subjectMain` is its key's name, `semester` its key's semester (never today's) — with the project's own
   *  caps, and the run's input names the project. */
  project?: { id: string; semester: number; minutes: number };
  onProgress?: (step: number, message: string) => void;
  /** The tray's stop (the job's `cancelRequested`). */
  throwIfCancelled?: () => Promise<void>;
  /** Suites: the archive (default `archiveMaterial`), the archive delete, the watch's clock and limits. */
  archive?: (a: ArchiveInput) => Promise<{ content: string; urls: string[] }>;
  deleteArchived?: (url: string) => Promise<void>;
  clock?: UploadWatchClock;
  pollMs?: number;
  streamMs?: number;
}

export interface TeamUploadResult {
  runId: string;
  /** The stream closed while the run goes on in the background. */
  continued: boolean;
  /** The done event's text (`teamUploadDoneMessage`). */
  message: string;
  lectureIds: string[];
}

/** The tray's stop reached the upload. `kept`: verified facts existed, so what was built stays. */
export class TeamUploadStopped extends PipelineCancelledError {
  readonly kept: boolean;
  constructor(language: string, kept: boolean) {
    super(language);
    const en = language === "english";
    this.message = kept
      ? (en ? "Stopped — the cards and verified facts built so far are kept." : "Gestoppt — bereits gebaute Karten und belegte Fakten bleiben.")
      : (en ? "Stopped — nothing was saved." : "Gestoppt — nichts gespeichert.");
    this.kept = kept;
  }
}

/**
 * One team upload, from the intake's pages to the stream's end (book §4.6, §4.7). Before the run
 * exists a failure stores nothing: the archive objects are deleted, the job ends `error` and this
 * throws the student-facing sentence (a stop throws `TeamUploadStopped`). Once the reader tasks
 * are enqueued it calls `onEnqueued` (the route kicks the drain there) and watches the run: it
 * resolves `continued` when the student can start or the run waits in the background, `false`
 * when the run already ended; it throws for a run that failed or was stopped.
 */
export async function runTeamUpload(p: TeamUploadParams, onEnqueued: () => void): Promise<TeamUploadResult> {
  const { userId, jobId, subjectMain } = p;
  const language = teamLanguage(p.language);
  const en = language === "english";
  const steps = en ? CONCEPT_TEAM_UPLOAD_STEPS.en : CONCEPT_TEAM_UPLOAD_STEPS.de;
  const progress = p.onProgress ?? (() => {});
  const throwIfCancelled = p.throwIfCancelled ?? (async () => {});
  const clock = p.clock ?? REAL_CLOCK;
  const archive = p.archive ?? archiveMaterial;
  const removeArchived = p.deleteArchived ?? deleteFile;
  const touchJob = (data: Record<string, unknown>) => prisma.backgroundJob.update({ where: { id: jobId }, data })
    .then(() => {}, (e) => console.error(`[concept-team-upload] job ${jobId} not updated:`, e));
  const pushFailed = (text: string) => sendPushNotification({
    title: en ? "❌ Concept upload failed" : "❌ Konzept-Upload fehlgeschlagen",
    body: `${subjectMain}: ${text}`, tag: `concept-upload-error-${jobId}`, userId,
  }).catch(() => {});

  await touchJob({ status: "processing" });
  progress(1, intakeLine(p.intake, language));

  // ── in the request: archive, sources, run. A failure here stores nothing.
  let archivedUrls: string[] = [];
  let sourcesSaved = false;
  let runId: string;
  try {
    await throwIfCancelled();
    const appConfig = await prisma.appConfig.upsert({
      where: { userId }, update: {}, create: { userId, currentSemester: 1, modulePresets: "[]", language: "german" },
      select: { currentSemester: true },
    });
    const semester = p.project?.semester ?? appConfig.currentSemester;
    const archived = await archive({ userId, semester, subjectMain, subjectSub: p.subjectSub, files: p.intake.sources.map((s) => s.file), textContent: "", en });
    archivedUrls = archived.urls;
    if (archived.urls.length !== p.intake.sources.length) {
      throw new Error(`archive: ${archived.urls.length} of ${p.intake.sources.length} files stored`);
    }
    await throwIfCancelled();
    const profile = await prisma.conceptModuleProfile.findFirst({ where: { userId, semester, subjectMain }, orderBy: { teil: "asc" }, select: { moduleCode: true } });
    const moduleCode = profile?.moduleCode || moduleCodeOf(subjectMain);
    sourcesSaved = true;
    const saved = await saveSources(userId, { uploadId: jobId, semester, subjectMain },
      p.intake.sources.map((s, i) => ({ name: s.name, mimeType: s.mimeType, sha256: s.sha256, archiveUrl: archived.urls[i], extract: s.extract })));
    const caps = p.project ? await projectCapsFor(userId, p.project.minutes, p.intake.stats.contentPages)
      : await uploadCapsFor(userId, subjectMain, new Date(clock.now()), p.intake.stats.contentPages);
    // Beside the readers: one transcriber call per file for its picture-body and [P9h5] large-figure pages (none without).
    const transcribers = planTranscribeTasks(jobId, saved.map((s, i) => ({ sourceId: s.sourceId, pages: transcriberPagesOf(p.intake.sources[i]?.extract.pages ?? []) })));
    // Before the readers (they wait for it): one goal reader call for the lecturer's own objectives and check questions —
    // none while `CONCEPT_POLICY.examCues` is off (this copy): the readers start at once, without LECTURER_GOALS.
    const goals = CONCEPT_POLICY.examCues.on
      ? planGoalsTask(jobId, saved.map((s, i) => ({ sourceId: s.sourceId, pageCount: s.pageCount, name: p.intake.sources[i]?.name }))) : null;
    const title = p.subjectSub.trim() || p.intake.sources[0]?.name.replace(/\.[a-z0-9]{2,5}$/i, "") || subjectMain;
    await throwIfCancelled();
    // [P9h5, X15 c] The call cap counts the larger of the text and the content pages (picture-body pages too;
    // `concept-team-runs.ts › runCapPages`): run 11's 31 text of 49 content pages needed 53 calls in prod's shape.
    const { run } = await createRun({
      userId, kind: "upload", jobId, label: `${subjectMain} · ${title}`, subjectMain, language, textPages: p.intake.stats.textPages,
      capPages: p.intake.stats.contentPages, extraCalls: goals ? 1 : 0,
      input: {
        uploadId: jobId, ...caps, semester, moduleCode, subjectSub: p.subjectSub, lectureTitle: p.subjectSub.trim(),
        sourceMaterialContent: archived.content, ...(p.project ? { project: p.project.id } : {}),
      },
    }, [...afterGoals(uploadStart({ uploadId: jobId, sources: saved.map((s) => ({ sourceId: s.sourceId, pageCount: s.pageCount })) }), goals), ...transcribers], new Date(clock.now()));
    runId = run.id;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const stopped = error instanceof PipelineCancelledError;
    let removedUrls: string[] = [];
    if (sourcesSaved) {
      const removal = await failUploadBeforeK1(userId, jobId, stopped ? "cancelled" : "error", new Date(clock.now()), { error, removeFile: removeArchived })
        .catch((e) => { console.error("[concept-team-upload] cleanup failed:", e); return null; });
      removedUrls = removal?.archived ?? [];
    }
    // Archived objects no stored source names (a failure before or inside saveSources).
    await Promise.allSettled(archivedUrls.filter((url) => !removedUrls.includes(url)).map((url) => removeArchived(url)));
    await touchJob({ status: stopped ? "cancelled" : "error", error: error.message, completedAt: new Date(clock.now()) });
    if (stopped) throw new TeamUploadStopped(language, false);
    console.error("[concept-team-upload] upload failed before the run:", error);
    const message = en
      ? "The lecture could not be stored — nothing was charged. Please upload it again."
      : "Die Vorlesung ließ sich nicht speichern — es wurde nichts berechnet. Bitte lade sie erneut hoch.";
    await pushFailed(message);
    throw new Error(message, { cause: error });
  }

  onEnqueued();
  return watchUpload({ ...p, language, runId, steps, progress, throwIfCancelled, clock, removeArchived });
}

// §2 The stream's watch

interface WatchInput extends TeamUploadParams {
  language: "german" | "english";
  runId: string;
  steps: readonly string[];
  progress: (step: number, message: string) => void;
  throwIfCancelled: () => Promise<void>;
  clock: UploadWatchClock;
  removeArchived: (url: string) => Promise<void>;
}

/** What the watch reads of the run on each poll. */
interface UploadSnapshot {
  status: string;
  error: string | null;
  lectureIds: string[];
  units: { id: string; name: string; kern: boolean; cardRev: number; buildState: string; handle: string }[];
  facts: number;
  unitsWithFacts: number;
  byStatus: Record<string, number>;
  checked: number;
  firstPathOpen: number;
  itemsLive: number;
  active: number;
  open: number;
  parked: { reason: ParkReason; until: Date | null } | null;
}

const handleNo = (h: string) => Number(/\d+/.exec(h)?.[0] ?? 0);

async function snapshot(userId: string, uploadId: string, runId: string): Promise<UploadSnapshot | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { status: true, error: true } });
  if (!run) return null;
  const units = await prisma.concept.findMany({
    where: { userId, lane: "team", mergedIntoId: null, lecture: { uploadId } },
    select: { id: true, name: true, kern: true, cardRev: true, buildState: true, handle: true, lectureId: true },
  });
  const [byStatusRows, withFacts, checked, firstPathOpen, itemsLive, active, open, blocked, parked] = await Promise.all([
    prisma.conceptFact.groupBy({ by: ["status"], where: { userId, runId }, _count: { _all: true } }),
    prisma.conceptFact.groupBy({ by: ["conceptId"], where: { userId, runId, status: { in: STORED_FACT } } }),
    prisma.conceptFact.count({ where: { userId, runId, verifyTaskId: { not: null } } }),
    prisma.conceptTask.count({ where: { runId, status: { in: OPEN_TASK }, groupKey: { in: FIRST_PATH_GROUPS } } }),
    prisma.conceptItem.count({ where: { userId, runId, status: "live" } }),
    prisma.conceptTask.count({ where: { runId, status: { in: ["running", "reducing"] } } }),
    prisma.conceptTask.count({ where: { runId, status: { in: OPEN_TASK } } }),
    prisma.conceptTask.count({ where: { runId, status: "queued", depsPending: { gt: 0 } } }),
    prisma.conceptTask.findMany({ where: { runId, status: "parked" }, orderBy: { notBefore: "asc" }, select: { parkReason: true, notBefore: true } }),
  ]);
  const byStatus: Record<string, number> = {};
  for (const r of byStatusRows) byStatus[r.status] = r._count._all;
  const facts = STORED_FACT.reduce((s, k) => s + (byStatus[k] ?? 0), 0);
  return {
    status: run.status, error: run.error,
    lectureIds: [...new Set(units.map((u) => u.lectureId))],
    units: units.sort((a, b) => handleNo(a.handle) - handleNo(b.handle)),
    facts, unitsWithFacts: withFacts.length, byStatus, checked, firstPathOpen, itemsLive, active, open,
    // Parked = every task that could run is parked; a barrier waiting on its dependencies waits with them.
    parked: open > blocked && parked.length === open - blocked ? { reason: (parked[0].parkReason ?? "quota") as ParkReason, until: parked[0].notBefore } : null,
  };
}

/** The first date his new facts are due: the earliest planned day of the upload's memory rows. */
async function firstDue(userId: string, unitIds: readonly string[]): Promise<Date | null> {
  if (!unitIds.length) return null;
  const row = await prisma.conceptMemory.findFirst({
    where: { userId, conceptId: { in: [...unitIds] }, sweepOnly: false, nextReviewDate: { not: null } },
    orderBy: { nextReviewDate: "asc" }, select: { nextReviewDate: true },
  }).catch((err) => { console.error("[concept-team-upload] first due not read (line without it):", err); return null; });
  return row?.nextReviewDate ?? null;
}

/** A unit whose build has ended: its card committed, or nothing to build (empty, unbuilt). */
const unitSettled = (u: UploadSnapshot["units"][number]) => u.cardRev > 0 || u.buildState === "empty" || u.buildState === "unbuilt";

/** The step the snapshot has reached (the watch never goes back). */
function stepOf(s: UploadSnapshot): number {
  if (!s.units.length) return 1;
  const kern = s.units.filter((u) => u.kern);
  const cardsDone = kern.length ? kern.every(unitSettled) : s.units.every(unitSettled);
  if (cardsDone) return 5;
  if (s.checked > 0) return 4;
  if (s.facts + (s.byStatus.dropped ?? 0) > 0) return 3;
  return 2;
}

/** The step's line of detail (book §4.7 „Upload stream“). */
async function stepLine(step: number, s: UploadSnapshot, p: WatchInput): Promise<string> {
  const en = p.language === "english";
  switch (step) {
    case 1: return intakeLine(p.intake, p.language);
    case 2: {
      const kern = s.units.filter((u) => u.kern).length;
      return en
        ? `${n(s.units.length, "unit", "units")} · ${kern} core · ${n(s.lectureIds.length, "topic", "topics")}`
        : `${n(s.units.length, "Einheit", "Einheiten")} · ${kern} Kern · ${n(s.lectureIds.length, "Thema", "Themen")}`;
    }
    case 3: return en
      ? `Facts: ${s.facts} from ${s.unitsWithFacts} of ${s.units.length} units`
      : `Fakten: ${s.facts} aus ${s.unitsWithFacts} von ${s.units.length} Einheiten`;
    case 4: {
      const verified = s.byStatus.verified ?? 0, dropped = s.byStatus.dropped ?? 0, pending = s.byStatus.figure_pending ?? 0;
      return en
        ? `${verified} verified · ${dropped} dropped · ${pending} awaiting your confirmation`
        : `${verified} belegt · ${dropped} verworfen · ${pending} warten auf Bestätigung`;
    }
    default: {
      const cards = s.units.filter((u) => u.cardRev > 0).length;
      const due = await firstDue(p.userId, s.units.map((u) => u.id));
      const head = en ? n(cards, "card", "cards") : n(cards, "Karte", "Karten");
      if (!due) return head;
      return `${head} · ${en ? "first questions" : "erste Fragen"} ${firstDuePhrase(p.language, due, new Date(p.clock.now()))}`;
    }
  }
}

/** The done event's text, from the snapshot the stream ends on (null: no read succeeded). */
async function doneMessage(s: UploadSnapshot | null, p: WatchInput, continued: boolean): Promise<string> {
  if (!s?.units.length) {
    // The stream ends before K1 only while the run waits (parked or the stream's time is up).
    const head = s?.parked
      ? waitingText(s.parked.reason, s.parked.until, p.language)
      : p.language === "english" ? "The lecture is still being read" : "Die Vorlesung wird noch gelesen";
    return `${head}${continued ? ` ${backgroundTail(p.language)}` : ""}`;
  }
  const due = await firstDue(p.userId, s.units.map((u) => u.id));
  return teamUploadDoneMessage(p.language, {
    topics: s.lectureIds.length, concepts: s.units.length, kern: s.units.filter((u) => u.kern).map((u) => u.name), verified: s.byStatus.verified ?? 0,
  }, due ? firstDuePhrase(p.language, due, new Date(p.clock.now())) : null, continued);
}

/**
 * The watch (book §4.7): every `pollMs` it reads the run, moves the step forward with its line,
 * and ends at the earliest of — the run ended; the Kern cards committed and a first question live
 * (or no task of the upload's first path open); every open task parked for 5 minutes; the
 * stream's 15 minutes. A stop cancels the run and, before any verified fact, removes what the
 * upload stored. A failed read is no upload error (the run goes on): the next poll reads again.
 */
async function watchUpload(p: WatchInput): Promise<TeamUploadResult> {
  const { userId, jobId, runId, clock, language } = p;
  const en = language === "english";
  const started = clock.now();
  const limit = p.streamMs ?? CONCEPT_POLICY.team.uploadStreamMs;
  let step = 1;
  // `runTeamUpload` already sent step 1 with the intake line.
  let line = intakeLine(p.intake, language);
  let parkedSince: number | null = null;
  let idleSince: number | null = null;
  let last: UploadSnapshot | null = null;
  for (;;) {
    try {
      await p.throwIfCancelled();
    } catch (err) {
      if (!(err instanceof PipelineCancelledError)) throw err;
      const at = new Date(clock.now());
      await cancelRunTasks(runId, at);
      const kept = (await prisma.conceptFact.count({ where: { userId, runId, status: "verified" } })) > 0;
      if (!kept) await cancelUploadKnowledge(userId, jobId, at, { removeFile: p.removeArchived }).catch((e) => console.error("[concept-team-upload] stop cleanup failed:", e));
      await touchJobCompleted(jobId, "cancelled", at);
      throw new TeamUploadStopped(language, kept);
    }
    const s = await snapshot(userId, jobId, runId).catch((err) => {
      console.error(`[concept-team-upload] run ${runId} not read (next poll):`, err);
      return undefined;
    });
    if (s === null) {
      // The run is gone: its lectures were deleted (and the run with them) while it built.
      throw new Error(en ? "The lecture was deleted while it was being built." : "Die Vorlesung wurde gelöscht, während sie gebaut wurde.");
    }
    const now = clock.now();
    if (s === undefined) {
      if (now - started >= limit) return { runId, continued: true, message: await doneMessage(last, p, true), lectureIds: last?.lectureIds ?? [] };
      await clock.sleep(p.pollMs ?? TEAM_UPLOAD_POLL_MS);
      continue;
    }
    last = s;

    if (s.status === "failed") {
      const reason = taskErrorText(s.error ?? TEAM_TASK_ERRORS.runFailed, language) ?? "";
      throw new Error(en
        ? `The lecture could not be read (${reason}). Nothing was saved — please upload it again.`
        : `Die Vorlesung ließ sich nicht auswerten (${reason}). Es wurde nichts gespeichert — bitte lade sie erneut hoch.`);
    }
    if (s.status === "cancelled") throw new TeamUploadStopped(language, (s.byStatus.verified ?? 0) > 0);

    const reached = Math.max(step, stepOf(s));
    let next = await stepLine(reached, s, p);
    idleSince = s.active > 0 || s.parked ? null : idleSince ?? now;
    if (s.parked) next = waitingText(s.parked.reason, s.parked.until, language);
    else if (idleSince !== null && now - idleSince >= TEAM_UPLOAD_QUEUED_MS && s.open > 0) next = queuedMessage(language, null, p.steps[reached - 1]);
    if (reached !== step || next !== line) {
      step = reached;
      line = next;
      p.progress(step, line);
    }

    if (s.status === "done" || s.status === "degraded") {
      return { runId, continued: false, message: await doneMessage(s, p, false), lectureIds: s.lectureIds };
    }
    const kern = s.units.filter((u) => u.kern);
    const cardsDone = s.units.length > 0 && (kern.length ? kern.every(unitSettled) : s.units.every(unitSettled));
    if (cardsDone && (s.itemsLive > 0 || s.firstPathOpen === 0)) {
      return { runId, continued: true, message: await doneMessage(s, p, true), lectureIds: s.lectureIds };
    }
    parkedSince = s.parked ? parkedSince ?? now : null;
    if ((parkedSince !== null && now - parkedSince >= TEAM_UPLOAD_PARKED_MS) || now - started >= limit) {
      return { runId, continued: true, message: await doneMessage(s, p, true), lectureIds: s.lectureIds };
    }
    await clock.sleep(p.pollMs ?? TEAM_UPLOAD_POLL_MS);
  }
}

async function touchJobCompleted(jobId: string, status: string, at: Date): Promise<void> {
  await prisma.backgroundJob.updateMany({ where: { id: jobId, status: { in: ["pending", "processing"] } }, data: { status, completedAt: at } })
    .catch((e) => console.error(`[concept-team-upload] job ${jobId} not closed:`, e));
}

// §3 Lines and messages

/** „— der Rest läuft im Hintergrund weiter“ (Appendix A, upload). */
function backgroundTail(language: string): string {
  return language === "english" ? "— the rest continues in the background" : "— der Rest läuft im Hintergrund weiter";
}

/**
 * The done event's text (book §4.7): „2 Themen erkannt · 14 Konzepte, Kern: Varianz,
 * Standardabweichung · 31 belegte Fakten — Fragen folgen nach und nach, fällig ab Samstag, 26.9.
 * — der Rest läuft im Hintergrund weiter“. The topics part only for more than one topic, the
 * Kern part only with a Kern (names from K1, in handle order), the due part only once a memory
 * row is planned (`due` = `firstDuePhrase`), the tail only while the run continues.
 */
export function teamUploadDoneMessage(
  language: string, c: { topics: number; concepts: number; kern: readonly string[]; verified: number }, due: string | null, continued: boolean,
): string {
  const en = language === "english";
  const topics = c.topics > 1 ? (en ? `${c.topics} topics found · ` : `${c.topics} Themen erkannt · `) : "";
  const concepts = en ? n(c.concepts, "concept", "concepts") : n(c.concepts, "Konzept", "Konzepte");
  const kern = c.kern.length ? `, ${en ? "core" : "Kern"}: ${c.kern.join(", ")}` : "";
  const facts = en ? n(c.verified, "verified fact", "verified facts") : n(c.verified, "belegter Fakt", "belegte Fakten");
  const follow = en ? "questions follow step by step" : "Fragen folgen nach und nach";
  const head = `${topics}${concepts}${kern} · ${facts} — ${follow}${due ? `, ${due}` : ""}`;
  return continued ? `${head} ${backgroundTail(language)}` : head;
}

// §4 The stream

/** One NDJSON event of the team upload stream (`src/lib/jobs/ndjson-stream.ts › NdjsonEvent`). */
export type TeamUploadEvent = "job" | "progress" | "done" | "error";

/**
 * The team upload's NDJSON stream (book §4.7, D23): `job{jobId, engine: "team", runId}` first
 * (the tray task stores the engine, UploadTab labels the team's steps), then `progress{step,
 * message}` per step, and `done{success, message, continued, runId}` — or `error{message,
 * cancelled?}` when the upload failed before K1, its run failed or he stopped it. Never throws;
 * resolves the result, or null after an error event.
 */
export async function streamTeamUpload(
  p: Omit<TeamUploadParams, "onProgress">, send: (event: TeamUploadEvent, data: Record<string, unknown>) => void, onEnqueued: () => void,
): Promise<TeamUploadResult | null> {
  send("job", { jobId: p.jobId, engine: "team", runId: p.jobId });
  try {
    const result = await runTeamUpload({ ...p, onProgress: (step, message) => send("progress", { step, message }) }, onEnqueued);
    send("done", { success: true, message: result.message, continued: result.continued, runId: result.runId });
    return result;
  } catch (err) {
    if (err instanceof PipelineCancelledError) {
      console.log(`[concept-team-upload] stopped by the user (job ${p.jobId}).`);
      send("error", { message: err.message, cancelled: true });
      return null;
    }
    const error = err instanceof Error ? err : new Error(String(err));
    console.error("[concept-team-upload] upload error:", error.cause ?? error);
    send("error", { message: error.message });
    return null;
  }
}
