/**
 * The parser of the Konzept-Lernen team engine's reviser (docs/concepts-team.md, book §2.10, §5.2.5 „Reviser“, §7.6): one
 * merge part's REFINE and CONFLICT blocks (NEW, OLD, NOTE), its DISTINCT blocks (NEW, OLD, DIFFERENCE) and its SUMMARY
 * (CHECKED), as `src/lib/prompts/quiz-concept-revise.prompt.ts › CONCEPT_REVISE` asks for them. The role IO
 * (`team-graph-io.ts › reviserIO`) calls it as its `parse`; code decides what the blocks mean
 * (`src/lib/concepts/concept-graph.ts › mergeDecisions`, run by `src/lib/concepts/concept-merge-apply.ts › applyMerge`).
 *
 * Keys are the call's local E# (TARGET) and F# (NEW): a key field reads its leading key however a model dresses it („[f3]“,
 * „F3:“, „**F 03**“, „(E2)“, „F3 (Varianz …)“ → F3), a bare number as the field's own kind (NEW „3“ → F3, OLD „2“ → E2);
 * anything else stays as written (one line, ≤ `KEY_SCAN` characters) for `mergeDecisions` to warn about — an unknown key is
 * never dropped here and never guessed. A field naming several keys keeps the first, with a warning. A block without a NEW or
 * an OLD is skipped with a warning; every other block is kept in reply order (a fact named twice is `mergeDecisions`'
 * business: the first decision stands).
 *
 * `ok` iff the reply has a SUMMARY block: silence is an answer (a SUMMARY alone keeps every decision of code), a reply
 * without one is not (the executor's one format reminder asks again). `missingKeys` is always empty: the reviser never
 * narrows. Never a raw-text fallback.
 *
 * Linear time (the P14 lesson, ORCHESTRATOR-NOTES „Errata from P14“ SEC14-03, SEC-R2-02): the reply keeps its first
 * `REVISER_REPLY_MAX` characters (cut → `truncated`, a warning); before any `\s*`- or `={3,}`-led pattern reads it, its runs of
 * horizontal whitespace become one space, its runs of blank lines one and its runs of „=“ three; blocks and truncation are
 * read by `concept-blocks.ts › splitMarkedBlocks` / `› countMarkers` (both linear), a field keeps its first `GRAPH_FIELD_MAX`
 * characters and a key is looked for in its field's first `KEY_SCAN`. Pure.
 */
