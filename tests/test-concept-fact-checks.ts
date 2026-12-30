// @suite conceptknowledge
// Konzept-Lernen team engine — what code reads in a built fact since P9d (the live Hämatologie re-run of 2026-09-30),
// pure; statistics and psychology content laid out like the run's slides (root rule 12). Eleventh file of
// `npm run test:conceptknowledge`.
/*
 * What is pinned: §1 a fact on a section-overview line „<Kategorie>: X“ (`concept-fact-content.ts ›
 * outlineLineOf`, `› isOutlineFact`, live-run Must 3): the overview repeated before each section and its
 * expanded slide, a definition read backwards from „Lagemaße: Median, Modus“ — and none of a member list,
 * a definition line, a description before its term, a threshold or a numbered type. §2 no content (`›
 * noContent`): a definition on an overview line, a pronoun VALUE, a list member whose label its anchor
 * prints after the name (live-run Should 5) — never an example, a sibling after a comma or a member with a
 * VALUE; through the reduce, the overview slide yields no definition, a Structure keeps its
 * `properties` facet (Should 4), and in a Kern unit an overview line's fact is no core fact and earns no
 * repair. §3 dedupe by overview line across units, built and stored, and of one anchor read from both
 * ends (`concept-fact-dedupe.ts › dedupeFacts`). §4 cross-page number conflicts (`concept-fact-conflicts.ts`,
 * Should 9 = H19): sign, value, coordinated subjects, and every guard; the writes, idempotent. §5 a missing
 * slot word, soft since 2026-11-06 (build-reduce's F3, an appeal patch).
 */
// SECTIONS (grep "^// §"):
//   §1 overview lines · §2 no content · §3 dedupe by overview line · §4 number conflicts · §5 a missing slot word
import { isOutlineFact, noContent, outlineLineOf, saysNothing } from "../src/lib/concepts/concept-fact-content";
import { dedupeFacts, type DedupeFact } from "../src/lib/concepts/concept-fact-dedupe";
import {
  conflictUpdates, conflictsNamed, numberConflicts, relationWords, sameSubject, subjectHeads, withConflictNote, type ConflictFact,
} from "../src/lib/concepts/concept-fact-conflicts";
import { keySlotOf, renderFact, type CardKind, type FactDraft, type FactType } from "../src/lib/concepts/concept-facts";
import { checkSlots, nameLexicon } from "../src/lib/concepts/concept-anchor";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import type { KnowledgePage, UploadFact } from "../src/lib/concepts/concept-knowledge";
import { ROOMY, fr, reply, slide, unit } from "./concept-settle-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The deck's shape in statistics: an overview repeated before each section, one line naming the section. */
const OVERVIEW = ["Kennwerte der Verteilung: Lagemaße (Mittelwerte)", "Kennwerte der Streuung", "Kennwerte des Zusammenhangs", "Tests (z.B. t-Test)"];
const PAGES: KnowledgePage[] = [
  slide(1, "", OVERVIEW),
  slide(2, "Kennwerte der Verteilung: Lagemaße (Mittelwerte)", ["Median (Zentralwert)", "Modus", ...OVERVIEW.slice(1)]),
  slide(3, "Überblick", ["Lagemaße: Median, Modus", "Streuungsmaße: Varianz, Spannweite", "Zusammenhangsmaße: Korrelation"]),
  slide(4, "Skalenniveaus", ["Vier Skalenniveaus:", "Nominalskala: Kategorien", "Ordinalskala: Rangordnung", "Intervallskala: gleiche Abstände", "Verhältnisskala"]),
  slide(5, "Median", ["Median: Wert in der Mitte der geordneten Reihe", "Mittlere quadrierte Abweichung: Varianz", "kritischer Wert: > 1,96"]),
  slide(6, "Fehlerarten", ["Typ I: Fehlalarm", "Typ II", "Typ II: übersehener Effekt"]),
  slide(7, "", OVERVIEW),
  slide(8, "Normalverteilung", ["Form: symmetrisch, eingipflig", "Lage: Mittelwert = Median = Modus"]),
  slide(9, "Tests", ["Nichtparametrische Verfahren: Rangtests", "Parametrische Verfahren: t-Test"]),
];
const page = (n: number) => PAGES[n - 1];
const outline = (subject: string, value: string, anchor: string, n: number, type = "definition", facet = "definition") =>
  isOutlineFact({ subject, value, anchor, type, facet }, page(n));

