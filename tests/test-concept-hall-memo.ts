// @suite concepthallmemo
/** Hörsaal-Modus step 2, Zum Merken (docs/concepts-hall.md › "Step 2: Zum Merken"): the pure half, the role IO's parser, the
 *  run's shape, and — on a throwaway SQLite and blob folder — whole decks through the real drain with a stand-in model (one
 *  call per page with that page as a one-page PDF, skip slides, a runaway reply, a failed slide resumed, a rewrite whose old
 *  run writes nothing, another account refused). No dotenv, Turso or model call; statistics only. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  NO_MEMOS, checkMemo, hallMemosHref, memoActionOf, memoOf, memoSegments, memosPending, nextMemoPage, type HallMemoView,
} from "../src/lib/concepts/lecture-hall-memo";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { groupClosureViolations, hallMemoKey, hallStart } from "../src/lib/concepts/concept-team-dag";
import { templateShape } from "../src/lib/concepts/concept-team-shapes";
import type { TeamCall, TeamGenerate, TeamReply } from "../src/lib/concepts/concept-team-types";
import { ManualClock } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const H = CONCEPT_POLICY.hall;
/** Off in the app since 2026-12-30 (docs/concepts-hall.md › "Switched off"); this suite keeps the memos working for the day it is on again. */
const hall = H as { on: boolean };

// §1 The pure half

function pure() {
  console.log("the reply check, the segments, the request, the run's shape");
  const slides = [1, 2, 3, 4].map((page) => ({ page, status: (["done", "skip", "pending", "done"] as const)[page - 1], text: "", plain: "" }));
  check("a skip slide names the next written memo", nextMemoPage({ slides }, 2) === 4 && nextMemoPage({ slides }, 0) === 1 && nextMemoPage({ slides }, 4) === null);
  check("„—“, „-“ and an empty TEXT mark a slide with nothing to remember; PLAIN goes with it",
    ["—", " – ", "-", "", "„—“"].every((t) => js(checkMemo({ text: t, plain: "Etwas." })) === js({ text: "", plain: "", skip: true, cut: [] })));
  const kept = checkMemo({ text: "Der **Median** hält stand,\nwenn Ausreißer toben.\n\n\n\nDer Mittelwert nicht.", plain: "-" });
  check("a memo is kept as written (blank-line runs folded), a PLAIN of „-“ is none",
    kept.text === "Der **Median** hält stand,\nwenn Ausreißer toben.\n\nDer Mittelwert nicht." && kept.plain === "" && !kept.skip && kept.cut.length === 0, kept);
  const long = checkMemo({ text: `**Standardfehler** ${"wird kleiner, wenn die Stichprobe wächst ".repeat(60)}`, plain: `Der **Standardfehler** ${"sinkt ".repeat(120)}` });
  check("a runaway TEXT and PLAIN are cut at their caps with „…“, the cuts named, PLAIN bold-free",
    long.text.length <= H.memoMaxChars + 2 && long.text.endsWith(" …") && long.text.startsWith("**Standardfehler**") &&
    long.plain.length <= H.plainMaxChars + 2 && !long.plain.includes("**") && js(long.cut) === js(["text", "plain"]), long);
  check("a cut never leaves a lone bold marker", (checkMemo({ text: `**${"Varianz ".repeat(400)}**`, plain: "-" }).text.match(/\*\*/g)?.length ?? 0) % 2 === 0);
  check("bold segments: **term** bold, the rest plain; unpaired markers read as plain text",
    js(memoSegments("Der **Median** hält.")) === js([{ text: "Der ", bold: false }, { text: "Median", bold: true }, { text: " hält.", bold: false }]) &&
    js(memoSegments("Ein **halber Satz")) === js([{ text: "Ein halber Satz", bold: false }]));
  check("the POST body's action: start, retry, rewrite, nothing else",
    memoActionOf({ action: "start" }) === "start" && memoActionOf({ action: "rewrite" }) === "rewrite" && memoActionOf({ action: "delete" }) === null && memoActionOf(null) === null);
  const view: HallMemoView = { state: "preparing", progress: { done: 1, total: 2 }, waiting: false, slides: [{ page: 1, status: "done", text: "x", plain: "" }, { page: 2, status: "pending", text: "", plain: "" }] };
  check("the view: pending while preparing, a slide by page, none past the run's pages; the href",
    memosPending(view) && !memosPending(NO_MEMOS) && memoOf(view, 2)?.status === "pending" && memoOf(view, 3) === null &&
    hallMemosHref("abc") === "/api/concepts/hall/decks/abc/memos");

  const tasks = hallStart({ deckId: "d1", pages: 4 });
  check("hallStart: one hall_memo per page, no dependencies, class uploadFirst, page 1 claimed first",
    js(tasks.map((t) => [t.key, t.role, t.deps ?? [], (t.input as { page: number }).page])) === js([1, 2, 3, 4].map((p) => [hallMemoKey(p), "hall_memo", [], p])) &&
    tasks.every((t) => t.priorityClass === 1) && tasks.every((t, i) => i === 0 || (t.priority ?? 0) < (tasks[i - 1].priority ?? 0)), tasks);
  check("the hall template keeps group closure", groupClosureViolations(templateShape("hall")).length === 0 && hallStart({ deckId: "d", pages: 0 }).length === 0);
}

