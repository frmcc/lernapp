// The Reader join of „Nachbauen“ (an import run, book §4.6 „import“, §5.6): the backfill parts joined onto the EXISTING
// ladder upload, plus the reader-part reads the upload's join shares (`team-knowledge-reducers.ts`). Suite: teamimport.
// SECTIONS (grep "^// §"):
//   §1 Reader parts (both joins) · §2 The backfill join
import { prisma } from "@/lib/db";
import { kernCapOf } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS, TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import type { NewTask, ReduceContext, ReduceOutcome, RunRecord, TaskRecord } from "@/lib/concepts/concept-team-types";
import { GROUP, UPLOAD_PRIORITY, rereadKey } from "@/lib/concepts/concept-team-dag";
import { cancelWaitingTasks, parseJson } from "@/lib/concepts/concept-team-queue";
import { settleRun } from "@/lib/concepts/concept-team-runs";
import { planBuilderTasks, type ReaderPart, type ReaderReply } from "@/lib/concepts/concept-knowledge";
import { reduceReader } from "@/lib/concepts/concept-reader-join";
import { planRereads, planRestParts, type ReaderCall } from "@/lib/concepts/concept-reader-reread";
import { transcriberRefs, waitForOwnTranscripts } from "@/lib/concepts/concept-transcript-deps";
import { uploadPages, uploadUnits } from "@/lib/concepts/concept-upload-store";
import { commitBackfillUnits } from "@/lib/concepts/concept-backfill-store";
import { uploadCapsOf, type ReaderTaskInput } from "@/lib/quiz/team-knowledge-io";
import { outcome as done, planUnitOf, str, uploadIdOf } from "@/lib/team/team-code-roles";

/**
 * Nachbauen (`src/lib/concepts/concept-backfill.ts › startBackfill`, P11) reads a ladder upload again. The import run's
 * input names the OLD upload (`team-code-roles.ts › uploadIdOf`), under which its intake saved the archived files as
 * ConceptSource rows, so every reader that finds pages by the lecture's `uploadId` works unchanged; its Reader parts run in
 * mode `backfill` with EXISTING — the unmerged concepts of every topic lecture of the upload
 * (`team-knowledge-reads.ts › DB_KNOWLEDGE_READS`).
 *
 * The join plans what the upload's join plans — [P9h3, R1] ONE re-read of a part that read no page, rest parts of a short
 * part, read in mode `backfill` again (their keys tell them: SK-05, `concept-reader-reread.ts › planRestParts`) — and ONE reducer joins (`claimJoin`): the run's Kern
 * cap, no depth-4 slot (an adopted Kern keeps its own dials), the module's concepts outside the upload as likely repeats.
 * `concept-backfill-store.ts › commitBackfillUnits` writes the units onto the upload — a named or same-named concept is
 * mapped (its ladder columns untouched), the rest become team-lane concepts on their topic's lecture, [P11 review r2
 * SEC-01] none of a topic whose lecture he deleted (the run's `lectureIds` tell a delete since its start) — and the pending
 * units get their builders; no Kern bench (the settle hands no Kern over in an import). Every follow-up runs in the
 * backfill class, keeping its priority.
 *
 * A failure never removes anything: the ladder upload's lectures, sources and archived files stay (never
 * `failUploadBeforeK1`). No units → the run fails with the join's failure, its waiting tasks cancelled; every part failed
 * → no claim, and the run fails through the Reader's `fail_run` as it settles. Either way „Nochmal bauen“ reads again and
 * that read joins (SK-06): `concept-team-runs.ts › resumeRun` revives the failed parts, and [P11 review SPEC-01] after a
 * join without units `src/lib/concepts/concept-backfill.ts › rearmImportRead` first releases its claim and sends the parts
 * that read back for a fresh read (the queue's resume and retry call it).
 */

// §1 Reader parts (both joins)

/** Only one reducer joins (a compare-and-set of `readerJoin` into the run's summary): two parts
 *  finishing together both see the other's call over. A failed or stopped run never joins. */
export async function claimJoin(runId: string, taskId: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { summary: true, status: true } });
    if (!row || row.status === "failed" || row.status === "cancelled") return false;
    const summary = parseJson<Record<string, unknown>>(row.summary, {});
    if (summary.readerJoin) return summary.readerJoin === taskId;
    const res = await prisma.conceptRun.updateMany({ where: { id: runId, summary: row.summary }, data: { summary: JSON.stringify({ ...summary, readerJoin: taskId }) } });
    if (res.count) return true;
  }
  return false;
}

