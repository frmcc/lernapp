/**
 * An Übungsblatt's sub-tasks as items (book §5.3.1, §5.4.3, §7.13; D60, D62; P14): code holds each TASK of the procedure author's
 * reply to the sheet (its statement) and the Musterlösung (every RESULT and FINAL to the number its ANCHOR prints on the cited page:
 * copied, never computed) and builds the stages with ONE secret — the self-explanation the worked item's alone: worked (all steps,
 * a self-explanation), faded (backward fading) and full (the statement alone). The reducer: `src/lib/team/team-procedure-reducers.ts`;
 * the shared rules: `concept-procedure-keys.ts`. Pure: raw strings in; no DB, no model call, no date.
 */
// SECTIONS (grep "^// §"):
//   §1 the task's checks · §2 stages and items · §3 sub-task groups (the printed numbers and their keys:
//   `concept-procedure-numbers.ts`, split along the size cap in the P14 review)
import { quoteOnPage, type PageText } from "@/lib/concepts/concept-anchor";
import { checkModelText } from "@/lib/concepts/concept-item-checks";
import type { ProcedureStage } from "@/lib/concepts/concept-item-contract";
import type {
  ItemElement, ItemSecret, ItemTargets, NumberKey, ProcedurePayload, ProcedureQuote, ProcedureTaskReply,
} from "@/lib/concepts/concept-item-types";
import type { ItemDraft } from "@/lib/concepts/concept-items-store";
import { normalizeDe, numbersOf, tokensOf } from "@/lib/concepts/concept-normalize";
import { namedNumbers, namesKeyValue, statesKey } from "@/lib/concepts/concept-procedure-keys";
import { inAnchor, keysOf, printedNumbers, samePrinted, type PrintedNumber } from "@/lib/concepts/concept-procedure-numbers";
import type { SheetSkipReason } from "@/lib/concepts/concept-team-types";

type Lang = "german" | "english";

/** STEP_1 … STEP_12: later steps of a TASK are dropped. */
export const PROCEDURE_STEPS_MAX = 12;
/** The keys one task's secret holds at most (its steps' and its FINAL's). */
export const PROCEDURE_KEYS_MAX = 40;
const LABEL_MAX = 60;
const QUESTION_MAX = 200;
/** Code's self-explanation beside the procedure's „when“ fact (spec E7). */
const WHY_FITS: Record<Lang, (name: string) => string> = {
  german: (name) => `Warum passt hier ${name}? Ein Satz.`,
  english: (name) => `Why does ${name} fit here? One sentence.`,
};

/** A text on one line, whitespace collapsed. */
const oneLine = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

// §1 the task's checks

/** One sub-task as code built it from a TASK block: what every stage's item holds. */
export interface ProcedureLayout {
  /** The sheet's numbering („Aufgabe 2b“), one line of ≤ 60 characters (the TASK key when it gave none). */
  label: string;
  /** The scenario and the question as the sheet prints them, lines kept. */
  statement: string;
  table: string[][] | null;
  /** The numeric steps in order (`s<i>`), each with its keys (`s<i>.<j>`). */
  steps: { id: string; text: string; result: NumberKey[] }[];
  /** The FINAL's keys (`f.<j>`), else the last step's. */
  final: NumberKey[];
  interpretation: ItemElement | null;
  selfExplain: ItemElement | null;
  /** The worked item's „Warum …?“: the author's when kept, code's beside the „when“ fact, else null. */
  selfExplainPrompt: string | null;
  variant: string | null;
}
export type ProcedureCheck = { ok: true; layout: ProcedureLayout; warnings: string[] } | { ok: false; reason: SheetSkipReason; detail: string };
export interface ProcedureCheckContext {
  sheet: readonly PageText[]; solution: readonly PageText[];
  /** The procedure concept's teachable „when“ fact, the self-explanation's fallback. */
  whenFact: { id: string; text: string } | null;
  procedureName: string; language: Lang;
}

