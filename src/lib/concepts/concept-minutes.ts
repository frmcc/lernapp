/**
 * The minute planner of the Konzept-Lernen team engine (docs/concepts-schedule.md): which due
 * work fits today's minutes — mandatory items first, per-module floors near exams, then three
 * lanes (breadth, depth, format) — and what is left out, and why.
 *
 * Deferral is view-only: nothing here writes a date, so a dropped item stays due and comes back
 * tomorrow. Conservation holds: every candidate is either planned or dropped, exactly once.
 * Chronic T2 debt (`chronicDebt`) is the one way a unit leaves spaced recall, run by the night.
 *
 * Pure: integer study-day numbers, no Date object, no I/O. Every number comes from the policy
 * slice passed in (`CONCEPT_POLICY.planner`, `.minutesPrior`), so the semester simulation runs
 * this exact code under varied policies. The caller (`concept-plan-queries.ts`, P8) builds the
 * candidates: dueness, minutes (`estimateMinutes` × `expectedMinutes`), recall and slack.
 */
// SECTIONS (grep "^// §"):
//   §1 Minutes per item · §2 Priority and lane order · §3 The planner · §4 Chronic debt
import { weekdayOf } from "@/lib/concepts/concept-calendar";
import type { Tier } from "@/lib/concepts/concept-facts";
import type { DepthForm } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { tierClassOf, type ItemForm } from "@/lib/concepts/concept-memory";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { DroppedWhat, Lane } from "@/lib/concepts/study-views";

export type PlanItemKind = "intake" | "review" | "relearn" | "window" | "sweep" | "core_recall" | "deep" | "route" | "maintenance" | "procedure" | "integration" | "long_answer" | "mock";

/**
 * One candidate of the day. Field notes the planner relies on:
 * - `minutes` is the expected cost (`expectedMinutes`); `dueDay` the day it became due.
 * - `kind "relearn"` also carries an intake criterion still open from an earlier Runde.
 * - `depth` is the deep item's depth, null for every quick, set, procedure or mock item.
 * - `intakeDay` is set on intake items and on a Kern's FIRST deep item (depth 1, never
 *   answered: the Kern's intake), null elsewhere.
 * - `slack` = `concept-depth.ts › depthOrderKey` for Kern deep items (by `depth.laneOrder`; "slack":
 *   study days to freezeDay ?? lectureEnd + 21 − minGap × remaining passes), null elsewhere; `overdueStudyDays` = study days since `dueDay`.
 * - `hasItem` = a live item exists for the slot now (false: it still has to be written).
 * - `focus` = a spaced fact or set row his attached Kontrollfragen or seminar put in front (`concept-memory-events.ts ›
 *   isForegroundRow`; a spaced T3 row too): Kern's band, the high breadth slots. Set only when true, so without a focus
 *   every key and plan is today's.
 */
