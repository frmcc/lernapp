/**
 * The parser of the Konzept-Lernen team engine's weekly integrator (docs/concepts-items.md, book §2.10, §5.3.1 integration,
 * §7.14, K-I1): one ITEM block per task the call's WANT asked for, its fields at line start as
 * `src/lib/prompts/quiz-concept-integrator.prompt.ts › CONCEPT_INTEGRATOR` lists them — FORM, PAIR (a P<n> of the call's
 * PAIRS), NODES (its N<n> keys), TEXT, ELEMENTS (the depth author's line syntax, `concept-blocks.ts › elementLines`),
 * DECIDING (a duel's F<n>), RUBRIC (a long answer's CLAIM / EVIDENCE / ALTERNATIVE / LIMIT parts, German labels too, each
 * with its points, what earns them and its cited F<n>) and MINUTES. The role IO (`team-integrator-io.ts › integratorIO`)
 * calls it as its `parse`; code checks what it read (`src/lib/concepts/concept-integration.ts › checkIntegrationDraft`, run
 * by `src/lib/team/team-integrator-reducer.ts › integratorReducer`).
 *
 * Keys are the call's local P#, N# and F#: a key field reads its leading key however a model dresses it („[p2]“, „**P 02**“,
 * „N1 (Varianz)“ → P2, N1), a bare number as the field's own kind („2“ → P2); anything else stays as written (one line, ≤
 * `KEY_SCAN` characters) for the check to refuse — an unknown key is never guessed. A FORM reads as its id („Study chain“,
 * "long-answer" → study_chain, long_answer). An ITEM without FORM or TEXT is dropped with a warning; every other block is kept
 * in reply order (code takes the first WANT that pass). `ok` with ≥ 1 kept ITEM; `missingKeys` is always empty: the
 * integrator never narrows. Never a raw-text fallback.
 *
 * Linear time (the P14 lesson, ORCHESTRATOR-NOTES „Errata from P14“ SEC14-03, SEC-R2-02; the reviser's parser
 * `team-graph-parse.ts` reads the same way): the reply keeps its first `INTEGRATOR_REPLY_MAX` characters (cut → `truncated`, a
 * warning); before any `\s*`- or `={3,}`-led pattern reads it, its runs of horizontal whitespace become one space, its runs of
 * blank lines one and its runs of „=“ three; blocks and truncation are read by `concept-blocks.ts › splitMarkedBlocks` /
 * `› countMarkers` (both linear), a field keeps its first `INTEGRATOR_FIELD_MAX` characters, a key is looked for in its
 * field's first `KEY_SCAN`, and a rubric line's brackets are read by one scan. Pure.
 */
import { countMarkers, elementLines, fieldValue, readFields, splitMarkedBlocks, unquote, type ElementLine } from "@/lib/concepts/concept-blocks";
import type { ParseResult } from "@/lib/concepts/concept-team-types";

// SECTIONS (grep "^// §"):
//   §1 Labels, caps and fields · §2 Keys and forms · §3 The rubric · §4 The reply

// §1 Labels, caps and fields

/** Every field of an ITEM block, in the prompt's order. Only these open a field, so a TEXT quoting „PAIR:“ mid-line stays
 *  text. */
export const INTEGRATOR_REPLY_LABELS: readonly string[] = ["FORM", "PAIR", "NODES", "TEXT", "ELEMENTS", "DECIDING", "RUBRIC", "MINUTES"];
/** A reply's characters read: a call asks ≤ 2 items (`CONCEPT_POLICY.weekly.itemsPerModule`), each a few thousand characters,
 *  so a sound reply is far below. A reply cut here ends `truncated`. */
export const INTEGRATOR_REPLY_MAX = 200_000;
/** A field's characters kept (a case's text is ≤ 900, `concept-item-checks.ts › checkDeepText`). */
export const INTEGRATOR_FIELD_MAX = 6_000;
/** A key field's characters a key is looked for in („N1 (Varianz), N2 (Standardabweichung)“ needs a few dozen). */
const KEY_SCAN = 200;
/** Nodes a NODES field is read for at most (the check allows three). */
const NODE_KEYS_MAX = 6;

/** One drafted item as the reply gives it; keys are the call's (P#, N#, F#). */
export interface IntegratorReplyItem {
  /** The form as an id („duel“, „study_chain“ …), or as written when it is none — the check refuses it. */
  form: string;
  /** The PAIR key („P2“), or the field as written. */
  pair: string;
  /** The NODES keys in order („N1“, „N2“). */
  nodes: string[];
  text: string;
  elements: ElementLine[];
  /** A duel's deciding fact key („F7“), null when absent. */
  deciding: string | null;
  /** A long answer's rubric parts in reply order, null when the field is absent or „-“. */
  rubric: { id: string; points: number; earns: string; facts: string[] }[] | null;
  /** The author's minutes estimate, null when it wrote none. */
  minutes: number | null;
}
export interface IntegratorReply { items: IntegratorReplyItem[] }

