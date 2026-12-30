// What one generated module costs (CREDITS_PER_MODULE) and the gate that refuses a run
// nobody can pay for (assertCanAffordModule). Server only.
import { prisma } from "@/lib/db";
import { billingWaivedForUser } from "@/lib/access/access";
import { TOKENS_PER_CREDIT } from "./billing";
import { InsufficientCreditsError } from "./metering";

/**
 * What ONE generated module actually costs, and the gate that refuses a run
 * nobody can pay for.
 *
 * SERVER ONLY. It reads the ledger and the access resolver, so it must never be
 * imported from a client component. The constant lives here, next to the gate
 * that uses it (src/lib/billing/billing.ts is not client-reachable either).
 *
 * ── The number is MEASURED, not copied ────────────────────────────────────
 * It used to be 40, mirrored from the credit shop's display divisor
 * (the client's own src/lib/billing/credit-packs.ts › CREDITS_PER_MODULE) — a marketing constant, never a cost.
 * The app's own TokenUsageLog says otherwise. Every complete default-shape
 * generation on the metered API (backend "official"; the five calls Blueprint ·
 * Quiz 1 · Tutor Prompt (Quiz) · Tutor Prompt (Assessment) · Podcast Prompts,
 * creditsDeducted / TOKENS_PER_CREDIT):
 *
 *     2026-07-31 15:2x  gemini-flash-latest   81.9 credits
 *     2026-07-29 18:5x  gemini-flash-latest   89.6 credits
 *     2026-07-25 20:0x  gemini-3.5-flash      98.0 credits
 *
 * and the optional shapes only add to that: the same run plus the NotebookLM
 * brief cost 99.5, and one with `generators5` + `ledgerStep` cost 121.7.
 * Subscription-served runs (backend "gemini-cli") deduct nothing
 * and are irrelevant here — a billed account never reaches those providers.
 *
 * ── Why 80 and not the average ────────────────────────────────────────────
 * The gate exists to stop a run that CANNOT finish, not to price the product.
 * The cheapest complete run ever measured is 81.9 credits, so an account below
 * 80 provably cannot pay for one module and is better told so before the first
 * metered call than billed for a blueprint and then walled at step 3 with
 * nothing saved and nothing refunded. An account above 80 might well finish
 * — the mid-run assertCredits checks stay exactly where they are for the rest.
 * Anything higher would start refusing accounts that could genuinely have
 * finished the cheap end of the range, which is the one thing this must not do.
 */
export const CREDITS_PER_MODULE = 80;

/** `tokenBalance` is denominated in micro-dollars, hence × TOKENS_PER_CREDIT. */
export const MODULE_COST_TOKENS = CREDITS_PER_MODULE * TOKENS_PER_CREDIT;

/**
 * Can this account pay for `modules` whole modules?
 *
 * PLAN-AWARE, not a raw balance read: a `personal` account is never deducted
 * (plans.ts), so its balance can sit at or below zero forever and a bare
 * comparison would lock it out of its own app permanently.
 *
 * `modules` is what a topic split needs: admitting one upload on ONE module's
 * cost and then starting three is the same wall in a worse place.
 */
export async function canAffordModules(userId: string, modules = 1): Promise<boolean> {
  if (await billingWaivedForUser(userId)) return true;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tokenBalance: true } });
  return !!user && user.tokenBalance >= MODULE_COST_TOKENS * modules;
}

/**
 * The gate itself. Throws the InsufficientCreditsError both pipelines already
 * map to the credits modal (a 402 at the route door, an `insufficient_credits`
 * event mid-stream), so callers need no new error handling.
 */
export async function assertCanAffordModule(userId: string): Promise<void> {
  if (!(await canAffordModules(userId, 1))) throw new InsufficientCreditsError();
}
