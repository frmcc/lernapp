// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture, part 2 — how one memory row follows the focus, pure
/*
 * npm run test:conceptattach — part 1 (the check, the focus plan, the view file): tests/test-concept-attach.ts. This file:
 *   §3 the row transitions (`src/lib/concepts/concept-focus-plan.ts › focusWrite`, `› focusData`): every cell of the
 *      (focus, sweepOnly) × desired table, with the lift of a born-sweep row and the release of an `up` / `add` row
 *      (amendment A1); the muted, ladderless, learning, core/procedure and Kern cases; what each step writes — only a lift
 *      and an unanswered `up` release write `ladderDueDate`, both dates together (root rule 4); one pass converging.
 *   §4 the plan-time readers (`concept-minutes.ts › planPriority`, `› planStudyDay`, `concept-window.ts ›
 *      placeWindowReviews`): without a focus the keys, the plan and the window placements equal today's (pinned as
 *      computed before the focus existed); a focus item takes Kern's band and the high breadth slots, a spaced T3 one too
 *      (amendment A1); conservation; a focus unit gets its exam-window refresh at any R(E), ranked with the cores.
 *   §4b the night's quick authoring of a focus T3 fact (`concept-rounds.ts › authoringDemand`, `concept-item-dag.ts ›
 *      planQuickChunks`, `› quickTasks`): without one the demand, the chunks and the tasks equal today's (pinned as computed
 *      before the change, 2026-10-27); a foreground T3 fact rides in the same chunks like a T2 one, an unmarked T3 never.
 */
// SECTIONS (grep "^  // §"):
//   §3 the row transitions · §4 the plan-time readers · §4b the quick authoring

import { focusData, focusWrite, type FocusDesired, type FocusRow, type FocusStep } from "../src/lib/concepts/concept-focus-plan";
import { dayOfIso } from "../src/lib/concepts/concept-calendar";
import { newState, type MemoryState } from "../src/lib/concepts/concept-memory";
import { planQuickChunks, quickTasks, type QuickWork } from "../src/lib/concepts/concept-item-dag";
import { planPriority, planStudyDay, type MinutePlan, type PlanItem } from "../src/lib/concepts/concept-minutes";
import { authoringDemand } from "../src/lib/concepts/concept-rounds";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { placeWindowReviews, type WindowUnit } from "../src/lib/concepts/concept-window";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/* ── a memory row and a step as a word ────────────────────────────────────────────────── */

const DAY = new Date("2026-11-02T11:00:00.000Z"), NOW = new Date("2026-10-28T09:30:00.000Z"), STORED = new Date("2026-10-20T08:00:00.000Z");
const row = (focus: string, sweepOnly: boolean, more: Partial<FocusRow> = {}): FocusRow =>
  ({ unitKind: "fact", focus, sweepOnly, muted: false, ladderDueDate: DAY, phase: "review", ...more });
const word = (s: FocusStep): string =>
  s.kind === "mark" || s.kind === "restore" ? `${s.kind}:${s.focus}${s.kind === "restore" && s.replay ? ":replay" : ""}` : s.kind === "release" ? `release:${s.from}` : s.kind;

