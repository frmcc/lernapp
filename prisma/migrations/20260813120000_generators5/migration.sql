-- Ensemble quiz generation grant (architect + up to 5 authors), default off.
ALTER TABLE "AppConfig" ADD COLUMN "generators5Override" BOOLEAN NOT NULL DEFAULT false;