const linesOf = (s: string) => s.split("\n").map(oneLine).filter(Boolean).join("\n");
/** A key's label as the restating and shown-result rules compare it („t(28)“ was read as t; spaces and case aside). */
const keyLabel = (k: { label: string | null }) => normalizeDe(k.label ?? "").replace(/\s+/g, "");
const pageAll = (p: PageText) => [p.title ?? "", p.text, p.tableText].join("\n");
const tableText = (table: readonly (readonly string[])[] | null) => (table ?? []).map((r) => r.join(" | ")).join("\n");
const cleanTable = (table: readonly (readonly string[])[] | null): string[][] | null => {
  const rows = (table ?? []).map((r) => r.map(oneLine)).filter((r) => r.some(Boolean));
  return rows.length ? rows : null;
};
const labelOf = (label: string, key: string) => {
  const l = oneLine(label);
  return !l ? key : l.length > LABEL_MAX ? `${l.slice(0, LABEL_MAX - 1).trimEnd()}…` : l;
};

/**
 * Holds one TASK to the sheet and the Musterlösung (spec E1–E7, in order; the first failure is its skip reason):
 *   1 STATEMENT_ANCHOR on its [P] page; every number of STATEMENT and TABLE on the sheet; their words pass `checkModelText` → else
 *     "statement"; 2 every RESULT and FINAL readable → else "number"; 3 each value assigned by its ANCHOR as printed → else "number",
 *     each ANCHOR on its [Q] page → else "anchor"; 4 a keyless step dropped (warning), and one restating an earlier step's labelled
 *     value (SEC14-01: „t(28) = 1,67 < 2,05“ after „t = 1,67“); no step and no FINAL → "steps"; FINAL absent → the last step's keys;
 *     ≤ 12 steps, ≤ 40 keys → else "steps"; 5 a step text failing `checkModelText` is its ANCHOR; 6 VARIANT and INTERPRETATION only
 *     when located; 7 SELF_EXPLAIN: the located justification with the author's question (ending „?“, ≤ 200 characters, naming no
 *     key), else — the question dropped too (COR-06: a justification never goes without its question) — the „when“ fact with code's
 *     question, else none.
 */
