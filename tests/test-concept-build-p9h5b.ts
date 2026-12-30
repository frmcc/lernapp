// @suite conceptknowledge
// Konzept-Lernen P9h5 (part B), pure: an order-free dedupe that keeps a Kern's list, a Theory's classification, Clinical examples,
// Method criteria, ordered sets with alternatives, every KIND's facets in the gap rule, read pages in no unit.
/**
 * Statistics only (root rule 12), shaped like what runs 9–11 failed on (ORCHESTRATOR-NOTES „Real-run findings — eleventh live
 * run …“: X4, X6, X8, SYS10-8; the evidence is in the src comments). No database, no model call. The measure's two build lines:
 * tests/test-concept-team-build-lines-p9h5b.ts.
 *   §1 X4 (a) `concept-fact-dedupe.ts › dedupeFacts` through `concept-build-reduce.ts › reduceBuild`, both builder orders: a Kern
 *      keeps its four-member set against a Reader-T2 twin (the twin's stored set moves whole); three of four covered: the same live
 *      facts and askable sets; a plain T2 copy loses to the Kern's (`› unitRank`); still refused: a locked or verified stored copy
 *      loses, a Study's result yields (`FACET_OWNER` first), a stored set member yields within its own unit.
 *   §2 X4 (b), X8: a Theory's classification under `classification`, never core (its claim stays core); a Clinical example and a
 *      Method criterion kept, never core; still refused: a type without a facet of its unit; `KIND_FACETS` + 3, `CORE_FACETS` as is.
 *   §3 SYS10-8 `concept-set-name.ts › orderedMisfits`, `› overPositionCap`, `› setStatusOf`: alternatives at one POS, cap and status
 *      by distinct positions, a missing position partial; still refused: a POS past its bound, a position above an earlier step.
 *   §4 `CONCEPT_BUILD` rule 14 = `KIND_FACETS` for every KIND (DE = EN; no Mirrors row: the team note has no room); the family blocks.
 *   §5 X6 `concept-knowledge.ts › computeCoverage`: a read page in no unit and no skip is content at any word count
 *      (`LOOSE_MIN_WORDS` 1); still refused: a textless one without a transcript; run 11's p6 shape (a restated page) unplanned, named.
 */
// SECTIONS (grep "^// §"):
//   §1 order-free dedupe · §2 Theory classification, Clinical example, Method criteria · §3 ordered sets · §4 rule 14
//   §5 read pages in no unit
import { CARD_KINDS, CORE_FACETS, KIND_FACETS, isCoreFactOf, type FactStatus } from "../src/lib/concepts/concept-facts";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { computeCoverage, factCapsOf, type BuildUnit, type BuilderFactReply, type BuilderReply, type BuiltFact, type KnowledgePage, type UploadFact } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { dedupeFacts, unitRank } from "../src/lib/concepts/concept-fact-dedupe";
import { orderedMisfits, overPositionCap, setStatusOf } from "../src/lib/concepts/concept-set-name";
import { LOOSE_MIN_WORDS, unassignedPages } from "../src/lib/concepts/concept-silent-content";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN } from "../src/lib/prompts/quiz-prompts";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "src-stat";
const page = (n: number, title: string, lines: string[], o: Partial<KnowledgePage> = {}): KnowledgePage => ({
  sourceId: S, page: n, title, text: [title, ...lines].join("\n"), tableText: "", figureHeavy: false, textless: false, words: lines.join(" ").split(/\s+/).filter(Boolean).length, ...o,
});

