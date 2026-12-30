/**
 * Table anchors read cell by cell (P6b, real-run finding 4b; book §5.2.2 „Tables“): the page
 * intake writes a slide table as rows of cells joined by „ | “ (`concept-slide-text.ts ›
 * tableRowsOf`), a cell that wraps may stand on several rows, and the builder quotes table content
 * as its cells joined by „ | “.
 *
 * A region's rows form LOGICAL rows: a row continues the one above only when it looks like a wrap
 * (`continuesRow`: its first cell is empty or it fills fewer cells than that row, and no column
 * stacks two numbers), for at most CELL_WRAP_MAX_ROWS rows; a logical cell is one column's cells
 * over its logical row. Two full data rows („Mittelwert | 4,2“ above „Median | 3,1“) are never one.
 *
 * `cellRowHit` accepts an anchor of ≥ 2 segments when each stands verbatim (normalised, on word
 * boundaries) in a logical cell of its OWN, all on one logical row, in any column order; a segment
 * in the region's first logical row may instead head a column after the first that holds a
 * segment on that row (the first column's header only names the kind of row label) — [P9e Must 7]
 * the first column too when the table has no stub column (`noStub`: „Blutgruppe A | …“ over
 * „Agglutinogen A | …“ heads its column from the first cell on). A segment
 * starts at its cell's start, or else stands as a prose anchor would (≥ MID_CELL_MIN_WORDS words)
 * and cuts no qualifier, hedge or negation off the words before it in its logical cell —
 * „robust gegen Ausreißer“ out of „meist robust gegen Ausreißer“, also when „meist:“ ends the
 * cell's piece on the row above. A 2–3-word anchor's segments are whole logical cells (trailing
 * punctuation aside). The pieces of one cell quoted as segments of their own are read as one when
 * they continue each other in printed order.
 *
 * Not a cell anchor: a joined or paraphrased anchor („Varianz = mittlere quadrierte Abweichung“),
 * segments of two logical rows, two segments out of one cell, a cut-off phrase, a cut qualifier.
 * The slot checks read the logical row (`cells`) and its region's header (`regionHeader`); the
 * qualifier check on the anchor's own words stays `concept-anchor.ts › checkSlots`'s.
 *
 * [P9d Must 6] A transcript's „a | b“ rows follow the page's own rows after the mark row
 * (`concept-anchor.ts › applyTranscripts`): they form regions of their own (`Grid.image`, searched
 * only with the transcript, `cellRowHit`'s `image`), and a figure's free labels the transcript
 * writes on lines of their own between two rows („und“, „auf dem Erythrozyten“) never split one.
 *
 * [P9f, Could 1] Two intake slips the fourth run lost four Normwerte to (p7): the intake wrote a row
 * label and its first value as ONE cell („Globuline 2,0 - 2,5 | 38“), and the column headers as lines
 * of the page text above the table („Referenzbereich:“ ⏎ „[g/dl]“ ⏎ „Anteil [%]“), outside `tableText`.
 * A region whose every first cell is a label before a number or range reads that cell also as two
 * (`labelSplit`: „Globuline | 2,0 - 2,5 | 38“), so the row label is a prefix of the first cell; and a
 * segment found nowhere in the region that is a whole header right above it (`textHeads`) heads the
 * column that header stands over, as a first-row header cell heads only its own. [P9f review] Headers
 * bind by position (`headColumn`): the last one heads the last column, a line opening with „[“ or „(“
 * continues the one above („Referenzbereich:“ ⏎ „[g/dl]“) — never any column that holds a segment, which
 * located „Anteil [%] | Median | 2,0 - 2,5“ (a range under the other header) as an exact row.
 *
 * Pure: raw strings in, `normalizeDe` here; `concept-anchor-locate.ts › locateIn` calls it (for
 * `concept-anchor.ts › locateAnchorOrMiss`).
 */
import { MODALITY, NEGATION, QUALIFIER } from "@/lib/concepts/concept-lexicon";
import { findEntries, normalizeDe } from "@/lib/concepts/concept-normalize";
import { lineSpan, markIndex, pageLines } from "@/lib/concepts/concept-page-lines";

