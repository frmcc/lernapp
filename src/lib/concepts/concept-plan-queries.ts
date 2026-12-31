/**
 * The minute planner on the database (book §5.4.9, docs/concepts-schedule.md): the day's plan and
 * Runden (`fetchDayPlan`), a Runde's items at its
 * start (`planRoundItems`), the planner's input for any day (`buildPlanInput`: the night plans
 * tomorrow), a forecast of the next days, and the desk's day view
 * (`study-views.ts › ConceptDayView`) with the readiness of the next Klausuren.
 *
 * Reads only: no date, item or Runde is written here (the dials, the item store and the Runde
 * store write). What is due: `concept-plan-load.ts` reads, `concept-plan-candidates.ts` builds the
 * candidates; the plan itself is `concept-minutes.ts › planStudyDay` and
 * `concept-rounds.ts › groupIntoRounds`, so the semester simulation and the app plan alike.
 */
// SECTIONS (grep "^// §"): §1 plan, Runden, forecast · §2 the day view · §3 exam readiness
import { prisma } from "@/lib/db";
import { budgetFor, isoOfDay, weekdayOf } from "@/lib/concepts/concept-calendar";
import { calibrationMini } from "@/lib/concepts/concept-calibration";
import { attemptViews } from "@/lib/concepts/concept-attempts";
import { readDeskSwitches, type DeskSwitches } from "@/lib/concepts/concept-desk-switches";
import { berlinDateOfDay, studyDayNumber } from "@/lib/concepts/concept-days";
import type { ClimbContext } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { studentNotes } from "@/lib/concepts/concept-lead-notes";
import { dayTaps } from "@/lib/concepts/concept-library-taps";
import { predictedRecall, tierClassOf } from "@/lib/concepts/concept-memory";
import { covers, dayOf, isForegroundRow, stateOf, tierOf } from "@/lib/concepts/concept-memory-events";
import { minutesKeyOf, planStudyDay, type MinutePlan, type PlanItem, type PlanItemKind } from "@/lib/concepts/concept-minutes";
import { planInputFor, type PlanBuild, type PlanSim, type PlanSlot } from "@/lib/concepts/concept-plan-candidates";
import { DEEP_FAMILIES, loadPlanData, moduleKeyOf, planJson, type PlanData } from "@/lib/concepts/concept-plan-load";
import { CONCEPT_POLICY, kernCapOf, weekdayBudgetOf } from "@/lib/concepts/concept-policy";
import { budgetProposal, calibrationFactor, groupIntoRounds, projectModuleRecall, type CalibrationReview, type PlanRound } from "@/lib/concepts/concept-rounds";
import { ungradedAnswers } from "@/lib/concepts/concept-runde-queue";
import { planScopeOfRunde, sprintOf } from "@/lib/concepts/concept-project-scope";
import { planSprint, sprintRowsOf } from "@/lib/concepts/concept-sprint";
import { FOCUS_REST_MARKERS, projectOn, restsUnderT1Only, t1OnlyOn, wholeRestOn, withoutResting } from "@/lib/concepts/concept-t1-only";
import { buildingLectureIds } from "@/lib/concepts/concept-team-runs";
import { lectureBuildView } from "@/lib/concepts/concept-team-view";
import { examPhase } from "@/lib/concepts/concept-window";
import { POLL_IDS_MAX, type ConceptDayView, type ExamReadinessRow, type Lane, type MockView, type RundeSummary } from "@/lib/concepts/study-views";

const P = CONCEPT_POLICY;
const FORECAST_MAX_DAYS = 28;
/** The budget proposal reads the 7 days after today (`concept-rounds.ts › LOAD_PROPOSAL.horizon`). */
const PROPOSAL_DAYS = 7;
const r1 = (x: number) => Math.round(x * 10) / 10;

/** A Runde's items at its start (ConceptRunde.items); `pending` = planned slots still being written. */
export interface RoundItems {
  key: string; semester: number; subjectMain: string; moduleCode: string; minutes: number; pending: number;
  /** Per slot also what the Runde freezes beside it: whether a serve can promote, the exam format, the
   *  planner's expected minutes and its `minutesPrior` key. */
  items: { itemId: string; unitKind: MemoryUnitKind | null; unitId: string | null; planKind: PlanItemKind; criterion: number; nonPromoting: boolean; examFormat: boolean; minutes: number; formKey: string }[];
}
export interface DayPlan { day: number; plan: MinutePlan; rounds: PlanRound[]; slots: Map<string, PlanSlot>; view: ConceptDayView | null }
/** Minutes to one decimal: `demand` = every candidate of the day, `planned` what fits, `dropped` the rest. */
export interface ForecastDay { day: number; iso: string; budget: number; demand: number; planned: number; dropped: number }

