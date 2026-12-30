// @suite conceptlibrary
// Konzept-Lernen bug sweep #32 — one exam write at a time: a double click on „Nachprüfung eintragen“ › „Eintragen“ stores one row
/*
 * useConceptDesk (and with it useConceptProfiles) in react-dom/client under act: a fake window whose timers never fire, a recording
 * fetch whose POST /api/exams reply is held until the test lets it go (the fake DOM of tests/test-concept-library-13.ts). No database,
 * no model; statistics only. Written 2026-11-02 as `-17` on another branch; ported under a free name (main's `-17` is the folded Bibliothek).
 *   §1 a second exam write while the first is out (`src/hooks/useConceptProfiles.ts › examWrite`): refused without a request, the
 *      first stored once; the next write after it goes out again, a failed one frees the guard too
 */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import type { ProfilesData } from "../src/lib/concepts/library-views";
import { dayView, eq, params, show, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0, checks = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  checks++;
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${show(detail)}`}`); }
}

// ── the fake DOM: timers are kept, never fired ──
const noop = (): void => {};
let timerSeq = 0;
const timer = (): number => ++timerSeq;
const win = { setTimeout: timer, setInterval: timer, clearTimeout: noop, clearInterval: noop, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

// ── the recording fetch: POST /api/exams waits for `release` ──
type Call = { method: string; url: string; body?: unknown };
let calls: Call[] = [], examStatus = 200, held: (() => void)[] = [];
const SUMMARY = { engine: "team", modules: [], lectures: [] } as unknown as ConceptTeamLibraryData;
const PROFILES = { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } as unknown as ProfilesData;
const QUIET = teamDeck(dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] }));
function answer(c: Call): { status: number; body: unknown } {
  if (c.url === "/api/concepts/library") return { status: 200, body: SUMMARY };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: PROFILES };
  if (c.url === "/api/concepts/deck") return { status: 200, body: QUIET };
  if (c.url === "/api/exams") return examStatus === 200 ? { status: 200, body: { ok: true } } : { status: examStatus, body: { error: "Failed" } };
  return { status: 200, body: { lectures: [], pendingGrades: 0, ungraded: 0, background: { queued: 0, parked: 0, waiting: null } } };
}
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}) };
  calls.push(c);
  if (c.url === "/api/exams") await new Promise<void>((r) => held.push(r));
  const r = answer(c);
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const exams = () => calls.filter((c) => c.method === "POST" && c.url === "/api/exams").map((c) => c.body);
const release = () => { const r = held; held = []; for (const go of r) go(); };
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
const pr = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary.profiles; };
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
const RESIT = { id: null, semester: 3, subjectMain: "Statistik II", label: "Nachprüfung", date: "2027-03-10" };

async function main() {
  console.log("§1 [bug sweep #32] a second exam write while the first is out");
  const p = params({ activeTab: "library", activeTabRef: { current: "library" }, initialConceptDeck: QUIET, addToast: (_v, m) => toasts.push(m) });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  await step(() => createRoot(box).render(h(Probe, { p })));
  const got: boolean[] = [];
  await step(async () => {
    const first = pr().saveExam(RESIT), second = pr().saveExam(RESIT); // the double click on „Eintragen“
    await drain();
    release();
    got.push(await second, await first);
  });
  check("a double click: the second tap refused at once without a request, the first stored once with its toast",
    eq(got, [false, true]) && eq(exams(), [{ action: "create", semester: 3, subjectMain: "Statistik II", label: "Nachprüfung", date: "2027-03-10" }])
    && eq(toasts, ["Klausur gespeichert."]), { got, exams: exams(), toasts });
  examStatus = 500;
  got.length = 0;
  await step(async () => { const w = pr().deleteExam("e1"); await drain(); release(); got.push(await w); });
  check("…the guard freed: the next write (a delete) goes out; it fails with its toast", eq(got, [false]) && eq(exams(), [{ action: "delete", id: "e1" }])
    && eq(toasts, ["Prüfung konnte nicht gespeichert werden — bitte nochmal versuchen."]), { got, exams: exams(), toasts });
  examStatus = 200;
  got.length = 0;
  await step(async () => { const w = pr().saveExam(RESIT); await drain(); release(); got.push(await w); });
  check("…and a failed write frees it too: the resit goes out again and is stored", eq(got, [true]) && exams().length === 1 && eq(toasts, ["Klausur gespeichert."]),
    { got, exams: exams(), toasts });
  if (held.length || checks !== 3) { failures++; console.error(`  ✗ FAIL a reply still held or a check never ran (${held.length}, ${checks})`); }
  console.log(failures ? `\n${failures} test(s) failed.` : "\nAll exam-write guard tests passed.");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