async function main() {
  // §3 the row transitions
  console.log("the row transitions: every (focus, sweepOnly) × desired cell, the conditions, the writes");
  {
    const born = { ladderDueDate: null, phase: "new" };
    const STATES: [string, FocusRow][] = [
      ["('', spaced)", row("", false)], ["('', born sweep)", row("", true, born)], ["('', chronic sweep)", row("", true)],
      ["(fg, spaced)", row("fg", false)], ["(fg, sweep)", row("fg", true)], ["(bg, sweep)", row("bg", true)], ["(bg, spaced)", row("bg", false)],
      ["(up, spaced)", row("up", false)], ["(up, sweep)", row("up", true)], ["(add, spaced)", row("add", false)], ["(add, sweep)", row("add", true)],
    ];
    // per state: the step for desired bg, fg, ""
    const TABLE: Record<string, [string, string, string]> = {
      "('', spaced)": ["sweep", "mark:fg", "none"], "('', born sweep)": ["none", "lift", "none"], "('', chronic sweep)": ["none", "none", "none"],
      "(fg, spaced)": ["sweep", "none", "mark:"], "(fg, sweep)": ["mark:", "mark:", "mark:"], "(bg, sweep)": ["none", "restore:fg", "restore:"],
      "(bg, spaced)": ["sweep", "mark:fg", "mark:"], "(up, spaced)": ["release:up", "none", "release:up"], "(up, sweep)": ["mark:", "mark:", "mark:"],
      "(add, spaced)": ["release:add", "none", "release:add"], "(add, sweep)": ["mark:", "mark:", "mark:"],
    };
    const DESIRED: FocusDesired[] = ["bg", "fg", ""];
    for (const [name, r] of STATES) {
      const got = DESIRED.map((d) => word(focusWrite(r, d, false)));
      check(`${name}: bg → ${TABLE[name][0]}, fg → ${TABLE[name][1]}, "" → ${TABLE[name][2]}`, eq(got, TABLE[name]), got);
    }
    const notEligible: [string, Partial<FocusRow>, boolean][] = [["muted", { muted: true }, false], ["ladderless", { ladderDueDate: null }, false],
      ["learning", { phase: "learning" }, false], ["Kern", {}, true]];
    for (const [why, more, kern] of notEligible) {
      const got = [row("", false, more), row("fg", false, more), row("bg", false, more)].map((r) => word(focusWrite(r, "bg", kern)));
      check(`not eligible (${why}): no sweep — ('', spaced) none, fg and (bg, spaced) lose their marker`, eq(got, ["none", "mark:", "mark:"]), got);
    }
    // B3 (owner, 2026-10-27): a T1 row is never swept — a bg wish leaves it spaced, a T1 `bg` row is restored even then
    const T1 = { tier: "T1" };
    const t1 = [row("", false, T1), row("fg", false, T1), row("bg", false, T1), row("bg", true, T1)].map((r) => word(focusWrite(r, "bg", false)));
    check("B3: a T1 row is never swept — ('', spaced) none, fg and (bg, spaced) lose their marker, a T1 (bg, sweep) is restored",
      eq(t1, ["none", "mark:", "mark:", "restore:"]), t1);
    check("…its other cells as any row's; a T2 row as before", eq(DESIRED.map((d) => word(focusWrite(row("", true, { ...born, ...T1 }), d, false))), ["none", "lift", "none"])
      && eq(DESIRED.map((d) => word(focusWrite(row("bg", true, T1), d, false))), ["restore:", "restore:fg", "restore:"])
      && eq(STATES.map(([, r]) => DESIRED.map((d) => word(focusWrite({ ...r, tier: "T2" }, d, false)))), STATES.map(([name]) => TABLE[name])));
    check("a muted born-sweep row is not lifted; a Kern one is", word(focusWrite(row("", true, { ...born, muted: true }), "fg", false)) === "none"
      && word(focusWrite(row("", true, born), "fg", true)) === "lift");
    check("a bg row whose ladder was nulled restores through the replay", word(focusWrite(row("bg", true, { ladderDueDate: null }), "", false)) === "restore::replay");
    check("core and procedure rows, and an unknown marker, never change",
      ["core", "procedure"].every((unitKind) => STATES.every(([, r]) => DESIRED.every((d) => focusWrite({ ...r, unitKind }, d, false).kind === "none")))
      && DESIRED.every((d) => focusWrite(row("zz", false), d, false).kind === "none"));
    check("a mark keeps updatedAt on a sweep-only row only", eq(focusWrite(row("fg", true), "", false), { kind: "mark", focus: "", keepUpdatedAt: true })
      && eq(focusWrite(row("fg", false), "", false), { kind: "mark", focus: "", keepUpdatedAt: false }));

    const data = (s: FocusStep, more: { date?: Date | null; answered?: boolean; updatedAt?: Date } = {}) => focusData(s, { now: NOW, ...more });
    check("sweep: markSweepOnly's write plus focus bg and focusAt — never the ladder",
      eq(data({ kind: "sweep" }), { sweepOnly: true, focus: "bg", focusAt: NOW, nextReviewDate: null }));
    check("mark: the marker only, a sweep-only row's stored updatedAt kept",
      eq(data({ kind: "mark", focus: "fg", keepUpdatedAt: false }, { updatedAt: STORED }), { focus: "fg" })
      && eq(data({ kind: "mark", focus: "", keepUpdatedAt: true }, { updatedAt: STORED }), { focus: "", updatedAt: STORED }));
    check("restore: spaced again with the re-derived nextReviewDate; with replay no date (the replay writes both)",
      eq(data({ kind: "restore", focus: "fg", replay: false }, { date: DAY }), { sweepOnly: false, focus: "fg", focusAt: NOW, nextReviewDate: DAY })
      && eq(data({ kind: "restore", focus: "", replay: true }, { date: DAY }), { sweepOnly: false, focus: "", focusAt: NOW }));
    check("lift: spaced with marker up and both dates = the intake instant; without one nothing",
      eq(data({ kind: "lift" }, { date: DAY }), { sweepOnly: false, focus: "up", focusAt: NOW, ladderDueDate: DAY, nextReviewDate: DAY }) && data({ kind: "lift" }) === null);
    check("release unanswered: an up row back to its born state (no ladder), an add row deleted",
      eq(data({ kind: "release", from: "up" }), { sweepOnly: true, focus: "", focusAt: NOW, ladderDueDate: null, nextReviewDate: null })
      && data({ kind: "release", from: "add" }, { answered: false }) === "delete");
    check("release answered (R0): up and add stay spaced as they are — the marker cleared, focusAt now, no date, no sweep flag written",
      ["up", "add"].every((from) => eq(data({ kind: "release", from: from as "up" | "add" }, { answered: true }), { focus: "", focusAt: NOW })));
    const steps: FocusStep[] = [{ kind: "none" }, { kind: "sweep" }, { kind: "mark", focus: "fg", keepUpdatedAt: true }, { kind: "restore", focus: "", replay: false },
      { kind: "restore", focus: "fg", replay: true }, { kind: "lift" }, { kind: "release", from: "up" }, { kind: "release", from: "add" }];
    const ladder = steps.flatMap((s) => [true, false].map((answered) => [s, answered, data(s, { date: DAY, answered })] as const))
      .filter(([, , d]) => d !== null && d !== "delete" && "ladderDueDate" in d).map(([s, answered]) => `${word(s)}${s.kind === "release" && answered ? ":answered" : ""}`);
    check("only a lift and an unanswered up release write ladderDueDate (root rule 4)", eq([...new Set(ladder)], ["lift", "release:up"]), ladder);

    const apply = (r: FocusRow, s: FocusStep): FocusRow | null => {
      const d = data(s, { date: DAY });
      return d === "delete" ? null : d === null ? r : { ...r, focus: d.focus, sweepOnly: d.sweepOnly ?? r.sweepOnly, ladderDueDate: d.ladderDueDate === undefined ? r.ladderDueDate : d.ladderDueDate };
    };
    const second = [...STATES, ...STATES.map(([name, r]): [string, FocusRow] => [`${name} T1`, { ...r, tier: "T1" }])].flatMap(([name, r]) => DESIRED.flatMap((d) => {
      const after = apply(r, focusWrite(r, d, false));
      return after && focusWrite(after, d, false).kind !== "none" ? [`${name} ${d || "''"}`] : [];
    }));
    check("one pass converges: after a cell's write the same wish writes nothing", second.length === 0, second);
  }

  // §4 the plan-time readers
  console.log("§4 the plan-time readers: no focus, no change; a focus item first");
  {
    const D = CONCEPT_POLICY.planner, TODAY = dayOfIso("2026-11-18");
    const it = (key: string, o: Partial<PlanItem> = {}): PlanItem => ({
      key, kind: "review", lane: "breadth", unitKind: "fact", unitId: `u-${key}`, conceptId: `c-${key}`, lectureId: "L1", semester: 3, subjectMain: "Statistik II",
      moduleCode: "M5", lectureOrder: 1, tier: "T2", kern: false, pairKey: null, minutes: 1, dueDay: TODAY, predictedRecall: 0.88, target: 0.9, examInDays: null,
      dormant: false, leech: false, highConfidenceError: false, mandatory: false, form: "reverse", depth: null, nonPromoting: false, examFormat: false, slack: null,
      intakeDay: null, overdueStudyDays: 0, hasItem: true, ...o,
    });
    const run = (candidates: PlanItem[], budget: number) =>
      planStudyDay({ today: TODAY, budget, minutesDone: 0, firstRunde: false, candidates, examDayByModule: new Map(), eveModules: new Set(), policy: D });
    const keys = (xs: readonly { key: string }[]) => xs.map((x) => x.key);
    // every breadth, depth and format kind of a statistics day, T3 included; the expected values were computed with the
    // planner as it stood before the focus (2026-10-27)
    const G: PlanItem[] = [
      it("a", { tier: "T1" }), it("b"), it("c", { kind: "intake", form: "forward", intakeDay: TODAY }), it("d", { kind: "intake", tier: "T1", intakeDay: TODAY - 1 }),
      it("e", { unitKind: "set", form: "set", minutes: 2 }), it("f", { unitKind: "core", tier: "T1", kern: true, form: "core" }), it("g", { predictedRecall: 0.5 }),
      it("h", { kind: "sweep", form: "closed", nonPromoting: true }), it("i", { overdueStudyDays: 3, dueDay: TODAY - 3 }),
      it("j", { kind: "deep", lane: "depth", unitKind: "core", tier: "T1", kern: true, form: "contrast", depth: 2, minutes: 2, slack: 5 }),
      it("k", { lane: "format", form: "closed" }), it("l", { tier: "T3" }), it("m", { kind: "intake", tier: "T3", intakeDay: TODAY }),
    ];
    const band4 = [4, 0, -0.02, 0, 1], band3 = [3, 0, -0.02, 0, 1];
    check("no focus: every planPriority key equals today's", eq(G.map((i) => planPriority(i, false, D)),
      [band4, band4, band4, band4, band4, band3, [2, 0, -0.4, 0, 1], band4, [4, 0, -0.02, -3, 1], band3, band4, band4, band4]));
    const g = run(G, 6);
    check("no focus: the plan equals today's — planned, dropped (reason, wording), lanes", eq(keys(g.planned), ["f", "j", "a", "d", "k"])
      && eq(g.dropped.map((d) => [d.key, d.reason, d.what]), [["b", "budget", "reviews_t2"], ["c", "budget", "intake"], ["e", "budget", "reviews_t2"],
        ["g", "budget", "reviews_t2"], ["h", "budget", "sweeps"], ["i", "budget", "reviews_t2"], ["l", "budget", "reviews_t2"], ["m", "budget", "intake"]])
      && eq(g.lanes, { breadth: { budget: 3, used: 3 }, depth: { budget: 2, used: 2 }, format: { budget: 1, used: 1 } }), { planned: keys(g.planned), dropped: g.dropped });

    check("a focus item takes Kern's band 3 (the same item without: 4)", planPriority(it("n", { focus: true }), false, D)[0] === 3 && planPriority(it("n"), false, D)[0] === 4);
    check("…a weak, exam-near or relearn band still comes first", planPriority(it("n", { focus: true, predictedRecall: 0.5 }), false, D)[0] === 2
      && planPriority(it("n", { focus: true, examInDays: 3 }), false, D)[0] === 1 && planPriority(it("n", { focus: true, kind: "relearn" }), false, D)[0] === 0);
    // breadth only, 3 minutes: a T1 review, two T2 reviews, a T2 intake and a spaced T3 row's intake (an `add` row)
    const F = [it("a1", { tier: "T1" }), it("b1"), it("z1", { focus: true }), it("c1", { kind: "intake", form: "forward", intakeDay: TODAY }),
      it("z2", { kind: "intake", tier: "T3", form: "forward", intakeDay: TODAY, focus: true })];
    const on = run(F, 3), off = run(F.map((i) => ({ ...i, focus: undefined })), 3);
    check("breadth: the focus review and the focus intake (a spaced T3 row) take the high slots; T2 work waits",
      eq(keys(on.planned), ["z1", "z2", "a1"]) && eq(keys(on.dropped).sort(), ["b1", "c1"]), { planned: keys(on.planned), dropped: keys(on.dropped) });
    check("…without the flag the same day plans the T1 review and the T2 reviews", eq(keys(off.planned), ["a1", "b1", "z1"]), keys(off.planned));
    const all = [...G, ...F, it("x", { focus: true, lane: "format", form: "closed" }), it("y", { focus: true, unitKind: "set", form: "set" })];
    const mixed = run(all, 7), seen = [...keys(mixed.planned), ...keys(mixed.dropped)];
    check("conservation: every candidate planned or dropped exactly once", seen.length === all.length && eq([...seen].sort(), keys(all).sort()), seen);

    const E = dayOfIso("2027-02-15"), TW = E - 14, P = { window: CONCEPT_POLICY.window, memory: CONCEPT_POLICY.memory };
    const st = (o: Partial<MemoryState> = {}): MemoryState => ({ ...newState("fact", "T1"), phase: "review", stability: 20, lastReviewDay: E - 24, reps: 3, ...o });
    const wu = (key: string, o: Partial<WindowUnit> = {}): WindowUnit => ({ key, unitKind: "fact", tier: "T1", sweepOnly: false, state: st(), baseNextDay: E + 10,
      minutes: 10, exam: { examId: "eM5", day: E }, examId: "eM5", windowDay: null, windowDoneDay: null, ...o });
    const U: WindowUnit[] = [
      wu("fact:w1"), wu("fact:w2", { tier: "T2", state: st({ stability: 5 }) }), wu("core:w3", { unitKind: "core" }), wu("procedure:w4", { unitKind: "procedure" }),
      wu("fact:w5", { tier: "T3" }), wu("fact:w6", { sweepOnly: true }), wu("fact:w7", { state: st({ stability: 400, lastReviewDay: TW - 1 }) }),
      wu("fact:w8", { baseNextDay: E - 4 }), wu("fact:w9", { state: st({ stability: 3 }) }), wu("set:w10", { unitKind: "set", tier: "T2" }), wu("fact:w11", { windowDay: E - 5 }),
    ];
    const place = (units: WindowUnit[], budgetOf: (d: number) => number) => placeWindowReviews(units, TW, { budgetOf }, P);
    const w = place(U, (d) => (d % 3 === 0 ? 30 : 0));
    check("no focus: placeWindowReviews equals today's (status, day from E, unplaced order)",
      eq(w.placements.map((x) => [x.key, x.status, x.windowDay === null ? null : x.windowDay - E, x.examId, x.windowDoneDay]), [
        ["fact:w1", "placed", -8, "eM5", null], ["fact:w2", "unplaced", null, "eM5", null], ["core:w3", "placed", -2, "eM5", null],
        ["procedure:w4", "unplaced", null, "eM5", null], ["fact:w5", "none", null, "eM5", null], ["fact:w6", "none", null, "eM5", null],
        ["fact:w7", "none", null, "eM5", null], ["fact:w8", "none", null, "eM5", null], ["fact:w9", "placed", -5, "eM5", null],
        ["set:w10", "unplaced", null, "eM5", null], ["fact:w11", "unplaced", null, "eM5", null]])
      && eq(w.unplaced, ["fact:w11", "procedure:w4", "fact:w2", "set:w10"]), w);
    const status = (u: WindowUnit) => place([u], () => 60).placements[0].status;
    const strong = wu("fact:s", { tier: "T2", state: st({ stability: 400, lastReviewDay: TW - 1 }) });
    check("a focus unit with R(E) ≥ its target is eligible (without the flag: none)", status({ ...strong, focus: true }) === "placed" && status(strong) === "none");
    check("…a spaced T3 focus unit too (an `add` row); sweep-only or never reviewed stays none",
      status(wu("fact:t3", { tier: "T3", focus: true })) === "placed" && status(wu("fact:t3", { tier: "T3" })) === "none"
      && status(wu("fact:q", { sweepOnly: true, focus: true })) === "none" && status(wu("fact:q", { focus: true, state: st({ phase: "new", lastReviewDay: null }) })) === "none");
    const oneDay = (d: number) => (d === E - 3 ? 50 : 0);
    const t1 = wu("fact:t1", { minutes: 30 }), core = wu("core:c", { unitKind: "core", minutes: 30 }), f2 = wu("fact:f2", { tier: "T2", minutes: 30, state: st({ stability: 5 }) });
    const winner = (units: WindowUnit[]) => place(units, oneDay).placements.find((x) => x.status === "placed")?.key ?? null;
    check("ranked with the cores: one slot goes to a focus T2 unit before a T1 one, and by the lower R(E) against a core",
      winner([t1, { ...f2, focus: true }]) === "fact:f2" && winner([core, { ...f2, focus: true }]) === "fact:f2" && winner([core, f2]) === "core:c" && winner([t1, f2]) === "fact:t1");
  }

  // §4b the quick authoring
  console.log("§4b the night's quick authoring: no focus T3 fact, no change; a focus one rides like a T2 fact");
  {
    const it = (key: string, o: Partial<PlanItem> = {}): PlanItem => ({
      key, kind: "review", lane: "breadth", unitKind: "fact", unitId: `u-${key}`, conceptId: `c-${key}`, lectureId: "L1", semester: 3, subjectMain: "Statistik II",
      moduleCode: "M5", lectureOrder: 1, tier: "T2", kern: false, pairKey: null, minutes: 1, dueDay: 20000, predictedRecall: 0.88, target: 0.9, examInDays: null,
      dormant: false, leech: false, highConfidenceError: false, mandatory: false, form: "reverse", depth: null, nonPromoting: false, examFormat: false, slack: null,
      intakeDay: null, overdueStudyDays: 0, hasItem: false, ...o,
    });
    const day = (planned: PlanItem[]) => authoringDemand({ day: 20000, budget: 60, minutesDone: 0, overBudget: 0, planned, dropped: [],
      lanes: { breadth: { budget: 0, used: 0 }, depth: { budget: 0, used: 0 }, format: { budget: 0, used: 0 } }, floors: [], intake: { introduced: 0, cap: 0, debtByModule: new Map() } } as MinutePlan, [], []);
    // a T1 review, a T2 intake and a T3 sweep (OFF there is no spaced T3 row: only the focus makes one, R0), a set, a deep
    // slot, closed and statement slots, a served one, a discrimination cue
    const G = [
      it("a", { tier: "T1" }), it("b", { kind: "intake", form: "forward", intakeDay: 20000 }), it("c", { kind: "sweep", tier: "T3", form: "reverse", nonPromoting: true }),
      it("d", { unitKind: "set", form: "set", lectureId: "L2" }), it("e", { kind: "deep", lane: "depth", unitKind: "core", tier: "T1", kern: true, form: "contrast", depth: 2 }),
      it("f", { lane: "format", form: "closed" }), it("g", { hasItem: true }), it("h", { lectureId: "L2", form: "discrimination" }), it("i", { form: "statement", lane: "format" }),
    ];
    const DEMAND = { deep: [{ conceptId: "c-e", depth: 2, forms: ["contrast"], partnerId: null, examFormat: false, nonPromoting: false, dueDay: 20000 }], discrimination: [],
      closed: [{ unitId: "u-f", format: "sc", count: 1 }, { unitId: "u-i", format: "statement", count: 1 }],
      quick: [{ lectureId: "L1", factIds: ["u-a", "u-b", "u-c"], setIds: [] }, { lectureId: "L2", factIds: ["u-h"], setIds: ["u-d"] }], holdout: [] };
    check("no focus T3 fact: the demand equals today's (no focusIds key)", eq(day(G), DEMAND), day(G));
    check("…a focus T2 fact, a focus T3 set, a served focus T3 fact and a T3 sweep add no focusIds", eq(day([...G, it("y", { focus: true }), it("s", { unitKind: "set", form: "set", tier: "T3", focus: true }),
      it("z", { tier: "T3", focus: true, hasItem: true }), it("w", { kind: "sweep", tier: "T3", form: "closed", focus: true })]).quick.map((q) => q.focusIds ?? null), [null, null]));
    const released = day([...G, it("r", { kind: "review", tier: "T3", form: "forward" })]);
    check("R0: a spaced T3 fact without a marker (an add row released answered) is still a focus id — keyed on the spaced row, never the marker",
      eq(released.quick[0], { lectureId: "L1", factIds: ["u-a", "u-b", "u-c", "u-r"], setIds: [], focusIds: ["u-r"] }), released.quick);
    const on = day([...G, it("z", { kind: "intake", tier: "T3", form: "forward", intakeDay: 20000, focus: true })]);
    check("a focus T3 intake (an add row): its fact in L1's quick demand and in focusIds; nothing else moves",
      eq(on.quick, [{ lectureId: "L1", factIds: ["u-a", "u-b", "u-c", "u-z"], setIds: [], focusIds: ["u-z"] }, DEMAND.quick[1]])
      && eq({ ...on, quick: [] }, { ...DEMAND, quick: [] }), on.quick);

    const f = (id: string, tier: "T1" | "T2" | "T3", page: number, conceptId = "c1", sourceId: string | null = "s1") => ({ id, conceptId, tier, sourceId, page });
    const work: QuickWork = { lectureId: "L1", facts: [f("f1", "T2", 3), f("f2", "T1", 5), f("f3", "T3", 1), f("f4", "T2", 2, "c2"), f("f5", "T1", 4, "c3"), f("f6", "T2", 6, "c3"),
      f("f7", "T2", 1, "c4", "s2"), f("f8", "T3", 2, "c5")], sets: [{ id: "S1", conceptId: "c2" }, { id: "S2", conceptId: "c9" }], studyIds: ["c4"], coreIds: ["c5", "c3"] };
    const six = ["f5", "f2", "f4", "f1", "f6", "f7"];
    check("no focus fact: the chunks (flushing and not) and the tasks equal today's — both T3 facts left out",
      eq(planQuickChunks(work, true), [{ lectureId: "L1", factIds: six, setIds: ["S1", "S2"], studyIds: ["c4"], coreIds: ["c5", "c3"] }])
      && eq(planQuickChunks(work, false), [{ lectureId: "L1", factIds: six, setIds: ["S1"], studyIds: ["c4"], coreIds: ["c3"] }])
      && eq(quickTasks(planQuickChunks(work, true), { night: true }), [{ key: "qa:f5-c3", role: "author_quick", groupKey: "quick", priorityClass: 3, priority: 80,
        input: { lectureId: "L1", factIds: six, setIds: ["S1", "S2"], studyIds: ["c4"], coreIds: ["c5", "c3"] } }]), planQuickChunks(work, true));
    const focused: QuickWork = { ...work, facts: work.facts.map((x) => (x.id === "f8" ? { ...x, focus: true as const } : x)) };
    const fc = planQuickChunks(focused, true);
    check("a focus T3 fact rides in page order like a T2 fact (7 facts → 2 chunks of ≤ 6); its Kern core rides with it; the unmarked T3 never",
      eq(fc.map((c) => c.factIds), [["f5", "f2", "f4", "f8", "f1", "f6"], ["f7"]]) && fc[0].coreIds.includes("c5") && !fc.some((c) => c.factIds.includes("f3"))
      && eq(Object.keys(fc[0]), ["lectureId", "factIds", "setIds", "studyIds", "coreIds"]), fc);
    check("…not flushing, only full chunks go: the focus fact fills the first one", eq(planQuickChunks(focused, false).map((c) => c.factIds), [["f5", "f2", "f4", "f8", "f1", "f6"]]));
    check("…the tasks' keys follow the refs (no new kind of call)", eq(quickTasks(fc, { night: true }).map((t) => [t.key, t.role, t.priorityClass]),
      [["qa:f5-c3", "author_quick", 3], ["qa:f7-c4", "author_quick", 3]]), quickTasks(fc, { night: true }).map((t) => t.key));
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach (2): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
