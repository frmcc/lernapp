/**
 * [P9h6, run-13 S3 = knowledge-K13-1] The lines a page's builders left unwritten (its open lines) and the gap call that names
 * them. The slide coverage (`concept-knowledge.ts › computeCoverage`) counts a page with one kept fact as covered, so a line its
 * builder skipped never reached a gap call and nothing named it. Run 13 (Statistik I, P9h5): p26's „→ Keine echten Zahlen –
 * keine Rechenoperationen möglich ⏎ QUALITATIV“ and „QUANTITATIV ⏎ → Echte Zahlen – Rechenoperationen möglich“ (E13, MAJOR:
 * precision:0 wrote 8 facts in a room of 16 and neither), p25's „Variablen lassen sich unterscheiden ⏎ § nach der Art …“ (E10)
 * and „… das zentrale Anliegen der Psychologie“, p17's „Der statistische Trick …“ and „… die sehr geringe Basisrate der
 * Erkrankung ignoriert“ (E3's interpretation; construct:0 filed Basisrate EMPTY), p28's „oder beschreibt das interessierende
 * Merkmal ⏎ → Abhängige Variable (AV)“ (K13-5's unwritten AV half). Run 10 (P9h4) left the same lines unwritten (RND10-2).
 *
 * Open lines (`openLinesOf`): a page's own text layer (before `concept-anchor.ts › IMAGE_TEXT_MARK`; a picture body has none to
 * read) as one token stream across its line breaks; every token inside an occurrence of a kept text anchor is covered; the
 * uncovered tokens of the body lines form runs over consecutive lines, and a run of ≥ `OPEN_LINE_WORDS` content words is an open
 * line — unless it is a heading over covered items. The title (and the header the extractor prints above it), the source's
 * running lines, source lines and page-number lines are no body; [P9h6 review FID-1] nor are citation lines (`citationLine`), and a
 * quotation that is whole and attributed (a motto) is no open line. The gap plan (`gapPlanOf`) keeps P9g's revert: the uncovered
 * pages take the first calls with their room; the open-line pages get ONE call of their own after them, only while a call is
 * left (a deviation from the scope's „asks for them first“, kept for the orchestrator: ORCHESTRATOR-NOTES „Errata from P9h6 part A“,
 * its review fix round, OPEN). Pure: no I/O. `concept-knowledge.ts › computeCoverage` and the measure
 * (`scripts/concept-team-silent.ts › silentOf`) read it through `openLinesIn`.
 */
import type { KnowledgePage, PageRef } from "@/lib/concepts/concept-knowledge";
import { ownText } from "@/lib/concepts/concept-anchor";
import { BULLET, isSourceLine, runningLinesOf } from "@/lib/concepts/concept-page-model";
import { contentTokens, normalizeDe, skeletonOf, tokensOf } from "@/lib/concepts/concept-normalize";
import { COUNT_WORDS } from "@/lib/concepts/concept-set-cue-words";
import { isCapNote } from "@/lib/concepts/concept-settle";

// SECTIONS (grep "^// §"):
//   §1 Open lines · §2 The upload's open lines · §3 The gap plan

// §1 Open lines

/**
 * [P9h6, run-13 S3] An uncovered run is an open line from this many content words on (`concept-normalize.ts › contentTokens`,
 * the count words of `concept-set-cue-words.ts › COUNT_WORDS` aside). Run 13: p17's „Stattdessen präsentiert man diesen Effekt
 * als“ before the relative-risk anchor holds 3 (a lead-in of a written fact), p26's „→ Keine echten Zahlen – keine
 * Rechenoperationen möglich ⏎ QUALITATIV“ 6; p28's „→ Unabhängige Variable (UV)“ (3) under its written definition is no line.
 */
export const OPEN_LINE_WORDS = 4;

