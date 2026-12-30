-- Chemistry mode as a user preference: null = follow grants, true/false = the
-- user's explicit choice (Settings toggle). Additive and nullable — safe on a
-- live DB with old code running.
ALTER TABLE "AppConfig" ADD COLUMN "chemMode" BOOLEAN;
