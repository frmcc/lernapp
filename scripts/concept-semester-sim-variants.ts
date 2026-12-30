// dev · Konzept-Lernen team engine: the semester simulation's variants — each a CONCEPT_POLICY copy tuned one way
/**
 * The sweep list of `scripts/concept-semester-sim.ts` (§2 there): every variant the simulation runs,
 * the tunings they apply to a fresh policy copy, and `policyFor`, which makes that copy. Split from
 * the simulation at P9b (its size cap); the scenario, both engines, the aggregate and the report stay
 * there. Pure: nothing module-level is mutated, so seeds and --jobs workers see the same variants.
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import type { ModuleProfile } from "../src/lib/concepts/concept-profile";

/** [P9b] The ceiling grid run next to C and C·stress (the default `facts.t1UploadCeiling` is C itself). */
const CEILINGS = [20, 25, 30, 35, 40, 45, 50];
export type Mut<T> = T extends readonly (infer E)[] ? Mut<E>[] : T extends object ? { -readonly [K in keyof T]: Mut<T[K]> } : T;
export interface Variant {
  name: string; note: string; engine: "team" | "ladder"; high?: boolean; weekendsOff?: boolean; sickJanuary?: boolean;
  /** One low-energy week (11.–17.01.): Mon–Sat at these minutes, Sunday 60 (his own period). */
  lowWeek?: number; tune?: (p: Mut<ConceptPolicy>) => void;
  /** [P9b] Big decks in bursts and one 9-upload week (`STRESS`). */
  stress?: boolean;
  /** [P9b review] Only what the caps allowed before the review: one core fact per core facet, no
   *  sets (no set rows, no members with rows). */
  capsOnly?: boolean;
  /** [P9c] The P9b load („C·P9b“): every set member its own fact row and every measured core fact on
   *  top of the caps (`concept-semester-sim-sets.ts › MEASURED_LOAD`; the default until FID-5). */
  membersLoad?: boolean;
  /** [P9c] Every live set of the P9b replay a set row (`concept-semester-sim-sets.ts › ALL_SETS`)
   *  instead of what the P9c settle keeps (`SET_UNIT_LOAD`). */
  allSets?: boolean;
  /** [P9c] Set rows per content page × setDensity; with sizeMinutes a set item's minutes grow with its
   *  members (`concept-semester-sim-sets.ts › SIZE_MINUTES`) instead of the flat priors. */
  setDensity?: number; sizeMinutes?: boolean;
  /** [owner, 2026-11-24] Every module's exam profile confirmed with this share (0–100) single choice, the rest short
   *  open answers: the practice shares and the depth-4 slots follow it (`examProfileOf`). */
  closedExam?: number;
  /** [owner, 2026-11-24] His real timetable: 10 uploads a week (four modules twice). */
  ten?: boolean;
  /** „Nur T1“ on in every module: a T2 row rests all term (`concept-t1-only.ts › restsUnderT1Only`). */
  t1Only?: boolean;
  /** Past semesters behind him, and what of them still comes back: "kern" (the default rule, `concept-past.ts`) or "all"
   *  (every row at the dormant target, as before the rule). Their minutes come off each study day (`pastMinutesOf`). */
  pastSemesters?: number; pastKeep?: "kern" | "all";
  /** „Fall zum Ankreuzen“: the share (0–1) of Kern concepts code could derive a ticked case twin for; their non-promoting
   *  deep turn is ticked on the practice closed share (`concept-plan-candidates.ts › ticksCase`). 1 = the upper bound. */
  caseTwins?: number;
  /** [owner, 2026-11-28] He uploads but opens no Runde before this ISO day (his first weeks of WS 2026: 110 lectures, 19
   *  answers): each day's plan is made and nothing of it is done, and the nights count their study days all the same. */
  idleUntil?: string;
  /** „Aufholen“ in every module from `idleUntil` on (`concept-catch-up.ts › restoreParked`, `concept-t1-only.ts ›
   *  catchUpOn`): what the nights parked before he was ever asked it is back that day, and no night parks after it. */
  catchUp?: boolean;
  /** [owner, 2026-12-29] One module (its index) on „Klausur-Sprint“ (`concept-sprint.ts`): nothing of it before
   *  `sprint.days` before its exam, then `minutes` a calendar day on it alone, beside the normal day of the others. `plan`:
   *  "steps" = the app's sprint, "normal" = the comparison, the normal planner on the same minutes. */
  sprint?: { module: number; minutes: number; plan: "steps" | "normal" };
}
/**
 * [owner, 2026-11-24] The levers of the study algorithm and the variants that model each (`docs/concepts-algorithm.md`):
 * what decides what, when and how much he studies. A change to a lever is checked by running its variants beside
 * „C·u10“ (his real 10 uploads a week); a NEW lever gets a row here — with a variant, or a `why` that says what stands in
 * for one. Suite conceptsim pins that every module-scope rule (`concept-t1-only.ts › SCOPE_RULES`) has its row and every
 * named variant exists.
 */
