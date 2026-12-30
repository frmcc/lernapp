// @suite conceptknowledge
// Konzept-Lernen team engine — the P9h Kern hand-over at the settle stage (`concept-kern-handover.ts`), pure; statistics content
// only (root rule 12). A file of `npm run test:conceptknowledge`; its database half (the bench at the join, the plan recorded and
// written, a retry, a run without a bench): tests/test-team-upload-p9h.ts.
/*
 * What is pinned (decision 1 of the P9h round, spec M3):
 *   §1 `kernReady`: a core fact anchored, held or verified is a ready core, one that waits for his tap, a muted one or a
 *      property is none; a live set with ≥ 2 members he recalls by name filed under a core facet is a set core, a set of one
 *      name, a set filed under a facet that is no core, a set the settle keeps no longer are none; [decision 2] a fact read from
 *      a picture is a core only as a definition, an assumption or a formula (a transcript cell, a set of chart cells: none).
 *   §2 `kernHandover`: a Kern without a ready core hands its place to the first ready candidate of its own part in reply order
 *      — [P9h2, K4] by bench place, a set row as readily as a fact core; its own part before any fact of another part —, else
 *      to the best ready candidate of any part (by bench place, [P9h2] a fact core before a set row only on a tie, then the
 *      Kern order: emphasis, tier, the join's order); none → it keeps its place; never to a Kern, a likely repeat, a unit he
 *      locked or one whose card is committed, never to a unit off the bench; a Kern he locked or whose card is committed keeps
 *      its place; [P9h2] a unit two parts benched is the first part's only (reading order: reader:2 before reader:10, a rest
 *      part last, [follow-up 56d1e31] a source's later rest parts by their first page — :7 before :10 —, whatever order the
 *      bench lists them in), and every Kern takes its own part's next before any takes another
 *      part's; two Kerns without a candidate of their own that want one candidate go in the Kern order; run 7's bench in
 *      statistics: its two hand-overs unchanged, its two latent cases (the second part's Kern alone, the third part's Kern
 *      unready) each its own part's next; the plan does not depend on the inputs' order, and a second pass over its result
 *      plans nothing.
 *   §3 the lines: `KERN_HANDOVER` (why, unread pages named, the successor's core) and `KERN_CORE` (a fact: page, layer,
 *      facet, text, sole or one of n; a set row), two leads neither of which opens the other or `KERN_CORE_GAP`.
 */
