/**
 * Where an anchor stands (book §5.2.2; P9b Must 4 and decision b), for `concept-anchor.ts ›
 * locateAnchorOrMiss`: the search order (the cited page, ±1, the rest of the upload), 1–3 whole
 * lines for a short anchor, the levels exact → table_row → skeleton → fuzzy with a page break cut
 * on whole words, and why nothing was found. It reads a page through its views (`pageViews`: its
 * own text and table rows, and its text with a transcript and the transcript's table rows, P9d
 * Must 6), split at the transcript's mark (`concept-page-lines.ts › markIndex`). A quote that
 * writes a bullet marker where the page breaks its line stands there too (`phraseAcrossLines`, P9d
 * Should 3), and [P9e, Could 5] so does one that writes a comma or a semicolon there. [P9h5, SYS10-4] The cited page is
 * searched first and whole — its own text, then its transcript — before any other page (`locateOrdered`).
 *
 * Pure: normalised views in.
 */
import type { AnchorLevel } from "@/lib/concepts/concept-facts";
import type { AnchorHit, AnchorMiss, AnchorMissReason, PageText } from "@/lib/concepts/concept-anchor";
import { editDistance, hasContrastMorpheme, hasPhrase, normalizeDe, signalKey, skeletonOf, skeletonSpans, tokensOf } from "@/lib/concepts/concept-normalize";
import { cellRowHit } from "@/lib/concepts/concept-anchor-cells";
import { markIndex } from "@/lib/concepts/concept-page-lines";

// SECTIONS (grep "^// §"):
//   §1 Views and order · §2 Levels · §3 Page breaks and fuzzy

// §1 Views and order

/** A short anchor spans at most this many whole lines. */
const SHORT_ANCHOR_LINES = 3;
/** fuzzy: the page window is the anchor's length + 3 tokens, ≥ 90 % of its tokens in order. */
const FUZZY_EXTRA_TOKENS = 3;
const FUZZY_SHARE = 0.9;
/** fuzzy: one edit only in tokens this long (never with digits or a contrast morpheme). */
const FUZZY_EDIT_MIN_LEN = 6;
/** A page's text as the matcher reads it: normalised lines, joined, and its tokens; `header`: its
 *  deck or section header line (normalised, `headerLineOf`), where no short anchor is entered. */
export interface View { norm: string; tokens: string[]; lines: string[]; header: string | null }
/** A page as the matcher reads it: its own text (`body`), its text with the transcript (`all`, null
 *  without one; the mark line itself is no text), and its table rows raw and normalised, all aligned
 *  with `tableText.split("\n")`: `rows` its own, `imageRows` [P9d Must 6] the transcript's after the
 *  mark row (`concept-anchor.ts › applyTranscripts`), "" wherever the other holds a row. */
export interface PageViews { body: View; all: View | null; rawRows: string[]; rows: string[]; imageRows: string[] }
/** A page → its views (`pageViews`, cached). */
export type ViewsOf = (p: PageText) => PageViews;

const viewsCache = new WeakMap<PageText, PageViews>();
/** A page as the matcher reads it (`PageViews`), cached per page object. */
export function pageViews(p: PageText): PageViews {
  const cached = viewsCache.get(p);
  if (cached) return cached;
  const raw = (p.text ?? "").split("\n");
  const at = markIndex(raw);
  const rawRows = (p.tableText ?? "").split("\n");
  const rowMark = markIndex(rawRows);
  const head = headerLineOf(raw, p.title);
  const norm = rawRows.map((r, i) => (i === rowMark ? "" : normalizeDe(r)));
  const out: PageViews = {
    body: viewOf(at >= 0 ? raw.slice(0, at) : raw, head), all: at >= 0 ? viewOf([...raw.slice(0, at), ...raw.slice(at + 1)], head) : null,
    rawRows, rows: norm.map((r, i) => (rowMark >= 0 && i > rowMark ? "" : r)), imageRows: norm.map((r, i) => (rowMark >= 0 && i > rowMark ? r : "")),
  };
  viewsCache.set(p, out);
  return out;
}

/** Raw lines as the matcher reads them. */
export function viewOf(raw: readonly string[], header: string | null = null): View {
  const lines = normalizeDe(raw.join("\n"), { keepLines: true }).split("\n").filter(Boolean);
  const norm = lines.join(" ");
  return { norm, tokens: tokensOf(norm), lines, header };
}
/** A page's header line, normalised: its first line when the page names a title that line is not
 *  (the extractor prints the deck or section header above the slide's own title), else null. */
export function headerLineOf(raw: readonly string[], title: string | undefined): string | null {
  const first = raw.find((l) => l.trim());
  return title?.trim() && first && normalizeDe(first) !== normalizeDe(title) ? normalizeDe(first) : null;
}

