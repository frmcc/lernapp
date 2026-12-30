// @suite conceptitems
// Konzept-Lernen team engine — „Fall zum Ankreuzen“ (owner, 2026-11-24): a ticked case twin selected, answered and shown; pure.
/*
 * No database, no model call; statistics fixtures (root rule 12). The derivation: tests/test-concept-case-twin.ts; the plan
 * and one full path on a real database: tests/test-concept-case-ticks.ts. Pinned here, on the draft `caseTwinOf` writes:
 *   §1 `concept-item-select.ts › caseTwinFor` and the `case` request — and that no other request serves a twin;
 *   §2 the answer: graded by code like a tapped choice, ONE closed event of the core, no requeue, nothing a fact is assumed for;
 *   §3 the views: a choice, no concept name, the code-rendered question in both languages, a result with the PDF's words only.
 */
// SECTIONS (grep "^// §"):
//   §1 the selector · §2 the answer · §3 the views
import type { ConceptAttempt } from "@prisma/client";
import { gradeAnswer } from "../src/lib/concepts/concept-attempt-grade";
import { boundFactIds, verdictView, type ViewData } from "../src/lib/concepts/concept-attempt-verdicts";
import { caseTwinOf, type CaseConcept, type CaseSource, type CaseWorld } from "../src/lib/concepts/concept-case-twin";
import { caseTwinFor, selectItemForUnit, DEEP_REST_STUDY_DAYS, type BankItem, type FormRequest, type SelectUnit } from "../src/lib/concepts/concept-item-select";
import type { ItemSecret } from "../src/lib/concepts/concept-item-types";
import { CASE_QUESTION, letterOf, optionOrder, serveItemView } from "../src/lib/concepts/concept-item-views";
import { keyFactIds, unitKeysOf, type ItemDraft, type ItemRow } from "../src/lib/concepts/concept-items-store";
import { FAMILY_LABEL, familyLabelOf, reportThanks } from "../src/lib/concepts/concept-labels";
import { decideMemory, type MemoryState } from "../src/lib/concepts/concept-memory";
import { isClosedFamily, memoryEvent, standInCoresOf, targetsOf, unitRefsOf, type AttemptFacts } from "../src/lib/concepts/concept-memory-events";
import { MOCK_FORMAT_FAMILIES } from "../src/lib/concepts/concept-mocks";
import { CONCEPT_POLICY as P } from "../src/lib/concepts/concept-policy";
import { REQUEUE_FAMILIES, nextMove } from "../src/lib/concepts/concept-session";
import type { AttemptRequest, SourceRef } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// the Kern „Standardfehler“ with three partner concepts and its live vignette: the twin `caseTwinOf` derives
const MOD = { semester: 3, subjectMain: "Statistik II" };
const concept = (id: string, name: string, kern = false): CaseConcept => ({ id, name, ...MOD, kern, lane: "team", mergedIntoId: null, buildState: "built" });
const TEXT = "Eine Forscherin misst in 40 gleich großen Gruppen jeweils die mittlere Reaktionszeit. Die 40 Gruppenmittel liegen eng beieinander, obwohl die einzelnen Zeiten stark schwanken. "
  + "Welche Kenngröße beschreibt, wie genau ein Gruppenmittel den wahren Wert trifft – und warum nicht die Standardabweichung?";
const SOURCE: CaseSource = {
  id: "i-deep", ...MOD, moduleCode: "M5", lectureId: "L1", conceptId: "c-se", family: "deep", form: "vignette", status: "live", holdout: false, legacyQuestionId: null, depth: 3, cardKind: "Definition", cardRev: 2, text: TEXT,
  secret: { family: "deep", ruleOut: null, elements: [
    { id: "E1", text: "die Streuung der Gruppenmittel um den wahren Wert", factIds: ["f-def", "f-n"], core: true, kind: "fact" },
    { id: "E2", text: "Zuordnung: Standardfehler", factIds: ["f-assign", "f-def"], core: true, kind: "assign" },
    { id: "E3", text: "sie beschreibt die einzelnen Messwerte", factIds: ["f-sd"], core: false, kind: "rule_out" },
  ] },
};
const WORLD: CaseWorld = {
  concepts: new Map([concept("c-se", "Standardfehler", true), concept("c-ci", "Konfidenzintervall"), concept("c-me", "Messfehler"), concept("c-n", "Stichprobenumfang")].map((c) => [c.id, c])),
  modules: new Set(["3|Statistik II"]), partners: new Map([["c-se", ["c-n", "c-me", "c-ci"]]]), confusions: new Map(),
};
const TWIN = caseTwinOf(SOURCE, WORLD);
if ("skip" in TWIN) throw new Error(`no twin: ${TWIN.skip}`);
const DRAFT: ItemDraft = TWIN.draft;
const SECRET = DRAFT.secret as Extract<ItemSecret, { family: "case_choice" }>;