export interface PlanItem {
  key: string; kind: PlanItemKind; lane: Lane; unitKind: MemoryUnitKind | null; unitId: string | null; conceptId: string | null; lectureId: string;
  semester: number; subjectMain: string; moduleCode: string; lectureOrder: number; tier: Tier; kern: boolean; pairKey: string | null; minutes: number; dueDay: number;
  predictedRecall: number; target: number; examInDays: number | null; dormant: boolean; leech: boolean; highConfidenceError: boolean; mandatory: boolean;
  form: ItemForm | DepthForm; depth: number | null; nonPromoting: boolean; examFormat: boolean; slack: number | null; intakeDay: number | null; overdueStudyDays: number; hasItem: boolean;
  focus?: boolean;
  /** A fact or set of a Kern concept — read by a sprint's plan only (`concept-sprint.ts › planSprint`), set only there. */
  ofKern?: true;
}
/** A candidate left out today; `what` is the day view's wording key (study-views DroppedWhat). */
export interface DroppedEntry {
  key: string; moduleCode: string; subjectMain: string; semester: number; kind: PlanItemKind; lane: Lane; minutes: number;
  reason: "budget" | "lane" | "intake_cap" | "eve" | "no_item" | "deep_start"; what: DroppedWhat;
}
export interface PlanInput {
  today: number; budget: number; minutesDone: number; firstRunde: boolean; candidates: readonly PlanItem[];
  examDayByModule: ReadonlyMap<string, number>; eveModules: ReadonlySet<string>; policy: ConceptPolicy["planner"];
  /** Intake weight already introduced today (a set or a procedure counts 2); default 0. */
  introducedToday?: number;
  /** The next exam's module is capped in its last `freezeDays` days; default `CONCEPT_POLICY.depth.freezeDays`. */
  freezeDays?: number;
}
export interface MinutePlan {
  day: number; budget: number; minutesDone: number; overBudget: number; planned: PlanItem[]; dropped: DroppedEntry[]; lanes: Record<Lane, { budget: number; used: number }>;
  floors: { moduleCode: string; floor: number; cap: number | null; used: number }[]; intake: { introduced: number; cap: number; debtByModule: Map<string, number> };
}
export type MeasuredMinutes = Partial<Record<string, { median: number; n: number }>>;

export const LANES: readonly Lane[] = ["breadth", "depth", "format"];
/** A measured median replaces its prior only within [0.5 ×, 3 ×] of it. */
export const MEASURED_CLAMP = { min: 0.5, max: 3 } as const;
/** Expected minutes of the RETRY item a failed deep item brings along. */
export const RETRY_MINUTES = 0.75;
/** A Kern's first deep item counts as a fresh start while the Kern was committed at most this
 *  many study days ago (commit day + 1 study day = due day, so overdueStudyDays ≤ 1). */
export const FIRST_DEEP_FRESH_STUDY_DAYS = 2;

// §1 Minutes per item

/**
 * The `minutesPrior` key of an item: intake by tier (a set or procedure its own), quick forms by
 * form, deep items by depth (chain and the remedial routes their own), procedures by stage.
 * null for a mock (its minutes are its `durationMin`).
 */
export function minutesKeyOf(i: { kind: PlanItemKind; form: ItemForm | DepthForm | null; tier: Tier; unitKind: MemoryUnitKind | null; depth: number | null; stage?: number | null }): string | null {
  if (i.kind === "mock") return null;
  if (i.kind === "integration") return "integration";
  if (i.kind === "long_answer") return "long_answer";
  if (i.kind === "procedure" || i.unitKind === "procedure" || i.form === "stage_item") return `stage_${Math.min(3, Math.max(1, Math.round(i.stage ?? 1)))}`;
  if (i.depth !== null && i.depth >= 1) {
    if (i.form === "chain") return "chain";
    if (i.kind === "route" || i.form === "worked_contrast" || i.form === "methods_lens") return "route";
    return `deep_${Math.min(4, Math.round(i.depth))}`;
  }
  if (i.kind === "intake") return i.unitKind === "set" ? "intake_set" : i.tier === "T1" ? "intake_T1" : "intake_T2";
  switch (i.form) {
    case "reverse": case "forward": case "set": case "closed": case "statement": case "core": case "cold": return i.form;
    case "discrimination": return "closed";   // a reverse-cue pair or a single choice against the partner
    default: return "forward";
  }
}

/**
 * Minutes of one form: the prior, or the median of the last `measuredWindow` attempts once at
 * least `measuredMinSamples` exist, clamped to [0.5 ×, 3 ×] the prior. Throws on a key that has
 * no prior (callers pass `minutesKeyOf`), so a typo is loud instead of a silent default.
 */
