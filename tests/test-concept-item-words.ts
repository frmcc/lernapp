// @suite conceptitems
// SECTIONS (grep "^// §"): §1 conditions, examples, counts · §2 negation scope · §3 leaks · §4 terms · §5 course lists · §6 cue wording · §7 core cues
/**
 * Konzept-Lernen team engine — the Hämatologie run's item findings (P9b, ORCHESTRATOR-NOTES
 * „Real-run findings — Hämatologie–Immunologie“: Must 7, 9, 10, Should 5, Could H18) rewritten as
 * statistics: the slide structure kept (a condition beside the claim, a negation in a sibling
 * phrase, a generic head, a course list of step markers), never the slides' content. Pins
 * `concept-item-words.ts` and the P9b parts of `concept-item-checks.ts` and `concept-item-terms.ts`.
 * Second file of `npm run test:conceptitems`; no model, no database.
 */
import type { ItemElement } from "../src/lib/concepts/concept-item-types";
import { compoundCueIssues, cueContradictions, pastedSubjectIssues, type CheckFact, type ItemIssue } from "../src/lib/concepts/concept-item-checks";
import { answerLeaks, valueLeaks } from "../src/lib/concepts/concept-item-cues";
import { coreAsksOf, coreCueFacets } from "../src/lib/concepts/concept-item-core-cues";
import { memberLabelOf } from "../src/lib/concepts/concept-item-terms";
import { coreCountIssues } from "../src/lib/concepts/concept-item-elements";
import {
  hypernymOf, isConditionText, isExampleText, namesCondition, namesCount, negatedWords, opensWithExample, qualifierParts, sameTermStem,
} from "../src/lib/concepts/concept-item-words";
import type { MutationFact } from "../src/lib/concepts/concept-mutations";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const codes = (xs: readonly ItemIssue[]) => [...new Set(xs.map((x) => x.code))].sort();
const details = (xs: readonly ItemIssue[]) => xs.map((x) => x.detail);
/** A fact (the checks' columns; statistics only). */
const F = (id: string, o: Partial<MutationFact> = {}): MutationFact => ({
  id, conceptId: "C-x", type: "definition", subject: "-", relation: "ist", value: "-", qualifier: "-", direction: "none", system: null,
  keySlot: "subject", anchor: "", teachable: true, ...o,
});
const el = (id: string, core: boolean, text = "Der Median ist robust gegenüber Ausreißern"): ItemElement => ({ id, text, factIds: ["F-md"], core, kind: "fact" });
const cc = (text: string, fact: CheckFact) => details(cueContradictions(text, [fact]));
const Q = (o: Partial<ReturnType<typeof qualifierParts>>) => ({ inline: "", content: null, condition: null, example: null, scope: null, named: [], ...o });
const MEDIAN = F("F-md", { subject: "Der Median", value: "nicht anfällig für Ausreißer", keySlot: "value" });

// §1 conditions, examples, counts (Must 9)
console.log("P9b — conditions, examples, counts");
check("Must 9: a condition or a time is a condition — a leading „bei/während/nach/für“, a focus word before it, a span of time without a number; „6 Monate“ is content",
  ["bei der nächsten Messung", "während der Erhebung und vor allem während der Auswertung", "für kurze Zeit", "einige Wochen nach der Intervention", "nur bei großen Stichproben",
    "only for large samples", "during the first session", "in kleinen Stichproben"].every(isConditionText) && !["6 Monate", "rather than the raw scores", "Unterschied zum z-Test"].some(isConditionText));
check("Must 9: an example marker anywhere keeps a part non-core, mid-part too; an element opens as an example only with the marker first",
  isExampleText("Varianzheterogenität, Ausreißer durch bspw. Messfehler, Schiefe") && isExampleText("Ränge, Häufigkeiten u. a.") && isExampleText("Median, Modus etc.")
  && eq(qualifierParts("Varianzheterogenität, Ausreißer durch bspw. Messfehler, Schiefe"), Q({ example: "Varianzheterogenität, Ausreißer durch bspw. Messfehler, Schiefe" }))
  && !opensWithExample("robuste Maße, z. B. der Median") && opensWithExample("z. B. der Median") && !isExampleText("Beispielrechnung mit Rängen"));
