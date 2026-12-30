-- 2026-11-29: learning top-down, as a switch. „Überblick zuerst“ shows, on the Heute desk, the
-- stored overview (line of argument, Kern) of each lecture whose first questions today's Runden hold. Display only: off by
-- default, and off sends the day view unchanged (docs/concepts-desk.md › "Überblick zuerst").
ALTER TABLE "AppConfig" ADD COLUMN "conceptOverviewFirst" BOOLEAN NOT NULL DEFAULT false;
