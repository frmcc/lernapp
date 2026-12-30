// @suite teamupload
/**
 * [P9h3, R1] The one re-read of a Reader part that read no page, on a database — a file of `npm run test:teamupload` (the
 * harness: tests/team-upload-harness.ts; the pure plan: tests/test-concept-reader-reread.ts). The six-page statistics deck
 * goes through the REAL upload DAG (stream, drainer, executor, reader IO, `team-knowledge-reducers.ts › joinReader`) with
 * the Reader's served count set per call: run 8's reader:2 got 19,311 input tokens on the Abo and named units whose anchors
 * stand on no page. Statistics only (root rule 12).
 *
 * Pinned:
 *   §1 a part that read no page is read ONCE more before the join: `reader:0:r1` (group read), the join waits for it and
 *      builds K1 from its reply — the first reply's units never become units —, the bench stays reader:0's; two Reader calls.
 *   §2 a second failure joins on the first reply as before, with a warning: no page again (two calls, never a third), or
 *      the re-read's call failed (the part's pages are not left uncovered, the upload lives on).
 *   §3 a part that read is never re-read: a count over the floor, an API count, [P9h3 review COR-1] and — the deck's six pages
 *      being under `READER_UNREAD.countPages` — a count under the floor beside anchors on body lines (a small upload); units
 *      anchored on their page titles under the floor are re-read in the PDF, never in the same deck as a Word file (its pages
 *      go as text: the join passes the sources' formats, `team-knowledge-reducers.ts › joinReader`).
 */
// SECTIONS (grep "    // §"):
//   §1 one re-read, the join on its reply · §2 a second failure · §3 never for a part that read
import { strToU8, zipSync } from "fflate";
import type { TeamGenerate } from "../src/lib/concepts/concept-team-types";
import { BUILD_NOTHING, BUILD_UNITS, ManualClock, SLIDES, T0, U_RANGE, U_SD, U_VAR, check, finish, openWorld, readerReply } from "./team-upload-harness";

/** A Reader unit whose ANCHOR is a sentence of its own (on no slide of the deck). */
const invented = (key: string, name: string, kern: boolean, tier: string, page: number, anchor: string) => [
  "===UNIT_START===", `KEY: ${key}`, "TOPIC: T1", `NAME: ${name}`, "KIND: Begriff", `KERN: ${kern ? "ja" : "nein"}`, "TRICKY: nein", `TIER: ${tier}`,
  "PRECISION: nein", "SET_LIKE: nein", `PAGES: ${page}`, `ANCHOR: „${anchor}“`, "EMPHASIS: -", "DEPENDS_ON: -", "CONFUSABLE_WITH: -", "EXISTING: -", "===UNIT_END===",
].join("\n");
/** What a call that saw only the PAGE_INDEX names: three units from the titles' neighbourhood, none of their anchors on a slide. */
const UNREAD = readerReply(6, [
  invented("U1", "Varianzanalyse", true, "T1", 2, "Die Varianzanalyse vergleicht die Mittelwerte von mehr als zwei Gruppen."),
  invented("U2", "Standardfehler", true, "T1", 3, "Der Standardfehler schätzt die Streuung des Stichprobenmittelwerts."),
  invented("U3", "Variationskoeffizient", false, "T2", 4, "Der Variationskoeffizient teilt die Standardabweichung durch den Mittelwert."),
]);
const READ = readerReply(6, [U_VAR, U_SD, U_RANGE]);
/** [P9h3 review COR-1] The units a call that saw only the PAGE_INDEX can still anchor: their page titles, which locate. */
const TITLED = readerReply(6, [U_VAR, U_SD, U_RANGE].map((u) => u.replace(/ANCHOR: „[^“]*“/, `ANCHOR: „${/NAME: (.+)/.exec(u)?.[1]}“`)));
/** The lecture deck as a Word file: one page per slide, its title a heading (`concept-docx-pages.ts › docxPages`). */
function deckDocx(): Uint8Array {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const para = (text: string, heading = false, last = false) =>
    `<w:p>${heading ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : ""}<w:r><w:t xml:space="preserve">${text}</w:t></w:r>${last ? '<w:r><w:br w:type="page"/></w:r>' : ""}</w:p>`;
  const body = SLIDES.map((sl, i) => [para(sl.title, true), ...sl.lines.map((l, k) => para(l, false, k === sl.lines.length - 1 && i < SLIDES.length - 1))].join("")).join("");
  return zipSync({
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "word/document.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`),
  });
}
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MS = { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 5_000 };

