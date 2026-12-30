/**
 * EPUB reading and single-chapter extraction — the deterministic half of the
 * Abendkapitel feature (docs/daily-reading.md). No LLM, no network, no DB:
 * chapter boundaries come out of the book's own package document, which is why
 * the nightly pipeline never has to read a book to choose one.
 *
 * THE ONE THING THIS FILE EXISTS TO GET RIGHT — measured against the real
 * library, 2026-08-12:
 *
 *   A CHAPTER IS A BYTE RANGE IN THE CONCATENATED SPINE, NOT A SET OF FILES.
 *
 * The obvious reading — "the nav points at a file, that file is the chapter" —
 * is wrong, and wrong SILENTLY. "Thinking, Fast and Slow" points chapter 1 at
 * `…_split_005.html#filepos49531`, and that anchor sits 78% of the way through
 * a 7-word part-divider page; the chapter's text is in split_006, whose own end
 * anchor sits 99% through it. Treating the anchor's document as the chapter
 * yielded a seven-word chapter 1, dropped it as front matter, and shifted every
 * subsequent chapter TITLE one position onto the PREVIOUS chapter's text — with
 * no error anywhere. Reading systems don't work that way: they render the spine
 * as one continuous stream and an anchor is a position in it. So do we.
 *
 * That single rule also collapses what look like three different books into
 * one code path — one chapter per file, a chapter split across fifteen files,
 * and several chapters sharing one file are all just ranges.
 *
 * RELIABILITY OVER PRECISION — the owner's explicit call, and it decides every
 * judgement call below. A chapter that runs on into the next one still gets
 * read; a book that never arrives does not. So the five sample books are a
 * SAMPLE, not the specification, and parsing degrades down a ladder instead of
 * refusing: strict OPF → regex OPF; container.xml → any `.opf` in the archive;
 * nav.xhtml → NCX → chapters derived from the spine's own document splits;
 * declared spine → manifest order → any markup present. Encoding is sniffed
 * rather than assumed, because a mis-decode does not crash — it ships. Only DRM
 * and a non-archive still refuse, since nothing can be salvaged from either.
 * `npm run test:epub` §8 pins every rung; each one only ever runs on a book
 * nobody tested against.
 *
 * MEASURED AGAINST (five books, all EPUB **2** with `toc.ncx` — the EPUB3
 * `nav.xhtml` the spec assumed did not appear once, so NCX is a first-class
 * path here, not a fallback):
 *   Kahneman, Thinking Fast and Slow  40 ch · median 3.900 w · mid-file starts
 *   Willingham, Why Don't Students…   12 ch · median 8.500 w · mid-file starts
 *   Sapolsky, Behave                  20 ch · median 10.900 w · 555 spine items
 *   Aronson, The Social Animal         9 ch · median 19.700 w
 *   Brown, Make It Stick               8 ch · median 9.200 w
 *
 * SECTIONS (grep "^// §"):
 *   §1 Types, errors and constants · §2 Text and markup helpers · §3 Package document
 *   §4 Parsing · §5 Extraction · §6 Building the standalone chapter
 */
import { unzipSync, zipSync, strFromU8, strToU8, type Zippable } from "fflate";
import { XMLParser } from "fast-xml-parser";
import crypto from "crypto";
import path from "path";

// §1 Types, errors and constants
/** A position in the concatenated spine: which document, and how far into its
 *  raw markup. Offsets are into the RAW XHTML, because that is what an `#id`
 *  anchor addresses. */
export interface SpinePoint {
  spine: number;
  offset: number;
}

export interface EpubChapter {
  /** Stable index into ParsedEpub.chapters — what the database stores, so a
   *  chapter survives without persisting byte offsets that could drift. */
  ordinal: number;
  title: string;
  wordCount: number;
  from: SpinePoint;
  /** Exclusive. `spine === spine.length` means "to the end of the book". */
  to: SpinePoint;
  /** How many spine documents the chapter's text touches. */
  docs: number;
  /** Real text precedes this chapter's start inside its own document. */
  interior: boolean;
  /** Apparatus (cover, index, notes …) — never a reading recommendation. */
  matter: boolean;
}

export interface ParsedEpub {
  title: string;
  author: string;
  language: string;
  version: string;
  /** Where the chapter list came from. Every book in the real library so far is
   *  "ncx"; "spine" means the book named no chapters and they were derived from
   *  its document splits, so the boundaries are the file's, not the author's. */
  navKind: "nav.xhtml" | "ncx" | "spine";
  /** Spine document paths, in reading order, as zip keys. */
  spine: string[];
  chapters: EpubChapter[];
  files: Record<string, Uint8Array>;
  opfPath: string;
}

export class EpubError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EpubError";
  }
}

/** Nav entries that are apparatus, not reading. A word-count threshold alone
 *  does not catch these — "Index" runs to 4.977 words in the sample library and
 *  "Back Matter" to 36.653. English and German, because the library is both. */
export const MATTER =
  /^\s*(cover|title|copyright|contents|index|notes?\b|acknowledg|bibliograph|about the author|further reading|suggested reading|appendix|glossary|references|front matter|back matter|dedication|epigraph|foot ?notes|end ?notes|colophon|imprint|preface|foreword|eula\b|end user licen|list of (contributors|figures|tables|abbreviations)|contributors|subject index|author index|name index|titelseite|impressum|inhalt|register|anmerkungen|danksagung|literatur|anhang|glossar|widmung|umschlag|vorwort)/i;

