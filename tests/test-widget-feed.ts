// @suite widgetfeed
// The phone's „Heute“ widget: its links, its feed and its pairing (src/lib/concepts/widget-link.ts, widget-feed.ts)
/*
 * npm run test:widgetfeed — the owner's ask (2026-11-26): a home-screen widget with what is still to do today; a tap on a
 * module opens its Runde. The widget is his own Android app; this pins what it reads and what it opens:
 *   §1 the links — a row's address round-trips its module, the token sits in the fragment and is checked for shape, both
 *      leave the address whole otherwise, and a row opens the Runde he is in before a planned one
 *   §2 the feed — one row per module in the desk's order (open first, finished last), the wording, the day line when
 *      nothing is open, the end of the study day (04:00 Berlin, also on both DST nights), German and English
 *   §3 pairing — only the token's hash is stored, one token one account, a new pairing replaces the old one, an account
 *      without settings pairs nothing, and GET /api/widget/today answers 401 to anything but a paired token
 *   §4 the copy of the day — a team deck read leaves its day for the widget, the feed answers from it (fresh: as it
 *      is; older than 2 min: as it is, plus a read after the response), never from another study day
 * A throwaway SQLite (`prisma db push`), no dotenv, no Turso, no model call. Statistics content only (root rule 12).
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import type { ConceptDayView, RundeSummary } from "../src/lib/concepts/study-views";
import * as L from "../src/lib/concepts/widget-link";

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failed++; console.error(`  ✗ FAIL ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
}

const NO_COUNTS: RundeSummary["counts"] = { quick: 0, deep: 0, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 };
const STAT = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II" };
const ALG = { moduleCode: "M2", moduleName: "Lineare Algebra", semester: 3, subjectMain: "Lineare Algebra" };
const WAHR = { moduleCode: "M7", moduleName: "Wahrscheinlichkeitsrechnung", semester: 4, subjectMain: "Wahrscheinlichkeitsrechnung" };
const runde = (key: string, mod: typeof STAT, over: Partial<RundeSummary> = {}): RundeSummary => ({
  key, rundeId: null, ...mod, estMin: 11, counts: NO_COUNTS, state: "planned", progress: null, examWindow: false, examFormat: false, ...over,
});
/** Only what the feed reads of a day. */
const dayOf = (over: Partial<ConceptDayView>): ConceptDayView =>
  ({ day: "2026-11-26", offReason: null, runden: [], budgetMin: 120, doneMin: 0, ...over }) as unknown as ConceptDayView;
const hex = () => crypto.randomBytes(32).toString("hex");

function links() {
  console.log("§1 the links");
  const key = "3|Statistik II";
  check("a row's address carries its module, encoded", L.widgetPath(key) === "/?runde=3%7CStatistik%20II", L.widgetPath(key));
  for (const k of [key, "4|Wahrscheinlichkeitsrechnung & Statistik", "1|Übung: Maß + Integral?", "12|a|b"]) {
    check(`round trip: ${k}`, L.widgetModuleOf(new URL(`https://x.test${L.widgetPath(k)}`).search) === k);
  }
  check("no module, a key without its semester, an over-long key → none",
    L.widgetModuleOf("") === null && L.widgetModuleOf("?runde=Statistik") === null && L.widgetModuleOf(`?runde=3%7C${"x".repeat(250)}`) === null);
  check("the module key is the desk's card key", L.widgetModuleKey(runde("k", STAT)) === key);

  const t = hex();
  check("a token is 64 lower-case hex digits", L.isWidgetToken(t) && !L.isWidgetToken(t.toUpperCase()) && !L.isWidgetToken(t.slice(1))
    && !L.isWidgetToken(`${t}0`) && !L.isWidgetToken(undefined) && !L.isWidgetToken(42));
  check("the token is read from the fragment, beside other parts", L.widgetTokenOf(`#widget=${t}`) === t && L.widgetTokenOf(`#a=1&widget=${t}`) === t);
  check("a malformed token reads as none", L.widgetTokenOf("#widget=abc") === null && L.widgetTokenOf(`#widget=${t.toUpperCase()}`) === null && L.widgetTokenOf("") === null);
  check("hasWidgetLink sees either part, and nothing else", L.hasWidgetLink("?runde=x", "") && L.hasWidgetLink("", "#widget=1") && !L.hasWidgetLink("?tab=stats", "#a=1"));
  const stripped = L.withoutWidgetLink(`https://x.test/?runde=3%7CStatistik&tab=stats#widget=${t}&a=1`);
  check("taking them out keeps the rest of the address", stripped === "https://x.test/?tab=stats#a=1", stripped);
  const bare = L.withoutWidgetLink(`https://x.test/?runde=3%7CStatistik#widget=${t}`);
  check("nothing else: the plain address, no stray ? or #", bare === "https://x.test/", bare);

  const done = runde("a1", STAT, { state: "done", rundeId: "R1", started: 0 });
  const later = runde("a2", STAT, { state: "active", rundeId: "R3", started: 2 });
  const earlier = runde("a3", STAT, { state: "active", rundeId: "R2", started: 1 });
  const planned = runde("a4", STAT);
  const alg = runde("b1", ALG);
  check("a row opens the Runde he is in, the earliest started first", L.nextRundeOf([done, planned, later, earlier, alg], key)?.key === "a3");
  check("…else the first planned one of its module", L.nextRundeOf([done, alg, planned, runde("a5", STAT)], key)?.key === "a4");
  check("an active Runde without its id is not resumed", L.nextRundeOf([runde("a6", STAT, { state: "active" }), planned], key)?.key === "a4");
  check("a finished module, or one not on today's list → nothing", L.nextRundeOf([done, alg], key) === null && L.nextRundeOf([alg], "9|Analysis") === null);
}

