/**
 * Konzept-Lernen scheduling rules that are pure functions (docs/concepts.md §5). Two parts:
 * - upload time (step 1): the repeat (SAME_AS) mapping, the A cap per upload across topics,
 *   and the cap on concepts that start with two questions. The tracked A count per upload is
 *   the workload lever, so these caps are the owner's decision 1, never a model's judgement;
 * - the ladder (step 4): the binary outcome of a decided cycle, the next state, gap and cycle
 *   size, load levelling, B/C ride-along candidates, promotion and the SAME_AS shortening.
 * Dates are integer Berlin day numbers (`src/lib/concepts/concept-days.ts › berlinDayNumber`);
 * no Date object and no I/O here. The exam layer is `src/lib/concepts/concept-exam.ts`.
 */
import type { Stufe } from "@/lib/concepts/concept-card";

/** Owner decision 1: at most this many A concepts per upload by default … */
export const A_CAP_DEFAULT = 6;
/** … and never more than this, whatever the setting says. */
export const A_CAP_MAX = 10;
/** Concepts kept from one upload's inventory. */
export const MAX_CONCEPTS = 20;
/** A concepts per upload that may start with two questions (TRICKY). */
export const TWO_Q_CAP = 3;
/** With no A from the model at all, this many become A (one per topic first). */
const FALLBACK_A = 3;
/** A free A slot goes to a B concept only when at least this many A concepts depend on it. */
export const PREREQUISITE_MIN = 2;

export type Rank = "A" | "B" | "C";

export interface RankInput {
  /** Topic key (T1…); concepts arrive in the model's importance order. */
  topic: string;
  rank: Rank;
  tricky: boolean;
  /** Set when the concept repeats one the student already tracks (SAME_AS). */
  sameAs: string | null;
  /** Indices (into the same list) of the concepts this one builds on (DEPENDS_ON). */
  dependsOn?: readonly number[];
}

export interface RankResult {
  rank: Rank;
  /** The model's rank before SAME_AS mapping, when the mapping changed it. */
  rankBeforeSameAs: Rank | null;
  tracked: boolean;
  /** Questions in the first cycle: 2 for a kept TRICKY A concept, else 1. */
  cycleSize: 1 | 2;
}

/**
 * Applies SAME_AS, the A cap across topics and TWO_Q_CAP, in that order (design §3.5).
 * - A repeat of a tracked concept becomes B and is never a candidate for an A slot.
 * - Every topic first gets one A: its top concept, even if the model ranked it B, while
 *   slots remain. The remaining slots go round-robin across topics over the model's A
 *   concepts in importance order. Model A concepts beyond the cap become B.
 * - With no model A at all, the first min(3, n) non-repeats become A, one per topic first.
 * - A slot still free after that goes to the B concept that the most chosen A concepts list
 *   under DEPENDS_ON (at least PREREQUISITE_MIN of them): a prerequisite the model ranked B
 *   is exam-central when the tracked concepts build on it. C concepts are never filled in.
 * - TRICKY is honoured for at most TWO_Q_CAP of the final A concepts, in importance order.
 */
