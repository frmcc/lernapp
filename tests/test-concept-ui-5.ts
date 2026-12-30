// @suite conceptui
// Konzept-Lernen team engine — the P11 visual-check fixes on the client (VIS11-1, -2, -4): a derived module code („S:…“,
// `src/lib/concepts/concept-facts.ts › moduleCodeOf`) never shows — the name stands in on every day, Runde and result surface, in
// both languages, while a real code keeps „{code} {name}“; a deep item is labelled by its form before its depth; the exam line
// projects the Kern cores of a module without T1 facts and nothing when no class counts. Pure, statistics fixtures (Statistik I).
// The server side, on an adopted ladder module: tests/test-concept-adopt-6.ts.
// SECTIONS (grep "^// §"): §1 module names · §2 the day · §3 the Runde · §4 labels by form · §5 the exam line
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayDetails } from "../src/components/concepts/ConceptDayDetails";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { ConceptRunde } from "../src/components/concepts/ConceptRunde";
import { ConceptRundeRail } from "../src/components/concepts/ConceptRundeRail";
import { ConceptRundeSummary } from "../src/components/concepts/ConceptRundeSummary";
import { ConceptSourceLine } from "../src/components/concepts/ConceptSourceLine";
import { ConceptVerdict } from "../src/components/concepts/ConceptVerdict";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { moduleCodeOf } from "../src/lib/concepts/concept-facts";
import { KIND_DEPTH_FORMS, ROUTE_FORMS, type DepthForm } from "../src/lib/concepts/concept-item-contract";
import {
  DERIVED_MODULE_PREFIX, FORM_LABEL, familyLabelOf, itemHeaderLabel, moduleLabel, moduleTag, resultHeadOf, resultToastText,
} from "../src/lib/concepts/concept-labels";
import type { LectureBuildView } from "../src/lib/concepts/library-views";
import { landedLine, resultLabel, resultName } from "../src/lib/concepts/runde-results";
import { INITIAL_RUNDE_STATE, rundeReducer, type AttemptActions, type RundeControls, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, ConceptDayView, DeepGradeView, ExamReadinessRow, RundeItemView, RundeSummary, RundeView, SourceRef } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]);
/** The text a reader sees: tags as spaces, entities decoded, whitespace collapsed. */
const text = (html: string) => decode(html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** Each <li>'s text, tags dropped. */
const lis = (html: string) => (html.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? []).map((li) => decode(li.replace(/<[^>]+>/g, "")).trim());
const NNBSP = String.fromCharCode(0x202f); // fmtPercent's German narrow no-break space
const noop = () => {};

// ── fixtures: Statistik I (a derived code), and M5 Statistik II (a real one) ──
const SUBJ = "Statistik I", CODE = moduleCodeOf(SUBJ);
/** The derived key never reaches the markup, in any case. */
const keyless = (html: string) => !html.includes(CODE) && !html.toLowerCase().includes("s:statistik");
const deepGrade = (mastery: number): DeepGradeView => ({ mastery, verdict: "pass", sources: [], audit: "none", cardRev: 0, pages: [4] });
const lbl = (o: Partial<AttemptView["label"]> = {}): AttemptView["label"] => ({ moduleCode: CODE, moduleName: SUBJ, family: "deep", concept: null, depth: 3, depthForm: "contrast", ...o });
const attempt = (o: Partial<AttemptView> = {}): AttemptView => ({
  id: "a-mittel", itemId: "tw-mittel", rundeId: "r1", state: "graded", regradable: false, gradedBy: "deep", confidence: "sure", guessed: false, dontKnow: false,
  countsAs: "correct", verdict: null, micro: null, deep: deepGrade(88), appeal: null, appealAllowed: true, retry: null, followUp: null, next: null,
  confidentError: "no", queuePos: null, label: lbl(), gradedAt: "2026-11-10T09:30:00.000Z", seen: false, ...o,
});
const rundeRow = (o: Partial<RundeSummary> = {}): RundeSummary => ({
  key: "2026-11-10:I:a", rundeId: null, moduleCode: CODE, moduleName: SUBJ, semester: 1, subjectMain: SUBJ, estMin: 12,
  counts: { quick: 0, deep: 4, set: 0, closed: 0, procedure: 0, retry: 0, integration: 0, relearn: 0 }, state: "planned", progress: null, examWindow: true, examFormat: false, ...o,
});
const build = (o: Partial<LectureBuildView> = {}): LectureBuildView => ({
  lectureId: "lec-streu", lectureTitle: "Streuungsmaße", lectureNo: 2, moduleCode: CODE, moduleName: SUBJ, runId: "run-streu", state: "running", done: 4, total: 19,
  stages: [{ key: "read", state: "done" }, { key: "build", state: "running" }, { key: "verify", state: "pending" }, { key: "quick", state: "pending" }, { key: "link", state: "pending" }, { key: "deep", state: "pending" }],
  notBefore: null, itemsLive: 0, commitRev: 0, message: "Karten werden gebaut … 4/19", tokens: { input: 1000, output: 500, byRole: [], budget: 300_000, overBudget: false }, ...o,
});
const exam = (o: Partial<ExamReadinessRow> = {}): ExamReadinessRow => ({
  moduleCode: CODE, moduleName: SUBJ, semester: 1, subjectMain: SUBJ, teil: 0, examId: "ex-i", label: "Klausur", date: "2026-11-20", daysUntil: 10, phase: "window",
  readiness: 59, reviewsSoFar: 0,
  projection: { high: 1, t2: 1, core: 0.59, targetHigh: 0.9, belowTarget: 4, factor: 1, estimate: true, units: { high: 0, t2: 0, core: 4 } },
  coverage: { t1Secure: 0, t1Total: 0, kernAtTarget: 0, kernTotal: 4, figurePagesOpen: 0 }, profile: "missing",
  mock: { state: "none", day: null, availableToday: false, predicted: null, actual: null, rundeId: null, mockId: null }, windowUnplaced: 0, dormant: false, ...o,
});
const dayOf = (o: Partial<ConceptDayView> = {}): ConceptDayView => ({
  day: "2026-11-10", budgetMin: 60, plannedMin: 24, doneMin: 0, overBudgetMin: 0, studyDay: true, offReason: null, weekdays: [60, 60, 60, 60, 60, 45, 0], kernCap: 4,
  lanes: { breadth: { budget: 30, used: 0 }, depth: { budget: 20, used: 24 }, format: { budget: 10, used: 0 } },
  runden: [rundeRow()], mix: [{ moduleCode: CODE, moduleName: SUBJ, plannedMin: 24, doneMin: 0, lanes: { breadth: 0, depth: 24, format: 0 } }],
  dropped: [], sweepOnly: [], demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 0, cap: 30, debt: [] }, exams: [], mock: null, upcomingMocks: [], proposals: [],
  taps: { figures: [], merges: [], kern: [] }, building: [build()], pendingGrades: 0, ungradedCount: 0, results: [attempt()], calibration7d: null,
  pendingIds: [], ungradedIds: [], lectureCount: 1, ...o,
});
const actions: AttemptActions = { override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: noop, closeTrust: noop };
const plan = (day: ConceptDayView, language = "german", o: Partial<ConceptDayPlanProps> = {}) => renderToStaticMarkup(h(ConceptDayPlan, {
  day, language, building: day.building, results: day.results, openResultId: null, trust: null, actions, onOpenResult: noop, onStart: noop, onResume: noop,
  onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop, ...o,
}));
const details = (day: ConceptDayView, language = "german") => renderToStaticMarkup(h(ConceptDayDetails, { day, language }));
/** The same day as the real code M5 names it (the counter-case). */
const realDay = (): ConceptDayView => dayOf({
  runden: [rundeRow({ moduleCode: "M5", moduleName: "Statistik II" })], mix: [{ moduleCode: "M5", moduleName: "Statistik II", plannedMin: 24, doneMin: 0, lanes: { breadth: 0, depth: 24, format: 0 } }],
  building: [build({ moduleCode: "M5", moduleName: "Statistik II" })], results: [attempt({ label: lbl({ moduleCode: "M5", moduleName: "Statistik II" }) })],
});

