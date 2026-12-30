// @suite concepts
/**
 * Konzept-Lernen step 4 — the pure scheduler (docs/concepts.md §5), `npm run test:concepts`.
 * Offline, statistics fixtures (root rule 12). Pins: 1. the outcome and cycle-size tables;
 * 2. load levelling; 3. ride-along, promotion, SAME_AS; 4. the exam bounds (≤ 12 pulls per
 * module-day, ≤ 2 per concept per exam, corrections, delete, the worked example); 5. the
 * daily plan and the sittings.
 */
import type { Stufe } from "../src/lib/concepts/concept-card";
import {
  AUTO_PROMOTIONS_PER_UPLOAD, GAP_INTO_LEVEL, LEECH_LAPSES, MAINTENANCE_GAPS, PASS_FRACTION, RIDE_KEEP, SKIP_FRACTION,
  balanceDay, decideOutcome, isLeech, lapseGap, pushRideScore, retestGap, rideCandidates, rideMean, rideTriggered,
  sameAsShortenDay, shouldPromote, type CycleGrade, type LadderState, type RideConcept, type RideScore,
} from "../src/lib/concepts/concept-ladder";
import {
  EXAM_PULLS_PER_DAY, consumeExamPulls, dayOfIso, dueByExamPull, examDayFor, examKeyFor, examRefFor, isoOfDay,
  placeExamPulls, type ExamConcept, type ExamFields, type ExamPlacement, type ExamRef,
} from "../src/lib/concepts/concept-exam";
import { conceptMinutes, groupIntoSittings, planDay, type PlanCycle } from "../src/lib/concepts/concept-plan";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const decide = decideOutcome;

// 1. constants and the outcome table (§3.2)
console.log("outcomes");
const st = (o: Partial<LadderState> = {}): LadderState =>
  ({ rank: "A", level: 1, phase: "review", maintenance: 0, lapseCount: 0, lapseStreak: 0, lastOutcome: null, ...o });
const g = (...ms: number[]): CycleGrade[] => ms.map((mastery) => ({ mastery, coreGap: false }));
check("gaps into Stufe 1–5 = 1, 3, 7, 21, 60; maintenance 180, 365", eq(GAP_INTO_LEVEL, { 1: 1, 2: 3, 3: 7, 4: 21, 5: 60 }) && eq(MAINTENANCE_GAPS, [180, 365]));
check("the pass rule: 80 % (v1's grading had the same; removed 2026-11-29)", PASS_FRACTION === 0.8 && SKIP_FRACTION === 0.9);
check("leech from 4, ride scores keep 6, 2 auto-promotions per upload", LEECH_LAPSES === 4 && RIDE_KEEP === 6 && AUTO_PROMOTIONS_PER_UPLOAD === 2 && !isLeech(3) && isLeech(4));
check("re-test gaps 1, 1, 2, 7, 20", eq(([1, 2, 3, 4, 5] as Stufe[]).map(retestGap), [1, 1, 2, 7, 20]));
check("lapse gap: core gap or < 50 → 1, < 65 → 2, else 3; a leech ≥ 2",
  lapseGap(90, true, false) === 1 && lapseGap(49, false, false) === 1 && lapseGap(50, false, false) === 2 && lapseGap(64, false, false) === 2 &&
  lapseGap(65, false, false) === 3 && lapseGap(30, false, true) === 2 && lapseGap(70, false, true) === 3);

for (const L of [1, 2, 3, 4] as Stufe[]) {
  const d = decide(st({ level: L, lapseStreak: 1, lastOutcome: "relearned" }), g(85));
  const gap = GAP_INTO_LEVEL[(L + 1) as Stufe];
  check(`up from Stufe ${L}: gap ${gap}, streak reset, 1 question`,
    d.outcome === "up" && d.next.level === L + 1 && d.gapDays === gap && d.next.lapseStreak === 0 && d.nextCycleSize === 1 && d.nextKind === "normal");
}
const skip = decide(st({ level: 2, lastOutcome: "up" }), g(95, 92));
check("skip 2 → 4 with every question ≥ 90, streak 0, last outcome up: gap 21", skip.outcome === "skip" && skip.next.level === 4 && skip.gapDays === 21 && skip.next.lastOutcome === "skip");
check("no skip from Stufe 1 or 3 (only 2 → 4)", decide(st({ level: 1 }), g(98)).next.level === 2 && decide(st({ level: 3 }), g(98)).outcome === "up");
check("no skip after relearned / lapse, with a streak, or one question < 90",
  decide(st({ level: 2, lastOutcome: "relearned" }), g(95)).outcome === "up" && decide(st({ level: 2, lastOutcome: "lapse" }), g(95)).outcome === "up" &&
  decide(st({ level: 2, lapseStreak: 1 }), g(95)).outcome === "up" && decide(st({ level: 2 }), g(95, 89)).next.level === 3);