/** What a model writes for „nothing here“. */
const NONE_WORDS = new Set(["", "-", "–", "—", "n/a", "none", "keine", "keiner", "keins", "nichts"]);
/** A field as one line: Markdown leftovers (lines of only `*`, `_` or backticks) out, wrapped lines joined by one space;
 *  „-“, „keine“, „none“ … → "". */
function tidy(v: string | null | undefined): string {
  const t = (v ?? "").split("\n").filter((l) => !/^[\s*_`]+$/.test(l)).join(" ").replace(/ {2,}/g, " ").trim();
  return NONE_WORDS.has(t.toLowerCase()) ? "" : t;
}
/** Every known field of one block, each cut to `INTEGRATOR_FIELD_MAX` characters. */
function fieldsOf(block: string): Record<string, string> {
  const fields = readFields(block, INTEGRATOR_REPLY_LABELS);
  for (const k of Object.keys(fields)) if (fields[k].length > INTEGRATOR_FIELD_MAX) fields[k] = fields[k].slice(0, INTEGRATOR_FIELD_MAX);
  return fields;
}

// §2 Keys and forms

type KeyKind = "P" | "N" | "F";
/** A leading key: decoration („[“, „(“, „**“, quotes), a letter, at most one space, „_“ or „-“, its digits (one run, the
 *  leading zeros dropped after the match), then no further letter or digit. Anchored: read once from the part's start. */
const LEADING_KEY_RE = /^[\s*_`"'„“”«»‚‘’‹›[(]*([A-Za-z])[ _-]?(\d+)(?![\p{L}\p{N}])/u;
/** The part as a bare number, decorated or not („3“, „[3]“, „**3**“). */
const BARE_NUMBER_RE = /^[\s*_`"'„“”«»‚‘’‹›[(]*(\d+)[\s*_`"'„“”«»‚‘’‹›\]):.]*$/u;

/** One key part's key: its leading key upper-cased with its number as a number („[n03]“ → N3), a bare number as `kind`, else
 *  the part as written (one line, ≤ `KEY_SCAN` characters); "" for an empty part. */
export function integratorKeyOf(value: string, kind: KeyKind): string {
  const t = tidy(value).slice(0, KEY_SCAN);
  const m = LEADING_KEY_RE.exec(t);
  if (m) return `${m[1].toUpperCase()}${Number(m[2])}`;
  const n = BARE_NUMBER_RE.exec(t);
  return n ? `${kind}${Number(n[1])}` : t;
}

/** NODES' keys: the field split on „,“ „;“ „/“, „und“, „and“ or a line break, each part's key, each once, ≤ NODE_KEYS_MAX. A
 *  part that is no key stays as written (the check refuses the item). */
function nodeKeysOf(value: string | null): string[] {
  const t = (value ?? "").slice(0, KEY_SCAN * 2).replace(/^\s*\[([^\]]*)\]\s*$/, "$1");
  const parts = t.split(/[,;/\n]|\s(?:und|and|&)\s/i).map((p) => integratorKeyOf(p, "N")).filter(Boolean);
  return [...new Set(parts)].slice(0, NODE_KEYS_MAX);
}

/** A form as written („Study chain“, "long-answer", „**duel**“) as its id; "" when none. */
const formId = (v: string | null) => tidy(v).slice(0, KEY_SCAN).toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z_]/g, "").replace(/^_+|_+$/g, "");

/** MINUTES' first whole number („8“, „ca. 10 Min“), null when it names none. */
function minutesOf(v: string | null): number | null {
  const m = /\d+/.exec(tidy(v).slice(0, KEY_SCAN));
  return m ? Number(m[0]) : null;
}

// §3 The rubric

/** A rubric part's label as written (English or German, singular or plural) → its id. */
const RUBRIC_LABELS: Readonly<Record<string, string>> = {
  CLAIM: "CLAIM", BEHAUPTUNG: "CLAIM", THESE: "CLAIM",
  EVIDENCE: "EVIDENCE", EVIDENZ: "EVIDENCE", BELEG: "EVIDENCE", BELEGE: "EVIDENCE",
  ALTERNATIVE: "ALTERNATIVE", ALTERNATIVEN: "ALTERNATIVE",
  LIMIT: "LIMIT", LIMITS: "LIMIT", GRENZE: "LIMIT", GRENZEN: "LIMIT",
};
/** A rubric line's head: list marker and emphasis, then its label word. */
const RUBRIC_HEAD_RE = /^(?:[-*•]\s*)?(?:\*\*|__)?([A-Za-zÄÖÜäöü]+)/;
/** Points written right after the colon with their unit („2 Punkte —“, „(3 points)“, „1 Pkt.:“); anchored, so a number of the
 *  text („100 Personen“) is never read as points. */
const POINTS_AFTER_RE = /^\(?\s*(\d+)\s*(?:Punkte?|points?|pts?\.?|Pkt\.?)\s*\)?\s*[—–:,;-]?\s*/iu;
/** Fact keys inside a citation bracket („F3, F7“ → F3, F7; „F03“ → F3). */
const FACT_KEY_RE = /(?:^|[^\p{L}\p{N}])F[ _-]?(\d+)(?![\p{L}\p{N}])/giu;

/** The text outside square brackets, the text inside them and the first „:“ outside them — one scan, linear. */
function bracketScan(s: string): { outside: string; inside: string; colon: number } {
  let depth = 0, colon = -1;
  const out: string[] = [], inn: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "[") { depth++; inn.push(" "); continue; }
    if (c === "]" && depth > 0) { depth--; inn.push(" "); continue; }
    if (depth > 0) { inn.push(c); continue; }
    if (c === ":" && colon < 0) colon = i;
    out.push(c);
  }
  return { outside: out.join(""), inside: inn.join(""), colon };
}
const factKeysIn = (s: string) => [...new Set([...s.matchAll(FACT_KEY_RE)].map((m) => `F${Number(m[1])}`))];

