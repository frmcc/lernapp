// @suite conceptprocedure
// P14 „Übungsblatt hinzufügen“ (book §6.2, §6.7, D35; spec J, M): rules, hook, section, module card, focus homes. Statistics only.
import { readFileSync, readdirSync } from "node:fs";
import * as React from "react";
import { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import type { LectureRows } from "../src/components/concepts/ConceptLectureRow";
import { ConceptModuleCard, type ConceptModuleCardProps } from "../src/components/concepts/ConceptModuleCard";
import { ConceptSheetSection, ConceptSheetUpload } from "../src/components/concepts/ConceptSheetUpload";
import { useConceptSheetUpload, type SheetHost, type UseConceptSheetUploadParams, type UseConceptSheetUploadResult } from "../src/hooks/useConceptSheetUpload";
import { moduleCardFocusHomes, sheetFocusHomes, sheetRefusalText } from "../src/lib/concepts/library-sync";
import type { ConceptModuleSummary } from "../src/lib/concepts/library-views";
import { STREAM_TIMEOUT_MS } from "../src/lib/jobs/ndjson-stream";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${show(detail)}`}`); }
}
const show = (v: unknown) => JSON.stringify(v), eq = (a: unknown, b: unknown) => show(a) === show(b), noop = (): void => {};

// ── fake DOM (as library-13), fetch, NDJSON ──
const timers = new Map<number, { at: number; fn: () => void }>();
let seq = 0;
const doc = { nodeType: 9, activeElement: null, body: null, defaultView: null as unknown, addEventListener: noop, removeEventListener: noop };
const win = { setTimeout: (fn: () => void, at = 0) => (timers.set(++seq, { at, fn }), seq), clearTimeout: (id?: number) => void timers.delete(id ?? -1),
  addEventListener: noop, removeEventListener: noop, HTMLIFrameElement: class {}, document: doc };
doc.defaultView = win;
for (const [k, v] of Object.entries({ window: win, document: doc, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
type Call = { method: string; url: string; body?: unknown; form?: Record<string, string> };
type Route = (c: Call, signal?: AbortSignal) => Response | Promise<Response>;
const answer = (status: number, body: unknown) => new Response(typeof body === "string" ? body : show(body), { status });
let calls: Call[] = [], route: Route = () => answer(404, {});
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const c: Call = { method: init?.method ?? "GET", url: String(input) }, b = init?.body;
  if (typeof b === "string") c.body = JSON.parse(b);
  if (b instanceof FormData) c.form = Object.fromEntries([...b.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `file ${v.name}`]));
  calls.push(c);
  return route(c, init?.signal ?? undefined);
}) as typeof fetch;
const enc = new TextEncoder(), ev = (event: string, data: Record<string, unknown> = {}) => `${show({ event, data })}\n`;
let feed: { push: (...l: string[]) => void; fail: () => void; signal?: AbortSignal } | null = null;
// a body fed by the test; the request's abort errors it
function live(signal?: AbortSignal): Response {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => { ctl = c; } });
  signal?.addEventListener("abort", () => { try { ctl.error(new DOMException("aborted", "AbortError")); } catch { /* closed */ } });
  feed = { push: (...l) => l.forEach((x) => ctl.enqueue(enc.encode(x))), fail: () => ctl.error(new TypeError("network")), signal };
  return new Response(body);
}
const whole = (...l: string[]) => new Response(new ReadableStream<Uint8Array>({ start: (c) => { l.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } }));

