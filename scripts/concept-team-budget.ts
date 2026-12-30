// dev · Konzept-Lernen team preview: measure.txt's output-budget line (a run's output tokens against its budget)
/**
 * [P9g, fifth-run Could 1] The run's output tokens against the budget it is held to, read by `scripts/concept-team-measure.ts ›
 * measureRun` and printed under measure.txt's headline (`outputBudgetLine`). Split from `scripts/concept-team-accounting.ts`
 * along its size cap (P9h6, R17: the verbatim move of its output-budget section).
 */
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { runTokensOf } from "../src/lib/concepts/concept-team-tokens";
import type { PreviewSource, PreviewTask } from "./concept-team-report";

/** [P9g, fifth-run Could 1] A run's output tokens against the budget it is held to (`OutputBudget`). */
export interface OutputBudget { output: number; budget: number | null; textPages: number | null; overBudget: boolean }

/**
 * [P9g, fifth-run Could 1] The run's output tokens against its output budget, reckoned as its run view does
 * (`src/lib/concepts/concept-team-tokens.ts › runTokensOf` over the task rows, `› tokenBudgetOf` of an upload):
 * the text pages its sources counted, which the upload sums and `concept-team-runs.ts › createRun` records
 * (none counted: the floor). report.html's run message names it only when over — run 5's 2.18M were 140 %
 * of 1.56M, which the headline left out.
 */
export function outputBudgetOf(tasks: readonly PreviewTask[], sources: readonly Partial<Pick<PreviewSource, "stats">>[]): OutputBudget {
  const counted = sources.map((s) => s.stats?.textPages).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  const textPages = counted.length ? counted.reduce((a, b) => a + b, 0) : null;
  const { output, budget, overBudget } = runTokensOf(tasks, { kind: "upload", textPages });
  return { output, budget, textPages, overBudget };
}

const millions = (n: number) => `${(n / 1e6).toFixed(2)}M`;

/** [P9g, fifth-run Could 1] The output-budget line of measure.txt (under its headline). */
export function outputBudgetLine(b: OutputBudget): string {
  if (b.budget === null) return `output tokens ${millions(b.output)} · no output budget`;
  const { lectureOutputTokenBudget: floor, outputTokensPerTextPage: perPage } = CONCEPT_POLICY.team;
  const basis = b.textPages === null ? `the floor ${millions(floor)}, no text pages counted` : `the larger of ${millions(floor)} and ${Math.round(perPage / 1000)}k × ${b.textPages} text pages`;
  return `output tokens ${millions(b.output)} of the budget ${millions(b.budget)} (${Math.round((100 * b.output) / b.budget)} %; ${basis}) · ${b.overBudget ? "OVER BUDGET" : "within"}`;
}