export function estimateMinutes(formKey: string, measured: MeasuredMinutes, prior: ConceptPolicy["minutesPrior"],
  p: Pick<ConceptPolicy["planner"], "measuredMinSamples"> = CONCEPT_POLICY.planner): number {
  const base = (prior as Readonly<Record<string, number>>)[formKey];
  if (typeof base !== "number") throw new RangeError(`concept minutes: no prior for ${JSON.stringify(formKey)}`);
  const m = measured[formKey];
  if (!m || m.n < p.measuredMinSamples || !Number.isFinite(m.median) || m.median <= 0) return base;
  return Math.min(base * MEASURED_CLAMP.max, Math.max(base * MEASURED_CLAMP.min, m.median));
}

/** Expected cost of an item: a review costs its estimate × (1 + (1 − recall)) (a miss comes
 *  back in the Runde); a deep item its estimate + (1 − pPass) × RETRY_MINUTES; the rest as is. */
export function expectedMinutes(estimate: number, kind: PlanItemKind, predictedRecall: number, pPass = 1): number {
  const r = Math.min(1, Math.max(0, predictedRecall));
  if (kind === "review" || kind === "relearn" || kind === "window" || kind === "sweep" || kind === "core_recall") return estimate * (2 - r);
  if (kind === "deep" || kind === "route" || kind === "maintenance") return estimate + (1 - Math.min(1, Math.max(0, pPass))) * RETRY_MINUTES;
  return estimate;
}

// §2 Priority and lane order

const high = (i: PlanItem): boolean => (i.unitKind ? tierClassOf(i.unitKind, i.tier) === "high" : i.tier === "T1");
const isFirstDeep = (i: PlanItem): boolean => i.kind === "deep" && i.depth === 1 && i.intakeDay !== null;
const intakeWeight = (i: PlanItem): number => (i.unitKind === "set" || i.unitKind === "procedure" ? 2 : 1);
const examNear = (i: PlanItem, p: ConceptPolicy["planner"]): boolean => i.kind === "window" ||
  ((i.kind !== "maintenance" || p.examNearMaintenance) && i.examInDays !== null && i.examInDays >= 0 && i.examInDays <= p.examNearDays);

/**
 * The day's priority (smaller first): 0 relearn (phase relearn, route items, confirmed confident
 * errors, an open criterion) · 1 exam-near (a window item, or the module's exam ≤ examNearDays
 * away; fewer days first) · 2 weak (recall below target − weakMargin, or a leech) · 3 Kern or
 * `focus` · 4 other · 6 demoted (a dormant module while another module's exam is near). Ties: recall −
 * target lower first, more study days overdue, older lecture; the key breaks the rest.
 */
export function planPriority(item: PlanItem, demoted: boolean, p: ConceptPolicy["planner"] = CONCEPT_POLICY.planner): number[] {
  const band = item.kind === "relearn" || item.kind === "route" || item.highConfidenceError ? 0
    : demoted ? 6
    : examNear(item, p) ? 1
    : item.predictedRecall < item.target - p.weakMargin || item.leech ? 2
    : item.kern || item.focus ? 3 : 4;
  const days = band === 1 ? Math.max(0, item.examInDays ?? 0) : 0;
  return [band, days, Math.round((item.predictedRecall - item.target) * 1e6) / 1e6, -item.overdueStudyDays, item.lectureOrder];
}

