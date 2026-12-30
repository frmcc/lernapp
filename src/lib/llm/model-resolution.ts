// Which model each step of a run uses: resolveStepModels (own config vs the global defaults)
// and DEFAULT_MODEL. Callers: the generation, grading, pipeline and tutor routes.
import { prisma } from "@/lib/db";
import { forcedModelFor } from "./compare-lanes";

/**
 * Effective per-step model resolution for a generation/grading run.
 *
 * Two sources feed the model a Gemini step runs on:
 *  - The user's OWN AppConfig (aiModel + stepModels), which accounts holding
 *    the per-user grant `access.selfModels` self-manage in Settings and which
 *    the admin can pin for any user (AppConfig.modelOverride).
 *  - The owner-managed global defaults (GlobalConfig.nonVipAiModel /
 *    nonVipStepModels — the names predate the grants), which apply to every
 *    other user without an individual override — present AND future.
 *
 * Priority: a `selfModels` account, or anyone the admin has pinned
 * (modelOverride), uses its own config; every other user follows the global
 * defaults. A fresh GlobalConfig row holds gemini-3.5-flash / no per-step
 * overrides (column defaults), so behaviour is unchanged until the admin sets
 * something in /admin.
 *
 * The first parameter (named `isVip` from the removed VIP tiers) is the
 * caller's `access.selfModels`, passed in to avoid a second DB read.
 */
/** Floating alias, not a pinned version — see src/lib/llm/gemini-models.ts. Used
 *  wherever no model is configured, and as the target a retired subscription
 *  model id is served on (gemini-retry.ts). The Prisma column defaults still say
 *  "gemini-3.5-flash"; that id stays valid and priced (LEGACY_GEMINI_MODEL_IDS),
 *  so rows created before this keep working. */
export const DEFAULT_MODEL = "gemini-flash-latest";
const GLOBAL_ID = "global";

/** Read (creating on first use) the owner-managed global config singleton. */
export async function getGlobalConfig() {
  return prisma.globalConfig.upsert({
    where: { id: GLOBAL_ID },
    update: {},
    create: { id: GLOBAL_ID },
  });
}

export async function resolveStepModels(
  isVip: boolean,
  appConfig: { aiModel?: string | null; stepModels?: string | null; modelOverride?: boolean | null } | null,
  /** A model pinned for this run (v1's comparison lanes passed `SRSItem.compareModel`; no caller does since
   *  2026-11-29). */
  pinnedModel?: string | null,
): Promise<{ defaultModel: string; stepModelsJson: string }> {
  // A lane (src/lib/llm/compare-lanes.ts) forces its model onto every step; nothing in the app opens one
  // since comparison mode left with v1, so every run resolves from the account's settings below.
  const forced = forcedModelFor(pinnedModel);
  if (forced) return { defaultModel: forced, stepModelsJson: "{}" };
  if (isVip || appConfig?.modelOverride) {
    return {
      defaultModel: appConfig?.aiModel || DEFAULT_MODEL,
      stepModelsJson: appConfig?.stepModels || "{}",
    };
  }
  const g = await getGlobalConfig();
  return {
    defaultModel: g.nonVipAiModel || DEFAULT_MODEL,
    stepModelsJson: g.nonVipStepModels || "{}",
  };
}