// A statistics lecture: the scale levels twice (the Kern's page and an overview page that repeats them), a study, a theory with
// its typology, a clinical-style unit with criteria and examples, a method with criteria, a process with a fork.
const SCALES = ["Nominalskala (Kategorien)", "Ordinalskala (Rangordnung)", "Intervallskala (gleiche Abstände)", "Verhältnisskala (absoluter Nullpunkt)"];
const PAGES: KnowledgePage[] = [
  page(2, "Skalenniveaus", ["Vier Skalenniveaus", ...SCALES, "Intervallskala erlaubt Differenzen"]),
  page(3, "Messtheorie nach Stevens", ["Messen heißt Objekten nach einer Regel Zahlen zuzuordnen", "Stevens unterscheidet Skalentypen:", "Nominalskala: Gleichheit", "Ordinalskala: Ordnung", "Verhältnisskala: Nullpunkt"]),
  page(4, "Multikollinearität", ["Multikollinearität = hohe Korrelation zwischen Prädiktoren", "Kriterium: VIF größer als 10", "Beispiele: Alter und Berufserfahrung, Körpergröße und Gewicht"]),
  page(5, "Studie zur Prüfungsangst", ["Prüfungsangst korreliert mit der Prüfungsleistung"]),
  page(6, "Hypothesentest", ["Hypothesentest = Entscheidung über die Nullhypothese", "Hypothesen sollten widerlegbar und operationalisierbar sein"]),
  page(7, "Messniveaus im Überblick", [...SCALES, "Absolutskala (natürliche Einheit)", "Intervallskala erlaubt Differenzen"]),
  page(8, "Der Forschungsprozess", ["Fragestellung", "Hypothese (konfirmatorische Forschung)", "Explorative Analyse (explorative Forschung)", "Datenerhebung", "Datenanalyse"]),
];
const NAMES = nameLexicon(PAGES);
const unit = (id: string, key: string, name: string, kind: BuildUnit["kind"], p: number, o: Partial<BuildUnit> = {}): BuildUnit =>
  ({ id, key, name, kind, kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: S, pageFrom: p, pageTo: p, inCall: true, ...o });
const UNITS: BuildUnit[] = [
  unit("u-kern", "U1", "Skalenniveaus", "Definition", 2, { kern: true, tier: "T1" }),
  unit("u-twin", "U2", "Messniveaus", "Definition", 7),
  unit("u-study", "U3", "Studie zur Prüfungsangst", "Study", 5),
  unit("u-theory", "U4", "Messtheorie nach Stevens", "Theory", 3, { kern: true, tier: "T1" }),
  unit("u-clin", "U5", "Multikollinearität", "Clinical", 4, { kern: true, tier: "T1" }),
  unit("u-meth", "U6", "Hypothesentest", "Method", 6, { kern: true, tier: "T1" }),
  unit("u-proc", "U7", "Forschungsprozess", "Procedure", 8),
  unit("u-def", "U8", "Skalentypen", "Definition", 3),
];
const ROOMY = factCapsOf(30, { ...CONCEPT_POLICY.facts, t2PerLecture: 30, perBuilderCall: 40, perUnit: 12, perKernUnit: 12 });
const ctx = (o: Partial<Parameters<typeof reduceBuild>[1]> = {}): Parameters<typeof reduceBuild>[1] =>
  ({ mode: "units", units: UNITS, pages: PAGES, names: NAMES, existing: [], caps: ROOMY, ...o });
const fr = (key: string, u: string, facet: string, type: string, subject: string, relation: string, value: string, p: number, anchor: string, o: Partial<BuilderFactReply> = {}): BuilderFactReply =>
  ({ key, unit: u, facet, type, tier: "-", subject, relation, value, qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: p, anchor, ...o });
const reply = (facts: BuilderFactReply[], o: Partial<BuilderReply> = {}): BuilderReply => ({ facts, sets: [], contrasts: [], procs: [], statuses: [], newUnits: [], ...o });
/** What the stores keep of a built fact, as the next builder's `existing` reads it (`team-knowledge-settle.ts › existingFacts`). */
const stored = (f: BuiltFact, id: string): UploadFact => ({
  id, unitId: f.unitId as string, facet: f.draft.facet, type: f.draft.type, tier: f.draft.tier, subject: f.draft.subject, relation: f.draft.relation,
  value: f.draft.value, text: f.text, page: f.page, status: f.status as FactStatus, core: f.core, figure: f.anchorKind === "figure", setMember: !!f.draft.setKey,
  note: f.note, anchor: f.draft.anchor,
});
const byKey = (fs: readonly BuiltFact[], k: string) => fs.find((f) => f.key === k) as BuiltFact;

