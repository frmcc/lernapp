// @suite conceptui
// Konzept-Lernen team engine P10, review round — the Runde's pure decisions (book §6.4, §6.5, §6.9): the reducer beside a second
// open Runde (a tap's queue is its own Runde's only), forms that can no longer show never hold the advance, the key table inside a
// report or appeal form and in „sent“, what each key sends (runde-keys › LEVEL_OF, VERDICT_OF, dontKnowAnswer, deepAnswer), the hooks'
// decisions (runde-sync: refusals, client ids, image caps, the advance, the answer clock, the result poll, a day id before its first
// reply, landing notes, the drafts on screen, moving builds) and the constants the book fixes or another file holds too. Pure,
// statistics fixtures (M5 Statistik II). The reducer table: tests/test-concept-ui.ts; the key table: tests/test-concept-ui-2.ts.
import { readFileSync } from "node:fs";
import type { ItemFamily } from "../src/lib/concepts/concept-item-contract";
import { resultToastText } from "../src/lib/concepts/concept-labels";
import type { LectureBuildView } from "../src/lib/concepts/library-views";
import { LEVEL_OF, TRUST_FORM_SELECTOR, VERDICT_OF, deepAnswer, dontKnowAnswer, keyAction, type KeyContext, type KeyInput } from "../src/lib/concepts/runde-keys";
import { DEEP_FAMILIES, INITIAL_RUNDE_STATE, landedOf, rundeReducer, shouldEnd, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import {
  NO_CLOCK, RUNDE_REQUEST_TIMEOUT_MS, SEEN_RETRY_MS, advanceAfterOf, beforeOf, buildMoves, clientIdKey, clockHidden, clockSeen, clockShown, imagesFit, keepsClientId,
  landingNotes, openRefusalOf, pollIdsOf, refusalOf, seenRetries, seenStillOpen, shownDrafts, visibleMsOf,
} from "../src/lib/concepts/runde-sync";
import {
  MAX_ATTEMPT_IMAGES, MAX_ATTEMPT_IMAGE_CHARS, POLL_DAY_MS, POLL_IDS_MAX, POLL_PENDING_SLOW_AFTER_MS, POLL_QUEUE_IDLE_AFTER_MS, POLL_RESULTS_MS,
  SENT_ADVANCE_MS, type AttemptView, type DeepGradeView, type RundeItemView, type RundeView, type VerdictView,
} from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ── fixtures: Runde A of M5 Statistik II on screen, Runde B of the same day open beside it ──
const item = (id: string, family: ItemFamily, answerMode: RundeItemView["answerMode"], o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family, integrationForm: null, labelKey: null, answerMode, gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const VAR = item("i-var", "reverse_cue", "line", { text: "Wie heißt der Mittelwert der quadrierten Abweichungen vom Mittelwert?" });
const SD = item("i-sd", "forward_cue", "sentence", { gradedBy: "flash", text: "Was gibt die Standardabweichung an?" });
const MED = item("i-med", "reverse_cue", "line", { text: "Wie heißt der mittlere Wert der geordneten Stichprobe?" });
const DEEP = item("i-deep", "deep", "sheet", { gradedBy: "pro", confidenceMode: "three", depth: 2, headerConcept: "Varianz", text: "Grenze die Varianz von der Standardabweichung ab." });
const RETRY_B = item("b-retry", "retry", "sentence", { gradedBy: "flash", text: "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat." });
const deepGrade = (mastery: number): DeepGradeView => ({ mastery, verdict: mastery >= 80 ? "pass" : "fail", sources: [], audit: "none", cardRev: 1, pages: [4] });
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const att = (id: string, itemId: string, family: ItemFamily, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "rA", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family, concept: null }, gradedAt: null, seen: false, ...o,
});
const rundeA = (o: Partial<RundeView> = {}): RundeView => ({
  id: "rA", key: "2026-11-10:M5:1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T08:00:00.000Z",
  startedAt: "2026-11-10T08:00:00.000Z", endsAt: null, predicted: null, items: [VAR, SD, MED, DEEP], queue: ["i-var", "i-sd", "i-med", "i-deep"],
  attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]): RundeState => events.reduce(rundeReducer, s);
