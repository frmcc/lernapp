// @suite teamknowio
// Konzept-Lernen team engine — the knowledge parsers (`team-knowledge-parse.ts`), pure; a statistics
// lecture (root rule 12). Second file of `npm run test:teamknowio`.
/*
 * What is pinned, and why it matters (book §2.10, §4.9):
 *   §1 the field readers: a reference keeps its leading key (template brackets and ‚‘ quotes too),
 *      a key list reads any separator and spells out ranges, „–“/„keine“ mean none, a verbatim
 *      field loses one pair of quotes of every style, a template's brackets (never a figure
 *      anchor's) and a trailing page or slide reference.
 *   §2 every knowledge reply — good, truncated, with a missing or repeated key, decorated, in any
 *      quote style, echoing a template's brackets — and the handoff: each parse feeds its pure
 *      reducer (reduceReader, readerRestRange, reduceBuild, reduceVerify, validateEdges), so a
 *      shape drift between parser and reducer fails here. A targeted `:r1` reply owes no SUMMARY;
 *      a builder's `:r1` is answered by a UNIT_STATUS alone; a gap call's UNIT_STATUS is dropped;
 *      a Reader reply cut before LAST_PAGE_READ plans its `rest` part.
 *   §3 [P9e, Must 3] a line break or tab a model writes as an escape („\n“, „\r\n“, „\t“, a doubled
 *      backslash too) is read as one only where the text stands nowhere as written (review P9E-COR-6:
 *      R code keeps its „\n“), a TeX command („\neq“, „\theta“) stays; an anchor so written locates on
 *      a page whose text wraps there, its slots read without the escape.
 */
// SECTIONS (grep "^// §"):
//   §1 field readers · §2 replies and handoff · §3 escaped line breaks

import { keyList, parseBuilderReply, parseLinkerReply, parseReaderReply, parseVerifierReply, refOf, verbatim } from "../src/lib/quiz/team-knowledge-parse";
import { unescapeBreaks } from "../src/lib/concepts/concept-fact-content";
import { readEscapes } from "../src/lib/concepts/concept-build-repairs";
import { factCapsOf, isYes, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceReader } from "../src/lib/concepts/concept-reader-join";
import { readerRestRange } from "../src/lib/concepts/concept-reader-reread";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { reduceVerify, type VerifyFact } from "../src/lib/concepts/concept-verify";
import { validateEdges } from "../src/lib/concepts/concept-graph";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §1 field readers
console.log("field readers: references, key lists, verbatim fields");
{
  check("refOf: leading key, decoration, bullet, name after it; a title stays", refOf("**U1** (Varianz)") === "U1" && refOf("- u2") === "U2" && refOf("-") === "" && refOf("Streuungsmaße") === "Streuungsmaße");
  check("keyList: commas, bullets, „und“, names in brackets", eq(keyList("U1, U3 und U4\n- U2 (Median)"), ["U1", "U3", "U4", "U2"]) && eq(keyList("-"), []));
  for (const q of ["„X“", "“X”", "»X«", "\"X\"", "'X'", "„X“ (S. 12)", "X", "[„X“]", "„[X]“", "„X“ (Folie 12)", "„X“, S. 12", "'X' – p. 3", "‚X‘"]) {
    check(`verbatim: ${q}`, verbatim(q.replace("X", "Die Varianz ist groß")) === "Die Varianz ist groß");
  }
  check("verbatim: a figure anchor keeps its brackets; a page reference inside the quote stays",
    verbatim("„[Abbildung S. 14: Kurve rechts oben]“") === "[Abbildung S. 14: Kurve rechts oben]" && verbatim("„Die Varianz, S. 12 und mehr“") === "Die Varianz, S. 12 und mehr");
  check("refOf: template brackets, ‚‘ quotes; „–“ and „keine“ are none", refOf("[N2]") === "N2" && refOf("‚U1‘") === "U1" && refOf("[T2]") === "T2" && refOf("–") === "" && refOf("keine") === "");
  check("keyList: brackets, ranges („U1–U3“, „F1 bis F3“, „F2-4“), slashes; „–“ → []", eq(keyList("[F3, F7]"), ["F3", "F7"]) && eq(keyList("U1–U3"), ["U1", "U2", "U3"])
    && eq(keyList("F1 bis F3"), ["F1", "F2", "F3"]) && eq(keyList("F2-4"), ["F2", "F3", "F4"]) && eq(keyList("U1/U2"), ["U1", "U2"]) && eq(keyList("–"), []));
}