function feed(F: typeof import("../src/lib/concepts/widget-feed")) {
  console.log("§2 the feed");
  const NOW = new Date("2026-11-26T10:00:00+01:00");
  const day = dayOf({
    runden: [
      runde("s1", STAT, { state: "done", rundeId: "R1", started: 0 }),
      runde("w1", WAHR, { state: "done", rundeId: "R2", started: 1, estMin: 9 }),
      runde("s2", STAT, { state: "active", rundeId: "R3", started: 2, progress: { done: 4, total: 12, firstTry: 3 } }),
      runde("a1", ALG, { estMin: 9 }),
      runde("s3", STAT),
      runde("a2", ALG, { estMin: 10.4 }),
    ],
  });
  const de = F.widgetFeedOf(day, true, NOW);
  check("one row per module: open ones in the day's order, finished ones last",
    de.rows.map((r) => r.title).join(" · ") === "M5 Statistik II · M2 Lineare Algebra · M7 Wahrscheinlichkeitsrechnung", de.rows.map((r) => r.title));
  check("the module he is in: Fortsetzen with its progress, and what follows", de.rows[0].detail === "Fortsetzen · 4/12 · noch 1 Runde", de.rows[0].detail);
  check("a planned module: its Runden and their minutes", de.rows[1].detail === "2 Runden · 19 Min.", de.rows[1].detail);
  check("a finished module: dimmed, ticked, it opens the app", de.rows[2].done && de.rows[2].detail === "✓ 1 Runde" && de.rows[2].path === "/", de.rows[2]);
  check("open rows open their module's Runde", de.rows[0].path === "/?runde=3%7CStatistik%20II" && de.rows[1].path === "/?runde=3%7CLineare%20Algebra" && !de.rows[0].done);
  check("the head: what is left today", de.head === "Heute" && de.sub === "4 Runden · 41 Min.", de.sub);
  check("v1, and the day ends at 04:00 Berlin tomorrow", de.v === 1 && de.until === Date.parse("2026-11-27T04:00:00+01:00"), new Date(de.until));
  const en = F.widgetFeedOf(day, false, NOW);
  check("English", en.head === "Today" && en.sub === "4 rounds · 41 min" && en.rows[0].detail === "Resume · 4/12 · 1 round more"
    && en.rows[1].detail === "2 rounds · 19 min" && en.rows[2].detail === "✓ 1 round", en);

  const allDone = F.widgetFeedOf(dayOf({ runden: [runde("s1", STAT, { state: "done", rundeId: "R1" })], doneMin: 42 }), true, NOW);
  check("all done: no rows, the desk's line", allDone.rows.length === 0 && allDone.sub === "" && allDone.empty === "Für heute geschafft — 42 Min.", allDone);
  const lines = (over: Partial<ConceptDayView>, de: boolean) => F.widgetFeedOf(dayOf(over), de, NOW).empty;
  check("a rest weekday names it", lines({ offReason: "weekday", budgetMin: 0 }, true) === "Heute ist frei — Donnerstag." && lines({ offReason: "weekday" }, false) === "Day off — Thursday.");
  check("an exam day, a day taken off", lines({ offReason: "exam" }, true) === "Klausurtag — heute wird nichts abgefragt." && lines({ offReason: "sick" }, true) === "Heute frei genommen.");
  check("the budget reached without a Runde counts as done", lines({ budgetMin: 30, doneMin: 31 }, true) === "Für heute geschafft — 31 Min.");
  check("nothing planned says so", lines({ budgetMin: 120, doneMin: 0 }, true) === "Heute ist nichts geplant." && lines({}, false) === "Nothing planned today.");
  const off = F.widgetFeedOf(null, true, NOW);
  check("not on the team engine: no rows, a pointer to the app", off.rows.length === 0 && off.empty === "Öffne die App für deinen Tag.", off);

  const end = (iso: string) => F.studyDayEnd(new Date(iso)).toISOString();
  check("before 04:00 it is still yesterday's study day", end("2026-11-27T02:30:00+01:00") === "2026-11-27T03:00:00.000Z", end("2026-11-27T02:30:00+01:00"));
  check("…and from 04:00 the next one", end("2026-11-27T04:00:00+01:00") === "2026-11-28T03:00:00.000Z", end("2026-11-27T04:00:00+01:00"));
  check("the night to summer time ends at 04:00 CEST", end("2026-03-28T10:00:00+01:00") === "2026-03-29T02:00:00.000Z", end("2026-03-28T10:00:00+01:00"));
  check("the night to winter time ends at 04:00 CET", end("2026-10-24T10:00:00+02:00") === "2026-10-25T03:00:00.000Z", end("2026-10-24T10:00:00+02:00"));
}

