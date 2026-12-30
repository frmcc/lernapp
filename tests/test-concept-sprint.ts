// @suite conceptsprint
// Konzept-Lernen — „Klausur-Sprint“ per module: it waits, then it is planned alone, the essentials first (concept-sprint*.ts).
/*
 * DB-backed (tests/concept-t1-only-harness.ts: `prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant is passed in; statistics and maths fixtures (root rule 12). docs/concepts-sprint.md.
 *
 * §1 the phase, pure · §2 the depth view, pure · §3 a step's plan, pure · §4 off: nothing moves · §5 waiting: nothing of it in
 * his day, nothing parked · §6 running: his day without it, its own Runden, no limit, the next one after each · §7 the
 * section's read, the Bibliothek, the pause, another account · §8 the night writes for it first · §9 the switch's writer and
 * the route · §10 the screens.
 */
import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import type { DepthState } from "../src/lib/concepts/concept-depth";
import type { PlanItem } from "../src/lib/concepts/concept-minutes";
import { ANA, STAT, check, failures, keyOf, memorySnapshot, withDb, world } from "./concept-t1-only-harness";

const HOUR = 3_600_000;
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const SKEY = keyOf(STAT), AKEY = keyOf(ANA);

async function pure() {
  const S = await import("../src/lib/concepts/concept-sprint");
  const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
  const N = P.sprint.days, T = 1000;
  console.log("§1 the phase");
  const on = (exams: { semester: number; subjectMain: string; day: number }[], currentSemester: number | null = 3, today = T) => S.sprintModulesOf({ today, currentSemester, keys: [SKEY], exams }).get(SKEY);
  const exam = (day: number) => ({ semester: 3, subjectMain: STAT.subjectMain, day });
  check(`it waits until ${N} days before the exam and runs from that day to the exam day itself`, on([exam(T + N + 1)])?.runs === false && on([exam(T + N + 1)])?.startDay === T + 1
    && on([exam(T + N)])?.runs === true && on([exam(T)])?.runs === true);
  check("the next exam decides; behind him it is no sprint, and a later one makes it wait again", on([exam(T - 1)]) === undefined && on([exam(T - 1), exam(T + 90)])?.runs === false && on([exam(T + 60), exam(T + 5)])?.examDay === T + 5);
  check("no exam row: it runs at once in the current semester, never in a past one", on([])?.runs === true && on([])?.startDay === null && on([], 4) === undefined && on([], null)?.runs === true);
  check("another module's exam says nothing", on([{ ...exam(T + 90), subjectMain: ANA.subjectMain }])?.runs === true && on([{ ...exam(T + 90), semester: 2 }])?.examDay === null);
  const raw = JSON.stringify({ [SKEY]: { on: false, at: null, sprint: true }, [AKEY]: { on: false, at: null, sprint: true, paused: true }, "3|Algebra": { on: true, at: null, sprint: false }, nokey: { sprint: true } });
  check("the stored keys: on, a paused one left out (the pause wins), garbage none", eq(S.sprintKeysOf(raw), [SKEY]) && S.sprintKeysOf('{"sprint":true') .length === 0 && S.sprintKeysOf(null).length === 0 && S.sprintKeysOf('["sprint":true]').length === 0);
  check("the pace: what is left over the days to the exam's eve, rounded up; none without a date, on the day or with nothing left",
    S.sprintPace(100, T + 30, T) === 4 && S.sprintPace(100, T, T) === null && S.sprintPace(0, T + 30, T) === null && S.sprintPace(5, null, T) === null);

  console.log("§2 the depth view");
  const st = (depth: number, passes: number, extra: Partial<DepthState> = {}): DepthState => ({ depth: depth as DepthState["depth"], passes, lastPassDay: 5, lastDeepDay: 5, route: null, routePartnerId: null, routeDay: null, lastForm: null, ...extra });
  const { depthComplete } = await import("../src/lib/concepts/concept-depth");
  check("the plan's depth policy differs in the gap alone, and the app's own policy is untouched", eq({ ...S.sprintDepthPolicy(), minGapStudyDays: P.depth.minGapStudyDays }, P.depth) && S.sprintDepthPolicy().minGapStudyDays === 1 && P.depth.minGapStudyDays === 3);
  const high = S.sprintDepthState(st(4, 1, { route: "transfer" as never }), 4);
  check("a Kern at depth 4 counts as through at the sprint's depth 3, its route closed; one below stays as it is", depthComplete(high, 3, P.depth) && high.route === null && eq(S.sprintDepthState(st(2, 1), 4), st(2, 1)) && S.sprintTarget(4) === 3 && S.sprintTarget(2) === 2);

  console.log("§3 a step's plan");
  let n = 0;
  const it = (x: Partial<PlanItem>): PlanItem => ({
    key: `k${++n}`, kind: "review", lane: "breadth", unitKind: "fact", unitId: `u${n}`, conceptId: "c", lectureId: "L1", semester: 3, subjectMain: STAT.subjectMain, moduleCode: "M5", lectureOrder: 1,
    tier: "T1", kern: false, pairKey: null, minutes: 1, dueDay: T, predictedRecall: 0.9, target: 0.9, examInDays: 20, dormant: false, leech: false, highConfidenceError: false, mandatory: false, form: "forward",
    depth: null, nonPromoting: false, examFormat: false, slack: null, intakeDay: null, overdueStudyDays: 0, hasItem: true, ...x,
  });
  const band = { wrong: it({ kind: "relearn" }), sure: it({ highConfidenceError: true, tier: "T2" }), t1: it({}), core: it({ kind: "core_recall", unitKind: "core" }), focus: it({ tier: "T2", focus: true }), newCore: it({ kind: "intake", unitKind: "core" }),
    newT1: it({ kind: "intake" }), t2: it({ tier: "T2" }), newT2: it({ kind: "intake", tier: "T2" }), sweep: it({ kind: "sweep", tier: "T3" }), early: it({ dueDay: T + 3 }), earlyNew: it({ kind: "intake", dueDay: T + 3 }) };
  check("the order: wrong · due essentials · new Kern · new T1 · due T2 · new T2 · sweeps · early repeats (new material never counts as early)",
    eq(Object.values(band).map((i) => S.sprintBand(i, T)), [0, 0, 1, 1, 1, 2, 3, 4, 5, 6, 7, 3]), Object.values(band).map((i) => S.sprintBand(i, T)));
  const all = Object.values(band), order = S.planSprint({ today: T, candidates: [...all].reverse(), minutes: 100 }).planned.map((i) => S.sprintBand(i, T));
  check("a step is served in that order, whatever order the candidates come in", eq(order, [...order].sort((a, b) => a - b)) && order.length === all.length);
  const short = S.planSprint({ today: T, candidates: all, minutes: 6 });
  check("with few minutes the T2, the sweeps and the early repeats are what waits", short.planned.every((i) => S.sprintBand(i, T) <= 2) && short.planned.length === 6 && short.dropped.length === all.length - 6 && short.dropped.every((d) => d.reason === "budget"));
  const news = ["L1", "L1", "L1", "L2", "L2", "L3"].map((lectureId, j) => it({ kind: "intake", lectureId, lectureOrder: Number(lectureId[1]), key: `n${j}` })), ofKern = it({ kind: "intake", lectureId: "L3", lectureOrder: 3, ofKern: true });
  const turn = S.planSprint({ today: T, candidates: [...news, ofKern], minutes: 4 }).planned;
  check("new T1: a Kern concept's fact first, then one lecture after the other in turn", turn[0] === ofKern && eq(turn.slice(1).map((i) => i.lectureId), ["L1", "L2", "L3"]), turn.map((i) => i.lectureId));
  const deep = Array.from({ length: 9 }, (_, j) => it({ kind: "deep", lane: "depth", unitKind: "core", depth: 2, minutes: 4, slack: 9 - j })), quick = Array.from({ length: 40 }, () => it({}));
  const mixed = S.planSprint({ today: T, candidates: [...quick, ...deep], minutes: 33 });
  const deepMin = mixed.planned.filter((i) => i.lane === "depth").reduce((s, i) => s + i.minutes, 0);
  check("a share of the step is deep questions, the nearest to done first; minutes one side cannot use go to the other",
    deepMin === 8 && mixed.planned.filter((i) => i.lane === "depth").every((i) => (i.slack ?? 9) <= 2) && S.planSprint({ today: T, candidates: deep, minutes: 33 }).planned.length === 8
    && S.planSprint({ today: T, candidates: quick, minutes: 33 }).planned.length === 33, deepMin);
  const climb = [it({ kind: "deep", lane: "depth", unitKind: "core", depth: 3, minutes: 4, slack: 0 }), it({ kind: "deep", lane: "depth", unitKind: "core", depth: 2, minutes: 4, slack: 9, lectureOrder: 9 }), it({ kind: "deep", lane: "depth", unitKind: "core", depth: 1, minutes: 4, slack: 9 })];
  check("the lowest depth first: every Kern is explained and told apart before one is applied to a case, however near that one is to done", eq(S.planSprint({ today: T, candidates: climb, minutes: 8 }).planned.map((i) => i.depth), [1, 2]));
  const open = it({ hasItem: false }), mock = it({ kind: "mock", unitKind: null, unitId: null, minutes: 45 });
  const today = S.planSprint({ today: T, candidates: [open, mock, band.t1], minutes: 33 }), night = S.planSprint({ today: T, candidates: [open, mock, band.t1], minutes: 33, pending: true });
  check("an unwritten question is left out as such today and planned by the night; a mock is no part of a step", eq(today.planned.map((i) => i.key), [band.t1.key]) && eq(today.dropped.map((d) => [d.key, d.reason]), [[open.key, "no_item"]])
    && night.planned.length === 2 && night.dropped.length === 0);
}

