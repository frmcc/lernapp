// @suite conceptitems
// Konzept-Lernen team engine — a card standing in for a Kern's dead core item (P9h2, call 1): its cores, bank, units, event, selector; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run (2026-10-03) → P9h2, then
 * run 9 (BINDING)“, call 1; the booking itself: tests/test-team-upload-p9h2.ts): run 7's ART lost its core item twice
 * (R23, R31) while L41, a forward on its first core fact, was live. Booked, such a card carries the Kern in `targets.cores`:
 *   §1 the card: `standInCoresOf` reads those cores off a reverse or forward cue that is no core recall (only core recalls
 *      carried cores before); it joins the core's bank (`unitKeysOf`) beside its fact's; an answer to it schedules its fact
 *      row first and the core row after (`unitRefsOf`: the readers of `[0]` and of the primary still see the fact), and on
 *      the core row its event is a core review (`memoryEvent` form core, so the depth dial's `coreDueQuickLast` holds).
 *   §2 the selector: a core unit serves its core recall first, then the card standing in (`BankItem.standIn`) with no need
 *      attached — a night could not write the core its checks killed —, in a quick turn, a closed or discrimination turn and
 *      a deep slot rejected twice; a fact unit keeps serving the card as its reverse or forward cue.
 * Every case has its unchanged counterpart. Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 the card · §2 the selector
import { CONCEPT_POLICY as P } from "../src/lib/concepts/concept-policy";
import { decideMemory, newState, type MemoryState } from "../src/lib/concepts/concept-memory";
import { memoryEvent, standInCoresOf, unitRefsOf, type AttemptFacts } from "../src/lib/concepts/concept-memory-events";
import { unitKeysOf } from "../src/lib/concepts/concept-items-store";
import { selectItemForUnit, type BankItem, type FormRequest, type SelectUnit } from "../src/lib/concepts/concept-item-select";
import type { ItemTargets } from "../src/lib/concepts/concept-item-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const T = (o: Partial<ItemTargets>): ItemTargets => ({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...o });
/** The Kern „t-Test“ (C-tt): its definition F-tt-def has a fact row; its core row is C-tt. */
const BOOKED = T({ facts: ["F-tt-def"], cores: ["C-tt"], primary: { kind: "fact", id: "F-tt-def" } });
const PLAIN = T({ facts: ["F-tt-def"], primary: { kind: "fact", id: "F-tt-def" } });
/** A sole core fact's card on the core row (A1's forward, or a booking whose fact has no row). */
const ROWLESS = T({ facts: ["F-tt-def"], cores: ["C-tt"], primary: { kind: "core", id: "C-tt" } });
const CORE = T({ facts: ["F-tt-def", "F-tt-aim"], cores: ["C-tt"], primary: { kind: "core", id: "C-tt" } });

// §1 the card
console.log("P9h2 §1 — a card standing in for a dead core item: its cores, bank, units and event");
check("`standInCoresOf`: a reverse or forward cue's cores (targets or their JSON); a core recall's, a list's, a closed or a deep item's never; none booked: none",
  eq(standInCoresOf({ family: "forward_cue", form: "forward", targets: BOOKED }), ["C-tt"]) && eq(standInCoresOf({ family: "reverse_cue", form: "reverse", targets: JSON.stringify(BOOKED) }), ["C-tt"])
  && eq(standInCoresOf({ family: "forward_cue", form: "core", targets: CORE }), []) && eq(standInCoresOf({ family: "set_recall", form: null, targets: BOOKED }), [])
  && eq(standInCoresOf({ family: "single_choice", form: null, targets: BOOKED }), []) && eq(standInCoresOf({ family: "deep", form: "explain", targets: BOOKED }), [])
  && eq(standInCoresOf({ family: "forward_cue", form: "forward", targets: PLAIN }), []) && eq(standInCoresOf({ family: "reverse_cue", form: "reverse", targets: "{" }), []));
const keys = (family: string, form: string | null, t: ItemTargets) => unitKeysOf({ family, form, conceptId: "C-tt", targets: JSON.stringify(t) }).sort();
check("`unitKeysOf`: the booked card serves its fact and the core; unbooked its fact only; a rowless one the core (and its fact); a core recall the core alone, as before",
  eq(keys("forward_cue", "forward", BOOKED), ["core:C-tt", "fact:F-tt-def"]) && eq(keys("reverse_cue", "reverse", BOOKED), ["core:C-tt", "fact:F-tt-def"])
  && eq(keys("forward_cue", "forward", PLAIN), ["fact:F-tt-def"]) && eq(keys("forward_cue", "forward", ROWLESS), ["core:C-tt", "fact:F-tt-def"])
  && eq(keys("forward_cue", "core", CORE), ["core:C-tt"]), [keys("forward_cue", "forward", BOOKED), keys("forward_cue", "core", CORE)]);
check("`unitRefsOf`: an answer to the booked card schedules its fact row first, the core row after; a rowless card, a core recall and an unbooked card one row each",
  eq(unitRefsOf("forward_cue", BOOKED), [{ kind: "fact", id: "F-tt-def" }, { kind: "core", id: "C-tt" }]) && eq(unitRefsOf("reverse_cue", BOOKED), [{ kind: "fact", id: "F-tt-def" }, { kind: "core", id: "C-tt" }])
  && eq(unitRefsOf("forward_cue", ROWLESS), [{ kind: "core", id: "C-tt" }]) && eq(unitRefsOf("forward_cue", CORE), [{ kind: "core", id: "C-tt" }])
  && eq(unitRefsOf("forward_cue", PLAIN), [{ kind: "fact", id: "F-tt-def" }]), unitRefsOf("forward_cue", BOOKED));
check("…a closed item with cores and an integration item keep their rows: only a cue stands in",
  eq(unitRefsOf("single_choice", BOOKED), [{ kind: "fact", id: "F-tt-def" }]) && eq(unitRefsOf("integration", T({ cores: ["C-tt", "C-x"] })), [{ kind: "core", id: "C-tt" }, { kind: "core", id: "C-x" }]));
const A = (o: Partial<AttemptFacts> = {}): AttemptFacts => ({
  attemptId: "A1", day: 100, at: null, rundeId: "R1", family: "forward_cue", form: "forward", depth: null, outcome: "correct", pass: null, recall: null, masteryShown: null,
  confidence: "sure", guessFlag: false, gaveUp: false, context: "spaced", mock: false, grader: "micro", closed: false, sessionCorrect: 1, audit: "none", void: false, errorRoute: null,
  partnerId: null, ...o,
});
check("`memoryEvent`: a cue's answer on the core row is a core review (form core) — on its fact row it keeps its own form; a deep answer on the core is unchanged",
  memoryEvent(A(), "core", null).form === "core" && memoryEvent(A({ family: "reverse_cue", form: "reverse" }), "core", null).form === "core"
  && memoryEvent(A(), "fact", null).form === "forward" && memoryEvent(A({ family: "reverse_cue", form: "reverse" }), "fact", null).form === "reverse"
  && memoryEvent(A({ family: "deep", form: "explain", recall: 2, pass: true }), "core", null).form === memoryEvent(A({ family: "deep", form: "explain", recall: 2, pass: true }), "fact", null).form);
const core: MemoryState = { ...newState("core", "T1"), phase: "review", stability: 12, reps: 3, lastReviewDay: 90, lastForm: "deep", ladderDay: 100 };
check("…so the core row's last form after the card's answer is `core`, which the depth dial reads as the core's quick turn (`coreDueQuickLast`)",
  decideMemory(core, memoryEvent(A(), "core", null), 0.9, P.memory).next.lastForm === "core");

// §2 the selector
console.log("P9h2 §2 — the selector serves a core unit's card standing in after its core recall, with no need");
const I = (id: string, family: BankItem["family"], form: string | null, o: Partial<BankItem> = {}): BankItem => ({
  id, family, status: "live", holdout: false, depth: null, form, exposures: 0, lastServedDay: null, targetId: "F-tt-def", ...o,
});
const STAND_IN = I("I-41", "forward_cue", "forward", { standIn: true }), CORE_ITEM = I("I-core", "forward_cue", "core", { targetId: "C-tt" });
const unit = (kind: SelectUnit["kind"], o: Partial<SelectUnit> = {}): SelectUnit => ({ kind, id: kind === "core" ? "C-tt" : "F-tt-def", conceptId: "C-tt", lastFamily: null, weakMembers: [],
  hypercorrection: false, productionSuccesses: 1, unsuitableForms: [], deepRejections: 0, ...o });
const quick = (form: Extract<FormRequest, { kind: "quick" }>["form"]): FormRequest => ({ kind: "quick", form });
check("a core unit without a live core recall serves the card standing in — no need attached; with neither, the core's need as before",
  eq(selectItemForUnit(unit("core"), quick("core"), [STAND_IN]), { itemId: "I-41" }) && eq(selectItemForUnit(unit("core"), quick("core"), []), { need: { kind: "quick", factIds: [], coreIds: ["C-tt"] } }));
check("…a returning core recall comes first; a retired card serves no more",
  eq(selectItemForUnit(unit("core"), quick("core"), [STAND_IN, CORE_ITEM]), { itemId: "I-core" })
  && eq(selectItemForUnit(unit("core"), quick("core"), [{ ...STAND_IN, status: "retired" }]), { need: { kind: "quick", factIds: [], coreIds: ["C-tt"] } }));
check("…in a closed or discrimination turn the card only after the core recall (no closed item): never as a „reverse“ pair ahead of it",
  eq(selectItemForUnit(unit("core"), quick("closed"), [STAND_IN]), { itemId: "I-41" }) && eq(selectItemForUnit(unit("core"), quick("discrimination"), [{ ...STAND_IN, family: "reverse_cue", form: "reverse" }, CORE_ITEM]), { itemId: "I-core" }));
const deep: FormRequest = { kind: "deep", depth: 2, forms: ["explain"], partnerId: null, nonPromoting: false, examFormat: false };
check("…a deep slot rejected twice is filled by the core recall, else by the card standing in (K-R8); rejected once, the deep need",
  eq(selectItemForUnit(unit("core", { deepRejections: 2 }), deep, [STAND_IN, CORE_ITEM]), { itemId: "I-core" }) && eq(selectItemForUnit(unit("core", { deepRejections: 2 }), deep, [STAND_IN]), { itemId: "I-41" })
  && "need" in selectItemForUnit(unit("core", { deepRejections: 1 }), deep, [STAND_IN]) && !("itemId" in selectItemForUnit(unit("core", { deepRejections: 1 }), deep, [STAND_IN])));
check("a fact unit serves the same card as its forward cue (its bank never marks it)",
  eq(selectItemForUnit(unit("fact"), quick("forward"), [{ ...STAND_IN, standIn: undefined }]), { itemId: "I-41" }));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptitems checks passed (P9h2)");
