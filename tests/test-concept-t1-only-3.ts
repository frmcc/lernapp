// @suite conceptt1only
// „Nur T1“ per module (owner, 2026-11-01), part 3 — the library hook: after a switch the module's lecture details follow it
/*
 * npm run test:conceptt1only — parts 1 and 2: tests/test-concept-t1-only.ts, tests/test-concept-t1-only-2.ts. This file runs
 * useConceptDesk (and with it useConceptLibrary and useConceptProfiles) in react-dom/client under act: a fake window whose
 * timers never fire, a recording fetch (the fake DOM of tests/test-concept-library-4.ts). No database, no model; statistics only.
 *   §9 a „Nur T1“ tap the server stored: the deck, the summary and the module's open lecture detail are read anew (quietly), its
 *      closed cached detail is dropped (its next opening reads it), another module's detail is untouched; a refused tap re-reads
 *      and drops nothing (`src/hooks/useConceptLibrary.ts › staleDetail`, `src/hooks/useConceptProfiles.ts › setT1Only`)
 */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import type { LectureDetailView } from "../src/lib/concepts/library-views";
import { check, failures } from "./concept-t1-only-harness";
import { dayView, eq, params, queueView, show, teamDeck } from "./concept-ui-hooks-harness";

// ── the fake DOM: timers are kept, never fired ──
const timers = new Map<number, () => void>(), noop = (): void => {};
let timerSeq = 0;
const timer = (fn: () => void): number => { timers.set(++timerSeq, fn); return timerSeq; };
const unset = (id?: number) => void timers.delete(id ?? -1);
const win = { setTimeout: timer, setInterval: timer, clearTimeout: unset, clearInterval: unset, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

// ── the recording fetch: Statistik II's VL 3 and VL 1, Analysis I's lecture ──
type Call = { method: string; url: string; body?: unknown };
let calls: Call[] = [], scopeStatus = 200;
const lecture = (id: string, subjectMain: string) => ({ id, semester: 3, subjectMain, build: null });
const SUMMARY = { engine: "team", modules: [], lectures: [lecture("L3", "Statistik II"), lecture("L1", "Statistik II"), lecture("L9", "Analysis I")] } as unknown as ConceptTeamLibraryData;
const detailOf = (id: string) => ({ id, concepts: [], facts: [], sets: [], figures: [], conflicts: [] }) as unknown as LectureDetailView;
const QUIET = teamDeck(dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] }));
function answer(c: Call): { status: number; body: unknown } {
  if (c.url === "/api/concepts/library") return { status: 200, body: SUMMARY };
  if (c.url.startsWith("/api/concepts/lectures/")) return { status: 200, body: detailOf(c.url.slice(23)) };
  if (c.url === "/api/concepts/deck") return { status: 200, body: QUIET };
  if (c.url === "/api/concepts/queue") return { status: 200, body: queueView([]) };
  if (c.url === "/api/concepts/scope") return scopeStatus === 200 ? { status: 200, body: { ok: true, t1Only: (c.body as { t1Only: boolean }).t1Only } } : { status: scopeStatus, body: { error: "Failed" } };
  return { status: 404, body: { error: "Not Found" } };
}
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}) };
  calls.push(c);
  const r = answer(c);
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const urls = () => calls.map((c) => `${c.method} ${c.url.slice(14)}`).sort();
const toasts: string[] = [];
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
/** One step inside act; its requests and toasts from a clean log (a refused request's console noise muted). */
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  toasts.length = 0;
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
let out: UseConceptDeskResult | null = null;
const lib = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary; };
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
const cached = () => Object.keys(lib().details).sort().join(",");

async function main() {
  console.log("§9 the library hook after a „Nur T1“ tap");
  const p = params({ activeTab: "library", activeTabRef: { current: "library" }, initialConceptDeck: QUIET, addToast: (_v, m) => toasts.push(m) });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  await step(() => createRoot(box).render(h(Probe, { p })));
  await step(() => { lib().toggleTeamLecture("L3"); lib().toggleTeamLecture("L1"); lib().toggleTeamLecture("L9"); });
  await step(() => lib().toggleTeamLecture("L1"));
  check("set-up: the team summary in, VL 3 and the Analysis lecture open, VL 1 closed with its detail cached", lib().team?.engine === "team"
    && [...lib().openLectures].sort().join() === "L3,L9" && cached() === "L1,L3,L9", { open: [...lib().openLectures], cached: cached() });
  let stored: unknown = null;
  await step(async () => { stored = await lib().profiles.setT1Only({ semester: 3, subjectMain: "Statistik II" }, true); });
  check("a stored tap: its POST, the deck, the summary and the module's open detail read anew; its closed detail dropped; another module's kept",
    stored === true && eq(urls(), ["GET deck", "GET lectures/L3", "GET library", "POST scope"]) && cached() === "L3,L9" && !toasts.length
    && eq(calls.find((c) => c.method === "POST")?.body, { semester: 3, subjectMain: "Statistik II", t1Only: true }), { urls: urls(), cached: cached(), toasts });
  await step(() => lib().toggleTeamLecture("L1"));
  check("…reopened, the dropped detail is read anew", eq(urls(), ["GET lectures/L1"]) && cached() === "L1,L3,L9", urls());
  scopeStatus = 500;
  await step(async () => { stored = await lib().profiles.setT1Only({ semester: 3, subjectMain: "Statistik II" }, false); });
  check("a refused tap: its toast, nothing re-read and no detail dropped", stored === false && eq(urls(), ["POST scope"]) && cached() === "L1,L3,L9"
    && eq(toasts, ["Nicht gespeichert — nochmal versuchen"]), show({ urls: urls(), cached: cached(), toasts }));
  console.log(failures() ? `\n${failures()} test(s) failed.` : "\nAll „Nur T1“ tests (part 3) passed.");
  process.exit(failures() ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