export const LEVERS: readonly { lever: string; what: string; variants: readonly string[]; why?: string }[] = [
  { lever: "uploads", what: "uploads a week (the caps per upload follow his minutes)", variants: ["C·u10", "C·high"] },
  { lever: "examFormat", what: "the exam profile's format shares (`concept-profile.ts › practiceShares`, `› openDepthShare`)", variants: ["C·sc50", "C·sc100", "C·u10·sc100"] },
  { lever: "on", what: "„Nur T1“: a module's T2 rows rest", variants: ["C·u10·t1only"] },
  { lever: "focusOnly", what: "„Nur Kontrollfragen“: what his attached questions do not name rests", variants: [],
    why: "the share of rows a lecturer's questions name is his data, never a prior; the rest rule is „Nur T1“'s with fewer rows left, so C·u10·t1only bounds its load from above" },
  { lever: "goalsOnly", what: "„Nur Folien-Hinweise“: what the slides' own Lernziele and Prüffragen do not name rests", variants: [],
    why: "as focusOnly: the named share is his lecturers' data; C·u10·t1only bounds its load from above" },
  { lever: "paused", what: "„Modul pausieren“: every row of the module rests", variants: [],
    why: "a paused module is no module of the term: its timetable is C·u10 with fewer uploads, which C (6 a week) covers" },
  { lever: "past", what: "a past module keeps only its Kern (`concept-past.ts`)", variants: ["C·u10·past3", "C·u10·past3all"] },
  { lever: "caseTicks", what: "„Fall zum Ankreuzen“: a Kern's non-promoting deep turn is ticked on the practice closed share when code derived its case twin (`concept-case-twin.ts`, `format.caseTicks`)", variants: ["C·u10·sc100·case"],
    why: "the variant is the upper bound — EVERY Kern has a twin; how many really have a live vignette and two partner concepts is his data (the night's `caseTwins` commit counts them)" },
  { lever: "catchUp", what: "„Aufholen“: what the night parked before he was ever asked it returns to daily practice, and nothing of the module is parked while on (`concept-catch-up.ts`)", variants: ["C·u10·idle", "C·u10·idle·aufholen", "C·u10·idle·aufholen·t1only"],
    why: "the pair is his own term — nine weeks of uploads without a Runde, then daily study from 2026-12-07 — without the switch and with it in every module; it rests no row, so „C·u10“ is untouched while it is off" },
  { lever: "sprint", what: "„Klausur-Sprint“: a module rests until 30 days before its exam, then it is planned alone in steps, what carries the exam first (`concept-sprint.ts`)",
    variants: ["C·u10·sprint60", "C·u10·late60", "C·u10·sprint120", "C·u10·late120"],
    why: "each pair is one module (M8) at the same minutes a day: the sprint's steps against the normal planner started just as late; how much he studies a day is his choice, so 60 and 120 bound it" },
  { lever: "project", what: "a Referat or project: its module rests in every plan of his days and is planned alone on its own minutes (`concept-project-scope.ts`)", variants: [],
    why: "a project takes no minute of the day's budget and none of an upload's caps (its sources are not counted among his uploads a week), so the term is „C·u10“ with it or without; its own load is bounded by its minutes a day, which he sets" },
];

/** [J] One past semester as the term simulation leaves it (C at 6–10 uploads a week): T1 rows, spaced T2 rows and Kern
 *  cores still in review, and the share of dormant reviews he misses at the capped interval. */
