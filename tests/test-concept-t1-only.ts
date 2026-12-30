// @suite conceptt1only
// „Nur T1“ per module (owner, 2026-11-01), part 1 — the pure rule, the writer, and the planner, day view and library readers
/*
 * npm run test:conceptt1only — harness: tests/concept-t1-only-harness.ts; part 2: tests/test-concept-t1-only-2.ts (chronic debt, the
 * windows and the stale scan, the route, an unmigrated database, the module card). This file:
 *   §1 the map and the rule, pure (`src/lib/concepts/concept-t1-only.ts`): lenient parse, serialize, rests (a focus row never), the shield, the request
 *   §2 the writer: one compare-and-set, idempotent, an entry switched off is kept, a missing settings row, no memory row moved
 *   §3 the planner (`concept-plan-load.ts › loadPlanData`): the column null = unchanged; a module on drops its T2 rows only (not a focus row); off = as before
 *   §4 the day view's debt lines and exam rows, the library summary's `t1Only` and Nachholen line, the lecture detail's dots and veil, the
 *      (the Modul-Space's due count and Lernziele went with the module page, 2026-11-24)
 */
import type { PrismaClient } from "@prisma/client";
import { ANA, STAT, check, failures, keyOf, memorySnapshot, withDb, world } from "./concept-t1-only-harness";

type T1 = typeof import("../src/lib/concepts/concept-t1-only");

