// @suite conceptwindow
/**
 * Konzept-Lernen team engine — the exam layer and mocks (book §5.4.7–§5.4.8),
 * `npm run test:conceptwindow`. Pure, offline, statistics modules only (root rule 12). Pins:
 * exam phases and targets; the practice format (20 % labelled default, 0 allowed, phase caps);
 * which exam a unit prepares for (Teil I/II); window placement (eligibility, order, capacity,
 * re-planning, never a ladder day); sweeps; Teil I → II pulls; mock placement — the worked
 * example of §5.4.8 and the weekend proposal — and the mock blueprint.
 */
import { TERM_WS2026, dayOfIso, defaultCalendar, isStudyDay, budgetFor, isoOfDay, weekdayOf } from "../src/lib/concepts/concept-calendar";
import { newState, stableFraction, type MemoryState } from "../src/lib/concepts/concept-memory";
import { planStudyDay, type PlanItem } from "../src/lib/concepts/concept-minutes";
import { MOCK_ITEM_MINUTES, buildMockBlueprint, mockLeadDays, placeMocks, shrinkBlueprint, type HoldoutPoolEntry, type MockModule } from "../src/lib/concepts/concept-mocks";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { ModuleProfile } from "../src/lib/concepts/concept-profile";
import {
  alignWindow, examPhase, examShareDraw, formMix, hasSuccessor, placeSweeps, placeWindowReviews, planTeilPrereqPulls, targetFor, unitExamFor, windowConsumedBy,
  type SweepUnit, type TeilUnit, type WindowUnit,
} from "../src/lib/concepts/concept-window";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const iso = (d: number | null) => (d === null ? null : isoOfDay(d));

const W = CONCEPT_POLICY.window;
const EXAMS = { M1: "2027-02-08", M3: "2027-02-11", M5: "2027-02-15", M8: "2027-02-18", M24: "2027-02-22", M25: "2027-02-26" } as const;
const EXAM_DAYS = Object.values(EXAMS).map(dayOfIso);
const EXAM_SET = new Set(EXAM_DAYS);
// the book's worked examples (§5.4.8) run on a week with Sunday off (60×5/45/0, Christmas 45, exam time at the base week: P3c's
// calendar), not the owner's default (P3d: 120×6/60, exam time 240): placement mechanics need off days to skip
const CAL = defaultCalendar(TERM_WS2026, EXAM_DAYS, {
  ...CONCEPT_POLICY.calendar, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0], xmasMinutes: 45, examMinutes: 0, intakeCap: CONCEPT_POLICY.planner.intakeCap,
});
const isStudy = (d: number) => isStudyDay(d, CAL, EXAM_SET);
const budgetOf = (d: number) => budgetFor(d, CAL, EXAM_SET);

// 1. phases and targets
console.log("phases and targets");
{
  const E = dayOfIso(EXAMS.M5);
  const ph = (k: number) => examPhase({ examDays: [E] }, E - k);
  check("k > 21 term · 11–21 runup · 8–10 window · 2–7 freeze · 1 eve · 0 examDay",
    eq([30, 22, 21, 11, 10, 8, 7, 2, 1, 0].map(ph), ["term", "term", "runup", "runup", "window", "window", "freeze", "freeze", "eve", "examDay"]));
  check("no exam → term; only a past one → dormant; a resit re-activates",
    examPhase({ examDays: [] }, E) === "term" && examPhase({ examDays: [E] }, E + 1) === "dormant" && examPhase({ examDays: [E, E + 40] }, E + 1) === "term" &&
    examPhase({ examDays: [E, E + 40] }, E + 35) === "freeze");
  check("a varied freeze (4 days) moves the boundary", examPhase({ examDays: [E] }, E - 6, { ...CONCEPT_POLICY, depth: { ...CONCEPT_POLICY.depth, freezeDays: 4 } }) === "window");
  const m = CONCEPT_POLICY.memory;
  check("term targets 0.85 / 0.85 / 0.80 (P3b; decision 20: high 0.90)", targetFor("high", "term", false, m) === 0.85 && targetFor("T2", "term", false, m) === 0.85 && targetFor("T3", "term", false, m) === 0.8);
  check("exam targets 0.90 / 0.90 from the run-up to the exam day (P3b; decision 20: high 0.95)",
    (["runup", "window", "freeze", "eve", "examDay"] as const).every((p) => targetFor("high", p, false, m) === 0.9 && targetFor("T2", p, false, m) === 0.9));
  check("dormant 0.75; 0.85 for high units of a module with a successor",
    targetFor("high", "dormant", true, m) === 0.85 && targetFor("T2", "dormant", true, m) === 0.75 && targetFor("high", "dormant", false, m) === 0.75);
  const prof = { moduleCode: "M1", semester: 1, successorCode: null };
  check("successor: named, or a later semester with the same code",
    hasSuccessor({ ...prof, successorCode: "M24" }, []) && hasSuccessor(prof, [{ moduleCode: "m1", semester: 2 }]) && !hasSuccessor(prof, [{ moduleCode: "M1", semester: 1 }]));
  check("Teil I has one once a Teil II profile of its code exists; Teil II and a second Teil I do not",
    hasSuccessor({ ...prof, teil: 1 }, [{ moduleCode: "M1", semester: 1, teil: 2 }]) && !hasSuccessor({ ...prof, teil: 2 }, [{ moduleCode: "M1", semester: 1, teil: 1 }]) &&
    !hasSuccessor({ ...prof, teil: 1 }, [{ moduleCode: "M1", semester: 1, teil: 1 }]) && !hasSuccessor({ ...prof, teil: 1 }, [{ moduleCode: "M3", semester: 1, teil: 2 }]));
}