// §2 replies and handoff
console.log("replies: good, truncated, missing keys, decorated, quote variants — and the reducer handoff");
{
  const P = (n: number, text: string): KnowledgePage => ({ sourceId: "S", page: n, title: text.split(".")[0], text, tableText: "", figureHeavy: false, textless: false, words: 40 });
  const pages = [P(1, "Streuungsmaße. Übersicht"), P(2, "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."),
    P(3, "Die Standardabweichung ist die Wurzel aus der Varianz."), P(4, "Der Median teilt die geordneten Werte in zwei Hälften.")];
  const reader = [
    "```", "**===MAP_START===**", "MATERIAL_LANGUAGE: Deutsch", "DISCIPLINE: statistics", "SUBFIELD: Deskriptive Statistik", "MODULE_FIT: ja", "ARGUMENT:",
    "- method: Streuung wird als Varianz gemessen [S. 2]", "- method: Die Standardabweichung folgt aus ihr [S. 3]", "NOTATION: s², s", "SKIP: S. 1: Titelfolie", "===MAP_END===",
    "===TOPIC_START===", "KEY: T1", "TITLE: Streuungsmaße", "SUMMARY: Varianz und Standardabweichung.", "===TOPIC_END===",
    "===UNIT_START===", "**KEY:** U1", "TOPIC: T1", "NAME: Varianz", "KIND: Definition", "KERN: ja", "TRICKY: nein", "TIER: T1", "PRECISION: nein", "SET_LIKE: nein", "PAGES: 2",
    "ANCHOR: »Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert« (S. 2)", "EMPHASIS: -", "DEPENDS_ON: -", "CONFUSABLE_WITH: U2 (Standardabweichung)", "EXISTING: -", "===UNIT_END===",
    "===UNIT_START===", "- KEY: U2", "TOPIC: T1", "NAME: Standardabweichung", "KIND: Verfahren", "KERN: nein", "TIER: T2", "PAGES: 3",
    "ANCHOR: “Die Standardabweichung ist die Wurzel aus der Varianz”", "DEPENDS_ON: U1", "===UNIT_END===",
    "===UNIT_START===", "NAME: ohne Kennung", "===UNIT_END===", "===UNIT_START===", "KEY: U1", "NAME: doppelt", "===UNIT_END===",
    "===FIGURE_START===", "KEY: G1", "PAGE: S. 3", "TYPE: formula", "SHOWS: die Formel", "UNITS: U2", "TEXT_IN_LAYER: teilweise", "===FIGURE_END===",
    "===HINT_START===", "KEY: H1", "PAGE: 4", "QUOTE: 'Der Median teilt die geordneten Werte'", "UNITS: -", "===HINT_END===",
    "===SUMMARY_START===", "UNITS: 3", "FIGURES: 1", "LAST_PAGE_READ: S. 4 von 4", "===SUMMARY_END===", "```",
  ].join("\n");
  const r = parseReaderReply(reader);
  const [u1, u2] = r.value.units;
  check("reader: MAP (decorated markers, a code fence), a topic, two keyed units", r.ok && !r.truncated && r.value.map?.discipline === "statistics"
    && r.value.map.argument.split("\n").length === 2 && r.value.topics.length === 1 && r.value.units.length === 2);
  check("reader: fields as written, refs to keys, anchors unquoted (a page ref too)", u1.name === "Varianz" && u1.kern === "ja" && eq(u1.confusableWith, ["U2"]) && u1.existing === ""
    && u1.anchor === "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert" && u2.anchor === "Die Standardabweichung ist die Wurzel aus der Varianz" && eq(u2.dependsOn, ["U1"]));
  check("reader: a keyless unit dropped, a repeated key keeps the first — both warned", r.value.units.every((u) => u.name !== "ohne Kennung" && u.name !== "doppelt")
    && r.warnings.some((x) => x.includes("without KEY")) && r.warnings.some((x) => x.includes("U1 twice")));
  check("reader: PAGE first integer, quote unquoted, LAST_PAGE_READ", r.value.figures[0].page === 3 && eq(r.value.figures[0].units, ["U2"])
    && r.value.hints[0].quote === "Der Median teilt die geordneten Werte" && r.value.lastPageRead === 4);
  check("reader: SUMMARY counts are advisory (a warning only)", r.warnings.some((x) => x.includes("SUMMARY UNITS 3, parsed 2")));
  const cut = parseReaderReply(reader.slice(0, reader.indexOf("TIER: T2")));
  check("reader truncated: the cut unit absent, truncated, still usable", cut.ok && cut.truncated && cut.value.units.length === 1 && cut.value.lastPageRead === null);
  check("reader: MAP + SUMMARY without units is usable; prose is a total miss", parseReaderReply("===MAP_START===\nSKIP: S. 30: Literatur\n===MAP_END===\n===SUMMARY_START===\nUNITS: 0\n===SUMMARY_END===").ok
    && !parseReaderReply("Hier ist meine Analyse der Vorlesung …").ok);
  const echo = parseReaderReply(reader.replace("TOPIC: T1\nNAME: Varianz", "TOPIC: [T1]\nNAME: Varianz").replace("DEPENDS_ON: U1", "DEPENDS_ON: [U1]"));
  check("reader: a template's brackets echoed („[T1]“, „[U1]“) still name the keys", echo.value.units[0].topic === "T1" && eq(echo.value.units[1].dependsOn, ["U1"]));
  // P6b review P3: `KERN: [ja — Grund]` copied with the template's brackets is still a candidate
  // (and so is not counted as a non-Kern unit when a cut reply's read range is estimated).
  const kernEcho = parseReaderReply(reader.replace("KERN: ja", "KERN: [ja — trägt die Streuungsmessung, auf der die Standardabweichung aufbaut]")
    .replace("TRICKY: nein", "TRICKY: [nein]").replace("PRECISION: nein", "PRECISION: [ja] — exakte Formel").replace("KERN: nein", "KERN: [nein]"));
  const [k1, k2] = kernEcho.value.units;
  check("reader: KERN, TRICKY, PRECISION with echoed brackets („[ja — Grund]“, „[ja] — …“, „[nein]“) read as ja/nein",
    isYes(k1.kern) && k1.kern === "ja — trägt die Streuungsmessung, auf der die Standardabweichung aufbaut" && !isYes(k1.tricky) && isYes(k1.precision)
    && !isYes(k2.kern) && k2.kern === "nein", JSON.stringify([k1.kern, k1.tricky, k1.precision, k2.kern]));
  const unitBlock = (key: string, kern: string, pagesOf: string) => `===UNIT_START===\nKEY: ${key}\nTOPIC: T1\nNAME: Einheit ${key}\nKIND: Definition\nKERN: ${kern}\nPAGES: ${pagesOf}\n===UNIT_END===`;
  const long = ["===MAP_START===\nDISCIPLINE: statistics\n===MAP_END===", unitBlock("U1", "ja", "28"), unitBlock("U2", "nein", "5"), unitBlock("U3", "nein", "7–9"),
    "===UNIT_START===\nKEY: U4\nNAME: abgeschnitten"].join("\n");
  const cut30 = parseReaderReply(long, { pages: [1, 30] });
  const restOf = (reply: typeof cut30.value, from: number, to: number) => readerRestRange({ key: "reader:0", sourceId: "S", pages: [from, to], reply }, 64);
  check("reader cut before LAST_PAGE_READ: read up to the last complete non-Kern unit's first page (a Kern on p. 28 does not count); the rest is planned",
    cut30.truncated && cut30.value.lastPageRead === 7 && eq(restOf(cut30.value, 1, 30), [7, 30]));
  const cutEarly = parseReaderReply(["===MAP_START===\nDISCIPLINE: statistics\n===MAP_END===", unitBlock("U1", "ja", "40"), "===UNIT_START===\nKEY: U2"].join("\n"), { pages: [31, 60] });
  check("reader cut with no complete non-Kern block: read up to the part's first page — the whole part is planned again",
    cutEarly.value.lastPageRead === 31 && eq(restOf(cutEarly.value, 31, 60), [31, 60]) && cutEarly.warnings.some((x) => x.includes("page 31 assumed")));
  check("reader complete: LAST_PAGE_READ as written, no rest", r.value.lastPageRead === 4 && restOf(r.value, 1, 4) === null);
  const join = reduceReader([{ key: "reader:0", sourceId: "S", pages: [1, 4], reply: r.value }], { pages, kernCap: 2 });
  check("handoff: reduceReader joins the parse (Verfahren → Procedure, anchors located)", join.ok && join.units.length === 2
    && join.units.find((u) => u.name === "Standardabweichung")?.kind === "Procedure" && join.units.every((u) => !u.pagesUnverified));

  const fact = (key: string, unit: string, subject: string, value: string, page: number, anchor: string) => [
    "===FACT_START===", `KEY: ${key}`, `UNIT: ${unit}`, "FACET: definition", "TYPE: definition", "TIER: T1", `SUBJECT: ${subject}`, "RELATION: ist", `VALUE: ${value}`,
    "QUALIFIER: -", "DIRECTION: none", "SYSTEM: -", "SET: -", "POS: -", "ALSO_CALLED: -", `PAGE: S. ${page}`, `ANCHOR: ${anchor}`, "===FACT_END===",
  ].join("\n");
  const builder = [
    fact("F1", "U1 (Varianz)", "Varianz", "die mittlere quadrierte Abweichung vom Mittelwert", 2, "„Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert“"),
    fact("F2", "U2", "Standardabweichung", "die Wurzel aus der Varianz", 3, "\"Die Standardabweichung ist die Wurzel aus der Varianz\""),
    "===CONTRAST_START===\nKEY: X1\nUNIT_A: U1\nUNIT_B: U4\nFACTS_A: F1\nFACTS_B: -\nFEATURE: Varianz quadriert\n===CONTRAST_END===",
    "===UNIT_STATUS_START===\n**KEY:** U1\nFACTS: F1\nEMPTY: example, distinction\nNOTE: -\n===UNIT_STATUS_END===",
    "===UNIT_STATUS_START===\nKEY: U3\nFACTS: -\nEMPTY:\n- properties\n- example\n===UNIT_STATUS_END===",
    "===SUMMARY_START===\nFACTS: 2\nUNITS: 4\n===SUMMARY_END===",
  ].join("\n");
  const units4 = { mode: "units" as const, unitIds: ["a", "b", "c", "d"] };
  const b = parseBuilderReply(builder, units4);
  check("builder: facts keyed, UNIT to its key, PAGE integer, anchor unquoted", b.ok && b.value.facts.length === 2 && b.value.facts[0].unit === "U1"
    && b.value.facts[0].page === 2 && b.value.facts[1].anchor === "Die Standardabweichung ist die Wurzel aus der Varianz" && b.value.facts[0].set === "");
  check("builder: FACTS_B „-“ → null (code fills B), EMPTY as a list", b.value.contrasts[0].factsB === null && eq(b.value.statuses[1].empty, ["properties", "example"]));
  check("builder: a unit with neither a FACT nor an EMPTY facet is missing (U4 only)", eq(b.missingKeys, ["U4"]) && !b.truncated);
  check("builder :r1: only the keys asked again count", eq(parseBuilderReply(builder, { ...units4, onlyKeys: ["U2", "U4"] } as typeof units4).missingKeys, ["U4"]));
  check("builder: repair and gap calls expect no key", parseBuilderReply(builder, { mode: "repair", unitIds: ["a"] }).missingKeys.length === 0
    && parseBuilderReply(builder, { mode: "gap", unitIds: ["a", "b", "c", "d", "e"] }).missingKeys.length === 0);
  const gapReply = parseBuilderReply(builder, { mode: "gap", unitIds: ["a", "b", "c", "d"] });
  check("builder gap: a UNIT_STATUS judged from the gap pages is dropped (warned), the facts stay", gapReply.value.statuses.length === 0 && gapReply.value.facts.length === 2
    && gapReply.warnings.some((x) => x.includes("UNIT_STATUS in a gap call")));
  const r1 = (reply: string, keys: string[]) => parseBuilderReply(reply, { ...units4, onlyKeys: keys } as typeof units4);
  const statusOnly = r1("===UNIT_STATUS_START===\nKEY: U3\nFACTS: -\nEMPTY: example, properties\nNOTE: -\n===UNIT_STATUS_END===", ["U3"]);
  check("builder :r1: a UNIT_STATUS alone answers its unit; no SUMMARY owed", statusOnly.ok && eq(statusOnly.missingKeys, []) && !statusOnly.truncated);
  check("builder: „EMPTY: keine“ / „–“ / a word that is no facet answers nothing",
    ["keine", "–", "Beispiel"].every((e) => eq(r1(`===UNIT_STATUS_START===\nKEY: U3\nFACTS: -\nEMPTY: ${e}\n===UNIT_STATUS_END===`, ["U3"]).missingKeys, ["U3"])));
  const bcut = parseBuilderReply(builder.slice(0, builder.indexOf("PAGE: S. 3")), units4);
  check("builder truncated mid-FACT: its unit is asked again", bcut.truncated && eq(bcut.missingKeys, ["U2", "U3", "U4"]) && bcut.value.facts.length === 1);
  const bu = (id: string, key: string, name: string, pageFrom: number) =>
    ({ id, key, name, kind: "Definition" as const, kern: false, tier: "T2" as const, emphasis: 0, lectureId: "L", sourceId: "S", pageFrom, pageTo: pageFrom, inCall: true });
  const built = reduceBuild(b.value, {
    mode: "units", units: [bu("a", "U1", "Varianz", 2), bu("b", "U2", "Standardabweichung", 3), bu("c", "U3", "Median", 4), bu("d", "U4", "Modus", 4)],
    pages, names: nameLexicon(pages), existing: [], caps: factCapsOf(10),
  });
  check("handoff: reduceBuild anchors both parsed facts, its retry units = the parse's missing keys", built.facts.filter((f) => f.status === "anchored" && f.match === "exact").length === 2
    && eq(built.retryUnitKeys, b.missingKeys));

  const claims = [{ key: "C1", factId: "fa" }, { key: "C2", canary: { type: "qualifier_drop" as const, claim: "x", sourceId: "S", page: 3, fromFactId: "fb" } }, { key: "C3", factId: "fb" }];
  const verifier = "===VERDICT_START===\nKEY: C1\nVERDICT: SUPPORTED\nQUOTE: »Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert«\nMISSING: -\nWHY: steht so da\n===VERDICT_END===\n"
    + "===VERDICT_START===\nKEY: C3\nVERDICT: vielleicht\nQUOTE: -\n===VERDICT_END===\n===VERDICT_START===\nKEY: C9\nVERDICT: PARTLY\n===VERDICT_END===\n===SUMMARY_START===\nCLAIMS: 3\n===SUMMARY_END===";
  const v = parseVerifierReply(verifier, { claims });
  check("verifier: an unreadable verdict is missing, a canary never, an unknown key warned", v.ok && eq(v.missingKeys, ["C3"]) && v.warnings.some((x) => x.includes("C9")));
  check("verifier: QUOTE unquoted; a reply without verdicts is a miss", v.value.verdicts[0].quote.startsWith("Die Varianz") && !parseVerifierReply("SUPPORTED", { claims }).ok);
  const vr1 = parseVerifierReply("===VERDICT_START===\nKEY: [C3]\nVERDICT: SUPPORTED\nQUOTE: [„Die Standardabweichung ist die Wurzel aus der Varianz“]\n===VERDICT_END===",
    { claims: [claims[2]], onlyKeys: ["C3"] } as { claims: typeof claims });
  check("verifier :r1: VERDICT blocks only (no SUMMARY) are complete; „[C3]“ and „[„…“]“ read", vr1.ok && !vr1.truncated && eq(vr1.missingKeys, [])
    && vr1.value.verdicts[0].quote === "Die Standardabweichung ist die Wurzel aus der Varianz");
  const vcut = parseVerifierReply("```\n**===VERDICT_START===**\n**KEY:** C1\n**VERDICT:** SUPPORTED\nQUOTE: „Die Varianz ist die mittlere quadrierte Abweichung“ (S. 2)\n"
    + "**===VERDICT_END===**\n===VERDICT_START===\nKEY: C3\nVERDICT: SUPP", { claims });
  check("verifier decorated + truncated: C1 read (bold labels, fence, „…“ (S. 2)), the cut C3 missing", vcut.ok && vcut.truncated && vcut.value.verdicts.length === 1
    && vcut.value.verdicts[0].quote === "Die Varianz ist die mittlere quadrierte Abweichung" && eq(vcut.missingKeys, ["C3"]));
  const vf: VerifyFact = { id: "fa", unitId: "a", sourceId: "S", page: 2, type: "definition", status: "anchored", risk: false, framed: false, core: false,
    text: "Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", subject: "Varianz", relation: "ist", value: "die mittlere quadrierte Abweichung vom Mittelwert",
    qualifier: "", direction: "none", system: null, anchor: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert" };
  const red = reduceVerify({ tier: "flash", rerun: false, mode: "build", claims, unitIds: ["a"], pages: [{ sourceId: "S", page: 2 }] }, v.value.verdicts, {
    task: { key: "verify:build:study:0:0", groupKey: "verify", priorityClass: 1, priority: 95 }, facts: new Map([["fa", vf]]),
    pages, names: nameLexicon(pages), retry: false, others: [], language: "german" });
  check("handoff: reduceVerify verifies the parsed quote and asks the same claim again", red.facts[0]?.status === "verified" && eq(red.missingKeys, v.missingKeys));

  const linker = "===EDGE_START===\nFROM: N1 (Varianz)\nTO: **C1**\nTYPE: depends_on\nBASIS: reasoning\nFEATURE: -\nPREDICTION: -\nFACTS: F1\nWHY: baut auf\n===EDGE_END===\n"
    + "===EDGE_START===\nFROM: N1\nTO: C1\nTYPE: depends_on\n===EDGE_END===\n===EDGE_START===\nFROM: N1\nTYPE: SAME_AS\n===EDGE_END===\n===SUMMARY_START===\nEDGES: 1\n===SUMMARY_END===";
  const l = parseLinkerReply(linker);
  check("linker: keys from decorated refs; a repeat and a TO-less edge dropped", l.ok && l.value.edges.length === 1 && l.value.edges[0].from === "N1" && l.value.edges[0].to === "C1"
    && eq(l.value.edges[0].facts, ["F1"]) && l.warnings.length === 2);
  const lcut = parseLinkerReply(linker.slice(0, linker.indexOf("TO: C1\nTYPE: depends_on\n===EDGE_END===")));
  check("linker truncated: the closed edge kept, the cut one absent", lcut.ok && lcut.truncated && lcut.value.edges.length === 1 && lcut.value.edges[0].to === "C1");
  const lb = parseLinkerReply("===EDGE_START===\nFROM: [N2]\nTO: [C14]\nTYPE: DEPENDS_ON\nFACTS: [F1–F2]\n===EDGE_END===\n===SUMMARY_START===\nEDGES: 1\n===SUMMARY_END===");
  check("linker: a template's brackets echoed still name the keys", lb.value.edges.length === 1 && lb.value.edges[0].from === "N2" && lb.value.edges[0].to === "C14"
    && eq(lb.value.edges[0].facts, ["F1", "F2"]));
  check("linker: SUMMARY alone (EDGES: 0) is an answer; nothing is a miss", parseLinkerReply("===SUMMARY_START===\nEDGES: 0\n===SUMMARY_END===").ok && !parseLinkerReply("keine").ok);
  const en = (id: string, lectureId: string) => ({ id, name: id, kind: "Definition" as const, moduleCode: "M2", lectureId, text: "" });
  const edges = validateEdges(l.value.edges, { keyMap: { N1: "a", C1: "b" }, newIds: new Set(["a"]), nodes: new Map([["a", en("a", "L2")], ["b", en("b", "L1")]]), facts: new Map() });
  check("handoff: validateEdges keeps the parsed DEPENDS_ON", edges.edges.length === 1 && edges.edges[0].type === "DEPENDS_ON" && edges.edges[0].status === "active");
}

// §3 escaped line breaks
console.log("escaped line breaks (P9e, Must 3)");
{
  check("`unescapeBreaks`: „\\n“, „\\r\\n“ and a doubled backslash are line breaks, „\\t“ a space; a TeX command stays",
    unescapeBreaks("Lagemaße \\n Median, Modus", "\n") === "Lagemaße \n Median, Modus" && unescapeBreaks("Lagemaße\\r\\nMedian", "\n") === "Lagemaße\nMedian"
    && unescapeBreaks("Lagemaße\\\\nMedian", "\n") === "Lagemaße\nMedian" && unescapeBreaks("Median\\tModus") === "Median Modus"
    && unescapeBreaks("H1: \\mu_1 \\neq \\mu_2") === "H1: \\mu_1 \\neq \\mu_2" && unescapeBreaks("\\theta schätzt \\nu") === "\\theta schätzt \\nu");
  check("[review P9E-COR-6] verbatim and the slots keep an escape as written (R code prints „\\n“); the reduces read it only as a fallback",
    verbatim("„Lagemaße \\n Median, Modus“") === "Lagemaße \\n Median, Modus" && verbatim('cat("Mittelwert:\\n", mean(x))') === 'cat("Mittelwert:\\n", mean(x))');
  const rPage: KnowledgePage = { sourceId: "S", page: 6, title: "Ausgabe in R", text: 'Ausgabe in R\ncat("Mittelwert:\\n", mean(x))\nwrite.table(d, sep = "\\t")', tableText: "", words: 8,
    figureHeavy: false, textless: false };
  const rFact = { anchor: 'write.table(d, sep = "\\t")', page: 6, subject: "write.table", relation: "trennt mit", value: 'sep = "\\t"', qualifier: "-", alsoCalled: "-" };
  const wrapped: KnowledgePage = { ...rPage, page: 4, text: "Kennwerte\nLagemaße\nMedian, Modus" };
  const escFact = { anchor: "Lagemaße \\n Median, Modus", page: 4, subject: "Lagemaße", relation: ":", value: "Median,\\nModus", qualifier: "-", alsoCalled: "-" };
  check("`readEscapes`: an anchor of R code that stands as written keeps every slot; an escaped anchor that stands only as read is read so, its slots too",
    readEscapes(rFact, [rPage]) === rFact && eq(readEscapes(escFact, [wrapped]), { ...escFact, anchor: "Lagemaße   Median, Modus", value: "Median, Modus" }),
    JSON.stringify(readEscapes(escFact, [wrapped])));
  const reply = ["===FACT_START===", "KEY: F1", "UNIT: U1", "FACET: properties", "TYPE: classification", "TIER: T2", "SUBJECT: Lagemaße", "RELATION: :",
    "VALUE: Median,\\nModus", "QUALIFIER: -", "DIRECTION: none", "SYSTEM: -", "SET: -", "POS: -", "ALSO_CALLED: -", "PAGE: 4", "ANCHOR: „Lagemaße \\n Median, Modus“",
    "===FACT_END===", "===SUMMARY_START===", "FACTS: 1", "===SUMMARY_END==="].join("\n");
  const parsed = parseBuilderReply(reply, { mode: "units", unitIds: ["a"] });
  const page: KnowledgePage = { sourceId: "S", page: 4, title: "Kennwerte", text: "Kennwerte\nLagemaße\nMedian, Modus\nStreuungsmaße\nVarianz, Spannweite",
    tableText: "", words: 8, figureHeavy: false, textless: false };
  const red = reduceBuild(parsed.value, {
    mode: "units", units: [{ id: "a", key: "U1", name: "Kennwerte", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L", sourceId: "S", pageFrom: 4, pageTo: 4, inCall: true }],
    pages: [page], names: nameLexicon([page]), existing: [], caps: factCapsOf(10),
  });
  check("an escaped anchor locates exact on the page that wraps after „Lagemaße“ (the live run dropped six such anchors anchor:not_found); its VALUE reads „Median, Modus“",
    red.facts[0]?.status === "anchored" && red.facts[0].match === "exact" && red.facts[0].draft.value === "Median, Modus",
    JSON.stringify(red.facts.map((f) => [f.status, f.note, f.match, f.draft.value])));
}

if (failures) {
  console.error(`\n${failures} teamknowio check(s) failed (parsers).`);
  process.exit(1);
}
console.log("\nAll teamknowio checks passed (parsers).");
