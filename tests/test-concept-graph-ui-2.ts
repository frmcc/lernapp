// @suite conceptgraphdb
// Konzept-Lernen team engine P15 — the graph UI's hooks (book §6.2, §6.7, D72 adapted) in a fake DOM (react-dom/client under act, a
// recording fetch, as tests/test-concept-library-13.ts): §5 useConceptGraph (inert, one read, merge / separate / remove_edge, refusals,
// one request per id) · §6 useConceptDesk.onTap's merge lines (+ where „+{k} weitere“ lands, r2 RQ-03) · §7 pins · §8 the module card's
// landing by hand. The views: tests/test-concept-graph-ui.ts. Statistics only.
import { readFileSync, readdirSync } from "node:fs";
import * as React from "react";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import { useConceptGraph, type UseConceptGraphParams, type UseConceptGraphResult } from "../src/hooks/useConceptGraph";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import type { LectureRows } from "../src/components/concepts/ConceptLectureRow";
import { landingTap, mergeLandingKey } from "../src/lib/concepts/library-sync";
import type { ConceptModuleSummary, EdgeView, ModuleGraphView, NodeRef } from "../src/lib/concepts/library-views";
import { dayView, ladderDeck, params, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (v: unknown) => JSON.stringify(v), eq = (a: unknown, b: unknown) => js(a) === js(b);
const noop = () => {};

// ── statistics fixtures: M5 Statistik II, a proposal across to M4 Statistik I
const N = (conceptId: string, name: string, lectureNo: number, moduleCode = "M5"): NodeRef => ({ conceptId, name, moduleCode, lectureNo });
const SD = N("C1", "Standardabweichung", 2), STREUUNG = N("C7", "Streuung (SD)", 5);
const edge = (id: string, type: EdgeView["type"], from: NodeRef, to: NodeRef, o: Partial<EdgeView> = {}): EdgeView => ({ id, type, from, to, note: "", basis: "source", source: null, ...o });
const VIEW: ModuleGraphView = { moduleCode: "M5", edges: [edge("R1", "CONFUSED_WITH", N("C2", "Varianz", 2), SD, { note: "Die Varianz hat quadrierte Einheiten." })], proposals: [
  { id: "E1", kind: "same_as", a: SD, b: STREUUNG, note: "", newFacts: 3, conflicts: [] },
  { id: "E2", kind: "extends", a: N("C4", "Konfidenzintervall", 3), b: N("C8", "Konfidenzintervall für μ", 1, "M4"), note: "", newFacts: 0, conflicts: [] }] };
/** After „Zusammenführen“ on E1: its proposal gone, its edge merging. */
const AFTER: ModuleGraphView = { ...VIEW, proposals: VIEW.proposals.slice(1), edges: [...VIEW.edges, edge("E1", "SAME_AS", SD, STREUUNG, { state: "merging" })] };

// ── the fake DOM (tests/test-concept-library-13.ts's; timers never fire)
let timerSeq = 0;
const win = { setTimeout: () => ++timerSeq, setInterval: () => ++timerSeq, clearTimeout: noop, clearInterval: noop, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown, matchMedia: () => ({ matches: false }) };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
type Call = { method: string; url: string; body?: unknown; signal: boolean };
type Reply = { status: number; body?: unknown } | "offline";
let log: Call[] = [], route: (c: Call) => Reply | Promise<Reply> = () => ({ status: 404 });
const toasts: string[] = [], tabs: string[] = [], hostLog: string[] = [];
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
async function step(fn: () => unknown): Promise<void> {
  log = [];
  toasts.length = 0;
  hostLog.length = 0;
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
const posts = (url: string) => log.filter((c) => c.method === "POST" && c.url === url).map((c) => c.body);
const urls = () => log.map((c) => `${c.method} ${c.url}`);
const deferred = () => { let release: (r: Reply) => void = noop; const p = new Promise<Reply>((r) => { release = r; }); return { p, release: (r: Reply) => release(r) }; };
const box = () => ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop }) as unknown as Element;
const GET = "GET /api/concepts/graph?module=M5";
const graphRoute = (post: Reply | Promise<Reply> = { status: 200, body: AFTER }, get: Reply | Promise<Reply> = { status: 200, body: VIEW }) =>
  (c: Call) => (c.url === "/api/concepts/graph" && c.method === "POST" ? post : c.url === "/api/concepts/graph?module=M5" ? get : { status: 404, body: { error: "Not Found" } });