// 2. practice format (O16, D16)
console.log("practice format");
{
  const F = CONCEPT_POLICY.format;
  const profile = (formatMix: ModuleProfile["formatMix"], confirmed = true): ModuleProfile => ({
    id: "p1", semester: 1, subjectMain: "M1 Statistik I", moduleCode: "M1", teil: 0, examId: "e1", formatMix, durationMin: 90, aids: [],
    literature: { slides: true, chapters: [] }, teilScope: "own", software: null, successorCode: null, hasAltklausur: false, source: "lecturer", note: "",
    confirmedAt: confirmed ? "2026-10-20T10:00:00.000Z" : null,
  });
  const none = formMix(null, "term", null, F);
  check("no profile: 20 % single choice, labelled", none.closedShare === 0.2 && none.labelledDefault);
  check("unconfirmed profile: the labelled default too", formMix(profile({ sc: 100 }, false), "runup", 15, F).closedShare === 0.2);
  check("confirmed: (sc + mc + kprim) / 100, statements never inside it", formMix(profile({ sc: 10, mc: 10, statement: 30, open_short: 50 }), "term", 40, F).closedShare === 0.2);
  check("0 % closed stays 0", formMix(profile({ open_short: 60, case: 40 }), "runup", 15, F).closedShare === 0);
  const heavy = profile({ sc: 50, kprim: 30, open_short: 20 });
  // [owner, 2026-11-24] the caps are the base; a mostly-closed exam's own share weighs in above them, the more the nearer the exam
  check("the base share: capped 0.3 in term and dormancy, 0.6 from the run-up", formMix(heavy, "term", 40, F).baseClosedShare === 0.3 && formMix(heavy, "dormant", null, F).baseClosedShare === 0.3 &&
    formMix(heavy, "runup", 20, F).baseClosedShare === 0.6 && formMix(heavy, "freeze", 5, F).baseClosedShare === 0.6);
  check("an 80 % closed exam: the cap in term (0.3) and while it is more (0.6 at 20 days), all of it from 7 days (0.8), the cap alone after the last exam",
    formMix(heavy, "term", 40, F).closedShare === 0.3 && formMix(heavy, "runup", 20, F).closedShare === 0.6 && formMix(heavy, "freeze", 5, F).closedShare === 0.8 &&
    formMix(heavy, "freeze", 7, F).closedShare === 0.8 && formMix(heavy, "dormant", null, F).closedShare === 0.3);
  const all = profile({ sc: 100 });
  check("a 100 % single-choice exam: the term cap 0.3 in term and without a date, 0.65 at 14 days, 1 from 7 days",
    formMix(all, "term", 40, F).closedShare === 0.3 && formMix(all, "term", null, F).closedShare === 0.3 && formMix(all, "runup", 21, F).closedShare === 0.6 &&
    formMix(all, "runup", 14, F).closedShare === 0.65 && formMix(all, "window", 8, F).closedShare === 0.95 && formMix(all, "freeze", 7, F).closedShare === 1 && formMix(all, "eve", 1, F).closedShare === 1);
  check("an exam at most as closed as the caps practises as before", [["term", 40, 0.3], ["runup", 15, 0.6], ["freeze", 3, 0.6]].every(([ph, k, want]) =>
    formMix(profile({ sc: 60, open_short: 40 }), ph as "term", k as number, F).closedShare === want) && formMix(profile({ sc: 25, case: 75 }), "freeze", 3, F).closedShare === 0.25);
  check("statements at 15 % without a share judged statement by statement", [none, formMix(all, "freeze", 3, F), formMix(profile({ sc: 100 }, false), "freeze", 3, F)].every((x) => x.statementShare === 0.15 && x.baseStatementShare === 0.15));
  check("statements rise with the Kprim, multiple-choice and statement share and the exam's weight, to 30 % at most",
    formMix(heavy, "window", 9, F).statementShare === 0.1905 && formMix(profile({ mc: 100 }), "freeze", 5, F).statementShare === 0.3 &&
    formMix(profile({ mc: 100 }), "term", 40, F).statementShare === 0.195 && formMix(profile({ kprim: 50, statement: 50 }), "dormant", null, F).statementShare === 0.15);
  {
    // the draw the form picker makes: below the base share the format lane's, above it a breadth review in the exam's format
    const m = formMix(all, "freeze", 5, F), ids = Array.from({ length: 400 }, (_, i) => `f${i}`);
    const extra = ids.filter((id) => examShareDraw("closed", id, 20_800, m)).length;
    check("a closed draw above the base share is the exam's (≈ 40 % of units at base 0.6), a production form never",
      extra > 120 && extra < 200 && ids.every((id) => examShareDraw("closed", id, 20_800, m) === stableFraction(id, 20_800) >= 0.6) && !examShareDraw("reverse", "f1", 20_800, m));
    check("no draw is the exam's while the share is the base (unconfirmed, or an exam inside the caps)",
      ids.every((id) => !examShareDraw("closed", id, 20_800, { ...none, baseClosedShare: 1 })) && formMix(profile({ sc: 60, open_short: 40 }), "freeze", 3, F).closedShare === formMix(profile({ sc: 60, open_short: 40 }), "freeze", 3, F).baseClosedShare);
    const st = formMix(profile({ mc: 100 }), "freeze", 5, F);
    check("a statement draw above 15 % is the exam's", ids.every((id) => examShareDraw("statement", id, 20_800, st) === stableFraction(id, 20_800, "st") >= 0.15));
  }
  check("exam-format deep items from 14 days", formMix(heavy, "runup", 14, F).examFormatDeep && !formMix(heavy, "runup", 15, F).examFormatDeep && !formMix(heavy, "dormant", null, F).examFormatDeep);
  check("the weekly long answer: confirmed, open share ≥ 25 %", formMix(profile({ sc: 50, open_short: 25, calc: 25 }), "term", 40, F).longAnswerWeekly &&
    !formMix(profile({ sc: 80, open_short: 20 }), "term", 40, F).longAnswerWeekly && !formMix(profile({ case: 100 }, false), "term", 40, F).longAnswerWeekly);
}

