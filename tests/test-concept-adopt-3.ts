// @suite conceptadopt
// Konzept-Lernen team engine P11 — a twin's draft key and its served view (book §5.6): runde-sync › draftKeysOf, serveItemView's
// legacyQuestionId, useConceptAnswers' alias and useConceptRunde's restore. Pure: no database, no model, no wall clock.
/*
 * A twin is the ladder question to him: the draft the ladder desk kept under `srs-cq-draft-<questionId>` fills the
 * twin's sheet, his typing there stays that draft (a flip back finds it), the accepted answer clears it; every other
 * item under its own id (with its Runde since bug sweep #36), and the ladder desk itself, store exactly as at a190c7e.
 *   §1 draftKeysOf: item id → legacyQuestionId, twins only.  §2 serveItemView: a twin carries legacyQuestionId,
 *   every other view JSON-identical to before P11.  §3 useConceptAnswers with keys: restore, autosave, emptying,
 *   clear, the alias forgotten.  §4 without keys (the ladder desk): its storage log as at a190c7e.  §5 useConceptRunde
 *   → useConceptAnswers as useConceptDesk wires them: a started Runde's twin holds the ladder draft, the accepted
 *   answer sends it and clears the ladder key.
 * The hooks run in react-dom/client on a minimal fake DOM (a root rendering nothing) under React's act, with a
 * recording localStorage and manual window timers, so their effects run. Statistics content only.
 */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { useConceptAnswers, type UseConceptAnswersResult } from "../src/hooks/useConceptAnswers";
import type { UseConceptDeskParams } from "../src/hooks/useConceptDesk";
import { useConceptRunde, type UseConceptRundeResult } from "../src/hooks/useConceptRunde";
import type { ItemSecret, ItemTargets } from "../src/lib/concepts/concept-item-types";
import { serveItemView, type ServeContext } from "../src/lib/concepts/concept-item-views";
import type { ItemRow } from "../src/lib/concepts/concept-items-store";
import { draftKeysOf } from "../src/lib/concepts/runde-sync";
import type { AttemptResponse, RundeItemView, RundeView } from "../src/lib/concepts/study-views";
import { ITEM, RUNDE, attempt, installFetch, params, record, serve, show, type Call, type Reply } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
/** Order-sensitive: the JSON a route sends, the order a log ran in. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── a recording localStorage, manual window timers and a fake DOM for a root that renders nothing ──
const store = new Map<string, string>();
/** Every storage call as „get|set|remove <key>[ <value>]“, a write's savedAt as <t>. */
const ops: string[] = [];
let storageFails = false;
const storage = {
  getItem(k: string): string | null { ops.push(`get ${k}`); if (storageFails) throw new Error("SecurityError"); return store.get(k) ?? null; },
  setItem(k: string, v: string): void {
    ops.push(`set ${k} ${v.replace(/"savedAt":\d+/, '"savedAt":<t>')}`);
    if (storageFails) throw new Error("QuotaExceededError");
    store.set(k, v);
  },
  removeItem(k: string): void { ops.push(`remove ${k}`); if (storageFails) throw new Error("SecurityError"); store.delete(k); },
};
/** The ops since the last call. */
const take = (): string[] => ops.splice(0, ops.length);
type Timer = { at: number; fn: () => void };
const timers = new Map<number, Timer>();
let clock = 0;
let timerSeq = 0;
const noop = (): void => {};
const fakeWindow = {
  setTimeout: (fn: () => void, ms = 0): number => { timerSeq += 1; timers.set(timerSeq, { at: clock + ms, fn }); return timerSeq; },
  clearTimeout: (id?: number): void => { if (id !== undefined) timers.delete(id); },
  addEventListener: noop, removeEventListener: noop, HTMLIFrameElement: class {}, event: undefined, document: {} as unknown,
};
const fakeDocument = { nodeType: 9, visibilityState: "visible", activeElement: null, body: null, defaultView: fakeWindow, addEventListener: noop, removeEventListener: noop };
fakeWindow.document = fakeDocument;
for (const [k, v] of Object.entries({ window: fakeWindow, document: fakeDocument, localStorage: storage, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
}
const container = () => ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: fakeDocument, addEventListener: noop, removeEventListener: noop }) as unknown as Element;

