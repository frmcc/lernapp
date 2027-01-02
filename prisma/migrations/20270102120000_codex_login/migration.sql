-- Additive only: the ChatGPT subscription as an AI source (Settings › „KI“; docs/llm-providers.md §1.5).
-- Five empty columns on the one GlobalConfig row: the sealed Codex sign-in, which sign-in it is, and what Settings shows.
ALTER TABLE "GlobalConfig" ADD COLUMN "codexAuthEnc" TEXT;
ALTER TABLE "GlobalConfig" ADD COLUMN "codexLoginId" TEXT;
ALTER TABLE "GlobalConfig" ADD COLUMN "codexEmail" TEXT;
ALTER TABLE "GlobalConfig" ADD COLUMN "codexPlan" TEXT;
ALTER TABLE "GlobalConfig" ADD COLUMN "codexError" TEXT;