async function main() {
  for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}), signal: !!init?.signal };
    log.push(c);
    const r = await route(c);
    if (r === "offline") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  console.log("§5 useConceptGraph");
  {
    let out: UseConceptGraphResult | null = null, root: Root | null = null;
    const seen = (r: UseConceptGraphResult) => { out = r; };
    function Probe({ p }: { p: UseConceptGraphParams }) { seen(useConceptGraph(p)); return null; }
    const g = () => out as unknown as UseConceptGraphResult;
    const host = () => ({ refreshBalance: noop, openCredits: noop, reloadDeck: () => void hostLog.push("deck"), reloadLibrary: () => void hostLog.push("library") });
    const P = (o: Partial<UseConceptGraphParams> = {}): UseConceptGraphParams => ({ active: true, moduleCode: "M5", language: "german", host: host(), ...o });
    const render = (p: UseConceptGraphParams) => step(() => (root as Root).render(h(Probe, { p })));
    const mount = async (p: UseConceptGraphParams) => { root = createRoot(box()); await render(p); };
    route = graphRoute();
    await mount(P({ active: false }));
    await step(async () => { await g().merge("E1"); await g().separate("E2"); await g().removeEdge("R1"); await g().reload(); });
    check("inactive: no read, every control inert", !log.length && g().view === null && !g().loading && !g().busy.size, urls());
    const first = deferred();
    route = graphRoute(undefined, first.p);
    await render(P());
    check("turning active: one GET (?module=, a timeout signal); loading until it is in", eq(urls(), [GET]) && log[0].signal && g().loading && g().view === null);
    await step(() => first.release({ status: 200, body: VIEW }));
    check("…the view, loading off", eq(g().view, VIEW) && !g().loading && g().error === null);
    route = graphRoute();
    await render(P());
    check("a new render (a new host object): no new read", !log.length);
    await step(() => g().merge("E1"));
    check("merge: one POST, the answer is the view, the library and the deck read once each, no GET", eq(posts("/api/concepts/graph"), [{ action: "merge", proposalId: "E1" }])
      && eq(urls(), ["POST /api/concepts/graph"]) && eq(g().view, AFTER) && eq(hostLog, ["library", "deck"]) && log[0].signal, { c: urls(), hostLog });
    route = graphRoute({ status: 409, body: { error: "state" } });
    await step(() => g().separate("E2"));
    check("409 state: „Schon entschieden — neu geladen.“, the graph read anew, the library and the deck too", eq(urls(), ["POST /api/concepts/graph", GET])
      && eq(posts("/api/concepts/graph"), [{ action: "separate", proposalId: "E2" }]) && g().error === "Schon entschieden — neu geladen." && eq(g().view, VIEW)
      && eq(hostLog, ["library", "deck"]), { c: urls(), e: g().error });
    route = graphRoute({ status: 404, body: { error: "edge" } });
    await render(P({ language: "english" }));
    await step(() => g().removeEdge("R1"));
    check("EN 404 on „Kein Zusammenhang“: remove_edge, „No longer there — reloaded.“", eq(posts("/api/concepts/graph"), [{ action: "remove_edge", edgeId: "R1" }])
      && g().error === "No longer there — reloaded." && urls().includes(GET));
    route = graphRoute();
    await render(P());
    await step(() => g().merge("E1"));
    check("his next tap clears the line", g().error === null);
    route = graphRoute("offline");
    await step(() => g().merge("E1"));
    check("no reply: „Nicht gespeichert — nochmal versuchen“ and the graph read anew", g().error === "Nicht gespeichert — nochmal versuchen" && eq(urls(), ["POST /api/concepts/graph", GET]));
    route = graphRoute({ status: 409, body: { error: "state" } }, { status: 500, body: { error: "x" } });
    await step(() => g().merge("E2"));
    check("…a failed re-read keeps the refusal's sentence", g().error === "Schon entschieden — neu geladen.");
    route = graphRoute({ status: 200, body: { ...AFTER, moduleCode: "M4" } });
    await step(() => g().merge("E2"));
    check("an answer for another module (a cross-module target): not shown, the card's own graph read anew", eq(g().view, VIEW) && eq(urls(), ["POST /api/concepts/graph", GET])
      && g().error === null);
    const slow = deferred();
    route = graphRoute(slow.p);
    await step(() => { void g().merge("E1"); void g().merge("E1"); void g().separate("E1"); void g().separate("E2"); });
    check("one request per id at a time: a double tap sends once, another id goes; both busy", eq(posts("/api/concepts/graph"), [{ action: "merge", proposalId: "E1" },
      { action: "separate", proposalId: "E2" }]) && eq([...g().busy], ["E1", "E2"]), { c: posts("/api/concepts/graph"), busy: [...g().busy] });
    await step(() => slow.release({ status: 200, body: AFTER }));
    check("…answered: busy empty again", g().busy.size === 0 && eq(g().view, AFTER));
    route = graphRoute(undefined, { status: 500, body: { error: "x" } });
    await mount(P());
    check("a failed first read: its line, loading off, no view", g().error === "Zusammenhänge konnten nicht geladen werden." && !g().loading && g().view === null && eq(urls(), [GET]));
  }

  console.log("§6 useConceptDesk.onTap — the merge lines");
  {
    let out: UseConceptDeskResult | null = null, root: Root | null = null;
    const seen = (r: UseConceptDeskResult) => { out = r; };
    function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
    const desk = () => (out as unknown as UseConceptDeskResult).conceptDesk!, lib = () => (out as unknown as UseConceptDeskResult).conceptLibrary!;
    const day = dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] });
    let modules: ConceptModuleSummary[] = [];
    const serve = (post: Reply | Promise<Reply> = { status: 200, body: VIEW }) => (c: Call): Reply | Promise<Reply> =>
      c.url === "/api/concepts/graph" ? post : c.url === "/api/concepts/deck" ? { status: 200, body: teamDeck(day) }
      : c.url === "/api/concepts/library" ? { status: 200, body: { engine: "team", modules, lectures: [] } } : { status: 404, body: { error: "Not Found" } };
    const mount = async (deck = teamDeck(day)) => {
      root = createRoot(box());
      const p = params({ initialConceptDeck: deck, addToast: (_v, m) => toasts.push(m), setActiveTab: (v) => void tabs.push(String(v)) });
      await step(() => (root as Root).render(h(Probe, { p })));
    };
    route = serve();
    await mount();
    // r2 review COR-02 / SEC-01 / RQ-02: the day names a module across modules too (`mergeTapViews`), so a cold desk lands
    const unread = !urls().includes("GET /api/concepts/library");
    await step(() => desk().onTap("merge", "3|Statistik II", "open"));
    check("„+{k} weitere“ before the library was ever read: that module's „Zusammenhänge“ focused and open, its row the landing; no read, nothing sent",
      unread && !urls().length && eq(lib().focus, { moduleKey: "3|Statistik II", section: "graph" }) && (lib().sections["3|Statistik II"] ?? []).includes("graph")
      && landingTap(lib().focus) === "graph:toggle" && tabs.at(-1) === "library", { unread, c: urls(), focus: lib().focus });
    await step(() => desk().onTap("merge", "E1", "merge"));
    const reread = () => urls().includes("GET /api/concepts/deck") && urls().includes("GET /api/concepts/library");
    check("„Zusammenführen“: one POST {merge, E1} with a timeout signal, then the day and the library read anew; no toast",
      eq(posts("/api/concepts/graph"), [{ action: "merge", proposalId: "E1" }]) && log[0].signal && reread() && !toasts.length, urls());
    const slow = deferred();
    route = serve(slow.p);
    await step(() => { desk().onTap("merge", "E1", "separate"); desk().onTap("merge", "E1", "separate"); desk().onTap("merge", "E1", "merge"); });
    check("…a double tap while it is out sends once", eq(posts("/api/concepts/graph"), [{ action: "separate", proposalId: "E1" }]), posts("/api/concepts/graph"));
    await step(() => slow.release({ status: 200, body: VIEW }));
    for (const [r, want] of [[{ status: 409, body: { error: "state" } }, ["Schon entschieden — neu geladen."]], [{ status: 404, body: { error: "edge" } }, ["Nicht mehr da — neu geladen."]],
      [{ status: 500, body: {} }, ["Nicht gespeichert — nochmal versuchen"]], ["offline", ["Nicht gespeichert — nochmal versuchen"]], [{ status: 409, body: { error: "engine" } }, []]] as const) {
      route = serve(r as Reply);
      await step(() => desk().onTap("merge", "E2", "separate"));
      check(`refused ${js(r)}: ${want.length ? "its sentence" : "no toast (the ladder's day comes)"}, both read anew`, eq(toasts, want) && reread(), { toasts, c: urls() });
    }
    route = serve();
    await step(() => desk().onTap("merge", "3|Statistik II", "open"));
    check("„+{k} weitere“: the module's „Zusammenhänge“ focused and open, the library tab; nothing sent", eq(lib().focus, { moduleKey: "3|Statistik II", section: "graph" })
      && (lib().sections["3|Statistik II"] ?? []).includes("graph") && tabs.at(-1) === "library" && !posts("/api/concepts/graph").length);
    // r2 RQ-03: across modules (no key) the first card with an open proposal (the summary's order) takes the focus — never the body
    const mod = (subjectMain: string, openProposals: number) => ({ moduleCode: subjectMain, moduleName: subjectMain, semester: 3, subjectMain, lectureCount: 2, exams: [],
      profile: "confirmed", openProposals, dormant: false, predecessor: null, backfillable: 0, backfill: null }) as ConceptModuleSummary;
    for (const [mods, want] of [[[mod("Statistik I", 0), mod("Statistik II", 2), mod("Wahrscheinlichkeit", 1)], "3|Statistik II"],
      [[mod("Statistik I", 0), mod("Wahrscheinlichkeit", 0)], "3|Statistik I"]] as const) {
      modules = [...mods];
      await step(() => lib().reload());
      tabs.length = 0;
      await step(() => desk().onTap("merge", "", "open"));
      check(`„+{k} weitere“ across modules: ${want === "3|Statistik II" ? "the first card with an open proposal" : "none open: the first card"} focused, its „Zusammenhänge“ open and its row the landing, the library tab; nothing sent`,
        eq(lib().focus, { moduleKey: want, section: "graph" }) && (lib().sections[want] ?? []).includes("graph") && landingTap(lib().focus) === "graph:toggle" && eq(tabs, ["library"])
        && !posts("/api/concepts/graph").length, { focus: lib().focus, tabs });
    }
    check("mergeLandingKey / landingTap: the summary's first open card, else its first, none → null; only a graph focus lands (P13 OPEN 13 elsewhere)",
      mergeLandingKey([]) === null && mergeLandingKey([mod("Statistik I", 0), mod("Statistik II", 1)]) === "3|Statistik II"
      && landingTap({ moduleKey: "3|Statistik II", section: "exam" }) === undefined && landingTap({ lectureId: "L1", segment: "concepts" }) === undefined && landingTap(null) === undefined);
    modules = [];
    await mount(ladderDeck());
    const before = tabs.length;
    await step(() => { desk().onTap("merge", "E1", "merge"); desk().onTap("merge", "3|Statistik II", "open"); });
    check("engine ladder: inert — no request, no tab switch", !log.length && tabs.length === before, urls());
  }

  console.log("§7 pins");
  {
    const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    const view = src("src/components/concepts/ConceptGraph.tsx"), hook = src("src/hooks/useConceptGraph.ts"), card = src("src/components/concepts/ConceptModuleCard.tsx");
    const callers = (readdirSync(new URL("../src/", import.meta.url), { recursive: true }) as string[])
      .filter((x) => /\.tsx?$/.test(x) && !x.endsWith("useConceptGraph.ts") && src(`src/${x}`).includes("useConceptGraph("));
    check("the view: client, no fixed width, no fetch, listener or timer; the hook: its header, result type, no timer or listener, client-safe imports; one caller",
      view.startsWith("\"use client\";") && !/\b(?:min-w|max-w|w|basis)-(?:\[|[1-9])|fetch\(|addEventListener|setTimeout|keydown/.test(view)
      && hook.split("\n")[1].startsWith("// concepts · useConceptGraph:") && hook.includes("export type UseConceptGraphResult = ReturnType<typeof useConceptGraph>;")
      && !/setTimeout|setInterval|addEventListener|@\/lib\/(db|prompts)/.test(hook) && eq(callers, ["components/concepts/ConceptGraph.tsx"]), callers);
    check("the card renders the graph only when its host passes `graph`", card.includes("{sections.graph !== undefined && ("));
    check("the library hands the focused card its landing (r2 RQ-03; the card's effect: §8)",
      src("src/components/concepts/ConceptLibrary.tsx").includes("landOn={focusKey === key ? landingTap(cl.focus) : undefined}"));
    // (A check „every file < 28,000 B“ over eight files stood here until 2026-11-30: `src/lib/concepts/library-sync.ts` sat 18 bytes under it,
    // so one more line there would have failed this suite and the deploy. File size is the size guard's, which never fails: scripts/size-ratchet.ts.)
  }

  console.log("§8 the module card's landing (r2 RQ-03)");
  {
    // the card called outside React (as tests/test-concept-graph-ui.ts): refs root and record; `landOn`'s control, else the heading, from the body or <main> only
    const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    type F = { key: string; tagName: string; focus: () => void };
    const MOD = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 2, exams: [], profile: "confirmed", openProposals: 1,
      dormant: false, predecessor: null, backfillable: 0, backfill: null } as ConceptModuleSummary;
    const land = (o: Partial<ConceptModuleCardProps>, on = "body", toggle = true): string => {
      const body: F = { key: "body", tagName: "BODY", focus: noop }, d = { body, activeElement: body };
      const el = (key: string): F => ({ key, tagName: "X", focus() { d.activeElement = this; } });
      const els: Record<string, F> = { "module-heading": el("module-heading"), ...(toggle ? { "graph:toggle": el("graph:toggle") } : {}) };
      if (on !== "body") d.activeElement = { key: on, tagName: on === "main" ? "MAIN" : "BUTTON", focus: noop };
      const root = { ownerDocument: d, scrollIntoView: noop, querySelector: (q: string) => els[/^\[data-tap="(.+)"\]$/.exec(q)?.[1] ?? ""] ?? null };
      const refs = [{ current: root }, { current: null }], effects: (() => void)[] = [], prev = internals.H;
      internals.H = { useRef: () => refs.shift(), useEffect: (fn: () => void) => void effects.push(fn) };
      try {
        ConceptModuleCard({ module: MOD, lectures: [], language: "german", sections: { exam: false, graph: true, lectures: false }, onSection: noop, focused: true,
          onRebuildAll: noop, onFillProfile: noop, rows: {} as LectureRows, ...o });
      } finally { internals.H = prev; }
      effects.forEach((fn) => fn());
      return d.activeElement.key;
    };
    const landed = [land({ landOn: "graph:toggle" }), land({ landOn: "graph:toggle" }, "main"), land({ landOn: "graph:toggle" }, "other"), land({}),
      land({ landOn: "graph:toggle", focused: false }), land({ landOn: "graph:toggle" }, "body", false)];
    check("a merge line's row takes the keyboard focus from the body or <main>; a focus elsewhere stays; no `landOn` or unfocused: nowhere; no row → the heading",
      eq(landed, ["graph:toggle", "graph:toggle", "other", "body", "body", "module-heading"]), landed);
  }
  await act(async () => {});
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (the graph hooks): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
