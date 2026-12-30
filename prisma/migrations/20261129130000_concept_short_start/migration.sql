-- Owner 2026-11-29 („Yes, build it“): „Kurzstart“, his second switch on the Heute desk. While on, the day's first Runde is a
-- short one (about five quick cards) so that starting costs little; only the split of the planned items into Runden
-- differs, off by default (docs/concepts-schedule.md › "Runden", docs/concepts-desk.md › "Kurzstart").
ALTER TABLE "AppConfig" ADD COLUMN "conceptShortStart" BOOLEAN NOT NULL DEFAULT false;
