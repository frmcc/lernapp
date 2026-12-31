// @suite conceptt1only
// „Aufholen“ per module and semester (owner, 2026-11-28), the fifth switch of the entry — rule, writer, restore, the night's hold, the surface
/*
 * npm run test:conceptt1only — harness: tests/concept-attach-db-harness.ts (rows, an attachment with its mapping). This file:
 *   §22 the switch, pure (`src/lib/concepts/concept-t1-only.ts`): parse and serialize beside the other switches, it rests NO row,
 *       the shield after its end, the two request shapes
 *   §23 the writer: one module, several in ONE compare-and-set, idempotent, the other switches kept, no memory row moved
 *   §24 the restore (`src/lib/concepts/concept-catch-up.ts`): exactly the rows the night parked unasked come back, the due day
 *       re-derived, `ladderDueDate` untouched; what another switch rests is restored and not counted, what his Kontrollfragen keep
 *       in the background goes back there at once; idempotent; the library summary's numbers
 *   §25 the night (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`): parks nothing of a module on „Aufholen“; off, the clock restarts
 *   §26 the route, the card, the library's semester button, the hook's toast
 */
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BORN_SWEEP, MOD, check, failures, mappingJson, openDb, world } from "./concept-attach-db-harness";

type T1 = typeof import("../src/lib/concepts/concept-t1-only");
type Db = Awaited<ReturnType<typeof openDb>>["prisma"];
const KEY = `${MOD.semester}|${MOD.subjectMain}`;
const ANA = { semester: 3, subjectMain: "Analysis I", moduleCode: "MA1" };
const ANA_KEY = `${ANA.semester}|${ANA.subjectMain}`;