/** Below this a nav entry is a divider page, not a chapter. */
export const MIN_CHAPTER_WORDS = 300;

// `removeNSPrefix` collapses dc:title → title and epub:type → type, so the
// namespace differences between EPUB2 and EPUB3 stop mattering to every reader.
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  textNodeName: "#text",
});

// §2 Text and markup helpers
function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Zip lookup tolerating case differences between manifest and archive — seen
 *  in the wild, and a miss reads as "this chapter is empty". */
function zipGet(files: Record<string, Uint8Array>, p: string): Uint8Array | null {
  if (files[p]) return files[p];
  const want = p.toLowerCase();
  for (const key of Object.keys(files)) if (key.toLowerCase() === want) return files[key];
  return null;
}

/** Resolve an href against the document that carried it, the way a reading
 *  system does: percent-decoded, posix-normalised, fragment split off. */
function resolveHref(fromDoc: string, href: string): { doc: string; fragment: string | null } {
  const [rawPath, fragment] = href.split("#");
  const baseDir = path.posix.dirname(fromDoc);
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    /* malformed escape — compare the raw form rather than failing the book */
  }
  const doc = path.posix.normalize(path.posix.join(baseDir === "." ? "" : baseDir, decoded));
  return { doc, fragment: fragment || null };
}

/** Visible text of XHTML. Feeds word counts and the LLM's reading of a
 *  chapter — not a renderer. */
