// @suite conceptlibrary
// Konzept-Lernen team engine — the Runde split and the mock sitting (book §6.4, §6.5, App. A „mock“; P13 S8, part 1); statistics fixtures.
/* §1 study renders = 47e765c (sha256; oracle: 47e765c's tree rendered with the §0 block, as test-concept-ui-hooks-2.ts §9; a result's three
 *   — opened, the summary, the rail — re-pinned for D6 [owner 2026-10-23]: its verdict word and the slide's words, no card, no %;
 *   the bar's phone offset in the Fokusmodus [owner 2026-10-24] re-pinned 0–5, 9, 10; SY3's sentence pills, SY6's one spinner class
 *   re-pinned 0, 5, 11; SY4/5 + review 0–6, 9–11; B1V 0–6;
 *   polish P2 [owner 2026-11-30] re-pinned 0–5: the item dealt — a keyed `<div class="tab-panel-in">` inside `<div inert>`, the chips row's `tab-panel-in`;
 *   polish P4 [owner 2026-11-30] re-pinned 11: the checking spinner's `is-lead` (in the padding, the label keeps its place);
 *   polish P5 [owner 2026-11-30] re-pinned 1: the pass lands as a stamp — the surface's ` relative isolate`, its `<span class="verdict-develop">`,
 *   the check's `verdict-stamp`, the word's `verdict-word`;
 *   polish P7 [owner 2026-11-30] re-pinned 0–5: the line under the header, last in it — `<div aria-hidden="true" class="runde-line basis-full
 *   order-2"><div style="transform:scaleX(…)"></div></div>` (0 or 0.5 here); none in a sitting, none on the early summary (6);
 *   polish P8 [owner 2026-11-30] re-pinned 6: „Runde fertig“ gets its mark — `<span aria-hidden="true" class="runde-done-mark" data-done="">`
 *   after the heading, the facts' room kept (` min-h-[1lh]`, now always there), its lines' `tab-panel-in`) · §2 sitting
 * · §3 bar, rail · §4 „Antwort speichern“ · §5 pressed (a probe, below). Part 2: tests/test-concept-library-11.ts. */
