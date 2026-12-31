// @suite conceptui
// Konzept-Lernen team engine — the Runde's results, part 2 (book §6.4 report and appeal, deep items; §6.5 summary; Appendix A):
// ConceptTrust's report menu, appeal form (D6: its ruling as verdict words and the page it rests on) and regrade button; ConceptDeepResult
// (D6, [owner, 2026-10-23]: the verdict and its element facts' quotes, the second grading, a RETRY's read-only parent, the rows while graded
// or left ungraded — never the card, mastery, credited or missing points, the depth line, the RETRY note or the model); ConceptRundeSummary
// (its lines, the two weakest open, a chain's earlier steps never listed, the micro rows' verdict words, the next Runde); TaskReviewCard's
// `hideRetrieve` (v1's, untouched). Static markup plus the hook-free views' element trees for their taps. Pure, statistics fixtures (STAT2, VL 3 Lagemaße).
import { readFileSync } from "node:fs";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDeepResult, type ConceptDeepResultProps } from "../src/components/concepts/ConceptDeepResult";
import { ConceptRundeSummary, type ConceptRundeSummaryProps } from "../src/components/concepts/ConceptRundeSummary";
import { ConceptAppealForm, ConceptRegradeButton, ConceptReportMenu } from "../src/components/concepts/ConceptTrust";
import { appealOutcome, microRows, resultOpen, summaryResults, ungradedIdsOf, weakestResultIds } from "../src/lib/concepts/runde-results";
import { TaskReviewCard } from "../src/components/grading/TaskReviewCard";
import { REPORT_REASON_LABEL } from "../src/lib/concepts/concept-labels";
import { APPEAL_MAX_CHARS } from "../src/lib/concepts/concept-verdicts";
import type { AttemptActions, TrustForm } from "../src/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView, RundeItemView, RundeView, SourceRef } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── markup and element-tree helpers (as in tests/test-concept-ui-results.ts) ──
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
const text = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]).replace(/\s+/g, " ").trim();
const render = (el: ReactElement) => renderToStaticMarkup(el);
type El = ReactElement<{ children?: ReactNode; onClick?: () => void; [k: string]: unknown }>;
function walk(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (isValidElement(node)) { out.push(node as El); walk((node.props as { children?: ReactNode }).children, out); }
  return out;
}
function textIn(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textIn).join("");
  return isValidElement(node) ? textIn((node.props as { children?: ReactNode }).children) : "";
}
function press(tree: ReactNode, name: string): boolean {
  const el = walk(tree).find((e) => typeof e.props.onClick === "function" && (textIn(e).includes(name) || e.props["aria-label"] === name));
  el?.props.onClick?.();
  return !!el;
}
const count = (s: string, part: string) => s.split(part).length - 1;

// ── fixtures (statistics) ──
const SRC: SourceRef = { lectureId: "lec-lage", lectureNo: 3, lectureTitle: "Lagemaße", moduleCode: "STAT2", sourceId: "src-lage", page: 12, anchor: "Der Median ist robust gegenüber Ausreißern.", anchorKind: "text" };
const item = (id: string, family: RundeItemView["family"], o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family, integrationForm: null, labelKey: null, answerMode: family === "set_recall" ? "lines" : "sheet", gradedBy: family === "set_recall" ? "code" : "pro",
  confidenceMode: "three", moduleCode: "STAT2", moduleName: "Statistik II", headerLecture: "VL 3", headerConcept: null, depth: family === "deep" ? 2 : null, kind: null,
  text: "Erkläre, warum der Median robust gegenüber Ausreißern ist.", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 240, ...o,
});
const GOOD = "**Was eine gute Antwort zeigen müsste**\n- Der Median hängt nur von der Rangfolge ab.\n- Ein Ausreißer verschiebt nur den Rand der geordneten Stichprobe.";
const EDGE: SourceRef = { ...SRC, page: 14, anchor: "Ein Ausreißer verschiebt nur den Rand der geordneten Stichprobe." };
const deepGrade = (o: Partial<DeepGradeView> = {}): DeepGradeView => ({ mastery: 40, verdict: "fail", sources: [SRC, EDGE], audit: "none", cardRev: 4, pages: [12, 14], ...o });
const attempt = (o: Partial<AttemptView> = {}): AttemptView => ({
  id: "at-d1", itemId: "it-d1", rundeId: "ru-1", state: "graded", regradable: false, gradedBy: "deep", confidence: "unsure", guessed: false, dontKnow: false,
  countsAs: "miss", verdict: null, micro: null, deep: deepGrade(), appeal: null, appealAllowed: false, retry: null, followUp: null, next: null,
  confidentError: "no", queuePos: null, label: { moduleCode: "STAT2", family: "deep", concept: "Median" },
  gradedAt: "2026-10-06T08:00:00.000Z", seen: true, ...o,
});
const calls: unknown[][] = [];
const actions: AttemptActions = {
  override: async (id) => { calls.push(["override", id]); },
  regrade: async (id) => { calls.push(["regrade", id]); },
  appeal: async (id, t) => { calls.push(["appeal", id, t]); },
  report: async (itemId, reason, note, attemptId) => { calls.push(["report", itemId, reason, note, attemptId]); },
  openTrust: (form) => { calls.push(["openTrust", form]); },
  closeTrust: () => { calls.push(["closeTrust"]); },
};

