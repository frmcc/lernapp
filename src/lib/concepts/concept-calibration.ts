/**
 * His calibration in the Konzept-Lernen team engine (docs/concepts-items.md, book §5.3.8, K-M3):
 * how often he was right at each confidence he gave, per module over the last 7 and 28 study
 * days, plus the median minutes per item form the planner measures.
 *
 * Counted: graded practice attempts with `climbContext` "spaced" (a requeue, a RETRY, an
 * override, a window refresh or a mock answer never counts; void, ungraded and pending never).
 * Deep, chain, integration and full-procedure answers are tallied by the level he tapped (sicher /
 * unsicher / geraten; no tap = unsicher) and right = a pass; quick items by the „geraten“ flag —
 * „geraten“ vs „nicht als geraten markiert“, never labelled „sicher“ (K-M3) — and right = a correct
 * verdict (partial is not right). „Weiß ich nicht“ states no confidence and is left out. The bars
 * and the verdict show from `CALIBRATION_MIN_N` answers, the rail's mini card from
 * `CALIBRATION_MINI_MIN_N`. Response time never sets a confidence (O21): `answerMs` feeds the
 * form medians only.
 *
 * Pure: day numbers in, the view shapes of `library-views.ts › CalibrationView` out (the store
 * adds module names and forecasts).
 */
import type { AttemptStatus, ClimbContext, Confidence } from "@/lib/concepts/concept-item-contract";
import { isoOfDay, weekdayOf } from "@/lib/concepts/concept-calendar";
import type { MeasuredMinutes } from "@/lib/concepts/concept-minutes";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

/** Answers a module needs before its bars and verdict show („Noch zu wenige Antworten“ below). */
export const CALIBRATION_MIN_N = 20;
/** Answers the rail's mini card („Bei „sicher“ {p} % richtig · 7 Tage“) needs. */
export const CALIBRATION_MINI_MIN_N = 10;
/** The share right each tapped level promises (the bars' ideal markers). */
export const CALIBRATION_IDEAL: Readonly<Record<Confidence, number>> = { sure: 0.9, unsure: 0.6, guess: 0.3 };
/** |mean promised − share right| beyond this reads „Etwas zu sicher“ / „Unterschätzt dich“. */
export const CALIBRATION_MARGIN = 0.1;
/** Weeks of the „sicher“ sparkline. */
export const CALIBRATION_TREND_WEEKS = 4;
/** The level order of every view. */
export const CONFIDENCE_LEVELS: readonly Confidence[] = ["sure", "unsure", "guess"];

/** One attempt as the calibration reads it. */
export interface CalibrationAttempt {
  moduleCode: string; studyDay: number; mode: "practice" | "mock"; status: AttemptStatus; climbContext: ClimbContext;
  /** How the item asked for confidence (`RundeItemView.confidenceMode`): the three-level submit,
   *  the quick items' „geraten“ flag, or not at all (a worked or faded procedure stage). */
  asked: "three" | "guess_flag" | "none";
  confidence: Confidence | null; guessFlag: boolean; gaveUp: boolean;
  /** A pass (three levels) or a correct verdict (quick). */
  right: boolean;
}
export interface Tally { n: number; right: number }
export interface LevelTally extends Tally { confidence: Confidence }
/** One module's buckets: `CalibrationView.modules[i]` without the module name. */
export interface ModuleCalibrationBuckets {
  moduleCode: string; levels: LevelTally[]; guessedQuick: Tally; unflaggedQuick: Tally;
  /** „Sicher und falsch diese Woche“: „sicher“ answers that failed since Monday. */
  sureWrongThisWeek: number;
  /** The „sicher“ share right per Monday week, oldest first; null for a week without one. */
  trend: { weekStart: string; sureRate: number | null }[];
}
export type CalibrationVerdict = "good" | "over" | "under" | "too_few";

/** Counted at all: a graded practice attempt with a spaced context that states a confidence. */
function counts(a: CalibrationAttempt): boolean {
  return a.mode === "practice" && a.status === "graded" && a.climbContext === "spaced" && !a.gaveUp && a.asked !== "none";
}

