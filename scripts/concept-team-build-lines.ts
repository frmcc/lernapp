// dev · Konzept-Lernen team preview: measure.txt's build lines (a Theory's classification facts, ordered sets with a position gap)
/**
 * [P9h5 part B] Two lines at the end of measure.txt (`scripts/concept-team-measure.ts › writeMeasure`), pure over preview.json:
 *   - [X4 (b)] the kept facts of each Theory unit filed under `classification` (`src/lib/concepts/concept-facts.ts › KIND_FACETS`;
 *     never core): run 11's gap:0 wrote the Kern „Anteil somatischer und psychischer Faktoren“ six classification facts under FACET
 *     definition and all six dropped `facet:definition`, unnamed — now the reduce files them there
 *     (`src/lib/concepts/concept-build-reduce.ts › reduceBuild`) and this line says where a typology landed;
 *   - [SYS10-8] every ordered set whose kept members do not hold every position 1 … N (N: the highest position any of its
 *     members carries): run 10's Forschungsprozess kept steps 1–7, 9 and 10 of 10 after „8. Datenanalyse“ dropped at its verify,
 *     and its recall was still drafted as the whole sequence (R12, R17 retired „step 8 missing“); run 11's Konversionsmodell kept
 *     steps 1–4 of 5 (its fifth dropped at its verify). A member's position is read from its rendered text („Der
 *     Forschungsprozess · 8. Datenanalyse“: `concept-facts.ts › renderFact` writes „<set name> · <POS>. “ for an ordered member),
 *     since preview.json keeps no POS.
 * Archived runs before P9h5 part B carry no `classification` facet: their first line says none.
 */
import { KEPT } from "./concept-team-accounting";
import type { PreviewRun } from "./concept-team-report";

/** The set rows the lines read (`scripts/concept-team-measure.ts › MeasureExtras.sets`; a run saved before P9c has none). */
export interface BuildLineSet { id: string; name: string; tier: string; status: string; ordered: boolean; conceptId?: string }
/** What the lines read of a saved run: its units and facts, each fact's set ([P9c] `setId`), the upload's sets. */
export type BuildLinesRun = Pick<PreviewRun, "units"> & { facts: (PreviewRun["facts"][number] & { setId?: string | null })[]; sets?: BuildLineSet[] };

/** [X4 (b)] A Theory unit with kept classification facts: its name, tier, Kern flag and how many. */
export interface TheoryClassRow { unit: string; tier: string; kern: boolean; n: number }
/** [SYS10-8] An ordered set with a position gap: its name, unit, tier and status, its kept positions and the highest one any member carries. */
export interface PositionGapRow { name: string; unit: string; tier: string; status: string; positions: number[]; of: number }

/** An ordered member's position from its rendered text: the first „· N. “ (null when the text carries none). */
export function renderedPosition(text: string): number | null {
  const m = /·\s(\d+)\.\s/.exec(text);
  return m ? Number(m[1]) : null;
}

/** [X4 (b)] The Theory units with kept facts under `classification`, in the run's unit order. */
export function theoryClassifications(run: BuildLinesRun): TheoryClassRow[] {
  return run.units.filter((u) => u.kind === "Theory").flatMap((u) => {
    const n = run.facts.filter((f) => f.unitId === u.id && f.facet === "classification" && KEPT.has(f.status)).length;
    return n ? [{ unit: u.name, tier: u.tier ?? "–", kern: u.kern, n }] : [];
  });
}

/** [SYS10-8] The live ordered sets (not dropped) whose kept members leave a position of 1 … N empty, N the highest position any
 *  member's text carries; a set none of whose members carries a readable position, or none kept, is left out. */
export function positionGaps(run: BuildLinesRun): PositionGapRow[] {
  const unitName = new Map(run.units.map((u) => [u.id, u.name]));
  return (run.sets ?? []).filter((s) => s.ordered && s.status !== "dropped").flatMap((s) => {
    const members = run.facts.filter((f) => f.setId === s.id).map((f) => ({ pos: renderedPosition(f.text), kept: KEPT.has(f.status) }));
    const all = members.flatMap((m) => (m.pos === null ? [] : [m.pos]));
    const kept = [...new Set(members.flatMap((m) => (m.kept && m.pos !== null ? [m.pos] : [])))].sort((a, b) => a - b);
    const of = all.length ? Math.max(...all) : 0;
    if (!kept.length || (kept.length === of && kept.every((p, i) => p === i + 1))) return [];
    return [{ name: s.name, unit: unitName.get(s.conceptId ?? "") ?? "?", tier: s.tier, status: s.status, positions: kept, of }];
  });
}

/** Positions as runs: [1, 2, 3, 5, 7, 8] → „1–3, 5, 7, 8“ (a run of three or more joined with „–“). */
export function positionRuns(ps: readonly number[]): string {
  const out: string[] = [];
  for (let i = 0; i < ps.length; ) {
    let j = i;
    while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++;
    out.push(j - i >= 2 ? `${ps[i]}–${ps[j]}` : ps.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return out.join(", ");
}

/** The two lines (no blank line before them: the block adds exactly these two to measure.txt). None without a run. */
export function buildLines(run: BuildLinesRun | null | undefined): string[] {
  if (!run) return [];
  const theory = theoryClassifications(run), gaps = positionGaps(run);
  return [
    `Theory classification facts kept (P9h5 X4 b; never core): ${theory.reduce((n, r) => n + r.n, 0)} in ${theory.length} unit(s)`
      + (theory.length ? ` — ${theory.map((r) => `„${r.unit}“ (${r.tier}${r.kern ? " Kern" : ""}) ${r.n}`).join(", ")}` : ""),
    `ordered sets with a position gap (P9h5 SYS10-8): ${gaps.length}`
      + (gaps.length ? ` — ${gaps.map((g) => `„${g.name}“ (${g.unit}; ${g.tier}, ${g.status}) positions ${positionRuns(g.positions)} of ${g.of}`).join(" · ")}` : ""),
  ];
}