export function applyRankCap(concepts: readonly RankInput[], aCap: number = A_CAP_DEFAULT): RankResult[] {
  const cap = Math.max(1, Math.min(A_CAP_MAX, Math.floor(aCap)));
  const results: RankResult[] = concepts.map((c) =>
    c.sameAs ? { rank: "B", rankBeforeSameAs: c.rank === "B" ? null : c.rank, tracked: false, cycleSize: 1 } : { rank: c.rank, rankBeforeSameAs: null, tracked: false, cycleSize: 1 },
  );
  const eligible = concepts.map((c, i) => i).filter((i) => !concepts[i].sameAs);
  const topics = [...new Set(eligible.map((i) => concepts[i].topic))];
  const modelA = eligible.filter((i) => concepts[i].rank === "A");
  const chosen = new Set<number>();

  // 1. one per topic: the topic's first A, or else its first concept of any rank
  const firstOfTopic = (t: string) =>
    modelA.find((i) => concepts[i].topic === t) ?? eligible.find((i) => concepts[i].topic === t);
  const limit = modelA.length === 0 ? Math.min(FALLBACK_A, eligible.length, cap) : cap;
  for (const t of topics) {
    if (chosen.size >= limit) break;
    const i = firstOfTopic(t);
    if (i !== undefined) chosen.add(i);
  }
  // 2. round-robin across topics over the remaining candidates, importance order
  const pool = modelA.length === 0 ? eligible : modelA;
  const queues = topics.map((t) => pool.filter((i) => concepts[i].topic === t && !chosen.has(i)));
  while (chosen.size < limit && queues.some((q) => q.length)) {
    for (const q of queues) {
      if (chosen.size >= limit) break;
      const next = q.shift();
      if (next !== undefined) chosen.add(next);
    }
  }
  // 3. free slots: the B prerequisites most chosen A concepts depend on
  while (chosen.size < cap) {
    let best = -1;
    let bestCount = PREREQUISITE_MIN - 1;
    for (const i of eligible) {
      if (chosen.has(i) || concepts[i].rank !== "B") continue;
      const count = [...chosen].filter((a) => concepts[a].dependsOn?.includes(i)).length;
      if (count > bestCount) { best = i; bestCount = count; }
    }
    if (best < 0) break;
    chosen.add(best);
  }
  // 4. final ranks: chosen → A (tracked), model A that lost its slot → B
  for (const i of eligible) {
    if (chosen.has(i)) results[i] = { ...results[i], rank: "A", tracked: true };
    else if (concepts[i].rank === "A") results[i] = { ...results[i], rank: "B" };
  }
  // 5. two first questions for at most TWO_Q_CAP tricky A concepts
  let twoQ = 0;
  for (const i of eligible) {
    if (results[i].rank === "A" && concepts[i].tricky && twoQ < TWO_Q_CAP) {
      results[i] = { ...results[i], cycleSize: 2 };
      twoQ++;
    }
  }
  return results;
}

/* ── The ladder (step 4, design §3.2–3.4) ───────────────────────────────────────────────── */

/** Days before the first question at each Stufe ("gap into a Stufe"). */
export const GAP_INTO_LEVEL: Record<Stufe, number> = { 1: 1, 2: 3, 3: 7, 4: 21, 5: 60 };
/** Gaps after a pass at Stufe 5: the first maintenance lap, then every later one. */
export const MAINTENANCE_GAPS = [180, 365] as const;
/** Pass = cycle mean ≥ 80 % and no core gap (v1's grading, removed 2026-11-29, had the same floor). */
export const PASS_FRACTION = 0.8;
/** Skip 2 → 4 only when every question of the cycle reached 90 %. */
export const SKIP_FRACTION = 0.9;
/** From this many lifetime lapses a concept is a leech (derived, never stored). */
export const LEECH_LAPSES = 4;
/** Ride-along scores kept per B/C concept (the newest). */
export const RIDE_KEEP = 6;
/** B/C concepts ride-along scores may promote per upload (owner decision 1). */
export const AUTO_PROMOTIONS_PER_UPLOAD = 2;

const PASS_PERCENT = Math.round(PASS_FRACTION * 100);
const SKIP_PERCENT = Math.round(SKIP_FRACTION * 100);
/** Lapse gap bands: below the first (or a core gap) back in 1 day, below the second in 2, else 3. */
const LAPSE_BANDS = [50, 65] as const;
/** The leech's relearn gap is at least this many days. */
const LEECH_MIN_GAP = 2;
/** Promotion trigger: at least RIDE_WEAK_MIN of the last RIDE_WINDOW ride scores below RIDE_WEAK. */
const RIDE_WINDOW = 3;
const RIDE_WEAK_MIN = 2;
const RIDE_WEAK = 60;
/** The upload may hold at most A-cap + this many tracked concepts before promotions block. */
const PROMOTION_HEADROOM = 2;
/** Load levelling: gaps from BALANCE_MIN_GAP days move by ±round(gap × fraction), at most ±max. */
const BALANCE_MIN_GAP = 7;
const BALANCE_FRACTION = 0.1;
const BALANCE_MAX_SHIFT = 5;