async function main() {
  const w = await openWorld("team-upload-reread-p9h3");
  const { prisma, model, mkUser, mkFile, upload } = w;
  try {
    const { ROLE_STATIC } = await import("../src/lib/concepts/concept-team-contract");
    const { k1Of } = await import("../src/lib/concepts/concept-knowledge-store");
    const { readerReducer } = await import("../src/lib/team/team-knowledge-reducers");
    const { readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { readTask } = await import("../src/lib/concepts/concept-team-queue");
    const uncoveredOf = async (userId: string, uploadId: string) => k1Of((await prisma.conceptLecture.findFirst({ where: { userId, uploadId } }))?.coverage ?? "{}").uncovered;
    /** The Reader's served count per call in call order (`null`: the stand-in's own); `provider` overrides its provider. */
    const counted = (gen: TeamGenerate, counts: readonly (number | null)[], provider?: "api"): TeamGenerate => {
      let n = 0;
      return async (call) => {
        const i = call.stepLabel === ROLE_STATIC.reader.meterLabel ? n++ : -1;
        const out = await gen(call);
        const c = i >= 0 ? counts[i] : null;
        if (i < 0 || !out.served || (c === null && !provider)) return out;
        return { ...out, served: { ...out.served, ...(c !== null ? { inputTokens: c } : {}), ...(provider ? { provider } : {}) } };
      };
    };
    const readersOf = async (runId: string) => prisma.conceptTask.findMany({ where: { runId, role: "reader" }, orderBy: [{ createdAt: "asc" }, { key: "asc" }] });
    const warningsOf = (t: { warnings: string } | undefined) => JSON.parse(t?.warnings ?? "[]") as string[];
    const unitNames = async (userId: string, runId: string) =>
      (await prisma.concept.findMany({ where: { userId, lecture: { uploadId: runId } }, orderBy: { handle: "asc" }, select: { name: true } })).map((c) => c.name);
    const summaryOf = async (runId: string) => JSON.parse((await prisma.conceptRun.findUnique({ where: { id: runId } }))?.summary ?? "{}") as Record<string, unknown>;

    // §1 one re-read, the join on its reply
    console.log("a part that read no page is read once more; the join waits for it and reads its reply");
    {
      const u = await mkUser();
      const c = new ManualClock(T0);
      const m = model(c, { "reader:#1": UNREAD, "reader:#2": READ, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS);
      const r = await upload(u, c, counted(m.gen, [19_311, 45_858]));
      const readers = await readersOf(r.jobId);
      check("two Reader calls: reader:0, then ONE re-read reader:0:r1 (group read, reader:0's pages), both done",
        m.calls.filter((x) => x === "reader").length === 2 && readers.map((t) => `${t.key}:${t.status}`).join(",") === "reader:0:done,reader:0:r1:done"
        && readers[1].groupKey === "read" && JSON.stringify(JSON.parse(readers[1].input).pages) === JSON.stringify(JSON.parse(readers[0].input).pages),
        readers.map((t) => `${t.key}:${t.status}`));
      check("reader:0's warning names why: its count under the floor of its six pages and its anchors on no page",
        warningsOf(readers[0]).includes("reader part reader:0 read no page (19311 input tokens < 21900 for 6 page(s), none of 3 anchor(s) on a body line; 3 of 3 anchors on no page of 1–6) — read once more as reader:0:r1"),
        warningsOf(readers[0]));
      const summary = await summaryOf(r.jobId);
      check("the re-read joined (the run's readerJoin is its task), with the line that its reply replaced the first",
        summary.readerJoin === readers[1].id && warningsOf(readers[1]).includes("reader part reader:0 read again as reader:0:r1: its reply replaces the one that read no page"),
        [summary.readerJoin, warningsOf(readers[1])]);
      const names = await unitNames(u, r.jobId);
      check("K1 from the re-read's reply: Varianz, Standardabweichung, Spannweite — none of the first reply's units",
        ["Varianz", "Standardabweichung", "Spannweite"].every((n) => names.includes(n)) && !["Varianzanalyse", "Standardfehler", "Variationskoeffizient"].some((n) => names.includes(n)), names);
      const bench = summary.kernBench as { part: string }[] | undefined;
      check("…its Kern bench under reader:0, never the re-read's key", Array.isArray(bench) && bench.length === 1 && bench[0].part === "reader:0", bench);
    }

    // §2 a second failure
    console.log("a second failure joins on the first reply, with a warning — never a third call");
    {
      const u = await mkUser();
      const c = new ManualClock(T0);
      const m = model(c, { "reader:#1": UNREAD, "reader:#2": UNREAD, "builder:default": BUILD_NOTHING }, MS);
      const r = await upload(u, c, counted(m.gen, [19_311, 19_402]));
      const readers = await readersOf(r.jobId);
      check("no page again: two Reader calls, never a third; both parts done",
        m.calls.filter((x) => x === "reader").length === 2 && readers.map((t) => `${t.key}:${t.status}`).join(",") === "reader:0:done,reader:0:r1:done", readers.map((t) => `${t.key}:${t.status}`));
      const names = await unitNames(u, r.jobId);
      check("…the join reads the first reply, as the run without a re-read would (its units are K1's), and says so",
        ["Varianzanalyse", "Standardfehler", "Variationskoeffizient"].every((n) => names.includes(n))
        && warningsOf(readers[1]).includes("reader part reader:0 read no page twice (reader:0:r1: 19402 input tokens < 21900 for 6 page(s), none of 3 anchor(s) on a body line; 3 of 3 anchors on no page of 1–6) — it joins on its first reply"),
        [names, warningsOf(readers[1])]);

      const v = await mkUser();
      const c2 = new ManualClock(T0);
      const m2 = model(c2, { "reader:#1": UNREAD, "reader:#2": "!throw model not cli-servable", "builder:default": BUILD_NOTHING }, MS);
      const r2 = await upload(v, c2, counted(m2.gen, [19_311]));
      const readers2 = await readersOf(r2.jobId);
      const failed = readers2.find((t) => t.key === "reader:0:r1");
      check("the re-read's call failed for good: reader:0 joins on its first reply (its units are K1's)",
        readers2.find((t) => t.key === "reader:0")?.status === "done" && failed?.status === "failed" && (await unitNames(v, r2.jobId)).includes("Varianzanalyse"),
        readers2.map((t) => `${t.key}:${t.status}`));
      // A failure's own reduce lines are not kept on the row (`team-exec.ts › afterFinalFailure`): the part stays named by
      // the line its re-read was planned with.
      check("…reader:0's row still names why it was read again",
        warningsOf(readers2.find((t) => t.key === "reader:0")).some((x) => x.startsWith("reader part reader:0 read no page (19311 input tokens < 21900 for 6 page(s)")),
        warningsOf(readers2.find((t) => t.key === "reader:0")));
      // The failure's tail, read straight off the reducer (under another task id, so the join stays the one that ran).
      const runRec = await readRun(r2.jobId);
      const tail = async (key: string) => {
        const t = await readTask(readers2.find((x) => x.key === key)?.id ?? "");
        const out = await readerReducer.onFailed!({ userId: v, language: "german", now: new Date(c2.now()), run: runRec!, served: null, taskId: "probe", warn: () => {} },
          { ...t!, id: `probe-${key}`, input: t!.input as never });
        return out.warnings[0];
      };
      check("…the re-read's failure says its part joins on its first reply; a part's own failure still leaves its pages uncovered",
        (await tail("reader:0:r1")) === "reader part reader:0:r1 failed — its part joins on its first reply"
        && (await tail("reader:0")) === "reader part reader:0 failed — its pages stay uncovered", [await tail("reader:0:r1"), await tail("reader:0")]);
      const uncovered = await uncoveredOf(v, r2.jobId);
      const run = await prisma.conceptRun.findUnique({ where: { id: r2.jobId } });
      check("…no page of it is listed uncovered, and the upload lives on (the run is not failed, the stream ends done)",
        uncovered.length === 0 && run?.status !== "failed" && r2.events[r2.events.length - 1]?.event === "done", [uncovered, run?.status, r2.events[r2.events.length - 1]?.event]);
    }

    // §3 never for a part that read
    console.log("a part that read is never re-read");
    {
      const u = await mkUser();
      const c = new ManualClock(T0);
      const m = model(c, { "reader:#1": READ, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS);
      const r = await upload(u, c, counted(m.gen, [45_858]));
      const readers = await readersOf(r.jobId);
      check("a count over the floor, anchors on their pages: one Reader call, no re-read, no re-read warning",
        m.calls.filter((x) => x === "reader").length === 1 && readers.length === 1 && !warningsOf(readers[0]).some((x) => x.includes("read no page")),
        readers.map((t) => `${t.key}:${t.status}`));


      const v = await mkUser();
      // Its own hour: the login's background budget (`CONCEPT_POLICY.team.loginBackgroundCallsPerHour`) counts the calls of every
      // earlier upload of this file, all at T0 on the same login — the goal reader's one call per upload (2026-10-15) tipped it.
      const c2 = new ManualClock(T0 + 3 * 3_600_000);
      const m2 = model(c2, { "reader:#1": READ, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS);
      const r2 = await upload(v, c2, counted(m2.gen, [19_311], "api"));
      check("an API count under the floor (the file goes inline): one Reader call", m2.calls.filter((x) => x === "reader").length === 1 && (await readersOf(r2.jobId)).length === 1);

      // [P9h3 review COR-1] A small upload's part that read lies near the prompt alone: 20,000 < 21,900 for six pages. As built
      // (24,000 + 250 a page alone) it was re-read every time and then joined with a false „read no page twice“. Two hours on,
      // so the cases before leave L1's pacing budget (`loginBackgroundCallsPerHour`, counted across accounts) free.
      const s = await mkUser();
      const c3 = new ManualClock(T0 + 2 * 60 * 60_000);
      const m3 = model(c3, { "reader:#1": READ, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS);
      const r3 = await upload(s, c3, counted(m3.gen, [20_000]));
      const readers3 = await readersOf(r3.jobId);
      check("a six-page part's count under the floor, its anchors on body lines: one Reader call, no re-read, no re-read warning",
        m3.calls.filter((x) => x === "reader").length === 1 && readers3.length === 1 && !warningsOf(readers3[0]).some((x) => x.includes("read no page")),
        [readers3.map((t) => `${t.key}:${t.status}`), warningsOf(readers3[0])]);

      // [P9h3 review COR-1] Units anchored on their page titles, the count under the floor: the PDF's part is re-read; the
      // same deck as a Word file went as text (its count is its text) and joins on its first reply. Four and six hours on.
      const titled = async (hours: number, files?: ReturnType<typeof mkFile>[]) => {
        const id = await mkUser();
        const clock = new ManualClock(T0 + hours * 60 * 60_000);
        const mm = model(clock, { "reader:#1": TITLED, "reader:#2": READ, "builder:#1": BUILD_UNITS, "builder:default": BUILD_NOTHING }, MS);
        const run = await upload(id, clock, counted(mm.gen, [19_311, 45_858]), files ? { files } : {});
        const rows = await readersOf(run.jobId);
        const format = (await prisma.conceptSource.findFirst({ where: { userId: id, uploadId: run.jobId } }))?.format;
        return { calls: mm.calls.filter((x) => x === "reader").length, rows: rows.map((t) => `${t.key}:${t.status}`), warn: warningsOf(rows[0]), format };
      };
      const word = await titled(4, [mkFile("vl3-streuung.docx", deckDocx(), DOCX_MIME)]), pdf = await titled(6);
      check("a Word deck's part, its units on their headings under the floor: one Reader call, no re-read; the PDF's: re-read, its warning naming the titles",
        word.format === "docx" && word.calls === 1 && word.rows.join() === "reader:0:done" && !word.warn.some((x) => x.includes("read no page"))
        && pdf.format === "pdf" && pdf.calls === 2 && pdf.rows.join() === "reader:0:done,reader:0:r1:done"
        && pdf.warn.includes("reader part reader:0 read no page (19311 input tokens < 21900 for 6 page(s), none of 3 anchor(s) on a body line) — read once more as reader:0:r1"),
        [word, pdf]);
    }
  } finally {
    await prisma.$disconnect();
    w.close();
  }
  finish("test-team-upload-reread-p9h3.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
