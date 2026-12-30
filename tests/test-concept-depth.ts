// @suite conceptdepth
// Konzept-Lernen team engine — the depth dial (book §5.4.2) and the procedure stage dial (§5.4.3); pure, statistics fixtures.
import { CONCEPT_POLICY as P, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { passesNeeded, type Depth } from "../src/lib/concepts/concept-item-contract";
import {
  REMEDIAL_FORMS, WINDOW_COLD_RECENT_DAYS, coreEventFromDeep, creditCoreRecall, decideDeep, decideStage, deepDue, depthComplete, depthOrderKey,
  depthPhaseOf, isRemedial, lastPassedDepth, remainingPasses, reviseDepth, revokeCoreCredit, seedDepthFromStufe, windowServe, type DeepDueContext, type DeepResult, type DepthPhase, type DepthState,
} from "../src/lib/concepts/concept-depth";
import { decideMemory, newState } from "../src/lib/concepts/concept-memory";
import { TERM_WS2026, dayOfIso, defaultCalendar, studyDaysBetween } from "../src/lib/concepts/concept-calendar";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };
/** Decision 20's depth rules: §1–§8 pin the dial's mechanics under them; §9 pins the P3b defaults. */
const DP: ConceptPolicy["depth"] = {
  ...P.depth, fullPerLecture: 2, lateClimbToThree: false, laneOrder: "slack", creditDepthOneByCore: false, creditAtIntake: false, methodsLensCounts: false, stepdownOnWorkedFail: true,
};

const st = (o: Partial<DepthState> = {}): DepthState =>
  ({ depth: 1, passes: 0, lastPassDay: null, lastDeepDay: null, route: null, routePartnerId: null, routeDay: null, lastForm: null, ...o });
const res = (o: Partial<DeepResult> = {}): DeepResult => ({
  itemDepth: 1, form: "explain", route: null, nonPromoting: false, context: "spaced", pass: true, recall: 2, masteryShown: 82,
  confidence: "sure", audit: "none", void: false, errorRoute: null, partnerId: null, ...o,
});
const deep = (s: DepthState, r: Partial<DeepResult>, o: { target?: number; day?: number; phase?: DepthPhase; kind?: "Theory" | "Study" | "Construct" | "Procedure"; p?: ConceptPolicy["depth"] } = {}) =>
  decideDeep(s, o.target ?? 3, res({ itemDepth: s.depth, ...r }), o.day ?? 100, o.phase ?? "term", o.kind ?? "Theory", o.p ?? DP);
const ctx = (o: Partial<DeepDueContext> = {}): DeepDueContext => {
  const today = o.today ?? 100;
  return { coreInRelearn: false, today, phase: "term", studyDaysSince: (d) => today - d, coreDueQuickLast: false, kind: "Theory", ...o };
};

// §1 passes and remedial forms
console.log("passes and remedial forms");
check("passesNeeded 1/1/2/2: target 3 → 1 at every depth; target 4 → 1, 1, then 2 into and at 4",
  eq(([1, 2, 3] as Depth[]).map((d) => passesNeeded(d, 3, DP)), [1, 1, 1]) && eq(([1, 2, 3, 4] as Depth[]).map((d) => passesNeeded(d, 4, DP)), [1, 1, 2, 2]));
check("remedial: step down and methods lens always, a contrast pair above depth 2; a worked contrast is not",
  REMEDIAL_FORMS.has("stepdown") && REMEDIAL_FORMS.has("methods_lens") && isRemedial("methods_lens", null, 3) && isRemedial("explain", "stepdown", 1) &&
  isRemedial("contrast", "contrast_pair", 3) && !isRemedial("contrast", "contrast_pair", 2) && !isRemedial("worked_contrast", "worked_contrast", 3));
check("the exam day reads as the eve", depthPhaseOf("examDay") === "eve" && depthPhaseOf("window") === "window" && depthPhaseOf("dormant") === "dormant");

// §2 climb only on spaced
console.log("climbing");
const climbed = deep(st(), {});
check("a spaced pass at the current depth climbs 1 → 2 (passes 0, pass day, cadence clock)",
  climbed.outcome === "climb" && eq(climbed.next, st({ depth: 2, passes: 0, lastPassDay: 100, lastDeepDay: 100, lastForm: "explain" })));