export type ConceptPhase = "review" | "relearn";
export type LadderOutcome = "up" | "skip" | "maintain" | "relearned" | "lapse";
/** The kind of the next cycle's questions (the writer's `kind`; "first" is upload-only). */
export type NextKind = "normal" | "relearn" | "maintenance";

/** The scheduling state of a tracked concept, as decideOutcome reads and returns it. */
export interface LadderState {
  rank: Rank;
  level: Stufe;
  phase: ConceptPhase;
  /** Passes at Stufe 5 (0 → next gap 180 days, ≥ 1 → 365). */
  maintenance: number;
  /** Lifetime lapses; a leech from LEECH_LAPSES. */
  lapseCount: number;
  /** Consecutive lapses at the current Stufe; reset by up (and skip). */
  lapseStreak: number;
  lastOutcome: LadderOutcome | null;
}

/** One graded, non-void question of the decided cycle (void ones are left out by the caller). */
export interface CycleGrade {
  /** 0–100, the grader's MASTERY for the primary concept. */
  mastery: number;
  coreGap: boolean;
}

export interface OutcomeDecision {
  outcome: LadderOutcome;
  pass: boolean;
  /** Rounded mean of the cycle's masteries (stored as lastMastery; the pass test uses it). */
  mean: number;
  coreGap: boolean;
  next: LadderState;
  /** Ladder gap from the decision day, before load levelling (balanceDay). */
  gapDays: number;
  /** Questions of the next cycle (§3.3): 1, or 2 for the re-test of a weak A that is no leech. */
  nextCycleSize: 1 | 2;
  nextKind: NextKind;
}

/** A leech: chronically failed (decision 4). One question per cycle, relearn gap ≥ 2 days,
 *  a changed representation, the library flag and "Nicht mehr abfragen". */
export function isLeech(lapseCount: number): boolean {
  return lapseCount >= LEECH_LAPSES;
}

/** "Back in 1–3 days": a core gap or < 50 % → 1, < 65 % → 2, else 3; a leech waits ≥ 2. */
export function lapseGap(mean: number, coreGap: boolean, leech: boolean): number {
  const gap = coreGap || mean < LAPSE_BANDS[0] ? 1 : mean < LAPSE_BANDS[1] ? 2 : 3;
  return leech ? Math.max(LEECH_MIN_GAP, gap) : gap;
}

/** Days to the re-test after "relearned": a third of the gap into that Stufe (1, 1, 2, 7, 20). */
export function retestGap(level: Stufe): number {
  return Math.max(1, Math.round(GAP_INTO_LEVEL[level] / 3));
}

/**
 * The binary outcome of a decided cycle (design §3.2), for a concept whose every slot's latest
 * rev is graded. `cycle` holds the graded, non-void questions only; an empty cycle is a caller
 * bug and throws. pass = rounded mean ≥ 80 and no core gap.
 *
 * | phase           | result                                              | outcome   | gap                 |
 * | review, L < 5   | pass, L 2, all ≥ 90, streak 0, last ∉ lapse/relearned | skip → 4 | 21                  |
 * | review, L < 5   | pass                                                | up → L+1  | GAP_INTO_LEVEL[L+1] |
 * | review, L 5     | pass                                                | maintain  | 180, then 365       |
 * | review          | fail                                                | lapse     | lapseGap            |
 * | relearn         | pass                                                | relearned | retestGap(L)        |
 * | relearn         | fail                                                | lapse     | lapseGap            |
 *
 * Every lapse (also a failed relearn, which stays in relearn with a new angle) counts one
 * lifetime lapse and one streak step and resets maintenance, so lapseCount is exactly the
 * number of "lapse" outcomes and a concept failing its relearn questions becomes a leech too.
 * The leech test uses the count after this lapse. Only up and skip reset the streak.
 */
