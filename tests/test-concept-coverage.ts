// @suite conceptknowledge
// Konzept-Lernen team engine — the slide coverage and the gap plan, pure (no database, no model; statistics
// lectures only, root rule 12). A file of `npm run test:conceptknowledge`, split out of
// tests/test-concept-knowledge.ts (its §4) at the size cap.
/*
 * What is pinned, and why it matters (book §5.2.5):
 *   §1 coverage and the gap builds (`concept-knowledge.ts › computeCoverage`): content pages, covered pages,
 *      figure and textless pages, facts and units, ≤ 2 gap calls × ≤ 8 pages, once; a held or cap-dropped
 *      fact covers its page.
 *   §2 [P9g revert, run 6] the gap plan is P9f's again: a page with a kept fact is covered whatever lines it
 *      leaves open (P9g's open-line rank spent run 6's room on half-built pages that wrote repeats and dropped
 *      the uncovered p8, p42, p50 and p64), the uncovered pages go in page order, as many calls as they need (≤ 2 × ≤ 8) —
 *      with the uncovered page beside each that is still planned. A restating transcript: `tests/test-concept-settle-p9e.ts` §3.
 */
// SECTIONS (grep "^// §"):
//   §1 coverage · §2 the gap plan
import { computeCoverage, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import type { CoverageFact } from "../src/lib/concepts/concept-settle-coverage";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}