// §2 The parser

/** The role IO reads the database through `src/lib/db.ts`, which builds its client on import: imported only once the
 *  throwaway database is in place (`main`). */
async function parser() {
  const { parseHallMemoReply } = await import("../src/lib/quiz/team-hall-memo-io");
  console.log("the parser");
  const good = parseHallMemoReply("Hier:\n===MEMO_START===\nTEXT: Die **Varianz** hallt.\nZweite Zeile.\nPLAIN: Die Varianz misst die Streuung.\n===MEMO_END===");
  check("one MEMO block: TEXT runs to PLAIN (several lines), PLAIN; text around it ignored",
    good.ok && !good.truncated && good.value.text === "Die **Varianz** hallt.\nZweite Zeile." && good.value.plain === "Die Varianz misst die Streuung." && good.warnings.length === 0, good);
  const skip = parseHallMemoReply("===MEMO_START===\nTEXT: —\nPLAIN: -\n===MEMO_END===");
  check("„—“ is an answer (usable)", skip.ok && skip.value.text === "—");
  const two = parseHallMemoReply("===MEMO_START===\nTEXT: Eins.\nPLAIN: a\n===MEMO_END===\n===MEMO_START===\nTEXT: Zwei.\nPLAIN: b\n===MEMO_END===");
  check("a second block is ignored, warned", two.ok && two.value.text === "Eins." && two.warnings.some((w) => w.includes("2 MEMO blocks")), two);
  check("a reply without a block is a total miss; a block without TEXT too",
    !parseHallMemoReply("Die Varianz ist wichtig.").ok && !parseHallMemoReply("===MEMO_START===\nPLAIN: x\n===MEMO_END===").ok);
  const cut = parseHallMemoReply("===MEMO_START===\nTEXT: Abgeschnitt");
  check("an unclosed block is truncated and unusable", !cut.ok && cut.truncated);
}

// §3 Through the real drain

