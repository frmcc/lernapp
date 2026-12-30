// @suite conceptknowledge
// Konzept-Lernen team engine — the knowledge model, pure (no database, no model; statistics
// lectures only, root rule 12). First file of `npm run test:conceptknowledge`; the reducers have
// theirs: tests/test-concept-reader-join.ts, tests/test-concept-build-reduce.ts,
// tests/test-concept-verify.ts, tests/test-concept-graph.ts.
/*
 * What is pinned, and why it matters (book §5.2.3–§5.2.5, §2.10):
 *   §1 the block helpers: `mark | "quote"` with every quote style, `|` inside a quote (also right
 *      after a field label), labelled parts and grade marks, page refs; element lines in every
 *      form an author writes; a criterion's SYSTEM in every spelling.
 *   §2 the typed card: only teachable facts on a facet (a fact code flagged `risk` is none), empty
 *      facets say „nicht auf den Folien“, pending lists, sets need 2, variants need a verified
 *      fact, a contrast every cited fact verified; the prompt text per mode; the v1 projection
 *      `parseCard` still reads; a v1 card is no typed card.
 *   §3 the builder chunks: families, Kern first, ≤ 5 units / 8 pages / 16 expected facts.
 * Coverage and the gap builds: tests/test-concept-coverage.ts (split out at the size cap, P9g).
 */
// SECTIONS (grep "^// §"):
//   §1 blocks and fields · §2 typed card · §3 builder tasks
import { elementLines, pipeFields, unquote } from "../src/lib/concepts/concept-blocks";
import { parseCard, serializeCard } from "../src/lib/concepts/concept-card";
import { isTeachable, type TypedCard } from "../src/lib/concepts/concept-facts";
import { legacyCardOf, parseTypedCard, renderTypedCard, toRenderedFact, typedCardText, type RenderedFact } from "../src/lib/concepts/concept-typed-card";
import { planBuilderTasks, planGapTasks, type PlanUnit } from "../src/lib/concepts/concept-knowledge";
import { repairTask } from "../src/lib/concepts/concept-kern-repair";
import { systemOf } from "../src/lib/concepts/concept-fact-content";
import { assertGroupClosure, GROUP } from "../src/lib/concepts/concept-team-dag";
import { PRIORITY_CLASS, knowledgeTiers } from "../src/lib/concepts/concept-team-contract";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };

// §1 blocks and fields
console.log("block helpers and field readers (pipeFields, elementLines, systemOf)");
{
  const g = pipeFields("partial | „die Streuung |x − x̄| um den Mittelwert“");
  check("mark + German quote; a | inside the quote stays", g.mark === "partial" && g.quote === "die Streuung |x − x̄| um den Mittelwert" && g.parts.length === 2);
  for (const [q, label] of [["“s”", "curly"], ["»s«", "guillemets"], ["‚s‘", "single low"], ["\"s\"", "ASCII"], ["'s'", "apostrophe"], ["„s”", "low + right"]] as const) {
    check(`quote style ${label} stripped`, pipeFields(`present | ${q}`).quote === "s");
  }
  const c = pipeFields("\"Die Varianz steigt\" | \"Die Varianz sinkt\" [S. 12]");
  check("two quotes, no mark, page ref on the second", c.mark === "" && eq(c.quotes, ["Die Varianz steigt", "Die Varianz sinkt"]) && c.parts[1].page === 12);
  const p = pipeFields("F12 | TEXT: Die SD teilt durch n − 1 | ANCHOR: „geteilt durch n − 1“ [S. 7]");
  check("patch line: mark, labelled parts, anchor quote and page", p.mark === "F12" && p.parts[1].label === "TEXT" && p.parts[2].label === "ANCHOR"
    && p.parts[2].quote === "geteilt durch n − 1" && p.parts[2].page === 7);
  check("an apostrophe inside a quoted word does not end it", pipeFields("present | 'Student's t-Test'").quote === "Student's t-Test");
  check("„-“ and empty are no mark", eq(pipeFields("-"), { mark: "", quote: null, quotes: [], parts: [] }) && pipeFields("").parts.length === 0);
  check("unquote strips one pair of any style, never a lone quote", unquote("‚Median‘") === "Median" && unquote("\"a") === "\"a" && unquote("„„x““") === "„x“");
  const r = pipeFields('F12 | TEXT: Betrag von r | ANCHOR: "der Betrag |r| misst die Stärke" [S. 7]');
  check("a quote opened right after a field label keeps its | (ANCHOR: \"… |r| …\")", r.parts.length === 3 && r.parts[2].label === "ANCHOR"
    && r.parts[2].quote === "der Betrag |r| misst die Stärke" && r.parts[2].page === 7);
  const mark = pipeFields("E2: partial | „die Streuung um den Mittelwert“");
  check("a labelled grade mark: the mark is the body after the label, the label kept", mark.mark === "partial" && mark.parts[0].label === "E2"
    && mark.quote === "die Streuung um den Mittelwert");
  check("SYSTEM: DSM 5, DSM5, DSM-V, DSM-5-TR, ICD10, ICD-11 read; anything else is the lecture's; other TYPEs none",
    eq(["DSM 5", "DSM5", "DSM-V", "DSM-5-TR", "DSM 5 TR", "ICD10", "ICD-11", "Vorlesung", "-"].map((s) => systemOf(s, "criterion")),
      ["DSM-5", "DSM-5", "DSM-5", "DSM-5-TR", "DSM-5-TR", "ICD-10", "ICD-11", "lecture", "lecture"]) && systemOf("DSM-5", "property") === null);

  const e = elementLines([
    "Vorspann ohne Element",
    "- E1 [F3, F7] core: Streuung um den Mittelwert",
    "  in den Einheiten der Messung",
    "- E2 [F9] assign: Standardabweichung",
    "- **E3** [R: F21] reasoning: begründet, warum durch n − 1 geteilt wird",
    "- E4 Definition: der Median teilt die Verteilung",
    "rule_out: schließt die Varianz aus mit Merkmal Einheit [F7]",
    "- E5 core: Legacy-Bedeutung ohne Beleg",
    "- E6 rule-out: Modus statt Median [F2]",
  ].join("\n"));
  check("elementLines: six keyed lines and one rule_out, the preamble ignored", e.length === 7);
  check("core fact element with two ids and a wrapped meaning", eq(e[0], { id: "E1", factKeys: ["F3", "F7"], kind: "fact", core: true, label: "core", text: "Streuung um den Mittelwert in den Einheiten der Messung" }));
  check("assign and reasoning ([R: …]) elements", e[1].kind === "assign" && e[1].text === "Standardabweichung" && e[2].kind === "reasoning" && eq(e[2].factKeys, ["F21"]) && e[2].id === "E3");
  check("an unknown word before a colon is meaning, not a label (legacy without ids)", e[3].kind === "legacy" && e[3].label === "" && e[3].text.startsWith("Definition: "));
  check("rule_out without key: trailing citation read", eq(e[4], { id: null, factKeys: ["F7"], kind: "rule_out", core: false, label: "rule_out", text: "schließt die Varianz aus mit Merkmal Einheit" }));
  check("legacy core line; keyed rule-out with a trailing citation", e[5].kind === "legacy" && e[5].core && e[6].kind === "rule_out" && eq(e[6].factKeys, ["F2"]) && e[6].text === "Modus statt Median");
}

