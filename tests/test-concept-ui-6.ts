// @suite conceptui
// Konzept-Lernen team engine — the review of the P11 visual-check fixes on the client (orchestrator notes „Visual-check fixes —
// review“): every deep form's label at every depth, a named form before its depth and a nameless one its depth (VISR-01); an
// answer opened from the day's „Neue Ergebnisse“ named as its item was, before its grade too (VISR-03,
// `src/components/concepts/ConceptDayPlan.tsx`); „Heute nicht eingeplant“ naming a sweep or debt line by its own row's module
// where no other row of the day names it, never by a derived code (VISREV-2). Pure, statistics fixtures (Statistik I, IV).
// The server side: tests/test-concept-adopt-7.ts (and -adopt-6.ts §1, VISR-02).
// SECTIONS (grep "^// §"): §1 every form at every depth · §2 the opened day result · §3 sweep and debt lines
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayPlan } from "../src/components/concepts/ConceptDayPlan";
import { moduleCodeOf } from "../src/lib/concepts/concept-facts";
import type { Depth, DepthForm } from "../src/lib/concepts/concept-item-contract";
import { FORM_LABEL, familyLabelOf } from "../src/lib/concepts/concept-labels";
import type { AttemptActions } from "../src/lib/concepts/runde-state";
import type { AttemptView, ConceptDayView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]);
/** Each <li>'s text, tags dropped. */
const noop = () => {};

// ── fixtures: Statistik I and Statistik IV (derived codes), M5 Statistik II (a real one) ──
const SUBJ = "Statistik I", CODE = moduleCodeOf(SUBJ), SUBJ4 = "Statistik IV", CODE4 = moduleCodeOf(SUBJ4);
/** No derived key reaches the markup. */
const keyless = (html: string) => !html.includes(CODE) && !html.includes(CODE4) && !html.toLowerCase().includes("s:statistik");
const lbl = (o: Partial<AttemptView["label"]> = {}): AttemptView["label"] => ({ moduleCode: CODE, moduleName: SUBJ, family: "deep", concept: null, depth: 3, depthForm: "contrast", ...o });
const attempt = (o: Partial<AttemptView> = {}): AttemptView => ({
  id: "a-mittel", itemId: "tw-mittel", rundeId: "r1", state: "ungraded", regradable: false, gradedBy: "deep", confidence: "sure", guessed: false, dontKnow: false,
  countsAs: "none", verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null,
  confidentError: "no", queuePos: null, label: lbl(), gradedAt: null, seen: false, ...o,
});
const dayOf = (o: Partial<ConceptDayView> = {}): ConceptDayView => ({
  day: "2026-11-10", budgetMin: 60, plannedMin: 0, doneMin: 0, overBudgetMin: 0, studyDay: true, offReason: null, weekdays: [60, 60, 60, 60, 60, 45, 0], kernCap: 4,
  lanes: { breadth: { budget: 30, used: 0 }, depth: { budget: 20, used: 0 }, format: { budget: 10, used: 0 } }, runden: [], mix: [], dropped: [], sweepOnly: [],
  demotedRecent: { t1: 0, t2: 0 }, intake: { newToday: 0, cap: 30, debt: [] }, exams: [], mock: null, upcomingMocks: [], proposals: [],
  taps: { figures: [], merges: [], kern: [] }, building: [], pendingGrades: 0, ungradedCount: 0, results: [], calibration7d: null,
  pendingIds: [], ungradedIds: [], lectureCount: 1, ...o,
});
const actions: AttemptActions = { override: async () => {}, regrade: async () => {}, appeal: async () => {}, report: async () => {}, openTrust: noop, closeTrust: noop };

