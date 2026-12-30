/**
 * Billing status per account. That is ALL `User.plan` means now.
 *
 * It used to be a three-tier system (standard / vip / personal) where the tier
 * also decided which FEATURES you got. That was the wrong shape: the tiers were
 * invented for one family, and every real decision — "give this person
 * chemistry mode", "put that one on the psychology prompts" — is per person,
 * not per tier. Features are now explicit per-user grants (the AppConfig
 * `*Override` columns; the owner's: src/lib/access/owner-setup.ts), resolved in src/lib/access/access.ts.
 *
 * Migration 20260731170000 froze each tier's grants into those columns before
 * this file stopped reading them, so nobody lost access; `vip` collapsed into
 * `standard` because it was always billed.
 *
 * Safe to import from client components: plain data, no server imports.
 */

export type PlanId = "standard" | "personal";

/** `personal` = usage is metered in the ledger (so the cost view stays honest)
 *  but never deducted, and out-of-credits checks pass. */
export const BILLED: Record<PlanId, boolean> = {
  standard: true,
  personal: false,
};

/** Anything unknown (old `vip` rows, bad input) is billed — fail closed. */
export function normalizePlan(plan: string | null | undefined): PlanId {
  return plan === "personal" ? "personal" : "standard";
}
