// A seminar of the whole module (owner, 2026-11-05: „in seminars we don't just practice things from a specific lecture …
// it is a good signal on what is important and how extensive we should know stuff“; docs/concepts-attach.md › "Seminare
// eines Moduls"): what its attach reader's two calls read and what their check reads. One `ConceptAttachment` row of
// `scope` "module" and kind seminar (`concept-attach.ts › moduleAttachKey` in `uploadId`), mapped onto every team lecture
// of its semester and subject — never a call per lecture (root rule 7). Reads only, zero model calls, every query scoped by
// userId, IN lists flat and chunked.
/*
 * A whole module's slides never fit one command line (10–14 lectures × 40–70 slides of 300–500 B): the call sends every
 * unmerged concept of the module's team lectures as UNITS (the concepts a question asks about are what the focus takes),
 * the file's pages, and while room is left an index of the slides' titles (D handles: reading pointers the card links,
 * `concept-focus-plan.ts › namedBy` reads a slide only for an item without a unit). A lecture still building is left out;
 * the card offers „Neu zuordnen“ once it is ready (`concept-seminar-queries.ts`). The per-lecture path stays
 * `concept-attach-store.ts › attachComposeInput` / `› attachVerifyInput`; `attachComposeInputFor` / `attachVerifyInputFor`
 * pick by the row's scope.
 */
// SECTIONS (grep "^// §"): §1 The module's lectures · §2 What the call reads · §3 What the check reads · §4 By scope
import { prisma } from "@/lib/db";
import { ATTACH_MODULE_UNITS_BYTES, ATTACH_MODULE_UNITS_MAX, type AttachVerifyInput } from "@/lib/concepts/concept-attach";
import {
  attachComposeInput, attachKnowledgePages, attachPagesOf, attachVerifyInput, type AttachComposeInput, type AttachPage,
} from "@/lib/concepts/concept-attach-store";
import { uploadsInOrder } from "@/lib/concepts/concept-lecture-order";

type Module = { semester: number; subjectMain: string };
/** A topic lecture whose upload is in one of these build states is left out of a module seminar's call (it has no
 *  concepts yet); as `src/lib/quiz/concept-team-attach.ts › BUILDING`. */
export const SEMINAR_BUILDING: readonly string[] = ["building", "importing", "legacy"];
/** Ids one IN list names at most. */
const IN_CHUNK = 400;
const D_HANDLE = /^D\d+$/;
const U_HANDLE = /^U\d+$/;
/** A keyMap entry the call never shows: `L<n>` → the upload of its n-th LECTURES line's lecture (`seminarVerifyInput`). */
const L_HANDLE = /^L\d+$/;

async function inChunks<T, R>(ids: readonly T[], read: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) out.push(...(await read(ids.slice(i, i + IN_CHUNK))));
  return out;
}

// §1 The module's lectures

/** One topic lecture of the module as a seminar reads it: its „VL n“ (the library's numbering: by upload in his order,
 *  every lane), its upload and whether its call may list it (`ready`: a team lecture, not building). */
export interface SeminarLecture { id: string; uploadId: string; title: string; vl: number; ready: boolean }

/** The module's team topic lectures (lane team, kind lecture) in his order (`concept-lecture-order.ts › uploadsInOrder`; an
 *  upload's topics oldest first), numbered as the library numbers lectures. */
