/**
 * An Übungsblatt with its Musterlösung under the team engine (book §4.6 „sheet“, §4.7, §6.1, §6.7; D35, D41, D46, D60):
 * what runs inside POST /api/concepts/sheet.
 *
 *   1. before any spend (`prepareSheet`): the form, the module, its known procedures, the same bytes twice, the same
 *      sheet already there, the page intake ONE file a call (a Musterlösung that reprints its tasks is no duplicate,
 *      SK-02), both files' pages together — each refusal a sentence in the request's language;
 *   2. the run (`runTeamSheet`): the sheet's stale copies go, both files are archived and stored as ConceptSource rows
 *      (kinds "sheet" / "solution", uploadId = the job id = the run id; no lecture), the run of kind "sheet" starts
 *      with its intake and ONE `author_procedure` task (`concept-team-dag.ts › sheetStart`), then `onEnqueued` (the
 *      route kicks, D41); a failure before that stores nothing;
 *   3. the watch (every 2 s): step 2 while the author writes, 3 and 4 from `ConceptRun.summary.sheet`, then the end —
 *      the done line with every skipped task's reason, a sheet that built nothing (its files removed, SK-23), the
 *      error of a failed author or a missing or failed summary (removed, SK-06), 15 minutes (`continued`), his stop;
 *   4. the NDJSON events (`streamTeamSheet`), so the route stays thin.
 *
 * No model call, no prompt text; every line is code-built, never a stored error (SEC-03).
 *
 * SECTIONS (grep "^// §"): §1 Texts · §2 Before any spend · §3 The run · §4 The watch · §5 The stream
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { deleteFile } from "@/lib/platform/blob-storage";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { SOURCE_REFUSAL_TEXT } from "@/lib/concepts/concept-error-text";
import type { SourceRefusalCode } from "@/lib/concepts/concept-page-model";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { sheetStart } from "@/lib/concepts/concept-team-dag";
import { cancelRunTasks, createRun } from "@/lib/concepts/concept-team-runs";
import type { SheetRunSummary } from "@/lib/concepts/concept-team-types";
import { waitingText } from "@/lib/concepts/concept-team-view";
import { saveSources } from "@/lib/concepts/concept-knowledge-store";
import {
  knownProcedures, sheetBuiltLine, sheetCopies, sheetDoneMessage, sheetFoundLine, sheetModule, sheetReadLine, sheetRunItems, sheetRunState,
  type KnownProcedure, type SheetModule, type SheetRunState,
} from "@/lib/concepts/concept-sheet-store";
import { cancelUploadKnowledge } from "@/lib/concepts/concept-upload-store";
import { archiveMaterial, firstDuePhrase } from "@/lib/quiz/concept-upload";
import { TeamUploadRefusal, teamLanguage, teamUploadIntake, teamUploadRefusal, type TeamUploadSource } from "@/lib/quiz/concept-team-intake";
import type { QuizGenerationFile } from "@/lib/quiz/quiz-generator";

// §1 Texts

type Text = { readonly de: string; readonly en: string };
const t = (x: Text, language: string) => (language === "english" ? x.en : x.de);

/** The BackgroundJob type of an Übungsblatt (its id is the run's); no polite-yield type, so its tasks never wait for it. */
export const TEAM_SHEET_JOB_TYPE = "concept_team_sheet";
/** The watch reads the run this often. */
export const TEAM_SHEET_POLL_MS = 2_000;
/** One file at most (the upload route's bound), by its size before a byte is read. */
export const SHEET_FILE_MAX_BYTES = 25 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Which file a sentence is about (the form's field names). */
export type SheetFileRole = "sheet" | "solution";
const ROLES: readonly SheetFileRole[] = ["sheet", "solution"];
const PREFIX: Record<SheetFileRole, Text> = { sheet: { de: "Übungsblatt: ", en: "Exercise sheet: " }, solution: { de: "Musterlösung: ", en: "Model solution: " } };

/** A refused file as a sheet says it: the shared sentences, never „Vorlesung“ (SK-22). */
export const SHEET_REFUSAL_TEXT: Readonly<Record<SourceRefusalCode, Text>> = {
  ...SOURCE_REFUSAL_TEXT,
  empty: { de: "In dieser Datei steht kein Text — bitte als PDF mit Text hochladen.", en: "This file contains no text — please upload it as a PDF with text." },
};

/** „Übungsblatt: …“ / „Musterlösung: …“ for a file the page intake refused. */
export function sheetRefusal(err: TeamUploadRefusal, which: SheetFileRole, language: string): string {
  return `${t(PREFIX[which], language)}${t(SHEET_REFUSAL_TEXT[err.refusal.code], language)}`;
}

/** Every other sentence of the request and the stream (spec J, K). */
export const SHEET_TEXT = {
  module: { de: "Das Modul fehlt — bitte über die Modulkarte hinzufügen.", en: "The module is missing — please add it from the module card." },
  files: { de: "Bitte Übungsblatt und Musterlösung wählen — je eine PDF- oder Word-Datei.", en: "Please choose the exercise sheet and its model solution — one PDF or Word file each." },
  emptyFile: { de: "Die Datei ist leer.", en: "The file is empty." },
  tooLarge: { de: "Die Datei ist größer als 25 MB.", en: "The file is larger than 25 MB." },
  noModule: { de: "Dieses Modul gibt es in deiner Bibliothek nicht.", en: "This module is not in your library." },
  noProcedure: {
    de: "Für dieses Modul gibt es noch kein Rechenverfahren aus deinen Vorlesungen — lade zuerst die Vorlesung hoch.",
    en: "This module has no calculation procedure from your lectures yet — upload the lecture first.",
  },
  sameFile: { de: "Übungsblatt und Musterlösung sind dieselbe Datei.", en: "The exercise sheet and the model solution are the same file." },
  exists: { de: "Dieses Übungsblatt ist schon in deiner Bibliothek.", en: "This exercise sheet is already in your library." },
  notStarted: { de: "Das Übungsblatt ließ sich nicht starten — bitte versuche es nochmal.", en: "The exercise sheet could not be started — please try again." },
  notStored: { de: "Das Übungsblatt ließ sich nicht speichern — es wurde nichts berechnet. Bitte lade es erneut hoch.", en: "The exercise sheet could not be stored — nothing was charged. Please upload it again." },
  writing: { de: "Aufgaben werden aus der Musterlösung geschrieben …", en: "Writing the tasks from the model solution …" },
  stillWriting: { de: "Die Aufgaben werden noch geschrieben", en: "The tasks are still being written" },
  tail: { de: "— der Rest läuft im Hintergrund weiter", en: "— the rest continues in the background" },
  failed: { de: "Das Übungsblatt ließ sich nicht auswerten — nichts gespeichert. Bitte versuche es nochmal.", en: "The exercise sheet could not be evaluated — nothing was saved. Please try again." },
  partial: { de: "Das Übungsblatt ließ sich nicht ganz auswerten — die gebauten Rechenaufgaben bleiben.", en: "The exercise sheet could not be fully evaluated — the calculation items built so far are kept." },
  stopped: { de: "Gestoppt — nichts gespeichert.", en: "Stopped — nothing was saved." },
  stoppedKept: { de: "Gestoppt — die gebauten Rechenaufgaben bleiben.", en: "Stopped — the calculation items built so far are kept." },
} as const;

/** 413: both files together have more than `procedure.sheetPages` pages. */
export function tooManyPagesText(pages: number, language: string): string {
  const max = CONCEPT_POLICY.procedure.sheetPages;
  return language === "english"
    ? `The exercise sheet and model solution have ${pages} pages together — at most ${max} fit.`
    : `Übungsblatt und Musterlösung haben zusammen ${pages} Seiten — höchstens ${max} gehen.`;
}

const baseName = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, "").trim() || name;
/** The archive folder and the job's label: „Übungsblatt {name}“ (without the extension). */
export const sheetTitle = (name: string, language: string) => `${language === "english" ? "Exercise sheet" : "Übungsblatt"} ${baseName(name)}`;

