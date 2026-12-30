// Credit metering: the price table (MODEL_PRICING — Gemini and Muse; every selectable model must be in it), MARGIN,
// the ledger writes deductCredits / refundCredits / deductFlatCredits and the assertCredits gate. Server only.
import { prisma } from "@/lib/db";
import { billingWaivedForUser } from "@/lib/access/access";

// ---------------------------------------------------------------------------
// Credit metering (SaaS-only) — atomic ledger write + balance decrement.
// Unchanged from the SaaS baseline; wrapper responses are metered exactly the
// same as official ones (the owner chose to charge credits on every call).
// ---------------------------------------------------------------------------

// 1 balance token = $0.000001 (1 micro-dollar); 1 user-facing credit = 10,000 of them.
// Rates are Gemini LIST price in $ per 1M tokens (verified 2026-07 against
// Google's pricing: 3.5 Flash $1.5/$9, 3.1 Pro $2/$12 rising to $4/$18 above
// the 200K long-context threshold). The metering price table (exported; no importer today).
export const MODEL_PRICING: Record<string, { input: number; output: number; inputLong?: number; outputLong?: number }> = {
  // Floating `-latest` aliases (src/lib/llm/gemini-models.ts) priced at their TIER's
  // current list rate. An id missing from this map bills at FALLBACK_PRICING
  // ($4/$18) — far above Flash's real $1.5/$9 — so every offered model must
  // appear here. Caveat of a floating alias: if Google moves a pricier model
  // into a tier, these rates under-bill until updated. MARGIN absorbs a small
  // drift; re-check them whenever a new generation ships.
  "gemini-flash-latest": { input: 1.5, output: 9.0 },
  "gemini-pro-latest": { input: 2.0, output: 12.0, inputLong: 4.0, outputLong: 18.0 },
  "gemini-flash-lite-latest": { input: 0.25, output: 1.5 },
  // Pinned ids kept for rows that still reference them (LEGACY_GEMINI_MODEL_IDS).
  "gemini-3.5-flash": { input: 1.5, output: 9.0 },
  "gemini-3.1-pro": { input: 2.0, output: 12.0, inputLong: 4.0, outputLong: 18.0 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.1-flash-tts-preview": { input: 0.5, output: 10.0 },
  // Muse via the Meta Model API (src/lib/llm/muse-models.ts), Contributor-tier list
  // price (Meta's pricing page, 2026-09-22; Standard would be $1.25/$4.25). Reasoning
  // tokens are billed as output. Cached input costs Meta only $0.002 but bills here at
  // the full input rate — an overcharge of cents, never an undercharge.
  "muse-spark-1.3-contributor": { input: 0.1, output: 0.2 },
};
const FALLBACK_PRICING = { input: 4.0, output: 18.0 };
/** Unknown TTS variants (TTS_MODEL is env-overridable) bill at TTS rates, not the text fallback. */
const TTS_PRICING = { input: 0.5, output: 10.0 };
/** Prompts above this size bill at a model's long-context rate (Gemini 3.1 Pro). */
export const LONG_CONTEXT_TOKENS = 200_000;

/**
 * MARGIN calibration: tier packs sell credits below the $0.01 face value
 * (tier4 nets ≈ $0.00742/credit AFTER Stripe fees ~2.9% + $0.30). For every
 * tier to clear a REAL ≥20% margin over Gemini list cost net of fees, each
 * credit may cover at most $0.01/1.65 of list-price spend.
 */
export const MARGIN = 1.65;

function creditsFor(modelName: string, inputTokens: number, outputTokens: number): number {
  const p = MODEL_PRICING[modelName] ?? (/tts/i.test(modelName) ? TTS_PRICING : FALLBACK_PRICING);
  const long = inputTokens > LONG_CONTEXT_TOKENS;
  const inRate = long && p.inputLong ? p.inputLong : p.input;
  const outRate = long && p.outputLong ? p.outputLong : p.output;
  return (inputTokens * inRate + outputTokens * outRate) * MARGIN;
}

/** Which backend served a metered call (kept on the ledger row): "official" = the
 *  Gemini API, "meta" = the Meta Model API (Muse). Both are real money out of pocket. */
export type CallBackend = "official" | "meta";

/** Post-paid metering: atomic ledger write + balance decrement. Exported for
 * streaming consumers (tutor chat) that can't run through generateContentWithRetry.
 * `backend` records who served the call so the admin panel can split real API
 * spend (official + fallback) from notional wrapper savings. */
export async function deductCredits(userId: string, stepLabel: string, inputTokens: number, outputTokens: number, modelName?: string, backend?: CallBackend): Promise<number> {
  const deducted = creditsFor(modelName || "", inputTokens, outputTokens);
  if (deducted <= 0) return 0;
  try {
    // Personal plan: meter the call (the admin cost view must stay honest —
    // these are real Gemini dollars) but never touch the balance.
    if (await billingWaivedForUser(userId)) {
      await prisma.tokenUsageLog.create({
        data: { userId, action: stepLabel, model: modelName || null, backend: backend ?? null, inputTokens, outputTokens, creditsDeducted: deducted },
      });
      return 0;
    }
    await prisma.$transaction([
      prisma.tokenUsageLog.create({
        data: { userId, action: stepLabel, model: modelName || null, backend: backend ?? null, inputTokens, outputTokens, creditsDeducted: deducted },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { tokenBalance: { decrement: deducted } },
      }),
    ]);
    return deducted;
  } catch (dbErr) {
    console.error(`[credits] FAILED to deduct ${deducted.toFixed(0)} credits for user ${userId} (${stepLabel}):`, dbErr);
    return 0;
  }
}

/**
 * Reverse a metered deduction. Used by the grading pipeline (H1): when a grade
 * loses the optimistic-lock race AFTER paying for its Gemini calls, exactly this
 * run's spend is refunded so a duplicate request is never double-charged.
 */
export async function refundCredits(userId: string, action: string, credits: number) {
  if (credits <= 0) return;
  try {
    await prisma.$transaction([
      prisma.tokenUsageLog.create({
        data: { userId, action, inputTokens: 0, outputTokens: 0, creditsDeducted: -credits },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { tokenBalance: { increment: credits } },
      }),
    ]);
  } catch (dbErr) {
    console.error(`[credits] FAILED to refund ${credits.toFixed(0)} credits for user ${userId} (${action}):`, dbErr);
  }
}

/**
 * Admission control between pipeline stages. The entry check in each route is
 * inherently TOCTOU (post-paid billing); re-checking between expensive stages
 * bounds how far a parallel-request user can drive the balance negative.
 * Throws a 402-style error the routes already map to the credits modal.
 */
export class InsufficientCreditsError extends Error {
  constructor() {
    super("Insufficient credits");
    this.name = "InsufficientCreditsError";
  }
}

export async function assertCredits(userId: string): Promise<void> {
  if (await billingWaivedForUser(userId)) return; // personal plan never hits the paywall
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tokenBalance: true } });
  if (!user || user.tokenBalance <= 0) throw new InsufficientCreditsError();
}

/**
 * Flat (non-token) metering for services billed by time/bytes instead of
 * tokens — Cloud Speech-to-Text, TTS fallback estimates, etc. These are real
 * out-of-pocket spend that never touches the wrapper, so callers tag them
 * "official" and the admin cost split buckets them as real (not "untracked").
 */
export async function deductFlatCredits(userId: string, action: string, credits: number, backend: CallBackend = "official") {
  if (credits <= 0) return;
  try {
    if (await billingWaivedForUser(userId)) {
      await prisma.tokenUsageLog.create({
        data: { userId, action, backend, inputTokens: 0, outputTokens: 0, creditsDeducted: credits },
      });
      return;
    }
    await prisma.$transaction([
      prisma.tokenUsageLog.create({
        data: { userId, action, backend, inputTokens: 0, outputTokens: 0, creditsDeducted: credits },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { tokenBalance: { decrement: credits } },
      }),
    ]);
  } catch (dbErr) {
    console.error(`[credits] FAILED to deduct ${credits.toFixed(0)} flat credits for user ${userId} (${action}):`, dbErr);
  }
}
