// @suite conceptoverview
// „Überblick zuerst“ is REMOVED (owner, 2026-11-29: „Remove it“) — the guard that it stays out: no switch, no block, no view field
/*
 * npm run test:conceptoverview — throwaway SQLite through the „Nur T1“ harness (tests/concept-t1-only-harness.ts), no dotenv, no
 * model call; statistics content only (root rule 12).
 *
 * The switch showed each new lecture's stored overview (line of argument, Kern) on Heute and, for a few hours, inside the
 * Runde. He found the text „good for the backend but not for visible“: it is the brief director's input now
 * (tests/test-concept-brief.ts), and a new lecture's intro in a Runde is its short NotebookLM brief alone
 * (tests/test-concept-runde-intro.ts). What must hold:
 *   §1 the desk's switches are „Kurzstart“ alone; the route's body refuses the old name
 *   §2 the day view carries no overview field, whatever the old column holds (it stays in the schema, unread); an
 *      unmigrated database still reads the remaining switch as off
 *   §3 POST /api/concepts/desk-switch: the gate, one write, no re-plan
 *   §4 the desk: one switch, no „Überblick“ block or switch on the page
 */
import fs from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { STAT, check, failures, memorySnapshot, withDb, world } from "./concept-t1-only-harness";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { ConceptDayView, RundeSummary } from "../src/lib/concepts/study-views";

const HOUR = 3_600_000;
const show = (v: unknown) => JSON.stringify(v);

type Switches = typeof import("../src/lib/concepts/concept-desk-switches");

/** Run inside `withDb`: the module imports `src/lib/db`, which opens its database at import time. */
function pure({ DESK_SWITCH_NAMES, parseDeskSwitchRequest }: Switches) {
  console.log("§1 the desk's switches");
  check("one switch is left: „Kurzstart“", show(DESK_SWITCH_NAMES) === show(["shortStart"]));
  check("the body: {name: \"shortStart\", on: boolean} and nothing else — the removed switch's name is refused like any unknown one",
    show(parseDeskSwitchRequest({ name: "shortStart", on: false })) === show({ name: "shortStart", on: false })
    && [null, [], "on", { on: true }, { name: "shortStart" }, { name: "shortStart", on: "true" }, { name: "overviewFirst", on: true }, { name: "klausur", on: true },
      { name: "shortStart", on: true, extra: 1 }, {}].every((b) => parseDeskSwitchRequest(b) === null));
}

async function dayView(db: PrismaClient, TUE: number, date: (d: number) => Date) {
  console.log("§2 the day view");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const S = await import("../src/lib/concepts/concept-desk-switches");
  const now = new Date(date(TUE).getTime() + 10 * HOUR);
  const w = await world(db, "overview", TUE, date);
  const intake = { phase: "new", stability: 1, reps: 0, lastReviewAt: null, lastForm: null, lastCorrect: null };
  const s = await w.module(STAT);
  await db.conceptLecture.update({ where: { id: s.lecture.id }, data: { summary: "Streuung beschreibt, wie weit Werte auseinanderliegen.", argument: show([
    { step: "phenomenon", text: "Messwerte streuen um ihren Mittelwert", pages: [2] }, { step: "conclusion", text: "Die Standardabweichung trägt die Einheit der Daten", pages: [9] },
  ]) } });
  const f = await s.fact("Quartil", "T1", intake);
  await db.conceptItem.create({ data: {
    userId: w.userId, ...STAT, lectureId: s.lecture.id, conceptId: s.base.id, family: "reverse_cue", lane: "breadth", text: "Welches Maß teilt die geordneten Werte in vier Teile?",
    secret: "{}", targets: show({ facts: [f.factId], primary: { kind: "fact", id: f.factId } }), dedupeKey: `ov:${f.factId}`, status: "live" } });
  const before = await memorySnapshot(db, w.userId);
  const view = async () => (await Q.fetchDayPlan(w.userId, now)).view!;
  const plain = await view(), plainJson = show(plain);
  check("a new lecture with a stored overview starts today (the fixture works), and the day view has no overview field",
    plain.runden.some((r) => r.subjectMain === "Statistik II" && r.state === "planned") && !("overviewFirst" in plain) && !("overviews" in plain), Object.keys(plain));
  // the old column is still in the schema (a column prod has is never dropped): nothing reads it
  await db.appConfig.upsert({ where: { userId: w.userId }, update: { conceptOverviewFirst: true }, create: { userId: w.userId, conceptOverviewFirst: true } });
  const withOld = await view();
  check("…also for an account that had the old switch on: the same day view, byte for byte", show(withOld) === plainJson && !plainJson.includes("Messwerte streuen"));
  check("the switches as read: „Kurzstart“ alone", show(await S.readDeskSwitches(w.userId)) === show({ shortStart: false }));
  check("no memory row was written by the views", (await memorySnapshot(db, w.userId)) === before);

  // an unmigrated database (the remaining switch's column missing): read as off, logged, never an error
  const logged: string[] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => { logged.push(a.map(String).join(" ")); };
  let read = "";
  try {
    await db.$executeRawUnsafe('ALTER TABLE "AppConfig" DROP COLUMN "conceptShortStart"');
    read = show(await S.readDeskSwitches(w.userId));
  } finally {
    console.error = log;
  }
  check("unmigrated: the switch reads as off (logged)", read === show({ shortStart: false }) && logged.some((l) => l.includes("[concept-desk-switches]")), [read, logged.slice(0, 2)]);
}