// §1 plan, Runden, forecast

/** The planner's input for `day` (today by default; the night plans tomorrow): candidates, budget,
 *  minutes done (plus what open Runden still queue), first Runde, today's intake. `project`: as `fetchDayPlan`. */
export async function buildPlanInput(userId: string, now: Date, opts: { day?: number; project?: string | null } = {}): Promise<PlanBuild> {
  const day = opts.day ?? studyDayNumber(now);
  return planInputFor(await loadPlanData(userId, now, day, opts.project ?? null, day), day);
}

export function planOf(D: PlanData, day: number, shortFirst = false) {
  const build = planInputFor(D, day);
  // [owner, 2026-12-29] a running sprint is planned by its own rule: a step at a time, no day's budget
  const plan = sprintOf(D.scope) ? planSprint({ today: day, candidates: build.input.candidates, minutes: build.input.budget, pending: day !== D.today }) : planStudyDay(build.input);
  return { build, plan, rounds: groupIntoRounds(plan.planned, isoOfDay(day), P.planner, build.taken, shortFirst) };
}

/** The day's plan, its Runden (keys of today's started Runden skipped) and, for today unless
 *  `view: false`, the day view. [owner, 2026-11-30] `project` (the module key of one of his projects,
 *  `concept-project-scope.ts`): that project's own day — its rows alone, on its own minutes; without it his normal day,
 *  which holds no project (nor a running sprint, planned alone the same way by its module key; its screen reads
 *  `concept-sprint-day.ts`). A project's day view is read for its Runden, minutes and intake only: the view's account-wide
 *  lines (debt, pending grades, taps, the lectures still building) are his whole account's there too. */
export async function fetchDayPlan(userId: string, now: Date, opts: { day?: number; view?: boolean; project?: string | null } = {}): Promise<DayPlan> {
  const today = studyDayNumber(now), day = opts.day ?? today, withView = opts.view !== false && day === today;
  // [2026-11-29] his desk switches, read once for every reader of this plan (the desk, a Runde's start, the widget, the
  // summary's next Runde): „Kurzstart“ splits the Runden here, „Überblick zuerst“ adds to the view below
  const [D, switches] = await Promise.all([loadPlanData(userId, now, withView ? day + PROPOSAL_DAYS : day, opts.project ?? null, day), readDeskSwitches(userId)]);
  // „Kurzstart“ is the Heute desk's switch: a project's Runden are split as always
  const { build, plan, rounds } = planOf(D, day, switches.shortStart && !D.scope.only);
  return { day, plan, rounds, slots: build.slots, view: withView ? await dayView(D, build, plan, rounds, switches) : null };
}

/** A Runde's items at its start: today's planned round with this key, its slots that have a live
 *  item (one still being written stays due for a later Runde). Null when today has no such round. [owner, 2026-11-30]
 *  A key of a project's module is looked up in that project's own plan (`concept-project-scope.ts › planScopeOfRunde`:
 *  the scope comes from the key, on the server). */
export async function planRoundItems(userId: string, key: string, now: Date): Promise<RoundItems | null> {
  const { rounds, slots } = await fetchDayPlan(userId, now, { view: false, project: (await planScopeOfRunde(userId, key, now)).only?.key ?? null });
  const round = rounds.find((r) => r.key === key);
  if (!round) return null;
  const live = round.items.map((i) => slots.get(i.key)).filter((s): s is PlanSlot => !!s && s.itemId !== null);
  return {
    key, semester: round.semester, subjectMain: round.subjectMain, moduleCode: round.moduleCode, minutes: round.minutes, pending: round.items.length - live.length,
    items: live.map((s) => ({
      itemId: s.itemId as string, unitKind: s.item.unitKind, unitId: s.item.unitId, planKind: s.item.kind, criterion: s.criterion, nonPromoting: s.item.nonPromoting,
      examFormat: s.item.examFormat, minutes: Math.round(s.item.minutes * 100) / 100,
      formKey: minutesKeyOf({ kind: s.item.kind, form: s.item.form, tier: s.item.tier, unitKind: s.item.unitKind, depth: s.item.depth, stage: s.stage }) ?? "forward",
    })),
  };
}

function forecastFrom(D: PlanData, days: number): ForecastDay[] {
  const sim: PlanSim = { done: new Set(), deep: new Map() };
  const out: ForecastDay[] = [];
  const sum = (xs: readonly { minutes: number }[]) => r1(xs.reduce((s, x) => s + x.minutes, 0));
  for (let day = D.today; day < D.today + days; day++) {
    const build = planInputFor(D, day, sim);
    const plan = planStudyDay(build.input);
    // a Kern's deep item keeps its core on the dial (the next one after the gap); anything else is done
    for (const i of plan.planned) {
      if (i.depth !== null && i.unitKind === "core" && i.unitId) sim.deep.set(i.unitId, day);
      else sim.done.add(i.key);
    }
    out.push({ day, iso: isoOfDay(day), budget: build.input.budget, demand: sum(build.input.candidates), planned: sum(plan.planned), dropped: sum(plan.dropped) });
  }
  return out;
}

