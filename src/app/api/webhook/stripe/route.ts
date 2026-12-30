import { NextResponse } from "next/server";
import { headers } from "next/headers";
import Stripe from "stripe";
import { isUniqueViolation, prisma } from "@/lib/db";
import { TIER_CREDITS, AMOUNT_CENTS_TO_CREDITS, TOKENS_PER_CREDIT } from "@/lib/billing/billing";

// Only allow the placeholder key during `next build` (when routes are
// evaluated but never serve a request). At runtime a missing key must fail
// fast — not boot healthy and blow up deep inside a Stripe call.
const stripeKey =
  process.env.STRIPE_SECRET_KEY ||
  (process.env.NEXT_PHASE === "phase-production-build" ? "dummy_key_for_build" : "");

const stripe = new Stripe(stripeKey, {
  apiVersion: "2026-05-27.dahlia",
});

const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET || "";

/** Reversal arrived before the purchase it reverses — retryable, not an ack. */
class NoPurchaseToReverseError extends Error {}

/**
 * Resolve how many credits a checkout session is worth, or null when the
 * session matches no known tier. Prefers the explicit tier metadata set by
 * /api/checkout; falls back to the exact amount+currency mapping for legacy
 * sessions (pre-metadata). There is deliberately NO proportional fallback:
 * "amount in smallest currency unit = credits" minted orders of magnitude too
 * much for low-unit currencies (HUF fillér, IDR sen) and let any session with
 * a client_reference_id (e.g. a Payment Link) buy unpriced credits — S7.
 */
function creditsForSession(session: Stripe.Checkout.Session): number | null {
  const tier = session.metadata?.tier;
  if (tier && TIER_CREDITS[tier] !== undefined) {
    return TIER_CREDITS[tier];
  }
  const amountTotal = session.amount_total ?? 0;
  const currency = (session.currency ?? "").toLowerCase();
  if ((currency === "eur" || currency === "usd") && AMOUNT_CENTS_TO_CREDITS[amountTotal] !== undefined) {
    return AMOUNT_CENTS_TO_CREDITS[amountTotal];
  }
  return null;
}

/**
 * Credit the user exactly once per checkout session.
 *
 * Idempotency: the StripeEvent row is keyed on the SESSION id (cs_...) and
 * created in the same transaction as the balance increment — a Stripe retry
 * (or a duplicate event type for the same session) hits the unique constraint
 * and is acknowledged without crediting again. Previously every retry
 * credited the full amount again.
 */