function route() {
  console.log("§3 POST /api/concepts/desk-switch");
  const text = fs.readFileSync(new URL("../src/app/api/concepts/desk-switch/route.ts", import.meta.url), "utf8");
  const at = (needle: string) => text.indexOf(needle);
  check("force-dynamic, POST only; the gate 401 → 403 (grant) → 409 {error:\"engine\"}, then the shape 400", text.startsWith('export const dynamic = "force-dynamic";')
    && !/export async function (GET|PUT|PATCH|DELETE)/.test(text) && at("{ status: 401 }") < at("{ status: 403 }") && at("{ status: 403 }") < at('{ error: "engine" }, { status: 409 }')
    && at("parseDeskSwitchRequest(await req.json()") > at("const g = await gate();") && at("{ error: SHAPE }, { status: 400 }") > at("parseDeskSwitchRequest(await"));
  check("one write and its answer; no re-plan, no date, no kick", text.includes("await setDeskSwitch(g.userId, request.name, request.on);")
    && text.includes("return NextResponse.json({ ok: true, name: request.name, on: request.on }, { headers: NO_STORE });")
    && !/recompute|placeUserMocks|startDrainIfIdle|fetchDayPlan|after\(/.test(text.replace(/\/\*[\s\S]*?\*\//g, "")));
}

// ── §4 fixtures (statistics) ──
const actions: AttemptActions = {
  override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: () => {}, closeTrust: () => {},
};
const runde = (o: Partial<RundeSummary> = {}): RundeSummary => ({
  key: "3|Statistik II#1@2026-11-10", rundeId: null, moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", estMin: 12,
  counts: { quick: 4, deep: 1, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 }, state: "planned", progress: null,
  examWindow: false, examFormat: false, topics: ["Streuungsmaße"], ...o,
});
const dayOf = (o: Partial<ConceptDayView> = {}): ConceptDayView => ({
  day: "2026-11-10", budgetMin: 120, plannedMin: 24, doneMin: 0, overBudgetMin: 0, studyDay: true, offReason: null, weekdays: [120, 120, 120, 120, 120, 120, 60], kernCap: 3,
  lanes: { breadth: { budget: 60, used: 12 }, depth: { budget: 40, used: 12 }, format: { budget: 20, used: 0 } }, runden: [runde()],
  mix: [], dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 4, cap: 40, debt: [] }, exams: [], mock: null, upcomingMocks: [], proposals: [],
  taps: { figures: [], merges: [], kern: [] }, building: [], pendingGrades: 0, ungradedCount: 0, results: [], calibration7d: null, pendingIds: [], ungradedIds: [], lectureCount: 2, ...o,
});
const props = (day: ConceptDayView, o: Partial<ConceptDayPlanProps> = {}): ConceptDayPlanProps => ({
  day, language: "german", building: [], results: [], openResultId: null, trust: null, actions, onOpenResult: () => {}, onStart: () => {}, onResume: () => {},
  onRegradeAll: () => {}, onStop: () => {}, onResumeBuild: () => {}, onRetryBuild: () => {}, ...o,
});
const render = (p: ConceptDayPlanProps) => renderToStaticMarkup(h(ConceptDayPlan, p));
const switchTags = (html: string) => (html.match(/<button[^>]*role="switch"[^>]*>/g) ?? []);

function desk() {
  console.log("§4 the desk");
  const shortStart = { on: false, busy: false, onToggle: () => {} };
  const html = render(props(dayOf(), { shortStart })), en = render({ ...props(dayOf(), { shortStart }), language: "english" });
  check("one desk switch, „Kurzstart“; no „Überblick zuerst“ switch and no „Überblick · neu heute“ block, German or English",
    switchTags(html).length === 1 && (switchTags(html)[0] ?? "").includes('aria-label="Kurzstart"') && !html.includes("Überblick zuerst") && !html.includes("Überblick · neu heute")
    && !en.includes("Overview first") && !en.includes("Overview · new today"), switchTags(html));
  check("without the switch's prop the tools row shows none", switchTags(render(props(dayOf()))).length === 0);
  const plan = fs.readFileSync(new URL("../src/components/concepts/ConceptDayPlan.tsx", import.meta.url), "utf8");
  const view = fs.readFileSync(new URL("../src/components/concepts/ConceptDayOverview.tsx", import.meta.url), "utf8");
  check("the plan and its switch file hold no overview view any more (not rebuilt by accident)", !/OverviewSwitch|OverviewBody|overviewsOfModule/.test(plan + view));
}

async function main() {
  route();
  desk();
  await withDb(async (db) => {
    pure(await import("../src/lib/concepts/concept-desk-switches"));
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    await dayView(db, dayOfIso("2026-11-10"), berlinDateOfDay);
  });
  console.log(failures() ? `\n${failures()} test(s) failed.` : "\nAll „Überblick zuerst is removed“ checks passed.");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