// §1 the report menu
console.log("report menu");
const reportForm = (o: Partial<Parameters<typeof ConceptReportMenu>[0]> = {}) =>
  render(h(ConceptReportMenu, { itemId: "it-median", attemptId: "at-1", beforeAnswer: false, reported: false, language: "german", actions, trust: { kind: "report", itemId: "it-median", attemptId: "at-1" }, ...o }));
const rf = reportForm();
const reasons = ["Die Antwort steht in der Frage", "Zwei Antworten passen", "Lösung ist falsch", "Nicht Stoff der Vorlesung", "Folie sagt etwas anderes", "Unverständlich", "Etwas anderes"];
const radioTexts = [...rf.matchAll(/role="radio"[^>]*>(.*?)<\/button>/g)].map((m) => text(m[1]));
check("its 7 reasons, in order, from REPORT_REASON_LABEL", eq(radioTexts, reasons) && eq(Object.values(REPORT_REASON_LABEL).map((l) => l.de), reasons));
check("the note: „Was ist falsch? (optional)“, maxlength 500", /<textarea[^>]*maxLength="500"/.test(rf) && rf.includes('placeholder="Was ist falsch? (optional)"'));
check("…= concept-attempts.ts › reportItem's cut", /note: \(input\.note \?\? ""\)\.trim\(\)\.slice\(0, 500\)/.test(readFileSync(new URL("../src/lib/concepts/concept-attempts.ts", import.meta.url), "utf8")));
check("after an answer „Melden“; before one „Melden & überspringen“", text(rf).endsWith("Melden") && text(reportForm({ beforeAnswer: true, attemptId: null })).endsWith("Melden & überspringen"));
check("the first reason takes focus (the one tab stop); „Melden“ waits for a reason",
  /role="radio" aria-checked="false" tabindex="0" autofocus=""/.test(rf) && count(rf, 'tabindex="0"') === 1 && /<button type="button" disabled=""[^>]*>Melden<\/button>/.test(rf));
check("another item's open menu leaves this one closed", text(reportForm({ trust: { kind: "report", itemId: "it-other", attemptId: null } })) === "Frage melden");
calls.length = 0;
const closedMenu = ConceptReportMenu({ itemId: "it-median", attemptId: "at-1", beforeAnswer: false, reported: false, language: "german", actions, trust: null });
check("closed after an answer: „Frage melden“ opens it for this answer", press(closedMenu, "Frage melden") && eq(calls, [["openTrust", { kind: "report", itemId: "it-median", attemptId: "at-1" }]]));
calls.length = 0;
const header = ConceptReportMenu({ itemId: "it-median", attemptId: null, beforeAnswer: true, reported: false, language: "german", actions, trust: null });
check("before answering: a „⋯“ named „Frage melden“", press(header, "Frage melden") && eq(calls, [["openTrust", { kind: "report", itemId: "it-median", attemptId: null }]]) && textIn(header) === "");
check("reported: „Danke — die Frage zählt nicht und wird geprüft.“ instead of the menu", text(reportForm({ reported: true })) === "Danke — die Frage zählt nicht und wird geprüft.");
check("…a ticked case is retired, not re-checked: „… kommt nicht wieder.“", text(reportForm({ reported: true, removed: true })) === "Danke — die Frage zählt nicht und kommt nicht wieder.");
check("English", text(reportForm({ language: "english", beforeAnswer: true })).endsWith("Report & skip") && reportForm({ language: "english" }).includes("What&#x27;s wrong? (optional)"));

