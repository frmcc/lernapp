// @suite conceptmemory
// Konzept-Lernen team engine — the memory dial (book §5.4.1) and the study calendar (§5.4.4); pure, statistics fixtures.
import { CONCEPT_POLICY as P, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { LEECH_LAPSES } from "../src/lib/concepts/concept-ladder";
import {
  MEMORY_RULE_VERSION, climbContextOf, decideMemory, deriveNextDay, derivedFloorDay, effectiveConfidence, examSnapDay, foldMemory, intakeCriterionFor, intakeDayFor,
  intervalFor, isMemoryLeech, levelLadderDay, newState, pickForm, predictedRecall, seedCoreFromLadder, setHitsNeeded, stableFraction, sweepFloorDay, tierClassOf,
  type FormContext, type MemoryState, type ReviewEvent,
} from "../src/lib/concepts/concept-memory";
import {
  DEFAULT_OFF_DAYS, TERM_WS2026, addStudyDays, applyBudgetPatch, budgetFor, christmasOffDays, dayOfIso, defaultCalendar, isStudyDay,
  isoOfDay, maskBefore, nextStudyDay, parseCalendar, serializeCalendar, studyDaysBetween, weekdayOf, type BudgetPatch, type StudyCalendar,
} from "../src/lib/concepts/concept-calendar";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };
const M = P.memory;
const D = dayOfIso;

// §1 contexts, classes, intervals
console.log("contexts, classes, intervals");
const ctxOf = (o: Partial<Parameters<typeof climbContextOf>[0]> = {}) =>
  climbContextOf({ mode: "practice", grader: "code", requeueIndex: 0, family: "reverse_cue", nonPromoting: false, ...o });
check("O18 contexts: mock, override, requeue/RETRY → in_session, window refresh, else spaced",
  ctxOf({ mode: "mock", grader: "override" }) === "mock" && ctxOf({ grader: "override", requeueIndex: 2 }) === "override" &&
  ctxOf({ requeueIndex: 1 }) === "in_session" && ctxOf({ family: "retry" }) === "in_session" && ctxOf({ nonPromoting: true }) === "refresh" &&
  ctxOf({ family: "deep", grader: "deep" }) === "spaced");
check("tier classes: core, procedure, T1 → high; T2, T3 kept",
  tierClassOf("core", "T2") === "high" && tierClassOf("procedure", "T3") === "high" && tierClassOf("fact", "T1") === "high" &&
  tierClassOf("set", "T2") === "T2" && tierClassOf("fact", "T3") === "T3");
const fresh = newState("fact", "T1");
check("a new unit: new, S 1, no dates, rule version 1; T3 sweep-only", fresh.phase === "new" && fresh.stability === 1 &&
  fresh.ladderDay === null && fresh.lastReviewDay === null && fresh.ruleVersion === MEMORY_RULE_VERSION && MEMORY_RULE_VERSION === 1 &&
  !fresh.sweepOnly && newState("fact", "T3").sweepOnly);
check("interval at 0.90 = S; 0.95 ×0.487, 0.85 ×1.54, 0.75 ×2.73; ≥ 1 day",
  intervalFor(20, 0.9) === 20 && intervalFor(2.5, 0.9) === 3 && intervalFor(100, 0.95) === 49 && intervalFor(100, 0.85) === 154 &&
  intervalFor(100, 0.75) === 273 && intervalFor(1, 0.95) === 1 && intervalFor(0, 0.9) === 1);
check("a target outside (0, 1) is a bug and throws", throws(() => intervalFor(10, 1)) && throws(() => intervalFor(10, 0)) && throws(() => intervalFor(10, NaN)));
const core = newState("core", "T1"), C1 = { ...M, intakeCriterionCore: 1 };
check("intake criterion: T1 fact 2, T2 1, core 2 on its quick intake (P3c; decision 20: 1) and 1 on a deep item, procedure 1, sweep-only 1",
  intakeCriterionFor(fresh, M) === 2 && intakeCriterionFor(newState("fact", "T2"), M) === 1 && M.intakeCriterionCore === 2 &&
  intakeCriterionFor(core, M) === 2 && intakeCriterionFor(core, M, "micro") === 2 && intakeCriterionFor(core, M, "deep") === 1 && intakeCriterionFor(core, C1, "micro") === 1 &&
  intakeCriterionFor(newState("procedure", "T1"), M) === 1 && intakeCriterionFor({ ...fresh, sweepOnly: true }, M) === 1);
const coreEv: ReviewEvent = { day: 5, correct: true, confidence: "sure", source: "micro", closed: false, sessionCorrect: 1, context: "spaced", form: "core" };
check("a core: one correct quick recall is pending at criterion 2, intro at 1; a deep item's one recall introduces it",
  decideMemory(core, coreEv, 0.9, M).outcome === "criterion_pending" && decideMemory(core, { ...coreEv, sessionCorrect: 2 }, 0.9, M).outcome === "intro" &&
  decideMemory(core, coreEv, 0.9, C1).outcome === "intro" && decideMemory(core, { ...coreEv, source: "deep", form: "deep" }, 0.9, M).outcome === "intro");
check("a leech from 4 lapses, as in the ladder engine", isMemoryLeech({ lapses: 4 }, M) && !isMemoryLeech({ lapses: 3 }, M) && M.leechLapses === LEECH_LAPSES);