check("in-session, override and mock attempts change nothing (a mock never moves depth)",
  (["in_session", "override", "mock"] as const).every((c) => { const d = deep(st(), { context: c }); return d.outcome === "not_counted" && d.next.depth === 1 && d.next.lastDeepDay === null; }));
check("a window refresh passes but never counts; it sets the cadence clock", deep(st(), { context: "refresh" }).outcome === "not_counted" &&
  deep(st(), { context: "refresh" }).next.lastDeepDay === 100 && deep(st(), { context: "refresh" }).next.depth === 1);
check("non-promoting, another depth or a remedial form never counts",
  deep(st(), { nonPromoting: true }).outcome === "not_counted" && deep(st({ depth: 2 }), { itemDepth: 1 }).outcome === "not_counted" &&
  deep(st({ depth: 2 }), { form: "methods_lens", route: "methods_lens" }).outcome === "not_counted" &&
  deep(st({ depth: 3 }), { form: "contrast", route: "contrast_pair" }).outcome === "not_counted" &&
  deep(st({ depth: 2 }), { form: "contrast", route: "contrast_pair" }).outcome === "climb");
check("no climbs in the freeze, on the eve or while dormant", (["freeze", "eve", "dormant"] as const).every((phase) => deep(st({ depth: 2 }), {}, { phase }).outcome === "not_counted") &&
  (["term", "runup", "window"] as const).every((phase) => deep(st({ depth: 2 }), {}, { phase }).outcome === "climb"));
const late = { ...DP, lateClimbToThree: true };
check("late-climb lever (off under decision 20, on by default, §9): below depth 3 a Kern may still climb to 3 in the freeze, not beyond",
  !DP.lateClimbToThree && deep(st({ depth: 2 }), {}, { phase: "freeze", p: late }).outcome === "climb" &&
  deep(st({ depth: 3 }), {}, { phase: "freeze", p: late, target: 4 }).outcome === "not_counted");
check("confidence is never an input", deep(st(), { confidence: "guess" }).outcome === "climb");
const at4 = deep(st({ depth: 3 }), {}, { target: 4 });
check("into depth 4: the first pass is 1/2 (pass), the second on another study day climbs", at4.outcome === "pass" && at4.next.passes === 1 &&
  deep(at4.next, {}, { target: 4, day: 103 }).outcome === "climb" && deep(at4.next, {}, { target: 4, day: 103 }).next.depth === 4);
check("a second pass on the same study day adds nothing", deep(at4.next, {}, { target: 4 }).outcome === "not_counted" && deep(at4.next, {}, { target: 4 }).next.passes === 1 &&
  deep(climbed.next, { itemDepth: 2 }).outcome === "not_counted");
check("completing: at target 3 one pass, at target 4 two", deep(st({ depth: 3 }), {}).outcome === "complete" &&
  deep(st({ depth: 4, passes: 1, lastPassDay: 90 }), {}, { target: 4 }).outcome === "complete" && deep(st({ depth: 4 }), {}, { target: 4 }).outcome === "pass");
check("a lower target never demotes a reached depth: depth 4 under target 3 completes at 4 with two passes",
  deep(st({ depth: 4 }), {}, { target: 3 }).outcome === "pass" && deep(st({ depth: 4, passes: 1, lastPassDay: 90 }), {}, { target: 3 }).next.depth === 4);

// §3 audited ≥ 90 counts twice; disputed voids
console.log("audit");
const fast = { masteryShown: 92, audit: "confirmed" as const };
check("an audited pass ≥ 90 counts as both: 3 → 4 at once, completes at 4 at once", deep(st({ depth: 3 }), fast, { target: 4 }).outcome === "climb" &&
  deep(st({ depth: 4 }), fast, { target: 4 }).outcome === "complete" && deep(st({ depth: 4 }), fast, { target: 4 }).next.passes === 2);
