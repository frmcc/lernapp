// @suite statsfilter
// Statistik filter, part 1 — a view, never a delete: parse / step / apply, and the tab's payload under every filter
/*
 * npm run test:statsfilter — the owner's ask (2026-10-25): reset the statistics or take a module out of them, without
 * breaking anything. Harness and world: tests/stats-filter-harness.ts. This file:
 *   §1 the pure part — parse is total, serialize is canonical, a step is idempotent and never mutates its input
 *   §2 apply — compare-and-set on one column: a no-op writes nothing, writers at once all land, a missing config row is
 *      created, a bad name or a full list writes nothing, another tenant's row is never touched
 *   §3 the tab's payload — logs, totals and module lists under a hide, a reset, both, and the way back (exactly the old numbers)
 * tests/test-stats-filter-2.ts: the dashboard card, nothing else moves, the per-day row, damage and the static pins.
 */
import type { PrismaClient } from "@prisma/client";
import type { StatsFilter } from "../src/lib/reviews/stats-filter";
import { ALGEBRA, NOW, OLD, STAT, ago, check, failures, rawFilter, seed, withDb, type World } from "./stats-filter-harness";

async function pure(F: typeof import("../src/lib/reviews/stats-filter"), C: typeof import("../src/lib/reviews/stats-contract")) {
  console.log("§1 the pure part");
  const none = F.noFilter();
  for (const [name, raw] of [["null", null], ["empty", ""], ["bad JSON", "{not json"], ["a number", "7"], ["an array", "[\"x\"]"], ["a string", "\"x\""]] as const) {
    const f = F.parseStatsFilter(raw);
    check(`parse: ${name} → nothing filtered`, f.since === null && f.hidden.length === 0, f);
  }
  const damaged = F.parseStatsFilter(JSON.stringify({ since: "not a date", hidden: ["Statistik I", "", "   ", 7, null, "Statistik I", "x".repeat(C.STATS_NAME_MAX + 1), ["nested"], "Analysis I"] }));
  check("parse: an unreadable date, blank / typed / over-long / repeated names each fall away, the rest stays",
    damaged.since === null && damaged.hidden.join("|") === `${STAT}|${OLD}`, damaged);
  const many = F.parseStatsFilter(JSON.stringify({ since: null, hidden: Array.from({ length: C.STATS_HIDDEN_MAX + 25 }, (_, i) => `Modul ${i}`) }));
  check(`parse: at most ${C.STATS_HIDDEN_MAX} names are read`, many.hidden.length === C.STATS_HIDDEN_MAX, many.hidden.length);
  check("serialize: a filter that filters nothing is null (a cleared filter leaves nothing behind)", F.serializeStatsFilter(none) === null);
  const f1 = { since: NOW, hidden: [STAT, ALGEBRA] };
  check("serialize: canonical JSON", F.serializeStatsFilter(f1) === `{"since":"2026-10-25T10:00:00.000Z","hidden":["Statistik I","Lineare Algebra"]}`, F.serializeStatsFilter(f1));
  const back = F.parseStatsFilter(F.serializeStatsFilter(f1));
  check("serialize → parse round-trips", back.since?.getTime() === NOW.getTime() && back.hidden.join("|") === f1.hidden.join("|"));

  const base: StatsFilter = { since: null, hidden: [STAT] };
  const frozen = JSON.stringify(base);
  const step = (cur: StatsFilter, act: Parameters<typeof F.stepStatsFilter>[1]) => F.stepStatsFilter(cur, act, NOW);
  const okOf = (s: ReturnType<typeof step>) => ("filter" in s ? s.filter : null);
  check("step reset: the reset point is now, the hidden modules stay", okOf(step(base, { action: "reset" }))?.since?.getTime() === NOW.getTime() && okOf(step(base, { action: "reset" }))?.hidden.join() === STAT);
  check("step restore_history: the reset point is gone, the hidden modules stay", okOf(step({ since: NOW, hidden: [STAT] }, { action: "restore_history" }))?.since === null && okOf(step({ since: NOW, hidden: [STAT] }, { action: "restore_history" }))?.hidden.join() === STAT);
  check("step hide: appended once", okOf(step(base, { action: "hide", module: ALGEBRA }))?.hidden.join("|") === `${STAT}|${ALGEBRA}`);
  check("step hide: a hidden module again is a no-op (idempotent)", okOf(step(base, { action: "hide", module: STAT }))?.hidden.join() === STAT);
  check("step show: removed; an unknown name is a no-op", okOf(step(base, { action: "show", module: STAT }))?.hidden.length === 0 && okOf(step(base, { action: "show", module: OLD }))?.hidden.join() === STAT);
  for (const [name, module] of [["blank", "  "], ["over-long", "y".repeat(C.STATS_NAME_MAX + 1)], ["not a string", 7 as unknown as string]] as const) {
    check(`step hide / show: a ${name} name is refused`, "error" in step(base, { action: "hide", module }) && "error" in step(base, { action: "show", module }));
  }
  const full = { since: null, hidden: Array.from({ length: C.STATS_HIDDEN_MAX }, (_, i) => `Modul ${i}`) };
  check(`step hide: refused beyond ${C.STATS_HIDDEN_MAX}; an already hidden name in a full list is still fine`, "error" in step(full, { action: "hide", module: "neu" }) && "filter" in step(full, { action: "hide", module: "Modul 3" }));
  check("step never mutates the filter it was given", JSON.stringify(base) === frozen);

  check("parseStatsAction: the four actions", F.parseStatsAction({ action: "reset" })?.action === "reset" && F.parseStatsAction({ action: "restore_history" })?.action === "restore_history"
    && JSON.stringify(F.parseStatsAction({ action: "hide", module: "M" })) === `{"action":"hide","module":"M"}` && JSON.stringify(F.parseStatsAction({ action: "show", module: "M" })) === `{"action":"show","module":"M"}`);
  check("parseStatsAction: anything else is null (the route answers 400)", [null, undefined, 5, "reset", [], {}, { action: "delete" }, { action: "hide" }, { action: "show", module: 7 }, { action: "wipe", module: "M" }].every((b) => F.parseStatsAction(b) === null));

  const w = (filter: StatsFilter, from?: Date) => JSON.stringify(F.statsLogWhere("u1", filter, from));
  check("where: no filter and no window is the tenant alone", w(none) === `{"userId":"u1"}`, w(none));
  check("where: the window alone", w(none, ago(30)) === JSON.stringify({ userId: "u1", completedAt: { gte: ago(30) } }));
  check("where: the reset point bounds when there is no window", w({ since: ago(5), hidden: [] }) === JSON.stringify({ userId: "u1", completedAt: { gte: ago(5) } }));
  check("where: the LATER of window and reset point wins, both ways", w({ since: ago(5), hidden: [] }, ago(30)) === JSON.stringify({ userId: "u1", completedAt: { gte: ago(5) } })
    && w({ since: ago(50), hidden: [] }, ago(30)) === JSON.stringify({ userId: "u1", completedAt: { gte: ago(30) } }));
  check("where: hidden modules are notIn", w({ since: null, hidden: [STAT] }) === JSON.stringify({ userId: "u1", subjectMain: { notIn: [STAT] } }));
}

