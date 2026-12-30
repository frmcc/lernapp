// @suite conceptlibrary
// Konzept-Lernen, the first load (2026-12-01) — useConceptDesk in a fake DOM (as tests/test-concept-library-13.ts): the deck the
// page sends behind its shell (`laterConceptDeck`: it lands as the desk's deck, a failed or missing one is fetched, a read of the
// desk's own that answered first stays), the account's engine before the first deck (`conceptEngine`), and the module cards' exam
// rows, which are the day view's (`library-sync.ts › withDayExams`: the library's summary and the profiles read carry none).
// react-dom/client under act, manual timers, a recording fetch; statistics only.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LATER_DECK_WAIT_MS, useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptDeckData, ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import type { ConceptModuleSummary, ProfilesData } from "../src/lib/concepts/library-views";
import { RUNDE_REQUEST_TIMEOUT_MS } from "../src/lib/concepts/runde-sync";
import type { ExamReadinessRow } from "../src/lib/concepts/study-views";
import { dayView, ladderDeck, params, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const show = (v: unknown) => JSON.stringify(v);

// ── the fake DOM (tests/test-concept-library-13.ts's) ──
type Timer = { ms: number; fn: () => void };
const timers = new Map<number, Timer>(), noop = (): void => {};
let timerSeq = 0;
const timer = (fn: () => void, ms = 0): number => { timers.set(++timerSeq, { ms, fn }); return timerSeq; };
const unset = (id?: number) => void timers.delete(id ?? -1);
const win = { setTimeout: timer, setInterval: timer, clearTimeout: unset, clearInterval: unset, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

type Call = { method: string; url: string };
type Reply = { status: number; body?: unknown };
let calls: Call[] = [], route: (c: Call) => Reply = () => ({ status: 404 });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input) };
  calls.push(c);
  const r = route(c);
  return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const urls = () => calls.map((c) => `${c.method} ${c.url.slice(14)}`);
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
/** One step inside act; its requests from a clean log. */
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
let out: UseConceptDeskResult | null = null;
const desk = () => { if (!out?.conceptDesk) throw new Error("no desk bundle"); return out.conceptDesk; };
const lib = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary; };
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
/** useConceptDesk as DashboardClient mounts it, on `tab`. */
async function mount(over: Partial<UseConceptDeskParams>, tab = "dashboard") {
  timers.clear();
  const p = params({ activeTab: tab, activeTabRef: { current: tab }, addToast: () => 0, setActiveTab: noop, ...over });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  const r: Root = createRoot(box);
  await step(() => r.render(h(Probe, { p })));
}
/** A promise the case settles by hand: the page's deck still on its way. */
function later(): { promise: Promise<ConceptDeckData | null>; land: (d: ConceptDeckData | null) => void; fail: () => void } {
  let land: (d: ConceptDeckData | null) => void = noop, fail: () => void = noop;
  const promise = new Promise<ConceptDeckData | null>((res, rej) => { land = res; fail = () => rej(new Error("the response was cut short")); });
  return { promise, land, fail };
}

// ── fixtures (statistics) ──
const S2 = { semester: 3, subjectMain: "Statistik II" }, W = { semester: 3, subjectMain: "Wahrscheinlichkeitsrechnung" };
const exam = (examId: string, m: typeof S2, daysUntil: number) => ({ moduleCode: "M5", moduleName: m.subjectMain, ...m, teil: 0, examId, label: "Klausur", date: "2026-12-10", daysUntil,
  phase: "term", readiness: 72, reviewsSoFar: 24, projection: null, profile: "confirmed", windowUnplaced: 0, dormant: false, sweepsMissed: 0 }) as unknown as ExamReadinessRow;
const mod = (code: string, m: typeof S2): ConceptModuleSummary => ({ moduleCode: code, moduleName: m.subjectMain, ...m, lectureCount: 1,
  exams: [], profile: "missing", openProposals: 0, dormant: false, predecessor: null, backfillable: 0, backfill: null });
const SUMMARY: ConceptTeamLibraryData = { engine: "team", modules: [mod("M5", S2), mod("M6", W)], lectures: [] };
const PROFILES = { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } as unknown as ProfilesData;
const quiet = { building: [], pendingIds: [], pendingGrades: 0, results: [] };
const DAY_A = dayView({ ...quiet, plannedMin: 40, exams: [exam("e1", S2, 9)] }), DAY_B = dayView({ ...quiet, plannedMin: 77 });
const serveWith = (deck: ConceptDeckData) => (c: Call): Reply => {
  if (c.url === "/api/concepts/library") return { status: 200, body: SUMMARY };
  if (c.url === "/api/concepts/deck") return { status: 200, body: deck };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: PROFILES };
  if (c.url === "/api/concepts/queue") return { status: 200, body: { lectures: [], pendingGrades: 0, ungraded: 0, background: { queued: 0, parked: 0, waiting: null } } };
  return { status: 404, body: { error: "Not Found" } };
};

