// @suite conceptknowledge
// Konzept-Lernen team engine — the P9h5 part-B settle slot (runs 9–11's cross-lecture findings X3 and X4 (c)), pure; statistics
// content only (root rule 12). A file of `npm run test:conceptknowledge` once the integrator registers it.
/*
 * What is pinned, each rule beside the case it still refuses. Only the X3 rule that passed call 7's replay gate on runs 9–11 is
 * here: R-form. R-cap (a T2 tier of one TYPE capped while results wait) and R-slice (a list's claims one block on T1/T2) each moved
 * a topic's only studied row out on two lectures, and [P9h5 review, FID-1] R-pair, run alone on run 10, moved „diskret“ T1 → T2
 * and „kontinuierlich“ T2 → T3: all three left the code (the gate table: the errata and its review round).
 *   §1 The cue-form rule moved along the size cap (`concept-cue-forms.ts › baseCueForms`, `› REVERSE_KEY_WORDS`) answers as
 *      `team-items-reads.ts › cueFormsFor` without a redo; [R-form] `› asksAnyForm`: a SUBJECT key of more than six words with
 *      no VALUE or RELATION, an empty VALUE key ask no form; a six-word key, a long SUBJECT with a VALUE, a short VALUE key are
 *      asked. In the settle the first shape was library-only already (P9e: it says nothing beyond its SUBJECT); R-form adds a
 *      VALUE key left empty beside a RELATION that says something — it takes no studied slot and never blocks its unit's last
 *      resort, while the same fact with its VALUE is studied.
 *   §2 [R-pair left out] a „vs.“ unit settles as any unit: with one T1 slot one half takes it and the other stays T3, the same in
 *      every order of the facts; beside a louder unit one half is T1 and the other T2 (R-pair moved both to T2).
 *   §3 [X4 c; call 4] `concept-set-recall.ts › namedMembersOf`, `concept-settle-rank.ts › fillsCore`: ≥ 3 members he recalls by name — no outline
 *      line, no example, an ordered set's by distinct position — fill a core-less Kern's core whatever facet, TYPE or layer:
 *      an ordered 10-step process set of transcript sequence steps on a Method Kern is its core in the settle (`coreSets`, on
 *      top) and in the hand-over (`concept-kern-handover.ts › kernReady` „set“); a 2-member set, an example list, three outline
 *      members, two alternatives at one position with one other step and a single picture box do not; [P9h5 review, FID-7] an
 *      ordered set with every POS counts its recall's members (positions 1, 3, 5: none).
 *   §4 [P9h5 review, FID-6] `concept-set-name.ts › printedSetName` with `› runningTitles`: a title ≥ 4 pages carry never names a
 *      list (run 11's I–IV typology was „Psychosomatik“, the deck's name) — the unit's name instead; a title printed less often stays.
 */
// SECTIONS (grep "^// §"):
//   §1 Cue forms and R-form · §2 R-pair left out · §3 A named set as a Kern's core · §4 A list's name is never a running title
import { factCapsOf, type FactCaps } from "../src/lib/concepts/concept-knowledge";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { NAMED_CORE_MIN, fillsCore } from "../src/lib/concepts/concept-settle-rank";
import { namedMembersOf } from "../src/lib/concepts/concept-set-recall";
import { REVERSE_KEY_WORDS, asksAnyForm, baseCueForms } from "../src/lib/concepts/concept-cue-forms";
import { cueFormsFor } from "../src/lib/quiz/team-items-reads";
import { kernReady, type ReadyFact } from "../src/lib/concepts/concept-kern-handover";
import { RUNNING_TITLE_PAGES, printedSetName, runningTitles } from "../src/lib/concepts/concept-set-name";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const U = (id: string, extra: Partial<SettleUnit> = {}): SettleUnit => ({ id, kind: "Definition", kern: false, tier: "T1", emphasis: 0, lectureId: "L1", ...extra });
const F = (id: string, unitId: string, pageNo: number, subject: string, value: string, extra: Partial<SettleFact> = {}): SettleFact => ({
  id, unitId, sourceId: "S", page: pageNo, type: "property", facet: "properties", tier: "T1", status: "anchored", note: null, core: false, figure: false,
  figureCap: false, text: `${subject}: ${value}`.trim(), setId: null, slots: { subject, relation: ":", value, keySlot: "subject" }, anchor: `${subject}: ${value}`, ...extra,
});
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 0, t3PerPage: 12, perKernUnit: 10, perUnit: 5, figure: 4, ...extra });
const tierOf = (s: { tiers: Record<string, string> }, id: string) => s.tiers[id] ?? "-";
/** Every order of a few facts (a rotation and a reversal each): the settle must not care. */
const orders = <T,>(xs: readonly T[]): T[][] => [xs.slice(), xs.slice().reverse(), [...xs.slice(1), xs[0]], [...xs.slice(2), ...xs.slice(0, 2)]];