// §2 decideMemory
console.log("decideMemory");
const ev = (day: number, o: Partial<ReviewEvent> = {}): ReviewEvent =>
  ({ day, correct: true, confidence: "sure", source: "code_recall", closed: false, sessionCorrect: 1, context: "spaced", ...o });
const decide = (s: MemoryState, e: ReviewEvent, target = 0.9) => decideMemory(s, e, target, M);
const pending = decide(fresh, ev(0));
check("T1 intake: one correct recall → learning, due tomorrow, S unchanged, no lapse",
  pending.outcome === "criterion_pending" && pending.gapDays === 1 && pending.next.phase === "learning" && pending.next.stability === 1 &&
  pending.next.lapses === 0 && pending.next.reps === 0 && pending.next.ladderDay === 1);
const intro = decide(pending.next, ev(0, { sessionCorrect: 2, context: "in_session" }));
check("the second correct recall (a requeue) introduces: review, S 1, reps 1, gap 1",
  intro.outcome === "intro" && intro.next.phase === "review" && intro.next.stability === 1 && intro.next.reps === 1 && intro.gapDays === 1 &&
  intro.next.lastReviewDay === 0 && intro.next.ladderDay === 1);
check("an intake miss is not a lapse", decide(pending.next, ev(1, { correct: false })).next.lapses === 0);
check("a closed success never counts toward the criterion", decide(newState("fact", "T2"), ev(0, { closed: true })).outcome === "criterion_pending");
check("„Ich meinte das“ never introduces", decide(newState("fact", "T2"), ev(0, { context: "override" })).outcome === "criterion_pending");

// the worked example: T1 fact, always „sicher“, target 0.90
let s = intro.next;
const days: number[] = [];
const stabilities: number[] = [];
let day = 0 + (intro.gapDays as number);
for (let i = 0; i < 6; i++) {
  days.push(day);
  const d = decide(s, ev(day));
  s = d.next;
  if (i < 5) stabilities.push(s.stability);
  day += d.gapDays as number;
}
check("worked example: reviews on days 1, 4, 12, 32, 82, 202; S after each 2.5, 7.5, 20, 50, 125",
  eq([days, stabilities], [[1, 4, 12, 32, 82, 202], [2.5, 7.5, 20, 50, 125]]), JSON.stringify([days, stabilities]));
check("…the gap is capped at maxIntervalDays (S 125 → 120 days)", days[5] - days[4] === 120 &&
  decide({ ...s, stability: 125, lastReviewDay: 0 }, ev(125)).gapDays === 120);
const history = [ev(0, { sessionCorrect: 2 }), ev(1), ev(4), ev(12)];
const beforeMiss = foldMemory(fresh, history, () => 0.9, M);
const missed = decide(beforeMiss, ev(32, { correct: false }));
check("a miss at S 20: S 5, lapses 1, relearn, due the next day", beforeMiss.stability === 20 && missed.outcome === "lapse" &&
  missed.next.stability === 5 && missed.next.lapses === 1 && missed.next.phase === "relearn" && missed.gapDays === 1);
const relearned = decide(missed.next, ev(33));
check("„sicher“ the next day: S max(5, 2.5 × 2.5) = 6.25 → 6.3, next after 6 days",
  relearned.outcome === "grow" && relearned.next.stability === 6.3 && relearned.gapDays === 6 && relearned.next.phase === "review");
const overridden = foldMemory(fresh, [...history, ev(32, { correct: true, context: "override" })], () => 0.9, M);
check("override pin: „Ich meinte das“ on the miss keeps S and lapses, due the next day",
  overridden.stability === 20 && overridden.lapses === 0 && overridden.reps === beforeMiss.reps && overridden.ladderDay === 33 &&
  decide(beforeMiss, ev(32, { context: "override" })).outcome === "weak");
const reviewed = foldMemory(fresh, history, () => 0.9, M);   // S 20, last review day 12
check("after intake: in_session → ignored, no date write", eq(decide(reviewed, ev(20, { context: "in_session", correct: false })),
  { next: reviewed, gapDays: null, floorDay: null, outcome: "ignored" }));
const first = decide(reviewed, ev(32));
const again = decide(first.next, ev(32, { correct: false }));
check("only the first graded attempt of a study day moves memory", again.outcome === "same_day" && again.next === first.next &&
  decide(first.next, ev(32)).gapDays === null && decide(first.next, ev(32, { context: "override" })).outcome === "same_day");
const grow = (o: Partial<MemoryState>, e: Partial<ReviewEvent>) => decide({ ...reviewed, ...o }, ev(32, e)).next.stability;
check("on time: ×2.5 sicher, ×1.6 unsicher, ×1.2 geraten, single choice ≤ ×1.3",
  grow({}, {}) === 50 && grow({}, { confidence: "unsure" }) === 32 && grow({}, { confidence: "guess" }) === 24 &&
  grow({}, { closed: true }) === 26 && grow({}, { closed: true, confidence: "guess" }) === 24);
check("elapsed clamped to [S/2, 2S]: early from S/2, late from ≤ 2S", grow({ lastReviewDay: 30 }, {}) === 25 && grow({ lastReviewDay: -100 }, {}) === 100);
check("S never shrinks on a success; capped at maxStability 365",
  grow({ lastReviewDay: 31 }, { confidence: "guess" }) === 20 && grow({ stability: 200, lastReviewDay: -168 }, {}) === 365);
check("a lapse keeps a quarter, never below 1", decide({ ...reviewed, stability: 1.5 }, ev(32, { correct: false })).next.stability === 1 &&
  decide({ ...reviewed, stability: 7.5 }, ev(32, { correct: false })).next.stability === 1.9);
