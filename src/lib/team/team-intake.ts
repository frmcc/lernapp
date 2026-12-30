// The code role `intake` (book §4.4 code roles, §4.6 „upload“, „import“ and „sheet“): an upload's re-check of the sources
// its request stored, the start of a Nachbauen (P11) — a ladder upload's archived originals read again, its topic lectures
// claimed, its sources and the import day's caps stored, its backfill readers enqueued — and [P14] an Übungsblatt's re-check
// of its sheet and Musterlösung. Split from `team-code-roles.ts` along the size cap (P11). Suites: teamupload, teamimport,
// conceptprocedure.
// SECTIONS (grep "^// §"):
//   §1 intake (upload mode) · §2 import mode · §3 sheet mode
import { prisma } from "@/lib/db";
import { downloadFile } from "@/lib/platform/blob-storage";
import { PRIORITY_CLASS, teamRunCap } from "@/lib/concepts/concept-team-contract";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, TaskRecord } from "@/lib/concepts/concept-team-types";
import { uploadStart } from "@/lib/concepts/concept-team-dag";
import { cancelWaitingTasks, parseJson } from "@/lib/concepts/concept-team-queue";
import { runCapPages, settleRun } from "@/lib/concepts/concept-team-runs";
import { planTranscribeTasks } from "@/lib/concepts/concept-transcribe";
import { saveSources, sourceTranscriberPages } from "@/lib/concepts/concept-knowledge-store";
import { SourceRefusal } from "@/lib/concepts/concept-page-model";
import { uploadCapsOf } from "@/lib/quiz/team-knowledge-io";
import { TeamUploadRefusal, teamUploadIntake, teamUploadRefusal, uploadCapsFor, type TeamUploadIntake } from "@/lib/quiz/concept-team-intake";
import type { QuizGenerationFile } from "@/lib/quiz/quiz-generator";
import { outcome, str, uploadIdOf } from "@/lib/team/team-code-roles";

// §1 intake (upload mode)

/** An intake task's input: upload mode (§1), import mode (§2, P11) and sheet mode (§3, P14: the two source ids,
 *  `concept-team-dag.ts › sheetStart`). */
export interface IntakeInput { mode: "upload" | "import" | "sheet"; uploadId?: string; lectureId?: string; sheetSourceId?: string; solutionSourceId?: string }

/**
 * Upload mode (pages extracted in the request): every source of the upload must hold all its
 * pages — a source that lost them fails the step (the upload's cleanup handles the rest) — then
 * the reader parts and the transcriber tasks of the pages its sources plan for it
 * (`concept-knowledge-store.ts › sourceTranscriberPages`) are (re-)enqueued exactly as the run's start
 * made them (same keys, so the queue keeps the ones that exist) and the job is marked processing.
 * Import mode is `runImport`'s (§2), sheet mode `runSheetIntake`'s (§3).
 */
async function runIntake(ctx: ReduceContext, task: TaskRecord<IntakeInput>): Promise<ReduceOutcome> {
  const input = task.input;
  if (input.mode === "import") return runImport(ctx, task);
  if (input.mode === "sheet") return runSheetIntake(ctx, task);
  if (input.mode !== "upload") throw new Error(`Intake „${String(input.mode)}“ ist unbekannt`);
  const uploadId = str(input.uploadId) || uploadIdOf(ctx.run);
  const sources = await prisma.conceptSource.findMany({
    where: { userId: ctx.userId, uploadId }, orderBy: { ordinal: "asc" }, select: { id: true, name: true, pageCount: true, stats: true, _count: { select: { pages: true } } },
  });
  if (!sources.length) throw new Error(`Upload ${uploadId}: keine Quelle gespeichert`);
  const broken = sources.filter((s) => s._count.pages !== s.pageCount);
  if (broken.length) throw new Error(`Upload ${uploadId}: Seiten fehlen in ${broken.map((s) => s.name).join(", ")}`);
  if (ctx.run.jobId) await prisma.backgroundJob.updateMany({ where: { id: ctx.run.jobId, status: "pending" }, data: { status: "processing" } });
  const readers = uploadStart({ uploadId, sources: sources.map((s) => ({ sourceId: s.id, pageCount: s.pageCount })) }).filter((t) => t.role === "reader");
  const transcribers = planTranscribeTasks(uploadId, sources.map((s) => ({ sourceId: s.id, pages: sourceTranscriberPages(s.stats) })));
  return outcome([], [...readers, ...transcribers], { sources: sources.length, pages: sources.reduce((n, s) => n + s.pageCount, 0), transcribers: transcribers.length });
}