// SECTIONS (grep "^// §"):
//   §1 A ready core · §2 The plan · §3 The lines
import {
  KERN_CORE, KERN_HANDOVER, coreLayer, kernCoreLine, kernHandover, kernHandoverLine, kernReady,
  type HandoverUnit, type KernBenchPart, type KernReadiness, type ReadyFact,
} from "../src/lib/concepts/concept-kern-handover";
import { KERN_CORE_GAP } from "../src/lib/concepts/concept-kern-repair";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §1 A ready core
console.log("kernReady: a unit's core as a Kern over its kept facts");
{
  const pages = new Map([
    ["S|2", { title: "Varianz", text: "Varianz\nDie Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\nSie wächst mit der Streuung der Werte." }],
    ["S|4", { title: "Lagemaße", text: "Lagemaße\nMedian\nModus\nMittelwert" }],
    ["S|7", { title: "Varianzanalyse", text: "Varianzanalyse\n[Abbildung: Formel und Ergebnistabelle]" }],
  ]);
  const fact = (id: string, conceptId: string, o: Partial<ReadyFact> = {}): ReadyFact & { id: string } => ({
    id, conceptId, facet: "definition", type: "definition", setId: null, subject: "Varianz", value: "die mittlere quadrierte Abweichung vom Mittelwert",
    anchor: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", sourceId: "S", page: 2, keySlot: "subject", status: "anchored", muted: false, anchorKind: "text", ...o,
  });
  const varianz = { id: "var", kind: "Definition" as const };
  const ready = (facts: readonly ReadyFact[], sets: readonly { id: string; unitId: string }[] = []) => kernReady(varianz, facts, sets, pages);
  check("an anchored, a held (cap_held) and a verified definition are a ready core („fact“)",
    ready([fact("d", "var")]) === "fact" && ready([fact("d", "var", { status: "cap_held" })]) === "fact" && ready([fact("d", "var", { status: "verified" })]) === "fact");
  check("…a definition that waits for his tap, a muted or dropped one, a property and another unit's definition are none",
    ready([fact("d", "var", { status: "figure_pending", anchorKind: "figure" })]) === null && ready([fact("d", "var", { muted: true, status: "verified" })]) === null
    && ready([fact("d", "var", { status: "dropped" })]) === null && ready([fact("p", "var", { facet: "properties", type: "property" })]) === null
    && ready([fact("d", "sd")]) === null);
  // A list he recalls by name, filed under definition: its set row stands in for the core.
  const lage = { id: "lage", kind: "Definition" as const };
  const member = (id: string, value: string, o: Partial<ReadyFact> = {}) => fact(id, "lage", {
    type: "classification", subject: "Lagemaße", value, anchor: value, page: 4, keySlot: "value", setId: "S1", status: "verified", ...o,
  });
  const three = [member("m1", "Median"), member("m2", "Modus"), member("m3", "Mittelwert")];
  const sets = [{ id: "S1", unitId: "lage" }];
  check("a live set of three names filed under definition is a set core („set“)", kernReady(lage, three, sets, pages) === "set", kernReady(lage, three, sets, pages));
  check("…not with one member left (no set row: one name to recall), nor two filed under a facet that is no core, nor when the settle keeps the set no longer; [P9h5b, call 4] three named members are its core whatever their facet",
    kernReady(lage, [member("m1", "Median")], sets, pages) === null
    && kernReady(lage, three.slice(0, 2).map((m) => ({ ...m, facet: "properties" })), sets, pages) === null && kernReady(lage, three, [], pages) === null
    && kernReady(lage, three.map((m) => ({ ...m, facet: "properties" })), sets, pages) === "set");
  check("…a core fact of its own comes first: the unit is ready by its fact", kernReady(lage, [...three, fact("d", "lage", { subject: "Lagemaße", page: 4 })], sets, pages) === "fact");
  // [decision 2] Read from a picture (a transcript line, anchorKind image): a core only as a definition, an assumption or a formula.
  check("[d] a transcript definition is a ready core; a transcript cell filed under definition (TYPE property) is none, on the text layer it is",
    ready([fact("d", "var", { anchorKind: "image" })]) === "fact" && ready([fact("c", "var", { type: "property", anchorKind: "image", page: 7 })]) === null
    && ready([fact("c", "var", { type: "property", page: 7 })]) === "fact");
  const anova = { id: "anova", kind: "Procedure" as const };
  const formula = fact("f", "anova", { facet: "formula", type: "formula", subject: "F-Wert", value: "QS zwischen geteilt durch QS innerhalb", page: 7, anchorKind: "image" });
  check("[d] a transcript formula of Varianzanalyse is a ready core; two chart cells read from the transcript are none; [P9h5b, call 4] three named transcript members are a set core",
    kernReady(anova, [formula], [], pages) === "fact" && kernReady(lage, three.slice(0, 2).map((m) => ({ ...m, anchorKind: "image" })), sets, pages) === null
    && kernReady(lage, three.map((m) => ({ ...m, anchorKind: "image" })), sets, pages) === "set");
}