check("a first-of-day refresh moves memory like a spaced review (book §5.3.9)",
  decide(reviewed, ev(32, { context: "refresh" })).outcome === "grow" && decide(reviewed, ev(32, { context: "refresh" })).next.stability === 50 &&
  decide(reviewed, ev(32, { context: "refresh", correct: false })).outcome === "lapse");
const mockHit = decide(reviewed, ev(32, { context: "mock", source: "mock" }));
check("a mock success never grows memory: weak, S and reps unchanged, the next interval at that S from the mock day",
  mockHit.outcome === "weak" && mockHit.next.stability === 20 && mockHit.next.reps === reviewed.reps && mockHit.gapDays === 20 &&
  mockHit.next.lastReviewDay === 32 && mockHit.next.ladderDay === 52 && mockHit.next.lapses === reviewed.lapses);
const mockMiss = decide(reviewed, ev(32, { context: "mock", source: "mock", correct: false }));
check("…a mock miss is a lapse (S 5, relearn, due the next day); a relearning unit that gets it right leaves relearn at its S",
  mockMiss.outcome === "lapse" && mockMiss.next.stability === 5 && mockMiss.next.phase === "relearn" && mockMiss.gapDays === 1 &&
  eq(((d) => [d.outcome, d.next.phase, d.next.stability, d.gapDays])(decide(mockMiss.next, ev(33, { context: "mock", source: "mock" }))), ["weak", "review", 5, 5]));
check("…and it is still only the first attempt of the day", decide(first.next, ev(32, { context: "mock", source: "mock", correct: false })).outcome === "same_day");
check("the exam target shortens the gap: S 50 at 0.95 → 24 days", decide(reviewed, ev(32), 0.95).gapDays === 24);
check("the asked form is kept as lastForm", decide(reviewed, ev(32, { form: "statement" })).next.lastForm === "statement" &&
  decide(reviewed, ev(32)).next.lastForm === reviewed.lastForm);
const t3 = newState("fact", "T3");
const swept = decide(t3, ev(100, { closed: true, examDay: 115 }));
check("sweep-only: a closed success introduces (criterion 1), next review the day after the exam",
  swept.outcome === "intro" && swept.gapDays === 16 && swept.next.ladderDay === 116);
const sweptMiss = decide(swept.next, ev(104, { correct: false, examDay: 115 }));
check("…a miss relearns the next day; the success after it waits for the exam again",
  sweptMiss.gapDays === 1 && decide(sweptMiss.next, ev(105, { examDay: 115 })).gapDays === 11);
check("…after the exam its gaps are ordinary", decide(swept.next, ev(120, { examDay: 115 })).gapDays === 5);
check("…the wait carries a floor on the day after the exam; a miss and a success after the exam carry none",
  swept.floorDay === 116 && sweptMiss.floorDay === null && decide(swept.next, ev(120, { examDay: 115 })).floorDay === null &&
  decide(reviewed, ev(32, { examDay: 40 })).floorDay === null && sweepFloorDay(swept.next, 115) === 116 && sweepFloorDay(swept.next, null) === null &&
  sweepFloorDay({ ...swept.next, ladderDay: 110 }, 115) === null);
{
  // P3-C02: levelling and the mask never pull a sweep-only unit back before its exam
  const busyAfter = (d: number) => (d >= 116 ? 10 : 0);
  const everyDay = () => true;
  check("a sweep-only success before the exam never levels to the exam day or before (unfloored it lands on the exam day)",
    levelLadderDay(116, 16, busyAfter, everyDay) === 115 && levelLadderDay(116, 16, busyAfter, everyDay, swept.floorDay) === 116 &&
    [16, 26, 50].every((gap) => levelLadderDay(116, gap, busyAfter, everyDay) < 116 && levelLadderDay(116, gap, busyAfter, everyDay, 116) === 116));
  const offAfter = (d: number) => d !== 115 && d !== 116;
  const base = { ladderDay: 116, lastReviewDay: 100, windowDay: null, windowDone: false, pullDay: null, pullDone: false };
  check("…nor masks it there: an off day after the exam moves it to the next study day, not the eve",
    deriveNextDay(base, offAfter) === 114 && deriveNextDay({ ...base, floorDay: 116 }, offAfter) === 117 &&
    deriveNextDay({ ...base, floorDay: 116 }, everyDay) === 116 && deriveNextDay({ ...base, floorDay: null }, offAfter) === 114);
}
check("a core's first deep item introduces it on RECALL ≥ 1 (criterion 1)",
  decide(newState("core", "T1"), ev(3, { source: "deep", recall: 1, confidence: "unsure" })).outcome === "intro");

// §3 recall and confidence
console.log("recall and confidence");
check("predicted recall: 0 before intake, 1 on the review day, 0.9 after S days, never above 1",
  predictedRecall(fresh, 5) === 0 && predictedRecall(pending.next, 5) === 0 && predictedRecall(reviewed, 12) === 1 &&
  Math.abs(predictedRecall(reviewed, 32) - 0.9) < 1e-12 && predictedRecall(reviewed, 0) === 1);
check("…an adopted unit without a last review counts one interval before its ladder day",
  Math.abs(predictedRecall({ ...reviewed, lastReviewDay: null, ladderDay: 40 }, 40) - 0.9) < 1e-12);