export function xhtmlToText(xhtml: string): string {
  return xhtml
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    // TWO newlines, not one: these are block boundaries, and a single \n is
    // indistinguishable from a soft wrap. Any consumer splitting paragraphs on
    // /\n{2,}/ collapsed a whole chapter into one block. The final collapse
    // below caps runs at two, so this cannot inflate spacing, and word counts
    // are unaffected (countWords splits on /\s+/).
    .replace(/<\/(p|div|h[1-6]|li|tr|td|section|blockquote)\s*>/gi, "\n\n")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    // INLINE tags vanish rather than becoming a space. Typesetters break words
    // across <span>s and Calibre drops empty <a> anchors mid-word, so a blanket
    // tag-to-space turned "probabilities" into "pr obabilities" and split the
    // very word a chapter anchor was buried in — inflating word counts and
    // handing the nightly reader a text with holes punched through it.
    .replace(/<\/?(span|a|em|i|b|strong|sup|sub|small|font|u|cite|code|abbr|q|mark)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&(amp|lt|gt|quot|apos|#39);/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

export function countWords(text: string): number {
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

/**
 * Decode a text document out of the archive.
 *
 * EPUB mandates UTF-8 or UTF-16, and plenty of real files ignore that — older
 * German titles ship Windows-1252, and a mis-decode is not a crash but
 * something worse: a chapter full of "Ã¼" that parses, indexes and gets served
 * looking almost right. So the byte-order mark is honoured first, then whatever
 * the XML declaration or `<meta charset>` claims, and UTF-8 is merely the last
 * assumption rather than the only one.
 */
export function decodeDoc(bytes: Uint8Array): string {
  try {
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return new TextDecoder("utf-8").decode(bytes.subarray(3));
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
    // The declaration itself is ASCII in every encoding that could plausibly
    // appear here, so it can be read before deciding how to read the rest.
    const head = new TextDecoder("ascii").decode(bytes.subarray(0, 1024));
    const m = /encoding\s*=\s*["']([\w-]+)["']|charset\s*=\s*["']?([\w-]+)/i.exec(head);
    const label = (m?.[1] || m?.[2] || "").toLowerCase();
    if (label && !/^utf-?8$/.test(label)) {
      try {
        return new TextDecoder(label).decode(bytes);
      } catch {
        /* a label this runtime does not know — fall through to UTF-8 */
      }
    }
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return strFromU8(bytes);
  }
}

/** Byte offset of `id="<anchor>"` in raw XHTML. Attribute order and quoting
 *  vary between producers, so this matches loosely. */
function anchorOffset(xhtml: string, anchor: string): number {
  const escaped = anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\bid\\s*=\\s*["']${escaped}["']`, "i").exec(xhtml);
  return m ? m.index : -1;
}

/** Back up from a position INSIDE a tag to that tag's opening `<`.
 *
 *  An `id=` match points at the attribute, not at the element, so cutting there
 *  slices an opening tag in half and the remains of its attribute list become
 *  visible text: a real extraction opened with
 *  `id="filepos264857" class="calibre6">le."` printed as prose. */
function tagStart(raw: string, offset: number): number {
  const lt = raw.lastIndexOf("<", offset);
  const gt = raw.lastIndexOf(">", offset);
  return lt > gt && lt >= 0 ? lt : offset;
}

/** Structural chapter boundaries: a heading, a section, or an explicit page
 *  break (Calibre writes `class="mbppagebreak"`, others `page-break-before`). */
const STRUCTURAL_BOUNDARY = /<(?:h[1-6]|section)\b|<[a-zA-Z]+[^>]*(?:class|style)\s*=\s*["'][^"']*(?:mbppagebreak|page-?break)/i;
const PAGE_BREAK_G = /<[a-zA-Z]+[^>]*(?:class|style)\s*=\s*["'][^"']*(?:mbppagebreak|page-?break)/gi;
const HEADING = /<h[1-6]\b/i;
/** How far past an anchor a HEADING may sit, and how much text may be skipped
 *  to reach it. Deliberately tight: a heading can also be a section heading
 *  inside a chapter, so this must not become a hunt for a nicer start. */
const SNAP_WINDOW_CHARS = 6000;
const SNAP_MAX_SKIP_WORDS = 150;
/** A page break that ENDS its document is a far stronger signal than a heading,
 *  so it earns a longer reach — see snapForward. */
const SNAP_TERMINATOR_MAX_SKIP_WORDS = 600;
/** How little may follow a page break for it to count as ending the document. */
const TERMINATOR_TAIL_WORDS = 30;

/**
 * Move a chapter's start forward to the real structural boundary just after it.
 *
 * Needed because a ToC anchor is not always where the chapter begins. In
 * "Thinking, Fast and Slow" — a Kindle file converted by Calibre — chapter 9's
 * anchor is an EMPTY `<a>` dropped in the MIDDLE OF A WORD inside chapter 8's
 * closing quote box (`…leadership ro<a id="filepos264857"></a>le."`), because
 * the `filepos` values are byte positions from the original MOBI. The chapter
 * actually starts at the page break 55 words later. Cutting at the anchor gave
 * every chapter a tail of the previous one and a heading 16–27 words in.
 *
 * How early the anchor lands varies, so there are two rules, strongest first.
 *
 * 1. A PAGE BREAK THAT ENDS THE DOCUMENT. Measured in the Kahneman file: 65
 *    page breaks across 65 documents — exactly one each, 51 of them in the last
 *    10% — so there it is a document terminator and never a mid-chapter break.
 *    When the anchor sits before one, the chapter plainly begins in the NEXT
 *    document, and the tail in between belongs to the previous chapter. Its
 *    anchors miss by up to ~300 words (chapters 26–38 begin mid-word, e.g.
 *    "Many sch|olars"), which is why this rule reaches further than rule 2.
 *    Two guards keep it from eating a real chapter that merely happens to end
 *    its document: the skipped text must carry NO heading, and must stay under
 *    SNAP_TERMINATOR_MAX_SKIP_WORDS.
 *
 * 2. Otherwise a nearby heading or section, on the tight budget above.
 *
 * Bounded on purpose: if no boundary turns up close by, or reaching it would
 * skip real prose, the anchor stands. A book whose anchors are already exact
 * finds its boundary at offset 0 and is untouched.
 */
function snapForward(raw: string, offset: number): number {
  if (offset <= 0) return offset;

  // 1. The document-terminating page break.
  let lastBreak = -1;
  PAGE_BREAK_G.lastIndex = 0;
  for (const m of raw.matchAll(PAGE_BREAK_G)) lastBreak = m.index;
  if (
    lastBreak > offset &&
    countWords(xhtmlToText(raw.slice(lastBreak))) <= TERMINATOR_TAIL_WORDS
  ) {
    const skipped = raw.slice(offset, lastBreak);
    if (!HEADING.test(skipped) && countWords(xhtmlToText(skipped)) <= SNAP_TERMINATOR_MAX_SKIP_WORDS) return lastBreak;
  }

  // 2. A nearby heading or section.
  const window = raw.slice(offset, offset + SNAP_WINDOW_CHARS);
  const m = STRUCTURAL_BOUNDARY.exec(window);
  if (!m || m.index === 0) return offset;
  if (countWords(xhtmlToText(window.slice(0, m.index))) > SNAP_MAX_SKIP_WORDS) return offset;
  return offset + m.index;
}

// §3 Package document

interface Manifest {
  byId: Map<string, { doc: string; mediaType: string; properties: string }>;
}

interface NavEntry {
  label: string;
  doc: string;
  fragment: string | null;
  depth: number;
}

/** EPUB3 nav.xhtml. */
function readNav3(files: Record<string, Uint8Array>, navDoc: string): NavEntry[] {
  const raw = zipGet(files, navDoc);
  if (!raw) return [];
  const xhtml = decodeDoc(raw);
  const entries: NavEntry[] = [];

  const walkOl = (ol: unknown, depth: number): void => {
    for (const li of asArray((ol as { li?: unknown })?.li as never)) {
      const item = li as Record<string, unknown>;
      const a = asArray(item.a as never)[0] as Record<string, unknown> | undefined;
      const href = a?.["@_href"] as string | undefined;
      if (href) {
        const label = xhtmlToText(String(a?.["#text"] ?? "")) || "(unnamed)";
        const { doc, fragment } = resolveHref(navDoc, href);
        entries.push({ label, doc, fragment, depth });
      }
      if (item.ol) walkOl(item.ol, depth + 1);
    }
  };

  const collect = (node: unknown, name: string): Record<string, never>[] => {
    const found: Record<string, never>[] = [];
    const visit = (n: unknown) => {
      if (!n || typeof n !== "object") return;
      for (const [key, value] of Object.entries(n as Record<string, unknown>)) {
        if (key === name) found.push(...(asArray(value as never) as Record<string, never>[]));
        if (value && typeof value === "object") for (const child of asArray(value as never)) visit(child);
      }
    };
    visit(node);
    return found;
  };

  try {
    const navs = collect(parser.parse(xhtml), "nav");
    const toc = navs.find((n) => String(n["@_type"] ?? "").includes("toc")) ?? navs[0];
    if (toc) {
      walkOl((toc as { ol?: unknown }).ol, 0);
      if (entries.length) return entries;
    }
  } catch {
    /* fall through to the anchor scan */
  }

  // Some producers ship a nav that renders in a browser but upsets a strict
  // parser; anchor order in the file is still the reading order.
  for (const m of xhtml.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = xhtmlToText(m[2]);
    if (!label) continue;
    const { doc, fragment } = resolveHref(navDoc, m[1]);
    entries.push({ label, doc, fragment, depth: 0 });
  }
  return entries;
}

/** EPUB2 toc.ncx — the only shape the real library actually ships. */
function readNav2(files: Record<string, Uint8Array>, ncxDoc: string): NavEntry[] {
  const raw = zipGet(files, ncxDoc);
  if (!raw) return [];
  const entries: NavEntry[] = [];
  const walk = (points: unknown, depth: number): void => {
    for (const p of asArray(points as never)) {
      const point = p as Record<string, unknown>;
      const src = (asArray(point.content as never)[0] as Record<string, unknown> | undefined)?.["@_src"] as string | undefined;
      const labelNode = asArray(point.navLabel as never)[0] as Record<string, unknown> | undefined;
      const label =
        xhtmlToText(String((asArray(labelNode?.text as never)[0] as Record<string, unknown>)?.["#text"] ?? labelNode?.text ?? "")) ||
        "(unnamed)";
      if (src) {
        const { doc, fragment } = resolveHref(ncxDoc, src);
        entries.push({ label, doc, fragment, depth });
      }
      if (point.navPoint) walk(point.navPoint, depth + 1);
    }
  };
  try {
    walk(parser.parse(decodeDoc(raw))?.ncx?.navMap?.navPoint, 0);
  } catch {
    return [];
  }
  return entries;
}

/** Encryption that covers real content (DRM) versus font obfuscation, which is
 *  legitimate and harmless. */
export function isDrmEncrypted(files: Record<string, Uint8Array>): { encrypted: boolean; detail: string } {
  const raw = zipGet(files, "META-INF/encryption.xml");
  if (!raw) return { encrypted: false, detail: "" };
  const targets = [...decodeDoc(raw).matchAll(/URI\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const nonFont = targets.filter((t) => !/\.(ttf|otf|woff2?)$/i.test(t));
  return nonFont.length
    ? { encrypted: true, detail: `${nonFont.length} encrypted non-font resource(s), e.g. ${nonFont[0]}` }
    : { encrypted: false, detail: `font obfuscation only (${targets.length})` };
}

/** Words a fallback "chapter" aims for when the book names none itself. Large
 *  enough that a 555-document book does not become 555 chapters. */
const FALLBACK_BLOCK_WORDS = 2000;

/** One tag's attributes, keyed the way XMLParser writes them. */
type Attrs = Record<string, string | undefined>;

/** The slice of a package document this file reads. Deliberately loose: it is
 *  satisfied both by XMLParser's output and by loosePackage's regex reading. */
interface PackageDoc {
  "@_version"?: string;
  metadata?: Record<string, unknown>;
  manifest?: { item?: unknown };
  spine?: { itemref?: unknown; "@_toc"?: string };
}

/** Attributes of one tag, in the shape XMLParser would have produced. */
function looseAttrs(tag: string): Attrs {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)) out[`@_${m[1].replace(/^.*:/, "")}`] = m[2];
  return out;
}

/**
 * Read a package document with regexes when the XML parser refuses it.
 *
 * Reliability over elegance: a single stray `&` or an unescaped attribute makes
 * a strict parser reject an OPF that every e-reader on earth opens happily, and
 * that must cost the book its niceties, not its place in the library.
 */
function loosePackage(xml: string): PackageDoc {
  const text = (tag: string): string => {
    const m = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, "i").exec(xml);
    return m ? xhtmlToText(m[1]).trim() : "";
  };
  const manifestBlock = /<manifest\b[^>]*>([\s\S]*?)<\/manifest>/i.exec(xml)?.[1] ?? xml;
  const spineBlock = /<spine\b[^>]*>([\s\S]*?)<\/spine>/i.exec(xml)?.[1] ?? "";
  return {
    "@_version": /<package\b[^>]*\bversion\s*=\s*["']([^"']+)["']/i.exec(xml)?.[1] ?? "?",
    metadata: { title: text("title"), creator: text("creator"), language: text("language") },
    manifest: { item: [...manifestBlock.matchAll(/<item\b([^>]*)>/gi)].map((m) => looseAttrs(m[1])) },
    spine: {
      itemref: [...spineBlock.matchAll(/<itemref\b([^>]*)>/gi)].map((m) => looseAttrs(m[1])),
      "@_toc": /<spine\b[^>]*\btoc\s*=\s*["']([^"']+)["']/i.exec(xml)?.[1],
    },
  };
}

/** A document's own title: its first heading, else its `<title>`. */
function docTitle(raw: string): string {
  for (const re of [/<h[1-6][^>]*>([\s\S]{0,400}?)<\/h[1-6]>/i, /<title[^>]*>([\s\S]{0,400}?)<\/title>/i]) {
    const m = re.exec(raw);
    const t = m ? xhtmlToText(m[1]).trim() : "";
    if (t) return t.slice(0, 120);
  }
  return "";
}

/**
 * Invent a chapter list from the spine when the book names none.
 *
 * The last rung of the ladder, and the reason a book with a broken, missing or
 * unparseable table of contents still reaches the e-reader. Boundaries are then
 * only as good as the file's own document splits — which is exactly the
 * trade the owner asked for: a chapter that runs on into the next one is worth
 * far more than a book that never arrives.
 *
 * Documents are accumulated until a block is substantial, so a book split into
 * hundreds of tiny fragments yields readable chapters rather than hundreds of
 * paragraph-sized ones.
 */
function spineFallbackEntries(files: Record<string, Uint8Array>, spine: string[]): NavEntry[] {
  const entries: NavEntry[] = [];
  let pending = 0; // words in the block currently open
  for (const doc of spine) {
    const bytes = zipGet(files, doc);
    const raw = bytes ? decodeDoc(bytes) : "";
    const words = countWords(xhtmlToText(raw));
    const substantial = words >= MIN_CHAPTER_WORDS;
    // A document big enough to read on its own IS a chapter. Only runs of
    // fragments are glued together, and only until the block is worth opening —
    // otherwise a book split every few paragraphs becomes hundreds of chapters,
    // and a book of two long documents becomes one.
    if (substantial || pending === 0) {
      entries.push({ label: docTitle(raw) || `Section ${entries.length + 1}`, doc, fragment: null, depth: 0 });
      pending = substantial ? 0 : words;
      continue;
    }
    pending += words;
    if (pending >= FALLBACK_BLOCK_WORDS) pending = 0;
  }
  return entries;
}

// §4 Parsing

export function parseEpub(bytes: Uint8Array): ParsedEpub {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch (err) {
    throw new EpubError(`not readable as a zip: ${err instanceof Error ? err.message : err}`);
  }

  const drm = isDrmEncrypted(files);
  if (drm.encrypted) throw new EpubError(`DRM-encrypted: ${drm.detail}`);

  // The rootfile pointer, with two fallbacks: a container.xml the parser
  // dislikes is read with a regex, and a missing one is answered by finding the
  // package document in the archive. Both happen in files that read perfectly
  // well on a device.
  let opfPath = "";
  const containerRaw = zipGet(files, "META-INF/container.xml");
  if (containerRaw) {
    const xml = decodeDoc(containerRaw);
    try {
      opfPath = asArray(parser.parse(xml)?.container?.rootfiles?.rootfile)[0]?.["@_full-path"] ?? "";
    } catch {
      /* regex below */
    }
    if (!opfPath) opfPath = /full-path\s*=\s*["']([^"']+)["']/i.exec(xml)?.[1] ?? "";
  }
  if (!opfPath || !zipGet(files, opfPath)) {
    const found = Object.keys(files).find((f) => /\.opf$/i.test(f));
    if (found) opfPath = found;
  }
  if (!opfPath) throw new EpubError("no package document (.opf) anywhere in the archive");

  const opfRaw = zipGet(files, opfPath);
  if (!opfRaw) throw new EpubError(`rootfile ${opfPath} missing from the archive`);
  const opfXml = decodeDoc(opfRaw);
  // Strict parse first, regexes if it refuses — see loosePackage.
  let pkg: PackageDoc | undefined;
  try {
    pkg = parser.parse(opfXml)?.package as PackageDoc | undefined;
  } catch {
    pkg = undefined;
  }
  if (!pkg || !pkg.manifest) pkg = loosePackage(opfXml);
  if (!pkg) throw new EpubError(`${opfPath} is not a package document`);

  const meta = pkg.metadata ?? {};
  const pick = (v: unknown): string => {
    const first = asArray(v as never)[0] as unknown;
    if (typeof first === "string") return first;
    if (first && typeof first === "object") return String((first as Record<string, unknown>)["#text"] ?? "");
    return "";
  };

  const manifest: Manifest = { byId: new Map() };
  for (const item of asArray(pkg.manifest?.item) as Attrs[]) {
    const id = item["@_id"];
    const href = item["@_href"];
    if (!id || !href) continue;
    manifest.byId.set(id, {
      doc: resolveHref(opfPath, href).doc,
      mediaType: item["@_media-type"] ?? "",
      properties: item["@_properties"] ?? "",
    });
  }

  const spine: string[] = [];
  for (const ref of asArray(pkg.spine?.itemref) as Attrs[]) {
    const idref = ref["@_idref"];
    const entry = idref ? manifest.byId.get(idref) : undefined;
    if (entry) spine.push(entry.doc);
  }
  // No spine, or one whose idrefs resolve to nothing: fall back to every
  // content document the manifest declares, in manifest order. Worse reading
  // order than a real spine, but a book rather than an exception.
  if (!spine.length) {
    for (const [, item] of manifest.byId) {
      if (/xhtml|html/i.test(item.mediaType) || /\.x?html?$/i.test(item.doc)) spine.push(item.doc);
    }
  }
  // Last resort: whatever markup the archive holds at all.
  if (!spine.length) {
    for (const key of Object.keys(files)) if (/\.x?html?$/i.test(key)) spine.push(key);
  }
  if (!spine.length) throw new EpubError("the archive holds no readable documents");

  // Nav: EPUB3 first by declaration, then the NCX — which is what every book in
  // the real library actually uses.
  let nav: NavEntry[] = [];
  let navKind: ParsedEpub["navKind"] = "spine";
  for (const [, item] of manifest.byId) {
    if (item.properties.split(/\s+/).includes("nav")) {
      nav = readNav3(files, item.doc);
      if (nav.length) navKind = "nav.xhtml";
      break;
    }
  }
  if (!nav.length && pkg.spine?.["@_toc"]) {
    const ncx = manifest.byId.get(pkg.spine["@_toc"]);
    if (ncx) nav = readNav2(files, ncx.doc);
    if (nav.length) navKind = "ncx";
  }
  if (!nav.length) {
    for (const [, item] of manifest.byId) {
      if (item.mediaType === "application/x-dtbncx+xml") {
        nav = readNav2(files, item.doc);
        if (nav.length) navKind = "ncx";
        break;
      }
    }
  }
  // Nothing usable named the chapters: derive them from the spine rather than
  // refuse the book. Reliability beats precision here by the owner's explicit
  // call — a chapter that runs into the next one still gets read; a book that
  // never enters the catalogue never does.
  if (!nav.length) {
    nav = spineFallbackEntries(files, spine);
    navKind = "spine";
  }
  if (!nav.length) throw new EpubError("no navigation and no readable spine documents");

  const epub: ParsedEpub = {
    title: pick(meta.title) || "(untitled)",
    author: pick(meta.creator) || "(unknown)",
    language: pick(meta.language) || "en",
    version: String(pkg["@_version"] ?? "?"),
    navKind,
    spine,
    chapters: [],
    files,
    opfPath,
  };
  epub.chapters = buildChapters(epub, nav);
  return epub;
}

function buildChapters(epub: ParsedEpub, nav: NavEntry[]): EpubChapter[] {
  // Top-level nav entries are the chapters; deeper levels are sections within
  // one. A nav that is entirely nested keeps everything.
  const topLevel = nav.filter((e) => e.depth === 0);
  const flat = topLevel.length >= 3 ? topLevel : nav;

  const spineIndex = new Map<string, number>();
  epub.spine.forEach((doc, i) => {
    if (!spineIndex.has(doc)) spineIndex.set(doc, i);
  });

  const rawCache = new Map<string, string>();
  const rawOf = (doc: string): string => {
    if (!rawCache.has(doc)) {
      const bytes = zipGet(epub.files, doc);
      rawCache.set(doc, bytes ? decodeDoc(bytes) : "");
    }
    return rawCache.get(doc)!;
  };

  // Entries that point outside the spine are dropped FIRST, so a chapter's
  // extent is bounded by the next real chapter rather than by an unresolvable
  // neighbour that would silently truncate it.
  const onSpine = (entries: NavEntry[]) =>
    entries
      .map((e) => ({ ...e, spine: spineIndex.get(e.doc) }))
      .filter((e): e is NavEntry & { spine: number } => e.spine !== undefined);

  let resolved = onSpine(flat);
  // A navigation whose every entry points outside the spine — broken relative
  // paths, a ToC referring to files the archive does not carry — would leave
  // the book with no chapters at all. Derive them from the spine instead.
  if (!resolved.length) resolved = onSpine(spineFallbackEntries(epub.files, epub.spine));

  const starts: SpinePoint[] = resolved.map((e) => {
    const raw = rawOf(epub.spine[e.spine]);
    const at = e.fragment ? anchorOffset(raw, e.fragment) : 0;
    if (at <= 0) return { spine: e.spine, offset: 0 };
    // Never cut inside a tag, then move to the real boundary if one sits just
    // ahead — see tagStart and snapForward for what each repairs.
    return { spine: e.spine, offset: snapForward(raw, tagStart(raw, at)) };
  });

  return resolved.map((entry, i) => {
    const from = starts[i];
    // The last chapter runs to the end of the spine — the same rule a reading
    // system applies when nothing follows.
    const to = starts[i + 1] ?? { spine: epub.spine.length, offset: 0 };

    let wordCount = 0;
    let docs = 0;
    for (let s = from.spine; s <= Math.min(to.spine, epub.spine.length - 1); s++) {
      const raw = rawOf(epub.spine[s]);
      const a = s === from.spine ? from.offset : 0;
      const b = s === to.spine ? to.offset : raw.length;
      if (b <= a) continue; // the range ends exactly where this document begins
      wordCount += countWords(xhtmlToText(raw.slice(a, b)));
      docs++;
    }

    // A boundary is INTERIOR when real text precedes it in its own document —
    // the case that makes extraction hard. Merely carrying a fragment is not
    // the test: plenty of books point at `ch1.xhtml#top`, where the anchor is a
    // scroll target at position ~0 and the chapter is still the whole file.
    const interior = from.offset > 0 && countWords(xhtmlToText(rawOf(epub.spine[from.spine]).slice(0, from.offset))) >= 20;

    return {
      ordinal: i,
      title: entry.label,
      wordCount,
      from,
      to,
      docs,
      interior,
      matter: MATTER.test(entry.label),
    };
  });
}

/** The chapters worth recommending: apparatus and divider pages removed. */
export function readableChapters(epub: ParsedEpub): EpubChapter[] {
  return epub.chapters.filter((c) => !c.matter && c.wordCount >= MIN_CHAPTER_WORDS);
}

// §5 Extraction

const VOID_ELEMENTS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

/**
 * Make a slice of XHTML well-formed again. Cutting at an arbitrary byte offset
 * leaves tags open at the end and orphan closers at the start, and an EPUB
 * reader is entitled to reject that outright.
 *
 * Orphan closing tags are dropped, and whatever is still open at the end is
 * closed in reverse order. Deliberately a scanner, not a parser: it must not
 * fail on the malformed markup it exists to repair.
 */
export function balanceHtml(fragment: string): string {
  const stack: string[] = [];
  let out = "";
  let last = 0;
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>])*?)(\/?)>/g;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(fragment))) {
    const [full, closing, rawName, , selfClose] = m;
    const name = rawName.toLowerCase();
    out += fragment.slice(last, m.index);
    last = m.index + full.length;

    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at === -1) continue; // orphan closer from before the cut — drop it
      // Close anything left dangling inside it, then the element itself.
      for (let i = stack.length - 1; i > at; i--) out += `</${stack[i]}>`;
      out += `</${name}>`;
      stack.length = at;
      continue;
    }

    out += full;
    if (!selfClose && !VOID_ELEMENTS.has(name)) stack.push(name);
  }

  out += fragment.slice(last);
  for (let i = stack.length - 1; i >= 0; i--) out += `</${stack[i]}>`;
  return out;
}

