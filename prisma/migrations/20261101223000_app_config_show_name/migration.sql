-- Settings › Darstellung „Namen in der Seitenleiste zeigen“ (owner, 2026-11-01): whether
-- the sidebar's identity strip shows the account's Google name and e-mail. NOT NULL
-- DEFAULT true, so every account looks as before until it switches the name off.
ALTER TABLE "AppConfig" ADD COLUMN "showName" BOOLEAN NOT NULL DEFAULT true;
