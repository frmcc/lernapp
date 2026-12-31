// @suite conceptt1only
// „Nur T1“ per module (owner, 2026-11-01), part 2 — chronic debt, the windows and the stale scan, the route, an unmigrated database, the module card
/*
 * npm run test:conceptt1only — harness: tests/concept-t1-only-harness.ts; part 1: tests/test-concept-t1-only.ts. This file:
 *   §5 the night's chronic debt (`team-night-upkeep.ts › demoteChronicDebt`): a resting row is never demoted; after the switch-off it counts from `at`
 *   §6 the windows (`concept-dial-schedule.ts › replanModules`) and the Teil I → II pulls (`› placeTeilPulls`) skip a resting row; the stale
 *      scan does not re-plan its module on every read; the attach dialog's sweep count (`concept-attach-queries.ts › attachView`) leaves it out
 *   §7 the route as text (gate order, the lib's parser, the re-plan, the kick) and an unmigrated database: every reader fails open — only there,
 *      a transient failure of the switch's read throws (the night demotes nothing)
 *   §8 ConceptModuleCard: without the new props byte-identical to 3ec84f9; the chip, the switch, its pending state and its tap
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import * as React from "react";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { ANA, STAT, check, failures, keyOf, memorySnapshot, withDb, world } from "./concept-t1-only-harness";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import type { LectureRows } from "../src/components/concepts/ConceptLectureRow";
import type * as LV from "../src/lib/concepts/library-views";

type T1 = typeof import("../src/lib/concepts/concept-t1-only");
const HOUR = 3_600_000;

async function chronicDebt(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§5 chronic debt");
  const { demoteChronicDebt } = await import("../src/lib/team/team-night-upkeep");
  const w = await world(db, "debt", TUE, date);
  const s = await w.module(STAT), a = await w.module(ANA);
  const overdue = { nextReviewDate: date(TUE - 10), ladderDueDate: date(TUE - 10) };
  const sT2 = await s.fact("Spannweite", "T2", overdue), aT2 = await a.fact("Reihe", "T2", overdue);
  const sT1 = await s.fact("Mittelwert", "T1", { phase: "new", reps: 0, lastReviewAt: null, nextReviewDate: date(TUE - 16), ladderDueDate: date(TUE - 16) });
  const sweep = async (id: string) => (await db.conceptMemory.findUniqueOrThrow({ where: { id } })).sweepOnly;
  const set = (on: boolean, at: Date) => db.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: T.serializeT1Only(new Map([[keyOf(STAT), { on, at }]])) } });
  await set(true, date(TUE - 12));
  const n1 = await demoteChronicDebt(w.userId, TUE, new Date(date(TUE + 1).getTime() + 2 * HOUR));
  check("Statistik II on: its T2 row overdue 10 days is no debt — never demoted; the same row of Analysis I is", !(await sweep(sT2.rowId)) && (await sweep(aT2.rowId)), n1);
  check("…a T1 intake waiting ≥ 10 study days still goes (a T1 row never rests)", (await sweep(sT1.rowId)) && n1 === 2, n1);
  const off = TUE + 1;
  await set(false, new Date(date(off).getTime() + 9 * HOUR));
  const before = await memorySnapshot(db, w.userId);
  const n2 = await demoteChronicDebt(w.userId, off + 3, new Date(date(off + 4).getTime() + 2 * HOUR));
  check("switched off: overdue counts from the switch-off — 3 days later the rested row is not demoted (nothing written)", n2 === 0 && !(await sweep(sT2.rowId))
    && (await memorySnapshot(db, w.userId)) === before, n2);
  const n3 = await demoteChronicDebt(w.userId, off + 10, new Date(date(off + 11).getTime() + 2 * HOUR));
  check("…7 study days after the switch-off it is chronic debt like any other row", n3 === 1 && (await sweep(sT2.rowId)), n3);
}

async function teilAndAttach(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§6 the Teil I → II pulls and the attach dialog's sweep count");
  const { recomputeUserWindows } = await import("../src/lib/concepts/concept-dial-schedule");
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
  const now = new Date(date(TUE).getTime() + 10 * HOUR);
  const on = (userId: string, keys: string[]) => db.appConfig.update({ where: { userId }, data: { conceptT1Only: T.serializeT1Only(new Map(keys.map((k) => [k, { on: true, at: now }]))) } });
  // Statistik I (Teil I, its exam 3 days ago) and Statistik II (Teil II, ahead) share the code M5; Teil II's first lecture was yesterday
  const w = await world(db, "teil", TUE, date);
  const I = { semester: 2, subjectMain: "Statistik I", moduleCode: "M5" };
  const m1 = await w.module(I);
  const weak = { stability: 2, lastReviewAt: date(TUE - 20), ladderDueDate: date(TUE + 30), nextReviewDate: date(TUE + 30) };
  const t1Fact = await m1.fact("Mittelwert", "T1", weak);
  const proc = await m1.row("procedure", "proc-1", m1.base.id, { tier: "T2", stage: 1, ...weak }); // a procedure row is class „high“ whatever its tier
  const e1 = await db.exam.create({ data: { userId: w.userId, semester: 2, subjectMain: I.subjectMain, label: "Klausur I", date: date(TUE - 3) } });
  const e2 = await db.exam.create({ data: { userId: w.userId, semester: STAT.semester, subjectMain: STAT.subjectMain, label: "Klausur II", date: date(TUE + 60) } });
  await db.conceptModuleProfile.create({ data: { userId: w.userId, ...I, teil: 1, examId: e1.id } });
  await db.conceptModuleProfile.create({ data: { userId: w.userId, ...STAT, teil: 2, examId: e2.id } });
  await db.conceptLecture.create({ data: { userId: w.userId, uploadId: "up-teil-2", ...STAT, title: "Statistik II: Einführung", lane: "team", createdAt: date(TUE - 1) } });
  await on(w.userId, [keyOf(I)]);
  const procBefore = JSON.stringify(await db.conceptMemory.findUniqueOrThrow({ where: { id: proc.id } }));
  const res = await recomputeUserWindows(w.userId, now);
  const pulled = await db.conceptMemory.findUniqueOrThrow({ where: { id: t1Fact.rowId } });
  check("Teil I on „Nur T1“: its resting T2 procedure row takes no Teil pull (not written, no share of the day's minutes); its weak T1 row is pulled",
    JSON.stringify(await db.conceptMemory.findUniqueOrThrow({ where: { id: proc.id } })) === procBefore && pulled.pullReason === "teil_prereq" && pulled.pullDay !== null
    && res.pulls === 1, { pulls: res.pulls, reason: pulled.pullReason });

  // the attach dialog: its module's sweep-only rows still waiting for a sweep before the exam in 30 days
  const a = await world(db, "attach", TUE, date);
  const s = await a.module(STAT);
  await db.exam.create({ data: { userId: a.userId, semester: STAT.semester, subjectMain: STAT.subjectMain, label: "Klausur", date: date(TUE + 30) } });
  const sweepOnly = { sweepOnly: true, nextReviewDate: null };
  await s.fact("Spannweite", "T2", sweepOnly); await s.fact("Mittelwert", "T1", sweepOnly);
  await db.conceptAttachment.create({ data: { userId: a.userId, uploadId: s.lecture.uploadId, semester: STAT.semester, subjectMain: STAT.subjectMain, kind: "kontrollfragen",
    name: "Kontrollfragen Streuung.pdf", format: "pdf", sha256: "kf-1", pageCount: 2 } });
  const waiting = async () => (await attachView(a.userId, s.lecture.id, { uniPortal: false, now }))?.exam?.waiting;
  const off = await waiting();
  await on(a.userId, [keyOf(STAT)]);
  const rest = await waiting();
  check("the attach dialog's sweep count: off both sweep-only rows wait, on only the T1 one (a resting row is never swept)", off === 2 && rest === 1, { off, rest });
}

async function windows(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§6 the windows and the stale scan");
  const { recomputeUserWindows } = await import("../src/lib/concepts/concept-dial-schedule");
  const w = await world(db, "windows", TUE, date);
  const s = await w.module(STAT), a = await w.module(ANA);
  const later = { nextReviewDate: date(TUE + 4), ladderDueDate: date(TUE + 4) };
  const sT1 = await s.fact("Mittelwert", "T1", later), sT2 = await s.fact("Spannweite", "T2", later), aT2 = await a.fact("Reihe", "T2", later);
  for (const m of [STAT, ANA]) await db.exam.create({ data: { userId: w.userId, semester: m.semester, subjectMain: m.subjectMain, label: "Klausur", date: date(TUE + 10) } });
  const now = new Date(date(TUE).getTime() + 10 * HOUR);
  const row = (id: string) => db.conceptMemory.findUniqueOrThrow({ where: { id } });
  await db.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: T.serializeT1Only(new Map([[keyOf(STAT), { on: true, at: now }]])) } });
  const restBefore = JSON.stringify(await row(sT2.rowId));
  const r1 = await recomputeUserWindows(w.userId, now);
  const [t1, t2, other] = await Promise.all([row(sT1.rowId), row(sT2.rowId), row(aT2.rowId)]);
  check("both modules re-planned (their exams are near)", r1.modules.join(",") === [keyOf(ANA), keyOf(STAT)].sort().join(","), r1.modules);
  check("Statistik II on: its T1 row and Analysis I's T2 row are planned for their exam; the resting T2 row is not written at all",
    t1.examId !== null && other.examId !== null && JSON.stringify(t2) === restBefore, [t1.examId, t2.examId, other.examId]);
  const r2 = await recomputeUserWindows(w.userId, now, { staleOnly: true });
  check("the stale scan names no module: a resting row's unplanned exam does not re-plan its module on every deck read", r2.modules.length === 0, r2.modules);
  await db.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: T.serializeT1Only(new Map([[keyOf(STAT), { on: false, at: now }]])) } });
  const r3 = await recomputeUserWindows(w.userId, now, { staleOnly: true });
  await recomputeUserWindows(w.userId, now);
  check("switched off: the scan finds the module stale and the re-plan plans the row as it stands", r3.modules.join() === keyOf(STAT) && (await row(sT2.rowId)).examId === t1.examId
    && (await row(sT2.rowId)).ladderDueDate?.getTime() === date(TUE + 4).getTime(), [r3.modules, (await row(sT2.rowId)).examId]);
}

async function routeAndUnmigrated(db: PrismaClient, T: T1, TUE: number, date: (d: number) => Date) {
  console.log("§7 the route and an unmigrated database");
  const src = fs.readFileSync("src/app/api/concepts/scope/route.ts", "utf8");
  const p = (s: string) => src.indexOf(s);
  check("the gate as the budget route's: 401, then the grant's 403, then engine 409, then the body's 400", p('{ status: 401 }') > 0 && p("{ status: 401 }") < p("!access.concepts")
    && p("!access.concepts") < p("{ status: 403 }") && p("{ status: 403 }") < p('{ error: "engine" }, { status: 409 }') && p('{ error: "engine" }, { status: 409 }') < p("{ status: 400 }")
    && p("parseT1OnlyRequest(") > 0 && p("export async function POST(") > 0 && p("export async function GET") < 0, src.length);
  check("…stores through the lib's writer, re-plans the windows only after a change (a failure logged, the change stands), kicks with reason „tap“, answers {ok, t1Only}",
    p("setT1Only(g.userId, t1, now)") > 0 && p("if (res.changed)") < p("recomputeUserWindows(g.userId, now)") && p("recomputeUserWindows(") < p('startDrainIfIdle(g.userId, "tap", origin)')
    && p("after(async () =>") > 0 && p('{ ok: true, [t1 ? "t1Only" : ') > 0 && p("{ status: res.status }") > 0 && !/conceptMemory|\$transaction/.test(src));
  const lib = fs.readFileSync("src/lib/concepts/concept-t1-only.ts", "utf8");
  check("the lib writes only its AppConfig column — no memory row, no transaction", !/conceptMemory|\$transaction/.test(lib.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))
    && (lib.match(/prisma\.appConfig\.(create|updateMany)\(/g) ?? []).length === 2);
  const sql = fs.readFileSync("prisma/migrations/20261101120000_concept_t1_only/migration.sql", "utf8").split("\n").filter((l) => !l.startsWith("--") && l.trim()).join(" ");
  check("the migration is additive: one nullable column on AppConfig", sql.trim() === 'ALTER TABLE "AppConfig" ADD COLUMN "conceptT1Only" TEXT;', sql);
  check("…and the schema's column is nullable text", /conceptT1Only\s+String\?/.test(fs.readFileSync("prisma/schema.prisma", "utf8")));

  const w = await world(db, "unmigrated", TUE, date);
  const s = await w.module(STAT);
  const due = await s.fact("Spannweite", "T2");
  const now = new Date(date(TUE).getTime() + 10 * HOUR);
  await db.appConfig.update({ where: { userId: w.userId }, data: { conceptT1Only: T.serializeT1Only(new Map([[keyOf(STAT), { on: true, at: now }]])) } });
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const { fetchLibrarySummary } = await import("../src/lib/concepts/concept-library-queries");
  const { recomputeUserWindows } = await import("../src/lib/concepts/concept-dial-schedule");
  const { demoteChronicDebt } = await import("../src/lib/team/team-night-upkeep");
  const quiet = console.error;
  console.error = () => {}; // the safe reads log their failure
  await db.$executeRawUnsafe('ALTER TABLE "AppConfig" RENAME COLUMN "conceptT1Only" TO "conceptT1OnlyAway"');
  try {
    const plan = await Q.fetchDayPlan(w.userId, now);
    const ids = (await Q.buildPlanInput(w.userId, now)).input.candidates.map((c) => c.unitId);
    const lib = await fetchLibrarySummary(w.userId, now);
    const ran = await Promise.all([recomputeUserWindows(w.userId, now), demoteChronicDebt(w.userId, TUE, now)]).then(() => "ran", (e: Error) => e.message);
    check("a database without the column: the dashboard's day plan renders and plans every module as always (the T2 row a candidate again)",
      !!plan.view && ids.includes(due.factId) && !("t1Only" in (lib.modules[0] ?? {})) && ran === "ran", ran);
    const strict = await T.readT1Only(w.userId).then(() => "answered", () => "refused");
    const write = await T.setT1Only(w.userId, { ...STAT, on: false }, now).then(() => "answered", () => "refused");
    check("…the strict read and a write refuse loudly instead of pretending", strict === "refused" && write === "refused", { strict, write });
  } finally {
    await db.$executeRawUnsafe('ALTER TABLE "AppConfig" RENAME COLUMN "conceptT1OnlyAway" TO "conceptT1Only"');
    console.error = quiet;
  }
  // a migrated database whose one read of the switch fails (a Turso fetch blip): the night's step fails, it never demotes resting rows
  const overdue = await s.fact("Quartil", "T2", { nextReviewDate: date(TUE - 10), ladderDueDate: date(TUE - 10) });
  const delegate = db.appConfig as unknown as Record<string, unknown>;
  const read = (db.appConfig.findUnique as unknown as (a: unknown) => Promise<unknown>).bind(db.appConfig);
  const blip = (args: { select?: Record<string, unknown> }) => (args?.select?.conceptT1Only ? Promise.reject(new Error("fetch failed")) : read(args));
  const patch = (fn: unknown) => { try { delegate.findUnique = fn; } catch { Object.defineProperty(delegate, "findUnique", { value: fn, configurable: true, writable: true }); } };
  patch(blip);
  try {
    const safe = await T.readT1OnlySafely(w.userId, now).then(() => "answered", (e: Error) => e.message);
    const night = await demoteChronicDebt(w.userId, TUE, new Date(date(TUE + 1).getTime() + 2 * HOUR)).then((n) => `demoted ${n}`, (e: Error) => e.message);
    check("a transient failure of the switch's read throws (only a missing column reads as off): the night demotes nothing, the resting row stays spaced",
      safe === "fetch failed" && night === "fetch failed" && !(await db.conceptMemory.findUniqueOrThrow({ where: { id: overdue.rowId } })).sweepOnly, { safe, night });
  } finally {
    patch(read);
  }
}

// §8 the module card, rendered (react-dom/server) and its tap pressed in the element tree (the view called with faked hooks)
type P = Record<string, unknown> & { children?: ReactNode };
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function call(type: unknown, props: P): ReactNode {
  const prev = internals.H;
  internals.H = { useRef: (v: unknown) => ({ current: v }), useEffect: () => {} };
  try { return (type as (p: P) => ReactNode)(props); } finally { internals.H = prev; }
}
function buttons(node: ReactNode): ReactElement<P>[] {
  const out: ReactElement<P>[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) return n.forEach((c) => walk(c as ReactNode));
    if (!isValidElement<P>(n)) return;
    if (typeof n.type === "function" && (n.type === ConceptModuleCard || n.type.name === "T1OnlySwitch")) return walk(call(n.type, n.props));
    if (n.type === "button") out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}

function card() {
  console.log("§8 the module card");
  const noop = () => {};
  const exam = (teil: 1 | 2, daysUntil: number) => ({ moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", teil, examId: `E${teil}`, label: "",
    date: "2026-11-20", daysUntil, phase: "runup", readiness: null, reviewsSoFar: 0, projection: null, coverage: { t1Secure: 0, t1Total: 0, kernAtTarget: 0, kernTotal: 0, figurePagesOpen: 0 },
    profile: "missing", mock: { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null }, windowUnplaced: 0, dormant: false }) as unknown as LV.ConceptModuleSummary["exams"][number];
  const mod = (o: Partial<LV.ConceptModuleSummary> = {}): LV.ConceptModuleSummary => ({ moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 3,
    exams: [exam(2, 40), exam(1, 12)], profile: "missing", openProposals: 0, dormant: false, predecessor: { moduleCode: "M4", semester: 2, activeFacts: 37 }, backfillable: 2,
    backfill: { pending: 12, until: "2026-11-20" }, ...o });
  const lecture: LV.ConceptLectureSummary = { id: "L2", uploadId: "U1", semester: 3, subjectMain: "Statistik II", moduleCode: "M5", lectureNo: 2, title: "Streuung", status: "ready",
    createdAt: "2026-10-02T08:00:00.000Z", hasSource: true, generation: "team", counts: { kern: 3, concepts: 8, facts: 24, sets: 2, figuresOpen: 1 }, build: null, rebuildError: null };
  const rows = { details: {}, loadingDetails: new Set(), openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop,
    onTrack: noop, capBlocked: {}, onRebuild: noop, onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, onStop: noop, stopArmedId: null, onResume: noop } as unknown as LectureRows;
  const props = (o: Partial<ConceptModuleCardProps> = {}): ConceptModuleCardProps => ({ module: mod(), lectures: [lecture], language: "german", sections: { exam: false, lectures: false },
    onSection: noop, focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows, ...o });
  const html = (o: Partial<ConceptModuleCardProps> = {}) => renderToStaticMarkup(h(ConceptModuleCard, props(o)));
  const quiet = mod({ exams: [], profile: "confirmed", predecessor: null, backfillable: 0, backfill: null });
  const open = { exam: true, lectures: false };
  // the card rendered with these props: the sha256's first 16 hex. First 3ec84f9's (its src tree rendered beside today's); moved
  // 2026-11-24 with the module page's removal — the name is a plain heading, no link and no chevron to a space.
  const ORACLE: [string, Partial<ConceptModuleCardProps>, string][] = [["closed", {}, "20080c1e4042fd9f"], ["exam open", { sections: { exam: true, lectures: true } }, "fb2c8b8018c64e38"],
    ["EN exam open", { language: "english", sections: open }, "35ff1e30aab24878"], ["quiet exam open", { module: quiet, sections: open }, "d95b099ed6c97315"],
    ["dormant", { module: mod({ dormant: true, exams: [] }) }, "0445d723c2ae94a5"], ["no exam panel", { exam: undefined, module: quiet }, "812bf89490346639"]];
  for (const [name, o, want] of ORACLE) {
    const got = createHash("sha256").update(html(o)).digest("hex").slice(0, 16);
    check(`without the new props, ${name}: byte-equal to 3ec84f9's render`, got === want, got);
  }
  check("…and with `t1Only` false and no handler the same markup", html({ sections: open, t1Only: false }) === html({ sections: open }));
  const chips = (x: string) => x.split('class="mt-2 pl-[26px] flex flex-wrap gap-1.5">')[1]?.split("</div>")[0] ?? "";
  const on = html({ t1Only: true }), quietOn = html({ module: quiet, t1Only: true });
  check("on: the read-only chip „Nur T1“ in the chip line (beside the exam chip), also on a card with no other chip; „T1 only“ in English",
    chips(on).endsWith('<span class="pill">Nur T1</span>') && chips(quietOn) === '<span class="pill">Nur T1</span>' && html({ t1Only: true, language: "english" }).includes(">T1 only</span>"), chips(on));
  const sw = html({ sections: open, t1Only: true, onT1Only: noop }), header = sw.split("Prüfung &amp; Profil")[0];
  const body = sw.split('id="concept-module-3-Statistik-II-exam"')[1] ?? "";
  check("the switch stands in the section body under „Lernumfang“, below the exam panel: role switch, aria-checked, its „?“ text as its description (shut: HelpTip), data-tap „t1-only“; never in the header band",
    body.indexOf("EXAM") > 0 && body.indexOf("EXAM") < body.indexOf(">Lernumfang</p>") && body.indexOf(">Lernumfang</p>") < body.indexOf('role="switch"') && /aria-checked="true"/.test(body) && body.includes('data-tap="t1-only"')
    && body.includes('aria-describedby="concept-module-3-Statistik-II-t1-only"') && body.includes(">Nur T1 lernen</label>")
    && body.includes('<span id="concept-module-3-Statistik-II-t1-only" role="note" popover="manual" class="help-pop">Nur die Kernpunkte der Vorlesung werden abgefragt — T2 ruht, bis du es ausschaltest. Was deine Kontrollfragen in den Fokus rücken, bleibt.</span>')
    && !header.includes("switch"), body.slice(0, 400));
  const en = html({ sections: open, onT1Only: noop, language: "english" });
  check("…off reads aria-checked false; English copy", /role="switch" aria-checked="false"/.test(en) && en.includes(">Study T1 only</label>")
    && en.includes("Only the lecture&#x27;s core points are asked — T2 rests until you switch it off. What your check questions put in focus stays."));
  check("…no switch while the section is closed or without a handler", !html({ t1Only: true, onT1Only: noop }).includes('role="switch"') && !html({ sections: open, t1Only: true }).includes('role="switch"'));
  const busy = html({ sections: open, onT1Only: noop, t1OnlyBusy: true });
  check("pending: aria-disabled and aria-busy, never disabled (it keeps the focus)", /aria-disabled="true"/.test(busy) && /aria-busy="true"/.test(busy) && !/\sdisabled=""/.test(busy));
  const taps: boolean[] = [];
  const press = (o: Partial<ConceptModuleCardProps>) => (buttons(h(ConceptModuleCard, props({ sections: open, onT1Only: (x) => taps.push(x), ...o })))
    .find((b) => b.props["data-tap"] === "t1-only")?.props.onClick as (() => void) | undefined)?.();
  press({ t1Only: false }); press({ t1Only: true }); press({ t1Only: false, t1OnlyBusy: true });
  check("a tap asks for the other state; a tap while pending asks nothing", JSON.stringify(taps) === "[true,false]", taps);
}

async function main() {
  await withDb(async (db) => {
    const T = await import("../src/lib/concepts/concept-t1-only");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    const TUE = dayOfIso("2026-11-10");
    await chronicDebt(db, T, TUE, berlinDateOfDay);
    await windows(db, T, TUE, berlinDateOfDay);
    await teilAndAttach(db, T, TUE, berlinDateOfDay);
    await routeAndUnmigrated(db, T, TUE, berlinDateOfDay);
  });
  card();
  console.log(failures() ? `\n${failures()} test(s) failed.` : "\nAll „Nur T1“ tests (part 2) passed.");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
