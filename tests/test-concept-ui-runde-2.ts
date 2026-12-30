// @suite conceptui
// Konzept-Lernen team engine — the Runde on screen, answering side, part 2 (P10 slot 10D1; part 1: tests/test-concept-ui-runde.ts): the
// phases (loading, checking, errors, the arm, verdict, sent, summary), requeues and landed grades in the header and the rail, the RETRY's
// parent, the picture tap, and text pins on the six component files (no key listener, keyAction, focusTarget, --concept-bar-h, readOnly).
// Pure, statistics fixtures. Pins: src/components/concepts/ConceptRundeRail.tsx › ConceptRundeRail ↔ src/lib/concepts/runde-state.ts › rundeReducer.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptRunde } from "../src/components/concepts/ConceptRunde";
import { ConceptRundeBar } from "../src/components/concepts/ConceptRundeBar";
import { ConceptRundeRail } from "../src/components/concepts/ConceptRundeRail";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { INITIAL_RUNDE_STATE, rundeReducer, type RundeControls, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView, RundeItemView, RundeView, VerdictView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const count = (hay: string, needle: string) => hay.split(needle).length - 1;
/** React 19's server markup keeps some attribute names camelCased (readOnly, maxLength, enterKeyHint); HTML reads them case-blind. */
const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node).replace(/ ([A-Za-z][A-Za-z-]*)=/g, (_, n: string) => ` ${n.toLowerCase()}=`);

// §0 fixtures — module M5 Statistik II (as in part 1)
const NOW = "2026-11-10T09:00:00.000Z";
const noop = () => {};
const item = (id: string, o: Partial<RundeItemView>): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag",
  moduleCode: "M5", moduleName: "Statistik II", headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "",
  intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const deepView = (mastery: number): DeepGradeView => ({
  mastery, verdict: mastery >= 60 ? "pass" : "fail", audit: "none", cardRev: 1, pages: [4],
  sources: [{ lectureId: "l2", lectureNo: 2, lectureTitle: "Streuungsmaße", moduleCode: "M5", sourceId: null, page: 4, anchor: "Die Wurzel hebt die Quadrierung der Abweichungen auf.", anchorKind: "text" }],
});
const RC = item("rc", { text: "Wie heißt die mittlere quadratische Abweichung vom Mittelwert?" });
const FC = item("fc", { family: "forward_cue", answerMode: "sentence", gradedBy: "flash", text: "Was beschreibt die Standardabweichung?" });
const SD = item("sd", { text: "Wie heißt die Wurzel aus der Varianz?" });
const DP = item("dp", { family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", headerLecture: "", headerConcept: "Standardabweichung", depth: 1,
  text: "Erkläre, warum die Standardabweichung dieselbe Einheit wie die Daten hat." });
const CH = item("ch", { family: "chain", answerMode: "chain", gradedBy: "pro", confidenceMode: "three", headerLecture: "",
  text: "Eine Studie vergleicht zwei Lehrmethoden anhand der Klausurpunkte.", chain: { stepCount: 2, step: { key: "s1", prompt: "Formuliere die Hypothesen." } } });
const RT = item("rt", { family: "retry", answerMode: "sentence", gradedBy: "flash", headerConcept: "Standardabweichung",
  text: "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat.", retryOf: { attemptId: "a-parent", result: deepView(40) } });
const runde = (items: RundeItemView[], o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "M5|2026-11-10|1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: NOW, startedAt: NOW, endsAt: null, predicted: null,
  items, queue: items.map((i) => i.id), attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]) => events.reduce(rundeReducer, s);
const start = (r: RundeView, ...events: RundeEvent[]) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r }, ...events);
const att = (id: string, itemId: string, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "r1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "reverse_cue", concept: null }, gradedAt: null, seen: false, ...o,
});
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const answered = (attempt: AttemptView, queue: string[]): RundeEvent => ({ type: "answered", res: { attempt, queue, appended: [] } });
const controls = (confirmImage: RundeControls["confirmImage"] = null): RundeControls => ({
  override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: noop, start: noop, resume: noop, submit: noop, study: noop,
  next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: noop, openResult: noop, setDraft: noop, confirmImage,
});
const sheet = {
  individualAnswers: {}, setIndividualAnswers: noop, answerSketches: {}, setAnswerSketches: noop, openScribbles: {}, setOpenScribbles: noop,
  insertIntoAnswer: noop, scribbleEnabled: false,
  interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop,
  symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [], chemEnabled: false, blockAnswerPaste: noop,
  answerElsRef: { current: {} }, lastAnswerTaskRef: { current: null }, revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop,
} as unknown as ConceptDeskBundle["sheet"];
interface Opts { language?: string; openResultId?: string | null; confirmImage?: RundeControls["confirmImage"]; text?: string }
const render = (state: RundeState, o: Opts = {}) => html(createElement(ConceptRunde, {
  state, controls: controls(o.confirmImage ?? null), drafts: o.text && state.cursor ? { [state.cursor]: { text: o.text } } : {}, sheet,
  language: o.language ?? "german", openResultId: o.openResultId ?? null,
}));
const rail = (state: RundeState, openResultId: string | null = null) =>
  html(createElement(ConceptRundeRail, { state, language: "german", openResultId, onOpenResult: noop }));
