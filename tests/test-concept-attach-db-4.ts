// @suite conceptattachdb
/**
 * Kontrollfragen and seminar slides attached to a team upload, part 4 — §10 the request side and what the routes call
 * (spec §2.12, §2.13, §3 step 7), run with `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no
 * dotenv, no Turso, no model call, no portal (a stub fetch); files made with pdf-lib; statistics only (root rule 12).
 *   §10 every refusal of POST with its status and German sentence, in order (an earlier one wins), English too, nothing
 *       written by one; an upload and a portal file attached; the GET view (status, questions, parts, chips, concepts,
 *       focus, Kern hints, exam days, the remap hint) never carries pages, the raw mapping, a solution page, a hash, a run
 *       summary or an archive URL; PATCH focus off gives every row back, on flips again; remap moves the generation and
 *       keeps the old mapping active; retry resumes a failed mapping under cap 6; DELETE with a throw after the switch keeps
 *       the file off, the next one finishes; the portal list: tests/test-concept-attach-db-8.ts.
 *   post-review: an empty portal body refused 502, the intake never reading the path of a file in memory (C8); another file
 *       still acting on a card (L12); the exam's days when none is left (C9) and the rows still waiting for a sweep as
 *       `placeSweeps` sees them — not swept in the range, no arrived day, this exam's lectures only (L15).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { BORN_SWEEP, MOD, check, failures, openDb, snapshot, snapshotDiff, world } from "./concept-attach-db-harness";

const js = (x: unknown) => JSON.stringify(x);

/** A PDF of one page per entry, each line drawn below the last. */
async function pdf(pages: readonly (readonly string[])[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const p = doc.addPage([960, 540]);
    lines.forEach((l, i) => p.drawText(l, { x: 60, y: 470 - 40 * i, size: 18, font }));
  }
  return doc.save();
}
const fileOf = (name: string, bytes: Uint8Array, type = "application/pdf") => new File([new Uint8Array(bytes)], name, { type });
const formOf = (fields: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};
/** Every key anywhere in a JSON value. */
const keysOf = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(keysOf)
  : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)]) : []);

