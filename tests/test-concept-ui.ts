// @suite conceptui
// Konzept-Lernen team engine — the Runde on the client (book §6.4, §6.5, §9.4): the rundeReducer table and its reads. Pins
// `src/lib/concepts/concept-runde-store.ts › rundeView` ↔ `src/lib/concepts/runde-state.ts › rundeReducer`: the view renders as
// sent (queue order, pending skipped, appended items, summary once empty). Pure, statistics (M5 Statistik II). Keys, composition,
// labels, bodies, polls: tests/test-concept-ui-2.ts.
import {
  INITIAL_RUNDE_STATE, attemptBody, awaited, chainStepOf, comesBack, criterionNow, currentItem, focusTarget, landedOf, rundeReducer, shouldEnd, summaryWaits,
  answerOf, viewOf, type RundeEvent, type RundeState,
} from "../src/lib/concepts/runde-state";
import type { ItemFamily } from "../src/lib/concepts/concept-item-contract";
import type {
  AnswerMode, AttemptResponse, AttemptView, DeepGradeView, RundeItemView, RundeSummaryView, RundeView, TapResponse, VerdictView,
} from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── fixtures: one Runde of M5 Statistik II ──
const item = (id: string, family: ItemFamily, answerMode: AnswerMode, o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family, integrationForm: null, labelKey: null, answerMode, gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const VAR = item("i-var", "reverse_cue", "line", { text: "Wie heißt der Mittelwert der quadrierten Abweichungen vom Mittelwert?" });
const SD = item("i-sd", "forward_cue", "sentence", { gradedBy: "flash", text: "Was gibt die Standardabweichung an?" });
const LAGE = item("i-lage", "set_recall", "lines", { headerLecture: "VL 1", text: "Nenne die Lagemaße aus VL 1.", set: { ordered: false, showSize: true, size: 5 } });
const DEEP = item("i-deep", "deep", "sheet", { gradedBy: "pro", confidenceMode: "three", depth: 2, kind: "Construct", headerConcept: "Varianz", text: "Grenze die Varianz von der Standardabweichung ab." });
const ROBUST = item("i-robust", "single_choice", "choice", {
  text: "Welches Lagemaß ist robust gegen Ausreißer?",
  options: [{ key: "A", text: "Mittelwert" }, { key: "B", text: "Median" }, { key: "C", text: "harmonisches Mittel" }, { key: "D", text: "geometrisches Mittel" }],
});
const CHAIN = item("i-chain", "chain", "chain", {
  gradedBy: "pro", confidenceMode: "three", kind: "Study", text: "Eine Studie vergleicht die Klausurpunkte zweier Lerngruppen (n = 2 × 40).",
  chain: { stepCount: 3, step: { key: "s1", prompt: "Welche Hypothese prüft die Studie?" } },
});
const RETRY = item("i-retry", "retry", "sentence", { gradedBy: "flash", text: "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat." });

const SUMMARY: RundeSummaryView = { minutes: 11, firstTry: 3, total: 4, relearned: 1, deepGraded: 0, deepPending: 1, ungraded: 0, sure: { n: 1, right: 1 }, next: null };
const runde = (o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "2026-11-10:M5:1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: "2026-11-10T08:00:00.000Z",
  startedAt: "2026-11-10T08:00:00.000Z", endsAt: null, predicted: null, items: [VAR, SD, LAGE, DEEP], queue: ["i-var", "i-sd", "i-lage", "i-deep"],
  attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const deepGrade = (mastery: number, o: Partial<DeepGradeView> = {}): DeepGradeView => ({ mastery, verdict: "pass", sources: [], audit: "none", cardRev: 1, pages: [4], ...o });
const att = (id: string, itemId: string, family: ItemFamily, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "r1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family, concept: null }, gradedAt: null, seen: false, ...o,
});

const run = (s: RundeState, ...events: RundeEvent[]): RundeState => events.reduce(rundeReducer, s);
const opened = (r: RundeView = runde()) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r });
const res = (attempt: AttemptView, queue: string[], appended: RundeItemView[] = []): AttemptResponse => ({ attempt, queue, appended });
const answer = (s: RundeState, r: AttemptResponse) => run(s, { type: "submit" }, { type: "answered", res: r });