const m0 = decide(st({ level: 5 }), g(85));
const m1 = decide(st({ level: 5, maintenance: 1 }), g(85));
const m3 = decide(st({ level: 5, maintenance: 3 }), g(85));
check("maintain at Stufe 5: maintenance + 1, gap 180 then 365, kind maintenance",
  m0.outcome === "maintain" && m0.next.maintenance === 1 && m0.gapDays === 180 && m1.gapDays === 365 && m3.gapDays === 365 && m0.nextKind === "maintenance" && m0.next.level === 5);
const lapse = decide(st({ level: 3, lapseCount: 1, lastOutcome: "up" }), g(40));
check("lapse: relearn phase, same Stufe, count and streak + 1, back in 1 day, one relearn question",
  lapse.outcome === "lapse" && lapse.next.phase === "relearn" && lapse.next.level === 3 && lapse.next.lapseCount === 2 && lapse.next.lapseStreak === 1 &&
  lapse.gapDays === 1 && lapse.nextCycleSize === 1 && lapse.nextKind === "relearn");
check("lapse at Stufe 5 resets maintenance", decide(st({ level: 5, maintenance: 2 }), g(60)).next.maintenance === 0);
check("lapse gaps by mean: 55 → 2, 79 → 3, 90 with a core gap → 1",
  decide(st(), g(55)).gapDays === 2 && decide(st(), g(79)).gapDays === 3 &&
  decide(st(), [{ mastery: 90, coreGap: true }]).gapDays === 1 && !decide(st(), [{ mastery: 90, coreGap: true }]).pass);
check("the 4th lapse is a leech: relearn gap at least 2", decide(st({ lapseCount: 3 }), g(30)).gapDays === 2 && decide(st({ lapseCount: 2 }), g(30)).gapDays === 1);
for (const L of [1, 2, 3, 4, 5] as Stufe[]) {
  const d = decide(st({ level: L, phase: "relearn", lapseCount: 1, lapseStreak: 1, maintenance: 0 }), g(85));
  check(`relearned at Stufe ${L}: review phase, same Stufe, re-test in ${retestGap(L)} with 2 angles`,
    d.outcome === "relearned" && d.next.phase === "review" && d.next.level === L && d.gapDays === retestGap(L) && d.nextCycleSize === 2 && d.nextKind === "normal");
}
check("re-test of a B or a leech: 1 question",
  decide(st({ rank: "B", phase: "relearn" }), g(85)).nextCycleSize === 1 && decide(st({ phase: "relearn", lapseCount: 4 }), g(85)).nextCycleSize === 1);
const relFail = decide(st({ level: 2, phase: "relearn", lapseCount: 1, lapseStreak: 1 }), g(60));
check("failed relearn: lapse, stays in relearn, counted, gap 2", relFail.outcome === "lapse" && relFail.next.phase === "relearn" && relFail.next.lapseCount === 2 && relFail.next.lapseStreak === 2 && relFail.gapDays === 2);
const retest = decide(decide(decide(st({ level: 3 }), g(40)).next, g(85)).next, g(82, 88));
check("lapse → relearned → re-test pass climbs to the next Stufe", retest.outcome === "up" && retest.next.level === 4 && retest.next.lapseStreak === 0);
check("pass = rounded mean ≥ 80 and no core gap",
  decide(st(), g(80)).pass && !decide(st(), g(79)).pass && decide(st(), g(90, 70)).pass && decide(st(), g(79, 80)).mean === 80 &&
  !decide(st(), [{ mastery: 95, coreGap: false }, { mastery: 95, coreGap: true }]).pass);