/** A rail row's text (status words are its sr-only text). */
const railRow = (html: string, name: string) => textOf((html.match(/<li\b[^>]*>.*?<\/li>/g) ?? []).find((li) => textOf(li).startsWith(name) || textOf(li).includes(` ${name}`)) ?? "");
const BAR = ["Prüfen", "Weiß ich nicht"];

// §4 phases
console.log("phases");
const hLoad = render(run(INITIAL_RUNDE_STATE, { type: "load" }));
check("loading without a Runde: the quiet line, the root labelled „Runde“", textOf(hLoad).includes("Runde wird geladen…") && hLoad.includes('aria-label="Runde"'));
const sCheck = start(runde([RC, FC]), { type: "submit" });
const hCheck = render(sCheck, { text: "Varianz" });
const input = hCheck.match(/<input\b[^>]*>/)?.[0] ?? "";
const check1 = (hCheck.match(/<button\b[^>]*>(?:(?!<\/button>).)*Prüfen<\/button>/)?.[0] ?? "").match(/<button\b[^>]*>/)?.[0] ?? "";
check("checking: the field readOnly, never disabled; „Prüfen“ aria-disabled, never disabled (focus never falls to the body)",
  sCheck.phase === "checking" && input.includes('readonly=""') && !/\sdisabled=""/.test(input) && check1.includes('aria-disabled="true"') && !/\sdisabled=""/.test(check1), `${input} ${check1}`);
const failed = (reason: string, status?: 400 | 413) => ({ type: "failed", reason, ...(status ? { status } : {}) }) as RundeEvent;
const sNet = run(sCheck, failed("network"));
check("a network failure: back to answering, the answer kept, „Nicht gesendet — nochmal versuchen“ as an alert",
  sNet.phase === "answering" && /role="alert"[^>]*>Nicht gesendet — nochmal versuchen</.test(render(sNet, { text: "Varianz" })) && render(sNet, { text: "Varianz" }).includes('value="Varianz"'));
check("the second failure: „Offline? Deine Antwort bleibt hier stehen.“",
  textOf(render(run(sNet, { type: "submit" }, failed("network")))).includes("Offline? Deine Antwort bleibt hier stehen."));
check("413: „Zu lang — kürze deine Antwort.“ / \"Too long — shorten your answer.\"", (() => {
  const s = run(sCheck, failed("refused", 413));
  return textOf(render(s)).includes("Zu lang — kürze deine Antwort.") && textOf(render(s, { language: "english" })).includes("Too long — shorten your answer.");
})());
check("400: „Diese Antwort ließ sich nicht senden — prüfe sie.“ / \"This answer could not be sent — check it.\"", (() => {
  const s = run(sCheck, failed("refused", 400));
  return textOf(render(s)).includes("Diese Antwort ließ sich nicht senden — prüfe sie.") && textOf(render(s, { language: "english" })).includes("This answer could not be sent — check it.");
})());
check("409: „Schon auf einem anderen Gerät beantwortet.“ while it reloads", (() => {
  const h = textOf(render(run(sCheck, failed("conflict"))));
  return h.includes("Schon auf einem anderen Gerät beantwortet.") && h.includes("Runde wird geladen…");
})());
check("no error, no alert", !render(start(runde([RC]))).includes('role="alert"'));
const sArm = start(runde([RC, FC]), { type: "armDontKnow" });
check("armed: „Nochmal Enter = weiß ich nicht“ beside „Weiß ich nicht“; disarmed: gone",
  textOf(render(sArm)).includes("Weiß ich nicht Nochmal Enter = weiß ich nicht") && !textOf(render(run(sArm, { type: "disarm" }))).includes("Nochmal Enter"));
