// @suite conceptknowledge
// Konzept-Lernen team engine — the module graph's pure rules (`concept-graph.ts`); statistics
// modules only (root rule 12). Fifth file of `npm run test:conceptknowledge`.
/*
 * What is pinned (book §5.2.5 „Linker“, „Reviser“): link candidates (same module with Kern first,
 * the methods lens, same KIND by token overlap; ≤ 200 a call, split by KIND family), edge
 * validation (ids, FROM new, symmetric order, basis from a cited anchor, module and KIND rules,
 * ≤ 8 edges a node by priority), merge decisions (code duplicates, conflict, refine, distinct).
 */
import {
  anchorOverlap, codeDuplicates, mergeDecisions, orientEdge, pickLinkCandidates, validateEdges, wordsCovered, wordSet,
  type EdgeContext, type EdgeNode, type LinkPoolNode, type LinkerEdgeReply,
} from "../src/lib/concepts/concept-graph";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

console.log("module graph (pickLinkCandidates, validateEdges, mergeDecisions)");
{
  const pool = (id: string, name: string, kind: LinkPoolNode["kind"], moduleCode: string, extra: Partial<LinkPoolNode> = {}): LinkPoolNode =>
    ({ id, name, kind, moduleCode, kern: false, lectureId: `L-${id}`, definition: `${name}: Definition`, mergedIntoId: null, ...extra });
  const nodes = [
    { id: "n1", name: "Standardabweichung", kind: "Construct" as const, moduleCode: "M2", lectureId: "L1", definition: "Wurzel aus der Varianz der Messwerte" },
    { id: "n2", name: "Welch-Test", kind: "Procedure" as const, moduleCode: "M2", lectureId: "L2", definition: "t-Test bei ungleichen Varianzen" },
  ];
  const candidates = [
    pool("a", "Mittelwert", "Construct", "M2"), pool("b", "Varianz", "Construct", "M2", { kern: true, definition: "mittlere quadrierte Abweichung der Messwerte" }),
    pool("c", "Median", "Definition", "M2", { mergedIntoId: "a" }), pool("n1", "Standardabweichung", "Construct", "M2"),
    pool("d", "Randomisierung", "Method", "M3"), pool("e", "Varianzanalyse", "Procedure", "M4"),
    pool("f", "Streuung der Messwerte", "Construct", "M5", { definition: "Varianz und Standardabweichung der Messwerte" }), pool("g", "Bayes-Theorem", "Construct", "M5", { definition: "bedingte Wahrscheinlichkeiten umkehren" }),
  ];
  const calls = pickLinkCandidates(nodes, candidates);
  const ids = calls[0].candidates.map((c) => c.id);
  check("one call: same module (Kern first), methods lens, same KIND by token overlap; merged and new nodes out",
    calls.length === 1 && eq(ids, ["b", "a", "d", "e", "f"]), ids.join(","));
  check("candidate reasons and ≤ 140-char definitions", calls[0].candidates[0].reason === "module" && calls[0].candidates[2].reason === "methods" && calls[0].candidates[4].reason === "kind"
    && pickLinkCandidates(nodes, [pool("z", "Z", "Construct", "M2", { definition: "x".repeat(300) })])[0].candidates[0].definition.length === 140);
  const big = Array.from({ length: 230 }, (_, i) => pool(`p${i}`, `Kennwert ${i}`, "Construct", "M2"));
  const split = pickLinkCandidates(nodes, big);
  check("more than 200 candidates → two calls by KIND family, each ≤ 200", split.length === 2 && eq(split[0].nodeIds, ["n2"]) && eq(split[1].nodeIds, ["n1"])
    && split.every((c) => c.candidates.length === 200));
  check("no new node → no call", pickLinkCandidates([], candidates).length === 0);

  const node = (id: string, name: string, kind: EdgeNode["kind"], moduleCode: string, lectureId: string, text = ""): EdgeNode => ({ id, name, kind, moduleCode, lectureId, text });
  const ctx: EdgeContext = {
    keyMap: { N1: "n1", N2: "n2", N3: "n3", C1: "b", C2: "d", C3: "x", C4: "y", F1: "f1", F2: "f2" },
    newIds: new Set(["n1", "n2", "n3"]),
    nodes: new Map([
      ["n1", node("n1", "Standardabweichung", "Construct", "M2", "L1", "Standardabweichung: Wurzel aus der Varianz; in Einheiten der Variable")],
      ["n2", node("n2", "Welch-Test", "Procedure", "M2", "L2", "Welch-Test: t-Test bei ungleichen Varianzen")],
      ["n3", node("n3", "Streuungsmaß", "Definition", "M2", "L1", "Streuungsmaß: Kennwert der Streuung")],
      ["b", node("b", "Varianz", "Construct", "M2", "L0", "mittlere quadrierte Abweichung")],
      ["d", node("d", "Randomisierung", "Method", "M3", "L9", "zufällige Zuteilung")],
      ["x", node("x", "Standardabweichung", "Definition", "M1", "L8", "Wurzel aus der Varianz")],
      ["y", node("y", "Varianzhomogenität", "Construct", "M2b", "L7", "gleiche Varianzen der Gruppen")],
    ]),
    facts: new Map([["f1", { id: "f1", conceptId: "n1", anchor: "Die Standardabweichung ist die Wurzel aus der Varianz" }], ["f2", { id: "f2", conceptId: "n2", anchor: "Welch korrigiert die Freiheitsgrade" }]]),
    successors: new Map([["M2", ["M2b"]]]),
    existing: new Set(["n2|d|USES_METHOD"]),
  };
  const e = (from: string, to: string, type: string, extra: Partial<LinkerEdgeReply> = {}): LinkerEdgeReply =>
    ({ from, to, type, basis: "source", feature: "", prediction: "", facts: [], why: "", ...extra });
  const v = validateEdges([
    e("N1", "C1", "DEPENDS_ON", { facts: ["F1"], feature: "-", why: "-" }),
    e("C1", "N1", "CONFUSED_WITH", { feature: "Standardabweichung in Einheiten der Variable, Varianz als mittlere quadrierte Abweichung" }),
    e("C1", "N2", "DEPENDS_ON"),
    e("N1", "N3", "EXTENDS"),
    e("N2", "N1", "USES_METHOD", { facts: ["F2"] }),
    e("N1", "C3", "SAME_AS"),
    e("N2", "C4", "SAME_AS"),
    e("N1", "C4", "EXTENDS"),
    e("N1", "N1", "DEPENDS_ON"),
    e("N1", "C9", "DEPENDS_ON"),
    e("N1", "C1", "LOOKS_LIKE"),
    e("N2", "C2", "USES_METHOD"),
    e("N2", "C1", "EXPLAINS", { feature: "Welch-Test braucht Normalverteilung" }),
    e("N2", "C1", "EXPLAINS"),
  ], ctx);
  const got = (type: string, from: string, to: string) => v.edges.find((x) => x.type === type && x.fromId === from && x.toId === to);
  const reason = (r: string) => v.dropped.filter((d) => d.reason === r).length;
  check("basis source only when a cited fact's anchor names the other node; „-“ fields read empty", got("DEPENDS_ON", "n1", "b")?.basis === "source"
    && eq(got("DEPENDS_ON", "n1", "b")?.factIds, ["f1"]) && got("DEPENDS_ON", "n1", "b")?.feature === "" && got("DEPENDS_ON", "n1", "b")?.why === "");
  check("a symmetric edge from a candidate is turned round and stored smaller id first", got("CONFUSED_WITH", "b", "n1")?.status === "active"
    && got("CONFUSED_WITH", "b", "n1")?.feature === "Standardabweichung in Einheiten der Variable, Varianz als mittlere quadrierte Abweichung"
    && eq(orientEdge("RIVAL_OF", "z", "a"), { fromId: "a", toId: "z" }) && eq(orientEdge("DEPENDS_ON", "z", "a"), { fromId: "z", toId: "a" }));
  check("a directed edge must start at a new node", reason("from_not_new") === 1);
  check("NEW ↔ NEW only across topics", reason("same_topic") === 1 && got("USES_METHOD", "n2", "n1")?.basis === "reasoning");
  check("SAME_AS/EXTENDS: same module or its successor chain, compatible KIND; proposed", reason("module") === 1 && got("SAME_AS", "n2", "y") === undefined
    && reason("kind") === 1 && got("EXTENDS", "n1", "y")?.status === "proposed" && got("EXTENDS", "n1", "y")?.toModule === "M2b");
  check("self, unknown id, unknown type, repeats and stored edges dropped", reason("self") === 1 && reason("unknown_id") === 1 && reason("type") === 1 && reason("repeat") === 2);
  check("EXPLAINS on reasoning proposed; a FEATURE with foreign words blanked", got("EXPLAINS", "n2", "b")?.status === "proposed" && got("EXPLAINS", "n2", "b")?.feature === "");
  const crowd = validateEdges(Array.from({ length: 10 }, (_, i) => e("N1", `K${i}`, i === 9 ? "SAME_AS" : "EXPLAINS")), {
    ...ctx, keyMap: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`K${i}`, `k${i}`]).concat([["N1", "n1"]])),
    nodes: new Map([...ctx.nodes, ...Array.from({ length: 10 }, (_, i) => [`k${i}`, node(`k${i}`, `Kennwert ${i}`, "Construct", "M2", "L5")] as [string, EdgeNode])]), existing: new Set(),
  });
  check("≤ 8 edges per new node, the most valuable type first", crowd.edges.length === 8 && crowd.edges[0].type === "SAME_AS" && crowd.dropped.filter((d) => d.reason === "node_full").length === 2);
  check("wordsCovered: connectives free, other words not", wordsCovered("nicht quadriert, sondern in Einheiten", wordSet("quadriert Einheiten")) && !wordsCovered("robust", wordSet("quadriert")));

  const mf = (id: string, type: string, facet: string, value: string, text: string, anchor: string) => ({ id, type, facet, value, text, anchor });
  const target = [
    mf("e1", "definition", "definition", "Wurzel aus der Varianz", "Standardabweichung: Wurzel aus der Varianz", "Die SD ist die Wurzel aus der Varianz"),
    mf("e2", "number", "example", "s = 2,5", "Beispiel: s = 2,5 bei n = 20 Personen", "Im Beispiel mit n = 20 Personen ergibt sich eine Standardabweichung von s = 2,5"),
    mf("e3", "property", "properties", "in Einheiten der Variable", "SD in Einheiten der Variable", "gemessen in den Einheiten der Variable"),
  ];
  const incoming = [
    mf("n1", "definition", "definition", "Wurzel aus der Varianz", "Standardabweichung: die Wurzel aus der Varianz", "Standardabweichung = Wurzel der Varianz"),
    mf("n2", "number", "example", "s = 3,1", "Beispiel: s = 3,1 bei n = 20 Personen", "Im Beispiel mit n = 20 Personen ergibt sich eine Standardabweichung von s = 3,1"),
    mf("n3", "property", "properties", "robust gegen Ausreißer", "SD nicht robust gegen Ausreißer", "nicht robust gegen Ausreißer"),
    mf("n4", "property", "properties", "in der Einheit der Messwerte", "SD in der Einheit der Messwerte", "gemessen in den Einheiten der Variable"),
  ];
  check("code duplicates: equal value, text trigrams, anchor skeleton overlap", eq(codeDuplicates(target, incoming), [{ newId: "n1", oldId: "e1" }, { newId: "n2", oldId: "e2" }, { newId: "n4", oldId: "e3" }])
    && anchorOverlap("gemessen in den Einheiten der Variable", "Gemessen in den Einheiten der Variable!") === 1);
  const km = { E1: "e1", E2: "e2", E3: "e3", F1: "n1", F2: "n2", F3: "n3", F4: "n4" };
  const plan = mergeDecisions(target, incoming, {
    refine: [{ newKey: "F3", oldKey: "E3", note: "präziser" }],
    conflict: [{ newKey: "F2", oldKey: "E2", note: "anderer Wert" }],
    distinct: [{ newKey: "F4", oldKey: "E3", difference: "Messwerte statt Variable" }, { newKey: "F1", oldKey: "E1", difference: "gleich" }, { newKey: "F9", oldKey: "E1", difference: "?" }],
  }, km);
  const d = new Map(plan.decisions.map((x) => [x.factId, x]));
  check("conflict: both sides, never overwritten", d.get("n2")?.action === "conflict" && eq(plan.conflicted, ["e2"]));
  check("refine: the new fact added, the old retired", d.get("n3")?.action === "refine" && eq(plan.retire, [{ factId: "e3", refinedBy: "n3" }]));
  check("distinct only when the VALUE slots differ; equal values stay duplicates; unknown keys ignored",
    d.get("n4")?.action === "add" && d.get("n1")?.action === "duplicate" && d.get("n1")?.otherId === "e1" && plan.warnings.length === 2);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (graph).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (graph).");