const conf = (deep: boolean, tapped: "sure" | "unsure" | "guess" | null, guessFlag: boolean, recall?: 0 | 1 | 2) => effectiveConfidence({ deep, tapped, guessFlag, recall });
check("O21: deep → the tap (none → unsure), RECALL 1 caps at unsure; quick → guess flag, else sure",
  conf(true, "sure", false, 2) === "sure" && conf(true, "sure", false, 1) === "unsure" && conf(true, null, false) === "unsure" &&
  conf(true, "guess", false, 1) === "guess" && conf(false, null, true) === "guess" && conf(false, "guess", false) === "sure");

// §4 pickForm
console.log("pickForm");
const pf = pickForm;
const fc = (o: Partial<FormContext> = {}): FormContext => ({
  day: 50, unitId: "fact:welch-t", factType: "attribution", keySlotWords: 2, closedShare: 0.2, closedAvailable: true,
  statementEligible: true, statementShare: 0.15, productionSuccesses: 0, unsuitable: [], leechConfusion: false, ...o,
});
const known: MemoryState = { ...reviewed, lastForm: "reverse", lastCorrect: true };
const always = { closedShare: 1, statementShare: 1, productionSuccesses: 3 };
check("production first: short attribution key → reverse; long key or definition → forward",
  pf(fresh, fc()) === "reverse" && pf(fresh, fc({ keySlotWords: 8 })) === "forward" && pf(fresh, fc({ factType: "definition" })) === "forward");
check("sets, cores, procedures: their own production form", pf(newState("set", "T1"), fc()) === "set" &&
  pf(newState("core", "T1"), fc()) === "core" && pf(newState("procedure", "T1"), fc()) === "stage_item");
check("an unsuitable production form is swapped for the other (K-R8)", pf(fresh, fc({ unsuitable: ["reverse"] })) === "forward" &&
  pf(fresh, fc({ factType: "definition", unsuitable: ["forward"] })) === "reverse");
check("never a statement or single choice before the first production success",
  pf({ ...known, reps: 0 }, fc({ ...always, productionSuccesses: 0 })) === "reverse" &&
  pf({ ...known, lastCorrect: false }, fc(always)) === "reverse" && pf({ ...known, phase: "relearn" }, fc(always)) === "reverse" &&
  pf({ ...fresh, phase: "learning" }, fc(always)) === "reverse");
check("after it: single choice on the closed share, when an item exists", pf(known, fc(always)) === "closed");
check("statements always available (O16), also at a 0 % closed share",
  pf(known, fc({ ...always, closedShare: 0 })) === "statement" && pf(known, fc({ ...always, closedAvailable: false })) === "statement");
const plain = fc({ productionSuccesses: 3, closedShare: 0, statementShare: 0 });
check("otherwise facts alternate forward ↔ reverse against the last form", pf(known, plain) === "forward" &&
  pf({ ...known, lastForm: "forward" }, plain) === "reverse" && pf({ ...known, lastForm: "statement" }, plain) === "reverse");
check("a procedure keeps its stage item; a confused leech gets discrimination (K-B8)",
  pf({ ...known, kind: "procedure" }, fc(always)) === "stage_item" && pf({ ...known, phase: "relearn", lapses: 5 }, fc({ leechConfusion: true })) === "discrimination");
check("unsuitable closed/statement are skipped", pf(known, fc({ ...always, unsuitable: ["closed", "statement"] })) === "forward");
const draws = Array.from({ length: 4000 }, (_, i) => pf(known, fc({ productionSuccesses: 3, unitId: `f${i % 400}`, day: i >> 7 })));
const rate = (f: string) => draws.filter((x) => x === f).length / 4000;
check("draws: single choice ≈ 20 %, statements ≈ 15 % of the rest", rate("closed") > 0.16 && rate("closed") < 0.24 &&
  rate("statement") > 0.09 && rate("statement") < 0.15, `${rate("closed")} / ${rate("statement")}`);
const sf = stableFraction;
check("stableFraction: [0, 1), stable per unit and day, the salt draws anew", sf("a", 3) === sf("a", 3) && sf("a", 3) !== sf("a", 4) &&
  sf("a", 3) !== sf("a", 3, "st") && Array.from({ length: 500 }, (_, i) => sf(`u${i}`, i)).every((x) => x >= 0 && x < 1));

// §5 dates (root rule 4)
console.log("dates");
const EX = new Set<number>();
// the mask's mechanics need an off day: a week with Sunday off (P3c's 60×5/45/0), not the owner's default
const cal = defaultCalendar(TERM_WS2026, [], { ...P.calendar, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0], xmasMinutes: 45, intakeCap: P.planner.intakeCap });
const isStudy = (d: number) => isStudyDay(d, cal, EX);
const MON = D("2026-11-02"), SAT = MON + 5, SUN = MON + 6;
const patch = (c: StudyCalendar, x: BudgetPatch, today = MON) => applyBudgetPatch(c, x, today, P.calendar);
const flat = () => 10;
check("levelling: a gap < 7 keeps its target, even on an off day", levelLadderDay(SUN, 6, flat, isStudy) === SUN);
check("levelling: least-loaded study day within ±min(5, gap/10); an off day never wins",
  levelLadderDay(SUN, 20, (d) => (d === SUN + 2 ? 1 : 10), isStudy) === SUN + 2 && levelLadderDay(SUN, 20, (d) => (d === SUN ? 0 : 10), isStudy) === SUN - 1);
