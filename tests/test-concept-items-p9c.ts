// @suite conceptitems
// Konzept-Lernen team engine — a set member's items under its set row (P9c, FID-5): booking, memory event, bank, weak members; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „FID-5 decision“, build list item 10; the drafts that
 * target the set: tests/test-team-items-p9c.ts):
 *   §1 booking: a cue or closed item of a member without a row targets its set; an attempt on it schedules the
 *      set row (`unitRefsOf`) as an in-Runde exposure (`memoryEvent`: in_session, no intake count) — it never
 *      introduces, grows or lapses the set, since one member is not the list, and it is no calibration review
 *      (`keepPredicted`); a list recall on the set and a member's cue on its own row stay the dial's usual events.
 *   §2 the bank: such an item never serves the set as a whole (`unitKeysOf`: the member's fact key only, so the
 *      planner's availability of the set ignores it), its `targetId` is the member (`bankTargetOf`), and the
 *      unchanged selector finds it in a weak turn — then asks the whole set again.
 *   §3 weak members: missed in either of the last two list answers (`weakMembersOf`), so the one miss a correct
 *      answer may leave from 5 unordered members cannot hide the same member twice.
 */
// SECTIONS (grep "^// §"):
//   §1 booking · §2 the bank · §3 weak members
import { CONCEPT_POLICY as P } from "../src/lib/concepts/concept-policy";
import { decideMemory, newState, type MemoryState } from "../src/lib/concepts/concept-memory";
import { asksMemberOf, memoryEvent, unitRefsOf, type AttemptFacts } from "../src/lib/concepts/concept-memory-events";
import { bankTargetOf, unitKeysOf, weakMembersOf } from "../src/lib/concepts/concept-items-store";
import { keepPredicted } from "../src/lib/concepts/concept-attempt-grade";
import type { SignalResult } from "../src/lib/concepts/concept-memory-store";
import { selectItemForUnit, type BankItem, type SelectUnit } from "../src/lib/concepts/concept-item-select";
import type { ItemSecret, ItemTargets } from "../src/lib/concepts/concept-item-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const T = (o: Partial<ItemTargets>): ItemTargets => ({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...o });
/** The Gütekriterien as a list of five members without rows (statistics ids). */
const M = ["F-obj", "F-rel", "F-val", "F-norm", "F-oek"];
const CUE = T({ facts: ["F-norm"], primary: { kind: "set", id: "S-gk" } });
const LIST = T({ facts: M, sets: ["S-gk"], primary: { kind: "set", id: "S-gk" } });
const OWN = T({ facts: ["F-norm"], primary: { kind: "fact", id: "F-norm" } });

// §1 booking
console.log("P9c: a member's item on its set row");
const A = (o: Partial<AttemptFacts> = {}): AttemptFacts => ({
  attemptId: "A1", day: 100, at: null, rundeId: "R1", family: "reverse_cue", form: "reverse", depth: null, outcome: "correct", pass: null, recall: null, masteryShown: null,
  confidence: null, guessFlag: false, gaveUp: false, context: "spaced", mock: false, grader: "code", closed: false, sessionCorrect: 2, audit: "none", void: false, errorRoute: null,
  partnerId: null, ...o,
});
check("unitRefsOf books a member's cue on its set row; asksMemberOf: a cue or closed item on a set asks one member, a list recall the set",
  eq(unitRefsOf("reverse_cue", CUE), [{ kind: "set", id: "S-gk" }]) && eq(unitRefsOf("set_recall", LIST), [{ kind: "set", id: "S-gk" }])
  && asksMemberOf("reverse_cue", "set") && asksMemberOf("statement", "set") && !asksMemberOf("set_recall", "set") && !asksMemberOf("reverse_cue", "fact") && !asksMemberOf("reverse_cue", null));
const onSet = memoryEvent(A(), "set", null), list = memoryEvent(A({ family: "set_recall", form: "set" }), "set", null), onOwn = memoryEvent(A(), "fact", null);
check("…its event is an in-Runde exposure: in_session, no intake answer; a list recall and a cue on its own row keep context and count",
  onSet.context === "in_session" && onSet.sessionCorrect === 0 && onSet.correct && list.context === "spaced" && list.sessionCorrect === 2 && onOwn.context === "spaced" && onOwn.sessionCorrect === 2);
check("…in a mock too: one member missed never lapses the set", memoryEvent(A({ context: "mock", mock: true, outcome: "wrong" }), "set", null).context === "in_session");
const review: MemoryState = { ...newState("set", "T1"), phase: "review", stability: 12, reps: 3, lastReviewDay: 90, ladderDay: 102 };
const learning: MemoryState = { ...newState("set", "T1"), phase: "learning", lastReviewDay: 99, ladderDay: 100 };
const decide = (s: MemoryState, f: Partial<AttemptFacts>) => decideMemory(s, memoryEvent(A(f), "set", null), 0.9, P.memory);
check("a set in review: a member's cue, right or wrong, is ignored (no date, no growth, no lapse); a list recall grows it, a missed list lapses it",
  decide(review, {}).outcome === "ignored" && decide(review, {}).gapDays === null && eq(decide(review, { outcome: "wrong" }).next, review)
  && decide(review, { family: "set_recall", form: "set" }).outcome === "grow" && decide(review, { family: "set_recall", form: "set", outcome: "partial" }).outcome === "lapse");
check("a set in learning: a member's cue never introduces it, however many answers the Runde counted; a list recall at the criterion does",
  decide(learning, { sessionCorrect: 5 }).outcome === "criterion_pending" && decide(learning, { family: "set_recall", form: "set", sessionCorrect: P.memory.intakeCriterion.T1 }).outcome === "intro");
const signal: SignalResult = { applied: true, reason: null, units: [{ kind: "set", id: "S-gk", outcome: "ignored", predicted: 0.8, ladderDay: 102, nextDay: 102, stage: null }], depth: null, reviewLog: null };

const calibration = keepPredicted("u1", { id: "A1", climbContext: "spaced" }, { family: "reverse_cue", targets: JSON.stringify(CUE) }, signal);

// §2 the bank
console.log("P9c: a member's item in its set's bank");
const keys = (family: string, t: ItemTargets, form: string | null = null) => unitKeysOf({ family, form, conceptId: "C-gk", targets: JSON.stringify(t) });
check("unitKeysOf: a member's cue on its set serves the member's fact key only, never the set as a whole; the list serves the set",
  eq(keys("reverse_cue", CUE, "reverse"), ["fact:F-norm"]) && eq(keys("statement", CUE), ["fact:F-norm"]) && keys("set_recall", LIST).includes("set:S-gk")
  && eq(keys("reverse_cue", OWN, "reverse"), ["fact:F-norm"]));
check("bankTargetOf: the member for a member's item on its set; the primary otherwise; the first fact without a primary",
  bankTargetOf("reverse_cue", CUE) === "F-norm" && bankTargetOf("set_recall", LIST) === "S-gk" && bankTargetOf("reverse_cue", OWN) === "F-norm"
  && bankTargetOf("reverse_cue", T({ facts: ["F-x"] })) === "F-x" && bankTargetOf("reverse_cue", T({})) === null);
const I = (id: string, family: BankItem["family"], targetId: string | null): BankItem => ({ id, family, status: "live", holdout: false, depth: null, form: null, exposures: 0, lastServedDay: null, targetId });
const bank = [I("I-list", "set_recall", bankTargetOf("set_recall", LIST)), I("I-norm", "reverse_cue", bankTargetOf("reverse_cue", CUE))];
const unit = (o: Partial<SelectUnit>): SelectUnit => ({ kind: "set", id: "S-gk", conceptId: "C-gk", lastFamily: "set_recall", weakMembers: [], hypercorrection: false, productionSuccesses: 2,
  unsuitableForms: [], deepRejections: 0, ...o });
const pick = (o: Partial<SelectUnit>) => selectItemForUnit(unit(o), { kind: "quick", form: "set" }, bank);
check("the unchanged selector serves the rowless member's cue in a weak turn, then the whole set again (its answer the set's last family)",
  eq(pick({ weakMembers: ["F-norm"] }), { itemId: "I-norm" }) && eq(pick({ weakMembers: ["F-norm"], lastFamily: "reverse_cue" }), { itemId: "I-list" })
  && eq(pick({ weakMembers: ["F-val"] }), { itemId: "I-list", need: { kind: "quick", factIds: ["F-val"] } }));

// §3 weak members
console.log("P9c: weak members over the last two list answers");
const secret: ItemSecret = { family: "set_recall", ordered: false, members: M.map((factId, i) => ({ label: factId, accept: [], position: i + 1, factId })) };
const answer = (hits: boolean[], s: ItemSecret | null = secret) => ({ codeResult: JSON.stringify({ hits }), secret: s });
const all = [true, true, true, true, true];
const miss = (i: number) => all.map((_, j) => j !== i);
check("either of the last two answers (newest first): a correct answer's one miss and the answer before it both count; a third one back never",
  eq(weakMembersOf([answer(miss(3)), answer(miss(0)), answer(miss(1))]), ["F-norm", "F-obj"]));
check("…a clean newest answer keeps the older miss (before P9c: none), the same member twice counts once",
  eq(weakMembersOf([answer(all), answer(miss(1))]), ["F-rel"]) && eq(weakMembersOf([answer(miss(3)), answer(miss(3))]), ["F-norm"]));
const reordered: ItemSecret = { family: "set_recall", ordered: false, members: [...M].reverse().map((factId, i) => ({ label: factId, accept: [], position: i + 1, factId })) };
check("…each answer is read against its own item's members (a re-authored list in another order)", eq(weakMembersOf([answer(all), answer(miss(0), reordered)]), ["F-oek"]));
check("…no list answer, an unreadable code result, another family's secret or a member without a fact add nothing",
  eq(weakMembersOf([]), []) && eq(weakMembersOf([{ codeResult: "{", secret }]), []) && eq(weakMembersOf([answer(miss(0), { family: "deep", elements: [], ruleOut: null })]), [])
  && eq(weakMembersOf([answer([false, true], { family: "set_recall", ordered: false, members: [{ label: "x", accept: [], position: 1, factId: null }, { label: "y", accept: [], position: 2, factId: "F-y" }] })]), []));

async function main() {
  check("§1 (awaited): a member's cue on its set row is no calibration review — keepPredicted keeps no predicted recall for it", (await calibration) === false);
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall conceptitems checks passed (P9c)");
}
main().catch((err) => { console.error(err); process.exit(1); });
