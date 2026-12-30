/**
 * Per-step model overrides.
 *
 * AppConfig.stepModels is a JSON map `{ "<step key>": "<model id>" }`; a step
 * not listed uses the run's default model. The keys are the PIPELINE steps
 * below — not university modules.
 *
 * (These helpers used to share a file with the removed AI-Studio proxy's code.
 * The step list outlived the proxy: it is what the per-step model picker is
 * built from.)
 *
 * [owner, 2026-11-19] The same map carries the account's thinking levels for
 * Gemini-Abo models (gemini-cli-exact.ts › "LEVELS"), under keys no step uses:
 *   effort:step:<step key>   → the level of that step (a team role: its
 *                              `team:<role>` key), whatever model it runs
 *   effort:model:<model id>  → the level of that model wherever it runs
 * The step's level wins; without either the model runs at its default. A level
 * is joined to the model id here, at resolution — never stored in one.
 */
import { isAgyEffort, stripAboEffort, withAboEffort } from "./gemini-cli-exact";
import { canonicalModelId } from "./gemini-models";

/** The pipeline steps that can carry their own model, in run order. `key` is
 *  the stable identifier stored in stepModels; de/en are the Settings labels. */
export const PIPELINE_STEPS: { key: string; de: string; en: string }[] = [
  // v1's topic scan (removed 2026-11-29); its key stays: Konzept-Lernen dispatches through
  // these keys (the team's „Alle Rollen“ pin is this one).
  { key: "topic_scan",       de: "Themen-Scan",              en: "Topic scan" },
  { key: "blueprint",        de: "Blueprint",                en: "Blueprint" },
  { key: "quiz",             de: "Quiz-Generierung",         en: "Quiz generation" },
  // v1's coverage ledger (removed 2026-11-29). The keys keep their v1 names and labels:
  // stored stepModels are keyed by them and Konzept-Lernen dispatches through them.
  { key: "coverage_ledger",  de: "Coverage Ledger",          en: "Coverage ledger" },
  { key: "tutor_quiz",       de: "Tutor-Prompt (Quiz)",      en: "Tutor prompt (quiz)" },
  { key: "tutor_assessment", de: "Tutor-Prompt (Bewertung)", en: "Tutor prompt (assessment)" },
  { key: "podcast",          de: "Podcast-Prompts",          en: "Podcast prompts" },
  // v1's co-examiners, two or five per run (removed 2026-11-29) — one pin covered the whole stage.
  { key: "copruefer",        de: "Co-Prüfer (alle)",         en: "Co-examiners (all)" },
  { key: "chief_assessor",   de: "Chef-Prüfer (Benotung)",   en: "Chief assessor (grading)" },
  { key: "notebooklm",       de: "NotebookLM-Prompts",       en: "NotebookLM prompts" },
  { key: "next_quiz",        de: "Nächstes Quiz",            en: "Next quiz" },
  { key: "comprehension",    de: "Verständnis-Quiz",         en: "Comprehension quiz" },
];

export function parseStepModels(json: string | null | undefined): Record<string, string> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) if (typeof v === "string" && v) out[k] = v;
      return out;
    }
  } catch {
    /* corrupt column → no overrides */
  }
  return {};
}

/** The map key of a step's own thinking level (`step`: a PIPELINE_STEPS key, or a team role's `team:<role>`). */
export function stepEffortKey(step: string): string {
  return `effort:step:${step}`;
}

/** The map key of a model's thinking level wherever it runs (`modelId`: a stored id, never one with a level). */
export function modelEffortKey(modelId: string): string {
  return `effort:model:${modelId}`;
}

/** Is this map entry a thinking level the save endpoints keep: one of the two key shapes, a level agy knows. */
export function isEffortEntry(key: string, value: unknown): boolean {
  return /^effort:(step|model):.{1,120}$/.test(key) && isAgyEffort(value);
}

/**
 * `model` as `step` dispatches it: at the step's own level, else the model's general one — joined to the id for a
 * Gemini-Abo floating id or catalogue pick (a retired pinned Abo id as the alias it runs as), ignored for every other
 * model. A map without level entries returns `model` untouched: every run before 2026-11-19, byte for byte.
 */
export function modelWithEffort(map: Record<string, string>, step: string, model: string): string {
  const id = canonicalModelId(model);
  const effort = map[stepEffortKey(step)] || map[modelEffortKey(stripAboEffort(id))];
  return effort ? withAboEffort(id, effort) : model;
}

/** The model for a pipeline step: per-step override, else the default model — at the level the map sets for it. */
export function modelForStep(json: string | null | undefined, step: string, defaultModel: string): string {
  const map = parseStepModels(json);
  return modelWithEffort(map, step, map[step] || defaultModel);
}