check("…only when confirmed, only from 90, never on a worked contrast", deep(st({ depth: 3 }), { masteryShown: 95 }, { target: 4 }).outcome === "pass" &&
  deep(st({ depth: 3 }), { ...fast, masteryShown: 89 }, { target: 4 }).outcome === "pass" &&
  deep(st({ depth: 3 }), { ...fast, form: "worked_contrast", route: "worked_contrast" }, { target: 4 }).outcome === "pass");
check("a disputed or void attempt counts for nothing and moves nothing",
  eq(deep(st({ depth: 3 }), { ...fast, audit: "disputed" }, { target: 4 }), { next: st({ depth: 3 }), outcome: "not_counted", discrimination: null }) &&
  eq(deep(st({ depth: 3, passes: 1 }), { pass: false, errorRoute: "memory", void: true }), { next: st({ depth: 3, passes: 1 }), outcome: "not_counted", discrimination: null }));
check("…and emits no core event (the caller skips it)", throws(() => coreEventFromDeep(res({ void: true }), 5)) && throws(() => coreEventFromDeep(res({ audit: "disputed" }), 5)));

// §4 routes
console.log("routes");
const fail = (o: Partial<DeepResult>, s = st({ depth: 3, passes: 1, lastPassDay: 90 }), kind: "Theory" | "Study" = "Theory") =>
  deep(s, { pass: false, recall: 1, ...o }, { target: 4, kind });
const mem = fail({ errorRoute: "memory", recall: 0 });
check("memory → passes 0, no route (the core relearns first)", mem.outcome === "fail" && mem.next.passes === 0 && mem.next.route === null && mem.discrimination === null);
const conf = fail({ errorRoute: "confusion", partnerId: "c-welch" });
check("confusion with a verified partner → contrast pair with it, due after a study day, + a discrimination demand",
  conf.next.route === "contrast_pair" && conf.next.routePartnerId === "c-welch" && conf.next.routeDay === 100 && conf.next.passes === 0 &&
  eq(conf.discrimination, { partnerId: "c-welch" }));
check("confusion without a partner reads as an application error", fail({ errorRoute: "confusion" }).next.route === "worked_contrast");
check("method → methods lens; an application error of a Study/Method concept too; application → worked contrast",
  fail({ errorRoute: "method" }).next.route === "methods_lens" && fail({ errorRoute: "application" }, undefined, "Study").next.route === "methods_lens" &&
  fail({ errorRoute: "application" }).next.route === "worked_contrast");
check("a failed worked contrast → step down (depth − 1); at depth 1 there is none",
  fail({ form: "worked_contrast", route: "worked_contrast", errorRoute: "application" }).next.route === "stepdown" &&
  deep(st(), { pass: false, form: "worked_contrast", route: "worked_contrast", errorRoute: "application" }).next.route === null);
const down = st({ depth: 3, route: "stepdown", routeDay: 99 });
check("a passed step down leads to the worked contrast again (never counted)", deep(down, { itemDepth: 2, route: "stepdown" }).outcome === "not_counted" &&
  deep(down, { itemDepth: 2, route: "stepdown" }).next.route === "worked_contrast" && deep(down, { itemDepth: 2, route: "stepdown" }).next.depth === 3);
const worked = deep(st({ depth: 3, route: "worked_contrast", routeDay: 98 }), { form: "worked_contrast", route: "worked_contrast" });
check("a passed worked contrast at the current depth counts one pass and clears the route", worked.outcome === "complete" && worked.next.route === null);
check("a failed lower-depth refresh leaves passes and route", eq(deep(st({ depth: 3, passes: 1 }), { itemDepth: 2, pass: false, context: "refresh", errorRoute: "application" }).next,
  st({ depth: 3, passes: 1, lastDeepDay: 100, lastForm: "explain" })));
check("routes are due routeGapStudyDays (1) after they were set, at their depth and forms",
  deepDue(conf.next, 4, ctx({ today: 100 }), DP) === null &&
  eq(deepDue(conf.next, 4, ctx({ today: 101 }), DP), { depth: 3, forms: ["contrast"], partnerId: "c-welch", nonPromoting: true, examFormat: false, kind: "route" }) &&
  eq(deepDue(st({ depth: 3, route: "stepdown", routeDay: 99 }), 4, ctx(), DP)?.forms, ["contrast"]) &&
  deepDue(st({ depth: 3, route: "stepdown", routeDay: 99 }), 4, ctx(), DP)?.depth === 2 &&
  deepDue(st({ depth: 3, route: "worked_contrast", routeDay: 99 }), 4, ctx(), DP)?.nonPromoting === false &&
  deepDue(st({ depth: 2, route: "contrast_pair", routeDay: 99, routePartnerId: "c-x" }), 4, ctx(), DP)?.nonPromoting === false);