// §2 the appeal form
console.log("appeal form");
const appealable = attempt({ appealAllowed: true });
const appealTrust: TrustForm = { kind: "appeal", itemId: "it-d1", attemptId: "at-d1" };
const af = (a: AttemptView, trust: TrustForm | null = appealTrust, language = "german") => render(h(ConceptAppealForm, { attempt: a, language, actions, trust }));
const open = af(appealable);
check("open: its trigger stays, then „Einspruch gegen die Bewertung“, what is checked (Rev. 4, pages 12, 14), the prompt, „Einspruch senden“",
  text(open) === "Einspruch Einspruch gegen die Bewertung Geprüft wird mit deiner Antwort, der Karte (Rev. 4) und den Folienseiten 12, 14. Einspruch senden" &&
  open.includes('placeholder="Was wurde falsch bewertet? Nenne, wenn möglich, die Folie."'));
check("its maxlength = concept-verdicts.ts › APPEAL_MAX_CHARS, its field focused", new RegExp(`<textarea autofocus=""[^>]*maxLength="${APPEAL_MAX_CHARS}"`).test(open));
check("no pages known: the card alone", text(af({ ...appealable, deep: deepGrade({ pages: [] }) })).includes("Geprüft wird mit deiner Antwort und der Karte (Rev. 4)."));
calls.length = 0;
check("closed: „Einspruch“ opens it for this attempt", press(ConceptAppealForm({ attempt: appealable, language: "german", actions, trust: null }), "Einspruch") && eq(calls, [["openTrust", appealTrust]]));
check("not allowed and none filed: nothing", af({ ...appealable, appealAllowed: false }, null) === "");
const ruled = (state: "pending" | "kept" | "raised" | "lowered" | "error", o: Partial<NonNullable<AttemptView["appeal"]>> = {}, a: Partial<AttemptView> = {}) =>
  text(af({ ...appealable, appealAllowed: false, appeal: { state, source: null, cardPatched: false, ...o }, ...a }, null));
check("pending: „Einspruch wird geprüft…“", ruled("pending") === "Einspruch Einspruch wird geprüft…");
check("raised: „Angehoben: Richtig“ (the answer's verdict word, D6) with the page the ruling rests on",
  ruled("raised", { source: SRC }, { deep: deepGrade({ verdict: "pass" }) }).startsWith("Einspruch Angehoben: Richtig „Der Median ist robust") && ruled("raised", { source: SRC }).endsWith("Folie öffnen"));
check("kept: „Bleibt: Nicht ganz“, its page too; lowered: „Gesenkt: Nicht ganz“ — never a percentage nor the model's note",
  ruled("kept") === "Einspruch Bleibt: Nicht ganz" && ruled("kept", { source: SRC }).startsWith("Einspruch Bleibt: Nicht ganz „Der Median") && ruled("lowered") === "Einspruch Gesenkt: Nicht ganz");
check("…a micro grade's: „Bleibt: Teilweise richtig“",
  ruled("kept", {}, { deep: null, gradedBy: "micro", verdict: { result: "partial", sources: [], overridable: false } }) === "Einspruch Bleibt: Teilweise richtig");
check("„Karte korrigiert“; a stopped appeal „Einspruch eingelegt“", ruled("raised", { cardPatched: true }).includes("Karte korrigiert") && ruled("error") === "Einspruch Einspruch eingelegt");
check("English outcomes", appealOutcome({ ...appealable, deep: deepGrade({ verdict: "pass" }), appeal: { state: "raised", source: null, cardPatched: false } }, false) === "Raised: Correct"
  && appealOutcome({ ...appealable, appeal: { state: "kept", source: null, cardPatched: false } }, false) === "Stays: Not quite");

// §3 the regrade button
console.log("regrade");
calls.length = 0;
const rb = ConceptRegradeButton({ attemptId: "at-d1", language: "german", actions });
check("„Nicht bewertet — erneut bewerten“ (btn-secondary) → regrade", textIn(rb).includes("Nicht bewertet — erneut bewerten") && /btn-secondary/.test(String(rb.props.className)) && press(rb, "erneut bewerten") && eq(calls, [["regrade", "at-d1"]]));

