/**
 * The Reader join's upload-wide passes (P9b; book §5.2.5 „Reader“), after `concept-reader-join.ts ›
 * reduceReader` merged the parts' units: Kern within the upload's cap by the Readers' ranks over the
 * whole upload (`kernRanks`), the pages that repeat a skipped page (`repeatSkips`) and the page
 * ranges no part read (`uncoveredRanges`). Split from the join at P9b (its size cap). [P9e] Also the
 * trusted skips (`trustedSkips`), a unit's emphasis (`emphasisOf`: its name as whole words, never in
 * the running header nor on a skipped page) and the units two parts named twice (`sameReaderUnit`). [P9h5] The quotes on the
 * pages (`findQuote`, moved from the join along its size cap; [P9h5 review] with its ARGUMENT and EMPHASIS parsers, `argumentStep`,
 * `emphasisQuotes`) and, X5, the units of two parts that are one concept under two names or anchored on one quote (`termTwinOf`,
 * `concept-twin-names.ts › sameTermNames`).
 *
 * Pure: no I/O.
 */
import type { Tier } from "@/lib/concepts/concept-facts";
import { PREREQUISITE_MIN, TWO_Q_CAP, type Rank } from "@/lib/concepts/concept-ladder";
import { contentTokens, hasPhrase, normalizeDe } from "@/lib/concepts/concept-normalize";
import { outlineLineOf, runningHeadersOf } from "@/lib/concepts/concept-fact-content";
import { ANCHOR_MAX_WORDS, locateAnchor } from "@/lib/concepts/concept-anchor";
import { sameTermNames } from "@/lib/concepts/concept-twin-names";
import { unquote } from "@/lib/concepts/concept-blocks";
import { fieldText, intsIn, type KnowledgePage, type PageIndex, type PageRef, type ReaderPart } from "@/lib/concepts/concept-knowledge";
import type { ArgumentStep } from "@/lib/concepts/concept-reader-join";

// SECTIONS (grep "^// §"):
//   §1 Kern within the cap · §2 Repeated pages · §3 Unread pages · §4 Trusted skips, emphasis, twice-named units · §5 Quotes ·
//   §6 One concept in two parts (P9h5)

// §1 Kern within the cap

/** A joined unit as the Kern ranking reads it: proposed as Kern, its best place among a part's
 *  candidates (0 = a part's first; not proposed: Infinity), tier, TRICKY, the units it depends on. */
export interface KernUnit { kern: boolean; kernAt: number; tier: Tier; tricky: boolean; deps: readonly number[] }

/**
 * Kern within the upload's cap (book §5.2.3 with P3b erratum 1, P4 review C05, decision H): only
 * units the Reader proposed as Kern — never a likely repeat —, ranked over the whole upload by the
 * Readers' candidate ranks (P9b: no longer one per topic, which merged topics distorted): each
 * part's first candidate before any part's second (P6b: a split read's later part competes, every
 * part's thesis stays a candidate); equal ranks of different parts by the emphasis code measured,
 * then the higher tier, then the earlier part. Code keeps the cap; a candidate beyond it stays a
 * concept with facts. A slot still free goes to a non-T3 unit at least `PREREQUISITE_MIN` chosen
 * Kern depend on (a prerequisite the Reader ranked below Kern); a unit the Reader did not propose
 * never takes a place otherwise. TRICKY gives two first questions to at most `TWO_Q_CAP` Kern.
 * Every other unit: T1/T2 → B, T3 → C (a likely repeat stays C or B).
 */