// §1 Cue forms and R-form
console.log("the cue-form rule in concepts (moved along the size cap) and R-form: no cue form, no studied slot");
{
  const row = (keySlot: "subject" | "value", subject: string, value: string, relation = ":") => ({ type: "property" as const, keySlot, subject, relation, value, unsuitable: [] as string[] });
  const seven = "Anteil der Varianz, den das Modell erklärt";            // 7 words
  const six = "Anteil der durch das Modell erklärten";                    // 6 words
  const nine = "Wahrscheinlichkeit eines Fehlers erster Art bei wahrer Nullhypothese und Test";
  const cases = [row("subject", "Varianz", "mittlere quadrierte Abweichung"), row("subject", seven, "R²"), row("subject", six, "", ""), row("value", "Median", "Zentralwert"),
    row("value", "Varianz", "mittlere quadrierte Abweichung vom Mittelwert aller Messwerte"), row("subject", nine, "", "")];
  check("`baseCueForms` answers as `cueFormsFor` without a redo, the six-word boundary of a reverse key included (`REVERSE_KEY_WORDS` 6)",
    REVERSE_KEY_WORDS === 6 && cases.every((c) => eq(baseCueForms(c), cueFormsFor({ ...c, unsuitable: [] }))) && eq(baseCueForms(cases[2]), ["reverse"]) && eq(baseCueForms(cases[1]), ["forward"]),
    cases.map((c) => [baseCueForms(c), cueFormsFor({ ...c, unsuitable: [] })]));
  check("[R-form] a 9-word SUBJECT key without VALUE or RELATION, an empty VALUE key: no cue form (`asksAnyForm`)",
    !asksAnyForm({ keySlot: "subject", subject: nine, relation: "", value: "" }) && !asksAnyForm({ keySlot: "value", subject: "Median", relation: ":", value: "-" }));
  check("…a six-word SUBJECT key without VALUE (reverse), a long SUBJECT with a VALUE (forward), a short VALUE key (reverse) are asked",
    asksAnyForm({ keySlot: "subject", subject: six, relation: "", value: "" }) && asksAnyForm({ keySlot: "subject", subject: nine, relation: ":", value: "α" })
    && asksAnyForm({ keySlot: "value", subject: "Median", relation: ":", value: "Zentralwert" }));
  // The settle: a Reader-T1 unit's formless fact — a VALUE key left empty beside a RELATION that says something, so it says more than
  // its SUBJECT (P9e's library-only rule does not hold it) — takes no studied slot, whatever the room; with its VALUE it takes one.
  const relation = "wird vor der Datenerhebung festgelegt";
  const formless = F("fl", "alpha", 3, "Signifikanzniveau", "", { slots: { subject: "Signifikanzniveau", relation, value: "-", keySlot: "value" } });
  const formed = F("fd", "alpha", 3, "Signifikanzniveau", "5 %", { slots: { subject: "Signifikanzniveau", relation, value: "5 %", keySlot: "value" } });
  const alone = settleTiers([formless], [U("alpha")], caps({ t1: 5, t2: 5 }));
  const both = orders([formless, formed]).map((fs) => settleTiers(fs, [U("alpha")], caps({ t1: 5, t2: 5 })));
  check("[R-form] the settle keeps a formless fact on T3 with T1 and T2 empty; the same fact with its VALUE takes T1 (every order)",
    tierOf(alone, "fl") === "T3" && alone.slots.T1 === 0 && both.every((r) => tierOf(r, "fl") === "T3" && tierOf(r, "fd") === "T1"), [alone.tiers, both.map((r) => r.tiers)]);
  // [call 4's last resort] A formless fact does not count as a unit's studyable candidate: its example is still the last resort.
  const ex = F("ex", "alpha", 3, "Fehler erster Art", "eine faire Münze wird als gezinkt beurteilt", { type: "example", facet: "example" });
  const last = settleTiers([formless, ex], [U("alpha")], caps({ t1: 1 }));
  const asked = settleTiers([{ ...formless, slots: { ...formless.slots, value: "5 %" } }, ex], [U("alpha")], caps({ t1: 1 }));
  check("[R-form] …nor blocks its unit's last resort: beside a formless fact the example takes T1; beside an asked fact it does not",
    tierOf(last, "ex") === "T1" && tierOf(last, "fl") === "T3" && tierOf(asked, "fl") === "T1" && tierOf(asked, "ex") === "T3", [last.tiers, asked.tiers]);
}

