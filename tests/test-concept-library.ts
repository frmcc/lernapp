// @suite conceptlibrary
/**
 * Konzept-Lernen P13: `concept-library-queries.ts › fetchLibrarySummary` (book §6.7, D73), SEC-03's error texts
 * (`concept-error-text.ts`, `concept-team-policy.ts › taskErrorText`), an import run's `concept-team-studied.ts ›
 * studiedViews`, the library route as text. A throwaway SQLite (`prisma db push`), a fixed `now`, no dotenv, no model call;
 * statistics only. The other account (engine ladder) must leak nowhere.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dayOfIso, isoOfDay } from "../src/lib/concepts/concept-calendar";
import { CARD_VERSION } from "../src/lib/concepts/concept-card";
import * as E from "../src/lib/concepts/concept-error-text";
import { moduleCodeOf } from "../src/lib/concepts/concept-facts";
import { withDayExams } from "../src/lib/concepts/library-sync";
import { SourceRefusal, sourceRefusalText } from "../src/lib/concepts/concept-page-model";
import { TEAM_TASK_ERRORS as TE, TEAM_TASK_ERRORS_EN as TEN, taskErrorText } from "../src/lib/concepts/concept-team-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const HOUR = 3_600_000;
/** While set, this model's calls for this account throw. */
const failing = { userId: "", model: "" };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-library-test-"));
  const url = `file:${path.join(dir, "library.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${url}`], { stdio: "pipe" });
    process.env.DATABASE_URL = url; // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) }).$extends({
      query: { $allModels: { async $allOperations({ model, args, query }) {
        if (failing.userId && model === failing.model && (args as { where?: { userId?: unknown } }).where?.userId === failing.userId) throw new Error(`probe: ${model}`);
        return query(args);
      } } },
    });
    await run();
  } finally {
    await (await import("../src/lib/db")).prisma.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary: all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { IMPORT_NEEDS_PDF } = await import("../src/lib/team/team-intake");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { fetchConceptLibrary } = await import("../src/lib/concepts/concept-queries");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { fetchQueueStatus } = await import("../src/lib/concepts/concept-queue-queries");
  const { studiedViews } = await import("../src/lib/concepts/concept-team-studied");
  const { lectureBuildView, lectureNumberOf } = await import("../src/lib/concepts/concept-team-view");
  const { accessForUser } = await import("../src/lib/access/access");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

  console.log("§1 what a stored error may show (SEC-03)");
  const LANGS = ["german", "english"] as const;
  const GENERIC = { german: "unerwarteter Fehler", english: "unexpected error" };
  const pick = (t: { de: string; en: string }, l: string) => (l === "english" ? t.en : t.de);
  const R = E.SOURCE_REFUSAL_TEXT, NEEDS = E.NEEDS_PDF_TEXT;
  check("a task reason stored in either language → his (German for any other)", (Object.keys(TE) as (keyof typeof TE)[]).every((k) =>
    [TE[k], TEN[k]].every((s) => taskErrorText(s, "german") === TE[k] && taskErrorText(s, "english") === TEN[k] && taskErrorText(s, "french") === TE[k])));
  check("nothing stored → null", LANGS.every((l) => taskErrorText(null, l) === null && taskErrorText("", l) === null));
  const CODES = ["format", "scan", "empty", "unreadable", "encrypted"] as const;
  check("needs-PDF, each refusal: either language, „vl3.pdf: “-prefixed or not → his",
    [NEEDS, ...CODES.map((c) => R[c])].every((t) => [t.de, t.en].every((s) => LANGS.every((l) =>
      taskErrorText(s, l) === pick(t, l) && taskErrorText(`vl3.pdf: ${s}`, l) === `vl3.pdf: ${pick(t, l)}`)))
    && taskErrorText(`Teil 2: vl3.pdf: ${R.empty.de}`, "english") === `Teil 2: vl3.pdf: ${R.empty.en}`);
  const STACK = "TypeError: Cannot read properties of undefined (reading 'units')\n    at reduceJoin (/srv/app/src/lib/team/team-backfill-join.ts:88:14)";
  const other = ["no_units", STACK, " ", `${R.scan.de} (Seite 3)`, `: ${R.scan.de}`, `${"x".repeat(256)}: ${R.scan.de}`,
    `Error: boom\n    at f (/srv/app/x.ts:1:1): ${NEEDS.de}`, `${TE.cap}.`];
  check("anything else (codes, a stack, more text, a bad prefix) → generic",
    other.every((s) => LANGS.every((l) => taskErrorText(s, l) === GENERIC[l])) && js(E.RUN_ERROR_GENERIC) === js({ de: GENERIC.german, en: GENERIC.english }));
  check("userRunText: user texts only; runErrorText: a missing language → the other", E.userRunText(null, "german") === null
    && E.userRunText("no_units", "german") === null && E.userRunText(TE.permanent, "german") === null && E.userRunText(R.encrypted.en, "german") === R.encrypted.de
    && E.runErrorText("nur", "english", { de: { k: "nur" }, en: {} }) === "nur" && E.runErrorText("only", "german", { de: {}, en: { k: "only" } }) === "only");
  const hash = createHash("sha256").update(js(R)).digest("hex").slice(0, 16);
  check("SOURCE_REFUSAL_TEXT = REFUSAL_TEXT at 47e765c (hash) = sourceRefusalText", hash === "7502b0257eb7a3eb"
    && CODES.every((c) => sourceRefusalText(c, "german") === R[c].de && sourceRefusalText(c, "english") === R[c].en && new SourceRefusal(c).message === R[c].de), hash);
  check("NEEDS_PDF_TEXT = team-intake.ts › IMPORT_NEEDS_PDF", js(NEEDS) === js(IMPORT_NEEDS_PDF));

  // the world on Wednesday 11.11.2026
  const TODAY = dayOfIso("2026-11-11");
  const at = (day: number, hour = 9, min = 0) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR + min * 60_000);
  const NOW = at(TODAY, 10);
  let seq = 0;
  const account = async (tag: string, conceptEngine: string) => {
    const u = await prisma.user.create({ data: { email: `${tag}@example.test` } });
    await prisma.appConfig.create({ data: { userId: u.id, conceptsOverride: true, conceptEngine } });
    return u.id;
  };
  const A = await account("lib-a", "team"), B = await account("lib-b", "ladder");
  type Mod = { semester: number; subjectMain: string };
  type Row = Record<string, unknown>;
  const S2 = { semester: 3, subjectMain: "Statistik II" }, S1 = { semester: 2, subjectMain: "Statistik I" }, W = { semester: 3, subjectMain: "Wahrscheinlichkeitsrechnung" };
  const ARCHIVE = js({ fileUrl: "gs://b/vl.pdf", files: [{ url: "gs://b/vl.pdf" }] });
  const lecture = (userId: string, uploadId: string, mod: Mod, title: string, createdAt: Date, data: Row = {}) =>
    prisma.conceptLecture.create({ data: { userId, uploadId, ...mod, title, createdAt, status: "ready", ...data } });
  type Lec = Awaited<ReturnType<typeof lecture>>;
  const team = (moduleCode: string, buildRunId: string) => ({ lane: "team", buildState: "ready", moduleCode, buildRunId });
  const concept = (l: Lec, name: string, data: Row = {}) => prisma.concept.create({ data: { userId: l.userId, lectureId: l.id, semester: l.semester,
    subjectMain: l.subjectMain, handle: `K${++seq}`, name, rank: "B", card: js({ v: CARD_VERSION, definition: name, plans: [] }), ...data } });
  type C = Awaited<ReturnType<typeof concept>>;
  const own = (c: C) => ({ userId: c.userId, conceptId: c.id, lectureId: c.lectureId });
  const fact = (c: C, subject: string, data: Row = {}) => prisma.conceptFact.create({ data: { ...own(c), handle: `F${++seq}`, type: "definition", facet: "definition",
    subject, text: `${subject}.`, anchor: subject, page: 3, status: "verified", ...data } });
  const set = (c: C, status = "complete") => prisma.conceptFactSet.create({ data: { ...own(c), handle: `S${++seq}`, name: "Lagemaße", size: 3, status } });
  const row = (c: C, data: Row = {}) => prisma.conceptMemory.create({ data: { ...own(c), semester: c.semester, subjectMain: c.subjectMain, unitKind: "fact",
    unitId: `u${++seq}`, tier: "T1", ...data } });
  const runRow = (userId: string, id: string, kind: string, status: string, data: Row = {}) =>
    prisma.conceptRun.create({ data: { id, userId, kind, status, jobId: id, priorityClass: 2, callCap: 40, ...data } });
  const task = (runId: string, data: Row = {}) => prisma.conceptTask.create({ data: { runId, userId: A, key: `t${++seq}`, role: "builder", priorityClass: 2, status: "done", ...data } });
  const studied = (topics: { lectureId: string; t1: number }[]) => js({ studied: { topics, t1UnitsWithout: [{ name: "Kurtosis" }] } });
  const exam = (userId: string, mod: Mod, day: number) => prisma.exam.create({ data: { userId, ...mod, date: berlinDateOfDay(day) } });
  const profile = (userId: string, mod: Mod, moduleCode: string, data: Row = {}) =>
    prisma.conceptModuleProfile.create({ data: { userId, ...mod, moduleCode, confirmedAt: NOW, ...data } });
  const edge = (userId: string, a: C, b: C, type: string, status: string, fromModule = "M5") =>
    prisma.conceptEdge.create({ data: { userId, fromId: a.id, toId: b.id, type, basis: "reasoning", status, origin: "linker", fromModule, toModule: "M5" } });

  // Statistik II (M5): a team upload of two topics (VL 1), one still building (VL 2)
  await runRow(A, "up-1", "upload", "done");
  const L1a = await lecture(A, "up-1", S2, "Streuungsmaße", at(TODAY - 14, 9, 1), { ...team("M5", "up-1"), sourceMaterialContent: ARCHIVE });
  const L1b = await lecture(A, "up-1", S2, "Lageparameter", at(TODAY - 14, 9, 2), team("M5", "up-1"));
  await prisma.conceptLecture.updateMany({ where: { uploadId: "up-1" }, data: { coverage: studied([{ lectureId: L1a.id, t1: 3 }, { lectureId: L1b.id, t1: 1 }]) } });
  const T = { lane: "team", cardKind: "Definition", runId: "up-1" };
  const varianz = await concept(L1a, "Varianz", { ...T, kern: true }), sd = await concept(L1a, "Standardabweichung", T);
  const range = await concept(L1a, "Spannweite", { ...T, kern: true, mergedIntoId: sd.id });
  const median = await concept(L1b, "Median", { ...T, kern: true }), modus = await concept(L1b, "Modus", T);
  // taught: verified, anchored exactly, verified picture facts; open: the figure, the unconfirmed unmuted picture
  for (const [c, subject, data] of [[varianz, "Varianz", {}], [varianz, "Stichprobe", { status: "anchored" }], [varianz, "Population", { status: "anchored", match: "fuzzy" }],
    [sd, "Wurzel", { status: "dropped" }],
    [sd, "Boxplot", { status: "figure_pending", anchorKind: "figure", match: "figure" }], [sd, "Streudiagramm", { anchorKind: "image", verifiedBy: "pro", risk: true }],
    [sd, "Histogramm", { anchorKind: "image", verifiedBy: "student" }], [sd, "Dichte", { anchorKind: "image", verifiedBy: "pro", muted: true }],
    [sd, "IQR", { anchorKind: "image", status: "unverified" }], [range, "Max - Min", {}], [median, "Median", {}]] as [C, string, Row][]) await fact(c, subject, data);
  await set(varianz); await set(sd, "partial"); await set(sd, "dropped"); await set(range);
  await runRow(A, "up-2", "upload", "running");
  const L2 = await lecture(A, "up-2", S2, "Konfidenzintervalle", at(TODAY - 1), { ...team("M5", "up-2"), buildState: "building" });
  await task("up-2"); await task("up-2", { role: "verifier", status: "running" });
  await exam(A, S2, TODAY - 30); await exam(A, S2, TODAY + 20); await exam(A, { semester: 4, subjectMain: "Statistik III" }, TODAY + 40);
  await profile(A, S2, "M5", { teil: 1 }); await profile(A, S2, "M5", { teil: 2, confirmedAt: null });

  // Statistik I (M3): only a passed exam; its profile names „ m5 “: closer than semester 1's, unlike semester 4's
  const mean = await concept(await lecture(A, "up-s1", S1, "Deskriptive Statistik", at(TODAY - 200), team("M3", "up-s1")), "Mittelwert", { lane: "team" });
  const later = { phase: "review", ladderDueDate: at(TODAY + 60, 0), nextReviewDate: at(TODAY + 60, 0) };
  for (const data of [{}, {}, { unitKind: "core" }, { muted: true }, { sweepOnly: true }, { tier: "T2" }]) await row(mean, { ...later, ...data });
  await exam(A, S1, TODAY - 100);
  await profile(A, S1, "M3", { successorCode: " m5 " });
  await profile(A, { semester: 1, subjectMain: "Grundlagen" }, "M1", { successorCode: "M5" });
  await profile(A, { semester: 4, subjectMain: "Statistik III" }, "M7", { successorCode: "M5" });
  await edge(A, varianz, sd, "SAME_AS", "proposed"); await edge(A, mean, median, "EXTENDS", "proposed", "M3");
  await edge(A, modus, median, "SAME_AS", "rejected"); await edge(A, varianz, median, "CONFUSED_WITH", "proposed");

  // Wahrscheinlichkeitsrechnung (derived code): ladder uploads five days apart, a Nachbauen per case
  let wDay = TODAY - 80;
  const ladder = (uploadId: string, title: string, data: Row = {}) =>
    lecture(A, uploadId, W, title, at((wDay += 5)), { lane: "ladder", buildState: "legacy", sourceMaterialContent: ARCHIVE, ...data });
  const imp = (id: string, uploadId: string, anchor: Lec, status: string, error: string | null = null, data: Row = {}) =>
    runRow(A, id, "import", status, { periodKey: `import:${anchor.id}`, input: js({ uploadId, lectureId: anchor.id }), error, createdAt: at(TODAY - 3), ...data });
  const W0a = await ladder("lu-0", "Zufallsexperimente"), W0b = await lecture(A, "lu-0", W, "Ereignisse", at(wDay, 9, 1), { sourceMaterialContent: ARCHIVE });
  const W1a = await ladder("lu-1", "Bedingte Wahrscheinlichkeit", { buildRunId: "imp-1" }), W1b = await lecture(A, "lu-1", W, "Satz von Bayes", at(wDay, 9, 1), { buildRunId: "imp-1" });
  await imp("imp-1", "lu-1", W1a, "degraded");   // ended with failed steps: rebuilt all the same
  await prisma.conceptLecture.updateMany({ where: { uploadId: "lu-1" }, data: { coverage: studied([{ lectureId: W1a.id, t1: 2 }, { lectureId: W1b.id, t1: 1 }]) } });
  const kw = await concept(W1a, "Bayes-Formel", { lane: "team", kern: true, cardKind: "Definition", runId: "imp-1" });
  await concept(W1a, "Bedingte Wahrscheinlichkeit", { kern: true, tracked: true, runId: "imp-1" });   // a mapped ladder concept
  await concept(W1a, "Unabhängigkeit");
  const intake = (day: number, data: Row = {}) => row(kw, { phase: "new", ladderDueDate: at(day, 0), nextReviewDate: at(day, 0), ...data });
  await intake(TODAY + 10); await intake(TODAY + 12); await intake(TODAY + 14, { muted: true }); await intake(TODAY + 15, { sweepOnly: true }); await intake(TODAY + 16, { phase: "learning" });
  const Wn: Record<number, Lec> = {};
  for (const [n, status, error, data] of [[15, "done"], [2, "failed", NEEDS.de], [3, "failed", NEEDS.en, { language: "english" }], [4, "failed", `vl3.pdf: ${R.scan.de}`],
    [5, "failed", TE.permanent], [6, "failed", STACK], [7, "cancelled"], [8, "running"], [14, "failed", TE.runFailed]] as [number, string, string?, Row?][]) {
    Wn[n] = await ladder(`lu-${n}`, `Verteilung ${n}`, { buildRunId: `imp-${n}` });
    await imp(`imp-${n}`, `lu-${n}`, Wn[n], status, error ?? null, data);
  }
  const [W15, W2, W3, W4, W5, W6, W7, W8, W14] = [15, 2, 3, 4, 5, 6, 7, 8, 14].map((n) => Wn[n]);
  await imp("imp-4old", "lu-4", W4, "failed", STACK, { periodKey: "import:gone", createdAt: at(TODAY - 9) });   // older: never shown
  await prisma.conceptLecture.update({ where: { id: W8.id }, data: { title: "Erwartungswert", buildState: "importing", coverage: studied([{ lectureId: W8.id, t1: 4 }]) } });
  await task("imp-8", { role: "intake" }); await task("imp-8", { role: "reader", status: "running" });
  const W9 = await ladder("lu-9", "Varianz", { sourceMaterialContent: js({ text: "Folientext" }) });   // no original archived
  const W10 = await ladder("lu-10", "Markow-Ketten", { buildRunId: "imp-gone" });                     // its run housekept
  await concept(W10, "Übergangsmatrix", { lane: "team", runId: "imp-gone" });
  const W11 = await ladder("lu-11", "Stetige Verteilungen", { sourceMaterialContent: js({ files: [{ url: "gs://b/w11.pdf" }] }) });
  await runRow(A, "up-w", "upload", "done");
  const WT = await lecture(A, "up-w", W, "Gesetz der großen Zahlen", at(TODAY - 5), team("", "up-w"));
  await row(await concept(WT, "Konvergenz", { lane: "team", runId: "up-w" }), { phase: "new", ladderDueDate: at(TODAY + 11, 0) });   // an upload's unit
  const W12 = await lecture(A, "lu-12", W, "Normalverteilung", new Date(NOW.getTime() - 3 * HOUR), { status: "building" });   // stale, never swept here

  // the other account (engine ladder)
  const BR = await lecture(B, "b-1", S2, "Regression", at(TODAY - 10));
  const BX = await lecture(B, "b-x", W, "Grenzwertsatz", at(TODAY - 100), { buildRunId: "up-1", coverage: studied([{ lectureId: "b", t1: 9 }]) });
  await edge(B, await concept(BR, "Regressionsgerade"), await concept(BR, "Residuum"), "SAME_AS", "proposed");
  await exam(B, W, TODAY - 5);
  await profile(B, W, "W1"); await profile(B, { semester: 2, subjectMain: "Analysis" }, "B9", { successorCode: "M5" });
  await runRow(B, "imp-b", "import", "failed", { periodKey: "import:b", input: js({ uploadId: "lu-0" }), error: STACK });

  console.log("§2 the lectures");
  const ladderBefore = js(await fetchConceptLibrary(B, NOW));
  const tables = async () => js(await Promise.all([prisma.conceptLecture, prisma.concept, prisma.conceptMemory, prisma.conceptRun]
    .map((t) => (t as unknown as { findMany: (a: unknown) => Promise<unknown> }).findMany({ orderBy: { id: "asc" } }))));
  const before = await tables();
  const sum = await fetchLibrarySummary(A, NOW);
  const lec = (l: Lec) => sum.lectures.find((x) => x.id === l.id);
  const all = await prisma.conceptLecture.findMany({ where: { userId: A }, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
  check("his lectures of both lanes newest first (a stale building one too), not the other's",
    sum.engine === "team" && js(sum.lectures.map((l) => l.id)) === js(all.map((l) => l.id)) && sum.lectures[0].id === W12.id && lec(W12)?.status === "building"
    && lec(L2)?.status === "ready" && !lec(BR) && !lec(BX));
  const numbers = await Promise.all(all.map((l) => lectureNumberOf(l)));
  check("„VL n“ = lectureNumberOf; topics share it", sum.lectures.every((l, i) => l.lectureNo === numbers[i])
    && [L1a, L1b, L2, W0a, W0b, W1b, W12].map((l) => lec(l)?.lectureNo).join() === "1,1,2,1,1,2,16", sum.lectures.map((l) => l.lectureNo));
  const DERIVED = moduleCodeOf(W.subjectMain);
  check("module code (derived where none), upload, title, semester, created", lec(L1b)?.moduleCode === "M5"
    && lec(W0a)?.moduleCode === DERIVED && lec(WT)?.moduleCode === DERIVED && lec(L1a)?.uploadId === "up-1"
    && lec(L1a)?.semester === 3 && lec(L1a)?.createdAt === L1a.createdAt.toISOString());
  check("hasSource: a fileUrl only", [L1a, W0a, W11, W9, L1b].map((l) => lec(l)?.hasSource).join() === "true,true,false,false,false");
  const counts = (l: Lec) => Object.values(lec(l)?.counts ?? {}).join();
  check("counts over unmerged concepts: Kern, all, taught facts, live sets, open taps",
    [L1a, L1b, W1a, W1b].map(counts).join(" ") === "1,2,5,2,2 1,2,1,0,0 2,3,0,0,0 0,0,0,0,0", [L1a, L1b, W1a, W1b].map(counts));
  const gen = (ls: Lec[]) => ls.map((l) => lec(l)?.generation).join();
  check("generation team: team, Nachbauen done or degraded, its run housekept",
    gen([L1a, L2, WT, W1a, W1b, W15, W10]) === Array(7).fill("team").join(), gen([L1a, L2, WT, W1a, W1b, W15, W10]));
  check("…ladder: none, failed, stopped, running", gen([W0a, W0b, W2, W3, W4, W5, W6, W7, W8, W9, W11, W12, W14]) === Array(13).fill("ladder").join());
  const view = (l: Lec, language: "german" | "english") => lectureBuildView(l.id, { userId: A, now: NOW, language });
  check("build = lectureBuildView (his language) for exactly buildingLectureIds",
    js(lec(L2)?.build) === js(await view(L2, "german")) && lec(L2)?.build?.message === "Karten werden gebaut … 1/2" && js(lec(W8)?.build) === js(await view(W8, "german"))
    && lec(W8)?.build?.runId === "imp-8" && lec(W7)?.build?.state === "stopped" && sum.lectures.filter((l) => l.build).length === 3 && !("studied" in (lec(W8)?.build ?? {})));
  const rebuild = (l: Lec) => js(lec(l)?.rebuildError);
  check("rebuildError, no retry: needs-PDF (stored DE, EN), the newest refusal, too large",
    rebuild(W2) === js({ text: NEEDS.de, retry: false }) && rebuild(W3) === rebuild(W2) && rebuild(W4) === js({ text: `vl3.pdf: ${R.scan.de}`, retry: false })
    && rebuild(W5) === js({ text: TE.permanent, retry: false }));
  check("…retry: a stack (generic), a task reason", rebuild(W6) === js({ text: GENERIC.german, retry: true }) && rebuild(W14) === js({ text: TE.runFailed, retry: true }));
  check("…null otherwise (the other's run naming his upload too)", [L1a, W15, W7, W8, W0a, W10].every((l) => rebuild(l) === "null"));
  check("no internal text in the answer", !/TypeError|\/srv\/app/.test(js(sum)));

  console.log("§3 the modules");
  const mod = (code: string) => sum.modules.find((m) => m.moduleCode === code);
  const [mS1, mS2, mW] = [mod("M3"), mod("M5"), mod(DERIVED)];
  const each = (key: string) => [mS1, mS2, mW].map((m) => js((m as Row | undefined)?.[key])).join();
  check("modules per semester × subject, in that order, named by the subject",
    js(sum.modules.map((m) => [m.semester, m.moduleName, m.subjectMain])) === js([S1, S2, W].map((m) => [m.semester, m.subjectMain, m.subjectMain])));
  check("lectureCount = its uploads", each("lectureCount") === "1,2,16", each("lectureCount"));
  check("profile: confirmed, default (a Teil unconfirmed), missing", each("profile") === '"confirmed","default","missing"');
  check("dormant: Exam rows, all passed", each("dormant") === "true,false,false");
  // [2026-12-01] the summary plans no day: its modules carry no exam rows, the desk fills them from the day view it holds
  const dayExams = (await fetchDayPlan(A, NOW)).view?.exams ?? [];
  const withDay = withDayExams(sum, dayExams), dS2 = withDay?.modules.find((m) => m.moduleCode === "M5");
  check("exams: none from the summary; `withDayExams` puts the day view's rows on their module's card", dayExams.length === 2 && sum.modules.every((m) => m.exams.length === 0)
    && js(dS2?.exams) === js(dayExams.filter((e) => e.subjectMain === S2.subjectMain)) && dS2?.exams.length === 1 && withDay?.modules.flatMap((m) => m.exams).length === 1
    && js(withDay?.lectures) === js(sum.lectures) && js(withDay?.modules.map((m) => ({ ...m, exams: [] }))) === js(sum.modules));
  check("…no day view yet, or no summary: as it came", withDayExams(sum, null) === sum && withDayExams(null, dayExams) === null
    && withDayExams(sum, [])?.modules.every((m) => m.exams.length === 0) === true);
  check("predecessor: the closest earlier profile naming „ m5 “, its live T1 rows",
    each("predecessor") === `null,${js({ moduleCode: "M3", semester: 2, activeFacts: 3 })},null`, each("predecessor"));
  check("open proposals: SAME_AS/EXTENDS proposed, either end", each("openProposals") === "1,2,0");
  check("backfillable: what a Nachbauen would start", each("backfillable") === "0,0,3", each("backfillable"));
  check("backfill: imported new live rows, latest intake day",
    each("backfill") === `null,null,${js({ pending: 2, until: isoOfDay(TODAY + 12) })}`, each("backfill"));

  console.log("§4 his language, reads only, a failing day view, the ladder account");
  check("the summary wrote nothing", (await tables()) === before);
  await prisma.appConfig.update({ where: { userId: A }, data: { language: "english" } });
  const en = await fetchLibrarySummary(A, NOW);
  const enOf = (l: Lec) => en.lectures.find((x) => x.id === l.id);
  check("in English: rebuild texts and the build line", [W2, W3, W4, W5, W6, W14].map((l) => enOf(l)?.rebuildError?.text).join("|")
    === [NEEDS.en, NEEDS.en, `vl3.pdf: ${R.scan.en}`, TEN.permanent, GENERIC.english, TEN.runFailed].join("|") && enOf(L2)?.build?.message === "Building cards … 1/2"
    && js(enOf(L2)?.build) === js(await view(L2, "english")));
  await prisma.appConfig.update({ where: { userId: A }, data: { language: "german" } });
  const logged: unknown[] = [], log = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  Object.assign(failing, { userId: A, model: "ConceptRunde" });
  const broken = await fetchLibrarySummary(A, NOW).finally(() => { failing.userId = ""; console.error = log; });
  // [2026-12-01] the day plan is not read here (it kept the library waiting, and failed with it): its tables may fail
  check("a failing day plan: the summary never reads it — nothing logged, the summary as before", logged.length === 0 && js(broken) === js(sum), logged.length);
  const ladderAfter = await fetchConceptLibrary(B, NOW);
  check("the ladder account: the ladder's library, unchanged", (await accessForUser(B)).conceptEngine === "ladder"
    && (await accessForUser(A)).conceptEngine === "team" && js(ladderAfter) === ladderBefore && !("engine" in ladderAfter) && !("modules" in ladderAfter)
    && ladderAfter.lectures.length === 2 && ladderAfter.lectures[0].concepts.length === 2);

  console.log("§5 studied coverage of an import run");
  const views = await studiedViews([{ id: "imp-1", jobId: "imp-1", kind: "import" }, { id: "up-1", jobId: "up-1", kind: "upload" }, { id: "imp-7", jobId: "imp-7", kind: "import" }]);
  const titles = (id: string) => views.get(id)?.topics.map((t) => `${t.title}:${t.t1}`).join();
  check("an import run finds its lectures by their build run", titles("imp-1") === "Bedingte Wahrscheinlichkeit:2,Satz von Bayes:1"
    && js(views.get("imp-1")?.t1UnitsWithout) === js(["Kurtosis"]), titles("imp-1"));
  check("…an upload run by its upload id only; no coverage, no entry",
    titles("up-1") === "Streuungsmaße:3,Lageparameter:1" && !views.has("imp-7"), titles("up-1"));
  const badge = (await fetchQueueStatus(A, null, NOW)).lectures.find((l) => l.lectureId === W8.id);
  check("a running Nachbauen's queue badge carries it", !!badge?.studied && badge.studied.topics[0].title === "Erwartungswert"
    && js(badge.studied) === js((await studiedViews([{ id: "imp-8", jobId: "imp-8", kind: "import" }])).get("imp-8")), badge?.studied);

  console.log("§6 GET /api/concepts/library");
  const route = fs.readFileSync(new URL("../src/app/api/concepts/library/route.ts", import.meta.url), "utf8");
  const has = (needle: string) => route.includes(needle), NO_STORE = '{ headers: { "Cache-Control": "private, no-store" } });';
  const inOrder = (...n: string[]) => n.every((x, i) => route.indexOf(x) >= 0 && (i === 0 || route.indexOf(n[i - 1]) < route.indexOf(x)));
  check("force-dynamic GET: 401, one access read, 403, team → summary, else ladder; no kick",
    route.startsWith('export const dynamic = "force-dynamic";') && has("export async function GET()") && !has("function POST") && route.split("accessForUser(").length === 2
    && inOrder("{ status: 401 }", "await accessForUser(userId)", "!access.concepts", "{ status: 403 }", 'if (access.conceptEngine === "team") {',
      "await fetchLibrarySummary(userId, new Date())", `return NextResponse.json(summary, ${NO_STORE}`, "await fetchConceptLibrary(userId)") && !has('"engine"') && !/after\(|startDrainIfIdle/.test(route));
  check("…the ladder's call and response byte for byte",
    has(`    const library = await fetchConceptLibrary(userId);\n    return NextResponse.json(library, ${NO_STORE}\n  } catch (err) {`));
  check("a failure: logged, fixed 500", has('console.error("[concepts/library] read failed:", err);')
    && has('{ error: "Failed to load the concept library" }, { status: 500 }') && !has("err.message"));
}

main().catch((err) => { console.error(err); process.exit(1); });