const derive = (o: Partial<Parameters<typeof deriveNextDay>[0]>, study = isStudy) =>
  deriveNextDay({ ladderDay: MON + 2, lastReviewDay: MON - 10, windowDay: null, windowDone: false, pullDay: null, pullDone: false, ...o }, study);
check("a ladder day on a study day is copied unchanged", derive({}) === MON + 2);
check("a ladder day on Sunday moves to the Saturday before it", derive({ ladderDay: SUN }) === SAT);
check("…never before the day after the last review: then the next study day", derive({ ladderDay: SUN, lastReviewDay: SAT }) === SUN + 1);
check("a never-reviewed unit is not moved before its intake day", derive({ ladderDay: SUN, lastReviewDay: null }) === SUN + 1);
const late = (o: Partial<Parameters<typeof deriveNextDay>[0]>) => derive({ ladderDay: MON + 30, ...o });
check("the unconsumed window or pull day comes first; a consumed one is ignored",
  late({ windowDay: MON + 22 }) === MON + 22 && late({ windowDay: MON + 22, windowDone: true }) === MON + 30 &&
  late({ windowDay: MON + 22, pullDay: MON + 15 }) === MON + 15 && late({ pullDay: MON + 15, pullDone: true }) === MON + 30);
check("an arrived window day is due, never before the day after the last review",
  late({ windowDay: MON - 20 }) === MON - 9 && late({ windowDay: MON - 20, lastReviewDay: SAT - 1 }) === SAT);
check("a past ladder day is due the study day after the last review",
  derive({ ladderDay: MON - 20, lastReviewDay: MON - 10 }) === MON - 9 && derive({ ladderDay: MON - 20, lastReviewDay: SUN - 8 }) === SUN - 6);
check("deleting the exam restores next = the masked ladder exactly", derive({ ladderDay: SUN, windowDay: MON + 1 }) === MON + 1 && derive({ ladderDay: SUN }) === SAT);
// the whole chain: raw day → levelled ladder (pristine) → masked next day
const rev = decide({ ...reviewed, lastReviewDay: SUN - 57 }, ev(SUN - 37));
const ladder = levelLadderDay(SUN - 37 + (rev.gapDays as number), rev.gapDays as number, (d) => (d === SUN + 14 ? 0 : d === SUN + 16 ? 5 : 10), isStudy);
check("both dates: raw SUN+13 levelled past the empty Sunday to SUN+16 (ladder); next = it",
  rev.gapDays === 50 && rev.next.ladderDay === SUN + 13 && ladder === SUN + 16 && derive({ ladderDay: ladder, lastReviewDay: SUN - 37 }) === ladder);
const offSat = patch(cal, { offToday: true }, SAT);
const sunday = { ladderDay: SUN, lastReviewDay: MON };
check("a mask change moves only next: Sunday ladder due Sat, Fri once Sat is off",
  derive(sunday) === SAT && derive(sunday, (d) => isStudyDay(d, offSat, EX)) === MON + 4 && sunday.ladderDay === SUN);

// §6 seeds and intake
console.log("seeds and intake");
const seed = (level: number, phase: "review" | "relearn" = "review", maint = 0, lastReview: number | null = 40) =>
  seedCoreFromLadder(level, phase, maint, 1, lastReview, 60, M);
check("Stufe 1..5 → S 1, 3, 7, 21, 60; maintenance → 180", eq([1, 2, 3, 4, 5].map((l) => seed(l).stability), [1, 3, 7, 21, 60]) && seed(5, "review", 1).stability === 180);
const s3 = seed(3);
check("relearn keeps a quarter (5.3); reps = Stufe − 1 + maintenance; lapses, days copied",
  seed(4, "relearn").stability === 5.3 && seed(4, "relearn").phase === "relearn" && seed(4).reps === 3 && seed(5, "review", 2).reps === 6 &&
  eq([s3.lapses, s3.lastReviewDay, s3.ladderDay, s3.kind, s3.tier], [1, 40, 60, "core", "T1"]));
check("a concept never graded (Stufe 1, no review) is new", seed(1, "review", 0, null).phase === "new" && seed(1).phase === "review");
check("a seeded core folds on like any other unit", foldMemory(seed(4), [ev(61)], () => 0.9, M).stability === 52.5);
const FRI = MON + 4;
const ns = (d: number) => nextStudyDay(d, cal, EX);
check("intake: T1 next study day after upload; T2 +2..+5 by index; T3 none",
  intakeDayFor("T1", 0, FRI, ns, M) === SAT && intakeDayFor("T1", 7, SAT, ns, M) === SUN + 1 &&
  eq([0, 1, 2, 3, 4].map((i) => intakeDayFor("T2", i, MON, ns, M)), [MON + 2, MON + 3, MON + 4, MON + 5, MON + 2]) &&
  intakeDayFor("T2", 3, FRI, ns, M) === SUN + 3 && intakeDayFor("T3", 0, MON, ns, M) === null);
const varied: ConceptPolicy["memory"] = { ...M, intakeOffsets: { T1: [2], T2: [7] } };
check("the offsets come from the policy slice", intakeDayFor("T1", 0, MON, ns, varied) === MON + 2 && intakeDayFor("T2", 5, MON, ns, varied) === MON + 7);