check("Must 9: a card names a condition when it covers half its content words, inflected or in a compound („bei einer Folgemessung“ names „bei der nächsten Messung“)",
  namesCondition("Bei einer Folgemessung: Wie verhält sich die Reliabilität?", "bei der nächsten Messung") && namesCondition("Wie verändert sich der Wert nach der Intervention?", "einige Wochen nach der Intervention")
  && !namesCondition("Reliabilität – wie verhält sie sich?", "bei der nächsten Messung"));
check("Must 9: a cue names a count — a spelled-out count ≥ 2 or a digit before a word; „Ein Satz.“ and „Typ 2“ at the end do not",
  ["Was besagt X im Kern? Zwei bis drei Sätze.", "Nenne die beiden Folgen.", "Nenne die 2 Folgen kleiner Stichproben.", "Name the three stages."].every(namesCount)
  && !["Median – wie verhält er sich? Ein Satz.", "Welcher Fehler heißt Fehler vom Typ 2"].some(namesCount));
check("Must 9 (new check): a forward cue has at most one core element unless it names a count (`core_count`); non-core elements and a count pass",
  eq(codes(coreCountIssues("Median – wie verhält er sich? Ein Satz.", [el("E1", true), el("E2", true)])), ["core_count"])
  && !coreCountIssues("Median – wie verhält er sich? Ein Satz.", [el("E1", true), el("E2", false)]).length && !coreCountIssues("Median – Definition und Zweck? Zwei bis drei Sätze.", [el("E1", true), el("E2", true)]).length);
// §2 negation scope (Must 10 (1)): a negation in a sibling phrase, the RELATION word named in a question
console.log("P9b — negation scope");
const CI = F("F-ci", { type: "property", subject: "Konfidenzintervalle", relation: "werden berechnet", value: "nur aus nicht fehlenden Werten", keySlot: "value",
  anchor: "Konfidenzintervalle werden nur aus nicht fehlenden Werten berechnet." });
const TSTAT = F("F-t", { type: "property", subject: "Die Prüfgröße des t-Tests", relation: "wird bestimmt", value: "durch die Stichprobenstreuung", qualifier: "Unterschied zum z-Test; nicht durch die Populationsstreuung",
  keySlot: "value", anchor: "Unterschied zum z-Test: Die Prüfgröße wird nicht durch die Populationsstreuung bestimmt, sondern durch die Stichprobenstreuung." });
check("Must 10 (1): the negation's scope is the words after it in its clause, never a RELATION or SUBJECT word; a negated RELATION reaches into VALUE",
  eq(negatedWords(CI), ["fehlenden", "werten"]) && eq(negatedWords(TSTAT), ["populationsstreuung"]) && eq(negatedWords(MEDIAN), ["anfaellig", "ausreisser"])
  && eq(negatedWords(F("F-n", { subject: "Die Lernzeit", relation: "hat keinen Einfluss auf", value: "die Punktzahl" })), ["punktzahl"])
  && !negatedWords(F("F-nn", { subject: "Der Median", relation: "ist", value: "nicht nur robust, sondern auch einfach" })).length, [negatedWords(CI), negatedWords(TSTAT)]);
