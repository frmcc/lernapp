/**
 * Prompt templating: `formatPrompt` fills a pair file's {KEY} placeholders (src/lib/quiz/team-prompts.ts).
 *
 * The file was v1's single source for parsing ===MARKER=== contracts in LLM output (extractSection,
 * extractSectionOr) and the chief examiner's PASS/REPEAT decision (parseAssessmentDecision); those
 * left with v1 on 2026-11-29 (docs/decisions.md) — Konzept-Lernen parses its replies with its own
 * readers (src/lib/quiz/team-*-parse.ts). The old file: `git show v1-final:src/lib/llm/markers.ts`.
 */

/** Replace {KEY} placeholders in a prompt template. */
export function formatPrompt(template: string, vars: Record<string, string | number>): string {
  let formatted = template;
  for (const [key, val] of Object.entries(vars)) {
    // Use a replacer FUNCTION so `$&`, `$'`, `` $` ``, `$1` etc. inside the
    // (model- or user-controlled) value are inserted literally instead of being
    // interpreted as replacement patterns, which would corrupt the prompt.
    const literal = String(val);
    formatted = formatted.replace(new RegExp(`\\{${key}\\}`, "g"), () => literal);
  }
  return formatted;
}
