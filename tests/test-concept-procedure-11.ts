// @suite conceptprocedure
/**
 * P14 review round 1 — the Übungsblatt's request and stream (`concept-team-sheet.ts`, `concept-sheet-store.ts`) on the real drainer
 * with a stub author, as -4 runs them: a copy whose run is queued, running or parked refuses the same sheet (RQ-02), the run's
 * re-check of a copy that started meanwhile (RQ-02), an author that fails after it built items (RQ-03), the 30-page boundary
 * (RQ-05), the PDF/Word rule the sheet shares with the intake (RQ-07). A throwaway SQLite, a manual clock. Statistics only.
 */
// SECTIONS (grep "  // §"): 1 copies · 2 a concurrent copy · 3 a failure after items · 4 pages and formats
import { createHash } from "node:crypto";
import fs from "node:fs";
import type { TeamGenerate, TeamRoleModule, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import { ManualClock, T0, deckPdf, drive, openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = JSON.stringify;
const SUBJ = "Statistik I", PDF = "application/pdf";
type Slide = { title: string; lines: string[] };
const SHEET: Slide[] = [{ title: "Übungsblatt 5: z-Werte", lines: ["Ein Test hat den Mittelwert 100 und die Standardabweichung 15.", "Berechnen Sie den z-Wert von 127 Punkten."] }];
const SOLUTION: Slide[] = [...SHEET, { title: "Musterlösung", lines: ["z = (127 - 100) / 15 = 1,80"] }];
const pagesOf = (k: number, what: string): Slide[] => Array.from({ length: k }, (_, i) => ({ title: `${what} ${i + 1}`, lines: [`Berechnen Sie den Mittelwert der Stichprobe ${i + 1}.`] }));

async function main() {
  const w = await openWorld("concept-procedure-11");
  try {
    await run(w);
  } finally {
    w.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-11.ts): all checks passed");
  process.exit(0);
}

async function run(w: Awaited<ReturnType<typeof openWorld>>) {
  const { prisma, mkUser } = w;
  const [S, store, { teamUploadRefusal }, { runDrainSlice, lanesFor }, { TEAM_ROLE_MODULES }] = await Promise.all([
    import("../src/lib/quiz/concept-team-sheet"), import("../src/lib/concepts/concept-sheet-store"), import("../src/lib/quiz/concept-team-intake"),
    import("../src/lib/team/team-drain"), import("../src/lib/team/team-registry"),
  ]);
  const [SHEET_PDF, SOL_PDF] = [await deckPdf(SHEET), await deckPdf(SOLUTION)];
  const sha = createHash("sha256").update(SHEET_PDF).digest("hex");
  const file = (bytes: Uint8Array, name: string, type = PDF) => new File([new Uint8Array(bytes)], name, { type });
  const form = (o: Record<string, unknown> = {}) => {
    const f = new FormData();
    const all = { semester: "1", subjectMain: SUBJ, language: "german", sheet: file(SHEET_PDF, "blatt5.pdf"), solution: file(SOL_PDF, "loesung5.pdf"), ...o };
    for (const [k, v] of Object.entries(all)) f.append(k, v as string | Blob);
    return f;
  };
  let n = 0;
  /** His module: one lecture with the z-standardisation (a Procedure-KIND concept). */
  const world = async () => {
    const u = await mkUser();
    const l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++n}`, semester: 1, subjectMain: SUBJ, title: "VL 1", lane: "team", status: "ready",
      createdAt: new Date(T0 - 10 * 864e5) } });
    await prisma.concept.create({ data: { userId: u, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle: `K${++n}`, name: "z-Standardisierung", rank: "A", card: "{}",
      lane: "team", cardKind: "Procedure", tier: "T1" } });
    return u;
  };
  const copy = (userId: string, uploadId: string) => prisma.conceptSource.create({
    data: { userId, uploadId, ordinal: 0, kind: "sheet", name: "a.pdf", mimeType: PDF, format: "pdf", pageCount: 1, semester: 1, subjectMain: SUBJ, sha256: sha, archiveUrl: `file:///old/${uploadId}` },
  });
  /** The stub author: `items` built for its run, then its summary — or, `throws`, a reduce failing half-way on every try, each
   *  failure followed by the next tick's slice (`next`); its onFailed says so, as the real one does. */
  let plan: { items: number; throws: boolean } = { items: 1, throws: false };
  let next: (() => void) | null = null;
  const writeSheet = async (runId: string, sheet: Record<string, unknown>) => {
    const row = await prisma.conceptRun.findUnique({ where: { id: runId } });
    await prisma.conceptRun.update({ where: { id: runId }, data: { summary: js({ ...JSON.parse(row?.summary || "{}"), sheet: { tasks: 1, taken: 1, items: 0, kept: 0, units: 1,
      firstDue: null, skipped: [], none: null, ...sheet } }) } });
  };
  const stub: TeamRoleModule<unknown, unknown> = {
    role: "author_procedure",
    async compose(_c, t) { return { request: { contents: [{ role: "user", parts: [{ text: t.key }] }], config: { systemInstruction: "" } }, promptHash: t.key }; },
    parse: (raw) => ({ ok: raw === "SHEET", value: raw, missingKeys: [], truncated: false, warnings: [] }),
    async reduce(ctx) {
      for (let i = 0; i < plan.items; i++) {
        await prisma.conceptItem.upsert({ where: { userId_dedupeKey: { userId: ctx.userId, dedupeKey: `pr:${ctx.run.id}:${i}` } }, update: {},
          create: { userId: ctx.userId, semester: 1, subjectMain: SUBJ, runId: ctx.run.id, family: "procedure", lane: "procedure", text: "z", secret: "{}", status: "live", dedupeKey: `pr:${ctx.run.id}:${i}` } });
      }
      if (plan.throws) { next?.(); throw new Error("the reduce failed half-way"); }
      await writeSheet(ctx.run.id, { items: plan.items });
      return { status: "done", followUps: [], warnings: [] };
    },
    async onFailed(ctx) { await writeSheet(ctx.run.id, { tasks: 0, taken: 0, units: 0, failed: true }); return { status: "degraded", followUps: [], warnings: [] }; },
  };
  const DRAIN = {
    registry: { ...TEAM_ROLE_MODULES, author_procedure: stub } as TeamRoleRegistry, lanes: async () => lanesFor([{ id: "L1", email: "l@example.test" }]),
    benched: () => false, modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  const deleted: string[] = [];
  let archived = 0;
  const archive = async (a: { files: { name?: string }[] }) => {
    archived += a.files.length;
    const urls = a.files.map((f) => `file:///archive/${archived}-${f.name}`);
    return { content: js({ fileUrl: urls[0] }), urls };
  };
  let hour = 0;
  /** One sheet: prepared, its job, the stream, the drain it kicks; `before` runs between the request's checks and the stream. */
  const sheetRun = async (userId: string, before: () => Promise<unknown> = async () => {}) => {
    const clock = new ManualClock(T0 + 3 * 3_600_000 * ++hour);
    const prep = await S.prepareSheet(userId, form(), "german");
    if (!prep.ok) throw new Error(prep.error);
    const jobId = await S.createSheetJob(userId, prep, "german");
    await before();
    const events: { event: string; data: Record<string, unknown> }[] = [];
    const gen: TeamGenerate = async () => { await clock.sleep(30_000); return { text: "SHEET", served: null }; };
    const drains: Promise<unknown>[] = [];
    next = () => { drains.push(clock.sleep(60_000).then(() => runDrainSlice(userId, clock, gen, DRAIN))); };
    await drive(S.streamTeamSheet({ userId, jobId, language: "german", ...prep, archive, clock, deleteArchived: async (url) => { deleted.push(url); } },
      (event, data) => events.push({ event, data }), () => { drains.push(runDrainSlice(userId, clock, gen, DRAIN)); }), clock);
    while (drains.length) await drive(drains.shift() as Promise<unknown>, clock);
    return { jobId, last: events[events.length - 1], job: await prisma.backgroundJob.findUnique({ where: { id: jobId } }),
      sources: await prisma.conceptSource.findMany({ where: { userId, uploadId: jobId } }) };
  };

  // §1 copies
  console.log("§1 a copy whose run still builds refuses the same sheet (RQ-02)");
  const open: Record<string, unknown> = {};
  for (const status of ["queued", "running", "parked", "cancelled", "failed"]) {
    const u = await world(), id = `copy-${status}-${++n}`;
    await copy(u, id);
    await prisma.conceptRun.create({ data: { id, userId: u, kind: "sheet", status, priorityClass: 2, callCap: 20 } });
    const prep = await S.prepareSheet(u, form(), "german");
    open[status] = [(await store.sheetCopies(u, 1, SUBJ, sha)).exists, prep.ok ? 200 : prep.status];
  }
  check("queued, running, parked → exists, 409 before any spend; cancelled, failed (no item) → stale, accepted",
    js(open) === js({ queued: [true, 409], running: [true, 409], parked: [true, 409], cancelled: [false, 200], failed: [false, 200] }), open);

  // §2 a concurrent copy
  console.log("§2 the run re-checks the copies: a second request that started meanwhile (RQ-02)");
  const C = await world();
  const archivedBefore = archived;
  const raced = await sheetRun(C, async () => {
    await copy(C, "concurrent");
    await prisma.conceptRun.create({ data: { id: "concurrent", userId: C, kind: "sheet", status: "running", priorityClass: 2, callCap: 20 } });
  });
  check("its stream ends with the 409 sentence, the job `error`; nothing archived or stored, no author task",
    js(raced.last) === js({ event: "error", data: { message: "Dieses Übungsblatt ist schon in deiner Bibliothek." } }) && raced.job?.status === "error"
    && raced.job.error === "Dieses Übungsblatt ist schon in deiner Bibliothek." && archived === archivedBefore && raced.sources.length === 0
    && (await prisma.conceptTask.count({ where: { runId: raced.jobId } })) === 0, raced.last);
  const D = await world();
  const calm = await sheetRun(D);
  check("counter-case: no copy meanwhile → done, both sources stored", calm.last?.event === "done" && calm.sources.length === 2 && calm.job?.status === "done", calm.last);

  // §3 a failure after items
  console.log("§3 an author failing after it built items (RQ-03)");
  deleted.length = 0;
  plan = { items: 1, throws: true };
  const E = await world();
  const half = await sheetRun(E);
  const PARTIAL = "Das Übungsblatt ließ sich nicht ganz auswerten — die gebauten Rechenaufgaben bleiben.";
  check("the „partial“ sentence, the job `error` with it; both sources and its item kept, nothing deleted",
    js(half.last) === js({ event: "error", data: { message: PARTIAL } }) && half.job?.status === "error" && half.job.error === PARTIAL && half.sources.length === 2
    && deleted.length === 0 && (await prisma.conceptItem.count({ where: { userId: E, runId: half.jobId } })) === 1, { last: half.last, deleted });
  plan = { items: 0, throws: true };
  const F = await world();
  const none = await sheetRun(F);
  check("counter-case: failing before any item → „nichts gespeichert“, its sources and archive removed",
    none.last?.data.message === "Das Übungsblatt ließ sich nicht auswerten — nichts gespeichert. Bitte versuche es nochmal." && none.sources.length === 0 && deleted.length === 2, none.last);

  // §4 pages and formats
  console.log("§4 the 30-page boundary (RQ-05) and the PDF/Word rule (RQ-07)");
  const G = await world();
  const pages = async (a: number, b: number) => S.prepareSheet(G, form({ sheet: file(await deckPdf(pagesOf(a, "Aufgabe")), "a.pdf"), solution: file(await deckPdf(pagesOf(b, "Lösung")), "b.pdf") }), "german");
  const [p30, p31] = [await pages(15, 15), await pages(16, 15)];
  check("15 + 15 = 30 pages accepted; 31 refused (413)", p30.ok && !p31.ok && p31.status === 413, [p30.ok, p31.ok ? 200 : p31.status]);
  const refused = (name: string, mimeType: string) => teamUploadRefusal([{ name, mimeType }], "") !== null;
  check("the intake's rule: .pdf, .docx (any case) or their MIME types pass; .xlsx, .txt do not",
    !refused("blatt.PDF", "") && !refused("blatt.docx", "") && !refused("scan", PDF) && refused("blatt.xlsx", "application/vnd.ms-excel") && refused("blatt.txt", "text/plain"));
  const sheetForm = async (name: string, type: string) => { const r = await S.readSheetForm(form({ sheet: file(SHEET_PDF, name, type) }), "german"); return r.ok ? 200 : r.status; };
  check("…the sheet's form uses it (a Word name passes the form, a spreadsheet is 415)", (await sheetForm("blatt.docx", "")) === 200 && (await sheetForm("blatt.xlsx", "")) === 415);
  const upload = fs.readFileSync(new URL("../src/components/concepts/ConceptSheetUpload.tsx", import.meta.url), "utf8");
  check("the card's picker offers the same two (its accept text)", upload.includes('".pdf,.docx"'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