/** A statistics deck: `topics` one per page (null = a blank page). */
async function deckPdf(topics: readonly (string | null)[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  topics.forEach((t, i) => {
    const page = doc.addPage([720, 405]);
    if (!t) return;
    page.drawText(t, { x: 40, y: 340, size: 22, font });
    page.drawText(`Folie ${i + 1}: ${t} zeigt, wie Stichproben aus einer Population streuen.`, { x: 40, y: 280, size: 11, font });
  });
  return Buffer.from(await doc.save());
}
const TOPICS = ["Statistik I: Konfidenzintervalle", "Gliederung der Sitzung", "Punktschätzer", null, "Standardfehler", "Literatur"];

/** One call as the stand-in saw it: the slide its SLIDE field names, the pages of its attached PDF, its system. */
interface SeenCall { slide: string; pdfPages: number; system: string; text: string }

/** The stand-in model: title, outline, the blank page and literature answer „—“; page 3 runs away; page 5 is a normal memo;
 *  `failPages` fail for good. */
function standIn(o: { failPages?: number[] } = {}) {
  const seen: SeenCall[] = [];
  const gen: TeamGenerate = async (call: TeamCall): Promise<TeamReply> => {
    if (call.stepLabel !== "concept_team_hall_memo") throw new Error(`unexpected role ${call.stepLabel}`);
    const parts = call.request.contents[0].parts;
    const text = parts.map((p) => ("text" in p ? p.text : "")).join("\n");
    const pdf = parts.find((p) => "inlineData" in p) as { inlineData: { data: string } } | undefined;
    const pdfPages = pdf ? (await PDFDocument.load(Buffer.from(pdf.inlineData.data, "base64"))).getPageCount() : 0;
    const slide = /^SLIDE: (.+)$/m.exec(text)?.[1] ?? "?";
    seen.push({ slide, pdfPages, system: call.request.config.systemInstruction, text });
    const page = Number(slide.split("/")[0]);
    if (o.failPages?.includes(page)) { const e = new Error("scripted permanent failure"); e.name = "TeamRoleNotBuiltError"; throw e; }
    const memo = (t: string, plain: string) => ({ served: null, text: `===MEMO_START===\nTEXT: ${t}\nPLAIN: ${plain}\n===MEMO_END===` });
    if ([1, 2, 4, 6].includes(page)) return memo("—", "-");
    if (page === 3) return memo(`Der **Punktschätzer** ${"rät einen einzigen Wert für die Population ".repeat(50)}`, "Ein Punktschätzer schätzt einen Parameter durch einen Wert.");
    return memo("Der **Standardfehler** ist das Zittern des Mittelwerts:\nje größer die **Stichprobe**, desto ruhiger die Hand.", "Der Standardfehler sinkt mit wachsendem Stichprobenumfang.");
  };
  return { gen, seen };
}

/** Database calls in flight (counted by the throwaway client), so `drive` moves the clock only once they settled. */
let inFlight = 0;

/** A throwaway SQLite and blob folder as the app's database (`globalThis.prisma`, read by `src/lib/db.ts` on import). */
async function throwawayDatabase(dir: string): Promise<() => Promise<void>> {
  const dbUrl = `file:${path.join(dir, "memo.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  process.env.ALLOW_LOCAL_FILE_URLS = "1";
  process.env.LOCAL_BLOB_DIR = path.join(dir, "blobs");
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN"]) delete process.env[k];
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  const raw = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
  (globalThis as { prisma?: unknown }).prisma = raw.$extends({
    query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
  });
  return () => raw.$disconnect();
}

async function throughTheDrain() {
  console.log("through the real drain (throwaway SQLite and blob folder, a stand-in model)");
  const { prisma } = await import("../src/lib/db");
  const decks = await import("../src/lib/concepts/lecture-hall-decks");
  const store = await import("../src/lib/concepts/lecture-hall-memo-store");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");

  /** Until no database call has been in flight for a few turns; then the clock moves timer by timer until `p` settles. */
  const drive = async <T,>(p: Promise<T>, clock: ManualClock): Promise<T> => {
    const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
    p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
    const limit = clock.now() + 6 * 3_600_000;
    for (;;) {
      for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) { await new Promise((r) => setImmediate(r)); quiet = inFlight ? 0 : quiet + 1; }
      if (s.done) break;
      if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
    }
    if (s.failed) throw s.e;
    return s.v as T;
  };
  const clock = new ManualClock(Date.UTC(2026, 9, 19, 18, 0));
  const drainOpts = {
    registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
    modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
  };
  const drain = (userId: string, gen: TeamGenerate) => drive(runDrainSlice(userId, clock, gen, drainOpts), clock);
  const at = () => new Date(clock.now());
  const mkUser = async (email: string) => {
    const id = (await prisma.user.create({ data: { email } })).id;
    await prisma.appConfig.create({ data: { userId: id, currentSemester: 1, modulePresets: "[]", language: "german", conceptEngine: "team" } });
    return id;
  };
  const A = await mkUser("hall-memo-a@example.test");
  const B = await mkUser("hall-memo-b@example.test");

  // the deck: 6 slides, one blank (4); no memos yet
  const up = await decks.createUploadDeck(A, "Statistik VL5.pdf", await deckPdf(TOPICS));
  if (!up.ok) throw new Error(`deck: ${up.error}`);
  const none = await store.readMemos(A, up.id, "team");
  check("a new deck has no memos yet", js(none) === js(NO_MEMOS), none);
  check("an account on the ladder engine reads state engine", (await store.readMemos(A, up.id, "ladder"))?.state === "engine");
  check("another account cannot read or start the memos", (await store.readMemos(B, up.id, "team")) === null &&
    js(await store.startMemos(B, up.id, "start")) === js({ ok: false, status: 404, error: "Not found" }));

  const started = await store.startMemos(A, up.id, "start", at());
  const deck1 = await prisma.conceptHallDeck.findUnique({ where: { id: up.id } });
  const run1 = deck1?.storyRunId ? await prisma.conceptRun.findUnique({ where: { id: deck1.storyRunId } }) : null;
  const tasks1 = run1 ? await prisma.conceptTask.findMany({ where: { runId: run1.id } }) : [];
  check("start: one slide row and one hall_memo task per page, the run of kind hall, generation 1, cap 2 × 6",
    started.ok && started.started && (await prisma.conceptHallSlide.count({ where: { deckId: up.id } })) === 6 &&
    run1?.kind === "hall" && run1.periodKey === `hall:${up.id}:1` && run1.callCap === 12 && deck1?.storyGen === 1 &&
    js(tasks1.map((t) => t.key).sort()) === js([1, 2, 3, 4, 5, 6].map(hallMemoKey).sort()) && tasks1.every((t) => t.role === "hall_memo" && t.priorityClass === 1),
    { started, run1, tasks: tasks1.map((t) => t.key) });
  const twice = await store.startMemos(A, up.id, "start");
  check("a second start (another tab) starts nothing", twice.ok && !twice.started && (await prisma.conceptRun.count({ where: { userId: A } })) === 1);
  const preparing = await store.readMemos(A, up.id, "team");
  check("while the run is open the memos are preparing, 0 of 6, every slide pending",
    preparing?.state === "preparing" && js(preparing.progress) === js({ done: 0, total: 6 }) && preparing.slides.every((s) => s.status === "pending"), preparing);

  const model = standIn();
  await drain(A, model.gen);
  const view = await store.readMemos(A, up.id, "team");
  check("the drain made one call per page, page 1 first, each with SLIDE „n / 6“ and that one page as a PDF",
    js(model.seen.map((c) => c.slide)) === js(["1 / 6", "2 / 6", "3 / 6", "4 / 6", "5 / 6", "6 / 6"]) && model.seen.every((c) => c.pdfPages === 1) &&
    model.seen.every((c) => /^DECK: Statistik VL5/m.test(c.text) && /^MODULE: -$/m.test(c.text)), model.seen.map((c) => [c.slide, c.pdfPages]));
  check("…every call with the owner's prompt, its word cap filled, and the language rule (German)",
    model.seen.every((c) => c.system.includes("einprägsam und neuartig") && c.system.includes(`Höchstens ${H.memoWords} Wörter`) &&
      c.system.includes("===MEMO_START===") && c.system.includes("SPRACHE:") && !c.system.includes("{")), model.seen[0]?.system.slice(0, 120));
  check("ready: every page answered, the run done", view?.state === "ready" && js(view.progress) === js({ done: 6, total: 6 }) &&
    (await prisma.conceptRun.findUnique({ where: { id: run1!.id } }))?.status === "done", view?.progress);
  const s5 = view ? memoOf(view, 5) : null;
  check("a memo with its bold terms and line break, and the Klartext line",
    s5?.status === "done" && s5.text.includes("**Standardfehler**") && s5.text.includes("\n") && s5.plain === "Der Standardfehler sinkt mit wachsendem Stichprobenumfang.", s5);
  check("title, outline, the blank page and literature are skip slides",
    [1, 2, 4, 6].every((p) => view && memoOf(view, p)?.status === "skip" && memoOf(view, p)?.text === ""));
  const s3 = view ? memoOf(view, 3) : null;
  const t3 = await prisma.conceptTask.findFirst({ where: { runId: run1!.id, key: hallMemoKey(3) } });
  check("a runaway memo is cut at its cap with „…“, the task warned", s3?.status === "done" && s3.text.length <= H.memoMaxChars + 2 && s3.text.endsWith(" …") &&
    !!t3?.warnings && t3.warnings.includes("text cut"), { len: s3?.text.length, warnings: t3?.warnings });

  // rewrite: the next generation; the old run's late reply writes nothing, its rows never show
  const rewrite = await store.startMemos(A, up.id, "rewrite", at());
  const deck2 = await prisma.conceptHallDeck.findUnique({ where: { id: up.id } });
  const late = await store.recordHallMemo(A, up.id, run1!.id, 5, { text: "Alt.", plain: "Alt.", skip: false, cut: [] });
  const fresh = await store.readMemos(A, up.id, "team");
  check("rewrite: generation 2, a new run, every slide pending again (the old memos hidden)",
    rewrite.ok && rewrite.started && deck2?.storyGen === 2 && deck2.storyRunId !== run1!.id &&
    fresh?.state === "preparing" && fresh.slides.length === 6 && fresh.slides.every((s) => s.status === "pending" && !s.text), { rewrite, deck2, fresh });
  check("the old run's late reply is refused", late === false && (await prisma.conceptHallSlide.findFirst({ where: { deckId: up.id, page: 5 } }))?.story !== "Alt.");
  await drain(A, standIn().gen);
  check("the rewritten memos are ready again", (await store.readMemos(A, up.id, "team"))?.state === "ready");

  // a slide that fails for good: partial, then „Nochmal versuchen“ resumes it
  const up2 = await decks.createUploadDeck(A, "Statistik VL6.pdf", await deckPdf(TOPICS.map((t) => (t ? `${t} II` : t))));
  if (!up2.ok) throw new Error(`deck 2: ${up2.error}`);
  await store.startMemos(A, up2.id, "start", at());
  await drain(A, standIn({ failPages: [5] }).gen);
  const partial = await store.readMemos(A, up2.id, "team");
  const run2 = await prisma.conceptRun.findFirst({ where: { userId: A, periodKey: `hall:${up2.id}:1` } });
  check("a slide whose call failed for good: partial, that slide failed, the others answered, the run degraded",
    partial?.state === "partial" && js(partial.progress) === js({ done: 5, total: 6 }) && memoOf(partial, 5)?.status === "failed" && run2?.status === "degraded",
    { partial, status: run2?.status });
  const retry = await store.startMemos(A, up2.id, "retry", at());
  await drain(A, standIn().gen);
  check("„Nochmal versuchen“ resumes the run and writes the missing slide",
    retry.ok && retry.started && (await store.readMemos(A, up2.id, "team"))?.state === "ready");
  check("retry on finished memos starts nothing", js(await store.startMemos(A, up2.id, "retry")) === js({ ok: true, started: false }));

  // a deck the removed story ran on: its run is gone, its rows still hold a story — never shown, a start begins afresh
  const up3 = await decks.createUploadDeck(A, "Statistik VL7.pdf", await deckPdf(["Varianz", "Kovarianz"]));
  if (!up3.ok) throw new Error(`deck 3: ${up3.error}`);
  await prisma.conceptHallDeck.update({ where: { id: up3.id }, data: { storyRunId: "gone-story-run", storyGen: 0 } });
  await prisma.conceptHallSlide.create({ data: { deckId: up3.id, page: 1, story: "Kommissarin Lenz ermittelt.", runId: "gone-story-run" } });
  const legacy = await store.readMemos(A, up3.id, "team");
  const restart = await store.startMemos(A, up3.id, "start", at());
  const legacyView = await store.readMemos(A, up3.id, "team");
  check("a story-era deck reads as none, starts afresh and never shows the old story",
    js(legacy) === js(NO_MEMOS) && restart.ok && restart.started && legacyView?.state === "preparing" &&
    legacyView.slides.length === 2 && legacyView.slides.every((s) => s.status === "pending"), { legacy, restart, legacyView });

  // a deck that still names a story run (before the removal's migration ran): never read or resumed as memos
  const up4 = await decks.createUploadDeck(A, "Statistik VL8.pdf", await deckPdf(["Median", "Quartile"]));
  if (!up4.ok) throw new Error(`deck 4: ${up4.error}`);
  const story = await prisma.conceptRun.create({ data: { userId: A, kind: "hall", periodKey: `hall:${up4.id}:0`, status: "degraded", priorityClass: 1, callCap: 4, input: "{}" } });
  await prisma.conceptTask.create({ data: { runId: story.id, userId: A, key: "hall:script", role: "hall_script", priorityClass: 1, status: "failed", input: "{}" } });
  await prisma.conceptHallDeck.update({ where: { id: up4.id }, data: { storyRunId: story.id, storyGen: 0 } });
  const asStory = await store.readMemos(A, up4.id, "team");
  const noRevive = await store.startMemos(A, up4.id, "retry", at());
  const fromStory = await store.startMemos(A, up4.id, "start", at());
  const deck4 = await prisma.conceptHallDeck.findUnique({ where: { id: up4.id } });
  check("a deck naming a story run reads as none; retry leaves the story run alone, start makes a memo run",
    js(asStory) === js(NO_MEMOS) && js(noRevive) === js({ ok: true, started: false }) && fromStory.ok && fromStory.started &&
    deck4?.storyGen === 1 && deck4.storyRunId !== story.id && (await prisma.conceptTask.count({ where: { runId: story.id, status: "failed" } })) === 1,
    { asStory, noRevive, fromStory, deck4 });

  // [owner, 2026-12-30] the Hörsaal switched off with memos still queued: no call, no file read, each slide ends and the run closes
  const up5 = await decks.createUploadDeck(A, "Statistik VL9.pdf", await deckPdf(["Modus", "Spannweite"]));
  if (!up5.ok) throw new Error(`deck 5: ${up5.error}`);
  await store.startMemos(A, up5.id, "start", at());
  const model5 = standIn();
  hall.on = false;
  await drain(A, model5.gen).finally(() => { hall.on = true; });
  const run5 = await prisma.conceptRun.findFirst({ where: { userId: A, periodKey: `hall:${up5.id}:1` } });
  check("switched off: a queued memo makes no call, its call goes back, its task ends and its run closes",
    model5.seen.length === 0 && run5?.callCount === 0 && !!run5.completedAt && (await prisma.conceptTask.count({ where: { runId: run5.id, status: "failed" } })) === 2, { calls: model5.seen.length, run5 });
  await store.startMemos(A, up5.id, "retry", at());
  await drain(A, standIn().gen);
  check("…switched on again, „Nochmal versuchen“ writes them", (await store.readMemos(A, up5.id, "team"))?.state === "ready");

  await prisma.conceptHallDeck.delete({ where: { id: up.id } });
  check("deleting a deck takes its slide rows along", (await prisma.conceptHallSlide.count({ where: { deckId: up.id } })) === 0);
}

async function main() {
  check("the Hörsaal is switched off [owner, 2026-12-30]", !hall.on);
  hall.on = true;
  pure();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-hall-memo-test-"));
  const disconnect = await throwawayDatabase(dir);
  try {
    await parser();
    await throughTheDrain();
  } finally {
    await disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconcepthallmemo (reply check, segments, parser, one call per slide through the drain, retry, rewrite): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
