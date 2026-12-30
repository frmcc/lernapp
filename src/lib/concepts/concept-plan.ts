/**
 * The Konzept-Lernen daily plan (docs/concepts.md §5 "Daily plan", design §3.6): which due
 * cycles today's desk shows under the daily cap, and how they fall into sittings ("Runden").
 *
 * Deferral is view-only: nothing here writes a date, so a deferred cycle stays due and rises
 * tomorrow through "more overdue". Cycles are atomic: the open questions of one concept's
 * cycle are planned or deferred together, and they land in the same round.
 *
 * Pure: plain objects, integer day counts, no Date object, no I/O. The deck route builds the
 * cycles (dueness, exam pulls via `src/lib/concepts/concept-exam.ts › dueByExamPull`) and maps
 * the rounds to `src/lib/concepts/concept-contract.ts › ConceptRound`.
 */
import type { Stufe } from "@/lib/concepts/concept-card";
import { CONCEPT_MINUTES, RELEARN_MINUTES, type ConceptQuestionKind } from "@/lib/concepts/concept-contract";
import { EXAM_PULLS_PER_DAY } from "@/lib/concepts/concept-exam";
import type { Rank } from "@/lib/concepts/concept-ladder";

/** Exam pulls of a module whose exam is at most this many days away are never deferred. */
export const EXAM_NEAR_DAYS = 3;
/** Questions per sitting ("Runde"), about. */
export const SITTING_SIZE = 10;

/** One due cycle of a tracked concept. `Q` is the caller's question object (the deck's
 *  ConceptDeckQuestion); the planner only moves it around. */
export interface PlanCycle<Q> {
  conceptId: string;
  lectureId: string;
  subjectMain: string;
  semester: number;
  /** Older lecture first: any number that grows with the lecture's creation (ms or day). */
  lectureOrder: number;
  rank: Rank;
  /** rank | promoted | user (muted concepts are never due). */
  trackedReason: string | null;
  level: Stufe;
  phase: "review" | "relearn";
  /** A sibling slot of this cycle is already graded: the concept waits for the rest. */
  halfDecided: boolean;
  /** Due because of an unconsumed exam pull (not because of its ladder day). */
  examPull: boolean;
  /** Days from today to the module's next exam, null without one. */
  examInDays: number | null;
  /** today − the concept's next day (0 = due today). */
  overdueDays: number;
  /** The cycle's open due questions in slot order (a half-decided cycle: the unanswered ones). */
  questions: readonly Q[];
}

export interface DayPlan<Q> {
  /** Planned cycles, best priority first. */
  planned: PlanCycle<Q>[];
  /** Cycles left out by the cap (view-only), best priority first. */
  deferred: PlanCycle<Q>[];
  /** max(0, cap − gradedToday). */
  budget: number;
  plannedQuestions: number;
  deferredQuestions: number;
}

/** One sitting: about SITTING_SIZE questions of one module, lectures interleaved. */
export interface SittingRound<Q> {
  /** "<semester>|<subjectMain>#<n>", n = 1 for the module's first round. */
  key: string;
  subjectMain: string;
  semester: number;
  questions: Q[];
}

/** Estimated minutes of one question (the deck's `minutes`). */
export function conceptMinutes(level: Stufe, kind: ConceptQuestionKind): number {
  return kind === "relearn" ? RELEARN_MINUTES : CONCEPT_MINUTES[level];
}

const moduleKey = (c: { semester: number; subjectMain: string }) => `${c.semester}|${c.subjectMain}`;
const examNear = (c: PlanCycle<unknown>) => c.examPull && c.examInDays !== null && c.examInDays <= EXAM_NEAR_DAYS;

/** The priority key (smaller first): 1 half-decided and relearn → 2 exam pulls near the exam →
 *  3 rank A, then promoted, then user-tracked → 4 lower Stufe → 5 more overdue → 6 older lecture. */
function priorityKey(c: PlanCycle<unknown>): number[] {
  const tier = c.halfDecided || c.phase === "relearn" ? 0 : examNear(c) ? 1 : 2;
  const group = c.rank === "A" ? 0 : c.trackedReason === "promoted" ? 1 : 2;
  return [tier, group, c.level, -c.overdueDays, c.lectureOrder];
}

function byPriority<Q>(cycles: readonly PlanCycle<Q>[]): PlanCycle<Q>[] {
  const keyed = cycles.map((c, i) => ({ c, k: [...priorityKey(c), i] }));
  keyed.sort((a, b) => {
    for (let j = 0; j < a.k.length; j++) if (a.k[j] !== b.k[j]) return a.k[j] - b.k[j];
    return 0;
  });
  return keyed.map((x) => x.c);
}

/**
 * Today's plan (design §3.6). Budget = max(0, cap − gradedToday) questions. Cycles go in
 * priority order; a cycle is planned when it fits the remaining budget, else deferred whole
 * (a later, smaller cycle may still take the last slot). Exam pulls of a module whose exam is
 * at most EXAM_NEAR_DAYS away are never deferred, even past the cap, up to EXAM_PULLS_PER_DAY
 * cycles per module (the planner's own day cap); they still count against the budget.
 * Cycles without an open question are ignored.
 */
