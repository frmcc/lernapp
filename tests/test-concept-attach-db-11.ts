// @suite conceptattachdb
/**
 * A seminar of the whole module (owner, 2026-11-05; docs/concepts-attach.md › "Seminare eines Moduls"), part 11 of the
 * attach suite, run with `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no
 * model call, no portal; files made with pdf-lib; statistics only (root rule 12).
 *   §S1 every refusal of POST /api/concepts/seminar in order with its sentence, nothing written by one; a seminar uploaded:
 *       scope module, kind seminar, the module's key, its run of two passes; the same seminar again refused.
 *   §S2 what its call reads: every ready team lecture (never one still building, a ladder lecture or a sheet's file), their
 *       unmerged concepts with „VL n“, the slide titles of their lecture files (a run of equal titles once); by scope.
 *   §S3 what its check reads: the uploads of the lectures the call listed (its L handles) — one whose every concept was
 *       merged into an older one too, so it is never offered a re-map for good —, else the U handles' lectures.
 *   §S4 the focus: foreground across lectures (a mark, a lift), its lowering remark never a background; off gives every
 *       row back; a lecture's section never lists it.
 *   §S5 the view: counts, the card, its foreground, „Neu zuordnen“ once a lecture is ready that the mapping did not list;
 *       each [id] route acts only on its own scope.
 *   §S6 the night: kept while the module has a team lecture, deleted (its rows released) once it has none.
 */
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { BORN_SWEEP, MOD, check, failures, openDb, snapshot, snapshotDiff, world } from "./concept-attach-db-harness";

const js = (x: unknown) => JSON.stringify(x);

async function pdf(pages: readonly (readonly string[])[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const p = doc.addPage([960, 540]);
    lines.forEach((l, i) => p.drawText(l, { x: 60, y: 470 - 40 * i, size: 18, font }));
  }
  return doc.save();
}
const fileOf = (name: string, bytes: Uint8Array) => new File([new Uint8Array(bytes)], name, { type: "application/pdf" });
const formOf = (fields: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};

