/**
 * The page model of the Konzept-Lernen team engine's intake (book §5.2.1, D46): what every reader
 * of an uploaded file produces — numbered pages with title, label, text, table rows and figure
 * flags — the refusals before any spend, and the draft helpers the PDF reader
 * (`concept-pages.ts`), the slide text (`concept-slide-text.ts`) and the Word pager
 * (`concept-docx-pages.ts`) share. No model call, no database.
 *
 * Pages are 1-based FILE indices, never the printed folio (that is `label`).
 */
import { SOURCE_REFUSAL_TEXT } from "@/lib/concepts/concept-error-text";
import { countWords } from "@/lib/reading/epub";

// SECTIONS (grep "^// §"):
//   §1 Contract · §2 Refusals · §3 Drafts · §4 Running lines

// §1 Contract

/** slides-2 [P9b]: deck and section headers apart from the slide title, the body-sparse and
 *  picture-body flags, figureHeavy only for fragment-dominated pages. slides-3 [P9d, live-run
 *  Should 7]: a header-only slide's title is the header's last segment, and short list lines under a
 *  label are no figure fragments (`concept-slide-lists.ts › fragmentsOf`). slides-4 [P9e, Must 4]: a
 *  first body line ending „:“ is the title before any header segment (`concept-slide-text.ts › colonTitle`).
 *  slides-5 [P9h5, SYS10-7, SYS10-11]: a line printed on ≥ 3 pages in a row is out of the body words
 *  (`› dropRunningLines`), a large figure plans the page for the transcriber whatever its caption
 *  (`largeFigure`), and a Wingdings arrow reads „→“ (`concept-pages.ts › flagPages`, `› withSymbolArrows`).
 *  slides-6 [bug sweep #8]: a cell opening „z. B.“ / „d. h.“ is no list item, so its table is read
 *  as rows (`concept-slide-lists.ts › ITEM`). slides-7 [bug sweep #89]: a line-end hyphen before „und“, „oder“, „bis“ …
 *  is a suspension hyphen, kept with a space („Unter- und Obergrenze“, not „Unterund“; `pdf-book.ts › healsLineHyphen`). */
export const EXTRACTOR_VERSION = "slides-7";

export interface SourcePageDraft {
  /** 1-based file index (a pseudo-page for a Word file without page breaks), never the folio. */
  page: number;
  /** The printed slide or page number, when the page shows one. */
  label: string | null;
  /** The slide's own title — never the deck or section header above it (that is `header`). */
  title: string;
  /** As extracted: the header line, then the title line, "- " bullets, table rows as "a | b | c". */
  text: string;
  /** One line per table row, cells joined " | ". */
  tableText: string;
  words: number;
  hasTable: boolean;
  figureHeavy: boolean;
  textless: boolean;
  /** [P9b] The deck or section header the slide prints above its title (recurring across the
   *  deck, `concept-slide-text.ts › slidePages`), as printed; null when none. */
  header: string | null;
  /** [P9b] Words without the header and without source lines („Quelle: …“, bare URLs); [P9h5] on a
   *  PDF page also without its running lines (`› dropRunningLines`). */
  bodyWords: number;
  /** [P9b] `bodyWords` ≤ BODY_SPARSE_WORDS: the page's body is (nearly) no text. */
  bodySparse: boolean;
  /** [P9b] Body-sparse and painting a figure image: what the slide says is a picture (decision b
   *  of 2026-09-29: its printed words are transcribed once). */
  pictureBody: boolean;
  /** [P9h5, SYS10-7] A non-template figure covers ≥ ≈ ⅓ of the page, whatever its caption (`concept-pages.ts › flagPages`): the
   *  page is planned for the transcriber beside the picture bodies (`transcriberPagesOf`), and its builders wait for that read.
   *  [P9h5 review, COR-1, GEN-01] Never a picture body: a text slide with a large figure is still read as text — the Reader's
   *  skip of it is trusted (P9e's skip lift and the coverage's kept transcript stay picture-body only), it buys no figure
   *  allowance, is attached to no builder and its anchors count in the unread check. Absent on drafts read before slides-5. */
  largeFigure?: boolean;
}