// §4 the deep result
console.log("deep result");
const dp = (o: Partial<ConceptDeepResultProps> = {}): ConceptDeepResultProps => ({ attempt: attempt(), deep: deepGrade(), label: "Median", language: "german", open: true, actions, trust: null, ...o });
const dr = (o: Partial<ConceptDeepResultProps> = {}) => text(render(h(ConceptDeepResult, dp(o))));
const full = dr();
const QUOTES = "„Der Median ist robust gegenüber Ausreißern.“ Folie 12 · STAT2 · VL 3 Lagemaße Folie öffnen „Ein Ausreißer verschiebt nur den Rand der geordneten Stichprobe.“ Folie 14";
check("open: its name, „Nicht ganz“ on clay, then its element facts' words in order (D6)",
  full.startsWith(`Median Nicht ganz ${QUOTES}`) && render(h(ConceptDeepResult, dp())).includes("bg-(--grade-fail-wash)"), full);
check("…and nothing else: no card, mastery, credited or missing points, depth line, RETRY note, model or card chip",
  !/%|Was dir|Was fehlte|Tiefe|Nachfassen|bewertet von|Rev\.|Rangfolge|Nachziehen/.test(full), full);
check("a pass: „Richtig“ on sage", dr({ deep: deepGrade({ verdict: "pass" }) }).startsWith("Median Richtig „Der Median") && render(h(ConceptDeepResult, dp({ deep: deepGrade({ verdict: "pass" }) }))).includes("bg-(--grade-pass-wash)"));
check("„Weiß ich nicht“: „So steht es auf der Folie:“ over the same words", dr({ attempt: attempt({ dontKnow: true }) }).startsWith(`Median So steht es auf der Folie: ${QUOTES}`));
check("„Weiß ich nicht“ with no quote (a legacy item's elements cite no fact): it says so, never a colon over nothing",
  dr({ attempt: attempt({ dontKnow: true }), deep: deepGrade({ sources: [] }) }) === "Median Notiert — die Folie hat dazu keinen Satz.");
const disputed = deepGrade({ verdict: "pass", audit: "disputed" });
check("a disputed second grading counts for nothing: „Zählt nicht“ (ink, never „Richtig“), then „Zweitbewertung weicht ab — zählt nicht“",
  dr({ deep: disputed }).startsWith(`Median Zählt nicht ${QUOTES}`) && dr({ deep: disputed }).includes("Zweitbewertung weicht ab — zählt nicht") && !dr({ deep: disputed }).includes("Richtig")
  && !render(h(ConceptDeepResult, dp({ deep: disputed }))).includes("grade-pass") && !full.includes("Zweitbewertung"));
check("…its row too: „Median Zählt nicht“ on paper, English „Doesn't count“", dr({ deep: disputed, open: false, onToggle: () => {} }) === "Median Zählt nicht"
  && render(h(ConceptDeepResult, dp({ deep: disputed, open: false }))).includes("bg-paper-2 text-ink-600\">Zählt nicht") && dr({ deep: disputed, open: false, language: "english" }) === "Median Doesn't count");
check("English: Not quite / Correct", dr({ language: "english" }).startsWith("Median Not quite “Der Median") && dr({ language: "english", deep: deepGrade({ verdict: "pass" }) }).startsWith("Median Correct"));
check("„Einspruch“ while allowed, none otherwise", dr({ attempt: appealable }).includes("Einspruch") && !full.includes("Einspruch"));
const parent = dr({ attempt: null, deep: deepGrade(), actions: null });
check("a RETRY's parent (attempt null): the result read-only — its verdict and words, no appeal", parent.startsWith(`Median Nicht ganz ${QUOTES}`) && !parent.includes("Einspruch"));
calls.length = 0;
const toggle = () => { calls.push(["toggle"]); };
const closed = ConceptDeepResult(dp({ open: false, onToggle: toggle }));
const opened = ConceptDeepResult(dp({ onToggle: toggle }));
const slots = (el: El | null): ReactNode[] => [el?.props.children].flat();
const btn = (el: El | null) => slots(el)[0] as El;
check("closed and collapsible: one row (label, verdict word — never the mastery) that opens it", textIn(btn(closed)).startsWith("Median") && press(closed, "Median") && eq(calls, [["toggle"]]) &&
  text(render(h(ConceptDeepResult, dp({ open: false, onToggle: toggle })))) === "Median Nicht ganz");
