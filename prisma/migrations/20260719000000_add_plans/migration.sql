-- Account plans ("branches") + the two missing per-user feature overrides.
-- Plan semantics live in src/lib/plans.ts -- the DB only stores the id.
ALTER TABLE "User" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE "AppConfig" ADD COLUMN "chemOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppConfig" ADD COLUMN "scribbleOverride" BOOLEAN NOT NULL DEFAULT false;
