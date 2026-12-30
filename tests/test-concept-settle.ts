// @suite conceptknowledge
// Konzept-Lernen team engine — the rooms of an upload and its one tier settle (P9b Must 1, the
// Hämatologie run of 2026-09-28), pure; a statistics lecture laid out like the run's slides (a
// running deck header, a lead-in line, one-word list lines, a wrapped line, a hedge in a sibling
// clause, a picture-body slide, a figure slide: tests/concept-settle-fixtures.ts) — never its content (root rule 12). Sixth
// file of `npm run test:conceptknowledge`; the builder orders: tests/test-concept-settle-order.ts.
/*
 * What is pinned: §1 held and cap notes, the figure-tap rule, a call's room. §2 the builder reduce
 * since P9b: slots unquoted, no_content, ACCEPT, the miss reason, illegible marks, the figure path,
 * image anchors, dedupe (held, cap-dropped, A = B / B = A), every set one slot, held never
 * dropped. §4 settleTiers: core, the Reader-T1 guarantee,
 * breadth (the core on top a studied row, P9d), kind, emphasis (P9f: kind first), spread, the builder's tier as
 * ceiling, rooms (none on T3, P9d), locked facts, promotion, a set row and its members. §5 studied
 * coverage, the kind rank. The settle's sets (divisible since P9d), core facts in the caps, band,
 * pairs, set-like Kern, outline facts and locked sets: tests/test-concept-settle-sets.ts.
 */
// SECTIONS (grep "^// §"):
//   §1 rooms and notes · §2 builder reduce · §4 settle · §5 studied coverage and kinds (§3 builder order: the order file)
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { IMAGE_TEXT_MARK } from "../src/lib/concepts/concept-anchor";
import { factCapsOf, type BuiltFact, type FactCaps, type UploadFact } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { noContent, reversedPair, slotText } from "../src/lib/concepts/concept-fact-content";
import { builderRoomOf, builderTierOf, countsAsFigure, heldNote, isCapNote, settleTiers, unheldNote } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { studiedCoverage } from "../src/lib/concepts/concept-settle-coverage";
import { factKindRank } from "../src/lib/concepts/concept-settle-rank";
import { PAGES, ROOMY, ctxOf, fr, reply, stored } from "./concept-settle-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §1 rooms and notes
console.log("rooms and notes (heldNote, isCapNote, builderTierOf, countsAsFigure, builderRoomOf)");
{
  check("a held note keeps the soft reasons and the builder's tier; unheld gives the soft reasons back", heldNote("T1", "tier", "direction_ambiguous") === "direction_ambiguous,cap_held:T1:tier"
    && heldNote("T2", "unit", null) === "cap_held:T2:unit" && unheldNote("direction_ambiguous,cap_held:T1:tier") === "direction_ambiguous" && unheldNote("cap_held:T3:call") === null);
  check("cap notes: held, cap, cap:<tier>, cap_unit/cap_figure/cap_call/cap_set — never another note", ["cap_held:T1:tier", "cap", "cap:T3", "cap_unit:T1", "cap_figure:T2", "cap_call", "cap_set", "x,cap:T2"]
    .every(isCapNote) && !["capture", "anchor:not_found", "duplicate_of:f1", "slots:qualifier_missing:ca", null].some(isCapNote));
  check("the builder's tier: a held note's, a pre-P9b demotion's, else the stored tier", builderTierOf("T3", "cap_held:T1:tier") === "T1"
    && builderTierOf("T2", "demoted:T1") === "T1" && builderTierOf("T2", "direction_ambiguous") === "T2" && builderTierOf("T3", null) === "T3");
  check("a tap is a figure anchor or a textless or body-sparse page — never a label read on a text slide", countsAsFigure("[Abbildung S. 5: Streudiagramm]", PAGES[4])
    && countsAsFigure("Median liegt in der Box", PAGES[3]) && !countsAsFigure("x-Achse Alter", PAGES[4]) && !countsAsFigure("Varianz", undefined));
  const f = { ...CONCEPT_POLICY.facts, perKernUnit: 10, perUnit: 5, perBuilderCall: 16 };
  check("a call's room: each unit's cap less what it keeps, the emptiest per kind, the call ≤ the policy and the units' sum, never below 1",
    eq(builderRoomOf([{ id: "a", kern: true }, { id: "b", kern: false }, { id: "c", kern: false }], new Map([["a", 4], ["b", 5], ["c", 3]]), f), { call: 8, perKern: 6, perUnit: 2 })
    && eq(builderRoomOf([{ id: "a", kern: false }], new Map([["a", 9]]), f), { call: 1, perKern: 10, perUnit: 1 }));
}