export function kernRanks(units: readonly KernUnit[], sameAs: readonly (string | null)[], emphasis: readonly number[], kernCap: number): { rank: Rank; cycleSize: 1 | 2 }[] {
  const cap = Math.max(1, Math.floor(kernCap));
  const tierOrder = (a: Tier, b: Tier) => (a < b ? -1 : a > b ? 1 : 0);
  const candidates = units.map((_, i) => i).filter((i) => units[i].kern && !sameAs[i])
    .sort((a, b) => units[a].kernAt - units[b].kernAt || emphasis[b] - emphasis[a] || tierOrder(units[a].tier, units[b].tier) || a - b);
  const chosen = new Set<number>(candidates.slice(0, cap));
  while (chosen.size < cap) {
    let best = -1, bestCount = PREREQUISITE_MIN - 1;
    units.forEach((u, i) => {
      if (chosen.has(i) || sameAs[i] || u.tier === "T3") return;
      const count = [...chosen].filter((k) => units[k].deps.includes(i)).length;
      if (count > bestCount) { best = i; bestCount = count; }
    });
    if (best < 0) break;
    chosen.add(best);
  }
  let twoQ = 0;
  return units.map((u, i) => {
    if (!chosen.has(i)) return { rank: u.tier === "T3" ? "C" : "B", cycleSize: 1 };
    const two = u.tricky && twoQ < TWO_Q_CAP;
    if (two) twoQ++;
    return { rank: "A", cycleSize: two ? 2 : 1 };
  });
}

// §2 Repeated pages

/** A skipped page and why (`ReaderJoin.skips`). */
export interface PageSkip { sourceId: string; page: number; reason: string }
/** A page repeats a skipped page only when their normalised texts are equal and carry at least
 *  this many words — a running header alone never makes two pages equal (P9b). */
export const REPEAT_SKIP_MIN_WORDS = 12;

/**
 * Pages that repeat a skipped page (P9b): the same normalised title, text and tables, with at least
 * `REPEAT_SKIP_MIN_WORDS` words — the outline or the terms slide shown again at the end, which the
 * part that read it did not skip. Each is skipped as „Wiederholung von S. n“ (warned). [P9d,
 * Should 8] A title the text already holds counts once, so a running header and a title shared by
 * a run of slides never reach the minimum twice; and a picture-body page is never a repeat by its
 * text layer — what it says stands in its picture (its transcript, which the transcriber may or
 * may not have written by the join), not in its header and title.
 */
export function repeatSkips(pages: readonly KnowledgePage[], skips: PageSkip[], warnings: string[]): PageSkip[] {
  const textOf = (p: KnowledgePage): string => {
    const body = normalizeDe(`${p.text}\n${p.tableText}`), title = normalizeDe(p.title);
    const t = !title || ` ${body} `.includes(` ${title} `) ? body : `${title} ${body}`;
    return t.split(/\s+/).filter(Boolean).length >= REPEAT_SKIP_MIN_WORDS ? t : "";
  };
  const isSkipped = (p: KnowledgePage) => skips.some((s) => s.sourceId === p.sourceId && s.page === p.page);
  const skipped = new Map<string, KnowledgePage>();
  for (const p of pages) {
    const t = isSkipped(p) ? textOf(p) : "";
    if (t && !skipped.has(t)) skipped.set(t, p);
  }
  const out: PageSkip[] = [];
  for (const p of pages) {
    const first = isSkipped(p) || p.pictureBody ? undefined : skipped.get(textOf(p));
    if (!first) continue;
    out.push({ sourceId: p.sourceId, page: p.page, reason: `Wiederholung von S. ${first.page}` });
    warnings.push(`S. ${p.page} skipped: it repeats the skipped S. ${first.page}`);
  }
  return out;
}

// §3 Unread pages