// §1 module names
console.log("§1 a derived module code never shows (VIS11-1)");
check(`the client's prefix is moduleCodeOf's: „${CODE}“, an empty and a long name's; an HMU code („M5 …“ → M5) is none`,
  CODE.startsWith(DERIVED_MODULE_PREFIX) && moduleCodeOf("").startsWith(DERIVED_MODULE_PREFIX) && moduleCodeOf("Wahrscheinlichkeitstheorie und Statistik").startsWith(DERIVED_MODULE_PREFIX)
  && moduleCodeOf("M5 Statistik II") === "M5", CODE);
const tags: [string, string | null | undefined, string][] = [
  [CODE, SUBJ, SUBJ], ["M5", "Statistik II", "M5"], ["STAT2", "Statistik II", "STAT2"], [CODE, "", ""], [CODE, undefined, ""], ["", SUBJ, SUBJ], [" M5 ", " Statistik II ", "M5"],
];
const tagMiss = tags.filter(([c, n, want]) => moduleTag(c, n) !== want).map(([c, n]) => [c, n, moduleTag(c, n)]);
check("moduleTag: a real or profile code itself; a derived one its name (nothing without one); no code the name", !tagMiss.length, tagMiss);
const labels: [string, string | null | undefined, string][] = [
  [CODE, SUBJ, SUBJ], ["M5", "Statistik II", "M5 Statistik II"], ["M5", "M5 Statistik II", "M5 Statistik II"], ["m5", "M5 Statistik II", "M5 Statistik II"],
  ["M5", "M50 Biostatistik", "M5 M50 Biostatistik"], ["Statistik II", "Statistik II", "Statistik II"], ["M5", "", "M5"], [CODE, "", ""],
];
const labelMiss = labels.filter(([c, n, want]) => moduleLabel(c, n) !== want).map(([c, n]) => [c, n, moduleLabel(c, n)]);
check("moduleLabel: „{code} {name}“ for a real code (counter-case); the name alone for a derived one or a name leading with its code",
  !labelMiss.length, labelMiss);
