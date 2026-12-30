// @suite conceptlibrary
// [owner, 2026-11-18] The Bibliothek arrives folded. §1 the team library's hooks in a fake DOM (as tests/test-concept-library-13.ts):
// no card unfolded on arrival, his tap unfolds one, leaving the tab folds the cards, their sections and every row (the ladder's
// too), the first tap after the return opens its row, a landing (the exam strip, a day tap) unfolds its own card; §2 the module
// card folded to its header band, its count the toggle above the stretched link; §3 was v1's classic library (useLibraryView,
// removed with v1 on 2026-11-29); §4 the book
// shelf (ReadingLibraryPanel `compact`): closed on arrival even with a book to review, open while he uploads. His lecture order (the
// client's half; the server's: tests/test-concept-library-18.ts): §5 the view's helpers (`lecture-order-view.ts`); §6 the hook
// (`useLectureOrder`) through useConceptDesk — the mode for one visit, a move shown at once and saved with the module's whole
// order, one request per module in flight, a refusal said and dropped; §7 the card's „Reihenfolge ändern“ and its list.
// react-dom/client under act, manual timers, a recording fetch; statistics content (root rule 12).
import React, { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import ReadingLibraryPanel from "../src/components/reading/ReadingLibraryPanel";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import { movedOrder, rowsInOrder, uploadLines, uploadOrder } from "../src/lib/concepts/lecture-order-view";
import type { ConceptLectureSummary, ConceptModuleSummary, LectureDetailView } from "../src/lib/concepts/library-views";
import { dayView, params, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v);
const sorted = (set: ReadonlySet<string | number>) => [...set].sort();

// ── the fake DOM (tests/test-concept-library-13.ts's): timers never fire, effects run under act ──
const noop = (): void => {};
let timerSeq = 0;
const win = { setTimeout: () => ++timerSeq, setInterval: () => ++timerSeq, clearTimeout: noop, clearInterval: noop, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

// ── a recording fetch: the team summary, a lecture's detail, the desk's reads ──
type Call = { method: string; url: string; body?: unknown };
let calls: Call[] = [];
const toasts: string[] = [];
const S3 = { semester: 3, subjectMain: "Statistik II" }, M1 = { semester: 1, subjectMain: "Mathematik I" };
let summary = { engine: "team", modules: [{ ...M1, moduleCode: "MA1", moduleName: "Mathematik I" }, { ...S3, moduleCode: "M5", moduleName: "Statistik II" }],
  lectures: [{ id: "L1", uploadId: "U1", ...S3 }, { id: "L9", uploadId: "U9", ...M1 }] } as unknown as ConceptTeamLibraryData;
const quietDay = dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] });
type Reply = { status: number; body: unknown };
const reply = (c: Call): Reply | Promise<Reply> => {
  if (c.url === "/api/concepts/library/order" && c.method === "POST") return orderReply();
  if (c.url === "/api/concepts/library") return { status: 200, body: summary };
  if (c.url.startsWith("/api/concepts/lectures/")) return { status: 200, body: { id: decodeURIComponent(c.url.slice(23)) } as LectureDetailView };
  if (c.url === "/api/concepts/deck") return { status: 200, body: teamDeck(quietDay) };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } };
  if (c.url === "/api/concepts/queue") return { status: 200, body: { lectures: [], pendingGrades: 0, ungraded: 0, background: { queued: 0, parked: 0, waiting: null } } };
  return { status: 404, body: { error: "Not Found" } };
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}) };
  calls.push(c);
  const r = await reply(c);
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
const box = () => ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop }) as unknown as Element;

// ── useConceptDesk as DashboardClient mounts it; the same mount on another tab ──
let out: UseConceptDeskResult | null = null, root: Root | null = null, props: UseConceptDeskParams | null = null;
const lib = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary; };
const desk = () => { if (!out?.conceptDesk) throw new Error("no desk bundle"); return out.conceptDesk; };
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
async function mount(tab: string) {
  props = params({ activeTab: tab, activeTabRef: { current: tab }, initialConceptDeck: teamDeck(quietDay), addToast: (_v, m) => toasts.push(m), setActiveTab: noop });
  const r = (root = createRoot(box())), p = props;
  await step(() => r.render(h(Probe, { p })));
}
async function onTab(tab: string) {
  const p = (props = { ...(props as UseConceptDeskParams), activeTab: tab, activeTabRef: { current: tab } }), r = root as Root;
  await step(() => r.render(h(Probe, { p })));
}
/** Nothing open anywhere in the v2 library: cards, sections, team rows, ladder rows. */
const allFolded = () => !lib().openModules.size && js(lib().sections) === "{}" && !lib().openLectures.size && !lib().expandedLectures.size && !lib().expandedConcepts.size;
const foldState = () => ({ modules: sorted(lib().openModules), sections: lib().sections, lectures: sorted(lib().openLectures), ladder: [sorted(lib().expandedLectures), sorted(lib().expandedConcepts)] });