check("closed, not collapsible: a plain row", closed !== null && walk(ConceptDeepResult(dp({ open: false }))).every((e) => typeof e.props.onClick !== "function"));
calls.length = 0;
check("UI-10: closed and open one wrapper, the toggle in its first slot (React keeps that button, the focus with it): aria-expanded false → true; open it folds it",
  closed?.type === "div" && opened?.type === "div" && slots(closed).length === slots(opened).length && [btn(closed), btn(opened)].every((b) => b?.type === "button")
  && btn(closed).props["aria-expanded"] === false && btn(opened).props["aria-expanded"] === true && press(btn(opened), "Median") && eq(calls, [["toggle"]]));
check("…open, the result names it: the toggle keeps „Median Nicht ganz“ as its name (sr-only), controls the panel; no second control („Schließen“), none when not collapsible",
  /<button type="button" aria-expanded="true" aria-controls="concept-result-at-d1"[^>]*><span class="sr-only">Median<\/span>.*?<span class="sr-only"><span[^>]*>Nicht ganz<\/span><\/span>/.test(render(h(ConceptDeepResult, dp({ onToggle: toggle }))))
  && walk(opened).filter((e) => "aria-expanded" in e.props).length === 1 && !press(opened, "Schließen") && !walk(ConceptDeepResult(dp())).some((e) => "aria-expanded" in e.props));
const raw = "- Geschätzte Beherrschung dieser Aufgabe: 40 %\n- Was der Student gut gemacht hat: -\n- Fachliches Feedback an den Studenten:";
check("v1's TaskReviewCard (untouched; no longer under a Konzept result) given a raw body still shows it",
  text(render(h(TaskReviewCard, { number: 1, label: "Median", assessment: { heading: "Median", index: 1, mastery: 40, body: raw }, language: "german", defaultOpen: true }))).includes("gut gemacht hat: -"));
calls.length = 0;
const ungraded = attempt({ state: "ungraded", regradable: true, deep: null, countsAs: "none" });
check("left ungraded: „Nicht bewertet — erneut bewerten“", dr({ attempt: ungraded, deep: null }) === "Median Nicht bewertet — erneut bewerten" &&
  press(ConceptRegradeButton(walk(ConceptDeepResult(dp({ attempt: ungraded, deep: null }))).find((e) => e.type === ConceptRegradeButton)?.props as never), "erneut") && eq(calls, [["regrade", "at-d1"]]));
check("being graded: „wird bewertet · Platz 2“", dr({ attempt: attempt({ state: "pending", deep: null, countsAs: "pending", queuePos: 2 }), deep: null }) === "Median wird bewertet · Platz 2");
check("voided: „Diese Frage war fehlerhaft — zählt nicht“; nothing without an attempt or a grade",
  dr({ attempt: attempt({ state: "void", deep: null, countsAs: "void" }), deep: null }).endsWith("Diese Frage war fehlerhaft — zählt nicht") && dr({ attempt: null, deep: null }) === "");

// §5 the summary
console.log("summary");
const setAnswer = (id: string, hits: boolean[], o: Partial<AttemptView> = {}) => attempt({
  id, itemId: "it-lage", gradedBy: "micro", deep: null, countsAs: hits.filter(Boolean).length >= 4 ? "correct" : "miss", label: { moduleCode: "STAT2", family: "set_recall", concept: "Lagemaße" },
  micro: { ok: hits.filter(Boolean).length >= 4 }, verdict: { result: hits.filter(Boolean).length >= 4 ? "correct" : "partial", sources: [SRC], overridable: false }, ...o,
});
const graded = (id: string, itemId: string, mastery: number, concept: string, o: Partial<AttemptView> = {}) =>
  attempt({ id, itemId, deep: deepGrade({ mastery, verdict: mastery >= 60 ? "pass" : "fail" }), label: { moduleCode: "STAT2", family: "deep", concept }, ...o });