import { createHash } from "node:crypto";
import { act, createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDeepItem } from "../src/components/concepts/ConceptDeepItem";
import { ConceptMockConfirm, ConceptMockSitting, mockAnsweredIds, mockOpenCount } from "../src/components/concepts/ConceptMockSitting";
import { ConceptRunde, type ConceptRundeProps } from "../src/components/concepts/ConceptRunde";
import { ConceptRundeBar } from "../src/components/concepts/ConceptRundeBar";
import { ConceptRundeRail } from "../src/components/concepts/ConceptRundeRail";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { progressOf } from "../src/lib/concepts/runde-results";
import { INITIAL_RUNDE_STATE, rundeReducer, type RundeControls, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView, RundeItemView, RundeView, VerdictView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
/** Visible text of markup (tags out, entities decoded, whitespace — the narrow no-break space too — one space). */
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const html = (n: ReactElement) => renderToStaticMarkup(n);
const count = (s: string, x: string) => s.split(x).length - 1;
const calls: string[] = [];
const rec = (name: string) => (...a: unknown[]) => { calls.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`); };

// §0 FIXTURES (module M5 Statistik II) — the oracle reads this block verbatim
const noop = () => {};
const item = (id: string, o: Partial<RundeItemView>): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const deepView = (mastery: number): DeepGradeView => ({
  mastery, verdict: "pass", audit: "none", cardRev: 2, pages: [4],
  sources: [{ lectureId: "l2", lectureNo: 2, lectureTitle: "Streuungsmaße", moduleCode: "M5", sourceId: null, page: 4, anchor: "Die Wurzel hebt die Quadrierung auf.", anchorKind: "text" }],
});
const RC = item("rc", { text: "Wie heißt die mittlere quadratische Abweichung?", headerLecture: "VL 2 · Streuungsmaße", intake: true, criterion: { need: 2, have: 0 }, examFormat: true, refresh: true });
const FC = item("fc", { family: "forward_cue", answerMode: "sentence", gradedBy: "flash", text: "Was beschreibt die Standardabweichung?" });
const IM = item("im", { text: "Wie heißt der Kennwert in Abbildung 3?", imageCheck: { factId: "f-fig3", page: 7 } });
const DP = item("dp", { family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", headerLecture: "", headerConcept: "Standardabweichung", depth: 1,
  text: "Erkläre, warum die Standardabweichung die Einheit der Daten hat.", rubricHeadings: ["Definition", "Einheit"] });
const CH = item("ch", { family: "chain", answerMode: "chain", gradedBy: "pro", confidenceMode: "three", headerLecture: "", text: "Zwei Lehrmethoden, 40 Klausurpunkte.",
  chain: { stepCount: 2, step: { key: "s1", prompt: "Formuliere die Hypothesen." } } });
const runde = (items: RundeItemView[], o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "M5|2026-11-10|1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T09:00:00.000Z", startedAt: "2026-11-10T09:00:00.000Z",
  endsAt: null, predicted: null, items, queue: items.map((i) => i.id), attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]) => events.reduce(rundeReducer, s);
const start = (r: RundeView, ...events: RundeEvent[]) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r }, ...events);
const att = (id: string, itemId: string, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "r1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct", verdict: null, micro: null,
  deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "reverse_cue", concept: null }, gradedAt: null, seen: false, ...o,
});
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const answered = (attempt: AttemptView, queue: string[]): RundeEvent => ({ type: "answered", res: { attempt, queue, appended: [] } });
const controls = (confirmImage: RundeControls["confirmImage"] = null): RundeControls => ({
  override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: rec("closeTrust"), start: noop, resume: noop, submit: rec("submit"), study: noop,
  next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: rec("goto"), openResult: noop, setDraft: noop, confirmImage,
});
const sheet = (answers: Record<string, string> = {}) => ({
  individualAnswers: answers, setIndividualAnswers: noop, answerSketches: {}, setAnswerSketches: noop, openScribbles: {}, setOpenScribbles: noop,
  insertIntoAnswer: noop, scribbleEnabled: false, interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" },
  symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop, symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [],
  chemEnabled: false, blockAnswerPaste: noop, answerElsRef: { current: {} }, lastAnswerTaskRef: { current: null }, revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop,
}) as unknown as ConceptDeskBundle["sheet"];
const DP_GRADED = att("a-dp", "dp", { deep: deepView(72), gradedBy: "deep", label: { moduleCode: "M5", family: "deep", concept: "Standardabweichung" } });
const STEP1 = att("a-ch1", "ch", { state: "pending", gradedBy: "deep", countsAs: "pending", label: { moduleCode: "M5", family: "chain", concept: null },
  next: { stepId: "s2", text: "Wähle einen passenden Test.", reference: "Referenz: t-Test (S. 12)" } });
const sLanded = run(start(runde([DP, RC]), answered({ ...DP_GRADED, state: "pending", deep: null, countsAs: "pending" }, ["rc"])), { type: "next" }, { type: "landed", attempts: [DP_GRADED] });
const sChain = start(runde([CH, RC]), answered(STEP1, ["ch", "rc"]));
type RO = { drafts?: ConceptRundeProps["drafts"]; answers?: Record<string, string>; language?: string; openResultId?: string; tap?: boolean };
const rundeEl = (state: RundeState, o: RO = {}, mock?: ConceptRundeProps["mock"]) => h(ConceptRunde, {
  state, controls: controls(o.tap ? noop : null), drafts: o.drafts ?? {}, sheet: sheet(o.answers), language: o.language ?? "german", openResultId: o.openResultId ?? null, ...(mock ? { mock } : {}),
});
const railEl = (state: RundeState, language = "german", onGoto?: (id: string) => void) => h(ConceptRundeRail, { state, language, openResultId: null, onOpenResult: noop, ...(onGoto ? { onGoto } : {}) });
const barEl = (o: Partial<Parameters<typeof ConceptRundeBar>[0]>) => h(ConceptRundeBar, { language: "german", showCheck: true, canCheck: true, checking: false, armed: false, sticky: true, onCheck: noop, onDontKnow: noop, onEnd: noop, ...o });
const deepProps = (o: Partial<Parameters<typeof ConceptDeepItem>[0]>): Parameters<typeof ConceptDeepItem>[0] => ({
  item: DP, idx: 0, sheet: sheet(), language: "german", readOnly: false, step: null, doneSteps: [], hasAnswer: true, onConfidence: noop, fieldRef: noop, unsureRef: noop, ...o,
});
const STUDY: [string, () => ReactElement][] = [
  ["Runde: a line item, chips, „Erst ansehen“, a draft", () => rundeEl(start(runde([RC, FC])), { drafts: { rc: { text: "Varianz" } } })],
  ["Runde: a verdict with the picture tap", () => rundeEl(start(runde([IM, RC]), answered(att("a-im", "im", { verdict: verdict() }), ["rc"])), { tap: true })],
  ["Runde: the picture tap answering, English", () => rundeEl(start(runde([IM])), { tap: true, language: "english" })],
  ["Runde: a deep sheet with an answer", () => rundeEl(start(runde([DP])), { answers: { dp: "Weil die Wurzel die Quadrierung aufhebt." } })],
  ["Runde: a chain's second step", () => rundeEl(sChain, { answers: { ch: "Ein t-Test." } })],
  ["Runde: a landed result opened", () => rundeEl(sLanded, { openResultId: "a-dp" })],
  ["Runde: the summary", () => rundeEl(run(sLanded, { type: "ended", runde: { ...(sLanded.runde as RundeView), queue: [], summary: {
    minutes: 9, firstTry: 1, total: 2, relearned: 0, deepGraded: 1, deepPending: 0, ungraded: 0, sure: { n: 0, right: 0 }, next: null } } }))],
  ["rail: a landed deep grade", () => railEl(sLanded)],
  ["rail: a chain mid-way, English", () => railEl(sChain, "english")],
  ["bar: quick, floating", () => barEl({})],
  ["bar: deep, armed, English", () => barEl({ language: "english", showCheck: false, armed: true })],
  ["bar: checking, in the flow", () => barEl({ checking: true, sticky: false })],
  ["deep item: a sheet with an answer", () => h(ConceptDeepItem, deepProps({ sheet: sheet({ dp: "Weil die Wurzel die Quadrierung aufhebt." }) }))],
  ["deep item: a chain's second step", () => h(ConceptDeepItem, deepProps({ item: CH, idx: 1, step: { key: "s2", prompt: "Wähle einen passenden Test." },
    doneSteps: [{ prompt: "Formuliere die Hypothesen.", reference: "H0: μ1 = μ2" }], hasAnswer: false }))],
];
// END FIXTURES
// [2026-11-29] v1 left: QuizTaskCard lost v1's invisible interactive-mode focus ring and its „oder diktiere im interaktiven
// Modus“ placeholder, so the two deep sheets (3, 12) moved — checked: with both put back they hash as before.
// [2026-12-01] „Runde beenden“ left the study bar [owner]: the six Runde renders with a bar (0–5) and the three bar renders
// (9–11) moved — checked over 64 prop combinations: the new bar is the old one minus exactly that button, a mock's
// „Speichern … Abgeben“ bar is byte-identical.
// [2026-12-02] finishing touches [owner]: the four Runde renders with a quick item on screen (0, 1, 2, 5) and the two study
// rails (7, 8) moved — checked: with the stem's old class string (`quiz-guard text-[15px] text-ink-900 whitespace-pre-wrap
// leading-[1.65] mb-5`) and the rail's module tag put back, all fourteen hash as before. The stem is now sized by its length
// (`ConceptQuickItem.tsx › stemSize`), and a one-module rail names the family alone.
// [2026-12-30] design pass [owner: „focus on design and just overall feel“]: the slide's sentence is the text of a result (the
// display face, full ink), its slide line the caption, the neutral headline a label (1, 5, 6), the appeal in the trust row, an
// unpressed „geraten“ closing under the verdict; the rail's open items one row per kind with a count (8). Every render without a
// result — the question screens 0, 2, 3, 4, the bars 9–11, the sheets 12, 13 — hashes as before.
const ORACLE = "c40e05676572300d,65baa37efbe6fc77,35cd19a85ac9678b,53d7887e5c538717,5e6258cd6c56a578,e623e51a76e231f8,23dd21bbdff8b4f2,5c176e2a552e86c5,00e0ba5f660f25dd,010173d940d08f31,79e174276f7771cf,3d60e0a6a67a0933,c60f627c8711b1c6,1b7595612e8137ae".split(",");

// §1 study renders = 47e765c's (ConceptRunde's header and picture tap moved out; 2026-11-29 the two sheets with an answer
// re-pinned: their answer card lost the R pill)
console.log("§1 study renders = 47e765c");
const sha = (n: ReactElement) => createHash("sha256").update(renderToStaticMarkup(n)).digest("hex").slice(0, 16);
STUDY.forEach(([name, el], i) => { const got = sha(el()); check(name, got === ORACLE[i], got); });
const MOCK: NonNullable<ConceptRundeProps["mock"]> = { remainingMs: 125_000, submitting: false, onConfirmSubmit: rec("confirm"), onCancelSubmit: rec("cancel"), onSubmit: rec("submitMock") };
check("…a study Runde given `mock`, a study rail given `onGoto`: unchanged (both need mode \"mock\")",
  sha(rundeEl(start(runde([RC, FC])), { drafts: { rc: { text: "Varianz" } } }, MOCK)) === ORACLE[0] && sha(railEl(sLanded, "german", noop)) === ORACLE[7]);

// the sitting: four exam-format items, a frozen queue, sealed answers
const none = { confidenceMode: "none" as const, examFormat: true };
const MQ = [
  item("q1", { ...none, text: "Wie heißt der mittlere Wert einer geordneten Reihe?", intake: true, criterion: { need: 2, have: 0 }, refresh: true }),
  item("q2", { ...none, family: "single_choice", answerMode: "choice", text: "Welches Streuungsmaß hat die Einheit der Daten?",
    options: [{ key: "A", text: "Varianz" }, { key: "B", text: "Standardabweichung" }, { key: "C", text: "Variationskoeffizient" }] }),
  item("q3", { ...none, family: "statement", answerMode: "verdict", gradedBy: "flash", text: "Die Varianz kann negativ sein.", statement: "Die Varianz kann negativ sein." }),
  item("q4", { ...none, family: "deep", answerMode: "sheet", gradedBy: "pro", headerLecture: "", headerConcept: "Standardabweichung", depth: 1, text: "Erkläre die Einheit der Standardabweichung." }),
];
const Q = MQ.map((i) => i.id);
const mockRunde = (o: Partial<RundeView> = {}) => runde(MQ, { id: "m1", mode: "mock", endsAt: "2026-11-10T10:30:00.000Z", predicted: 70, ...o });
const sealed = (id: string, itemId: string) => att(id, itemId, { rundeId: "m1", state: "sealed", countsAs: "pending" });
const sM0 = start(mockRunde());
const sM1 = run(sM0, answered(sealed("a1", "q1"), Q));
const sM2 = run(sM1, { type: "goto", itemId: "q1" });
const sMC = run(sM1, { type: "confirmSubmit" });
const sMD = run(sM1, { type: "goto", itemId: "q4" });
const mockEl = (state: RundeState, mock = MOCK, o: RO = {}) => rundeEl(state, o, mock);

// §2 the sitting
console.log("§2 the sitting");
const m1 = html(mockEl(sM1));
check("a sealed answer moves on: „Pause M5 · Probeklausur 2 von 4“, „02:05 übrig“ as a timer (not live), the region „Probeklausur M5“",
  sM1.cursor === "q2" && sM1.statuses.q1 === "sent" && plain(m1).startsWith("Pause M5 · Probeklausur 2 von 4 02:05 übrig Übersicht Abgeben") && /<p role="timer"[^>]*>02:05 übrig<\/p>/.test(m1)
  && m1.includes('aria-label="Probeklausur M5"'), plain(m1).slice(0, 90));
const done1 = html(rundeEl(run(start(runde([FC])), answered(att("a-fc", "fc", { verdict: verdict() }), []), { type: "next" })));
check("polish P7: the line under the header is a study Runde's — none in a sitting; on the summary only complete (full), none after an early end",
  !m1.includes("runde-line") && done1.includes('<div aria-hidden="true" class="runde-line basis-full order-2"><div style="transform:scaleX(1)"></div></div></header>')
  && !html(STUDY[6][1]()).includes("runde-line") && plain(done1).startsWith("Pause M5 1 von 1 M5 Runde fertig"), plain(done1).slice(0, 60));
const wait1 = html(rundeEl(run(start(runde([FC])), answered(att("a-fc", "fc", { state: "pending", countsAs: "pending", gradedBy: "micro", verdict: verdict(), label: { moduleCode: "M5", family: "forward_cue", concept: null } }), []), { type: "next" })));
check("polish review: while the summary waits for a grade the line keeps its place, one step short (here 0 of 1), so nothing mounts when „Runde fertig“ comes",
  wait1.includes('class="runde-line basis-full order-2"><div style="transform:scaleX(0)"></div></div></header>') && plain(wait1).startsWith("Pause M5 1 von 1 M5 Wird noch bewertet …"), plain(wait1).slice(0, 60));
check("…no family, lecture or „+k nochmal“ though the frozen queue lists q1 (progressOf: +1); the number is the item's own (q1: „1 von 4“)",
  progressOf(sM1)?.again === 1 && !/nochmal|Kurzfrage|VL 2/.test(plain(m1)) && plain(html(mockEl(sM2))).includes("Probeklausur 1 von 4"));
calls.length = 0;
const up = html(mockEl(sM1, { ...MOCK, remainingMs: 0 }));
check("9 s: „00:09 übrig“, the status mounted empty; at 0 (and −3 s) „Zeit um — abgeben?“, said once, nothing sent",
  plain(html(mockEl(sM1, { ...MOCK, remainingMs: 9_000 }))).includes("00:09 übrig") && m1.includes('<span class="sr-only" role="status" aria-live="polite"></span>')
  && /<p role="timer"[^>]*>Zeit um — abgeben\?<\/p>/.test(up) && count(up, 'role="status" aria-live="polite">Zeit um — abgeben?<') === 1
  && html(mockEl(sM1, { ...MOCK, remainingMs: -3_000 })) === up && calls.length === 0, calls.join());
check("no timer without an end; English „02:05 left“, „Time's up — submit?“", !html(mockEl(sM1, { ...MOCK, remainingMs: null })).includes('role="timer"')
  && plain(html(mockEl(sM1, MOCK, { language: "english" }))).includes("02:05 left") && plain(html(mockEl(sM1, { ...MOCK, remainingMs: 0 }, { language: "english" }))).includes("Time's up — submit?"));
const m0 = plain(html(mockEl(sM0)));
check("a mock item's only chip is „Klausurformat“ (no intake, criterion, refresh chip; no „Erst ansehen“)",
  m0.includes("Klausurformat") && !["Neu", "richtig", "Auffrischung", "Erst ansehen"].some((t) => m0.includes(t)), m0.slice(0, 120));
check("a sitting has no „… kurz verzögern“ line (its row stands there); a study Runde keeps it",
  !plain(html(mockEl(start(mockRunde({ gradingDelayed: true }))))).includes("verzögern") && plain(html(rundeEl(start(runde([RC], { gradingDelayed: true }))))).includes("verzögern"));
const bare = plain(html(rundeEl(sM1)));
check("counter-case: a mock Runde without `mock` gets no sitting frame (no timer, „Übersicht“; the family in the header)",
  !/übrig|Übersicht|Probeklausur/.test(bare) && bare.startsWith("Pause M5 · Einfachwahl"), bare.slice(0, 80));
check("mockAnsweredIds counts the item on screen by its answer; mockOpenCount leaves a reported one out", [...mockAnsweredIds(sM2.runde as RundeView)].join() === "q1"
  && sM2.statuses.q1 === "current" && mockOpenCount(sMC.runde as RundeView, sMC.statuses) === 3 && mockOpenCount(sMC.runde as RundeView, { ...sMC.statuses, q3: "void" }) === 2);
const mc = html(mockEl(sMC));
check("„Abgeben“: the item stays, inert, above „3 unbeantwortet — trotzdem abgeben?“ (focusable) · „Abgeben“ · „Weiter bearbeiten“; no bar",
  sMC.phase === "confirmSubmit" && mc.includes('<div inert="">') && mc.indexOf("Welches Streuungsmaß") < mc.indexOf("3 unbeantwortet") && /<p id="[^"]+" tabindex="-1" data-mock-confirm=""/.test(mc)
  && plain(mc).endsWith("3 unbeantwortet — trotzdem abgeben? Abgeben Weiter bearbeiten") && !plain(mc).includes("Weiß ich nicht") && count(plain(mc), "Abgeben") === 1, plain(mc).slice(-90));
const allIn = run(sM1, ...["q2", "q3", "q4"].map((q) => answered(sealed(`a-${q}`, q), Q)), { type: "confirmSubmit" });
check("all answered: „Alles beantwortet — jetzt abgeben?“; English; submitting: its „Abgeben“ busy",
  plain(html(mockEl(allIn))).includes("Alles beantwortet — jetzt abgeben?") && plain(html(mockEl(sMC, MOCK, { language: "english" }))).endsWith("3 unanswered — submit anyway? Submit Keep working")
  && /<button type="button" aria-busy="true" aria-disabled="true"[^>]*><span aria-hidden="true"[^>]*animate-spin/.test(html(mockEl(sMC, { ...MOCK, submitting: true }))));

// §3 bar and rail
console.log("§3 bar and rail");
const bar = plain(m1.match(/<div class="card-surface-elevated px-4[\s\S]*?<\/div><\/div>/)?.[0] ?? "");
check("a mock's bar: „Speichern“ · „Weiß ich nicht“ · „Abgeben“ (aria-label too); without the labels a study Runde's „Prüfen“ · „Weiß ich nicht“ and no end button; English",
  bar === "Speichern Weiß ich nicht Abgeben" && m1.includes('aria-label="Abgeben"') && plain(html(barEl({}))) === "Prüfen Weiß ich nicht"
  && plain(html(barEl({ language: "english", endLabel: "Submit", checkLabel: "Save" }))) === "Save I don't know Submit", bar);
const railText = plain(html(railEl(sM1, "german", noop)));
check("the rail in a mock (onGoto): „Übersicht 1/4“, „Aufgabe n“ buttons — answered ✓, open ○, the current marked; without onGoto today's",
  railText === "Übersicht 1/4 ✓ Aufgabe 1 beantwortet Aufgabe 2 offen Aufgabe 3 offen Aufgabe 4 offen" && count(html(railEl(sM1, "german", noop)), 'aria-current="step"') === 1
  && plain(html(railEl(sM1))).startsWith("Diese Runde"), railText);
check("…a reported item „zählt nicht“; English", plain(html(railEl(run(sM1, { type: "reported", itemId: "q3", queue: null }), "german", noop)))
  .includes("Aufgabe 3 zählt nicht") && plain(html(railEl(sM1, "english", noop))).startsWith("Overview 1/4 ✓ Question 1 answered Question 2 open"));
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
const btn = (t: ReactNode, text: string) => btns(t).find((b) => say(b.props.children) === text || b.props["aria-label"] === text);
const railRows = (s: RundeState) => { const r = ConceptRundeRail({ state: s, language: "german", openResultId: null, onOpenResult: noop, onGoto: rec("goto") }) as El; return btns((r.type as (p: P) => ReactNode)(r.props)); };
calls.length = 0;
railRows(sM1).forEach((b) => (b.props.onClick as () => void)());
const jumps = calls.join(" ");
calls.length = 0;
railRows(sMC).forEach((b) => (b.props.onClick as () => void)());
check("a row jumps while he answers; while confirming the rows rest (aria-disabled, nothing sent)", jumps === 'goto("q1") goto("q2") goto("q3") goto("q4")'
  && calls.length === 0 && railRows(sMC).every((b) => b.props["aria-disabled"] === true) && railRows(sM1).every((b) => b.props["aria-disabled"] === undefined), jumps);

// §4 „Antwort speichern“
console.log("§4 Antwort speichern");
const md = html(mockEl(sMD));
check("a mock's deep item: „Antwort speichern“ for the confidence group — disabled without an answer, live with one, busy while sent; EN",
  /<button type="button" disabled=""[^>]*>Antwort speichern<\/button>/.test(md) && !md.includes("data-confidence") && !md.includes("wie sicher")
  && /<button type="button" class="btn-primary[^>]*>Antwort speichern</.test(html(mockEl(sMD, MOCK, { answers: { q4: "x" } })))
  && /aria-busy="true"[^>]*><span aria-hidden="true"[^>]*animate-spin[^>]*><\/span>Antwort speichern/.test(html(mockEl(run(sMD, { type: "submit" }), MOCK, { answers: { q4: "x" } })))
  && plain(html(mockEl(sMD, MOCK, { language: "english" }))).includes("Save answer"));
const ref = { current: null };
const saveTree = ConceptDeepItem(deepProps({ item: MQ[3], unsureRef: ref, onSave: noop })) as ReactNode;
check("⌘/Ctrl+Enter lands on it: it holds unsureRef, outside [data-confidence]", btns(saveTree).some((b) => b.props.ref === ref && say(b.props.children) === "Antwort speichern")
  && !els(saveTree).some((e) => "data-confidence" in e.props));

// §5 pressed: a probe — react-dom/client on a fake container; the view is called inside it, its element tree kept, nothing mounted
const press = async (e?: El) => { await act(async () => { (e?.props.onClick as (() => void) | undefined)?.(); }); };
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
const sitting = (s: RundeState, confirming: boolean) => () => ConceptMockSitting({ runde: s.runde as RundeView, cursor: s.cursor, statuses: s.statuses, remainingMs: 125_000,
  confirming, language: "german", onGoto: rec("goto"), onConfirmSubmit: rec("confirm"), onCancelSubmit: rec("cancel") });

async function pressed(): Promise<void> {
  console.log("§5 pressed");
  await probe(sitting(sM2, false), async (tree) => {
    const closed = btn(tree(), "Übersicht")?.props["aria-expanded"] === false && !els(tree()).some((e) => e.type === "ol");
    await press(btn(tree(), "Übersicht"));
    const grid = btns(els(tree()).find((e) => e.type === "ol"));
    calls.length = 0;
    await press(grid[2]);
    await press(btn(tree(), "Abgeben"));
    const sent = calls.join(" ");
    await press(btn(tree(), "Übersicht"));
    check("„Übersicht“ opens a grid (aria-current on screen, answered ✓); a number → onGoto, „Abgeben“ → onConfirmSubmit; a 2nd tap closes it",
      closed && grid.map((b) => say(b.props.children)).join("|") === "1✓ beantwortet|2 offen|3 offen|4 offen" && grid[0]?.props["aria-current"] === "step"
      && grid.slice(1).every((b) => b.props["aria-current"] === undefined) && sent === 'goto("q3") confirm()' && !els(tree()).some((e) => e.type === "ol"), `${grid.map((b) => say(b.props.children)).join("|")} ${sent}`);
  });
  await probe(sitting(sMC, true), async (tree) => {
    await press(btn(tree(), "Übersicht"));
    calls.length = 0;
    await press(btns(els(tree()).find((e) => e.type === "ol"))[3]);
    check("confirming: no „Abgeben“ in the row; a number → cancel, then goto", !btn(tree(), "Abgeben") && calls.join(" ") === 'cancel() goto("q4")', calls.join(" "));
  });
  for (const submitting of [false, true]) {
    await probe(() => ConceptMockConfirm({ runde: sMC.runde as RundeView, statuses: sMC.statuses, submitting, language: "german", onSubmit: rec("submitMock"), onCancelSubmit: rec("cancel") }), async (tree) => {
      calls.length = 0;
      for (const b of btns(tree())) await press(b);
      check(submitting ? "submitting: „Abgeben“ busy, both buttons send nothing" : "the confirm row: „Abgeben“ → onSubmit, „Weiter bearbeiten“ → onCancelSubmit",
        submitting ? calls.length === 0 && btns(tree())[0]?.props["aria-busy"] === true : calls.join(" ") === "submitMock() cancel()", calls.join(" "));
    });
  }
  const rundeTree = (state: RundeState, mock: ConceptRundeProps["mock"], drafts: ConceptRundeProps["drafts"] = {}) => () =>
    ConceptRunde({ state, controls: controls(), drafts, sheet: sheet({ q4: "Die Wurzel der Varianz.", dp: "x" }), language: "german", openResultId: null, ...(mock ? { mock } : {}) });
  for (const [state, mock] of [[sMD, MOCK], [start(runde([DP, RC])), undefined]] as const) {
    await probe(rundeTree(state, mock), async (tree) => {
      const deep = els(tree()).find((e) => e.type === ConceptDeepItem)?.props;
      const bar = els(tree()).find((e) => e.type === ConceptRundeBar)?.props;
      calls.length = 0;
      (deep?.onSave as (() => void) | undefined)?.();
      (bar?.onEnd as (() => void) | undefined)?.();
      check(mock ? "a mock's deep item saves: submit({itemId, confidence: null, …}); the bar's „Abgeben“ → onConfirmSubmit"
        : "counter-case: a study deep item gets no save; its bar has no end at all [owner, 2026-12-01]",
      mock ? calls.join(" ") === 'submit({"itemId":"q4","confidence":null,"guessed":false,"dontKnow":false}) confirm()' && bar?.endLabel === "Abgeben" && bar?.checkLabel === "Speichern"
        : deep?.onSave === undefined && bar?.onEnd === undefined && bar?.endLabel === undefined && bar?.checkLabel === undefined && calls.length === 0, calls.join(" "));
    });
  }
  await probe(rundeTree(run(sMD, { type: "submit" }), MOCK), async (tree) => {
    calls.length = 0;
    (els(tree()).find((e) => e.type === ConceptDeepItem)?.props.onSave as () => void)();
    check("…while its answer is on its way, a second save sends nothing", calls.length === 0, calls.join());
  });
  await probe(rundeTree(run(sM1, { type: "goto", itemId: "q2" }), MOCK, { q2: { choice: "B" } }), async (tree) => {
    const bar = els(tree()).find((e) => e.type === ConceptRundeBar)?.props;
    calls.length = 0;
    (bar?.onCheck as () => void)();
    check("a mock's quick item: „Speichern“ sends the answer as a check would, live once chosen",
      bar?.canCheck === true && calls.join() === 'submit({"itemId":"q2","confidence":null,"guessed":false,"dontKnow":false,"choice":"B"})', calls.join());
  });
}

pressed().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptlibrary (the Runde split, the mock sitting): all checks passed");
  process.exit(0);
}, (err) => { console.error(err); process.exit(1); });