function pure(T: T1, memoryStateView: typeof import("../src/lib/concepts/concept-lecture-detail").memoryStateView) {
  console.log("§1 the map and the rule");
  const at = "2026-11-01T09:00:00.000Z";
  check("nothing stored, junk, an array or a scalar: an empty map", [null, undefined, "", "{", "[]", "7", '"x"', "null"].every((raw) => T.parseT1Only(raw).size === 0));
  const m = T.parseT1Only(JSON.stringify({ "3|Statistik II": { on: true, at }, "3|Analysis I": { on: false, at }, "x|Bad": { on: true, at }, "3|": { on: true, at },
    "3|  ": { on: true, at }, "2|Lineare Algebra": { on: "yes", at }, "1|Mathematik I": "on", "4|Stochastik": { on: true, at: "kein Datum" } }));
  check("lenient: good entries kept, a bad key, a non-boolean `on` or a non-object left out; a bad instant reads null",
    [...m.keys()].join(",") === "3|Statistik II,3|Analysis I,4|Stochastik" && m.get("3|Statistik II")?.at?.toISOString() === at && m.get("4|Stochastik")?.at === null, [...m]);
  check("serialize: an empty map is null; a map round-trips", T.serializeT1Only(new Map()) === null
    && T.serializeT1Only(T.parseT1Only(T.serializeT1Only(m))) === T.serializeT1Only(m) && JSON.parse(T.serializeT1Only(m) as string)["3|Analysis I"].on === false);
  const big = Object.fromEntries(Array.from({ length: T.T1_ONLY_MAX + 5 }, (_, i) => [`${i % 900}|Modul ${i}`, { on: true, at }]));
  check(`at most ${T.T1_ONLY_MAX} entries are read`, T.parseT1Only(JSON.stringify(big)).size === T.T1_ONLY_MAX);
  const row = (o: Partial<{ semester: number; subjectMain: string; unitKind: string; tier: string; focus: string; sweepOnly: boolean }>) =>
    ({ ...STAT, unitKind: "fact", tier: "T2", focus: "", sweepOnly: false, ...o });
  check("on: a T2 fact, a T2 set and a T3 or T2 procedure row rest; a T1 row and a core never do",
    T.restsUnderT1Only(row({}), m) && T.restsUnderT1Only(row({ unitKind: "set" }), m) && T.restsUnderT1Only(row({ unitKind: "procedure", tier: "T3" }), m)
    && !T.restsUnderT1Only(row({ tier: "T1" }), m) && !T.restsUnderT1Only(row({ unitKind: "core", tier: "T2" }), m));
  check("…another module, one switched off, another semester of the same subject and an empty map: nothing rests",
    !T.restsUnderT1Only(row(ANA), m) && !T.restsUnderT1Only(row({ subjectMain: "Lineare Algebra" }), m) && !T.restsUnderT1Only(row({ semester: 4 }), m)
    && !T.restsUnderT1Only(row({}), new Map()));
  check("…a spaced fact or set row in the foreground of his Kontrollfragen or seminar (fg, up, add — a T3 `add` too) never rests; `bg`, a plain one or a sweep-only one does",
    ["fg", "up", "add"].every((focus) => !T.restsUnderT1Only(row({ focus }), m) && !T.restsUnderT1Only(row({ focus, unitKind: "set" }), m))
    && !T.restsUnderT1Only(row({ focus: "add", tier: "T3" }), m) && T.restsUnderT1Only(row({ focus: "bg" }), m) && T.restsUnderT1Only(row({ focus: "fg", sweepOnly: true }), m)
    && T.restsUnderT1Only(row({ focus: "fg", unitKind: "procedure" }), m));
  const rows = [row({}), row({ tier: "T1" }), row(ANA)];
  const off = new Map([[keyOf(STAT), { on: false, at: new Date(at) }]]);
  check("withoutResting: the resting row out, the same array while nothing is on", T.withoutResting(rows, m).length === 2 && T.withoutResting(rows, off) === rows
    && T.withoutResting(rows, new Map()) === rows);
  const due = { ...row({}), nextReviewDate: new Date(at), muted: false, phase: "review", stability: 20, reps: 3, lapses: 0, stage: 0,
    lastReviewAt: new Date(at), lastForm: null, lastCorrect: true, ladderDueDate: new Date(at), windowDay: null, windowDoneAt: null, pullDay: null, pullDoneAt: null };
  const [view] = T.restingView([due], m);
  check("restingView: a resting row reads „ruht“ without a next day (a copy: the row itself unchanged); the same array while nothing is on",
    memoryStateView(view as never, 20_000).state === "dormant" && memoryStateView(view as never, 20_000).nextDue === null && due.nextReviewDate !== null && !due.sweepOnly
    && T.restingView([due], off)[0] === due && T.restingRow(due, off) === due && T.restingRow({ ...due, focus: "fg" }, m).nextReviewDate !== null);
  check("the shield: a T2 row of a module switched off counts from its `at`; on, T1, core, another module: none",
    T.t1OnlyShieldSince(row({}), off)?.toISOString() === at && T.t1OnlyShieldSince(row({}), m) === null && T.t1OnlyShieldSince(row({ tier: "T1" }), off) === null
    && T.t1OnlyShieldSince(row({ unitKind: "core" }), off) === null && T.t1OnlyShieldSince(row(ANA), off) === null && T.t1OnlyShieldSince(row({ focus: "up" }), off) === null);
  const R = T.parseT1OnlyRequest;
  check("the route's body: {semester, subjectMain, t1Only} — the name as sent; every other shape refused",
    JSON.stringify(R({ semester: 3, subjectMain: " Statistik II", t1Only: true })) === JSON.stringify({ semester: 3, subjectMain: " Statistik II", on: true })
    && [null, [], "x", {}, { semester: 3, subjectMain: "Statistik II" }, { semester: 3.5, subjectMain: "Statistik II", t1Only: true }, { semester: -1, subjectMain: "S", t1Only: true },
      { semester: "3", subjectMain: "S", t1Only: true }, { semester: 3, subjectMain: "  ", t1Only: true }, { semester: 3, subjectMain: "S", t1Only: "true" },
      { semester: 3, subjectMain: "S".repeat(T.T1_ONLY_NAME_MAX + 1), t1Only: false }].every((b) => R(b) === null));
}