let threw = false;
try { decide(st(), []); } catch { threw = true; }
check("an empty cycle (all void) is a caller bug and throws", threw);
check("next holds the ladder fields only", eq(Object.keys(decide({ ...st(), id: "x" } as LadderState, g(85)).next).sort(), Object.keys(st()).sort()));

// 2. load levelling (§3.6)
console.log("load levelling");
const T0 = 20000;
const loads = (m: Record<number, number>, base = 5) => (d: number) => m[d - T0] ?? base;
check("gaps < 7 and a flat load keep the target", balanceDay(T0, 6, loads({ 1: 0 })) === T0 && balanceDay(T0, 180, () => 3) === T0);
check("gap 7 moves ±1; ties → closest, then earlier", balanceDay(T0, 7, loads({ [-1]: 0, 1: 0, 2: 0 })) === T0 - 1);
check("gap 21 moves ±2, never beyond", balanceDay(T0, 21, loads({ 2: 1, 3: 0 })) === T0 + 2);
check("gap 60 moves at most ±5", balanceDay(T0, 60, loads({ 6: 0, [-5]: 1 })) === T0 - 5 && balanceDay(T0, 365, loads({ [-6]: 0 })) === T0);

// 3. ride-along, promotion, SAME_AS (§3.4)
console.log("ride-along and promotion");
const rs = (...scores: number[]): RideScore[] => scores.map((score, i) => ({ at: T0 + i, score, questionId: `q${i}` }));
const rc = (id: string, rank: "A" | "B" | "C", o: Partial<RideConcept> = {}): RideConcept => ({ id, rank, tracked: false, muted: false, rideScores: [], ...o });
const at = (day: number) => ({ rideScores: [{ at: T0 + day, score: 70, questionId: "q" }] });
const pool = [
  rc("median", "B", at(5)), rc("mode", "C", at(5)), rc("iqr", "B", at(3)), rc("skew", "C"), rc("range", "B"), rc("kurtosis", "C"),
  rc("muted", "B", { muted: true }), rc("tracked", "B", { tracked: true }), rc("anova", "A"), rc("variance", "B"),
];
const primary = { id: "variance", level: 3 as Stufe, kind: "normal" as const, partnerIds: ["kurtosis"] };
check("partners first, then never-scored (B before C), then least recently ridden (B before C)",
  eq(rideCandidates(primary, pool, 10).map((c) => c.id), ["kurtosis", "range", "skew", "iqr", "median", "mode"]));
check("at most 3; never muted, tracked, A or itself", eq(rideCandidates(primary, pool).map((c) => c.id), ["kurtosis", "range", "skew"]));
check("no ride-along at Stufe 1 or in a relearn question", rideCandidates({ ...primary, level: 1 }, pool).length === 0 && rideCandidates({ ...primary, kind: "relearn" }, pool).length === 0);
let kept: RideScore[] = [];
for (let i = 0; i < 8; i++) kept = pushRideScore(kept, { at: T0 + i, score: i, questionId: `q${i}` });
check("ride scores keep the newest 6", kept.length === 6 && kept[0].score === 2 && kept[5].score === 7);
const trig = (...scores: number[]) => rideTriggered(rs(...scores));
check("trigger: 2 of the last 3 below 60",
  trig(30, 90, 50) && trig(90, 50, 95, 40) && !trig(40, 50, 90, 95) && trig(40, 45) && !trig(40) && !trig(60, 60, 30));
const promo = { rideScores: rs(40, 50), muted: false, sameAsId: null, uploadAutoPromotions: 0, uploadTrackedCount: 6, aCap: 6 };
const sp = (o: Partial<Parameters<typeof shouldPromote>[0]> = {}) => shouldPromote({ ...promo, ...o });
check("promote below both caps", sp() === "promote" && sp({ uploadTrackedCount: 7, uploadAutoPromotions: 1 }) === "promote");
check("blocked only by the caps (library: Kandidat)", sp({ uploadTrackedCount: 8 }) === "blocked" && sp({ uploadAutoPromotions: 2 }) === "blocked");
check("never muted, never a SAME_AS repeat, never without the trigger, never tracked",
  sp({ muted: true, uploadAutoPromotions: 5 }) === "no" && sp({ sameAsId: "k1" }) === "no" && sp({ rideScores: rs(40, 90, 95) }) === "no" && sp({ tracked: true }) === "no");
