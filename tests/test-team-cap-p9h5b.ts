// @suite teamupload
// Konzept-Lernen team engine — P9h5 part B, X15 c: an upload's call cap from the larger of its text and content pages, on a database.
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call, no drain). Statistics only (root rule 12).
 * SYS-13 ≡ speed-SP11-3: prod's upload cap counted text pages (40 per started 30): in prod's shape run 10 (Statistik I, 28 text
 * pages) made 33 of its 40 calls, run 11 (Psychosomatik, 31 text of 49 content pages) 53 of its 80 — at 30 text pages that shape
 * gets 40 and stops mid-items. What is pinned, each with its still-refused counterpart:
 * §1 the arithmetic — `teamRunCap("upload", 51)` = 80 where 30 pages stay 40; `runCapPages` takes the larger of the text and the
 *    cap pages, either alone when the other is no finite number, neither → undefined (1 page, 40);
 * §2 the pages — a generated statistics deck of 30 text slides and 21 picture-only slides: `extractSourcePages` counts 30 text
 *    pages, `contentPagesOf` 51 (the picture bodies count, a textless page without a picture never), the intake sums the same; a
 *    deck of 31 text slides printing its agenda slide three times: 31 text pages, 29 content pages (exact repeats out);
 * §3 `createRun` — the cap from the larger of `textPages` and `capPages`, from either alone, neither → 40; the summary keeps
 *    `textPages` and never `capPages`; an explicit `callCap` wins; every other kind keeps its fixed cap;
 * §4 `runTeamUpload` (an archive stub, no drain, the stream closed at its first poll) passes the intake's content pages: the 30 + 21
 *    deck's run gets 80 (its text pages alone: 40), summary textPages 30, input contentPages 51; the agenda deck keeps 80 (its
 *    content pages alone: 40).
 * §5 [P9h5 review, FID-2; call 8 of the eleventh run] the real recount (`concept-team-queue.ts › refreshReadiness` over
 *    `concept-transcript-deps.ts › pagesBlocked`) on this database: a content-blocked part lets no builder go (its groups re-read its
 *    pages); a blocked group lets its pages' builders go at once while its single reads run; a timed-out group does not; c1 waits
 *    for the whole read group throughout.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { png } from "./team-upload-p9b-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

/* ── the decks: statistics slides, a picture-only slide paints one image and prints nothing ─────────────── */

type Slide = { title: string; lines: string[]; picture?: true };
const TERMS = ["Mittelwert", "Median", "Modus", "Varianz", "Standardabweichung", "Spannweite", "Quartil", "Interquartilsabstand", "Schiefe", "Kurtosis",
  "z-Wert", "Korrelation", "Kovarianz", "Regression", "Determinationskoeffizient", "Stichprobe", "Population", "Standardfehler", "Konfidenzintervall",
  "Nullhypothese", "Alternativhypothese", "Signifikanzniveau", "p-Wert", "Fehler erster Art", "Fehler zweiter Art", "Teststärke", "Effektgröße", "t-Test",
  "Chi-Quadrat-Test", "Varianzanalyse"];
const textSlide = (t: string, i: number): Slide => ({
  title: t, lines: [`Der Begriff ${t} gehört zur Statistik (Abschnitt ${i + 1}).`, `Beispiel ${i + 1}: ${t} in einer Stichprobe von ${20 + i} Personen.`],
});
const PICTURE: Slide = { title: "", lines: [], picture: true };
const AGENDA: Slide = { title: "Gliederung", lines: ["1. Lagemaße und ihre Berechnung", "2. Streuungsmaße und ihre Deutung", "3. Zusammenhangsmaße zweier Merkmale"] };