async function writer(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§2 the writer");
  const w = await world(db, "writer", TUE, date);
  const s = await w.module(STAT);
  await s.fact("Varianz", "T2");
  const before = await memorySnapshot(db, w.userId);
  const raw = async (userId = w.userId) => (await db.appConfig.findUnique({ where: { userId } }))?.conceptT1Only ?? null;
  const t0 = new Date("2026-11-01T09:00:00.000Z"), t1 = new Date("2026-11-02T09:00:00.000Z"), t2 = new Date("2026-11-03T09:00:00.000Z");
  const offNever = await T.setT1Only(w.userId, { ...STAT, on: false }, t0);
  check("switching off a module never on writes nothing (the column stays null)", offNever.ok && !offNever.changed && (await raw()) === null, offNever);
  const on = await T.setT1Only(w.userId, { ...STAT, on: true }, t0);
  const again = await T.setT1Only(w.userId, { ...STAT, on: true }, t1);
  const stored = T.parseT1Only(await raw());
  check("on: one entry at its instant; on again is idempotent (no write, the first instant kept)", on.ok && on.changed && again.ok && !again.changed
    && stored.size === 1 && stored.get(keyOf(STAT))?.on === true && stored.get(keyOf(STAT))?.at?.getTime() === t0.getTime(), await raw());
  const both = await Promise.all([T.setT1Only(w.userId, { ...ANA, on: true }, t1), T.setT1Only(w.userId, { semester: 4, subjectMain: "Stochastik", on: true }, t1)]);
  check("two modules switched at once both land (a loser re-reads and switches again)", both.every((r) => r.ok && r.changed) && T.parseT1Only(await raw()).size === 3, await raw());
  const off = await T.setT1Only(w.userId, { ...STAT, on: false }, t2);
  const kept = T.parseT1Only(await raw()).get(keyOf(STAT));
  check("off: the entry is kept, `on` false, its `at` the switch-off (the chronic-debt clock restarts)", off.ok && off.changed && kept?.on === false && kept.at?.getTime() === t2.getTime());
  check("no memory row was read into a write: every row byte-identical (dates, flags, version, updatedAt)", (await memorySnapshot(db, w.userId)) === before);
  const bare = (await db.user.create({ data: { email: "bare@example.test" } })).id;
  const made = await T.setT1Only(bare, { ...STAT, on: true }, t0);
  check("an account without a settings row: created with this column alone", made.ok && made.changed && T.t1OnlyOn(T.parseT1Only(await raw(bare)), keyOf(STAT))
    && (await db.appConfig.findUniqueOrThrow({ where: { userId: bare } })).conceptEngine === "ladder");
  check("a bad module is refused before any read", JSON.stringify(await T.setT1Only(w.userId, { semester: 3, subjectMain: " ", on: true }, t0)) === JSON.stringify({ ok: false, status: 400, error: "not a module" }));
  check("another account's switch is untouched", T.parseT1Only(await raw(bare)).size === 1 && !T.t1OnlyOn(T.parseT1Only(await raw(bare)), keyOf(ANA)));
}

