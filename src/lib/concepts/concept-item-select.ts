/**
 * The item selector of the Konzept-Lernen team engine (book §5.3.2, D15, D65, D66): the memory
 * and depth dials decide a due unit's FORM (`concept-memory.ts › pickForm`, `concept-depth.ts ›
 * deepDue`); this maps that request to a live item of the unit's bank, or to what must be written
 * (`AuthoringNeed`) — nothing is templated, and a unit without a servable item shows as „Frage
 * wird geschrieben“ (`DroppedWhat` no_item) while its need is queued.
 *
 * Rules: only `live`, non-holdout items; a hypercorrection serves the production form first (a
 * deep confident error its relearn statement); statements and single choice only after the first
 * production success (K-B9), a single choice never twice in a row; a form in `unsuitableForms`
 * gives way to the other production form (K-R8); a closed request without a closed item falls back
 * to the production form (never the other way); sets: whole-set recall until 2 successes, then
 * reverse cues on weak members, then the whole set again; deep: the fewest-exposed item at the
 * depth and forms not served in the last 7 study days — an exam-format one first when the request
 * asks for the exam's format (book §5.4.7, from `examFormatDeepDays` before the exam) — a Study's
 * every third deep review from depth 2 a chain; a Kern deep slot rejected twice is served as a
 * core recall (K-R8). [P9h2, call 1] A core unit without a live core recall is served by a fact's card
 * standing in for it (`BankItem.standIn`; run 7's L41 for ART), with no need: a night could not write the core
 * its checks killed. A serve may carry a `need` too: the fallback is served now and the missing
 * item is written for next time. [P11] An adopted ladder core's due day asks for the twin of his open
 * ladder question by id (`FormRequest.twinId`, `openTwinOf`): served as it is, with no rest rule.
 * [P14] A procedure stage rotates the Übungsblatt's sub-task groups (`selectProcedure`): one unseen
 * for `procedure.resolveGapDays` first, so a re-solve is no memory of the same numbers (D60), and
 * never one an open mock holds out (SK-07); a bank without a live item at the stage serves its
 * nearest stage (P14 review SPEC14-02). [owner, 2026-11-24] A `case` request serves the core's ticked case twin
 * (`case_choice`, `caseTwinFor`: live, rested like a deep item, never a hypercorrection's or an unproduced core's turn) and
 * falls back to the core's production form — with no need: code derives twins (`concept-case-twin.ts`), no author writes one.
 *
 * Pure: day numbers in, no dates, no I/O.
 */
import type { CardKind } from "@/lib/concepts/concept-facts";
import type { Depth, DepthForm, ItemFamily, ItemStatus, ProcedureStage } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

export type QuickFormRequest = "reverse" | "forward" | "set" | "closed" | "statement" | "core" | "discrimination" | "case";
/** What a due unit's dial asks for (book §5.3.2). [P11] A deep request's `twinId` names the open twin an
 *  adopted ladder core is served on its due day (`concept-plan-candidates.ts`, `openTwinOf`). */
export type FormRequest = { kind: "quick"; form: QuickFormRequest }
  | { kind: "deep"; depth: Depth; forms: readonly DepthForm[]; partnerId: string | null; nonPromoting: boolean; examFormat: boolean; twinId?: string }
  | { kind: "procedure"; stage: ProcedureStage } | { kind: "integration" };
/** What must be written for a unit. `setIds`/`coreIds` (a set's or a Kern core's quick item) and
 *  `integration` (the week run writes it) are additive to the book's union. */
export type AuthoringNeed = { kind: "quick"; factIds: string[]; setIds?: string[]; coreIds?: string[] }
  | { kind: "deep"; conceptId: string; depth: Depth; form?: DepthForm; partnerId?: string | null; examFormat?: boolean }
  | { kind: "closed"; factId: string; format: "sc" | "statement" }
  | { kind: "procedure"; procedureId: string; stage: ProcedureStage }
  | { kind: "integration"; conceptId: string };

/** The due unit as the selector reads it. `cardKind` and `deepReviews` (the concept's graded deep
 *  reviews so far) decide a Study's chain turn; without them no chain turn is forced. */
