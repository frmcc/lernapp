-- Additive only: „Merkbilder“ on or off (Settings › „Erweitert“; docs/concepts-merkbild.md).
-- One new column, on by default: every account keeps the pictures it has.
ALTER TABLE "AppConfig" ADD COLUMN "conceptImages" BOOLEAN NOT NULL DEFAULT true;
