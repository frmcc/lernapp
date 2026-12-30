/**
 * The parser of the Konzept-Lernen team engine's procedure author (docs/concepts-items.md, book §2.10, §7.13, D60): one TASK
 * block per sub-task of the Musterlösung, keyed TASK T<n>, its fields at line start as the PROMPT CONTRACT of
 * `src/lib/prompts/quiz-concept-procedure-author.prompt.ts` lists them — LABEL, PROCEDURE (a P<n> of the call's PROCEDURES
 * block), VARIANT, STATEMENT (several lines: the shared scenario, then the question), STATEMENT_ANCHOR, TABLE (its rows on the
 * lines below, cells split by „|“), STEP_1 … STEP_12, FINAL, INTERPRETATION and SELF_EXPLAIN — or ONE NONE block with its
 * REASON when no sub-task prints a result. The role IO (`team-procedure-io.ts › procedureIO`) calls it as its `parse`; the
 * reducer (`src/lib/team/team-procedure-reducers.ts`) checks what it read against the pages.
 *
 * A pipe line — `text | RESULT: … | ANCHOR: „…“ [Q<n>]` (a STEP), `value | ANCHOR: …` (FINAL), `choice | ANCHOR: …` (VARIANT),
 * `Warum …? | ANCHOR: …` (SELF_EXPLAIN) — is split on its LABELLED separators „ | RESULT:“ and „ | ANCHOR:“ only, labels with or
 * without emphasis: an ANCHOR may quote table cells with „ | “ and a RESULT may hold „|t|“, so a bare pipe never splits.
 * Quotes of every style are stripped once; a page mark is read by its own rule — [Q<n>] for everything copied from the
 * Musterlösung, [P<n>] for STATEMENT_ANCHOR alone (a mark in round brackets, inside the quotes or bare after them too): a
 * solution field citing a sheet page or the statement citing a solution page keeps no page, with a warning.
 *
 * Pure: blocks by `concept-blocks.ts › splitMarkedBlocks`, fields by `› readFields` (only known labels open a field, so
 * „H0: μ = 22“ inside a statement stays text; „STEP 2:“ reads as STEP_2; a STEP_13 opens a field only to be dropped), never
 * a raw-text fallback. [P14 review SEC14-03; r2 SEC-R2-02, COR-04, COR-05] A degenerate or planted reply cannot hold the
 * drain's event loop: the reply keeps its first `PROCEDURE_REPLY_MAX` characters (past any model's output), and before any
 * `\s*`- or `={3,}`-led pattern reads it, in linear time, its runs of horizontal whitespace become one space (a thin or
 * no-break space inside a digit group stays: „12 340“ is one number, `concept-procedure-numbers.ts › printedNumbers`), its
 * runs of blank lines one and its runs of „=“ three (a marker needs three); the blocks are split in linear time
 * (`splitMarkedBlocks`), a step label's digits read without backtracking, and a field keeps its first `PROCEDURE_FIELD_MAX`
 * characters, and a page mark is looked for in its last `MARK_TAIL` characters only (P14 visual-check review SEC-VR2-05: a planted
 * reply of page-mark floods cost ≈ 5 s at the reply cap before).
 * A block without a TASK key or a STATEMENT, or with neither a STEP nor a FINAL, is skipped with a
 * warning; a repeated TASK key keeps its first usable block; a block left open before the next TASK_START is dropped
 * (truncated). `ok` with ≥ 1 usable TASK block or a NONE block; `missingKeys` is always empty (no targeted re-ask).
 */
import { readFields, splitMarkedBlocks, unquote } from "@/lib/concepts/concept-blocks";
import { PROCEDURE_STEPS_MAX } from "@/lib/concepts/concept-procedure";
import type { ParseResult } from "@/lib/concepts/concept-team-types";
import type { ProcedureQuote, ProcedureReply, ProcedureStepReply, ProcedureTaskReply } from "@/lib/concepts/concept-item-types";

