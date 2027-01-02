// Which model a Konzept-Lernen team task runs on (docs/concepts-team-models.md › "Modelle je Rolle"): every role
// on the team's flash (TEAM_ALL_FLASH) but the roles TEAM_PRO_ROLES excepts, else the role's tier, resolved
// through the EXISTING step keys of the account's model settings; and the flash floor every team call
// carries. Suites: teamdrain, teamlanes.
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { picksForSource } from "@/lib/llm/ai-source";
import { subscriptionPair } from "@/lib/llm/subscription-pair";
import { resolveStepModels } from "@/lib/llm/model-resolution";
import { withAboEffort } from "@/lib/llm/gemini-cli-exact";
import { modelWithEffort, parseStepModels, stepEffortKey } from "@/lib/llm/step-models";
import { LEGACY_MODEL_ALIASES, geminiCliLatestFlashModel, isGeminiCliModel } from "@/lib/llm/gemini-cli-models";
import type { GeminiCliFlashFloor } from "@/lib/llm/gemini-cli-catalogue";
import { FLASH_STEP_KEY, ROLE_STATIC, type ModelTier, type TeamRole } from "@/lib/concepts/concept-team-contract";
import { TEAM_ROLE_DEFAULTS, teamRoleStepKey } from "./team-role-picks";

/** "latest" (the Abo's floating flash) or one concrete Abo id (`gemini-cli-<version>-flash[-effort]`). */
export type TeamAboFlash = "latest" | `gemini-cli-${string}`;

/**
 * The Abo model the team's flash runs on — the ONE edit that moves every flash task wherever it
 * would otherwise run the Abo's floating flash `gemini-cli-flash-latest`: no „Themen-Scan“ pick on
 * an Abo default, a „Themen-Scan“ pick of that alias, or a retired flash id the picker upgrades to
 * it. "latest" keeps the alias (resolved per dispatch from `agy models`; a newer flash is welcome,
 * TEAM_ABO_FLASH_FLOOR keeps it at 3.8 or above), a concrete id pins that version. Any other
 * „Themen-Scan“ pick — a pinned Abo id, the API, Muse — still wins, and v1 and the ladder never
 * read this.
 *
 * Which tasks that is: under TEAM_ALL_FLASH (owner override 2, 2026-10-01) EVERY role — Reader,
 * transcriber, every builder family incl. construct, verifier, linker, the depth/closed/relearn and
 * quick authors, item check, every grader and appeal — but a TEAM_PRO_ROLES role's pro-tier tasks
 * (P9g; empty by default). Switched off, only ROLE_STATIC's flash tier (item check, quick author,
 * micro grader; the verifier and the construct builder only while
 * `src/lib/concepts/concept-team-contract.ts › KNOWLEDGE_PRO_TIERS` sends them back). A fact's
 * `verifiedBy` "pro" stays the stored label for „verified by the team verifier“, whatever model
 * served it — no rename, no migration; the real model is the task row's `servedModel`.
 *
 * Effort (real-run finding 5, 2026-09-26): the dispatcher runs EVERY Abo call at
 * `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_EFFORT` ("high") and reads only the base off an
 * id, so `gemini-cli-3.8-flash-medium` here dispatches `gemini-3.8-flash --effort high` (its
 * servedModel says `…-high`): this constant pins a flash VERSION, not a thinking level. A medium
 * flash tier needs the dispatcher to honour an id's effort for team calls (the llm domain, the
 * owner's call — the pin is deliberate). Measure before switching: the preview's
 * `scripts/concept-team-preview.ts --flash <id>` sets the „Themen-Scan“ pick of its throwaway
 * account, so the flash-tier roles run `<id>` for that run only, and preview.json's
 * `run.tasks[].servedModel` / `outputTokens` show what served and what it wrote.
 */
export const TEAM_ABO_FLASH_MODEL: TeamAboFlash = "latest";