check("Must 10 (1): naming the RELATION word or the scope's head in a question contradicts nothing; asserting the scope does, a yes/no question asks",
  !cc("Konfidenzintervalle – aus welchen Werten werden sie berechnet? Ein Satz.", CI).length && !cc("Die Prüfgröße des t-Tests – wodurch wird sie bestimmt? Ein Satz.", TSTAT).length
  && !cc("Die Prüfgröße des t-Tests – wodurch wird sie im Unterschied zum z-Test bestimmt? Ein Satz.", TSTAT).length
  && eq(cc("Warum werden Konfidenzintervalle aus fehlenden Werten berechnet?", CI), ["F-ci: negation dropped"]) && !cc("Werden Konfidenzintervalle aus fehlenden Werten berechnet?", CI).length
  && eq(cc("Welche Streuung bestimmt die Prüfgröße, die Populationsstreuung?", TSTAT), ["F-t: negation dropped"]));
// §3 leaks (Must 10 (2)): function words and generic heads never leak alone; a cue word the cue may name gives no value away
console.log("P9b — leaks");
const LIMIT = F("F-lim", { type: "property", subject: "Der Stichprobenmittelwert", relation: "konvergiert", value: "gegen den Erwartungswert", keySlot: "value" });
const ADJ = F("F-adj", { type: "property", subject: "Die Kovarianz", relation: "wird bereinigt", value: "um den Einfluss der Kovariaten", keySlot: "value" });
const IQR = F("F-iqr", { subject: "Interquartilsabstand", value: "die Differenz zwischen drittem und erstem Quartil" });
check("Must 10 (2): a preposition never leaks; a subject word („Kovarianz“) never leaks a value word it only shares a stem with — the value word itself still does; P9d Must 5 (b), changed on purpose: one the SUBJECT holds whole („Interquartilsabstand“ ⊃ „Quartil“) is no leak either, the cue must name its SUBJECT",
  !valueLeaks("Gegen welchen Wert konvergiert der Stichprobenmittelwert? Ein Satz.", [LIMIT]).length && !valueLeaks("Die Kovarianz – worum wird sie bereinigt? Ein Satz.", [ADJ]).length
  && eq(valueLeaks("Um welche Kovariate wird die Kovarianz bereinigt?", [ADJ]), ["kovariaten"]) && !valueLeaks("Interquartilsabstand – was beschreibt er? Ein Satz.", [IQR]).length);
check("Must 10 (2): a generic head of a multi-word accept form („Reaktion“ of „konditionierte Reaktion“) is no single-token leak; the form as a phrase and its other words still are",
  !answerLeaks("Welche erlernte Angstreaktion folgt auf den Ton?", ["CR", "konditionierte Reaktion"]).length
  && answerLeaks("Welche konditionierte Reaktion folgt auf den Ton?", ["CR", "konditionierte Reaktion"]).length === 1
  && eq(answerLeaks("Welche Reaktion folgt auf den konditionierten Ton?", ["CR", "konditionierte Reaktion"]), ["kondit…"]) && eq(answerLeaks("Wie heißt die Reaktion?", ["Reaktion"]), ["reaktion"]));
// §4 terms (Must 10 (3))
console.log("P9b — one term, a hypernym");
check("Must 10 (3): an inflection of one term (`sameTermStem`) and a hypernym of a key (`hypernymOf`: a trailing part, a closed head) — never a minimal pair",
  sameTermStem("Varianz", "Varianzen") && sameTermStem("die Standardfehler", "Standardfehlers") && !sameTermStem("Varianz", "Kovarianz") && !sameTermStem("Varianz", "Varianz")
  && hypernymOf("Korrelation", "Scheinkorrelation") && hypernymOf("Test", "t-Test") && hypernymOf("ANOVA", "zweifaktorielle ANOVA") && hypernymOf("Mittelwert", "Stichprobenmittelwerte")
  && !hypernymOf("Varianz", "Kovarianz") && !hypernymOf("Standardabweichung", "Standardfehler") && !hypernymOf("t-Test", "t-Test"));
