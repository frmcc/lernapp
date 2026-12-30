import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Stripe from "stripe";
import { TIER_CREDITS } from "@/lib/billing/billing";

// Initialize Stripe with the secret key from env. The placeholder is only
// tolerated during `next build`; at runtime a missing key must surface as a
// clear 500 (below) instead of a deep Stripe "Invalid API Key" failure.
const stripeKey =
  process.env.STRIPE_SECRET_KEY ||
  (process.env.NEXT_PHASE === "phase-production-build" ? "dummy_key_for_build" : "");

const stripe = new Stripe(stripeKey, {
  apiVersion: "2026-05-27.dahlia",
});

export async function POST(req: Request) {
  try {
    if (!stripeKey) {
      console.error("[CHECKOUT_API_ERROR] STRIPE_SECRET_KEY is not configured.");
      return NextResponse.json(
        { error: "Payment processing is not configured", message: "STRIPE_SECRET_KEY not configured" },
        { status: 500 }
      );
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { tier } = await req.json(); // e.g. "tier1", "tier2", "tier3", "tier4"

    let priceId = "";
    switch (tier) {
      case "tier1":
        priceId = process.env.STRIPE_PRICE_ID_TIER1 || "";
        break;
      case "tier2":
        priceId = process.env.STRIPE_PRICE_ID_TIER2 || "";
        break;
      case "tier3":
        priceId = process.env.STRIPE_PRICE_ID_TIER3 || "";
        break;
      case "tier4":
        priceId = process.env.STRIPE_PRICE_ID_TIER4 || "";
        break;
      default:
        return NextResponse.json({ error: "Invalid tier specified" }, { status: 400 });
    }

    if (!priceId) {
      return NextResponse.json({ error: "Price ID not configured" }, { status: 500 });
    }

    const headersList = req.headers;
    // We try to reconstruct the origin, or default to localhost if not available
    let origin = headersList.get("origin");
    if (!origin) {
        origin = process.env.NEXTAUTH_URL || "http://localhost:3000";
    }

    // Create a Stripe Checkout Session
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card", "paypal", "link"], // Let Stripe handle available methods
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      client_reference_id: session.user.id, // VERY IMPORTANT: This tells us who paid
      // The webhook credits by tier — never by trusting the paid amount alone.
      metadata: { tier, credits: String(TIER_CREDITS[tier]) },
      success_url: `${origin}/?checkout=success`,
      cancel_url: `${origin}/?checkout=cancelled`,
      customer_email: session.user.email || undefined,
    });

    return NextResponse.json({ url: checkoutSession.url });

  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error("[CHECKOUT_API_ERROR]", error);
    return NextResponse.json(
      { error: "Internal server error", message: error.message },
      { status: 500 }
    );
  }
}
