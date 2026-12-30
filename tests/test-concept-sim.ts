// @suite conceptsim
/**
 * Konzept-Lernen team engine — the semester simulation (`scripts/concept-semester-sim.ts`, book
 * §10.2 E1) is deterministic per seed. Pins determinism only, never the E1 thresholds or any
 * simulated number (the sim is a report for the owner, O20): the same seeds give the same report
 * byte for byte; a run depends on its own seed alone (no state leaks from an earlier run, seed or
 * variant); seeds add up field by field in seed order; child processes (`--jobs`) give the same
 * report as one process; a variant's policy is a private copy and CONCEPT_POLICY is never touched;
 * another seed gives another report, so the seed is really used. One wiring pin (P3-C01): a
 * Kern's first deep item reaches the planner due on its intake day with the study days it has
 * waited since, so the planner's „waiting > 2 study days competes by slack“ rule can fire (under
 * O20, decision 20's dial); under the P3b defaults the core arrives as an intake item and depth 1
 * is credited, so no depth-1 deep item reaches the planner. P3c: every Kern brings its core-facet
 * T1 facts on top of the T1 cap, and the Kern cap follows the weekday budget under `kern.adaptive`.
 * P3d: C·P3c restores every P3c value (C·P3dOff the levers alone, at the owner's budget), the
 * adaptive T2 role and depth-4 slots reach the sim through the policy's helpers, and the week's
 * integration items reach the planner on lecture-term Saturdays. P9b: every upload's content pages
 * are a pure function of (seed, module, day) inside the stated deck range, the same in every
 * variant; C splits the T1 budget by them (a bigger deck, a bigger cap), C·evenT1 does not, the
 * stress variants add their big decks and their 9-upload week, and C·P3c / O20 keep the even split.
 * P9c (FID-5): a deck's named lists reach the sim as set rows inside their tier's cap
 * (`SET_UNIT_LOAD`, `facts.setRowSlots` slots each, members recalled one by one), only the first
 * core fact of each core facet stays on top of T1, „C·P9b“ restores the P9b load and overloads the
 * term (T1 overdue > 5 % on one seed — the one simulated number pinned: without it the P9b load
 * would not reach the sim), and the report prints the set rows' minutes against a fact's. P9d
 * (FID-6): a set-like Kern (every `KERN_SET_LOAD.every`-th of an upload) has its core set row instead
 * of core facts, paid inside the T1 cap (on top it overloaded C·stress). P9f (call 3): a one-fact core (every
 * `KERN_SOLE_LOAD.every`-th Kern's second of an upload) brings its core row and no core fact. The set model's own arithmetic and
 * the P9c variants: tests/test-concept-sim-sets.ts.
 */
import { createHash } from "node:crypto";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { CARD_KINDS, CORE_FACETS } from "../src/lib/concepts/concept-facts";
import { TERM_WS2026, dayOfIso, defaultCalendar, studyDaysBetween, weekdayOf } from "../src/lib/concepts/concept-calendar";
import { FIRST_DEEP_FRESH_STUDY_DAYS, type PlanItem } from "../src/lib/concepts/concept-minutes";
import {
  DECK_BANDS, DECK_PAGES, EXAMS, STRESS, deckPages, renderReport, runLadder, runTeam, simulate, simulateParallel, type RunStats,
} from "../scripts/concept-semester-sim";
import { VARIANTS, policyFor, type Variant } from "../scripts/concept-semester-sim-variants";
import { KERN_SET_LOAD, MEASURED_LOAD, SET_UNIT_LOAD, soleCoreOf } from "../scripts/concept-semester-sim-sets";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const json = (x: unknown) => JSON.stringify(x);
const variant = (name: string): Variant => {
  const v = VARIANTS.find((x) => x.name === name);
  if (!v) throw new Error(`no variant ${name}`);
  return v;
};

