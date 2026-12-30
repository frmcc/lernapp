// @suite conceptt1only
// „Modul pausieren“ per module and semester (owner, 2026-11-24), the fourth switch of the entry — rule, writer, planner, views, surface
/*
 * npm run test:conceptt1only — harness: tests/concept-t1-only-harness.ts. This file:
 *   §18 the pause, pure (`src/lib/concepts/concept-t1-only.ts`): parse and serialize beside the other switches, EVERY row of a
 *       paused module rests (core, T1 and a focus row too), the shield after its end, the two request shapes
 *   §19 the writer: one module, a semester's modules in ONE compare-and-set, idempotent, the other switches kept, no memory row moved
 *   §20 the planner and the day view: no candidate, no mock, no debt line of a paused module; its name in `paused`; off = as before
 *   §21 the library summary's `paused`, the route's branches, the card's chip and switch, the day panel's line
 */
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { ANA, STAT, check, failures, keyOf, memorySnapshot, withDb, world } from "./concept-t1-only-harness";

type T1 = typeof import("../src/lib/concepts/concept-t1-only");

function pure(T: T1) {
  console.log("§18 the pause, pure");
  const at = "2026-11-24T09:00:00.000Z", later = "2026-12-01T09:00:00.000Z";
  const m = T.parseT1Only(JSON.stringify({ "3|Statistik II": { on: false, at: null, paused: true, pausedAt: at }, "3|Analysis I": { on: true, at, paused: false, pausedAt: later },
    "4|Stochastik": { on: false, at: null, paused: "yes" } }));
  check("parse: `paused` with its instant beside the other switches; a non-boolean one is left out of the entry",
    m.get("3|Statistik II")?.paused === true && m.get("3|Statistik II")?.pausedAt?.toISOString() === at && m.get("3|Analysis I")?.paused === false
    && m.get("4|Stochastik")?.paused === undefined, [...m]);
  check("serialize: round-trips; an entry never paused carries no `paused` key (byte-identical to before)",
    T.serializeT1Only(T.parseT1Only(T.serializeT1Only(m))) === T.serializeT1Only(m) && !("paused" in JSON.parse(T.serializeT1Only(m) as string)["4|Stochastik"])
    && T.serializeT1Only(new Map([["3|Statistik II", { on: true, at: new Date(at) }]])) === JSON.stringify({ "3|Statistik II": { on: true, at } }));
  const row = (o: Partial<{ semester: number; subjectMain: string; unitKind: string; tier: string; focus: string; sweepOnly: boolean }> = {}) =>
    ({ ...STAT, unitKind: "fact", tier: "T2", focus: "", sweepOnly: false, ...o });
  check("paused: EVERY row of the module rests — a T2 fact, a T1 fact, a core, a set, a procedure, a row in the focus of his Kontrollfragen",
    T.pausedOn(m, keyOf(STAT)) && [row(), row({ tier: "T1" }), row({ unitKind: "core", tier: "T1" }), row({ unitKind: "set" }), row({ unitKind: "procedure", tier: "T3" }),
      row({ focus: "fg" }), row({ focus: "up", tier: "T1" }), row({ focus: "add", tier: "T3" })].every((r) => T.restsUnderT1Only(r, m)));
  check("…another module, the module's other semester and one whose pause ended: as their other switches say",
    !T.pausedOn(m, keyOf(ANA)) && !T.restsUnderT1Only(row({ ...ANA, tier: "T1" }), m) && T.restsUnderT1Only(row(ANA), m) /* Analysis I is on „Nur T1“ */
    && !T.restsUnderT1Only(row({ semester: 4 }), m) && !T.restsUnderT1Only(row({ semester: 4, subjectMain: "Stochastik" }), m));
  const rows = [row(), row({ tier: "T1" }), row({ unitKind: "core", tier: "T1" }), row({ ...ANA, tier: "T1" })];
  check("withoutResting: a paused module leaves no row; the others stay", T.withoutResting(rows, m).length === 1 && T.withoutResting(rows, m)[0].subjectMain === ANA.subjectMain);
  const ended = new Map([[keyOf(STAT), { on: false, at: null, paused: false, pausedAt: new Date(later) }]]);
  check("the shield: once the pause ended, every row of the module counts its overdue days from that instant — a T1 row and a core too; while paused: none",
    [row(), row({ tier: "T1" }), row({ unitKind: "core", tier: "T1" }), row({ focus: "fg" })].every((r) => T.t1OnlyShieldSince(r, ended)?.toISOString() === later)
    && T.t1OnlyShieldSince(row(), m) === null && T.t1OnlyShieldSince(row(ANA), ended) === null);
  const both = new Map([[keyOf(STAT), { on: false, at: new Date(later), paused: false, pausedAt: new Date(at) }]]);
  check("…with a „Nur T1“ switch-off beside it, the later of the two instants", T.t1OnlyShieldSince(row(), both)?.toISOString() === later
    && T.t1OnlyShieldSince(row({ tier: "T1" }), both)?.toISOString() === at);
  const R = T.parsePausedRequest, S = T.parseSemesterPausedRequest;
  check("the route's bodies: {semester, subjectMain, paused} for a module, {semester, paused} for a semester — each refuses the other's shape",
    JSON.stringify(R({ semester: 3, subjectMain: "Statistik II", paused: true })) === JSON.stringify({ semester: 3, subjectMain: "Statistik II", on: true })
    && JSON.stringify(S({ semester: 3, paused: false })) === JSON.stringify({ semester: 3, on: false })
    && R({ semester: 3, paused: true }) === null && S({ semester: 3, subjectMain: "Statistik II", paused: true }) === null
    && [null, [], {}, { semester: 3 }, { semester: 3.5, paused: true }, { semester: -1, paused: true }, { semester: "3", paused: true }, { semester: 3, paused: "true" },
      { semester: 1000, paused: true }].every((b) => S(b) === null)
    && T.parseT1OnlyRequest({ semester: 3, subjectMain: "S", paused: true }) === null);
}

