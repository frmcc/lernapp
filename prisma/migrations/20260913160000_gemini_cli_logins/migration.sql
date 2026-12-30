-- Gemini-Abo: more than one agy login, taking turns one module at a time.
-- Implementation: src/lib/gemini-cli-logins.ts (pool + rotation) and
-- src/lib/gemini-cli-agent.ts (failover); managed in /admin.
--
-- Additive only: one new table and one nullable column. With no login added,
-- the pool is the deployment's own login alone and dispatch is unchanged.
CREATE TABLE "GeminiCliLogin" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "email"       TEXT NOT NULL,
  -- AES-256-GCM ciphertext of a LINUX-issued agy token (src/lib/uni-crypto.ts,
  -- key domain "gemini-cli-login"). Never plaintext, never sent to a client.
  "tokenEnc"    TEXT NOT NULL,
  "enabled"     BOOLEAN NOT NULL DEFAULT true,
  "lastUsedAt"  DATETIME,
  "lastOkAt"    DATETIME,
  "lastErrorAt" DATETIME,
  "lastError"   TEXT,
  "createdAt"   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   DATETIME NOT NULL
);
CREATE UNIQUE INDEX "GeminiCliLogin_email_key" ON "GeminiCliLogin"("email");

-- The rotation's turn marker: the login the most recent module took its turn
-- on ("builtin" = the deployment's own). NULL = no turn taken yet, so the first
-- module goes to the deployment's own login.
ALTER TABLE "GlobalConfig" ADD COLUMN "cliLoginCursor" TEXT;
