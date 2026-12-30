// @suite conceptui
// Konzept-Lernen team engine P10, review round 2 — what the round changed on screen (book §6.4, §6.6, Appendix A): the day's header
// line, where a lost focus goes on the day (ConceptDesk › deskFocusTarget over fake elements: the lead action, the row's button, the
// row now in its place, the heading that swallows Enter — a decided merge line's, VIS15-2), the Runde rows' one button, the focus homes, „Ansehen“'s name, the armed
// „Stoppen“, the Runde's fields described by their stem, paste and drop blocked on each, what the Runde speaks, the trust statuses
// mounted with their trigger, the result chip's tooltip on the day only, the requests' timeouts through the routes. Statistics
// fixtures (M5 Statistik II). The pure decisions of the round: tests/test-concept-ui-4.ts.
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { ConceptDeepItem, type ConceptDeepItemProps } from "../src/components/concepts/ConceptDeepItem";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { dayLine, deskFocusTarget, lostFocusOf, swallowEnter, type LostFocus } from "../src/components/concepts/ConceptDesk";
import { ConceptQueueBadge } from "../src/components/concepts/ConceptQueueBadge";
import { ConceptQuickItem, type ConceptQuickItemProps } from "../src/components/concepts/ConceptQuickItem";
import { ConceptRunde } from "../src/components/concepts/ConceptRunde";
import { ConceptRundeSummary } from "../src/components/concepts/ConceptRundeSummary";
import { ConceptAppealForm, ConceptReportMenu } from "../src/components/concepts/ConceptTrust";
import { AutoGrowTextarea } from "../src/components/ui/AutoGrowTextarea";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { familyLabelOf } from "../src/lib/concepts/concept-labels";
import type { LectureBuildView } from "../src/lib/concepts/library-views";
import { INITIAL_RUNDE_STATE, rundeReducer, type AttemptActions, type RundeControls, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { ConceptDayView, RundeItemView, RundeSummary, RundeView } from "../src/lib/concepts/study-views";
import {
  RUNDE, attempt, build, dayView, eq, except, installFetch, params, record, renderDesk, renderHook, rundeRow, serve, show, teamDeck,
} from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const noop = () => {};
const count = (hay: string, needle: string) => hay.split(needle).length - 1;
/** React 19's server markup keeps some attribute names camelCased; HTML reads them case-blind. */
const html = (node: ReactElement) => renderToStaticMarkup(node).replace(/ ([A-Za-z][A-Za-z-]*)=/g, (_, n: string) => ` ${n.toLowerCase()}=`);
type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props>;
/** Every element of a tree, components kept as elements (never called): what a view hands its fields. */
function elements(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: ReactNode): void => {
    if (Array.isArray(n)) { for (const c of n) walk(c as ReactNode); return; }
    if (!isValidElement<Props>(n)) return;
    out.push(n);
    walk(n.props.children);
  };
  walk(node);
  return out;
}
const call = (el: El) => (el.type as (p: Props) => ReactNode)(el.props);

// §1 the header line (P10R2-UI-05, book §6.6 item 1, Appendix A „all done“)
console.log("§1 the header line");
{
  const day = (o: Partial<ConceptDayView>) => dayView({ budgetMin: 60, doneMin: 52, ...o });
  const done = day({ runden: [rundeRow({ state: "done" })] });
  check("every Runde done below the budget: „Für heute geschafft — 52 Min.“ / „Done for today — 52 min.“",
    dayLine(done, true) === "Für heute geschafft — 52 Min." && dayLine(done, false) === "Done for today — 52 min.");
  check("nothing planned: the minutes only, never „noch 0 Runden“", dayLine(day({ runden: [], doneMin: 0 }), true) === "0 von 60 Min" && dayLine(day({ runden: [], doneMin: 0 }), false) === "0 of 60 min");
  check("…the budget reached with nothing planned is done too", dayLine(day({ runden: [], doneMin: 60 }), true) === "Für heute geschafft — 60 Min.");
  check("a Runde left: the minutes and the Runden", dayLine(day({ runden: [rundeRow({ state: "done" }), rundeRow({ key: "k-2" })] }), true) === "52 von 60 Min · noch 1 Runde");
}