const ATTEMPTS: AttemptView[] = [
  graded("d-a", "it-a", 30, "Median"),
  setAnswer("s-1", [false, true, true, true, true]),
  graded("d-b", "it-b", 85, "Modus"),
  graded("c-1", "it-chain", 60, "Varianz-Schrittfolge", { next: { stepId: "s2", text: "Schritt 2", reference: "Referenz: Quadrierte Abweichungen" } }),
  graded("c-2", "it-chain", 70, "Varianz"),
  graded("d-c", "it-c", 55, "Spannweite"),
  attempt({ id: "d-p", itemId: "it-p", state: "pending", deep: null, countsAs: "pending", queuePos: 3, label: { moduleCode: "STAT2", family: "deep", concept: null } }),
  setAnswer("s-2", [false, true, true, false, true], { itemId: "it-lage2" }),
  setAnswer("s-3", [false, true, true, true, true]),
  setAnswer("s-4", [false, false, false, false, false], { state: "pending", countsAs: "pending" }),
  attempt({ id: "u-1", itemId: "it-u", state: "ungraded", deep: null, countsAs: "none", regradable: true, gradedBy: "micro", label: { moduleCode: "STAT2", family: "forward_cue", concept: null } }),
  attempt({ id: "u-2", itemId: "it-u", state: "ungraded", deep: null, countsAs: "none", regradable: true, gradedBy: "micro", label: { moduleCode: "STAT2", family: "forward_cue", concept: null } }),
  attempt({ id: "u-3", itemId: "it-v", state: "ungraded", deep: null, countsAs: "none", regradable: true, label: { moduleCode: "STAT2", family: "deep", concept: null } }),
];
const SUMMARY: NonNullable<RundeView["summary"]> = { minutes: 11, firstTry: 7, total: 9, relearned: 2, deepGraded: 4, deepPending: 1, ungraded: 2, sure: { n: 5, right: 4 }, next: { key: "k-stat1", moduleCode: "STAT1", moduleName: "Statistik I", estMin: 12 } };
const runde = (o: Partial<RundeView> = {}): RundeView => ({
  id: "ru-1", key: "k-stat2", mode: "study", moduleCode: "STAT2", moduleName: "Statistik II", serverNow: "2026-10-06T08:20:00.000Z", startedAt: "2026-10-06T08:05:00.000Z",
  endsAt: null, predicted: null, items: [item("it-lage", "set_recall"), item("it-p", "deep", { depth: 3 })], queue: [], attempts: ATTEMPTS, pending: 1, gradingDelayed: false,
  summary: SUMMARY, mockResult: null, ...o,
});
const sp = (o: Partial<ConceptRundeSummaryProps> = {}): ConceptRundeSummaryProps => ({
  runde: runde(), language: "german", actions, trust: null, openResultId: null, onOpenResult: (id) => { calls.push(["open", id]); },
  onNextRunde: (key) => { calls.push(["nextRunde", key]); }, onBackToDay: () => { calls.push(["day"]); }, ...o,
});
const sum = render(h(ConceptRundeSummary, sp()));
const st = text(sum);
check("„Runde fertig“ and its lines", st.startsWith("STAT2 Runde fertig 11 Min · 7/9 beim ersten Versuch · 2 nachgelernt 4 Tiefenfragen bewertet · 1 in Arbeit Bei „sicher“: 4/5 richtig"));
check("lines with nothing to say stay out", text(render(h(ConceptRundeSummary, sp({ runde: runde({ summary: { ...SUMMARY, relearned: 0, deepGraded: 0, deepPending: 0, sure: { n: 0, right: 0 } } }) })))).startsWith("STAT2 Runde fertig 11 Min · 7/9 beim ersten Versuch 3 nicht bewertet"));
check("no first answer graded yet: no „0/0“ beside the minutes", text(render(h(ConceptRundeSummary, sp({ runde: runde({ summary: { ...SUMMARY, firstTry: 0, total: 0, relearned: 0, deepGraded: 0, deepPending: 2 } }) })))).startsWith("STAT2 Runde fertig 11 Min 0 Tiefenfragen bewertet · 2 in Arbeit"));
check("the deep results: graded and pending, a chain once by its last step, never a list or quick answer", eq(summaryResults(runde()).map((a) => a.id), ["d-a", "d-b", "c-2", "d-c", "d-p"]));
check("the two weakest by mastery open by default", eq([...weakestResultIds(summaryResults(runde()))].sort(), ["d-a", "d-c"]));
check("open: opened elsewhere, else his tap, else the weakest",
  resultOpen("d-b", "d-b", {}, new Set(["d-a"])) && !resultOpen("d-a", null, { "d-a": false }, new Set(["d-a"])) && resultOpen("d-b", null, { "d-b": true }, new Set()) &&
  resultOpen("d-a", null, {}, new Set(["d-a"])) && !resultOpen("d-b", null, {}, new Set(["d-a"])) && resultOpen("d-a", "d-a", { "d-a": false }, new Set()));