function pure(T: T1) {
  console.log("§22 the switch, pure");
  const at = "2026-11-28T09:00:00.000Z", later = "2026-12-05T09:00:00.000Z";
  const m = T.parseT1Only(JSON.stringify({ [KEY]: { on: false, at: null, catchUp: true, catchUpAt: at }, [ANA_KEY]: { on: true, at, catchUp: false, catchUpAt: later },
    "4|Stochastik": { on: false, at: null, catchUp: "yes" } }));
  check("parse: `catchUp` with its instant beside the other switches; a non-boolean one is left out of the entry",
    m.get(KEY)?.catchUp === true && m.get(KEY)?.catchUpAt?.toISOString() === at && m.get(ANA_KEY)?.catchUp === false && m.get("4|Stochastik")?.catchUp === undefined, [...m]);
  check("serialize: round-trips; an entry never switched carries no `catchUp` key (byte-identical to before)",
    T.serializeT1Only(T.parseT1Only(T.serializeT1Only(m))) === T.serializeT1Only(m) && !("catchUp" in JSON.parse(T.serializeT1Only(m) as string)["4|Stochastik"])
    && T.serializeT1Only(new Map([[KEY, { on: true, at: new Date(at) }]])) === JSON.stringify({ [KEY]: { on: true, at } }));
  const row = (o: Partial<{ semester: number; subjectMain: string; unitKind: string; tier: string; focus: string; sweepOnly: boolean }> = {}) =>
    ({ semester: MOD.semester, subjectMain: MOD.subjectMain, unitKind: "fact", tier: "T2", focus: "", sweepOnly: false, ...o });
  const only = new Map([[KEY, { on: false, at: null, catchUp: true, catchUpAt: new Date(at) }]]);
  const rows = [row(), row({ tier: "T1" }), row({ unitKind: "core", tier: "T1" }), row({ unitKind: "set" }), row({ focus: "bg" }), row({ focus: "rest", tier: "T1" })];
  check("on: `catchUpOn` for its module only — and it rests NO row (a T2 fact, a T1 fact, a core, a set, a row the focus holds)",
    T.catchUpOn(m, KEY) && !T.catchUpOn(m, ANA_KEY) && !T.catchUpOn(m, "4|Stochastik") && rows.every((r) => !T.restsUnderT1Only(r, only)) && T.withoutResting(rows, only) === rows
    && T.restingView(rows.map((r) => ({ ...r, nextReviewDate: null })), only).every((r, i) => r.sweepOnly === rows[i].sweepOnly));
  check("…it is a scope rule of the module (a lever: `SCOPE_RULES`), beside the others", T.SCOPE_RULES.includes("catchUp") && T.SCOPE_RULES.includes("paused") && T.SCOPE_RULES.includes("on"));
  const ended = new Map([[KEY, { on: false, at: null, catchUp: false, catchUpAt: new Date(later) }]]);
  check("the shield: once it ended, every row of the module counts its overdue days from that instant — a T1 row and a core too; while on, and in another module: none",
    [row(), row({ tier: "T1" }), row({ unitKind: "core", tier: "T1" }), row({ focus: "fg" })].every((r) => T.t1OnlyShieldSince(r, ended)?.toISOString() === later)
    && T.t1OnlyShieldSince(row(), only) === null && T.t1OnlyShieldSince(row(ANA), ended) === null);
  const both = new Map([[KEY, { on: false, at: null, paused: false, pausedAt: new Date(later), catchUp: false, catchUpAt: new Date(at) }]]);
  check("…with a pause's end beside it, the later of the two instants", T.t1OnlyShieldSince(row({ tier: "T1" }), both)?.toISOString() === later);
  const R = T.parseCatchUpRequest, S = T.parseSemesterCatchUpRequest;
  check("the route's bodies: {semester, subjectMain, catchUp} for a module, {semester, catchUp} for a semester — each refuses the other's shape, and the other switches' parsers refuse both",
    JSON.stringify(R({ semester: 3, subjectMain: "Statistik II", catchUp: true })) === JSON.stringify({ semester: 3, subjectMain: "Statistik II", on: true })
    && JSON.stringify(S({ semester: 3, catchUp: false })) === JSON.stringify({ semester: 3, on: false })
    && R({ semester: 3, catchUp: true }) === null && S({ semester: 3, subjectMain: "Statistik II", catchUp: true }) === null
    && [null, [], {}, { semester: 3 }, { semester: 3.5, catchUp: true }, { semester: -1, catchUp: true }, { semester: "3", catchUp: true }, { semester: 3, catchUp: "true" },
      { semester: 1000, catchUp: true }].every((b) => S(b) === null)
    && T.parsePausedRequest({ semester: 3, subjectMain: "S", catchUp: true }) === null && T.parseSemesterPausedRequest({ semester: 3, catchUp: true }) === null
    && T.parseT1OnlyRequest({ semester: 3, subjectMain: "S", catchUp: true }) === null && R({ semester: 3, subjectMain: "S", paused: true }) === null);
}