check("gradingDelayed: „Bewertungen können sich kurz verzögern — im Hintergrund wird noch gebaut.“ (and not without it)",
  textOf(render(start(runde([RC], { gradingDelayed: true })))).includes("Bewertungen können sich kurz verzögern — im Hintergrund wird noch gebaut.") &&
  !textOf(render(start(runde([RC])))).includes("verzögern"));
const sVerdict = start(runde([RC, FC]), answered(att("a-rc", "rc", { verdict: verdict() }), ["fc"]));
const hVerdict = render(sVerdict);
/** The bar's root while it rests between items: invisible, inert and hidden from the tree, so the tray keeps its place. */
const resting = (h: string) => /<div inert="" aria-hidden="true" class="sticky z-30 [^"]* invisible">/.test(h);
check("verdict: ConceptVerdict owns „Weiter“ (once); the action bar rests (invisible, inert) — no live „Prüfen“, „Weiß ich nicht“",
  sVerdict.phase === "verdict" && count(textOf(hVerdict), "Weiter") === 1 && resting(hVerdict) && count(hVerdict, ' inert=""') === 1 && textOf(hVerdict).includes("Richtig"));
const bars = [true, false].flatMap((showCheck) => [true, false].map((armed) => html(createElement(ConceptRundeBar, {
  language: "german", showCheck, canCheck: true, checking: false, armed, sticky: true, onCheck: noop, onDontKnow: noop, onEnd: noop,
}))));
check("the action bar never holds „Weiter“; „Prüfen“ only for a quick item", bars.every((b) => !textOf(b).includes("Weiter")) &&
  textOf(bars[0]).startsWith("Prüfen") && !textOf(bars[2]).includes("Prüfen"));
check("the bar floats (sticky, the book's bottom offsets) or sits in the flow", bars[0].includes("sticky z-30 bottom-[calc(4.5rem_+_env(safe-area-inset-bottom)_+_0.75rem)] md:bottom-[max(1.25rem,env(safe-area-inset-bottom))]") &&
  !html(createElement(ConceptRundeBar, { language: "german", showCheck: true, canCheck: false, checking: false, armed: false, sticky: false, onCheck: noop, onDontKnow: noop, onEnd: noop })).includes("sticky"));
const DP_SENT = att("a-dp", "dp", { state: "pending", gradedBy: "deep", countsAs: "pending", confidence: "unsure", label: { moduleCode: "M5", family: "deep", concept: null } });
const sSent = start(runde([DP, RC]), answered(DP_SENT, ["rc"]));
check("a deep send: „Abgegeben — wird bewertet. Weiter geht's.“, the bar resting", sSent.phase === "sent" &&
  textOf(render(sSent)).includes("Abgegeben — wird bewertet. Weiter geht's.") && resting(render(sSent)));
const summary = { minutes: 9, firstTry: 2, total: 3, relearned: 1, deepGraded: 0, deepPending: 1, ungraded: 0, sure: { n: 0, right: 0 }, next: null };
const sSummary = run(sVerdict, { type: "ended", runde: runde([RC, FC], { queue: [], summary }) });
check("ended: the summary (ConceptRundeSummary), no bar", sSummary.phase === "summary" && textOf(render(sSummary)).includes("Runde fertig") && BAR.every((b) => !textOf(render(sSummary)).includes(b)));
const graded = (n: number, language = "german") => textOf(render(run(sVerdict, { type: "ended", runde: runde([RC, FC], { queue: [], summary: { ...summary, deepGraded: n } }) }), { language }));
check("VIS-6: one deep question graded „1 Tiefenfrage bewertet“ (EN „1 deep question graded“); two „2 Tiefenfragen bewertet“",
  graded(1).includes("1 Tiefenfrage bewertet · 1 in Arbeit") && graded(1, "english").includes("1 deep question graded") && graded(2).includes("2 Tiefenfragen bewertet"));
const hRetry = render(start(runde([RT])));
check("a RETRY shows its parent result as a closed row above its prompt (R2-UI-02: he writes from memory) — its own toggle, read-only",
  /<button type="button" aria-expanded="false"[^>]*>.*?Standardabweichung/.test(hRetry) && hRetry.indexOf("Standardabweichung") < hRetry.indexOf("Schreib aus dem Gedächtnis")
  && !hRetry.includes("Die Wurzel hebt") && !hRetry.includes("Einspruch"));