export async function seminarLectures(userId: string, m: Module): Promise<SeminarLecture[]> {
  const all = await prisma.conceptLecture.findMany({
    where: { userId, semester: m.semester, subjectMain: m.subjectMain },
    select: { id: true, uploadId: true, title: true, lane: true, kind: true, buildState: true, createdAt: true, orderAt: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const order = uploadsInOrder(all);
  return [...all].sort((a, b) => order.indexOf(a.uploadId) - order.indexOf(b.uploadId)).filter((l) => l.lane === "team" && l.kind === "lecture").map((l) => ({
    id: l.id, uploadId: l.uploadId, title: l.title, vl: order.indexOf(l.uploadId) + 1, ready: !SEMINAR_BUILDING.includes(l.buildState),
  }));
}

/** The uploads of the module's ready team lectures in his order: what a mapping made now would list. */
export const readyUploadsOf = (lectures: readonly SeminarLecture[]): string[] => [...new Set(lectures.filter((l) => l.ready).map((l) => l.uploadId))];

// §2 What the call reads

/** A slide of the call's title index: its file and page, its title, its lecture's „VL n“. */
export interface SeminarIndexSlide { sourceId: string; page: number; title: string; vl: number }
/** Everything a module seminar's call is composed from (`src/lib/quiz/team-attach-io.ts › composeAttach`). */
export interface SeminarComposeInput {
  scope: "module"; kind: "seminar"; name: string; subjectMain: string;
  /** One line per ready team lecture: „VL n · <Titel>“. */
  lectures: string[];
  /** Their uploads, oldest first: the IO records them in the keyMap (`L<n>`), so the mapping knows which lectures the call
   *  listed — a lecture without a unit too (every concept merged into an older one), never offered a re-map for it. */
  uploads: string[];
  pages: AttachPage[];
  /** The UNITS in order (lecture, then page, then id), `topic` „VL n“; at most `ATTACH_MODULE_UNITS_MAX` concepts and
   *  `ATTACH_MODULE_UNITS_BYTES` of lines — past either, a T3 concept gives way before a T2, a T2 before a T1 or Kern. */
  units: { id: string; name: string; topic: string }[];
  /** The concepts the caps left out (the IO warns). */
  unitsLeft: number;
  /** Every titled text slide of those lectures, in lecture, file and page order; a run of equal titles in one file once. */
  slides: SeminarIndexSlide[];
}

const rankOf = (c: { tier: string | null; kern: boolean }) => (c.kern || c.tier === "T1" ? 0 : c.tier === "T2" ? 1 : 2);
/** A unit's line as the call writes it, measured for the byte cap (`U<n> · ` at most 8 bytes besides). */
const lineBytes = (name: string, topic: string) => Buffer.byteLength(`${name.replace(/\s+/g, " ").trim()} · ${topic}`) + 8;

/** The concepts that fit the caps, by rank (stable in display order), then back in display order. */
export function capUnits<T extends { name: string; topic: string; tier: string | null; kern: boolean }>(rows: readonly T[]): { kept: T[]; left: number } {
  const ranked = rows.map((r, i) => ({ r, i })).sort((a, b) => rankOf(a.r) - rankOf(b.r) || a.i - b.i);
  const keep = new Set<number>();
  let bytes = 0;
  for (const { r, i } of ranked) {
    const b = lineBytes(r.name, r.topic);
    if (keep.size >= ATTACH_MODULE_UNITS_MAX || bytes + b > ATTACH_MODULE_UNITS_BYTES) continue;
    keep.add(i);
    bytes += b;
  }
  return { kept: rows.filter((_, i) => keep.has(i)), left: rows.length - keep.size };
}

/**
 * A module seminar's call input: the attachment's pages, one LECTURES line per ready team lecture, every unmerged concept
 * of them as a unit (capped: `capUnits`), every titled text slide of their lecture files (`ConceptSource.kind` lecture —
 * never a sheet's) for the title index. Null when the attachment is not his, no module seminar, or its module has no ready
 * team lecture left. Reads only.
 */
export async function seminarComposeInput(userId: string, attachmentId: string): Promise<SeminarComposeInput | null> {
  const a = await prisma.conceptAttachment.findFirst({
    where: { id: attachmentId, userId, scope: "module" }, select: { kind: true, name: true, semester: true, subjectMain: true, pages: true },
  });
  if (!a || a.kind !== "seminar") return null;
  const lectures = (await seminarLectures(userId, a)).filter((l) => l.ready);
  if (!lectures.length) return null;
  const at = new Map(lectures.map((l, i) => [l.id, i]));
  const vlOf = new Map(lectures.map((l) => [l.id, l.vl]));
  const rows = await inChunks(lectures.map((l) => l.id), (part) => prisma.concept.findMany({
    where: { userId, lectureId: { in: part }, mergedIntoId: null }, select: { id: true, lectureId: true, name: true, pageFrom: true, tier: true, kern: true },
  }));
  rows.sort((x, y) => (at.get(x.lectureId) ?? 0) - (at.get(y.lectureId) ?? 0) || (x.pageFrom ?? Infinity) - (y.pageFrom ?? Infinity) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const { kept, left } = capUnits(rows.map((c) => ({ ...c, topic: `VL ${vlOf.get(c.lectureId) ?? 0}` })));
  const uploads = readyUploadsOf(lectures);
  const vlOfUpload = new Map(lectures.map((l) => [l.uploadId, l.vl]));
  const sources = await inChunks(uploads, (part) => prisma.conceptSource.findMany({
    where: { userId, uploadId: { in: part }, kind: "lecture" }, select: { id: true, uploadId: true, ordinal: true },
  }));
  sources.sort((x, y) => uploads.indexOf(x.uploadId) - uploads.indexOf(y.uploadId) || x.ordinal - y.ordinal || (x.id < y.id ? -1 : 1));
  const pages = await inChunks(sources.map((s) => s.id), (part) => prisma.conceptSourcePage.findMany({
    where: { userId, sourceId: { in: part }, textless: false }, select: { sourceId: true, page: true, title: true },
  }));
  const slides: SeminarIndexSlide[] = [];
  for (const s of sources) {
    let last = "";
    for (const p of pages.filter((x) => x.sourceId === s.id).sort((x, y) => x.page - y.page)) {
      const title = p.title.replace(/\s+/g, " ").trim();
      if (!title || title === last) continue;
      last = title;
      slides.push({ sourceId: s.id, page: p.page, title, vl: vlOfUpload.get(s.uploadId) ?? 0 });
    }
  }
  return {
    scope: "module", kind: "seminar", name: a.name, subjectMain: a.subjectMain,
    lectures: lectures.map((l) => `VL ${l.vl} · ${l.title.replace(/\s+/g, " ").trim() || "-"}`), uploads,
    pages: attachPagesOf(a.pages), units: kept.map((c) => ({ id: c.id, name: c.name, topic: c.topic })), unitsLeft: left, slides,
  };
}

/**
 * The index lines that fit `room` bytes (a block's frame besides): all of them, else the same share of every lecture —
 * the largest `k` such that each lecture keeps at most `k` of its slides, spread evenly over its deck. Deterministic: both
 * passes send the same index.
 */
export function fairIndex(slides: readonly SeminarIndexSlide[], fits: (chosen: readonly SeminarIndexSlide[]) => boolean): SeminarIndexSlide[] {
  if (fits(slides)) return [...slides];
  const byVl = new Map<number, SeminarIndexSlide[]>();
  for (const s of slides) byVl.set(s.vl, [...(byVl.get(s.vl) ?? []), s]);
  const take = (k: number): SeminarIndexSlide[] => {
    const keep = new Set<SeminarIndexSlide>();
    for (const list of byVl.values()) {
      if (list.length <= k) { list.forEach((s) => keep.add(s)); continue; }
      for (let j = 0; j < k; j++) keep.add(list[Math.floor((j * list.length) / k)]);
    }
    return slides.filter((s) => keep.has(s));
  };
  let lo = 0, hi = Math.max(0, ...[...byVl.values()].map((l) => l.length));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(take(mid))) lo = mid; else hi = mid - 1;
  }
  return lo > 0 ? take(lo) : [];
}

// §3 What the check reads

/**
 * The check's input for a module seminar's reply (`concept-attach.ts › verifyAttach`, scope "module"): its generation, its
 * pages, the uploads of the lectures the call listed (its `L<n>` entries, oldest first; a keyMap without them: the U
 * handles' lectures) — every one kept in the mapping, so only a lecture ready later is offered a re-map —, the cited slides'
 * pages. Null when the attachment is gone or no module seminar.
 */
export async function seminarVerifyInput(
  userId: string, attachmentId: string, keyMap: Readonly<Record<string, string>>,
): Promise<(AttachVerifyInput & { module: Module }) | null> {
  const a = await prisma.conceptAttachment.findFirst({
    where: { id: attachmentId, userId, scope: "module" }, select: { gen: true, kind: true, semester: true, subjectMain: true, pages: true },
  });
  if (!a || a.kind !== "seminar") return null;
  const handled = (re: RegExp) => Object.entries(keyMap).filter(([h]) => re.test(h)).sort(([x], [y]) => Number(x.slice(1)) - Number(y.slice(1))).map(([, v]) => v);
  let listed = [...new Set(handled(L_HANDLE))];
  if (!listed.length) {
    const unitIds = [...new Set(handled(U_HANDLE))];
    const lectureIds = new Set((await inChunks(unitIds, (part) => prisma.concept.findMany({ where: { userId, id: { in: part } }, select: { lectureId: true } }))).map((c) => c.lectureId));
    listed = [...new Set((await seminarLectures(userId, a)).filter((l) => lectureIds.has(l.id)).map((l) => l.uploadId))];
  }
  const uploads = listed.map((uploadId) => ({ uploadId, sourceIds: [] as string[] }));
  const refs = Object.entries(keyMap).filter(([h]) => D_HANDLE.test(h)).map(([, ref]) => ref);
  const cited = [...new Set(refs.map((r) => r.slice(0, r.lastIndexOf("|"))))].filter(Boolean);
  const pages = [...new Set(refs.map((r) => Number(r.slice(r.lastIndexOf("|") + 1))))].filter((p) => Number.isInteger(p) && p >= 1);
  const rows = cited.length && pages.length ? await prisma.conceptSourcePage.findMany({
    where: { userId, sourceId: { in: cited }, page: { in: pages } },
    select: { sourceId: true, page: true, title: true, text: true, tableText: true, words: true, figureHeavy: true, textless: true },
  }) : [];
  const wanted = new Set(refs);
  return {
    gen: a.gen, kind: "seminar", scope: "module", uploads, keyMap, module: { semester: a.semester, subjectMain: a.subjectMain },
    attachPages: attachKnowledgePages(attachPagesOf(a.pages)), slidePages: rows.filter((r) => wanted.has(`${r.sourceId}|${r.page}`)),
  };
}

// §4 By scope

/** The attach reader's call input by the row's scope: a module seminar's (`seminarComposeInput`) or a lecture's file's
 *  (`concept-attach-store.ts › attachComposeInput`). Null as either is. */
export async function attachComposeInputFor(userId: string, attachmentId: string): Promise<AttachComposeInput | SeminarComposeInput | null> {
  const row = await prisma.conceptAttachment.findFirst({ where: { id: attachmentId, userId }, select: { scope: true } });
  if (!row) return null;
  return row.scope === "module" ? seminarComposeInput(userId, attachmentId) : attachComposeInput(userId, attachmentId);
}

/** The check's input by the row's scope (`seminarVerifyInput` or `concept-attach-store.ts › attachVerifyInput`). */
export async function attachVerifyInputFor(
  userId: string, attachmentId: string, keyMap: Readonly<Record<string, string>>,
): Promise<(AttachVerifyInput & { module: Module }) | null> {
  const row = await prisma.conceptAttachment.findFirst({ where: { id: attachmentId, userId }, select: { scope: true } });
  if (!row) return null;
  return row.scope === "module" ? seminarVerifyInput(userId, attachmentId, keyMap) : attachVerifyInput(userId, attachmentId, keyMap);
}