// §1 overview lines
console.log("section-overview lines (outlineLineOf, isOutlineFact)");
{
  const line = "Kennwerte der Verteilung: Lagemaße (Mittelwerte)";
  check("the overview's section line: read backwards as a definition, forwards as a classification, under the deck header as an example",
    outline("Lagemaße", "Kennwerte der Verteilung", line, 1) && outline("Kennwerte der Verteilung", "Lagemaße (Mittelwerte)", line, 1, "classification")
    && outline("Statistik I", line, line, 1, "example", "example") && outlineLineOf({ subject: "Lagemaße", value: "Kennwerte der Verteilung", anchor: line }, page(1))
    === "kennwerte der verteilung: lagemasse (mittelwerte)");
  check("the expanded slide whose title is the section line, and the overview repeated before the next section",
    outline("Lagemaße", "Kennwerte der Verteilung", line, 2) && outline("Lagemaße", "Kennwerte der Verteilung", line, 7) && outline("Lagemaße", "Kennwerte der Verteilung", "Lagemaße (Mittelwerte)", 1));
  check("a definition read backwards from an overview „Lagemaße: Median, Modus“ (no sibling line needed); a forward reading of that line is none",
    outline("Median", "Lagemaße", "Lagemaße: Median, Modus", 3) && outline("Varianz", "Streuungsmaße", "Streuungsmaße: Varianz, Spannweite", 3, "classification")
    && !outline("Lagemaße", "Median, Modus", "Lagemaße: Median, Modus", 3, "classification") && !outline("Median", "Lagemaße", "Lagemaße: Median, Modus", 3, "example", "example"));
  check("no overview: a member list with features (one member bare), a definition line, a description before its term, a threshold, a numbered type",
    !outline("Ordinalskala", "Rangordnung", "Ordinalskala: Rangordnung", 4, "classification") && !outline("Median", "Wert in der Mitte der geordneten Reihe", "Median: Wert in der Mitte der geordneten Reihe", 5)
    && !outline("Varianz", "Mittlere quadrierte Abweichung", "Mittlere quadrierte Abweichung: Varianz", 5) && !outline("kritischer Wert", "> 1,96", "kritischer Wert: > 1,96", 5, "number", "properties")
    && !outline("Typ I", "Fehlalarm", "Typ I: Fehlalarm", 6, "classification"));
  check("a bare section line, an anchor across two lines and a figure anchor rest on no overview line",
    !outline("Statistik I", "Kennwerte der Streuung", "Kennwerte der Streuung", 1, "example", "example")
    && !outline("Lagemaße", "Kennwerte der Verteilung", "Kennwerte der Verteilung: Lagemaße (Mittelwerte) Kennwerte der Streuung", 1)
    && !outline("Lagemaße", "Kennwerte der Verteilung", "[Abbildung S. 1: Gliederung]", 1));
}

