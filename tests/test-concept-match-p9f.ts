// @suite conceptmatch
/**
 * Konzept-Lernen team engine — the fourth live run's grading findings (P9f: run 4 Must 2 and Must 1's
 * `gradeSet` part), pure; second file of conceptmatch. Natural answers code marked wrong: a word in
 * the other number (the run's L34, L42, L43), a joined key in another
 * order (L1), a miss that shares a key word (now the micro-grader's), and a list answered with the
 * slide's parentheticals or its short names (R17, R31: two good list items retired). Each fix sits
 * beside its still-refused counterpart: a negating prefix, a short word, another term of the
 * module, a word echoed from the cue, a refusal — code never grades them correct.
 * Test content: statistics (root rule 12). No model, no database (the attempt grader is imported
 * with an unused scratch URL).
 */
// SECTIONS (grep "^// §"):
//   §1 number endings · §2 joined keys in any order · §3 near misses · §4 lists · §5 [owner, 2026-11-01] „Ich meinte das“ only for a slip
import os from "node:os";
import path from "node:path";
import type { ItemSecret, LexiconTerm, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { gradeSet, overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { withinSlip } from "../src/lib/concepts/concept-override-slip";
import { splitSetAnswer } from "../src/lib/concepts/concept-set-lines";
import { NEAR_MISS_WORD_MIN, gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { NUMBER_FOLD_MIN } from "../src/lib/concepts/concept-match-shapes";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const key = (label: string, accept: string[] = [], extra: Partial<TermKey> = {}): TermKey => ({
  label, ownerId: `fact:${label}`, slotType: "term", pending: [],
  accept: [{ form: label, origin: "key" }, ...accept.map((form) => ({ form, origin: "page" as const }))], ...extra,
});
const term = (id: string, label: string, ownerKind: LexiconTerm["ownerKind"] = "concept", forms: string[] = []): LexiconTerm =>
  ({ id, ownerKind, ownerId: id, label, forms, slotType: "term" });
const g = (answer: string, k: TermKey, ctx: MatchContext = {}) => gradeTerm(answer, k, ctx);
const is = (m: TermMatch, verdict: TermMatch["verdict"], refusal: TermMatch["refusal"] = null, edits?: number | null) =>
  m.verdict === verdict && m.refusal === refusal && (edits === undefined || m.edits === edits);
const notCorrect = (m: TermMatch) => m.verdict !== "correct";

/** A statistics module: both response groups, the class „Faktoren“ beside the factor „Faktor A“, the
 *  quartiles as a concept in the plural, two location measures. */
const LEX: LexiconTerm[] = [
  term("resp", "Responder Gruppen"), term("nonresp", "Non-Responder Gruppen"), term("fak", "Faktoren"), term("quart", "Quartile"),
  term("mw", "Mittelwert", "fact"), term("sd", "Standardabweichung", "fact"), term("md", "Median", "fact"), term("kov", "Kovarianz"),
];

// §1 number endings (L34, L42, L43)
console.log("P9f — number endings");
check("NUMBER_FOLD_MIN and NEAR_MISS_WORD_MIN pinned", NUMBER_FOLD_MIN === 5 && NEAR_MISS_WORD_MIN === 5);
check("singular for a plural key and back, one edit each (the run's L34)",
  is(g("Varianz", key("Varianzen")), "correct", null, 1) && is(g("Varianzen", key("Varianz")), "correct", null, 1)
  && is(g("Haupteffekt", key("Haupteffekte")), "correct", null, 1) && is(g("Stichproben", key("Stichprobe")), "correct", null, 1));
check("hyphen or space and the number together (L42/L43): „Rasch-Modell“, „Raschmodell“ for „Rasch Modelle“",
  is(g("Rasch-Modell", key("Rasch Modelle")), "correct", null, 1) && is(g("Raschmodell", key("Rasch Modelle")), "correct", null, 1)
  && is(g("Non-Responder-Gruppe", key("Non-Responder Gruppen"), { lexicon: LEX }), "correct", null, 1));
check("…a fold is no exact answer: it never auto-advances (edits > 0)", (g("Varianz", key("Varianzen")).edits ?? 0) > 0);
check("a negating prefix behind the fold is a minimal pair, both ways, with and without the lexicon (never correct)",
  is(g("Non-Responder-Gruppe", key("Responder Gruppen")), "wrong", "minimal_pair") && is(g("Responder-Gruppe", key("Non-Responder Gruppen")), "wrong", "minimal_pair")
  && notCorrect(g("Non-Responder-Gruppe", key("Responder Gruppen"), { lexicon: LEX })) && notCorrect(g("Responder-Gruppe", key("Non-Responder Gruppen"), { lexicon: LEX })));
check("the shorter word keeps 5 letters: „Rang“ is never „Range“, either way", is(g("Rang", key("Range")), "wrong", "no_match") && is(g("Range", key("Rang")), "wrong", "no_match"));
check("a lexicon term spelled as the key in the other number is the key's own term („Quartile“ for the key „Quartil“; before P9f a closer term)",
  is(g("Quartile", key("Quartil"), { lexicon: LEX }), "correct", null, 1));
check("…another term of the module stays a rival: „Faktoren“ (the class) for the key „Faktor A“ is a closer term, never a fold",
  eq(g("Faktoren", key("Faktor A"), { lexicon: LEX }).refusal, "closer_term") && notCorrect(g("Faktoren", key("Faktor A"))));
check("a fold never crosses a number or absorbs an added word",
  is(g("3 Faktor", key("2 Faktoren")), "wrong", "number") && notCorrect(g("Varianzen Schätzer", key("Varianz"))));

// §2 joined keys in any order (L1)
console.log("P9f — a joined key in any order");
const PAIR = key("Mittelwert + Standardabweichung");
check("the other order, joined by „und“, a comma or „+“ (L1: before P9f a closer term)",
  is(g("Standardabweichung und Mittelwert", PAIR, { lexicon: LEX }), "correct", null, 0) && is(g("Standardabweichung, Mittelwert", PAIR, { lexicon: LEX }), "correct", null, 0)
  && is(g("Standardabweichung + Mittelwert", PAIR, { lexicon: LEX }), "correct", null, 0) && is(g("Mittelwert und Standardabweichung", PAIR, { lexicon: LEX }), "correct", null, 0)
  && is(g("Reliabilität und Validität", key("Validität und Reliabilität")), "correct", null, 0));
check("…each part may fold its number or carry a typo", is(g("Standardabweichungen und Mittelwerte", PAIR, { lexicon: LEX }), "correct", null, 2)
  && is(g("Modsu und Varianz", key("Varianz + Modus"), { lexicon: LEX }), "correct", null, 1));
check("a wrong, missing or extra part never counts; „oder“ joins nothing",
  notCorrect(g("Standardabweichung und Median", PAIR, { lexicon: LEX })) && notCorrect(g("Mittelwert", PAIR, { lexicon: LEX }))
  && notCorrect(g("Standardabweichung und Mittelwert und Median", PAIR, { lexicon: LEX })) && notCorrect(g("Standardabweichung oder Mittelwert", PAIR, { lexicon: LEX })));
check("…a part nearer another lexicon term is no typo („Kovarianz“ for „Varianz“)", notCorrect(g("Modus und Kovarianz", key("Varianz + Modus"), { lexicon: LEX })));
check("a name that is not joined keeps its word order („Modelle Rasch“)", notCorrect(g("Modelle Rasch", key("Rasch Modelle"))));

// §3 near misses: the micro-grader decides, code never says correct
console.log("P9f — a near miss goes to the micro-grader");
const ALPHA = key("Cronbachs Alpha");
const via = (answer: string, k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => nearMiss(answer, k, g(answer, k, { ...ctx, cue }), cue);
check("a no_match sharing a key word of ≥ 5 letters becomes pending („Alpha nach Cronbach“); the code result keeps its no_match",
  is(g("Alpha nach Cronbach", ALPHA), "wrong", "no_match") && is(via("Alpha nach Cronbach", ALPHA), "pending", "no_match")
  && is(via("Guttman-Skala", key("Rasch Modelle")), "wrong", "no_match"));
check("…a shared word one number apart counts („Alphas“ is no number ending; „Modell nach Rasch“ for „Rasch Modelle“ shares „Rasch“ and the folded „Modell“)",
  is(via("Modell nach Rasch", key("Rasch Modelle")), "pending", "no_match"));
check("a short shared word (< 5 letters) does not route: „Test nach Student“ for „Welch-Test“", is(via("Test nach Student", key("Welch-Test")), "wrong", "no_match"));
check("a word echoed from the cue does not route",
  is(via("Verteilung des Mittelwerts", key("Stichprobenverteilung des Mittelwerts"), "Wie heißt die Verteilung des Mittelwerts über wiederholte Stichproben?"), "wrong", "no_match"));
check("a key word behind „Non-“ is its opposite and does not route („Responder“ for „Non-Responder Gruppen“)",
  is(via("Responder", key("Non-Responder Gruppen")), "wrong", "no_match"));
check("a refusal stays code's verdict (minimal pair), a correct or pending match is unchanged; [P9h5b, call 5] a closer term of no list (the class „Faktoren“) is the micro-grader's, its refusal kept",
  is(via("unabhängige Variable", key("abhängige Variable")), "wrong", "minimal_pair") && is(g("Faktoren", key("Faktor A"), { lexicon: LEX }), "wrong", "closer_term")
  && is(via("Faktoren", key("Faktor A"), null, { lexicon: LEX }), "pending", "closer_term")
  && is(via("Cronbachs Alpha", ALPHA), "correct", null, 0) && is(via("Alpha-Koeffizient", key("Cronbachs Alpha", [], { pending: ["Alpha-Koeffizient"] })), "pending", null, 0));

async function attemptRoute() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-match-p9f-never-queried.db")}`;   // the attempt grader's module builds a client; it is never queried
  const { gradeAnswer } = await import("../src/lib/concepts/concept-attempt-grade");
  type Item = Parameters<typeof gradeAnswer>[0];
  const secret: ItemSecret = { family: "reverse_cue", key: ALPHA };
  const item = { id: "I1", family: "reverse_cue", form: null, text: "Wie heißt das Maß der internen Konsistenz einer Skala?" } as unknown as Item;
  const run = (text: string) => gradeAnswer(item, secret, { text } as Parameters<typeof gradeAnswer>[2], { lexicon: null, exp: 0, chainLast: false });
  const near = run("Alpha nach Cronbach"), short = run("Test nach Spearman"), right = run("Cronbachs Alpha");
  check("gradeAnswer: a near miss is pending with ONE micro task of type term; code kept its no_match",
    near.status === "pending" && near.grader === "micro" && eq(near.task, { role: "grader_micro", type: "term" }) && is(near.codeResult as TermMatch, "pending", "no_match"));
  check("…[owner, 2026-10-19] a miss with no shared word (no_match) goes to the micro-grader too, its match kept wrong (so „Ich meinte das“ stays); [owner, 2026-10-23] a right answer too, code's correct its hint",
    short.status === "pending" && short.grader === "micro" && eq(short.task, { role: "grader_micro", type: "term" }) && is(short.codeResult as TermMatch, "wrong", "no_match")
    && right.status === "pending" && right.grader === "micro" && is(right.codeResult as TermMatch, "correct", null, 0));
}

// §4 lists (R17, R31)
function lists() {
  console.log("P9f — lists: parentheticals and short names");
  const set = (labels: string[], accept: string[][] = []) => ({ ordered: false, members: labels.map((label, i) => ({
    label, accept: [{ form: label, origin: "key" as const }, ...(accept[i] ?? []).map((form) => ({ form, origin: "page" as const }))], position: i + 1, factId: `F${i}` })) });
  // the sums of squares of a factorial ANOVA; „Quadratsumme“ is no optional head, so only `numberedForms` reads „Typ I“
  const QS = set(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"]);
  const solver = "Typ-I-Quadratsumme (sequenziell)\nTyp-II-Quadratsumme (hierarchisch)\nTyp-III-Quadratsumme (eindeutig)";
  check("R17: the blind solver's lines with the slide's parentheticals hit every member (strict; before P9f none)",
    gradeSet(solver, QS, {}, { strict: true }).verdict === "correct" && eq(gradeSet(solver, QS).hits, [true, true, true]));
  check("R31: the short names „Typ I…III“, Roman or Arabic, hit their members (before P9f none)",
    gradeSet("Typ I, Typ II, Typ III", QS, {}, { strict: true }).verdict === "correct" && gradeSet("Typ 1; Typ 2; Typ 3", QS, {}, { strict: true }).verdict === "correct");
  check("…a short name of no member hits nothing; a parenthetical naming another member blocks the line",
    eq(gradeSet("Typ I, Typ II, Typ IV", QS).hits, [true, true, false]) && gradeSet("Typ I, Typ II, Typ IV", QS, {}, { strict: true }).verdict !== "correct"
    && eq(gradeSet("Typ-I-Quadratsumme (Typ-II-Quadratsumme), Typ-III-Quadratsumme", QS).hits, [false, false, true]));
  check("…short names only where every label is one frame around a number of its own",
    eq(gradeSet("Typ I", set(["Typ-I-Quadratsumme", "Alpha-Niveau", "Teststärke"])).hits, [false, false, false])
    && eq(gradeSet("Typ I, Typ II", set(["Typ-I-Quadratsumme", "Typ-II-Varianz"])).hits, [false, false])
    && eq(gradeSet("Typ I", set(["Typ-I-Quadratsumme", "Typ-I-Varianz"])).hits, [false, false]));
  check("splitSetAnswer: commas inside balanced parentheses stay; unbalanced ones split as before",
    eq(splitSetAnswer("Typ-I-Quadratsumme (sequenziell, Reihenfolge zählt), Typ-II-Quadratsumme (hierarchisch)"),
      ["Typ-I-Quadratsumme (sequenziell, Reihenfolge zählt)", "Typ-II-Quadratsumme (hierarchisch)"])
    && eq(splitSetAnswer("Median (Lage, Modus"), ["Median (Lage", "Modus"]) && eq(splitSetAnswer("Median, 0,5; Modus"), ["Median", "0,5", "Modus"]));
  const lex = [term("seq", "sequenzielle Quadratsumme", "fact")];
  const slide = set(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"], [["sequenzielle Quadratsumme"], ["hierarchische Quadratsumme"]]);
  check("a member's slide label carried as a page ACCEPT form hits it, and a lexicon term of that spelling is no intrusion",
    eq(gradeSet("sequenzielle Quadratsumme, hierarchische Quadratsumme, Typ III", slide, { lexicon: lex }).hits, [true, true, true])
    && !gradeSet("sequenzielle Quadratsumme", slide, { lexicon: lex }).intrusions.length);
  check("a line that is another term of the module stays an intrusion behind a parenthetical („Likert-Skala (ordinal)“)",
    eq(gradeSet("Typ-I-Quadratsumme, Likert-Skala (ordinal)", QS, { lexicon: [term("lik", "Likert-Skala")] }).intrusions, ["Likert-Skala (ordinal)"]));
  check("…without the page form the same line is an intrusion (the label must reach the secret)",
    eq(gradeSet("sequenzielle Quadratsumme, Typ II", QS, { lexicon: lex }).intrusions, ["sequenzielle Quadratsumme"]));
}

// §5 „Ich meinte das“ only for a slip ([owner, 2026-11-01]: a speedrun's nonsense, tapped, counted right)
function slips() {
  console.log("[owner, 2026-11-01] „Ich meinte das“: a slip of the key, never an answer near nothing");
  const offer = (answer: string, k: TermKey) => overrideAllowed(nearMiss(answer, k, g(answer, k)), "reverse_cue", false, { answer, secret: { family: "reverse_cue", key: k } });
  check("a slip code could not read stays offered („Mediam“, „Fariantz“, „Sdandartapweichunk“)",
    offer("Mediam", key("Median")).allowed && offer("Fariantz", key("Varianz")).allowed && offer("Sdandartapweichunk", key("Standardabweichung")).allowed);
  check("…an answer near nothing is refused as `far`: nonsense, a give-up phrase, another word, a far synonym (before: all offered)",
    ["asdf", "x", "keine Ahnung", "Regression", "Streuungswurzel"].every((t) => eq(offer(t, key(t === "Streuungswurzel" ? "Standardabweichung" : "Varianz")), { allowed: false, refusal: "far", closer: null })));
  check("…without the secret nothing can be measured: refused; without `slip` the old rule (pure callers only)",
    eq(overrideAllowed(g("Mediam", key("Median")), "reverse_cue", false, { answer: "Mediam", secret: null }).refusal, "far") && overrideAllowed(g("asdf", key("Median")), "reverse_cue", false).allowed);
  check("withinSlip: a third of the folded letters, at least 2", withinSlip("Varanz", ["Varianz"]) && !withinSlip("Median", ["Varianz"]) && !withinSlip("", ["Varianz"]) && withinSlip("Typ l", ["Typ I"]));
  check("…a short form („SD“, „M“) only exactly: one or two letters of nonsense are no slip of it (review)",
    ["x", "as", "ok", "S"].every((t) => offer(t, key("Standardabweichung", ["SD"])).refusal === "far") && offer("N", key("Mittelwert", ["M"])).refusal === "far");
  check("…a leading article off („die Fariantz“); a glyph slip of a label alone („O“ for „Messzeitpunkt 0“, P9h4) stays offered",
    offer("die Fariantz", key("Varianz")).allowed && offer("O", key("Messzeitpunkt 0")).allowed);
  const SC = { family: "set_recall" as const, ordered: false, members: ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"].map((label, i) => ({
    label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `S${i}` })) };
  const list = (answer: string) => overrideAllowed(gradeSet(answer, SC), "set_recall", false, { answer, secret: SC });
  check("a list: offered when each unread line is a slip of a member he missed and the list could pass with them",
    list("Nominalskala, Ordinalskala, Intervallskala, Fehrhältnisgala").allowed && list("Nominalskala, Ordinalskala, Intervallskala, Verhältnis").allowed);
  check("…refused for a nonsense line, or too few lines to pass (one slip for three missing members)",
    list("Nominalskala, Ordinalskala, Intervallskala, asdf").refusal === "far" && list("Nominalskala, Fehrhältnisgala").refusal === "far");
  const read = gradeSet("Nominalskala, Ordinalskala, Fehrhältnisgala", SC);
  check("…the AI's hits over code's lines: a line the AI credited is its member's, never counted twice (review)",
    !overrideAllowed({ ...read, hits: [true, true, false, true] }, "set_recall", false, { answer: null, secret: SC }).allowed
    && overrideAllowed(gradeSet("Nominalskala, Ordinalskala, Intervallskala, die Fehrhältnisgala", SC), "set_recall", false, { answer: null, secret: SC }).allowed);
}

async function main() {
  await attemptRoute();
  lists();
  slips();
  if (failures) {
    console.error(`\nconceptmatch (P9f): ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptmatch (P9f): all checks passed (number endings, joined keys, near misses, lists)");
}
void main();