/** A Reader call of Nachbauen (an import run, mode `backfill`) reads EXISTING units and joins onto the existing upload
 *  (`joinBackfill`): never the upload's path — no new lecture, no removal of the files. */
export const backfillRead = (run: RunRecord, input: ReaderTaskInput) => run.kind === "import" || input.mode === "backfill";

/** A reader part as both joins read it: its mode and input (a rest part copies them) and what served its call (`planRereads`). */
export type JoinPart = ReaderPart & { mode: ReaderTaskInput["mode"]; input: ReaderTaskInput; call: ReaderCall };

/** Every reader part of the run as the join reads it — `self` with `reply` (null: it failed) — or
 *  null while another part is still being read (the part that ends last joins). */
export async function readerParts(ctx: ReduceContext, self: TaskRecord<ReaderTaskInput>, reply: ReaderReply | null): Promise<{ parts: JoinPart[]; keys: string[] } | null> {
  const uploadId = uploadIdOf(ctx.run);
  const rows = await prisma.conceptTask.findMany({ where: { runId: self.runId, role: "reader" }, orderBy: [{ createdAt: "asc" }, { key: "asc" }], select: { id: true, key: true, status: true, input: true, parsed: true, provider: true, inputTokens: true } });
  const parts: JoinPart[] = [];
  for (const r of rows) {
    const input = r.id === self.id ? self.input : parseJson<ReaderTaskInput>(r.input, { uploadId, sourceId: "", pages: [1, 1], part: 0, parts: 1, mode: "new" });
    const over = r.id === self.id || r.status === "done" || (r.status === "reducing" && r.parsed !== null);
    if (!over && !(TERMINAL_TASK_STATUSES as readonly string[]).includes(r.status)) return null;
    // A part that failed (or was cancelled) joins without a reply: its pages stay uncovered.
    const partReply = r.id === self.id ? reply : over ? parseJson<ReaderReply | null>(r.parsed, null) : null;
    parts.push({ key: r.key, sourceId: input.sourceId, pages: input.pages, reply: partReply, mode: input.mode, input, call: r });
  }
  return { parts, keys: rows.map((r) => r.key) };
}

/** What both joins read beside the parts: the run's semester and module, the module's unmerged concepts outside the upload
 *  (every lane: a unit named like one is a likely repeat, a proposed SAME_AS) and his module profile's note (STUDENT_NOTE). */
export async function joinContext(ctx: ReduceContext, uploadId: string): Promise<{ semester: number; subjectMain: string; known: { id: string; name: string }[]; studentNote: string }> {
  const run = ctx.run;
  const semester = typeof run.input.semester === "number" ? run.input.semester : 1;
  const subjectMain = run.subjectMain ?? "";
  const moduleCode = str(run.input.moduleCode);
  const [known, profile] = await Promise.all([
    prisma.concept.findMany({
      where: { userId: ctx.userId, mergedIntoId: null, lecture: { uploadId: { not: uploadId } }, OR: [...(moduleCode ? [{ moduleCode }] : []), { subjectMain }] },
      select: { id: true, name: true },
    }),
    prisma.conceptModuleProfile.findFirst({ where: { userId: ctx.userId, semester, subjectMain }, orderBy: { teil: "asc" }, select: { note: true } }),
  ]);
  return { semester, subjectMain, known, studentNote: profile?.note ?? "" };
}

// §2 The backfill join

/** An import's follow-up: the backfill class, its own priority kept (book §4.6 „import“, class 5). */
const atBackfill = <T extends NewTask>(t: T): T => ({ ...t, priorityClass: PRIORITY_CLASS.backfill });

/** No units: the run fails with the join's failure (from an open state only), its waiting tasks are cancelled and it
 *  settles; its lectures stay `importing` with their sources and archived files — a ladder upload is never removed — and
 *  the claim stays until „Nochmal bauen“ re-arms the read (`concept-backfill.ts › rearmImportRead`). */
async function failImport(ctx: ReduceContext, error: string): Promise<void> {
  await prisma.conceptRun.updateMany({ where: { id: ctx.run.id, userId: ctx.userId, status: { in: ["queued", "running", "parked"] } }, data: { status: "failed", error } });
  const waiting = await prisma.conceptTask.findMany({ where: { runId: ctx.run.id, userId: ctx.userId, status: { in: ["queued", "parked"] } }, select: { id: true } });
  await cancelWaitingTasks(waiting.map((w) => w.id), ctx.now);
  await settleRun(ctx.run.id, ctx.now);
}

/** The join once every part is over: the re-reads and rest parts first, then ONE reducer commits onto the upload and
 *  plans the builders of its pending units (module header). */