/** The level a three-level answer counts at: his tap, no tap = unsure. Never capped by RECALL
 *  (the dial's effective confidence is not what he said). */
const levelOf = (a: CalibrationAttempt): Confidence => a.confidence ?? "unsure";

const add = (t: Tally, right: boolean) => { t.n++; if (right) t.right++; };

/**
 * The first day of a window of `studyDays` study days ending today (today counted when it is
 * one); `isStudy` defaults to every day (calendar days). Looks back at most 400 days.
 */
export function calibrationWindowStart(today: number, studyDays: number, isStudy: (day: number) => boolean = () => true): number {
  let left = Math.max(1, Math.floor(studyDays));
  let day = today;
  for (let back = 0; back < 400; back++, day--) {
    if (isStudy(day) && --left === 0) return day;
  }
  return day;
}

/** The Monday of the week holding `day`. */
export function weekStartOf(day: number): number {
  return day - weekdayOf(day);
}

/**
 * The buckets per module (module-code order) over [from, today]: levels in the order sure,
 * unsure, guess (n 0 kept), the quick tallies, the week's „sicher“ failures and the 4-week trend
 * (both from the attempts given, whatever the window — pass at least 4 weeks of them).
 */
export function calibrationBuckets(attempts: readonly CalibrationAttempt[], window: { from: number; today: number }): ModuleCalibrationBuckets[] {
  const monday = weekStartOf(window.today);
  const weeks = Array.from({ length: CALIBRATION_TREND_WEEKS }, (_, i) => monday - 7 * (CALIBRATION_TREND_WEEKS - 1 - i));
  const byModule = new Map<string, { levels: Record<Confidence, Tally>; guessed: Tally; unflagged: Tally; sureWrong: number; trend: Tally[] }>();
  const bucket = (code: string) => {
    let b = byModule.get(code);
    if (!b) {
      b = { levels: { sure: { n: 0, right: 0 }, unsure: { n: 0, right: 0 }, guess: { n: 0, right: 0 } }, guessed: { n: 0, right: 0 },
        unflagged: { n: 0, right: 0 }, sureWrong: 0, trend: weeks.map(() => ({ n: 0, right: 0 })) };
      byModule.set(code, b);
    }
    return b;
  };
  for (const a of attempts) {
    if (!counts(a) || a.studyDay > window.today) continue;
    const inWindow = a.studyDay >= window.from;
    const sure = a.asked === "three" && levelOf(a) === "sure";
    const week = sure ? weeks.indexOf(weekStartOf(a.studyDay)) : -1;
    if (!inWindow && week < 0) continue;
    const b = bucket(a.moduleCode);
    if (week >= 0) {
      add(b.trend[week], a.right);
      if (week === weeks.length - 1 && !a.right) b.sureWrong++;
    }
    if (!inWindow) continue;
    if (a.asked === "three") add(b.levels[levelOf(a)], a.right);
    else add(a.guessFlag ? b.guessed : b.unflagged, a.right);
  }
  return [...byModule.keys()].sort().map((moduleCode) => {
    const b = byModule.get(moduleCode) as NonNullable<ReturnType<typeof byModule.get>>;
    return {
      moduleCode,
      levels: CONFIDENCE_LEVELS.map((confidence) => ({ confidence, ...b.levels[confidence] })),
      guessedQuick: b.guessed, unflaggedQuick: b.unflagged, sureWrongThisWeek: b.sureWrong,
      trend: weeks.map((w, i) => ({ weekStart: isoOfDay(w), sureRate: b.trend[i].n ? b.trend[i].right / b.trend[i].n : null })),
    };
  });
}

/**
 * The verdict on his three-level answers (quick items never enter it): fewer than `minN` →
 * "too_few"; else the mean promise of his taps (`CALIBRATION_IDEAL`) minus the share right —
 * above `CALIBRATION_MARGIN` "over" („Etwas zu sicher“), below −margin "under" („Unterschätzt
 * dich“), else "good" („Gut kalibriert“).
 */