const opened = (r: RundeView = rundeA()) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });
const answer = (s: RundeState, a: AttemptView, queue: string[]) => run(s, { type: "submit" }, { type: "answered", res: { attempt: a, queue, appended: [] } });

// §1 a second open Runde (P10-COR-01)
console.log("§1 a second open Runde");
{
  const s = opened();
  // a deep „Weiß ich nicht“ of B's (or a result of B's opened from the rail) answers B's queue and B's RETRY
  const foreign = run(s, { type: "tapped", res: { attempt: att("b-a1", "b-deep", "deep", { rundeId: "rB", deep: deepGrade(20), seen: true }), queue: ["b-1", "b-2"], appended: [RETRY_B], rundeId: "rB" } });
  check("a tap whose queue is another open Runde's (B) never touches the one on screen (A): queue, items, cursor, phase kept, no end",
    eq(foreign.runde?.queue, ["i-var", "i-sd", "i-med", "i-deep"]) && foreign.runde?.items.length === 4 && foreign.cursor === "i-var" && foreign.phase === "answering"
    && !shouldEnd(foreign) && !!foreign.views["b-a1"]);
  const own = run(s, { type: "tapped", res: { attempt: att("a-d1", "i-deep", "deep", { deep: deepGrade(30), seen: true }), queue: ["i-var", "i-sd", "b-retry", "i-med"], appended: [RETRY_B], rundeId: "rA" } });
  check("…its own Runde's reply moves it: the queue as sent, the RETRY in its items", eq(own.runde?.queue, ["i-var", "i-sd", "b-retry", "i-med"]) && own.runde?.items.some((i) => i.id === "b-retry") === true);
  check("…and a reply that names no Runde (the day view) moves nothing", eq(run(s, { type: "tapped", res: { attempt: att("a-x", "i-var", "reverse_cue"), queue: ["i-med"], appended: [], rundeId: null } }).runde?.queue, rundeA().queue));
  const inSummary = run(opened(rundeA({ queue: [] })), { type: "tapped", res: { attempt: att("b-a2", "b-deep", "deep", { rundeId: "rB" }), queue: ["b-1"], appended: [RETRY_B], rundeId: "rB" } });
  check("…nor does it resume A's summary into B's items", inSummary.phase === "summary" && inSummary.cursor === null);
  const reported = run(s, { type: "reported", itemId: "i-var", queue: ["b-1", "b-2"] });
  check("a report's queue with an item that is not A's (another Runde held it) leaves A's queue; the item is still void here",
    eq(reported.runde?.queue, rundeA().queue) && reported.voided.includes("i-var") && reported.cursor === "i-sd");
  check("…A's own queue after the report applies", eq(run(s, { type: "reported", itemId: "i-var", queue: ["i-sd", "i-med"] }).runde?.queue, ["i-sd", "i-med"]));
}

