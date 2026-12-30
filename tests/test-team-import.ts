// @suite teamimport
/**
 * Konzept-Lernen team engine P11 — Nachbauen's intake and the import run's plumbing (book §4.6 „import“, §5.6, §9.4,
 * D59): `npm run test:teamimport`. DB-backed through tests/team-upload-harness.ts (no model call; archived files are
 * file:// copies). A backfill join's rows are seeded; the intake, the barriers and the stores run for real. Statistics only.
 */
// SECTIONS (grep "  // §"):
//   §1 the intake on a two-topic ladder upload · §2 failure ends and skips · §3 cards, coverage and c2 in an import run
import fs from "node:fs";
import { T0, deckPdf, openWorld } from "./team-upload-harness";
import { deck as pictureDeck } from "./team-upload-p9b-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const SUBJ = "Statistik I";
const PDF = "application/pdf";
/** 31 statistics slides: over one block of 30 pages (call cap 80). */
const SAMPLES = Array.from({ length: 31 }, (_, i) => ({
  title: `Stichprobe ${i + 1}`,
  lines: [`In Stichprobe ${i + 1} liegt der Mittelwert bei ${40 + i} Punkten.`, `Die Standardabweichung von Stichprobe ${i + 1} beträgt ${3 + (i % 5)} Punkte.`],
}));
const CARD = (definition: string) => JSON.stringify({ v: 1, definition, keyPoints: [], evidence: [], workedExample: "", examRelevance: "hoch", plans: ["-", "-", "-", "-", "-"], avoid: "" });
const LADDER = [
  "name", "handle", "lectureId", "semester", "subjectMain", "rank", "rankBeforeSameAs", "kind", "tricky", "card", "sameAsId", "tracked", "trackedReason", "level", "phase",
  "maintenance", "lapseCount", "lapseStreak", "cycle", "cycleSize", "ladderDueDate", "nextReviewDate", "examKey", "examConsolidateDay", "examRefreshDay", "examConsolidatedAt",
  "examRefreshedAt", "lastMastery", "lastOutcome", "lastGradedAt", "lastGapNote", "nextFocus", "rideScores", "writeFailCount", "lastWriteFailAt", "version",
] as const;
const LECTURE = ["uploadId", "semester", "subjectMain", "title", "summary", "notation", "language", "status", "sourceMaterialContent", "legacyItemId"] as const;
const CAP_KEYS = ["kernCap", "t1Cap", "t2Cap", "fullSlots", "t2Spaced", "contentPages"];
const INPUT = (uploadId: string, lectureId: string) => ({ uploadId, lectureId, semester: 1, moduleCode: "STAT1", lectureTitle: "VL 3" });

