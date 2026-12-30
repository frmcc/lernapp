// @suite conceptui
// Konzept-Lernen team engine P10, review round — what the views show (book §6.4 „Instant feedback“, „Flash-graded items“, report and
// appeal, „Touch“; §6.5 summary; §6.9): runde-results' reads (the summary's micro rows and the results it marks seen, the live line, the
// progress and a chain's steps); the summary's verdict words (D6); the trust controls' mounted triggers and their forms; the
// confidence group and the „geraten“ chip; the Runde with its item above the verdict, its phone header and bar, the ordered list's
// hanging numbers; the desk's live region, its focus rescue and the day's focus anchors. Pure renders (react-dom/server) and the
// views' element trees, statistics fixtures (M5 Statistik II); text pins only where no render reaches (handlers, effects).
import { readFileSync } from "node:fs";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptConfidence, GuessChip } from "../src/components/concepts/ConceptConfidence";
import { ConceptDayPlan, type ConceptDayPlanProps } from "../src/components/concepts/ConceptDayPlan";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { ConceptRunde } from "../src/components/concepts/ConceptRunde";
import { ConceptRundeBar } from "../src/components/concepts/ConceptRundeBar";
import { ConceptRundeSummary } from "../src/components/concepts/ConceptRundeSummary";
import { ConceptAppealForm, ConceptReportMenu } from "../src/components/concepts/ConceptTrust";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { resultToastText, verdictWordOf } from "../src/lib/concepts/concept-labels";
import { answeredAll, chainDone, landedLine, microRows, progressOf, recapOf, summarySeenIds, throughOf } from "../src/lib/concepts/runde-results";
import { INITIAL_RUNDE_STATE, rundeReducer, type AttemptActions, type RundeControls, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";
import { attempt as hookAttempt, dayView, installFetch, params, plain, renderDesk, rundeRow, teamDeck } from "./concept-ui-hooks-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const textOf = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** React 19's server markup keeps some attribute names camelCased; HTML reads them case-blind. */
const html = (node: ReactElement) => renderToStaticMarkup(node).replace(/ ([A-Za-z][A-Za-z-]*)=/g, (_, n: string) => ` ${n.toLowerCase()}=`);
const count = (hay: string, needle: string) => hay.split(needle).length - 1;
type El = ReactElement<{ children?: ReactNode; onClick?: () => void; [k: string]: unknown }>;
function walk(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (isValidElement(node)) { out.push(node as El); walk((node.props as { children?: ReactNode }).children, out); }
  return out;
}

// ── fixtures: M5 Statistik II ──
const noop = () => {};
const item = (id: string, o: Partial<RundeItemView>): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5",
  moduleName: "Statistik II", headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: false,
  refresh: false, estSeconds: 20, ...o,
});
const VAR = item("i-var", { text: "Wie heißt der Mittelwert der quadrierten Abweichungen vom Mittelwert?" });
const SD = item("i-sd", { family: "forward_cue", answerMode: "sentence", gradedBy: "flash", text: "Was gibt die Standardabweichung an?" });
const MED = item("i-med", { family: "forward_cue", answerMode: "sentence", gradedBy: "flash", text: "Was gibt der Median an?" });
const DEEP = item("i-deep", { family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", depth: 2, headerConcept: "Varianz", text: "Grenze die Varianz ab." });
const SEQ = item("i-seq", { family: "set_recall", answerMode: "lines", text: "Nenne die Schritte eines Hypothesentests in ihrer Reihenfolge.", set: { ordered: true, showSize: false, size: 4 } });
const CHAIN = item("i-chain", { family: "chain", answerMode: "chain", gradedBy: "pro", confidenceMode: "three", text: "Eine Studie vergleicht zwei Lerngruppen.",
  chain: { stepCount: 3, step: { key: "s1", prompt: "Welche Hypothese prüft die Studie?" } } });
const deepGrade = (mastery: number): DeepGradeView => ({ mastery, verdict: mastery >= 60 ? "pass" : "fail", sources: [], audit: "none", cardRev: 1, pages: [4] });
const att = (id: string, itemId: string, family: AttemptView["label"]["family"], o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "r1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family, concept: null }, gradedAt: null, seen: false, ...o,
});
const micro = (ok: boolean): NonNullable<AttemptView["micro"]> => ({ ok });
const runde = (o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "2026-11-10:M5:1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T08:00:00.000Z", startedAt: "2026-11-10T08:00:00.000Z",
  endsAt: null, predicted: null, items: [VAR, SD, MED, DEEP], queue: ["i-var", "i-sd", "i-med", "i-deep"], attempts: [], pending: 0, gradingDelayed: false,
  summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]): RundeState => events.reduce(rundeReducer, s);