// §1 order-free dedupe
console.log("X4 (a): across units the better unit's copy wins, whichever builder finished first; a stored set moves whole");
{
  /** One builder's set of scale levels on `unitKey`, its members from `lines` on page `p`. */
  const scaleSet = (unitKey: string, p: number, lines: readonly string[], name: string) => reply(
    lines.map((l, i) => { const [label, value] = l.replace(")", "").split(" ("); return fr(`F${i + 1}`, unitKey, "properties", "classification", label, "", value, p, l, { set: "S1" }); }),
    { sets: [{ key: "S1", unit: unitKey, name, ordered: "nein", tier: "-", size: String(lines.length) }] },
  );
  /** The replies in `order` (each reduced against the rows stored so far, displaced rows becoming duplicates): the live facts as
   *  „unit|subject“, the askable sets (≥ 2 live members, stored or built) as their unit, and the rows displaced. */
  const runAll = (order: [string, BuilderReply][], base: UploadFact[] = []) => {
    let rows: UploadFact[] = [...base];
    const setOf = new Map<string, string>(), sets: { id: string; unitId: string }[] = [];
    let displaced = 0;
    for (const [name, rep] of order) {
      const red = reduceBuild(rep, ctx({ existing: rows }));
      const gone = new Set(red.displaced.map((d) => d.factId));
      displaced += gone.size;
      rows = [...rows.map((e) => (gone.has(e.id) ? { ...e, status: "duplicate" as FactStatus } : e)), ...red.facts.map((x) => stored(x, `${name}:${x.key}`))];
      for (const s of red.sets) if (s.status !== "dropped") { sets.push({ id: `${name}:${s.key}`, unitId: s.unitId as string }); for (const k of s.memberKeys) setOf.set(`${name}:${k}`, `${name}:${s.key}`); }
    }
    const live = rows.filter((e) => e.status !== "dropped" && e.status !== "duplicate");
    return {
      live: live.map((e) => `${e.unitId}|${e.subject}`).sort(), displaced,
      askable: sets.filter((s) => live.filter((e) => setOf.get(e.id) === s.id).length >= 2).map((s) => s.unitId).sort(),
    };
  };
  const kern = scaleSet("U1", 2, SCALES, "Skalenniveaus"), twin = scaleSet("U2", 7, SCALES, "Messniveaus im Überblick");
  const [a1, a2] = [runAll([["K", kern], ["T", twin]]), runAll([["T", twin], ["K", kern]])];
  const kernLive = ["Intervallskala", "Nominalskala", "Ordinalskala", "Verhältnisskala"].map((x) => `u-kern|${x}`);
  check("the Kern „Skalenniveaus“ keeps its four-member set in both orders; the twin's set drops (Kern first) or moves whole (twin first)",
    eq(a1.live, kernLive) && eq(a2.live, kernLive) && eq(a1.askable, ["u-kern"]) && eq(a2.askable, ["u-kern"]) && a1.displaced === 0 && a2.displaced === 4, { a1, a2 });
  const twin3 = scaleSet("U2", 7, [...SCALES.slice(0, 3), "Absolutskala (natürliche Einheit)"], "Messniveaus im Überblick");
  const [b1, b2] = [runAll([["K", kern], ["T", twin3]]), runAll([["T", twin3], ["K", kern]])];
  check("three of the twin's four members covered: the same live facts (the Kern's four and the twin's own fourth) and askable sets (the Kern's) in both orders",
    eq(b1, { ...b1, live: b2.live, askable: b2.askable }) && eq(b1.live, [...kernLive, "u-twin|Absolutskala"].sort()) && eq(b1.askable, ["u-kern"]) && b2.displaced === 3, { b1, b2 });

  // The same plain fact at the same builder tier, the twin's copy on the earlier page: `preferCopy` alone would keep the twin's.
  const diff = (u: string, p: number) => reply([fr("F1", u, "properties", "property", "Intervallskala", "erlaubt", "Differenzen", p, "Intervallskala erlaubt Differenzen", { tier: "T1" })]);
  const [c1, c2] = [runAll([["K", diff("U1", 7)], ["T", diff("U2", 2)]]), runAll([["T", diff("U2", 2)], ["K", diff("U1", 7)]])];
  check("a plain displaceable T2 copy loses to the Kern's copy in both orders, though on the earlier page at the same tier (`unitRank`: Kern 0, T1 1, T2 2, T3 3, none 4)",
    eq(c1.live, ["u-kern|Intervallskala"]) && eq(c2.live, ["u-kern|Intervallskala"]) && c2.displaced === 1
    && unitRank({ kern: true, tier: "T3" }) === 0 && unitRank({ tier: "T1" }) === 1 && unitRank({ tier: "T3" }) === 3 && unitRank({}) === 4, { c1, c2 });
  const twinCopy = reduceBuild(diff("U2", 2), ctx()).facts[0];
  for (const [label, row] of [["locked", { ...stored(twinCopy, "e-twin"), locked: true }], ["verified", { ...stored(twinCopy, "e-twin"), status: "verified" as FactStatus }]] as const) {
    const r = reduceBuild(diff("U1", 7), ctx({ existing: [row] }));
    check(`still refused: a ${label} stored copy never loses — the Kern's new copy yields to it`, r.facts[0].note === "duplicate_of:e-twin" && !r.displaced.length, { note: r.facts[0].note, displaced: r.displaced });
  }
  const result = (u: string, facet: string, type: string) => reply([fr("F1", u, facet, type, "Prüfungsangst", "korreliert mit", "der Prüfungsleistung", 5, "Prüfungsangst korreliert mit der Prüfungsleistung")]);
  const [d1, d2] = [runAll([["K", result("U1", "properties", "property")], ["St", result("U3", "result", "result")]]), runAll([["St", result("U3", "result", "result")], ["K", result("U1", "properties", "property")]])];
  check("the facet's owner first: a Study keeps its result against the Kern's copy in both orders (`FACET_OWNER`)",
    eq(d1.live, ["u-study|Prüfungsangst"]) && eq(d2.live, ["u-study|Prüfungsangst"]), { d1, d2 });

  // Within its own unit a stored set member stays fixed: a later T1 copy of one member in the twin's own unit yields although
  // `preferCopy` would rank its builder tier first.
  const twinRows = reduceBuild(twin, ctx()).facts.map((x) => stored(x, `T:${x.key}`));
  const again = reduceBuild(reply([fr("F1", "U2", "properties", "classification", "Nominalskala", "", "Kategorien", 7, SCALES[0], { tier: "T1" })]), ctx({ existing: twinRows }));
  check("still refused: in its own unit a stored set member stays fixed — the new copy is the duplicate, nothing is displaced",
    again.facts[0].note === "duplicate" && !again.displaced.length, { note: again.facts[0].note, displaced: again.displaced });
  // Read without kern or tier (an older caller), every unit ranks alike: `preferCopy` keeps the twin's copy on the earlier page.
  const later = reduceBuild(diff("U1", 7), ctx()).facts[0];
  const dropped: string[] = [];
  const dd = dedupeFacts([{ ...later, order: 0, unitRef: { kind: "Definition" } }], [stored(twinCopy, "e-twin")],
    [{ id: "u-kern", kind: "Definition" }, { id: "u-twin", kind: "Definition" }], (_f, note) => dropped.push(note), PAGES);
  check("still: units without kern or tier rank alike (4) — `preferCopy` decides as before (the twin's copy on the earlier page stays)",
    eq(dropped, ["duplicate_of:e-twin"]) && !dd.displaced.length, { displaced: dd.displaced, dropped });
}