/** A wrapped cell stands on at most this many rows. */
export const CELL_WRAP_MAX_ROWS = 4;
/** A segment that starts inside its cell stands as a prose anchor would: at least this many words
 *  (`concept-anchor.ts › ANCHOR_MIN_WORDS`; test:conceptanchor pins them equal). */
export const MID_CELL_MIN_WORDS = 4;
/** The cell joint the page intake writes and a builder quotes. */
const JOINT = " | ";
const ALNUM = /[a-z0-9]/;
const CUT_WORDS = [...QUALIFIER, ...MODALITY, ...NEGATION];
/** A cell of a number only („4,2“, „−0,31“, „< .05“): two of them stacked are two rows. */
const NUMBER_CELL = /^[-−+±<>=≤≥~≈(.\s]*\d[\d\s.,%)]*$/;
/** Sentence punctuation a whole-cell comparison ignores at the end („quadriert.“). */
const TRAILING = /[\s.,;:!?…]+$/;

/** Does the anchor quote cells („Varianz | s² | 1,69“)? */
const isCellAnchor = (anchor: string): boolean => /\s\|\s/.test(anchor);
/**
 * Is a transcript line a table row — ≥ 2 cells joined by „ | “ (a leading „| “ keeps an empty first
 * cell), the joint outside any parenthesis („P(A | B)“ is notation, no row)?
 * `concept-anchor.ts › applyTranscripts` copies such lines into `tableText`.
 */
export function isCellRow(line: string): boolean {
  const t = line.trim();
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "(" || c === "[") depth++;
    else if ((c === ")" || c === "]") && depth > 0) depth--;
    else if (c === "|" && !depth && (i === 0 ? t[1] === " " : t[i - 1] === " " && (i === t.length - 1 || t[i + 1] === " "))) return /[^|\s]/.test(t);
  }
  return false;
}
/** A figure's free label between two transcribed rows: at most this many lines of at most this many words. */
const IMAGE_LABEL_LINES = 2, IMAGE_LABEL_WORDS = 4;
/** [P9f] Column headers the intake left in the page text right above a table: at most this many lines. */
const TEXT_HEAD_LINES = 4;

/**
 * The page's table regions: the indices of `tableText`'s rows in runs of consecutive page-text
 * lines (two tables on one slide stand apart in the text); a row the text does not show stays
 * with the run before it. The transcript's rows after the mark row start a region of their own and
 * run on past up to IMAGE_LABEL_LINES free labels (P9d Must 6); the mark row is in none.
 */
export function tableRegions(text: string, tableText: string): number[][] {
  const lines = (text ?? "").split("\n").map((l) => l.trim());
  const all = tableText.split("\n");
  const mark = markIndex(all);
  const labels = (from: number, to: number) => to - from - 1 <= IMAGE_LABEL_LINES
    && lines.slice(from + 1, to).every((l) => !isCellRow(l) && l.split(/\s+/).length <= IMAGE_LABEL_WORDS);
  const regions: number[][] = [];
  let last = -1, fresh = false;
  all.forEach((row, r) => {
    if (r === mark) { fresh = true; return; }
    if (!row.trim()) return;
    const at = lines.indexOf(row.trim(), last + 1);
    const apart = at >= 0 && last >= 0 && at !== last + 1 && !(mark >= 0 && r > mark && labels(last, at));
    if (!regions.length || fresh || apart) regions.push([]);
    fresh = false;
    regions[regions.length - 1].push(r);
    if (at >= 0) last = at;
  });
  return regions;
}

/** One table row's cells, trimmed; a row the intake starts with an empty cell keeps it. */
const cellsOf = (line: string): string[] => (line.startsWith("| ") ? ` ${line}` : line).split(JOINT).map((c) => c.trim());
const filled = (cells: readonly string[]) => cells.filter(Boolean).length;

/**
 * Does a table row continue the row above it — the rest of a wrapped cell, not a row of its own?
 * Its first cell is empty or it fills fewer cells than that row, and no column holds a number in
 * both (a group label spanning two rows of values is two rows). Raw cells in.
 */
