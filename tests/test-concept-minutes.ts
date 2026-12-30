// @suite conceptminutes
/**
 * Konzept-Lernen team engine — the minute planner, Runden and projection (book §5.4.5–§5.4.6),
 * `npm run test:conceptminutes`. Pure, offline, statistics modules only (root rule 12). Pins:
 * minutes per form; priority bands; conservation (planned ∪ dropped = candidates); mandatory
 * items and a day off; the eve; breadth order and intake round-robin; intake cap 30; depth
 * floor 20 %; least slack and `deep_start`; module floors near exams and the next exam's cap;
 * drop order T3 sweeps → T2 reviews → T1; integration on Saturdays; first Runde live-only;
 * chronic debt → sweep-only; Runden; exam-day projection and its calibration; authoring demand;
 * budget proposal. The worked examples run on P3c's planner numbers (`P`); §19 pins what the
 * P3d defaults change (intake 40, depth floor 30 %, lanes 40/45/15, Saturday integration first).
 */
import { dayOfIso, isoOfDay, weekdayOf } from "../src/lib/concepts/concept-calendar";
import {
  FIRST_DEEP_FRESH_STUDY_DAYS, chronicDebt, droppedWhatOf, estimateMinutes, expectedMinutes, minutesKeyOf, planPriority, planStudyDay,
  type MinutePlan, type PlanInput, type PlanItem,
} from "../src/lib/concepts/concept-minutes";
import { newState, type MemoryState } from "../src/lib/concepts/concept-memory";
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import {
  EXPECTED_14D_MINUTES, authoringDemand, budgetProposal, calibrationFactor, groupIntoRounds, pairKeyOf, pairPartnerOf, projectModuleRecall, uploadLoadForecast,
  type CalibrationReview,
} from "../src/lib/concepts/concept-rounds";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

/** The worked examples' planner: P3c's intake 30, depth floor 0.2, lanes 45/35/20, integration
 *  ≤ 15 minutes last in the format lane; the P3d defaults (`D`) are pinned in §19. */
const D = CONCEPT_POLICY.planner;
const P: ConceptPolicy["planner"] = { ...D, intakeCap: 30, depthFloor: 0.2, laneShares: { breadth: 0.45, depth: 0.35, format: 0.2 }, integrationSatMinutes: 15, integrationFirst: false };
const TODAY = dayOfIso("2026-11-18"); // a Wednesday
let seq = 0;
function item(o: Partial<PlanItem> = {}): PlanItem {
  seq++;
  const n = String(seq).padStart(4, "0");
  return {
    key: `k${n}`, kind: "review", lane: "breadth", unitKind: "fact", unitId: `f${n}`, conceptId: `c${n}`, lectureId: "L1",
    semester: 1, subjectMain: "M1 Statistik I", moduleCode: "M1", lectureOrder: 1, tier: "T1", kern: false, pairKey: null, minutes: 1, dueDay: TODAY,
    predictedRecall: 0.88, target: 0.9, examInDays: null, dormant: false, leech: false, highConfidenceError: false, mandatory: false,
    form: "reverse", depth: null, nonPromoting: false, examFormat: false, slack: null, intakeDay: null, overdueStudyDays: 0, hasItem: true, ...o,
  };
}
const many = (n: number, o: Partial<PlanItem>) => Array.from({ length: n }, () => item(o));
const M3 = { subjectMain: "M3 Methodenlehre", moduleCode: "M3", lectureId: "L3", lectureOrder: 3 };
const M5 = { subjectMain: "M5 Statistik II", moduleCode: "M5", lectureId: "L5", lectureOrder: 5 };
const deep = (o: Partial<PlanItem> = {}) => item({ kind: "deep", lane: "depth", unitKind: "core", kern: true, form: "contrast", depth: 2, minutes: 2, slack: 5, ...o });
function plan(candidates: PlanItem[], o: Partial<PlanInput> = {}): MinutePlan {
  return planStudyDay({ today: TODAY, budget: 60, minutesDone: 0, firstRunde: false, candidates, examDayByModule: new Map(), eveModules: new Set(), policy: P, ...o });
}
const keysOf = (xs: readonly { key: string }[]) => xs.map((x) => x.key).sort();
const has = (xs: readonly { key: string }[], i: PlanItem) => xs.some((x) => x.key === i.key);
const reasonOf = (pl: MinutePlan, i: PlanItem) => pl.dropped.find((d) => d.key === i.key)?.reason ?? null;
const minutesOf = (xs: readonly PlanItem[], f: (i: PlanItem) => boolean) => xs.filter(f).reduce((s, i) => s + i.minutes, 0);
function conserved(pl: MinutePlan, cands: readonly PlanItem[]): boolean {
  const all = [...pl.planned.map((x) => x.key), ...pl.dropped.map((x) => x.key)].sort();
  return eq(all, keysOf(cands));
}

// 1. minutes per form
console.log("minutes per form");
const prior = CONCEPT_POLICY.minutesPrior;
check("prior without measurements", estimateMinutes("forward", {}, prior) === 0.5 && estimateMinutes("deep_3", {}, prior) === 2.75);
check("a median replaces the prior only from 10 samples", estimateMinutes("forward", { forward: { median: 0.9, n: 9 } }, prior) === 0.5 && estimateMinutes("forward", { forward: { median: 0.9, n: 10 } }, prior) === 0.9);
check("a median is clamped to [0.5 ×, 3 ×] the prior",
  estimateMinutes("reverse", { reverse: { median: 0.05, n: 30 } }, prior) === 0.125 && estimateMinutes("reverse", { reverse: { median: 5, n: 30 } }, prior) === 0.75);
