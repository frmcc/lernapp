// Hörsaal-Modus (docs/concepts-hall.md): hall decks — a slide PDF from the Uni-Portal (or an upload), archived like any
// upload, and opened (which marks its portal file read); the account's portal PDFs and today's Stundenplan slots for the
// module page; the „!“/„?“ marks on a deck, read and written. Server only; no model call.

import { createHash } from "crypto";
import { PDFDocument } from "pdf-lib";
import { isUniqueViolation, prisma } from "@/lib/db";
import { uploadFile } from "@/lib/platform/blob-storage";
import { TrainexError } from "@/lib/uni/trainex";
import { fetchUniMaterial, type UniFile } from "@/lib/uni/uni-material-fetch";
import { isUnread } from "@/lib/uni/uni-material-kinds";
import { markMaterialsRead } from "@/lib/uni/uni-material-read";
import { DEFAULT_DURATION_MIN, berlinParts, eventInfo } from "@/lib/uni/uni-schedule";
import type { HallSlot } from "@/lib/concepts/lecture-hall-shelves";
import {
  MAX_HALL_PDF_BYTES, hallPdfHref, isPdfMaterial, markKindOf, type HallDeckView, type HallUniMaterial, type MarkChange,
  type SlideMark,
} from "@/lib/concepts/lecture-hall";

/** `uniPdfs` lists this many portal PDFs at most. */
export const HALL_UNI_MAX = 300;

const DECK_SELECT = { id: true, origin: true, originId: true, title: true, module: true, fileName: true, pageCount: true, openedAt: true } as const;
type DeckRow = { id: string; origin: string; originId: string; title: string; module: string; fileName: string; pageCount: number; openedAt: Date };

const viewOf = (d: DeckRow): HallDeckView => ({
  id: d.id, origin: d.origin === "uni" ? "uni" : "upload", originId: d.originId, title: d.title, module: d.module, fileName: d.fileName,
  pageCount: d.pageCount, pdfUrl: hallPdfHref(d.id), openedAt: d.openedAt.toISOString(),
});

/** One of the account's decks as it stands; null = unknown or another account's. */
export async function readDeck(userId: string, deckId: string): Promise<HallDeckView | null> {
  const deck = await prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId }, select: DECK_SELECT });
  return deck ? viewOf(deck) : null;
}

/** One of the account's decks, opened now (`openedAt`). A uni deck's portal file counts as read from its first opening on
 *  (`src/lib/uni/uni-material-read.ts › markMaterialsRead`, readAt null only); a failed mark never fails the opening. */
export async function openDeck(userId: string, deckId: string): Promise<HallDeckView | null> {
  const deck = await prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId }, select: DECK_SELECT });
  if (!deck) return null;
  const openedAt = new Date();
  await prisma.conceptHallDeck.updateMany({ where: { id: deck.id, userId }, data: { openedAt } });
  if (deck.origin === "uni") {
    await markMaterialsRead(userId, { dids: [deck.originId] }, true, openedAt)
      .catch((err: unknown) => console.error("[hall] read mark not stored:", err));
  }
  return viewOf({ ...deck, openedAt });
}

/** Where one of the account's decks keeps its PDF, and the file name it is served under; null = not the account's. */
export async function deckArchive(userId: string, deckId: string): Promise<{ archiveUrl: string; fileName: string } | null> {
  return prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId }, select: { archiveUrl: true, fileName: true } });
}

/** The account's Uni-Portal PDFs, newest first — files only (no links), still on the portal. `isNew` here means unread
 *  (`src/lib/uni/uni-material-kinds.ts › isUnread`: bold on the portal and not read in the app). */
export async function uniPdfs(userId: string): Promise<HallUniMaterial[]> {
  const rows = await prisma.uniMaterial.findMany({
    where: { userId, gone: false, linkUrl: null },
    orderBy: [{ firstSeenAt: "desc" }, { title: "asc" }],
    select: { did: true, title: true, folderName: true, subfolder: true, fileType: true, dateText: true, isNew: true, readAt: true, sizeMb: true },
  });
  return rows.filter((r) => isPdfMaterial(r.fileType)).slice(0, HALL_UNI_MAX).map((r) => ({
    did: r.did, title: r.title, folderName: r.folderName, subfolder: r.subfolder, fileType: r.fileType, dateText: r.dateText,
    isNew: isUnread(r), readAt: r.readAt?.toISOString() ?? null, sizeMb: r.sizeMb,
  }));
}

