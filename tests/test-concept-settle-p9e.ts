// @suite conceptknowledge
// Konzept-Lernen team engine — the P9e settle slot (the third live run's fix round), pure; statistics and
// psychology content only (root rule 12). One file of `npm run test:conceptknowledge`.
/*
 * What is pinned:
 *   §1 who studies what (Must 2): a unit named after a list's member buys no breadth and its restating fact stays in
 *      the library, outside the page bound; two readings of one statement share one slot, the Kern's core keeps it;
 *      a fact that says nothing beyond its SUBJECT and a list on an overview page are never studied; a Reader-T3
 *      unit reaches T2 at most, after the others (call 5); a stated restriction before a plain fact of its kind.
 *   §2 the Reader join: no emphasis from the running header, a name only as whole words; units named twice merge
 *      (FID-1), two names that differ inside their brackets stay two.
 *   §3 the gap plan: a room per gap page (Must 6), a transcript restating a covered slide takes none, a skipped
 *      picture page with a kept transcript joins the plan (Must 5's contract).
 *   §4 slots and dedupe: a slot keeps an escaped line break (Must 3's fallback), a copy that differs only in RELATION is one
 *      fact (Must 6), overview pages (Must 2d).
 */
// SECTIONS (grep "^// §"):
//   §1 Who studies what · §2 The Reader join · §3 The gap plan · §4 Slots, dedupe, overview pages
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { computeCoverage, factCapsOf, planGapTasks, type FactCaps, type KnowledgePage, type PlanUnit, type ReaderPart, type ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import { GAP_PAGE_ROOM_MAX, gapRoomOf, settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { outlinePagesOf, runningHeadersOf, slotText } from "../src/lib/concepts/concept-fact-content";
import { relationOnly } from "../src/lib/concepts/concept-fact-dedupe";
import { reduceReader } from "../src/lib/concepts/concept-reader-join";
import { IMAGE_TEXT_MARK } from "../src/lib/concepts/concept-anchor";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const U = (id: string, extra: Partial<SettleUnit> = {}): SettleUnit => ({ id, kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", ...extra });
const F = (id: string, unitId: string, pageNo: number, subject: string, relation: string, value: string, extra: Partial<SettleFact> = {}): SettleFact => ({
  id, unitId, sourceId: "S", page: pageNo, type: "property", facet: "properties", tier: "T1", status: "anchored", note: null, core: false, figure: false,
  figureCap: false, text: `${subject}${relation === ":" ? ":" : ` ${relation}`} ${value}`.trim(), setId: null, slots: { subject, relation, value, keySlot: "subject" },
  anchor: `${subject} ${relation} ${value}`, ...extra,
});
const set = (id: string, unitId: string, name: string): SettleSet => ({ id, unitId, ordered: false, name, askable: true });
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 3, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2, ...extra });

// §1 Who studies what
console.log("who studies what (Must 2, calls 4 and 5)");
{
  // Must 2a: „Typ-I-Fehler“ is a member of the list „2 Fehlerarten“ on the same page: it buys no breadth of its own.
  const members = [
    F("m1", "fehler", 5, "Typ-I-Fehler", "—", "α-Fehler", { type: "classification", facet: "definition", setId: "S1" }),
    F("m2", "fehler", 5, "Typ-II-Fehler", "—", "β-Fehler", { type: "classification", facet: "definition", setId: "S1" }),
  ];
  const facts = (typ1Name: string) => ({
    units: [U("fehler", { tier: "T1", name: "Fehlerarten", sourceId: "S", pageFrom: 5, pageTo: 5 }), U("typ1", { tier: "T1", name: typ1Name, sourceId: "S", pageFrom: 5, pageTo: 6 }),
      U("power", { tier: "T1", name: "Teststärke", sourceId: "S", pageFrom: 7, pageTo: 7, lectureId: "L2" })],
    facts: [...members,
      F("fd", "fehler", 5, "Fehlerarten", ":", "Entscheidungsfehler beim Hypothesentest", { type: "definition", facet: "definition" }),
      F("td", "typ1", 6, "Typ-I-Fehler", ":", "Ablehnung einer wahren Nullhypothese", { type: "definition", facet: "definition" }),
      F("tr", "typ1", 6, "Typ-I-Fehler", ":", "α-Fehler", { type: "definition", facet: "definition" }),
      F("tr2", "typ1", 6, "Typ-I-Fehler", "heißt", "α-Fehler", { type: "property" }),
      F("pd", "power", 7, "Teststärke", ":", "Wahrscheinlichkeit, eine falsche Nullhypothese abzulehnen", { type: "definition", facet: "definition" }),
    ],
  });
  const named = facts("Typ-I-Fehler");
  const a = settleTiers(named.facts, named.units, caps({ t1: 2, t3PerPage: 1 }), { sets: [set("S1", "fehler", "2 Fehlerarten")] });
  check("a unit named after a list's member counts as that member (memberUnits) and buys no breadth: the list's unit and the other unit hold the T1 cap",
    eq(a.memberUnits, { typ1: "S1" }) && a.tiers.fd === "T1" && a.tiers.pd === "T1" && a.tiers.td !== "T1", a);
  check("…its facts that only restate the member stay in the library, outside the page bound (FID-7: none dropped)",
    a.tiers.tr === "T3" && a.tiers.tr2 === "T3" && a.counts.dropped === 0, a);
  const plain = facts("Fehlalarm");
  const b = settleTiers(plain.facts, plain.units, caps({ t1: 3 }), { sets: [set("S1", "fehler", "2 Fehlerarten")] });
  check("…a unit whose name is no member's label keeps its own breadth", eq(b.memberUnits, {}) && b.tiers.td === "T1", b);

  // Must 2c: „Lagemaße: Median (…)“ in a Kern's core and „Median: …“ in a unit of its own read one statement on one page.
  const twin = settleTiers([
    F("core", "lage", 3, "Lagemaße", ":", "Median (Wert in der Mitte der geordneten Reihe)", { type: "definition", facet: "definition", core: true,
      anchor: "Lagemaße: Median (Wert in der Mitte der geordneten Reihe)" }),
    F("med", "median", 3, "Median", ":", "Wert in der Mitte der geordneten Reihe", { type: "definition", facet: "definition", anchor: "Median (Wert in der Mitte der geordneten Reihe)" }),
    F("iqr", "iqr", 4, "Interquartilsabstand", ":", "Abstand zwischen erstem und drittem Quartil", { type: "definition", facet: "definition" }),
  ], [U("lage", { kind: "Construct", kern: true, tier: "T1" }), U("median", { tier: "T1" }), U("iqr", { tier: "T1", lectureId: "L2" })], caps({ t1: 1, t2: 0 }));
  check("two nested readings of one statement take one studied slot, kept by the Kern's core; the other unit counts as studied, so the free slot goes elsewhere",
    twin.tiers.core === "T1" && twin.counts.core === 1 && twin.tiers.med === "T3" && twin.tiers.iqr === "T1", twin);

  // Must 2b, 2d: nothing beyond the SUBJECT, a list on an overview page.
  const empty = settleTiers([
    F("v", "var", 2, "Varianz", "", "", { type: "definition", facet: "definition" }),
    F("o1", "ueber", 1, "Deskriptive Statistik", "", "", { type: "classification", facet: "definition", setId: "S2", outline: true }),
    F("o2", "ueber", 1, "Inferenzstatistik", "", "", { type: "classification", facet: "definition", setId: "S2", outline: true }),
  ], [U("var", { tier: "T1" }), U("ueber", { tier: "T1" })], caps({ t1: 3 }), { sets: [set("S2", "ueber", "Teilgebiete der Statistik")] });
  check("a fact that says nothing beyond its SUBJECT and a set row of overview members only reach the library",
    empty.tiers.v === "T3" && empty.setTiers.S2 === "T3" && empty.slots.T1 === 0, empty);

  // Call 5: a Reader-T3 unit's fact reaches T2 at most, after a Reader-T1/T2 unit's candidate on the same key.
  const t3 = settleTiers([
    F("loud", "neben", 2, "Exkurs", ":", "Geschichte der Psychometrie", { type: "definition", facet: "definition" }),
    F("main", "haupt", 3, "Reliabilität", ":", "Genauigkeit einer Messung", { type: "definition", facet: "definition", tier: "T2" }),
  ], [U("neben", { tier: "T3", emphasis: 5 }), U("haupt", { tier: "T2" })], caps({ t1: 1, t2: 1 }));
  check("[call 5] a Reader-T3 unit never takes T1 and yields T2 to a Reader-T2 unit's first row", t3.tiers.loud === "T3" && t3.tiers.main === "T2" && t3.slots.T1 === 0, t3);
  const rule = settleTiers([
    F("plain", "ki", 4, "Konfidenzintervall", ":", "Bereich plausibler Werte", { type: "definition", facet: "definition", tier: "T2" }),
    F("restr", "ki", 4, "Konfidenzintervall", ":", "enthält den wahren Wert nur mit 95 % Sicherheit, nicht sicher", { type: "definition", facet: "definition", tier: "T2" }),
  ], [U("ki")], caps({ t1: 0, t2: 1 }));
  check("a fact that states a restriction („nur … nicht“) goes before a plain fact of its kind", rule.tiers.restr === "T2" && rule.tiers.plain === "T3", rule);
}

// §2 The Reader join
console.log("the Reader join (emphasis, units named twice)");
{
  const HEADER = "Statistik – Testverfahren";
  const page = (n: number, title: string, body: string): KnowledgePage => {
    const text = `${HEADER}\n${title}\n${body}`;
    return { sourceId: "S", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length };
  };
  const pages = [
    page(1, "Streuungsmaße", "Varianz und Standardabweichung beschreiben die Streuung"), page(2, "Streuungsmaße", "Die Varianz ist die mittlere quadrierte Abweichung"),
    page(3, "Zwei Gruppen", "Der t-Test für abhängige Stichproben vergleicht Messwiederholungen"), page(4, "Zwei Gruppen", "Der t-Test für unabhängige Stichproben vergleicht Gruppen"),
    page(5, "Median", "Der Median teilt die geordnete Reihe in zwei Hälften"),
  ];
  const unit = (key: string, name: string, pagesOf: string, extra: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
    key, topic: "T1", name, kind: "Begriff", kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages: pagesOf, anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-", ...extra,
  });
  const reply = (units: ReaderUnitReply[]) => ({ map: null, topics: [{ key: "T1", title: "Testverfahren", summary: "" }], units, figures: [], hints: [], lastPageRead: 5 });
  const parts: ReaderPart[] = [
    { key: "reader:0", sourceId: "S", pages: [1, 3], reply: reply([unit("U1", "Test", "3", { tier: "T3" }), unit("U2", "Streuungsmaße (Überblick)", "1"), unit("U3", "Streuungsmaße", "2"),
      unit("U4", "t-Test (abhängige Stichproben)", "3")]) },
    { key: "reader:1", sourceId: "S", pages: [3, 5], reply: reply([unit("U1", "t-Test (unabhängige Stichproben)", "4"), unit("U2", "Lagemaße – der Median", "5")]) },
    { key: "reader:2", sourceId: "S", pages: [5, 5], reply: reply([unit("U1", "Median", "5")]) },
  ];
  const join = reduceReader(parts, { pages, kernCap: 2 });
  const byName = new Map(join.units.map((u) => [u.name, u]));
  check("the running header earns no emphasis: „Test“ inside „Testverfahren“ on every page gives nothing, and the unit keeps the Reader's T3",
    runningHeadersOf(pages).has("statistik - testverfahren") && byName.get("Test")?.emphasis === 0 && byName.get("Test")?.tier === "T3", join.units);
  check("[FID-1] two units named with and without brackets on touching pages are one, in one part too (the plain name kept); a dashed lead-in names its topic",
    byName.has("Streuungsmaße") && !byName.has("Streuungsmaße (Überblick)") && byName.get("Streuungsmaße")?.pageFrom === 1 && byName.get("Streuungsmaße")?.pageTo === 2
    && byName.has("Median") && !byName.has("Lagemaße – der Median"), [...byName.keys()]);
  check("…two names that differ inside their brackets stay two", byName.has("t-Test (abhängige Stichproben)") && byName.has("t-Test (unabhängige Stichproben)"));
}

// §3 The gap plan
console.log("the gap plan (Must 5, 6)");
{
  const base = { call: CONCEPT_POLICY.facts.perBuilderCall, perKern: 10, perUnit: 5 };
  check(`a gap call's room per page: ⌊call ÷ pages⌋ in [1, ${GAP_PAGE_ROOM_MAX}], the call no more than its pages hold`,
    eq(gapRoomOf(base, 8), { ...base, call: 16, perPage: 2 }) && eq(gapRoomOf(base, 3), { ...base, call: 12, perPage: 4 }) && eq(gapRoomOf(base, 20), { ...base, call: 16, perPage: 1 }));
  const units: PlanUnit[] = [1, 2, 3, 4].map((i) => ({ id: `u${i}`, kind: "Construct", precision: false, kern: false, tier: "T2", sourceId: "S", pageFrom: i, pageTo: i }));
  const plan = planGapTasks([Array.from({ length: 8 }, (_, i) => ({ sourceId: "S", page: 10 + i }))], units);
  check("a gap plan with 8 pages gives every page room (2 each inside the call's 16)", plan[0].input.room?.perPage === 2 && plan[0].input.room?.call === 16 && plan[0].input.gapPages?.length === 8);

  const words = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
  const slide = words("streuung", 45);
  const pg = (n: number, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage =>
    ({ sourceId: "S", page: n, title: `Folie ${n}`, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra });
  const picture = (n: number, transcript: string) => pg(n, `Folie ${n}\n${IMAGE_TEXT_MARK}\n${transcript}`, { words: 2, pictureBody: true, bodySparse: true });
  const pages = [pg(1, slide), picture(2, slide), picture(3, words("regression", 45)), picture(4, words("korrelation", 45)), pg(5, "Gliederung", { words: 1 })];
  const cov = computeCoverage(pages, [{ sourceId: "S", page: 1, lectureId: "L", status: "verified", teachable: true, figure: false }], [], [{ sourceId: "S", page: 4 }, { sourceId: "S", page: 5 }]);
  check("a transcript restating a covered slide takes no gap page; a new picture page does, and a skipped picture page with a kept transcript joins the plan",
    eq(cov.gapCalls.flat().map((p) => p.page), [3, 4]) && cov.contentPages === 4, cov);
}

// §4 Slots, dedupe, overview pages
console.log("slots, dedupe and overview pages (Must 2d, 3, 6)");
{
  check("[review P9E-COR-6] a slot keeps an escaped line break as written (the reduces read it only as a fallback); a LaTeX command stays („\\theta“)",
    slotText("Lagemaße \\n Median, Modus") === "Lagemaße \\n Median, Modus" && slotText("Streuungsmaße\\nVarianz") === "Streuungsmaße\\nVarianz" && slotText("\\theta = 0") === "\\theta = 0");
  const r = (subject: string, relation: string, value: string, page = 3, anchor = "Median: robust gegen Ausreißer") => ({ text: `${subject} ${relation} ${value}`, subject, relation, value, page, anchor });
  check("„Median Eigenschaft: robust“ and „Median: robust“ on one anchor are one fact, whatever their RELATION; so are „beschreibt | die Mitte“ and „: | beschreibt die Mitte“",
    relationOnly(r("Median", "Eigenschaft:", "robust gegen Ausreißer"), r("Median", ":", "robust gegen Ausreißer"))
    && relationOnly(r("Median (Lage)", "beschreibt", "die Mitte", 5, "Median: beschreibt die Mitte"), r("Median", ":", "beschreibt die Mitte", 5, "Median beschreibt die Mitte")));
  const both = "Der t-Test setzt Normalverteilung voraus, ist aber robust gegen Verletzungen der Normalverteilung";
  check("…never on another page, another anchor or another VALUE; [review P9E-COR-8] never two predicates on one anchor, a negated one, another source",
    !relationOnly(r("Median", ":", "robust gegen Ausreißer"), r("Median", ":", "robust gegen Ausreißer", 4))
    && !relationOnly(r("Median", ":", "robust gegen Ausreißer"), r("Median", ":", "robust gegen Ausreißer", 3, "Median ist robust"))
    && !relationOnly(r("Median", ":", "robust gegen Ausreißer"), r("Median", ":", "anfällig für Ausreißer"))
    && !relationOnly(r("t-Test", "setzt voraus", "Normalverteilung", 4, both), r("t-Test", "ist robust gegen Verletzungen der", "Normalverteilung", 4, both))
    && !relationOnly(r("Korrelation", "impliziert", "Kausalität", 4, "Korrelation impliziert keine Kausalität"), r("Korrelation", "impliziert keine", "Kausalität", 4, "Korrelation impliziert keine Kausalität"))
    && !relationOnly({ ...r("Median", "Eigenschaft:", "robust gegen Ausreißer"), sourceId: "S1" }, { ...r("Median", ":", "robust gegen Ausreißer"), sourceId: "S2" }));

  const HEADER = "Psychologie – Methodenlehre";
  const overview = "Deskriptive Statistik\nInferenzstatistik\nTestverfahren im Überblick";
  const deck = [
    { sourceId: "S", page: 1, title: "Übersicht", text: `${HEADER}\nÜbersicht\n${overview}` },
    { sourceId: "S", page: 2, title: "Lagemaße", text: `${HEADER}\nLagemaße\nDer Median teilt die Reihe` },
    { sourceId: "S", page: 3, title: "Übersicht", text: `${HEADER}\nÜbersicht\n${overview}` },
    { sourceId: "S", page: 4, title: "Streuung", text: `${HEADER}\nStreuung\nDie Varianz misst die Streuung` },
    { sourceId: "S", page: 5, title: "Übersicht", text: `${HEADER}\nÜbersicht\n${overview}` },
    { sourceId: "S", page: 6, title: "Gliederung", text: `${HEADER}\nGliederung\nDeskriptive Statistik · Inferenzstatistik` },
    { sourceId: "S", page: 7, title: "Boxplot", text: `${HEADER}\nBoxplot\n${IMAGE_TEXT_MARK}\nMedian und Quartile im Boxplot` },
  ];
  const outline = outlinePagesOf(deck, [{ sourceId: "S", page: 6 }, { sourceId: "S", page: 7 }]);
  check("overview pages: a page the Reader skipped without a kept transcript, and a page whose lines recur as a block on two others; never a skipped picture page with its transcript",
    eq([...outline].sort(), ["S|1", "S|3", "S|5", "S|6"]), [...outline]);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (settle P9e).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (settle P9e).");
