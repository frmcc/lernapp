// @suite conceptknowledge
// Konzept-Lernen team engine — the builder reduce (`concept-build-reduce.ts › reduceBuild`), pure;
// a statistics lecture (root rule 12). Third file of `npm run test:conceptknowledge`.
/*
 * What is pinned (book §5.2.2 „Fact-level checks“, §5.2.3 caps, §5.2.5 „Builder“, P3c erratum 1):
 *   §1 every code check a fact passes, dedupe, the rooms (T1 non-core room, Kern core on top; a
 *      fact over a room held for the settle, P9b — tests/test-concept-settle.ts pins the rest),
 *      sets, contrasts, variants, retries, repairs, gap and repair mode.
 *   §2 the figure path only for a figure's labels (a bullet on a picture slide is text), a minimal
 *      pair is no anchor, a soft slot reason leaves the fact to the verifier, set members outside
 *      the call cap.
 */
// SECTIONS (grep "^// §"):
//   §1 builder reduce · §2 figure path, minimal pairs, soft reasons, call cap
import { isTeachable } from "../src/lib/concepts/concept-facts";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import {
  factCapsOf, nextHandles, type BuildUnit, type BuilderFactReply, type BuilderReply, type BuiltFact, type KnowledgePage, type UploadFact,
} from "../src/lib/concepts/concept-knowledge";
import { contrastFeatureOk, reduceBuild } from "../src/lib/concepts/concept-build-reduce";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A page of a statistics lecture. */
function page(sourceId: string, n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage {
  return { sourceId, page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}

// The statistics lecture the reader, builder and verifier sections read (source S1, 13 pages).
const LONG = Array.from({ length: 90 }, (_, i) => `Rechenschritt${i}`).join(" ");
const S1 = [
  page("S1", 1, "Deskriptive Statistik II", "Vorlesung 3 im Wintersemester"),
  page("S1", 2, "Gliederung", "Streuungsmaße\nKorrelation\nt-Test"),
  page("S1", 3, "Varianz", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\n- Sie wird in quadrierten Einheiten angegeben.\n- Die Varianz steigt mit der Streuung der Werte."),
  page("S1", 4, "Standardabweichung", "Die Standardabweichung ist die Wurzel aus der Varianz.\nEigenschaften:\n- in den Einheiten der Variable\n- bei der Stichprobe wird durch n − 1 geteilt"),
  page("S1", 5, "Anscombe-Quartett", "Anscombe (1973) zeigte vier Datensätze mit gleichen Kennwerten.\nAlle vier haben die Korrelation r = 0,82.\nDie Streudiagramme zeigen völlig verschiedene Muster."),
  page("S1", 6, "Korrelation", "Der Korrelationskoeffizient r nach Pearson misst den linearen Zusammenhang.\nEin hoher Wert von r hängt mit einer engen Punktwolke zusammen.\nKorrelation bedeutet nicht Kausalität."),
  page("S1", 7, "Häufige Fehlschlüsse", "Mythos: Eine hohe Korrelation beweist einen kausalen Effekt."),
  page("S1", 8, "t-Test nach Welch", "Der Welch-Test wird bei ungleichen Varianzen verwendet.\nEr korrigiert die Freiheitsgrade."),
  page("S1", 9, "Kennwerte", "Tabelle der Kennwerte", { tableText: "Gruppe | M | SD\nA | 12,5 | 2,1\nB | 14,0 | 3,4" }),
  page("S1", 10, "", "", { textless: true, words: 0 }),
  page("S1", 11, "Zusammenfassung", "Merke: Die Standardabweichung ist klausurrelevant.\nDie Kennwerte allein zeigen keine Muster."),
  page("S1", 12, "Streudiagramm", "x-Achse Alter\ny-Achse Punkte\nr = 0,82", { figureHeavy: true }),
  page("S1", 13, "Beispielrechnung", LONG),
];

// §1 builder reduce
console.log("builder reduce (reduceBuild)");
const S1B = [...S1, page("S1", 14, "Varianz berechnen", "Schritte:\n1. Mittelwert berechnen\n2. Abweichungen quadrieren\n3. Summe durch n teilen")];
const NAMES = nameLexicon(S1B, ["Anscombe (1973): Anscombe-Quartett"]);
const bu = (id: string, key: string, name: string, kind: BuildUnit["kind"], extra: Partial<BuildUnit> = {}): BuildUnit =>
  ({ id, key, name, kind, kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "S1", pageFrom: 3, pageTo: 3, inCall: true, ...extra });
const fr = (key: string, unit: string, facet: string, type: string, subject: string, relation: string, value: string, pageNo: number | null, anchor: string, extra: Partial<BuilderFactReply> = {}): BuilderFactReply =>
  ({ key, unit, facet, type, tier: "-", subject, relation, value, qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: pageNo, anchor, ...extra });
const emptyReply = (extra: Partial<BuilderReply>): BuilderReply => ({ facts: [], sets: [], contrasts: [], procs: [], statuses: [], newUnits: [], ...extra });
const BIG_CAPS = factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 });
{
  const units = [
    bu("k-sd", "U1", "Standardabweichung", "Construct", { kern: true, tier: "T1", emphasis: 4, pageFrom: 4, pageTo: 11 }),
    bu("k-var", "U2", "Varianz", "Construct", { tier: "T1", emphasis: 1, pageTo: 4 }),
    bu("k-ans", "U3", "Anscombe (1973): Anscombe-Quartett", "Study", { lectureId: "L2", pageFrom: 5, pageTo: 5 }),
    bu("k-kor", "U4", "Korrelationskoeffizient", "Definition", { lectureId: "L2", pageFrom: 6, pageTo: 6 }),
    bu("k-welch", "U5", "Welch-Test", "Procedure", { pageFrom: 8, pageTo: 8 }),
    bu("k-range", "U6", "Spannweite", "Definition"),
    bu("k-mode", "U7", "Modus", "Definition"),
    bu("k-mean", "U9", "Mittelwert", "Definition", { inCall: false }),
    bu("k-calc", "U10", "Varianzberechnung", "Procedure", { pageFrom: 14, pageTo: 14 }),
  ];
  const reply = emptyReply({
    facts: [
      fr("F1", "U1", "definition", "definition", "Standardabweichung", "ist", "Wurzel aus der Varianz", 4, "„Die Standardabweichung ist die Wurzel aus der Varianz.“", { tier: "T2", alsoCalled: "SD / Sigma" }),
      fr("F2", "U1", "properties", "property", "Standardabweichung", ":", "in den Einheiten der Variable", 4, "in den Einheiten der Variable"),
      fr("F3", "U1", "definition", "definition", "Standardabweichung", "ist", "quadrierte Wurzel", 4, "Die Standardabweichung ist die Wurzel aus der Varianz."),
      fr("F24", "U1", "definition", "definition", "Standardabweichung", "ist", "Wurzel aus der Varianz / 2", 4, "Die Standardabweichung ist die Wurzel aus der Varianz."),
      fr("F4", "U2", "definition", "definition", "Varianz", "ist", "mittlere quadrierte Abweichung vom Mittelwert", 3, "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", { tier: "T1" }),
      fr("F5", "U2", "definition", "definition", "Varianz", "ist", "mittlere quadrierte Abweichung vom Mittelwert", 3, "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."),
      fr("F6", "U2", "direction", "direction", "Varianz", "steigt mit", "Streuung der Werte", 3, "Die Varianz steigt mit der Streuung der Werte", { direction: "up" }),
      fr("F25", "U1", "shown_by", "result", "Anscombe-Quartett", ":", "alle vier haben die Korrelation r = 0,82", 5, "Alle vier haben die Korrelation r = 0,82."),
      fr("F7", "U3", "authors", "attribution", "Anscombe (1973)", "zeigte", "vier Datensätze mit gleichen Kennwerten", 5, "Anscombe (1973) zeigte vier Datensätze mit gleichen Kennwerten."),
      fr("F8", "U3", "result", "number", "Anscombe-Quartett", ":", "alle vier haben die Korrelation r = 0,82", 5, "Alle vier haben die Korrelation r = 0,82."),
      fr("F9", "U4", "definition", "definition", "Korrelationskoeffizient", "ist", "Maß", 6, "Dieser Satz steht nirgends auf den Folien der Vorlesung"),
      fr("F10", "U4", "example", "example", "Streudiagramm", ":", "r = 0,82", 12, "[Abbildung S. 12: Streudiagramm mit r = 0,82]"),
      fr("F11", "U4", "example", "example", "Punkte", "liegen", "eng an der Geraden", 10, "Die Punkte liegen eng an der Geraden"),
      fr("F12", "U4", "properties", "property", "hohe Korrelation", "beweist", "kausalen Effekt", 7, "Mythos: Eine hohe Korrelation beweist einen kausalen Effekt."),
      fr("F13", "U9", "definition", "definition", "Mittelwert", "ist", "Summe durch n", 14, "3. Summe durch n teilen"),
      fr("F14", "U77", "definition", "definition", "x", "ist", "y", 3, "Die Varianz steigt mit der Streuung der Werte"),
      fr("F15", "U4", "definition", "Behauptung", "Korrelationskoeffizient r nach Pearson", "misst", "linearen Zusammenhang", 6, "Der Korrelationskoeffizient r nach Pearson misst den linearen Zusammenhang."),
      fr("F16", "U4", "properties", "property", "Korrelation", "ist", "x".repeat(230), 6, "Korrelation bedeutet nicht Kausalität."),
      fr("F17", "U5", "sonstiges", "attribution", "Welch", "entwickelte", "Test", 8, "Der Welch-Test wird bei ungleichen Varianzen verwendet."),
      fr("F19", "U5", "variant", "property", "Welch-Test", "korrigiert", "die Freiheitsgrade", 8, "Er korrigiert die Freiheitsgrade."),
      fr("F20", "U10", "steps", "step", "Mittelwert", "", "berechnen", 14, "1. Mittelwert berechnen", { set: "S1", pos: "1" }),
      fr("F21", "U10", "steps", "step", "Abweichungen", "", "quadrieren", 14, "2. Abweichungen quadrieren", { set: "S1", pos: "2" }),
      fr("F22", "U10", "steps", "step", "Summe", "", "durch n teilen", 14, "3. Summe durch n teilen", { set: "S1", pos: "2" }),
      fr("F23", "U2", "properties", "property", "Varianz", "wird angegeben in", "quadrierten Einheiten", 3, "Sie wird in quadrierten Einheiten angegeben.", { set: "S2" }),
    ],
    sets: [
      { key: "S1", unit: "U10", name: "Varianz in drei Schritten", ordered: "ja", tier: "T2", size: "4" },
      { key: "S2", unit: "U2", name: "Einheiten", ordered: "nein", tier: "-", size: "2" },
    ],
    contrasts: [
      { key: "X1", unitA: "U2", unitB: "U1", factsA: ["F4"], factsB: ["F1"], feature: "Varianz mittlere quadrierte Abweichung, Standardabweichung Wurzel aus der Varianz" },
      { key: "X2", unitA: "U1", unitB: "U9", factsA: ["F1"], factsB: null, feature: "Wurzel statt Summe" },
      { key: "X3", unitA: "U2", unitB: "U1", factsA: ["F4"], factsB: ["F1"], feature: "Varianz ist robuster gegen Ausreißer" },
      { key: "X4", unitA: "U9", unitB: "U9x", factsA: [], factsB: null, feature: "-" },
    ],
    procs: [
      { key: "P1", unit: "U5", variants: "ttest_ind = welch (F19)\nalpha = 0.5 (F19)\ncorr = spearman (F4)", workedExamplePages: "9, 8, 9" },
      { key: "P2", unit: "U10", variants: "- variance_denominator = n (F20)", workedExamplePages: "-" },
    ],
    statuses: [{ key: "U3", facts: ["F7", "F8"], empty: ["critique", "Ethics", "zauber"], note: "-" }, { key: "U7", facts: [], empty: ["definition"], note: "nicht auf den Folien" }],
  });
  const r = reduceBuild(reply, { mode: "units", units, pages: S1B, names: NAMES, existing: [], caps: BIG_CAPS });
  const f = (key: string) => r.facts.find((x) => x.key === key) as BuiltFact;
  check("anchored exact: page from the anchor, Kern core forced T1, key slot, accept with a printed ALSO_CALLED form", f("F1").status === "anchored" && f("F1").match === "exact"
    && f("F1").core && f("F1").draft.tier === "T1" && f("F1").draft.keySlot === "subject" && eq(f("F1").draft.alsoCalled, ["SD"])
    && eq(f("F1").accept, [{ form: "Standardabweichung", origin: "key" }, { form: "SD", origin: "page" }]) && f("F1").text === "Standardabweichung ist Wurzel aus der Varianz");
  check("a facet outside the KIND coerced from TYPE; SUBJECT from the slide title (R1)", f("F2").draft.facet === "conditions" && f("F2").draft.subjectFrom === "title" && !f("F2").core);
  check("a slot word not in the anchor (2026-11-06: the verifier's) → anchored, risk, the reason in the note", f("F3").status === "anchored" && f("F3").risk && f("F3").note === "slot_word_missing");
  check("dedupe inside a unit: the later copy dropped", f("F4").status === "anchored" && f("F5").status === "dropped" && f("F5").note === "duplicate");
  check("a high-risk type is risk (the verifier on pro)", f("F6").risk && f("F6").status === "anchored" && !f("F4").risk);
  check("across units the facet's owner keeps the fact (Study owns result), the other card references it",
    f("F8").status === "anchored" && f("F25").status === "dropped" && f("F25").note === "duplicate_of:F8" && eq(r.references, [{ unitId: "k-sd", facet: "shown_by", factId: null, factKey: "F8" }]));
  check("attribution: persons from the anchor's author group", eq(f("F7").draft.persons, { required: ["Anscombe"], optional: [] }) && f("F7").draft.keySlot === "subject");
  check("anchor nowhere → dropped with the locator's reason", f("F9").status === "dropped" && f("F9").note === "anchor:not_found");
  check("figure anchor → figure_pending on its page; a textless cited page → figure_pending", f("F10").status === "figure_pending" && f("F10").page === 12 && f("F10").anchorKind === "figure"
    && f("F11").status === "figure_pending" && f("F11").match === "figure");
  check("a framing cue → framed and risk", f("F12").framed && f("F12").risk && f("F12").status === "anchored");
  check("unknown unit and a unit outside the call: rejected, not stored", r.rejected.some((x) => x.key === "F13") && r.rejected.some((x) => x.key === "F14") && !r.facts.some((x) => x.key === "F13" || x.key === "F14"));
  check("an unknown TYPE → property + warning; too long a slot → dropped; no fitting facet → dropped", f("F15").draft.type === "property" && r.warnings.some((w) => w.includes("Behauptung"))
    && f("F16").note === "field_length" && f("F17").note === "facet:sonstiges");
  check("ordered set: unique POS, fewer survivors than SIZE → partial, member text with the set named as printed (P9d: the lead-in); [P9h5b] F22 shares POS 2 but prints „3.“: misnumbered, no fork — it leaves", eq(r.sets.find((x) => x.key === "S1"), {
    key: "S1", unitId: "k-calc", newUnitKey: null, name: "Schritte", ordered: true, tier: "T2", size: 4, status: "partial", memberKeys: ["F20", "F21"], page: 14, anchor: "1. Mittelwert berechnen" })
    && f("F20").text === "Schritte · 1. Mittelwert — berechnen" && f("F22").draft.setKey === null && r.warnings.some((w) => w.includes("F22: POS")) && r.warnings.some((w) => w.startsWith("SET S1:")));
  check("a set with fewer than 2 survivors is dropped, its member stays a plain fact", r.sets.find((x) => x.key === "S2")?.status === "dropped" && f("F23").draft.setKey === null && f("F23").status === "anchored");
  const x = (key: string) => r.contrasts.find((c) => c.key === key);
  check("contrast: FEATURE from the cited facts kept; FACTS_B „-“ → filled at completion", x("X1")?.feature.startsWith("Varianz mittlere") === true && x("X1")?.fillB === false
    && x("X2")?.fillB === true && x("X2")?.feature === "Wurzel statt Summe" && x("X2")?.unitB === "k-mean");
  check("contrast: foreign words blank the FEATURE; both units outside the call → rejected", x("X3")?.feature === "" && x("X3")?.note === "feature_words" && !x("X4") && r.rejected.some((y) => y.key === "X4"));
  check("procedure variant: a known key and value, a live fact of the unit, a VARIANT_CUE in its anchor — else unset",
    eq(r.procedures, [{ key: "P1", unitId: "k-welch", variants: { ttest_ind: { value: "welch", factKey: "F19" } }, workedExamplePages: [8, 9] },
      { key: "P2", unitId: "k-calc", variants: {}, workedExamplePages: [] }])
    && f("F19").draft.variant === "ttest_ind=welch" && r.warnings.some((w) => w.includes("alpha = 0.5 unknown")) && r.warnings.some((w) => w.includes("corr cites F4"))
    && r.warnings.some((w) => w.includes("variance_denominator — no variant cue")) && f("F20").draft.variant === null);
  check("EMPTY facets of the KIND only; a unit with neither facts nor EMPTY → one targeted :r1", eq(r.empty.find((e) => e.unitId === "k-ans")?.facets, ["critique", "ethics"])
    && eq(r.retryUnitKeys, ["U6"]));
  check("a Kern core fact that failed a code check (a number the anchor lacks) → the unit's one repair", f("F24").note === "slots:number_missing:2" && eq(r.repairUnits, [{ unitId: "k-sd", factKeys: ["F24"] }])
    && reduceBuild(reply, { mode: "units", units, pages: S1B, names: NAMES, existing: [], caps: BIG_CAPS, repairedUnitIds: new Set(["k-sd"]) }).repairUnits.length === 0);

  // Rooms (P9b): over the T1 room held (never demoted), Kern core on top, over the T3 or figure room held.
  const capUnits = [units[0], units[1], bu("k-t3", "U8", "Streuung", "Construct", { tier: "T3" })];
  const existing: UploadFact[] = [{ id: "e1", unitId: "k-other", facet: "definition", type: "definition", tier: "T1", subject: "Standardabweichung", relation: "ist",
    value: "Wurzel aus der Varianz", text: "Standardabweichung ist Wurzel aus der Varianz", page: 4, status: "verified", core: false, figure: false, setMember: false },
  { id: "e2", unitId: "k-other", facet: "example", type: "example", tier: "T2", subject: "Bild", relation: ":", value: "x", text: "Bild: x", page: 12, status: "figure_pending", core: false, figure: true, setMember: false }];
  const capReply = emptyReply({ facts: [
    fr("F1", "U1", "definition", "definition", "Standardabweichung", "ist", "Wurzel aus der Varianz", 4, "Die Standardabweichung ist die Wurzel aus der Varianz."),
    fr("F2", "U1", "conditions", "property", "Standardabweichung", ":", "in den Einheiten der Variable", 4, "in den Einheiten der Variable", { tier: "T1" }),
    fr("F4", "U2", "definition", "definition", "Varianz", "ist", "mittlere quadrierte Abweichung vom Mittelwert", 3, "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", { tier: "T1" }),
    fr("F6", "U8", "direction", "direction", "Varianz", "steigt mit", "Streuung der Werte", 3, "Die Varianz steigt mit der Streuung der Werte", { direction: "up" }),
    fr("F10", "U8", "example", "example", "Streudiagramm", ":", "Punkte", 12, "[Abbildung S. 12: Streudiagramm]"),
  ] });
  const stored1: UploadFact = { ...existing[0], subject: "Streuungsmaß", value: "Kennwert der Streuung", text: "Streuungsmaß ist Kennwert der Streuung" };
  const capped = reduceBuild(capReply, { mode: "units", units: capUnits, pages: S1B, names: NAMES, existing: [stored1, existing[1]], caps: { ...BIG_CAPS, t1: 2, t3: 0, figure: 1 } });
  const c = (key: string) => capped.facts.find((y) => y.key === key) as BuiltFact;
  check("T1 room counts non-core facts (1 stored + room 1): the first in cap order keeps it, the next is held at its builder's tier; the Kern core stays T1 on top",
    c("F1").status === "anchored" && c("F1").draft.tier === "T1" && c("F1").core && c("F4").status === "anchored" && c("F4").draft.tier === "T1"
    && c("F2").status === "cap_held" && c("F2").draft.tier === "T1" && c("F2").note === "cap_held:T1:tier");
  check("over the T3 room and over the figure taps: held (the room in the note), never dropped here", c("F6").status === "cap_held" && c("F6").note === "cap_held:T3:tier"
    && c("F10").status === "cap_held" && c("F10").note === "cap_held:T3:figure" && c("F10").anchorKind === "figure");
  const unitCap = reduceBuild(capReply, { mode: "units", units: capUnits, pages: S1B, names: NAMES, existing: [], caps: { ...BIG_CAPS, perKernUnit: 1, perBuilderCall: 3 } });
  const uc = (key: string) => unitCap.facts.find((y) => y.key === key) as BuiltFact;
  check("unit room keeps the Kern core first; the call room keeps the most valuable; the rest held", uc("F1").status === "anchored" && uc("F2").note === "cap_held:T1:unit"
    && unitCap.facts.filter((y) => y.status === "anchored").length === 3 && uc("F10").note === "cap_held:T3:call" && unitCap.facts.every((y) => y.status !== "dropped"));
  const dupExisting = reduceBuild(emptyReply({ facts: [fr("F1", "U1", "definition", "definition", "Standardabweichung", "ist", "Wurzel aus der Varianz", 4, "Die Standardabweichung ist die Wurzel aus der Varianz.")] }),
    { mode: "units", units: capUnits, pages: S1B, names: NAMES, existing, caps: BIG_CAPS });
  check("a fact another unit already stores: dropped, its card references the stored one", dupExisting.facts[0].note === "duplicate_of:e1"
    && eq(dupExisting.references, [{ unitId: "k-sd", facet: "shown_by", factId: "e1", factKey: null }]));

  const gap = reduceBuild(emptyReply({
    newUnits: [{ key: "N1", topic: "T1", name: "Spannweite", kind: "Begriff", tier: "T1", pages: "3" }, { key: "N2", topic: "Streuungsmaße", name: "Quartil", kind: "Begriff", tier: "T3", pages: "3" }],
    facts: [fr("F1", "N1", "definition", "definition", "Varianz", "steigt mit", "Streuung der Werte", 3, "Die Varianz steigt mit der Streuung der Werte")],
  }), { mode: "gap", units, topics: [{ key: "T1", title: "Streuungsmaße", lectureId: "L1" }], pages: S1B, names: NAMES, existing: [], caps: BIG_CAPS });
  check("gap: NEW_UNIT never Kern (T1 → B, else C), its facts carry the new unit's key", eq(gap.newUnits.map((n) => [n.key, n.rank, n.lectureId, n.kind]), [["N1", "B", "L1", "Definition"], ["N2", "C", "L1", "Definition"]])
    && gap.facts[0].newUnitKey === "N1" && gap.facts[0].unitId === null && gap.retryUnitKeys.length === 0);
  const repair = reduceBuild(emptyReply({ facts: [fr("F1", "U1", "definition", "definition", "Standardabweichung", "ist", "Wurzel aus der Varianz", 4, "Die Standardabweichung ist die Wurzel aus der Varianz.")],
    newUnits: [{ key: "N1", topic: "T1", name: "X", kind: "Begriff", tier: "T1", pages: "3" }] }), { mode: "repair", units, pages: S1B, names: NAMES, existing: [], caps: BIG_CAPS, repair: { F1: "fact-9" } });
  check("repair mode: the record rewrites its fact; no NEW_UNIT, no retry, no second repair", repair.facts[0].replacesId === "fact-9" && repair.newUnits.length === 0
    && repair.warnings.some((w) => w.includes("NEW_UNIT")) && repair.retryUnitKeys.length === 0 && repair.repairUnits.length === 0);
  check("contrastFeatureOk: the cited facts' words only, ≤ 160 chars", contrastFeatureOk("Wurzel, nicht quadriert", ["Wurzel aus der Varianz", "quadriert"]) && !contrastFeatureOk("robust", ["Wurzel"])
    && !contrastFeatureOk("Wurzel ".repeat(30), ["Wurzel"]));
  const F = CONCEPT_POLICY.facts;
  check("fact caps from the policy: T1 = the non-core cap, T2/unit/call/figure from facts, [P9e, FID-7] no T3 total", eq(factCapsOf(7), {
    t1: 7, t2: F.t2PerLecture, t3: null, t3PerPage: F.t3PerPageMax, perKernUnit: F.perKernUnit, perUnit: F.perUnit, setMembersMax: F.setMembersMax,
    perBuilderCall: F.perBuilderCall, figure: F.figureFactsPerLecture }) && factCapsOf(7).t3 === Number.POSITIVE_INFINITY);
  check("nextHandles continues after the highest", eq(nextHandles(["F1", "F7", "K9", "F3"], "F", 2), ["F8", "F9"]));
}

// §2 the figure path, minimal pairs, soft reasons, the call cap (P4 review SPEC-01, C02, SPEC-03, C06, SPEC-06)
console.log("figure path, minimal pairs, soft reasons, call cap");
{
  const PP = [
    page("P", 1, "Varianz", "Varianz\n- Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\n- Sie wird in quadrierten Einheiten angegeben.", { figureHeavy: true }),
    page("P", 2, "Streudiagramm", "Streudiagramm\nAlter\nPunkte\nr = 0,82", { figureHeavy: true }),
    page("P", 3, "Versuchsplanung", "Versuchsplanung\n- Unabhängige Variable: wird vom Versuchsleiter systematisch manipuliert\n- Mit steigender Stichprobengröße sinkt der Standardfehler des Mittelwerts deutlich"),
    page("P", 4, "Reliabilität im Vergleich", "Reliabilität im Vergleich\nKennwert Retest ,85 Split-half ,80 Paralleltest ,82",
      { tableText: "Verfahren | Reliabilität\nRetest | ,85\nSplit-half | ,80\nParalleltest | ,82" }),
    page("P", 5, "Varianz berechnen", "Schritte:\n1. Mittelwert berechnen\n2. Abweichungen quadrieren\n3. Summe durch n teilen"),
  ];
  const names = nameLexicon(PP);
  const pu = (id: string, key: string, name: string, kind: BuildUnit["kind"], n: number): BuildUnit =>
    bu(id, key, name, kind, { sourceId: "P", pageFrom: n, pageTo: n });
  const units = [pu("u-var", "U1", "Varianz", "Construct", 1), pu("u-fig", "U2", "Streudiagramm", "Construct", 2), pu("u-plan", "U3", "Versuchsplanung", "Method", 3),
    pu("u-rel", "U4", "Reliabilität", "Definition", 4), pu("u-calc", "U5", "Varianzberechnung", "Procedure", 5)];
  const reply = emptyReply({
    facts: [
      fr("F1", "U1", "definition", "definition", "Varianz", "ist", "mittlere quadrierte Abweichung vom Mittelwert", 1, "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."),
      fr("F2", "U2", "example", "example", "Streudiagramm", ":", "Alter und Punkte", 2, "Alter Punkte"),
      fr("F3", "U3", "definition", "definition", "Abhängige Variable", ":", "wird vom Versuchsleiter systematisch manipuliert", 3, "Abhängige Variable: wird vom Versuchsleiter systematisch manipuliert"),
      fr("F4", "U3", "threats", "property", "Standardfehler des Mittelwerts", "sinkt", "mit steigender Stichprobengröße deutlich", 3, "Mit steigender Stichprobengröße sinkt der Standardfehler des Mittelwerts deutlich", { direction: "down" }),
      fr("F5", "U4", "properties", "property", "Kennwert", ":", "0,85", 4, "Kennwert Retest ,85 Split-half"),
      fr("F6", "U5", "steps", "step", "Mittelwert", "", "berechnen", 5, "1. Mittelwert berechnen", { set: "S1", pos: "1" }),
      fr("F7", "U5", "steps", "step", "Abweichungen", "", "quadrieren", 5, "2. Abweichungen quadrieren", { set: "S1", pos: "2" }),
      fr("F8", "U5", "steps", "step", "Summe", "", "durch n teilen", 5, "3. Summe durch n teilen", { set: "S1", pos: "3" }),
    ],
    sets: [{ key: "S1", unit: "U5", name: "Varianz in drei Schritten", ordered: "ja", tier: "T2", size: "3" }],
  });
  const r = reduceBuild(reply, { mode: "units", units, pages: PP, names, existing: [], caps: BIG_CAPS });
  const f = (key: string) => r.facts.find((x) => x.key === key) as BuiltFact;
  const teach = (x: BuiltFact) => isTeachable({ status: x.status as "anchored", type: x.draft.type, match: x.match, framed: x.framed, risk: x.risk });
  check("a bullet on a picture slide is text: anchored exact, code-teachable", f("F1").status === "anchored" && f("F1").match === "exact" && f("F1").anchorKind === "text"
    && !f("F1").risk && teach(f("F1")));
  check("an anchor stitched from a figure's short labels → figure_pending (his tap)", f("F2").status === "figure_pending" && f("F2").anchorKind === "figure" && f("F2").risk && !teach(f("F2")));
  check("a minimal pair is not the slide: „Abhängige Variable“ is not found in „Unabhängige Variable“", f("F3").status === "dropped" && f("F3").note === "anchor:not_found");
  check("a soft reason (both directions in the anchor) leaves the fact to the verifier: anchored, risk, not teachable",
    f("F4").status === "anchored" && f("F4").risk && f("F4").note === "direction_ambiguous" && !teach(f("F4")));
  check("a flat column read of a table: anchored, risk, note table_unconfirmed, not teachable", f("F5").status === "anchored" && f("F5").risk
    && f("F5").note === "table_unconfirmed" && !teach(f("F5")));
  const capped = reduceBuild(reply, { mode: "units", units, pages: PP, names, existing: [], caps: { ...BIG_CAPS, perBuilderCall: 2 } });
  const cc = (key: string) => capped.facts.find((x) => x.key === key) as BuiltFact;
  check("set members count against their set only, never the call room", capped.sets[0].status === "complete" && eq(capped.sets[0].memberKeys, ["F6", "F7", "F8"])
    && ["F6", "F7", "F8"].every((k) => cc(k).status === "anchored")
    && eq(capped.facts.filter((x) => x.status === "cap_held" && x.note?.endsWith(":call")).map((x) => x.key), ["F4", "F5"]) && cc("F4").note === "direction_ambiguous,cap_held:T2:call");
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (builder reduce).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (builder reduce).");
