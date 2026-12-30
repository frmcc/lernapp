/**
 * The catalogue: how a book becomes the handful of lines the nightly
 * Abendkapitel run chooses from (docs/daily-reading.md §3).
 *
 * THE SPLIT THIS FILE EXISTS TO ENFORCE. No book is ever read at selection
 * time. The evening run sees one line per chapter — title, length, two or three
 * sentences, a few concept tags — and never a book: ~650 bytes a chapter, where
 * the same library as prose is forty million words (one call's share of lines:
 * docs/daily-reading.md §1). So everything expensive happens ONCE per book,
 * here, and the nightly pipeline stays cheap forever.
 *
 * Chapter boundaries, titles and word counts are free — src/lib/reading/epub.ts reads
 * them out of the book's own package document. The model is asked for exactly
 * the one thing that cannot be computed: what each chapter is actually about.
 *
 * Kept apart from scripts/index-library.ts so the prompt and the parser can be
 * tested without running the CLI (`npm run test:library`). The parser is the
 * part that fails quietly — a mis-parse does not crash, it writes an empty
 * summary that makes a good chapter invisible to the selector for ever.
 */
import { chapterExcerpt, type ParsedEpub } from "./epub";

/** A chapter as the catalogue builder needs it — the common denominator of an
 *  EPUB chapter (byte range) and a PDF chapter (page range). */
export interface CatalogueChapter {
  ordinal: number;
  title: string;
  wordCount: number;
}

/** A book as the catalogue builder needs it: a title, an author, and a way to
 *  read the opening of a chapter. EPUB and PDF each supply an adapter, so the
 *  prompt — the thing that decides catalogue quality — has ONE implementation
 *  whatever the file format. */
export interface CatalogueBook {
  title: string;
  author: string;
  excerpt: (chapter: CatalogueChapter, words: number) => string;
}

/** The EPUB adapter; PDFs get theirs in pdf-book.ts. */
export function catalogueBookFromEpub(epub: ParsedEpub): CatalogueBook {
  return {
    title: epub.title,
    author: epub.author,
    excerpt: (chapter, words) => {
      const c = epub.chapters[chapter.ordinal];
      return c ? chapterExcerpt(epub, c, words) : "";
    },
  };
}

function asCatalogueBook(book: ParsedEpub | CatalogueBook): CatalogueBook {
  return "files" in book ? catalogueBookFromEpub(book) : book;
}

/** Total excerpt budget for one book, in words. The per-chapter share shrinks
 *  as a book gets more chapters, so a 40-chapter book costs about the same as a
 *  9-chapter one and no single book can blow up its call. Measured on the real
 *  library: 6k–19k tokens per book across 8–40 chapters. */
export const EXCERPT_BUDGET_WORDS = 12_000;
export const EXCERPT_MAX_WORDS = 500;
export const EXCERPT_MIN_WORDS = 150;

/** Words of each chapter the model is shown.
 *
 *  Titles alone are far too thin — "Kapitel 9: Die Ersetzung schwieriger Fragen"
 *  tells a selector almost nothing, while the chapter's opening tells it a great
 *  deal. This is the single decision that makes the catalogue worth having. */
export function excerptWordsFor(chapterCount: number): number {
  return Math.min(EXCERPT_MAX_WORDS, Math.max(EXCERPT_MIN_WORDS, Math.floor(EXCERPT_BUDGET_WORDS / Math.max(1, chapterCount))));
}

/** ENGLISH throughout — the library is English books and the owner reads
 *  English (decided 2026-08-12). The parser below stays bilingual so an old
 *  German-form response, or a model that drifts, still parses. */
export const CATALOGUE_SYSTEM_INSTRUCTION = `You are cataloguing a private reference library (psychology, learning science, behavioural science).

For EVERY chapter you are shown, write:
  SUMMARY: 2 to 4 sentences in ENGLISH. What does the chapter actually cover — which concepts, which findings, which line of argument? No evaluation, no recommendation, no filler like "This chapter discusses". Write so that someone can tell from the summary alone whether the chapter addresses a specific gap in their knowledge.
  TAGS: 3 to 6 keywords, comma-separated, using the established technical term (e.g. "heuristics, judgment, attribute substitution").

You are shown only the OPENING of each chapter. That is enough: describe what is visible and invent nothing beyond it. If an opening gives you too little, keep the summary short and factual rather than speculating.

ANSWER FORMAT — exactly this, one block per chapter, no preamble, no closing remarks:
===CHAPTER <number>===
SUMMARY: <2-4 sentences>
TAGS: <keyword, keyword, …>

The <number> is the number from the input. Return every block you were shown exactly once, in the same order.`;

/**
 * Split a book's chapters into groups small enough for one call each.
 *
 * Almost always one group — every book in the real library is 8 to 40 chapters,
 * which fits comfortably. The split exists for the case the excerpt floor
 * cannot absorb: below ~80 chapters the per-chapter share shrinks to keep the
 * total inside EXCERPT_BUDGET_WORDS, but it is not allowed to shrink past
 * EXCERPT_MIN_WORDS (a 60-word opening tells a selector nothing), so beyond
 * that the budget can only be held by making more calls. A collected edition
 * with 500 chapters would otherwise build a single ~110k-token prompt.
 */