async function main() {
  const w = await openWorld("team-import-test");
  const { prisma, mkUser, mkFile } = w;
  try {
    const { createRun, readRun, settleRun } = await import("../src/lib/concepts/concept-team-runs");
    const { enqueueTasks, readTask, refreshReadiness } = await import("../src/lib/concepts/concept-team-queue");
    const { C1_KEY, INTAKE_KEY, importStart } = await import("../src/lib/concepts/concept-team-dag");
    const { PRIORITY_CLASS, TEAM_RUN_CAPS } = await import("../src/lib/concepts/concept-team-contract");
    const { sourceRefusalText } = await import("../src/lib/concepts/concept-page-model");
    const us = await import("../src/lib/concepts/concept-upload-store");
    const { IMPORT_NEEDS_PDF, archivedFilesOf, intakeModule } = await import("../src/lib/team/team-intake");
    const { barrierModule, completeUnits, settleLectures } = await import("../src/lib/team/team-code-roles");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    type Run = NonNullable<Awaited<ReturnType<typeof readRun>>>;
    const now = new Date(T0);

    // Archived files, ladder lectures and concepts, an import run as `startBackfill` makes it.
    const url = (name: string, bytes: Uint8Array) => `file://${mkFile(name, bytes).path}`;
    const material = (files: { url: string; mimeType: string; name: string }[], extra: Record<string, unknown> = {}) =>
      JSON.stringify({ fileUrl: files[0]?.url ?? "", files, filesExpected: files.length, ...extra });
    const pdfOf = async (name: string, extra: Record<string, unknown> = {}) => material([{ url: url(name, await deckPdf()), mimeType: PDF, name }], extra);
    let minute = 0;
    const lecture = (userId: string, uploadId: string, title: string, content: string | null, data: Record<string, unknown> = {}) => prisma.conceptLecture.create({
      data: { userId, uploadId, semester: 1, subjectMain: SUBJ, title, status: "ready", sourceMaterialContent: content, createdAt: new Date(T0 - 864e6 + 60_000 * minute++), ...data },
    });
    const ladderConcept = (userId: string, lectureId: string, handle: string, name: string, data: Record<string, unknown> = {}) => prisma.concept.create({
      data: {
        userId, lectureId, semester: 1, subjectMain: SUBJ, handle, name, rank: "A", kind: "Definition", tracked: true, trackedReason: "rank", level: 3, phase: "review",
        lapseCount: 1, cycle: 2, ladderDueDate: new Date(T0 + 5 * 864e5), nextReviewDate: new Date(T0 + 4 * 864e5), lastGradedAt: new Date(T0 - 9 * 864e5),
        lastGapNote: "Die Quadrierung fehlte.", nextFocus: "Abweichung vom Mittelwert", card: CARD(`${name}: ein Kennwert der Statistik.`), ...data,
      },
    });
    const importRun = async (userId: string, anchorId: string, uploadId: string, o: { language?: "german" | "english"; examInDays?: number | null } = {}) => {
      const job = await prisma.backgroundJob.create({ data: { type: "concept_team_import", status: "pending", userId, subjectMain: SUBJ } });
      return (await createRun({
        userId, kind: "import", jobId: job.id, periodKey: `import:${anchorId}`, label: `${SUBJ} · VL 3`, subjectMain: SUBJ, language: o.language ?? "german", input: INPUT(uploadId, anchorId),
      }, importStart({ lectureId: anchorId, uploadId, examInDays: o.examInDays === undefined ? 12 : o.examInDays }), now)).run;
    };
    const ctxOf = (run: Run, taskId: string, at = now) => ({ userId: run.userId, language: run.language, now: at, run, served: null, taskId, warn: () => {} });
    /** The intake as the drainer runs it: claimed (`running`), then the module. */
    const intake = async (runId: string, at = now) => {
      const row = (await prisma.conceptTask.findFirst({ where: { runId, key: INTAKE_KEY } }))!;
      await prisma.conceptTask.update({ where: { id: row.id }, data: { status: "running" } });
      return { out: await intakeModule.run(ctxOf((await readRun(runId))!, row.id, at), (await readTask(row.id)) as never), taskId: row.id };
    };
    /** The executor's end of a code task: its follow-ups enqueued, the task done, the run settled. */
    const complete = async (runId: string, userId: string, taskId: string, followUps: Parameters<typeof enqueueTasks>[1]) => {
      const enq = await enqueueTasks({ id: runId, userId }, followUps, now);
      await prisma.conceptTask.update({ where: { id: taskId }, data: { status: "done", finishedAt: now } });
      await refreshReadiness(runId, now);
      await settleRun(runId, now);
      return enq;
    };
    const taskStatus = async (runId: string, key: string) => (await prisma.conceptTask.findFirst({ where: { runId, key }, select: { status: true } }))?.status;
    const pick = (row: Record<string, unknown> | null, keys: readonly string[]) => JSON.stringify(keys.map((k) => row?.[k] ?? null));
    const ladderOf = (ids: string[]) => Promise.all(ids.map(async (id) => pick(await prisma.concept.findUnique({ where: { id } }), LADDER))).then((x) => x.join("\n"));
    const lectureOf = (id: string) => prisma.conceptLecture.findUnique({ where: { id } });
    const sourcesOf = (userId: string, uploadId: string) => prisma.conceptSource.count({ where: { userId, uploadId } });

    // §1 the intake on a two-topic ladder upload
    console.log("the intake (import mode) on a two-topic ladder upload");
    const a = await mkUser();
    const UP = "vl3-ladder-upload";
    const bytes = await deckPdf(SAMPLES);
    const original = url("vl3-stichproben.pdf", bytes);
    const files = [{ url: original, mimeType: PDF, name: "vl3-stichproben.pdf" }, { url: url("vl3-kopie.pdf", bytes), mimeType: PDF, name: "vl3-kopie.pdf" }];
    const a1 = await lecture(a, UP, "Lagemaße", material(files));
    const a2 = await lecture(a, UP, "Streuungsmaße", material(files));
    const concepts = [(await ladderConcept(a, a1.id, "K1", "Mittelwert")).id, (await ladderConcept(a, a2.id, "K2", "Standardabweichung")).id];
    const r1 = await importRun(a, a1.id, UP);
    await prisma.conceptLecture.update({ where: { id: a1.id }, data: { buildRunId: r1.id } });   // startBackfill's, where null
    const ladderBefore = await ladderOf(concepts);
    const lecturesBefore = [pick(await lectureOf(a1.id), LECTURE), pick(await lectureOf(a2.id), LECTURE)].join();

    const first = await intake(r1.id);
    const { out } = first;
    const readers = out.followUps.filter((t) => t.role === "reader");
    check("the intake ends done; a duplicate file skipped with its notice", out.status === "done" && out.warnings.some((x) => x.includes("vl3-kopie.pdf") && x.includes("übersprungen")), out);
    const sources = await prisma.conceptSource.findMany({ where: { userId: a } });
    check("ONE source with 31 pages, under the OLD upload id, archived at the ladder's own URL",
      sources.length === 1 && sources[0].uploadId === UP && sources[0].archiveUrl === original && sources[0].pageCount === 31 && sources[0].subjectMain === SUBJ
        && (await prisma.conceptSourcePage.count({ where: { userId: a, sourceId: sources[0].id } })) === 31, sources);
    const run1 = (await readRun(r1.id))!;
    const row1 = await prisma.conceptRun.findUnique({ where: { id: r1.id } });
    check("the import day's caps in the run input (every key), beside startBackfill's", CAP_KEYS.every((k) => k in run1.input) && run1.input.uploadId === UP && run1.input.lectureId === a1.id,
      Object.keys(run1.input));
    check("the call cap rises from the import's 40 to an upload's of 31 pages (80); the summary keeps the text pages",
      r1.callCap === TEAM_RUN_CAPS.import && run1.callCap === 80 && JSON.parse(row1!.summary).textPages === 31, [run1.callCap, row1?.summary]);
    const claimed1 = [await lectureOf(a1.id), await lectureOf(a2.id)];
    check("both topic lectures claimed (importing, buildRunId), also the one startBackfill left null",
      claimed1.every((l) => l?.buildState === "importing" && l.buildRunId === r1.id), claimed1.map((l) => [l?.buildState, l?.buildRunId]));
    check("…their ladder columns and his concepts untouched", claimed1.map((l) => pick(l, LECTURE)).join() === lecturesBefore && (await ladderOf(concepts)) === ladderBefore);
    check("the backfill readers: both parts, mode backfill + anchor, class 5 at the intake's priority",
      readers.map((t) => t.key).join() === "reader:0,reader:1" && out.followUps.length === 2 && readers.every((t) => t.input.mode === "backfill" && t.input.lectureId === a1.id
        && t.input.uploadId === UP && t.priorityClass === PRIORITY_CLASS.backfill && t.priority === -12), out.followUps);
    check("the job is processing", (await prisma.backgroundJob.findUnique({ where: { id: r1.id } }))?.status === "processing");
    const enq = await complete(r1.id, a, first.taskId, out.followUps);
    check("c1 still waits for the readers", (await taskStatus(r1.id, C1_KEY)) === "queued" && enq.created.length === 2);

    await prisma.appConfig.update({ where: { userId: a }, data: { conceptKernCap: 6 } });   // caps computed again would differ
    const again = await intake(r1.id, new Date(T0 + 3_600_000));
    const row1b = await prisma.conceptRun.findUnique({ where: { id: r1.id } });
    const enq2 = await enqueueTasks({ id: r1.id, userId: a }, again.out.followUps, now);
    check("a re-run an hour later is idempotent: same keys, one source, input and caps as written, the claim kept",
      again.out.followUps.map((t) => t.key).join() === out.followUps.map((t) => t.key).join() && !enq2.created.length && enq2.existing.length === 2
        && (await sourcesOf(a, UP)) === 1 && (await prisma.conceptSourcePage.count({ where: { userId: a } })) === 31 && row1b?.input === row1?.input
        && row1b?.callCap === 80 && (await lectureOf(a2.id))?.buildRunId === r1.id, enq2);
    await prisma.conceptTask.update({ where: { id: again.taskId }, data: { status: "done" } });

    const counts = await us.knowledgeCounts(r1.id);
    check("knowledgeCounts of the import: its sources (old upload id), both lectures, no unit before the join",
      counts?.sources === 1 && counts.pages === 31 && counts.textPages === 31 && counts.lectures === 2 && counts.units === 0, counts);
    const removed: string[] = [];
    const removeFile = async (u: string) => { removed.push(u); };
    const stop = await us.cancelUploadKnowledge(a, UP, now, { removeFile });
    const fail = await us.failUploadBeforeK1(a, UP, "error", now, { removeFile, push: async () => [] });
    const kept = async () => (await sourcesOf(a, UP)) === 1 && (await prisma.conceptLecture.count({ where: { userId: a, uploadId: UP, buildState: "importing" } })) === 2
      && fs.existsSync(new URL(original));
    check("SK-20: a stop or failure cleanup on an import's upload id removes nothing",
      !stop.removed && !fail.removed && !fail.pushed && !removed.length && (await kept()), { stop, fail, removed });
    await prisma.conceptTask.updateMany({ where: { runId: r1.id, role: "reader" }, data: { status: "failed" } });
    const rt = await readTask((await prisma.conceptTask.findFirst({ where: { runId: r1.id, key: "reader:1" } }))!.id);
    const readerFailed = await TEAM_ROLE_MODULES.reader.onFailed!(ctxOf((await readRun(r1.id))!, rt!.id), rt as never);
    check("SK-18: an import's Reader that read nothing removes nothing", readerFailed.status === "degraded" && (await kept()), readerFailed);
    const team = await lecture(a, "team-up-1", "VL 5 Korrelation", null, { lane: "team", buildState: "ready", buildRunId: "team-up-1" });
    await prisma.conceptSource.create({
      data: { userId: a, uploadId: "team-up-1", ordinal: 1, name: "vl5.pdf", mimeType: PDF, format: "pdf", pageCount: 1, semester: 1, subjectMain: SUBJ, archiveUrl: "file:///x/vl5.pdf", sha256: "x" },
    });
    const teamStop = await us.cancelUploadKnowledge(a, "team-up-1", now, { removeFile });
    check("…a team upload's stop still removes lectures, sources, archive (counter-case)",
      teamStop.removed && teamStop.sources === 1 && removed.join() === "file:///x/vl5.pdf" && !(await lectureOf(team.id)), teamStop);

    // §2 failure ends and skips
    console.log("the intake's failure ends and skips");
    const b = await mkUser();
    /** A one-topic ladder upload whose import fails. */
    const failsWith = async (title: string, content: string | null, language: "german" | "english" = "german") => {
      const l = await lecture(b, `${title}-upload`, title, content);
      const run = await importRun(b, l.id, `${title}-upload`, { language });
      await prisma.conceptLecture.update({ where: { id: l.id }, data: { buildRunId: run.id } });
      const { out: o, taskId } = await intake(run.id);
      const c1 = await taskStatus(run.id, C1_KEY);
      await complete(run.id, b, taskId, o.followUps);
      const [after, job, lec] = [await prisma.conceptRun.findUnique({ where: { id: run.id } }), await prisma.backgroundJob.findUnique({ where: { id: run.id } }), await lectureOf(l.id)];
      const untouched = lec?.buildState === "legacy" && lec.buildRunId === run.id && c1 === "cancelled" && !(await sourcesOf(b, `${title}-upload`)) && o.status === "degraded" && !o.followUps.length;
      return { error: after?.status === "failed" ? after.error : `(${after?.status})`, job: `${job?.status}:${job?.error}`, untouched };
    };
    const pptx = await failsWith("vl4", material([{ url: "file:///nirgends/vl4.pptx", mimeType: "application/vnd.ms-powerpoint", name: "vl4.pptx" }]));
    check("a .pptx original (never downloaded): run failed with the PDF line, job error, c1 cancelled, lecture untouched",
      pptx.error === IMPORT_NEEDS_PDF.de && pptx.job === `error:${IMPORT_NEEDS_PDF.de}` && pptx.untouched, pptx);
    const none = await failsWith("vl5", null, "english");
    check("no archived original, in English: the English line", none.error === IMPORT_NEEDS_PDF.en && none.untouched, none);
    const lost = await failsWith("vl6", await pdfOf("vl6.pdf", { filesExpected: 2 }));
    check("an archive that lost a file (filesExpected 2): the same end", lost.error === IMPORT_NEEDS_PDF.de && lost.untouched, lost);
    const bad = await failsWith("vl7", material([{ url: url("vl7.pdf", new TextEncoder().encode("kein PDF, nur Text über Quartile")), mimeType: PDF, name: "vl7.pdf" }]));
    check("an unreadable original: run failed with the refusal's own text", bad.error === sourceRefusalText("unreadable", "german") && bad.untouched, bad);
    const af = (m: unknown) => archivedFilesOf(JSON.stringify(m));
    check("archivedFilesOf: files[] with a URL, else fileUrl (named by its path); missing over filesExpected",
      JSON.stringify(af({ fileUrl: "file:///a/VL%201%20Median.pdf" })) === `{"files":[{"url":"file:///a/VL%201%20Median.pdf","mimeType":"","name":"VL 1 Median.pdf"}],"missing":false}`
        && af({ fileUrl: "x", files: [{ url: "" }, { url: "u", name: "n.pdf" }], filesExpected: 1 }).files.map((f) => f.url).join() === "u"
        && !af(null).files.length && af({ files: [], filesExpected: 1 }).missing);

    /** An import that cannot start. */
    const skips = async (anchorId: string, uploadId: string) => {
      const run = await importRun(b, anchorId, uploadId);
      const { out: o, taskId } = await intake(run.id);
      const [c1, row] = [await taskStatus(run.id, C1_KEY), await prisma.conceptRun.findUnique({ where: { id: run.id } })];
      await complete(run.id, b, taskId, o.followUps);
      const final = `${(await prisma.conceptRun.findUnique({ where: { id: run.id } }))?.status}:${(await prisma.backgroundJob.findUnique({ where: { id: run.id } }))?.status}`;
      const quiet = o.status === "degraded" && !o.followUps.length && c1 === "cancelled" && row?.input === JSON.stringify(INPUT(uploadId, anchorId)) && row.callCap === TEAM_RUN_CAPS.import
        && final === "degraded:done" && !(await sourcesOf(b, uploadId));
      return { why: o.warnings.join(" "), quiet };
    };
    const tl = await lecture(b, "team-up-2", "VL 8 Regression", await pdfOf("vl8.pdf"), { lane: "team", buildState: "ready", buildRunId: "team-up-2" });
    const teamAnchor = await skips(tl.id, "team-up-2");
    const tlAfter = await lectureOf(tl.id);
    check("a team anchor: degraded, nothing written, its c1 stopped, the run degraded",
      teamAnchor.quiet && teamAnchor.why.includes("team lecture") && tlAfter?.buildState === "ready" && tlAfter.buildRunId === "team-up-2", teamAnchor);
    const gone = await skips("gone-lecture", "vl9-upload");
    check("a gone anchor: degraded, nothing written", gone.quiet && gone.why.includes("gone"), gone);
    const held = { buildState: "importing", buildRunId: "other-run" };
    const busy = [await lecture(b, "vl10-upload", "Quartile", await pdfOf("vl10.pdf"), held)];
    busy.push(await lecture(b, "vl10-upload", "Boxplot", busy[0].sourceMaterialContent, held));
    const claimed = await skips(busy[0].id, "vl10-upload");
    const busyAfter = await Promise.all(busy.map((l) => lectureOf(l.id)));
    check("an upload another run builds: degraded, its lectures, input and sources as they were",
      claimed.quiet && claimed.why.includes("another run builds") && busyAfter.every((l) => l?.buildRunId === "other-run" && l.buildState === "importing"), claimed);
    const pl = await lecture(b, "vl11-upload", "Zusammenhangsmaße", JSON.stringify({ fileUrl: url("vl11-zusammenhang.pdf", await pictureDeck()) }));
    const picture = await intake((await importRun(b, pl.id, "vl11-upload", { examInDays: null })).id);
    const ps = await prisma.conceptSource.findFirst({ where: { userId: b, uploadId: "vl11-upload" } });
    const tr = picture.out.followUps.filter((t) => t.role === "transcriber");
    const fileUrl = String(JSON.parse(pl.sourceMaterialContent ?? "{}").fileUrl);
    check("fileUrl alone: its source named by the path; a picture page's transcriber, class 5, no-exam priority",
      !!ps && ps.name === fileUrl.split("/").pop() && ps.name.endsWith("-vl11-zusammenhang.pdf") && ps.archiveUrl === fileUrl && tr.length === 1 && tr[0].input.uploadId === "vl11-upload"
        && picture.out.followUps.every((t) => t.priorityClass === PRIORITY_CLASS.backfill && t.priority === -10_000), picture.out.followUps);

    // §3 cards, coverage and c2 in an import run
    console.log("cards, coverage and c2 in an import run");
    const c = await mkUser();
    const UP3 = "vl12-ladder-upload";
    const [k1, k2] = [await lecture(c, UP3, "Streuungsmaße", null, { buildState: "importing" }), await lecture(c, UP3, "Lagemaße", null, { buildState: "importing" })];
    const r3 = await importRun(c, k1.id, UP3);
    await prisma.conceptLecture.updateMany({ where: { id: { in: [k1.id, k2.id] } }, data: { buildRunId: r3.id } });
    const mapped = await ladderConcept(c, k1.id, "K1", "Varianz", { buildState: "pending", runId: r3.id, cardKind: "Definition", tier: "T1", pageFrom: 2, pageTo: 2, moduleCode: "STAT1" });
    const three = [mapped.id, (await ladderConcept(c, k1.id, "K2", "Spannweite")).id, (await ladderConcept(c, k2.id, "K3", "Median")).id];
    const fact = (handle: string, tier: string, value: string) => prisma.conceptFact.create({
      data: { userId: c, conceptId: mapped.id, lectureId: k1.id, runId: r3.id, handle, type: "definition", facet: "definition", tier, subject: "Varianz", relation: "ist", value,
        text: `Varianz ist ${value}`, anchor: `Varianz ist ${value}`, page: 2, status: "verified", match: "exact" },
    });
    const [f1, f2] = [await fact("F1", "T1", "die mittlere quadrierte Abweichung vom Mittelwert"), await fact("F2", "T2", "in quadrierten Einheiten angegeben")];
    const before3 = await ladderOf(three);
    const run3 = (await readRun(r3.id))!;
    const c1Row = (await prisma.conceptTask.findFirst({ where: { runId: r3.id, key: C1_KEY } }))!;
    const done = await completeUnits(ctxOf(run3, c1Row.id), r3.id, three);
    const rev = await prisma.conceptCardRevision.findFirst({ where: { userId: c, conceptId: mapped.id } });
    const mem = new Map((await prisma.conceptMemory.findMany({ where: { userId: c } })).map((m) => [m.unitId, m]));
    const [m1, m2] = [mem.get(f1.id), mem.get(f2.id)];
    check("completeUnits in an import run: rev 1, reason backfill, the mapped unit built (an unmapped one never)",
      done.join() === mapped.id && rev?.rev === 1 && rev.reason === "backfill" && (await prisma.concept.findUnique({ where: { id: mapped.id } }))?.buildState === "built", [done, rev?.reason]);
    check("…its T1 fact introduced: phase new, its intake day (Thursday) as BOTH dates", m1?.phase === "new" && !m1.sweepOnly && !!m1.ladderDueDate
      && m1.ladderDueDate.getTime() === m1.nextReviewDate?.getTime() && m1.ladderDueDate.toISOString().startsWith("2026-10-14T22:00"), m1);
    check("…its T2 fact sweep-only, without a date (K-L6)", m2?.sweepOnly === true && m2.ladderDueDate === null && m2.nextReviewDate === null, m2);
    check("…the v1 card and every ladder column unchanged, on all three concepts", (await ladderOf(three)) === before3);
    const tlec = await lecture(c, "team-up-3", "VL 13 Konfidenzintervalle", null, { lane: "team", buildState: "building", buildRunId: "team-up-3" });
    await createRun({ userId: c, kind: "upload", jobId: "team-up-3", subjectMain: SUBJ, input: { uploadId: "team-up-3" } }, [], now);
    const teamUnit = (handle: string, name: string, tier: string, buildState: string) => prisma.concept.create({ data: {
      userId: c, lectureId: tlec.id, semester: 1, subjectMain: SUBJ, handle, name, rank: "B", kind: "Definition", cardKind: "Definition", card: "{}", lane: "team", tier, buildState, runId: "team-up-3",
    } });
    const [tu, tb] = [await teamUnit("K1", "Konfidenzintervall", "T1", "pending"), await teamUnit("K2", "Signifikanzniveau", "T2", "built")];
    await completeUnits(ctxOf((await readRun("team-up-3"))!, c1Row.id), "team-up-3", [tu.id]);
    check("…an upload run's unit: reason build, its v1 projection written (counter-case)",
      (await prisma.conceptCardRevision.findFirst({ where: { conceptId: tu.id } }))?.reason === "build" && (await prisma.concept.findUnique({ where: { id: tu.id } }))?.card !== "{}");

    check("IN_BUILD: uploadUnits of the import leaves unmapped ladder concepts out", (await us.uploadUnits(c, UP3)).map((u) => u.id).join() === mapped.id);
    check("…a team upload's units are all read, whatever their state", (await us.uploadUnits(c, "team-up-3")).map((u) => u.id).sort().join() === [tu.id, tb.id].sort().join());
    const set = await prisma.conceptFactSet.create({ data: { userId: c, conceptId: mapped.id, lectureId: k1.id, runId: r3.id, handle: "S1", name: "Streuungsmaße", tier: "T1", size: 2, status: "complete" } });
    await prisma.conceptMemory.create({ data: { userId: c, conceptId: mapped.id, lectureId: k1.id, semester: 1, subjectMain: SUBJ, unitKind: "set", unitId: set.id, tier: "T1" } });
    type Studied = { rows: { T1: { set: number; fact: number; slots: number } }; topics: { lectureId: string; units: number }[] };
    const studied = async (input: Record<string, unknown>) => {
      await barrierModule.run(ctxOf({ ...run3, input }, c1Row.id), { ...(await readTask(c1Row.id))!, input: { uploadId: UP3, stage: "c1" } } as never);
      return Promise.all([k1.id, k2.id].map(async (id) => JSON.parse((await lectureOf(id))?.coverage ?? "{}").studied as Studied));
    };
    const [at3, at3b] = await studied({ ...run3.input, setRowSlots: 3 });
    const [at2] = await studied(run3.input);
    check("c1's coverage counts a set row at the input's setRowSlots (3), else 2; on every topic lecture",
      at3.rows.T1.set === 1 && at3.rows.T1.fact === 1 && at3.rows.T1.slots === 4 && at2.rows.T1.slots === 3 && JSON.stringify(at3b) === JSON.stringify(at3), [at3?.rows, at2?.rows]);
    check("…and its topics count the mapped unit only (IN_BUILD)", at2.topics.length === 1 && at2.topics[0].lectureId === k1.id && at2.topics[0].units === 1, at2.topics);

    const c2out = await barrierModule.run(ctxOf({ ...run3, input: { ...run3.input, setRowSlots: 3 } }, c1Row.id), { ...(await readTask(c1Row.id))!, key: "c2", input: { uploadId: UP3, stage: "c2" } } as never);
    const [k1c2, k2c2] = [await lectureOf(k1.id), await lectureOf(k2.id)];
    check("c2's studied coverage prices the set row at the run's 3 too (c1 just stored 2)", (JSON.parse(k1c2?.coverage ?? "{}").studied as Studied).rows.T1.slots === 4);
    check("c2 moves both importing topics on; the one without a unit settles ready",
      k2c2?.buildState === "ready" && ["facts", "ready"].includes(k1c2?.buildState ?? "") && !c2out.warnings.some((x) => x.includes("no units")), [k1c2?.buildState, k2c2?.buildState, c2out.warnings]);
    await settleLectures(c, r3.id, [k1.id], null);
    check("an unmapped ladder concept (buildState \"\") never degrades its lecture", (await lectureOf(k1.id))?.buildState === "ready");
    await ladderConcept(c, k1.id, "K4", "Interquartilsabstand", { buildState: "unbuilt", runId: r3.id });
    await prisma.conceptLecture.update({ where: { id: k1.id }, data: { buildState: "facts" } });
    await settleLectures(c, r3.id, [k1.id], null);
    check("…a mapped unit left unbuilt does (counter-case)", (await lectureOf(k1.id))?.buildState === "degraded");
  } finally {
    w.close();
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nteamimport: all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