import { countMarkers, fieldValue, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import type { ReviserReply } from "@/lib/concepts/concept-graph";
import type { ParseResult } from "@/lib/concepts/concept-team-types";

// SECTIONS (grep "^// §"):
//   §1 Labels, caps and fields · §2 Keys · §3 The reply

// §1 Labels, caps and fields

/** Every field a reviser block may carry, in the prompt's order (REFINE/CONFLICT: NEW, OLD, NOTE; DISTINCT: NEW, OLD,
 *  DIFFERENCE; SUMMARY: CHECKED). Only these open a field, so a NOTE quoting „OLD:“ mid-line stays text. */
export const REVISER_REPLY_LABELS: readonly string[] = ["NEW", "OLD", "NOTE", "DIFFERENCE", "CHECKED"];
/** A reply's characters read: a merge part shows ≤ 60 facts, so a sound reply is a few thousand characters. A reply cut
 *  here ends `truncated`. */
export const REVISER_REPLY_MAX = 100_000;
/** A field's characters kept (a NOTE is one sentence, a DIFFERENCE a few words). */
export const GRAPH_FIELD_MAX = 6_000;
/** A key field's characters a key is looked for in („F3 (Varianz der Stichprobe)“ needs a handful). */
const KEY_SCAN = 200;

/** The three decision blocks, as the prompt orders them. */
const DECISION_BLOCKS = ["REFINE", "CONFLICT", "DISTINCT"] as const;
type DecisionBlock = (typeof DECISION_BLOCKS)[number];

/** What a model writes for „nothing here“. */
const NONE_WORDS = new Set(["", "-", "–", "—", "n/a", "none", "keine", "keiner", "keins", "nichts"]);
/** A field as one line: Markdown leftovers (lines of only `*`, `_` or backticks) out, wrapped lines joined by one space;
 *  „-“, „keine“, „none“ … → "". */
function tidy(v: string | null | undefined): string {
  const t = (v ?? "").split("\n").filter((l) => !/^[\s*_`]+$/.test(l)).join(" ").replace(/ {2,}/g, " ").trim();
  return NONE_WORDS.has(t.toLowerCase()) ? "" : t;
}
/** Every known field of one block, each cut to `GRAPH_FIELD_MAX` characters. */
function fieldsOf(block: string): Record<string, string> {
  const fields = readFields(block, REVISER_REPLY_LABELS);
  for (const k of Object.keys(fields)) if (fields[k].length > GRAPH_FIELD_MAX) fields[k] = fields[k].slice(0, GRAPH_FIELD_MAX);
  return fields;
}

// §2 Keys

/** The two key kinds: E = a TARGET fact, F = a NEW fact. */
type KeyKind = "E" | "F";
/** A leading key: decoration („[“, „(“, „**“, quotes), a letter, at most one space, „_“ or „-“, its digits (one run, the
 *  leading zeros dropped after the match), then no further letter or digit („F3:“, „F3)“, „F 3“, „F3 (…)“). Anchored: read
 *  once from the field's start. */
const LEADING_KEY_RE = /^[\s*_`"'„“”«»‚‘’‹›[(]*([A-Za-z])[ _-]?(\d+)(?![\p{L}\p{N}])/u;
/** The field as a bare number, decorated or not („3“, „[3]“, „**3**“). */
const BARE_NUMBER_RE = /^[\s*_`"'„“”«»‚‘’‹›[(]*(\d+)[\s*_`"'„“”«»‚‘’‹›\]):.]*$/u;
/** Another key after the first one („F3, F4“, „F3 und F5“). */
const ANOTHER_KEY_RE = /(?:^|[^\p{L}\p{N}])[EF][ _-]?\d/iu;

/**
 * A key field's key: its leading key upper-cased with its number as a number („[f03]“ → F3), a bare number as `kind`
 * (NEW → F, OLD → E), else the field as written (one line, ≤ `KEY_SCAN` characters) — never "" unless the field is empty.
 * `extra` when the field names a further key after the first.
 */
export function reviserKeyOf(value: string, kind: KeyKind): { key: string; extra: boolean } {
  const t = tidy(value).slice(0, KEY_SCAN);
  const m = LEADING_KEY_RE.exec(t);
  if (m) return { key: `${m[1].toUpperCase()}${Number(m[2])}`, extra: ANOTHER_KEY_RE.test(t.slice(m[0].length)) };
  const n = BARE_NUMBER_RE.exec(t);
  if (n) return { key: `${kind}${Number(n[1])}`, extra: false };
  return { key: t, extra: false };
}

// §3 The reply

type Pair = { newKey: string; oldKey: string };

/** One decision block's pair and its text (NOTE, or DIFFERENCE for DISTINCT); null with a warning when NEW or OLD is empty. */
function pairOf(block: string, name: DecisionBlock, n: number, warnings: string[]): (Pair & { text: string }) | null {
  const f = fieldsOf(block);
  const where = `${name} ${n}`;
  const neu = reviserKeyOf(fieldValue(f, "NEW") ?? "", "F");
  const old = reviserKeyOf(fieldValue(f, "OLD") ?? "", "E");
  if (!neu.key || !old.key) {
    warnings.push(`${where}: ${!neu.key && !old.key ? "no NEW and no OLD" : !neu.key ? "no NEW" : "no OLD"} — skipped`);
    return null;
  }
  if (neu.extra) warnings.push(`${where}: NEW names more than one key — ${neu.key} kept`);
  if (old.extra) warnings.push(`${where}: OLD names more than one key — ${old.key} kept`);
  return { newKey: neu.key, oldKey: old.key, text: tidy(fieldValue(f, name === "DISTINCT" ? "DIFFERENCE" : "NOTE")) };
}

/**
 * The reviser's reply as `concept-graph.ts › ReviserReply`: REFINE, CONFLICT and DISTINCT pairs in reply order. `truncated`
 * = a block's START without its END (cut off, or left open before the next marker) or a reply cut at `REVISER_REPLY_MAX`.
 * A SUMMARY's CHECKED is read nowhere: its block is the reply's end mark.
 */
export function parseReviserReply(reply: string): ParseResult<ReviserReply> {
  const warnings: string[] = [];
  const text = reply ?? "";
  const cut = text.length > REVISER_REPLY_MAX;
  if (cut) warnings.push(`reply cut at ${REVISER_REPLY_MAX} characters`);
  const raw = text.slice(0, REVISER_REPLY_MAX)
    .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/={4,}/g, "===");
  const value: ReviserReply = { refine: [], conflict: [], distinct: [] };
  let open = 0;
  for (const name of DECISION_BLOCKS) {
    const blocks = splitMarkedBlocks(raw, name);
    blocks.forEach((block, i) => {
      const p = pairOf(block, name, i + 1, warnings);
      if (!p) return;
      if (name === "DISTINCT") value.distinct.push({ newKey: p.newKey, oldKey: p.oldKey, difference: p.text });
      else value[name === "REFINE" ? "refine" : "conflict"].push({ newKey: p.newKey, oldKey: p.oldKey, note: p.text });
    });
    const starts = countMarkers(raw, `${name}_START`, true);
    if (starts > blocks.length) { open += starts - blocks.length; warnings.push(`${starts - blocks.length} ${name} block(s) without ${name}_END — dropped`); }
  }
  const summaries = splitMarkedBlocks(raw, "SUMMARY");
  const summaryStarts = countMarkers(raw, "SUMMARY_START", true);
  if (summaryStarts > summaries.length) open += summaryStarts - summaries.length;
  if (!summaries.length) warnings.push(summaryStarts ? "SUMMARY without SUMMARY_END — the reply is incomplete" : "no SUMMARY block — the reply is incomplete");
  return { ok: summaries.length > 0, value, missingKeys: [], truncated: cut || open > 0, warnings };
}
