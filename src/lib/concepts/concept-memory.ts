/**
 * The memory dial of the Konzept-Lernen team engine (docs/concepts-schedule.md, book §5.4.1): one
 * memory state per unit (a fact, a set, a Kern concept's core, a procedure), grown by spaced
 * recall. Stability S is in days (recall 90 % after S days); a success multiplies it by the
 * confidence (sicher 2.5, unsicher 1.6, geraten 1.2, single choice at most 1.3) on the elapsed
 * time clamped to [S/2, 2S]; a miss keeps a quarter and relearns the next study day. The gap to
 * the next review is the interval at which the predicted recall falls to the day's target.
 *
 * Only the first graded spaced attempt of a study day moves memory (a first-of-day window
 * refresh too); requeues inside a Runde feed the intake criterion only, „Ich meinte das“ is a
 * weak event (no growth, no lapse, due the next study day), and a mock answer never grows
 * stability: a success is a weak event at the unchanged S, a miss a lapse. Form choice
 * (pickForm) is deterministic per unit and day.
 *
 * Dates (root rule 4): decideMemory returns the raw gap; the caller levels it into the pristine
 * ladder day (levelLadderDay = ladderDueDate) and derives the due day (deriveNextDay =
 * nextReviewDate) from the study-day mask and the exam layer's window and pull days. A
 * sweep-only unit waiting for its exam carries a floor (`MemoryDecision.floorDay`,
 * `sweepFloorDay`): neither levelling nor the mask may move it back to the exam day or before.
 * The exam snap (`examSnapDay`) is a floor of the derived day only, so the ladder day never
 * carries it; every derive passes `derivedFloorDay`.
 *
 * Pure: integer day numbers (src/lib/concepts/concept-days.ts converts on the server), every
 * tunable from `CONCEPT_POLICY.memory` passed in as a slice, so the semester simulation runs
 * these exact rules under varied policies.
 */