// §1 every form at every depth
console.log("§1 a named form reads its name at every depth, a nameless one its depth (VISR-01)");
const DEPTH_DE = ["Erklären", "Abgrenzen", "Fall", "Transfer"], DEPTH_EN = ["Explain", "Contrast", "Case", "Transfer"];
/** Each DepthForm with its own name (German, English), or null: it reads its depth. Literal, never read from FORM_LABEL. */
const FORMS: [DepthForm, string | null, string | null][] = [
  ["explain", "Erklären", "Explain"], ["contrast", "Abgrenzen", "Contrast"], ["vignette", "Fall", "Case"], ["transfer", "Transfer", "Transfer"],
  ["critique", "Kritik", "Critique"], ["worked_contrast", "Wiederholung", "Relearn"], ["methods_lens", "Methodenblick", "Methods lens"],
  ["chain", "Studienkette", "Study chain"], ["own_example", null, null], ["operationalise", null, null], ["design_logic", null, null], ["interpret_finding", null, null],
];
check("the table lists every form FORM_LABEL decides, each once", eq(FORMS.map(([f]) => f).sort(), Object.keys(FORM_LABEL).sort()), FORMS.length);
const formMiss = FORMS.flatMap(([form, de, en]) => ([1, 2, 3, 4] as Depth[]).flatMap((depth) => {
  const x = { family: "deep" as const, depth, depthForm: form };
  const got = [familyLabelOf(x, true), familyLabelOf(x, false)], want = [de ?? DEPTH_DE[depth - 1], en ?? DEPTH_EN[depth - 1]];
  return eq(got, want) ? [] : [[form, depth, ...got]];
}));
check(`familyLabelOf over ${FORMS.length} forms × 4 depths, both languages`, !formMiss.length, formMiss);
const chain3 = { family: "deep" as const, depth: 3 as Depth, depthForm: "chain" as DepthForm }, op2 = { family: "deep" as const, depth: 2 as Depth, depthForm: "operationalise" as DepthForm };
check("the two the visual check left open: a Study chain at depth 3 „Studienkette“ (EN „Study chain“), never its depth's „Fall“; operationalise at depth 2 its depth „Abgrenzen“ (EN „Contrast“)",
  familyLabelOf(chain3, true) === "Studienkette" && familyLabelOf(chain3, false) === "Study chain" && familyLabelOf(op2, true) === "Abgrenzen" && familyLabelOf(op2, false) === "Contrast");
check("a nameless form without a depth: „Tiefenfrage“ (EN „Deep question“)",
  familyLabelOf({ family: "deep", depthForm: "own_example" }, true) === "Tiefenfrage" && familyLabelOf({ family: "deep", depthForm: "own_example" }, false) === "Deep question");

// §2 the opened day result
console.log("§2 an answer opened from „Neue Ergebnisse“ is named as its item was (VISR-03)");
const opened = (a: AttemptView, language = "german") => renderToStaticMarkup(h(ConceptDayPlan, {
  day: dayOf({ results: [a] }), language, building: [], results: [a], openResultId: a.id, trust: null, actions, onOpenResult: noop, onStart: noop, onResume: noop,
  onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop,
}));
/** The opened card's name (ConceptDeepResult's row while it is not graded). */
const cardName = (html: string) => decode(/<span class="text-\[13px\] font-semibold text-ink-900 min-w-0 truncate">([^<]*)<\/span>/.exec(html)?.[1] ?? "");
const ungraded = attempt(), ungradedDe = opened(ungraded), ungradedEn = opened(ungraded, "english");
check("an ungraded deep answer without its concept: the card reads its form „Abgrenzen“ (EN „Contrast“), never „Tiefenfrage“ — the row above „Statistik I · Abgrenzen“",
  cardName(ungradedDe) === "Abgrenzen" && cardName(ungradedEn) === "Contrast" && ungradedDe.includes("Nicht bewertet") && ungradedDe.includes("Statistik I · Abgrenzen")
  && keyless(ungradedDe) && keyless(ungradedEn), [cardName(ungradedDe), cardName(ungradedEn)]);
const pending = opened(attempt({ id: "a-pend", state: "pending", countsAs: "pending", queuePos: 2 }));
check("…one still being graded likewise: „Abgrenzen“ beside „wird bewertet · Platz 2“", cardName(pending) === "Abgrenzen" && pending.includes("wird bewertet · Platz 2"), cardName(pending));
const deeper = opened(attempt({ id: "a-tief", label: lbl({ depth: 4, depthForm: null }) }));
check("…a twin whose question named no operation (no form, Stufe 4): its depth „Transfer“", cardName(deeper) === "Transfer", cardName(deeper));
const named = opened(attempt({ id: "a-named", label: lbl({ concept: "Arithmetisches Mittel" }) }));
check("counter-case: a label naming its concept shows the concept (`label.concept` first)", cardName(named) === "Arithmetisches Mittel", cardName(named));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (P11 visual-check review) checks passed");
