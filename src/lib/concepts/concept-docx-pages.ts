/**
 * Word files for the Konzept-Lernen team engine's intake (book §5.2.1 step 10, D46): real page
 * breaks where the file has any, else pseudo-pages cut at paragraph ends; headings title their
 * page, list paragraphs become „- “ bullets, table rows „a | b | c“; drawings are counted, never
 * read (a figure needs the PDF). fflate unzips, fast-xml-parser reads `word/document.xml`.
 */
import { XMLParser } from "fast-xml-parser";
import { strFromU8, unzipSync } from "fflate";
import { DOC_PAGE_MAX, SourceRefusal, TITLE_MAX, draftOf, errText, type SourcePageDraft } from "@/lib/concepts/concept-page-model";

/** A Word file without page breaks is cut into pages of at most this many characters. */
const DOCX_PSEUDO = 2_500;

export interface DocxPages { pages: SourcePageDraft[]; realBreaks: boolean; drawings: number; warnings: string[] }

const DOCX_XML = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, preserveOrder: true, trimValues: false, parseTagValue: false });
type XNode = Record<string, unknown>;
const tagOf = (n: XNode) => Object.keys(n).find((k) => k !== ":@") ?? "";
const kidsOf = (n: XNode | undefined): XNode[] => {
  const v = n ? n[tagOf(n)] : undefined;
  return Array.isArray(v) ? (v as XNode[]) : [];
};
const childOf = (n: XNode | undefined, tag: string) => kidsOf(n).find((c) => tagOf(c) === tag);
const attrOf = (n: XNode | undefined, name: string) => (n?.[":@"] as Record<string, string> | undefined)?.[`@_${name}`];

const PAGE = Symbol("page");
/** Never text: properties, deletions, field codes, the VML fallback that repeats a drawing's text
 *  box (mc:Choice is read), reference marks. */
const SKIP = new Set(["rPr", "pPr", "tcPr", "trPr", "tblPr", "tblGrid", "sectPr", "del", "delText", "moveFrom", "instrText", "fldChar", "Fallback",
  "footnoteReference", "endnoteReference", "commentReference", "bookmarkStart", "bookmarkEnd", "proofErr"]);
const HEADING_ID = /^(?:heading|berschrift|überschrift|titel|title)\s*\d*$/i;
const LIST_ID = /bullet|aufz|number|nummer/i;
/** Symbol-font characters (w:sym) statistics uses, keyed by the code without the F0 page. */
const SYMBOL: Record<string, string> = {
  "61": "α", "62": "β", "63": "χ", "64": "δ", "65": "ε", "66": "φ", "67": "γ", "68": "η", "6C": "λ", "6D": "μ", "6E": "ν", "70": "π", "71": "θ",
  "72": "ρ", "73": "σ", "74": "τ", "77": "ω", "44": "Δ", "53": "Σ", "57": "Ω", "A3": "≤", "B3": "≥", "B9": "≠", "B1": "±", "B4": "×", "BB": "≈", "D6": "√", "A5": "∞",
};

interface Inline { parts: (string | typeof PAGE)[]; drawings: number }
interface DBlock { text: string; heading: boolean; row: boolean }

function inline(nodes: XNode[], out: Inline): void {
  for (const n of nodes) {
    const tag = tagOf(n);
    if (SKIP.has(tag) || tag === "#text") continue;
    if (tag === "t") out.parts.push(kidsOf(n).map((c) => String(c["#text"] ?? "")).join(""));
    else if (tag === "tab" || tag === "ptab") out.parts.push(" ");
    else if (tag === "br") out.parts.push(attrOf(n, "type") === "page" ? PAGE : attrOf(n, "type") === "column" ? " " : "\n");
    else if (tag === "cr") out.parts.push("\n");
    else if (tag === "noBreakHyphen") out.parts.push("-");
    else if (tag === "lastRenderedPageBreak") out.parts.push(PAGE);
    else if (tag === "sym") out.parts.push(SYMBOL[(attrOf(n, "char") ?? "").toUpperCase().replace(/^F0/, "")] ?? "");
    else {
      if (tag === "drawing" || tag === "pict" || tag === "object") out.drawings++;
      if (tag === "p") out.parts.push("\n"); // a paragraph inside a text box or cell
      inline(kidsOf(n), out);
    }
  }
}