const opened = (r: RundeView) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });
const calls: unknown[][] = [];
const actions: AttemptActions = {
  override: (id) => { calls.push(["override", id]); }, regrade: (id) => { calls.push(["regrade", id]); }, appeal: (id, t) => { calls.push(["appeal", id, t]); },
  report: (...a) => { calls.push(["report", ...a]); }, openTrust: (f) => { calls.push(["openTrust", f]); }, closeTrust: () => { calls.push(["closeTrust"]); },
};

// §1 runde-results' reads (P10-SF-02, P10-SF-03, P10-UI-05)
console.log("§1 reads");
{
  const v = (result: "correct" | "partial" | "wrong") => ({ result, sources: [], overridable: false });
  const sdMiss = att("a-sd1", "i-sd", "forward_cue", { gradedBy: "micro", countsAs: "miss", micro: micro(false), verdict: v("wrong") });
  const sdOk = att("a-sd2", "i-sd", "forward_cue", { gradedBy: "micro", micro: micro(true), verdict: v("correct") });
  const medMiss = att("a-med", "i-med", "forward_cue", { gradedBy: "micro", countsAs: "miss", micro: micro(false), verdict: v("partial") });
  const blank = att("a-blank", "i-var", "reverse_cue", { gradedBy: "micro", countsAs: "miss", micro: micro(false), verdict: v("wrong") });
  const waiting = att("a-wait", "i-deep", "deep", { state: "pending", countsAs: "pending", gradedBy: "deep" });
  const rows = microRows({ attempts: [sdMiss, medMiss, sdOk, blank, waiting] });
  check("micro rows: one per item, its latest micro grade, each a row (its verdict word, D6); a pending grade: no row",
    eq(rows.map((r) => r.id), ["a-sd2", "a-med", "a-blank"]), JSON.stringify(rows.map((r) => r.id)));
  const weak = att("d-weak", "i-deep", "deep", { gradedBy: "deep", countsAs: "miss", deep: deepGrade(30) });
  const mid = att("d-mid", "i-x", "deep", { gradedBy: "deep", deep: deepGrade(55) });
  const strong = att("d-strong", "i-y", "deep", { gradedBy: "deep", deep: deepGrade(90) });
  const seenAlready = att("d-seen", "i-z", "deep", { gradedBy: "deep", deep: deepGrade(10), seen: true });
  const ended = run(opened(runde({ attempts: [weak, mid, strong, seenAlready, waiting] })), { type: "ended", runde: runde({ queue: [], attempts: [weak, mid, strong, seenAlready, waiting] }) });
  check("the summary's open results count as seen once the Runde ended: the two weakest graded ones not yet seen (their RETRYs lead the next Runde)",
    ended.phase === "summary" && ended.ended && eq(summarySeenIds(ended).sort(), ["d-weak"]), JSON.stringify(summarySeenIds(ended)));
  const two = run(opened(runde({ attempts: [weak, mid, strong] })), { type: "ended", runde: runde({ queue: [], attempts: [weak, mid, strong] }) });
  check("…both of the two weakest when neither was seen; none before the end (a RETRY then would pull him back into the Runde)",
    eq(summarySeenIds(two).sort(), ["d-mid", "d-weak"]) && summarySeenIds(opened(runde({ queue: [], attempts: [weak, mid] }))).length === 0);
  // [2026-12-30] a result that lands on the ended summary: the summary is read anew — its counts are the server's, the next Runde the end named stays
  const counts = { minutes: 4, relearned: 0, ungraded: 0, sure: { n: 0, right: 0 } }, next = { key: "k-2", moduleCode: "M5", moduleName: "Statistik II", estMin: 4 };
  const atEnd = run(opened(runde({ attempts: [waiting] })), { type: "ended", runde: runde({ queue: [], attempts: [waiting], summary: { ...counts, firstTry: 0, total: 0, deepGraded: 0, deepPending: 1, next } }) });
  const reread = run(atEnd, { type: "polled", runde: runde({ queue: [], attempts: [strong], summary: { ...counts, firstTry: 1, total: 1, deepGraded: 1, deepPending: 0, next: null } }) });
  check("a landed result: the summary's counts follow it, the next Runde and the finished screen stay", reread.phase === "summary" && reread.ended && reread.runde?.summary?.firstTry === 1
    && reread.runde.summary.deepPending === 0 && eq(reread.runde.summary.next, next), JSON.stringify(reread.runde?.summary));
  check("the live line: a deep result as its toast, a micro grade its verdict word (no „fehlt“, no %), a ruling, an answer left ungraded; nothing for a voided one",
    landedLine(strong, true) === "Ergebnis da: M5 · Tiefenfrage — Richtig" && landedLine(sdOk, true) === "M5 · Kurzfrage: Richtig"
    && landedLine(sdMiss, false) === "M5 · Quick recall: Not quite" && landedLine(medMiss, true) === "M5 · Kurzfrage: Teilweise richtig"
    && landedLine({ ...mid, deep: deepGrade(75), appeal: { state: "raised", source: null, cardPatched: false } }, true) === "M5 · Tiefenfrage: Einspruch — Angehoben: Richtig"
    && landedLine(att("u", "i-deep", "deep", { state: "ungraded" }), true) === "M5 · Tiefenfrage: Nicht bewertet — erneut bewerten" && landedLine(att("v", "i-var", "reverse_cue", { state: "void" }), true) === null);
  const lost = att("d-lost", "i-y", "deep", { gradedBy: "deep", deep: { ...deepGrade(90), audit: "disputed" } });
  check("a pro grade its second grading disputes: „Zählt nicht“ in the live line and the toast, never the verdict it lost (D6)",
    landedLine(lost, true) === "Ergebnis da: M5 · Tiefenfrage — Zählt nicht" && resultToastText(lost, false) === "Result ready: M5 · Deep question — Doesn't count"
    && eq(verdictWordOf(lost, true), { tone: "mid", text: "Zählt nicht" }));
  const step1 = att("c-1", "i-chain", "chain", { state: "pending", countsAs: "pending", gradedBy: "deep", next: { stepId: "s2", text: "Welcher Test passt?", reference: "t-Test (S. 12)" } });
  const chainState = run(opened(runde({ items: [CHAIN, VAR], queue: ["i-chain", "i-var"] })), { type: "submit" }, { type: "answered", res: { attempt: step1, queue: ["i-chain", "i-var"], appended: [] } });
  check("progress and a chain's steps read from the state (moved out of the view): „1 von 2“, step 1's prompt and reference",
    eq(progressOf(chainState), { i: 1, n: 2, again: 0 }) && eq(chainDone(chainState, CHAIN), [{ prompt: "Welche Hypothese prüft die Studie?", reference: "t-Test (S. 12)" }]));
  const sdWait = att("a-sdw", "i-sd", "forward_cue", { state: "pending", countsAs: "pending", gradedBy: "micro" });
  const sWait = run(opened(runde({ items: [SD, VAR], queue: ["i-sd", "i-var"] })), { type: "submit" }, { type: "answered", res: { attempt: sdWait, queue: ["i-var", "i-sd"], appended: [] } });
  const sMissed = run(sWait, { type: "landed", attempts: [{ ...sdWait, state: "graded", countsAs: "miss", micro: micro(false) }] });
  check("VIS-3: „+k nochmal“ counts real requeues: a pending answer's tentative slot 0, its landed miss 1",
    progressOf(sWait)?.again === 0 && progressOf(sMissed)?.again === 1, JSON.stringify([progressOf(sWait), progressOf(sMissed)]));
  // polish P7 [owner 2026-11-30]: the line under the header — answered over the items plus „+k nochmal“; it may drop (the view holds it)
  check("throughOf: a chain mid-way 0, a pending answer counts (1/2), its landed miss comes back (1/3: in the denominator, never full beside „+k nochmal“)",
    throughOf(chainState) === 0 && throughOf(sWait) === 1 / 2 && throughOf(sMissed) === 1 / 3 && throughOf(INITIAL_RUNDE_STATE) === null,
    JSON.stringify([throughOf(chainState), throughOf(sWait), throughOf(sMissed)]));
  // polish review [owner 2026-12-01]: the last answer still being graded keeps the last step open (its miss brings the item back)
  const sLast = run(opened(runde({ items: [SD], queue: ["i-sd"] })), { type: "submit" }, { type: "answered", res: { attempt: sdWait, queue: [], appended: [] } });
  const sLastOk = run(sLast, { type: "landed", attempts: [{ ...sdWait, state: "graded", countsAs: "correct", micro: micro(true) }] });
  const deepWait = att("d-wait", "i-deep", "deep", { state: "pending", countsAs: "pending", gradedBy: "deep" });
  const sDeepOut = run(opened(runde({ items: [DEEP], queue: ["i-deep"] })), { type: "submit" }, { type: "answered", res: { attempt: deepWait, queue: [], appended: [] } });
  check("throughOf: never full while a quick answer is graded (one step short, 0 of 1), full once it passes; a deep answer in work holds nothing; answeredAll: every item answered, none again",
    throughOf(sLast) === 0 && throughOf(sLastOk) === 1 && throughOf(sDeepOut) === 1 && answeredAll(sLast) && answeredAll(sLastOk) && !answeredAll(sWait) && !answeredAll(sMissed),
    JSON.stringify([throughOf(sLast), throughOf(sLastOk), throughOf(sDeepOut), answeredAll(sLast), answeredAll(sWait), answeredAll(sMissed)]));
}