export function checkProcedureTask(t: ProcedureTaskReply, ctx: ProcedureCheckContext): ProcedureCheck {
  const fail = (reason: SheetSkipReason, detail: string): ProcedureCheck => ({ ok: false, reason, detail });
  const warnings: string[] = [];
  const pageIn = (pages: readonly PageText[], n: number | null) => (n === null ? undefined : pages.find((p) => p.page === n));
  const located = (quote: string | null | undefined, page: PageText | undefined) => !!quote && !!page && quoteOnPage(quote, page) !== null;

  // 1 the statement
  const statement = linesOf(t.statement ?? "");
  const table = cleanTable(t.table);
  if (!statement) return fail("statement", "no STATEMENT");
  if (!located(t.statementAnchor, pageIn(ctx.sheet, t.statementPage))) return fail("statement", `STATEMENT_ANCHOR not on [P${t.statementPage ?? "?"}]`);
  const sheetText = normalizeDe(ctx.sheet.map(pageAll).join("\n"));
  const onSheet = new Set(numbersOf(sheetText));
  const givens = [statement, tableText(table)].join("\n");
  const offSheet = [...new Set(numbersOf(normalizeDe(givens)).filter((n) => !onSheet.has(n)))];
  if (offSheet.length) return fail("statement", `numbers not on the sheet: ${offSheet.join(", ")}`);
  const sheetTokens = tokensOf(sheetText);
  const words = checkModelText(givens, sheetTokens);
  if (!words.ok) return fail("statement", `words not on the sheet: ${words.stray.join(", ")}`);

  // 2 numbers
  const steps = (t.steps ?? []).slice(0, PROCEDURE_STEPS_MAX);
  if ((t.steps ?? []).length > PROCEDURE_STEPS_MAX) warnings.push(`steps after STEP_${PROCEDURE_STEPS_MAX} dropped`);
  const quotes: { q: ProcedureQuote; printed: PrintedNumber[]; what: string; step: number | null }[] = [];
  for (const [i, s] of steps.entries()) {
    const printed = s.result ? printedNumbers(s.result.text) : [];
    if (printed === null) return fail("number", `STEP_${i + 1} „${oneLine(s.result?.text)}“: no readable number`);
    if (!s.result || !printed.length) { warnings.push(`STEP_${i + 1} dropped: it prints no number`); continue; }
    // its faded stage would ask what the step before it shows
    if (printed.every((p) => quotes.some((x) => x.printed.some((q) => samePrinted(q, p) && keyLabel(q) === keyLabel(p))))) {
      warnings.push(`STEP_${i + 1} dropped: it restates an earlier step's result`);
      continue;
    }
    quotes.push({ q: s.result, printed, what: `STEP_${i + 1}`, step: i });
  }
  const finalPrinted = t.final ? printedNumbers(t.final.text) : [];
  if (finalPrinted === null) return fail("number", `FINAL „${oneLine(t.final?.text)}“: no readable number`);
  if (t.final && finalPrinted.length) quotes.push({ q: t.final, printed: finalPrinted, what: "FINAL", step: null });

  // 3 keys: the values first, then the anchors
  for (const x of quotes) {
    if (x.q.anchor && !inAnchor(x.printed, x.q.anchor)) return fail("number", `${x.what} „${oneLine(x.q.text)}“ is not what „${oneLine(x.q.anchor)}“ prints`);
  }
  for (const x of quotes) {
    if (!located(x.q.anchor, pageIn(ctx.solution, x.q.page))) return fail("anchor", `${x.what}: its ANCHOR is not on [Q${x.q.page ?? "?"}]`);
  }

  // 4 steps and 5 their texts
  const basis = [...tokensOf(normalizeDe(ctx.solution.map(pageAll).join("\n"))), ...sheetTokens];
  const stepQuotes = quotes.filter((x) => x.step !== null);
  const layoutSteps = stepQuotes.map((x, i) => {
    const anchor = oneLine(x.q.anchor), own = oneLine(steps[x.step ?? 0]?.text);
    const keep = own !== "" && checkModelText(own, basis).ok;
    if (!keep) warnings.push(`${x.what}: its text is its anchor`);
    return { id: `s${i + 1}`, text: keep ? own : anchor, result: keysOf(x.printed, { anchor, page: x.q.page ?? 0 }, `s${i + 1}`, ctx.language) };
  });
  const finalQuote = quotes.find((x) => x.step === null);
  const final = finalQuote
    ? keysOf(finalQuote.printed, { anchor: oneLine(finalQuote.q.anchor), page: finalQuote.q.page ?? 0 }, "f", ctx.language)
    : (layoutSteps[layoutSteps.length - 1]?.result ?? []).map((k, j) => ({ ...k, id: `f.${j + 1}` }));
  if (!layoutSteps.length && !final.length) return fail("steps", "no step and no FINAL prints a number");
  const keyCount = layoutSteps.reduce((n, s) => n + s.result.length, 0) + final.length;
  if (keyCount > PROCEDURE_KEYS_MAX) return fail("steps", `${keyCount} keys (at most ${PROCEDURE_KEYS_MAX})`);
  const allKeys = [...layoutSteps.flatMap((s) => s.result), ...final];

  // 6 variant and interpretation
  const variant = t.variant && located(t.variant.anchor, pageIn(ctx.solution, t.variant.page)) ? oneLine(t.variant.text) || null : null;
  if (t.variant && !variant) warnings.push("VARIANT dropped: its anchor is not on its page");
  const said = t.interpretation ? oneLine(t.interpretation.anchor ?? t.interpretation.text) : "";
  const interpretation: ItemElement | null = said && located(said, pageIn(ctx.solution, t.interpretation?.page ?? null))
    ? { id: "E1", text: said, factIds: [], core: true, kind: "reasoning" } : null;
  if (t.interpretation && !interpretation) warnings.push("INTERPRETATION dropped: not on its page");

  // 7 self-explanation: the justification only with its question (the micro grade checks his sentence against it)
  let selfExplain: ItemElement | null = null, selfExplainPrompt: string | null = null;
  const se = t.selfExplain, q = oneLine(se?.question);
  const asked = q.endsWith("?") && q.length <= QUESTION_MAX && !namesKeyValue(q, allKeys);
  if (se && asked && located(se.anchor, pageIn(ctx.solution, se.page))) {
    selfExplain = { id: "E1", text: oneLine(se.anchor), factIds: [], core: true, kind: "reasoning" };
    selfExplainPrompt = q;
  } else if (se) warnings.push(`SELF_EXPLAIN dropped: ${asked ? "its anchor is not on its page" : "its question was not kept"}`);
  if (!selfExplain && ctx.whenFact) {
    selfExplain = { id: "E1", text: ctx.whenFact.text, factIds: [ctx.whenFact.id], core: true, kind: "fact" };
    selfExplainPrompt = WHY_FITS[ctx.language](ctx.procedureName);
  }

  return {
    ok: true, warnings,
    layout: { label: labelOf(t.label, t.key), statement, table, steps: layoutSteps, final, interpretation, selfExplain, selfExplainPrompt, variant },
  };
}

