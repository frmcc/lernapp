/**
 * The Runde's session rules of the Konzept-Lernen team engine (docs/concepts-items.md, book
 * §5.3.8, D61, D64): where a missed quick item comes back, when a unit has met its in-session
 * criterion, where a RETRY lands, what counts as a confident error (and how its re-check ends),
 * and what a report sets in motion.
 *
 * - A quick item answered wrong or partial returns after 3–5 other items (the same item) until it
 *   is right once; an intake unit needs its criterion of correct recalls in the Runde (T1 and Kern
 *   cores 2; the first correct re-inserts at gap ≥ 4); after `maxRequeuesPerUnit` requeues it is
 *   „Morgen wieder“ (a miss). Deep, chain, integration and procedure items are never requeued (a
 *   RETRY instead), nor is anything in a mock.
 * - An LLM-graded quick item gets a tentative slot when answered; still pending when the Runde
 *   reaches it, it is skipped forward, and the landed verdict keeps, re-slots or drops it. No
 *   verdict before the Runde ends: the criterion stays open and no rating changes. [owner,
 *   2026-10-23] D5: every typed answer waits for the AI, so a slot's gap counts only the items
 *   ahead that can be served (`insertAt`'s `pending`: an item whose answer is still being graded
 *   never counts).
 * - A RETRY comes 3–5 items after its deep result was marked seen in this Runde, else first in his
 *   next Runde of that study day; it expires with the study day; a failed one comes back once more.
 * - No auto-advance ([owner, 2026-10-23], K-U1 replaced): every reveal shows the PDF and waits for
 *   „Weiter“.
 *
 * Pure, used server-side by the Runde (`concept-attempts.ts › recordAttempt` and the micro
 * reducer): the queue is `ConceptRunde.queue` (remaining item ids in code order), requeue counts
 * are `ConceptRunde.requeues`, the day's counts come from its ConceptAttempt rows. Values from
 * `CONCEPT_POLICY.session`; the intake criterion is the memory dial's (`concept-memory.ts ›
 * intakeCriterionFor`), so the Runde asks exactly as often as the dial needs. No date writes and
 * no memory decision here.
 */
import type { Tier } from "@/lib/concepts/concept-facts";
import type { AttemptStatus, Confidence, ItemFamily, ReportReason } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { intakeCriterionFor, type MemoryPhase, type ReviewSource } from "@/lib/concepts/concept-memory";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

/** Quick families: code- or micro-graded, requeued on a miss until right once. */
export const REQUEUE_FAMILIES: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["reverse_cue", "forward_cue", "set_recall", "statement", "single_choice"]);
/** Families whose confidence is the three-level submit (a confident error is a „sicher“ fail). */
export const THREE_LEVEL_FAMILIES: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["deep", "chain", "integration", "procedure"]);
/** A criterion correct re-inserts the unit at least this many items later (spacing inside the Runde). */
export const CRITERION_MIN_GAP = 4;

/* ── requeue gap and criterion ─────────────────────────────────────────────────────────── */

/**
 * Other items before a requeued item returns: `requeueGap` [3, 5] cycled by the Runde's answer
 * count (gap = 3 + count mod 3), so misses spread across the queue deterministically.
 * `attemptCount` = answers recorded in this Runde before this one.
 */
export function requeueGap(attemptCount: number, p: ConceptPolicy["session"] = CONCEPT_POLICY.session): number {
  const [lo, hi] = p.requeueGap;
  const span = Math.max(1, Math.round(hi) - Math.round(lo) + 1);
  const n = Math.max(0, Math.floor(Number.isFinite(attemptCount) ? attemptCount : 0));
  return Math.round(lo) + (n % span);
}

/** A memory unit as the Runde's criterion reads it (the ConceptMemory row). */
export interface CriterionUnit { kind: MemoryUnitKind; tier: Tier; sweepOnly: boolean; phase: MemoryPhase }

