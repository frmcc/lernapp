// @suite conceptitems
// SECTIONS (grep "^// §"): §1 deep text · §2 check 1 · §3 checks 2–8 · §4 checks 10, 13 · §5 check 14 · §6 drafts · §7 check 9 ·
//   §8 candidates · §9 checks 11, 12 · §10 selector · §11 authoring chunkers · §12 key terms and element sense (P8b)
//   (P9b's item cases: tests/test-concept-item-words.ts)
/**
 * Konzept-Lernen team engine — authoring checks, mutations, the selector and the authoring chunkers
 * (book §5.3.1–§5.3.5, §4.4, D62, D65–D67), statistics fixtures only. Pins `concept-item-checks.ts`
 * (`checkDeepText` = `concept-questions.ts › rejectQuestion` on the ladder's fixtures, D67; checks
 * 1–8, 10, 13, 14), `concept-item-terms.ts` (P8b, P9b), `concept-mutations.ts` (9, 11, 12, the candidates, BASIS_ALLOWED),
 * `concept-item-select.ts › selectItemForUnit` and `concept-item-dag.ts`. No model, no database.
 */
import { NEAR_DUPLICATE, NEAR_DUPLICATE_RELAXED, rejectQuestion, trigramJaccard } from "../src/lib/quiz/concept-questions";
import { trigramSimilarity } from "../src/lib/concepts/concept-normalize";
import type { ItemElement, LexiconTerm, MutationCandidate } from "../src/lib/concepts/concept-item-types";
import type { Depth, DepthForm } from "../src/lib/concepts/concept-item-contract";
import {
  CHAIN_STEPS, DEEP_DUPLICATE, DEEP_DUPLICATE_RELAXED, PER_SLIDE, WORD_CAPS, checkChainText, checkDeepText, checkModelText, copiedRun,
  cueContradictions, deepDuplicateThreshold, elementIssues, factText, factTokensOf, lengthIssue, modelLine, namesByDepth, operationAndForm, pageIssues,
  setCueIssues, sourcePointer, type CheckFact, type ItemIssue,
} from "../src/lib/concepts/concept-item-checks";
import { answerLeaks, valueLeaks } from "../src/lib/concepts/concept-item-cues";
import {
  DIRECTION_KEY_WORDS, KEY_TERM_WORDS, keyTermIssues, keyTermKind, type KeyTermContext,
} from "../src/lib/concepts/concept-item-terms";
import { elementSenseIssues } from "../src/lib/concepts/concept-item-elements";
import { ELEMENT_MIN_WORDS, elementWords, isExampleText, isScopeText, qualifierParts } from "../src/lib/concepts/concept-item-words";
import {
  CANDIDATES_MAX, basisAllowed, candidatesFor, carriesValue, closedIssues, screenAcceptForms, singleChoiceAllowed, statementIssues, type MutationFact,
} from "../src/lib/concepts/concept-mutations";
import { checkClosedDraft, checkCueDraft, checkDeepDraft, checkStatementDraft, type DeepDraftCheck } from "../src/lib/concepts/concept-item-drafts";
import { selectItemForUnit, type BankItem, type FormRequest, type QuickFormRequest, type SelectUnit } from "../src/lib/concepts/concept-item-select";
import {
  CHECK_LIMITS, QUICK_FACTS_PER_CALL, checkModeOf, keyRecheckTasks, planCheckTasks, planClosedTasks, planDepthTasks, planHoldoutTasks, planQuickChunks,
  planRelearnTask, quickTasks, relearnWant, type DepthWork, type QuickFact,
} from "../src/lib/concepts/concept-item-dag";
import { groupClosureViolations } from "../src/lib/concepts/concept-team-dag";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const codes = (xs: readonly ItemIssue[]) => [...new Set(xs.map((x) => x.code))].sort();
const details = (xs: readonly ItemIssue[]) => xs.map((x) => x.detail);
const has = (xs: readonly ItemIssue[], code: ItemIssue["code"]) => xs.some((x) => x.code === code);