async function deckPdf(slides: Slide[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), picture = await doc.embedPng(png(16, 10));
  for (const s of slides) {
    const p = doc.addPage([960, 540]);
    if (s.title) p.drawText(s.title, { x: 60, y: 470, size: 30, font });
    s.lines.forEach((l, i) => p.drawText(l, { x: 60, y: 400 - 40 * i, size: 18, font }));
    if (s.picture) p.drawImage(picture, { x: 200, y: 60, width: 560, height: 360 });
  }
  return doc.save();
}
/** 30 text slides with a picture-only slide after each of 21 of them (Psychosomatik's mix of text and picture slides). */
function thirtyPlusTwentyOne(): Slide[] {
  const out: Slide[] = [];
  TERMS.forEach((t, i) => { out.push(textSlide(t, i)); if (i < 21) out.push(PICTURE); });
  return out;
}
/** 31 text slides: the agenda at the start, in the middle and at the end (two exact repeats), 28 term slides between. */
const agendaThrice = (): Slide[] => [AGENDA, ...TERMS.slice(0, 14).map(textSlide), AGENDA, ...TERMS.slice(14, 28).map((t, i) => textSlide(t, i + 14)), AGENDA];

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-cap-test-"));
  const dbUrl = `file:${path.join(dir, "cap.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "VAPID_PRIVATE_KEY"]) delete process.env[k];
    const { prisma } = await import("../src/lib/db");
    const { TEAM_RUN_CAPS, teamRunCap } = await import("../src/lib/concepts/concept-team-contract");
    const { createRun, runCapPages } = await import("../src/lib/concepts/concept-team-runs");
    const { contentPagesOf, extractSourcePages } = await import("../src/lib/concepts/concept-pages");
    const { teamUploadIntake } = await import("../src/lib/quiz/concept-team-intake");
    const { TEAM_UPLOAD_JOB_TYPE, runTeamUpload } = await import("../src/lib/quiz/concept-team-upload");
    type RunKind = import("../src/lib/concepts/concept-team-contract").RunKind;
    const NOW = new Date("2026-11-10T20:00:00Z");
    const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

    console.log("§1 the arithmetic");
    check("teamRunCap(upload, 51) = 80; 30 pages stay 40, 61 give 120 (40 per started 30, ≤ 120)",
      teamRunCap("upload", 51) === 80 && teamRunCap("upload", 30) === 40 && teamRunCap("upload", 61) === 120 && teamRunCap("upload", 400) === 120);
    check("runCapPages: the larger of text and cap pages, either alone, neither → undefined",
      runCapPages(30, 51) === 51 && runCapPages(31, 29) === 31 && runCapPages(undefined, 51) === 51 && runCapPages(45, undefined) === 45 && runCapPages() === undefined);
    check("…a page count that is no finite number is missing; 0 stays a count (teamRunCap: 1 page)",
      runCapPages(Number.NaN, 61) === 61 && runCapPages(31, Number.POSITIVE_INFINITY) === 31 && runCapPages(Number.NaN, Number.NaN) === undefined
      && runCapPages(0, undefined) === 0 && teamRunCap("upload", runCapPages(0, undefined)) === 40 && teamRunCap("upload", runCapPages()) === 40);

    console.log("§2 the pages: picture-only slides are content pages, exact repeats are not");
    const deckA = await deckPdf(thirtyPlusTwentyOne());
    const xA = await extractSourcePages({ name: "vl4-kennwerte.pdf", mimeType: "application/pdf", bytes: deckA });
    check("the 30 + 21 deck: 51 pages, 30 text pages, 21 picture bodies (textless), contentPagesOf = 51",
      xA.pageCount === 51 && xA.stats.textPages === 30 && xA.pages.filter((p) => p.pictureBody).length === 21 && xA.stats.textlessPages === 21 && contentPagesOf(xA.pages) === 51,
      { pages: xA.pageCount, stats: xA.stats, content: contentPagesOf(xA.pages) });
    check("…a textless page without a picture never counts (the same pages, the picture flag off): 30",
      contentPagesOf(xA.pages.map((p) => ({ ...p, pictureBody: false }))) === 30);
    const mkFile = (name: string, bytes: Uint8Array) => ({ name, path: "", mimeType: "application/pdf", base64: Buffer.from(bytes).toString("base64") });
    const intakeA = await teamUploadIntake([mkFile("vl4-kennwerte.pdf", deckA)], "", "german");
    check("…the intake sums the same: textPages 30, contentPages 51", intakeA.stats.textPages === 30 && intakeA.stats.contentPages === 51, intakeA.stats);
    const deckB = await deckPdf(agendaThrice());
    const intakeB = await teamUploadIntake([mkFile("vl5-ueberblick.pdf", deckB)], "", "german");
    check("the agenda deck: 31 text pages, 29 content pages (its two exact repeats out)",
      intakeB.stats.pages === 31 && intakeB.stats.textPages === 31 && intakeB.stats.contentPages === 29, intakeB.stats);

    console.log("§3 createRun");
    const userId = (await prisma.user.create({ data: { email: "cap@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: "team" } });
    let seq = 0;
    const upload = async (pages: { textPages?: number; capPages?: number; callCap?: number }) => {
      const { run } = await createRun({ userId, kind: "upload", jobId: `cap-${++seq}`, subjectMain: "Statistik I", ...pages }, [], NOW);
      const row = await prisma.conceptRun.findUniqueOrThrow({ where: { id: run.id } });
      return { cap: run.callCap, stored: row.callCap, summary: JSON.parse(row.summary) as Record<string, unknown> };
    };
    const both = await upload({ textPages: 30, capPages: 51 });
    check("30 text and 51 content pages: cap 80; the summary keeps textPages 30 and no capPages",
      both.cap === 80 && both.stored === 80 && eq(both.summary, { textPages: 30 }), both);
    const textOnly = await upload({ textPages: 30 });
    check("…the text pages alone stay 40 (the cap before P9h5)", textOnly.cap === 40 && eq(textOnly.summary, { textPages: 30 }), textOnly);
    const repeats = await upload({ textPages: 31, capPages: 29 });
    check("31 text and 29 content pages (repeats): the text-page cap holds, 80", repeats.cap === 80 && eq(repeats.summary, { textPages: 31 }), repeats);
    const contentOnly = await upload({ capPages: 29 });
    check("…the content pages alone would give 40; with no text pages the summary stays empty", contentOnly.cap === 40 && eq(contentOnly.summary, {}), contentOnly);
    const capAlone = await upload({ capPages: 61 });
    const broken = await upload({ textPages: Number.NaN, capPages: 51 });
    check("cap pages alone size it (61 → 120); a broken text count is missing (NaN, 51 → 80) and leaves the summary empty",
      capAlone.cap === 120 && eq(capAlone.summary, {}) && broken.cap === 80 && eq(broken.summary, {}), { capAlone, broken });
    const none = await upload({});
    const fixed = await upload({ textPages: 30, capPages: 61, callCap: 200 });
    check("no page count: 40; an explicit callCap wins (200 beside 61 content pages)", none.cap === 40 && fixed.cap === 200 && eq(fixed.summary, { textPages: 30 }), { none, fixed });
    const others = (Object.keys(TEAM_RUN_CAPS) as RunKind[]).filter((k) => k !== "upload");
    const fixedCaps: Record<string, number> = {};
    for (const kind of others) fixedCaps[kind] = (await createRun({ userId, kind, periodKey: `cap:${kind}`, capPages: 90 }, [], NOW)).run.callCap;
    check("every other kind keeps its fixed cap whatever its cap pages (90)", others.every((k) => fixedCaps[k] === TEAM_RUN_CAPS[k]), fixedCaps);

    console.log("§4 runTeamUpload passes the intake's content pages");
    const clock = { now: () => NOW.getTime(), sleep: async () => {} };
    const viaUpload = async (intake: typeof intakeA, subjectSub: string) => {
      const jobId = (await prisma.backgroundJob.create({ data: { type: TEAM_UPLOAD_JOB_TYPE, status: "pending", userId, subjectMain: "Statistik I", subjectSub } })).id;
      let enqueued = false;
      const result = await runTeamUpload({
        userId, jobId, subjectMain: "Statistik I", subjectSub, language: "german", intake, clock, streamMs: 0,
        archive: async (a) => ({ content: "", urls: a.files.map((_, i) => `file://${dir}/archive-${jobId}-${i}.pdf`) }), deleteArchived: async () => {},
      }, () => { enqueued = true; });
      const row = await prisma.conceptRun.findUniqueOrThrow({ where: { id: jobId } });
      return {
        enqueued, continued: result.continued, cap: row.callCap, summary: JSON.parse(row.summary) as Record<string, unknown>,
        contentPages: (JSON.parse(row.input) as { contentPages?: number }).contentPages,
      };
    };
    const runA = await viaUpload(intakeA, "VL 4 Kennwerte");
    // + 1: the upload's goal reader (2026-10-15, `concept-team-runs.ts › CreateRunInput` extraCalls) on top of the page-sized cap.
    check("the 30 + 21 deck's upload run: cap 80 + 1 for its goal reader, summary textPages 30, input contentPages 51",
      runA.enqueued && runA.continued && runA.cap === 81 && eq(runA.summary, { textPages: 30 }) && runA.contentPages === 51, runA);
    check("…its text pages alone, as before P9h5: 40", teamRunCap("upload", intakeA.stats.textPages) === 40);
    const runB = await viaUpload(intakeB, "VL 5 Überblick");
    check("the agenda deck's upload run keeps 80 + 1 (31 text, 29 content pages); its content pages alone: 40",
      runB.cap === 81 && eq(runB.summary, { textPages: 31 }) && runB.contentPages === 29 && teamRunCap("upload", intakeB.stats.contentPages) === 40, runB);
    // §5 call 8 on a database
    console.log("§5 [P9h5 review, FID-2; call 8] a blocked re-read lets its pages' builders go at its block; a blocked part and a timed-out group do not");
    {
      const q = await import("../src/lib/concepts/concept-team-queue");
      const tr = await import("../src/lib/concepts/concept-transcribe");
      const deps = await import("../src/lib/concepts/concept-transcript-deps");
      const { GROUP, uploadStart } = await import("../src/lib/concepts/concept-team-dag");
      const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
      const u = (await prisma.user.create({ data: { email: "call8@example.test" } })).id, UP = "up-p9h5b-call8", S = "src-stat1", T0 = NOW.getTime(), D = "local:test:p9h5b:d1", at = (m: number) => new Date(T0 + m * 60_000), PICTURE = [10, 12, 23, 25, 27, 28];
      await prisma.backgroundJob.create({ data: { id: UP, userId: u, type: "concept_team_upload", status: "processing", subjectMain: "Statistik I" } });
      const start = [...uploadStart({ uploadId: UP, sources: [{ sourceId: S, pageCount: 29 }] }), ...tr.planTranscribeTasks(UP, [{ sourceId: S, pages: PICTURE }])];
      const run = (await createRun({ userId: u, kind: "upload", jobId: UP, textPages: 29 }, start, at(0))).run;
      const row = (key: string) => prisma.conceptTask.findUniqueOrThrow({ where: { runId_key: { runId: run.id, key } } });
      const rec = async (key: string) => { const t = await row(key); return { key, tier: null, groupKey: t.groupKey, priorityClass: t.priorityClass, priority: t.priority, input: JSON.parse(t.input) }; };
      const end = async (key: string, now: Date, how: "done" | "failed", error?: string, followUps: { key: string }[] = []) => {
        const t = await row(key);
        if (t.status !== "running") await q.claimTask(t.id, { drainerId: D, laneId: "abo:L1", model: "gemini-cli-flash-latest", now, deadlineMs: 240_000 });
        if (how === "done") await q.saveParsed(t.id, D, { ok: true });
        await q.finishTask(t.id, { status: how, drainerId: D, now, error });
        if (followUps.length) await q.enqueueTasks({ id: run.id, userId: u }, followUps as never, now);
        await q.refreshReadiness(run.id, now);
      };
      const builder = (key: string, page: number) => ({ key, role: "builder" as const, groupKey: GROUP.build, priorityClass: 1, priority: 90,
        input: { family: "precision" as const, unitIds: [key], pages: [{ sourceId: S, page }], mode: "units" as const, chunkOrder: 0 } });
      const part = tr.transcribeKey(S, 0);
      await q.claimTask((await row(part)).id, { drainerId: D, laneId: "abo:L1", model: "gemini-cli-flash-latest", now: at(0), deadlineMs: 240_000 });
      await end("reader:0", at(2), "done");
      await q.enqueueTasks(run, deps.waitForOwnTranscripts([builder("b:10", 10), builder("b:25", 25)], PICTURE.map((page) => ({ sourceId: S, page }))), at(2));
      const pend = async () => ({ b10: (await row("b:10")).depsPending, b25: (await row("b:25")).depsPending, c1: (await row("c1")).depsPending });
      const groups = tr.planRetranscribeTasks(await rec(part), PICTURE);
      await end(part, at(4), "failed", TEAM_TASK_ERRORS.contentBlock, groups);
      const p1 = await pend();
      const singles = tr.planSinglePageTasks(await rec(groups[0].key), [10, 12, 23], tr.SINGLE_PAGE_REREADS_MAX);
      await end(groups[0].key, at(7), "failed", TEAM_TASK_ERRORS.contentBlock, singles);
      const p2 = await pend();
      await end(groups[1].key, at(8), "failed", TEAM_TASK_ERRORS.readTimeout, tr.planSinglePageTasks(await rec(groups[1].key), [25, 27, 28], 3));
      const p3 = await pend();
      check("the part blocked → its groups: no builder goes (the groups re-read its pages); the first group blocked → its singles run, its builder goes",
        eq(groups.map((g) => g.input.pages), [[10, 12, 23], [25, 27, 28]]) && eq(p1, { b10: 1, b25: 1, c1: 2 }) && singles.length === 3 && eq(p2, { b10: 0, b25: 1, c1: 2 }), [p1, p2]);
      check("…a timed-out group keeps its builder waiting for its singles; c1 still waits for the whole read group", eq(p3, { b10: 0, b25: 1, c1: 2 }), p3);
    }
  } finally {
    await (await import("../src/lib/db")).prisma.$disconnect().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n${failures} FAIL` : "\nteamupload (test-team-cap-p9h5b.ts): all checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