// §2 builder reduce
console.log("builder reduce since P9b (reduceBuild)");
{
  const r = reduceBuild(reply([
    fr("F1", "U3", "definition", "definition", "Varianz", "\"=\"", "„mittlere quadrierte Abweichung“", 3, "Varianz = mittlere quadrierte Abweichung"),
    fr("F2", "U1", "definition", "classification", "Typ-I-Fehler", "Arten von", "Fehlern", 1, "2 Arten von Fehlern Typ-I-Fehler (α-Fehler, Fehlalarm)"),
    fr("F3", "U1", "definition", "definition", "Typ-I-Fehler", ":", "Fehlalarm", 1, "Typ-I-Fehler (α-Fehler, Fehlalarm)", { alsoCalled: "α-Fehler" }),
    fr("F4", "U2", "properties", "number", "Median", ":", "ca. 50 % der Werte liegen darunter", 2,
      "Median (Zentralwert): robust gegen Ausreißer, ca. 50 % der Werte liegen darunter", { alsoCalled: "Zentralwert" }),
    fr("F5", "U2", "definition", "definition", "Median", ":", "robust gegen Ausreißer", 2, "Median (Zentralwert): robust gegen Ausreißer", { alsoCalled: "Zentralwert" }),
    fr("F6", "U2", "example", "example", "Lagemaße", ":", "Modus", 2, "Modus"),
    fr("F7", "U2", "properties", "property", "Median", "ist", "robust gegen Ausreißer", 2, "robust gegen Ausreißer"),
    fr("F8", "U2", "properties", "property", "Median", "ist", "unabhängig von Extremwerten", 2, "Median ist unabhängig von Extremwerten"),
    fr("F9", "U6", "definition", "definition", "Konfidenzintervall", "", "Breite sinkt mit wachsendem n", 6, "Breite [unlesbar] mit wachsendem n"),
    fr("F10", "U4", "definition", "definition", "Boxplot", ":", "Median liegt in der Box", 4, "Median liegt in der Box"),
    fr("F11", "U5", "example", "example", "Streudiagramm", ":", "x-Achse Alter", 5, "x-Achse Alter"),
    fr("F12", "U5", "example", "number", "Streudiagramm", ":", "r = 0,82 bei n = 120 Personen", 5, "r = 0,82 bei n = 120 Personen"),
    fr("F13", "U6", "definition", "definition", "Konfidenzintervall", "", "Breite sinkt mit wachsendem n", 6, "Breite sinkt mit wachsendem n"),
    fr("F14", "U3", "definition", "definition", "mittlere quadrierte Abweichung", "=", "Varianz", 3, "Varianz = mittlere quadrierte Abweichung"),
    fr("F15", "U2", "definition", "classification", "Median", ":", "Lagemaße", 2, "Lagemaße: Median"),
    fr("F16", "U3", "definition", "definition", "Standardabweichung", "=", "Wurzel aus der Varianz", 3, "Standardabweichung = Wurzel aus der Varianz"),
  ]), ctxOf());
  const f = (key: string) => r.facts.find((x) => x.key === key) as BuiltFact;
  check("slots unquoted: a quoted „=“ is the sign again (F13 of the review)", f("F1").draft.relation === "=" && f("F1").draft.value === "mittlere quadrierte Abweichung"
    && f("F1").text === "Varianz = mittlere quadrierte Abweichung" && slotText(" „-“ ") === "" && slotText("\"->\"") === "->");
  check("a fact that only repeats the lead-in line is no content; its item line's feature is; a member under a real category is; a value below its subject is",
    f("F2").status === "dropped" && f("F2").note === "no_content" && f("F3").status === "anchored" && f("F15").status === "anchored" && f("F16").status === "anchored"
    && noContent({ subject: "Varianz", relation: ":", value: "Streuung", qualifier: "" }, "Varianz Streuung", { text: "Kennwerte\nVarianz\nStreuung", title: "Kennwerte" }, null) === false);
  check("ACCEPT: ALSO_CALLED for a subject key; a number key accepts its value only, the forms stay subject aliases",
    eq(f("F3").accept, [{ form: "Typ-I-Fehler", origin: "key" }, { form: "α-Fehler", origin: "page" }]) && f("F4").draft.keySlot === "value"
    && eq(f("F4").accept, [{ form: "ca. 50 % der Werte liegen darunter", origin: "key" }]) && eq(f("F4").draft.alsoCalled, ["Zentralwert"])
    && eq(f("F5").accept.map((a) => a.form), ["Median", "Zentralwert"]));
  check("a one-word list line is an anchor; a short phrase inside a line misses with the locator's reason", f("F6").status === "anchored" && f("F6").match === "exact"
    && f("F7").status === "dropped" && f("F7").note === "anchor:not_line_aligned" && f("F8").note === "anchor:not_found");
  check("an anchor resting on an illegible mark is none", f("F9").status === "dropped" && f("F9").note === "anchor:illegible");
  check("a body-sparse page: an anchor not in its text waits for his tap and costs one", f("F10").status === "figure_pending" && f("F10").anchorKind === "figure" && f("F10").risk);
  check("a figure's labels on a text slide wait for his tap; a number on that slide is text", f("F11").status === "figure_pending" && f("F12").status === "anchored"
    && f("F12").anchorKind === "text");
  check("a transcript line is an image anchor: risk, the pro verifier", f("F13").status === "anchored" && f("F13").anchorKind === "image" && f("F13").risk && f("F13").page === 6
    && PAGES[5].text.includes(IMAGE_TEXT_MARK));
  check("A = B and B = A are one fact", f("F14").status === "dropped" && f("F14").note === "duplicate"
    && reversedPair({ subject: "A", relation: "=", value: "B" }, { subject: "b", relation: "=", value: "a" }) && !reversedPair({ subject: "A", relation: "führt zu", value: "B" }, { subject: "B", relation: "führt zu", value: "A" }));
  const fits = reduceBuild(reply([fr("F1", "U5", "example", "example", "Streudiagramm", ":", "x-Achse Alter", 5, "x-Achse Alter"),
    fr("F2", "U4", "example", "example", "Boxplot", ":", "Streuung", 4, "[Abbildung S. 4: Box und Antennen]")]),
  ctxOf({ caps: { ...ROOMY, figure: 1 }, existing: [{ ...stored(f("F10")), id: "e-box" }] }));
  check("the figure taps count real figures only: a label read on a text slide still fits, a figure anchor over the taps is held",
    fits.facts[0].status === "figure_pending" && fits.facts[1].status === "cap_held" && fits.facts[1].note === "cap_held:T3:figure");
  check("noContent: a subject from the title is never flagged", !noContent({ subject: "Varianz", relation: ":", value: "Streuung", qualifier: "" }, "Streuung", { text: "Varianz\nStreuung", title: "Varianz" }, null));

  // Dedupe against held and cap-dropped facts (Must 1c): a gap build that reads the page again adds nothing.
  const heldStr: UploadFact = { ...stored(f("F1")), id: "h1", status: "cap_held", note: "cap_held:T1:tier" };
  const capDropped: UploadFact = { ...stored(f("F3")), id: "d1", status: "dropped", note: "cap:T2" };
  const again = reduceBuild(reply([
    fr("F1", "U3", "definition", "definition", "Varianz", "=", "mittlere quadrierte Abweichung", 3, "Varianz = mittlere quadrierte Abweichung"),
    fr("F2", "U2", "definition", "definition", "Typ-I-Fehler", ":", "Fehlalarm", 1, "Typ-I-Fehler (α-Fehler, Fehlalarm)"),
  ]), ctxOf({ mode: "gap", existing: [heldStr, capDropped] }));
  check("a copy of a held fact is a duplicate; of a cap-dropped fact too, without a reference to it", again.facts[0].note === "duplicate"
    && again.facts[1].note === "duplicate_of:d1" && again.references.length === 0);

  // Rooms: every set takes one slot of its unit (P9c; P9b: an ordered one only); over a room held, never dropped.
  const tight = reduceBuild(reply([
    fr("F1", "U2", "properties", "property", "Varianz", "=", "mittlere quadrierte Abweichung", 3, "Varianz = mittlere quadrierte Abweichung", { tier: "T2" }),
    fr("F2", "U2", "properties", "property", "Standardabweichung", "=", "Wurzel aus der Varianz", 3, "Standardabweichung = Wurzel aus der Varianz", { tier: "T2" }),
  ]), ctxOf({ caps: { ...ROOMY, perUnit: 2 }, existingSets: [{ unitId: "u-lage", ordered: false }] }));
  check("an unordered set takes one slot too; the fact over the unit's room is held at its builder's tier", tight.facts[0].status === "anchored"
    && tight.facts[1].status === "cap_held" && tight.facts[1].note === "cap_held:T2:unit" && tight.facts[1].draft.tier === "T2");

  // Core (P9b review FID-1, PQ-01): an example or a set member filed under the Kern unit's core facet is
  // no core fact (its builder's tier, no element of the core item); a member its set loses is plain, so core.
  const set2 = (key: string, tier = "T2") => ({ key, unit: "U3", name: "Streuungsmaße", ordered: "no", size: "2", tier });
  const kernRed = reduceBuild(reply([
    fr("F1", "U3", "definition", "example", "Varianz", "=", "mittlere quadrierte Abweichung", 3, "Varianz = mittlere quadrierte Abweichung", { tier: "T2" }),
    fr("F2", "U3", "definition", "definition", "Standardabweichung", "=", "Wurzel aus der Varianz", 3, "Standardabweichung = Wurzel aus der Varianz", { set: "S1" }),
    fr("F3", "U3", "definition", "definition", "wichtigster Streuungskennwert", ":", "Standardabweichung", 3, "wichtigster Streuungskennwert: Standardabweichung", { set: "S1" }),
  ], { sets: [set2("S1")] }), ctxOf());
  const lone = reduceBuild(reply([
    fr("F1", "U3", "definition", "definition", "Standardabweichung", "=", "Wurzel aus der Varianz", 3, "Standardabweichung = Wurzel aus der Varianz", { set: "S2" }),
    fr("F2", "U3", "definition", "definition", "Spannweite", "=", "Maximum minus Minimum", 3, "Spannweite = Maximum minus Minimum", { set: "S2" }),
  ], { sets: [set2("S2")] }), ctxOf());
  check("an example or a set member under a Kern unit's core facet is no core fact (its builder's tier); a member its set loses is core, T1",
    kernRed.facts.every((x) => !x.core && x.draft.tier === "T2") && kernRed.sets[0]?.status === "complete" && lone.sets[0]?.status === "dropped"
    && lone.facts[0].core && lone.facts[0].draft.tier === "T1" && lone.facts[0].draft.setKey === null,
    JSON.stringify([kernRed.facts.map((x) => [x.key, x.core, x.draft.tier, x.status]), lone.facts.map((x) => [x.key, x.core, x.draft.tier, x.status, x.note])]));
}