// §2 R-pair left out
console.log("R-pair is not built (the review's FID-1: alone on run 10 it pushed another distinction's halves apart): a contrast unit settles as any unit");
{
  const risk = U("risk", { name: "Absolutes vs. relatives Risiko" });
  const abs = F("abs", "risk", 17, "absolute Risikoreduktion", "von 5 auf 4 in 1.000, also 0,1 Prozentpunkte", { type: "result", facet: "definition" });
  const rel = F("rel", "risk", 17, "relative Risikoreduktion", "20 Prozent (von 5 auf 4)", { type: "result", facet: "definition" });
  const other = F("oth", "var", 25, "Variable", "Menge von Merkmalsausprägungen (mind. 2)", { type: "definition", facet: "definition" });
  const units = [risk, U("var", { name: "Variable", emphasis: 3 })];
  const one = orders([abs, rel]).map((fs) => settleTiers(fs, [risk], caps({ t1: 1, t2: 0 })));
  check("one T1 slot: one half takes it and the other stays T3 — no block holds the pair back, the same half in every order of the facts",
    one.every((r) => [tierOf(r, "abs"), tierOf(r, "rel")].sort().join() === "T1,T3" && tierOf(r, "abs") === tierOf(one[0], "abs")), one.map((r) => r.tiers));
  const loud = orders([abs, rel, other]).map((fs) => settleTiers(fs, units, caps({ t1: 2, t2: 2 })));
  check("…two T1 slots after the louder unit: one half beside it on T1, the other on T2 (R-pair moved both to T2 together)",
    loud.every((r) => tierOf(r, "oth") === "T1" && [tierOf(r, "abs"), tierOf(r, "rel")].sort().join() === "T1,T2"), loud.map((r) => r.tiers));
}