function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let j = 0; j < Math.max(a.length, b.length); j++) {
    const d = (a[j] ?? 0) - (b[j] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

interface Entry { item: PlanItem; idx: number; minutes: number; prio: number[]; order: number[]; mandatory: boolean; capBlocked: boolean; laneBlocked: boolean }
const byOrder = (a: Entry, b: Entry): number => compareKeys(a.order, b.order) || compareKeys(a.prio, b.prio) || (a.item.key < b.item.key ? -1 : a.item.key > b.item.key ? 1 : a.idx - b.idx);
const byPrio = (a: Entry, b: Entry): number => compareKeys(a.prio, b.prio) || (a.item.key < b.item.key ? -1 : a.item.key > b.item.key ? 1 : a.idx - b.idx);

/**
 * The lane-internal order key. Breadth (K-L2): relearn and confident errors → high and `focus`
 * reviews → high and `focus` intake (older intake day first, modules round-robin) → T2 reviews → T2
 * intake → T3 sweeps. Depth (K-L5): route items → exam-near modules → Kern climbs by `slack` (depthOrderKey; ties
 * deeper progress) → first deep items of Kern committed ≤ 2 study days ago → maintenance.
 * Format: the mock → closed and statement items → procedure stages → the long answer →
 * integration. The planner fills in this order and therefore drops from the other end.
 */
function laneOrder(e: Entry, rr: ReadonlyMap<number, number>, p: ConceptPolicy["planner"]): number[] {
  const i = e.item;
  if (i.lane === "breadth") {
    if (i.kind === "relearn" || i.highConfidenceError) return [0];
    if (i.kind === "sweep") return [5];
    if (i.kind === "intake") return [high(i) || i.focus ? 2 : 4, i.intakeDay ?? i.dueDay, rr.get(e.idx) ?? 0];
    return [high(i) || i.focus ? 1 : 3];
  }
  if (i.lane === "depth") {
    if (i.kind === "route") return [0];
    if (examNear(i, p)) return [1, Math.max(0, i.examInDays ?? 0)];
    if (i.kind === "maintenance") return [4];
    const slack = i.slack ?? Number.MAX_SAFE_INTEGER;
    if (isFirstDeep(i) && 1 + i.overdueStudyDays <= FIRST_DEEP_FRESH_STUDY_DAYS) return [3, slack, i.intakeDay ?? i.dueDay];
    return [2, slack, -(i.depth ?? 0)];
  }
  if (i.kind === "mock") return [0];
  if (i.kind === "procedure") return [2];
  if (i.kind === "long_answer") return [3];
  if (i.kind === "integration") return [4];
  return [1];
}

/** Round-robin rank of intake items: per (intake day), the n-th item of each module gets n, so
 *  modules alternate within a day (ordered by the day's priority inside each module). */
function intakeRoundRobin(entries: readonly Entry[]): Map<number, number> {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.item.kind !== "intake") continue;
    const k = `${e.item.intakeDay ?? e.item.dueDay}|${e.item.moduleCode}`;
    const list = groups.get(k) ?? [];
    list.push(e);
    groups.set(k, list);
  }
  const rr = new Map<number, number>();
  for (const list of groups.values()) list.sort(byPrio).forEach((e, n) => rr.set(e.idx, n));
  return rr;
}

/** Proportional water-filling: `total` split by `shares` among lanes with demand; a lane never
 *  gets more than its demand, and what it cannot use flows to the others by their shares. */
function waterfill(total: number, shares: Readonly<Record<Lane, number>>, demand: Readonly<Record<Lane, number>>): Record<Lane, number> {
  const alloc: Record<Lane, number> = { breadth: 0, depth: 0, format: 0 };
  let left = Math.max(0, total);
  let active = LANES.filter((l) => demand[l] > 0 && shares[l] > 0);
  while (left > 1e-9 && active.length) {
    const sum = active.reduce((s, l) => s + shares[l], 0);
    let spent = 0;
    const next: Lane[] = [];
    for (const l of active) {
      const give = Math.min((left * shares[l]) / sum, demand[l] - alloc[l]);
      alloc[l] += give;
      spent += give;
      if (demand[l] - alloc[l] > 1e-9) next.push(l);
    }
    left -= spent;
    if (next.length === active.length) break; // nobody capped: everything is spent
    active = next;
  }
  return alloc;
}

// §3 The planner

const moduleKeyOf = (i: { semester: number; subjectMain: string }): string => `${i.semester}|${i.subjectMain}`;
const safeMinutes = (m: number): number => (Number.isFinite(m) && m > 0 ? m : 0);

/** The day view's wording key of a left-out item (study-views DroppedWhat; a sweep is never a
 *  T1/T2 review). A mock is never dropped: asking throws. */