// §2 no content
console.log("no content since P9d (noContent) and through the reduce");
{
  const nc = (f: Partial<FactDraft> & { subject: string }, anchor: string, n = 4) =>
    noContent({ relation: "", value: "", qualifier: "", ...f }, anchor, page(n), null);
  check("a definition on an overview line is none; its classification reading is content",
    nc({ subject: "Median", relation: ":", value: "Lagemaße", type: "definition", facet: "definition" }, "Lagemaße: Median, Modus", 3)
    && !nc({ subject: "Kennwerte der Verteilung", relation: ":", value: "Lagemaße (Mittelwerte)", type: "classification", facet: "definition" }, "Kennwerte der Verteilung: Lagemaße (Mittelwerte)", 1));
  check("a VALUE of pronouns only is none („Die Stichprobe repräsentiert sie“); a VALUE that names something is content",
    nc({ subject: "Die Stichprobe", relation: "repräsentiert", value: "sie" }, "Die Stichprobe repräsentiert sie") && nc({ subject: "The sample", relation: "represents", value: "them" }, "The sample represents them")
    && !nc({ subject: "Die Stichprobe", relation: "repräsentiert", value: "die Population" }, "Die Stichprobe repräsentiert die Population")
    && !nc({ subject: "Effektstärke", relation: ":", value: "ES" }, "Effektstärke: ES"));
  check("a list member with nothing but its name while its anchor labels it — a bracket or a colon — is none",
    nc({ subject: "Ordinalskala", type: "classification", setKey: "S1" }, "Ordinalskala (Rangordnung)") && nc({ subject: "Ordinalskala", type: "classification", setKey: "S1" }, "Ordinalskala: Rangordnung"));
  check("never an example or a step member, a member whose anchor is its name, a sibling after a comma, a member with a VALUE",
    !nc({ subject: "Ordinalskala", type: "example", setKey: "S1" }, "Ordinalskala (Rangordnung)") && !nc({ subject: "Ordinalskala", type: "step", setKey: "S1" }, "Ordinalskala: Rangordnung")
    && !nc({ subject: "Verhältnisskala", type: "classification", setKey: "S1" }, "Verhältnisskala")
    && !nc({ subject: "Modus", type: "classification", setKey: "S1" }, "Lagemaße (Median, Modus, Mittelwert)", 3)
    && !nc({ subject: "Ordinalskala", relation: ":", value: "Rangordnung", type: "classification", setKey: "S1" }, "Ordinalskala: Rangordnung"));
  check("[P9e, Must 2b] a plain fact that says nothing beyond its SUBJECT is none („Varianz“ with VALUE „-“, its content only in ALSO_CALLED); an abbreviation is content",
    nc({ subject: "Ordinalskala", type: "classification" }, "Ordinalskala (Rangordnung)") && nc({ subject: "Varianz", value: "-", type: "definition", alsoCalled: ["Streuung"] }, "Varianz (Streuung)")
    && saysNothing({ subject: "Varianz", relation: "", value: "" }, false) && !saysNothing({ subject: "Varianz", relation: "", value: "" }, true)
    && !nc({ subject: "Effektstärke", relation: ":", value: "ES" }, "Effektstärke: ES") && !saysNothing({ subject: "Effektstärke", relation: ":", value: "ES" }, false)
    && !nc({ subject: "Varianz", value: "Streuung", type: "definition" }, "Varianz (Streuung)"));
  check("[review P9E-COR-1] a VALUE that is a symbol or a number is content („Stichprobenumfang = n“, „α = 5 %“, „df = n − 1“); a VALUE repeating SUBJECT's words is kept as before P9e",
    [["Stichprobenumfang", "=", "n"], ["Signifikanzniveau α", "=", "5 %"], ["Freiheitsgrade (df)", "=", "n − 1"], ["Korrelationskoeffizient", ":", "r"], ["Anzahl der Faktoren", ":", "2"]]
      .every(([subject, relation, value]) => !nc({ subject, relation, value, type: "definition" }, `${subject} ${relation} ${value}`) && !saysNothing({ subject, relation, value }, false))
    && !nc({ subject: "Varianz", relation: ":", value: "Varianz", type: "definition" }, "Varianz") && !saysNothing({ subject: "Varianz", relation: ":", value: "Varianz" }, false));

  const units = [unit("u-over", "U1", "Lagemaße", "Definition", 3), unit("u-norm", "U2", "Normalverteilung", "Structure", 8)];
  const r = reduceBuild(reply([
    fr("F1", "U1", "definition", "definition", "Median", ":", "Lagemaße", 3, "Lagemaße: Median, Modus"),
    fr("F2", "U1", "definition", "classification", "Lagemaße", ":", "Median, Modus", 3, "Lagemaße: Median, Modus"),
    fr("F3", "U2", "properties", "property", "Normalverteilung", ":", "symmetrisch, eingipflig", 8, "Form: symmetrisch, eingipflig"),
  ]), { mode: "units", units, pages: PAGES, names: nameLexicon(PAGES), existing: [], caps: ROOMY });
  const f = (key: string) => r.facts.find((x) => x.key === key);
  check("the reduce: the overview slide yields no „Median: Lagemaße“ definition, its classification stays; a Structure keeps its properties facet",
    f("F1")?.status === "dropped" && f("F1")?.note === "no_content" && f("F2")?.status === "anchored" && f("F3")?.status === "anchored" && f("F3")?.draft.facet === "properties",
    r.facts.map((x) => [x.key, x.status, x.note, x.draft.facet]));
}