check("ride mean over the last 3", rideMean(rs(10, 50, 90, 30)) === 57 && rideMean([]) === null);
check("SAME_AS shortening = min(ladder, today + lapse gap of the ride mean)",
  sameAsShortenDay(T0 + 50, T0, 40) === T0 + 1 && sameAsShortenDay(T0 + 50, T0, 60) === T0 + 2 && sameAsShortenDay(T0 + 2, T0, 70) === T0 + 2);

// 4. the exam layer (§3.7)
console.log("exam layer");
let calendarOk = true;
for (let d = -800; d < 40000; d += 97) {
  const iso = new Date(d * 86400000).toISOString().slice(0, 10);
  if (isoOfDay(d) !== iso || dayOfIso(iso) !== d) calendarOk = false;
}
check("day numbers ↔ yyyy-mm-dd follow the calendar", calendarOk && isoOfDay(dayOfIso("2028-02-29") as number) === "2028-02-29");
const key = "3|Statistik@2026-10-15";
check("exam key = <semester>|<subjectMain>@<yyyy-mm-dd>", examKeyFor(3, "Statistik", "2026-10-15") === key && examRefFor(3, "Statistik", dayOfIso("2026-10-15") as number).key === key);

const T = dayOfIso("2026-10-01") as number;
const none = () => 0;
const ex = (day: number) => examRefFor(3, "Statistik", day);
const ec = (id: string, o: Partial<ExamConcept> = {}): ExamConcept => ({
  id, level: 4, maintenance: 0, ladderDay: T + 60, lastReviewDay: T - 3, lastMastery: 80,
  examKey: null, consolidateDay: null, refreshDay: null, consolidatedDay: null, refreshedDay: null, ...o,
});
const open = (p: ExamFields) =>
  [p.consolidatedDay === null ? p.consolidateDay : null, p.refreshedDay === null ? p.refreshDay : null].filter((d): d is number => d !== null);
const storedLoad = (list: readonly ExamFields[]) => {
  const m = new Map<number, number>();
  for (const c of list) for (const d of open(c)) m.set(d, (m.get(d) ?? 0) + 1);
  return (d: number) => m.get(d) ?? 0;
};
const maxPerDay = (list: readonly ExamFields[], after: number) => {
  const load = storedLoad(list);
  let max = 0;
  for (let d = after + 1; d < after + 400; d++) max = Math.max(max, load(d));
  return max;
};

// 4a. 150 concepts, exam added 12 days out
const E12 = ex(T + 12);
const perm = (i: number) => (i * 67) % 150; // a permutation: strength order = p
const big = Array.from({ length: 150 }, (_, i) => ec(`k${i}`, {
  level: perm(i) % 2 === 0 ? 4 : 5, lastMastery: 20 + Math.floor(perm(i) / 2), ladderDay: T + 20 + (i % 30), lastReviewDay: T - 20 - (i % 40),
}));
const plan = placeExamPulls(big, E12, T, none);
const strongest = big.filter((_, i) => perm(i) >= 132).map((c) => c.id).sort();
check("150 concepts, exam 12 days out: never more than 12 pulls on a day", maxPerDay(plan.placements, T) === EXAM_PULLS_PER_DAY);
check("11 days × 12 = 132 slots: the 18 strongest are unplaced", plan.unplaced.length === 18 && eq([...plan.unplaced].sort(), strongest));
check("every pull lies in [tomorrow, E − 1]; no concept holds more than 2",
  plan.placements.every((p) => open(p).every((d) => d >= T + 1 && d <= T + 11) && open(p).length <= 2));
