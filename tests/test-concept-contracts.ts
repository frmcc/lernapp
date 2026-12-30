// @suite conceptcontracts
/**
 * Konzept-Lernen team engine — the shared contracts (pure, statistics fixtures, root rule 12).
 * Pins CONCEPT_POLICY's decision values (a change is deliberate), roles and run caps, the ladder's
 * contract byte-equal, the profile rules, day numbers and the registry erasure; the fact and depth
 * rules are the second file, tests/test-concept-contracts-facts.ts (split at P9b).
 */
// SECTIONS (grep "^// §"):
//   §1 the policy · §2 roles and run caps · §3 the ladder contract · §6 the exam profile
//   §7 calendar day numbers · §8 the role registry (§4 facts, §5 depth: the second file)
import {
  CONCEPT_POLICY as P, factRoleOf, fullSlotsOf, kernCapOf, pagesPerWeekOf, t1CapOf, t2CapOf, uploadsPerWeekOf, weekdayBudgetOf, type ConceptPolicy,
} from "../src/lib/concepts/concept-policy";
import {
  CODE_ROLES, FLASH_STEP_KEY, KNOWLEDGE_PRO_TIERS, PRIORITY_CLASS, ROLE_STATIC as R, TEAM_ROLES, TEAM_RUN_CAPS, TEAM_UPLOAD_PHASES, TERMINAL_TASK_STATUSES,
  hallMemoPages, hallRunCap, knowledgeTier, teamRunCap, type RunKind, type TeamRole,
} from "../src/lib/concepts/concept-team-contract";
import {
  CONCEPT_CALL_BUDGET, CONCEPT_METER_LABELS as METER, CONCEPT_TEAM_UPLOAD_STEPS, CONCEPT_UPLOAD_DONE_STEP, CONCEPT_UPLOAD_STEPS,
  conceptUploadSteps, type ConceptLibraryResponse,
} from "../src/lib/concepts/concept-contract";
import { depthTargetFor } from "../src/lib/concepts/concept-item-contract";
import {
  DEFAULT_CONTENT_MIX, DEFAULT_STATS_MIX, EXAM_FORMATS, calcShare, closedShare, effectiveMix, formatMixSum, formatMixValid,
  openShare, practiceClosedShare, validateProfile, type ModuleProfile,
} from "../src/lib/concepts/concept-profile";
import { dayOfIso, isIsoDay, isoOfDay, weekdayOf } from "../src/lib/concepts/concept-calendar";
import { dayOfIso as examDayOfIso } from "../src/lib/concepts/concept-exam";
import { PIPELINE_STEPS } from "../src/lib/llm/step-models";
import type { TaskRecord, TeamRoleModule, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };

// §1 the policy (orchestrator notes 5, 7: sitting thresholds and load levers live here too)
console.log("CONCEPT_POLICY decision values");
check("Kern 2 per upload (P3b; decision 20: 4), 1–6; adaptive: 3 from 90-minute weekdays (P3d; P3c: 75), no Kern-4 step",
  eq(P.kern, { capDefault: 2, capMin: 1, capMax: 6, adaptive: true, adaptiveSteps: [{ weekdayMinutes: 90, cap: 3 }] }));
check("facts per upload (P3c, P3d, P9b, P9c, P9d): non-core T1 adaptive at 7.25 min a fact over 4 weeks' rate, split by content pages in 4–40 (even: 4–25; 42 pages an upload without a count), ≤ 35 days before the exam 0.2 × (≥ 1); T2 10 split by content pages in 5–25 (P9b review), spaced from 110 min per upload; T3 no upload total (P9e, FID-7; 15 only for the sim's sweep variant), ≤ 12 from a page, library; unit 10/5; set 12; call 16; figures 5 + 1 a picture-body page; a set row 2 slots",
  eq(P.facts, { t1PerLecture: 10, t2PerLecture: 10, t3PerLecture: 15, perKernUnit: 10, perUnit: 5, setMembersMax: 12, perBuilderCall: 16, figureFactsPerLecture: 5,
    t1Adaptive: true, t1BudgetMinutesPerFact: 7.25, t1CapRange: [4, 25], t1RateWeeks: 4, t1LateDays: 35, t1LateShare: 0.2, t1LateMin: 1,
    t1PageShare: true, t1UploadCeiling: 40, referencePagesPerUpload: 42, t3PerPageMax: 12,
    figureFactsPerPictureBodyPage: 1, t2PageShare: true, t2CapRange: [5, 25], setRowSlots: 2, t2Role: "adaptive",
    t2SpacedMinutesPerUpload: 110, t3Role: "library" }));
check("T3 sweep-only: no spaced intake", eq(P.memory.intakeOffsets, { T1: [1], T2: [2, 3, 4, 5] }));
check("depth 3 (P3b: fullPerLecture 0), depth 4 by the minutes per upload (P3d: 110 → 1 · 125 → 2 Study/Theory/Method Kern, none ≤ 49 days before the exam); passes 1/2; fast 90; gap 3 study days; finish-first, depth 1 credited at intake, lens counts, no step down, late climb",
  eq(P.depth, { targetDefault: 3, targetFull: 4, fullPerLecture: 0, fullKinds: ["Study", "Theory", "Method"],
    fullAdaptive: true, fullSteps: [{ minutesPerUpload: 110, full: 1 }, { minutesPerUpload: 125, full: 2 }], fullLateDays: 49, passesBelowFour: 1, passesAtFour: 2, fastPassPercent: 90,
    minGapStudyDays: 3, routeGapStudyDays: 1, freezeDays: 7, lateClimbToThree: true, laneOrder: "finish", creditDepthOneByCore: true, creditAtIntake: true,
    methodsLensCounts: true, stepdownOnWorkedFail: false }));