/** A page range no part read (`ReaderJoin.uncovered`). */
export interface PageRange { sourceId: string; from: number; to: number }
/** Page ranges of every source no successful part read (a failed part, a short LAST_PAGE_READ). */
export function uncoveredRanges(parts: readonly ReaderPart[], idx: PageIndex): PageRange[] {
  const out: PageRange[] = [];
  const sources = [...new Set([...parts.map((p) => p.sourceId), ...idx.sources])];
  for (const sourceId of sources) {
    const count = Math.max(idx.count(sourceId), ...parts.filter((p) => p.sourceId === sourceId).map((p) => p.pages[1]));
    const read = new Set<number>();
    for (const p of parts) {
      if (p.sourceId !== sourceId || !p.reply) continue;
      const last = p.reply.lastPageRead;
      const end = last != null && last >= p.pages[0] && last < p.pages[1] - 1 ? last : p.pages[1];
      for (let n = p.pages[0]; n <= end; n++) read.add(n);
    }
    let start: number | null = null;
    for (let n = 1; n <= count + 1; n++) {
      const missing = n <= count && !read.has(n);
      if (missing && start === null) start = n;
      if (!missing && start !== null) { out.push({ sourceId, from: start, to: n - 1 }); start = null; }
    }
  }
  return out;
}

// §4 Trusted skips, emphasis, twice-named units

/** A Reader SKIP is trusted only on a page with fewer words than this … */
export const SKIP_MAX_WORDS = 80;
/** … or whose title says it holds no content. */
export const SKIP_TITLE_RE = /gliederung|agenda|inhalt|literatur|quellen|danke|fragen|organisatorisch|termine/i;
/** A summary page (emphasis +1 for a unit named on it). */
export const SUMMARY_PAGE_RE = /zusammenfassung|fazit|take[- ]home|merke|key points|summary|wiederholung/i;

/** SKIP entries `S. 1: Titelfolie; S. 2–3: Agenda` (or bullet lines) → pages with reasons. */
function skipEntries(raw: string): { pages: number[]; reason: string }[] {
  if (!fieldText(raw)) return [];
  return raw.split(/[;\n]/).map((part) => {
    const m = /^\s*[-*•]?\s*(?:S\.|p\.|Seite|page)?\s*(\d+)(?:\s*[–-]\s*(\d+))?\s*[:(]?\s*(.*?)\)?\s*$/i.exec(part);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] ? Math.max(from, Number(m[2])) : from;
    return { pages: Array.from({ length: Math.min(to - from + 1, 200) }, (_, i) => from + i), reason: m[3].trim() };
  }).filter((e): e is { pages: number[]; reason: string } => e !== null);
}

/** The parts' SKIP entries code trusts — a near-empty or agenda-like page (`SKIP_MAX_WORDS`, `SKIP_TITLE_RE`;
 *  any other warned) — then the pages that repeat a skipped page (`repeatSkips`). */
export function trustedSkips(parts: readonly ReaderPart[], pages: readonly KnowledgePage[], idx: PageIndex, warnings: string[]): PageSkip[] {
  const skips: PageSkip[] = [];
  for (const part of parts) {
    for (const e of skipEntries(part.reply?.map?.skip ?? "")) {
      for (const n of e.pages) {
        const p = idx.get(part.sourceId, n);
        if (!p) continue;
        if (p.words < SKIP_MAX_WORDS || SKIP_TITLE_RE.test(p.title)) {
          if (!skips.some((s) => s.sourceId === part.sourceId && s.page === n)) skips.push({ sourceId: part.sourceId, page: n, reason: e.reason });
        } else warnings.push(`${part.key}: SKIP S. ${n} not trusted (${p.words} words)`);
      }
    }
  }
  return [...skips, ...repeatSkips(pages, skips, warnings)];
}

/** Endings a unit's name may print with on a slide („Anämie“ as „Anämien“, „Lymphom“ as „Lymphome“): a name of
 *  ≥ `NAME_INFLECTS_FROM` letters only, so „ALL“ never reads „alle“. */
const NAME_ENDINGS = ["n", "en", "e", "s", "es"];
const NAME_INFLECTS_FROM = 5;
/** Does the normalised `hay` print the unit name `needle` as whole words, an ending aside (`NAME_ENDINGS`)? */
export const namesUnit = (hay: string, needle: string): boolean =>
  hasPhrase(hay, needle) || (needle.length >= NAME_INFLECTS_FROM && NAME_ENDINGS.some((e) => hasPhrase(hay, needle + e)));