export function decideOutcome(state: LadderState, cycle: readonly CycleGrade[]): OutcomeDecision {
  if (cycle.length === 0) throw new Error("decideOutcome: a cycle needs at least one graded question");
  const mean = Math.round(cycle.reduce((s, q) => s + q.mastery, 0) / cycle.length);
  const coreGap = cycle.some((q) => q.coreGap);
  const pass = mean >= PASS_PERCENT && !coreGap;
  const base = { pass, mean, coreGap };
  const L = state.level;
  // the ladder fields only: callers pass whole concept rows and spread `next` into a write
  const plain: LadderState = {
    rank: state.rank, level: L, phase: state.phase, maintenance: state.maintenance,
    lapseCount: state.lapseCount, lapseStreak: state.lapseStreak, lastOutcome: state.lastOutcome,
  };

  if (!pass) {
    const lapseCount = state.lapseCount + 1;
    const leech = isLeech(lapseCount);
    const next: LadderState = { ...plain, phase: "relearn", lapseCount, lapseStreak: state.lapseStreak + 1, maintenance: 0, lastOutcome: "lapse" };
    return { ...base, outcome: "lapse", next, gapDays: lapseGap(mean, coreGap, leech), nextCycleSize: 1, nextKind: "relearn" };
  }
  if (state.phase === "relearn") {
    // Passing the easier relearn question never promotes: the re-test at the same Stufe must.
    const next: LadderState = { ...plain, phase: "review", lastOutcome: "relearned" };
    const twoAngles = state.rank === "A" && !isLeech(state.lapseCount);
    return { ...base, outcome: "relearned", next, gapDays: retestGap(L), nextCycleSize: twoAngles ? 2 : 1, nextKind: "normal" };
  }
  if (L === 5) {
    const gapDays = MAINTENANCE_GAPS[Math.min(state.maintenance, MAINTENANCE_GAPS.length - 1)];
    const next: LadderState = { ...plain, maintenance: state.maintenance + 1, lastOutcome: "maintain" };
    return { ...base, outcome: "maintain", next, gapDays, nextCycleSize: 1, nextKind: "maintenance" };
  }
  const skip =
    L === 2 &&
    cycle.every((q) => q.mastery >= SKIP_PERCENT) &&
    state.lapseStreak === 0 &&
    state.lastOutcome !== "lapse" &&
    state.lastOutcome !== "relearned";
  const level = (skip ? 4 : L + 1) as Stufe;
  const next: LadderState = { ...plain, level, lapseStreak: 0, lastOutcome: skip ? "skip" : "up" };
  return { ...base, outcome: skip ? "skip" : "up", next, gapDays: GAP_INTO_LEVEL[level], nextCycleSize: 1, nextKind: "normal" };
}

/**
 * Load levelling (design §3.6): a ladder date `gapDays` ≥ 7 days out lands on the least-loaded
 * day within ±min(5, round(gap × 0.1)) of `targetDay`; ties go to the day closest to the
 * target, then the earlier one. Shorter gaps return the target unchanged. `load(day)` is the
 * number of tracked concepts due that day (one groupBy). The chosen day IS the ladder plan.
 */
export function balanceDay(targetDay: number, gapDays: number, load: (day: number) => number): number {
  if (gapDays < BALANCE_MIN_GAP) return targetDay;
  const shift = Math.min(BALANCE_MAX_SHIFT, Math.round(gapDays * BALANCE_FRACTION));
  let best = targetDay;
  let bestLoad = load(targetDay);
  for (let off = 1; off <= shift; off++) {
    for (const day of [targetDay - off, targetDay + off]) {
      const l = load(day);
      if (l < bestLoad) { best = day; bestLoad = l; }
    }
  }
  return best;
}

/** One ride-along score of a B/C concept (the grader's ALSO line). `at` = Berlin day number. */
export interface RideScore {
  at: number;
  score: number;
  questionId: string;
}

/** A B/C concept of the primary's upload, as the ride-along rules read it. */
export interface RideConcept {
  id: string;
  rank: Rank;
  tracked: boolean;
  /** trackedReason "muted" ("Nicht mehr abfragen"): sticky, never a candidate or promoted. */
  muted: boolean;
  rideScores: readonly RideScore[];
}

/** The question's primary concept: its Stufe and kind gate ride-along, its card names partners. */
export interface RidePrimary {
  id: string;
  level: Stufe;
  kind: "first" | "normal" | "relearn" | "maintenance";
  /** Concept ids of its DEPENDS_ON and CONFUSED_WITH partners, in the card's order. */
  partnerIds: readonly string[];
}