async function applying(db: PrismaClient, w: World, F: typeof import("../src/lib/reviews/stats-filter"), C: typeof import("../src/lib/reviews/stats-contract")) {
  console.log("§2 apply — compare-and-set on one column");
  check("a fresh config has no filter", (await rawFilter(db, w.a)) === null);
  const r1 = await F.applyStatsAction(w.a, { action: "hide", module: STAT }, NOW);
  check("hide persists the canonical JSON", r1.ok && (await rawFilter(db, w.a)) === `{"since":null,"hidden":["Statistik I"]}`, await rawFilter(db, w.a));
  const stamp = (await db.appConfig.findUniqueOrThrow({ where: { userId: w.a } })).updatedAt.getTime();
  await new Promise((r) => setTimeout(r, 15));
  const r2 = await F.applyStatsAction(w.a, { action: "hide", module: STAT }, NOW);
  check("hiding it again is ok and WRITES NOTHING (updatedAt unchanged)", r2.ok && (await db.appConfig.findUniqueOrThrow({ where: { userId: w.a } })).updatedAt.getTime() === stamp);
  const r3 = await F.applyStatsAction(w.a, { action: "reset" }, NOW);
  check("reset adds the reset point and keeps the hidden module", r3.ok && (await rawFilter(db, w.a)) === `{"since":"2026-10-25T10:00:00.000Z","hidden":["Statistik I"]}`, await rawFilter(db, w.a));
  await F.applyStatsAction(w.a, { action: "restore_history" }, NOW);
  check("restore_history clears the reset point only", (await rawFilter(db, w.a)) === `{"since":null,"hidden":["Statistik I"]}`);
  await F.applyStatsAction(w.a, { action: "show", module: STAT }, NOW);
  check("showing the last hidden module leaves the column null again", (await rawFilter(db, w.a)) === null);
  check("restoring a history that was never reset is ok and writes nothing", (await F.applyStatsAction(w.a, { action: "restore_history" }, NOW)).ok && (await rawFilter(db, w.a)) === null);

  for (const [name, act] of [["blank", { action: "hide", module: " " }], ["over-long", { action: "hide", module: "q".repeat(C.STATS_NAME_MAX + 1) }]] as const) {
    const r = await F.applyStatsAction(w.a, act, NOW);
    check(`a ${name} name is refused with 400 and writes nothing`, !r.ok && r.status === 400 && (await rawFilter(db, w.a)) === null, r);
  }

  const burst = await Promise.all(["M1", "M2", "M3", "M4"].map((m) => F.applyStatsAction(w.a, { action: "hide", module: m }, NOW)));
  const afterBurst = F.parseStatsFilter(await rawFilter(db, w.a));
  check("four writers at once all land (the losers re-read and re-apply)", burst.every((r) => r.ok) && afterBurst.hidden.slice().sort().join() === "M1,M2,M3,M4", afterBurst.hidden);
  for (const m of ["M1", "M2", "M3", "M4"]) await F.applyStatsAction(w.a, { action: "show", module: m }, NOW);
  check("…and show clears them again", (await rawFilter(db, w.a)) === null);

  await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: JSON.stringify({ since: null, hidden: Array.from({ length: C.STATS_HIDDEN_MAX }, (_, i) => `Modul ${i}`) }) } });
  const full = await F.applyStatsAction(w.a, { action: "hide", module: "Modul 100" }, NOW);
  check(`the ${C.STATS_HIDDEN_MAX + 1}st module is refused with 400`, !full.ok && full.status === 400, full);
  check("…while showing one from a full list works", (await F.applyStatsAction(w.a, { action: "show", module: "Modul 7" }, NOW)).ok && F.parseStatsFilter(await rawFilter(db, w.a)).hidden.length === C.STATS_HIDDEN_MAX - 1);
  await db.appConfig.update({ where: { userId: w.a }, data: { statsFilter: null } });

  check("user C has no AppConfig row yet", (await db.appConfig.findUnique({ where: { userId: w.c } })) === null);
  const rc = await F.applyStatsAction(w.c, { action: "hide", module: STAT }, NOW);
  const cfgC = await db.appConfig.findUnique({ where: { userId: w.c } });
  check("a missing config row is created with the filter (and the schema defaults)", rc.ok && cfgC?.statsFilter === `{"since":null,"hidden":["Statistik I"]}` && cfgC.language === "german", cfgC);
  check("…and nothing a writer does for A or C reaches B", (await rawFilter(db, w.b)) === null);
  await db.appConfig.delete({ where: { userId: w.c } });
  const race = await Promise.all(["R1", "R2", "R3"].map((m) => F.applyStatsAction(w.c, { action: "hide", module: m }, NOW)));
  const raced = F.parseStatsFilter(await rawFilter(db, w.c));
  check("three FIRST writes at once for a user without a config row: one creates it, the others meet the unique index and re-apply — all land",
    race.every((r) => r.ok) && raced.hidden.slice().sort().join() === "R1,R2,R3", { ok: race.map((r) => r.ok), hidden: raced.hidden });
  await db.appConfig.delete({ where: { userId: w.c } }); // §3 reads a user WITHOUT a config row
}

