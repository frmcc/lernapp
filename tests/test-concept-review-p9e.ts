// @suite conceptknowledge
// Konzept-Lernen team engine — the P9e review's counterparts (the last fix round before P10), pure; statistics and
// psychology content only (root rule 12). Fourteenth file of `npm run test:conceptknowledge`.
/*
 * What is pinned, each beside the P9e fix it bounds (review ids P9E-…):
 *   §1 the settle: an overview's outline members home no unit with slides of its own, and the Reader-T3 ceiling reads
 *      the fact's own unit (COR-3); a Reader-T3 fact still reaches T2 with room (RULES-6 a); two readings share a slot
 *      only with one content on one page (RULES-6 b); a member-named unit on a far page keeps its breadth (RULES-6 c);
 *      a cause list stays its parent's set while a member is a unit of its own (FID-6, Must 6).
 *   §2 the Reader join: a header word and a skipped page give no emphasis (RULES-1); a qualifier of two words, a
 *      discriminator and a name with two bracketed variants keep two units (COR-4).
 *   §3 the settle input: an overview page from the Reader's skips, a unit with its name and pages (RULES-7).
 *   §4 pages and facts: an overlay or a recap slide is no overview (COR-9), a kept picture transcript is content
 *      (COR-10), RELATION-only copies one fact only in one unit (COR-8), a split bracket mended (FID-1).
 */
// SECTIONS (grep "^// §"):
//   §1 The settle · §2 The Reader join · §3 The settle input · §4 Pages and facts
import { computeCoverage, factCapsOf, type FactCaps, type KnowledgePage, type ReaderPart, type ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { nestedTwinsOf } from "../src/lib/concepts/concept-settle-members";
import { outlinePagesOf } from "../src/lib/concepts/concept-fact-content";
import { dedupeFacts, type DedupeFact } from "../src/lib/concepts/concept-fact-dedupe";
import { reduceReader, unitNameKey } from "../src/lib/concepts/concept-reader-join";
import { crowdedNames, sameReaderUnit } from "../src/lib/concepts/concept-reader-upload";
import { balancedSlots } from "../src/lib/concepts/concept-build-repairs";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { IMAGE_TEXT_MARK, nameLexicon } from "../src/lib/concepts/concept-anchor";
import { keySlotOf, renderFact, type CardKind, type FactDraft } from "../src/lib/concepts/concept-facts";
import { CONCEPT_BUILD } from "../src/lib/prompts/quiz-concept-build.prompt";
import { settleInputOf } from "../src/lib/team/team-knowledge-settle";
import type { UploadState } from "../src/lib/team/team-code-roles";
import { ROOMY, fr, reply, unit as buildUnit } from "./concept-settle-fixtures";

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
const def = { type: "definition", facet: "definition" } as const;
const set = (id: string, unitId: string, name: string): SettleSet => ({ id, unitId, ordered: false, name, askable: true });
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 3, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2, ...extra });