/**
 * Correct recalls a unit needs in this Runde: an intake unit (phase new or learning) the memory
 * dial's intake criterion (`intakeCriterionFor`: T1 facts `memory.intakeCriterion.T1` — the same
 * 2 as `session.criterionNewT1`, pinned equal by the conceptsession suite — a Kern core on its
 * quick intake item `memory.intakeCriterionCore`, 1 on a deep item); every other unit
 * `session.criterionDefault` (1). `source` = the attempt's ReviewEvent source.
 */
export function criterionFor(unit: CriterionUnit | null, source: ReviewSource | undefined, p: Pick<ConceptPolicy, "session" | "memory"> = CONCEPT_POLICY): number {
  if (!unit || (unit.phase !== "new" && unit.phase !== "learning")) return p.session.criterionDefault;
  return intakeCriterionFor(unit, p.memory, source);
}

/** One attempt of the study day as the criterion reads it. */
export interface SessionAttempt {
  /** The memory units it exercised (`AttemptSignal.unitRefs` ids). */
  unitIds: readonly string[];
  status: AttemptStatus;
  /** The memory event's `correct`: a correct quick verdict, RECALL ≥ 1 for a deep answer. */
  correct: boolean;
  /** A single choice: never a production recall. */
  closed: boolean;
  /** [owner, 2026-11-24] A tapped choice code graded on the unit itself (a single choice, a ticked case): a correct one
   *  settles the unit for today (`CriterionStatus.ticked`). Never a member's item on its set's row (an exposure only). */
  tick?: boolean;
  mode: "practice" | "mock";
  /** Counted by his „Ich meinte das“ tap (grader override, O18): a weak event, never a recall. */
  override?: boolean;
}
export interface CriterionStatus {
  need: number; have: number; pending: number; attempts: number; met: boolean;
  /** Requeues used up today: „Morgen wieder“. */
  exhausted: boolean;
  /** An override settled the unit for today: its requeue is gone, the dial keeps it due on the
   *  next study day (a weak event), and the Runde does not ask it again. */
  overridden: boolean;
  /** [owner, 2026-11-24] Every answer of the day was a correct tick and no intake criterion is open: the unit is settled
   *  for today, as `nextMove` settles it inside the Runde. Before, the day's plan asked it again as a typed relearn —
   *  a tick then cost him more than the typed recall it stood for, and the simulator never modelled that second ask. */
  ticked: boolean;
  /** Attempted today, not met, not used up, not settled by an override or a correct tick: the deck serves it again,
   *  so a reload never loses it (a unit waiting only for a verdict stays open too). */
  open: boolean;
}

/**
 * The unit's criterion over the study day's attempts (every Runde of the day): `have` = graded
 * correct production recalls (an override is none), `pending` = answers still being graded;
 * void, ungraded and mock attempts never count. Exhausted once the unit was served more than
 * `maxRequeuesPerUnit` times after its first answer without meeting it. An override takes the
 * item out of the queue like a finished one (`applyMove` with `{ kind: "done", line: null }`).
 * [owner, 2026-11-24] `ticked`: a unit whose answers today are all correct ticks is settled, unless an intake criterion
 * (above `criterionDefault`) is open — a missed tick, or a typed answer beside it, leaves the rule as it was.
 */
export function criterionStatus(unitId: string, attemptsToday: readonly SessionAttempt[], criterion: number,
  p: ConceptPolicy["session"] = CONCEPT_POLICY.session): CriterionStatus {
  const mine = attemptsToday.filter((a) => a.mode === "practice" && a.unitIds.includes(unitId) && a.status !== "void");
  const have = mine.filter((a) => a.status === "graded" && !a.closed && !a.override && a.correct).length;
  const pending = mine.filter((a) => a.status === "pending").length;
  const met = have >= criterion;
  const overridden = !met && mine.some((a) => a.override === true);
  const exhausted = !met && !overridden && mine.length - 1 >= p.maxRequeuesPerUnit && pending === 0;
  const ticked = !met && criterion <= p.criterionDefault && mine.length > 0 && mine.every((a) => a.tick === true && a.status === "graded" && a.correct);
  return { need: criterion, have, pending, attempts: mine.length, met, exhausted, overridden, ticked, open: mine.length > 0 && !met && !exhausted && !overridden && !ticked };
}