async function pairing(db: PrismaClient, F: typeof import("../src/lib/concepts/widget-feed")) {
  console.log("§3 pairing");
  const a = (await db.user.create({ data: { email: "widget-a@example.test" } })).id;
  const b = (await db.user.create({ data: { email: "widget-b@example.test" } })).id;
  const c = (await db.user.create({ data: { email: "widget-c@example.test" } })).id; // no AppConfig row
  await db.appConfig.create({ data: { userId: a, language: "german" } });
  await db.appConfig.create({ data: { userId: b, language: "english" } });
  const hashOf = async (userId: string) => (await db.appConfig.findUnique({ where: { userId }, select: { widgetTokenHash: true } }))?.widgetTokenHash ?? null;
  const who = async (auth: string | null) => (await F.widgetUserOf(auth))?.userId ?? null;

  const t1 = hex();
  check("pairing answers true for an account with settings", await F.pairWidget(a, t1));
  const stored = await hashOf(a);
  check("only the token's SHA-256 is stored", stored === crypto.createHash("sha256").update(t1).digest("hex") && stored !== t1, stored);
  const rows = JSON.stringify(await db.appConfig.findMany());
  check("the token itself is nowhere in the table", !rows.includes(t1));
  check("its Bearer header names the account, with its language", (await F.widgetUserOf(`Bearer ${t1}`))?.language === "german" && (await who(`bearer ${t1}`)) === a);
  check("a token never paired, a malformed one, an upper-cased one, none → nobody",
    (await who(`Bearer ${hex()}`)) === null && (await who("Bearer 1234")) === null && (await who(`Bearer ${t1.toUpperCase()}`)) === null && (await who(null)) === null);

  check("the same phone paired with another account moves there", await F.pairWidget(b, t1));
  check("…one token, one account", (await who(`Bearer ${t1}`)) === b && (await hashOf(a)) === null);
  const t2 = hex(), t3 = hex();
  await F.pairWidget(a, t2);
  await F.pairWidget(a, t3);
  check("a new pairing replaces the account's old one", (await who(`Bearer ${t2}`)) === null && (await who(`Bearer ${t3}`)) === a);
  const t4 = hex();
  check("an account without settings pairs nothing", !(await F.pairWidget(c, t4)) && (await who(`Bearer ${t4}`)) === null
    && (await db.appConfig.count({ where: { userId: c } })) === 0);

  const { GET } = await import("../src/app/api/widget/today/route");
  const { NextRequest } = await import("next/server");
  const get = (auth?: string) => GET(new NextRequest("http://localhost/api/widget/today", { headers: auth ? { authorization: auth } : {} }));
  const none = await get(), wrong = await get(`Bearer ${t2}`);
  check("GET /api/widget/today: no token or an old one → 401", none.status === 401 && wrong.status === 401, [none.status, wrong.status]);
  const ok = await get(`Bearer ${t3}`);
  const body = (await ok.json()) as { v: number; rows: unknown[]; empty: string };
  check("a paired token → 200, not cached, today's feed (here: no Konzept-Lernen, so a pointer to the app)",
    ok.status === 200 && ok.headers.get("cache-control") === "private, no-store" && body.v === 1 && body.rows.length === 0 && body.empty === "Öffne die App für deinen Tag.", body);
}

