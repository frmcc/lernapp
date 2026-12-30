// @suite conceptshortstart
// „Kurzstart“ (owner, 2026-11-29) — the day's first Runde as a short one: the split, the plan untouched, the start path, the switch
/*
 * npm run test:conceptshortstart — throwaway SQLite through the „Nur T1“ harness (tests/concept-t1-only-harness.ts), no dotenv, no
 * model call; statistics content only (root rule 12).
 *   §1 `concept-rounds.ts › groupIntoRounds` with `shortFirst`, pure: the size, what may sit in it, which module gives it, when
 *      there is none; the same items on and off
 *   §2 on a database (`concept-plan-queries.ts › fetchDayPlan`): the plan's planned and dropped items byte-equal on and off, the
 *      day view's first Runde the short one, `planRoundItems` and `startRunde` freeze exactly it, and after it the usual split
 *   §3 ConceptDayPlan: the switch after „Überblick zuerst“, its tap; without the prop nothing of it
 */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { ANA, STAT, check, failures, memorySnapshot, withDb, world } from "./concept-t1-only-harness";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import type { PlanItem } from "../src/lib/concepts/concept-minutes";
import type { PlanRound } from "../src/lib/concepts/concept-rounds";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { ConceptDayView, RundeSummary } from "../src/lib/concepts/study-views";

const HOUR = 3_600_000;
const show = (v: unknown) => JSON.stringify(v);
const ISO = "2026-11-10";

/** A planned quick review of Statistik II, live, 0.3 minutes — `o` makes it anything else. */
const item = (key: string, o: Partial<PlanItem> = {}): PlanItem => ({
  key, kind: "review", lane: "breadth", unitKind: "fact", unitId: key, conceptId: null, lectureId: "L1", semester: 3, subjectMain: "Statistik II", moduleCode: "M5",
  lectureOrder: 1, tier: "T1", kern: false, pairKey: null, minutes: 0.3, dueDay: 0, predictedRecall: 0.9, target: 0.9, examInDays: null, dormant: false, leech: false,
  highConfidenceError: false, mandatory: false, form: "reverse", depth: null, nonPromoting: false, examFormat: false, slack: null, intakeDay: null, overdueStudyDays: 0,
  hasItem: true, ...o,
});
const many = (n: number, prefix: string, o: Partial<PlanItem> = {}) => Array.from({ length: n }, (_, i) => item(`${prefix}${i + 1}`, { lectureId: `L${(i % 3) + 1}`, ...o }));
const keysOf = (rounds: readonly PlanRound[]) => rounds.flatMap((r) => r.items.map((i) => i.key)).sort();

