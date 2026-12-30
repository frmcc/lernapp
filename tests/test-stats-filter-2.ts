// @suite statsfilter
// Statistik filter, part 2 — the dashboard card counts the tab's set, nothing else moves, the per-day row outlives it, damage, the readers
/*
 * npm run test:statsfilter — harness and world: tests/stats-filter-harness.ts; part 1: tests/test-stats-filter.ts. This file:
 *   §4 the dashboard's pass-rate card counts the SAME set as the tab, under every filter
 *   §5 reversible and non-destructive — a full round of writes leaves every review, level, date, exam and the review list byte-identical
 *   §6 Konzept-Lernen recomputes its per-day row after every signal (created, updated in place, deleted, created again): the filter, being by name and time, outlives all of it
 *   §7 a damaged value counts everything, an unmigrated database refuses the tab but not the page; the readers that must see ReviewLog whole never import the filter; the migration is additive
 */
import fs from "node:fs";
import type { PrismaClient } from "@prisma/client";
import type { StatsFilter } from "../src/lib/reviews/stats-filter";
import { ALGEBRA, NOW, OLD, STAT, ago, check, failures, rawFilter, seed, snapshotOf, withDb, type World } from "./stats-filter-harness";

async function cardParity(db: PrismaClient, w: World, F: typeof import("../src/lib/reviews/stats-filter"), Q: typeof import("../src/lib/reviews/stats-query"), R: typeof import("../src/lib/reviews/review-query")) {
  console.log("§4 the dashboard's pass-rate card counts the same set as the tab");
  const cutoff = ago(30);
  const states: [string, StatsFilter][] = [
    ["no filter", { since: null, hidden: [] }],
    ["Statistik I hidden", { since: null, hidden: [STAT] }],
    ["reset 12 days ago", { since: ago(12), hidden: [] }],
    ["reset 12 days ago + Lineare Algebra hidden", { since: ago(12), hidden: [ALGEBRA] }],
    ["reset 40 days ago (before the 30-day window)", { since: ago(40), hidden: [] }],
    ["everything hidden", { since: null, hidden: [STAT, ALGEBRA, OLD] }],
  ];
  for (const [name, filter] of states) {
    await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: F.serializeStatsFilter(filter) } });
    const tab = (await Q.fetchStatsPayload(w.a, NOW)).logs.filter((l) => new Date(l.completedAt) >= cutoff);
    const card = await R.fetchPassRate30(w.a, cutoff);
    check(`${name}: card ${card.passed}/${card.total} = tab ${tab.filter((l) => l.passed).length}/${tab.length}`, card.total === tab.length && card.passed === tab.filter((l) => l.passed).length, { card, tab: tab.length });
  }
  await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: null } });
  const plain = await R.fetchPassRate30(w.a, cutoff);
  check("unfiltered the card is what it always was: every review of the last 30 days", plain.total === await db.reviewLog.count({ where: { userId: w.a, completedAt: { gte: cutoff } } }), plain);
}

async function nothingMoves(db: PrismaClient, w: World, F: typeof import("../src/lib/reviews/stats-filter")) {
  console.log("§5 reversible and non-destructive");
  const before = await snapshotOf(db, w.a);
  const beforeB = await snapshotOf(db, w.b);
  const cfg = async () => JSON.stringify({ ...(await db.appConfig.findUniqueOrThrow({ where: { userId: w.a } })), statsFilter: null, updatedAt: null });
  const cfgBefore = await cfg();
  for (let round = 0; round < 3; round++) {
    for (const act of [{ action: "hide", module: STAT }, { action: "reset" }, { action: "hide", module: ALGEBRA }, { action: "hide", module: OLD }, { action: "restore_history" },
      { action: "reset" }, { action: "show", module: STAT }, { action: "show", module: ALGEBRA }, { action: "show", module: OLD }, { action: "restore_history" }] as const) {
      const r = await F.applyStatsAction(w.a, act, new Date(NOW.getTime() + round * 1000));
      if (!r.ok) check(`round ${round}: ${act.action} applied`, false, r);
    }
  }
  check("after three rounds of every write the filter is null again", (await rawFilter(db, w.a)) === null);
  check("every review, SRS item (level, BOTH dates, version, feedback) and exam is byte-identical", (await snapshotOf(db, w.a)) === before);
  check("no other column of the config moved", (await cfg()) === cfgBefore);
  check("another tenant's rows are identical", (await snapshotOf(db, w.b)) === beforeB);

  // …and with a filter ACTIVE the rest of the app still sees everything.
  await F.applyStatsAction(w.a, { action: "hide", module: STAT });
  await F.applyStatsAction(w.a, { action: "reset" }, NOW);
  check("with a hide and a reset active the review rows are still all there", (await snapshotOf(db, w.a)) === before);
  await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: null } });
}