async function planner(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§3 the planner");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const now = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
  const w = await world(db, "planner", TUE, date);
  const s = await w.module(STAT), a = await w.module(ANA);
  const sT1 = await s.fact("Mittelwert", "T1"), sT2 = await s.fact("Spannweite", "T2"), sNew = await s.fact("Quartil", "T2", { phase: "new", reps: 0, lastReviewAt: null });
  const sFg = await s.fact("Median", "T2", { focus: "fg" }); // a Kontrollfrage of his names it
  const aT1 = await a.fact("Folge", "T1"), aT2 = await a.fact("Reihe", "T2");
  const ids = async () => (await Q.buildPlanInput(w.userId, now)).input.candidates.map((c) => c.unitId).sort();
  const viewOf = async () => JSON.stringify((await Q.fetchDayPlan(w.userId, now)).view);
  const set = (v: string | null) => db.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: v } });
  const plain = await ids(), plainView = await viewOf(), before = await memorySnapshot(db, w.userId);
  check("the column null: every due row of both modules is a candidate, cores included",
    [sT1, sT2, sNew, sFg, aT1, aT2].every((f) => plain.includes(f.factId)) && plain.includes(s.kern.id) && plain.includes(a.kern.id), plain);
  await set(T.serializeT1Only(new Map([[keyOf(STAT), { on: true, at: now }]])));
  const on = await ids();
  check("Statistik II on: its T2 review and T2 intake are no candidates; its T1 fact, its core and all of Analysis I stay",
    !on.includes(sT2.factId) && !on.includes(sNew.factId) && [sT1, aT1, aT2].every((f) => on.includes(f.factId)) && on.includes(s.kern.id) && on.includes(a.kern.id)
    && on.length === plain.length - 2, on);
  check("…its T2 row in the focus of his Kontrollfragen stays a candidate (the lecturer's exam signal)", on.includes(sFg.factId), on);
  const D = await (await import("../src/lib/concepts/concept-plan-load")).loadPlanData(w.userId, now, TUE);
  check("loadPlanData: its rows hold no resting row, `t1Only` the map", !D.rows.some((r) => r.unitId === sT2.factId) && T.t1OnlyOn(D.t1Only, keyOf(STAT)));
  for (const [name, v] of [["switched off again (the entry kept)", T.serializeT1Only(new Map([[keyOf(STAT), { on: false, at: now }]]))], ["an empty map", "{}"],
    ["a damaged value", "{nicht json"], ["null again", null]] as const) {
    await set(v);
    check(`${name}: candidates and the whole day view byte-identical to the column null`, JSON.stringify(await ids()) === JSON.stringify(plain) && (await viewOf()) === plainView);
  }
  check("…and no memory row was written by any of it", (await memorySnapshot(db, w.userId)) === before);
}