check("refreshes fill the days before any consolidation (none fits)", plan.placements.every((p) => p.consolidateDay === null));
check("unplaced concepts keep their ladder date", plan.placements.every((p, i) => !p.unplaced || p.nextDay === big[i].ladderDay));
check("the weakest take the final window first", plan.placements.filter((p) => p.refreshDay === T + 5).every((p) => perm(Number(p.id.slice(1))) < 12));
const stored = big.map((c, i) => ({ ...c, ...pick(plan.placements[i]) }));
const again = placeExamPulls(stored, E12, T, storedLoad(stored));
check("re-planning the stored plan with its own load is stable (own pulls released first)", eq(again.placements, plan.placements));
function pick({ examKey, consolidateDay, refreshDay, consolidatedDay, refreshedDay }: ExamFields): ExamFields {
  return { examKey, consolidateDay, refreshDay, consolidatedDay, refreshedDay };
}

// 4b. simulate the days to the exam
type Sim = Omit<ExamConcept, "level"> & LadderState & { nextDay: number };
const toSim = (c: ExamConcept, p: ExamPlacement): Sim => ({
  ...c, ...pick(p), rank: "A", level: c.level as Stufe, phase: "review", lapseCount: 0, lapseStreak: 0, lastOutcome: "up", nextDay: p.nextDay,
});
function runDays(mod: Sim[], exam: ExamRef | null, from: number, to: number, mastery: (c: Sim, d: number) => number) {
  const pulls = new Map<string, number[]>();
  let capOk = true;
  let reDue = false;
  for (let d = from; d <= to; d++) {
    for (let i = 0; i < mod.length; i++) {
      const c = mod[i];
      if (c.nextDay > d) continue;
      if (dueByExamPull(c, d)) pulls.set(c.id, [...(pulls.get(c.id) ?? []), d]);
      const dec = decide(c, [{ mastery: mastery(c, d), coreGap: false }]);
      const ladderDay = balanceDay(d + dec.gapDays, dec.gapDays, none);
      const base = { ...c, ...dec.next, ...consumeExamPulls(c, d, exam), ladderDay, lastReviewDay: d, lastMastery: dec.mean };
      const p = examDayFor(base, exam, d, storedLoad(mod));
      mod[i] = { ...base, ...pick(p), nextDay: p.nextDay };
      if (p.nextDay <= d) reDue = true;
    }
    if (maxPerDay(mod, d) > EXAM_PULLS_PER_DAY) capOk = false;
  }
  return { pulls, capOk, reDue };
}
const simMod = big.map((c, i) => toSim(c, plan.placements[i]));
const failOnce = new Set<string>();
const sim = runDays(simMod, E12, T, T + 11, (c) => (Number(c.id.slice(1)) % 7 === 0 && !failOnce.has(c.id) && failOnce.add(c.id) ? 40 : 88));
check("simulated to the exam: ≤ 2 pulls per concept, the cap holds after every re-plan, nothing due twice a day",
  [...sim.pulls.values()].every((d) => d.length <= 2) && sim.pulls.size >= 100 && sim.capOk && !sim.reDue);
// the same module, exam 40 days out: consolidations too
const E = T + 40;
const E40 = ex(E);
const bigFar = big.map((c) => ({ ...c, ladderDay: c.ladderDay + 30 }));
const far = placeExamPulls(bigFar, E40, T, none);
check("exam 40 days out: all refreshed, consolidations fill free days under the cap",
  far.unplaced.length === 0 && far.placements.filter((p) => p.consolidateDay !== null).length > 60 && maxPerDay(far.placements, T) <= EXAM_PULLS_PER_DAY);
const farMod = bigFar.map((c, i) => toSim(c, far.placements[i]));
const lapsed = new Set<string>();
const farSim = runDays(farMod, E40, T, T + 39, (c, d) => (Number(c.id.slice(1)) % 5 === 0 && !lapsed.has(c.id) && d > T + 10 && lapsed.add(c.id) ? 45 : 86));
const farPulls = [...farSim.pulls.values()];
check("…simulated: ≤ 2 pulls per concept, most get both, cap held",
  farPulls.every((d) => d.length <= 2) && farPulls.filter((d) => d.length === 2).length > 60 && farSim.capOk && !farSim.reDue);

