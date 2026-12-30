// @suite conceptui
// Konzept-Lernen team engine — a quick answer's result where it lands after „Weiter“ ([owner, 2026-10-23] D4 holds every typed quick
// grade 30 s, so it mostly lands once he has moved on; the review of 2026-10-24): `ConceptTrust.tsx › ConceptVerdictTrust` — „Ich
// meinte das“, „Folie sagt etwas anderes“, „Einspruch“ — under the Runde summary's micro rows (a miss, or an appeal's ruling; never a
// right one, never a reported item), and a graded quick answer opened from its toast („Ansehen“) in the day view: its verdict word and
// the PDF's quotes (`ConceptDeepResult`'s quick branch, `ConceptDayPlan`'s row and panel), never an empty box. Static markup plus the
// hook-free views' element trees for their taps. §3 [owner, 2026-11-01]: while a quick answer is still graded the summary waits
// („Wird noch bewertet …“, `runde-state.ts › summaryWaits`), and a newer pending answer hides the grade it replaces (`› microRows`).
// Pure, statistics fixtures (STAT2 Statistik II).
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { ConceptRundeSummary, type ConceptRundeSummaryProps } from "../src/components/concepts/ConceptRundeSummary";
import { ConceptVerdictTrust, type ConceptVerdictTrustProps } from "../src/components/concepts/ConceptTrust";
import { microRows } from "../src/lib/concepts/runde-results";
import { INITIAL_RUNDE_STATE, shouldEnd, summaryWaits, type AttemptActions, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeView, SourceRef, VerdictView } from "../src/lib/concepts/study-views";
import { ITEM, RUNDE, attempt, dayView, plain } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type El = ReactElement<{ children?: ReactNode; onClick?: () => void; [k: string]: unknown }>;
/** Every element of a tree as written (components stay unexpanded). */
function walk(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (isValidElement(node)) { out.push(node as El); walk((node.props as { children?: ReactNode }).children, out); }
  return out;
}
const textIn = (node: ReactNode): string => (typeof node === "string" || typeof node === "number" ? String(node)
  : Array.isArray(node) ? node.map(textIn).join("") : isValidElement(node) ? textIn((node.props as { children?: ReactNode }).children) : "");
function press(tree: ReactNode, name: string): boolean {
  const el = walk(tree).find((e) => typeof e.props.onClick === "function" && textIn(e).includes(name));
  el?.props.onClick?.();
  return !!el;
}
const trustOf = (tree: ReactNode) => walk(tree).filter((e) => e.type === ConceptVerdictTrust) as unknown as ReactElement<ConceptVerdictTrustProps>[];

const calls: unknown[][] = [];
const actions: AttemptActions = {
  override: (id) => { calls.push(["override", id]); }, regrade: (id) => { calls.push(["regrade", id]); }, appeal: (id, t) => { calls.push(["appeal", id, t]); },
  report: (itemId, reason, note, attemptId) => { calls.push(["report", itemId, reason, note, attemptId]); }, openTrust: () => {}, closeTrust: () => {},
};
const SRC: SourceRef = {
  lectureId: "lec-streu", lectureNo: 2, lectureTitle: "Streuungsmaße", moduleCode: "STAT2", sourceId: "src-streu", page: 7,
  anchor: "Die Varianz ist das Quadrat der Standardabweichung.", anchorKind: "text",
};
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "wrong", sources: [SRC], overridable: true, ...o });
/** A graded quick answer as the server's attempt views carry it: the micro-grader's, no deep grade. */
const quick = (id: string, o: Partial<AttemptView> = {}): AttemptView => attempt({
  id, itemId: ITEM.id, rundeId: RUNDE.id, gradedBy: "micro", countsAs: "miss", deep: null, verdict: verdict(), micro: { ok: false } as AttemptView["micro"],
  appealAllowed: true, label: { moduleCode: "STAT2", family: "reverse_cue", concept: "Varianz" }, ...o,
});
const SUMMARY: NonNullable<RundeView["summary"]> = { minutes: 6, firstTry: 2, total: 3, relearned: 0, deepGraded: 0, deepPending: 0, ungraded: 0, sure: { n: 0, right: 0 }, next: null };
const ITEM2 = { ...ITEM, id: "I6", text: "Wie heißt die Wurzel der Varianz?" }, ITEM3 = { ...ITEM, id: "I7", family: "statement" as const, text: "Die Varianz ist nie negativ." };
const MISS = quick("A-miss"), RIGHT = quick("A-right", { itemId: ITEM2.id, countsAs: "correct", verdict: verdict({ result: "correct", overridable: false }) });
const RULED = quick("A-ruled", { itemId: ITEM3.id, countsAs: "correct", appealAllowed: false, verdict: verdict({ result: "correct", overridable: false, statementTruth: true }),
  appeal: { state: "raised", reason: null, cardPatched: false, source: null } as unknown as AttemptView["appeal"], label: { moduleCode: "STAT2", family: "statement", concept: "Varianz" } });