export function planDay<Q>(cycles: readonly PlanCycle<Q>[], opts: { cap: number; gradedToday: number }): DayPlan<Q> {
  const budget = Math.max(0, opts.cap - opts.gradedToday);
  const planned: PlanCycle<Q>[] = [];
  const deferred: PlanCycle<Q>[] = [];
  const forced = new Map<string, number>();
  let used = 0;
  for (const c of byPriority(cycles.filter((x) => x.questions.length > 0))) {
    const size = c.questions.length;
    const m = moduleKey(c);
    if (examNear(c) && (forced.get(m) ?? 0) < EXAM_PULLS_PER_DAY) {
      forced.set(m, (forced.get(m) ?? 0) + 1);
      planned.push(c);
      used += size;
    } else if (used + size <= budget) {
      planned.push(c);
      used += size;
    } else {
      deferred.push(c);
    }
  }
  const count = (list: PlanCycle<Q>[]) => list.reduce((s, c) => s + c.questions.length, 0);
  return { planned, deferred, budget, plannedQuestions: count(planned), deferredQuestions: count(deferred) };
}

export interface Slot<Q> {
  q: Q;
  concept: string;
  lecture: string;
}

/** Can `rest` be ordered with no two questions of one concept adjacent, starting with a
 *  concept other than `last`? (max count ≤ ⌈n/2⌉, and with n odd the concept holding
 *  ⌈n/2⌉ must open the sequence, so it must not be `last`.) */
function arrangeable(rest: readonly Slot<unknown>[], last: string | null): boolean {
  const n = rest.length;
  if (n === 0) return true;
  const counts = new Map<string, number>();
  for (const s of rest) counts.set(s.concept, (counts.get(s.concept) ?? 0) + 1);
  const half = Math.ceil(n / 2);
  for (const [concept, k] of counts) {
    if (k > half) return false;
    if (n % 2 === 1 && k === half && concept === last) return false;
  }
  return true;
}

/** Orders one round: the best-priority question that keeps the rest arrangeable, preferring a
 *  different lecture than the previous question (interleaving), never the previous concept. */
export function orderRound<Q>(slots: Slot<Q>[]): Q[] {
  const rest = [...slots];
  const out: Q[] = [];
  let lastConcept: string | null = null;
  let lastLecture: string | null = null;
  while (rest.length) {
    const ok = (i: number) => {
      const s = rest[i];
      if (s.concept === lastConcept) return false;
      return arrangeable(rest.filter((_, j) => j !== i), s.concept);
    };
    const idx = rest.map((_, i) => i);
    const pick =
      idx.find((i) => ok(i) && rest[i].lecture !== lastLecture) ??
      idx.find((i) => ok(i)) ??
      idx.find((i) => rest[i].concept !== lastConcept) ??
      0;
    const [s] = rest.splice(pick, 1);
    out.push(s.q);
    lastConcept = s.concept;
    lastLecture = s.lecture;
  }
  return out;
}

/**
 * Sittings (design §3.6) from planDay's `planned` (priority order). Per module:
 * max(1, round(n / size)) rounds of about equal size; relearn cycles all go into the module's
 * first round, then the others in priority order, a cycle never split across rounds (a round
 * may exceed its share by one question). Inside a round lectures are interleaved and the two
 * questions of one concept are never adjacent (unless the round holds nothing else). Rounds of
 * all modules are ordered by their best priority. Returns the caller's question objects.
 */
export function groupIntoSittings<Q>(planned: readonly PlanCycle<Q>[], size: number = SITTING_SIZE): SittingRound<Q>[] {
  const modules = new Map<string, { cycle: PlanCycle<Q>; prio: number }[]>();
  planned.forEach((cycle, prio) => {
    if (!cycle.questions.length) return;
    const m = moduleKey(cycle);
    if (!modules.has(m)) modules.set(m, []);
    modules.get(m)?.push({ cycle, prio });
  });
  const rounds: { round: SittingRound<Q>; best: number }[] = [];
  for (const [m, list] of modules) {
    const total = list.reduce((s, x) => s + x.cycle.questions.length, 0);
    const n = Math.max(1, Math.round(total / Math.max(1, size)));
    const share = (r: number) => Math.floor(total / n) + (r < total % n ? 1 : 0);
    const ordered = [...list.filter((x) => x.cycle.phase === "relearn"), ...list.filter((x) => x.cycle.phase !== "relearn")];
    const buckets: (typeof list)[] = [[]];
    let filled = 0;
    for (const x of ordered) {
      const r = buckets.length - 1;
      const relearnFirst = x.cycle.phase === "relearn" && r === 0;
      if (!relearnFirst && r < n - 1 && filled >= share(r)) { buckets.push([]); filled = 0; }
      buckets[buckets.length - 1].push(x);
      filled += x.cycle.questions.length;
    }
    const { semester, subjectMain } = list[0].cycle;
    buckets.filter((b) => b.length).forEach((bucket, r) => {
      const slots = [...bucket]
        .sort((a, b) => a.prio - b.prio)
        .flatMap(({ cycle }) => cycle.questions.map((q) => ({ q, concept: cycle.conceptId, lecture: cycle.lectureId })));
      rounds.push({
        round: { key: `${m}#${r + 1}`, subjectMain, semester, questions: orderRound(slots) },
        best: Math.min(...bucket.map((x) => x.prio)),
      });
    });
  }
  return rounds.sort((a, b) => a.best - b.best).map((x) => x.round);
}
