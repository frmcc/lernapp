// @suite conceptprocedure
// P14 visual check (2026-10-14): its five fixes, each with its counter-case (statistics only). §1 VIS14-1 the Runde counts
// (a procedure unit's relearn: -13 §5) · §2 VIS14-5 the working area's title · §3 VIS14-4 leaving a Runde (`ConceptDesk ›
// leftRundeTarget` on fakes, the desk's effect run by hand) · §4 VIS14-2 `runde-state.ts › shownAnswer` · in a fake DOM
// (useConceptDesk's real hooks under act, as tests/test-concept-library-13.ts): §5 VIS14-2 the sitting · §6 VIS14-3 Escape.
import * as React from "react";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { countsText } from "../src/components/concepts/ConceptDayRunden";
import { ConceptDesk, leftRundeTarget, type ConceptDeskProps } from "../src/components/concepts/ConceptDesk";
import { mockOpenCount } from "../src/components/concepts/ConceptMockSitting";
import { ConceptWorkArea } from "../src/components/concepts/ConceptWorkArea";
import { QuizTaskCard } from "../src/components/quiz/QuizTaskCard";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import { INITIAL_RUNDE_STATE, answerOf, rundeReducer, shownAnswer, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, RundeSummary, RundeView } from "../src/lib/concepts/study-views";
import { DAY, ITEM, KEY2, RUNDE, attempt, dayView, params, renderDesk, renderHook, rundeRow, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const noop = () => {};
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const run = (s: RundeState, ...events: RundeEvent[]) => events.reduce(rundeReducer, s);

// ── fixtures: M25 Statistik II, a Probeklausur with two calculations (the pane's sitting) ──
const proc = (fields: string[]): RundeItemView["procedure"] =>
  ({ stage: "full", steps: [], fields: fields.map((label, i) => ({ key: `f.${i + 1}`, label, unit: null })), table: null, selfExplain: null, interpretation: null });
const A5: RundeItemView = { ...ITEM, id: "P5", family: "procedure", answerMode: "numeric", confidenceMode: "none", moduleCode: "M25", headerLecture: "VL 4", procedure: proc(["r"]),
  text: "Aufgabe 5: Berechnen Sie die Korrelation nach Pearson." };
const A6: RundeItemView = { ...A5, id: "P6", procedure: proc(["t", "p"]), text: "Aufgabe 6: Prüfen Sie, ob sich die Gruppen unterscheiden (α = .05)." };
const SHEET: RundeItemView = { ...ITEM, id: "S7", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "none", depth: 2, moduleCode: "M25",
  text: "Warum wird bei der Stichprobenvarianz durch n − 1 geteilt?" };
const CHAIN: RundeItemView = { ...SHEET, id: "C8", family: "chain", answerMode: "chain", text: "Eine Studie mit n = 40 …",
  chain: { stepCount: 2, step: { key: "s1", prompt: "Welche Prüfgröße passt?" } } };
const MOCK = (items: RundeItemView[]): RundeView => ({ ...RUNDE, id: "RM", key: `mock:${DAY}`, mode: "mock", moduleCode: "M25", items, queue: items.map((i) => i.id),
  serverNow: `${DAY}T09:00:00Z`, endsAt: `${DAY}T10:00:00Z`, predicted: 70 });
const loaded = (r: RundeView) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });

console.log("§1 [VIS14-1] the Runde counts: „{p} Rechenaufgaben“ / „{p} calculations“");
{
  const c = (o: Partial<RundeSummary["counts"]>): RundeSummary["counts"] => ({ quick: 0, deep: 0, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0, ...o });
  check("M25: three calculations alone (it showed no count line)", countsText(c({ procedure: 3 }), true) === "3 Rechenaufgaben" && countsText(c({ procedure: 3 }), false) === "3 calculations");
  check("M24: two deep questions beside three calculations (they were hidden); one is singular",
    countsText(c({ deep: 2, procedure: 3 }), true) === "2 Tiefenfragen · 3 Rechenaufgaben" && countsText(c({ deep: 2, procedure: 3 }), false) === "2 deep questions · 3 calculations"
    && countsText(c({ procedure: 1, relearn: 1 }), true) === "1 Rechenaufgabe" && countsText(c({ procedure: 1 }), false) === "1 calculation");
  check("…in the book's order, before „Nachfassen“; counter-case: no calculation, no part (the P10 line unchanged)",
    countsText(c({ quick: 4, closed: 1, deep: 1, set: 2, procedure: 2, retry: 1 }), true) === "5 Karten · 1 Tiefenfrage · 2 Aufzählungen · 2 Rechenaufgaben · 1 Nachfassen"
    && countsText(c({ quick: 4, closed: 1, deep: 1, set: 2, retry: 1 }), true) === "5 Karten · 1 Tiefenfrage · 2 Aufzählungen · 1 Nachfassen"
    && countsText(c({ quick: 5, retry: 1 }), false) === "5 cards · 1 retry");
  const plan = (o: Partial<ConceptDayPlanProps> = {}) => renderToStaticMarkup(h(ConceptDayPlan, { day: dayView({ runden: [
    rundeRow({ key: "k25", moduleCode: "M25", moduleName: "Statistik II", estMin: 10, counts: c({ procedure: 3 }) }),
    rundeRow({ key: "k24", moduleCode: "M24", moduleName: "Statistik I", subjectMain: "Statistik I", estMin: 10, counts: c({ deep: 2, procedure: 3 }) })] }), language: "german", building: [], results: [],
  openResultId: null, trust: null, actions: {} as never, onOpenResult: noop, onStart: noop, onResume: noop, onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop,
  ...o }));
  const p = plain(plan());
  check("the day's rows: „M25 Statistik II 3 Rechenaufgaben · ≈ 10 Min“, „M24 Statistik I 2 Tiefenfragen · 3 Rechenaufgaben · ≈ 10 Min“",
    p.includes("M25 Statistik II 3 Rechenaufgaben · ≈ 10 Min") && p.includes("M24 Statistik I 2 Tiefenfragen · 3 Rechenaufgaben · ≈ 10 Min"), p);
  check("…English", plain(plan({ language: "english" })).includes("M24 Statistik I 2 deep questions · 3 calculations · ≈ 10 min"));
}

console.log("§2 [VIS14-5] the working area's title fits one line at 375 px");
{
  const desk = renderHook(params({ initialConceptDeck: teamDeck() })).conceptDesk;
  if (!desk) throw new Error("no desk bundle");
  // the answer tools the harness leaves out, as the dashboard hands them in
  const sheet = { ...desk.sheet, interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chemRecents: [],
    symbolBarOpenByTask: {}, insertIntoAnswer: noop, blockAnswerPaste: noop } as unknown as typeof desk.sheet;
  const area = (language: string) => renderToStaticMarkup(h(ConceptWorkArea, { item: A6, idx: 1, sheet, language }));
  const [de, en] = [area("german"), area("english")];
  check("„Nebenrechnung“ / „Scratch work“ alone in QuizTaskCard's one-line title; the placeholder says it is not graded",
    /<h3 class="caps-label !text-ink-600 truncate">Nebenrechnung<\/h3>/.test(de) && de.includes('placeholder="Dein Rechenweg (wird nicht bewertet)"')
    && /<h3 class="caps-label !text-ink-600 truncate">Scratch work<\/h3>/.test(en) && en.includes('placeholder="Your working (not graded)"'), [de.slice(0, 400)]);
  check("…counter-case: „— wird nicht bewertet“ / „— not graded“ no longer in the title (it was cut: „NEBENRECHNUNG — WIRD NICHT BEW…“)",
    !/<h3[^>]*>[^<]*bewertet/.test(de) && !/<h3[^>]*>[^<]*graded/.test(en));
  const v1 = renderToStaticMarkup(h(QuizTaskCard, { ...sheet, task: { id: "T3", header: "", label: "Aufgabe 3 — Standardfehler berechnen", questionText: "SE = s / √n?" }, idx: 2,
    isMC: false, language: "german" }));
  check("…counter-case: QuizTaskCard itself unchanged — a v1 task keeps its long title in the same truncating line, and v1's own placeholder",
    v1.includes('<h3 class="caps-label !text-ink-600 truncate">Aufgabe 3 — Standardfehler berechnen</h3>') && v1.includes("Antworte in eigenen Worten"));
}