// §1 start
console.log("start");
const loading = run(INITIAL_RUNDE_STATE, { type: "load" });
check("load → loading, no Runde yet", loading.phase === "loading" && loading.runde === null && loading.cursor === null);
const s1 = opened();
check("loaded → answering at queue[0]; the cursor is current, the rest open",
  s1.phase === "answering" && s1.cursor === "i-var" && currentItem(s1)?.id === "i-var" &&
  eq(s1.statuses, { "i-var": "current", "i-sd": "open", "i-lage": "open", "i-deep": "open" }));
check("loaded outside loading (he paused) and an event that does not apply return the same state",
  rundeReducer(INITIAL_RUNDE_STATE, { type: "loaded", runde: runde() }) === INITIAL_RUNDE_STATE && rundeReducer(s1, { type: "next" }) === s1);
check("a Runde whose view has a summary, or an empty queue, opens on the summary",
  opened(runde({ summary: SUMMARY })).phase === "summary" && opened(runde({ queue: [] })).phase === "summary" && opened(runde({ queue: [] })).cursor === null);
check("a queued id the Runde does not list is never served", opened(runde({ queue: ["i-gone", "i-sd"] })).cursor === "i-sd");
check("submit → checking (answering only), clearing the last error; submit elsewhere does nothing",
  run(s1, { type: "submit" }).phase === "checking" && run({ ...s1, error: "send" }, { type: "submit" }).error === null && rundeReducer(loading, { type: "submit" }) === loading);

// §2 graded verdicts: a correct answer waits for „Weiter“, a list, a requeued miss
console.log("graded verdicts");
const right = att("a-var-1", "i-var", "reverse_cue", { verdict: verdict() });
const s2 = answer(s1, res(right, ["i-sd", "i-lage", "i-deep"]));
check("a correct answer → verdict; the answer joins the Runde and the views",
  s2.phase === "verdict" && s2.cursor === "i-var" && s2.lastAttempt?.id === "a-var-1" &&
  s2.runde?.attempts.length === 1 && !!s2.views["a-var-1"] && eq(s2.runde?.queue, ["i-sd", "i-lage", "i-deep"]) && s2.statuses["i-var"] === "current");
const s2n = run(s2, { type: "next" });
check("„Weiter“ → the next queued item; the answered one reads right", s2n.phase === "answering" && s2n.cursor === "i-sd" && s2n.statuses["i-var"] === "right");
const lageRight = att("a-lage-1", "i-lage", "set_recall", { verdict: verdict() });
const sLage = answer(opened(runde({ queue: ["i-lage", "i-deep"] })), res(lageRight, ["i-deep"]));
check("a correct Lagemaße list → its verdict, waiting for „Weiter“", sLage.phase === "verdict" && sLage.lastAttempt?.verdict?.result === "correct");
const miss = att("a-var-2", "i-var", "reverse_cue", { countsAs: "miss", verdict: verdict({ result: "wrong", overridable: true }) });
const s3 = answer(s1, res(miss, ["i-sd", "i-lage", "i-var", "i-deep"]));
const s3n = run(s3, { type: "next" });
check("a requeued miss: verdict, then the next item; it reads again (it comes back)",
  s3.phase === "verdict" && s3n.cursor === "i-sd" && s3n.statuses["i-var"] === "again" && comesBack(s3n, "i-var"));
check("answered outside checking or answering is ignored",
  rundeReducer(s3, { type: "answered", res: res(right, []) }) === s3);

