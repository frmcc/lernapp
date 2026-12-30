/**
 * Starting „Nachbauen“ under the Konzept-Lernen team engine (book §4.6 „import“, §5.6, §6.1
 * POST /api/concepts/backfill; D22, D41, D59, D73): which of his ladder uploads a request names, and
 * one import run per upload, oldest exam first. A ladder upload (its 1–3 topic lectures share
 * `uploadId` and the archived file) is rebuilt once: its run's id is its BackgroundJob's, its period
 * key `import:<anchor>` (the upload's oldest topic lecture), its input names the OLD upload id, so
 * every reader that finds pages by a lecture's `uploadId` works unchanged, and each topic lecture
 * gets that run as its `buildRunId` — the only column written here (no ladder column, root rule 4).
 *
 * Library code only enqueues: the route kicks the drain (D41). Root rule 5: row by row, a P2002 on
 * the run's period key is a concurrent call that started the same upload (its job row goes again),
 * no `$transaction`; every query scoped by userId. A Nachbauen that ended before its join committed
 * anything reads again on „Fortsetzen“ or „Nochmal bauen“ (`rearmImportRead`). Suite: teamimport.
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { MODULE_CODE_MAX, moduleCodeOf } from "@/lib/concepts/concept-facts";
import { importStart } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { createRun } from "@/lib/concepts/concept-team-runs";
import type { BackfillRequest, BackfillResponse } from "@/lib/concepts/library-views";

/** The BackgroundJob type of a Nachbauen run (the run's id is the job's). */
export const TEAM_IMPORT_JOB_TYPE = "concept_team_import";

/** What POST /api/concepts/backfill answers a body of another shape with (400). */
export const BACKFILL_SHAPE = "Expected exactly one of {lectureId: string}, {moduleCode: string}, {semester: number, subjectMain: string} or {all: true}";

/** The highest semester a `{semester, subjectMain}` body names, and the longest subject. */
const SEMESTER_MAX = 99;
const SUBJECT_MAX = 200;
/** A lecture id (a cuid): 1–200 letters, digits, `_` or `-`. */
const ID = /^[A-Za-z0-9_-]{1,200}$/;
/** A key sent as null is absent. */
const present = (v: unknown): boolean => v !== undefined && v !== null;

/**
 * POST /api/concepts/backfill's body as `startBackfill` reads it: exactly one of `lectureId` (a
 * cuid-like id), `moduleCode` (trimmed, non-empty, at most `MODULE_CODE_MAX` characters), a module
 * card's `subjectMain` with its `semester` (the subject as stored — non-blank, at most 200
 * characters —, the semester a whole number 1–99: that card's uploads only, P13 review COR-05 /
 * DS2-03) or `all: true`; other keys are ignored, a key sent as null counts as absent — but a
 * `semester` beside another target is refused, so a card's narrowing never widens to a whole code.
 * Null for anything else (no object, none or two of the four, a bad value) — the route's 400 with
 * `BACKFILL_SHAPE`.
 */
export function backfillRequestOf(body: unknown): BackfillRequest | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  if ([o.lectureId, o.moduleCode, o.subjectMain, o.all].filter(present).length !== 1) return null;
  if (present(o.subjectMain)) {
    const subject = typeof o.subjectMain === "string" && o.subjectMain.trim() && o.subjectMain.length <= SUBJECT_MAX ? o.subjectMain : null;
    const semester = Number.isInteger(o.semester) && (o.semester as number) >= 1 && (o.semester as number) <= SEMESTER_MAX ? (o.semester as number) : null;
    return subject !== null && semester !== null ? { semester, subjectMain: subject } : null;
  }
  if (present(o.semester)) return null;
  if (present(o.lectureId)) return typeof o.lectureId === "string" && ID.test(o.lectureId) ? { lectureId: o.lectureId } : null;
  if (present(o.moduleCode)) {
    const code = typeof o.moduleCode === "string" ? o.moduleCode.trim() : "";
    return code && code.length <= MODULE_CODE_MAX ? { moduleCode: code } : null;
  }
  return o.all === true ? { all: true } : null;
}

/**
 * Does a ladder lecture's material JSON (`src/lib/quiz/concept-upload.ts › archiveMaterial`'s shape)
 * name an archived original — a `files[]` entry with a URL, or its `fileUrl`? Whether that file can
 * be rebuilt is the import's intake's call: an original that is no PDF or Word file fails its run
 * with „Für Nachbauen bitte als PDF neu hochladen“.
 */
function namesArchivedFile(content: string | null): boolean {
  let m: unknown = null;
  try { m = content ? JSON.parse(content) : null; } catch { return false; }
  if (!m || typeof m !== "object" || Array.isArray(m)) return false;
  const { files, fileUrl } = m as { files?: unknown; fileUrl?: unknown };
  const isUrl = (v: unknown) => typeof v === "string" && v.trim().length > 0;
  return isUrl(fileUrl) || (Array.isArray(files) && files.some((f) => !!f && typeof f === "object" && isUrl((f as { url?: unknown }).url)));
}