// §3 A named set as a Kern's core
console.log("X4 (c), call 4: ≥ 3 members he recalls by name fill a core-less Kern's core, whatever facet, TYPE or layer");
{
  const STEPS = ["Fragestellung", "Hypothesenbildung", "Festlegung des Signifikanzniveaus", "Wahl der Teststatistik", "Stichprobenziehung", "Datenerhebung",
    "Berechnung der Teststatistik", "Bestimmung des p-Werts", "Testentscheidung", "Interpretation"];
  const step = (label: string, i: number, extra: Partial<SettleFact> = {}): SettleFact => F(`s${i + 1}`, "test", 12, label, "", {
    type: "sequence", facet: "logic", setId: "proc", picture: true, slots: { subject: label, relation: "", value: "", keySlot: "subject" }, anchor: label, ...extra,
  });
  const ten = STEPS.map((l, i) => step(l, i));
  const rowsOf = (fs: readonly SettleFact[]) => fs.map((f) => ({ ...f.slots, type: f.type, outline: f.outline }));
  check("`namedMembersOf`: 10 transcript steps of an ordered process are 10 named members; `fillsCore` takes them on a Method Kern (no core facet, no core TYPE)",
    NAMED_CORE_MIN === 3 && namedMembersOf(rowsOf(ten), true) === 10 && fillsCore("Method", ten, namedMembersOf(rowsOf(ten), true)) && !fillsCore("Method", ten));
  const two = ten.slice(0, 2);
  const examples = ["Körpergröße", "Reaktionszeit", "Intelligenzquotient", "Einkommen"].map((l, i) => F(`e${i}`, "test", 13, l, "", {
    type: "example", facet: "example", setId: "ex", slots: { subject: l, relation: "", value: "", keySlot: "subject" } }));
  const outlined = ten.slice(0, 3).map((f) => ({ ...f, outline: true }));
  check("…a 2-member set, an example list and three outline members do not",
    !fillsCore("Method", two, namedMembersOf(rowsOf(two), true)) && !fillsCore("Method", examples, namedMembersOf(rowsOf(examples)))
    && !fillsCore("Method", outlined, namedMembersOf(rowsOf(outlined), true)), [namedMembersOf(rowsOf(two), true), namedMembersOf(rowsOf(examples)), namedMembersOf(rowsOf(outlined), true)]);
  const fork = [{ ...rowsOf(ten)[0], pos: 1 }, { subject: "einseitig testen", relation: "", value: "", keySlot: "subject", type: "sequence", pos: 2 }, { subject: "zweiseitig testen", relation: "", value: "", keySlot: "subject", type: "sequence", pos: 2 }];
  check("…two alternatives at one position count once in an ordered set (3 members, 2 positions: no core); unordered, or a third position, they count",
    namedMembersOf(fork, true) === 2 && !fillsCore("Method", [], namedMembersOf(fork, true)) && namedMembersOf(fork, false) === 3
    && namedMembersOf([...fork, { ...rowsOf(ten)[2], pos: 3 }], true) === 3, [namedMembersOf(fork, true), namedMembersOf(fork, false)]);
  const box = step("Berechnung der Teststatistik", 0, { setId: null, facet: "definition", type: "step" });
  check("…a single picture box still does not (P9h decision 2: a flowchart box is never core)", !fillsCore("Method", [box], namedMembersOf(rowsOf([box]))) && !fillsCore("Method", [box]));
  // [P9h5 review, FID-7] an ordered set with every POS counts the members of its recall (the longest run of consecutive positions)
  const at = (ps: number[]) => ps.map((p, i) => ({ ...rowsOf(ten)[i], pos: p }));
  check("[FID-7] positions 1, 3, 5 are no recall: no named members, no core; 1, 2, 4 recall two (no core); 1, 2, 3, 5 recall three (a core)",
    namedMembersOf(at([1, 3, 5]), true) === 0 && !fillsCore("Method", [], namedMembersOf(at([1, 3, 5]), true)) && namedMembersOf(at([1, 2, 4]), true) === 2
    && namedMembersOf(at([1, 2, 3, 5]), true) === 3 && fillsCore("Method", [], namedMembersOf(at([1, 2, 3, 5]), true)) && namedMembersOf(at([1, 3, 5]), false) === 3,
    [namedMembersOf(at([1, 3, 5]), true), namedMembersOf(at([1, 2, 4]), true)]);
  // The settle: the Kern's set row is its core on top of the caps; a 2-step set is no core set.
  const kern = U("test", { kind: "Method", kern: true, name: "Ablauf eines Hypothesentests" });
  const procSet: SettleSet = { id: "proc", unitId: "test", ordered: true, name: "Ablauf eines Hypothesentests", askable: true };
  const settled = orders(ten).map((fs) => settleTiers(fs, [kern], caps({ t1: 4 }), { sets: [procSet] }));
  const short = settleTiers(two, [kern], caps({ t1: 4 }), { sets: [procSet] });
  check("[settle] the 10-step set is the Method Kern's core: `coreSets`, its row T1 on top (no T1 slot spent), in every order of the steps",
    settled.every((r) => eq(r.coreSets, ["proc"]) && r.setTiers.proc === "T1" && r.slots.T1 === 0 && ten.every((f) => tierOf(r, f.id) === "T1")), settled.map((r) => [r.coreSets, r.slots]));
  check("…a 2-step set is no core set: its row competes inside the caps (2 T1 slots)", eq(short.coreSets, []) && short.setTiers.proc === "T1" && short.slots.T1 === 2, [short.coreSets, short.slots]);
  // The hand-over: the same rule reads the stored facts (`kernReady` → „set“).
  const pages = new Map([["S|12", { title: "Ablauf eines Hypothesentests", text: `Ablauf eines Hypothesentests\n${STEPS.join("\n")}` }]]);
  const ready = (fs: readonly SettleFact[]): ReadyFact[] => fs.map((f, i) => ({ conceptId: "test", status: "anchored", muted: false, facet: f.facet, type: f.type, setId: f.setId,
    subject: f.slots.subject, value: f.slots.value, anchor: f.anchor ?? "", sourceId: "S", page: 12, keySlot: "subject", anchorKind: "image", setPos: i + 1 }));
  const sets = [{ id: "proc", unitId: "test", ordered: true }];
  check("[hand-over] `kernReady`: the 10-step transcript set makes the Method Kern ready by its set („set“); 2 steps, one picture box: none",
    kernReady({ id: "test", kind: "Method" }, ready(ten), sets, pages) === "set" && kernReady({ id: "test", kind: "Method" }, ready(two), sets, pages) === null
    && kernReady({ id: "test", kind: "Method" }, ready([box]), sets, pages) === null);
}