/** The server line under a verdict: „Noch {k}× richtig, dann sitzt es.“ (remaining), „Sitzt für
 *  heute.“ (met, only for a criterion above 1), none for a plain criterion of 1. */
export function criterionLine(need: number, have: number): { kind: "remaining"; left: number } | { kind: "met" } | null {
  if (need <= 1) return null;
  return have >= need ? { kind: "met" } : { kind: "remaining", left: need - have };
}

/* ── what happens after an answer ──────────────────────────────────────────────────────── */

/** One answer inside a Runde as the session reads it. */
export interface SessionAnswer {
  family: ItemFamily; mode: "study" | "mock";
  /** "pending" while an LLM grader still has it. */
  outcome: "correct" | "partial" | "wrong" | "pending";
  /** A single choice: its correct answer settles the item, never an intake criterion. */
  closed: boolean;
  /** The unit's criterion (`criterionFor`) and its correct production recalls in this Runde,
   *  this answer included. */
  need: number; have: number;
  /** Times this item was already requeued in this Runde (`ConceptRunde.requeues`) — [owner, 2026-10-23] D5: or answered
   *  here before, when more (`concept-attempt-grade.ts › moveFor`: a slot whose grade failed later came back uncounted). */
  requeues: number;
  /** Answers recorded in this Runde before this one. */
  attemptCount: number;
  /** A RETRY item: its tries so far, this one included. */
  retryTries?: number;
}
/** What the Runde does with the item next; `line` names why: again in this Runde (again), k more correct
 *  recalls to go (criterion), its criterion met for today (met). */
export type SessionMove =
  | { kind: "none" }
  | { kind: "done"; line: "met" | null }
  | { kind: "requeue"; gap: number; line: "again" | "criterion" }
  | { kind: "tomorrow" }
  | { kind: "await"; gap: number | null };

/**
 * The move after an answer (book §5.3.8): mock answers and deep, chain, integration, procedure
 * and why_wrong items → none (a deep miss brings a RETRY instead); a RETRY → requeued once more
 * after a miss while its tries are below `retryTries`; a quick item still being graded → a
 * tentative slot at the gap (≥ CRITERION_MIN_GAP when a correct would not yet meet its criterion; none once its requeues
 * are used up); a miss → requeue at the gap
 * until `maxRequeuesPerUnit`, then tomorrow; a correct single choice → done; a correct recall
 * below its criterion → requeue at gap ≥ CRITERION_MIN_GAP; else done.
 */
export function nextMove(a: SessionAnswer, p: ConceptPolicy["session"] = CONCEPT_POLICY.session): SessionMove {
  if (a.mode === "mock") return { kind: "none" };
  const gap = requeueGap(a.attemptCount, p);
  if (a.family === "retry") {
    if (a.outcome === "pending") return { kind: "await", gap: (a.retryTries ?? 1) < p.retryTries ? gap : null };
    if (a.outcome === "correct") return { kind: "done", line: null };
    return (a.retryTries ?? 1) < p.retryTries ? { kind: "requeue", gap, line: "again" } : { kind: "none" };
  }
  if (!REQUEUE_FAMILIES.has(a.family)) return { kind: "none" };
  const spent = a.requeues >= p.maxRequeuesPerUnit;
  // [owner, 2026-10-23] every typed recall waits for the AI: one a correct would requeue by its criterion waits at that gap
  if (a.outcome === "pending") return { kind: "await", gap: spent ? null : !a.closed && a.have + 1 < a.need ? Math.max(CRITERION_MIN_GAP, gap) : gap };
  if (a.outcome !== "correct") return spent ? { kind: "tomorrow" } : { kind: "requeue", gap, line: "again" };
  if (a.closed || a.have >= a.need) return { kind: "done", line: !a.closed && a.need > 1 ? "met" : null };
  return spent ? { kind: "tomorrow" } : { kind: "requeue", gap: Math.max(CRITERION_MIN_GAP, gap), line: "criterion" };
}

const NONE: ReadonlySet<string> = new Set();

