/**
 * The Konzept-Lernen exam layer (docs/concepts.md §5 "Exam planner", design §3.7): bounded
 * exam pulls instead of v1's re-applied one-third cap (`src/lib/reviews/srs.ts ›
 * examAwareNextReview`), which made every module due daily before a Klausur.
 *
 * Per exam E (the module's next exam strictly after today) a tracked concept whose ladder date
 * is on or after E gets at most two pulls: one final refresh in [E − 7, E − 1] (extending back
 * to E − 14 when full) and at most one consolidation, only when its last review lies more than
 * 14 days before E. At most EXAM_PULLS_PER_DAY pulls per module and day; concepts without a
 * free day are reported, never crammed. The layer never changes the ladder day:
 * next = min(ladderDay, unconsumed planned days), so deleting the exam restores next = ladder.
 *
 * Pure: integer Berlin day numbers only (`src/lib/concepts/concept-days.ts` converts), no Date
 * object, no I/O. One planner (`placeExamPulls`) places every exam-driven date; the
 * single-concept path (`examDayFor`) is the same code over one concept.
 *
 * Field semantics (Concept.examKey / examConsolidateDay / examRefreshDay / examConsolidatedAt /
 * examRefreshedAt as day numbers): a pull is UNCONSUMED when its planned day is set and its
 * consumed stamp is null. Consumption only sets the stamp (the planned day stays as history).
 */
import type { Stufe } from "@/lib/concepts/concept-card";

/** Minimum days between a review and an exam pull, by Stufe (maintenance is Stufe 5). */
export const EXAM_FLOOR_DAYS: Record<Stufe, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };
/** The final refresh goes into [E − 7, E − 1]. */
export const FINAL_WINDOW = 7;
/** Planned exam pulls (both kinds) per module per day: a hard cap. */
export const EXAM_PULLS_PER_DAY = 12;
/** An exam date corrected by at most this many days keeps what was already consumed. */
export const EXAM_MOVE_TOLERANCE = 3;
/** A consolidation only for a concept last reviewed more than this many days before E
 *  (2 × FINAL_WINDOW). */
export const CONSOLIDATE_BEFORE = 14;
/** A full final window extends back to E − 14 (never before tomorrow). */
const REFRESH_EXTEND = 14;
/** A consolidation takes the nearest free day within ±3 of its target. */
const CONSOLIDATE_SEARCH = 3;

/** The module's next exam: its Berlin day number and examKeyFor(…). */
export interface ExamRef {
  day: number;
  key: string;
}

/** The exam fields of a concept, all in Berlin day numbers. */
export interface ExamFields {
  /** "<semester>|<subjectMain>@<yyyy-mm-dd>": the exam the four day fields belong to. */
  examKey: string | null;
  consolidateDay: number | null;
  refreshDay: number | null;
  /** Day the consolidation / final refresh was consumed (the concept was decided). */
  consolidatedDay: number | null;
  refreshedDay: number | null;
}

/** One tracked concept of the module, as the planner reads it. */
export interface ExamConcept extends ExamFields {
  id: string;
  level: number;
  maintenance: number;
  /** The pristine ladder plan (ladderDueDate); never changed here. */
  ladderDay: number;
  lastReviewDay: number | null;
  /** Weakest first: null (never graded) counts as the weakest. */
  lastMastery: number | null;
}

/** The planner's answer for one concept: the fields to write and the derived next day. */
export interface ExamPlacement extends ExamFields {
  id: string;
  /** nextReviewDate as a day number: min(ladderDay, unconsumed planned days). */
  nextDay: number;
  /** The next day is an exam pull, earlier than the ladder. */
  examPulled: boolean;
  /** A final refresh was due but every allowed day was at the day cap (listed on the desk). */
  unplaced: boolean;
}

export interface ExamPlan {
  /** One per input concept, in input order. */
  placements: ExamPlacement[];
  /** Ids of the concepts without a final refresh because the day cap was full. */
  unplaced: string[];
}