async function writer(prisma: Db, T: T1) {
  console.log("§23 the writer");
  const w = await world(prisma, "catch-writer");
  const L = await w.lecture(w.T - 14), C = await w.concept(L.id, "Median");
  await w.row(C, (await w.fact(C, "T1")).id, { phase: "new", sweepOnly: true, ladderDueDate: w.date(w.T - 10), nextReviewDate: null });
  const rowsNow = async () => JSON.stringify(await prisma.conceptMemory.findMany({ where: { userId: w.userId }, orderBy: { id: "asc" } }));
  const before = await rowsNow();
  const raw = async () => (await prisma.appConfig.findUniqueOrThrow({ where: { userId: w.userId } })).conceptT1Only;
  const map = async () => T.parseT1Only(await raw());
  const t0 = w.at(w.T, 9), t1 = w.at(w.T, 10), t2 = w.at(w.T + 1, 9);
  const offNever = await T.setCatchUp(w.userId, [MOD], false, t0);
  check("ending a catch-up that never began writes nothing", offNever.ok && !offNever.changed && (await raw()) === null);
  await T.setT1Only(w.userId, { ...MOD, on: true }, t0);
  const on = await T.setCatchUp(w.userId, [MOD], true, t1), again = await T.setCatchUp(w.userId, [MOD], true, t2);
  const e = (await map()).get(KEY);
  check("on: the entry's `catchUp` at its instant, its „Nur T1“ switch and instant kept; on again writes nothing",
    on.ok && on.changed && on.on && again.ok && !again.changed && e?.catchUp === true && e.catchUpAt?.getTime() === t1.getTime() && e.on === true && e.at?.getTime() === t0.getTime(), await raw());
  const sem = [MOD, ANA, { semester: 3, subjectMain: "Statistik III" }];
  const all = await T.setCatchUp(w.userId, sem, true, t2);
  const m1 = await map();
  check("a semester: its modules in one write — the one already on keeps its instant, the new ones get this one",
    all.ok && all.changed && sem.every((x) => T.catchUpOn(m1, `${x.semester}|${x.subjectMain}`)) && m1.get(KEY)?.catchUpAt?.getTime() === t1.getTime()
    && m1.get(ANA_KEY)?.catchUpAt?.getTime() === t2.getTime() && m1.get(ANA_KEY)?.on === false && m1.size === 3, await raw());
  const same = await T.setCatchUp(w.userId, sem, true, t0), none = await T.setCatchUp(w.userId, [], true, t0);
  check("…the same again, or no module: nothing written", same.ok && !same.changed && none.ok && !none.changed);
  const off = await T.setCatchUp(w.userId, [MOD], false, t2);
  const m2 = await map();
  check("off for one module: only it reads off, its entry and instant kept (the shield's), „Nur T1“ still on",
    off.ok && off.changed && !off.on && !T.catchUpOn(m2, KEY) && m2.get(KEY)?.catchUp === false && m2.get(KEY)?.catchUpAt?.getTime() === t2.getTime() && T.t1OnlyOn(m2, KEY) && T.catchUpOn(m2, ANA_KEY));
  check("a bad module among them refuses the whole write", JSON.stringify(await T.setCatchUp(w.userId, [MOD, { semester: 3, subjectMain: " " }], true, t0))
    === JSON.stringify({ ok: false, status: 400, error: "not a module" }) && !T.catchUpOn(await map(), KEY));
  check("the switch's writer moves no memory row: every row byte-identical", (await rowsNow()) === before);
}