/** The queue with `itemId` after `gap` other items (at the end when fewer remain); an item is
 *  never in the queue twice. [owner, 2026-10-23] D5: an item in `pending` (its latest answer still
 *  being graded, `pendingItems`) is passed over, never counted — the Runde would skip it, so the gap
 *  is `gap` items he can be served. */
export function insertAt(queue: readonly string[], itemId: string, gap: number, pending: ReadonlySet<string> = NONE): string[] {
  const rest = queue.filter((id) => id !== itemId);
  const want = Math.max(0, Math.floor(gap));
  let at = 0;
  for (let counted = 0; at < rest.length && counted < want; at++) if (!pending.has(rest[at])) counted++;
  return [...rest.slice(0, at), itemId, ...rest.slice(at)];
}

/** The queue after an answer's move: a requeue (or a tentative slot) inserted `gap` servable items
 *  on (`insertAt` over `pending`), the item otherwise out of the queue. `requeued` = the item's
 *  requeue count goes up by one. */
export function applyMove(queue: readonly string[], itemId: string, move: SessionMove, pending: ReadonlySet<string> = NONE): { queue: string[]; requeued: boolean } {
  if (move.kind === "requeue") return { queue: insertAt(queue, itemId, move.gap, pending), requeued: true };
  if (move.kind === "await" && move.gap !== null) return { queue: insertAt(queue, itemId, move.gap, pending), requeued: false };
  return { queue: queue.filter((id) => id !== itemId), requeued: false };
}

/** Items of a Runde whose latest answer is still being graded (skipped forward, K-U1/O13; moved here
 *  from `concept-attempt-views.ts` for the gap of D5). A chain's step answers never count: a chain
 *  stays queued, next step up, until its last step. */
export function pendingItems(attempts: readonly { itemId: string; status: string; submittedAt: Date; stepId: string | null }[]): Set<string> {
  const latest = new Map<string, string>();
  for (const a of [...attempts].sort((x, y) => x.submittedAt.getTime() - y.submittedAt.getTime())) if (a.status !== "void" && !a.stepId) latest.set(a.itemId, a.status);
  return new Set([...latest].filter(([, s]) => s === "pending").map(([id]) => id));
}

/**
 * Pending items at the head of the queue are skipped forward (removed): the landed verdict
 * re-slots them (`verdictLanded`). The Runde serves the first item not waiting for a grade.
 */
export function skipPending(queue: readonly string[], pending: ReadonlySet<string>): { queue: string[]; skipped: string[] } {
  let i = 0;
  while (i < queue.length && pending.has(queue[i])) i++;
  return { queue: queue.slice(i), skipped: queue.slice(0, i) };
}

/**
 * A micro verdict landed for an item of an open Runde: `move` = `nextMove` with the landed
 * outcome. A requeue keeps its tentative slot while the item is still queued (placed `gap`
 * servable items on, and every item he answered since was one of them), else it is re-slotted
 * `gap` servable items after the current head (`insertAt` over `pending`); done, tomorrow and none
 * take it out. `requeued` = the item's requeue count goes up by one.
 */
export function verdictLanded(queue: readonly string[], itemId: string, move: SessionMove, pending: ReadonlySet<string> = NONE): { queue: string[]; requeued: boolean } {
  if (move.kind === "requeue") {
    return queue.includes(itemId) ? { queue: [...queue], requeued: true } : { queue: insertAt(queue, itemId, move.gap, pending), requeued: true };
  }
  return { queue: queue.filter((id) => id !== itemId), requeued: false };
}

/** ConceptRunde.requeues with one more requeue of `itemId`. */
export function bumpRequeues(requeues: readonly { itemId: string; count: number }[], itemId: string): { itemId: string; count: number }[] {
  const known = requeues.some((r) => r.itemId === itemId);
  return known ? requeues.map((r) => (r.itemId === itemId ? { ...r, count: r.count + 1 } : r)) : [...requeues, { itemId, count: 1 }];
}

/** This item's requeues so far in the Runde. */
export function requeueCount(requeues: readonly { itemId: string; count: number }[], itemId: string): number {
  return requeues.find((r) => r.itemId === itemId)?.count ?? 0;
}

/* ── RETRY placement ───────────────────────────────────────────────────────────────────── */