// §5 requeues, landed grades, the rail
console.log("requeues, landed grades, the rail");
const sMiss = start(runde([RC, FC, SD]), answered(att("a-rc", "rc", { countsAs: "miss", verdict: verdict({ result: "wrong" }) }), ["fc", "rc", "sd"]));
check("a miss queued again: „1 von 3 · +1 nochmal“ on the verdict, „2 von 3 · +1 nochmal“ on the next item",
  textOf(render(sMiss)).includes("1 von 3 · +1 nochmal") && textOf(render(run(sMiss, { type: "next" }))).includes("2 von 3 · +1 nochmal"));
check("rail: the requeued miss is „again“ (↻), the next item „current“", railRow(rail(run(sMiss, { type: "next" })), "Kurzfrage").includes("kommt nochmal") &&
  rail(run(sMiss, { type: "next" })).includes('aria-current="step"'));
const sNamed = start(runde([RC, FC]), answered(att("a-rc", "rc", { countsAs: "miss", verdict: verdict({ result: "wrong" }),
  label: { moduleCode: "M5", family: "reverse_cue", concept: "Streuungsmaße" } }), ["fc", "rc"]), { type: "next" });
check("rail: a graded item that comes back stays „Kurzfrage · M5“ (its concept could be its key); done for the Runde, it reads its concept",
  railRow(rail(sNamed), "Kurzfrage").includes("kommt nochmal") && !textOf(rail(sNamed)).includes("Streuungsmaße") &&
  textOf(rail(run(sNamed, answered(att("a-fc", "fc", { verdict: verdict(), label: { moduleCode: "M5", family: "forward_cue", concept: null } }), ["rc"]), { type: "next" },
    answered(att("a-rc2", "rc", { verdict: verdict(), label: { moduleCode: "M5", family: "reverse_cue", concept: "Streuungsmaße" } }), []), { type: "next" }))).includes("Streuungsmaße"));
const FC_SENT = att("a-fc", "fc", { state: "pending", gradedBy: "micro", countsAs: "pending", verdict: verdict({ result: "dont_know" }),
  label: { moduleCode: "M5", family: "forward_cue", concept: null } });
const sFc = start(runde([FC, RC]), answered(FC_SENT, ["rc", "fc"]));
check("a forward cue sent to the micro grader waits on its self-check (verdict), then the next item; its rail row is „sent“ (⧗)",
  sFc.phase === "verdict" && run(sFc, { type: "next" }).cursor === "rc" && railRow(rail(run(sFc, { type: "next" })), "Kurzfrage").includes("wird bewertet"));
const FC_MISS = { ...FC_SENT, state: "graded" as const, countsAs: "miss" as const, micro: { ok: false } };
const sLanded = run(sFc, { type: "next" }, { type: "landed", attempts: [FC_MISS] });
check("a micro miss landing raises no results pill (its row shows it)", !textOf(render(sLanded)).includes("Ergebnis"));
check("no „Kommt nochmal (Bewertung eingegangen)“ on another item", !textOf(render(sLanded)).includes("Bewertung eingegangen"));
check("VIS-3: a sent forward cue's tentative slot is no requeue — „1 von 2“ with no „+1 nochmal“ while it is graded; its miss landed: „2 von 2 · +1 nochmal“",
  textOf(render(sFc)).includes("1 von 2") && !textOf(render(sFc)).includes("+1 nochmal") && textOf(render(sLanded)).includes("2 von 2 · +1 nochmal"));
const sBack = run(sLanded, answered(att("a-rc", "rc", { verdict: verdict() }), ["fc"]), { type: "next" });
check("back to the forward cue: „Kommt nochmal (Bewertung eingegangen)“", sBack.cursor === "fc" && textOf(render(sBack)).includes("Kommt nochmal (Bewertung eingegangen)") &&
  textOf(render(sBack, { language: "english" })).includes("Comes back (grade arrived)"));
const FC2 = item("fc2", { family: "forward_cue", answerMode: "sentence", gradedBy: "flash", criterion: { need: 2, have: 0 }, text: "Wozu dient die Standardabweichung?" });
const FC2_OK = att("a-fc2", "fc2", { gradedBy: "micro", countsAs: "correct", micro: { ok: true }, label: { moduleCode: "M5", family: "forward_cue", concept: null } });
const sAgainOk = run(start(runde([FC2, RC]), answered({ ...FC2_OK, state: "pending", countsAs: "pending", micro: null, verdict: verdict({ result: "dont_know" }) }, ["rc", "fc2"])),
  { type: "next" }, { type: "landed", attempts: [FC2_OK] }, answered(att("a-rc", "rc", { verdict: verdict() }), ["fc2"]), { type: "next" });