// §2 Before any spend

/** A form file read into memory: base64 (no temp file; `path` is its name, nothing reads it) and the bytes' sha256. */
export type SheetFile = QuizGenerationFile & { name: string; sha256: string };
export type SheetFormRead =
  | { ok: true; semester: number; subjectMain: string; sheet: SheetFile; solution: SheetFile }
  | { ok: false; status: 400 | 413 | 415; error: string };

/** The language the form names (`language`), as the team reads it. */
export function sheetLanguage(form: FormData | null): "german" | "english" {
  const raw = form?.get("language");
  return teamLanguage(typeof raw === "string" ? raw : null);
}

/** PDF or Word by name or type: the team intake's one rule (`concept-team-intake.ts › teamUploadRefusal`, D46). */
const isSheetFormat = (f: File) => teamUploadRefusal([{ name: f.name, mimeType: f.type }], "") === null;
async function readFormFile(f: File, which: SheetFileRole): Promise<SheetFile> {
  const bytes = Buffer.from(await f.arrayBuffer());
  const name = f.name || (which === "sheet" ? "Übungsblatt.pdf" : "Musterlösung.pdf");
  const mimeType = f.type || (/\.docx$/i.test(name) ? DOCX_MIME : "application/pdf");
  return { name, path: name, mimeType, base64: bytes.toString("base64"), sha256: createHash("sha256").update(bytes).digest("hex") };
}

