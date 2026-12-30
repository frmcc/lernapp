// @suite conceptprocedure
/**
 * P14 — the Übungsblatt's request and stream (`concept-team-sheet.ts`, `concept-sheet-store.ts`) on the real drainer and
 * intake with a stub author (the real one: -8); the intake's sheet mode, the library count, the route. Statistics only.
 */
// SECTIONS (grep "  // §"): 1 procedures · 2 lines · 3 form · 4 prepare · 5 stream · 6 ends · 7 copies · 8 intake · 9 route
import { createHash } from "node:crypto";
import fs from "node:fs";
import { PDFDocument } from "pdf-lib";
import type { SheetRunSummary as Summary, TeamGenerate, TeamRoleModule, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, deckPdf, drive, openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = JSON.stringify;
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const SUBJ = "Statistik I";
const PDF = "application/pdf";
type Slide = { title: string; lines: string[] };
const SHEET: Slide[] = [
  { title: "Übungsblatt 3: Mittelwertsvergleiche", lines: [
    "Aufgabe 1: Zwei Gruppen mit je 30 Personen lösen einen Konzentrationstest.", "Gruppe A erreicht im Mittel 24,1 Punkte, Gruppe B 22,6 Punkte.",
    "Der Standardfehler der Differenz beträgt 0,64.", "a) Berechnen Sie den t-Wert. b) Bestimmen Sie die Freiheitsgrade.",
  ] },
  { title: "Aufgabe 2: z-Werte", lines: ["Ein Test hat den Mittelwert 100 und die Standardabweichung 15.", "Berechnen Sie den z-Wert von 127 Punkten."] },
];
// The Musterlösung reprints the sheet and adds its computations (SK-02).
const SOLUTION: Slide[] = [...SHEET, { title: "Musterlösung", lines: ["1a: t = (24,1 - 22,6) / 0,64 = 2,34", "1b: df = 30 + 30 - 2 = 58", "2: z = (127 - 100) / 15 = 1,80"] }];
const pagesOf = (k: number, what: string): Slide[] => Array.from({ length: k }, (_, i) => ({ title: `${what} ${i + 1}`, lines: [`Berechnen Sie den Mittelwert der Stichprobe ${i + 1}.`] }));

async function main() {
  const w = await openWorld("concept-procedure-4-test");
  try {
    await run(w);
  } finally {
    w.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-4.ts): all checks passed");
  process.exit(0);
}

async function run(w: Awaited<ReturnType<typeof openWorld>>) {
  const { prisma, mkUser } = w;
  const [S, store, { moduleCodeOf }, { SOURCE_REFUSAL_TEXT }, { fetchLibrarySummary }, { firstDuePhrase }, { teamUploadIntake }, { waitingText }] = await Promise.all([
    import("../src/lib/quiz/concept-team-sheet"), import("../src/lib/concepts/concept-sheet-store"), import("../src/lib/concepts/concept-facts"),
    import("../src/lib/concepts/concept-error-text"), import("../src/lib/concepts/concept-library-queries"), import("../src/lib/quiz/concept-upload"),
    import("../src/lib/quiz/concept-team-intake"), import("../src/lib/concepts/concept-team-view"),
  ]);
  const [{ PipelineCancelledError }, { createRun, readRun }, { readTask }, { sheetStart }, { saveSources }, { runDrainSlice, lanesFor }, { TEAM_ROLE_MODULES }, { intakeModule }] = await Promise.all([
    import("../src/lib/jobs/pipeline-cancel"), import("../src/lib/concepts/concept-team-runs"), import("../src/lib/concepts/concept-team-queue"),
    import("../src/lib/concepts/concept-team-dag"), import("../src/lib/concepts/concept-knowledge-store"), import("../src/lib/team/team-drain"),
    import("../src/lib/team/team-registry"), import("../src/lib/team/team-intake"),
  ]);

  const SHEET_PDF = await deckPdf(SHEET), SOL_PDF = await deckPdf(SOLUTION);
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  const file = (bytes: Uint8Array, name: string, type = PDF) => new File([new Uint8Array(bytes)], name, { type });
  const form = (o: Record<string, unknown> = {}) => {
    const f = new FormData();
    const all = { semester: "1", subjectMain: SUBJ, language: "german", sheet: file(SHEET_PDF, "blatt3.pdf"), solution: file(SOL_PDF, "loesung3.pdf"), ...o };
    for (const [k, v] of Object.entries(all)) for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined && x !== null) f.append(k, x as string | Blob);
    return f;
  };
  let n = 0;
  const lecture = (userId: string, subjectMain = SUBJ, ageDays = 10) => prisma.conceptLecture.create({
    data: { userId, uploadId: `up-${++n}`, semester: 1, subjectMain, title: `VL ${n}`, lane: "team", status: "ready", createdAt: new Date(T0 - ageDays * 864e5) },
  });
  const concept = (l: Awaited<ReturnType<typeof lecture>>, name: string, cardKind = "Procedure", extra: Record<string, unknown> = {}) => prisma.concept.create({
    data: { userId: l.userId, lectureId: l.id, semester: l.semester, subjectMain: l.subjectMain, handle: `K${++n}`, name, rank: "A", card: "{}", lane: "team", cardKind, tier: "T1", ...extra },
  });
  const world = async () => { const u = await mkUser(); await concept(await lecture(u), "t-Test"); return u; };

  // §1 procedures, module, counts
  console.log("§1 procedures");
  const A = await mkUser(), B = await mkUser();
  const l1 = await lecture(A, SUBJ, 20), l2 = await lecture(A, SUBJ, 10);
  const z = await concept(l1, "z-Standardisierung"), tt = await concept(l1, "t-Test", "Procedure", { tier: "T2" });
  await concept(l1, "Welch-Test", "Procedure", { mergedIntoId: tt.id });
  await concept(l1, "Varianz", "Definition");
  const bin = await concept(l2, "Binomialtest", "Procedure", { lane: "ladder", tier: null });
  await concept(await lecture(A, "Statistik II"), "Einfaktorielle Varianzanalyse");
  await concept(await lecture(A, "Methodenlehre"), "Validität", "Definition");
  await concept(await lecture(B), "Mann-Whitney-U-Test");
  const known = await store.knownProcedures(A, 1, SUBJ);
  check("knownProcedures: unmerged, either lane, by lecture age then name",
    eq(known, [tt, z, bin].map((c) => ({ conceptId: c.id, name: c.name, lectureId: c.lectureId, tier: c.tier }))), known);
  const counts = await store.procedureCounts(A);
  check("procedureCounts", eq([...counts].sort(), [["1|Statistik I", 3], ["1|Statistik II", 1]]), [...counts]);
  check("sheetModule", eq(await store.sheetModule(A, 1, SUBJ), { semester: 1, subjectMain: SUBJ, moduleCode: moduleCodeOf(SUBJ) })
    && (await store.sheetModule(A, 2, SUBJ)) === null);
  await prisma.conceptModuleProfile.create({ data: { userId: A, semester: 1, subjectMain: SUBJ, moduleCode: "STA1" } });
  check("…a profile code wins (SK-24)", (await store.sheetModule(A, 1, SUBJ))?.moduleCode === "STA1");
  const lib = await fetchLibrarySummary(A, new Date(T0));
  const card = (s: string) => lib.modules.find((m) => m.subjectMain === s);
  check("library: `procedures` only when > 0",
    card(SUBJ)?.procedures === 3 && card("Statistik II")?.procedures === 1 && !!card("Methodenlehre") && !Object.keys(card("Methodenlehre") ?? {}).includes("procedures"));

  // §2 lines
  console.log("§2 lines");
  const SUM = (o: Partial<Summary> = {}): Summary => ({ tasks: 0, taken: 0, items: 0, kept: 0, units: 0, firstDue: null, skipped: [], none: null, ...o });
  const skip = (...reasons: Summary["skipped"][number]["reason"][]) => reasons.map((reason, i) => ({ task: `T${i + 1}`, label: `Aufgabe ${i + 1}`, reason }));
  const every = SUM({ tasks: 9, taken: 3, items: 10, kept: 2, skipped: skip("no_procedure", "anchor", "number", "statement", "steps", "limit") });
  const DONE_ALL = "Übungsblatt gespeichert: 3 von 9 Aufgaben · 10 Rechenaufgaben — 1 Aufgabe ohne passendes Verfahren aus deinen Vorlesungen · 3 Aufgaben ohne belegte Zahlen · 1 Aufgabe ohne Rechenweg mit Zahlen · 1 Aufgabe über dem Limit von 20 · 2 Rechenaufgaben schon vorhanden";
  const NONE = "Keine Teilaufgabe mit Zahlen in der Musterlösung gefunden.";
  const LINES: [string, string, string][] = [
    [store.sheetDoneMessage(every, "german"), DONE_ALL, "every reason, kept"],
    [store.sheetDoneMessage(every, "english"), "Exercise sheet saved: 3 of 9 tasks · 10 calculation items — 1 task without a matching procedure from your lectures · 3 tasks without verified numbers · 1 task without calculation steps with numbers · 1 task over the limit of 20 · 2 calculation items already there", "(EN)"],
    [store.sheetDoneMessage(SUM({ none: "Keine Zahlen." }), "german"), NONE, "NONE (no model text)"],
    [store.sheetDoneMessage(SUM(), "english"), "No sub-task with numbers found in the model solution.", "NONE (EN)"],
    [store.sheetDoneMessage(SUM({ tasks: 2, skipped: skip("no_procedure", "steps") }), "german"), "Keine Rechenaufgabe gebaut — 1 Aufgabe ohne passendes Verfahren aus deinen Vorlesungen · 1 Aufgabe ohne Rechenweg mit Zahlen.", "all skipped"],
  ];
  for (const [got, want, what] of LINES) check(`${what}: „${want.slice(0, 60)}…“`, got === want, got);
  check("sheetSummaryOf: whole counts, known reasons; no sheet → null", store.sheetSummaryOf("{}") === null
    && eq(store.sheetSummaryOf(js({ sheet: { taken: 1.7, items: -2, skipped: [{ reason: "x" }], failed: true } })), { ...SUM({ taken: 1 }), failed: true }));

  // §3 the form
  console.log("§3 readSheetForm");
  const big = new File([new Uint8Array(S.SHEET_FILE_MAX_BYTES + 1)], "loesung.pdf", { type: PDF });
  const MODULE = "Das Modul fehlt — bitte über die Modulkarte hinzufügen.", FILES = "Bitte Übungsblatt und Musterlösung wählen — je eine PDF- oder Word-Datei.";
  const FORMS: [string, FormData | null, number, string][] = [
    ["semester 100", form({ semester: "100" }), 400, MODULE], ["no Musterlösung", form({ solution: null }), 400, FILES],
    ["two sheets", form({ sheet: [file(SHEET_PDF, "a.pdf"), file(SHEET_PDF, "b.pdf")] }), 400, FILES],
    ["an empty sheet", form({ sheet: file(new Uint8Array(0), "leer.pdf") }), 400, "Übungsblatt: Die Datei ist leer."],
    ["a Musterlösung over 25 MB", form({ solution: big }), 413, "Musterlösung: Die Datei ist größer als 25 MB."],
    ["… in English", form({ solution: big }), 413, "Model solution: The file is larger than 25 MB."],
    ["a .txt Musterlösung", form({ solution: file(new TextEncoder().encode("t = 2,34"), "loesung.txt", "text/plain") }), 415, `Musterlösung: ${SOURCE_REFUSAL_TEXT.format.de}`],
  ];
  for (const [what, f, status, error] of FORMS) {
    const r = await S.readSheetForm(f, what.includes("English") ? "english" : "german");
    check(`${what} → ${status} „${error}“`, !r.ok && r.status === status && r.error === error, r.ok ? "ok" : r);
  }
  const ok = await S.readSheetForm(form(), "german");
  if (!ok.ok) throw new Error(ok.error);
  check("a good form", ok.semester === 1 && ok.subjectMain === SUBJ && ok.sheet.path === "blatt3.pdf"
    && ok.sheet.mimeType === PDF && ok.sheet.sha256 === sha(SHEET_PDF) && Buffer.from(ok.solution.base64 ?? "", "base64").equals(Buffer.from(SOL_PDF)));

  // §4 prepareSheet
  console.log("§4 prepareSheet");
  const blank = await PDFDocument.create();
  blank.addPage();
  const EMPTY = await blank.save();
  const p16 = await deckPdf(pagesOf(16, "Aufgabe")), p15 = await deckPdf(pagesOf(15, "Lösung"));
  const copyOf = file(SHEET_PDF, "kopie.pdf");
  const PREP: [string, FormData, string, number, string][] = [
    ["no lecture (+ same bytes)", form({ semester: "2", solution: copyOf }), "german", 404, "Dieses Modul gibt es in deiner Bibliothek nicht."],
    ["no procedure (+ same bytes)", form({ subjectMain: "Methodenlehre", solution: copyOf }), "german", 409, "Für dieses Modul gibt es noch kein Rechenverfahren aus deinen Vorlesungen — lade zuerst die Vorlesung hoch."],
    ["same bytes (+ textless)", form({ sheet: file(EMPTY, "a.pdf"), solution: file(EMPTY, "b.pdf") }), "german", 422, "Übungsblatt und Musterlösung sind dieselbe Datei."],
    ["textless sheet (SK-22)", form({ sheet: file(EMPTY, "leer.pdf") }), "german", 422, "Übungsblatt: In dieser Datei steht kein Text — bitte als PDF mit Text hochladen."],
    ["unreadable (EN)", form({ solution: file(new TextEncoder().encode("kein PDF"), "loesung.pdf") }), "english", 422, `Model solution: ${SOURCE_REFUSAL_TEXT.unreadable.en}`],
    ["31 pages together", form({ sheet: file(p16, "a.pdf"), solution: file(p15, "b.pdf") }), "german", 413, "Übungsblatt und Musterlösung haben zusammen 31 Seiten — höchstens 30 gehen."],
  ];
  for (const [what, f, language, status, error] of PREP) {
    const r = await S.prepareSheet(A, f, language);
    check(`${what} → ${status} „${error}“`, !r.ok && r.status === status && r.error === error, r.ok ? "ok" : r);
  }
  const both = await teamUploadIntake([ok.sheet, ok.solution], "", "german");
  const prepared = await S.prepareSheet(A, form(), "german");
  if (!prepared.ok) throw new Error(prepared.error);
  check("a Musterlösung reprinting the sheet: kept, ONE file a call (SK-02)",
    both.sources.length === 1 && both.notices.length === 1 && prepared.sheet.extract.pageCount === 2 && prepared.solution.extract.pageCount === 3
      && prepared.module.moduleCode === "STA1" && eq(prepared.procedures.map((p) => p.conceptId), [tt.id, z.id, bin.id]));

  // §5 the stream
  console.log("§5 the stream");
  type Plan = { reply?: string; items?: number; summary?: Partial<Summary>; onFailed?: Partial<Summary>; ms?: number; quotaFirst?: boolean; atCall?: () => void; during?: () => Promise<void> };
  let plan: Plan = {};
  const writeSheet = async (id: string, p?: Partial<Summary>) => {
    if (p) await prisma.conceptRun.update({ where: { id }, data: { summary: js({ ...JSON.parse((await prisma.conceptRun.findUnique({ where: { id } }))?.summary || "{}"), sheet: SUM(p) }) } });
  };
  const outcome = (status: "done" | "degraded") => ({ status, followUps: [], warnings: [] });
  const stub: TeamRoleModule<unknown, unknown> = {
    role: "author_procedure",
    async compose(_c, t) { plan.atCall?.(); return { request: { contents: [{ role: "user", parts: [{ text: t.key }] }], config: { systemInstruction: "" } }, promptHash: t.key }; },
    parse: (raw) => ({ ok: raw === "SHEET", value: raw, missingKeys: [], truncated: false, warnings: [] }),
    async reduce(ctx) {
      for (let i = 0; i < (plan.items ?? 0); i++) {
        await prisma.conceptItem.create({ data: { userId: ctx.userId, semester: 1, subjectMain: SUBJ, runId: ctx.run.id, family: "procedure", lane: "procedure", text: "t", secret: "{}", status: "live", dedupeKey: `pr:${ctx.run.id}:${i}` } });
      }
      await plan.during?.();
      await writeSheet(ctx.run.id, plan.summary);
      return outcome("done");
    },
    async onFailed(ctx) { await writeSheet(ctx.run.id, plan.onFailed); return outcome("degraded"); },
  };
  const DRAIN = {
    registry: { ...TEAM_ROLE_MODULES, author_procedure: stub } as TeamRoleRegistry, lanes: async () => lanesFor([{ id: "L1", email: "l@example.test" }]),
    benched: () => false, modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  const deleted: string[] = [];
  let archived = 0;
  const archive = async (a: { files: { name?: string }[] }) => {
    const urls = a.files.map((f) => `file:///archive/${++archived}-${f.name}`);
    return { content: js({ fileUrl: urls[0] }), urls };
  };
  let hour = 0;
  let clock = new ManualClock(T0);
  const sheetRun = async (userId: string, o: { language?: string; stop?: () => boolean; streamMs?: number } = {}) => {
    clock = new ManualClock(T0 + 3 * 3_600_000 * ++hour);   // its own hour: the login's pacing counts per hour
    const language = o.language ?? "german";
    const prep = await S.prepareSheet(userId, form({ language }), language);
    if (!prep.ok) throw new Error(prep.error);
    const jobId = await S.createSheetJob(userId, prep, language);
    const events: { event: string; data: Record<string, unknown> }[] = [];
    let calls = 0;
    const gen: TeamGenerate = async () => {
      if (plan.quotaFirst && calls++ === 0) throw new Error("Every Gemini-Abo login failed: quota exhausted");
      await clock.sleep(plan.ms ?? 30_000);
      return { text: plan.reply ?? "SHEET", served: null };
    };
    let drain: Promise<unknown> | null = null;
    await drive(S.streamTeamSheet({
      userId, jobId, language, ...prep, archive, clock, streamMs: o.streamMs, deleteArchived: async (url) => { deleted.push(url); },
      throwIfCancelled: async () => { if (o.stop?.()) throw new PipelineCancelledError(language); },
    }, (event, data) => events.push({ event, data }), () => { drain = runDrainSlice(userId, clock, gen, DRAIN); }), clock);
    const jobAtEnd = (await prisma.backgroundJob.findUnique({ where: { id: jobId } }))?.status;
    if (drain) await drive(drain, clock);
    return {
      jobId, events, jobAtEnd, last: events[events.length - 1], job: await prisma.backgroundJob.findUnique({ where: { id: jobId } }),
      sources: await prisma.conceptSource.findMany({ where: { userId, uploadId: jobId }, orderBy: { ordinal: "asc" } }),
      steps: events.filter((e) => e.event === "progress").map((e) => `${e.data.step} ${e.data.message}`),
    };
  };
  type Ran = Awaited<ReturnType<typeof sheetRun>>;
  const order = (r: Ran) => js(r.events.map((e) => (e.event === "progress" ? e.data.step : e.event)));
  const due = new Date(T0 + 3 * 864e5).toISOString();
  plan = { items: 10, summary: { ...every, firstDue: due } };
  const r1 = await sheetRun(A);
  const WRITING = "2 Aufgaben werden aus der Musterlösung geschrieben …";
  check("events in order", order(r1) === js(["job", 1, 2, 3, 4, "done"])
    && eq(r1.events[0].data, { jobId: r1.jobId, engine: "team", runId: r1.jobId }) && eq(r1.last.data, { success: true, continued: false, runId: r1.jobId, message: DONE_ALL }), r1.events);
  check("…their lines", eq(r1.steps, [
    "1 Übungsblatt: 2 Seiten · Musterlösung: 3 Seiten gelesen", WRITING, "3 9 Aufgaben gefunden · 3 mit Zahlen aus der Musterlösung belegt",
    `4 10 Rechenaufgaben gebaut · 2 Rechenaufgaben schon vorhanden — ${firstDuePhrase("german", new Date(due), new Date(clock.now()))}`,
  ]), r1.steps);
  check("…job done; both sources kept", r1.job?.status === "done" && !deleted.length && eq(r1.sources.map((s) => [s.kind, s.semester, s.subjectMain, s.sha256]), [["sheet", 1, SUBJ, sha(SHEET_PDF)], ["solution", 1, SUBJ, sha(SOL_PDF)]]));
  const run1 = await prisma.conceptRun.findUnique({ where: { id: r1.jobId }, include: { tasks: { orderBy: { createdAt: "asc" } } } });
  check("the run and its two tasks", run1?.kind === "sheet" && eq(run1.tasks.map((t) => t.role), ["intake", "author_procedure"])
    && run1.input === js({ uploadId: r1.jobId, semester: 1, subjectMain: SUBJ, moduleCode: "STA1", sheetName: "blatt3.pdf", solutionName: "loesung3.pdf" })
    && run1.tasks[1].input === js({ sheetSourceId: r1.sources[0].id, solutionSourceId: r1.sources[1].id, moduleCode: "STA1", procedureIds: [tt.id, z.id, bin.id], limit: 20 }));
  plan = { items: 2, summary: { tasks: 2, taken: 2, items: 2 } };
  const rEn = await sheetRun(await world(), { language: "english" });
  check("in English", eq(rEn.steps, [
    "1 Exercise sheet: 2 pages · model solution: 3 pages read", "2 Writing the tasks from the model solution …", "3 2 tasks found · 2 backed by numbers from the model solution", "4 2 calculation items built",
  ]) && rEn.last.data.message === "Exercise sheet saved: 2 of 2 tasks · 2 calculation items", rEn.steps);

  // §6 ends and stops
  console.log("§6 ends");
  const gone = (r: Ran) => r.sources.length === 0 && deleted.filter((u) => u.startsWith("file:///archive/")).length === 2;
  const ERROR = "Das Übungsblatt ließ sich nicht auswerten — nichts gespeichert. Bitte versuche es nochmal.";
  const TAIL = " — der Rest läuft im Hintergrund weiter";
  const ONE = { tasks: 1, taken: 1, items: 1 };
  const next = async (p: Plan, o: Parameters<typeof sheetRun>[1] = {}) => { deleted.length = 0; plan = p; return sheetRun(await world(), o); };
  const rNone = await next({ summary: { none: "Keine Zahlen in der Musterlösung." } });
  check("NONE: steps 1–3, done, removed (SK-23)", order(rNone) === js(["job", 1, 2, 3, "done"]) && rNone.last.data.message === NONE && rNone.job?.status === "done" && gone(rNone), rNone.events);
  for (const [what, p] of [["failed summary", { reply: "MISS", onFailed: { failed: true } }], ["no summary", {}], ["failed author", { reply: "MISS", onFailed: ONE }]] as [string, Plan][]) {
    const r = await next(p);
    check(`${what} → error, job error, removed (SK-06)`,
      eq(r.last, { event: "error", data: { message: ERROR } }) && r.job?.status === "error" && r.job.error === ERROR && gone(r), r.last);
  }
  const rLate = await next({ ms: 8 * 60_000, summary: ONE, items: 1 }, { streamMs: 5 * 60_000 });
  check("at streamMs: continued, job processing", rLate.last.data.continued === true && rLate.last.data.message === `Die Aufgaben werden noch geschrieben${TAIL}`
    && rLate.jobAtEnd === "processing" && rLate.job?.status === "done" && rLate.sources.length === 2 && deleted.length === 0, rLate.last);
  const rPark = await next({ quotaFirst: true, summary: ONE, items: 1 }, { streamMs: 5 * 60_000 });
  const wait = waitingText("quota", (await prisma.conceptTask.findFirst({ where: { runId: rPark.jobId, role: "author_procedure" } }))?.notBefore ?? null, "german");
  check("parked: step 2 says so, continued", eq(rPark.steps.slice(1), [WRITING, `2 ${wait}`]) && wait.startsWith("wartet auf Kontingent (ab ")
    && rPark.last.data.continued === true && rPark.last.data.message === `${wait}${TAIL}`, rPark.steps);
  let stop = false;
  const rStop = await next({ ms: 60_000, atCall: () => { stop = true; } }, { stop: () => stop });
  check("a stop before any item: removed", eq(rStop.last.data, { message: "Gestoppt — nichts gespeichert.", cancelled: true }) && rStop.jobAtEnd === "cancelled"
    && (await prisma.conceptRun.findUnique({ where: { id: rStop.jobId } }))?.status === "cancelled" && gone(rStop), rStop.last);
  stop = false;
  const rKept = await next({ items: 1, summary: ONE, during: async () => { stop = true; await clock.sleep(10_000); } }, { stop: () => stop });
  check("…with an item: kept", eq(rKept.last.data, { message: "Gestoppt — die gebauten Rechenaufgaben bleiben.", cancelled: true })
    && rKept.sources.length === 2 && deleted.length === 0, rKept.last);

  // §7 copies
  console.log("§7 copies");
  const sheetSha = sha(SHEET_PDF);
  const copy = (userId: string, uploadId: string) => prisma.conceptSource.create({
    data: { userId, uploadId, ordinal: 1, kind: "sheet", name: "b.pdf", mimeType: PDF, format: "pdf", pageCount: 2, semester: 1, subjectMain: SUBJ, sha256: sheetSha, archiveUrl: `file:///old/${uploadId}` },
  });
  check("a copy with items: 409", (await store.sheetCopies(A, 1, SUBJ, sheetSha)).exists
    && eq(await S.prepareSheet(A, form({ sheet: file(SHEET_PDF, "nochmal.pdf") }), "german"), { ok: false, status: 409, error: "Dieses Übungsblatt ist schon in deiner Bibliothek." }));
  const C = await world();
  await copy(C, "open-run");
  await prisma.conceptRun.create({ data: { id: "open-run", userId: C, kind: "sheet", status: "running", priorityClass: 2, callCap: 20 } });
  const openCopy = await store.sheetCopies(C, 1, SUBJ, sheetSha);
  await prisma.conceptRun.update({ where: { id: "open-run" }, data: { status: "cancelled" } });
  await copy(C, "no-run");
  const stale = await store.sheetCopies(C, 1, SUBJ, sheetSha);
  check("open → exists; closed empty or run-less → stale", eq(openCopy, { exists: true, stale: [] }) && eq({ ...stale, stale: stale.stale.sort() }, { exists: false, stale: ["no-run", "open-run"] }));
  deleted.length = 0;
  plan = { items: 1, summary: ONE };
  const rAgain = await sheetRun(C);
  check("…the next run removes them", rAgain.last.event === "done" && rAgain.sources.length === 2
    && (await prisma.conceptSource.count({ where: { userId: C, uploadId: { in: ["open-run", "no-run"] } } })) === 0 && deleted.includes("file:///old/open-run") && deleted.includes("file:///old/no-run"));

  // §8 the intake's sheet mode
  console.log("§8 intake");
  const D = await world();
  const job = await prisma.backgroundJob.create({ data: { type: S.TEAM_SHEET_JOB_TYPE, status: "pending", userId: D, subjectMain: SUBJ } });
  const saved = await saveSources(D, { uploadId: job.id, semester: 1, subjectMain: SUBJ }, [{ ...prepared.sheet, archiveUrl: null, kind: "sheet" }, { ...prepared.solution, archiveUrl: null, kind: "solution" }]);
  await createRun({ userId: D, kind: "sheet", jobId: job.id, input: { uploadId: job.id } }, sheetStart({ sheetSourceId: saved[0].sourceId, solutionSourceId: saved[1].sourceId, moduleCode: "STA1" }), new Date(T0));
  const intake = async () => {
    const row = (await prisma.conceptTask.findFirst({ where: { runId: job.id, key: "intake" } }))!;
    return intakeModule.run({ userId: D, language: "german", now: new Date(T0), run: (await readRun(job.id))!, served: null, taskId: row.id, warn: () => {} }, (await readTask(row.id)) as never);
  };
  const out = await intake();
  check("both sources, all pages → done, job processing", out.status === "done" && eq(out.commits, { sources: 2, pages: 5 })
    && (await prisma.backgroundJob.findUnique({ where: { id: job.id } }))?.status === "processing", out);
  await prisma.conceptSourcePage.deleteMany({ where: { sourceId: saved[1].sourceId, page: 3 } });
  const lost = await intake().then(() => "no throw", (e: Error) => e.message);
  check("a page missing → throws", /Seiten fehlen in loesung3\.pdf/.test(lost), lost);
  await prisma.conceptSource.delete({ where: { id: saved[1].sourceId } });
  const degraded = await intake();
  const author = await prisma.conceptTask.findFirst({ where: { runId: job.id, role: "author_procedure" } });
  check("a source gone → degraded, author cancelled", degraded.status === "degraded" && /solution source .* is gone/.test(degraded.warnings.join()) && author?.status === "cancelled", degraded);

  // §9 the route's text
  console.log("§9 route");
  const route = fs.readFileSync(new URL("../src/app/api/concepts/sheet/route.ts", import.meta.url), "utf8");
  const at = (needle: string) => route.indexOf(needle);
  const inOrder = (...needles: string[]) => needles.every((x, i) => at(x) >= 0 && (i === 0 || at(needles[i - 1]) < at(x)));
  check("force-dynamic, POST only, no prisma",
    route.startsWith('export const dynamic = "force-dynamic";') && at("export async function POST") > 0 && at("export async function GET") < 0 && !/@\/lib\/db|prisma/.test(route));
  check("spec J's order",
    inOrder("{ status: 401 }", "!access.concepts", "{ status: 403 }", 'access.conceptEngine !== "team"', '{ error: "engine" }, { status: 409 }', "canAffordModules(userId, 1)", "{ status: 402 }",
      "req.formData()", "prepareSheet(userId, form, language)", "{ error: prep.error }, { status: prep.status }", "createSheetJob(", "{ status: 500 }", "new ReadableStream")
      && route.includes('details: "You do not have enough credits to generate this module. Please top up your balance."'));
  check("kick in onEnqueued, after(), NDJSON, heartbeat, stop",
    /streamTeamSheet\([\s\S]*?\(\) => \{\s*drains\.push\(startDrainIfIdle\(userId, "sheet", origin\)/.test(route) && /after\(async \(\) => \{\s*await runSettled;\s*await Promise\.allSettled\(drains\);/.test(route)
      && ['"Content-Type": "application/x-ndjson"', '"Cache-Control": "no-cache"', "startJobHeartbeat(jobId)", "makeCancelChecker(jobId, language)"].every((x) => route.includes(x)));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