const lens = st({ depth: 3, route: "methods_lens", routeDay: 99, lastDeepDay: 99 });
check("a methods lens is remedial; without a USES_METHOD edge it is served as a worked contrast that can count",
  eq(deepDue(lens, 4, ctx({ kind: "Study" }), DP), { depth: 3, forms: ["methods_lens"], partnerId: null, nonPromoting: true, examFormat: false, kind: "route" }) &&
  eq(deepDue(lens, 4, ctx({ kind: "Study", methodEdge: false }), DP), { depth: 3, forms: ["worked_contrast"], partnerId: null, nonPromoting: false, examFormat: false, kind: "route" }) &&
  deep(lens, { form: "worked_contrast", route: "worked_contrast" }, { target: 4, kind: "Study" }).outcome === "pass");
const noGap = { ...DP, minGapStudyDays: 0 };
const waiting = st({ depth: 2, route: "worked_contrast", routeDay: 100, lastDeepDay: 60 });
check("a route not due yet holds back every other deep item (also under a varied gap); the window review still comes",
  deepDue(waiting, 3, ctx(), DP) === null && deepDue(waiting, 3, ctx(), noGap) === null && deepDue({ ...waiting, route: null }, 3, ctx(), noGap)?.kind === "deep" &&
  deepDue(waiting, 3, ctx({ windowReview: true, phase: "window" }), DP)?.kind === "maintenance");

// §5 the nominal pace (minGapStudyDays 3, every day a study day, s = 10)
console.log("nominal pace");
function run(target: 3 | 4, audited: boolean) {
  let s = st();
  const log: string[] = [];
  let items = 0;
  for (let day = 10; day <= 40; day++) {
    const due = deepDue(s, target, ctx({ today: day, studyDaysSince: (d) => day - d }), DP);
    if (!due || due.kind !== "deep") continue;
    items++;
    const d = decideDeep(s, target, res({ itemDepth: due.depth, form: due.forms[0], ...(audited ? { masteryShown: 95, audit: "confirmed" } : {}) }), day, "term", "Theory", DP);
    if (d.outcome === "climb") log.push(`d${d.next.depth}@s+${day - 10}`);
    if (d.outcome === "complete") log.push(`done@s+${day - 10}`);
    s = d.next;
  }
  return { log, items };
}
check("target 3: depth 2 on s, 3 on s+3, complete on s+6 — 3 deep items", eq(run(3, false), { log: ["d2@s+0", "d3@s+3", "done@s+6"], items: 3 }), JSON.stringify(run(3, false)));
check("target 4: depth 4 on s+9, complete on s+15 — 6 deep items", eq(run(4, false), { log: ["d2@s+0", "d3@s+3", "d4@s+9", "done@s+15"], items: 6 }), JSON.stringify(run(4, false)));
check("fast path (every pass audited ≥ 90): depth 4 on s+6, complete on s+9", eq(run(4, true).log, ["d2@s+0", "d3@s+3", "d4@s+6", "done@s+9"]), JSON.stringify(run(4, true)));
const cal = defaultCalendar(TERM_WS2026, [], { ...P.calendar, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0], intakeCap: 30 }); // a week with Sunday off
const fri = dayOfIso("2026-11-06");
check("the gap counts study days: after a deep item on Friday the next is due Tuesday (Sat, Mon, Tue; Sunday is off)",
  [0, 1, 2, 3, 4, 5].map((k) => deepDue(st({ depth: 2, lastDeepDay: fri }), 3, ctx({ today: fri + k, studyDaysSince: (d) => studyDaysBetween(d, fri + k, cal, new Set()) }), DP) !== null)
    .join() === "false,false,false,false,true,true");