async function teamFold() {
  console.log("§1 the team library: folded on every arrival, unfolded by his tap or a landing");
  await mount("dashboard");
  await onTab("library");
  check("arrival: the summary read, no card unfolded, no section or row open", calls.some((c) => c.url === "/api/concepts/library") && allFolded(), foldState());
  await step(() => lib().toggleModule("3|Statistik II"));
  check("his tap on a card's count unfolds that card alone", js(sorted(lib().openModules)) === js(["3|Statistik II"]));
  await step(() => lib().toggleModule("3|Statistik II"));
  check("…and a second tap folds it again", !lib().openModules.size);
  await step(() => { lib().toggleModule("3|Statistik II"); lib().setSection("3|Statistik II", "exam", true); lib().toggleTeamLecture("L1"); lib().toggleLecture("X1"); lib().toggleConcept("C1"); });
  check("unfolded: the card, its exam section, a team row and the ladder's rows open",
    js(sorted(lib().openModules)) === js(["3|Statistik II"]) && !!lib().sections["3|Statistik II"]?.includes("exam") && lib().openLectures.has("L1") && lib().expandedLectures.has("X1") && lib().expandedConcepts.has("C1"), foldState());
  await onTab("dashboard");
  check("leaving the tab folds it all", allFolded(), foldState());
  await onTab("library");
  check("…so the next arrival finds it folded", allFolded(), foldState());
  await step(() => lib().toggleTeamLecture("L1"));
  check("the first tap on a row after the return opens it (the rows' live mirror was folded too)", lib().openLectures.has("L1"), foldState());
  await onTab("dashboard");
  await step(() => desk().openModule(S3, "exam"));
  await onTab("library");
  check("a landing from the exam strip unfolds its own card with its section, no other",
    js(sorted(lib().openModules)) === js(["3|Statistik II"]) && !!lib().sections["3|Statistik II"]?.includes("exam") && !lib().openLectures.size, foldState());
  await onTab("dashboard");
  await step(() => desk().onTap("kern", "L9", "open"));
  await onTab("library");
  check("a day tap's lecture: its module's card unfolds with „Vorlesungen“ and the row open",
    js(sorted(lib().openModules)) === js(["1|Mathematik I"]) && lib().openLectures.has("L9"), foldState());
  await act(async () => { root?.unmount(); });
}

// ── §2 the card, called as React renders it ──
type P = Record<string, unknown>;
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function callWith<T>(H: Record<string, unknown>, fn: () => T): T { const prev = internals.H; internals.H = H; try { return fn(); } finally { internals.H = prev; } }
const FAKE = { useRef: (v: unknown) => ({ current: v }), useEffect: noop, useLayoutEffect: noop, useState: (v: unknown) => [v, noop], useCallback: (f: unknown) => f };
/** The host buttons of a tree, components called through (as tests/test-concept-procedure-6.ts › hosts). */
function buttons(node: ReactNode, found: ReactElement<P>[] = []): ReactElement<P>[] {
  if (Array.isArray(node)) { node.forEach((n) => buttons(n as ReactNode, found)); return found; }
  if (!isValidElement<P>(node)) return found;
  if (node.type === "button") found.push(node);
  if (typeof node.type === "function") return buttons(callWith(FAKE, () => (node.type as (p: P) => ReactNode)(node.props)), found);
  return buttons(node.props.children as ReactNode, found);
}
const MOD: ConceptModuleSummary = { moduleCode: "M5", moduleName: "Statistik II", ...S3, lectureCount: 2, exams: [], profile: "missing", openProposals: 0, dormant: false,
  predecessor: null, backfillable: 0, backfill: null };
