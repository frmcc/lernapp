// Gemini-Abo models: the pinned reasoning effort, the selectable subscription ids, and how an id maps to agy's
// base + effort. Asserts at module load that its table matches gemini-models.ts. Suites: test:cli, test:catalogue.
import { AGY_EFFORTS, exactAboSelection } from "./gemini-cli-exact";
import { SUBSCRIPTION_MODELS, SUBSCRIPTION_MODEL_UPGRADES, type SelectableModel } from "./gemini-models";

/** The reasoning ("thinking") level EVERY subscription call runs at.
 *
 *  Pinned here rather than read off the model id, because the two are answers
 *  to different questions. The id says which model the Abo should serve; the
 *  effort says how hard it may think — and on this provider that decision is
 *  already made: the call costs subscription quota, never credits, so there is
 *  no cheaper-is-better trade-off left to make. A `-low` slug saved before this
 *  pin, an id whose tier ships no effort suffix at all, and any model added
 *  later therefore all dispatch at "high" with no data migration.
 *
 *  The pin was re-examined for the tutor voice line (2026-08-26), the one
 *  caller where latency is felt live — and it HELD: on realistic voice-turn
 *  prompts, flash at "medium" was measured no faster than "high" (median
 *  8.8s vs 7.4s over three paired turns; the agy handshake dominates short
 *  calls). So there is still no trade-off, latency included, and the one-off
 *  per-call override that experiment carried was removed again rather than
 *  left as a dormant way to think less.
 *
 *  The one model shape this cannot serve is one whose catalogue has no `high`
 *  level (`gpt-oss-120b-medium` and friends). agy rejects that selection BEFORE
 *  the conversation is created — see EFFORT_UNSUPPORTED, which drops --effort
 *  for that one call rather than letting the step fall to the paid API.
 *
 *  The one exception is no model id either: the Flash stand-in (owner,
 *  2026-11-06) runs at gemini-cli-standin.ts › STANDIN_EFFORT ("low") while a
 *  login's Flash quota is out. */
export const GEMINI_CLI_EFFORT = "high";

/** [owner, 2026-11-06] Gemini 4 Argon's level, wherever it runs — picked
 *  (`gemini-cli-argon-latest`, a team role's own pick) or standing in for a
 *  Flash whose quota is out (gemini-cli-standin.ts): always its lowest, „low“
 *  (agy's Argon catalogue: low, medium, high). Its quota is small; this is a
 *  tier's pin like GEMINI_CLI_EFFORT, never read off a model id. */
export const GEMINI_CLI_ARGON_EFFORT = "low";

/** The Abo tier a model id names: flash, argon, or — anything else — pro. */
export type GeminiCliTier = "flash" | "pro" | "argon";
export function geminiCliTier(id: string): GeminiCliTier {
  return id.includes("flash") ? "flash" : id.includes("argon") ? "argon" : "pro";
}

/** Models selectable in the admin panel for the personal account.
 *
 *  FLOATING, like the API picker's `-latest` aliases — and for the same
 *  reason: a pinned entry goes stale silently. It offered `3.6 Flash` for
 *  weeks after Gemini 3.7 Flash had shipped to the subscription, and nothing
 *  anywhere said so; the account simply kept generating on the older model.
 *
 *  The difference from the API side is that Google gives agy NO alias to
 *  point at: `agy models` prints concrete ids only (verified 2026-08-26 —
 *  gemini-3.7-flash-{high,medium,low}, 3.6, 3.5, gemini-3.1-pro-{high,low},
 *  plus the non-Gemini entries). So "latest" is resolved by ASKING agy and
 *  taking the newest version in the tier — see resolveGeminiCliSpec, which
 *  runs on whichever machine owns the login (a relay resolves it itself). */
export const GEMINI_CLI_MODELS: SelectableModel[] = [
  { id: "gemini-cli-pro-latest", label: "Pro (neueste) · Gemini-Abo", labelEn: "Pro (latest) · Gemini sub" },
  { id: "gemini-cli-flash-latest", label: "Flash (neueste) · Gemini-Abo", labelEn: "Flash (latest) · Gemini sub" },
  { id: "gemini-cli-argon-latest", label: "Argon (neueste) · Gemini-Abo", labelEn: "Argon (latest) · Gemini sub" },
];

/** The alias ids above, and the pinned base each falls back to when the
 *  catalogue cannot be read (agy down, unauthenticated, output unparseable).
 *  A stale-but-working subscription model beats failing the step or — worse —
 *  quietly demoting it to the paid API. */
const FLOATING_ALIAS_FALLBACK: Record<string, string> = {
  "gemini-cli-pro-latest": "gemini-3.1-pro",
  "gemini-cli-flash-latest": "gemini-3.6-flash",
  "gemini-cli-argon-latest": "gemini-4-argon",
};