// 3. which exam a unit prepares for
console.log("unit exams");
{
  const t1 = dayOfIso("2026-12-14"), t2 = dayOfIso(EXAMS.M1);
  const exams = [{ examId: "eT1", day: t1, teil: 1 as const, teilScope: "own" as const }, { examId: "eT2", day: t2, teil: 2 as const, teilScope: "own" as const }];
  const before = dayOfIso("2026-11-02"), after = dayOfIso("2027-01-11");
  check("whole module: the next exam", eq(unitExamFor(before, [{ examId: "e0", day: t2, teil: 0, teilScope: "own" }], before), { examId: "e0", day: t2 }));
  check("Teil I covers lectures before its date", unitExamFor(before, exams, before)?.examId === "eT1");
  check("after Teil I: its units have no exam ahead (own scope), Teil II covers the later lectures",
    unitExamFor(before, exams, t1 + 1) === null && unitExamFor(after, exams, t1 + 1)?.examId === "eT2");
  check("a lecture held on the Teil I exam day is Teil II material", unitExamFor(t1, exams, t1 - 3)?.examId === "eT2" && unitExamFor(t1 - 1, exams, t1 - 3)?.examId === "eT1");
  const cumulative = exams.map((e) => (e.teil === 2 ? { ...e, teilScope: "cumulative" as const } : e));
  check("Teil II cumulative covers Teil I's units (M1/M24)", unitExamFor(before, cumulative, t1 + 1)?.examId === "eT2");
}

