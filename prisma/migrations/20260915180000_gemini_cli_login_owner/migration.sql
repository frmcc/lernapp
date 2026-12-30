-- Gemini-Abo logins per app account (src/lib/gemini-cli-logins.ts): a login can
-- be RESERVED for one web-app account, and an account that owns logins rotates
-- over those alone — nothing shared, so two people on two app accounts never
-- land on each other's subscription. Null keeps today's meaning: shared.
--
-- Additive only: three nullable columns and one index. Every existing login
-- stays shared; every account without its own logins behaves exactly as before.
ALTER TABLE "GeminiCliLogin" ADD COLUMN "ownerUserId" TEXT REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "GeminiCliLogin_ownerUserId_idx" ON "GeminiCliLogin"("ownerUserId");

-- The deployment's own login (GEMINI_CLI_OAUTH_CREDS) reserved for one account.
ALTER TABLE "GlobalConfig" ADD COLUMN "builtinLoginUserId" TEXT;

-- The turn marker of an account that rotates over its own logins; the shared
-- pool keeps GlobalConfig.cliLoginCursor.
ALTER TABLE "AppConfig" ADD COLUMN "cliLoginCursor" TEXT;