async function perDayRow(db: PrismaClient, w: World, F: typeof import("../src/lib/reviews/stats-filter"), Q: typeof import("../src/lib/reviews/stats-query")) {
  console.log("§6 Konzept-Lernen's per-day row is recomputed after every signal: the filter outlives it");
  const v2 = (p: Awaited<ReturnType<typeof Q.fetchStatsPayload>>) => p.logs.filter((l) => l.subjectSub.startsWith("Konzept-Lernen")).length;
  const recreate = async (completedAt: Date) => {
    await db.reviewLog.deleteMany({ where: { id: "cl_lec1_5", userId: w.a } }); // upsertConceptReviewLog: „deleted once nothing on it counts“
    await db.reviewLog.create({ data: { id: "cl_lec1_5", userId: w.a, subjectMain: STAT, subjectSub: "Konzept-Lernen: Lagemaße", level: 0, passed: true, completedAt, itemId: "lec1", source: "concepts" } }); // …and created again with the next signal
  };
  check("the v2 row counts at first", v2(await Q.fetchStatsPayload(w.a, NOW)) === 1);
  await F.applyStatsAction(w.a, { action: "hide", module: STAT }, NOW);
  check("hide Statistik I: the v2 row is out", v2(await Q.fetchStatsPayload(w.a, NOW)) === 0);
  await recreate(ago(0.1));
  check("…and stays out after the row was deleted and created again (a per-row flag would have been lost)", v2(await Q.fetchStatsPayload(w.a, NOW)) === 0);
  await F.applyStatsAction(w.a, { action: "show", module: STAT }, NOW);
  check("show brings the re-created row back", v2(await Q.fetchStatsPayload(w.a, NOW)) === 1);

  await F.applyStatsAction(w.a, { action: "reset" }, NOW);
  check("reset now: the row of the morning is before the reset point and does not count", v2(await Q.fetchStatsPayload(w.a, NOW)) === 0);
  await db.reviewLog.updateMany({ where: { id: "cl_lec1_5", userId: w.a }, data: { completedAt: new Date(NOW.getTime() + 1_800_000) } }); // upsertConceptReviewLog: updated in place on the next signal
  check("…the next signal UPDATES the row in place with a later time: it counts whole (one data point per lecture and day)", v2(await Q.fetchStatsPayload(w.a, new Date(NOW.getTime() + 3_600_000))) === 1);
  await recreate(new Date(NOW.getTime() + 3_600_000));
  check("…a later signal re-creates it AFTER the reset point: it counts (one data point per lecture and day)", v2(await Q.fetchStatsPayload(w.a, new Date(NOW.getTime() + 7_200_000))) === 1);
  await F.applyStatsAction(w.a, { action: "restore_history" }, NOW);
  await db.reviewLog.update({ where: { id: "cl_lec1_5" }, data: { completedAt: ago(0.2) } });
  check("restore_history: nothing is lost either way", v2(await Q.fetchStatsPayload(w.a, NOW)) === 1);
}