// §3 graded later: a micro self-check, a deep answer, a deep „Weiß ich nicht“
console.log("graded later");
const sdPending = att("a-sd-1", "i-sd", "forward_cue", { state: "pending", countsAs: "pending", gradedBy: "micro", verdict: verdict({ result: "dont_know" }) });
const s4 = answer(s2n, res(sdPending, ["i-lage", "i-deep"]));
check("a forward cue still with the micro grader: its slide as a self-check, waiting for next",
  s4.phase === "verdict" && s4.cursor === "i-sd" && rundeReducer(s4, { type: "autoNext" }).phase === "answering");
const s4n = run(s4, { type: "next" });
check("then the next item; the self-checked one is sent ⧗", s4n.cursor === "i-lage" && s4n.statuses["i-sd"] === "sent" && eq(awaited(s4n).map((a) => a.id), ["a-sd-1"]));
const deepPending = att("a-deep-1", "i-deep", "deep", { state: "pending", countsAs: "pending", gradedBy: "deep", confidence: "unsure" });
const s5 = answer(opened(runde({ queue: ["i-deep", "i-var"] })), res(deepPending, ["i-var"]));
check("a deep answer goes to the pro grader: sent, then on; it reads sent",
  s5.phase === "sent" && run(s5, { type: "autoNext" }).cursor === "i-var" && run(s5, { type: "next" }).statuses["i-deep"] === "sent");
const deepGaveUp = att("a-deep-2", "i-deep", "deep", { dontKnow: true, countsAs: "miss", gradedBy: "deep", deep: deepGrade(0, { verdict: "fail" }) });
const s6 = answer(opened(runde({ queue: ["i-deep", "i-var"] })), res(deepGaveUp, ["i-var"]));
check("a deep „Weiß ich nicht“, graded at once → verdict, then graded",
  s6.phase === "verdict" && s6.lastAttempt?.deep?.mastery === 0 && run(s6, { type: "next" }).statuses["i-deep"] === "graded");

// §4 a chain, „Erst ansehen“
console.log("chain and study");
const chainRunde = runde({ items: [CHAIN, VAR], queue: ["i-chain", "i-var"] });
const step1 = att("a-ch-1", "i-chain", "chain", {
  state: "pending", countsAs: "pending", gradedBy: "deep", next: { stepId: "s2", text: "Welcher Test passt zu zwei unabhängigen Gruppen?", reference: "Referenz: H1: Gruppe A erzielt mehr Punkte als Gruppe B (S. 4)" },
});
const s7 = answer(opened(chainRunde), res(step1, ["i-chain", "i-var"]));
check("a chain step → answering on the same item, its next step up (current, never sent)",
  s7.phase === "answering" && s7.cursor === "i-chain" && eq(chainStepOf(s7, "i-chain"), { key: "s2", prompt: "Welcher Test passt zu zwei unabhängigen Gruppen?" }) &&
  s7.statuses["i-chain"] === "current" && awaited(s7).length === 0);
check("before any step the served step; an item without a chain none",
  eq(chainStepOf(opened(chainRunde), "i-chain"), { key: "s1", prompt: "Welche Hypothese prüft die Studie?" }) && chainStepOf(s7, "i-var") === null && chainStepOf(s7, null) === null);
const step2Body = attemptBody({ ...answerOf(CHAIN, { text: " t-Test für unabhängige Stichproben " }), stepId: chainStepOf(s7, "i-chain")?.key, confidence: "sure" },
  { clientAttemptId: "c-ch-2", answerMs: 31_400 });
check("the next step's body carries its stepId from the chain step",
  JSON.stringify(step2Body) === '{"action":"attempt","itemId":"i-chain","clientAttemptId":"c-ch-2","stepId":"s2","text":"t-Test für unabhängige Stichproben","confidence":"sure","guessed":false,"dontKnow":false,"answerMs":31400}',
  JSON.stringify(step2Body));
