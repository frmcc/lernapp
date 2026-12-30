// @suite conceptprocedure
// P14 visual-check review (2026-10-14), the sitting's „Abgeben“ in a fake DOM (useConceptDesk's real hooks under act, as
// tests/test-concept-procedure-14.ts §5): §1 VISFIX-RT-01 a scribble added to a saved written answer is saved anew (the
// unchanged-answer check, `useConceptMock.ts › draftSig`, compares the sketch too) · §2 VISREV-01 a sitting resumed after a
// reload takes the chains its view holds as saved: a chain's kept step-1 text never goes out as step 2's answer; a restored
// written answer is sent once more (recheck RC-04: it may be an edit typed after the save, the latest counts), a restored draft
// never saved too · §3 a pause and resume in the same page keeps what was saved here. Statistics only. (The R run in the signature cannot change in a sitting — book §6.5 hides R there; the per-sitting
// reset is defensive: the mock pool never serves an item twice.)
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mockOpenCount } from "../src/components/concepts/ConceptMockSitting";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { AttemptView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";
import { DAY, ITEM, RUNDE, attempt, dayView, params, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const noop = () => {};

// ── fixtures: M25 Statistik II, a Probeklausur with two written answers and a chain ──
const SHEET: RundeItemView = { ...ITEM, id: "S7", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "none", depth: 2, moduleCode: "M25",
  text: "Warum wird bei der Stichprobenvarianz durch n − 1 geteilt?" };
const SHEET2: RundeItemView = { ...SHEET, id: "S9", text: "Was sagt ein Konfidenzintervall von 95 % aus?" };
const CHAIN: RundeItemView = { ...SHEET, id: "C8", family: "chain", answerMode: "chain", text: "Eine Studie mit n = 40 …",
  chain: { stepCount: 2, step: { key: "s1", prompt: "Welche Prüfgröße passt?" } } };
const MOCK = (items: RundeItemView[]): RundeView => ({ ...RUNDE, id: "RM", key: `mock:${DAY}`, mode: "mock", moduleCode: "M25", items, queue: items.map((i) => i.id),
  serverNow: `${DAY}T09:00:00Z`, endsAt: `${DAY}T10:00:00Z`, predicted: 70 });

// ── the fake DOM (tests/test-concept-library-13.ts's, as -14's) ──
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
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
async function step(fn: () => unknown): Promise<void> {
  calls = [];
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
    activeTabRef: { current: "dashboard" }, addToast: () => 0, setActiveTab: noop });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  const root = createRoot(box);
  await step(() => root.render(h(Probe, { p })));
  return root;
}
const st = () => desk().runde.state, m = () => desk().mock;
/** The routes a sitting talks to: start, a GET of the sitting (`view`, a reload's), each answer sealed (`next` for a chain's first step), submit. */
let sealed = 0;
const sitting = (items: RundeItemView[], view: RundeView = MOCK(items)) => (c: Call): Reply => {
  if (c.url === "/api/concepts/mock") return { status: 200, body: MOCK(items) };
  if (c.url === "/api/concepts/runde/RM" && c.method === "GET") return { status: 200, body: view };
  if (c.url === "/api/concepts/runde/RM" && c.body?.action === "attempt") {
    const itemId = String(c.body.itemId), next = itemId === "C8" && c.body.stepId === "s1" ? { stepId: "s2", text: "Was folgt für H0?", reference: "t = 2,41" } : null;
    const a: AttemptView = attempt({ id: `A${++sealed}`, itemId, rundeId: "RM", state: "sealed", deep: null, confidence: null, countsAs: "none", next });
    return { status: 200, body: { attempt: a, queue: items.map((i) => i.id), appended: [] } };
  }
  if (c.url === "/api/concepts/deck") return { status: 200, body: teamDeck() };
  if (c.url === "/api/concepts/library") return { status: 200, body: { engine: "team", modules: [], lectures: [] } };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } };
  return { status: 404, body: { error: "Not Found" } };
};
const posts = () => calls.filter((c) => c.body?.action === "attempt").map((c) => ({ itemId: c.body?.itemId, stepId: c.body?.stepId, text: c.body?.text }));
const actions = () => calls.filter((c) => c.method === "POST").map((c) => String(c.body?.action));
const open = () => { const r = st().runde; return r ? mockOpenCount(r, st().statuses) : -1; };
/** „Abgeben“ on `itemId`: the item on screen, the press, then back from the confirm row (its POSTs kept in `calls`). */
async function abgeben(itemId: string): Promise<{ posts: ReturnType<typeof posts>; phase: string; open: number }> {
  await step(() => desk().runde.controls.goto(itemId));
  await step(() => m().confirmSubmit());
  const got = { posts: posts(), phase: st().phase, open: open() };
  await step(() => m().cancelSubmit());
  return got;
}