export function droppedWhatOf(i: Pick<PlanItem, "kind" | "tier" | "unitKind">, reason: DroppedEntry["reason"]): DroppedWhat {
  if (i.kind === "mock") throw new RangeError("concept minutes: a mock is never dropped");
  if (reason === "no_item") return "no_item";
  if (reason === "deep_start") return "deep_start";
  if (reason === "intake_cap" || i.kind === "intake") return "intake";
  if (i.kind === "sweep") return "sweeps";
  if (i.kind === "window") return "exam_window";
  if (i.kind === "integration" || i.kind === "long_answer") return "integration";
  if (i.kind === "deep" || i.kind === "route" || i.kind === "maintenance") return "deep_repeat";
  const hi = i.unitKind ? tierClassOf(i.unitKind, i.tier) === "high" : i.tier === "T1";
  return hi ? "reviews_t1" : "reviews_t2";
}

/**
 * Plans one study day (O20, K-L2…L5, K-U3):
 * 1. B = max(0, budget − minutesDone). A day with budget 0 plans only today's mock (an accepted
 *    weekend proposal), its minutes over budget.
 * 2. On a module's eve (E−1) it contributes only relearn items, ≤ eveModuleMinutes; the rest
 *    drops as `eve` (a mock moved there stays). Mandatory regardless of B: today's mock,
 *    window items of a module whose exam is ≤ examMandatoryDays away, relearn items (and items
 *    the caller marks mandatory); `overBudget` = mandatory − B.
 * 3. R = max(0, B − mandatory). Every module with an exam within examNearDays gets a floor of
 *    moduleFloorShare × R filled first with its own candidates in priority order (floors
 *    together ≤ floorsTotalMax × R, scaled down); while the soonest exam is ≤ freezeDays away,
 *    its module takes ≤ nextExamCapShare × R (K-L4; released only when nothing else is left).
 * 4. The rest splits by laneShares with water-filling; depth keeps ≥ min(depth demand,
 *    depthFloor × R). Each lane fills in its own order (`laneOrder`); an item is planned when it
 *    fits, else a later, smaller one may still take the minutes. Intake stops at intakeCap
 *    (a set or procedure counts 2); integration items only on Saturdays, ≤ integrationSatMinutes
 *    (integrationFirst [P3d]: right after the floors).
 * 5. Minutes a lane leaves over go to the other lanes' remaining items in lane order.
 * 6. First Runde (K-U3): with `firstRunde`, an item still being written stays planned only when
 *    its module has ≥ 2 Runden and a live item (groupIntoRounds keeps it out of round 1); else
 *    it drops as `no_item`. The freed minutes are offered to live items.
 * 7. Everything else is dropped (view-only): a Kern's first deep item as `deep_start`, intake
 *    over the cap as `intake_cap`, integration past its Saturday minutes as `lane`, the rest as
 *    `budget`.
 * `planned` comes back in priority order (the order groupIntoRounds ranks rounds by).
 */