/** A page as the open lines read it: its text (a transcript below the mark is left out), title and picture-body flag. */
export type OpenLinePage = Pick<KnowledgePage, "sourceId" | "page" | "text" | "title"> & { pictureBody?: boolean };
/** A fact as the open lines read it (`concept-settle-coverage.ts › CoverageFact`, a preview fact): kept as the coverage keeps it
 *  (`keptFact`), its anchor and where code found it (`anchorKind`). */
export interface OpenLineFact { sourceId: string; page: number; status: string; teachable: boolean; note?: string | null; anchor?: string | null; anchorKind?: string | null }
/** One page's open lines, as printed. */
export interface PageOpenLines { sourceId: string; page: number; lines: string[] }
/** A gap call's page; [P9h6] a page of the open-line call carries its open lines (`gapPlanOf`). */
export type GapPage = PageRef & { lines?: string[] };

/** A line's key as `concept-page-model.ts › runningLinesOf` keys it: spacing folded, lower case. */
const lineKey = (line: string) => line.replace(/\s+/g, " ").trim().toLowerCase();
/** A line printing only a page or slide number („12“, „Seite 3“, „4 / 29“). */
const PAGE_NUMBER = /^(?:(?:seite|page|folie|slide|s\.)\s*)?\d{1,4}(?:\s*(?:\/|von|of)\s*\d{1,4})?$/i;
/** An arrow as slides print it (`concept-normalize.ts › normalizeDe` reads them as „->“, „=>“, never a token). */
const ARROW = /[→➔➜⟶↦⇒⟹]|-{1,2}>|={1,2}>/;
/** The title is found among the page's first lines only (the extractor prints a header, then the title). */
const TITLE_LINES = 3;
/** A year a citation names (1800–2099). */
const YEAR = /(?<!\d)(?:1[89]|20)\d{2}(?!\d)/;
/**
 * [P9h6 review FID-1] A line that only cites: an attribution in brackets with a year, a publisher or „et al.“ („(Edward Weiss & O.
 * Spurgeon English, 1943)“, „(Michael von Rad, Psychosomatische Medizin, Thieme Verlag 1997)“), a footnote mark before a year („*:
 * Plass D et al. (2014) …“), a journal's volume and pages („Dtsch Arztebl 111:629 – 638“), a publisher, „Hrsg.“, a DOI or an ISBN beside
 * a year, a literature heading („Literatur:“). Psychosomatik's p5 attributions and p42's two references (run 11) were open lines of a
 * gap call; none is examinable content. A study named as content is none of these („Anscombe (1973) zeigte …“, „Müller et al. (2010)
 * zeigten …“: „et al.“ alone cites nothing).
 */
export function citationLine(line: string): boolean {
  const t = line.replace(/^[-–•·]\s*/, "").trim();
  return (/^\(.*\)$/.test(t) && (YEAR.test(t) || /\b(?:verlag|hrsg|et al)\b/i.test(t)))
    || /(?<![\d.:])\d{1,4}\s*:\s*\d{1,5}\s*[–-]\s*\d{1,5}(?![\d:])/.test(t) || (/^\*+\s*:/.test(t) && YEAR.test(t))
    || (/\b(?:verlag|hrsg|doi|isbn)\b/i.test(t) && YEAR.test(t)) || /^(?:literatur|references?|bibliography)\b/i.test(t);
}
/** An opening and a closing quotation mark (a run that is one quotation opens and closes with them). */
const OPEN_QUOTE = /^[„“"»‚‘]/u, CLOSE_QUOTE = /[“”"«‘’][.!?…]*$/u;

/** A printed word: where it stands on its line, its tokens (normalised word by word, as the anchors are), which are content
 *  words, and which an anchor covers. A word without a token (a bullet glyph, an arrow, a dash) is neither. */
interface Word { start: number; end: number; toks: string[]; content: boolean[]; covered: boolean[] }

const printedWords = (line: string): Word[] => [...line.matchAll(/\S+/g)].map((m) => {
  const toks = tokensOf(normalizeDe(m[0]));
  return { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, toks, content: toks.map((t) => !(t in COUNT_WORDS) && contentTokens(t).length > 0), covered: toks.map(() => false) };
});