/** A page as the emphasis reads it: its text without the running header, its title unless the header gives it. */
export interface EmphasisPage { text: string; title: string; summary: boolean }
/**
 * [P9e, Must 2d] The pages a unit's name may earn emphasis on: every page the Reader did not skip (`skips`),
 * its text without its running header line (`concept-fact-content.ts › runningHeadersOf`) and its title
 * unless the header gives it (the header itself or its last segment: „Bluterkrankungen“ on the section's
 * overview), normalised; `summary` for a summary page.
 */
export function emphasisPages(pages: readonly KnowledgePage[], skips: readonly PageSkip[]): EmphasisPage[] {
  const headers = runningHeadersOf(pages);
  return pages.filter((p) => !skips.some((s) => s.sourceId === p.sourceId && s.page === p.page)).map((p) => {
    const lines = p.text.split("\n");
    const head = normalizeDe(lines[0] ?? "").replace(/\s+/g, " ").trim();
    const header = headers.has(head) ? head : "";
    const title = normalizeDe(p.title).replace(/\s+/g, " ").trim();
    const fromHeader = !!header && (title === header || header.split(/\s-\s/).map((x) => x.trim()).includes(title));
    return {
      text: normalizeDe(`${fromHeader ? "" : p.title}\n${(header ? lines.slice(1) : lines).join("\n")}`), title: fromHeader ? "" : title,
      summary: SUMMARY_PAGE_RE.test(p.title) || SUMMARY_PAGE_RE.test(lines[header ? 1 : 0] ?? ""),
    };
  });
}

/**
 * A unit's emphasis (0–5): +1 an EMPHASIS quote code found (`quoted`), and — its name as whole words only
 * (`namesUnit`: never „all“ inside „allergien“), on the pages `emphasisPages` keeps — +1 on ≥ 3 pages,
 * +1 in a title, +1 on a summary page, +1 in his note or an exam hint (`hinted`, or the name in `note`
 * or a hint quote). [P9e, Must 2d] The
 * running header and the Reader's skipped pages earn nothing: „Bluterkrankungen“ (every disease slide's
 * header, the overview's title) and „ALL“ (inside „Allergien“) took points they had not.
 */
export function emphasisOf(needle: string, pages: readonly EmphasisPage[], o: { quoted: boolean; hinted: boolean; note: string; hintQuotes: readonly string[] }): number {
  let score = Number(o.quoted);
  if (needle.length >= 3) {
    const on = pages.filter((x) => namesUnit(x.text, needle));
    if (on.length >= 3) score++;
    if (on.some((x) => namesUnit(x.title, needle))) score++;
    if (on.some((x) => x.summary)) score++;
  }
  if (o.hinted || (needle.length >= 3 && (namesUnit(o.note, needle) || o.hintQuotes.some((q) => namesUnit(normalizeDe(q), needle))))) score++;
  return Math.min(5, score);
}

/** Bracket words that tell two variants of one concept apart, never an alias of it (normalised). */
const DISCRIMINATORS: ReadonlySet<string> = new Set([
  "abhaengig", "abhaengige", "abhaengigen", "unabhaengig", "unabhaengige", "unabhaengigen", "gepaart", "gepaarte", "ungepaart", "ungepaarte",
  "verbunden", "verbundene", "unverbunden", "unverbundene", "einseitig", "zweiseitig", "parametrisch", "nonparametrisch", "nichtparametrisch",
  "dependent", "independent", "paired", "unpaired", "one-tailed", "two-tailed", "parametric", "nonparametric",
]);
/** An alias-like bracket (review P9E-COR-4): an abbreviation („(SD)“, „(ANOVA)“) or one word that is no
 *  discriminator („(Blutarmut)“, „(Überblick)“) — never a qualifier of two words or more („(abhängige
 *  Stichproben)“), never „(abhängig)“. */