export const PAST_SEMESTER = { t1: 1900, t2: 300, kern: 250, miss: 0.15 } as const;
/**
 * [J] The minutes a study day loses to past semesters: a dormant row is asked once per `memory.maxIntervalDays` (its interval
 * at the dormant target is capped there) and a miss costs its relearn and one more review; a fact at the forward prior, a
 * core at the core prior. "all": every T1 and spaced T2 row and every core comes back (before 2026-11-24); "kern": the cores
 * only (`concept-past.ts`). 0 without past semesters.
 */
export function pastMinutesOf(v: Variant, p: ConceptPolicy): number {
  if (!v.pastSemesters) return 0;
  const perRow = (1 + 2 * PAST_SEMESTER.miss) / p.memory.maxIntervalDays;
  const facts = v.pastKeep === "all" ? (PAST_SEMESTER.t1 + PAST_SEMESTER.t2) * p.minutesPrior.forward : 0;
  return Math.round(v.pastSemesters * perRow * (facts + PAST_SEMESTER.kern * p.minutesPrior.core) * 10) / 10;
}
/** The confirmed exam profile a `closedExam` variant gives every module (null: the labelled default, as in C). */
export function examProfileOf(v: Variant): ModuleProfile | null {
  if (v.closedExam === undefined) return null;
  return {
    id: null, semester: 1, subjectMain: "sim", moduleCode: "SIM", teil: 0, examId: null, formatMix: { sc: v.closedExam, open_short: 100 - v.closedExam },
    durationMin: null, aids: [], literature: { slides: true, chapters: [] }, teilScope: "own", software: null, successorCode: null, hasAltklausur: false,
    source: null, note: "", confirmedAt: "2026-10-05T00:00:00.000Z",
  };
}
export const VARIANTS: readonly Variant[] = [
  { name: "A", note: "the ladder as live", engine: "ladder" },
  { name: "C", note: "the defaults (P3d: the owner's budget)", engine: "team" },
  // [owner, 2026-11-24] the exam format: every module's profile confirmed as mostly ticked (the practice shares rise with it, depth-4 slots fall)
  { name: "C·sc50", note: "every exam confirmed 50 % single choice, 50 % short open answers", engine: "team", closedExam: 50 },
  { name: "C·sc100", note: "every exam confirmed 100 % single choice", engine: "team", closedExam: 100 },
  // [owner, 2026-11-24] his real term: 10 uploads a week; the scope switch; three past semesters before and after „only Kern comes back“
  { name: "C·u10", note: "10 uploads a week (four modules twice)", engine: "team", ten: true },
  { name: "C·u10·t1only", note: "C·u10 with „Nur T1“ in every module (T2 rests)", engine: "team", ten: true, t1Only: true },
  { name: "C·u10·past3all", note: "C·u10 after three semesters whose every row still comes back (before the past rule)", engine: "team", ten: true, pastSemesters: 3, pastKeep: "all" },
  { name: "C·u10·past3", note: "C·u10 after three semesters of which only Kern comes back (the past rule)", engine: "team", ten: true, pastSemesters: 3, pastKeep: "kern" },
  { name: "C·u10·sc100", note: "C·u10 with every exam confirmed 100 % single choice", engine: "team", ten: true, closedExam: 100 },
  { name: "C·u10·sc100·case", note: "C·u10·sc100 with a ticked case twin for EVERY Kern (the upper bound of „Fall zum Ankreuzen“)", engine: "team", ten: true, closedExam: 100, caseTwins: 1 },
  // [owner, 2026-11-28] his WS 2026 as it went: uploads from week 1, no Runde until 07.12., then daily — without „Aufholen“ and with it
  { name: "C·u10·idle", note: "C·u10 with no Runde before 2026-12-07 (nine weeks of uploads only), then daily study; what the nights parked stays parked", engine: "team", ten: true, idleUntil: "2026-12-07" },
  { name: "C·u10·idle·aufholen", note: "C·u10·idle with „Aufholen“ in every module from 2026-12-07: the parked units return, no night parks after it", engine: "team", ten: true, idleUntil: "2026-12-07", catchUp: true },
  { name: "C·u10·idle·aufholen·t1only", note: "C·u10·idle·aufholen with „Nur T1“ in every module too (T2 rests): the catch-up on the core points only", engine: "team", ten: true, idleUntil: "2026-12-07", catchUp: true, t1Only: true },
  // [owner, 2026-12-29] „Klausur-Sprint“ in M8 (exam 18.02.): nothing before 19.01., then 60 or 120 minutes a day — and the normal planner on the same days
  { name: "C·u10·sprint60", note: "C·u10 with M8 on „Klausur-Sprint“, 60 minutes a day on it from 30 days before its exam", engine: "team", ten: true, sprint: { module: 3, minutes: 60, plan: "steps" } },
  { name: "C·u10·late60", note: "C·u10·sprint60's days and minutes with the normal planner on M8 (what starting late costs without the sprint)", engine: "team", ten: true, sprint: { module: 3, minutes: 60, plan: "normal" } },
  { name: "C·u10·sprint120", note: "C·u10·sprint60 with 120 minutes a day on M8", engine: "team", ten: true, sprint: { module: 3, minutes: 120, plan: "steps" } },
  { name: "C·u10·late120", note: "C·u10·late60 with 120 minutes a day on M8", engine: "team", ten: true, sprint: { module: 3, minutes: 120, plan: "normal" } },
  { name: "C·P3c", note: "the P3c defaults (60×5/45/0, Christmas 45, exam time at the base week)", engine: "team", tune: p3c },
  { name: "O20", note: "decision 20's dials (the P3 defaults before tuning)", engine: "team", tune: o20 },
  // what each half of the tuning buys, and the one real choice inside it
  { name: "C·depthO20", note: "decision 20's depth dial (Kern 4, depth 4 for 2, least slack, no depth-1 credit)", engine: "team", tune: o20Depth },
  { name: "C·breadthO20", note: "decision 20's facts (T1 20, T2 25 spaced, T3 sweeps), targets and projection", engine: "team", tune: o20Breadth },
  { name: "C·spacedCredit", note: "depth 1 credited at the core's first spaced recall, not the intake Runde", engine: "team", tune: (p) => { p.depth.creditAtIntake = false; } },
  { name: "C·core1", note: "a Kern core's intake criterion 1 (P3b measured it so)", engine: "team", tune: (p) => { p.memory.intakeCriterionCore = 1; } },
  // the orchestrator's grid: Kern 2 vs 3 vs 4 × deep gap 3 vs 4 study days
  { name: "C·K3", note: "Kern 3 per upload", engine: "team", tune: (p) => kernFixed(p, 3) },
  { name: "C·K4", note: "Kern 4 per upload", engine: "team", tune: (p) => kernFixed(p, 4) },
  { name: "C·gap4", note: "deep items ≥ 4 study days apart", engine: "team", tune: (p) => { p.depth.minGapStudyDays = 4; } },
  { name: "C·K3·gap4", note: "Kern 3, deep gap 4", engine: "team", tune: (p) => { kernFixed(p, 3); p.depth.minGapStudyDays = 4; } },
  { name: "C·full2", note: "depth 4 for ≤ 2 Study/Theory/Method Kern of every upload (no minutes rule, no late gate)", engine: "team", tune: (p) => { p.depth.fullPerLecture = 2; p.depth.fullAdaptive = false; p.depth.fullLateDays = 0; } },
  { name: "C·slack", note: "depth lane by least slack", engine: "team", tune: (p) => { p.depth.laneOrder = "slack"; } },
  { name: "C·fifo", note: "depth lane first-in-first-out", engine: "team", tune: (p) => { p.depth.laneOrder = "fifo"; } },
  { name: "C·intake25", note: "intake cap 25", engine: "team", tune: (p) => { p.planner.intakeCap = 25; } },
  // the fact levers one at a time
  { name: "C·T1x12", note: "T1 at 4.75 min a fact (12 an upload)", engine: "team", tune: (p) => { p.facts.t1BudgetMinutesPerFact = 4.75; } },
  { name: "C·T1P3b", note: "P3b's T1 budget (5.75 min a fact, late 0.4 × cap ≥ 3) with the core facts on top", engine: "team", tune: t1P3b },
  { name: "C·late0", note: "no late-upload T1 cap", engine: "team", tune: (p) => { p.facts.t1LateDays = 0; } },
  { name: "C·t2spaced", note: "T2 as spaced recall at any minutes", engine: "team", tune: (p) => { p.facts.t2Role = "spaced"; } },
  { name: "C·rawProjection", note: "the projection counts a fact not yet learned from its intake day", engine: "team", tune: (p) => { p.memory.projectNewAsZero = false; } },
  // the levers that move a threshold's own yardstick: overdue is read against the target and the due day, week 12–16 on the exam day
  { name: "C·targets20", note: "decision 20's high targets (0.90 in term, 0.95 from the run-up)", engine: "team", tune: (p) => { p.memory.termTarget.high = 0.9; p.memory.examTarget.high = 0.95; } },
  { name: "C·snap0", note: "no exam snap", engine: "team", tune: (p) => { p.memory.examSnapDays = 0; } },
  { name: "C·late3off", note: "no late climb to depth 3 in E−7…E−2", engine: "team", tune: (p) => { p.depth.lateClimbToThree = false; } },
  // P3c's minute grid (the P3c defaults with more weekday minutes): what extra minutes bought there
  { name: "C·75", note: "P3c at 75 min Mon–Fri", engine: "team", tune: (p) => p3c(p, W75) },
  { name: "C·90min", note: "P3c at 90 min Mon–Fri, 60 Sat", engine: "team", tune: (p) => p3c(p, W90) },
  { name: "C·75·K2", note: "P3c at 75 min Mon–Fri, Kern 2 (no adaptive cap)", engine: "team", tune: (p) => { p3c(p, W75); kernFixed(p, 2); } },
  // the Kern cap that follows the minutes (kern.adaptive, orchestrator decision H), each at a fixed cap
  { name: "C·75·K3", note: "P3c at 75 min Mon–Fri, Kern 3", engine: "team", tune: (p) => { p3c(p, W75); kernFixed(p, 3); } },
  { name: "C·90·K3", note: "P3c at 90 min Mon–Fri, 60 Sat, Kern 3", engine: "team", tune: (p) => { p3c(p, W90); kernFixed(p, 3); } },
  { name: "C·90·K4", note: "P3c at 90 min Mon–Fri, 60 Sat, Kern 4", engine: "team", tune: (p) => { p3c(p, W90); kernFixed(p, 4); } },
  { name: "C·weekendsOff", note: "Saturdays off (Sunday stays 60)", engine: "team", weekendsOff: true },
  { name: "C·sick", note: "sick 11.–17.01.", engine: "team", sickJanuary: true },
  // P3d at the owner's budget: what minutes buy, what each P3d lever buys (C without it), the alternative (a fourth Kern instead of depth 4)
  { name: "C·w90", note: "Mon–Sat 90 all term (Sunday 60, exam time 240)", engine: "team", tune: (p) => week(p, 90) },
  { name: "C·w75", note: "Mon–Sat 75 all term (Sunday 60, exam time 240)", engine: "team", tune: (p) => week(p, 75) },
  { name: "C·w180", note: "Mon–Sat 180 all term (Sunday 60, Christmas 120, exam time 240)", engine: "team", tune: (p) => week(p, 180) },
  { name: "C·low90", note: "one low-energy week at 90 (11.–17.01.)", engine: "team", lowWeek: 90 },
  { name: "C·P3dOff", note: "the owner's budget with the P3c levers (Kern 3 from 75, T1 4–14, intake 30, T2 sweeps, no depth 4, lanes 45/35/20, no integration items)", engine: "team", tune: p3cLevers },
  { name: "C·T1r14", note: "non-core T1 cap 4–14 (P3c, the even split it capped)", engine: "team", tune: (p) => { p.facts.t1CapRange = [4, 14]; p.facts.t1PageShare = false; } },
  { name: "C·intake30", note: "intake cap 30 (P3c)", engine: "team", tune: (p) => { p.planner.intakeCap = 30; } },
  { name: "C·t2sweeps", note: "T2 recognition sweeps only (P3c)", engine: "team", tune: (p) => { p.facts.t2Role = "recognition"; } },
  { name: "C·depth4off", note: "no depth 4 (P3c)", engine: "team", tune: (p) => { p.depth.fullAdaptive = false; } },
  { name: "C·depth4noLate", note: "depth 4 also for uploads ≤ 49 days before the exam", engine: "team", tune: (p) => { p.depth.fullLateDays = 0; } },
  { name: "C·lanesP3c", note: "lanes 45/35/20, depth floor 0.2 (P3c)", engine: "team", tune: (p) => { p.planner.laneShares = { breadth: 0.45, depth: 0.35, format: 0.2 }; p.planner.depthFloor = 0.2; } },
  { name: "C·integ0", note: "no weekly integration items", engine: "team", tune: (p) => { p.weekly.modulesPerWeek = 0; } },
  { name: "C·integLast", note: "integration items last in the format lane (no Saturday reservation)", engine: "team", tune: (p) => { p.planner.integrationFirst = false; } },
  { name: "C·integ15", note: "integration items ≤ 15 Saturday minutes, last in the format lane (P3c)", engine: "team", tune: (p) => { p.planner.integrationSatMinutes = 15; p.planner.integrationFirst = false; } },
  { name: "C·integ3", note: "integration items for 3 modules a week (≤ 48 Saturday minutes)", engine: "team", tune: (p) => { p.weekly.modulesPerWeek = 3; p.planner.integrationSatMinutes = 48; } },
  { name: "C·K3at75·w75", note: "Kern 3 from 75-minute weekdays (P3c's step), Mon–Sat 75 all term", engine: "team", tune: (p) => { k3at75(p); week(p, 75); } },
  { name: "C·w60", note: "Mon–Sat 60 all term (Sunday 60, exam time 240)", engine: "team", tune: (p) => week(p, 60) },
  { name: "C·w150", note: "Mon–Sat 150 all term (Sunday 60, exam time 240)", engine: "team", tune: (p) => week(p, 150) },
  { name: "C·K4at120", note: "Kern 4 from 120-minute weekdays on top of depth 4", engine: "team", tune: k4at120 },
  { name: "C·K4at150·w150", note: "Kern 4 from 150-minute weekdays, Mon–Sat 150 all term", engine: "team", tune: (p) => { k4at(p, 150); week(p, 150); } },
  { name: "C·K4at180·w180", note: "Kern 4 from 180-minute weekdays, Mon–Sat 180 all term", engine: "team", tune: (p) => { k4at(p, 180); week(p, 180); } },
  { name: "C·Kern4", note: "Kern 4 from 120-minute weekdays instead of depth 4 (round 1's R1K4)", engine: "team", tune: kern4 },
  { name: "C·Kern4·w90", note: "C·Kern4 at Mon–Sat 90 all term", engine: "team", tune: (p) => { kern4(p); week(p, 90); } },
  // P9b: T1 by content pages (decision a) against today's even split, under bursts, and the ceiling grid
  { name: "C·evenT1", note: "the even T1 and T2 split (P3d: every upload of a week the same non-core T1 and T2 caps)", engine: "team", tune: evenT1 },
  { name: "C·capsOnly", note: "the load before the P9b review: one core fact per core facet, no sets", engine: "team", capsOnly: true },
  // P9c (FID-5): a named list is ONE set row inside its tier's cap at facts.setRowSlots, one miss allowed from
  // memory.setMissAllowedFrom unordered members; the P9b load, strict grading, the price, the density and set minutes by size
  { name: "C·P9b", note: "the P9b load: every set member its own fact row, every measured core fact on top of the caps", engine: "team", membersLoad: true },
  { name: "C·P9b·stress", note: "C·P9b under C·stress", engine: "team", membersLoad: true, stress: true },
  { name: "C·strict", note: "every member of every set required (no allowed miss)", engine: "team", tune: (p) => { p.memory.setMissAllowedFrom = 99; } },
  { name: "C·w1.5", note: "a set row at 1.5 slots", engine: "team", tune: (p) => { p.facts.setRowSlots = 1.5; } },
  { name: "C·w2.5", note: "a set row at 2.5 slots", engine: "team", tune: (p) => { p.facts.setRowSlots = 2.5; } },
  { name: "C·sets2x", note: "twice the set rows a deck brings", engine: "team", setDensity: 2 },
  { name: "C·sets2x·stress", note: "C·sets2x under C·stress", engine: "team", setDensity: 2, stress: true },
  { name: "C·setsAll", note: "every live set of the P9b replay a set row (4 T1 + 2 T2 per 66 pages)", engine: "team", allSets: true },
  { name: "C·setsAll·stress", note: "C·setsAll under C·stress", engine: "team", allSets: true, stress: true },
  { name: "C·setsAll·high", note: "C·setsAll, 9 uploads a week", engine: "team", allSets: true, high: true },
  { name: "C·sizeMin", note: "set minutes by size (set 0.25 + 0.15 n, intake 0.5 + 0.3 n)", engine: "team", sizeMinutes: true },
  { name: "C·sizeMin·stress", note: "C·sizeMin under C·stress", engine: "team", sizeMinutes: true, stress: true },
  { name: "C·w3·sizeMin·stress", note: "a set row at 3 slots, set minutes by size, under C·stress", engine: "team", sizeMinutes: true, stress: true, tune: (p) => { p.facts.setRowSlots = 3; } },
  { name: "C·evenT2", note: "T2 per upload flat (t2PerLecture), T1 by content pages", engine: "team", tune: (p) => { p.facts.t2PageShare = false; } },
  { name: "C·stress", note: "two 65–70-page decks in every third lecture week and one week of 9 uploads", engine: "team", stress: true },
  { name: "C·evenT1·stress", note: "C·stress with the even T1 split", engine: "team", stress: true, tune: evenT1 },
  ...CEILINGS.filter((c) => c !== CONCEPT_POLICY.facts.t1UploadCeiling).flatMap((c): Variant[] => [
    { name: `C·ceil${c}`, note: `T1 ceiling ${c} an upload`, engine: "team", tune: (p) => { p.facts.t1UploadCeiling = c; } },
    { name: `C·stress·ceil${c}`, note: `C·stress, T1 ceiling ${c} an upload`, engine: "team", stress: true, tune: (p) => { p.facts.t1UploadCeiling = c; } },
  ]),
  // HIGH load: 9 uploads a week
  { name: "A·high", note: "the ladder, 9 uploads a week", engine: "ladder", high: true },
  { name: "O20·high", note: "decision 20's dials, 9 uploads a week", engine: "team", high: true, tune: o20 },
  { name: "C·high", note: "defaults, 9 uploads a week", engine: "team", high: true },
  { name: "C·evenT1·high", note: "the even T1 split, 9 uploads a week", engine: "team", high: true, tune: evenT1 },
  { name: "C·K3·high", note: "Kern 3, 9 uploads a week", engine: "team", high: true, tune: (p) => kernFixed(p, 3) },
  { name: "C·T1x12·high", note: "T1 at 4.75 min a fact, 9 uploads a week", engine: "team", high: true, tune: (p) => { p.facts.t1BudgetMinutesPerFact = 4.75; } },
  { name: "C·P3c·high", note: "the P3c defaults, 9 uploads a week", engine: "team", high: true, tune: p3c },
  { name: "C·75·high", note: "P3c at 75 min Mon–Fri, 9 uploads a week", engine: "team", high: true, tune: (p) => p3c(p, W75) },
  { name: "C·75·K3·high", note: "P3c at 75 min Mon–Fri, Kern 3, 9 uploads a week", engine: "team", high: true, tune: (p) => { p3c(p, W75); kernFixed(p, 3); } },
  { name: "C·P3dOff·high", note: "the owner's budget with the P3c levers, 9 uploads a week", engine: "team", high: true, tune: p3cLevers },
  { name: "C·Kern4·high", note: "C·Kern4, 9 uploads a week", engine: "team", high: true, tune: kern4 },
  { name: "C·w90·high", note: "Mon–Sat 90 all term, 9 uploads a week", engine: "team", high: true, tune: (p) => week(p, 90) },
  { name: "C·w75·high", note: "Mon–Sat 75 all term, 9 uploads a week", engine: "team", high: true, tune: (p) => week(p, 75) },
  { name: "C·K3at75·w75·high", note: "Kern 3 from 75-minute weekdays (P3c's step), Mon–Sat 75 all term, 9 uploads a week", engine: "team", high: true, tune: (p) => { k3at75(p); week(p, 75); } },
];
/** Mon–Sat at `m` minutes, Sunday 60 (Christmas stays ≤ 120, exam time 240). */
function week(p: Mut<ConceptPolicy>, m: number) { p.calendar.weekdayMinutes = [m, m, m, m, m, m, 60]; }
/** The default Kern-3 step plus Kern 4 from `m`-minute weekdays. */
function k4at(p: Mut<ConceptPolicy>, m: number) { p.kern.adaptiveSteps = [...p.kern.adaptiveSteps.filter((x) => x.cap < 4), { weekdayMinutes: m, cap: 4 }]; }
function k4at120(p: Mut<ConceptPolicy>) { k4at(p, 120); }
/** P3c's Kern-3 step at 75-minute weekdays. */
function k3at75(p: Mut<ConceptPolicy>) { p.kern.adaptiveSteps = [{ weekdayMinutes: 75, cap: 3 }]; }
/** The alternative to depth 4: a fourth Kern from 120-minute weekdays, every Kern at target 3. */
function kern4(p: Mut<ConceptPolicy>) { k4at120(p); p.depth.fullAdaptive = false; p.depth.fullLateDays = 0; }
const W75 = [75, 75, 75, 75, 75, 45, 0], W90 = [90, 90, 90, 90, 90, 60, 0];
/** The P3c value of every scheduler lever P3d moved (Kern-3 step, T1 range, intake cap, T2 role,
 *  depth-4 slots, lanes, integration minutes), the calendar left as it is; and no integration
 *  items, which the sim modelled only from P3d on. */
