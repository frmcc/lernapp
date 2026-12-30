// dev · Konzept-Lernen team engine: the semester simulation (E1), real scheduler modules under varied CONCEPT_POLICY copies
/**
 * concept-semester-sim.ts — how the team engine's scheduler carries one psychology term, run
 * before any knowledge cap is coded (book §10.2 E1, docs/concepts-schedule.md). A report, never a
 * gate: the owner picks the levers (D40); every default stays in CONCEPT_POLICY.
 *
 *   npx tsx scripts/concept-semester-sim.ts [--seeds 200] [--out dir] [--only "A,C,C·K3"] [--first-seed 1] [--jobs n]
 *
 * Policy "C" (the defaults, since P3d at the owner's budget), its variants, "C·P3c" (the P3c
 * defaults) and "O20" (decision 20's dials, the P3 defaults before the P3b tuning) run the REAL pure modules — concept-memory, concept-depth, concept-calendar,
 * concept-minutes, concept-rounds, concept-window, concept-mocks — under a fresh copy of
 * CONCEPT_POLICY each; policy "A" is the ladder as live (concept-ladder, concept-exam,
 * concept-plan: A cap 6, 60 questions a day, exam pulls; the B/C ride-along promotions are left
 * out). No database, no model, no clock. Writes report.md and summary.json to --out (default: a
 * folder in the system temp dir) and prints the lever table and the drops per period. `--jobs`
 * runs variants on that many child processes (default: half the cores); the report is the same
 * byte for byte whatever the number.
 *
 * Scenario (v2-design/psych-review-2026-09-25/evidence/semester-sim.ts): term 05.10.2026–04.02.2027,
 * Christmas break 21.12.–03.01., six modules M1 M3 M5 M8 M24 M25 with Klausuren 08.–26.02.2027,
 * one upload per module and week (BASE 6 a week; the „·high“ variants 9); per upload the policy's
 * caps and roles (T1 by `t1CapOf` at the measured rate; Kern = `kernCapOf` over the week's weekday
 * budget, KINDs rotating, each with one T1 fact per core facet on top of the T1 cap; depth-4 slots
 * `fullSlotsOf` and the T2 role `factRoleOf` by the minutes per upload). Every item exists
 * when it is planned (authoring always keeps up); no procedures, appeals or reports; weekly
 * integration items (P3d) cost their minutes on lecture-term Saturdays and credit nothing; exam
 * profiles unconfirmed (the labelled 20 % single-choice default) — but in „C·sc50“ and „C·sc100“
 * [owner, 2026-11-24], where every module's profile is confirmed 50 % and 100 % single choice. The same day's
 * „·u10“ variants: his 10 uploads a week, „Nur T1“ in every module, and past semesters' minutes off each study day
 * (scripts/concept-semester-sim-variants.ts › pastMinutesOf).
 *
 * Deck sizes [P9b]: every upload has a content-page count drawn from a triangular distribution on
 * 20–70 pages with mode 36 (mean 42; ≤ 30 pages 12.5 %, 31–50 64 %, > 50 23.5 %; his decks so far:
 * EoAI 49 slides, Hämatologie 69), from its own stream keyed by seed, module and day, so every
 * variant sees the same decks and the student's stream is untouched. C splits the week's T1 budget
 * by content pages (`t1CapOf` with `pagesPerWeekOf`, `facts.t1PageShare`) up to
 * `facts.t1UploadCeiling`; C·evenT1 restores the even split (P3d). The stress variants add two
 * 65–70-page decks in every third lecture week (3, 6, 9, 12; modules in turn) and one week of 9
 * uploads (week 8, the ·high timetable) — bursts the 4-week page rate only catches up with later.
 * „T1 by deck size“ reports T1 kept per upload by band (≤ 30, 31–50, > 50 content pages).
 *
 * Student (book §10.2): S = the memory dial fed with his TRUE results, true stability S* = S ×
 * e^N(0,0.35), × e^N(0,0.2) per growth; P(recall) = 0.9^(elapsed/S*), closed + (1 − P)/4; „geraten“
 * on 30 % of correct answers when P < 0.5; deep pass = recall × [0.85, 0.75, 0.70, 0.65] by depth,
 * − 0.1 on a route's first try. The scheduler sees graded results (micro flips 5 %, deep 8 %).
 * He does every planned item of every study day. [J] marks the sim's own priors.
 *
 * Sets [P9c]: a deck's named lists are set rows inside their tier's cap; the set load and the
 * member model: scripts/concept-semester-sim-sets.ts; „C·P9b“ restores the P9b load.
 *
 * Deterministic per seed (tests/test-concept-sim.ts): one mulberry32 stream per run, a fresh
 * policy copy per variant, nothing module-level is mutated, seeds added up in seed order. The
 * variants and their policy copies are scripts/concept-semester-sim-variants.ts (split at P9b).
 */
// SECTIONS (grep "^// §"): §1 scenario and student · §2 calendars and run statistics · §3 team engine (C) · §4 ladder (A) · §5 aggregate · §6 report · §7 CLI
import { fork } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONCEPT_POLICY, factRoleOf, fullSlotsOf, kernCapOf, pagesPerWeekOf, t1CapOf, t2CapOf, uploadsPerWeekOf, weekdayBudgetOf, type ConceptPolicy,
} from "../src/lib/concepts/concept-policy";
import { CORE_FACETS, type CardKind, type FactType, type Tier } from "../src/lib/concepts/concept-facts";
import { depthTargetFor, type ErrorRoute, type ItemFamily } from "../src/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "../src/lib/concepts/concept-item-types";
import type { Lane } from "../src/lib/concepts/study-views";
import { openDepthShare, practiceClosedShare } from "../src/lib/concepts/concept-profile";
import {
  TERM_WS2026, budgetFor, dayOfIso, defaultCalendar, isStudyDay, isoOfDay, nextStudyDayBy, studyDaysBetween, weekdayOf, type StudyCalendar,
} from "../src/lib/concepts/concept-calendar";
import {
  climbContextOf, decideMemory, deriveNextDay, derivedFloorDay, effectiveConfidence, intakeCriterionFor, intakeDayFor, isMemoryLeech, levelLadderDay, newState,
  pickForm, predictedRecall, setHitsNeeded, stableFraction, tierClassOf, type ItemForm, type MemoryState, type ReviewEvent,
} from "../src/lib/concepts/concept-memory";
import {
  coreEventFromDeep, creditCoreRecall, decideDeep, deepDue, depthComplete, depthOrderKey, depthPhaseOf, lastPassedDepth, remainingPasses, windowServe, type DeepDue, type DeepResult, type DepthState,
} from "../src/lib/concepts/concept-depth";
import { chronicDebt, estimateMinutes, expectedMinutes, minutesKeyOf, planStudyDay, type PlanItem, type PlanItemKind } from "../src/lib/concepts/concept-minutes";
import { groupIntoRounds, pairKeyOf, projectModuleRecall } from "../src/lib/concepts/concept-rounds";
import { planSprint, sprintDepthPolicy, sprintDepthState, sprintTarget } from "../src/lib/concepts/concept-sprint";
import { examPhase, examShareDraw, formMix, placeSweeps, placeWindowReviews, targetFor, windowConsumedBy } from "../src/lib/concepts/concept-window";
import { buildMockBlueprint, placeMocks } from "../src/lib/concepts/concept-mocks";
import { A_CAP_DEFAULT, applyRankCap, balanceDay, decideOutcome, type LadderState, type Rank, type RankInput } from "../src/lib/concepts/concept-ladder";
import { conceptMinutes, planDay, type PlanCycle } from "../src/lib/concepts/concept-plan";
import { consumeExamPulls, dueByExamPull, examDayFor, examFieldsStale, examRefFor, placeExamPulls, type ExamFields } from "../src/lib/concepts/concept-exam";
import { DAILY_CAP_DEFAULT } from "../src/lib/concepts/concept-contract";
import type { Stufe } from "../src/lib/concepts/concept-card";
import { VARIANTS, examProfileOf, pastMinutesOf, policyFor, type Variant } from "./concept-semester-sim-variants";
import {
  SET_COLUMNS, coreRowsOf, emptySetStats, minutesLine, minutesPriorOf, newMembers, setCells, setSuccess, updateMembers, uploadRowsOf, type Member, type SetStats,
} from "./concept-semester-sim-sets";

// §1 scenario and student
export const MODULES = ["M1", "M3", "M5", "M8", "M24", "M25"] as const;
export const EXAMS = ["2027-02-08", "2027-02-11", "2027-02-15", "2027-02-18", "2027-02-22", "2027-02-26"];
/** Lecture weekdays per module, Mon = 0 (the evidence sim's WEEKDAY_BASE / WEEKDAY_HIGH). */
const LECTURES_BASE = [[0], [1], [2], [3], [4], [1]];
const LECTURES_HIGH = [[0, 3], [1, 4], [2, 0], [3], [4], [1]];
/** [owner, 2026-11-24] „10 lectures a week at most“: four modules twice a week („·u10“). */
const LECTURES_TEN = [[0, 3], [1, 4], [2, 0], [3, 1], [4], [1]];
/** Kern KINDs rotate per upload, so the depth-4 Kern (Study/Theory/Method) move around. */
const KINDS: readonly CardKind[] = ["Theory", "Construct", "Study", "Definition", "Method", "Clinical"];
const LAST_DAY = dayOfIso("2027-02-26");
/** Report periods: [label, last ISO day]. */
const PERIODS: readonly (readonly [string, string])[] = [
  ["Oct 05–Nov 01", "2026-11-01"], ["Nov 02–Dec 20", "2026-12-20"], ["break", "2027-01-03"], ["Jan 04–Feb 04", "2027-02-04"],
  ["Feb 05–07", "2027-02-07"], ["exams Feb 08–26", "2027-02-26"],
];
/** Written before running (book §10.2) — reported, never enforced (O20). */
export const THRESHOLDS = { t1OverdueMax: 0.05, massingMax: 0.6, lateDepth3Min: 0.8 };
/** The P3b tuning's targets at the default budget (BASE; `high` for the „·high“ variants) — reported, never enforced. */
export const TARGETS = { t1Recall: 0.8, t1OverdueMax: 0.1, kernAll: 0.7, kernModule: 0.5, lateDepth3: 0.6, projGap: 0.05, demandMax: 1.1, high: { t1Recall: 0.7, kernAll: 0.4 } };
/** P3d's targets at the owner's budget (orchestrator notes, 2026-09-26): stricter, demand in EVERY period — reported, never enforced. */
export const TARGETS_P3D = { t1Recall: 0.85, t1OverdueMax: 0.05, kernAll: 0.8, kernModule: 0.65, lateDepth3: 0.8, projGap: 0.05, demandMax: 1.1, high: { t1Recall: 0.8, kernAll: 0.6 } };
/** [P9b] Content pages per upload: triangular on [min, max] with its mode (mean (min + mode + max) ÷ 3 = 42). */
export const DECK_PAGES = { min: 20, mode: 36, max: 70 };
/** [P9b] Deck bands of the report: ≤ 30, 31–50, > 50 content pages. */
export const DECK_BANDS: readonly { label: string; upTo: number }[] = [{ label: "≤ 30", upTo: 30 }, { label: "31–50", upTo: 50 }, { label: "> 50", upTo: Infinity }];
/** [P9b] The stress variants: two big decks in every third lecture week (modules in turn), one week at the ·high timetable. */
export const STRESS = { bigWeeks: [3, 6, 9, 12], bigDecks: 2, bigPages: [65, 70], highWeek: 8 } as const;
const bandOf = (pages: number) => DECK_BANDS.findIndex((b) => pages <= b.upTo);

/**
 * An upload's content pages, a pure function of (seed, module, day) — its own mulberry32 stream,
 * so every variant (and the student's stream) is unaffected by who else uploads: the triangular
 * draw of `DECK_PAGES`; under `stress` a 65–70-page deck for the stress week's two modules.
 */