/**
 * Every team role on the team's flash (owner override 2, 2026-10-01: every Gemini step on 3.8
 * Flash or newer, never 3.6, no pro). ROLE_STATIC's tiers stay the role structure — risk classes,
 * batching, priors, the token report — and only the model a tier resolves to changes, so `false`
 * is the one edit back to the pro roles of decision (c). Measured, never reverted on its own: run 5
 * compared with run 4 (pro), and the owner chose to stay on flash for run 6 (2026-10-02); a single
 * role goes back through TEAM_PRO_ROLES (docs/concepts-team-models.md › "Modelle je Rolle").
 */
export const TEAM_ALL_FLASH: boolean = true;

/**
 * [P9g] The roles TEAM_ALL_FLASH leaves out — the owner's per-role exception, EMPTY by default (every
 * role on the team's flash, behaviour unchanged). A role listed here resolves as before override 2:
 * by its task's tier, else ROLE_STATIC's, through its family's step key — on an Abo default with no
 * pick its pro tier runs `gemini-cli-pro-latest` and carries no floor (`src/lib/llm/gemini-cli-catalogue.ts
 * › flashFloorFor` binds flash ids only) —, while every other role stays on the flash, never below
 * TEAM_ABO_FLASH_FLOOR. Run 5's recommendation „builders back to pro“ is the one-line edit
 *
 *   export const TEAM_PRO_ROLES: readonly TeamRole[] = ["builder"];
 *
 * — every builder family (study, theory, precision, construct, procedure) and the gap and repair
 * builds. The owner chose „stay on Flash“ (2026-10-02), so it stays empty for run 6
 * (docs/concepts-team-models.md › "Modelle je Rolle"). With TEAM_ALL_FLASH off every role resolves so
 * anyway. v1 and the ladder never read it; teamdrain pins both states.
 */
export const TEAM_PRO_ROLES: readonly TeamRole[] = [];

/**
 * The lowest Abo flash a team call may serve (owner override 1, 2026-10-01: never 3.6). Every team
 * model call carries it (`src/lib/team/team-exec.ts`) as the dispatcher's opt-in `flashFloor`
 * (`src/lib/llm/gemini-retry.ts › generateContentWithRetry`): an older pick or catalogue answer is
 * raised to it, a catalogue miss dispatches it, nothing ladders to the pinned 3.6, is demoted or
 * falls back to the API — a failed call goes back to the queue, which retries it with its backoff.
 * It binds flash ids only: pro roles (TEAM_ALL_FLASH off, or a TEAM_PRO_ROLES role) dispatch as
 * before; v1 and the ladder never pass it.
 */
export const TEAM_ABO_FLASH_FLOOR: GeminiCliFlashFloor = "gemini-3.8-flash";

/** The concrete model id a TeamAboFlash setting dispatches. */
export function aboFlashModel(setting: TeamAboFlash = TEAM_ABO_FLASH_MODEL): string {
  return setting === "latest" ? geminiCliLatestFlashModel() : setting;
}

/**
 * No new step key and no new picker (D9): under TEAM_ALL_FLASH EVERY task, whatever its role and
 * tier, resolves through `topic_scan` — but a TEAM_PRO_ROLES role's, which resolves as switched off.
 * Switched off, a pro role resolves through its family's key — reading, transcribing and building
 * `blueprint` (the verifier and the construct builder too while `KNOWLEDGE_PRO_TIERS` keeps them on
 * pro), authoring `next_quiz`, grading `copruefer` — and every flash-tier task through
 * `topic_scan`. The owner therefore steers the team with the step
 * pickers he already has in Settings › „KI“; each of them also moves v1 and the ladder engine (the doc
 * warns about it).
 *
 * With no pick for a key, the tier follows the account's default model's PROVIDER: an Abo
 * default gives `gemini-cli-pro-latest` / `gemini-cli-flash-latest` (floating per dispatch), a
 * Gemini API default the API's `-latest` aliases, anything else (a Muse assignment, a retired
 * id the dispatcher normalises) runs as it is — the tier cannot be guessed for a foreign
 * provider, and the dispatcher's own fallbacks still apply to it.
 *
 * Comparison mode never applies to team runs: the drainer runs outside every comparison lane,
 * and no module pin is passed to `resolveStepModels`.
 */