// 4. window reviews (never the ladder)
console.log("window reviews");
const E5 = dayOfIso(EXAMS.M5);
const TODAY = dayOfIso("2027-02-01");
const state = (o: Partial<MemoryState> = {}): MemoryState => ({ ...newState("fact", "T1"), phase: "review", stability: 20, lastReviewDay: E5 - 24, reps: 3, ...o });
let wseq = 0;
function wunit(o: Partial<WindowUnit> = {}): WindowUnit {
  wseq++;
  return { key: `fact:w${wseq}`, unitKind: "fact", tier: "T1", sweepOnly: false, state: state(), baseNextDay: E5 + 10, minutes: 10,
    exam: { examId: "eM5", day: E5 }, examId: "eM5", windowDay: null, windowDoneDay: null, ...o };
}
const P = { window: W, memory: CONCEPT_POLICY.memory };
{
  check("consumption: a graded review in [E−10, E−2]", windowConsumedBy(E5 - 10, E5, W) && windowConsumedBy(E5 - 2, E5, W) && !windowConsumedBy(E5 - 11, E5, W) && !windowConsumedBy(E5 - 1, E5, W));
  const units = Array.from({ length: 5 }, () => wunit());
  const before = JSON.stringify(units);
  const res = placeWindowReviews(units, TODAY, { budgetOf }, P);
  const days = res.placements.map((x) => iso(x.windowDay));
  check("most remaining capacity (0.6 × budget), ties the later day; Sundays and exam days skipped",
    eq(days, ["2027-02-12", "2027-02-10", "2027-02-09", "2027-02-05", "2027-02-13"]), days.join(" "));
  check("placements carry window fields only — never a ladder or next day", res.placements.every((x) => eq(Object.keys(x).sort(), ["examId", "key", "status", "windowDay", "windowDoneDay"])));
  check("the input rows are untouched", JSON.stringify(units) === before);
  const withMock = placeWindowReviews(units.slice(0, 3), TODAY, { budgetOf, mockMinutes: (d) => (iso(d) === "2027-02-12" ? 60 : 0) }, P);
  check("the mock's minutes come off a day's capacity", !withMock.placements.some((x) => iso(x.windowDay) === "2027-02-12"));
  const crowded = placeWindowReviews(Array.from({ length: 20 }, () => wunit()), TODAY, { budgetOf }, P);
  const perDay = new Map<number, number>();
  for (const x of crowded.placements) if (x.windowDay !== null) perDay.set(x.windowDay, (perDay.get(x.windowDay) ?? 0) + 10);
  check("capacity is never exceeded; the rest is listed unplaced, never crammed",
    [...perDay].every(([d, m]) => m <= 0.6 * budgetOf(d)) && crowded.unplaced.length === 20 - [...perDay.values()].reduce((s, m) => s + m / 10, 0) && crowded.unplaced.length > 0 &&
    crowded.placements.filter((x) => x.status === "unplaced").length === crowded.unplaced.length);

  const status = (u: WindowUnit) => placeWindowReviews([u], TODAY, { budgetOf }, P).placements[0].status;
  check("not eligible: sweep-only, T3, never reviewed", status(wunit({ sweepOnly: true })) === "none" && status(wunit({ tier: "T3" })) === "none" &&
    status(wunit({ state: state({ phase: "new", lastReviewDay: null }) })) === "none");
  check("not eligible: a next day inside the window (natural review) or before it (waits)", status(wunit({ baseNextDay: E5 - 4 })) === "none" && status(wunit({ baseNextDay: E5 - 12 })) === "none");
  check("not eligible: R(E) already ≥ the exam target", status(wunit({ state: state({ stability: 400, lastReviewDay: TODAY - 1 }) })) === "none");
  check("not eligible: today past E−2", placeWindowReviews([wunit()], E5 - 1, { budgetOf }, P).placements[0].status === "none");
  const late = placeWindowReviews([wunit({ state: state({ stability: 1, lastReviewDay: E5 - 5 }) })], TODAY, { budgetOf }, P).placements[0];
  check("never within 2 days of the last review", late.status === "placed" && late.windowDay === E5 - 3, `${iso(late.windowDay)}`);
  check("T2 units are eligible (target 0.90)", status(wunit({ tier: "T2" })) === "placed");

  const oneDay = (d: number) => (d === E5 - 3 ? 50 : 0);
  const t2 = wunit({ key: "fact:t2", tier: "T2", minutes: 30, state: state({ stability: 5 }) });
  const proc = wunit({ key: "procedure:p", unitKind: "procedure", minutes: 30 });
  const t1 = wunit({ key: "fact:t1", minutes: 30 });
  const core = wunit({ key: "core:c", unitKind: "core", minutes: 30 });
  const order = placeWindowReviews([t2, proc, t1, core], TODAY, { budgetOf: oneDay }, P);
  check("order: core, T1, procedure, T2 (one slot → the core)", order.placements.find((x) => x.key === "core:c")?.status === "placed" && eq(order.unplaced, ["fact:t1", "procedure:p", "fact:t2"]));
  const earlier = wunit({ key: "fact:early", tier: "T2", minutes: 30, exam: { examId: "eM3", day: E5 - 1 }, examId: "eM3" });
  check("exam date before class", placeWindowReviews([core, earlier], TODAY, { budgetOf: oneDay }, P).placements.find((x) => x.key === "fact:early")?.status === "placed");
  const weak = wunit({ key: "fact:weak", minutes: 30, state: state({ stability: 3 }) });
  check("…then lowest R(E)", placeWindowReviews([t1, weak], TODAY, { budgetOf: oneDay }, P).placements.find((x) => x.key === "fact:weak")?.status === "placed");

  const arrived = wunit({ windowDay: TODAY, key: "fact:arrived" });
  const future = wunit({ windowDay: E5 - 9, key: "fact:future" });
  const done = wunit({ windowDay: E5 - 9, windowDoneDay: E5 - 9, key: "fact:done" });
  const replan = placeWindowReviews([arrived, future, done], TODAY, { budgetOf }, P).placements;
  check("re-plan: an arrived placement stays due", replan[0].status === "kept" && replan[0].windowDay === TODAY);
  check("re-plan: a future one is released and placed again", replan[1].status === "placed" && iso(replan[1].windowDay) === "2027-02-12");
  check("re-plan: a consumed window stays done", replan[2].status === "done" && replan[2].windowDoneDay === E5 - 9);
  const gone = placeWindowReviews([arrived, done], TODAY, { budgetOf }, P).placements.map((x) => x);
  const deleted = placeWindowReviews([{ ...arrived, exam: null }, { ...done, exam: null }], TODAY, { budgetOf }, P).placements;
  check("deleting the exam releases everything (next = the masked ladder again)", gone.length === 2 && deleted.every((x) => x.status === "none" && x.examId === null && x.windowDay === null && x.windowDoneDay === null));

  const f = { examId: "eM5", windowDay: E5 - 6, windowDoneDay: E5 - 6 };
  const moved = (k: number, x = f) => alignWindow(x, { examId: "eM5", day: E5 + k }, W, E5);
  check("align: another exam resets", eq(alignWindow(f, { examId: "eX", day: E5 }, W, E5), { examId: "eX", windowDay: null, windowDoneDay: null }));
  check("align: the same exam day keeps everything", eq(moved(0), f));
  check("align: a correction by ≤ 3 days keeps consumption and the planned day",
    [-3, -1, 1, 2, 3].every((k) => moved(k).windowDoneDay === E5 - 6 && moved(k).windowDay === E5 - 6));
  check("align: a larger move resets it — done at E−6, moved +4 … +8 or −4 (P3-TQ-02)",
    [4, 5, 6, 7, 8, -4, -12, 12].every((k) => eq(moved(k), { examId: "eM5", windowDay: null, windowDoneDay: null })));
  check("align: after a correction only what lies before the new E stays", moved(-3, { ...f, windowDay: E5 - 2, windowDoneDay: E5 - 2 }).windowDoneDay === null);
  check("align: without the planned exam day a consumption stays only inside the new exam's own window",
    alignWindow(f, { examId: "eM5", day: E5 }, W).windowDoneDay === E5 - 6 && alignWindow(f, { examId: "eM5", day: E5 + 4 }, W).windowDoneDay === E5 - 6 &&
    alignWindow(f, { examId: "eM5", day: E5 + 5 }, W).windowDoneDay === null && alignWindow(f, { examId: "eM5", day: E5 - 5 }, W).windowDoneDay === null);
  const shifted = placeWindowReviews([wunit({ windowDay: E5 - 6, windowDoneDay: E5 - 6, plannedExamDay: E5 - 5 })], TODAY, { budgetOf }, P).placements[0];
  check("re-plan: a window consumed for an exam since moved by 5 days is planned again", shifted.windowDoneDay === null && shifted.status === "placed");
}