export function planStudyDay(input: PlanInput): MinutePlan {
  const p = input.policy;
  const today = input.today;
  const freezeDays = input.freezeDays ?? CONCEPT_POLICY.depth.freezeDays;
  const B = Math.max(0, input.budget - input.minutesDone);

  const nearExam = new Map<string, number>();
  for (const [m, day] of input.examDayByModule) {
    const k = day - today;
    if (k >= 0 && k <= p.examNearDays) nearExam.set(m, k);
  }
  const eve = new Set(input.eveModules);
  for (const [m, k] of nearExam) if (k === 1) eve.add(m);
  const otherNear = (m: string): boolean => [...nearExam.keys()].some((o) => o !== m);

  const entries: Entry[] = input.candidates.map((item, idx) => ({
    item, idx, minutes: safeMinutes(item.minutes), prio: planPriority(item, item.dormant && otherNear(item.moduleCode), p), order: [], mandatory: false, capBlocked: false, laneBlocked: false,
  }));
  const rr = intakeRoundRobin(entries);
  for (const e of entries) e.order = laneOrder(e, rr, p);

  const planned = new Set<Entry>();
  const dropped = new Map<Entry, DroppedEntry["reason"]>();
  const phaseOf = new Map<Entry, "mandatory" | "floor" | "lane" | "spill">();
  const moduleUsed = new Map<string, number>();
  let introduced = Math.max(0, input.introducedToday ?? 0);
  let used = 0;

  const drop = (e: Entry, reason: DroppedEntry["reason"]) => { dropped.set(e, reason); };
  const open = (): Entry[] => entries.filter((e) => !planned.has(e) && !dropped.has(e));
  const place = (e: Entry, phase: "mandatory" | "floor" | "lane" | "spill") => {
    planned.add(e);
    phaseOf.set(e, phase);
    if (e.item.kind === "intake") introduced += intakeWeight(e.item);
    if (phase !== "mandatory") {
      used += e.minutes;
      moduleUsed.set(e.item.moduleCode, (moduleUsed.get(e.item.moduleCode) ?? 0) + e.minutes);
    }
  };

  // 1. a day off plans nothing but today's mock
  if (input.budget <= 0) for (const e of entries) if (e.item.kind !== "mock") drop(e, "budget");

  // 2. eve and the mandatory set
  for (const m of eve) {
    let eveUsed = 0;
    for (const e of open().filter((x) => x.item.moduleCode === m && x.item.kind !== "mock").sort(byPrio)) {
      if (e.item.kind === "relearn" && eveUsed + e.minutes <= p.eveModuleMinutes) { eveUsed += e.minutes; e.mandatory = true; }
      else drop(e, "eve");
    }
  }
  let mandatoryMinutes = 0;
  for (const e of open()) {
    const i = e.item;
    const forced = e.mandatory || i.mandatory || i.kind === "mock" || i.kind === "relearn" || (p.kernIntakeFirst && i.kind === "intake" && i.unitKind === "core") ||
      (i.kind === "window" && i.examInDays !== null && i.examInDays <= p.examMandatoryDays);
    if (!forced) continue;
    e.mandatory = true;
    mandatoryMinutes += e.minutes;
    place(e, "mandatory");
  }
  const saturday = weekdayOf(today) === 5;
  for (const e of open()) if (e.item.kind === "integration" && !saturday) drop(e, "lane");

  let R = Math.max(0, B - mandatoryMinutes);
  let integrationUsed = 0;

  // floors and the next exam's cap (K-L4)
  const floorMods = [...nearExam].filter(([m, k]) => k >= 1 && !eve.has(m)).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const rawFloor = p.moduleFloorShare * R;
  const floorScale = floorMods.length * rawFloor > p.floorsTotalMax * R && floorMods.length ? (p.floorsTotalMax * R) / (floorMods.length * rawFloor) : 1;
  const soonest = floorMods.length ? Math.min(...floorMods.map(([, k]) => k)) : null;
  const capOf = new Map<string, number>();
  for (const [m, k] of nearExam) {
    if (k >= 1 && soonest !== null && k === soonest && k <= freezeDays) capOf.set(m, p.nextExamCapShare * R);
  }
  let capReleased = false;

  /** Rules every non-mandatory placement obeys; `room` = the minutes the phase still has. */
  const fits = (e: Entry, room: number): boolean => {
    const i = e.item;
    if (e.minutes > room + 1e-9) return false;
    const cap = capOf.get(i.moduleCode);
    if (!capReleased && cap !== undefined && (moduleUsed.get(i.moduleCode) ?? 0) + e.minutes > cap + 1e-9) return false;
    if (i.kind === "integration" && integrationUsed + e.minutes > p.integrationSatMinutes + 1e-9) { e.laneBlocked = true; return false; }
    if (i.kind === "intake" && introduced + intakeWeight(i) > p.intakeCap) { e.capBlocked = true; return false; }
    return true;
  };
  const take = (e: Entry, phase: "floor" | "lane" | "spill") => {
    if (e.item.kind === "integration") integrationUsed += e.minutes;
    place(e, phase);
  };

  const floors: MinutePlan["floors"] = [];
  for (const [m] of floorMods) {
    const floor = rawFloor * floorScale;
    let left = floor;
    for (const e of open().filter((x) => x.item.moduleCode === m).sort(byPrio)) {
      if (fits(e, left)) { take(e, "floor"); left -= e.minutes; }
    }
    floors.push({ moduleCode: m, floor, cap: capOf.get(m) ?? null, used: 0 });
  }
  for (const [m, cap] of capOf) if (!floors.some((f) => f.moduleCode === m)) floors.push({ moduleCode: m, floor: 0, cap, used: 0 });
  if (saturday && p.integrationFirst) for (const e of open().filter((x) => x.item.kind === "integration").sort(byOrder)) if (fits(e, R - used)) take(e, "floor");

  // 4. lanes with water-filling and the depth floor
  const queue = (l: Lane) => open().filter((e) => e.item.lane === l).sort(byOrder);
  const demand: Record<Lane, number> = { breadth: 0, depth: 0, format: 0 };
  let intakeRoom = Math.max(0, p.intakeCap - introduced);
  for (const l of LANES) {
    for (const e of queue(l)) {
      if (e.item.kind === "intake") {
        const w = intakeWeight(e.item);
        if (w > intakeRoom) continue;
        intakeRoom -= w;
      }
      demand[l] += e.minutes;
    }
  }
  const rest = Math.max(0, R - used);
  const alloc = waterfill(rest, p.laneShares, demand);
  const depthSoFar = entries.filter((e) => planned.has(e) && phaseOf.get(e) === "floor" && e.item.lane === "depth").reduce((s, e) => s + e.minutes, 0);
  const depthNeed = Math.min(depthSoFar + demand.depth, p.depthFloor * R) - depthSoFar;
  if (depthNeed > alloc.depth) {
    const want = Math.min(depthNeed - alloc.depth, alloc.breadth + alloc.format);
    const from = alloc.breadth + alloc.format;
    if (from > 0) {
      alloc.breadth -= (want * alloc.breadth) / from;
      alloc.format -= (want * alloc.format) / from;
      alloc.depth += want;
    }
  }
  for (const l of LANES) {
    let left = alloc[l];
    for (const e of queue(l)) if (fits(e, left)) { take(e, "lane"); left -= e.minutes; }
  }

  // 5. spill: minutes a lane could not use go to the remaining items, lane by lane
  const spill = (only?: (e: Entry) => boolean) => {
    for (const l of LANES) {
      for (const e of queue(l)) {
        if (only && !only(e)) continue;
        if (fits(e, R - used)) take(e, "spill");
      }
    }
  };
  spill();
  if (capOf.size && R - used > 1e-9) { capReleased = true; spill(); }

  // 6. first Runde: an item still being written needs a later round of its module (K-U3)
  if (input.firstRunde) {
    const mods = new Map<string, { live: number; pending: number }>();
    for (const e of planned) {
      if (e.item.kind === "mock") continue;
      const k = moduleKeyOf(e.item);
      const s = mods.get(k) ?? { live: 0, pending: 0 };
      if (e.item.hasItem) s.live += e.minutes; else s.pending += e.minutes;
      mods.set(k, s);
    }
    let freed = false;
    for (const e of [...planned]) {
      if (e.item.hasItem || e.item.kind === "mock") continue;
      const s = mods.get(moduleKeyOf(e.item));
      const rounds = s ? Math.max(1, Math.round((s.live + s.pending) / Math.max(1, p.roundMinutes))) : 1;
      if (s && s.live > 0 && rounds >= 2) continue;
      planned.delete(e);
      if (phaseOf.get(e) !== "mandatory") {
        used -= e.minutes;
        moduleUsed.set(e.item.moduleCode, (moduleUsed.get(e.item.moduleCode) ?? 0) - e.minutes);
      } else mandatoryMinutes -= e.minutes;
      if (e.item.kind === "intake") introduced -= intakeWeight(e.item);
      drop(e, "no_item");
      freed = true;
    }
    R = Math.max(0, B - mandatoryMinutes);
    if (freed) spill((e) => e.item.hasItem);
  }

  // 7. the rest is dropped, with its reason
  for (const e of open()) {
    drop(e, isFirstDeep(e.item) ? "deep_start" : e.item.kind === "intake" && e.capBlocked ? "intake_cap" : e.laneBlocked ? "lane" : "budget");
  }

  const plannedList = [...planned].sort(byPrio);
  const lanes: MinutePlan["lanes"] = { breadth: { budget: 0, used: 0 }, depth: { budget: 0, used: 0 }, format: { budget: 0, used: 0 } };
  for (const e of plannedList) {
    lanes[e.item.lane].used += e.minutes;
    if (phaseOf.get(e) === "mandatory" || phaseOf.get(e) === "floor") lanes[e.item.lane].budget += e.minutes;
  }
  for (const l of LANES) lanes[l].budget = Math.max(lanes[l].used, lanes[l].budget + alloc[l]);
  for (const f of floors) f.used = moduleUsed.get(f.moduleCode) ?? 0;

  const debtByModule = new Map<string, number>();
  const droppedList: DroppedEntry[] = [];
  for (const e of entries) {
    const reason = dropped.get(e);
    if (reason === undefined) continue;
    const i = e.item;
    if (i.kind === "intake") debtByModule.set(i.moduleCode, (debtByModule.get(i.moduleCode) ?? 0) + intakeWeight(i));
    droppedList.push({
      key: i.key, moduleCode: i.moduleCode, subjectMain: i.subjectMain, semester: i.semester, kind: i.kind, lane: i.lane, minutes: e.minutes,
      reason, what: droppedWhatOf(i, reason),
    });
  }

  return {
    day: today, budget: input.budget, minutesDone: input.minutesDone, overBudget: Math.max(0, mandatoryMinutes - B),
    planned: plannedList.map((e) => (e.mandatory && !e.item.mandatory ? { ...e.item, mandatory: true } : e.item)),
    dropped: droppedList, lanes, floors, intake: { introduced, cap: p.intakeCap, debtByModule },
  };
}

