// @suite conceptlibrary
// Konzept-Lernen team engine P13 — the library and desk hooks: library-sync's tables, the hooks in a fake DOM, text pins.
// The hooks run in react-dom/client under act: manual window timers, a set Date.now, a recording fetch. STAT2 Statistik II only.
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import type { LectureDetailView, TrackingRequest } from "../src/lib/concepts/library-views";
import {
  MOCK_TICK_MS, countsChange, focusedModuleKey, mockRefusalText, mockRemainingMs, moduleKeyOf, profileRefusalText, raisedWeekdays, tapRoute, trackedDetail,
} from "../src/lib/concepts/library-sync";
import { POLL_QUEUE_MS, POLL_RESULTS_MS, type RundeItemView, type RundeView } from "../src/lib/concepts/study-views";
import { ITEM, RUNDE, attempt, build, dayView, ladderDeck, params, queueView, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const show = (v: unknown) => JSON.stringify(v);
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ── fixtures (partial views: what the hooks and trackedDetail read) ──
const unit = (id: string, conceptId: string, verified = "verified") => ({ id, conceptId, verified, muted: false });
const side = (factId: string) => ({ factId, page: 2, anchor: "n − 1" });
const DETAIL = {
  id: "L3", concepts: [{ id: "C1", isKern: false, muted: false }, { id: "C2", isKern: true, muted: false }],
  facts: [unit("F1", "C1"), unit("F2", "C1", "unverified"), unit("F6", "C2")], sets: [unit("S1", "C1"), unit("S2", "C2")],
  figures: [{ factId: "F3", page: 4, text: "", anchorKind: "image", confirmed: null }, { factId: "F7", page: 6, text: "Boxplot: der Median als Linie", confirmed: null }],
  conflicts: [{ id: "F4", sides: [side("F4"), side("F5")] }, { id: "F8", sides: [side("F8"), side("F9")] }],
} as unknown as LectureDetailView;
const SUMMARY = { engine: "team", modules: [], lectures: ["L3", "L1"].map((id) => ({ id, semester: 3, subjectMain: "Statistik II", build: null })) } as unknown as ConceptTeamLibraryData;

console.log("§1 library-sync");
{
  const tpl = (s: string) => /export const moduleKeyOf = \(x: \{ semester: number; subjectMain: string \}\) => (`[^`]*`);/.exec(s)?.[1] ?? null;
  const mine = tpl(src("src/lib/concepts/library-sync.ts")), K = "3|Statistik II";
  check("moduleKeyOf: „3|Statistik II“, the template concept-plan-load.ts › moduleKeyOf's by text",
    moduleKeyOf({ semester: 3, subjectMain: "Statistik II" }) === K && !!mine && mine === tpl(src("src/lib/concepts/concept-plan-load.ts")), String(mine));
  check("focusedModuleKey: a module's itself, a lecture's once the summary lists it, else null", focusedModuleKey({ moduleKey: K, section: "exam" }, null) === K
    && focusedModuleKey({ lectureId: "L3", segment: "figures" }, SUMMARY) === K && focusedModuleKey({ lectureId: "L9", segment: "figures" }, SUMMARY) === null);
  const E = "2026-11-10T10:30:00.000Z", N = "2026-11-10T10:00:00.000Z";
  const rem = [mockRemainingMs(E, N, 5e6, 5e6), mockRemainingMs(E, N, 5e6, 5_090_000), mockRemainingMs(E, N, 0, 18e5), mockRemainingMs(E, N, 0, 25e5),
    mockRemainingMs(E, N, 9e3, 1e3), mockRemainingMs(null, N, 0, 0), mockRemainingMs("bald", N, 0, 0), mockRemainingMs(E, "jetzt", 0, 0)];
  check("mockRemainingMs: endsAt − serverNow − client time since arrival, ≥ 0, a clock set back adds nothing",
    eq(rem, [18e5, 1_710_000, 0, 0, 18e5, null, null, null]), show(rem));
  check("raisedWeekdays: study days +15, a free day stays 0, the maximum clamps; a cut stops at 0",
    eq(raisedWeekdays([120, 120, 0, 230, 240, 120, 60], 15, 240), [135, 135, 0, 240, 240, 135, 75]) && eq(raisedWeekdays([10, 0, 30], -20, 240), [0, 0, 10]));

  const t = (action: TrackingRequest["action"], target: TrackingRequest["target"], id: string, d = DETAIL) => trackedDetail(d, { target, id, action });
  const flags = (d: LectureDetailView) => [d.concepts, d.facts, d.sets].map((xs) => xs.map((x) => +x.muted).join("")).join("|");
  const fig = (d: LectureDetailView) => d.figures.map((x) => x.factId).join();
  check("trackedDetail plan / unplan: that concept's Kern only", t("plan", "concept", "C1").concepts[0].isKern && !t("unplan", "concept", "C2").concepts[1].isKern
    && t("plan", "concept", "C1").facts === DETAIL.facts && t("plan", "concept", "C1").concepts[1] === DETAIL.concepts[1]);
  const muted = t("mute", "concept", "C1");
  check("mute a concept: it, every fact and set of it listed (an unverified one too, as the server), nothing else", flags(muted) === "10|110|10", flags(muted));
  check("unmute: all back; a fact's, a set's own flag", flags(t("unmute", "concept", "C1", muted)) === flags(DETAIL)
    && flags(t("mute", "fact", "F2")) === "00|010|00" && flags(t("mute", "set", "S2")) === "00|000|01");
  check("figure_* / image_*: the decided fact leaves `figures`", fig(t("figure_ok", "fact", "F7")) === "F3" && fig(t("figure_wrong", "fact", "F7")) === "F3"
    && fig(t("image_ok", "fact", "F3")) === "F7" && fig(t("image_wrong", "fact", "F3")) === "F7");
  check("conflict_keep: the kept side's group leaves `conflicts`", t("conflict_keep", "fact", "F5").conflicts?.map((g) => g.id).join() === "F8"
    && t("conflict_keep", "fact", "F8").conflicts?.map((g) => g.id).join() === "F4");
  const none: [TrackingRequest["action"], TrackingRequest["target"], string][] = [["plan", "concept", "C9"], ["plan", "fact", "C1"], ["mute", "fact", "F9"],
    ["figure_ok", "fact", "F1"], ["image_ok", "concept", "F3"], ["conflict_keep", "fact", "F1"]];
  check("a tap on nothing in the detail returns the detail itself", none.every(([a, tg, id]) => t(a, tg, id) === DETAIL));
  const changes = (["plan", "unplan", "figure_ok", "figure_wrong", "image_ok", "image_wrong", "conflict_keep", "mute", "unmute"] as const).map((action) => +countsChange({ action })).join("");
  check("countsChange: Kern, figure, picture, conflict taps; never mute or unmute", changes === "111111100", changes);
  const go = (segment: string) => ({ focus: { lectureId: "L3", segment } });
  const opened = (["figure", "image", "kern", "conflict"] as const).map((k) => tapRoute(k, "L3", "open"));
  check("tapRoute: figure, image, kern, conflict open their segment", eq(opened, [go("figures"), go("figures"), go("concepts"), go("overview")]), show(opened));
  check("tapRoute: the kept side → conflict_keep; other keeps, no id: null (merges: test-concept-graph-ui.ts)", eq(tapRoute("conflict", "F5", "keep"), { track: { target: "fact", id: "F5",
    action: "conflict_keep" } }) && [tapRoute("merge", "P1", "keep"), tapRoute("kern", "L3", "keep"), tapRoute("figure", "", "open")].every((r) => r === null));

  const P = profileRefusalText, M = mockRefusalText, SAVED = "Nicht gespeichert — nochmal versuchen", SENT = "Nicht gesendet — nochmal versuchen";
  const texts: [typeof P, number, string | null, string][] = [
    [P, 409, "exists", "Für diesen Teil gibt es schon ein Profil."], [P, 409, "exam_linked", "Diese Klausur hat schon ein anderer Teil."],
    [P, 409, "code_taken", "Dieses Kürzel hat schon ein anderes Modul."], [P, 409, "code_shared", "Ein anderes Modul nutzt dasselbe Kürzel — hier nicht änderbar."],
    [P, 400, "moduleCode", "Ungültiges Kürzel — trag das aus TraiNex ein."], [P, 400, "exam", "Diese Klausur gehört nicht zu diesem Modul."],
    [P, 409, "exam", "Wähle zuerst die Klausur im Profil."], [P, 404, "profile", "Profil nicht gefunden — speichere es zuerst."],
    [P, 409, "altklausur", "Hake erst „Altklausur vorhanden“ an."], [P, 400, "Shares must add up to 100", "Profil konnte nicht gespeichert werden — prüfe die Angaben."],
    [P, 500, "Failed", SAVED], [P, 0, null, SAVED], [M, 404, "mock", "Diese Probeklausur gibt es nicht mehr."], [M, 409, "state", "Das geht für diese Probeklausur nicht mehr."],
    [M, 409, "empty", "Noch keine Aufgaben — versuch es später."], [M, 409, "day", "Dieser Tag geht nicht — wähle einen anderen Lerntag vor der Klausur."],
    [M, 400, "predicted", "Prognose: eine ganze Zahl von 0 bis 100."], [M, 500, "state", SENT], [M, 409, "Failed", SENT], [M, 0, null, SENT],
  ];
  for (const [fn, status, error, want] of texts) check(`${fn.name} ${status} ${error}`, fn(status, error, true) === want, fn(status, error, true));
  check("a 400 day says what a 409 day says; English", M(400, "day", true) === M(409, "day", true) && P(409, "exists", false) === "This part already has a profile."
    && M(409, "empty", false) === "No questions yet — try again later." && M(503, null, false) === "Not sent — try again");
}

// ── the fake DOM ──
type Timer = { at: number; fn: () => void; every: number | null };
const timers = new Map<number, Timer>(), listeners: string[] = [], noop = (): void => {};
let clock = 0, timerSeq = 0;
const listen = (type: string) => void listeners.push(type);
const timer = (every: boolean) => (fn: () => void, ms = 0): number => { timers.set(++timerSeq, { at: clock + ms, fn, every: every ? ms : null }); return timerSeq; };
const unset = (id?: number) => void timers.delete(id ?? -1);
const win = { setTimeout: timer(false), setInterval: timer(true), clearTimeout: unset, clearInterval: unset, addEventListener: listen, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: listen, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
const T0 = Date.now();
Date.now = () => T0 + clock;
const intervals = (ms: number) => [...timers.values()].filter((x) => x.every === ms).length;

type Call = { method: string; url: string; body?: unknown };
type Reply = { status: number; body?: unknown };
let calls: Call[] = [], route: (c: Call) => Reply | Promise<Reply> = () => ({ status: 404 });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}) };
  calls.push(c);
  const r = await route(c);
  return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;
const urls = () => calls.map((c) => `${c.method} ${c.url.slice(14)}`);
const got = (u: string) => urls().includes(u);
const toasts: string[] = [], credits: unknown[] = [], tabs: string[] = [];
let balance = 0;
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
/** One step inside act; its requests and toasts from a clean log. */
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  toasts.length = 0;
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
/** The manual clock moves on, firing every window timer due by then, in order. */
const advance = (ms: number) => step(async () => {
  const until = clock + ms;
  for (;;) {
    const due = [...timers].filter(([, x]) => x.at <= until).sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
    if (!due) break;
    clock = due[1].at;
    if (due[1].every === null) timers.delete(due[0]); else due[1].at = clock + due[1].every;
    due[1].fn();
    await drain();
  }
  clock = until;
});
let out: UseConceptDeskResult | null = null;
const desk = () => { if (!out?.conceptDesk) throw new Error("no desk bundle"); return out.conceptDesk; };
const lib = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary; };
const L3 = () => lib().details.L3;
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
/** useConceptDesk as DashboardClient mounts it, on `tab`. */
async function mount(over: Partial<UseConceptDeskParams>, tab = "dashboard") {
  timers.clear();
  listeners.length = 0;
  const p = params({ activeTab: tab, activeTabRef: { current: tab }, addToast: (_v, m) => toasts.push(m), setActiveTab: (v) => void tabs.push(String(v)),
    setShowCreditsModal: (v) => void credits.push(v), refreshBalance: () => void (balance += 1), ...over });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  await step(() => createRoot(box).render(h(Probe, { p })));
}
const quietDay = dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [] });
let detail = DETAIL, deckNow = teamDeck(quietDay), queueNow = [build("L1")];
const serve = (c: Call): Reply => {
  if (c.url === "/api/concepts/library") return { status: 200, body: SUMMARY };
  if (c.url.startsWith("/api/concepts/lectures/")) return { status: 200, body: { ...detail, id: c.url.slice(23) } };
  if (c.url === "/api/concepts/deck") return { status: 200, body: deckNow };
  if (c.url === "/api/concepts/queue") return { status: 200, body: queueView(queueNow) };
  if (c.url === "/api/concepts/tracking") return { status: 200, body: { ok: true } };
  return c.url === "/api/concepts/runde" ? { status: 200, body: RUNDE } : { status: 404, body: { error: "Not Found" } };
};
const ladderLib = (c: Call): Reply => (c.url === "/api/concepts/library" ? { status: 200, body: { lectures: [] } } : serve(c));
const tracking = (r: Reply | Promise<Reply>) => (c: Call) => (c.url === "/api/concepts/tracking" ? r : serve(c));

async function main() {
  console.log("§2 inert: no grant, engine \"ladder\"");
  {
    route = serve;
    await mount({ conceptsGranted: false, initialConceptDeck: teamDeck(quietDay) }, "library");
    check("grant off: no request, timer or listener (React's selectionchange aside)",
      !calls.length && !timers.size && listeners.every((l) => l === "selectionchange") && out?.conceptLibrary === null, show({ c: urls(), listeners }));
    route = ladderLib;
    await mount({ initialConceptDeck: ladderDeck() }, "library");
    check("ladder: today's GET into `data`, no `team`, no picture tap", eq(urls(), ["GET library"]) && eq(lib().data, { lectures: [] })
      && lib().team === null && desk().runde.controls.confirmImage === null, show(urls()));
    const d = desk(), l = lib(), seq = timerSeq;
    await step(async () => {
      d.budget.onToggle(); d.budget.onWeekday(0, 90); d.budget.onKernCap(4); await d.budget.onSave(); await d.budget.onOffToday(true); d.budget.onAdjust("P1");
      d.mock.openPredict({ mockId: "M1", day: null }); await d.mock.start(70); d.mock.confirmSubmit(); await d.mock.submit(); await d.mock.accept("M1");
      await d.mock.move("M1", "2026-12-05"); d.mock.resume("R9"); d.onTap("figure", "L3", "open"); d.onTap("conflict", "F5", "keep");
      d.openModule({ semester: 3, subjectMain: "Statistik II" }, "exam"); await l.track({ target: "fact", id: "F3", action: "image_ok" }); await l.rebuild({ all: true });
      l.toggleTeamLecture("L3"); l.focusLecture("L3", "figures"); l.focusModule("3|Statistik II", "exam"); await l.profiles.load();
      await l.profiles.saveExam({ id: null, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: "2027-02-10" })
    });
    check("ladder: no new control sends, toasts, times or moves", !calls.length && !toasts.length && timerSeq === seq && !tabs.length
      && desk().runde.state.phase === "idle" && !desk().budget.open && desk().mock.predictFor === null, show({ c: urls(), toasts, tabs }));
  }

  console.log("§3 the team library");
  {
    route = ladderLib;
    await mount({ initialConceptDeck: ladderDeck() }, "library");
    route = serve;
    await step(() => desk().reloadDeck());
    check("the deck turns team: the summary re-read, `team` set, `data` cleared", eq(urls(), ["GET deck", "GET library"]) && lib().team?.engine === "team" && lib().data === null, show(urls()));
    route = ladderLib;
    await step(() => lib().reload());
    check("…a ladder answer sets `data`, clears `team`", eq(lib().data, { lectures: [] }) && lib().team === null);
    route = serve;
    await step(() => lib().reload());
    await step(() => lib().toggleTeamLecture("L3"));
    check("lazy detail: opening VL 3 reads it once", eq(urls(), ["GET lectures/L3"]) && L3()?.id === "L3" && lib().openLectures.has("L3"));
    await step(() => { lib().toggleTeamLecture("L3"); lib().toggleTeamLecture("L3"); });
    check("…closed, reopened in one tick: open, nothing read", !calls.length && lib().openLectures.has("L3"));
    let release: (r: Reply) => void = noop, replied: Promise<unknown> = Promise.resolve();
    route = tracking(new Promise<Reply>((r) => { release = r; }));
    await step(() => { replied = lib().track({ target: "concept", id: "C1", action: "plan" }); });
    check("track: shown at once (C1 Kern) while its POST is out", L3().concepts[0].isKern && eq(calls[0]?.body, { target: "concept", id: "C1", action: "plan" }), show(calls));
    await step(async () => { release({ status: 500, body: { error: "Failed" } }); await replied; });
    check("…a 500 takes it back with its toast, nothing re-read", !L3().concepts[0].isKern
      && eq(toasts, ["Nicht gespeichert — nochmal versuchen"]) && !calls.length, show({ toasts, c: urls() }));
    route = tracking({ status: 409, body: { error: "state" } });
    await step(() => lib().track({ target: "fact", id: "F1", action: "mute" }));
    check("a 409 takes it back quietly and re-reads the detail and the deck", !L3().facts[0].muted && !toasts.length
      && eq(urls(), ["POST tracking", "GET lectures/L3", "GET deck"]), show(urls()));
    route = tracking({ status: 200, body: { ok: true, capBlocked: 3 } });
    let res: unknown = null;
    await step(async () => { res = await lib().track({ target: "concept", id: "C1", action: "plan" }); });
    check("capBlocked: back to no Kern, the cap kept for C1, nothing re-read", eq(res, { ok: true, capBlocked: 3 }) && !L3().concepts[0].isKern
      && eq(lib().capBlocked, { C1: 3 }) && eq(urls(), ["POST tracking"]), show({ res, c: urls() }));
    route = serve;
    detail = { ...DETAIL, figures: DETAIL.figures.filter((f) => f.factId !== "F7") };
    await step(() => lib().track({ target: "fact", id: "F7", action: "figure_ok" }));
    const figs = L3().figures.map((f) => `${f.factId}:${f.confirmed}`).join();
    check("success: detail, summary (counts) and deck re-read; F7 gone there, still shown answered (VIS13-1)", eq(urls(), ["POST tracking", "GET lectures/L3",
      "GET library", "GET deck"]) && figs === "F3:null,F7:true", show({ c: urls(), figs }));
    await step(() => lib().track({ target: "set", id: "S1", action: "mute" }));
    check("a mute changes no counts: no summary read", got("POST tracking") && !got("GET library"));
    route = (c) => (c.url === "/api/concepts/backfill" ? { status: 402, body: { error: "Payment Required: Insufficient Credits." } } : serve(c));
    const before = balance;
    await step(() => lib().rebuild({ lectureId: "L1" }));
    check("a 402 rebuild: the credits modal (out), the balance, no toast", eq(credits.at(-1), { isOpen: true, mode: "out" }) && balance === before + 1 && !toasts.length
      && eq(calls[0]?.body, { lectureId: "L1" }));
  }
  {
    detail = DETAIL;
    route = serve;
    await mount({ initialConceptDeck: teamDeck(quietDay) });
    const d = desk(), img = (ok: boolean) => d.runde.controls.confirmImage?.("F3", ok);
    await step(() => { img(true); img(false); d.onTap("conflict", "F5", "keep"); });
    const sent = calls.filter((c) => c.method === "POST").map((c) => (c.body as TrackingRequest).action);
    check("team deck, no library visit: picture taps and a kept conflict side go out, deck follows", eq(sent, ["image_ok", "image_wrong", "conflict_keep"])
      && eq(calls[0]?.body, { target: "fact", id: "F3", action: "image_ok" }) && got("GET deck") && !got("GET library"), show(urls()));
    await step(() => d.onTap("kern", "L3", "open"));
    check("a Kern line: the library tab, VL 3 open on „Konzepte“", tabs.at(-1) === "library" && lib().openLectures.has("L3") && lib().segments.L3 === "concepts"
      && eq(lib().focus, { lectureId: "L3", segment: "concepts" }));
  }
  {
    queueNow = [build("L1")];
    deckNow = teamDeck(dayView({ building: [build("L1")], pendingIds: [], pendingGrades: 0, results: [] }));
    await mount({ initialConceptDeck: deckNow }, "library");
    const polled = got("GET queue") && got("GET library");
    await step(() => lib().toggleTeamLecture("L1"));
    queueNow = [];
    deckNow = teamDeck(quietDay);
    await advance(POLL_QUEUE_MS);
    check("library tab: builds polled; one finishing re-reads summary and open detail, badge gone", polled && got("GET library")
      && got("GET lectures/L1") && !lib().builds?.some((b) => b.lectureId === "L1"), show(urls()));
  }

  console.log("§4 the mock");
  {
    const quick: RundeItemView = { ...ITEM, id: "I-q", confidenceMode: "none" };
    const sheet: RundeItemView = { ...ITEM, id: "I-s", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "none", depth: 3, text: "Warum n − 1?" };
    const MOCK: RundeView = { ...RUNDE, id: "RM", mode: "mock", items: [sheet, quick], queue: ["I-s", "I-q"], serverNow: "2026-11-10T09:00:00Z", endsAt: "2026-11-10T10:00:00Z" };
    const DRAFT = "Ein Freiheitsgrad geht an den geschätzten Mittelwert.";
    store.set("srs-cq-draft-I-s", JSON.stringify({ text: DRAFT, savedAt: 1, rundeId: "RM" }));
    let result = { provisional: true, openPending: 1, score: null as number | null, predicted: 70, byFormat: [], weak: [] };
    route = (c) => {
      const b = c.body as { action?: string; itemId?: string } | undefined;
      if (c.url === "/api/concepts/mock") return { status: 200, body: MOCK };
      if (c.url !== "/api/concepts/runde/RM") return c.url.startsWith("/api/concepts/attempts?") ? { status: 200, body: { attempts: [] } } : serve(c);
      if (b?.action !== "attempt") return { status: 200, body: { ...MOCK, mockResult: result } };
      return { status: 200, body: { attempt: attempt({ id: `A${b.itemId}`, itemId: b.itemId, rundeId: "RM", state: "sealed", deep: null }), queue: MOCK.queue, appended: [] } };
    };
    await mount({ initialConceptDeck: teamDeck(quietDay) });
    const m = () => desk().mock, c = () => desk().runde.controls, st = () => desk().runde.state, ans = () => desk().sheet.individualAnswers;
    const answer = (itemId: string, text?: string) => c().submit({ itemId, text, confidence: null, guessed: false, dontKnow: false });
    await step(() => m().openPredict({ mockId: "M1", day: "2026-11-12" }));
    check("openPredict: the forecast on the dashboard, no request, no timer", st().phase === "predict" && eq(m().predictFor, { mockId: "M1", day: "2026-11-12" })
      && tabs.at(-1) === "dashboard" && !calls.length && !intervals(MOCK_TICK_MS));
    await step(() => m().start(70));
    check("start → the sitting on its first item, its deep draft restored", eq(calls.map((x) => x.body), [{ action: "start", mockId: "M1", predicted: 70 }])
      && st().phase === "answering" && st().runde?.mode === "mock" && st().cursor === "I-s" && ans()["I-s"] === DRAFT, show(urls()));
    check("…its timer counts from the server's clock: 60:00", intervals(MOCK_TICK_MS) === 1 && m().remainingMs === 36e5, String(m().remainingMs));
    await advance(MOCK_TICK_MS);
    check("…one tick later 59:59, nothing sent", m().remainingMs === 3_599_000 && !calls.length, String(m().remainingMs));
    await step(() => answer("I-s"));
    await step(() => c().setDraft("I-q", { text: "Median" }));
    await step(() => answer("I-q", "Median"));
    await step(() => c().goto("I-s"));
    check("a mock keeps his answers: after goto the deep one and the quick draft are there", st().cursor === "I-s" && ans()["I-s"] === DRAFT
      && desk().runde.drafts["I-q"]?.text === "Median" && store.has("srs-cq-draft-I-s"));
    await step(() => m().confirmSubmit());
    await step(() => m().submit());
    check("submit → the result; drafts cleared, timer off, result poll on", eq(calls[0], { method: "POST", url: "/api/concepts/runde/RM", body: { action: "submit" } })
      && st().phase === "submitted" && !("I-s" in ans()) && !store.has("srs-cq-draft-I-s") && !desk().runde.drafts["I-q"]?.text
      && !intervals(MOCK_TICK_MS) && intervals(POLL_RESULTS_MS) === 1 && m().remainingMs === null, show(urls()));
    await advance(POLL_RESULTS_MS);
    check("the provisional result is polled", got("GET runde/RM") && intervals(POLL_RESULTS_MS) === 1);
    result = { ...result, provisional: false, openPending: 0, score: 64 };
    await advance(POLL_RESULTS_MS);
    const settled = st().runde?.mockResult?.score === 64 && !intervals(POLL_RESULTS_MS);
    await advance(POLL_RESULTS_MS * 2);
    check("…until settled: the score shows, nothing polls the sitting any more", settled && !got("GET runde/RM"), show(urls()));
    await step(() => m().leave());
    await step(() => c().start("3|Statistik II#1"));
    await step(() => m().openPredict({ mockId: "M1", day: null }));
    check("openPredict during a Runde: refused with its toast", eq(toasts, ["Beende erst die laufende Runde."]) && st().phase === "answering", show(toasts));
  }

  console.log("§5 text pins");
  {
    const hooks = readdirSync(new URL("../src/hooks/", import.meta.url)).filter((f) => f.endsWith(".ts"));
    const tracking = hooks.filter((f) => src(`src/hooks/${f}`).includes("/api/concepts/tracking"));
    check("the tracking URL only in useConceptLibrary.ts", eq(tracking, ["useConceptLibrary.ts"]), show(tracking));
    const delays: string[] = [];
    for (const name of ["useConceptProfiles", "useConceptBudget", "useConceptMock"]) {
      const text = src(`src/hooks/${name}.ts`), sf = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node): void => {
        const e = ts.isCallExpression(n) ? n.expression : null, callee = e && ts.isPropertyAccessExpression(e) ? e.name.text : e && ts.isIdentifier(e) ? e.text : "";
        if ((callee === "setTimeout" || callee === "setInterval") && ts.isCallExpression(n) && n.arguments[1]) delays.push(n.arguments[1].getText(sf));
        ts.forEachChild(n, visit);
      };
      visit(sf);
      const callers = hooks.filter((f) => f !== `${name}.ts` && src(`src/hooks/${f}`).includes(`${name}({`));
      check(`${name}: "use client", no listener, one caller (${callers.join()})`, text.startsWith("\"use client\";") && !text.includes("addEventListener") && callers.length === 1);
    }
    check("the new hooks' timers: the mock's tick and result poll only", eq(delays, ["MOCK_TICK_MS", "POLL_RESULTS_MS"]), show(delays));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (hooks): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