/** Today's Stundenplan events (Europe/Berlin) with a module code, in start order — the module page's hint for the session
 *  running now. One indexed read ([userId, start], ±24 h); an all-day or code-less event is skipped; no end →
 *  DEFAULT_DURATION_MIN; an end past midnight ends the slot at midnight. */
export async function todaysSlots(userId: string, now: Date): Promise<HallSlot[]> {
  const today = berlinParts(now).dayKey;
  const rows = await prisma.uniEvent.findMany({
    where: { userId, start: { gte: new Date(now.getTime() - 86_400_000), lte: new Date(now.getTime() + 86_400_000) } },
    orderBy: { start: "asc" }, take: 60,
    select: { id: true, uid: true, start: true, end: true, title: true, location: true, description: true },
  });
  return rows.flatMap((r) => {
    const at = berlinParts(r.start);
    if (at.dayKey !== today) return [];
    const end = r.end && r.end > r.start ? berlinParts(r.end) : null;
    if (at.minutes === 0 && (!end || end.minutes === 0)) return []; // all-day
    const info = eventInfo({ ...r, start: r.start.toISOString(), end: r.end?.toISOString() ?? null }, at.minutes);
    if (!info.code) return [];
    const endMin = !end ? at.minutes + DEFAULT_DURATION_MIN : end.dayKey === today ? end.minutes : 24 * 60;
    return [{ code: info.code.toUpperCase(), startMin: at.minutes, endMin, kind: info.kind }];
  });
}

export type DeckOutcome = { ok: true; id: string } | { ok: false; status: 404 | 413 | 415 | 422 | 502; error: string };

const sha256Of = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const findDeck = (userId: string, origin: string, originId: string) =>
  prisma.conceptHallDeck.findUnique({ where: { userId_origin_originId: { userId, origin, originId } }, select: { id: true } });

/** A file name the deck can show and serve: no path, no control characters, at most 120 characters, ending in .pdf. */
export function cleanPdfName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) || "Folien";
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

/** The pages pdf-lib counts; 0 for a file it cannot read. A truncated file can LOAD and only throw when its page tree is
 *  read, so both steps sit in the one try. */
async function pageCountOf(bytes: Buffer): Promise<number> {
  try {
    return (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
  } catch {
    return 0;
  }
}

/** The PDF checked (size, the %PDF- header, pages pdf-lib can count), archived under its hash, and its deck created. A
 *  second tab creating the same deck meanwhile is no error: the row is there either way. */
async function createDeck(
  userId: string, origin: "uni" | "upload", originId: string, meta: { title: string; module: string; fileName: string }, bytes: Buffer,
): Promise<DeckOutcome> {
  if (bytes.length > MAX_HALL_PDF_BYTES) return { ok: false, status: 413, error: "Die PDF ist größer als 25 MB." };
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, status: 415, error: "Der Hörsaal zeigt nur PDF-Folien." };
  const pageCount = await pageCountOf(bytes);
  if (pageCount < 1) return { ok: false, status: 422, error: "Die PDF lässt sich nicht lesen." };
  const sha256 = sha256Of(bytes);
  const archiveUrl = await uploadFile(`hoersaal/${userId}/${sha256.slice(0, 32)}.pdf`, bytes, "application/pdf", { exact: true });
  try {
    const deck = await prisma.conceptHallDeck.create({
      data: { userId, origin, originId, ...meta, archiveUrl, sha256, pageCount }, select: { id: true },
    });
    return { ok: true, id: deck.id };
  } catch (err) {
    const again = isUniqueViolation(err) ? await findDeck(userId, origin, originId) : null;
    if (again) return { ok: true, id: again.id };
    throw err;
  }
}

