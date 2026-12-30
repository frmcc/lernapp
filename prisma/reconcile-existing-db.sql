-- Idempotent reconcile for a production Turso DB that drifted because
-- `prisma db push` in deploy.sh silently fails against a libsql:// URL
-- (P1012: "the URL must start with file:"), so schema changes never reached it.
--
-- These are the columns schema.prisma has but the live DB was missing
-- (verified 2026-07-09): the comprehension
-- feature and the optimistic-lock `version` counter. All additive and safe —
-- the comprehension columns are nullable and version carries a default.
--
-- SQLite has no "ADD COLUMN IF NOT EXISTS", so run with a client that ignores
-- "duplicate column" errors (scripts/reconcile-existing-db.mjs does exactly that).

ALTER TABLE "SRSItem" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionScore" REAL;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionPassed" BOOLEAN;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionAt" DATETIME;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionFeedback" TEXT;
ALTER TABLE "SRSItem" ADD COLUMN "comprehensionQuizText" TEXT;

-- Billing: revenue ledger (admin panel) + per-model usage auditing.
CREATE TABLE IF NOT EXISTS "CreditPurchase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tier" TEXT,
    "credits" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'eur',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CreditPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CreditPurchase_sessionId_key" ON "CreditPurchase"("sessionId");
CREATE INDEX IF NOT EXISTS "CreditPurchase_userId_idx" ON "CreditPurchase"("userId");
CREATE INDEX IF NOT EXISTS "CreditPurchase_createdAt_idx" ON "CreditPurchase"("createdAt");
ALTER TABLE "TokenUsageLog" ADD COLUMN "model" TEXT;
CREATE INDEX IF NOT EXISTS "TokenUsageLog_createdAt_idx" ON "TokenUsageLog"("createdAt");
CREATE INDEX IF NOT EXISTS "TokenUsageLog_userId_createdAt_idx" ON "TokenUsageLog"("userId", "createdAt");

-- User-selectable AI model (defensive — the code reads AppConfig.aiModel on
-- every grade; safe no-op if the live DB already has it).
ALTER TABLE "AppConfig" ADD COLUMN "aiModel" TEXT NOT NULL DEFAULT 'gemini-3.5-flash';

-- Calendar-token rotation (M1): revocable read-only feed tokens.
ALTER TABLE "AppConfig" ADD COLUMN "calendarTokenVersion" INTEGER NOT NULL DEFAULT 0;

-- Stripe refund/chargeback clawback (L7): the webhook reads/writes these.
ALTER TABLE "CreditPurchase" ADD COLUMN "paymentIntent" TEXT;
ALTER TABLE "CreditPurchase" ADD COLUMN "reversedTokens" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "CreditPurchase_paymentIntent_idx" ON "CreditPurchase"("paymentIntent");

-- AI Studio wrapper (VIP-only; WRAPPER_ALLOWED_EMAILS). Additive per-user
-- routing settings; non-VIP users never read them. Applied 2026-07-11.
ALTER TABLE "AppConfig" ADD COLUMN "wrapperMode" TEXT NOT NULL DEFAULT 'all';
ALTER TABLE "AppConfig" ADD COLUMN "fileTransport" TEXT NOT NULL DEFAULT 'inline';

-- Per-module wrapper on/off: JSON map { "<module>": true }. Replaces the global
-- 3-way wrapperMode (kept for migration safety). VIP-gated; the native File API
-- upload still runs on any fallback, so fallback works regardless. 2026-07-12.
ALTER TABLE "AppConfig" ADD COLUMN "wrapperModules" TEXT NOT NULL DEFAULT '{}';
-- Per-step model overrides (VIP-only). Additive. 2026-07-12.
ALTER TABLE "AppConfig" ADD COLUMN "stepModels" TEXT NOT NULL DEFAULT '{}';
-- Home-screen icon choice: glass (default) or pink. Additive. 2026-07-12.
ALTER TABLE "AppConfig" ADD COLUMN "logo" TEXT NOT NULL DEFAULT 'glass';

-- Admin per-user model pin (/admin) + owner-managed global non-VIP model
-- defaults (GlobalConfig singleton). Additive. 2026-07-12.
ALTER TABLE "AppConfig" ADD COLUMN "modelOverride" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS "GlobalConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nonVipAiModel" TEXT NOT NULL DEFAULT 'gemini-3.5-flash',
    "nonVipStepModels" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Seed the singleton so getGlobalConfig()'s upsert never hits its (non-atomic)
-- create branch on the pipeline hot path — the row exists from deploy onward, so
-- every non-VIP run is a pure read. No-op if it already exists.
INSERT OR IGNORE INTO "GlobalConfig" ("id", "nonVipAiModel", "nonVipStepModels", "updatedAt")
VALUES ('global', 'gemini-3.5-flash', '{}', CURRENT_TIMESTAMP);

-- Assessment-phase tutor prompt (post-grading), split from the quiz-phase prompt.
-- Additive; NULL on old items (chat route falls back to the quiz prompt). 2026-07-12.
ALTER TABLE "SRSItem" ADD COLUMN "tutorPromptAssessmentContent" TEXT;

-- Admin wrapper/NotebookLM grants + per-call backend cost split + study profile.
-- Previously applied only by one-off scripts (migrate-study-profile.mjs,
-- migrate-admin-flags.mjs); folded into the reconcile path 2026-07-29 so fresh
-- DBs built via deploy.sh get them too.
ALTER TABLE "AppConfig" ADD COLUMN "studyProfile" TEXT NOT NULL DEFAULT 'universal';
ALTER TABLE "AppConfig" ADD COLUMN "wrapperOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppConfig" ADD COLUMN "notebookLmOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TokenUsageLog" ADD COLUMN "backend" TEXT;