// §6 deepDue
console.log("deepDue");
check("the first deep item (depth 0 or never asked) is due at once, depth 1, explain", eq(deepDue(st({ depth: 0 }), 3, ctx(), DP),
  { depth: 1, forms: ["explain"], partnerId: null, nonPromoting: false, examFormat: false, kind: "deep" }) && deepDue(st(), 3, ctx(), DP)?.kind === "deep");
check("none for a procedure, while dormant, on the eve, or while the core relearns",
  deepDue(st(), 0, ctx({ kind: "Procedure" }), DP) === null && deepDue(st(), 3, ctx({ phase: "dormant" }), DP) === null &&
  deepDue(st(), 3, ctx({ phase: "eve" }), DP) === null && deepDue(st(), 3, ctx({ coreInRelearn: true }), DP) === null);
check("minimum spacing: none before minGapStudyDays study days since the last deep item",
  deepDue(st({ depth: 2, lastDeepDay: 98 }), 3, ctx(), DP) === null && deepDue(st({ depth: 2, lastDeepDay: 97 }), 3, ctx(), DP)?.depth === 2);
const frozen = deepDue(st({ depth: 2 }), 3, ctx({ phase: "freeze" }), DP);
check("in the freeze deep items still come, flagged exam format and non-promoting", frozen?.examFormat === true && frozen?.nonPromoting === true);
check("the last asked form goes last", eq(deepDue(st({ depth: 3, lastForm: "design_logic" }), 4, ctx({ kind: "Study" }), DP)?.forms, ["chain", "interpret_finding", "design_logic"]));
const done3 = st({ depth: 3, passes: 1, lastPassDay: 80, lastDeepDay: 80 });
check("complete at the target: no cadence; a due core last asked quick gets a non-climbing deep item",
  depthComplete(done3, 3) && deepDue(done3, 3, ctx(), DP) === null &&
  eq(deepDue(done3, 3, ctx({ coreDueQuickLast: true }), DP), { depth: 3, forms: ["vignette"], partnerId: null, nonPromoting: true, examFormat: false, kind: "maintenance" }));
check("last passed depth: the depth once complete, else the one below", lastPassedDepth(done3, 3) === 3 && lastPassedDepth(st({ depth: 3 }), 3) === 2 &&
  lastPassedDepth(st(), 3) === 0 && lastPassedDepth(st({ depth: 0 }), 3) === 0);
check(`window review: at the last passed depth; cold when none passed or the last deep item ≤ ${WINDOW_COLD_RECENT_DAYS} days old`,
  eq(windowServe(st({ depth: 3, lastDeepDay: 80 }), 4, 100, "Theory"), { depth: 2, forms: ["contrast"], partnerId: null, nonPromoting: true, examFormat: false, kind: "maintenance" }) &&
  windowServe(st({ depth: 3, lastDeepDay: 93 }), 4, 100, "Theory").kind === "cold" && windowServe(st({ depth: 1 }), 3, 100, "Theory").kind === "cold" &&
  deepDue(st({ depth: 3, lastDeepDay: 80 }), 4, ctx({ windowReview: true, phase: "freeze" }), DP)?.examFormat === true);

// §7 the core event
console.log("the core event");
const ce = coreEventFromDeep(res({ recall: 2 }), 7);
check("one core event per deep attempt: correct on RECALL ≥ 1, source deep, never closed", ce.correct && ce.source === "deep" && !ce.closed &&
  ce.confidence === "sure" && ce.sessionCorrect === 1 && ce.context === "spaced" && ce.day === 7 && ce.form === "deep");
check("RECALL 1 caps sure at unsure; RECALL 0 is a miss; a mock item is source mock",
  coreEventFromDeep(res({ recall: 1 }), 7).confidence === "unsure" && coreEventFromDeep(res({ recall: 1, confidence: "guess" }), 7).confidence === "guess" &&
  !coreEventFromDeep(res({ recall: 0, pass: false }), 7).correct && coreEventFromDeep(res({ context: "mock" }), 7).source === "mock");