export interface SelectUnit {
  kind: MemoryUnitKind; id: string; conceptId: string; lastFamily: ItemFamily | null; weakMembers: readonly string[]; hypercorrection: boolean;
  productionSuccesses: number; unsuitableForms: readonly string[]; deepRejections: number;
  cardKind?: CardKind | null; deepReviews?: number;
}
/** One item of the unit's bank. `targetId` (the fact or set it asks for) finds a weak member's
 *  reverse cue; without it a set serves the whole set. `examFormat` (`ConceptItem.examFormat`):
 *  the exam-format bucket it was written in, null for a practice item. [P9h2] `standIn`: in a core unit's bank, a
 *  fact's card that stands in for the Kern's dead core item (`concept-memory-events.ts › standInCoresOf`; set by
 *  `concept-items-store.ts › unitBanks`). The fact's own bank holds it as a plain reverse or forward cue. [P11]
 *  `legacy`: an open twin — the deep item of one of his open ladder questions (`ConceptItem.legacyQuestionId`), live
 *  and with no pending, graded or ungraded answer yet (set by `unitBanks`). [P14] On a procedure item only (set by
 *  `unitBanks`): `subTask`, the Übungsblatt sub-task group every stage of it shares (`concept-procedure-keys.ts ›
 *  subTaskOf`: its sub-task, or the group of the sheet's sub-tasks one of which shows another's answer; its own id when no sheet
 *  built it), and `blank`, a faded item's blanked last steps (`› blankOf`). Set by `concept-plan-load.ts ›
 *  loadPlanData`: `heldOpen`, a slot of an open mock's blueprint names it or an item of its group — planned, proposed,
 *  ready or running (a paused sitting still runs) — so its group serves no stage until the mock is submitted or
 *  skipped; `groupLastDay`, the latest serve of an item of its group in any unit's bank (a group spans units). */
export interface BankItem {
  id: string; family: ItemFamily; status: ItemStatus; holdout: boolean; depth: number | null; form: string | null;
  exposures: number; lastServedDay: number | null; targetId?: string | null; examFormat?: string | null; standIn?: boolean; legacy?: true;
  subTask?: string; blank?: 1 | 2 | null; heldOpen?: true; groupLastDay?: number | null;
}
export interface SelectOptions {
  /** Today's day number: the recency rules need it (without it none applies). */
  today?: number;
  /** Study days in (day, today] (`concept-calendar.ts › studyDaysBetween`); default today − day. */
  studyDaysSince?: (day: number) => number;
  procedure?: ConceptPolicy["procedure"];
}
export type Selection = { itemId: string; need?: AuthoringNeed } | { need: AuthoringNeed };

/** A deep item rests this many study days after it was served. */
export const DEEP_REST_STUDY_DAYS = 7;
/** Set units: whole-set recall until this many production successes. */
export const SET_WHOLE_UNTIL = 2;
/** A Kern deep slot rejected this often is served as a core recall. */
export const DEEP_REJECTIONS_TO_CORE = 2;
/** `ConceptItem.form` of the relearn author's statements (a deep confident error serves one first). */
export const RELEARN_FORM = "relearn";
/** From this depth a Study's every CHAIN_EVERY-th deep review is a chain. */
const CHAIN_FROM_DEPTH = 2;
const CHAIN_EVERY = 3;

const servable = (i: BankItem) => i.status === "live" && !i.holdout;
/** Fewest exposures, then longest unseen (never served first), then id: the same pick every time. */
function best(items: readonly BankItem[]): BankItem | null {
  return [...items].sort((a, b) => a.exposures - b.exposures || (a.lastServedDay ?? -Infinity) - (b.lastServedDay ?? -Infinity) || a.id.localeCompare(b.id))[0] ?? null;
}
const served = (i: BankItem, need?: AuthoringNeed): Selection => (need ? { itemId: i.id, need } : { itemId: i.id });
/** [P11] The open twin an adopted ladder core is served on its due day (`BankItem.legacy`), the
 *  best by the selector's order (fewest exposures, longest unseen, id); null when none is open. */
export function openTwinOf(bank: readonly BankItem[]): BankItem | null {
  return best(bank.filter((i) => servable(i) && i.legacy === true));
}

