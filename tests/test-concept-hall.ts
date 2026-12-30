// @suite concepthall
/** Hörsaal-Modus (docs/concepts-hall.md): the pure half (`src/lib/concepts/lecture-hall.ts` — keys, pages, marks, the
 *  outbox, the request check, the links) and the server half (`src/lib/concepts/lecture-hall-decks.ts` — decks from an
 *  upload or the Uni-Portal, archived through `src/lib/platform/blob-storage.ts`'s local dev path, the portal list, the
 *  marks, today's Stundenplan slots; the app's „gelesen“, `src/lib/uni/uni-material-read.ts`, set by a selection, by
 *  „alle“, undone, and by opening a uni deck) on a throwaway SQLite and a throwaway folder; the portal is a stub. The
 *  shelves' order is `concepthallshelves`. No dotenv, Turso or model call; statistics only. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { PDFDocument } from "pdf-lib";
import {
  MAX_HALL_PAGE, MAX_HALL_PDF_BYTES, MAX_MARK_CHANGES, afterFlush, clampPage, deckIdOf, hallHref, hallKeyAction, hallOpenHref, hallOutboxKey,
  hallPdfHref, handoverDeckOf, isPdfMaterial, kindsOn, markedPages, outboxDeckOf, pageAfter, parseMarkChanges, parseOutbox,
  parseStoredPage, pipelineHref, queueChange, toggleChange, withPending, type SlideMark,
} from "../src/lib/concepts/lecture-hall";
import { TrainexError } from "../src/lib/uni/trainex";
import type { UniFile } from "../src/lib/uni/uni-material-fetch";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
  ({ key: k, metaKey: false, ctrlKey: false, altKey: false, ...mods });
const T = (min: number) => new Date(Date.UTC(2026, 9, 16, 10, min)).toISOString();

function keysAndPages() {
  console.log("keys and pages");
  check("→ ↓ PageDown and Space flip forward", ["ArrowRight", "ArrowDown", "PageDown", " "].every((k) => hallKeyAction(key(k)) === "next"));
  check("← ↑ PageUp flip back", ["ArrowLeft", "ArrowUp", "PageUp"].every((k) => hallKeyAction(key(k)) === "prev"));
  check("Home and End jump", hallKeyAction(key("Home")) === "first" && hallKeyAction(key("End")) === "last");
  check("„!“ and „?“ mark, F is full screen",
    hallKeyAction(key("!")) === "stress" && hallKeyAction(key("?")) === "unclear" && hallKeyAction(key("f")) === "fullscreen" && hallKeyAction(key("F")) === "fullscreen");
  check("a ⌘, Ctrl or Alt chord stays the browser's",
    [{ metaKey: true }, { ctrlKey: true }, { altKey: true }].every((m) => hallKeyAction(key("ArrowRight", m)) === null && hallKeyAction(key("f", m)) === null));
  check("Escape, Tab, Enter and other letters are not the hall's", ["Escape", "Tab", "Enter", "k", "1"].every((k) => hallKeyAction(key(k)) === null));
  check("clampPage keeps 1…count", clampPage(0, 30) === 1 && clampPage(31, 30) === 30 && clampPage(7.9, 30) === 7 && clampPage(NaN, 30) === 1 && clampPage(5, 0) === 1);
  check("pageAfter stops at both ends; a mark keeps the page",
    pageAfter("next", 30, 30) === 30 && pageAfter("prev", 1, 30) === 1 && pageAfter("next", 4, 30) === 5 && pageAfter("last", 3, 30) === 30
    && pageAfter("first", 9, 30) === 1 && pageAfter("stress", 9, 30) === 9 && pageAfter("fullscreen", 9, 30) === 9);
  check("a stored page is read back clamped; junk is page 1",
    parseStoredPage("12", 30) === 12 && parseStoredPage("99", 30) === 30 && parseStoredPage("x", 30) === 1 && parseStoredPage(null, 30) === 1 && parseStoredPage("2.5", 30) === 1);
}

function marksAndOutbox() {
  console.log("marks and the outbox");
  const server: SlideMark[] = [{ page: 4, kind: "unclear", markedAt: T(0) }];
  const on7 = toggleChange(server, 7, "stress", T(1));
  const off4 = toggleChange(server, 4, "unclear", T(2));
  check("a press flips: unmarked → on, marked → off", on7.on === true && off4.on === false, { on7, off4 });
  const outbox = queueChange(queueChange([], on7), off4);
  check("the outbox keeps one entry per page and kind", outbox.length === 2);
  check("what is shown = the server's marks with the queued presses on top", js(withPending(server, outbox)) === js([{ page: 7, kind: "stress", markedAt: T(1) }]), withPending(server, outbox));
  const again = toggleChange(withPending(server, outbox), 7, "stress", T(3));
  const outbox2 = queueChange(outbox, again);
  check("„an“ then „aus“ without network: only the „aus“ goes out", outbox2.length === 2 && outbox2.filter((c) => c.page === 7).map((c) => c.on).join() === "false", outbox2);
  check("a flush the server took clears exactly what it sent", afterFlush(outbox, outbox).length === 0);
  check("a newer press made during the request stays queued", js(afterFlush(outbox2, outbox)) === js([again]), afterFlush(outbox2, outbox));
  const marks: SlideMark[] = [
    { page: 12, kind: "unclear", markedAt: T(5) }, { page: 3, kind: "stress", markedAt: T(4) }, { page: 12, kind: "stress", markedAt: T(6) },
  ];
  check("the strip: each marked page once, in page order, „!“ before „?“",
    js(markedPages(marks)) === js([{ page: 3, kinds: ["stress"] }, { page: 12, kinds: ["stress", "unclear"] }]), markedPages(marks));
  check("kindsOn names a page's marks", js(kindsOn(marks, 12)) === js(["stress", "unclear"]) && kindsOn(marks, 5).length === 0);
}

function requestsAndLinks() {
  console.log("the request check, the browser store and the links");
  const change = { page: 3, kind: "stress", on: true, at: T(0) };
  check("a well-formed body passes", js(parseMarkChanges({ changes: [change] })) === js([change]));
  const refused: [string, unknown][] = [
    ["no body", null], ["page 0", { changes: [{ ...change, page: 0 }] }], [`page ${MAX_HALL_PAGE + 1}`, { changes: [{ ...change, page: MAX_HALL_PAGE + 1 }] }],
    ["a fractional page", { changes: [{ ...change, page: 2.5 }] }], ["an unknown kind", { changes: [{ ...change, kind: "star" }] }],
    ["„on“ as text", { changes: [{ ...change, on: "yes" }] }], ["an unreadable time", { changes: [{ ...change, at: "gestern" }] }],
    ["no changes", { changes: [] }], [`${MAX_MARK_CHANGES + 1} changes`, { changes: Array.from({ length: MAX_MARK_CHANGES + 1 }, () => change) }],
    ["one bad change among good ones", { changes: [change, { ...change, page: -1 }] }],
  ];
  for (const [name, body] of refused) check(`refused whole: ${name}`, parseMarkChanges(body) === null);
  check("deck ids: an id's characters only", deckIdOf("cmv1abc_-9") === "cmv1abc_-9" && deckIdOf("../x") === null && deckIdOf("") === null && deckIdOf(7) === null);
  check("an outbox key names its deck again; other keys name none",
    outboxDeckOf(hallOutboxKey("d1")) === "d1" && outboxDeckOf("srs-quiz-sequential") === null && outboxDeckOf("srs-hall-outbox:a/b") === null);
  check("the links: the hall, its PDF, the pipeline handover",
    hallHref("d1") === "/hoersaal/d1" && hallPdfHref("d1") === "/api/concepts/hall/decks/d1/file" && pipelineHref("d1") === "/?hoersaal=d1");
  check("a portal PDF opens through /hoersaal (the Uni-Portal's Materialien link there); an id is escaped",
    hallOpenHref("70001") === "/hoersaal?did=70001" && hallHref("a b") === "/hoersaal/a%20b");
  check("the dashboard reads its handover parameter, checked",
    handoverDeckOf("?hoersaal=d1&x=2") === "d1" && handoverDeckOf("?hoersaal=a%2Fb") === null && handoverDeckOf("") === null);
  check("only PDFs from the portal", isPdfMaterial("PDF") && isPdfMaterial(" pdf ") && !isPdfMaterial("DOCX") && !isPdfMaterial(null));
  const stored = JSON.stringify([change, { page: "3" }, { ...change, page: 9, on: false }]);
  check("a stored outbox drops a malformed entry, keeps the rest", parseOutbox(stored).length === 2);
  check("a broken store reads as empty", parseOutbox("{not json").length === 0 && parseOutbox(null).length === 0 && parseOutbox("{}").length === 0);
}

/** A small statistics deck: `pages` pages, each naming its number. */
async function deckPdf(pages: number, label: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pages; i++) doc.addPage([480, 270]).drawText(`${label} — Folie ${i}`, { x: 30, y: 130, size: 18 });
  return Buffer.from(await doc.save());
}

