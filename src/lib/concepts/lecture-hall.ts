// Hörsaal-Modus (docs/concepts-hall.md): the pure half — which key does what, the current page, the „!“/„?“ marks and the
// outbox that carries a press made without network to the server later, the hall's links. No React, no DOM, no fetch, no
// database.

/** The two marks: "stress" („!“, the lecturer stressed it — an exam signal) and "unclear" („?“, not understood). */
export const MARK_KINDS = ["stress", "unclear"] as const;
export type SlideMarkKind = (typeof MARK_KINDS)[number];

/** One mark as the server stores it; `markedAt` is the key press (ISO). */
export interface SlideMark { page: number; kind: SlideMarkKind; markedAt: string }

/** One press on its way to the server: the state the mark ends in, and when the key was pressed. */
export interface MarkChange { page: number; kind: SlideMarkKind; on: boolean; at: string }

/** What the hall page hands its view: the deck, its title line, where its PDF comes from. `module` is the portal folder
 *  of a Uni-Portal deck ("" for an upload): the module the pipeline handover suggests. `originId` is the portal file's did
 *  (an upload's sha256): a deck belongs to its portal row by it. */
export interface HallDeckView {
  id: string; origin: "uni" | "upload"; originId: string; title: string; module: string; fileName: string; pageCount: number;
  pdfUrl: string; openedAt: string;
}

/** A Uni-Portal file as the shelves read it (`lecture-hall-shelves.ts › hallShelves`). `isNew` is the portal's bold; with
 *  `readAt` and `gone` it makes `src/lib/uni/uni-material-kinds.ts › isUnread`. `subfolder` names the file's kind first;
 *  `filename` (the portal's own) is searched too. */
export interface HallUniMaterial {
  did: string; title: string; folderName: string; dateText: string; isNew: boolean; sizeMb: number | null;
  subfolder?: string; readAt?: string | null; fileType?: string; linkUrl?: string | null; gone?: boolean; filename?: string;
}

/** At most this many presses per request (a lecture has a few dozen slides, and the outbox keeps one per slide and kind). */
export const MAX_MARK_CHANGES = 200;
/** No lecture deck is longer; a press beyond it is malformed before the deck's own count is even read. */
export const MAX_HALL_PAGE = 2000;
/** The largest PDF the hall archives — the upload form's own limit per file. */
export const MAX_HALL_PDF_BYTES = 25 * 1024 * 1024;

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64 && /^[A-Za-z0-9_-]+$/.test(v);

/** A deck's page: /hoersaal/<id>. */
export const hallHref = (deckId: string) => `/hoersaal/${encodeURIComponent(deckId)}`;
/** A portal PDF opened in the hall: /hoersaal makes or reopens its deck and forwards to `hallHref` (src/app/hoersaal/page.tsx).
 *  A plain link, never prefetched: following it may archive the PDF. */
export const hallOpenHref = (did: string) => `/hoersaal?did=${encodeURIComponent(did)}`;
/** The deck's PDF, as the hall and the pipeline handover read it. */
export const hallPdfHref = (deckId: string) => `/api/concepts/hall/decks/${encodeURIComponent(deckId)}/file`;
/** The dashboard with the deck handed to the upload form (`src/hooks/useUploadPipeline.ts` reads the parameter). */
export const pipelineHref = (deckId: string) => `/?hoersaal=${encodeURIComponent(deckId)}`;
/** The `?hoersaal=` parameter of a dashboard URL, checked; null = none or malformed. */
export const handoverDeckOf = (search: string): string | null => {
  const id = new URLSearchParams(search).get("hoersaal");
  return isId(id) ? id : null;
};

/** Whether a Uni-Portal file is one the hall can draw. */
export const isPdfMaterial = (fileType: string | null | undefined) => (fileType ?? "").trim().toLowerCase() === "pdf";

export type HallAction = "next" | "prev" | "first" | "last" | "stress" | "unclear" | "fullscreen";

/** A key → what the hall does with it; null leaves it alone: ⌘/Ctrl/Alt chords belong to the browser, Tab to the focus,
 *  Escape to the browser's full screen. A presenter's clicker sends PageDown/PageUp (some send arrows); „!“ and „?“ are
 *  read as the characters they type, so Shift and the keyboard layout do not matter. */
export function hallKeyAction(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): HallAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  switch (e.key) {
    case "ArrowRight": case "ArrowDown": case "PageDown": case " ": return "next";
    case "ArrowLeft": case "ArrowUp": case "PageUp": return "prev";
    case "Home": return "first";
    case "End": return "last";
    case "!": return "stress";
    case "?": return "unclear";
    case "f": case "F": return "fullscreen";
    default: return null;
  }
}

/** A page clamped into 1…count (1 while the count is not known yet). */
export function clampPage(page: number, count: number): number {
  const last = Math.max(1, Math.trunc(count) || 1);
  return Number.isFinite(page) ? Math.min(Math.max(1, Math.trunc(page)), last) : 1;
}

/** Where a flip lands; a mark or the full-screen key keeps the page. */
export function pageAfter(action: HallAction, page: number, count: number): number {
  switch (action) {
    case "next": return clampPage(page + 1, count);
    case "prev": return clampPage(page - 1, count);
    case "first": return 1;
    case "last": return clampPage(count, count);
    default: return clampPage(page, count);
  }
}

const keyOf = (m: { page: number; kind: SlideMarkKind }) => `${m.page}|${m.kind}`;
const kindRank = (k: SlideMarkKind) => MARK_KINDS.indexOf(k);