/**
 * Up to `max` ride-along candidates for one question (design §3.4), from `pool` = the concepts
 * of the primary's upload. Only for questions at Stufe ≥ 2 that are not relearn (a relearn
 * question has one concept in play). Candidates are untracked, unmuted B/C concepts other than
 * the primary, ordered: the primary's DEPENDS_ON/CONFUSED_WITH partners (card order), then
 * never-scored ones, then the least recently ridden; B before C inside the last two groups,
 * then pool order. The writer uses 0–2 of them.
 */
export function rideCandidates<T extends RideConcept>(primary: RidePrimary, pool: readonly T[], max = 3): T[] {
  if (primary.level < 2 || primary.kind === "relearn" || max <= 0) return [];
  const eligible = pool
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.id !== primary.id && !c.tracked && !c.muted && c.rank !== "A");
  const lastRide = (c: RideConcept) => Math.max(...c.rideScores.map((r) => r.at));
  const key = (c: RideConcept): [number, number, number] => {
    const partner = primary.partnerIds.indexOf(c.id);
    if (partner >= 0) return [0, partner, 0];
    const rank = c.rank === "B" ? 0 : 1;
    return c.rideScores.length === 0 ? [1, rank, 0] : [2, lastRide(c), rank];
  };
  return eligible
    .map((e) => ({ ...e, k: key(e.c) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.i - b.i)
    .slice(0, max)
    .map((e) => e.c);
}

/** Appends a ride score and keeps the newest RIDE_KEEP. */
export function pushRideScore(scores: readonly RideScore[], entry: RideScore): RideScore[] {
  return [...scores, entry].slice(-RIDE_KEEP);
}

/** The promotion trigger: at least 2 of the last 3 ride scores are below 60. */
export function rideTriggered(scores: readonly RideScore[]): boolean {
  return scores.slice(-RIDE_WINDOW).filter((r) => r.score < RIDE_WEAK).length >= RIDE_WEAK_MIN;
}

/** Rounded mean of the last 3 ride scores (the trigger window), null without scores. */
export function rideMean(scores: readonly RideScore[]): number | null {
  const last = scores.slice(-RIDE_WINDOW);
  return last.length ? Math.round(last.reduce((s, r) => s + r.score, 0) / last.length) : null;
}

export interface PromotionInput {
  rideScores: readonly RideScore[];
  muted: boolean;
  /** Set for a SAME_AS repeat: it never promotes itself (see sameAsShortenDay). */
  sameAsId: string | null;
  /** Already tracked concepts are never promoted again. */
  tracked?: boolean;
  /** Auto-promotions the upload has had so far. */
  uploadAutoPromotions: number;
  /** Tracked concepts of the upload now. */
  uploadTrackedCount: number;
  /** AppConfig.conceptACap (default A_CAP_DEFAULT). */
  aCap: number;
}

/**
 * Promotion of an untracked B/C concept (design §3.4): "promote" when the ride trigger holds,
 * the concept is neither muted nor a SAME_AS repeat, the upload has had fewer than
 * AUTO_PROMOTIONS_PER_UPLOAD auto-promotions and has fewer than A-cap + 2 tracked concepts.
 * "blocked" when only those two caps stop it (the library shows "Kandidat" with a manual
 * "Einplanen"); otherwise "no". The caller clears rideScores on the tracking change.
 */
export function shouldPromote(input: PromotionInput): "promote" | "blocked" | "no" {
  if (input.tracked || input.muted || input.sameAsId || !rideTriggered(input.rideScores)) return "no";
  const capped =
    input.uploadAutoPromotions >= AUTO_PROMOTIONS_PER_UPLOAD || input.uploadTrackedCount >= input.aCap + PROMOTION_HEADROOM;
  return capped ? "blocked" : "promote";
}

/**
 * A SAME_AS repeat whose rides meet the trigger shortens its tracked target's ladder to
 * min(ladder, today + the lapse gap of the ride mean) (design §3.4); the caller rewrites both
 * dates by compare-and-set and clears the repeat's rideScores.
 */
export function sameAsShortenDay(ladderDay: number, today: number, rideMeanValue: number): number {
  return Math.min(ladderDay, today + lapseGap(rideMeanValue, false, false));
}