// §1 The settle
console.log("the settle: overview members, the Reader-T3 ceiling, nested readings, far member units, a parent's list");
{
  // COR-3: „Inferenzstatistik: t-Test, Varianzanalyse, Chi-Quadrat-Test“ lists what the deck goes on to teach.
  const outlined = (subject: string) => F(`m-${subject}`, "over", 10, subject, "", "-", { type: "classification", tier: "T2", setId: "S", outline: true, anchor: subject });
  const over = settleTiers([outlined("t-Test"), outlined("Varianzanalyse"), outlined("Chi-Quadrat-Test"),
    F("t1", "ttest", 11, "t-Test", "=", "Vergleich zweier Mittelwerte", { ...def, anchor: "t-Test = Vergleich zweier Mittelwerte" }),
    F("a1", "anova", 13, "Varianzanalyse", "=", "Vergleich mehrerer Mittelwerte", { ...def, anchor: "Varianzanalyse = Vergleich mehrerer Mittelwerte" }),
  ], [U("over", { tier: "T3", name: "Inferenzstatistik", sourceId: "S", pageFrom: 10, pageTo: 10 }), U("ttest", { tier: "T1", name: "t-Test", sourceId: "S", pageFrom: 11, pageTo: 12 }),
    U("anova", { tier: "T1", name: "Varianzanalyse", sourceId: "S", pageFrom: 13, pageTo: 14 })], caps({ t1: 4 }), { sets: [set("S", "over", "Verfahren")] });
  check("[COR-3] an overview's outline members home no unit with slides of its own: „t-Test“ keeps its breadth beside the Reader-T3 overview, its definition T1 like „Varianzanalyse“'s",
    eq(over.memberUnits, {}) && over.tiers.t1 === "T1" && over.tiers.a1 === "T1", over);
  // …and a member-named unit the Reader marked T3 stays below T1 although its list's unit is Reader-T1.
  const members = [F("e1", "fehler", 5, "Typ-I-Fehler", "—", "α-Fehler", { type: "classification", facet: "definition", setId: "S1" }),
    F("e2", "fehler", 5, "Typ-II-Fehler", "—", "β-Fehler", { type: "classification", facet: "definition", setId: "S1" })];
  const t3member = settleTiers([...members, F("td", "typ1", 6, "Typ-I-Fehler", ":", "Ablehnung einer wahren Nullhypothese", def)],
    [U("fehler", { tier: "T1", name: "Fehlerarten", sourceId: "S", pageFrom: 5, pageTo: 5 }), U("typ1", { tier: "T3", name: "Typ-I-Fehler", sourceId: "S", pageFrom: 5, pageTo: 6 })],
    caps({ t1: 5 }), { sets: [set("S1", "fehler", "2 Fehlerarten")] });
  check("[COR-3, call 5] the Reader-T3 ceiling reads the fact's own unit: a Reader-T3 member-named unit's fact takes T2 at most, its list's unit Reader-T1",
    eq(t3member.memberUnits, { typ1: "S1" }) && t3member.tiers.td === "T2", t3member);

  // RULES-6 (a): a Reader-T3 unit's fact still reaches T2 when T2 has room.
  const roomy = settleTiers([F("loud", "neben", 2, "Exkurs", ":", "Geschichte der Psychometrie", def), F("main", "haupt", 3, "Reliabilität", ":", "Genauigkeit einer Messung", { ...def, tier: "T2" })],
    [U("neben", { tier: "T3", emphasis: 5 }), U("haupt", { tier: "T2" })], caps({ t1: 1, t2: 2 }));
  check("[RULES-6 a] with room on T2 a Reader-T3 unit's fact is studied there, never on T1", roomy.tiers.loud === "T2" && roomy.tiers.main === "T2" && roomy.slots.T1 === 0, roomy);

  // RULES-6 (b): nested readings take one slot only with one content on one page, never for a figure anchor.
  const reading = (id: string, pageNo: number, subject: string, value: string, anchor: string) => ({ id, sourceId: "S", page: pageNo, anchor, slots: { subject, relation: ":", value, keySlot: "subject" } });
  const twins = nestedTwinsOf([
    reading("core", 3, "Lagemaße", "Median (Wert in der Mitte der geordneten Reihe)", "Lagemaße: Median (Wert in der Mitte der geordneten Reihe)"),
    reading("med", 3, "Median", "Wert in der Mitte der geordneten Reihe", "Median (Wert in der Mitte der geordneten Reihe)"),
    reading("rob", 3, "Median", "robust gegen Ausreißer", "Median"),
    reading("far", 4, "Median", "Wert in der Mitte der geordneten Reihe", "Median (Wert in der Mitte der geordneten Reihe)"),
    reading("fig1", 5, "Boxplot", "Median und Quartile", "[Abbildung S. 5: Boxplot]"), reading("fig2", 5, "Boxplot", "Median und Quartile", "[Abbildung S. 5: Boxplot mit Median]"),
  ]);
  check("[RULES-6 b] one statement read twice on one page shares a slot; another content under a nesting anchor, the same anchor on another page, a figure anchor keep their own",
    eq(twins.get("core"), ["med"]) && !twins.has("rob") && !twins.has("far") && !twins.has("fig1") && !twins.has("fig2"), [...twins]);

  // RULES-6 (c): the unit named after a list's member far from the list keeps its breadth.
  const far = settleTiers([...members, F("fd", "fehler", 5, "Fehlerarten", ":", "Entscheidungsfehler beim Hypothesentest", def),
    F("td", "typ1", 9, "Typ-I-Fehler", ":", "Ablehnung einer wahren Nullhypothese", def)],
  [U("fehler", { tier: "T1", name: "Fehlerarten", sourceId: "S", pageFrom: 5, pageTo: 5 }), U("typ1", { tier: "T1", name: "Typ-I-Fehler", sourceId: "S", pageFrom: 9, pageTo: 9, lectureId: "L2" })],
  caps({ t1: 3 }), { sets: [set("S1", "fehler", "2 Fehlerarten")] });
  check("[RULES-6 c] a unit named after a member on a far page is no member: it keeps its breadth (its definition T1)", eq(far.memberUnits, {}) && far.tiers.td === "T1", far);

  // FID-6 (Must 6): „Ursachen von Messfehlern“ stays the parent's list while „Zufallsfehler“ is a unit of its own.
  const lines = ["Messfehler", "Ursachen von Messfehlern:", "Zufallsfehler: unsystematische Schwankungen", "systematischer Fehler: verzerrt alle Werte gleich",
    "Beobachterfehler: Urteil des Beobachters", "Instrumentfehler: ungenaues Messgerät"];
  const page: KnowledgePage = { sourceId: "S1", page: 5, title: "Messfehler", text: lines.join("\n"), tableText: "", figureHeavy: false, textless: false, words: 20 };
  const cause = (key: string, line: string) => { const [subject, value] = line.split(": "); return fr(key, "U1", "definition", "classification", subject, ":", value, 5, line, { set: "S1" }); };
  const red = reduceBuild(reply([cause("F1", lines[2]), cause("F2", lines[3]), cause("F3", lines[4]), cause("F4", lines[5]),
    fr("F5", "U2", "definition", "definition", "Zufallsfehler", ":", "unsystematische Schwankungen", 5, lines[2])],
  { sets: [{ key: "S1", unit: "U1", name: "Ursachen von Messfehlern", ordered: "nein", tier: "T2", size: "4" }] }),
  { mode: "units", units: [buildUnit("u-mf", "U1", "Messfehler", "Definition", 5, { tier: "T1", sourceId: "S1" }), buildUnit("u-zf", "U2", "Zufallsfehler", "Definition", 5, { sourceId: "S1" })],
    pages: [page], names: nameLexicon([page]), existing: [], caps: ROOMY });
  const s1 = red.sets.find((x) => x.key === "S1");
  check("[FID-6] the reduce keeps the cause list with its four members in the parent's unit; the member unit's own line is one fact with its member (no second copy)",
    s1?.status === "complete" && s1.memberKeys.length === 4 && s1.unitId === "u-mf" && red.facts.find((f) => f.key === "F5")?.status === "dropped",
    [red.sets, red.facts.map((f) => [f.key, f.status, f.note])]);
  const placed = settleTiers(red.facts.filter((f) => f.status !== "dropped").map((f) => F(f.key, f.unitId as string, f.page, f.draft.subject, f.draft.relation, f.draft.value,
    { type: f.draft.type, facet: f.draft.facet, setId: f.draft.setKey ? "S1" : null, anchor: f.draft.anchor, sourceId: "S1" })),
  [U("u-mf", { tier: "T1", name: "Messfehler", sourceId: "S1", pageFrom: 5, pageTo: 5 }), U("u-zf", { tier: "T1", name: "Zufallsfehler", sourceId: "S1", pageFrom: 5, pageTo: 5 })],
  caps({ t1: 4 }), { sets: [set("S1", "u-mf", "Ursachen von Messfehlern")] });
  check("…the settle counts „Zufallsfehler“ as the list's member (no breadth of its own)", eq(placed.memberUnits, { "u-zf": "S1" }), placed);
  check("…CONCEPT_BUILD rule 11 says so in both languages", CONCEPT_BUILD.de.includes("Eine Ursachen- oder Typenliste auf der Seite ihres Oberbegriffs bleibt das SET seiner Einheit")
    && CONCEPT_BUILD.en.includes("A cause or type list on the page of its parent term stays the SET of the parent's unit"));
}