/**
 * The form: the card's `semester` (a whole number 1–99) and `subjectMain` (as stored: non-blank, ≤ 200 characters),
 * else 400; exactly one non-empty file each under `sheet` and `solution` (400), ≤ 25 MB by its size (413), PDF or
 * Word by name or type (415, D46; the bytes decide the rest in the intake). Then both are read: base64 and sha256.
 */
export async function readSheetForm(form: FormData | null, language: string): Promise<SheetFormRead> {
  const refuse = (status: 400 | 413 | 415, error: string) => ({ ok: false as const, status, error });
  const pre = (which: SheetFileRole) => t(PREFIX[which], language);
  const rawSemester = form?.get("semester");
  const semester = typeof rawSemester === "string" && /^\d{1,2}$/.test(rawSemester.trim()) ? Number(rawSemester.trim()) : 0;
  const rawSubject = form?.get("subjectMain");
  const subjectMain = typeof rawSubject === "string" && rawSubject.trim() && rawSubject.length <= 200 ? rawSubject : null;
  if (!form || semester < 1 || subjectMain === null) return refuse(400, t(SHEET_TEXT.module, language));
  const files = {} as Record<SheetFileRole, File>;
  for (const which of ROLES) {
    const all = form.getAll(which);
    const first = all[0];
    if (all.length !== 1 || !first || typeof first === "string") return refuse(400, t(SHEET_TEXT.files, language));
    if (first.size === 0) return refuse(400, `${pre(which)}${t(SHEET_TEXT.emptyFile, language)}`);
    files[which] = first;
  }
  for (const which of ROLES) if (files[which].size > SHEET_FILE_MAX_BYTES) return refuse(413, `${pre(which)}${t(SHEET_TEXT.tooLarge, language)}`);
  for (const which of ROLES) if (!isSheetFormat(files[which])) return refuse(415, `${pre(which)}${t(SHEET_REFUSAL_TEXT.format, language)}`);
  return { ok: true, semester, subjectMain, sheet: await readFormFile(files.sheet, "sheet"), solution: await readFormFile(files.solution, "solution") };
}

/** What a sheet's run starts from: its module, the procedures its tasks may map onto, both files read. */
export interface SheetPlan { module: SheetModule; procedures: KnownProcedure[]; sheet: TeamUploadSource; solution: TeamUploadSource }
export type SheetRefused = { ok: false; status: 400 | 404 | 409 | 413 | 415 | 422; error: string };
export type PreparedSheet = { ok: true } & SheetPlan;

