-- M1: rotatable read-only calendar-feed token. Bumping calendarTokenVersion
-- invalidates previously-shared feed URLs (token is signed over
-- "<userId>:<version>"; version 0 keeps the legacy userId-only signature).
ALTER TABLE "AppConfig" ADD COLUMN "calendarTokenVersion" INTEGER NOT NULL DEFAULT 0;

-- L7: Stripe refund / chargeback clawback. paymentIntent is the key a
-- charge.refunded / charge.dispute.created webhook uses to find the grant;
-- reversedTokens tracks cumulative clawback so partial/repeated events can't
-- double-deduct.
ALTER TABLE "CreditPurchase" ADD COLUMN "paymentIntent" TEXT;
ALTER TABLE "CreditPurchase" ADD COLUMN "reversedTokens" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "CreditPurchase_paymentIntent_idx" ON "CreditPurchase"("paymentIntent");