// §2 the summary's micro rows (P10-SF-02)
console.log("§2 summary");
{
  const sum = (attempts: AttemptView[], language = "german") => textOf(html(h(ConceptRundeSummary, {
    runde: runde({ queue: [], attempts, summary: { minutes: 6, firstTry: 1, total: 3, relearned: 0, deepGraded: 0, deepPending: 0, ungraded: 0, sure: { n: 0, right: 0 }, next: null } }),
    language, actions, trust: null, openResultId: null, onOpenResult: noop, onNextRunde: noop, onBackToDay: noop,
  })));
  const sdPending = att("a-sd", "i-sd", "forward_cue", { state: "pending", countsAs: "pending", gradedBy: "micro" });
  const before = sum([sdPending]);
  const named = (id: string, item: string, concept: string, o: Partial<AttemptView> = {}) => {
    const a = att(id, item, "forward_cue", { gradedBy: "micro", micro: micro(true), ...o });
    return { ...a, label: { ...a.label, concept } };
  };
  const after = sum([{ ...sdPending, state: "graded", countsAs: "miss", micro: micro(false) }, named("a-med", "i-med", "Median")]);
  check("the verdict word per micro-graded item („Nicht ganz“ / „Richtig“, never „fehlt: …“), named by its family until a concept names it — filling in as the grade lands",
    !before.includes("Nicht ganz") && !before.includes("Richtig") && after.includes("Zum Nachlesen Kurzfrage Nicht ganz Folie sagt etwas anderes Richtig Median") && !after.includes("fehlt"), after);   // [review 10-24] a miss keeps its trust row
  check("English: „Not quite“ / „Correct“", sum([att("a-med", "i-med", "forward_cue", { gradedBy: "micro", micro: micro(true) })], "english").includes("Correct Quick recall"));
  // [design pass, 2026-12-30] what was no hit first, the right ones as names
  const gaveUp = named("a-dk", "i-iqa", "Interquartilsabstand", { gradedBy: "code", micro: null, dontKnow: true, countsAs: "miss", verdict: { result: "dont_know", sources: [], overridable: false } });
  const byCode = named("a-code", "i-mod", "Modus", { gradedBy: "code", micro: null, verdict: { result: "correct", sources: [], overridable: false } });
  const mixed = [named("a-1", "i-1", "Median"), named("a-2", "i-2", "Median"), gaveUp, byCode, named("a-3", "i-3", "Varianz", { countsAs: "miss", micro: micro(false) }), named("a-4", "i-4", "Varianz"),
    named("a-5", "i-5", "Spannweite", { state: "pending", countsAs: "pending", micro: null }), named("a-6", "i-6", "z-Wert", { state: "void", countsAs: "void", micro: null })];
  const recap = recapOf(runde({ attempts: mixed }), true);
  check("recapOf: every quick answer that was no hit, a „Weiß ich nicht“ graded by code too; the right ones once each by name, none that is also to reread; nothing pending or voided",
    eq(recap.again.map((a) => a.id), ["a-dk", "a-3"]) && eq(recap.right, ["Median", "Modus"]) && recap.ruled.length === 0, JSON.stringify([recap.again.map((a) => a.id), recap.right]));
  check("…a „Weiß ich nicht“ reads „Nicht gewusst“ / “Didn't know”, never „Nicht ganz“; all right: no „Zum Nachlesen“",
    sum([gaveUp]).includes("Zum Nachlesen Interquartilsabstand Nicht gewusst") && sum([gaveUp], "english").includes("Worth rereading Interquartilsabstand Didn't know")
    && !sum([byCode]).includes("Zum Nachlesen") && sum([byCode]).includes("Richtig Modus"), sum([gaveUp]));
  check("closing a result whose appeal editor is open closes the editor too (a form that no longer shows holds nothing)",
    src("src/components/concepts/ConceptRundeSummary.tsx").includes('if (!opening && trust?.kind === "appeal" && trust.attemptId === id) actions.closeTrust();'));
}