// 5. sweeps
console.log("sweeps");
{
  const today = dayOfIso("2027-01-20");
  const exam = { examId: "eM5", day: E5 };
  const sweep = (n: number, o: Partial<SweepUnit> = {}): SweepUnit[] =>
    Array.from({ length: n }, (_, j) => ({ key: `fact:s${j}`, moduleCode: "M5", sweepOnly: true, order: j, lastReviewDay: null, nextDay: null, exam, ...o }));
  const days: number[] = [];
  for (let d = E5 - W.t3SweepFrom; d <= E5 - W.t3SweepTo; d++) if (isStudy(d)) days.push(d);
  const thirty = placeSweeps(sweep(30), today, isStudy, W);
  const count = (xs: { day: number | null }[]) => { const m = new Map<number, number>(); for (const x of xs) if (x.day !== null) m.set(x.day, (m.get(x.day) ?? 0) + 1); return m; };
  check("spread evenly over the study days of [E−21, E−11]", days.length === 10 && eq([...count(thirty.placements).values()], Array(10).fill(3)) &&
    thirty.placements.every((x) => x.status === "placed" && x.day !== null && isStudy(x.day) && x.day >= E5 - 21 && x.day <= E5 - 11));
  const many = placeSweeps(sweep(200), today, isStudy, W);
  check("≤ 12 per module and day; the rest „T3 nicht geschafft“", [...count(many.placements).values()].every((n) => n <= 12) && many.missed.length === 80 &&
    many.placements.filter((x) => x.status === "missed").length === 80);
  const mid = dayOfIso("2027-01-28");
  const mixed = placeSweeps([
    ...sweep(1, { key: "fact:done", lastReviewDay: dayOfIso("2027-01-26") }), ...sweep(1, { key: "fact:kept", nextDay: mid }),
    ...sweep(1, { key: "fact:plain", sweepOnly: false }), ...sweep(1, { key: "fact:noexam", exam: null }), ...sweep(1, { key: "fact:new" }),
  ], mid, isStudy, W).placements;
  check("swept in this window → done; an arrived sweep day → kept; not sweep-only or no exam → none; the rest from tomorrow",
    eq(mixed.map((x) => x.status), ["done", "kept", "none", "none", "placed"]) && (mixed[4].day ?? 0) > mid);
  check("a passed sweep range → missed", placeSweeps(sweep(3), E5 - 5, isStudy, W).missed.length === 3);
}