const toast = attempt();
check("a result's head and toast: „Statistik I · Abgrenzen“, „Ergebnis da: Statistik I · Abgrenzen — Richtig“ (EN „Contrast“, „Correct“; D6: no %)",
  resultHeadOf(lbl(), true) === "Statistik I · Abgrenzen" && resultToastText(toast, true) === "Ergebnis da: Statistik I · Abgrenzen — Richtig"
  && resultToastText(toast, false) === "Result ready: Statistik I · Contrast — Correct", resultToastText(toast, true));
check("…a real code „M5 · Abgrenzen“; a derived code without a name: no module; P10's bare label „M5 · Tiefenfrage“",
  resultHeadOf(lbl({ moduleCode: "M5" }), true) === "M5 · Abgrenzen" && resultHeadOf(lbl({ moduleName: undefined }), true) === "Abgrenzen"
  && resultHeadOf({ moduleCode: "M5", family: "deep", concept: null }, true) === "M5 · Tiefenfrage");
const micro = attempt({ deep: null, gradedBy: "micro", label: lbl({ family: "forward_cue", depth: null, depthForm: null }), micro: { ok: true } });
check("the live line: the toast's text for a deep grade, „Statistik I · Kurzfrage: Richtig“ for a micro one (its verdict word, D6)",
  landedLine(toast, true) === resultToastText(toast, true) && landedLine(micro, true) === "Statistik I · Kurzfrage: Richtig", landedLine(micro, true));

