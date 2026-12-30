// @suite conceptknowledge
// Konzept-Lernen team engine — the tier settle's FID-6 pins (P9d), pure; statistics and psychology content only (root
// rule 12). Tenth file of `npm run test:conceptknowledge` (split from tests/test-concept-settle-sets.ts along its size cap).
/*
 * What is pinned: a Reader-T1 unit's first row before any unit's second (lifted above its builder's tier;
 * a tap-pending fact buys none, an example only as its unit's last resort [P9e, call 4]), a unit's
 * definition opening it like a fresh slide, a list's claim pair, a set-like Kern's row as its core —
 * first on T1, [P9e, FID-4a] on top of the cap —, an outline fact only in
 * the library, the page bound for text facts only, a list's row before one of its own claims, locked facts
 * filling the rooms before the core (review P9D-COR-5).
 */
// SECTIONS (grep "^// §"):
//   §1 FID-6
import { factCapsOf, type FactCaps } from "../src/lib/concepts/concept-knowledge";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const U = (id: string, extra: Partial<SettleUnit> = {}): SettleUnit => ({ id, kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", ...extra });
const F = (id: string, unitId: string, pageNo: number, text: string, extra: Partial<SettleFact> = {}): SettleFact => ({
  id, unitId, sourceId: "S", page: pageNo, type: "property", facet: "properties", tier: "T1", status: "anchored", note: null, core: false,
  figure: false, figureCap: false, text, setId: null, slots: { subject: "", relation: "", value: text, keySlot: "subject" }, ...extra,
});
/** A member named by its SUBJECT that states a claim of its own (a row of its own). */
const claim = (id: string, unitId: string, setId: string, subject: string, value: string, extra: Partial<SettleFact> = {}) =>
  F(id, unitId, 8, `${subject}: ${value}`, { setId, slots: { subject, relation: ":", value, keySlot: "subject" }, ...extra });
const set = (id: string, unitId: string, name: string, extra: Partial<SettleSet> = {}): SettleSet => ({ id, unitId, ordered: false, name, askable: true, ...extra });
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 3, t3: 3, t3PerPage: 3, perKernUnit: 6, perUnit: 3, figure: 2, ...extra });