{
  // [P9d] In a Kern unit an outline line's fact is no core fact (`reduceBuild`): its classification keeps its builder's
  // tier, and the definition read backwards from it drops as no_content without earning the Kern a repair (it waits).
  const kern = [unit("u-kern", "U1", "Streuungsmaße", "Definition", 3, { kern: true, tier: "T1" })];
  const k = reduceBuild(reply([
    fr("F1", "U1", "definition", "definition", "Median", ":", "Lagemaße", 3, "Lagemaße: Median, Modus"),
    fr("F2", "U1", "definition", "classification", "Varianz", ":", "Streuungsmaße", 3, "Streuungsmaße: Varianz, Spannweite", { tier: "T2" }),
  ]), { mode: "units", units: kern, pages: PAGES, names: nameLexicon(PAGES), existing: [], caps: ROOMY });
  const kf = (key: string) => k.facts.find((x) => x.key === key);
  check("the reduce: in a Kern unit the overview's classification is no core fact (its builder's T2, not T1); the backwards definition drops, no repair",
    kf("F2")?.status === "anchored" && kf("F2")?.core === false && kf("F2")?.draft.tier === "T2" && kf("F1")?.note === "no_content" && kf("F1")?.core === false
    && k.repairUnits.length === 0, k.facts.map((x) => [x.key, x.status, x.note, x.core, x.draft.tier]));
}