/**
 * Every refusal before any spend, in spec J's order after the route's gate: the form (400 / 413 / 415) → 404 no
 * lecture of his in the module → 409 no known procedure → 422 the same bytes twice → 409 the same sheet while its run
 * builds or once it built an item → the page intake of each file (415 / 422, prefixed, a sheet sentence) → 413 more
 * than `procedure.sheetPages` pages together. Throws only for an unexpected failure (the route's 500).
 */
export async function prepareSheet(userId: string, form: FormData | null, language: string): Promise<SheetRefused | PreparedSheet> {
  const lang = teamLanguage(language);
  const refuse = (status: SheetRefused["status"], error: string): SheetRefused => ({ ok: false, status, error });
  const read = await readSheetForm(form, lang);
  if (!read.ok) return read;
  const mod = await sheetModule(userId, read.semester, read.subjectMain);
  if (!mod) return refuse(404, t(SHEET_TEXT.noModule, lang));
  const procedures = await knownProcedures(userId, mod.semester, mod.subjectMain);
  if (!procedures.length) return refuse(409, t(SHEET_TEXT.noProcedure, lang));
  if (read.sheet.sha256 === read.solution.sha256) return refuse(422, t(SHEET_TEXT.sameFile, lang));
  if ((await sheetCopies(userId, mod.semester, mod.subjectMain, read.sheet.sha256)).exists) return refuse(409, t(SHEET_TEXT.exists, lang));
  const sources = {} as Record<SheetFileRole, TeamUploadSource>;
  for (const which of ROLES) {
    try {
      const intake = await teamUploadIntake([read[which]], "", lang);   // one file: no trigram duplicate rule (SK-02)
      if (!intake.sources[0]) throw new Error(`the intake kept no source of ${read[which].name}`);
      sources[which] = intake.sources[0];
    } catch (err) {
      if (err instanceof TeamUploadRefusal) return refuse(err.status, sheetRefusal(err, which, lang));
      throw err;
    }
  }
  const pages = sources.sheet.extract.pageCount + sources.solution.extract.pageCount;
  if (pages > CONCEPT_POLICY.procedure.sheetPages) return refuse(413, tooManyPagesText(pages, lang));
  return { ok: true, module: mod, procedures, sheet: sources.sheet, solution: sources.solution };
}

/** The sheet's BackgroundJob (pending; the stop button's rendezvous, its id the run's). Throws: the route's 500. */
export async function createSheetJob(userId: string, plan: Pick<SheetPlan, "module" | "sheet">, language: string): Promise<string> {
  const job = await prisma.backgroundJob.create({
    data: { type: TEAM_SHEET_JOB_TYPE, status: "pending", userId, subjectMain: plan.module.subjectMain, subjectSub: sheetTitle(plan.sheet.name, language) },
    select: { id: true },
  });
  return job.id;
}

// §3 The run

type ArchiveInput = Parameters<typeof archiveMaterial>[0];
/** A clock the watch polls on (suites pass their own). */
export interface SheetWatchClock { now(): number; sleep(ms: number): Promise<void> }
const REAL_CLOCK: SheetWatchClock = { now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

export interface TeamSheetParams extends SheetPlan {
  userId: string;
  /** The `concept_team_sheet` BackgroundJob: its id is the run's and both sources' uploadId. */
  jobId: string;
  language?: string;
  onProgress?: (step: number, message: string) => void;
  /** The tray's stop (the job's `cancelRequested`). */
  throwIfCancelled?: () => Promise<void>;
  /** Suites: the archive (default `archiveMaterial`), its delete, the watch's clock and limits. */
  archive?: (a: ArchiveInput) => Promise<{ content: string; urls: string[] }>;
  deleteArchived?: (url: string) => Promise<void>;
  clock?: SheetWatchClock;
  pollMs?: number;
  streamMs?: number;
}

export interface TeamSheetResult {
  runId: string;
  /** The stream closed while the run goes on in the background. */
  continued: boolean;
  /** The done event's text. */
  message: string;
  summary: SheetRunSummary | null;
}

/** A failure he reads: `message` is always a sentence of this file, never a stored or raw error (SEC-03). */
export class TeamSheetError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "TeamSheetError";
  }
}