// §2 forms that can no longer show (P10-UI-01, P10-COR-03)
console.log("§2 forms that can no longer show");
{
  const s = opened();
  const exact = att("a-var", "i-var", "reverse_cue", { verdict: verdict() });
  const result = att("a-old", "i-deep", "deep", { deep: deepGrade(40), appealAllowed: true });
  const withAppeal = run(answer(s, exact, ["i-sd", "i-med", "i-deep"]), { type: "openTrust", form: { kind: "appeal", itemId: "i-deep", attemptId: "a-old" } });
  check("an appeal form open on another item's result never holds the Runde: a verdict waits for „Weiter“ alone, which moves on",
    withAppeal.phase === "verdict" && advanceAfterOf(withAppeal, true) === null && run(withAppeal, { type: "next" }).cursor === "i-sd");
  const filed = run(withAppeal, { type: "tapped", res: { attempt: { ...result, appealAllowed: false, appeal: { state: "pending", source: null, cardPatched: false } }, queue: null, appended: [], rundeId: null } });
  check("his appeal went out: the editor gives way to the ruling (trust closed)", filed.trust === null);
  check("…a tap on that result without an appeal (seen) keeps the editor open", run(withAppeal, { type: "tapped", res: { attempt: { ...result, seen: true }, queue: null, appended: [], rundeId: null } }).trust?.kind === "appeal");
  const deepOn = run(s, { type: "load" }, { type: "loaded", runde: rundeA({ queue: ["i-deep", "i-var"] }) }, { type: "openTrust", form: { kind: "report", itemId: "i-deep", attemptId: null } });
  const sent = answer(deepOn, att("a-deep", "i-deep", "deep", { state: "pending", countsAs: "pending", gradedBy: "deep" }), ["i-var"]);
  check("a pro send with the header's report form open: „sent“ shows no form, so it closes — the 600 ms advance runs",
    sent.phase === "sent" && sent.trust === null && advanceAfterOf(sent, true) === SENT_ADVANCE_MS && run(sent, { type: "autoNext" }).cursor === "i-var");
  const verdictOn = run(s, { type: "openTrust", form: { kind: "report", itemId: "i-var", attemptId: null } });
  const shown = answer(verdictOn, exact, ["i-sd"]);
  check("…a code verdict shows the form in its own menu: it stays, and holds the advance (never under his open form)",
    shown.phase === "verdict" && shown.trust?.itemId === "i-var" && advanceAfterOf(shown, true) === null && run(shown, { type: "autoNext" }).phase === "verdict");
}