// §3 dedupe by overview line
console.log("dedupe by overview line (dedupeFacts with the upload's pages)");
{
  const LINE = "Kennwerte der Verteilung: Lagemaße (Mittelwerte)";
  let order = 0;
  const built = (key: string, unitId: string, kind: CardKind, pageNo: number, subject: string, value: string, anchor: string, type: FactType, facet: string): DedupeFact => {
    const draft: FactDraft = {
      unitKey: unitId, facet, type, tier: "T2", subject, relation: ":", value, qualifier: "", direction: "none", system: null, variant: null, keySlot: keySlotOf(type),
      persons: null, subjectFrom: "anchor", setKey: null, pos: null, alsoCalled: [], page: pageNo, anchor,
    };
    return { key, order: order++, unitId, newUnitKey: null, replacesId: null, unitRef: { kind }, draft, text: renderFact(draft), page: pageNo, core: false, anchorKind: "text", status: "anchored", note: null, sourceId: "S" };
  };
  const units = [{ id: "u-lage", kind: "Definition" as CardKind, sourceId: "S" }, { id: "u-kenn", kind: "Construct" as CardKind, sourceId: "S" },
    { id: "u-stat", kind: "Definition" as CardKind, sourceId: "S" }];
  const run = (facts: DedupeFact[], existing: UploadFact[] = [], pages: KnowledgePage[] | null = PAGES) => {
    const dropped = new Map<string, string>();
    const d = dedupeFacts(facts, existing, units, (x, note) => { x.status = "dropped"; x.note = note; dropped.set(x.key, note); }, pages ?? undefined);
    return { dropped, d };
  };
  const trio = () => [
    built("A", "u-lage", "Definition", 2, "Kennwerte der Verteilung", "Lagemaße (Mittelwerte)", LINE, "classification", "definition"),
    built("B", "u-kenn", "Construct", 1, "Statistik I", LINE, LINE, "example", "example"),
    built("C", "u-stat", "Definition", 7, "Lagemaße", "Kennwerte der Verteilung (Mittelwerte)", "Lagemaße (Mittelwerte)", "classification", "definition"),
  ];
  const all = run(trio());
  check("three units on one overview line, on three pages that repeat it, keep ONE fact; the others are duplicates of it",
    all.dropped.size === 2 && [...all.dropped.values()].every((n) => /^duplicate_of:/.test(n)), [...all.dropped]);
  const noPages = run(trio(), [], null);
  check("without the pages (the pre-P9d call) the overview copies stay apart", noPages.dropped.size === 0, [...noPages.dropped]);
  const sameAnchor = run([
    built("M1", "u-lage", "Definition", 5, "Median", "Wert in der Mitte der geordneten Reihe", "Median: Wert in der Mitte der geordneten Reihe", "definition", "definition"),
    built("M2", "u-kenn", "Construct", 5, "Median", "Mitte", "Median: Wert in der Mitte der geordneten Reihe", "property", "conditions"),
  ]);
  check("two facts on one line that is no overview stay apart", sameAnchor.dropped.size === 0, [...sameAnchor.dropped]);
  const storedCopy: UploadFact = {
    id: "e1", unitId: "u-stat", facet: "example", type: "example", tier: "T2", subject: "Statistik I", relation: ":", value: LINE, text: `Statistik I: ${LINE}`,
    page: 7, status: "anchored", core: false, figure: false, setMember: false, note: null, anchor: LINE,
  };
  const withStored = run([built("A", "u-lage", "Definition", 2, "Kennwerte der Verteilung", "Lagemaße (Mittelwerte)", LINE, "classification", "definition")], [storedCopy]);
  check("a stored copy on that line is a rival across units: one of the two gives way", withStored.dropped.size + withStored.d.displaced.length === 1
    && (withStored.d.displaced[0]?.factId === "e1" || /^duplicate_of:e1$/.test(withStored.dropped.get("A") ?? "")), { dropped: [...withStored.dropped], displaced: withStored.d.displaced });

  // Review P9D-COR-7: one overview line keeps one fact per NAME it classifies — a set's members written member-first
  // („Median – Lagemaße“) and two units classifying two names stay; the same name classified twice is one fact.
  const member = (key: string, name: string) => built(key, "u-lage", "Definition", 3, name, "Lagemaße", "Lagemaße: Median, Modus", "classification", "definition");
  const members = [member("S-M", "Median"), member("S-O", "Modus")];
  for (const m of members) m.draft.setKey = "S1";
  const spread = (key: string, unitId: string, kind: CardKind, name: string) => built(key, unitId, kind, 3, name, "Streuungsmaße", "Streuungsmaße: Varianz, Spannweite", "classification", "definition");
  const [setRun, namesRun, againRun] = [run(members), run([spread("V", "u-lage", "Definition", "Varianz"), spread("W", "u-stat", "Definition", "Spannweite")]),
    run([spread("V", "u-lage", "Definition", "Varianz"), spread("V2", "u-kenn", "Construct", "Varianz")])];
  check("one overview line, one fact per name: a set's members stay, two names in two units stay, one name twice is one fact",
    setRun.dropped.size === 0 && namesRun.dropped.size === 0 && againRun.dropped.size === 1 && /^duplicate_of:/.test([...againRun.dropped.values()][0] ?? ""),
    { set: [...setRun.dropped], names: [...namesRun.dropped], again: [...againRun.dropped] });

  // One anchor read from both ends is one fact (Must 3: anchor identity): the same page and anchor, the same words; the
  // same words on another page, or other words on the same anchor, stay apart.
  const CHAIN = "Streuungsmaße sind Kennwerte = Dispersionsmaße";
  const end1 = () => built("E1", "u-lage", "Definition", 5, "Streuungsmaße", "sind Kennwerte = Dispersionsmaße", CHAIN, "definition", "definition");
  const end2 = (pageNo: number, value = "Streuungsmaße sind Kennwerte") => built("E2", "u-kenn", "Construct", pageNo, "Dispersionsmaße", value, CHAIN, "definition", "definition");
  const [both, elsewhere, other] = [run([end1(), end2(5)], [], null), run([end1(), end2(6)], [], null), run([end1(), end2(5, "Streuungsmaße")], [], null)];
  check("one anchor read from both ends on one page: one fact across units (without the pages too); on another page or with other words the two stay apart",
    both.dropped.size === 1 && [...both.dropped.values()].every((n) => /^duplicate_of:/.test(n)) && elsewhere.dropped.size === 0 && other.dropped.size === 0,
    { both: [...both.dropped], elsewhere: [...elsewhere.dropped], other: [...other.dropped] });

  // A content line read backwards („Rangtests: Nichtparametrische Verfahren“) only classifies: the copy stating
  // the line keeps it, whichever builder finished first and whether the rival is built or stored.
  const RANK = "Nichtparametrische Verfahren: Rangtests";
  const content = () => built("K", "u-kenn", "Construct", 9, "Nichtparametrische Verfahren", "Rangtests", RANK, "property", "conditions");
  const backwards = () => built("R", "u-stat", "Definition", 9, "Rangtests", "Nichtparametrische Verfahren", RANK, "classification", "definition");
  const asStored = (x: DedupeFact, id: string): UploadFact => ({
    id, unitId: x.unitId as string, facet: x.draft.facet, type: x.draft.type, tier: "T2", subject: x.draft.subject, relation: ":", value: x.draft.value, text: x.text,
    page: 9, status: "anchored", core: false, figure: false, setMember: false, note: null, anchor: RANK,
  });
  const orders = [run([content(), backwards()]), run([backwards(), content()]), run([content()], [asStored(backwards(), "eR")]), run([backwards()], [asStored(content(), "eK")])];
  const kept = orders.map((o, i) => (i === 2 ? (o.d.displaced[0]?.factId === "eR" && !o.dropped.size) : i === 3 ? o.dropped.get("R") === "duplicate_of:eK" : !o.dropped.has("K") && o.dropped.get("R") === "duplicate_of:K"));
  check("the copy that states a content line beats its backwards classification in every order, built or stored", kept.every(Boolean),
    orders.map((o) => ({ dropped: [...o.dropped], displaced: o.d.displaced.map((x) => x.factId) })));
}