const mm = P.memory;
check("memory (P3b): growth 2.5/1.6/1.2 (closed 1.3), term 0.85 · 0.85 · 0.80, exam 0.90 · 0.90 · 0.80, exam snap 2 days at −0.03, unlearned projects 0; (P3c) core intake 2, calibration 150 in 0.6–1.1",
  eq(mm.mult, { sure: 2.5, unsure: 1.6, guess: 1.2 }) && mm.closedCap === 1.3 && eq(mm.termTarget, { high: 0.85, T2: 0.85, T3: 0.8 }) &&
  eq(mm.examTarget, { high: 0.9, T2: 0.9, T3: 0.8 }) && mm.examSnapDays === 2 && mm.examSnapMargin === 0.03 && mm.projectNewAsZero &&
  eq(mm.intakeCriterion, { T1: 2, T2: 1, T3: 1 }) && mm.intakeCriterionCore === 2 && mm.calibrationPriorReviews === 150 && eq(mm.calibrationRange, [0.6, 1.1]));
check("planner (P3b): core intake mandatory, maintenance not exam-near, T1 intake debt after 10 study days",
  P.planner.kernIntakeFirst && !P.planner.examNearMaintenance && P.planner.t1IntakeDebtStudyDays === 10);
const pl = P.planner;
check("intake 40, depth floor 0.3, lanes 40/45/15 (P3d; P3c: 30, 0.2, 45/35/20), floors 10/50/80 %, debt 7 study days; Saturday integration ≤ 32 min, first", pl.intakeCap === 40 && pl.depthFloor === 0.3 &&
  eq(pl.laneShares, { breadth: 0.4, depth: 0.45, format: 0.15 }) && pl.moduleFloorShare === 0.1 && pl.nextExamCapShare === 0.5 &&
  pl.floorsTotalMax === 0.8 && pl.chronicOverdueStudyDays === 7 && pl.intakeDebtStudyDays === 7 && pl.integrationSatMinutes === 32 && pl.integrationFirst);
check("closed 0.2 default, statements 0.15, term ≤ 0.3, run-up ≤ 0.6; the exam's own share: 0.3 of it in term, all of it from 21 down to 7 days, statements ≤ 0.3; cases ticked from 2 partners", eq(P.format, { defaultClosedShare: 0.2, statementShare: 0.15,
  termClosedMax: 0.3, runupClosedMax: 0.6, examFormatDeepDays: 14, longAnswerOpenShare: 0.25, examShareTerm: 0.3, examShareRampDays: 21, examShareFullDays: 7, statementShareMax: 0.3,
  caseTicks: true, caseMinPartners: 2 }));
check("mock E−10…E−5, target E−7", eq(P.mock, { windowFrom: 10, windowTo: 5, targetOffset: 7, perDay: 1, defaultMinutes: 60, blueprintLeadDays: 9, authorLeadDays: 7 }));
check("the owner's budget (P3d): Mon–Sat 120, Sunday 60, Christmas ≤ 120, exam time 240 with a 14-day lecture-free lead, ≤ 240 a day; no proposals",
  eq(P.calendar, { weekdayMinutes: [120, 120, 120, 120, 120, 120, 60], xmasMinutes: 120, examMinutes: 240, examLeadDays: 14, maxDayMinutes: 240 }));
check("window E−10…E−2 at 60 %, sweeps E−21…E−11", eq(P.window, { from: 10, to: 2, share: 0.6, t3SweepFrom: 21, t3SweepTo: 11, t3PerModuleDay: 12,
  teilPullDays: 5, teilPullMinutes: 15 }));
const T = P.team;
check("coalesce 8 after a 30 s hold (D4), poll kick 2 min, ≤ 3 lanes, slices 45/55 min, lease 90 s", T.microCoalesce === 8 && T.microHoldMs === 30_000 && T.pollStaleMs === 120_000 && T.maxAboLanes === 3 &&
  T.sliceLaunchMs === 2_700_000 && T.sliceHardMs === 3_300_000 && T.drainerLeaseMs === 90_000 && T.drainerBeatMs === 20_000);
check("sitting 15 min; background after 3 min quiet or 20 min waiting", T.sittingMs === 900_000 && T.sittingQuietMs === 180_000 &&
  T.backgroundMaxWaitMs === 1_200_000);
// P6b (real-run finding 5): ≈ 768k output tokens was one 49-slide lecture's knowledge pipeline
// (EoAI26-02, 2026-09-26); the warning sits at ≈ 1.5 × that and never stops a run.
check("a build warns above 1.2M output tokens or 24k a text page, whichever is more (P6b: ≈ 1.5 × the measured 768k, 15.7k a slide)",
  T.lectureOutputTokenBudget === 1_200_000 && T.outputTokensPerTextPage === 24_000);