// §5 course lists (Should 5): a course list's step markers never label a member
console.log("P9b — course lists");
const step = (subject: string, value: string, keySlot = "subject") => ({ type: "sequence", keySlot, subject, value });
check("Should 5: a printed position is never part of a label; a course member whose SUBJECT only marks its step is labelled by a VALUE that is a name, else by nothing",
  memberLabelOf(step("1. Nominalskala", "")) === "Nominalskala" && memberLabelOf(step("2) Datenerhebung", "Stichprobe ziehen")) === "Datenerhebung"
  && memberLabelOf(step("bei signifikantem Ergebnis", "Ablehnung der Nullhypothese")) === "Ablehnung der Nullhypothese" && memberLabelOf(step("dann", "Poweranalyse")) === "Poweranalyse"
  && memberLabelOf(step("Folge", "Fehler 1. Art möglich, Irrtumswahrscheinlichkeit α")) === "" && memberLabelOf(step("bei nächster Messung", "die Werte an den Mittelwert angenähert")) === ""
  && memberLabelOf(step("1. Messung", "ohne Effekt")) === "Messung" && memberLabelOf(step("präoperationale Stufe", "2–7 Jahre")) === "präoperationale Stufe"
  && memberLabelOf({ type: "property", keySlot: "value", subject: "Folge", value: "Regression zur Mitte" }) === "Folge");
// §6 cue wording (Could H18): pasted SUBJECT field, two questions joined
console.log("P9b — cue wording");
check("Could: a SUBJECT pasted with its field's signs is a paraphrase; the subject in words is not; „Wie viele und welche …?“ asks two things",
  eq(details(pastedSubjectIssues("signifikant: (p < α) – was folgt daraus? Ein Satz.", [{ subject: "signifikant: (p < α)" }])), ["pasted SUBJECT „signifikant: (p < α)“"])
  && !pastedSubjectIssues("Ein signifikantes Ergebnis – was folgt daraus? Ein Satz.", [{ subject: "signifikant: (p < α)" }]).length
  && !pastedSubjectIssues("Median – wie verhält er sich? Ein Satz.", [{ subject: "Median" }]).length
  && eq(details(compoundCueIssues("Wie viele und welche Skalenniveaus gibt es?")), ["wie viele und welche"]) && compoundCueIssues("How many and which scales are there?").length === 1
  && !compoundCueIssues("Welche Skalenniveaus gibt es? Nenne sie in der richtigen Reihenfolge.").length);
// §7 core cues (Must 7): a two-facet core cue names what it asks
console.log("P9b — core cues");
const coreFact = (facet: string, subject = "Angststörung") => ({ facet, subject, relation: ":", value: "-" });
check("Must 7: a two-facet core (Clinical: definition and criteria) keeps the facets its cue names; a one-facet core always its one; ASKS in the request language (P9d Should 6: a one-facet core's ASKS too — its lone fact by its facet)",
  eq(coreCueFacets("Clinical", "Generalisierte Angststörung – Definition und Leitsymptome/-kriterien? Zwei bis drei Sätze."), ["definition", "criteria"])
  && eq(coreCueFacets("Clinical", "Generalisierte Angststörung – welche Leitsymptome? Zwei bis drei Sätze."), ["criteria"])
  && eq(coreCueFacets("Clinical", "Was besagt das Konzept der Angststörung im Kern? Zwei bis drei Sätze."), []) && eq(coreCueFacets("Construct", "Was besagt X im Kern?"), ["definition"])
  && eq(coreCueFacets("Method", "Bonferroni-Korrektur – Definition und Zweck? Zwei bis drei Sätze."), ["definition", "purpose"])
  && coreAsksOf("Clinical", [coreFact("definition"), coreFact("criteria")], "Angststörung", "german") === "Definition und Leitsymptome/-kriterien"
  && coreAsksOf("Clinical", [coreFact("criteria")], "Angststörung", "german") === "Leitsymptome/-kriterien"
  && coreAsksOf("Clinical", [coreFact("definition"), coreFact("criteria")], "Angststörung", "english") === "definition and leading symptoms or criteria"
  && coreAsksOf("Construct", [coreFact("definition", "Median")], "Median", "german") === "Definition");

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptitems checks passed (P9b)");