type QuickTarget = "reverse" | "forward" | "core" | "stand_in" | "set" | "closed" | "statement";
/** [P9h2] A core unit's quick forms: its core recall, then a card standing in for it (a returning core item comes first). */
const CORE_FORMS: QuickTarget[] = ["core", "stand_in"];
function quickItems(bank: readonly BankItem[], form: QuickTarget): BankItem[] {
  return bank.filter((i) => {
    switch (form) {
      // a core unit reaches a card standing in for it only as `stand_in`, after its core recall (a fact's bank never marks it)
      case "reverse": return i.family === "reverse_cue" && !i.standIn;
      case "forward": return i.family === "forward_cue" && (i.form === null || i.form === "forward" || i.form === "study_brief") && !i.standIn;
      case "core": return i.family === "forward_cue" && i.form === "core";
      case "stand_in": return !!i.standIn;
      case "set": return i.family === "set_recall";
      case "closed": return i.family === "single_choice";
      case "statement": return i.family === "statement";
    }
  });
}
/** The unit's production forms in order of preference (K-R8: an unsuitable one gives way). */
function productionForms(unit: SelectUnit, first: QuickTarget | null = null): QuickTarget[] {
  if (unit.kind === "set") return ["set"];
  if (unit.kind === "core") return CORE_FORMS;
  const both: QuickTarget[] = first === "forward" ? ["forward", "reverse"] : ["reverse", "forward"];
  const suitable = both.filter((f) => !unit.unsuitableForms.includes(f));
  return suitable.length ? suitable : both;
}
function quickNeed(unit: SelectUnit): AuthoringNeed {
  if (unit.kind === "set") return { kind: "quick", factIds: [], setIds: [unit.id] };
  if (unit.kind === "core") return { kind: "quick", factIds: [], coreIds: [unit.conceptId] };
  return { kind: "quick", factIds: [unit.id] };
}
/** The best item of the first production form that has one, else the quick need. */
function production(unit: SelectUnit, bank: readonly BankItem[], first: QuickTarget | null, extraNeed?: AuthoringNeed): Selection {
  for (const form of productionForms(unit, first)) {
    const item = best(quickItems(bank, form));
    if (item) return served(item, extraNeed);
  }
  return { need: quickNeed(unit) };
}

function selectSet(unit: SelectUnit, bank: readonly BankItem[]): Selection {
  const whole = best(quickItems(bank, "set"));
  const weakTurn = unit.productionSuccesses >= SET_WHOLE_UNTIL && unit.lastFamily === "set_recall" && unit.weakMembers.length > 0;
  if (weakTurn) {
    const weak = best(quickItems(bank, "reverse").filter((i) => !!i.targetId && unit.weakMembers.includes(i.targetId)));
    if (weak) return served(weak);
    const need: AuthoringNeed = { kind: "quick", factIds: [...unit.weakMembers] };
    return whole ? served(whole, need) : { need };
  }
  return whole ? served(whole) : { need: quickNeed(unit) };
}

/**
 * [owner, 2026-11-24] „Fall zum Ankreuzen“: the case twin (`case_choice`, `concept-case-twin.ts`) a core's non-promoting
 * deep turn may be ticked with — live, not held out, rested `DEEP_REST_STUDY_DAYS` study days, the best by the selector's
 * order; null for a hypercorrection or a core never produced (K-M2, K-B9: those get a production form) and when none is
 * servable. The planner asks before it plans the tick (`concept-plan-candidates.ts`), the selector when it serves it.
 */
export function caseTwinFor(unit: Pick<SelectUnit, "hypercorrection" | "productionSuccesses">, bank: readonly BankItem[], opts: SelectOptions = {}): BankItem | null {
  if (unit.hypercorrection || unit.productionSuccesses < 1) return null;
  return best(bank.filter((i) => servable(i) && i.family === "case_choice" && !recentlyServed(i, opts)));
}