check("counter-case: a micro pass that comes back for its criterion reads „noch 1× richtig“, never „Kommt nochmal (Bewertung eingegangen)“",
  sAgainOk.cursor === "fc2" && textOf(render(sAgainOk)).includes("noch 1× richtig") && !textOf(render(sAgainOk)).includes("Bewertung eingegangen"));
const sDeep = run(sSent, { type: "next" }, { type: "landed", attempts: [{ ...DP_SENT, state: "graded", countsAs: "correct", deep: deepView(72),
  label: { moduleCode: "M5", family: "deep", concept: "Standardabweichung" } }] });
const hDeep = render(sDeep);
check("a deep grade landing: a „1 Ergebnis“ pill below xl, the section closed until opened", /<button\b[^>]*class="xl:hidden[^"]*"[^>]*>1 Ergebnis<\/button>/.test(hDeep) &&
  !textOf(hDeep).includes("Neue Ergebnisse"), hDeep.match(/<button\b[^>]*xl:hidden[^>]*>[^<]*/)?.[0]);
const hOpen = render(sDeep, { openResultId: "a-dp" });
check("opened (from the rail): „Neue Ergebnisse“ with the result open under the current item, which stays on screen",
  textOf(hOpen).includes("Neue Ergebnisse") && textOf(hOpen).includes("Die Wurzel hebt die Quadrierung der Abweichungen auf.") && hOpen.includes("Wie heißt die mittlere quadratische"));
check("on the summary the pill and the section give way to ConceptRundeSummary's own list",
  !/>1 Ergebnis</.test(render(run(sDeep, { type: "ended", runde: { ...(sDeep.runde as RundeView), queue: [], summary } }), { openResultId: "a-dp" })) &&
  !textOf(render(run(sDeep, { type: "ended", runde: { ...(sDeep.runde as RundeView), queue: [], summary } }))).includes("Neue Ergebnisse"));
const railDeep = rail(sDeep);
check("rail: the graded deep item by its concept with ✓ and its verdict word „Richtig“ (never „72 %“, D6); „Neue Ergebnisse“ lists it once",
  railRow(railDeep, "Standardabweichung").includes("Richtig") && !railDeep.includes("72\u202F%") && railRow(railDeep, "Standardabweichung").includes("bewertet") && count(textOf(railDeep), "Neue Ergebnisse") === 1 &&
  /aria-expanded="false"[^>]*>.*?Standardabweichung/.test(railDeep) && /aria-expanded="true" aria-controls="concept-result-a-dp"/.test(rail(sDeep, "a-dp")) && !railDeep.includes("aria-pressed"));
const STEP1 = att("a-ch1", "ch", { state: "pending", gradedBy: "deep", countsAs: "pending", label: { moduleCode: "M5", family: "chain", concept: null },
  next: { stepId: "s2", text: "Wähle einen Test.", reference: "Referenz: t-Test (S. 12)" } });
const sChain = start(runde([CH, RC]), answered(STEP1, ["ch", "rc"]));
const railChain = rail(sChain);
// [owner, 2026-12-02] a Runde of one module: the rail's rows name the family alone (the header names the module)
check("rail: a chain mid-way stays „current“ (never „sent“), named by its family (one module: the header names it)", sChain.statuses.ch === "current" &&
  railRow(railChain, "Studienkette").includes("jetzt") && !railRow(railChain, "Studienkette").includes("wird bewertet") && !textOf(railChain).includes("· M5"));
check("rail: an unanswered item is „open“ by its family; the counter counts answered items", railRow(railChain, "Kurzfrage").includes("offen") && textOf(railChain).includes("0/2"));
const sVoid = start(runde([RC, FC]), { type: "reported", itemId: "rc", queue: ["fc"] });
check("a report before answering moves on; the rail marks the item void", sVoid.cursor === "fc" && railRow(rail(sVoid), "Kurzfrage").includes("zählt nicht"));
check("the rail renders nothing without a Runde", rail(INITIAL_RUNDE_STATE) === "");