const FLOATING_LEVEL_RE = new RegExp(`^(.+-latest)-(${AGY_EFFORTS.join("|")})$`);

/** A floating alias, plain or with an account's level joined to it (`gemini-cli-flash-latest-medium`:
 *  gemini-cli-exact.ts › withAboEffort) — the alias and that level (null: none joined). */
function floatingAliasOf(model: string): { alias: string; effort: string | null } | null {
  if (model in FLOATING_ALIAS_FALLBACK) return { alias: model, effort: null };
  const m = FLOATING_LEVEL_RE.exec(model);
  return m && m[1] in FLOATING_ALIAS_FALLBACK ? { alias: m[1], effort: m[2] } : null;
}

export function isFloatingAlias(model: string): boolean {
  return floatingAliasOf(model) !== null;
}

/** Pinned ids the picker used to offer, each remapped to the floating alias
 *  that replaced it, so a saved setting keeps working — and starts following
 *  the catalogue — without a data migration. Defined in gemini-models.ts
 *  because the picker needs the same map to highlight the right entry; this is
 *  a reference to it, never a second copy. */
export const LEGACY_MODEL_ALIASES = SUBSCRIPTION_MODEL_UPGRADES;

// The Settings picker is a client component and cannot import this file (it
// pulls in prisma), so gemini-models.ts carries a copy. Drift would silently
// offer or hide a model, so assert the two agree at module load.
if (
  SUBSCRIPTION_MODELS.length !== GEMINI_CLI_MODELS.length ||
  SUBSCRIPTION_MODELS.some((m, i) =>
    m.id !== GEMINI_CLI_MODELS[i].id ||
    m.label !== GEMINI_CLI_MODELS[i].label ||
    m.labelEn !== GEMINI_CLI_MODELS[i].labelEn)
) {
  throw new Error("SUBSCRIPTION_MODELS (gemini-models.ts) is out of sync with GEMINI_CLI_MODELS");
}
// An offered id must never SAY something the dispatcher does not DO (see
// GEMINI_CLI_EFFORT): a `-low`/`-medium` entry would read like a choice while
// every call still went out at "high". An id that names no level at all — the
// floating aliases — promises nothing and is fine.
if (GEMINI_CLI_MODELS.some((m) => /-(low|medium)$/.test(m.id))) {
  throw new Error(`GEMINI_CLI_MODELS ids must not advertise an effort other than "${GEMINI_CLI_EFFORT}"`);
}
// Every offered id must be dispatchable: an alias needs a pinned fallback, and
// anything else has to carry its own concrete base.
if (GEMINI_CLI_MODELS.some((m) => m.id.endsWith("-latest") && !isFloatingAlias(m.id))) {
  throw new Error("a `-latest` id in GEMINI_CLI_MODELS needs a FLOATING_ALIAS_FALLBACK entry");
}
// An upgrade must land on something the dispatcher still knows; a typo here
// would send a stored profile to a model that does not exist.
for (const [from, to] of Object.entries(SUBSCRIPTION_MODEL_UPGRADES)) {
  if (!GEMINI_CLI_MODELS.some((m) => m.id === to)) {
    throw new Error(`SUBSCRIPTION_MODEL_UPGRADES maps ${from} to ${to}, which GEMINI_CLI_MODELS does not offer`);
  }
}

export function isGeminiCliModel(model: string | null | undefined): boolean {
  return !!model && model.startsWith("gemini-cli-");
}

/** The flash entry of the offered catalogue — how a caller asks for "the
 *  latest flash the Abo serves" without hardcoding a version (the tutor voice
 *  line's turns dispatch this). */
export function geminiCliLatestFlashModel(): string {
  return GEMINI_CLI_MODELS.find((m) => m.id.includes("flash"))?.id ?? "gemini-cli-flash-latest";
}

/** A model selection as agy understands it: a base model plus a reasoning
 *  effort. Kept as two fields because the CLI itself keeps them apart — the
 *  status bar reads "Gemini 3.6 Flash · high", and `--effort` is a separate,
 *  separately validated flag (low|medium|high). Only the base varies per
 *  selection; the effort is its tier's pin (GEMINI_CLI_EFFORT, Argon GEMINI_CLI_ARGON_EFFORT). */
export interface GeminiCliModelSpec {
  base: string;
  effort: string;
  /** Set on a stand-in only (gemini-cli-standin.ts): the base it serves for — Argon for a Flash, Flash for an
   *  Argon — while that one's quota is out on the login. */
  standIn?: string;
}

