// @suite conceptknowledge
// Konzept-Lernen team engine — the one tier settle with every memory row in the caps (FID-5, P9c; FID-6, P9d), pure;
// statistics and psychology content only (root rule 12). Ninth file of `npm run test:conceptknowledge`.
/*
 * What is pinned: §1 an askable set's row costs `facts.setRowSlots` tier slots and carries its bare
 * members, one T3 slot on T3; a row without a place drops them; [P9d] sets are divisible — each claim
 * member ranks on its own at one slot, with or without the row (the Skalenniveaus claims take T1 while
 * the row moves down); a set that is not askable has no row, its members rank as plain facts; the
 * parts of any set share ONE slot of their unit (as in the builder's rooms, P9c review); a member the
 * list recall never asks keeps a row, and a VALUE every member shares is no claim (P9c review,
 * `concept-fact-rows.ts › memberRowsOf`); the unit's room binds the studied tiers only (P9d: the
 * library takes the rest). §2 only a Kern unit's first core fact of each core facet stays on top, its
 * other core facts rank in the caps. §3 the Reader-T1 band holds a defining fact per slide and ONE
 * boundary fact — a contrast fact first, else a rule (always) —; a rule ranks 3, in dedupe too. §4 a
 * locked set fills the rooms ONCE, at its price. §5 the builder reduce: every set one slot of its
 * unit, its members none. FID-6's own pins (P9d): tests/test-concept-settle-p9d.ts.
 */
// SECTIONS (grep "^// §"):
//   §1 sets · §2 core facts · §3 band and rules · §4 locked sets · §5 the reduce's rooms (§6 FID-6: tests/test-concept-settle-p9d.ts)
import { factCapsOf, type FactCaps } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { preferCopy, type DupCopy } from "../src/lib/concepts/concept-fact-dedupe";
import { bandOf, factKindRank, isRuleFact, type RankedCandidate } from "../src/lib/concepts/concept-settle-rank";
import { ROOMY, ctxOf, fr, reply } from "./concept-settle-fixtures";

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
/** A bare list element: the set's name in SUBJECT, the member's name in VALUE (no row of its own). */
const element = (id: string, unitId: string, setId: string, setName: string, value: string, extra: Partial<SettleFact> = {}) =>
  F(id, unitId, 2, `${setName}: ${value}`, { type: "example", setId, slots: { subject: setName, relation: ":", value, keySlot: "value" }, ...extra });
/** A member named by its SUBJECT that states a claim of its own (a row of its own). */
const claim = (id: string, unitId: string, setId: string, subject: string, value: string, extra: Partial<SettleFact> = {}) =>
  F(id, unitId, 8, `${subject}: ${value}`, { setId, slots: { subject, relation: ":", value, keySlot: "subject" }, ...extra });
const set = (id: string, unitId: string, name: string, extra: Partial<SettleSet> = {}): SettleSet => ({ id, unitId, ordered: false, name, askable: true, ...extra });
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 3, t3: 3, t3PerPage: 3, perKernUnit: 6, perUnit: 3, figure: 2, ...extra });
const noteOf = (s: ReturnType<typeof settleTiers>, id: string) => s.updates.find((u) => u.factId === id)?.note;