// §2 Theory classification, Clinical example, Method criteria
console.log("X4 (b), X8: a Theory's classification, a Clinical example and a Method criterion are kept and never core");
{
  const r = reduceBuild(reply([
    fr("F1", "U4", "claim", "classification", "Nominalskala", ":", "Gleichheit", 3, "Nominalskala: Gleichheit"),
    fr("F2", "U4", "definition", "classification", "Ordinalskala", ":", "Ordnung", 3, "Ordinalskala: Ordnung"),
    fr("F3", "U4", "claim", "assumption", "Messen", "heißt", "Objekten nach einer Regel Zahlen zuzuordnen", 3, "Messen heißt Objekten nach einer Regel Zahlen zuzuordnen"),
    fr("F4", "U8", "claim", "classification", "Verhältnisskala", ":", "Nullpunkt", 3, "Verhältnisskala: Nullpunkt"),
    fr("F5", "U5", "example", "example", "Multikollinearität", "Beispiele:", "Alter und Berufserfahrung, Körpergröße und Gewicht", 4, "Beispiele: Alter und Berufserfahrung, Körpergröße und Gewicht"),
    fr("F6", "U5", "definition", "definition", "Multikollinearität", "=", "hohe Korrelation zwischen Prädiktoren", 4, "Multikollinearität = hohe Korrelation zwischen Prädiktoren"),
    fr("F7", "U6", "criteria", "criterion", "Hypothesen", "sollten", "widerlegbar und operationalisierbar sein", 6, "Hypothesen sollten widerlegbar und operationalisierbar sein"),
    fr("F8", "U6", "definition", "definition", "Hypothesentest", "=", "Entscheidung über die Nullhypothese", 6, "Hypothesentest = Entscheidung über die Nullhypothese"),
    fr("F9", "U5", "design", "design", "Multikollinearität", ":", "VIF größer als 10", 4, "Kriterium: VIF größer als 10"),
  ]), ctx());
  const f = (k: string) => byKey(r.facts, k);
  const view = (k: string) => [f(k).status, f(k).draft.facet, f(k).core, f(k).draft.tier];
  check("a classification filed under claim and one under definition on a Theory Kern: kept under classification, never core, at the unit's tier",
    eq(view("F1"), ["anchored", "classification", false, "T1"]) && eq(view("F2"), ["anchored", "classification", false, "T1"]), { F1: view("F1"), F2: view("F2"), n1: f("F1").note, n2: f("F2").note });
  check("still core: the Theory Kern's claim (an assumption under claim)", eq(view("F3"), ["anchored", "claim", true, "T1"]), view("F3"));
  check("still: a classification on another kind's unit (Definition, FACET claim) falls back to that kind's first fitting facet, properties — never classification",
    eq(view("F4"), ["anchored", "properties", false, "T2"]), { F4: view("F4"), note: f("F4").note });
  check("a Clinical Kern's printed examples: kept under example, never core; its definition stays core",
    eq(view("F5"), ["anchored", "example", false, "T1"]) && eq(view("F6"), ["anchored", "definition", true, "T1"]), { F5: view("F5"), F6: view("F6"), n5: f("F5").note });
  check("a Method Kern's criterion: kept under criteria, never core; its definition stays core",
    eq(view("F7"), ["anchored", "criteria", false, "T1"]) && eq(view("F8"), ["anchored", "definition", true, "T1"]), { F7: view("F7"), F8: view("F8"), n7: f("F7").note });
  check("still refused: a TYPE with no facet of its unit drops (a design on a Clinical unit)", f("F9").status === "dropped" && f("F9").note === "facet:design", { status: f("F9").status, note: f("F9").note });
  const added = (k: keyof typeof KIND_FACETS, extra: string) => KIND_FACETS[k][KIND_FACETS[k].length - 1] === extra;
  check("KIND_FACETS: Theory + classification, Clinical + example, Method + criteria (last); CORE_FACETS unchanged; never core by isCoreFactOf",
    added("Theory", "classification") && added("Clinical", "example") && added("Method", "criteria")
    && eq(CORE_FACETS, { Study: ["design", "result"], Theory: ["claim"], Construct: ["definition"], Method: ["definition", "purpose"], Procedure: ["when", "formula"], Clinical: ["definition", "criteria"], Structure: ["function"], Definition: ["definition"] })
    && !isCoreFactOf("Theory", { facet: "classification", type: "classification", setMember: false }) && !isCoreFactOf("Method", { facet: "criteria", type: "criterion", setMember: false })
    && !isCoreFactOf("Clinical", { facet: "example", type: "property", setMember: false }));
}