const tidy = (s: string) => s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");

/** Heading style ids from word/styles.xml: built-in names are English ("heading 1") in every UI
 *  language, while the ids are not (German Word writes "berschrift1"). */
function headingStyles(xml: string | null): Set<string> {
  const out = new Set<string>();
  const root = xml ? (DOCX_XML.parse(xml) as XNode[]) : [];
  for (const s of kidsOf(root.find((n) => tagOf(n) === "styles"))) {
    const id = attrOf(s, "styleId"), name = attrOf(childOf(s, "name"), "val") ?? "";
    const lvl = attrOf(childOf(childOf(s, "pPr"), "outlineLvl"), "val");
    if (tagOf(s) === "style" && id && (/^(?:heading \d|title)$/i.test(name) || /^(?:überschrift|titel)/i.test(name) || (lvl !== undefined && Number(lvl) < 9))) out.add(id);
  }
  return out;
}

/**
 * A Word file's pages: real page breaks (`w:br type="page"`, `w:lastRenderedPageBreak`, page
 * break before, section breaks) where the file has any, else pseudo-pages ≤ 2,500 chars cut at
 * paragraph ends. A real page over 8,000 chars (breaks only between chapters) is cut the same way
 * rather than truncated. Headings title their page (else the section heading carries over), list
 * paragraphs are "- " bullets, table rows "a | b | c". Drawings are counted, never read.
 */