const LECTURE = {
  id: true, uploadId: true, semester: true, subjectMain: true, title: true, moduleCode: true, buildRunId: true, sourceMaterialContent: true, createdAt: true,
} as const;
type Topic = { id: string; uploadId: string; semester: number; subjectMain: string; title: string; moduleCode: string; buildRunId: string | null; sourceMaterialContent: string | null; createdAt: Date };
/** One ladder upload to rebuild: its topic lectures, oldest first (the anchor leads), and the day of its module's next exam. */
type Upload = { topics: Topic[]; examDay: number | null };

const importKey = (anchorId: string) => `import:${anchorId}`;
const byAge = (a: Pick<Topic, "createdAt" | "id">, b: Pick<Topic, "createdAt" | "id">) =>
  a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Oldest exam first (the earliest next exam; none last), then the older anchor. */
const examFirst = (a: Upload, b: Upload) =>
  (a.examDay === b.examDay ? 0 : a.examDay === null ? 1 : b.examDay === null ? -1 : a.examDay - b.examDay) || byAge(a.topics[0], b.topics[0]);

/**
 * „Nachbauen“ (D59): one import run for each of his ladder uploads the target names — that
 * lecture's upload, every upload with a lecture of that module code (`moduleCode`, else
 * `concept-facts.ts › moduleCodeOf` of its subject), every upload with a lecture of that module
 * card (semester and subject: what its `ConceptModuleSummary.backfillable` counts), or all —
 * that is not rebuilt or rebuilding:
 * its anchor (the oldest topic lecture by createdAt, then id) names an archived original, no topic
 * lecture has a `buildRunId`, and no run `import:<anchor>` exists in any state (a stopped or failed
 * one is resumed or retried through the queue, never started twice). In order of the module's next
 * exam (its semester and subject, an exam today counts; none last), then the older anchor, each gets
 * a BackgroundJob (`TEAM_IMPORT_JOB_TYPE`, pending) and a run of kind "import" under the job's id
 * (class 5, `concept-team-dag.ts › importStart`: the intake and `c1`, its priority from the days to
 * that exam) whose input names the old upload id, the anchor, the topic lectures, the semester, the
 * module code and the topic titles; then the topic lectures still without one take the run as their
 * `buildRunId` (the intake's claim takes it too). A concurrent call that started the same upload
 * first wins: this one's job row goes, the upload is not counted.
 *
 * Null when `lectureId` is no ladder lecture of his (the route's 404). `lectureIds`: every topic
 * lecture started, in enqueue order. Enqueues only; the caller kicks when `enqueued` > 0.
 */