// ── fixtures, the hook under act, trees with faked hooks ──
const MOD = { moduleCode: "M5", moduleName: "Statistik II", semester: 3, subjectMain: "Statistik II", lectureCount: 2, exams: [], backfillable: 0, procedures: 2 } as unknown as ConceptModuleSummary;
const SHEET = new File(["%PDF t-Test"], "Blatt 3.pdf"), SOLUTION = new File(["t(28) = 2,36"], "Lösung 3.docx");
const DONE = "Übungsblatt gespeichert: 3 von 4 Aufgaben · 9 Rechenaufgaben", CUT = "Verbindung unterbrochen — das Blatt wird im Hintergrund weiter gelesen.";
const GEN = "Das hat nicht geklappt — bitte versuche es nochmal.", GEN_EN = "That didn't work — please try again.", CREDITS = "Nicht genug Guthaben — lade dein Guthaben auf.";
const ENGINE = "Übungsblätter gibt es nur mit der Team-Engine.", STOP = "Gestoppt — nichts gespeichert.", R = ["refreshBalance", "reloadDeck"];
const host: string[] = [], H = (k: keyof SheetHost) => () => void host.push(k);
const HOST: SheetHost = { refreshBalance: H("refreshBalance"), openCredits: H("openCredits"), reloadDeck: H("reloadDeck"), reloadLibrary: H("reloadLibrary") };
let out: UseConceptSheetUploadResult | null = null, root: Root | null = null;
const seen = (r: UseConceptSheetUploadResult) => { out = r; };
function Probe({ p }: { p: UseConceptSheetUploadParams }) { seen(useConceptSheetUpload(p)); return null; }
const u = () => out as UseConceptSheetUploadResult;
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
async function step(fn: () => unknown) {
  const error = console.error;
  console.error = noop; // expected noise
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
async function unmount() { const r = root; root = null; if (r) await step(() => r.unmount()); }
async function mount(language = "german") {
  await unmount();
  timers.clear(); calls = []; host.length = 0;
  const r = (root = createRoot({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element));
  await step(() => r.render(h(Probe, { p: { semester: 3, subjectMain: "Statistik II", language, sheetHost: HOST } })));
}
async function send(r: Route, wait = true) {
  await step(() => { u().pickSheet(SHEET); u().pickSolution(SOLUTION); });
  calls = []; host.length = 0; route = r;
  await step(() => { const p = u().submit(); return wait ? p : undefined; });
}
const outcome = () => ({ phase: u().phase, message: u().message, error: u().error, host: [...host], timers: timers.size });
const ended = (phase: string, text: string, hc: string[]) => ({ phase, message: phase === "done" ? text : null, error: phase === "done" ? null : text, host: hc, timers: 0 });
type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function callWith<T>(H: Record<string, unknown>, fn: () => T): T { const prev = internals.H; internals.H = H; try { return fn(); } finally { internals.H = prev; } }
const FAKE = { useRef: (v: unknown) => ({ current: v }), useEffect: noop };
// host elements in order, components called through (a `keep` type listed uncalled)
function hosts(node: ReactNode, keep: ReadonlySet<unknown> = new Set()): El[] {
  const found: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) return n.forEach((c) => walk(c as ReactNode));
    if (!isValidElement<P>(n)) return;
    if (keep.has(n.type) || typeof n.type === "string") found.push(n);
    if (keep.has(n.type)) return;
    if (typeof n.type === "function") return walk(callWith(FAKE, () => (n.type as (p: P) => ReactNode)(n.props)));
    walk(n.props.children);
  };
  walk(node);
  return found;
}
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), flat = (f: string) => src(f).replace(/\s+/g, " ");
const T = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const rec: string[] = [], ctl = (n: string) => (...a: unknown[]) => void rec.push(`${n}(${a.map((x) => (x instanceof File ? x.name : show(x))).join()})`);
const UP = { open: true, sheet: null, solution: null, phase: "idle", jobId: null, lines: [], message: null, error: null, stopping: false,
  ...Object.fromEntries(["toggle", "pickSheet", "pickSolution", "submit", "stop", "reset"].map((n) => [n, ctl(n)])) } as unknown as UseConceptSheetUploadResult;
type Up = Partial<UseConceptSheetUploadResult>;
type Mo = Partial<ConceptModuleSummary>;
const sp = (o: Up, language = "german") => ({ module: MOD, language, upload: { ...UP, ...o } });
const sec = (o: Up, language?: string) => renderToStaticMarkup(h(ConceptSheetSection, sp(o, language)));
const cp = (mo: Mo = {}, o: Partial<ConceptModuleCardProps> = {}): ConceptModuleCardProps => ({ module: { ...MOD, ...mo }, lectures: [],
  language: "german", sections: { exam: false, lectures: false }, onSection: noop, focused: false, onRebuildAll: noop, onFillProfile: noop, rows: {} as LectureRows, sheetHost: HOST, ...o });
const card = (mo?: Mo, o?: Partial<ConceptModuleCardProps>) => renderToStaticMarkup(h(ConceptModuleCard, cp(mo, o)));

