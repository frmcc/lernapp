/**
 * Parsing the repeated ===NAME_START=== / ===NAME_END=== blocks and the line-labelled
 * fields every Konzept-Lernen call emits (docs/concepts.md §4 "Markers").
 *
 * No provider has a JSON mode on every path (the Abo drops the config, Muse re-routes to
 * billed Pro), so v2 speaks marked text. Two rules keep that safe:
 *  - blocks are matched by a key field inside them (KEY:, ITEM:, Q:), never by position,
 *    and a missing block is simply absent — there is no fallback to the raw text;
 *  - a field runs from its label to the next KNOWN label, so a multi-line value (bullets,
 *    a worked example) never swallows the next field, and an unknown line stays inside
 *    the value it belongs to.
 * Models decorate labels ("**KEY:**", "- TEXT:"), so the label match strips leading list
 * markers and emphasis. The team engine's parsers add three helpers (docs/concepts-team.md):
 * `unquote` for verbatim ANCHOR/QUOTE fields, `pipeFields` for `mark | "quote"` lines and
 * `elementLines` for an author's ELEMENTS. Pure: no imports, no I/O.
 */

/** One ===LABEL=== marker: its first „=“ (`from`), the first „=“ of its closing run (`close`), its end (`to`). */
interface Marker { from: number; close: number; to: number }
const isSpace = (c: string | undefined): boolean => c !== undefined && /\s/.test(c);

/** Every `={3,}\s*LABEL\s*={3,}` of `text` in order (the label without case), each run of „=“ taken whole as the
 *  leftmost, greedy match takes it. Each character is passed at most twice: linear in the text. */