// §2 the day
console.log("§2 the day: Runden, „Heute nach Modul“, new results, „Im Bau“, „Heute nicht eingeplant“");
const dayDe = plan(dayOf()), dayEn = plan(dayOf(), "english");
check("no derived key anywhere on the day, German or English", keyless(dayDe) && keyless(dayEn));
check("the Runde row „Statistik I“ over „… · ≈ 12 Min“; „Heute nach Modul“ names „Statistik I“",
  /Statistik I<\/p><p[^>]*>[^<]* · <span class="whitespace-nowrap">≈ 12 Min<\/span><\/p>/.test(dayDe) && text(dayDe).includes("Heute nach Modul") && /Statistik I<\/span><span[^>]*>0 \/ 24 Min/.test(dayDe), text(dayDe).slice(0, 160));
check("a new result „Statistik I · Abgrenzen — Richtig“ (its verdict word, D6), „Ansehen: Statistik I · Abgrenzen“ (EN „View: … Contrast“)",
  dayDe.includes("Statistik I · Abgrenzen — Richtig") && !dayDe.includes(`88${NNBSP}%`) && dayDe.includes('aria-label="Ansehen: Statistik I · Abgrenzen"') && dayEn.includes('aria-label="View: Statistik I · Contrast"'));
check("„Im Bau“ heads the lecture with the name: „Statistik I“ over „VL 2 Streuungsmaße“",
  /<div class="truncate text-\[12px\] text-ink-400">Statistik I<\/div><div[^>]*>VL 2 Streuungsmaße<\/div>/.test(dayDe), dayDe.slice(dayDe.indexOf("Im Bau"), dayDe.indexOf("Im Bau") + 300));
// the build row opens straight on its lecture line: no head element before it (the quiet tag, or any other)
check("…a build of a derived module without a name gets no head at all (never the key)",
  /<div data-focus-home="" class="px-4 py-3.5 [^"]*"><div class="text-sm font-semibold[^"]*">VL 2 Streuungsmaße<\/div>/.test(plan(dayOf({ building: [build({ moduleName: undefined })] })))
  && !plan(dayOf({ building: [build({ moduleName: undefined })] })).includes('class="truncate text-[12px] text-ink-400"'));
const real = plan(realDay());
check("counter-case, the real code M5: „M5 Statistik II“ over „… · ≈ 12 Min“ (Runde, mix), „M5 · Abgrenzen“, „M5“ over the build",
  /M5 Statistik II<\/p><p[^>]*>[^<]* · <span class="whitespace-nowrap">≈ 12 Min<\/span><\/p>/.test(real) && /M5 Statistik II<\/span><span[^>]*>0 \/ 24 Min/.test(real) && text(real).includes("M5 · Abgrenzen")
  && /<div class="truncate text-\[12px\] text-ink-400">M5<\/div>/.test(real));
const leftOut = details(dayOf({
  dropped: [{ moduleCode: CODE, moduleName: SUBJ, what: "deep_repeat", count: 2, minutes: 6 }, { moduleCode: moduleCodeOf("Statistik IV"), moduleName: "", what: "intake", count: 1, minutes: 2 }],
  intake: { newToday: 0, cap: 30, debt: [{ moduleCode: CODE, count: 5 }, { moduleCode: moduleCodeOf("Statistik III"), moduleName: "Statistik III", count: 3 }] },
  sweepOnly: [{ moduleCode: CODE, lectureNo: 1, tier: "T2", count: 4 }],
}));
check("„Heute nicht eingeplant“: each line by the name its row or the day knows; a module nobody names starts with the count",
  eq(lis(leftOut), ["Statistik I: 2 Tiefen-Wiederholungen (≈ 6 Min)", "1 neuer Fakt (≈ 2 Min)", "Statistik I: 5 neue Fakten warten (höchstens 30 am Tag)", "Statistik III: 3 neue Fakten warten (höchstens 30 am Tag)",
    "Statistik I: 4 T2-Fakten aus VL 1 nur noch vor der Klausur"]), lis(leftOut));
check("…never a key there", keyless(leftOut) && !leftOut.includes(moduleCodeOf("Statistik III")) && !leftOut.includes(moduleCodeOf("Statistik IV")));

