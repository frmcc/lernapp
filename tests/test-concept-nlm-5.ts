// @suite conceptnlm
// Konzept × NotebookLM in the Bibliothek: the parts' words and keys per state (DE/EN), the hook's first read and canMake hold-back
/*
 * npm run test:conceptnlm — React only: no database, no wrapper, no network (`fetch` faked), no model call; statistics only.
 * `src/components/concepts/ConceptNotebookParts.tsx` server-rendered per state in DE and EN — LectureNotebookButton (none,
 * on its way, waiting until HH:MM on the Berlin clock, ready with its sources and a partial text, error → nochmal),
 * ModuleNotebookRow („Modul übertragen“ / „Rest übertragen“, the count line: being made apart from waiting until HH:MM),
 * LectureVideoLine (nothing, „Kern-Videos erstellen“ only where `canMake`, the counts line of this lecture's videos only, the
 * same split), ConceptVideoChip (ready, rendering, queued, waiting, error, a busy retry); the shared `data-tap` keys
 * (`library-sync.ts › moduleCardFocusHomes`, their table: tests/test-concept-procedure-6.ts; a chip's `video:<id>` in every
 * state, `› detailFocusHomes`); the lecture button's presses; `ConceptLectureRow.tsx › ConceptTeamLectureRow` (the button
 * only for a lecture in `canMake`, the NotebookLM control in the quiet line, the title's key, nothing before a read).
 * `src/hooks/useConceptNotebooks.ts` under act with a fake DOM and clock (as tests/test-concept-procedure-6.ts): null until
 * a read answered (a lost first read is read again after 15 s), `canMake` = the server's `makeVideos` less a lecture building
 * when the read went out or that left the desk's builds under 5 s before it, the read at the leave and 5 s later, nothing off
 * the library or inactive; the poll keyed on the served value (a press's 10 s answer cuts a 60-s wait, a tick's answer sets
 * the next wait at once), a press whose read anew failed polls every 15 s until a read sent after it is in, the refusals'
 * toasts (`no_service` among them), the stored videos' player (one open, „play now“ once).
 */