check("the first deep item introduces the core on RECALL ≥ 1 (criterion 1)",
  decideMemory(newState("core", "T1"), coreEventFromDeep(res({ recall: 1, pass: false }), 7), 0.9, P.memory).outcome === "intro" &&
  decideMemory(newState("core", "T1"), coreEventFromDeep(res({ recall: 0, pass: false }), 7), 0.9, P.memory).outcome === "criterion_pending");

// §8 revisions, stages, seeds
console.log("revisions, stages, seeds");
const rv = (s: DepthState, change: "raised" | "lowered" | "voided", o: Partial<{ atCurrentDepth: boolean; laterCounted: boolean; hadCounted: boolean }> = {}) =>
  reviseDepth(s, 4, { change, atCurrentDepth: true, laterCounted: false, hadCounted: true, day: 50, ...o }, DP);
check("raised at the current depth, nothing counted after it → +1 pass (may climb), its route cleared",
  eq(rv(st({ depth: 3, route: "worked_contrast", routeDay: 50 }), "raised"), st({ depth: 3, passes: 1, lastPassDay: 50 })) &&
  rv(st({ depth: 3, passes: 1, lastPassDay: 40 }), "raised").depth === 4 && rv(st({ depth: 4, passes: 1 }), "raised").passes === 2);
check("…not when a counted attempt came after it or it was at another depth",
  eq(rv(st({ depth: 3 }), "raised", { laterCounted: true }), st({ depth: 3 })) && eq(rv(st({ depth: 3 }), "raised", { atCurrentDepth: false }), st({ depth: 3 })));
check("lowered or voided after it had counted → one pass less, never below 0, no demotion",
  rv(st({ depth: 4, passes: 1 }), "lowered").passes === 0 && rv(st({ depth: 4 }), "voided").passes === 0 && rv(st({ depth: 4 }), "voided").depth === 4 &&
  rv(st({ depth: 4, passes: 1 }), "voided", { hadCounted: false }).passes === 1);
const PR = P.procedure;
check("three stages: worked → faded → full; a success +1 up to 3", decideStage(1, true, PR) === 2 && decideStage(2, true, PR) === 3 && decideStage(3, true, PR) === 3);
check("a failure −1, never below faded once reached; stage 0 reads as 1", decideStage(3, false, PR) === 2 && decideStage(2, false, PR) === 2 &&
  decideStage(1, false, PR) === 1 && decideStage(0, true, PR) === 2 && decideStage(0, false, PR) === 1);
check("adopted Stufe: depth = clamp(Stufe, 1, target), complete above the target or with maintenance",
  eq(seedDepthFromStufe(2, "review", 0, 3, 40), st({ depth: 2, lastDeepDay: 40 })) &&
  eq(seedDepthFromStufe(4, "review", 0, 3, 40), st({ depth: 3, passes: 1, lastPassDay: 40, lastDeepDay: 40 })) &&
  eq(seedDepthFromStufe(5, "review", 1, 4, 40), st({ depth: 4, passes: 2, lastPassDay: 40, lastDeepDay: 40 })) &&
  depthComplete(seedDepthFromStufe(5, "review", 1, 4, 40), 4));
check("…a relearning concept keeps no pass day; a procedure stays off the dial",
  seedDepthFromStufe(5, "relearn", 0, 3, 40).lastPassDay === null && seedDepthFromStufe(5, "relearn", 0, 3, 40).passes === 1 &&
  seedDepthFromStufe(3, "review", 0, 0, 40).depth === 0);

// §9 the P3b defaults (CONCEPT_POLICY.depth) against decision 20's rules (DP)
console.log("P3b defaults");
const D = P.depth;
check("defaults: target 3 for every KIND (fullPerLecture 0), finish-first lane, depth 1 credited at the intake Runde, methods lens counts, no step down, late climb to 3",
  D.fullPerLecture === 0 && D.laneOrder === "finish" && D.creditDepthOneByCore && D.creditAtIntake && D.methodsLensCounts && !D.stepdownOnWorkedFail && D.lateClimbToThree);
