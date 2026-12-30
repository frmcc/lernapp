-- The Outlook grant: a sidebar link to Outlook on the web. NOT NULL DEFAULT
-- false, so every existing account is unchanged. /admin is the switch.
ALTER TABLE "AppConfig" ADD COLUMN "outlookOverride" BOOLEAN NOT NULL DEFAULT false;
