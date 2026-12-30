// Gemini-Abo stand-ins: a login whose Flash quota is out runs its Flash calls on Gemini 4 Argon at the lowest thinking
// level until Flash's reset — and one whose Argon quota is out runs its Argon calls on Flash. Applied by
// resolveGeminiCliSpec (gemini-cli-catalogue.ts), fed by geminiCliSpawn (gemini-cli-agent.ts). Suite: cliargon.
/**
 * [owner, 2026-11-06] „If 3.8 Flash runs out of usage limit … it should automatically switch to Gemini 4 Argon in
 * lowest thinking mode.“ The same day Argon became a pick of its own (`gemini-cli-argon-latest`, a team role's
 * Settings pick), and its quota is small — so the switch runs both ways: Flash out → Argon, Argon out → Flash. Google
 * meters the Abo per model (`gemini-cli-quota.ts` reads one line per model and window), so a
 * login out of one may still serve the other. agy's quota text names no model („Individual quota reached. … Resets in
 * 2h3m18s“), so the CALL decides: the tier of the base that answered a quota-out text (`gemini-cli-quota-text.ts ›
 * QUOTA_OUT_WORDS`; a rate limit alone is not out).
 *
 * Per login (`gemini-cli-catalogue.ts › loginKey`) and tier, on this instance:
 *  - Out: until the reset its text names (`gemini-cli-logins.ts › loginQuotaBenchUntil`, the login bench's one reader),
 *    else QUOTA_REPROBE_MS; an Argon agy refuses as a model (not recognised, CANCELED: listed ≠ servable) sits out
 *    STANDIN_RETRY_MS (a refused Flash keeps the ladder). Meanwhile every call of that tier on the login resolves to
 *    the other at once — no refused handshake first. Past it, the tier is tried again by itself.
 *  - The stand-in failing: the same rules mark ITS tier out. Any other failure (an empty reply, a 500) benches
 *    nothing: the call fails as itself and its retry meets the stand-in again. Both out: calls run as without this file.
 *  - Both out at once: the call fails with `bothOutText`, which names the SOONER reset first, so the login bench and
 *    the team queue (`src/lib/concepts/concept-team-policy.ts › classifyFailure`: a quota wait) wait for whichever
 *    comes back.
 * Bases and efforts (`gemini-cli-catalogue.ts › standInBases`): Argon is the newest the login's catalogue lists, at
 * `gemini-cli-models.ts › GEMINI_CLI_ARGON_EFFORT` („low“); Flash the newest at GEMINI_CLI_EFFORT, never below the
 * team's floor.
 */
import { GEMINI_CLI_ARGON_EFFORT, GEMINI_CLI_EFFORT, type GeminiCliModelSpec } from "./gemini-cli-models";
import { loginQuotaBenchUntil } from "./gemini-cli-logins";
import { MODEL_SELECTION_REJECTED, type GeminiCliResult } from "./gemini-cli-process";
import { QUOTA_OUT_WORDS, QUOTA_REPROBE_MS, isQuotaText, resetInMs } from "./gemini-cli-quota-text";
import { GeminiCliGenerationError } from "./gemini-cli-runtime";

/** Argon's base when the login's catalogue was not read: agy 1.4.12 lists `gemini-4-argon-{low,medium,high}`. */
export const STANDIN_PINNED_BASE = "gemini-4-argon";
/** [owner, 2026-11-06] „lowest thinking mode“ — Argon's one level, as a stand-in and as a pick. */
export const STANDIN_EFFORT = GEMINI_CLI_ARGON_EFFORT;
/** How long an Argon agy refused as a model sits out before it is tried again (= the ladder's DEMOTION_MS). */
export const STANDIN_RETRY_MS = 30 * 60_000;

/** The two tiers that stand in for each other. */
export type StandInTier = "flash" | "argon";
/** What can stand in on a login: each tier's base, null where that tier has none to offer. */
export interface StandInBases { flash: string | null; argon: string | null }

