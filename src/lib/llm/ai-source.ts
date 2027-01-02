// Where the AI comes from — the Google subscription, the ChatGPT subscription or the paid Gemini API: one choice for everything the app runs
// (Settings › „KI“). Client-safe (pure). Server half: ai-setup.ts. Suite: apikey.
import { pickerGroup } from "./picker-models";

/**
 * The source is not stored on its own: it is the provider of the account's default model (`AppConfig.aiModel`), which
 * the team already reads (`src/lib/team/team-models.ts › flashDefault`). Choosing a source therefore writes that model,
 * and takes away every model picked for another source — so „Google-Abo“ and „ChatGPT-Abo“ mean that nothing can cost
 * money, and „Bezahlte API“ that nothing waits for a subscription.
 */
export type AiSource = "abo" | "codex" | "api";

/** What he can choose: one source, or both subscriptions in turn (subscription-pair.ts). "both" is stored as a Google default
 *  model with a ChatGPT one beside it (`AppConfig.aiPairModel`). */
export type AiChoice = AiSource | "both";

/** The model a source starts on: its floating Flash (ids of gemini-models.ts), or the recommended one of codex-models.ts. */
export const SOURCE_MODEL: Record<AiSource, string> = { abo: "gemini-cli-flash-latest", codex: "codex-sol-latest", api: "gemini-flash-latest" };

export function isAiSource(value: unknown): value is AiSource {
  return value === "abo" || value === "codex" || value === "api";
}

/** The source a stored model belongs to (Muse is paid as well, and falls back to the API). */
export function aiSourceOf(model: string): AiSource {
  const group = pickerGroup(model);
  return group === "muse" ? "api" : group;
}

export function isAiChoice(value: unknown): value is AiChoice {
  return value === "both" || isAiSource(value);
}

/** What an account runs on. */
export function aiChoiceOf(config: { aiModel: string; aiPairModel?: string | null }): AiChoice {
  const source = aiSourceOf(config.aiModel);
  return source === "abo" && config.aiPairModel ? "both" : source;
}

/** The stored picks that stay when `source` is chosen ("both": either subscription's): that source's models, and every thinking level (one applies to a
 *  subscription model only and is ignored elsewhere, so it is still there on the way back). */
export function picksForSource(stepModels: Record<string, string>, source: AiChoice): Record<string, string> {
  const stays = (model: string) => (source === "both" ? aiSourceOf(model) !== "api" : aiSourceOf(model) === source);
  return Object.fromEntries(Object.entries(stepModels).filter(([key, value]) => key.startsWith("effort:") || stays(value)));
}