// §2 stages and items

/** The keys asked at a stage (D60): worked none, faded the last `blank` steps' (1 when null, as `concept-item-views.ts ›
 *  procedureKeysOf` reads it), full FINAL's. */
export function askedKeysOf(layout: Pick<ProcedureLayout, "steps" | "final">, stage: ProcedureStage, blank: 1 | 2 | null): NumberKey[] {
  if (stage === "full") return [...layout.final];
  if (stage === "worked") return [];
  return layout.steps.slice(Math.max(0, layout.steps.length - (blank ?? 1))).flatMap((s) => s.result);
}

/**
 * The stages a sub-task builds (spec E4, E8): ≥ 2 steps → worked, faded:1, faded:2 (≥ 3 steps), full; fewer → ONE full item (output
 * reading, §5.4.3). A stage whose STATEMENT or TABLE prints a key it asks is not built („Zeigen Sie, dass t = 2,35“ → worked only);
 * with < 2 steps only the STATEMENT counts: the TABLE is the output he reads the value off (prompt rule 10). Nor is a faded stage
 * one of whose shown steps' results states a key it asks (`statesKey`, SEC14-01). [P14 review r2 COR-03] The givens count only
 * as the key's own printing (`exact`: a data cell one unit off the mean gives nothing away); a shown result within the
 * grader's tolerance only under the asked key's label (another quantity's 2,15 never drops a stage asking t = 2,16).
 */
export function procedureStages(layout: ProcedureLayout): { stage: ProcedureStage; blank: 1 | 2 | null }[] {
  const n = layout.steps.length;
  const all: { stage: ProcedureStage; blank: 1 | 2 | null }[] = n >= 2
    ? [{ stage: "worked", blank: null }, { stage: "faded", blank: 1 }, ...(n >= 3 ? [{ stage: "faded" as const, blank: 2 as const }] : []), { stage: "full", blank: null }]
    : layout.final.length ? [{ stage: "full", blank: null }] : [];
  const givens = n >= 2 ? [layout.statement, tableText(layout.table)].join("\n") : layout.statement;
  return all.filter((x) => {
    const asked = askedKeysOf(layout, x.stage, x.blank);
    if (!asked.length) return true;
    const shown = x.stage === "faded" ? layout.steps.slice(0, n - (x.blank ?? 1)).flatMap((s) => s.result) : [];
    return !namesKeyValue(givens, asked, true) && !shown.some((k) => asked.some((a) => statesKey(k, a, keyLabel(k) !== keyLabel(a))));
  });
}

/** FNV-1a, 32 bits (`concept-item-views.ts › hash32`, a DB-side file). */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/**
 * The sub-task key a sub-task's stages share (`ProcedurePayload.task`, spec F): "<sha256, first 16>:<base36 hash32 of
 * "semester|subjectMain">:<LABEL as [a-z0-9], ≤ 24; empty → the TASK key>", + ":<TASK key>" when `taken` (an earlier task of the
 * reply) holds it. The caller adds the key it takes.
 */