/**
 * Where a deep result's RETRY goes (K-U2): marked seen while a Runde of that study day is open →
 * `requeueGap` items after that Runde's current head („Nachfassen kommt gleich in dieser Runde“);
 * otherwise the first item of his next Runde that study day („… in deiner nächsten Runde“).
 * Never before the result was seen: the RETRY renders its parent result first.
 */
export function retryPlacement(x: { seen: boolean; rundeOpen: boolean; attemptCount: number }, p: ConceptPolicy["session"] = CONCEPT_POLICY.session):
  { where: "this_runde"; gap: number } | { where: "next_runde" } | { where: "not_yet" } {
  if (!x.seen) return { where: "not_yet" };
  return x.rundeOpen ? { where: "this_runde", gap: requeueGap(x.attemptCount, p) } : { where: "next_runde" };
}

/** A RETRY is served only on the study day its deep result was graded; it expires after it. */
export function retryLive(retryStudyDay: number, today: number): boolean {
  return retryStudyDay === today;
}

/** RETRY items waiting for his next Runde of `today` go first, in the order they were graded
 *  (expired ones are dropped by the caller with `retryLive`). */
export function withRetriesFirst(queue: readonly string[], retryIds: readonly string[]): string[] {
  const first = [...new Set(retryIds)];
  return [...first, ...queue.filter((id) => !first.includes(id))];
}

/* ── confident errors (D61, K-M1, K-M2) ────────────────────────────────────────────────── */

/** An attempt as the confident-error rule reads it. */
export interface ConfidentErrorInput {
  family: ItemFamily; outcome: "correct" | "partial" | "wrong" | "pass" | "fail" | null;
  /** The tapped level (three-level families only). */
  confidence: Confidence | null;
  guessFlag: boolean; gaveUp: boolean; answer: string; requeueIndex: number;
  /** The phase of the unit it scheduled (quick items), before this attempt. */
  unitPhase: MemoryPhase | null;
}

/**
 * An error of commission on a unit that had succeeded before (D61): a quick item answered
 * `wrong` (never partial) without „geraten“ and without „Weiß ich nicht“, with a non-empty answer,
 * on a unit past intake (phase review or relearn), at its first serve of the Runde
 * (`requeueIndex` 0); a deep, chain or integration answer that failed with „sicher“; a procedure
 * answer graded `wrong` (by the AI against the Musterlösung; never partial, never „Weiß ich nicht“) with „sicher“ —
 * the rating of a full item's submit, a stage the dial reaches only after a worked and a faded
 * success (P14). Response time is never an input (O21).
 */
export function isConfidentError(a: ConfidentErrorInput): boolean {
  if (a.family === "procedure") return a.outcome === "wrong" && a.confidence === "sure" && !a.gaveUp;
  if (THREE_LEVEL_FAMILIES.has(a.family)) return a.outcome === "fail" && a.confidence === "sure";
  return a.outcome === "wrong" && !a.guessFlag && !a.gaveUp && a.answer.trim().length > 0 && a.requeueIndex === 0 &&
    (a.unitPhase === "review" || a.unitPhase === "relearn");
}

/** What he committed to, as the confident-error rule reads „non-empty“ (`ConfidentErrorInput.answer`; moved here from
 *  `concept-attempt-grade.ts` along its size cap): his text or list lines, else the option he picked or the verdict he
 *  tapped (answers even without a written reason). */
export function answerGiven(a: { answerText: string; answerPayload: string }): string {
  if (a.answerText.trim()) return a.answerText;
  let p: { choice?: unknown; verdict?: unknown } = {};
  try { p = JSON.parse(a.answerPayload || "{}") ?? {}; } catch { /* unreadable: nothing committed beyond the text */ }
  return typeof p.choice === "string" && p.choice.trim() ? p.choice : typeof p.verdict === "boolean" ? (p.verdict ? "true" : "false") : "";
}

/** A fact behind a key as the hypercorrection gate reads it (ConceptFact.verifiedBy). */
export interface KeyFact { id: string; verifiedBy: string | null }