const step3 = att("a-ch-3", "i-chain", "chain", { state: "pending", countsAs: "pending", gradedBy: "deep" });
const s7done = answer(answer(s7, res(att("a-ch-2", "i-chain", "chain", { ...step1, id: "a-ch-2", next: { stepId: "s3", text: "Wie liest du p = .03?", reference: "Referenz: …" } }), ["i-chain", "i-var"])),
  res(step3, ["i-var"]));
check("the last step (no next) is sent; the chain waits as one answer", s7done.phase === "sent" && eq(awaited(s7done).map((a) => a.id), ["a-ch-3"]) &&
  run(s7done, { type: "next" }).statuses["i-chain"] === "sent");
const intake = runde({ items: [{ ...VAR, intake: true }, SD], queue: ["i-var", "i-sd"] });
const exposure = att("x-study-1", "i-var", "reverse_cue", { state: "void", countsAs: "void", verdict: verdict({ result: "dont_know" }) });
const s8 = run(opened(intake), { type: "studied", res: res(exposure, ["i-sd", "i-var"]) });
check("„Erst ansehen“ → verdict, the item requeued; the exposure never joins the attempts or the views",
  s8.phase === "verdict" && s8.lastAttempt?.id === "x-study-1" && s8.runde?.attempts.length === 0 && !s8.views["x-study-1"] &&
  eq(s8.runde?.queue, ["i-sd", "i-var"]) && run(s8, { type: "next" }).statuses["i-var"] === "open");

// §5 landings and taps
console.log("landings and taps");
const sdOk = { ...sdPending, state: "graded" as const, countsAs: "correct" as const, micro: { ok: true, partial: false, note: "", elements: [] }, verdict: verdict({ result: "correct" }) };
const s9 = run(s4n, { type: "landed", attempts: [sdOk] });
check("landed → views and attempt updated, its id in landed; the row reads right",
  s9.views["a-sd-1"].state === "graded" && eq(s9.landed, ["a-sd-1"]) && s9.runde?.attempts.find((a) => a.id === "a-sd-1")?.state === "graded" && s9.statuses["i-sd"] === "right");
check("the same landing twice is listed once; another Runde's answer joins the views only",
  eq(run(s9, { type: "landed", attempts: [sdOk] }).landed, ["a-sd-1"]) &&
  (() => { const o = run(s9, { type: "landed", attempts: [att("a-old", "i-var", "reverse_cue", { rundeId: "r0" })] }); return !!o.views["a-old"] && o.runde?.attempts.length === s9.runde?.attempts.length; })());
const ungraded = { ...sdPending, state: "ungraded" as const, countsAs: "none" as const, regradable: true };
const rg = run(s4n, { type: "landed", attempts: [ungraded] }, { type: "tapped", res: { attempt: sdPending, queue: null, appended: [], rundeId: null } }, { type: "landed", attempts: [sdOk] });
check("a regraded answer lands again but is listed once", eq(rg.landed, ["a-sd-1"]) && rg.statuses["i-sd"] === "right");
const deepGraded = { ...deepPending, state: "graded" as const, countsAs: "correct" as const, deep: deepGrade(80), retry: { itemId: "i-retry", text: RETRY.text } };
const s10 = run(s5, { type: "next" }, { type: "landed", attempts: [deepGraded] });
const seen: TapResponse = { attempt: { ...deepGraded, seen: true }, queue: ["i-var", "i-retry"], appended: [RETRY], rundeId: "r1" };
const s11 = run(s10, { type: "tapped", res: seen });
check("a deep pass reads graded; tapped seen → the view seen, the appended RETRY in the Runde",
  s11.views["a-deep-1"].seen && !!s11.runde?.items.some((i) => i.id === "i-retry") && eq(s11.runde?.queue, ["i-var", "i-retry"]) && s11.statuses["i-retry"] === "open" && s10.statuses["i-deep"] === "graded");