/** A fact (MutationFact = CheckFact + concept, set, persons). */
const F = (id: string, o: Partial<MutationFact> = {}): MutationFact => ({
  id, conceptId: "C-se", type: "definition", subject: "-", relation: "ist", value: "-", qualifier: "-", direction: "none", system: null,
  keySlot: "subject", anchor: "", teachable: true, ...o,
});
const SE = F("F-se", { subject: "Standardfehler", value: "die Standardabweichung der Stichprobenverteilung", anchor: "Der Standardfehler ist die Standardabweichung der Stichprobenverteilung des Mittelwerts." });
const SE_DIR = F("F-dir", { type: "direction", subject: "Der Standardfehler", relation: "sinkt", value: "mit wachsendem Stichprobenumfang", direction: "down", keySlot: "value", anchor: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang." });
const CORR = F("F-corr", { type: "result", subject: "Die Lernzeit", relation: "korreliert positiv mit", value: "der Klausurpunktzahl", qualifier: "meist", direction: "up", keySlot: "value", anchor: "Die Lernzeit korreliert meist positiv mit der Klausurpunktzahl." });
const RELI = F("F-rel", { type: "number", subject: "Die Retest-Reliabilität", relation: "beträgt", value: "r = .91", keySlot: "value", anchor: "Retest-Reliabilität: r = .91" });
const MEDIAN = F("F-md", { subject: "Der Median", value: "nicht anfällig für Ausreißer", keySlot: "value" });
const el = (id: string, factIds: string[], core = true, kind: ItemElement["kind"] = "fact", text = "…"): ItemElement => ({ id, text, factIds, core, kind });
const E1 = el("E1", ["F-se"]);
const E2 = el("E2", ["F-dir"], false);

// §1 v2's deep-text rules (D67)
console.log("deep text = rejectQuestion");
const good = "Explain in your own words what the variance of a data set measures and why the deviations are squared.";
const prevQ = "Explain in your own words why the sample variance divides by n minus one instead of n when it is used to estimate the spread of a population from a small random sample.";
const nearQ = prevQ.replace("a small random sample", "one small random survey");
const texts = [good, "Which of these is the variance?\nA) the mean\nB) the spread\nC) the median", "Compute the variance of the values 2, 4 and ____ given a mean of 4.",
  "Too short?", "Statement A) and statement B) below describe two data sets.\nA) values close to their mean\nB) values far from their mean\nWhich one has the larger variance, and why?",
  "x".repeat(901), "x".repeat(900), "Fill in [ ... ] for the standard error of the mean in this sample.", nearQ, prevQ.replace("Explain", "Describe"), `   ${"y".repeat(39)}   `];
const diffs = texts.flatMap((t) => [NEAR_DUPLICATE, NEAR_DUPLICATE_RELAXED].filter((th) => checkDeepText(t, [prevQ, good], th) !== rejectQuestion(t, [prevQ, good], th)).map((th) => [t.slice(0, 20), th]));
check("checkDeepText returns rejectQuestion's reason on every ladder fixture, strict and relaxed", !diffs.length, diffs);
check("the reasons (options, blank, short, long, duplicate; two labelled statements pass)",
  eq(texts.slice(1, 7).map((t) => checkDeepText(t, [])?.split(" (")[0] ?? null), ["answer options", "fill-in-the-blank", "too short", null, "too long", null]) &&
  checkDeepText(nearQ, [prevQ]) === "near-duplicate of an earlier question" && checkDeepText(nearQ, [prevQ], DEEP_DUPLICATE_RELAXED) === null);
check("thresholds are the ladder's; relaxed after 2 failed authorings", DEEP_DUPLICATE === NEAR_DUPLICATE && DEEP_DUPLICATE_RELAXED === NEAR_DUPLICATE_RELAXED &&
  deepDuplicateThreshold(1) === 0.6 && deepDuplicateThreshold(2) === 0.8);
check("trigramSimilarity = trigramJaccard on the fixtures", texts.every((t) => trigramSimilarity(t, prevQ) === trigramJaccard(t, prevQ) && trigramSimilarity(good, t) === trigramJaccard(good, t)));

// §2 check 1: the answer is not in the cue
console.log("check 1 — answer not in cue");
const leaks = (text: string, key = "Standardfehler") => answerLeaks(text, [key]);
check("the key as a phrase, inflected or inside a compound leaks",
  [leaks("Wie groß ist der Standardfehler?"), leaks("Wovon hängt die Größe des Standardfehlers ab?"), leaks("Was misst die Standardfehlerschätzung?")].every((l) => l.length === 1));
check("a cut stem of a ≥ 7-char key word leaks („Stichproben“ → Stichprobenverteilung)", eq(leaks("Wie heißt die Verteilung vieler Stichproben-Mittelwerte?", "Stichprobenverteilung"), ["stichp…"]));
check("no leak: a word sharing only 6 chars (Standardabweichung/Standardfehler), a minimal pair (Kovarianz/Varianz)",
  !leaks("Welches Maß ist die Standardabweichung der Mittelwerte?").length && !leaks("Wie heißt die Kovarianz einer Variablen mit sich selbst?", "Varianz").length);
check("a key number leaks in any spelling (0,91 = .91); a short key only as a phrase",
  eq(leaks("Ist r = 0,91 hoch?", "r = .91"), ["r = 0.91"]) && eq(leaks("Liegt die Reliabilität bei 0,91?", "r = .91"), ["0.91"]) && leaks("Welcher Wert ist der Modus?", "Modus").length === 1 &&
  !leaks("Nenne den Moduswert.", "Modus").length);
check("forward: value and qualifier words stay out; the subject and named words are free",
  !valueLeaks("Standardfehler – was beschreibt er? Ein Satz.", [SE]).length && eq(valueLeaks("Ist der Standardfehler die Streuung der Stichprobenverteilung?", [SE]), ["stichprobenverteilung"]) &&
  eq(valueLeaks("Wie ändert sich der Standardfehler mit wachsendem Stichprobenumfang?", [SE_DIR], ["Stichprobenumfang"]), ["wachsendem"]) &&
  eq(valueLeaks("Wie hängen Lernzeit und Punktzahl meist zusammen?", [CORR]), ["meist"]));

// §3 checks 2–8
console.log("checks 2–8");
const concept = { forms: ["Standardfehler", "SE"] };
const partners = [{ id: "C-sd", forms: ["Standardabweichung"] }, { id: "C-ki", forms: ["Konfidenzintervall"] }];
const names2 = (text: string, depth: number, ruleOut: string | null = "C-sd") => details(namesByDepth(text, depth, concept, partners, ruleOut));
check("depth ≤ 2 may name concept and partner", !names2("Grenze den Standardfehler von der Standardabweichung ab.", 2, null).length);
check("depth 3: the concept (or its inflection) never; a partner only as the rule-out target",
  eq(names2("Warum ist hier der Standardfehler gemeint?", 3), ["concept:standardfehler"]) && names2("Welche Größe schrumpft hier — des Standardfehlers wegen?", 3, null).length === 1 &&
  !names2("Welches Maß ist gemeint — und warum nicht die Standardabweichung?", 3).length &&
  eq(names2("Welches Maß ist gemeint — und warum nicht das Konfidenzintervall?", 3), ["partner:konfidenzintervall"]));
check("depth 4: no partner, the rule-out target neither", names2("Warum nicht die Standardabweichung?", 4).length === 1);
const facets = new Set(["design", "result"]);
const oaf = (depth: Depth, form: DepthForm, operation: string | null, kind: "Theory" | "Construct" | "Study", fs: ReadonlySet<string> = facets, o = {}) =>
  operationAndForm({ depth, form, operation }, kind, fs, o);
check("operation ∈ DEPTH_OPERATIONS[depth]; a missing one fails", !oaf(1, "explain", "explanation", "Theory").length &&
  eq(codes(oaf(1, "explain", "transfer", "Theory")), ["operation_depth"]) && eq(codes(oaf(2, "contrast", null, "Theory")), ["operation_depth"]));
check("form fits KIND and facets: operationalise needs a Construct with measured_by, design_logic a design fact",
  has(oaf(2, "operationalise", "application", "Theory"), "form_kind") && has(oaf(2, "operationalise", "application", "Construct"), "form_kind") &&
  !oaf(2, "operationalise", "application", "Construct", new Set(["measured_by"])).length && !oaf(2, "design_logic", "application", "Study").length &&
  has(oaf(2, "design_logic", "application", "Study", new Set()), "form_kind"));
check("route forms only on a route; a form code did not ask for fails; a chain needs depth ≥ 2",
  has(oaf(2, "worked_contrast", "application", "Theory"), "form_kind") && !oaf(2, "worked_contrast", "application", "Theory", facets, { route: true }).length &&
  eq(details(oaf(2, "contrast", "comparison", "Theory", facets, { requested: ["explain"] })), ["contrast not requested"]) && details(oaf(1, "chain", "recall", "Study")).includes("chain@1"));
const known = new Set(["F-se", "F-dir", "F-corr"]);
const els = (xs: ItemElement[], o: Partial<Parameters<typeof elementIssues>[1]> = {}) => elementIssues(xs, { known, depth: 2, ...o });
check("elements: 2–4 cite known facts with one core fact element", !els([E1, E2]).length);
check("an unknown or missing fact id, a reasoning element below depth 3, too few or many, no core",
  eq(codes(els([el("E1", ["F-x"]), el("E2", [], false)])), ["element_cites"]) && eq(codes(els([E1, el("E2", ["F-dir"], false, "reasoning")])), ["element_kind"]) &&
  !els([E1, el("E2", ["F-dir"], false, "reasoning")], { depth: 3 }).length && eq(codes(els([E1])), ["element_count"]) &&
  eq(codes(els(["E1", "E2", "E3", "E4", "E5"].map((id) => el(id, ["F-se"])))), ["element_count"]) && eq(codes(els([{ ...E1, core: false }, E2])), ["element_core"]));
const assign = (text: string) => el("E3", ["F-se"], true, "assign", text);
const vig = { depth: 3, assignNeeded: true, conceptForms: concept.forms };
check("a vignette has exactly one assign element naming the concept; none elsewhere; legacy exempt",
  !els([E1, E2, assign("assign: Standardfehler")], vig).length && has(els([E1, E2], vig), "assign") && has(els([E1, assign("assign: Streuung")], vig), "assign") &&
  has(els([E1, assign("assign: Standardfehler")]), "assign") && !els([el("E1", [], true, "legacy")], { legacy: true }).length);
const ruleOutLine = el("R", ["F-corr"], false, "rule_out");
check("check 4 (C05): an element id twice in one list is an issue", eq(details(els([E1, { ...E2, id: "E1" }]).filter((i) => i.code === "element_id")), ["E1 twice"]) &&
  !els([E1, E2]).some((i) => i.code === "element_id"));
check("RULE_OUT: exactly one rule-out line, never counted as an element",
  !els([E1, E2, ruleOutLine], { depth: 3, ruleOut: true }).length && has(els([E1, E2], { depth: 3, ruleOut: true }), "rule_out") && has(els([E1, E2, ruleOutLine], { depth: 3 }), "rule_out"));
const names = new Set(["pearson", "fisher", "spearman"]);
const page = "Pearson (1896): Retest-Reliabilität r = 0,91 bei n = 120";
check("check 5: numbers and name-lexicon names stand on the cited pages (.91 = 0,91); none without pages",
  !pageIssues("Nach Pearson (1896) ist r = .91 bei 120 Personen.", { pages: [page], names }).length &&
  eq(details(pageIssues("Bei n = 50 zeigte Fisher r = .91.", { pages: [page], names })), ["50", "fisher"]) && !pageIssues("Bei n = 50 zeigte Fisher r = .91.", { pages: [], names }).length);
check("a scenario may invent numbers, never an absent name", eq(details(pageIssues("Eine Forscherin misst bei 37 Personen r = .42 wie Spearman.", { pages: [page], names, scenario: true })), ["spearman"]));
const big = F("F-big", { type: "criterion", subject: "Großer Effekt", relation: "ab", value: "d = 0,8", keySlot: "value" });
const crit = (xs: ItemElement[], text: string) => pageIssues(text, { pages: [page], names, scenario: true, clinical: { criterionFacts: [big], elements: xs } });
check("K-R6: a criterion number (equal to the criterion's, or before a duration) stands in an element citing the criterion fact",
  !crit([el("E1", ["F-big"], true, "fact", "d = 0,8 gilt als groß")], "Eine Studie findet d = 0,8. Wie ist das einzuordnen?").length &&
  eq(codes(crit([E1], "Eine Studie findet d = 0,8. Wie ist das einzuordnen?")), ["criterion_uncited"]) &&
  eq(details(crit([el("E1", ["F-big"], true, "fact", "d = 0,8")], "Nach 6 Wochen findet eine Studie d = 0,8.")), ["6"]));
check("check 6: source pointers (plurals, English) — never inside a longer word",
  details(sourcePointer("Was zeigt die Tabelle?"))[0] === "Tabelle" && ["Laut den Folien …", "On the slides …", "die Vorlesungen"].every((t) => sourcePointer(t).length === 1) &&
  !sourcePointer("Wie ist die Kovarianz tabellarisch darzustellen? Folienserie").length);
check("check 7: word caps (reverse 25, set 30, deep 60, vignette 80, chain step 45, statement 30)",
  eq([WORD_CAPS.reverse, WORD_CAPS.forward, WORD_CAPS.set, WORD_CAPS.deep, WORD_CAPS.vignette, WORD_CAPS.chainStep, WORD_CAPS.statement], [25, 25, 30, 60, 80, 45, 30]) &&
  !lengthIssue(Array(25).fill("Wert").join(" "), 25, "reverse").length && eq(details(lengthIssue(Array(26).fill("Wert").join(" "), 25, "reverse")), ["reverse: 26 > 25 words"]));
check("check 8: a run of 5 normalised words from the anchor fails, 4 pass",
  eq(details(copiedRun("Warum IST die Standardabweichung der Stichprobenverteilung wichtig?", [SE.anchor])), ["ist die standardabweichung der stichprobenverteilung"]) &&
  !copiedRun("Warum die Standardabweichung der Stichprobenverteilung?", [SE.anchor]).length);

// §4 checks 10, 13
console.log("checks 10, 13");
const levels = ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"];
const set = (ordered: boolean, complete = true) => ({ count: 4, ordered, complete, members: levels.map((label) => ({ label })) });
const sc10 = (text: string, ordered = false) => codes(setCueIssues(text, set(ordered)));
check("a set cue: the right count, „Reihenfolge“ exactly when ordered", !sc10("Nenne die vier Skalenniveaus in der richtigen Reihenfolge.", true).length &&
  !sc10("Nenne die 4 Skalenniveaus.").length && !setCueIssues("Nenne Skalenniveaus.", set(false, false)).length);
check("wrong or missing count, order missing or extra, member values asked, a member named",
  eq(sc10("Nenne die drei Skalenniveaus."), ["set_count"]) && eq(sc10("Nenne die Skalenniveaus in der Reihenfolge."), ["set_count", "set_order"]) &&
  eq(sc10("Nenne die vier Skalenniveaus.", true), ["set_order"]) && eq(sc10("Nenne die vier Skalenniveaus und beschreibe sie."), ["set_values"]) &&
  eq(sc10("Nenne die vier Skalenniveaus, beginnend mit der Nominalskala."), ["answer_in_cue"]));
check("K-B2: a member's value never asked (its number in the cue fails)",
  has(setCueIssues("Nenne die vier Stufen ab 30 %.", { count: 4, ordered: false, complete: true, members: [{ label: "A", value: "30 %" }, { label: "B" }, { label: "C" }, { label: "D" }] }), "set_values"));
const cc = (text: string, fact: CheckFact) => details(cueContradictions(text, [fact]));
check("check 13: a cue may omit its fact", !cc("Was geschieht mit dem Standardfehler?", SE_DIR).length && !cc("Wovon hängt die Klausurpunktzahl ab?", CORR).length &&
  !cc("Welches Lagemaß ist robust?", MEDIAN).length);
check("…never flip its direction, claim a cause for a correlation or an arrow, drop a negation, swap a contrast morpheme",
  cc("Warum steigt der Standardfehler mit wachsendem Stichprobenumfang?", SE_DIR).includes("F-dir: direction up≠down") &&
  eq(cc("Warum führt Lernzeit zu höheren Punktzahlen?", CORR), ["F-corr: causal"]) &&
  eq(cc("Was verursacht die Punktzahl?", F("F-arrow", { subject: "Lernzeit", relation: "→", value: "Punktzahl", keySlot: "value" })), ["F-arrow: causal"]) &&
  eq(cc("Welches Lagemaß ist anfällig für Ausreißer?", MEDIAN), ["F-md: negation dropped"]) &&
  eq(cc("Wann prüft man zweiseitig?", F("F-t", { subject: "Ein gerichteter Test", relation: "prüft", value: "einseitig", keySlot: "value" })), ["F-t: zweiseitig/einseitig"]));
const SIG = F("F-sig", { type: "criterion", subject: "Ein Ergebnis", relation: "gilt als signifikant bei", value: "p < .05", keySlot: "value", anchor: "Ein Ergebnis gilt als signifikant bei p < .05." });
check("C02: a comparison sign is a claim — a cue may not flip it (mirrored forms and other operands are fine)",
  eq(cc("Ein Ergebnis mit p > .05 – wie wird es bezeichnet?", SIG), ["F-sig: p > 0.05"]) && !cc("Ein Ergebnis mit p < .05 – wie wird es bezeichnet?", SIG).length &&
  !cc("Ein Ergebnis mit .05 > p – wie wird es bezeichnet?", SIG).length && !cc("Bei n > 30: Wie heißt ein Ergebnis mit kleinem p?", SIG).length);

// §5 check 14: model text
console.log("check 14 — model text");
const seTokens = factTokensOf([SE]);
const mt = (text: string, tokens = seTokens, extra: string[] = [], o = {}) => checkModelText(text, tokens, extra, o);
check("a model line in the cited facts' words (inflected, free and contrast connectives) passes", mt("Standardfehler bezeichnet die Standardabweichungen der Stichprobenverteilung, während …").ok);
check("a stray word or number fails and is named; a fact's number in any spelling passes",
  eq(mt("Der Standardfehler ist die Wurzel der Varianz.").stray, ["wurzel", "varianz"]) && eq(mt("Die Retest-Reliabilität beträgt 0,95.", factTokensOf([RELI])).stray, ["0.95"]) &&
  mt("Die Retest-Reliabilität beträgt 0,91.", factTokensOf([RELI])).ok);
check("a negation only when allowed or when a cited fact negates; extra words (a WHY's candidate value) pass",
  eq(mt("Der Standardfehler ist nicht die Standardabweichung.").stray, ["nicht"]) && mt("Der Standardfehler ist nicht die Standardabweichung.", seTokens, [], { negation: true }).ok &&
  mt("Der Median ist nicht anfällig.", factTokensOf([MEDIAN])).ok && mt("Der Standardfehler ist die Varianz.", seTokens, ["Varianz"]).ok);
check("an element meaning that fails is replaced by its cited facts' text", eq(modelLine("element", "Streuung der Rohwerte", [SE]), { text: factText(SE), replaced: true }) &&
  eq(modelLine("element", "die Standardabweichung der Stichprobenverteilung", [SE]), { text: "die Standardabweichung der Stichprobenverteilung", replaced: false }));
check("WHY → „Laut Folie: {fact}“ (EN variant), CORRECTION → the true fact, NOTE → dropped",
  modelLine("why", "Weil Varianz quadriert.", [SE]).text === `Laut Folie: ${factText(SE)}` && PER_SLIDE.german === "Laut Folie: " &&
  modelLine("why", "Because variance squares.", [SE], { language: "english" }).text === `According to the slide: ${factText(SE)}` &&
  modelLine("why", "‚Varianz‘ ist nicht der Standardfehler.", [SE], { extra: ["Varianz"] }).replaced === false &&
  eq(modelLine("correction", "Er misst die Streuung der Rohwerte.", [], { truth: [SE] }), { text: factText(SE), replaced: true }) &&
  eq(modelLine("note", "Denk an die Wurzel aus n.", [SE]), { text: null, replaced: true }));

// §6 drafts
console.log("drafts");
const reverse = (text: string) => checkCueDraft({ form: "reverse", text, facts: [SE], keyForms: ["Standardfehler", "SE"], pages: [SE.anchor], names });
check("a clean reverse cue passes; one naming the key, pointing to a slide, too long fails",
  !reverse("Wie heißt die Streuung der Mittelwerte über viele gleich große Stichproben hinweg?").length &&
  eq(codes(reverse("Was zeigt Folie 3 über den Standardfehler?")), ["answer_in_cue", "number_off_page", "source_pointer"]) && has(reverse(`${Array(30).fill("Streuung").join(" ")}?`), "too_long"));
check("a set cue is checked against its set (count 4 as a digit allowed)", !checkCueDraft({ form: "set", text: "Nenne die 4 Skalenniveaus in der Reihenfolge.", facts: [], set: set(true), pages: [], names }).length &&
  has(checkCueDraft({ form: "set", text: "Nenne die Skalenniveaus.", facts: [], pages: [], names }), "set_count"));
const facts = new Map<string, CheckFact>([SE, SE_DIR, CORR, RELI].map((f) => [f.id, f]));
const deep = (o: Partial<DeepDraftCheck>) => checkDeepDraft({
  depth: 2, form: "contrast", operation: "comparison", kind: "Construct", facets: new Set(), ruleOutId: null, concept, partners, facts, previous: [], pages: [SE.anchor, SE_DIR.anchor], names,
  text: "Worin unterscheidet sich der Standardfehler von der Standardabweichung, und woran erkennst du das?", elements: [{ ...E1, text: "misst die Streuung der Mittelwerte" }, E2], ...o,
});
const vignette = { depth: 3 as const, form: "vignette" as const, operation: "vignette" };
check("a clean depth-2 contrast passes", !deep({}).length, deep({}));
check("depth 3 naming the concept, a core element restated in the stem, a vignette without its assign element fail",
  has(deep({ ...vignette, text: "Eine Forscherin zieht viele Stichproben. Welche Größe beschreibt der Standardfehler hier?" }), "name_by_depth") &&
  has(deep({ elements: [{ ...E1, text: "Worin unterscheidet sich der Standardfehler von der Standardabweichung" }, E2] }), "answer_in_cue") &&
  has(deep({ ...vignette, text: "Eine Forscherin zieht viele gleich große Stichproben und vergleicht deren Mittelwerte. Welche Größe beschreibt sie?" }), "assign"));
const steps = [
  { text: "Standardfehler-Studie: Welche Frage stellt sie, und wie ist sie angelegt?", elements: [E1] },
  { text: "Was zeigt ihr Ergebnis, mit Richtung?", elements: [E2] },
  { text: "Wie ist das zu deuten — und warum nicht als Standardabweichung?", elements: [el("E3", ["F-corr"], false)] },
];
const chain = (o: Partial<DeepDraftCheck>) => deep({ depth: 3, form: "chain", operation: "integration", kind: "Study", steps, text: "", ruleOutId: "C-sd", ...o });
const long = (n: number) => `Schritt ${n}: ${"Welche Stichprobe wurde gezogen, und wie wurde der Umfang begründet? ".repeat(5).trim()}`;
const tooLongStep = `${long(2)} ${"x".repeat(600)}`;
check("C12: a chain's deep text is checked per step — three long steps pass, one step over 900 chars fails; only the first needs 40 chars",
  !has(chain({ steps: steps.map((st, i) => ({ ...st, text: long(i + 1) })) }), "deep_text") && steps.map((_, i) => long(i + 1)).join("\n").length > 900 &&
  eq(details(chain({ steps: [steps[0], { ...steps[1], text: tooLongStep }, steps[2]] }).filter((i) => i.code === "deep_text")), [`step 2: too long (${tooLongStep.length} > 900 chars)`]) &&
  eq(checkChainText([steps[1].text, steps[0].text], []), ["step 1: too short (37 < 40 chars)"]) && !checkChainText(steps.map((st) => st.text), []).length);
check("SPEC-06: a chain has 2–4 steps", CHAIN_STEPS.min === 2 && CHAIN_STEPS.max === 4 &&
  eq(details(chain({ steps: steps.slice(0, 1) }).filter((i) => i.code === "form_kind")), ["chain steps 1 ∉ [2, 4]"]) &&
  eq(details(chain({ steps: [...steps, ...steps.slice(0, 2)] }).filter((i) => i.code === "form_kind")), ["chain steps 5 ∉ [2, 4]"]) &&
  !chain({ steps: steps.slice(0, 2) }).some((i) => i.code === "form_kind"));
check("SPEC-04/05: check 13 runs at every depth outside a scenario — a depth-3 finding stated as a cause, a chain step flipping its direction",
  eq(details(deep({ depth: 3, form: "interpret_finding", operation: "application", kind: "Study", facets: new Set(["result"]),
    text: "In einer Studie gilt: Mehr Lernzeit führt zu höheren Klausurpunktzahlen. Was folgt daraus für die Planung einer Prüfungsvorbereitung?",
    elements: [el("E1", ["F-corr"]), el("E2", ["F-dir"], false)] }).filter((i) => i.code === "cue_contradicts")), ["F-corr: causal"]) &&
  has(chain({ steps: [steps[0], { ...steps[1], text: "Das Ergebnis: Der Standardfehler steigt mit wachsendem Stichprobenumfang. Was zeigt das?" }, steps[2]] }), "cue_contradicts") &&
  !deep({ ...vignette, text: "Eine Forscherin sieht: Mehr Lernzeit führt zu höheren Punktzahlen. Welcher Befund liegt hier vor, und warum nicht ein anderer?",
    elements: [el("E1", ["F-corr"]), el("E2", ["F-dir"], false), { ...el("E3", ["F-se"], true, "assign"), text: "Standardfehler" }] }).some((i) => i.code === "cue_contradicts"));
check("a chain names its study; its partners still follow the depth; no core element fails",
  !chain({}).length && eq(details(chain({ ruleOutId: null })), ["partner:standardabweichung"]) && has(chain({ depth: 4, operation: "critique" }), "name_by_depth") &&
  has(chain({ steps: steps.map((s) => ({ ...s, elements: s.elements.map((e) => ({ ...e, core: false })) })) }), "element_core"));

// §7 check 9: the ACCEPT screen
console.log("check 9 — ACCEPT screen");
const term = (id: string, label: string, forms: string[] = []): LexiconTerm => ({ id, ownerKind: "concept", ownerId: id, label, forms, slotType: "term" });
const LEX = { moduleCode: "stat", terms: [term("sd", "Standardabweichung"), term("se", "Standardfehler", ["SE"]), term("var", "Varianz"), term("med", "Median", ["Zentralwert"]), term("mod", "Modus"), term("mw", "Mittelwert")] };
const NONE = { moduleCode: "stat", terms: [] };
const dropped = (s: ReturnType<typeof screenAcceptForms>) => s.dropped.map((d) => [d.form, d.reason, d.termId]);
const screen = screenAcceptForms({ label: "Median", own: new Set(["med"]) }, ["Median", "Zentralwert", "50. Perzentil", "Modus", "Mittelwert"].map((form, i) => ({ form, origin: i ? "page" as const : "key" as const })), LEX);
check("the key, its own term's forms and new forms stay; another term's form goes, naming it",
  eq(screen.kept.map((k) => k.form), ["Median", "Zentralwert", "50. Perzentil"]) && eq(dropped(screen), [["Modus", "other_term", "mod"], ["Mittelwert", "other_term", "mw"]]) && !screen.homonym);
check("a typo of another term goes (gradeTerm); a seed confusable of another term or of the key too",
  eq(dropped(screenAcceptForms({ label: "Standardabweichung", own: new Set(["sd"]) }, [{ form: "Standardfehlr", origin: "page" }, { form: "Kovarianz", origin: "verified_equiv" }], LEX)),
    [["Standardfehlr", "other_term", "se"], ["Kovarianz", "confusable", "var"]]) &&
  eq(dropped(screenAcceptForms({ label: "Varianz", own: new Set() }, [{ form: "Kovarianz", origin: "page" }], NONE)), [["Kovarianz", "confusable", null]]));
check("a contrast-morpheme form goes (einseitig/zweiseitig); a key another node carries is a homonym",
  eq(dropped(screenAcceptForms({ label: "einseitiger Test", own: new Set() }, [{ form: "zweiseitiger Test", origin: "page" }], NONE)), [["zweiseitiger Test", "contrast", null]]) &&
  screenAcceptForms({ label: "Varianz", own: new Set(["x"]) }, [], LEX).homonym?.id === "var");
check("the grader is injectable (a form any term would accept goes)", screenAcceptForms({ label: "Median", own: new Set(["med"]) }, [{ form: "Lagemaß", origin: "page" }], LEX, () => true).dropped[0]?.reason === "other_term");

// §8 mutation candidates
console.log("candidates");
const cf = (fact: MutationFact, ctx: Partial<Parameters<typeof candidatesFor>[1]> = {}, format: "sc" | "statement" = "sc") => candidatesFor(fact, { siblings: [], ...ctx }, format);
const ids = (cs: readonly MutationCandidate[]) => cs.map((c) => `${c.kind}:${c.value}`);
const scale = levels.map((subject, i) => F(`M${i + 1}`, { type: "sequence", subject, relation: "-", setId: "S", pos: i + 1 }));
check("set_neighbour: the adjacent members of an ordered set; none on an unordered one",
  eq(ids(cf(scale[1], { set: { ordered: true, members: scale } })), ["set_neighbour:Nominalskala", "set_neighbour:Intervallskala"]) && !cf(scale[1], { set: { ordered: false, members: scale } }).length);
const defs = [SE, F("F-sd", { subject: "Standardabweichung", value: "die Wurzel der Varianz" }), F("F-var", { subject: "Varianz", value: "die mittlere quadrierte Abweichung" }),
  F("F-sd2", { subject: "Standardabweichung", value: "ein Streuungsmaß" }), F("F-mr", { type: "property", subject: "Median", value: "robust", keySlot: "value" }),
  F("F-sw", { subject: "Spannweite", value: "Maximum minus Minimum", teachable: false }), F("F-zw", { subject: "Zentralwert", value: "der mittlere Wert" }), F("F-ki", { subject: "Konfidenzintervall", value: "ein Bereich" })];
const sib = cf(SE, { siblings: defs, lexicon: { moduleCode: "stat", terms: [term("se", "Standardfehler", ["SE", "Zentralwert"])] } });
check("sibling_value: a teachable sibling's key of the same type and slot, each value once, capped at 3 for single choice",
  eq(ids(sib), ["sibling_value:Standardabweichung", "sibling_value:Varianz", "sibling_value:Konfidenzintervall"]) && CANDIDATES_MAX.sc === 3 && CANDIDATES_MAX.statement === 4 &&
  eq(sib[0].factIds, ["F-sd", "F-se"]) && new Set(sib.map((c) => c.id)).size === sib.length && cf(SE, { siblings: defs }, "statement").length === 4);
check("never the key's own forms or its lexicon synonyms", !ids(cf(SE, { siblings: defs, keyForms: ["Varianz"] })).includes("sibling_value:Varianz") && !ids(sib).includes("sibling_value:Zentralwert"));
const pearson = F("F-p", { type: "attribution", subject: "Pearson", relation: "entwickelte", value: "den Korrelationskoeffizienten", anchor: "Pearson (1896) entwickelte den Korrelationskoeffizienten", persons: { required: ["Pearson"], optional: [] } });
const authors = [F("A2", { type: "attribution", subject: "Spearman", relation: "entwickelte", value: "die Rangkorrelation" }), F("A3", { type: "attribution", subject: "Pearson & Filon", relation: "zeigten", value: "den Standardfehler von r" }),
  F("A4", { type: "attribution", subject: "Fisher", relation: "entwickelte", value: "die z-Transformation" })];
check("author_swap: an author of another fact, never a co-author, no sibling_value; in a single choice only when the author is the key",
  eq(ids(cf(pearson, { siblings: authors, authors })), ["author_swap:Spearman", "author_swap:Fisher"]) && !cf({ ...pearson, keySlot: "value" }, { authors }).length &&
  cf({ ...pearson, keySlot: "value" }, { authors }, "statement").length === 2);
const num = (value: string) => F("F-n", { type: "number", subject: "Erklärte Varianz", relation: "beträgt", value, keySlot: "value" });
check("number_other: another number of the key's kind on the pages, in the key's spelling; no sibling values",
  eq(ids(cf(RELI, { siblings: defs, pages: ["Retest r = .91; Paralleltest r = ,78; Split-Half r = 0,85; n = 120"] })), ["number_other:r = .78", "number_other:r = .85"]) &&
  eq(ids(cf(num("36 %"), { pages: ["36 % erklärt, 12,5 % Messfehler"] })), ["number_other:12,5 %"]) && eq(ids(cf(num("36 %"), { pages: ["36 % erklärt, 64 % Fehler"] })), ["number_other:64 %"]));
check("number_shift only without number_other: ×0.75 / ×1.25 at the key's precision, a coefficient ≤ 1, a percentage ≤ 100",
  eq(ids(cf(RELI, { pages: ["r = .91 bei n = 120"] })), ["number_shift:r = .68"]) && eq(ids(cf(num("36 %"))), ["number_shift:27 %", "number_shift:45 %"]) &&
  eq(ids(cf(num("90 %"))), ["number_shift:68 %"]));
check("a year moves to another year of the pages, never ±1 or ×1.25", !cf(num("1896"), { pages: ["1896"] }).length && eq(ids(cf(num("1896"), { pages: ["1896 und 1904"] })), ["number_other:1904"]));
const sign = F("F-sign", { type: "property", subject: "Die Korrelation von Lernzeit und Punktzahl", value: "positiv", keySlot: "value" });
check("direction_flip from ANTONYMS; in a single choice only when the key holds the word; not when the qualifier states a direction",
  eq(ids(cf(SE_DIR, {}, "statement")), ["direction_flip:steigt"]) && !cf(SE_DIR).length && eq(ids(cf(sign)), ["direction_flip:negativ"]) &&
  !cf({ ...SE_DIR, qualifier: "ab n = 100 nur noch geringer" }, {}, "statement").some((c) => c.kind === "direction_flip"));
const design = [F("F-ds", { type: "design", subject: "Die Studie", value: "eine korrelative Querschnittstudie" })];
check("qualifier_drop and causal_upgrade for statements only; the upgrade needs a correlational design",
  eq(ids(cf(CORR, { designFacts: design }, "statement")), ["direction_flip:negativ", "qualifier_drop:Die Lernzeit korreliert positiv mit der Klausurpunktzahl", "causal_upgrade:führt zu"]) &&
  !cf(CORR, { designFacts: design }).length && !ids(cf(CORR, {}, "statement")).some((x) => x.startsWith("causal_upgrade")));
check("K-R10: fewer than 2 candidates → no single choice", !singleChoiceAllowed(cf(sign)) && singleChoiceAllowed(sib));
const two = sib.slice(0, 2);
const twoIds = two.map((c) => c.id);
check("BASIS_ALLOWED: after two true only candidates, after two false only true, without candidates only true",
  eq(basisAllowed(["false", "true", "true"], two), { true: false, candidateIds: twoIds }) && eq(basisAllowed(["false", "false"], two), { true: true, candidateIds: [] }) &&
  eq(basisAllowed(["true"], two), { true: true, candidateIds: twoIds }) && eq(basisAllowed(["true", "true"], []), { true: true, candidateIds: [] }));

// §9 checks 11, 12
console.log("checks 11, 12");
const opt = (c: MutationCandidate, text = c.value) => ({ candidateId: c.id, text });
const cl = { stem: "Wie heißt die Streuung der Mittelwerte vieler Stichproben?", key: "Standardfehler", distractors: [opt(sib[0]), opt(sib[2])] };
const cctx = { keyValue: "Standardfehler", candidates: sib, anchor: SE.anchor };
const ci = (o: Partial<typeof cl>, ctx = cctx) => closedIssues({ ...cl, ...o }, ctx);
check("a clean single choice passes (3 options within ×0.6–1.6 of the median length)", !ci({}).length, ci({}));
check("options: an unknown source, a distractor without its value or with the key, a duplicate, a key option without the key",
  eq(codes(ci({ distractors: [{ candidateId: "K9", text: "Median" }, opt(sib[0], "Standardfehler der Varianz")] })), ["closed_length", "closed_option", "closed_source"]) &&
  eq(codes(ci({ distractors: [opt(sib[0]), opt(sib[0])] })), ["closed_option"]) && eq(codes(ci({ key: "Streuungsmaß" })), ["closed_key"]));
check("3 or 4 options from ≥ 2 candidates; no „keine der genannten“, no double negation, no length outlier",
  eq(codes(ci({ distractors: [opt(sib[0])] })), ["closed_count"]) && has(ci({}, { ...cctx, candidates: sib.slice(0, 1) }), "closed_count") &&
  has(ci({ distractors: [opt(sib[0]), opt(sib[1], "keine der genannten")] }), "closed_all_none") && has(ci({ stem: "Was ist nicht kein Streuungsmaß?" }), "closed_negation") &&
  eq(codes(ci({ distractors: [...cl.distractors, opt(sib[1])] })), ["closed_length"]));
check("absolutes only when the anchor has them", eq(codes(ci({ stem: "Was ist immer die Streuung der Mittelwerte?" })), ["absolute"]) &&
  !ci({ stem: "Was ist immer die Streuung der Mittelwerte?" }, { ...cctx, anchor: "immer" }).length);
const kc = (id: string, value: string): MutationCandidate => ({ id, kind: "sibling_value", value, factIds: [], why: "" });
check("C11: a compound holding the key is a legitimate distractor (the key option's own check still covers compounds); the key itself is not",
  carriesValue("Partialkorrelation", "Korrelation") && !ci({ key: "Korrelation", distractors: [opt(kc("p1", "Partialkorrelation")), opt(kc("p2", "Kovarianz"))] },
    { keyValue: "Korrelation", candidates: [kc("p1", "Partialkorrelation"), kc("p2", "Kovarianz")], anchor: "" }).some((i) => i.detail.includes("carries the key")) &&
  ci({ key: "Korrelation", distractors: [opt(kc("p1", "Partialkorrelation"), "die Korrelation"), opt(kc("p2", "Kovarianz"))] },
    { keyValue: "Korrelation", candidates: [kc("p1", "Partialkorrelation"), kc("p2", "Kovarianz")], anchor: "" }).some((i) => i.detail === "p1: carries the key"));
const pc = [kc("q1", "p > .05"), kc("q2", "p < .01")];
check("C02: the key option carries the key's comparison sign; a flipped sign is a distractor, not the key",
  !carriesValue("p > .05", "p < .05") && !carriesValue("p = .05", "p < .05") && carriesValue("bei p < .05", "p < .05") &&
  !ci({ stem: "Ab wann gilt ein Ergebnis als signifikant?", key: "p < .05", distractors: [opt(pc[0]), opt(pc[1])] }, { keyValue: "p < .05", candidates: pc, anchor: "" }).length &&
  has(ci({ stem: "Ab wann gilt ein Ergebnis als signifikant?", key: "p > .05", distractors: [opt(pc[1]), opt(pc[1], "p < .01 ")] }, { keyValue: "p < .05", candidates: pc, anchor: "" }), "closed_key"));
const closed = (stem: string, fact: CheckFact = SE, variant?: boolean) => checkClosedDraft({ ...cl, stem, fact, candidates: sib, pages: [SE.anchor], names, variant });
check("checkClosedDraft: the key in the stem leaks; „laut Vorlesung“ only for a fact with a system or variant (§7.10), never another pointer",
  has(closed("Ist der Standardfehler ein Streuungsmaß?"), "answer_in_cue") && has(closed("Wie heißt laut Vorlesung die Streuung der Mittelwerte?"), "source_pointer") &&
  !closed("Wie heißt laut Vorlesung die Streuung der Mittelwerte?", { ...SE, system: "lecture" }).length && !closed("Wie heißt laut der Vorlesung die Streuung der Mittelwerte?", SE, true).length &&
  has(closed("Wie heißt laut Folie die Streuung der Mittelwerte?", SE, true), "source_pointer"));
check("SPEC-12: check 1 on a single-choice stem covers the key's ACCEPT forms",
  !has(closed("Was misst der SE der Mittelwerte?"), "answer_in_cue") &&
  has(checkClosedDraft({ ...cl, stem: "Was misst der SE der Mittelwerte?", fact: SE, candidates: sib, pages: [SE.anchor], names, keyForms: ["SE"] }), "answer_in_cue"));
const flip = cf(SE_DIR, {}, "statement")[0];
const [, drop, upgrade] = cf(CORR, { designFacts: design }, "statement");
const st = (text: string, fact: CheckFact, basis: "true" | MutationCandidate = "true") => statementIssues(text, fact, basis);
check("a true statement keeps every subject/relation/value/qualifier word and the negation (reordered, inflected, same class)",
  !st("Mit wachsendem Stichprobenumfang sinkt der Standardfehler.", SE_DIR).length && !st("Mit wachsendem Stichprobenumfang wird der Standardfehler kleiner.", SE_DIR).length &&
  eq(details(st("Mit größerem Stichprobenumfang sinkt der Standardfehler.", SE_DIR)), ["wachsendem"]) &&
  eq(details(st("Die Lernzeit korreliert positiv mit der Klausurpunktzahl.", CORR)), ["meist"]) && eq(details(st("Der Median ist anfällig für Ausreißer.", MEDIAN)), ["¬"]));
check("a mutated one carries its value and not the original; a drop loses the qualifier; an upgrade claims a cause",
  !st("Mit wachsendem Stichprobenumfang steigt der Standardfehler.", SE_DIR, flip).length && has(st("Mit wachsendem Stichprobenumfang sinkt und steigt der Standardfehler.", SE_DIR, flip), "statement_mutation") &&
  !st("Die Lernzeit korreliert positiv mit der Klausurpunktzahl.", CORR, drop).length && has(st("Die Lernzeit korreliert meist positiv mit der Klausurpunktzahl.", CORR, drop), "statement_mutation") &&
  !st("Mehr Lernzeit führt meist zu höheren Klausurpunktzahlen.", CORR, upgrade).length && has(st("Lernzeit hängt meist mit der Punktzahl zusammen.", CORR, upgrade), "statement_mutation"));
check("C02: a true statement keeps its fact's comparison sign („p > .05“ and „p = .05“ fail, „.05 > p“ passes)",
  eq(details(st("Ein Ergebnis gilt als signifikant bei p > .05.", SIG)), ["p < 0.05, p > 0.05"]) && eq(details(st("Ein Ergebnis gilt als signifikant bei p = .05.", SIG)), ["p < 0.05"]) &&
  !st("Ein Ergebnis gilt als signifikant bei p < .05.", SIG).length && !st("Ein Ergebnis gilt als signifikant bei .05 > p.", SIG).length);
check("statement drafts: a mutated value may stand off the page, a true statement's stray number not; absolutes need the anchor",
  !checkStatementDraft({ text: "Die Retest-Reliabilität beträgt r = .68.", fact: RELI, basis: cf(RELI)[0], pages: [RELI.anchor], names }).length &&
  has(checkStatementDraft({ text: "Bei 40 Personen beträgt die Retest-Reliabilität r = .91.", fact: RELI, basis: "true", pages: [RELI.anchor], names }), "number_off_page") &&
  has(st("Mit wachsendem Stichprobenumfang sinkt der Standardfehler immer.", SE_DIR), "absolute"));

// §10 selector
console.log("selector");
const U = (o: Partial<SelectUnit> = {}): SelectUnit => ({ kind: "fact", id: "F-se", conceptId: "C-se", lastFamily: null, weakMembers: [], hypercorrection: false, productionSuccesses: 1, unsuitableForms: [], deepRejections: 0, ...o });
const I = (id: string, family: BankItem["family"], o: Partial<BankItem> = {}): BankItem => ({ id, family, status: "live", holdout: false, depth: null, form: null, exposures: 0, lastServedDay: null, ...o });
const pick = (u: Partial<SelectUnit>, req: QuickFormRequest | FormRequest, bank: readonly BankItem[], o = {}) =>
  selectItemForUnit(U(u), typeof req === "string" ? { kind: "quick", form: req } : req, bank, o);
const bank = [I("rv1", "reverse_cue", { exposures: 2 }), I("rv2", "reverse_cue", { exposures: 1, lastServedDay: 40 }), I("rv3", "reverse_cue", { exposures: 1 }), I("fw1", "forward_cue", { form: "forward" }),
  I("sc1", "single_choice"), I("st1", "statement"), I("core1", "forward_cue", { form: "core" })];
const unservable = ["verifying", "reported", "suspended", "stale", "retired"].map((s, i) => I(`x${i}`, "reverse_cue", { status: s as BankItem["status"] }));
check("only live, non-holdout items; nothing servable → the quick need", eq(pick({}, "reverse", [...unservable, I("h", "reverse_cue", { holdout: true })]), { need: { kind: "quick", factIds: ["F-se"] } }));
check("fewest exposures, then never/longest unseen, then id", eq(pick({}, "reverse", bank), { itemId: "rv3" }));
check("an unsuitable production form gives way to the other (K-R8)", eq(pick({ unsuitableForms: ["reverse"] }, "reverse", bank), { itemId: "fw1" }));
check("K-B9: closed and statements only after the first production success; a hypercorrection serves production",
  eq(pick({ productionSuccesses: 0 }, "closed", bank), { itemId: "rv3" }) && eq(pick({ hypercorrection: true }, "statement", bank), { itemId: "rv3" }) &&
  eq(pick({}, "closed", bank), { itemId: "sc1" }) && eq(pick({}, "statement", bank), { itemId: "st1" }));
check("a single choice never twice in a row, nor when „sc“ is unsuitable (production, nothing queued)",
  eq(pick({ lastFamily: "single_choice" }, "closed", bank), { itemId: "rv3" }) && eq(pick({ unsuitableForms: ["sc"] }, "closed", bank), { itemId: "rv3" }));
check("a missing closed item falls back to production and queues the closed need",
  eq(pick({}, "closed", bank.filter((i) => i.family !== "single_choice")), { itemId: "rv3", need: { kind: "closed", factId: "F-se", format: "sc" } }) &&
  eq(pick({}, "statement", bank.filter((i) => i.family !== "statement")), { itemId: "rv3", need: { kind: "closed", factId: "F-se", format: "statement" } }));
check("discrimination: the reverse cue, else a single choice", eq(pick({}, "discrimination", bank), { itemId: "rv3" }) && eq(pick({ unsuitableForms: ["reverse"] }, "discrimination", bank), { itemId: "sc1" }));
const setBank = [I("set1", "set_recall"), I("m2", "reverse_cue", { targetId: "M2" })];
const setPick = (successes: number, lastFamily: SelectUnit["lastFamily"], weak: string[], b = setBank) =>
  pick({ kind: "set", id: "S", productionSuccesses: successes, lastFamily, weakMembers: weak }, "set", b);
check("sets: whole set until 2 successes, then a weak member's reverse cue, then the whole set again",
  eq(setPick(1, "set_recall", ["M2"]), { itemId: "set1" }) && eq(setPick(2, "set_recall", ["M2"]), { itemId: "m2" }) && eq(setPick(3, "reverse_cue", ["M2"]), { itemId: "set1" }) &&
  eq(setPick(2, "set_recall", ["M3"]), { itemId: "set1", need: { kind: "quick", factIds: ["M3"] } }) && eq(setPick(0, null, [], []), { need: { kind: "quick", factIds: [], setIds: ["S"] } }));
check("a core unit serves its core recall, else needs it", eq(pick({ kind: "core", id: "C-se" }, "core", bank), { itemId: "core1" }) &&
  eq(pick({ kind: "core", id: "C-se" }, "core", []), { need: { kind: "quick", factIds: [], coreIds: ["C-se"] } }));
const dq = (depth: Depth, forms: DepthForm[] = []): FormRequest => ({ kind: "deep", depth, forms, partnerId: "C-sd", nonPromoting: false, examFormat: false });
const deepNeed = (depth: Depth, form: DepthForm) => ({ kind: "deep", conceptId: "C-se", depth, form, partnerId: "C-sd", examFormat: false });
const dBank = [I("d1", "deep", { depth: 2, form: "contrast", exposures: 1 }), I("d2", "deep", { depth: 2, form: "contrast", lastServedDay: 97 }), I("d3", "deep", { depth: 3, form: "vignette" }),
  I("ch", "chain", { depth: 3, form: "chain" }), I("dl", "deep", { depth: 3, form: "design_logic" }), I("core1", "forward_cue", { form: "core" }), I("rl", "statement", { form: "relearn" })];
check("deep: the requested depth and forms, not served in the last 7 study days (the calendar's count when given)",
  eq(pick({}, dq(2, ["contrast"]), dBank, { today: 100 }), { itemId: "d1" }) && eq(pick({}, dq(2, ["contrast"]), dBank, { today: 100, studyDaysSince: () => 7 }), { itemId: "d2" }) &&
  eq(pick({}, dq(2, ["contrast"]), dBank), { itemId: "d2" }));
check("none fits → the deep need with the first form, partner and exam format", eq(pick({}, dq(4, ["contrast"]), dBank), { need: deepNeed(4, "contrast") }));
check("Study from depth 2: every third deep review a chain (else the item plus a chain need)",
  eq(pick({ cardKind: "Study", deepReviews: 2 }, dq(3, ["design_logic"]), dBank), { itemId: "ch" }) && eq(pick({ cardKind: "Study", deepReviews: 1 }, dq(3, ["design_logic"]), dBank), { itemId: "dl" }) &&
  eq(pick({ cardKind: "Study", deepReviews: 5 }, dq(2, ["contrast"]), dBank), { itemId: "d2", need: deepNeed(2, "chain") }) && eq(pick({ cardKind: "Theory", deepReviews: 2 }, dq(3, ["design_logic"]), dBank), { itemId: "dl" }));
const dqx = (depth: Depth, forms: DepthForm[]): FormRequest => ({ kind: "deep", depth, forms, partnerId: "C-sd", nonPromoting: false, examFormat: true });
const exBank = [...dBank, I("dx", "deep", { depth: 2, form: "contrast", exposures: 3, examFormat: "open_short" })];
check("C08: an exam-format request serves an exam-format item first; without one the practice item plus an exam-format need; a practice request never prefers one",
  eq(pick({}, dqx(2, ["contrast"]), exBank), { itemId: "dx" }) && eq(pick({}, dqx(2, ["contrast"]), dBank), { itemId: "d2", need: { ...deepNeed(2, "contrast"), examFormat: true } }) &&
  eq(pick({}, dq(2, ["contrast"]), exBank), { itemId: "d2" }) && eq(pick({}, dqx(4, ["contrast"]), dBank), { need: { ...deepNeed(4, "contrast"), examFormat: true } }));
check("K-R8: a Kern slot rejected twice is a core recall; a deep confident error its relearn statement",
  eq(pick({ deepRejections: 2 }, dq(4), dBank), { itemId: "core1" }) && "need" in pick({ deepRejections: 1 }, dq(4), dBank) && eq(pick({ hypercorrection: true }, dq(2, ["contrast"]), dBank), { itemId: "rl" }));
const pBank = [I("p1", "procedure", { form: "faded", lastServedDay: 90 }), I("p2", "procedure", { form: "faded", lastServedDay: 80 }), I("p3", "procedure", { form: "full" })];
const proc = (stage: "worked" | "faded", today?: number) => pick({ kind: "procedure", id: "P" }, { kind: "procedure", stage }, pBank, { today });
check("procedure: a sub-task unseen for ≥ resolveGapDays first, else the longest unseen; none at the stage → the nearest stage (P14 review SPEC14-02); none at all → need",
  eq(proc("faded", 100), { itemId: "p2" }) && eq(proc("faded", 95), { itemId: "p2" }) && eq(proc("worked"), { itemId: "p2" })
  && eq(pick({ kind: "procedure", id: "P" }, { kind: "procedure", stage: "worked" }, []), { need: { kind: "procedure", procedureId: "P", stage: "worked" } }));
check("integration: a live item, else the week's need", eq(pick({}, { kind: "integration" }, [I("in1", "integration")]), { itemId: "in1" }) &&
  eq(pick({}, { kind: "integration" }, []), { need: { kind: "integration", conceptId: "C-se" } }));

// §11 authoring chunkers
console.log("authoring chunkers");
const qf = (n: number): QuickFact[] => Array.from({ length: n }, (_, i) => ({ id: `F${String(i).padStart(2, "0")}`, conceptId: `C${i % 7}`, tier: i % 3 ? "T2" : "T1", sourceId: "src", page: 40 - i }));
const work = { lectureId: "L1", facts: [...qf(65), { id: "F-t3", conceptId: "C1", tier: "T3" as const, sourceId: "src", page: 1 }], sets: [{ id: "S-a", conceptId: "C1" }, { id: "S-late", conceptId: "C-late" }], studyIds: ["C2"], coreIds: ["C3"] };
const held = planQuickChunks(work, false);
const QF = QUICK_FACTS_PER_CALL, heldFacts = held.flatMap((c) => c.factIds);
const homeOf = (conceptId: string) => held.findIndex((c) => c.factIds.some((id) => `C${Number(id.slice(1)) % 7}` === conceptId));
check(`without flush only full chunks of ${QF}, T1 first then page order; sets, briefs and cores ride with their concept's first fact`,
  held.length === Math.floor(65 / QF) && held.every((c) => c.factIds.length === QF) && heldFacts.slice(0, 22).every((id) => Number(id.slice(1)) % 3 === 0) &&
  heldFacts[0] === "F63" && held[homeOf("C1")].setIds.includes("S-a") && held[homeOf("C2")].studyIds.includes("C2") && held[homeOf("C3")].coreIds.includes("C3") && !held.some((c) => c.setIds.includes("S-late")));
const flushed = planQuickChunks(work, true);
check("with flush the rest goes too (never a T3 fact), a lonely set in the last call; no facts → one call of sets alone",
  flushed.length === Math.ceil(65 / QF) && flushed[flushed.length - 1].factIds.length === 65 - QF * Math.floor(65 / QF) && flushed[flushed.length - 1].setIds.includes("S-late") && new Set(flushed.flatMap((c) => c.factIds)).size === 65 &&
  !flushed.some((c) => c.factIds.includes("F-t3")) &&
  eq(planQuickChunks({ ...work, facts: [] }, true), [{ lectureId: "L1", factIds: [], setIds: ["S-a", "S-late"], studyIds: ["C2"], coreIds: ["C3"] }]) && !planQuickChunks({ ...work, facts: [] }, false).length);
const qt = quickTasks(flushed);
check("quick tasks: key qa:<first>-<last>, the upload's first call class 1, the rest class 2 below it; night class 3",
  qt[0].key === `qa:${[...flushed[0].factIds, ...flushed[0].setIds, ...flushed[0].studyIds, ...flushed[0].coreIds].join("|").replace(/\|.*\|/, "|").replace("|", "-")}` && qt[0].priorityClass === 1 && qt[1].priorityClass === 2 && qt[0].priority! > qt[1].priority! &&
  qt.every((t) => t.role === "author_quick" && t.groupKey === "quick") && quickTasks(flushed, { night: true }).every((t) => t.priorityClass === 3) && quickTasks(flushed, { firstOrder: 1 })[0].priorityClass === 2);
check("check modes: reverse cues among candidates, single choice by options, everything else solved",
  checkModeOf("reverse_cue") === "candidates" && checkModeOf("single_choice") === "options" && (["forward_cue", "set_recall", "statement", "deep", "chain"] as const).every((f) => checkModeOf(f) === "solve"));
const many = (n: number, prefix: string, family: BankItem["family"]) => Array.from({ length: n }, (_, i) => ({ itemId: `${prefix}${i}`, family }));
const drafts = [...many(45, "r", "reverse_cue"), ...many(12, "d", "deep"), ...many(15, "f", "forward_cue"), ...many(16, "s", "single_choice")];
const author = { key: "qa:F00-C3", priorityClass: 1, priority: 80 };
const chk = planCheckTasks(author, drafts);
const byMode = (m: string) => chk.filter((t) => t.input.mode === m);
check(`item checks: ≤ ${CHECK_LIMITS.candidates} cues, ≤ ${CHECK_LIMITS.solve} solves with ≤ ${CHECK_LIMITS.solveDeep} deep, ≤ ${CHECK_LIMITS.options} options × two lenses`,
  eq(byMode("candidates").map((t) => t.input.itemIds.length), [40, 5]) && byMode("solve").every((t) => t.input.itemIds.length <= 20 && t.input.itemIds.filter((id) => id.startsWith("d")).length <= 8) &&
  byMode("solve").reduce((s, t) => s + t.input.itemIds.length, 0) === 27 && eq(byMode("options").map((t) => `${t.input.lens}:${t.input.itemIds.length}`), ["context:15", "world:15", "context:1", "world:1"]));
check("…after their author, at its class and 10 below its priority, keys unique, group closed; pro on escalation",
  chk.every((t) => eq(t.deps, [author.key]) && t.groupKey === "check" && t.priorityClass === 1 && t.priority === 70 && t.input.purpose === "draft") &&
  new Set(chk.map((t) => t.key)).size === chk.length && chk[0].key === "chk:qa:F00-C3:candidates:0" && planCheckTasks(author, drafts.slice(0, 1), { tier: "pro" })[0].tier === "pro" &&
  !groupClosureViolations([{ key: author.key }, ...chk.map((t) => ({ key: t.key, groupKey: t.groupKey, deps: t.deps, createdBy: author.key }))]).length);
const dw = (conceptId: string, o: Partial<DepthWork> = {}): DepthWork => ({ conceptId, depth: 2, forms: ["contrast"], purpose: "first", moduleCode: "stat", ...o });
const dWork = [...Array.from({ length: 10 }, (_, i) => dw(`K${i}`, i < 5 ? { depth: 3, forms: ["chain", "design_logic"] } : {})), dw("L1", { moduleCode: "mathe", legacy: true }), dw("K0", { moduleCode: "prob", partnerId: "K9" })];
const dt = planDepthTasks(dWork, "first");
check("depth calls: ≤ 8 slots, ≤ 3 that may be chains, one module and mode a call",
  dt.every((t) => t.input.slots.length <= 8 && t.input.slots.filter((s) => s.forms.includes("chain")).length <= 3) && dt.reduce((s, t) => s + t.input.slots.length, 0) === 12 &&
  eq(dt.map((t) => t.input.mode), ["grounded", "grounded", "legacy", "grounded"]));
check("…keys da:first:<first>-<last> at class 2, priority 40; the night's needs da:need:… at class 3; optional refs only when given",
  eq(dt.map((t) => t.key), ["da:first:K0@3-K2@3", "da:first:K3@3-K9@2", "da:first:L1@2", "da:first:K0@2"]) && dt.every((t) => t.priorityClass === 2 && t.priority === 40 && t.groupKey === "depth") &&
  planDepthTasks(dWork, "need").every((t) => t.key.startsWith("da:need:") && t.priorityClass === 3) && !("partnerId" in dt[0].input.slots[0]) && dt[3].input.slots[0].partnerId === "K9");
const ct = planClosedTasks(Array.from({ length: 17 }, (_, i) => ({ factId: `F${i}`, format: "sc" as const, candidateIds: ["a", "b"], basisAllowed: null, moduleCode: i < 16 ? "stat" : "prob" })));
check("closed calls: ≤ 15 targets of one module, key cl:<first>-<last>, class 3", eq(ct.map((t) => [t.key, t.input.targets.length]), [["cl:F0-F14", 15], ["cl:F15", 1], ["cl:F16", 1]]) &&
  ct.every((t) => t.priorityClass === 3 && t.role === "author_closed"));
const targets = Array.from({ length: 10 }, (_, i) => ({ attemptId: `A${i}`, route: "memory" as const, want: relearnWant("memory") }));
const rl = planRelearnTask("2026-10-05", targets);
check("relearn: ONE call a study day of ≤ targetsPerDay targets, the rest deferred; WANT by route",
  rl.task?.key === "ra:2026-10-05" && rl.task.input.targets.length === CONCEPT_POLICY.relearn.targetsPerDay && rl.deferred.length === 2 && planRelearnTask("d", []).task === null &&
  planRelearnTask("d", targets, { targetsPerDay: 3 }).deferred.length === 7 && eq(relearnWant("application"), ["statement", "contrast"]) && eq(relearnWant("confusion"), ["statement"]));
const ho = planHoldoutTasks("mock1", Array.from({ length: 10 }, (_, i) => ({ slotId: `H${i}`, factIds: [`F${i}`, `F${i + 1}`, "F-shared"] })));
check("holdout: ≤ 8 slots and ≤ 15 distinct facts a call, a slot never split; keys ho:<mock>, ho:<mock>:1",
  ho.every((t) => t.input.slotIds.length <= 8 && t.input.factIds.length <= 15) && eq(ho.map((t) => t.key), ["ho:mock1", "ho:mock1:1"]) && ho.flatMap((t) => t.input.slotIds).length === 10);
const kr = keyRecheckTasks("2026-10-05", [{ itemId: "r1", family: "reverse_cue" }, { itemId: "s1", family: "single_choice" }, { itemId: "t1", family: "statement" }, { itemId: "m1", family: "set_recall" }],
  [...Array.from({ length: 16 }, (_, i) => `F${i}`), "F0"]);
check("key re-check (SPEC-03 of P7): ONE item check a study day — the reverse cues among the candidates — and ONE fact recheck of ≤ 15 facts (deduplicated); sets, statements and that day's single choices by their facts",
  eq(kr.tasks.map((t) => [t.key, t.input.mode]), [["chk:key:2026-10-05", "candidates"], ["verify:recheck:2026-10-05", "recheck"]]) &&
  eq(kr.tasks[0].input.itemIds, ["r1"]) && eq(kr.factOnlyItems, ["s1", "t1", "m1"]) &&
  kr.tasks.every((t) => t.tier === "pro" && t.priorityClass === 3) && eq(kr.deferredFacts, ["F15"]) && !kr.deferredItems.length && (kr.tasks[1].input.claims as unknown[]).length === 15);
const krSc = keyRecheckTasks("2026-10-06", [...many(16, "s", "single_choice"), { itemId: "t1", family: "statement" }], ["F1"]);
check("key re-check: a day without a reverse cue checks its single choices by the context lens (≤ 15, the rest deferred); over 40 cues wait for the next night",
  eq(krSc.tasks.map((t) => [t.key, t.input.mode, t.input.lens ?? null]), [["chk:key:2026-10-06", "options", "context"], ["verify:recheck:2026-10-06", "recheck", null]]) &&
  eq(krSc.deferredItems, ["s15"]) && eq(krSc.factOnlyItems, ["t1"]) && keyRecheckTasks("d", many(41, "r", "reverse_cue"), []).deferredItems.length === 1 &&
  keyRecheckTasks("d", [{ itemId: "t1", family: "statement" }], []).tasks.length === 0);

// §12 P8b: a reverse cue's key is a term; a forward cue's elements mean something (the first Abo
// item run's cases, rewritten as statistics)
console.log("P8b — key terms and element sense");
const lexTerm = (id: string, ownerKind: LexiconTerm["ownerKind"], label: string, slotType: LexiconTerm["slotType"] = "term", forms: string[] = []): LexiconTerm =>
  ({ id, ownerKind, ownerId: id, label, forms, slotType });
const KT: KeyTermContext = {
  names: ["Standardfehler", "Streuung (Dispersion)", "Skalenniveau", "Levene-Test", "Punktschätzungen", "getrimmter Mittelwert"], surnames: names, language: "german",
  lexicon: [lexTerm("c-md", "concept", "Median"), lexTerm("m-ord", "set_member", "Ordinalskala"), lexTerm("s-ki", "seed", "Konfidenzintervall"),
    lexTerm("f-sd", "fact", "Standardabweichung", "term", ["SD"]), lexTerm("f-naeh", "fact", "Näherungen", "other"), lexTerm("f-schwer", "fact", "schwer vorherzusagen", "other")],
};
const kinds = (keys: string[], ctx: KeyTermContext = KT, language = ctx.language) => keys.map((k) => keyTermKind(k, language, ctx));
const notTerm = (key: string, alt: string | null = null, ctx: KeyTermContext = KT) => details(keyTermIssues(key, alt, ctx));
check("KEY_TERM_WORDS 4, DIRECTION_KEY_WORDS 2, ELEMENT_MIN_WORDS 2", KEY_TERM_WORDS === 4 && DIRECTION_KEY_WORDS === 2 && ELEMENT_MIN_WORDS === 2);
check("terms: unit and concept names (a parenthesised reading, a dropped head, an inflection), list members, seeds, subject-side fact keys and their forms",
  eq(kinds(["Standardfehler", "Dispersion", "Streuung", "Levene", "Skalenniveaus", "Median", "Ordinalskala", "Konfidenzintervall", "Standardabweichung", "SD"]), Array(10).fill("name")));
check("terms: a fact subject (the key's own subject side included), a number, a comparison, a direction in ≤ 2 words",
  eq(kinds(["Punktschätzungen", "r = .91", "p < .05", "30 %", "Fehler 1. Art", "sinkt", "negativer Zusammenhang"]), ["name", "number", "number", "number", "number", "direction", "direction"]) &&
  !keyTermIssues("Streuung der Mittelwerte", null, { ...KT, names: [...KT.names, "Streuung der Mittelwerte"] }).length);
check("terms: a proper noun — an acronym, a surname of the upload, in English one capitalised word after the first beside a lower-case one",
  eq(kinds(["ANOVA", "zweifaktorielle ANOVA", "Pearson", "SDs"]), ["proper", "proper", "proper", "proper"]) &&
  eq(kinds(["the Bonferroni correction", "Type I error"], { ...KT, surnames: new Set() }, "english"), ["proper", "proper"]));
check("the run's slide phrases are no term: a noun, an adjective, a verb phrase, a phrase with a name-like noun („promises“, „unethical“, „hard to foresee“, „corporate ethics messages“)",
  eq(notTerm("Näherungen"), ["„Näherungen“: not a term"]) && notTerm("unzulässig").length === 1 && notTerm("schwer vorherzusagen").length === 1 &&
  notTerm("Werbeaussagen von Firmen").length === 1 && eq(notTerm("hard to predict", null, { ...KT, language: "english" }), ["„hard to predict“: not a term"]));
check("a value-side fact key of the lexicon stays a phrase (slot type other): „Näherungen“, „schwer vorherzusagen“ are in it and still refused",
  KT.lexicon !== undefined && "length" in KT.lexicon && KT.lexicon.some((t) => t.label === "Näherungen") && notTerm("Näherungen").length === 1);
check("more than 4 content words is never a term, whatever it names („ethical goal is to maximise utility“); 4 words that name nothing fail as no term",
  eq(notTerm("die Summe der quadrierten Abweichungen möglichst klein halten"), ["„die Summe der quadrierten Abweichungen möglichst klein halten“: 6 content words > 4"]) &&
  eq(notTerm("unpredictable and depend on sample size", null, { ...KT, language: "english" }), ["„unpredictable and depend on sample size“: not a term"]) &&
  notTerm("Standardfehler des Mittelwerts bei großen Stichproben", null, { ...KT, names: ["Standardfehler des Mittelwerts bei großen Stichproben"] }).length === 1);
check("German capitals say nothing (every noun is capitalised); in English one capital must modify a lower-case head (review CR-3): „große Stichproben“ never; title case and all capitals neither",
  keyTermKind("große Stichproben", "german", KT) === null && keyTermKind("große Stichproben", undefined, KT) === null && keyTermKind("große Stichproben", "english", KT) === null &&
  keyTermKind("Sample Size Estimates", "english", KT) === null && keyTermKind("SCHWER VORHERZUSAGEN", "german", KT) === null);
check("a direction needs ≤ 2 words: „sinkt mit wachsendem Stichprobenumfang“ names no term",
  keyTermKind("sinkt mit wachsendem Stichprobenumfang", "german", KT) === null);
check("KEY_ALT: either form may be the term, each read in its own language (the alt in the other); the issue names the key, a paraphrase KEY_ALT is ignored (review CR-7)",
  !notTerm("trimmed mean", "getrimmter Mittelwert", { ...KT, language: "english" }).length && notTerm("trimmed mean", null, { ...KT, language: "english" }).length === 1 &&
  !notTerm("falsch positiver Befund", "Type I error").length && notTerm("falsch positiver Befund").length === 1 &&
  eq(notTerm("hard to predict", "schwer vorherzusagen", { ...KT, language: "english" }), ["„hard to predict“: not a term"]) &&
  eq(notTerm("trimmed mean", "der um die extremsten Werte beider Enden gekürzte Mittelwert", { ...KT, language: "english" }), ["„trimmed mean“: not a term"]) &&
  !notTerm("Standardfehler", "der um die extremsten Werte beider Enden gekürzte Mittelwert").length && !keyTermIssues("-", "-", KT).length);
const PROMISE = F("F-naeh", { subject: "Punktschätzungen", relation: "sind", value: "Näherungen", keySlot: "value", anchor: "Punktschätzungen sind nur Näherungen." });
const rev = (fact: CheckFact, text: string, o: { keyAlt?: string; keyTerms?: Omit<KeyTermContext, "surnames"> } = {}) =>
  checkCueDraft({ form: "reverse", text, facts: [fact], pages: [fact.anchor], names, ...o });
check("checkCueDraft: a reverse cue on a phrase key fails key_not_term; its own subject side, the default names (target subjects), a lexicon name pass",
  eq(codes(rev(PROMISE, "Was sind Punktschätzungen der Sache nach?")), ["key_not_term"]) && !has(rev(SE, "Wie heißt die Streuung der Mittelwerte über viele Stichproben?"), "key_not_term") &&
  !has(rev(F("F-md2", { subject: "Der robusteste Lageschätzer", value: "Median", keySlot: "value", anchor: "Der robusteste Lageschätzer ist der Median." }), "Welcher Lageschätzer ist am robustesten?",
    { keyTerms: { names: [], lexicon: KT.lexicon } }), "key_not_term") && !has(rev(RELI, "Wie hoch ist die Retest-Reliabilität?"), "key_not_term"));
check("checkCueDraft: KEY_ALT leaks like the key and may make the key a term",
  has(rev(F("F-tm", { subject: "Ein robuster Lageschätzer", value: "trimmed mean", keySlot: "value", anchor: "A robust location estimate: the trimmed mean." }),
    "Welcher Lageschätzer ist der getrimmte Mittelwert?", { keyAlt: "getrimmter Mittelwert" }), "answer_in_cue") &&
  !has(rev(F("F-tm", { subject: "Ein robuster Lageschätzer", value: "trimmed mean", keySlot: "value", anchor: "A robust location estimate: the trimmed mean." }),
    "Welcher Lageschätzer lässt die extremsten Werte an beiden Enden weg?", { keyAlt: "getrimmter Mittelwert", keyTerms: { names: ["getrimmter Mittelwert"], language: "english" } }), "key_not_term"));

// The P8b review: a value-side term that is no node, directions and counts, eponyms, acronyms in a phrase
const KT0: KeyTermContext = { names: [], language: "german" };
const KT_EN: KeyTermContext = { names: [], language: "english" };
const MULTI = F("F-mk", { type: "property", subject: "Hohe Korrelationen zwischen Prädiktoren", relation: "nicht verwechseln mit", value: "Multikollinearität", keySlot: "value",
  anchor: "Hohe Korrelationen zwischen Prädiktoren – nicht verwechseln mit Multikollinearität." });
check("a value-side term that is no node (review IQ-1): its RELATION names or contrasts it, or its form is technical — a term head with a modifier, a technical suffix",
  keyTermKind("Multikollinearität", "german", KT0, MULTI) === "named" && keyTermKind("Näherungen", "german", KT0, { ...MULTI, relation: "heißen" }) === "named" &&
  keyTermKind("Näherungen", "german", KT0, { ...MULTI, relation: "sind" }) === null && keyTermKind("Multikollinearität", "german", KT0, { ...MULTI, keySlot: "subject" }) === "technical" &&
  eq(kinds(["Heteroskedastizität", "Scheinkorrelation", "präoperationale Stufe", "Rescorla-Wagner-Modell", "t-Test"], KT0), Array(5).fill("technical")) &&
  eq(kinds(["regression to the mean", "spurious correlation", "heteroscedasticity", "means-end rationality", "preoperational stage"], KT_EN), Array(5).fill("technical")) &&
  !has(rev(MULTI, "Womit werden hohe Korrelationen zwischen Prädiktoren leicht verwechselt?", { keyTerms: KT0 }), "key_not_term"));
check("…the slide phrases stay refused: general nouns with a technical suffix, a head that names nothing, a phrase",
  eq(kinds(["Kritik", "Qualität", "Näherungen", "Werbeaussagen von Firmen", "nur begrenzt übertragbar", "Grundlage"], KT0), Array(6).fill(null)) &&
  eq(kinds(["human cognitive abilities", "technology", "risk of abuse", "hard to foresee", "corporate ethics messages", "promises"], KT_EN), Array(6).fill(null)));
check("directions and counts (reviews IQ-4, CR-5): comparatives, a bias, no effect, a curve; a spelled-out count; a number fact's VALUE without digits",
  eq(kinds(["stärker", "schwächer", "überschätzt", "kein Zusammenhang", "U-förmig", "deutlich geringer"], KT0), Array(6).fill("direction")) &&
  eq(kinds(["stronger", "weaker", "larger", "overestimated", "no relationship", "no effect"], KT_EN), Array(6).fill("direction")) &&
  eq(kinds(["vier", "drei Stufen"], KT0), ["number", "number"]) && eq(kinds(["four", "three stages"], KT_EN), ["number", "number"]) &&
  keyTermKind("eine knappe Mehrheit", "german", KT0, { type: "number", keySlot: "value" }) === "number" && keyTermKind("eine knappe Mehrheit", "german", KT0) === null);
check("eponyms (reviews IQ-5, CR-4): a known surname in the genitive or possessive; an eponym statistic or a possessive with a term head without one",
  eq(kinds(["Cohens d", "Cohen's d", "Pearsons r", "Pearson's r", "Cronbachs α", "Spearmans Rho"], { ...KT0, surnames: new Set(["cohen", "pearson", "cronbach", "spearman"]) }), Array(6).fill("proper")) &&
  eq(kinds(["Cronbachs α", "Cohens d"], KT0), ["proper", "proper"]) && eq(kinds(["Levene's test", "Cohen's d"], KT_EN), ["proper", "proper"]) &&
  eq(notTerm("Cronbachs α", null, { ...KT0, surnames: new Set(["cronbach"]) }), []));
check("an acronym counts only as the key or its head (review CR-3); an English capital only modifying a lower-case head",
  eq(kinds(["ANOVA", "zweifaktorielle ANOVA", "SD-Wert"], KT0), ["proper", "proper", "proper"]) &&
  eq(kinds(["nur bei KI-Systemen", "robust bei großen SDs"], KT0), [null, null]) &&
  eq(kinds(["risk of AI misuse", "commercially relevant AI systems", "Big Data companies", "IT systems", "corporate AI ethics"], KT_EN), Array(5).fill(null)) &&
  eq(kinds(["the Flynn effect", "Type I error", "the Bonferroni correction"], KT_EN), ["proper", "proper", "proper"]));

check("element words: no stop, function or filler words, no single letters; numbers and „Häufigkeiten“ count",
  eq(["also", "Always; within reason", "Most; today", "at times skewed", "e.g., Gauss", "z. B. der Median", "rather than the spread of the raw scores", "nur bei großen Stichproben",
    "absolute Häufigkeiten", "in 30 % der Fälle"].map((t) => elementWords(t).length), [0, 0, 0, 1, 1, 1, 3, 2, 2, 2]));
check("an example opens with e.g. / z. B. / zum Beispiel / for example / such as, in parentheses too; „etwa“ alone is no example",
  ["e.g., income data", "(e.g. Gauss)", "z. B. der Median", "zum Beispiel Rangdaten", "for example ranks", "such as ordinal ranks"].every(isExampleText) &&
  !["etwa 30 %", "the example of ranks", "Median"].some(isExampleText));
const Q = (o: Partial<ReturnType<typeof qualifierParts>>) => ({ inline: "", content: null, condition: null, example: null, scope: null, named: [], ...o });
check("qualifier parts: a part with 2 content words is an element of its own, an example with 2 a non-core one, a hedge stays inline, a one-word example goes",
  eq(qualifierParts("also"), Q({ inline: "also" })) && eq(qualifierParts("Always; within reason"), Q({ inline: "Always; within reason" })) &&
  eq(qualifierParts("e.g., Gauss"), Q({})) && eq(qualifierParts("e.g., income data"), Q({ example: "e.g., income data" })) &&
  eq(qualifierParts("often; rather than the raw scores"), Q({ inline: "often", content: "rather than the raw scores" })) &&
  eq(qualifierParts("nur bei großen Stichproben; z. B. ab n = 30 Fällen"), Q({ condition: "nur bei großen Stichproben", example: "z. B. ab n = 30 Fällen", named: ["nur bei großen Stichproben"] })) &&
  eq(qualifierParts("-"), Q({})) && eq(qualifierParts("weitgehend"), Q({ inline: "weitgehend" })), [qualifierParts("often; rather than the raw scores"), qualifierParts("nur bei großen Stichproben; z. B. ab n = 30 Fällen")]);
check("qualifier parts: a scope (a view, a theory, a setting, a contrast) stays in the fact's line and is named by the card, never an element (review IQ-3); a condition is none",
  eq(qualifierParts("aus bayesianischer Sicht; nur bei großen Stichproben"),
    Q({ inline: "aus bayesianischer Sicht", condition: "nur bei großen Stichproben", scope: "aus bayesianischer Sicht", named: ["aus bayesianischer Sicht", "nur bei großen Stichproben"] })) &&
  ["From a Bayesian view", "in a clinical setting", "according to classical test theory", "laut Cohen", "im frequentistischen Kontext", "im Rahmen der klassischen Testtheorie",
    "Unterschied zum z-Test", "im Gegensatz zur Varianz", "unlike the median"].every(isScopeText) &&
  !["nur bei großen Stichproben", "only for large samples", "in 30 % der Fälle", "im Allgemeinen", "weitgehend"].some(isScopeText));
const line = el("E1", ["F-md"], true, "fact", "Der Median ist robust gegenüber Ausreißern");
const sense = (e2: Partial<ItemElement>) => elementSenseIssues([line, { ...el("E2", ["F-md"]), ...e2 }]);
check("element sense: „also“, „Always; within reason“, „e.g., Gauss“ carry no meaning; an example is never core; the fact line, a non-core example and an assign pass",
  eq(details(sense({ text: "also" })), ["E2: 0 content words"]) && eq(codes(sense({ text: "Always; within reason" })), ["element_meaning"]) &&
  eq(codes(sense({ text: "e.g., Gauss", core: false })), ["element_meaning"]) && eq(details(sense({ text: "e.g., income data" })), ["E2: an example is never core"]) &&
  !sense({ text: "e.g., income data", core: false }).length && !sense({ text: "rather than the spread of the raw scores" }).length &&
  !sense({ text: "Median", kind: "assign" }).length);
const FWD_CUE = "Median – wie verhält er sich bei extremen Werten? Ein Satz.";
const fwd = (elements: ItemElement[]) => checkCueDraft({ form: "forward", text: FWD_CUE, facts: [MEDIAN], named: ["Median"], pages: [], names, elements });
check("checkCueDraft: a forward cue's junk element rejects it; without elements, and on a reverse cue, nothing changes",
  eq(codes(fwd([line, el("E2", ["F-md"], true, "fact", "also")])), ["element_meaning"]) && !fwd([line]).length &&
  !checkCueDraft({ form: "forward", text: FWD_CUE, facts: [MEDIAN], named: ["Median"], pages: [], names }).length &&
  !has(checkCueDraft({ form: "reverse", text: "Wie heißt die Streuung der Mittelwerte über viele Stichproben?", facts: [SE], pages: [], names, elements: [el("E2", ["F-se"], true, "fact", "also")] }), "element_meaning"));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptitems checks passed");