/** Fact checks that make a keyed confident error certain at once (K-M2). */
const TRUSTED_VERIFIERS: ReadonlySet<string> = new Set(["pro", "student"]);

/**
 * The hypercorrection gate's first state (K-M2): a keyed confident error whose every key fact is
 * `verifiedBy` "pro" or "student" is `confirmed` by code at once, and so is a procedure's
 * (`printed` [P14]: its keys are the Musterlösung's printed numbers, located there by code — no
 * fact to re-check, no audit); any other keyed one, and every deep one (audit rule d), is `checking`.
 */
export function confidentErrorGate(x: { keyed: boolean; keyFacts: readonly KeyFact[]; printed?: boolean }): "checking" | "confirmed" {
  if (x.printed) return "confirmed";
  if (!x.keyed || !x.keyFacts.length) return "checking";
  return x.keyFacts.every((f) => f.verifiedBy !== null && TRUSTED_VERIFIERS.has(f.verifiedBy)) ? "confirmed" : "checking";
}

/**
 * The key facts of a checking confident error that join the study day's ONE night batch
 * (`chk:key:<studyDay>` + `verify:recheck:<studyDay>`): each fact at most once a day
 * (`alreadyQueued`), and a fact a pro check or he himself verified never again.
 */
export function factsToRecheck(keyFacts: readonly KeyFact[], alreadyQueued: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const f of keyFacts) {
    if (f.verifiedBy !== null && TRUSTED_VERIFIERS.has(f.verifiedBy)) continue;
    if (alreadyQueued.has(f.id) || out.includes(f.id)) continue;
    out.push(f.id);
  }
  return out;
}

/**
 * The gate's end state from its checks (the night batch's item check and fact recheck, or the
 * deep audit): every check confirms → `confirmed` (next-day priority, `ConceptMemory.highConfError`);
 * any fails → `refuted` (attempt void, item suspended, „Diese Frage war fehlerhaft — zählt nicht“);
 * a check still out → `checking`.
 */
export function resolveConfidentError(checks: readonly (boolean | null)[]): "checking" | "confirmed" | "refuted" {
  if (checks.some((c) => c === false)) return "refuted";
  if (!checks.length || checks.some((c) => c === null)) return "checking";
  return "confirmed";
}

/* ── „Frage melden“ and „Folie sagt etwas anderes“ ─────────────────────────────────────── */

/** Report reasons that also put the facts behind the item to a pro recheck. */
const FACT_RECHECK_REASONS: ReadonlySet<ReportReason> = new Set<ReportReason>(["wrong_key", "not_in_lecture", "slide_differs"]);

/** What a report sets in motion; `concept-attempts.ts › reportItem` carries it out. */
export interface ReportPlan {
  /** The item is never served again; a replacement is authored on the unit's next need. */
  itemStatus: "reported";
  /** His attempts at the item in the open Runde become void (`reviseAttemptSignal`): „Danke — die
   *  Frage zählt nicht und wird geprüft.“ */
  voidRundeAttempts: true;
  /** The ConceptItemFlag row's kind. */
  flagKind: "report" | "slide_differs";
  /** Queue class of the item re-check (`item_check`): report re-verification. */
  itemRecheckClass: 2;
  /** Queue class of the pro `verifier` recheck of its facts, null for none: „Folie sagt etwas
   *  anderes“ on the upload's critical-path class, a wrong key or off-lecture material after it. */
  factRecheckClass: 1 | 2 | null;
  /** „Folie sagt etwas anderes“: the facts are `suspended` at once (none of their items served)
   *  until the recheck keeps them or a corrected revision (reason „fix“) replaces them. */
  suspendFacts: boolean;
}

/** The effects of a report by its reason (book §5.3.8; queue classes §4.3). */
export function reportPlan(reason: ReportReason): ReportPlan {
  const slide = reason === "slide_differs";
  return {
    itemStatus: "reported", voidRundeAttempts: true, flagKind: slide ? "slide_differs" : "report", itemRecheckClass: 2,
    factRecheckClass: slide ? 1 : FACT_RECHECK_REASONS.has(reason) ? 2 : null, suspendFacts: slide,
  };
}
