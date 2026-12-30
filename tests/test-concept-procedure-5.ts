// @suite conceptprocedure
// The calculation in the Runde (P14 slot R; book §6.4 „numeric“, §5.3.1): renderers, confidence submit, working area, keys, verdict, the
// hook; statistics fixtures. Pins: src/components/concepts/ConceptQuickItem.tsx › ConceptQuickItem.
import { readFileSync } from "node:fs";
import { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptQuickItem, numberFieldEnter, type ConceptQuickItemProps } from "../src/components/concepts/ConceptQuickItem";
import { ConceptRunde, type ConceptRundeProps } from "../src/components/concepts/ConceptRunde";
import { ConceptRundeBar } from "../src/components/concepts/ConceptRundeBar";
import { ConceptVerdict } from "../src/components/concepts/ConceptVerdict";
import { ConceptWorkArea } from "../src/components/concepts/ConceptWorkArea";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { keyAction, type KeyContext, type KeyInput } from "../src/lib/concepts/runde-keys";
import { INITIAL_RUNDE_STATE, answerOf, hasQuickAnswer, rundeReducer, type RundeControls, type RundeDraft, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, RundeView, SourceRef, VerdictView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
/** Server markup, attribute names lower-cased (React 19 keeps readOnly, maxLength, enterKeyHint camelCased). */
const html = (n: ReactElement) => renderToStaticMarkup(n).replace(/ ([A-Za-z][A-Za-z-]*)=/g, (_, a: string) => ` ${a.toLowerCase()}=`);
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const inputs = (s: string) => s.match(/<input\b[^>]*>/g) ?? [];
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`); };
const said = () => { const s = calls.join(" "); calls.length = 0; return s; };
/** The same value under each of the space-separated keys (a fresh one per key). */
const keyed = (keys: string, v: () => unknown) => Object.fromEntries(keys.split(" ").map((k) => [k, v()]));
type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
/** Every element of a tree, components kept as elements (never called). */
const els = (n: ReactNode, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((c) => els(c as ReactNode, out));
  else if (isValidElement<El["props"]>(n)) { out.push(n); els(n.props.children, out); }
  return out;
};

// §0 fixtures — M5 Statistik II: x̄ = 52, s = 10, n = 25 against μ0 = 48
const noop = () => {};
const NOW = "2026-11-10T09:00:00.000Z";
const STEPS = [["s1", "Standardfehler", "SE = 2,00 Punkte"], ["s2", "Prüfgröße", "t = 2,00"], ["s3", "Freiheitsgrade", "df = 24"]];
const steps = (blank: number) => STEPS.map(([id, t, shown], i) => ({ id, text: t, shown: i < 3 - blank ? shown : null, blank: i >= 3 - blank }));
const ASK = "Was bedeutet das Ergebnis? Ein Satz.";
const item = (id: string, procedure: RundeItemView["procedure"], o: Partial<RundeItemView> = {}) => ({
  id, family: "procedure", ...keyed("integrationForm labelKey headerConcept depth kind criterion", () => null), ...keyed("intake examFormat refresh", () => false), answerMode: "numeric",
  gradedBy: "code", confidenceMode: "none", moduleCode: "M5", moduleName: "Statistik II", headerLecture: "", estSeconds: 180, text: "x̄ = 52, s = 10, n = 25. Weicht μ von 48 ab?", procedure, ...o,
}) as RundeItemView;
const DF = { key: "s3.1", label: "df", unit: null, step: 3 };
const WORKED = item("pw", { stage: "worked", steps: steps(0), fields: [], table: null, selfExplain: "Warum durch SE? Ein Satz." });
const FADED1 = item("pf1", { stage: "faded", steps: steps(1), fields: [DF], table: null, selfExplain: null, interpretation: ASK });
const FADED2 = item("pf2", { stage: "faded", steps: steps(2), fields: [{ key: "s2.1", label: "t", unit: null, step: 2 }, DF], table: null, selfExplain: null, interpretation: null });
const FULL = item("pu", { stage: "full", steps: [], fields: [{ key: "f.1", label: "t", unit: null, step: null }, { key: "f.2", label: "SE", unit: "Punkte", step: null }],
  table: [["Person", "Punkte"], ["1", "48"], ["2", "56"]], selfExplain: null, interpretation: ASK }, { confidenceMode: "three" });
const LINE = item("rc", undefined, { family: "reverse_cue", answerMode: "line", confidenceMode: "guess_flag", text: "Wie heißt der mittlere Wert einer geordneten Reihe?" });
const PASTE = () => {}, REF = () => {};
const qp = (it: RundeItemView, o: Partial<ConceptQuickItemProps> = {}): ConceptQuickItemProps =>
  ({ item: it, draft: {}, onDraft: noop, language: "german", readOnly: false, blockPaste: PASTE, fieldRef: REF, reasonRef: noop, ...o });
const quick = (it: RundeItemView, o: Partial<ConceptQuickItemProps> = {}) => html(h(ConceptQuickItem, qp(it, o)));
const fieldsOf = (it: RundeItemView, o: Partial<ConceptQuickItemProps> = {}) => els(ConceptQuickItem(qp(it, o)) as ReactNode).filter((e) => e.type === "input");

// §1 the renderers
console.log("§1 renderers");
const w = quick(WORKED, { draft: { reason: "Weil" } }), f1 = quick(FADED1), f2 = quick(FADED2), fu = quick(FULL);
const shown = (n: number) => STEPS.slice(0, n).map(([, t, s], i) => `Schritt ${i + 1} ${t} ${s}`).join(" ");
check("worked: steps with results, the self-explanation line", text(w).includes(`48 ab? ${shown(3)} Warum durch SE? Ein Satz.`)
  && inputs(w).length === 1 && ['placeholder="Ein Satz."', 'maxlength="400"', 'value="Weil"'].every((a) => inputs(w)[0]?.includes(a)));
check("faded:1: the blank step's field under it, the interpretation",
  text(f1).includes(`${shown(2)} Schritt 3 Freiheitsgrade df = ${ASK}`) && !text(f1).includes("df = 24") && inputs(f1).length === 2
  && /placeholder="Zahl".*maxlength="40"|maxlength="40".*placeholder="Zahl"/.test(inputs(f1)[0] ?? "") && !!inputs(f1)[1]?.includes('placeholder="Ein Satz."'));
check("faded:2: two blank steps, a field under each, no line",
  text(f2).includes(`${shown(1)} Schritt 2 Prüfgröße t = Schritt 3 Freiheitsgrade df =`) && inputs(f2).length === 2 && !/Ein Satz|Ergebnisse/.test(text(f2)));
check("full: the table, FINAL fields with units, the interpretation",
  !text(fu).includes("Schritt") && text(fu).includes(`48 ab? Person Punkte 1 48 2 56 Deine Ergebnisse t = SE = Punkte ${ASK}`) && inputs(fu).length === 3
  && /<div class="quiz-guard overflow-x-auto"><table class="[^"]*\btnum\b/.test(fu) && (fu.match(/<th scope="col"/g) ?? []).length === 2 && (fu.match(/<td /g) ?? []).length === 4);
const fuEn = quick(FULL, { language: "english" }), wEn = quick(WORKED, { language: "english" });
check("English", text(wEn).includes("Step 1 Standardfehler") && text(fuEn).includes("Your results t = SE = Punkte")
  && fuEn.includes('placeholder="Number"') && wEn.includes('placeholder="One sentence."'));
check("no procedure: no field", !inputs(quick(item("px", undefined))).length);
const all = [w, f1, f2, fu].flatMap(inputs), locked = [...inputs(quick(FADED2, { readOnly: true })), ...inputs(quick(FULL, { readOnly: true }))];
check("field attributes (no inputmode: iOS has no minus)", all.length === 8 && all.every((i) =>
  ['type="text"', 'autocomplete="off"', 'autocorrect="off"', 'autocapitalize="off"', 'spellcheck="false"', 'aria-describedby="concept-stem-p', 'data-number-field=""']
    .every((a) => i.includes(a)) && !/inputmode|\sdisabled|readonly/i.test(i)));
check("checking: readOnly, never disabled", locked.length === 5 && locked.every((i) => i.includes('readonly=""') && !/\sdisabled/.test(i)));
check("paste/drop blocked, own Enter, fieldRef on the first", [WORKED, FADED1, FADED2, FULL].every((it) => {
  const f = fieldsOf(it);
  return f.length > 0 && f[0].props.ref === REF && f.slice(1).every((e) => !e.props.ref) && f.every((e) => e.props.onPaste === PASTE && e.props.onDrop === PASTE && e.props.onKeyDown === numberFieldEnter);
}));
const type = (o: Partial<ConceptQuickItemProps>, i: number, value: string) => (fieldsOf(FADED2, { onDraft: rec("draft"), ...o })[i].props.onChange as (e: unknown) => void)({ target: { value } });
type({ draft: { fields: { "s2.1": "2,00" }, reason: "x" } }, 1, "24");
type({ readOnly: true }, 0, "9");
check("typing sets only its key; readOnly sends nothing", said() === 'draft({"fields":{"s2.1":"2,00","s3.1":"24"},"reason":"x"})');
const hints = (it: RundeItemView, draft: RundeDraft) => fieldsOf(it, { draft }).map((e) => e.props.enterKeyHint).join();
const FILLED = { "f.1": "2", "f.2": "2" };
check("enterKeyHint next / send", hints(FADED2, { fields: { "s2.1": "2" } }) === "next,send" && hints(FULL, { fields: FILLED }) === "next,next,send"
  && hints(FULL, { fields: FILLED, reason: "kein Effekt" }) === "send,send,send");
const levels = (o: Partial<ConceptQuickItemProps>) => html(h(ConceptQuickItem, qp(FULL, { onConfidence: noop, ...o }))).match(/<button\b[^>]*data-level=[^>]*>/g) ?? [];
const FU_DRAFT = { fields: { "f.1": "2,00", "f.2": "2,00" }, reason: "Kein Effekt." };
check("full: the confidence group as its submit",
  text(quick(FULL, { onConfidence: noop })).includes(`${ASK} Abgeben — wie sicher bist du? 1 geraten 2 unsicher 3 sicher`) && levels({}).length === 3
  && levels({}).every((b) => / disabled=""/.test(b)) && levels({ draft: FU_DRAFT }).every((b) => !/ disabled=""/.test(b))
  && levels({ draft: FU_DRAFT, readOnly: true }).every((b) => b.includes('aria-disabled="true"') && !/ disabled=""/.test(b)));
check("…none without onConfidence, none on faded", !quick(FULL).includes("data-confidence") && !quick(FADED2, { onConfidence: noop }).includes("data-confidence"));

// §2 answers
console.log("§2 answers");
check("answerOf: fields trimmed, the line as reason", JSON.stringify(answerOf(FADED2, { fields: { "s2.1": " 2,00 ", "s3.1": " " }, reason: " Kein Effekt. " }))
  === JSON.stringify({ itemId: "pf2", confidence: null, guessed: false, dontKnow: false, fields: { "s2.1": "2,00" }, reason: "Kein Effekt." }));
check("hasQuickAnswer: a number or a sentence", hasQuickAnswer(FADED2, { fields: { "s3.1": "24" } }) && hasQuickAnswer(WORKED, { reason: "SE streut." })
  && !hasQuickAnswer(FADED2, { fields: { "s2.1": " " } }) && !hasQuickAnswer(WORKED, { reason: " " }) && !hasQuickAnswer(FULL, {}));

// §3 the root's keys
console.log("§3 keyAction");
const key = (k: string, o: Partial<KeyInput>) => ({ key: k, code: k, ...keyed("metaKey ctrlKey altKey shiftKey defaultPrevented composing inText ownsEnter inForm", () => false), ...o }) as KeyInput;
const ctx = (o: Partial<KeyContext>) =>
  ({ phase: "answering", answerMode: "numeric", confidenceMode: "none", optionCount: 0, ...keyed("confidenceFocused hasAnswer armed verdictChosen", () => false), ...o }) as KeyContext;
const ka = (e: Partial<KeyInput>, c: Partial<KeyContext>, k = "Enter") => keyAction(key(k, e), ctx(c))?.action ?? null;
const NUM = { inText: true, numberField: true }, THREE = { confidenceMode: "three" } as const, YES = { hasAnswer: true };
check("field Enter: check, else arm / dontKnow", ka(NUM, YES) === "check" && ka(NUM, {}) === "arm" && ka(NUM, { armed: true }) === "dontKnow");
check("…three: focusConfidence, else arm / dontKnow", ka(NUM, { ...THREE, ...YES }) === "focusConfidence" && ka(NUM, THREE) === "arm" && ka(NUM, { ...THREE, armed: true }) === "dontKnow");
check("⌘/Ctrl+Enter: three → focusConfidence, else check", ka({ ...NUM, metaKey: true }, THREE) === "focusConfidence"
  && ka({ inText: true, ctrlKey: true }, THREE) === "focusConfidence" && ka({ inText: true, metaKey: true }, {}) === "check" && ka({ inText: true, ctrlKey: true }, { confidenceMode: "guess_flag" }) === "check");
check("the working area keeps its newline", [{}, YES, THREE, { ...THREE, ...YES, armed: true }].every((c) => ka({ inText: true }, c) === null));
check("locked: swallow; Shift, composing, taken: none", ka({ numberField: true }, { phase: "checking", ...YES }) === "swallow"
  && [{ shiftKey: true }, { composing: true }, { defaultPrevented: true }].every((o) => ka({ ...NUM, ...o }, YES) === null));
check("line, sentence, lines ignore numberField", ka(NUM, { answerMode: "line", ...YES }) === "check" && ka(NUM, { answerMode: "line" }) === "arm"
  && ka(NUM, { answerMode: "sentence", ...YES }) === null && ka(NUM, { answerMode: "sentence" }) === "arm" && ka(NUM, { answerMode: "lines", ...YES }) === null);

// §4 a filled field's Enter goes to the first empty one (its own handler on fake elements)
console.log("§4 numberFieldEnter");
const form = (values: string[], o: { readOnly?: boolean; noForm?: boolean } = {}) => {
  const box = { querySelectorAll: (s: string) => (s === "input[data-number-field]" ? fields : []) };
  const fields = values.map((value) => ({ value, readOnly: !!o.readOnly, focused: false, closest: (s: string) => (s === "[data-number-form]" && !o.noForm ? box : null),
    focus() { this.focused = true; } }));
  return fields;
};
type Press = { key?: string; shiftKey?: boolean; metaKey?: boolean; isComposing?: boolean; keyCode?: number; defaultPrevented?: boolean };
const press = (el: object, o: Press = {}) => {
  let taken = false;
  numberFieldEnter({ key: "Enter", ...o, nativeEvent: { isComposing: o.isComposing, keyCode: o.keyCode ?? 13 }, currentTarget: el, preventDefault: () => { taken = true; } } as never);
  return taken;
};
const at = (f: { focused: boolean }[]) => f.findIndex((x) => x.focused);
const a1 = form(["2,00", "", ""]), a2 = form(["", "24", "kein Effekt"]), a3 = form(["2,00", "24", "x"]), a4 = form(["", "", ""]);
check("filled: the first empty field takes the focus", press(a1[0]) && at(a1) === 1 && press(a2[2]) && at(a2) === 0);
check("…all filled or itself empty: the root decides", !press(a3[1]) && at(a3) < 0 && !press(a4[1]) && at(a4) < 0);
const kept = [{ shiftKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }, { key: "Tab" }].map((o: Press) => { const f = form(["2,00", ""]); return !press(f[0], o) && at(f) < 0; });
check("counter-cases: modifiers, IME, taken, readOnly, no form",
  kept.every(Boolean) && [{ readOnly: true }, { noForm: true }].every((o) => { const f = form(["2,00", ""], o); return !press(f[0]) && at(f) < 0; }), kept);

// §5 the Runde: the working area, the confidence submit, the root's keys, „Prüfen“
console.log("§5 ConceptRunde");
const sheet = (o: Record<string, unknown> = {}) => ({
  ...keyed("individualAnswers answerSketches openScribbles symbolBarOpenByTask", () => ({})), ...keyed("answerElsRef lastAnswerTaskRef revertGuardRef lastChemFixRef",
    () => ({ current: null })), ...keyed("setIndividualAnswers setAnswerSketches setOpenScribbles insertIntoAnswer chooseSymbolCategory setSymbolOpenForTask "
    + "blockAnswerPaste rememberFormula", () => noop), ...keyed("scribbleEnabled symbolBarDefaultOpen chemEnabled", () => false),
  interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chemRecents: [], ...o,
}) as unknown as ConceptDeskBundle["sheet"];
const runde = (items: RundeItemView[], o: Partial<RundeView> = {}) => ({ id: "r1", key: "M5|2026-11-10|1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: NOW,
  startedAt: NOW, ...keyed("endsAt predicted summary mockResult", () => null), items, queue: items.map((i) => i.id), attempts: [], pending: 0, gradingDelayed: false, ...o }) as RundeView;
const MOCKED = { mode: "mock", endsAt: "2026-11-10T10:30:00.000Z", predicted: 60 } as const;
const run = (s: RundeState, ...events: RundeEvent[]) => events.reduce(rundeReducer, s);
const start = (r: RundeView) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });
const controls = new Proxy({}, { get: (_, k) => (k === "submit" ? rec("submit") : k === "armDontKnow" ? rec("arm") : k === "confirmImage" ? null : noop) }) as RundeControls;
const MOCK = { remainingMs: 600_000, submitting: false, onConfirmSubmit: noop, onCancelSubmit: noop, onSubmit: noop };
const props = (state: RundeState, drafts: Record<string, RundeDraft> = {}, o: Partial<ConceptRundeProps> = {}): ConceptRundeProps =>
  ({ state, controls, drafts, sheet: sheet(), language: "german", openResultId: null, ...o });
const page = (p: ConceptRundeProps) => html(h(ConceptRunde, p));
const MFULL = { ...FULL, confidenceMode: "none" as const, examFormat: true };
const sFull = start(runde([FULL])), sFaded = start(runde([FADED2])), sMock = start(runde([MFULL], MOCKED));
const WA = "Nebenrechnung"; // the title alone (VIS14-5: -14); the placeholder says it is not graded
const graded = (it: RundeItemView, o: Partial<AttemptView> = {}) => ({ id: `a-${it.id}`, itemId: it.id, rundeId: "r1", state: "graded", gradedBy: "code", countsAs: "correct",
  ...keyed("confidence verdict micro deep appeal retry followUp next queuePos gradedAt", () => null), ...keyed("regradable guessed dontKnow appealAllowed seen", () => false),
  confidentError: "no", label: { moduleCode: "M5", family: it.family, concept: null }, ...o }) as AttemptView;
const vw = (o: Partial<VerdictView>): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const pFaded = page(props(sFaded)), sVerdict = run(sFaded, { type: "submit" }, { type: "answered", res: { attempt: graded(FADED2, { verdict: vw({}) }), queue: [], appended: [] } });
check("working area under faded, full, mock; not worked or verdict",
  [pFaded, page(props(sFull)), page(props(sMock, {}, { mock: MOCK }))].every((p) => text(p).includes(WA)) && pFaded.includes('placeholder="Dein Rechenweg (wird nicht bewertet)"')
  && pFaded.includes('class="card-surface-elevated p-6 md:p-8 relative mt-4"') && !text(page(props(start(runde([WORKED]))))).includes(WA)
  && sVerdict.phase === "verdict" && !text(page(props(sVerdict))).includes(WA));
const area = (o: Record<string, unknown>, language = "german") => html(h(ConceptWorkArea, { item: FULL, idx: 2, sheet: sheet(o), language }));
check("ConceptWorkArea: number, no R console, EN", text(area({})).startsWith(`03 ${WA} `) && !area({}).includes("R-Konsole")
  && text(area({}, "english")).startsWith("03 Scratch work ") && area({}, "english").includes('placeholder="Your working (not graded)"'));

/** A key's target (HTMLElement is Object in the probe): a number field, the working area, a confidence button. */
const fakeEl = (tagName: string, marks: string[] = []) => ({ tagName, readOnly: false, closest: (s: string) => (marks.includes(s) ? {} : null), matches: () => false, hasAttribute: () => false });
/** react-dom/client on a fake container: the view is called inside it (hooks run), its tree kept, nothing mounted. */
async function probe(view: () => ReactNode, body: (tree: () => ReactNode) => Promise<void>): Promise<void> {
  const doc = { nodeType: 9, activeElement: null, body: null, addEventListener: noop, removeEventListener: noop };
  const fake = { IS_REACT_ACT_ENVIRONMENT: true, document: doc, HTMLElement: Object, window: { setTimeout, clearTimeout, document: doc, addEventListener: noop,
    removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }), HTMLIFrameElement: class {}, event: undefined } };
  for (const [k, v] of Object.entries(fake)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  try {
    let last: ReactNode = null;
    const root = createRoot({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener: noop, removeEventListener: noop } as unknown as Element);
    await act(async () => { root.render(h(() => { last = view(); return null; })); });
    await body(() => last);
    await act(async () => { root.unmount(); });
  } finally { for (const k of Object.keys(fake)) delete (globalThis as Record<string, unknown>)[k]; }
}
const keyDown = (target: object, k: string) => ({ key: k, code: k, defaultPrevented: false, target, nativeEvent: {}, preventDefault() { this.defaultPrevented = true; } });
const view = (t: () => ReactNode, type: unknown) => els(t()).find((e) => e.type === type)?.props as Record<string, unknown> & Partial<ConceptQuickItemProps>;
const down = (t: () => ReactNode, e: ReturnType<typeof keyDown>) => (els(t())[0].props.onKeyDown as (e: unknown) => void)(e);
const sent = (it: RundeItemView, d: RundeDraft, confidence?: string) => `submit(${JSON.stringify({ ...answerOf(it, d), ...(confidence ? { confidence } : {}) })})`;

async function rundeProbes(): Promise<void> {
  const NUMBER = fakeEl("INPUT", ["[data-number-field]"]), WORK = fakeEl("TEXTAREA"), SURE = fakeEl("BUTTON", ["[data-confidence]"]);
  await probe(() => ConceptRunde(props(sFull, { pu: FU_DRAFT })), async (t) => {
    said();
    view(t, ConceptQuickItem)?.onConfidence?.("sure");
    const tapped = said(), e = keyDown(SURE, "3");
    down(t, e);
    check("study full: confidence submits with sure; no Prüfen", tapped === sent(FULL, FU_DRAFT, "sure")
      && said() === tapped && e.defaultPrevented && view(t, ConceptRundeBar).showCheck === false && !!view(t, ConceptQuickItem).unsureRef, tapped);
  });
  await probe(() => ConceptRunde(props(sFull)), async (t) => { said(); view(t, ConceptQuickItem).onConfidence?.("sure"); check("…without an answer nothing is sent", said() === ""); });
  const FA = { fields: { "s2.1": "2,00", "s3.1": "24" } };
  await probe(() => ConceptRunde(props(sFaded, { pf2: FA })), async (t) => {
    const inField = keyDown(NUMBER, "Enter"), inWork = keyDown(WORK, "Enter");
    said();
    down(t, inField);
    const checked = said();
    down(t, inWork);
    check("faded: field Enter checks, working area newline",
      checked === sent(FADED2, FA) && inField.defaultPrevented && said() === "" && !inWork.defaultPrevented && !view(t, ConceptQuickItem).onConfidence
      && view(t, ConceptRundeBar).showCheck === true, checked);
  });
  await probe(() => ConceptRunde(props(sMock, { pu: FU_DRAFT }, { mock: MOCK })), async (t) => {
    const bar = view(t, ConceptRundeBar);
    said();
    (bar.onCheck as () => void)();
    check("mock full: Speichern, confidence null", bar.checkLabel === "Speichern" && bar.showCheck === true && !view(t, ConceptQuickItem).onConfidence
      && said() === sent(MFULL, FU_DRAFT));
  });
}

// §6 useConceptRunde: an accepted calculation's answer clears its working area — a mock's never (he may go back to it)
console.log("§6 useConceptRunde");
const squash = (t: string) => t.replace(/\s+/g, " ");
const hook = squash(readFileSync(new URL("../src/hooks/useConceptRunde.ts", import.meta.url), "utf8"));
const tail = hook.slice(hook.indexOf('if (s.runde.mode === "mock") return true;'));
check("accept clears sheet, chain and numeric maps after the mock's return", hook.split('if (s.runde.mode === "mock") return true;').length === 2
  && tail.includes('if (["sheet", "chain", "numeric"].includes(item.answerMode)) clearConceptAnswers([item.id]); return true; }, [individualAnswers,'));

// §7 the verdict
console.log("§7 ConceptVerdict");
const verdict = (it: RundeItemView, a: AttemptView, language = "german") =>
  text(html(h(ConceptVerdict, { item: it, attempt: a, reported: false, language, actions: controls, trust: null, onNext: noop })));
// [owner, 2026-10-23] D6: a calculation's reveal quotes its Musterlösung („Musterlösung S. n“, no link), never a field table
const SH = (anchor: string, page: number | null): SourceRef => ({ lectureId: "", lectureNo: 0, lectureTitle: "", moduleCode: "M5", sourceId: null, page, anchor, anchorKind: "text", sheet: true });
const SLIDE: SourceRef = { ...SH("Der t-Test vergleicht zwei Mittelwerte.", 7), lectureId: "l1", lectureNo: 4, lectureTitle: "t-Tests", sourceId: "s1", sheet: undefined };
const KEYS = [SH("t = 4/2", 3), SH("df = 25 − 1", 3)], Q = "„t = 4/2“ Musterlösung S. 3", DIFF = "Musterlösung sagt etwas anderes";
const v = (it: RundeItemView, o: Partial<VerdictView>, a: Partial<AttemptView> = {}, language = "german") => verdict(it, graded(it, { countsAs: "miss", verdict: vw(o), ...a }), language);
const vPart = v(FADED2, { result: "partial", sources: KEYS });
check("partial: „Teilweise richtig“ over the Musterlösung's lines — no rows, count or slide; a page unknown „Musterlösung“; EN",
  vPart.startsWith(`Teilweise richtig ${Q} „df = 25 − 1“ Musterlösung S. 3 ${DIFF}`) && !/Gesucht|von 2|Folie|= 24/.test(vPart)
  && v(FULL, { result: "wrong", sources: [SH("p = 0,057", null)] }).startsWith(`Nicht ganz „p = 0,057“ Musterlösung ${DIFF}`)
  && v(FADED2, { result: "partial", sources: KEYS }, {}, "english").startsWith("Partly correct “t = 4/2” Model solution p. 3"), vPart);
check("right: „Richtig“, the same lines; „Weiß ich nicht“: „So steht es in der Musterlösung:“ (EN); nothing to quote: „Notiert — …“",
  v(FADED2, { sources: KEYS }, { countsAs: "correct" }).startsWith(`Richtig ${Q}`) && v(FADED2, { result: "dont_know", sources: KEYS }, { dontKnow: true }).startsWith(`So steht es in der Musterlösung: ${Q}`)
  && v(FADED2, { result: "dont_know", sources: KEYS }, { dontKnow: true }, "english").startsWith("Here's what the model solution says:")
  && v(FADED2, { result: "dont_know" }, { dontKnow: true }).startsWith("Notiert — die Musterlösung hat dazu keinen Satz."));
check("counter-case: a quick item, and a worked line from the „when“ fact, keep the slide", v(LINE, { result: "dont_know", sources: [SLIDE] }, { dontKnow: true })
  .startsWith("So steht es auf der Folie: „Der t-Test vergleicht zwei Mittelwerte.“ Folie 7") && v(WORKED, { result: "wrong", sources: [SLIDE] }).includes("Folie sagt etwas anderes"));
const waiting = { state: "pending", countsAs: "pending", gradedBy: "micro" } as const;
check("pending worked or interpretation: the Musterlösung, „Wird bewertet …“ beside its label — no „Erklärung abgegeben“, no code verdict; EN",
  v(WORKED, { result: "dont_know", sources: [SH("Bei gleichen Varianzen wird gepoolt.", null)] }, waiting).startsWith("So steht es in der Musterlösung: Wird bewertet … „Bei gleichen Varianzen wird gepoolt.“ Musterlösung Frage melden")
  && !/Richtig|Deutung|Erklärung/.test(v(FADED1, { result: "dont_know", sources: KEYS }, waiting)) && v(FADED1, { result: "dont_know", sources: KEYS }, waiting, "english").includes("Being graded …"));

// §8 text pins
console.log("§8 text pins");
const src = (f: string) => readFileSync(new URL(`../src/components/concepts/${f}.tsx`, import.meta.url), "utf8");
const VIEWS = ["ConceptQuickItem", "ConceptWorkArea", "ConceptVerdict"];
check("use client, no inputMode/fetch/listener/hook", VIEWS.every((f) => src(f).startsWith('"use client";\n')
  && !/inputMode|\bfetch\(|addEventListener/.test(src(f)) && (src(f).match(/^import .*"@\/hooks\/.*$/gm) ?? []).every((l) => l.startsWith("import type")))
  && VIEWS.slice(0, 2).every((f) => !/\buse[A-Z]\w*\(/.test(src(f))));
check("nothing wider than 343 px", VIEWS.every((f) => !/\b(?:min-w|w|basis)-\[/.test(src(f)) && (src(f).match(/\b(?:min-w|w|basis)-\d+\b/g) ?? []).every((c) => +c.replace(/\D+/, "") * 4 <= 343)));

void (async () => {
  await rundeProbes();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (the calculation in the Runde): all checks passed");
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
