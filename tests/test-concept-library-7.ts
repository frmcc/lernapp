// @suite conceptlibrary
// Konzept-Lernen team engine — the day view's P13 parts (book §6.6 items 5, 7, 10, 11; App. A): taps, exam strip, budget; DE/EN,
// presses (the arm in a stand-in hook host); without the P13 props = 47e765c (sha256 of §F's `byteCases`,
// as test-concept-ui-hooks-2.ts §9; re-pinned D6 1–4, SY4–6/10 + review 0–4, B1V 0–6; declutter 0–6: details a fold with its
// count, „Heute nach Modul“ folded into one card with it, Runde minutes nowrap, quiet build tag; 2026-11-29 0–4: no Klausurmodus switch).
// Strip fold: test-concept-ui-day-4.ts.
import { createHash } from "node:crypto";
import * as React from "react";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Tip } from "../src/components/ui/Tooltip";
import { BUDGET_STEP_MIN, ConceptBudget, type ConceptBudgetProps } from "../src/components/concepts/ConceptBudget";
import { ConceptDayDetails } from "../src/components/concepts/ConceptDayDetails";
import { ConceptDayPlan } from "../src/components/concepts/ConceptDayPlan";
import { ConceptDayTaps } from "../src/components/concepts/ConceptDayTaps";
import { ConceptExamStrip, FORECAST_MIN_REVIEWS, dayMonth } from "../src/components/concepts/ConceptExamStrip";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { ConceptDayView, ExamReadinessRow, RundeSummary } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail && ` — ${detail}`}`); }
}
const show = (v: unknown) => JSON.stringify(v);
const NN = "\u202F"; // fmtPercent's German space (TY-4)
const M = (n: ReactNode) => renderToStaticMarkup(h(React.Fragment, null, n));
const vis = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/[ \t\r\n]+/g, " ").trim();
const T = (n: ReactNode) => vis(M(n));
const tags = (tag: string) => (n: ReactNode) => (M(n).match(new RegExp(`<${tag}[ >][\\s\\S]*?</${tag}>`, "g")) ?? []).map(vis);
const lis = tags("li"), trs = tags("tr");

// a view called outside React: state per host, effects collected
type P = Record<string, unknown> & { children?: ReactNode };
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function host(type: unknown) {
  const slots: unknown[] = [];
  let effects: (() => unknown)[] = [];
  const render = (props: P): ReactNode => {
    let i = 0;
    const prev = internals.H;
    effects = [];
    internals.H = { useRef: (v: unknown) => ({ current: v }), useEffect: (fn: () => unknown) => void effects.push(fn), useState: (init: unknown) => {
      const k = i++;
      if (!(k in slots)) slots[k] = init;
      return [slots[k], (v: unknown) => { slots[k] = typeof v === "function" ? (v as (x: unknown) => unknown)(slots[k]) : v; }];
    } };
    try { return (type as (p: P) => ReactNode)(props); } finally { internals.H = prev; }
  };
  return { render, effects: () => effects };
}
type El = ReactElement<P>;
const kids = (e: El): ReactNode => (typeof e.type === "function" && e.type !== Tip ? host(e.type).render(e.props) : e.props.children);
const buttons = (n: ReactNode, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((c) => buttons(c as ReactNode, out));
  else if (isValidElement<P>(n)) { if (n.type === "button") out.push(n); buttons(kids(n), out); }
  return out;
};
const textOf = (n: ReactNode): string => Array.isArray(n) ? n.map((c) => textOf(c as ReactNode)).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : isValidElement<P>(n) ? textOf(kids(n)) : "";
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => void calls.push(`${name}(${a.map(show).join(",")})`);
const button = (n: ReactNode, label: string, nth = 0) => buttons(n).filter((e) => textOf(e).replace(/\s+/g, " ").trim() === label || e.props["aria-label"] === label)[nth];
/** Presses the nth button named `label` (text or aria-label): what its handlers recorded. */
function press(n: ReactNode, label: string, nth = 0): string {
  calls.length = 0;
  const b = button(n, label, nth);
  if (!b || b.props.disabled) return b ? "<disabled>" : "<no button>";
  (b.props.onClick as () => void)();
  return calls.join(" ");
}
const presses = (n: ReactNode, rs: [string, string][]) => { for (const [l, want] of rs) { const got = press(n, l); check(`„${l}“ → ${want || "nothing"}`, got === want, got); } };

// §F fixtures (statistics only; §6 pins their renders by sha256)
const noop = () => {};
const runde = (o: Partial<RundeSummary> = {}): RundeSummary => ({ key: "k1", rundeId: null, moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II",
  estMin: 12, counts: { quick: 4, deep: 1, set: 2, closed: 1, procedure: 0, retry: 1, integration: 0, relearn: 0 }, state: "planned", progress: null, examWindow: false, examFormat: false, ...o });
const NO_MOCK: ExamReadinessRow["mock"] = { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null };
const exam = (o: Partial<ExamReadinessRow> = {}) => ({ moduleCode: "M5", moduleName: "Statistik II", teil: 0, examId: "e1", date: "2026-11-24", daysUntil: 14, phase: "runup",
  readiness: 72, reviewsSoFar: 20, projection: { high: 0.816, core: 0.9, targetHigh: 0.9, estimate: false, units: { high: 18, t2: 9, core: 3 } }, profile: "confirmed", mock: NO_MOCK, ...o }) as ExamReadinessRow;
const side = (factId: string, page: number, anchor: string, lectureNo = 2) => ({ factId, lectureId: `L${lectureNo}`, lectureNo, sourceId: "S1", page, anchor });
const fig = (factId: string, lectureNo: number, page: number, text: string, anchorKind?: "image") => ({ factId, lectureId: `L${lectureNo}`, lectureNo, moduleCode: "M5", page, text, anchorKind });
const TAPS: ConceptDayView["taps"] = { figures: [fig("f1", 1, 7, "Boxplot zeigt den Median"), fig("f2", 2, 9, "Histogramm rechtsschief"), fig("f3", 2, 11, "", "image")],
  merges: [], // the merge lines (P15): tests/test-concept-graph-ui.ts
  kern: [{ lectureId: "L2", lectureNo: 2, lectureTitle: "Streuungsmaße", moduleCode: "M5", names: ["Varianz", "Standardabweichung", "Spannweite"] }],
  conflicts: [{ id: "c1", moduleCode: "M5", moduleName: "Statistik II", lectureId: "L2", lectureNo: 2, subject: "Varianz", sides: [side("c1", 12, "Varianz ≥ 0"), side("c2", 30, "Varianz < 0 möglich")] }] };
const RESULT = { id: "a1", next: null, deep: { verdict: "pass" }, label: { moduleCode: "M5", moduleName: "Statistik II", family: "deep", concept: "Median", depth: 2, depthForm: "contrast" } } as never;
const BUILD = { lectureId: "L3", lectureTitle: "Korrelation", lectureNo: 3, moduleCode: "M5", moduleName: "Statistik II", runId: "run-3", state: "running", done: 7, total: 19,
  stages: [{ key: "read", state: "done" }, { key: "build", state: "running" }], itemsLive: 4, commitRev: 2, message: "Karten werden gebaut … 7/19" } as never;
const dayOf = (o: Partial<ConceptDayView> = {}) => ({ day: "2026-11-10", budgetMin: 120, plannedMin: 96, doneMin: 45, overBudgetMin: 0, studyDay: true, offReason: null,
  runden: [runde(), runde({ key: "k2", moduleCode: "M4", moduleName: "Statistik I", state: "active", rundeId: "r2", progress: { done: 3, total: 9, firstTry: 2 } })],
  mix: [{ moduleCode: "M5", moduleName: "Statistik II", plannedMin: 60, doneMin: 30, lanes: { breadth: 30, depth: 20, format: 10 } }],
  dropped: [{ moduleCode: "M5", moduleName: "Statistik II", what: "reviews_t2", count: 4, minutes: 6 }], sweepOnly: [{ moduleCode: "M5", lectureNo: 2, tier: "T2", count: 3 }],
  demotedRecent: { t1: 0, t2: 3 }, intake: { newToday: 6, cap: 30, debt: [{ moduleCode: "M5", moduleName: "Statistik II", count: 5 }] },
  exams: [exam(), exam({ examId: "e2", moduleCode: "M4", moduleName: "Statistik I", teil: 1, phase: "window", daysUntil: 8, date: "2026-11-18", sweepsMissed: 0 })],
  mock: null, upcomingMocks: [], proposals: [{ id: "p@2026-11-11", label: "+15 Min/Tag", from: "2026-11-11", to: null, minutesDelta: 15, projection: null }],
  taps: TAPS, building: [], pendingGrades: 2, ungradedCount: 1, results: [RESULT], lectureCount: 2, ...o }) as ConceptDayView;
const planOf = (Plan: unknown, day: ConceptDayView, o: Record<string, unknown> = {}) => h(Plan as never, { day, language: "german",
  building: day.building, results: day.results, openResultId: null, trust: null, actions: {}, onOpenResult: noop, onStart: noop, onResume: noop, onRegradeAll: noop,
  onStop: noop, onResumeBuild: noop, onRetryBuild: noop, ...o });
const quiet = { runden: [], dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 0, cap: 30, debt: [] }, exams: [], mix: [], results: [] };
// the two views as P10–P12 call them (no P13 prop)
function byteCases(Plan: unknown, Details: unknown): [string, ReactNode][] {
  const D = (day: ConceptDayView, language = "german", kids?: ReactNode) => h(Details as never, { day, language }, kids);
  return [["plan", planOf(Plan, dayOf())], ["plan EN", planOf(Plan, dayOf(), { language: "english" })],
    ["plan „deutsch“", planOf(Plan, dayOf(), { language: "deutsch" })],
    ["plan building, stop armed", planOf(Plan, dayOf({ building: [BUILD] }), { building: [BUILD], stopArmedId: "L3" })],
    ["plan no lecture", planOf(Plan, dayOf({ ...quiet, lectureCount: 0, pendingGrades: 0, ungradedCount: 0 }))],
    ["details children", D(dayOf(quiet), "german", h("p", null, "Platz"))],
    ["details sweepsMissed 0", D(dayOf({ ...quiet, exams: [exam({ sweepsMissed: 0 }), exam({ examId: "e3", teil: 2, phase: "eve", daysUntil: 1, sweepsMissed: 0 })] }))]];
}
// §F end

const en = { language: "english" }, KERN = "Statistik II · VL 2Kern gestern: Varianz, Standardabweichung, Spannweite — tippen zum Tauschen";
console.log("§1 the tap lines");
{
  const taps = (t: Partial<ConceptDayView["taps"]>, o: Record<string, unknown> = {}) =>
    h(ConceptDayTaps, { taps: { figures: [], merges: [], kern: [], conflicts: [], ...t }, language: "german", onTap: rec("tap"), names: new Map([["M5", "Statistik II"]]), ...o });
  const all = taps(TAPS);
  check("DE: figure, picture, Kern, conflict", show(lis(all)) === show(["2 Abbildungs-Fakten warten auf dein „Stimmt“ — ansehen", "1 Fakt aus Bild gelesen — stimmt er? ansehen",
    KERN.replace("2K", "2 K"), "Statistik II · VL 2 Zwei Folien widersprechen sich: Varianz — welche Angabe gilt? S. 12: „Varianz ≥ 0“ S. 30: „Varianz < 0 möglich“ ansehen"]), show(lis(all)));
  check("EN", show(lis(taps(TAPS, en))) === show(["2 figure facts wait for your “correct” — view", "1 fact read from a picture — is it right? view",
    "Statistik II · Lecture 2 Core yesterday: Varianz, Standardabweichung, Spannweite — tap to swap",
    "Statistik II · Lecture 2 Two slides disagree: Varianz — which one holds? p. 12: “Varianz ≥ 0” p. 30: “Varianz < 0 möglich” view"]));
  check("never a taught fact's words", !/Boxplot|Histogramm|Streuung|Zusammenführen/.test(T(all)));
  presses(all, [["2 Abbildungs-Fakten warten auf dein „Stimmt“ — ansehen", `tap("figure","L1","open")`], ["1 Fakt aus Bild gelesen — stimmt er? ansehen", `tap("image","L2","open")`],
    [KERN, `tap("kern","L2","open")`], ["S. 12: „Varianz ≥ 0“", `tap("conflict","c1","keep")`], ["S. 30: „Varianz < 0 möglich“", `tap("conflict","c2","keep")`],
    ["ansehen", `tap("conflict","L2","open")`]]);
  check("its question describes the conflict's buttons", button(all, "ansehen")?.props["aria-describedby"] === "concept-conflict-c1");
  const [f1, , f3] = TAPS.figures;
  check("singular / plural; a line hides while empty", show(lis(taps({ figures: [f1, { ...f3, factId: "f4" }, f3] }))) === show(["1 Abbildungs-Fakt wartet auf dein „Stimmt“ — ansehen",
    "2 Fakten aus Bild gelesen — stimmen sie? ansehen"]) && show(lis(taps({ figures: [f3] }))) === show(["1 Fakt aus Bild gelesen — stimmt er? ansehen"]));
  check("nothing: no merges, a lone side, no conflicts", M(taps({ merges: TAPS.merges })) === ""
    && M(taps({ conflicts: [{ ...TAPS.conflicts![0], sides: [side("c1", 12, "Varianz ≥ 0")] }] })) === ""
    && M(taps({ conflicts: undefined })) === "");
  check("module: the day's name, else a real code, never „S:“", lis(taps({ kern: TAPS.kern }, { names: undefined }))[0].startsWith("M5 · VL 2 Kern")
    && lis(taps({ kern: [{ ...TAPS.kern[0], moduleCode: "S:statistik-ii" }] }, { names: undefined }))[0].startsWith("VL 2 Kern gestern"));
  const three = lis(taps({ conflicts: [{ ...TAPS.conflicts![0], sides: [side("x", 4, "a", 1), side("y", 12, "b"), side("z", 30, "c")] }] }))[0];
  check("three sides, two lectures", three.includes("Drei Folien") && three.includes("VL 1, S. 4: „a“ VL 2, S. 12: „b“ VL 2, S. 30: „c“"), three);
}

console.log("§2 the exam strip");
// (shared with §4)
const MOCKS = [{ id: "m1", examId: "e1", day: "2026-11-21", status: "planned", durationMin: 90 }] as never[];
const strip = (exams: ExamReadinessRow[], o: Record<string, unknown> = {}) => h(ConceptExamStrip, { exams, mocks: MOCKS, today: "2026-11-10", language: "german",
  onOpen: (r: ExamReadinessRow) => rec("open")(r.examId), onAcceptMock: rec("accept"), onStartMock: rec("start"), onResumeMock: rec("resume"), ...o });
const row = (examId: string, mock: Partial<ExamReadinessRow["mock"]>, o: Partial<ExamReadinessRow> = {}) => exam({ examId, mock: { ...NO_MOCK, mockId: `m${examId.slice(1)}`, ...mock }, ...o });
const rows = [row("e1", { state: "planned", day: "2026-11-21" }, { teil: 1, profile: "default" }),
  row("e2", { state: "proposed", day: "2026-11-14" }, { moduleCode: "M4", moduleName: "Statistik I", date: "2026-11-18", daysUntil: 8, phase: "window", reviewsSoFar: 19 }),
  row("e3", { state: "planned", day: "2026-11-10", availableToday: true }, { date: "2026-11-11", daysUntil: 1, phase: "eve" }),
  row("e4", { state: "planned", day: "2026-11-07", availableToday: true }, { date: "2026-11-13", daysUntil: 3, phase: "freeze", readiness: null }),
  row("e5", { state: "open", rundeId: "r5" }, { phase: "term", daysUntil: 30, date: "2026-12-10" }),
  row("e6", { state: "planned", day: "2026-11-21", availableToday: true }, { profile: "missing" }), row("e7", { state: "open", rundeId: "r7" }, { profile: "missing" }),
  row("e8", { state: "done", actual: 70, rundeId: "r8" }, { date: "2026-11-10", daysUntil: 0, phase: "examDay", readiness: null })];
const s = strip(rows), pro = `Prognose 72${NN}% — Eine Schätzung aus deinen bisherigen Antworten — keine Note.`, near = `Statistik II · Di 24.11. · 14 Tage ab heute im Klausurformat ${pro}`;
const ap = ` Am Prüfungstag: 82${NN}% Kernfakten (Ziel 90${NN}%)`, apEn = " On exam day: 82% of core facts (target 90%)";
{
  check("„Nächste Klausuren“: head, phase, forecast, profile or mock; E−21…E−1 the exam-day line", T(s).startsWith("Nächste Klausuren") && show(lis(s)) === show([
    `Statistik II Teil I · Di 24.11. · 14 Tage ab heute im Klausurformat ${pro} Probeklausur 21.11. · 90 Min${ap}`,
    `Statistik I · Mi 18.11. · 8 Tage Auffrischfenster Probeklausur-Vorschlag 14.11. — übernehmen?${ap}`,
    `Statistik II · Mi 11.11. · morgen keine neuen Tiefen ${pro} Probeklausur starten${ap}`, `Statistik II · Fr 13.11. · 3 Tage keine neuen Tiefen geplant für 07.11. Probeklausur starten${ap}`,
    `Statistik II · Do 10.12. · 30 Tage ${pro} Probeklausur fortsetzen`, `${near} Profil fehlt${ap}`, `${near} Profil fehlt Probeklausur fortsetzen${ap}`, "Statistik II · Di 10.11. · heute"])
    && T(s).endsWith("heute Prognose je Klausur ab 20 Wiederholungen"), show(lis(s)));
  check("the forecast from 20 reviews, in a Tip", FORECAST_MIN_REVIEWS === 20 && !T(strip([exam({ reviewsSoFar: 19 })])).includes("Prognose 72")
    && /<span style="display:contents"><span[^>]*>Prognose 72/.test(M(strip([exam()]))));
  presses(s, [["Statistik II Teil I · Di 24.11. · 14 Tage", `open("e1")`], ["Probeklausur-Vorschlag 14.11. — übernehmen?", `accept("m2")`], ["Probeklausur fortsetzen", `resume("r5")`]]);
  check("„Probeklausur starten“ → the row's ids, also for a passed day", press(s, "Probeklausur starten") === `start(${show({ mockId: "m3", day: "2026-11-10" })})`
    && press(s, "Probeklausur starten", 1) === `start(${show({ mockId: "m4", day: "2026-11-07" })})`);
  const ens = lis(strip([...rows.slice(0, 3), rows[6]], en));
  check("EN; no exams: nothing; no btn-primary; server days only", show(ens.slice(0, 2)) === show([`Statistik II Part I · Tue 24 Nov · 14 days exam format from today Forecast 72% — An estimate from your answers so far — not a grade. Mock 21 Nov · 90 min${apEn}`,
    `Statistik I · Wed 18 Nov · 8 days refresh window Mock suggestion 14 Nov — accept?${apEn}`]) && ens[2].includes("· tomorrow no new depths Forecast 72%")
    && ens[2].endsWith(`grade. Start mock exam${apEn}`) && ens[3].endsWith(`No profile Resume mock exam${apEn}`) && M(strip([])) === "" && !M(s).includes("btn-primary")
    && dayMonth("2026-02-30", true) + dayMonth("2026-11-07", true) === "07.11.", show(ens));
}

const bud = (o: Partial<ConceptBudgetProps> = {}): P => ({ day: dayOf(), language: "german", open: true, draftWeekdays: [120, 120, 120, 120, 120, 0, 240], draftKernCap: 3,
  saving: false, onToggle: rec("toggle"), onWeekday: rec("weekday"), onKernCap: rec("kern"), onSave: rec("save"), onOffToday: rec("off"), ...o });
console.log("§3 the budget editor");
{
  const B = (o: Partial<ConceptBudgetProps> = {}) => h(ConceptBudget, bud(o) as unknown as ConceptBudgetProps);
  const closed = M(B({ open: false })), open = B(), dis = (n: ReactNode, l: string) => button(n, l)?.props["aria-disabled"] === true;
  const max = CONCEPT_POLICY.calendar.maxDayMinutes, { capMin, capMax } = CONCEPT_POLICY.kern, odd = B({ draftWeekdays: [62, 5, 0, 0, 0, 0, 300] });
  check("closed: the toggle alone; open: its panel, Mo–So, 0 „frei“", vis(closed) === "Tagesbudget" && closed.includes("aria-expanded=\"false\"")
    && M(open).includes("aria-expanded=\"true\" aria-controls=\"concept-budget\"") && T(open).includes("Mo 120 Min Di 120 Min Mi 120 Min Do 120 Min Fr 120 Min Sa frei So 240 Min"), T(open));
  presses(open, [["Montag: 5 Minuten weniger", "weekday(0,115)"], ["Samstag: 5 Minuten mehr", "weekday(5,5)"], ["Sonntag: 5 Minuten weniger", "weekday(6,235)"],
    ["Speichern", "save()"], ["Tagesbudget", "toggle()"]]);
  check("5-minute steps in 0…240 (policy), snapping; Kern 1–6 (policy)", BUDGET_STEP_MIN === 5 && max === 240 && capMin === 1 && capMax === 6
    && dis(open, "Samstag: 5 Minuten weniger") && dis(open, "Sonntag: 5 Minuten mehr") && !dis(open, "Montag: 5 Minuten mehr")
    && press(odd, "Montag: 5 Minuten weniger") + press(odd, "Montag: 5 Minuten mehr") + press(odd, "Dienstag: 5 Minuten weniger") === "weekday(0,60)weekday(0,65)weekday(1,0)" && T(odd).includes("So 240 Min") && T(open).includes("Kernkonzepte je Vorlesung (1–6) 3")
    && dis(B({ draftKernCap: 1 }), "Ein Kernkonzept weniger") && press(B({ draftKernCap: 2 }), "Ein Kernkonzept weniger") === "kern(1)"
    && dis(B({ draftKernCap: 6 }), "Ein Kernkonzept mehr") && press(B({ draftKernCap: 5 }), "Ein Kernkonzept mehr") === "kern(6)");
  check("no „Heute frei nehmen“ on a study day, DE / EN [owner, 2026-11-03]", !/Heute frei|Take today off/.test(T(open)) && !/Heute frei|Take today off/.test(T(B(en))));
  const offDay = (offReason: ConceptDayView["offReason"], o: Partial<ConceptBudgetProps> = {}) => B({ day: dayOf({ studyDay: false, budgetMin: 0, offReason }), ...o });
  check("„Heute doch lernen“ at once; Sunday, exam, sick: neither", press(offDay("off"), "Heute doch lernen") === "off(false)"
    && !T(offDay("off")).includes("Heute frei nehmen") && (["weekday", "exam", "sick"] as const).every((r) => !/Heute frei nehmen|Heute doch lernen/.test(T(offDay(r)))));
  const busy = M(offDay("off", { saving: true }));
  check("saving: „Speichern“ busy, the day-off button waits (aria)", /<button[^>]*aria-disabled="true" aria-busy="true"/.test(busy) && /aria-disabled="true"[^>]*>Heute doch lernen/.test(busy));
  const pd = (id: string, label: string, from: string, to: string, m: number[]) => ({ id, label, from, to, weekdayMinutes: m });
  const per = (language: string) => lis(B({ language, day: dayOf({ periods: [pd("xmas", "Weihnachtsferien", "2026-12-21", "2027-01-03", [120, 120, 120, 120, 120, 120, 60]),
    pd("exams", "Klausurzeit", "2027-02-05", "2027-02-20", Array(7).fill(240)), pd("kur", "Exkursion", "2026-11-16", "2026-11-16", [60, 60, 60, 60, 60, 0, 0]),
    pd("alt", "Alt", "2026-10-01", "2026-10-05", Array(7).fill(0))] }) }));
  check("his periods by date, past ones out, derived ones localised", show(per("german")) === show(["Exkursion · 16.11. · Mo–Fr 60 Min, Sa–So frei",
    "Weihnachtsferien · 21.12.–03.01. · Mo–Sa 120 Min, So 60 Min", "Klausurzeit · 05.02.–20.02. · täglich 240 Min", "Klausurtage: frei"])
    && show(per("english").slice(1)) === show(["Christmas break · 21 Dec–3 Jan · Mon–Sat 120 min, Sun 60 min", "Exam period · 5 Feb–20 Feb · 240 min daily", "Exam days: off"]));
  const his = trs(B({ draftWeekdays: [120, 120, 120, 120, 120, 120, 60] }));
  check("„Was Minuten bringen“: the P3d table DE / EN, his row marked", show(his) === show(["Mo–Sa T1 · T2 behalten Kern Tiefe 4", `60 Min 9,8 · 1,9 2 0${NN}%`,
    `75 Min 11,3 · 2,1 2 0${NN}%`, `90 Min 14,2 · 2,1 3 0${NN}%`, `120 Min (dein Budget) 17,2 · 7,0 3 31${NN}%`, `150 Min 20,9 · 7,8 3 30${NN}%`,
    `180 Min 23,3 · 8,2 3 31${NN}%`]) && !trs(open).some((r) => r.includes("dein Budget"))
    && show(trs(B(en)).slice(0, 2)) === show(["Mon–Sat T1 · T2 kept Core Depth 4", "60 min 9.8 · 1.9 2 0%"]), show(his));
  check("[P3c C] copy, T2 from the policy's minutes; no proposal here", [`ab ${CONCEPT_POLICY.facts.t2SpacedMinutesPerUpload} Minuten je Vorlesung`, `53–69${NN}%`, "Prüfungstag voraussichtlich sitzen", "behaltenen T1-Fakten", "Klausur Transfer"]
    .every((x) => T(open).includes(x)) && !/Vorschlag|Übernehmen/.test(T(open)));
}

console.log("§4 the plan with every P13 prop");
{
  const props = { building: [BUILD], onTap: rec("tap"), onOpenExam: (r: ExamReadinessRow) => rec("openExam")(r.examId), onStartMock: rec("start"),
    onAcceptMock: rec("accept"), onResumeMock: rec("resume"), budget: bud(), proposal: { ...dayOf().proposals[0], projection: "mit Vorschlag 92 %" }, onAdjust: rec("adjust"), onDismissProposal: rec("dismiss") };
  const full = (o: Record<string, unknown> = {}, d: Partial<ConceptDayView> = {}) => planOf(ConceptDayPlan, dayOf(d), { ...props, ...o });
  const text = T(full()), at = ["Neue Ergebnisse", "2 Abbildungs-Fakten", "Im Bau", "Nächste Klausuren", "Heute nicht eingeplant", "Heute nach Modul",
    "Vorschlag: ab 11.11. +15 Min an Lerntagen", "mit Vorschlag 92 %", "Tagesbudget", "Was Minuten bringen"].map((x) => text.indexOf(x));
  check("the book's order of the parts", at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), show(at));
  check("still one btn-primary", (M(full()).match(/btn-primary/g) ?? []).length === 1);
  presses(full(), [["Anpassen", `adjust("p@2026-11-11")`], ["Nicht jetzt", `dismiss("p@2026-11-11")`], [KERN, `tap("kern","L2","open")`],
    ["Statistik II · Di 24.11. · 14 Tage", `openExam("e1")`], ["Speichern", "save()"]]);
  check("each part needs its props; EN", !T(full({ onAdjust: undefined })).includes("Vorschlag") && !T(full({ proposal: null })).includes("Vorschlag")
    && !T(full({ onDismissProposal: undefined })).includes("Nicht jetzt") && !T(full({ onResumeMock: undefined })).includes("Nächste Klausuren")
    && T(full(en)).includes("Suggestion: +15 min on study days from 11 Nov mit Vorschlag 92 % Adjust Not now"));
  const ex = full({}, { exams: rows, mock: MOCKS[0] });
  check("the strip: the day's exams, mocks, study day", T(ex).includes(T(s)));
  presses(ex, [["Probeklausur starten", `start(${show({ mockId: "m3", day: "2026-11-10" })})`], ["Probeklausur-Vorschlag 14.11. — übernehmen?", `accept("m2")`],
    ["Probeklausur fortsetzen", `resume("r5")`]]);
  check("tools row: a focus home wrapping the panel below",
    /<div data-focus-home="" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-3"><button[^>]*aria-expanded="true"/.test(M(full())));
}

console.log("§5 exam reviews not reached");
{
  const det = (exams: ExamReadinessRow[], language = "german") => h(ConceptDayDetails, { day: dayOf({ ...quiet, exams }), language });
  const one = (o: Partial<ExamReadinessRow>, language?: string) => lis(det([exam({ projection: null, ...o })], language))[0];
  check("after its projection line", show(lis(det([exam({ sweepsMissed: 3 })]))) ===
    show([`M5 am Prüfungstag: 82${NN}% Kernfakten (Ziel 90${NN}%)`, "Statistik II: 3 Klausur-Wiederholungen nicht geschafft"]));
  check("singular, English, a Teil", one({ sweepsMissed: 1 }) === "Statistik II: 1 Klausur-Wiederholung nicht geschafft"
    && one({ sweepsMissed: 1 }, "english") === "Statistik II: 1 exam review not reached" && one({ sweepsMissed: 3, teil: 1 }, "english") === "Statistik II Part I: 3 exam reviews not reached"
    && one({ sweepsMissed: 2, teil: 2 }) === "Statistik II Teil II: 2 Klausur-Wiederholungen nicht geschafft");
  check("alone it marks the closed panel; far or 0: none", /^<details class="[^"]*"><summary[\s\S]*?mit Hinweis/.test(M(det([exam({ sweepsMissed: 2, projection: null })])))
    && M(det([exam({ phase: "term", daysUntil: 40, sweepsMissed: 2 })])) === "" && lis(det([exam({ sweepsMissed: 0 })])).length === 1);
}

console.log("§6 without the P13 props = 47e765c");
{
  // moved with each meant change of these views, last 2026-11-29: the Klausurmodus switch removed with the R console (0–4)
  const ORACLE = "b25d94d9914196a7 6961194946c13c9b b25d94d9914196a7 bfa8e858c658e80f 705e7b8596490f7b abb6e346b6f18731 78eddf08de416429".split(" ");
  byteCases(ConceptDayPlan, ConceptDayDetails).forEach(([name, node], i) => {
    const got = createHash("sha256").update(M(node)).digest("hex").slice(0, 16);
    check(`${name} = 47e765c`, got === ORACLE[i], got);
  });
}

// §7 the text pins of these files moved to tests/test-concept-ui-day-4.ts §4 (declutter: room for the strip's checks)

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptlibrary (-7): all checks passed");