// §2 typed card
console.log("typed card");
{
  const rf = (id: string, facet: string, text: string, pageNo: number, extra: Partial<RenderedFact> = {}): RenderedFact =>
    ({ id, text, page: pageNo, anchor: `${text} (Folie)`, facet, tier: "T1", status: "verified", teachable: true, ...extra });
  const facts = [
    rf("f1", "definition", "Standardabweichung: Wurzel aus der Varianz", 12),
    rf("f2", "definition", "Standardabweichung: mittlere Abweichung vom Mittelwert", 11),
    rf("f3", "example", "Beispiel: s = 2,5 bei n = 20", 13, { tier: "T2" }),
    rf("f4", "measured_by", "gemessen in Einheiten der Variable", 12, { status: "anchored", teachable: false }),
    rf("f5", "conditions", "[Abbildung S. 14: Streudiagramm]", 14, { status: "figure_pending", teachable: false }),
    rf("f6", "direction", "steigt mit der Streuung der Werte", 12, { status: "dropped", teachable: false }),
    rf("f7", "example", "Stufe · 1. Rohwerte", 15, { tier: "T2" }),
    rf("f8", "example", "Stufe · 2. Abweichungen", 15, { tier: "T2", status: "anchored", teachable: false }),
  ];
  const contrasts: TypedCard["contrasts"] = [{ partnerId: "c9", partnerName: "Varianz", feature: "in Einheiten der Variable, nicht quadriert", factIds: ["f1"], teachable: true }];
  const card = renderTypedCard({ id: "c1", name: "Standardabweichung", kind: "Construct", tier: "T1", kern: true, pages: [{ lectureId: "L", sourceId: "S", page: 11 }, { lectureId: "L", sourceId: "S", page: 11 }] },
    facts, [{ setId: "s1", name: "Stufe", ordered: true, memberIds: ["f7", "f8"] }], contrasts, null, 1);
  check("facets in KIND order, teachable facts by page", eq(card.facets, [{ facet: "definition", factIds: ["f2", "f1"] }, { facet: "example", factIds: ["f3", "f7"] }]));
  check("empty = KIND facets with nothing teachable, pending or contrast (a dropped fact leaves its facet empty)",
    eq(card.empty, ["direction", "shown_by", "non_example"]), JSON.stringify(card.empty));
  check("pending: the figure fact; the anchored high-risk one; a dropped fact nowhere", eq(card.pending, { figure: ["f5"], unverified: ["f4", "f8"] }));
  check("a set with one teachable member is not on the card; pages deduped", card.sets.length === 0 && card.pages.length === 1 && card.v === 2 && card.rev === 1);

  const proc = renderTypedCard({ id: "p1", name: "Stichproben-SD", kind: "Procedure", tier: "T1", kern: false },
    [rf("v1", "variant", "geteilt durch n − 1", 7), rf("v2", "formula", "s = √(Σ(x − x̄)² / (n − 1))", 7, { status: "anchored", teachable: true })],
    [], [], { variants: { sd_denominator: { value: "n-1", factId: "v1" }, rounding: { value: "2", factId: "v2" } }, workedExamplePages: [9, 8, 9] }, 2);
  check("a variant counts only when its cited fact is verified", eq(proc.procedure, { variants: { sd_denominator: { value: "n-1", factId: "v1" } }, workedExamplePages: [8, 9] }));

  const map = new Map(facts.map((f) => [f.id, f]));
  const keys = new Map([["f1", "F1"], ["f2", "F2"], ["f3", "F3"]]);
  const writer = typedCardText(card, map, "writer", "german", keys);
  check("writer: NAME, KIND with Kern and tier", writer.startsWith("NAME: Standardabweichung\nKIND: Construct · Kern · T1\n"));
  check("writer: fact lines with key and page", writer.includes("DEFINITION:\n- [F2 · S. 11] Standardabweichung: mittlere Abweichung vom Mittelwert\n- [F1 · S. 12]"));
  check("writer: empty facet line, contrast line with cited keys", writer.includes("SHOWN_BY: – nicht auf den Folien") && writer.includes("DISTINCT_FROM Varianz [F1]: in Einheiten der Variable, nicht quadriert"));
  check("writer: no pending or dropped fact text", !writer.includes("gemessen in Einheiten") && !writer.includes("Streudiagramm") && !writer.includes("steigt mit"));
  const en = typedCardText(card, map, "grader", "english");
  check("English labels: core, p., not on the slides; no key without a key map", en.includes("KIND: Construct · core · T1") && en.includes("- [p. 11] ") && en.includes("NON_EXAMPLE: – not on the slides"));
  const partner = typedCardText(card, map, "partner", "german", keys);
  check("partner: core facets and the distinction line only", partner.includes("DEFINITION:") && !partner.includes("EXAMPLE") && partner.endsWith("DISTINCT_FROM Varianz [F1]: in Einheiten der Variable, nicht quadriert"));
  const linker = typedCardText(card, map, "linker", "german", keys);
  check("linker: ≤ 3 core facts as [F#] lines", linker === "NAME: Standardabweichung\nKIND: Construct · Kern · T1\nFACTS:\n- [F2] Standardabweichung: mittlere Abweichung vom Mittelwert\n- [F1] Standardabweichung: Wurzel aus der Varianz");
  const setCard = renderTypedCard({ id: "c2", name: "Schritte", kind: "Procedure", tier: "T2", kern: false },
    [rf("m1", "steps", "Schritte · 1. Mittelwert", 3), rf("m2", "steps", "Schritte · 2. Abweichungen quadrieren", 3), rf("m3", "when", "bei metrischen Daten", 2)],
    [{ setId: "s", name: "Schritte", ordered: true, memberIds: ["m1", "m2"] }], [], null, 1);
  const setText = typedCardText(setCard, new Map([["m1", rf("m1", "steps", "Schritte · 1. Mittelwert", 3)], ["m2", rf("m2", "steps", "Schritte · 2. Abweichungen quadrieren", 3)], ["m3", rf("m3", "when", "bei metrischen Daten", 2)]]), "writer", "german");
  check("sets render once, members in order, at their facet", setText.includes("SET Schritte (geordnet):\n- [S. 3] Schritte · 1. Mittelwert\n- [S. 3] Schritte · 2. Abweichungen quadrieren") && !setText.includes("STEPS:"));

  const legacy = legacyCardOf(card, map, "german");
  check("legacy: definition from the definition facet, T1 non-core key points, evidence quotes",
    legacy.definition === "Standardabweichung: mittlere Abweichung vom Mittelwert; Standardabweichung: Wurzel aus der Varianz"
    && eq(legacy.keyPoints, []) && legacy.evidence.length === 3 && legacy.evidence[0] === "S. 11: „Standardabweichung: mittlere Abweichung vom Mittelwert (Folie)“");
  check("legacy: examRelevance by tier + Kern, five „-“ plans, no avoid", legacy.examRelevance === "hoch — Kern" && eq(legacy.plans, ["-", "-", "-", "-", "-"]) && legacy.avoid === "" && legacy.v === 1);
  check("legacy card JSON still reads with parseCard (with partners)", eq(parseCard(JSON.stringify({ ...legacy, partners: ["K2"] })), legacy) && eq(parseCard(serializeCard(legacy)), legacy));
  const study = renderTypedCard({ id: "c3", name: "Anscombe (1973)", kind: "Study", tier: "T2", kern: false },
    [rf("a1", "design", "Anscombe: vier Datensätze mit gleichen Kennwerten", 4), rf("a2", "result", "gleiche Korrelation r = 0,82 bei verschiedenen Mustern", 4),
      rf("a3", "interpretation", "Streudiagramme vor Kennwerten ansehen", 5), rf("a4", "authors", "Anscombe (1973)", 4, { tier: "T2" })], [], [], null, 1);
  const legacyStudy = legacyCardOf(study, new Map(study.facets.flatMap((r) => r.factIds).map((id) => [id, [rf("a1", "design", "Anscombe: vier Datensätze mit gleichen Kennwerten", 4), rf("a2", "result", "gleiche Korrelation r = 0,82 bei verschiedenen Mustern", 4), rf("a3", "interpretation", "Streudiagramme vor Kennwerten ansehen", 5), rf("a4", "authors", "Anscombe (1973)", 4, { tier: "T2" })].find((f) => f.id === id) as RenderedFact])), "english");
  check("legacy of a KIND without a definition facet: its core facets; English relevance",
    legacyStudy.definition.startsWith("Anscombe: vier Datensätze") && eq(legacyStudy.keyPoints, ["Streudiagramme vor Kennwerten ansehen"]) && legacyStudy.examRelevance === "medium" && legacyStudy.evidence[0].startsWith("p. 4: \""));
  check("parseTypedCard round trip; throws on a v1 card and on an unknown KIND",
    eq(parseTypedCard(JSON.stringify(card)), card) && throws(() => parseTypedCard(serializeCard(legacy))) && throws(() => parseTypedCard(JSON.stringify({ ...card, kind: "Other" }))));
  const row = toRenderedFact({ id: "x", text: "t", page: 3, anchor: "a", facet: "definition", tier: "T9", status: "anchored", type: "number", match: "exact", framed: false, risk: false });
  check("toRenderedFact: teachability by isTeachable (anchored high-risk no), unknown tier → T2", row.teachable === false && row.tier === "T2"
    && toRenderedFact({ id: "y", text: "t", page: 3, anchor: "a", facet: "definition", tier: "T1", status: "anchored", type: "definition", match: "skeleton", framed: false, risk: false }).teachable);
  const soft = { id: "z", text: "t", page: 3, anchor: "a", facet: "definition", tier: "T1", status: "anchored", type: "definition", match: "exact", framed: false, risk: true };
  check("a fact code flagged risk (a soft slot reason) is not teachable until verified (isTeachable, toRenderedFact)", !toRenderedFact(soft).teachable
    && toRenderedFact({ ...soft, status: "verified" }).teachable && !isTeachable({ status: "anchored", type: "property", match: "exact", framed: false, risk: true })
    && isTeachable({ status: "anchored", type: "property", match: "exact", framed: false }));
  // A derivation the verifier SUPPORTED is teachable only with every cited fact verified: the
  // unit's own from its facts (f4 is only anchored), a partner's from `citedStatus`.
  const unit = { id: "c1", name: "Standardabweichung", kind: "Construct" as const, tier: "T1" as const, kern: true };
  const cited = renderTypedCard(unit, facts, [], [
    { partnerId: "c9", partnerName: "Varianz", feature: "in Einheiten der Variable", factIds: ["f1", "f4"], teachable: true },
    { partnerId: "c8", partnerName: "Spannweite", feature: "nicht nur zwei Werte", factIds: ["f1", "p7"], teachable: true },
    { partnerId: "c7", partnerName: "Quartilsabstand", feature: "nicht robust", factIds: ["f1", "p8"], teachable: true },
  ], null, 2, new Map([["p7", "verified"], ["p8", "anchored"]]));
  check("a contrast needs every cited fact verified, its own and the partner's", eq(cited.contrasts.map((c) => c.teachable), [false, true, false]));
  const citedText = typedCardText(cited, map, "writer", "german", keys);
  check("writer: a contrast not teachable shows the partner's name only", citedText.includes("DISTINCT_FROM Varianz\n") && !citedText.includes(": in Einheiten der Variable")
    && citedText.includes("DISTINCT_FROM Spannweite [F1]: nicht nur zwei Werte") && citedText.endsWith("DISTINCT_FROM Quartilsabstand"));
}