/** The manual clock moves on, firing every window timer due by then in order, inside act. */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    const until = clock + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= until).sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
      if (!due) break;
      timers.delete(due[0]);
      clock = due[1].at;
      due[1].fn();
    }
    clock = until;
  });
}
/** Every await of a request's chain (the stub answers at once; Response.json reads a stream). */
async function drain(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
}
function resetStorage(seed: Record<string, string>): void {
  store.clear();
  for (const [k, v] of Object.entries(seed)) store.set(k, v);
  ops.length = 0;
  timers.clear();
  storageFails = false;
}
/** useConceptAnswers alone; each render hands its result to `onRender`. */
function AnswersProbe({ granted, onRender }: { granted: boolean; onRender: (r: UseConceptAnswersResult) => void }) {
  onRender(useConceptAnswers({ conceptsGranted: granted }));
  return null;
}
const noFetch = async (): Promise<void> => {};
/** useConceptAnswers and useConceptRunde as useConceptDesk wires them (engine "team", the dashboard on screen). */
function RundeProbe({ p, onRender }: { p: UseConceptDeskParams; onRender: (r: { answers: UseConceptAnswersResult; runde: UseConceptRundeResult }) => void }) {
  const answers = useConceptAnswers({ conceptsGranted: true });
  const runde = useConceptRunde({
    active: true, day: null, fetchDeck: noFetch, refreshBalance: p.refreshBalance, activeTab: "dashboard", activeTabRef: p.activeTabRef,
    setActiveTab: p.setActiveTab, addToast: p.addToast, language: "german", individualAnswers: answers.individualAnswers,
    answerSketches: answers.answerSketches, restoreDrafts: answers.restoreDrafts, clearConceptAnswers: answers.clearConceptAnswers,
  });
  onRender({ answers, runde });
  return null;
}
/** useConceptAnswers mounted alone; `get()` reads its latest result. */
async function mountAnswers(granted = true) {
  let last: UseConceptAnswersResult | null = null;
  const root = createRoot(container());
  await act(async () => { root.render(h(AnswersProbe, { granted, onRender: (r) => { last = r; } })); });
  return {
    get: (): UseConceptAnswersResult => { if (!last) throw new Error("useConceptAnswers did not render"); return last; },
    unmount: () => act(async () => { root.unmount(); }),
  };
}

// ── statistics fixtures: STAT2 Statistik II, VL 2 Konfidenzintervalle ──
const QID = "Q-ki-7";
const K = (id: string) => `srs-cq-draft-${id}`;
const stored = (text: string, rundeId?: string) => JSON.stringify({ text, savedAt: 1_700_000_000_000, ...(rundeId ? { rundeId } : {}) });
/** The log line of an autosave write. */
const wrote = (id: string, text: string) => `set ${K(id)} ${JSON.stringify({ text }).slice(0, -1)},"savedAt":<t>}`;
const LADDER_DRAFT = "Bei wiederholten Stichproben überdecken 95 % der so gebildeten Intervalle den wahren Mittelwert.";
const DEEP_DRAFT = "Ein höheres Konfidenzniveau verlangt einen größeren kritischen Wert, also ein breiteres Intervall.";
/** A wrong sentence under the twin's own item id: the twin's sheet never shows, writes or clears it while it has its alias. */
const DECOY = "Die Varianz ist die Wurzel der Standardabweichung.";
const TYPED = "Die 95 % beschreiben das Verfahren, nicht das einzelne Intervall.";

