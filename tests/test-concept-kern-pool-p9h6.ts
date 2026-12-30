// @suite conceptknowledge
// Konzept-Lernen team engine — P9h6 part A, slot A: the hand-over takes its own part's pool, a far join keeps its other range, an
// unaskable set lends a fact candidate no id (split from tests/test-concept-kern-p9h6.ts along its size cap).
/*
 * What is pinned (ORCHESTRATOR-NOTES „Runs 12–13 judged; run 14 parked … → P9h6 part A now (BINDING)“, items 2 and 6):
 *   §4 `concept-kern-handover.ts › kernHandover` with `pools` (`› kernPools`): run 13's S1 shape — no ready unit on the own bench → the
 *      part's best ready unit off the bench, by emphasis, tier, join order; locked, committed, repeat and a twin of a seated Kern
 *      (`› handoverTwins`) skipped; another part's pool never first; without pools the plan of before; its line (`› kernHandoverLine`);
 *      [P9h6 review COR-3] a twin of a seated Kern is skipped on its own bench and across benches too (run 12's K12-5: the p25 twin of
 *      AB0 behind an unready „4 Arten“ on reader:1's bench).
 *   §5 `concept-reader-join.ts › reduceReader`: a far join keeps its other range (`JoinedUnit.alsoPages`, run 12's S5);
 *      `concept-settle-passes.ts › candidatesOf`: a fact candidate carries its set's id only while the set is askable (run 12's S6).
 * Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §4 the part pool · §5 far joins, unaskable sets (§1–§3, §6: tests/test-concept-kern-p9h6.ts)

import {
  handoverTwins, kernHandover, kernHandoverLine, kernPools, type HandoverUnit, type KernBenchPart, type KernReadiness,
} from "../src/lib/concepts/concept-kern-handover";
import { factCapsOf, type KnowledgePage, type ReaderPart, type ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import { candidatesOf, placeFixed, settleState } from "../src/lib/concepts/concept-settle-passes";
import type { SettleFact, SettleSet } from "../src/lib/concepts/concept-settle-types";
import { reduceReader } from "../src/lib/concepts/concept-reader-join";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const page = (n: number, title: string, text: string): KnowledgePage => ({ sourceId: "S1", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length });

// §4 the part pool

function pool() {
  console.log("§4 — a Kern its own bench leaves without a successor takes its own part's best ready unit off the bench");
  const U = (id: string, emphasis: number, index: number, o: Partial<HandoverUnit> = {}): HandoverUnit => ({ id, tier: "T1", emphasis, index, ...o });
  // reader:0 (p1–12): the Kern „Absolutes und relatives Risiko“-like „Effektstärke“ (no core), its bench „Teststärke“ (unready);
  // off the bench „Hypothese“ (emphasis 2) and „Nullhypothese“ (emphasis 1) ready; reader:1 (p13–24): its Kern and „Konfidenzintervall“ ready.
  const units = [U("eff", 2, 0), U("pow", 1, 1), U("h0", 1, 2), U("hyp", 2, 3), U("k1", 2, 4), U("ki", 3, 5), U("lock", 3, 6, { kernLocked: true }),
    U("card", 3, 7, { cardRev: 1 }), U("rep", 3, 8, { repeat: true })];
  const bench: KernBenchPart[] = [{ part: "reader:0", unitIds: ["eff", "pow"] }, { part: "reader:1", unitIds: ["k1", "ki"] }];
  const ready = new Map<string, KernReadiness>([["eff", null], ["pow", null], ["hyp", "fact"], ["h0", "fact"], ["k1", "fact"], ["ki", "fact"], ["lock", "fact"], ["card", "fact"], ["rep", "fact"]]);
  const pools: KernBenchPart[] = [{ part: "reader:0", unitIds: ["eff", "pow", "hyp", "h0", "lock", "card", "rep"] }, { part: "reader:1", unitIds: ["k1", "ki"] }];
  const plan = kernHandover(["eff", "k1"], bench, ready, units, pools);
  check("no ready unit on its own bench → its part's best ready unit off the bench (emphasis 2 before 1, though later in the join), marked `pool`; locked, committed and repeat units skipped",
    eq(plan, [{ from: "eff", to: "hyp", how: "fact", own: true, pool: true }]), plan);
  check("…without pools the plan of before: another part's bench (reader:1's „ki“)", eq(kernHandover(["eff", "k1"], bench, ready, units), [{ from: "eff", to: "ki", how: "fact", own: false }]));
  const tied = kernHandover(["eff", "k1"], bench, ready, units.map((u) => (u.id === "h0" ? { ...u, emphasis: 2 } : u)), pools);
  const tiered = kernHandover(["eff", "k1"], bench, ready, units.map((u) => (u.id === "h0" ? { ...u, emphasis: 2, tier: "T2" as const } : u)), pools);
  check("…a tie on emphasis goes by the higher tier, then by the join's order", eq(tied.map((x) => x.to), ["h0"]) && eq(tiered.map((x) => x.to), ["hyp"]), [tied, tiered]);
  const twin = kernHandover(["eff", "k1"], bench, ready, units.map((u) => (u.id === "hyp" ? { ...u, twins: ["k1"] } : u)), pools);
  check("…a twin of another seated Kern is skipped (the next of the pool takes the place)", eq(twin.map((x) => x.to), ["h0"]), twin);
  const otherPool = kernHandover(["eff", "k1"], bench, ready, units, [{ part: "reader:0", unitIds: ["eff", "pow"] }, { part: "reader:1", unitIds: ["k1", "ki", "hyp"] }]);
  check("…another part's pool is never first: with nothing ready in its own pool, the any-part bench pass (reader:1's „ki“), not reader:1's pool",
    eq(otherPool, [{ from: "eff", to: "ki", how: "fact", own: false }]), otherPool);
  const offBench = kernHandover(["eff", "k1"], [{ part: "reader:1", unitIds: ["k1"] }], ready, units, pools);
  check("…a Kern on no bench takes the pools holding it", eq(offBench.map((x) => `${x.from}→${x.to}`), ["eff→hyp"]), offBench);
  check("…a second pass over its result plans nothing", eq(kernHandover(["hyp", "k1"], bench, ready, units, pools), []));
  const parts = [{ key: "reader:0", sourceId: "S1", pages: [1, 12] }, { key: "reader:1", sourceId: "S1", pages: [13, 24] }, { key: "reader:rest:S2", sourceId: "S2", pages: [1, 4] }];
  const pu = [{ id: "a", sourceId: "S1", pageFrom: 3, pageTo: 4 }, { id: "b", sourceId: "S1", pageFrom: 12, pageTo: 13 }, { id: "c", sourceId: "S1", pageFrom: 20, pageTo: 20 },
    { id: "d", sourceId: "S1", pageFrom: null, pageTo: null }, { id: "e", sourceId: "S2", pageFrom: 2, pageTo: 2 }];
  check("`kernPools`: a unit in every part whose input pages its pages overlap on its source; a unit without pages in none",
    eq(kernPools(parts, pu), [{ part: "reader:0", unitIds: ["a", "b"] }, { part: "reader:1", unitIds: ["b", "c"] }, { part: "reader:rest:S2", unitIds: ["e"] }]), kernPools(parts, pu));
  const tw = handoverTwins([{ id: "x", name: "Konfidenzintervalle", lists: [] }, { id: "y", name: "Konfidenzintervall", lists: [] }, { id: "z", name: "Konfidenzniveau", lists: [] }]);
  check("`handoverTwins`: one term by name (an inflection) is a twin, a shared stem none", eq(tw.get("x"), ["y"]) && eq(tw.get("z"), []), [...tw]);
  // [P9h6 review COR-3] The review's probe: kerns LAGE (reader:0) and TEST (reader:1, no core); reader:1's bench holds the unready STREU and
  // MZT, the label twin of the seated LAGE — the bench step seated it with and without pools, and the cross-bench step from reader:0's bench.
  const T = [U("lage", 2, 0, { twins: ["mzt"] }), U("test", 2, 1), U("streu", 1, 2), U("mzt", 1, 3, { twins: ["lage"] }), U("px", 0, 4, { tier: "T2" })];
  const tr = new Map<string, KernReadiness>([["lage", "fact"], ["test", null], ["streu", null], ["mzt", "fact"], ["px", "fact"]]);
  const tb: KernBenchPart[] = [{ part: "reader:0", unitIds: ["lage"] }, { part: "reader:1", unitIds: ["test", "streu", "mzt"] }];
  const onBench = kernHandover(["lage", "test"], tb, tr, T, [{ part: "reader:0", unitIds: ["lage"] }, { part: "reader:1", unitIds: ["test", "streu", "mzt", "px"] }]);
  const across = kernHandover(["lage", "test"], [{ part: "reader:0", unitIds: ["lage", "mzt"] }, { part: "reader:1", unitIds: ["test", "streu"] }], tr, T,
    [{ part: "reader:0", unitIds: ["lage", "mzt"] }, { part: "reader:1", unitIds: ["test", "streu"] }]);
  check("[P9h6 review COR-3] a twin of a seated Kern is skipped on its own bench (the pool's „px“ takes the place) and across benches (none left: the Kern keeps its place); without pools none either",
    eq(onBench, [{ from: "test", to: "px", how: "fact", own: true, pool: true }]) && eq(across, []) && eq(kernHandover(["lage", "test"], tb, tr, T), []), [onBench, across]);
  const line = kernHandoverLine("Effektstärke", "Hypothese", true, { waiting: [], unread: [] }, null, true);
  check("its line: the successor came from its own part, off the bench; the bench wordings unchanged",
    line === "Kern handed over: „Effektstärke“ → „Hypothese“ (from its own part, off the bench) — no askable core among its kept facts; its core: —"
    && kernHandoverLine("A", "B", true, { waiting: [], unread: [] }, null).includes("(next on its part's bench)")
    && kernHandoverLine("A", "B", false, { waiting: [], unread: [] }, null).includes("(from another part's bench)"), line);
}

// §5 far joins, unaskable sets

function joinsAndSets() {
  console.log("§5 — a far join keeps its other range; an unaskable set lends a fact candidate no id");
  const pg = (n: number, title: string, text: string) => ({ ...page(n, title, text), sourceId: "S5" });
  const S5 = [pg(1, "Statistik I", "Deskriptive Statistik: Lage und Streuung"), pg(2, "Lagemaße", "Der Median teilt die geordneten Werte in zwei Hälften."), ...Array.from({ length: 7 }, (_, i) => pg(3 + i, `Beispiel ${i + 1}`, `Beispielrechnung ${i + 1}`)),
    pg(11, "Median und Ausreißer", "Der Median ist robust gegen Ausreißer.")];
  const unit = (key: string, name: string, extra: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
    key, topic: "T1", name, kind: "Konstrukt", kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages: "", anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-", ...extra,
  });
  const reply = (units: ReaderUnitReply[], last: number) => ({ map: null, topics: [{ key: "T1", title: "Lagemaße", summary: "" }], units, figures: [], hints: [], lastPageRead: last });
  const parts: ReaderPart[] = [
    { key: "reader:0", sourceId: "S5", pages: [1, 6], reply: reply([unit("U1", "Median", { pages: "2", anchor: "„Der Median teilt die geordneten Werte in zwei Hälften.“" })], 6) },
    { key: "reader:1", sourceId: "S5", pages: [7, 11], reply: reply([unit("U1", "Median", { kern: "ja", tier: "T1", pages: "11", anchor: "„Der Median ist robust gegen Ausreißer.“" })], 11) },
  ];
  const j = reduceReader(parts, { pages: S5, kernCap: 2 });
  const median = j.units.find((u) => u.name === "Median");
  check("a same-name join 9 pages apart: the stronger place (11) and the other range kept as `alsoPages` (its builders and coverage read it), warned with both",
    median?.pageFrom === 11 && eq(median?.alsoPages, [{ from: 2, to: 2 }]) && j.warnings.some((w) => w.startsWith("unit Median:") && w.endsWith("kept 11–11, 2–2 too")), [median, j.warnings]);
  // candidatesOf: a fact candidate's set id only while its set is askable.
  const sf = (id: string, setId: string, subject: string, value: string): SettleFact => ({ id, unitId: "u-v", sourceId: "S1", page: 7, type: "definition", facet: "definition", tier: "T1",
    status: "verified", note: null, core: false, figure: false, figureCap: false, text: `${subject}: ${value}`, setId, slots: { subject, relation: ":", value, keySlot: "subject" }, anchor: `${subject}: ${value}` });
  const facts = [sf("a1", "s-def", "Varianz", "mittlere quadrierte Abweichung"), sf("a2", "s-def", "Varianz", "Quadrat der Standardabweichung"),
    sf("b1", "s-ask", "Median", "mittlerer Wert der geordneten Reihe"), sf("b2", "s-ask", "Modus", "häufigster Wert")];
  const sets: SettleSet[] = [{ id: "s-def", unitId: "u-v", ordered: false, name: "Definition", askable: false }, { id: "s-ask", unitId: "u-v", ordered: false, name: "Lagemaße", askable: true }];
  const st = settleState(facts, [{ id: "u-v", kind: "Construct", kern: false, tier: "T1", emphasis: 0, lectureId: "L1", name: "Streuung" }],
    { ...factCapsOf(6), t2: 6, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2 }, { sets, rowSlots: CONCEPT_POLICY.facts.setRowSlots, builderTier: () => "T1" });
  placeFixed(st);
  const cands = candidatesOf(st), setOf = (key: string) => cands.find((c) => c.key === key)?.setId;
  check("`candidatesOf`: a member of the unaskable „Definition“ set carries no set id (it ranks as a plain, defining fact); a claim member of an askable set keeps its set's id, beside the set's row",
    setOf("a1") === null && setOf("a2") === null && setOf("b1") === "s-ask" && setOf("b2") === "s-ask" && setOf("set:s-ask") === "s-ask", cands.map((c) => [c.key, c.setId]));
}

pool();
joinsAndSets();
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log("test-concept-kern-pool-p9h6.ts: all checks passed");