// §3 the Runde
console.log("§3 the Runde: header, card, rail, summary, source line, „Verwechselt“");
const item = (id: string, o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family: "deep", integrationForm: null, labelKey: null, depthForm: "contrast", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three",
  moduleCode: CODE, moduleName: SUBJ, headerLecture: "", headerConcept: "Lagemaße", depth: 3, kind: "Definition",
  text: "Grenze das arithmetische Mittel vom Median ab: Wann liegen beide auseinander?", intake: false, criterion: null, examFormat: false, refresh: false,
  estSeconds: 150, legacyQuestionId: "Q-mittel", ...o,
});
const TWIN = item("tw-mittel");
const NATIVE = item("dp-streu", { depthForm: undefined, headerConcept: null, legacyQuestionId: undefined, text: "Ein Datensatz hat einen Ausreißer: Welches Streuungsmaß wählst du?" });
const rundeView = (items: RundeItemView[], o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "1|Statistik I#1@2026-11-10", mode: "study", moduleCode: CODE, moduleName: SUBJ, serverNow: "2026-11-10T09:00:00.000Z", startedAt: "2026-11-10T09:00:00.000Z",
  endsAt: null, predicted: null, items, queue: items.map((i) => i.id), attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]) => events.reduce(rundeReducer, s);
const start = (r: RundeView) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });
const controls: RundeControls = {
  override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: noop, start: noop, resume: noop, submit: noop, study: noop,
  next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: noop, openResult: noop, setDraft: noop, confirmImage: null,
};
const sheet = {
  individualAnswers: {}, setIndividualAnswers: noop, answerSketches: {}, setAnswerSketches: noop, openScribbles: {}, setOpenScribbles: noop,
  insertIntoAnswer: noop, scribbleEnabled: false,
  interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop,
  symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [], chemEnabled: false, blockAnswerPaste: noop,
  answerElsRef: { current: {} }, lastAnswerTaskRef: { current: null }, revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop,
} as unknown as ConceptDeskBundle["sheet"];
const runde = (state: RundeState, language = "german") => renderToStaticMarkup(h(ConceptRunde, { state, controls, drafts: {}, sheet, language, openResultId: null }));
const twinDe = runde(start(rundeView([TWIN]))), twinEn = runde(start(rundeView([TWIN])), "english");
check("the header „Pause Statistik I · Abgrenzen · Lagemaße“, aria „Runde Statistik I“ (EN too), no key",
  text(twinDe).startsWith("Pause Statistik I · Abgrenzen · Lagemaße 1 von 1") && twinDe.includes('aria-label="Runde Statistik I"')
  && twinEn.includes('aria-label="Round Statistik I"') && text(twinEn).includes("Statistik I · Contrast · Lagemaße") && keyless(twinDe) && keyless(twinEn), text(twinDe).slice(0, 90));
check("the twin's card is titled „Lagemaße“ (VIS11-3), never „Fall“ (VIS11-2)", itemHeaderLabel(TWIN, true) === "Lagemaße" && !/\bFall\b/.test(text(twinDe)));
const nativeDe = text(runde(start(rundeView([NATIVE]))));
check("counter-case, a team item of depth 3 without form or title: „Pause Statistik I · Fall“ (module only, K-U7)",
  nativeDe.startsWith("Pause Statistik I · Fall 1 von 1") && itemHeaderLabel(NATIVE, true) === "Fall", nativeDe.slice(0, 60));
check("counter-case, a real code: „Pause M5 · Abgrenzen · Lagemaße“, aria „Runde M5“", text(runde(start(rundeView([{ ...TWIN, moduleCode: "M5" }], { moduleCode: "M5" })))).startsWith("Pause M5 · Abgrenzen · Lagemaße")
  && runde(start(rundeView([TWIN], { moduleCode: "M5" }))).includes('aria-label="Runde M5"'));
