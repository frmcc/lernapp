// @suite conceptt1only
// „Nur Kontrollfragen“ per module (owner, 2026-11-11), part 4 — the switch, the strict focus plan and its rows on the database
/*
 * npm run test:conceptt1only — parts 1–3: tests/test-concept-t1-only.ts, -2.ts, -3.ts. A throwaway SQLite (the harness of
 * suite conceptattachdb), no dotenv, no Turso, no model call; statistics only (root rule 12). This file:
 *   §10 the entry and the rule, pure (`src/lib/concepts/concept-t1-only.ts`): a map without the switch is byte-identical; `bg` and
 *       `rest` rows rest whatever their kind or tier, only while the switch is on; the shield of a stale `rest`; the request
 *   §11 the strict plan and one row's steps, pure (`src/lib/concepts/concept-focus-plan.ts`): Kern and T1 go to the background
 *       only in a strict module; what the sweep cannot take is put aside by its marker alone; off wakes it
 *   §12 the database (`concept-focus-store.ts › applyFocus`): on writes markers and no date; the planner, the library summary and
 *       the attach view follow, a mock asks no resting unit; a lecture without Kontrollfragen is untouched; off and a detach wake every row; the guard
 *   §13 chronic debt never demotes a resting row and counts a woken one from its wake; the route as text; the module card
 */
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BORN_SWEEP, MOD, check, failures, mappingJson, openDb, snapshot, snapshotDiff, world } from "./concept-attach-db-harness";

type T1 = typeof import("../src/lib/concepts/concept-t1-only");
type FP = typeof import("../src/lib/concepts/concept-focus-plan");
const KEY = `${MOD.semester}|${MOD.subjectMain}`;
const AT = "2026-11-11T09:00:00.000Z";

function pure(T: T1) {
  console.log("§10 the entry and the rule");
  const plain = JSON.stringify({ [KEY]: { on: true, at: AT } });
  check("a map without the switch round-trips byte-identical; with it the entry carries `focusOnly` and its instant",
    T.serializeT1Only(T.parseT1Only(plain)) === plain
    && T.serializeT1Only(T.parseT1Only(JSON.stringify({ [KEY]: { on: false, at: null, focusOnly: true, focusOnlyAt: AT } })))
      === JSON.stringify({ [KEY]: { on: false, at: null, focusOnly: true, focusOnlyAt: AT } }));
  const strict = T.parseT1Only(JSON.stringify({ [KEY]: { on: false, at: null, focusOnly: true, focusOnlyAt: AT } }));
  const off = T.parseT1Only(JSON.stringify({ [KEY]: { on: false, at: null, focusOnly: false, focusOnlyAt: AT } }));
  const both = T.parseT1Only(JSON.stringify({ [KEY]: { on: true, at: AT, focusOnly: true, focusOnlyAt: AT } }));
  check("lenient: a non-boolean `focusOnly` is left out, the entry kept", T.parseT1Only(JSON.stringify({ [KEY]: { on: true, at: AT, focusOnly: "ja" } })).get(KEY)?.focusOnly === undefined
    && T.focusOnlyOn(strict, KEY) && !T.focusOnlyOn(off, KEY) && !T.t1OnlyOn(strict, KEY));
  const row = (o: Partial<{ semester: number; subjectMain: string; unitKind: string; tier: string; focus: string; sweepOnly: boolean }> = {}) =>
    ({ semester: MOD.semester, subjectMain: MOD.subjectMain, unitKind: "fact", tier: "T1", focus: "", sweepOnly: false, ...o });
  check("on: a `bg` or `rest` row rests — a T1 fact, a core, a procedure, a sweep-only one; an unmarked or foreground row never",
    ["bg", "rest"].every((focus) => T.restsUnderT1Only(row({ focus }), strict) && T.restsUnderT1Only(row({ focus, unitKind: "core" }), strict)
      && T.restsUnderT1Only(row({ focus, unitKind: "procedure", tier: "T3" }), strict) && T.restsUnderT1Only(row({ focus, sweepOnly: true }), strict))
    && ["", "fg", "up", "add"].every((focus) => !T.restsUnderT1Only(row({ focus }), strict)) && !T.restsUnderT1Only(row({ tier: "T2" }), strict));
  check("…switched off, another module or another semester: nothing rests; with „Nur T1“ too, a plain T2 row rests by that rule",
    !T.restsUnderT1Only(row({ focus: "rest" }), off) && !T.restsUnderT1Only(row({ focus: "rest", subjectMain: "Analysis I" }), strict)
    && !T.restsUnderT1Only(row({ focus: "rest", semester: 4 }), strict) && T.restsUnderT1Only(row({ tier: "T2" }), both) && T.restsUnderT1Only(row({ focus: "rest" }), both)
    && !T.restsUnderT1Only(row({}), both));
  const rows = [row({ focus: "rest" }), row({})];
  check("withoutResting filters under this switch alone; the same array while it is off", T.withoutResting(rows, strict).length === 1 && T.withoutResting(rows, off) === rows);
  check("the shield: a stale `rest` marker of a module switched off counts from that switch; on, unmarked or never switched: none",
    T.t1OnlyShieldSince(row({ focus: "rest" }), off)?.toISOString() === AT && T.t1OnlyShieldSince(row({ focus: "rest" }), strict) === null
    && T.t1OnlyShieldSince(row({}), off) === null && T.t1OnlyShieldSince(row({ focus: "rest" }), T.parseT1Only(plain)) === null);
  const R = T.parseFocusOnlyRequest;
  check("the route's second body: {semester, subjectMain, focusOnly}; a `t1Only` body is not it",
    JSON.stringify(R({ semester: 3, subjectMain: "Statistik II", focusOnly: true })) === JSON.stringify({ semester: 3, subjectMain: "Statistik II", on: true })
    && [null, {}, { semester: 3, subjectMain: "Statistik II", t1Only: true }, { semester: 3, subjectMain: "Statistik II", focusOnly: "true" }, { semester: 3.5, subjectMain: "S", focusOnly: true }]
      .every((b) => R(b) === null) && T.parseT1OnlyRequest({ semester: 3, subjectMain: "S", focusOnly: true }) === null);
}