// 6. Teil I → II pulls
console.log("Teil I → II");
{
  const start = dayOfIso("2027-01-11"); // a Monday
  const tu = (j: number, o: Partial<TeilUnit> = {}): TeilUnit => ({
    key: `fact:t${String(j).padStart(2, "0")}`, unitKind: "fact", conceptId: `c${j % 3}`, tier: "T1", minutes: 5, pullDay: null, pullDoneDay: null,
    state: state({ stability: 5 + j / 2, lastReviewDay: start - 30 }), ...o,
  });
  const units = Array.from({ length: 20 }, (_, j) => tu(j));
  const res = planTeilPrereqPulls(units, start, isStudy, P);
  const perDay = new Map<number, number>();
  for (const x of res.pulls) perDay.set(x.pullDay, (perDay.get(x.pullDay) ?? 0) + 5);
  check("next 5 study days, ≤ 15 minutes a day, reason teil_prereq", perDay.size === 5 && [...perDay.values()].every((m) => m === 15) &&
    [...perDay.keys()].every((d) => d > start && isStudy(d)) && res.pulls.every((x) => x.pullReason === "teil_prereq"));
  check("weakest first; the rest unplaced", res.pulls.length === 15 && eq(res.unplaced, ["fact:t15", "fact:t16", "fact:t17", "fact:t18", "fact:t19"]));
  const f = planTeilPrereqPulls([tu(1, { tier: "T2" }), tu(2, { state: state({ stability: 300, lastReviewDay: start - 1 }) }), tu(3, { pullDay: start + 1 }), tu(4, { unitKind: "core", tier: "T2" })], start, isStudy, P);
  check("only high units under 0.85 without an open pull", eq(f.pulls.map((x) => x.key), ["fact:t04"]));
  check("with DEPENDS_ON edges only their targets", eq(planTeilPrereqPulls(units.slice(0, 6), start, isStudy, P, new Set(["c1"])).pulls.map((x) => x.key).sort(), ["fact:t01", "fact:t04"]));
}