const rail = (items: RundeItemView[], language = "german") => text(renderToStaticMarkup(h(ConceptRundeRail, { state: start(rundeView(items)), language, openResultId: null, onOpenResult: noop })));
// [owner, 2026-12-02] one module in the whole Runde: its header names it, the rail's rows name the family alone
const TWIN_M5 = { ...TWIN, id: "tw-m5", moduleCode: "M5" };
check("the rail, a Runde of two modules: „Abgrenzen · Statistik I“ (EN „Contrast · Statistik I“; M5 → „Abgrenzen · M5“)",
  rail([TWIN, TWIN_M5]).includes("Abgrenzen · Statistik I") && rail([TWIN, TWIN_M5], "english").includes("Contrast · Statistik I") && rail([TWIN, TWIN_M5]).includes("Abgrenzen · M5"));
check("…a Runde of one module: the family alone („Abgrenzen“, EN „Contrast“), never its module again",
  /\bAbgrenzen\b/.test(rail([TWIN])) && !rail([TWIN]).includes("· Statistik I") && /\bContrast\b/.test(rail([TWIN], "english")) && !rail([{ ...TWIN, moduleCode: "M5" }]).includes("· M5"), rail([TWIN]));
// [design pass, 2026-12-30] what is still to come: one row per kind with its count, after the item he is on
const OPEN3 = [TWIN, ...["o1", "o2", "o3"].map((id) => ({ ...TWIN, id })), { ...TWIN, id: "m1", moduleCode: "M5" }];
check("the rail: the current item, then the open ones as one row per kind („Abgrenzen · Statistik I × 3“), a single one without a count; EN alike",
  /Abgrenzen · Statistik I\b.*Abgrenzen · Statistik I × 3.*Abgrenzen · M5(?! ×)/.test(rail(OPEN3)) && (rail(OPEN3).match(/Abgrenzen/g) ?? []).length === 3
  && /Contrast · Statistik I × 3/.test(rail(OPEN3, "english")), rail(OPEN3));
const summaryOf = (o: Partial<RundeView> = {}, language = "german") => renderToStaticMarkup(h(ConceptRundeSummary, {
  runde: rundeView([TWIN], { summary: { minutes: 11, firstTry: 3, total: 4, relearned: 0, deepGraded: 1, deepPending: 0, ungraded: 0, sure: { n: 0, right: 0 },
    next: { key: "1|Statistik I#2@2026-11-10", moduleCode: CODE, moduleName: SUBJ, estMin: 11 } }, ...o }),
  language, actions, trust: null, openResultId: null, onOpenResult: noop, onNextRunde: noop, onBackToDay: noop,
}));
const sumDe = summaryOf(), sumEn = summaryOf({}, "english");
check("the summary: „Statistik I“ over „Runde fertig“, „Nächste Runde: Statistik I · ≈ 11 Min“ (EN too)",
  /<p class="caps-label mb-2">Statistik I<\/p>/.test(sumDe) && text(sumDe).includes("Nächste Runde: Statistik I · ≈ 11 Min") && text(sumEn).includes("Next round: Statistik I · ≈ 11 min")
  && keyless(sumDe) && keyless(sumEn));
const sumReal = summaryOf({ moduleCode: "M5", summary: { minutes: 11, firstTry: 3, total: 4, relearned: 0, deepGraded: 1, deepPending: 0, ungraded: 0, sure: { n: 0, right: 0 },
  next: { key: "k", moduleCode: "M5", moduleName: "Statistik II", estMin: 11 } } });
check("…counter-case M5: „M5“ and „Nächste Runde: M5 · ≈ 11 Min“", /<p class="caps-label mb-2">M5<\/p>/.test(sumReal) && text(sumReal).includes("Nächste Runde: M5 · ≈ 11 Min"));
const SRC: SourceRef = { lectureId: "lec-lage", lectureNo: 1, lectureTitle: "Lagemaße", moduleCode: CODE, moduleName: SUBJ, sourceId: "src-lage", page: 4,
  anchor: "Der Median ist robust gegen Ausreißer.", anchorKind: "text" };