// §7 the calendar
console.log("the calendar");
check("WS 2026/27, its Christmas off days, weekdays Mon = 0", weekdayOf(MON) === 0 && Object.values(TERM_WS2026).join() === "2026-10-05,2027-02-04,2026-12-21,2027-01-03" &&
  DEFAULT_OFF_DAYS.join() === "2026-12-24,2026-12-25,2026-12-26,2026-12-31,2027-01-01" && eq(christmasOffDays(TERM_WS2026), DEFAULT_OFF_DAYS));
// the mock worked example's exams (book §5.4.8): Mon 08.02 … Fri 26.02.2027
const examIsos = ["2027-02-08", "2027-02-11", "2027-02-15", "2027-02-18", "2027-02-22", "2027-02-26"];
const exams = examIsos.map(D);
const ES = new Set(exams);
const full = defaultCalendar(TERM_WS2026, exams, { ...P.calendar, intakeCap: 30 });
const period = (c: StudyCalendar, id: string) => c.periods.find((x) => x.id === id);
check("the owner's budget (P3d): Mon–Sat 120, Sunday 60, Christmas ≤ 120, exam time 240 every day, a lecture-free lead of 14 days",
  eq(full.weekdayMinutes, [120, 120, 120, 120, 120, 120, 60]) && P.calendar.xmasMinutes === 120 && P.calendar.examMinutes === 240 && P.calendar.examLeadDays === 14);
check("periods: xmas · exam time from the end of lectures to the last exam (no lecture-free day ≤ 14 days before the first)",
  eq(full.periods.map((x) => [x.id, x.from, x.to, x.weekdayMinutes]), [
    ["xmas", "2026-12-21", "2027-01-03", [120, 120, 120, 120, 120, 120, 60]],
    ["exams", "2027-02-05", "2027-02-26", [240, 240, 240, 240, 240, 240, 240]],
  ]), JSON.stringify(full.periods.map((x) => [x.id, x.from, x.to])));
check("a new calendar: the owner's week, Christmas off, intake cap, not sick",
  eq(full.offDays, DEFAULT_OFF_DAYS) && full.intakeCap === 30 && full.sick === null && full.v === 1);
check("without exams: only the Christmas break", eq(cal.periods.map((x) => [x.id, x.to]), [["xmas", "2027-01-03"]]));
const B = (iso: string, c: StudyCalendar = full) => budgetFor(D(iso), c, ES);
check("budget: weekday and Saturday 120, Sunday 60; break 120 (Sunday 60), Christmas Eve 0",
  B("2026-11-03") === 120 && B("2026-11-07") === 120 && B("2026-11-08") === 60 && B("2026-12-22") === 120 && B("2026-12-27") === 60 && B("2026-12-24") === 0);
check("exam time: 240 from the day after lectures, Sundays too; exam days 0; after the last exam the base week",
  B("2027-02-04") === 120 && B("2027-02-05") === 240 && B("2027-02-07") === 240 && B("2027-02-08") === 0 && B("2027-02-09") === 240 &&
  B("2027-02-26") === 0 && B("2027-02-27") === 120 && B("2027-02-28") === 60);
{
  // a Klausur a week after the break: its lecture-free lead (break days ≤ 14 days before it) is exam time, lecture days are not
  const early = [D("2027-01-10"), ...exams], ec = defaultCalendar(TERM_WS2026, early, { ...P.calendar, intakeCap: 30 }), EB = (iso: string) => budgetFor(D(iso), ec, new Set(early));
  check("a lecture-free day ≤ 14 days before a Klausur is exam time: break days 27.12.–03.01. at 240 (off days stay 0), lecture days 04.–09.01. stay 120",
    eq(period(ec, "examprep") && [period(ec, "examprep")!.from, period(ec, "examprep")!.to], ["2026-12-27", "2027-01-03"]) &&
    EB("2026-12-26") === 0 && EB("2026-12-27") === 240 && EB("2026-12-28") === 240 && EB("2026-12-31") === 0 && EB("2027-01-03") === 240 &&
    EB("2027-01-04") === 120 && EB("2027-01-10") === 0 && EB("2026-12-22") === 120);
  const late = defaultCalendar(TERM_WS2026, [D("2027-01-25")], { ...P.calendar, intakeCap: 30 });
  check("an exam before the end of lectures: no lead inside the lecture period, exam time only after lectures (none here)",
    eq(late.periods.map((x) => x.id), ["xmas"]) && defaultCalendar(TERM_WS2026, [D("2026-09-20")], { ...P.calendar, intakeCap: 30 }).periods.length === 1);
}
{
  // decision 20 / P3c's week: exam time at examMinutes 0 is the base week
  const P3C = { ...P.calendar, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0], xmasMinutes: 45, examMinutes: 0 }, old = defaultCalendar(TERM_WS2026, exams, { ...P3C, intakeCap: 30 });
  check("examMinutes 0 leaves exam time at the base week (the P3c calendar: 60×5/45/0, Christmas 45)",
    B("2027-02-09", old) === 60 && B("2027-02-13", old) === 45 && B("2027-02-14", old) === 0 && B("2026-12-22", old) === 45 && B("2026-11-08", old) === 0);
}
check("sick days are off days", budgetFor(D("2026-11-03"), { ...full, sick: { from: "2026-11-02", to: "2026-11-04" } }, ES) === 0);
check("mask: Sun → Sat; below the floor → next study day; exam days masked",
  maskBefore(SUN, SUN - 10, cal, EX) === SAT && maskBefore(SUN, SUN, cal, EX) === SUN + 1 && maskBefore(D("2027-02-08"), D("2027-02-01"), full, ES) === D("2027-02-07"));
