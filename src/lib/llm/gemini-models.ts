/**
 * Canonical list of selectable Gemini models.
 *
 * Client-safe on purpose (no prisma, no @google/genai import): the settings
 * picker (src/components/settings/model-options.ts › modelOptionsFor) is client code and cannot pull in
 * gemini-retry.ts, which is why this list used to be copy-pasted into five
 * files that then drifted apart. Everything imports from here now — the picker,
 * the admin panel, and both save-time allowlists.
 *
 * These ids are Google's FLOATING ALIASES, not pinned versions: the API resolves
 * `gemini-flash-latest` to the newest model in the Flash tier, so the picker
 * stops going stale every time a new generation ships (it was still offering
 * 3.5 Flash after `gemini-3.6-flash` was live). Verified against
 * `ai.models.list()` — the API exposes exactly these three `-latest` aliases and
 * accepts them verbatim at generateContent, so no API_MODEL_ALIASES entry is
 * needed (unlike `gemini-3.1-pro`, which 404s without its `-preview` suffix).
 */
/** A pickable model: the canonical id plus its label in both UI languages.
 *  `labelEn` is not optional — an English account seeing "(neueste)" is the
 *  bug this pair exists to prevent, and it was live until 2026-08-27. */
export interface SelectableModel {
  id: string;
  label: string;
  labelEn: string;
}

export const GEMINI_MODELS: SelectableModel[] = [
  { id: "gemini-flash-latest", label: "Flash (neueste)", labelEn: "Flash (latest)" },
  { id: "gemini-pro-latest", label: "Pro (neueste)", labelEn: "Pro (latest)" },
  { id: "gemini-flash-lite-latest", label: "Flash-Lite (neueste)", labelEn: "Flash-Lite (latest)" },
];

/** The label to SHOW for a pickable model. Everything that renders one goes
 *  through here — the settings picker, the per-step dropdown, and the pipeline
 *  explainer's server-built map. */
export function modelLabel(m: SelectableModel, language: string): string {
  return language === "english" ? m.labelEn : m.label;
}

/**
 * Pinned ids that are no longer OFFERED but may still sit in an existing
 * AppConfig.aiModel / stepModels (or GlobalConfig.nonVipAiModel) from before the
 * switch. They stay valid on save and stay in MODEL_PRICING, so a user who was
 * pinned to a specific version keeps working — and keeps being billed at that
 * version's real rate — until the owner repoints them. Drop an entry here only
 * once no row references it; an id that is priced but not accepted (or accepted
 * but not priced) is the failure mode worth avoiding.
 */
export const LEGACY_GEMINI_MODEL_IDS = [
  "gemini-3.5-flash",
  "gemini-3.1-pro",
  "gemini-3.1-flash-lite",
] as const;

/**
 * Subscription models (Antigravity CLI), mirrored here because the Settings
 * picker is a CLIENT component and the canonical list lives in
 * gemini-cli-agent.ts, which imports prisma. Kept in sync by the assertion in
 * that file — a mismatch fails the build there, not silently here.
 * Offered ONLY to accounts on GEMINI_SUBSCRIPTION_EMAILS; dispatch re-checks
 * server-side, so an unauthorised pick simply falls back to the paid API.
 *
 * FLOATING like the API ids above, but resolved differently: Google gives agy
 * no `-latest` alias, so the server asks `agy models` and takes the newest
 * version in the tier (gemini-cli-agent.ts, resolveGeminiCliSpec). The pinned
 * ids these replaced (`gemini-cli-3.6-flash-high`, `gemini-cli-3.1-pro-high`)
 * stay dispatchable for any profile still holding one — see
 * SUBSCRIPTION_MODEL_UPGRADES.
 */
export const SUBSCRIPTION_MODELS: SelectableModel[] = [
  { id: "gemini-cli-pro-latest", label: "Pro (neueste) · Gemini-Abo", labelEn: "Pro (latest) · Gemini sub" },
  { id: "gemini-cli-flash-latest", label: "Flash (neueste) · Gemini-Abo", labelEn: "Flash (latest) · Gemini sub" },
  { id: "gemini-cli-argon-latest", label: "Argon (neueste) · Gemini-Abo", labelEn: "Argon (latest) · Gemini sub" },
];

/**
 * Subscription ids the picker no longer offers, each mapped to the floating
 * alias that replaced it. This is the ONE copy: `gemini-cli-agent.ts` imports
 * it as its dispatch remap, and the picker uses it to highlight what will
 * actually run for a profile still holding one.
 *
 * Remapped rather than kept pinned — the opposite of LEGACY_GEMINI_MODEL_IDS
 * above, and for a reason that only holds on this provider: a pinned API id
 * stays pinned because its PRICE is the thing you'd be changing under the
 * user. A subscription call costs no credits at any version, so there is
 * nothing to protect and everything to gain from following the catalogue —
 * which is exactly how `gemini-cli-3.6-flash-high` sat there generating on 3.6
 * for weeks after 3.7 Flash shipped.
 *
 * `gemini-cli-3.6-pro-*` never existed at Google (there is no 3.6 Pro); it was
 * offered briefly before the catalogue was known, so it lands on Pro like the
 * rest instead of dispatching into nothing.
 */
export const SUBSCRIPTION_MODEL_UPGRADES: Record<string, string> = {
  "gemini-cli-3.1-pro-high": "gemini-cli-pro-latest",
  "gemini-cli-3.1-pro-low": "gemini-cli-pro-latest",
  "gemini-cli-3.6-pro-high": "gemini-cli-pro-latest",
  "gemini-cli-3.6-pro-low": "gemini-cli-pro-latest",
  "gemini-cli-3.6-flash-high": "gemini-cli-flash-latest",
  "gemini-cli-3.6-flash-medium": "gemini-cli-flash-latest",
  "gemini-cli-3.6-flash-low": "gemini-cli-flash-latest",
  "gemini-cli-3.5-flash-high": "gemini-cli-flash-latest",
  "gemini-cli-3.5-flash": "gemini-cli-flash-latest",
};

/** What a stored model id MEANS today — an upgraded subscription id, or the id
 *  itself. Safe on any value (API ids pass through untouched). */
export function canonicalModelId(id: string): string {
  return SUBSCRIPTION_MODEL_UPGRADES[id] ?? id;
}

/** Every Gemini id the save endpoints accept: currently offered + still-stored. */
export const SELECTABLE_GEMINI_MODEL_IDS: string[] = [
  ...GEMINI_MODELS.map((m) => m.id),
  ...LEGACY_GEMINI_MODEL_IDS,
];