function markersOf(text: string, label: string): Marker[] {
  const out: Marker[] = [];
  for (const m of text.matchAll(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"))) {
    let open = m.index ?? 0;
    while (isSpace(text[open - 1])) open--;
    let from = open;
    while (text[from - 1] === "=") from--;
    let close = (m.index ?? 0) + m[0].length;
    while (isSpace(text[close])) close++;
    let to = close;
    while (text[to] === "=") to++;
    if (open - from >= 3 && to - close >= 3) out.push({ from, close, to });
  }
  return out;
}

/**
 * Every block body between ===NAME_START=== and ===NAME_END===, in order; tolerant of
 * `={3,}`, case and stray whitespace. An unclosed last block is dropped, never guessed.
 * [P14 review r2 SEC-R2-02] Read in linear time, exactly as the pattern
 * `={3,}\s*NAME_START\s*={3,}([\s\S]*?)={3,}\s*NAME_END\s*={3,}` (flags gi) matched it before — whose
 * backtracking was cubic on a run of „=“ after an open marker (a model looping on its marker
 * stalled the drain): a block runs from a START marker to the first END marker after it; a START
 * whose closing run of six „=“ or more is itself an END's opening run, with no END after it, is an
 * empty block; a START overlapping the block before is no block.
 */
export function splitMarkedBlocks(text: string | null | undefined, name: string): string[] {
  if (!text) return [];
  const starts = markersOf(text, `${name}_START`), ends = markersOf(text, `${name}_END`);
  const glued = new Map(ends.map((e) => [e.from, e]));
  const out: string[] = [];
  let pos = 0, next = 0;
  for (const s of starts) {
    if (s.from < pos) continue;
    while (next < ends.length && ends[next].from < s.to) next++;
    const end = ends[next] ?? (s.to - s.close >= 6 ? glued.get(s.close) : undefined);
    if (!end) continue;
    out.push((end === ends[next] ? text.slice(s.to, end.from) : "").replace(/^\s*\n/, "").trimEnd());
    pos = end.to;
  }
  return out;
}

/**
 * How often `={3,}\s*LABEL` (flags gi) matches `text` — every opening marker, closed or not: the team parsers' truncation
 * counters (`src/lib/quiz/team-depth-io.ts`, `team-exam-parse.ts`, `team-items-parse.ts`, `src/lib/grading/team-grade-parse.ts`)
 * beside `splitMarkedBlocks`. [P14 visual-check review SEC-VR2-06] Counted in linear time, exactly as that pattern matched —
 * whose backtracking was quadratic on a run of „=“ (a model looping on its marker stalled the drain before the split ran).
 * `closed`: how often the whole `={3,}\s*LABEL\s*={3,}` (gi) matches, each match after the last one's closing run (recheck
 * RC-03, RECHK-02: the knowledge roles' `src/lib/quiz/team-knowledge-parse.ts › truncation` and
 * `src/lib/quiz/team-transcribe-io.ts › parseTranscriberReply` compare their STARTs with their ENDs).
 */
export function countMarkers(text: string | null | undefined, label: string, closed = false): number {
  if (!text) return 0;
  if (closed) {
    let n = 0, pos = 0;
    for (const m of markersOf(text, label)) if (m.from >= pos) { n++; pos = m.to; }
    return n;
  }
  let n = 0;
  for (const m of text.matchAll(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"))) {
    let open = m.index ?? 0;
    while (isSpace(text[open - 1])) open--;
    let from = open;
    while (text[from - 1] === "=") from--;
    if (open - from >= 3) n++;
  }
  return n;
}

/** Strips list markers and Markdown emphasis in front of a label: "- **KEY:** C1" → "KEY: C1". */
function bareLine(line: string): string {
  return line.replace(/^\s*(?:[-*•]\s+)?(?:\*\*|__)?/, "").replace(/^([A-Z][A-Z0-9_]*)(?:\*\*|__)?\s*:(?:\*\*|__)?/, "$1:");
}

/** The label a line starts with, if it is one of `labels`. */
function labelOf(line: string, labels: ReadonlySet<string>): string | null {
  const m = /^([A-Z][A-Z0-9_]*):/.exec(bareLine(line));
  return m && labels.has(m[1]) ? m[1] : null;
}

/**
 * Reads every known field of one block. A value is the rest of its label line plus every
 * following line up to the next known label, trimmed. Repeated labels keep the first
 * occurrence (a model that echoes the template twice cannot overwrite the real value).
 */
export function readFields(body: string, labels: readonly string[]): Record<string, string> {
  const known = new Set(labels);
  const fields: Record<string, string> = {};
  let current: string | null = null;
  let buffer: string[] = [];
  const flush = () => {
    if (current && !(current in fields)) fields[current] = buffer.join("\n").trim();
  };
  for (const raw of body.split("\n")) {
    const label = labelOf(raw, known);
    if (label) {
      flush();
      current = label;
      buffer = [bareLine(raw).slice(label.length + 1).trim()];
    } else if (current) {
      // trimEnd = `\s+$` stripped (one whitespace set), linear: the pattern was quadratic on a long run (P14 last review SEC-FIN-03)
      buffer.push(raw.trimEnd());
    }
  }
  flush();
  return fields;
}

/** One field's value, or null when absent or empty. "-" means "none" and reads as null too. */
export function fieldValue(fields: Record<string, string>, label: string): string | null {
  const v = fields[label]?.trim();
  return v && v !== "-" && v !== "—" ? v : null;
}

/** A comma- or line-separated list of ids ("C3, C7" or "- C3"), upper-cased, deduplicated. */
export function idList(value: string | null): string[] {
  if (!value) return [];
  const ids = value.split(/[,;\n]/).map((s) => s.replace(/^\s*[-*•]\s*/, "").trim().toUpperCase()).filter((s) => /^[A-Z]+\d+$/.test(s));
  return [...new Set(ids)];
}

/** A bullet list ("- a\n- b") or plain lines as items; "-" alone means none. */
export function bulletList(value: string | null): string[] {
  if (!value) return [];
  return value.split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter((l) => l && l !== "-");
}

/* ── team engine helpers (docs/concepts-knowledge.md, "Quellenbindung") ────────────────── */

/** Opening and closing quote marks of every style models write: „…“ “…” ”…” »…« «…» ‚…‘ ‘…’ "…" '…' ‹…›. */
const QUOTE_OPEN = "„“”»«‚‘’\"'‹›";
const QUOTE_CLOSE = "“”»«‘’\"'‹›";

/**
 * One pair of surrounding quotes of any style stripped ("„tritt teilweise wieder auf“" →
 * "tritt teilweise wieder auf"); inner quotes and a lone quote stay. ANCHOR and QUOTE fields
 * pass through this before code locates them on the page.
 */
export function unquote(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (v.length >= 2 && QUOTE_OPEN.includes(v[0]) && QUOTE_CLOSE.includes(v[v.length - 1])) return v.slice(1, -1).trim();
  return v;
}

/** One `|`-separated part of a marked line: its text, a leading field label ("ANCHOR" in
 *  `ANCHOR: "…"`), its body (the text without the label and the page reference), the quoted
 *  span it holds (quotes stripped) and a page reference ("[S. 12]", "(p. 12)"). */
export interface PipePart { text: string; label: string | null; body: string; quote: string | null; page: number | null }
/** A pipe line read: `mark` = the first part's body when it is not a quote ("present", "yes";
 *  "partial" in `E2: partial | „…“`, whose label stays on `parts[0].label`), `quote` = the first
 *  quoted part, `quotes` = every quoted part in order. */
export interface PipeFields { mark: string; quote: string | null; quotes: string[]; parts: PipePart[] }

/** A page reference's head: its bracket, label and number (sticky, read at an index: `pageRef`). */
const PAGE_HEAD = /[[(]\s*(?:S\.|Seite|p\.|page|pp\.)\s*(\d+)/iy;
/** A closing quote mark ends the span only before these (an apostrophe inside a word does not); tested on the next character. */
const AFTER_CLOSE_RE = /^(?:$|[\s|[(),;.:!?])/;

/** A part so far as `trim()` leaves it: nothing, a label word (whitespace after it), the label with its colon (`ANCHOR:` — a
 *  quote may open after it), or anything else. */
type PartShape = "empty" | "word" | "word_ws" | "label" | "other";
const nextShape = (shape: PartShape, ch: string): PartShape => {
  const ws = /\s/.test(ch);
  if (shape === "empty") return ws ? "empty" : /[A-Z]/.test(ch) ? "word" : "other";
  if (shape === "word") return /[A-Z0-9_]/.test(ch) ? "word" : ch === ":" ? "label" : ws ? "word_ws" : "other";
  return (shape === "word_ws" || shape === "label") && ws ? shape : "other";
};

/** Splits on `|` outside quoted spans — a quote opens at a part's start or right after its
 *  label — so an answer quote like "|r| > .5" stays whole, also as `ANCHOR: "… |r| …"`.
 *  [P14 last review SEC-FIN-03] The part's shape is kept as it grows (`nextShape`), never re-read: a `trim()` and a pattern per
 *  quote mark were quadratic on a run of them. */
function splitPipes(value: string): string[] {
  const parts: string[] = [];
  let current = "", shape: PartShape = "empty";
  let open = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (!open && QUOTE_OPEN.includes(ch) && (shape === "empty" || shape === "label")) {
      open = true;
    } else if (open && QUOTE_CLOSE.includes(ch) && shape !== "empty" && AFTER_CLOSE_RE.test(value[i + 1] ?? "")) {
      open = false;
    } else if (!open && ch === "|") {
      parts.push(current);
      [current, shape] = ["", "empty"];
      continue;
    }
    current += ch;
    shape = nextShape(shape, ch);
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter((p, i, all) => p !== "" || (i > 0 && i < all.length - 1));
}

/** A part's trailing page reference („[S. 12]“, „(p. 12)“): the leftmost match of `[[(]\s*(?:S\.|Seite|p\.|page|pp\.)\s*(\d+)
 *  [^\])]*[\])]\s*$` (i), read in linear time — the closing bracket ends the text, so the opening one is the first „[“ or „(“
 *  after the bracket before it that `PAGE_HEAD` reads (P14 last review SEC-FIN-03: quadratic on a run of digits or „(p.1“). */
function pageRef(text: string): { index: number; page: number } | null {
  const t = text.trimEnd(), e = t.length - 1;
  if (e < 0 || !"])".includes(t[e])) return null;
  let j = e - 1;
  while (j >= 0 && !"])".includes(t[j])) j--;
  for (let i = j + 1; i < e; i++) {
    if (t[i] !== "[" && t[i] !== "(") continue;
    PAGE_HEAD.lastIndex = i;
    const m = PAGE_HEAD.exec(t);
    if (m) return { index: i, page: Number(m[1]) };
  }
  return null;
}

/** One part: a leading `LABEL:` becomes `label`, a wholly quoted rest (any style) `quote`,
 *  a trailing page ref `page`. */
function pipePart(text: string): PipePart {
  const ref = pageRef(text);
  const page = ref ? ref.page : null;
  let body = ref ? text.slice(0, ref.index).trim() : text;
  const labelled = /^([A-Z][A-Z0-9_]*):\s*/.exec(body);
  if (labelled) body = body.slice(labelled[0].length);
  const quoted = body.length >= 2 && QUOTE_OPEN.includes(body[0]) && QUOTE_CLOSE.includes(body[body.length - 1]);
  return { text, label: labelled ? labelled[1] : null, body, quote: quoted ? unquote(body) : null, page };
}

/**
 * A marked line of the form `mark | "quote"` (a grade mark: `E2: partial | „…“`; a page
 * contradiction: `"…" | "…" [S. 12]`; a patch: `F12 | TEXT: … | ANCHOR: "…" [S. 7]`), split on
 * `|` outside quotes. Quotes of every style („“ ”“ »« ‚‘ "') are accepted and stripped; "-" or
 * an empty value is no mark and no quote.
 */
export function pipeFields(value: string | null | undefined): PipeFields {
  const v = (value ?? "").trim();
  if (!v || v === "-" || v === "—") return { mark: "", quote: null, quotes: [], parts: [] };
  const parts = splitPipes(v).map(pipePart);
  const quotes = parts.flatMap((p) => (p.quote !== null ? [p.quote] : []));
  const first = parts[0];
  return { mark: first && first.quote === null ? first.body : "", quote: quotes[0] ?? null, quotes, parts };
}

/** What an element line asks an answer to show (`ItemElement.kind` without the item context). */
export type ElementLineKind = "fact" | "reasoning" | "rule_out" | "assign" | "legacy";
/** One element line of an author's ELEMENTS field. */
export interface ElementLine {
  /** "E1", upper-cased; null for a rule_out line without its own key. */
  id: string | null;
  /** The call-local fact keys it cites ("F3", "F7"), upper-cased, in order. */
  factKeys: string[];
  kind: ElementLineKind;
  /** Labelled `core` (a legacy line may be core too). */
  core: boolean;
  /** The label as written, lower-cased ("core", "reasoning", "assign", "rule_out", …; "" when none). */
  label: string;
  /** The meaning after the label, trimmed; a citation written after it removed. */
  text: string;
}

/** An element line's head: its key, an optional citation bracket, and the rest. */
const ELEMENT_HEAD_RE = /^(?:[-*•]\s*)?(?:\*\*|__)?(E\d+)(?:\*\*|__)?\s*(?:\[([^\]]*)\])?\s*:?\s*([\s\S]*)$/i;
/** A rule_out line without its own key; one whitespace run before its colon (two around the optional citation split a long
 *  run quadratically, P14 last review SEC-FIN-03). */
const RULE_OUT_RE = /^(?:[-*•]\s*)?(?:\*\*|__)?(rule[_ -]?out)(?:\*\*|__)?\s*(?:\[([^\]]*)\]\s*)?:\s*([\s\S]*)$/i;
/** The labels an element line may carry before its meaning; any other word stays in the text
 *  ("Definition: …" is a meaning, not a label). */
const ELEMENT_LABEL_RE = /^(core|kern|reasoning|assign|rule[_ -]?out|fact|detail|peripheral|optional)\s*:\s*/i;
const FACT_KEY_RE = /\b([A-Z]\d+)\b/g;

/** A citation written after an element's meaning („… [F7]“) as `\s*\[([^\]]*)\]\s*$` matched it, read in linear time: the text
 *  ends with „]“, and its „[“ is the first one after the „]“ before it (`index`: that „[“; the caller trims the text before it).
 *  [P14 last review SEC-FIN-03] The pattern was quadratic on a run of „[“ or of spaces before one. */
function trailingCite(rest: string): { index: number; inner: string } | null {
  const t = rest.trimEnd(), e = t.length - 1;
  if (e < 0 || t[e] !== "]") return null;
  const open = t.indexOf("[", t.lastIndexOf("]", e - 1) + 1);
  return open < 0 || open >= e ? null : { index: open, inner: t.slice(open + 1, e) };
}

/** The fact keys and the reasoning mark of a citation bracket ("F3, F7" · "R: F21" · "R"). */
function citation(inner: string | undefined): { factKeys: string[]; reasoning: boolean } {
  if (!inner) return { factKeys: [], reasoning: false };
  const reasoning = /^\s*R\s*(?::|$)/i.test(inner);
  const body = reasoning ? inner.replace(/^\s*R\s*:?/i, "") : inner;
  const factKeys = [...new Set([...body.toUpperCase().matchAll(FACT_KEY_RE)].map((m) => m[1]))];
  return { factKeys, reasoning };
}

function elementKind(label: string, factKeys: readonly string[], reasoning: boolean): ElementLineKind {
  if (reasoning || label === "reasoning") return "reasoning";
  if (label === "assign") return "assign";
  if (/^rule[_ -]?out$/.test(label)) return "rule_out";
  return factKeys.length ? "fact" : "legacy";
}

/**
 * The element lines of an ELEMENTS field: `- E1 [F3, F7] core: …`, `- E3 [R: F21] reasoning: …`,
 * `- E2 [F9] assign: <concept>`, `rule_out: schließt X aus mit Merkmal … [F7]`, and legacy lines
 * without ids (`- E1 core: …`). A line that starts none of these continues the previous
 * element's text (a wrapped meaning); text before the first element is ignored. Decorated keys
 * (`**E1**`) are accepted. Pure: the checks (cited facts exist, 2–4 elements, one core) are the
 * authoring checks', not the parser's.
 */
export function elementLines(value: string | null | undefined): ElementLine[] {
  const out: ElementLine[] = [], more: string[][] = [];
  for (const raw of (value ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const head = ELEMENT_HEAD_RE.exec(line);
    const ruleOut = head ? null : RULE_OUT_RE.exec(line);
    if (head || ruleOut) {
      let inner = head ? head[2] : ruleOut?.[2];
      let rest = (head ? head[3] : ruleOut?.[3] ?? "").trim();
      let label = head ? "" : "rule_out";
      const labelled = head ? ELEMENT_LABEL_RE.exec(rest) : null;
      if (labelled) { label = labelled[1].toLowerCase().replace(/[ -]/g, "_"); rest = rest.slice(labelled[0].length).trim(); }
      if (label === "ruleout") label = "rule_out";
      // A citation written after the meaning ("… [F7]") counts like one before it.
      const tail = trailingCite(rest);
      if (tail && citation(tail.inner).factKeys.length) { inner = [inner, tail.inner].filter(Boolean).join(", "); rest = rest.slice(0, tail.index).trim(); }
      const { factKeys, reasoning } = citation(inner);
      out.push({
        id: head ? head[1].toUpperCase() : null, factKeys, kind: elementKind(label, factKeys, reasoning),
        core: label === "core" || label === "kern", label, text: rest,
      });
      more.push([]);
      continue;
    }
    if (out.length && line !== "-") more[more.length - 1].push(line.replace(/^[-*•]\s*/, ""));
  }
  // joined once, as re-trimming the growing text per wrapped line read it (that was quadratic in its lines: P14 last review
  // SEC-FIN-03)
  out.forEach((e, i) => { if (more[i].length) e.text = [e.text, ...more[i]].filter(Boolean).join(" "); });
  return out;
}