// §3 the key table inside a form and in „sent“; what each key sends (P10-COR-02, P10-RT-03)
console.log("§3 keys");
{
  const key = (k: string, o: Partial<KeyInput> = {}): KeyInput => ({
    key: k, code: /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
    defaultPrevented: false, composing: false, inText: false, ownsEnter: false, inForm: false, ...o,
  });
  const ctx = (o: Partial<KeyContext> = {}): KeyContext => ({
    phase: "answering", answerMode: "line", confidenceMode: "guess_flag", confidenceFocused: false, optionCount: 0, hasAnswer: true, armed: false, verdictChosen: false, ...o,
  });
  const NOTE = { inText: true, inForm: true };
  check("Enter in a report note or an appeal text is the form's (a newline): never „Prüfen“, never „Weiß ich nicht“",
    keyAction(key("Enter", NOTE), ctx()) === null && keyAction(key("Enter", NOTE), ctx({ hasAnswer: false })) === null
    && keyAction(key("Enter", NOTE), ctx({ answerMode: "sentence", hasAnswer: false })) === null && keyAction(key("Enter", { ...NOTE, metaKey: true }), ctx()) === null);
  check("…a digit on a focused reason never chooses the item's option or verdict; Alt+G in the note never toggles „geraten“; Enter on a reason under a verdict never moves on",
    keyAction(key("2", { inForm: true, ownsEnter: true }), ctx({ answerMode: "choice", optionCount: 4 })) === null
    && keyAction(key("1", { inForm: true }), ctx({ answerMode: "verdict" })) === null && keyAction(key("©", { code: "KeyG", altKey: true, ...NOTE }), ctx()) === null
    && keyAction(key("Enter", { inForm: true }), ctx({ phase: "verdict" })) === null);
  check("the same keys outside a form are the Runde's", keyAction(key("Enter", { inText: true }), ctx())?.action === "check" && keyAction(key("2"), ctx({ answerMode: "choice", optionCount: 4 }))?.action === "choose");
  check("„sent“: Enter on the root moves on (the fallback beside its timer); in a field or on a control nothing",
    keyAction(key("Enter"), ctx({ phase: "sent" }))?.action === "next" && keyAction(key("Enter", { inText: true }), ctx({ phase: "sent" })) === null
    && keyAction(key("Enter", { ownsEnter: true }), ctx({ phase: "sent" })) === null);
  check("TRUST_FORM_SELECTOR is the forms' marker; both of ConceptTrust's forms carry it",
    TRUST_FORM_SELECTOR === "[data-trust-form]" && (src("src/components/concepts/ConceptTrust.tsx").match(/data-trust-form=""/g) ?? []).length === 2
    && src("src/components/concepts/ConceptRunde.tsx").includes("inForm: !!t?.closest(TRUST_FORM_SELECTOR)"));
  check("1 / 2 / 3 submit geraten / unsicher / sicher — the confidence group's own order", eq([LEVEL_OF.confidence1, LEVEL_OF.confidence2, LEVEL_OF.confidence3], ["guess", "unsure", "sure"])
    && src("src/components/concepts/ConceptConfidence.tsx").includes('const LEVELS: readonly Confidence[] = ["guess", "unsure", "sure"];'));
  check("1 / 2 on a statement: „Stimmt“ / „Stimmt nicht“", VERDICT_OF.verdictTrue === true && VERDICT_OF.verdictFalse === false && VERDICT_OF.check === undefined);
  check("„Weiß ich nicht“ sends dontKnow without text or confidence, never guessed; on a chain its step",
    eq(dontKnowAnswer("i-var", null), { itemId: "i-var", confidence: null, guessed: false, dontKnow: true })
    && eq(dontKnowAnswer("i-chain", "s2"), { itemId: "i-chain", stepId: "s2", confidence: null, guessed: false, dontKnow: true }));
  check("a deep item's confidence tap sends that level, never dontKnow", eq(deepAnswer("i-deep", null, "sure"), { itemId: "i-deep", confidence: "sure", guessed: false, dontKnow: false })
    && eq(deepAnswer("i-chain", "s1", "guess"), { itemId: "i-chain", stepId: "s1", confidence: "guess", guessed: false, dontKnow: false }));
  check("the armed press: arm first, „Weiß ich nicht“ the second time", keyAction(key("Enter", { inText: true }), ctx({ hasAnswer: false }))?.action === "arm"
    && keyAction(key("Enter", { inText: true }), ctx({ hasAnswer: false, armed: true }))?.action === "dontKnow");
}