/** Split an app model id into agy's (base, effort) pair. The BASE is read off
 *  the id the way agy parses a slug itself — trim an optional literal `-effort`
 *  suffix, then the trailing low|medium|high component if there is one. The
 *  EFFORT is not read off anything: it is the tier's pin — GEMINI_CLI_EFFORT,
 *  for Argon GEMINI_CLI_ARGON_EFFORT (gemini-cli-4-argon-high → "low").
 *    gemini-cli-3.6-flash-high → { base: "gemini-3.6-flash", effort: "high" }
 *    gemini-cli-3.1-pro-low    → { base: "gemini-3.1-pro",   effort: "high" }
 *
 *  SYNC, so a floating alias resolves to its PINNED FALLBACK here — this
 *  function cannot ask agy what the newest model is. Everything that actually
 *  dispatches goes through the async resolveGeminiCliSpec instead; this one
 *  stays the honest offline answer (and what the log line names when the
 *  catalogue could not be read).
 *
 *  Both spellings stay available (see geminiCliGenerate): the split form is
 *  proven, and a rejected selection is caught AFTER auth but BEFORE the
 *  conversation is created, so probing the other costs one handshake and zero
 *  subscription quota. Should Google rename ids, the base can be pinned via env
 *  without a redeploy:
 *    GEMINI_CLI_MODEL_PRO / GEMINI_CLI_MODEL_FLASH   (base id)
 *
 *  There is deliberately NO env override for the effort any more
 *  (GEMINI_CLI_EFFORT_PRO / _FLASH, removed 2026-08-05). It was never in
 *  deploy-gcp.sh's --set-env-vars allowlist, so it could not reach prod at all,
 *  and on the two machines that DO read a .env — the dev box and the relay VM,
 *  i.e. the ones serving subscription calls at the time — a stale value was a
 *  silent way to think less than the setting promises. Its one irreplaceable
 *  use, "send no --effort at all" for a model that rejects the flag, is now
 *  handled per call and automatically (EFFORT_UNSUPPORTED in geminiCliSpawn).
 *
 *  [owner, 2026-11-19] Two ids DO carry their level — never a stored pick, always an account's own setting joined on
 *  the way here (gemini-cli-exact.ts › withAboEffort, from step-models.ts › modelWithEffort), so the pin above stays
 *  the default and what such an id says is what runs:
 *    gemini-cli-flash-latest-medium       → { base: <the pinned or newest Flash>, effort: "medium" }
 *    gemini-cli-exact-gemini-4-neon-xhigh → { base: "gemini-4-neon", effort: "xhigh" }
 *  A catalogue pick (a model of `agy models` switched on in Settings › „KI“) has no tier, env override or alias: its base is
 *  the listed id, its level the joined one, else GEMINI_CLI_EFFORT. A pinned concrete id (`gemini-cli-3.8-flash-medium`)
 *  is neither: its suffix still pins nothing. */
export function geminiCliModelSpec(model: string): GeminiCliModelSpec {
  const exact = exactAboSelection(model);
  if (exact) return { base: exact.base, effort: exact.effort || GEMINI_CLI_EFFORT };
  const id = LEGACY_MODEL_ALIASES[model] ?? model;
  const tier = geminiCliTier(id).toUpperCase();
  // A floating alias has no version of its own to strip — stripping would
  // hand agy "gemini-flash-latest", which is an API alias it has never heard
  // of. Its offline meaning is the pinned fallback.
  const floating = floatingAliasOf(id);
  const slug = floating
    ? FLOATING_ALIAS_FALLBACK[floating.alias]
    : id
        .replace(/^gemini-cli-/, "gemini-")
        .replace(/-effort$/, "")
        .replace(/-(low|medium|high)$/, "");
  return {
    base: process.env[`GEMINI_CLI_MODEL_${tier}`]?.trim() || slug,
    effort: floating?.effort ?? (tier === "ARGON" ? GEMINI_CLI_ARGON_EFFORT : GEMINI_CLI_EFFORT),
  };
}

/** The fused single-slug form of a spec: base + "-" + effort. agy accepts this
 *  shape too (it parses the trailing effort off itself); which of the two the
 *  server actually knows is the open question documented above. */
export function geminiCliSlug(model: string): string {
  const { base, effort } = geminiCliModelSpec(model);
  return effort ? `${base}-${effort}` : base;
}

/** The Gemini API model a failed/ineligible subscription call falls back to.
 *  Antigravity slugs (…-high effort variants) are NOT API model ids, so map
 *  to the same TIER's floating API alias instead — degrade billing, not
 *  quality. Also used by tutor chat, which always streams from the API.
 *  Argon has no API tier: like pro, it falls back to the API's pro (the team
 *  never falls back — its calls carry the floor, flashFloorFor). */
export function geminiCliApiFallbackModel(model: string): string {
  return model.includes("flash") ? "gemini-flash-latest" : "gemini-pro-latest";
}