// §2 The Reader join
console.log("the Reader join: emphasis off the header and the skipped pages, units with qualified brackets");
{
  const HEADER = "Statistik – Testverfahren";
  const pg = (n: number, title: string, body: string): KnowledgePage => {
    const text = `${HEADER}\n${title}\n${body}`;
    return { sourceId: "S", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length };
  };
  const pages = [
    pg(1, "Streuung", "Die Varianz misst die Streuung um den Mittelwert"), pg(2, "Streuung", "Die Varianz ist die mittlere quadrierte Abweichung"),
    pg(3, "Streuung", "Aus der Varianz folgt die Standardabweichung"), pg(4, "Lage", "Der Median teilt die geordnete Reihe"), pg(5, "Lage", "Der Modus ist der häufigste Wert"),
    pg(6, "Gliederung", "Inferenzstatistik\nDeskriptive Statistik"), pg(7, "Gliederung", "Inferenzstatistik\nTestverfahren im Überblick"),
    pg(8, "Gliederung", "Inferenzstatistik\nZusammenhangsmaße"), pg(9, "Schluss auf die Population", "Von der Stichprobe zur Population schließen"),
  ];
  const unit = (key: string, name: string, pagesOf: string): ReaderUnitReply => ({
    key, topic: "T1", name, kind: "Begriff", kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages: pagesOf, anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-",
  });
  const parts = [{ key: "reader:0", sourceId: "S", pages: [1, 9], reply: {
    map: { materialLanguage: "Deutsch", discipline: "statistics", subfield: "Inferenzstatistik", moduleFit: "ja", notation: "-", argument: "", skip: "S. 6: Gliederung; S. 7: Gliederung; S. 8: Gliederung" },
    topics: [{ key: "T1", title: "Testverfahren", summary: "" }], figures: [], hints: [], lastPageRead: 9,
    units: [unit("U1", "Testverfahren", "1-5"), unit("U2", "Varianz", "1-3"), unit("U3", "Inferenzstatistik", "9")],
  } }] as unknown as ReaderPart[];
  const join = reduceReader(parts, { pages, kernCap: 2 });
  const emphasis = (name: string) => join.units.find((u) => u.name === name)?.emphasis;
  check("[RULES-1] a unit named by a whole word of the running header gets no emphasis from it; a body mention on three pages still scores",
    emphasis("Testverfahren") === 0 && emphasis("Varianz") === 1, join.units.map((u) => [u.name, u.emphasis]));
  check("[RULES-1] a name printed only on pages the Reader skipped scores nothing", emphasis("Inferenzstatistik") === 0, join.units.map((u) => [u.name, u.emphasis]));

  const at = (name: string, from: number, to = from) => ({ name, sourceId: "S", pageFrom: from, pageTo: to });
  const crowded = crowdedNames(["Korrelation", "Korrelation (Pearson)", "Korrelation (Spearman)"], unitNameKey);
  check("[COR-4] a qualifier of two words or a discriminator keeps two units, also after a merge widened the range; a name with two bracketed variants merges none of them",
    sameReaderUnit(at("t-Test", 10), at("t-Test (abhängige Stichproben)", 11), unitNameKey) === null && sameReaderUnit(at("t-Test", 10), at("t-Test (abhängig)", 11), unitNameKey) === null
    && sameReaderUnit(at("t-Test", 10, 11), at("t-Test (unabhängige Stichproben)", 12), unitNameKey) === null && crowded.has("korrelation")
    && sameReaderUnit(at("Korrelation", 6), at("Korrelation (Spearman)", 7), unitNameKey, crowded) === null, [...crowded]);
  check("…an alias-like bracket — one word, an abbreviation — still joins the plain name", eq(sameReaderUnit(at("Streuungsmaße", 2), at("Streuungsmaße (Überblick)", 1), unitNameKey), { plain: "a" })
    && eq(sameReaderUnit(at("Varianzanalyse (ANOVA)", 4), at("Varianzanalyse", 5), unitNameKey), { plain: "a" }));
}