// 7. mocks: placement (O22, D25)
console.log("mock placement");
{
  const today = dayOfIso("2027-01-10");
  const modules: MockModule[] = (Object.keys(EXAMS) as (keyof typeof EXAMS)[]).map((code) => ({ moduleCode: code, teil: 0, examId: `e${code}`, examDay: dayOfIso(EXAMS[code]), pinnedDay: null }));
  const placed = placeMocks([...modules].reverse(), EXAM_DAYS, isStudy, today, CONCEPT_POLICY.mock);
  const got = placed.map((m) => `${m.moduleCode} ${iso(m.day)} ${m.status}`);
  check("worked example: M1 01.02, M3 04.02, M5 09.02, M8 12.02, M24 16.02, M25 19.02, all planned", eq(got, [
    "M1 2027-02-01 planned", "M3 2027-02-04 planned", "M5 2027-02-09 planned", "M8 2027-02-12 planned", "M24 2027-02-16 planned", "M25 2027-02-19 planned",
  ]), got.join(" · "));
  check("…every day a study day, no exam day, no day before a Klausur, one per day",
    placed.every((m) => isStudy(m.day) && !EXAM_SET.has(m.day) && !EXAM_SET.has(m.day + 1)) && new Set(placed.map((m) => m.day)).size === placed.length);

  let fri = dayOfIso("2027-03-15");
  while (weekdayOf(fri) !== 4) fri++;
  const blockers: MockModule[] = [10, 9, 8, 7, 6].map((k, j) => ({ moduleCode: `M${30 + j}`, teil: 0, examId: `eb${j}`, examDay: fri + 30 + j, pinnedDay: fri - k }));
  const target: MockModule = { moduleCode: "M40", teil: 0, examId: "e40", examDay: fri, pinnedDay: null };
  const blockedStudy = (d: number) => weekdayOf(d) !== 6;
  const res = placeMocks([target, ...blockers], [fri, ...blockers.map((b) => b.examDay)], blockedStudy, dayOfIso("2027-02-20"), CONCEPT_POLICY.mock);
  const t = res.find((m) => m.moduleCode === "M40");
  check("the whole window blocked: the nearest free weekend day is proposed (Sunday E−5)", t?.status === "proposed" && t.day === fri - 5 && weekdayOf(t.day) === 6, `${iso(t?.day ?? null)} ${t?.status}`);
  check("pinned mocks keep their day", blockers.every((b) => res.find((m) => m.moduleCode === b.moduleCode)?.day === b.pinnedDay));
  const twin = placeMocks([{ ...target, moduleCode: "M41", examId: "e41" }, target], [fri], blockedStudy, dayOfIso("2027-02-20"), CONCEPT_POLICY.mock);
  check("one mock per day: two exams on one day → E−7 and E−6 (ties the later)", eq(twin.map((m) => m.day - fri).sort((a, b) => a - b), [-7, -6]));
  check("no day at all → no placement", placeMocks([target], [fri], blockedStudy, fri - 2, CONCEPT_POLICY.mock).length === 0);
  // P3-TQ-01: the proposed Sunday has no minutes; accepted, its mock is still today's mandatory item
  const sunday = t!.day;
  const mockItem: PlanItem = {
    key: "mock:M40", kind: "mock", lane: "format", unitKind: null, unitId: null, conceptId: null, lectureId: "M40", semester: 1, subjectMain: "M40 Statistik III",
    moduleCode: "M40", lectureOrder: 0, tier: "T1", kern: false, pairKey: null, minutes: CONCEPT_POLICY.mock.defaultMinutes, dueDay: sunday, predictedRecall: 1,
    target: 1, examInDays: fri - sunday, dormant: false, leech: false, highConfidenceError: false, mandatory: true, form: "closed", depth: null,
    nonPromoting: false, examFormat: true, slack: null, intakeDay: null, overdueStudyDays: 0, hasItem: true,
  };
  const review: PlanItem = { ...mockItem, key: "review:f1", kind: "review", lane: "breadth", unitKind: "fact", unitId: "f1", minutes: 0.5, form: "forward", mandatory: false, examFormat: false };
  const dayOff = planStudyDay({
    today: sunday, budget: blockedStudy(sunday) ? 60 : 0, minutesDone: 0, firstRunde: false, candidates: [review, mockItem],
    examDayByModule: new Map([["M40", fri]]), eveModules: new Set(), policy: CONCEPT_POLICY.planner,
  });
  check("the accepted Sunday proposal (0 minutes) plans its mock and nothing else; the mock's minutes show over budget",
    eq(dayOff.planned.map((x) => x.key), ["mock:M40"]) && eq(dayOff.dropped.map((x) => [x.key, x.what]), [["review:f1", "reviews_t1"]]) && dayOff.overBudget === 60);
  check("lead days: blueprint at −9, authored by −7", eq(mockLeadDays(100, CONCEPT_POLICY.mock), { blueprintDay: 91, authorBy: 93 }));
}

