// @suite conceptknowledge
// Konzept-Lernen team engine — the P9g settle slot (the fifth live run's fix round), pure; statistics content only (root
// rule 12; run 5's cases are named by their Must/Should/Could ids). A file of `npm run test:conceptknowledge`.
/*
 * What is pinned, each fix beside the case it still rejects:
 *   §1 Must 2: FID-3's order (`definitionRank`) on every tier: a Reader-T2 unit's definition takes its slot ahead of its own
 *      threshold on one anchor line (run 5's text tie studied the sign error); the emphasis still comes first; [review] across
 *      units the topic spread decides, not FID-3's order.
 *   §2 Must 3, call 1: a set of definition lines (`definitionLinesOf`) — its members are plain facts for the core rule in the
 *      card rows (`hasCoreToAsk`, `soleCoreFactOf`), the settle (a Kern's line with the most content words on top — [review]
 *      never a one-word gloss by its letters —, the others carried by the core row) and the builder reduce (core, T1); a bare
 *      list, a set of kinds or of claims, one member stay list members.
 *   §3 Should 1: a name buys no slide breadth (run 5's acronym on an unstudied page); the claim members of ONE set on one page
 *      take their kinds in line order (`lineKinds`: one order whatever the order of the facts); a bare chart number (`bareNumber`) ranks as a name, never above its kind,
 *      [review] only on the chart path (a text slide's „15 %“ keeps its kind);
 *      each name that is its unit's only fact keeps its kind.
 *   §4 Could 1: a QUALIFIER's words count for two nested readings (`nestedTwinsOf`): one chart bar read by a study's unit and
 *      a concept's unit takes one studied slot; the other bar of the chart is no twin.
 */
// SECTIONS (grep "^// §"):
//   §1 Definitions on every tier · §2 Definition lines · §3 Names and line order · §4 One chart bar
import { factCapsOf, type FactCaps } from "../src/lib/concepts/concept-knowledge";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { NAME_RANK, bareNumber, definitionRank, factKindRank, namesOf } from "../src/lib/concepts/concept-settle-rank";
import { nestedTwinsOf } from "../src/lib/concepts/concept-settle-members";
import { definitionLinesOf, hasCoreToAsk, listMember, soleCoreFactOf, type CoreCandidate } from "../src/lib/concepts/concept-fact-rows";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { NAMES, PAGES, ctxOf, fr, reply, slide, unit } from "./concept-settle-fixtures";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}