/** The account's model settings as the team reads them: the run default and the per-step picks. */
export interface TeamModelConfig {
  defaultModel: string;
  stepModels: Record<string, string>;
  /** Both subscriptions are in use (`src/lib/llm/subscription-pair.ts`): what the ChatGPT lanes run on, while `defaultModel`
   *  is the Google one. Absent: one source for every lane. */
  pairModel?: string;
}

/** The settings one lane reads: with both subscriptions in use a pick counts on the side its model belongs to, and the other
 *  side takes its own model for everything. */
export function sideConfig(cfg: TeamModelConfig, side: "abo" | "codex"): TeamModelConfig {
  if (!cfg.pairModel) return cfg;
  return { defaultModel: side === "codex" ? cfg.pairModel : cfg.defaultModel, stepModels: picksForSource(cfg.stepModels, side) };
}

/** A Gemini API id (the pickers' `gemini-*-latest` aliases, a legacy pinned version). */
function isGeminiApiModel(model: string): boolean {
  return model.startsWith("gemini-") && !isGeminiCliModel(model);
}

/** The pro tier on the default model's provider. */
export function proDefault(defaultModel: string): string {
  if (isGeminiCliModel(defaultModel)) return "gemini-cli-pro-latest";
  if (isGeminiApiModel(defaultModel)) return "gemini-pro-latest";
  return defaultModel;
}

/** The flash tier on the default model's provider. */
export function flashDefault(defaultModel: string): string {
  if (isGeminiCliModel(defaultModel)) return "gemini-cli-flash-latest";
  if (isGeminiApiModel(defaultModel)) return "gemini-flash-latest";
  return defaultModel;
}

/** A Gemini pro id on the Abo or the API (a retired Abo id read as its upgrade). */
function isGeminiPro(model: string): boolean {
  return (isGeminiCliModel(model) || isGeminiApiModel(model)) && /-pro(-|$)/.test(LEGACY_MODEL_ALIASES[model] ?? model);
}

/** The model one task runs on: flash → the `topic_scan` pick, pro → the role family's pick,
 *  each falling back to the tier on the default model's provider. With `allFlash`
 *  (TEAM_ALL_FLASH) every tier takes the flash path, and a pro „Themen-Scan“ pick moves to its
 *  provider's flash, so no role resolves to a pro id (Muse and other foreign providers run as
 *  picked) — [P9g] except a role of `proRoles` (TEAM_PRO_ROLES), which resolves as with `allFlash`
 *  off. With a concrete `aboFlash` (TEAM_ABO_FLASH_MODEL), a flash task that lands on the
 *  Abo's floating flash runs that id ("latest" returns exactly what it did before the constant).
 *  [owner, 2026-11-06] A role's own Settings pick (`team-role-picks.ts › teamRoleStepKey`: Flash,
 *  Argon or a catalogue pick) comes first, for every task of the role at either tier; without one,
 *  all of the above.
 *  [owner, 2026-11-19] Whatever that resolves to runs at the level the account set: the role's own
 *  (`src/lib/llm/step-models.ts › stepEffortKey` of its `team:<role>` key), else the model's general
 *  one; no level set returns the id as before.
 *  [owner, 2026-11-29] A role with a default of its own (`team-role-picks.ts › TEAM_ROLE_DEFAULTS`: the tutors on
 *  Gemini 4 Neon) runs that while the account set nothing for the role — a pick replaces the model, a level
 *  the level; only on an Abo account. Pure. */
export function teamModelFor(
  role: TeamRole, tier: ModelTier, cfg: TeamModelConfig, aboFlash: TeamAboFlash = TEAM_ABO_FLASH_MODEL, allFlash: boolean = TEAM_ALL_FLASH,
  proRoles: readonly TeamRole[] = TEAM_PRO_ROLES,
): string {
  const key = teamRoleStepKey(role), model = teamTierModel(role, tier, cfg, aboFlash, allFlash, proRoles);
  // [2026-11-29] the role's own default (model AND level) while the account set neither for it
  const preset = roleDefault(role, cfg);
  if (preset && !cfg.stepModels[key] && !cfg.stepModels[stepEffortKey(key)]) return withAboEffort(model, preset.effort);
  return modelWithEffort(cfg.stepModels, key, model);
}