// §3 the trust controls (P10-UI-10, P10-UI-07, P10-UI-11, P10-COR-02)
console.log("§3 trust controls");
{
  const menu = (trust: Parameters<typeof ConceptReportMenu>[0]["trust"], beforeAnswer = true) =>
    html(h(ConceptReportMenu, { itemId: "i-var", attemptId: beforeAnswer ? null : "a-1", beforeAnswer, reported: false, language: "german", actions, trust }));
  const open = menu({ kind: "report", itemId: "i-var", attemptId: null });
  const trigger = open.match(/<button[^>]*aria-label="Frage melden"[^>]*>/)?.[0] ?? "";
  check("the „⋯“ stays mounted while its form is open: aria-expanded true, aria-controls the form; closed it reads false with no controls",
    trigger.includes('aria-expanded="true"') && trigger.includes('aria-controls="concept-report-i-var"') && open.includes('<div id="concept-report-i-var" role="group"')
    && /aria-expanded="false"/.test(menu(null)) && !menu(null).includes("aria-controls"));
  check("…the open form is marked data-trust-form (the Runde root leaves its keys alone) and takes its own row below sm",
    /<div id="concept-report-i-var"[^>]*data-trust-form=""[^>]*class="w-full basis-full max-sm:order-last/.test(open));
  check("…its reasons are a radiogroup with one tab stop; the close cross has a 44 px tap target and gives the focus to the trigger first",
    count(open, 'tabindex="0"') === 1 && /<button type="button" aria-label="Schließen" class="tap-target btn-ghost-icon/.test(open)
    && src("src/components/concepts/ConceptTrust.tsx").includes("document.querySelector<HTMLElement>(`[aria-controls=\"${formId}\"]`)?.focus();"));
  calls.length = 0;
  const tree = ConceptReportMenu({ itemId: "i-var", attemptId: "a-1", beforeAnswer: false, reported: false, language: "german", actions, trust: { kind: "report", itemId: "i-var", attemptId: "a-1" } });
  walk(tree).find((e) => e.type === "button" && typeof e.props.onClick === "function")?.props.onClick?.();
  check("„Frage melden“ toggles: pressed while open, it closes the form", eq(calls, [["closeTrust"]]));
  const appealable = att("a-d", "i-deep", "deep", { gradedBy: "deep", countsAs: "miss", deep: deepGrade(40), appealAllowed: true });
  const ap = html(h(ConceptAppealForm, { attempt: appealable, language: "german", actions, trust: { kind: "appeal", itemId: "i-deep", attemptId: "a-d" } }));
  check("„Einspruch“ stays mounted over its editor (aria-expanded true, aria-controls), the editor marked data-trust-form",
    /<button type="button" aria-expanded="true" aria-controls="concept-appeal-a-d"/.test(ap) && /<div id="concept-appeal-a-d" role="group"[^>]*data-trust-form=""/.test(ap));
  const two = html(h(ConceptAppealForm, { attempt: { ...appealable, deep: { ...deepGrade(40), pages: [4, 6] } }, language: "english", actions, trust: { kind: "appeal", itemId: "i-deep", attemptId: "a-d" } }));
  check("VIS-6: one page „der Folienseite 4“, two „slides 4, 6“", textOf(ap).includes("und der Folienseite 4.") && textOf(two).includes("and slides 4, 6."));
  const result = (open: boolean) => html(h(ConceptDeepResult, { attempt: appealable, deep: deepGrade(40), label: "Varianz", language: "german", open, onToggle: noop, actions, trust: null }));
  check("UI-10: the deep result's one toggle: open a 44 px chevron, expanded, controls its panel; closed the row, collapsed",
    /<button type="button" aria-expanded="true" aria-controls="concept-result-a-d" class="tap-target btn-ghost-icon w-9 h-9 /.test(result(true)) && result(true).includes('<div id="concept-result-a-d"')
    && /^<div class="flex flex-col gap-4"><button type="button" aria-expanded="false" class="press-row /.test(result(false)) && !result(false).includes("aria-controls"));
}

// §4 the confidence group and the „geraten“ chip (P10-UI-11, P10-UI-12)
console.log("§4 confidence, geraten");
{
  const conf = html(h(ConceptConfidence, { language: "german", disabled: false, busy: false, onPick: noop }));
  check("the confidence buttons submit at once: a group of plain buttons, no radio semantics, each with its key",
    conf.includes('role="group"') && !conf.includes('role="radio"') && !conf.includes("aria-checked") && !conf.includes("radiogroup")
    && ["1", "2", "3"].every((k) => conf.includes(`aria-keyshortcuts="${k}"`)) && count(conf, 'tabindex="0"') === 1);
  const chip = html(h(GuessChip, { on: false, onToggle: noop, language: "german" }));
  const described = /aria-describedby="([^"]+)"/.exec(chip)?.[1] ?? "";
  check("„geraten“ explains itself as its description (no tooltip: its Escape would pause the Runde)",
    !!described && chip.includes(`<span id="${described}" hidden="">Markiere, wenn du geraten hast — dann zählt ein Treffer nur schwach.</span>`)
    && !src("src/components/concepts/ConceptConfidence.tsx").includes("<Tip"));
}