type Rounds = typeof import("../src/lib/concepts/concept-rounds");
/** Run inside `withDb` (the policy module is import-safe, but one place for every dynamic import keeps the order plain). */
function pure({ groupIntoRounds, SHORT_FIRST }: Rounds, P: Parameters<Rounds["groupIntoRounds"]>[2]) {
  console.log("§1 the split");
  const on = (planned: PlanItem[], taken: ReadonlySet<string> = new Set()) => groupIntoRounds(planned, ISO, P, taken, true);
  const off = (planned: PlanItem[], taken: ReadonlySet<string> = new Set()) => groupIntoRounds(planned, ISO, P, taken);
  const KEY = (n: number, m = "3|Statistik II") => `${m}#${n}@${ISO}`;

  const reviews = many(30, "r");
  const a = on(reviews), a0 = off(reviews);
  check("off — the default and `false` — is the split as before", show(groupIntoRounds(reviews, ISO, P, new Set(), false)) === show(a0) && a0.length === 1 && a0[0].items.length === 30);
  check(`30 quick reviews of 0.3 min: the first Runde holds ${Math.ceil(SHORT_FIRST.minutes / 0.3)} (≥ ${SHORT_FIRST.minCards} cards and ≈ ${SHORT_FIRST.minutes} min), its module's first key, the rest follows as #2`,
    a.length === 2 && a[0].key === KEY(1) && a[0].items.length === 10 && Math.abs(a[0].minutes - 3) < 1e-9 && a[1].key === KEY(2) && a[1].items.length === 20, a.map((r) => [r.key, r.items.length]));
  check("…the best-priority cards, and the same items in all", show(a[0].items.map((i) => i.key).sort()) === show(reviews.slice(0, 10).map((i) => i.key).sort()) && show(keysOf(a)) === show(keysOf(a0)));

  const fresh = many(9, "n", { kind: "intake", minutes: 0.9 });
  const b = on(fresh);
  check(`new facts of 0.9 min: ${SHORT_FIRST.minCards} cards (the floor — each is asked twice), the other 4 after it`, b.length === 2 && b[0].items.length === 5 && b[1].items.length === 4
    && Math.abs(b[0].minutes - 4.5) < 1e-9, b.map((r) => r.items.length));
  const tiny = many(40, "t", { minutes: 0.05 });
  check(`never more than ${SHORT_FIRST.maxCards} cards, however quick they are`, on(tiny)[0].items.length === SHORT_FIRST.maxCards);

  // what may sit in it: no deep item, no item still being written; a pair block whole; relearn first
  const deep = item("deep1", { depth: 2, form: "contrast", lane: "depth", kind: "deep", minutes: 2.5, unitKind: "core" });
  const pending = item("pend1", { hasItem: false });
  const mixed = [deep, pending, ...many(12, "q")];
  const c = on(mixed);
  check("the day's best item is deep, the next still being written: neither sits in the short Runde, which still comes first", c[0].items.length === 10
    && c[0].items.every((i) => i.depth === null && i.hasItem) && !c[0].items.some((i) => i.key === "deep1" || i.key === "pend1")
    && c.slice(1).some((r) => r.items.some((i) => i.key === "deep1")) && show(keysOf(c)) === show(keysOf(off(mixed))), c.map((r) => r.items.map((i) => i.key)));
  const paired = [...many(4, "p"), item("pairA", { pairKey: "x|y" }), ...many(3, "s"), item("pairB", { pairKey: "x|y" }), ...many(20, "z")];
  const d = on(paired);
  const inFirst = (k: string) => d[0].items.some((i) => i.key === k);
  check("a confusable pair stays together: both in the short Runde", inFirst("pairA") && inFirst("pairB"), d[0].items.map((i) => i.key));
  const withRelearn = [...many(12, "v"), item("rel1", { kind: "relearn" }), item("rel2", { kind: "relearn" }), ...many(6, "w")];
  const e = on(withRelearn);
  check("relearn first, as in every first Runde", e[0].items.some((i) => i.key === "rel1") && e[0].items.some((i) => i.key === "rel2"), e[0].items.map((i) => i.key));

  // long tasks keep `depth` null, yet are no short cards: a calculation, a Verknüpfungsfrage, a long answer — relearn or not
  const calc = (k: string, o: Partial<PlanItem> = {}) => item(k, { unitKind: "procedure", form: "stage_item", kind: "procedure", lane: "format", minutes: 3, ...o });
  const long = [calc("calc1", { kind: "relearn" }), calc("calc2"), item("int1", { kind: "integration", unitKind: null, minutes: 8 }), item("essay1", { kind: "long_answer", unitKind: null, minutes: 10 }),
    ...many(14, "u")];
  const g = on(long);
  check("a calculation (even a relearn one), a Verknüpfungsfrage and a long answer never sit in the short Runde; it stays ≈ 3 min", g[0].items.length === 10
    && g[0].items.every((i) => i.key.startsWith("u")) && Math.abs(g[0].minutes - 3) < 1e-9 && show(keysOf(g)) === show(keysOf(off(long))), g.map((r) => [r.items.map((i) => i.key).join(","), r.minutes]));
  const onlyLong = [...Array.from({ length: 6 }, (_, i) => calc(`c${i}`, { kind: "relearn" })), ...many(SHORT_FIRST.minCards - 1, "h")];
  check(`five relearn calculations and ${SHORT_FIRST.minCards - 1} quick cards: fewer than ${SHORT_FIRST.minCards} short cards — no short Runde, the split as off`, show(on(onlyLong)) === show(off(onlyLong)));
  const lists = many(8, "l", { kind: "intake", form: "set", unitKind: "set", minutes: 1.5 });
  check(`new lists of 1.5 min: only ${Math.floor(SHORT_FIRST.maxMinutes / 1.5)} fit under ${SHORT_FIRST.maxMinutes} minutes — below the floor, so no short Runde`, show(on(lists)) === show(off(lists)));
  const listsAndCards = [...many(3, "L", { kind: "intake", form: "set", unitKind: "set", minutes: 1.5 }), ...many(12, "e")];
  const hh = on(listsAndCards);
  check(`…with quick cards beside them the Runde fills up and stays within ${SHORT_FIRST.maxMinutes} minutes`, hh[0].items.length >= SHORT_FIRST.minCards && hh[0].minutes <= SHORT_FIRST.maxMinutes + 1e-9
    && hh[0].minutes >= SHORT_FIRST.minutes - 1e-9, [hh[0].items.length, hh[0].minutes]);
  const slow = many(9, "o", { kind: "intake", minutes: 2.7 });
  check("new facts he measurably needs 2.7 min for: five would be 13 minutes — no short Runde", show(on(slow)) === show(off(slow)));

  // when there is none
  const small = many(SHORT_FIRST.minCards + SHORT_FIRST.restCards - 1, "k");
  check(`a module of ${small.length} cards has a short Runde anyway (fewer than ${SHORT_FIRST.restCards} would stay): the split as off`, show(on(small)) === show(off(small)));
  const fewQuick = [...many(SHORT_FIRST.minCards - 1, "f"), ...Array.from({ length: 4 }, (_, i) => item(`dp${i}`, { depth: 2, form: "contrast", lane: "depth", kind: "deep", minutes: 2.5 }))];
  check(`fewer than ${SHORT_FIRST.minCards} quick cards: no short Runde`, show(on(fewQuick)) === show(off(fewQuick)));
  const taken = new Set([KEY(1)]);
  check("a Runde was started today: the usual split (its key skipped)", show(on(reviews, taken)) === show(off(reviews, taken)) && on(reviews, taken)[0].key === KEY(2));

  // two modules: the one whose quick cards hold the day's best priority gives it; the other is split as off
  const ana = (o: Partial<PlanItem>) => ({ subjectMain: "Analysis I", moduleCode: "MA1", ...o });
  const two = [...many(3, "x", ana({})), ...many(20, "m"), ...many(15, "y", ana({}))];
  const f = on(two), f0 = off(two);
  check("two modules: Analysis I holds the day's first cards and gives the short Runde; Statistik II's Runden are the ones off gives",
    f[0].subjectMain === "Analysis I" && f[0].key === KEY(1, "3|Analysis I") && f[0].items.length === 10
    && show(f.filter((r) => r.subjectMain === "Statistik II")) === show(f0.filter((r) => r.subjectMain === "Statistik II")) && show(keysOf(f)) === show(keysOf(f0)), f.map((r) => [r.key, r.items.length]));
  check("every key once", new Set(f.map((r) => r.key)).size === f.length);
}

