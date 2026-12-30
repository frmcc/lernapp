-- Additive only: the paid Gemini API key the owner enters in Settings (src/lib/llm/gemini-api-key.ts), sealed at rest.
-- One new nullable column. A revision without it reads the key from the environment as before.
ALTER TABLE "GlobalConfig" ADD COLUMN "geminiApiKeyEnc" TEXT;