const add = (d: number, n: number) => addStudyDays(d, n, cal, EX);
const between = (a: number, b: number) => studyDaysBetween(a, b, cal, EX);
check("next study day on or after; add study days forward and back",
  ns(SUN) === SUN + 1 && ns(SAT) === SAT && add(FRI, 1) === SAT && add(SAT, 1) === SUN + 1 && add(SUN + 1, -1) === SAT && add(MON, 0) === MON && add(MON, 6) === MON + 7);
check("study days in (a, b]: Fri → Mon = 2; reversed negative; the same day 0", between(FRI, SUN + 1) === 2 && between(SUN + 1, FRI) === -2 && between(MON, MON) === 0);
const idle = patch(cal, { weekdays: [0, 0, 0, 0, 0, 0, 0] });
check("a week of zeros never hangs: the day itself comes back", nextStudyDay(D("2026-11-10"), idle, EX) === D("2026-11-10") &&
  addStudyDays(D("2026-11-10"), 3, idle, EX) === D("2026-11-13") && maskBefore(D("2026-11-10"), 0, idle, EX) === D("2026-11-10"));
const cfg = { ...P.calendar, intakeCap: 30 };
check("parse is tolerant: null, broken JSON, another version → the default", eq(parseCalendar(null, TERM_WS2026, exams, cfg), full) &&
  eq(parseCalendar("{", TERM_WS2026, exams, cfg), full) && eq(parseCalendar(JSON.stringify({ ...full, v: 2 }), TERM_WS2026, exams, cfg), full) &&
  eq(parseCalendar("[1,2]", TERM_WS2026, exams, cfg), full));
const edited = patch(patch(full, { weekdays: [90, 90, 90, 90, 90, 60, 0] }), { offToday: true });
check("serialize → parse is the identity", eq(parseCalendar(serializeCalendar(edited), TERM_WS2026, exams, cfg), edited) && eq(parseCalendar(serializeCalendar(full), TERM_WS2026, exams, cfg), full));
const stored = parseCalendar(JSON.stringify({
  v: 1, weekdayMinutes: [30, 30, 30, 30, 30, 30, 999], offDays: ["2026-11-11", "2026-02-30", 7, "2026-11-11"], sick: { from: "2026-11-20", to: "2026-11-01" },
  periods: [{ id: "exams", label: "x", from: "junk", to: "junk", weekdayMinutes: [1, 1, 1, 1, 1, 1, 1] },
    { id: "january", label: "Januar", from: "2027-01-04", to: "2027-01-17", weekdayMinutes: [75, 75, 75, 75, 75, 45, 0], proposed: true },
    { id: "blockwoche", label: "Blockwoche Statistik", from: "2027-01-11", to: "2027-01-15", weekdayMinutes: [180, 180, 180, 180, 180, 0, 0] },
    { id: "kaputt", from: "2026-11-16", to: "2026-11-20", weekdayMinutes: [1, 2] }],
  acceptedProposals: ["january"], intakeCap: 999,
}), TERM_WS2026, exams, cfg);
check("parse keeps his choices: week clamped, off days cleaned, reversed sick range dropped; a stored proposal and its acceptance are gone",
  eq(stored.weekdayMinutes, [30, 30, 30, 30, 30, 30, 240]) && eq(stored.offDays, ["2026-11-11"]) && stored.sick === null && stored.intakeCap === 30 &&
  !period(stored, "january") && !("acceptedProposals" in stored) && B("2027-01-05", stored) === 30);
check("…derived periods rebuilt over his week, his own kept (later start wins), a broken one dropped",
  eq(period(stored, "xmas")?.weekdayMinutes, [30, 30, 30, 30, 30, 30, 120]) && period(stored, "exams")?.from === "2027-02-05" &&
  eq(period(stored, "exams")?.weekdayMinutes, [240, 240, 240, 240, 240, 240, 240]) && period(stored, "blockwoche")?.label === "Blockwoche Statistik" &&
  !period(stored, "kaputt") && B("2027-01-12", stored) === 180 && B("2027-02-10", stored) === 240);
const moved = parseCalendar(serializeCalendar(full), TERM_WS2026, [D("2027-02-22")], cfg);
check("a moved exam moves exam time on the next read", period(moved, "exams")?.to === "2027-02-22" && budgetFor(D("2027-02-24"), moved, new Set([D("2027-02-22")])) === 120);
const patched = patch(full, { weekdays: [300, -5, 59.6, 60, 60, 45, 0] });
check("weekday patch: clamped, rounded, derived periods follow (Christmas ≤ 120, exam time ≥ 240); malformed ignored; input kept",
  eq(patched.weekdayMinutes, [240, 0, 60, 60, 60, 45, 0]) && eq(period(patched, "xmas")?.weekdayMinutes, [120, 0, 60, 60, 60, 45, 0]) &&
  eq(period(patched, "exams")?.weekdayMinutes, [240, 240, 240, 240, 240, 240, 240]) &&
  eq(patch(full, { weekdays: [60, 60] }).weekdayMinutes, full.weekdayMinutes) && eq(full.weekdayMinutes, [120, 120, 120, 120, 120, 120, 60]));
const offToday = patch(full, { offToday: true });
check("„Heute frei nehmen“: today 0 minutes, and back; kernCap is not a calendar field",
  offToday.offDays.includes(isoOfDay(MON)) && budgetFor(MON, offToday, ES) === 0 && budgetFor(MON, full, ES) === 120 &&
  budgetFor(MON, patch(offToday, { offToday: false }), ES) === 120 &&
  eq(patch(full, { kernCap: 3 }), full));