/** A role's default pick (`team-role-picks.ts › TEAM_ROLE_DEFAULTS`) — only where the account's team runs on the Gemini-Abo
 *  (its default model is an Abo id): no other account is ever sent to an Abo model by a default (root rule 2). */
function roleDefault(role: TeamRole, cfg: TeamModelConfig) {
  return isGeminiCliModel(cfg.defaultModel) ? TEAM_ROLE_DEFAULTS[role] : undefined;
}

/** teamModelFor before the account's level is joined. */
function teamTierModel(role: TeamRole, tier: ModelTier, cfg: TeamModelConfig, aboFlash: TeamAboFlash, allFlash: boolean, proRoles: readonly TeamRole[]): string {
  const own = cfg.stepModels[teamRoleStepKey(role)] || roleDefault(role, cfg)?.model;
  if (own) return aboFlash !== "latest" && (LEGACY_MODEL_ALIASES[own] ?? own) === geminiCliLatestFlashModel() ? aboFlashModel(aboFlash) : own;
  const flashOnly = allFlash && !proRoles.includes(role);
  if (tier === "flash" || flashOnly) {
    const pick = cfg.stepModels[FLASH_STEP_KEY] || flashDefault(cfg.defaultModel);
    const model = flashOnly && isGeminiPro(pick) ? flashDefault(pick) : pick;
    if (aboFlash === "latest") return model;
    return (LEGACY_MODEL_ALIASES[model] ?? model) === geminiCliLatestFlashModel() ? aboFlashModel(aboFlash) : model;
  }
  return cfg.stepModels[ROLE_STATIC[role].stepKey] || proDefault(cfg.defaultModel);
}

/** How long a resolved config is reused: tasks resolve their model at claim, and a slice claims
 *  many — one settings read per user per five minutes, so a pick in Settings › „KI“ reaches the next slice. */
export const TEAM_MODEL_CACHE_MS = 5 * 60_000;

const configCache = new Map<string, { at: number; cfg: TeamModelConfig }>();

/**
 * The account's team model config, cached per user for TEAM_MODEL_CACHE_MS on the drainer's
 * clock (`nowMs`). Resolved exactly like every other run of the account (own settings for a
 * `selfModels` account or an admin pin, else the global defaults).
 */
export async function teamModelConfig(userId: string, nowMs: number = Date.now()): Promise<TeamModelConfig> {
  const hit = configCache.get(userId);
  if (hit && nowMs - hit.at < TEAM_MODEL_CACHE_MS && nowMs >= hit.at) return hit.cfg;
  const [access, appConfig] = await Promise.all([
    accessForUser(userId),
    prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, stepModels: true, modelOverride: true } }),
  ]);
  const { defaultModel, stepModelsJson } = await resolveStepModels(access.selfModels, appConfig);
  const pair = await subscriptionPair(userId);
  let cfg: TeamModelConfig = { defaultModel, stepModels: parseStepModels(stepModelsJson) };
  // Only one of the two signed in: that one alone, as if he had chosen it.
  if (pair?.codex && pair.abo) cfg = { ...cfg, pairModel: pair.codex };
  else if (pair?.codex) cfg = { defaultModel: pair.codex, stepModels: picksForSource(cfg.stepModels, "codex") };
  else if (pair) cfg = { ...cfg, stepModels: picksForSource(cfg.stepModels, "abo") };
  configCache.set(userId, { at: nowMs, cfg });
  return cfg;
}

/** Forget cached configs (all, or one user's) — a suite that changes settings mid-run. */
export function forgetTeamModelConfig(userId?: string): void {
  if (userId) configCache.delete(userId);
  else configCache.clear();
}