function selectQuick(unit: SelectUnit, form: QuickFormRequest, bank: readonly BankItem[], opts: SelectOptions): Selection {
  if (unit.kind === "set") return selectSet(unit, bank);
  const asked: QuickTarget | null = form === "reverse" || form === "forward" ? form : null;
  const closedLike = form === "closed" || form === "statement" || form === "discrimination";
  // K-M2 / K-B9: a hypercorrection and a unit without a production success get the production form.
  if (closedLike && (unit.hypercorrection || unit.productionSuccesses < 1)) return production(unit, bank, null);
  if (form === "case") {
    const twin = caseTwinFor(unit, bank, opts);
    return twin ? served(twin) : production(unit, bank, "core");
  }
  if (form === "discrimination") {
    const pair = best(quickItems(bank, "reverse"));
    if (pair && !unit.unsuitableForms.includes("reverse")) return served(pair);
    const choice = unit.unsuitableForms.includes("sc") ? null : best(quickItems(bank, "closed"));
    if (choice && unit.lastFamily !== "single_choice") return served(choice);
    return production(unit, bank, null, unit.kind === "fact" ? { kind: "closed", factId: unit.id, format: "sc" } : undefined);
  }
  if (form === "closed" || form === "statement") {
    const blocked = form === "closed" && (unit.unsuitableForms.includes("sc") || unit.lastFamily === "single_choice");
    const item = blocked ? null : best(quickItems(bank, form));
    if (item) return served(item);
    const need: AuthoringNeed | undefined = !blocked && unit.kind === "fact" ? { kind: "closed", factId: unit.id, format: form === "closed" ? "sc" : "statement" } : undefined;
    return production(unit, bank, null, need);
  }
  return production(unit, bank, form === "core" ? "core" : asked);
}

function recentlyServed(i: BankItem, opts: SelectOptions): boolean {
  if (i.lastServedDay === null || opts.today === undefined) return false;
  const since = opts.studyDaysSince ? opts.studyDaysSince(i.lastServedDay) : opts.today - i.lastServedDay;
  return since < DEEP_REST_STUDY_DAYS;
}

function selectDeep(unit: SelectUnit, req: Extract<FormRequest, { kind: "deep" }>, bank: readonly BankItem[], opts: SelectOptions): Selection {
  const need = (form?: DepthForm): AuthoringNeed => ({ kind: "deep", conceptId: unit.conceptId, depth: req.depth, form: form ?? req.forms[0], partnerId: req.partnerId, examFormat: req.examFormat });
  const relearn = unit.hypercorrection ? best(bank.filter((i) => i.family === "statement" && i.form === RELEARN_FORM)) : null;
  if (relearn) return served(relearn);
  // [P11] the twin asked for by id is served as it is: no rest rule (served but unanswered, it comes back on the next due day)
  const twin = req.twinId ? bank.find((i) => i.id === req.twinId) : undefined;
  if (twin) return served(twin);
  const atDepth = bank.filter((i) => (i.family === "deep" || i.family === "chain") && i.depth === req.depth && !recentlyServed(i, opts));
  const chainTurn = unit.cardKind === "Study" && req.depth >= CHAIN_FROM_DEPTH && (unit.deepReviews ?? 0) % CHAIN_EVERY === CHAIN_EVERY - 1;
  const chain = best(atDepth.filter((i) => i.family === "chain"));
  if (chainTurn && chain) return served(chain);
  const fits = (i: BankItem) => i.family === "deep" && (!req.forms.length || (i.form !== null && req.forms.includes(i.form as DepthForm)));
  // P7 review C08: in the exam's run-up an exam-format item first; without one the practice item
  // is served and an exam-format one is written for next time.
  const exam = req.examFormat ? best(atDepth.filter((i) => fits(i) && !!i.examFormat)) : null;
  if (exam) return served(exam, chainTurn ? need("chain") : undefined);
  const item = best(atDepth.filter(fits)) ?? (req.forms.includes("chain") ? chain : null);
  if (item) return served(item, chainTurn ? need("chain") : req.examFormat ? need() : undefined);
  // K-R8: until a draft passes, a slot rejected twice is filled by a core recall (its pro re-check runs); [P9h2] by a card
  // standing in for a dead core recall when there is none.
  const core = unit.deepRejections >= DEEP_REJECTIONS_TO_CORE ? CORE_FORMS.map((f) => best(quickItems(bank, f))).find((i) => !!i) : null;
  if (core) return served(core);
  return { need: need(chainTurn ? "chain" : undefined) };
}

/** [P14] One sub-task group at a procedure request: its live items at the stage, and over every bank item
 *  of it (any stage, any status — a mock's held-out item too; a serve in another unit's bank, `groupLastDay`)
 *  the latest serve and the exposures' sum. */
