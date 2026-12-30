// @suite conceptlibrary
// Konzept-Lernen team engine P13 review round (2026-10-12) — the hooks in a fake DOM (as tests/test-concept-library-4.ts): the budget
// and profile hooks' requests, re-reads and refusals under a team deck (TQ13-02; round 2 RR2-RT-03: a failed first read, refused
// confirm and Altklausur, 409 engine, an exam gone meanwhile), the mock's failure paths and its panel re-reads (TQ13-03, RR2-RT-03),
// a focus that lasts one visit of the library (SPEC-01), the Runde read anew after a picture's „Stimmt nicht“ (COR-02), one side
// of a conflict at a time and the day read anew after a refused keep (COR-03, r2 COR2-04), a Nachbauen that started nothing
// (COR-05); a figure's answer taken back with its tap (the visual check's review, VISMUT-01). react-dom/client under act, manual
// timers, a recording fetch.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useConceptDesk, type UseConceptDeskParams, type UseConceptDeskResult } from "../src/hooks/useConceptDesk";
import type { ConceptTeamLibraryData } from "../src/lib/concepts/concept-contract";
import type { ModuleProfile } from "../src/lib/concepts/concept-profile";
import type { ProfilesData } from "../src/lib/concepts/library-views";
import { raisedWeekdays } from "../src/lib/concepts/library-sync";
import type { RundeItemView, RundeView } from "../src/lib/concepts/study-views";
import { DAY, ITEM, KEY2, RUNDE, attempt, dayView, params, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const show = (v: unknown) => JSON.stringify(v);

// ── the fake DOM (tests/test-concept-library-4.ts's) ──
type Timer = { at: number; fn: () => void; every: number | null };
const timers = new Map<number, Timer>(), noop = (): void => {};
const clock = 0;
let timerSeq = 0;
const timer = (every: boolean) => (fn: () => void, ms = 0): number => { timers.set(++timerSeq, { at: clock + ms, fn, every: every ? ms : null }); return timerSeq; };
const unset = (id?: number) => void timers.delete(id ?? -1);
const win = { setTimeout: timer(false), setInterval: timer(true), clearTimeout: unset, clearInterval: unset, addEventListener: noop, removeEventListener: noop,
  HTMLIFrameElement: class {}, event: undefined, document: {} as unknown };
const doc = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: win, addEventListener: noop, removeEventListener: noop };
win.document = doc;
const store = new Map<string, string>();
const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
for (const [k, v] of Object.entries({ window: win, document: doc, localStorage, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
const T0 = Date.now();
Date.now = () => T0 + clock;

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
const posts = (url: string) => calls.filter((c) => c.method === "POST" && c.url === url).map((c) => c.body);
const toasts: string[] = [], tabs: string[] = [];
const drain = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
/** One step inside act; its requests and toasts from a clean log. */
async function step(fn: () => unknown): Promise<void> {
  calls = [];
  toasts.length = 0;
  const error = console.error;
  console.error = noop;
  try { await act(async () => { await fn(); await drain(); }); } finally { console.error = error; }
}
let out: UseConceptDeskResult | null = null, root: Root | null = null, props: UseConceptDeskParams | null = null;
const desk = () => { if (!out?.conceptDesk) throw new Error("no desk bundle"); return out.conceptDesk; };
const lib = () => { if (!out?.conceptLibrary) throw new Error("no library bundle"); return out.conceptLibrary; };
const seen = (r: UseConceptDeskResult) => { out = r; };
function Probe({ p }: { p: UseConceptDeskParams }) { seen(useConceptDesk(p)); return null; }
/** useConceptDesk as DashboardClient mounts it, on `tab`. */
async function mount(over: Partial<UseConceptDeskParams>, tab = "dashboard") {
  timers.clear();
  props = params({ activeTab: tab, activeTabRef: { current: tab }, addToast: (_v, m) => toasts.push(m), setActiveTab: (v) => void tabs.push(String(v)), ...over });
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element;
  const r = (root = createRoot(box)), p = props;
  await step(() => r.render(h(Probe, { p })));
}
/** The same mount on another tab (DashboardClient re-renders with its new `activeTab`). */
async function onTab(tab: string) {
  const p = (props = { ...(props as UseConceptDeskParams), activeTab: tab, activeTabRef: { current: tab } }), r = root as Root;
  await step(() => r.render(h(Probe, { p })));
}

// ── fixtures (statistics) ──
const SUMMARY = { engine: "team", modules: [], lectures: [] } as unknown as ConceptTeamLibraryData;
const PROFILES = { profiles: [], exams: [], readiness: [], calibration: { d7: null, d28: null }, mocks: [] } as unknown as ProfilesData;
const PROPOSAL = (id: string) => ({ id, label: "Mehr Zeit vor der Klausur", from: DAY, to: null, minutesDelta: 15, projection: null });
const quietDay = dayView({ building: [], pendingIds: [], pendingGrades: 0, results: [], weekdays: [120, 120, 120, 120, 120, 0, 60], proposals: [PROPOSAL("P1"), PROPOSAL("P2")] });
const serve = (c: Call): Reply => {
  if (c.url === "/api/concepts/library") return { status: 200, body: SUMMARY };
  if (c.url === "/api/concepts/deck") return { status: 200, body: teamDeck(quietDay) };
  if (c.url === "/api/concepts/profiles") return { status: 200, body: PROFILES };
  if (c.url === "/api/concepts/tracking" || c.url === "/api/concepts/budget" || c.url === "/api/exams") return { status: 200, body: { ok: true } };
  if (c.url === "/api/concepts/queue") return { status: 200, body: { lectures: [], pendingGrades: 0, ungraded: 0, background: { queued: 0, parked: 0, waiting: null } } };
  return { status: 404, body: { error: "Not Found" } };
};
const answer = (url: string, r: Reply | Promise<Reply>) => (c: Call) => (c.url === url ? r : serve(c));
/** `r` for a POST to `url` only (its GET served as usual). */
const posted = (url: string, r: Reply) => (c: Call) => (c.url === url && c.method === "POST" ? r : serve(c));

async function main() {
  console.log("§1 [TQ13-02] the budget editor under a team deck");
  {
    route = serve;
    await mount({ initialConceptDeck: teamDeck(quietDay) });
    const b = () => desk().budget;
    check("the day's first proposal; „Nicht jetzt“ sets it aside this session", b().proposal?.id === "P1");
    await step(() => b().onDismissProposal("P1"));
    check("…then none (the next one waits for the next day's list)", b().proposal === null && !calls.length);
    await step(() => b().onAdjust("P1"));
    check("„Anpassen“: the editor opens with the raised week (a free day stays free), nothing sent",
      b().open && eq(b().draftWeekdays, raisedWeekdays(quietDay.weekdays, 15, 240)) && eq(b().draftWeekdays, [135, 135, 135, 135, 135, 0, 75]) && !calls.length, show(b().draftWeekdays));
    await step(() => { b().onToggle(); });
    await step(() => { b().onToggle(); b().onWeekday(0, 90); });
    route = answer("/api/concepts/budget", { status: 500, body: { error: "Failed" } });
    await step(() => b().onSave());
    check("a failed save: only the changed field went out; the toast; the editor and its draft stay", eq(posts("/api/concepts/budget"), [{ weekdays: [90, 120, 120, 120, 120, 0, 60] }])
      && eq(toasts, ["Tagesbudget konnte nicht gespeichert werden — versuch es nochmal."]) && b().open && b().draftWeekdays[0] === 90 && !got("GET deck"), show({ c: calls, toasts }));
    route = answer("/api/concepts/budget", { status: 409, body: { error: "engine" } });
    await step(() => b().onSave());
    check("409 engine: the deck re-read only, no toast", got("GET deck") && !toasts.length && b().open);
    route = serve;
    await step(() => b().onKernCap(4));
    await step(() => b().onSave());
    check("saved: both changes, the toast, the deck re-read, the editor closed", eq(posts("/api/concepts/budget"), [{ weekdays: [90, 120, 120, 120, 120, 0, 60], kernCap: 4 }])
      && eq(toasts, ["Tagesbudget gespeichert."]) && got("GET deck") && !b().open, show({ c: calls, toasts }));
    await step(() => b().onOffToday(false));
    check("„Heute doch lernen“: {offToday: false}", eq(posts("/api/concepts/budget"), [{ offToday: false }]) && got("GET deck"));
  }

  console.log("§2 [TQ13-02] profiles and exam dates under a team deck");
  {
    route = answer("/api/concepts/profiles", { status: 500, body: { error: "Failed" } });
    await mount({ initialConceptDeck: teamDeck(quietDay) }, "library");
    const pr = () => lib().profiles, KEY = "new|3|Statistik II|0";
    await step(() => pr().load());
    check("a failed first read: its toast, no panel", got("GET profiles") && eq(toasts, ["Prüfungsprofile konnten nicht geladen werden."]) && pr().data === null);
    route = serve;
    await step(() => pr().load());
    check("load: GET profiles", got("GET profiles") && eq(pr().data, PROFILES) && !toasts.length);
    route = answer("/api/concepts/profiles", { status: 500, body: { error: "Failed" } });
    await step(() => pr().load());
    check("…a failed read once loaded: no toast, the panel kept", got("GET profiles") && !toasts.length && eq(pr().data, PROFILES));
    route = serve;
    const draft = { id: null, semester: 3, subjectMain: "Statistik II", moduleCode: "STAT2", teil: 0, examId: null, formatMix: { sc: 50, open_short: 50 } } as unknown as ModuleProfile;
    await step(() => pr().openForm(KEY, draft));
    route = answer("/api/concepts/profiles", { status: 409, body: { error: "exists" } });
    await step(() => pr().save(KEY));
    check("a refused save: its sentence in the form, the draft and the form kept", pr().formError === "Für diesen Teil gibt es schon ein Profil." && eq(pr().drafts[KEY], draft)
      && pr().formOpen === KEY && !toasts.length);
    route = (c) => (c.url === "/api/concepts/profiles" && c.method === "POST" ? { status: 404, body: { error: "profile" } } : serve(c));
    await step(() => pr().save(KEY));
    check("404: its sentence, the panel read anew", pr().formError === "Profil nicht gefunden — speichere es zuerst." && got("GET profiles"), show(urls()));
    route = serve;
    await step(() => pr().save(KEY, true));
    check("„Profil bestätigen“ in the form: {action save, profile, confirm: true}; the toast; library and deck re-read; draft and form gone",
      eq(posts("/api/concepts/profiles"), [{ action: "save", profile: draft, confirm: true }]) && toasts[0]?.startsWith("Profil gespeichert — Übungsformat ab ")
      && got("GET library") && got("GET deck") && !(KEY in pr().drafts) && pr().formOpen === null, show({ c: calls, toasts }));
    await step(() => pr().confirmProfile("pr1"));
    check("confirm: {action confirm, id}, library and deck re-read", eq(posts("/api/concepts/profiles"), [{ action: "confirm", id: "pr1" }]) && got("GET library") && got("GET deck"));
    const paper = { moduleCode: "STAT2", teil: 0 as const, date: "2026-10-01", predicted: 60, actual: 55 };
    await step(() => pr().paperMock(paper));
    check("an Altklausur on paper: {action paper_mock, …}, its toast", eq(posts("/api/concepts/profiles"), [{ action: "paper_mock", ...paper }]) && eq(toasts, ["Altklausur eingetragen."]));
    route = posted("/api/concepts/profiles", { status: 404, body: { error: "profile" } });
    await step(() => pr().confirmProfile("pr1"));
    check("a refused confirm: its sentence in a toast, nothing read anew", eq(toasts, ["Profil nicht gefunden — speichere es zuerst."]) && !got("GET library") && !got("GET deck"));
    route = posted("/api/concepts/profiles", { status: 409, body: { error: "altklausur" } });
    await step(() => pr().paperMock(paper));
    check("a refused Altklausur: its sentence in a toast", eq(toasts, ["Hake erst „Altklausur vorhanden“ an."]));
    route = posted("/api/concepts/profiles", { status: 409, body: { error: "engine" } });
    await step(() => pr().confirmProfile("pr1"));
    check("409 engine (back on the ladder): the deck re-read, no toast", got("GET deck") && !toasts.length, show({ c: urls(), toasts }));
    route = serve;
    await step(() => pr().saveExam({ id: null, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: "2027-02-10" }));
    check("a new exam date: POST /api/exams {action create, semester, subjectMain, label, date}; the panel, library and deck read anew",
      eq(posts("/api/exams"), [{ action: "create", semester: 3, subjectMain: "Statistik II", label: "Klausur", date: "2027-02-10" }]) && eq(toasts, ["Klausur gespeichert."])
      && got("GET profiles") && got("GET library") && got("GET deck"), show(calls));
    await step(() => pr().saveExam({ id: "e1", semester: 3, subjectMain: "Statistik II", label: "Nachklausur", date: "2027-03-01" }));
    check("an edit: {action update, id, label, date}, its toast, the panel read anew", eq(posts("/api/exams"), [{ action: "update", id: "e1", label: "Nachklausur", date: "2027-03-01" }])
      && eq(toasts, ["Klausur gespeichert."]) && got("GET profiles"), show({ c: calls, toasts }));
    await step(() => pr().deleteExam("e1"));
    check("a delete: {action delete, id}, its toast", eq(posts("/api/exams"), [{ action: "delete", id: "e1" }]) && eq(toasts, ["Klausur gelöscht."]));
    route = answer("/api/exams", { status: 404, body: { error: "exam" } });
    await step(() => pr().deleteExam("e1"));
    check("…gone meanwhile (404): its toast, the panel read anew", eq(toasts, ["Prüfung konnte nicht gespeichert werden — bitte nochmal versuchen."]) && got("GET profiles"));
    route = answer("/api/exams", { status: 500, body: { error: "Failed" } });
    await step(() => pr().saveExam({ id: "e1", semester: 3, subjectMain: "Statistik II", label: "Nachklausur", date: "2027-03-01" }));
    check("…a failed write: its toast, nothing read anew", eq(posts("/api/exams"), [{ action: "update", id: "e1", label: "Nachklausur", date: "2027-03-01" }])
      && eq(toasts, ["Prüfung konnte nicht gespeichert werden — bitte nochmal versuchen."]) && !got("GET profiles"));
  }

  console.log("§3 [TQ13-03] the mock: a start or „Abgeben“ that does not go through");
  {
    const sheet: RundeItemView = { ...ITEM, id: "I-s", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "none", depth: 3, text: "Warum n − 1?" };
    const MOCK: RundeView = { ...RUNDE, id: "RM", mode: "mock", items: [sheet], queue: ["I-s"], serverNow: `${DAY}T09:00:00Z`, endsAt: `${DAY}T10:00:00Z` };
    store.set("srs-cq-draft-I-s", JSON.stringify({ text: "Ein Freiheitsgrad geht an den Mittelwert.", savedAt: 1, rundeId: "RM" }));
    let startReply: Reply | Promise<Reply> = { status: 200, body: MOCK }, submitReply: Reply = { status: 200, body: { ...MOCK, mockResult: { provisional: true } } };
    // the restored draft on screen is saved by „Abgeben“ first (VIS14-2, tests/test-concept-procedure-14.ts): sealed
    const SEALED = { status: 200, body: { attempt: attempt({ id: "A-s", itemId: "I-s", rundeId: "RM", state: "sealed", deep: null }), queue: ["I-s"], appended: [] } };
    route = (c) => (c.url === "/api/concepts/mock" ? startReply : c.url !== "/api/concepts/runde/RM" ? serve(c) : c.method === "GET" ? { status: 200, body: MOCK }
      : (c.body as { action?: string }).action === "attempt" ? SEALED : submitReply);
    const m = () => desk().mock, st = () => desk().runde.state;
    const begin = async (r: Reply | Promise<Reply>) => {
      startReply = r;
      await mount({ initialConceptDeck: teamDeck(quietDay) });
      await step(() => lib().profiles.load());
      await step(() => m().openPredict({ mockId: "M1", day: null }));
      await step(() => { void m().start(70); });   // not awaited: a held reply keeps it open
    };
    await begin({ status: 503, body: { error: "Failed" } });
    check("start lost: back on his forecast, its toast", st().phase === "predict" && eq(toasts, ["Nicht gesendet — nochmal versuchen"]) && m().predictFor?.mockId === "M1");
    await begin({ status: 409, body: { error: "state" } });
    check("start 409 state: the day view, its sentence, deck and profiles read anew", st().phase === "idle" && eq(toasts, ["Das geht für diese Probeklausur nicht mehr."])
      && got("GET deck") && got("GET profiles"), show(urls()));
    await begin({ status: 409, body: { error: "engine" } });
    check("start 409 engine: the deck only, no toast", got("GET deck") && !got("GET profiles") && !toasts.length);
    let release: (r: Reply) => void = noop;
    await begin(new Promise<Reply>((r) => { release = r; }));
    await step(() => desk().runde.controls.pause());
    await step(() => release({ status: 200, body: MOCK }));
    check("a start answered after a pause: the day view stays, no sitting, no draft restored", st().phase === "idle" && st().runde === null
      && !("I-s" in desk().sheet.individualAnswers), st().phase);
    for (const [reply, want] of [[{ status: 404, body: { error: "runde" } }, "gone"], [{ status: 409, body: { error: "state" } }, "resume"],
      [{ status: 409, body: { error: "engine" } }, "engine"], [{ status: 503, body: { error: "Failed" } }, "lost"]] as const) {
      await begin({ status: 200, body: MOCK });
      submitReply = reply;
      await step(() => m().confirmSubmit());
      await step(() => m().submit());
      const resumed = calls.filter((c) => c.url === "/api/concepts/runde/RM").length === 2;
      const ok = want === "gone" ? st().phase === "idle" && got("GET deck") && toasts[0] === "Diese Runde gibt es nicht mehr — die Übersicht wird neu geladen."
        : want === "resume" ? resumed && !toasts.length && st().phase === "answering" && st().runde?.id === "RM"
        : want === "engine" ? st().phase === "idle" && got("GET deck") && !toasts.length
        : st().runde?.id === "RM" && st().phase !== "idle" && eq(toasts, ["Nicht gesendet — nochmal versuchen"]);
      check(`„Abgeben“ answered ${reply.status} ${reply.body.error}: ${want}`, ok, show({ c: urls(), toasts, phase: st().phase }));
    }
    await begin({ status: 200, body: MOCK });
    submitReply = { status: 200, body: { ...MOCK, mockResult: { provisional: true } } };
    await step(() => m().confirmSubmit());
    await step(() => m().submit());
    check("„Abgeben“ answered 200: the result, the deck and the exam panel's mock card read anew", st().phase === "submitted" && got("GET deck") && got("GET profiles"),
      show({ c: urls(), phase: st().phase }));
    for (const [reply, toast] of [[{ status: 404, body: { error: "mock" } }, "Diese Probeklausur gibt es nicht mehr."],
      [{ status: 409, body: { error: "day" } }, "Dieser Tag geht nicht — wähle einen anderen Lerntag vor der Klausur."], [{ status: 409, body: { error: "engine" } }, null]] as const) {
      route = (c) => (c.url === "/api/concepts/mock" ? reply : serve(c));
      for (const go of [() => m().accept("M1"), () => m().move("M1", "2026-11-20")]) {
        await step(go);
        check(`„Übernehmen“ / „Tag wählen“ answered ${reply.status} ${reply.body.error}: ${toast ? "its sentence, deck and panel read anew" : "the deck only"}`,
          got("GET deck") && (toast ? eq(toasts, [toast]) && got("GET profiles") : !toasts.length && !got("GET profiles")), show({ c: urls(), toasts }));
      }
    }
    route = answer("/api/concepts/mock", { status: 200, body: { id: "M1" } });
    await step(() => m().move("M1", "2026-11-20"));
    check("„Tag wählen“ answered 200: {action move, mockId, day}; deck and panel read anew", eq(posts("/api/concepts/mock"), [{ action: "move", mockId: "M1", day: "2026-11-20" }])
      && got("GET deck") && got("GET profiles") && !toasts.length);
  }

  console.log("§4 [SPEC-01] a focus lasts one visit of the library");
  {
    route = serve;
    await mount({ initialConceptDeck: teamDeck(quietDay) });
    await step(() => desk().openModule({ semester: 3, subjectMain: "Statistik II" }, "exam"));
    await onTab("library");
    check("the exam strip's module: focused on the library tab", eq(lib().focus, { moduleKey: "3|Statistik II", section: "exam" }) && tabs.at(-1) === "library");
    await onTab("library");
    check("…still while he stays there", lib().focus !== null);
    await onTab("dashboard");
    check("leaving the library drops it", lib().focus === null);
    await onTab("library");
    check("…so the next visit's cards mount unfocused (nothing scrolls)", lib().focus === null);
    await step(() => desk().onTap("kern", "L3", "open"));
    await onTab("library");
    check("a day tap's lecture: focused for that visit, dropped on leaving", eq(lib().focus, { lectureId: "L3", segment: "concepts" }));
    await onTab("dashboard");
    check("…dropped", lib().focus === null);
  }

  console.log("§5 [COR-02] a picture's „Stimmt nicht“ in a Runde: the Runde read anew");
  {
    const pic: RundeItemView = { ...ITEM, id: "I5", imageCheck: { factId: "F3", page: 4 } }, next: RundeItemView = { ...ITEM, id: "I6", text: "Was misst die Spannweite?" };
    const R: RundeView = { ...RUNDE, items: [pic, next], queue: ["I5", "I6"] };
    let reread = 0;
    route = (c) => c.url === "/api/concepts/runde" ? { status: 200, body: R }
      : c.url === "/api/concepts/runde/R2" ? (reread++, { status: 200, body: { ...R, queue: ["I6"] } }) : serve(c);
    for (const ok of [true, false]) {
      await mount({ initialConceptDeck: teamDeck(quietDay) });
      await step(() => desk().runde.controls.start(KEY2));
      const before = desk().runde.state.cursor;
      reread = 0;
      await step(() => desk().runde.controls.confirmImage?.("F3", ok));
      const s = desk().runde.state;
      check(ok ? "„Stimmt“: no re-read, the item stays" : "„Stimmt nicht“: the tap, then the Runde read anew — he is past the retired item, no conflict alert",
        before === "I5" && (ok ? reread === 0 && s.cursor === "I5" : reread === 1 && s.cursor === "I6" && s.error === null) && eq(posts("/api/concepts/tracking"),
          [{ target: "fact", id: "F3", action: ok ? "image_ok" : "image_wrong" }]), show({ before, cursor: s.cursor, error: s.error, reread }));
    }
  }

  console.log("§6 [COR-03] one side of a conflict at a time; [COR-05] a Nachbauen that started nothing");
  {
    const side = (factId: string) => ({ factId, lectureId: "L2", lectureNo: 2, sourceId: "S1", page: 3, anchor: "n − 1" });
    const conflictDay = dayView({ ...quietDay, taps: { figures: [], merges: [], kern: [], conflicts: [{ id: "F5", moduleCode: "STAT2", lectureId: "L2", lectureNo: 2,
      subject: "n", sides: [side("F5"), side("F6")] }] } });
    let release: (r: Reply) => void = noop;
    route = answer("/api/concepts/tracking", new Promise<Reply>((r) => { release = r; }));
    await mount({ initialConceptDeck: teamDeck(conflictDay) });
    await step(() => { desk().onTap("conflict", "F5", "keep"); desk().onTap("conflict", "F6", "keep"); desk().onTap("conflict", "F5", "keep"); });
    check("while one keep is out, the group's other taps send nothing", eq(posts("/api/concepts/tracking"), [{ target: "fact", id: "F5", action: "conflict_keep" }]), show(calls));
    await step(() => release({ status: 409, body: { error: "busy" } }));
    check("…refused (409 busy: another tap decided it): no toast, the day read anew — its line as the server has it (r2 COR2-04)", got("GET deck") && !toasts.length,
      show({ c: urls(), toasts }));
    route = answer("/api/concepts/tracking", { status: 409, body: { error: "state" } });
    await step(() => desk().onTap("conflict", "F6", "keep"));
    check("…answered: the next tap goes out; refused 409 state: the day read anew too", eq(posts("/api/concepts/tracking"), [{ target: "fact", id: "F6", action: "conflict_keep" }])
      && got("GET deck") && !toasts.length, show({ c: urls(), toasts }));
    for (const [enqueued, toast] of [[0, ["Nichts nachgebaut — schon nachgebaut, im Bau oder ohne gespeichertes Original."]], [1, []]] as const) {
      route = answer("/api/concepts/backfill", { status: 200, body: { enqueued, lectureIds: enqueued ? ["L1"] : [] } });
      await step(() => lib().rebuild({ semester: 3, subjectMain: "Statistik II" }));
      check(`a Nachbauen that started ${enqueued}: ${enqueued ? "no toast" : "says so"}; the summary and the deck re-read`, eq(toasts, toast) && got("GET library") && got("GET deck"),
        show({ toasts, c: urls() }));
    }
  }

  console.log("§7 [VIS13-1] a figure's answer: shown with the tap, taken back with it — no reply, a 5xx, a refusal (visual-check review VISMUT-01)");
  {
    const fig = (factId: string, page: number) => ({ factId, page, text: "Boxplot: der Median als Linie", confirmed: null });
    const L3 = { id: "L3", concepts: [], facts: [], sets: [], figures: [fig("F7", 6), fig("F9", 8)], conflicts: [] };
    const read = (c: Call): Reply | Promise<Reply> => (c.url === "/api/concepts/lectures/L3" ? { status: 200, body: L3 } : serve(c));
    const figs = () => lib().details.L3?.figures.map((f) => `${f.factId}:${f.confirmed}`).join(" ") ?? "";
    route = read;
    await mount({ initialConceptDeck: teamDeck(quietDay) }, "library");
    await step(() => lib().toggleTeamLecture("L3"));
    const opened = figs(), AGAIN = "Nicht gespeichert — nochmal versuchen";
    for (const [name, reply, toast] of [["no reply", null, [AGAIN]], ["a 500", { status: 500, body: { error: "Failed" } }, [AGAIN]],
      ["a 409 (refused)", { status: 409, body: { error: "state" } }, []]] as const) {
      let release: (r: Reply | null) => void = noop, replied: Promise<unknown> = Promise.resolve();
      route = (c) => (c.url === "/api/concepts/tracking"
        ? new Promise<Reply>((ok, fail) => { release = (r) => (r ? ok(r) : fail(new TypeError("Failed to fetch"))); }) : read(c));
      await step(() => { replied = lib().track({ target: "fact", id: "F7", action: "figure_ok" }); });
      const shown = figs();
      await step(async () => { release(reply); await replied; });
      check(`${name}: „Bestätigt“ at once, then F7 open again — the answer not kept${reply?.status === 409 ? ", the detail read anew" : ""}`, opened === "F7:null F9:null"
        && shown === "F7:true F9:null" && figs() === opened && eq(toasts, toast) && got("GET lectures/L3") === (reply?.status === 409), show({ shown, after: figs(), toasts, c: urls() }));
    }
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (the review round's hooks): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