check("P9b: one transcriber call reads up to 12 picture-body pages", T.transcribePagesPerCall === 12);
check("weekly 2 × 2, relearn 8 a day, 3 stages", eq(P.weekly, { modulesPerWeek: 2, itemsPerModule: 2 }) && P.relearn.targetsPerDay === 8 && P.procedure.stages === 3);
// the sim's levers on a copy
const varied: ConceptPolicy = {
  ...P, kern: { ...P.kern, capDefault: 3 },
  depth: { ...P.depth, minGapStudyDays: 4, fullKinds: ["Study", "Theory", "Method", "Construct"] },
  memory: { ...P.memory, intakeOffsets: { T1: [1], T2: [2, 4] } },
};
check("a varied copy is a ConceptPolicy the rules read", varied.kern.capDefault === 3 && P.kern.capDefault === 2 &&
  depthTargetFor("Construct", true, varied.depth) === 4 && depthTargetFor("Construct", true, P.depth) === 3);
// AppConfig.conceptKernCap is null until he picks on the stepper: the default lives only in the
// policy, so the sim's Kern decision (P3b: 2) is one edit that reaches every such account.
check("Kern cap: null/absent → the policy default; his pick rounded and clamped 1–6",
  kernCapOf(null) === P.kern.capDefault && kernCapOf(undefined) === P.kern.capDefault && kernCapOf(3) === 3 && kernCapOf(6) === 6 &&
  kernCapOf(0) === 1 && kernCapOf(-2) === 1 && kernCapOf(9) === 6 && kernCapOf(2.6) === 3 && kernCapOf(Number.NaN) === P.kern.capDefault);
check("Kern cap: a varied default reaches every unset account, never a pick",
  kernCapOf(null, varied.kern) === 3 && kernCapOf(undefined, varied.kern) === 3 && kernCapOf(5, varied.kern) === 5);
const K4 = { ...P.kern, adaptiveSteps: [{ weekdayMinutes: 75, cap: 3 }, { weekdayMinutes: 100, cap: 4 }] }, off = { ...K4, adaptive: false };
check("adaptive Kern cap (P3c, P3d step 90): unset → the largest step his weekday budget reaches; a pick wins; off or no budget → the default",
  kernCapOf(null, P.kern, 60) === 2 && kernCapOf(null, P.kern, 89) === 2 && kernCapOf(null, P.kern, 90) === 3 && kernCapOf(null, P.kern, 120) === 3 && kernCapOf(null, P.kern) === 2 &&
  kernCapOf(null, K4, 99) === 3 && kernCapOf(null, K4, 100) === 4 && kernCapOf(1, K4, 120) === 1 && kernCapOf(null, off, 120) === 2);