/** [P9h5] The pages a transcriber reads: the picture bodies and the large figures (`SourcePageDraft.largeFigure`). */
export const transcriberPagesOf = (pages: readonly Pick<SourcePageDraft, "page" | "pictureBody" | "largeFigure">[]): number[] =>
  pages.filter((p) => p.pictureBody || p.largeFigure).map((p) => p.page);

export type SourceLayout = "slide" | "handout" | "document";
export interface SourceExtract {
  format: "pdf" | "docx";
  layout: SourceLayout;
  pageCount: number;
  pages: SourcePageDraft[];
  stats: { textPages: number; tablePages: number; figurePages: number; textlessPages: number; words: number };
  warnings: string[];
}

// §2 Refusals

/** Why a file is refused before any spend: `format` answers 415 (D46), the rest 422. Its texts live in
 *  `src/lib/concepts/concept-error-text.ts › SOURCE_REFUSAL_TEXT` (SEC-03: what a run's stored error may show). */
export type SourceRefusalCode = "format" | "scan" | "empty" | "unreadable" | "encrypted";

export function sourceRefusalText(code: SourceRefusalCode, language: string): string {
  return language === "english" ? SOURCE_REFUSAL_TEXT[code].en : SOURCE_REFUSAL_TEXT[code].de;
}

/** Thrown by `extractSourcePages`; `message` is the German copy, `detail` the diagnosis for the log. */
export class SourceRefusal extends Error {
  readonly code: SourceRefusalCode;
  readonly status: 415 | 422;
  readonly detail: string;
  constructor(code: SourceRefusalCode, detail = "") {
    super(SOURCE_REFUSAL_TEXT[code].de);
    this.name = "SourceRefusal";
    this.code = code;
    this.status = code === "format" ? 415 : 422;
    this.detail = detail;
  }
}

// §3 Drafts

/** A title longer than this is body text (a slide title, a Word heading). */
export const TITLE_MAX = 120;
/** Fewer words than this: a page without text (a file without any is refused). */
export const TEXTLESS_WORDS = 5;
/** [P9b] At most this many body words (header and source lines aside): a body-sparse page — a
 *  title over a picture, a divider. Tuned on the second real deck (its picture-body slides hold 0–6
 *  body words, its thinnest text slide 14). */
export const BODY_SPARSE_WORDS = 8;
/** A document page's text at most (a PDF page is truncated with a warning, a Word page cut). */
export const DOC_PAGE_MAX = 8_000;

/** An error's message for a refusal's `detail` or a warning. */
export const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A reader's pages as one extract, with the counts the refusals and the coverage read. */
export function summarise(format: SourceExtract["format"], layout: SourceLayout, pages: SourcePageDraft[], warnings: string[]): SourceExtract {
  const stats = { textPages: 0, tablePages: 0, figurePages: 0, textlessPages: 0, words: 0 };
  for (const p of pages) {
    if (p.words >= TEXTLESS_WORDS) stats.textPages++;
    if (p.hasTable) stats.tablePages++;
    if (p.figureHeavy) stats.figurePages++;
    if (p.textless) stats.textlessPages++;
    stats.words += p.words;
  }
  return { format, layout, pageCount: pages.length, pages, stats, warnings };
}

/** Words as `countWords` counts them, without the "- " bullets and " | " cell joints the readers add. */
export const wordsOf = (text: string) => countWords(text.replace(/^- /gm, "").replace(/ \| /g, " "));

/** A token of a web address, or a piece of one a slide wrapped („et/erythrozyten/erythro“, „index.html“). */
const URL_PIECE = /^(?:https?:|www\.)|\/|\.(?:php|html?|aspx?|jpe?g|png|gif|svg|pdf)$/i;
/** A line that only cites where a picture came from: „Quelle: …“ / "Source: …", or web addresses only. */
export function isSourceLine(line: string): boolean {
  const t = line.replace(/^- /, "").trim();
  if (!t) return false;
  return /^(?:quellen?|bildquellen?|sources?|image sources?)\b/i.test(t) || t.split(/\s+/).every((w) => URL_PIECE.test(w));
}