// §1 sets
console.log("sets: one candidate, its members follow it");
{
  const lage = ["Median", "Modus", "Mittelwert"].map((v, i) => element(`m${i}`, "lage", "S1", "Lagemaße", v));
  const units = [U("lage", { emphasis: 1 }), U("str", { emphasis: 1, lectureId: "L2" })];
  const plain = [F("p1", "lage", 3, "Der Modus ist bei nominalen Daten bestimmbar"), F("s1", "str", 4, "Varianz: mittlere quadrierte Abweichung", { type: "definition", facet: "definition" })];
  const s = settleTiers([...lage, ...plain], units, caps({ t1: 4, perUnit: 2 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("an askable set's row carries its bare members: all at its tier, none with a row, its row two slots of T1 beside two facts",
    s.setTiers.S1 === "T1" && lage.every((m) => s.tiers[m.id] === "T1") && eq([...s.noRow].sort(), ["m0", "m1", "m2"]) && s.slots.T1 === 4 && s.tiers.p1 === "T1"
    && s.counts.T1 === 5, s);
  check("the price follows `facts.setRowSlots`: at three slots the set no longer fits T1 beside the two facts and takes T2",
    settleTiers([...lage, ...plain], units, caps({ t1: 4, perUnit: 2 }), { sets: [set("S1", "lage", "Lagemaße")], f: { setRowSlots: 3 } }).setTiers.S1 === "T2");
  const t3 = settleTiers(lage.map((m) => ({ ...m, tier: "T3" as const })), units, caps({ t3: 1, t3PerPage: 1 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("on T3 a set takes ONE T3 slot, whatever its members (the page bound is a fact's)", t3.setTiers.S1 === "T3" && t3.slots.T3 === 1 && lage.every((m) => t3.tiers[m.id] === "T3"), t3);
  const full = settleTiers([...lage, F("q", "str", 4, "Varianz ist nie negativ")], units, caps({ t1: 1, t2: 1, t3: 0 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("a set without a place is dropped with ALL its members (cap:<builder tier>), and named", eq(full.droppedSets, ["S1"]) && !("S1" in full.setTiers)
    && lage.every((m) => noteOf(full, m.id) === "cap:T1" && !full.tiers[m.id]) && full.tiers.q === "T1", full);
  const room = settleTiers([...lage, F("d", "lage", 3, "Lagemaße: beschreiben die Mitte einer Verteilung", { type: "definition", facet: "definition" }), F("e", "lage", 3, "Der Median halbiert die Verteilung")],
    [U("lage", { tier: "T1" })], caps({ t1: 6, perUnit: 2 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("the set takes ONE slot of its unit: the unit's definition and the set fill a two-slot unit; [P9d] the next fact goes to the library, never cap_unit",
    room.setTiers.S1 === "T1" && room.tiers.d === "T1" && room.tiers.e === "T3" && !room.updates.some((u) => u.note?.startsWith("cap_unit")), room);
  const tight = settleTiers([...lage, F("d", "lage", 3, "Lagemaße: beschreiben die Mitte einer Verteilung", { type: "definition", facet: "definition" })],
    [U("lage", { tier: "T1" })], caps({ t1: 6, perUnit: 1 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("…and when the unit's room is spent, the set row takes the library with its members (T3, one slot), never dropped for the room",
    tight.setTiers.S1 === "T3" && lage.every((m) => tight.tiers[m.id] === "T3") && !tight.droppedSets.length && tight.slots.T3 === 1, tight);

  // A course of claims about one SUBJECT is no list he recalls by name (`askable` false): no set row, its members are plain facts.
  const course = ["prüft eine Hypothese an Daten", "ist nur bei Zufallsstichproben zulässig", "liefert einen p-Wert"].map((v, i) =>
    F(`c${i}`, "test", 5 + i, `Signifikanztest ${v}`, { setId: "S2", slots: { subject: "Signifikanztest", relation: "", value: v, keySlot: "value" } }));
  const plainCourse = settleTiers(course, [U("test")], caps({ t1: 2, perUnit: 2 }), { sets: [set("S2", "test", "Ablauf eines Tests", { askable: false })] });
  check("a set that is not askable has no row: its members rank and fill the caps one by one (the rule first); they share ONE slot of their unit, so the third moves to T2, never cap_unit",
    !("S2" in plainCourse.setTiers) && !plainCourse.droppedSets.length && !plainCourse.noRow.length && plainCourse.tiers.c1 === "T1" && plainCourse.slots.T1 === 2
    && [plainCourse.tiers.c0, plainCourse.tiers.c2].filter((t) => t === "T1").length === 1 && plainCourse.counts.T2 === 1
    && !plainCourse.updates.some((u) => u.note?.startsWith("cap_unit")), plainCourse);
  // [P9c review] The builder is told a set takes one place of its unit (`reduceBuild`, rule 7); the settle charges the same.
  const steps = ["prüft eine Hypothese an Daten", "ist nur bei Zufallsstichproben zulässig", "liefert einen p-Wert", "vergleicht p mit alpha"].map((v, i) =>
    F(`k${i}`, "sig", 5 + i, `Signifikanztest ${v}`, { setId: "S5", slots: { subject: "Signifikanztest", relation: "", value: v, keySlot: "value" } }));
  const sigDef = F("sd", "sig", 4, "Signifikanztest: Verfahren zur Prüfung einer Hypothese", { type: "definition", facet: "definition" });
  const sig = settleTiers([sigDef, ...steps], [U("sig")], caps({ t1: 10, perUnit: 3 }), { sets: [set("S5", "sig", "Ablauf", { ordered: true, askable: false })] });
  check("…a definition and a four-step course in a three-slot unit: the course takes one unit slot, every step keeps its place (before: two dropped cap_unit)",
    sig.tiers.sd === "T1" && steps.every((k) => sig.tiers[k.id] === "T1") && sig.slots.T1 === 5 && !sig.updates.some((u) => u.status === "dropped"), sig);
  const sigTight = settleTiers([sigDef, ...steps, F("sx", "sig", 9, "Die Teststärke hängt vom Stichprobenumfang ab"), F("sy", "sig", 9, "Ein kleiner p-Wert beweist keinen großen Effekt")],
    [U("sig")], caps({ t1: 10, perUnit: 3 }), { sets: [set("S5", "sig", "Ablauf", { ordered: true, askable: false })] });
  check("…the unit's room still binds its other facts: definition, course and one more fact fill it, [P9d] the next takes the library",
    steps.every((k) => sigTight.tiers[k.id] === "T1") && [sigTight.tiers.sx, sigTight.tiers.sy].filter((t) => t === "T3").length === 1 && !sigTight.updates.some((u) => u.status === "dropped"), sigTight);

  // [P9c review] A member the list recall never asks keeps a row of its own, and the set pays for it.
  const mixed = [
    F("x1", "mix", 2, "Median", { setId: "S6", slots: { subject: "Median", relation: "", value: "", keySlot: "subject" } }),
    F("x2", "mix", 2, "Modus", { setId: "S6", slots: { subject: "Modus", relation: "", value: "", keySlot: "subject" } }),
    F("x3", "mix", 2, "Mittelwert: setzt Intervallskala voraus", { setId: "S6", type: "assumption", slots: { subject: "Mittelwert", relation: "setzt voraus", value: "Intervallskala", keySlot: "value" } }),
  ];
  const mix = settleTiers(mixed, [U("mix")], caps({ t1: 6 }), { sets: [set("S6", "mix", "Lagemaße")] });
  check("a mixed set (two bare names and a claim-type member the list recall never asks): the claim keeps a row and ranks on its own at a slot — row 2 + 1, the names none",
    mix.setTiers.S6 === "T1" && eq([...mix.noRow].sort(), ["x1", "x2"]) && mix.slots.T1 === 3 && mix.tiers.x3 === "T1", mix);
  const memberFirst = ["Median", "Modus", "Mittelwert"].map((v, i) =>
    F(`w${i}`, "mf", 2, `${v}: Lagemaß`, { type: "classification", setId: "S7", slots: { subject: v, relation: "ist ein", value: "Lagemaß", keySlot: "subject" } }));
  const mf = settleTiers(memberFirst, [U("mf")], caps({ t1: 6 }), { sets: [set("S7", "mf", "Lagemaße")] });
  check("a list written member-first (every VALUE the set's name, „Median – Lagemaß“): no claim of its own, so ONE set row at two slots (before: 2 + 3)",
    mf.setTiers.S7 === "T1" && mf.noRow.length === 3 && mf.slots.T1 === 2, mf);

  // The Skalenniveaus claim set (the exam judge's probe): four levels named by SUBJECT, each with its feature.
  const skalen = [
    claim("n", "skala", "S3", "Nominalskala", "Kategorien ohne Rangfolge"), claim("o", "skala", "S3", "Ordinalskala", "Rangfolge ohne gleiche Abstände"),
    claim("i", "skala", "S3", "Intervallskala", "gleiche Abstände ohne natürlichen Nullpunkt"), claim("v", "skala", "S3", "Verhältnisskala", "natürlicher Nullpunkt"),
  ];
  const def = F("def", "skala", 8, "Skalenniveau: bestimmt, welche Rechenoperationen zulässig sind", { type: "definition", facet: "definition" });
  const sk = settleTiers([def, ...skalen], [U("skala", { tier: "T1", emphasis: 2 })], caps({ t1: 7, perUnit: 2 }), { sets: [set("S3", "skala", "Skalenniveaus")] });
  check("Skalenniveaus: the definition first, the set row and four claim rows at ONE unit slot (row 2 + 4 claims) — never cap_unit",
    sk.tiers.def === "T1" && sk.setTiers.S3 === "T1" && skalen.every((m) => sk.tiers[m.id] === "T1") && sk.noRow.length === 0 && sk.slots.T1 === 7
    && !sk.updates.some((u) => u.note?.startsWith("cap_unit")), sk);
  const skTight = settleTiers([def, ...skalen], [U("skala", { tier: "T1", emphasis: 2 })], caps({ t1: 6, t2: 6, perUnit: 2 }), { sets: [set("S3", "skala", "Skalenniveaus")] });
  check("[P9d] …one slot short, the set is divided: the four claims keep T1 at a slot each, the set row moves to T2 (FID-6: a list never falls as one block)",
    skTight.tiers.def === "T1" && skTight.setTiers.S3 === "T2" && skalen.every((m) => skTight.tiers[m.id] === "T1") && skTight.slots.T1 === 5 && skTight.slots.T2 === 2
    && !skTight.updates.some((u) => u.note?.startsWith("cap_unit")), skTight);
}

// §2 core facts
console.log("core facts: the first of each core facet on top, the others in the caps");
{
  const kern = U("dep", { kind: "Clinical", kern: true, tier: "T1", emphasis: 0 });
  const s = settleTiers([
    F("d1", "dep", 5, "Depression: anhaltend gedrückte Stimmung", { core: true, type: "definition", facet: "definition" }),
    F("d2", "dep", 5, "Depression: Verlust von Interesse und Freude", { core: true, type: "definition", facet: "definition" }),
    F("c1", "dep", 6, "Depression Kriterium: mindestens zwei Wochen", { core: true, type: "criterion", facet: "criteria" }),
    F("x1", "angst", 7, "Angst: Erwartung einer Bedrohung", { type: "definition", facet: "definition" }),
  ], [kern, U("angst", { emphasis: 3, lectureId: "L2" })], caps({ t1: 1, t2: 2 }));
  check("the first definition and the first criterion are T1 on top (core 2); the second definition ranks in the caps behind a louder unit's fact (T2)",
    s.tiers.d1 === "T1" && s.tiers.c1 === "T1" && s.counts.core === 2 && s.tiers.x1 === "T1" && s.tiers.d2 === "T2" && s.slots.T1 === 1 && s.counts.T1 === 1, s);
  const alone = settleTiers([F("d1", "dep", 5, "Depression: anhaltend gedrückte Stimmung", { core: true, type: "definition", facet: "definition" }),
    F("k", "dep", 5, "Depression senkt die Konzentration")], [kern], caps({ t1: 1 }));
  check("[P9d] the core fact on top is the Kern's studied row; with no other unit its fact in the caps still takes the free T1 slot", alone.tiers.k === "T1" && alone.counts.core === 1, alone);
}

// §3 band and rules
console.log("the Reader-T1 band per slide; contrast first, else a rule; a rule ranks 3");
{
  const units = [U("aa", { tier: "T1", emphasis: 2 }), U("bb", { tier: "T1", emphasis: 1 }), U("loud", { emphasis: 4, lectureId: "L2" })];
  const s = settleTiers([
    F("a", "aa", 7, "Alpha-Fehler: Ablehnung einer wahren Nullhypothese", { type: "definition", facet: "definition", tier: "T2" }),
    F("b", "bb", 7, "Beta-Fehler: Beibehaltung einer falschen Nullhypothese", { type: "definition", facet: "definition", tier: "T2" }),
    F("l", "loud", 9, "Teststärke: Wahrscheinlichkeit, einen Effekt zu entdecken", { type: "definition", facet: "definition" }),
  ], units, caps({ t1: 2 }));
  check("[P9d] per slide: of two Reader-T1 definitions on one slide the first takes T1 by the band; the second takes the next as its unit's first studied row, ahead of a louder Reader-T2 unit",
    s.tiers.a === "T1" && s.tiers.b === "T1" && s.tiers.l === "T2", s);
  const r = settleTiers([
    F("a", "aa", 7, "Alpha-Fehler: Ablehnung einer wahren Nullhypothese", { type: "definition", facet: "definition", tier: "T2" }),
    F("rule", "bb", 7, "Ein Test ist nur bei Zufallsstichproben zulässig", { tier: "T2" }),
    F("l", "loud", 9, "Teststärke: Wahrscheinlichkeit, einen Effekt zu entdecken", { type: "definition", facet: "definition" }),
  ], units, caps({ t1: 2 }));
  check("a rule in the band keeps its place on a studied slide: it takes the second T1 slot ahead of the louder unit", r.tiers.a === "T1" && r.tiers.rule === "T1" && r.tiers.l === "T2", r);
  const cand = (key: string, facet: string, text: string, type = "property"): RankedCandidate =>
    ({ key, kind: "fact", unitId: "u", sourceId: "S", page: 1, rank: factKindRank({ type, text }), builder: "T2", slots: 1, carries: 1, text, fact: { type, facet, text }, setId: null, figure: false });
  const def = cand("def", "definition", "Konfidenzintervall: Bereich plausibler Werte", "definition");
  const contrast = cand("con", "distinction", "anders als der Punktschätzer ein Bereich");
  const rule = cand("rule", "properties", "gilt nur bei normalverteilten Daten");
  check("the band: the defining fact and ONE boundary fact — a contrast fact first, else the best rule; none for a unit not on T1, no definition once defined",
    eq([...bandOf([{ id: "u", tier: "T1" }], [def, contrast, rule], () => false)].sort(), ["con", "def"]) && eq([...bandOf([{ id: "u", tier: "T1" }], [def, rule], () => false)].sort(), ["def", "rule"])
    && bandOf([{ id: "u", tier: "T2" }], [def, rule], () => false).size === 0 && eq([...bandOf([{ id: "u", tier: "T1" }], [def, rule], () => true)], ["rule"]));
  const copy = (text: string): DupCopy => ({ core: false, figure: false, setMember: false, tier: "T2", type: "property", text, subject: "Median", relation: "", value: text, page: 2 });
  check("a rule ranks 3 (never a definition, an example or a step), and dedupe keeps the rule's copy over a plain one",
    factKindRank({ type: "property", text: "Der Median wird nicht von Ausreißern verzerrt" }) === 3 && isRuleFact({ type: "property", text: "nur bei ordinalen Daten" })
    && !isRuleFact({ type: "definition", text: "nur die Mitte" }) && !isRuleFact({ type: "example", text: "nicht bei Noten" })
    && preferCopy(copy("Der Median wird nicht von Ausreißern verzerrt"), copy("Der Median ist robust")) < 0);
}

// §4 locked sets
console.log("a locked set fills the rooms once, at its price");
{
  const members = ["Median", "Modus", "Mittelwert", "Quartil"].map((v, i) => element(`m${i}`, "lage", "S1", "Lagemaße", v, { locked: true, status: "verified" }));
  const s = settleTiers([...members, F("new", "lage", 3, "Der Median halbiert die Verteilung")], [U("lage")], caps({ t1: 3, perUnit: 2 }), { sets: [set("S1", "lage", "Lagemaße")] });
  check("a locked set of four: its row two slots of T1 and ONE slot of its unit — a new fact of the unit still takes the last T1 slot",
    s.setTiers.S1 === "T1" && s.tiers.new === "T1" && s.slots.T1 === 3 && !s.updates.some((u) => members.some((m) => m.id === u.factId)), s);
  const T2 = settleTiers([...members.map((m) => ({ ...m, tier: "T2" as const })), F("new", "lage", 3, "Der Median halbiert die Verteilung")], [U("lage")], caps({ t1: 0, t2: 2, t3: 0, perUnit: 2 }),
    { sets: [set("S1", "lage", "Lagemaße")] });
  check("…on T2 it spends two T2 slots: the new fact finds none and is dropped cap:T1", T2.slots.T2 === 2 && noteOf(T2, "new") === "cap:T1", T2);
}

// §5 the reduce's rooms
console.log("the builder reduce: every set one slot of its unit, its members none");
{
  const withSet = reduceBuild(reply([
    ...["Median", "Modus", "Mittelwert"].map((v, i) => fr(`F${i + 1}`, "U2", "example", "example", "Lagemaße", ":", v, 2, v, { set: "S1", tier: "T2" })),
    fr("F4", "U2", "properties", "property", "Varianz", "=", "mittlere quadrierte Abweichung", 3, "Varianz = mittlere quadrierte Abweichung", { tier: "T2" }),
    fr("F5", "U2", "properties", "property", "Standardabweichung", "=", "Wurzel aus der Varianz", 3, "Standardabweichung = Wurzel aus der Varianz", { tier: "T2" }),
  ], { sets: [{ key: "S1", unit: "U2", name: "Lagemaße", ordered: "no", size: "3", tier: "T2" }] }), ctxOf({ caps: { ...ROOMY, perUnit: 2 } }));
  const st = (k: string) => withSet.facts.find((x) => x.key === k);
  check("a new unordered set takes one slot of its two-slot unit (its three members none): one plain fact fits, the next is held cap_held:T2:unit",
    withSet.sets[0]?.status === "complete" && ["F1", "F2", "F3"].every((k) => st(k)?.status === "anchored") && st("F4")?.status === "anchored"
    && st("F5")?.status === "cap_held" && st("F5")?.note === "cap_held:T2:unit", withSet.facts.map((x) => `${x.key}:${x.status}:${x.note}`));
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (settle sets).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (settle sets).");