check("weekday budget: the mean of Mon–Fri study days (an exam or off day left out), null without one",
  weekdayBudgetOf([0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, minutes: [75, 75, 0, 45, 45, 45, 0][w] }))) === 60 &&
  weekdayBudgetOf([{ weekday: 5, minutes: 45 }, { weekday: 2, minutes: 0 }]) === null);
{
  const O = { ...P.facts, t1PerLecture: 20, t1Adaptive: false, t1LateDays: 0, t2Role: "spaced" as const, t3Role: "sweep" as const };
  const cap = (w: number, n: number, d: number | null, f: ConceptPolicy["facts"] = P.facts) => t1CapOf({ weeklyMinutes: w, uploadsPerWeek: n, daysToExam: d }, f);
  const P3B = { ...P.facts, t1BudgetMinutesPerFact: 5.75, t1LateShare: 0.4, t1LateMin: 3 }, P3C = { ...P.facts, t1CapRange: [4, 14] };
  check("non-core T1 cap: ⌊next 7 days' minutes ÷ (uploads × 7.25)⌋ in 4…25 (P3c 4…14); ≤ 35 days before the exam max(t1LateMin 1, 0.2 × cap); no rate → t1PerLecture; P3b 5.75/0.4/3; decision 20: 20 flat",
    cap(780, 6, 60) === 17 && cap(780, 9, 60) === 11 && cap(780, 6, 30) === 3 && cap(2000, 6, 60) === 25 && cap(2000, 6, 60, P3C) === 14 && cap(780, 6, 60, P3C) === 14 &&
    cap(345, 6, 60) === 7 && cap(345, 6, null) === 7 && cap(345, 9, 60) === 5 && cap(420, 6, 60) === 9 && cap(60, 9, 60) === 4 &&
    cap(345, 6, 35) === 1 && cap(345, 9, 20, { ...P.facts, t1LateMin: 2 }) === 2 && cap(345, 6, 36) === 7 && cap(345, 6, -1) === 7 && cap(345, 0, 60) === 10 && cap(345, 6, 10, O) === 20 &&
    cap(345, 6, 60, P3B) === 10 && cap(345, 9, 60, P3B) === 6 && cap(345, 6, 35, P3B) === 4 && cap(345, 9, 20, P3B) === 3);
  check("upload rate: the mean of the last 4 completed weeks with an upload (a break never dilutes it); before any, the fallback, ≥ 1",
    uploadsPerWeekOf([6, 6, 6, 6], 1) === 6 && uploadsPerWeekOf([9, 9, 0, 0, 9], 1) === 9 && uploadsPerWeekOf([2, 6, 6, 6, 6], 1) === 6 && uploadsPerWeekOf([3, 6], 1) === 4.5 &&
    uploadsPerWeekOf([], 6) === 6 && uploadsPerWeekOf([0, 0], 0) === 1 && uploadsPerWeekOf([8, 4], 6, { ...P.facts, t1RateWeeks: 1 }) === 4);
  // P9b (orchestrator decision a): the week's T1 budget split by content pages, a hard ceiling per upload
  const pcap = (w: number, pages: number | null, perWeek: number | null, d: number | null = 60, f: ConceptPolicy["facts"] = P.facts) =>
    t1CapOf({ weeklyMinutes: w, uploadsPerWeek: 6, daysToExam: d, contentPages: pages, pagesPerWeek: perWeek }, f);
  check("P9b page share: ⌊weekly minutes × pages ÷ (pages a week × 7.25)⌋ in 4…40 (a 42-page deck = the even split, 69 → 29, 20 → 8, 150 → the ceiling); the late cap after it",
    pcap(780, 42, 252) === 17 && pcap(780, 69, 252) === 29 && pcap(780, 20, 252) === 8 && pcap(780, 5, 252) === 4 && pcap(780, 150, 252) === 40 &&
    pcap(1140, 70, 252) === 40 && pcap(1140, 60, 252) === 37 && pcap(2000, 42, 252) === 40 && cap(2000, 6, 60) === 25 && pcap(780, 69, 252, 30) === 6 && pcap(780, 69, 252, 36) === 29 &&
    pcap(780, 69, 252, 60, { ...P.facts, t1UploadCeiling: 20 }) === 20);
  check("P9b: no page count, no page rate, 0 pages or t1PageShare off → today's even split exactly; t1Adaptive off → t1PerLecture",
    pcap(780, null, 252) === 17 && pcap(780, 69, null) === 17 && pcap(780, 0, 252) === 17 && pcap(780, 69, 252, 60, { ...P.facts, t1PageShare: false }) === 17 &&
    pcap(780, 69, 252, 60, { ...P.facts, t1Adaptive: false }) === 10 && [345, 420, 780, 2000].every((w) => pcap(w, null, null) === cap(w, 6, 60)));
  const t2 = (pages: number | null, perWeek: number | null, uploads = 6, f: ConceptPolicy["facts"] = P.facts) => t2CapOf({ uploadsPerWeek: uploads, contentPages: pages, pagesPerWeek: perWeek }, f);
  check("P9b review: T2 = ⌊t2PerLecture × uploads a week × pages ÷ pages a week⌋ in 5…25 (a 42-page deck keeps 10, 66 → 15, 20 → 5); no page count or t2PageShare off → t2PerLecture",
    t2(42, 252) === 10 && t2(66, 252) === 15 && t2(20, 252) === 5 && t2(150, 252) === 25 && t2(42, 42, 1) === 10 && t2(null, 252) === 10 && t2(66, null) === 10
    && t2(66, 252, 0) === 10 && t2(66, 252, 6, { ...P.facts, t2PageShare: false }) === 10);
  check("P9b page rate: the mean content pages of the last 4 completed weeks with an upload; before any, the fallback uploads (≥ 1) × 42 pages",
    pagesPerWeekOf([252, 252, 252, 252], 6) === 252 && pagesPerWeekOf([400, 300, 0, 200, 100, 280], 6) === 220 && pagesPerWeekOf([], 6) === 252 &&
    pagesPerWeekOf([], 0) === 42 && pagesPerWeekOf([0, 0], 4) === 168 && pagesPerWeekOf([100, 50], 6, { ...P.facts, t1RateWeeks: 1 }) === 50);
  const REC = { ...P.facts, t2Role: "recognition" as const };
  check("fact roles: T1 spaced, T3 library by default; P3c: T2 recognition sweeps at any minutes; decision 20: T2 spaced, T3 sweeps",
    factRoleOf("T1") === "spaced" && factRoleOf("T3") === "library" && factRoleOf("T2", REC, 500) === "sweep" &&
    factRoleOf("T1", O) === "spaced" && factRoleOf("T2", O) === "spaced" && factRoleOf("T3", O) === "sweep");
  check("adaptive T2 by default (P3d): spaced from 110 minutes per upload (130 at his budget and 6 uploads), else (or unknown) sweeps; T1 and T3 unchanged",
    factRoleOf("T2", P.facts, 110) === "spaced" && factRoleOf("T2", P.facts, 130) === "spaced" && factRoleOf("T2", P.facts, 109.9) === "sweep" && factRoleOf("T2") === "sweep" &&
    factRoleOf("T2", P.facts, 780 / 9) === "sweep" && factRoleOf("T1", P.facts, 50) === "spaced" && factRoleOf("T3", P.facts, 500) === "library");
}
{
  const on = P.depth, off = { ...P.depth, fullAdaptive: false, fullLateDays: 0 }, slots = (m: number | null, d: number | null, dp: ConceptPolicy["depth"] = on) => fullSlotsOf({ minutesPerUpload: m, daysToExam: d }, dp);
  check("depth-4 slots (P3d, on by default): 1 from 110, 2 from 125 minutes per upload; none ≤ 49 days before the exam; never below fullPerLecture; off → fullPerLecture (0)",
    slots(500, 100, off) === 0 && slots(130, 100, { ...off, fullPerLecture: 2 }) === 2 && slots(109, 100) === 0 && slots(110, 100) === 1 && slots(124.9, 100) === 1 && slots(100, 100) === 0 &&
    slots(125, 100) === 2 && slots(190, null) === 2 && slots(130, 49) === 0 && slots(130, 50) === 2 && slots(130, -3) === 2 && slots(null, 100) === 0 &&
    slots(90, 100, { ...on, fullPerLecture: 1 }) === 1 && slots(130, 10, { ...on, fullLateDays: 0 }) === 2);
}

