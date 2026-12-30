-- Gemini-Abo catalogue picks: the lines of Antigravity's model list (`agy models`) the owner
-- switched on in /admin, offered in every Abo picker without a deploy
-- (src/lib/llm/gemini-cli-exact.ts). JSON [{ "id", "label" }]; empty = the three floating ids only.
ALTER TABLE "GlobalConfig" ADD COLUMN "aboModels" TEXT NOT NULL DEFAULT '[]';
