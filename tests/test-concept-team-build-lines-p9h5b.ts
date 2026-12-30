// @suite teammeasure
// Konzept-Lernen P9h5 (part B), pure: the measure's two build lines (`scripts/concept-team-build-lines.ts`), over a small saved run.
/**
 * Statistics only (root rule 12). Pinned (the evidence: the script's header — run 11's gap:0 classification facts, run 10's
 * Forschungsprozess with steps 1–7, 9, 10 of 10):
 *   §1 `› theoryClassifications`: a Theory unit's kept facts under `classification`, per unit (a dropped one and another kind's not
 *      counted); `› renderedPosition`, `› positionRuns`: positions from the members' rendered „· N.“, runs of three or more joined;
 *      `› positionGaps`: an ordered set whose kept members leave a position of 1 … N empty (a whole ordered set and an unordered one
 *      never); `› buildLines`: exactly two lines, none without a run.
 */
// SECTIONS (grep "^// §"):
//   §1 build lines
import { buildLines, positionGaps, positionRuns, renderedPosition, theoryClassifications, type BuildLinesRun } from "../scripts/concept-team-build-lines";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "src-stat";

// §1 build lines
console.log("the measure's build lines: a Theory's classification facts, ordered sets with a position gap");
{
  const fact = (id: string, unitId: string, text: string, status: string, facet = "steps", setId: string | null = null) =>
    ({ id, handle: id, unitId, lectureId: "L1", sourceId: S, page: 8, type: "step", facet, tier: "T1", status, text, anchor: text, anchorKind: "text", match: "exact", subjectFrom: "anchor",
      risk: false, framed: false, highRisk: false, teachable: status === "verified", verifiedBy: null, verifyQuote: null, note: null, setId });
  const unitRow = (id: string, name: string, kind: string, o: Record<string, unknown> = {}) =>
    ({ id, handle: id, name, kind, kern: false, tier: "T2", rank: "C", pageFrom: 8, pageTo: 8, buildState: "built", lectureId: "L1", card: null, memory: 0, ...o });
  const tenSteps = Array.from({ length: 10 }, (_, i) => fact(`s${i + 1}`, "u-proc", `Der Forschungsprozess · ${i + 1}. Schritt ${i + 1}`, i === 7 ? "dropped" : "verified", "steps", "set-fp"));
  const run: BuildLinesRun = {
    units: [unitRow("u-theory", "Messtheorie nach Stevens", "Theory", { kern: true, tier: "T1" }), unitRow("u-proc", "Forschungsprozess", "Procedure"), unitRow("u-def", "Skalentypen", "Definition")] as never,
    facts: [
      fact("c1", "u-theory", "Nominalskala: Gleichheit", "verified", "classification"), fact("c2", "u-theory", "Ordinalskala: Ordnung", "anchored", "classification"),
      fact("c3", "u-theory", "Intervallskala: Abstände", "dropped", "classification"), fact("c4", "u-def", "Nominalskala: Gleichheit", "verified", "classification"),
      ...tenSteps, ...[1, 2, 3].map((i) => fact(`t${i}`, "u-proc", `Ablauf · ${i}. Teil ${i}`, "verified", "steps", "set-whole")),
      ...[1, 3].map((i) => fact(`u${i}`, "u-proc", `Liste · ${i}. Punkt`, "verified", "steps", "set-unordered")),
    ] as never,
    sets: [
      { id: "set-fp", name: "Der Forschungsprozess", tier: "T1", status: "complete", ordered: true, conceptId: "u-proc" },
      { id: "set-whole", name: "Ablauf", tier: "T2", status: "complete", ordered: true, conceptId: "u-proc" },
      { id: "set-unordered", name: "Liste", tier: "T2", status: "complete", ordered: false, conceptId: "u-proc" },
    ],
  };
  check("a Theory's kept classification facts per unit (a dropped one and another kind's not counted)", eq(theoryClassifications(run), [{ unit: "Messtheorie nach Stevens", tier: "T1", kern: true, n: 2 }]));
  check("positions read from „· N.“; a run of three or more joined: positions 1–7, 9, 10 of 10", renderedPosition("Der Forschungsprozess · 8. Datenanalyse") === 8 && renderedPosition("Median: robust") === null
    && positionRuns([1, 2, 3, 4, 5, 6, 7, 9, 10]) === "1–7, 9, 10" && positionRuns([1, 2, 4]) === "1, 2, 4");
  const gaps = positionGaps(run);
  check("ordered sets with a position gap: only the Forschungsprozess (a whole ordered set and an unordered one are not named)",
    eq(gaps, [{ name: "Der Forschungsprozess", unit: "Forschungsprozess", tier: "T1", status: "complete", positions: [1, 2, 3, 4, 5, 6, 7, 9, 10], of: 10 }]), gaps);
  const lines = buildLines(run);
  check("exactly two lines, no blank one; none without a run", lines.length === 2
    && lines[0] === "Theory classification facts kept (P9h5 X4 b; never core): 2 in 1 unit(s) — „Messtheorie nach Stevens“ (T1 Kern) 2"
    && lines[1] === "ordered sets with a position gap (P9h5 SYS10-8): 1 — „Der Forschungsprozess“ (Forschungsprozess; T1, complete) positions 1–7, 9, 10 of 10"
    && eq(buildLines(null), []) && eq(buildLines({ units: [], facts: [] }), ["Theory classification facts kept (P9h5 X4 b; never core): 0 in 0 unit(s)", "ordered sets with a position gap (P9h5 SYS10-8): 0"]), lines);
}


if (failures) {
  console.error(`\n${failures} teammeasure check(s) failed (P9h5 part B build lines).`);
  process.exit(1);
}
console.log("\nAll teammeasure checks passed (P9h5 part B build lines).");