const cardProps = (o: Partial<ConceptModuleCardProps> = {}): ConceptModuleCardProps => ({ module: MOD, lectures: [], language: "german", sections: { exam: false, lectures: true },
  onSection: noop, focused: false, exam: "EXAM", onRebuildAll: noop, onFillProfile: noop, rows: {} as ConceptModuleCardProps["rows"], ...o });
function moduleCard() {
  console.log("§2 the module card: folded to its header band, its count the toggle");
  const taps: string[] = [];
  const fold = { onToggleOpen: () => void taps.push("toggle") };
  const shut = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ ...fold, open: false })));
  const open = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ ...fold, open: true })));
  const plain = renderToStaticMarkup(h(ConceptModuleCard, cardProps()));
  check("folded: the band with its name and count, nothing below it (no banner, no section)",
    shut.includes(">M5 Statistik II</h2>") && !shut.includes("<a ") && shut.includes('data-tap="module-fold" aria-expanded="false"') && !shut.includes("Profil ausfüllen")
    && !shut.includes("Prüfung &amp; Profil") && !shut.includes('aria-controls="concept-module-3-Statistik-II-lectures"'), shut);
  check("unfolded: the whole card below the band, the toggle expanded", open.includes('data-tap="module-fold" aria-expanded="true"') && open.includes("Profil ausfüllen")
    && open.includes("Prüfung &amp; Profil") && open.includes('aria-controls="concept-module-3-Statistik-II-lectures"'), open);
  // [owner, 2026-11-24] no link to a module page any more: the toggle itself is stretched over the band
  check("the toggle is stretched over the whole band and rounds at the bottom only while the card is folded",
    /data-tap="module-fold"[^>]*class="[^"]*after:absolute after:inset-0 after:rounded-t-\[17px\] after:rounded-b-\[17px\]/.test(shut)
    && /data-tap="module-fold"[^>]*class="[^"]*after:absolute after:inset-0 after:rounded-t-\[17px\] after:content/.test(open) && !open.includes("after:rounded-b-[17px]"));
  check("without a fold (another host): no toggle, the count a plain line, the card whole",
    !plain.includes('data-tap="module-fold"') && plain.includes('<span class="text-[11px] text-ink-400 font-medium tnum shrink-0">2 Vorlesungen</span>') && plain.includes("Profil ausfüllen"));
  const toggle = buttons(h(ConceptModuleCard, cardProps({ ...fold, open: false }))).find((b) => b.props["data-tap"] === "module-fold");
  (toggle?.props.onClick as (() => void) | undefined)?.();
  check("the count's tap is his fold, nothing else", js(taps) === js(["toggle"]));
}

// ── §4 the book shelf, called with its state given (books, syncing, dragOver, uploads, note, shelfOpen) ──
function shelf(state: unknown[]): string {
  const queue = [...state];
  const H = { useState: (init: unknown) => [queue.length ? queue.shift() : init, noop], useRef: (v0: unknown) => ({ current: v0 }), useCallback: (f: unknown) => f, useEffect: noop };
  return renderToStaticMarkup(callWith(H, () => ReadingLibraryPanel({ compact: true })) as ReactElement);
}
function bookShelf() {
  console.log("§4 the book shelf: folded on arrival");
  const books = [{ id: "b1", title: "Statistik verstehen", author: "", status: "needs_review", error: "Kapitel fehlen", chapters: 0, wordCount: 0 },
    { id: "b2", title: "Wahrscheinlichkeit", author: "", status: "indexed", error: null, chapters: 12, wordCount: 9000 }];
  const arrival = shelf([books, false, false, null, null, null]);
  check("arrival with a book to review: the line names it, the shelf stays shut", arrival.includes("1 needs review") && !arrival.includes('id="reading-shelf"')
    && arrival.includes('aria-expanded="false"'), arrival);
  check("his upload opens it, his tap on „Shelf“ too", shelf([books, false, false, { done: 0, total: 2, current: "a.epub" }, null, null]).includes('id="reading-shelf"')
    && shelf([books, false, false, null, null, true]).includes('id="reading-shelf"'));
}

// ── §5–§7 his lecture order (the client's half) ──
const lv = (id: string, uploadId: string, lectureNo: number, title: string, createdAt: string): ConceptLectureSummary => ({ id, uploadId, lectureNo, title, createdAt, ...S3,
  moduleCode: "M5", status: "ready", hasSource: false, generation: "team", counts: { kern: 0, concepts: 0, facts: 0, sets: 0, figuresOpen: 0 }, build: null, rebuildError: null });