function plan(P: FP, mappingOf: typeof import("../src/lib/concepts/concept-attach").mappingOf) {
  console.log("§11 the strict plan and one row's steps");
  const c = (id: string, o: Partial<{ lectureId: string; kern: boolean; tier: string; name: string }> = {}) =>
    [id, { id, lectureId: "L1", mergedIntoId: null, kern: false, name: `Begriff ${id}`, cardKind: "Definition", tier: "T2", ...o }] as const;
  const concepts = new Map([c("A"), c("B"), c("T", { tier: "T1" }), c("K", { kern: true }), c("X", { lectureId: "L2", tier: "T1" })]);
  const inputs = (strict: boolean, kind: "kontrollfragen" | "seminar" = "kontrollfragen", units = ["A"]) => ({
    ...(strict ? { strict: true } : {}),
    attachments: [{ id: "att", kind, uploadId: "U1", focusOn: true, mapping: mappingOf(mappingJson(["U1"], [{ units }])) }],
    lecturesOf: new Map([["U1", ["L1"]]]), concepts, onSlide: new Map<string, string[]>(), dependsOn: new Map([["A", ["K"]]]),
  });
  const bg = (i: Parameters<FP["focusPlan"]>[0]) => [...P.focusPlan(i).bg].sort().join(",");
  check("as always: the T2 concept goes to the background, T1 and Kern stay", bg(inputs(false)) === "B" && bg({ ...inputs(false), dependsOn: new Map() }) === "B");
  check("strict: T1 and Kern go too — never the foreground, its prerequisite or another lecture's concept",
    bg({ ...inputs(true), dependsOn: new Map() }) === "B,K,T" && bg(inputs(true)) === "B,T" && P.focusPlan(inputs(true)).fg.has("A"));
  check("strict: the guard still holds (no question hits the lecture: nothing rests); a seminar never makes a background",
    bg(inputs(true, "kontrollfragen", ["X"])) === "" && P.focusPlan(inputs(true, "kontrollfragen", ["X"])).guardOff.has("att") && bg(inputs(true, "seminar")) === "");

  const row = (o: Partial<Parameters<FP["focusWrite"]>[0]> = {}) =>
    ({ unitKind: "fact", focus: "", sweepOnly: false, muted: false, ladderDueDate: new Date(AT), phase: "review", tier: "T2", ...o });
  const step = (r: ReturnType<typeof row>, desired: "" | "fg" | "bg", kern = false, strict = true) => JSON.stringify(P.focusWrite(r, desired, kern, strict));
  const REST = JSON.stringify({ kind: "rest", keepUpdatedAt: false }), NONE = JSON.stringify({ kind: "none" });
  const wake = (focus: string, keep = false) => JSON.stringify({ kind: "wake", focus, keepUpdatedAt: keep });
  check("without the switch every step is the old one (T1, Kern, a core, a learning row: nothing)",
    [row({ tier: "T1" }), row({ unitKind: "core" }), row({ phase: "learning" })].every((r) => step(r, "bg", false, false) === NONE) && step(row(), "bg", true, false) === NONE
    && step(row(), "bg", false, false) === JSON.stringify({ kind: "sweep" }) && step(row({ focus: "fg", tier: "T1" }), "bg", false, false) === JSON.stringify({ kind: "mark", focus: "", keepUpdatedAt: false }));
  check("strict: an eligible T2 row is swept as always; T1, a Kern's row, its core, a procedure and a learning row are put aside",
    step(row(), "bg") === JSON.stringify({ kind: "sweep" }) && [row({ tier: "T1" }), row({ unitKind: "core" }), row({ unitKind: "procedure" }), row({ phase: "learning" }),
      row({ focus: "fg", tier: "T1" }), row({ ladderDueDate: null })].every((r) => step(r, "bg") === REST) && step(row(), "bg", true) === REST);
  check("…a sweep-only row (chronic or born so) too, its `updatedAt` kept; nothing without a background wish",
    step(row({ sweepOnly: true }), "bg") === JSON.stringify({ kind: "rest", keepUpdatedAt: true }) && step(row({ tier: "T1" }), "") === NONE && step(row({ unitKind: "core" }), "fg") === NONE);
  check("a `rest` row: stays while the wish holds, is swept once eligible, wakes when the wish or the switch goes (to `fg` for a foreground wish)",
    step(row({ focus: "rest", tier: "T1" }), "bg") === NONE && step(row({ focus: "rest" }), "bg") === JSON.stringify({ kind: "sweep" })
    && step(row({ focus: "rest", tier: "T1" }), "") === wake("") && step(row({ focus: "rest", tier: "T1" }), "bg", false, false) === wake("")
    && step(row({ focus: "rest", tier: "T1" }), "fg") === wake("fg") && step(row({ focus: "rest", unitKind: "core" }), "", true) === wake("")
    && step(row({ focus: "rest", unitKind: "core" }), "bg", true) === NONE && step(row({ focus: "rest", sweepOnly: true }), "fg") === wake("", true));
  const now = new Date(AT), kept = new Date("2026-10-01T08:00:00.000Z");
  check("what a rest or wake writes: the marker and `focusAt`, never a date or `sweepOnly`; a sweep-only row keeps its `updatedAt`",
    JSON.stringify(P.focusData({ kind: "rest", keepUpdatedAt: false }, { now })) === JSON.stringify({ focus: "rest", focusAt: now })
    && JSON.stringify(P.focusData({ kind: "wake", focus: "", keepUpdatedAt: true }, { now, updatedAt: kept })) === JSON.stringify({ focus: "", focusAt: now, updatedAt: kept })
    && JSON.stringify(P.focusData({ kind: "wake", focus: "fg", keepUpdatedAt: false }, { now })) === JSON.stringify({ focus: "fg", focusAt: now }));
}