// §2 roles and run caps
console.log("roles and run caps");
const KNOW: TeamRole[] = ["goal_reader", "reader", "transcriber", "builder", "verifier", "linker", "reviser"];
const AUTHOR: TeamRole[] = ["author_quick", "author_depth", "author_closed", "author_relearn", "author_holdout", "author_procedure", "author_integration", "item_check"];
const GRADE: TeamRole[] = ["grader_micro", "grader_deep", "grader_audit", "appeal"];
const HALL: TeamRole[] = ["hall_memo"], ATTACH: TeamRole[] = ["attach_reader"], LEAD: TeamRole[] = ["lead"], BRIEF: TeamRole[] = ["brief_design"], TUTORS: TeamRole[] = ["tutor", "author_follow"];
check("25 roles = knowledge (the goal reader first) + authoring + grading + the Hörsaal memo + the attach reader (2026-10-28) + the team lead (2026-11-28) + the brief director (2026-11-29) + the module tutor and the follow-up author (last, 2026-12-30); 6 code roles apart", eq(Object.keys(R).sort(), [...KNOW, ...AUTHOR, ...GRADE, ...HALL, ...ATTACH, ...LEAD, ...BRIEF, ...TUTORS].sort()) &&
  TEAM_ROLES.length === 25 && TEAM_ROLES[0] === "goal_reader" && eq(TEAM_ROLES.slice(-6), [...HALL, ...ATTACH, ...LEAD, ...BRIEF, ...TUTORS]) && CODE_ROLES.length === 6 && CODE_ROLES.every((c) => !(TEAM_ROLES as readonly string[]).includes(c)));
check("decision (c): KNOWLEDGE_PRO_TIERS puts the verifier and the construct builder on pro; ROLE_STATIC.verifier follows it",
  KNOWLEDGE_PRO_TIERS.verifier && KNOWLEDGE_PRO_TIERS.constructBuilder && knowledgeTier("verifier") === "pro" && knowledgeTier("constructBuilder") === "pro" &&
  R.verifier.tier === knowledgeTier("verifier"));
check("flash: the goal reader, item check, quick author, micro grader (the verifier only when KNOWLEDGE_PRO_TIERS sends it back)", eq(TEAM_ROLES.filter((r) => R[r].tier === "flash").sort(),
  ["attach_reader", "author_follow", "author_quick", "brief_design", "goal_reader", "grader_micro", "hall_memo", "item_check", "lead", "tutor", ...(KNOWLEDGE_PRO_TIERS.verifier ? [] : ["verifier"])].sort()));
check("the Hörsaal memo (2026-10-19): flash in the hall phase, degrades, composes concept_hall_memo + concept_language",
  R.hall_memo.tier === "flash" && R.hall_memo.phase === "hall" && R.hall_memo.onFail === "degrade" && R.hall_memo.stepKey === "next_quiz" &&
  R.hall_memo.meterLabel === "concept_team_hall_memo" && eq([...R.hall_memo.promptKeys], ["concept_hall_memo", "concept_language"]));
check("the attach reader (2026-10-28): flash in the read phase, degrades, composes concept_attach{scope} (\"\" a lecture's file, \"_module\" a module seminar, 2026-11-05) + concept_grounding; cap 4 (two passes, B1)",
  R.attach_reader.tier === "flash" && R.attach_reader.phase === "read" && R.attach_reader.onFail === "degrade" && R.attach_reader.stepKey === "blueprint" &&
  R.attach_reader.meterLabel === "concept_team_attach" && eq([...R.attach_reader.promptKeys], ["concept_attach{scope}", "concept_grounding"]) && TEAM_RUN_CAPS.attach === 4);
check("a hall run's cap: twice its pages (one call per page, at most 120); no usable page count = 1 page; TEAM_RUN_CAPS.hall per page",
  hallRunCap(24) === 48 && hallRunCap(1) === 2 && hallRunCap(500) === 240 && hallRunCap(0) === 2 && hallRunCap(Number.NaN) === 2 &&
  hallMemoPages(24.7) === 24 && hallMemoPages(500) === 120 && teamRunCap("hall", 500) === TEAM_RUN_CAPS.hall && TEAM_RUN_CAPS.hall === 2);
check("the goal reader (2026-10-15): flash in the read phase, degrades, composes concept_goals + concept_grounding; the reader adds concept_read_goals",
  R.goal_reader.tier === "flash" && R.goal_reader.phase === "read" && R.goal_reader.onFail === "degrade" && R.goal_reader.meterLabel === "concept_team_goals" &&
  eq([...R.goal_reader.promptKeys], ["concept_goals", "concept_grounding"]) && eq([...R.reader.promptKeys], ["concept_read", "concept_read_goals", "concept_grounding"]));
check("decision (b): the transcriber reads on pro in the read phase, degrades, composes concept_transcribe + concept_grounding",
  R.transcriber.tier === "pro" && R.transcriber.stepKey === "blueprint" && R.transcriber.phase === "read" && R.transcriber.onFail === "degrade" &&
  R.transcriber.meterLabel === "concept_team_transcriber" && eq([...R.transcriber.promptKeys], ["concept_transcribe", "concept_grounding"]) &&
  TEAM_ROLES.indexOf("transcriber") === TEAM_ROLES.indexOf("reader") + 1);