/** The code role `intake` (upload, import and sheet mode). */
export const intakeModule: CodeTaskModule<IntakeInput> = { role: "intake", run: runIntake };

// §2 import mode

/** A Nachbauen whose archived original is no PDF or Word file (`concept-team-intake.ts › teamUploadRefusal`'s rule), or
 *  whose archive misses a file: the run's error, in its language (book §4.6 „import“). */
export const IMPORT_NEEDS_PDF = { de: "Für Nachbauen bitte als PDF neu hochladen", en: "To rebuild it, upload it again as a PDF" } as const;

/** One archived original of a ladder upload, as its material JSON names it. */
export interface ArchivedFile { url: string; mimeType: string; name: string }

/** A URL's last path segment, decoded: the name of a file the material names only by its `fileUrl`. */
function fileNameOf(url: string): string {
  const last = url.split(/[?#]/)[0].split("/").pop() ?? "";
  try { return decodeURIComponent(last); } catch { return last; }
}

/**
 * The originals a ladder lecture's material JSON names (`src/lib/quiz/concept-upload.ts › archiveMaterial`'s shape, shared
 * by the upload's topic lectures): every `files[]` entry with a URL, else `fileUrl` alone; `missing` when `filesExpected`
 * names more files than the archive kept (that archive failed at the upload).
 */
export function archivedFilesOf(content: string | null): { files: ArchivedFile[]; missing: boolean } {
  const raw = parseJson<unknown>(content, null);
  const m = raw && typeof raw === "object" ? (raw as { fileUrl?: unknown; files?: unknown; filesExpected?: unknown }) : {};
  let files = (Array.isArray(m.files) ? (m.files as unknown[]) : []).flatMap((f): ArchivedFile[] => {
    const x = f && typeof f === "object" ? (f as Record<string, unknown>) : {};
    const url = str(x.url);
    return url ? [{ url, mimeType: str(x.mimeType), name: str(x.name) || fileNameOf(url) }] : [];
  });
  if (!files.length && str(m.fileUrl)) files = [{ url: str(m.fileUrl), mimeType: "", name: fileNameOf(str(m.fileUrl)) }];
  const expected = typeof m.filesExpected === "number" && Number.isFinite(m.filesExpected) ? m.filesExpected : 0;
  return { files, missing: expected > files.length };
}

/** This run's own waiting tasks (its barrier `c1`) stop; the run closes once this task is done. */
async function stopWaiting(ctx: ReduceContext): Promise<void> {
  const waiting = await prisma.conceptTask.findMany({ where: { runId: ctx.run.id, status: { in: ["queued", "parked"] }, id: { not: ctx.taskId } }, select: { id: true } });
  await cancelWaitingTasks(waiting.map((w) => w.id), ctx.now);
}

/** A Nachbauen this run cannot start: nothing of his is written, and the run's barrier never reads an upload the run
 *  does not hold (it stops), so the run ends degraded. No throw: nothing to retry. */
async function skipImport(ctx: ReduceContext, why: string): Promise<ReduceOutcome> {
  await stopWaiting(ctx);
  return { status: "degraded", followUps: [], warnings: [`intake: ${why}`] };
}

/** A Nachbauen whose originals cannot be read: the run fails with `error` (its waiting tasks cancelled; it closes once
 *  this task is done, its job `error`), his lectures untouched. No throw: a retry would read the same files. */
async function failImport(ctx: ReduceContext, error: string, why: string): Promise<ReduceOutcome> {
  await prisma.conceptRun.updateMany({ where: { id: ctx.run.id, userId: ctx.userId, status: { in: ["queued", "running", "parked"] } }, data: { status: "failed", error } });
  await stopWaiting(ctx);
  await settleRun(ctx.run.id, ctx.now);
  return { status: "degraded", followUps: [], warnings: [`intake: ${why}`] };
}

/** The originals downloaded (`blob-storage.ts › downloadFile`) and read like an upload's files
 *  (`concept-team-intake.ts › teamUploadIntake`: duplicates skipped). Each file's URL stands in its `path` (its bytes
 *  ride as base64, so nothing reads the path). A refusal is returned, never thrown. */
async function readArchive(files: readonly ArchivedFile[], language: string): Promise<TeamUploadIntake | TeamUploadRefusal> {
  const out: QuizGenerationFile[] = [];
  for (const f of files) {
    const bytes = await downloadFile(f.url);
    if (!bytes.length) return new TeamUploadRefusal(new SourceRefusal("empty", f.name), files.length > 1 ? f.name : null);
    out.push({ name: f.name, path: f.url, mimeType: f.mimeType, base64: bytes.toString("base64") });
  }
  try {
    return await teamUploadIntake(out, "", language);
  } catch (err) {
    if (err instanceof TeamUploadRefusal) return err;
    throw err;
  }
}

/**
 * The import day's caps into the run input, written once (P3b erratum 3, P3d erratum 5: `concept-team-intake.ts ›
 * uploadCapsFor` on `ctx.now` with the originals' content pages — every key it returns), the call cap an upload of these
 * pages gets when it is larger (`teamRunCap("upload", runCapPages(text, content))`), and the text pages in the summary
 * (the output budget, `concept-team-tokens.ts › runTextPages`). A compare-and-set on the input and summary strings; an
 * input that carries the caps keeps them (a re-run of this task).
 */
async function storeImportCaps(ctx: ReduceContext, subjectMain: string, stats: TeamUploadIntake["stats"]): Promise<void> {
  const callCap = teamRunCap("upload", runCapPages(stats.textPages, stats.contentPages));
  let caps: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptRun.findUnique({ where: { id: ctx.run.id }, select: { input: true, summary: true, callCap: true } });
    if (!row) throw new Error(`Lauf ${ctx.run.id} fehlt`);
    const input = parseJson<Record<string, unknown>>(row.input, {});
    const summary = parseJson<Record<string, unknown>>(row.summary, {});
    const fresh = !uploadCapsOf({ input });
    if (!fresh && row.callCap >= callCap && summary.textPages === stats.textPages) return;
    if (fresh) caps ??= { ...(await uploadCapsFor(ctx.userId, subjectMain, ctx.now, stats.contentPages)) };
    const res = await prisma.conceptRun.updateMany({
      where: { id: ctx.run.id, input: row.input, summary: row.summary, callCap: row.callCap },
      data: { input: fresh ? JSON.stringify({ ...input, ...caps }) : row.input, summary: JSON.stringify({ ...summary, textPages: stats.textPages }), callCap: Math.max(row.callCap, callCap) },
    });
    if (res.count) return;
  }
  throw new Error(`Lauf ${ctx.run.id}: der Lauf-Input änderte sich während der Aufnahme`);
}

/**
 * Import mode — the start of a Nachbauen (book §4.6 „import“, §5.6, D59, D73): one run per old upload, whose id is the
 * run input's `uploadId`, so every reader finding pages by a lecture's `uploadId` works unchanged. In this order:
 *   1. the anchor (the upload's oldest topic lecture, his; deleted since, the upload's oldest remaining ladder lecture —
 *      the delete kept the run for it, `concept-team-runs.ts › cancelRunsForLecture`): gone, a team lecture (a new upload
 *      rebuilds that) or of another upload → nothing written, the run's barrier stops, degraded (`skipImport`);
 *   2. the originals its material names: none, one neither PDF nor Word, or a file the archive lost → the run fails
 *      with IMPORT_NEEDS_PDF (`failImport`); each one downloaded and read like an upload's (a refusal: the same end with
 *      its text);
 *   3. his topic lectures (lane "ladder", that upload id) claimed by a guarded `updateMany`: `importing`, `buildRunId`
 *      this run — a lecture another run claimed is never taken (0 rows → degraded, nothing else written);
 *   4. the sources under the OLD upload id, archived at the ladder's own URLs (`saveSources`) — [P11 review SEC-01] when
 *      no lecture of the upload is left by then (he deleted the last one meanwhile: its delete cleaned up before these
 *      rows existed), the rows this call created go again and the run stops (`skipImport`) —; the import day's caps
 *      (`storeImportCaps`); the job `processing`;
 *   5. the upload's reader parts in mode `backfill` with the anchor (EXISTING units), and the transcribers of the pages
 *      the sources plan for one — at PRIORITY_CLASS.backfill and this task's priority (oldest exam first).
 * A re-run is idempotent: the same keys, `saveSources` keeps its rows, the claim takes the run's own lectures again, the
 * caps stay. Rank, tracking, Stufe, both dates and `Concept.card` are never touched here.
 */
async function runImport(ctx: ReduceContext, task: TaskRecord<IntakeInput>): Promise<ReduceOutcome> {
  const { userId } = ctx;
  const lectureId = str(task.input.lectureId);
  const uploadId = str(task.input.uploadId) || uploadIdOf(ctx.run);
  const select = { id: true, lane: true, uploadId: true, semester: true, subjectMain: true, sourceMaterialContent: true } as const;
  const anchor = (lectureId ? await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select }) : null)
    ?? (uploadId ? await prisma.conceptLecture.findFirst({ where: { userId, uploadId, lane: "ladder" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select }) : null);
  if (!anchor) return skipImport(ctx, `lecture ${lectureId || "?"} is gone — nothing to rebuild`);
  if (anchor.lane !== "ladder") return skipImport(ctx, `lecture ${anchor.id} is a team lecture — a new upload rebuilds it`);
  if (uploadId !== anchor.uploadId) return skipImport(ctx, `lecture ${anchor.id} is no lecture of upload ${uploadId}`);

  const needsPdf = ctx.language === "english" ? IMPORT_NEEDS_PDF.en : IMPORT_NEEDS_PDF.de;
  const { files, missing } = archivedFilesOf(anchor.sourceMaterialContent);
  if (teamUploadRefusal(files, "") || missing) {
    return failImport(ctx, needsPdf, `no PDF or Word original archived (${files.map((f) => f.name || f.url).join(", ") || "none"}${missing ? ", files missing" : ""})`);
  }
  const intake = await readArchive(files, ctx.language);
  if (intake instanceof TeamUploadRefusal) return failImport(ctx, intake.text(ctx.language), `original refused (${intake.refusal.code}): ${intake.message}`);

  const claimed = await prisma.conceptLecture.updateMany({
    where: { userId, uploadId, lane: "ladder", buildState: { in: ["legacy", "importing"] }, OR: [{ buildRunId: null }, { buildRunId: ctx.run.id }] },
    data: { buildState: "importing", buildRunId: ctx.run.id },
  });
  if (!claimed.count) return skipImport(ctx, `another run builds upload ${uploadId}`);

  const saved = await saveSources(userId, { uploadId, semester: anchor.semester, subjectMain: anchor.subjectMain },
    intake.sources.map((s) => ({ name: s.name, mimeType: s.mimeType, sha256: s.sha256, archiveUrl: s.file.path, extract: s.extract })));
  if (!(await prisma.conceptLecture.count({ where: { userId, uploadId } }))) {
    // The lecture delete reads the sources after its row went: a count after the write sees every delete that missed them.
    const fresh = saved.filter((x) => x.created).map((x) => x.sourceId);
    if (fresh.length) await prisma.conceptSource.deleteMany({ where: { userId, id: { in: fresh } } });
    return skipImport(ctx, `upload ${uploadId} has no lecture any more — the ${fresh.length} source(s) just saved removed again`);
  }
  await storeImportCaps(ctx, anchor.subjectMain, intake.stats);
  if (ctx.run.jobId) await prisma.backgroundJob.updateMany({ where: { id: ctx.run.jobId, status: "pending" }, data: { status: "processing" } });

  // The follow-ups from the stored sources, as upload mode makes them (a re-run plans the same keys).
  const sources = await prisma.conceptSource.findMany({ where: { userId, uploadId }, orderBy: { ordinal: "asc" }, select: { id: true, pageCount: true, stats: true } });
  const at = { priorityClass: PRIORITY_CLASS.backfill, priority: task.priority };
  const readers = uploadStart({ uploadId, sources: sources.map((s) => ({ sourceId: s.id, pageCount: s.pageCount })) }).filter((t) => t.role === "reader")
    .map((t): NewTask => ({ ...t, ...at, input: { ...t.input, mode: "backfill", lectureId: anchor.id } }));
  const transcribers = planTranscribeTasks(uploadId, sources.map((s) => ({ sourceId: s.id, pages: sourceTranscriberPages(s.stats) })), at);
  return outcome(intake.notices, [...readers, ...transcribers], {
    lectures: claimed.count, sources: sources.length, sourcesCreated: saved.filter((s) => s.created).length,
    pages: sources.reduce((n, s) => n + s.pageCount, 0), transcribers: transcribers.length,
  });
}