// 4c. the L5 concept last reviewed 60 days before the exam
const l5 = ec("sd", { level: 5, maintenance: 1, ladderDay: E + 120, lastReviewDay: E - 60, lastMastery: 88 });
const l5p = examDayFor(l5, E40, T, none);
check("L5, last review E − 60: pulls at E − 33 and E − 7", l5p.consolidateDay === E - 33 && l5p.refreshDay === E - 7 && l5p.nextDay === E - 33 && l5p.examPulled);
const l5run = runDays([toSim(l5, l5p)].map((s) => ({ ...s, lastOutcome: "maintain" as const })), E40, T, E - 1, () => 90);
check("L5: exactly 2 pulls before the exam", eq(l5run.pulls.get("sd"), [E - 33, E - 7]));

// 4d. corrections, delete and re-add keep consumed refreshes; delete restores next = ladder
const E10 = ex(T + 10);
const w0 = toSim(ec("ci", { level: 4, ladderDay: T + 40, lastReviewDay: T - 3 }), examDayFor(ec("ci", { ladderDay: T + 40 }), E10, T, none));
check("refresh planned at E − 7", w0.refreshDay === T + 3 && w0.nextDay === T + 3);
const wMod = [w0];
const wr = runDays(wMod, E10, T, T + 3, () => 90);
const w1 = wMod[0];
check("graded at its refresh: consumed, next = the plain ladder", w1.refreshedDay === T + 3 && w1.nextDay === w1.ladderDay && eq(wr.pulls.get("ci"), [T + 3]));
const moved = (days: number) => examDayFor(w1, ex(T + 10 + days), T + 4, none);
check("a 1-day correction keeps the consumed refresh", [1, -1, 3].every((m) => moved(m).refreshedDay === T + 3 && moved(m).nextDay === w1.ladderDay));
check("a 4-day move resets and plans a new refresh", moved(4).refreshedDay === null && moved(4).refreshDay !== null && moved(4).nextDay < w1.ladderDay);
const del = examDayFor(w1, null, T + 4, none);
check("deleting the exam: next = ladder, no planned pull", del.nextDay === w1.ladderDay && del.refreshDay === null && del.consolidateDay === null && !del.examPulled);
const readd = examDayFor({ ...w1, ...pick(del) }, E10, T + 5, none);
check("deleted and re-added on the same date: the consumed refresh is kept", readd.refreshedDay === T + 3 && readd.nextDay === w1.ladderDay);
const resit = examDayFor(w1, ex(T + 13), T + 11, none);
check("the next exam after a passed one resets (even within 3 days)", resit.refreshedDay === null && resit.refreshDay === T + 12);
check("deleting restores next = ladder for all 150", placeExamPulls(stored, null, T, storedLoad(stored)).placements.every((p, i) => p.nextDay === big[i].ladderDay && open(p).length === 0));

// 4e. arrived pulls are due and never move later
const arrived = ec("z", { examKey: E10.key, refreshDay: T, ladderDay: T + 40 });
const ap = examDayFor(arrived, E10, T + 2, () => 99);
check("an arrived pull stays due, even with every day full", ap.refreshDay === T && ap.nextDay === T && dueByExamPull({ ...arrived, ...pick(ap) }, T + 2));
const moveTo = (c: ExamConcept, e: number, today: number) => examDayFor(c, ex(e), today, none);
check("a correction keeps it; a larger move releases it", moveTo(arrived, T + 12, T + 2).refreshDay === T && moveTo(arrived, T + 20, T + 2).refreshDay === T + 13);

// 4f. consumption by assigned day
const f0: ExamFields = { examKey: E10.key, consolidateDay: null, refreshDay: null, consolidatedDay: null, refreshedDay: null };
const consume = (o: Partial<ExamFields>, day: number) => consumeExamPulls({ ...f0, ...o }, day, E10);
check("no refresh planned: a decision in [E − 7, E) counts as the refresh",
  consume({}, T + 2).refreshedDay === null && consume({}, T + 3).refreshedDay === T + 3 && consume({}, T + 9).refreshedDay === T + 9);
check("a refresh planned later is not consumed early", consume({ refreshDay: T + 7 }, T + 5).refreshedDay === null);
check("a consolidation is consumed once its day has come", consume({ consolidateDay: T + 1 }, T + 2).consolidatedDay === T + 2 && consume({ consolidateDay: T + 3 }, T + 2).consolidatedDay === null);
check("consumption returns the exam fields only", eq(Object.keys(consumeExamPulls({ ...ec("y"), ...f0 }, T, E10)).sort(), Object.keys(f0).sort()));