/** His stop (or a queue stop) reached the sheet. `kept`: the run had an item, so what was built stays. */
export class TeamSheetStopped extends PipelineCancelledError {
  readonly kept: boolean;
  constructor(language: string, kept: boolean) {
    super(language);
    this.message = t(kept ? SHEET_TEXT.stoppedKept : SHEET_TEXT.stopped, language);
    this.kept = kept;
  }
}

async function touchJob(jobId: string, data: Record<string, unknown>, open = false): Promise<void> {
  await prisma.backgroundJob.updateMany({ where: { id: jobId, ...(open ? { status: { in: ["pending", "processing"] } } : {}) }, data })
    .catch((e) => console.error(`[concept-team-sheet] job ${jobId} not updated:`, e));
}
/** A sheet's sources with their pages and every archived file they name go (`cancelUploadKnowledge`, which also stops
 *  its run's waiting tasks); never an item. The URLs removed. */
async function removeSheet(userId: string, uploadId: string, at: Date, removeFile: (url: string) => Promise<void>): Promise<string[]> {
  const removal = await cancelUploadKnowledge(userId, uploadId, at, { removeFile }).catch((e) => {
    console.error(`[concept-team-sheet] cleanup of ${uploadId} failed:`, e);
    return null;
  });
  return removal?.archived ?? [];
}

/**
 * One Übungsblatt from its read files to the stream's end. Before the run exists a failure stores nothing (a run row
 * the create left is closed, sources and archived files go, the job ends `error`) and throws the sentence; a stop
 * throws `TeamSheetStopped`. The sheet's stale copies go first; a copy that builds again by now (a second request)
 * refuses as the request does. Then `onEnqueued` (the route kicks the drain) and the watch.
 */
export async function runTeamSheet(p: TeamSheetParams, onEnqueued: () => void): Promise<TeamSheetResult> {
  const { userId, jobId, module: mod, sheet, solution } = p;
  const language = teamLanguage(p.language);
  const progress = p.onProgress ?? (() => {});
  const throwIfCancelled = p.throwIfCancelled ?? (async () => {});
  const clock = p.clock ?? REAL_CLOCK;
  const archive = p.archive ?? archiveMaterial;
  const removeArchived = p.deleteArchived ?? deleteFile;
  const at = () => new Date(clock.now());

  await touchJob(jobId, { status: "processing" });
  progress(1, sheetReadLine(sheet.extract.pageCount, solution.extract.pageCount, language));

  let archivedUrls: string[] = [];
  let sourcesSaved = false;
  try {
    await throwIfCancelled();
    const copies = await sheetCopies(userId, mod.semester, mod.subjectMain, sheet.sha256);
    if (copies.exists) throw new TeamSheetError(t(SHEET_TEXT.exists, language));
    for (const stale of copies.stale) await removeSheet(userId, stale, at(), removeArchived);
    const archived = await archive({
      userId, semester: mod.semester, subjectMain: mod.subjectMain, subjectSub: sheetTitle(sheet.name, language),
      files: [sheet.file, solution.file], textContent: "", en: language === "english",
    });
    archivedUrls = archived.urls;
    if (archived.urls.length !== 2) throw new Error(`archive: ${archived.urls.length} of 2 files stored`);
    await throwIfCancelled();
    sourcesSaved = true;
    const saved = await saveSources(userId, { uploadId: jobId, semester: mod.semester, subjectMain: mod.subjectMain }, [
      { name: sheet.name, mimeType: sheet.mimeType, sha256: sheet.sha256, archiveUrl: archived.urls[0], extract: sheet.extract, kind: "sheet" },
      { name: solution.name, mimeType: solution.mimeType, sha256: solution.sha256, archiveUrl: archived.urls[1], extract: solution.extract, kind: "solution" },
    ]);
    await throwIfCancelled();
    await createRun({
      userId, kind: "sheet", jobId, label: `${mod.subjectMain} · ${baseName(sheet.name)}`, subjectMain: mod.subjectMain, language,
      textPages: sheet.extract.stats.textPages + solution.extract.stats.textPages,
      input: { uploadId: jobId, semester: mod.semester, subjectMain: mod.subjectMain, moduleCode: mod.moduleCode, sheetName: sheet.name, solutionName: solution.name },
    }, sheetStart({
      sheetSourceId: saved[0].sourceId, solutionSourceId: saved[1].sourceId, moduleCode: mod.moduleCode,
      procedureIds: p.procedures.map((x) => x.conceptId), limit: CONCEPT_POLICY.procedure.sheetTasks,
    }), at());
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const stopped = error instanceof PipelineCancelledError;
    const now = at();
    if (await prisma.conceptRun.findUnique({ where: { id: jobId }, select: { id: true } }).catch(() => null)) {
      await cancelRunTasks(jobId, now).catch((e) => console.error("[concept-team-sheet] run not closed:", e));
    }
    const removed = sourcesSaved ? await removeSheet(userId, jobId, now, removeArchived) : [];
    // Archived objects no stored source names (a failure before or inside saveSources).
    await Promise.allSettled(archivedUrls.filter((url) => !removed.includes(url)).map((url) => removeArchived(url)));
    const message = error instanceof TeamSheetError ? error.message : t(SHEET_TEXT.notStored, language);
    await touchJob(jobId, { status: stopped ? "cancelled" : "error", error: stopped ? null : message, completedAt: now });
    if (stopped) throw new TeamSheetStopped(language, false);
    console.error("[concept-team-sheet] the sheet failed before its run:", error);
    throw error instanceof TeamSheetError ? error : new TeamSheetError(message, error);
  }

  onEnqueued();
  return watchSheet({ ...p, language, throwIfCancelled, clock, removeArchived, progress });
}