// §4 Chronic debt

/**
 * Chronic T2 debt (K-L3), run by the night's plan_night → `concept-memory-store.ts ›
 * markSweepOnly`: an introduced T2 unit overdue (dropped) on ≥ chronicOverdueStudyDays study
 * days, and a T2 unit still waiting for intake ≥ intakeDebtStudyDays study days after its intake
 * day, become sweep-only (recognition before the exam, no spaced recall). For a unit not yet
 * introduced `overdueStudyDays` counts the study days since its intake day. A T1 unit still
 * waiting for intake ≥ t1IntakeDebtStudyDays (0 = never) too; T3 and cores never. Returns the unit ids, sorted.
 */
export function chronicDebt(units: readonly { unitId: string; tier: Tier; overdueStudyDays: number; intakeDay: number | null; introduced: boolean }[],
  today: number, p: ConceptPolicy["planner"]): string[] {
  const out = new Set<string>();
  for (const u of units) {
    const waited = !u.introduced && u.intakeDay !== null && u.intakeDay <= today;
    if (u.tier === "T1" && p.t1IntakeDebtStudyDays > 0 && waited && u.overdueStudyDays >= p.t1IntakeDebtStudyDays) out.add(u.unitId);
    if (u.tier !== "T2") continue;
    if (u.introduced) { if (u.overdueStudyDays >= p.chronicOverdueStudyDays) out.add(u.unitId); continue; }
    if (u.intakeDay !== null && u.intakeDay <= today && u.overdueStudyDays >= p.intakeDebtStudyDays) out.add(u.unitId);
  }
  return [...out].sort();
}
