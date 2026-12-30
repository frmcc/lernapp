-- Home-screen / PWA icon choice: "glass" (default) or "pink".
ALTER TABLE "AppConfig" ADD COLUMN "logo" TEXT NOT NULL DEFAULT 'glass';