// §5 the Runde: the item above its verdict, the phone header and bar, hanging numbers (P10-SF-01, P10-UI-03/04/06/13)
console.log("§5 the Runde");
{
  const controls: RundeControls = {
    ...actions, start: noop, resume: noop, submit: noop, study: noop, next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: noop,
    openResult: noop, setDraft: noop, confirmImage: null,
  };
  const sheet = { individualAnswers: {}, answerSketches: {}, blockAnswerPaste: noop, answerElsRef: { current: {} } } as unknown as ConceptDeskBundle["sheet"];
  const render = (state: RundeState, drafts: Record<string, { text?: string }> = {}) => html(h(ConceptRunde, { state, controls, drafts, sheet, language: "german", openResultId: null }));
  const wrong = att("a-var", "i-var", "reverse_cue", { countsAs: "miss", verdict: { result: "wrong", sources: [], overridable: true } });
  const sv = run(opened(runde()), { type: "submit" }, { type: "answered", res: { attempt: wrong, queue: ["i-sd", "i-med", "i-deep"], appended: [] } });
  const hv = render(sv, { "i-var": { text: "Standardabweichung" } });
  const field = hv.match(/<input\b[^>]*>/)?.[0] ?? "";
  check("verdict: the item stays above it, locked — its question and his answer, read-only, then „Nicht ganz“ (never the key, D6)",
    sv.phase === "verdict" && textOf(hv).includes(VAR.text) && field.includes('value="Standardabweichung"') && field.includes('readonly=""') && !field.includes("disabled")
    && hv.indexOf(VAR.text) < hv.indexOf("Nicht ganz") && !textOf(hv).includes("Gesucht war"), field);
  check("…a deep item's verdict shows no sheet above it", !render(run(opened(runde({ items: [DEEP, VAR], queue: ["i-deep", "i-var"] })), { type: "submit" },
    { type: "answered", res: { attempt: att("a-dk", "i-deep", "deep", { gradedBy: "code", countsAs: "miss", dontKnow: true, deep: deepGrade(0) }), queue: ["i-var"], appended: [] } })).includes("<textarea"));
  const header = render(opened(runde()));
  check("the root is marked data-runde-root (ConceptDesk finds it to give the focus back)", /^<section[^>]*data-runde-root=""/.test(header));
  check("below sm the module line takes the header's second row (progress and the pill never squeeze it to „…“), Pause pushes the rest right",
    /<p class="min-w-0 flex-1 max-sm:order-1 max-sm:basis-full truncate/.test(header) && /class="btn-ghost is-bar is-edge-icon max-sm:mr-auto/.test(header));
  const bar = (o: Partial<Parameters<typeof ConceptRundeBar>[0]> = {}) => html(h(ConceptRundeBar, {
    language: "german", showCheck: true, canCheck: true, checking: false, armed: false, sticky: true, onCheck: noop, onDontKnow: noop, onEnd: noop, ...o,
  }));
  const b = bar();
  check("the bar at 375 px: „Prüfen“ keeps the room its spinner needs (min-w 6.5rem), „Weiß ich nicht“ never shrinks; a study Runde has no end button [owner, 2026-12-01], a mock's „Abgeben“ sits at the right",
    /class="btn-primary btn-md flex-1 sm:flex-none min-w-\[6\.5rem\]/.test(b) && /class="btn-ghost is-bar shrink-0 max-sm:!px-2\.5/.test(b)
    && !/eenden|ml-auto/.test(b) && (b.match(/<button/g) ?? []).length === 2
    && /<button type="button" aria-label="Abgeben" class="btn-ghost is-bar is-quiet ml-auto shrink-0[^"]*">Abgeben<\/button>/.test(bar({ endLabel: "Abgeben" })));
  check("…the armed hint takes a line of its own below sm, and no room at all while nothing is armed",
    /<span role="status" class="order-last basis-full sm:order-none sm:basis-auto[^"]*">Nochmal Enter = weiß ich nicht<\/span>/.test(bar({ armed: true })) && b.includes('<span role="status" class="sr-only"></span>'));
  check("…between items it rests in place, invisible and inert; while he answers it is live", /<div inert="" aria-hidden="true" class="[^"]* invisible">/.test(bar({ resting: true })) && !b.includes("inert"));
  const seq = render(opened(runde({ items: [SEQ], queue: ["i-seq"] })), { "i-seq": { text: "Hypothesen aufstellen\nSignifikanzniveau festlegen und begründen\nTeststatistik" } });
  const area = seq.match(/<textarea\b[^>]*>/)?.[0] ?? "";
  check("an ordered list wraps (no wrap=off): its numbers hang at the top of each line of an invisible copy with the field's box",
    !area.includes('wrap="off"') && /<div aria-hidden="true" class="absolute inset-0 border border-transparent py-3 pr-4 pl-12[^"]*whitespace-pre-wrap break-words text-transparent/.test(seq)
    && count(seq, '<span class="absolute -left-12 w-9 text-right tnum text-ink-400">') === 3 && textOf(seq).includes("3."), area);
}