// §4 number conflicts
console.log("cross-page number conflicts (numberConflicts, conflictUpdates)");
{
  const F = (id: string, pageNo: number, subject: string, value: string, extra: Partial<ConflictFact> = {}): ConflictFact =>
    ({ id, sourceId: "S", page: pageNo, subject, relation: ":", value, qualifier: "", status: "verified", ...extra });
  const sign = numberConflicts([F("a", 4, "Signifikanz", "p < 0,05"), F("b", 12, "statistische Signifikanz", "p > 0,05")]);
  check("the sign printed wrong on one slide: the same subject head, the same number, the other side",
    eq(sign.map((c) => [c.ids, c.head, c.differs]), [[["a", "b"], "signifikanz", "sign"]]), sign);
  const value = numberConflicts([F("c", 2, "Ausreißer und Extremwerte", "mehr als 3 Standardabweichungen"), F("d", 7, "Extremwerte", "mehr als 2,5 Standardabweichungen", { status: "anchored" })]);
  check("another number for a coordinated subject's part, words for the sign, the unit after the number",
    eq(value.map((c) => [c.ids, c.head, c.differs, c.thresholds]), [[["c", "d"], "extremwerte", "value", ["mehr als 3 standardabweichungen", "mehr als 2.5 standardabweichungen"]]]), value);
  check("sign and number both differ; a verb RELATION and an approximator beside the threshold are no other content",
    numberConflicts([F("e", 3, "Power", "> 0,80"), F("f", 9, "Power", "< 0,90")])[0]?.differs === "sign_value"
    && numberConflicts([F("e2", 3, "Power", "> 0,80", { relation: "liegt bei" }), F("f2", 9, "Die Power", "ca. > 0,90", { relation: "beträgt" })])[0]?.differs === "value");
  check("subject heads: the coordinated parts' last words before a function word, brackets aside",
    eq([...subjectHeads("Ausreißer und reaktive Extremwerte (Tukey)")], ["ausreisser", "extremwerte"]) && eq([...subjectHeads("Anteil der Varianz")], ["anteil"]));
  const none = [
    [F("g", 4, "Signifikanz", "p < 0,05"), F("h", 4, "Signifikanz", "p > 0,05")],
    [F("i", 4, "Signifikanz", "p < 0,05"), F("j", 8, "Signifikanz", "p < .05")],
    [F("k", 4, "Signifikanz", "p < 0,05", { qualifier: "bei einseitigem Test" }), F("l", 8, "Signifikanz", "p < 0,10")],
    [F("m", 4, "Signifikanz", "p < 0,05 (zweiseitig)"), F("n", 8, "Signifikanz", "p < 0,10 (einseitig)")],
    [F("o", 4, "Stichprobe", "> 30 Personen"), F("p", 8, "Stichprobe", "> 30 %")],
    [F("q", 4, "Korrelation", "zwischen 0,3 und 0,5"), F("r", 8, "Korrelation", "> 0,5")],
    [F("s", 4, "Signifikanz", "p < 0,05"), F("t", 8, "Signifikanz", "p > 0,05", { status: "dropped" })],
    [F("u", 4, "Signifikanz", "p < 0,05"), F("v", 8, "Effektstärke", "d > 0,05")],
    [F("w", 4, "Mittelwert", "x -> 5"), F("x", 8, "Mittelwert", "> 6")],
    [F("y", 4, "Risikogruppen", "Kinder unter 5 Jahren"), F("z", 8, "Risikogruppen", "ältere Menschen über 65 Jahren")],
  ];
  const fired = none.map((pair, i) => [i, numberConflicts(pair).length] as const).filter(([, n]) => n);
  check("no conflict: one page, agreeing spellings, another condition, other labels, other units, a range, a dropped side, another subject, an arrow, a group named by a threshold",
    !fired.length, fired);
  // Review P9D-COR-2: a cut-off ladder or two subjects sharing a head are no conflict.
  const ladders = [
    [F("L1", 3, "p-Wert", "< 0,05", { relation: "signifikant bei" }), F("L2", 7, "p-Wert", "< 0,01", { relation: "hochsignifikant bei" })],
    [F("L3", 4, "Reliabilität", "< 0,70"), F("L4", 9, "Reliabilität", "< 0,50", { relation: "Abbruch der Testung bei" })],
    [F("L5", 3, "kritischer Wert", "> 1,96", { relation: "bei" }), F("L6", 9, "Effektstärke großer Wert", "> 0,8")],
    [F("L7", 3, "Stichprobengröße beim t-Test", "> 30"), F("L8", 9, "Stichprobengröße beim Chi-Quadrat-Test", "> 5")],
  ];
  const ladderFired = ladders.map((pair, i) => [i, numberConflicts(pair)] as const).filter(([, c]) => c.length);
  check("no conflict: two grades of one subject, a cut-off and its consequence, two subjects sharing only a head, one head with two conditions",
    !ladderFired.length, ladderFired);
  check("one subject: equal, or one part inside the other's with its head; one relation: linking verbs, comparisons and placing words aside",
    sameSubject("Die Power", "Power") === "power" && sameSubject("Extremwerte", "Ausreißer und reaktive Extremwerte") === "extremwerte"
    && sameSubject("kritischer Wert", "großer Wert") === null
    && [":", "–", "liegt bei", "beträgt", "liegt unter", "ist größer als"].every((r) => relationWords(r) === "")
    && relationWords("signifikant bei") === "signifikant" && relationWords("Abbruch der Testung bei") === "abbruch testung",
    [sameSubject("Die Power", "Power"), relationWords("liegt unter"), relationWords("Abbruch der Testung bei")]);
  const facts = [F("a", 4, "Signifikanz", "p < 0,05", { note: "direction_ambiguous" }), F("b", 12, "statistische Signifikanz", "p > 0,05")];
  const writes = conflictUpdates(facts, numberConflicts(facts));
  check("both sides conflicted, each naming the other, earlier notes kept",
    eq(writes, [{ factId: "a", status: "conflicted", note: "direction_ambiguous,conflict_of:b" }, { factId: "b", status: "conflicted", note: "conflict_of:a" }]), writes);
  const after = facts.map((f) => ({ ...f, ...writes.find((w) => w.factId === f.id) }));
  check("idempotent: a second run over the written rows finds the pair again and writes nothing",
    numberConflicts(after).length === 1 && conflictUpdates(after, numberConflicts(after)).length === 0
    && eq(conflictsNamed("x,conflict_of:b,conflict_of:c"), ["b", "c"]) && withConflictNote("conflict_of:b", ["b"]) === "conflict_of:b");
}