const aliasBracket = (inner: string): boolean => {
  const words = inner.trim().split(/\s+/).filter(Boolean);
  return words.length === 1 && /^\p{L}[\p{L}\d-]*$/u.test(words[0]) && !DISCRIMINATORS.has(normalizeDe(words[0]));
};
/** The keys one Reader unit name answers to (`key`: the join's `unitNameKey`): its own, without its
 *  alias-like brackets (`aliasBracket`), and the part after a dash or colon lead-in. */
const nameKeys = (name: string, key: (n: string) => string) => {
  const stripped = name.replace(/\(([^)]*)\)|\[([^\]]*)\]/g, (all: string, a?: string, b?: string) => (aliasBracket(a ?? b ?? "") ? " " : all));
  return { own: key(name), bare: key(stripped), tail: key(stripped.split(/\s[-–—]\s|:\s/).pop() ?? "") };
};
/** [P9e, review P9E-COR-4] The plain names (their `bare` key) two or more bracketed variants of an upload's
 *  Reader units share („Korrelation (Pearson)“, „Korrelation (Spearman)“): no variant of them joins the plain
 *  unit, so no merge chains through a widened range. */
export function crowdedNames(names: readonly string[], key: (n: string) => string): Set<string> {
  const variants = new Map<string, Set<string>>();
  for (const n of names) { const k = nameKeys(n, key); if (k.own && k.bare && k.own !== k.bare) variants.set(k.bare, (variants.get(k.bare) ?? new Set()).add(k.own)); }
  return new Set([...variants].filter(([, v]) => v.size >= 2).map(([bare]) => bare));
}
/**
 * [P9e, FID-1] Do two Reader units name one concept on overlapping or adjacent pages of one source? The
 * same name, one name the other without its alias-like brackets („Anämien (Blutarmut)“ = „Anämien“,
 * „Streuungsmaße (Überblick)“ = „Streuungsmaße“), or one name the other's topic after a dash or colon
 * lead-in („Blutgruppen – das AB0-System“ = „AB0-System“). A qualifier of two words or more or a
 * discriminator („t-Test (abhängige Stichproben)“ beside „t-Test“) keeps two units, and so does every
 * variant of a plain name with two bracketed variants in the upload (`crowded`, from `crowdedNames`).
 * `plain`: which of the two names is the plain one the join keeps.
 */
export function sameReaderUnit(
  a: { name: string; sourceId: string; pageFrom: number | null; pageTo: number | null }, b: typeof a, key: (n: string) => string,
  crowded: ReadonlySet<string> = new Set(),
): { plain: "a" | "b" } | null {
  if (a.sourceId !== b.sourceId || a.pageFrom === null || b.pageFrom === null) return null;
  const aTo = a.pageTo ?? a.pageFrom, bTo = b.pageTo ?? b.pageFrom;
  if (b.pageFrom - aTo > 1 || a.pageFrom - bTo > 1) return null;
  const ka = nameKeys(a.name, key), kb = nameKeys(b.name, key);
  if (!ka.own || !kb.own) return null;
  if (ka.own === kb.own) return { plain: "a" };
  const plainOf = (x: typeof ka, y: typeof ka) => (x.own === y.bare && y.own !== y.bare && !crowded.has(y.bare)) || (x.own === y.tail && y.tail !== y.bare);
  return plainOf(ka, kb) ? { plain: "a" } : plainOf(kb, ka) ? { plain: "b" } : null;
}

// §5 Quotes

/** Where a short quote (an EMPHASIS cue, a HINT sentence) stands: its normalised text on word
 *  boundaries on the cited page, then ±1, then any page of the upload; null when it is nowhere. [P9h5] Moved here from
 *  `concept-reader-join.ts` along its size cap (its one reader: `concept-reader-join.ts › reduceReader`). */