// §4 The watch

interface WatchInput extends TeamSheetParams {
  language: "german" | "english";
  throwIfCancelled: () => Promise<void>;
  clock: SheetWatchClock;
  removeArchived: (url: string) => Promise<void>;
  progress: (step: number, message: string) => void;
}
const TERMINAL = ["done", "degraded", "failed", "cancelled"];

/** His stop, or the run stopped from the queue: its waiting tasks cancelled; without an item of the run its sources
 *  and archive go („Gestoppt — nichts gespeichert.“), else what was built stays. */
async function stopSheet(p: WatchInput, cancelRun: boolean): Promise<never> {
  const at = new Date(p.clock.now());
  if (cancelRun) await cancelRunTasks(p.jobId, at);
  const kept = (await sheetRunItems(p.userId, p.jobId)) > 0;
  if (!kept) await removeSheet(p.userId, p.jobId, at, p.removeArchived);
  await touchJob(p.jobId, { status: "cancelled", completedAt: at }, true);
  throw new TeamSheetStopped(p.language, kept);
}

/** A failed author, or no summary or a failed one (SK-06): the error and the job `error`; the sources and archive go
 *  while the run has no item (a reducer that failed half-way keeps what it built: the „partial“ line). */
async function failSheet(p: WatchInput): Promise<never> {
  const at = new Date(p.clock.now());
  const kept = (await sheetRunItems(p.userId, p.jobId)) > 0;
  if (!kept) await removeSheet(p.userId, p.jobId, at, p.removeArchived);
  const message = t(kept ? SHEET_TEXT.partial : SHEET_TEXT.failed, p.language);
  await touchJob(p.jobId, { status: "error", error: message, completedAt: at });
  throw new TeamSheetError(message);
}

/**
 * Every `pollMs` (spec K): his stop first; then the steps in order — 2 while the author writes (its wait while
 * parked), 3 and 4 from the summary — and the end at the earliest of: the run ended (the done line; a sheet that built
 * nothing removed; the error), `streamMs` (`continued`). A failed read waits for the next poll.
 */
