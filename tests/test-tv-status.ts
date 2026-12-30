// @suite tvstatus
/**
 * The TV sticks' daily unlock (src/lib/concepts/tv-status.ts) — run with `npm run test:tvstatus`.
 * Pins the verdict the sticks turn into tomorrow's TV time: done by 23:00 Berlin earns it, a
 * planned day off counts as done, „krank“ never does, and the time that counts is when the
 * work ended, not when a stick asked. Then the read behind it (a throwaway SQLite, no dotenv, no
 * Turso, no model call): v1's due lecture reviews no longer count (nothing can grade one since v1
 * left), and a stick is answered from the latest day view while no Runde moved since — the day is
 * read anew only when one did or the copy is older than `DAY_COPY_MAX_MS`. A Runde of a Referat project or of a running
 * „Klausur-Sprint“, ended after 23:00, takes no finished day back: neither is part of his day.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import type { ConceptDayView } from "../src/lib/concepts/study-views";
import type { TvInput } from "../src/lib/concepts/tv-status";

/** Loaded in `main`, after the throwaway database is in place (the module imports `@/lib/db`). */
type Tv = typeof import("../src/lib/concepts/tv-status");

const DAY_MS = 24 * 60 * 60 * 1000;
/** Study day number of a Berlin date (days since 1970-01-01, as concept-days.ts counts). */
const dayOf = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / DAY_MS;
const TUE = dayOf("2026-11-03");
/** Berlin wall time on 2026-11-03 or the night after (CET, UTC+1). */
const at = (hhmm: string, nextDay = false) => new Date(`2026-11-0${nextDay ? 4 : 3}T${hhmm}:00+01:00`);

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}
async function checkAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

function theVerdict({ cutoffOf, tvStatusOf }: Tv) {
const base: TvInput = { day: TUE, dayStart: at("04:00"), offReason: null, runden: 0, lastWorkAt: null };
const status = (over: Partial<TvInput>, now: Date) => tvStatusOf({ ...base, ...over }, now);

check("the cut-off is 23:00 Berlin on the study day, also on both DST days", () => {
  assert.equal(cutoffOf(TUE).toISOString(), "2026-11-03T22:00:00.000Z");
  assert.equal(cutoffOf(dayOf("2026-03-29")).toISOString(), "2026-03-29T21:00:00.000Z");
  assert.equal(cutoffOf(dayOf("2026-10-25")).toISOString(), "2026-10-25T22:00:00.000Z");
});

check("work left before 23:00 → open, no doneAt", () => {
  const s = status({ runden: 2 }, at("18:00"));
  assert.equal(s.state, "open");
  assert.equal(s.doneAt, null);
  assert.equal(s.day, "2026-11-03");
  assert.deepEqual([s.runden, s.reviews], [2, 0]);
});

check("one Runde left keeps the day open; `reviews` is always 0 (v1 left, the sticks still read the field)", () => {
  assert.equal(status({ runden: 1 }, at("18:00")).state, "open");
  assert.equal(status({}, at("18:00")).reviews, 0);
});

check("work left at 23:00 → missed, also in the night before 04:00", () => {
  assert.equal(status({ runden: 1 }, at("23:00")).state, "missed");
  assert.equal(status({ runden: 1 }, at("02:30", true)).state, "missed");
});

check("everything done at 19:12 → earned, doneAt is the last work", () => {
  const s = status({ lastWorkAt: at("19:12") }, at("19:20"));
  assert.equal(s.state, "earned");
  assert.equal(s.doneAt, at("19:12").toISOString());
});

check("finished 22:59, first asked 23:01 → still earned", () => {
  assert.equal(status({ lastWorkAt: at("22:59") }, at("23:01")).state, "earned");
});

check("finished 23:30 → missed", () => {
  const s = status({ lastWorkAt: at("23:30") }, at("23:31"));
  assert.equal(s.state, "missed");
  assert.equal(s.doneAt, at("23:30").toISOString());
});

check("nothing to do and no work → earned from the day's start", () => {
  const s = status({}, at("23:59"));
  assert.equal(s.state, "earned");
  assert.equal(s.doneAt, at("04:00").toISOString());
});

check("a rest weekday, an exam day and a holiday count as done, Runden planned or not", () => {
  for (const offReason of ["weekday", "exam", "off"] as const) {
    const s = status({ offReason, runden: 4 }, at("10:00"));
    assert.equal(s.state, "earned", offReason);
    assert.equal(s.doneAt, at("04:00").toISOString(), offReason);
  }
});

check("„krank“ never earns: open until 23:00, then missed", () => {
  assert.equal(status({ offReason: "sick" }, at("12:00")).state, "open");
  assert.equal(status({ offReason: "sick", lastWorkAt: at("12:00") }, at("23:05")).state, "missed");
});

}