const CLEARED: ExamFields = { examKey: null, consolidateDay: null, refreshDay: null, consolidatedDay: null, refreshedDay: null };

/* ── Keys and calendar days ──────────────────────────────────────────────────────────────── */

/** The exam key of a module's exam date; it has no exam id, so delete + re-add keeps it. */
export function examKeyFor(semester: number, subjectMain: string, examYyyyMmDd: string): string {
  return `${semester}|${subjectMain}@${examYyyyMmDd}`;
}

/** Proleptic Gregorian day number (days since 1970-01-01) of y-m-d, integer arithmetic only. */
function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

/** "yyyy-mm-dd" of a Berlin day number (the calendar date the number stands for). */
export function isoOfDay(day: number): string {
  const z = day + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The day number of "yyyy-mm-dd", or null for anything else. */
export function dayOfIso(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? daysFromCivil(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** The ExamRef of a module's exam on Berlin day `day`. */
export function examRefFor(semester: number, subjectMain: string, day: number): ExamRef {
  return { day, key: examKeyFor(semester, subjectMain, isoOfDay(day)) };
}

/** The module part and the exam day of a key, or null for a malformed key. */
function splitKey(key: string): { module: string; day: number } | null {
  const at = key.lastIndexOf("@");
  const day = at > 0 ? dayOfIso(key.slice(at + 1)) : null;
  return day === null ? null : { module: key.slice(0, at), day };
}

/* ── Key check ───────────────────────────────────────────────────────────────────────────── */

/**
 * Brings a concept's stored fields to `exam` (design §3.7 step 2), before anything is planned:
 * - same key → unchanged;
 * - a correction (same module, the stored exam still in the future, moved by ≤ 3 days) → the
 *   consumed stamps that still lie before the new E and the planned days are kept (the planner
 *   then keeps arrived pulls and re-plans the rest);
 * - anything else (a larger move, the next exam after a passed one) → everything reset;
 * - no future exam → the planned pulls are released (next = ladder). Consumed stamps of a
 *   stored exam date that is still in the future are kept with its key, so deleting the exam
 *   and re-adding the same date (a correction by 0 days) keeps consumed refreshes.
 */
function alignToExam(fields: ExamFields, exam: ExamRef | null, today: number): ExamFields {
  // copy the five fields only: callers pass whole concept rows
  const f: ExamFields = {
    examKey: fields.examKey,
    consolidateDay: fields.consolidateDay,
    refreshDay: fields.refreshDay,
    consolidatedDay: fields.consolidatedDay,
    refreshedDay: fields.refreshedDay,
  };
  const stored = f.examKey ? splitKey(f.examKey) : null;
  const storedFuture = stored !== null && stored.day > today;
  if (!exam) {
    const keep = storedFuture && (f.consolidatedDay !== null || f.refreshedDay !== null);
    return keep ? { ...CLEARED, examKey: f.examKey, consolidatedDay: f.consolidatedDay, refreshedDay: f.refreshedDay } : { ...CLEARED };
  }
  if (f.examKey === exam.key) return f;
  const next = splitKey(exam.key);
  const correction =
    stored !== null && next !== null && storedFuture && stored.module === next.module && Math.abs(stored.day - exam.day) <= EXAM_MOVE_TOLERANCE;
  if (!correction) return { ...CLEARED, examKey: exam.key };
  const before = (d: number | null) => (d !== null && d < exam.day ? d : null);
  return { ...f, examKey: exam.key, consolidatedDay: before(f.consolidatedDay), refreshedDay: before(f.refreshedDay) };
}

/**
 * True when the key check would change a concept's stored fields for `exam` on `today`: its
 * exam passed, a new one became the module's next, or one appeared or went away. False after
 * any re-plan against the same exam, so the deck's heal step (`src/lib/concepts/
 * concept-schedule.ts › realignPassedExams`) re-plans a module once per exam transition.
 */
export function examFieldsStale(fields: ExamFields, exam: ExamRef | null, today: number): boolean {
  const a = alignToExam(fields, exam, today);
  return a.examKey !== fields.examKey || a.consolidateDay !== fields.consolidateDay || a.refreshDay !== fields.refreshDay ||
    a.consolidatedDay !== fields.consolidatedDay || a.refreshedDay !== fields.refreshedDay;
}

/* ── The planner ─────────────────────────────────────────────────────────────────────────── */

const floorFor = (c: ExamConcept): number =>
  EXAM_FLOOR_DAYS[(c.maintenance > 0 ? 5 : Math.min(5, Math.max(1, Math.round(c.level)))) as Stufe];

/** Unconsumed planned days of a field set (arrived or future). */
function unconsumedDays(f: ExamFields): number[] {
  const out: number[] = [];
  if (f.consolidateDay !== null && f.consolidatedDay === null) out.push(f.consolidateDay);
  if (f.refreshDay !== null && f.refreshedDay === null) out.push(f.refreshDay);
  return out;
}

/**
 * The one exam planner (design §3.7): places every exam-driven date of `concepts` (tracked
 * concepts of ONE module) for `exam` (its next exam strictly after `today`, or null).
 *
 * `load(day)` = the module's planned, unconsumed pulls on that day as stored now (both kinds,
 * tracked concepts, any key: two groupBys where the consumed stamp is null). The input
 * concepts' own unconsumed days are subtracted first ("released"), so the module-wide path
 * and the single-concept path read the same numbers.
 *
 * Per concept: a pull whose day has arrived (≤ today) stays and is due; future unconsumed pulls
 * are re-planned. A concept whose ladder day lies before E, or whose refresh is consumed, gets
 * no new pull (after a consumed refresh only the plain ladder applies). Refreshes of every
 * concept are placed first, weakest (lowest lastMastery, null first) and lowest Stufe first,
 * on the earliest day with load < 12 in [max(E − 7, today + 1, consolidation + floor), E − 1],
 * then back to E − 14; consolidations afterwards in the same order, at the nearest free day
 * within ±3 of the midpoint of (last review, E − 7), clamped to
 * [today + floor, (refresh or E) − floor], skipped without a slot. The cap is never exceeded.
 */
export function placeExamPulls(concepts: readonly ExamConcept[], exam: ExamRef | null, today: number, load: (day: number) => number): ExamPlan {
  const own = new Map<number, number>();
  for (const c of concepts) for (const d of unconsumedDays(c)) own.set(d, (own.get(d) ?? 0) + 1);
  const placed = new Map<number, number>();
  const loadAt = (d: number) => Math.max(0, load(d) - (own.get(d) ?? 0)) + (placed.get(d) ?? 0);
  const take = (d: number) => placed.set(d, (placed.get(d) ?? 0) + 1);
  const free = (d: number) => loadAt(d) < EXAM_PULLS_PER_DAY;

  const work = concepts.map((c) => {
    const f = alignToExam(c, exam, today);
    if (!exam) return { c, f, unplaced: false, open: false };
    // arrived unconsumed pulls stay (never moved later); future unconsumed ones are released
    const arrived = (d: number | null, stamp: number | null) => (stamp !== null ? d : d !== null && d <= today ? d : null);
    f.consolidateDay = arrived(f.consolidateDay, f.consolidatedDay);
    f.refreshDay = arrived(f.refreshDay, f.refreshedDay);
    for (const d of unconsumedDays(f)) take(d);
    const open = c.ladderDay >= exam.day && f.refreshedDay === null;
    return { c, f, unplaced: false, open };
  });

  if (exam) {
    const E = exam.day;
    const order = work
      .map((w, i) => ({ w, i }))
      .filter(({ w }) => w.open)
      .sort((a, b) => (a.w.c.lastMastery ?? -1) - (b.w.c.lastMastery ?? -1) || a.w.c.level - b.w.c.level || a.i - b.i)
      .map(({ w }) => w);

    // 1. final refreshes, every concept of the run before any consolidation
    for (const w of order) {
      if (w.f.refreshDay !== null) continue; // an arrived refresh is already due
      const floor = floorFor(w.c);
      const anchor = w.f.consolidatedDay ?? w.f.consolidateDay;
      const lo = Math.max(today + 1, anchor !== null ? anchor + floor : today + 1);
      const first = (from: number, to: number): number | null => {
        for (let d = from; d <= to; d++) if (free(d)) return d;
        return null;
      };
      const day = first(Math.max(E - FINAL_WINDOW, lo), E - 1) ?? first(Math.max(E - REFRESH_EXTEND, lo), E - 1);
      if (day !== null) { w.f.refreshDay = day; take(day); }
      else if (Math.max(E - REFRESH_EXTEND, lo) <= E - 1) w.unplaced = true; // days existed, all full
    }

    // 2. consolidations, only after every refresh of the run is placed
    for (const w of order) {
      const last = w.c.lastReviewDay;
      if (w.f.consolidateDay !== null || w.f.consolidatedDay !== null || last === null || last >= E - CONSOLIDATE_BEFORE) continue;
      const floor = floorFor(w.c);
      const lower = today + floor;
      const upper = (w.f.refreshDay ?? E) - floor;
      if (lower > upper) continue;
      const target = Math.min(upper, Math.max(lower, Math.round((last + E - FINAL_WINDOW) / 2)));
      let day: number | null = null;
      for (let off = 0; off <= CONSOLIDATE_SEARCH && day === null; off++) {
        for (const d of off === 0 ? [target] : [target - off, target + off]) {
          if (day === null && d >= lower && d <= upper && free(d)) day = d;
        }
      }
      if (day !== null) { w.f.consolidateDay = day; take(day); }
    }
  }

  const placements = work.map(({ c, f, unplaced }): ExamPlacement => {
    const nextDay = Math.min(c.ladderDay, ...unconsumedDays(f));
    return { id: c.id, ...f, nextDay, examPulled: nextDay < c.ladderDay, unplaced };
  });
  return { placements, unplaced: placements.filter((p) => p.unplaced).map((p) => p.id) };
}

/**
 * The single-concept path (upload, commit A, promotion, track): the same planner over one
 * concept, with its own unconsumed pulls released first. `load` as for placeExamPulls.
 */
export function examDayFor(concept: ExamConcept, exam: ExamRef | null, today: number, load: (day: number) => number): ExamPlacement {
  return placeExamPulls([concept], exam, today, load).placements[0];
}

/**
 * Consumption at commit A for a concept decided on Berlin day `decidedDay` (design §3.7):
 * the consolidation is consumed when its planned day ≤ g; the refresh when its planned day
 * ≤ g, or, with no refresh planned, when g ∈ [E − 7, E) (a ladder review inside the window is
 * the refresh). Returns the fields aligned to `exam` with the stamps set; re-plan the concept
 * from its new state with examDayFor afterwards.
 */
export function consumeExamPulls(concept: ExamFields, decidedDay: number, exam: ExamRef | null): ExamFields {
  const f = alignToExam(concept, exam, decidedDay);
  if (!exam) return f;
  const g = decidedDay;
  if (f.consolidateDay !== null && f.consolidatedDay === null && f.consolidateDay <= g) f.consolidatedDay = g;
  if (f.refreshedDay === null) {
    const planned = f.refreshDay;
    if (planned !== null ? planned <= g : g >= exam.day - FINAL_WINDOW && g < exam.day) f.refreshedDay = g;
  }
  return f;
}

/** Due today because of an unconsumed exam pull while the ladder day is still ahead (the
 *  deck's `examPulled` flag and planDay's exam-pull priority). */
export function dueByExamPull(concept: ExamFields & { ladderDay: number }, today: number): boolean {
  return concept.ladderDay > today && unconsumedDays(concept).some((d) => d <= today);
}