async function damagedAndStatic(db: PrismaClient, w: World, F: typeof import("../src/lib/reviews/stats-filter"), Q: typeof import("../src/lib/reviews/stats-query"), R: typeof import("../src/lib/reviews/review-query")) {
  console.log("§7 a damaged value, the readers that must see everything, the migration");
  for (const junk of ["{not json", "[1,2", "null", "\"x\"", "{\"since\":\"nope\",\"hidden\":\"Statistik I\"}"]) {
    await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: junk } });
    const f = await F.readStatsFilter(w.a);
    const p = await Q.fetchStatsPayload(w.a, NOW);
    check(`stored ${junk}: read as no filter, the payload counts everything`, f.since === null && f.hidden.length === 0 && p.totals.total === 18, f);
  }
  await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: null } });

  // An unmigrated database (the column is not there yet): the page's card still counts, the tab and a write refuse honestly.
  const quiet = console.error;
  console.error = () => {}; // the safe read logs its failure
  await db.$executeRawUnsafe('ALTER TABLE "AppConfig" RENAME COLUMN "statsFilter" TO "statsFilterAway"');
  try {
    const card = await R.fetchPassRate30(w.a, ago(30));
    const expected = await db.reviewLog.count({ where: { userId: w.a, completedAt: { gte: ago(30) } } });
    const tab = await Q.fetchStatsPayload(w.a, NOW).then(() => "answered", () => "refused");
    const write = await F.applyStatsAction(w.a, { action: "hide", module: STAT }, NOW).then(() => "answered", () => "refused");
    check("a database without the column: the dashboard's card still counts, unfiltered — the page is never taken down", expected > 0 && card.total === expected, { card, expected });
    check("…the tab refuses (an error and a retry) instead of showing numbers that look unfiltered, and a write fails loudly", tab === "refused" && write === "refused", { tab, write });
  } finally {
    await db.$executeRawUnsafe('ALTER TABLE "AppConfig" RENAME COLUMN "statsFilterAway" TO "statsFilter"');
    console.error = quiet;
  }

  const read = (rel: string) => fs.readFileSync(rel, "utf8");
  // v1's readers (the feedback history, the weak-spot quiz, the translation, its grading writer) left on 2026-11-29.
  const mustSee = ["src/lib/reading/daily-reading.ts", "src/app/api/calendar/done/route.ts",
    "src/lib/concepts/concept-merge-rows.ts", "src/lib/concepts/concept-review-log.ts", "src/lib/concepts/concept-commit.ts"];
  const leaking = mustSee.filter((f) => /stats-filter|stats-query|stats-contract/.test(read(f)));
  check("the Abendkapitel, the done feed and the writers never import the filter", leaking.length === 0, leaking);
  check("the two readers that count numbers import it: the tab's query and the dashboard's pass-rate card (§4 proves they apply it)",
    ["src/lib/reviews/stats-query.ts", "src/lib/reviews/review-query.ts"].every((f) => /from "@\/lib\/reviews\/stats-filter"/.test(read(f))));
  const writers = ["src/lib/reviews/stats-filter.ts", "src/lib/reviews/stats-query.ts", "src/app/api/stats/route.ts", "src/hooks/useStatsFilter.ts", "src/components/reviews/StatsManage.tsx"];
  const deleting = writers.filter((f) => /\.(delete|deleteMany|update|updateMany|upsert|create|createMany)\(/.test(read(f).replace(/appConfig\.(update|updateMany|create)\(/g, "")) );
  check("the filter's own files write only the config column — no review, SRS item or exam call of any kind", deleting.length === 0, deleting);
  const sql = read("prisma/migrations/20261025120000_stats_filter/migration.sql").split("\n").filter((l) => !l.startsWith("--") && l.trim()).join(" ");
  check("the migration is additive: one nullable column on AppConfig, nothing else", /^ALTER TABLE "AppConfig" ADD COLUMN "statsFilter" TEXT;$/.test(sql.trim()), sql);
  check("the schema column is nullable text", /statsFilter\s+String\?/.test(read("prisma/schema.prisma")));
}

async function main() {
  await withDb(async (db) => {
    const F = await import("../src/lib/reviews/stats-filter");
    const Q = await import("../src/lib/reviews/stats-query");
    const R = await import("../src/lib/reviews/review-query");
    const w = await seed(db);
    await cardParity(db, w, F, Q, R);
    await nothingMoves(db, w, F);
    await perDayRow(db, w, F, Q);
    await damagedAndStatic(db, w, F, Q, R);
  });
  if (failures()) { console.error(`\n${failures()} statsfilter check(s) failed (tests/test-stats-filter-2.ts)`); process.exit(1); }
  console.log("\nstatsfilter 2/2 (card parity, nothing else moves, the per-day row, damage, the readers): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