async function main() {
  const db = await openDb("concept-attach-db-4");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-4.ts: the request side and the routes' entry points): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const { prepareAttach, startAttach } = await import("../src/lib/quiz/concept-team-attach");
  const store = await import("../src/lib/concepts/concept-attach-store");
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
  const { ATTACH_TEXT } = await import("../src/lib/concepts/concept-attach-view");
  const { SOURCE_REFUSAL_TEXT } = await import("../src/lib/concepts/concept-error-text");
  const { mappingOf } = await import("../src/lib/concepts/concept-attach");
  const { applyFocus } = await import("../src/lib/concepts/concept-focus-store");
  const { dialPlanningFor } = await import("../src/lib/concepts/concept-memory-events");
  const { yyyymmddOfDay } = await import("../src/lib/concepts/concept-days");
  const { TrainexError } = await import("../src/lib/uni/trainex");
  type UniFile = import("../src/lib/uni/uni-material-fetch").UniFile;

  console.log("§10 the request side, the view and his actions");
  const w = await world(prisma, "attach-req");
  const { T, at, date, userId } = w;
  const now = () => at(T, 9);
  const mod = { semester: MOD.semester, subjectMain: MOD.subjectMain };
  const iso = (day: number) => yyyymmddOfDay(day).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

  // the module: two older team lectures (one still building, one with four files attached), the lecture, its slide file
  const L2 = await w.lecture(T - 20, "Lagemaße");
  await prisma.conceptLecture.update({ where: { id: L2.id }, data: { buildState: "building" } });
  const L3 = await w.lecture(T - 18, "Streuungsmaße");
  const L1 = await w.lecture(T - 14, "Messen und Skalenniveaus");
  for (const l of [L1, L3]) await prisma.conceptLecture.update({ where: { id: l.id }, data: { buildState: "ready" } });
  for (let i = 0; i < 4; i++) await w.attach(L3.uploadId, "");
  const ladder = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-ladder", ...MOD, title: "Altes Format", lane: "ladder", buildState: "ready", createdAt: at(T - 30) } });
  const deck = await pdf([["Messen und Skalenniveaus"], ["Die fünf Skalenniveaus: Nominal, Ordinal, Intervall, Verhältnis und Absolut."], ["Der Median teilt die geordneten Werte in zwei Hälften."]]);
  const src = await prisma.conceptSource.create({
    data: { userId, uploadId: L1.uploadId, ordinal: 1, name: "VL2 Skalenniveaus.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 3, ...mod, sha256: createHash("sha256").update(deck).digest("hex") },
  });
  const A = await w.concept(L1.id, "Skalenniveaus", { pageFrom: 2 });
  const C = await w.concept(L1.id, "Median", { pageFrom: 3 });
  await w.concept(L1.id, "Stichprobe", { pageFrom: 1, kern: true });
  const fA = await w.fact(A, "T1", { sourceId: src.id, page: 2 });
  const fC = await w.fact(C, "T2", { sourceId: src.id, page: 3 });
  const spaced = (ladderDay: number) => ({ stability: 6, reps: 3, lastReviewAt: at(T - 3), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladderDay), nextReviewDate: date(ladderDay) });
  await w.row(A, fA.id, spaced(T + 3));
  await w.row(C, fC.id, { tier: "T2", ...spaced(T + 4) });
  const before = await snapshot(prisma, userId);

  // the Uni-Portal mirror: the module's seminar, a spreadsheet and a link (its portal list: tests/test-concept-attach-db-8.ts)
  const mat = (did: string, folderName: string, title: string, fileType = "PDF", extra: Record<string, unknown> = {}) =>
    prisma.uniMaterial.create({ data: { userId, did, folderName, title, fileType, dateText: "26.10.2026", ...extra } });
  await mat("101", "M5 Statistik II", "Seminar 2 Skalenniveaus");
  await mat("102", "M5 Statistik II", "Daten Übung 1", "XLSX");
  await mat("104", "M5 Statistik II", "Skript online", "LINK", { linkUrl: "https://example.test/skript" });

  // §10a every refusal before any write, in order
  const KF = ["Kontrollfragen Statistik II", "1. Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.", "2. Nur Übung: Berechnen Sie den Median der Noten 1, 2, 2, 3, 5."];
  const kfBytes = await pdf([KF]);
  const kf = fileOf("Kontrollfragen Statistik.pdf", kfBytes);
  const semBytes = await pdf([["Seminar 2 Skalenniveaus", "Verständnisfragen zu Nominalskala und Ordinalskala."]]);
  const portal = { did: "101", title: "Seminar 2 Skalenniveaus", filename: "Seminar_2.pdf", buffer: Buffer.from(semBytes), contentType: "application/pdf" };
  const opts = { uniPortal: true, fetchFile: async (): Promise<UniFile> => portal };
  // a PDF on this server's disk, as a portal file name could name it (C8): never read for a file the request holds in memory
  const localDir = fs.mkdtempSync(path.join(os.tmpdir(), "attach-local-"));
  const localPdf = path.join(localDir, "Seminar_2.pdf");
  fs.writeFileSync(localPdf, await pdf([["Lokale Datei", "Varianz und Standardabweichung einer Stichprobe."]]));
  const refusal = async (form: FormData | null, o: Parameters<typeof prepareAttach>[2] = opts) => {
    const r = await prepareAttach(userId, form, o);
    return r.ok ? null : [r.status, r.error];
  };
  const de = (k: keyof typeof ATTACH_TEXT) => ATTACH_TEXT[k].de;
  const kfForm = (lectureId: string, more: Record<string, string | File> = {}) => formOf({ lectureId, kind: "kontrollfragen", file: kf, ...more });
  const uniForm = (did: string) => formOf({ lectureId: L1.id, kind: "seminar", uniDid: did });
  const counts = async () => js([await prisma.conceptAttachment.count({ where: { userId } }), await prisma.conceptRun.count({ where: { userId } })]);
  const counts0 = await counts();
  const other = await world(prisma, "attach-req-other");
  const theirs = await other.lecture(T - 14);
  const big = fileOf("gross.pdf", new Uint8Array(26 * 1024 * 1024));
  const blank = fileOf("scan.pdf", await pdf([[], []]));
  const long = fileOf("lang.pdf", await pdf(Array.from({ length: 41 }, (_, i) => [`Aufgabe ${i + 1} zur Varianz`])));
  const cases: [string, () => Promise<unknown>, unknown][] = [
    ["no form", () => refusal(null), [400, de("form")]],
    ["no kind", () => refusal(formOf({ lectureId: L1.id, file: kf })), [400, de("form")]],
    ["an unknown kind", () => refusal(formOf({ lectureId: L1.id, kind: "skript", file: kf })), [400, de("form")]],
    ["a file AND a portal file", () => refusal(kfForm(L1.id, { uniDid: "101" })), [400, de("form")]],
    ["neither file nor portal file", () => refusal(formOf({ lectureId: L1.id, kind: "seminar" })), [400, de("form")]],
    ["an unknown lecture", () => refusal(kfForm("nope")), [404, "Not found"]],
    ["another account's lecture", () => refusal(kfForm(theirs.id)), [404, "Not found"]],
    ["a ladder lecture", () => refusal(kfForm(ladder.id)), [409, de("notTeam")]],
    ["a lecture still building (before the size: 26 MB)", () => refusal(formOf({ lectureId: L2.id, kind: "seminar", file: big })), [409, de("building")]],
    ["four files attached already", () => refusal(kfForm(L3.id)), [409, de("full")]],
    ["a portal file without the grant", () => refusal(uniForm("101"), { uniPortal: false }), [403, de("uniGrant")]],
    ["an unknown portal file", () => refusal(uniForm("999")), [404, de("uniGone")]],
    ["a portal link", () => refusal(uniForm("104")), [404, de("uniGone")]],
    ["a portal spreadsheet", () => refusal(uniForm("102")), [415, de("format")]],
    ["the portal failing", () => refusal(uniForm("101"), { uniPortal: true, fetchFile: async () => { throw new TrainexError("network", "down"); } }), [502, de("uniDown")]],
    ["C8: an empty portal body (a pulled or broken file) is the portal failing",
      () => refusal(uniForm("101"), { uniPortal: true, fetchFile: async () => ({ ...portal, buffer: Buffer.alloc(0) }) }), [502, de("uniDown")]],
    ["…its name a PDF on this server's disk: that file is never read",
      () => refusal(uniForm("101"), { uniPortal: true, fetchFile: async () => ({ ...portal, filename: localPdf, buffer: Buffer.alloc(0) }) }), [502, de("uniDown")]],
    ["a portal file over 25 MB", () => refusal(uniForm("101"), { uniPortal: true, fetchFile: async () => ({ ...portal, buffer: Buffer.alloc(26 * 1024 * 1024) }) }), [413, de("tooLarge")]],
    ["an upload over 25 MB", () => refusal(formOf({ lectureId: L1.id, kind: "seminar", file: big })), [413, de("tooLarge")]],
    ["a text file", () => refusal(formOf({ lectureId: L1.id, kind: "seminar", file: fileOf("notizen.txt", new TextEncoder().encode("Der Median teilt die Werte."), "text/plain") })), [415, de("format")]],
    ["a PDF without text", () => refusal(formOf({ lectureId: L1.id, kind: "seminar", file: blank })), [422, SOURCE_REFUSAL_TEXT.empty.de]],
    ["41 pages", () => refusal(formOf({ lectureId: L1.id, kind: "seminar", file: long })), [413, de("pages")]],
    ["the lecture's own file", () => refusal(formOf({ lectureId: L1.id, kind: "seminar", file: fileOf("VL2.pdf", deck) })), [422, de("lecture")]],
  ];
  for (const [name, got, want] of cases) { const g = await got(); check(`refused: ${name} → ${js(want)}`, js(g) === js(want), g); }
  check("…in English too", js(await refusal(kfForm(L3.id, { language: "english" }))) === js([409, ATTACH_TEXT.full.en]));
  check("no refusal wrote anything", (await counts()) === counts0, [counts0, await counts()]);
  const { TeamUploadRefusal, teamUploadIntake } = await import("../src/lib/quiz/concept-team-intake");
  const intakeOf = (f: { name: string; path: string; mimeType: string; base64?: string }) =>
    teamUploadIntake([f], "", "german").then((i) => i.sources[0]?.extract.pageCount ?? null, (e: unknown) => (e instanceof TeamUploadRefusal ? e.status : String(e)));
  const intake = [
    await intakeOf({ name: "Seminar_2.pdf", path: localPdf, mimeType: "application/pdf", base64: "" }),
    await intakeOf({ name: "lokal.pdf", path: localPdf, mimeType: "application/pdf" }),
    await intakeOf({ name: "x.pdf", path: path.join(localDir, "fehlt.pdf"), mimeType: "application/pdf", base64: Buffer.from(fs.readFileSync(localPdf)).toString("base64") }),
  ];
  check("C8: the intake reads a file in memory from its base64 only — an empty one is refused (422), its path never read; a file without base64 is read "
    + "from its path (as before); the upload route's (base64 beside a temp path) from its base64", js(intake) === js([422, 1, 1]), intake);
  fs.rmSync(localDir, { recursive: true, force: true });

  const started = await startAttach(userId, kfForm(L1.id, { language: "de" }), opts, now());
  if (!started.ok) throw new Error(`attach: ${js(started)}`);
  const kfRow = await prisma.conceptAttachment.findUniqueOrThrow({ where: { id: started.id } });
  check("an upload attached: the row (kind, name, format, its page text kept server-side), its run attach:<id>:1 with its two passes",
    started.lectureId === L1.id && kfRow.kind === "kontrollfragen" && kfRow.name === "Kontrollfragen Statistik.pdf" && kfRow.format === "pdf" && kfRow.uniDid === null &&
    kfRow.pageCount === 1 && kfRow.pages.includes("Welche fünf Skalenniveaus") && kfRow.runId === started.runId &&
    (await prisma.conceptRun.findUniqueOrThrow({ where: { id: started.runId } })).periodKey === `attach:${started.id}:1` &&
    (await prisma.conceptTask.count({ where: { runId: started.runId } })) === 2, kfRow);
  check("the same file again → 409 duplicate", js(await refusal(kfForm(L1.id))) === js([409, de("duplicate")]));
  const viaUni = await startAttach(userId, uniForm("101"), opts, now());
  const semRow = viaUni.ok ? await prisma.conceptAttachment.findUnique({ where: { id: viaUni.id } }) : null;
  check("a portal file attached: its did kept, named by the portal's file name", semRow?.uniDid === "101" && semRow.kind === "seminar" && semRow.name === "Seminar_2.pdf", viaUni);
  if (!viaUni.ok) return;

  // §10b the view
  const view = (o: { uni?: boolean; uniPortal?: boolean } = {}) => attachView(userId, L1.id, { uniPortal: o.uniPortal ?? true, uni: o.uni, now: now() });
  const v0 = await view();
  check("while both mappings run: status mapping, the poll interval set, no question yet",
    js(v0?.attachments.map((a) => [a.id, a.status, a.questions.length])) === js([[started.id, "mapping", 0], [viaUni.id, "mapping", 0]]) && v0?.pollMs === 8000 && v0.max === 4);
  check("no view of a ladder lecture or another account's", (await attachView(userId, ladder.id, { uniPortal: true })) === null && (await attachView(userId, theirs.id, { uniPortal: true })) === null);
  const mapping = {
    gen: 1, uploads: [L1.uploadId], dropped: 1, extras: [{ topic: "Variablentypen in JASP", page: 1 }],
    questions: [
      { key: "K1", no: "1", text: KF[1].slice(3), page: 1, practice: false, solutionPage: 1, slides: [{ sourceId: src.id, page: 2 }], units: [A.id], parts: [{ label: "Nominalskala", slides: [], units: [A.id] }] },
      { key: "K2", no: "2", text: "Berechnen Sie den Median der Noten 1, 2, 2, 3, 5.", page: 1, practice: true, solutionPage: null, slides: [{ sourceId: src.id, page: 3 }], units: [C.id], parts: [] },
    ],
    statements: [{ key: "S1", quote: "Die Skalenniveaus sind klausurrelevant.", page: 1, weight: "plus" as const, slides: [], units: [A.id] }],
  };
  await store.recordAttachPass(userId, started.id, 1, 1, mapping, { attachPages: [], slidePages: [] }, started.runId);
  await prisma.conceptRun.updateMany({ where: { id: started.runId }, data: { status: "done" } });
  await prisma.conceptRun.updateMany({ where: { id: viaUni.runId }, data: { status: "degraded" } });
  await prisma.conceptTask.updateMany({ where: { runId: { in: [started.runId, viaUni.runId] } }, data: { status: "done" } });
  await applyFocus(userId, mod, now());
  const v1 = await view();
  const k = v1?.attachments[0];
  const lite = (c: { id: string; name: string }) => ({ id: c.id, name: c.name });
  check("ready: the questions as verified — slides as page links of the lecture, concepts by name, parts, practice marked",
    k?.status === "ready" && js(k.questions) === js([
      { key: "K1", text: mapping.questions[0].text, page: 1, practice: false, slides: [{ lectureId: L1.id, sourceId: src.id, page: 2 }], concepts: [lite(A)],
        parts: [{ label: "Nominalskala", slides: [], concepts: [lite(A)] }] },
      { key: "K2", text: mapping.questions[1].text, page: 1, practice: true, slides: [{ lectureId: L1.id, sourceId: src.id, page: 3 }], concepts: [lite(C)], parts: [] },
    ]) && js(k.statements) === js([{ key: "S1", quote: mapping.statements[0].quote, page: 1, weight: "plus", slides: [], concepts: [lite(A)] }]) &&
    js(k.extras) === js(mapping.extras) && k.dropped === 1 && !k.guardOff && !k.remapOffered && k.focusOn, k);
  check("the portal file's failed mapping: status failed; nothing open, no poll", v1?.attachments[1]?.status === "failed" && v1.pollMs === null, v1?.attachments[1]);
  check("L12: another file of the module still acts — on the unmapped portal file's card (the Kontrollfragen act), never on the acting one's own",
    js(v1?.attachments.map((a) => a.othersOn)) === js([false, true]), v1?.attachments.map((a) => a.othersOn));
  check("the focus: fg the asked concept, bg the rest but the Kern; the Kern without a question, the asked one suggested (2 questions or parts)",
    js(v1?.focus) === js({ fg: [lite(A)], bg: [lite(C)], lifted: 0, kernWithout: [{ id: (await prisma.concept.findFirstOrThrow({ where: { name: "Stichprobe" } })).id, name: "Stichprobe" }], kernSuggest: [{ ...lite(A), questions: 2 }] }), v1?.focus);
  check("no exam: no sweep days, the no-exam line (a background exists)", v1?.exam === null && v1.noExam === true);
  const json = js(v1);
  check("the view carries no pages, raw mapping, solution page, hash, run summary or archive URL",
    !keysOf(v1).some((x) => ["pages", "mapping", "solutionPage", "sha256", "summary", "archiveUrl", "no", "input", "uploads"].includes(x)) &&
    !json.includes(kfRow.sha256) && !json.includes("Kontrollfragen Statistik II") && !json.includes(src.sha256), keysOf(v1));
  await w.exam(T + 40);
  const { isStudy } = await dialPlanningFor(userId, now()).study();
  const days = Array.from({ length: 10 }, (_, i) => T + 20 + i).filter(isStudy);
  const v2 = await view();
  check("with an exam in 40 days: the sweep days E−20…E−11 (a night places from E−21 on), 12 a study day, the module's one sweep row waiting",
    js(v2?.exam) === js({ sweepFrom: iso(days[0]), sweepTo: iso(T + 29), capacity: 12 * days.length, waiting: 1, late: false }) && v2?.noExam === false && days.length >= 8, v2?.exam);
  await prisma.exam.deleteMany({ where: { userId } });   // his actions below on the plan without an exam, as the attach found it
  await w.lecture(T - 2, "Korrelation");
  check("a newer team lecture the mapping did not see: the remap hint", (await view())?.attachments[0]?.remapOffered === true);
  const withUni = await view({ uni: true });
  check("uni=1 with the grant lists the portal files; without the grant never", (withUni?.uni?.length ?? 0) > 0 && !("uni" in ((await view({ uni: true, uniPortal: false })) ?? {})));

  // §10c his actions
  const rows = async () => js((await prisma.conceptMemory.findMany({ where: { userId } }))
    .map((r) => [r.unitId === fA.id ? "A" : r.unitId === fC.id ? "C" : r.unitId, r.focus, r.sweepOnly]).sort((x, y) => String(x[0]).localeCompare(String(y[0]))));
  const flipped = js([["A", "fg", false], ["C", "bg", true]]);
  check("the focus is on: the asked row fg, the other bg", (await rows()) === flipped, await rows());
  const off = await store.setAttachFocus(userId, started.id, false, now());
  check("„Fokus aus“: every row exactly as before the attach; the view shows it off with no focus",
    off.ok && snapshotDiff(before, await snapshot(prisma, userId)).length === 0 && (await view())?.attachments[0]?.focusOn === false && (await view())?.focus.fg.length === 0,
    snapshotDiff(before, await snapshot(prisma, userId)));
  await store.setAttachFocus(userId, started.id, true, now());
  check("„Fokus an“ flips them again", (await rows()) === flipped, await rows());

  const remap = await store.remapAttach(userId, started.id, "german", now());
  const re = await prisma.conceptAttachment.findUniqueOrThrow({ where: { id: started.id } });
  const run2 = re.runId ? await prisma.conceptRun.findUnique({ where: { id: re.runId } }) : null;
  const tasks2 = run2 ? await prisma.conceptTask.findMany({ where: { runId: run2.id }, orderBy: { key: "asc" } }) : [];
  check("„Neu zuordnen“: generation 2, its run attach:<id>:2 (cap 4) named on the row with its two passes of gen 2; the old mapping stays active",
    js(remap) === js({ ok: true, started: true }) && re.gen === 2 && run2?.periodKey === `attach:${started.id}:2` && run2.callCap === 4 &&
    js(tasks2.map((t) => JSON.parse(t.input))) === js([{ attachmentId: started.id, gen: 2, pass: 1 }, { attachmentId: started.id, gen: 2, pass: 2 }]) &&
    mappingOf(re.mapping)?.gen === 1 && (await rows()) === flipped &&
    (await view())?.attachments[0]?.status === "mapping" && (await view())?.attachments[0]?.questions.length === 2, re);
  check("while it maps: a second remap and a retry are refused (409)", js(await store.remapAttach(userId, started.id, "german", now())) === js({ ok: false, status: 409, error: "state" }) &&
    js(await store.retryAttach(userId, started.id, now())) === js({ ok: false, status: 409, error: "state" }));
  if (!run2) return;
  await prisma.conceptTask.updateMany({ where: { runId: run2.id }, data: { status: "failed" } });
  await prisma.conceptRun.updateMany({ where: { id: run2.id }, data: { status: "degraded" } });
  const failedView = (await view())?.attachments[0];
  check("its run degraded: status failed (the old mapping still shown, the remap hint back)", failedView?.status === "failed" && failedView.questions.length === 2 && failedView.remapOffered);
  const retry = await store.retryAttach(userId, started.id, now());
  check("„Nochmal versuchen“: the run resumed under cap 6, both passes queued again; a second retry refused",
    js(retry) === js({ ok: true, started: true }) && (await prisma.conceptRun.findUniqueOrThrow({ where: { id: run2.id } })).callCap === 6 &&
    (await prisma.conceptTask.findMany({ where: { runId: run2.id } })).every((t) => t.status === "queued") && !(await store.retryAttach(userId, started.id, now())).ok);
  const none = js({ ok: false, status: 404, error: "not_found" });
  check("an attachment that is not his: 404 for every action", js(await store.setAttachFocus(userId, "nope", true, now())) === none &&
    js(await store.remapAttach(userId, "nope", "german", now())) === none && js(await store.retryAttach(userId, "nope", now())) === none &&
    js(await store.detachAttach(userId, "nope", now())) === none && (await store.attachLectureOf(userId, viaUni.id)) === L1.id);

  const thrown = await store.detachAttach(userId, started.id, now(), async () => { throw new Error("forced"); }).then(() => null, (e: Error) => e.message);
  const kept = await prisma.conceptAttachment.findUnique({ where: { id: started.id } });
  check("„Entfernen“ failing after the switch: thrown (the route's 500), the file kept and off, its open run stopped",
    thrown === "forced" && kept?.focusOn === false && (await prisma.conceptRun.findUniqueOrThrow({ where: { id: run2.id } })).status === "cancelled", { thrown, kept: kept?.focusOn });
  const removed = await store.detachAttach(userId, started.id, now());
  check("…the next „Entfernen“ finishes: the row gone, every memory row exactly as before the attach",
    js(removed) === js({ ok: true, started: false }) && (await prisma.conceptAttachment.count({ where: { id: started.id } })) === 0 &&
    snapshotDiff(before, await snapshot(prisma, userId)).length === 0 && !(await store.detachAttach(userId, started.id, now())).ok);

  // §10e post-review (C9, L15): the exam's days and the rows still waiting for a sweep — the module's one sweep row, C's
  const sweepRow = (data: { lastReviewAt: Date | null; nextReviewDate: Date | null }) =>
    prisma.conceptMemory.updateMany({ where: { userId, unitId: fC.id }, data: { sweepOnly: true, ...data } });
  const waiting = async () => (await view())?.exam?.waiting ?? null;
  await w.exam(T + 15);
  await sweepRow({ lastReviewAt: at(T - 3), nextReviewDate: null });   // reviewed inside [E − 21, E): swept
  const swept = await waiting();
  await sweepRow({ lastReviewAt: at(T - 30), nextReviewDate: date(T) });   // its sweep day arrived (today, in the range): kept, due
  const arrived = await waiting();
  await sweepRow({ lastReviewAt: at(T - 30), nextReviewDate: null });   // still to place
  const open = await waiting();
  check("L15: waiting counts what the sweep still places — not a row reviewed inside [E − 21, E), not one whose sweep day arrived", js([swept, arrived, open]) === js([0, 0, 1]), [swept, arrived, open]);
  await prisma.exam.deleteMany({ where: { userId } });
  const teil1 = await w.exam(T + 15), teil2 = await w.exam(T + 40);
  await prisma.conceptModuleProfile.create({ data: { userId, ...mod, moduleCode: "M5", teil: 1, examId: teil1.id } });
  await prisma.conceptModuleProfile.create({ data: { userId, ...mod, moduleCode: "M5", teil: 2, examId: teil2.id } });
  const LX = await w.lecture(T + 16, "Regression");   // held after Teil I: Teil II's
  const X = await w.concept(LX.id, "Regressionsgerade");
  await w.row(X, (await w.fact(X, "T2")).id, BORN_SWEEP);
  const parts = await view();
  check("…only this exam's lectures: a sweep row of a lecture Teil II covers waits for Teil II, not for this lecture's Teil I",
    parts?.exam?.waiting === 1 && parts.exam.sweepFrom === iso(T + 1), parts?.exam);
  await prisma.conceptModuleProfile.deleteMany({ where: { userId } });
  await prisma.exam.deleteMany({ where: { userId } });
  await w.exam(T + 5);
  const near = await view();
  check("C9: an exam 5 days ahead (E − 11 already past): late — no dates, no capacity; the row still counted as waiting",
    js(near?.exam) === js({ sweepFrom: "", sweepTo: "", capacity: 0, waiting: 2, late: true }) && near?.noExam === false, near?.exam);
}

main().catch((err) => { console.error(err); process.exit(1); });