// §2 The plan
console.log("kernHandover: the plan");
{
  const U = (id: string, o: Partial<HandoverUnit> = {}): HandoverUnit => ({ id, tier: "T1", emphasis: 1, index: 0, ...o });
  const units = [
    U("var", { index: 0, emphasis: 2 }), U("sd", { index: 1 }), U("med", { index: 2 }), U("lage", { index: 3 }), U("ttest", { index: 4 }), U("ci", { index: 5, tier: "T2" }),
    U("reg", { index: 6 }), U("iqr", { index: 7, tier: "T2" }), U("spann", { index: 8 }), U("mod", { index: 9 }), U("skal", { index: 10 }),
  ];
  const R = (o: Record<string, KernReadiness>) => new Map(Object.entries(o));
  const B = (...parts: string[][]): KernBenchPart[] => parts.map((unitIds, i) => ({ part: `reader:${i}`, unitIds }));
  const plan = (kerns: string[], bench: KernBenchPart[], readiness: Map<string, KernReadiness>, us: HandoverUnit[] = units) =>
    kernHandover(kerns, bench, readiness, us).map((x) => `${x.from}→${x.to}:${x.how}${x.own ? "" : ":other"}`);
  const emph = (o: Record<string, number>) => units.map((u) => (u.id in o ? { ...u, emphasis: o[u.id] } : u));

  check("[P9h2] its own part's next by bench place, a set row as readily as a fact core: Varianz → Lagemaße (second on its bench; Median, a fact core, third)",
    eq(plan(["var", "ttest"], B(["var", "lage", "med", "sd"], ["ttest", "ci"]), R({ ttest: "fact", lage: "set", med: "fact", sd: "fact", ci: "fact" })), ["var→lage:set"]));
  check("…its own part's set row before another part's fact core",
    eq(plan(["var", "ttest"], B(["var", "lage"], ["ttest", "ci"]), R({ ttest: "fact", lage: "set", ci: "fact" })), ["var→lage:set"]));
  check("none ready in its own part: the best of any part by bench place, a fact core before a set row only on a tie (Interquartilsabstand and Lagemaße second on their benches)",
    eq(plan(["var", "ttest", "reg"], B(["var", "med"], ["ttest", "lage", "ci"], ["reg", "iqr"]), R({ ttest: "fact", reg: "fact", lage: "set", ci: "fact", iqr: "fact" })), ["var→iqr:fact:other"]));
  check("[P9h2] …a set row second on its bench before a fact core third on another (Lagemaße before Konfidenzintervall)",
    eq(plan(["var", "ttest", "reg"], B(["var", "med"], ["ttest", "lage", "ci"], ["reg", "iqr"]), R({ ttest: "fact", reg: "fact", lage: "set", ci: "fact" })), ["var→lage:set:other"]));
  // Konfidenzintervall and Interquartilsabstand both second on their bench, both T2, emphasis 1: the join's order picks
  // Konfidenzintervall; Interquartilsabstand's higher emphasis or its higher tier picks it instead.
  const tie = (us: HandoverUnit[]) => plan(["var", "ttest", "reg"], B(["var"], ["ttest", "ci"], ["reg", "iqr"]), R({ ttest: "fact", reg: "fact", ci: "fact", iqr: "fact" }), us);
  check("…equal places: the higher emphasis, then the higher tier, then the join's order",
    eq(tie(units), ["var→ci:fact:other"]) && eq(tie(units.map((u) => (u.id === "iqr" ? { ...u, emphasis: 3 } : u))), ["var→iqr:fact:other"])
    && eq(tie(units.map((u) => (u.id === "iqr" ? { ...u, tier: "T1" as const } : u))), ["var→iqr:fact:other"]));
  check("no ready candidate on any bench: the Kern keeps its place (no plan; P9g's repair and warnings take over)",
    eq(plan(["var", "ttest"], B(["var", "med"], ["ttest"]), R({ ttest: "fact" })), []) && eq(plan(["var"], [], R({ med: "fact" })), []));
  check("a ready unit off the bench never takes a place (Spannweite is no Reader proposal)",
    eq(plan(["var"], B(["var", "med"]), R({ spann: "fact" })), []));
  const barred = units.map((u) => ({ ...u, repeat: u.id === "sd", kernLocked: u.id === "lage", cardRev: u.id === "reg" ? 1 : 0 }));
  check("never a Kern, a likely repeat, a unit he locked or one whose card is committed: the next ready one takes it",
    eq(plan(["var", "ttest"], B(["var", "ttest", "sd", "lage", "reg", "med"]), R({ ttest: "fact", sd: "fact", lage: "fact", reg: "fact", med: "fact" }), barred), ["var→med:fact"]));
  check("…a Kern he locked or whose card is committed keeps its place, however ready the bench is",
    eq(plan(["lage", "reg"], B(["lage", "med"], ["reg", "sd"]), R({ med: "fact", sd: "fact" }), units.map((u) => ({ ...u, kernLocked: u.id === "lage", cardRev: u.id === "reg" ? 2 : 0 }))), []));
  check("a Kern the join chose as a prerequisite (on no bench) takes the best ready candidate of any part",
    eq(plan(["mod", "ttest"], B(["ttest", "ci", "med"]), R({ ttest: "fact", ci: "fact", med: "fact" })), ["mod→ci:fact:other"]));

  // [P9h2] One bench per unit: Median, benched by both parts, stays on the first part's bench only.
  const shared = B(["var", "med"], ["sd", "med"]);
  check("[P9h2] a unit two parts benched is the first part's only: Varianz takes Median, Standardabweichung keeps its place — with the parts listed the other way round too",
    eq(plan(["var", "sd"], shared, R({ med: "fact" })), ["var→med:fact"]) && eq(plan(["var", "sd"], [...shared].reverse(), R({ med: "fact" })), ["var→med:fact"]));
  check("[P9h2] own parts first: Standardabweichung, ranked first (emphasis 5) but without a candidate of its own, does not take Median ahead of Varianz",
    eq(plan(["var", "sd"], shared, R({ med: "fact" }), emph({ sd: 5 })), ["var→med:fact"]));
  // The parts in reading order whatever the stored order: reader:2 before reader:10 (not the keys' string order), a rest part last.
  const keyed: KernBenchPart[] = [{ part: "reader:rest:S", unitIds: ["sd", "med"] }, { part: "reader:10", unitIds: ["ttest", "med"] }, { part: "reader:2", unitIds: ["var", "med"] }];
  check("[P9h2] …the first part in reading order: reader:2 before reader:10, a source's rest part after both (Varianz → Median, though the others rank first)",
    eq(plan(["var", "ttest", "sd"], keyed, R({ med: "fact" }), emph({ sd: 9, ttest: 5 })), ["var→med:fact"]));
  // [follow-up 56d1e31] A source's rest parts by their first page (`planRestParts`), not the keys' string order („:10“ before
  // „:7“): a Word part read 4 pages a call — reader:0 p1–4, reader:rest:D p4–, reader:rest:D:7 p7–, reader:rest:D:10 p10– —,
  // Interquartilsabstand benched by reader:rest:D and :7, Median on p10 by :7 and :10.
  const rests: KernBenchPart[] = [
    { part: "reader:rest:D:10", unitIds: ["reg", "med"] }, { part: "reader:rest:D:7", unitIds: ["ttest", "iqr", "med"] },
    { part: "reader:0", unitIds: ["var", "lage"] }, { part: "reader:rest:D", unitIds: ["sd", "iqr"] },
  ];
  check("[follow-up 56d1e31] …a source's rest parts by their first page, the first rest part before them: Standardabweichung → Interquartilsabstand, t-Test → Median (:7 before :10, though Regressionsgerade ranks first) — with the parts listed the other way round too",
    eq(plan(["var", "sd", "ttest", "reg"], rests, R({ med: "fact", iqr: "fact" }), emph({ reg: 5 })), ["sd→iqr:fact", "ttest→med:fact"])
    && eq(plan(["var", "sd", "ttest", "reg"], [...rests].reverse(), R({ med: "fact", iqr: "fact" }), emph({ reg: 5 })), ["sd→iqr:fact", "ttest→med:fact"]),
    plan(["var", "sd", "ttest", "reg"], rests, R({ med: "fact", iqr: "fact" }), emph({ reg: 5 })));
  // Two Kerns without a candidate of their own that want one other part's candidate go in the Kern order.
  const lone = B(["var"], ["sd"], ["ttest", "med"]);
  check("two Kerns without a candidate of their own that want one candidate go in the Kern order: the higher emphasis takes it, the other keeps its place",
    eq(plan(["var", "sd", "ttest"], lone, R({ ttest: "fact", med: "fact" })), ["var→med:fact:other"])
    && eq(plan(["var", "sd", "ttest"], lone, R({ ttest: "fact", med: "fact" }), emph({ sd: 5 })), ["sd→med:fact:other"]));

  // [P9h2] Run 7's bench, in statistics (root rule 12): three parts of four proposals, the third part's first a Kern with a core,
  // Standardabweichung benched by the first part second and by the second part third.
  const run7 = B(["var", "sd", "iqr", "spann"], ["ttest", "lage", "sd", "skal"], ["reg", "ci", "med", "mod"]);
  const r7 = { sd: "fact", iqr: "fact", spann: "fact", lage: "set", skal: "set", reg: "fact", ci: "set", med: "fact", mod: "fact" } as Record<string, KernReadiness>;
  const k7 = ["var", "ttest", "reg"];
  check("[P9h2] run 7's two hand-overs unchanged: Varianz → Standardabweichung (a fact core), t-Test → Lagemaße (a set row), each its own part's next",
    eq(plan(k7, run7, R(r7)), ["var→sd:fact", "ttest→lage:set"]));
  check("[P9h2] run 7's first latent case: with Varianz ready, t-Test takes its own part's next, Lagemaße — not Standardabweichung (a fact core the first part benched)",
    eq(plan(k7, run7, R({ ...r7, var: "fact" })), ["ttest→lage:set"]));
  check("[P9h2] run 7's second latent case: an unready Regressionsgerade takes its own part's next, Konfidenzintervall — not Median (a fact core, third)",
    eq(plan(k7, run7, R({ ...r7, reg: null })), ["var→sd:fact", "ttest→lage:set", "reg→ci:set"]));

  // Order-free and settled: shuffled inputs give the same plan; a second pass over its result plans nothing.
  const kerns = ["var", "sd", "ttest", "mod"];
  const bench = B(["var", "lage", "med", "ttest"], ["sd", "ci", "iqr"], ["mod", "reg", "spann"]);
  const readiness = R({ ttest: "fact", lage: "set", med: "fact", ci: "set", iqr: "fact", reg: "fact" });
  const base = kernHandover(kerns, bench, readiness, units);
  check("[P9h2] a bigger bench: Varianz → Lagemaße, Standardabweichung → Konfidenzintervall, Modus → Regressionsgerade (each its own part's next by bench place)",
    eq(base.map((x) => `${x.from}→${x.to}:${x.how}`), ["var→lage:set", "sd→ci:set", "mod→reg:fact"]) && base.every((x) => x.own), base);
  let h = 7;
  const rnd = () => ((h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0) % 1000003) / 1000003;
  const shuffle = <T>(a: readonly T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const shuffled = Array.from({ length: 12 }, () => kernHandover(shuffle(kerns), shuffle(bench), new Map(shuffle([...readiness.entries()])), shuffle(units)));
  check("…the same plan for every order of the Kerns, the parts, the readiness entries and the units (12 shuffles)", shuffled.every((p) => eq(p, base)), shuffled.find((p) => !eq(p, base)));
  const latent = R({ ...r7, var: "fact", reg: null });
  const base7 = kernHandover(k7, run7, latent, units);
  const shuffled7 = Array.from({ length: 12 }, () => kernHandover(shuffle(k7), shuffle(run7), new Map(shuffle([...latent.entries()])), shuffle(units)));
  check("[P9h2] …and on run 7's bench with both latent cases at once (t-Test → Lagemaße, Regressionsgerade → Konfidenzintervall; 12 shuffles)",
    eq(base7.map((x) => `${x.from}→${x.to}`), ["ttest→lage", "reg→ci"]) && shuffled7.every((p) => eq(p, base7)), shuffled7.find((p) => !eq(p, base7)) ?? base7);
  const after = [...kerns.filter((id) => !base.some((x) => x.from === id)), ...base.map((x) => x.to)];
  check("…a second pass over the plan's result plans nothing", eq(kernHandover(after, bench, readiness, units), []));
}

// §3 The lines
console.log("the lines: KERN_HANDOVER and KERN_CORE");
{
  const sole = { kind: "fact" as const, page: 3, layer: coreLayer("text"), facet: "definition", text: "Median: teilt die geordnete Reihe in zwei Hälften", of: 1 };
  check("a hand-over names both units, whose bench, why (the pages its core waits on, its pages without a transcript) and the successor's core",
    kernHandoverLine("Varianz", "Median", true, { waiting: [4], unread: [5, 4] }, sole)
      === `${KERN_HANDOVER}: „Varianz“ → „Median“ (next on its part's bench) — no askable core among its kept facts (its core waits for his tap: p4; no transcript: p4, p5); its core: p3 text layer, definition: „Median: teilt die geordnete Reihe in zwei Hälften“ — its sole core fact`);
  check("…without a waiting core or an unread page, from another part's bench, a set row as the core",
    kernHandoverLine("Varianz", "Lagemaße", false, { waiting: [], unread: [] }, { kind: "set", name: "3 Lagemaße", members: 3 })
      === `${KERN_HANDOVER}: „Varianz“ → „Lagemaße“ (from another part's bench) — no askable core among its kept facts; its core: its set row „3 Lagemaße“ (3 members he recalls by name)`);
  check("c2's core line: a transcript formula one of two core facts; a set row on T1",
    kernCoreLine("Varianzanalyse", { kind: "fact", page: 7, layer: coreLayer("image"), facet: "formula", text: "F-Wert: QS zwischen geteilt durch QS innerhalb", of: 2 })
      === `${KERN_CORE}: „Varianzanalyse“ — p7 transcript, formula: „F-Wert: QS zwischen geteilt durch QS innerhalb“ — 1 of 2 core facts`
    && kernCoreLine("Lagemaße", { kind: "set", name: "3 Lagemaße", members: 3, tier: "T1" }) === `${KERN_CORE}: „Lagemaße“ — its set row „3 Lagemaße“ on T1 (3 members he recalls by name)`);
  check("the layers: a text line and a table row read „text“, a transcript line „transcript“, the figure path „figure“",
    coreLayer("text") === "text" && coreLayer("table_row") === "text" && coreLayer(null) === "text" && coreLayer("image") === "transcript" && coreLayer("figure") === "figure");
  const leads = [KERN_HANDOVER, KERN_CORE, KERN_CORE_GAP];
  check("the measure's three leads never open one another", leads.every((a) => leads.every((b) => a === b || !a.startsWith(b))), leads);
}

if (failures) {
  console.error(`\nconceptknowledge (P9h Kern hand-over): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptknowledge checks passed (P9h Kern hand-over)");