async function writer(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§19 the writer");
  const w = await world(db, "pause-writer", TUE, date);
  const s = await w.module(STAT);
  await s.fact("Varianz", "T1");
  const before = await memorySnapshot(db, w.userId);
  const raw = async () => (await db.appConfig.findUnique({ where: { userId: w.userId } }))?.conceptT1Only ?? null;
  const map = async () => T.parseT1Only(await raw());
  const t0 = new Date("2026-11-24T09:00:00.000Z"), t1 = new Date("2026-11-25T09:00:00.000Z"), t2 = new Date("2026-11-26T09:00:00.000Z");
  const offNever = await T.setPaused(w.userId, { ...STAT, on: false }, t0);
  check("ending a pause that never began writes nothing", offNever.ok && !offNever.changed && (await raw()) === null);
  await T.setT1Only(w.userId, { ...STAT, on: true }, t0);
  const on = await T.setPaused(w.userId, { ...STAT, on: true }, t1), again = await T.setPaused(w.userId, { ...STAT, on: true }, t2);
  const e = (await map()).get(keyOf(STAT));
  check("paused: the entry's `paused` at its instant, its „Nur T1“ switch and instant kept; paused again writes nothing",
    on.ok && on.changed && again.ok && !again.changed && e?.paused === true && e.pausedAt?.getTime() === t1.getTime() && e.on === true && e.at?.getTime() === t0.getTime(), await raw());
  const sem = [STAT, ANA, { semester: 3, subjectMain: "Statistik III", moduleCode: "M6" }];
  const all = await T.setSemesterPaused(w.userId, sem, true, t2);
  const m1 = await map();
  check("a semester: its modules paused in one write — the one already paused keeps its instant, the new ones get this one, each a plain entry",
    all.ok && all.changed && sem.every((x) => T.pausedOn(m1, keyOf(x))) && m1.get(keyOf(STAT))?.pausedAt?.getTime() === t1.getTime()
    && m1.get(keyOf(ANA))?.pausedAt?.getTime() === t2.getTime() && m1.get(keyOf(ANA))?.on === false && m1.get(keyOf(ANA))?.at === null && m1.size === 3, await raw());
  const same = await T.setSemesterPaused(w.userId, sem, true, t0), none = await T.setSemesterPaused(w.userId, [], true, t0);
  check("…the same again, or a semester without a module: nothing written", same.ok && !same.changed && none.ok && !none.changed);
  const one = await T.setPaused(w.userId, { ...ANA, on: false }, t2);
  const m2 = await map();
  check("one module taken out of the paused semester: only it reads off, its entry kept (the shield's instant)",
    one.ok && one.changed && !T.pausedOn(m2, keyOf(ANA)) && m2.get(keyOf(ANA))?.paused === false && T.pausedOn(m2, keyOf(STAT)) && T.pausedOn(m2, "3|Statistik III"));
  const back = await T.setSemesterPaused(w.userId, sem, false, t2);
  const m3 = await map();
  check("the semester resumed: none paused, „Nur T1“ of Statistik II still on", back.ok && back.changed && sem.every((x) => !T.pausedOn(m3, keyOf(x))) && T.t1OnlyOn(m3, keyOf(STAT)));
  check("a bad module among them refuses the whole write", JSON.stringify(await T.setSemesterPaused(w.userId, [STAT, { semester: 3, subjectMain: " " }], true, t0))
    === JSON.stringify({ ok: false, status: 400, error: "not a module" }) && !T.pausedOn(await map(), keyOf(STAT)));
  check("no memory row was read into a write: every row byte-identical", (await memorySnapshot(db, w.userId)) === before);
}