async function main() {
  console.log("§1 the deck the page sends behind its shell");
  {
    route = serveWith(teamDeck(DAY_B));
    const l = later();
    await mount({ laterConceptDeck: l.promise, conceptEngine: "team" });
    check("on its way: no deck, no request — the mount GET waits for it", desk().deck === null && !urls().includes("GET deck"), show(urls()));
    check("…the desk is the team's by the server's word (its frame says „Einen Moment…“), the library knows it too", desk().engine === "team" && desk().day === null
      && !desk().deckFailed && lib().builds !== null);
    await step(() => l.land(teamDeck(DAY_A)));
    check("landed: it is the deck, no request", desk().deck?.day?.plannedMin === 40 && desk().day?.plannedMin === 40 && !calls.length, show(urls()));
  }
  {
    route = serveWith(teamDeck(DAY_B));
    const l = later();
    await mount({ laterConceptDeck: l.promise, conceptEngine: "team" });
    await step(() => l.land(null));
    check("the server's read failed (null): the desk fetches it itself", urls().filter((u) => u === "GET deck").length === 1 && desk().day?.plannedMin === 77, show(urls()));
  }
  {
    route = serveWith(teamDeck(DAY_B));
    const l = later();
    await mount({ laterConceptDeck: l.promise, conceptEngine: "team" });
    await step(() => l.fail());
    check("a response cut short (the promise rejects): fetched as well", urls().filter((u) => u === "GET deck").length === 1 && desk().day?.plannedMin === 77, show(urls()));
  }
  {
    route = serveWith(teamDeck(DAY_B));
    const l = later();
    await mount({ laterConceptDeck: l.promise, conceptEngine: "team" });
    const giveUp = [...timers.values()].filter((t) => t.ms === LATER_DECK_WAIT_MS);
    check("one timer waits LATER_DECK_WAIT_MS for it — the client's patience for any reply", giveUp.length === 1 && LATER_DECK_WAIT_MS === RUNDE_REQUEST_TIMEOUT_MS && LATER_DECK_WAIT_MS >= 30_000,
      show([...timers.values()].map((t) => t.ms)));
    await step(() => giveUp[0]?.fn());
    check("…and then the desk fetches", urls().filter((u) => u === "GET deck").length === 1 && desk().day?.plannedMin === 77, show(urls()));
    await step(() => l.land(teamDeck(DAY_A)));
    check("…the page's deck, landing after all, changes nothing", desk().day?.plannedMin === 77 && !calls.length);
  }
  {
    route = serveWith(teamDeck(DAY_B));
    const l = later();
    await mount({ laterConceptDeck: l.promise, conceptEngine: "team" });
    await step(() => desk().reloadDeck());
    check("a read of the desk's own (a tap's reload) goes out at once", urls().includes("GET deck") && desk().day?.plannedMin === 77);
    await step(() => l.land(teamDeck(DAY_A)));
    check("…and stays: the page's deck is the older one", desk().day?.plannedMin === 77 && !calls.length);
  }
  {
    route = serveWith(ladderDeck());
    const l = later();
    await mount({ laterConceptDeck: l.promise });
    check("no engine named: the ladder's desk until the deck says otherwise", desk().engine === "ladder" && lib().builds === null && !urls().includes("GET deck"));
    await step(() => l.land(teamDeck(DAY_A)));
    check("…the deck names the engine", desk().engine === "team" && desk().day?.plannedMin === 40);
    await mount({ laterConceptDeck: later().promise, conceptEngine: "team", conceptsGranted: false });
    check("without the grant: inert", out?.conceptDesk === null && out?.conceptLibrary === null && !calls.length && !timers.size);
    await mount({ initialConceptDeck: ladderDeck(), laterConceptDeck: l.promise, conceptEngine: "team" });
    check("a deck in hand at the first render wins over both", desk().engine === "ladder" && ![...timers.values()].some((t) => t.ms === LATER_DECK_WAIT_MS));
  }

  console.log("§2 the module cards' exam rows are the day view's");
  {
    route = serveWith(teamDeck(DAY_A));
    const l = later();
    await mount({ laterConceptDeck: l.promise, conceptEngine: "team" }, "library");
    const exams = () => lib().team?.modules.map((m) => m.exams.map((e) => e.examId));
    check("the library's summary is read without the deck (and carries no exam rows)", urls().includes("GET library") && !urls().includes("GET deck") && show(exams()) === "[[],[]]", show([urls(), exams()]));
    await step(() => l.land(teamDeck(DAY_A)));
    check("the deck lands: its exam rows stand on their module's card, no request", show(exams()) === '[["e1"],[]]' && !calls.length, show(exams()));
    route = serveWith(teamDeck(dayView({ ...quiet, exams: [exam("e1", S2, 9), exam("e2", W, 30)] })));
    await step(() => desk().reloadDeck());
    check("the deck read anew (after a write): the cards follow it", show(exams()) === '[["e1"],["e2"]]', show(exams()));
    await step(() => lib().setSection("3|Statistik II", "exam", true));
    check("„Prüfung & Profil“ opens: the profiles are read, the deck is not", show(urls()) === '["GET profiles"]' && lib().profiles.data !== null && !lib().profiles.loading, show(urls()));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (the first load: the page's deck, the engine, the cards' exam rows): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