// §1 the selector
console.log("§1 the `case` request");
const row = (d: ItemDraft, o: Partial<ItemRow> = {}): ItemRow => ({
  id: "i-case", userId: "u1", semester: d.semester, subjectMain: d.subjectMain, moduleCode: d.moduleCode, lectureId: d.lectureId, conceptId: d.conceptId, runId: null, family: d.family, lane: d.lane,
  depth: d.depth ?? null, form: d.form ?? null, operation: null, cardKind: d.cardKind ?? null, examFormat: d.examFormat ?? null, text: d.text, payload: "{}", secret: JSON.stringify(d.secret),
  targets: JSON.stringify(d.targets), cardRev: d.cardRev ?? null, gradingMode: "grounded", status: "live", holdout: false, lectureOnly: false, parentAttemptId: null, legacyQuestionId: null,
  exposures: 0, lastServedAt: null, expiresDay: null, rejectReason: null, dedupeKey: d.dedupeKey, version: 0, servedModel: null, authorRole: "code", ...o,
});
const ROW = row(DRAFT);
{
  const b = (id: string, family: BankItem["family"], o: Partial<BankItem> = {}): BankItem => ({ id, family, status: "live", holdout: false, depth: null, form: null, exposures: 0, lastServedDay: null, ...o });
  const core = b("i-core", "forward_cue", { form: "core", exposures: 4, lastServedDay: 110 }), deep = b("i-deep", "deep", { form: "vignette", depth: 3, exposures: 1, lastServedDay: 90 });
  const twin = (o: Partial<BankItem> = {}) => b("i-case", "case_choice", { form: "case", depth: 3, examFormat: "sc", ...o });
  const unit: SelectUnit = { kind: "core", id: "c-se", conceptId: "c-se", lastFamily: "forward_cue", weakMembers: [], hypercorrection: false, productionSuccesses: 3, unsuitableForms: [], deepRejections: 0, cardKind: "Definition", deepReviews: 2 };
  const CASE: FormRequest = { kind: "quick", form: "case" }, TODAY = 120;
  const pick = (bank: BankItem[], req: FormRequest = CASE, u: Partial<SelectUnit> = {}, o: Parameters<typeof selectItemForUnit>[3] = { today: TODAY }) => selectItemForUnit({ ...unit, ...u }, req, bank, o);
  check("the case request serves the twin, with no need", eq(pick([core, deep, twin()]), { itemId: "i-case" }) && unitKeysOf(ROW).join() === "core:c-se");
  check("a twin rests like a deep item: served again only after DEEP_REST_STUDY_DAYS study days", DEEP_REST_STUDY_DAYS === 7 &&
    eq(pick([core, twin({ lastServedDay: TODAY - 6 })]), { itemId: "i-core" }) && eq(pick([core, twin({ lastServedDay: TODAY - 7 })]), { itemId: "i-case" }) &&
    eq(pick([core, twin({ lastServedDay: TODAY - 20 })], CASE, {}, { today: TODAY, studyDaysSince: () => 6 }), { itemId: "i-core" }));
  check("never a held-out or retired twin, a hypercorrection's turn or an unproduced core's: the core's production form, and no need",
    [pick([core, twin({ holdout: true })]), pick([core, twin({ status: "retired" })]), pick([core, twin({ status: "stale" })]), pick([core, twin()], CASE, { hypercorrection: true }),
      pick([core, twin()], CASE, { productionSuccesses: 0 })].every((s) => eq(s, { itemId: "i-core" })));
  check("nothing servable at all → the core's quick need (never a closed need for a fact)", eq(pick([deep]), { need: { kind: "quick", factIds: [], coreIds: ["c-se"] } }));
  check("of two twins the fewest-exposed", eq(pick([twin({ id: "i-b", exposures: 2 }), twin({ id: "i-a", exposures: 1 })]), { itemId: "i-a" }) &&
    caseTwinFor(unit, [twin({ status: "retired" })], { today: TODAY }) === null && caseTwinFor(unit, [twin()])?.id === "i-case");
  const maintenance: FormRequest = { kind: "deep", depth: 3, forms: ["vignette"], partnerId: null, nonPromoting: true, examFormat: false };
  check("no other request serves a twin: a core recall, a closed or discrimination turn, a deep refresh, a deep slot rejected twice, a deep need",
    eq(pick([twin(), core, deep], { kind: "quick", form: "core" }), { itemId: "i-core" }) && eq(pick([twin(), core, deep], { kind: "quick", form: "closed" }), { itemId: "i-core" }) &&
    eq(pick([twin(), core, deep], { kind: "quick", form: "discrimination" }), { itemId: "i-core" }) && eq(pick([twin(), core, deep], maintenance), { itemId: "i-deep" }) &&
    eq(pick([twin(), core], maintenance, { deepRejections: 2 }), { itemId: "i-core" }) && "need" in pick([twin()], maintenance) && !("itemId" in pick([twin()], maintenance)));
}