const keysOf = (roles: TeamRole[]) => [...new Set(roles.map((r) => R[r].stepKey))];
const stepKeys = new Set(PIPELINE_STEPS.map((s) => s.key));
check("step keys by family, flash topic_scan, all existing",
  eq(keysOf(KNOW), ["blueprint"]) && eq(keysOf(AUTHOR), ["next_quiz"]) && eq(keysOf(GRADE), ["copruefer"]) && FLASH_STEP_KEY === "topic_scan" &&
  [...keysOf([...TEAM_ROLES]), FLASH_STEP_KEY].every((k) => stepKeys.has(k)));
const labels = TEAM_ROLES.map((r) => R[r].meterLabel);
check("one real meter label per role, every team label used", new Set(labels).size === 25 &&
  labels.every((l) => (METER as readonly string[]).includes(l)) && R.appeal.meterLabel === "concept_appeal" &&
  METER.filter((l) => l.startsWith("concept_team_")).every((l) => labels.includes(l)));
check("only the reader fails its run; 3 attempts; priors",
  TEAM_ROLES.every((r) => (R[r].onFail === "fail_run") === (r === "reader") && R[r].maxAttempts === 3 && R[r].p95Ms > R[r].p50Ms && R[r].p50Ms > 0) &&
  R.reader.p50Ms === 150_000 && R.reader.p95Ms === 270_000 && R.grader_micro.p50Ms === 90_000 && R.grader_micro.p95Ms === 160_000);
check("only the micro grader coalesces, up to the policy's 8", R.grader_micro.coalesce?.max === T.microCoalesce &&
  TEAM_ROLES.filter((r) => R[r].coalesce).length === 1);
const last = (r: TeamRole) => R[r].promptKeys[R[r].promptKeys.length - 1];
check("knowledge prompts end with grounding, the others with concept_language",
  [...KNOW, ...ATTACH].every((r) => last(r) === "concept_grounding" && !R[r].promptKeys.includes("concept_language")) &&
  [...AUTHOR, ...GRADE, ...HALL].every((r) => last(r) === "concept_language") &&
  eq(R.builder.promptKeys, ["concept_build", "concept_build_{family}", "concept_build_output", "concept_grounding"]));
check("class 0 interactive … 5 backfill; parked is not terminal", PRIORITY_CLASS.interactive === 0 && PRIORITY_CLASS.backfill === 5 &&
  eq([...TERMINAL_TASK_STATUSES].sort(), ["cancelled", "done", "failed", "skipped"]));
// [owner, 2026-10-23] a Runde's grade run 80: every typed answer reaches the AI (D4); [2026-12-30] a night 38: 30 and the tutors' 8
check("fixed caps", eq(TEAM_RUN_CAPS, { upload: 40, import: 40, sheet: 20, grade: 80, mock: 40, appeal: 3, merge: 4, night: 38, week: 12, reverify: 10, hall: 2, attach: 4, brief: 3 }));
check("upload 40 per started 30 text pages, ≤ 120", eq([1, 30, 31, 60, 61, 90, 400].map((n) => teamRunCap("upload", n)), [40, 40, 80, 80, 120, 120, 120]));
check("no usable page count = 1 page; other kinds ignore pages", [undefined, 0, -3, Number.NaN, Infinity].every((n) => teamRunCap("upload", n) === 40) &&
  (Object.keys(TEAM_RUN_CAPS) as RunKind[]).filter((k) => k !== "upload").every((k) => teamRunCap(k, 500) === TEAM_RUN_CAPS[k]));
check("upload phases read … depth, DE and EN", eq(TEAM_UPLOAD_PHASES.map((p) => p.key), ["read", "facts", "check", "quick", "link", "depth"]) &&
  TEAM_UPLOAD_PHASES[0].de === "Lesen" && TEAM_UPLOAD_PHASES[5].en === "Deep questions" && TEAM_UPLOAD_PHASES.every((p) => p.de && p.en && p.de !== p.en));

// §3 the ladder contract, byte-equal (engine "ladder" behaves as at a190c7e)
console.log("ladder contract");
const LADDER_DE = ["Konzepte und Karten aus deinem Material", "Im Archiv gespeichert", "Konzepte gespeichert", "Erste Fragen geschrieben", "Geplant"];
const LADDER_EN = ["Concepts and cards from your material", "Saved to your archive", "Concepts saved", "First questions written", "Scheduled"];
check("ladder labels unchanged, with and without the engine", eq(conceptUploadSteps("german"), LADDER_DE) && eq(conceptUploadSteps("english"), LADDER_EN) &&
  conceptUploadSteps("german", "ladder") === CONCEPT_UPLOAD_STEPS.de && conceptUploadSteps("english", "ladder") === CONCEPT_UPLOAD_STEPS.en);
check("team labels only for engine team; English only for \"english\"",
  eq(conceptUploadSteps("german", "team"), ["Folien Seite für Seite gelesen", "Vorlesung kartiert", "Fakten aus den Folien", "Gegen die Folien geprüft", "Karten gebaut und geplant"]) &&
  conceptUploadSteps("english", "team") === CONCEPT_TEAM_UPLOAD_STEPS.en && CONCEPT_TEAM_UPLOAD_STEPS.en[4] === "Cards built and scheduled" &&
  conceptUploadSteps("de", "team") === CONCEPT_TEAM_UPLOAD_STEPS.de && CONCEPT_TEAM_UPLOAD_STEPS.en.length === 5 && CONCEPT_UPLOAD_DONE_STEP === 6);