async function onDatabase(db: PrismaClient, TUE: number, date: (d: number) => Date) {
  console.log("§2 the plan, the day view, the start");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const S = await import("../src/lib/concepts/concept-desk-switches");
  const R = await import("../src/lib/concepts/concept-runde-store");
  const now = new Date(date(TUE).getTime() + 10 * HOUR);
  const w = await world(db, "short", TUE, date);
  const intake = { phase: "new", stability: 1, reps: 0, lastReviewAt: null, lastForm: null, lastCorrect: null };
  const s = await w.module(STAT), a = await w.module(ANA);
  const cue = (m: typeof STAT, lectureId: string, conceptId: string, factId: string, subject: string) => db.conceptItem.create({ data: {
    userId: w.userId, ...m, lectureId, conceptId, family: "reverse_cue", lane: "breadth", text: `Welcher Kennwert heißt ${subject}?`,
    secret: show({ family: "reverse_cue", key: { label: subject, ownerId: factId, slotType: "term", accept: [{ form: subject, origin: "key" }], pending: [] } }),
    targets: show({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `short:${factId}`, status: "live" } });
  // Statistik II: nine new T1 facts (0.9 min each); Analysis I: four reviews — every one with its live cue
  for (const subject of ["Varianz", "Median", "Modus", "Spannweite", "Quartil", "Schiefe", "Kurtosis", "Perzentil", "Quantil"]) {
    const f = await s.fact(subject, "T1", intake);
    await cue(STAT, s.lecture.id, s.base.id, f.factId, subject);
  }
  for (const subject of ["Folge", "Reihe", "Grenzwert", "Stetigkeit"]) {
    const f = await a.fact(subject, "T1");
    await cue(ANA, a.lecture.id, a.base.id, f.factId, subject);
  }
  const before = await memorySnapshot(db, w.userId);
  const planOf = async () => Q.fetchDayPlan(w.userId, now);
  const planJson = (d: Awaited<ReturnType<typeof planOf>>) => show({ planned: d.plan.planned.map((i) => i.key), dropped: d.plan.dropped, minutes: d.plan.planned.map((i) => i.minutes) });
  const off = await planOf(), offView = show(off.view);
  check("off: no `shortStart` in the day view; Statistik II's nine new facts are one Runde", !("shortStart" in (off.view ?? {}))
    && off.rounds.find((r) => r.subjectMain === "Statistik II")?.items.length === 9, off.rounds.map((r) => [r.key, r.items.length]));

  await S.setDeskSwitch(w.userId, "shortStart", true);
  const on = await planOf();
  check("on: the plan's planned and dropped items and their minutes are byte-equal to off — only the split differs", planJson(on) === planJson(off));
  const KEY1 = `3|Statistik II#1@${ISO}`;
  const first = on.rounds[0];
  check("…the first Runde is Statistik II's short one: five new facts, key #1; the other four follow as #2; Analysis I as off", first.key === KEY1 && first.items.length === 5
    && first.items.every((i) => i.kind === "intake" && i.hasItem) && on.rounds.find((r) => r.key === `3|Statistik II#2@${ISO}`)?.items.length === 4
    && show(on.rounds.filter((r) => r.subjectMain === "Analysis I")) === show(off.rounds.filter((r) => r.subjectMain === "Analysis I"))
    && show(keysOf(on.rounds)) === show(keysOf(off.rounds)), on.rounds.map((r) => [r.key, r.items.length]));
  const v = on.view as ConceptDayView;
  const lead = v.runden.find((r) => r.state === "planned");
  check("the day view: `shortStart` true, its first planned Runde the short one (5 Karten), „Überblick zuerst“ untouched", v.shortStart === true && lead?.key === KEY1
    && (lead?.counts.quick ?? 0) + (lead?.counts.closed ?? 0) === 5 && !("overviewFirst" in v) && v.runden.filter((r) => r.subjectMain === "Statistik II").length === 2, v.runden.map((r) => [r.key, r.counts.quick]));
  const rest = (x: ConceptDayView | null) => show({ ...x, runden: undefined, shortStart: undefined });
  check("…and nothing but the Runden moved in the day view (minutes, lines, lanes)", rest(v) === rest(off.view) && v.plannedMin === off.view?.plannedMin);
  const frozen = await Q.planRoundItems(w.userId, KEY1, now);
  check("a start freezes exactly the short Runde (`planRoundItems` reads the same split)", frozen?.items.length === 5 && frozen.pending === 0
    && show(frozen.items.map((i) => i.unitId).sort()) === show(first.items.map((i) => i.unitId).sort()), frozen?.items.length);

  await S.setDeskSwitch(w.userId, "shortStart", false);
  check("off again: the day view byte-identical to before the switch was on", show((await planOf()).view) === offView);
  check("no memory row was written by switching", (await memorySnapshot(db, w.userId)) === before);

  await S.setDeskSwitch(w.userId, "shortStart", true);
  const runde = await R.startRunde(w.userId, KEY1, now);
  check("„Runde starten“ on it: a Runde of those five cards", runde?.key === KEY1 && runde.items.length === 5 && runde.queue.length === 5, [runde?.key, runde?.items.length]);
  const after = await planOf();
  await S.setDeskSwitch(w.userId, "shortStart", false);
  const afterOff = await planOf();
  await S.setDeskSwitch(w.userId, "shortStart", true);
  const stat = after.rounds.filter((r) => r.subjectMain === "Statistik II");
  check("once a Runde was started the split is the usual one — identical on and off: no second short Runde, Statistik II's other four facts in #2",
    show(after.rounds) === show(afterOff.rounds) && stat.length === 1 && stat[0].key === `3|Statistik II#2@${ISO}` && stat[0].items.filter((i) => i.kind === "intake" && i.hasItem).length === 4
    && after.rounds.every((r) => r.key !== KEY1), after.rounds.map((r) => [r.key, r.items.length]));
  const row = await db.appConfig.findUniqueOrThrow({ where: { userId: w.userId } });
  check("the switch is his row's column; the desk's other switch stays off", row.conceptShortStart === true && row.conceptOverviewFirst === false);
}

// ── §3 fixtures (statistics) ──
const actions: AttemptActions = {
  override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: () => {}, closeTrust: () => {},
};
const runde = (o: Partial<RundeSummary> = {}): RundeSummary => ({
  key: `3|Statistik II#1@${ISO}`, rundeId: null, moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", estMin: 4,
  counts: { quick: 5, deep: 0, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 }, state: "planned", progress: null,
  examWindow: false, examFormat: false, topics: ["Streuungsmaße"], ...o,
});
const dayOf = (o: Partial<ConceptDayView> = {}): ConceptDayView => ({
  day: ISO, budgetMin: 120, plannedMin: 24, doneMin: 0, overBudgetMin: 0, studyDay: true, offReason: null, weekdays: [120, 120, 120, 120, 120, 120, 60], kernCap: 3,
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
const labels = (html: string) => switchTags(html).map((t) => /aria-label="([^"]*)"/.exec(t)?.[1]);

function desk() {
  console.log("§3 the switch on the desk");
  const toggles: boolean[] = [];
  const sw = (o: Partial<NonNullable<ConceptDayPlanProps["shortStart"]>> = {}) => ({ on: false, busy: false, onToggle: (x: boolean) => { toggles.push(x); }, ...o });
  const day = dayOf({ shortStart: true });
  check("without the `shortStart` prop: no switch, the plan as before the switch — even with the day's flag", show(labels(render(props(day)))) === show([])
    && render(props(day)) === render(props(dayOf())));
  check("with it: „Kurzstart“ (aria-checked from `on`)", show(labels(render(props(day, { shortStart: sw({ on: true }) })))) === show(["Kurzstart"])
    && (switchTags(render(props(day, { shortStart: sw({ on: true }) })))[0] ?? "").includes('aria-checked="true"') && (switchTags(render(props(dayOf(), { shortStart: sw() })))[0] ?? "").includes('aria-checked="false"'));
  check("the desk's only switch; EN „Short start“", show(labels(render(props(day, { shortStart: sw({ on: true }) })))) === show(["Kurzstart"])
    && show(labels(render(props(day, { language: "english", shortStart: sw() })))) === show(["Short start"]));
  check("the Runde row says what the short Runde holds", render(props(day, { shortStart: sw({ on: true }) })).includes("5 Karten"));
  type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
  const find = (node: unknown, pred: (e: El) => boolean): El | null => {
    if (Array.isArray(node)) { for (const c of node) { const r = find(c, pred); if (r) return r; } return null; }
    if (!node || typeof node !== "object" || !("props" in node)) return null;
    const e = node as El;
    if (typeof e.type === "function") return find((e.type as (p: unknown) => unknown)(e.props), pred);
    return pred(e) ? e : find(e.props.children, pred);
  };
  const tap = (o: Partial<NonNullable<ConceptDayPlanProps["shortStart"]>>) => {
    const tree = (ConceptDayPlan as (p: ConceptDayPlanProps) => unknown)(props(day, { shortStart: sw(o) }));
    (find(tree, (e) => e.type === "button" && e.props["aria-label"] === "Kurzstart")?.props.onClick as (() => void) | undefined)?.();
  };
  tap({ on: false });
  tap({ on: true });
  tap({ on: true, busy: true });
  check("a tap sends the other state; while a request is out it sends nothing", show(toggles) === show([true, false]), toggles);
}

async function main() {
  desk();
  await withDb(async (db) => {
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    pure(await import("../src/lib/concepts/concept-rounds"), CONCEPT_POLICY.planner);
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    await onDatabase(db, dayOfIso(ISO), berlinDateOfDay);
  });
  console.log(failures() ? `\n${failures()} test(s) failed.` : "\nAll „Kurzstart“ tests passed.");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