/** The next `days` days from today (≤ 28): each day's due minutes (demand), what fits its budget,
 *  what is left out. A slot planned on one day counts as done on the later ones, except a Kern's
 *  deep item: it restarts the gap, so the next one comes `minGapStudyDays` later; left-out slots
 *  carry over. No answer is simulated: a unit reviewed inside the horizon does not come back in
 *  it, so later days read low. The budget proposal and view read it. */
export async function forecastPlannedByDay(userId: string, days: number, now: Date): Promise<ForecastDay[]> {
  const n = Math.max(1, Math.min(FORECAST_MAX_DAYS, Math.round(days)));
  return forecastFrom(await loadPlanData(userId, now, studyDayNumber(now) + n - 1), n);
}

// §2 the day view

const STATE_ORDER: RundeSummary["state"][] = ["active", "planned", "done"];

function countsOf(xs: readonly { family: string; kind: string }[]): RundeSummary["counts"] {
  const c = { quick: 0, deep: 0, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 };
  for (const x of xs) {
    if (x.kind === "relearn") c.relearn++;
    if (DEEP_FAMILIES.has(x.family)) c.deep++;
    else if (x.family === "set_recall") c.set++;
    else if (x.family === "single_choice" || x.family === "statement" || x.family === "case_choice") c.closed++;
    else if (x.family === "procedure") c.procedure++;
    else if (x.family === "retry" || x.family === "why_wrong") c.retry++;
    else if (x.family === "integration") c.integration++;
    else c.quick++;
  }
  return c;
}
/** A slot's family for the counts (a procedure unit's relearn too). */
const familyOf = (i: PlanItem): string => (i.depth !== null ? "deep" : i.unitKind === "procedure" ? "procedure" : i.kind === "integration" || i.kind === "long_answer" ? "integration"
  : i.form === "set" ? "set_recall" : i.form === "closed" || i.form === "statement" || i.form === "discrimination" ? "single_choice" : "reverse_cue");