check("ladder budget and labels unchanged; 24 team labels appended (P9b the transcriber's, the goal reader's, the Hörsaal memo's, 2026-10-28 the attach reader's, 2026-11-28 the team lead's, 2026-11-29 the brief director's, 2026-12-30 the module tutor's and the follow-up author's last)", eq(CONCEPT_CALL_BUDGET, { upload: 2, batch: 2, refill: 1, appeal: 1 }) &&
  eq(METER.slice(0, 4), ["concept_inventory", "concept_questions", "concept_grade", "concept_appeal"]) && METER.length === 28 &&
  new Set(METER).size === 28 && METER.slice(4).every((l) => l.startsWith("concept_team_")) && METER[20] === "concept_team_transcriber" && METER[21] === "concept_team_goals" &&
  METER[22] === "concept_team_hall_memo" && METER[23] === "concept_team_attach" && METER[24] === "concept_team_lead" && METER[25] === "concept_team_brief_design" &&
  METER[26] === "concept_team_tutor" && METER[27] === "concept_team_follow");
const libraryCount = (r: ConceptLibraryResponse) => (r.engine === "team" ? r.modules.length + r.lectures.length : r.lectures.length);
check("library answers told apart by engine", libraryCount({ lectures: [] }) === 0 && libraryCount({ engine: "team", modules: [], lectures: [] }) === 0);

// §6 the exam profile
console.log("exam profile");
const form = (o: Record<string, unknown> = {}) => ({ semester: 1, subjectMain: "M1 Statistik I", ...o });
const ok = validateProfile(form({ formatMix: { sc: 20, open_short: 40, calc: 40, mc: 0 }, durationMin: 90, aids: [" Taschenrechner ", "taschenrechner", ""],
  software: "r", confirmedAt: "2026-10-01T08:00:00+02:00" }));
check("valid: code derived, 0 shares dropped, aids cleaned, instant ISO", ok.ok && ok.profile.moduleCode === "M1" && ok.profile.teil === 0 &&
  eq(ok.profile.formatMix, { sc: 20, open_short: 40, calc: 40 }) && eq(ok.profile.aids, ["Taschenrechner"]) &&
  ok.profile.confirmedAt === "2026-10-01T06:00:00.000Z" && ok.profile.teilScope === "own" && ok.profile.literature.slides && ok.profile.id === null);
const empty = validateProfile(form());
check("empty format valid (unknown), defaults filled", empty.ok && eq(empty.profile.formatMix, {}) && empty.profile.durationMin === null &&
  empty.profile.software === null && empty.profile.source === null && empty.profile.note === "" && empty.profile.confirmedAt === null);
const refused = (o: Record<string, unknown>, existing: Pick<ModuleProfile, "id" | "moduleCode" | "teil">[] = []) => !validateProfile(form(o), existing).ok;
check("refused mixes: sum ≠ 100, not steps of 5, range, unknown, fraction, list",
  [{ sc: 50, calc: 40 }, { sc: 52, calc: 48 }, { sc: 110, calc: -10 }, { essay: 100 }, { sc: 50.5, calc: 49.5 }, [100]].every((formatMix) => refused({ formatMix })));
check("refused: duration ∉ 10–240, > 10 aids, aid > 60, > 20 chapters", refused({ durationMin: 5 }) && refused({ durationMin: 241 }) &&
  refused({ durationMin: 90.5 }) && !refused({ durationMin: 240 }) && refused({ aids: Array.from({ length: 11 }, (_, i) => `Formelsammlung ${i}`) }) &&
  refused({ aids: ["x".repeat(61)] }) && refused({ literature: { slides: true, chapters: Array.from({ length: 21 }, (_, i) => `Kapitel ${i + 1}`) } }));
check("refused: Teil, codes > 20, cumulative outside Teil II, bad fields",
  [{ teil: 3 }, { teil: "1" }, { moduleCode: "M".repeat(21) }, { successorCode: "S".repeat(21) }, { teilScope: "cumulative", teil: 1 }, { software: "excel" },
    { source: "rumour" }, { semester: 0 }, { subjectMain: "" }, { confirmedAt: "gestern" }].every((o) => refused(o)) && !refused({ teilScope: "cumulative", teil: 2 }) &&
  !validateProfile(null).ok && !validateProfile([form()]).ok);
const existing = [{ id: "p1", moduleCode: "M24", teil: 1 as const }];
const m24 = (o: Record<string, unknown>) => refused({ subjectMain: "M24 Statistik II", ...o }, existing);
check("a second (code, Teil) is refused; Teil II and re-saving p1 are not", m24({ teil: 1 }) && m24({ moduleCode: "m24", teil: 1 }) &&
  !m24({ teil: 2 }) && !m24({ id: "p1", teil: 1 }));
const typed = (moduleCode: string) => { const r = validateProfile(form({ moduleCode })); return r.ok ? r.profile.moduleCode : null; };
check("a typed HMU code is upper-cased (joins the lectures); others as typed", eq([" m7 ", "M7", "Stat-B", ""].map(typed), ["M7", "M7", "Stat-B", "M1"]));
check("mix validity: empty or 100 in steps of 5", formatMixValid({}) && formatMixValid({ sc: 0 }) && !formatMixValid({ sc: 95 }) &&
  !formatMixValid({ sc: 33, open_short: 67 }) && formatMixSum({ sc: 20, case: 40 }) === 60 && EXAM_FORMATS.length === 9);