const SUMMARY_RUNDE: RundeView = { ...RUNDE, items: [ITEM, ITEM2, ITEM3], queue: [], attempts: [MISS, RIGHT, RULED], summary: SUMMARY };
const sp = (o: Partial<ConceptRundeSummaryProps> = {}): ConceptRundeSummaryProps => ({
  runde: SUMMARY_RUNDE, language: "german", actions, trust: null, openResultId: null, onOpenResult: () => {}, onNextRunde: () => {}, onBackToDay: () => {}, ...o,
});

// §1 the summary's micro rows
console.log("§1 the Runde summary: a quick miss keeps its trust row");
{
  const tree = ConceptRundeSummary(sp());
  const rows = trustOf(tree);
  check("a trust row under the miss and under the appealed answer (its ruling), none under a plain right one (before: the verdict word alone)",
    eq(rows.map((r) => r.props.attempt.id), ["A-miss", "A-ruled"]) && rows.every((r) => !r.props.reported) && rows[0].props.itemId === ITEM.id && !rows[0].props.procedure, rows.map((r) => r.props.attempt.id));
  const row = rows[0] ? ConceptVerdictTrust(rows[0].props) : null;
  calls.length = 0;
  check("…„Ich meinte das“ → actions.override(attempt)", press(row, "Ich meinte das") && eq(calls, [["override", "A-miss"]]), calls);
  calls.length = 0;
  check("…„Folie sagt etwas anderes“ reports slide_differs for that answer", press(row, "Folie sagt etwas anderes") && eq(calls, [["report", ITEM.id, "slide_differs", null, "A-miss"]]), calls);
  const html = plain(renderToStaticMarkup(h(ConceptRundeSummary, sp())));
  check("rendered: the miss's word, its slide's sentence, then its three actions; the ruling of the appealed one under „Richtig“", html.includes("Zum Nachlesen Varianz Nicht ganz „") && html.includes("Folie öffnen Ich meinte das Folie sagt etwas anderes Einspruch")
    && html.includes("Richtig Varianz Einspruch Angehoben: Richtig"), html);
  const reported = trustOf(ConceptRundeSummary(sp({ voided: [ITEM.id] })));
  const offered = reported[0] ? plain(renderToStaticMarkup(h(ConceptVerdictTrust, reported[0].props))) : "?";
  check("a reported item (the Runde's voided list): no override, no slide report, its appeal still", reported[0]?.props.reported === true
    && !offered.includes("Ich meinte das") && !offered.includes("Folie sagt") && offered.includes("Einspruch"), offered);
}

// §2 a quick result opened from its toast
console.log("§2 „Ansehen“ on a quick answer: its verdict and the PDF, never an empty box");
{
  const box = plain(renderToStaticMarkup(h(ConceptDeepResult, { attempt: MISS, deep: null, label: "STAT2 · Kurzfrage", language: "german", open: true, actions, trust: null })));
  check("ConceptDeepResult on a graded quick answer: kicker, verdict word, the slide's quote and its line, the trust row (before: the label alone)",
    box.startsWith("STAT2 · Kurzfrage Nicht ganz „Die Varianz ist das Quadrat der Standardabweichung.“ Folie 7") && box.includes("Ich meinte das") && box.includes("Einspruch"), box);
  const st = plain(renderToStaticMarkup(h(ConceptDeepResult, { attempt: RULED, deep: null, label: "Varianz", language: "english", open: true, actions: null, trust: null })));
  check("…a statement: its key line; English; without actions no trust row", st.startsWith("Varianz Correct The statement is true. “Die Varianz") && !st.includes("Appeal"), st);
  const noop = () => {};
  const plan = renderToStaticMarkup(h(ConceptDayPlan, {
    day: dayView({ results: [] }), language: "german", building: [], results: [MISS], openResultId: MISS.id, trust: null, actions, onOpenResult: noop, onStart: noop, onResume: noop,
    onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop,
  } as ConceptDayPlanProps));
  const i = plan.indexOf("Neue Ergebnisse"), section = plan.slice(i, plan.indexOf("</ul>", i));
  check("the day view's „Neue Ergebnisse“: the row names the verdict, „Ansehen“ controls the panel, the panel quotes the slide",
    plain(section).startsWith("Neue Ergebnisse STAT2 · Kurzfrage — Nicht ganz Ansehen") && section.includes(`aria-controls="concept-result-${MISS.id}"`)
    && section.includes(`id="concept-result-${MISS.id}"`) && plain(section).includes("Die Varianz ist das Quadrat der Standardabweichung."), plain(section));
}