// §3 ordered sets
console.log("SYS10-8: members at one POS are alternatives; cap and status count distinct positions");
{
  const FORK = ["Fragestellung", "Hypothese (konfirmatorische Forschung)", "Explorative Analyse (explorative Forschung)", "Datenerhebung", "Datenanalyse"];
  const steps = (pos: (string | null)[], o: { size?: string; anchors?: string[]; ordered?: string } = {}) => reply(
    (o.anchors ?? FORK).map((a, i) => fr(`F${i + 1}`, "U7", "steps", "step", a.split(" (")[0], "", "-", 8, a, { set: "S1", pos: pos[i] ?? "-" })),
    { sets: [{ key: "S1", unit: "U7", name: "Der Forschungsprozess", ordered: o.ordered ?? "ja", tier: "-", size: o.size ?? "4" }] },
  );
  const fork = reduceBuild(steps(["1", "2", "2", "3", "4"]), ctx());
  const set = fork.sets[0];
  check("two members at POS 2 stay in the set as alternatives: complete (positions 1–4 of SIZE 4), no POS warning, both rendered „· 2.“",
    set.status === "complete" && eq(set.memberKeys, ["F1", "F2", "F3", "F4", "F5"]) && !fork.warnings.some((w) => /POS/.test(w))
    && byKey(fork.facts, "F2").text.includes("· 2. Hypothese") && byKey(fork.facts, "F3").text.includes("· 2. Explorative Analyse"), { set, warnings: fork.warnings });
  const capped = reduceBuild(steps(["1", "2", "2", "3", "4"]), ctx({ caps: { ...ROOMY, setMembersMax: 3 } }));
  check("the cap counts distinct positions: SET_MEMBERS_MAX 3 keeps positions 1, 2 (both alternatives) and 3, drops POS 4 (cap_set); positions 1–3 of 4: partial",
    eq(capped.sets[0].memberKeys, ["F1", "F2", "F3", "F4"]) && byKey(capped.facts, "F5").note === "cap_set" && capped.sets[0].status === "partial", { set: capped.sets[0], f5: byKey(capped.facts, "F5").note });
  const unordered = reduceBuild(steps(["-", "-", "-", "-", "-"], { ordered: "nein", size: "5" }), ctx({ caps: { ...ROOMY, setMembersMax: 3 } }));
  check("still: an unordered set's cap counts members (the fourth and fifth cap_set)", eq(unordered.sets[0].memberKeys, ["F1", "F2", "F3"]) && ["F4", "F5"].every((k) => byKey(unordered.facts, k).note === "cap_set"), unordered.sets[0]);
  const gap = reduceBuild(steps(["1", "2", "2", "4", null], { size: "4" }), ctx());
  check("a set missing a position is partial although it holds SIZE members (positions 1, 2, 2, 4 of 4); a member without a POS still leaves",
    gap.sets[0].status === "partial" && eq(gap.sets[0].memberKeys, ["F1", "F2", "F3", "F4"]) && byKey(gap.facts, "F5").draft.setKey === null && gap.warnings.some((w) => w.startsWith("F5: POS invalid")), { set: gap.sets[0], warnings: gap.warnings });
  const far = reduceBuild(steps(["1", "2", "2", "3", "9"], { size: "4" }), ctx());
  check("still refused: a POS over the bound (SIZE 4, 4 distinct positions) leaves the set", byKey(far.facts, "F5").draft.setKey === null && far.warnings.some((w) => w.startsWith("F5: POS invalid")) && far.sets[0].status === "partial", { set: far.sets[0], warnings: far.warnings });
  const swapped = reduceBuild(steps(["1", "2", "2", "3", "4"], { anchors: [FORK[0], FORK[2], FORK[1], FORK[3], FORK[4]] }), ctx());
  check("alternatives stand in any order among themselves: the explorative branch above the confirmatory one keeps the order", swapped.sets[0].status === "complete" && !swapped.warnings.some((w) => /stands above/.test(w)), swapped.warnings);
  const between = reduceBuild(steps(["1", "2", "3", "2", "4"]), ctx());
  check("a position's line is the first line any of its alternatives starts on: POS 3 printed between POS 2's two alternatives keeps the order",
    between.sets[0].status === "complete" && !between.warnings.some((w) => /stands above/.test(w)), { set: between.sets[0], warnings: between.warnings });
  const above = reduceBuild(steps(["1", "3", "3", "2", "4"]), ctx());
  check("still refused: a position above an earlier step on its page (POS 3's alternatives over POS 2) — the set leaves its order",
    above.warnings.some((w) => /POS 3 stands above an earlier step/.test(w)) && above.facts.every((x) => x.draft.setKey === null), above.warnings);
  const m = (pos: number | null) => ({ draft: { pos } });
  check("the helpers: overPositionCap keeps a position's alternatives together; setStatusOf: exactly 1…SIZE complete, a gap or a position past SIZE partial, < 2 dropped",
    eq(overPositionCap([m(1), m(2), m(2), m(3)], 2, true).map((x) => x.draft.pos), [3]) && eq(overPositionCap([m(null), m(null), m(null)], 2, false).length, 1)
    && setStatusOf([m(1), m(2), m(2), m(3)], 3, true) === "complete" && setStatusOf([m(1), m(3)], 3, true) === "partial" && setStatusOf([m(1), m(2), m(3), m(4)], 3, true) === "partial"
    && setStatusOf([m(1)], 1, true) === "dropped" && setStatusOf([m(null), m(null)], 3, false) === "partial");
  const om = (key: string, pos: number | null, order: number) => ({ key, order, status: "anchored", sourceId: S, page: 8, anchorKind: "text", draft: { pos, anchor: FORK[order] } });
  const o = orderedMisfits("S1", [om("A", 1, 0), om("B", 2, 1), om("C", 2, 2), om("D", 3, 3), om("E", 4, 4)], 4, (s, p) => PAGES.find((x) => x.sourceId === s && x.page === p)?.text);
  check("orderedMisfits: alternatives stay, bound = max(SIZE, distinct positions)", !o.leave.length && !o.warnings.length, o);
}

