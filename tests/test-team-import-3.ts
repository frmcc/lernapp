// @suite teamimport
/**
 * Konzept-Lernen team engine P11 — starting „Nachbauen“ (book §4.6 „import“, §5.6, §6.1; D59): concept-backfill.ts and what
 * it touches in concept-team-runs.ts, concept-queue-queries.ts, concept-team-queue.ts and team-night-upkeep.ts.
 * DB-backed (throwaway SQLite; no dotenv, no Turso, no model call, no drain). Statistics only.
 */
// SECTIONS (grep "  // §"): §1 the request · §2 start by target · §3 oldest exam first · §4 two calls at once
//   §5 „Im Bau“ · §6 stop, resume, delete · §7 an import's class · §8 the night's retries
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const json = (v: unknown) => JSON.stringify(v);
const PDF = "application/pdf";

/** While armed, two calls creating the same import run meet first (§4): both have read before either writes. */
let armed = false;
const waiting = new Map<string, () => void>();
let jobDeletes = 0;
async function meet({ kind, periodKey: key }: { kind?: unknown; periodKey?: unknown }): Promise<void> {
  if (!armed || kind !== "import" || typeof key !== "string") return;
  const other = waiting.get(key);
  if (other) { waiting.delete(key); return other(); }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => { waiting.delete(key); resolve(); }, 5_000);
    waiting.set(key, () => { clearTimeout(timer); resolve(); });
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-import-3-test-"));
  const dbUrl = `file:${path.join(dir, "import3.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    // src/lib/db.ts takes this client (§4: creates meet, job deletes are counted).
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        conceptRun: { async create({ args, query }) { await meet(args.data as { kind?: unknown; periodKey?: unknown }); return query(args); } },
        backgroundJob: { async deleteMany({ args, query }) { const r = await query(args); jobDeletes += r.count; return r; } },
      },
    });
    const { prisma } = await import("../src/lib/db");
    const B = await import("../src/lib/concepts/concept-backfill");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const Q = await import("../src/lib/concepts/concept-queue-queries");
    const { enqueueTasks } = await import("../src/lib/concepts/concept-team-queue");
    const { knowledgeRetries } = await import("../src/lib/team/team-night-upkeep");
    const { C1_KEY, GROUP, INTAKE_KEY, RUN_CLASS, groupDep, importPriority } = await import("../src/lib/concepts/concept-team-dag");
    const { PRIORITY_CLASS, TEAM_RUN_CAPS } = await import("../src/lib/concepts/concept-team-contract");
    const { MODULE_CODE_MAX, moduleCodeOf } = await import("../src/lib/concepts/concept-facts");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

    const TUE = dayOfIso("2026-11-10");
    const at = (day: number, hour = 10, min = 0) => new Date(berlinDateOfDay(day).getTime() + (hour * 60 + min) * 60_000);
    const NOW = at(TUE, 10);
    let seq = 0;
    async function account(tag: string) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      await prisma.appConfig.create({ data: { userId: user.id, conceptEngine: "team", conceptsOverride: true, language: "german" } });
      return user.id;
    }
    const url = (name: string) => `https://files.example.test/${name}.pdf`;
    const pdf = (name: string) => json({ fileUrl: "", files: [{ url: url(name), mimeType: PDF, name: `${name}.pdf` }] });   // files[] alone counts
    /** A ladder lecture (schema defaults); an upload's topics share its material. */
    const lecture = (userId: string, uploadId: string, title: string, day: number, data: Record<string, unknown> = {}) => prisma.conceptLecture.create({
      data: { userId, uploadId, semester: 1, subjectMain: "Statistik I", title, status: "ready", sourceMaterialContent: pdf(uploadId), createdAt: at(day, 9, ++seq), ...data },
    });
    const runStatus = async (id: string) => (await prisma.conceptRun.findUnique({ where: { id } }))?.status;
    const st = async (runId: string, key: string) => (await prisma.conceptTask.findFirst({ where: { runId, key } }))?.status;
    const buildRun = (...ls: { id: string }[]) => Promise.all(ls.map(async (l) => (await prisma.conceptLecture.findUnique({ where: { id: l.id } }))?.buildRunId));
    const NONE = json({ enqueued: 0, lectureIds: [] });

    // §1 the request
    console.log("§1 the request");
    const X = "x".repeat(MODULE_CODE_MAX);
    const same = [{ lectureId: "cm1abc23def456ghi789jkl0m" }, { lectureId: "a".repeat(200) }, { moduleCode: "S:statistik-i" }, { moduleCode: X }, { all: true }];
    const ok: [unknown, unknown][] = [...same.map((b): [unknown, unknown] => [b, b]), [{ moduleCode: "  M5 " }, { moduleCode: "M5" }], [{ moduleCode: ` ${X} ` }, { moduleCode: X }],
      [{ lectureId: "l-1_a", moduleCode: null }, { lectureId: "l-1_a" }], [{ all: true, note: "egal" }, { all: true }]];
    const bad: unknown[] = [
      null, "all", [{ all: true }], {}, { all: false }, { all: "true" }, { lectureId: "" }, { lectureId: "a".repeat(201) },
      { lectureId: "lec 1" }, { lectureId: 7 }, { moduleCode: "" }, { moduleCode: "   " }, { moduleCode: `${X}y` }, { moduleCode: 5 },
      { lectureId: "l1", all: true }, { lectureId: "l1", moduleCode: "M5" }, { moduleCode: "M5", all: true }, { lectureId: null, all: null },
    ];
    check("backfillRequestOf: one of lectureId (cuid-like ≤ 200), moduleCode (trimmed ≤ MODULE_CODE_MAX), all: true; null absent",
      ok.every(([b, want]) => json(B.backfillRequestOf(b)) === json(want)), ok.map(([b]) => B.backfillRequestOf(b)));
    check("…null: no object, none or two keys, empty, too long, spaced, non-string, all ≠ true",
      bad.every((b) => B.backfillRequestOf(b) === null), bad.filter((b) => B.backfillRequestOf(b) !== null));
    check("BACKFILL_SHAPE names the three bodies; the job type", ["{lectureId", "{moduleCode", "{all: true}"].every((w) => B.BACKFILL_SHAPE.includes(w))
      && B.TEAM_IMPORT_JOB_TYPE === "concept_team_import");

    // §2 start by target
    console.log("§2 start by target");
    const u = await account("nachbau");
    const a1 = await lecture(u, "up-a", "Varianz", TUE - 30);
    const a2 = await lecture(u, "up-a", "Standardabweichung", TUE - 30);
    const b1 = await lecture(u, "up-b", "Regression", TUE - 29, { subjectMain: "Statistik II", sourceMaterialContent: json({ fileUrl: url("b"), files: [] }) });
    const m1 = await lecture(u, "up-m", "Konfidenzintervall", TUE - 28, { subjectMain: "Statistik III", moduleCode: "M7" });
    const d1 = await lecture(u, "up-d", "Median", TUE - 27, { sourceMaterialContent: json({ fileUrl: "", files: [{ name: "verloren.pdf", mimeType: PDF }] }) });
    await lecture(u, "up-g", "Modus", TUE - 27, { sourceMaterialContent: null });
    await lecture(u, "up-h", "Quartil", TUE - 26, { sourceMaterialContent: "{kein json" });
    await lecture(u, "up-e", "Spannweite", TUE - 26);
    await lecture(u, "up-e", "Interquartilsabstand", TUE - 26, { buildRunId: "run-elsewhere" });   // claimed elsewhere
    const f1 = await lecture(u, "up-f", "Schiefe", TUE - 25);
    await prisma.conceptRun.create({ data: { userId: u, kind: "import", periodKey: `import:${f1.id}`, status: "failed", priorityClass: 5, callCap: 40 } });
    const t1 = await lecture(u, "up-t", "Kovarianz", TUE - 24, { lane: "team", buildState: "ready" });
    const stranger = await account("fremd");
    const s1 = await lecture(stranger, "up-s", "Kurtosis", TUE - 24);
    const columns = async () => json(await prisma.conceptLecture.findMany({ orderBy: { id: "asc" }, omit: { buildRunId: true, updatedAt: true } }));
    const before = await columns();
    const start = (target: Parameters<typeof B.startBackfill>[1], who = u) => B.startBackfill(who, target, NOW);

    const r1 = await start({ lectureId: a2.id });
    const runA = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "import", periodKey: `import:${a1.id}` } });
    const jobA = await prisma.backgroundJob.findUnique({ where: { id: runA.id } });
    const tasksA = (await prisma.conceptTask.findMany({ where: { runId: runA.id }, orderBy: { key: "asc" } }))
      .map((t) => [t.key, t.role, t.priorityClass, t.priority, JSON.parse(t.input), JSON.parse(t.deps)]);
    check("a topic lecture's upload: ONE run on its oldest topic, both topics started in order", json(r1) === json({ enqueued: 1, lectureIds: [a1.id, a2.id] }), r1);
    check("…both take the run as their buildRunId", json(await buildRun(a1, a2)) === json([runA.id, runA.id]));
    check("…its job: the type, pending, his, subject, the anchor's title", json(jobA && [jobA.type, jobA.status, jobA.userId, jobA.subjectMain, jobA.subjectSub])
      === json([B.TEAM_IMPORT_JOB_TYPE, "pending", u, "Statistik I", "Varianz"]), jobA);
    check("…its run: the job's id, class 5, cap 40, label, language", json([runA.jobId, runA.priorityClass, runA.callCap, runA.label, runA.subjectMain, runA.language, runA.status])
      === json([runA.id, RUN_CLASS.import, TEAM_RUN_CAPS.import, "Statistik I · Varianz", "Statistik I", "german", "queued"]) && RUN_CLASS.import === PRIORITY_CLASS.backfill, runA);
    check("…its input: the OLD upload id, anchor, topics, semester, module code, titles", json(JSON.parse(runA.input)) === json({
      uploadId: "up-a", lectureId: a1.id, lectureIds: [a1.id, a2.id], semester: 1, moduleCode: moduleCodeOf("Statistik I"), lectureTitle: "Varianz · Standardabweichung",
    }), runA.input);
    const last = importPriority(null);
    check("…its start: the intake (import mode, class 5, no exam: last), c1 waiting for it, read, build", json(tasksA) === json([
      [C1_KEY, "barrier", 5, last, { uploadId: "up-a", lectureId: a1.id, stage: C1_KEY }, [INTAKE_KEY, groupDep(GROUP.read), groupDep(GROUP.build)]],
      [INTAKE_KEY, "intake", 5, last, { mode: "import", lectureId: a1.id, uploadId: "up-a" }, []]]), tasksA);
    check("a second call for that upload enqueues nothing", json(await start({ lectureId: a1.id })) === NONE);
    const nulls = [await start({ lectureId: t1.id }), await start({ lectureId: s1.id }), await start({ lectureId: "no-such" })];
    check("null (404) for his team lecture, a foreign one, an unknown id", nulls.every((r) => r === null), nulls);
    check("a ladder lecture naming no archived file: 0, not null", json(await start({ lectureId: d1.id })) === NONE);
    const byDerived = await start({ moduleCode: moduleCodeOf("Statistik III") });
    const byCode = await start({ moduleCode: "M7" });
    check("a module: a stored moduleCode wins over the derived one", json(byDerived) === NONE && json(byCode) === json({ enqueued: 1, lectureIds: [m1.id] }), [byDerived, byCode]);
    const all = await start({ all: true });
    const runB = await prisma.conceptRun.findFirst({ where: { userId: u, periodKey: `import:${b1.id}` } });
    check("all: the rest (a fileUrl alone counts), none of the skipped; then nothing",
      json(all) === json({ enqueued: 1, lectureIds: [b1.id] }) && (await buildRun(b1))[0] === runB?.id && json(await start({ all: true })) === NONE, all);
    check("one run and job per started upload (+ the seeded failed run), none tried for a skipped one, none the stranger's",
      jobDeletes === 0 && (await prisma.conceptRun.count({ where: { userId: u, kind: "import" } })) === 4 && (await prisma.backgroundJob.count({ where: { userId: u } })) === 3
      && (await prisma.conceptRun.count({ where: { userId: stranger } })) === 0);
    const after = await columns();
    check("no lecture column but buildRunId written", after === before, { before, after });

    // §3 oldest exam first
    console.log("§3 oldest exam first");
    const v = await account("klausuren");
    const w1 = await lecture(v, "up-w", "Bedingte Wahrscheinlichkeit", TUE - 60, { subjectMain: "Wahrscheinlichkeitsrechnung" });
    const x1 = await lecture(v, "up-x1", "Lagemaße", TUE - 50);
    const x2 = await lecture(v, "up-x2", "Streuungsmaße", TUE - 40);
    const y1 = await lecture(v, "up-y", "Regression", TUE - 10, { subjectMain: "Statistik II" });
    const z1 = await lecture(v, "up-z", "Bayes-Statistik", TUE - 5, { subjectMain: "Statistik III" });
    const exam = (subjectMain: string, day: number, semester = 1) => ({ userId: v, semester, subjectMain, date: new Date(`${isoOfDay(day)}T00:00:00Z`) });
    await prisma.exam.createMany({ data: [
      exam("Statistik I", TUE + 40), exam("Statistik I", TUE + 20), exam("Statistik II", TUE + 5), exam("Statistik III", TUE),
      exam("Statistik I", TUE + 2, 2), exam("Wahrscheinlichkeitsrechnung", TUE - 1),
    ] });
    const ordered = (await start({ all: true }, v))!;
    check("oldest exam first (anchor's semester + subject; today counts, past/other semester not), then older anchor, none last",
      ordered.enqueued === 5 && json(ordered.lectureIds) === json([z1.id, y1.id, x1.id, x2.id, w1.id]), ordered);
    const vRuns = await prisma.conceptRun.findMany({ where: { userId: v }, select: { periodKey: true, tasks: { where: { key: INTAKE_KEY }, select: { priority: true } } } });
    const prio = (l: { id: string }) => vRuns.find((r) => r.periodKey === `import:${l.id}`)?.tasks[0]?.priority;
    check("…one pending job each; intake priority −days to that exam (today 0), none −10000", vRuns.length === 5 && prio(z1) === 0 && prio(y1) === importPriority(5)
      && prio(x1) === importPriority(20) && prio(x2) === importPriority(20) && prio(w1) === importPriority(null) && importPriority(null) === -10_000
      && (await prisma.backgroundJob.count({ where: { userId: v, type: B.TEAM_IMPORT_JOB_TYPE, status: "pending" } })) === 5, [z1, y1, x1, x2, w1].map(prio));

    // §4 two calls at once
    console.log("§4 two calls at once");
    const c = await account("gleichzeitig");
    const p = [await lecture(c, "up-p1", "Varianzanalyse", TUE - 9), await lecture(c, "up-p1", "Post-hoc-Tests", TUE - 9), await lecture(c, "up-p2", "Korrelation", TUE - 8),
      await lecture(c, "up-p3", "Chi-Quadrat-Test", TUE - 7)];
    armed = true;
    jobDeletes = 0;
    const both = (await Promise.all([start({ all: true }, c), start({ all: true }, c)])).map((r) => r!);
    armed = false;
    const cRuns = await prisma.conceptRun.findMany({ where: { userId: c, kind: "import" }, select: { id: true, periodKey: true } });
    const cJobs = await prisma.backgroundJob.findMany({ where: { userId: c }, select: { id: true } });
    check("Promise.all of two calls: one run per upload — they met at each create, the loser's job deleted, uncounted",
      both[0].enqueued + both[1].enqueued === 3 && cRuns.length === 3 && jobDeletes === 3, { both, runs: cRuns.length, jobDeletes });
    check("…no orphan job: one per run, under the run's id", cJobs.length === 3 && cJobs.every((j) => cRuns.some((r) => r.id === j.id)), cJobs);
    const runOf = (l: { id: string }) => cRuns.find((r) => r.periodKey === `import:${l.id}`)?.id;
    check("…each lecture answered once, its buildRunId its upload's run", json([...both[0].lectureIds, ...both[1].lectureIds].sort()) === json(p.map((l) => l.id).sort())
      && json(await buildRun(...p)) === json([runOf(p[0]), runOf(p[0]), runOf(p[2]), runOf(p[3])]));

    // §5 „Im Bau“
    console.log("§5 „Im Bau“");
    const k = await account("imbau");
    const team = (title: string, day: number, data: Record<string, unknown> = {}) => lecture(k, `up-${++seq}`, title, day, { lane: "team", buildState: "ready", ...data });
    const run = (data: Record<string, unknown>) => prisma.conceptRun.create({ data: { userId: k, kind: "upload", priorityClass: 1, callCap: 10, ...data } });
    const ownRun = (l: { uploadId: string }, status: string, day: number) => run({ id: l.uploadId, jobId: l.uploadId, status, createdAt: at(day) });
    // P10's team cases (tests/test-concept-ui-queue-2.ts §2 has them all).
    const l1 = await team("Varianz", TUE - 5, { buildState: "building" });
    const l2 = await team("Kovarianz", TUE - 4);
    await ownRun(l2, "running", TUE - 4);
    const l4 = await team("Modus", TUE - 6);
    await run({ kind: "import", periodKey: `import:${l4.id}`, status: "parked" });
    const l5 = await team("Quantil", TUE - 2, { buildRunId: "run-l5" });
    await run({ id: "run-l5", status: "queued" });
    await lecture(k, "legacy-8", "Lageparameter", TUE - 8, { buildState: "building" });   // ladder, „building“, no run
    const l9 = await team("Kurtosis", TUE - 9, { buildState: "degraded" });
    await ownRun(l9, "cancelled", TUE - 9);
    const l10 = await team("Varianzzerlegung", TUE - 11);
    await ownRun(l10, "cancelled", TUE - 11);
    await run({ kind: "import", periodKey: `import:${l10.id}`, status: "done", createdAt: at(TUE - 2) });
    /** A ladder upload a Nachbauen run builds (its buildRunId on every topic). */
    async function rebuilt(titles: string[], day: number, status: string, buildState = "importing") {
      const r = await run({ kind: "import", periodKey: `import:${titles[0]}`, status, priorityClass: 5 });
      const uploadId = `legacy-${++seq}`;
      const ls: { id: string }[] = [];
      for (const t of titles) ls.push(await lecture(k, uploadId, t, day, { buildState, buildRunId: r.id }));
      return ls;
    }
    const open = await rebuilt(["Lagemaße", "Streuung"], TUE - 12, "running");
    const failedImport = await rebuilt(["Konfidenzintervall"], TUE - 13, "failed");
    const stopped = await rebuilt(["Teststärke"], TUE - 14, "cancelled");
    const doneImport = await rebuilt(["Effektstärke"], TUE - 15, "done", "ready");
    const m6 = await lecture(k, "legacy-6", "Normalverteilung", TUE - 16);
    await run({ kind: "import", periodKey: `import:${m6.id}`, status: "cancelled", priorityClass: 5 });   // only its period key names it
    const m7 = await lecture(k, "legacy-7", "t-Verteilung", TUE - 17, { buildState: "importing" });    // a state, no run
    const building = await runs.buildingLectureIds(k);
    check("buildingLectureIds: P10's cases, plus ladder lectures an open or stopped (newest) Nachbauen builds, oldest first",
      json(building) === json([stopped[0].id, open[0].id, open[1].id, l9.id, l4.id, l1.id, l2.id, l5.id]), building);
    check("…never a failed or done import's, one only a period key names, a ladder state alone",
      [failedImport[0].id, doneImport[0].id, m6.id, m7.id].every((id) => !building.includes(id)));

    // §6 stop, resume, delete
    console.log("§6 stop, resume, delete");
    const control = (req: Parameters<typeof Q.controlQueue>[1]) => Q.controlQueue(u, req, NOW);
    const refused = (r: Awaited<ReturnType<typeof Q.controlQueue>>) => (r.ok ? "ok" : `${r.status} ${r.error}`);
    const stop = await control({ action: "stop", lectureId: a2.id });
    check("stop by a ladder lecture a Nachbauen builds: run and waiting tasks stop, nothing removed, „Im Bau“ shows both stopped",
      stop.ok && json(stop.removed) === "[]" && !stop.kick && (await runStatus(runA.id)) === "cancelled" && (await st(runA.id, INTAKE_KEY)) === "cancelled"
      && (await st(runA.id, C1_KEY)) === "cancelled" && (await prisma.conceptLecture.count({ where: { uploadId: "up-a" } })) === 2
      && [a1.id, a2.id].every((id) => stop.view.lectures.some((x) => x.lectureId === id && x.state === "stopped")), refused(stop));
    const resume = await control({ action: "resume", lectureId: a1.id });
    check("resume by the anchor: run reopens, intake queued, kick", resume.ok && resume.kick && (await runStatus(runA.id)) === "running" && (await st(runA.id, INTAKE_KEY)) === "queued");
    check("404 for his ladder lecture no Nachbauen builds, as before", refused(await control({ action: "stop", lectureId: d1.id })) === "404 lecture");
    await control({ action: "stop", runId: runA.id });
    await prisma.conceptLecture.delete({ where: { id: a1.id } });   // the anchor goes, its sibling stays
    const live = await control({ action: "resume", runId: runA.id });
    check("resume by run id after the anchor's delete: its sibling names it — it revives", live.ok && (await runStatus(runA.id)) === "running");
    await control({ action: "stop", runId: runA.id });
    await prisma.conceptLecture.delete({ where: { id: a2.id } });
    check("…once no lecture names it: 404 {error:\"lecture\"}, still stopped",
      refused(await control({ action: "resume", runId: runA.id })) === "404 lecture" && (await runStatus(runA.id)) === "cancelled");
    const runP = runOf(p[0]) as string;
    await enqueueTasks({ id: runP, userId: c }, [{ key: `link:${p[0].id}`, role: "linker", priorityClass: 5, input: { lectureId: p[0].id } }], NOW);
    const night = await runs.createRun({ userId: c, kind: "night", periodKey: "night:2026-11-10" }, [{ key: "ra:x", role: "author_relearn", priorityClass: 3, input: { lectureId: p[0].id } }], NOW);
    await runs.cancelRunsForLecture(c, p[0].id, NOW);
    check("delete the anchor while a sibling remains: the run goes on (intake, c1 queued); tasks naming the lecture stop (its link, another run's)",
      (await runStatus(runP)) !== "cancelled" && (await st(runP, INTAKE_KEY)) === "queued" && (await st(runP, C1_KEY)) === "queued"
      && (await st(runP, `link:${p[0].id}`)) === "cancelled" && (await st(night.run.id, "ra:x")) === "cancelled");
    await prisma.conceptLecture.delete({ where: { id: p[0].id } });
    const gone = await runs.cancelRunsForLecture(c, p[1].id, NOW);
    check("…the last topic lecture's delete stops it", gone.runIds.includes(runP) && (await runStatus(runP)) === "cancelled" && (await st(runP, INTAKE_KEY)) === "cancelled");

    // §7 an import's class
    console.log("§7 an import's class");
    const e = await account("klasse");
    const mk = async (kind: "import" | "upload" | "night", periodKey: string) => (await runs.createRun({ userId: e, kind, periodKey }, [], NOW)).run;
    const [imp, upl, ngt] = [await mk("import", "import:klasse"), await mk("upload", "up:klasse"), await mk("night", "night:2026-11-11")];
    const follow = (key: string, priorityClass: number) => ({ key, role: "builder" as const, priorityClass, input: {} });
    for (const r of [imp, upl, ngt]) await enqueueTasks(r, [follow("build:a:0", 1), follow("build:b:0", 0), follow("build:c:0", 6)], NOW);
    const classes = async (runId: string) => json((await prisma.conceptTask.findMany({ where: { runId }, orderBy: { key: "asc" }, select: { priorityClass: true } })).map((t) => t.priorityClass));
    const got = [await classes(imp.id), await classes(upl.id), await classes(ngt.id)];
    check("enqueueTasks: an import run's follow-up at class 1 (or 0) lands at 5, one above stays; an upload's and a night's as given",
      json(got) === json(["[5,5,6]", "[1,0,6]", "[1,0,6]"]), got);

    // §8 the night's retries
    console.log("§8 the night's retries");
    const n = await account("nacht");
    const unit = async (lectureId: string, name: string, buildState: string, lane = "ladder") => (await prisma.concept.create({
      data: { userId: n, lectureId, semester: 1, subjectMain: "Statistik I", handle: `K${++seq}`, name, rank: "A", card: "{}", buildState, lane },
    })).id;
    /** A ladder upload an import run rebuilt, both left degraded. */
    async function degraded(title: string, day: number, units: [string, string][]) {
      const r = await prisma.conceptRun.create({ data: { userId: n, kind: "import", periodKey: `import:${title}`, status: "degraded", priorityClass: 5, callCap: 40, callCount: 40 } });
      const l = await lecture(n, `legacy-${++seq}`, title, day, { buildState: "degraded", buildRunId: r.id });
      const ids: string[] = [];
      for (const [name, buildState] of units) ids.push(await unit(l.id, name, buildState));
      return { lecture: l, run: r, ids };
    }
    const settled = await degraded("Lagemaße", TUE - 20, [["Mittelwert", "built"], ["Median", ""]]);          // Median: no import mapped it
    const pending = await degraded("Streuungsmaße", TUE - 19, [["Varianz", "built"], ["Spannweite", "pending"]]);
    const busy = await degraded("Zusammenhangsmaße", TUE - 18, [["Korrelation", "built"]]);
    await prisma.conceptTask.create({ data: { runId: busy.run.id, userId: n, key: "verify:x:0", role: "verifier", priorityClass: 5, status: "queued" } });
    const broke = await degraded("Verteilungen", TUE - 17, [["Normalverteilung", "unbuilt"]]);
    const failedBuilder = (runId: string, priorityClass: number, ids: string[]) => prisma.conceptTask.create({ data: { runId, userId: n, key: "build:theory:0", role: "builder",
      groupKey: "build", priorityClass, status: "failed", attempts: 3, input: json({ unitIds: ids, mode: "units" }) } });
    const importTask = await failedBuilder(broke.run.id, 5, broke.ids);
    const plain = await lecture(n, "legacy-plain", "Quantile", TUE - 16, { buildState: "degraded" });
    const teamL = await lecture(n, "up-team", "Kovarianz", TUE - 15, { lane: "team", buildState: "ready", buildRunId: "up-team" });
    await prisma.conceptRun.create({ data: { id: "up-team", userId: n, kind: "upload", status: "degraded", priorityClass: 1, callCap: 40, callCount: 40 } });
    const uploadTask = await failedBuilder("up-team", 1, [await unit(teamL.id, "Kovarianz", "unbuilt", "team")]);
    const kn = await knowledgeRetries(n, isoOfDay(TUE), NOW);
    const state = async (l: { id: string }) => (await prisma.conceptLecture.findUnique({ where: { id: l.id } }))?.buildState;
    check("a degraded rebuilt lecture whose only unsettled concept is an unmapped ladder one is ready", (await state(settled.lecture)) === "ready" && kn.lectures === 1, kn);
    check("…not one with a pending unit, a verify open in its buildRunId run, or no Nachbauen",
      (await state(pending.lecture)) === "degraded" && (await state(busy.lecture)) === "degraded" && (await state(plain)) === "degraded");
    const it = await prisma.conceptTask.findUniqueOrThrow({ where: { id: importTask.id } });
    const brokeRun = await prisma.conceptRun.findUniqueOrThrow({ where: { id: broke.run.id } });
    check("a failed import builder: revived at class 5, nightRetry, unit pending, run reopened with room",
      it.status === "queued" && it.priorityClass === PRIORITY_CLASS.backfill && JSON.parse(it.input).nightRetry === isoOfDay(TUE)
      && (await prisma.concept.findUniqueOrThrow({ where: { id: broke.ids[0] } })).buildState === "pending" && brokeRun.status === "running" && brokeRun.callCap >= 44, it);
    const ut = await prisma.conceptTask.findUniqueOrThrow({ where: { id: uploadTask.id } });
    check("…an upload's builder as before: class 3", ut.status === "queued" && ut.priorityClass === PRIORITY_CLASS.night && kn.builders === 2, ut);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall checks passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