// §5 a missing slot word
console.log("a missing slot word (checkSlots)");
{
  const slots = (subject: string, relation: string, value: string, anchor: string) => {
    const r = checkSlots({ subject, relation, value, qualifier: "", direction: "none", system: null }, anchor,
      { names: nameLexicon([]), pageText: anchor, pageTitle: "", heading: null });
    return { ok: r.ok, teach: r.teachableByCode, codes: r.reasons.map((x) => `${x.code}:${x.detail}`) };
  };
  const SD = "Die Standardabweichung ist die Wurzel aus der Varianz.";
  const f3 = slots("Standardabweichung", "ist", "quadrierte Wurzel", SD);
  check("build-reduce F3: ok, not teachable, the word kept", f3.ok && !f3.teach && eq(f3.codes, ["slot_word_missing:value:quadrierte"]), f3);
  // test-team-grading §10's PATCH: `team-resolve-appeal.ts › checkedPatch` stages it if ok.
  const A = "Extremwerte liegen bei einer zweiten Messung näher am Mittelwert.";
  const patch = (v: string) => slots("Regression zur Mitte", "", `Extremwerte liegen ${v} näher am Mittelwert`, A);
  const later = patch("später"), three = patch("bei 3 Messungen");
  check("an appeal patch off only by words → staged for the pro re-check", later.ok && !later.teach
    && eq(later.codes, ["slot_word_missing:subject:regression", "slot_word_missing:value:spaeter"]), later);
  check("a number its anchor lacks → still rejected", !three.ok && three.codes.includes("number_missing:3"), three);
}

if (failures) {
  console.error(`\n${failures} fact-check check(s) failed.`);
  process.exit(1);
}
console.log("\nAll fact-check checks passed.");