/** [P9b] The words of a page's text without its header (printed in the text, `header`) and its
 *  source lines; [P9h5, SYS10-7] nor the lines whose keys are in `running` (`› runningLinesOf`) —
 *  the header's own line is subtracted once, never again as a running line. Without `running` the
 *  count is P9b's. */
export function bodyWordsOf(text: string, header: string | null, running?: ReadonlySet<string>): number {
  const headerKey = header ? lineKey(header) : null;
  let headerLine = false;
  const kept = text.split("\n").filter((l) => {
    if (isSourceLine(l)) return false;
    if (!running?.size) return true;
    const k = lineKey(l);
    if (k === headerKey && !headerLine) return (headerLine = true);
    return !running.has(k);
  }).join("\n");
  return Math.max(0, wordsOf(kept) - (header ? wordsOf(header) : 0));
}

/** A page draft before its figure/textless/picture flags (the PDF reader sets those). */
export function draftOf(page: number, label: string | null, title: string, text: string, rows: string[], header: string | null = null): SourcePageDraft {
  const bodyWords = bodyWordsOf(text, header);
  return {
    page, label, title, text, tableText: rows.join("\n"), words: wordsOf(text), hasTable: rows.length > 0, figureHeavy: false, textless: false,
    header, bodyWords, bodySparse: bodyWords <= BODY_SPARSE_WORDS, pictureBody: false, largeFigure: false,
  };
}

// §4 Running lines

/** [P9h5, SYS10-7] A line printed on at least this many pages in a row runs through them. */
export const RUNNING_LINE_PAGES = 3;

/** A line's key: case and spacing folded (digits kept: „Beispiel 2“ is no repeat of „Beispiel 1“). */
const lineKey = (line: string) => line.replace(/\s+/g, " ").trim().toLowerCase();
/** A bullet glyph or a list number at a line's start: the intake's „- “, a PDF's „•“, „§“ (Wingdings' square, Statistik I's
 *  bullets) or „–“, „1. “, „a) “. One pattern for `concept-page-sections.ts` (its lists) and `runningLinesOf` (a bulleted line never
 *  runs; [P9h5 review, GEN-07, RULES-5] it held a copy of the readers' „- “ items, so „§ “ items built up slide by slide ran). */
export const BULLET = /^(?:[-•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔–—§](?:\s+|(?=\p{L}))|\d{1,2}[.)]\s+|[a-z][.)]\s+)/u;

/**
 * [P9h5, SYS10-7] Per page, the keys of its lines that run (`RUNNING_LINE_PAGES` pages in a row
 * print the same line: a running sub-heading, a recurring legend). Only lines with a letter, so a
 * lone bullet mark or number never runs, and never a list item (`BULLET`, any glyph): slides built up item by item repeat
 * their earlier items, which stay the page's own words. Run 10 (Statistik I): „Beispiel:
 * Brustkrebs-Screening bei Frauen“ heads p8–p18 as their title and kept the screenshots p9, p11 and
 * p15 at 10–11 body words, over `BODY_SPARSE_WORDS`, so they were never transcribed.
 */
export function runningLinesOf(texts: readonly string[]): Set<string>[] {
  const keys = texts.map((t) => new Set(t.split("\n").filter((l) => !BULLET.test(l)).map(lineKey).filter((k) => /\p{L}/u.test(k))));
  return keys.map((own, i) => new Set([...own].filter((k) => {
    let first = i, last = i;
    while (first > 0 && keys[first - 1].has(k)) first--;
    while (last < keys.length - 1 && keys[last + 1].has(k)) last++;
    return last - first + 1 >= RUNNING_LINE_PAGES;
  })));
}

/** [P9h5, SYS10-7] One file's drafts counted again without their running lines (`› runningLinesOf`):
 *  `bodyWords` and `bodySparse` — the PDF reader, before its picture flags (`concept-pages.ts ›
 *  flagPages`). A Word file keeps P9b's count (`concept-docx-pages.ts`). */
export function dropRunningLines(drafts: SourcePageDraft[]): void {
  const running = runningLinesOf(drafts.map((d) => d.text));
  drafts.forEach((d, i) => {
    d.bodyWords = bodyWordsOf(d.text, d.header, running[i]);
    d.bodySparse = d.bodyWords <= BODY_SPARSE_WORDS;
  });
}