const T = (o: Partial<ItemTargets>): string => JSON.stringify({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...o });
const S = (s: ItemSecret): string => JSON.stringify(s);
function row(o: Partial<ItemRow>): ItemRow {
  return {
    id: "I-x", userId: "U1", semester: 3, subjectMain: "Statistik II", moduleCode: "STAT2", lectureId: "L2", conceptId: "C-ki", runId: null,
    family: "deep", lane: "depth", depth: 2, form: "explain", operation: "explanation", cardKind: "Theory", examFormat: null, text: "", payload: "{}",
    secret: "{}", targets: T({}), cardRev: null, gradingMode: "grounded", status: "live", holdout: false, lectureOnly: false, parentAttemptId: null,
    legacyQuestionId: null, exposures: 0, lastServedAt: null, expiresDay: null, rejectReason: null, dedupeKey: "x", version: 0, servedModel: null,
    authorRole: null, ...o,
  };
}
/** A twin as concept-adopt.ts writes it (spec §2): legacy grading, EXPECTED lines as core elements, the concept's core. */
const TWIN = row({
  id: "I-twin", dedupeKey: `legacy:${QID}`, legacyQuestionId: QID, gradingMode: "legacy", authorRole: "legacy",
  text: "Was sagt ein 95-%-Konfidenzintervall über den wahren Mittelwert aus?",
  secret: S({ family: "deep", elements: [{ id: "E1", text: LADDER_DRAFT, factIds: [], core: true, kind: "legacy" }], ruleOut: null }),
  targets: T({ cores: ["C-ki"], primary: { kind: "core", id: "C-ki" } }),
});
const DEEP = row({
  id: "I-deep", dedupeKey: "d:C-ki:2:n1", authorRole: "author_depth", cardRev: 1,
  text: "Erkläre, warum ein 99-%-Konfidenzintervall breiter ist als ein 95-%-Konfidenzintervall.",
  secret: S({ family: "deep", elements: [{ id: "E1", text: "Höhere Sicherheit verlangt einen größeren kritischen Wert.", factIds: ["F-z"], core: true, kind: "fact" }], ruleOut: null }),
  targets: T({ facts: ["F-z"], cores: ["C-ki"], primary: { kind: "core", id: "C-ki" } }),
});
const CUE = row({
  id: "I-cue", family: "reverse_cue", lane: "breadth", depth: null, form: null, operation: null, cardKind: "Definition", conceptId: "C-sd",
  text: "Wie heißt die Wurzel aus der Varianz?", dedupeKey: "q:1:F-sd", authorRole: "author_quick", cardRev: 1,
  secret: S({ family: "reverse_cue", key: { label: "Standardabweichung", ownerId: "F-sd", slotType: "term", accept: [{ form: "Standardabweichung", origin: "key" }], pending: [] } }),
  targets: T({ facts: ["F-sd"], primary: { kind: "fact", id: "F-sd" } }),
});
const CTX: ServeContext = {
  language: "german", mode: "study", lecture: { id: "L2", no: 2, title: "Konfidenzintervalle", moduleCode: "STAT2", subjectMain: "Statistik II" },
  conceptName: "Konfidenzintervall", exposures: 0, intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 240,
};
/** The views of the items above as serveItemView served them before P11 (1df3ad8), byte for byte — but that a deep item
 *  now carries its form, which its label reads before its depth (VIS11-2, the P11 visual check). */
const BEFORE_DEEP = '{"id":"I-deep","family":"deep","integrationForm":null,"labelKey":null,"depthForm":"explain","answerMode":"sheet","gradedBy":"pro","confidenceMode":"three","moduleCode":"STAT2","moduleName":"Statistik II","headerLecture":"","headerConcept":"Konfidenzintervall","depth":2,"kind":"Theory","text":"Erkläre, warum ein 99-%-Konfidenzintervall breiter ist als ein 95-%-Konfidenzintervall.","intake":false,"criterion":null,"examFormat":false,"refresh":false,"estSeconds":240}';
const BEFORE = {
  deep: BEFORE_DEEP,
  cue: '{"id":"I-cue","family":"reverse_cue","integrationForm":null,"labelKey":null,"answerMode":"line","gradedBy":"flash","confidenceMode":"guess_flag","moduleCode":"STAT2","moduleName":"Statistik II","headerLecture":"VL 2 · Konfidenzintervalle","headerConcept":null,"depth":null,"kind":"Definition","text":"Wie heißt die Wurzel aus der Varianz?","intake":false,"criterion":null,"examFormat":false,"refresh":false,"estSeconds":240}',
  /** The deep item in an English mock: no confidence taps, no concept in its header — nothing else differs. */
  deepMockEn: BEFORE_DEEP.replace('"confidenceMode":"three"', '"confidenceMode":"none"').replace('"headerConcept":"Konfidenzintervall"', '"headerConcept":null'),
};