async function main() {
  console.log("§1 [VISFIX-RT-01] a scribble added to a saved written answer");
  {
    route = sitting([SHEET]);
    await mount();
    await step(() => m().openPredict({ mockId: "MK1", day: null }));
    await step(() => m().start(70));
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, S7: "Ein Freiheitsgrad geht an den Mittelwert verloren." })));
    await step(() => m().confirmSubmit());
    check("„Abgeben“ saves the written answer first", js(actions()) === js(["attempt"]) && st().phase === "confirmSubmit", actions());
    await step(() => m().cancelSubmit());
    const unchanged = await abgeben("S7");
    check("counter-case: back on it unchanged → nothing sent", unchanged.posts.length === 0 && unchanged.phase === "confirmSubmit", unchanged);
    await step(() => desk().runde.controls.goto("S7"));
    await step(() => desk().sheet.setAnswerSketches((p) => ({ ...p, S7: "data:image/png;base64,iVBORw0KGgo=" })));
    await step(() => m().confirmSubmit());
    const body = calls.find((c) => c.body?.action === "attempt")?.body;
    check("a sketch drawn since (the text unchanged) → saved anew with its sketch, then the confirm row",
      js(actions()) === js(["attempt"]) && Array.isArray(body?.sketches) && (body?.sketches as unknown[]).length === 1 && st().phase === "confirmSubmit", calls.map((c) => c.body));
  }

  console.log("§2 [VISREV-01] a sitting resumed after a reload");
  {
    const items = [SHEET, CHAIN, SHEET2];
    const saved7 = attempt({ id: "A0", itemId: "S7", rundeId: "RM", state: "sealed", deep: null, confidence: null, countsAs: "none", next: null });
    const step1 = attempt({ id: "A1", itemId: "C8", rundeId: "RM", state: "sealed", deep: null, confidence: null, countsAs: "none",
      next: { stepId: "s2", text: "Was folgt für H0?", reference: "t = 2,41" } });
    route = sitting(items, { ...MOCK(items), attempts: [saved7, step1] });
    await mount();
    // what the page's autosave left before the reload: S7 edited after its save, the chain's saved step-1 text, S9 typed but never saved
    const drafts = { S7: "Weil der Mittelwert aus denselben Daten geschätzt wird.", C8: "Ein t-Test für unabhängige Stichproben.", S9: "Es enthält den wahren Wert mit 95 % Sicherheit." };
    for (const [id, text] of Object.entries(drafts)) store.set(`srs-cq-draft-${id}`, JSON.stringify({ text, savedAt: Date.now(), rundeId: "RM" }));
    await step(() => m().resume("RM"));
    check("the sitting is back with its restored texts", st().phase === "answering" && js(["S7", "C8", "S9"].map((id) => desk().sheet.individualAnswers[id])) === js(Object.values(drafts)),
      { phase: st().phase, a: desk().sheet.individualAnswers });
    const chain = await abgeben("C8");
    check("„Abgeben“ on the chain at step 2, its field still showing step 1's text: nothing sent (it graded step 2 with step 1's answer), 2 open",
      chain.posts.length === 0 && chain.phase === "confirmSubmit" && chain.open === 2, chain);
    const sheet = await abgeben("S7");
    check("[RC-04] a written answer the view holds, its restored text an edit typed after the save: „Abgeben“ sends it (it went unsent, the old answer graded)",
      js(sheet.posts) === js([{ itemId: "S7", text: drafts.S7 }]) && sheet.phase === "confirmSubmit", sheet);
    const again = await abgeben("S7");
    check("…then unchanged → nothing sent", again.posts.length === 0 && again.phase === "confirmSubmit", again);
    const typed = await abgeben("S9");
    check("counter-case: a restored draft never saved (no answer in the view) is saved by „Abgeben“ — 1 open (the chain's step 2)",
      js(typed.posts) === js([{ itemId: "S9", text: drafts.S9 }]) && typed.phase === "confirmSubmit" && typed.open === 1, typed);
    await step(() => desk().runde.controls.goto("C8"));
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, C8: "H0 wird verworfen." })));
    await step(() => m().confirmSubmit());
    check("…the chain's field edited → saved as step 2's answer, then nothing open", js(posts()) === js([{ itemId: "C8", stepId: "s2", text: "H0 wird verworfen." }])
      && st().phase === "confirmSubmit" && open() === 0, { a: posts(), open: open() });
  }

  console.log("§3 [VISREV-01] paused and resumed in the same page: what it saved here stands, an edit since is no saved answer");
  {
    const back = attempt({ id: "A9", itemId: "S7", rundeId: "RM", state: "sealed", deep: null, confidence: null, countsAs: "none", next: null });
    route = sitting([SHEET], { ...MOCK([SHEET]), serverNow: `${DAY}T09:20:00Z`, attempts: [back] });
    await mount();
    await step(() => m().openPredict({ mockId: "MK1", day: null }));
    await step(() => m().start(70));
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, S7: "Ein Freiheitsgrad geht an den Mittelwert verloren." })));
    await step(() => m().confirmSubmit());
    await step(() => m().cancelSubmit());
    await step(() => desk().sheet.setIndividualAnswers((p) => ({ ...p, S7: "Weil der Mittelwert aus denselben Daten geschätzt wird." })));
    await step(() => desk().runde.controls.pause());
    await step(() => m().resume("RM"));
    const edited = await abgeben("S7");
    check("an edit typed after the save, then „Pause“ and „Fortsetzen“ (a new view of the sitting): „Abgeben“ saves the edit",
      st().runde?.serverNow === `${DAY}T09:20:00Z` && js(edited.posts) === js([{ itemId: "S7", text: "Weil der Mittelwert aus denselben Daten geschätzt wird." }]), edited);
    const again = await abgeben("S7");
    check("…then unchanged → nothing sent", again.posts.length === 0 && again.phase === "confirmSubmit", again);
  }
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-15.ts): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
