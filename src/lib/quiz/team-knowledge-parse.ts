/**
 * The parsers of the Konzept-Lernen team engine's knowledge roles, pure (docs/concepts-team.md, book
 * §2.10, §4.9): the Reader's, a builder's, the verifier's and the linker's replies into the shapes
 * the pure reducers take (`concept-knowledge.ts › ReaderReply`, `› BuilderReply`,
 * `concept-verify.ts › VerifierVerdictReply`, `concept-graph.ts › LinkerEdgeReply`). The role IO
 * (`team-knowledge-io.ts`) calls them as its `parse`.
 *
 * Blocks come by `concept-blocks.ts › splitMarkedBlocks` + `readFields` and are matched by their
 * key field, never by position: a block without its key is dropped with a warning, a repeated key
 * keeps the first. Decorated labels (`**KEY:**`), Markdown leftovers, every quote style around an
 * ANCHOR or QUOTE, a trailing page or slide reference and a template's square brackets („[U3]“,
 * „[„…“]“ — never a figure anchor's) are accepted; PAGE takes the first integer; a reference field
 * keeps its leading key („U1 (Blocking)“ → U1); a key list reads ranges („F1–F3“); „-“, „–“,
 * „keine“, „none“ and „n/a“ mean none. Truncation = a block without its `_END` line, or no SUMMARY
 * where the reply owes one (a targeted `:r1` answers its keys only). Never a raw-text fallback;
 * SUMMARY counts are advisory (a warning). `missingKeys` are what ONE targeted `:r1` asks again:
 * builder units without a fact or an EMPTY facet, verifier claims without a readable verdict. No
 * imports beyond the concepts domain, no I/O.
 */
import { countMarkers, readFields, splitMarkedBlocks, unquote } from "@/lib/concepts/concept-blocks";
import type { ParseResult } from "@/lib/concepts/concept-team-types";
import { verdictOf, type VerifierVerdictReply, type VerifyClaim } from "@/lib/concepts/concept-verify";
import type { LinkerEdgeReply } from "@/lib/concepts/concept-graph";
import { KIND_FACETS } from "@/lib/concepts/concept-facts";
import { isFigureAnchor } from "@/lib/concepts/concept-anchor";
import { intsIn, isYes, upperKey, type BuilderReply, type BuilderTaskInput, type ReaderReply } from "@/lib/concepts/concept-knowledge";

/** The verifier's and the linker's parse values (the Reader's and a builder's are the knowledge model's). */
export interface VerifierReply { verdicts: VerifierVerdictReply[] }
export interface LinkerReply { edges: LinkerEdgeReply[] }

type Fields = Record<string, string>;
const MAP_FIELDS = ["MATERIAL_LANGUAGE", "DISCIPLINE", "SUBFIELD", "MODULE_FIT", "ARGUMENT", "NOTATION", "SKIP"];
const TOPIC_FIELDS = ["KEY", "TITLE", "SUMMARY"];
const UNIT_FIELDS = ["KEY", "TOPIC", "NAME", "KIND", "KERN", "TRICKY", "TIER", "PRECISION", "SET_LIKE", "PAGES", "ANCHOR", "EMPHASIS", "GOALS", "DEPENDS_ON", "CONFUSABLE_WITH", "EXISTING"];
const FIGURE_FIELDS = ["KEY", "PAGE", "TYPE", "SHOWS", "UNITS", "TEXT_IN_LAYER"];
const HINT_FIELDS = ["KEY", "PAGE", "QUOTE", "UNITS"];
const FACT_FIELDS = ["KEY", "UNIT", "FACET", "TYPE", "TIER", "SUBJECT", "RELATION", "VALUE", "QUALIFIER", "DIRECTION", "SYSTEM", "SET", "POS", "ALSO_CALLED", "PAGE", "ANCHOR"];
const SET_FIELDS = ["KEY", "UNIT", "NAME", "ORDERED", "TIER", "SIZE"];
const CONTRAST_FIELDS = ["KEY", "UNIT_A", "UNIT_B", "FACTS_A", "FACTS_B", "FEATURE"];
const PROC_FIELDS = ["KEY", "UNIT", "VARIANTS", "WORKED_EXAMPLE_PAGES"];
const STATUS_FIELDS = ["KEY", "FACTS", "EMPTY", "NOTE"];
const NEW_UNIT_FIELDS = ["KEY", "TOPIC", "NAME", "KIND", "TIER", "PAGES"];
const VERDICT_FIELDS = ["KEY", "VERDICT", "QUOTE", "MISSING", "WHY"];
const EDGE_FIELDS = ["FROM", "TO", "TYPE", "BASIS", "FEATURE", "PREDICTION", "FACTS", "WHY"];
const SUMMARY_FIELDS = ["UNITS", "FIGURES", "LAST_PAGE_READ", "FACTS", "SETS", "CONTRASTS", "CLAIMS", "EDGES"];