/** The kinds marked on one page, „!“ first. */
export function kindsOn(marks: readonly SlideMark[], page: number): SlideMarkKind[] {
  return MARK_KINDS.filter((k) => marks.some((m) => m.page === page && m.kind === k));
}

/** The press that flips one page's mark of one kind. */
export function toggleChange(marks: readonly SlideMark[], page: number, kind: SlideMarkKind, at: string): MarkChange {
  return { page, kind, on: !marks.some((m) => m.page === page && m.kind === kind), at };
}

/** The outbox with a press queued: one entry per page and kind, the latest press wins — „an“ then „aus“ made without
 *  network sends only the „aus“. */
export function queueChange(outbox: readonly MarkChange[], change: MarkChange): MarkChange[] {
  return [...outbox.filter((c) => keyOf(c) !== keyOf(change)), change];
}

/** The outbox once the server took `sent`: an entry leaves only while it is the very press that was sent — a newer press
 *  on the same page and kind, made during the request, stays and goes out next. */
export function afterFlush(outbox: readonly MarkChange[], sent: readonly MarkChange[]): MarkChange[] {
  const stamp = (c: MarkChange) => `${keyOf(c)}|${c.on}|${c.at}`;
  const gone = new Set(sent.map(stamp));
  return outbox.filter((c) => !gone.has(stamp(c)));
}

/** The marks as shown: the server's with every queued press applied on top (a queued press is newer than any read), in
 *  page order, „!“ before „?“. */
export function withPending(marks: readonly SlideMark[], outbox: readonly MarkChange[]): SlideMark[] {
  const byKey = new Map(marks.map((m) => [keyOf(m), m]));
  for (const c of outbox) {
    if (!c.on) byKey.delete(keyOf(c));
    else if (!byKey.has(keyOf(c))) byKey.set(keyOf(c), { page: c.page, kind: c.kind, markedAt: c.at });
  }
  return [...byKey.values()].sort((a, b) => a.page - b.page || kindRank(a.kind) - kindRank(b.kind));
}

/** The strip beside the slide: every marked page once, in page order, with its kinds. */
export function markedPages(marks: readonly SlideMark[]): { page: number; kinds: SlideMarkKind[] }[] {
  return [...new Set(marks.map((m) => m.page))].sort((a, b) => a - b).map((page) => ({ page, kinds: kindsOn(marks, page) }));
}

/** The page under a click on the deck rail: `fraction` of the rail's width (0…1) → 1…count. */
export const pageAtFraction = (fraction: number, count: number): number =>
  clampPage(Math.floor(Math.min(Math.max(fraction, 0), 0.9999) * count) + 1, count);

/** How many slides carry each mark — the last slide's recap. */
export const markCounts = (marks: readonly SlideMark[]): Record<SlideMarkKind, number> => ({
  stress: marks.filter((m) => m.kind === "stress").length,
  unclear: marks.filter((m) => m.kind === "unclear").length,
});

const isKind = (v: unknown): v is SlideMarkKind => typeof v === "string" && (MARK_KINDS as readonly string[]).includes(v);
const isStamp = (v: unknown): v is string => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));

/** A stored mark kind the server reads back, or null for anything else. */
export const markKindOf = (v: unknown): SlideMarkKind | null => (isKind(v) ? v : null);

function changeOf(raw: unknown): MarkChange | null {
  if (!raw || typeof raw !== "object") return null;
  const { page, kind, on, at } = raw as Record<string, unknown>;
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > MAX_HALL_PAGE) return null;
  return isKind(kind) && typeof on === "boolean" && isStamp(at) ? { page, kind, on, at } : null;
}

/** A PUT body's presses, checked: 1…MAX_MARK_CHANGES of them on pages 1…MAX_HALL_PAGE with a known kind, a boolean and a
 *  readable time. Anything malformed refuses the whole body (null): nothing half-applied. */
export function parseMarkChanges(raw: unknown): MarkChange[] | null {
  if (!raw || typeof raw !== "object") return null;
  const { changes } = raw as Record<string, unknown>;
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > MAX_MARK_CHANGES) return null;
  const parsed = changes.map(changeOf);
  return parsed.every((c): c is MarkChange => c !== null) ? parsed : null;
}

/** A deck id from a URL segment or a body, checked; null otherwise. */
export const deckIdOf = (v: unknown): string | null => (isId(v) ? v : null);

const OUTBOX_PREFIX = "srs-hall-outbox:";

/** localStorage: the last page shown in this deck (a reload or a laptop waking up resumes there). */
export const hallPageKey = (deckId: string) => `srs-hall-page:${deckId}`;
/** localStorage: the presses on this deck the server has not taken yet. */
export const hallOutboxKey = (deckId: string) => `${OUTBOX_PREFIX}${deckId}`;

/** The deck whose outbox a storage key holds — every hall sends all of them, so a press made without network in one
 *  lecture reaches the server even if that deck is never opened again. */
export const outboxDeckOf = (key: string): string | null => (key.startsWith(OUTBOX_PREFIX) ? deckIdOf(key.slice(OUTBOX_PREFIX.length)) : null);

/** A stored outbox, read entry by entry: a malformed entry is dropped, a malformed store reads as empty. */
export function parseOutbox(raw: string | null): MarkChange[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.map(changeOf).filter((c): c is MarkChange => c !== null).slice(-MAX_MARK_CHANGES) : [];
  } catch {
    return [];
  }
}

/** A stored page, clamped into the deck; a missing or malformed one is page 1. */
export function parseStoredPage(raw: string | null, count: number): number {
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) ? clampPage(n, count) : 1;
}