check("rendered: the weakest two open (their verdict and words), the others as rows with their verdict word, the pending one at its place",
  count(sum, 'id="concept-result-') === 2 && st.includes("Median Nicht ganz „Der Median") && st.includes("Spannweite Nicht ganz „Der Median") && st.includes("Modus Richtig") && st.includes("Varianz Richtig") &&
  !/\d+\s?%/.test(st) && st.includes("Fall wird bewertet · Platz 3"), st);
check("a chain's earlier step is never listed", !st.includes("Varianz-Schrittfolge"));
check("opened elsewhere: open here too", render(h(ConceptRundeSummary, sp({ openResultId: "d-b" }))).includes('id="concept-result-d-b"'));
check("ungraded: each answer (R2-COR-04: a chain's steps once)", eq(ungradedIdsOf(runde()), ["u-1", "u-2", "u-3"]));
calls.length = 0;
const tree = ConceptRundeSummary(sp());
check("„3 nicht bewertet — erneut bewerten“ regrades each", st.includes("3 nicht bewertet — erneut bewerten") && press(tree, "nicht bewertet — erneut bewerten") && eq(calls, [["regrade", "u-1"], ["regrade", "u-2"], ["regrade", "u-3"]]));
check("the micro rows: each item's latest answer once graded, by its verdict word (D6) — no „Nicht genannt“, no note; a newer pending one hides the grade it replaces",
  eq(microRows(runde()).map((a) => a.id), ["s-2"]) && st.includes("Lagemaße Teilweise richtig") && !st.includes("Lagemaße Richtig") && !st.includes("Nicht genannt"), st);
calls.length = 0;
const nextBtn = walk(tree).find((e) => e.type === "button" && textIn(e).includes("Nächste Runde"));
check("„Nächste Runde: STAT1 · ≈ 12 Min“ (btn-primary) → onNextRunde(key)", textIn(nextBtn).startsWith("Nächste Runde: STAT1 · ≈ 12 Min") && /btn-primary/.test(String(nextBtn?.props.className)) && press(tree, "Nächste Runde") && eq(calls, [["nextRunde", "k-stat1"]]));
calls.length = 0;
check("„Zur Übersicht“ (btn-secondary) → onBackToDay", press(tree, "Zur Übersicht") && eq(calls, [["day"]]) && /btn-secondary/.test(String(walk(tree).find((e) => textIn(e) === "Zur Übersicht")?.props.className)));
check("no next Runde: no such button", !text(render(h(ConceptRundeSummary, sp({ runde: runde({ summary: { ...SUMMARY, next: null } }) })))).includes("Nächste Runde"));
check("no summary yet: the heading and the way back", text(render(h(ConceptRundeSummary, sp({ runde: runde({ summary: null, attempts: [] }) })))) === "STAT2 Runde fertig Zur Übersicht");
check("English", text(render(h(ConceptRundeSummary, sp({ language: "english" })))).startsWith('STAT2 Round done 11 min · 7/9 right first time · 2 relearned 4 deep questions graded · 1 in progress When "sure": 4/5 right') &&
  text(render(h(ConceptRundeSummary, sp({ language: "english" })))).includes(`Worth rereading Lagemaße Partly correct “${SRC.anchor}” Slide `)
  && text(render(h(ConceptRundeSummary, sp({ language: "english" })))).endsWith("Next round: STAT1 · ≈ 12 min Back to overview"));

// §6 TaskReviewCard's hideRetrieve
console.log("TaskReviewCard");
const card = (o: { hideRetrieve?: boolean } = {}) => render(h(TaskReviewCard, { number: 1, label: "Median", language: "german", assessment: { heading: "Median", index: 1, mastery: 40, body: GOOD }, defaultOpen: true, ...o }));
check("without hideRetrieve: the Nachziehen CTA", text(card()).includes("Nachziehen"));
check("with it: none, the write-up still there", !text(card({ hideRetrieve: true })).includes("Nachziehen") && text(card({ hideRetrieve: true })).includes("Der Median hängt nur von der Rangfolge ab."));
check("false renders exactly what an omitted prop does (every v1 call site)", card({ hideRetrieve: false }) === card());

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (results 2) checks passed");