async function restore(prisma: Db, T: T1) {
  console.log("§24 the restore");
  const C = await import("../src/lib/concepts/concept-catch-up");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const w = await world(prisma, "catch-restore");
  const { T: day, at, date, userId } = w;
  const NOW = at(day, 10), none = new Map<string, never>();
  const L = await w.lecture(day - 21), A = await w.concept(L.id, "Median"), B = await w.concept(L.id, "Quantil");
  const parked = (ladder: number, extra: Record<string, unknown> = {}) => ({ phase: "new", sweepOnly: true, ladderDueDate: date(ladder), nextReviewDate: null, ...extra });
  const fid = async (c: typeof A, tier: "T1" | "T2" | "T3") => (await w.fact(c, tier)).id;
  const r = {
    t1: await w.row(A, await fid(A, "T1"), parked(day - 10)),                                               // a Friday: the ladder's own day
    t2: await w.row(A, await fid(A, "T2"), parked(day - 8, { tier: "T2" })),                                 // a Sunday: masked to the Monday after
    set: await w.row(A, `set-${userId}`, parked(day - 10, { unitKind: "set" })),
    rest: await w.row(A, await fid(A, "T1"), parked(day - 9, { focus: "rest" })),                           // a marker a strict switch left
    answered: await w.row(A, await fid(A, "T1"), { phase: "review", reps: 3, lastReviewAt: at(day - 20), sweepOnly: true, ladderDueDate: date(day - 5), nextReviewDate: null }),
    muted: await w.row(A, await fid(A, "T1"), parked(day - 10, { muted: true })),
    born: await w.row(A, await fid(A, "T2"), BORN_SWEEP),                                                   // no ladder day
    t3: await w.row(A, await fid(A, "T3"), parked(day - 10, { tier: "T3" })),
    waiting: await w.row(A, await fid(A, "T1"), { phase: "new", ladderDueDate: date(day - 2), nextReviewDate: date(day - 2) }),
    other: await w.row(B, await fid(B, "T1"), parked(day - 10, { ...ANA })),                                 // another module's
    otherT2: await w.row(B, await fid(B, "T2"), parked(day - 10, { ...ANA, tier: "T2" })),
  };
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const state = async (k: keyof typeof r) => { const x = await mem(r[k].id); return { sweepOnly: x.sweepOnly, next: x.nextReviewDate?.getTime() ?? null, ladder: x.ladderDueDate?.getTime() ?? null, version: x.version, focus: x.focus }; };
  const UNTOUCHED: (keyof typeof r)[] = ["answered", "muted", "born", "t3", "waiting", "other", "otherT2"];
  const snap = async () => Object.fromEntries(await Promise.all(UNTOUCHED.map(async (k) => [k, JSON.stringify(await mem(r[k].id))] as const)));
  const before = await snap(), v0 = { t1: (await state("t1")).version, t2: (await state("t2")).version };

  const counts = await C.parkedCounts(userId, none);
  check("parkedCounts: per module, exactly the rows the night parked before he ever answered them — not an answered, muted, born-sweep, T3 or waiting row",
    counts.get(KEY) === 4 && counts.get(ANA_KEY) === 2 && counts.size === 2, [...counts]);
  const t1Only = new Map([[ANA_KEY, { on: true, at: NOW }]]), paused = new Map([[KEY, { on: false, at: null, paused: true, pausedAt: NOW }]]);
  const past = new Map([[KEY, { on: false, at: null, past: true as const }]]);
  check("…less what another switch of the module rests: „Nur T1“ leaves its T2 row out, a paused or past module has no entry",
    (await C.parkedCounts(userId, t1Only)).get(ANA_KEY) === 1 && !(await C.parkedCounts(userId, paused)).has(KEY) && !(await C.parkedCounts(userId, past)).has(KEY)
    && (await C.parkedCounts(userId, paused)).get(ANA_KEY) === 2);

  const res = await C.restoreParked(userId, [MOD, MOD], NOW);
  const s = { t1: await state("t1"), t2: await state("t2"), set: await state("set"), rest: await state("rest") };
  check("restoreParked: the module's four rows are back — sweep-only off, one version step each, all four planned", res.restored === 4 && res.planned === 4
    && Object.values(s).every((x) => !x.sweepOnly) && s.t1.version === v0.t1 + 1 && s.t2.version === v0.t2 + 1, [res, s]);
  check("…the due day re-derived from the pristine intake day: its own instant on a study day, the Monday after for a Sunday — `ladderDueDate` untouched",
    s.t1.next === date(day - 10).getTime() && s.t1.ladder === date(day - 10).getTime() && s.t2.next === date(day - 7).getTime() && s.t2.ladder === date(day - 8).getTime()
    && s.set.next === date(day - 10).getTime() && s.rest.next === date(day - 9).getTime(), s);
  check("…the focus is written with it: the stale `rest` marker (no strict switch is on) is woken, by the focus writer's own step", s.rest.focus === "" && s.rest.version === v0.t1 + 2, s.rest);
  const after = await snap();
  check("…every other row byte-identical: answered, muted, born for the sweeps, T3, waiting, another module's", UNTOUCHED.every((k) => after[k] === before[k]), UNTOUCHED.filter((k) => after[k] !== before[k]));
  const again = await C.restoreParked(userId, [MOD], NOW);
  check("idempotent: a second run restores nothing, and the module has no parked count left", again.restored === 0 && again.planned === 0 && !(await C.parkedCounts(userId, none)).has(KEY));

  // „Nur T1“ on in the other module: its T2 row is restored too (the rest is a view) but does not reach his days
  await T.setT1Only(userId, { ...ANA, on: true }, NOW);
  const ana = await C.restoreParked(userId, [ANA], NOW);
  check("a module on „Nur T1“: both rows leave the parking, only the T1 row counts as planned", ana.restored === 2 && ana.planned === 1
    && !(await state("other")).sweepOnly && !(await state("otherT2")).sweepOnly, ana);

  // the library summary: `parked` beside the switch, `catchUp` only while on
  const lib0 = await world(prisma, "catch-lib");
  const LL = await lib0.lecture(lib0.T - 21), LC = await lib0.concept(LL.id, "Modus");
  for (let i = 0; i < 3; i++) await lib0.row(LC, (await lib0.fact(LC, "T1")).id, parked(lib0.T - 10));
  const flag = async () => (await fetchLibrarySummary(lib0.userId, NOW)).modules.find((x) => x.subjectMain === MOD.subjectMain) as { parked?: number; catchUp?: true } | undefined;
  const f0 = await flag();
  check("the library summary: `parked: 3` on the module, no `catchUp` key while off", f0?.parked === 3 && !!f0 && !("catchUp" in f0), f0);
  await T.setCatchUp(lib0.userId, [MOD], true, NOW);
  const libRes = await C.restoreParked(lib0.userId, [MOD], NOW), f1 = await flag();
  check("…switched on and restored: `catchUp: true`, no `parked` key", libRes.restored === 3 && libRes.planned === 3 && f1?.catchUp === true && !!f1 && !("parked" in f1), f1);

  // his attached Kontrollfragen keep a concept in the background: its restored T2 row goes there at once
  const F = await import("../src/lib/concepts/concept-focus-store");
  const g = await world(prisma, "catch-focus");
  const G1 = await g.lecture(g.T - 21), GA = await g.concept(G1.id, "Skalenniveau"), GB = await g.concept(G1.id, "Spannweite");
  const gr = {
    asked: await g.row(GA, (await g.fact(GA, "T1")).id, parked(g.T - 10)),
    bgT2: await g.row(GB, (await g.fact(GB, "T2")).id, parked(g.T - 10, { tier: "T2" })),
    bgT1: await g.row(GB, (await g.fact(GB, "T1")).id, parked(g.T - 10)),
    own: await g.row(GB, (await g.fact(GB, "T2")).id, { tier: "T2", phase: "new", ladderDueDate: date(g.T + 2), nextReviewDate: date(g.T + 2) }), // spaced: the focus sweeps it itself
  };
  await g.attach(G1.uploadId, mappingJson([G1.uploadId], [{ units: [GA.id] }]));
  await F.applyFocus(g.userId, MOD, NOW);
  const marks = async () => Object.fromEntries(await Promise.all(Object.entries(gr).map(async ([k, x]) => { const m = await mem(x.id); return [k, `${m.focus}|${m.sweepOnly}`] as const; })));
  const ownBefore = JSON.stringify(await mem(gr.own.id));
  check("before: the focus leaves a chronically parked row as it is (no marker), so those three count as parked — its own background row (`bg`) does not",
    JSON.stringify(await marks()) === JSON.stringify({ asked: "|true", bgT2: "|true", bgT1: "|true", own: "bg|true" }) && (await C.parkedCounts(g.userId, none)).get(KEY) === 3, await marks());
  const gres = await C.restoreParked(g.userId, [MOD], NOW);
  const bg = await mem(gr.bgT2.id);
  check("restored with the focus written at once: the asked concept's row is foreground, the background concept's T2 row is the focus's sweep again (`bg`, its ladder kept), its T1 row stays spaced",
    JSON.stringify(await marks()) === JSON.stringify({ asked: "fg|false", bgT2: "bg|true", bgT1: "|false", own: "bg|true" }) && bg.nextReviewDate === null && bg.ladderDueDate?.getTime() === date(g.T - 10).getTime(), await marks());
  check("…the row the focus already held in the background is byte-identical: „Aufholen“ never takes a row out of the focus's hands", JSON.stringify(await mem(gr.own.id)) === ownBefore);
  check("…`restored` counts all three, `planned` only the two in his days; nothing is left to count, and a second pass of the focus writes nothing",
    gres.restored === 3 && gres.planned === 2 && !(await C.parkedCounts(g.userId, none)).has(KEY) && F.focusWrites(await F.applyFocus(g.userId, MOD, NOW)) === 0, gres);
}