// SECTIONS (grep "^// §"):
//   §1 Labels and field readers · §2 Page marks and quotes · §3 Pipe lines · §4 One TASK block · §5 The reply

// §1 Labels and field readers

/** A TASK block's fields in the PROMPT CONTRACT's order: STEP_1 … STEP_12 (`concept-procedure.ts › PROCEDURE_STEPS_MAX`, the
 *  prompt's „höchstens STEP_12“, P14 review RQ-07); a later STEP_<n> is dropped with a warning. */
export const PROCEDURE_REPLY_LABELS: readonly string[] = [
  "TASK", "LABEL", "PROCEDURE", "VARIANT", "STATEMENT", "STATEMENT_ANCHOR", "TABLE",
  ...Array.from({ length: PROCEDURE_STEPS_MAX }, (_, i) => `STEP_${i + 1}`), "FINAL", "INTERPRETATION", "SELF_EXPLAIN",
];
/** A field's characters kept (a sub-task's statement and table fit many times over). */
export const PROCEDURE_FIELD_MAX = 6_000;
/** A reply's characters read: more than a model's longest output (≈ 65,000 tokens). A reply cut here ends `truncated`. */
export const PROCEDURE_REPLY_MAX = 400_000;

type Fields = Record<string, string>;
/** What a model writes for „nothing here“. */
const NONE_WORDS = new Set(["", "-", "–", "—", "n/a", "none", "keine", "keiner", "keins", "nichts"]);
/** A field without Markdown leftovers (lines of only `*`, `_` or backticks), trimmed; „-“, „keine“, „none“ … → "". */
function tidy(v: string | undefined): string {
  const t = (v ?? "").split("\n").filter((l) => !/^[\s*_`]+$/.test(l)).join("\n").trim();
  return NONE_WORDS.has(t.toLowerCase()) ? "" : t;
}
/** A one-line field: a model's wrapped lines joined by one space. */
const oneLine = (v: string) => v.replace(/\s*\n\s*/g, " ").trim();
/** A copied value as written: one line, one pair of quotes of any style stripped, „-“ → "". */
const valueOf = (v: string) => tidy(unquote(oneLine(v)));
/** A STEP_<n> label at a line start (decorated or not), as `readFields` would see it: STEP_13 and later are read to be dropped. */
const STEP_LABEL_RE = /^\s*(?:[-*•]\s+)?(?:\*\*|__)?(STEP_\d+)(?:\*\*|__)?\s*:/gm;
/** A step label written „STEP 2:“, „STEP-2:“, „STEP2:“ or „STEP_02:“ at a line start: read as STEP_2 (its digits one run, the
 *  leading zeros dropped after the match — no backtracking over a flood of them, r2 SEC-R2-02). */
const STEP_SPELLING_RE = /^(\s*(?:[-*•]\s+)?(?:\*\*|__)?)STEP[ _-]?(\d+)((?:\*\*|__)?\s*:)/gm;
const TASK_START_RE = /={3,}\s*TASK_START\s*={3,}/i;
/** A thin, figure or no-break space: inside a digit group („12 340“) it joins the group, so the reply keeps it there. */
const GROUP_SPACE = /^[\u00A0\u2007\u2009\u200A\u202F]$/;

/** Leading characters a model puts around a key („[T1]“, „**T1**“, „„P2“, „(P2)“). */
const KEY_LEAD = "[\\s*_`\"'„“”«»‚‘’‹›\\[(]*";
/**
 * A key field's key with its prefix: the leading key („T1“, „[T1]“, „**T2**“, „(P2)“, „P1 (t-Test)“, „P 01“ → P1) or the
 * field as a bare number („2“, „[2]“ → T2 / P2); upper-cased, ≥ 1; anything else (a name, „2-Stichproben-t-Test“) → null.
 */
function keyOf(v: string, prefix: "T" | "P"): string | null {
  const t = oneLine(v);
  const m = new RegExp(`^${KEY_LEAD}${prefix}\\s*(\\d+)(?![\\p{L}\\p{N}])`, "iu").exec(t) ?? new RegExp(`^${KEY_LEAD}(\\d+)[\\s*_\`"'“”»«‘’‹›\\])]*$`, "u").exec(t);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 ? `${prefix}${n}` : null;
}

// §2 Page marks and quotes

/** The two page kinds: P = a page of the Übungsblatt, Q = a page of the Musterlösung. */
type Mark = "P" | "Q";
/** A page mark at the end: [Q2], (Q2), [Q 2], [Q2, Q3] (its first page) — or a bare „S. 2“ / „p. 2“ reference, a page
 *  without its mark (`?`). */
const TRAILING_MARK_RE = /\s*[[(]\s*(?:([PQ])\s*(\d+)|(?:S\.|Seite|p\.|pp\.|page)\s*(\d+))[^\])]*[\])]\s*[.,;]?\s*$/i;
/** A mark without brackets right after a closing quote: „…“ Q2. */
const BARE_MARK_RE = /([“”»«‘’"'‹›])\s*[,;]?\s*([PQ])\s*(\d+)\s*[.,;]?\s*$/i;
/** A [P<n>] / [Q<n>] mark a model copied into a STATEMENT (the input's page marks are never sheet text). */
const STATEMENT_MARK_RE = /[ \t]*\[\s*[PQ]\s*\d+\s*\][ \t]*/gi;
/** The characters at a value's end a trailing page mark is looked for in (a mark is short: „[Q2, Q3]“, „(S. 12 im Lehrbuch)“). */
const MARK_TAIL = 200;

/** A `$`-anchored pattern's match in `value`'s last MARK_TAIL characters, its index in `value` (P14 visual-check review
 *  SEC-VR2-05: over a whole field these patterns backtrack quadratically on a flood of mark-like text). */
function tailMatch(re: RegExp, value: string): { m: RegExpExecArray; at: number } | null {
  const from = Math.max(0, value.length - MARK_TAIL), m = re.exec(value.slice(from));
  return m ? { m, at: from + m.index } : null;
}

/** `value` without its trailing page mark, with the mark's kind („?“ for a page without its mark) and page. */
function splitMark(value: string): { rest: string; mark: Mark | "?" | null; page: number | null } {
  const t = tailMatch(TRAILING_MARK_RE, value);
  if (t) return { rest: value.slice(0, t.at).trim(), mark: t.m[1] ? (t.m[1].toUpperCase() as Mark) : "?", page: Number(t.m[2] ?? t.m[3]) };
  const b = tailMatch(BARE_MARK_RE, value);
  if (b) return { rest: `${value.slice(0, b.at)}${b.m[1]}`.trim(), mark: b.m[2].toUpperCase() as Mark, page: Number(b.m[3]) };
  return { rest: value.trim(), mark: null, page: null };
}

/**
 * A verbatim quote and its page: the mark split off (after the quotes or inside them), a full stop after the closing quote
 * dropped, one pair of quotes of any style stripped. `page` only from a mark of the kind `want`; another kind, a page
 * without its mark or none → null, with a warning naming `where`.
 */
function quoteOf(value: string, want: Mark, where: string, warnings: string[]): { quote: string; page: number | null } {
  const outer = splitMark(oneLine(value));
  let { mark, page } = outer;
  let quote = unquote(outer.rest.replace(/([“”»«‘’"'‹›])\s*[.,;]$/, "$1"));
  if (!mark) {
    // A mark written inside the quotes; only a [P]/[Q] one there („(S. 12 im Lehrbuch)“ may be quoted text).
    const inner = splitMark(quote);
    if (inner.mark === "P" || inner.mark === "Q") ({ rest: quote, mark, page } = inner);
  }
  quote = tidy(quote);
  if (mark === want) return { quote, page };
  warnings.push(mark === null ? `${where}: no [${want}<n>] page` : mark === "?"
    ? `${where}: a page without its ${want} mark — page null` : `${where}: [${mark}${page}] is no [${want}<n>] page — page null`);
  return { quote, page: null };
}

// §3 Pipe lines

/** A labelled separator „ | LABEL:“ (any case; the label with or without emphasis: „| **ANCHOR:**“, „| __RESULT__:“). */
const separator = (label: string, flags = "i") => new RegExp(`\\s*\\|\\s*(?:\\*\\*|__)?${label}(?:\\*\\*|__)?\\s*:(?:\\*\\*|__)?\\s*`, flags);
const ANCHOR_SEP = separator("ANCHOR"), RESULT_SEPS = separator("RESULT", "gi");
/** A RESULT label a model wrote at the very start of a field (`FINAL: RESULT: …`). */
const LEADING_RESULT_RE = /^(?:\*\*|__)?RESULT(?:\*\*|__)?\s*:(?:\*\*|__)?\s*/i;
/** The first bare pipe before a quote: the unlabelled anchor of `… | RESULT: s² = 10 | „…“ [Q1]`. */
const QUOTE_AFTER_PIPE_RE = /\s\|\s*(?=[„“”»«‚‘"'‹›])/;

/** A pipe line read: the lead before any labelled part, its RESULT (several RESULT parts joined by „; “) and its ANCHOR. */
interface PipeLine { lead: string; result: string | null; anchor: string | null }
function pipeLine(value: string): PipeLine {
  const v = oneLine(value);
  const a = ANCHOR_SEP.exec(v);
  let anchor = a ? v.slice(a.index + a[0].length) : null;
  if (anchor !== null) {
    const again = ANCHOR_SEP.exec(anchor);
    if (again) anchor = anchor.slice(0, again.index);
  }
  const parts = (a ? v.slice(0, a.index) : v).split(RESULT_SEPS);
  let lead = parts[0];
  const results = parts.slice(1);
  if (!results.length && LEADING_RESULT_RE.test(lead)) { results.push(lead.replace(LEADING_RESULT_RE, "")); lead = ""; }
  if (anchor === null) {
    // An anchor quoted without its label: split off the last part's first „ | “ before a quote when the rest is one quoted span.
    const last = results.length ? results[results.length - 1] : lead, u = QUOTE_AFTER_PIPE_RE.exec(last);
    const tail = u ? last.slice(u.index + u[0].length) : "", span = splitMark(tail).rest;
    if (u && span.length >= 2 && unquote(span) !== span) {
      anchor = tail;
      if (results.length) results[results.length - 1] = last.slice(0, u.index);
      else lead = last.slice(0, u.index);
    }
  }
  const result = results.map((r) => valueOf(splitMark(r).rest)).filter(Boolean).join("; ");
  return { lead: valueOf(lead), result: results.length ? result : null, anchor: anchor === null ? null : tidy(anchor) || null };
}

/** A copied value with its ANCHOR on its [Q] page; null without a value. A value without an ANCHOR keeps no anchor (warning). */
function copied(text: string, anchor: string | null, where: string, warnings: string[]): ProcedureQuote | null {
  if (!text) return null;
  if (!anchor) { warnings.push(`${where}: no ANCHOR`); return { text, anchor: null, page: null }; }
  const q = quoteOf(anchor, "Q", where, warnings);
  return { text, anchor: q.quote || null, page: q.page };
}

// §4 One TASK block

/** STEP_<n> fields in number order (one label per number: `STEP_SPELLING_RE`): empty ones skipped, past STEP_12 (or a
 *  STEP_0) dropped with a warning. */
function stepsOf(f: Fields, key: string, warnings: string[]): ProcedureStepReply[] {
  const numbered = Object.keys(f).flatMap((label) => { const m = /^STEP_(\d+)$/.exec(label); return m ? [{ label, n: Number(m[1]) }] : []; })
    .sort((x, y) => x.n - y.n);
  const out: ProcedureStepReply[] = [];
  for (const { label, n } of numbered) {
    const v = tidy(f[label]), where = `TASK ${key} ${label}`;
    if (!v) continue;
    if (n < 1 || n > PROCEDURE_STEPS_MAX) { warnings.push(`${where}: past STEP_${PROCEDURE_STEPS_MAX} — dropped`); continue; }
    const p = pipeLine(v);
    if (!p.lead && !p.result) continue;
    if (p.result === null) warnings.push(`${where}: no RESULT`);
    out.push({ text: p.lead, result: p.result === null ? null : copied(p.result, p.anchor, where, warnings) });
  }
  return out;
}

/** TABLE's rows: one per line, cells split on „|“ and trimmed; a Markdown row's outer pipes, its separator rows and empty
 *  rows dropped; null for „-“ or no row. */
function tableOf(v: string): string[][] | null {
  const rows = tidy(v).split("\n").map((line) => {
    const l = line.trim();
    return (l.length > 1 && l.startsWith("|") && l.endsWith("|") ? l.slice(1, -1) : l).split("|").map((c) => c.trim());
  }).filter((cells) => cells.some((c) => c !== "") && !cells.every((c) => c === "" || /^:?-{2,}:?$/.test(c)));
  return rows.length ? rows : null;
}

/** The statement as the sheet prints it: its lines kept, a copied page mark dropped (a space where it stood inside a line),
 *  surrounding blank lines trimmed. */
const statementOf = (v: string) => tidy(v).split("\n")
  .map((l) => l.replace(STATEMENT_MARK_RE, (m: string, at: number, line: string) => (at === 0 || at + m.length === line.length ? "" : " ")).replace(/\s+$/, ""))
  .join("\n").trim();
/** LABEL as the sheet numbers it, without a template's square brackets („[Aufgabe 2b]“). */
const labelOf = (v: string) => valueOf(v).replace(/^\[\s*([^\]]*?)\s*\]$/, "$1");

/** One TASK block: the reply or why it is skipped; `warnings` its own (kept only with a kept block). */
function taskOf(raw: string): { task: ProcedureTaskReply; warnings: string[] } | { skip: string } {
  const body = raw.replace(STEP_SPELLING_RE, (_, lead: string, n: string, tail: string) => `${lead}STEP_${n.replace(/^0+(?=\d)/, "")}${tail}`);
  const extra = [...new Set([...body.matchAll(STEP_LABEL_RE)].map((m) => m[1]))].filter((l) => !PROCEDURE_REPLY_LABELS.includes(l));
  const f = Object.fromEntries(Object.entries(readFields(body, [...PROCEDURE_REPLY_LABELS, ...extra])).map(([k, v]) => [k, v.slice(0, PROCEDURE_FIELD_MAX)]));
  const key = keyOf(tidy(f.TASK), "T");
  if (!key) return { skip: `TASK block without a T<n> key (${oneLine(tidy(f.TASK)) || "-"}) — skipped` };
  const statement = statementOf(f.STATEMENT ?? "");
  if (!statement) return { skip: `TASK ${key}: no STATEMENT — skipped` };
  const warnings: string[] = [];
  const steps = stepsOf(f, key, warnings);
  const fin = tidy(f.FINAL) ? pipeLine(tidy(f.FINAL)) : null;
  const final = fin ? copied(fin.result || fin.lead, fin.anchor, `TASK ${key} FINAL`, warnings) : null;
  if (!steps.length && !final) return { skip: `TASK ${key}: neither a STEP nor a FINAL — skipped` };

  const procedureField = tidy(f.PROCEDURE), procedure = procedureField ? keyOf(procedureField, "P") : null;
  if (procedureField && !procedure) warnings.push(`TASK ${key} PROCEDURE: „${oneLine(procedureField)}“ is no P<n> — none`);
  const v = tidy(f.VARIANT) ? pipeLine(tidy(f.VARIANT)) : null;
  const variant = v ? copied(v.lead || v.result || "", v.anchor, `TASK ${key} VARIANT`, warnings) : null;
  const anchorField = tidy(f.STATEMENT_ANCHOR);
  const sa = anchorField ? quoteOf(anchorField, "P", `TASK ${key} STATEMENT_ANCHOR`, warnings) : null;
  // INTERPRETATION is its own quote; written as `… | ANCHOR: „…“ [Q2]` (labelled), the ANCHOR's quote is both.
  const interpretationField = tidy(f.INTERPRETATION);
  const labelled = ANCHOR_SEP.test(oneLine(interpretationField)) ? pipeLine(interpretationField).anchor : null;
  const iq = interpretationField ? quoteOf(labelled ?? interpretationField, "Q", `TASK ${key} INTERPRETATION`, warnings) : null;
  const se = tidy(f.SELF_EXPLAIN) ? pipeLine(tidy(f.SELF_EXPLAIN)) : null;
  const seq = se?.anchor ? quoteOf(se.anchor, "Q", `TASK ${key} SELF_EXPLAIN`, warnings) : null;
  return {
    warnings,
    task: {
      key, label: labelOf(f.LABEL ?? ""), procedure, variant,
      statement, statementAnchor: sa?.quote || null, statementPage: sa?.page ?? null, table: tableOf(f.TABLE ?? ""),
      steps, final, interpretation: iq?.quote ? { text: iq.quote, anchor: iq.quote, page: iq.page } : null,
      selfExplain: se && (se.lead || seq?.quote) ? { question: se.lead, anchor: seq?.quote || null, page: seq?.page ?? null } : null,
    },
  };
}

// §5 The reply

/**
 * TASK blocks keyed T<n> in reply order, or the NONE block's REASON (`none`; its body when it names no REASON) when no TASK
 * block is usable — a NONE block beside usable TASK blocks is ignored with a warning. `truncated` = a TASK_START without its
 * TASK_END (cut off at the end, or left open before the next one, whose block is still read), or a reply cut at
 * `PROCEDURE_REPLY_MAX`.
 */
export function parseProcedureReply(reply: string): ParseResult<ProcedureReply> {
  const tasks: ProcedureTaskReply[] = [], warnings: string[] = [];
  const cut = (reply ?? "").length > PROCEDURE_REPLY_MAX;
  if (cut) warnings.push(`reply cut at ${PROCEDURE_REPLY_MAX} characters`);
  const raw = (reply ?? "").slice(0, PROCEDURE_REPLY_MAX)
    .replace(/[^\S\n]+/g, (m: string, at: number, all: string) => (GROUP_SPACE.test(m) && /\d/.test(all[at - 1] ?? "") && /^\d{3}(?!\d)/.test(all.slice(at + 1, at + 5)) ? m : " "))
    .replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/={4,}/g, "===");
  const blocks = splitMarkedBlocks(raw, "TASK");
  for (const block of blocks) {
    const pieces = block.split(TASK_START_RE);
    const read = taskOf(pieces[pieces.length - 1]);
    if ("skip" in read) { warnings.push(read.skip); continue; }
    if (tasks.some((t) => t.key === read.task.key)) { warnings.push(`TASK ${read.task.key} twice — the first kept`); continue; }
    tasks.push(read.task);
    warnings.push(...read.warnings);
  }
  const starts = raw.match(new RegExp(TASK_START_RE.source, "gi"))?.length ?? 0;
  const truncated = cut || starts > blocks.length;
  if (starts > blocks.length) warnings.push(`${starts - blocks.length} TASK block(s) without TASK_END — dropped`);
  const noneBlocks = splitMarkedBlocks(raw, "NONE");
  let none: string | null = null;
  if (noneBlocks.length && tasks.length) warnings.push("a NONE block beside TASK blocks — ignored");
  else if (noneBlocks.length) none = oneLine(tidy(readFields(noneBlocks[0], ["REASON"]).REASON ?? noneBlocks[0]));
  return { ok: tasks.length > 0 || none !== null, value: { tasks, none }, missingKeys: [], truncated, warnings };
}