export function findQuote(quote: string, pages: readonly KnowledgePage[], cited: PageRef | null): PageRef | null {
  const q = normalizeDe(unquote(quote));
  if (q.length < 3) return null;
  const on = (p: KnowledgePage) => hasPhrase(normalizeDe(`${p.text}\n${p.tableText}`), q);
  const order = cited
    ? [...pages.filter((p) => p.sourceId === cited.sourceId && Math.abs(p.page - cited.page) <= 1)
      .sort((a, b) => Math.abs(a.page - cited.page) - Math.abs(b.page - cited.page)), ...pages]
    : pages;
  const hit = order.find(on);
  return hit ? { sourceId: hit.sourceId, page: hit.page } : null;
}

/** One ARGUMENT bullet: `- <step>: <sentence> [S. n, m]`. */
export function argumentStep(line: string): ArgumentStep | null {
  const l = line.replace(/^\s*[-*•]\s*/, "").trim();
  if (!l || l === "-") return null;
  const refs = /\[\s*(?:S\.|p\.|Seite|page)?\s*([\d,\s–-]+)\]\s*$/i.exec(l);
  const body = refs ? l.slice(0, refs.index).trim() : l;
  const m = /^([^:]{1,40}):\s*([\s\S]+)$/.exec(body);
  return { step: m ? m[1].trim().toLowerCase() : "", text: (m ? m[2] : body).trim(), pages: refs ? intsIn(refs[1]) : [] };
}

/** EMPHASIS `S. 13: „klausurrelevant“; S. 20: „merken“` → cited page + quote pairs. */
export function emphasisQuotes(raw: string): { page: number | null; quote: string }[] {
  if (!fieldText(raw)) return [];
  return raw.split(/[;\n]/).map((part) => {
    const m = /^\s*[-*•]?\s*(?:S\.|p\.|Seite|page)?\s*(\d+)?\s*:?\s*(.*)$/i.exec(part);
    return { page: m?.[1] ? Number(m[1]) : null, quote: unquote((m?.[2] ?? part).trim()) };
  }).filter((q) => q.quote.length > 0 && q.quote !== "-");
}

// §6 One concept in two parts (P9h5)

/** An ANCHOR the twin join reads holds at least this many content words: a two-word heading pins no concept. */
export const TWIN_ANCHOR_WORDS = 3;
/** A joined unit as the twin join reads it (`concept-reader-join.ts`' draft unit): the parts that named it, its name, ANCHOR, place. */
export interface TwinCandidate { parts: ReadonlySet<string>; name: string; anchor: string; sourceId: string; pageFrom: number | null }
/** What `termTwinOf` reads beside the units: the pages, the trusted skips (`sourceId|page`), the join's name key, its warnings, and
 *  each ANCHOR once located (`anchorOf`). */
export interface TwinContext {
  pages: readonly KnowledgePage[]; skipped: ReadonlySet<string>; nameKey: (n: string) => string; warnings: string[];
  anchors: Map<string, TwinAnchor | null>;
}
/** An ANCHOR as the twin join reads it: its normalised quote, the page it locates on (`sourceId|page`, null on none), that page's
 *  lines holding it, and `overview` when it locates on an outline line or a trusted-skip page. */
interface TwinAnchor { quote: string; page: string | null; lines: string[]; overview: boolean }

/** The context of one join's twin test: the parts' trusted skips (`trustedSkips` with a throwaway warning list — the join warns
 *  of them once, where it computes them itself). */
export function twinContext(parts: readonly ReaderPart[], pages: readonly KnowledgePage[], idx: PageIndex, nameKey: (n: string) => string, warnings: string[]): TwinContext {
  return { pages, skipped: new Set(trustedSkips(parts, pages, idx, []).map((s) => `${s.sourceId}|${s.page}`)), nameKey, warnings, anchors: new Map() };
}