export async function startBackfill(userId: string, target: BackfillRequest, now: Date = new Date()): Promise<BackfillResponse | null> {
  let uploadId: string | undefined;
  if ("lectureId" in target) {
    const one = await prisma.conceptLecture.findFirst({ where: { id: target.lectureId, userId, lane: "ladder" }, select: { uploadId: true } });
    if (!one) return null;
    uploadId = one.uploadId;
  }
  const lectures: Topic[] = await prisma.conceptLecture.findMany({
    where: { userId, lane: "ladder", ...(uploadId !== undefined ? { uploadId } : {}) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: LECTURE,
  });
  const names = (l: Topic) => ("moduleCode" in target ? (l.moduleCode || moduleCodeOf(l.subjectMain)) === target.moduleCode
    : "subjectMain" in target ? l.semester === target.semester && l.subjectMain === target.subjectMain : true);
  const named = "moduleCode" in target || "subjectMain" in target ? new Set(lectures.filter(names).map((l) => l.uploadId)) : null;
  const byUpload = new Map<string, Topic[]>();
  for (const l of lectures) if (!named || named.has(l.uploadId)) byUpload.set(l.uploadId, [...(byUpload.get(l.uploadId) ?? []), l]);
  const fresh = [...byUpload.values()].filter((topics) => namesArchivedFile(topics[0].sourceMaterialContent) && topics.every((l) => !l.buildRunId));
  if (!fresh.length) return { enqueued: 0, lectureIds: [] };

  const today = studyDayNumber(now);
  const [runs, exams, cfg] = await Promise.all([
    prisma.conceptRun.findMany({ where: { userId, kind: "import", periodKey: { in: fresh.map((t) => importKey(t[0].id)) } }, select: { periodKey: true } }),
    prisma.exam.findMany({ where: { userId, date: { gte: berlinDateOfDay(today) } }, orderBy: [{ date: "asc" }, { id: "asc" }], select: { semester: true, subjectMain: true, date: true } }),
    prisma.appConfig.findUnique({ where: { userId }, select: { language: true } }),
  ]);
  const started = new Set(runs.map((r) => r.periodKey));
  const examDayOf = (a: Topic) => {
    const exam = exams.find((e) => e.semester === a.semester && e.subjectMain === a.subjectMain);
    return exam ? berlinDayNumber(exam.date) : null;
  };
  const uploads: Upload[] = fresh.filter((t) => !started.has(importKey(t[0].id))).map((topics) => ({ topics, examDay: examDayOf(topics[0]) })).sort(examFirst);
  const language = cfg?.language === "english" ? "english" : "german";

  const out: BackfillResponse = { enqueued: 0, lectureIds: [] };
  for (const { topics, examDay } of uploads) {
    const anchor = topics[0];
    const ids = topics.map((l) => l.id);
    const job = await prisma.backgroundJob.create({
      data: { userId, type: TEAM_IMPORT_JOB_TYPE, status: "pending", subjectMain: anchor.subjectMain, subjectSub: anchor.title },
      select: { id: true },
    });
    try {
      await createRun({
        userId, kind: "import", jobId: job.id, periodKey: importKey(anchor.id), label: `${anchor.subjectMain} · ${anchor.title}`, subjectMain: anchor.subjectMain, language,
        input: {
          uploadId: anchor.uploadId, lectureId: anchor.id, lectureIds: ids, semester: anchor.semester,
          moduleCode: anchor.moduleCode || moduleCodeOf(anchor.subjectMain), lectureTitle: topics.map((l) => l.title).join(" · "),
        },
      }, importStart({ lectureId: anchor.id, uploadId: anchor.uploadId, examInDays: examDay === null ? null : Math.max(0, examDay - today) }), now);
    } catch (err) {
      // No run under this job (a concurrent call won the upload's period key, or the write failed): its job goes too.
      if (!(await prisma.conceptRun.findUnique({ where: { id: job.id }, select: { id: true } }))) await prisma.backgroundJob.deleteMany({ where: { id: job.id, userId } });
      if (isUniqueViolation(err)) continue;
      throw err;
    }
    await prisma.conceptLecture.updateMany({ where: { userId, id: { in: ids }, lane: "ladder", buildRunId: null }, data: { buildRunId: job.id } });
    out.enqueued++;
    out.lectureIds.push(...ids);
  }
  return out;
}

/** The import states „Fortsetzen“ (stopped) and „Nochmal bauen“ (failed, or ended with failed steps) act on. */
const REARMABLE = ["cancelled", "failed", "degraded"];

/** Releases the run's Reader-join claim (`team-backfill-join.ts › claimJoin`): a compare-and-set on its summary string.
 *  False when it could not (the summary kept changing). */
async function releaseJoin(runId: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { summary: true } });
    if (!row) return false;
    const summary = parseJson<Record<string, unknown>>(row.summary, {});
    if (!("readerJoin" in summary)) return true;
    delete summary.readerJoin;
    if ((await prisma.conceptRun.updateMany({ where: { id: runId, summary: row.summary }, data: { summary: JSON.stringify(summary) } })).count) return true;
  }
  return false;
}

/**
 * [P11 review SPEC-01] Before „Fortsetzen“ or „Nochmal bauen“ revives a Nachbauen (`concept-queue-queries.ts ›
 * controlQueue`, then `concept-team-runs.ts › resumeRun`, which revives only cancelled, failed and skipped tasks): an
 * import of his that is stopped, failed or degraded, whose Reader join committed nothing (no concept carries its id), and
 * that cannot join on its own any more —
 *   - its join ran and found no units (the claim is set), or every reader part read and the run stopped before one
 *     could claim: the claim is released and every reader part that ended `done` (rest parts and re-reads included)
 *     goes to `cancelled`, so the resume reads the upload again and the part that reads last joins;
 *   - no reader part exists (its intake ended the run: no PDF original, a refusal, a skip): the intake goes back the
 *     same way, so the retry checks the originals again (the same refusal fails it with the same text).
 * Anything else is left to the resume (its failed or stopped parts read and join). Guarded writes, no `$transaction`.
 * True when it re-armed the run.
 */
export async function rearmImportRead(userId: string, runId: string): Promise<boolean> {
  const run = await prisma.conceptRun.findFirst({ where: { id: runId, userId, kind: "import", status: { in: REARMABLE } }, select: { summary: true } });
  if (!run || (await prisma.concept.count({ where: { userId, runId } })) > 0) return false;
  const tasks = await prisma.conceptTask.findMany({ where: { runId, userId, role: { in: ["intake", "reader"] } }, select: { id: true, role: true, status: true } });
  const readers = tasks.filter((t) => t.role === "reader");
  const claimed = "readerJoin" in parseJson<Record<string, unknown>>(run.summary, {});
  const back = !readers.length ? tasks.filter((t) => t.status === "done")
    : claimed || readers.every((t) => t.status === "done") ? readers.filter((t) => t.status === "done") : [];
  if ((!back.length && !claimed) || !(await releaseJoin(runId))) return false;
  if (back.length) await prisma.conceptTask.updateMany({ where: { userId, runId, id: { in: back.map((t) => t.id) }, status: "done" }, data: { status: "cancelled" } });
  return true;
}
