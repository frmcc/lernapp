// @suite conceptmatch
/**
 * Konzept-Lernen team engine — keyed code grading (book §5.3.6), statistics fixtures only:
 * `concept-match.ts` on `concept-term-forms.ts` (edits by length, minimal pairs, seeds, heads,
 * signs and ordinals, hedge, closer term, persons, numbers, pending, terms in a text) and
 * `concept-keyed-grade.ts` (lists — P9c: one miss allowed from 5 unordered members, never for the
 * blind solver —, choice, statements, number fields, overrides), KEY_ALT (P8b: the request-language
 * term graded like the key). No model, no database.
 */
import type { LexiconTerm, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import {
  formatNumberKey, gradeChoice, gradeNumber, gradeSet, gradeVerdict, numberFits, overrideAllowed, readNumber, readNumbers,
} from "../src/lib/concepts/concept-keyed-grade";
import { splitSetAnswer } from "../src/lib/concepts/concept-set-lines";
import { gradeTerm, keyAltsByFact, keyDisplayLabel, keyFormsOf, termKeyOf, termsInText, type MatchContext } from "../src/lib/concepts/concept-match";
import { FUZZY_EDITS, isMinimalPair } from "../src/lib/concepts/concept-term-forms";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A term key: the label, extra page forms, overrides. */
const key = (label: string, accept: string[] = [], extra: Partial<TermKey> = {}): TermKey => ({
  label, ownerId: `fact:${label}`, slotType: "term", pending: [],
  accept: [{ form: label, origin: "key" }, ...accept.map((form) => ({ form, origin: "page" as const }))], ...extra,
});
const term = (id: string, label: string, slotType: LexiconTerm["slotType"] = "term", forms: string[] = []): LexiconTerm =>
  ({ id, ownerKind: "concept", ownerId: id, label, forms, slotType });
/** The module lexicon of a statistics module. */
const LEX: LexiconTerm[] = [
  term("sf", "Standardfehler"), term("kov", "Kovarianz"), term("mod", "Modus"), term("mw", "Mittelwert", "term", ["arithmetisches Mittel"]),
  term("vh", "Varianzhomogenität"), term("lik", "Likert-Skala"), term("sp", "Spearman", "person"), term("fi", "Fisher", "person"),
];
const g = (answer: string, k: TermKey, ctx: MatchContext = {}) => gradeTerm(answer, k, ctx);
const is = (m: TermMatch, verdict: TermMatch["verdict"], refusal: TermMatch["refusal"] = null, edits?: number | null) =>
  m.verdict === verdict && m.refusal === refusal && (edits === undefined || m.edits === edits);

// 1. exact forms and normalisation
console.log("exact forms");
check("exact: case, article, punctuation", is(g("die Varianz.", key("Varianz")), "correct", null, 0) && is(g("VARIANZ", key("Varianz")), "correct", null, 0));
check("exact: compound written apart, together or hyphenated", is(g("Varianz Analyse", key("Varianzanalyse")), "correct", null, 0)
  && is(g("Varianz-Analyse", key("Varianzanalyse")), "correct", null, 0));
check("exact: a page form counts like the key, matchedForm names it", eq(g("SD", key("Standardabweichung", ["SD"])).matchedForm, "SD"));
check("exact: transliteration (Kolmogorov = Kolmogorow) costs no edit", is(g("Kolmogorov", key("Kolmogorow")), "correct", null, 0));
check("exact: umlaut spelled out", is(g("Guete", key("Güte")), "correct", null, 0));
check("empty answer → wrong „empty“", is(g("  ", key("Varianz")), "wrong", "empty"));
check("a stop-word key is still gradable (Es)", is(g("Es", key("Es")), "correct", null, 0) && is(g("Ich", key("Es")), "wrong", "no_match"));
check("only key forms: „Standardabweichung (SD)“", is(g("Standardabweichung (SD)", key("Standardabweichung", ["SD"])), "correct", null, 0));

// 2. FUZZY_EDITS (K-B7)
console.log("fuzzy edits by length");
check("FUZZY_EDITS pinned", eq(FUZZY_EDITS, { exactUpTo: 4, typoUpTo: 8, anyEdits: 2 }));
check("≤ 4 chars: no edit at all (Rang/Rnag, Rang/Rang)", is(g("Rnag", key("Rang")), "wrong", "no_match") && is(g("Rang", key("Rang")), "correct"));
check("5–8: an adjacent transposition", is(g("Meidan", key("Median")), "correct", null, 1) && is(g("Modsu", key("Modus")), "correct", null, 1));
check("5–8: a doubled or undoubled letter", is(g("Mediann", key("Median")), "correct", null, 1) && is(g("Quartil", key("Quartill")), "correct", null, 1));
check("5–8: an umlaut dropped (Gute → Güte, Wolbung → Wölbung)", is(g("Gute", key("Güte")), "correct", null, 1) && is(g("Wolbung", key("Wölbung")), "correct", null, 1));
check("5–8: a phonetic spelling (Curtosis → Kurtosis)", is(g("Curtosis", key("Kurtosis")), "correct", null, 1));
check("5–8: a substitution is no typo (Medial, Modul)", is(g("Medial", key("Median")), "wrong", "no_match") && is(g("Modul", key("Modus")), "wrong", "no_match"));
check("5–8: a deletion that is no doubling is no typo (Mdian)", is(g("Mdian", key("Median")), "wrong", "no_match"));
check("≥ 9: two edits of any kind", is(g("Signivikans", key("Signifikanz")), "correct", null, 2) && is(g("Regresion", key("Regression")), "correct", null, 1));
check("≥ 9: three edits are too many", is(g("Sknivikans", key("Signifikanz")), "wrong", "no_match"));
check("multi-word keys: every content token within its own class", is(g("abhängige Varaible", key("abhängige Variable")), "correct", null, 1)
  && is(g("abhangige Variabel", key("abhängige Variable")), "correct", null, 2) && is(g("abhängige Varianz", key("abhängige Variable")), "wrong", "no_match"));
check("an added word is never absorbed as a typo", is(g("Varianzanalyse ja", key("Varianzanalyse")), "wrong", "no_match"));

// 3. minimal pairs
console.log("minimal pairs and CONFUSABLE_SEED");
check("Varianz/Kovarianz: minimal pair (no lexicon)", is(g("Kovarianz", key("Varianz")), "wrong", "minimal_pair") && g("Kovarianz", key("Varianz")).closer === null);
check("Varianz/Kovarianz with the lexicon: still minimal pair, the closer term named ([P9h5b, X1] code-final: `final`)", eq(g("Kovarianz", key("Varianz"), { lexicon: LEX }),
  { verdict: "wrong", matchedForm: null, edits: null, refusal: "minimal_pair", closer: { termId: "kov", label: "Kovarianz", final: true } }));
check("contrast morphemes: einseitig/zweiseitig, abhängig/unabhängig, positiv/negativ",
  is(g("zweiseitiger Test", key("einseitiger Test")), "wrong", "minimal_pair") && is(g("unabhängige Variable", key("abhängige Variable")), "wrong", "minimal_pair")
  && is(g("negative Korrelation", key("positive Korrelation")), "wrong", "minimal_pair"));
check("contrast inside a compound (Varianzschätzer/Kovarianzschätzer)", is(g("Kovarianzschätzer", key("Varianzschätzer")), "wrong", "minimal_pair"));
check("negating prefixes: nicht, in-, un-, a-", is(g("nicht signifikant", key("signifikant")), "wrong", "minimal_pair")
  && is(g("insignifikant", key("signifikant")), "wrong", "minimal_pair") && is(g("nichtlinear", key("linear")), "wrong", "minimal_pair")
  && is(g("asymmetrisch", key("symmetrisch")), "wrong", "minimal_pair") && is(g("unkorreliert", key("korreliert")), "wrong", "minimal_pair"));
check("seed pairs: Median/Modus, t/z, Effektstärke/Teststärke, Alpha-/Beta-Fehler",
  is(g("Modus", key("Median")), "wrong", "minimal_pair") && is(g("z-Wert", key("t-Wert")), "wrong", "minimal_pair")
  && is(g("Teststärke", key("Effektstärke")), "wrong", "minimal_pair") && is(g("Beta-Fehler", key("Alpha-Fehler")), "wrong", "minimal_pair"));
check("seed pair inside one compound (Konfidenzintervallbreite/Konfidenzniveaubreite)",
  is(g("Konfidenzniveaubreite", key("Konfidenzintervallbreite")), "wrong", "minimal_pair"));
check("seed pair as a whole English phrase (standard error / standard deviation)", is(g("standard error", key("standard deviation")), "wrong", "minimal_pair"));
check("a seed pair within the edit budget still refuses (Median/Medien is no seed, Median/Modus is)",
  is(g("Medien", key("Median")), "wrong", "no_match") && is(g("Modus", key("Median")), "wrong", "minimal_pair"));
check("isMinimalPair: raw strings; an inflection is none", isMinimalPair("Varianz", "Kovarianz") && isMinimalPair("Standardabweichung", "Standardfehler")
  && !isMinimalPair("Varianz", "Varianzen") && !isMinimalPair("Median", "Mittelwert"));

// 4. closer term
console.log("closer term");
const SD = key("Standardabweichung");
check("Standardabweichung/Standardfehler: a seed pair, the closer term named ([P9h5b, X1] code-final)", eq(g("Standardfehler", SD, { lexicon: LEX }),
  { verdict: "wrong", matchedForm: null, edits: null, refusal: "minimal_pair", closer: { termId: "sf", label: "Standardfehler", final: true } }));
check("Standardabweichung/Standardfehlr: nearer another term → closer_term (a minimal pair's term: code-final)", eq(g("Standardfehlr", SD, { lexicon: LEX }),
  { verdict: "wrong", matchedForm: null, edits: null, refusal: "closer_term", closer: { termId: "sf", label: "Standardfehler", final: true } }));
check("another term named inside the answer („der Mittelwert halt“)", eq(g("der Mittelwert halt", key("Median"), { lexicon: LEX }).closer, { termId: "mw", label: "Mittelwert" }));
check("a page form of another term counts (arithmetisches Mittel)", g("arithmetisches Mittel", key("Median"), { lexicon: LEX }).refusal === "closer_term");
check("garbage is no closer term (no_match, override possible)", is(g("xyz", key("Varianz"), { lexicon: LEX }), "wrong", "no_match"));
check("a typo of the key is not refused by a farther term", is(g("Varianzz", key("Varianz"), { lexicon: LEX }), "correct", null, 1));
const KLEX = [...LEX, term("kvt", "Kovariate"), term("deg", "Degression")];
check("a typo-close key never shields another term (SPEC-01): Kovariate for Kovarianz and back, Degression for Regression",
  eq(g("Kovariate", key("Kovarianz"), { lexicon: KLEX }), { verdict: "wrong", matchedForm: null, edits: null, refusal: "closer_term", closer: { termId: "kvt", label: "Kovariate" } })
  && eq(g("Kovarianz", key("Kovariate"), { lexicon: KLEX }).closer, { termId: "kov", label: "Kovarianz" })
  && is(g("Degression", key("Regression"), { lexicon: KLEX }), "wrong", "closer_term") && is(g("Regresion", key("Regression"), { lexicon: KLEX }), "correct", null, 1)
  && is(g("Kovariate", key("Kovarianz")), "correct", null, 2));
check("the key's own term in the lexicon never counts against it", is(g("Standardfehler", key("Standardfehler"), { lexicon: LEX }), "correct", null, 0)
  && is(g("Mittelwert", { ...key("Mittelwert"), ownerId: "mw" }, { lexicon: LEX }), "correct"));

// 5. OPTIONAL_HEADS (K-B4)
console.log("optional heads");
check("the key's head may be missing (Wilcoxon = Wilcoxon-Test)", is(g("Wilcoxon", key("Wilcoxon-Test")), "correct", null, 0));
check("an extra head in the answer (Wilcoxon-Test for Wilcoxon)", is(g("Wilcoxon-Test", key("Wilcoxon")), "correct", null, 0));
check("a head as its own word (Kleinste Quadrate Verfahren → Kleinste Quadrate)", is(g("Kleinste Quadrate", key("Kleinste-Quadrate-Verfahren")), "correct"));
check("never both heads (Rasch-Test ≠ Rasch-Modell)", is(g("Rasch-Test", key("Rasch-Modell")), "wrong", "no_match"));
check("the head separates two lexicon terms → required", is(g("Rasch", key("Rasch-Modell"), { lexicon: [term("rt", "Rasch-Test")] }), "wrong", "no_match")
  && is(g("Rasch", key("Rasch-Modell")), "correct"));
check("a head glued into one word stays (Anpassungstest ≠ Anpassung)", is(g("Anpassung", key("Anpassungstest")), "wrong", "no_match"));
check("a short headless stem keeps its head (t-Test ≠ t)", is(g("t", key("t-Test")), "wrong", "no_match"));

// 6. hedge (K-B5)
console.log("hedge");
check("two terms of the slot type → hedge", is(g("Median oder Mittelwert", key("Median"), { lexicon: LEX }), "wrong", "hedge")
  && is(g("Median, Mittelwert", key("Median"), { lexicon: LEX }), "wrong", "hedge"));
check("a term the cue names is no hedge; its echo is left out", is(g("Levene (Varianzhomogenität)", key("Levene-Test"),
  { lexicon: LEX, cue: "Welcher Test prüft die Varianzhomogenität?" }), "correct", null, 0));
check("the same answer without that cue is a hedge", is(g("Levene-Test (Varianzhomogenität)", key("Levene-Test"), { lexicon: LEX }), "wrong", "hedge"));
check("a term of another slot type beside the key is no hedge, and no match either: „Ich meinte das“ decides",
  eq(g("Median (Spearman)", key("Median"), { lexicon: LEX }), { verdict: "wrong", matchedForm: null, edits: null, refusal: "no_match", closer: null }));
check("two forms of the key are one term", is(g("Standardabweichung, SD", key("Standardabweichung", ["SD"]), { lexicon: LEX }), "correct"));

// 7. persons (K-B6)
console.log("persons");
const pers = (label: string, required: string[], optional: string[] = []) => key(label, [], { slotType: "person", persons: { required, optional } });
const PF = pers("Pearson & Filon", ["Pearson", "Filon"]);
const PFY = pers("Pearson & Filon (1898)", ["Pearson", "Filon"]);
const BJR = pers("Box, Jenkins & Reinsel", ["Box"], ["Jenkins", "Reinsel", "et al."]);
check("Pearson & Filon: both, any order and joiner", is(g("Pearson und Filon", PF), "correct", null, 0) && is(g("Filon, Pearson", PF), "correct", null, 0));
check("one of two required → partial, no override", is(g("Pearson", PF), "partial") && is(g("Filon", PF), "partial")
  && eq(overrideAllowed(g("Pearson", PF), "reverse_cue", false), { allowed: false, refusal: null, closer: null }));
check("a typo in a name (Paerson)", is(g("Paerson & Filon", PF), "correct", null, 1));
check("≥ 3 authors: the first alone suffices, co-authors never cost", is(g("Box", BJR), "correct") && is(g("Box et al.", BJR), "correct")
  && is(g("Box und Jenkins", BJR), "correct"));
check("a co-author alone → wrong, closer term without a lexicon term", eq(g("Jenkins", BJR),
  { verdict: "wrong", matchedForm: null, edits: null, refusal: "closer_term", closer: null }));
check("another person of the lexicon alone → closer term", eq(g("Spearman", PF, { lexicon: LEX }).closer, { termId: "sp", label: "Spearman" }));
check("another person beside his → hedge", is(g("Pearson, Filon oder Spearman", PF, { lexicon: LEX }), "wrong", "hedge"));
const WHEN = { cue: "Wer zeigte das und wann?" };
check("the year only when the cue asks: missing → partial, another → number", is(g("Pearson & Filon", PFY, WHEN), "partial")
  && is(g("Pearson & Filon 1900", PFY, WHEN), "wrong", "number") && is(g("Pearson & Filon 1898", PFY, WHEN), "correct")
  && is(g("Pearson & Filon 1900", PFY, { cue: "Wer zeigte das?" }), "correct"));
check("nobody named → the plain match (no_match, no number refusal)", is(g("Galton", PFY), "wrong", "no_match"));
const who = (name: string) => pers(name, [name]);
check("particles and initials are no surname (van der Waerden, J. W. Tukey)", is(g("Waerden", who("van der Waerden")), "correct") && is(g("Tukey", who("J. W. Tukey")), "correct"));
check("transliterated names (Chebyshev = Tschebyschow)", is(g("Chebyshev", who("Tschebyschow")), "correct", null, 0));

// 8. numbers
console.log("numbers");
const num = (label: string) => key(label, [], { slotType: "number" });
const ALPHA = key("0,05", [], { slotType: "number", number: { id: "n1", label: "α", value: 0.05, decimals: 2, unit: null, tolerance: "exact", anchor: "α = .05", page: 3 } });
check("−0,5 = -0.5; the sign matters", is(g("-0.5", num("−0,5")), "correct", null, 0) && is(g("−0,5", num("-0.5")), "correct", null, 0)
  && is(g("0,5", num("−0,5")), "wrong", "number"));
check(".91 = 0,91 = ,91; another number → number", is(g(".91", num("0,91")), "correct") && is(g(",91", num("0,91")), "correct")
  && is(g("0,19", num("0,91")), "wrong", "number"));
check("„1 bis 3“ = „1–3“", is(g("1 bis 3", num("1–3")), "correct", null, 0) && is(g("1-4", num("1–3")), "wrong", "number"));
const UNIT = { cue: "Wie groß ist der Anteil (mit Einheit)?" };
check("% = Prozent; the unit optional unless the cue asks", is(g("30 Prozent", num("30 %")), "correct") && is(g("30", num("30 %")), "correct")
  && is(g("30", num("30 %"), UNIT), "wrong", "number") && is(g("30 %", num("30 %"), UNIT), "correct"));
check("a word beside the number must be the key's", is(g("7-11 Jahre", num("7–11 Jahre")), "correct") && is(g("7-11", num("7–11 Jahre")), "correct")
  && is(g("7-11 Punkte", num("7–11 Jahre")), "wrong", "no_match"));
check("a NumberKey value (.05)", is(g(".05", ALPHA), "correct") && is(g("5 %", ALPHA), "wrong", "number"));
check("a number inside a term (Fehler 1. Art ≠ Fehler 2. Art)", is(g("Fehler 2. Art", key("Fehler 1. Art")), "wrong", "number")
  && is(g("Fehler 1. Art", key("Fehler 1. Art")), "correct"));
check("a number never takes an edit", is(g("0,92", num("0,91")), "wrong", "number"));
check("comparison signs count (C01): p < .05 ≠ p > .05, r < 0 ≠ r > 0 → number, no override; the same sign is exact",
  is(g("p > .05", key("p < .05")), "wrong", "number") && is(g("p < .05", key("p < .05")), "correct", null, 0) && is(g("p<.05", key("p < .05")), "correct", null, 0)
  && is(g("r > 0", key("r < 0")), "wrong", "number") && is(g("r < 0", key("r < 0")), "correct", null, 0) && is(g("p = .05", key("p < .05")), "wrong", "number")
  && eq(overrideAllowed(g("p > .05", key("p < .05")), "reverse_cue", false), { allowed: false, refusal: "number", closer: null }));
check("a statistic's symbol before a number key (C06: „r = .91“, „α = .05“, „n = 30“, „p = .05“); a comparison is no value; another word no match",
  is(g("r = .91", num(".91")), "correct", null, 0) && is(g("α = .05", ALPHA), "correct", null, 0) && is(g("n = 30", num("30")), "correct", null, 0)
  && is(g("p = .05", num("0,05")), "correct", null, 0) && is(g("p < .05", ALPHA), "wrong", "number") && is(g("Punkte = 30", num("30")), "wrong", "no_match"));
check("ordinal words read as digits (Fehler erster Art = Fehler 1. Art; zweiter → number)",
  is(g("Fehler erster Art", key("Fehler 1. Art")), "correct", null, 0) && is(g("Fehler zweiter Art", key("Fehler 1. Art")), "wrong", "number")
  && is(g("first", num("1.")), "correct", null, 0));

// 9. pending forms
console.log("pending forms");
const PEND = key("Standardabweichung", [], { pending: ["Streuung um den Mittelwert"] });
check("an exact pending form → pending (micro-grader, type term)", is(g("Streuung um den Mittelwert", PEND), "pending", null, 0));
check("a pending form within the edits → pending", is(g("Streuung um den Mittelwer", PEND), "pending", null, 1));
check("the key still wins", is(g("Standardabweichung", PEND), "correct"));

// 10. termsInText
console.log("terms in a text");
const quote = termsInText("Das ist eindeutig ein Fall für den Median, nicht für den Modus.", key("Median"), { lexicon: LEX });
check("key and a term of its slot type named", eq(quote, { key: { form: "Median", edits: 0 }, others: [{ termId: "mod", label: "Modus", edits: 0 }] }));
check("key absent, the partner named", eq(termsInText("Hier passt der Mittelwert.", key("Median"), { lexicon: LEX }), { key: null, others: [{ termId: "mw", label: "Mittelwert", edits: 0 }] }));
check("a minimal pair of the key is not the key", eq(termsInText("Es geht um die Kovarianz.", key("Varianz")).key, null));
check("a term inside a longer term's span is not counted apart", eq(termsInText("der Standardfehler des Mittelwerts", key("Standardfehler des Mittelwerts"), { lexicon: LEX }).others, []));
check("a one-letter term only as the whole text", eq(termsInText("mit r = .5 und t = 2", key("Median"), { lexicon: [term("r", "r")] }).others, []));
check("termKeyOf: label key, forms page forms", eq(termKeyOf(LEX[3]).accept, [{ form: "Mittelwert", origin: "key" }, { form: "arithmetisches Mittel", origin: "page" }])
  && termKeyOf(LEX[3]).ownerId === "mw" && gradeTerm("arithmetisches Mittel", termKeyOf(LEX[3])).verdict === "correct");

// 11. gradeSet
console.log("lists");
const ordered = (labels: string[], ordered_ = true) => ({ ordered: ordered_, members: labels.map((label, i) => ({ label, accept: [], position: i + 1, factId: `f${i}` })) });
const SKALEN = ordered(["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"]);
check("splitSetAnswer: newlines, ; and , (not a decimal comma), list marks", eq(splitSetAnswer("1. Median\n2) Modus; a) Spannweite, 0,5\n• IQR"),
  ["Median", "Modus", "Spannweite", "0,5", "IQR"]) && eq(splitSetAnswer(["Median, Modus", " "]), ["Median", "Modus"]));
check("splitSetAnswer: a line numbered inline splits where the count goes on („Fehler 1. Art“ stays whole)",
  eq(splitSetAnswer("1. Nominalskala 2. Ordinalskala 3. Intervallskala 4. Verhältnisskala"), ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"])
  && eq(splitSetAnswer("1) Median 2) Modus"), ["Median", "Modus"]) && eq(splitSetAnswer("1. Fehler 1. Art 2. Fehler 2. Art"), ["Fehler 1. Art", "Fehler 2. Art"]));
const full = gradeSet("Nominalskala\nOrdinalskala\nIntervallskala\nVerhältnisskala", SKALEN);
const ALL = [true, true, true, true];
check("all members in order → correct", full.verdict === "correct" && full.orderOk === true && eq(full.hits, ALL) && eq(full.inOrder, ALL));
const intr = gradeSet("1. Nominalskala\n2. Ordinalskala\n3. Likert-Skala\n4. Intervallskala\n5. Verhältnisskala", SKALEN, { lexicon: LEX });
check("Skalenniveaus with an intrusion → partial, „gehört nicht dazu“", intr.verdict === "partial" && eq(intr.intrusions, ["Likert-Skala"])
  && intr.lines[2].intrusion && eq(intr.lines[2].match.closer, { termId: "lik", label: "Likert-Skala" }));
const swapped = gradeSet("Ordinalskala, Nominalskala, Intervallskala, Verhältnisskala", SKALEN);
check("order: longest increasing run; one out of order → partial", swapped.verdict === "partial" && swapped.orderOk === false
  && eq(swapped.inOrder, [false, true, true, true]));
const GUETE = ordered(["Objektivität", "Reliabilität", "Validität"], false);
check("unordered: any order is correct, orderOk null", gradeSet("Validität, Objektivität, Reliabilität", GUETE).verdict === "correct"
  && gradeSet("Validität", GUETE).orderOk === null);
check("„und“ splits two members; a member holding „und“ stays whole", gradeSet("Objektivität, Reliabilität und Validität", GUETE).verdict === "correct"
  && gradeSet("Median, Quartile, Minimum und Maximum", ordered(["Median", "Quartile", "Minimum und Maximum"], false)).verdict === "correct");
check("one line of numbered members, arrows or „/“ between them (C10)",
  gradeSet("1. Nominalskala 2. Ordinalskala 3. Intervallskala 4. Verhältnisskala", SKALEN).verdict === "correct"
  && gradeSet("Nominalskala → Ordinalskala -> Intervallskala → Verhältnisskala", SKALEN).verdict === "correct"
  && gradeSet("Validität/Objektivität/Reliabilität", GUETE).verdict === "correct");
const REG = ordered(["Regression", "Korrelation"], false);
const deg = gradeSet("Degression\nKorrelation", REG, { lexicon: KLEX });
check("a line that is another lexicon term is an intrusion, never a member's typo (SPEC-02: Degression for Regression, Kovariate for Kovarianz)",
  deg.verdict === "partial" && eq(deg.hits, [false, true]) && deg.lines[0].intrusion && eq(deg.intrusions, ["Degression"])
  && gradeSet("Degression\nKorrelation", REG).verdict === "correct"
  && eq(gradeSet("Varianz, Kovariate", ordered(["Varianz", "Kovarianz"], false), { lexicon: KLEX }).intrusions, ["Kovariate"]));
check("half → partial, less → wrong", gradeSet("Nominalskala, Ordinalskala", SKALEN).verdict === "partial" && gradeSet("Nominalskala", SKALEN).verdict === "wrong");
check("typos within the edits hit; a duplicate counts once", (() => {
  const d = gradeSet("Nominalskla, Nominalskala, Ordinalskala", SKALEN);
  return eq(d.hits, [true, true, false, false]) && d.lines[1].duplicate && d.lines[0].match.edits === 1;
})());
check("a line naming two members is a hedge, and hits none", (() => {
  const h = gradeSet("Nominalskala oder Ordinalskala", SKALEN);
  return eq(h.hits, [false, false, false, false]) && h.lines[0].match.refusal === "hedge";
})());
check("page forms of a member count (Rationalskala)", gradeSet("Nominal-, x", ordered(["Nominalskala"])).verdict === "wrong"
  && gradeSet("Rationalskala", { ordered: false, members: [{ label: "Verhältnisskala", accept: [{ form: "Rationalskala", origin: "page" }], position: 1, factId: null }] }).verdict === "correct");
// P9c: a set is one memory row — one miss allowed from 5 unordered members (`setHitsNeeded`), never for the blind solver
const GK5 = ordered(["Objektivität", "Reliabilität", "Validität", "Normierung", "Ökonomie"], false);
const oneMiss = gradeSet("Objektivität, Reliabilität, Validität, Ökonomie", GK5);
check("P9c: 5 unordered members, one missed → correct, the missed member named in hits", oneMiss.verdict === "correct" && eq(oneMiss.hits, [true, true, true, false, true]));
check("…4 unordered members stay strict: one missed → partial", gradeSet("Objektivität, Reliabilität, Validität", ordered(["Objektivität", "Reliabilität", "Validität", "Normierung"], false)).verdict === "partial");
const STEPS5 = ordered(["Hypothesen", "Signifikanzniveau", "Prüfgröße", "p-Wert", "Entscheidung"]);
check("…5 ordered members stay strict: one missed → partial; all in order → correct; all but one out of order → partial",
  gradeSet("Hypothesen, Signifikanzniveau, Prüfgröße, Entscheidung", STEPS5).verdict === "partial" && gradeSet("Hypothesen, Signifikanzniveau, Prüfgröße, p-Wert, Entscheidung", STEPS5).verdict === "correct"
  && gradeSet("Signifikanzniveau, Hypothesen, Prüfgröße, p-Wert, Entscheidung", STEPS5).verdict === "partial");
check("…o.strict (the blind solver's check) asks every member; two missed of 5 → partial; one missed beside an intrusion → partial",
  gradeSet("Objektivität, Reliabilität, Validität, Ökonomie", GK5, {}, { strict: true }).verdict === "partial" && gradeSet("Objektivität, Reliabilität, Validität, Normierung, Ökonomie", GK5, {}, { strict: true }).verdict === "correct"
  && gradeSet("Objektivität, Reliabilität, Validität", GK5).verdict === "partial" && gradeSet("Objektivität, Reliabilität, Validität, Ökonomie, Likert-Skala", GK5, { lexicon: LEX }).verdict === "partial");

// 12. single choice, statements, numbers
console.log("single choice, statements, number fields");
const SC = { options: [
  { text: "Standardfehler", correct: true, source: "fact" as const, candidateId: null, factIds: ["F1"], mutation: null, whyWrong: null },
  { text: "Standardabweichung", correct: false, source: "partner" as const, candidateId: "c1", factIds: ["F2"], mutation: null, whyWrong: "Streuung der Werte" },
  { text: "Varianz", correct: false, source: "mutation" as const, candidateId: "c2", factIds: ["F1"], mutation: "sibling_value" as const, whyWrong: null },
] };
check("gradeChoice: the key option", eq(gradeChoice(0, SC), { verdict: "correct", chosen: 0, keyIndex: 0, mutation: null, whyWrong: null }));
check("gradeChoice: a distractor carries its WHY_WRONG and mutation", eq(gradeChoice(1, SC).whyWrong, SC.options[1].whyWrong)
  && gradeChoice(2, SC).mutation === "sibling_value" && gradeChoice(2, SC).verdict === "wrong");
check("gradeChoice: none or an unknown option → wrong, chosen null", gradeChoice(null, SC).chosen === null && gradeChoice(7, SC).verdict === "wrong"
  && gradeChoice(1.5, SC).chosen === null);
let threw = false;
try { gradeChoice(0, { options: SC.options.map((o) => ({ ...o, correct: true })) }); } catch { threw = true; }
check("gradeChoice: a secret without exactly one key throws", threw);
const CORR = { text: "Der Standardfehler sinkt mit wachsendem n.", factIds: ["F1"] };
const TRUE_ST = { verdict: "true" as const, mutation: null, correction: CORR };
const FALSE_ST = { verdict: "false" as const, mutation: "direction_flip" as const, correction: CORR };
check("gradeVerdict: right on a true statement, no correction", eq(gradeVerdict(true, TRUE_ST), { verdict: "correct", truth: true, chosen: true, mutation: null, correction: null }));
check("gradeVerdict: wrong → correction; a false statement always shows it", gradeVerdict(false, TRUE_ST).verdict === "wrong" && gradeVerdict(false, TRUE_ST).correction !== null
  && gradeVerdict(false, FALSE_ST).verdict === "correct" && gradeVerdict(false, FALSE_ST).correction !== null && gradeVerdict(null, FALSE_ST).verdict === "wrong");
const NK = { id: "n1", label: "t", value: 2.35, decimals: 2, unit: null, tolerance: "exact" as const, anchor: "t(28) = 2,35", page: 4 };
check("readNumber: the first value stated; a p-statement alone is read", readNumber("t(28) = 2,35") === 2.35 && readNumber("−0,5") === -0.5 && readNumber(".91") === 0.91
  && readNumber("keine Zahl") === null && readNumber("p < .05") === 0.05);
check("readNumbers (RULES-02): the value assigned to the label; df and a p-statement out; numbers outside assignments; several all read",
  eq(readNumbers("t(28) = 2,35, p < .05", "t"), [2.35]) && eq(readNumbers("t = 2,35 (d = 0,8)", "t"), [2.35]) && eq(readNumbers("30 % (n = 120)"), [30])
  && eq(readNumbers("2,35 oder 2,4"), [2.35, 2.4]) && eq(readNumbers("t = 2,4 oder t = 2,35", "t"), [2.4, 2.35]) && eq(readNumbers("p = .03", "p"), [0.03]));
check("numberFits: printed precision, a more precise answer rounds", numberFits(2.349, NK) && numberFits(2.35, NK) && !numberFits(2.3, NK) && !numberFits(2.36, NK)
  && numberFits(-2.345, { value: -2.35, decimals: 2, tolerance: "exact" }));
check("gradeNumber: exact", eq(gradeNumber("t(28) = 2,35", NK), { ok: true, given: 2.35, expected: "2,35", reason: null })
  && eq(gradeNumber("2,4", NK), { ok: false, given: 2.4, expected: "2,35", reason: "value" }) && gradeNumber("", NK).reason === "missing");
check("gradeNumber: an APA line with its p-value counts; two candidate values never do",
  gradeNumber("t(28) = 2,35, p < .05", NK).ok && eq(gradeNumber("t = 2,35 (p < .05)", NK), { ok: true, given: 2.35, expected: "2,35", reason: null })
  && eq(gradeNumber("2,35 oder 2,4", NK), { ok: false, given: 2.35, expected: "2,35", reason: "several" }) && gradeNumber("etwa 2,35 oder 2,4", NK).reason === "several"
  && gradeNumber("t = 2,4 oder t = 2,35", NK).reason === "several");
const LD = { ...NK, value: 1.26, tolerance: "last_digit" as const };
check("gradeNumber: last_digit allows ±1 of the last decimal only", gradeNumber("1,27", LD).ok && gradeNumber("1.25", LD).ok && !gradeNumber("1,28", LD).ok);
const PCT = { ...NK, value: 30, decimals: 0, unit: "%" };
check("gradeNumber: the unit only when required", gradeNumber("30", PCT).ok && gradeNumber("30", PCT, { unitRequired: true }).reason === "unit"
  && gradeNumber("30 Prozent", PCT, { unitRequired: true }).ok);
check("formatNumberKey: decimal comma in German, the unit", formatNumberKey(NK) === "2,35" && formatNumberKey(NK, "english") === "2.35" && formatNumberKey(PCT) === "30 %");

// 13. „Ich meinte das“
console.log("overrides");
check("offered on a no_match reverse cue", eq(overrideAllowed(g("Mediam", key("Median")), "reverse_cue", false), { allowed: true, refusal: null, closer: null }));
check("refused: minimal pair, closer term (named), hedge, number",
  eq(overrideAllowed(g("Kovarianz", key("Varianz")), "reverse_cue", false), { allowed: false, refusal: "minimal_pair", closer: null })
  && eq(overrideAllowed(g("Standardfehlr", SD, { lexicon: LEX }), "reverse_cue", false), { allowed: false, refusal: "closer_term", closer: "Standardfehler" })
  && eq(overrideAllowed(g("Median oder Mittelwert", key("Median"), { lexicon: LEX }), "reverse_cue", false), { allowed: false, refusal: "hedge", closer: null })
  && eq(overrideAllowed(g("0,5", num("−0,5")), "reverse_cue", false), { allowed: false, refusal: "number", closer: null }));
check("refused: „Weiß ich nicht“ and an empty answer → gave_up", eq(overrideAllowed(g("Mediam", key("Median")), "reverse_cue", true), { allowed: false, refusal: "gave_up", closer: null })
  && eq(overrideAllowed(g("", key("Median")), "reverse_cue", false), { allowed: false, refusal: "gave_up", closer: null }));
check("not offered on a correct or pending answer", eq(overrideAllowed(g("Median", key("Median")), "reverse_cue", false), { allowed: false, refusal: null, closer: null })
  && eq(overrideAllowed(g("Streuung um den Mittelwert", PEND), "reverse_cue", false), { allowed: false, refusal: null, closer: null }));
check("other families are not keyed", eq(overrideAllowed(g("Mediam", key("Median")), "deep", false), { allowed: false, refusal: "not_keyed", closer: null })
  && eq(overrideAllowed(null, "reverse_cue", false), { allowed: false, refusal: "not_keyed", closer: null }));
check("lists: offered for a possible typo of a missing member", eq(overrideAllowed(gradeSet("Nominalskala, Ordinalskala, Intervallskala, Verhältnis", SKALEN), "set_recall", false),
  { allowed: true, refusal: null, closer: null }));
check("lists: refused on an intrusion (naming it, RULES-10), a refused line; not offered for order alone",
  eq(overrideAllowed(intr, "set_recall", false), { allowed: false, refusal: "closer_term", closer: "Likert-Skala" })
  && overrideAllowed(intr, "set_recall", false).closer === "Likert-Skala"
  && eq(overrideAllowed(gradeSet("Nominalskala oder Ordinalskala", SKALEN), "set_recall", false), { allowed: false, refusal: "hedge", closer: null })
  && eq(overrideAllowed(swapped, "set_recall", false), { allowed: false, refusal: null, closer: null }));

// 14. KEY_ALT (P8b): an English deck's key with its German term
console.log("KEY_ALT");
const SE_EN = key("standard error", ["SE"], { keyAlt: "Standardfehler" });
const SEED_LEX: LexiconTerm[] = [...LEX, { ...term("seed:sd", "Standardabweichung"), ownerKind: "seed" }, term("sd-en", "standard deviation")];
check("the alt is a key form: exact, a typo within FUZZY_EDITS, both forms together; the label and page forms still count",
  eq(g("Standardfehler", SE_EN, { lexicon: LEX }), { verdict: "correct", matchedForm: "Standardfehler", edits: 0, refusal: null, closer: null }) &&
  is(g("Standardfehlr", SE_EN, { lexicon: LEX }), "correct", null, 1) && is(g("Standardfehler (standard error)", SE_EN, { lexicon: LEX }), "correct", null, 0) &&
  is(g("the standard error", SE_EN, { lexicon: LEX }), "correct", null, 0) && is(g("SE", SE_EN), "correct", null, 0));
check("the alt's lexicon twin (the seed „Standardfehler“) is the key's own word, never a closer term or a hedge partner",
  is(g("Standardfehler", SE_EN, { lexicon: SEED_LEX }), "correct", null, 0) && g("Standardfehler", SE_EN, { lexicon: SEED_LEX }).closer === null);
check("the minimal-pair rules hold for the alt: its seed partner („Standardabweichung“) and the label's („standard deviation“) are refused",
  is(g("Standardabweichung", SE_EN, { lexicon: SEED_LEX }), "wrong", "minimal_pair") && is(g("standard deviation", SE_EN, { lexicon: SEED_LEX }), "wrong", "minimal_pair") &&
  is(g("Kovarianz", key("covariance", [], { keyAlt: "Varianz" })), "wrong", "minimal_pair"));
check("a hedge across the alt and another term is refused; a closer term still wins over a far key",
  is(g("Standardfehler oder Kovarianz", SE_EN, { lexicon: LEX }), "wrong", "hedge") && is(g("Kovarianzz", key("mode", [], { keyAlt: "Modus" }), { lexicon: LEX }), "wrong", "closer_term"));
check("no alt, an alt of „-“ or the label's own spelling: grading as before",
  eq(g("Standardfehler", key("standard error", ["SE"])).verdict, "wrong") && eq(g("Standardfehler", key("standard error", [], { keyAlt: "-" })).verdict, "wrong") &&
  is(g("Varianz", key("Varianz", [], { keyAlt: "varianz" })), "correct", null, 0));
check("keyDisplayLabel „KEY_ALT (KEY)“ only when both exist; keyFormsOf lists label, alt, ACCEPT, pending",
  keyDisplayLabel(SE_EN) === "Standardfehler (standard error)" && keyDisplayLabel(key("Varianz")) === "Varianz" && keyDisplayLabel(key("Varianz", [], { keyAlt: "VARIANZ" })) === "Varianz" &&
  eq(keyFormsOf({ ...SE_EN, pending: ["std. error"] }), ["standard error", "Standardfehler", "standard error", "SE", "std. error"]));
check("termsInText finds the alt in a verified quote", eq(termsInText("Gemeint ist hier der Standardfehler der Mittelwerte.", SE_EN, { lexicon: LEX }).key, { form: "Standardfehler", edits: 0 }));
const secrets = [
  JSON.stringify({ family: "reverse_cue", key: { ...key("mean"), ownerId: "F-mean", keyAlt: "Mittelwert" } }), JSON.stringify({ family: "reverse_cue", key: { ...key("mean"), ownerId: "F-mean", keyAlt: "Mittelwert" } }),
  JSON.stringify({ family: "reverse_cue", key: { ...key("median"), ownerId: "F-md", keyAlt: "median" } }), JSON.stringify({ family: "set_recall", members: [], ordered: false }), "{broken", null,
];
const ALT_LEX: LexiconTerm[] = [{ id: "fact:F-mean", ownerKind: "fact", ownerId: "F-mean", label: "mean", forms: keyAltsByFact(secrets).get("F-mean") ?? [], slotType: "term" }];
check("keyAltsByFact: each fact's KEY_ALTs once; an alt of the label's own spelling, another family, a broken secret skipped",
  eq([...keyAltsByFact(secrets)], [["F-mean", ["Mittelwert"]]]));
check("keyAltsByFact: a list member's KEY_ALT by its fact (P8b review CR-2); a member without one adds nothing",
  eq([...keyAltsByFact([JSON.stringify({ family: "set_recall", ordered: true, members: [{ label: "nominal scale", accept: [], position: 1, factId: "F-nom", keyAlt: "Nominalskala" },
    { label: "ordinal scale", accept: [], position: 2, factId: "F-ord" }] })])], [["F-nom", ["Nominalskala"]]]));
check("another key's KEY_ALT in the lexicon is that term's form: „Mittelwert“ for the median is a closer term, never a free override",
  eq(g("Mittelwert", key("median", [], { keyAlt: "Median" }), { lexicon: ALT_LEX }).refusal, "closer_term") &&
  eq(g("Mittelwert", key("median", [], { keyAlt: "Median" })).refusal, "no_match"));
const DAYS = key("7 Tage", [], { slotType: "number", keyAlt: "7 days" });
check("a number key's alt: its spelling exact, its words allowed beside the number („days: 7“); without the alt neither",
  is(g("7 days", DAYS), "correct", null, 0) && is(g("days: 7", DAYS), "correct", null, 0) &&
  is(g("7 days", key("7 Tage", [], { slotType: "number" })), "wrong", "no_match") && is(g("days: 7", key("7 Tage", [], { slotType: "number" })), "wrong", "no_match"));

if (failures) {
  console.error(`\nconceptmatch: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptmatch: all checks passed (matcher, refusals, persons, numbers, lists, choice, statements, overrides)");