// §1 FID-6
console.log("FID-6: Reader-T1 breadth, pairs, a set-like Kern, outline facts, the library");
{
  // Every Reader-T1 unit gets one studied row before any unit's second — lifted above its builder's tier.
  const units = [U("loud", { tier: "T1", emphasis: 4 }), U("t1", { tier: "T1", lectureId: "L2" }), U("t2", { emphasis: 5, lectureId: "L3" })];
  const facts = [
    F("l1", "loud", 1, "Varianz: mittlere quadrierte Abweichung", { type: "definition", facet: "definition" }),
    F("l2", "loud", 2, "Die Varianz wächst mit der Streuung", { type: "direction" }),
    F("q", "t1", 3, "Der Interquartilsabstand ist robust gegen Ausreißer", { tier: "T3" }),
    F("x", "t2", 4, "Spannweite: größter minus kleinster Wert", { type: "definition", facet: "definition" }),
  ];
  const b = settleTiers(facts, units, caps({ t1: 2, t2: 2 }));
  check("a Reader-T1 unit's first studied row comes before any unit's second, above its builder's T3; the louder unit's second fact follows the Reader-T2 unit's first",
    b.tiers.l1 === "T1" && b.tiers.q === "T1" && b.tiers.x === "T2" && b.tiers.l2 === "T2", b);
  const example = F("e", "t1", 3, "Beispiel: Schulnoten", { type: "example", tier: "T3" }), tap = F("f", "t1", 5, "Kennwert aus dem Boxplot", { figure: true, figureCap: true, tier: "T3" });
  const ex = settleTiers([example, tap, facts[2], facts[3]], units, caps({ t1: 2, t2: 2 }));
  check("an example buys no breadth while its Reader-T1 unit has a fact he can study, a tap-pending fact never: the unit's own fact is lifted to its first row",
    ex.tiers.q === "T1" && ex.tiers.e === "T3" && ex.tiers.f === "T3" && ex.tiers.x === "T1", ex);
  const last = settleTiers([example, tap, facts[3]], units, caps({ t1: 2, t2: 2 }));
  check("[P9e, call 4] …but with nothing else he can study now the example is its Reader-T1 unit's last resort: it buys the first row (lifted above T3); the figure fact still waits",
    last.tiers.e === "T1" && last.tiers.f === "T3" && last.tiers.x === "T1" && last.slots.T1 === 2, last);

  // Slide breadth: a unit's first row by its own definition opens it even on a slide another unit studies; any
  // other first row there yields to one on a fresh slide.
  const opens = [U("mw", { tier: "T1", emphasis: 1 }), U("sd"), U("ks", { lectureId: "L2" })];
  const mw = F("m1", "mw", 1, "Mittelwert: Summe der Werte durch n", { type: "definition", facet: "definition" });
  const tab = F("k1", "ks", 2, "Kennwerte stehen in der Ergebnistabelle", { tier: "T2" });
  const sdDef = settleTiers([mw, F("s1", "sd", 1, "Standardabweichung: Wurzel der Varianz", { type: "definition", facet: "definition", tier: "T2" }), tab], opens, caps({ t1: 1, t2: 1 }));
  const sdDir = settleTiers([mw, F("s2", "sd", 1, "Die Standardabweichung wächst mit der Streuung", { type: "direction", tier: "T2" }), tab], opens, caps({ t1: 1, t2: 1 }));
  check("[P9d] a Reader-T2 unit's definition on a studied slide opens its unit like a fresh slide and wins by kind; a non-defining first row there yields to the fresh slide",
    sdDef.tiers.m1 === "T1" && sdDef.tiers.s1 === "T2" && sdDef.tiers.k1 === "T3" && sdDir.tiers.k1 === "T2" && sdDir.tiers.s2 === "T3", { sdDef: sdDef.tiers, sdDir: sdDir.tiers });

  // A Reader-T1 list of claims forms a pair: two claims studied against each other before other second rows.
  const lage = ["Median", "Modus", "Mittelwert"].map((v, i) => claim(`c${i}`, "lage", "S1", v, ["halbiert die Verteilung", "häufigster Wert", "Summe durch n"][i]));
  const pairUnits = [U("lage", { tier: "T1", emphasis: 1 }), U("other", { tier: "T1", emphasis: 3, lectureId: "L2" })];
  const pr = settleTiers([F("d", "lage", 7, "Lagemaße: beschreiben die Mitte", { type: "definition", facet: "definition" }), ...lage,
    F("o1", "other", 9, "Schiefe: Asymmetrie einer Verteilung", { type: "definition", facet: "definition" }), F("o2", "other", 10, "Schiefe ist bei Symmetrie null")],
    pairUnits, caps({ t1: 4, t2: 3, perUnit: 4 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("the list's pair: after both units' first rows two of its claims take T1 ahead of the louder unit's second fact (on a fresh slide); the third claim and the row follow",
    pr.tiers.d === "T1" && pr.tiers.o1 === "T1" && lage.filter((m) => pr.tiers[m.id] === "T1").length === 2 && pr.tiers.o2 !== "T1", pr);

  // A set-like Kern: its core facet is filled by a list, not by a core fact of its own — the list's row is its core,
  // placed first on T1, [P9e, FID-4a] on top of the cap like every other Kern core (P9d placed it inside).
  const arten = ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].map((v, i) =>
    F(`a${i}`, "skalen", 1, `Skalenniveaus: ${v}`, { type: "classification", facet: "definition", setId: "S4", slots: { subject: "Skalenniveaus", relation: ":", value: v, keySlot: "value" } }));
  const kernOf = (t1: number) => settleTiers([...arten, F("p", "skalen", 2, "Das Skalenniveau bestimmt zulässige Rechenoperationen"), F("y", "y", 3, "Quantil: Wert unter dem ein Anteil liegt", { type: "definition", facet: "definition" })],
    [U("skalen", { kind: "Construct", kern: true, tier: "T1" }), U("y", { tier: "T1", lectureId: "L2" })], caps({ t1, t2: 3 }), { sets: [set("S4", "skalen", "Skalenniveaus")] });
  const [roomy, tight] = [kernOf(4), kernOf(2)];
  check("a set-like Kern's row is its core (coreSets), T1 with its members on top of the cap (its members count as core): the cap keeps the Kern's other fact and the other unit",
    eq(roomy.coreSets, ["S4"]) && roomy.setTiers.S4 === "T1" && arten.every((m) => roomy.tiers[m.id] === "T1") && roomy.counts.core === 4 && roomy.slots.T1 === 2
    && roomy.tiers.p === "T1" && roomy.tiers.y === "T1", roomy);
  check("…a cap of its price no longer pays it: the other unit's first row and the Kern's second fact keep T1",
    eq(tight.coreSets, ["S4"]) && tight.slots.T1 === 2 && arten.every((m) => tight.tiers[m.id] === "T1") && tight.tiers.y === "T1" && tight.tiers.p === "T1", tight);

  // An outline line is never a definition: never core, never the band's, never T1/T2.
  const out = settleTiers([
    F("ol", "anaem", 5, "Streuungsmaße: Kennwerte der Streuung", { type: "definition", facet: "definition", core: true, outline: true }),
    F("oc", "anaem", 6, "Streuungsmaße reagieren auf Ausreißer"),
  ], [U("anaem", { kind: "Construct", kern: true, tier: "T1" })], caps({ t1: 3 }));
  check("an outline fact is no core fact and no band definition: the Kern waits (nothing on top), the fact takes the library; the unit's real fact its studied row",
    out.counts.core === 0 && out.tiers.ol === "T3" && out.tiers.oc === "T1", out);

  // The library: no unit room, the page bound for text facts only (a figure fact has the taps).
  const lib = settleTiers([...[0, 1, 2].map((i) => F(`t${i}`, "lib", 4, `Kennwert ${i} der Verteilung`, { tier: "T3" })),
    ...[0, 1].map((i) => F(`g${i}`, "lib", 4, `Abbildung ${i}: Histogramm`, { tier: "T3", figure: true, figureCap: true, status: "figure_pending" }))],
    [U("lib", { tier: "T3" })], caps({ t3: 10, t3PerPage: 2, perUnit: 1, figure: 5 }));
  check("T3 checks no unit room and bounds text facts by the page (two of three here) — the figure facts beside them are bounded by the taps only",
    ["t0", "t1", "t2"].filter((id) => lib.tiers[id] === "T3").length === 2 && lib.tiers.g0 === "T3" && lib.tiers.g1 === "T3", lib);

  // A list's row before one of its own claims at equal rank: it studies more facts a slot.
  const causes = [...["Stichprobenfehler", "Messfehler", "Auswahlfehler"].map((v, i) => F(`r${i}`, "ursache", 8, v, { type: "classification", setId: "S5", slots: { subject: v, relation: "", value: "", keySlot: "subject" } })),
    F("r3", "ursache", 8, "Rundungsfehler: Verlust von Nachkommastellen", { type: "classification", setId: "S5", slots: { subject: "Rundungsfehler", relation: ":", value: "Verlust von Nachkommastellen", keySlot: "subject" } })];
  const dense = settleTiers(causes, [U("ursache", { tier: "T1" })], caps({ t1: 2 }), { sets: [set("S5", "ursache", "Ursachen")] });
  check("a list's row (three bare names) before its one claim member at equal kind: the row takes the unit's first studied row, its names without rows",
    dense.setTiers.S5 === "T1" && eq([...dense.noRow].sort(), ["r0", "r1", "r2"]) && dense.tiers.r3 !== "T1", dense);

  // Review P9D-COR-5: locked facts fill the rooms before the core — a late settle (every earlier fact locked) never
  // overflows T1 or a unit's room with a set-like Kern's row or a new core fact.
  const late = [U("a", { tier: "T1" }), U("b", { tier: "T1" }), U("lm", { tier: "T1", kern: true })];
  const lockedT1 = [1, 2, 3, 4].map((i) => F(`L${i}`, i <= 2 ? "a" : "b", i, `Streuung, Aussage ${i}`, { locked: true, status: "verified" }));
  const lateNames = ["Median", "Modus", "Mittelwert"].map((v, i) => F(`n${i}`, "lm", 9, v, { type: "definition", facet: "definition", setId: "S6", slots: { subject: v, relation: "-", value: "-", keySlot: "subject" } }));
  const full = settleTiers([...lockedT1, ...lateNames], late, caps({ t1: 4 }), { sets: [set("S6", "lm", "Lagemaße")] });
  check("a late settle: four locked T1 facts fill a T1 cap of 4 — the set-like Kern's row is its core on top of it (FID-4a), and T1 stays at 4",
    full.slots.T1 === 4 && eq(full.coreSets, ["S6"]) && full.setTiers.S6 === "T1" && lockedT1.every((f) => full.tiers[f.id] === "T1"), full);
  const room = settleTiers([...[1, 2, 3].map((i) => F(`K${i}`, "k", i, `Varianz, Aussage ${i}`, { locked: true, tier: "T2", status: "verified" })),
    F("kc", "k", 5, "Varianz: mittlere quadrierte Abweichung", { type: "definition", facet: "definition", core: true })], [U("k", { tier: "T1", kern: true })], caps({ t1: 4, perKernUnit: 3 }));
  check("…a Kern unit whose room three locked facts fill takes no new core fact on top (it goes to the library)",
    room.tiers.kc === "T3" && room.counts.core === 0 && [1, 2, 3].every((i) => room.tiers[`K${i}`] === "T2"), room);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (settle FID-6).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (settle FID-6).");