async function joinParts(ctx: ReduceContext, task: TaskRecord<ReaderTaskInput>, all: readonly JoinPart[], keys: readonly string[]): Promise<ReduceOutcome> {
  const run = ctx.run;
  const uploadId = uploadIdOf(run);
  const [sources, pages] = await Promise.all([
    prisma.conceptSource.findMany({ where: { userId: ctx.userId, uploadId }, select: { id: true, pageCount: true, format: true } }), uploadPages(ctx.userId, uploadId)]);
  const { tasks: rereads, parts, warnings } = planRereads(all, pages, sources);
  if (rereads.length) return done(warnings, rereads.map(atBackfill), { rereads: rereads.length });
  // Every part of an import reads in mode `backfill`, its rest parts too: their keys tell them (`planRestParts`).
  const { rests: planned, warnings: unread } = planRestParts(parts, keys, new Map(sources.map((s) => [s.id, s.pageCount])));
  const rests: NewTask[] = planned.map(({ key, part: p, pages: range }) => ({
    key, role: "reader", groupKey: GROUP.read, priorityClass: PRIORITY_CLASS.backfill, priority: UPLOAD_PRIORITY.reader,
    input: { uploadId, sourceId: p.sourceId, pages: range, part: p.input.part, parts: p.input.parts, mode: "backfill", ...(p.input.lectureId ? { lectureId: p.input.lectureId } : {}) } satisfies ReaderTaskInput,
  }));
  if (rests.length) return done([], rests, { restParts: rests.length });
  if (!(await claimJoin(run.id, task.id))) return done([], [], { joinedElsewhere: 1 });

  const { known, studentNote } = await joinContext(ctx, uploadId);
  const join = reduceReader(parts, { pages, kernCap: uploadCapsOf(run)?.kernCap ?? kernCapOf(null), fullSlots: 0, known, studentNote, lectureTitle: str(run.input.lectureTitle) });
  for (const w of [...warnings, ...unread, ...join.warnings]) ctx.warn(w);
  if (!join.ok) {
    await failImport(ctx, join.failure ?? "no_units");
    return { status: "degraded", followUps: [], warnings: [`reader join: ${join.failure} — the import's lectures stay as they were`] };
  }
  const started = Array.isArray(run.input.lectureIds) ? run.input.lectureIds.filter((x): x is string => typeof x === "string") : [];
  const commit = await commitBackfillUnits({ userId: ctx.userId, runId: run.id, uploadId, join, lectureIds: started });
  const units = (await uploadUnits(ctx.userId, uploadId)).filter((u) => u.buildState === "pending");
  const builders = waitForOwnTranscripts(planBuilderTasks(units.map(planUnitOf)), transcriberRefs(pages)).map(atBackfill);
  const lectures = new Set([...commit.units.values()].map((u) => u.lectureId)).size;
  return done(commit.warnings, builders, {
    lectures, units: commit.units.size, mapped: commit.mapped, created: commit.created, edges: commit.edges.created, uncovered: join.uncovered.length, lostTopics: commit.lost.length,
  });
}

/** The backfill Reader's reduce (`team-knowledge-reducers.ts › readerReducer` on an import run): the join once every
 *  part is over; until then the part waits. */
export async function joinBackfill(ctx: ReduceContext, task: TaskRecord<ReaderTaskInput>, parsed: ReaderReply): Promise<ReduceOutcome> {
  const read = await readerParts(ctx, task, parsed);
  return read ? joinParts(ctx, task, read.parts, read.keys) : done([], [], { waiting: 1 });
}

/**
 * A backfill part that failed after its attempts: once the other parts are over, the join runs on the parts that read
 * — its range uncovered; [P9h3] a failed re-read's part joins on its first reply. No part read: no claim, so the run
 * fails as it settles (the Reader's `fail_run`) and a retry reads again and joins. Nothing of the upload goes.
 */
export async function backfillReaderFailed(ctx: ReduceContext, task: TaskRecord<ReaderTaskInput>): Promise<ReduceOutcome> {
  const failed = (tail: string, out: ReduceOutcome = done()): ReduceOutcome =>
    ({ ...out, status: "degraded", warnings: [`reader part ${task.key} failed — ${tail}`, ...out.warnings] });
  const read = await readerParts(ctx, task, null);
  if (!read) return failed("the other parts join without it");
  if (!read.parts.some((p) => p.reply)) return failed("no part of the import read: the run fails as it settles, its lectures stay as they were");
  return failed(rereadKey(task.key) ? "its pages stay uncovered" : "its part joins on its first reply", await joinParts(ctx, task, read.parts, read.keys));
}