/** Only what the status reads of a day: its off reason and its Runden's states. */
const dayView = (states: ("planned" | "active" | "done")[], offReason: ConceptDayView["offReason"] = null): ConceptDayView =>
  ({ day: "2026-11-03", offReason, runden: states.map((state, i) => ({ key: `r${i}`, state })), budgetMin: 120, doneMin: 0 }) as unknown as ConceptDayView;

async function theRead(db: PrismaClient, T: Tv) {
  const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const C = await import("../src/lib/concepts/widget-cache");
  const user = (await db.user.create({ data: { email: "tv-team@example.test" } })).id;
  await db.appConfig.create({ data: { userId: user, language: "german", conceptsOverride: true, conceptEngine: "team" } });
  const NOON = at("12:00"), min = (n: number) => new Date(NOON.getTime() + n * 60_000);
  const runde = (key: string, startedAt: Date, endedAt: Date | null) => db.conceptRunde.create({
    data: { userId: user, key, mode: "study", semester: 3, subjectMain: "Statistik II", studyDay: studyDayNumber(NOON), startedAt, endedAt, status: endedAt ? "done" : "open" },
  });
  // a lecture review of v1, due for weeks: nothing can grade it any more
  await db.sRSItem.create({ data: { userId: user, subjectMain: "Statistik II", subjectSub: "Varianz und Standardabweichung", nextReviewDate: new Date("2026-10-01T08:00:00Z") } });

  await checkAsync("a due v1 lecture review no longer keeps the day open: nothing left on Heute → earned, reviews 0", async () => {
    C.forgetWidgetDays();
    C.rememberWidgetDay(user, dayView([]), NOON);
    const s = await T.fetchTvStatus(user, min(1));
    assert.deepEqual([s.state, s.runden, s.reviews, s.doneAt], ["earned", 0, 0, at("04:00").toISOString()]);
  });

  await checkAsync("a stick is answered from the latest day view while it holds: no new read of the day", async () => {
    const copy = dayView(["planned", "active", "done"]);
    C.forgetWidgetDays();
    C.rememberWidgetDay(user, copy, NOON);
    const s = await T.fetchTvStatus(user, min(10));
    assert.deepEqual([s.state, s.runden], ["open", 2]);
    assert.equal(C.widgetDayOf(user, min(10))?.day, copy, "the copy was replaced: the day was read anew");
    assert.equal(await T.copyHolds(user, NOON.getTime(), min(10)), true);
  });

  await checkAsync("a planned day off in the copy counts as done, „krank“ does not", async () => {
    C.forgetWidgetDays();
    C.rememberWidgetDay(user, dayView(["planned"], "weekday"), NOON);
    assert.equal((await T.fetchTvStatus(user, min(1))).state, "earned");
    C.rememberWidgetDay(user, dayView([], "sick"), NOON);
    assert.equal((await T.fetchTvStatus(user, min(1))).state, "open");
  });

  await checkAsync("a copy older than DAY_COPY_MAX_MS is read anew, a younger one is kept", async () => {
    const copy = dayView(["planned"]);
    C.forgetWidgetDays();
    C.rememberWidgetDay(user, copy, NOON);
    assert.equal(await T.copyHolds(user, NOON.getTime(), new Date(NOON.getTime() + T.DAY_COPY_MAX_MS - 1)), true);
    assert.equal(await T.copyHolds(user, NOON.getTime(), new Date(NOON.getTime() + T.DAY_COPY_MAX_MS)), false);
    const s = await T.fetchTvStatus(user, new Date(NOON.getTime() + T.DAY_COPY_MAX_MS));
    assert.notEqual(C.widgetDayOf(user, new Date(NOON.getTime() + T.DAY_COPY_MAX_MS))?.day, copy, "an old copy answered the stick");
    assert.deepEqual([s.state, s.runden], ["earned", 0], "the day read anew: an account without lectures has nothing to do");
  });

  await checkAsync("a Runde that started or ended after the copy was read voids it; one from before does not", async () => {
    await runde("3|Statistik II#1@2026-11-03", min(-30), min(-10));
    assert.equal(await T.copyHolds(user, NOON.getTime(), min(5)), true, "a Runde ended before the copy");
    const open = await runde("3|Statistik II#2@2026-11-03", min(2), null);
    assert.equal(await T.copyHolds(user, NOON.getTime(), min(5)), false, "a Runde started after the copy");
    await db.conceptRunde.update({ where: { id: open.id }, data: { startedAt: min(-5), endedAt: min(3), status: "done" } });
    assert.equal(await T.copyHolds(user, NOON.getTime(), min(5)), false, "a Runde ended after the copy");
    assert.equal(await T.copyHolds(user, min(4).getTime(), min(5)), true, "a copy read after that end");
  });

  await checkAsync("he finishes his last Runde and closes the tab: the stale copy says one left, the stick still hears earned, doneAt = the Runde's end", async () => {
    const stale = dayView(["active"]);
    C.forgetWidgetDays();
    C.rememberWidgetDay(user, stale, min(1)); // read while the Runde of 12:03 was still open
    const s = await T.fetchTvStatus(user, min(6));
    assert.notEqual(C.widgetDayOf(user, min(6))?.day, stale, "the stale copy answered the stick");
    assert.deepEqual([s.state, s.runden, s.doneAt], ["earned", 0, min(3).toISOString()]);
  });

  await checkAsync("two sticks asking at the same minute both get the answer", async () => {
    C.forgetWidgetDays();
    const [a, b] = await Promise.all([T.fetchTvStatus(user, min(7)), T.fetchTvStatus(user, min(7))]);
    assert.deepEqual([a.state, b.state, a.doneAt], ["earned", "earned", b.doneAt]);
  });

  await checkAsync("a Referat's or a running sprint's Runde ended at 23:30 leaves the finished day earned; his day's own one does not", async () => {
    const { createProject } = await import("../src/lib/concepts/concept-project-store");
    const { setSprint } = await import("../src/lib/concepts/concept-t1-only");
    const late = async (email: string, subjectMain: string) => {
      const id = (await db.user.create({ data: { email } })).id;
      await db.appConfig.create({ data: { userId: id, language: "german", conceptsOverride: true, conceptEngine: "team", currentSemester: 3 } });
      const done = (main: string, end: Date) => db.conceptRunde.create({
        data: { userId: id, key: `3|${main}#1@2026-11-03`, mode: "study", semester: 3, subjectMain: main, studyDay: TUE, startedAt: new Date(end.getTime() - 600_000), endedAt: end, status: "done" },
      });
      await done("Statistik II", at("20:00"));
      await done(subjectMain, at("23:30"));
      return { id, ask: async () => { C.forgetWidgetDays(); C.rememberWidgetDay(id, dayView([]), at("23:40")); return T.fetchTvStatus(id, at("23:45")); } };
    };
    const referat = await late("tv-referat@example.test", "Referat · Grenzwertsatz");
    assert.equal((await referat.ask()).state, "missed", "without a project the module is one of his day");
    assert.equal((await createProject(referat.id, { title: "Grenzwertsatz" })).ok, true);
    const r = await referat.ask();
    assert.deepEqual([r.state, r.doneAt], ["earned", at("20:00").toISOString()]);
    const sprint = await late("tv-sprint@example.test", "Analysis I");
    await db.exam.create({ data: { userId: sprint.id, semester: 3, subjectMain: "Analysis I", label: "Klausur", date: new Date("2026-11-13T11:00:00Z") } });
    await setSprint(sprint.id, { semester: 3, subjectMain: "Analysis I", on: true }, at("10:00"));
    const s = await sprint.ask();
    assert.deepEqual([s.state, s.doneAt], ["earned", at("20:00").toISOString()]);
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tv-status-"));
  const dbUrl = `file:${path.join(dir, "tv.db")}`;
  let db: PrismaClient | null = null;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    db = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
    (globalThis as { prisma?: unknown }).prisma = db; // before any module that imports @/lib/db loads
    const T = await import("../src/lib/concepts/tv-status");
    theVerdict(T);
    await theRead(db, T);
  } finally {
    await db?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`tvstatus: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