check("default mixes: content 20/40/40, statistics 35/15/30/20", eq(DEFAULT_CONTENT_MIX, { sc: 20, open_short: 40, case: 40 }) &&
  eq(DEFAULT_STATS_MIX, { calc: 35, output: 15, open_short: 30, sc: 20 }) && formatMixValid(DEFAULT_CONTENT_MIX) && formatMixValid(DEFAULT_STATS_MIX));
const mix = { sc: 10, mc: 10, kprim: 5, statement: 5, open_short: 30, case: 10, open_long: 10, calc: 15, output: 5 };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
check("closed (with statements) 0.3, open 0.5, calc 0.2", near(closedShare(mix), 0.3) && near(openShare(mix), 0.5) && near(calcShare(mix), 0.2) && closedShare({}) === 0);
const at = "2026-10-01T06:00:00.000Z";
const profile = (o: Partial<ModuleProfile>): ModuleProfile => ({ ...(empty.ok ? empty.profile : ({} as ModuleProfile)), ...o });
const practice = (p: ModuleProfile | null) => practiceClosedShare(p, P.format);
check("practice: none, unconfirmed or unknown format → labelled 20 %",
  [null, profile({ formatMix: { sc: 100 } }), profile({ formatMix: {}, confirmedAt: at })].every((p) => eq(practice(p), { share: 0.2, labelledDefault: true })));
check("practice: confirmed → (sc+mc+kprim)/100, statements outside, 0 allowed",
  eq(practice(profile({ formatMix: mix, confirmedAt: at })), { share: 0.25, labelledDefault: false }) &&
  eq(practice(profile({ formatMix: { open_short: 60, case: 40 }, confirmedAt: at })), { share: 0, labelledDefault: false }));
check("effective mix: confirmed own, else statistics or content default",
  eq(effectiveMix(profile({ formatMix: { calc: 100 }, confirmedAt: at })), { calc: 100 }) && eq(effectiveMix(profile({ software: "spss" })), DEFAULT_STATS_MIX) &&
  eq(effectiveMix(null, true), DEFAULT_STATS_MIX) && eq(effectiveMix(profile({ software: "none" })), DEFAULT_CONTENT_MIX) && effectiveMix(null) !== DEFAULT_CONTENT_MIX);

// §7 calendar day numbers (pure UTC, the numbering of concept-days.ts)
console.log("calendar day numbers");
check("day 0 = 1970-01-01 (Thu); Mon = 0 … Sun = 6, also before 1970", dayOfIso("1970-01-01") === 0 && weekdayOf(0) === 3 &&
  weekdayOf(dayOfIso("2026-10-05")) === 0 && weekdayOf(dayOfIso("2026-10-11")) === 6 && weekdayOf(dayOfIso("1969-12-31")) === 2 && weekdayOf(-7) === 3);
let same = true;
for (let d = dayOfIso("2026-01-01"); d <= dayOfIso("2028-12-31") && same; d++) same = dayOfIso(isoOfDay(d)) === d && examDayOfIso(isoOfDay(d)) === d;
check("round trip = the exam layer's numbering, 2026–2028 (DST, leap day)", same && isoOfDay(dayOfIso("2028-02-29")) === "2028-02-29");
check("not a date: loud", throws(() => dayOfIso("2026-02-30")) && throws(() => dayOfIso("26-10-05")) && throws(() => isoOfDay(1.5)) &&
  !isIsoDay("2026-13-01") && isIsoDay("2026-12-24") && !isIsoDay(20261224));

// §8 a module typed with its own shapes fits the registry without `any`
console.log("role registry");
const meanModule: TeamRoleModule<{ values: number[] }, { mean: number }> = {
  role: "verifier",
  compose: async (_ctx, task) => ({ request: { contents: [{ role: "user", parts: [{ text: task.input.values.join(" ") }] }], config: { systemInstruction: "" } }, promptHash: "h" }),
  parse: (raw) => ({ ok: true, value: { mean: Number(raw.replace(",", ".")) }, missingKeys: [], truncated: false, warnings: [] }),
  narrow: (task, missing) => (missing.length ? { key: `${task.key}:r1`, role: task.role, priorityClass: task.priorityClass, input: task.input } : null),
  reduce: async (_ctx, _task, parsed) => ({ status: parsed.mean >= 0 ? "done" : "degraded", followUps: [], warnings: [] }),
};
const inRegistry: TeamRoleRegistry["verifier"] = meanModule;
const stored: TaskRecord<unknown> = {
  id: "t1", runId: "r1", userId: "u1", key: "verify:0", role: "verifier", tier: null, groupKey: null, priorityClass: 2, priority: 0, status: "running",
  deps: [], attempts: 1, maxAttempts: 3, calls: 1, parkCount: 0, input: { values: [2, 4, 6] }, output: "4,0", parsed: null, reducedAt: null,
  laneId: null, avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
};
const parsed = inRegistry.parse("4,0", stored);
check("a typed module sits in the registry and handles a stored task", parsed.ok && eq(parsed.value, { mean: 4 }) &&
  inRegistry.narrow?.(stored, ["C1"])?.key === "verify:0:r1");

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptcontracts checks passed");