export function continuesRow(above: readonly string[], row: readonly string[]): boolean {
  if (row[0] && filled(row) >= filled(above)) return false;
  return !row.some((c, k) => NUMBER_CELL.test(c) && NUMBER_CELL.test(above[k] ?? ""));
}

/** One logical row: region rows `from`…`to` (a wrap continues `from`), each column's cells over
 *  them joined, raw and normalised. */
interface LogicalRow { from: number; to: number; raw: string[]; norm: string[] }
/** A region: `rows` maps its rows to `tableText.split("\n")`; `image`: the transcript's (after the mark row);
 *  [P9f] `split`: its logical rows with each first cell read as label and value (`labelSplit`), else null;
 *  `heads`: its column headers left in the page text above it (`textHeads`). */
interface Grid { rows: number[]; logical: LogicalRow[]; image: boolean; split: LogicalRow[] | null; heads: TextHeads }
/** [P9f review] Header text left above a region: each header's forms (its lines alone and joined, normalised,
 *  trailing punctuation off) by its place among the `count` headers, top first. */
interface TextHeads { forms: { text: string; at: number }[]; count: number }
const gridCache = new WeakMap<object, Grid[]>();

/** A value the intake wrote into the row label's cell: a number or a range („2,0 - 2,5“, „< 1,5“, „55 %“)… */
const NUMBER_PART = /^[-−+±<>=≤≥~≈(]?\s*\d[\d\s.,%)–−-]*$/;
/** …that a bare count of a name is not: a decimal, a range or a percentage („Gruppe 1“ stays one name). */
const MEASURED = /\d[.,]\d|\d\s*[-–−]\s*\d|%/;
/** [P9f] A first cell read as a row label and its value („Globuline 2,0 - 2,5“ → „Globuline“, „2,0 - 2,5“): a
 *  label without a digit, then a measured value (`NUMBER_PART`, `MEASURED`); else null. Raw cell in. */