check("remaining passes: target 3 from depth 0 or 1 → 3, from 2 → 2, complete → 0; target 4 from 1 → 6",
  remainingPasses(st({ depth: 0 }), 3) === 3 && remainingPasses(st(), 3) === 3 && remainingPasses(st({ depth: 2 }), 3) === 2 &&
  remainingPasses(st({ depth: 3, passes: 1 }), 3) === 0 && remainingPasses(st(), 4) === 6 && remainingPasses(st({ depth: 4, passes: 1 }), 4) === 1);
const ok = (laneOrder: "slack" | "fifo" | "finish", x: { studyDaysLeft: number; remainingPasses: number; age: number }) => depthOrderKey(x, { ...D, laneOrder });
check("lane order: finish (default) = fewest remaining, then older; slack (decision 20) = days left − 3 × remaining; fifo = the lecture's age",
  ok("finish", { studyDaysLeft: 5, remainingPasses: 1, age: 90 }) < ok("finish", { studyDaysLeft: 5, remainingPasses: 2, age: 3 }) &&
  ok("finish", { studyDaysLeft: 5, remainingPasses: 2, age: 3 }) < ok("finish", { studyDaysLeft: 5, remainingPasses: 2, age: 4 }) &&
  depthOrderKey({ studyDaysLeft: 5, remainingPasses: 1, age: 90 }, D) === ok("finish", { studyDaysLeft: 5, remainingPasses: 1, age: 90 }) &&
  ok("slack", { studyDaysLeft: 40, remainingPasses: 3, age: 7 }) === 31 && ok("fifo", { studyDaysLeft: 40, remainingPasses: 3, age: 7 }) === 7);
const SP = { ...D, creditAtIntake: false }, fresh = st({ depth: 0 }), two = st({ depth: 2, lastPassDay: 60, lastDeepDay: 60 });
const credit = (ev: { grew: boolean; context: "spaced" | "refresh"; intro?: boolean }, p: ConceptPolicy["depth"] = D, s = fresh) => creditCoreRecall(s, 3, { day: 60, ...ev }, p);
check("depth-1 credit (default): the intake Runde's success → depth 2, passes 0, cadence clock that day; the first grown spaced recall too",
  eq(credit({ grew: false, context: "spaced", intro: true }), two) && eq(credit({ grew: true, context: "spaced" }), two) &&
  eq(credit({ grew: true, context: "spaced" }, DP), fresh) && eq(credit({ grew: false, context: "spaced", intro: true }, DP), fresh));
check("…without creditAtIntake only the spaced recall credits; never a miss, a refresh, or a Kern already started (a deep item or a pass; depth 0 or an unasked 1 is not)",
  eq(credit({ grew: false, context: "spaced", intro: true }, SP), fresh) && eq(credit({ grew: true, context: "spaced" }, SP), two) &&
  [credit({ grew: false, context: "spaced" }), credit({ grew: true, context: "refresh" })].every((x) => eq(x, fresh)) &&
  [st({ depth: 2 }), st({ lastDeepDay: 50 }), st({ passes: 1 }), st({ depth: 0, lastDeepDay: 50 })].every((x) => eq(credit({ grew: true, context: "spaced" }, D, x), x)) &&
  eq(credit({ grew: true, context: "spaced" }, D, st()), two) &&
  eq(creditCoreRecall(fresh, 1, { day: 60, grew: true, context: "spaced" }, D), st({ depth: 1, passes: 1, lastPassDay: 60, lastDeepDay: 60 })));