async function database(prisma: PrismaClient) {
  const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const T = await import("../src/lib/concepts/concept-t1-only");
  const S = await import("../src/lib/concepts/concept-project-scope");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const R = await import("../src/lib/concepts/concept-runde-store");
  const A = await import("../src/lib/concepts/concept-attempts");
  const SD = await import("../src/lib/concepts/concept-sprint-day");
  const Lib = await import("../src/lib/concepts/concept-library-queries");
  const Night = await import("../src/lib/team/team-night");
  const { demoteChronicDebt } = await import("../src/lib/team/team-night-upkeep");
  const runs = await import("../src/lib/concepts/concept-team-runs");
  const Queue = await import("../src/lib/concepts/concept-team-queue");
  const { recomputeUserWindows } = await import("../src/lib/concepts/concept-dial-schedule");
  type Mod = import("../src/lib/concepts/concept-team-types").CodeTaskModule<unknown>;

  const TUE = dayOfIso("2026-11-10"), WED = TUE + 1;
  const date = (day: number) => berlinDateOfDay(day), at = (day: number, hour = 10) => new Date(date(day).getTime() + hour * HOUR);
  let seq = 0;
  /** The harness's two modules, and a question for a fact (one that names its subject). */
  async function build(tag: string) {
    const w = await world(prisma, tag, TUE, date);
    await prisma.appConfig.update({ where: { userId: w.userId }, data: { currentSemester: 3, language: "german" } });
    const stat = await w.module(STAT), ana = await w.module(ANA);
    const ask = async (m: typeof STAT, L: typeof stat, subject: string, factId: string) => (await prisma.conceptItem.create({
      data: { userId: w.userId, ...m, lectureId: L.lecture.id, conceptId: L.base.id, family: "reverse_cue", lane: "breadth", text: `Wie heißt der Kennwert Nr. ${++seq}?`,
        secret: JSON.stringify({ family: "reverse_cue", key: { label: subject, ownerId: factId, accept: [{ form: subject, origin: "key" }], pending: [] } }),
        targets: JSON.stringify({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `s${seq}`, status: "live" },
    })).id;
    const examOn = (m: typeof STAT, day: number) => prisma.exam.create({ data: { userId: w.userId, semester: m.semester, subjectMain: m.subjectMain, label: "Klausur", date: date(day) } });
    return { ...w, stat, ana, ask, examOn };
  }
  type Build = Awaited<ReturnType<typeof Q.buildPlanInput>>;
  const shape = (b: Build) => ({ budget: b.input.budget, done: b.input.minutesDone, cands: b.input.candidates.map((c) => `${c.key}|${c.kind}|${c.lane}|${c.hasItem}|${c.minutes}|${c.slack}`).sort(), taken: [...b.taken].sort() });
  const subjects = (b: Build) => [...new Set(b.input.candidates.map((c) => c.subjectMain))].sort();
  const viewOf = async (userId: string, now: Date) => (await Q.fetchDayPlan(userId, now)).view!;

  console.log("§4 off: nothing moves");
  const w = await build("sprint"), u = w.userId;
  const facts: { factId: string; itemId: string }[] = [];
  for (const name of ["Median", "Modus", "Quartil"]) { const f = await w.stat.fact(name, "T1"); facts.push({ factId: f.factId, itemId: await w.ask(STAT, w.stat, name, f.factId) }); }
  const t2 = await w.stat.fact("Schiefe", "T2"); await w.ask(STAT, w.stat, "Schiefe", t2.factId);
  const later = await w.stat.fact("Wölbung", "T1", { nextReviewDate: date(TUE + 4), ladderDueDate: date(TUE + 4) }); await w.ask(STAT, w.stat, "Wölbung", later.factId);
  const far = await w.stat.fact("Spannweite", "T1", { nextReviewDate: date(TUE + 12), ladderDueDate: date(TUE + 12) }); await w.ask(STAT, w.stat, "Spannweite", far.factId);
  const aFact = await w.ana.fact("Supremum", "T1"); await w.ask(ANA, w.ana, "Supremum", aFact.factId);
  const day0 = shape(await Q.buildPlanInput(u, at(TUE))), view0 = await viewOf(u, at(TUE));
  await T.setSprint(u, { ...STAT, on: true }, at(TUE, 1)); await T.setSprint(u, { ...STAT, on: false }, at(TUE, 2));
  const viewOff = await viewOf(u, at(TUE));
  check("switched on and off again his day is the same, and the view names no sprint", eq(shape(await Q.buildPlanInput(u, at(TUE))), day0) && !("sprints" in view0) && eq({ ...viewOff }, { ...view0 }));
  check("…and no scope without it", (await S.planScopeOf(u, TUE)).sprints === undefined && S.scopeTest(await S.planScopeOf(u, TUE)) === null);

  console.log("§5 waiting");
  const exam = await w.examOn(STAT, TUE + 60);
  const snap = await memorySnapshot(prisma, u);
  const switched = await T.setSprint(u, { ...STAT, on: true }, at(TUE, 3));
  check("the switch writes the setting alone: no memory row moves", switched.ok && switched.changed && (await memorySnapshot(prisma, u)) === snap);
  const waitDay = await Q.buildPlanInput(u, at(TUE)), waitView = await viewOf(u, at(TUE));
  check("60 days before the exam nothing of the module is planned, the other module is as before", eq(subjects(waitDay), [ANA.subjectMain]) && waitView.runden.every((r) => r.subjectMain !== STAT.subjectMain));
  check("the day names it with its start", eq(waitView.sprints, [{ key: SKEY, semester: 3, subjectMain: STAT.subjectMain, phase: "waits", examIso: isoOfDay(TUE + 60), startIso: isoOfDay(TUE + 30), daysLeft: 60 }]), waitView.sprints);
  const map = await T.readT1OnlySafely(u, at(TUE));
  const coreRow = await prisma.conceptMemory.findFirstOrThrow({ where: { userId: u, unitId: w.stat.kern.id } });
  check("every reader of the rest rule sees it rest, a core too; the flag is never stored", T.sprintWaitsOn(map, SKEY) && T.wholeRestOn(map, SKEY) && T.restsUnderT1Only(coreRow, map) && T.withoutResting([coreRow], map).length === 0 && !T.serializeT1Only(map)?.includes("sprintWaits"));
  check("it cannot be planned alone yet, and a Runde key of it names his normal day", (await S.planScopeOf(u, TUE, SKEY)).only === null && (await S.planScopeOfRunde(u, `${SKEY}#1@${isoOfDay(TUE)}`, TUE)).only === null
    && (await Q.buildPlanInput(u, at(TUE), { project: SKEY }).then(() => false, () => true)));
  check("the exam's window plans nothing of it", (await recomputeUserWindows(u, at(TUE)), (await prisma.conceptMemory.count({ where: { userId: u, subjectMain: STAT.subjectMain, windowDay: { not: null } } })) === 0));
  // long overdue and never asked: what the night parks in any other module
  const old = { phase: "new", reps: 0, lastReviewAt: null, lastForm: null, lastCorrect: null, ladderDueDate: date(TUE - 60), nextReviewDate: date(TUE - 60) };
  const debt = await w.stat.fact("Kovarianz", "T1", old); await w.ask(STAT, w.stat, "Kovarianz", debt.factId);
  const debtAna = await w.ana.fact("Infimum", "T1", old);
  await demoteChronicDebt(u, TUE, at(WED, 2));
  const sweepOf = async (id: string) => (await prisma.conceptMemory.findUniqueOrThrow({ where: { id } })).sweepOnly;
  check("the night parks nothing of it, and parks the same in the other module", !(await sweepOf(debt.rowId)) && (await sweepOf(debtAna.rowId)));

  console.log("§6 running");
  await prisma.exam.update({ where: { id: exam.id }, data: { date: date(TUE + 20) } });
  const runDay = await Q.buildPlanInput(u, at(TUE)), runView = await viewOf(u, at(TUE));
  check("20 days before: his normal day still holds nothing of it", eq(subjects(runDay), [ANA.subjectMain]) && runView.sprints?.[0].phase === "runs" && runView.sprints[0].daysLeft === 20);
  check("the exam strip keeps the exam and the module's Kern", runView.exams.some((e) => e.subjectMain === STAT.subjectMain && e.coverage.kernTotal === 1), runView.exams.map((e) => [e.subjectMain, e.coverage]));
  check("no row of it rests for the other readers", !T.restsUnderT1Only(coreRow, await T.readT1OnlySafely(u, at(TUE))));
  const own = await Q.buildPlanInput(u, at(TUE), { project: SKEY }), ownIds = new Set(own.input.candidates.map((c) => c.unitId));
  check("planned alone it is only itself: the due ones, the long overdue new one, and what is due within a week; nothing later", eq(subjects(own), [STAT.subjectMain]) && ownIds.has(debt.factId) && ownIds.has(t2.factId) && ownIds.has(later.factId) && !ownIds.has(far.factId));
  check("a step of its own size, whatever he has done", own.input.budget === 33 && own.input.minutesDone === 0);
  const sunday = await Q.buildPlanInput(u, at(TUE + 5), { project: SKEY });
  check("his free Sunday is no day off for it", sunday.input.budget === 33 && sunday.input.candidates.length > 0 && (await Q.buildPlanInput(u, at(TUE + 5))).input.budget === 0);
  const first = (await Q.fetchDayPlan(u, at(TUE), { view: false, project: SKEY }));
  await prisma.concept.update({ where: { id: w.stat.kern.id }, data: { depth: 1, depthPasses: 1, depthLastPassAt: date(TUE - 10), depthLastDeepAt: date(TUE - 10) } });
  const kernNow = (await Q.buildPlanInput(u, at(TUE), { project: SKEY })).input.candidates.filter((c) => c.unitId === w.stat.kern.id), kernNight = (await Q.buildPlanInput(u, at(TUE), { day: WED, project: SKEY })).input.candidates.filter((c) => c.unitId === w.stat.kern.id);
  check("a due Kern whose deep question is not written yet is asked its core today; the night still plans the deep one", eq(kernNow.map((c) => [c.kind, c.depth]), [["core_recall", null]]) && kernNight.length === 1 && kernNight[0].depth !== null, { kernNow, kernNight });
  const anaKeys = (await Q.fetchDayPlan(u, at(TUE), { view: false })).rounds.map((r) => r.key);
  const key = first.rounds[0].key;
  const runde = await R.startRunde(u, key, at(TUE, 11));
  check("its Runde starts by its key alone", !!runde && key.startsWith(`${SKEY}#`) && runde.items.length > 0, key);
  const served = runde!.items.map((i) => i.id);
  await prisma.conceptAttempt.createMany({ data: served.map((itemId, j) => ({ userId: u, itemId, rundeId: runde!.id, studyDay: TUE, clientAttemptId: `s-${j}`, submittedAt: at(TUE, 11), status: "graded", verdict: "correct", answerMs: 60 * 60_000 })) });
  await prisma.conceptRunde.update({ where: { id: runde!.id }, data: { queue: "[]" } });
  const runs0 = await prisma.conceptRun.count({ where: { userId: u } });
  const more = await w.stat.fact("Varianzanalyse", "T1"); await w.ask(STAT, w.stat, "Varianzanalyse", more.factId);
  const ended = await R.endRunde(u, runde!.id, at(TUE, 12)), next = ended?.summary?.next ?? null;
  check("the finished Runde offers the sprint's next one, never one of his day", !!next && next.key.startsWith(`${SKEY}#`) && next.key !== key && next.moduleName === STAT.subjectMain, ended?.summary);
  check("hours in the sprint are no minute of his day and never end it (no early night)", (await A.minutesDoneToday(u, at(TUE, 12), S.modulesApart(await S.planScopeOf(u, TUE)))) === 0 && (await viewOf(u, at(TUE, 12))).doneMin === 0
    && (await prisma.conceptRun.count({ where: { userId: u, kind: { not: "sprint" } } })) === runs0 && eq((await Q.fetchDayPlan(u, at(TUE, 12), { view: false })).rounds.map((r) => r.key), anaKeys));
  const after = await Q.buildPlanInput(u, at(TUE, 12), { project: SKEY });
  const answered = new Set((await prisma.conceptItem.findMany({ where: { id: { in: served } } })).map((i) => (JSON.parse(i.targets) as { primary: { id: string } }).primary.id));
  const again = after.input.candidates.filter((c) => answered.has(c.unitId ?? ""));
  check("what he settled today does not come again today; the new fact he got right only once does, to be learned", answered.has(debt.factId) && eq(again.map((c) => [c.unitId, c.kind]), [[debt.factId, "relearn"]]) && facts.every((f) => answered.has(f.factId)) && after.input.budget === 33, again);

  console.log("§7 the section, the Bibliothek, the pause");
  const sd = (await SD.fetchSprintDays(u, at(TUE, 12))).sprints;
  check("the section: the next Runde, one at a time, with today's minutes and what is done", sd.length === 1 && sd[0].runden.length === 1 && sd[0].runden[0].state === "planned" && sd[0].runden[0].key !== key && sd[0].doneRunden === 1 && sd[0].doneMin === served.length * 60, sd);
  const t1Rows = await prisma.conceptMemory.count({ where: { userId: u, subjectMain: STAT.subjectMain, OR: [{ unitKind: "core" }, { tier: "T1" }] } });
  check("the essentials: the Kern core and every T1, whenever due; the one never asked is what is left", sd[0].points.total === t1Rows && sd[0].points.begun === t1Rows - 1 && sd[0].newPerDay === 1 && sd[0].kern.total === 1 && sd[0].kern.applied === 0, { ...sd[0], t1Rows });
  const second = await R.startRunde(u, sd[0].runden[0].key, at(TUE, 13));
  const sd2 = (await SD.fetchSprintDays(u, at(TUE, 13))).sprints[0];
  check("a Runde left open is what the section offers, not a new one", !!second && eq(sd2.runden.map((r) => [r.state, r.rundeId]), [["active", second.id]]));
  const lib = await Lib.fetchLibrarySummary(u, at(TUE)), cardOf = (s: string) => lib.modules.find((m) => m.subjectMain === s);
  check("the Bibliothek carries its phase, and no other module any", cardOf(STAT.subjectMain)?.sprint?.phase === "runs" && cardOf(STAT.subjectMain)?.sprint?.examIso === isoOfDay(TUE + 20) && !("sprint" in (cardOf(ANA.subjectMain) ?? {})));
  await T.setPaused(u, { ...STAT, on: true }, at(TUE, 14));
  const paused = await Lib.fetchLibrarySummary(u, at(TUE, 14));
  check("the pause wins: no sprint, all of it rests, the card says the sprint stands still", (await SD.fetchSprintDays(u, at(TUE, 14))).sprints.length === 0 && !("sprints" in (await viewOf(u, at(TUE, 14))))
    && eq(subjects(await Q.buildPlanInput(u, at(TUE, 14))), [ANA.subjectMain]) && paused.modules.find((m) => m.subjectMain === STAT.subjectMain)?.sprint?.phase === "none");
  await T.setPaused(u, { ...STAT, on: false }, at(TUE, 15));
  await T.setSprint(u, { ...ANA, on: true }, at(TUE, 15));
  const both = (await viewOf(u, at(TUE, 15))).sprints ?? [];
  check("two modules at once, the one without a date last and running at once; his normal day is then empty", eq(both.map((s) => [s.subjectMain, s.phase, s.daysLeft]), [[STAT.subjectMain, "runs", 20], [ANA.subjectMain, "runs", null]])
    && (await Q.buildPlanInput(u, at(TUE, 15))).input.candidates.length === 0 && (await SD.fetchSprintDays(u, at(TUE, 15))).sprints.length === 2);
  await T.setSprint(u, { ...ANA, on: false }, at(TUE, 16));
  const other = await build("sprint-other");
  check("another account sees none of it", (await S.readSprintModules(other.userId, TUE)).size === 0 && (await SD.fetchSprintDays(other.userId, at(TUE))).sprints.length === 0);

  console.log("§8 the night");
  const openS = await w.stat.fact("Standardfehler", "T1", { nextReviewDate: date(WED), ladderDueDate: date(WED) }), openA = await w.ana.fact("Ableitung", "T1", { nextReviewDate: date(WED), ladderDueDate: date(WED) });
  const night = await runs.ensureNightRun(u, isoOfDay(WED), at(WED, 2), at(TUE, 22));
  const task = await prisma.conceptTask.findFirstOrThrow({ where: { runId: night.id, key: "plan_night" } }), run = (await runs.readRun(night.id))!;
  const out = await (Night.planNightModule as Mod).run({ userId: u, language: run.language, now: at(TUE, 22), run, served: null, taskId: task.id, warn: () => {} } as never, (await Queue.readTask(task.id))!);
  const quick = out.followUps.filter((t) => t.role === "author_quick").flatMap((t) => (t.input as { factIds?: string[] }).factIds ?? []);
  check("it writes the sprint's missing questions before his day's, and says it planned for one", quick.includes(openS.factId) && quick.includes(openA.factId) && quick.indexOf(openS.factId) < quick.indexOf(openA.factId) && out.commits?.sprints === 1, { quick, commits: out.commits });
  await prisma.exam.update({ where: { id: exam.id }, data: { date: date(WED + 30) } });
  check("the night before it starts plans it as running tomorrow, while today it still waits", (await S.planScopeOf(u, WED, SKEY)).only !== null && (await S.planScopeOf(u, TUE, SKEY)).only === null
    && (await Q.fetchDayPlan(u, at(TUE, 22), { day: WED, view: false, project: SKEY })).plan.planned.length > 0);

  console.log("§9 the writer and the route");
  const entry = async () => T.parseT1Only((await prisma.appConfig.findUniqueOrThrow({ where: { userId: u } })).conceptT1Only).get(SKEY);
  const same = await T.setSprint(u, { ...STAT, on: true }, at(WED)), off = await T.setSprint(u, { ...STAT, on: false }, at(WED));
  check("on again writes nothing; off keeps its instant, which shields the rows from the parking", same.ok && !same.changed && off.ok && off.changed && (await entry())?.sprint === false
    && T.t1OnlyShieldSince(coreRow, await T.readT1Only(u))?.getTime() === at(WED).getTime(), await entry());
  check("the body: a module and a boolean", eq(T.parseSprintRequest({ ...STAT, sprint: true }), { semester: 3, subjectMain: STAT.subjectMain, on: true }) && T.parseSprintRequest({ ...STAT, sprint: "ja" }) === null && T.parseSprintRequest({ semester: 3, sprint: true }) === null);
  const route = fs.readFileSync("src/app/api/concepts/scope/route.ts", "utf8"), get = fs.readFileSync("src/app/api/concepts/sprints/route.ts", "utf8");
  check("the route: an „on“ restores the parked rows before the windows are planned; the reply names the switch", /if \(sprint\.on\) catching = \[sprint\];\s*res = await setSprint\(/.test(route) && route.includes("{ ok: true, sprint: res.on, restored }")
    && route.indexOf("restoreParked(g.userId") < route.indexOf("recomputeUserWindows(g.userId"));
  check("the section's route asks for the session, the grant and the engine, and writes nothing", ["status: 401", "status: 403", "status: 409"].every((s) => get.includes(s)) && !get.includes("export async function POST"));
}

async function screens() {
  console.log("§10 the screens");
  const { ConceptSprints, sprintProgress, sprintTeamLine } = await import("../src/components/concepts/ConceptSprints");
  const { T1OnlySwitch, sprintNote } = await import("../src/components/concepts/ConceptScopeSwitch");
  const noop = () => {};
  const runs = { key: SKEY, semester: 3, subjectMain: STAT.subjectMain, phase: "runs" as const, examIso: "2027-02-10", startIso: "2027-01-11", daysLeft: 12 };
  const waits = { ...runs, key: AKEY, subjectMain: ANA.subjectMain, phase: "waits" as const, daysLeft: 60 };
  const runde = { key: `${SKEY}#2@2027-01-29`, rundeId: null, moduleCode: "M5", moduleName: STAT.subjectMain, semester: 3, subjectMain: STAT.subjectMain, estMin: 11, state: "planned" as const, progress: null, examWindow: false, examFormat: false,
    counts: { quick: 9, deep: 1, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 }, topics: ["Streuungsmaße"] };
  const day = { key: SKEY, runden: [runde], doneRunden: 3, doneMin: 34, grading: 0, writing: 0, later: 1, points: { begun: 120, total: 340 }, kern: { explained: 14, contrasted: 8, applied: 5, total: 20 }, newPerDay: 19 };
  const html = (x: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(ConceptSprints, { rows: [runs, waits], days: [day], failed: false, onRetry: noop, leads: true, de: true, onStart: noop, onResume: noop, ...x } as never));
  const h = html();
  check("the card: module, days to the exam, the next Runde with its lecture, one primary button", h.includes("Statistik II") && h.includes("Klausur in 12 Tagen") && h.includes("Streuungsmaße") && (h.match(/Runde starten/g) ?? []).length === 1 && h.includes("btn-primary") && !html({ leads: false }).includes("btn-primary"));
  check("…what is done and what is left, with the pace", eq(sprintProgress(day, true), ["Heute: 34 Min · 3 Runden fertig", "Das Wichtigste: 120 von 340 Punkten schon abgefragt — mit etwa 19 neuen am Tag kommt bis zur Klausur alles einmal dran", "Kernkonzepte: 14 von 20 erklärt · 8 abgegrenzt · 5 im Fall angewendet"]), sprintProgress(day, true));
  check("a waiting one is a line with its start, no button", h.includes("Klausur-Sprint ab 11.01., 30 Tage vor der Klausur") && !html({ rows: [waits], days: null }).includes("<button"));
  check("nothing left: said plainly, or that questions come overnight", html({ days: [{ ...day, runden: [], later: 0 }] }).includes("Für heute ist nichts mehr offen.") && html({ days: [{ ...day, runden: [] }] }).includes("über Nacht geschrieben"));
  const busy = html({ days: [{ ...day, runden: [], grading: 3, writing: 7 }] });
  check("while the team works the card says at what, and that the next Runde comes by itself — not „nothing left“, not „overnight“", busy.includes("Dein Team bewertet noch 3 Antworten von dir und schreibt gerade 7 neue Fragen zum Verstehen.") && busy.includes("Die nächste Runde erscheint hier, sobald sie bereit ist.")
    && busy.includes('role="status"') && !busy.includes("über Nacht") && !busy.includes("nichts mehr offen") && !h.includes("Dein Team"));
  check("…one of a kind, one alone, English, and beside a Runde he can start", sprintTeamLine({ grading: 1, writing: 0 }, true) === "Dein Team bewertet noch 1 Antwort von dir." && sprintTeamLine({ grading: 0, writing: 1 }, true) === "Dein Team schreibt gerade 1 neue Frage zum Verstehen."
    && sprintTeamLine({ grading: 0, writing: 0 }, true) === null && sprintTeamLine({ grading: 2, writing: 1 }, false) === "Your team is still grading 2 of your answers and is writing 1 new question that tests understanding." && html({ days: [{ ...day, writing: 2 }] }).includes("Runde starten"));
  check("not read yet, and a failed read with its way out", html({ days: null }).includes("Einen Moment…") && html({ days: null, failed: true }).includes("Erneut versuchen"));
  const en = html({ de: false, days: [{ ...day, runden: [] }] });
  check("English copy", en.includes("Exam in 12 days") && en.includes("exam sprint from 11 Jan") && en.includes("written overnight") && !/Klausur|Runde/.test(en), en);
  check("the switch's line: when it starts, that it runs, no date, a pause, no exam ahead", sprintNote(waits, false, true) === "Startet am 11.01. (Klausur am 10.02.)." && sprintNote(runs, false, true).startsWith("Läuft — Klausur am 10.02.") && sprintNote({ ...runs, examIso: null }, false, true).includes("kein Klausurtermin eingetragen")
    && sprintNote({ ...runs, phase: "none" }, true, true).includes("pausiert") && sprintNote({ ...runs, phase: "none" }, false, true).includes("keine Klausur mehr offen"));
  const sw = renderToStaticMarkup(createElement(T1OnlySwitch, { kind: "sprint", on: true, busy: false, onChange: noop, de: true, base: "b", note: "Startet am 11.01." }));
  check("the switch reads on and carries that line", sw.includes('aria-checked="true"') && sw.includes('data-tap="sprint-only"') && sw.includes("Startet am 11.01."));
  const desk = fs.readFileSync("src/components/concepts/ConceptDesk.tsx", "utf8");
  check("„Heute“ shows the section only while the day names a sprint, above the day's own Runden", desk.indexOf("{day?.sprints && (") > 0 && desk.indexOf("{day?.sprints && (") < desk.indexOf("<ConceptDayPlan"));
}

async function main() {
  await pure();
  await withDb(database);
  await screens();
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nall concept-sprint checks passed");
}
main().catch((err) => { console.error(err); process.exit(1); });