async function views(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§4 the day view, the library, the lecture detail");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { fetchLectureDetail } = await import("../src/lib/concepts/concept-lecture-detail");
  const now = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
  const w = await world(db, "views", TUE, date);
  const s = await w.module(STAT), a = await w.module(ANA);
  // demoted last night (a demotion's time is its row's updatedAt), and a plain T2 review of Statistik II
  const demoted = { sweepOnly: true, nextReviewDate: null, ladderDueDate: date(TUE - 12), updatedAt: date(TUE - 1) };
  await s.fact("Spannweite", "T2", demoted); await s.fact("Mittelwert", "T1", demoted); await a.fact("Reihe", "T2", demoted); await s.fact("Quartil", "T2");
  // a Nachbauen run built Statistik II's plain concept: a T1 and a T2 intake still wait (the card's Nachholen line)
  const run = await db.conceptRun.create({ data: { userId: w.userId, kind: "import", status: "done", priorityClass: 5, callCap: 10, periodKey: `import:${s.lecture.id}` } });
  await db.concept.update({ where: { id: s.base.id }, data: { runId: run.id } });
  const intake = (d: number) => ({ phase: "new", reps: 0, lastReviewAt: null, nextReviewDate: date(TUE + d), ladderDueDate: date(TUE + d) });
  await s.fact("Modus", "T1", intake(3)); await s.fact("Schiefe", "T2", intake(6));
  // Statistik III: a Kern (its core due) and a concept whose only due row is a T2 fact
  const stDue = await w.module({ semester: 3, subjectMain: "Statistik III", moduleCode: "M6" });
  const onlyT2 = stDue.base, se = await stDue.fact("Standardfehler", "T2");
  const t2Row = await db.conceptMemory.findUniqueOrThrow({ where: { id: se.rowId } });
  await db.exam.create({ data: { userId: w.userId, semester: STAT.semester, subjectMain: STAT.subjectMain, label: "Klausur", date: date(TUE + 10) } });
  const set = (keys: string[]) => db.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: T.serializeT1Only(new Map(keys.map((k) => [k, { on: true, at: now }]))) } });
  const day = async () => (await Q.fetchDayPlan(w.userId, now)).view!;
  const lines = (v: Awaited<ReturnType<typeof day>>) => v.sweepOnly.map((g) => `${g.moduleCode}:${g.tier}:${g.count}`).sort().join(" ");
  const v0 = await day();
  check("off: the debt lines list the T2 and T1 demotions of both modules; recent counts T1 1, T2 2", lines(v0) === "M5:T1:1 M5:T2:1 MA1:T2:1"
    && v0.demotedRecent.t1 === 1 && v0.demotedRecent.t2 === 2, [lines(v0), v0.demotedRecent]);
  const e0 = v0.exams.find((e) => e.subjectMain === STAT.subjectMain);
  const back0 = (await fetchLibrarySummary(w.userId, now)).modules.find((x) => x.subjectMain === STAT.subjectMain)?.backfill;
  await set([keyOf(STAT), "3|Statistik III"]);
  const v1 = await day(), e1 = v1.exams.find((e) => e.subjectMain === STAT.subjectMain);
  check("Statistik II on: its T2 debt line goes, its T1 line and Analysis I's stay; recent T2 counts Analysis I's alone", lines(v1) === "M5:T1:1 MA1:T2:1"
    && v1.demotedRecent.t1 === 1 && v1.demotedRecent.t2 === 1, [lines(v1), v1.demotedRecent]);
  check("…its exam row projects no T2 unit any more (the T1 and core ones stay)", (e0?.projection?.units.t2 ?? 0) > 0 && e1?.projection?.units.t2 === 0
    && e1.projection.units.core === e0?.projection?.units.core && e1.projection.units.high === e0?.projection?.units.high, [e0?.projection?.units, e1?.projection?.units]);
  const lib = await fetchLibrarySummary(w.userId, now);
  const flag = (m: Mod2) => lib.modules.find((x) => x.subjectMain === m.subjectMain);
  check("the library summary: `t1Only: true` on the modules on, no key on the others", flag(STAT)?.t1Only === true && flag({ subjectMain: "Statistik III" })?.t1Only === true
    && !!flag(ANA) && !("t1Only" in (flag(ANA) as object)), lib.modules.map((m) => [m.subjectMain, m.t1Only]));
  const back1 = flag(STAT)?.backfill;
  check("…its Nachholen line counts no resting intake: off both wait until the T2's day, on only the T1 one until its own",
    back0?.pending === 2 && back1?.pending === 1 && !!back1.until && !!back0.until && back1.until < back0.until, [back0, back1]);
  const detail = async () => {
    const d = await fetchLectureDetail(w.userId, stDue.lecture.id, now);
    return { concept: d?.concepts.find((c) => c.id === onlyT2.id), fact: d?.facts.find((f) => f.conceptId === onlyT2.id) };
  };
  const onDetail = await detail();
  await set([keyOf(STAT)]);
  const offDetail = await detail();
  check("the lecture detail: a resting row's dot reads „ruht“, its veil keeps the row's own due day (an item of a Runde already started is never shown"
    + " unveiled); off the dot is its own again", onDetail.fact?.memory.state === "dormant" && onDetail.fact.dueToday && onDetail.concept?.dueToday === true
    && offDetail.fact?.memory.state !== "dormant" && offDetail.fact?.dueToday === true && offDetail.concept?.dueToday === true, [onDetail, offDetail]);
  check("…the resting row itself untouched", JSON.stringify(await db.conceptMemory.findUniqueOrThrow({ where: { id: t2Row.id } })) === JSON.stringify(t2Row));
}
type Mod2 = { subjectMain: string };

async function main() {
  await withDb(async (db) => {
    const T = await import("../src/lib/concepts/concept-t1-only");
    const { memoryStateView } = await import("../src/lib/concepts/concept-lecture-detail");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    const TUE = dayOfIso("2026-11-10");
    pure(T, memoryStateView);
    await writer(db, T, TUE, berlinDateOfDay);
    await planner(db, T, TUE, berlinDateOfDay);
    await views(db, T, TUE, berlinDateOfDay);
  });
  console.log(failures() ? `\n${failures()} test(s) failed.` : "\nAll „Nur T1“ tests (part 1) passed.");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