// 4g. consolidation: midpoint, ±3 search, floors
const cons = ec("t", { level: 3, lastReviewDay: E - 40, ladderDay: E + 30 });
const fullOn = (days: number[]) => (d: number) => (days.includes(d) ? 12 : 0);
check("consolidation at the midpoint of (last review, E − 7)", examDayFor(cons, E40, T, none).consolidateDay === E - 23);
check("nearest free day within ±3, earlier first", examDayFor(cons, E40, T, fullOn([E - 23])).consolidateDay === E - 24 && examDayFor(cons, E40, T, fullOn([E - 23, E - 24])).consolidateDay === E - 22);
check("skipped without a slot", examDayFor(cons, E40, T, fullOn([E - 26, E - 25, E - 24, E - 23, E - 22, E - 21, E - 20])).consolidateDay === null);
check("a ladder before E gets no pull", examDayFor(ec("u", { ladderDay: E - 1 }), E40, T, none).nextDay === E - 1);

// 4h. the worked example: Stufe 4, exam in 10 days (T = today = E − 10)
const wx = { ...toSim(ec("reg", { level: 4, ladderDay: T, lastReviewDay: T - 21, lastMastery: 70 }), examDayFor(ec("reg", { ladderDay: T }), E10, T - 1, none)), lastOutcome: "up" as const };
const up5 = decide(wx, g(85));
const wxBase = { ...wx, ...up5.next, ...consumeExamPulls(wx, T, E10), ladderDay: balanceDay(T + up5.gapDays, up5.gapDays, none), lastReviewDay: T, lastMastery: 85 };
const wxp = examDayFor(wxBase, E10, T, none);
check("worked example: Stufe 5, ladder 60 days out, no consolidation, refresh at E − 7",
  up5.next.level === 5 && wxBase.ladderDay === T + 60 && wxp.consolidateDay === null && wxp.refreshDay === T + 3 && wxp.nextDay === T + 3);
check("worked example: weaker concepts holding E − 7 push it to E − 6", examDayFor(wxBase, E10, T, fullOn([T + 3])).refreshDay === T + 4);
const wxS: Sim = { ...wxBase, ...pick(wxp), nextDay: wxp.nextDay };
const pass7 = runDays([{ ...wxS }], E10, T + 3, T + 3, () => 90);
const lapse7 = [{ ...wxS }];
runDays(lapse7, E10, T + 3, T + 3, () => 40);
check("graded at E − 7: refresh consumed; a pass goes to the plain ladder, a lapse returns before the exam",
  eq(pass7.pulls.get("reg"), [T + 3]) && lapse7[0].refreshedDay === T + 3 && lapse7[0].nextDay === T + 4 && !dueByExamPull(lapse7[0], T + 4));

// 5. daily plan and sittings (§3.6)
console.log("daily plan and sittings");
const cyc = (id: string, o: Partial<PlanCycle<string>> = {}, n = 1): PlanCycle<string> => ({
  conceptId: id, lectureId: "L1", subjectMain: "Statistik", semester: 3, lectureOrder: 5, rank: "A", trackedReason: "rank", level: 1, phase: "review",
  halfDecided: false, examPull: false, examInDays: null, overdueDays: 0, questions: Array.from({ length: n }, (_, i) => `${id}.${i + 1}`), ...o,
});
const mixed = [
  cyc("user", { rank: "C", trackedReason: "user" }), cyc("prom", { rank: "B", trackedReason: "promoted" }), cyc("a2", { level: 2 }),
  cyc("far", { rank: "B", trackedReason: "promoted", level: 5, examPull: true, examInDays: 6 }), cyc("a1", {}), cyc("a1x", { lectureOrder: 1 }),
  cyc("a1old", { overdueDays: 2 }), cyc("exam", { rank: "B", trackedReason: "promoted", level: 5, examPull: true, examInDays: 2 }),
  cyc("half", { level: 4, halfDecided: true }), cyc("rel", { level: 3, phase: "relearn" }),
];
check("priority: relearn/half-decided → near exam pull → A → promoted → user; Stufe, overdue, lecture",
  eq(planDay(mixed, { cap: 99, gradedToday: 0 }).planned.map((c) => c.conceptId), ["rel", "half", "exam", "a1old", "a1x", "a1", "a2", "prom", "far", "user"]));