/** An anchor's tokens word by word, so a range („7 bis 11“) or a sum („20 Prozent“) reads as on the page. */
const anchorTokens = (anchor: string): string[] => anchor.split(/\s+/).flatMap((w) => tokensOf(normalizeDe(w)));

/**
 * Marks the tokens every occurrence of `anchor` covers in the page's token stream (`toks`, every line of its text layer): its
 * tokens in a row; else — a word the anchor writes whole where the slide breaks it over a line („Merkmals-“ ⏎ „ausprägungen“)
 * — its letters and digits (`skeletonOf`) on token edges.
 */
function markAnchor(toks: readonly string[], anchor: string, covered: boolean[]): void {
  const want = anchorTokens(anchor);
  if (!want.length) return;
  let found = false;
  for (let i = 0; i + want.length <= toks.length; i++) {
    if (!want.every((t, j) => toks[i + j] === t)) continue;
    found = true;
    for (let j = 0; j < want.length; j++) covered[i + j] = true;
  }
  const skeleton = want.map(skeletonOf).join("");
  if (found || !skeleton) return;
  const starts: number[] = [], ends: number[] = [];
  let flat = "";
  for (const t of toks) { starts.push(flat.length); flat += skeletonOf(t); ends.push(flat.length); }
  for (let at = flat.indexOf(skeleton); at >= 0; at = flat.indexOf(skeleton, at + 1)) {
    const first = starts.findIndex((s, i) => s === at && ends[i] > s), last = ends.lastIndexOf(at + skeleton.length);
    if (first >= 0 && last >= first) for (let i = first; i <= last; i++) covered[i] = true;
  }
}

/** The title line, or a header line the title is glued onto after a dash or colon („ZUM WARMWERDEN – WARUM STATISTIK?“). */
const titleLine = (k: string, t: string) => k === t || (k.endsWith(` ${t}`) && /[-–—:|]$/.test(k.slice(0, -t.length).trim()));

/** The lines that are no body: the title (and the header the extractor prints above it), the source's running lines
 *  (`running`: `concept-page-model.ts › runningLinesOf`), source lines (`› isSourceLine`) and page-number lines. */
function asideLines(lines: readonly string[], title: string, running: ReadonlySet<string>): boolean[] {
  const t = lineKey(title);
  const head = t ? lines.findIndex((l, i) => i < TITLE_LINES && titleLine(lineKey(l), t)) : -1;
  return lines.map((l, i) => {
    const k = lineKey(l);
    return !!k && (i <= head || (!!t && k === t) || running.has(k) || isSourceLine(l) || PAGE_NUMBER.test(l.trim()) || citationLine(l));
  });
}

/** A run of uncovered tokens: the words it starts and ends on (line, word), its content words. */
interface Run { first: [number, number]; last: [number, number]; content: number }

/**
 * [P9h6, run-13 S3] A page's open lines as printed (each run's words from its first to its last, a line break a space; an arrow
 * or dash before its first word kept, a bullet glyph at a line's start not). `anchors`: the kept text anchors on the page
 * (`openLinesIn`); `running`: its source's running lines on it. A heading run is none: it starts a line, holds no bullet line
 * (`concept-page-model.ts › BULLET`) and no arrow, and ends right above a bullet line whose first word is covered — p27's
 * „Zwei Möglichkeiten der Beobachtbarkeit von Variablen“ over its written „§ manifest: …“ and „§ latent: …“; a lead-in over
 * unwritten items runs on into them (p25's „Variablen lassen sich unterscheiden ⏎ § nach der Art …“) and is one. A page where
 * code finds none of its kept anchors has none: nothing tells what its builders wrote (a fuzzy anchor, a fact read elsewhere).
 * [P9h6 review FID-1] A motto is none either: a run that is one whole quotation with a citation line right below it (Psychosomatik's
 * p5 „„Nicht dem Körper weniger, sondern der Seele mehr Aufmerksamkeit schenken“ ⏎ (Edward Weiss & O. Spurgeon English, 1943)“); the
 * open tail of a quoted definition its builder wrote in part stays one (p5's „Sie wird damit als personenzentrierte Medizin verstanden.“).
 */