/** A deck from a PDF uploaded in the hall, named after its file; the same file uploaded again opens the same deck. */
export async function createUploadDeck(userId: string, fileName: string, bytes: Buffer): Promise<DeckOutcome> {
  const sha256 = sha256Of(bytes);
  const known = await findDeck(userId, "upload", sha256);
  if (known) return { ok: true, id: known.id };
  const name = cleanPdfName(fileName);
  return createDeck(userId, "upload", sha256, { title: name.replace(/\.pdf$/i, ""), module: "", fileName: name }, bytes);
}

/** A deck from one of the account's Uni-Portal PDFs, fetched through the portal once (`fetchFile`, the portal's own
 *  download path) and then archived; the same material opens the same deck again without asking the portal. Its folder
 *  becomes the module the pipeline handover suggests. A portal failure answers 502 with the portal's own reason. */
export async function createUniDeck(
  userId: string, did: string, fetchFile: (userId: string, did: string) => Promise<UniFile> = fetchUniMaterial,
): Promise<DeckOutcome> {
  const material = await prisma.uniMaterial.findFirst({
    where: { userId, did, gone: false }, select: { title: true, folderName: true, fileType: true, linkUrl: true },
  });
  if (!material || material.linkUrl) return { ok: false, status: 404, error: "Diese Datei gibt es im Uni-Portal nicht (mehr)." };
  if (!isPdfMaterial(material.fileType)) return { ok: false, status: 415, error: "Der Hörsaal zeigt nur PDF-Folien." };
  const known = await findDeck(userId, "uni", did);
  if (known) return { ok: true, id: known.id };
  let file: UniFile;
  try {
    file = await fetchFile(userId, did);
  } catch (err) {
    console.error("[hall] Uni-Portal download failed:", err);
    return { ok: false, status: 502, error: err instanceof TrainexError ? `Uni-Portal: ${err.message}` : "Das Uni-Portal hat die Datei nicht geliefert." };
  }
  return createDeck(userId, "uni", did, { title: material.title, module: material.folderName, fileName: cleanPdfName(file.filename) }, file.buffer);
}

/** The marks on one of the account's decks, in page order („!“ before „?“); null = not the account's deck. */
export async function readDeckMarks(userId: string, deckId: string): Promise<SlideMark[] | null> {
  const deck = await prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId }, select: { id: true } });
  if (!deck) return null;
  const rows = await prisma.conceptSlideMark.findMany({
    where: { deckId: deck.id }, orderBy: [{ page: "asc" }, { kind: "asc" }], // "stress" sorts before "unclear"
    select: { page: true, kind: true, markedAt: true },
  });
  return rows.flatMap((r) => {
    const kind = markKindOf(r.kind);
    return kind ? [{ page: r.page, kind, markedAt: r.markedAt.toISOString() }] : [];
  });
}

export type MarkOutcome = { ok: true; marks: SlideMark[] } | { ok: false; status: 404 | 422 };

/** The presses on one of the account's decks, applied in order: „an“ creates the mark (a second „an“ keeps the first
 *  press's time), „aus“ deletes it. Row by row, never one transaction (root rule 5). Another account's deck answers 404;
 *  a page beyond the deck answers 422 before anything is written. */
export async function applyDeckMarks(userId: string, deckId: string, changes: readonly MarkChange[]): Promise<MarkOutcome> {
  const deck = await prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId }, select: { id: true, pageCount: true } });
  if (!deck) return { ok: false, status: 404 };
  if (changes.some((c) => c.page > deck.pageCount)) return { ok: false, status: 422 };
  for (const c of changes) {
    const key = { deckId: deck.id, page: c.page, kind: c.kind };
    if (!c.on) {
      await prisma.conceptSlideMark.deleteMany({ where: key });
      continue;
    }
    // a second device's press can create the row between the read and the write: the row is there either way
    await prisma.conceptSlideMark
      .upsert({ where: { deckId_page_kind: key }, create: { ...key, userId, markedAt: new Date(c.at) }, update: {} })
      .catch((err: unknown) => { if (!isUniqueViolation(err)) throw err; });
  }
  return { ok: true, marks: (await readDeckMarks(userId, deck.id)) ?? [] };
}