export const minutesOf = (xs: readonly { answerMs: number | null }[]) => xs.reduce((s, a) => s + Math.max(0, a.answerMs ?? 0), 0) / 60_000;
const codeOfRunde = (D: PlanData, r: PlanData["runden"][number]) => D.itemInfo.get(r.items[0]?.itemId ?? "")?.moduleCode || r.subjectMain;
/** The titles of the lectures a Runde's items come from, most items first (an unknown or untitled lecture left out). */
function topicsOf(D: PlanData, lectureIds: readonly (string | null | undefined)[]): string[] {
  const n = new Map<string, number>();
  for (const id of lectureIds) {
    const t = id ? D.lectures.get(id)?.title.trim() : "";
    if (t) n.set(t, (n.get(t) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

/** The day's Runden: today's started ones (open = active), then the planned rounds that can start,
 *  active first, done last; `writing` = the slots of a round still being written. */
export function rundenOf(D: PlanData, build: PlanBuild, rounds: PlanRound[]): { runden: RundeSummary[]; writing: PlanItem[] } {
  const todays = D.attempts.filter((a) => a.studyDay === D.today);
  const runden: RundeSummary[] = D.runden.map((r, started) => {
    const mine = todays.filter((a) => a.rundeId === r.id), active = r.status === "open";
    // a done Runde's „{firstTry}/{total}“ leaves out the first answers without a grade (in work, or never graded): no miss — as „Runde fertig“ counts (`concept-runde-store.ts › summaryOf`)
    const first = mine.filter((a) => a.requeueIndex === 0), hits = new Set(first.filter((a) => a.verdict === "correct" || a.verdict === "pass").map((a) => a.itemId));
    const unjudged = active ? 0 : new Set(first.filter((a) => a.status !== "graded" && !hits.has(a.itemId)).map((a) => a.itemId)).size;
    const est = active ? (D.reserved.get(r.id) ?? []).reduce((s, x) => s + x.minutes, 0) : minutesOf(mine);
    return {
      key: r.key, rundeId: r.id, moduleCode: codeOfRunde(D, r), moduleName: r.subjectMain, semester: r.semester, subjectMain: r.subjectMain, estMin: Math.max(1, Math.round(est)),
      counts: countsOf(r.items.map((x) => ({ family: D.itemInfo.get(x.itemId)?.family ?? "", kind: x.planKind }))), state: active ? "active" : "done",
      progress: { done: new Set(mine.map((a) => a.itemId)).size, total: r.items.length - unjudged,
        firstTry: hits.size },
      examWindow: r.items.some((x) => x.planKind === "window"), examFormat: r.items.some((x) => !!D.itemInfo.get(x.itemId)?.examFormat),
      topics: topicsOf(D, r.items.map((x) => D.itemInfo.get(x.itemId)?.lectureId)), started,
    };
  });
  // a round whose every slot is still being written cannot start (planRoundItems has nothing to
  // freeze): its slots read as „Fragen werden noch geschrieben“ instead of a Runde
  const writing: PlanItem[] = [];
  for (const r of rounds) {
    if (!r.items.some((i) => build.slots.get(i.key)?.itemId)) { writing.push(...r.items); continue; }
    runden.push({
      key: r.key, rundeId: null, moduleCode: r.moduleCode, moduleName: r.subjectMain, semester: r.semester, subjectMain: r.subjectMain, estMin: Math.max(1, Math.round(r.minutes)),
      counts: countsOf(r.items.map((i) => ({ family: familyOf(i), kind: i.kind }))), state: "planned", progress: null,
      examWindow: r.items.some((i) => i.kind === "window"), examFormat: r.items.some((i) => i.examFormat), topics: topicsOf(D, r.items.map((i) => i.lectureId)),
    });
  }
  runden.sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
  return { runden, writing };
}

/** The mocks still planned from today on, soonest first: the day's one and the later ones. */
function mocksOf(D: PlanData): Pick<ConceptDayView, "mock" | "upcomingMocks"> {
  const iso = isoOfDay(D.today);
  const mocks = [...D.mocks, ...D.sprintMocks].filter((m) => m.plannedDay && ["planned", "proposed", "ready", "running"].includes(m.status) && (dayOf(m.plannedDay) as number) >= D.today)
    .sort((a, b) => (a.plannedDay as Date).getTime() - (b.plannedDay as Date).getTime()).map(mockView);
  return { mock: mocks.find((m) => m.day === iso) ?? null, upcomingMocks: mocks.filter((m) => m.day !== iso) };
}

async function dayView(D: PlanData, build: PlanBuild, plan: MinutePlan, rounds: PlanRound[], switches: DeskSwitches): Promise<ConceptDayView> {
  const day = D.today, iso = isoOfDay(day), de = D.language !== "english", budget = build.input.budget;
  const todays = D.attempts.filter((a) => a.studyDay === day);
  const { runden, writing } = rundenOf(D, build, rounds);

  // per module: planned (the plan plus what open Runden still queue) and done minutes by lane
  const mix = new Map<string, ConceptDayView["mix"][number]>();
  const mixOf = (code: string, name: string) => {
    const m = mix.get(code) ?? { moduleCode: code, moduleName: name, plannedMin: 0, doneMin: 0, lanes: { breadth: 0, depth: 0, format: 0 } };
    mix.set(code, m);
    return m;
  };
  const plannedTo = (code: string, name: string, lane: Lane, minutes: number) => { const m = mixOf(code, name); m.plannedMin += minutes; m.lanes[lane] += minutes; };
  for (const i of plan.planned) plannedTo(i.moduleCode, i.subjectMain, i.lane, i.minutes);
  for (const r of D.runden) for (const x of D.reserved.get(r.id) ?? []) plannedTo(codeOfRunde(D, r), r.subjectMain, x.lane, x.minutes);
  const nameOf = new Map(D.rows.map((r) => [r.moduleCode || r.subjectMain, r.subjectMain]));
  for (const a of todays) mixOf(a.item.moduleCode, nameOf.get(a.item.moduleCode) ?? a.item.moduleCode).doneMin += Math.max(0, a.answerMs ?? 0) / 60_000;
  const dropped = new Map<string, ConceptDayView["dropped"][number]>();
  for (const x of [...plan.dropped, ...writing.map((i) => ({ ...i, what: "no_item" as const }))]) {
    const d = dropped.get(`${x.moduleCode}|${x.what}`) ?? { moduleCode: x.moduleCode, moduleName: x.subjectMain, what: x.what, count: 0, minutes: 0 };
    d.count++;
    d.minutes += x.minutes;
    dropped.set(`${x.moduleCode}|${x.what}`, d);
  }
  // chronic debt: markSweepOnly keeps the ladder day, a unit born sweep-only has none; listed until its
  // sweep. A demotion's time is its row's updatedAt while no sweep is placed: the exam layer's writes
  // keep it (concept-dial-schedule.ts › writeRow, concept-profile-store.ts › renameModuleCode). A `bg`
  // row is the background of his attached Kontrollfragen or seminar, no debt (concept-focus-store.ts). [owner, 2026-11-01] A
  // T2 group of a „Nur T1“ module rests, no debt either (concept-t1-only.ts; a core row is always T1, so a T2 group holds none;
  // a debt row is sweep-only, never a foreground one). [owner, 2026-11-11] Nor is a row „Nur Kontrollfragen“ put aside (`rest`).
  // [owner, 2026-11-24] A paused module's groups rest whatever their tier, and so do those of a sprint still waiting.
  // [owner, 2026-11-30] A project's groups rest too: no debt line of his day names them.
  const resting = (g: { semester: number; subjectMain: string; tier: string }) => wholeRestOn(D.t1Only, moduleKeyOf(g)) || projectOn(D.t1Only, moduleKeyOf(g)) || (g.tier !== "T1" && t1OnlyOn(D.t1Only, moduleKeyOf(g)));
  const debt = { userId: D.userId, muted: false, sweepOnly: true, tier: { in: ["T1", "T2"] }, ladderDueDate: { not: null }, focus: { notIn: [...FOCUS_REST_MARKERS] } };
  // a chain step waits pending, without a grade task, for its chain's last step: no grade in work yet
  const waitingStep = { status: "pending", stepId: { not: null }, gradeTaskId: null };
  const [debtGroups, recentGroups, statuses, unseen, building, exams, pending, ungraded, lectureCount, notes] = await Promise.all([
    prisma.conceptMemory.groupBy({ by: ["moduleCode", "subjectMain", "lectureId", "tier", "semester"], where: { ...debt, OR: [{ nextReviewDate: null }, { nextReviewDate: { gte: berlinDateOfDay(day) } }] },
      orderBy: [{ moduleCode: "asc" }, { lectureId: "asc" }, { tier: "asc" }], _count: { _all: true } }),
    prisma.conceptMemory.groupBy({ by: ["tier", "semester", "subjectMain"], where: { ...debt, nextReviewDate: null, updatedAt: { gte: berlinDateOfDay(day - 7) } }, _count: { _all: true } }),
    prisma.conceptAttempt.groupBy({ by: ["status"], where: { userId: D.userId, mode: "practice", status: "pending", NOT: waitingStep }, _count: { _all: true } }),
    prisma.conceptAttempt.findMany({ where: { userId: D.userId, grader: "deep", status: "graded", seen: false, mode: "practice", studyDay: { gte: day - 7 } }, orderBy: { gradedAt: "desc" }, take: 20, select: { id: true } }),
    buildingLectureIds(D.userId),
    examRows(D),
    prisma.conceptAttempt.findMany({ where: { userId: D.userId, mode: "practice", OR: [{ status: "pending", NOT: waitingStep }, { appeal: "pending" }] },
      orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: POLL_IDS_MAX, select: { id: true } }),
    ungradedAnswers(D.userId, POLL_IDS_MAX),
    // [P11] his team lectures and every ladder lecture with an adopted concept
    prisma.conceptLecture.count({ where: { userId: D.userId, OR: [{ lane: "team" }, { concepts: { some: { dialsAdoptedAt: { not: null } } } }] } }),
    // the day never depends on its notes: a failed read shows none
    studentNotes(D.userId, D.now).catch((err) => { console.error("[concept-plan] the notes read failed:", err); return []; }),
  ]);
  const count = (s: string) => statuses.find((x) => x.status === s)?._count._all ?? 0;
  const demoted = debtGroups.filter((g) => !resting(g));
  const recent = (t: string) => recentGroups.filter((g) => g.tier === t && !resting(g)).reduce((n, g) => n + g._count._all, 0);
  // a sweep or debt line names its module even where no other row of the day does (VIS11-1): a
  // sweep row by its group's subject, a module's intake debt by its dropped intake units'
  const intakeName = new Map(plan.dropped.filter((x) => x.kind === "intake").map((x) => [x.moduleCode, x.subjectMain]));
  const proposal = budgetProposal(forecastFrom(D, PROPOSAL_DAYS + 1).filter((f) => f.day > day));
  const week = Array.from({ length: 7 }, (_, i) => ({ weekday: weekdayOf(day + i), minutes: budgetFor(day + i, D.cal, D.examDays) }));
  const lane = (l: Lane) => ({ budget: Math.round(plan.lanes[l].budget), used: Math.round(plan.lanes[l].used) });
  const reserved = [...D.reserved.values()].flat().reduce((s, x) => s + x.minutes, 0);
  const offReason: ConceptDayView["offReason"] = budget > 0 ? null : D.examDays.has(day) ? "exam"
    : D.cal.sick && iso >= D.cal.sick.from && iso <= D.cal.sick.to ? "sick" : D.cal.offDays.includes(iso) ? "off" : "weekday";
  return {
    day: iso, budgetMin: budget, doneMin: Math.round(minutesOf(todays)), overBudgetMin: Math.round(plan.overBudget), studyDay: budget > 0, offReason,
    plannedMin: Math.round(minutesOf(todays) + reserved + plan.planned.reduce((s, i) => s + i.minutes, 0)),
    weekdays: [...D.cal.weekdayMinutes], kernCap: kernCapOf(D.kernCap, P.kern, weekdayBudgetOf(week)),
    periods: D.cal.periods.map(({ id, label, from, to, weekdayMinutes }) => ({ id, label, from, to, weekdayMinutes: [...weekdayMinutes] })),
    lanes: { breadth: lane("breadth"), depth: lane("depth"), format: lane("format") }, runden,
    mix: [...mix.values()].map((m) => ({ ...m, plannedMin: Math.round(m.plannedMin), doneMin: Math.round(m.doneMin), lanes: { breadth: r1(m.lanes.breadth), depth: r1(m.lanes.depth), format: r1(m.lanes.format) } })),
    dropped: [...dropped.values()].map((d) => ({ ...d, minutes: Math.round(d.minutes) })),
    sweepOnly: demoted.map((g) => ({ moduleCode: g.moduleCode, moduleName: g.subjectMain, lectureNo: D.lectures.get(g.lectureId)?.no ?? 0, tier: g.tier === "T1" ? "T1" : "T2", count: g._count._all })),
    demotedRecent: { t1: recent("T1"), t2: recent("T2") },
    intake: { newToday: plan.intake.introduced, cap: plan.intake.cap,
      debt: [...plan.intake.debtByModule].map(([moduleCode, n]) => ({ moduleCode, moduleName: intakeName.get(moduleCode) ?? "", count: n })) },
    exams, ...mocksOf(D),
    proposals: proposal ? [{ id: proposal.id, label: de ? `+${proposal.plusMinutes} Min/Tag` : `+${proposal.plusMinutes} min/day`, from: proposal.id.split("@")[1] ?? isoOfDay(day + 1),
      to: null, minutesDelta: proposal.plusMinutes, projection: null }] : [],
    taps: await dayTaps(D.userId, day),
    building: (await Promise.all(building.map((id) => lectureBuildView(id, { userId: D.userId, now: D.now, language: de ? "german" : "english" })))).filter((v): v is NonNullable<typeof v> => !!v),
    pendingGrades: count("pending"), ungradedCount: ungraded.count, results: unseen.length ? await attemptViews(D.userId, unseen.map((a) => a.id), D.now) : [],
    pendingIds: pending.map((a) => a.id), ungradedIds: ungraded.ids, lectureCount, ...(D.paused.length ? { paused: D.paused } : {}), ...(D.scope.sprints && !D.scope.only ? { sprints: sprintRowsOf(D.scope.sprints, day) } : {}), ...(notes.length ? { notes } : {}), ...(switches.shortStart ? { shortStart: true as const } : {}),
    calibration7d: calibrationMini(D.attempts.map((a) => ({
      moduleCode: a.item.moduleCode, studyDay: a.studyDay, mode: a.mode === "mock" ? "mock" : "practice", status: a.status as "graded", climbContext: a.climbContext as "spaced",
      asked: ["deep", "chain", "integration"].includes(a.item.family) || (a.item.family === "procedure" && a.item.form === "full") ? "three" : a.item.family === "procedure" ? "none" : "guess_flag",
      confidence: (a.confidence as "sure" | "unsure" | "guess" | null) ?? null, guessFlag: a.guessFlag, gaveUp: a.gaveUp, right: a.verdict === "correct" || a.verdict === "pass",
    })), day, D.isStudy),
  };
}

function mockView(m: PlanData["mocks"][number]): MockView {
  return {
    id: m.id, moduleCode: m.moduleCode, subjectMain: m.subjectMain, semester: m.semester, teil: m.teil === 1 || m.teil === 2 ? m.teil : 0, examId: m.examId,
    day: m.plannedDay ? isoOfDay(dayOf(m.plannedDay) as number) : null, status: m.status as MockView["status"], durationMin: m.durationMin,
    predictedScore: m.predictedScore, score: m.score, pinned: m.pinned,
  };
}

// §3 exam readiness

/** The day view's „Nächste Klausuren“: one row per upcoming Exam row (module × Teil) — phase,
 *  exam-day projection of the units it covers (`projectModuleRecall` scaled by his calibration,
 *  `concept-rounds.ts › calibrationFactor` over his graded spaced reviews of the module, which
 *  labels a row „Schätzung“ until there are enough; with how many units each of its means counts, so
 *  the day projects an adopted ladder module's Kern cores alone, VIS11-4), T1 and Kern coverage, open
 *  figure pages, the profile's state, the mock, window refreshes that found no day and sweep units not swept in E−21 … E−1
 *  with no sweep day in [E−21, E−11] before the exam day. An adopted core he muted counts nowhere
 *  (`PlanKern.off`, P11). The projection leaves out a row his attached Kontrollfragen or seminar put in the background
 *  (`bg`) and counts a spaced T3 row of its foreground as T2. */
async function examRows(D: PlanData): Promise<ExamReadinessRow[]> {
  const day = D.today;
  const exams = await prisma.exam.findMany({ where: { userId: D.userId, date: { gte: berlinDateOfDay(day) } }, orderBy: { date: "asc" }, select: { id: true, semester: true, subjectMain: true, label: true, date: true } });
  if (!exams.length) return [];
  const mods = await Promise.all([...new Map(exams.map((e) => [moduleKeyOf(e), { semester: e.semester, subjectMain: e.subjectMain }])).values()]
    .map(async (m) => ({ ...m, dial: await D.planning.module(m.semester, m.subjectMain) })));
  const [read, figures, mocks, graded] = await Promise.all([
    // [owner, 2026-11-01] a „Nur T1“ module's resting rows count nowhere here (units, refreshes, sweeps), as the plan skips them
    prisma.conceptMemory.findMany({ where: { userId: D.userId, muted: false, OR: mods.map((m) => ({ semester: m.semester, subjectMain: m.subjectMain })) } }),
    prisma.conceptFact.groupBy({ by: ["moduleCode", "lectureId", "page"], where: { userId: D.userId, status: "figure_pending" } }),
    prisma.conceptMock.findMany({ where: { userId: D.userId, examId: { in: exams.map((e) => e.id) }, kind: "app" }, select: { id: true, examId: true, plannedDay: true, status: true, predictedScore: true, score: true, rundeId: true } }),
    prisma.conceptAttempt.findMany({
      where: { userId: D.userId, status: "graded", climbContext: "spaced", mode: "practice", item: { OR: mods.map((m) => ({ semester: m.semester, subjectMain: m.subjectMain })) } },
      select: { climbContext: true, verdict: true, answerPayload: true, item: { select: { semester: true, subjectMain: true, family: true } } },
    }),
  ]);
  // [owner, 2026-11-11] a Kern concept whose core „Nur Kontrollfragen“ rests is no Kern of the exam row either
  const restingCores = new Set(read.filter((r) => r.unitKind === "core" && restsUnderT1Only(r, D.t1Only)).map((r) => r.unitId));
  const rows = withoutResting(read, D.t1Only);
  // his graded spaced reviews per module: the count each row shows, and the calibration of its projection
  // (only answers that kept the dial's predicted recall, `concept-attempt-grade.ts › keepPredicted`, count)
  const reviews = new Map<string, number>();
  for (const a of graded) reviews.set(moduleKeyOf(a.item), (reviews.get(moduleKeyOf(a.item)) ?? 0) + 1);
  const calibration = calibrationFactor(graded.flatMap((a): CalibrationReview[] => {
    const predicted = planJson<{ predicted?: unknown }>(a.answerPayload, {}).predicted;
    return typeof predicted === "number" ? [{ moduleCode: moduleKeyOf(a.item), context: a.climbContext as ClimbContext, closed: a.item.family === "single_choice",
      predicted, correct: a.verdict === "correct" || a.verdict === "pass" }] : [];
  }), P.memory);
  return exams.map((e) => {
    const E = dayOf(e.date) as number, key = moduleKeyOf(e), mod = mods.find((m) => moduleKeyOf(m) === key)?.dial;
    const profile = D.profiles.find((p) => p.examId === e.id) ?? D.profiles.find((p) => moduleKeyOf(p) === key && p.teil === 0) ?? null;
    const exam = mod?.exams.find((x) => x.examId === e.id) ?? { examId: e.id, day: E, teil: 0 as const, teilScope: "own" as const };
    const mine = rows.filter((r) => moduleKeyOf(r) === key && covers(exam, D.lectures.get(r.lectureId)?.day ?? day, mod?.exams ?? [exam]) && !(r.unitKind === "core" && D.kern.get(r.unitId)?.off));
    const moduleCode = profile?.moduleCode || mine.find((r) => r.moduleCode)?.moduleCode || e.subjectMain;
    // the focus (concept-focus-store.ts): a `bg` row counts nowhere; a spaced T3 row in its foreground (`add`) counts as
    // T2, read by its flag (its tier stays T3)
    const classOf = (r: (typeof rows)[number]) => { const c = tierClassOf(r.unitKind as MemoryUnitKind, tierOf(r.tier)); return c === "T3" && isForegroundRow(r) ? "T2" : c; };
    const units = mine.filter((r) => r.focus !== "bg" && (isForegroundRow(r) || (r.tier !== "T3" && (!r.sweepOnly || r.tier === "T1")))).map((r) => ({
      moduleCode: key, tierClass: classOf(r), kind: r.unitKind as MemoryUnitKind, state: stateOf(r),
      nextDay: dayOf(r.nextReviewDate) ?? dayOf(r.ladderDueDate) ?? E,
    }));
    const proj = projectModuleRecall(units, new Map([[key, E]]), day, P.memory, calibration)[0] ?? null;
    const nCore = units.filter((u) => u.kind === "core").length, nHigh = units.filter((u) => u.tierClass === "high").length - nCore;
    const nT2 = units.filter((u) => u.tierClass === "T2").length;
    const kern = [...D.kern].filter(([id, k]) => k.moduleKey === key && !k.off && !restingCores.has(id)).map(([, k]) => k);
    const t1 = units.filter((u) => u.kind === "fact" && u.tierClass === "high");
    const m = mocks.find((x) => x.examId === e.id);
    const mockDay = m?.plannedDay ? (dayOf(m.plannedDay) as number) : null;
    const target = P.memory.examTarget;
    // a foreground row wants its refresh whatever its R(E) (`concept-window.ts › placeWindowReviews`)
    const unplaced = E - day > P.planner.examNearDays ? 0 : mine.filter((r) => {
      const s = stateOf(r), cls = classOf(r);
      const next = dayOf(r.nextReviewDate);
      return !r.sweepOnly && cls !== "T3" && (s.phase === "review" || s.phase === "relearn") && !(r.examId === e.id && (r.windowDay || r.windowDoneAt))
        && next !== null && next > E - P.window.to && (isForegroundRow(r) || predictedRecall(s, E) < (cls === "high" ? target.high : target.T2));
    }).length;
    return {
      moduleCode, moduleName: e.subjectMain, semester: e.semester, subjectMain: e.subjectMain, teil: profile?.teil === 1 || profile?.teil === 2 ? profile.teil : 0, examId: e.id,
      label: e.label, date: isoOfDay(E), daysUntil: E - day, phase: examPhase({ examDays: [E] }, day), reviewsSoFar: reviews.get(key) ?? 0,
      readiness: nHigh + nCore > 0 && proj ? Math.round((100 * (proj.high * nHigh + proj.core * nCore)) / (nHigh + nCore)) : null,
      // a class without a unit reads 1 in its mean: `units` says which means count (VIS11-4)
      projection: proj ? { high: proj.high, t2: proj.t2, core: proj.core, targetHigh: proj.targetHigh, belowTarget: proj.belowTarget, factor: proj.factor, estimate: proj.estimate,
        units: { high: nHigh, t2: nT2, core: nCore } } : null,
      coverage: {
        t1Secure: t1.filter((u) => u.state.phase === "review" && predictedRecall(u.state, day) >= P.memory.termTarget.high).length, t1Total: t1.length,
        kernAtTarget: kern.filter((k) => k.complete).length, kernTotal: kern.length, figurePagesOpen: figures.filter((f) => f.moduleCode === moduleCode).length,
      },
      profile: !profile ? "missing" : profile.confirmedAt ? "confirmed" : "default",
      mock: {
        state: !m || m.status === "skipped" ? "none" : m.status === "proposed" ? "proposed" : m.status === "running" ? "open" : m.status === "submitted" || m.status === "graded" ? "done" : "planned",
        day: mockDay === null ? null : isoOfDay(mockDay), availableToday: !!m && ["planned", "ready"].includes(m.status) && mockDay !== null && mockDay <= day,
        predicted: m?.predictedScore ?? null, actual: m?.score ?? null, rundeId: m?.rundeId ?? null, mockId: m?.id ?? null,
      },
      windowUnplaced: unplaced, dormant: false,
      // a sweep day of the range stays due once arrived (`concept-window.ts › placeSweeps` keeps it, P12-COR-06) — until the
      // exam day, when no sweep can be done any more (COR-R2-02)
      sweepsMissed: E - day > P.window.t3SweepFrom ? 0 : mine.filter((r) => { const s = stateOf(r).lastReviewDay, n = dayOf(r.nextReviewDate);
        return r.sweepOnly && !(s !== null && s >= E - P.window.t3SweepFrom && s < E) && !(n !== null && n >= E - P.window.t3SweepFrom && n <= E - P.window.t3SweepTo && day < E); }).length,
    };
  });
}