export function openLinesOf(page: Pick<KnowledgePage, "text" | "title">, anchors: readonly string[], running: ReadonlySet<string>): string[] {
  const raw = ownText(page.text).split("\n");
  const lines = raw.map(printedWords);
  const stream = lines.flatMap((ws) => ws.flatMap((w) => w.toks.map((_, i) => ({ w, i }))));
  const toks = stream.map((x) => x.w.toks[x.i]), covered = stream.map(() => false);
  for (const a of anchors) markAnchor(toks, a, covered);
  if (!covered.some(Boolean)) return [];
  stream.forEach((x, k) => { x.w.covered[x.i] = covered[k]; });
  const aside = asideLines(raw, page.title, running);
  const runs: Run[] = [];
  let open: Run | null = null;
  lines.forEach((ws, li) => {
    if (aside[li]) { open = null; return; }
    ws.forEach((w, wi) => w.toks.forEach((_, ti) => {
      if (w.covered[ti]) { open = null; return; }
      if (!open) runs.push((open = { first: [li, wi], last: [li, wi], content: 0 }));
      open.last = [li, wi];
      if (w.content[ti]) open.content++;
    }));
  });
  const tokened = (li: number) => lines[li].filter((w) => w.toks.length);
  const nextBody = (li: number) => { for (let i = li + 1; i < lines.length; i++) if (!aside[i] && tokened(i).length) return i; return -1; };
  const printed = (r: Run): string => {
    const parts: string[] = [];
    for (let li = r.first[0]; li <= r.last[0]; li++) {
      const ws = lines[li];
      if (!ws.length) continue;
      let from = li === r.first[0] ? r.first[1] : 0;
      if (li === r.first[0]) {
        while (from > 0 && !ws[from - 1].toks.length) from--;
        if (from === 0 && !ws[0].toks.length && BULLET.test(raw[li].trim())) from = 1;
      }
      const to = li === r.last[0] ? r.last[1] : ws.length - 1;
      parts.push(raw[li].slice(ws[from].start, ws[to].end));
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };
  const heading = (r: Run, text: string): boolean => {
    const [fl, fw] = r.first, [ll, lw] = r.last;
    const own = tokened(fl), mine = tokened(ll), first = lines[fl][fw], last = lines[ll][lw];
    if (own[0] !== first || first.covered[0] || mine[mine.length - 1] !== last || last.covered[last.covered.length - 1] || ARROW.test(text)) return false;
    for (let li = fl; li <= ll; li++) if (BULLET.test(raw[li].trim())) return false;
    const next = nextBody(ll);
    return next >= 0 && BULLET.test(raw[next].trim()) && tokened(next)[0].covered[0];
  };
  const motto = (r: Run, text: string): boolean => {
    if (!OPEN_QUOTE.test(text) || !CLOSE_QUOTE.test(text)) return false;
    for (let li = r.last[0] + 1; li < raw.length; li++) if (raw[li].trim()) return citationLine(raw[li]);
    return false;
  };
  return runs.filter((r) => r.content >= OPEN_LINE_WORDS).map((r) => ({ r, text: printed(r) })).filter((x) => !heading(x.r, x.text) && !motto(x.r, x.text)).map((x) => x.text);
}

// §2 The upload's open lines

/** [P9h6] A fact that covers its page for the gap plan, as `concept-knowledge.ts › computeCoverage` reads it: teachable (at c1
 *  also awaiting its verdict), held, or dropped by a cap (`concept-settle.ts › isCapNote`). */
export const keptFact = (f: Pick<OpenLineFact, "status" | "teachable" | "note">): boolean =>
  f.teachable || f.status === "cap_held" || (f.status === "dropped" && isCapNote(f.note));

/**
 * [P9h6, run-13 S3] The open lines of an upload's pages (`only`: the pages to read, all when absent; `computeCoverage` passes its
 * content pages), in page order: a page with at least one kept fact anchored in its text (`anchorKind` „text“: a figure or a
 * picture's transcript covers no printed line, so a page holding only those has none), no picture body. Running lines are its
 * source's over the pages' own text in page order (`concept-page-model.ts › runningLinesOf`), for any source.
 */
export function openLinesIn(pages: readonly OpenLinePage[], facts: readonly OpenLineFact[], only?: readonly PageRef[]): PageOpenLines[] {
  const key = (p: PageRef) => `${p.sourceId}|${p.page}`;
  const anchors = new Map<string, string[]>();
  for (const f of facts) if (f.anchorKind === "text" && f.anchor?.trim() && keptFact(f)) anchors.set(key(f), [...(anchors.get(key(f)) ?? []), f.anchor]);
  const read = only ? new Set(only.map(key)) : null;
  const running = new Map<string, ReadonlySet<string>>();
  for (const sourceId of new Set(pages.map((p) => p.sourceId))) {
    const mine = pages.filter((p) => p.sourceId === sourceId).sort((a, b) => a.page - b.page);
    runningLinesOf(mine.map((p) => ownText(p.text))).forEach((r, i) => running.set(key(mine[i]), r));
  }
  return pages.flatMap((p) => {
    const mine = anchors.get(key(p));
    if (!mine || p.pictureBody || (read && !read.has(key(p)))) return [];
    const lines = openLinesOf(p, mine, running.get(key(p)) ?? new Set());
    return lines.length ? [{ sourceId: p.sourceId, page: p.page, lines }] : [];
  });
}

// §3 The gap plan

/**
 * [P9h6, run-13 S3] The gap builds (`Coverage.gapCalls`): first the uncovered pages as before — page order, ≤ `perCall` pages a
 * call, ≤ `callsMax` calls ([P9g revert, run 6]: they keep their calls, places and room) —, then, only while fewer than
 * `callsMax` calls were planned, ONE call of the open-line pages (page order, ≤ `perCall`), each carrying its lines. An open-line
 * page never shares a call with an uncovered one: `concept-settle.ts › gapRoomOf` gives each page ⌊16 ÷ pages⌋ ≤ 4 places, so a
 * shared call would halve run 10's gap:0 p3/p5/p8/p19 — P9g's open-line rank, reverted after run 6. The limits come in as
 * numbers (`concept-knowledge.ts › GAP_PAGES_PER_CALL`, `› GAP_CALLS_MAX`). Run 13: gap:0 [5, 7, 8, 9, 12, 14, 19, 23] as
 * before, gap:1 [17, 25, 26, 28].
 */
export function gapPlanOf(uncovered: readonly PageRef[], open: readonly PageOpenLines[], perCall: number, callsMax: number): GapPage[][] {
  const n = Math.max(1, Math.floor(perCall)), pages = uncovered.slice(0, n * callsMax), calls: GapPage[][] = [];
  for (let i = 0; i < pages.length; i += n) calls.push(pages.slice(i, i + n));
  if (calls.length < callsMax && open.length) calls.push(open.slice(0, n).map((p) => ({ sourceId: p.sourceId, page: p.page, lines: [...p.lines] })));
  return calls;
}

/** [P9h6] A gap call's pages as plain refs (its input's `pages`, `gapPages` as before) and the lines its open-line pages carry
 *  (`concept-knowledge.ts › BuilderTaskInput.gapLines`; none for a call of uncovered pages). */
export function gapLinesOf(call: readonly GapPage[]): { refs: PageRef[]; lines: PageOpenLines[] } {
  return {
    refs: call.map((p) => ({ sourceId: p.sourceId, page: p.page })),
    lines: call.flatMap((p) => (p.lines?.length ? [{ sourceId: p.sourceId, page: p.page, lines: [...p.lines] }] : [])),
  };
}