const atomic = [cyc("x"), cyc("y", {}, 2), cyc("z"), cyc("w", {}, 2)].map((c, i) => ({ ...c, lectureOrder: i }));
const p3 = planDay(atomic, { cap: 5, gradedToday: 2 });
check("budget = cap − graded today; cycles atomic", p3.budget === 3 && eq(p3.planned.map((c) => c.conceptId), ["x", "y"]) && p3.deferredQuestions === 3);
check("a later, smaller cycle may take the last slot", eq(planDay(atomic, { cap: 2, gradedToday: 0 }).planned.map((c) => c.conceptId), ["x", "z"]));
const past = planDay(mixed, { cap: 10, gradedToday: 12 });
check("exam pulls within 3 days are never deferred, even past the cap", past.budget === 0 && eq(past.planned.map((c) => c.conceptId), ["exam"]) && past.deferred.length === 9);
const flood = [...Array.from({ length: 14 }, (_, i) => cyc(`e${i}`, { examPull: true, examInDays: 1 })), cyc("other", { subjectMain: "Mathe", examPull: true, examInDays: 3 })];
check("…bounded by 12 per module and day", planDay(flood, { cap: 0, gradedToday: 0 }).planned.length === 13);

const lec = ["L1", "L2", "L3"];
const day = [
  ...[0, 1, 2].map((i) => cyc(`r${i}`, { phase: "relearn", lectureId: lec[i], level: 2 })),
  ...[0, 1, 2, 3, 4].map((i) => cyc(`t${i}`, { lectureId: lec[i % 3], level: 3 }, 2)),
  ...Array.from({ length: 10 }, (_, i) => cyc(`s${i}`, { lectureId: lec[i % 3], level: 4 })),
];
const rounds = groupIntoSittings(planDay(day, { cap: 99, gradedToday: 0 }).planned);
const conceptOf = (q: string) => q.split(".")[0];
const all = rounds.flatMap((r) => r.questions);
check("23 questions → 2 rounds of about 10, every question once", rounds.length === 2 && all.length === 23 && new Set(all).size === 23 && rounds.every((r) => r.questions.length >= 9 && r.questions.length <= 13));
check("relearn in the module's first round; a cycle never split across rounds",
  ["r0.1", "r1.1", "r2.1"].every((q) => rounds[0].questions.includes(q)) && rounds.every((r) => r.questions.filter((q) => q.endsWith(".2")).every((q) => r.questions.includes(q.replace(".2", ".1")))));
check("the two questions of one concept are never adjacent", rounds.every((r) => r.questions.every((q, i) => i === 0 || conceptOf(q) !== conceptOf(r.questions[i - 1]))));
const tight = groupIntoSittings([cyc("b"), cyc("a", {}, 2)]);
check("…even when the higher-priority single must move between them", eq(tight[0].questions, ["a.1", "b.1", "a.2"]));
const two = groupIntoSittings(["m1", "m2", "m3", "n1", "n2", "n3"].map((id) => cyc(id, { lectureId: id[0] })));
check("lectures interleaved", eq(two[0].questions.map((q) => q[0]), ["m", "n", "m", "n", "m", "n"]));
const mods = groupIntoSittings([cyc("mx", { subjectMain: "Mathe" }), cyc("st", {})]);
check("rounds ordered by their best priority; keys per module", eq(mods.map((r) => r.key), ["3|Mathe#1", "3|Statistik#1"]));
const nRounds = (n: number) => groupIntoSittings(Array.from({ length: n }, (_, i) => cyc(`q${i}`))).length;
check("rounds of ≈ 10: 12 → 1 round, 15 → 2", nRounds(12) === 1 && nRounds(15) === 2);
check("minutes per question: Stufe table, relearn 1.0", conceptMinutes(3, "normal") === 1.5 && conceptMinutes(5, "maintenance") === 2 && conceptMinutes(5, "relearn") === 1 && conceptMinutes(1, "first") === 1);

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall concepts checks passed");