async function copyOfTheDay(db: PrismaClient, F: typeof import("../src/lib/concepts/widget-feed")) {
  console.log("§4 the copy of the day");
  const C = await import("../src/lib/concepts/widget-cache");
  const Q = await import("../src/lib/concepts/concept-queries");
  const t = (await db.user.create({ data: { email: "widget-team@example.test" } })).id;
  await db.appConfig.create({ data: { userId: t, language: "german", conceptsOverride: true, conceptEngine: "team" } });
  const NOW = new Date("2026-11-26T10:00:00+01:00");
  const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
  const day = dayOf({ runden: [runde("s1", STAT), runde("a1", ALG, { estMin: 9 })] });
  C.forgetWidgetDays();
  check("no copy at first", C.widgetDayOf(t, NOW) === null);
  C.rememberWidgetDay(t, day, NOW);
  check("a copy is fresh for 2 minutes, then old but still today's",
    C.widgetDayOf(t, at(1))?.fresh === true && C.widgetDayOf(t, at(3))?.fresh === false && C.widgetDayOf(t, at(3))?.day === day);
  check("never another study day's: not after 04:00 the next morning", C.widgetDayOf(t, new Date("2026-11-27T04:00:00+01:00")) === null
    && C.widgetDayOf(t, new Date("2026-11-27T03:59:00+01:00")) !== null);
  const fresh = await F.readWidgetFeed(t, true, at(1));
  check("a fresh copy answers at once, nothing to read after", fresh.refresh === null
    && fresh.feed.rows.map((r) => r.title).join("|") === "M5 Statistik II|M2 Lineare Algebra", fresh.feed.rows);
  const old = await F.readWidgetFeed(t, true, at(5));
  check("an older copy answers at once too, and asks for a read after the response", typeof old.refresh === "function" && old.feed.rows.length === 2);
  const other = await F.readWidgetFeed((await db.user.create({ data: { email: "widget-ladder@example.test" } })).id, true, NOW);
  check("no team engine: nothing to list, nothing to read", other.feed.rows.length === 0 && other.refresh === null);

  C.forgetWidgetDays();
  const deck = await Q.fetchConceptDeck(t, NOW, "team");
  check("a team deck read leaves its day for the widget", deck.day !== undefined && C.widgetDayOf(t, NOW)?.day === deck.day);
  C.forgetWidgetDays();
  const none = await F.readWidgetFeed(t, true, NOW);
  check("no copy for today: the day is read now, and that read leaves the copy", none.refresh === null && C.widgetDayOf(t, NOW) !== null
    && none.feed.v === 1);
  C.forgetWidgetDays();
  C.rememberWidgetDay(t, day, new Date(Date.now() - 10 * 60_000));
  const stale = await F.readWidgetFeed(t, true, new Date());
  await stale.refresh?.();
  check("the read after the response replaces the old copy with a fresh one", C.widgetDayOf(t, new Date())?.fresh === true
    && C.widgetDayOf(t, new Date())?.day !== day);
}

async function main() {
  links();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "widget-feed-"));
  const dbUrl = `file:${path.join(dir, "widget.db")}`;
  let db: PrismaClient | null = null;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    db = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
    (globalThis as { prisma?: unknown }).prisma = db; // before any module that imports @/lib/db loads
    const F = await import("../src/lib/concepts/widget-feed");
    feed(F);
    await pairing(db, F);
    await copyOfTheDay(db, F);
  } finally {
    await db?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failed) {
    console.error(`\n✗ widgetfeed: ${failed} failed`);
    process.exit(1);
  }
  console.log("\n✓ widgetfeed: all passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