let threw = false;
try { estimateMinutes("mock", {}, prior); } catch { threw = true; }
check("a key without a prior throws", threw);
check("minutesKeyOf: intake by tier, set; quick forms; deep by depth; chain; route; stage; mock none",
  minutesKeyOf({ kind: "intake", form: "reverse", tier: "T1", unitKind: "fact", depth: null }) === "intake_T1" &&
  minutesKeyOf({ kind: "intake", form: "reverse", tier: "T2", unitKind: "fact", depth: null }) === "intake_T2" &&
  minutesKeyOf({ kind: "intake", form: "set", tier: "T1", unitKind: "set", depth: null }) === "intake_set" &&
  minutesKeyOf({ kind: "review", form: "statement", tier: "T2", unitKind: "fact", depth: null }) === "statement" &&
  minutesKeyOf({ kind: "review", form: "discrimination", tier: "T2", unitKind: "fact", depth: null }) === "closed" &&
  minutesKeyOf({ kind: "deep", form: "vignette", tier: "T1", unitKind: "core", depth: 3 }) === "deep_3" &&
  minutesKeyOf({ kind: "deep", form: "chain", tier: "T1", unitKind: "core", depth: 2 }) === "chain" &&
  minutesKeyOf({ kind: "route", form: "worked_contrast", tier: "T1", unitKind: "core", depth: 2 }) === "route" &&
  minutesKeyOf({ kind: "procedure", form: "stage_item", tier: "T1", unitKind: "procedure", depth: null, stage: 2 }) === "stage_2" &&
  minutesKeyOf({ kind: "mock", form: "deep", tier: "T1", unitKind: null, depth: null }) === null);
check("expected cost: review × (2 − R), deep + (1 − pPass) × 0.75, intake as is",
  near(expectedMinutes(0.5, "review", 0.8), 0.6) && near(expectedMinutes(2, "deep", 0.9, 0.6), 2.3) && expectedMinutes(0.9, "intake", 0) === 0.9);

// 2. priority bands
console.log("priority");
const band = (o: Partial<PlanItem>, demoted = false) => planPriority(item(o), demoted, P)[0];
check("relearn, route and confident errors 0", band({ kind: "relearn" }) === 0 && band({ kind: "route" }) === 0 && band({ highConfidenceError: true }) === 0);
check("exam-near 1 (window, or exam ≤ 21 days), weak 2, Kern 3, other 4, demoted 6",
  band({ kind: "window", examInDays: 9 }) === 1 && band({ examInDays: 21 }) === 1 && band({ examInDays: 22 }) === 4 &&
  band({ predictedRecall: 0.7, target: 0.9 }) === 2 && band({ leech: true }) === 2 && band({ kern: true }) === 3 && band({}) === 4 &&
  band({ dormant: true }, true) === 6 && band({ kind: "relearn", dormant: true }, true) === 0);
check("exam-near: fewer days first", planPriority(item({ examInDays: 4 }), false, P)[1] < planPriority(item({ examInDays: 12 }), false, P)[1]);