// §4 the hooks' decisions (P10-RT-02)
console.log("§4 the hooks' decisions");
{
  const ref = (status: number, error: string | null = null) => { const r = refusalOf(status, error); return `${r.event.reason}${r.event.status ? r.event.status : ""}/${r.then}`; };
  check("a refused answer by status: engine → deck, 409 → reload, 404 runde → the day, 404 → skip with a toast, 400 / 413 → the draft stays, else offline",
    ref(409, "engine") === "runde_gone/deck" && ref(409, "attempt") === "conflict/reload" && ref(404, "runde") === "runde_gone/gone" && ref(404, "item") === "item_gone/item_toast"
    && ref(400) === "refused400/null" && ref(413) === "refused413/null" && ref(0) === "network/null" && ref(500) === "network/null" && ref(502) === "network/null");
  check("a refused start or resume: 404 → the day, 409 engine → the deck, else „Nicht gesendet“",
    openRefusalOf(404, "runde") === "gone" && openRefusalOf(404, null) === "gone" && openRefusalOf(409, "engine") === "deck" && openRefusalOf(409, null) === "retry" && openRefusalOf(0, null) === "retry");
  check("client ids live per Runde, item and step: the same item in another Runde never resends an id",
    clientIdKey("rA", "i-var") === "rA|i-var|" && clientIdKey("rA", "i-c", "s2") === "rA|i-c|s2" && clientIdKey("rA", "i-var") !== clientIdKey("rB", "i-var"));
  check("…kept for the resend after no reply, a 5xx, 400 or 413; dropped after 409 or 404",
    [0, 500, 503, 400, 413].every(keepsClientId) && ![409, 404].some(keepsClientId));
  const img = (n: number, chars: number) => Array.from({ length: n }, (_, i) => ({ image: "x".repeat(i === 0 ? chars : 1) }));
  check("image caps: MAX_ATTEMPT_IMAGES images and MAX_ATTEMPT_IMAGE_CHARS in total pass, one more of either does not",
    imagesFit(img(MAX_ATTEMPT_IMAGES, 1)) && !imagesFit(img(MAX_ATTEMPT_IMAGES + 1, 1)) && imagesFit(img(1, MAX_ATTEMPT_IMAGE_CHARS)) && !imagesFit(img(1, MAX_ATTEMPT_IMAGE_CHARS + 1)) && imagesFit([]));
  const base = { trust: null, cursor: "i-var" };
  check("the advance: a verdict never moves on by itself ([owner, 2026-10-23]: it shows the PDF), sent → SENT_ADVANCE_MS, inert or other phases never",
    advanceAfterOf({ ...base, phase: "verdict" }, true) === null
    && advanceAfterOf({ ...base, phase: "sent" }, true) === SENT_ADVANCE_MS && advanceAfterOf({ ...base, phase: "sent" }, false) === null && advanceAfterOf({ ...base, phase: "answering" }, true) === null);
  check("…a form on the item on screen holds it, a form on another item does not",
    advanceAfterOf({ ...base, phase: "sent", trust: { kind: "report", itemId: "i-var", attemptId: null } }, true) === null
    && advanceAfterOf({ ...base, phase: "sent", trust: { kind: "appeal", itemId: "i-deep", attemptId: "a-old" } }, true) === SENT_ADVANCE_MS);
  check("the answer clock is hidden while the page is hidden or another tab is up",
    !clockHidden("visible", "dashboard") && clockHidden("hidden", "dashboard") && clockHidden("visible", "library") && clockHidden("visible", null));
  let c = clockShown("k", 1_000, false);
  c = clockSeen(c, true, 5_000);            // to the library at 5 s
  c = clockSeen(c, true, 6_000);            // still away (no change)
  c = clockSeen(c, false, 65_000);          // back after a minute
  check("…a minute on the library counts nothing: visible 4 s + 5 s", visibleMsOf(c, 70_000) === 9_000 && visibleMsOf(clockSeen(c, true, 70_000), 90_000) === 9_000, String(visibleMsOf(c, 70_000)));
  check("…shown while hidden, it starts counting when it shows; no item, 0", visibleMsOf(clockSeen(clockShown("k", 1_000, true), false, 10_000), 12_000) === 2_000 && visibleMsOf(NO_CLOCK, 5_000) === 0);

  const pending = att("a-p", "i-sd", "forward_cue", { state: "pending", countsAs: "pending", gradedBy: "micro" });
  const idle: RundeState = { ...INITIAL_RUNDE_STATE, views: { "a-done": att("a-done", "i-var", "reverse_cue"), "a-ap": att("a-ap", "i-deep", "deep", { appeal: { state: "pending", source: null, cardPatched: false } }) } };
  const ids = Array.from({ length: POLL_IDS_MAX + 5 }, (_, i) => `d-${i}`);
  check("the result poll: the day's pending ids without a settled view (an appeal still out stays), at most POLL_IDS_MAX; inert or a Runde on screen: none",
    eq(pollIdsOf(idle, ["a-done", "a-ap", "a-new"], true), ["a-ap", "a-new"]) && pollIdsOf(idle, ids, true).length === POLL_IDS_MAX
    && pollIdsOf(idle, ["a-new"], false).length === 0 && pollIdsOf(opened(), ["a-new"], true).length === 0 && pollIdsOf(idle, null, true).length === 0);
  const ended = run(opened(rundeA({ attempts: [pending] })), { type: "ended", runde: rundeA({ attempts: [pending], queue: [] }) });
  check("…an ended Runde's summary polls its own awaited answers", eq(pollIdsOf(ended, ["a-new"], true), ["a-p"]));
  const ap = (state: "pending" | "error" | "raised") => att("a-ap", "i-deep", "deep", { deep: deepGrade(40), appeal: { state, source: null, cardPatched: false } });
  const graded = att("a-g", "i-sd", "forward_cue", { micro: { ok: true }, gradedBy: "micro" });
  const lands = (a: AttemptView) => landedOf(beforeOf({}, [a.id], [a]), [a]).map((x) => x.id);
  check("a day id before its first reply: a grade landed since the deck lands; an appeal still pending or stuck in „error“ never does; a ruling does",
    eq(lands(graded), ["a-g"]) && eq(lands(ap("pending")), []) && eq(lands(ap("error")), []) && eq(lands(ap("raised")), ["a-ap"])
    && eq(lands(att("a-pp", "i-sd", "forward_cue", { state: "pending", countsAs: "pending" })), []));
  const ung = att("a-u", "i-deep", "deep", { state: "ungraded", countsAs: "none" }), voided = att("a-v", "i-var", "reverse_cue", { state: "void" });
  const deepRes = att("a-d", "i-deep", "deep", { deep: deepGrade(80) });
  const off = landingNotes([deepRes, graded, ung, voided], false, true);
  check("landings off the dashboard: a toast per result (as resultToastText words it), none for an answer left ungraded or voided; no live text",
    eq(off.toasts.map((t) => t.id), ["a-d", "a-g"]) && off.toasts[0].text === resultToastText(deepRes, true) && off.live === "");
  const on = landingNotes([deepRes, graded, ung, voided], true, true);
  check("…on it: no toast, the live region says each (the voided one nothing)", on.toasts.length === 0
    && on.live === "Ergebnis da: M5 · Tiefenfrage — Richtig. M5 · Kurzfrage: Richtig. M5 · Tiefenfrage: Nicht bewertet — erneut bewerten", on.live);
  const drafts = { "i-sd": { text: "noch offen" } };
  const typed = { itemId: "i-var", draft: { text: "Varianz" } };
  check("drafts on screen: the answered one above its verdict and in „sent“, gone once the item leaves or comes back",
    shownDrafts(drafts, typed, { phase: "verdict", cursor: "i-var" })["i-var"]?.text === "Varianz" && shownDrafts(drafts, typed, { phase: "sent", cursor: "i-var" })["i-var"]?.text === "Varianz"
    && !("i-var" in shownDrafts(drafts, typed, { phase: "answering", cursor: "i-var" })) && !("i-var" in shownDrafts(drafts, typed, { phase: "verdict", cursor: "i-sd" }))
    && shownDrafts(drafts, null, { phase: "verdict", cursor: "i-var" }) === drafts);
  check("VIS-2: a failed „seen“ goes again by itself once, after no reply or a 5xx; never a second time, never after a 4xx",
    seenRetries(0, false) && seenRetries(503, false) && !seenRetries(0, true) && !seenRetries(500, true) && ![400, 404, 409].some((st) => seenRetries(st, false)));
  const dk = att("a-dk", "i-deep", "deep", { deep: deepGrade(30), dontKnow: true });
  const inVerdict = answer(opened(rundeA({ items: [DEEP, VAR], queue: ["i-deep", "i-var"] })), dk, ["i-var"]);
  const endedOpen = run(opened(rundeA({ attempts: [dk] })), { type: "ended", runde: rundeA({ attempts: [dk], queue: [] }) });
  check("…only while its result stays open: the one he opened, a deep „Weiß ich nicht“ in its verdict, one the ended summary shows open; closed or moved on, never",
    seenStillOpen(opened(), "a-dk", "a-dk") && seenStillOpen(inVerdict, null, "a-dk") && seenStillOpen(endedOpen, null, "a-dk")
    && !seenStillOpen(opened(), null, "a-dk") && !seenStillOpen(opened(), "a-other", "a-dk") && !seenStillOpen(run(inVerdict, { type: "next" }), null, "a-dk"));
  const moves = (state: LectureBuildView["state"]) => buildMoves({ state });
  check("builds that move by themselves are polled; stopped, failed, incomplete or done ones wait for his tap",
    ["queued", "running", "waiting_login", "waiting_quota"].every((x) => moves(x as LectureBuildView["state"])) && !["stopped", "error", "degraded", "done"].some((x) => moves(x as LectureBuildView["state"])));
}