async function creditUserOnce(session: Stripe.Checkout.Session, eventType: string): Promise<"credited" | "duplicate" | "unprocessable"> {
  // Our checkout flow only ever creates one-time `payment` sessions. An
  // authentic event for any other mode (subscription/setup) is not something
  // this handler knows how to credit — ack it rather than retry forever.
  if (session.mode && session.mode !== "payment") {
    console.warn(`[STRIPE WEBHOOK] Session ${session.id} has unsupported mode "${session.mode}" — acking as unprocessable.`);
    return "unprocessable";
  }

  const userId = session.client_reference_id;
  if (!userId) {
    // Authentic Stripe event, but nothing we can act on (e.g. a session
    // created outside our checkout flow). Retrying will never make a
    // client_reference_id appear, so this is unprocessable — not transient.
    console.warn(`[STRIPE WEBHOOK] Session ${session.id} has no client_reference_id — nothing to credit, acking.`);
    return "unprocessable";
  }

  const credits = creditsForSession(session);
  if (credits === null) {
    // A real payment we can't price. Ack it (retrying never changes the
    // amount) but scream — the operator must credit manually in the database.
    console.error(
      `[STRIPE WEBHOOK] ALERT: paid session ${session.id} (${session.amount_total} ${session.currency}, user ${userId}) matches no tier — NOT credited, manual action required.`
    );
    return "unprocessable";
  }
  const tokensToAdd = credits * TOKENS_PER_CREDIT;
  if (tokensToAdd <= 0) {
    // Guard intent preserved: never credit a non-positive amount. But a
    // 0-credit session is structurally unprocessable, so ack it (200) rather
    // than triggering Stripe's ~3-day retry storm on an event we'll never act on.
    console.warn(`[STRIPE WEBHOOK] Refusing to credit non-positive amount (${tokensToAdd}) for session ${session.id} — acking as unprocessable.`);
    return "unprocessable";
  }

  try {
    await prisma.$transaction([
      prisma.stripeEvent.create({ data: { id: session.id, type: eventType } }),
      prisma.user.update({
        where: { id: userId },
        data: { tokenBalance: { increment: tokensToAdd } },
      }),
      // Revenue ledger for the admin panel — same transaction, same
      // idempotency (sessionId is unique, so retries can't double-insert).
      prisma.creditPurchase.create({
        data: {
          userId,
          sessionId: session.id,
          tier: session.metadata?.tier ?? null,
          credits,
          amountCents: session.amount_total ?? 0,
          currency: session.currency ?? "eur",
          // PaymentIntent id — the key a later refund/dispute webhook uses to
          // find this grant and claw the credits back.
          paymentIntent:
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : session.payment_intent?.id ?? null,
        },
      }),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) {
      console.log(`[STRIPE WEBHOOK] Session ${session.id} already processed — skipping.`);
      return "duplicate";
    }
    throw err;
  }

  console.log(`[STRIPE WEBHOOK] Credited user ${userId} with ${credits} credits (${tokensToAdd} tokens) for session ${session.id}.`);
  return "credited";
}

/**
 * Claw back granted credits when a purchase is refunded or charged back.
 *
 * Delta-based and idempotent: CreditPurchase.reversedTokens records how much has
 * already been clawed back, so partial refunds, repeated refund events, and a
 * refund-then-dispute sequence can never double-deduct. The user's balance is
 * floored at 0 (they may already have spent the credits — post-paid billing).
 * Replay-guarded on the Stripe event id.
 */
async function reverseCredits(
  event: Stripe.Event,
  paymentIntent: string | null,
  reversalFraction: number
): Promise<void> {
  if (!paymentIntent) {
    console.warn(`[STRIPE WEBHOOK] ${event.type} ${event.id} has no payment_intent — nothing to reverse.`);
    return;
  }
  try {
    await prisma.$transaction(async (tx) => {
      // Replay guard: a duplicate delivery of the same event hits the unique PK.
      await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });

      const purchase = await tx.creditPurchase.findFirst({ where: { paymentIntent } });
      if (!purchase) {
        // Do NOT ack: the purchase's checkout event may simply not have been
        // processed yet (it 500s on transient DB errors and Stripe retries it
        // for hours — an operator refund can easily land in that window).
        // Throwing rolls back the replay-guard row and 500s this event too, so
        // Stripe redelivers it until the credit exists to claw back. A refund
        // for a payment that never maps to a purchase exhausts Stripe's ~3-day
        // retry schedule and is dropped — visible in the logs each attempt.
        throw new NoPurchaseToReverseError(
          `No CreditPurchase for payment_intent ${paymentIntent} yet — NOT acking ${event.type} ${event.id} so Stripe retries after the credit lands.`
        );
      }

      const fraction = Math.min(1, Math.max(0, reversalFraction));
      const targetReversed = Math.round(purchase.credits * TOKENS_PER_CREDIT * fraction);
      const delta = targetReversed - purchase.reversedTokens;
      if (delta <= 0) return; // already reversed at least this much

      const user = await tx.user.findUnique({ where: { id: purchase.userId }, select: { tokenBalance: true } });
      const newBalance = Math.max(0, (user?.tokenBalance ?? 0) - delta);
      await tx.user.update({ where: { id: purchase.userId }, data: { tokenBalance: newBalance } });
      await tx.creditPurchase.update({ where: { id: purchase.id }, data: { reversedTokens: targetReversed } });
      console.log(`[STRIPE WEBHOOK] Reversed ${delta} tokens (${event.type}) from user ${purchase.userId} for purchase ${purchase.id}.`);
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      console.log(`[STRIPE WEBHOOK] Reversal event ${event.id} already processed — skipping.`);
      return;
    }
    throw err;
  }
}

export async function POST(req: Request) {
  const body = await req.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  if (!stripeKey) {
    console.error("[STRIPE WEBHOOK] STRIPE_SECRET_KEY is not configured.");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }
  if (!endpointSecret) {
    console.error("[STRIPE WEBHOOK] STRIPE_WEBHOOK_SECRET is not configured.");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, endpointSecret);
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error(`Webhook signature verification failed: ${error.message}`);
    return NextResponse.json({ error: "Webhook Error" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        // Async payment methods complete with payment_status "unpaid" — the
        // money arrives (or doesn't) later via async_payment_succeeded/failed.
        // Crediting here would pay out on a payment that may never settle.
        if (session.payment_status !== "paid") {
          console.log(`[STRIPE WEBHOOK] Session ${session.id} completed but not paid yet (${session.payment_status}) — waiting for async payment event.`);
          break;
        }
        await creditUserOnce(session, event.type);
        break;
      }
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        await creditUserOnce(session, event.type);
        break;
      }
      case "charge.refunded": {
        // Partial or full refund — claw back proportional to the cumulative
        // amount refunded (delta-based, so repeated events don't over-deduct).
        const charge = event.data.object as Stripe.Charge;
        const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id ?? null;
        const fraction = charge.amount > 0 ? (charge.amount_refunded ?? 0) / charge.amount : 1;
        await reverseCredits(event, pi, fraction);
        break;
      }
      case "charge.dispute.created": {
        // A chargeback pulls the whole payment — claw back the full grant.
        const dispute = event.data.object as Stripe.Dispute;
        const pi = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id ?? null;
        await reverseCredits(event, pi, 1);
        break;
      }
      default:
        break;
    }
  } catch (err) {
    console.error(`[STRIPE WEBHOOK] Failed to process ${event.type}:`, err);
    // 500 ⇒ Stripe retries with backoff. Returning 200 here (as before) made
    // a transient DB error eat the customer's payment permanently.
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