function p3cLevers(p: Mut<ConceptPolicy>) {
  k3at75(p); evenT1(p); p.facts.t1CapRange = [4, 14]; p.facts.t2Role = "recognition"; p.depth.fullAdaptive = false; p.depth.fullLateDays = 0;
  p.planner.intakeCap = 30; p.planner.laneShares = { breadth: 0.45, depth: 0.35, format: 0.2 }; p.planner.depthFloor = 0.2;
  p.planner.integrationSatMinutes = 15; p.planner.integrationFirst = false; p.weekly.modulesPerWeek = 0;
}
/** The P3c defaults (the calendar: 60×5/45/0, Christmas 45, exam time at the base week, as the
 *  unaccepted proposals left it), optionally with another base week. */
function p3c(p: Mut<ConceptPolicy>, week: readonly number[] = [60, 60, 60, 60, 60, 45, 0]) {
  p3cLevers(p);
  p.calendar = { ...p.calendar, weekdayMinutes: [...week], xmasMinutes: 45, examMinutes: 0 };
}
/** [P9b] The even T1 split of P3d and before: every upload of a week the same non-core T1 cap. */
function evenT1(p: Mut<ConceptPolicy>) { p.facts.t1PageShare = false; p.facts.t2PageShare = false; }
/** A fixed Kern cap whatever the minutes (the adaptive rule off). */
function kernFixed(p: Mut<ConceptPolicy>, cap: number) { p.kern.capDefault = cap; p.kern.adaptive = false; }
/** The P3b T1 budget, set before the core facts sat on top of the cap. */
function t1P3b(p: Mut<ConceptPolicy>) { p.facts.t1BudgetMinutesPerFact = 5.75; p.facts.t1LateShare = 0.4; p.facts.t1LateMin = 3; }
/** Decision 20's value of every lever the P3b tuning moved (depth half, breadth half). */
function o20Depth(p: Mut<ConceptPolicy>) {
  kernFixed(p, 4); p.depth.fullPerLecture = 2; p.depth.fullAdaptive = false; p.depth.fullLateDays = 0; p.depth.laneOrder = "slack"; p.depth.creditDepthOneByCore = false; p.depth.creditAtIntake = false; p.planner.kernIntakeFirst = false;
  p.memory.intakeCriterionCore = 1;
  p.depth.methodsLensCounts = false; p.depth.stepdownOnWorkedFail = true; p.planner.examNearMaintenance = true; p.depth.lateClimbToThree = false;
}
function o20Breadth(p: Mut<ConceptPolicy>) {
  p.facts.t1PerLecture = 20; p.facts.t2PerLecture = 25; p.facts.t1Adaptive = false; p.facts.t1LateDays = 0; p.facts.t2Role = "spaced"; p.facts.t3Role = "sweep";
  p.memory.termTarget.high = 0.9; p.memory.examTarget.high = 0.95; p.memory.examSnapDays = 0; p.memory.projectNewAsZero = false; p.planner.t1IntakeDebtStudyDays = 0;
}
/** Decision 20 at the owner's budget: the levers P3d moved at their P3c value, then both halves. */
function o20(p: Mut<ConceptPolicy>) { p3cLevers(p); o20Depth(p); o20Breadth(p); }

/** A fresh, independent policy copy for one variant (the shared object is never touched). */
export function policyFor(v: Variant): ConceptPolicy {
  const p = structuredClone(CONCEPT_POLICY) as unknown as Mut<ConceptPolicy>;
  if (v.weekendsOff) p.calendar.weekdayMinutes[5] = 0;
  v.tune?.(p);
  return p as ConceptPolicy;
}