/* ── field readers ────────────────────────────────────────────────────────────────────── */

/** A field without Markdown leftovers (lines of only `*`, `_` or backticks), as written: an escaped line break stays
 *  (R code, a path, a TeX command print backslashes) — the reduces read it only where the text stands nowhere as
 *  written ([P9e, Must 3; review P9E-COR-6] `concept-build-repairs.ts › readEscapes`, `concept-verify.ts › quoteRead`). */
const tidy = (v: string | undefined): string => (v ?? "").split("\n").filter((l) => !/^[\s*_`]+$/.test(l)).join("\n").trim();
/** What a model writes for „nothing here“ where a key, a list or a type is expected. */
const NONE_WORDS = new Set(["", "-", "—", "–", "n/a", "none", "keine", "keiner", "keins", "nichts"]);
const none = (v: string): boolean => NONE_WORDS.has(v.trim().toLowerCase());
const KEY_SHAPE = /^[A-Z]{1,3}\d+$/;
/** A key list spells out at most this many keys of one range („F1–F40“). */
const RANGE_MAX = 40;

/** One pair of surrounding square brackets a model copied from a template placeholder („[U3]“,
 *  „[„…“]“) — never a figure anchor's („[Abbildung S. 14: …]“, which code reads as one). */
function unbracket(v: string): string {
  const t = v.trim();
  return t.length >= 2 && t.startsWith("[") && t.endsWith("]") && !isFigureAnchor(t) ? t.slice(1, -1).trim() : t;
}

/** Every block of a name, its known fields read and tidied. */
function blocksOf(raw: string, name: string, labels: readonly string[]): Fields[] {
  return splitMarkedBlocks(raw, name).map((body) => {
    const f = readFields(body, labels);
    for (const k of Object.keys(f)) f[k] = tidy(f[k]);
    return f;
  });
}

/** A reference as code compares it: a leading key („U1“, „**U1**“, „[U1]“, „‚U1‘“, „U1 (Blocking)“)
 *  upper-cased; anything else as written (a NEW_UNIT's topic title); „-“, „–“, „keine“ → "". */
export function refOf(v: string | undefined): string {
  const t = unbracket(tidy(v).replace(/^[-*•]\s+/, ""));
  if (none(t)) return "";
  const m = /^[\s*_`"'„“”«»‚‘’‹›]*([A-Za-z]{1,3}\d+)(?![\p{L}\p{N}])/u.exec(t);
  return m ? m[1].toUpperCase() : t;
}

/** Ranges spelled out: „F1–F3“, „U2-U4“, „F1 bis F3“, „F1–3“ → „F1, F2, F3“ (one prefix, ≤ 40 keys). */
function expandRanges(v: string): string {
  return v.replace(/\b([A-Za-z]{1,3})(\d+)\s*(?:[–—-]|\s(?:bis|to)\s)\s*(?:\1)?(\d+)\b/gi, (all, prefix: string, a: string, b: string) => {
    const from = Number(a), to = Number(b);
    if (!(to > from) || to - from >= RANGE_MAX) return all;
    return Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`).join(", ");
  });
}

/** A key list („U1, U3“, „[U2, U5]“, bullet lines, „U1 und U3“, „U1/U2“, „F1–F3“, „U2 (Rescorla-Wagner)“); „-“ → []. */
export function keyList(v: string | undefined): string[] {
  return [...new Set(expandRanges(unbracket(tidy(v))).split(/[,;/\n]|\s+(?:und|and|&)\s+/).map(refOf).filter((k) => KEY_SHAPE.test(k)))];
}

/** A page or slide reference after the quote: „(S. 12)“, „[p. 3]“, „(Folie 12)“, or „“, S. 12“. */
const TRAILING_REF = /\s*[([]\s*(?:S\.|Seite|Folie|Slide|p\.|pp\.|page)\s*\d+[^)\]]*[)\]]\s*$/i;
const TRAILING_BARE_REF = /([“”»«‘’"'‹›])\s*[,;–—-]?\s*(?:S\.|Seite|Folie|Slide|p\.|pp\.|page)\s*\d+(?:\s*[–-]\s*\d+)?\s*\.?$/i;

/** A verbatim ANCHOR or QUOTE: a trailing page or slide reference, a template's square brackets
 *  and one pair of surrounding quotes of any style removed; inner quotes and a figure anchor's
 *  brackets stay. */
export function verbatim(v: string | undefined): string {
  return unbracket(unquote(unbracket(tidy(v).replace(TRAILING_REF, "").replace(TRAILING_BARE_REF, "$1"))));
}

const firstInt = (v: string | undefined): number | null => intsIn(v)[0] ?? null;
/** A ja/nein field as `isYes` reads it: a template's copied brackets gone („[ja — erklärt Blocking]“,
 *  „[ja] — …“, „[nein]“ → „ja — erklärt Blocking“, „ja — …“, „nein“). */
const yesNo = (v: string | undefined): string => unbracket(v ?? "").replace(/^\[\s*(ja|yes|nein|no)\s*\]/i, "$1");
/** A facet list (EMPTY): comma, semicolon or bullet lines; „-“, „keine“ → []. */
const listOf = (v: string | undefined): string[] => unbracket(tidy(v)).split(/[,;\n]/).map((s) => s.replace(/^\s*[-*•]\s*/, "").trim()).filter((s) => !none(s));
/** Every facet word of any KIND, as the builder reducer normalises one (`reduceBuild`'s EMPTY). */
const FACET_WORDS = new Set(Object.values(KIND_FACETS).flat());
const facetWord = (raw: string) => raw.trim().toLowerCase().replace(/[\s-]+/g, "_");

/** Blocks with their key field: one without is dropped, a repeated key keeps the first. */
function keyed<T>(rows: readonly Fields[], name: string, keyField: string, warnings: string[], make: (f: Fields, key: string) => T): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const f of rows) {
    const key = refOf(f[keyField]);
    if (!KEY_SHAPE.test(key)) { warnings.push(`${name} without ${keyField} — dropped`); continue; }
    if (seen.has(key)) { warnings.push(`${name} ${key} twice — the first kept`); continue; }
    seen.add(key);
    out.push(make(f, key));
  }
  return out;
}

/** A reply cut off: a block name opened more often than closed, or no SUMMARY where one is owed
 *  (a targeted `:r1` answers its keys only, so its reply owes none). The markers counted in linear time
 *  (`concept-blocks.ts › countMarkers`; P14 visual-check recheck RC-03: the pattern's backtracking was quadratic on a run of „=“). */
function truncation(raw: string, names: readonly string[], summary: Fields | undefined, warnings: string[], summaryOwed = true): boolean {
  const open = names.filter((n) => countMarkers(raw, `${n}_START`, true) > countMarkers(raw, `${n}_END`, true));
  if (open.length) warnings.push(`unclosed block: ${open.join(", ")}`);
  const noSummary = !summary && summaryOwed;
  if (noSummary) warnings.push("no SUMMARY block");
  return open.length > 0 || noSummary;
}

/** SUMMARY counts are advisory: a mismatch is a warning, never a correction. */
function advisory(summary: Fields | undefined, field: string, n: number, warnings: string[]): void {
  const said = firstInt(summary?.[field]);
  if (said !== null && said !== n) warnings.push(`SUMMARY ${field} ${said}, parsed ${n}`);
}

/** The keys a `:r1` asks again (the executor writes them into its input), upper-cased. */
function onlyKeysOf(input: unknown): string[] | null {
  const keys = (input as { onlyKeys?: unknown } | null)?.onlyKeys;
  return Array.isArray(keys) && keys.length ? keys.map((k) => upperKey(String(k))) : null;
}

/* ── the four replies ─────────────────────────────────────────────────────────────────── */

/**
 * The Reader's reply: MAP, TOPICs, UNITs, FIGUREs, HINTs, SUMMARY (LAST_PAGE_READ). Usable with
 * any block — a part of agenda and literature pages may hold no unit. No keys are expected.
 *
 * A reply cut off before its LAST_PAGE_READ counts as read only up to the highest first page of
 * its complete non-Kern UNIT, FIGURE and HINT blocks (Kern units come first, out of page order),
 * else up to the part's first page — never to the end — so the join plans the `rest` part
 * (`concept-reader-reread.ts › readerRestRange`) instead of losing the pages after the cut.
 */
export function parseReaderReply(raw: string, part?: { pages: readonly number[] }): ParseResult<ReaderReply> {
  const w: string[] = [];
  const m = blocksOf(raw, "MAP", MAP_FIELDS)[0];
  const map = m ? {
    materialLanguage: m.MATERIAL_LANGUAGE ?? "", discipline: m.DISCIPLINE ?? "", subfield: m.SUBFIELD ?? "", moduleFit: m.MODULE_FIT ?? "",
    argument: m.ARGUMENT ?? "", notation: m.NOTATION ?? "", skip: m.SKIP ?? "",
  } : null;
  const topics = keyed(blocksOf(raw, "TOPIC", TOPIC_FIELDS), "TOPIC", "KEY", w, (f, key) => ({ key, title: f.TITLE ?? "", summary: f.SUMMARY ?? "" }));
  const units = keyed(blocksOf(raw, "UNIT", UNIT_FIELDS), "UNIT", "KEY", w, (f, key) => ({
    key, topic: refOf(f.TOPIC), name: f.NAME ?? "", kind: f.KIND ?? "", kern: yesNo(f.KERN), tricky: yesNo(f.TRICKY), tier: f.TIER ?? "",
    precision: yesNo(f.PRECISION), setLike: yesNo(f.SET_LIKE), pages: f.PAGES ?? "", anchor: verbatim(f.ANCHOR), emphasis: f.EMPHASIS ?? "",
    dependsOn: keyList(f.DEPENDS_ON), confusableWith: keyList(f.CONFUSABLE_WITH), existing: refOf(f.EXISTING), goals: keyList(f.GOALS),
  }));
  const figures = keyed(blocksOf(raw, "FIGURE", FIGURE_FIELDS), "FIGURE", "KEY", w, (f, key) => ({
    key, page: firstInt(f.PAGE), type: f.TYPE ?? "", shows: f.SHOWS ?? "", units: keyList(f.UNITS), textInLayer: f.TEXT_IN_LAYER ?? "",
  }));
  const hints = keyed(blocksOf(raw, "HINT", HINT_FIELDS), "HINT", "KEY", w, (f, key) => ({ key, page: firstInt(f.PAGE), quote: verbatim(f.QUOTE), units: keyList(f.UNITS) }));
  const summary = blocksOf(raw, "SUMMARY", SUMMARY_FIELDS)[0];
  advisory(summary, "UNITS", units.length, w);
  advisory(summary, "FIGURES", figures.length, w);
  const truncated = truncation(raw, ["MAP", "TOPIC", "UNIT", "FIGURE", "HINT", "SUMMARY"], summary, w);
  let lastPageRead = firstInt(summary?.LAST_PAGE_READ);
  if (truncated && lastPageRead === null) {
    const reached = [...units.filter((u) => !isYes(u.kern)).map((u) => firstInt(u.pages)), ...figures.map((f) => f.page), ...hints.map((h) => h.page)]
      .filter((n): n is number => n !== null);
    lastPageRead = reached.length ? Math.max(...reached) : part?.pages.length ? Math.min(...part.pages) : null;
    if (lastPageRead !== null) w.push(`cut off before LAST_PAGE_READ — read up to page ${lastPageRead} assumed`);
  }
  const ok = !!map || topics.length + units.length + figures.length + hints.length > 0 || !!summary;
  return { ok, value: { map, topics, units, figures, hints, lastPageRead }, missingKeys: [], truncated, warnings: w };
}

/**
 * A builder's reply: FACT, SET, CONTRAST, PROC, UNIT_STATUS, NEW_UNIT, SUMMARY. In units mode
 * every unit of UNITS (U1…Un, or the keys a `:r1` asked for) needs a FACT or a UNIT_STATUS whose
 * EMPTY names a facet — the rule of `concept-build-reduce.ts › reduceBuild`'s retry units, which
 * also checks the facet against the unit's own KIND; „EMPTY: keine“ answers nothing. The rest are
 * `missingKeys`. Repair and gap calls expect no key (leaving a record out is an answer there); a
 * gap call shows no UNITS, so a UNIT_STATUS in its reply judges units from the gap pages alone
 * and is dropped (a warning).
 */
export function parseBuilderReply(raw: string, input: Pick<BuilderTaskInput, "mode" | "unitIds">): ParseResult<BuilderReply> {
  const w: string[] = [];
  const facts = keyed(blocksOf(raw, "FACT", FACT_FIELDS), "FACT", "KEY", w, (f, key) => ({
    key, unit: refOf(f.UNIT), facet: f.FACET ?? "", type: f.TYPE ?? "", tier: f.TIER ?? "", subject: f.SUBJECT ?? "", relation: f.RELATION ?? "",
    value: f.VALUE ?? "", qualifier: f.QUALIFIER ?? "", direction: f.DIRECTION ?? "", system: f.SYSTEM ?? "", set: refOf(f.SET), pos: f.POS ?? "",
    alsoCalled: f.ALSO_CALLED ?? "", page: firstInt(f.PAGE), anchor: verbatim(f.ANCHOR),
  }));
  const sets = keyed(blocksOf(raw, "SET", SET_FIELDS), "SET", "KEY", w, (f, key) => ({
    key, unit: refOf(f.UNIT), name: f.NAME ?? "", ordered: f.ORDERED ?? "", tier: f.TIER ?? "", size: f.SIZE ?? "",
  }));
  const contrasts = keyed(blocksOf(raw, "CONTRAST", CONTRAST_FIELDS), "CONTRAST", "KEY", w, (f, key) => ({
    key, unitA: refOf(f.UNIT_A), unitB: refOf(f.UNIT_B), factsA: keyList(f.FACTS_A), factsB: none(tidy(f.FACTS_B)) ? null : keyList(f.FACTS_B),
    feature: f.FEATURE ?? "",
  }));
  const procs = keyed(blocksOf(raw, "PROC", PROC_FIELDS), "PROC", "KEY", w, (f, key) => ({
    key, unit: refOf(f.UNIT), variants: f.VARIANTS ?? "", workedExamplePages: f.WORKED_EXAMPLE_PAGES ?? "",
  }));
  const statusBlocks = keyed(blocksOf(raw, "UNIT_STATUS", STATUS_FIELDS), "UNIT_STATUS", "KEY", w, (f, key) => ({
    key, facts: keyList(f.FACTS), empty: listOf(f.EMPTY), note: f.NOTE ?? "",
  }));
  if (input.mode === "gap" && statusBlocks.length) w.push(`UNIT_STATUS in a gap call (${statusBlocks.map((x) => x.key).join(", ")}) — dropped`);
  const statuses = input.mode === "gap" ? [] : statusBlocks;
  const newUnits = keyed(blocksOf(raw, "NEW_UNIT", NEW_UNIT_FIELDS), "NEW_UNIT", "KEY", w, (f, key) => ({
    key, topic: refOf(f.TOPIC), name: f.NAME ?? "", kind: f.KIND ?? "", tier: f.TIER ?? "", pages: f.PAGES ?? "",
  }));
  const summary = blocksOf(raw, "SUMMARY", SUMMARY_FIELDS)[0];
  advisory(summary, "FACTS", facts.length, w);
  const only = onlyKeysOf(input);
  const truncated = truncation(raw, ["FACT", "SET", "CONTRAST", "PROC", "UNIT_STATUS", "NEW_UNIT", "SUMMARY"], summary, w, !only);
  let missingKeys: string[] = [];
  if (input.mode === "units") {
    const named = new Set([...facts.map((f) => f.unit), ...statuses.filter((s) => s.empty.some((e) => FACET_WORDS.has(facetWord(e)))).map((s) => s.key)]);
    missingKeys = (only ?? input.unitIds.map((_, i) => `U${i + 1}`)).filter((k) => !named.has(k));
  }
  const ok = facts.length + sets.length + contrasts.length + procs.length + statuses.length + newUnits.length > 0 || !!summary;
  return { ok, value: { facts, sets, contrasts, procs, statuses, newUnits }, missingKeys, truncated, warnings: w };
}

/**
 * The verifier's reply: one VERDICT per claim key, SUMMARY. A real claim (never a canary) without
 * a readable verdict word is a missing key — `concept-verify.ts › reduceVerify` counts the same.
 */
export function parseVerifierReply(raw: string, input: { claims: readonly VerifyClaim[] }): ParseResult<VerifierReply> {
  const w: string[] = [];
  const verdicts = keyed(blocksOf(raw, "VERDICT", VERDICT_FIELDS), "VERDICT", "KEY", w, (f, key) => ({
    key, verdict: f.VERDICT ?? "", quote: verbatim(f.QUOTE), missing: f.MISSING ?? "", why: f.WHY ?? "",
  }));
  const claimKeys = new Set(input.claims.map((c) => upperKey(c.key)));
  for (const v of verdicts) if (!claimKeys.has(v.key)) w.push(`VERDICT ${v.key}: no such claim`);
  const summary = blocksOf(raw, "SUMMARY", SUMMARY_FIELDS)[0];
  advisory(summary, "CLAIMS", verdicts.length, w);
  const only = onlyKeysOf(input);
  const truncated = truncation(raw, ["VERDICT", "SUMMARY"], summary, w, !only);
  const readable = new Set(verdicts.filter((v) => verdictOf(v.verdict)).map((v) => v.key));
  const missingKeys = input.claims
    .filter((c) => !c.canary && (!only || only.includes(upperKey(c.key))) && !readable.has(upperKey(c.key)))
    .map((c) => upperKey(c.key));
  return { ok: verdicts.length > 0 || !!summary, value: { verdicts }, missingKeys, truncated, warnings: w };
}

/** The linker's reply: EDGE blocks (keyed by FROM + TO + TYPE), SUMMARY. No edge is an answer too. */
export function parseLinkerReply(raw: string): ParseResult<LinkerReply> {
  const w: string[] = [];
  const seen = new Set<string>();
  const edges: LinkerEdgeReply[] = [];
  for (const f of blocksOf(raw, "EDGE", EDGE_FIELDS)) {
    const from = refOf(f.FROM), to = refOf(f.TO), type = (f.TYPE ?? "").trim();
    if (!KEY_SHAPE.test(from) || !KEY_SHAPE.test(to) || none(type)) { w.push("EDGE without FROM, TO or TYPE — dropped"); continue; }
    const key = `${from}|${to}|${type.toUpperCase()}`;
    if (seen.has(key)) { w.push(`EDGE ${from} ${type} ${to} twice — the first kept`); continue; }
    seen.add(key);
    edges.push({ from, to, type, basis: f.BASIS ?? "", feature: f.FEATURE ?? "", prediction: f.PREDICTION ?? "", facts: keyList(f.FACTS), why: f.WHY ?? "" });
  }
  const summary = blocksOf(raw, "SUMMARY", SUMMARY_FIELDS)[0];
  advisory(summary, "EDGES", edges.length, w);
  const truncated = truncation(raw, ["EDGE", "SUMMARY"], summary, w);
  return { ok: edges.length > 0 || !!summary, value: { edges }, missingKeys: [], truncated, warnings: w };
}