// §8 the exam snap (`memory.examSnapDays`: 2 [P3b], 0 = decision 20): a floor of the derived day only [P3c]
console.log("exam snap");
{
  const SN = M, OFF = { ...M, examSnapDays: 0 }, u = { ...newState("fact", "T1"), phase: "review" as const, stability: 10, lastReviewDay: 80 };
  const grow = (examDay: number | null, p: ConceptPolicy["memory"] = SN) =>
    decideMemory(u, { day: 90, correct: true, confidence: "sure", source: "code_recall", closed: false, sessionCorrect: 1, context: "spaced", examDay }, 0.95, p);
  const g = grow(103), s = g.next;
  check("decideMemory never snaps: S 25 at 0.95 → gap 12, ladder day 102 = E−1, no floor; the same off or without an exam",
    g.gapDays === 12 && s.ladderDay === 102 && g.floorDay === null && eq(g, grow(103, OFF)) && eq(s, grow(null).next));
  // R(103) = 0.9^(13/25) = 0.947: ≥ 0.95 − 0.03, < 0.95
  const snap = (x: Partial<MemoryState>, p: ConceptPolicy["memory"] = SN) => examSnapDay({ ...s, ...x }, 103, 0.95, p);
  check("the snap: a high unit in review, ladder day in [E−2, E), R(E) ≥ target − 0.03 → due from E + 1",
    snap({}) === 104 && snap({ ladderDay: 101 }) === 104 && snap({ kind: "core", tier: "T2" }) === 104 && snap({ ladderDay: 100 }) === null && snap({ ladderDay: 103 }) === null);
  check("never a T2, sweep-only, relearn or learning unit, under target − margin, or with the snap off",
    [snap({ tier: "T2" }), snap({ sweepOnly: true }), snap({ phase: "relearn" }), snap({ phase: "learning" }), snap({}, { ...SN, examSnapMargin: 0 }), snap({}, OFF)].every((x) => x === null));
  const all = () => true;
  const next = (E: number | null, study: (d: number) => boolean = all) =>
    deriveNextDay({ ladderDay: 102, lastReviewDay: 90, windowDay: null, windowDone: false, pullDay: null, pullDone: false, floorDay: derivedFloorDay(s, E, 0.95, SN) }, study);
  const plain = deriveNextDay({ ladderDay: 102, lastReviewDay: 90, windowDay: null, windowDone: false, pullDay: null, pullDone: false }, all);
  check("derived: due E + 1 (else the next study day); the ladder day stays 102", next(103) === 104 && next(103, (d) => d !== 104) === 105 && s.ladderDay === 102);
  check("exam deleted: the masked ladder day exactly (root rule 4)", next(null) === plain && plain === 102);
  check("exam moved: out of the band → the ladder day (E 110); into it → the new E + 1 (E 104); back → 104", next(110) === 102 && next(104) === 105 && next(103) === 104);
  const sw = { ...s, sweepOnly: true };
  check("derivedFloorDay: a sweep-only unit keeps its sweep floor, never the snap",
    derivedFloorDay({ ...sw, ladderDay: 110 }, 103, 0.95, SN) === 104 && derivedFloorDay(sw, 103, 0.95, SN) === null);
}

// §9 a set is one memory row [P9c]: the members its answer must hit, a partial answer a miss
console.log("set recall");
{
  const from = M.setMissAllowedFrom;
  check("setHitsNeeded: every member below memory.setMissAllowedFrom (5) unordered members, one fewer from it on",
    from === 5 && setHitsNeeded(2, false) === 2 && setHitsNeeded(4, false) === 4 && setHitsNeeded(5, false) === 4 && setHitsNeeded(12, false) === 11);
  check("…an ordered set always every member (the one miss never hides a step's place); 0 and 1 members need themselves",
    setHitsNeeded(5, true) === 5 && setHitsNeeded(12, true) === 12 && setHitsNeeded(0, false) === 0 && setHitsNeeded(1, false) === 1);
  check("…the policy slice decides: 99 (variant „C·strict“) asks every member, 3 allows the miss from 3",
    setHitsNeeded(6, false, { setMissAllowedFrom: 99 }) === 6 && setHitsNeeded(3, false, { setMissAllowedFrom: 3 }) === 2 && setHitsNeeded(2, false, { setMissAllowedFrom: 3 }) === 2);
  const set = { ...newState("set", "T1"), phase: "review" as const, stability: 12, reps: 3, lastReviewDay: 80 };
  const partial = decideMemory(set, { day: 92, correct: false, confidence: "unsure", source: "code_recall", closed: false, sessionCorrect: 0, context: "spaced", form: "set" }, 0.9, M);
  check("a partial list answer is a miss: a lapse of the set row (S × lapseKeep, lapses + 1, relearn tomorrow), no kept interval",
    partial.outcome === "lapse" && partial.next.stability === 3 && partial.next.lapses === 1 && partial.next.phase === "relearn" && partial.gapDays === 1);
  check("…and a set's intake needs the tier's criterion like a fact's (no set criterion of its own)",
    intakeCriterionFor({ kind: "set", tier: "T1", sweepOnly: false }, M) === M.intakeCriterion.T1 && intakeCriterionFor({ kind: "set", tier: "T2", sweepOnly: false }, M) === M.intakeCriterion.T2);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptmemory checks passed");