// 3. conservation over random days
console.log("conservation");
let rnd = 0x9e3779b9;
const rand = () => { rnd = (Math.imul(rnd ^ (rnd >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return rnd / 0x100000000; };
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
let conservedAll = true, onceAll = true, mandatoryAll = true, whatAll = true;
for (let run = 0; run < 60; run++) {
  const cands: PlanItem[] = [];
  const count = 5 + Math.floor(rand() * 80);
  for (let j = 0; j < count; j++) {
    const kind = pick(["intake", "review", "relearn", "window", "sweep", "core_recall", "deep", "route", "maintenance", "procedure", "integration", "long_answer"] as const);
    const lane = kind === "deep" || kind === "route" || kind === "maintenance" ? "depth" : kind === "procedure" || kind === "integration" || kind === "long_answer" ? "format" : "breadth";
    const mod = pick([{}, M3, M5]);
    cands.push(item({
      ...mod, kind, lane, tier: pick(["T1", "T2", "T3"] as const), minutes: Math.round(rand() * 40) / 10, depth: lane === "depth" ? 1 + Math.floor(rand() * 4) : null,
      intakeDay: kind === "intake" || (kind === "deep" && rand() < 0.3) ? TODAY - Math.floor(rand() * 4) : null, slack: lane === "depth" ? Math.floor(rand() * 20) : null,
      examInDays: rand() < 0.3 ? Math.floor(rand() * 30) : null, hasItem: rand() < 0.8, overdueStudyDays: Math.floor(rand() * 5),
    }));
  }
  const exams = new Map<string, number>([["M3", TODAY + 1 + Math.floor(rand() * 25)]]);
  const pl = plan(cands, { budget: Math.floor(rand() * 120), minutesDone: Math.floor(rand() * 30), firstRunde: rand() < 0.5, examDayByModule: exams, introducedToday: Math.floor(rand() * 10) });
  conservedAll &&= conserved(pl, cands);
  onceAll &&= new Set(pl.planned.map((x) => x.key)).size === pl.planned.length && new Set(pl.dropped.map((x) => x.key)).size === pl.dropped.length;
  whatAll &&= pl.dropped.every((d) => d.what === droppedWhatOf(cands.find((c) => c.key === d.key)!, d.reason));
  if (pl.budget > 0) mandatoryAll &&= cands.filter((c) => c.kind === "relearn" && c.moduleCode !== "M3" && c.hasItem).every((c) => has(pl.planned, c));
}
check("every candidate is planned or dropped (60 random days)", conservedAll);
check("never twice", onceAll);
check("relearn items are always planned on a study day", mandatoryAll);
check("every dropped entry carries its day-view wording", whatAll);

// 4. mandatory items, a day off
console.log("mandatory");
{
  const relearn = many(3, { kind: "relearn", minutes: 2 });
  const winNear = item({ kind: "window", examInDays: 3, minutes: 1 });
  const winFar = item({ kind: "window", examInDays: 5, minutes: 1 });
  const mock = item({ kind: "mock", lane: "format", unitKind: null, unitId: null, minutes: 60, form: "deep" });
  const cands = [...relearn, winNear, winFar, mock];
  const pl = plan(cands, { budget: 10, minutesDone: 8, examDayByModule: new Map([["M1", TODAY + 3]]) });
  check("relearn, the window ≤ 3 days out and today's mock are planned past the budget", [...relearn, winNear, mock].every((i) => has(pl.planned, i)));
  check("overBudget = mandatory − B", pl.overBudget === 6 + 1 + 60 - 2);
  check("a window item further out waits", reasonOf(pl, winFar) === "budget");
  check("planned mandatory items come back flagged", pl.planned.filter((x) => x.mandatory).length === 5);
  const off = plan(cands, { budget: 0 });
  check("a day off (budget 0) plans nothing but today's mock, whose minutes show over budget",
    eq(keysOf(off.planned), [mock.key]) && off.dropped.length === cands.length - 1 && off.dropped.every((d) => d.reason === "budget") && off.overBudget === 60);
  check("…nothing at all without a mock", plan([...relearn, winNear], { budget: 0 }).planned.length === 0);
  const eveMock = plan([mock, ...relearn, item({ minutes: 1 })], { budget: 40, examDayByModule: new Map([["M1", TODAY + 1]]) });
  check("a mock he moved to his module's eve stays planned", has(eveMock.planned, mock) && eveMock.dropped.every((d) => d.reason === "eve"));
  let threw = false;
  try { droppedWhatOf(mock, "budget"); } catch { threw = true; }
  check("a mock is never worded as a dropped review", threw);
}

// 5. the eve
console.log("eve");
{
  const relearn = many(20, { kind: "relearn", minutes: 2 });
  const rev = many(5, { minutes: 1 });
  const other = many(5, { ...M5, minutes: 1 });
  const pl = plan([...relearn, ...rev, ...other], { examDayByModule: new Map([["M1", TODAY + 1]]) });
  check("E−1: the module keeps only relearn items, ≤ 30 minutes", minutesOf(pl.planned, (i) => i.moduleCode === "M1") === 30 && pl.planned.filter((i) => i.moduleCode === "M1").every((i) => i.kind === "relearn"));
  check("the rest of the module drops as eve", pl.dropped.filter((d) => d.moduleCode === "M1").length === 10 && pl.dropped.filter((d) => d.moduleCode === "M1").every((d) => d.reason === "eve"));
  check("other modules are untouched", other.every((i) => has(pl.planned, i)));
  const viaSet = plan([...relearn, ...rev], { eveModules: new Set(["M1"]) });
  check("eveModules marks the eve too", rev.every((i) => reasonOf(viaSet, i) === "eve"));
}

// 6. breadth order and intake round-robin (K-L2)
console.log("breadth order");
{
  const g0 = [item({ tier: "T2", highConfidenceError: true })];
  const g1 = many(3, { tier: "T1" });
  const g2 = many(3, { kind: "intake", tier: "T1", intakeDay: TODAY - 1 });
  const g3 = many(3, { tier: "T2" });
  const g4 = many(3, { kind: "intake", tier: "T2", intakeDay: TODAY - 1 });
  const g5 = many(3, { kind: "sweep", tier: "T3", form: "reverse" });
  const cands = [...g5, ...g4, ...g3, ...g2, ...g1, ...g0];
  const at = (b: number) => plan(cands, { budget: b });
  check("7 minutes: confident error, T1 reviews, T1 intake", eq(keysOf(at(7).planned), keysOf([...g0, ...g1, ...g2])));
  check("10 minutes: + T2 reviews", eq(keysOf(at(10).planned), keysOf([...g0, ...g1, ...g2, ...g3])));
  check("13 minutes: + T2 intake; T3 sweeps last", eq(keysOf(at(13).planned), keysOf([...g0, ...g1, ...g2, ...g3, ...g4])) && g5.every((i) => reasonOf(at(13), i) === "budget"));
  check("16 minutes: everything", at(16).dropped.length === 0);
  const a = many(3, { kind: "intake", tier: "T1", intakeDay: TODAY - 1 });
  const b = many(3, { ...M3, kind: "intake", tier: "T1", intakeDay: TODAY - 1 });
  const old = item({ ...M3, kind: "intake", tier: "T1", intakeDay: TODAY - 4 });
  const rr = plan([...a, ...b, old], { budget: 4 });
  check("older intake day first", has(rr.planned, old));
  check("modules alternate within an intake day", rr.planned.filter((i) => i.moduleCode === "M1").length === 2 && rr.planned.filter((i) => i.moduleCode === "M3").length === 2);
}

// 7. intake cap 30
console.log("intake cap");
{
  const facts = many(40, { kind: "intake", tier: "T1", intakeDay: TODAY - 1, minutes: 0.9 });
  const pl = plan(facts, { budget: 240 });
  check("at most 30 intake units a day", pl.planned.length === 30 && pl.intake.introduced === 30 && pl.intake.cap === 30);
  check("the rest is intake debt, reason intake_cap", pl.dropped.every((d) => d.reason === "intake_cap" && d.what === "intake") && pl.intake.debtByModule.get("M1") === 10);
  const sets = many(20, { kind: "intake", tier: "T1", unitKind: "set", intakeDay: TODAY - 1, form: "set", minutes: 1.5 });
  check("a set counts 2", plan(sets, { budget: 240 }).planned.length === 15);
  check("intake already introduced today counts", plan(facts, { budget: 240, introducedToday: 25 }).planned.length === 5);
  check("a varied cap is honoured", plan(facts, { budget: 240, policy: { ...P, intakeCap: 12 } }).planned.length === 12);
}

// 8. depth floor 20 %, least slack, deep_start (K-L5)
console.log("depth lane");
{
  const breadth = many(100, { tier: "T1" });
  const deeps = many(20, {}).map(() => deep());
  const skewed: ConceptPolicy["planner"] = { ...P, laneShares: { breadth: 0.9, depth: 0.05, format: 0.05 } };
  const pl = plan([...breadth, ...deeps], { budget: 60, policy: skewed });
  check("depth keeps ≥ 20 % of R even with a 5 % share", minutesOf(pl.planned, (i) => i.lane === "depth") === 12, `depth ${minutesOf(pl.planned, (i) => i.lane === "depth")}`);
  check("the minutes are all used", minutesOf(pl.planned, () => true) === 60);
  const dflt = plan([...breadth, ...deeps], { budget: 60 });
  check("P3c shares, no format demand: its share flows to breadth and depth by 45 : 35 (26.25 → 26 in 2-minute items)",
    minutesOf(dflt.planned, (i) => i.lane === "depth") === 26 && minutesOf(dflt.planned, (i) => i.lane === "breadth") === 34);
  const small = plan([...breadth, deep()], { budget: 60, policy: skewed });
  check("the floor never asks for more than the depth demand", minutesOf(small.planned, (i) => i.lane === "depth") === 2 && minutesOf(small.planned, () => true) === 60);

  const tight = deep({ slack: 1 }), loose = deep({ slack: 9 });
  const fresh = deep({ depth: 1, form: "explain", intakeDay: TODAY - 1, overdueStudyDays: 0, slack: 0 });
  const two = plan([fresh, loose, tight], { budget: 2 });
  check("least slack first among started Kern", has(two.planned, tight) && reasonOf(two, loose) === "budget");
  check("a fresh first deep item waits behind started Kern: deep_start",
    reasonOf(two, fresh) === "deep_start" && two.dropped.find((d) => d.key === fresh.key)?.what === "deep_start");
  const four = plan([fresh, loose, tight], { budget: 4 });
  check("…and starts once started Kern are served", has(four.planned, tight) && has(four.planned, loose) && reasonOf(four, fresh) === "deep_start");
  const stale = deep({ depth: 1, form: "explain", intakeDay: TODAY - 6, overdueStudyDays: FIRST_DEEP_FRESH_STUDY_DAYS, slack: 0 });
  check("a first deep item waiting > 2 study days competes by slack", has(plan([stale, tight], { budget: 2 }).planned, stale));
  const deeper = deep({ slack: 1, depth: 3 });
  check("ties: deeper progress first", has(plan([tight, deeper], { budget: 2 }).planned, deeper));
  const route = item({ kind: "route", lane: "depth", unitKind: "core", depth: 2, form: "worked_contrast", minutes: 2.5 });
  check("route items lead the depth lane (band 0) ahead of least slack", has(plan([tight, route], { budget: 3 }).planned, route));
}

// 9. module floors near exams and the next exam's cap (K-L4)
console.log("module floors");
{
  const a = many(20, { ...M3, tier: "T2" });
  const b = many(100, { ...M5, tier: "T1" });
  const exams = new Map([["M3", TODAY + 10]]);
  const pl = plan([...a, ...b], { budget: 50, examDayByModule: exams });
  check("a module with an exam in 10 days keeps its 10 % floor against higher-ranked breadth",
    minutesOf(pl.planned, (i) => i.moduleCode === "M3") === 5 && eq(pl.floors, [{ moduleCode: "M3", floor: 5, cap: null, used: 5 }]));
  check("without the exam it would get nothing", minutesOf(plan([...a, ...b], { budget: 50 }).planned, (i) => i.moduleCode === "M3") === 0);
  const ten = Array.from({ length: 10 }, (_, j) => many(10, { subjectMain: `M${10 + j} Statistik`, moduleCode: `M${10 + j}`, lectureId: `L${10 + j}` })).flat();
  const tenExams = new Map(Array.from({ length: 10 }, (_, j) => [`M${10 + j}`, TODAY + 8 + j] as [string, number]));
  const scaled = plan(ten, { budget: 100, examDayByModule: tenExams });
  check("floors together ≤ 80 % of R (scaled)", scaled.floors.length === 10 && scaled.floors.every((f) => near(f.floor, 8)));

  const soon = many(100, { ...M3, tier: "T1" });
  const later = many(3, { ...M5, tier: "T2" });
  const free = many(100, { subjectMain: "M8 Diagnostik", moduleCode: "M8", lectureId: "L8", tier: "T2" });
  const capExams = new Map([["M3", TODAY + 5], ["M5", TODAY + 15]]);
  const capped = plan([...soon, ...later, ...free], { budget: 60, examDayByModule: capExams });
  check("the next exam's module takes ≤ 50 % of R in its last 7 days", minutesOf(capped.planned, (i) => i.moduleCode === "M3") === 30 && capped.floors.find((f) => f.moduleCode === "M3")?.cap === 30);
  check("the other near module keeps its floor, the rest goes elsewhere", later.every((i) => has(capped.planned, i)) && minutesOf(capped.planned, (i) => i.moduleCode === "M8") === 27);
  const onlyTwo = plan([...soon, ...later], { budget: 60, examDayByModule: capExams });
  check("the cap is released when nothing else is left (no idle minutes)", minutesOf(onlyTwo.planned, () => true) === 60);
  const lone = plan([...soon, ...free], { budget: 60, examDayByModule: new Map([["M3", TODAY + 5]]) });
  check("the cap holds with a single near module too (K-L4): ≤ 50 % against other modules' reviews",
    lone.floors.find((f) => f.moduleCode === "M3")?.cap === 30 && minutesOf(lone.planned, (i) => i.moduleCode === "M3") === 30 && minutesOf(lone.planned, () => true) === 60);
  const alone = plan(soon, { budget: 60, examDayByModule: new Map([["M3", TODAY + 5]]) });
  check("…and is released when the module is all there is", alone.floors[0].cap === 30 && minutesOf(alone.planned, () => true) === 60);
  check("no cap before the last 7 days", plan([...soon, ...free], { budget: 60, examDayByModule: new Map([["M3", TODAY + 8]]) }).floors[0].cap === null);
}

// 10. drop order across lanes (O20)
console.log("drop order");
{
  const t1 = many(10, { tier: "T1" }), t2 = many(10, { tier: "T2" }), t3 = many(10, { kind: "sweep", tier: "T3" });
  const d = Array.from({ length: 5 }, () => deep());
  const cands = [...t1, ...t2, ...t3, ...d];
  let orderOk = true, floorOk = true, used = true;
  for (let b = 40; b >= 2; b--) {
    const pl = plan(cands, { budget: b });
    const dropped = (xs: PlanItem[]) => xs.some((i) => !has(pl.planned, i));
    const all = (xs: PlanItem[]) => xs.every((i) => !has(pl.planned, i));
    if (dropped(t1)) orderOk &&= all(t2) && all(t3);
    if (dropped(t2)) orderOk &&= all(t3);
    floorOk &&= minutesOf(pl.planned, (i) => i.lane === "depth") >= Math.min(10, 0.2 * b) - 2;
    used &&= minutesOf(pl.planned, () => true) >= Math.min(40, b) - 1;
  }
  check("T3 sweeps drop first, then T2 reviews, then T1 (every budget 40 … 2)", orderOk);
  const tight = plan(cands, { budget: 12 });
  check("a dropped sweep is worded as a pre-exam review, never as T2 reviews",
    t3.every((i) => tight.dropped.find((x) => x.key === i.key)?.what === "sweeps") && t2.some((i) => tight.dropped.find((x) => x.key === i.key)?.what === "reviews_t2"));
  check("depth never falls below its floor", floorOk);
  check("the budget is used up to the last minute", used);
}

// 11. integration on Saturdays only
console.log("integration");
{
  const sat = TODAY + ((5 - weekdayOf(TODAY) + 7) % 7);
  const integ = many(3, { kind: "integration", lane: "format", unitKind: null, unitId: null, minutes: 8, form: "deep" });
  const onSat = plan(integ, { today: sat, budget: 120 });
  check("Saturday: ≤ 15 minutes of integration", onSat.planned.length === 1 && onSat.dropped.every((x) => x.reason === "lane" && x.what === "integration"));
  check("a weekday: none (lane)", plan(integ, { budget: 120 }).dropped.filter((x) => x.reason === "lane").length === 3);
}

// 12. first Runde: live items only (K-U3)
console.log("first Runde");
{
  const small = many(5, { minutes: 1 });
  const smallPending = many(3, { minutes: 1, hasItem: false });
  const big = many(20, { ...M3, minutes: 1 });
  const bigPending = many(5, { ...M3, minutes: 1, hasItem: false });
  const cands = [...small, ...smallPending, ...big, ...bigPending];
  const first = plan(cands, { budget: 60, firstRunde: true });
  check("a module with one Runde: items still being written drop as no_item", smallPending.every((i) => reasonOf(first, i) === "no_item" && first.dropped.find((d) => d.key === i.key)?.what === "no_item"));
  check("a module with ≥ 2 Runden keeps them for a later Runde", bigPending.every((i) => has(first.planned, i)));
  const rounds = groupIntoRounds(first.planned, isoOfDay(TODAY), P);
  const m3 = rounds.filter((r) => r.moduleCode === "M3");
  check("…never in the module's first Runde", m3.length >= 2 && m3[0].items.every((i) => i.hasItem) && bigPending.every((i) => m3.slice(1).some((r) => r.items.some((x) => x.key === i.key))));
  check("later in the day every slot may be planned", smallPending.every((i) => has(plan(cands, { budget: 60 }).planned, i)));
  const freed = plan([...many(2, { minutes: 1 }), ...many(10, { minutes: 1, hasItem: false }), ...many(10, { ...M5, minutes: 1 })], { budget: 12, firstRunde: true });
  check("minutes freed by no_item go to live items", minutesOf(freed.planned, () => true) === 12 && freed.planned.every((i) => i.hasItem));
}

// 13. chronic debt → sweep-only (K-L3)
console.log("chronic debt");
{
  const u = (unitId: string, tier: "T1" | "T2" | "T3", overdueStudyDays: number, introduced: boolean, intakeDay: number | null = null) => ({ unitId, tier, overdueStudyDays, introduced, intakeDay });
  const ids = chronicDebt([
    u("a", "T2", 7, true), u("b", "T2", 6, true), u("c", "T1", 30, true), u("d", "T3", 30, true),
    u("e", "T2", 7, false, TODAY - 9), u("f", "T2", 6, false, TODAY - 8), u("g", "T2", 9, false, TODAY + 1), u("h", "T2", 8, false, null),
  ], TODAY, P);
  check("T2 overdue ≥ 7 study days and T2 intake ≥ 7 study days late become sweep-only; T1/T3 never", eq(ids, ["a", "e"]), ids.join(","));
  check("varied policy", eq(chronicDebt([u("a", "T2", 5, true)], TODAY, { ...P, chronicOverdueStudyDays: 5 }), ["a"]));
}

// 14. Runden (§5.4.6)
console.log("Runden");
{
  const iso = isoOfDay(TODAY);
  const relearn = item({ kind: "relearn", minutes: 1 });
  const rest = many(24, { minutes: 1, lectureId: "L1" }).map((x, j) => ({ ...x, lectureId: j % 2 ? "L1" : "L2" }));
  const r1 = groupIntoRounds([...rest, relearn], iso, P);
  check("n = round(minutes / 11): 25 minutes → 2 Runden", r1.length === 2);
  check("key <semester>|<subjectMain>#<n>@<yyyy-mm-dd>", r1.map((r) => r.key).sort().join(" ") === `1|M1 Statistik I#1@${iso} 1|M1 Statistik I#2@${iso}`);
  check("relearn in the first Runde", r1.find((r) => r.key.includes("#1@"))!.items.some((i) => i.key === relearn.key));
  const again = groupIntoRounds([...rest, relearn], iso, P, new Set([`1|M1 Statistik I#1@${iso}`, `1|M1 Statistik I#3@${iso}`]));
  check("a re-plan skips the keys of Runden already started today", again.map((r) => r.key).sort().join(" ") === `1|M1 Statistik I#2@${iso} 1|M1 Statistik I#4@${iso}`);
  check("every item in exactly one Runde, minutes summed", eq(r1.flatMap((r) => r.items.map((i) => i.key)).sort(), keysOf([...rest, relearn])) && r1.reduce((s, r) => s + r.minutes, 0) === 25);
  const blocked = [...many(3, { minutes: 1, lectureId: "L1" }), ...many(3, { minutes: 1, lectureId: "L2" })];
  check("lectures interleave inside a Runde", eq(groupIntoRounds(blocked, iso, P)[0].items.map((i) => i.lectureId), ["L1", "L2", "L1", "L2", "L1", "L2"]));
  const deeps = Array.from({ length: 5 }, () => deep({ minutes: 2 }));
  const r2 = groupIntoRounds([...deeps, ...many(12, { minutes: 1 })], iso, P);
  check("≤ 2 deep items per Runde (5 deep items → 3 Runden)", r2.length === 3 && r2.every((r) => r.items.filter((i) => i.depth !== null).length <= 2));
  const pk = pairKeyOf("cA", "cB");
  const pa = item({ pairKey: pk, conceptId: "cA" }), pb = item({ pairKey: pk, conceptId: "cB" });
  const r3 = groupIntoRounds([pa, ...many(20, { minutes: 1 }), pb], iso, P);
  check("a confusable pair shares one Runde", r3.some((r) => r.items.some((i) => i.key === pa.key) && r.items.some((i) => i.key === pb.key)));
  const unit = many(2, { unitId: "fSame", unitKind: "fact" });
  const r4 = groupIntoRounds([unit[0], unit[1], item({ minutes: 1 }), item({ minutes: 1 })], iso, P);
  check("two items of one unit are never adjacent", r4[0].items.every((it, j) => j === 0 || !(it.unitId === "fSame" && r4[0].items[j - 1].unitId === "fSame")));
  const x = item({ ...M3, minutes: 5 }), y = item({ minutes: 5 });
  check("Runden come back by their best priority", groupIntoRounds([x, y], iso, P)[0].moduleCode === "M3");
  const mock = item({ ...M3, kind: "mock", lane: "format", unitKind: null, unitId: null, minutes: 60, form: "deep", mandatory: true });
  const r5 = groupIntoRounds([mock, ...many(5, { ...M3, minutes: 1 })], iso, P);
  check("today's mock sits its own Runde (mock:<id>): no study Runde holds it or counts its minutes",
    r5.length === 1 && r5[0].minutes === 5 && r5[0].items.every((i) => i.kind !== "mock"));
  check("pair keys: sorted ids, partner lookup", pk === "cA|cB" && pairKeyOf("cB", "cA") === pk && pairPartnerOf(pk, "cB") === "cA" && pairPartnerOf(pk, "cZ") === null && pairPartnerOf(null, "cA") === null);
}

// 15. exam-day projection
console.log("projection");
{
  const E = TODAY + 20;
  const st = (o: Partial<MemoryState>): MemoryState => ({ ...newState("fact", "T1"), phase: "review", ...o });
  const units = [
    { moduleCode: "M1", tierClass: "high" as const, kind: "fact" as const, state: st({ stability: 10, lastReviewDay: TODAY - 5 }), nextDay: E + 5 },
    { moduleCode: "M1", tierClass: "high" as const, kind: "fact" as const, state: st({ stability: 10, lastReviewDay: TODAY - 5 }), nextDay: TODAY + 10 },
    { moduleCode: "M1", tierClass: "T2" as const, kind: "fact" as const, state: st({ stability: 25, lastReviewDay: TODAY }), nextDay: E + 30 },
    { moduleCode: "M1", tierClass: "high" as const, kind: "core" as const, state: st({ phase: "new", stability: 1, lastReviewDay: null }), nextDay: E + 1 },
    { moduleCode: "M1", tierClass: "T3" as const, kind: "fact" as const, state: st({ stability: 1, lastReviewDay: TODAY }), nextDay: E + 1 },
    { moduleCode: "M8", tierClass: "high" as const, kind: "fact" as const, state: st({ stability: 10, lastReviewDay: TODAY }), nextDay: TODAY + 3 },
  ];
  const rows = projectModuleRecall(units, new Map([["M1", E]]), TODAY);
  const r0 = Math.pow(0.9, 25 / 10), r1 = Math.pow(0.9, 10 / 20), rt2 = Math.pow(0.9, 20 / 25);
  check("one row per module with an exam ahead", rows.length === 1 && rows[0].moduleCode === "M1" && rows[0].examDay === E);
  check("R(E) from the last review, or from a scheduled review before E with 2S",
    near(rows[0].high, Math.round(((r0 + r1) / 2) * 1000) / 1000) && near(rows[0].t2, Math.round(rt2 * 1000) / 1000));
  check("a core never reviewed and not due before E holds 0", rows[0].core === 0);
  check("target 0.90 (decision 20: 0.95), below-target count over high (0.949 is not) and T2 (0.919 is not), T3 left out", rows[0].targetHigh === 0.9 && rows[0].belowTarget === 2 &&
    projectModuleRecall(units, new Map([["M1", E]]), TODAY, { ...CONCEPT_POLICY.memory, examTarget: { high: 0.95, T2: 0.9, T3: 0.8 } })[0].belowTarget === 3);
  check("an empty class reads 1", projectModuleRecall(units.slice(0, 1), new Map([["M1", E]]), TODAY)[0].t2 === 1);
  check("a passed exam is not projected", projectModuleRecall(units, new Map([["M1", TODAY - 1]]), TODAY).length === 0);
}

// 16. authoring demand, budget proposal, upload forecast
console.log("demand and proposals");
{
  const pk = pairKeyOf("c1", "c2");
  const planned: PlanItem[] = [
    deep({ conceptId: "c1", pairKey: pk, form: "contrast", depth: 2, hasItem: false, examFormat: true }),
    deep({ conceptId: "c1", pairKey: pk, form: "contrast", depth: 2, hasItem: false }),
    deep({ conceptId: "c3", form: "explain", depth: 1, hasItem: true }),
    item({ unitId: "fA", form: "closed", hasItem: false }), item({ unitId: "fA", form: "closed", hasItem: false }), item({ unitId: "fB", form: "statement", hasItem: false }),
    item({ unitId: "fC", form: "reverse", hasItem: false, lectureId: "L2" }), item({ unitId: "sD", unitKind: "set", form: "set", hasItem: false, lectureId: "L2" }),
    item({ unitId: "fE", form: "core", unitKind: "core", hasItem: false }), item({ unitId: "fF", form: "reverse", hasItem: true }),
  ];
  const tomorrow = plan([], {});
  const demand = authoringDemand({ ...tomorrow, planned }, [{ conceptId: "c1", partnerId: "c2" }, { conceptId: "c1", partnerId: "c2" }],
    [{ mockId: "mk1", blueprint: { durationMin: 60, slots: [{ format: "sc", points: 50, unitKind: "fact", unitId: "fA", itemId: "i1", fresh: false }, { format: "case", points: 50, unitKind: "core", unitId: "c1", itemId: null, fresh: true }] } },
      { mockId: "mk2", blueprint: { durationMin: 60, slots: [{ format: "sc", points: 100, unitKind: "fact", unitId: "fA", itemId: "i2", fresh: false }] } }]);
  check("one deep slot per concept × depth × form, with the partner", demand.deep.length === 1 && demand.deep[0].partnerId === "c2" && eq(demand.deep[0].forms, ["contrast"]) && demand.deep[0].examFormat);
  check("closed items per unit and format", eq(demand.closed, [{ unitId: "fA", format: "sc", count: 2 }, { unitId: "fB", format: "statement", count: 1 }]));
  check("quick cues per lecture (facts and sets); cores and live items not", eq(demand.quick, [{ lectureId: "L2", factIds: ["fC"], setIds: ["sD"] }]));
  check("discrimination pairs deduplicated; only fresh mock slots", demand.discrimination.length === 1 && demand.holdout.length === 1 && demand.holdout[0].slots.length === 1);

  const week = (over: number) => Array.from({ length: 8 }, (_, j) => ({ day: TODAY + j, budget: j === 4 ? 0 : 60, demand: j === 4 ? 500 : j < over + (j > 4 ? 1 : 0) ? 80 : 60 }));
  const prop = budgetProposal(week(5));
  check("+15 min/Tag when demand > budget × 1.2 on ≥ 5 of 7 study days", prop !== null && prop.plusMinutes === 15 && prop.id === `load+15@${isoOfDay(TODAY)}`);
  check("not on 4 days; a day off never counts", budgetProposal(week(4)) === null);
  check("not at exactly 1.2 ×", budgetProposal(Array.from({ length: 7 }, (_, j) => ({ day: TODAY + j, budget: 50, demand: 60 }))) === null);

  const w = EXPECTED_14D_MINUTES;
  const units = [...Array(10).fill({ tier: "T1", kind: "fact", kern: false }), ...Array(10).fill({ tier: "T2", kind: "fact", kern: false }),
    ...Array(2).fill({ tier: "T1", kind: "set", kern: false }), ...Array(2).fill({ tier: "T1", kind: "core", kern: true }), ...Array(5).fill({ tier: "T3", kind: "fact", kern: false })];
  check("upload forecast ≈ minutes over 14 days / 14", uploadLoadForecast(units) === Math.round((10 * w.T1 + 10 * w.T2 + 2 * w.set + 2 * w.kernDeep) / 14) && uploadLoadForecast([]) === 0 &&
    uploadLoadForecast([{ tier: "T2", kind: "fact", kern: false }]) === 1);
}

// 17. the P3b planner defaults against decision 20 (O)
console.log("P3b defaults");
{
  const O = { ...P, kernIntakeFirst: false, examNearMaintenance: true, t1IntakeDebtStudyDays: 0 };
  const debt = (p: ConceptPolicy["planner"]) => chronicDebt([
    { unitId: "a", tier: "T1", overdueStudyDays: 10, introduced: false, intakeDay: TODAY - 12 }, { unitId: "b", tier: "T1", overdueStudyDays: 9, introduced: false, intakeDay: TODAY - 11 },
    { unitId: "c", tier: "T1", overdueStudyDays: 30, introduced: true, intakeDay: TODAY - 40 }, { unitId: "d", tier: "T1", overdueStudyDays: 10, introduced: false, intakeDay: TODAY + 1 },
  ], TODAY, p);
  check("T1 intake-debt valve (10): waiting ≥ 10 study days for intake → sweep-only; not once introduced or before its intake day; decision 20 never",
    P.t1IntakeDebtStudyDays === 10 && eq(debt(P), ["a"]) && eq(debt(O), []));
  const maint = deep({ kind: "maintenance", examInDays: 10, nonPromoting: true }), climb = deep({ examInDays: 30 });
  const lane = (p: ConceptPolicy["planner"]) => plan([maint, climb], { budget: 2, policy: p }).planned.map((i) => i.key);
  check("maintenance near the exam ranks after climbs (default); decision 20 ranks it exam-near",
    eq(lane(P), [climb.key]) && planPriority(maint, false, P)[0] === 3 && eq(lane(O), [maint.key]));
  const coreIntake = item({ kind: "intake", unitKind: "core", kern: true, form: "core", minutes: 0.9, intakeDay: TODAY }), rev = item({ minutes: 1 });
  const first = (p: ConceptPolicy["planner"]) => plan([coreIntake, rev], { budget: 1, policy: p }).planned.map((i) => i.key);
  check("a Kern's core intake is mandatory (default); decision 20: behind the reviews", eq(first(P), [coreIntake.key]) && eq(first(O), [rev.key]));
  const E = TODAY + 20, unlearned = [{ moduleCode: "M1", tierClass: "high" as const, kind: "fact" as const, state: newState("fact", "T1"), nextDay: TODAY + 1 }];
  const proj = (m: ConceptPolicy["memory"]) => projectModuleRecall(unlearned, new Map([["M1", E]]), TODAY, m)[0].high;
  check("projection: a fact not yet learned is 0 (default); decision 20: a review at 2S",
    proj(CONCEPT_POLICY.memory) === 0 && near(proj({ ...CONCEPT_POLICY.memory, projectNewAsZero: false }), Math.round(Math.pow(0.9, 19 / 2) * 1000) / 1000));
}

// 18. the projection's calibration from his results (orchestrator decision D)
console.log("calibration");
{
  const rv = (moduleCode: string, n: number, predicted: number, right: number, o: Partial<CalibrationReview> = {}): CalibrationReview[] =>
    Array.from({ length: n }, (_, i) => ({ moduleCode, context: "spaced", closed: false, predicted, correct: i < right, ...o }));
  const cal = calibrationFactor([
    ...rv("M8", 600, 0.5, 600), ...rv("M1", 150, 0.9, 108), ...rv("M3", 30, 0.9, 27), ...rv("M5", 600, 0.9, 180),
    ...rv("M1", 40, 0.9, 0, { context: "in_session" }), ...rv("M1", 40, 0.9, 40, { closed: true }), ...rv("M1", 20, 0, 0), ...rv("M24", 5, 0.9, 5, { context: "refresh" }),
  ]);
  const f = (m: string) => cal.get(m);
  check("per module, by code; only graded spaced production reviews after intake count (no requeue, refresh, single choice, predicted 0)",
    eq([...cal.keys()], ["M1", "M3", "M5", "M8"]) && f("M1")?.reviews === 150 && f("M1")?.observed === 0.72 && f("M1")?.predicted === 0.9);
  check("observed ÷ predicted shrunk toward 1 by 150 reviews: 0.8 at n 150 → 0.9; on target → 1; clamped to 0.6 … 1.1",
    f("M1")?.factor === 0.9 && f("M3")?.factor === 1 && f("M5")?.factor === 0.6 && f("M8")?.factor === 1.1 && CONCEPT_POLICY.memory.calibrationPriorReviews === 150 &&
    calibrationFactor(rv("M1", 150, 0.9, 108), { ...CONCEPT_POLICY.memory, calibrationPriorReviews: 0 }).get("M1")?.factor === 0.8);
  check("„Schätzung“ below 150 graded spaced reviews", f("M3")?.estimate === true && f("M1")?.estimate === false && calibrationFactor([]).size === 0);
  const E = TODAY + 20, st = (stability: number, m = "M1") => ({ moduleCode: m, tierClass: "high" as const, kind: "fact" as const, state: { ...newState("fact", "T1"), phase: "review" as const, stability, lastReviewDay: TODAY }, nextDay: E + 5 });
  const exams = new Map([["M1", E], ["M8", E], ["M9", E]]);
  const [raw] = projectModuleRecall([st(30)], exams, TODAY), [m1, m8, m9] = projectModuleRecall([st(30), st(1000, "M8"), st(30, "M9")], exams, TODAY, CONCEPT_POLICY.memory, cal);
  check("the projection × the module's factor, at most 1, before the target count; factor and „Schätzung“ per row (none → 1, an estimate)",
    near(raw.high, 0.932) && raw.belowTarget === 0 && raw.factor === 1 && raw.estimate && near(m1.high, Math.round(Math.pow(0.9, 2 / 3) * 0.9 * 1000) / 1000) &&
    m1.belowTarget === 1 && m1.factor === 0.9 && !m1.estimate && m8.high === 1 && m9.factor === 1 && m9.estimate && near(m9.high, raw.high));
}

// 19. the P3d defaults (the owner's budget): intake 40, depth floor 30 %, lanes 40/45/15, Saturday's integration first
console.log("P3d defaults");
{
  const plan0 = (cands: PlanItem[], o: Partial<PlanInput> = {}) => plan(cands, { policy: D, ...o });
  check("intake: at most 40 units a day", plan0(many(50, { kind: "intake", tier: "T1", intakeDay: TODAY - 1, minutes: 0.9 }), { budget: 240 }).planned.length === 40);
  const breadth = many(100, { tier: "T1" }), deeps = many(30, {}).map(() => deep());
  const skewed = plan0([...breadth, ...deeps], { budget: 60, policy: { ...D, laneShares: { breadth: 0.9, depth: 0.05, format: 0.05 } } });
  const dflt = plan0([...breadth, ...deeps], { budget: 60 });
  check("depth keeps ≥ 30 % of R even with a 5 % share; by default 45 : 40 (depth 31.76 → 30 in 2-minute items, breadth 28.24 and the spill → 30)",
    minutesOf(skewed.planned, (i) => i.lane === "depth") === 18 && minutesOf(dflt.planned, (i) => i.lane === "depth") === 30 && minutesOf(dflt.planned, (i) => i.lane === "breadth") === 30,
    `${minutesOf(dflt.planned, (i) => i.lane === "depth")} · ${minutesOf(dflt.planned, (i) => i.lane === "breadth")}`);
  const sat = TODAY + ((5 - weekdayOf(TODAY) + 7) % 7);
  const integ = many(5, { kind: "integration", lane: "format", unitKind: null, unitId: null, minutes: 8, form: "deep" }), closed = many(40, { lane: "format", form: "closed" });
  const busy = [...many(200, { tier: "T1" }), ...closed, ...integ], first = plan0(busy, { today: sat, budget: 120 }), last = plan(busy, { today: sat, budget: 120 });
  check("Saturday: the week's integration items take their ≤ 32 minutes before the lanes, even on a full day (P3c: last in the format lane, left out)",
    first.planned.filter((i) => i.kind === "integration").length === 4 && first.dropped.filter((x) => x.what === "integration").every((x) => x.reason === "lane")
      && last.planned.filter((i) => i.kind === "integration").length === 0 && conserved(first, busy),
    `${first.planned.filter((i) => i.kind === "integration").length} · ${last.planned.filter((i) => i.kind === "integration").length}`);
  check("…never on a weekday, and never over the budget", plan0(integ, { budget: 120 }).planned.length === 0 && plan0(integ, { today: sat, budget: 10 }).planned.length === 1);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptminutes: all checks passed");