// §4 rule 14
console.log("X4 (b): CONCEPT_BUILD rule 14 lists every KIND's facets = KIND_FACETS (DE and EN); the family blocks list the new facets");
{
  for (const [lang, prompts] of [["de", QUIZ_PROMPTS_DE], ["en", QUIZ_PROMPTS_EN]] as const) {
    const text = (prompts as Record<string, string>).concept_build;
    const rule = /\n14\. [^\n]*/.exec(text)?.[0] ?? "";
    const table = Object.fromEntries([...rule.matchAll(/\b(Study|Theory|Construct|Method|Procedure|Clinical|Structure|Definition) — ([a-z_]+(?:, [a-z_]+)*)/g)].map((x) => [x[1], x[2].split(", ")]));
    check(`${lang}: rule 14's table names all 8 kinds, each with exactly KIND_FACETS in its order`, CARD_KINDS.every((k) => eq(table[k], KIND_FACETS[k])) && Object.keys(table).length === 8, table);
    const block = (fam: string) => (prompts as Record<string, string>)[`concept_build_${fam}`];
    check(`${lang}: the theory block lists classification (never under claim), the precision block's Clinical list example and its Method line criteria, the construct block's Method line criteria`,
      /\n- classification \(classification\):/.test(block("theory")) && /\n- example \(example\):/.test(block("precision"))
      && /Method — definition, purpose, logic, steps, strengths, threats, example, criteria ·/.test(block("precision")) && /· criteria \(criterion\):/.test(block("construct")));
  }
}