console.log("§3 [VIS14-4] leaving a Runde: its own „Fortsetzen“, else the first row's button, never the body");
{
  type Fake = { name: string; attrs: Record<string, string>; kids: Fake[]; focused?: boolean };
  const el = (name: string, attrs: Record<string, string> = {}, kids: Fake[] = []): Fake => ({ name, attrs, kids });
  const all = (f: Fake): Fake[] => f.kids.flatMap((k) => [k, ...all(k)]);
  /** The DOM calls `leftRundeTarget` makes, on a fake tree (its first button in document order). */
  const dom = (f: Fake): Element => ({
    querySelectorAll: (sel: string) => (sel === "[data-runde-key]" ? all(f).filter((x) => "data-runde-key" in x.attrs).map(dom) : []),
    querySelector: (sel: string) => { const b = sel === "button" ? all(f).find((x) => x.name === "button") : undefined; return b ? dom(b) : null; },
    getAttribute: (n: string) => f.attrs[n] ?? null, focus: () => { f.focused = true; }, fake: f,
  }) as unknown as Element;
  const fakeOf = (e: Element | null) => { const f = (e as unknown as { fake?: Fake } | null)?.fake; return f ? f.attrs.name ?? f.name : null; };
  /** A Runde row: its line and, unless it is done, its one button (named by the test). */
  const row = (key: string, button: string | null) => el("div", { "data-runde-key": key }, button ? [el("p"), el("button", { name: button })] : [el("p")]);
  // the day not yet read anew: M5 planned (the lead), the paused M25 still „Runde starten“, a done row (no button)
  const day = el("div", {}, [el("h1"), el("div", {}, [row("M5", "start-M5"), row("M25", "start-M25"), row("M24-done", null)])]);
  const heading = dom(el("h1-home"));
  const t = (key: string | null, d = day) => fakeOf(leftRundeTarget(key, dom(d), heading as HTMLElement));
  check("the paused M25: its own row's button, not the lead M5's (the pane: Enter there started the wrong Runde)", t("M25") === "start-M25");
  check("…counter-cases: a Runde without a row (a mock), a finished one (no button), none → the first row's button; no row at all → the heading",
    t("mock:RM") === "start-M5" && t("M24-done") === "start-M5" && t(null) === "start-M5" && t("M25", el("div", {}, [el("h1")])) === "h1-home");
  // the desk's effect, run by hand: ConceptDesk called under a faked dispatcher (its useRef slots kept per render, effects run after)
  const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const refs: { current: unknown }[] = [];
  const render = (props: ConceptDeskProps) => {
    let i = 0;
    const effects: (() => unknown)[] = [], prev = internals.H;
    internals.H = { useMemo: (fn: () => unknown) => fn(), useEffect: (fn: () => unknown) => void effects.push(fn),
      useRef: (init: unknown) => (refs[i] ??= { current: init }, refs[i++]) };
    try { ConceptDesk(props); } finally { internals.H = prev; }
    for (const fn of effects) fn();
  };
  const bundle = renderHook(params({ initialConceptDeck: teamDeck() })).conceptDesk;
  if (!bundle) throw new Error("no desk bundle");
  const props = (state: RundeState): ConceptDeskProps => ({ conceptDesk: { ...bundle, runde: { ...bundle.runde, state } }, language: "german",
    setActiveTab: noop, dailyReading: null, passRate30: null });
  const leave = (onScreen: RundeView, d: Fake) => {
    refs.length = 0;
    for (const f of all(d)) f.focused = false;
    render(props(loaded(onScreen)));
    refs[0].current = dom(d); // deskRef, then headingRef: the desk's first two refs
    refs[1].current = heading;
    render(props(run(loaded(onScreen), { type: "pause" })));
    const f = all(d).find((x) => x.focused);
    return f ? f.attrs.name ?? f.name : null;
  };
  check("ConceptDesk: „Pause“ on M25 → M25's own button (it becomes „Fortsetzen · 0/3“ under the same element once the day is read anew)",
    leave({ ...RUNDE, key: "M25" }, day) === "start-M25");
  check("…counter-case: a mock left (no row of its own) → the first row's button", leave(MOCK([A5]), day) === "start-M5");
  const plan = (keyRows?: boolean) => renderToStaticMarkup(h(ConceptDayPlan, { day: dayView(), language: "german", building: [], results: [], openResultId: null, trust: null,
    actions: {} as never, onOpenResult: noop, onStart: noop, onResume: noop, onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop,
    keyRows }));
  const keys = (html: string) => [...html.matchAll(/data-runde-key="([^"]*)"/g)].map((x) => x[1]);
  const all3 = [0, 2, 1].map((i) => dayView().runden[i].key); // one module's card: done, active, planned
  check("`keyRows`: each Runde row carries its key, and the desk passes it; counter-case: without it the day plan's markup has none (47e765c's bytes, -library-7 §6)",
    js(keys(plan(true))) === js(all3) && js(keys(renderDesk(params({ initialConceptDeck: teamDeck() })))) === js(all3) && keys(plan()).length === 0);
}

