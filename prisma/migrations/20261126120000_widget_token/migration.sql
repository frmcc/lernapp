-- Additive only: the phone's „Heute“ widget (owner, 2026-11-26: „a widget … that shows what there is still to do today
-- and … when i press … a module … it automatically goes into the round“). The widget makes its own token on the phone
-- and he confirms it once in the signed-in app; the server keeps only its SHA-256, one per account (a new pairing
-- replaces the old one). The token reads GET /api/widget/today and nothing else. NULL = no widget.
ALTER TABLE "AppConfig" ADD COLUMN "widgetTokenHash" TEXT;
CREATE UNIQUE INDEX "AppConfig_widgetTokenHash_key" ON "AppConfig"("widgetTokenHash");