// §6 the picture tap (decision (b), hidden until P13's tracking route)
console.log("picture tap");
const sImage = start(runde([item("im", { text: "Wie heißt der Kennwert der zentralen Tendenz in Abbildung 3?", imageCheck: { factId: "f-fig3", page: 7 } }), RC]));
check("absent while controls.confirmImage is null", !textOf(render(sImage)).includes("Aus einem Bild gelesen"));
const hTap = render(sImage, { confirmImage: noop });
check("present with a confirmImage: the page only, „Stimmt“ / „Stimmt nicht“, the answer field still there",
  textOf(hTap).includes("Aus einem Bild gelesen — stimmt das mit Folie 7? Stimmt Stimmt nicht") && hTap.includes('placeholder="Deine Antwort"'));
check("English: \"Read from an image — does this match slide 7?\" · Correct · Not correct",
  textOf(render(sImage, { confirmImage: noop, language: "english" })).includes("Read from an image — does this match slide 7? Correct Not correct"));
check("no tap on an item without imageCheck", !textOf(render(start(runde([RC])), { confirmImage: noop })).includes("Aus einem Bild"));

// §7 text pins
console.log("text pins");
const src = (f: string) => readFileSync(new URL(`../src/components/concepts/${f}`, import.meta.url), "utf8");
const FILES = ["ConceptRunde.tsx", "ConceptRundeRail.tsx", "ConceptQuickItem.tsx", "ConceptDeepItem.tsx", "ConceptConfidence.tsx", "ConceptRundeBar.tsx"];
check("no document/window listener in the six files (keys through the root's onKeyDown only)", FILES.every((f) => !/(?:document|window)\.addEventListener|addEventListener\(\s*["']keydown/.test(src(f))));
check("no fetch in the six files (props only)", FILES.every((f) => !/\bfetch\(/.test(src(f))));
const runde_ = src("ConceptRunde.tsx");
check("the root: role=region, tabIndex -1, onKeyDown → keyAction, preventDefault for every hit",
  /<section[\s\S]*?role="region"[\s\S]*?tabIndex=\{-1\}[\s\S]*?onKeyDown=\{onKeyDown\}/.test(runde_) && /const hit = keyAction\(input, ctx\);\s*if \(!hit\) return;\s*e\.preventDefault\(\);/.test(runde_));
check("[owner, 2026-11-01] the summary waits on the quick answers still graded and its way back then pauses (review)",
  runde_.includes("waiting={summaryWaits(state)}") && runde_.includes("onPause={controls.pause}"));
check("KeyInput: composing from isComposing / keyCode 229, ownsEnter through OWNS_ENTER_SELECTOR", runde_.includes("e.nativeEvent.isComposing") && runde_.includes("keyCode === 229") &&
  runde_.includes("t.matches(OWNS_ENTER_SELECTOR)"));
check("every KeyAction is performed (a case each), Escape left to the cascade, a press on empty root space focuses the root",
  ["check", "next", "arm", "dontKnow", "focusConfidence", "confidence1", "confidence2", "confidence3", "choose", "verdictTrue", "verdictFalse", "toggleGuess", "swallow"]
    .every((a) => runde_.includes(`case "${a}":`)) && !runde_.includes('"Escape"') && runde_.includes("onMouseDown={onRootMouseDown}"));
check("focus follows runde-state › focusTarget (an effect; sheets through sheet.answerElsRef)", runde_.includes("const target = focusTarget(state);") && runde_.includes("sheetEls.current[cursor]") &&
  runde_.includes('focus({ preventScroll: true })'));
const bar = src("ConceptRundeBar.tsx");
check("--concept-bar-h: published only while sticky, removed in its cleanup (ConceptGradeBar's rule)",
  /if \(!sticky \|\| !el\) return;[\s\S]*setProperty\("--concept-bar-h"[\s\S]*removeProperty\("--concept-bar-h"\)[\s\S]*\}, \[sticky\]\);/.test(bar) && count(bar, "setProperty(") === 1 &&
  runde_.includes("sticky={!(phone && textFocused)}"));
const fields = (f: string) => src(f).match(/<(?:input|textarea|AutoGrowTextarea)\b[\s\S]*?\/>/g) ?? [];
const answerFields = [...fields("ConceptQuickItem.tsx"), ...fields("ConceptDeepItem.tsx")];
check("fields readOnly while checking, never disabled: each of the 6 inputs and textareas of the quick and chain renderers (P14: + the calculation's number/line field)",
  answerFields.length === 6 && answerFields.every((f) => f.includes("readOnly={readOnly}") && !/(?<!aria-)\bdisabled=/.test(f)), String(answerFields.length));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (Runde, answering side, part 2) checks passed");