console.log("§4 [VIS14-2] what „Abgeben“ saves first: what „Speichern“ / Enter would record (runde-state.ts › shownAnswer)");
{
  const none = () => false, typed = () => true;
  const on = (items: RundeItemView[], cursor: string, ...e: RundeEvent[]) => run(loaded(MOCK(items)), { type: "goto", itemId: cursor }, ...e);
  const draft = { fields: { "f.1": " 2,41 ", "f.2": ",021" } };
  check("a calculation typed, never saved: its fields as „Speichern“ sends them (answerOf: trimmed), no confidence",
    js(shownAnswer(on([A5, A6], "P6"), { P6: draft }, none)) === js({ itemId: "P6", confidence: null, guessed: false, dontKnow: false, fields: { "f.1": "2,41", "f.2": ",021" } })
    && js(shownAnswer(on([A5, A6], "P6"), { P6: draft }, none)) === js(answerOf(A6, draft)));
  check("a quick line: its text", js(shownAnswer(on([{ ...ITEM, id: "Q1" }], "Q1"), { Q1: { text: "Varianz " } }, none)) === js(answerOf(ITEM, { text: "Varianz" })).replace("I5", "Q1"));
  check("a sheet he wrote on: ConceptRunde's save (the hook composes its text); a chain: its step",
    js(shownAnswer(on([SHEET], "S7"), {}, typed)) === js({ itemId: "S7", confidence: null, guessed: false, dontKnow: false })
    && js(shownAnswer(on([CHAIN], "C8"), {}, typed)) === js({ itemId: "C8", stepId: "s1", confidence: null, guessed: false, dontKnow: false }));
  check("…counter-cases, nothing to save: an empty draft or sheet, a reported item, a study Runde, the confirm row's phase (its item inert)",
    shownAnswer(on([A5, A6], "P6"), {}, none) === null && shownAnswer(on([A5, A6], "P6"), { P6: { fields: { "f.1": "  " } } }, none) === null
    && shownAnswer(on([SHEET], "S7"), {}, none) === null && shownAnswer(on([A5, A6], "P6", { type: "reported", itemId: "P6", queue: null }), { P6: draft }, none) === null
    && shownAnswer(loaded({ ...RUNDE, items: [A6], queue: ["P6"] }), { P6: draft }, none) === null
    && shownAnswer(on([A5, A6], "P6", { type: "confirmSubmit" }), { P6: draft }, none) === null);
}

// ── the fake DOM (tests/test-concept-library-13.ts's) ──
type Timer = { at: number; fn: () => void; every: number | null };
const timers = new Map<number, Timer>();
let timerSeq = 0;
const timer = (every: boolean) => (fn: () => void, ms = 0): number => { timers.set(++timerSeq, { at: ms, fn, every: every ? ms : null }); return timerSeq; };
const unset = (id?: number) => void timers.delete(id ?? -1);
const win = { setTimeout: timer(false), setInterval: timer(true), clearTimeout: unset, clearInterval: unset, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

type Call = { method: string; url: string; body?: Record<string, unknown> };
type Reply = { status: number; body?: unknown };
let calls: Call[] = [], route: (c: Call) => Reply = () => ({ status: 404 });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as Record<string, unknown> } : {}) };
  calls.push(c);
  const r = route(c);
  return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const toasts: string[] = [];
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  toasts.length = 0;
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
let out: UseConceptDeskResult | null = null;
const desk = () => { if (!out?.conceptDesk) throw new Error("no desk bundle"); return out.conceptDesk; };
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
async function mount(): Promise<Root> {
  timers.clear();
  store.clear();
  const p = params({ initialConceptDeck: teamDeck(dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] })), activeTab: "dashboard",
    activeTabRef: { current: "dashboard" }, addToast: (_v, m) => toasts.push(m), setActiveTab: noop });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  const root = createRoot(box);
  await step(() => root.render(h(Probe, { p })));
  return root;
}
const st = () => desk().runde.state, m = () => desk().mock;
/** The routes a sitting talks to: start, each answer sealed (`next` for a chain's first step; `fail` refuses answers), submit. */
let sealed = 0, failAnswers: number | null = null;
const sitting = (items: RundeItemView[]) => (c: Call): Reply => {
  if (c.url === "/api/concepts/mock") return { status: 200, body: MOCK(items) };
  if (c.url === "/api/concepts/runde/RM" && c.body?.action === "attempt") {
    if (failAnswers !== null) return { status: failAnswers, body: { error: "Failed" } };
    const itemId = String(c.body.itemId), next = itemId === "C8" && c.body.stepId === "s1" ? { stepId: "s2", text: "Was folgt für H0?", reference: "t = 2,41" } : null;
    const a: AttemptView = attempt({ id: `A${++sealed}`, itemId, rundeId: "RM", state: "sealed", deep: null, confidence: null, countsAs: "none", next });
    return { status: 200, body: { attempt: a, queue: items.map((i) => i.id), appended: [] } };
  }
  if (c.url === "/api/concepts/runde/RM") return { status: 200, body: { ...MOCK(items), mockResult: { provisional: true, openPending: 0, score: null, predicted: 70, byFormat: [], weak: [] } } };
  if (c.url === "/api/concepts/deck") return { status: 200, body: teamDeck() };
  if (c.url === "/api/concepts/runde") return { status: 200, body: RUNDE };
  if (c.url === "/api/concepts/library") return { status: 200, body: { engine: "team", modules: [], lectures: [] } };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } };
  return { status: 404, body: { error: "Not Found" } };
};
const answers = () => calls.filter((c) => c.body?.action === "attempt").map((c) => ({ itemId: c.body?.itemId, stepId: c.body?.stepId, text: c.body?.text, fields: c.body?.fields,
  confidence: c.body?.confidence }));