// §2 where a lost focus goes on the day (P10R2-COR-01, P10R2-UI-01)
console.log("§2 the day's focus");
{
  type Fake = { tag: string; attrs: Record<string, string>; children: Fake[]; parentElement: Fake | null; isConnected: boolean;
    querySelector: (sel: string) => Fake | null; closest: (sel: string) => Fake | null; hasAttribute: (n: string) => boolean };
  const matches = (f: Fake, sel: string) => (sel === "button" ? f.tag === "button" : /^\[[\w-]+\]$/.test(sel) && sel.slice(1, -1) in f.attrs);
  const fake = (tag: string, attrs: Record<string, string> = {}, children: Fake[] = []): Fake => {
    const f: Fake = {
      tag, attrs, children, parentElement: null, isConnected: true,
      querySelector: (sel) => { for (const c of f.children) { if (matches(c, sel)) return c; const d = c.querySelector(sel); if (d) return d; } return null; },
      closest: (sel) => { for (let x: Fake | null = f; x; x = x.parentElement) if (matches(x, sel)) return x; return null; },
      hasAttribute: (n) => n in f.attrs,
    };
    for (const c of children) c.parentElement = f;
    return f;
  };
  const detach = (f: Fake) => {
    const off = (x: Fake) => { x.isConnected = false; x.children.forEach(off); };
    if (f.parentElement) f.parentElement.children = f.parentElement.children.filter((c) => c !== f);
    off(f);
  };
  const as = (f: Fake | null) => f as unknown as HTMLElement;
  const build = () => {
    const heading = fake("h1");
    const lead = fake("button", { "data-lead-action": "" });
    const rows = ["A", "B", "C"].map((x) => fake("li", { "data-focus-home": "" }, [fake("button", { name: `Ansehen ${x}` }), fake("div", {}, [fake("button", { name: `Einspruch ${x}` })])]));
    const ul = fake("ul", {}, rows);
    const desk = fake("div", {}, [heading, fake("div", {}, [fake("div", {}, [lead])]), ul]);
    return { heading, lead, rows, ul, desk };
  };
  let d = build();
  const onB = lostFocusOf(as(d.rows[1].children[1].children[0]));
  check("lostFocusOf: a control in a result row — its row, the row's list, its place; no lead",
    !onB.lead && onB.home === as(d.rows[1]) && onB.list === as(d.ul) && onB.index === 1 && lostFocusOf(as(d.lead)).lead);
  const target = (lost: LostFocus) => deskFocusTarget(lost, as(d.desk), as(d.heading));
  check("a control removed while its row stays (an appeal sent) → the row's first button („Ansehen“)", target(onB) === as(d.rows[1].children[0]));
  detach(d.rows[1]);
  check("its row gone (a result closed and seen) → the row now in its place", target(onB) === as(d.rows[2].children[0]));
  d = build();
  const onC = lostFocusOf(as(d.rows[2].children[0]));
  detach(d.rows[2]);
  check("…the last row gone → the one before it", target(onC) === as(d.rows[1].children[0]));
  detach(d.ul);
  check("…the whole list gone → the day's lead action", target(onC) === as(d.lead));
  d = build();
  const lead = lostFocusOf(as(d.lead));
  check("the lead action replaced (planned → active) or finished (done) → the lead action now", target(lead) === as(d.lead));
  detach(d.lead);
  check("…no lead action left (every Runde done) → the heading", target(lead) === as(d.heading) && target({ lead: false, home: null, list: null, index: -1 }) === as(d.heading));
  d = build();
  const bare = fake("div", { "data-focus-home": "" }, [fake("p")]);
  d.ul.children.push(bare);
  bare.parentElement = d.ul;
  check("a row left without a button (the regrade done, grades still out) → the lead action", target(lostFocusOf(as(fake("button")))) === as(d.lead) && target({ lead: false, home: as(bare), list: as(d.ul), index: 3 }) === as(d.lead));
  // [VIS15-2] a decided merge line: ConceptDayTaps homes it while its list stands (tests/test-concept-graph-ui-3.ts §2); here, gone
  // with its list or not, the heading — never the line now in its place (a conflict's choice the merge put there) nor the lead
  d = build();
  const merge = fake("li", { "data-focus-home": "", "data-merge-line": "E1" }, [fake("div", {}, [fake("button", { name: "Zusammenführen" })])]);
  const conflict = fake("li", { "data-focus-home": "" }, [fake("div", {}, [fake("button", { name: "VL 2, S. 2: Formel" })])]);
  const taps = fake("ul", {}, [merge]);
  d.desk.children.push(taps);
  taps.parentElement = d.desk;
  const onMerge = lostFocusOf(as(merge.children[0].children[0]));
  check("…a merge line's control: its row stays → its first button", target(onMerge) === as(merge.children[0].children[0]));
  detach(merge);
  taps.children.unshift(conflict);
  conflict.parentElement = taps;
  check("…its line gone, a conflict line in its place → the heading, not the conflict's choice", target(onMerge) === as(d.heading));
  detach(taps);
  check("…its list gone → the heading, not the lead; counter-case: another row's list gone → the lead (above)", target(onMerge) === as(d.heading));
  let prevented = 0;
  const key = (o: Partial<Parameters<typeof swallowEnter>[0]> = {}) => {
    const t = {} as EventTarget;
    swallowEnter({ target: t, currentTarget: t as HTMLElement, key: "Enter", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, preventDefault: () => { prevented++; }, ...o });
  };
  key();
  key({ target: {} as EventTarget });
  key({ shiftKey: true });
  key({ key: "a" });
  check("the heading swallows a plain Enter aimed at itself — never one on a control inside, a modified one or another key", prevented === 1, String(prevented));
  installFetch();
  const dayDesk = renderDesk(params({ initialConceptDeck: teamDeck() }));
  const onScreen = rundeReducer(rundeReducer(INITIAL_RUNDE_STATE, { type: "load" }), { type: "loaded", runde: RUNDE });
  const rundeDesk = renderDesk(params({ initialConceptDeck: teamDeck() }), (b) => ({ ...b, runde: { ...b.runde, state: onScreen } }));
  check("on the day view the heading is the last focus home (tabindex -1); during a Runde it takes none (a press there goes back to its root)",
    /<h1 tabindex="-1" class="[^"]*outline-none"/i.test(dayDesk) && /<h1 class=/.test(rundeDesk) && !/<h1 tabindex/i.test(rundeDesk));
}