export function subTaskKeyOf(sheetSha256: string, semester: number, subjectMain: string, label: string, taskKey: string, taken: ReadonlySet<string>): string {
  const norm = normalizeDe(label ?? "").replace(/[^a-z0-9]/g, "").slice(0, 24);
  const base = `${sheetSha256.slice(0, 16)}:${hash32(`${semester}|${subjectMain}`).toString(36)}:${norm || taskKey}`;
  return taken.has(base) ? `${base}:${taskKey}` : base;
}

/** A procedure item's dedupe key: "pr:<task>:worked" | ":faded:1" | ":faded:2" | ":full". */
export function procedureDedupeKey(task: string, stage: ProcedureStage, blank?: 1 | 2): string {
  return stage === "faded" ? `pr:${task}:faded:${blank ?? 1}` : `pr:${task}:${stage}`;
}

/** A sub-task's key, its group's (`procedureGroups`; absent or equal: its own), unit, concept, lecture, module and call. */
export interface ProcedureDraftContext {
  task: string; group?: string; procedureId: string; conceptId: string; lectureId: string; semester: number; subjectMain: string; moduleCode: string;
  runId: string; authorTaskId: string; servedModel: string | null;
}

/**
 * A sub-task's items (spec F): one per stage, form = the stage, live at once (the Musterlösung is the truth), grounded, the
 * author's role, prompt, run, task and model; text its STATEMENT; payload the sub-task, label, blanked steps, table, the worked
 * item's question, its group when another's; ONE secret across the stages, targeting its procedure unit — [P14 review r2
 * DS14R2-02] its self-explanation on the worked item alone (a faded or full item never asks it), so the procedure's „when“
 * fact it may cite never takes a faded or full item stale or retired with it.
 */
export function procedureItemDrafts(layout: ProcedureLayout, ctx: ProcedureDraftContext): ItemDraft[] {
  const secret: ItemSecret = {
    family: "procedure", procedure: ctx.procedureId, variant: layout.variant, steps: layout.steps, final: layout.final,
    interpretation: layout.interpretation, selfExplain: layout.selfExplain,
  };
  const targets: ItemTargets = { facts: [], sets: [], cores: [], procedures: [ctx.procedureId], edges: [], primary: { kind: "procedure", id: ctx.procedureId } };
  return procedureStages(layout).map(({ stage, blank }): ItemDraft => {
    const payload: ProcedurePayload = {
      task: ctx.task, label: layout.label, ...(blank ? { blankSteps: blank } : {}), ...(layout.table ? { table: layout.table } : {}),
      ...(stage === "worked" && layout.selfExplainPrompt ? { selfExplain: layout.selfExplainPrompt } : {}),
      ...(ctx.group && ctx.group !== ctx.task ? { group: ctx.group } : {}),
    };
    return {
      dedupeKey: procedureDedupeKey(ctx.task, stage, blank ?? undefined), semester: ctx.semester, subjectMain: ctx.subjectMain, moduleCode: ctx.moduleCode,
      lectureId: ctx.lectureId, conceptId: ctx.conceptId, runId: ctx.runId, family: "procedure", lane: "procedure", depth: null, form: stage,
      operation: null, cardKind: "Procedure", examFormat: null, text: layout.statement, payload: { ...payload },
      secret: stage === "worked" ? secret : { ...secret, selfExplain: null }, targets,
      gradingMode: "grounded", status: "live", holdout: false, authorRole: "author_procedure", authorTaskId: ctx.authorTaskId,
      promptKey: "concept_procedure_author", servedModel: ctx.servedModel,
    };
  });
}

// §3 sub-task groups

/** Every text a sub-task's items show — statement, table, the steps' texts and anchors, the FINAL's anchors, the interpretation,
 *  the self-explanation, the variant: what may print another sub-task's key (`procedureGroups`). */
export function shownTextsOf(layout: ProcedureLayout): string[] {
  const keys = [...layout.steps.flatMap((s) => s.result), ...layout.final];
  return [layout.statement, tableText(layout.table), ...layout.steps.map((s) => s.text), ...keys.map((k) => k.anchor),
    layout.interpretation?.text ?? "", layout.selfExplain?.text ?? "", layout.variant ?? ""].filter(Boolean);
}