const actions = () => calls.filter((c) => c.method === "POST").map((c) => String(c.body?.action));
const open = () => { const r = st().runde; return r ? mockOpenCount(r, st().statuses) : -1; };
async function sit(items: RundeItemView[]): Promise<Root> {
  route = sitting(items);
  failAnswers = null;
  const root = await mount();
  await step(() => m().openPredict({ mockId: "MK1", day: null }));
  await step(() => m().start(70));
  return root;
}

async function main() {
  console.log("§5 [VIS14-2] „Abgeben“ with the last item filled but unsaved (the pane: Aufgabe 6, „2,41“ and „,021“ without Enter)");
  {
    await sit([A5, A6]);
    await step(() => desk().runde.controls.setDraft("P5", { fields: { "f.1": "0,61" } }));
    await step(() => desk().runde.controls.submit(answerOf(A5, { fields: { "f.1": "0,61" } })));
    check("Aufgabe 5 saved by „Speichern“: the sitting moves on to Aufgabe 6", st().cursor === "P6" && js(answers()) === js([{ itemId: "P5", fields: { "f.1": "0,61" }, confidence: null }]));
    await step(() => desk().runde.controls.setDraft("P6", { fields: { "f.1": "2,41", "f.2": ",021" } }));
    await step(() => m().confirmSubmit());
    check("„Abgeben“: Aufgabe 6 saved first — its fields as „Speichern“ would — then „Alles beantwortet — jetzt abgeben?“ (it said „1 unbeantwortet“)",
      js(answers()) === js([{ itemId: "P6", fields: { "f.1": "2,41", "f.2": ",021" }, confidence: null }]) && js(actions()) === js(["attempt"]) && st().phase === "confirmSubmit" && open() === 0,
      { a: answers(), phase: st().phase, open: open() });
    await step(() => m().submit());
    check("…the confirm row's „Abgeben“ submits with both answered (the server grades each latest answer: conceptmock-6 §1); no second save",
      js(actions()) === js(["submit"]) && st().phase === "submitted", { a: actions(), phase: st().phase });
  }
  {
    await sit([A5, A6]);
    await step(() => desk().runde.controls.setDraft("P5", { fields: { "f.1": "0,61" } }));
    await step(() => desk().runde.controls.submit(answerOf(A5, { fields: { "f.1": "0,61" } })));
    await step(() => m().confirmSubmit());
    check("counter-case: nothing typed on screen → no save, „1 unbeantwortet — trotzdem abgeben?“", js(actions()) === js([]) && st().phase === "confirmSubmit" && open() === 1);
    await step(() => m().cancelSubmit());
    await step(() => desk().runde.controls.goto("P5"));
    await step(() => m().confirmSubmit());
    check("…back on a saved answer, unchanged → not sent again", js(actions()) === js([]) && st().phase === "confirmSubmit");
    await step(() => m().cancelSubmit());
    await step(() => desk().runde.controls.setDraft("P5", { fields: { "f.1": "0,62" } }));
    await step(() => m().confirmSubmit());
    check("…changed since → saved anew (what „Speichern“ would record)", js(answers()) === js([{ itemId: "P5", fields: { "f.1": "0,62" }, confidence: null }]) && st().phase === "confirmSubmit");
  }
  {
    await sit([A5, A6]);
    await step(() => desk().runde.controls.goto("P6"));
    await step(() => desk().runde.controls.setDraft("P6", { fields: { "f.1": "2,41" } }));
    failAnswers = 503;
    await step(() => m().confirmSubmit());
    check("a save that fails: no confirm, the sitting stays on Aufgabe 6 with the Runde's own line („Nicht gesendet — nochmal versuchen“), nothing submitted",
      js(actions()) === js(["attempt"]) && st().phase === "answering" && st().cursor === "P6" && st().error === "send", { a: actions(), phase: st().phase, e: st().error });
    await step(() => m().submit());
    check("…a submit from the sitting itself saves first too: refused again → nothing submitted, not busy",
      js(actions()) === js(["attempt"]) && st().phase === "answering" && m().submitting === false, actions());
    failAnswers = null;
    await step(() => m().submit());
    check("…once the save goes through: saved, then submitted", js(actions()) === js(["attempt", "submit"]) && st().phase === "submitted", actions());
  }
  {
    await sit([SHEET, CHAIN]);
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, S7: "Ein Freiheitsgrad geht an den Mittelwert verloren." })));
    await step(() => m().confirmSubmit());
    check("a written answer on screen: its text saved first, no confidence", js(answers()) === js([{ itemId: "S7", text: "Ein Freiheitsgrad geht an den Mittelwert verloren.", confidence: null }])
      && st().phase === "confirmSubmit", answers());
    await step(() => m().cancelSubmit());
    await step(() => desk().runde.controls.goto("S7"));
    await step(() => m().confirmSubmit());
    const unchanged = actions();
    await step(() => m().cancelSubmit());
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, S7: "Weil ein Freiheitsgrad an den Mittelwert verloren geht." })));
    await step(() => m().confirmSubmit());
    check("…back on it unchanged → not sent again; its text changed → saved anew", js(unchanged) === js([])
      && js(answers()) === js([{ itemId: "S7", text: "Weil ein Freiheitsgrad an den Mittelwert verloren geht.", confidence: null }]), { unchanged, a: answers() });
    await step(() => m().cancelSubmit());
    await step(() => desk().runde.controls.goto("C8"));
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, C8: "Ein t-Test für unabhängige Stichproben." })));
    await step(() => m().confirmSubmit());
    check("a chain's step on screen: saved as its step; the chain is not done yet (1 open)", js(answers()) === js([{ itemId: "C8", stepId: "s1", text: "Ein t-Test für unabhängige Stichproben.", confidence: null }])
      && st().phase === "confirmSubmit" && st().cursor === "C8" && open() === 1, { a: answers(), open: open() });
    await step(() => m().cancelSubmit());
    await step(() => m().confirmSubmit());
    check("…counter-case: step 2 shows step 1's text unchanged → never sent as step 2's answer", js(actions()) === js([]) && st().phase === "confirmSubmit");
  }

  console.log("§6 [VIS14-3] Escape with „Weiß ich nicht“ armed");
  {
    route = sitting([A5]);
    await mount();
    await step(() => desk().runde.controls.start(KEY2));
    await step(() => desk().runde.controls.armDontKnow());
    let taken = false;
    await step(() => { taken = out?.conceptEscape() ?? false; });
    check("armed: Escape disarms (taken), the Runde stays", taken && st().phase === "answering" && !st().armedDontKnow && st().runde?.id === "R2");
    await step(() => { taken = out?.conceptEscape() ?? false; });
    check("…the next Escape pauses", taken && st().phase === "idle");
    await step(() => desk().runde.controls.start(KEY2));
    await step(() => { taken = out?.conceptEscape() ?? false; });
    check("counter-case: not armed → the first Escape pauses", taken && st().phase === "idle");
    await sit([A5, A6]);
    await step(() => desk().runde.controls.armDontKnow());
    await step(() => { taken = out?.conceptEscape() ?? false; });
    check("counter-case: a mock sitting armed — Escape not taken, the sitting and its arm untouched", !taken && st().phase === "answering" && st().armedDontKnow && st().runde?.mode === "mock");
  }
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-14.ts): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });

