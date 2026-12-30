/**
 * The harness of suite conceptui's hook files (tests/test-concept-ui-hooks.ts, tests/test-concept-ui-hooks-2.ts):
 * a recording `fetch` that answers as the Konzept-Lernen routes do, statistics fixtures (STAT2
 * Statistik II: VL 1 Lagemaße, VL 2 Streuungsmaße — a day view, a team and a ladder deck, a Runde,
 * build views, attempt views), and the render helpers: useConceptDesk rendered once through
 * react-dom/server (effects do not run; a state write after the render is a no-op) and ConceptDesk
 * as DashboardClient mounts it. Pure: no database, no model, no timer.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ConceptDesk, type ConceptDeskProps } from "../src/components/concepts/ConceptDesk";
import { useConceptDesk, type ConceptDeskBundle, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptDeckData, ConceptDeckQuestion } from "../src/lib/concepts/concept-contract";
import type { LectureBuildView, QueueStatusView } from "../src/lib/concepts/library-views";
import type { AttemptView, ConceptDayView, RundeItemView, RundeSummary, RundeView, TapResponse } from "../src/lib/concepts/study-views";

/** Deep equality that ignores key order (bodies are compared as the server parses them). */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)])) : v;
export const eq = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
export const show = (v: unknown) => JSON.stringify(v);

// ── the recording fetch ──
export type Call = { method: string; url: string; body?: unknown };
export type Reply = { status: number; body?: unknown } | "offline";
export type Toast = { variant: string; message: string; action?: string };
const calls: Call[] = [];
/** Per call, whether it carried an AbortSignal (`runde-sync.ts › requestTimeout`, P10R2-COR-08). */
const signals: boolean[] = [];
const toasts: Toast[] = [];
/** What the hooks did besides requests and toasts: tab switches, balance refreshes. */
export const effects = { tabSwitches: [] as string[], balanceRefreshes: 0 };
let reply: (c: Call) => Reply = () => ({ status: 200, body: {} });
/** Replaces `globalThis.fetch` with the recorder (each suite file calls it once, before rendering). */
export function installFetch(): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}) };
    calls.push(c);
    signals.push(!!init?.signal);
    const r = reply(c);
    if (r === "offline") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}
/** A render and the requests it sent (none: effects do not run on the server). */
export function rendering<T>(render: () => T): { value: T; calls: Call[] } {
  calls.length = 0;
  const value = render();
  return { value, calls: [...calls] };
}

/** Every await of a control's chain (the stub answers at once; Response.json reads a stream). */
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
}
/** The requests and toasts one action causes, `routes` answering. Expected console noise of a
 *  refused or offline request is muted. */
export async function record(act: () => unknown, routes: (c: Call) => Reply = serve): Promise<{ calls: Call[]; toasts: Toast[]; signals: boolean[] }> {
  calls.length = 0;
  signals.length = 0;
  toasts.length = 0;
  reply = routes;
  const error = console.error;
  console.error = () => {};
  try {
    await act();
    await settle();
  } finally {
    console.error = error;
  }
  return { calls: [...calls], toasts: [...toasts], signals: [...signals] };
}
/** One route answered differently, the rest as `serve`. */
export const except = (match: (c: Call) => boolean, r: Reply) => (c: Call): Reply => (match(c) ? r : serve(c));

// ── statistics fixtures ──
export const DAY = "2026-11-10"; // a Tuesday
export const KEY2 = `3|Statistik II#2@${DAY}`;

export function attempt(over: Partial<AttemptView> = {}): AttemptView {
  return {
    id: "A1", itemId: "I1", rundeId: "R0", state: "graded", regradable: false, gradedBy: "deep", confidence: "sure", guessed: false, dontKnow: false,
    countsAs: "correct", verdict: null, micro: null,
    deep: { mastery: 80, verdict: "pass", sources: [], audit: "none", cardRev: 1, pages: [4] },
    appeal: null, appealAllowed: true, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
    label: { moduleCode: "STAT2", family: "deep", concept: "Varianz" }, gradedAt: `${DAY}T09:00:00.000Z`, seen: false,
    ...over,
  };
}
export function rundeRow(over: Partial<RundeSummary> = {}): RundeSummary {
  return {
    key: KEY2, rundeId: null, moduleCode: "STAT2", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", estMin: 11,
    counts: { quick: 6, deep: 1, set: 1, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 },
    state: "planned", progress: null, examWindow: false, examFormat: false, ...over,
  };
}
export function build(lectureId: string, over: Partial<LectureBuildView> = {}): LectureBuildView {
  return {
    lectureId, lectureTitle: lectureId === "L1" ? "Lagemaße" : "Streuungsmaße", lectureNo: lectureId === "L1" ? 1 : 2, moduleCode: "STAT2", runId: `U-${lectureId}`,
    state: "running", done: 2, total: 6,
    stages: [{ key: "read", state: "done" }, { key: "build", state: "running" }, { key: "verify", state: "pending" }, { key: "quick", state: "pending" }, { key: "link", state: "pending" }, { key: "deep", state: "pending" }],
    notBefore: null, itemsLive: 3, commitRev: 1, message: null, tokens: { input: 120_000, output: 64_000, byRole: [], budget: 300_000, overBudget: false }, ...over,
  };
}
export function dayView(over: Partial<ConceptDayView> = {}): ConceptDayView {
  return {
    day: DAY, budgetMin: 120, plannedMin: 95, doneMin: 25, overBudgetMin: 0, studyDay: true, offReason: null,
    weekdays: [120, 120, 120, 120, 120, 120, 60], kernCap: 3,
    lanes: { breadth: { budget: 60, used: 20 }, depth: { budget: 40, used: 5 }, format: { budget: 20, used: 0 } },
    runden: [
      rundeRow({ key: `3|Statistik II#1@${DAY}`, rundeId: "R0", state: "done", progress: { done: 9, total: 9, firstTry: 7 } }),
      rundeRow({ key: KEY2 }),
      rundeRow({ key: `3|Statistik II#3@${DAY}`, rundeId: "R3", state: "active", progress: { done: 2, total: 10, firstTry: 2 } }),
    ],
    mix: [], dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 4, cap: 12, debt: [] },
    exams: [], mock: null, upcomingMocks: [], proposals: [], taps: { figures: [], merges: [], kern: [] },
    building: [build("L1"), build("L2")],
    pendingGrades: 1, ungradedCount: 2,
    results: [
      attempt({ id: "A1", gradedAt: `${DAY}T09:00:00.000Z` }),
      // a chain's earlier step: never a result row
      attempt({ id: "A2", itemId: "I2", next: { stepId: "s2", text: "Welche Kennzahl folgt daraus?", reference: "Varianz = Summe der Abweichungsquadrate / n" } }),
      // opened on another device since the deck was read
      attempt({ id: "A0", itemId: "I0", gradedAt: `${DAY}T08:00:00.000Z`, seen: true }),
    ],
    calibration7d: null, pendingIds: ["A9"], ungradedIds: ["A7", "A8"], lectureCount: 2, ...over,
  };
}
export function teamDeck(day: ConceptDayView | null = dayView()): ConceptDeckData {
  return {
    today: DAY, dailyCap: 60, gradedToday: 0, rounds: [], deferred: 0, minutes: day?.plannedMin ?? 0, debt: 0, backoff: 0, unplacedExam: [],
    runningBatches: [], refillRunning: false, upcoming: [], engine: "team", ...(day ? { day } : {}),
  };
}
export const QUESTION: ConceptDeckQuestion = {
  id: "Q1", conceptId: "C1", conceptName: "Median", rank: "A", lectureId: "L1", lectureTitle: "Lagemaße", subjectMain: "Statistik II", semester: 3,
  level: 1, kind: "first", slot: 1, cycleSize: 2, text: "Was misst der Median?", status: "grading", batchId: "B1", minutes: 4, examPulled: false,
};
export function ladderDeck(over: Partial<ConceptDeckData> = {}): ConceptDeckData {
  return {
    today: DAY, dailyCap: 60, gradedToday: 0, rounds: [{ key: `3|Statistik II#1@${DAY}`, subjectMain: "Statistik II", semester: 3, questions: [QUESTION] }],
    deferred: 0, minutes: 4, debt: 0, backoff: 0, unplacedExam: [], runningBatches: ["B1"], refillRunning: false, upcoming: [], ...over,
  };
}
export const ITEM: RundeItemView = {
  id: "I5", family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag",
  moduleCode: "STAT2", moduleName: "Statistik II", headerLecture: "VL 2", headerConcept: null, depth: null, kind: null,
  text: "Wie heißt das Quadrat der Standardabweichung?", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20,
};
export const RUNDE: RundeView = {
  id: "R2", key: KEY2, mode: "study", moduleCode: "STAT2", moduleName: "Statistik II", serverNow: `${DAY}T09:30:00.000Z`, startedAt: `${DAY}T09:30:00.000Z`,
  endsAt: null, predicted: null, items: [ITEM], queue: ["I5"], attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null,
};
export const queueView = (lectures: LectureBuildView[]): QueueStatusView => ({ lectures, pendingGrades: 1, ungraded: 2, background: { queued: 0, parked: 0, waiting: null } });
export const tapOf = (a: AttemptView): TapResponse => ({ attempt: a, queue: null, appended: [], rundeId: null });

/** The server as the routes answer a healthy account. */
export function serve(c: Call): Reply {
  if (c.url === "/api/concepts/deck") return { status: 200, body: teamDeck() };
  if (c.url === "/api/concepts/runde") return { status: 200, body: RUNDE };
  if (c.url.startsWith("/api/concepts/runde/")) return { status: 200, body: { ...RUNDE, id: c.url.slice("/api/concepts/runde/".length) } };
  if (c.url.startsWith("/api/concepts/attempts/")) return { status: 200, body: tapOf(attempt({ id: c.url.slice("/api/concepts/attempts/".length), seen: true })) };
  if (c.url.startsWith("/api/concepts/items/")) return { status: 200, body: { voided: true, queue: null } };
  if (c.url === "/api/concepts/queue") return { status: 200, body: c.method === "POST" ? { ...queueView([build("L1"), build("L2")]), removed: [] } : queueView([build("L1"), build("L2")]) };
  return { status: 404, body: { error: "Not Found" } };
}

// ── the hook harness ──
/** A prop the case never reads (the answer widget's tools). */
export const none = <T,>(): T => undefined as unknown as T;
export function params(over: Partial<UseConceptDeskParams> = {}): UseConceptDeskParams {
  return {
    conceptsGranted: true, activeTab: "dashboard", bgTasks: [], language: "german", initialConceptDeck: null, activeTabRef: { current: "dashboard" }, renamePreset: () => {},
    addToast: (variant, message, opts) => { toasts.push({ variant, message, ...(opts?.action ? { action: opts.action.label } : {}) }); return toasts.length; },
    setActiveTab: (v) => { effects.tabSwitches.push(String(v)); },
    newBgTask: () => "T1", patchBgTask: () => {}, dismissBgTask: () => {}, setPendingWork: () => {}, setShowCreditsModal: () => {},
    refreshBalance: () => { effects.balanceRefreshes++; },
    scribbleEnabled: false, symbolCategories: none(), symbolCategory: none(), chooseSymbolCategory: none(), symbolBarDefaultOpen: none(),
    symbolBarOpenByTask: none(), setSymbolOpenForTask: none(), chemRecents: none(), chemEnabled: false, blockAnswerPaste: none(), revertGuardRef: none(),
    lastChemFixRef: none(), rememberFormula: none(),
    ...over,
  };
}
export function renderHook(p: UseConceptDeskParams): UseConceptDeskResult {
  const box: { out?: UseConceptDeskResult } = {};
  function Harness() {
    box.out = useConceptDesk(p);
    return null;
  }
  renderToStaticMarkup(h(Harness));
  if (!box.out) throw new Error("the hook harness did not render");
  return box.out;
}
const ROUTER = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} } as unknown as AppRouterInstance;
/** ConceptDesk as DashboardClient mounts it (DailyReadingCard needs the app router). `edit` stands
 *  in for state the hooks reach only through effects or dispatches; `extra` overrides a prop. */
export function renderDesk(p: UseConceptDeskParams, edit?: (b: ConceptDeskBundle) => ConceptDeskBundle, extra: Partial<ConceptDeskProps> = {}): string {
  function Harness() {
    const { conceptDesk } = useConceptDesk(p);
    if (!conceptDesk) return null;
    const props: ConceptDeskProps = {
      conceptDesk: edit ? edit(conceptDesk) : conceptDesk, language: p.language,
      setActiveTab: () => {}, dailyReading: null, passRate30: { passed: 8, total: 10 }, ...extra,
    };
    return h(ConceptDesk, props);
  }
  return renderToStaticMarkup(h(AppRouterContext.Provider, { value: ROUTER }, h(Harness)));
}
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
/** All text of the markup, tags as spaces. */
export const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]).replace(/\s+/g, " ").trim();