/**
 * Cited page(s) first, then cited ±1 (same source when cited names one), then the rest. [P9h5, SYS10-4] In two tiers
 * (`tiers`): the cited page(s), which `locateOrdered` searches whole before any other page, then the others in that order;
 * `breaks`: where a page-break match into the first tier may start — a cited page or the page right before one (its first
 * page is reported, as ever: „… und“ ⏎ „der Wurzel aus n“ cited on the second page stays exact on the first).
 * [P9h5b, Must 5] The rest nearest the cited page first (its source's pages by distance, ties in page order; other sources after,
 * as they come), so of several matches the nearest wins: run 11's reader:1 unit „Anteil somatischer und psychischer Faktoren“
 * (cited 30–32, located from p30) anchored group I's label „Somatopsychische Störungen (primär Organerkrankung)“, which the
 * transcripts of p8 and p32 both print — the first in page order took p8 (reader:0's range, ambiguous), not p32.
 */
export function searchOrder(pages: readonly PageText[], cited: { sourceId?: string; page: number }):
  { order: PageText[]; cited: Set<PageText>; tiers: [PageText[], PageText[]]; breaks: PageText[] } {
  const isCited = (p: PageText) => p.page === cited.page && (!cited.sourceId || p.sourceId === cited.sourceId);
  const first = pages.filter(isCited);
  const near = pages.filter((p) => !isCited(p) && Math.abs(p.page - cited.page) === 1 && (!cited.sourceId || p.sourceId === cited.sourceId));
  const far = (p: PageText) => (!cited.sourceId || p.sourceId === cited.sourceId ? Math.abs(p.page - cited.page) : Infinity);
  const rest = pages.filter((p) => !isCited(p) && !near.includes(p)).map((p, i) => ({ p, i, d: far(p) }))
    .sort((a, b) => (a.d === b.d ? a.i - b.i : a.d - b.d)).map((x) => x.p);
  const before = near.filter((p) => first.some((c) => c.sourceId === p.sourceId && c.page === p.page + 1));
  return { order: [...first, ...near, ...rest], cited: new Set(first), tiers: [first, [...near, ...rest]], breaks: [...first, ...before] };
}

/**
 * [P9h5, SYS10-4] The search behind `concept-anchor.ts › locateAnchorOrMiss`, tier by tier (`searchOrder`): the cited page
 * first and whole — its own text and table rows at every level, then its transcript and the transcript's rows (a hit there
 * `fromImage`) — and only then cited ±1 and the rest, their own texts first, then their transcripts (`locateIn` per view).
 * A 1–3-word anchor never leaves a cited page that holds it, in its own text or its transcript: there it is a hit or a miss
 * (`missReason`). Before, every page's own text came before any transcript: run 10's p23 step 8 „Datenanalyse“, a box of
 * the transcribed research process, landed twice (build and repair) on p7's wrapped outline line „DATENANALYSE“ — dropped
 * at verify, so the set kept 9 of its 10 steps, and p7 counted covered at c1 —, run 9's p20 „4 Blutgruppen“ on p25's
 * table label. Outline pages repeat figure labels on any deck (Psychosomatik: 21 picture-body pages).
 */
export function locateOrdered(quoted: string, norm: string, short: boolean, skel: string, pages: readonly PageText[],
  cited: { sourceId?: string; page: number }): AnchorHit | AnchorMiss {
  const { order, cited: citedSet, tiers, breaks } = searchOrder(pages, cited);
  for (const [i, tier] of tiers.entries()) {
    const own = locateIn(quoted, norm, short, skel, tier, pages, citedSet, "body", pageViews, i ? tier : breaks);
    if (own) return own;
    const imaged = tier.filter((p) => pageViews(p).all);
    const read = imaged.length ? locateIn(quoted, norm, short, skel, imaged, pages, citedSet, "all", pageViews) : null;
    if (read) return { ...read, fromImage: true };
    if (!i && short && tier.some((p) => hasPhrase((pageViews(p).all ?? pageViews(p).body).norm, norm))) break;
  }
  return { miss: missReason(norm, short, order, pageViews, citedSet) };
}

type Match = { page: PageText; row?: number; cells?: string };

function pick(level: AnchorLevel, hits: Match[], cited: Set<PageText>): AnchorHit | null {
  if (!hits.length) return null;
  const chosen = hits.length === 1 ? hits[0] : hits.find((h) => cited.has(h.page)) ?? hits[0];
  const ambiguous = hits.length > 1 && !cited.has(chosen.page);
  return { sourceId: chosen.page.sourceId, page: chosen.page.page, level, ...(chosen.row !== undefined ? { row: chosen.row } : {}),
    ...(chosen.cells !== undefined ? { cells: chosen.cells } : {}), ambiguous };
}

/** Sentence punctuation a whole-line comparison ignores at the end („Median,“ = „Median“). */
const LINE_TRAILING = /[\s.,;:!?…]+$/;
/** In-line separators a short anchor may start after (normalised: dashes are „-“). */
const IN_LINE_SEPARATOR = /(?: - |: |; )/g;

/**
 * How often a short anchor stands on a page's lines as 1–3 whole consecutive lines — the first one
 * whole or entered after an in-line separator („Varianz - Streuung: Maß“ holds „Streuung: Maß“ and
 * „Maß“; never the header line's tail, which every header page repeats) — trailing punctuation aside.
 */
function lineRunCount(norm: string, v: Pick<View, "lines" | "header">): number {
  const want = norm.replace(LINE_TRAILING, "");
  if (!want) return 0;
  const lines = v.lines;
  let n = 0;
  lines.forEach((line, i) => {
    const tails = line === v.header ? [] : [...line.matchAll(IN_LINE_SEPARATOR)].map((m) => line.slice((m.index ?? 0) + m[0].length));
    const starts = [line, ...tails];
    for (const start of starts) {
      let acc = "";
      for (let j = i; j < Math.min(lines.length, i + SHORT_ANCHOR_LINES); j++) {
        acc = j === i ? start : `${acc} ${lines[j]}`;
        if (acc.replace(LINE_TRAILING, "") === want) { n++; break; }
        if (acc.length > want.length + 2) break;
      }
    }
  });
  return n;
}

// §2 Levels

/** One search over `order` in one view: the page's own text and table rows (`body`), or its text
 *  with the transcript and the transcript's table rows (`all`, P9d Must 6: a transcribed „a | b“ row
 *  anchors cell-wise; no page break — that is the own text's). `short`: a 1–3-word anchor — unique
 *  on its page, and never taken from another page while the cited page holds it (P9b review: twice
 *  there is `too_short`, inside a line `not_line_aligned`). `breaks` [P9h5]: the pages a page-break
 *  match may start on (`searchOrder`; default `order`). */
export function locateIn(quoted: string, norm: string, short: boolean, skel: string, order: PageText[], pages: readonly PageText[], citedSet: Set<PageText>,
  view: "body" | "all", views: ViewsOf, breaks: readonly PageText[] = order): AnchorHit | null {
  const V = (p: PageText) => (view === "all" ? views(p).all ?? views(p).body : views(p).body);
  const signals = signalKey(norm);
  const faithful = (text: string) => skeletonSpans(text, skel).some((span) => signalKey(span) === signals);
  const own = view === "body";
  const rows = (fits: (row: string) => boolean, among = order) => pick("table_row", rowHits(among, views, fits, own), citedSet);
  const cells = (whole: boolean, among = order) =>
    pick("table_row", among.flatMap((page) => { const c = cellRowHit(quoted, page, whole, !own); return c ? [{ page, ...c }] : []; }), citedSet);
  if (short) {
    const cited = order.filter((p) => citedSet.has(p));
    if (cited.some((p) => lineRunCount(norm, V(p)) > 1)) return null;
    const among = cited.some((p) => hasPhrase(V(p).norm, norm)) ? cited : order;
    return pick("exact", among.filter((p) => lineRunCount(norm, V(p)) === 1).map((page) => ({ page })), citedSet)
      ?? rows((row) => skeletonOf(row) === skel && signalKey(row) === signals, among) ?? cells(true, among);
  }
  const exact = order.filter((p) => hasPhrase(V(p).norm, norm)).map((page) => ({ page }));
  const tokens = tokensOf(norm);
  return pick("exact", exact.length || !own ? exact : straddles(breaks, pages, norm, views), citedSet)
    ?? rows(faithful) ?? cells(false)
    ?? pick("skeleton", order.filter((p) => faithful(V(p).norm)).map((page) => ({ page })), citedSet)
    ?? pick("fuzzy", order.filter((p) => fuzzyIn(tokens, V(p).tokens)).map((page) => ({ page })), citedSet);
}

/** Why no page holds the anchor (`AnchorMissReason`): the cited page's reason when it holds the
 *  anchor, else the upload's; the transcript counts as the page's text. */
export function missReason(norm: string, short: boolean, order: PageText[], views: ViewsOf, citedSet: ReadonlySet<PageText> = new Set()): AnchorMissReason {
  if (!short) return "not_found";
  const all = order.map((p) => ({ p, v: views(p).all ?? views(p).body }));
  const cited = all.filter((x) => citedSet.has(x.p) && hasPhrase(x.v.norm, norm));
  const read = (cited.length ? cited : all).map((x) => x.v);
  if (read.some((v) => lineRunCount(norm, v) > 1)) return "too_short";
  return read.some((v) => hasPhrase(v.norm, norm)) ? "not_line_aligned" : "not_found";
}

/** The first row of each page that fits: its own rows, or (`own` false) the transcript's. */
function rowHits(order: PageText[], views: ViewsOf, fits: (row: string) => boolean, own: boolean): Match[] {
  const out: Match[] = [];
  for (const page of order) {
    const row = (own ? views(page).rows : views(page).imageRows).findIndex((r) => r.length > 0 && fits(r));
    if (row >= 0) out.push({ page, row });
  }
  return out;
}

/** Bullet markers a quote writes where its page breaks a line (normalised: dashes are „-“); [P9e] a comma
 *  or a semicolon, which the page may also print in the line. */
const JOIN_MARK = /(\s(?:-|[•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔])\s|[,;]\s)/;

/**
 * Does a normalised quote stand on the view's lines with a bullet marker („ - “, „ • “) written where
 * the page breaks the line (P9d, Should 3: „Hämatokrit = … im Blut - Männer: 43 bis 49 %“ over the
 * lines „Hämatokrit = … im Blut“ ⏎ „Männer: 43 bis 49 %“)? Every marker stands on a line break,
 * a space may; [P9e, Could 5] a comma or a semicolon stands on a line break or where the line prints
 * it („Männer: 43 bis 49 %, Frauen: 37 bis 45 %“ over two bullet lines). The quote starts and ends on
 * word boundaries. False without a marker.
 */
export function phraseAcrossLines(v: Pick<View, "lines">, q: string): boolean {
  const parts = q.split(JOIN_MARK);
  if (parts.length < 3) return false;
  const esc = (x: string) => x.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ \\n]");
  const joint = (mark: string) => (/^[,;]/.test(mark) ? `(?:\\${mark[0]}[ \\n]|\\n)` : "\\n");
  const hay = v.lines.join("\n"), flat = v.lines.join(" ");
  const re = new RegExp(parts.map((x, i) => (i % 2 ? joint(x) : esc(x))).join(""), "g");
  for (let m = re.exec(hay); m; m = re.exec(hay)) {
    if (phraseAt(flat, m.index, m[0])) return true;
    re.lastIndex = m.index + 1;
  }
  return false;
}

// §3 Page breaks and fuzzy

const ALNUM = /[a-z0-9]/;
/** The needle at `i` of `hay` stands on word boundaries (the rule of `hasPhrase`). */
function phraseAt(hay: string, i: number, needle: string): boolean {
  return (!ALNUM.test(needle[0]) || !ALNUM.test(hay[i - 1] ?? ""))
    && (!ALNUM.test(needle[needle.length - 1]) || !ALNUM.test(hay[i + needle.length] ?? ""));
}

/**
 * An anchor running over a page break (one source): the last whole words of page p + the first
 * whole words of page p+1, and the match must cross the joint — so „Varianz ist …“ is never found
 * in the tail of „… Kovarianz ist“ (P4 review C01).
 */
function straddles(order: readonly PageText[], pages: readonly PageText[], norm: string, views: ViewsOf): Match[] {
  const byKey = new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, p]));
  const words = norm.split(" ").length;
  const out: Match[] = [];
  for (const page of order) {
    const next = byKey.get(`${page.sourceId}|${page.page + 1}`);
    if (!next || words < 2) continue;
    const tail = views(page).body.norm.split(" ").slice(-(words - 1)).join(" ");
    const head = views(next).body.norm.split(" ").slice(0, words - 1).join(" ");
    if (!tail || !head) continue;
    const joined = `${tail} ${head}`;
    for (let i = joined.indexOf(norm); i >= 0; i = joined.indexOf(norm, i + 1)) {
      if (i < tail.length && i + norm.length > tail.length + 1 && phraseAt(joined, i, norm)) { out.push({ page }); break; }
    }
  }
  return out;
}

function fuzzyEq(a: string, p: string): boolean {
  if (a === p) return true;
  if (a.length < FUZZY_EDIT_MIN_LEN || /\d/.test(a) || hasContrastMorpheme(a)) return false;
  return editDistance(a, p, 1) <= 1;
}

/** Anchor tokens in order inside a window of the page tokens (longest common subsequence). */
function fuzzyIn(a: string[], page: string[]): boolean {
  const need = Math.ceil(a.length * FUZZY_SHARE);
  const lead = a.slice(0, a.length - need + 1);
  for (let i = 0; i < page.length; i++) {
    if (!lead.some((t) => fuzzyEq(t, page[i]))) continue;
    const win = page.slice(i, i + a.length + FUZZY_EXTRA_TOKENS);
    let prev = new Array<number>(win.length + 1).fill(0);
    for (const t of a) {
      const cur = [0];
      for (let j = 1; j <= win.length; j++) cur.push(fuzzyEq(t, win[j - 1]) ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]));
      prev = cur;
    }
    if (prev[win.length] >= need) return true;
  }
  return false;
}