const TIER_BASE_RE: Record<StandInTier, RegExp> = { flash: /^gemini-\d+(?:\.\d+)?-flash$/, argon: /^gemini-\d+(?:\.\d+)?-argon$/ };
const EFFORT: Record<StandInTier, string> = { flash: GEMINI_CLI_EFFORT, argon: GEMINI_CLI_ARGON_EFFORT };
const OTHER: Record<StandInTier, StandInTier> = { flash: "argon", argon: "flash" };
const NAME: Record<StandInTier, string> = { flash: "Flash", argon: "Argon" };
/** agy refusing the selection itself, before any conversation: that model is not servable on this login. */
const REFUSED_RE = /run ended with status "CANCELED"/i;

/** `${login key}\0${tier}` → until when that tier is out on the login, and the reset agy NAMED for it (epoch ms). */
const outs = new Map<string, { until: number; resetAt: number | null }>();
const slot = (key: string, tier: StandInTier) => `${key}\u0000${tier}`;

/** The stand-in tier of an Abo base (`gemini-3.8-flash` → flash, `gemini-4-argon` → argon), else null (pro, a pin). */
export function tierOf(base: string): StandInTier | null {
  return TIER_BASE_RE.flash.test(base) ? "flash" : TIER_BASE_RE.argon.test(base) ? "argon" : null;
}

/** An Abo Flash base (`gemini-3.8-flash`). */
export function isFlashBase(base: string): boolean {
  return tierOf(base) === "flash";
}

/** Until when `tier` is out on the login `key` (epoch ms), or null. */
export function outUntil(key: string, tier: StandInTier, now = Date.now()): number | null {
  const until = outs.get(slot(key, tier))?.until ?? 0;
  return until > now ? until : null;
}

/** The stand-in for `spec` on the login `key` now — while its tier is out and the other is not, and `bases` offers
 *  the other — else null. A stand-in's own spec never gets one. */
export function standInSpec(key: string, spec: GeminiCliModelSpec, bases: StandInBases, now = Date.now()): GeminiCliModelSpec | null {
  const tier = spec.standIn ? null : tierOf(spec.base);
  if (!tier || outUntil(key, tier, now) === null) return null;
  const other = OTHER[tier];
  const base = bases[other];
  if (!base || outUntil(key, other, now) !== null) return null;
  return { base, effort: EFFORT[other], standIn: spec.base };
}

/** Mark `tier` out on `key` from `msg`: a quota-out text → to its reset (else QUOTA_REPROBE_MS); a refusal of an
 *  Argon (or of any stand-in, `refusal`) → STANDIN_RETRY_MS. Returns why, or null (nothing marked). */
function markOut(key: string, tier: StandInTier, msg: string, refusal: boolean, now: number): "quota" | "refused" | null {
  const why = isQuotaText(msg, QUOTA_OUT_WORDS) ? "quota" : refusal && (MODEL_SELECTION_REJECTED.test(msg) || REFUSED_RE.test(msg)) ? "refused" : null;
  if (!why) return null;
  const prev = outs.get(slot(key, tier));
  const reset = why === "quota" ? resetInMs(msg) : null;
  const until = why === "quota" ? loginQuotaBenchUntil(msg, now) ?? now + QUOTA_REPROBE_MS : now + STANDIN_RETRY_MS;
  outs.set(slot(key, tier), { until: Math.max(prev?.until ?? 0, until), resetAt: reset === null ? prev?.resetAt ?? null : now + reset });
  return why;
}

/** A call on `spec` (not a stand-in) answered `msg`: why its tier is now out (the other may serve), or null. */
export function noteModelFailure(key: string, spec: GeminiCliModelSpec, msg: string, now = Date.now()): "quota" | "refused" | null {
  const tier = spec.standIn ? null : tierOf(spec.base);
  return tier ? markOut(key, tier, msg, tier === "argon", now) : null;
}

/** The stand-in `standIn` answered `msg`: its tier out on a quota-out text or a refusal, else nothing. */
export function noteStandInFailure(key: string, standIn: GeminiCliModelSpec, msg: string, now = Date.now()): "quota" | "refused" | null {
  const tier = tierOf(standIn.base);
  return tier ? markOut(key, tier, msg, true, now) : null;
}

/** A duration as agy writes one („4d2h3m18s“, „3m5s“): what `gemini-cli-quota-text.ts › resetInMs` reads back. */
export function durationText(ms: number): string {
  let s = Math.max(1, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86_400);
  s -= d * 86_400;
  const h = Math.floor(s / 3_600);
  s -= h * 3_600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  return `${d ? `${d}d` : ""}${d || h ? `${h}h` : ""}${d || h || m ? `${m}m` : ""}${s}s`;
}

