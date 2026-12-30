-- Additive only: the deployment's own Gemini-Abo login (GEMINI_CLI_OAUTH_CREDS) can be
-- removed in /admin like a stored login (src/lib/llm/gemini-cli-logins.ts). While the
-- flag is set it is in no pool; its reservation (builtinLoginUserId) stays for a restore.
-- Default false, so every deployment keeps its server login exactly as before.
ALTER TABLE "GlobalConfig" ADD COLUMN "builtinLoginRemoved" BOOLEAN NOT NULL DEFAULT false;