// §3 builder tasks
console.log("builder chunks (planBuilderTasks, repairTask, planGapTasks)");
{
  const u = (id: string, kind: PlanUnit["kind"], pageFrom: number, pageTo = pageFrom, extra: Partial<PlanUnit> = {}): PlanUnit =>
    ({ id, kind, precision: false, kern: false, tier: "T2", sourceId: "S", pageFrom, pageTo, ...extra });
  const units = [
    u("m1", "Construct", 2), u("m2", "Definition", 3), u("m3", "Method", 4), u("m4", "Construct", 5), u("m5", "Construct", 6),
    u("m6", "Definition", 7), u("k1", "Construct", 9, 9, { kern: true }), u("s1", "Study", 10, 11), u("s2", "Study", 12, 22), u("s3", "Study", 23),
    u("p1", "Procedure", 24, 25, { kern: true }), u("x1", "Definition", 26, 26, { precision: true }),
  ];
  const tasks = planBuilderTasks(units);
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  check("keys build:<family>:<i>, one family per call", eq(tasks.map((t) => t.key).sort(),
    ["build:construct:0", "build:construct:1", "build:precision:0", "build:procedure:0", "build:study:0", "build:study:1", "build:study:2"]), tasks.map((t) => t.key).join(" "));
  check("construct: the Kern unit first, then ≤ 16 expected facts (6 + 3 + 3 + 3)", eq(byKey.get("build:construct:0")?.input.unitIds, ["k1", "m1", "m2", "m3"])
    && eq(byKey.get("build:construct:1")?.input.unitIds, ["m4", "m5", "m6"]));
  check("a study spanning 11 pages goes alone", eq(byKey.get("build:study:1")?.input.unitIds, ["s2"]) && eq(byKey.get("build:study:0")?.input.unitIds, ["s1"]) && eq(byKey.get("build:study:2")?.input.unitIds, ["s3"]));
  check("PRECISION: ja routes a Definition to the precision builder", eq(byKey.get("build:precision:0")?.input.unitIds, ["x1"]));
  const flashConstruct = planBuilderTasks(units, undefined, undefined, { construct: "flash", verifier: "flash" });
  check("class 1 for a family's first chunk, else 2; the construct family on KNOWLEDGE_PRO_TIERS (flash only when switched back), the rest the role's pro",
    byKey.get("build:study:0")?.priorityClass === PRIORITY_CLASS.uploadFirst && byKey.get("build:study:1")?.priorityClass === PRIORITY_CLASS.upload
    && byKey.get("build:construct:0")?.tier === (knowledgeTiers().construct === "flash" ? "flash" : undefined) && byKey.get("build:study:0")?.tier === undefined
    && flashConstruct.find((t) => t.key === "build:construct:0")?.tier === "flash" && flashConstruct.find((t) => t.key === "build:study:0")?.tier === undefined);
  check("each call carries its room (P9b): per unit the policy's less what the unit keeps, the call ≤ facts.perBuilderCall",
    eq(byKey.get("build:construct:0")?.input.room, { call: 16, perKern: 10, perUnit: 5 }) && eq(byKey.get("build:construct:1")?.input.room, { call: 15, perKern: 10, perUnit: 5 })
    && eq(planBuilderTasks(units, undefined, new Map([["k1", 8], ["m1", 5], ["m2", 5], ["m3", 4]])).find((t) => t.key === "build:construct:0")?.input.room, { call: 3, perKern: 2, perUnit: 1 })
    && eq(planBuilderTasks(units, undefined, new Map([["k1", 12], ["m1", 5], ["m2", 5], ["m3", 5]])).find((t) => t.key === "build:construct:0")?.input.room, { call: 1, perKern: 1, perUnit: 1 }));
  check("chunks with a Kern unit rank first (family order), priorities descend", tasks[0].key === "build:procedure:0" && tasks[1].key === "build:construct:0"
    && tasks[2].key === "build:study:0" && (tasks[0].priority ?? 0) > (tasks[1].priority ?? 0) && (tasks[1].priority ?? 0) > (tasks[2].priority ?? 0));
  check("pages: the units' page ranges, distinct, sorted", eq(byKey.get("build:construct:1")?.input.pages, [{ sourceId: "S", page: 5 }, { sourceId: "S", page: 6 }, { sourceId: "S", page: 7 }]));
  check("every builder in group build, mode units", tasks.every((t) => t.groupKey === GROUP.build && t.role === "builder" && t.input.mode === "units"));
  const many = planBuilderTasks(Array.from({ length: 7 }, (_, i) => u(`d${i}`, "Definition", i + 1)));
  check("≤ 5 units a call", eq(many.map((t) => t.input.unitIds.length), [5, 2]));
  const wide = planBuilderTasks([u("a", "Theory", 1, 4), u("b", "Theory", 5, 9)]);
  check("≤ 8 distinct pages a call", wide.length === 2);
  const rep = repairTask(u("k1", "Construct", 9, 9, { kern: true }), [{ factId: "f1", note: "slots:slot_word_missing:value:quadriert" }]);
  check("repair: repair:<unit>, group build, its family on its tier, mode repair with the notes and the unit's room", rep.key === "repair:k1" && rep.groupKey === GROUP.build
    && rep.tier === (knowledgeTiers().construct === "flash" ? "flash" : undefined) && rep.input.mode === "repair"
    && eq(rep.input.repair, [{ factId: "f1", note: "slots:slot_word_missing:value:quadriert" }]) && eq(rep.input.room, { call: 10, perKern: 10, perUnit: 5 })
    && repairTask(u("k1", "Construct", 9, 9, { kern: true }), [], new Map([["k1", 7]]), { construct: "flash", verifier: "flash" }).tier === "flash"
    && eq(repairTask(u("k1", "Construct", 9, 9, { kern: true }), [], new Map([["k1", 7]])).input.room, { call: 3, perKern: 3, perUnit: 5 }));
  const gaps = planGapTasks([[{ sourceId: "S", page: 12 }, { sourceId: "S", page: 13 }], [{ sourceId: "S", page: 27 }], [{ sourceId: "S", page: 30 }]], units);
  check("gap: ≤ 2 pro calls, group gap, every unit as ALL_UNITS, the nearest units' family",
    gaps.length === 2 && gaps[0].key === "gap:0" && gaps[0].tier === "pro" && gaps[0].groupKey === GROUP.gap && gaps[0].input.mode === "gap"
    && gaps[0].input.family === "study" && gaps[0].input.unitIds.length === units.length && eq(gaps[1].input.gapPages, [{ sourceId: "S", page: 27 }])
    && eq(gaps[0].input.room, { call: 8, perKern: 10, perUnit: 5, perPage: 4 }));
  // The keys fit the upload template's group closure: builds by the reader join, gap builds and the settle by c1, the
  // settle's verifies and c2 by the settle (P9b).
  const closure = [
    { key: "reader:0", groupKey: GROUP.read, deps: [] as string[], createdBy: null },
    { key: "c1", deps: ["group:read", "group:build"], createdBy: null },
    ...tasks.map((t) => ({ key: t.key, groupKey: t.groupKey, deps: [] as string[], createdBy: "reader:0" })),
    { key: rep.key, groupKey: rep.groupKey, deps: [] as string[], createdBy: tasks[0].key },
    ...gaps.map((t) => ({ key: t.key, groupKey: t.groupKey, deps: [] as string[], createdBy: "c1" })),
    { key: "settle", deps: ["group:gap"], createdBy: "c1" },
    { key: "verify:settle:0", groupKey: GROUP.verify, deps: [] as string[], createdBy: "settle" },
    { key: "c2", deps: ["group:verify"], createdBy: "settle" },
  ];
  check("the planned keys keep the upload DAG's group closure", !throws(() => assertGroupClosure(closure)));
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (model).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (model).");