/** The failure when the stand-in's quota is out too: a quota text naming the SOONER of both resets agy named FIRST (a
 *  failover line keeps 160 characters), then the stand-in's own text — none named, none added, so the login bench and
 *  the team queue read it as they read agy's own. Never „timed out“, never a login label. */
export function bothOutText(key: string, standIn: GeminiCliModelSpec, standInMsg: string, now = Date.now()): string {
  const tier = standIn.standIn ? tierOf(standIn.standIn) : null;
  const at = tier ? outs.get(slot(key, tier))?.resetAt ?? null : null;
  const first = at !== null && at > now ? at - now : null;
  const own = resetInMs(standInMsg);
  const sooner = first === null ? own : own === null ? first : Math.min(first, own);
  const reset = sooner === null ? "" : ` — Resets in ${durationText(sooner)}`;
  return `Gemini-Abo quota out for ${standIn.standIn ?? "its model"} and its stand-in ${standIn.base}-${standIn.effort}${reset} · ${standInMsg.slice(0, 400)}`;
}

/** What a failed call's stand-in turn left: the stand-in's result, or the error the call goes on failing with and the
 *  spec that failed last (the floor and the ladder read both). */
export type StandInTurn = { res: GeminiCliResult } | { err: unknown; failed: GeminiCliModelSpec };

const textOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const clock = (ms: number | null): string => `${new Date(ms ?? Date.now()).toISOString().slice(11, 16)}Z`;

/**
 * One failed call's turn at the stand-in (`gemini-cli-agent.ts › geminiCliSpawn`, before its floor and ladder): the
 * stand-in itself failed → noted (both out: `bothOutText`); a Flash or an Argon answered a quota-out text (an Argon: or
 * a refusal) → its tier is out and `standInFor`'s spec serves the call now. A failure that is not the model's
 * (`modelFailure`: a stop, a refused prompt, a timeout) passes untouched; so does every failure while no stand-in can serve.
 */
export async function standInTurn(
  first: unknown,
  spec: GeminiCliModelSpec,
  key: string,
  who: string,
  standInFor: (spec: GeminiCliModelSpec) => GeminiCliModelSpec | null,
  run: (spec: GeminiCliModelSpec) => Promise<GeminiCliResult>,
  modelFailure: (err: unknown) => boolean,
): Promise<StandInTurn> {
  if (!modelFailure(first)) return { err: first, failed: spec };
  /** The stand-in `s` failed with `err`: its tier out on a quota (both out) or a refusal, else the call fails as itself. */
  const standInFailed = (s: GeminiCliModelSpec, err: unknown): StandInTurn | null => {
    const msg = textOf(err);
    const why = noteStandInFailure(key, s, msg);
    if (!why) return null;
    const tier = tierOf(s.base);
    console.warn(`[GeminiCLI] the stand-in ${s.base}-${s.effort} is out${who} until ${clock(tier && outUntil(key, tier))} (${why}: ${msg.slice(0, 160)}) — ${tier ? NAME[OTHER[tier]] : "its"} calls run as before`);
    return why === "quota" ? { err: new GeminiCliGenerationError(bothOutText(key, s, msg)), failed: s } : null;
  };
  if (spec.standIn) return standInFailed(spec, first) ?? { err: first, failed: spec };
  const why = noteModelFailure(key, spec, textOf(first));
  const standIn = why ? standInFor(spec) : null;
  const tier = tierOf(spec.base);
  if (!standIn || !tier) return { err: first, failed: spec };
  console.warn(`[GeminiCLI] ${spec.base} ${why === "quota" ? "quota out" : "refused"}${who} until ${clock(outUntil(key, tier))} — ${standIn.base}-${standIn.effort} stands in for its ${NAME[tier]} calls`);
  try {
    return { res: await run(standIn) };
  } catch (second) {
    if (!modelFailure(second)) return { err: second, failed: standIn };
    const out = standInFailed(standIn, second);
    if (out) return out;
    // Refused as a model: the stand-in cannot serve here, so the first answer stands, as before this file.
    return outUntil(key, OTHER[tier]) !== null ? { err: first, failed: spec } : { err: second, failed: standIn };
  }
}