import { balanceDay } from "@/lib/concepts/concept-ladder";
import { maskBeforeBy, nextStudyDayBy } from "@/lib/concepts/concept-calendar";
import type { FactType, Tier } from "@/lib/concepts/concept-facts";
import type { ClimbContext, Confidence, ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

export type MemoryPhase = "new" | "learning" | "review" | "relearn";
export type ReviewSource = "code_recall" | "code_closed" | "micro" | "deep" | "mock";
/** The form a unit is asked in; core and cold map to the forward cue form "core". */
export type ItemForm = "reverse" | "forward" | "set" | "closed" | "statement" | "discrimination" | "core" | "cold" | "stage_item" | "deep";
/** Targets are set per class: cores, procedures and T1 facts are "high". */
export type TierClass = "high" | "T2" | "T3";

/** A unit's memory (the ConceptMemory columns, dates as day numbers). */
export interface MemoryState {
  kind: MemoryUnitKind; tier: Tier; phase: MemoryPhase;
  /** Days until predicted recall falls to 90 %. */
  stability: number;
  /** Spaced successes (the intake counts as the first). */
  reps: number;
  /** Lifetime misses after intake; a leech from `memory.leechLapses`. */
  lapses: number;
  lastReviewDay: number | null; lastConfidence: Confidence | null; lastForm: ItemForm | null; lastCorrect: boolean | null;
  /** The pristine plan (ladderDueDate as a day number). decideMemory sets it unlevelled;
   *  the writer replaces it with levelLadderDay. */
  ladderDay: number | null;
  /** Recognition sweeps before the exam only (T3, chronic T2 debt, backfilled T2). */
  sweepOnly: boolean;
  ruleVersion: number;
}
/** One graded attempt as the memory dial reads it. */
export interface ReviewEvent {
  day: number; correct: boolean;
  /** The effective confidence (effectiveConfidence). */
  confidence: Confidence;
  source: ReviewSource;
  /** A single-choice answer: growth capped at `memory.closedCap`, never an intake success. */
  closed: boolean;
  /** Correct PRODUCTION attempts of this unit in the current Runde, this one included. */
  sessionCorrect: number;
  context: ClimbContext;
  recall?: 0 | 1 | 2;
  /** The form it was asked in (kept as lastForm, which pickForm alternates against). */
  form?: ItemForm | null;
  /** The module's next exam (sweep-only units: their gaps wait until the day after it). */
  examDay?: number | null;
}
export interface MemoryDecision {
  next: MemoryState;
  /** Days from the event to the next review; null = no date write (same_day, ignored). */
  gapDays: number | null;
  /** The earliest day the writer may level the ladder day to (levelLadderDay's `floorDay`): the
   *  day after the exam for a sweep-only unit whose next review waits for it (`sweepFloorDay`);
   *  null = no floor. The due day's floor is `derivedFloorDay` (this one, else the exam snap). */
  floorDay: number | null;
  /** weak = no growth and no lapse: „Ich meinte das“ (due the next study day) or a mock success
   *  (the next interval at the unchanged S). */
  outcome: "intro" | "criterion_pending" | "grow" | "lapse" | "weak" | "same_day" | "ignored";
}

export const MEMORY_RULE_VERSION = 1;

/** Fact types asked term-first (a reverse cue: the key is a short name, a number, a class). */
const REVERSE_FIRST_TYPES: ReadonlySet<FactType> = new Set<FactType>(["attribution", "structure_function", "number", "classification", "sequence"]);
/** A reverse cue asks for a key of at most this many words. */
const REVERSE_KEY_MAX_WORDS = 6;
const LN_90 = Math.log(0.9);
const CONFIDENCE_RANK: Record<Confidence, number> = { guess: 0, unsure: 1, sure: 2 };

/** One decimal, robust against binary fractions (6.25 → 6.3, 1.875 → 1.9). */
function round1(x: number): number {
  return Math.round(x * 10 + 1e-9) / 10;
}

/* ── contexts, classes, new units ──────────────────────────────────────────────────────── */

/**
 * How an attempt may move the dials (O18, book §5.3.9): a mock → "mock"; „Ich meinte das“ →
 * "override"; a requeue inside the Runde or a RETRY item → "in_session"; a non-promoting
 * window refresh → "refresh"; else "spaced". Stored on ConceptAttempt.climbContext. Memory
 * grows on "spaced" and "refresh" (first of the day); "mock" never grows it (a miss lapses);
 * only "spaced" counts for a climb (concept-depth.ts › decideDeep).
 */
export function climbContextOf(a: { mode: "practice" | "mock"; grader: string; requeueIndex: number; family: ItemFamily; nonPromoting: boolean }): ClimbContext {
  if (a.mode === "mock") return "mock";
  if (a.grader === "override") return "override";
  if (a.requeueIndex > 0 || a.family === "retry") return "in_session";
  if (a.nonPromoting) return "refresh";
  return "spaced";
}

/** Cores, procedures and T1 units are "high"; the others keep their tier. */
export function tierClassOf(kind: MemoryUnitKind, tier: Tier): TierClass {
  if (kind === "core" || kind === "procedure" || tier === "T1") return "high";
  return tier === "T2" ? "T2" : "T3";
}

/** A unit at card commit: phase new, S = initialStability; T3 is sweep-only. */
export function newState(kind: MemoryUnitKind, tier: Tier, p: ConceptPolicy["memory"] = CONCEPT_POLICY.memory): MemoryState {
  return {
    kind, tier, phase: "new", stability: p.initialStability, reps: 0, lapses: 0, lastReviewDay: null, lastConfidence: null,
    lastForm: null, lastCorrect: null, ladderDay: null, sweepOnly: tier === "T3", ruleVersion: MEMORY_RULE_VERSION,
  };
}

/** A leech: chronically missed (lapses ≥ `memory.leechLapses`; derived, never stored). With a
 *  recorded confusion its next form is a discrimination item. */
export function isMemoryLeech(state: Pick<MemoryState, "lapses">, p: ConceptPolicy["memory"]): boolean {
  return state.lapses >= p.leechLapses;
}

/**
 * Correct production attempts in one Runde that introduce a unit: sweep-only units and
 * procedures 1 (stage items are never requeued); a Kern core `memory.intakeCriterionCore` on its
 * quick intake item (2 [P3c]), 1 on a deep item (never requeued: without the depth-1 credit the
 * first deep item introduces the core on RECALL ≥ 1); facts and sets
 * `memory.intakeCriterion[tier]` (T1 2). `source` = the attempt's ReviewEvent.source.
 */
export function intakeCriterionFor(state: Pick<MemoryState, "kind" | "tier" | "sweepOnly">, p: ConceptPolicy["memory"], source?: ReviewSource): number {
  if (state.sweepOnly || state.kind === "procedure") return 1;
  if (state.kind === "core") return source === "deep" ? 1 : p.intakeCriterionCore;
  return p.intakeCriterion[state.tier];
}

/** The interval at which recall falls to `target`: max(1, round(S × ln t / ln 0.9)). */
export function intervalFor(stability: number, target: number): number {
  if (!(target > 0 && target < 1)) throw new RangeError(`concept memory: a recall target lies in (0, 1): ${target}`);
  const factor = Math.log(target) / LN_90;   // exactly 1 for 0.9
  const s = Number.isFinite(stability) && stability > 0 ? stability : 0;
  return Math.max(1, Math.round(s * factor));
}

/* ── the rule ──────────────────────────────────────────────────────────────────────────── */

/**
 * One graded attempt → the unit's next memory state and gap (book §5.4.1):
 * - intake (new/learning): correct ∧ ¬override ∧ (production, or sweep-only) ∧ sessionCorrect
 *   ≥ the intake criterion → review, S = initialStability, reps 1 (`intro`); anything else →
 *   learning, due the next study day, S/reps/lapses unchanged (`criterion_pending`);
 * - afterwards: in_session → `ignored`; a second attempt on the same study day → `same_day`
 *   (neither writes a date); override → `weak`: no growth, no lapse, due the next study day
 *   (replayed in place of the miss it revises, it leaves S and lapses as before that miss);
 * - success (`grow`, spaced or a first-of-day refresh): S' = min(maxStability, max(S,
 *   round1(clamp(elapsed, S/2, 2S) × m)));
 * - a mock success (`weak`, book §5.3.9: a mock never grows memory): S and reps unchanged,
 *   phase review, the next interval at the unchanged S from the mock day (the caller consumes
 *   the window);
 * - miss (`lapse`, a mock miss too): S' = max(initialStability, round1(S × lapseKeep)),
 *   lapses + 1, relearn, due the next study day.
 * A sweep-only unit's gaps after a success wait until the day after its exam while the exam
 * is ahead (`ev.examDay`), and `floorDay` keeps levelling and the mask from moving that day back
 * (`sweepFloorDay`); after the exam its gaps are ordinary. The exam snap never changes the gap
 * or the ladder day [P3c]: the derived day applies it (`examSnapDay`).
 */
export function decideMemory(state: MemoryState, ev: ReviewEvent, target: number, p: ConceptPolicy["memory"]): MemoryDecision {
  const touched = (change: Partial<MemoryState>, gap: number): MemoryState => ({
    ...state, lastReviewDay: ev.day, lastConfidence: ev.confidence, lastForm: ev.form ?? state.lastForm, lastCorrect: ev.correct,
    ladderDay: ev.day + gap, ...change,
  });
  const sweepGap = (gap: number) =>
    state.sweepOnly && ev.examDay != null && ev.examDay > ev.day ? Math.max(gap, ev.examDay + 1 - ev.day) : gap;
  const decided = (next: MemoryState, gapDays: number, outcome: MemoryDecision["outcome"]): MemoryDecision =>
    ({ next, gapDays, floorDay: sweepFloorDay(next, ev.examDay), outcome });
  const unchanged = (outcome: "same_day" | "ignored"): MemoryDecision => ({ next: state, gapDays: null, floorDay: null, outcome });

  if (state.phase === "new" || state.phase === "learning") {
    const production = !ev.closed || state.sweepOnly;
    if (ev.correct && ev.context !== "override" && production && ev.sessionCorrect >= intakeCriterionFor(state, p, ev.source)) {
      const stability = p.initialStability;
      const gap = sweepGap(Math.min(p.maxIntervalDays, intervalFor(stability, target)));
      return decided(touched({ phase: "review", stability, reps: 1 }, gap), gap, "intro");
    }
    return decided(touched({ phase: "learning" }, 1), 1, "criterion_pending");
  }
  if (ev.context === "in_session") return unchanged("ignored");
  if (state.lastReviewDay === ev.day) return unchanged("same_day");
  if (ev.context === "override") return decided(touched({}, 1), 1, "weak");

  const S = state.stability;
  if (ev.correct && ev.context === "mock") {
    const gap = sweepGap(Math.min(p.maxIntervalDays, intervalFor(S, target)));
    return decided(touched({ phase: "review" }, gap), gap, "weak");
  }
  if (ev.correct) {
    const mult = ev.closed ? Math.min(p.mult[ev.confidence], p.closedCap) : p.mult[ev.confidence];
    const elapsed = state.lastReviewDay === null ? S : ev.day - state.lastReviewDay;
    const [lo, hi] = p.growthBase;
    const base = Math.min(hi * S, Math.max(lo * S, elapsed));
    const stability = Math.min(p.maxStability, Math.max(S, round1(base * mult)));
    const gap = sweepGap(Math.min(p.maxIntervalDays, intervalFor(stability, target)));
    return decided(touched({ phase: "review", stability, reps: state.reps + 1 }, gap), gap, "grow");
  }
  const stability = Math.max(p.initialStability, round1(S * p.lapseKeep));
  return decided(touched({ phase: "relearn", stability, lapses: state.lapses + 1 }, 1), 1, "lapse");
}

/**
 * Members a set answer must hit for the set's one memory row to count it recalled [P9c]: every
 * member of an ordered set or of one below `memory.setMissAllowedFrom` members, one fewer from that
 * many unordered members on — so the one miss never hides a step's place, and a short list is
 * never half-known. `concept-keyed-grade.ts › gradeSet` grades his answer at it (the blind
 * solver's check asks every member); a partial answer stays a miss.
 */
export function setHitsNeeded(size: number, ordered: boolean, p: Pick<ConceptPolicy["memory"], "setMissAllowedFrom"> = CONCEPT_POLICY.memory): number {
  return !ordered && size >= p.setMissAllowedFrom ? size - 1 : size;
}

/**
 * The floor of a sweep-only unit waiting for its exam (book §5.4.1): when its ladder day lies
 * after the exam and its last review before it, the day after the exam — levelLadderDay and
 * deriveNextDay never go below it, so the unit is not due on the eve or the exam day. Null for
 * every other unit, before the ladder passes the exam (a miss relearns the next study day) and
 * once the exam is behind the last review. Writers that re-derive a stored row (a mask change,
 * a window re-plan) pass it with the module's next exam.
 */
export function sweepFloorDay(state: Pick<MemoryState, "sweepOnly" | "ladderDay" | "lastReviewDay">, examDay: number | null | undefined): number | null {
  if (!state.sweepOnly || examDay == null || state.ladderDay === null || state.ladderDay <= examDay) return null;
  if (state.lastReviewDay !== null && state.lastReviewDay >= examDay) return null;
  return examDay + 1;
}

/**
 * The exam snap as a floor of the derived day (`memory.examSnapDays`, orchestrator decision E):
 * a high unit in review, not sweep-only, whose stored ladder day lies in [E − examSnapDays, E)
 * — the eve serves only relearn — and whose R(E) ≥ target − examSnapMargin is due no earlier
 * than E + 1. Only deriveNextDay applies it (DerivedInputs.floorDay via `derivedFloorDay`); the
 * ladder day never moves, so deleting or moving the exam restores the plan exactly (root rule 4).
 * `target` = the one its gap was computed for (`concept-window.ts › targetFor` on the last
 * review day). Null for every other unit, and with examSnapDays 0.
 */
export function examSnapDay(state: MemoryState, examDay: number | null | undefined, target: number, p: ConceptPolicy["memory"]): number | null {
  if (p.examSnapDays <= 0 || examDay == null || state.sweepOnly || state.phase !== "review" || state.ladderDay === null) return null;
  if (tierClassOf(state.kind, state.tier) !== "high" || state.ladderDay >= examDay || state.ladderDay < examDay - p.examSnapDays) return null;
  return predictedRecall(state, examDay) >= target - p.examSnapMargin ? examDay + 1 : null;
}

/** The floor every derive of a stored row passes (DerivedInputs.floorDay): the sweep floor, else
 *  the exam snap (a unit never has both: the snap skips sweep-only units). `state.ladderDay` =
 *  the stored, levelled ladder day. */
export function derivedFloorDay(state: MemoryState, examDay: number | null | undefined, target: number, p: ConceptPolicy["memory"]): number | null {
  return sweepFloorDay(state, examDay) ?? examSnapDay(state, examDay, target, p);
}

/**
 * Replays a unit's events (appeals, reports, overrides, voids): decideMemory over the events in
 * day order (stable, so a day's attempts keep their order) from `seed` — `newState` for an
 * introduced unit, `seedCoreFromLadder` for an adopted core. The result's ladderDay is
 * unlevelled; the writer levels it on the current load.
 */
export function foldMemory(seed: MemoryState, events: readonly ReviewEvent[], targetAt: (day: number) => number, p: ConceptPolicy["memory"]): MemoryState {
  let state = seed;
  for (const ev of [...events].sort((a, b) => a.day - b.day)) state = decideMemory(state, ev, targetAt(ev.day), p).next;
  return state;
}

/**
 * Predicted recall on `day`: 0.9^((day − last review) / S); 0 before intake (a unit not yet
 * introduced is not known). Without a stored last review an adopted unit counts as reviewed
 * one interval before its ladder day.
 */
export function predictedRecall(state: MemoryState, day: number): number {
  if (state.phase === "new" || state.phase === "learning") return 0;
  const S = Math.max(state.stability, 1e-6);
  const last = state.lastReviewDay ?? ((state.ladderDay ?? day) - Math.max(1, Math.round(S)));
  return Math.pow(0.9, Math.max(0, day - last) / S);
}

/**
 * The confidence an attempt counts with (O21, no time input): a deep answer → the tapped level
 * (no tap → unsure); a quick answer → „geraten“ → guess, else sure (shown in calibration as
 * „nicht als geraten markiert“); RECALL 1 caps at unsure.
 */
export function effectiveConfidence(i: { deep: boolean; tapped: Confidence | null; guessFlag: boolean; recall?: 0 | 1 | 2 }): Confidence {
  const level: Confidence = i.deep ? i.tapped ?? "unsure" : i.guessFlag ? "guess" : "sure";
  return i.recall === 1 && CONFIDENCE_RANK[level] > CONFIDENCE_RANK.unsure ? "unsure" : level;
}

/* ── forms ─────────────────────────────────────────────────────────────────────────────── */

export interface FormContext {
  day: number; unitId: string; factType: FactType | null;
  /** Words of the fact's key slot (the name, number or class a reverse cue asks for). */
  keySlotWords: number;
  /** Practice single-choice share (`concept-profile.ts › practiceClosedShare`, capped by phase). */
  closedShare: number; closedAvailable: boolean;
  /** A direction, criterion or qualifier-bearing fact; statements are always available (O16). */
  statementEligible: boolean; statementShare: number;
  /** Graded production successes of the unit so far. */
  productionSuccesses: number;
  /** Forms reported or checked as unsuitable for this unit (K-R8). */
  unsuitable: readonly ItemForm[];
  /** A leech (isMemoryLeech) with a recorded confusion partner (K-B8). */
  leechConfusion: boolean;
}

/** FNV-1a of "<unitId>|<day>|<salt>" → [0, 1): the same unit gets the same draw all day. */
export function stableFraction(unitId: string, day: number, salt = ""): number {
  const s = `${unitId}|${day}|${salt}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x1_0000_0000;
}

/** reverse ↔ forward when the chosen one is unsuitable and the other is not. */
function suitable(form: ItemForm, unsuitable: readonly ItemForm[]): ItemForm {
  if (!unsuitable.includes(form)) return form;
  const other: ItemForm | null = form === "reverse" ? "forward" : form === "forward" ? "reverse" : null;
  return other !== null && !unsuitable.includes(other) ? other : form;
}

/** The unit's production form: sets, procedures and cores have one; a fact is asked term-first
 *  (reverse) for attribution, structure-function, number, class and sequence facts whose key
 *  slot has ≤ 6 words, else forward. */
function productionForm(kind: MemoryUnitKind, ctx: FormContext): ItemForm {
  if (kind === "set") return "set";
  if (kind === "procedure") return "stage_item";
  if (kind === "core") return "core";
  const reverse = ctx.factType !== null && REVERSE_FIRST_TYPES.has(ctx.factType) && ctx.keySlotWords <= REVERSE_KEY_MAX_WORDS;
  return suitable(reverse ? "reverse" : "forward", ctx.unsuitable);
}

/**
 * The form of the unit's next quick item (deterministic, D15): a leech with a confusion →
 * discrimination; no production success yet, a miss last time, or relearn → the production
 * form; afterwards single choice on `closedShare` of units and days (when an item exists),
 * else a statement on `statementShare` (when eligible), else facts alternate forward ↔ reverse
 * against the last form. A statement or single choice never comes before the first production
 * success. The selector falls back to the production form when the item is missing.
 */
export function pickForm(state: MemoryState, ctx: FormContext): ItemForm {
  if (ctx.leechConfusion) return "discrimination";
  const production = productionForm(state.kind, ctx);
  const firstSuccessPending = ctx.productionSuccesses < 1 || state.lastCorrect === false || state.phase !== "review";
  if (firstSuccessPending || state.kind === "procedure") return production;
  if (ctx.closedAvailable && !ctx.unsuitable.includes("closed") && stableFraction(ctx.unitId, ctx.day) < ctx.closedShare) return "closed";
  if (ctx.statementEligible && !ctx.unsuitable.includes("statement") && stableFraction(ctx.unitId, ctx.day, "st") < ctx.statementShare) return "statement";
  if (state.kind !== "fact") return production;
  const alternate: ItemForm = state.lastForm === "reverse" ? "forward" : state.lastForm === "forward" ? "reverse" : production;
  return suitable(alternate, ctx.unsuitable);
}

/* ── dates (root rule 4) ───────────────────────────────────────────────────────────────── */

/**
 * The pristine ladder day (ladderDueDate) of a gap: `concept-ladder.ts › balanceDay` over the
 * minute load, where a non-study day never wins (±min(5, round(gap × 0.1)) for gaps ≥ 7; ties
 * closest, then earlier). A short gap keeps its target even on an off day; deriveNextDay masks.
 * A day below `floorDay` (MemoryDecision.floorDay: a sweep-only unit waiting for its exam)
 * never wins either.
 */
export function levelLadderDay(targetDay: number, gapDays: number, loadMinutes: (day: number) => number, isStudy: (day: number) => boolean,
  floorDay: number | null = null): number {
  return balanceDay(targetDay, gapDays, (d) => (isStudy(d) && (floorDay === null || d >= floorDay) ? loadMinutes(d) : Infinity));
}

export interface DerivedInputs {
  ladderDay: number; lastReviewDay: number | null; windowDay: number | null; windowDone: boolean; pullDay: number | null; pullDone: boolean;
  /** The ladder day is never masked below this day (`derivedFloorDay`: the sweep floor or the
   *  exam snap; null or absent = none). */
  floorDay?: number | null;
}

/**
 * The due day (nextReviewDate): min(the ladder day masked to the study day on or before it —
 * never before the day after the last review nor below `floorDay`, else the next study day —,
 * the unconsumed window day, the unconsumed pull day), never before the day after the last
 * review, always a study day. A ladder day on a study day comes back unchanged; without window
 * and pull the result is exactly the masked ladder (deleting an exam restores it). A
 * never-reviewed unit is not moved earlier than its ladder day (its intake day).
 */
export function deriveNextDay(i: DerivedInputs, isStudy: (day: number) => boolean): number {
  const floor = i.lastReviewDay === null ? null : i.lastReviewDay + 1;
  const maskFloor = Math.max(floor ?? i.ladderDay, i.floorDay ?? -Infinity);
  let next = maskBeforeBy(i.ladderDay, maskFloor, isStudy);
  if (i.windowDay !== null && !i.windowDone) next = Math.min(next, i.windowDay);
  if (i.pullDay !== null && !i.pullDone) next = Math.min(next, i.pullDay);
  if (floor !== null && next < floor) next = floor;
  return isStudy(next) ? next : nextStudyDayBy(next, isStudy);
}

/* ── seeds and intake ──────────────────────────────────────────────────────────────────── */

/**
 * The core memory of an adopted ladder concept (Phase 11, frozen Concept columns): S by Stufe
 * (`memory.seedStabilityByStufe` 1, 3, 7, 21, 60; maintenance passes → seedMaintenanceStability
 * 180; relearn keeps lapseKeep of it), reps = (Stufe − 1) + maintenance, lapses = lapseCount,
 * both days copied. A concept never graded (Stufe 1, no review) is phase new.
 */
export function seedCoreFromLadder(level: number, phase: "review" | "relearn", maintenance: number, lapseCount: number, lastReviewDay: number | null, ladderDay: number | null, p: ConceptPolicy["memory"]): MemoryState {
  const stufe = Math.min(5, Math.max(1, Math.round(level))) as 1 | 2 | 3 | 4 | 5;
  const kept = Math.max(0, Math.round(maintenance));
  let stability = kept > 0 ? p.seedMaintenanceStability : p.seedStabilityByStufe[stufe];
  if (phase === "relearn") stability = Math.max(p.initialStability, round1(stability * p.lapseKeep));
  const reps = stufe - 1 + kept;
  const never = phase === "review" && reps === 0 && lastReviewDay === null;
  return {
    kind: "core", tier: "T1", phase: never ? "new" : phase, stability, reps, lapses: Math.max(0, Math.round(lapseCount)), lastReviewDay,
    lastConfidence: null, lastForm: null, lastCorrect: never ? null : phase === "review", ladderDay, sweepOnly: false, ruleVersion: MEMORY_RULE_VERSION,
  };
}

/**
 * A new unit's intake day (both of its dates): T1 the first study day from the day after the
 * upload; T2 spread over `memory.intakeOffsets.T2` by the unit's index (2, 3, 4, 5 days after);
 * T3 none (sweep only). The planner decides when intake actually happens (cap per day).
 */
export function intakeDayFor(tier: Tier, index: number, uploadDay: number, nextStudy: (day: number) => number, p: ConceptPolicy["memory"]): number | null {
  if (tier === "T3") return null;
  const offsets = tier === "T1" ? p.intakeOffsets.T1 : p.intakeOffsets.T2;
  if (offsets.length === 0) return nextStudy(uploadDay + 1);
  const i = Number.isInteger(index) ? ((index % offsets.length) + offsets.length) % offsets.length : 0;
  return nextStudy(uploadDay + offsets[i]);
}

/** [2026-10-27] A unit the attachment focus lifts or adds: T2's intake by `index`, but before an exam ahead on `examDay`
 *  no later than its last study day ≤ E − 2, never before the first study day after `today`. */
export function focusIntakeDay(index: number, today: number, examDay: number | null, isStudy: (day: number) => boolean, p: ConceptPolicy["memory"]): number {
  const first = nextStudyDayBy(today + 1, isStudy), day = intakeDayFor("T2", index, today, (d) => nextStudyDayBy(d, isStudy), p) ?? first;
  let last = examDay === null ? day : examDay - 2;
  while (last > first && !isStudy(last)) last--;
  return Math.max(first, Math.min(day, last));
}