async function main() {
  // §1 draftKeysOf
  console.log("§1 draftKeysOf");
  {
    type V = Pick<RundeItemView, "id" | "legacyQuestionId">;
    const v = (id: string, legacyQuestionId?: string): V => (legacyQuestionId === undefined ? { id } : { id, legacyQuestionId });
    const table: [string, V[], Record<string, string>][] = [
      ["no items", [], {}],
      ["quick and deep items without a ladder question: no key", [v("I-cue"), v("I-deep"), v("I-sc")], {}],
      ["one twin among plain items: its id → its question", [v("I-cue"), v("I-twin", QID), v("I-deep")], { "I-twin": QID }],
      ["two twins, each to its own question, in Runde order", [v("I-b", "Q-b"), v("I-deep"), v("I-a", "Q-a")], { "I-b": "Q-b", "I-a": "Q-a" }],
      ["an empty legacyQuestionId is no twin", [v("I-e", ""), v("I-twin", QID)], { "I-twin": QID }],
      ["a twin listed twice keeps one entry", [v("I-twin", QID), v("I-twin", QID)], { "I-twin": QID }],
    ];
    for (const [name, items, want] of table) check(`draftKeysOf: ${name}`, same(draftKeysOf(items), want), show(draftKeysOf(items)));
    const first = draftKeysOf([v("I-twin", QID)]);
    first["I-cue"] = "Q-x";
    check("draftKeysOf: a fresh map per call (an edit to one result never reaches the next)", same(draftKeysOf([v("I-twin", QID)]), { "I-twin": QID }));
    check("draftKeysOf over the served views of §2: exactly the twin", same(draftKeysOf([serveItemView(CUE, CTX), serveItemView(TWIN, CTX), serveItemView(DEEP, CTX)]), { "I-twin": QID }));
  }

  // §2 served views
  console.log("§2 serveItemView");
  {
    const tv = serveItemView(TWIN, CTX);
    check("a twin's view carries its ladder question's id", tv.legacyQuestionId === QID, show(tv));
    const { legacyQuestionId: _key, ...rest } = tv;
    check("… and is otherwise the view of the same row without a ladder question, key for key in order (at Stufe 2; deeper, it keeps its ladder title too: tests/test-concept-adopt-6.ts)",
      _key === QID && JSON.stringify(rest) === JSON.stringify(serveItemView({ ...TWIN, legacyQuestionId: null }, CTX)), show(rest));
    check("… served as a deep sheet the pro grader takes, the concept named at depth 2, never its EXPECTED line",
      tv.answerMode === "sheet" && tv.gradedBy === "pro" && tv.confidenceMode === "three" && tv.headerConcept === "Konfidenzintervall"
      && tv.labelKey === null && !JSON.stringify(tv).includes(LADDER_DRAFT), show(tv));
    const relearn = serveItemView(row({ ...TWIN, id: "I-twin-r", form: "worked_contrast", dedupeKey: "legacy:Q-ki-8", legacyQuestionId: "Q-ki-8" }), CTX);
    check("a relearn twin (worked_contrast) carries its question's id too", relearn.legacyQuestionId === "Q-ki-8", show(relearn));
    const views: [string, ItemRow, ServeContext, string][] = [
      ["a plain deep item", DEEP, CTX, BEFORE.deep], ["a reverse cue", CUE, CTX, BEFORE.cue],
      ["a plain deep item in an English mock", DEEP, { ...CTX, language: "english", mode: "mock" }, BEFORE.deepMockEn],
    ];
    for (const [name, r, ctx, before] of views) {
      const view = serveItemView(r, ctx);
      check(`${name}: no legacyQuestionId, the view JSON-identical to before P11 (a deep item's form added, VIS11-2; a key graded by the AI, 10-23)`, !("legacyQuestionId" in view) && JSON.stringify(view) === before, JSON.stringify(view));
    }
    const blank = serveItemView({ ...DEEP, legacyQuestionId: "" }, CTX);
    check("an empty legacyQuestionId column serves no key (the view as before)", !("legacyQuestionId" in blank) && JSON.stringify(blank) === BEFORE.deep, JSON.stringify(blank));
  }

  // §3 twin drafts
  console.log("§3 useConceptAnswers with draft keys");
  {
    resetStorage({ [K(QID)]: stored(LADDER_DRAFT), [K("I-deep")]: stored(DEEP_DRAFT), [K("I-twin")]: stored(DECOY) });
    const a = await mountAnswers();
    await advance(400);
    check("mount reads and writes nothing", take().length === 0);
    await act(async () => { a.get().restoreDrafts(["I-twin", "I-deep"], { "I-twin": QID }); });
    check("restore: the twin reads its ladder question's key, a plain sheet its own — never the twin's own key",
      same(take(), [`get ${K(QID)}`, `get ${K("I-deep")}`]));
    check("the twin's sheet holds the ladder desk's draft, the plain sheet its own",
      same(a.get().individualAnswers, { "I-twin": LADDER_DRAFT, "I-deep": DEEP_DRAFT }), show(a.get().individualAnswers));
    await advance(400);
    check("restored drafts are not written back", take().length === 0);
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-twin": `${TYPED} Erster Satz.` })); });
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-twin": TYPED })); });
    await advance(399);
    check("the autosave waits its 400 ms", take().length === 0);
    await advance(1);
    check("typing in the twin's sheet autosaves once, the last text, under the ladder key", same(take(), [wrote(QID, TYPED)]));
    const kept = JSON.parse(store.get(K(QID)) ?? "{}") as { text?: string; savedAt?: number };
    check("… the stored draft as the ladder desk reads it ({text, savedAt}); the twin's own key untouched",
      kept.text === TYPED && typeof kept.savedAt === "number" && kept.savedAt > 1_700_000_000_000 && store.get(K("I-twin")) === stored(DECOY), show(kept));
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-twin": "  \n " })); });
    await advance(400);
    check("emptying the twin's sheet removes the ladder key", same(take(), [`remove ${K(QID)}`]) && !store.has(K(QID)));
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-twin": TYPED })); });
    await advance(400);
    check("typing again writes the ladder key again", same(take(), [wrote(QID, TYPED)]));
    await act(async () => { a.get().clearConceptAnswers(["I-twin"]); });
    check("clearConceptAnswers([twin]) removes the ladder key, at once", same(take(), [`remove ${K(QID)}`]) && !store.has(K(QID)));
    check("… drops the twin's text and keeps the plain sheet's", same(a.get().individualAnswers, { "I-deep": DEEP_DRAFT }), show(a.get().individualAnswers));
    await advance(400);
    check("… and nothing writes it back, under either key", take().length === 0 && !store.has(K(QID)) && store.get(K("I-twin")) === stored(DECOY));
    await act(async () => { a.get().clearConceptAnswers(["I-twin"]); });
    check("a cleared id forgets its alias: clearing it again names its own key", same(take(), [`remove ${K("I-twin")}`]));
    await act(async () => { a.get().restoreDrafts(["I-twin"], { "I-twin": QID }); });
    check("a restore with keys names the alias again, and never re-reads an id it already looked up", take().length === 0);
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-twin": TYPED })); });
    await advance(400);
    check("… so his typing there is the ladder's draft again", same(take(), [wrote(QID, TYPED)]));
    await act(async () => { a.get().restoreDrafts(["I-x", "I-z"], { "I-y": "Q-y", "I-z": "" }); });
    check("keys alias only the ids restored; an empty key is no alias", same(take(), [`get ${K("I-x")}`, `get ${K("I-z")}`]));
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-y": "Der Standardfehler schrumpft mit √n." })); });
    await advance(400);
    check("… a box a key named without restoring it keeps its own key", same(take(), [wrote("I-y", "Der Standardfehler schrumpft mit √n.")]));
    storageFails = true;
    await act(async () => { a.get().restoreDrafts(["I-p"], { "I-p": "Q-p" }); });
    await act(async () => { a.get().setIndividualAnswers((p) => ({ ...p, "I-p": TYPED })); });
    await advance(400);
    check("storage refused (private mode): the read finds no draft and the write is dropped quietly, both under the ladder key",
      same(take(), [`get ${K("Q-p")}`, wrote("Q-p", TYPED)]) && a.get().individualAnswers["I-p"] === TYPED && !store.has(K("Q-p")));
    storageFails = false;
    await a.unmount();
    check("unmounted: no timer left", timers.size === 0);
  }

  // §4 ladder drafts
  console.log("§4 useConceptAnswers without keys (the ladder desk)");
  {
    const MEDIAN = "Der Median teilt die geordnete Stichprobe in zwei gleich große Hälften.";
    const MODUS = "Der Modus ist der häufigste Wert.";
    resetStorage({ [K("Q1")]: stored(MEDIAN), [K("Q2")]: stored("Alter Entwurf: das arithmetische Mittel"), [K("Q3")]: "{kaputt", [K("Q4")]: stored("   ") });
    const l = await mountAnswers();
    await act(async () => { l.get().setIndividualAnswers({ Q2: MODUS }); });
    await act(async () => { l.get().restoreDrafts(["Q1", "Q2", "Q3", "Q4"]); });
    check("restore: each deck question's own key; a box he already typed in keeps its text; a damaged or blank entry is no draft",
      same(l.get().individualAnswers, { Q2: MODUS, Q1: MEDIAN }), show(l.get().individualAnswers));
    await advance(400);
    await act(async () => { l.get().setIndividualAnswers((p) => ({ ...p, Q1: `${MEDIAN} Er ist robust gegen Ausreißer.` })); });
    await advance(400);
    await act(async () => { l.get().setIndividualAnswers((p) => ({ ...p, Q1: "" })); });
    await advance(400);
    await act(async () => { l.get().clearConceptAnswers(["Q2"]); });
    await act(async () => { l.get().restoreDrafts(["Q1", "Q5"]); });
    await advance(400);
    const log = take();
    // The same script against useConceptAnswers.ts at a190c7e logs exactly these lines (checked when P11 was built).
    check("the ladder's storage log, op for op as at a190c7e", same(log, [
      `get ${K("Q1")}`, `get ${K("Q2")}`, `get ${K("Q3")}`, `get ${K("Q4")}`, wrote("Q2", MODUS), wrote("Q1", `${MEDIAN} Er ist robust gegen Ausreißer.`),
      `remove ${K("Q1")}`, `remove ${K("Q2")}`, `get ${K("Q5")}`,
    ]), show(log));
    check("… and what is left: Q2 typed and cleared, Q1 emptied, the damaged and blank entries untouched",
      same([...store.keys()].sort(), [K("Q3"), K("Q4")]) && same(l.get().individualAnswers, { Q1: "" }), show([...store.keys()]));
    await l.unmount();
    resetStorage({});
    const off = await mountAnswers(false);
    await act(async () => { off.get().setIndividualAnswers({ Q1: MEDIAN }); });
    await advance(400);
    check("grant off: the autosave never writes", take().length === 0 && store.size === 0);
    await off.unmount();
  }

  // §5 the Runde
  console.log("§5 useConceptRunde → useConceptAnswers");
  {
    installFetch();
    const TWIN_VIEW = serveItemView(TWIN, CTX);
    const DEEP_VIEW = serveItemView(DEEP, CTX);
    const R7: RundeView = { ...RUNDE, id: "R7", items: [TWIN_VIEW, DEEP_VIEW, ITEM], queue: ["I-twin", "I-deep", ITEM.id] };
    const SENT: AttemptResponse = {
      attempt: attempt({ id: "A7", itemId: "I-twin", rundeId: "R7", state: "pending", countsAs: "pending", deep: null, gradedAt: null, label: { moduleCode: "STAT2", family: "deep", concept: null } }),
      queue: ["I-deep", ITEM.id], appended: [],
    };
    const routes = (c: Call): Reply => c.url === "/api/concepts/runde" ? { status: 200, body: R7 }
      : c.url === "/api/concepts/runde/R7" && c.method === "POST" ? { status: 200, body: SENT } : serve(c);
    resetStorage({ [K(QID)]: stored(LADDER_DRAFT), [K("I-deep")]: stored(DEEP_DRAFT, "R7"), [K("I-twin")]: stored(DECOY) });
    let last: { answers: UseConceptAnswersResult; runde: UseConceptRundeResult } | null = null;
    const out = () => { if (!last) throw new Error("the Runde did not render"); return last; };
    const root = createRoot(container());
    await act(async () => { root.render(h(RundeProbe, { p: params(), onRender: (r) => { last = r; } })); });
    const started = await record(() => act(async () => { out().runde.controls.start(RUNDE.key); await drain(); }), routes);
    check("start: one POST, the Runde loaded on its twin", same(started.calls.map((c) => [c.method, c.url, c.body]), [["POST", "/api/concepts/runde", { action: "start", key: RUNDE.key }]])
      && out().runde.state.phase === "answering" && out().runde.state.cursor === "I-twin", show({ calls: started.calls, phase: out().runde.state.phase }));
    check("the loaded Runde restores its sheets: the twin under its ladder question, the plain deep item under its own id (R7's draft: tests/test-concept-runde-drafts.ts), the quick item not at all",
      same(take(), [`get ${K(QID)}`, `get ${K("I-deep")}`]));
    check("the twin's sheet holds the draft the ladder desk saved", same(out().answers.individualAnswers, { "I-twin": LADDER_DRAFT, "I-deep": DEEP_DRAFT }), show(out().answers.individualAnswers));
    const sent = await record(() => act(async () => {
      out().runde.controls.submit({ itemId: "I-twin", confidence: "sure", guessed: false, dontKnow: false });
      await drain();
    }), routes);
    const body = sent.calls[0]?.body as { itemId?: string; text?: string; confidence?: string } | undefined;
    check("the answer sends the ladder draft as the twin's text", sent.calls.length === 1 && sent.calls[0].url === "/api/concepts/runde/R7"
      && body?.itemId === "I-twin" && body.text === LADDER_DRAFT && body.confidence === "sure", show(sent.calls));
    check("accepted: the twin's draft is cleared under the ladder key, never under its own",
      same(take(), [`remove ${K(QID)}`]) && !store.has(K(QID)) && store.get(K("I-twin")) === stored(DECOY) && out().runde.state.phase === "sent");
    check("… the plain deep item's draft stays for its turn", same(out().answers.individualAnswers, { "I-deep": DEEP_DRAFT }) && store.get(K("I-deep")) === stored(DEEP_DRAFT, "R7"),
      show(out().answers.individualAnswers));
    await advance(400);
    check("… and the autosave writes nothing back", take().length === 0, show(ops));
    await act(async () => { root.unmount(); });
    check("no toast on the way", started.toasts.length === 0 && sent.toasts.length === 0, show([...started.toasts, ...sent.toasts]));
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptadopt (twin drafts): all checks passed");
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
