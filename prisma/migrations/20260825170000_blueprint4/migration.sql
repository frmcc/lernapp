-- Ensemble blueprint generation grant (four sequential builders; src/lib/blueprint-builders.ts)
ALTER TABLE "AppConfig" ADD COLUMN "blueprint4Override" BOOLEAN NOT NULL DEFAULT false;