async function watchSheet(p: WatchInput): Promise<TeamSheetResult> {
  const { jobId: runId, clock, language } = p;
  const started = clock.now();
  const limit = p.streamMs ?? CONCEPT_POLICY.team.uploadStreamMs;
  let step = 1;
  let line = "";
  let last: SheetRunState | null = null;
  for (;;) {
    try {
      await p.throwIfCancelled();
    } catch (err) {
      if (!(err instanceof PipelineCancelledError)) throw err;
      return stopSheet(p, true);
    }
    const read = await sheetRunState(runId).catch((err) => {
      console.error(`[concept-team-sheet] run ${runId} not read (next poll):`, err);
      return undefined;
    });
    if (read === null) return failSheet(p);   // the run is gone
    if (read) {
      const s = (last = read);
      if (s.status === "cancelled") return stopSheet(p, false);
      const summary = s.summary && !s.summary.failed ? s.summary : null;
      const target = summary ? (summary.items + summary.kept > 0 ? 4 : 3) : 2;
      const lineOf = (k: number): string => {
        if (k === 2 || !summary) return s.parked ? waitingText(s.parked.reason, s.parked.until, language) : t(SHEET_TEXT.writing, language);
        const due = summary.firstDue && Number.isFinite(Date.parse(summary.firstDue)) ? firstDuePhrase(language, new Date(summary.firstDue), new Date(clock.now())) : null;
        return k === 3 ? sheetFoundLine(summary, language) : sheetBuiltLine(summary, language, due);
      };
      // Every step in order (a fast run still shows 2 before 3 and 4); step 2's line follows a park.
      for (let k = step + 1; k <= target; k++) p.progress((step = k), (line = lineOf(k)));
      if (step === 2 && lineOf(2) !== line) p.progress(2, (line = lineOf(2)));

      if (TERMINAL.includes(s.status)) {
        if (s.status === "failed" || !summary || s.authorFailed) return failSheet(p);
        if (summary.items + summary.kept === 0) await removeSheet(p.userId, runId, new Date(clock.now()), p.removeArchived);
        return { runId, continued: false, message: sheetDoneMessage(summary, language), summary };
      }
    }
    if (clock.now() - started >= limit) {
      const summary = last?.summary && !last.summary.failed ? last.summary : null;
      const head = summary ? sheetDoneMessage(summary, language)
        : last?.parked ? waitingText(last.parked.reason, last.parked.until, language) : t(SHEET_TEXT.stillWriting, language);
      return { runId, continued: true, message: `${head} ${t(SHEET_TEXT.tail, language)}`, summary };
    }
    await clock.sleep(p.pollMs ?? TEAM_SHEET_POLL_MS);
  }
}

// §5 The stream

/** One NDJSON event of the sheet stream (`src/lib/jobs/ndjson-stream.ts › NdjsonEvent`). */
export type TeamSheetEvent = "job" | "progress" | "done" | "error";

/**
 * The sheet's NDJSON stream (book §4.7, spec J): `job{jobId, engine: "team", runId}`, `progress{step, message}` per step
 * (1 read · 2 writing · 3 found · 4 built), then `done{success, continued, runId, message}` or `error{message,
 * cancelled?}`. Never throws: the result, or null after an error event, whose message is a sentence of this file.
 */
export async function streamTeamSheet(
  p: Omit<TeamSheetParams, "onProgress">, send: (event: TeamSheetEvent, data: Record<string, unknown>) => void, onEnqueued: () => void,
): Promise<TeamSheetResult | null> {
  send("job", { jobId: p.jobId, engine: "team", runId: p.jobId });
  try {
    const result = await runTeamSheet({ ...p, onProgress: (step, message) => send("progress", { step, message }) }, onEnqueued);
    send("done", { success: true, continued: result.continued, runId: result.runId, message: result.message });
    return result;
  } catch (err) {
    if (err instanceof PipelineCancelledError) {
      console.log(`[concept-team-sheet] stopped by the user (job ${p.jobId}).`);
      send("error", { message: err.message, cancelled: true });
      return null;
    }
    console.error("[concept-team-sheet] sheet error:", err instanceof TeamSheetError ? err.cause ?? err.message : err);
    send("error", { message: err instanceof TeamSheetError ? err.message : t(SHEET_TEXT.failed, teamLanguage(p.language)) });
    return null;
  }
}