// §3 The settle input
console.log("the settle input: overview pages from the Reader's skips, units with names and pages");
{
  const page = (n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage =>
    ({ sourceId: "S", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length, ...extra });
  const pages = [page(1, "Gliederung", "Gliederung\nDeskriptive Statistik\nInferenzstatistik"),
    page(2, "Boxplot", `Boxplot\n${IMAGE_TEXT_MARK}\nMedian und Quartile im Boxplot, Ausreißer als Punkte`, { pictureBody: true }), page(3, "Median", "Median\nDer Median teilt die geordnete Reihe")];
  const row = (id: string, pageNo: number, subject: string, value: string) => ({ id, conceptId: "u1", sourceId: "S", page: pageNo, facet: "properties", type: "property", tier: "T2",
    status: "verified", note: null, anchorKind: "text", text: `${subject}: ${value}`, setId: null, subject, relation: ":", value, keySlot: "value", anchor: `${subject} ${value}` });
  const u1 = { id: "u1", handle: "K1", name: "Lagemaße", kind: "Definition" as CardKind, kern: false, tier: "T1" as const, emphasis: 0, rank: "B", lectureId: "L1", moduleCode: "M2",
    sourceId: "S", pageFrom: 1, pageTo: 3, precision: false, pagesUnverified: false, buildState: "built", cardRev: 1 };
  const facts = [row("f1", 1, "Teilgebiete", "Deskriptive Statistik"), row("f2", 2, "Boxplot", "Median und Quartile"), row("f3", 3, "Median", "teilt die geordnete Reihe")];
  const state = { uploadId: "up", units: [u1], unitById: new Map([["u1", u1]]), pages, pageByKey: new Map(pages.map((p) => [`S|${p.page}`, p])), names: nameLexicon(pages), facts, sets: [] } as unknown as UploadState;
  const input = settleInputOf({ input: {} }, state, () => false, [{ sourceId: "S", page: 1 }, { sourceId: "S", page: 2 }]);
  const outline = (id: string) => input.facts.find((f) => f.id === id)?.outline === true;
  check("[RULES-7] a fact on a page the Reader skipped without a kept transcript is outline; one on a skipped picture page with its transcript, or on a page the Reader kept, is not",
    outline("f1") && !outline("f2") && !outline("f3"), input.facts.map((f) => [f.id, f.outline ?? false]));
  check("…a unit reaches the settle with its name, source and page range (a member-named unit is found by them)",
    eq(input.units.map((u) => [u.id, u.name, u.sourceId, u.pageFrom, u.pageTo]), [["u1", "Lagemaße", "S", 1, 3]]), input.units);
}

// §4 Pages and facts
console.log("pages and facts: overlays and recaps, kept picture transcripts, RELATION-only copies, split brackets");
{
  const HEADER = "Psychologie – Methodenlehre";
  const deck = (pages: [number, string, string[]][]) => pages.map(([page, title, body]) => ({ sourceId: "S", page, title, text: [HEADER, title, ...body].join("\n") }));
  const block = ["Unabhängigkeit der Beobachtungen", "Normalverteilung der Residuen", "Gleiche Varianzen der Gruppen"];
  const overlay = deck([[6, "Einleitung", ["Vergleich zweier Gruppen"]], [7, "Voraussetzungen", block], [8, "Voraussetzungen", [...block, "Intervallskalierte Daten"]],
    [9, "Voraussetzungen", [...block, "Intervallskalierte Daten", "Keine Ausreißer"]], [10, "Ablauf", ["Hypothesen aufstellen"]]]);
  const recap = deck([[7, "Voraussetzungen", block], [8, "Prüfung", ["Levene-Test für die Varianzen"]], [9, "Zusammenfassung", block], [10, "Ablauf", ["Hypothesen aufstellen"]]]);
  check("[COR-9] an overlay that builds a slide up over the next pages and a recap restating one slide mark no overview page",
    outlinePagesOf(overlay, []).size === 0 && outlinePagesOf(recap, []).size === 0, [[...outlinePagesOf(overlay, [])], [...outlinePagesOf(recap, [])]]);

  const text = ["Statistik – Streuung", IMAGE_TEXT_MARK, "Streuungsmaße", "Spannweite: Maximum minus Minimum", "Varianz: mittlere quadrierte Abweichung",
    "Standardabweichung: Wurzel der Varianz", "Interquartilsabstand robust"].join("\n");
  const picture: KnowledgePage = { sourceId: "S", page: 5, title: "Statistik – Streuung", text, tableText: "", words: 3, textless: false, figureHeavy: true, pictureBody: true };
  const cov = computeCoverage([picture], [], [], []);
  check("[COR-10] a picture page whose kept transcript holds 12+ content words but under 40 words is content and joins the gap plan",
    cov.contentPages === 1 && eq(cov.gapCalls.flat().map((p) => p.page), [5]), cov);

  let order = 0;
  const built = (key: string, unitId: string, subject: string, relation: string, value: string, anchor: string): DedupeFact => {
    const draft: FactDraft = { unitKey: unitId, facet: "properties", type: "property", tier: "T2", subject, relation, value, qualifier: "", direction: "none", system: null, variant: null,
      keySlot: keySlotOf("property"), persons: null, subjectFrom: "anchor", setKey: null, pos: null, alsoCalled: [], page: 3, anchor };
    return { key, order: order++, unitId, newUnitKey: null, replacesId: null, unitRef: { kind: "Definition" }, draft, text: renderFact(draft), page: 3, core: false, anchorKind: "text",
      status: "anchored", note: null, sourceId: "S" };
  };
  const units = [{ id: "u-med", kind: "Definition" as CardKind, sourceId: "S" }, { id: "u-lage", kind: "Definition" as CardKind, sourceId: "S" }];
  const dropped = (facts: DedupeFact[]) => { const out: string[] = []; dedupeFacts(facts, [], units, (f, note) => { f.status = "dropped"; out.push(`${f.key}:${note}`); }); return out; };
  const anchor = "Median Eigenschaft: robust gegen Ausreißer";
  check("[COR-8] a copy differing only in RELATION is one fact in its unit; across two units each keeps its own",
    eq(dropped([built("A", "u-med", "Median", "Eigenschaft:", "robust gegen Ausreißer", anchor), built("B", "u-med", "Median", ":", "robust gegen Ausreißer", anchor)]), ["B:duplicate"])
    && eq(dropped([built("C", "u-med", "Median", "Eigenschaft:", "robust gegen Ausreißer", anchor), built("D", "u-lage", "Median", ":", "robust gegen Ausreißer", anchor)]), []));

  check("[FID-1] a bracket split across RELATION and VALUE is mended („Ordinalskala | ( | Rangordnung)“ → VALUE „Rangordnung“); balanced slots stay as written",
    eq(balancedSlots({ relation: "(", value: "Rangordnung)" }), { relation: "", value: "Rangordnung" }) && eq(balancedSlots({ relation: "[", value: "Rangskala]" }), { relation: "", value: "Rangskala" })
    && eq(balancedSlots({ relation: "misst", value: "die Streuung (Varianz)" }), { relation: "misst", value: "die Streuung (Varianz)" })
    && eq(balancedSlots({ relation: "(", value: "Rangordnung" }), { relation: "(", value: "Rangordnung" }));
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (P9e review).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (P9e review).");
