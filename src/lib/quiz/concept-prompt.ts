/**
 * The system prompt of every Konzept-Lernen question-writing call (upload, grading, refill):
 * concept_questions + the concept_level blocks for exactly the Stufen present in the call,
 * ascending + concept_relearn when the call holds a relearn item + the student context +
 * concept_language last (docs/concepts.md §4 "Composition"). The chem/psych addenda of that
 * composition are not built yet. Every Stufe 1–5 has its block; only an empty call or an
 * unknown Stufe throws, so a writer can never silently send a question without its level
 * pedagogy.
 */
import { quizPromptsFor, studentContextFor } from "@/lib/prompts/quiz-prompts";
import { conceptLanguageSuffix } from "@/lib/quiz/concept-inventory";
import type { WriterSlot } from "@/lib/quiz/concept-questions";

type Prompts = ReturnType<typeof quizPromptsFor>;

export interface WriterPromptOptions {
  /** True when any item of the call has KIND relearn: appends the concept_relearn block. */
  relearn?: boolean;
}

/** The level block for one Stufe, or null for a number outside 1–5. */
function levelBlock(prompts: Prompts, stufe: number): string | null {
  switch (stufe) {
    case 1: return prompts.concept_level_1;
    case 2: return prompts.concept_level_2;
    case 3: return prompts.concept_level_3;
    case 4: return prompts.concept_level_4;
    case 5: return prompts.concept_level_5;
    default: return null;
  }
}

/**
 * Composes the writer's system prompt. `stufen` are the Stufen of the call's items (any
 * order, repeats allowed); `opts.relearn` adds the relearn block after the level blocks.
 * Throws for an empty list or a Stufe outside 1–5.
 */
export function composeWriterPrompt(language: string, stufen: readonly number[], opts: WriterPromptOptions = {}): string {
  const prompts = quizPromptsFor(language);
  const present = [...new Set(stufen)].sort((a, b) => a - b);
  if (!present.length) throw new Error("composeWriterPrompt: no Stufe in the call");
  const blocks = present.map((s) => {
    const block = levelBlock(prompts, s);
    if (!block) throw new Error(`composeWriterPrompt: unknown Stufe ${s} (1–5)`);
    return block;
  });
  const relearn = opts.relearn ? prompts.concept_relearn : "";
  return prompts.concept_questions + blocks.join("") + relearn + studentContextFor(language) + conceptLanguageSuffix(language);
}

/**
 * The writer's system prompt for exactly these slots: their Stufen, plus the relearn block
 * when any slot is a relearn item. The one-liner every writer call (upload, batch, refill)
 * can use instead of deriving both arguments itself.
 */
export function composeWriterPromptForSlots(language: string, slots: readonly Pick<WriterSlot, "stufe" | "kind">[]): string {
  return composeWriterPrompt(language, slots.map((s) => s.stufe), { relearn: slots.some((s) => s.kind === "relearn") });
}
