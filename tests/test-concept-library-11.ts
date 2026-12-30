// @suite conceptlibrary
// Konzept-Lernen team engine — the mock's forecast and result, the Enter swallow, pins on the eight S8 files (book §6.5; P13 S8, part 2).
/* §1 forecast · §2 result · §3 pressed (a probe: react-dom/client on a fake container — the view is called inside it, its element tree
 * kept, nothing mounted) · §4 the Enter swallow · §5 text pins (and the visual check's „Pause“ in a sitting, VIS13-3). Part 1 (the Runde
 * split, the sitting): tests/test-concept-library-8.ts.
 * Statistics fixtures: a sitting of M5 Statistik II. */
import { readFileSync } from "node:fs";
import { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDeepItem } from "../src/components/concepts/ConceptDeepItem";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import {
  ConceptMockPredict, ConceptMockResult, forecastGap, forecastGapText, forecastStep, mockDeepAnswers, swallowStrayEnter,
} from "../src/components/concepts/ConceptMock";
import { ConceptMockConfirm, mockAnsweredIds, mockClock, mockOpenCount } from "../src/components/concepts/ConceptMockSitting";
import { ConceptRundeHeader } from "../src/components/concepts/ConceptRundeHeader";
import { OWNS_ENTER_SELECTOR } from "../src/lib/concepts/runde-keys";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView, MockResultView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
/** Visible text of markup (tags out, entities decoded, whitespace — the narrow no-break space too — one space). */
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const html = (n: ReactElement) => renderToStaticMarkup(n);
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`); };
const noop = () => {};

// ── fixtures: a submitted sitting (a quick item, a single choice, a deep item) ──
const item = (id: string, o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "none", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: true, refresh: false, estSeconds: 60, ...o,
});
const MQ = [item("q1"), item("q2", { family: "single_choice", answerMode: "choice" }),
  item("q4", { family: "deep", answerMode: "sheet", gradedBy: "pro", headerConcept: "Standardabweichung", depth: 1 })];
const deepView = (mastery: number): DeepGradeView => ({
  mastery, verdict: "pass", audit: "none", cardRev: 2, pages: [4],
  sources: [{ lectureId: "l2", lectureNo: 2, lectureTitle: "Streuungsmaße", moduleCode: "M5", sourceId: null, page: 4, anchor: "Die Wurzel hebt die Quadrierung auf.", anchorKind: "text" }],
});
const att = (id: string, itemId: string, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "m1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct", verdict: null, micro: null,
  deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "reverse_cue", concept: null }, gradedAt: null, seen: false, ...o,
});
const result = (o: Partial<MockResultView> = {}): MockResultView => ({
  provisional: false, openPending: 0, score: 66, predicted: 70, byFormat: [{ format: "sc", pct: 100 }, { format: "statement", pct: 50 }, { format: "open_short", pct: null }],
  weak: [{ conceptId: "c-var", name: "Varianz" }, { conceptId: "c-sd", name: "Standardabweichung" }], ...o,
});
const sitting = (o: Partial<RundeView> = {}): RundeView => ({
  id: "m1", key: "mock|m1", mode: "mock", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T10:31:00.000Z", startedAt: "2026-11-10T09:00:00.000Z",
  endsAt: "2026-11-10T10:30:00.000Z", predicted: 70, items: MQ, queue: [], attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: result(), ...o,
});
const actions = (): AttemptActions => ({ override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: rec("closeTrust") });
const resultProps = (o: Partial<Parameters<typeof ConceptMockResult>[0]> = {}): Parameters<typeof ConceptMockResult>[0] =>
  ({ runde: sitting(), language: "german", openResultId: null, actions: actions(), trust: null, onOpenResult: rec("open"), onBack: rec("back"), ...o });
const resultText = (r: Partial<MockResultView>, attempts: AttemptView[] = [], language = "german") =>
  plain(html(h(ConceptMockResult, resultProps({ runde: sitting({ attempts, mockResult: result(r) }), language }))));
const predict = (o: Partial<Parameters<typeof ConceptMockPredict>[0]> = {}): Parameters<typeof ConceptMockPredict>[0] =>
  ({ mockDay: "2026-11-10", today: "2026-11-10", language: "german", starting: false, onStart: rec("start"), onCancel: rec("cancel"), ...o });

// §1 the forecast
console.log("§1 the forecast");
const p0 = html(h(ConceptMockPredict, predict()));
const spin = p0.match(/<div role="spinbutton"[^>]*>/)?.[0] ?? "";
check("„Probeklausur“, the question, a stepper reading „—“ (aria-valuetext „noch nicht gewählt“, no aria-valuenow), „Los geht's“ disabled, „Zurück“; the focusable root",
  plain(p0) === "Probeklausur Bevor du startest: Wie viel Prozent der Punkte erwartest du? — Los geht's Zurück" && spin.includes('aria-valuetext="noch nicht gewählt"')
  && !spin.includes("aria-valuenow") && /<button type="button" disabled=""[^>]*>Los geht&#x27;s<\/button>/.test(p0) && /^<section data-runde-root="" role="region" aria-label="Probeklausur" tabindex="-1"/.test(p0), plain(p0));
const early = (mockDay: string | null, language = "german") => plain(html(h(ConceptMockPredict, predict({ mockDay, language }))));
check("before the planned day „früher als geplant — die Prognose ist weniger aussagekräftig“ (EN „earlier than planned — the forecast means less“); not on it, after it, without one",
  early("2026-11-14").includes("früher als geplant — die Prognose ist weniger aussagekräftig") && early("2026-11-14", "english").includes("earlier than planned — the forecast means less")
  && ["2026-11-10", "2026-11-03", null].every((d) => !early(d).includes("früher")));
check("English: Mock exam · Before you start: what share of the points do you expect? · Start · Back", early(null, "english") === "Mock exam Before you start: what share of the points do you expect? — Start Back");
check("forecastStep: the first press lands on 50 either way, then steps of 5 within 0–100",
  [forecastStep(null, 1), forecastStep(null, -1), forecastStep(50, 1), forecastStep(50, -1), forecastStep(0, -1), forecastStep(100, 1), forecastStep(95, 1), forecastStep(5, -1)].join() === "50,50,55,45,0,100,100,0");
check("the sitting's clock: 125 s → 02:05, 9 s → 00:09, 999 ms → 00:01 (never 00:00 early), 60 min → 60:00, past the end → 00:00",
  [125_000, 9_000, 999, 3_600_000, -4_000].map(mockClock).join() === "02:05,00:09,00:01,60:00,00:00");
const confirmText = (answered: string[], language = "german") => plain(html(h(ConceptMockConfirm, { runde: sitting({ attempts: answered.map((q) => att(`s-${q}`, q,
  { state: "sealed", countsAs: "pending" })), mockResult: null }), statuses: {}, submitting: false, language, onSubmit: noop, onCancelSubmit: noop })));
check("„… trotzdem abgeben?“ counts what is open: 1 → „1 unbeantwortet — …“ (EN „1 unanswered — submit anyway?“), 3 → „3 …“, none → „Alles beantwortet — jetzt abgeben?“",
  confirmText(["q1", "q2"]).startsWith("1 unbeantwortet — trotzdem abgeben? Abgeben Weiter bearbeiten") && confirmText(["q1", "q2"], "english").startsWith("1 unanswered — submit anyway?")
  && confirmText([]).startsWith("3 unbeantwortet") && confirmText(["q1", "q2", "q4"]).startsWith("Alles beantwortet — jetzt abgeben?"), confirmText(["q1", "q2"]));
check("mockAnsweredIds: only the sitting's own items (an answer to an item gone from it is no answer here)",
  [...mockAnsweredIds({ items: MQ, attempts: [att("x", "q-gone", { state: "sealed" }), att("y", "q2", { state: "sealed" })] })].join() === "q2");
check("mockOpenCount: a chain's earlier step or a void answer is no answer; sealed ones are", mockOpenCount({ items: MQ, attempts: [att("x", "q2", { state: "sealed",
  next: { stepId: "s2", text: "", reference: "" } }), att("y", "q4", { state: "void" })] }, {}) === 3
  && mockOpenCount({ items: MQ, attempts: [att("x", "q2", { state: "sealed" }), att("y", "q4", { state: "sealed" })] }, {}) === 1);
const head = (progress: { i: number; n: number; again: number } | null, results: number, language = "german") => plain(html(h(ConceptRundeHeader, {
  language, onPause: noop, moduleShown: "M5", parts: ["Kurzfrage", "VL 2"], progress, results, resultsShown: false, onToggleResults: noop, report: null })));
check("the moved header: „+k nochmal“ from k = 1, „1 Ergebnis“ / „2 Ergebnisse“, English „+1 again“, „1 result“; neither without progress or results",
  head({ i: 2, n: 5, again: 0 }, 0) === "Pause M5 · Kurzfrage · VL 2 2 von 5" && head({ i: 2, n: 5, again: 1 }, 1) === "Pause M5 · Kurzfrage · VL 2 2 von 5 · +1 nochmal 1 Ergebnis"
  && head({ i: 3, n: 5, again: 2 }, 2).endsWith("3 von 5 · +2 nochmal 2 Ergebnisse") && head({ i: 2, n: 5, again: 1 }, 1, "english").endsWith("2 of 5 · +1 again 1 result")
  && head(null, 0) === "Pause M5 · Kurzfrage · VL 2", head({ i: 2, n: 5, again: 1 }, 1));

// §2 the result
console.log("§2 the result");
check("settled: „Ergebnis 66 %“, „Deine Prognose: 70 % · Ergebnis: 66 %“, „Du hast dich um 4 Punkte überschätzt.“, per format („—“ while open), the weak spots, „Zur Übersicht“",
  resultText({}) === "M5 · Probeklausur Ergebnis 66 % Deine Prognose: 70 % · Ergebnis: 66 % Du hast dich um 4 Punkte überschätzt. Nach Aufgabenformat Einfachwahl (SC) 100 % "
  + "Richtig/Falsch-Aussagen 50 % Kurze offene Fragen — Schwache Stellen — kommen ab morgen in deine Runden Varianz Standardabweichung Zur Übersicht", resultText({}));
check("d = 3 either way: „Punktgenau.“; d = 4 under: „Du hast dich um 4 Punkte unterschätzt.“", resultText({ score: 67 }).includes("Punktgenau.") && resultText({ score: 73 }).includes("Punktgenau.")
  && resultText({ score: 74 }).includes("Du hast dich um 4 Punkte unterschätzt.") && !resultText({ score: 74 }).includes("Punktgenau"));
check("forecastGap rounds the percentages shown: 70 vs 66.6 → exact 3, vs 65.4 → over 5; 20 vs 100 → under 80; equal → exact 0",
  JSON.stringify([forecastGap(70, 66.6), forecastGap(70, 65.4), forecastGap(20, 100), forecastGap(55, 55)])
  === '[{"kind":"exact","points":3},{"kind":"over","points":5},{"kind":"under","points":80},{"kind":"exact","points":0}]');
check("forecastGapText: „Punktgenau.“, one point singular („1 Punkt“ / \"1 point\"), the rest plural, in both languages",
  [forecastGapText({ kind: "exact", points: 2 }, true), forecastGapText({ kind: "over", points: 1 }, true), forecastGapText({ kind: "under", points: 1 }, false),
    forecastGapText({ kind: "under", points: 12 }, true), forecastGapText({ kind: "over", points: 9 }, false), forecastGapText({ kind: "exact", points: 0 }, false)].join(" | ")
  === "Punktgenau. | Du hast dich um 1 Punkt überschätzt. | You underestimated by 1 point. | Du hast dich um 12 Punkte unterschätzt. | You overestimated by 9 points. | Spot on.");
const prov = resultText({ provisional: true, openPending: 2, score: 58 });
check("provisional: „vorläufig — 2 Antworten in Bewertung“ (1: „1 Antwort …“), the forecast beside it but no verdict on it yet; no score yet: only that line",
  prov.startsWith("M5 · Probeklausur Ergebnis 58 % vorläufig — 2 Antworten in Bewertung Deine Prognose: 70 % · Ergebnis: 58 % Nach") && !/schätzt|Punktgenau/.test(prov)
  && resultText({ provisional: true, openPending: 1, score: 58 }).includes("1 Antwort in Bewertung")
  && resultText({ provisional: true, openPending: 3, score: null, byFormat: [], weak: [] }) === "M5 · Probeklausur vorläufig — 3 Antworten in Bewertung Zur Übersicht", prov);
const en = resultText({}, [], "english");
check("English: Result 66% · Your forecast: 70% · You overestimated by 4 points. · Single choice · Weak spots … · Back to overview; „provisional — 1 answer being graded“",
  ["Result 66%", "Your forecast: 70% · Result: 66%", "You overestimated by 4 points.", "By item format Single choice 100%", "Weak spots — in your rounds from tomorrow", "Back to overview"]
    .every((t) => en.includes(t)) && resultText({ provisional: true, openPending: 1 }, [], "english").includes("provisional — 1 answer being graded"), en);
const OLD = att("a4old", "q4", { state: "void", countsAs: "void", gradedBy: "deep", label: { moduleCode: "M5", family: "deep", concept: null } });
const NEW = att("a4", "q4", { gradedBy: "deep", deep: deepView(55), label: { moduleCode: "M5", family: "deep", concept: "Standardabweichung" } });
const QUICK = att("a2", "q2", { label: { moduleCode: "M5", family: "single_choice", concept: null } });
const AGAIN = att("a4b", "q4", { state: "pending", gradedBy: "deep", countsAs: "pending", queuePos: 2, label: { moduleCode: "M5", family: "deep", concept: null } });
check("written answers: the counted one per item (void — even a later one — and quick ones out) as ConceptDeepResult rows under „Tiefenfragen“ (their verdict word, D6); pending: „wird bewertet · Platz 2“",
  mockDeepAnswers({ items: MQ, attempts: [OLD, QUICK, NEW] }).map((a) => a.id).join() === "a4" && resultText({}, [OLD, QUICK, NEW]).includes("Tiefenfragen Standardabweichung Richtig Zur Übersicht")
  && mockDeepAnswers({ items: MQ, attempts: [NEW, { ...OLD, id: "a4late" }] }).map((a) => a.id).join() === "a4"
  && mockDeepAnswers({ items: MQ, attempts: [NEW, AGAIN] }).map((a) => a.id).join() === "a4b" && resultText({}, [NEW, AGAIN]).includes("Tiefenfragen Erklären wird bewertet · Platz 2"));
check("no written answer: no „Tiefenfragen“; no result at all: only the head and „Zur Übersicht“ (nothing invented)",
  !resultText({}, [QUICK]).includes("Tiefenfragen") && plain(html(h(ConceptMockResult, resultProps({ runde: sitting({ mockResult: null }) })))) === "M5 · Probeklausur Zur Übersicht");
const derived = html(h(ConceptMockResult, resultProps({ runde: sitting({ moduleCode: "S:statistik-ii" }) })));
check("a derived module code never shows: the head and the region read „Statistik II“ (concept-labels › moduleTag)",
  !derived.includes("S:statistik") && plain(derived).startsWith("Statistik II · Probeklausur") && derived.includes('aria-label="Ergebnis der Probeklausur Statistik II"'));

// §3 pressed
type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
const els = (n: ReactNode, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((c) => els(c as ReactNode, out));
  else if (isValidElement<P>(n)) { out.push(n); els(n.props.children, out); }
  return out;
};
const say = (n: ReactNode): string => Array.isArray(n) ? n.map((c) => say(c as ReactNode)).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : isValidElement<P>(n) && typeof n.type === "string" ? say(n.props.children) : "";
const btns = (t: ReactNode) => els(t).filter((e) => e.type === "button");
const btn = (t: ReactNode, text: string) => btns(t).find((b) => say(b.props.children).endsWith(text) || b.props["aria-label"] === text);
const press = async (e?: El) => { await act(async () => { (e?.props.onClick as (() => void) | undefined)?.(); }); };
const saveBtn = (readOnly: boolean) => btn(ConceptDeepItem({ item: MQ[2], idx: 0, sheet: {} as never, language: "german", readOnly, step: null, doneSteps: [],
  hasAnswer: true, onConfidence: noop, fieldRef: noop, unsureRef: noop, onSave: rec("save") }) as ReactNode, "Antwort speichern");
calls.length = 0;
(saveBtn(true)?.props.onClick as () => void)();
const busySaves = calls.length;
(saveBtn(false)?.props.onClick as () => void)();
check("„Antwort speichern“ while its answer is on its way (readOnly) takes no tap; otherwise it saves", busySaves === 0 && calls.join() === "save()", calls.join());
const key = (k: string, o: object = {}) => ({ key: k, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, defaultPrevented: false, preventDefault: noop, ...o });
/** A plain Enter on the screen's root, its target as given: did the root prevent it? */
const enterOn = (root: El | undefined, target: object) => {
  let prevented = false;
  (root?.props.onKeyDown as (e: unknown) => void)(key("Enter", { target, preventDefault: () => { prevented = true; } }));
  return prevented;
};
const target = (tagName: string, owns = false, editable = false) => ({ tagName, isContentEditable: editable, matches: (sel: string) => owns && sel === OWNS_ENTER_SELECTOR });
async function probe(view: () => ReactNode, body: (tree: () => ReactNode) => Promise<void>): Promise<void> {
  const doc = { nodeType: 9, activeElement: null, body: null, addEventListener: noop, removeEventListener: noop };
  const fake = { IS_REACT_ACT_ENVIRONMENT: true, document: doc, window: { setTimeout, clearTimeout, document: doc, addEventListener: noop, removeEventListener: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }), HTMLIFrameElement: class {}, event: undefined } };
  for (const [k, v] of Object.entries(fake)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  try {
    let last: ReactNode = null;
    const root = createRoot({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element);
    await act(async () => { root.render(h(() => { last = view(); return null; })); });
    await body(() => last);
    await act(async () => { root.unmount(); });
  } finally { for (const k of Object.keys(fake)) delete (globalThis as Record<string, unknown>)[k]; }
}

async function pressed(): Promise<void> {
  console.log("§3 pressed");
  await probe(() => ConceptMockPredict(predict()), async (tree) => {
    const value = () => els(tree()).find((e) => e.props.role === "spinbutton")?.props;
    const spinKey = (k: string, o: object = {}) => act(async () => { (value()?.onKeyDown as (e: unknown) => void)(key(k, o)); });
    calls.length = 0;
    await press(btn(tree(), "Los geht's"));
    const idle = calls.length === 0;
    await press(btn(tree(), "5 Prozentpunkte mehr"));
    const fifty = say(value()?.children as ReactNode) === "50\u202F%" && value()?.["aria-valuenow"] === 50 && btn(tree(), "Los geht's")?.props.disabled === false;
    await press(btn(tree(), "Los geht's"));
    check("no choice: „Los geht's“ sends nothing; „+“ → 50 %, then it sends onStart(50)", idle && fifty && calls.join() === "start(50)", calls.join());
    await spinKey("End");
    await press(btn(tree(), "5 Prozentpunkte mehr"));
    const top = value()?.["aria-valuenow"] === 100 && btn(tree(), "5 Prozentpunkte mehr")?.props["aria-disabled"] === true;
    await spinKey("Home");
    const zero = value()?.["aria-valuenow"] === 0 && btn(tree(), "5 Prozentpunkte weniger")?.props["aria-disabled"] === true;
    await spinKey("ArrowUp");
    await spinKey("ArrowRight");
    await spinKey("ArrowDown", { ctrlKey: true });
    calls.length = 0;
    await press(btn(tree(), "Zurück"));
    check("End → 100 % („+“ aria-disabled), Home → 0 % („−“ aria-disabled), ↑ → → 10 % (Ctrl+↓ is not his); „Zurück“ → onCancel",
      top && zero && value()?.["aria-valuenow"] === 10 && calls.join() === "cancel()", `${String(value()?.["aria-valuenow"])} ${calls.join()}`);
  });
  await probe(() => ConceptMockPredict(predict({ starting: true })), async (tree) => {
    await press(btn(tree(), "5 Prozentpunkte weniger"));
    const go = btn(tree(), "Los geht's");
    calls.length = 0;
    await press(go);
    const root = els(tree())[0];
    check("starting: „Los geht's“ busy, a second tap sends nothing; the root swallows a plain Enter on itself or the stepper, not on a button",
      go?.props["aria-busy"] === true && calls.length === 0 && enterOn(root, target("SECTION")) && enterOn(root, { tagName: "DIV", matches: () => false })
      && !enterOn(root, target("BUTTON", true)));
  });
  const A4 = att("a4", "q4", { gradedBy: "deep", deep: deepView(55), label: { moduleCode: "M5", family: "deep", concept: "Standardabweichung" } });
  for (const open of [true, false]) {
    await probe(() => ConceptMockResult(resultProps({ runde: sitting({ attempts: [A4] }), openResultId: open ? "a4" : null, trust: { kind: "appeal", itemId: "q4", attemptId: "a4" } })), async (tree) => {
      calls.length = 0;
      (els(tree()).find((e) => e.type === ConceptDeepResult)?.props.onToggle as () => void)();
      await press(btn(tree(), "Zur Übersicht"));
      const root = els(tree())[0];
      check(open ? "the result: an open answer closes (its appeal editor with it); „Zur Übersicht“ → onBack; Enter on the root swallowed, in a field not"
        : "…a closed one opens (the editor stays)", calls.join(" ") === (open ? "open(null) closeTrust() back()" : 'open("a4") back()')
        && (!open || (enterOn(root, target("SECTION")) && !enterOn(root, target("TEXTAREA")))), calls.join(" "));
    });
  }
}

// §4 the Enter swallow (both screens' root key)
console.log("§4 the Enter swallow");
const swallows = (t: unknown, o: object = {}) => {
  let prevented = false;
  const said = swallowStrayEnter(key("Enter", { target: t, preventDefault: () => { prevented = true; }, ...o }) as Parameters<typeof swallowStrayEnter>[0]);
  return said === prevented && prevented;
};
check("a plain Enter on the root or the spinbutton is prevented; not on a button, in an input, textarea, select or editable",
  swallows(target("SECTION")) && swallows(target("DIV")) && [target("BUTTON", true), target("A", true), target("INPUT"), target("TEXTAREA"), target("SELECT"), target("DIV", false, true)].every((t) => !swallows(t)));
check("…nor with a modifier, another key, or once prevented; a target without matches() owns nothing", [{ shiftKey: true }, { metaKey: true }, { ctrlKey: true }, { altKey: true },
  { key: "a" }, { key: " " }, { defaultPrevented: true }].every((o) => !swallows(target("SECTION"), o)) && swallows({ tagName: "SECTION" }));

// §5 text pins on the eight files
console.log("§5 text pins");
const FILES = ["ConceptMock", "ConceptMockSitting", "ConceptImageTap", "ConceptRundeHeader", "ConceptRunde", "ConceptRundeRail", "ConceptRundeBar", "ConceptDeepItem"];
const text = (f: string) => readFileSync(new URL(`../src/components/concepts/${f}.tsx`, import.meta.url), "utf8");
const squash = (t: string) => t.replace(/\s+/g, " ");
const has = (f: string, block: string) => squash(text(f)).includes(squash(block));
check("props only: no fetch, no document/window or keydown listener in the eight; none at all in the four new", FILES.every((f) => !/\bfetch\(/.test(text(f))
  && !/(?:document|window)\.addEventListener|addEventListener\(\s*["']keydown/.test(text(f))) && FILES.slice(0, 4).every((f) => !text(f).includes("addEventListener")));
const px = (c: string) => { const m = /^(?:[\w-]+:)*(?:min-w|w|basis)-(?:\[(\d+(?:\.\d+)?)(px|rem)\]|(\d+(?:\.\d+)?))$/.exec(c); return !m ? 0 : m[3] ? +m[3] * 4 : +m[1] * (m[2] === "rem" ? 16 : 1); };
const wide = FILES.flatMap((f) => (text(f).match(/[\w:[\].-]+/g) ?? []).filter((c) => px(c) > 343).map((c) => `${f}: ${c}`));
check("no width class over 343 px (the probe: sm:w-[344px] 344, min-w-[6.5rem] 104, basis-56 224)", wide.length === 0 && px("sm:w-[344px]") === 344 && px("min-w-[6.5rem]") === 104
  && px("basis-56") === 224, wide.join());
check("\"use client\" first; the new views import no hook, the rest only the sheet's type", FILES.every((f) => text(f).startsWith('"use client";\n'))
  && FILES.slice(0, 4).every((f) => !text(f).includes("@/hooks/")) && FILES.every((f) => (text(f).match(/^import .*"@\/hooks\/.*$/gm) ?? []).every((l) => l.startsWith("import type"))));
check("the sitting row and its confirm row hold no effect, timer or interval: at zero they ask, they never submit by themselves",
  !/\buse(?:Layout)?Effect\b|setTimeout|setInterval/.test(text("ConceptMockSitting")));
// (A byte limit on these files stood here until 2026-11-30 — 27,000 / 28,000 B from the split, 40,000 B since 2026-11-28. File size is the
// size guard's (`scripts/size-ratchet.ts › CAP_CODE`), which warns and never fails a suite: a pin here made the cap a wall for the deploy.)
check("both mock screens: a focusable region root (data-runde-root) that takes the focus on mount and swallows a stray Enter",
  has("ConceptMock", "useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);") && squash(text("ConceptMock")).split('data-runde-root="" role="region"').length === 3
  && squash(text("ConceptMock")).split("onKeyDown={(e) => { swallowStrayEnter(e); }}").length === 3);
check("ConceptRunde: the sitting only with runde.mode \"mock\" and `mock`; „… trotzdem abgeben?“ takes the focus; the deep save sends confidence null",
  has("ConceptRunde", 'const sitting = runde?.mode === "mock" && mock ? mock : null;') && has("ConceptRunde", `if (phase === "confirmSubmit") {
      // a mock's „… trotzdem abgeben?“ is read out, in view (inside the root: Enter stays swallowed)
      const ask = root.querySelector<HTMLElement>("[data-mock-confirm]");`)
  && has("ConceptRunde", "controls.submit({ itemId: item.id, ...(step ? { stepId: step.key } : {}), confidence: null, guessed: false, dontKnow: false });")
  && has("ConceptRunde", "onSave={sitting ? saveDeep : undefined}"));
// [VIS13-3, the visual check of 2026-10-13] a sitting may be left and resumed: book §6.4 pauses a Runde from any phase but checking,
// §6.5 keeps only Escape from leaving a mock — „Pause“ stays in its header („Probeklausur fortsetzen“ brings it back: -6, -7)
check("[VIS13-3] a sitting keeps „Pause“, the Runde's own (the server keeps the sitting, its timer runs on); counter-case: Escape is not taken",
  has("ConceptRunde", "onPause={() => controls.pause()}") && plain(html(h(ConceptRundeHeader, { language: "german", onPause: noop, moduleShown: "M5", parts: ["Probeklausur"],
    progress: { i: 2, n: 4, again: 0 }, results: 0, resultsShown: false, onToggleResults: noop, report: null }))).startsWith("Pause M5 · Probeklausur 2 von 4")
  && squash(readFileSync(new URL("../src/hooks/useConceptDesk.ts", import.meta.url), "utf8")).includes('if (rundeState.runde?.mode === "mock") return false;'));

pressed().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (the mock's forecast and result, the Enter swallow, pins): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