async function night(prisma: Db, T: T1) {
  console.log("§25 the night");
  const { demoteChronicDebt } = await import("../src/lib/team/team-night-upkeep");
  const w = await world(prisma, "catch-night");
  const { T: day, at, date, userId } = w;
  const L = await w.lecture(day - 30), A = await w.concept(L.id, "Varianz"), B = await w.concept(L.id, "Folge");
  const waiting = (extra: Record<string, unknown> = {}) => ({ phase: "new", ladderDueDate: date(day - 20), nextReviewDate: date(day - 20), ...extra });
  const mine = await w.row(A, (await w.fact(A, "T1")).id, waiting()), mineT2 = await w.row(A, (await w.fact(A, "T2")).id, waiting({ tier: "T2" }));
  const other = await w.row(B, (await w.fact(B, "T1")).id, waiting({ ...ANA }));
  const sweep = async (id: string) => (await prisma.conceptMemory.findUniqueOrThrow({ where: { id } })).sweepOnly;
  await T.setCatchUp(userId, [MOD], true, at(day - 1, 9));
  const n1 = await demoteChronicDebt(userId, day - 1, at(day, 2));
  check("on: the night parks nothing of the module — its T1 and T2 rows, both long past their days, stay; another module's row is parked as always",
    n1 === 1 && !(await sweep(mine.id)) && !(await sweep(mineT2.id)) && (await sweep(other.id)), n1);
  check("…and again the next night", (await demoteChronicDebt(userId, day, at(day + 1, 2))) === 0 && !(await sweep(mine.id)));
  await T.setCatchUp(userId, [MOD], false, at(day + 1, 9));
  const n2 = await demoteChronicDebt(userId, day + 3, at(day + 4, 2));
  check("off: the overdue days count from the switch, so the backlog is not parked at once", n2 === 0 && !(await sweep(mine.id)) && !(await sweep(mineT2.id)), n2);
  // T2 waits 7 study days, T1 10 (the policy): day + 1 is a Tuesday, the Sunday in between is no study day
  const n3 = await demoteChronicDebt(userId, day + 9, at(day + 10, 2));
  check("…a T2 row once its study days passed since the switch, the T1 row not yet", n3 === 1 && (await sweep(mineT2.id)) && !(await sweep(mine.id)), n3);
  const n4 = await demoteChronicDebt(userId, day + 13, at(day + 14, 2));
  check("…and the T1 row after its own", n4 === 1 && (await sweep(mine.id)), n4);
}