check("a tap whose queue is another Runde's never moves this Runde's queue",
  eq(run(s10, { type: "tapped", res: { attempt: att("a-old", "i-var", "reverse_cue", { rundeId: "r0" }), queue: ["i-zz"], appended: [], rundeId: "r0" } }).runde?.queue, s10.runde?.queue));
const overridden: TapResponse = { attempt: { ...miss, countsAs: "weak", gradedBy: "override", verdict: verdict({ result: "correct", overridable: false }) }, queue: ["i-sd", "i-lage", "i-deep"], appended: [], rundeId: "r1" };
const s12 = run(s3, { type: "tapped", res: overridden });
check("tapped override → lastAttempt is the new view, no requeue; on, it reads right",
  s12.phase === "verdict" && s12.lastAttempt?.gradedBy === "override" && s12.lastAttempt?.verdict?.result === "correct" && viewOf(s12, miss).countsAs === "weak" &&
  !comesBack(s12, "i-var") && run(s12, { type: "next" }).statuses["i-var"] === "right");

// §6 reports and failures
console.log("reports and failures");
const reportOpen = run(s1, { type: "openTrust", form: { kind: "report", itemId: "i-var", attemptId: null } });
const s13 = run(reportOpen, { type: "reported", itemId: "i-var", queue: ["i-sd", "i-lage", "i-deep"] });
check("„Melden & überspringen“ before answering: void, the form closed, on to the next item",
  s13.phase === "answering" && s13.cursor === "i-sd" && s13.statuses["i-var"] === "void" && s13.trust === null && eq(s13.voided, ["i-var"]));
const s14 = run(s3, { type: "reported", itemId: "i-var", queue: ["i-sd", "i-lage", "i-deep"] });
check("reported in the verdict: it stays there (void on the rail)", s14.phase === "verdict" && s14.cursor === "i-var" && s14.statuses["i-var"] === "void");
const f1 = run(s1, { type: "submit" }, { type: "failed", reason: "network" });
const f2 = run(f1, { type: "submit" }, { type: "failed", reason: "network" });
check("a failed send keeps the answer (answering, „Nicht gesendet“); the second reads offline; a sent answer resets",
  f1.phase === "answering" && f1.error === "send" && f1.failures === 1 && f2.phase === "answering" && f2.error === "offline" && f2.failures === 2 &&
  answer(f2, res(right, ["i-sd"])).failures === 0 && answer(f2, res(right, ["i-sd"])).error === null);
const f413 = run(f1, { type: "submit" }, { type: "failed", reason: "refused", status: 413 });
check("refused 413 → too long (failures kept), 400 → refused", f413.phase === "answering" && f413.error === "too_long" && f413.failures === 1 &&
  run(s1, { type: "submit" }, { type: "failed", reason: "refused", status: 400 }).error === "refused");
const fConflict = run(s1, { type: "submit" }, { type: "failed", reason: "conflict" });
const reloaded = run(fConflict, { type: "loaded", runde: runde({ queue: ["i-sd", "i-lage", "i-deep"], attempts: [right] }) });
check("409 → loading (conflict); the reloaded Runde serves its next item and keeps the line",
  fConflict.phase === "loading" && fConflict.error === "conflict" && reloaded.phase === "answering" && reloaded.cursor === "i-sd" && reloaded.error === "conflict" &&
  reloaded.statuses["i-var"] === "right");
const fGone = run(s1, { type: "submit" }, { type: "failed", reason: "item_gone" });
check("404 item → the item leaves the Runde, on to the next", fGone.phase === "answering" && fGone.cursor === "i-sd" && !fGone.runde?.queue.includes("i-var") &&
  !("i-var" in fGone.statuses));
const fRunde = run(s9, { type: "failed", reason: "runde_gone" });
check("404 Runde → INITIAL, the views kept", fRunde.phase === "idle" && fRunde.runde === null && fRunde.views === s9.views && fRunde.landed.length === 0);
check("a start that never answered falls back to idle", run(loading, { type: "failed", reason: "network" }).phase === "idle");