async function main() {
  console.log("§1 library-sync");
  const NS = "Nicht gesendet — nochmal versuchen", refusals: [number, string | null, boolean, string][] = [[0, null, false, "Not sent — try again"],
    [402, null, false, "Not enough credits — top up your balance."], [409, "engine", false, "Exercise sheets need the team engine."],
    [401, "Unauthorized", true, GEN], [403, "x", false, GEN_EN], [503, null, true, GEN], [409, null, true, GEN], [415, " ", false, GEN_EN]];
  const bad = refusals.filter(([s, e, de, w]) => sheetRefusalText(s, e, de) !== w);
  check("sheetRefusalText", !bad.length, bad);
  // the lost key → its homes (MH: [key, …homes]); a sheet key's letters: t toggle, h sheet, o solution, s submit, p stop, r result, e error, a again
  const K: Record<string, string> = { t: "toggle", h: "sheet", o: "solution", s: "submit", p: "stop", r: "result", e: "error", a: "again" }, sk = (x: string) => `sheet:${K[x]}`;
  const sheetHomes: [string | null, string][] = [[null, ""], ["", ""], ["rebuild-all", ""], ["sheet:x", ""], ["t", "tresa"], ["h", "hresat"], ["o", "oresat"], ["s", "resat"],
    ["p", "repsat"], ["r", "resat"], ["e", "ersat"], ["a", "hresat"]];
  const M = ["rebuild-all", "backfill-until", "module-heading"], ML = ["nlm-module-line", M[2]], MH = [M, M.slice(1), M.slice(2), ["nlm-module", ...ML], ML,
    ["nlm-videos:x", "nlm-lecture:x", "lecture:x", M[2]], ["nlm-lecture:x", "nlm-videos:x", "lecture:x", M[2]]], off = [...sheetHomes.filter(([k, w]) => !eq(sheetFocusHomes(k && k.length === 1 ? sk(k) : k), [...w].map(sk))),
    ...MH.filter((w) => !eq(moduleCardFocusHomes(w[0]), w)), ...[null, "", "sheet:submit", "tab:concepts"].filter((k) => moduleCardFocusHomes(k).length)];
  check("sheetFocusHomes, moduleCardFocusHomes", !off.length, off);

  console.log("§2 useConceptSheetUpload");
  await mount();
  const IDLE = { ...(JSON.parse(show(UP)) as object), open: false }; // UP's state, shut
  check("mounted: inert", eq(u(), IDLE) && !calls.length && !timers.size, u());
  await step(() => u().toggle());
  const opened = u().open;
  await step(() => u().toggle());
  await step(() => u().submit());
  await step(() => u().pickSheet(SHEET));
  await step(() => u().submit());
  check("toggle; submit needs both files", opened && !u().open && !calls.length && u().phase === "idle" && u().sheet === SHEET);
  await send((c, s) => (c.url === "/api/concepts/sheet" ? live(s) : answer(200, { ok: true })), false);
  check("one multipart POST; sending; the stream's cap", eq(calls, [{ method: "POST", url: "/api/concepts/sheet",
    form: { semester: "3", subjectMain: "Statistik II", language: "german", sheet: "file Blatt 3.pdf", solution: "file Lösung 3.docx" } }]) && u().phase === "sending"
    && eq([...timers.values()].map((t) => t.at), [STREAM_TIMEOUT_MS]), calls);
  calls = [];
  await step(() => { void u().submit(); u().pickSheet(new File(["x"], "Blatt 4.pdf")); u().reset(); void u().stop(); });
  check("while read: no submit, pick, reset or early stop", !calls.length && u().phase === "sending" && u().sheet === SHEET);
  await step(() => feed?.push(ev("job", { jobId: "J7" }), ev("progress", { step: 1, message: "Blatt gelesen" }), ev("progress", { step: 2, message: "Aufgaben …" })));
  const lines = () => u().lines.map((l) => `${l.step}:${l.text}`), two = lines();
  await step(() => feed?.push(ev("progress", { step: 2, message: "wartet auf Konto" }), ev("progress", { step: 1, message: "Blatt gelesen." }), ev("progress", { step: 3, message: " " })));
  check("job id; a line per step, replaced by its next", u().jobId === "J7" && eq(two, ["1:Blatt gelesen", "2:Aufgaben …"])
    && eq(lines(), ["1:Blatt gelesen.", "2:wartet auf Konto"]), lines());
  await step(() => { void u().stop(); void u().stop(); });
  check("Stoppen: one POST /api/jobs/cancel {jobId}, busy", eq(calls, [{ method: "POST", url: "/api/jobs/cancel", body: { jobId: "J7" } }]) && u().stopping, calls);
  await step(() => feed?.push(ev("error", { message: STOP, cancelled: true })));
  const stopped = outcome(), busy = u().stopping;
  await step(() => u().reset());
  check("a stop's end; reset", !busy && eq(stopped, ended("error", STOP, R)) && eq(u(), IDLE), stopped);
  const JOB = ev("job", { jobId: "J1" }), fail = () => Promise.reject(new TypeError("Failed to fetch"));
  const cases: [string, string, Route, string, string, string[], (() => void)?][] = [ // name, language, route, phase, text, host calls, then
    ["done", "german", () => whole(JOB, ev("done", { success: true, message: DONE })), "done", DONE, R],
    ["no line, EN", "english", () => whole(JOB, ev("done")), "done", "Exercise sheet saved.", R],
    ["a failed run", "german", () => whole(JOB, ev("error", { message: "Nicht auswertbar." })), "error", "Nicht auswertbar.", R],
    ["error, no sentence", "german", () => whole(JOB, ev("error")), "error", GEN, R], ["no done or error", "deutsch", () => whole(JOB, ev("superseded")), "error", CUT, R],
    ["…EN", "english", () => whole(JOB), "error", "Connection lost — the sheet is still being read in the background.", R],
    ["broken off", "german", (c, s) => live(s), "error", CUT, R, () => { feed?.push(JOB); feed?.fail(); }], ["no reply", "german", fail, "error", NS, []],
    ["402", "german", () => answer(402, { error: "Payment Required" }), "error", CREDITS, ["openCredits", "refreshBalance"]],
    ["409 engine", "german", () => answer(409, { error: "engine" }), "error", ENGINE, ["reloadLibrary", "reloadDeck"]],
    ["409, its sentence", "english", () => answer(409, { error: "Already there." }), "error", "Already there.", []],
    ["500", "german", () => answer(500, { error: "Satz." }), "error", GEN, []], ["413, no JSON", "german", () => answer(413, "<html>"), "error", GEN, []]];
  for (const [name, language, r, phase, text, want, then] of cases) {
    await mount(language);
    await send(r, !then);
    if (then) await step(then);
    check(`${name}: ${phase} · ${want.join(", ") || "no host call"}`, eq(outcome(), ended(phase, text, want)) && !u().stopping, outcome());
  }
  await mount();
  await send((c, s) => (c.url === "/api/concepts/sheet" ? live(s) : answer(500, {})), false);
  await step(() => feed?.push(JOB));
  await step(() => u().stop());
  const refused = u().stopping, cap = [...timers.values()].find((t) => t.at === STREAM_TIMEOUT_MS);
  calls = [];
  await step(() => cap?.fn());
  check("Stoppen refused: pressable again; the stream's cap", !refused && !!cap && eq(outcome(), ended("error", CUT, R)) && !calls.length, outcome());
  await mount();
  await send((c, s) => live(s), false);
  const f = feed;
  await step(() => f?.push(JOB));
  calls = []; host.length = 0;
  await unmount();
  check("unmounted: read aborted, nothing else", f?.signal?.aborted === true && !calls.length && !host.length && !timers.size);

  console.log("§3 ConceptSheetSection");
  const I = "Übungsblatt hinzufügen Lade ein Übungsblatt mit seiner Musterlösung hoch. Jede Zahl kommt wörtlich aus der Musterlösung; die KI bewertet deine Rechnung dagegen.";
  const E = "Add exercise sheet Upload an exercise sheet with its model solution. Every number comes word for word from the model solution; the AI grades your calculation against it.";
  const F = "Übungsblatt (PDF oder Word) Blatt 3.pdf Musterlösung (PDF oder Word) Lösung 3.docx Übungsblatt hinzufügen", L = "Blatt gelesen Aufgaben …";
  const both = { sheet: SHEET, solution: SOLUTION }, run = { ...both, phase: "sending" as const, lines: [{ step: 1, text: "Blatt gelesen" }, { step: 2, text: "Aufgaben …" }] };
  const V = { shut: sec({ open: false }), empty: sec({}), ready: sec(both), wait: sec(run), job: sec({ ...run, jobId: "J1" }),
    stopping: sec({ ...run, jobId: "J1", stopping: true }), done: sec({ ...both, phase: "done", message: DONE }), error: sec({ phase: "error", error: CREDITS }) };
  const texts: [string, string][] = [[V.shut, "Übungsblatt hinzufügen"], [V.empty, `${I} Übungsblatt (PDF oder Word) Datei wählen Musterlösung (PDF oder Word) Datei wählen Übungsblatt hinzufügen`],
    [sec({}, "english"), `${E} Exercise sheet (PDF or Word) Choose a file Model solution (PDF or Word) Choose a file Add sheet`], [V.wait, `${I} ${F} ${L}`],
    [V.job, `${I} ${F} Stoppen ${L}`], [V.done, `${I} ${DONE} Noch ein Blatt`], [V.error, `${I} ${CREDITS} Noch ein Blatt`], [sec({ phase: "error", error: GEN_EN }, "english"), `${E} ${GEN_EN} Another sheet`]];
  const wrong = texts.filter(([html, w]) => T(html) !== w).map(([html]) => T(html));
  check("copy per state, DE + EN", !wrong.length && T(sec({ ...run, jobId: "J1" }, "english")).includes("Lösung 3.docx Add sheet Stop Blatt"), wrong);
  const id = "concept-module-3-Statistik-II", LIVE = '<div role="status" aria-live="polite">', submit = (html: string) => /<button type="submit" data-tap="sheet:submit"([^>]*)>/.exec(html)?.[1] ?? "<none>";
  check("row and panel; two labelled pickers in the tab order", /aria-expanded="false" class/.test(V.shut) && !V.shut.includes(`${id}-sheet`)
    && V.empty.includes(`aria-expanded="true" aria-controls="${id}-sheet"`) && V.empty.includes(`<div id="${id}-sheet"`) && ["sheet", "solution"].every((k) =>
      V.empty.includes(`<input id="${id}-${k}-file" type="file" accept=".pdf,.docx" data-tap="sheet:${k}" class="sr-only peer"/><label for="${id}-${k}-file"`)), V.empty);
  check("submit and Stoppen: aria-disabled/busy, never disabled", submit(V.empty).includes('aria-disabled="true"') && submit(sec({ sheet: SHEET })).includes('aria-disabled="true"') && !submit(V.ready).includes("aria-")
    && submit(V.wait).includes('aria-disabled="true" aria-busy="true"') && V.wait.includes("animate-spin") && !Object.values(V).some((x) => /\sdisabled[=\s>]/.test(x))
    && !V.wait.includes("sheet:stop") && /data-tap="sheet:stop" class/.test(V.job) && V.stopping.includes('data-tap="sheet:stop" aria-disabled="true" aria-busy="true"'));
  check("live regions, homes, locked pickers, the dot: the ink live dot (SY6), on the shut row and the running line, never a pulse", !V.wait.includes("<input")
    && V.wait.includes(`${LIVE}<ol`) && V.done.includes(`${LIVE}<p data-tap="sheet:result" tabindex="-1"`)
    && V.error.includes('<p data-tap="sheet:error" tabindex="-1" role="alert"') && ![V.done, V.error].some((x) => x.includes("<form")) && sec({ ...run, open: false }).includes("live-dot")
    && (V.wait.match(/live-dot/g) ?? []).length === 1 && !Object.values(V).some((x) => x.includes("animate-pulse")));
  const press = (o: Up, key: string, event?: unknown) => {
    rec.length = 0;
    const el = hosts(h(ConceptSheetSection, sp(o))).find((e) => e.props["data-tap"] === key);
    (el?.props[el.type === "input" ? "onChange" : "onClick"] as ((e: unknown) => void) | undefined)?.(event);
    return el ? rec.join(" ") : "<none>";
  };
  const target = { files: [SHEET], value: "C:\\fakepath\\Blatt 3.pdf" }, form = hosts(h(ConceptSheetSection, sp(both))).find((e) => e.type === "form");
  let prevented = false;
  rec.length = 0;
  (form?.props.onSubmit as (e: unknown) => void)({ preventDefault: () => { prevented = true; } });
  const submitted = rec.join(), presses = [press({ open: false }, "sheet:toggle"), press({}, "sheet:sheet", { target }), target.value, press({}, "sheet:solution", { target: { files: [] } }),
    press({ ...run, jobId: "J1" }, "sheet:stop"), press({ ...run, jobId: "J1", stopping: true }, "sheet:stop"), press({ phase: "done" }, "sheet:again")];
  check("controls", eq(presses, ["toggle()", "pickSheet(Blatt 3.pdf)", "", "", "stop()", "", "reset()"]) && prevented && submitted === "submit()", { presses, submitted });

  console.log("§4 the module card, the desk's host");
  check("the section only with procedures > 0", T(card()) === `${T(card({ procedures: undefined }))} Übungsblatt hinzufügen`
    && T(card({ procedures: undefined })) === "M5 Statistik II 2 Vorlesungen Vorlesungen" && card({ procedures: 0 }) === card({ procedures: undefined })
    && T(card({}, { language: "english" })) === "M5 Statistik II 2 lectures Lectures Add exercise sheet", T(card()));
  const p = cp(), kept = hosts(h(ConceptModuleCard, p), new Set([ConceptSheetUpload])), at = kept.findIndex((e) => e.type === ConceptSheetUpload);
  const bare = hosts(h(ConceptModuleCard, cp({}, { sheetHost: undefined })), new Set([ConceptSheetUpload])).find((e) => e.type === ConceptSheetUpload);
  const keys = card({ backfillable: 2, backfill: { pending: 12, until: "2026-11-20" } });
  check("its props; the card's homes", at === kept.length - 1 && kept[at]?.props.module === p.module && kept[at]?.props.language === "german" && kept[at]?.props.sheetHost === HOST && bare?.props.sheetHost === undefined
    && keys.includes('<h2 data-tap="module-heading" tabindex="-1"') && keys.includes('<p data-tap="backfill-until" tabindex="-1"') && keys.includes('<button type="button" data-tap="rebuild-all" class='));
  check("sheetHost from the desk through ConceptLibrary", flat("src/components/concepts/ConceptLibrary.tsx").includes("rows={rows} sheetHost={cl.sheetHost} />")
    && flat("src/hooks/useConceptDesk.ts").includes('sheetHost: { refreshBalance, openCredits: () => setShowCreditsModal({ isOpen: true, mode: "out" }), reloadDeck: () => void fetchDeck(), reloadLibrary: () => void library.reload(), }, };'));

  console.log("§5 the focus effects by hand; the records");
  type Fake = { key: string; tagName: string; focus: () => void };
  // the focus after the effects (refs: root, record); a button, input or tabindex takes it
  const homed = (render: () => unknown, html: string, lost: string | null, on = "body", strip?: string): string => {
    const body: Fake = { key: "body", tagName: "BODY", focus: noop }, d = { body, activeElement: body }, els: Record<string, Fake> = {};
    for (const [, tag, attrs] of (strip ? html.replace(`data-tap="${strip}" tabindex="-1"`, `data-tap="${strip}"`) : html).matchAll(/<(\w+)\b([^>]*)>/g)) {
      const key = /\sdata-tap="([^"]+)"/.exec(attrs)?.[1], can = tag === "button" || tag === "input" || attrs.includes(" tabindex=");
      if (key) els[key] ??= { key, tagName: tag, focus() { if (can) d.activeElement = this; } };
    }
    if (on !== "body") d.activeElement = { key: on, tagName: on === "main" ? "MAIN" : "BUTTON", focus: noop };
    const boxes = [{ current: { ownerDocument: d, querySelector: (sel: string) => els[/^\[data-tap="(.+)"\]$/.exec(sel)?.[1] ?? ""] ?? null } }, { current: lost }];
    const effects: (() => void)[] = [];
    callWith({ useRef: () => boxes.shift(), useEffect: (fn: () => void) => void effects.push(fn) }, render);
    effects.forEach((fn) => fn());
    return d.activeElement.key;
  };
  const C = (mo: Mo, lost: string | null, on?: string, strip?: string) => homed(() => ConceptModuleCard(cp(mo)), card(mo), lost, on, strip);
  const W = (o: Up, lost: string | null, on?: string, strip?: string) => homed(() => ConceptSheetSection(sp({ ...both, ...o })), sec({ ...both, ...o }), lost, on, strip);
  const plan = { backfill: { pending: 12, until: "2026-11-20" } }, done = { phase: "done" as const, message: DONE }, failed = { phase: "error" as const, error: STOP };
  const focus: [string, string][] = [[C(plan, "rebuild-all"), "backfill-until"], [C({}, "rebuild-all"), "module-heading"], [C({ backfillable: 2 }, "rebuild-all"), "rebuild-all"],
    [C(plan, "rebuild-all", "body", "backfill-until"), "module-heading"], [C(plan, "rebuild-all", "main"), "backfill-until"], [C(plan, "rebuild-all", "other"), "other"],
    [C(plan, null), "body"], [W(done, "sheet:submit"), "sheet:result"], [W(failed, "sheet:submit"), "sheet:error"], [W(failed, "sheet:stop"), "sheet:error"], [W({}, "sheet:again"), "sheet:sheet"],
    [W({ phase: "sending", jobId: "J1" }, "sheet:submit"), "sheet:submit"], [W(done, "sheet:submit", "body", "sheet:result"), "sheet:again"], [W(done, "sheet:submit", "main"), "sheet:result"],
    [W(done, "sheet:submit", "other"), "other"], [W(done, null), "body"], [W({ ...done, open: false }, "sheet:submit"), "sheet:toggle"]];
  const lost = focus.map(([got, w], i) => [i, got, w]).filter(([, got, w]) => got !== w);
  check("the focus effects", !lost.length, lost);
  class N {}
  (globalThis as { Node?: unknown }).Node = N;
  const inside = new N(), currentTarget = { contains: (x: unknown) => x === inside };
  const records = (render: () => unknown) => {
    const box: { current: string | null } = { current: null }, refs = [{ current: null }, box], got: (string | null)[] = [];
    const el = callWith({ useRef: () => refs.shift(), useEffect: noop }, render) as El;
    for (const [name, e] of [["onFocus", { target: { getAttribute: () => "rebuild-all" } }], ["onBlur", { relatedTarget: inside, currentTarget }], ["onBlur", { relatedTarget: new N(), currentTarget }],
      ["onClick", { target: { closest: () => ({ getAttribute: () => null }) } }], ["onBlur", { relatedTarget: null, currentTarget }]] as const) { (el.props[name] as (e: unknown) => void)(e); got.push(box.current); }
    return got;
  };
  const want = ["rebuild-all", "rebuild-all", null, "", null], got = [records(() => ConceptModuleCard(cp(plan))), records(() => ConceptSheetSection(sp(done)))];
  delete (globalThis as { Node?: unknown }).Node;
  check("the records", eq(got, [want, want]), got);

  console.log("§6 text pins");
  const comp = src("src/components/concepts/ConceptSheetUpload.tsx"), hook = src("src/hooks/useConceptSheetUpload.ts"), cardSrc = src("src/components/concepts/ConceptModuleCard.tsx");
  const widths = [...comp.matchAll(/\b(?:min-w|max-w|w|basis)-\[(\d+)px\]|\b(?:min-w|max-w|w|basis)-(\d+)\b/g)].map((m) => (m[1] ? +m[1] : +m[2] * 4));
  const callers = (readdirSync(new URL("../src/", import.meta.url), { recursive: true }) as string[])
    .filter((x) => /\.tsx?$/.test(x) && !x.endsWith("useConceptSheetUpload.ts") && src(`src/${x}`).includes("useConceptSheetUpload("));
  check("view and hook pins", comp.startsWith("\"use client\";")
    && !/\bfetch\(|addEventListener/.test(comp) && widths.every((w) => w <= 343) && eq(callers, ["components/concepts/ConceptSheetUpload.tsx"])
    && hook.split("setTimeout(").length === 2 && !/setInterval|addEventListener|@\/lib\/(db|prompts)/.test(hook), { widths, callers });
  check("all four files < 28,000 B", [comp, hook, cardSrc, src("tests/test-concept-procedure-6.ts")].every((x) => Buffer.byteLength(x) < 28_000));
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (the sheet upload in the library): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