async function planner(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§20 the planner and the day view");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const now = new Date(berlinDateOfDay(TUE).getTime() + 10 * 3_600_000);
  const w = await world(db, "pause-planner", TUE, date);
  const s = await w.module(STAT), a = await w.module(ANA);
  const sT1 = await s.fact("Mittelwert", "T1"), sT2 = await s.fact("Spannweite", "T2"), sFg = await s.fact("Median", "T2", { focus: "fg" });
  const sNew = await s.fact("Quartil", "T1", { phase: "new", reps: 0, lastReviewAt: null });
  const aT1 = await a.fact("Folge", "T1"), aT2 = await a.fact("Reihe", "T2");
  // a demotion of each module last night, an exam and its mock planned for today in Statistik II
  const demoted = { sweepOnly: true, nextReviewDate: null, ladderDueDate: date(TUE - 12), updatedAt: date(TUE - 1) };
  await s.fact("Schiefe", "T1", demoted); await a.fact("Grenzwert", "T2", demoted);
  const exam = await db.exam.create({ data: { userId: w.userId, semester: STAT.semester, subjectMain: STAT.subjectMain, label: "Klausur", date: date(TUE + 10) } });
  await db.conceptMock.create({ data: { userId: w.userId, ...STAT, examId: exam.id, plannedDay: date(TUE), status: "planned", durationMin: 30 } });
  const cands = async () => (await Q.buildPlanInput(w.userId, now)).input.candidates;
  const ids = async () => (await cands()).map((c) => c.unitId ?? c.key).sort();
  const viewOf = async () => (await Q.fetchDayPlan(w.userId, now)).view!;
  const plain = await ids(), plainView = JSON.stringify(await viewOf()), before = await memorySnapshot(db, w.userId);
  check("nothing paused: both modules' rows, cores and Statistik II's mock are candidates; the view names no paused module",
    [sT1, sT2, sFg, sNew, aT1, aT2].every((f) => plain.includes(f.factId)) && plain.includes(s.kern.id) && plain.some((k) => k.startsWith("mock:")) && !plainView.includes('"paused"'), plain);
  await T.setPaused(w.userId, { ...STAT, on: true }, now);
  const on = await cands();
  check("Statistik II paused: none of its rows is a candidate — T1, T2, new, focus row, core — and not its mock; Analysis I stays whole",
    !on.some((c) => c.subjectMain === STAT.subjectMain) && !on.some((c) => c.key.startsWith("mock:")) && [aT1, aT2].every((f) => on.some((c) => c.unitId === f.factId))
    && on.some((c) => c.unitId === a.kern.id), on.map((c) => `${c.subjectMain}:${c.kind}`));
  const D = await loadPlanData(w.userId, now, TUE);
  check("loadPlanData: no row and no mock of it, `paused` its name", !D.rows.some((r) => r.subjectMain === STAT.subjectMain) && D.mocks.length === 0
    && JSON.stringify(D.paused) === JSON.stringify([STAT.subjectMain]), D.paused);
  const v = await viewOf();
  check("the day view: `paused` names it; no Runde, debt line, demotion count or mock of it; Analysis I's lines stay",
    JSON.stringify(v.paused) === JSON.stringify([STAT.subjectMain]) && !v.runden.some((r) => r.subjectMain === STAT.subjectMain) && v.mock === null && v.upcomingMocks.length === 0
    && v.sweepOnly.map((g) => `${g.moduleCode}:${g.tier}:${g.count}`).join(" ") === "MA1:T2:1" && v.demotedRecent.t1 === 0 && v.demotedRecent.t2 === 1
    && !v.intake.debt.some((d) => d.moduleName === STAT.subjectMain) && !v.dropped.some((d) => d.moduleName === STAT.subjectMain), [v.paused, v.sweepOnly, v.demotedRecent]);
  const e = v.exams.find((x) => x.subjectMain === STAT.subjectMain);
  check("…its exam stays in „Nächste Klausuren“ (his date), without a unit to project", !!e && (e.projection === null || e.projection.units.high + e.projection.units.t2 + e.projection.units.core === 0)
    && e.coverage.kernTotal === 0 && e.coverage.t1Total === 0, e?.projection);
  const lib = await fetchLibrarySummary(w.userId, now);
  const flag = (name: string) => lib.modules.find((x) => x.subjectMain === name);
  check("the library summary: `paused: true` on it, no key on the other", flag(STAT.subjectMain)?.paused === true && !!flag(ANA.subjectMain) && !("paused" in (flag(ANA.subjectMain) as object)));
  await T.setSemesterPaused(w.userId, [STAT, ANA], true, now);
  const all = await viewOf();
  check("the whole semester paused: no candidate at all, both names (sorted)", (await cands()).length === 0 && JSON.stringify(all.paused) === JSON.stringify([ANA.subjectMain, STAT.subjectMain]));
  await T.setSemesterPaused(w.userId, [STAT, ANA], false, now);
  check("resumed (the entries kept): candidates and the whole day view byte-identical to before the pause",
    JSON.stringify(await ids()) === JSON.stringify(plain) && JSON.stringify(await viewOf()) === plainView);
  check("…and no memory row was written by any of it", (await memorySnapshot(db, w.userId)) === before);
}

