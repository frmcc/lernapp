// @suite conceptmock
/**
 * Konzept-Lernen team engine P13 — a Probeklausur answer left ungraded can be graded again (`npm run test:conceptmock`, bug
 * sweep #41). A typed short answer whose micro grade failed or was stopped stays `ungraded`, which holds the result
 * „vorläufig — 1 Antwort in Bewertung“ until it is graded (`concept-mock-submit.ts › scoreSitting`); nothing regrades on its own:
 *   - the result (`ConceptMock.tsx › ConceptMockResult`) offers „{k} nicht bewertet — erneut bewerten“ for the answers left
 *     ungraded that its written list does not show (`› mockUngradedIds`; a written one keeps its own row's button), and the
 *     tap sends each to `actions.regrade` once;
 *   - the exam panel's mock card (`ConceptExamPanel.tsx`) reopens a submitted sitting's result: „Ergebnis ansehen“ →
 *     onResumeMock(rundeId), which loads the sitting with its result (`runde-state.ts › "loaded"`).
 * Counter-cases: nothing ungraded → no line; a graded mock or one without its Runde → no „Ergebnis ansehen“. The server's half
 * (`concept-attempts.ts › regradeAttempt` takes a submitted sitting's ungraded answer): tests/test-concept-mock-9.ts §1.
 * react-dom on a fake container (the view is called inside it, its element tree kept, nothing mounted), no DOM, request or
 * model call; statistics only (root rule 12).
 */
import { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptCalibration } from "../src/components/concepts/ConceptCalibration";
import { ConceptExamPanel, type ConceptExamPanelProps } from "../src/components/concepts/ConceptExamPanel";
import { ConceptMockResult, mockUngradedIds } from "../src/components/concepts/ConceptMock";
import { ModuleExams } from "../src/components/reviews/ModuleExams";
import type { ModuleProfile } from "../src/lib/concepts/concept-profile";
import type { ConceptModuleSummary, ProfilesData } from "../src/lib/concepts/library-views";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { AttemptView, ExamReadinessRow, MockResultView, MockView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}(${a.map((x) => js(x)).join(",")})`); };
const noop = () => {};

type P = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<P>;
/** The host elements of a tree; a hook-free function view is called through, the stateful ones stay opaque. */
const OPAQUE = new Set<unknown>([ModuleExams, ConceptCalibration]);
const open1 = (el: El): ReactNode => (typeof el.type === "function" && !OPAQUE.has(el.type) ? (el.type as (p: unknown) => ReactNode)(el.props) : el);
function hosts(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((c) => hosts(c as ReactNode, out));
  else if (isValidElement<P>(node)) {
    const r = open1(node);
    if (r !== node) hosts(r, out);
    else { out.push(node); hosts(node.props.children, out); }
  }
  return out;
}
const say = (n: ReactNode): string => Array.isArray(n) ? n.map((c) => say(c as ReactNode)).join("") : typeof n === "string" || typeof n === "number" ? String(n)
  : isValidElement<P>(n) && typeof n.type === "string" ? say(n.props.children) : "";
const btn = (tree: ReactNode, text: string) => hosts(tree).find((e) => e.type === "button" && say(e.props.children).endsWith(text));
/** The elements of a tree as rendered, no view called through (inside the probe, a child view's hooks run only in React). */
const els = (n: ReactNode, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((c) => els(c as ReactNode, out));
  else if (isValidElement<P>(n)) { out.push(n); els(n.props.children, out); }
  return out;
};
const press = async (e?: El) => { await act(async () => { (e?.props.onClick as (() => void) | undefined)?.(); }); };

/** ConceptMockResult takes hooks (its root's focus): rendered by react-dom on a fake container, its last element tree kept. */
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

// ── fixtures: a submitted sitting of M5 Statistik II — a typed short answer, a single choice, a deep item ──
const item = (id: string, o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "flash", confidenceMode: "none", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: true, refresh: false, estSeconds: 60, ...o,
});
const MQ = [item("q1"), item("q2", { family: "single_choice", answerMode: "choice", gradedBy: "code" }),
  item("q4", { family: "deep", answerMode: "sheet", gradedBy: "pro", headerConcept: "Standardabweichung", depth: 1 })];
const att = (id: string, itemId: string, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "m1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct", verdict: null, micro: null,
  deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "reverse_cue", concept: null }, gradedAt: null, seen: false, ...o,
});
/** The short answer whose grader_micro reply left its Q block out: ungraded, regradable once the sitting is submitted. */
const LOST = att("a1", "q1", { state: "ungraded", regradable: true, gradedBy: "micro", countsAs: "none" });
const CHOICE = att("a2", "q2", { label: { moduleCode: "M5", family: "single_choice", concept: "Median" } });
const DEEP_LOST = att("a4", "q4", { state: "ungraded", regradable: true, gradedBy: "deep", countsAs: "none", label: { moduleCode: "M5", family: "deep", concept: null } });
const result = (o: Partial<MockResultView> = {}): MockResultView => ({
  provisional: true, openPending: 1, score: 33, predicted: 70, byFormat: [{ format: "sc", pct: 100 }, { format: "open_short", pct: null }], weak: [], ...o,
});
const sitting = (attempts: AttemptView[], o: Partial<MockResultView> = {}): RundeView => ({
  id: "m1", key: "mock|m1", mode: "mock", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T10:31:00.000Z", startedAt: "2026-11-10T09:00:00.000Z",
  endsAt: "2026-11-10T10:30:00.000Z", predicted: 70, items: MQ, queue: [], attempts, pending: 0, gradingDelayed: false, summary: null, mockResult: result(o),
});
const actions = (): AttemptActions => ({ override: rec("override"), regrade: rec("regrade"), appeal: rec("appeal"), report: rec("report"), openTrust: noop, closeTrust: noop });
const resultProps = (runde: RundeView, language = "german"): Parameters<typeof ConceptMockResult>[0] =>
  ({ runde, language, openResultId: null, actions: actions(), trust: null, onOpenResult: rec("open"), onBack: rec("back") });
const resultView = (runde: RundeView, language = "german") => h(ConceptMockResult, resultProps(runde, language));
const resultText = (runde: RundeView, language = "german") => plain(renderToStaticMarkup(resultView(runde, language)));

// ── fixtures: the exam panel of M5 with its mock ──
const TODAY = "2026-11-10", E = "2026-12-10", MD = "2026-12-02";
const S2 = { semester: 3, subjectMain: "Statistik II" };
const MOD = { moduleCode: "M5", moduleName: "Statistik II", ...S2, exams: [], dormant: false } as unknown as ConceptModuleSummary;
const PROFILE: ModuleProfile = { id: "pr-m5", ...S2, moduleCode: "M5", teil: 0, examId: "ex-m5", formatMix: { sc: 40, open_short: 30, case: 30 }, durationMin: 90,
  aids: ["Taschenrechner"], literature: { slides: true, chapters: [] }, teilScope: "own", software: "r", successorCode: null, hasAltklausur: false, source: "trainex", note: "",
  confirmedAt: "2026-10-20T09:00:00.000Z" };
const row = (mock: Partial<ExamReadinessRow["mock"]>) => ({ moduleCode: "M5", moduleName: "Statistik II", ...S2, examId: "ex-m5", label: "Klausur", date: E, readiness: 72,
  projection: { estimate: true }, coverage: { t1Secure: 11, t1Total: 18, kernAtTarget: 2, kernTotal: 3, figurePagesOpen: 0 },
  mock: { state: "done", day: MD, availableToday: false, predicted: 70, actual: null, rundeId: "rd-mock", mockId: "mk-m5", ...mock } }) as ExamReadinessRow;
const mv = (o: Partial<MockView>): MockView => ({ id: "mk-m5", moduleCode: "M5", ...S2, teil: 0, examId: "ex-m5", day: MD, status: "submitted", durationMin: 90,
  predictedScore: 70, score: null, pinned: false, ...o });
const CAL: ProfilesData["calibration"] = { d7: { window: "7d", modules: [], forecasts: [] }, d28: { window: "28d", modules: [], forecasts: [] } };
const H = Object.fromEntries("OpenForm CloseForm Draft SaveProfile ConfirmProfile StartMock ResumeMock AcceptMock MoveMock AddExam UpdateExam DeleteExam PaperMock Reload"
  .split(" ").map((k) => [`on${k}`, rec(k)])) as unknown as Pick<ConceptExamPanelProps, `on${string}` & keyof ConceptExamPanelProps>;
const panel = (mock: Partial<MockView>, readiness: Partial<ExamReadinessRow["mock"]> = {}, language = "german") => h(ConceptExamPanel, {
  module: MOD, profiles: [PROFILE], examRows: [{ id: "ex-m5", ...S2, label: "Klausur", date: E }] as ProfilesData["exams"], readiness: [row(readiness)], mocks: [mv(mock)],
  calibration: CAL, today: TODAY, language, loading: false, formOpen: null, drafts: {}, saving: false, formError: null, ...H });
const card = (tree: ReactNode) => plain(renderToStaticMarkup(hosts(tree).find((e) => e.props["data-mock"] !== undefined) as ReactElement));

async function main() {
  console.log("§1 the result: „{k} nicht bewertet — erneut bewerten“");
  check("mockUngradedIds: the typed answer left ungraded; the written one out (its own row offers the regrade), graded ones out",
    js(mockUngradedIds({ items: MQ, attempts: [LOST, CHOICE, DEEP_LOST] })) === js(["a1"]) && js(mockUngradedIds({ items: MQ, attempts: [CHOICE] })) === "[]");
  const t = resultText(sitting([LOST, CHOICE]));
  check("provisional with an answer whose grade failed: the line beside „vorläufig — 1 Antwort in Bewertung“, above „Zur Übersicht“",
    t.includes("vorläufig — 1 Antwort in Bewertung") && t.includes("1 nicht bewertet — erneut bewerten Zur Übersicht"), t);
  check("English: „1 not graded — grade again“", resultText(sitting([LOST, CHOICE]), "english").includes("1 not graded — grade again"));
  const two = resultText(sitting([LOST, att("a3", "q3", { state: "ungraded", regradable: true, gradedBy: "micro" }), DEEP_LOST], { openPending: 3 }));
  check("two typed answers and a written one ungraded: „2 nicht bewertet“, the written one's row its own „erneut bewerten“",
    two.includes("2 nicht bewertet — erneut bewerten Tiefenfragen") && /Tiefenfragen .*erneut bewerten/.test(two), two);
  const settled = resultText(sitting([CHOICE], { provisional: false, openPending: 0, score: 100 }));
  check("counter-case: nothing ungraded — no line", !settled.includes("nicht bewertet"), settled);
  await probe(() => ConceptMockResult(resultProps(sitting([LOST, CHOICE, DEEP_LOST], { openPending: 2 }))), async (tree) => {
    calls.length = 0;
    await press(els(tree()).find((e) => e.type === "button" && say(e.props.children).endsWith("1 nicht bewertet — erneut bewerten")));
    check("the tap sends the typed answer to regrade, once (the written one is its row's)", calls.join() === 'regrade("a1")', calls);
  });

  console.log("§2 the exam panel reopens a submitted sitting's result");
  const sub = panel({ status: "submitted" });
  calls.length = 0;
  (btn(sub, "Ergebnis ansehen")?.props.onClick as (() => void) | undefined)?.();
  check("submitted: „Abgegeben — wird bewertet“ + „Ergebnis ansehen“ → onResumeMock(its Runde)",
    card(sub) === "Probeklausur Abgegeben — wird bewertet Ergebnis ansehen" && calls.join() === 'ResumeMock("rd-mock")', [card(sub), calls]);
  check("English: „Submitted — being graded“ + „View result“", card(panel({ status: "submitted" }, {}, "english")) === "Mock exam Submitted — being graded View result");
  const graded = card(panel({ status: "graded", score: 64 }, { actual: 64 }));
  check("counter-cases: a graded mock shows its result, no button; a submitted one without its Runde id none",
    graded.startsWith("Probeklausur Ergebnis") && !graded.includes("ansehen") && !btn(panel({ status: "submitted" }, { rundeId: null }), "Ergebnis ansehen"), graded);
}

main().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmock (bug sweep #41: an ungraded mock answer regraded): all checks passed");
}, (err) => { console.error(err); process.exit(1); });