// §4 settle
console.log("the settle (settleTiers)");
{
  const U = (id: string, extra: Partial<SettleUnit> = {}): SettleUnit => ({ id, kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", ...extra });
  const F = (id: string, unitId: string, pageNo: number, text: string, extra: Partial<SettleFact> = {}): SettleFact => ({
    id, unitId, sourceId: "S", page: pageNo, type: "property", facet: "properties", tier: "T1", status: "anchored", note: null, core: false,
    figure: false, figureCap: false, text, setId: null, slots: { subject: "", relation: "", value: text, keySlot: "subject" }, ...extra,
  });
  const units = [
    U("kern", { kind: "Construct", kern: true, tier: "T1", emphasis: 4 }), U("t1unit", { tier: "T1", emphasis: 0, lectureId: "L2" }),
    U("loud", { emphasis: 3 }), U("quiet", { lectureId: "L3" }), U("lib", { tier: "T3", lectureId: "L3" }),
  ];
  const facts = [
    F("core1", "kern", 1, "Varianz: mittlere quadrierte Abweichung", { core: true, facet: "definition", type: "definition", status: "cap_held", note: "cap_held:T1:unit" }),
    F("k2", "kern", 1, "Varianz wächst mit der Streuung", { type: "direction" }),
    F("def", "t1unit", 9, "Median: mittlerer Wert der geordneten Reihe", { type: "definition", facet: "definition", tier: "T2" }),
    F("l1", "loud", 2, "Modus: häufigster Wert"),
    F("l2", "loud", 2, "Modus ist auch bei nominalen Daten bestimmbar"),
    F("l3", "loud", 3, "Modus kann mehrdeutig sein", { tier: "T2" }),
    F("q1", "quiet", 4, "Spannweite: größter minus kleinster Wert", { type: "classification", status: "cap_held", note: "direction_ambiguous,cap_held:T1:tier" }),
    F("q2", "quiet", 4, "Spannweite reagiert stark auf Ausreißer", { tier: "T3", note: "cap_held:T3:tier", status: "cap_held" }),
    F("q3", "quiet", 4, "Spannweite ist leicht zu berechnen", { tier: "T3", status: "cap_held", note: "cap_held:T3:tier" }),
    F("fig", "lib", 5, "Boxplot: Box vom ersten bis dritten Quartil", { tier: "T3", figure: true, figureCap: true, status: "cap_held", note: "cap_held:T3:figure" }),
    F("fig2", "lib", 6, "Boxplot: Antennen bis 1,5 IQR", { tier: "T3", figure: true, figureCap: true, status: "figure_pending" }),
  ];
  const caps: FactCaps = { ...factCapsOf(2), t2: 2, t3: 3, t3PerPage: 1, perKernUnit: 5, perUnit: 2, figure: 1 };
  const s = settleTiers(facts, units, caps);
  const up = (id: string) => s.updates.find((u) => u.factId === id);
  check("the Kern core is T1 on top of the cap, a held core promoted (its builder's tier kept: settled:T1)", s.tiers.core1 === "T1" && up("core1")?.status === "anchored" && s.promoted.includes("core1")
    && up("core1")?.note === "settled:T1");
  check("a Reader-T1 unit's definition is guaranteed a studied tier ahead of louder units, above its builder's T2", s.tiers.def === "T1");
  check("[P9d] breadth, then [P9f, call 2] the kind before the emphasis: the core fact on top is the Kern's studied row, so the quiet unit's classification takes the last T1 slot ahead of the loud unit's plain fact, the loud one's opens T2, slide breadth gives the loud unit's fact on its own slide the next — the Kern's second fact on its core's slide ends in the library",
    s.tiers.q1 === "T1" && s.tiers.l2 === "T2" && s.tiers.l3 === "T2" && s.tiers.k2 === "T3", JSON.stringify(s.tiers));
  check("never above the builder's tier: a T2 fact takes T2 at best, a T3 fact T3", s.tiers.l3 !== "T1" && (s.tiers.q2 === undefined || s.tiers.q2 === "T3"));
  check("[P9d] the unit's room binds the studied tiers only: the third fact of a two-slot unit goes to the library (T3), never cap_unit", s.tiers.l1 === "T3"
    && !s.updates.some((u) => u.note?.startsWith("cap_unit")));
  check("a kept held fact is promoted: anchored, its soft reason back in the note, its builder's tier kept", s.tiers.q1 !== undefined && up("q1")?.status === "anchored"
    && up("q1")?.note === "direction_ambiguous,settled:T1" && s.promoted.includes("q1"));
  check("T3 takes one fact a page here: the second from page 4 is dropped cap:T3", [s.tiers.q2, s.tiers.q3].filter(Boolean).length <= 1
    && s.updates.some((u) => (u.factId === "q2" || u.factId === "q3") && u.note === "cap:T3"));
  check("the figure taps: one real figure kept (figure_pending), the other dropped cap_figure:<tier>",
    [s.tiers.fig, s.tiers.fig2].filter(Boolean).length === 1 && s.updates.some((u) => u.status === "dropped" && u.note === "cap_figure:T3")
    && (s.tiers.fig === undefined || up("fig")?.status === "figure_pending") && !s.promoted.includes("fig"));
  check("counts: tiers within the caps, core apart", s.counts.T1 <= 2 && s.counts.T2 <= 2 && s.counts.T3 <= 3 && s.counts.core === 1
    && s.counts.dropped === s.updates.filter((u) => u.status === "dropped").length);
  check("input order does not matter", eq(settleTiers([...facts].reverse(), [...units].reverse(), caps).tiers, s.tiers)
    && eq(settleTiers([...facts].reverse(), units, caps).updates.map((u) => `${u.factId}:${u.tier}:${u.status}:${u.note}`).sort(), s.updates.map((u) => `${u.factId}:${u.tier}:${u.status}:${u.note}`).sort()));
  const spread = settleTiers([F("a1", "loud", 2, "Modus: häufigster Wert"), F("a2", "loud", 3, "Modus bei nominalen Daten"),
    F("b1", "quiet", 4, "Spannweite: Abstand der Extreme")], [U("loud", { lectureId: "L1" }), U("quiet", { lectureId: "L2" })], { ...caps, t1: 2, perUnit: 5 });
  check("spread: with equal emphasis and kind the second T1 slot goes to the other topic", spread.tiers.a1 === "T1" && spread.tiers.b1 === "T1" && spread.tiers.a2 === "T2");
  const locked = settleTiers([F("x1", "loud", 2, "Modus: häufigster Wert", { locked: true, status: "verified" }), F("x2", "loud", 3, "Modus bei nominalen Daten")],
    [U("loud")], { ...caps, t1: 1, t2: 0, t3: 0 });
  check("a locked fact keeps its tier and fills the room; the other finds none", locked.tiers.x1 === "T1" && !locked.updates.some((u) => u.factId === "x1")
    && locked.updates.find((u) => u.factId === "x2")?.note === "cap:T1");
  const member = (id: string, value: string) => F(id, "loud", 2, `Lagemaße: ${value}`, { type: "example", setId: "S1", slots: { subject: "Lagemaße", relation: ":", value, keySlot: "value" } });
  const sets = settleTiers([member("m1", "Median"), member("m2", "Modus"), F("p1", "loud", 2, "Modus: häufigster Wert"), F("p2", "loud", 3, "Modus: bei Nominaldaten")],
    [U("loud")], { ...caps, t1: 3, perUnit: 2 }, { sets: [{ id: "S1", unitId: "loud", ordered: false, name: "Lagemaße", askable: true }] });
  check("[P9d] a set row carries its bare members (no rows of their own) and ranks on its own: an example list buys no breadth and yields to the unit's facts; with the unit's room spent it takes the library",
    sets.tiers.p1 === "T1" && sets.tiers.p2 === "T1" && sets.setTiers.S1 === "T3" && sets.tiers.m1 === "T3" && sets.tiers.m2 === "T3" && sets.slots.T1 === 2 && sets.slots.T3 === 1
    && eq([...sets.noRow].sort(), ["m1", "m2"]), JSON.stringify(sets));

  // P9b review FID-3: a Reader-T1 Clinical unit's guarantee is its TYPE definition, never the
  // criterion that sorts first; breadth then gives the other units' first facts their place.
  const dep = settleTiers([
    F("crit", "dep", 5, "Depression Symptome: Antriebsmangel, Schlafstörung", { type: "criterion", facet: "criteria" }),
    F("def", "dep", 5, "Depression: anhaltend gedrückte Stimmung und Interessenverlust", { type: "definition", facet: "definition" }),
    ...[0, 1, 2, 3].map((i) => F(`x${i}`, `v${i}`, 6, `Begriff ${i} ist wichtig`)),
  ], [U("dep", { kind: "Clinical", tier: "T1", emphasis: 1 }), ...[0, 1, 2, 3].map((i) => U(`v${i}`, { emphasis: 1 }))], { ...caps, t1: 2, t2: 2, perUnit: 5 });
  check("the guarantee is the definition (T1), never the „Symptome:“ criterion; breadth: the other units' first facts next, the criterion after them",
    dep.tiers.def === "T1" && dep.tiers.crit === "T3" && dep.tiers.x0 === "T1" && dep.tiers.x1 === "T2" && dep.tiers.x2 === "T2", JSON.stringify(dep.tiers));
  // P9b review C6: core facts fill their Kern unit's room (the first of every core facet first), the rest `cap_unit:T1`.
  const room = settleTiers([
    ...[1, 2, 3].map((i) => F(`c${i}`, "gad", 7, `Angststörung Kriterium ${i}: Sorgen über sechs Monate`, { core: true, type: "criterion", facet: "criteria" })),
    F("d", "gad", 7, "Angststörung: übermäßige, anhaltende Sorgen", { core: true, type: "definition", facet: "definition" }),
  ], [U("gad", { kind: "Clinical", kern: true, tier: "T1" })], { ...caps, perKernUnit: 2 });
  check("core facts within their Kern unit's room: the definition and one criterion on T1; [P9d] the other two criteria go to the library, one a page here (the second dropped cap:T1)",
    room.tiers.d === "T1" && [1, 2, 3].filter((i) => room.tiers[`c${i}`] === "T1").length === 1 && [1, 2, 3].filter((i) => room.tiers[`c${i}`] === "T3").length === 1
    && room.updates.filter((u) => u.note === "cap:T1").length === 1 && room.counts.core === 2, JSON.stringify(room.updates));
  // P9b review C5: a settle retried after half its writes places every fact as the first one did.
  const once = settleTiers(facts, units, caps);
  const wrote = new Map(once.updates.map((u) => [u.factId, u]));
  const half = facts.map((x, i) => { const u = wrote.get(x.id); return u && i % 2 === 0 ? { ...x, tier: u.tier, status: u.status, note: u.note } : x; });
  const retry = settleTiers(half, units, caps);
  const sorted = (t: Record<string, string>) => Object.entries(t).sort();
  check("a retry after a partial write converges: the same places, the same drop notes (settled:<builder tier> keeps the builder's tier)",
    eq(sorted(retry.tiers), sorted(once.tiers)) && retry.updates.filter((u) => u.status === "dropped").every((u) => wrote.get(u.factId)?.note === u.note) && builderTierOf("T3", "settled:T1") === "T1",
    JSON.stringify([sorted(once.tiers), sorted(retry.tiers)]));
}

// §5 studied coverage and kinds
console.log("studied coverage (studiedCoverage) and the kind rank (factKindRank)");
{
  const units = [
    { id: "u1", name: "Varianz", lectureId: "L1", tier: "T1" as const }, { id: "u2", name: "Median", lectureId: "L1", tier: "T1" as const },
    { id: "u3", name: "Boxplot", lectureId: "L2", tier: "T2" as const }, { id: "u4", name: "Modus", lectureId: "L2", tier: "T1" as const },
  ];
  const cov = studiedCoverage(units, [
    { unitId: "u1", tier: "T1", teachable: true }, { unitId: "u1", tier: "T2", teachable: true }, { unitId: "u2", tier: "T3", teachable: true },
    { unitId: "u3", tier: "T2", teachable: true, setId: "s1" }, { unitId: "u3", tier: "T2", teachable: true, setId: "s1" }, { unitId: "u4", tier: "T1", teachable: false },
    { unitId: "zz", tier: "T1", teachable: true },
  ], [
    { conceptId: "u1", unitKind: "fact", unitId: "f1", tier: "T1" }, { conceptId: "u1", unitKind: "fact", unitId: "f2", tier: "T2" }, { conceptId: "u1", unitKind: "core", unitId: "u1", tier: "T1" },
    { conceptId: "u3", unitKind: "set", unitId: "s1", tier: "T2" }, { conceptId: "u2", unitKind: "fact", unitId: "f3", tier: "T3" },
  ], { setRowSlots: 2 });
  check("per topic: teachable facts by tier, units and studied units (T3 is the library); a unit set's rowless members count as studied, beside its set row",
    eq(cov.topics, [{ lectureId: "L1", t1: 1, t2: 1, t3: 1, units: 2, studiedUnits: 1, sets: 0, setMembers: 0 },
      { lectureId: "L2", t1: 0, t2: 2, t3: 0, units: 2, studiedUnits: 1, sets: 1, setMembers: 2 }]) && cov.studiedFacts === 4, JSON.stringify(cov.topics));
  check("memory rows per studied tier by kind, and their slots (a set row two, any other one; T3 none)",
    eq(cov.rows, { T1: { fact: 1, set: 0, core: 1, procedure: 0, slots: 2 }, T2: { fact: 1, set: 1, core: 0, procedure: 0, slots: 3 } }), JSON.stringify(cov.rows));
  check("Reader-T1 units without a studied fact are named", eq(cov.t1UnitsWithout, [{ id: "u2", name: "Median" }, { id: "u4", name: "Modus" }]));
  const k = (type: SettleFact["type"], text: string) => factKindRank({ type, text });
  check("kind rank: definition > classification > threshold with unit > mechanism > consequence > therapy > rest > example/step",
    k("definition", "Varianz: mittlere quadrierte Abweichung") === 6 && k("classification", "Typ-I-Fehler: falsch positiv") === 5
    && k("number", "Cutoff: IQ < 70") === 4 && k("property", "Dauer mindestens 6 Monate") === 4 && k("property", "Reliabilität 0,8") === 0
    && k("property", "Lernen hemmt das Vergessen") === 3 && k("property", "Schlafmangel führt zu Konzentrationsstörungen") === 2
    && k("property", "Behandlung: kognitive Verhaltenstherapie") === 1 && k("example", "Beispiel: Würfelwurf") === -1 && k("step", "1. Mittelwert berechnen") === -1);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (settle).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (settle).");