export function docxPages(bytes: Uint8Array): DocxPages {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" || f.name === "word/styles.xml" });
  } catch (err) {
    throw new SourceRefusal("unreadable", `docx: ${errText(err)}`);
  }
  if (!files["word/document.xml"]) throw new SourceRefusal("format", "zip ohne word/document.xml");
  const xml = (name: string) => (files[name] ? strFromU8(files[name]).replace(/^\uFEFF/, "") : null);
  const headings = headingStyles(xml("word/styles.xml"));
  const root = DOCX_XML.parse(xml("word/document.xml") ?? "") as XNode[];
  const pages: DBlock[][] = [[]];
  let realBreaks = false, drawings = 0;
  const pageBreak = () => {
    if (pages[pages.length - 1].length) { pages.push([]); realBreaks = true; }
  };
  const push = (text: string, heading: boolean, row = false) => { if (text) pages[pages.length - 1].push({ text, heading, row }); };
  const walk = (nodes: XNode[]) => {
    for (const n of nodes) {
      const tag = tagOf(n);
      if (tag === "p") {
        const pPr = childOf(n, "pPr"), style = attrOf(childOf(pPr, "pStyle"), "val") ?? "", lvl = attrOf(childOf(pPr, "outlineLvl"), "val");
        const heading = headings.has(style) || HEADING_ID.test(style) || (lvl !== undefined && Number(lvl) < 9);
        const item = !heading && (!!childOf(pPr, "numPr") || LIST_ID.test(style));
        const before = childOf(pPr, "pageBreakBefore");
        if (before && !/^(?:0|false|off)$/.test(attrOf(before, "val") ?? "")) pageBreak();
        const inl: Inline = { parts: [], drawings: 0 };
        inline(kidsOf(n), inl);
        drawings += inl.drawings;
        let buf = "";
        const flush = () => {
          const t = tidy(buf);
          push(item && t ? `- ${t}` : t, heading);
          buf = "";
        };
        for (const part of inl.parts) {
          if (part !== PAGE) buf += part;
          else { flush(); pageBreak(); }
        }
        flush();
        const sect = childOf(pPr, "sectPr");
        if (sect && attrOf(childOf(sect, "type"), "val") !== "continuous") pageBreak();
      } else if (tag === "tbl") {
        for (const tr of kidsOf(n).filter((c) => tagOf(c) === "tr")) {
          const cells: string[] = [];
          let broke = false;
          for (const tc of kidsOf(tr).filter((c) => tagOf(c) === "tc")) {
            const inl: Inline = { parts: [], drawings: 0 };
            inline(kidsOf(tc), inl);
            drawings += inl.drawings;
            broke ||= inl.parts.includes(PAGE);
            cells.push(inl.parts.filter((x): x is string => x !== PAGE).join("").replace(/\s+/g, " ").trim());
          }
          if (broke) pageBreak();
          if (cells.some(Boolean)) push(cells.join(" | ").trim(), false, true);
        }
      } else if (tag === "sdt") walk(kidsOf(childOf(n, "sdtContent")));
      else if (tag === "customXml" || tag === "ins" || tag === "smartTag" || tag === "body" || tag === "document") walk(kidsOf(n));
    }
  };
  walk(root);
  const warnings: string[] = [];
  const size = (blocks: DBlock[]) => blocks.reduce((n, b) => n + b.text.length + 1, 0);
  const cut = realBreaks ? pages.flatMap((p, k) => {
    if (size(p) <= DOC_PAGE_MAX) return [p];
    warnings.push(`Word-Seite ${k + 1} ist länger als ${DOC_PAGE_MAX} Zeichen — in Abschnitte geteilt`);
    return pseudoPages(p);
  }) : pseudoPages(pages[0]);
  if (drawings) warnings.push(`Word-Datei: ${drawings} Abbildung(en) nicht gelesen — für Abbildungen bitte als PDF hochladen`);
  let carried = "";
  const drafts = cut.filter((p) => p.length).map((blocks, k) => {
    const own = blocks.find((b) => b.heading)?.text;
    const title = own ?? carried;
    carried = [...blocks].reverse().find((b) => b.heading)?.text ?? carried;
    const rows = blocks.filter((b) => b.row).map((b) => b.text);
    return draftOf(k + 1, null, title.length <= TITLE_MAX ? title.replace(/\n/g, " ") : "", blocks.map((b) => b.text).join("\n"), rows);
  });
  return { pages: drafts, realBreaks, drawings, warnings };
}

/** Pages of ≤ 2,500 chars cut at block ends; a longer paragraph at sentence ends; a heading never
 *  ends a page. */
function pseudoPages(blocks: DBlock[]): DBlock[][] {
  const out: DBlock[][] = [[]];
  let size = 0;
  for (const b of blocks.flatMap(splitLong)) {
    const cur = out[out.length - 1];
    if (size + b.text.length + 1 > DOCX_PSEUDO && cur.length) {
      const last = cur[cur.length - 1];
      const carry = cur.length > 1 && last.heading && last.text.length + b.text.length + 2 <= DOCX_PSEUDO ? cur.splice(-1, 1) : [];
      out.push(carry);
      size = carry.reduce((n, o) => n + o.text.length + 1, 0);
    }
    out[out.length - 1].push(b);
    size += b.text.length + 1;
  }
  return out;
}

function splitLong(b: DBlock): DBlock[] {
  if (b.text.length <= DOCX_PSEUDO || b.row) return [b];
  const parts: string[] = [];
  let rest = b.text;
  while (rest.length > DOCX_PSEUDO) {
    const win = rest.slice(0, DOCX_PSEUDO);
    let at = Math.max(win.lastIndexOf(". "), win.lastIndexOf("? "), win.lastIndexOf("! ")) + 1;
    if (at < DOCX_PSEUDO / 2) at = win.lastIndexOf(" ");
    if (at <= 0) at = DOCX_PSEUDO;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts.map((text) => ({ ...b, text }));
}