async function surface() {
  console.log("§26 the route, the card, the library, the hook");
  const src = fs.readFileSync("src/app/api/concepts/scope/route.ts", "utf8");
  const p = (x: string) => src.indexOf(x);
  check("the route: `catchUp` is read last, a body without a subject as the semester's; every „on“ restores, then the windows are re-planned",
    p("parseSemesterPausedRequest(body)") > 0 && p("parseSemesterPausedRequest(body)") < p("parseCatchUpRequest(body)") && p("parseCatchUpRequest(body)") < p("parseSemesterCatchUpRequest(body)")
    && p("setCatchUp(g.userId, catching,") > 0 && p("if (res.changed || (catching && res.on))") > 0
    && p("restoreParked(g.userId, catching, now)") > 0 && p("restoreParked(g.userId, catching, now)") < p("await recomputeUserWindows(")
    && p("{ ok: true, catchUp: res.on, restored }") > 0 && !/conceptMemory|\$transaction/.test(src), src.length);
  const { ConceptModuleCard } = await import("../src/components/concepts/ConceptModuleCard");
  type Props = import("../src/components/concepts/ConceptModuleCard").ConceptModuleCardProps;
  const noop = () => {};
  const mod = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 1, exams: [], profile: "confirmed", openProposals: 0, dormant: false,
    predecessor: null, backfillable: 0, backfill: null } as unknown as Props["module"];
  const rows = { details: {}, loadingDetails: new Set(), openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop,
    onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, onStop: noop, stopArmedId: null, onResume: noop } as unknown as Props["rows"];
  const html = (o: Partial<Props> = {}) => renderToStaticMarkup(h(ConceptModuleCard, { module: mod, lectures: [], language: "german", sections: { exam: true, lectures: false },
    onSection: noop, focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows, ...o }));
  const bodyOf = (s: string) => s.split('id="concept-module-3-Statistik-II-exam"')[1] ?? "";
  const off = html({ onPaused: noop, onCatchUp: noop, onT1Only: noop, parked: 312 }), offBody = bodyOf(off);
  check("the card, off: no chip; the switch between „Modul pausieren“ and „Nur T1 lernen“, unchecked, with its „?“ and, on screen, how many parked facts it brings back",
    !off.split("Prüfung &amp; Profil")[0].includes(">Aufholen</span>") && offBody.indexOf(">Modul pausieren</label>") < offBody.indexOf(">Aufholen</label>")
    && offBody.indexOf(">Aufholen</label>") < offBody.indexOf(">Nur T1 lernen</label>") && /data-tap="catchUp-only"/.test(offBody)
    && offBody.includes("wird hier nichts mehr geparkt") && offBody.includes("der Rest wartet") && offBody.includes("ruht weiter.")
    && offBody.includes('data-tap="catchUp-note" class="px-1 pb-2 -mt-1 text-[12.5px] leading-snug text-ink-600 tnum">312 geparkte Fakten kommen beim Einschalten zurück.</p>'), offBody.slice(0, 400));
  const on = html({ catchUp: true, onCatchUp: noop, onT1Only: noop });
  check("…on: the chip „Aufholen“, the switch checked, no count once nothing is parked; one fact reads in the singular; a count left while on says how to fetch it",
    on.split("Prüfung &amp; Profil")[0].includes('<span class="pill">Aufholen</span>') && /data-tap="catchUp-only"/.test(bodyOf(on)) && !bodyOf(on).includes("catchUp-note")
    && bodyOf(html({ onCatchUp: noop, parked: 1 })).includes(">1 geparkter Fakt kommt beim Einschalten zurück.</p>")
    && bodyOf(html({ catchUp: true, onCatchUp: noop, parked: 7 })).includes(">7 geparkte Fakten sind noch nicht zurück — aus- und wieder einschalten holt sie.</p>"));
  check("…English copy; without its handler no switch and the markup of before",
    html({ catchUp: true, onCatchUp: noop, language: "english" }).includes(">Catch up</label>") && html({ catchUp: true, language: "english" }).includes('<span class="pill">Catching up</span>')
    && bodyOf(html({ onCatchUp: noop, parked: 2, language: "english" })).includes(">2 parked facts return when you switch it on.</p>")
    && html({ catchUp: false }) === html() && !html().includes("Aufholen") && !html({ parked: 5 }).includes("geparkt"));
  const lib = fs.readFileSync("src/components/concepts/ConceptLibrary.tsx", "utf8"), hook = fs.readFileSync("src/hooks/useConceptProfiles.ts", "utf8");
  check("the library: „Semester aufholen (n)“ only while a module of the semester has parked facts, „Aufholen beenden“ once every module is on — one request for the semester",
    lib.includes("if (!all && !parked) return null;") && lib.includes('data-tap="semester-catch-up"') && lib.includes("`Semester aufholen (${parked})`") && lib.includes('"Aufholen beenden"')
    && lib.includes("p.setSemesterCatchUp(sem, on)") && hook.includes('setScope({ semester }, "catchUp", on)'));
  check("the hook: switched on, a toast says how many parked facts are back (the response's `restored`), none when nothing came back",
    hook.includes('if ((field === "catchUp" || field === "sprint") && on && back > 0)') && hook.includes("geparkte Fakten sind zurück in deinen Runden") && hook.includes("const back = r.body.restored ?? 0;"));
}

async function main() {
  const db = await openDb("concept-catch-up");
  try {
    // every import of the lib after `openDb` set the database (src/lib/db.ts builds its client at load)
    const T = await import("../src/lib/concepts/concept-t1-only");
    pure(T);
    await writer(db.prisma, T);
    await restore(db.prisma, T);
    await night(db.prisma, T);
    await surface();
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptt1only (-7, „Aufholen“): all checks passed");
  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