async function main() {
  const policyBefore = json(CONCEPT_POLICY);

  console.log("variants");
  check("variant names are unique", new Set(VARIANTS.map((v) => v.name)).size === VARIANTS.length);
  check("variant names survive the --only list (no comma inside a name)", VARIANTS.every((v) => !v.name.includes(",") && v.name.trim() === v.name));
  check("policy A (the ladder) and C (the defaults, an exact copy) are in the sweep",
    variant("A").engine === "ladder" && variant("C").engine === "team" && json(policyFor(variant("C"))) === policyBefore);
  const o = policyFor(variant("O20"));
  // the P3c value of every lever P3d moved (and no integration items, which the sim models from P3d on)
  const P3C_PLANNER = { intakeCap: 30, laneShares: { breadth: 0.45, depth: 0.35, format: 0.2 }, depthFloor: 0.2, integrationSatMinutes: 15, integrationFirst: false };
  check("O20 restores decision 20's value of every lever the P3b tuning moved, the P3c value of every lever P3d moved (and nothing else; the owner's budget stays)",
    json(o.kern) === json({ ...CONCEPT_POLICY.kern, capDefault: 4, adaptive: false, adaptiveSteps: [{ weekdayMinutes: 75, cap: 3 }] }) &&
    json(o.facts) === json({ ...CONCEPT_POLICY.facts, t1PerLecture: 20, t2PerLecture: 25, t1Adaptive: false, t1CapRange: [4, 14], t1LateDays: 0, t1PageShare: false, t2PageShare: false, t2Role: "spaced", t3Role: "sweep" }) &&
    json(o.depth) === json({ ...CONCEPT_POLICY.depth, fullPerLecture: 2, fullAdaptive: false, fullLateDays: 0, lateClimbToThree: false, laneOrder: "slack", creditDepthOneByCore: false, creditAtIntake: false,
      methodsLensCounts: false, stepdownOnWorkedFail: true }) &&
    json(o.memory) === json({ ...CONCEPT_POLICY.memory, intakeCriterionCore: 1, termTarget: { high: 0.9, T2: 0.85, T3: 0.8 }, examTarget: { high: 0.95, T2: 0.9, T3: 0.8 }, examSnapDays: 0, projectNewAsZero: false }) &&
    json(o.planner) === json({ ...CONCEPT_POLICY.planner, ...P3C_PLANNER, kernIntakeFirst: false, examNearMaintenance: true, t1IntakeDebtStudyDays: 0 }) &&
    json(o.weekly) === json({ ...CONCEPT_POLICY.weekly, modulesPerWeek: 0 }) &&
    json({ ...o, kern: 0, facts: 0, depth: 0, memory: 0, planner: 0, weekly: 0 }) === json({ ...CONCEPT_POLICY, kern: 0, facts: 0, depth: 0, memory: 0, planner: 0, weekly: 0 }));
  const k3 = policyFor(variant("C·K3")), k3again = policyFor(variant("C·K3"));
  check("a tuned variant changes its own copy only (Kern 3 there, 2 in CONCEPT_POLICY)",
    k3.kern.capDefault === 3 && CONCEPT_POLICY.kern.capDefault === 2 && k3 !== k3again);
  (k3again.depth as { minGapStudyDays: number }).minGapStudyDays = 9;
  check("two copies of one variant are independent", k3.depth.minGapStudyDays === CONCEPT_POLICY.depth.minGapStudyDays);
  check("the orchestrator's levers are in the sweep: Kern 2 vs 3 vs 4 × deep gap 3 vs 4 study days",
    ["C", "C·K3", "C·K4", "C·gap4", "C·K3·gap4"].every((n) => VARIANTS.some((v) => v.name === n)) &&
    policyFor(variant("C·K3·gap4")).kern.capDefault === 3 && policyFor(variant("C·K3·gap4")).depth.minGapStudyDays === 4 && policyFor(variant("C·K4")).kern.capDefault === 4);
  const h = (n: string) => policyFor(variant(n));
  check("the adaptive Kern cap's grid (decision H) runs each cap fixed: C·75·K3, C·90·K3, C·90·K4",
    h("C·75·K3").kern.capDefault === 3 && h("C·90·K3").kern.capDefault === 3 && h("C·90·K4").kern.capDefault === 4 &&
    ["C·75·K3", "C·90·K3", "C·90·K4", "C·K3", "C·K4"].every((n) => !h(n).kern.adaptive) && h("C·90·K4").calendar.weekdayMinutes[0] === 90 && h("C·75·K3").calendar.weekdayMinutes[4] === 75);
  const P3C = {
    ...CONCEPT_POLICY, kern: { ...CONCEPT_POLICY.kern, adaptiveSteps: [{ weekdayMinutes: 75, cap: 3 }] }, facts: { ...CONCEPT_POLICY.facts, t1CapRange: [4, 14], t1PageShare: false, t2PageShare: false, t2Role: "recognition" },
    depth: { ...CONCEPT_POLICY.depth, fullAdaptive: false, fullLateDays: 0 }, planner: { ...CONCEPT_POLICY.planner, ...P3C_PLANNER }, weekly: { ...CONCEPT_POLICY.weekly, modulesPerWeek: 0 },
  };
  check("C·P3c restores every P3c value (Kern 3 from 75, T1 4–14, T2 sweeps, no depth 4, intake 30, lanes 45/35/20, no integration items; 60×5/45/0, Christmas 45, exam time at the base week); C·P3dOff the levers alone",
    json(h("C·P3c")) === json({ ...P3C, calendar: { ...CONCEPT_POLICY.calendar, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0], xmasMinutes: 45, examMinutes: 0 } }) &&
    json(h("C·P3dOff")) === json(P3C) && json(h("C·75·K3").calendar) === json({ ...h("C·P3c").calendar, weekdayMinutes: [75, 75, 75, 75, 75, 45, 0] }));
  check("P3d: C·Kern4 = Kern 4 from 120-minute weekdays instead of depth 4; the budget variants Mon–Sat 60/75/90/150/180 and one 90-minute week; 9 uploads a week",
    json(h("C·Kern4").kern.adaptiveSteps) === json([{ weekdayMinutes: 90, cap: 3 }, { weekdayMinutes: 120, cap: 4 }]) && !h("C·Kern4").depth.fullAdaptive &&
    [60, 75, 90, 150, 180].every((m) => json(h(`C·w${m}`).calendar.weekdayMinutes) === json([m, m, m, m, m, m, 60])) && variant("C·low90").lowWeek === 90 && variant("C·w90·high").high === true);
  check("P9b: C·evenT1 = C with the even T1 and T2 split, C·evenT2 the even T2 split alone; the stress variants and the ceiling grid (each ceiling with and without stress) are in the sweep; C·T1r14 is the even split's range",
    json(h("C·evenT1")) === json({ ...CONCEPT_POLICY, facts: { ...CONCEPT_POLICY.facts, t1PageShare: false, t2PageShare: false } }) && variant("C·stress").stress === true &&
    json(h("C·evenT2")) === json({ ...CONCEPT_POLICY, facts: { ...CONCEPT_POLICY.facts, t2PageShare: false } }) && variant("C·capsOnly").capsOnly === true && json(h("C·capsOnly")) === policyBefore &&
    json(h("C·stress")) === policyBefore && variant("C·evenT1·stress").stress === true && !h("C·evenT1·stress").facts.t1PageShare && !h("C·T1r14").facts.t1PageShare &&
    [20, 25, 30, 35, 40, 45, 50].filter((c) => c !== CONCEPT_POLICY.facts.t1UploadCeiling).every((c) => h(`C·ceil${c}`).facts.t1UploadCeiling === c && h(`C·stress·ceil${c}`).facts.t1UploadCeiling === c && variant(`C·stress·ceil${c}`).stress === true));
  check("building every variant's policy leaves CONCEPT_POLICY as it was", VARIANTS.every((v) => policyFor(v) !== null) && json(CONCEPT_POLICY) === policyBefore);

  console.log("deck sizes (P9b)");
  {
    const start = dayOfIso(TERM_WS2026.start), draws = Array.from({ length: 3000 }, (_, i) => deckPages(1 + (i % 50), i % 6, start + Math.floor(i / 6)));
    const mean = draws.reduce((a, b) => a + b, 0) / draws.length, mode = (DECK_PAGES.min + DECK_PAGES.mode + DECK_PAGES.max) / 3;
    check("a deck's pages are an integer in the stated range, a pure function of (seed, module, day), mean ≈ (min + mode + max) ÷ 3",
      draws.every((p) => Number.isInteger(p) && p >= DECK_PAGES.min && p <= DECK_PAGES.max) && deckPages(7, 2, start + 9) === deckPages(7, 2, start + 9) &&
      new Set(draws).size > 30 && Math.abs(mean - mode) < 1.5, `mean ${mean.toFixed(2)}`);
    const week3 = start + 7 * (STRESS.bigWeeks[0] - 1);
    check("stress: the week's two modules in turn get 65–70 pages, the others their usual deck; outside a stress week nothing changes",
      [0, 1].every((m) => deckPages(4, m, week3, true) >= STRESS.bigPages[0] && deckPages(4, m, week3, true) <= STRESS.bigPages[1]) &&
      [2, 3, 4, 5].every((m) => deckPages(4, m, week3 + 2, true) === deckPages(4, m, week3 + 2)) && deckPages(4, 0, week3 + 7, true) === deckPages(4, 0, week3 + 7));
  }

  console.log("one run depends on its seed alone");
  const C = variant("C"), PC = policyFor(C), A = variant("A"), PA = policyFor(A);
  const a1 = json(runLadder(A, PA, 1));
  const c1: RunStats = runTeam(C, PC, 1);
  check("team engine: the same seed twice → the same statistics", json(runTeam(C, PC, 1)) === json(c1));
  const c2: RunStats = runTeam(C, PC, 2);
  check("team engine: seed 2 after seed 1 = seed 2 on its own, under a fresh policy copy", json(runTeam(C, policyFor(C), 2)) === json(c2));
  check("team engine: seed 2 ≠ seed 1", json(c2) !== json(c1));
  check("ladder: the same seed twice → the same statistics, after team runs in between", json(runLadder(A, PA, 1)) === a1);
  check("ladder: seed 2 ≠ seed 1", json(runLadder(A, PA, 2)) !== a1);
  check("CONCEPT_POLICY is unchanged by the runs", json(CONCEPT_POLICY) === policyBefore);

  console.log("candidates reach the planner as the app builds them");
  const examDays = EXAMS.map(dayOfIso), examSet = new Set(examDays);
  const cal = defaultCalendar(TERM_WS2026, examDays, { ...PC.calendar, intakeCap: PC.planner.intakeCap });
  let deep1 = 0, deep2 = 0, coreIntakes = 0, coreLate = 0;
  const coreFacts = new Set<string>(), setCands = { intake: 0, review: 0, off: 0 };
  const probedC = runTeam(C, PC, 1, (day, cands) => {
    for (const c of cands) {
      if (c.kind === "deep") { if (c.depth === 1) deep1++; else deep2++; }
      if (c.kind === "intake" && c.unitKind === "core") { coreIntakes++; if (c.dueDay !== c.intakeDay || c.intakeDay === null || c.intakeDay > day) coreLate++; }
      if (c.unitKind === "fact" && c.tier === "T1" && /k\d+c\d+$/.test(c.unitId ?? "")) coreFacts.add(c.unitId as string);
      if (c.unitKind === "set") { if (c.kind === "intake") setCands.intake++; else if (c.kind === "review") setCands.review++; if ((c.kind !== "sweep" && c.form !== "set") || c.tier === "T3") setCands.off++; }
    }
  });
  check("the probe only watches: the run is unchanged", json(probedC) === json(c1));
  check("P3b: a Kern's core arrives as an intake item on its intake day; no depth-1 deep item ever (depth 1 is credited)",
    coreIntakes > 0 && coreLate === 0 && deep1 === 0 && deep2 > 0, `${coreIntakes} core intakes, ${coreLate} off, ${deep1} depth-1 deep items`);
  const uploads = c1.modules.reduce((n, m) => n + m.uploads, 0);
  const perKern = new Map<string, number>();
  for (const id of coreFacts) { const k = id.replace(/c\d+$/, ""); perKern.set(k, (perKern.get(k) ?? 0) + 1); }
  const facetCounts = new Set(CARD_KINDS.map((k) => CORE_FACETS[k].length));
  const sole = uploads * [0, 1, 2].filter((i) => soleCoreOf(C, i)).length;
  check("P3c: every Kern brings its T1 core facts on top of the T1 cap, studied as spaced T1 (Kern 3 at the owner's budget: the adaptive cap, P3d) — [P9c] the first of each core facet, one per core facet of its KIND; [P9d] a set-like Kern (every KERN_SET_LOAD.every-th) its core set row instead; [P9f] a one-fact core none (its core row carries it)",
    c1.kern === 3 * uploads && coreFacts.size === c1.coreFacts && c1.coreSetUnits === Math.floor(c1.kern / KERN_SET_LOAD.every) && sole === uploads && perKern.size === c1.kern - c1.coreSetUnits - sole &&
    [...perKern.values()].every((n) => facetCounts.has(n)) && c1.coreFacts < MEASURED_LOAD.corePerKern * c1.kern,
    `${c1.coreFacts} core facts, ${c1.kern} Kern, ${coreFacts.size} seen, ${perKern.size} Kern with core facts, ${c1.coreSetUnits} core sets`);
  const capsOnly = runTeam(variant("C·capsOnly"), policyFor(variant("C·capsOnly")), 1);
  const pagesOf = (x: typeof c1) => x.bands.reduce((n, b) => n + b.pages, 0), units = (x: RunStats, k: string) => x.kindUnits[k] ?? 0;
  check("P9c: C brings a deck's set rows (SET_UNIT_LOAD per content page, 4–6 members each), no member rows, [P9d] beside its set-like Kern's core set rows (T1); C·capsOnly the same caps without sets, every Kern with its core facts",
    Math.abs(c1.setUnits - pagesOf(c1) * (SET_UNIT_LOAD.t1SetsPerPage + SET_UNIT_LOAD.t2SetsPerPage)) <= uploads / 2 && c1.setUnits + c1.coreSetUnits === units(c1, "set_T1") + units(c1, "set_T2") &&
    units(c1, "set_T1") > c1.coreSetUnits && c1.setUnitMembers >= 4 * c1.setUnits && c1.setUnitMembers <= 6 * c1.setUnits && c1.setMembers === 0 &&
    capsOnly.setUnits === 0 && capsOnly.coreSetUnits === 0 && capsOnly.setMembers === 0 && capsOnly.coreFacts > c1.coreFacts, `${c1.setUnits} set rows over ${pagesOf(c1)} pages, ${c1.setUnitMembers} members`);
  const plainT1 = (x: RunStats) => units(x, "fact_T1") - x.coreFacts, capSetsT1 = units(c1, "set_T1") - c1.coreSetUnits;
  check("P9c: every set row pays facts.setRowSlots of its tier's cap — C·capsOnly's plain T1 and T2 fact rows exceed C's by exactly that many per set row ([P9e, FID-4a] a set-like Kern's core set row on top: none)",
    plainT1(capsOnly) - plainT1(c1) === CONCEPT_POLICY.facts.setRowSlots * capSetsT1 &&
    units(capsOnly, "fact_T2") - units(c1, "fact_T2") === CONCEPT_POLICY.facts.setRowSlots * units(c1, "set_T2"),
    `T1 ${plainT1(capsOnly)} − ${plainT1(c1)} vs ${capSetsT1} sets; T2 ${units(capsOnly, "fact_T2")} − ${units(c1, "fact_T2")} vs ${units(c1, "set_T2")}`);
  check("P9c: set rows reach the planner as the app builds them — intake and review items in the list form (a sweep, after intake debt, is recognition), never a T3 row",
    setCands.intake > 0 && setCands.review > 0 && setCands.off === 0, JSON.stringify(setCands));
  const p9b = runTeam(variant("C·P9b"), policyFor(variant("C·P9b")), 1), p9bOverdue = Math.max(...p9b.modules.map((x) => (x.t1 ? x.t1Overdue / x.t1 : 0)));
  check("P9c: C·P9b carries the P9b load — every member its own row (measured per content page), MEASURED_LOAD.corePerKern core facts a Kern, no set rows — and overloads the term (T1 overdue > 5 %)",
    Math.abs(p9b.setMembers - pagesOf(p9b) * (MEASURED_LOAD.t1SetMembersPerPage + MEASURED_LOAD.t2SetMembersPerPage)) <= uploads && p9b.setMembers > 0 &&
    p9b.coreFacts === MEASURED_LOAD.corePerKern * p9b.kern && p9b.setUnits === 0 && p9bOverdue > 0.05, `${p9b.setMembers} members, T1 overdue ${(100 * p9bOverdue).toFixed(1)} %`);
  check("P9c: the set grading rule reaches the sim (C·strict, every member required, runs another term than C)",
    json(runTeam(variant("C·strict"), policyFor(variant("C·strict")), 1)) !== json(c1));
  // P3d: the adaptive T2 role and depth-4 slots reach the sim through the policy's own helpers (factRoleOf, fullSlotsOf),
  // and the week run's integration items reach the planner on lecture-term Saturdays only
  const seen = (v: Variant) => {
    const x = { t2: 0, d4: 0, integ: 0, integOff: 0 };
    runTeam(v, policyFor(v), 1, (day, cands) => {
      for (const c of cands) {
        if (c.kind === "intake" && c.tier === "T2") x.t2++;
        if (c.kind === "deep" && c.depth === 4) x.d4++;
        if (c.kind === "integration") { x.integ++; if (weekdayOf(day) !== 5 || day > dayOfIso(TERM_WS2026.lectureEnd)) x.integOff++; }
      }
    });
    return x;
  };
  // [owner, 2026-10-20] the graph's week run is off (`connections`): C plans no integration item; switched on it comes back
  const graph: Variant = { ...C, name: "C·graph", tune: (p) => { C.tune?.(p); p.connections.on = true; } };
  const onC = seen(C), onG = seen(graph), off = seen(variant("C·P3dOff")), W = CONCEPT_POLICY.weekly;
  check("P3d: under C T2 facts arrive as spaced intake, some Kern climb to depth 4, no integration item while the graph is off; switched on each lecture-term Saturday brings the week's; under the P3c levers none of it",
    onC.t2 > 0 && onC.d4 > 0 && onC.integ === 0 && onG.integ > 0 && onG.integ % (W.modulesPerWeek * W.itemsPerModule) === 0 && onG.integOff === 0
    && off.t2 === 0 && off.d4 === 0 && off.integ === 0, `C ${JSON.stringify(onC)}, C·graph ${JSON.stringify(onG)}, P3dOff ${JSON.stringify(off)}`);
  const adaptive: Variant = { name: "adaptive·90", note: "", engine: "team", tune: (p) => { p.kern.adaptive = true; p.calendar.weekdayMinutes = [90, 90, 90, 90, 90, 60, 0]; } };
  const a90 = runTeam(adaptive, policyFor(adaptive), 1);
  check("kern.adaptive: at 90-minute weekdays most uploads get Kern 3 (a week in the break or the exams reads its own budget)",
    a90.kern > 2.8 * uploads && a90.kern < 3 * uploads + 1, `${a90.kern} Kern over ${uploads} uploads`);
  // P9b: the page share reaches the sim through t1CapOf / pagesPerWeekOf, per deck band
  const capPer = (r: RunStats) => r.bands.map((b) => (b.uploads ? b.t1Cap / b.uploads : 0));
  const even = runTeam(variant("C·evenT1"), policyFor(variant("C·evenT1")), 1), stressed = runTeam(variant("C·stress"), policyFor(variant("C·stress")), 1);
  const [cC, cE] = [capPer(c1), capPer(even)], bandUploads = (r: RunStats) => r.bands.reduce((n, b) => n + b.uploads, 0);
  check("P9b: under C a bigger deck gets a bigger non-core T1 cap (≤ 30 < 31–50 < > 50 pages), far more apart than under C·evenT1 (there only the late cap and the week's minutes differ); the same decks in both",
    c1.bands.length === DECK_BANDS.length && cC[0] < cC[1] && cC[1] < cC[2] && cC[2] - cC[0] > cE[2] - cE[0] + 5 &&
    json(c1.bands.map((b) => [b.uploads, b.pages])) === json(even.bands.map((b) => [b.uploads, b.pages])) && bandUploads(c1) === uploads, `C ${cC.map((x) => x.toFixed(1))}, even ${cE.map((x) => x.toFixed(1))}`);
  check("P9b: C·stress adds the 9-upload week (3 more uploads) and more > 50-page decks",
    bandUploads(stressed) === uploads + 3 && stressed.bands[2].uploads > c1.bands[2].uploads, `${bandUploads(stressed)} uploads, > 50: ${stressed.bands[2].uploads} vs ${c1.bands[2].uploads}`);
  // P3-C01 under decision 20's dial, where the first deep item is the Kern's intake
  const O = variant("O20"), PO = policyFor(O), firstDeep: { day: number; item: PlanItem }[] = [];
  runTeam(O, PO, 1, (day, cands) => { for (const c of cands) if (c.kind === "deep" && c.depth === 1 && c.intakeDay !== null) firstDeep.push({ day, item: c }); });
  check("a Kern's first deep item is due on its intake day and counts the study days since (overdueStudyDays)",
    firstDeep.length > 0 && firstDeep.every(({ day, item }) => item.dueDay === item.intakeDay &&
      item.overdueStudyDays === (item.dueDay < day ? studyDaysBetween(item.dueDay, day, cal, examSet) : 0)));
  const waited = firstDeep.filter(({ day, item }) => studyDaysBetween(item.intakeDay as number, day, cal, examSet) >= 3);
  check("one waiting 3 study days arrives with overdueStudyDays ≥ 2, past the fresh-start window",
    waited.length > 0 && waited.every(({ item }) => item.overdueStudyDays >= 2 && 1 + item.overdueStudyDays > FIRST_DEEP_FRESH_STUDY_DAYS), `${waited.length} waited`);

  console.log("seeds add up; the report");
  const sum2 = simulate({ seeds: 2, only: ["C"] }).variants[0].sum;
  check("two seeds = seed 1 + seed 2, field by field",
    sum2.deepItems === c1.deepItems + c2.deepItems && sum2.periods[1].planned === c1.periods[1].planned + c2.periods[1].planned &&
    sum2.modules[2].t1Recall === c1.modules[2].t1Recall + c2.modules[2].t1Recall &&
    json(Object.keys(sum2.periods[3].drops).sort()) === json([...new Set([...Object.keys(c1.periods[3].drops), ...Object.keys(c2.periods[3].drops)])].sort()));
  const r1 = simulate({ seeds: 1, only: ["A", "C"] });
  const report = renderReport(r1), h1 = hash(report);
  const again = simulate({ seeds: 1, only: ["C", "A"] });
  check("variants come out in the sweep's order, whatever order --only names them", json(again.variants.map((v) => v.name)) === json(["A", "C"]));
  check("same seeds → the same report hash (no clock, no Math.random)", hash(renderReport(again)) === h1);
  check("a variant's result is the same as its own run of that seed", json(r1.variants.find((v) => v.name === "C")?.sum) === json(c1));
  check("another first seed → another report", hash(renderReport(simulate({ seeds: 1, firstSeed: 2, only: ["A", "C"] }))) !== h1);
  check("the report names the seeds, the lever table, the drops per period and every simulated variant",
    ["1 seed(s) from 1", "## Lever table", "## Drops per period", "| **A** |", "| **C** |", "## A —", "## C —"].every((s) => report.includes(s)));
  const setSection = report.slice(report.indexOf("## Sets (P9c)"), report.indexOf("## Drops per period"));
  check("P9c: the report prints C's set rows and the minutes of a T1 set against a T1 fact (the ladder has no row there)",
    report.includes("## Sets (P9c)") && /\| \*\*C\*\* \| [\d.]+ \| [\d.]+ \| [\d.]+ \| [\d.]+ · [\d.]+ \| × [\d.]+ \|/.test(setSection) && !setSection.includes("| **A** |") &&
    /set_T1 [\d.]+ · /.test(report.slice(report.indexOf("## C —"))), setSection.split("\n").find((l) => l.startsWith("| **C**")));

  console.log("child processes (--jobs)");
  const done: string[] = [];
  const par = await simulateParallel({ seeds: 1, only: ["C", "A"], jobs: 2, onVariant: (n) => done.push(n) });
  check("two jobs → the same result and report as one process", json(par) === json(r1) && hash(renderReport(par)) === h1);
  check("every job reports back once", json([...done].sort()) === json(["A", "C"]));
  check("more jobs than variants → the same report", hash(renderReport(await simulateParallel({ seeds: 1, only: ["A", "C"], jobs: 5 }))) === h1);
  check("CONCEPT_POLICY is unchanged after every run", json(CONCEPT_POLICY) === policyBefore);
}

main().then(() => {
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptsim checks passed");
}, (e: unknown) => {
  console.error(e);
  process.exit(1);
});