// §7 polls, summary, end
console.log("polls, summary, end");
const pair = runde({ items: [SD, DEEP], queue: ["i-sd", "i-deep"] });
const sum0 = run(answer(run(answer(opened(pair), res(sdPending, ["i-deep"])), { type: "next" }), res(deepPending, [])), { type: "next" });
check("last item answered → summary; a forward cue still graded holds the end", sum0.phase === "summary" && sum0.cursor === null && !shouldEnd(sum0));
check("…and the summary waits for it ([owner, 2026-11-01]: no „Runde fertig“ yet)", summaryWaits(sum0) === 1);
const sum1 = run(sum0, { type: "landed", attempts: [sdOk] });
check("once only a deep answer is pending, the summary ends the Runde", shouldEnd(sum1) && eq(awaited(sum1).map((a) => a.id), ["a-deep-1"]));
const back = run(sum0, { type: "polled", runde: { ...pair, queue: ["i-sd"], attempts: [{ ...sdPending, state: "graded", countsAs: "miss" }, deepPending] } });
check("summary + polled (no summary, a landed miss re-slotted) → answering at it",
  back.phase === "answering" && back.cursor === "i-sd" && eq(back.landed, ["a-sd-1"]));
const done = { ...pair, queue: [], attempts: [sdOk, deepPending], summary: SUMMARY };
check("a polled summary keeps the summary; one closed on another device ends an answering Runde", run(sum1, { type: "polled", runde: done }).phase === "summary" &&
  run(s1, { type: "polled", runde: runde({ queue: ["i-var", "i-sd"], summary: SUMMARY }) }).phase === "summary");
const ended = run(sum1, { type: "ended", runde: done });
check("ended → summary, ended (no second end); another Runde's end never touches it",
  ended.phase === "summary" && ended.ended && !shouldEnd(ended) && summaryWaits(ended) === 0 && summaryWaits(sum1) === 0 && ended.runde?.summary?.minutes === 11 &&
  rundeReducer(sum1, { type: "ended", runde: { ...done, id: "r9" } }) === sum1);
const elsewhere = run(s1, { type: "polled", runde: runde({ queue: ["i-sd", "i-lage", "i-deep"] }) });
check("polled: an answering item gone from the queue (another device) → the next", elsewhere.cursor === "i-sd" && elsewhere.phase === "answering");
const checking = run(s1, { type: "submit" }), empty = { type: "polled" as const, runde: runde({ queue: [] }) };
const other = run(s1, { type: "polled", runde: runde({ id: "r9", queue: [], attempts: [att("a-r9", "i-var", "reverse_cue", { rundeId: "r9" })] }) });
check("polled in idle, loading or checking is ignored; another Runde's poll refreshes the views only",
  rundeReducer(INITIAL_RUNDE_STATE, empty) === INITIAL_RUNDE_STATE && rundeReducer(loading, empty) === loading && rundeReducer(checking, empty) === checking &&
  other.runde === s1.runde && other.cursor === "i-var" && !!other.views["a-r9"]);
check("pause → INITIAL with the views (never while checking)",
  run(s9, { type: "pause" }).phase === "idle" && run(s9, { type: "pause" }).views === s9.views && rundeReducer(checking, { type: "pause" }) === checking);

// §8 arm, forms, focus, criterion
console.log("arm, forms, focus, criterion");
const armed = run(s1, { type: "armDontKnow" });
check("armDontKnow arms in answering only; disarm and submit end it", armed.armedDontKnow && !run(armed, { type: "disarm" }).armedDontKnow &&
  !run(armed, { type: "submit" }).armedDontKnow && rundeReducer(s3, { type: "armDontKnow" }) === s3);