// §3 the summary while quick answers are still graded
console.log("§3 [owner, 2026-11-01] no „Runde fertig“ while a quick answer can still come back");
{
  const pending = (id: string, o: Partial<AttemptView> = {}) => quick(id, { state: "pending", countsAs: "pending", micro: null, verdict: verdict({ result: "dont_know", overridable: false }), ...o });
  const again = pending("A-again"), other = pending("A-other", { itemId: ITEM2.id });
  const deepWait = pending("A-deep", { itemId: "I-deep", gradedBy: "deep", label: { moduleCode: "STAT2", family: "deep", concept: null } });
  const at = (attempts: AttemptView[], o: Partial<RundeState> = {}): RundeState =>
    ({ ...INITIAL_RUNDE_STATE, phase: "summary", runde: { ...SUMMARY_RUNDE, attempts }, ...o });
  const waits = at([MISS, again, other, deepWait]);
  check("summaryWaits counts the quick answers still graded (a deep one never: its summary ends the Runde); shouldEnd holds while any is",
    summaryWaits(waits) === 2 && !shouldEnd(waits) && summaryWaits(at([MISS, deepWait])) === 0 && shouldEnd(at([MISS, deepWait])), summaryWaits(waits));
  check("…none once ended, on another phase or in a mock",
    summaryWaits(at([again], { ended: true })) === 0 && summaryWaits(at([again], { phase: "answering" })) === 0
    && summaryWaits({ ...waits, runde: { ...SUMMARY_RUNDE, mode: "mock", attempts: [again] } }) === 0);
  check("a miss answered again and still graded: no row (its rail reads ⧗, not a stale „Nicht ganz“); the other rows stay",
    eq(microRows({ attempts: [MISS, RIGHT, again] }).map((a) => a.id), ["A-right"]) && eq(microRows({ attempts: [MISS, RIGHT] }).map((a) => a.id), ["A-miss", "A-right"])
    && eq(microRows({ attempts: [MISS, quick("A-gave-up", { gradedBy: "code", micro: null })] }).map((a) => a.id), ["A-miss"]));
  const html = plain(renderToStaticMarkup(h(ConceptRundeSummary, sp({ runde: { ...SUMMARY_RUNDE, summary: { ...SUMMARY, next: { key: "k2", moduleCode: "STAT2", moduleName: "Statistik II", estMin: 9 } } }, waiting: 2 }))));
  check("waiting: „Wird noch bewertet …“ and why, no stats (a pending first try is no miss), no micro rows (they name what comes back), no next Runde",
    html === "STAT2 Wird noch bewertet … 2 Antworten werden noch bewertet — was nicht sitzt, kann gleich noch einmal kommen. Zur Übersicht", html);
  check("…one answer; English",
    plain(renderToStaticMarkup(h(ConceptRundeSummary, sp({ waiting: 1 })))).startsWith("STAT2 Wird noch bewertet … 1 Antwort wird noch bewertet — was")
    && plain(renderToStaticMarkup(h(ConceptRundeSummary, sp({ waiting: 3, language: "english" })))) === "STAT2 Still being graded … 3 answers are still being graded — what didn't stick may come back in a moment. Back to overview");
  check("…the heading keeps its focus target; a status, mounted empty while waiting, is there to say „Runde fertig“ once it lands (review)",
    renderToStaticMarkup(h(ConceptRundeSummary, sp({ waiting: 2 }))).includes('<h2 tabindex="-1" data-runde-heading=""')
    && renderToStaticMarkup(h(ConceptRundeSummary, sp({ waiting: 2 }))).includes('<p class="sr-only" role="status" aria-live="polite"></p>'));
  check("waiting 0 renders exactly what an omitted prop does („Runde fertig“)", renderToStaticMarkup(h(ConceptRundeSummary, sp({ waiting: 0, onPause: () => {} }))) === renderToStaticMarkup(h(ConceptRundeSummary, sp())));
  const way: string[] = [];
  const waitTree = ConceptRundeSummary(sp({ waiting: 2, onPause: () => { way.push("pause"); }, onBackToDay: () => { way.push("end"); } }));
  const doneTree = ConceptRundeSummary(sp({ onPause: () => { way.push("pause"); }, onBackToDay: () => { way.push("end"); } }));
  check("„Zur Übersicht“ while waiting pauses (the Runde stays open, a miss still comes back); once done it ends",
    press(waitTree, "Zur Übersicht") && press(doneTree, "Zur Übersicht") && eq(way, ["pause", "end"]), way);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptui (a quick result after „Weiter“): all checks passed");