// §6 the desk: live region, focus (P10-UI-05, P10-COR-04, P10-UI-02)
console.log("§6 the desk");
{
  installFetch();
  const live = renderDesk(params({ initialConceptDeck: teamDeck() }), (b) => ({ ...b, liveText: "Ergebnis da: STAT2 · Erklären — 80 %" }));
  check("the team desk's live region speaks a landing while he is on the dashboard (polite, always mounted)",
    live.includes('<div class="sr-only" role="status" aria-live="polite">Ergebnis da: STAT2 · Erklären — 80 %</div>') && count(live, 'aria-live="polite"') >= 2);
  const desk = src("src/components/concepts/ConceptDesk.tsx");
  check("during a Runde a press on the desk's blank space or a focus leaving the Runde for no control goes back to its root (no key listener)",
    desk.includes("onMouseDown={onScreen ? (e) => refocusRundeSoon(e.currentTarget) : undefined}") && desk.includes("onBlur={onScreen ? (e) => refocusRundeSoon(e.currentTarget) : undefined}")
    && !desk.includes('addEventListener("keydown"'));
  const runde_ = src("src/components/concepts/ConceptRunde.tsx");
  check("…lost = the page body or a container around the Runde (<main> after a blank press); a control elsewhere or a dialog keeps it",
    runde_.includes("return !a || a === document.body || (a !== root && a.contains(root));")
    && runde_.includes("if (root && focusLost(root)) root.focus({ preventScroll: true });"));
  check("ConceptRunde performs what the key table decides: Weiter, the arm, „Weiß ich nicht“, a level, a verdict — with runde-keys' payloads",
    runde_.includes('case "next": controls.next(); break;') && runde_.includes('case "arm": controls.armDontKnow(); break;') && runde_.includes('case "dontKnow": submitDontKnow(); break;')
    && runde_.includes("const level = LEVEL_OF[hit.action];") && runde_.includes("if (!checking) setDraft({ verdict: VERDICT_OF[hit.action] });")
    && runde_.includes("controls.submit(dontKnowAnswer(item.id, step?.key ?? null))") && runde_.includes("controls.submit(deepAnswer(item.id, step?.key ?? null, confidence))"));
  check("leaving a Runde (its own row: leftRundeTarget), or a control removed under the focus on the day (deskFocusTarget; tests/test-concept-ui-4.ts)",
    desk.includes("(left ? leftRundeTarget(leftKey.current, desk, headingRef.current) : deskFocusTarget(last ? last.lost : LEAD, desk, headingRef.current))?.focus();"));
  const day = dayView({ results: [hookAttempt({ id: "A1" })] });
  const plan = html(h(ConceptDayPlan, {
    day, language: "german", building: [], results: day.results, openResultId: null, trust: null, actions, onOpenResult: noop, onStart: noop, onResume: noop,
    onRegradeAll: noop, onStop: noop, onResumeBuild: noop, onRetryBuild: noop,
  } as ConceptDayPlanProps));
  check("the day marks its lead action (the active Runde's „Fortsetzen“) and each result row and the grading row as the focus's home",
    count(plan, "data-lead-action") === 1 && /<button type="button" data-lead-action=""[^>]*>Fortsetzen/.test(plan) && count(plan, 'data-focus-home=""') === 2);
  const quiet = plain(renderDesk(params({ initialConceptDeck: teamDeck(dayView({ runden: [rundeRow({ state: "done" })] })) })));
  check("…with no Runde left there is no lead action to take it", !quiet.includes("Runde starten") && !quiet.includes("Fortsetzen"));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptui (results 3): all checks passed");