const s3form = run(s3, { type: "openTrust", form: { kind: "report", itemId: "i-var", attemptId: "a-var-2" } });
check("a timer never closes a form he opened on the item; „Weiter“ leaves it and closes it",
  rundeReducer(s3form, { type: "autoNext" }) === s3form && run(s3form, { type: "next" }).trust === null &&
  run(run(s3, { type: "openTrust", form: { kind: "appeal", itemId: "i-deep", attemptId: "a-deep-1" } }), { type: "next" }).trust?.itemId === "i-deep");
check("focus: answering the field, verdict „Weiter“, idle nothing, every other phase the root",
  focusTarget(s1) === "field" && focusTarget(s3) === "next" && focusTarget(INITIAL_RUNDE_STATE) === null &&
  [loading, run(s1, { type: "submit" }), s5, sum0].every((s) => focusTarget(s) === "root"));
const critRunde = runde({ items: [{ ...VAR, intake: true, criterion: { need: 2, have: 0 } }, SD], queue: ["i-var", "i-sd"] });
const c1 = answer(opened(critRunde), res(att("a-c-1", "i-var", "reverse_cue", { verdict: verdict() }), ["i-sd", "i-var"]));
const c2 = answer(run(answer(run(c1, { type: "next" }), res(sdOk, ["i-var"])), { type: "next" }), res({ ...miss, id: "a-c-2" }, ["i-var"]));
const c3 = answer(run(c2, { type: "next" }), res(att("a-c-3", "i-var", "reverse_cue", { verdict: verdict() }), []));
check("a criterion-2 fact right twice across a requeue: have 1, a miss between counts nothing, then 2; no criterion: none",
  eq(criterionNow(c1, "i-var"), { need: 2, have: 1 }) && eq(criterionNow(c2, "i-var"), { need: 2, have: 1 }) && eq(criterionNow(c3, "i-var"), { need: 2, have: 2 }) &&
  criterionNow(c3, "i-sd") === null);

// §9 mock (P13's sitting; the reducer's events)
console.log("mock");
const mock = runde({ id: "m1", key: "mock:m1", mode: "mock", items: [VAR, LAGE, ROBUST], queue: ["i-var", "i-lage", "i-robust"] });
const m0 = run(INITIAL_RUNDE_STATE, { type: "predict" });
const m1 = run(m0, { type: "load" }, { type: "loaded", runde: mock }, { type: "goto", itemId: "i-robust" });
const sealed = att("a-m-1", "i-robust", "single_choice", { rundeId: "m1", state: "sealed", countsAs: "none" });
const m2 = answer(m1, res(sealed, ["i-var", "i-lage", "i-robust"]));
check("predict → the prediction; loaded mock → answering, free navigation (goto)", m0.phase === "predict" && m1.phase === "answering" && m1.cursor === "i-robust");
check("a sealed mock answer → the next unanswered item (wrapping); sent ⧗ on the grid",
  m2.phase === "answering" && m2.cursor === "i-var" && m2.statuses["i-robust"] === "sent");
const m3 = run(m2, { type: "confirmSubmit" });
const m4 = run(m3, { type: "submitted", runde: { ...mock, attempts: [sealed], mockResult: { provisional: true, openPending: 0, score: 50, predicted: 60, byFormat: [], weak: [] } } });
check("confirmSubmit ↔ cancelSubmit; submitted → the result, ended",
  m3.phase === "confirmSubmit" && run(m3, { type: "cancelSubmit" }).phase === "answering" && m4.phase === "submitted" && m4.ended && m4.cursor === null);
check("goto and confirmSubmit never apply to a study Runde", rundeReducer(s1, { type: "goto", itemId: "i-deep" }) === s1 && rundeReducer(s1, { type: "confirmSubmit" }) === s1);

// §10 the state or its views
console.log("views");
check("landedOf and viewOf read the state or its views alike", eq(landedOf(s4n, [sdOk]), landedOf(s4n.views, [sdOk])) &&
  viewOf(s9, sdPending).state === "graded" && viewOf(s9.views, sdPending).state === "graded" && viewOf(s9, null) === null);

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (Runde state) checks passed");