interface SubTask { key: string; items: BankItem[]; exposures: number; last: number | null }
const subTaskKey = (i: BankItem): string => i.subTask ?? i.id;
const neverFirst = (day: number | null): number => day ?? -Infinity;
/** [P14 review SPEC14-02] The stages a request falls back to, nearest first (a tie: the easier one). */
const STAGE_ORDER: Record<ProcedureStage, readonly ProcedureStage[]> = { worked: ["worked", "faded", "full"], faded: ["faded", "worked", "full"], full: ["full", "faded", "worked"] };

/**
 * A procedure stage (book §5.3.1, §5.3.2, D60; [P14] spec G): the live items at the stage grouped by
 * sub-task group (`BankItem.subTask`; an item without one is its own); a group one of whose items an
 * open mock holds (`heldOpen`) never serves (SK-07: its worked and faded items show the steps the
 * mock asks). Fresh = never served, no `today`, or unseen for `procedure.resolveGapDays`; among the
 * fresh groups `best`'s order — fewest exposures, longest unseen (never first), key — so items
 * without a sub-task are picked exactly as before P14 (SK-20); none fresh → the longest unseen (key).
 * Inside it: fewest exposures, the smaller blank (none, 1, 2), the oldest serve, id. [P14 review
 * SPEC14-02, COR-04] A bank with no live, unheld item at the stage serves its nearest stage that has
 * one (`STAGE_ORDER`): a unit built only of output read-offs (one full item each) or of „Zeigen Sie,
 * dass …“ sub-tasks (a worked item alone), or whose last full item a mock took, is never stuck on its
 * dial — no sheet item is written later (the night writes no procedure need). Nothing at any stage →
 * the need at the requested stage.
 */
function selectProcedure(unit: SelectUnit, stage: ProcedureStage, live: readonly BankItem[], bank: readonly BankItem[], opts: SelectOptions): Selection {
  const gap = (opts.procedure ?? CONCEPT_POLICY.procedure).resolveGapDays;
  const all = bank.filter((i) => i.family === "procedure");
  const held = new Set(all.filter((i) => i.heldOpen).map(subTaskKey));
  for (const at of STAGE_ORDER[stage]) {
    const groups = new Map<string, SubTask>();
    for (const i of live) {
      if (i.family !== "procedure" || i.form !== at || held.has(subTaskKey(i))) continue;
      const g = groups.get(subTaskKey(i)) ?? { key: subTaskKey(i), items: [], exposures: 0, last: null };
      g.items.push(i);
      groups.set(g.key, g);
    }
    for (const i of all) {
      const g = groups.get(subTaskKey(i));
      if (!g) continue;
      g.exposures += i.exposures;
      for (const day of [i.lastServedDay, i.groupLastDay ?? null]) if (day !== null) g.last = Math.max(g.last ?? -Infinity, day);
    }
    const list = [...groups.values()];
    const fresh = list.filter((g) => g.last === null || opts.today === undefined || opts.today - g.last >= gap);
    const group = fresh.sort((a, b) => a.exposures - b.exposures || neverFirst(a.last) - neverFirst(b.last) || a.key.localeCompare(b.key))[0]
      ?? list.sort((a, b) => neverFirst(a.last) - neverFirst(b.last) || a.key.localeCompare(b.key))[0];
    const item = group?.items.sort((a, b) => a.exposures - b.exposures || (a.blank ?? 0) - (b.blank ?? 0)
      || neverFirst(a.lastServedDay) - neverFirst(b.lastServedDay) || a.id.localeCompare(b.id))[0];
    if (item) return served(item);
  }
  return { need: { kind: "procedure", procedureId: unit.id, stage } };
}

/** The item a due unit is served with, or what must be written (book §5.3.2). [P14] A procedure request
 *  reads the whole bank too: a sub-task's record and an open mock's hold span every status. */
export function selectItemForUnit(unit: SelectUnit, request: FormRequest, bank: readonly BankItem[], opts: SelectOptions = {}): Selection {
  const live = bank.filter(servable);
  switch (request.kind) {
    case "quick": return selectQuick(unit, request.form, live, opts);
    case "deep": return selectDeep(unit, request, live, opts);
    case "procedure": return selectProcedure(unit, request.stage, live, bank, opts);
    case "integration": {
      const item = best(live.filter((i) => i.family === "integration"));
      return item ? served(item) : { need: { kind: "integration", conceptId: unit.conceptId } };
    }
  }
}