import { act, createElement as h, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { check, failures } from "./module-db-harness";
import { js } from "./concept-nlm-harness";
import * as P from "../src/components/concepts/ConceptNotebookParts";
import { detailFocusHomes } from "../src/lib/concepts/library-sync";
import type { ConceptNotebookView } from "../src/lib/concepts/concept-notebook-contract";

async function main() {
  const noop = (): void => {};
  // the text a reader gets: tags out, the sm-up words („: nochmal“, „ entsteht…“) inline with their name, the Tip's label after it
  const T = (html: string) => html.replace(/<!-- -->|<span class="hidden sm:inline">/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  console.log("§1 the parts, per state, DE and EN");
  const at = "2026-11-12T13:30:00.000Z", url = "https://notebooklm.google.com/notebook/nb-1"; // 14:30 in Berlin
  const V = (o: Partial<ConceptNotebookView>): ConceptNotebookView => ({ id: "N1", kind: "lecture", lectureId: "L1", conceptId: null, title: "Lagemaße", status: "pending", url: null,
    error: null, deferredUntil: null, sourceCount: 0, updatedAt: "", ...o });
  const lnb = (entry: ConceptNotebookView | undefined, language = "german", busy = false, on: (x: string) => void = noop) =>
    ({ lectureId: "L1", entry, busy, onPort: () => on("port"), onRetry: (id: string) => on(`retry ${id}`), language });
  const mod = (lectures: Record<string, ConceptNotebookView>, language = "german", lectureIds = ["L1", "L2"]) => ({ lectureIds, lectures, busy: false, onPort: noop, language });
  const line = (videos: Record<string, ConceptNotebookView>, canMake: boolean, language = "german") => ({ lectureId: "L1", videos, busy: false, canMake, onMake: noop, language });
  const vid = (o: Partial<ConceptNotebookView>) => V({ kind: "video", conceptId: "C1", ...o });
  const chip = (o: Partial<ConceptNotebookView>, language = "german", retry = true, busy = false) => ({ video: vid(o), busy, onRetry: retry ? noop : undefined, language });
  const four = { a: vid({ status: "ready" }), b: vid({ status: "rendering" }), c: vid({ status: "error" }), d: vid({ deferredUntil: at }), z: vid({ lectureId: "L9", status: "error" }) };
  const rows: [string, string][] = [
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(undefined)))), "NotebookLM Diese Vorlesung als NotebookLM-Notebook anlegen (mit ihrer PDF)"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(undefined, "english")))), "NotebookLM Create a NotebookLM notebook from this lecture (with its PDF)"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(undefined, "german", true)))), "NotebookLM entsteht… Wird erstellt"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(V({ deferredUntil: at }), "english")))), "NotebookLM from 14:30 Waiting for NotebookLM — next try from 14:30"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(V({ deferredUntil: at, error: "NotebookLM-Kontingent erschöpft — neuer Versuch ab 14:30" }))))),
      "NotebookLM ab 14:30 NotebookLM-Kontingent erschöpft — neuer Versuch ab 14:30"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(V({ status: "ready", url, sourceCount: 1, error: "1 von 2 Dateien konnten nicht geladen werden" }))))),
      "NotebookLM Notebook mit 1 Quelle öffnen — 1 von 2 Dateien konnten nicht geladen werden"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(V({ status: "ready", url, sourceCount: 2 }), "english")))), "NotebookLM Open the notebook with 2 sources"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(V({ status: "error", error: "Fehlgeschlagen: HTTP 502" }))))), "NotebookLM: nochmal Fehlgeschlagen: HTTP 502"],
    [T(renderToStaticMarkup(h(P.LectureNotebookButton, lnb(V({ status: "error" }), "english")))), "NotebookLM: retry Try again"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({})))), "NotebookLM · 0 von 2 Vorlesungen Modul übertragen"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({}, "english", ["L1"])))), "NotebookLM · 0 of 1 lecture Transfer module"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({ status: "error" }) })))), "NotebookLM · 1 von 2 Vorlesungen · 1 Fehler Rest übertragen"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ status: "ready" }), L2: V({}) }, "english")))), "NotebookLM · 1 of 2 lectures · 1 in progress"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({ deferredUntil: at }), L2: V({ deferredUntil: "2026-11-12T15:00:00.000Z" }) })))), "NotebookLM · 0 von 2 Vorlesungen · 2 warten bis 14:30"],
    [T(renderToStaticMarkup(h(P.ModuleNotebookRow, mod({ L1: V({}), L2: V({ deferredUntil: at }), L3: V({ status: "error" }) }, "english", ["L1", "L2", "L3"])))),
      "NotebookLM · 0 of 3 lectures · 1 in progress · 1 waiting until 14:30 · 1 failed Transfer the rest"],
    [renderToStaticMarkup(h(P.ModuleNotebookRow, mod({}, "german", [])) ?? ""), ""],
    [renderToStaticMarkup(h(P.LectureVideoLine, line({}, false))), ""],
    [T(renderToStaticMarkup(h(P.LectureVideoLine, line({}, true)))), "Kern-Videos erstellen Ein NotebookLM-Erklärvideo je Kern-Konzept dieser Vorlesung, eins nach dem anderen"],
    [T(renderToStaticMarkup(h(P.LectureVideoLine, line({}, true, "english")))), "Create Kern videos One NotebookLM explainer video per Kern concept of this lecture, one after another"],
    [T(renderToStaticMarkup(h(P.LectureVideoLine, line(four, false)))), "Videos: 1 fertig · 1 entsteht · 1 wartet bis 14:30 · 1 Fehler"],
    [T(renderToStaticMarkup(h(P.LectureVideoLine, line(four, true, "english")))), "Videos: 1 ready · 1 in progress · 1 waiting until 14:30 · 1 failed"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "ready", url })))), "Video Das Erklärvideo in NotebookLM öffnen"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "rendering", url }, "english")))), "Video in progress…"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "rendering" })))), "Video entsteht…"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({})))), "Video in Warteschlange"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ deferredUntil: at }, "english")))), "Video from 14:30"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "error", error: "Video fehlgeschlagen: x" })))), "Video: nochmal Video fehlgeschlagen: x"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "error" }, "english", true, true)))), "Video: retry Trying again"],
    [T(renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "error" }, "german", false)))), "Video: Fehler"],
  ];
  const wrong = rows.map(([got, want], i) => [i, got, want]).filter(([, got, want]) => got !== want);
  check("the words of every state, DE and EN (a waiting row's next try on the Berlin clock, the earliest; another lecture's video not counted)", !wrong.length, wrong);
  const spin = (x: Record<string, ConceptNotebookView>) => renderToStaticMarkup(h(P.LectureVideoLine, line(x, false))).includes("animate-spin");
  check("the video line spins while one is being made, not while they only wait", spin(four) && !spin({ d: four.d, c: four.c }) && spin({ d: four.d, q: vid({}) }));
  const chips = [chip({ status: "ready", url }), chip({ status: "rendering", url }), chip({ status: "rendering" }), chip({}), chip({ deferredUntil: at }), chip({ status: "error" }),
    chip({ status: "error" }, "german", false), chip({ status: "ready" })].map((c) => renderToStaticMarkup(h(P.ConceptVideoChip, c)));
  const pills = chips.filter((x) => !x.includes("display:contents")); // no Tip: the pills
  check("the chip: one key `video:<concept>` in every state; a pill takes the focus (-1), so a retry's pill keeps the button's (detail homes: it, then the card's heading)",
    chips.every((x) => (x.match(/data-tap="video:C1"/g) ?? []).length === 1) && pills.length === 6 && pills.every((x) => /^<span data-tap="video:C1" tabindex="-1"/.test(x))
    && detailFocusHomes("video:C2", "concepts").join(" ") === "video:C2 head:C2 tab:concepts heading", chips);
  const busy = renderToStaticMarkup(h(P.ConceptVideoChip, chip({ status: "error" }, "german", true, true)));
  const html = [h(P.LectureNotebookButton, lnb(undefined)), h(P.LectureNotebookButton, lnb(V({ status: "ready", url }))), h(P.LectureVideoLine, line({}, true)),
    h(P.LectureVideoLine, line(four, false)), h(P.ModuleNotebookRow, mod({}))].map((x) => renderToStaticMarkup(x)).join("\n");
  check("a control and what replaces it share one key (nlm-lecture:L1, nlm-videos:L1, nlm-module → nlm-module-line, the lines -1 homes); a busy retry chip: aria-busy, not red",
    (html.match(/data-tap="nlm-lecture:L1"/g) ?? []).length === 2 && html.includes(`<a href="${url}"`) && (html.match(/data-tap="nlm-videos:L1"/g) ?? []).length === 2
    && html.includes('<p data-tap="nlm-videos:L1" tabindex="-1"') && html.includes('<p data-tap="nlm-module-line" tabindex="-1"') && html.includes('data-tap="nlm-module"')
    && busy.includes('aria-disabled="true" aria-busy="true"') && !busy.includes("grade-fail-text"), html);
  const pressed: string[] = [];
  const press = (entry: ConceptNotebookView | undefined, busyNow = false) =>
    ((P.LectureNotebookButton(lnb(entry, "german", busyNow, (x) => void pressed.push(x))) as ReactElement<{ children: ReactElement<{ onClick: () => void }> }>).props.children.props.onClick());
  press(undefined); press(V({ status: "error" })); press(V({})); press(undefined, true);
  check("the lecture button: none → port, error → retry its row, on its way → nothing", js(pressed) === js(["port", "retry N1"]), pressed);

  console.log("§2 the team lecture row: „Kern-Videos erstellen“ only where makeable, its NotebookLM control gone while its delete is armed");
  const { ConceptTeamLectureRow } = await import("../src/components/concepts/ConceptLectureRow");
  const lecture = { id: "L2", uploadId: "U1", semester: 3, subjectMain: "Statistik II", moduleCode: "M5", lectureNo: 2, title: "Streuung", status: "ready",
    createdAt: "2026-10-02T08:00:00.000Z", hasSource: true, generation: "team", counts: { kern: 1, concepts: 2, facts: 2, sets: 1, figuresOpen: 1 }, build: null };
  const host = (canMake: string[]) => ({
    lectures: {}, videos: {}, briefs: {}, canMake: new Set(canMake), busy: new Set<string>(), portLectures: noop, makeVideos: noop, makeBrief: noop, retry: noop,
    player: { open: null, toggle: noop, fetchAgain: noop, takePlay: () => false },
  });
  const teamRow = (o: object) => renderToStaticMarkup(h(ConceptTeamLectureRow, { lecture, uploadTopics: 1, language: "german", rows: { details: {}, loadingDetails: new Set(),
    openLectures: new Set(), onToggle: noop, segments: {}, onSegment: noop, builds: null, revealed: new Set(), onReveal: noop, onTrack: noop, capBlocked: {}, onRebuild: noop,
    onRetryBuild: noop, confirmingDeleteId: null, onDelete: noop, ...o } } as never));
  const [make, quiet, armed, none] = [teamRow({ notebooks: host(["L2"]) }), teamRow({ notebooks: host([]) }), teamRow({ notebooks: host([]), confirmingDeleteId: "L2" }), teamRow({})];
  // The NotebookLM control is never in the header (a phone's title needs that row): it opens the quiet line under it, after the delete.
  const lineAfterHeader = (h: string) => h.includes("/api/concepts/source/L2") && h.indexOf('data-tap="nlm-lecture:L2"') > h.indexOf("/api/concepts/source/L2");
  check("in makeVideos: the button; not: none; the NotebookLM control in the quiet line under the header, also while „Wirklich löschen?“ holds the header; no host (not read yet): none of it",
    make.includes("Kern-Videos erstellen") && !quiet.includes("Kern-Videos erstellen") && quiet.includes('data-tap="nlm-lecture:L2"') && lineAfterHeader(quiet)
    && armed.includes("nlm-lecture:L2") && armed.indexOf("nlm-lecture:L2") > armed.indexOf("Wirklich löschen?")
    && armed.includes("Wirklich löschen?") && !none.includes("NotebookLM") && !none.includes("Kern-Videos"), { make: make.includes("Kern-Videos"), quiet, armed, none });
  check("the row's title carries `lecture:L2` (the quiet line's last home before the module heading), after its id and aria-expanded",
    /<button type="button" id="concept-lecture-L2-title" aria-expanded="false" data-tap="lecture:L2"/.test(none), none);

  console.log("§3 useConceptNotebooks: nothing before a read; canMake holds back a lecture whose run may not have armed yet");
  const timers = new Map<number, { at: number; fn: () => void }>();
  let seq = 0, gets = 0, clock = 1_000_000;
  const doc = { nodeType: 9, activeElement: null, body: null, defaultView: null as unknown, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
  const win = { setTimeout: (fn: () => void, ms = 0) => (timers.set(++seq, { at: ms, fn }), seq), clearTimeout: (id?: number) => void timers.delete(id ?? -1),
    addEventListener: noop, removeEventListener: noop, HTMLIFrameElement: class {}, document: doc };
  doc.defaultView = win;
  for (const [k, v] of Object.entries({ window: win, document: doc, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  const realNow = Date.now;
  Date.now = () => clock;
  let reply = () => new Response("{}", { status: 500 });
  globalThis.fetch = (async () => { gets++; return reply(); }) as typeof fetch;
  const { useConceptNotebooks } = await import("../src/hooks/useConceptNotebooks");
  type Params = Parameters<typeof useConceptNotebooks>[0];
  let out: ReturnType<typeof useConceptNotebooks> = null;
  function Probe({ p }: { p: Params }) { out = useConceptNotebooks(p); return null; }
  const step = async (fn: () => unknown) => {
    const error = console.error;
    console.error = noop; // act's and the failed read's expected noise
    try { await act(async () => { await fn(); for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); }); } finally { console.error = error; }
  };
  const root = createRoot({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element);
  const base: Params = { active: true, activeTab: "library", bgTasks: [], deskBuilds: [{ lectureId: "L1" }] as unknown as Params["deskBuilds"], addToast: () => 0, language: "german" };
  const render = (o: Partial<Params> = {}) => step(() => root.render(h(Probe, { p: { ...base, ...o } })));
  const delays = () => [...timers.values()].map((x) => x.at).sort((x, y) => x - y);
  const fire = async (ms: number) => {
    const due = [...timers].filter(([, x]) => x.at === ms);
    due.forEach(([id]) => timers.delete(id));
    await step(() => due.forEach(([, x]) => x.fn()));
  };
  const can = () => [...(out?.canMake ?? [])].sort(), busyKeys = () => out?.busy.size;
  await render();
  const start = [out === null, delays()];
  await fire(0);
  const lost = [gets, out === null];
  reply = () => new Response(js({ lectures: {}, videos: {}, makeVideos: ["L1", "L2"], pollMs: null }), { status: 200 });
  await fire(15_000);
  check("null before a read and after a lost one (a 0-ms read, a retry after 15 s); then the read shows, L1 held back (building when it was sent), no poll left",
    js(start) === js([true, [0, 15_000]]) && js(lost) === js([1, true]) && gets === 2 && js(can()) === js(["L2"]) && !delays().length, { start, lost, can: can(), delays: delays() });
  clock += 1_000;
  await render({ deskBuilds: [] });
  const leave = delays();
  clock += 200;
  await fire(0);
  const held = can();
  clock += 4_800;
  await fire(5_000);
  check("L1 leaves the builds: read now (still held: its run arms its videos after the close) and once more 5 s later (L1 makeable)",
    js(leave) === js([0, 5_000]) && js(held) === js(["L2"]) && gets === 4 && js(can()) === js(["L1", "L2"]), { leave, held, gets, can: can() });
  await render({ deskBuilds: [], activeTab: "dashboard" });
  const offTab = [delays().length, gets];
  await render({ active: false });
  check("off the library: no read scheduled; inactive: null", js(offTab) === js([0, 4]) && out === null && !delays().length && gets === 4, { offTab, gets });

  console.log("§4 the poll's cadence, a press whose read anew failed, the refusals");
  let posted: () => Response = () => new Response(js({ armed: 1 }), { status: 202 });
  const toasts: string[] = [];
  globalThis.fetch = (async (_u: unknown, init?: RequestInit) => (init?.method === "POST" ? posted() : (gets++, reply()))) as typeof fetch;
  const poll = (ms: number | null) => () => new Response(js({ lectures: {}, videos: {}, makeVideos: [], pollMs: ms }), { status: 200 });
  const recorded = { addToast: ((kind: string, text: string) => (toasts.push(`${kind}: ${text}`), 0)) as unknown as Params["addToast"] };
  const port = (ids = ["L1"]) => step(() => out?.portLectures(ids, "x"));
  reply = poll(60_000);
  await render(recorded);
  await fire(0);
  const slow = delays();
  reply = poll(10_000);
  await port();
  const cut = delays();
  reply = poll(60_000);
  await fire(10_000);
  const back = delays();
  reply = poll(10_000);
  await fire(60_000);
  check("a 60-s wait: a press's read answering 10 s cuts it; a tick's read sets the next wait at once (60 s, then 10 s)",
    js([slow, cut, back, delays()]) === js([[60_000], [10_000], [60_000], [10_000]]), [slow, cut, back, delays()]);
  reply = poll(null);
  await fire(10_000);
  const idle = delays(), before = gets;
  reply = () => new Response("{}", { status: 500 });
  await port(["L2"]);
  const stale = [delays(), busyKeys()];
  await fire(15_000);
  const still = delays();
  reply = poll(null);
  await fire(15_000);
  check("idle, a 202 whose read anew fails: read again every 15 s until a read is in, then no poll", js([idle, stale, still, delays(), gets - before]) === js([[], [[15_000], 0], [15_000], [], 3]),
    [idle, stale, still, delays(), gets - before]);
  toasts.length = 0;
  for (const [reason, action] of [["no_service", "lectures"], ["up_to_date", "videos"], ["up_to_date", "lectures"], ["in_progress", "lectures"], ["bogus", "lectures"]]) {
    posted = () => new Response(js({ armed: 0, reason }), { status: 409 });
    await step(() => (action === "videos" ? out?.makeVideos("L1") : out?.portLectures(["L1"], "x")));
  }
  check("the refusals' toasts (no_service an error; „schon da“ in a lecture's videos' own words; an unknown reason: generic)", js(toasts) === js(["error: NotebookLM ist hier nicht eingerichtet",
    "success: Videos sind schon da", "success: Schon in NotebookLM", "success: Wird schon erstellt", "error: NotebookLM: ging nicht — versuch es nochmal."]), toasts);
  console.log("§4 the player: one stored video open at a time, „play now“ once for the press that opened it");
  const shown = () => out?.player.open, take = (id: string) => out?.player.takePlay(id), tap = (id: string) => step(() => out?.player.toggle(id));
  const P0 = shown();
  await tap("C1");
  const first = [shown(), take("C2"), take("C1"), take("C1")];
  await tap("C2");
  const second = [shown(), take("C1"), take("C2")];
  await tap("C2");
  const closed = [shown(), take("C2")];
  await tap("C2");
  await tap("C2");
  check("closed at first; a press opens its card and may play once; another card's press moves it there; the same press closes it; a press that closed it leaves nothing to play",
    js([P0, first, second, closed, shown(), take("C2")]) === js([null, ["C1", false, true, false], ["C2", false, true], [null, false], null, false]),
    [P0, first, second, closed]);
  const sent: string[] = [];
  globalThis.fetch = (async (_u: unknown, init?: RequestInit) => (init?.method === "POST" ? (sent.push(String(init.body)), posted()) : (gets++, reply()))) as typeof fetch;
  const ready = (id: string, conceptId: string, o: object = {}) => ({ id, kind: "video", lectureId: "L1", conceptId, title: "Varianz", status: "ready", url: null, error: null,
    deferredUntil: null, sourceCount: 1, updatedAt: "", ...o });
  reply = () => new Response(js({ lectures: {}, videos: { C3: ready("N3", "C3"), C4: ready("N4", "C4", { watch: true }), C5: ready("N5", "C5", { fetch: "asked" }) }, makeVideos: [], pollMs: null }), { status: 200 });
  posted = () => new Response(js({ armed: 1 }), { status: 202 });
  await port();
  sent.length = 0; toasts.length = 0;
  await tap("C3"); // its file not in the app yet: asked for now
  await tap("C4"); // stored: plays, nothing to ask
  await tap("C5"); // already on its way: not asked twice
  await tap("C5");
  await step(() => out?.player.fetchAgain("N3"));
  posted = () => new Response(js({ armed: 0, reason: "up_to_date" }), { status: 409 });
  await step(() => out?.player.fetchAgain("N4"));
  check("opening a ready video whose file is not in the app asks for it (quietly: no toast, the player shows the fetch); a stored one or one on its way asks nothing; „Nochmal versuchen“ asks again",
    js(sent) === js([js({ action: "watch", id: "N3" }), js({ action: "watch", id: "N3" }), js({ action: "watch", id: "N4" })]) && !toasts.length, { sent, toasts });
  await step(() => root.unmount());
  Date.now = realNow;
  if (failures()) {
    console.error(`\n${failures()} conceptnlm parts/hook check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptnlm parts/hook checks passed.");
  process.exit(0);
}


main().catch((err) => { console.error(err); process.exit(1); });