function labelSplit(cell: string): [string, string] | null {
  const m = /^(\p{L}[^\d]*?)\s+(\S.*)$/u.exec(cell);
  return m && NUMBER_PART.test(m[2]) && MEASURED.test(m[2]) ? [m[1].trim(), m[2].trim()] : null;
}
/** [P9f] The logical rows of a region with every first cell split (`labelSplit`), or null when one is not. */
function splitRows(logical: readonly LogicalRow[]): LogicalRow[] | null {
  const parts = logical.map((L) => labelSplit(L.raw[0] ?? ""));
  if (!logical.length || parts.some((x) => !x)) return null;
  return logical.map((L, i) => {
    const raw = [...(parts[i] as [string, string]), ...L.raw.slice(1)];
    return { ...L, raw, norm: raw.map((c) => normalizeDe(c)) };
  });
}
/** [P9f review] A header line that continues the one above: a unit or an aside („[g/dl]“, „(n = 30)“). */
const HEAD_CONTINUES = /^[[(]/;
/**
 * [P9f] The column headers the intake left in the page text right above a region (`top`: its first row's text
 * line): up to TEXT_HEAD_LINES short lines (≤ IMAGE_LABEL_WORDS words, no cell joint, no sentence punctuation but a
 * closing „:“), never past a transcript's mark. [P9f review] One header per line, a line opening with „[“ or „(“
 * joined to the one above („Referenzbereich:“ ⏎ „[g/dl]“ is one header, „referenzbereich: [g/dl]“); each line alone
 * names its header too. Normalised, trailing punctuation off.
 */
function textHeads(lines: readonly string[], top: number): TextHeads {
  const mark = markIndex(lines), floor = mark >= 0 && mark < top ? mark : -1, above: string[] = [];
  for (let i = top - 1; i > floor && above.length < TEXT_HEAD_LINES; i--) {
    const l = lines[i];
    if (!l || isCellRow(l) || l.split(/\s+/).length > IMAGE_LABEL_WORDS || /[.,;!?]/.test(l.replace(/:$/, ""))) break;
    above.unshift(l);
  }
  const groups: string[][] = [];
  for (const l of above) {
    if (groups.length && HEAD_CONTINUES.test(l)) groups[groups.length - 1].push(l);
    else groups.push([l]);
  }
  const norm = (x: string) => normalizeDe(x).replace(TRAILING, "");
  const forms = groups.flatMap((g, at) => [...new Set([g.join(" "), ...g].map(norm))].filter(Boolean).map((text) => ({ text, at })));
  return { forms, count: groups.length };
}
/**
 * [P9f review] The column a header left above a region heads, by position, as a first-row header cell heads only
 * its own: the headers stand over the last columns in order (the last heads the last; „Kennwert:“ ⏎ „Bereich:“ ⏎
 * „Anteil [%]“ over three columns, or the last two over a stub's data columns, a title line above them heading
 * nothing). Fewer headers than data columns (`width` − `firstHeads`): which one is missing is unknown — none heads.
 * Null: no column, or the stub.
 */
function headColumn(at: number, count: number, width: number, firstHeads: number): number | null {
  if (count < width - firstHeads) return null;
  const k = width - count + at;
  return k >= firstHeads ? k : null;
}

function gridsOf(page: { text: string; tableText: string }): Grid[] {
  const cached = gridCache.get(page);
  if (cached) return cached;
  const all = page.tableText.split("\n");
  const mark = markIndex(all);
  const textLines = (page.text ?? "").split("\n").map((l) => l.trim());
  let from = 0;
  const out = tableRegions(page.text, page.tableText).map((rows) => {
    const raw = rows.map((r) => cellsOf(all[r]));
    const logical: LogicalRow[] = [];
    raw.forEach((cells, i) => {
      const last = logical[logical.length - 1];
      if (last && i - last.from < CELL_WRAP_MAX_ROWS && continuesRow(raw[i - 1], cells)) last.to = i;
      else logical.push({ from: i, to: i, raw: [], norm: [] });
    });
    for (const L of logical) {
      const lines = raw.slice(L.from, L.to + 1);
      L.raw = Array.from({ length: Math.max(...lines.map((c) => c.length)) }, (_, k) => lines.map((c) => c[k] ?? "").filter(Boolean).join(" "));
      L.norm = L.raw.map((c) => normalizeDe(c));
    }
    const top = textLines.indexOf(all[rows[0]].trim(), from);
    if (top >= 0) from = top + 1;
    return { rows, logical, image: mark >= 0 && rows[0] > mark, split: splitRows(logical), heads: top >= 0 ? textHeads(textLines, top) : { forms: [], count: 0 } };
  });
  gridCache.set(page, out);
  return out;
}

/** The words before a segment inside its cell end in a qualifier, hedge or negation („meist“,
 *  „usually:“, „nicht“): the segment cut it off. */
function cutsQualifier(before: string): boolean {
  const tail = before.replace(/[\s:,;–-]+$/, "");
  return !!tail && findEntries(tail, CUT_WORDS).some((h) => h.at + h.text.length === tail.length);
}

const bounded = (hay: string, i: number, needle: string) =>
  (!ALNUM.test(needle[0]) || !ALNUM.test(hay[i - 1] ?? "")) && (!ALNUM.test(needle[needle.length - 1]) || !ALNUM.test(hay[i + needle.length] ?? ""));
const wordCount = (norm: string) => norm.split(" ").filter((w) => /[a-z0-9%↑↓]/.test(w)).length;

/** Does a segment stand in one logical cell: the whole cell (a short anchor), else a phrase from
 *  the cell's start, or one of ≥ MID_CELL_MIN_WORDS words that cuts no qualifier off. */
function standsIn(seg: string, cell: string, whole: boolean): boolean {
  if (whole) return cell.replace(TRAILING, "") === seg.replace(TRAILING, "");
  for (let p = cell.indexOf(seg); p >= 0; p = cell.indexOf(seg, p + 1)) {
    if (!bounded(cell, p, seg)) continue;
    const before = cell.slice(0, p);
    if (!ALNUM.test(before) || (wordCount(seg) >= MID_CELL_MIN_WORDS && !cutsQualifier(before))) return true;
  }
  return false;
}

/** A segment's places in a region's logical rows (`logical`: its own, or [P9f] split): [logical row, column]. */
function placesOf(seg: string, logical: readonly LogicalRow[], whole: boolean): [number, number][] {
  const out: [number, number][] = [];
  logical.forEach((L, l) => L.norm.forEach((cell, k) => { if (cell && standsIn(seg, cell, whole)) out.push([l, k]); }));
  return out;
}

type Place = { k: number; head: boolean };

/** One place per segment: data columns distinct, header columns distinct and each heading a data
 *  column, at least one data segment. */
function assign(options: readonly Place[][]): boolean {
  const data = new Set<number>(), heads = new Set<number>();
  const go = (n: number): boolean => {
    if (n === options.length) return data.size > 0 && [...heads].every((k) => data.has(k));
    for (const o of options[n]) {
      const taken = o.head ? heads : data;
      if (taken.has(o.k)) continue;
      taken.add(o.k);
      if (go(n + 1)) return true;
      taken.delete(o.k);
    }
    return false;
  };
  return go(0);
}

/** Cells of one kind: ≥ 2 filled, all numbers, or all sharing a word („Gruppe 1 | Gruppe 2“). Normalised cells in. */
function parallel(cells: readonly string[]): boolean {
  const filledCells = cells.filter(Boolean);
  if (filledCells.length < 2) return false;
  if (filledCells.every((c) => NUMBER_CELL.test(c))) return true;
  const [first, ...rest] = filledCells.map((c) => new Set(c.split(" ").filter((w) => /[a-z]/.test(w))));
  return [...first].some((w) => rest.every((r) => r.has(w)));
}

/** [P9e, Must 7] No stub column — a column-oriented table, whose first column has a header of its own: the
 *  first logical row fills every column a later row fills, its first cell too, and its cells are of one
 *  kind („Blutgruppe A | Blutgruppe B | …“), or so is every later row („Agglutinogen A | Agglutinogen B
 *  | …“, „43% | 11% | …“). A corner label over row labels („Kennwert | Wert“ over „Mittelwert | 4,2“) or
 *  an empty corner keeps the first column headless. */
function noStub(logical: readonly LogicalRow[]): boolean {
  const head = logical[0]?.norm ?? [], body = logical.slice(1);
  return !!head[0] && body.length > 0 && body.every((L) => L.norm.every((c, k) => !c || !!head[k])) && (parallel(head) || body.every((L) => parallel(L.norm)));
}

/** The logical row the segments share in one region (a first-row cell may head a later column of
 *  a segment on it, [P9e] the first column too in a table without a stub column; [P9f] a segment that is
 *  a header line above the region, `textHeads`, heads the column it stands over, `headColumn`), printed;
 *  null when they share none. `logical`: the region's own rows, or its split ones. */
function rowOf(segs: readonly string[], g: Grid, logical: readonly LogicalRow[], whole: boolean): { row: number; cells: string } | null {
  const found = segs.map((s) => placesOf(s, logical, whole));
  const firstHeads = noStub(logical) ? 0 : 1, width = Math.max(0, ...logical.map((L) => L.norm.length));
  const above = segs.map((s, n) => (found[n].length ? [] : [...new Set(g.heads.forms.filter((h) => h.text === s.replace(TRAILING, ""))
    .flatMap((h) => headColumn(h.at, g.heads.count, width, firstHeads) ?? []))]));
  if (found.some((f, n) => !f.length && !above[n].length)) return null;
  for (let l = 0; l < logical.length; l++) {
    const options = found.map((f, n) => (above[n].length ? above[n].map((k) => ({ k, head: true })) : [
      ...f.filter(([r]) => r === l).map(([, k]) => ({ k, head: false })),
      ...(l > 0 ? f.filter(([r, k]) => r === 0 && k >= firstHeads).map(([, k]) => ({ k, head: true })) : []),
    ]));
    if (assign(options)) return { row: g.rows[logical[l].from], cells: logical[l].raw.join(JOINT) };
  }
  return null;
}

/**
 * A cell-wise anchor on one page: ≥ 2 segments, each in a logical cell of its own of one logical
 * row of the same region — a later column's header for its column — in any order. The pieces of
 * one cell may come as segments of their own („Relative | Streuung | …“): when the segments as
 * quoted share no row, neighbours that continue each other in one cell are read as one. `row`
 * indexes `tableText.split("\n")` (the logical row's first row), `cells` is the logical row
 * printed: each column's cells over its rows, joined by „ | “. `whole`: every segment is a whole
 * cell (a 2–3-word anchor). `image` [P9d Must 6]: the transcript's regions only, else the page's own.
 * [P9f, Could 1] A region whose first cells hold a label and a value is read as split too (`labelSplit`),
 * after its own cells; a header left above the region heads a column (`textHeads`). Null: no cell anchor here.
 */
export function cellRowHit(anchor: string, page: { text: string; tableText: string }, whole: boolean, image = false): { row: number; cells: string } | null {
  if (!isCellAnchor(anchor) || !page.tableText) return null;
  const segs = anchor.split(/\s*\|\s*/).map((s) => normalizeDe(s)).filter((s) => ALNUM.test(s));
  if (segs.length < 2) return null;
  for (const g of gridsOf(page)) {
    if (g.image !== image) continue;
    for (const logical of g.split ? [g.logical, g.split] : [g.logical]) {
      const hit = rowOf(segs, g, logical, whole);
      if (hit) return hit;
      const joined: string[] = [];
      for (const s of segs) {
        const prev = joined.length ? `${joined[joined.length - 1]} ${s}` : "";
        if (prev && placesOf(prev, logical, whole).length) joined[joined.length - 1] = prev;
        else joined.push(s);
      }
      const merged = joined.length < segs.length ? rowOf(joined, g, logical, whole) : null;
      if (merged) return merged;
    }
  }
  return null;
}

/**
 * [P9g, Could 1] Does an anchor stand in prose beside a table the text prints row by row? Its lines of the page
 * text (`lineSpan`) lie in one part (the page's own text, or its transcript after the mark), that part prints
 * each of its `tableText` rows as a line of its own, and none of the anchor's lines is a row. Such a fact is no
 * table fact, whatever words it shares with the table: `concept-anchor.ts › checkSlots` reads it without the
 * rows — run 5's p23 example „z.B. Testserum Anti-A agglutiniert …“ under its transcribed table went to the
 * figure path as `table_unconfirmed`. A text that does not print its table's rows (a flat column read, „Kennwert
 * Retest ,85 Split-half …“) keeps the row-wise check. Normalised anchor, raw texts in.
 */
export function inProse(anchorNorm: string, pageText: string, tableText: string): boolean {
  const { raw, norm } = pageLines(pageText);
  const span = lineSpan(anchorNorm, norm);
  if (!span) return false;
  const mark = markIndex(raw), rows = tableText.split("\n").map((r) => r.trim()), rowMark = markIndex(rows);
  const image = mark >= 0 && span[0] > mark;
  if (mark >= span[0] && mark <= span[1]) return false;
  const part = new Set(image ? raw.slice(mark + 1) : mark >= 0 ? raw.slice(0, mark) : raw);
  const own = (image ? (rowMark >= 0 ? rows.slice(rowMark + 1) : []) : rowMark >= 0 ? rows.slice(0, rowMark) : rows).filter(Boolean);
  return own.length > 0 && own.every((r) => part.has(r)) && raw.slice(span[0], span[1] + 1).every((line) => !isCellRow(line) && !own.includes(line));
}

/** The first logical row of the table region holding `tableText` row `row`, printed — the header
 *  a table fact's words may come from (`concept-cover.ts › tableProblem`); null outside a region. */
export function regionHeader(page: { text: string; tableText: string }, row: number): string | null {
  const g = gridsOf(page).find((x) => x.rows.includes(row));
  return g?.logical.length ? g.logical[0].raw.join(JOINT) : null;
}
