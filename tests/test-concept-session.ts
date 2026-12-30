// @suite conceptsession
// Konzept-Lernen team engine — the Runde's session rules (book §5.3.8: requeue, criterion, RETRY, no auto-advance, confident errors, reports) and
// the calibration buckets and form medians (concept-calibration.ts); pure, statistics fixtures.
import { CONCEPT_POLICY as P, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import {
  CRITERION_MIN_GAP, applyMove, bumpRequeues, confidentErrorGate, criterionFor, criterionLine, criterionStatus, factsToRecheck, insertAt,
  isConfidentError, nextMove, pendingItems, reportPlan, requeueCount, requeueGap, resolveConfidentError, retryLive, retryPlacement, skipPending, verdictLanded, withRetriesFirst,
  type ConfidentErrorInput, type SessionAnswer, type SessionAttempt, type SessionMove,
} from "../src/lib/concepts/concept-session";
import {
  CALIBRATION_IDEAL, CALIBRATION_MINI_MIN_N, CALIBRATION_MIN_N, calibrationBuckets, calibrationMini, calibrationVerdict, calibrationWindowStart,
  measuredFormMedians, sureTally, weekStartOf, type CalibrationAttempt, type LevelTally, type TimedAttempt,
} from "../src/lib/concepts/concept-calibration";
import { dayOfIso, isoOfDay, weekdayOf } from "../src/lib/concepts/concept-calendar";
import { estimateMinutes } from "../src/lib/concepts/concept-minutes";
import * as session from "../src/lib/concepts/concept-session";
import * as views from "../src/lib/concepts/study-views";
import { advanceAfterOf } from "../src/lib/concepts/runde-sync";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = P.session;

// §1 requeue gap
console.log("requeue gap");
check("gap = 3 + (answers so far mod 3): 3, 4, 5, 3, 4, 5", eq([0, 1, 2, 3, 4, 5].map((n) => requeueGap(n)), [3, 4, 5, 3, 4, 5]));
check("the policy's range is read, never a copy ([2, 2] → always 2; [3, 6] cycles 3…6)",
  requeueGap(7, { ...S, requeueGap: [2, 2] }) === 2 && eq([0, 1, 2, 3, 4].map((n) => requeueGap(n, { ...S, requeueGap: [3, 6] })), [3, 4, 5, 6, 3]));
check("a negative or broken count reads as 0", requeueGap(-4) === 3 && requeueGap(Number.NaN) === 3 && requeueGap(2.9) === 5);

// §2 criterion
console.log("criterion");
const unit = (o: Partial<Parameters<typeof criterionFor>[0] & object> = {}) =>
  ({ kind: "fact" as const, tier: "T1" as const, sweepOnly: false, phase: "new" as const, ...o });
check("session.criterionNewT1 is the memory dial's T1 intake criterion (one number, two keys)", S.criterionNewT1 === P.memory.intakeCriterion.T1 && S.criterionNewT1 === 2);
check("a new T1 fact needs 2 correct recalls; a learning one too", criterionFor(unit(), "code_recall") === 2 && criterionFor(unit({ phase: "learning" }), "micro") === 2);
check("a new T2 fact, a sweep-only unit and a procedure need 1",
  criterionFor(unit({ tier: "T2" }), "code_recall") === 1 && criterionFor(unit({ sweepOnly: true }), "code_recall") === 1 &&
  criterionFor(unit({ kind: "procedure" }), "code_recall") === 1);
check("a Kern core on its quick intake item needs memory.intakeCriterionCore (2 [P3c]); on a deep item 1",
  criterionFor(unit({ kind: "core" }), "micro") === P.memory.intakeCriterionCore && criterionFor(unit({ kind: "core" }), "micro") === 2 &&
  criterionFor(unit({ kind: "core" }), "deep") === 1);
check("decision 20's core criterion (1) comes through the policy", criterionFor(unit({ kind: "core" }), "micro", { ...P, memory: { ...P.memory, intakeCriterionCore: 1 } }) === 1);
check("a unit past intake (review, relearn) and an item without a unit need criterionDefault (1)",
  criterionFor(unit({ phase: "review" }), "code_recall") === S.criterionDefault && criterionFor(unit({ phase: "relearn" }), "micro") === 1 &&
  criterionFor(null, undefined) === 1);

const att = (o: Partial<SessionAttempt> = {}): SessionAttempt => ({ unitIds: ["f-var"], status: "graded", correct: true, closed: false, mode: "practice", ...o });
const cs0 = criterionStatus("f-var", [], 2);
check("no attempt today: nothing open", !cs0.open && !cs0.met && cs0.have === 0 && cs0.attempts === 0);
const cs1 = criterionStatus("f-var", [att({ correct: false }), att()], 2);
check("one correct of two needed: open (the deck serves it again after a reload)", cs1.have === 1 && cs1.need === 2 && cs1.open && !cs1.met && !cs1.exhausted);
const cs2 = criterionStatus("f-var", [att(), att({ unitIds: ["f-sd", "f-var"] })], 2);
check("two correct recalls across Runden of the day meet it (an attempt counts for every unit it exercised)", cs2.met && !cs2.open && cs2.have === 2);
check("single choice, void, ungraded, pending, mock and other units never count as a recall",
  criterionStatus("f-var", [att({ closed: true }), att({ status: "void" }), att({ status: "ungraded" }), att({ status: "pending" }), att({ mode: "mock" }), att({ unitIds: ["f-sd"] })], 2).have === 0);
const csPending = criterionStatus("f-var", [att({ status: "pending" })], 1);
check("an answer still being graded keeps the criterion open, pending counted", csPending.pending === 1 && csPending.open && !csPending.met);
const misses = Array.from({ length: S.maxRequeuesPerUnit + 1 }, () => att({ correct: false }));
const csOut = criterionStatus("f-var", misses, 1);
check("served 1 + maxRequeuesPerUnit times without meeting it: exhausted („Morgen wieder“), no longer open", csOut.exhausted && !csOut.open);
check("one serve fewer: still open", criterionStatus("f-var", misses.slice(1), 1).open);
const csOver = criterionStatus("f-var", [att({ correct: true, override: true })], 2);
check("an „Ich meinte das“ override is no recall and settles the unit for today (not open, not exhausted, not met)",
  csOver.have === 0 && csOver.overridden && !csOver.open && !csOver.met && !csOver.exhausted &&
  criterionStatus("f-var", [att({ correct: false, override: true }), att(), att()], 2).met);
const tick = (o: Partial<SessionAttempt> = {}) => att({ closed: true, tick: true, ...o });
const csTick = criterionStatus("f-var", [tick()], 1);
check("[owner, 2026-11-24] a correct tick settles its unit for today: no recall, yet not open — the plan asks no second time", csTick.have === 0 && csTick.ticked && !csTick.open && !csTick.met);
check("…never a missed tick, a right tick after a miss or beside a typed miss, a member's exposure on its set's row, an open intake criterion",
  [[tick({ correct: false })], [tick({ correct: false }), tick()], [tick(), att({ correct: false })], [att({ closed: true })]].every((xs) => { const c = criterionStatus("f-var", xs, 1); return c.open && !c.ticked; }) &&
  criterionStatus("f-var", [tick()], 2).open);
check("criterion lines: none at 1, „Noch k×“ below, „Sitzt für heute“ once met",
  criterionLine(1, 0) === null && eq(criterionLine(2, 1), { kind: "remaining", left: 1 }) && eq(criterionLine(2, 2), { kind: "met" }));

// §3 moves after an answer
console.log("moves after an answer");
const ans = (o: Partial<SessionAnswer> = {}): SessionAnswer => ({
  family: "reverse_cue", mode: "study", outcome: "correct", closed: false, need: 1, have: 1, requeues: 0, attemptCount: 0, ...o,
});
check("a miss comes back after 3–5 other items („Kommt in dieser Runde nochmal.“)",
  eq(nextMove(ans({ outcome: "wrong", have: 0, attemptCount: 1 })), { kind: "requeue", gap: 4, line: "again" }) &&
  eq(nextMove(ans({ outcome: "partial", have: 0, attemptCount: 2, family: "set_recall" })), { kind: "requeue", gap: 5, line: "again" }));
check("after maxRequeuesPerUnit requeues a miss is „Morgen wieder“", eq(nextMove(ans({ outcome: "wrong", have: 0, requeues: S.maxRequeuesPerUnit })), { kind: "tomorrow" }) &&
  nextMove(ans({ outcome: "wrong", have: 0, requeues: S.maxRequeuesPerUnit - 1 })).kind === "requeue");
check("a correct recall of a criterion-1 unit is done without a line", eq(nextMove(ans()), { kind: "done", line: null }));
check("a new T1 fact's first correct re-inserts at gap ≥ 4 with the criterion line", CRITERION_MIN_GAP === 4 &&
  eq(nextMove(ans({ need: 2, have: 1, attemptCount: 0 })), { kind: "requeue", gap: 4, line: "criterion" }) &&
  eq(nextMove(ans({ need: 2, have: 1, attemptCount: 2 })), { kind: "requeue", gap: 5, line: "criterion" }));
check("its second correct is done („Sitzt für heute.“)", eq(nextMove(ans({ need: 2, have: 2 })), { kind: "done", line: "met" }));
check("a correct single choice is done (it never counts toward an intake criterion)", eq(nextMove(ans({ family: "single_choice", closed: true, need: 2, have: 0 })), { kind: "done", line: null }));
check("deep, chain, integration, procedure and why_wrong items are never requeued, whatever the verdict",
  (["deep", "chain", "integration", "procedure", "why_wrong"] as const).every((family) => nextMove(ans({ family, outcome: "wrong" })).kind === "none"));
check("nothing in a mock is requeued", nextMove(ans({ mode: "mock", outcome: "wrong" })).kind === "none");
check("an LLM-graded quick answer gets a tentative slot while pending; none once its requeues are used up",
  eq(nextMove(ans({ family: "forward_cue", outcome: "pending", attemptCount: 1 })), { kind: "await", gap: 4 }) &&
  eq(nextMove(ans({ family: "forward_cue", outcome: "pending", requeues: S.maxRequeuesPerUnit })), { kind: "await", gap: null }));
check("a statement with a wrong verdict is a miss at once (code-graded verdict)", nextMove(ans({ family: "statement", outcome: "wrong", have: 0 })).kind === "requeue");
check("a RETRY: a failed one comes back once more (retryTries 2), then never; a correct one is done",
  S.retryTries === 2 && nextMove(ans({ family: "retry", outcome: "wrong", retryTries: 1 })).kind === "requeue" &&
  nextMove(ans({ family: "retry", outcome: "partial", retryTries: 2 })).kind === "none" && eq(nextMove(ans({ family: "retry", retryTries: 1 })), { kind: "done", line: null }) &&
  eq(nextMove(ans({ family: "retry", outcome: "pending", retryTries: 2 })), { kind: "await", gap: null }));

const Q = ["i1", "i2", "i3", "i4", "i5", "i6"];
check("insertAt: after `gap` other items; at the end when fewer remain; never twice",
  eq(insertAt(Q, "x", 3), ["i1", "i2", "i3", "x", "i4", "i5", "i6"]) && eq(insertAt(["i1", "i2"], "x", 5), ["i1", "i2", "x"]) &&
  eq(insertAt(["i1", "x", "i2", "i3", "i4"], "x", 3), ["i1", "i2", "i3", "x", "i4"]) && eq(insertAt([], "x", 4), ["x"]));
const move = (m: SessionMove) => m;
check("applyMove: a requeue inserts and counts; a tentative slot inserts without counting; done and tomorrow take the item out",
  eq(applyMove(Q, "x", move({ kind: "requeue", gap: 3, line: "again" })), { queue: ["i1", "i2", "i3", "x", "i4", "i5", "i6"], requeued: true }) &&
  eq(applyMove(Q, "x", move({ kind: "await", gap: 4 })), { queue: ["i1", "i2", "i3", "i4", "x", "i5", "i6"], requeued: false }) &&
  eq(applyMove(["x", ...Q], "x", move({ kind: "done", line: null })), { queue: Q, requeued: false }) &&
  eq(applyMove(["x", ...Q], "x", move({ kind: "tomorrow" })).queue, Q) && eq(applyMove(Q, "x", move({ kind: "await", gap: null })).queue, Q));
check("skipPending: pending items at the head are skipped forward, the first gradeable item is served",
  eq(skipPending(["p1", "p2", "i1", "p3"], new Set(["p1", "p2", "p3"])), { queue: ["i1", "p3"], skipped: ["p1", "p2"] }) &&
  eq(skipPending(["i1", "p1"], new Set(["p1"])), { queue: ["i1", "p1"], skipped: [] }));
check("a landed miss keeps its tentative slot while queued, else is re-slotted after the current head",
  eq(verdictLanded(["i1", "x", "i2"], "x", { kind: "requeue", gap: 3, line: "again" }), { queue: ["i1", "x", "i2"], requeued: true }) &&
  eq(verdictLanded(["i1", "i2", "i3", "i4"], "x", { kind: "requeue", gap: 3, line: "again" }), { queue: ["i1", "i2", "i3", "x", "i4"], requeued: true }));
check("a landed correct (or tomorrow) takes the tentative slot out",
  eq(verdictLanded(["i1", "x", "i2"], "x", { kind: "done", line: null }), { queue: ["i1", "i2"], requeued: false }) &&
  eq(verdictLanded(["i1", "x"], "x", { kind: "tomorrow" }).queue, ["i1"]));
// [owner, 2026-10-23] D5: every typed answer waits for the AI — a slot's gap counts only the items he can be served
const P2 = new Set(["p1", "p2", "p3"]);
check("D5 insertAt: an item still being graded is passed over, never counted; at the end when fewer servable remain; no pending = as before",
  eq(insertAt(["p1", "p2", "i1", "p3", "i2", "i3", "i4"], "x", 3, P2), ["p1", "p2", "i1", "p3", "i2", "i3", "x", "i4"]) &&
  eq(insertAt(["p1", "i1", "p2", "p3"], "x", 3, P2), ["p1", "i1", "p2", "p3", "x"]) && eq(insertAt(["p1", "p2"], "x", 4, P2), ["p1", "p2", "x"]) &&
  eq(insertAt(Q, "x", 3, new Set()), insertAt(Q, "x", 3)) && eq(insertAt(["p1", "i1"], "x", 0, P2), ["x", "p1", "i1"]));
check("D5 applyMove: a requeue and a tentative slot both count only servable items ahead (requeue counted, the slot not)",
  eq(applyMove(["p1", "p2", "i1", "i2", "i3", "i4"], "x", move({ kind: "requeue", gap: 3, line: "again" }), P2), { queue: ["p1", "p2", "i1", "i2", "i3", "x", "i4"], requeued: true }) &&
  eq(applyMove(["x", "p1", "i1", "p2", "i2", "i3"], "x", move({ kind: "await", gap: 3 }), P2), { queue: ["p1", "i1", "p2", "i2", "i3", "x"], requeued: false }));
check("D5 a landed miss with pending items ahead: it keeps its slot while queued; re-slotted, it passes over them",
  eq(verdictLanded(["p1", "x", "i1"], "x", { kind: "requeue", gap: 3, line: "again" }, P2), { queue: ["p1", "x", "i1"], requeued: true }) &&
  eq(verdictLanded(["p1", "p2", "i1", "i2", "i3", "i4"], "x", { kind: "requeue", gap: 3, line: "again" }, P2), { queue: ["p1", "p2", "i1", "i2", "i3", "x", "i4"], requeued: true }));
const T0 = new Date("2026-10-14T08:00:00Z"), atS = (s: number) => new Date(T0.getTime() + s * 1000);
check("pendingItems: an item whose LATEST answer waits (void and chain steps never count)", eq([...pendingItems([
  { itemId: "a", status: "graded", submittedAt: atS(1), stepId: null }, { itemId: "a", status: "pending", submittedAt: atS(5), stepId: null },
  { itemId: "b", status: "pending", submittedAt: atS(2), stepId: null }, { itemId: "b", status: "ungraded", submittedAt: atS(6), stepId: null },
  { itemId: "c", status: "pending", submittedAt: atS(3), stepId: "S1" }, { itemId: "d", status: "pending", submittedAt: atS(4), stepId: null },
  { itemId: "d", status: "void", submittedAt: atS(7), stepId: null },
])].sort(), ["a", "d"]));
const rq = bumpRequeues(bumpRequeues(bumpRequeues([], "a"), "b"), "a");
check("requeue counts per item (ConceptRunde.requeues)", eq(rq, [{ itemId: "a", count: 2 }, { itemId: "b", count: 1 }]) && requeueCount(rq, "a") === 2 && requeueCount(rq, "z") === 0);

// A whole intake in one Runde: miss, correct (≥ 4 later), correct → met.
{
  let queue = ["t1", "q1", "q2", "q3", "q4", "q5", "q6"];
  let requeues: { itemId: string; count: number }[] = [];
  let have = 0;
  const trail: string[] = [];
  for (const [n, outcome] of (["wrong", "correct", "correct"] as const).entries()) {
    queue = queue.filter((id) => id !== "t1");
    if (outcome === "correct") have++;
    const m = nextMove(ans({ outcome, need: 2, have, requeues: requeueCount(requeues, "t1"), attemptCount: n * 5 }));
    trail.push(m.kind === "requeue" ? `${m.line}@${m.gap}` : m.kind);
    const r = applyMove(queue, "t1", m);
    queue = r.queue;
    if (r.requeued) requeues = bumpRequeues(requeues, "t1");
  }
  check("a T1 intake: miss → again, first correct → criterion at gap ≥ 4, second → done; two requeues counted",
    eq(trail, ["again@3", "criterion@5", "done"]) && requeueCount(requeues, "t1") === 2 && !queue.includes("t1"));
}

// §4 RETRY placement
console.log("RETRY placement");
check("a RETRY waits until its deep result is seen (it renders that result first)", eq(retryPlacement({ seen: false, rundeOpen: true, attemptCount: 0 }), { where: "not_yet" }));
check("seen in an open Runde: 3–5 items after the current head", eq(retryPlacement({ seen: true, rundeOpen: true, attemptCount: 1 }), { where: "this_runde", gap: 4 }));
check("seen with no Runde open: first item of his next Runde that study day", eq(retryPlacement({ seen: true, rundeOpen: false, attemptCount: 1 }), { where: "next_runde" }) &&
  eq(withRetriesFirst(["i1", "r2", "i2"], ["r1", "r2", "r1"]), ["r1", "r2", "i1", "i2"]));
check("a RETRY expires with the study day", retryLive(500, 500) && !retryLive(500, 501));

// §5 no auto-advance ([owner, 2026-10-23], K-U1 replaced: the reveal shows the PDF and waits for „Weiter“)
console.log("no auto-advance");
check("the session rules decide no auto-advance any more, and the views carry no delay for one",
  !("autoAdvance" in session) && !("AUTO_ADVANCE_MS" in views) && views.SENT_ADVANCE_MS === 600);
check("the client follows: a verdict never moves on by itself, an exact correct included; only a pro send does",
  advanceAfterOf({ phase: "verdict", trust: null, cursor: "i-var" }, true) === null && advanceAfterOf({ phase: "sent", trust: null, cursor: "i-var" }, true) === views.SENT_ADVANCE_MS);

// §6 confident errors
console.log("confident errors");
const ce = (o: Partial<ConfidentErrorInput> = {}): ConfidentErrorInput => ({
  family: "reverse_cue", outcome: "wrong", confidence: null, guessFlag: false, gaveUp: false, answer: "Standardfehler", requeueIndex: 0, unitPhase: "review", ...o,
});
check("a quick wrong answer, not „geraten“, on a unit past intake, at its first serve: a confident error", isConfidentError(ce()) && isConfidentError(ce({ unitPhase: "relearn" })));
check("partial, „geraten“, „Weiß ich nicht“, an empty answer, a requeue, or a unit still in intake: never",
  !isConfidentError(ce({ outcome: "partial" })) && !isConfidentError(ce({ guessFlag: true })) && !isConfidentError(ce({ gaveUp: true })) &&
  !isConfidentError(ce({ answer: "   " })) && !isConfidentError(ce({ requeueIndex: 1 })) && !isConfidentError(ce({ unitPhase: "new" })) &&
  !isConfidentError(ce({ unitPhase: "learning" })) && !isConfidentError(ce({ unitPhase: null })) && !isConfidentError(ce({ outcome: "correct" })));
check("deep, chain, integration: a fail with „sicher“ only",
  isConfidentError(ce({ family: "deep", outcome: "fail", confidence: "sure", unitPhase: null })) &&
  isConfidentError(ce({ family: "chain", outcome: "fail", confidence: "sure" })) &&
  !isConfidentError(ce({ family: "deep", outcome: "fail", confidence: "unsure" })) &&
  !isConfidentError(ce({ family: "integration", outcome: "pass", confidence: "sure" })) &&
  !isConfidentError(ce({ family: "deep", outcome: "fail", confidence: null })));
check("hypercorrection gate: every key fact verified by pro or by him → confirmed at once; a flash-verified one → checking; deep → checking",
  confidentErrorGate({ keyed: true, keyFacts: [{ id: "f1", verifiedBy: "pro" }, { id: "f2", verifiedBy: "student" }] }) === "confirmed" &&
  confidentErrorGate({ keyed: true, keyFacts: [{ id: "f1", verifiedBy: "pro" }, { id: "f2", verifiedBy: "flash" }] }) === "checking" &&
  confidentErrorGate({ keyed: true, keyFacts: [] }) === "checking" && confidentErrorGate({ keyed: false, keyFacts: [{ id: "f1", verifiedBy: "pro" }] }) === "checking");
check("the night batch takes each fact once a day and never one a pro check or he verified",
  eq(factsToRecheck([{ id: "f1", verifiedBy: "flash" }, { id: "f2", verifiedBy: "pro" }, { id: "f3", verifiedBy: null }, { id: "f1", verifiedBy: "flash" }, { id: "f4", verifiedBy: "student" }], new Set(["f3"])), ["f1"]));
check("resolution: every check confirms → confirmed; any fails → refuted; one still out → checking",
  resolveConfidentError([true, true]) === "confirmed" && resolveConfidentError([true, false]) === "refuted" && resolveConfidentError([null, false]) === "refuted" &&
  resolveConfidentError([true, null]) === "checking" && resolveConfidentError([]) === "checking");

// §6b reports
console.log("reports");
check("every report retires the item from serving and voids its attempts in the open Runde; the item is re-checked (class 2)",
  (["leak", "ambiguous", "wrong_key", "not_in_lecture", "slide_differs", "unclear", "other"] as const).every((r) => {
    const plan = reportPlan(r);
    return plan.itemStatus === "reported" && plan.voidRundeAttempts && plan.itemRecheckClass === 2;
  }));
check("a wrong key or off-lecture material also rechecks the facts (class 2), without suspending them",
  eq(reportPlan("wrong_key"), { itemStatus: "reported", voidRundeAttempts: true, flagKind: "report", itemRecheckClass: 2, factRecheckClass: 2, suspendFacts: false }) &&
  reportPlan("not_in_lecture").factRecheckClass === 2);
check("„Folie sagt etwas anderes“: its own flag, the facts suspended at once, their pro recheck on class 1",
  eq(reportPlan("slide_differs"), { itemStatus: "reported", voidRundeAttempts: true, flagKind: "slide_differs", itemRecheckClass: 2, factRecheckClass: 1, suspendFacts: true }));
check("a leak, an ambiguity, an unclear or other report checks the item only",
  (["leak", "ambiguous", "unclear", "other"] as const).every((r) => reportPlan(r).factRecheckClass === null && !reportPlan(r).suspendFacts && reportPlan(r).flagKind === "report"));

// §7 calibration buckets
console.log("calibration buckets");
const today = dayOfIso("2026-11-18");   // a Wednesday
const ca = (o: Partial<CalibrationAttempt> = {}): CalibrationAttempt => ({
  moduleCode: "STAT1", studyDay: today, mode: "practice", status: "graded", climbContext: "spaced", asked: "three", confidence: "sure",
  guessFlag: false, gaveUp: false, right: true, ...o,
});
const seven = { from: today - 6, today };
const rows = [
  ca(), ca(), ca({ right: false }), ca({ confidence: "unsure" }), ca({ confidence: null, right: false }), ca({ confidence: "guess", right: false }),
  ca({ asked: "guess_flag", confidence: null, guessFlag: true, right: false }), ca({ asked: "guess_flag", confidence: null, right: true }),
  ca({ asked: "guess_flag", confidence: null, right: false }),
  // never counted: mock, void, pending, in-session, override, refresh, „Weiß ich nicht“, no confidence asked, the future
  ca({ mode: "mock" }), ca({ status: "void" }), ca({ status: "pending" }), ca({ climbContext: "in_session" }), ca({ climbContext: "override" }),
  ca({ climbContext: "refresh" }), ca({ asked: "guess_flag", confidence: null, gaveUp: true, right: false }), ca({ asked: "none", confidence: null }), ca({ studyDay: today + 1 }),
  // outside the 7-day window, inside the trend (today − 10 is the Sunday two weeks back)
  ca({ studyDay: today - 10, right: false }), ca({ moduleCode: "METH2", studyDay: today - 20 }),
];
const buckets = calibrationBuckets(rows, seven);
const stat = buckets.find((b) => b.moduleCode === "STAT1");
check("modules come back in code order, one with only older answers included (for its trend)", eq(buckets.map((b) => b.moduleCode), ["METH2", "STAT1"]));
check("levels by his tap, sure/unsure/guess in order; no tap counts as unsure; right = pass",
  eq(stat?.levels, [{ confidence: "sure", n: 3, right: 2 }, { confidence: "unsure", n: 2, right: 1 }, { confidence: "guess", n: 1, right: 0 }]));
check("quick items by the „geraten“ flag only — never a „sicher“ bucket", eq(stat?.guessedQuick, { n: 1, right: 0 }) && eq(stat?.unflaggedQuick, { n: 2, right: 1 }));
check("„Sicher und falsch diese Woche“ counts this Monday week's „sicher“ failures", stat?.sureWrongThisWeek === 1 && weekdayOf(weekStartOf(today)) === 0);
check("the „sicher“ trend: 4 Monday weeks, oldest first; a week without one is null",
  eq(stat?.trend.map((t) => t.weekStart), [isoOfDay(weekStartOf(today) - 21), isoOfDay(weekStartOf(today) - 14), isoOfDay(weekStartOf(today) - 7), isoOfDay(weekStartOf(today))]) &&
  stat?.trend[3].sureRate === 2 / 3 && stat?.trend[1].sureRate === 0 && stat?.trend[2].sureRate === null && stat?.trend[0].sureRate === null &&
  buckets[0].trend.filter((t) => t.sureRate !== null).length === 1 && buckets[0].levels.every((l) => l.n === 0));
const lv = (sure: [number, number], unsure: [number, number] = [0, 0], guess: [number, number] = [0, 0]): LevelTally[] => [
  { confidence: "sure", n: sure[0], right: sure[1] }, { confidence: "unsure", n: unsure[0], right: unsure[1] }, { confidence: "guess", n: guess[0], right: guess[1] },
];
check("ideal markers: sicher 90 %, unsicher 60 %, geraten 30 %", CALIBRATION_IDEAL.sure === 0.9 && CALIBRATION_IDEAL.unsure === 0.6 && CALIBRATION_IDEAL.guess === 0.3);
check("fewer than 20 three-level answers: „Noch zu wenige Antworten“", CALIBRATION_MIN_N === 20 && calibrationVerdict(lv([19, 19])) === "too_few" && calibrationVerdict(lv([0, 0])) === "too_few");
check("„sicher → 78 % richtig“ over 100 answers: a bit overconfident", calibrationVerdict(lv([100, 78])) === "over");
check("taps that keep their promise: well calibrated", calibrationVerdict(lv([50, 45], [30, 18], [20, 6])) === "good" && calibrationVerdict(lv([20, 16])) === "good");
check("„unsicher“ but right 85 % of the time: underconfident", calibrationVerdict(lv([0, 0], [40, 34])) === "under");
const sundayOff = (d: number) => weekdayOf(d) !== 6;
check("the window counts study days back from today (Sundays off here), calendar days by default",
  calibrationWindowStart(today, 7) === today - 6 && calibrationWindowStart(today, 7, sundayOff) === today - 7 && calibrationWindowStart(today, 1) === today);
check("sureTally counts „sicher“ three-level answers in the window across modules", eq(sureTally(rows, { from: today - 30, today }), { n: 5, right: 3 }));
const many = Array.from({ length: CALIBRATION_MINI_MIN_N }, (_, i) => ca({ right: i % 4 !== 0, moduleCode: i % 2 ? "STAT1" : "METH2" }));
check("the rail's mini card needs 10 „sicher“ answers in 7 days", CALIBRATION_MINI_MIN_N === 10 && calibrationMini(many.slice(1), today) === null &&
  eq(calibrationMini(many, today), { n: 10, right: 7 }));

// §8 measured form medians
console.log("measured form medians");
const ta = (formKey: string, answerMs: number | null, at: number, o: Partial<TimedAttempt> = {}): TimedAttempt => ({ formKey, answerMs, at, mode: "practice", requeueIndex: 0, ...o });
const timed: TimedAttempt[] = [
  ...Array.from({ length: 40 }, (_, i) => ta("reverse", i < 10 ? 90_000 : 12_000 + (i % 3) * 3_000, i)),   // the 10 oldest are slow
  ta("deep_2", 120_000, 1), ta("deep_2", 150_000, 2), ta("deep_2", 90_000, 3), ta("deep_2", 180_000, 4),
  ta("deep_2", 600_000, 5, { mode: "mock" }), ta("deep_2", 1_000, 6, { requeueIndex: 1 }), ta("deep_2", null, 7), ta("deep_2", 0, 8), ta("", 30_000, 9),
];
const med = measuredFormMedians(timed);
check("only the newest measuredWindow (30) answers of a form count", P.planner.measuredWindow === 30 && med.reverse?.n === 30 && med.reverse?.median === 0.25);
check("median in minutes (even count: the mean of the middle two); mock, requeued, unmeasured and keyless answers are left out",
  eq(med.deep_2, { median: 2.25, n: 4 }) && Object.keys(med).length === 2);
check("the planner takes a measured median once n ≥ measuredMinSamples, clamped to [0.5×, 3×] the prior",
  estimateMinutes("reverse", med, P.minutesPrior) === 0.25 && estimateMinutes("deep_2", med, P.minutesPrior) === P.minutesPrior.deep_2 &&
  estimateMinutes("reverse", measuredFormMedians(timed.slice(0, 40).map((t) => ({ ...t, answerMs: 900_000 }))), P.minutesPrior) === P.minutesPrior.reverse * 3);
const W: Pick<ConceptPolicy["planner"], "measuredWindow"> = { measuredWindow: 3 };
check("the window is the policy's (3 → the 3 newest by submission time, in any input order)",
  eq(measuredFormMedians([ta("set", 60_000, 5), ta("set", 600_000, 1), ta("set", 30_000, 4), ta("set", 90_000, 3)], W).set, { median: 1, n: 3 }));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptsession checks passed");