// §5 constants: the book's, and copies held elsewhere (P10-RT-04)
console.log("§5 constants");
{
  check("book §6.4 / §6.9: a pro send 600 ms, results every 5 s, the Runde poll slow after 3 min, the queue idle after 2 min, the day every 60 s",
    SENT_ADVANCE_MS === 600 && POLL_RESULTS_MS === 5_000 && POLL_PENDING_SLOW_AFTER_MS === 180_000 && POLL_QUEUE_IDLE_AFTER_MS === 120_000 && POLL_DAY_MS === 60_000);
  check("a Runde request gives up after 45 s (a scribble's upload on a slow line fits)", RUNDE_REQUEST_TIMEOUT_MS === 45_000);
  check("VIS-2: a failed „seen“ goes again a few seconds later (4 s)", SEEN_RETRY_MS === 4_000);
  const deepish = /export const DEEPISH: ReadonlySet<string> = new Set\(\[([^\]]+)\]\);/.exec(src("src/lib/concepts/concept-attempt-grade.ts"))?.[1];
  check("runde-state › DEEP_FAMILIES = concept-attempt-grade.ts › DEEPISH (the server's pro-graded families)",
    !!deepish && eq([...DEEP_FAMILIES].sort(), deepish.split(",").map((x) => x.trim().replace(/"/g, "")).sort()), deepish);
  const runs = (file: string, re: RegExp) => re.exec(src(file))?.[1]?.split(",").map((x) => x.trim().replace(/"/g, "")).sort();
  const open1 = runs("src/lib/concepts/concept-team-runs.ts", /const OPEN_RUN: RunStatus\[\] = \[([^\]]+)\];/);
  const open2 = runs("src/lib/concepts/concept-team-view.ts", /const OPEN_RUN: RunStatus\[\] = \[([^\]]+)\];/);
  const stop = runs("src/lib/concepts/concept-queue-queries.ts", /stop: \[([^\]]+)\],/);
  check("the open run states are one set in concept-team-runs (OPEN_RUN), concept-team-view (OPEN_RUN) and the stop's ACTS_ON",
    !!open1 && eq(open1, ["parked", "queued", "running"]) && eq(open1, open2) && eq(open1, stop), JSON.stringify([open1, open2, stop]));
  const clearance = (file: string) => /const TRAY_CLEARANCE_PX = (\d+);/.exec(src(file))?.[1];
  check("the two bars leave the task tray the same clearance (ConceptGradeBar ↔ ConceptRundeBar)",
    !!clearance("src/components/concepts/ConceptGradeBar.tsx") && clearance("src/components/concepts/ConceptGradeBar.tsx") === clearance("src/components/concepts/ConceptRundeBar.tsx"));
  const toast = (mastery: number, de: boolean) => resultToastText(att("t", "i-deep", "deep", { deep: deepGrade(mastery) }), de);
  check("the result toast names the verdict, never its mastery (D6), German and English",
    toast(81.6, true).endsWith(" — Richtig") && toast(64.4, false).endsWith(" — Not quite") && !/%|\d/.test(toast(81.6, true).split(" — ")[1] ?? ""), `${toast(81.6, true)} / ${toast(64.4, false)}`);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptui (3): all checks passed");