async function payloads(db: PrismaClient, w: World, F: typeof import("../src/lib/reviews/stats-filter"), Q: typeof import("../src/lib/reviews/stats-query")) {
  console.log("§3 the tab's payload");
  const set = (userId: string, filterJson: string | null) => db.appConfig.update({ where: { userId }, data: { statsFilter: filterJson } });
  const get = (userId = w.a) => Q.fetchStatsPayload(userId, NOW);

  const all = await get();
  check("unfiltered: 13 reviews in the 365-day window, oldest first, ISO strings", all.logs.length === 13 && all.logs.every((l, i, a) => i === 0 || a[i - 1].completedAt <= l.completedAt) && typeof all.logs[0].completedAt === "string", all.logs.length);
  check("…the totals are all time (18, 12 passed) — the five reviews older than the window count there", all.totals.total === 18 && all.totals.passed === 12, all.totals);
  check("…modules by reviews, then name: Statistik I 7, Analysis I 7, Lineare Algebra 4", all.modules.map((m) => `${m.name}:${m.reviews}`).join() === `${OLD}:7,${STAT}:7,${ALGEBRA}:4`, all.modules);
  check("…no filter in the payload", all.filter.since === null && all.filter.hidden.length === 0);

  await set(w.a, F.serializeStatsFilter({ since: null, hidden: [OLD] }));
  const noOld = await get();
  check("hide Analysis I (whose lectures are long gone): its reviews leave the logs, the totals and the module list",
    noOld.logs.length === 11 && !noOld.logs.some((l) => l.subjectMain === OLD) && noOld.totals.total === 11 && noOld.totals.passed === 8 && !noOld.modules.some((m) => m.name === OLD), { logs: noOld.logs.length, totals: noOld.totals });
  check("…it is listed as hidden with the 7 reviews showing it again would add back", noOld.filter.hidden.length === 1 && noOld.filter.hidden[0].name === OLD && noOld.filter.hidden[0].reviews === 7, noOld.filter.hidden);
  check("…the other modules' numbers are exactly what they were", noOld.modules.map((m) => `${m.name}:${m.reviews}`).join() === `${STAT}:7,${ALGEBRA}:4`);

  await set(w.a, F.serializeStatsFilter({ since: ago(2), hidden: [] }));
  const since2 = await get();
  check("reset 2 days ago: only reviews completed at or after it count (Statistik I 0.1 / 0.2 / 1 d, Lineare Algebra 2 d)",
    since2.totals.total === 4 && since2.logs.length === 4 && since2.logs.every((l) => new Date(l.completedAt) >= ago(2)), { totals: since2.totals, logs: since2.logs.length });
  check("…the reviews before it stay out of the module list too", since2.modules.map((m) => `${m.name}:${m.reviews}`).join() === `${STAT}:3,${ALGEBRA}:1`, since2.modules);
  check("…and the payload names the reset point", since2.filter.since === ago(2).toISOString());

  await set(w.a, F.serializeStatsFilter({ since: ago(2), hidden: [STAT] }));
  const both = await get();
  check("reset + hide Statistik I: only Lineare Algebra's one review since the reset", both.totals.total === 1 && both.modules.map((m) => m.name).join() === ALGEBRA, both.totals);
  check("…and the hidden module shows the 3 reviews it holds SINCE the reset (not its 7 all-time)", both.filter.hidden[0]?.reviews === 3, both.filter.hidden);

  await set(w.a, F.serializeStatsFilter({ since: null, hidden: [STAT] }));
  const justHide = await get();
  check("restoring the history (reset point gone, hide stays) brings every older review of the other modules back", justHide.totals.total === 11 && justHide.modules.length === 2, justHide.totals);
  await set(w.a, null);
  const back = await get();
  check("clearing the filter brings back EXACTLY the first payload", JSON.stringify(back) === JSON.stringify(all));

  await set(w.a, F.serializeStatsFilter({ since: null, hidden: [STAT, ALGEBRA, OLD] }));
  const nothing = await get();
  check("everything hidden: empty logs, zero totals, zero modules — and a payload that still carries the way back",
    nothing.logs.length === 0 && nothing.totals.total === 0 && nothing.modules.length === 0 && nothing.filter.hidden.length === 3, nothing.filter);
  await set(w.a, null);

  await set(w.a, F.serializeStatsFilter({ since: ago(0.05), hidden: [OLD] }));
  const bAll = await get(w.b);
  check("another tenant's payload is unaffected by A's filter (B shares the module name Statistik I)", bAll.totals.total === 3 && bAll.modules.map((m) => `${m.name}:${m.reviews}`).join() === `${STAT}:3`, bAll.modules);
  await set(w.a, null);
  const noRow = await get(w.c);
  check("a user without any config row reads an empty, unfiltered payload — and the read creates no row",
    noRow.filter.since === null && noRow.filter.hidden.length === 0 && noRow.totals.total === 0 && (await db.appConfig.findUnique({ where: { userId: w.c } })) === null, noRow.filter);
}

async function main() {
  await withDb(async (db) => {
    const F = await import("../src/lib/reviews/stats-filter");
    const C = await import("../src/lib/reviews/stats-contract");
    const Q = await import("../src/lib/reviews/stats-query");
    const w = await seed(db);
    check("the world: 18 reviews for A, 3 for B, 3 SRS items", (await db.reviewLog.count({ where: { userId: w.a } })) === 18 && (await db.reviewLog.count({ where: { userId: w.b } })) === 3 && w.items.length === 3);
    await pure(F, C);
    await applying(db, w, F, C);
    await payloads(db, w, F, Q);
  });
  if (failures()) { console.error(`\n${failures()} statsfilter check(s) failed (tests/test-stats-filter.ts)`); process.exit(1); }
  console.log("\nstatsfilter 1/2 (parse, step, apply, the tab's payload): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