// 8. mocks: blueprint
console.log("mock blueprint");
{
  const MP = CONCEPT_POLICY.mock;
  const units = [
    ...Array.from({ length: 30 }, (_, j) => ({ unitKind: "fact" as const, unitId: `f${j}`, lectureId: `L${j % 3}`, tier: (["T1", "T1", "T2", "T3"] as const)[j % 4], kern: false })),
    ...Array.from({ length: 3 }, (_, j) => ({ unitKind: "core" as const, unitId: `c${j}`, lectureId: `L${j}`, tier: "T1" as const, kern: true })),
  ];
  const pool: HoldoutPoolEntry[] = [{ itemId: "i-case", format: "case", unitKind: "core", unitId: "c1", lectureId: "L1", tier: "T1" }];
  const bp = buildMockBlueprint(null, pool, units, "mock-1", MP);
  const byFormat = (f: string) => bp.slots.filter((s) => s.format === f);
  /** Points are tenths: the total, in tenths, is exactly 1000. */
  const tenths = (xs: readonly { points: number }[]) => Math.round(xs.reduce((s, x) => s + x.points, 0) * 10);
  check("default content mix, 60 min: 12 single choice, 6 short answers, cases from the 3 Kern cores (4 wanted)",
    byFormat("sc").length === 12 && byFormat("open_short").length === 6 && byFormat("case").length === 3);
  check("an empty slot shrinks the mock: points renormalised to 100, minutes scaled (60 → 54)",
    tenths(bp.slots) === 1000 && bp.durationMin === 54);
  check("every lecture at least once", new Set(bp.slots.map((s) => units.find((u) => u.unitId === s.unitId)!.lectureId)).size === 3);
  const tiers = bp.slots.filter((s) => s.unitKind === "fact").map((s) => units.find((u) => u.unitId === s.unitId)!.tier);
  check("fact slots by 60 / 30 / 10 % tiers (18 → 11 / 5 / 2)", tiers.filter((t) => t === "T1").length === 11 && tiers.filter((t) => t === "T2").length === 5 && tiers.filter((t) => t === "T3").length === 2);
  check("a never-exposed pool item is taken (holdout), the rest are fresh", bp.slots.filter((s) => !s.fresh).length === 1 && bp.slots.some((s) => s.itemId === "i-case" && !s.fresh) &&
    bp.slots.filter((s) => s.fresh).every((s) => s.itemId === null));
  check("no unit twice", new Set(bp.slots.map((s) => `${s.unitKind}:${s.unitId}`)).size === bp.slots.length);
  check("seeded: the same key gives the same blueprint", eq(buildMockBlueprint(null, pool, units, "mock-1", MP), bp));
  const conf: ModuleProfile = {
    id: "p", semester: 2, subjectMain: "M5 Statistik II", moduleCode: "M5", teil: 0, examId: "eM5", formatMix: { sc: 40, open_short: 60 }, durationMin: 30, aids: [],
    literature: { slides: true, chapters: [] }, teilScope: "own", software: "r", successorCode: null, hasAltklausur: false, source: "lecturer", note: "", confirmedAt: "2026-11-01T09:00:00.000Z",
  };
  const own = buildMockBlueprint(conf, [], units, "mock-2", MP);
  check("a confirmed profile: its duration and mix (30 min: 12 sc sharing 40 points as 3.4/3.3, 5 short answers à 12)",
    own.durationMin === 30 && own.slots.filter((s) => s.format === "sc").length === 12 && own.slots.filter((s) => s.format === "open_short").length === 5 &&
    own.slots.filter((s) => s.format === "open_short").every((s) => s.points === 12) && tenths(own.slots) === 1000 &&
    eq(own.slots.filter((s) => s.format === "sc").map((s) => s.points), [...Array(4).fill(3.4), ...Array(8).fill(3.3)]));
  const stats = buildMockBlueprint({ ...conf, confirmedAt: null }, [], units, "mock-3", MP);
  check("an unconfirmed statistics profile (software R): the stats default; calc/output without procedures shrink away",
    stats.slots.every((s) => s.format === "open_short" || s.format === "sc") && tenths(stats.slots) === 1000);
  const flagged = buildMockBlueprint(null, [], units, "mock-4", MP, true);
  check("no profile but flagged statistical: the stats default too (12 sc, 5 short answers, no case; 60 → 29 min)",
    flagged.slots.filter((s) => s.format === "sc").length === 12 && flagged.slots.filter((s) => s.format === "open_short").length === 5 &&
    !flagged.slots.some((s) => s.format === "case") && flagged.durationMin === 29);
  const shrunk = shrinkBlueprint(bp, (s) => s.format !== "sc");
  const kept = bp.slots.filter((s) => s.format !== "sc");
  check("the day before: empty slots dropped, points to 100, minutes scaled",
    shrunk.slots.length === kept.length && tenths(shrunk.slots) === 1000 &&
    shrunk.durationMin === Math.round((bp.durationMin * kept.reduce((s, x) => s + MOCK_ITEM_MINUTES[x.format], 0)) / bp.slots.reduce((s, x) => s + MOCK_ITEM_MINUTES[x.format], 0)));
  check("a full blueprint is returned unchanged", shrinkBlueprint(bp, () => true) === bp);
  const facts = Array.from({ length: 120 }, (_, j) => ({ unitKind: "fact" as const, unitId: `g${j}`, lectureId: `L${j % 4}`, tier: "T1" as const, kern: false }));
  const long = buildMockBlueprint({ ...conf, durationMin: 120, formatMix: { sc: 60, open_short: 40 } }, [], facts, "mock-5", MP);
  check("a 120-minute exam: 72 single choice share 60 points, and no slot is worth 0",
    long.slots.filter((s) => s.format === "sc").length === 72 && long.slots.every((s) => s.points > 0) && tenths(long.slots) === 1000 &&
    tenths(long.slots.filter((s) => s.format === "sc")) === 600);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptwindow: all checks passed");