// §4 A list's name is never a running title
console.log("[P9h5 review, FID-6] a list is never named by a running title (its unit's name instead), the page's own heading kept");
{
  const pg = (n: number, title: string, text: string) => ({ sourceId: "S", page: n, title, text: `${title}\n${text}`, tableText: "" });
  const deck = [1, 2, 3, 4, 5].map((n) => pg(n, "Deskriptive Statistik", n === 3 ? "Nominalskala\nOrdinalskala\nIntervallskala\nVerhältnisskala" : "Kennwerte"));
  const members = ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].map((subject) => ({ anchor: subject, subject, page: deck[2] }));
  const running = runningTitles(deck);
  check("`runningTitles`: a title on ≥ 4 pages; the list's builder NAME, its heading and the slide title „Deskriptive Statistik“ give way to the unit's name",
    RUNNING_TITLE_PAGES === 4 && running.has("deskriptive statistik") && printedSetName("Deskriptive Statistik", members, "Skalenniveaus", running) === "Skalenniveaus"
    && printedSetName("Deskriptive Statistik", members, "Skalenniveaus") === "Deskriptive Statistik", [...running]);
  const own = [pg(6, "Skalenniveaus", "Nominalskala\nOrdinalskala"), ...deck];
  check("…a title on fewer pages stays a list name („Skalenniveaus“ printed once); a running unit name gives way to nothing (the heading stays)",
    printedSetName("Skalenniveaus", [{ anchor: "Nominalskala", subject: "Nominalskala", page: own[0] }], "Deskriptive Statistik", runningTitles(own)) === "Skalenniveaus"
    && printedSetName("Deskriptive Statistik", members, "Deskriptive Statistik", running) === "Deskriptive Statistik");
}

if (failures) {
  console.error(`\nconceptknowledge (P9h5b settle): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptknowledge (P9h5b settle): all checks passed");