async function database({ prisma }: Awaited<ReturnType<typeof openDb>>, T: T1) {
  const F = await import("../src/lib/concepts/concept-focus-store");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
  const { demoteChronicDebt } = await import("../src/lib/team/team-night-upkeep");
  const { assembleMock } = await import("../src/lib/concepts/concept-mock-blueprint");

  console.log("§12 the database");
  const w = await world(prisma, "strict");
  const { T: day, at, date, userId } = w;
  const reviewed = (last: number, ladder: number, s: number) =>
    ({ stability: s, reps: 3, lastReviewAt: at(last), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladder), nextReviewDate: date(ladder) });
  const learning = { tier: "T2", phase: "learning", ladderDueDate: date(day + 1), nextReviewDate: date(day + 1) };
  const L1 = await w.lecture(day - 14), L2 = await w.lecture(day - 7, "Lagemaße");
  const A = await w.concept(L1.id, "Skalenniveau"), B = await w.concept(L1.id, "Median"), K = await w.concept(L1.id, "Mittelwert", { kern: true });
  const KA = await w.concept(L1.id, "Varianz", { kern: true }), C = await w.concept(L2.id, "Quantil");
  const f = { a: await w.fact(A, "T1"), b1: await w.fact(B, "T1"), b2: await w.fact(B, "T2"), b3: await w.fact(B, "T2"), b4: await w.fact(B, "T1"), b5: await w.fact(B, "T2"),
    k: await w.fact(K, "T1"), ka: await w.fact(KA, "T1"), c1: await w.fact(C, "T1"), c2: await w.fact(C, "T2") };
  const r = {
    a1: await w.row(A, f.a.id, reviewed(day - 3, day + 3, 6)),                                              // asked: foreground
    b1: await w.row(B, f.b1.id, reviewed(day - 3, day + 2, 6)),                                             // a T1 fact no question asks
    b2: await w.row(B, f.b2.id, { tier: "T2", ...reviewed(day - 3, day + 4, 5) }),                          // an eligible T2 row: the background as always
    b3: await w.row(B, f.b3.id, learning),                                                                  // still learning
    b4: await w.row(B, f.b4.id, { ...reviewed(day - 20, day - 5, 2), sweepOnly: true, nextReviewDate: null }), // chronic debt
    b5: await w.row(B, f.b5.id, BORN_SWEEP),                                                                // born sweep-only
    kc: await w.row(K, K.id, { unitKind: "core", ...reviewed(day - 3, day + 8, 5) }),                        // a Kern no question asks: its core …
    kf: await w.row(K, f.k.id, reviewed(day - 3, day + 5, 5)),                                              // … and its fact
    kac: await w.row(KA, KA.id, { unitKind: "core", ...reviewed(day - 3, day + 6, 5) }),                     // an asked Kern
    kaf: await w.row(KA, f.ka.id, reviewed(day - 3, day + 5, 5)),
    c1: await w.row(C, f.c1.id, reviewed(day - 2, day + 1, 4)),                                             // another lecture, no Kontrollfragen
    c2: await w.row(C, f.c2.id, learning),
  };
  const exam = await w.exam(day + 40);
  await w.attach(L1.uploadId, mappingJson([L1.uploadId], [{ units: [A.id, KA.id] }]));
  const NOW = at(day, 10), ON = { ...MOD, on: true }, OFF_ = { ...MOD, on: false };
  const focusOf = async () => Object.fromEntries(await Promise.all(Object.entries(r).map(async ([k, x]) => [k, (await prisma.conceptMemory.findUniqueOrThrow({ where: { id: x.id } })).focus] as const)));
  const marks = async () => { const m = await focusOf(); return Object.keys(r).filter((k) => m[k] !== "").map((k) => `${k}:${m[k]}`).join(" "); };
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });

  await F.applyFocus(userId, MOD, NOW);
  const before = await snapshot(prisma, userId), chronicAt = (await mem(r.b4.id)).updatedAt.getTime();
  check("as always: the asked rows are foreground, the eligible T2 row background — T1, the Kern, a learning and a sweep-only row untouched", await marks() === "a1:fg b2:bg kaf:fg", await marks());

  const set = await T.setFocusOnly(userId, ON, NOW);
  const again = await T.setFocusOnly(userId, ON, at(day, 11));
  const stored = JSON.parse((await prisma.appConfig.findUniqueOrThrow({ where: { userId } })).conceptT1Only as string)[KEY];
  check("the switch: one write, idempotent, no „Nur T1“ instant made", set.ok && set.changed && again.ok && !again.changed
    && JSON.stringify(stored) === JSON.stringify({ on: false, at: null, focusOnly: true, focusOnlyAt: NOW.toISOString() }), stored);
  const on = await F.applyFocus(userId, MOD, NOW);
  check("on: every row of the lecture no question asks is put aside — T1, learning, chronic, born sweep-only, the Kern's core and fact; the asked Kern's core and the other lecture untouched",
    await marks() === "a1:fg b1:rest b2:bg b3:rest b4:rest b5:rest kc:rest kf:rest kaf:fg" && on.marked === 6 && on.swept === 0, [await marks(), on]);
  check("…and no date, tier, phase or `sweepOnly` moved (the chronic row's `updatedAt` kept)", snapshotDiff(before, await snapshot(prisma, userId)).length === 0
    && (await mem(r.b4.id)).updatedAt.getTime() === chronicAt && (await mem(r.b1.id)).focusAt?.getTime() === NOW.getTime(), snapshotDiff(before, await snapshot(prisma, userId)));
  check("a second pass writes nothing", F.focusWrites(await F.applyFocus(userId, MOD, NOW)) === 0);

  const map = await T.readT1OnlySafely(userId, NOW);
  const all = await prisma.conceptMemory.findMany({ where: { userId } });
  const resting = Object.keys(r).filter((k) => T.restsUnderT1Only(all.find((x) => x.id === r[k as keyof typeof r].id) as (typeof all)[number], map)).join(" ");
  check("the rule rests exactly those rows and the background", resting === "b1 b2 b3 b4 b5 kc kf", resting);
  // both switches of the module on: the lecture with Kontrollfragen keeps its foreground and the asked Kern, the other one its T1
  const bothOn = new Map([[KEY, { on: true, at: NOW, focusOnly: true, focusOnlyAt: NOW }]]);
  const restingBoth = Object.keys(r).filter((k) => T.restsUnderT1Only(all.find((x) => x.id === r[k as keyof typeof r].id) as (typeof all)[number], bothOn)).join(" ");
  check("with „Nur T1“ on too: the same rows rest, and the other lecture's T2 row with them — foreground, asked Kern and its T1 fact stay", restingBoth === "b1 b2 b3 b4 b5 kc kf c2", restingBoth);
  const planned = new Set((await loadPlanData(userId, NOW, day + 10)).rows.map((x) => x.id));
  check("the planner reads the foreground, the asked Kern and the other lecture — none of the resting rows",
    [r.a1, r.kac, r.kaf, r.c1, r.c2].every((x) => planned.has(x.id)) && [r.b1, r.b2, r.b3, r.kc, r.kf].every((x) => !planned.has(x.id)), [...planned].length);
  const summary = (await fetchLibrarySummary(userId, NOW)).modules.find((m) => m.subjectMain === MOD.subjectMain);
  const view = await attachView(userId, L1.id, { uniPortal: false, now: NOW });
  check("the library summary carries `focusOnly`; the attach view is strict, its background names the T1 concept and the Kern, no exam line",
    summary?.focusOnly === true && summary?.t1Only === undefined && view?.focus.strict === true && view.focus.bg.map((x) => x.name).join(",") === "Median,Mittelwert"
    && view.noExam === false && (await attachView(userId, L2.id, { uniPortal: false, now: NOW }))?.focus.strict === true, view?.focus);

  // eight single-choice slots over twelve units: without the switch some go to rows it rests
  await prisma.conceptModuleProfile.create({ data: { userId, ...MOD, examId: exam.id, formatMix: JSON.stringify({ sc: 100 }), durationMin: 8, confirmedAt: NOW } });
  const mock = await prisma.conceptMock.create({ data: { userId, ...MOD, examId: exam.id, plannedDay: date(day + 33), status: "planned", durationMin: 8 } });
  const slots = async () => (await assembleMock(userId, mock.id, NOW))?.blueprint.slots.map((x) => x.unitId) ?? [];
  const RESTING = new Set([f.b1.id, f.b2.id, f.b3.id, f.b4.id, f.b5.id, K.id, f.k.id]);
  const strictMock = await slots();
  check("a mock assembled now asks none of the resting units", strictMock.length > 0 && strictMock.every((id) => !RESTING.has(id)), strictMock.length);

  const NOON = at(day, 12);
  await T.setFocusOnly(userId, OFF_, NOON);
  const off = await F.applyFocus(userId, MOD, NOON);
  check("off: every row put aside wakes with `focusAt` stamped, the background stays the background, no date moved",
    await marks() === "a1:fg b2:bg kaf:fg" && off.marked === 6 && (await mem(r.kc.id)).focusAt?.getTime() === NOON.getTime()
    && (await mem(r.b4.id)).updatedAt.getTime() === chronicAt && snapshotDiff(before, await snapshot(prisma, userId)).length === 0, [await marks(), off]);
  await prisma.conceptMock.update({ where: { id: mock.id }, data: { blueprint: "{}", status: "planned" } });
  const plainMock = await slots();
  check("…assembled with the switch off it asks them again", plainMock.some((id) => RESTING.has(id)), plainMock.length);

  console.log("§13 chronic debt, a detach, the guard");
  await T.setFocusOnly(userId, ON, at(day, 13));
  await F.applyFocus(userId, MOD, at(day, 13));
  const demoted = await demoteChronicDebt(userId, day + 20, at(day + 21, 3));
  check("the night demotes the other lecture's waiting T2 row, never the resting one", demoted === 1 && (await mem(r.c2.id)).sweepOnly && !(await mem(r.b3.id)).sweepOnly, demoted);
  const t1 = await T.setT1Only(userId, ON, at(day + 21, 9));
  const both = JSON.parse((await prisma.appConfig.findUniqueOrThrow({ where: { userId } })).conceptT1Only as string)[KEY];
  check("„Nur T1“ beside it keeps the entry's `focusOnly`", t1.ok && t1.changed && both.on === true && both.focusOnly === true && both.focusOnlyAt === at(day, 13).toISOString(), both);
  await T.setT1Only(userId, OFF_, at(day + 21, 9));
  await prisma.appConfig.update({ where: { userId }, data: { conceptT1Only: JSON.stringify({ [KEY]: { on: false, at: null, focusOnly: true, focusOnlyAt: AT } }) } }); // no „Nur T1“ shield in the way
  const LATER = at(day + 21, 10);
  await T.setFocusOnly(userId, OFF_, LATER);
  await F.applyFocus(userId, MOD, LATER);
  const soon = await demoteChronicDebt(userId, day + 23, at(day + 24, 3));
  const later = await demoteChronicDebt(userId, day + 40, at(day + 41, 3));
  check("a woken row counts its overdue days from the wake: not demoted two days later, demoted once it waited again",
    soon === 0 && later >= 1 && (await mem(r.b3.id)).sweepOnly, [soon, later]);

  await T.setFocusOnly(userId, ON, at(day + 41, 9));
  await F.applyFocus(userId, MOD, at(day + 41, 9));
  await prisma.conceptAttachment.updateMany({ where: { userId }, data: { focusOn: false, version: { increment: 1 } } });
  await F.applyFocus(userId, MOD, at(day + 41, 10));
  check("a detach under the switch wakes every row and restores the background: no marker is left", (await prisma.conceptMemory.count({ where: { userId, focus: { not: "" } } })) === 0, await marks());

  const g = await world(prisma, "guard");
  const G1 = await g.lecture(g.T - 14), GB = await g.concept(G1.id, "Median"), gf = await g.fact(GB, "T1");
  const grow = await g.row(GB, gf.id, { stability: 4, reps: 2, ladderDueDate: g.date(g.T + 2), nextReviewDate: g.date(g.T + 2) });
  await g.attach(G1.uploadId, mappingJson([G1.uploadId], [{ units: [] }]));
  await T.setFocusOnly(g.userId, ON, g.at(g.T));
  const guarded = await F.applyFocus(g.userId, MOD, g.at(g.T));
  check("the guard: a Kontrollfragen file that hits nothing of the lecture rests nothing, strict or not", F.focusWrites(guarded) === 0 && (await mem(grow.id)).focus === "");
  await T.setT1Only(g.userId, ON, g.at(g.T, 11));
  await T.setFocusOnly(g.userId, OFF_, g.at(g.T, 12));
  const kept = JSON.parse((await prisma.appConfig.findUniqueOrThrow({ where: { userId: g.userId } })).conceptT1Only as string)[KEY];
  check("the other way round: switching „Nur Kontrollfragen“ keeps „Nur T1“ and its instant",
    JSON.stringify(kept) === JSON.stringify({ on: true, at: g.at(g.T, 11).toISOString(), focusOnly: false, focusOnlyAt: g.at(g.T, 12).toISOString() }), kept);
}

