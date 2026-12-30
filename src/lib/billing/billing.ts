/**
 * Single source of truth for purchasable credit tiers.
 *
 * `tokenBalance` is denominated in micro-dollars ("tokens"): 1 credit
 * = 10,000 tokens = $0.01 of balance. Deductions bill Gemini LIST cost
 * × MARGIN (see gemini-retry.ts), so $0.01 of balance covers $0.01/MARGIN
 * of actual Gemini spend — that spread is what keeps every tier ≥20%
 * profitable net of Stripe fees, including the discounted big packs.
 * These amounts MUST match what the pricing modal advertises.
 */
export const TOKENS_PER_CREDIT = 10_000;

export const TIER_CREDITS: Record<string, number> = {
  tier1: 500, //  $4.99
  tier2: 1100, //  $9.99
  tier3: 2400, // $19.99
  tier4: 6500, // $49.99
};

/**
 * Legacy fallback when a checkout session carries no tier metadata
 * (sessions created before metadata was added): map the paid amount
 * (in cents) to its tier's credits.
 */
export const AMOUNT_CENTS_TO_CREDITS: Record<number, number> = {
  499: TIER_CREDITS.tier1,
  999: TIER_CREDITS.tier2,
  1999: TIER_CREDITS.tier3,
  4999: TIER_CREDITS.tier4,
};

/**
 * Manually configured credit grants, applied once per account.
 *
 * `SIGNUP_CREDIT_GRANTS` is a comma-separated list of `email:credits` pairs,
 * e.g. `SIGNUP_CREDIT_GRANTS="friend@gmail.com:2000"`. The grant is applied
 * when the account is created AND re-checked on every sign-in, so it also
 * reaches accounts that existed before the grant was configured.
 *
 * Idempotency: each applied grant writes a `TokenUsageLog` row with action
 * `manual_grant:{credits}` (creditsDeducted is negative — it's a credit).
 * The row is checked before applying, so a grant lands exactly once even
 * across repeated sign-ins.
 */
export async function applyConfiguredCreditGrant(userId: string, email: string | null | undefined): Promise<void> {
  const csv = process.env.SIGNUP_CREDIT_GRANTS;
  if (!csv || !email) return;

  // Separator-tolerant (`,`, `;` — and `|` for tooling that rewrites commas).
  // NOTE: deploy-gcp.sh passes env vars with gcloud's `^|^` delimiter, so
  // comma-separated values survive deployment as-is; keep commas in .env.
  const normalized = email.trim().toLowerCase();
  const entry = csv
    .split(/[,|;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .find((s) => s.toLowerCase().startsWith(`${normalized}:`));
  if (!entry) return;

  const credits = parseInt(entry.slice(entry.lastIndexOf(":") + 1), 10);
  if (!Number.isFinite(credits) || credits <= 0) return;

  const { isUniqueViolation, prisma } = await import("@/lib/db");
  const action = `manual_grant:${credits}`;

  // Fast path + legacy compat: grants applied before the deterministic-id
  // scheme below have cuid ids but the same action string.
  const alreadyGranted = await prisma.tokenUsageLog.findFirst({
    where: { userId, action },
    select: { id: true },
  });
  if (alreadyGranted) return;

  // Race-proof exactly-once: two concurrent sign-ins can both pass the
  // findFirst above (no unique constraint on userId+action — and there can't
  // be one, metered rows repeat actions). The DETERMINISTIC id makes the
  // primary key the idempotency guard: the loser's create hits P2002 and the
  // whole batch (including the increment) rolls back — the StripeEvent
  // pattern. NOTE: creditsDeducted is in micro-dollar tokens like every other
  // ledger row (it used to store user-facing credits, corrupting the admin
  // panel's unit assumptions); the admin view parses grant amounts from the
  // action string, which both old and new rows encode identically.
  try {
    await prisma.$transaction([
      prisma.tokenUsageLog.create({
        data: {
          id: `grant_${userId}_${credits}`,
          userId,
          action,
          inputTokens: 0,
          outputTokens: 0,
          creditsDeducted: -credits * TOKENS_PER_CREDIT,
        },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { tokenBalance: { increment: credits * TOKENS_PER_CREDIT } },
      }),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) return; // concurrent sign-in won the race
    throw err;
  }
  console.log(`[billing] Applied configured grant of ${credits} credits to ${normalized}.`);
}