const U = (id: string, extra: Partial<SettleUnit> = {}): SettleUnit => ({ id, kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", ...extra });
const F = (id: string, unitId: string, pageNo: number, subject: string, relation: string, value: string, extra: Partial<SettleFact> = {}): SettleFact => ({
  id, unitId, sourceId: "S", page: pageNo, type: "property", facet: "properties", tier: "T1", status: "anchored", note: null, core: false, figure: false,
  figureCap: false, text: `${subject}${relation === ":" ? ":" : ` ${relation}`} ${value}`.trim(), setId: null, slots: { subject, relation, value, keySlot: "subject" },
  anchor: `${subject} ${relation} ${value}`, ...extra,
});
const def = { type: "definition", facet: "definition" } as const;
const set = (id: string, unitId: string, name: string, askable = true): SettleSet => ({ id, unitId, ordered: false, name, askable });
const caps = (extra: Partial<FactCaps>): FactCaps => ({ ...factCapsOf(3), t2: 3, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2, ...extra });
const tierOf = (s: { tiers: Record<string, string> }, id: string) => s.tiers[id] ?? "-";

// §1 Definitions on every tier
console.log("Must 2: FID-3's order on every tier");
{
  // Run 5's Must 2 in statistics: a Reader-T2 unit's definition and its threshold rest on one anchor line, both kind 6; the
  // text tie put the sign („> 3 …“) before the definition's letters.
  const anchor = "Ausreißer: auffällig extremer Messwert, > 3 Standardabweichungen";
  const d = F("d", "aus", 4, "Ausreißer", ":", "auffällig extremer Messwert", { ...def, tier: "T2", anchor });
  const c = F("c", "aus", 4, "Ausreißer", ":", "> 3 Standardabweichungen", { type: "criterion", facet: "criteria", tier: "T2", anchor });
  const r = settleTiers([c, d], [U("aus")], caps({ t1: 0, t2: 1 }));
  check("a Reader-T2 unit's definition takes its one T2 slot ahead of its own threshold of the same kind (the text tie no longer decides)",
    factKindRank(d) === factKindRank(c) && tierOf(r, "d") === "T2" && tierOf(r, "c") === "T3", r.tiers);
  // Counterpart: the emphasis still comes before FID-3's order — a quieter unit's definition does not take a louder unit's slot.
  const loud = F("l", "ext", 4, "Extremwert", ":", "> 3 Standardabweichungen", { type: "criterion", facet: "criteria", tier: "T2", anchor });
  const quiet = F("q", "aus", 4, "Ausreißer", ":", "auffällig extremer Messwert", { ...def, tier: "T2", anchor });
  const e = settleTiers([quiet, loud], [U("aus", { emphasis: 0 }), U("ext", { emphasis: 2 })], caps({ t1: 0, t2: 1 }));
  check("…the emphasis still comes first: a louder unit's threshold keeps the slot against a quieter unit's definition",
    tierOf(e, "l") === "T2" && tierOf(e, "q") === "T3", e.tiers);
  // [P9g review] Only among ONE unit's defining facts: across units the topic spread decides (run 5: a TYPE definition of a
  // topic already studied took the T2 slot of another topic's criterion, and that topic went missing).
  const studied = F("s", "lage", 3, "Lagemaß", ":", "beschreibt die Mitte einer Verteilung", { ...def, tier: "T1" });
  const sameTopic = F("x", "med", 3, "Median", ":", "teilt die geordnete Reihe in zwei Hälften", { ...def, tier: "T2" });
  const otherTopic = F("y", "aus", 8, "Ausreißer", ":", "> 3 Standardabweichungen vom Mittelwert", { type: "criterion", facet: "criteria", tier: "T2" });
  const across = [U("lage", { tier: "T1" }), U("med"), U("aus", { lectureId: "L2" })];
  const spread = [[studied, sameTopic, otherTopic], [otherTopic, sameTopic, studied]].map((fs) => settleTiers(fs, across, caps({ t1: 1, t2: 1 })));
  check("…across units FID-3's order does not decide: another topic's criterion takes the T2 slot ahead of a studied topic's definition",
    definitionRank(sameTopic) > definitionRank(otherTopic) && spread.every((r) => tierOf(r, "s") === "T1" && tierOf(r, "y") === "T2" && tierOf(r, "x") === "T3"),
    spread.map((r) => r.tiers));
}

// §2 Definition lines
console.log("Must 3, call 1: a set of definition lines counts as plain facts for the core rule");
{
  const LINES = ["Bereich um einen Schätzwert", "überdeckt den wahren Parameter mit 95 % Sicherheit", "aus der Stichprobe berechnet"];
  const member = (setId: string, subject: string, value: string, extra: Partial<CoreCandidate> = {}) =>
    ({ setId, subject, value, type: "definition", facet: "definition", anchor: value, sourceId: "S", page: 7, ...extra });
  const lines = LINES.map((v, i) => member("S-def", i ? "Konfidenzintervall" : "Konfidenzintervall (KI)", v));
  const bare = [member("S-lage", "Lagemaße", "Median"), member("S-lage", "Lagemaße", "Modus")];
  const kinds = [member("S-arten", "Punktschätzer", "ein einzelner Wert"), member("S-arten", "Intervallschätzer", "ein Bereich von Werten")];
  const claims = [member("S-claim", "Konfidenzintervall", "wird mit n schmaler", { type: "property", facet: "properties" }),
    member("S-claim", "Konfidenzintervall", "hängt vom Niveau ab", { type: "property", facet: "properties" })];
  const found = definitionLinesOf([...lines, ...bare, ...kinds, ...claims, member("S-one", "Konfidenzintervall", "Bereich um einen Schätzwert")]);
  check("definitionLinesOf: ≥ 2 definitions of one term (a bracket aside), one line each, are a set of definition lines",
    found.has("S-def") && !listMember({ setId: "S-def" }, found) && listMember({ setId: "S-lage" }, found) && !listMember({ setId: null }, found), [...found]);
  check("…never a bare list he recalls by its VALUEs, a set of kinds, a set of claims about one term, or a set with one member",
    !found.has("S-lage") && !found.has("S-arten") && !found.has("S-claim") && !found.has("S-one"), [...found]);

  // The card rows (`hasCoreToAsk`, `soleCoreFactOf`): run 5's Must 3 shape — the lines and one fact of the second core facet.
  const purpose = { setId: null, subject: "Konfidenzintervall", value: "quantifiziert die Unsicherheit einer Schätzung", type: "property", facet: "purpose",
    anchor: "quantifiziert die Unsicherheit einer Schätzung", sourceId: "S", page: 7 };
  const withIds = <T,>(fs: T[], p: string) => fs.map((f, i) => ({ ...f, id: `${p}${i}` }));
  const none = new Map<string, { text: string; title: string }>();
  check("the lines are core facts he can be asked: a Kern with only its lines has a core; with another core fact none is its only one",
    hasCoreToAsk("Method", lines, none) && soleCoreFactOf("Method", withIds([...lines, purpose], "f"), none) === null);
  check("…a set of kinds filed under definition stays a list: no core of its own, the other core fact stays the only one",
    !hasCoreToAsk("Method", kinds, none) && soleCoreFactOf("Method", withIds([...kinds, purpose], "k"), none) === "k2");

  // The settle: a Kern's first line is on top, the core row asks the others (library only, though T1 has room).
  const ki = U("ki", { kind: "Method", kern: true, tier: "T1", emphasis: 2 });
  const sLines = LINES.map((v, i) => F(`l${i}`, "ki", 7, "Konfidenzintervall", ":", v, { ...def, setId: "S-def", line: i + 2 }));
  const sPurpose = F("p", "ki", 7, "Konfidenzintervall", ":", "quantifiziert die Unsicherheit einer Schätzung", { facet: "purpose", core: true, line: 6 });
  const fill = [F("x1", "v1", 8, "Spannweite", ":", "Maximum minus Minimum", def), F("x2", "v2", 9, "Varianz", ":", "mittlere quadrierte Abweichung", def)];
  const units = [ki, U("v1", { tier: "T1", lectureId: "L2" }), U("v2", { tier: "T1", lectureId: "L3" })];
  const r = settleTiers([...sLines, sPurpose, ...fill], units, caps({ t1: 4, t2: 0 }), { sets: [set("S-def", "ki", "Definition", false)] });
  const onT1 = sLines.filter((f) => tierOf(r, f.id) === "T1").map((f) => f.id);
  check("a Kern's definition lines: one is its core on top, beside the purpose; the other lines stay in the library though T1 has room",
    r.counts.core === 2 && onT1.length === 1 && sLines.filter((f) => tierOf(r, f.id) === "T3").length === 2 && tierOf(r, "x1") === "T1" && tierOf(r, "x2") === "T1"
    && r.slots.T1 === 2, { tiers: r.tiers, counts: r.counts, slots: r.slots });
  // [P9g review] The core pick goes by content words, never by the text tie: a one-word gloss sorting first stays off T1.
  const glossed = ["„Abweichungsbereich“", "„Vertrauensbereich“"].map((gloss) => {
    const fs = [gloss, LINES[0], LINES[1]].map((v, i) => F(`g${i}`, "ki", 7, "Konfidenzintervall", ":", v, { ...def, setId: "S-def", line: i + 2 }));
    return settleTiers(fs, [ki], caps({ t1: 4, t2: 0 }), { sets: [set("S-def", "ki", "Definition", false)] });
  });
  check("…the core on top is the line with the most content words, whatever the gloss's letters; the gloss stays in the library",
    glossed.every((g) => tierOf(g, "g2") === "T1" && tierOf(g, "g0") === "T3" && tierOf(g, "g1") === "T3" && g.counts.core === 1), glossed.map((g) => g.tiers));
  const kSet = ["Punktschätzer", "Intervallschätzer"].map((s, i) => F(`m${i}`, "ki", 7, s, "—", i ? "ein Bereich von Werten" : "ein einzelner Wert", { ...def, setId: "S-arten", line: i + 2 }));
  const k = settleTiers([...kSet, sPurpose, ...fill], units, caps({ t1: 4, t2: 0 }), { sets: [set("S-arten", "ki", "2 Schätzer")] });
  check("…a Kern's set of kinds stays out of its core: only the purpose is on top, the kinds rank as the list's parts",
    k.counts.core === 1 && tierOf(k, "p") === "T1", { tiers: k.tiers, counts: k.counts });

  // The builder reduce: the lines of a Kern's „Definition“ set are core facts (T1), a set of kinds is not.
  const page = slide(7, "Konfidenzintervall", ["Definition", ...LINES, "Zweck", "quantifiziert die Unsicherheit einer Schätzung", "2 Schätzer",
    "Punktschätzer: ein einzelner Wert", "Intervallschätzer: ein Bereich von Werten"]);
  const pages = [...PAGES, page];
  const kern = unit("u-kix", "U7", "Konfidenzintervall", "Method", 7, { kern: true, tier: "T1", emphasis: 2 });
  const built = reduceBuild(reply([
    ...LINES.map((v, i) => fr(`F${i + 1}`, "U7", "definition", "definition", "Konfidenzintervall", ":", v, 7, v, { set: "S1", tier: "T2" })),
    fr("F4", "U7", "definition", "definition", "Punktschätzer", ":", "ein einzelner Wert", 7, "Punktschätzer: ein einzelner Wert", { set: "S2", tier: "T2" }),
    fr("F5", "U7", "definition", "definition", "Intervallschätzer", ":", "ein Bereich von Werten", 7, "Intervallschätzer: ein Bereich von Werten", { set: "S2", tier: "T2" }),
  ], { sets: [{ key: "S1", unit: "U7", name: "Definition", ordered: "no", size: "3", tier: "T2" }, { key: "S2", unit: "U7", name: "2 Schätzer", ordered: "no", size: "2", tier: "T2" }] }),
  ctxOf({ units: [kern], pages, names: nameLexicon(pages) }));
  const byKey = new Map(built.facts.map((f) => [f.key, f]));
  const line = (k: string) => byKey.get(k);
  check("reduceBuild: the lines of a Kern's definition set are live core facts at T1, still members of their set",
    ["F1", "F2", "F3"].every((k) => line(k)?.status !== "dropped" && line(k)?.core && line(k)?.draft.tier === "T1" && line(k)?.draft.setKey === "S1"),
    built.facts.map((f) => [f.key, f.status, f.note, f.core, f.draft.tier, f.draft.setKey]));
  check("…a set of kinds filed under definition in the same Kern is not core (a list he recalls as its own)",
    ["F4", "F5"].every((k) => line(k)?.status !== "dropped" && !line(k)?.core && line(k)?.draft.tier === "T2"),
    built.facts.map((f) => [f.key, f.status, f.core, f.draft.tier]));
  void NAMES;
}

// §3 Names and line order
console.log("Should 1: names buy no slide breadth; one set's members by line; a bare chart number is a name");
{
  // Run 5's acronym: a name on a page nothing studies took its unit's first T1 row ahead of its content on a studied page.
  const glm = F("n", "glm", 5, "GLM", ":", "Generalisiertes Lineares Modell", { ...def, tier: "T1" });
  const content = F("c", "glm", 6, "GLM", "erklärt", "30 % der Varianz", { tier: "T1" });
  const reg = F("r", "reg", 6, "Regression", ":", "sagt Y aus X vorher", { ...def, tier: "T1" });
  const units = [U("glm", { tier: "T1", emphasis: 2 }), U("reg", { tier: "T1", lectureId: "L2" })];
  const r = settleTiers([glm, content, reg], units, caps({ t1: 2, t2: 0 }));
  check("a name buys no slide breadth: its unit's T1 row goes to its content on a studied page, the acronym stays in the library",
    tierOf(r, "r") === "T1" && tierOf(r, "c") === "T1" && tierOf(r, "n") === "T3", r.tiers);
  const alone = settleTiers([glm, reg], units, caps({ t1: 2, t2: 0 }));
  check("…an acronym that is its unit's only fact is no name: it keeps its kind and its slot", tierOf(alone, "n") === "T1" && tierOf(alone, "r") === "T1", alone.tiers);

  // Run 5's p33: the builder labelled one list's members with different TYPEs, so the kind put the fifth line before the second.
  const claim = (id: string, name: string, value: string, line: number, type: SettleFact["type"] = "property") =>
    F(id, "lage", 3, name, ":", value, { type, setId: "S2", tier: "T1", line });
  const members = [claim("mi", "Mittelwert", "Summe geteilt durch n", 2), claim("me", "Median", "teilt die geordnete Reihe in zwei Hälften", 3),
    claim("mo", "Modus", "kennzeichnet den häufigsten Wert", 4, "structure_function")];
  const lage = [U("lage", { tier: "T1", name: "Lagemaße" })];
  const byLine = settleTiers(members, lage, caps({ t1: 2, t2: 0 }), { sets: [set("S2", "lage", "3 Lagemaße")] });
  check("two members of one set on one page go by line order before the builder's TYPE label: the first two lines take the pair",
    factKindRank(members[2]) > factKindRank(members[0]) && tierOf(byLine, "mi") === "T1" && tierOf(byLine, "me") === "T1" && tierOf(byLine, "mo") === "T3", byLine.tiers);
  const plain = settleTiers(members.map((f) => ({ ...f, setId: null })), lage, caps({ t1: 2, t2: 0 }));
  check("…facts of no set still go by kind first: the higher-ranked label takes a slot", tierOf(plain, "mo") === "T1", plain.tiers);
  // One order whatever the order of the facts: the set's best kind sits on its first line, so against another unit's
  // fact the first line competes with it (a pairwise line rule left first line < other < second line < first line).
  const first = claim("a", "Spannweite", "Maximum minus Minimum", 2), second = claim("b", "Varianz", "beschreibt die Streuung um den Mittelwert", 3, "structure_function");
  const other = F("o", "bias", 5, "Verzerrung", "führt", "zu falschen Schlüssen", { tier: "T1" });
  const twoUnits = [U("lage", { tier: "T1" }), U("bias", { tier: "T1", lectureId: "L2" })];
  const orders = [[first, second, other], [other, second, first], [second, other, first]].map((fs) => settleTiers(fs, twoUnits, caps({ t1: 1, t2: 0 }), { sets: [set("S2", "lage", "Streuungsmaße")] }));
  check("…the set competes with the kinds it has, its best on its first line: the first line takes the one slot in every order of the facts",
    factKindRank(second) === 3 && factKindRank(other) === 2 && factKindRank(first) === 0 && orders.every((r) => tierOf(r, "a") === "T1" && tierOf(r, "o") === "T3" && tierOf(r, "b") === "T3"),
    orders.map((r) => r.tiers));

  check("bareNumber: a VALUE that is only a number or a percentage", ["11", "7,7", "ca. 80 %", "80%", "0,5 ‰", "11."].every(bareNumber));
  check("…never a threshold with a unit, a range, a comparison or words", !["120 Tage", "1-13 Jahre", "< 0,05", "> 3 Standardabweichungen", "30 % der Varianz", "Median"].some(bareNumber));
  const study = (id: string, value: string, extra: Partial<SettleFact> = {}) =>
    F(id, "st", 4, "Altersgruppe 6-10 Jahre", ":", value, { type: "number", facet: "result", tier: "T1", ...extra });
  const bar = study("b", "11", { picture: true, slots: { subject: "Altersgruppe 6-10 Jahre", relation: ":", value: "11", keySlot: "value", qualifier: "Lernplattform" } });
  const finding = F("e", "st", 4, "Lernplattform", "führt", "zu weniger Abbrüchen", { facet: "result", tier: "T1" });
  const names = namesOf([bar, finding], () => true);
  check("namesOf: a bare chart number is a name at most at NAME_RANK (its own kind 4 by the range in its SUBJECT); an acronym at NAME_RANK",
    factKindRank(bar) === 4 && names.get("b") === NAME_RANK && namesOf([glm, content], () => true).get("n") === NAME_RANK, [...names]);
  check("…a name never rises: a bare count of kind 0 stays at 0",
    namesOf([F("z", "st", 4, "Anzahl Gruppen", ":", "2", { type: "number", picture: true }), finding], () => true).get("z") === 0);
  // [P9g review] Only on the chart path: a text slide's share or count („Anteil: 15%“, „2 Gruppen“) keeps its kind.
  const share = study("t", "15%"), onFigure = study("g", "15%", { figure: true });
  const textNames = namesOf([share, onFigure, finding], () => true);
  check("…a bare number on a text slide's own line is no name: it keeps its kind; one on the figure path is one",
    !textNames.has("t") && textNames.get("g") === NAME_RANK && !namesOf([{ ...bar, picture: false }, finding], () => true).has("b"), [...textNames]);
  const n = settleTiers([bar, finding], [U("st", { kind: "Study", tier: "T1" })], caps({ t1: 1, t2: 0 }));
  check("a bare chart number yields its unit's T1 slot to the finding it measures", tierOf(n, "e") === "T1" && tierOf(n, "b") === "T3", n.tiers);
  const only = settleTiers([bar], [U("st", { kind: "Study", tier: "T1" })], caps({ t1: 1, t2: 0 }));
  check("…a bare number that is its unit's only fact keeps its kind and its slot", tierOf(only, "b") === "T1", only.tiers);
}

// §4 One chart bar
console.log("Could 1: one chart bar read by two units takes one studied slot");
{
  // Run 5's p53 in statistics: a bar chart „Online-Kurs / Präsenzkurs“; the study's unit reads the bar's number with the series
  // in QUALIFIER, the course's unit reads the same bar as a finding.
  const chart = "Online-Kurs Präsenzkurs 7,7 4,6 Abschlussnote 11 3,8 Abbruchquote Erstsemester höher";
  const bar = F("a", "st", 9, "Abbruchquote Erstsemester höher", ":", "11", { type: "number", facet: "result", anchor: chart, picture: true,
    slots: { subject: "Abbruchquote Erstsemester höher", relation: ":", value: "11", keySlot: "value", qualifier: "Online-Kurs" } });
  const reading = F("b", "on", 9, "Online-Kurs", ":", "Abbruchquote höher", { anchor: "Abbruchquote Erstsemester höher",
    slots: { subject: "Online-Kurs", relation: ":", value: "Abbruchquote höher", keySlot: "subject", qualifier: "Erstsemester" } });
  const control = F("c", "st", 9, "Abbruchquote Erstsemester höher", ":", "3,8", { type: "number", facet: "result", anchor: chart, picture: true,
    slots: { subject: "Abbruchquote Erstsemester höher", relation: ":", value: "3,8", keySlot: "value", qualifier: "Präsenzkurs" } });
  const twins = nestedTwinsOf([bar, reading, control]);
  check("nestedTwinsOf: the study's bar (series in QUALIFIER) and the course's reading of it are one reading", (twins.get("b") ?? []).includes("a"), [...twins]);
  check("…the chart's other bar (the control series) is no twin of the course's reading", !(twins.get("b") ?? []).includes("c"), [...twins]);
  const x = F("x", "v1", 10, "Varianz", ":", "mittlere quadrierte Abweichung", def);
  const r = settleTiers([bar, reading, control, x], [U("st", { kind: "Study", tier: "T1" }), U("on", { tier: "T1", lectureId: "L2" }), U("v1", { tier: "T1", lectureId: "L3" })],
    caps({ t1: 3, t2: 0 }));
  check("the settle gives the one bar one T1 slot, the course's reading; the study's unit counts as studied through it",
    tierOf(r, "b") === "T1" && tierOf(r, "a") === "T3" && tierOf(r, "x") === "T1", r.tiers);
}

if (failures) {
  console.error(`\nconceptknowledge (P9g settle): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptknowledge checks passed (P9g settle)");