/** |x| in units of its `d`th decimal, half away from zero, signed (`concept-procedure-keys.ts › statesKey`'s guard). */
const unitsAt = (x: number, d: number): number => Math.sign(x) * Math.round(Number((Math.abs(x) * 10 ** d).toFixed(6)));

/** A sub-task's printed numbers indexed for `statesKey` exact (P14 visual-check review SEC-VR2-01): per decimal place d ≤ `places`,
 *  `at` the units of every number printed with ≥ d decimals, `own` of those printed with exactly d. */
function printIndex(prints: readonly { value: number; decimals: number }[], places: number): (key: NumberKey) => boolean {
  const at = new Map<number, Set<number>>(), own = new Map<number, Set<number>>();
  const add = (m: Map<number, Set<number>>, d: number, u: number) => { if (!m.has(d)) m.set(d, new Set()); m.get(d)?.add(u); };
  for (const n of prints) {
    if (!Number.isFinite(n.value)) continue;
    for (let d = 1; d <= Math.min(n.decimals, places); d++) add(at, d, unitsAt(n.value, d));
    if (n.decimals >= 1 && n.decimals <= places) add(own, n.decimals, unitsAt(n.value, n.decimals));
  }
  // one print states the key (`statesKey(n, key, true)`): equal at the key's places, or a coarser own rounding the grader accepts
  return (key) => {
    const p = Math.max(0, Math.round(key.decimals));
    if (p === 0 || !Number.isFinite(key.value)) return false;
    const u = unitsAt(key.value, p);
    if (at.get(p)?.has(u)) return true;
    for (let d = 1; d < p; d++) {
      const r = unitsAt(key.value, d);
      if (r % 10 ** d !== 0 && own.get(d)?.has(r) && Math.abs(r * 10 ** (p - d) - u) <= (key.tolerance === "last_digit" ? 1 : 0)) return true;
    }
    return false;
  };
}

/**
 * The sub-task groups of one reply's taken sub-tasks (P14 review SPEC14-01, SEC14-02): two of which one shows the other's answer
 * share a group, so a serve, an answer or an open mock's hold of either is one of both (the re-solve rotation, the mock pool's
 * rest and the hold read it through `concept-procedure-keys.ts › subTaskOf`). [P14 review r2 COR-02, SEC-R2-01] „Shows“ is the
 * leak rule itself: a key of B, or a number in a text B's items show (`shownTextsOf`: 3b's statement „Rechnen Sie mit SE =
 * 0,85“, its step „t(19) = 2,6 / 0,85 = 3,06“), states a key of A as printed (`statesKey` exact: „0,854“ states 0,85; a coarser
 * „0,85“ states 0,851, which the grader accepts for it) — or the reverse. An integer key links nothing: unrelated tests share
 * their df = 9. A group's key is its smallest sub-task key; sub-task key → group key. [P14 visual-check review SEC-VR2-01] Each
 * sub-task's prints are read and indexed once (`printIndex`), each text once: a pair costs its asked keys' lookups, never prints
 * × keys (a 20-task sheet with a shared data table blocked the drain for seconds).
 */
export function procedureGroups(subTasks: readonly { task: string; keys: readonly NumberKey[]; shown?: readonly string[] }[]): Map<string, string> {
  const root = new Map(subTasks.map((x) => [x.task, x.task]));
  const find = (x: string): string => { let r = x; while (root.get(r) !== r) r = root.get(r) as string; return r; };
  const places = Math.max(0, ...subTasks.flatMap((x) => x.keys.map((k) => Math.round(k.decimals))));
  const all = subTasks.map((x) => ({ task: x.task, asked: x.keys.filter((k) => k.decimals >= 1),
    states: printIndex([...x.keys, ...[...new Set(x.shown ?? [])].flatMap((t) => namedNumbers(t))], places) }));
  const shows = (b: (typeof all)[number], a: (typeof all)[number]) => a.asked.some((k) => b.states(k));
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      const [x, y] = [find(a.task), find(b.task)];
      if (x !== y && (shows(b, a) || shows(a, b))) root.set(x < y ? y : x, x < y ? x : y);
    }
  }
  return new Map(subTasks.map((x) => [x.task, find(x.task)]));
}