const line = (source: SourceRef, language = "german") => text(renderToStaticMarkup(h(ConceptSourceLine, { source, language })));
check("a source line „Folie 4 · Statistik I · VL 1 Lagemaße“ (EN too); without a name „Folie 4 · VL 1 …“; M5 kept",
  line(SRC) === "Folie 4 · Statistik I · VL 1 Lagemaße Folie öffnen" && line(SRC, "english") === "Slide 4 · Statistik I · lecture 1 Lagemaße Open slide"
  && line({ ...SRC, moduleName: undefined }) === "Folie 4 · VL 1 Lagemaße Folie öffnen" && line({ ...SRC, moduleCode: "M5" }) === "Folie 4 · M5 · VL 1 Lagemaße Folie öffnen", line(SRC));
const missHtml = (language = "german") => renderToStaticMarkup(h(ConceptVerdict, {
  item: item("rc-median", { family: "reverse_cue", answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag", depthForm: undefined, headerConcept: null, headerLecture: "VL 1", depth: null,
    legacyQuestionId: undefined, text: "Welches Lagemaß teilt die geordnete Stichprobe in zwei Hälften?" }),
  attempt: attempt({ itemId: "rc-median", gradedBy: "micro", countsAs: "miss", deep: null, label: lbl({ family: "reverse_cue", depth: null, depthForm: null }),
    verdict: { result: "wrong", sources: [SRC], overridable: false } }),
  reported: false, language, actions, trust: null, onNext: noop,
}));
check("a miss reads „Nicht ganz“ over the slide's words and its line „Folie 4 · Statistik I · VL 1 Lagemaße“ (EN too) — no „Verwechselt“, never the derived key (D6)",
  text(missHtml()).startsWith("Nicht ganz „Der Median ist robust gegen Ausreißer.“ Folie 4 · Statistik I · VL 1 Lagemaße") && !text(missHtml()).includes("Verwechselt")
  && text(missHtml("english")).startsWith("Not quite “Der Median ist robust gegen Ausreißer.” Slide 4 · Statistik I · lecture 1 Lagemaße") && keyless(missHtml()), text(missHtml()));

// §4 labels by form
console.log("§4 a deep item is labelled by its form, its depth the fallback (VIS11-2)");
const listed = new Set<DepthForm>([...Object.values(KIND_DEPTH_FORMS).flatMap((byDepth) => Object.values(byDepth).flat() as DepthForm[]), ...ROUTE_FORMS]);
check("FORM_LABEL decides every form the dials and routes use (a name, or null: its depth)", [...listed].every((f) => f in FORM_LABEL) && Object.keys(FORM_LABEL).length === 12, [...listed]);
const table: [string, Parameters<typeof familyLabelOf>[0], string, string][] = [
  ["contrast at depth 3 (the ladder's comparison question)", { family: "deep", depth: 3, depthForm: "contrast" }, "Abgrenzen", "Contrast"],
  ["explain at depth 2", { family: "deep", depth: 2, depthForm: "explain" }, "Erklären", "Explain"],
  ["vignette at depth 1", { family: "deep", depth: 1, depthForm: "vignette" }, "Fall", "Case"],
  ["transfer at depth 3", { family: "deep", depth: 3, depthForm: "transfer" }, "Transfer", "Transfer"],
  ["critique at depth 4", { family: "deep", depth: 4, depthForm: "critique" }, "Kritik", "Critique"],
  ["worked_contrast (a relearn twin's form)", { family: "deep", depth: 2, depthForm: "worked_contrast" }, "Wiederholung", "Relearn"],
  ["methods_lens", { family: "deep", depth: 3, depthForm: "methods_lens" }, "Methodenblick", "Methods lens"],
  ["design_logic (no name of its own): its depth", { family: "deep", depth: 3, depthForm: "design_logic" }, "Fall", "Case"],
  ["interpret_finding: its depth", { family: "deep", depth: 4, depthForm: "interpret_finding" }, "Transfer", "Transfer"],
  ["own_example: its depth", { family: "deep", depth: 2, depthForm: "own_example" }, "Abgrenzen", "Contrast"],
  ["a form this client does not know: its depth", { family: "deep", depth: 3, depthForm: "kontrast" as DepthForm }, "Fall", "Case"],
  ["no form (P10's items): its depth", { family: "deep", depth: 3 }, "Fall", "Case"],
  ["neither form nor depth", { family: "deep" }, "Tiefenfrage", "Deep question"],
  ["a relearn key wins over a form", { family: "deep", depth: 3, depthForm: "contrast", labelKey: "relearn" }, "Wiederholung", "Relearn"],
  ["a quick item never reads a form", { family: "reverse_cue", depthForm: "contrast" }, "Kurzfrage", "Quick recall"],
  ["an integration item its own form", { family: "integration", integrationForm: "duel", depthForm: "contrast" }, "Theorienduell", "Theory duel"],
];
const formMiss = table.filter(([, x, de, en]) => familyLabelOf(x, true) !== de || familyLabelOf(x, false) !== en).map(([n, x]) => [n, familyLabelOf(x, true), familyLabelOf(x, false)]);
check(`familyLabelOf over ${table.length} cases (both languages)`, !formMiss.length, formMiss);
const pending = attempt({ state: "pending", deep: null, countsAs: "pending", gradedAt: null, label: lbl() });
check("a result before its grade reads its form („Abgrenzen“), after it its concept — the rail's and the summary's names",
  resultLabel(pending, true) === "Abgrenzen" && resultLabel(attempt({ label: lbl({ concept: "Arithmetisches Mittel" }) }), true) === "Arithmetisches Mittel"
  && resultName(pending, [], true) === "Abgrenzen" && resultName(pending, [TWIN], true) === "Abgrenzen");