async function main() {
  const db = await openDb("concept-attach-db-11");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-11.ts: a seminar of the whole module): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const { prepareSeminar, startSeminar } = await import("../src/lib/quiz/concept-team-seminar");
  const mod = await import("../src/lib/concepts/concept-attach-module");
  const store = await import("../src/lib/concepts/concept-attach-store");
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
  const { seminarView, attachScopeOf } = await import("../src/lib/concepts/concept-seminar-queries");
  const { ATTACH_TEXT } = await import("../src/lib/concepts/concept-attach-view");
  const { ATTACH_PER_MODULE_MAX, moduleAttachKey } = await import("../src/lib/concepts/concept-attach");
  const { applyFocus, reconcileFocus } = await import("../src/lib/concepts/concept-focus-store");

  const w = await world(prisma, "seminar");
  const { T, at, date, userId } = w;
  const now = () => at(T, 9);
  const M = { semester: MOD.semester, subjectMain: MOD.subjectMain };
  const KEY = moduleAttachKey(M);
  const de = (k: keyof typeof ATTACH_TEXT) => ATTACH_TEXT[k].de;

  // the module: a ladder lecture (VL 1), two ready team lectures (VL 2, VL 3), one still building (VL 4)
  await prisma.conceptLecture.create({ data: { userId, uploadId: "up-ladder", ...MOD, title: "Altes Format", lane: "ladder", buildState: "ready", createdAt: at(T - 40) } });
  const L1 = await w.lecture(T - 30, "Lagemaße");
  const L2 = await w.lecture(T - 20, "Streuungsmaße");
  const Lb = await w.lecture(T - 2, "Korrelation");
  for (const l of [L1, L2]) await prisma.conceptLecture.update({ where: { id: l.id }, data: { buildState: "ready" } });
  await prisma.conceptLecture.update({ where: { id: Lb.id }, data: { buildState: "building" } });
  const deck = await pdf([["Lagemaße"], ["Der Median teilt die geordneten Werte in zwei Hälften."]]);
  const src = (uploadId: string, ordinal: number, kind = "lecture", sha = `sha-${uploadId}-${ordinal}`) => prisma.conceptSource.create({
    data: { userId, uploadId, ordinal, kind, name: `${uploadId}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 4, ...M, sha256: sha },
  });
  const s1 = await src(L1.uploadId, 1, "lecture", createHash("sha256").update(deck).digest("hex"));
  const s2 = await src(L2.uploadId, 1);
  const sheet = await src(L2.uploadId, 2, "sheet");
  const page = (sourceId: string, n: number, title: string, textless = false) =>
    prisma.conceptSourcePage.create({ data: { sourceId, userId, page: n, title, text: textless ? "" : `Text der Seite ${n}`, textless } });
  await page(s1.id, 1, "Lagemaße"); await page(s1.id, 2, "Median"); await page(s1.id, 3, "Median"); await page(s1.id, 4, "", false);
  await page(s2.id, 1, "Varianz"); await page(s2.id, 2, "Abbildung", true); await page(s2.id, 3, "Standardabweichung");
  await page(sheet.id, 1, "Übungsblatt 2");
  const MED = await w.concept(L1.id, "Median", { pageFrom: 2, tier: "T1" });
  const MEAN = await w.concept(L1.id, "Arithmetisches Mittel", { pageFrom: 3, tier: "T2" });
  const VAR = await w.concept(L2.id, "Varianz", { pageFrom: 1, tier: "T2" });
  const SD = await w.concept(L2.id, "Standardabweichung", { pageFrom: 3, tier: "T3" });
  await w.concept(L2.id, "Median", { pageFrom: 4, mergedIntoId: MED.id });   // merged into L1's: never listed twice
  await w.concept(Lb.id, "Korrelationskoeffizient", { pageFrom: 1 });
  const fMED = await w.fact(MED, "T1", { sourceId: s1.id, page: 2 });
  const fMEAN = await w.fact(MEAN, "T2", { sourceId: s1.id, page: 3 });
  const fVAR = await w.fact(VAR, "T2", { sourceId: s2.id, page: 1 });
  const spaced = (d: number) => ({ stability: 6, reps: 3, lastReviewAt: at(T - 3), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(d), nextReviewDate: date(d) });
  await w.row(MED, fMED.id, spaced(T + 3));
  await w.row(MEAN, fMEAN.id, { tier: "T2", ...spaced(T + 5) });
  await w.row(VAR, fVAR.id, BORN_SWEEP);
  const before = await snapshot(prisma, userId);

  // §S1 the request
  console.log("§S1 POST /api/concepts/seminar: refusals in order, a seminar uploaded");
  const sem = fileOf("Seminar 4 Streuung.pdf", await pdf([["Seminar 4: Streuung", "1. Vergleichen Sie Varianz und Standardabweichung an einem Beispiel.", "2. Wann ist der Median robuster als das Mittel?"]]));
  const opts = { uniPortal: true, fetchFile: async () => { throw new Error("no portal here"); } };
  const refusal = async (form: FormData | null) => { const r = await prepareSeminar(userId, form, opts); return r.ok ? null : [r.status, r.error]; };
  const semForm = (more: Record<string, string | File> = {}) => formOf({ semester: String(M.semester), subjectMain: M.subjectMain, file: sem, ...more });
  // other modules of his: none, only one building, sixteen seminars
  const B = await w.lecture(T - 5, "Bayes", "up-bayes");
  await prisma.conceptLecture.update({ where: { id: B.id }, data: { subjectMain: "Statistik III", buildState: "building" } });
  const F = await w.lecture(T - 5, "Faktoren", "up-full");
  await prisma.conceptLecture.update({ where: { id: F.id }, data: { subjectMain: "Statistik IV", buildState: "ready" } });
  for (let i = 0; i < ATTACH_PER_MODULE_MAX; i++) {
    await w.attach(moduleAttachKey({ semester: M.semester, subjectMain: "Statistik IV" }), "", { scope: "module", kind: "seminar", subjectMain: "Statistik IV" });
  }
  const counts = async () => js([await prisma.conceptAttachment.count({ where: { userId } }), await prisma.conceptRun.count({ where: { userId } })]);
  const counts0 = await counts();
  const cases: [string, () => Promise<unknown>, unknown][] = [
    ["no form", () => refusal(null), [400, de("seminarForm")]],
    ["no module", () => refusal(formOf({ file: sem })), [400, de("seminarForm")]],
    ["a malformed semester", () => refusal(semForm({ semester: "3a" })), [400, de("seminarForm")]],
    ["neither file nor portal file", () => refusal(formOf({ semester: "3", subjectMain: M.subjectMain })), [400, de("seminarForm")]],
    ["a module without a lecture of his", () => refusal(semForm({ subjectMain: "Methodenlehre" })), [409, de("seminarNoLecture")]],
    ["every team lecture still building", () => refusal(semForm({ subjectMain: "Statistik III" })), [409, de("seminarBuilding")]],
    [`${ATTACH_PER_MODULE_MAX} seminars already`, () => refusal(semForm({ subjectMain: "Statistik IV" })), [409, de("seminarFull")]],
    ["a lecture file of the module", () => refusal(semForm({ file: fileOf("VL2.pdf", deck) })), [422, de("seminarLecture")]],
  ];
  for (const [name, got, want] of cases) { const g = await got(); check(`refused: ${name} → ${js(want)}`, js(g) === js(want), g); }
  check("…in English too", js(await refusal(semForm({ subjectMain: "Methodenlehre", language: "english" }))) === js([409, ATTACH_TEXT.seminarNoLecture.en]));
  check("no refusal wrote anything", (await counts()) === counts0, [counts0, await counts()]);
  const started = await startSeminar(userId, semForm(), opts, now());
  if (!started.ok) throw new Error(`seminar: ${js(started)}`);
  const row = await prisma.conceptAttachment.findUniqueOrThrow({ where: { id: started.id } });
  check("a seminar uploaded: scope module, kind seminar, the module's key, its run attach:<id>:1 with two passes",
    row.scope === "module" && row.kind === "seminar" && row.uploadId === KEY && row.semester === M.semester && row.subjectMain === M.subjectMain &&
    row.pages.includes("Vergleichen Sie Varianz") && js(started.module) === js(M) &&
    (await prisma.conceptRun.findUniqueOrThrow({ where: { id: started.runId } })).periodKey === `attach:${started.id}:1` &&
    (await prisma.conceptTask.count({ where: { runId: started.runId, role: "attach_reader" } })) === 2, row);
  check("the same seminar again → 409", js(await refusal(semForm())) === js([409, de("seminarDuplicate")]));

  // §S2 what the call reads
  console.log("§S2 what its call reads");
  const input = await mod.seminarComposeInput(userId, started.id);
  check("LECTURES: the ready team lectures with the library's „VL n“ (the ladder upload counts), never one still building",
    js(input?.lectures) === js(["VL 2 · Lagemaße", "VL 3 · Streuungsmaße"]), input?.lectures);
  check("UNITS: their unmerged concepts in lecture and page order, „VL n“ their topic; the merged twin and the building lecture's none",
    js(input?.units) === js([
      { id: MED.id, name: "Median", topic: "VL 2" }, { id: MEAN.id, name: "Arithmetisches Mittel", topic: "VL 2" },
      { id: VAR.id, name: "Varianz", topic: "VL 3" }, { id: SD.id, name: "Standardabweichung", topic: "VL 3" },
    ]) && input?.unitsLeft === 0, input?.units);
  check("the slide titles of their lecture files only: a run of equal titles once, no untitled or textless page, never the sheet's",
    js(input?.slides.map((s) => [s.sourceId === s1.id ? "s1" : s.sourceId === s2.id ? "s2" : "?", s.page, s.title, s.vl])) ===
      js([["s1", 1, "Lagemaße", 2], ["s1", 2, "Median", 2], ["s2", 1, "Varianz", 3], ["s2", 3, "Standardabweichung", 3]]), input?.slides);
  const lectureFile = await w.attach(L1.uploadId, "", { kind: "seminar" });
  const byScope = [await mod.attachComposeInputFor(userId, started.id), await mod.attachComposeInputFor(userId, lectureFile.id)];
  check("by scope: a module seminar's input, a lecture file's input; another's or a gone one none",
    !!byScope[0] && "scope" in byScope[0] && !!byScope[1] && !("scope" in byScope[1]) && (await mod.attachComposeInputFor(userId, "gone")) === null &&
    (await mod.seminarComposeInput(userId, lectureFile.id)) === null);
  await prisma.conceptAttachment.delete({ where: { id: lectureFile.id } });

  // §S3 what the check reads
  console.log("§S3 what its check reads");
  const vin = await mod.attachVerifyInputFor(userId, started.id, { L1: L1.uploadId, L2: L2.uploadId, U1: VAR.id, U2: SD.id, D1: `${s2.id}|1` });
  check("the uploads of the lectures the call listed (its L handles, never sent), the cited slide's page, scope module",
    vin?.scope === "module" && js(vin.uploads.map((u) => u.uploadId)) === js([L1.uploadId, L2.uploadId]) && vin.slidePages.length === 1 && vin.slidePages[0].title === "Varianz" &&
    js(vin.module) === js(M), vin && { uploads: vin.uploads, slides: vin.slidePages.length });
  const old = await mod.attachVerifyInputFor(userId, started.id, { U1: VAR.id, U2: SD.id });
  check("a keyMap without L handles: the U handles' lectures", js(old?.uploads.map((u) => u.uploadId)) === js([L2.uploadId]), old?.uploads);
  // a review lecture whose every concept the night merged into an older one: listed, no unit — and still in the mapping
  const L4 = await w.lecture(T - 10, "Wiederholung");
  await prisma.conceptLecture.update({ where: { id: L4.id }, data: { buildState: "ready" } });
  await w.concept(L4.id, "Varianz", { mergedIntoId: VAR.id });
  const in4 = await mod.seminarComposeInput(userId, started.id);
  const keyMap4 = Object.fromEntries((in4?.uploads ?? []).map((u, i) => [`L${i + 1}`, u]));
  const vin4 = await mod.attachVerifyInputFor(userId, started.id, { ...keyMap4, U1: VAR.id });
  check("a ready lecture without an unmerged concept: no unit, but listed — its upload stays in the mapping (no re-map offered for good)",
    !!in4 && in4.uploads.includes(L4.uploadId) && !in4.units.some((u) => u.topic === "VL 4") && in4.lectures.some((l) => l.endsWith("Wiederholung")) &&
    !!vin4?.uploads.some((u) => u.uploadId === L4.uploadId), { uploads: in4?.uploads, verified: vin4?.uploads });
  await prisma.concept.deleteMany({ where: { lectureId: L4.id } });
  await prisma.conceptLecture.delete({ where: { id: L4.id } });

  // §S4 the focus
  console.log("§S4 the focus");
  const mapping = {
    gen: 1, uploads: [L1.uploadId, L2.uploadId], extras: [], dropped: 0, passes: [1, 2],
    questions: [
      { key: "K1", no: "1", text: "Vergleichen Sie Varianz und Standardabweichung an einem Beispiel.", page: 1, practice: false, solutionPage: null, slides: [{ sourceId: s2.id, page: 1 }], units: [VAR.id], parts: [] },
      { key: "K2", no: "2", text: "Wann ist der Median robuster als das Mittel?", page: 1, practice: false, solutionPage: null, slides: [], units: [MED.id], parts: [] },
    ],
    statements: [{ key: "S1", quote: "Das arithmetische Mittel ist nicht klausurrelevant.", page: 1, weight: "minus" as const, slides: [], units: [MEAN.id] }],
  };
  await prisma.conceptAttachment.update({ where: { id: started.id }, data: { mapping: JSON.stringify(mapping) } });
  await prisma.conceptRun.update({ where: { id: started.runId }, data: { status: "done" } });
  await prisma.conceptTask.updateMany({ where: { runId: started.runId }, data: { status: "done" } });
  const f1 = await applyFocus(userId, M, now());
  const rows = new Map((await prisma.conceptMemory.findMany({ where: { userId } })).map((r) => [r.unitId, r]));
  check("foreground across lectures: VL 2's spaced row marked, VL 3's born-sweep row lifted; the lowered one untouched (no background)",
    rows.get(fMED.id)?.focus === "fg" && rows.get(fVAR.id)?.focus === "up" && rows.get(fVAR.id)?.sweepOnly === false && rows.get(fVAR.id)?.ladderDueDate !== null &&
    rows.get(fMEAN.id)?.focus === "" && rows.get(fMEAN.id)?.sweepOnly === false && f1.swept === 0, { f1, mean: rows.get(fMEAN.id)?.focus });
  const lectureSection = await attachView(userId, L1.id, { uniPortal: false, now: now() });
  check("a lecture's section never lists it; its focus there has no foreground of it", lectureSection?.attachments.length === 0 && lectureSection?.focus.fg.length === 0, lectureSection?.attachments);
  await store.setAttachFocus(userId, started.id, false, now());
  check("focus off: every row back as it was (bookkeeping aside)", snapshotDiff(before, await snapshot(prisma, userId)).length === 0, snapshotDiff(before, await snapshot(prisma, userId)));
  await store.setAttachFocus(userId, started.id, true, now());

  // §S5 the view and the [id] scope
  console.log("§S5 the view");
  const v = await seminarView(userId, M, { uniPortal: false, now: now() });
  const card = v.attachments[0];
  check("the module's view: two ready lectures, one building, cap 16, the card ready with its questions' concepts (units only), no remap yet",
    v.scope === "module" && v.lectures === 2 && v.building === 1 && v.max === ATTACH_PER_MODULE_MAX && v.attachments.length === 1 && card?.status === "ready" &&
    js(card.questions.map((q) => q.concepts.map((c) => c.name))) === js([["Varianz"], ["Median"]]) && card.questions[0].slides[0]?.lectureId === L2.id &&
    card.remapOffered === false && v.pollMs === null, v);
  check("its foreground by name, how many of them the focus newly scheduled; no background, no Kern lines",
    js(v.focus.fg.map((c) => c.name)) === js(["Median", "Varianz"]) && v.focus.lifted === 1 && v.focus.bg.length === 0 && v.focus.kernWithout.length === 0, v.focus);
  await prisma.conceptLecture.update({ where: { id: Lb.id }, data: { buildState: "ready" } });
  const v2 = await seminarView(userId, M, { uniPortal: false, now: now() });
  check("a lecture ready since the mapping: „Neu zuordnen“ offered", v2.lectures === 3 && v2.building === 0 && v2.attachments[0]?.remapOffered === true, v2.attachments[0]);
  const empty = await seminarView(userId, { semester: M.semester, subjectMain: "Methodenlehre" }, { uniPortal: false });
  check("a module without a lecture: counts 0, no seminar (the form says why)", empty.lectures === 0 && empty.building === 0 && empty.attachments.length === 0);
  const kf = await w.attach(L1.uploadId, "");
  check("each [id] route acts only on its own scope (`attachScopeOf`)",
    js(await attachScopeOf(userId, started.id)) === js({ module: M }) && js(await attachScopeOf(userId, kf.id)) === js({ module: null }) && (await attachScopeOf(userId, "gone")) === null);
  await prisma.conceptAttachment.delete({ where: { id: kf.id } });

  // §S6 the night
  console.log("§S6 the night");
  const n1 = await reconcileFocus(userId, now());
  check("kept while the module has a team lecture", n1.deleted === 0 && (await prisma.conceptAttachment.count({ where: { id: started.id } })) === 1, n1);
  await prisma.conceptLecture.updateMany({ where: { userId, ...M, lane: "team" }, data: { subjectMain: "Statistik II (alt)" } });
  const n2 = await reconcileFocus(userId, now());
  const after = new Map((await prisma.conceptMemory.findMany({ where: { userId } })).map((r) => [r.unitId, r]));
  check("no team lecture left in the module: released, then deleted by the night",
    n2.deleted >= 1 && (await prisma.conceptAttachment.count({ where: { id: started.id } })) === 0 && after.get(fMED.id)?.focus === "", { n2, med: after.get(fMED.id)?.focus });
  // a focus pass starts the planner's reads eagerly (`concept-memory-events.ts › dialPlanningFor`) even when no row of its
  // module needs them: let them settle before the database goes
  await new Promise((r) => setTimeout(r, 500));
}

main().catch((err) => { console.error(err); process.exit(1); });