/** A unit's ANCHOR for the twin test (`TwinAnchor`), located as the join locates it (its first `ANCHOR_MAX_WORDS` words from its
 *  first cited page); null below `TWIN_ANCHOR_WORDS` content words. Never an overview line: an anchor on an outline line of its page
 *  (`concept-fact-content.ts › outlineLineOf`) or on a trusted-skip page is `overview`. */
function anchorOf(u: Omit<TwinCandidate, "parts">, ctx: TwinContext): TwinAnchor | null {
  const raw = unquote(u.anchor), quote = normalizeDe(raw).replace(/\s+/g, " ").trim();
  if (contentTokens(quote).filter((t) => /[a-z]/.test(t)).length < TWIN_ANCHOR_WORDS) return null;
  const memo = `${u.sourceId}|${u.pageFrom ?? 1}|${quote}`;
  const known = ctx.anchors.get(memo);
  if (known !== undefined) return known;
  const hit = locateAnchor(raw.trim().split(/\s+/).slice(0, ANCHOR_MAX_WORDS).join(" "), ctx.pages, { sourceId: u.sourceId, page: u.pageFrom ?? 1 });
  const p = hit ? ctx.pages.find((x) => x.sourceId === hit.sourceId && x.page === hit.page) : undefined;
  const out: TwinAnchor = !hit || !p ? { quote, page: null, lines: [], overview: false } : {
    quote, page: `${p.sourceId}|${p.page}`, lines: `${p.text}\n${p.tableText}`.split("\n").filter((l) => hasPhrase(normalizeDe(l), quote)),
    overview: ctx.skipped.has(`${p.sourceId}|${p.page}`) || outlineLineOf({ subject: u.name, value: "", anchor: raw }, p) !== null,
  };
  ctx.anchors.set(memo, out);
  return out;
}

/**
 * [P9h5, X5] Which joined unit of ANOTHER Reader part is the unit `u` under another name (index, or -1)? Its name and the unit's are two
 * names of one term (`concept-twin-names.ts › sameTermNames`: run 11's „DSM-5-System“, reader:0 p25, and „DSM-5“, reader:1 p25–27), or
 * their ANCHOR quotes (≥ `TWIN_ANCHOR_WORDS` content words) are equal once normalised or locate on one line of one page — never an
 * overview line (`anchorOf`): run 11's recap figure p8 = p32 under „Störungsspektrum der Psychosomatik“ (reader:0) and „Anteil
 * somatischer und psychischer Faktoren“ (reader:1's Kern), both anchored „Somatopsychische Störungen (primär Organerkrankung)“. Two
 * units of one part are never one (the Reader told them apart); a shared stem or containment joins nothing („Konversionsmodell“ /
 * „Konversionsmodell nach Thure von Uexküll“: other anchors). The join warns of each and then joins as by name (`concept-reader-join.ts ›
 * reduceReader`: the Kern's, else the stronger place's name and place; far apart, one place, the other's pages may end in no unit).
 */
export function termTwinOf(units: readonly TwinCandidate[], u: Omit<TwinCandidate, "parts"> & { part: string }, ctx: TwinContext): number {
  const byName = (x: TwinCandidate) => sameTermNames(x.name, u.name, ctx.nameKey);
  const byAnchor = (x: TwinCandidate) => {
    const a = anchorOf(x, ctx), b = anchorOf(u, ctx);
    return !!a && !!b && !a.overview && !b.overview && (a.quote === b.quote || (!!a.page && a.page === b.page && a.lines.some((l) => b.lines.includes(l))));
  };
  const at = units.findIndex((x) => !x.parts.has(u.part) && (byName(x) || byAnchor(x)));
  if (at >= 0) ctx.warnings.push(`unit ${u.name} (${u.part}) joins ${units[at].name}: one concept (${byName(units[at]) ? "one term" : "one anchor"})`);
  return at;
}