let base: PrismaClient | null = null;

async function server() {
  console.log("the server half (throwaway SQLite, throwaway blob folder, a stubbed portal)");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-hall-test-"));
  const dbUrl = `file:${path.join(dir, "hall.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_LOCAL_FILE_URLS = "1";
    process.env.LOCAL_BLOB_DIR = path.join(dir, "blobs");
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const db = (base = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }));
    (globalThis as { prisma?: unknown }).prisma = db;
    const decks = await import("../src/lib/concepts/lecture-hall-decks");
    const { downloadFile } = await import("../src/lib/platform/blob-storage");

    const A = (await db.user.create({ data: { email: "hall-a@example.test" } })).id;
    const B = (await db.user.create({ data: { email: "hall-b@example.test" } })).id;

    // an upload: archived locally, its pages counted, named after its file; the same bytes again open the same deck
    const vl3 = await deckPdf(3, "Konfidenzintervalle");
    const up = await decks.createUploadDeck(A, "../Statistik VL3.pdf", vl3);
    const deckA = up.ok ? await decks.readDeck(A, up.id) : null;
    check("an uploaded PDF becomes a deck: three pages, named after its file (no path)",
      !!deckA && deckA.origin === "upload" && deckA.pageCount === 3 && deckA.fileName === "Statistik VL3.pdf" && deckA.title === "Statistik VL3" && deckA.module === "", deckA);
    const archive = up.ok ? await decks.deckArchive(A, up.id) : null;
    check("its PDF sits in the local blob folder, read back byte for byte",
      !!archive && archive.archiveUrl.startsWith("file://") && (await downloadFile(archive.archiveUrl)).equals(vl3), archive);
    const twice = await decks.createUploadDeck(A, "anders.pdf", vl3);
    check("the same file uploaded again opens the same deck", twice.ok && up.ok && twice.id === up.id);
    const theirs = await decks.createUploadDeck(B, "Statistik VL3.pdf", vl3);
    check("another account's identical upload is its own deck", theirs.ok && up.ok && theirs.id !== up.id);
    const notPdf = await decks.createUploadDeck(A, "notizen.pdf", Buffer.from("Mittelwert und Varianz"));
    const broken = await decks.createUploadDeck(A, "kaputt.pdf", Buffer.from("%PDF-1.7 abgebrochen"));
    const huge = await decks.createUploadDeck(A, "riesig.pdf", Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(MAX_HALL_PDF_BYTES)]));
    check("refused: no PDF 415, an unreadable PDF 422, over 25 MB 413",
      !notPdf.ok && notPdf.status === 415 && !broken.ok && broken.status === 422 && !huge.ok && huge.status === 413, { notPdf, broken, huge });

    // the portal: a PDF fetched once through the stub, then reopened without it
    const at = (day: number) => new Date(Date.UTC(2026, 9, day));
    const material = (did: string, title: string, fileType: string, day: number, extra: Record<string, unknown> = {}) =>
      db.uniMaterial.create({ data: { userId: A, did, folderName: "Statistik I", title, fileType, firstSeenAt: at(day), ...extra } });
    await material("101", "VL 4 Hypothesentests", "PDF", 10, { filename: "VL4.pdf", sizeMb: 2.5, isNew: true });
    await material("102", "Übung 2", "DOCX", 11);
    await material("103", "Tabellen der t-Verteilung", "LINK", 12, { linkUrl: "https://example.test/t" });
    await material("104", "VL 1 alt", "PDF", 1, { gone: true });
    await material("105", "VL 5 Regression", "pdf", 13);
    const vl4 = await deckPdf(4, "Hypothesentests");
    let calls = 0;
    const stub = async (userId: string, did: string): Promise<UniFile> => {
      calls++;
      return { did, title: "VL 4 Hypothesentests", filename: "VL4.pdf", buffer: vl4, contentType: "application/pdf" };
    };
    const uni = await decks.createUniDeck(A, "101", stub);
    const uniDeck = uni.ok ? await decks.readDeck(A, uni.id) : null;
    check("a portal PDF becomes a deck: titled as on the portal, its folder the module suggestion",
      !!uniDeck && uniDeck.origin === "uni" && uniDeck.title === "VL 4 Hypothesentests" && uniDeck.module === "Statistik I" && uniDeck.pageCount === 4 && calls === 1, uniDeck);
    const uniAgain = await decks.createUniDeck(A, "101", stub);
    check("the same material opens the same deck without asking the portal again", uniAgain.ok && uni.ok && uniAgain.id === uni.id && calls === 1);
    const [docx, link, gone, unknown, foreign] = await Promise.all([
      decks.createUniDeck(A, "102", stub), decks.createUniDeck(A, "103", stub), decks.createUniDeck(A, "104", stub),
      decks.createUniDeck(A, "999", stub), decks.createUniDeck(B, "101", stub),
    ]);
    check("refused: a Word file 415; a link, a vanished file, an unknown or another account's material 404",
      !docx.ok && docx.status === 415 && [link, gone, unknown, foreign].every((o) => !o.ok && o.status === 404), { docx, link, gone, unknown, foreign });
    const failing = await decks.createUniDeck(A, "105", async () => { throw new TrainexError("parse", "Die Datei ist im Portal nicht mehr verlinkt"); });
    const crashing = await decks.createUniDeck(A, "105", async () => { throw new Error("socket hang up at 10.0.0.7"); });
    check("a portal failure answers 502 with the portal's own reason — never a raw network message",
      !failing.ok && failing.status === 502 && failing.error === "Uni-Portal: Die Datei ist im Portal nicht mehr verlinkt"
      && !crashing.ok && crashing.status === 502 && !crashing.error.includes("10.0.0.7"), { failing, crashing });
    const pdfs = await decks.uniPdfs(A);
    check("the portal list: PDFs only (any case), still on the portal, no links, newest first",
      js(pdfs.map((m) => m.did)) === js(["105", "101"]) && pdfs[1].isNew && pdfs[1].sizeMb === 2.5, pdfs);
    check("another account sees none of them", (await decks.uniPdfs(B)).length === 0);

    // „gelesen“ (2026-10-24): the app's own readAt — a selection, „alle“ (the unread ones only), the exact undo, per account
    const { markMaterialsRead, parseReadBody } = await import("../src/lib/uni/uni-material-read");
    await db.uniMaterial.create({ data: { userId: B, did: "101", folderName: "Statistik I", title: "VL 4 Hypothesentests", fileType: "PDF", isNew: true } });
    await material("106", "VL 6 Varianzanalyse", "PDF", 14, { isNew: true });
    const readDids = async (userId: string) =>
      (await db.uniMaterial.findMany({ where: { userId, readAt: { not: null } }, select: { did: true } })).map((r) => r.did).sort();
    const t1 = new Date("2026-10-24T08:00:00Z"), t2 = new Date("2026-10-24T09:00:00Z");
    const picked = await markMaterialsRead(A, { dids: ["106", "999"] }, true, t1);
    const twice106 = await markMaterialsRead(A, { dids: ["106"] }, true, t2);
    const at106 = (await db.uniMaterial.findFirst({ where: { userId: A, did: "106" }, select: { readAt: true } }))?.readAt?.toISOString();
    check("a selection flips only the account's own known files; a second mark keeps the first reading",
      js(picked.changed) === js(["106"]) && twice106.changed.length === 0 && at106 === t1.toISOString() && (await readDids(B)).length === 0, { picked, at106 });
    check("uniPdfs: „Neu“ means unread — a file read in the app is new no more", (await decks.uniPdfs(A)).find((m) => m.did === "106")?.isNew === false);
    const all = await markMaterialsRead(A, { all: true }, true, t2);
    check("„alle“ takes only the unread files (bold, still there, not read), never another account's",
      js(all.changed) === js(["101"]) && js(await readDids(A)) === js(["101", "106"]) && (await readDids(B)).length === 0, all);
    const undo = await markMaterialsRead(A, { dids: all.changed }, false, t2);
    check("the undo clears exactly what „alle“ marked; a file read before stays read", js(undo.changed) === js(["101"]) && js(await readDids(A)) === js(["106"]), undo);
    check("POST /api/uni/read bodies: dids (deduplicated) or all; read:false only with dids",
      js(parseReadBody({ dids: ["7", "7", "8"] })) === js({ sel: { dids: ["7", "8"] }, read: true }) && js(parseReadBody({ all: true })) === js({ sel: { all: true }, read: true })
      && js(parseReadBody({ dids: ["7"], read: false })) === js({ sel: { dids: ["7"] }, read: false })
      && [null, [], {}, { dids: [] }, { dids: ["x7"] }, { dids: [7] }, { all: true, read: false }, { all: true, dids: ["7"] }, { all: "yes" },
        { dids: ["7"], read: "no" }, { dids: Array.from({ length: 2001 }, (_, i) => String(i)) }].every((b) => parseReadBody(b) === null));

    // todaysSlots: today's coded Stundenplan events (Berlin day, start order); code-less, tomorrow's and another account's are not
    const ev = (userId: string, uid: string, start: string, end: string | null, title: string) =>
      db.uniEvent.create({ data: { userId, uid, start: new Date(start), end: end ? new Date(end) : null, title } });
    await ev(A, "e1", "2026-10-19T09:30:00Z", "2026-10-19T11:00:00Z", "M8 Statistik I/Vorlesung - B1/2 - großer Seminarraum (Rosengartenhof, Rosengartenhof 16) - t00_abc01");
    await ev(A, "e2", "2026-10-18T22:30:00Z", null, "M9 Mathematik/Seminar - B1 - t00_abc01"); // 00:30 Berlin today, no end
    await ev(A, "e3", "2026-10-19T12:00:00Z", "2026-10-19T13:30:00Z", "Mentoring/Seminar - B1 - t00_abc01");
    await ev(A, "e4", "2026-10-20T07:00:00Z", "2026-10-20T08:30:00Z", "M8 Statistik I/Vorlesung - B1 - t00_abc01");
    await ev(B, "e5", "2026-10-19T09:30:00Z", null, "M8 Statistik I/Vorlesung - B1 - t00_abc01");
    const slots = await decks.todaysSlots(A, new Date("2026-10-19T10:00:00Z"));
    check("today's slots: Berlin day boundary, coded only, no end = +60 min, in start order",
      js(slots) === js([{ code: "M9", startMin: 30, endMin: 90, kind: "Seminar" }, { code: "M8", startMin: 690, endMin: 780, kind: "Vorlesung" }]), slots);

    // opening a uni deck reads its portal file (once); another account's deck stays closed
    if (up.ok && uni.ok) {
      const at101 = async (userId: string) =>
        (await db.uniMaterial.findFirst({ where: { userId, did: "101" }, select: { readAt: true } }))?.readAt?.toISOString() ?? null;
      const opened = await decks.openDeck(A, uni.id);
      await decks.openDeck(A, uni.id);
      await decks.openDeck(A, up.id);
      check("opening a uni deck marks its portal file read at the first opening; reopening keeps it; an upload marks nothing",
        !!opened && (await at101(A)) === opened.openedAt && js(await readDids(A)) === js(["101", "106"]), { opened: opened?.openedAt, at: await at101(A) });
      check("another account cannot open, read or download the deck, and its own file stays unread",
        (await decks.openDeck(B, up.id)) === null && (await decks.openDeck(B, uni.id)) === null && (await decks.readDeck(B, up.id)) === null
        && (await decks.deckArchive(B, up.id)) === null && (await at101(B)) === null);

      const first = await decks.applyDeckMarks(A, up.id, [{ page: 3, kind: "stress", on: true, at: T(1) }, { page: 1, kind: "unclear", on: true, at: T(2) }]);
      check("presses are stored, read back in page order", first.ok && js(first.marks.map((m) => [m.page, m.kind])) === js([[1, "unclear"], [3, "stress"]]), first);
      const repeat = await decks.applyDeckMarks(A, up.id, [{ page: 3, kind: "stress", on: true, at: T(9) }]);
      check("a second „an“ keeps the first press's time", repeat.ok && repeat.marks.find((m) => m.page === 3)?.markedAt === T(1), repeat);
      const off = await decks.applyDeckMarks(A, up.id, [{ page: 1, kind: "unclear", on: false, at: T(10) }, { page: 1, kind: "unclear", on: false, at: T(11) }]);
      check("„aus“ deletes, twice is harmless", off.ok && js(off.marks.map((m) => m.page)) === js([3]), off);
      const beyond = await decks.applyDeckMarks(A, up.id, [{ page: 2, kind: "stress", on: true, at: T(12) }, { page: 4, kind: "stress", on: true, at: T(12) }]);
      check("a page beyond the deck answers 422 and writes nothing", !beyond.ok && beyond.status === 422 && (await decks.readDeckMarks(A, up.id))?.length === 1, beyond);
      const stranger = await decks.applyDeckMarks(B, up.id, [{ page: 2, kind: "stress", on: true, at: T(13) }]);
      check("another account cannot mark the deck (404) nor read its marks", !stranger.ok && stranger.status === 404 && (await decks.readDeckMarks(B, up.id)) === null);
      check("marks belong to their deck", (await decks.readDeckMarks(A, uni.id))?.length === 0);
      await db.conceptHallDeck.delete({ where: { id: up.id } });
      check("deleting a deck takes its marks along", (await db.conceptSlideMark.count({ where: { deckId: up.id } })) === 0);
    }

    // The removed story (2026-10-19, docs/concepts-hall.md › "The story, removed"): prod's leftovers never break the team code.
    const { isForeignKeyViolation, isUniqueViolation } = await import("../src/lib/db");
    const { DEADLINE_MIN_MS, roleDeadlineMs } = await import("../src/lib/concepts/concept-team-policy");
    const { teamRunMessage } = await import("../src/lib/concepts/concept-team-view");
    const turso = Object.assign(new Error("SQLITE_CONSTRAINT: SQLite error: UNIQUE constraint failed: ConceptTask.runId, ConceptTask.key"), { cause: { kind: "sqlite", extendedCode: 1 } });
    check("a unique violation is „already there“: Prisma's P2002 and Turso's raw constraint error, nothing else",
      isUniqueViolation({ code: "P2002" }) && isUniqueViolation(turso) && !isUniqueViolation(new Error("FOREIGN KEY constraint failed")) && !isUniqueViolation(null));
    const fk = "SQLITE_CONSTRAINT: SQLite error: FOREIGN KEY constraint failed";
    const tursoFk = Object.assign(new Error(fk), { name: "DriverAdapterError", cause: { kind: "sqlite", extendedCode: 1, originalMessage: fk, message: fk } });
    const causeOnly = Object.assign(new Error("DriverAdapterError"), { cause: { kind: "sqlite", extendedCode: 1, originalMessage: fk } });
    check("a foreign-key violation is „its parent is gone“: Prisma's P2003 and Turso's raw constraint error (on itself or its cause), nothing else",
      isForeignKeyViolation({ code: "P2003" }) && isForeignKeyViolation(tursoFk) && isForeignKeyViolation(causeOnly) && !isForeignKeyViolation(turso)
        && !isForeignKeyViolation({ code: "P2002" }) && !isForeignKeyViolation(null) && !isUniqueViolation(tursoFk));
    const counts = { factsVerified: 0, factsDropped: 0, itemsLive: 0, itemsRejected: 0, graded: 0, pending: 0, ungraded: 0 };
    const removedRun = { kind: "story" as never, status: "running" as const, counts, done: 1, total: 3, waiting: null, failedErrors: [], depthFailed: false };
    check("a stored row of a removed role or run kind: the floor deadline, the raw kind in the run list — never a crash",
      roleDeadlineMs("hall_story" as never) === DEADLINE_MIN_MS && teamRunMessage(removedRun, "german") === "story … 1/3" &&
      teamRunMessage({ ...removedRun, kind: "hall" }, "german") === "Hörsaal … 1/3");
  } finally {
    await base?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  keysAndPages();
  marksAndOutbox();
  requestsAndLinks();
  await server();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconcepthall (keys, marks, outbox, decks from an upload or the portal, their marks, today's slots, read marks): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