async function surface() {
  console.log("§21 the route, the card, the day panel");
  const src = fs.readFileSync("src/app/api/concepts/scope/route.ts", "utf8");
  const p = (x: string) => src.indexOf(x);
  check("the route: `paused` is read after the three other switches, a body without a subject as the semester's; neither runs the focus writer",
    p("parseGoalsOnlyRequest(body)") > 0 && p("parseGoalsOnlyRequest(body)") < p("parsePausedRequest(body)") && p("parsePausedRequest(body)") < p("parseSemesterPausedRequest(body)")
    && p("setPaused(g.userId, pause, now)") > 0 && p("setSemesterPaused(g.userId, modules, term.on, now)") > 0 && p('distinct: ["subjectMain"]') > 0
    && p("if (strict) await applyFocus(") > 0 && !/conceptMemory|\$transaction/.test(src), src.length);
  const { ConceptModuleCard } = await import("../src/components/concepts/ConceptModuleCard");
  const { ConceptDayDetails } = await import("../src/components/concepts/ConceptDayDetails");
  type Props = import("../src/components/concepts/ConceptModuleCard").ConceptModuleCardProps;
  const noop = () => {};
  const mod = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 1, exams: [], profile: "confirmed", openProposals: 0, dormant: false,
    predecessor: null, backfillable: 0, backfill: null } as unknown as Props["module"];
  const rows = { details: {}, loadingDetails: new Set(), openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop,
    onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, onStop: noop, stopArmedId: null, onResume: noop } as unknown as Props["rows"];
  const html = (o: Partial<Props> = {}) => renderToStaticMarkup(h(ConceptModuleCard, { module: mod, lectures: [], language: "german", sections: { exam: true, lectures: false },
    onSection: noop, focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows, ...o }));
  const on = html({ paused: true, onPaused: noop, onT1Only: noop }), body = on.split('id="concept-module-3-Statistik-II-exam"')[1] ?? "";
  check("the card: the chip „Pausiert“ while on; its switch the first under „Lernumfang“, above „Nur T1 lernen“, with its line",
    on.split("Prüfung &amp; Profil")[0].includes('<span class="pill">Pausiert</span>') && body.indexOf(">Modul pausieren</span>") > 0
    && body.indexOf(">Modul pausieren</span>") < body.indexOf(">Nur T1 lernen</span>") && /data-tap="paused-only"/.test(body) && /role="switch" aria-checked="true"/.test(body)
    && body.includes("Dieses Modul kommt nicht mehr in deine täglichen Runden: keine Wiederholungen, keine neuen Fakten. Nichts geht verloren — beim Ausschalten ist alles wieder da."), body.slice(0, 300));
  check("…off: no chip, the switch unchecked; English copy; without its handler no switch and the markup of before",
    !html({ onPaused: noop }).includes("Pausiert") && /data-tap="paused-only"[^>]*>|aria-checked="false"/.test(html({ onPaused: noop }))
    && html({ paused: true, onPaused: noop, language: "english" }).includes(">Pause module</span>") && html({ paused: true, language: "english" }).includes('<span class="pill">Paused</span>')
    && html({ paused: false }) === html() && !html().includes("pausieren"));
  const day = { runden: [], dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 0, cap: 40, debt: [] }, exams: [], mix: [], results: [] } as unknown as
    Parameters<typeof ConceptDayDetails>[0]["day"];
  const panel = (paused?: string[], language = "german") => renderToStaticMarkup(h(ConceptDayDetails, { day: { ...day, ...(paused ? { paused } : {}) }, language }));
  check("the day panel: one line names his paused modules (alone it shows the panel, closed, no count, no footer); none: nothing",
    panel() === "" && panel([]) === "" && panel(["Analysis I", "Statistik II"]).includes("Pausiert: Analysis I, Statistik II — in der Bibliothek wieder einschalten.")
    && !/Posten|verfällt|<details open/.test(panel(["Statistik II"])) && panel(["Statistik II"], "english").includes("Paused: Statistik II — switch back on in the library."));
}

async function main() {
  // every import of the lib after `withDb` set the database (src/lib/db.ts builds its client at load)
  await withDb(async (db) => {
    const T = await import("../src/lib/concepts/concept-t1-only");
    const { berlinDateOfDay: date } = await import("../src/lib/concepts/concept-days");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const TUE = dayOfIso("2026-11-24"); // a Tuesday in term
    pure(T);
    await writer(db, T, TUE, date);
    await planner(db, T, TUE, date);
    await surface();
  });
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptt1only (-6, „Modul pausieren“): all checks passed");
  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