/** Body content of an XHTML document, or the fragment unchanged if the slice
 *  never contained the wrapper. */
function bodyInner(fragment: string): string {
  const open = /<body\b[^>]*>/i.exec(fragment);
  let inner = open ? fragment.slice(open.index + open[0].length) : fragment;
  const close = inner.search(/<\/body\s*>/i);
  if (close >= 0) inner = inner.slice(0, close);
  // A slice may still carry a stray </html> or a doctype from the file head.
  return inner.replace(/<\/?(html|head|body)\b[^>]*>/gi, "").replace(/<!DOCTYPE[^>]*>/gi, "");
}

/** The chapter's raw markup, one balanced fragment per spine document it
 *  touches, paired with the document it came from (needed to resolve that
 *  fragment's relative image and stylesheet references). */
export function chapterFragments(epub: ParsedEpub, chapter: EpubChapter): { doc: string; html: string }[] {
  const parts: { doc: string; html: string }[] = [];
  for (let s = chapter.from.spine; s <= Math.min(chapter.to.spine, epub.spine.length - 1); s++) {
    const doc = epub.spine[s];
    const bytes = zipGet(epub.files, doc);
    if (!bytes) continue;
    const raw = decodeDoc(bytes);
    const a = s === chapter.from.spine ? chapter.from.offset : 0;
    const b = s === chapter.to.spine ? chapter.to.offset : raw.length;
    if (b <= a) continue;
    const html = balanceHtml(bodyInner(raw.slice(a, b))).trim();
    if (html) parts.push({ doc, html });
  }
  return parts;
}