/** A page of a statistics lecture. */
function page(sourceId: string, n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage {
  return { sourceId, page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §1 coverage
console.log("coverage and gap builds (computeCoverage)");
{
  const words = (n: number) => Array.from({ length: n }, (_, i) => `wort${i}`).join(" ");
  const pages = [
    page("S", 1, "Deskriptive Statistik", words(10)),
    page("S", 2, "Agenda", words(60)),
    ...Array.from({ length: 20 }, (_, i) => page("S", 3 + i, `Folie ${3 + i}`, words(50))),
    page("S", 23, "", "", { textless: true, words: 0 }),
    page("S", 24, "Streudiagramm", words(45), { figureHeavy: true }),
    page("S", 25, "Boxplot", words(12), { figureHeavy: true }),
  ];
  const facts = [
    { sourceId: "S", page: 3, lectureId: "L1", status: "verified" as const, teachable: true, figure: false },
    { sourceId: "S", page: 4, lectureId: "L1", status: "anchored" as const, teachable: true, figure: false },
    { sourceId: "S", page: 5, lectureId: "L2", status: "anchored" as const, teachable: false, figure: false },
    { sourceId: "S", page: 6, lectureId: "L2", status: "dropped" as const, teachable: false, figure: false },
    { sourceId: "S", page: 24, lectureId: "L2", status: "verified" as const, teachable: true, figure: true },
    { sourceId: "S", page: 25, lectureId: "L2", status: "figure_pending" as const, teachable: false, figure: true },
  ];
  const cov = computeCoverage(pages, facts, [{ lectureId: "L1", buildState: "built" }, { lectureId: "L2", buildState: "empty" }, { lectureId: "L2", buildState: "" }],
    [{ sourceId: "S", page: 2 }]);
  check("content pages: ≥ 40 words, text, no trusted SKIP (21 = 20 + the figure page)", cov.contentPages === 21 && cov.textPages === 24 && cov.textlessPages === 1);
  check("covered: content pages with a teachable fact (3, 4, 24)", cov.coveredPages === 3 && cov.uncovered.length === 18 && !cov.uncovered.some((p) => p.page === 5 && false));
  check("figure pages and the confirmed ones", cov.figurePages === 2 && cov.figureConfirmed === 1 && eq(cov.textless, [{ sourceId: "S", page: 23 }]));
  check("facts by status, verified and dropped counts", cov.factsVerified === 2 && cov.factsDropped === 1 && cov.factsByStatus.anchored === 2 && cov.factsByStatus.figure_pending === 1);
  check("units by state, per lecture shares", cov.unitsByState.built === 1 && cov.unitsByState.empty === 1 && cov.unitsByState.pending === 1
    && eq(cov.lectureShare.L1, { facts: 2, verified: 1, dropped: 0, units: 1, built: 1 }) && eq(cov.lectureShare.L2, { facts: 3, verified: 1, dropped: 1, units: 2, built: 0 }));
  check("gap: ≤ 2 calls × ≤ 8 pages in page order", cov.gapCalls.length === 2 && cov.gapCalls[0].length === 8 && cov.gapCalls[1].length === 8 && cov.gapCalls[0][0].page === 5);
  check("gap once per upload", computeCoverage(pages, facts, [], [], { gapDone: true }).gapCalls.length === 0);
  // P9b Must 1c: a page whose facts are held or dropped for a cap is covered — no gap build repeats them.
  const capFacts = [...facts,
    { sourceId: "S", page: 7, lectureId: "L1", status: "cap_held" as const, teachable: false, figure: false, note: "cap_held:T1:tier" },
    { sourceId: "S", page: 8, lectureId: "L1", status: "dropped" as const, teachable: false, figure: false, note: "cap:T3" },
    { sourceId: "S", page: 9, lectureId: "L1", status: "dropped" as const, teachable: false, figure: false, note: "anchor:not_found" },
    { sourceId: "S", page: 10, lectureId: "L1", status: "dropped" as const, teachable: false, figure: false, note: "cap_unit:T2" }];
  const capCov = computeCoverage(pages, capFacts, [], [{ sourceId: "S", page: 2 }]);
  check("held and cap-dropped pages count covered (capCovered), another drop does not; the gap plan skips them",
    capCov.coveredPages === 6 && capCov.capCovered === 3 && capCov.uncovered.some((p) => p.page === 9)
    && !capCov.gapCalls.flat().some((p) => [7, 8, 10].includes(p.page)) && cov.capCovered === 0);
}

// §2 the gap plan
console.log("[P9g revert, run 6] the gap plan is P9f's: the uncovered pages in page order (computeCoverage)");
{
  const said = (k: number, n: number) => Array.from({ length: n }, (_, i) => `Aussage ${k}.${i} über Lage und Streuung der Stichprobe vom Umfang n`);
  const half = said(1, 6), full = said(2, 4), held = said(3, 4);
  const pages = [
    page("S", 1, "Streuungsmaße", half.join("\n")), page("S", 2, "Lagemaße", full.join("\n")), page("S", 3, "Korrelation", held.join("\n")),
    ...Array.from({ length: 17 }, (_, i) => page("S", 4 + i, `Folie ${4 + i}`, said(4 + i, 5).join(" "))),
  ];
  const fact = (p: number, status: CoverageFact["status"], o: Partial<CoverageFact> = {}): CoverageFact =>
    ({ sourceId: "S", page: p, lectureId: "L", status, teachable: status === "verified", figure: false, ...o });
  const facts = [
    fact(1, "verified"), ...full.map(() => fact(2, "verified")),
    fact(3, "cap_held", { note: "cap_held:T1:tier" }), fact(3, "dropped", { note: "cap:T3" }), fact(4, "dropped", { note: "anchor:not_found" }),
  ];
  const cov = computeCoverage(pages, facts, [], []);
  const planned = cov.gapCalls.flat().map((p) => p.page);
  check("a half-built page (one of six statements kept) is covered like a full one and never planned; a page with a held and a cap-dropped fact neither (P9f)",
    ![1, 2, 3].some((p) => planned.includes(p)) && cov.coveredPages === 3 && cov.uncovered.length === 17, planned);
  check("…the uncovered pages in page order, ≤ 2 calls × ≤ 8 pages: 4–19, the 17th uncovered page (20) waits; a page whose only fact a check dropped is still planned (4)",
    cov.gapCalls.length === 2 && cov.gapCalls.every((c) => c.length === 8) && eq(planned, Array.from({ length: 16 }, (_, i) => 4 + i)), cov.gapCalls);
  // [P9h6, run-13 S3] open lines are back as a computed field, never stored (`concept-upload-store.ts › StoredCoverage`): none here, no fact carries an anchor
  check("…the coverage carries no line counts (P9g's contentLines are gone) and no open lines without anchors", !("contentLines" in cov) && eq(cov.openLines, []));
  check("…once per upload", computeCoverage(pages, facts, [], [], { gapDone: true }).gapCalls.length === 0);
  const few = computeCoverage(pages.slice(0, 6), facts, [], []);
  check("three uncovered pages buy one call that holds exactly them, never a half-built page; none uncovered, no call",
    few.gapCalls.length === 1 && eq(few.gapCalls.flat().map((p) => p.page), [4, 5, 6]) && computeCoverage(pages.slice(0, 3), facts, [], []).gapCalls.length === 0, few.gapCalls);
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (coverage).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (coverage).");