// §2 the answer
console.log("§2 graded by code, one closed event of the core");
{
  const order = optionOrder(ROW.id, 1, 4), letter = (i: number) => letterOf(i, order) as string;
  const req = (o: Partial<AttemptRequest>): AttemptRequest => ({ itemId: ROW.id, clientAttemptId: "a1", confidence: null, guessed: false, dontKnow: false, answerMs: 9000, ...o });
  const grade = (o: Partial<AttemptRequest>) => gradeAnswer(ROW, SECRET, req(o), { lexicon: null, exp: 1, chainLast: false });
  const right = grade({ choice: letter(0) }), wrong = grade({ choice: letter(2) }), none = grade({ dontKnow: true, choice: letter(0) });
  check("his letter through the serve order: the concept's option is right, a partner's wrong — code's, at once, no task",
    eq([right.status, right.grader, right.verdict, right.gaveUp, right.task], ["graded", "code", "correct", false, null]) && eq([wrong.status, wrong.grader, wrong.verdict, wrong.task], ["graded", "code", "wrong", null]) &&
    eq(right.payload, { order }) && eq(right.codeResult, { verdict: "correct", chosen: 0, keyIndex: 0, mutation: null, whyWrong: null }));
  check("„Weiß ich nicht“ is wrong without a call", eq([none.status, none.grader, none.verdict, none.gaveUp, none.task], ["graded", "code", "wrong", true, null]));
  const t = targetsOf(ROW.targets);
  check("ONE memory unit, the core; no fact's bank, no key fact, no stand-in; a closed family",
    eq(unitRefsOf("case_choice", t), [{ kind: "core", id: "c-se" }]) && eq(unitKeysOf(ROW), ["core:c-se"]) && eq(keyFactIds(SECRET, ROW), []) && eq(standInCoresOf(ROW), []) && isClosedFamily("case_choice"));
  const f = (o: Partial<AttemptFacts>): AttemptFacts => ({ attemptId: "a1", day: 200, at: null, rundeId: "r1", family: "case_choice", form: "case", depth: 3, outcome: "correct", pass: null, recall: null, masteryShown: null,
    confidence: null, guessFlag: false, gaveUp: false, context: "refresh", mock: false, grader: "code", closed: true, sessionCorrect: 0, audit: "none", void: false, errorRoute: null, partnerId: null, ...o });
  const ev = memoryEvent(f({}), "core", null);
  check("its event on the core: closed, code's, form `closed` (so the next turn is a typed core recall), correct by the tap",
    eq([ev.closed, ev.source, ev.form, ev.correct, ev.context, ev.confidence], [true, "code_closed", "closed", true, "refresh", "sure"]) && !memoryEvent(f({ outcome: "wrong" }), "core", null).correct &&
    !memoryEvent(f({ gaveUp: true }), "core", null).correct);
  const state: MemoryState = { kind: "core", tier: "T1", phase: "review", stability: 20, reps: 4, lapses: 0, lastReviewDay: 180, lastConfidence: "sure", lastForm: "core", lastCorrect: true, ladderDay: 200, sweepOnly: false, ruleVersion: 1 };
  const grown = decideMemory(state, ev, 0.9, P.memory), typed = decideMemory(state, { ...ev, closed: false, source: "deep", form: "deep" }, 0.9, P.memory), miss = decideMemory(state, memoryEvent(f({ outcome: "wrong" }), "core", null), 0.9, P.memory);
  check("a right tick grows the core by memory.closedCap at most (20 → 26, a typed answer → 50); a wrong one lapses it",
    P.memory.closedCap === 1.3 && grown.outcome === "grow" && grown.next.stability === 26 && grown.next.lastForm === "closed" && typed.next.stability === 50 &&
    miss.outcome === "lapse" && miss.next.phase === "relearn" && miss.gapDays === 1);
  const move = (outcome: "correct" | "wrong") => nextMove({ family: "case_choice", mode: "study", outcome, closed: true, need: 1, have: 0, requeues: 0, attemptCount: 3 });
  check("no requeue inside the Runde, right or wrong (the same options again would give it away)", !REQUEUE_FAMILIES.has("case_choice") && eq(move("wrong"), { kind: "none" }) && eq(move("correct"), { kind: "none" }));
  check("no mock format is asked as a ticked case (a mock's single choice hangs on a fact)", Object.values(MOCK_FORMAT_FAMILIES).every((fs) => !fs.includes("case_choice")));
}

