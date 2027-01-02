-- "Beide Abos" (docs/llm-providers.md §1.6): the ChatGPT model that works beside aiModel, the Google subscription's. Null = one source alone.
ALTER TABLE "AppConfig" ADD COLUMN "aiPairModel" TEXT;