export function calibrationVerdict(levels: readonly LevelTally[], minN = CALIBRATION_MIN_N): CalibrationVerdict {
  const n = levels.reduce((s, l) => s + l.n, 0);
  if (n < minN || n === 0) return "too_few";
  const promised = levels.reduce((s, l) => s + l.n * CALIBRATION_IDEAL[l.confidence], 0) / n;
  const right = levels.reduce((s, l) => s + l.right, 0) / n;
  const bias = promised - right;
  if (bias > CALIBRATION_MARGIN + 1e-9) return "over";
  if (bias < -CALIBRATION_MARGIN - 1e-9) return "under";
  return "good";
}

/** Every module's „sicher“ answers over [from, today] in one tally (the Runde summary's „Bei
 *  „sicher“: {r}/{n} richtig“ and the rail's mini card). */
export function sureTally(attempts: readonly CalibrationAttempt[], window: { from: number; today: number }): Tally {
  const t: Tally = { n: 0, right: 0 };
  for (const a of attempts) {
    if (counts(a) && a.asked === "three" && levelOf(a) === "sure" && a.studyDay >= window.from && a.studyDay <= window.today) add(t, a.right);
  }
  return t;
}

/** The day view's `calibration7d`: the „sicher“ tally over 7 study days, null below
 *  `CALIBRATION_MINI_MIN_N` answers (the mini card stays hidden). */
export function calibrationMini(attempts: readonly CalibrationAttempt[], today: number, isStudy?: (day: number) => boolean): Tally | null {
  const t = sureTally(attempts, { from: calibrationWindowStart(today, 7, isStudy), today });
  return t.n >= CALIBRATION_MINI_MIN_N ? t : null;
}

/* ── measured minutes per form ─────────────────────────────────────────────────────────── */

/** One attempt as the minute planner measures it. */
export interface TimedAttempt {
  /** `CONCEPT_POLICY.minutesPrior` key (`concept-minutes.ts › minutesKeyOf`), "" = none. */
  formKey: string;
  /** Visible milliseconds from render to submit; null = not measured. */
  answerMs: number | null;
  /** Submission time (epoch ms): the newest `measuredWindow` per form count. */
  at: number;
  mode: "practice" | "mock";
  /** A requeue inside the Runde answers faster than a first serve and is left out. */
  requeueIndex: number;
}

/**
 * The median minutes per form of his last `planner.measuredWindow` (30) first-serve practice
 * answers with a measured time (`concept-minutes.ts › estimateMinutes` uses a median once `n` ≥
 * `measuredMinSamples`). Mock answers (exam pace) and requeues are left out; every grade state
 * counts, because the minutes were spent either way.
 */
export function measuredFormMedians(attempts: readonly TimedAttempt[], p: Pick<ConceptPolicy["planner"], "measuredWindow"> = CONCEPT_POLICY.planner): MeasuredMinutes {
  const byForm = new Map<string, TimedAttempt[]>();
  for (const a of attempts) {
    if (!a.formKey || a.mode !== "practice" || a.requeueIndex > 0 || a.answerMs === null || !(a.answerMs > 0) || !Number.isFinite(a.answerMs)) continue;
    const list = byForm.get(a.formKey) ?? [];
    list.push(a);
    byForm.set(a.formKey, list);
  }
  const out: MeasuredMinutes = {};
  for (const [form, list] of [...byForm.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const recent = [...list].sort((a, b) => b.at - a.at).slice(0, Math.max(1, p.measuredWindow)).map((a) => a.answerMs as number).sort((a, b) => a - b);
    const mid = recent.length >> 1;
    const ms = recent.length % 2 ? recent[mid] : (recent[mid - 1] + recent[mid]) / 2;
    out[form] = { median: Math.round((ms / 60_000) * 1000) / 1000, n: recent.length };
  }
  return out;
}