// §3 the views
console.log("§3 served as a choice without the concept's name; a result with the PDF's words only");
{
  const lecture = { id: "L1", no: 4, title: "Standardfehler und Konfidenzintervall", moduleCode: "M5", subjectMain: "Statistik II" };
  const view = (language: "german" | "english", exposures = 1) => serveItemView(ROW, { language, mode: "study", lecture, conceptName: "Standardfehler", exposures, intake: false, criterion: null, examFormat: true, refresh: true, estSeconds: 30 });
  const de = view("german"), en = view("english");
  check("a choice code grades, with the guess flag; four lettered options, the stored names in the serve order",
    eq([de.family, de.answerMode, de.gradedBy, de.confidenceMode, de.examFormat], ["case_choice", "choice", "code", "guess_flag", true]) && eq(de.options?.map((o) => o.key), ["A", "B", "C", "D"]) &&
    eq(de.options?.map((o) => o.text), optionOrder(ROW.id, 1, 4).map((i) => SECRET.options[i].text)) && eq(view("german").options, de.options));
  check("the header never names the concept nor its lecture (as a deep item from depth 3): the module only", de.headerConcept === null && de.headerLecture === "" && de.moduleName === "Statistik II");
  check("the text: the source vignette, then code's question — German and English", de.text === `${TEXT}\n\nNur ankreuzen, ohne Begründung: Welches Konzept beschreibt das am besten?` &&
    en.text === `${TEXT}\n\n${CASE_QUESTION.english}` && CASE_QUESTION.english === "Just tick, no reasons needed: which concept does this describe best?" && !de.text.includes("Standardfehler"));
  check("its label in both languages, never the depth's", FAMILY_LABEL.case_choice.de === "Fall zum Ankreuzen" && FAMILY_LABEL.case_choice.en === "Case to tick" &&
    familyLabelOf({ family: "case_choice", depth: 3 }, true) === "Fall zum Ankreuzen");
  check("a reported twin's thanks never promise a re-check (code retires it); any other item's still do",
    reportThanks(true, true) === "Danke — die Frage zählt nicht und kommt nicht wieder." && reportThanks(false, true) === "Thanks — the question doesn't count and won't come back." &&
    reportThanks(true, false) === "Danke — die Frage zählt nicht und wird geprüft." && reportThanks(false, false) === "Thanks — the question doesn't count and will be checked.");
  const src = (id: string, page: number): [string, SourceRef] => [id, { lectureId: "L1", lectureNo: 4, lectureTitle: lecture.title, moduleCode: "M5", sourceId: "s1", page, anchor: `Folie ${page}: ${id}`, anchorKind: "text" }];
  const d: ViewData = { language: "german", today: 200, items: new Map([[ROW.id, ROW]]), sources: new Map([src("f-assign", 12), src("f-def", 12), src("f-n", 13), src("f-sd", 9)]), concepts: new Map(), follow: new Map(), runden: new Map(), tasks: [] };
  const attempt = (o: Partial<ConceptAttempt>) => ({ id: "a1", status: "graded", grader: "code", verdict: "correct", gaveUp: false, revealedAt: null, codeResult: null, answerText: "", ...o }) as ConceptAttempt;
  const v = verdictView(attempt({}), ROW, SECRET, d), w = verdictView(attempt({ verdict: "wrong" }), ROW, SECRET, d), g = verdictView(attempt({ verdict: "wrong", gaveUp: true }), ROW, SECRET, d);
  check("the result quotes its bound facts' slides in order — the assign fact first, never the rule-out's", eq(boundFactIds(SECRET, ROW), ["f-assign", "f-def", "f-n"]) &&
    eq(v?.sources.map((s) => s.anchor), ["Folie 12: f-assign", "Folie 12: f-def", "Folie 13: f-n"]));
  check("…the verdict and the right option, nothing else: no model text, no statement key, no „Ich meinte das“",
    eq(Object.keys(v ?? {}).sort(), ["overridable", "result", "rightOption", "sources"]) && v?.result === "correct" && v.rightOption === "Standardfehler" && v.overridable === false &&
    w?.result === "wrong" && w.rightOption === "Standardfehler" && g?.result === "dont_know" && g.rightOption === "Standardfehler");
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nall case-serve checks passed");