export function chunkChaptersForCatalogue<C extends CatalogueChapter>(chapters: C[]): C[][] {
  const perChapter = excerptWordsFor(chapters.length);
  const maxPerCall = Math.max(1, Math.floor(EXCERPT_BUDGET_WORDS / perChapter));
  if (chapters.length <= maxPerCall) return chapters.length ? [chapters] : [];
  const chunks: C[][] = [];
  for (let i = 0; i < chapters.length; i += maxPerCall) chunks.push(chapters.slice(i, i + maxPerCall));
  return chunks;
}

/** Every prompt needed for one book — one per element, in order. */
export function buildCataloguePrompts(book: ParsedEpub | CatalogueBook, chapters: CatalogueChapter[]): string[] {
  return chunkChaptersForCatalogue(chapters).map((chunk) => buildCataloguePrompt(book, chunk, chapters.length));
}

/** One call's prompt: one block per chapter, each carrying its opening.
 *
 *  `totalChapters` governs the excerpt size so a book split across several
 *  calls uses the same excerpt length in each — otherwise the last, shorter
 *  chunk would get longer excerpts than the rest and blow the budget it exists
 *  to enforce. */
export function buildCataloguePrompt(bookLike: ParsedEpub | CatalogueBook, chapters: CatalogueChapter[], totalChapters = chapters.length): string {
  const epub = asCatalogueBook(bookLike);
  const perChapter = excerptWordsFor(totalChapters);
  const blocks = chapters.map((c) => {
    const excerpt = epub.excerpt(c, perChapter).replace(/\s+/g, " ").trim();
    return `===CHAPTER ${c.ordinal}===\nTITLE: ${c.title}\nLENGTH: ${c.wordCount.toLocaleString("en-US")} words\nOPENING: ${excerpt}`;
  });
  return `BOOK: ${epub.title}\nAUTHOR: ${epub.author}\nCHAPTERS: ${chapters.length}\n\n${blocks.join("\n\n")}`;
}

export interface CatalogueEntry {
  summary: string;
  tags: string[];
}

/**
 * Read the model's answer back into `ordinal → { summary, tags }`.
 *
 * LENIENT ON PURPOSE, and the leniency is the whole design. A book must not
 * lose its place in the library because the model wrapped a label in asterisks
 * or skipped one block, so anything unrecognised is simply ABSENT from the map
 * and the caller decides what that means — scripts/index-library.ts marks a book
 * `needs_review` when fewer than half its chapters came back. The failure this
 * guards against is silent: a mis-parse writes an empty summary, and a chapter
 * with an empty summary is invisible to the selector for ever after.
 *
 * The ordinal is taken from the marker rather than from position, because a
 * model that drops or reorders a block would otherwise shift every summary onto
 * the wrong chapter — the same class of off-by-one that the chapter boundaries
 * themselves already sprang once.
 */
export function parseCatalogueResponse(raw: string): Map<number, CatalogueEntry> {
  const out = new Map<number, CatalogueEntry>();
  // split() on a capturing regex yields [preamble, ordinal, body, ordinal, …],
  // which discards any chatter before the first marker for free. Both the
  // English and the German marker are accepted: the prompt says CHAPTER, but a
  // model summarising German-adjacent material has been seen answering in the
  // input's own register, and a language drift must cost nothing.
  const parts = (raw || "").split(/===\s*(?:CHAPTER|KAPITEL)\s+(\d+)\s*===/i);
  for (let i = 1; i < parts.length; i += 2) {
    const ordinal = Number(parts[i]);
    const body = parts[i + 1] ?? "";
    if (!Number.isInteger(ordinal) || ordinal < 0) continue;
    // Labels tolerate bold/italic decoration, which models add unbidden — and
    // the decoration sits on BOTH sides of the colon (`**TAGS:** …`), so the
    // closing marks have to be eaten here. Leaving them to the per-tag trim
    // below does not work: it strips leading `**` but then stops at the space,
    // and the first tag comes back as `"Streuung` instead of `Streuung`.
    const summary = /(?:SUMMARY|ZUSAMMENFASSUNG)\s*\**\s*:\s*\**\s*([\s\S]*?)(?=\n\s*\**\s*TAGS\s*\**\s*:|$)/i.exec(body)?.[1] ?? "";
    const tagLine = /TAGS\s*\**\s*:\s*\**\s*(.*)/i.exec(body)?.[1] ?? "";
    const tags = tagLine
      .split(/[,;]/)
      // Whitespace is inside the class so quotes behind a space are still
      // reached, however the decoration was nested.
      .map((t) => t.replace(/^[\s*_"'“„]+|[\s*_"'”]+$/g, ""))
      .filter(Boolean)
      .slice(0, 8);
    const clean = summary.replace(/\s+/g, " ").replace(/^[\s*_]+|[\s*_]+$/g, "").trim();
    // A block that carried neither is not an answer — leaving it out of the map
    // is what lets the caller count what actually came back.
    if (clean || tags.length) out.set(ordinal, { summary: clean, tags });
  }
  return out;
}