export function deckPages(seed: number, m: number, day: number, stress = false): number {
  const rnd = mulberry32((Math.imul(seed, 0x9e3779b1) ^ Math.imul(m + 1, 0x85ebca6b) ^ Math.imul(day, 0xc2b2ae35)) | 0);
  const u = rnd();
  const w = weekOf(day), k = stress ? STRESS.bigWeeks.indexOf(w as (typeof STRESS.bigWeeks)[number]) : -1;
  if (k >= 0 && Array.from({ length: STRESS.bigDecks }, (_, j) => (k * STRESS.bigDecks + j) % MODULES.length).includes(m)) {
    return STRESS.bigPages[0] + Math.floor(u * (STRESS.bigPages[1] - STRESS.bigPages[0] + 1));
  }
  const { min, mode, max } = DECK_PAGES, split = (mode - min) / (max - min);
  const x = u < split ? min + Math.sqrt(u * (max - min) * (mode - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
  return Math.round(x);
}
const STUDENT = {
  stabilitySd: 0.35, growthSd: 0.2, guessShare: 0.3, guessBelow: 0.5, closedOptions: 4,
  deepPass: [0.85, 0.75, 0.7, 0.65], routeFirstTry: 0.1, microFlip: 0.05, deepFlip: 0.08,
  /** [J] a new fact right after the lecture, and on a requeue after feedback. */
  intakeFirst: 0.5, intakeRetry: 0.85,
  /** [J] share of deep passes with MASTERY ≥ 90 (audited, count twice); taps „sicher“ above this recall. */
  fastShare: 0.3, sureAbove: 0.8,
  /** [J] error routes of a failed deep item with the core recalled. */
  confusionShare: 0.3, methodShare: 0.2,
  /** [J, P9c] A set member's own difficulty around its set's (members of one list share its cue). */
  memberSd: 0.2,
};
/** His memory grows by decision 20's dial whatever the defaults or a variant's scheduler use (a
 *  memory lever moves the scheduler, never the student; the exam snap and the core's intake
 *  criterion are scheduler rules). */
const STUDENT_MEMORY: ConceptPolicy["memory"] = {
  ...CONCEPT_POLICY.memory, mult: { sure: 2.5, unsure: 1.6, guess: 1.2 }, closedCap: 1.3, lapseKeep: 0.25, initialStability: 1, maxStability: 365,
  maxIntervalDays: 120, growthBase: [0.5, 2], intakeCriterion: { T1: 2, T2: 1, T3: 1 }, intakeCriterionCore: 1, examSnapDays: 0,
};
/** [J] A Kern's core-facet facts (T1 on top of the T1 cap, P3c): one per core facet of its KIND. */
const CORE_FACT_TYPE: Record<string, FactType> = {
  design: "design", result: "result", claim: "assumption", definition: "definition", purpose: "property", criteria: "criterion",
  function: "structure_function", when: "property", formula: "formula",
};
const MICRO_FORMS: ReadonlySet<string> = new Set(["forward", "core", "cold", "statement"]);
/** Minutes a unit adds to a day's load for load levelling (the store's groupBy × minutesPrior). */
const LOAD_FORM: Record<string, keyof ConceptPolicy["minutesPrior"]> = { fact: "forward", set: "set", core: "core", procedure: "stage_2" };

/** mulberry32: one stream per run, the same numbers for the same seed on every machine. */
function mulberry32(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussOf(rnd: () => number) {
  return () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
}

// §2 calendars and run statistics (the variants: scripts/concept-semester-sim-variants.ts)
function calendarFor(v: Variant, p: ConceptPolicy, examDays: readonly number[]): StudyCalendar {
  const cal = defaultCalendar(TERM_WS2026, examDays, { ...p.calendar, intakeCap: p.planner.intakeCap });
  const periods = cal.periods.map((x) => ({ ...x, weekdayMinutes: v.weekendsOff ? x.weekdayMinutes.map((m, i) => (i === 5 ? 0 : m)) : x.weekdayMinutes }));
  const low = v.lowWeek ? [{ id: "low", label: "low", from: "2027-01-11", to: "2027-01-17", weekdayMinutes: [...Array(6).fill(v.lowWeek), 60] }] : [];
  return { ...cal, periods: [...periods, ...low], sick: v.sickJanuary ? { from: "2027-01-11", to: "2027-01-17" } : cal.sick };
}

// Per-run statistics: plain sums, so seeds add up field by field (§5).
interface PeriodStat {
  days: number; study: number; budget: number; fresh: number; due: number; planned: number; dropped: number; over: number; rounds: number;
  lanes: Record<Lane, number>; drops: Record<string, number>; intakeDebt: number; intakeDebtMax: number; integration: number;
}
interface ModuleStat {
  kern: number; kernAtTarget: number; late: number; lateDepth3: number; depth4: number; t1: number; t1Recall: number; t1Overdue: number; t1New: number;
  t2: number; t2Recall: number; t3: number; t3Recall: number; core: number; coreRecall: number; coreOverdue: number;
  reviews: number; reviewsLast10: number; projT1: number; projN: number; simT1: number; simN: number; unplaced: number; uploads: number;
}
/** [P9b] One deck band's uploads: their content pages, non-core T1 caps (and how many a ceiling
 *  held below their page share), and the T1 facts they keep (exam-day recall summed, core facts included). */
interface BandStat { uploads: number; pages: number; t1Cap: number; atCeiling: number; t1Recall: number }
export interface RunStats extends SetStats {
  periods: PeriodStat[]; modules: ModuleStat[]; t2Units: number; sweepOnlyT2: number; sweepOnlyT1: number; deepItems: number; coreFacts: number; setMembers: number; kern: number; bands: BandStat[];
}

const emptyPeriod = (): PeriodStat => ({
  days: 0, study: 0, budget: 0, fresh: 0, due: 0, planned: 0, dropped: 0, over: 0, rounds: 0,
  lanes: { breadth: 0, depth: 0, format: 0 }, drops: {}, intakeDebt: 0, intakeDebtMax: 0, integration: 0,
});
const emptyModule = (): ModuleStat => ({
  kern: 0, kernAtTarget: 0, late: 0, lateDepth3: 0, depth4: 0, t1: 0, t1Recall: 0, t1Overdue: 0, t1New: 0, t2: 0, t2Recall: 0, t3: 0, t3Recall: 0,
  core: 0, coreRecall: 0, coreOverdue: 0, reviews: 0, reviewsLast10: 0, projT1: 0, projN: 0, simT1: 0, simN: 0, unplaced: 0, uploads: 0,
});
const emptyBand = (): BandStat => ({ uploads: 0, pages: 0, t1Cap: 0, atCeiling: 0, t1Recall: 0 });
const periodOf = (day: number) => {
  const i = PERIODS.findIndex(([, to]) => day <= dayOfIso(to));
  return i < 0 ? PERIODS.length - 1 : i;
};
/** Lecture week of an upload day: 1 from 05.10., the two break weeks not counted. */
const weekOf = (day: number) => Math.floor((day - dayOfIso(TERM_WS2026.start)) / 7) + 1 - (day > dayOfIso(TERM_WS2026.breakTo) ? 2 : 0);
const lectureDay = (day: number) => day >= dayOfIso(TERM_WS2026.start) && day <= dayOfIso(TERM_WS2026.lectureEnd) &&
  !(day >= dayOfIso(TERM_WS2026.breakFrom) && day <= dayOfIso(TERM_WS2026.breakTo));
/** Does module m have a lecture (an upload) on `day`? The ·high timetable for „·high“, and [P9b] for the stress week. */
const lecturesOn = (v: Variant, m: number, day: number) =>
  (v.ten ? LECTURES_TEN : v.high || (v.stress && weekOf(day) === STRESS.highWeek) ? LECTURES_HIGH : LECTURES_BASE)[m].includes(weekdayOf(day));

/** The calendar's minutes per day, memoised, and studyDaysBetween (study days in (a, b]) as a
 *  prefix count over the same calendar — the exact result in O(1); outside the term ± 400 days
 *  it asks the real function. */
function fastCalendar(cal: StudyCalendar, examSet: ReadonlySet<number>) {
  const lo = dayOfIso(TERM_WS2026.start) - 400, cum: number[] = [], budgets: number[] = [];
  for (let d = lo, n = 0; d <= LAST_DAY + 400; d++) { const b = budgetFor(d, cal, examSet); budgets.push(b); if (b > 0) n++; cum.push(n); }
  const inside = (d: number) => d >= lo && d - lo < cum.length;
  return {
    budgetOf: (d: number) => (inside(d) ? budgets[d - lo] : budgetFor(d, cal, examSet)),
    studyDays: (a: number, b: number) => (inside(a) && inside(b) ? cum[b - lo] - cum[a - lo] : studyDaysBetween(a, b, cal, examSet)),
  };
}

// §3 team engine (C)
/** Fact types cycled per fact; attribution, number, class and sequence facts are asked
 *  term-first (reverse), direction and criterion facts may come as statements. */
const FACT_MIX: readonly FactType[] = ["definition", "attribution", "property", "number", "direction", "classification", "example", "criterion", "sequence", "result"];
const STATEMENT_TYPES: ReadonlySet<FactType> = new Set<FactType>(["direction", "criterion"]);
const FAMILY: Partial<Record<ItemForm, ItemFamily>> = { reverse: "reverse_cue", discrimination: "reverse_cue", closed: "single_choice", statement: "statement", set: "set_recall" };
interface Kern { kind: CardKind; target: number; d: DepthState; week: number; partner: string | null; routeTried: boolean }
interface Unit {
  id: string; kind: MemoryUnitKind; tier: Tier; mod: number; lecture: number; factType: FactType | null;
  /** [P9c] A set row's members (null for every other unit): the scheduler sees one unit, he recalls each member. */
  members: Member[] | null;
  /** The scheduler's state, and the same dial fed with his true results (× k = S*). */
  s: MemoryState; truth: MemoryState; k: number;
  intakeDay: number | null; ladderDay: number | null; nextDay: number | null;
  windowDay: number | null; windowDone: number | null; sweepDay: number | null; kern: Kern | null;
}

/** Sees each study day's candidates before the planner does (conceptsim); never changes a run. */
export type CandidateProbe = (day: number, candidates: readonly PlanItem[]) => void;

export function runTeam(v: Variant, P: ConceptPolicy, seed: number, probe?: CandidateProbe): RunStats {
  const rnd = mulberry32(seed * 7919 + 17), gauss = gaussOf(rnd);
  const exams = EXAMS.map(dayOfIso), examSet: ReadonlySet<number> = new Set(exams);
  const cal = calendarFor(v, P, exams);
  // [owner, 2026-11-24] past semesters take their minutes off every study day first (`pastMinutesOf`; 0 without any)
  const base = fastCalendar(cal, examSet), studyDays = base.studyDays, past = pastMinutesOf(v, P);
  const budgetOf = (d: number) => { const b = base.budgetOf(d); return b > 0 ? Math.max(1, b - past) : b; };
  const isStudy = (d: number) => budgetOf(d) > 0;
  const examByModule = new Map<string, number>(MODULES.map((m, i) => [m, exams[i]]));
  const stats: RunStats = { periods: PERIODS.map(emptyPeriod), modules: MODULES.map(emptyModule), t2Units: 0, sweepOnlyT2: 0, sweepOnlyT1: 0, deepItems: 0, coreFacts: 0, setMembers: 0, kern: 0, bands: DECK_BANDS.map(emptyBand), ...emptySetStats() };
  const units: Unit[] = [], byMod: Unit[][] = MODULES.map(() => []), byId = new Map<string, Unit>(), dues = new Map<string, DeepDue>(), load = new Map<number, number>();
  const unplacedNow = MODULES.map(() => 0), projected = MODULES.map(() => [] as Unit[]);
  const start = dayOfIso(TERM_WS2026.start), closedShare = practiceClosedShare(null, P.format).share, prof = examProfileOf(v);
  const flat = { closedShare, baseClosedShare: closedShare, statementShare: P.format.statementShare, baseStatementShare: P.format.statementShare };
  const mocks = new Map(placeMocks(MODULES.map((m, i) => ({ moduleCode: m, teil: 0 as const, examId: m, examDay: exams[i], pinnedDay: null })), exams, isStudy, start, P.mock)
    .map((x) => [x.day, x.moduleCode]));
  const phaseOf = (u: Unit, day: number) => examPhase({ examDays: [exams[u.mod]] }, day, P);
  const targetOf = (u: Unit, day: number) => targetFor(tierClassOf(u.kind, u.tier), phaseOf(u, day), false, P.memory);
  const introduced = (s: MemoryState) => s.phase === "review" || s.phase === "relearn";
  /** His true recall on `day` (0 before he ever learned it), and his chance to get an item right:
   *  a unit not learned yet is still fresh from the lecture (first exposure, then after feedback). */
  const trueRecall = (t: MemoryState, k: number, day: number) =>
    introduced(t) && t.lastReviewDay !== null ? 0.9 ** ((day - t.lastReviewDay) / (t.stability * k)) : 0;
  const memberRetention = (m: Member, day: number) => trueRecall(m.truth, m.k, day);
  // [P9c] the sim's lists are unordered: every member below memory.setMissAllowedFrom, one miss allowed from it on
  const needed = (size: number) => setHitsNeeded(size, false, P.memory);
  // a set's retention: the chance its one item is answered as recalled (the scheduler's unit)
  const retention = (u: Unit, day: number) => (u.members ? setSuccess(u.members.map((m) => memberRetention(m, day)), needed(u.members.length)) : trueRecall(u.truth, u.k, day));
  const chance = (u: Unit, day: number) => (introduced(u.truth) ? retention(u, day) : u.truth.phase === "learning" ? STUDENT.intakeRetry : STUDENT.intakeFirst);
  /** [P9c] One answer on a set row, graded by code (`concept-keyed-grade.ts › gradeSet`): each member
   *  recalled on its own chance (before its intake fresh from the lecture, on a requeue after the
   *  feedback); recalled at `needed` hits, a partial answer is a miss. */
  const drawSet = (u: Unit, day: number, requeue: boolean) => {
    const hits = (u.members as Member[]).map((m) => rnd() < (introduced(m.truth) ? memberRetention(m, day)
      : requeue || m.truth.phase === "learning" ? STUDENT.intakeRetry : STUDENT.intakeFirst));
    return { hits, success: hits.filter(Boolean).length >= needed(hits.length) };
  };
  /** His dial for a set row's members (`updateMembers`): its exam, decision 20's memory, the S* growth draw. */
  const memberDial = (u: Unit) => ({ examDay: exams[u.mod], memory: STUDENT_MEMORY, grow: () => Math.exp(gauss() * STUDENT.growthSd) });
  const setNext = (u: Unit, day: number | null) => {
    const m = P.minutesPrior[LOAD_FORM[u.kind]];
    if (u.nextDay !== null) load.set(u.nextDay, (load.get(u.nextDay) ?? 0) - m);
    if (day !== null) load.set(day, (load.get(day) ?? 0) + m);
    u.nextDay = day;
  };
  // the sweep floor or the exam snap, a floor of the derived day only (the ladder day never carries the snap)
  const derive = (u: Unit, windowDay = u.windowDay) => deriveNextDay({
    ladderDay: u.ladderDay as number, lastReviewDay: u.s.lastReviewDay, windowDay, windowDone: u.windowDone !== null, pullDay: null, pullDone: true,
    floorDay: derivedFloorDay({ ...u.s, ladderDay: u.ladderDay }, exams[u.mod], u.s.lastReviewDay === null ? P.memory.examTarget.high : targetOf(u, u.s.lastReviewDay), P.memory),
  }, isStudy);
  const countReview = (u: Unit, day: number) => {
    const E = exams[u.mod], ms = stats.modules[u.mod];
    if (day >= E) return;
    ms.reviews++;
    if (day >= E - 10) ms.reviewsLast10++;
  };

  /** One graded event on both states; dates only when the scheduler's decision writes one. */
  const apply = (u: Unit, ev: ReviewEvent, truly: boolean, memberHits?: readonly boolean[]) => {
    const target = targetOf(u, ev.day), examDay = exams[u.mod];
    const dec = decideMemory(u.s, { ...ev, examDay }, target, P.memory);
    const tru = decideMemory(u.truth, { ...ev, examDay, correct: truly, sessionCorrect: truly ? intakeCriterionFor(u.truth, STUDENT_MEMORY) : 0 }, target, STUDENT_MEMORY);
    if (tru.outcome === "grow") u.k *= Math.exp(gauss() * STUDENT.growthSd);
    u.truth = tru.next; u.s = dec.next;
    if (u.members) updateMembers(u.members, ev, memberHits ?? u.members.map(() => truly), target, memberDial(u));
    if (u.kern) u.kern.d = creditCoreRecall(u.kern.d, u.kern.target, { day: ev.day, grew: dec.outcome === "grow", context: ev.context }, P.depth);
    if (dec.outcome === "grow" || dec.outcome === "lapse" || dec.outcome === "weak") countReview(u, ev.day);
    if (dec.gapDays === null) return;
    if (windowConsumedBy(ev.day, examDay, P.window)) u.windowDone = ev.day;
    u.ladderDay = levelLadderDay(ev.day + dec.gapDays, dec.gapDays, (d) => load.get(d) ?? 0, isStudy, dec.floorDay);
    setNext(u, derive(u));
  };
  /** A quick item: he answers from memory; code grades exactly, the micro-grader flips 5 %. */
  const quick = (u: Unit, form: ItemForm, day: number, x: { mock?: boolean; refresh?: boolean } = {}) => {
    if (u.members && form !== "closed") {
      // [P9c] a set's one item: code grades the list (no micro flips), a partial answer is a miss
      const r = drawSet(u, day, false);
      const context = climbContextOf({ mode: x.mock ? "mock" : "practice", grader: "code", requeueIndex: 0, family: "set_recall", nonPromoting: x.refresh === true });
      apply(u, {
        day, correct: r.success, confidence: effectiveConfidence({ deep: false, tapped: null, guessFlag: false }), closed: false, context, form: "set",
        source: x.mock ? "mock" : "code_recall", sessionCorrect: r.success ? 1 : 0,
      }, r.success, r.hits);
      return;
    }
    const p = chance(u, day), closed = form === "closed", micro = MICRO_FORMS.has(form);
    const truly = rnd() < (closed ? p + (1 - p) / STUDENT.closedOptions : p);
    const seen = micro && rnd() < STUDENT.microFlip ? !truly : truly;
    const guessFlag = truly && p < STUDENT.guessBelow && rnd() < STUDENT.guessShare;
    const context = climbContextOf({ mode: x.mock ? "mock" : "practice", grader: micro ? "micro" : "code", requeueIndex: 0, family: FAMILY[form] ?? "forward_cue", nonPromoting: x.refresh === true });
    apply(u, {
      day, correct: seen, confidence: effectiveConfidence({ deep: false, tapped: null, guessFlag }), closed, context, form,
      source: x.mock ? "mock" : closed ? "code_closed" : micro ? "micro" : "code_recall", sessionCorrect: seen && !closed ? 1 : 0,
    }, truly);
  };
  /** Intake inside one Runde: requeued after a miss until the criterion or the requeue cap. */
  const intake = (u: Unit, form: ItemForm, day: number) => {
    if (u.members) return intakeSet(u, day);
    const micro = MICRO_FORMS.has(form), closed = form === "closed";
    let seenOk = 0, trueOk = 0;
    for (let i = 0; i <= P.session.maxRequeuesPerUnit && !introduced(u.s); i++) {
      const truly = rnd() < (i === 0 ? chance(u, day) : STUDENT.intakeRetry);
      const seen = micro && rnd() < STUDENT.microFlip ? !truly : truly;
      seenOk += seen ? 1 : 0; trueOk += truly ? 1 : 0;
      const ev: ReviewEvent = {
        day, correct: seen, confidence: "sure", closed, form, sessionCorrect: seenOk, source: closed ? "code_closed" : micro ? "micro" : "code_recall",
        context: climbContextOf({ mode: "practice", grader: micro ? "micro" : "code", requeueIndex: i, family: FAMILY[form] ?? "forward_cue", nonPromoting: false }),
      };
      const target = targetOf(u, day), examDay = exams[u.mod];
      const dec = decideMemory(u.s, { ...ev, examDay }, target, P.memory);
      u.truth = decideMemory(u.truth, { ...ev, examDay, correct: truly, sessionCorrect: trueOk }, target, STUDENT_MEMORY).next;
      u.s = dec.next;
      if (u.kern && dec.outcome === "intro") u.kern.d = creditCoreRecall(u.kern.d, u.kern.target, { day, grew: false, context: ev.context, intro: true }, P.depth);
      if (dec.gapDays === null) continue;
      u.ladderDay = levelLadderDay(day + dec.gapDays, dec.gapDays, (d) => load.get(d) ?? 0, isStudy, dec.floorDay);
      setNext(u, derive(u));
    }
  };
  /** [P9c] A set row's intake inside one Runde: its one list item requeued until the criterion (answers at `needed` hits). */
  const intakeSet = (u: Unit, day: number) => {
    let seenOk = 0;
    const counts = (u.members as Member[]).map(() => 0);
    for (let i = 0; i <= P.session.maxRequeuesPerUnit && !introduced(u.s); i++) {
      const r = drawSet(u, day, i > 0);
      seenOk += r.success ? 1 : 0;
      r.hits.forEach((h, j) => { if (h) counts[j]++; });
      const ev: ReviewEvent = {
        day, correct: r.success, confidence: "sure", closed: false, form: "set", sessionCorrect: seenOk, source: "code_recall",
        context: climbContextOf({ mode: "practice", grader: "code", requeueIndex: i, family: "set_recall", nonPromoting: false }),
      };
      const target = targetOf(u, day), examDay = exams[u.mod];
      const dec = decideMemory(u.s, { ...ev, examDay }, target, P.memory);
      updateMembers(u.members as Member[], ev, r.hits, target, memberDial(u), counts);
      u.s = dec.next;
      u.truth = { ...u.truth, phase: introduced(u.s) ? "review" : "learning", lastReviewDay: day };
      if (dec.gapDays === null) continue;
      u.ladderDay = levelLadderDay(day + dec.gapDays, dec.gapDays, (d) => load.get(d) ?? 0, isStudy, dec.floorDay);
      setNext(u, derive(u));
    }
  };
  /** A deep item on a Kern concept: core recall × the depth's operation, graded with 8 % flips. */
  const deep = (u: Unit, due: DeepDue, day: number) => {
    const K = u.kern as Kern, p = chance(u, day), recalled = rnd() < p;
    const firstRouteTry = due.kind === "route" && !K.routeTried;
    const truePass = recalled && rnd() < STUDENT.deepPass[Math.min(4, Math.max(1, due.depth)) - 1] - (firstRouteTry ? STUDENT.routeFirstTry : 0);
    const pass = rnd() < STUDENT.deepFlip ? !truePass : truePass;
    const fast = pass && rnd() < STUDENT.fastShare;
    const errorRoute: ErrorRoute | null = pass ? null : !recalled ? "memory"
      : K.partner && rnd() < STUDENT.confusionShare ? "confusion"
      : (K.kind === "Study" || K.kind === "Method") && rnd() < STUDENT.methodShare ? "method" : "application";
    const recallLevel: 0 | 2 = recalled ? 2 : 0;
    const r: DeepResult = {
      itemDepth: due.depth, form: due.forms[0] ?? "explain", route: due.kind === "route" ? K.d.route : null, nonPromoting: due.nonPromoting,
      context: climbContextOf({ mode: "practice", grader: "deep", requeueIndex: 0, family: "deep", nonPromoting: due.nonPromoting }),
      pass, recall: recallLevel, masteryShown: pass ? (fast ? 95 : 85) : recalled ? 60 : 30,
      confidence: effectiveConfidence({ deep: true, tapped: p >= STUDENT.sureAbove ? "sure" : "unsure", guessFlag: false, recall: recallLevel }),
      audit: fast ? "confirmed" : "none", void: false, errorRoute, partnerId: errorRoute === "confusion" ? K.partner : null,
    };
    const before = K.d.route;
    K.d = decideDeep(K.d, K.target, r, day, depthPhaseOf(phaseOf(u, day)), K.kind, P.depth).next;
    K.routeTried = K.d.route !== null && K.d.route === before && due.kind === "route";
    stats.deepItems++;
    const ev = coreEventFromDeep(r, day);
    apply(u, ev, recalled);
  };
  const mock = (m: number, day: number) => {
    const pool = byMod[m].filter((u) => introduced(u.s));
    const bp = buildMockBlueprint(null, [], pool.map((u) => ({ unitKind: u.kind, unitId: u.id, lectureId: `L${u.lecture}`, tier: u.tier, kern: u.kern !== null })), `${MODULES[m]}#${seed}`, P.mock);
    for (const slot of bp.slots) {
      const u = byId.get(slot.unitId) as Unit, closed = slot.format === "sc" || slot.format === "mc" || slot.format === "kprim";
      quick(u, closed ? "closed" : u.kind === "core" ? "core" : u.kind === "set" ? "set" : "forward", day, { mock: true });
    }
  };

  /** The exam layer's daily re-plan (P12's recomputeUserWindows): window reviews for the
   *  modules whose exam is 2–21 days away, placed user-wide in ONE call so every module shares
   *  the day's window capacity, and recognition sweeps for their sweep-only units. */
  const planExamLayer = (day: number) => {
    const near = MODULES.map((_, m) => m).filter((m) => exams[m] - day >= P.window.to && exams[m] - day <= P.planner.examNearDays);
    if (!near.length) return;
    const examOf = (u: Unit) => ({ examId: MODULES[u.mod], day: exams[u.mod] });
    const wu = near.flatMap((m) => byMod[m].filter((u) => !u.s.sweepOnly && u.tier !== "T3" && introduced(u.s)));
    const plan = placeWindowReviews(wu.map((u) => ({
      key: u.id, unitKind: u.kind, tier: u.tier, sweepOnly: false, state: u.s, baseNextDay: derive(u, null), exam: examOf(u),
      examId: MODULES[u.mod], windowDay: u.windowDay, windowDoneDay: u.windowDone, minutes: estimateMinutes(windowKey(u, day), {}, priorOf(u), P.planner),
    })), day, { budgetOf, mockMinutes: (d) => (mocks.has(d) ? P.mock.defaultMinutes : 0) }, P);
    plan.placements.forEach((pl, i) => {
      const u = wu[i];
      u.windowDone = pl.windowDoneDay;
      if (u.windowDay === pl.windowDay) return;
      u.windowDay = pl.windowDay;
      setNext(u, derive(u));
    });
    for (const m of near) unplacedNow[m] = 0;
    for (const key of plan.unplaced) unplacedNow[(byId.get(key) as Unit).mod]++;
    const su = near.flatMap((m) => byMod[m].filter((u) => u.s.sweepOnly));
    placeSweeps(su.map((u) => ({ key: u.id, moduleCode: MODULES[u.mod], sweepOnly: true, order: u.lecture, lastReviewDay: u.s.lastReviewDay, nextDay: u.sweepDay, exam: examOf(u) })), day, isStudy, P.window)
      .placements.forEach((pl, i) => { su[i].sweepDay = pl.status === "placed" || pl.status === "kept" ? pl.day : null; });
  };
  /** [P9c] The unit's minute priors (·sizeMin: a set item's grow with its members). */
  const priorOf = (u: Unit) => minutesPriorOf(P.minutesPrior, u.members?.length ?? null, v.sizeMinutes === true);
  const windowKey = (u: Unit, day: number) => {
    if (u.members) return "set";
    if (!u.kern) return u.factType && ["attribution", "number", "classification", "sequence"].includes(u.factType) ? "reverse" : "forward";
    const w = windowServe(u.kern.d, u.kern.target, day, u.kern.kind, P.depth);
    return w.kind === "cold" ? "cold" : `deep_${Math.min(4, Math.max(1, w.depth))}`;
  };

  /** Everything he could study today, as PlanItems (P8's buildPlanInput in the app). `alone`: one module planned by itself
   *  (`Variant.sprint`), less what he did today; `sprint`: as `concept-plan-candidates.ts` builds a running sprint's — its
   *  depth policy and target, every day a study day, and what is due within `sprint.aheadDays`. */
  const candidates = (day: number, alone: { mod: number; sprint: boolean; done: ReadonlySet<string> } | null = null): PlanItem[] => {
    const out: PlanItem[] = [], fast = alone?.sprint === true, Q = fast ? sprintDepthPolicy(P) : P.depth, reach = fast ? day + P.sprint.aheadDays : day;
    // [owner, 2026-11-24] a confirmed closed exam („C·sc50“, „C·sc100“) practises by its profile, every other variant on the labelled default
    const mixOf = (u: Unit) => (prof ? formMix(prof, phaseOf(u, day), exams[u.mod] - day, P.format) : flat);
    const item = (u: Unit, kind: PlanItemKind, form: PlanItem["form"], x: Partial<PlanItem> = {}): PlanItem => {
      const E = exams[u.mod], pr = predictedRecall(u.s, day), depth = x.depth ?? null;
      // overdueStudyDays counts from the item's FINAL due day (a Kern's first deep item: its intake day)
      const due = x.dueDay ?? (kind === "sweep" ? u.sweepDay ?? day : kind === "intake" ? u.intakeDay ?? day : u.nextDay ?? day);
      const est = estimateMinutes(minutesKeyOf({ kind, form, tier: u.tier, unitKind: u.kind, depth }) ?? "forward", {}, priorOf(u), P.planner);
      return {
        // a sweep is breadth whatever its form (K-L2); other closed and statement items are the format lane
        key: `${kind}:${u.id}`, kind, lane: kind !== "sweep" && (form === "closed" || form === "statement") && !examShareDraw(form, u.id, day, mixOf(u)) ? "format" : "breadth", unitKind: u.kind, unitId: u.id,
        conceptId: u.kern ? u.id : null, lectureId: `L${u.lecture}`, semester: 1, subjectMain: MODULES[u.mod], moduleCode: MODULES[u.mod],
        lectureOrder: u.lecture, tier: u.tier, kern: u.kern !== null, pairKey: null, minutes: expectedMinutes(est, kind, pr, pr), dueDay: due,
        predictedRecall: pr, target: targetOf(u, day), examInDays: E >= day ? E - day : null, dormant: day > E,
        leech: isMemoryLeech(u.s, P.memory), highConfidenceError: false, mandatory: false, form, depth, nonPromoting: false, examFormat: false,
        slack: null, intakeDay: kind === "intake" ? u.intakeDay : null, overdueStudyDays: due < day ? studyDays(due, day) : 0, hasItem: true, ...x,
      };
    };
    const formOf = (u: Unit) => pickForm(u.s, {
      day, unitId: u.id, factType: u.factType, keySlotWords: 2, closedShare: mixOf(u).closedShare, closedAvailable: u.kind === "fact",
      statementEligible: u.factType !== null && STATEMENT_TYPES.has(u.factType), statementShare: mixOf(u).statementShare,
      productionSuccesses: u.s.reps, unsuitable: [], leechConfusion: false,
    });
    for (const u of units) {
      if (alone ? u.mod !== alone.mod || alone.done.has(u.id) : u.mod === v.sprint?.module) continue;
      const E = exams[u.mod], due = u.nextDay !== null && u.nextDay <= reach;
      if (u.kern && !(P.depth.creditDepthOneByCore && !introduced(u.s))) {
        const K = u.kern, target = fast ? sprintTarget(K.target, P) : K.target, state = fast ? sprintDepthState(K.d, K.target, P) : K.d;
        const windowReview = u.windowDay !== null && u.windowDone === null && u.windowDay <= day;
        const dd = deepDue(state, target, {
          coreInRelearn: u.s.phase === "relearn", today: day, phase: depthPhaseOf(phaseOf(u, day)), studyDaysSince: (d) => (fast ? day - d : studyDays(d, day)),
          coreDueQuickLast: due && u.s.lastForm === "core", kind: K.kind, windowReview,
        }, Q);
        // [owner, 2026-11-24] „Fall zum Ankreuzen“ as `concept-plan-candidates.ts › ticksCase` plans it (`Variant.caseTwins`)
        if (dd?.kind === "maintenance" && dd.nonPromoting && prof && u.s.lastForm !== "closed" && u.s.reps >= 1 && stableFraction(u.id, 0, "twin") < (v.caseTwins ?? 0)
          && stableFraction(u.id, day, "case") < mixOf(u).closedShare) {
          out.push(item(u, windowReview ? "window" : "core_recall", "closed", { lane: "breadth", nonPromoting: true, examFormat: true, dueDay: due ? u.nextDay ?? day : day }));
        } else if (dd) {
          const kind: PlanItemKind = windowReview && dd.kind !== "route" ? "window" : dd.kind === "cold" ? "core_recall" : dd.kind;
          const cold = dd.kind === "cold", first = K.d.lastDeepDay === null;
          const slack = depthOrderKey({ studyDaysLeft: studyDays(day, Math.min(E - P.depth.freezeDays, dayOfIso(TERM_WS2026.lectureEnd) + 21)), remainingPasses: remainingPasses(state, target, Q), age: u.lecture }, Q);
          dues.set(`${kind}:${u.id}`, dd);
          out.push(item(u, kind, cold ? "cold" : dd.forms[0] ?? "explain", {
            lane: cold ? "breadth" : "depth", depth: cold ? null : dd.depth, nonPromoting: dd.nonPromoting, examFormat: dd.examFormat,
            slack: kind === "deep" ? slack : null, intakeDay: first ? u.intakeDay : null, dueDay: first ? u.intakeDay ?? day : due ? u.nextDay ?? day : day,
            pairKey: dd.partnerId ? pairKeyOf(u.id, dd.partnerId) : null,
          }));
        } else if (due) out.push(item(u, u.s.phase === "relearn" || u.s.phase === "learning" ? "relearn" : "core_recall", "core"));
      } else if (u.s.sweepOnly && !(introduced(u.s) && day > E)) {
        if (u.sweepDay !== null && u.sweepDay <= day && day <= E - P.window.t3SweepTo) out.push(item(u, "sweep", sweepForm(u)));
      } else if (!introduced(u.s)) {
        // a criterion still open from an earlier Runde comes back as relearn (mandatory, first)
        if (u.intakeDay !== null && u.intakeDay <= reach) out.push(item(u, u.s.phase === "learning" ? "relearn" : "intake", formOf(u), fast && !u.kern && u.id.includes("k") ? { ofKern: true } : {}));
      } else if (due) {
        const kind: PlanItemKind = u.s.phase === "relearn" ? "relearn" : u.windowDay !== null && u.windowDone === null && u.windowDay <= day ? "window" : "review";
        out.push(item(u, kind, formOf(u)));
      }
    }
    if (alone) return out;
    // the week run's integration items (P15 `plan_week`; off with `connections`): each lecture-term Saturday
    // ≤ modulesPerWeek modules in turn × itemsPerModule items within planner.integrationSatMinutes; minutes only (credited
    // nothing, a lower bound), and one not planned that Saturday is gone
    const nInt = P.connections.on ? Math.min(P.weekly.modulesPerWeek, MODULES.length) : 0;
    if (nInt > 0 && weekdayOf(day) === 5 && lectureDay(day)) {
      const wk = Math.floor((day - start) / 7), minutes = estimateMinutes("integration", {}, P.minutesPrior, P.planner);
      for (let j = 0; j < nInt; j++) {
        const mi = (wk * nInt + j) % MODULES.length, mc = MODULES[mi];
        for (let k = 0; k < P.weekly.itemsPerModule; k++) out.push({
          key: `integration:${mc}:${day}:${k}`, kind: "integration", lane: "format", unitKind: null, unitId: null, conceptId: null, lectureId: mc, semester: 1,
          subjectMain: mc, moduleCode: mc, lectureOrder: 0, tier: "T1", kern: false, pairKey: null, minutes, dueDay: day, predictedRecall: 1, target: 1,
          examInDays: exams[mi] - day, dormant: false, leech: false, highConfidenceError: false, mandatory: false, form: "transfer", depth: null,
          nonPromoting: false, examFormat: false, slack: null, intakeDay: null, overdueStudyDays: 0, hasItem: true,
        });
      }
    }
    const m = mocks.get(day);
    if (m !== undefined && MODULES.indexOf(m as (typeof MODULES)[number]) !== v.sprint?.module) out.push({
      key: `mock:${m}`, kind: "mock", lane: "format", unitKind: null, unitId: null, conceptId: null, lectureId: m, semester: 1, subjectMain: m, moduleCode: m,
      lectureOrder: 0, tier: "T1", kern: false, pairKey: null, minutes: P.mock.defaultMinutes, dueDay: day, predictedRecall: 1, target: 1,
      examInDays: (examByModule.get(m) as number) - day, dormant: false, leech: false, highConfidenceError: false, mandatory: true, form: "closed",
      depth: null, nonPromoting: false, examFormat: true, slack: null, intakeDay: null, overdueStudyDays: 0, hasItem: true,
    });
    return out;
  };
  const sweepForm = (u: Unit): ItemForm => (u.factType && ["attribution", "number", "classification", "sequence"].includes(u.factType) ? "reverse" : "closed");

  const snapshot = (day: number) => MODULES.forEach((mc, i) => {
    const E = exams[i], ms = stats.modules[i];
    if (day === E - 7) {
      const mine = byMod[i];
      for (const u of mine) if (u.kern) { ms.kern++; if (depthComplete(u.kern.d, u.kern.target, P.depth)) ms.kernAtTarget++; }
      // the day view's projection over every memory row the app holds: a unit still waiting
      // for intake is a row too (phase new, both dates on its intake day)
      const rows = mine.filter((u) => (!u.s.sweepOnly || u.tier === "T1") && u.tier !== "T3" && (introduced(u.s) || u.intakeDay !== null));
      const row = projectModuleRecall(rows.map((u) => ({ moduleCode: mc, tierClass: tierClassOf(u.kind, u.tier), kind: u.kind, state: u.s, nextDay: u.nextDay ?? u.intakeDay ?? E })), examByModule, day, P.memory)
        .find((x) => x.moduleCode === mc);
      if (row) { ms.projT1 += row.high; ms.projN++; }
      projected[i] = rows.filter((u) => !u.kern && u.tier === "T1");
    }
    if (day !== E) return;
    for (const u of byMod[i]) {
      // a T1 fact the intake-debt rule moved to sweeps is still overdue (orchestrator decision F1)
      const r = retention(u, E), overdue = (u.tier === "T1" && u.s.sweepOnly) ||
        (introduced(u.s) ? u.nextDay !== null && u.nextDay < E : u.intakeDay !== null && u.intakeDay < E && !u.s.sweepOnly);
      if (u.kern) {
        ms.core++; ms.coreRecall += r; if (overdue || !introduced(u.s)) ms.coreOverdue++; if (lastPassedDepth(u.kern.d, u.kern.target, P.depth) >= 4) ms.depth4++;
        if (u.kern.week >= 12 && u.kern.week <= 16) { ms.late++; if (u.kern.d.depth >= 3) ms.lateDepth3++; }
      } else if (u.members) {
        // [P9c] a set row counts as its members: each recalled on its own, overdue with its set
        const n = u.members.length, sum = u.members.reduce((a, m) => a + memberRetention(m, E), 0);
        if (u.tier === "T1") { ms.t1 += n; ms.t1Recall += sum; if (overdue) ms.t1Overdue += n; if (!introduced(u.s)) ms.t1New += n; stats.bands[lectureBand[u.lecture]].t1Recall += sum; }
        else if (u.tier === "T2") { ms.t2 += n; ms.t2Recall += sum; } else { ms.t3 += n; ms.t3Recall += sum; }
      } else if (u.tier === "T1") { ms.t1++; ms.t1Recall += r; if (overdue) ms.t1Overdue++; if (!introduced(u.s)) ms.t1New++; stats.bands[lectureBand[u.lecture]].t1Recall += r; }
      else if (u.tier === "T2") { ms.t2++; ms.t2Recall += r; } else { ms.t3++; ms.t3Recall += r; }
    }
    if (projected[i].length) { ms.simT1 += projected[i].reduce((s, u) => s + retention(u, E), 0) / projected[i].length; ms.simN++; }
    ms.unplaced += unplacedNow[i];
  });

  let order = 0;
  const newUnit = (id: string, kind: MemoryUnitKind, tier: Tier, mod: number, lecture: number, factType: FactType | null): Unit => {
    const s = newState(kind, tier, P.memory);
    const u: Unit = { id, kind, tier, mod, lecture, factType, members: null, s, truth: s, k: Math.exp(gauss() * STUDENT.stabilitySd), intakeDay: null, ladderDay: null, nextDay: null, windowDay: null, windowDone: null, sweepDay: null, kern: null };
    units.push(u); byMod[mod].push(u); byId.set(id, u);
    stats.kindUnits[`${kind}_${tier}`] = (stats.kindUnits[`${kind}_${tier}`] ?? 0) + 1;
    return u;
  };
  /** One upload: Kern at the policy's cap (`kernCapOf` over the week's weekday budget; ≤
   *  `fullSlotsOf` Study/Theory/Method target 4), each with its core rows (`coreRowsOf`: facts atop
   *  T1, a set-like Kern's set row in it, P9d), the policy's fact caps and roles (T1 by
   *  `t1CapOf` at the measured upload and [P9b] page rate for its content pages; its excess is T2;
   *  [P9b review] T2 by `t2CapOf` at the same rates; the T2 role by `factRoleOf` over the minutes
   *  per upload), and [P9c] the set rows its deck brings, inside those caps (`uploadRowsOf`). */
  const weekUploads: number[] = [], weekPages: number[] = [], lectureBand: number[] = [];
  const upload = (m: number, day: number) => {
    const lecture = order++, kernIds: string[] = [];
    let full = 0, week = 0;
    const days: { weekday: number; minutes: number }[] = [];
    for (let d = day; d < day + 7; d++) { const b = budgetOf(d); week += b; days.push({ weekday: weekdayOf(d), minutes: b }); }
    const wk = Math.floor((day - start) / 7), ahead = exams.filter((E) => E >= day).length;
    const rate = uploadsPerWeekOf(Array.from({ length: wk }, (_, i) => weekUploads[i] ?? 0), ahead, P.facts);
    const pages = deckPages(seed, m, day, v.stress === true), pageRate = pagesPerWeekOf(Array.from({ length: wk }, (_, i) => weekPages[i] ?? 0), ahead, P.facts);
    const kernCap = kernCapOf(null, P.kern, weekdayBudgetOf(days)), perUpload = week / rate, fullSlots = fullSlotsOf({ minutesPerUpload: perUpload, daysToExam: exams[m] - day, openShare: openDepthShare(prof) }, P.depth);
    for (let i = 0; i < kernCap; i++) {
      const kind = KINDS[(lecture + i) % KINDS.length], isFull = full < fullSlots && P.depth.fullKinds.includes(kind);
      if (isFull) full++;
      const u = newUnit(`L${lecture}k${i}`, "core", "T1", m, lecture, null);
      u.intakeDay = nextStudyDayBy(day + 1, isStudy);
      u.kern = { kind, target: depthTargetFor(kind, isFull, P.depth), d: { depth: 0, passes: 0, lastPassDay: null, lastDeepDay: null, route: null, routePartnerId: null, routeDay: null, lastForm: null }, week: weekOf(day), partner: null, routeTried: false };
      kernIds.push(u.id);
      stats.kern++;
      const facets = CORE_FACETS[kind], top = coreRowsOf(v, P.facts, facets.length, i);
      for (let j = 0; j < top.facts; j++) {
        const f = newUnit(`L${lecture}k${i}c${j}`, "fact", "T1", m, lecture, CORE_FACT_TYPE[facets[j % facets.length]] ?? "definition");
        f.intakeDay = intakeDayFor("T1", j, day, (d) => nextStudyDayBy(d, isStudy), P.memory);
        stats.coreFacts++;
      }
      if (top.set) {
        const s = newUnit(`L${lecture}k${i}s`, "set", "T1", m, lecture, null);
        s.members = newMembers(top.set, s.s, s.k, () => Math.exp(gauss() * STUDENT.memberSd));
        s.intakeDay = intakeDayFor("T1", 0, day, (d) => nextStudyDayBy(d, isStudy), P.memory);
        stats.coreSetUnits++;
      }
    }
    kernIds.forEach((id, i) => { if (kernIds.length > 1) (byId.get(id) as Unit).kern!.partner = kernIds[(i + 1) % kernIds.length]; });
    weekUploads[wk] = (weekUploads[wk] ?? 0) + 1;
    weekPages[wk] = (weekPages[wk] ?? 0) + pages;
    const x = { weeklyMinutes: week, uploadsPerWeek: rate, daysToExam: exams[m] - day, contentPages: pages, pagesPerWeek: pageRate };
    const t1 = t1CapOf(v.sprint?.module === m ? { ...x, daysToExam: null } : x, P.facts); // a sprint module's late upload keeps its T1 (`uploadCapsFor`)
    // the deck's band: its cap, and whether the ceiling (or the even split's range) held it below its share
    const band = stats.bands[(lectureBand[lecture] = bandOf(pages))];
    const early = t1CapOf({ ...x, daysToExam: null }, P.facts);
    const free = t1CapOf({ ...x, daysToExam: null }, { ...P.facts, t1UploadCeiling: Infinity, t1CapRange: [P.facts.t1CapRange[0], Infinity] });
    band.uploads++; band.pages += pages; band.t1Cap += t1; if (early < free) band.atCeiling++;
    // [P9b review] T2 split by content pages like T1 (`t2CapOf`); [P9c] the set rows inside both caps
    const t2 = t2CapOf({ uploadsPerWeek: rate, contentPages: pages, pagesPerWeek: pageRate }, P.facts) + Math.max(0, P.facts.t1PerLecture - t1);
    const rows = uploadRowsOf(v, P.facts, pages, lecture, t1, t2);
    const caps: [Tier, number, readonly number[]][] = [["T1", rows.plain[0] + rows.members[0], rows.sets[0]], ["T2", rows.plain[1] + rows.members[1], rows.sets[1]], ["T3", P.facts.t3PerLecture, []]];
    stats.setMembers += rows.members[0] + rows.members[1];
    stats.modules[m].uploads++;
    for (const [tier, n, sets] of caps) for (let i = 0; i < sets.length + n; i++) {
      const role = factRoleOf(tier, P.facts, perUpload);
      if (role === "library" || (v.t1Only && tier === "T2")) break; // „Nur T1“: a T2 row rests all term
      const size = i < sets.length ? sets[i] : 0;
      const u = newUnit(`L${lecture}${tier}${size ? "s" : "f"}${i}`, size ? "set" : "fact", tier, m, lecture, size ? null : FACT_MIX[i % FACT_MIX.length]);
      if (size) {
        u.members = newMembers(size, u.s, u.k, () => Math.exp(gauss() * STUDENT.memberSd));
        stats.setUnits++; stats.setUnitMembers += size;
      }
      u.intakeDay = role === "sweep" ? null : intakeDayFor(tier, i, day, (d) => nextStudyDayBy(d, isStudy), P.memory);
      if (role === "sweep" && tier !== "T3") { u.s = { ...u.s, sweepOnly: true }; u.truth = u.s; if (u.members) u.members = u.members.map((x) => ({ ...x, truth: u.s })); }
      if (tier === "T2") stats.t2Units++;
    }
  };

  /** He answers what a plan holds. */
  const work = (planned: readonly PlanItem[], day: number) => {
    for (const it of planned) {
      const u = it.unitId ? byId.get(it.unitId) : undefined, dd = dues.get(it.key);
      if (u) stats.kindMinutes[`${u.kind}_${u.tier}`] = (stats.kindMinutes[`${u.kind}_${u.tier}`] ?? 0) + it.minutes;
      if (it.kind === "mock") mock(MODULES.indexOf(it.moduleCode as (typeof MODULES)[number]), day);
      else if (!u) continue;
      else if (dd && dd.kind !== "cold") deep(u, dd, day);
      else if (!introduced(u.s)) intake(u, it.form as ItemForm, day);
      else quick(u, it.form as ItemForm, day, { refresh: it.kind === "window" || (u.kind === "core" && it.form === "closed") });
    }
  };
  /** [owner, 2026-12-29] A day of the module on „Klausur-Sprint“ beside the normal day (`Variant.sprint`): its minutes in the
   *  app's steps (`planSprint`), or — the comparison — in one normal plan of the same minutes. A unit comes once a day. */
  const sprintDay = (sp: NonNullable<Variant["sprint"]>, day: number) => {
    const done = new Set<string>(), E = exams[sp.module], steps = sp.plan === "steps";
    for (let left = sp.minutes; left > 1;) {
      dues.clear();
      const cands = candidates(day, { mod: sp.module, sprint: steps, done }), minutes = steps ? Math.min(left, P.sprint.stepMinutes) : left;
      const plan = steps ? planSprint({ today: day, candidates: cands, minutes }, P.sprint) : planStudyDay({
        today: day, budget: minutes, minutesDone: 0, firstRunde: false, candidates: cands, examDayByModule: examByModule, eveModules: new Set(E - day === 1 ? [MODULES[sp.module]] : []),
        policy: P.planner, freezeDays: P.depth.freezeDays,
      });
      if (!plan.planned.length) return;
      work(plan.planned, day);
      for (const i of plan.planned) { if (i.unitId) done.add(i.unitId); left -= i.minutes; }
      if (!steps) return;
    }
  };

  /** Units the planner left out on the last study day: still due today, so not new demand. */
  let carried = new Set<string>();
  // [owner, 2026-11-28] „·idle“: no Runde before `idleUntil` (planned, not done); „·aufholen“: that day the parked, never-asked
  // units are back (`concept-catch-up.ts › restoreParked`) and no night parks after it (`concept-t1-only.ts › catchUpOn`)
  const idleEnd = v.idleUntil ? dayOfIso(v.idleUntil) : null;
  for (let day = start; day <= LAST_DAY; day++) {
    snapshot(day);
    const ps = stats.periods[periodOf(day)], budget = budgetOf(day), idle = idleEnd !== null && day < idleEnd, caught = v.catchUp === true && idleEnd !== null && day >= idleEnd;
    ps.days++;
    if (caught && day === idleEnd) for (const u of units) if (u.s.sweepOnly && u.s.phase === "new" && u.intakeDay !== null) {
      u.s = { ...u.s, sweepOnly: false }; u.sweepDay = null;
      if (u.tier === "T1") u.truth = { ...u.truth, sweepOnly: false };
    }
    if (budget > 0) {
      planExamLayer(day);
      dues.clear();
      const cands = candidates(day);
      probe?.(day, cands);
      const plan = planStudyDay({
        today: day, budget, minutesDone: 0, firstRunde: false, candidates: cands, examDayByModule: examByModule,
        eveModules: new Set(MODULES.filter((_, i) => exams[i] - day === 1)), policy: P.planner, freezeDays: P.depth.freezeDays,
      });
      if (!idle) work(plan.planned, day);
      ps.study++; ps.budget += budget; ps.over += plan.overBudget;
      ps.due += cands.reduce((s, c) => s + c.minutes, 0);
      ps.fresh += cands.reduce((s, c) => s + (carried.has(c.unitId ?? c.key) ? 0 : c.minutes), 0);
      const unitOfKey = new Map(cands.map((c) => [c.key, c.unitId ?? c.key]));
      carried = new Set(plan.dropped.map((x) => unitOfKey.get(x.key) ?? x.key));
      ps.planned += plan.planned.reduce((s, c) => s + c.minutes, 0);
      ps.integration += plan.planned.reduce((s, c) => s + (c.kind === "integration" ? c.minutes : 0), 0);
      ps.rounds += groupIntoRounds(plan.planned, isoOfDay(day), P.planner).length;
      for (const lane of ["breadth", "depth", "format"] as const) ps.lanes[lane] += plan.lanes[lane].used;
      for (const x of plan.dropped) {
        const label = x.kind === "sweep" ? "sweeps" : x.what;
        ps.dropped += x.minutes; ps.drops[label] = (ps.drops[label] ?? 0) + x.minutes;
      }
      let debt = 0;
      for (const u of units) if (u.mod !== v.sprint?.module && !u.kern && !u.s.sweepOnly && !introduced(u.s) && u.intakeDay !== null && u.intakeDay <= day) debt++;
      ps.intakeDebt += debt; ps.intakeDebtMax = Math.max(ps.intakeDebtMax, debt);
      // the night: chronic T2 debt becomes pre-exam sweeps (K-L3, markSweepOnly: the ladder day stays)
      const t2 = units.filter((u) => u.mod !== v.sprint?.module && !u.kern && !u.s.sweepOnly && (u.tier === "T2" || (u.tier === "T1" && u.s.phase !== "learning")));
      for (const id of caught ? [] : chronicDebt(t2.map((u) => {
        const since = introduced(u.s) ? u.nextDay : u.intakeDay;
        return { unitId: u.id, tier: u.tier, introduced: introduced(u.s), intakeDay: u.intakeDay, overdueStudyDays: since !== null && since < day ? studyDays(since, day) : 0 };
      }), day, P.planner)) {
        const u = byId.get(id) as Unit;
        u.s = { ...u.s, sweepOnly: true }; u.windowDay = null;
        setNext(u, null);
        if (u.tier === "T1") { u.truth = { ...u.truth, sweepOnly: true }; stats.sweepOnlyT1++; } else stats.sweepOnlyT2++;
      }
    }
    if (v.sprint && day >= exams[v.sprint.module] - P.sprint.days && day < exams[v.sprint.module]) sprintDay(v.sprint, day);
    if (lectureDay(day)) MODULES.forEach((_, m) => { if (lecturesOn(v, m, day)) upload(m, day); });
  }
  return stats;
}

// §4 ladder (A)
/** The evidence sim's inventory per upload: 2 topics × 10 concepts, 7 A / 7 B / 6 C, 4 A tricky. */
const INVENTORY: readonly RankInput[] = (["A", "A", "A", "A", "B", "B", "B", "B", "C", "C", "A", "A", "A", "B", "B", "B", "C", "C", "C", "C"] as Rank[])
  .map((rank, i) => ({ topic: i < 10 ? "T1" : "T2", rank, tricky: [0, 2, 10, 12].includes(i), sameAs: null }));
const CLEARED: ExamFields = { examKey: null, consolidateDay: null, refreshDay: null, consolidatedDay: null, refreshedDay: null };
interface LadderConcept {
  id: string; mod: number; lecture: number; week: number; st: LadderState; cycleSize: 1 | 2; ladderDay: number; nextDay: number;
  f: ExamFields; lastReviewDay: number | null; lastMastery: number | null; truth: MemoryState; k: number;
}

/** Tracked rank-A concepts on the ladder; Kern = rank A, "at target" = a passed Stufe-3 question
 *  (level ≥ 4), "depth ≥ 3" = level ≥ 3; no facts, so the T1/T2/T3 columns stay empty. */
export function runLadder(v: Variant, P: ConceptPolicy, seed: number): RunStats {
  const rnd = mulberry32(seed * 7919 + 17), gauss = gaussOf(rnd);
  const exams = EXAMS.map(dayOfIso), examSet: ReadonlySet<number> = new Set(exams);
  const cal = calendarFor(v, P, exams);
  const stats: RunStats = { periods: PERIODS.map(emptyPeriod), modules: MODULES.map(emptyModule), t2Units: 0, sweepOnlyT2: 0, sweepOnlyT1: 0, deepItems: 0, coreFacts: 0, setMembers: 0, kern: 0, bands: DECK_BANDS.map(emptyBand), ...emptySetStats() };
  const cs: LadderConcept[] = [], dueLoad = new Map<number, number>(), pullLoad = MODULES.map(() => new Map<number, number>());
  const bump = (m: Map<number, number>, d: number | null, x: number) => { if (d !== null) m.set(d, (m.get(d) ?? 0) + x); };
  const open = (f: ExamFields) => [f.consolidatedDay === null ? f.consolidateDay : null, f.refreshedDay === null ? f.refreshDay : null];
  const examRef = (m: number, day: number) => (exams[m] > day ? examRefFor(1, MODULES[m], exams[m]) : null);
  const place = (c: LadderConcept, p: { nextDay: number } & ExamFields) => {
    bump(dueLoad, c.nextDay, -1); bump(dueLoad, p.nextDay, 1);
    for (const d of open(c.f)) bump(pullLoad[c.mod], d, -1);
    for (const d of open(p)) bump(pullLoad[c.mod], d, 1);
    c.nextDay = p.nextDay;
    c.f = { examKey: p.examKey, consolidateDay: p.consolidateDay, refreshDay: p.refreshDay, consolidatedDay: p.consolidatedDay, refreshedDay: p.refreshedDay };
  };
  /** His true recall, by the same rule as the team engine's student (fresh, then after feedback). */
  const recall = (c: LadderConcept, day: number) => c.truth.phase === "new" ? STUDENT.intakeFirst : c.truth.phase === "learning" ? STUDENT.intakeRetry
    : 0.9 ** ((day - (c.truth.lastReviewDay as number)) / (c.truth.stability * c.k));
  const examConcept = (c: LadderConcept) => ({ id: c.id, level: c.st.level, maintenance: c.st.maintenance, ladderDay: c.ladderDay, lastReviewDay: c.lastReviewDay, lastMastery: c.lastMastery, ...c.f });
  let order = 0, carried = new Set<string>();
  for (let day = dayOfIso(TERM_WS2026.start); day <= LAST_DAY; day++) {
    MODULES.forEach((_, i) => {
      const ms = stats.modules[i], mine = cs.filter((c) => c.mod === i);
      if (day === exams[i] - 7) for (const c of mine) { ms.kern++; if (c.st.level >= 4) ms.kernAtTarget++; }
      if (day !== exams[i]) return;
      for (const c of mine) {
        ms.core++; ms.coreRecall += recall(c, day); if (c.nextDay < day) ms.coreOverdue++;
        if (c.week >= 12 && c.week <= 16) { ms.late++; if (c.st.level >= 3) ms.lateDepth3++; }
      }
    });
    const ps = stats.periods[periodOf(day)];
    ps.days++;
    const budget = budgetFor(day, cal, examSet);
    if (isStudyDay(day, cal, examSet)) {
      // the deck read's realignPassedExams: a module whose stored exam fields went stale is re-planned
      MODULES.forEach((_, m) => {
        const mine = cs.filter((c) => c.mod === m), exam = examRef(m, day);
        if (!mine.some((c) => examFieldsStale(c.f, exam, day))) return;
        placeExamPulls(mine.map(examConcept), exam, day, (d) => pullLoad[m].get(d) ?? 0).placements.forEach((p, j) => place(mine[j], p));
      });
      const cycles: PlanCycle<number>[] = cs.filter((c) => c.nextDay <= day).map((c) => {
        const kind = c.st.phase === "relearn" ? "relearn" : c.st.lastOutcome === null ? "first" : c.st.level >= 5 && c.st.maintenance > 0 ? "maintenance" : "normal";
        return {
          conceptId: c.id, lectureId: `L${c.lecture}`, subjectMain: MODULES[c.mod], semester: 1, lectureOrder: c.lecture, rank: "A", trackedReason: "rank",
          level: c.st.level, phase: c.st.phase, halfDecided: false, examPull: dueByExamPull({ ...c.f, ladderDay: c.ladderDay }, day),
          examInDays: exams[c.mod] > day ? exams[c.mod] - day : null, overdueDays: day - c.nextDay,
          questions: Array.from({ length: c.cycleSize }, () => conceptMinutes(c.st.level, kind)),
        };
      });
      const plan = planDay(cycles, { cap: DAILY_CAP_DEFAULT, gradedToday: 0 });
      const byId = new Map(cs.map((c) => [c.id, c]));
      for (const cy of plan.planned) {
        const c = byId.get(cy.conceptId) as LadderConcept, p = recall(c, day), recalled = rnd() < p;
        const grades = cy.questions.map(() => {
          const truePass = recalled && rnd() < STUDENT.deepPass[Math.min(4, c.st.level) - 1];
          const pass = rnd() < STUDENT.deepFlip ? !truePass : truePass;
          return { mastery: pass ? (rnd() < STUDENT.fastShare ? 95 : 85) : recalled ? 60 : 30, coreGap: !pass && !recalled };
        });
        const dec = decideOutcome(c.st, grades), exam = examRef(c.mod, day);
        const ladderDay = balanceDay(day + dec.gapDays, dec.gapDays, (d) => dueLoad.get(d) ?? 0);
        const f = consumeExamPulls(c.f, day, exam);
        const next = examDayFor({ id: c.id, level: dec.next.level, maintenance: dec.next.maintenance, ladderDay, lastReviewDay: day, lastMastery: dec.mean, ...f }, exam, day, (d) => pullLoad[c.mod].get(d) ?? 0);
        c.st = dec.next; c.cycleSize = dec.nextCycleSize; c.ladderDay = ladderDay; c.lastReviewDay = day; c.lastMastery = dec.mean;
        place(c, next);
        const ev: ReviewEvent = { day, correct: recalled, confidence: p >= STUDENT.sureAbove ? "sure" : "unsure", source: "deep", closed: false, sessionCorrect: recalled ? 2 : 0, context: "spaced" };
        const tru = decideMemory(c.truth, ev, 0.9, P.memory);
        if (tru.outcome === "grow") c.k *= Math.exp(gauss() * STUDENT.growthSd);
        c.truth = tru.next;
        if (day < exams[c.mod] && c.lastMastery !== null) { stats.modules[c.mod].reviews++; if (day >= exams[c.mod] - 10) stats.modules[c.mod].reviewsLast10++; }
        stats.deepItems += cy.questions.length;
      }
      const minutes = (list: PlanCycle<number>[]) => list.reduce((s, cy) => s + cy.questions.reduce((a, q) => a + q, 0), 0);
      ps.study++; ps.budget += budget; ps.due += minutes(cycles); ps.fresh += minutes(cycles.filter((cy) => !carried.has(cy.conceptId)));
      carried = new Set(plan.deferred.map((cy) => cy.conceptId)); ps.planned += minutes(plan.planned); ps.dropped += minutes(plan.deferred);
      ps.over += Math.max(0, minutes(plan.planned) - budget); ps.lanes.depth += minutes(plan.planned); ps.rounds += Math.ceil(plan.plannedQuestions / 10);
      if (plan.deferred.length) ps.drops["ladder cycles"] = (ps.drops["ladder cycles"] ?? 0) + minutes(plan.deferred);
    }
    if (!lectureDay(day)) continue;
    MODULES.forEach((_, m) => {
      if (!lecturesOn(v, m, day)) return;
      const lecture = order++;
      const added = applyRankCap(INVENTORY, A_CAP_DEFAULT).flatMap((r, i) => r.tracked && r.rank === "A" ? [{
        id: `L${lecture}c${i}`, mod: m, lecture, week: weekOf(day), cycleSize: r.cycleSize, ladderDay: day + 1, nextDay: day + 1, f: { ...CLEARED },
        st: { rank: "A" as Rank, level: 1 as Stufe, phase: "review" as const, maintenance: 0, lapseCount: 0, lapseStreak: 0, lastOutcome: null },
        lastReviewDay: null, lastMastery: null, truth: newState("core", "T1"), k: Math.exp(gauss() * STUDENT.stabilitySd),
      }] : []);
      for (const c of added) { cs.push(c); bump(dueLoad, c.nextDay, 1); }
      const plan = placeExamPulls(added.map(examConcept), examRef(m, day), day, (d) => pullLoad[m].get(d) ?? 0);
      plan.placements.forEach((p, j) => place(added[j], p));
    });
  }
  return stats;
}

// §5 aggregate
export interface VariantResult { name: string; note: string; engine: Variant["engine"]; high: boolean; sum: RunStats }
export interface SimResult { seeds: number; firstSeed: number; variants: VariantResult[] }
export interface SimOptions { seeds: number; firstSeed?: number; only?: readonly string[]; onVariant?: (name: string) => void }

/** Adds run b into a, field by field (nested records of numbers; a label missing in a starts at 0). */
function addInto(a: Record<string, unknown>, b: Record<string, unknown>) {
  for (const [k, x] of Object.entries(b)) {
    if (typeof x === "number") a[k] = ((a[k] as number | undefined) ?? 0) + x;
    else if (x && typeof x === "object") addInto((a[k] ??= Array.isArray(x) ? [] : {}) as Record<string, unknown>, x as Record<string, unknown>);
  }
}

/** The variants `only` names (all when empty), in the sweep's order. */
function chosenVariants(only?: readonly string[]): Variant[] {
  return VARIANTS.filter((v) => !only?.length || only.includes(v.name));
}

/** One variant over seeds firstSeed … firstSeed + seeds − 1 under one fresh policy copy, added up
 *  in seed order (so the float sums never depend on who ran them). */
export function runVariant(v: Variant, seeds: number, firstSeed: number): VariantResult {
  const P = policyFor(v), run = v.engine === "ladder" ? runLadder : runTeam;
  const sum = run(v, P, firstSeed);
  for (let s = 1; s < seeds; s++) addInto(sum as unknown as Record<string, unknown>, run(v, P, firstSeed + s) as unknown as Record<string, unknown>);
  return { name: v.name, note: v.note, engine: v.engine, high: v.high === true, sum };
}

/** Runs every selected variant, one after the other. */
export function simulate(opts: SimOptions): SimResult {
  const firstSeed = opts.firstSeed ?? 1;
  const variants = chosenVariants(opts.only).map((v) => {
    const r = runVariant(v, opts.seeds, firstSeed);
    opts.onVariant?.(v.name);
    return r;
  });
  return { seeds: opts.seeds, firstSeed, variants };
}

const SELF = fileURLToPath(import.meta.url);
const WORKER_FLAG = "--sim-worker";
interface WorkerJob { simJob: string; seeds: number; firstSeed: number }
interface WorkerReply { simResult: VariantResult }

/**
 * simulate() on `jobs` child processes of this script, one variant per job: each child runs
 * runVariant exactly as simulate() does and the parent keeps the sweep's order, so the result
 * (and the report) is the same whatever the number of jobs. IPC is JSON, which carries every
 * finite double exactly.
 */
export async function simulateParallel(opts: SimOptions & { jobs: number }): Promise<SimResult> {
  const firstSeed = opts.firstSeed ?? 1, chosen = chosenVariants(opts.only);
  const out: VariantResult[] = new Array(chosen.length);
  const children: ReturnType<typeof fork>[] = [];
  let next = 0;
  const worker = () => new Promise<void>((resolve, reject) => {
    const child = fork(SELF, [WORKER_FLAG], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
    children.push(child);
    let busy = -1;
    const give = () => {
      if (next >= chosen.length) { busy = -1; child.disconnect(); return; }
      busy = next++;
      child.send({ simJob: chosen[busy].name, seeds: opts.seeds, firstSeed } satisfies WorkerJob);
    };
    child.on("message", (m: Partial<WorkerReply>) => {
      if (!m || typeof m !== "object" || !m.simResult || busy < 0) return;
      out[busy] = m.simResult;
      opts.onVariant?.(chosen[busy].name);
      give();
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => (busy < 0 && code === 0 ? resolve() : reject(new Error(`sim worker stopped (${signal ?? `exit ${code}`}) during ${busy >= 0 ? chosen[busy].name : "start-up"}`))));
    give();
  });
  try {
    await Promise.all(Array.from({ length: Math.max(1, Math.min(Math.floor(opts.jobs), chosen.length)) }, worker));
  } catch (e) {
    next = chosen.length;
    for (const c of children) if (c.exitCode === null) c.kill();
    throw e;
  }
  return { seeds: opts.seeds, firstSeed, variants: out };
}

/** The child side of simulateParallel: one reply per job, until the parent disconnects. */
function serveJobs() {
  process.on("message", (m: Partial<WorkerJob>) => {
    if (!m || typeof m !== "object" || typeof m.simJob !== "string") return;
    const v = VARIANTS.find((x) => x.name === m.simJob);
    if (!v || !Number.isInteger(m.seeds) || !Number.isInteger(m.firstSeed)) throw new Error(`sim worker: bad job ${JSON.stringify(m)}`);
    process.send?.({ simResult: runVariant(v, m.seeds as number, m.firstSeed as number) } satisfies WorkerReply);
  });
}

// §6 report
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * a) / b)} %` : "–");
const per = (a: number, b: number, d = 0) => (b > 0 ? (a / b).toFixed(d) : "–");
const row = (cells: readonly (string | number)[]) => `| ${cells.join(" | ")} |`;
const head = (cells: readonly string[]) => `${row(cells)}\n${row(cells.map(() => "---"))}`;
const sumOf = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
/** Periods of the lever table: October, November–December, January, the exam weeks. */
const LEVER_PERIODS = [0, 1, 3, 5];
/** The planner's DroppedWhat keys (and the sim's own) as the report names them. */
const DROP_LABELS: Record<string, string> = {
  intake: "intake", deep_start: "deep start", deep_repeat: "deep items", reviews_t1: "T1/core reviews", reviews_t2: "T2 reviews",
  exam_window: "exam window", sweeps: "sweeps", no_item: "no item", integration: "integration", "ladder cycles": "ladder cycles",
};

/** Per variant: T1 overdue share (max over modules), massing (max), week 12–16 Kern at depth ≥ 3. */
function checks(v: VariantResult) {
  const m = v.sum.modules;
  const t1 = v.engine === "ladder" ? null : Math.max(...m.map((x) => (x.t1 ? x.t1Overdue / x.t1 : 0)));
  const massing = Math.max(...m.map((x) => (x.reviews ? x.reviewsLast10 / x.reviews : 0)));
  const late = sumOf(m, (x) => x.late), late3 = sumOf(m, (x) => x.lateDepth3);
  return { t1, massing, late: late ? late3 / late : 0 };
}

/** One period's drops: minutes per study day, then the three largest kinds. */
function dropCell(p: PeriodStat) {
  if (!p.study) return "–";
  const top = Object.entries(p.drops).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3);
  return top.length ? `${per(p.dropped, p.study)}: ${top.map(([k, m]) => `${DROP_LABELS[k] ?? k} ${per(m, p.study)}`).join(", ")}` : "0";
}

export function renderReport(r: SimResult): string {
  const S = r.seeds, out: string[] = [];
  out.push(`# Konzept-Lernen — semester simulation (E1)`, "");
  out.push(`${S} seed(s) from ${r.firstSeed} · book §10.2 · \`scripts/concept-semester-sim.ts\` · a report, not a gate: the owner picks the levers (D40, O20).`);
  out.push(`Term 05.10.2026–04.02.2027, Klausuren ${MODULES.map((m, i) => `${m} ${EXAMS[i].slice(8)}.${EXAMS[i].slice(5, 7)}.`).join(", ")} 2027; BASE 6 uploads a week, „·high“ 9.`);
  out.push(`Thresholds written before running: T1 overdue at the exam ≤ ${THRESHOLDS.t1OverdueMax * 100} % · no module with > ${THRESHOLDS.massingMax * 100} % of its reviews in its last 10 days · ≥ ${THRESHOLDS.lateDepth3Min * 100} % of week 12–16 Kern at depth ≥ 3.`);
  out.push(`Not modelled: authoring (every item exists when it is planned), procedures, appeals and reports; weekly integration items cost their minutes on lecture-term Saturdays but credit nothing (since P3d); exam profiles stay unconfirmed (the labelled 20 % single-choice default; confirmed in C·sc50 and C·sc100). He does every planned item of every study day.`, "");

  out.push(`## Lever table`, "");
  out.push(`**min/day**: minutes per study day that fell due since the last study day (the demand: what the planner left out the day before is not counted again) / the calendar's budget · **studied**: minutes planned and done per study day over the term · **Kern at target by E−7**: share of each module's Kern concepts complete at their target depth one week before its Klausur, then all modules with the mean count per run · **T1 recall on exam day**: simulated recall of all T1 facts of the module (a fact never introduced counts 0) · the day view's projection at E−7 over the T1 facts uploaded by then (a fact still waiting for intake is projected from its intake day) · **T1 kept**: simulated T1 recall on exam day summed, per upload (what a cap keeps) · **thresholds**: T1 overdue · massing · week 12–16 depth ≥ 3, in the order above.`, "");
  out.push(head(["policy", "what", ...LEVER_PERIODS.map((i) => `min/day ${PERIODS[i][0]}`), "studied", `Kern at target by E−7 (${MODULES.join(" · ")} · all)`, "T1 recall on exam day: simulated · projected", "T1 kept", "T1 overdue at E (max)", "massing (max)", "wk 12–16 Kern at depth ≥ 3", "thresholds"]));
  for (const v of r.variants) {
    const p = v.sum.periods, m = v.sum.modules, c = checks(v);
    const t1 = sumOf(m, (x) => x.t1), t1r = sumOf(m, (x) => x.t1Recall), proj = sumOf(m, (x) => x.projT1), projN = sumOf(m, (x) => x.projN);
    const kern = sumOf(m, (x) => x.kern), kernAt = sumOf(m, (x) => x.kernAtTarget);
    const ok = (b: boolean | null) => (b === null ? "–" : b ? "✓" : "✗");
    out.push(row([
      `**${v.name}**`, v.note, ...LEVER_PERIODS.map((i) => `${per(p[i].fresh, p[i].study)} / ${per(p[i].budget, p[i].study)}`),
      per(sumOf(p, (x) => x.planned), sumOf(p, (x) => x.study)),
      `${m.map((x) => pct(x.kernAtTarget, x.kern).replace(" %", "")).join(" · ")} · **${pct(kernAt, kern)}** (${per(kernAt, S)} of ${per(kern, S)})`,
      v.engine === "ladder" ? "–" : `${pct(t1r, t1)} · ${pct(proj, projN)}`, per(t1r, sumOf(m, (x) => x.uploads), 1),
      c.t1 === null ? "–" : pct(c.t1, 1), pct(c.massing, 1), pct(c.late, 1),
      `${ok(c.t1 === null ? null : c.t1 <= THRESHOLDS.t1OverdueMax)}${ok(c.massing <= THRESHOLDS.massingMax)}${ok(c.late >= THRESHOLDS.lateDepth3Min)}`,
    ]));
  }
  out.push("", `A = the live ladder: Kern = tracked rank-A concepts (A cap ${A_CAP_DEFAULT}), "at target" = a passed Stufe-3 question, "depth ≥ 3" = Stufe ≥ 3, no facts; it plans by its ${DAILY_CAP_DEFAULT}-question cap, not by minutes, so "studied" may exceed the budget. Massing = share of a module's graded spaced reviews that fall in its last 10 days before the Klausur.`, "");

  out.push(`## Targets (P3b)`, "");
  const T = TARGETS, q = (x: number) => pct(x, 1);
  out.push(`BASE at 60/45 min: T1 recall ≥ ${q(T.t1Recall)} · T1 overdue ≤ ${q(T.t1OverdueMax)} · Kern at target ≥ ${q(T.kernAll)}, every module ≥ ${q(T.kernModule)} · week 12–16 depth ≥ 3 ≥ ${q(T.lateDepth3)} · |projected − simulated| ≤ ${Math.round(T.projGap * 100)} points · demand Oct and Nov–Dec ≤ ${q(T.demandMax)} of the budget · massing ≤ ${q(THRESHOLDS.massingMax)}; HIGH: T1 recall ≥ ${q(T.high.t1Recall)}, Kern ≥ ${q(T.high.kernAll)}. A variant with more minutes or less time is judged by the same bar; "worst module" = the largest per-module projection error.`, "");
  out.push(head(["policy", "demand Oct · Nov–Dec", "Kern at target (weakest module)", "wk 12–16 depth ≥ 3", "T1 recall sim · proj (gap)", "worst module", "T1 overdue (max)", "massing (max)", "met"]));
  for (const v of r.variants.filter((x) => x.engine === "team")) {
    const p = v.sum.periods, m = v.sum.modules, c = checks(v), dem = [0, 1].map((i) => p[i].fresh / p[i].budget);
    const kAll = sumOf(m, (x) => x.kernAtTarget) / sumOf(m, (x) => x.kern), kMin = Math.min(...m.map((x) => x.kernAtTarget / x.kern));
    const sim = sumOf(m, (x) => x.t1Recall) / sumOf(m, (x) => x.t1), proj = sumOf(m, (x) => x.projT1) / sumOf(m, (x) => x.projN), gap = proj - sim;
    const worst = Math.max(...m.map((x) => (x.projN && x.simN ? Math.abs(x.projT1 / x.projN - x.simT1 / x.simN) : 0)));
    const met = v.high ? [sim >= TARGETS.high.t1Recall, kAll >= TARGETS.high.kernAll]
      : [sim >= TARGETS.t1Recall, (c.t1 ?? 1) <= TARGETS.t1OverdueMax, kAll >= TARGETS.kernAll && kMin >= TARGETS.kernModule, c.late >= TARGETS.lateDepth3,
        Math.abs(gap) <= TARGETS.projGap, dem.every((x) => x <= TARGETS.demandMax), c.massing <= THRESHOLDS.massingMax];
    out.push(row([`**${v.name}**`, dem.map((x) => pct(x, 1)).join(" · "), `${pct(kAll, 1)} (${pct(kMin, 1)})`, pct(c.late, 1),
      `${pct(sim, 1)} · ${pct(proj, 1)} (${gap >= 0 ? "+" : ""}${(100 * gap).toFixed(1)})`, `${(100 * worst).toFixed(1)} pp`, pct(c.t1 ?? 0, 1), pct(c.massing, 1),
      `${met.filter(Boolean).length}/${met.length} ${met.map((b) => (b ? "✓" : "✗")).join("")}`]));
  }
  out.push("");

  out.push(`## Targets (P3d)`, "");
  const D = TARGETS_P3D;
  out.push(`BASE: T1 recall ≥ ${q(D.t1Recall)} · T1 overdue ≤ ${q(D.t1OverdueMax)} · Kern at target ≥ ${q(D.kernAll)}, every module ≥ ${q(D.kernModule)} · week 12–16 depth ≥ 3 ≥ ${q(D.lateDepth3)} · |projected − simulated| ≤ ${Math.round(D.projGap * 100)} points · demand ≤ ${q(D.demandMax)} of the budget in every period · massing ≤ ${q(THRESHOLDS.massingMax)}; HIGH: T1 recall ≥ ${q(D.high.t1Recall)}, Kern ≥ ${q(D.high.kernAll)}. **Kept per upload** (simulated exam-day recall summed): T1 (with the core-facet facts), T2; Kern per upload; depth 4 = Kern that passed depth 4 by the exam, share of all Kern.`, "");
  out.push(head(["policy", "demand max (period)", "Kern at target (weakest)", "wk 12–16 depth ≥ 3", "T1 recall sim · proj (gap)", "T1 overdue (max)", "massing (max)", "T1 · T2 kept", "Kern", "depth 4", "met"]));
  for (const v of r.variants.filter((x) => x.engine === "team")) {
    const p = v.sum.periods, m = v.sum.modules, c = checks(v), ups = sumOf(m, (x) => x.uploads);
    const dem = p.map((x, i) => [x.budget ? x.fresh / x.budget : 0, i] as const).reduce((a, b) => (b[0] > a[0] ? b : a));
    const kAll = sumOf(m, (x) => x.kernAtTarget) / sumOf(m, (x) => x.kern), kMin = Math.min(...m.map((x) => x.kernAtTarget / x.kern));
    const sim = sumOf(m, (x) => x.t1Recall) / sumOf(m, (x) => x.t1), gap = sumOf(m, (x) => x.projT1) / sumOf(m, (x) => x.projN) - sim;
    const met = v.high ? [sim >= D.high.t1Recall, kAll >= D.high.kernAll]
      : [sim >= D.t1Recall, (c.t1 ?? 1) <= D.t1OverdueMax, kAll >= D.kernAll && kMin >= D.kernModule, c.late >= D.lateDepth3, Math.abs(gap) <= D.projGap, dem[0] <= D.demandMax, c.massing <= THRESHOLDS.massingMax];
    out.push(row([`**${v.name}**`, `${pct(dem[0], 1)} (${PERIODS[dem[1]][0]})`, `${pct(kAll, 1)} (${pct(kMin, 1)})`, pct(c.late, 1),
      `${pct(sim, 1)} · ${pct(sim + gap, 1)} (${gap >= 0 ? "+" : ""}${(100 * gap).toFixed(1)})`, pct(c.t1 ?? 0, 1), pct(c.massing, 1),
      `${per(sumOf(m, (x) => x.t1Recall), ups, 1)} · ${per(sumOf(m, (x) => x.t2Recall), ups, 1)}`, per(v.sum.kern, ups, 2), pct(sumOf(m, (x) => x.depth4), sumOf(m, (x) => x.core)),
      `${met.filter(Boolean).length}/${met.length} ${met.map((b) => (b ? "✓" : "✗")).join("")}`]));
  }
  out.push("");

  out.push(`## T1 by deck size (P9b)`, "");
  out.push(`Per deck band (content pages ${DECK_BANDS.map((b) => b.label).join(" · ")}): the uploads' share, their mean content pages, the mean non-core T1 cap an upload got, how many a cap's top held below their share (the ceiling \`facts.t1UploadCeiling\`; in an even split the range's top), and the T1 facts an upload keeps (simulated exam-day recall summed per upload, its core-facet facts included), also per 10 content pages. Deck sizes: triangular ${DECK_PAGES.min}–${DECK_PAGES.max} pages, mode ${DECK_PAGES.mode}; the stress variants add ${STRESS.bigDecks} decks of ${STRESS.bigPages[0]}–${STRESS.bigPages[1]} pages in lecture weeks ${STRESS.bigWeeks.join(", ")} and 9 uploads in week ${STRESS.highWeek}.`, "");
  out.push(head(["policy", "uploads", "mean pages", "non-core T1 cap", "at the top", "T1 kept per upload", "T1 kept per 10 pages"]));
  for (const v of r.variants.filter((x) => x.engine === "team")) {
    const b = v.sum.bands, ups = sumOf(b, (x) => x.uploads), cells = (f: (x: BandStat) => string) => b.map(f).join(" · ");
    out.push(row([`**${v.name}**`, cells((x) => pct(x.uploads, ups)), cells((x) => per(x.pages, x.uploads)), cells((x) => per(x.t1Cap, x.uploads, 1)),
      cells((x) => pct(x.atCeiling, x.uploads)), cells((x) => per(x.t1Recall, x.uploads, 1)), cells((x) => per(10 * x.t1Recall, x.pages, 2))]));
  }
  out.push("");

  out.push(`## Sets (P9c)`, "");
  out.push(`A named list is ONE set row at \`facts.setRowSlots\` slots inside its tier's cap; he recalls each member on its own. Planned minutes per unit over the term, a T1 set against a T1 fact (core-facet facts included): the measure the price is re-derived from.`, "");
  out.push(head(["policy", ...SET_COLUMNS]));
  for (const v of r.variants) {
    const cells = setCells(v.sum, sumOf(v.sum.modules, (x) => x.uploads));
    if (v.engine === "team" && cells) out.push(row([`**${v.name}**`, ...cells]));
  }
  out.push("");

  out.push(`## Drops per period`, "");
  out.push(`Minutes per study day the planner left out (view-only: the item stays due, so one left out on n days counts n times), then the three largest kinds.`, "");
  out.push(head(["policy", ...PERIODS.map(([label]) => label)]));
  for (const v of r.variants) out.push(row([`**${v.name}**`, ...v.sum.periods.map(dropCell)]));

  for (const v of r.variants) {
    const { periods, modules } = v.sum;
    out.push("", `## ${v.name} — ${v.note}`, "", `### Minutes per study day, by period`, "");
    out.push(head(["period", "study days", "budget", "new due", "due incl. carried", "planned", "over budget", "dropped", "Runden", "breadth · depth · format", "intake debt (mean · max)", "integration min/week"]));
    periods.forEach((p, i) => out.push(row([
      PERIODS[i][0], per(p.study, S), per(p.budget, p.study), per(p.fresh, p.study), per(p.due, p.study), per(p.planned, p.study), per(p.over, p.study, 1), per(p.dropped, p.study, 1),
      per(p.rounds, p.study, 1), (["breadth", "depth", "format"] as const).map((l) => pct(p.lanes[l], p.planned)).join(" · "), `${per(p.intakeDebt, p.study)} · ${per(p.intakeDebtMax, S)}`,
      per(7 * p.integration, p.days),
    ])));
    out.push("", `### Per module`, "");
    out.push(head(["module", "Klausur", "Kern at target E−7", "wk 12–16 depth ≥ 3", "T1 recall at E", "T2", "T3", "core", "T1 overdue at E", "of it never introduced", "core overdue", "massing", "unplaced windows", "T1 projection error"]));
    modules.forEach((x, i) => out.push(row([
      MODULES[i], EXAMS[i], pct(x.kernAtTarget, x.kern), pct(x.lateDepth3, x.late), pct(x.t1Recall, x.t1), pct(x.t2Recall, x.t2), pct(x.t3Recall, x.t3),
      pct(x.coreRecall, x.core), pct(x.t1Overdue, x.t1), pct(x.t1New, x.t1), pct(x.coreOverdue, x.core), pct(x.reviewsLast10, x.reviews),
      per(x.unplaced, S, 1), x.projN && x.simN ? `${((100 * x.projT1) / x.projN - (100 * x.simT1) / x.simN).toFixed(1)} pp` : "–",
    ])));
    out.push("", `T1 projection error = the planner's projection at E−7 minus the simulated exam-day recall of the same T1 facts (percentage points).`);
    const labels = [...new Set(periods.flatMap((p) => Object.keys(p.drops)))].sort();
    out.push("", `### Dropped minutes per study day, by period`, "");
    if (!labels.length) out.push("nothing dropped");
    else {
      out.push(head(["period", ...labels.map((l) => DROP_LABELS[l] ?? l)]));
      periods.forEach((p, i) => out.push(row([PERIODS[i][0], ...labels.map((l) => per(p.drops[l] ?? 0, p.study, 1))])));
    }
    if (v.engine === "team") out.push("", `T2 facts demoted to pre-exam sweeps (chronic debt): ${pct(v.sum.sweepOnlyT2, v.sum.t2Units)} · T1 facts demoted (intake debt) per run: ${per(v.sum.sweepOnlyT1, S)} · deep items per run: ${per(v.sum.deepItems, S)} · Kern per upload: ${per(v.sum.kern, sumOf(modules, (x) => x.uploads), 2)} · core-facet T1 facts per upload (on top of the T1 cap): ${per(v.sum.coreFacts, sumOf(modules, (x) => x.uploads), 1)} · set members per upload with their own rows (C·P9b, on top of the caps): ${per(v.sum.setMembers, sumOf(modules, (x) => x.uploads), 1)} · set rows per upload (inside their caps): ${per(v.sum.setUnits, sumOf(modules, (x) => x.uploads), 2)} · planned minutes per unit over the term: ${minutesLine(v.sum)}.`);
    else out.push("", `ladder questions per run: ${per(v.sum.deepItems, S)}.`);
  }
  return `${out.join("\n")}\n`;
}

// §7 CLI
async function main(argv: readonly string[]) {
  if (argv.includes(WORKER_FLAG)) return serveJobs();
  const value = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
  const seeds = Number(value("seeds") ?? 200), firstSeed = Number(value("first-seed") ?? 1);
  const jobs = Number(value("jobs") ?? Math.max(1, Math.ceil(os.availableParallelism() / 2)));
  const only = (value("only") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!Number.isInteger(seeds) || seeds < 1 || !Number.isInteger(firstSeed)) throw new Error("--seeds needs an integer ≥ 1, --first-seed an integer");
  if (!Number.isInteger(jobs) || jobs < 1) throw new Error("--jobs needs an integer ≥ 1");
  const unknown = only.filter((n) => !VARIANTS.some((v) => v.name === n));
  if (unknown.length) throw new Error(`unknown variant(s) ${unknown.join(", ")}; known: ${VARIANTS.map((v) => v.name).join(", ")}`);
  const dir = path.resolve(value("out") ?? path.join(os.tmpdir(), "concept-semester-sim"));
  const t0 = performance.now();
  const onVariant = (name: string) => console.error(`  ${name} done (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  const result = jobs > 1 ? await simulateParallel({ seeds, firstSeed, only, jobs, onVariant }) : simulate({ seeds, firstSeed, only, onVariant });
  const report = renderReport(result);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "report.md"), report);
  writeFileSync(path.join(dir, "summary.json"), `${JSON.stringify(result, null, 1)}\n`);
  const detail = report.indexOf("\n## ", report.indexOf("## Drops per period") + 1);
  console.log(detail < 0 ? report : report.slice(0, detail));
  console.log(`report: ${path.join(dir, "report.md")}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  main(process.argv.slice(2)).catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
}
