// @suite conceptplandb
/**
 * Konzept-Lernen team engine P8 — the minute planner on a database (`concept-plan-queries.ts`,
 * `concept-plan-load.ts`, `concept-plan-candidates.ts`), run with `npm run test:conceptplandb`
 * (book §9.4). DB-backed like tests/test-concept-store.ts (throwaway SQLite via `prisma db push`,
 * no dotenv, no Turso, no model call); every instant is passed in. Statistics only.
 *
 * Pins the planner input on a database (a Mirrors row left out of the team note, orchestrator note
 * 6): `src/lib/concepts/concept-plan-queries.ts › buildPlanInput` ↔ `src/lib/concepts/concept-minutes.ts
 * › PlanInput` — what is due, as which kind and lane, with which item or need. The expectations are
 * written from the simulation's rules (`scripts/concept-semester-sim.ts › runTeam`, whose daily
 * candidates `› CandidateProbe` shows; conceptsim pins those). This suite does not run the sim: a
 * change to its candidate rules is ported by hand to `concept-plan-candidates.ts › planInputFor`.
 *
 * §1 candidates · §2 plan, Runden, dropped view, intake debt · §3 today's Runden · §4 depth lane,
 * Kern intake, window, sweeps, exam row · §5 planRoundItems · §6 forecast · §7 off days, mock,
 * integration · §8 with the Runde store.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const MIN = 60_000;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-plan-db-test-"));
  const dbUrl = `file:${path.join(dir, "plan.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    // [owner, 2026-10-20] graph off in the app; pinned as when on (its integration items)
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const Q = await import("../src/lib/concepts/concept-plan-queries");
    const L = await import("../src/lib/concepts/concept-plan-load");
    const C = await import("../src/lib/concepts/concept-plan-candidates");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    type Build = Awaited<ReturnType<typeof Q.buildPlanInput>>;

    const TUE = dayOfIso("2026-11-10"), SAT = TUE + 4, SUN = TUE + 5;
    const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 60 * MIN);
    const date = (day: number) => berlinDateOfDay(day);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const KEY = (n: number, day = TUE) => `3|Statistik II#${n}@${isoOfDay(day)}`;
    let seq = 0;
    /** A memory row still waiting for its intake. */
    const NEW = { phase: "new", stability: 1, reps: 0, lastReviewAt: null, lastForm: null, lastCorrect: null };

    /** One account with a lecture of M5 (Mon–Fri 60, Saturday 45, Sunday off unless `week` says otherwise). */
    async function world(tag: string, week = [60, 60, 60, 60, 60, 45, 0]) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      await prisma.appConfig.create({ data: { userId: user.id, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: week }) } });
      const lecture = await prisma.conceptLecture.create({ data: { userId: user.id, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", createdAt: at(TUE - 14) } });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId: user.id, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
      });
      const base = await concept("Varianz");
      /** A verified T1 definition fact of `base` with its memory row (default: in review, due today). */
      const fact = async (subject: string, mem: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
        const f = await prisma.conceptFact.create({ data: { userId: user.id, conceptId: base.id, lectureId: lecture.id, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition",
          tier: "T1", subject, text: `${subject} ist ein Streuungsmaß.`, anchor: `${subject} ist ein Streuungsmaß`, page: 3, status: "verified", ...extra } });
        await row("fact", f.id, base.id, mem);
        return f.id;
      };
      const row = (unitKind: string, unitId: string, conceptId: string, data: Record<string, unknown> = {}) => prisma.conceptMemory.create({
        data: { userId: user.id, conceptId, lectureId: lecture.id, ...MOD, unitKind, unitId, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: at(TUE - 10),
          lastForm: "reverse", lastCorrect: true, ladderDueDate: date(TUE), nextReviewDate: date(TUE), ...data },
      });
      const item = (conceptId: string, family: string, targets: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId: user.id, ...MOD, lectureId: lecture.id, conceptId, family, lane: family === "deep" ? "depth" : "breadth", text: "Welches Maß beschreibt die mittlere quadrierte Abweichung?",
          secret: "{}", targets: JSON.stringify(targets), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      const cue = (factId: string, extra: Record<string, unknown> = {}) => item(base.id, "reverse_cue", { facts: [factId], primary: { kind: "fact", id: factId } }, extra);
      return { userId: user.id, lecture, base, concept, fact, row, item, cue };
    }
    const slotOf = (b: Build, unitId: string) => [...b.slots.values()].find((s) => s.item.unitId === unitId);
    const candidateIds = (b: Build) => new Set(b.input.candidates.map((c) => c.unitId));

    console.log("§1 candidates");
    const w = await world("base");
    const due = await w.fact("Varianz");
    const dueItem = await w.cue(due);
    const noItem = await w.fact("Spannweite");
    const later = await w.fact("Standardabweichung", { ladderDueDate: date(TUE + 3), nextReviewDate: date(TUE + 3) });
    await w.cue(later);
    const muted = await w.fact("Quartilsabstand", { muted: true });
    await w.cue(muted);
    const fresh = await w.fact("Interquartilbereich", NEW);
    await w.cue(fresh);
    const other = await world("other");
    const foreign = await other.fact("Median");
    await other.cue(foreign);
    const b1 = await Q.buildPlanInput(w.userId, at(TUE));
    const ids1 = candidateIds(b1);
    check("a due review, a due intake and a due unit without an item are candidates", ids1.has(due) && ids1.has(fresh) && ids1.has(noItem));
    check("not yet due, muted and another account's units are not", !ids1.has(later) && !ids1.has(muted) && !ids1.has(foreign) && b1.input.candidates.length === 3);
    const sDue = slotOf(b1, due), sNo = slotOf(b1, noItem), sFresh = slotOf(b1, fresh);
    check("a review: kind review, breadth, its live reverse cue is the item, T1, due today", sDue?.item.kind === "review" && sDue.item.lane === "breadth" && sDue.itemId === dueItem.id
      && sDue.item.hasItem && sDue.item.tier === "T1" && sDue.item.dueDay === TUE && sDue.item.moduleCode === "M5" && sDue.item.lectureOrder === 1);
    check("a unit without an item: hasItem false and a quick need for its fact", sNo?.item.hasItem === false && sNo.itemId === null && sNo.need?.kind === "quick"
      && JSON.stringify((sNo.need as { factIds: string[] }).factIds) === JSON.stringify([noItem]));
    check("a new T1 fact: kind intake, its intake day, criterion 2", sFresh?.item.kind === "intake" && sFresh.item.intakeDay === TUE && sFresh.criterion === 2);
    check("minutes follow the prior: a review costs its estimate × (2 − recall), an intake its prior",
      Math.abs((sFresh?.item.minutes ?? 0) - 0.9) < 1e-9 && (sDue?.item.minutes ?? 0) > 0.25 && (sDue?.item.minutes ?? 1) < 0.5, `${sDue?.item.minutes}`);
    check("first Runde of the day, nothing done, today's budget (Tuesday 60)", b1.input.firstRunde && b1.input.minutesDone === 0 && b1.input.budget === 60 && b1.input.today === TUE);

    console.log("§2 plan and Runden");
    const d1 = await Q.fetchDayPlan(w.userId, at(TUE));
    check("one Runde of M5, keyed <semester>|<subject>#1@<day>", d1.rounds.length === 1 && d1.rounds[0].key === KEY(1));
    check("first Runde: the unit whose item is still being written drops as no_item",
      d1.plan.dropped.some((x) => x.key.endsWith(noItem) && x.reason === "no_item") && !d1.rounds[0].items.some((i) => i.unitId === noItem));
    const v1 = d1.view!;
    check("the day view: budget 60, a study day, the planned Runde, the no_item line", v1.budgetMin === 60 && v1.studyDay && v1.offReason === null && v1.runden.length === 1
      && v1.runden[0].state === "planned" && v1.runden[0].counts.quick === 2 && v1.dropped.some((d) => d.what === "no_item" && d.count === 1 && d.moduleCode === "M5"));
    check("mix per module and the lanes add up to the plan", v1.mix.length === 1 && v1.mix[0].moduleCode === "M5" && v1.lanes.breadth.used === Math.round(d1.plan.lanes.breadth.used)
      && v1.plannedMin === Math.round(d1.plan.planned.reduce((s, i) => s + i.minutes, 0)));
    check("nothing pending, no results, no mock, no proposal, taps empty", v1.pendingGrades === 0 && v1.ungradedCount === 0 && v1.results.length === 0 && v1.mock === null
      && v1.proposals.length === 0 && v1.taps.figures.length === 0 && v1.building.length === 0);
    const tomorrow = await Q.buildPlanInput(w.userId, at(TUE), { day: TUE + 1 });
    check("tomorrow's input (the night): not a first Runde, nothing done, today's due units still due", !tomorrow.input.firstRunde && tomorrow.input.minutesDone === 0
      && tomorrow.input.today === TUE + 1 && candidateIds(tomorrow).has(due) && !candidateIds(tomorrow).has(later));

    // a short Tuesday: reviews beyond the budget are left out as T1 reviews, never silently
    const tight = await world("tight", [3, 3, 3, 3, 3, 3, 0]);
    const N = 80;
    for (let i = 0; i < N; i++) await tight.cue(await tight.fact(`Kennwert ${i}`));
    const d2 = await Q.fetchDayPlan(tight.userId, at(TUE));
    const planned = d2.plan.planned.length, droppedT1 = d2.view!.dropped.find((d) => d.what === "reviews_t1");
    check("3 minutes: some reviews planned, the rest listed as T1 reviews with minutes", planned > 0 && planned < N && droppedT1?.count === N - planned && (droppedT1?.minutes ?? 0) > 0,
      `${planned} planned, ${JSON.stringify(droppedT1)}`);
    check("conservation: every candidate planned or dropped exactly once", planned + d2.plan.dropped.length === N);
    const proposal = d2.view!.proposals[0];
    check("an overloaded week proposes „+15 Min/Tag“ from its first overloaded day", d2.view!.proposals.length === 1 && proposal.minutesDelta === 15
      && proposal.label === "+15 Min/Tag" && proposal.from > isoOfDay(TUE) && proposal.from <= isoOfDay(TUE + 7) && d2.view!.budgetMin === 3, JSON.stringify(d2.view!.proposals));

    // the intake cap: 40 a day, the rest is intake debt per module
    const flood = await world("flood", [120, 120, 120, 120, 120, 120, 60]);
    for (let i = 0; i < 44; i++) await flood.cue(await flood.fact(`Neuer Kennwert ${i}`, NEW));
    const d3 = await Q.fetchDayPlan(flood.userId, at(TUE));
    check("44 new facts: 40 introduced, 4 left as intake debt of M5", d3.view!.intake.newToday === 40 && d3.view!.intake.cap === 40
      && d3.view!.intake.debt.length === 1 && d3.view!.intake.debt[0].moduleCode === "M5" && d3.view!.intake.debt[0].count === 4, JSON.stringify(d3.view!.intake));
    check("…and the four read as dropped intake", d3.plan.dropped.filter((x) => x.reason === "intake_cap").length === 4 && d3.view!.dropped.some((d) => d.what === "intake" && d.count === 4));

    console.log("§3 today's Runden");
    const r = await world("runde");
    const inRunde = await r.fact("Varianz");
    const inRundeItem = await r.cue(inRunde);
    const free = await r.fact("Standardabweichung");
    await r.cue(free);
    const learning = await r.fact("Variationskoeffizient", { phase: "learning", stability: 1, reps: 0, lastForm: "reverse", ladderDueDate: date(TUE + 1), nextReviewDate: date(TUE + 1) });
    const learningItem = await r.cue(learning);
    const pending = await r.fact("Spannweite");
    const pendingItem = await r.item(r.base.id, "forward_cue", { facts: [pending], primary: { kind: "fact", id: pending } });
    const runde = await prisma.conceptRunde.create({ data: { userId: r.userId, key: KEY(1), ...{ semester: 3, subjectMain: "Statistik II" }, studyDay: TUE, status: "open",
      items: JSON.stringify([{ itemId: learningItem.id, unitKind: "fact", unitId: learning, planKind: "intake", criterion: 2 }, { itemId: pendingItem.id, unitKind: "fact", unitId: pending, planKind: "review", criterion: 1 },
        { itemId: inRundeItem.id, unitKind: "fact", unitId: inRunde, planKind: "review", criterion: 1 }]),
      queue: JSON.stringify([inRundeItem.id]), startedAt: at(TUE, 9) } });
    const attempt = (itemId: string, status: string, verdict: string | null, ms: number) => prisma.conceptAttempt.create({
      data: { userId: r.userId, itemId, clientAttemptId: `c${++seq}`, rundeId: runde.id, studyDay: TUE, status, verdict, answerMs: ms, grader: status === "pending" ? "micro" : "code", submittedAt: at(TUE, 9) },
    });
    await attempt(learningItem.id, "graded", "correct", 30_000);
    await attempt(pendingItem.id, "pending", null, 90_000);
    const b4 = await Q.buildPlanInput(r.userId, at(TUE));
    const ids4 = candidateIds(b4);
    check("the unit still queued in the open Runde is held; the free one is planned", !ids4.has(inRunde) && ids4.has(free));
    check("a unit answered today with its criterion open (1 of 2) comes back as mandatory relearn", slotOf(b4, learning)?.item.kind === "relearn");
    check("a unit whose answer is still being graded is held", !ids4.has(pending));
    check("minutes done = 2 min answered + the queued item's estimate; no longer the first Runde; the intake counted",
      !b4.input.firstRunde && b4.input.minutesDone > 2 && b4.input.minutesDone < 3 && b4.input.introducedToday === 1, `${b4.input.minutesDone}`);
    const d4 = await Q.fetchDayPlan(r.userId, at(TUE));
    check("the new Runde skips the taken key (#2), the open one leads the view as active", d4.rounds[0]?.key === KEY(2) && d4.view!.runden[0].state === "active"
      && d4.view!.runden[0].rundeId === runde.id && d4.view!.runden[0].progress?.done === 2 && d4.view!.runden[0].progress?.firstTry === 1 && d4.view!.runden[1].key === KEY(2));
    check("the day view counts the pending grade and today's 2 done minutes", d4.view!.pendingGrades === 1 && d4.view!.doneMin === 2);
    check("[owner, 2026-10-24] the started Runde carries its place in today's start order, a planned one none; both name their lecture",
      d4.view!.runden[0].started === 0 && d4.view!.runden[1].started === undefined
      && JSON.stringify(d4.view!.runden.map((x) => x.topics)) === JSON.stringify([["Streuungsmaße"], ["Streuungsmaße"]]), JSON.stringify(d4.view!.runden.map((x) => [x.started, x.topics])));
    // a Runde of the module started at 08:00 and finished, before the open one (09:00): the order he started them, not the view's
    await prisma.conceptRunde.create({ data: { userId: r.userId, key: KEY(5), semester: 3, subjectMain: "Statistik II", studyDay: TUE, status: "done", startedAt: at(TUE, 8) } });
    const two = (await Q.fetchDayPlan(r.userId, at(TUE))).view!;
    check("…two started: the view still lists active, planned, done; `started` counts the start order (done 0, open 1), a planned one none",
      JSON.stringify(two.runden.map((x) => [x.state, x.started ?? null])) === JSON.stringify([["active", 1], ["planned", null], ["done", 0]]),
      JSON.stringify(two.runden.map((x) => [x.key, x.state, x.started])));

    // [2026-12-30] the same Runde, open: 3 items; done: the answer still in work leaves the first tries (it read as a miss) — a chain
    // whose first step was right and whose second is in work stays the hit it is (never „2/1“)
    const progressNow = async () => (await Q.fetchDayPlan(r.userId, at(TUE))).view!.runden.find((x) => x.rundeId === runde.id)?.progress;
    const whileOpen = await progressNow();
    await prisma.conceptRunde.update({ where: { id: runde.id }, data: { status: "done" } });
    const whenDone = await progressNow();
    await attempt(learningItem.id, "pending", null, 0);
    const chained = await progressNow();
    check("first tries of a done Runde: an answer still being graded is no miss, a hit stays one", whileOpen?.total === 3 && whenDone?.total === 2 && whenDone.firstTry === 1
      && chained?.total === 2 && chained.firstTry === 1, JSON.stringify([whileOpen, whenDone, chained]));

    console.log("§4 depth lane, Kern intake, exam window, sweeps, the exam row");
    const k = await world("kern");
    const kern = await k.concept("Standardfehler", { kern: true, cardKind: "Theory", depth: 2, depthPasses: 0, depthLastPassAt: date(TUE - 7), depthLastDeepAt: date(TUE - 7) });
    await k.row("core", kern.id, kern.id, { ladderDueDate: date(TUE + 9), nextReviewDate: date(TUE + 9) });
    const deep = await k.item(kern.id, "deep", { cores: [kern.id], primary: { kind: "core", id: kern.id } }, { depth: 2, form: "contrast" });
    const young = await k.concept("Konfidenzintervall", { kern: true, cardKind: "Theory", depth: 2, depthPasses: 0, depthLastPassAt: date(TUE - 1), depthLastDeepAt: date(TUE - 1) });
    await k.row("core", young.id, young.id, { ladderDueDate: date(TUE + 9), nextReviewDate: date(TUE + 9) });
    const newKern = await k.concept("Stichprobenverteilung", { kern: true, cardKind: "Theory" });
    await k.row("core", newKern.id, newKern.id, NEW);
    await k.item(newKern.id, "forward_cue", { cores: [newKern.id], primary: { kind: "core", id: newKern.id } }, { form: "core" });
    const b5 = await Q.buildPlanInput(k.userId, at(TUE));
    const sDeep = slotOf(b5, kern.id), sNew = slotOf(b5, newKern.id);
    check("a Kern at depth 2, last deep item 5 study days back: deep at depth 2, depth lane, its live item", sDeep?.item.kind === "deep" && sDeep.item.lane === "depth"
      && sDeep.item.depth === 2 && sDeep.item.form === "contrast" && sDeep.itemId === deep.id && sDeep.item.kern && sDeep.item.slack !== null);
    check("a Kern whose last deep item was yesterday waits for its gap (no candidate)", !candidateIds(b5).has(young.id));
    check("a new Kern core: intake in its core form, by its core recall item, criterion 2", sNew?.item.kind === "intake" && sNew.item.form === "core" && sNew.item.hasItem && sNew.criterion === 2);
    const d5 = await Q.fetchDayPlan(k.userId, at(TUE));
    check("the Kern intake is mandatory and planned", d5.plan.planned.some((i) => i.unitId === newKern.id && i.mandatory));

    const x = await world("exam");
    const E = TUE + 6;
    await prisma.exam.create({ data: { userId: x.userId, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: date(E) } });
    const win = await x.fact("Varianz", { windowDay: date(TUE), nextReviewDate: date(TUE) });
    await x.cue(win);
    const sweep = await x.fact("Spannweite", { tier: "T2", sweepOnly: true, ladderDueDate: date(TUE - 20), nextReviewDate: null });
    await x.cue(sweep);
    const b6 = await Q.buildPlanInput(x.userId, at(TUE));
    const sWin = slotOf(b6, win);
    check("an unconsumed window day: kind window, the exam 6 days away", sWin?.item.kind === "window" && sWin.item.examInDays === 6);
    check("a demoted sweep-only unit without a sweep day is no candidate", !candidateIds(b6).has(sweep));
    const d6 = await Q.fetchDayPlan(x.userId, at(TUE));
    const row = d6.view!.exams[0];
    check("the exam row: freeze phase, 6 days, projection and readiness, profile missing, no mock", d6.view!.exams.length === 1 && row.phase === "freeze" && row.daysUntil === 6
      && row.date === isoOfDay(E) && row.projection !== null && row.projection.estimate && row.readiness !== null && row.profile === "missing" && row.mock.state === "none"
      && row.coverage.t1Total === 1 && row.moduleCode === "M5", JSON.stringify(row));
    check("the demoted T2 unit is listed as a sweep-only line of VL 1", d6.view!.sweepOnly.length === 1 && d6.view!.sweepOnly[0].lectureNo === 1 && d6.view!.sweepOnly[0].count === 1
      && d6.view!.sweepOnly[0].tier === "T2");
    const dmw = await world("demote");
    await dmw.fact("Spannweite", { tier: "T2", sweepOnly: true, ladderDueDate: date(TUE - 20), nextReviewDate: null, updatedAt: at(TUE - 20) });
    await dmw.fact("Quartilsabstand", { sweepOnly: true, ladderDueDate: date(TUE - 12), nextReviewDate: null, updatedAt: at(TUE - 2) });
    await dmw.fact("Interquartilbereich", { tier: "T2", sweepOnly: true, ladderDueDate: null, nextReviewDate: null, updatedAt: at(TUE - 1) });
    const dv = (await Q.fetchDayPlan(dmw.userId, at(TUE))).view!;
    check("sweep-only lines per tier (a demoted T1 fact named apart, erratum 7), the demotions of the last 7 days per tier for the footer; a unit born sweep-only is neither",
      JSON.stringify(dv.sweepOnly.map((l) => [l.lectureNo, l.tier, l.count])) === JSON.stringify([[1, "T1", 1], [1, "T2", 1]]) && dv.demotedRecent.t1 === 1 && dv.demotedRecent.t2 === 0,
      JSON.stringify([dv.sweepOnly, dv.demotedRecent]));
    const onE = await Q.fetchDayPlan(x.userId, at(E)), rowE = onE.view!.exams[0];
    check("the exam day: budget 0, reason exam, nothing planned, the Klausur listed with 0 days to go", onE.view!.offReason === "exam" && onE.view!.budgetMin === 0
      && onE.plan.planned.length === 0 && rowE?.daysUntil === 0 && rowE.phase === "examDay", JSON.stringify(rowE));
    check("…the day after, no row", (await Q.fetchDayPlan(x.userId, at(E + 1))).view!.exams.length === 0);

    const sw = await world("sweep");
    await prisma.exam.create({ data: { userId: sw.userId, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: date(TUE + 15) } });
    const inWindow = await sw.fact("Kovarianz", { tier: "T2", sweepOnly: true, nextReviewDate: date(TUE), ladderDueDate: null, phase: "new", reps: 0, lastReviewAt: null });
    await sw.cue(inWindow);
    const b7 = await Q.buildPlanInput(sw.userId, at(TUE));
    const sSweep = slotOf(b7, inWindow);
    check("a sweep-only unit due inside E−21…E−11: kind sweep, breadth", sSweep?.item.kind === "sweep" && sSweep.item.lane === "breadth" && sSweep.item.tier === "T2");
    const b7late = await Q.buildPlanInput(sw.userId, at(TUE + 5), { day: TUE + 5 });
    check("…and none after E−11 (the sweep window closed)", !candidateIds(b7late).has(inWindow));

    console.log("§5 planRoundItems");
    const ri = await Q.planRoundItems(w.userId, KEY(1), at(TUE));
    check("the first Runde's items: the live ones with unit, kind and criterion; the one being written counted pending", !!ri && ri.items.length === 2 && ri.pending === 0
      && ri.items.some((i) => i.itemId === dueItem.id && i.unitKind === "fact" && i.unitId === due && i.planKind === "review" && i.criterion === 1) && ri.moduleCode === "M5");
    const theirs = await Q.planRoundItems(other.userId, KEY(1), at(TUE));
    check("an unknown key → null; the same key of another account holds only that account's units", (await Q.planRoundItems(w.userId, KEY(7), at(TUE))) === null
      && !!theirs && theirs.items.length === 1 && theirs.items[0].unitId === foreign);

    console.log("§6 forecast");
    const fc = await Q.forecastPlannedByDay(w.userId, 3, at(TUE));
    check("three days from today with their budgets", fc.length === 3 && fc[0].day === TUE && fc[0].iso === "2026-11-10" && fc[0].budget === 60 && fc[2].budget === 60);
    check("today plans what has an item; the unit left out for its missing item carries to tomorrow and is planned then; nothing twice",
      fc[0].planned > 0 && fc[0].dropped > 0 && fc[1].demand > 0 && fc[1].planned === fc[1].demand && fc[2].demand === 0, JSON.stringify(fc));
    check("the unit due on Friday comes on its day", (await Q.forecastPlannedByDay(w.userId, 4, at(TUE)))[3].demand > 0);
    check("demand ≥ planned every day; days clamp to 1…28", fc.every((f) => f.demand >= f.planned) && (await Q.forecastPlannedByDay(w.userId, 0, at(TUE))).length === 1
      && (await Q.forecastPlannedByDay(w.userId, 99, at(TUE))).length === 28);
    // §4's Kern world: Standardfehler deep today, Konfidenzintervall (deep yesterday) Thursday
    const fk = await Q.forecastPlannedByDay(k.userId, 4, at(TUE));
    check("a deep item restarts its Kern's gap: nothing Wednesday, the other Kern Thursday, the same again Friday",
      fk[0].planned > 0 && fk[1].demand === 0 && fk[2].demand > 0 && fk[3].demand > 0 && fk[3].planned === fk[3].demand, JSON.stringify(fk));
    const Dk = await L.loadPlanData(k.userId, at(TUE), TUE + 3), simK = { done: new Set<string>(), deep: new Map([[kern.id, TUE]]) };
    const fri = slotOf(C.planInputFor(Dk, TUE + 3, simK), kern.id);
    check("…inside the gap its core asks nothing (the deep item was its review); then a deep item at its depth",
      !candidateIds(C.planInputFor(Dk, TUE + 2, simK)).has(kern.id) && fri?.item.kind === "deep" && fri.item.depth === 2 && fri.itemId === deep.id);

    console.log("§7 the day view's other lines");
    const sunday = await Q.fetchDayPlan(w.userId, at(SUN));
    check("Sunday off: no study day, reason weekday, nothing planned", !sunday.view!.studyDay && sunday.view!.offReason === "weekday" && sunday.plan.planned.length === 0 && sunday.rounds.length === 0);
    await prisma.appConfig.update({ where: { userId: w.userId }, data: { conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0], offDays: [isoOfDay(TUE + 1)] }) } });
    const offWed = await Q.fetchDayPlan(w.userId, at(TUE + 1));
    check("a day taken off: budget 0, reason off, its due units listed as left out", offWed.view!.offReason === "off" && offWed.view!.budgetMin === 0
      && offWed.plan.planned.length === 0 && offWed.plan.dropped.length > 0 && offWed.view!.weekdays[2] === 60, JSON.stringify(offWed.view!.dropped));
    check("…and the forecast gives it no budget", (await Q.forecastPlannedByDay(w.userId, 2, at(TUE)))[1].budget === 0);
    const integ = await w.item(w.base.id, "integration", {}, { lane: "integration", form: "synthesis", conceptId: null });
    const sat = await Q.buildPlanInput(w.userId, at(SAT), { day: SAT });
    const tue = await Q.buildPlanInput(w.userId, at(TUE));
    const iSlot = sat.slots.get(`integration:${integ.id}`);
    check("a live integration item is a Saturday candidate (format lane, its item), never on a Tuesday", iSlot?.item.kind === "integration" && iSlot.item.lane === "format"
      && iSlot.itemId === integ.id && !tue.slots.has(`integration:${integ.id}`));
    const mock = await prisma.conceptMock.create({ data: { userId: w.userId, ...MOD, examId: "exam-x", plannedDay: date(TUE), status: "planned", durationMin: 45 } });
    const dm = await Q.fetchDayPlan(w.userId, at(TUE));
    const mSlot = dm.slots.get(`mock:${mock.id}`);
    check("today's mock: mandatory, its minutes, planned, the day's mock, in no study Runde", mSlot?.item.kind === "mock" && mSlot.item.mandatory && mSlot.item.minutes === 45
      && dm.plan.planned.some((i) => i.kind === "mock") && dm.view!.mock?.id === mock.id && dm.rounds.every((rd) => rd.items.every((i) => i.kind !== "mock")));
    await prisma.conceptMock.delete({ where: { id: mock.id } });

    console.log("§8 the planner and the Runde store");
    const { startRunde } = await import("../src/lib/concepts/concept-runde-store");
    const st = await world("start");
    const s1 = await st.fact("Varianz");
    const s1Item = await st.cue(s1);
    const s2 = await st.fact("Standardabweichung");
    const s2Item = await st.cue(s2);
    const s3 = await st.fact("Spannweite");
    const frozen = await Q.planRoundItems(st.userId, KEY(1), at(TUE, 9));
    check("planRoundItems hands the Runde store its extras: minutes, their minutesPrior key, promoting, format",
      !!frozen && frozen.items.length === 2 && frozen.items.every((i) => i.formKey === "reverse" && i.minutes > 0.25 && i.minutes < 0.5 && !i.nonPromoting && !i.examFormat), JSON.stringify(frozen?.items));
    const started = await startRunde(st.userId, KEY(1), at(TUE, 9));
    check("startRunde freezes exactly the planned round's items", !!started && started.key === KEY(1)
      && JSON.stringify(started.items.map((i) => i.id).sort()) === JSON.stringify([s1Item.id, s2Item.id].sort()), JSON.stringify(started?.items.map((i) => i.id)));
    const afterStart = await Q.fetchDayPlan(st.userId, at(TUE, 10));
    const ids8 = new Set(afterStart.plan.planned.concat(afterStart.plan.dropped.map((x) => afterStart.slots.get(x.key)!.item)).map((i) => i.unitId));
    check("after the start its units are held, the unit left out before comes as #2 (no longer the first Runde), the active Runde leads the view",
      !ids8.has(s1) && !ids8.has(s2) && afterStart.rounds.length === 1 && afterStart.rounds[0].key === KEY(2) && afterStart.rounds[0].items[0].unitId === s3
      && afterStart.view!.runden[0].state === "active" && afterStart.view!.runden[0].rundeId === started?.id && afterStart.view!.plannedMin >= 1);
    check("…but the view lists no Runde #2 of only items being written: they read as „Fragen werden noch geschrieben“", afterStart.view!.runden.length === 1
      && afterStart.view!.dropped.some((d) => d.what === "no_item" && d.count === 1) && (await startRunde(st.userId, KEY(2), at(TUE, 10))) === null);
    check("starting the same key again returns the same Runde (idempotent)", (await startRunde(st.userId, KEY(1), at(TUE, 11)))?.id === started?.id);
    const kernSt = await st.concept("Standardfehler", { kern: true, cardKind: "Theory" });
    const deepItem = await st.item(kernSt.id, "deep", { cores: [kernSt.id], primary: { kind: "core", id: kernSt.id } }, { depth: 2, form: "contrast" });
    const graded = await prisma.conceptAttempt.create({ data: { userId: st.userId, itemId: deepItem.id, clientAttemptId: `c${++seq}`, studyDay: TUE, status: "graded", grader: "deep",
      verdict: "pass", recall: 2, mastery: 82, answerMs: 120_000, confidence: "sure", gradedAt: at(TUE, 9), submittedAt: at(TUE, 8) } });
    const withResult = await Q.fetchDayPlan(st.userId, at(TUE, 10));
    check("a graded deep result he has not opened is among the day view's results", withResult.view!.results.length === 1 && withResult.view!.results[0].id === graded.id);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} conceptplandb check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptplandb checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