// §3 sheet mode

/**
 * Sheet mode (P14; book §4.6 „sheet“): the request extracted and stored both files (`src/lib/quiz/concept-team-sheet.ts ›
 * runTeamSheet`), so this only re-checks them before the one `author_procedure` call. The sheet and its Musterlösung
 * must be his, of kinds "sheet" and "solution", of this run's upload, each with every page stored — then the job is
 * marked processing. A source gone (a stop's cleanup removed it) stops this run's waiting tasks — the author with them —
 * and ends degraded with a warning: nothing to retry. A source that lost pages throws (the executor's retry, then the
 * run's end; the stream removes what is left).
 */
async function runSheetIntake(ctx: ReduceContext, task: TaskRecord<IntakeInput>): Promise<ReduceOutcome> {
  const uploadId = uploadIdOf(ctx.run);
  const wanted = [{ id: str(task.input.sheetSourceId), kind: "sheet" }, { id: str(task.input.solutionSourceId), kind: "solution" }];
  const rows = await prisma.conceptSource.findMany({
    where: { userId: ctx.userId, uploadId, id: { in: wanted.map((w) => w.id).filter(Boolean) } },
    select: { id: true, kind: true, name: true, pageCount: true, _count: { select: { pages: true } } },
  });
  const sources = wanted.map((w) => rows.find((r) => r.id === w.id && r.kind === w.kind));
  const gone = wanted.filter((_, i) => !sources[i]).map((w) => w.kind);
  if (gone.length) {
    await stopWaiting(ctx);
    return { status: "degraded", followUps: [], warnings: [`intake: the ${gone.join(" and ")} source of upload ${uploadId} is gone — nothing to read`] };
  }
  const found = sources as NonNullable<(typeof sources)[number]>[];
  const broken = found.filter((s) => s._count.pages !== s.pageCount);
  if (broken.length) throw new Error(`Übungsblatt ${uploadId}: Seiten fehlen in ${broken.map((s) => s.name).join(", ")}`);
  if (ctx.run.jobId) await prisma.backgroundJob.updateMany({ where: { id: ctx.run.jobId, status: "pending" }, data: { status: "processing" } });
  return outcome([], [], { sources: found.length, pages: found.reduce((n, s) => n + s.pageCount, 0) });
}