async function surface() {
  const src = fs.readFileSync("src/app/api/concepts/scope/route.ts", "utf8");
  const p = (s: string) => src.indexOf(s);
  check("the route: a `t1Only` body first, else `focusOnly`; that switch has the focus writer mark the rows before the windows are re-planned",
    p("parseT1OnlyRequest(body)") > 0 && p("parseT1OnlyRequest(body)") < p("parseFocusOnlyRequest(body)") && p("setFocusOnly") > 0
    && p("if (strict) await applyFocus(") > 0 && p("if (strict) await applyFocus(") < p("await recomputeUserWindows("), src.length);
  const { ConceptModuleCard } = await import("../src/components/concepts/ConceptModuleCard");
  type Props = import("../src/components/concepts/ConceptModuleCard").ConceptModuleCardProps;
  const noop = () => {};
  const summary = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 1, exams: [], profile: "confirmed", openProposals: 0, dormant: false,
    predecessor: null, backfillable: 0, backfill: null } as unknown as Props["module"];
  const rows = { details: {}, loadingDetails: new Set(), openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop,
    onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, onStop: noop, stopArmedId: null, onResume: noop } as unknown as Props["rows"];
  const html = (o: Partial<Props>) => renderToStaticMarkup(h(ConceptModuleCard, { module: summary, lectures: [], language: "german", sections: { exam: true, lectures: false }, onSection: noop,
    focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows, onT1Only: noop, onFocusOnly: noop, ...o }));
  const on = html({ focusOnly: true }), offHtml = html({});
  const sw = (s: string) => /<button[^>]*data-tap="focus-only"[^>]*>/.exec(s)?.[0] ?? "";
  check("the card: the chip „Nur Kontrollfragen“ only while on; its switch below „Nur T1 lernen“ with its own line, checked while on, busy with the other",
    on.includes(">Nur Kontrollfragen</span>") && !offHtml.includes(">Nur Kontrollfragen</span>") && sw(on).includes('aria-checked="true"') && sw(offHtml).includes('aria-checked="false"')
    && on.indexOf('data-tap="t1-only"') > 0 && on.indexOf('data-tap="t1-only"') < on.indexOf('data-tap="focus-only"') && on.includes("auch T1 und Kern")
    && sw(html({ t1OnlyBusy: true })).includes('aria-busy="true"') && !html({ onFocusOnly: undefined }).includes('data-tap="focus-only"'));
}

async function main() {
  const db = await openDb("concept-focus-only");   // before any import of src/lib/db.ts
  try {
    const T = await import("../src/lib/concepts/concept-t1-only");
    pure(T);
    plan(await import("../src/lib/concepts/concept-focus-plan"), (await import("../src/lib/concepts/concept-attach")).mappingOf);
    await database(db, T);
  } finally {
    await db.close();
  }
  await surface();
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptt1only (tests/test-concept-t1-only-4.ts: „Nur Kontrollfragen“): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