/** Plain text of a chapter — what the nightly Judge call actually reads. */
export function chapterText(epub: ParsedEpub, chapter: EpubChapter): string {
  return chapterFragments(epub, chapter)
    .map((p) => xhtmlToText(p.html))
    .join("\n\n")
    .trim();
}

/** The opening of a chapter, for the ingestion call that writes its summary and
 *  tags. Titles alone make a selector guess; the first few hundred words are
 *  what make it choose well. */
export function chapterExcerpt(epub: ParsedEpub, chapter: EpubChapter, words = 500): string {
  const all = chapterText(epub, chapter).split(/\s+/);
  return all.length <= words ? all.join(" ") : `${all.slice(0, words).join(" ")} …`;
}

// §6 Building the standalone chapter

const MIME_BY_EXT: Record<string, string> = {
  ".xhtml": "application/xhtml+xml",
  ".html": "application/xhtml+xml",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * A standalone, valid EPUB 3 holding exactly one chapter — what lands on the
 * e-reader.
 *
 * Assets (images, stylesheets, fonts) referenced by the chapter are copied in
 * and their references rewritten to a flat `assets/` directory, because the
 * fragments can come from several source directories at once and would
 * otherwise collide or dangle. A reference that cannot be resolved is left
 * alone: a missing figure is a cosmetic loss, a crash is not.
 *
 * NOTE the zip layout: `mimetype` MUST be the first entry and MUST be stored
 * uncompressed (level 0). Readers that check this reject the file outright, and
 * it is the classic way a hand-built EPUB fails on a device but opens fine on a
 * desktop.
 */
export function buildChapterEpub(epub: ParsedEpub, chapter: EpubChapter): Uint8Array {
  let fragments = chapterFragments(epub, chapter);
  if (!fragments.length) {
    // The balanced slice came out empty — a range that lands between elements,
    // or markup the scanner reduced to nothing. Fall back to the whole
    // documents the chapter touches: too much text beats no chapter at all.
    fragments = [];
    for (let s = chapter.from.spine; s <= Math.min(chapter.to.spine, epub.spine.length - 1); s++) {
      const bytes = zipGet(epub.files, epub.spine[s]);
      if (!bytes) continue;
      const html = bodyInner(decodeDoc(bytes)).trim();
      if (html) fragments.push({ doc: epub.spine[s], html });
    }
  }
  if (!fragments.length) throw new EpubError(`chapter ${chapter.ordinal} ("${chapter.title}") has no content`);

  const assets = new Map<string, { data: Uint8Array; mediaType: string }>(); // flat name → bytes
  const seen = new Map<string, string>(); // source zip path → flat name

  const rewrite = (html: string, fromDoc: string): string =>
    html.replace(/\b(src|href)\s*=\s*["']([^"']+)["']/gi, (whole, attr: string, value: string) => {
      if (/^(https?:|data:|mailto:|#)/i.test(value)) return whole;
      const { doc } = resolveHref(fromDoc, value);
      let flat = seen.get(doc);
      if (!flat) {
        const bytes = zipGet(epub.files, doc);
        if (!bytes) return whole; // dangling reference — leave it be
        const ext = path.posix.extname(doc).toLowerCase();
        // Other XHTML documents are NOT copied: this book is one chapter, and a
        // link into a document that is not here would dangle anyway.
        if (ext === ".xhtml" || ext === ".html") return whole;
        flat = `${assets.size}-${path.posix.basename(doc)}`.replace(/[^\w.-]/g, "_");
        assets.set(flat, { data: bytes, mediaType: MIME_BY_EXT[ext] ?? "application/octet-stream" });
        seen.set(doc, flat);
      }
      return `${attr}="assets/${flat}"`;
    });

  const body = fragments.map((f) => rewrite(f.html, f.doc)).join("\n");
  const title = chapter.title.trim() || `Chapter ${chapter.ordinal + 1}`;
  // Deterministic identifier: the same chapter of the same book rebuilds to the
  // same book id, so a retried evening does not look like a different book to
  // the reader's library.
  const uid = crypto.createHash("sha1").update(`${epub.title}\u0000${chapter.ordinal}\u0000${title}`).digest("hex");

  return assembleChapterEpub({
    title,
    author: epub.author,
    bookTitle: epub.title,
    language: epub.language,
    bodyHtml: body,
    assets,
    uid,
  });
}

/** What the two chapter builders hand the assembler. */
export interface ChapterEpubParts {
  /** The chapter's title — dc:title and the nav entry. */
  title: string;
  author: string;
  /** The book the chapter came from — dc:source. */
  bookTitle: string;
  language: string;
  /** XHTML BODY content (no html/body wrapper), already well-formed. */
  bodyHtml: string;
  /** Flat asset name → bytes, referenced from bodyHtml as `assets/<name>`. */
  assets?: Map<string, { data: Uint8Array; mediaType: string }>;
  /** Deterministic id hash (sha1 hex) — same chapter rebuilds to the same book id. */
  uid: string;
}

/**
 * A standalone, valid EPUB 3 holding one chapter — shared by the EPUB slicer
 * (buildChapterEpub) and the PDF-to-EPUB builder (pdf-book.ts), so the zip
 * layout rules live in exactly one place:
 *
 *   `mimetype` MUST be the first entry and MUST be stored uncompressed.
 *   Readers that check reject the file outright otherwise — the classic way a
 *   hand-built EPUB opens on a desktop and fails on the device.
 */
export function assembleChapterEpub(p: ChapterEpubParts): Uint8Array {
  const assets = p.assets ?? new Map<string, { data: Uint8Array; mediaType: string }>();
  const uid = p.uid.padEnd(32, "0");
  const lang = p.language || "en";

  const chapterXhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(lang)}">
<head><meta charset="utf-8"/><title>${escapeXml(p.title)}</title></head>
<body>
<section epub:type="chapter">
${p.bodyHtml}
</section>
</body></html>`;

  const manifestItems = [
    `<item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    ...[...assets.entries()].map(
      ([name, a], i) => `<item id="asset${i}" href="assets/${escapeXml(name)}" media-type="${a.mediaType}"/>`,
    ),
  ].join("\n    ");

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${escapeXml(lang)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:${uid.slice(0, 8)}-${uid.slice(8, 12)}-${uid.slice(12, 16)}-${uid.slice(16, 20)}-${uid.slice(20, 32)}</dc:identifier>
    <dc:title>${escapeXml(p.title)}</dc:title>
    <dc:creator>${escapeXml(p.author)}</dc:creator>
    <dc:language>${escapeXml(lang)}</dc:language>
    <dc:source>${escapeXml(p.bookTitle)}</dc:source>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    ${manifestItems}
  </manifest>
  <spine>
    <itemref idref="chapter"/>
  </spine>
</package>`;

  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(lang)}">
<head><meta charset="utf-8"/><title>${escapeXml(p.title)}</title></head>
<body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">${escapeXml(p.title)}</a></li></ol></nav></body></html>`;

  const zip: Zippable = {
    // FIRST and STORED — see the note above.
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/nav.xhtml": strToU8(nav),
    "OEBPS/chapter.xhtml": strToU8(chapterXhtml),
  };
  for (const [name, a] of assets) zip[`OEBPS/assets/${name}`] = a.data;

  return zipSync(zip);
}

/** Filesystem-safe name for the chapter file dropped in Drive / offered for
 *  download: `2026-08-12 — Kahneman — Kap 9 Answering an Easier Question.epub` */
export function chapterFileName(
  book: { author: string },
  chapter: { title: string },
  forDate?: Date,
  /** "epub" for a cut EPUB chapter, "pdf" for a page-sliced PDF one. */
  ext: "epub" | "pdf" = "epub",
): string {
  const surname = (book.author.split(",")[0] || book.author).trim();
  const date = forDate ? forDate.toISOString().slice(0, 10) : "";
  const safe = (s: string) => s.replace(/[/\\?%*:|"<>]/g, "").replace(/\s+/g, " ").trim();
  return `${date ? `${date} — ` : ""}${safe(surname)} — ${safe(chapter.title).slice(0, 80)}.${ext}`;
}