// §3 the day plan: one button per Runde row, focus homes, names, the armed stop (P10R2-COR-01, -UI-01, -UI-11, -SEC-01)
console.log("§3 the day plan");
{
  const calls: string[] = [];
  const rec = (name: string) => (...args: unknown[]) => { calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(",")})`); };
  const actions: AttemptActions = { override: rec("override"), regrade: rec("regrade"), appeal: rec("appeal"), report: rec("report"), openTrust: rec("openTrust"), closeTrust: rec("closeTrust") };
  const runden: RundeSummary[] = [
    rundeRow({ key: "k-planned" }), rundeRow({ key: "k-active", rundeId: "R3", state: "active", progress: { done: 2, total: 10, firstTry: 2 } }),
    rundeRow({ key: "k-open", state: "active" }), rundeRow({ key: "k-done", rundeId: "R0", state: "done", progress: { done: 9, total: 9, firstTry: 7 } }),
  ];
  const lecture = (id: string, o: Partial<LectureBuildView> = {}) => build(id, o);
  const props = (o: Partial<ConceptDayPlanProps> = {}): ConceptDayPlanProps => ({
    day: dayView({ runden, results: [attempt({ id: "A1" }), attempt({ id: "A4", itemId: "I4" })] }), language: "german", building: [lecture("L1"), lecture("L2")],
    results: [attempt({ id: "A1" }), attempt({ id: "A4", itemId: "I4" })], openResultId: null, trust: null, actions, onOpenResult: rec("open"), onStart: rec("start"),
    onResume: rec("resume"), onRegradeAll: rec("regradeAll"), onStop: rec("stop"), stopArmedId: null, onResumeBuild: rec("resumeBuild"), onRetryBuild: rec("retryBuild"),
    ...o,
  });
  const rows = elements(ConceptDayPlan(props())).filter((e) => typeof e.type === "function" && "r" in e.props);
  // [owner, 2026-10-24] one module's Runden share a card: done, active, planned (ConceptDayRunden › rundenByModule)
  check("Runde rows are keyed by their key, never by a rundeId a refetched day adds", eq(rows.map((r) => r.key), [3, 1, 2, 0].map((i) => runden[i].key)));
  const slots = rows.map((r) => (call(r) as El).props.children as ReactNode[]);
  check("planned and active: ONE button in the same slot (React keeps it, and the focus, as the row turns active); done: none, its ✓ line",
    slots.slice(1).every((c) => isValidElement(c[1]) && (c[1] as El).type === "button" && !c[2]) && !slots[0][1] && isValidElement(slots[0][2]));
  calls.length = 0;
  for (const s of slots.slice(1)) ((s[1] as El).props.onClick as () => void)();
  check("…its label and tap follow the state: start the planned, resume the active by id, start an active one without an id",
    eq(calls, ['resume("R3")', 'start("k-open")', 'start("k-planned")']) && elements(slots[1][1] as El).length > 0
    && renderToStaticMarkup(slots[3][1] as El).includes(">Runde starten<") && renderToStaticMarkup(slots[1][1] as El).includes(">Fortsetzen · 2/10<"));
  const markup = html(h(ConceptDayPlan, props()));
  check("focus homes: each result row, the grading row and each „Im Bau“ row (2 + 1 + 2)", count(markup, 'data-focus-home=""') === 5, String(count(markup, 'data-focus-home=""')));
  const fam = familyLabelOf({ family: "deep" }, true);
  check("„Ansehen“ is named by its result: „Ansehen: STAT2 · {family}“ (English „View: …“)",
    count(markup, `aria-label="Ansehen: STAT2 · ${fam}"`) === 2 && html(h(ConceptDayPlan, props({ language: "english" }))).includes(`aria-label="View: STAT2 · ${familyLabelOf({ family: "deep" }, false)}"`));
  const badges = elements(ConceptDayPlan(props({ stopArmedId: "L2" }))).filter((e) => e.type === ConceptQueueBadge);
  check("the armed lecture's badge (and only it) reads armed", eq(badges.map((b) => b.props.stopArmed), [false, true]));
  const armed = html(h(ConceptQueueBadge, { build: lecture("L1"), language: "german", onStop: noop, stopArmed: true }));
  check("armed „Stoppen?“: the same button, its cost under it (the upload discarded before a verified fact, every topic) as its description",
    /<button type="button" aria-label="Stoppen\?: VL 1 Lagemaße" aria-describedby="concept-stop-L1"[^>]*>Stoppen\?<\/button>/.test(armed)
    && armed.includes('<p id="concept-stop-L1"') && armed.includes("Ist noch kein Fakt belegt, wird die ganze hochgeladene Datei verworfen — mit allen Themen."), armed);
  const quiet = html(h(ConceptQueueBadge, { build: lecture("L1"), language: "german", onStop: noop }));
  check("…unarmed „Stoppen“ without a cost line; English „Stop?“ with „Tap again to stop.“; a stopped build never arms",
    quiet.includes(">Stoppen</button>") && !quiet.includes("concept-stop-") && html(h(ConceptQueueBadge, { build: lecture("L1"), language: "english", onStop: noop, stopArmed: true })).includes("Tap again to stop.")
    && !html(h(ConceptQueueBadge, { build: lecture("L1", { state: "stopped" }), language: "german", onStop: noop, onResume: noop, stopArmed: true })).includes("Stoppen?"));
}

// §4 the Runde: stems that describe their fields, paste and drop, what it speaks (P10R2-UI-03, -RT-06, -UI-11)
console.log("§4 the Runde");
{
  const item = (id: string, o: Partial<RundeItemView>): RundeItemView => ({
    id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5", moduleName: "Statistik II",
    headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "Wie heißt das Quadrat der Standardabweichung?", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
  });
  const QUICK = [
    item("q-line", {}), item("q-sent", { family: "forward_cue", answerMode: "sentence", text: "Was gibt die Standardabweichung an?" }),
    item("q-set", { family: "set_recall", answerMode: "lines", text: "Nenne die Lagemaße.", set: { ordered: false, showSize: true, size: 3 } }),
    item("q-seq", { family: "set_recall", answerMode: "lines", text: "Nenne die Schritte eines Tests in Reihenfolge.", set: { ordered: true, showSize: false, size: 4 } }),
    item("q-sc", { family: "single_choice", answerMode: "choice", text: "Welches Lagemaß ist robust?", options: [{ key: "A", text: "Mittelwert" }, { key: "B", text: "Median" }] }),
    item("q-st", { family: "statement", answerMode: "verdict", text: "Die Varianz ist nie negativ.", statement: "Die Varianz ist nie negativ." }),
  ];
  const sentinel = () => {};
  const qp = (it: RundeItemView): ConceptQuickItemProps => ({ item: it, draft: {}, onDraft: noop, language: "german", readOnly: false, blockPaste: sentinel, fieldRef: noop, reasonRef: noop });
  const described = QUICK.map((it) => { const m = html(h(ConceptQuickItem, qp(it))); return [count(m, `id="concept-stem-${it.id}"`), count(m, `aria-describedby="concept-stem-${it.id}"`)]; });
  check("every quick field is described by its stem (the focus lands in it): line, sentence, lines ×2, the choice group, the statement's group and reason",
    eq(described, [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 2]]), JSON.stringify(described));
  // [design pass, 2026-12-30] his answer is in: an empty field says so, an unpressed „geraten“ closes — never while he answers or it is checked
  const quickOf = (it: RundeItemView, o: Partial<ConceptQuickItemProps>) => html(h(ConceptQuickItem, { ...qp(it), readOnly: true, ...o }));
  const typed = QUICK.filter((it) => it.answerMode !== "choice"), flagged = { ...QUICK[0], confidenceMode: "guess_flag" as const };
  check("answered: every text field's placeholder is „Ohne Antwort“ (EN “No answer”), marked data-unanswered; checking keeps its prompt and no mark",
    typed.every((it) => { const m = quickOf(it, { answered: true }); return count(m, 'placeholder="Ohne Antwort"') === count(m, "data-unanswered=") && m.includes("data-unanswered=") && count(m, "placeholder=") === count(m, "data-unanswered="); })
    && quickOf(QUICK[0], { answered: true, language: "english" }).includes('placeholder="No answer"')
    && typed.every((it) => !quickOf(it, {}).includes("data-unanswered") && !quickOf(it, {}).includes("Ohne Antwort")));
  check("answered: „geraten“ closes only when it was not pressed, and only once the answer is in",
    quickOf(flagged, { answered: true }).includes("guess-gone") && !quickOf(flagged, { answered: true, draft: { guessed: true } }).includes("guess-gone") && !quickOf(flagged, {}).includes("guess-gone"));
  const fields = QUICK.map((it) => elements(ConceptQuickItem(qp(it))).filter((e) => e.type === "input" || e.type === "textarea" || e.type === AutoGrowTextarea));
  check("…and every field of every answer mode blocks paste and drop (anti-cheat, src/components/AGENTS.md)",
    eq(fields.map((f) => f.length), [1, 1, 1, 1, 0, 1]) && fields.flat().every((f) => f.props.onPaste === sentinel && f.props.onDrop === sentinel));
  const CHAIN = item("q-ch", { family: "chain", answerMode: "chain", gradedBy: "pro", confidenceMode: "three", headerLecture: "", text: "Eine Studie vergleicht zwei Lehrmethoden.",
    chain: { stepCount: 2, step: { key: "s1", prompt: "Welche Hypothese prüft die Studie?" } } });
  const sheet = { individualAnswers: {}, setIndividualAnswers: noop, blockAnswerPaste: sentinel, chemEnabled: false } as unknown as ConceptDeskBundle["sheet"];
  const dp: ConceptDeepItemProps = { item: CHAIN, idx: 0, sheet, language: "german", readOnly: false, step: { key: "s1", prompt: "Welche Hypothese prüft die Studie?" }, doneSteps: [], hasAnswer: false, onConfidence: noop, fieldRef: noop, unsureRef: { current: null } };
  const chainHtml = html(h(ConceptDeepItem, dp));
  const step = elements(ConceptDeepItem(dp)).filter((e) => e.type === AutoGrowTextarea);
  check("a chain step's field is described by the case and the step's prompt, and blocks paste and drop",
    chainHtml.includes('id="concept-case-q-ch"') && chainHtml.includes('id="concept-step-q-ch"') && chainHtml.includes('aria-describedby="concept-case-q-ch concept-step-q-ch"')
    && step.length === 1 && step[0].props.onPaste === sentinel && step[0].props.onDrop === sentinel);
  const r: RundeView = { ...RUNDE, items: [QUICK[1], QUICK[0]], queue: ["q-sent", "q-line"] };
  const run = (...events: RundeEvent[]) => events.reduce(rundeReducer, INITIAL_RUNDE_STATE);
  const controls = { start: noop, resume: noop, submit: noop, study: noop, next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: noop, openResult: noop,
    setDraft: noop, override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: noop, confirmImage: null } as RundeControls;
  const runde = (state: RundeState) => html(h(ConceptRunde, { state, controls, drafts: {}, sheet, language: "german", openResultId: null }));
  const answering = run({ type: "load" }, { type: "loaded", runde: r });
  const pending = attempt({ id: "a-s", itemId: "q-sent", deep: null, state: "pending", countsAs: "pending", gradedBy: "micro", label: { moduleCode: "STAT2", family: "deep", concept: null } });
  const sent = rundeReducer(rundeReducer(answering, { type: "submit" }), { type: "answered", res: { attempt: pending, queue: ["q-line"], appended: [] } });
  const live = '<p class="sr-only" role="status" aria-live="polite">';
  check("the Runde's status is mounted with it: empty while he answers, „Abgegeben — wird bewertet.“ once sent (the visible card no status of its own)",
    runde(answering).includes(`${live}</p>`) && sent.phase === "sent" && runde(sent).includes(`${live}Abgegeben — wird bewertet.</p>`)
    && /<div class="card-surface[^"]*">Abgegeben — wird bewertet\. Weiter/.test(runde(sent)));
  const summary = html(h(ConceptRundeSummary, { runde: { ...r, queue: [], summary: { minutes: 9, firstTry: 2, total: 2, relearned: 0, deepGraded: 0, deepPending: 0, ungraded: 0, sure: { n: 0, right: 0 }, next: null } },
    language: "german", actions: controls, trust: null, openResultId: null, onOpenResult: noop, onNextRunde: noop, onBackToDay: noop }));
  check("„Runde fertig“ can take the focus (tabindex -1, data-runde-heading): it is read out when the Runde ends", /<h2 tabindex="-1" data-runde-heading=""[^>]*>Runde fertig<\/h2>/.test(summary));
}

// §5 trust statuses mounted with their trigger; the result chip's tooltip (P10R2-UI-11, -RT-08)
console.log("§5 trust, the result chip");
{
  const actions: AttemptActions = { override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: noop };
  const first = (node: ReactNode) => ((node as El).props.children as ReactNode[])[0] as El;
  const menu = (reported: boolean) => first(ConceptReportMenu({ itemId: "I5", attemptId: "A1", beforeAnswer: false, reported, language: "german", actions, trust: null }));
  check("the report's thanks: the same <p role=\"status\"> before and after (empty, sr-only → „Danke — …“), so it is spoken",
    menu(false).type === "p" && menu(false).props.role === "status" && menu(false).props.className === "sr-only" && menu(true).type === "p" && menu(true).props.role === "status"
    && renderToStaticMarkup(menu(true)).includes("Danke — die Frage zählt nicht und wird geprüft."));
  const appealable = attempt({ id: "A1", appealAllowed: true });
  const form = (a = appealable) => first(ConceptAppealForm({ attempt: a, language: "german", actions, trust: null }));
  const filed = form({ ...appealable, appealAllowed: false, appeal: { state: "pending", source: null, cardPatched: false } });
  check("the appeal's state: the same <div role=\"status\"> before and after it is filed („Einspruch wird geprüft…“)",
    form().type === "div" && form().props.role === "status" && form().props.className === "sr-only" && filed.type === "div" && filed.props.role === "status"
    && renderToStaticMarkup(filed).includes("Einspruch wird geprüft…"));
  const open = renderToStaticMarkup(h(ConceptDeepResult, { attempt: attempt(), deep: attempt().deep, label: "Varianz", language: "german", open: true, actions, trust: null }));
  check("the open result names no model and no card chip (D6: the verdict and the PDF only), and has no tooltip whose Escape would pause the Runde",
    !open.includes("bewertet von") && !open.includes("Rev. 1") && !open.includes("display:contents"), open);
}

// §6 every request through the routes carries its timeout (P10R2-COR-08; the polls: tests/test-concept-ui-hooks-2.ts §7)
async function routes() {
  console.log("§6 timeouts through the routes");
  installFetch();
  const desk = renderHook(params({ initialConceptDeck: teamDeck(dayView({ results: [attempt({ id: "A5" })] })) })).conceptDesk;
  if (!desk) throw new Error("team: no desk bundle");
  let r = await record(() => desk.runde.controls.openResult("A5"));
  // the deck's GET is the ladder's own refetch (useConceptDesk › fetchDeck, unchanged since a190c7e): no Runde request
  check("a tap („seen“), then the deck", eq(r.calls.map((x) => x.url), ["/api/concepts/attempts/A5", "/api/concepts/deck"]) && r.signals[0] === true, show(r));
  r = await record(() => { desk.queue.stop("L1"); desk.queue.stop("L1"); });
  check("a queue control, then the deck", eq(r.calls.map((x) => x.url), ["/api/concepts/queue", "/api/concepts/deck"]) && r.signals[0] === true, show(r));
  r = await record(() => desk.runde.controls.appeal("A5", "Folie 4 nennt die Varianz."), except((x) => x.url === "/api/concepts/attempts/A5", { status: 409, body: { error: "appeal" } }));
  check("an appeal and its read-back after a 409", eq(r.calls.map((x) => x.method), ["POST", "GET"]) && r.signals.every(Boolean), show(r));
  r = await record(() => desk.runde.controls.start("3|Statistik II#2@2026-11-10"), serve);
  check("a start", r.calls.length >= 1 && r.signals[0] === true, show(r));
}

void routes().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptui (day 3): all checks passed");
});