// the summary's rows of Statistik II, newest first: „Vorlesung 4“ (Hypothesentests) came before „Vorlesung 3“
const ROWS = [lv("L3", "U3", 4, "Konfidenzintervalle", "2026-11-08"), lv("L4", "U4", 3, "Hypothesentests", "2026-10-29"), lv("L2", "U2", 2, "Wahrscheinlichkeit", "2026-10-19"),
  lv("L1b", "U1", 1, "Streuungsmaße", "2026-10-09T08:01"), lv("L1a", "U1", 1, "Lagemaße", "2026-10-09T08:00")];

function orderView() {
  console.log("§5 the view's order: uploads, a move, the rows as his move shows them");
  check("uploads in „VL n“ order (an upload's topics one)", js(uploadOrder(ROWS)) === js(["U1", "U2", "U4", "U3"]));
  const swapped = movedOrder(uploadOrder(ROWS), "U4", 1);
  check("a move by one place; none past an end or of an unknown upload", js(swapped) === js(["U1", "U2", "U3", "U4"]) && js(movedOrder(swapped, "U1", -1)) === js(swapped)
    && movedOrder(swapped, "U4", 1) === swapped && movedOrder(swapped, "U9", 1) === swapped && js(movedOrder(swapped, "U2", -1)) === js(["U2", "U1", "U3", "U4"]));
  check("the rows as his move shows them: „VL n“ by place, newest first, topics newest first",
    js(rowsInOrder(ROWS, swapped).map((l) => [l.id, l.lectureNo])) === js([["L4", 4], ["L3", 3], ["L2", 2], ["L1b", 1], ["L1a", 1]]));
  check("…without a move (or one of other uploads) the rows as they are", rowsInOrder(ROWS) === ROWS && rowsInOrder(ROWS, ["U1", "U2"]) === ROWS);
  check("the reorder list: one line per upload, newest first, its topics oldest first",
    js(uploadLines(ROWS)) === js([{ uploadId: "U3", no: 4, titles: ["Konfidenzintervalle"] }, { uploadId: "U4", no: 3, titles: ["Hypothesentests"] },
      { uploadId: "U2", no: 2, titles: ["Wahrscheinlichkeit"] }, { uploadId: "U1", no: 1, titles: ["Lagemaße", "Streuungsmaße"] }]));
}

// the hook through useConceptDesk: a POST to /api/concepts/library/order answered as `orderReply` says (a promise: held)
let orderReply: () => { status: number; body: unknown } | Promise<{ status: number; body: unknown }> = () => ({ status: 200, body: { ok: true } });
const orderPosts = () => calls.filter((c) => c.method === "POST" && c.url === "/api/concepts/library/order").map((c) => c.body);
async function orderHook() {
  console.log("§6 the hook: the mode, a move shown at once, one save per module at a time");
  summary = { engine: "team", modules: [{ ...S3, moduleCode: "M5", moduleName: "Statistik II" }], lectures: ROWS } as unknown as ConceptTeamLibraryData;
  await mount("dashboard");
  await onTab("library");
  const key = "3|Statistik II";
  await step(() => lib().order.toggleOrdering(key));
  check("„Reihenfolge ändern“: this module in the mode", lib().order.ordering === key);
  await onTab("dashboard");
  check("leaving the tab ends it", lib().order.ordering === null);
  await onTab("library");
  await step(() => lib().order.move(S3, "U4", 1));
  check("a move: saved with the module's whole order, the summary and the day read anew, the shown order gone once the summary has it",
    js(orderPosts()) === js([{ ...S3, uploadIds: ["U1", "U2", "U3", "U4"] }]) && calls.some((c) => c.url === "/api/concepts/library" && c.method === "GET")
    && calls.some((c) => c.url === "/api/concepts/deck") && !Object.keys(lib().order.moved).length, calls);
  await step(() => { lib().toggleTeamLecture("L3"); lib().toggleTeamLecture("L4"); });
  await step(() => lib().toggleTeamLecture("L4"));
  check("two details read: L3 open, L4 closed", lib().openLectures.has("L3") && !lib().openLectures.has("L4") && "L3" in lib().details && "L4" in lib().details);
  await step(() => lib().order.move(S3, "U2", -1));
  check("a saved move: every detail read so far is stale (its „VL n“ of other lectures) — the open one read anew, the closed one dropped",
    calls.some((c) => c.method === "GET" && c.url === "/api/concepts/lectures/L3") && "L3" in lib().details && !("L4" in lib().details), calls);
  let release: () => void = noop;
  orderReply = () => new Promise((r) => { release = () => r({ status: 200, body: { ok: true } }); });
  await step(() => { lib().order.move(S3, "U2", 1); lib().order.move(S3, "U2", 1); });
  check("two quick moves: shown at once, one request in flight", js(lib().order.moved[key]) === js(["U1", "U4", "U3", "U2"]) && orderPosts().length === 1, orderPosts());
  const held = orderPosts();
  orderReply = () => ({ status: 200, body: { ok: true } });
  await step(() => release());
  check("…the newest order sent once the first answered, then shown by the summary", js([...held, ...orderPosts()]) === js([{ ...S3, uploadIds: ["U1", "U4", "U2", "U3"] }, { ...S3, uploadIds: ["U1", "U4", "U3", "U2"] }])
    && !Object.keys(lib().order.moved).length);
  for (const [status, text] of [[500, "Reihenfolge nicht gespeichert — nochmal versuchen"], [409, "Die Vorlesungen haben sich gerade geändert — sortier bitte nochmal."]] as const) {
    orderReply = () => ({ status, body: { error: "x" } });
    toasts.length = 0;
    await step(() => lib().order.move(S3, "U1", 1));
    check(`a refusal (${status}): said, the shown order dropped, the library read anew, no detail touched`, js(toasts) === js([text]) && !Object.keys(lib().order.moved).length
      && calls.some((c) => c.url === "/api/concepts/library" && c.method === "GET") && !calls.some((c) => c.url.startsWith("/api/concepts/lectures/")), toasts);
  }
  orderReply = () => ({ status: 200, body: { ok: true } });
  await act(async () => { root?.unmount(); });
}

