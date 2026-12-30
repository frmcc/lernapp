// Credit shop packs as the client shows them (ids = /api/checkout tiers) and the per-module credit estimate.

/**
 * Credit shop packs — ids match the /api/checkout tiers; prices are display-only
 * (Stripe holds the real amounts). Value lines translate credits into study work.
 */
export const CREDIT_PACKS = [
  { id: "tier1", credits: 500, price: "4.99", bonus: null, popular: false },
  { id: "tier2", credits: 1100, price: "9.99", bonus: "+10%", popular: false },
  { id: "tier3", credits: 2400, price: "19.99", bonus: "+20%", popular: true },
  { id: "tier4", credits: 6500, price: "49.99", bonus: "+30%", popular: false },
] as const;
export type CreditTierId = (typeof CREDIT_PACKS)[number]["id"];

export const PACK_VALUE_LINES: Record<CreditTierId, { en: string; de: string }> = {
  tier1: { en: "≈ 9 lectures generated & graded", de: "≈ 9 Vorlesungen generiert & bewertet" },
  tier2: { en: "≈ 21 lectures — a light semester", de: "≈ 21 Vorlesungen — ein leichtes Semester" },
  tier3: { en: "≈ 47 lectures — a full semester", de: "≈ 47 Vorlesungen — ein volles Semester" },
  tier4: { en: "≈ 127 lectures — the whole year", de: "≈ 127 Vorlesungen — das ganze Jahr" },
};

/** ≈ credits for one generated module — used for "enough for N modules" estimates.
 *
 *  MIRRORS `CREDITS_PER_MODULE` in `src/lib/billing/module-credits.ts`, which is
 *  server-only and must NOT be imported here (it reads the ledger and the
 *  access resolver). That module has the measurement this number comes from:
 *  the cheapest complete generation run ever recorded in TokenUsageLog is 81.9
 *  credits, so 80 is the floor the entry gate admits on.
 *
 *  It said 40 until 2026-09-10, and the two numbers disagreeing is not a
 *  cosmetic drift: a billed account holding 40–79 credits was told "≈ 1 Modul"
 *  here and then turned away by the gate with a 402 the moment it uploaded.
 *  Whatever this number becomes, it moves WITH the server's — that is the whole
 *  contract, and there is no import that can enforce it. */
export const CREDITS_PER_MODULE = 80;