// §5 the exam line
console.log("§5 the exam line projects what counts (VIS11-4)");
const exams = (rows: ExamReadinessRow[], language = "german") => details(dayOf({ runden: [], mix: [], building: [], results: [], exams: rows }), language);
const adopted = exams([exam()]);
check("an adopted ladder module (Kern cores only): „… 59 % Kernkonzepte (Ziel 90 %)“ + „Schätzung“ — never the empty facts' 100 %",
  eq(lis(adopted), [`Statistik I am Prüfungstag: 59${NNBSP}% Kernkonzepte (Ziel 90${NNBSP}%)Schätzung`]) && !text(adopted).includes("100") && keyless(adopted), lis(adopted));
check("…English „Statistik I on exam day: 59% of core concepts (target 90%)“", lis(exams([exam()], "english"))[0] === "Statistik I on exam day: 59% of core concepts (target 90%)Estimate");
const facts = exams([exam({ projection: { high: 0.82, t2: 0.7, core: 0.59, targetHigh: 0.9, belowTarget: 3, factor: 1, estimate: false, units: { high: 18, t2: 6, core: 4 } } })]);
check("counter-case, T1 facts counted: „… 82 % Kernfakten (Ziel 90 %)“ (their mean, not the cores')",
  eq(lis(facts), [`Statistik I am Prüfungstag: 82${NNBSP}% Kernfakten (Ziel 90${NNBSP}%)`]), lis(facts));
check("nothing countable (T2 facts only, or no unit): no line — the details render nothing",
  exams([exam({ projection: { high: 1, t2: 0.4, core: 1, targetHigh: 0.9, belowTarget: 2, factor: 1, estimate: true, units: { high: 0, t2: 5, core: 0 } } })]) === ""
  && exams([exam({ projection: { high: 1, t2: 1, core: 1, targetHigh: 0.9, belowTarget: 0, factor: 1, estimate: true, units: { high: 0, t2: 0, core: 0 } } })]) === "");
check("a Teil exam of a real code keeps it: „M5 Teil I am Prüfungstag: …“", lis(exams([exam({ moduleCode: "M5", moduleName: "Statistik II", teil: 1 })]))[0]?.startsWith("M5 Teil I am Prüfungstag:"));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (P11 visual-check fixes) checks passed");