// §5 read pages in no unit
console.log("X6: a read page in no unit and no skip is content whatever its word count; a textless one only with a transcript");
{
  const three = page(31, "Übung", ["Variablen bitte charakterisieren"]);
  const withTranscript = page(32, "Übung", ["Skalen", "[aus Bild gelesen]", "latent manifest"], { words: 1, textless: true });
  const bare = page(33, "Übung", ["Skalen"], { words: 1, textless: true });
  const empty = page(34, "", [], { words: 0 });
  const content = (p: KnowledgePage) => computeCoverage([p], [], [], [], { spans: [] }).contentPages;
  check("LOOSE_MIN_WORDS is 1: a 3-word page in no unit is content (was: under the 5-word floor)", LOOSE_MIN_WORDS === 1 && three.words === 3 && content(three) === 1, three);
  check("a 1-word textless page with a 2-word transcript in no unit is content (3 words with its transcript)", content(withTranscript) === 1);
  check("still refused: a textless page without a transcript, an empty page, and a short page inside a unit's range", content(bare) === 0 && content(empty) === 0
    && computeCoverage([three], [], [], [], { spans: [{ sourceId: S, pageFrom: 30, pageTo: 31 }] }).contentPages === 0);
  // Run 11's p6 shape: a loose picture page whose short transcript restates a covered page is no gap content (P9e's restatement),
  // but stays a read page in no unit (`unassignedPages`), which the measure's silent block names (call 1: named = MET).
  const shown = page(35, "Stichprobe und Population", ["Die Stichprobe ist eine Teilmenge der Population"]);
  const again = page(36, "Stichprobe", ["Teilmenge", "[aus Bild gelesen]", "Stichprobe Population"], { words: 2, pictureBody: true });
  const cov = computeCoverage([shown, again], [{ sourceId: S, page: 35, lectureId: "L1", status: "anchored", teachable: true, figure: false }], [], [], { spans: [{ sourceId: S, pageFrom: 35, pageTo: 35 }] });
  check("a loose page restating a covered page: content, never uncovered or planned, but a read page in no unit (named)",
    cov.contentPages === 1 && !cov.uncovered.length && !cov.gapCalls.length && unassignedPages([shown, again], [{ sourceId: S, pageFrom: 35, pageTo: 35 }], []).has(`${S}|36`), cov);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (P9h5 part B build).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (P9h5 part B build).");