function orderCard() {
  console.log("§7 the card's „Vorlesungen“ with his order");
  const moves: string[] = [];
  const order = (on: boolean) => ({ on, onToggle: () => void moves.push("toggle"), onMove: (u: string, by: 1 | -1) => void moves.push(`${u}${by > 0 ? "↑" : "↓"}`) });
  const rows = { openLectures: new Set(), confirmingDeleteId: null, details: {}, loadingDetails: new Set(), segments: {}, builds: null } as unknown as ConceptModuleCardProps["rows"];
  const off = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ lectures: [...ROWS], rows, order: order(false) })));
  const on = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ lectures: [...ROWS], rows, order: order(true) })));
  check("off: „Reihenfolge ändern“ above the rows", off.includes("Reihenfolge ändern") && off.includes('aria-pressed="false"') && off.includes("VL 4 Konfidenzintervalle"));
  check("on: the hint, „Fertig“ and one line per upload with ↑ ↓, the ends aria-disabled", on.includes("Fertig") && on.includes("Oben die neueste")
    && on.includes('aria-label="VL 4 nach oben" aria-disabled="true"') && on.includes('aria-label="VL 1 nach unten" aria-disabled="true"')
    && !on.includes('aria-label="VL 3 nach oben" aria-disabled') && !on.includes("concept-lecture-L1a-title"), on);
  const one = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ lectures: [ROWS[0]], rows, order: order(false) })));
  check("one upload: nothing to order", !one.includes("Reihenfolge ändern"));
  const bare = renderToStaticMarkup(h(ConceptModuleCard, cardProps({ lectures: [...ROWS], rows })));
  check("without the host's order: no bar, the rows as before", !bare.includes("Reihenfolge ändern") && bare.includes("VL 4 Konfidenzintervalle"));
  const pressed = buttons(h(ConceptModuleCard, cardProps({ lectures: [...ROWS], rows, order: order(true) })));
  for (const tap of ["lecture-order", "lecture-order:up:U4", "lecture-order:up:U3", "lecture-order:down:U1"]) (pressed.find((b) => b.props["data-tap"] === tap)?.props.onClick as () => void)();
  check("the taps: the mode, a move up, nothing past the ends", js(moves) === js(["toggle", "U4↑"]), moves);
}

async function main() {
  await teamFold();
  moduleCard();
  bookShelf();
  orderView();
  await orderHook();
  orderCard();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}
main().catch((err) => { console.error(err); process.exit(1); });