/** `s` without its trailing whitespace and one trailing „,“ or „;“ (no pattern: a run of spaces before the end costs one pass). */
function trimTail(s: string): string {
  const t = s.trimEnd();
  return t.endsWith(",") || t.endsWith(";") ? t.slice(0, -1).trimEnd() : t;
}

/**
 * RUBRIC's parts: a line whose first word is a rubric label (`RUBRIC_LABELS`) opens a part — its points the first whole number
 * before the first „:“ outside brackets, its facts the F keys in any bracket of the line, its earns the text after that
 * „:“ (brackets dropped); any other line continues the part before it (joined once at the end). Null for an absent or „-“
 * field.
 */
function rubricOf(value: string | null): IntegratorReplyItem["rubric"] {
  if (!tidy(value)) return null;
  const parts: NonNullable<IntegratorReplyItem["rubric"]> = [], more: string[][] = [];
  for (const raw of (value ?? "").split("\n")) {
    const line = raw.trim();
    if (!line || NONE_WORDS.has(line)) continue;
    const head = RUBRIC_HEAD_RE.exec(line);
    const id = head ? RUBRIC_LABELS[head[1].toUpperCase()] : undefined;
    if (!head || !id) {
      if (parts.length) more[more.length - 1].push(line.replace(/^[-*•]\s*/, ""));
      continue;
    }
    const rest = line.slice(head[0].length).replace(/^(?:\*\*|__)/, "");
    const scan = bracketScan(rest);
    const before = scan.colon < 0 ? scan.outside : rest.slice(0, scan.colon);
    const head1 = /\d+/.exec(bracketScan(before).outside);
    let earns = scan.colon < 0 ? "" : trimTail(bracketScan(rest.slice(scan.colon + 1)).outside.replace(/^(?:\*\*|__)/, "")).trim();
    // „CLAIM: 2 Punkte — …“: the points written after the colon, with their unit
    const after = head1 ? null : POINTS_AFTER_RE.exec(earns);
    if (after) earns = earns.slice(after[0].length).trim();
    parts.push({ id, points: Number(head1?.[0] ?? after?.[1] ?? 0), earns, facts: factKeysIn(scan.inside) });
    more.push([]);
  }
  parts.forEach((p, i) => { if (more[i].length) p.earns = [p.earns, ...more[i]].filter(Boolean).join(" "); });
  return parts;
}

// §4 The reply

/**
 * The integrator's reply: its ITEM blocks in reply order. `truncated` = an ITEM_START without its ITEM_END (cut off, or left
 * open before the next one) or a reply cut at `INTEGRATOR_REPLY_MAX`.
 */
export function parseIntegratorReply(reply: string): ParseResult<IntegratorReply> {
  const warnings: string[] = [];
  const text = reply ?? "";
  const cut = text.length > INTEGRATOR_REPLY_MAX;
  if (cut) warnings.push(`reply cut at ${INTEGRATOR_REPLY_MAX} characters`);
  const raw = text.slice(0, INTEGRATOR_REPLY_MAX)
    .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/={4,}/g, "===");
  const items: IntegratorReplyItem[] = [];
  const blocks = splitMarkedBlocks(raw, "ITEM");
  blocks.forEach((block, i) => {
    const f = fieldsOf(block);
    const form = formId(fieldValue(f, "FORM")), body = unquote(fieldValue(f, "TEXT"));
    if (!form || !body) { warnings.push(`ITEM ${i + 1}: ${!form && !body ? "no FORM and no TEXT" : !form ? "no FORM" : "no TEXT"} — dropped`); return; }
    const deciding = integratorKeyOf(fieldValue(f, "DECIDING") ?? "", "F");
    items.push({
      form, pair: integratorKeyOf(fieldValue(f, "PAIR") ?? "", "P"), nodes: nodeKeysOf(fieldValue(f, "NODES")), text: body,
      elements: elementLines(f.ELEMENTS), deciding: deciding || null, rubric: rubricOf(fieldValue(f, "RUBRIC")), minutes: minutesOf(fieldValue(f, "MINUTES")),
    });
  });
  const starts = countMarkers(raw, "ITEM_START", true);
  if (starts > blocks.length) warnings.push(`${starts - blocks.length} ITEM block(s) without ITEM_END — dropped`);
  return { ok: items.length > 0, value: { items }, missingKeys: [], truncated: cut || starts > blocks.length, warnings };
}