const credited = credit({ grew: false, context: "spaced", intro: true });
check("deepDue waits for the credit (the window review still comes cold); then depth 2 after the gap",
  deepDue(fresh, 3, ctx(), DP)?.depth === 1 && deepDue(fresh, 3, ctx(), D) === null && deepDue(st(), 3, ctx(), D) === null && deepDue(fresh, 3, ctx({ windowReview: true }), D)?.kind === "cold" &&
  deepDue(credited, 3, ctx({ today: 62 }), D) === null && deepDue(credited, 3, ctx({ today: 63 }), D)?.depth === 2);
{
  const rv = (s: DepthState, day = 60, t = 3, p: ConceptPolicy["depth"] = D) => revokeCoreCredit(s, t, day, p);
  const failed = deep(credited, { itemDepth: 2, pass: false, errorRoute: "application" }, { day: 63, p: D }).next, passed = deep(credited, { itemDepth: 2 }, { day: 63, p: D }).next;
  const again = (s: DepthState) => creditCoreRecall(s, 3, { day: 66, grew: false, context: "spaced", intro: true }, D);
  check("F3: voiding the crediting attempt → not started again, the next intake credits anew; kept after a counted pass, for another day or without the lever",
    eq(rv(credited), fresh) && eq(again(rv(credited)), { ...two, lastPassDay: 66, lastDeepDay: 66 }) && eq(rv(creditCoreRecall(fresh, 1, { day: 60, grew: true, context: "spaced" }, D), 60, 1), fresh) &&
    eq(rv(credited, 59), credited) && eq(rv(credited, 60, 3, DP), credited) && eq(rv(passed), passed));
  check("F3 after a failed depth-2 item: its day (63) and route stay, nothing credits again, the next deep item asks depth 1",
    eq(rv(failed), { ...failed, depth: 0, lastPassDay: null }) && failed.lastDeepDay === 63 && failed.route === "worked_contrast" &&
    eq(again(rv(failed)), rv(failed)) && deepDue(rv(failed), 3, ctx({ today: 66 }), D)?.depth === 1);
}
{
  let s = credited, items = 0;
  const log: string[] = [];
  for (let day = 60; day <= 80; day++) {
    const due = deepDue(s, 3, ctx({ today: day }), D);
    if (!due || due.kind !== "deep") continue;
    items++;
    const d = decideDeep(s, 3, res({ itemDepth: due.depth, form: due.forms[0] }), day, "term", "Theory", D);
    log.push(`${d.outcome}@s+${day - 60}`);
    s = d.next;
  }
  check("P3b pace (intake on s): depth 3 on s+3, complete on s+6 — 2 deep items (decision 20: 3)", eq({ log, items }, { log: ["climb@s+3", "complete@s+6"], items: 2 }), JSON.stringify(log));
}
const lensSt = st({ depth: 2, route: "methods_lens", routeDay: 90 });
check("methods lens counts (default): served promoting, a pass climbs like a worked contrast and is never fast; under decision 20 it is remedial",
  deepDue(lensSt, 3, ctx(), DP)?.nonPromoting === true && deepDue(lensSt, 3, ctx(), D)?.nonPromoting === false &&
  deep(lensSt, { form: "methods_lens", route: "methods_lens" }).outcome === "not_counted" &&
  deep(lensSt, { form: "methods_lens", route: "methods_lens" }, { p: D }).outcome === "climb" &&
  deep(st({ depth: 4, route: "methods_lens" }), { form: "methods_lens", route: "methods_lens", audit: "confirmed", masteryShown: 95 }, { target: 4, p: D }).next.passes === 1 &&
  !isRemedial("methods_lens", null, 3, D) && isRemedial("explain", "stepdown", 1, D) && isRemedial("contrast", "contrast_pair", 3, D));
check("no step down (default): a failed worked contrast or methods lens clears the route and waits for the gap; decision 20 steps down",
  deep(st({ depth: 3, route: "worked_contrast" }), { pass: false, form: "worked_contrast", route: "worked_contrast", errorRoute: "application" }).next.route === "stepdown" &&
  deep(st({ depth: 3, route: "worked_contrast" }), { pass: false, form: "worked_contrast", route: "worked_contrast", errorRoute: "application" }, { p: D }).next.route === null &&
  deep(st({ depth: 3, route: "methods_lens" }), { pass: false, form: "methods_lens", route: "methods_lens", errorRoute: "method" }, { p: D }).next.route === null);
check("late climb (default): below depth 3 a Kern still climbs to 3 in the freeze, served promoting; never to 4, never on the eve",
  deep(st({ depth: 2 }), {}, { phase: "freeze", p: D }).outcome === "climb" && deepDue(st({ depth: 2 }), 3, ctx({ phase: "freeze" }), D)?.nonPromoting === false &&
  deep(st({ depth: 3 }), {}, { phase: "freeze", p: D, target: 4 }).outcome === "not_counted" && deep(st({ depth: 2 }), {}, { phase: "eve", p: D }).outcome === "not_counted");

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptdepth checks passed");
