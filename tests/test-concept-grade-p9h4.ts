// @suite conceptmatch
/**
 * Konzept-Lernen team engine — grading fairness after the ninth live run (P9h4 slot S3: Must 4 = SYS-4, Should 2 = SYS-7 and the
 * „vermehr*“ check of „Real-run findings — ninth live run (2026-10-03, width 6, the Hämatologie control)“), pure; a file of
 * conceptmatch. Run 9 graded three live keys unfairly — a letter key („<noun> A“: the English article „a“ emptied it, so
 * „<noun> B“ was correct and „A“ alone wrong), a zero key („<noun> 0“: „0“ no match, „Null“ a number refusal) and a polarity key
 * („negativ“: the slide's minus-sign form a closer term to the plus-sign term) — and 47 of 188 natural answers wrong instead of pending; it
 * dropped a verified line for „vermehrte …“ (no direction word). Test content: statistics (root rule 12) — Statistik I's
 * supermarkets A and B (UV/AV), measurement times, factor loadings with their signs, means, deviations, ranges, ANOVA. No
 * model, no database (the attempt grader is imported with an unused scratch URL).
 */
// SECTIONS (grep "^// §"):
//   §1 labels are words · §2 a key's own label alone · §3 letter frames · §4 lent lexicon forms and polarity signs ·
//   §5 closer terms · §6 natural near misses · §7 numbers in words and ranges · §8 directions and the knowledge side · §9 the attempt route
import os from "node:os";
import path from "node:path";
import type { ItemSecret, LexiconTerm, ModuleLexicon, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { checkSlots } from "../src/lib/concepts/concept-anchor";
import { gradeSet, numberedForms, overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { framesKey, frameShortOf, keyAmidCue, labelAnswer, letterFrameForms, trailingLabel } from "../src/lib/concepts/concept-match-frames";
import {
  headShared, inflectedPair, initialsOf, numberWordTo, rootShared, stemShared, unitTwin, withNumberWords, withRanges,
} from "../src/lib/concepts/concept-match-natural";
import { directionsOf, normalizeDe } from "../src/lib/concepts/concept-normalize";
import { isLabel, isMinimalPair, labelSwap, prepare, textTokens, withoutArticle, withPolarity } from "../src/lib/concepts/concept-term-forms";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const term = (id: string, label: string, forms: string[] = [], ownerId = id): LexiconTerm => ({ id, ownerKind: "fact", ownerId, label, forms, slotType: "term" });
const key = (label: string, o: { accept?: string[]; pending?: string[]; ownerId?: string; slotType?: TermKey["slotType"] } = {}): TermKey => ({
  label, ownerId: o.ownerId ?? `fact:${label}`, slotType: o.slotType ?? "term", pending: o.pending ?? [],
  accept: [{ form: label, origin: "key" }, ...(o.accept ?? []).map((form) => ({ form, origin: "page" as const }))],
});
/** Code's grade, then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, cue: string | null = null, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue }), cue);
const v = (answer: string, k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => { const g = via(answer, k, cue, ctx); return g.verdict === "wrong" ? `wrong:${g.refusal}` : g.verdict; };
const grades = (answers: string[], k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => answers.map((a) => v(a, k, cue, ctx));

// §1 labels are words
console.log("P9h4 §1 — a one-letter label is a word; only the English article „a“ goes");
check("prepare keeps the label of „Hypothese A“, „Faktor-A-Effekt“, „A und B“ and a lower-case „stichprobe a“; „a priori“ stays",
  eq(prepare("Hypothese A").content, ["hypothese", "a"]) && eq(prepare("Faktor-A-Effekt").content, ["faktor", "a", "effekt"])
  && eq(prepare("A und B").content, ["a", "b"]) && eq(prepare("stichprobe a").content, ["stichprobe", "a"]) && eq(prepare("a priori").tokens, ["a", "priori"]));
check("…the article goes before a word: „a test“, „A test of variance“, „the mean of a sample“; a capital „A“ after a word stays",
  eq(prepare("a test").tokens, ["test"]) && eq(prepare("A test of variance").tokens, ["test", "of", "variance"])
  && eq(textTokens("the mean of a sample", false), ["the", "mean", "of", "sample"]) && eq(prepare("Typ A Verteilung").tokens, ["typ", "a", "verteilung"]),
  [prepare("A test of variance").tokens, textTokens("the mean of a sample", false)]);
check("withoutArticle on raw text: „Supermarkt A, B“, „Gruppe A ist größer“ keep it; „a sample“ loses it",
  withoutArticle("Supermarkt A, B") === "Supermarkt A, B" && withoutArticle("Gruppe A ist größer") === "Gruppe A ist größer" && withoutArticle("a sample") === " sample");
check("isLabel: one letter, two letters no function word, Roman to XII, whole numbers; „in“, „an“, decimals none",
  ["a", "b", "ab", "ii", "xii", "0", "13"].every(isLabel) && !["in", "an", "0.5", "abc", "xiii"].some(isLabel));
check("labelSwap: swap for „Stichprobe B“ / „Stichprobe A“ and „Supermarkt AB“ / „Supermarkt A“, lookalike for O / 0, respelled for „Typ 1“ / „Typ I“, none for two numbers",
  labelSwap(prepare("Stichprobe B"), prepare("Stichprobe A")) === "swap" && labelSwap(prepare("Supermarkt AB"), prepare("Supermarkt A")) === "swap"
  && labelSwap(prepare("Messzeitpunkt O"), prepare("Messzeitpunkt 0")) === "lookalike" && labelSwap(prepare("Typ 1"), prepare("Typ I")) === "respelled"
  && labelSwap(prepare("Messzeitpunkt 1"), prepare("Messzeitpunkt 2")) === null && labelSwap(prepare("Faktor A"), prepare("Faktoren")) === null);
check("…a label swap is a minimal pair for the authoring screen too (`isMinimalPair`), never the O for a zero",
  isMinimalPair("Hypothese B", "Hypothese A") && isMinimalPair("Faktor-B-Effekt", "Faktor-A-Effekt") && !isMinimalPair("Messzeitpunkt O", "Messzeitpunkt 0"));

// §2 a key's own label alone
console.log("P9h4 §2 — a key's trailing label alone is a short answer; another label a minimal pair (run 9's L17, L18)");
const SM = key("Supermarkt A"), SM_CUE = "In welchem Supermarkt läuft die Hintergrundmusik?";
check("„Supermarkt A“: „A“, „a“, „Supermarkt A“ correct (run 9's L17: „A“ a closer term)", eq(grades(["A", "a", "Supermarkt A", "supermarkt a"], SM, SM_CUE), ["correct", "correct", "correct", "correct"]));
check("…„Supermarkt B“ (run 9's L17: correct, one edit), „Supermarkt AB“, „Supermarkt 0“, „B“, „AB“ wrong, a minimal pair",
  eq(grades(["Supermarkt B", "Supermarkt AB", "Supermarkt 0", "B", "AB"], SM, SM_CUE), Array(5).fill("wrong:minimal_pair")), grades(["Supermarkt B", "Supermarkt AB", "Supermarkt 0", "B", "AB"], SM, SM_CUE));
const MZ = key("Messzeitpunkt 0"), MZ_CUE = "Zu welchem Messzeitpunkt wird die Baseline erhoben?";
check("„Messzeitpunkt 0“: „0“ (run 9's L18: no match), „Null“, „Messzeitpunkt Null“ (a number refusal) correct",
  eq(grades(["0", "Null", "Messzeitpunkt Null", "Messzeitpunkt 0"], MZ, MZ_CUE), Array(4).fill("correct")));
check("…„1“, „Messzeitpunkt 1“ the number refusal; „AB“ a minimal pair", eq(grades(["1", "Messzeitpunkt 1", "AB"], MZ, MZ_CUE), ["wrong:number", "wrong:number", "wrong:minimal_pair"]));
check("…the letter O for its zero wrong and no near miss („Messzeitpunkt O“, „O“; also where the cue names no „Messzeitpunkt“): an override may be tapped, the micro-grader never asked",
  eq(grades(["Messzeitpunkt O", "O"], MZ, MZ_CUE), ["wrong:no_match", "wrong:no_match"]) && v("Messzeitpunkt O", MZ, "Wann wird die Baseline erhoben?") === "wrong:no_match"
  && overrideAllowed(via("Messzeitpunkt O", MZ, MZ_CUE), "reverse_cue", false).allowed);
check("…a deck-specific ACCEPT form passes it („Messzeitpunkt O“ printed by the slide)",
  eq(grades(["Messzeitpunkt O", "O"], key("Messzeitpunkt 0", { accept: ["Messzeitpunkt O"] }), MZ_CUE), ["correct", "correct"]));
check("a whole form or its label in the other numeral: „Typ 1“, „1“ for „Typ I“ correct, „Typ II“ a minimal pair",
  eq(grades(["Typ 1", "1", "Typ I", "Typ II"], key("Typ I")), ["correct", "correct", "correct", "wrong:minimal_pair"]));
check("a label in mid-form answers nothing alone („A“ for „Faktor-A-Effekt“); trailingLabel reads the end only",
  v("A", key("Faktor-A-Effekt")) === "wrong:no_match" && trailingLabel(prepare("Faktor-A-Effekt")) === null && trailingLabel(prepare("Supermarkt AB")) === "ab");
check("labelAnswer: correct, swap, lookalike, null for two numbers and for more than a label",
  labelAnswer([prepare("a")], [prepare("Supermarkt A")]) === "correct" && labelAnswer([prepare("c")], [prepare("Supermarkt A")]) === "swap"
  && labelAnswer([prepare("o")], [prepare("Messzeitpunkt 0")]) === "lookalike" && labelAnswer([prepare("2")], [prepare("Messzeitpunkt 0")]) === null
  && labelAnswer([prepare("Markt A")], [prepare("Supermarkt A")]) === null);
check("a number key keeps the number rule („Phase 2“, slotType number: „2“ correct, „3“ the number refusal)",
  v("2", key("Phase 2", { slotType: "number" })) === "correct" && v("3", key("Phase 2", { slotType: "number" })) === "wrong:number");

// §3 letter frames
console.log("P9h4 §3 — letter frames: members by their labels, frame members beyond 1–12");
check("numberedForms: a letter frame by its labels („Supermarkt A“ … , „Bedingung A“ … „Bedingung 0“), a tailed one by head and label; numbered frames as before",
  eq(numberedForms(["Supermarkt A", "Supermarkt B"]), [["A"], ["B"]]) && eq(numberedForms(["Bedingung A", "Bedingung B", "Bedingung AB", "Bedingung 0"]), [["A"], ["B"], ["AB"], ["0"]])
  && eq(numberedForms(["Faktor-A-Effekt", "Faktor-B-Effekt"]), [["Faktor A"], ["Faktor B"]]) && eq(numberedForms(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme"]), [["Typ I", "Typ 1"], ["Typ II", "Typ 2"]]));
check("…no frame: other words, a repeated label, one label", eq(letterFrameForms(["Mittelwert", "Median"]), [[], []]) && eq(letterFrameForms(["Faktor A", "Kovariate B"]), [[], []])
  && eq(letterFrameForms(["Gruppe A", "Gruppe A"]), [[], []]) && eq(letterFrameForms(["Gruppe A"]), [[]]));
const SET = (labels: string[]) => ({ ordered: false, members: labels.map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `m${i}` })) });
check("gradeSet: „A und B“ recalls the two supermarkets; „B“ alone partial", gradeSet("A und B", SET(["Supermarkt A", "Supermarkt B"]), { cue: "In welchen Supermärkten wird gemessen?" }).verdict === "correct"
  && gradeSet(["B"], SET(["Supermarkt A", "Supermarkt B"])).verdict === "partial");
check("…„A, B, AB, 0“ the four conditions; an O for the zero is no hit", gradeSet(["A", "B", "AB", "0"], SET(["Bedingung A", "Bedingung B", "Bedingung AB", "Bedingung 0"])).verdict === "correct"
  && eq(gradeSet(["A", "B", "AB", "O"], SET(["Bedingung A", "Bedingung B", "Bedingung AB", "Bedingung 0"])).hits, [true, true, true, false]));
const FA = key("Faktor-A-Effekt", { accept: ["Faktor A"] }), FA_CUE = "Welcher Haupteffekt wird signifikant?";
check("framesKey on a letter frame member: „Faktor A“, „Faktor-A-Effekt“ correct; „Faktor B“, „Faktor-B-Effekt“, „Faktor 1“ a minimal pair",
  frameShortOf("Faktor-A-Effekt", "Faktor A") && eq(grades(["Faktor A", "Faktor-A-Effekt"], FA, FA_CUE), ["correct", "correct"])
  && eq(grades(["Faktor B", "Faktor-B-Effekt", "Faktor 1"], FA, FA_CUE), Array(3).fill("wrong:minimal_pair")));
check("…a member's number beyond 12 („Item-13-Ladung“ with „Item 13“): read by it; „Item 14“ not", frameShortOf("Item-13-Ladung", "Item 13")
  && framesKey("Item 13", key("Item-13-Ladung", { accept: ["Item 13"] }), "Welche Ladung ist negativ?") && !framesKey("Item 14", key("Item-13-Ladung", { accept: ["Item 13"] }), "Welche Ladung ist negativ?"));

// §4 lent lexicon forms and polarity signs
console.log("P9h4 §4 — a key lends its lexicon term's forms; a polarity sign is its word (run 9's L20)");
check("withPolarity: „Ladung-“ → „Ladung negativ“, „Ladung+“ → „Ladung positiv“, at a text's end or before a closing bracket",
  withPolarity("Ladung-") === "Ladung negativ" && withPolarity("Ladung+") === "Ladung positiv" && withPolarity("negativ (Ladung-)") === "negativ (Ladung negativ)"
  && withPolarity("Ladung+, Ladung-") === "Ladung positiv, Ladung negativ");
check("…never an elided or broken compound or a sum: „Prä- und Posttest“, „Kurz-, Mittel- und Langzeiteffekte“, „Ein-/Ausgangsmessung“, „Mittelwert-(SD-) Tabelle“, „Gruppe A+B“",
  ["Prä- und Posttest", "Kurz-, Mittel- und Langzeiteffekte", "Ein-/Ausgangsmessung", "Mittelwert-(SD-) Tabelle", "Gruppe A+B", "Varianz- Analyse"].every((s) => withPolarity(s) === s));
const LOAD: ModuleLexicon = { moduleCode: "M24", terms: [term("t-neg", "negativ", ["Ladung-", "d", "geladen", "v"], "f-neg"), term("t-pos", "positiv geladen", ["Ladung+", "D", "geladen"], "f-pos")] };
const NEG = key("negativ", { ownerId: "f-neg" }), NEG_CUE = "Welches Vorzeichen hat die Ladung von Item 3?";
check("key „negativ“ lends its term's „Ladung-“: „Ladung-“, „Ladung negativ“, „Ladung-negativ“, „negativ (Ladung-)“ correct",
  eq(grades(["Ladung-", "Ladung negativ", "Ladung-negativ", "negativ (Ladung-)"], NEG, NEG_CUE, { lexicon: LOAD }), Array(4).fill("correct")),
  grades(["Ladung-", "Ladung negativ", "Ladung-negativ", "negativ (Ladung-)"], NEG, NEG_CUE, { lexicon: LOAD }));
check("…„Ladung+“, „positiv“ a minimal pair; „D“, „d“, „geladen“ (a form another term claims) never lent: the other term's; a one-letter form („v“) never lent",
  eq(grades(["Ladung+", "positiv", "D", "d", "geladen", "v"], NEG, NEG_CUE, { lexicon: LOAD }), ["wrong:minimal_pair", "wrong:minimal_pair", "wrong:closer_term", "wrong:closer_term", "wrong:closer_term", "wrong:no_match"]),
  grades(["Ladung+", "positiv", "D", "d", "geladen", "v"], NEG, NEG_CUE, { lexicon: LOAD }));
check("…without the lexicon „Ladung-“ reads „negativ“ beside the cue's „Ladung“, under another cue it goes to the micro-grader; „Ladung+“ stays a minimal pair",
  eq(grades(["Ladung-", "Ladung+"], NEG, NEG_CUE), ["correct", "wrong:minimal_pair"]) && eq(grades(["Ladung-", "Ladung+"], NEG, "Welches Vorzeichen hat sie?"), ["pending", "wrong:minimal_pair"]),
  [grades(["Ladung-", "Ladung+"], NEG, NEG_CUE), grades(["Ladung-", "Ladung+"], NEG, "Welches Vorzeichen hat sie?")]);

// §5 closer terms
console.log("P9h4 §5 — no closer term amid the cue's words or without a word");
const CG = key("Kontrollgruppe"), CG_CUE = "Welche Gruppe erhält das Placebo?", CG_LEX = { lexicon: [term("t-eg", "Experimentalgruppe"), term("t-d", "Cohens d", ["d"])] };
check("an echoed compound part goes: „Placebo-Kontrollgruppe“ correct (keyAmidCue holds); „Experimentalgruppe“ a closer term ([P9h5b, call 5] of no list: the micro-grader's)",
  v("Placebo-Kontrollgruppe", CG, CG_CUE, CG_LEX) === "correct" && gradeTerm("Experimentalgruppe", CG, { ...CG_LEX, cue: CG_CUE }).refusal === "closer_term"
  && v("Experimentalgruppe", CG, CG_CUE, CG_LEX) === "pending"
  && keyAmidCue(prepare("Placebo-Kontrollgruppe"), [prepare("Kontrollgruppe")], prepare(CG_CUE)) && !keyAmidCue(prepare("Experimentalgruppe"), [prepare("Kontrollgruppe")], prepare(CG_CUE)));
const DOWN = key("↓", { slotType: "other" }), DOWN_CUE = "In welche Richtung verändert sich der Standardfehler, wenn n wächst?";
check("an answer without a word of ≥ 3 letters names another term only exactly: „e“, „↑“ no match (run 9: a closer term by one letter), „d“ the term ([P9h5b, call 5] the micro-grader's)",
  v("e", NEG, NEG_CUE, CG_LEX) === "wrong:no_match" && v("↑", DOWN, DOWN_CUE, CG_LEX) === "wrong:no_match"
  && gradeTerm("d", NEG, { ...CG_LEX, cue: NEG_CUE }).closer?.label === "Cohens d" && v("d", NEG, NEG_CUE, CG_LEX) === "pending");

// §6 natural near misses
console.log("P9h4 §6 — natural answers go to the micro-grader; counter-answers stay wrong (SYS-7)");
const AM = key("arithmetisches Mittel"), AM_CUE = "Wie heißt die Summe aller Werte geteilt durch ihre Anzahl?";
check("„Mittelwert“, „arithmetischer Mittelwert“ for „arithmetisches Mittel“ pending (run 9's stats probe: wrong); „Median“, „Durchschnittsrang“ wrong",
  eq(grades(["Mittelwert", "arithmetischer Mittelwert", "Median", "Durchschnittsrang"], AM, AM_CUE), ["pending", "pending", "wrong:no_match", "wrong:no_match"]));
check("stemShared: a stem with a short rest, both rests endings, both rests one head",
  stemShared("mittelwert", "mittel") && stemShared("arithmetischer", "arithmetisches") && stemShared("faktorenanalyse", "faktoranalyse")
  && stemShared("haeufigkeitspolygon", "haeufigkeitsverteilungspolygon") && stemShared("stochastik", "stochastisch"));
check("…never a long rest or two heads (P9g's pins kept): „Signifikanzniveau“/„Signifikanz“, „Standardabweichung“/„Standardisierung“, „Exponentialfunktion“/„Exponentialverteilung“, „Stichprobenkennwert“/„Stichprobenverteilung“, „hypothetisch“/„Hypothesentest“",
  !stemShared("signifikanzniveau", "signifikanz") && !stemShared("standardabweichung", "standardisierung") && !stemShared("exponentialfunktion", "exponentialverteilung")
  && !stemShared("stichprobenkennwert", "stichprobenverteilung") && !stemShared("hypothetisch", "hypothesentest") && !stemShared("normalitaet", "normalisierung"));
check("headShared: the modifier dropped, one modifier extending the other, a modifier of the cue's (either number), a one-word key's new modifier",
  headShared("verteilung", "normalverteilung", true, []) && headShared("zufallsstichprobenumfang", "stichprobenumfang", true, [])
  && headShared("mittelwertsvergleich", "vergleich", false, ["mittelwerte"]) && headShared("zweistichprobentest", "stichprobentest", true, []));
check("…not a new modifier of its own on a two-word key, not another modifier („Stichprobenverteilung“ for „Normalverteilung“), not the cue's word swapped into a compound („Streuungsfehler“ for „Standardfehler“), not a short shared tail",
  !headShared("kontrastvergleich", "vergleich", false, ["mittelwerte"]) && !headShared("stichprobenverteilung", "normalverteilung", true, ["verteilung"])
  && !headShared("streuungsfehler", "standardfehler", true, ["streuung"]) && !headShared("varianztest", "mediantest", true, []));
check("an inflected key word of five letters („Alphas“ for „Alpha“) goes to the micro-grader; inflectedPair reads endings only",
  v("Alphas", key("Alpha"), "Wie heißt das Signifikanzniveau?") === "pending" && inflectedPair("alphas", "alpha") && !inflectedPair("alphabet", "alpha") && !inflectedPair("alpha", "alpha"));
check("rootShared reads two words written together and never a word the key negates",
  rootShared(["zufalls", "stichprobe"], [prepare("Zufallsstichproben")], (p) => p.content, []) && !rootShared(["median"], [prepare("arithmetisches Mittel")], (p) => p.content, []));
check("counter-answers stay wrong: „Signifikanzniveau“, „Standardabweichung“ for „Standardisierung“, „Exponentialfunktion“, „Stichprobenverteilung“ for „Normalverteilung“, „Heteroskedastizität“",
  v("Signifikanzniveau", key("Signifikanz")) === "wrong:no_match" && v("Standardabweichung", key("Standardisierung")) === "wrong:no_match"
  && v("Exponentialfunktion", key("Exponentialverteilung")) === "wrong:no_match" && v("Stichprobenverteilung", key("Normalverteilung"), "Welche Verteilung ist symmetrisch?") === "wrong:no_match"
  && v("Heteroskedastizität", key("Homoskedastizität")) === "wrong:minimal_pair");
check("initials: „UV“ for „Unabhängige Variable“, „SD“ (its English twin) and „Std“ for „Standardabweichung“ pending; „AV“, „SE“ wrong",
  eq(grades(["UV", "AV"], key("Unabhängige Variable"), "Welche Variable wird systematisch variiert?"), ["pending", "wrong:no_match"])
  && eq(grades(["SD", "Std", "SE"], key("Standardabweichung"), "Wie heißt die Wurzel aus der Varianz?"), ["pending", "pending", "wrong:no_match"]));
check("…an acronym ending in the key's acronym form: „rmANOVA“ for „Varianzanalyse“ (pending „ANOVA“) pending; „Kovarianzanalyse“ a minimal pair",
  eq(grades(["rmANOVA", "Kovarianzanalyse"], key("Varianzanalyse", { pending: ["ANOVA"] }), "Welches Verfahren vergleicht mehrere Mittelwerte?"), ["pending", "wrong:minimal_pair"])
  && initialsOf(prepare("UV"), [prepare("Unabhängige Variable")]) && !initialsOf(prepare("Mittel"), [prepare("Mittelwert")]));

// §7 numbers in words and ranges
console.log("P9h4 §7 — number words as digits, a range in words, a unit in another case");
const P5 = key("5 %", { slotType: "number" }), P5_CUE = "Wie hoch ist das übliche Signifikanzniveau?";
check("„fünf Prozent“ for „5 %“ correct (run 9's stats probe: a number refusal); „sechs Prozent“, „0,05“ the number refusal",
  eq(grades(["fünf Prozent", "5 Prozent", "sechs Prozent", "0,05"], P5, P5_CUE), ["correct", "correct", "wrong:number", "wrong:number"]));
const R2030 = key("20 - 30 %", { slotType: "number" }), R_CUE = "Um wie viel Prozent soll das Screening die Sterblichkeit senken?";
check("„zwischen 20 und 30 %“, „20 bis 30 Prozent“, „von 20 bis 30 %“, „zwischen zwanzig und dreißig Prozent“ for „20 - 30 %“ correct; „zwischen 20 und 40 %“, „20 %“ wrong",
  eq(grades(["zwischen 20 und 30 %", "20 bis 30 Prozent", "von 20 bis 30 %", "zwischen zwanzig und dreißig Prozent", "zwischen 20 und 40 %", "20 %"], R2030, R_CUE),
    ["correct", "correct", "correct", "correct", "wrong:number", "wrong:number"]));
check("„zwischen -1 und 1“, „von -1 bis 1“ for „−1 bis +1“ correct; „zwischen 0 und 1“ wrong", eq(grades(["zwischen -1 und 1", "von -1 bis 1", "zwischen 0 und 1"],
  key("−1 bis +1", { slotType: "number" }), "Welchen Wertebereich hat der Korrelationskoeffizient?"), ["correct", "correct", "wrong:number"]));
check("„in 10 Jahren“, „zehn Jahre“ for „10 Jahre“ correct (no negating „in-“, a unit in its dative); „10 Monaten“, „12 Jahre“ wrong",
  eq(grades(["in 10 Jahren", "zehn Jahre", "10 Monaten", "12 Jahre"], key("10 Jahre", { slotType: "number" }), "Über welchen Zeitraum wird verglichen?"),
    ["correct", "correct", "wrong:no_match", "wrong:number"]));
check("withNumberWords, withRanges, unitTwin, numberWordTo as units", eq(withNumberWords(prepare("zwölf Items"))?.tokens, ["12", "items"]) && withNumberWords(prepare("Nullhypothese")) === null
  && eq(withRanges(prepare("zwischen 2 und 4 Faktoren")).tokens, ["2-4", "faktoren"]) && eq(withRanges(prepare("von 2 bis 4")).tokens, ["2-4"])
  && unitTwin("jahren", "jahre") && unitTwin("tag", "tage") && !unitTwin("monaten", "jahre") && numberWordTo(prepare("sieben"), [prepare("7 Faktoren")]));

// §8 directions and the knowledge side
console.log("P9h4 §8 — „nach unten/oben“, „runter“ and „vermehrt“ state directions; a layout none");
check("key „↓“: „nach unten“, „runter“ correct (run 9's L35: wrong); „nach oben“ wrong", eq(grades(["nach unten", "runter", "nach oben"], DOWN, DOWN_CUE), ["correct", "correct", "wrong:no_match"]));
check("directionsOf: „vermehrte Ausreißer“ up, „nach oben“ up, „nach unten“ down; „Vermehrung“, „von oben nach unten“ none",
  eq([...directionsOf(normalizeDe("vermehrte Ausreißer bei kleinen Stichproben"))], ["up"]) && eq([...directionsOf(normalizeDe("Abweichungen nach oben"))], ["up"])
  && eq([...directionsOf(normalizeDe("nach unten"))], ["down"]) && directionsOf(normalizeDe("Vermehrung der Stichprobe")).size === 0
  && directionsOf(normalizeDe("Werte von oben nach unten lesen")).size === 0);
{
  const ctx = { names: { names: new Set<string>(), groups: [] }, pageText: "", pageTitle: "Ausreißer", heading: null };
  const anchor = "vermehrte Ausreißer bei kleinen Stichproben";
  const fact = (value: string, direction: "up" | "none") => ({ subject: "Ausreißer", relation: ":", value, qualifier: "", direction, system: null, type: "definition" });
  const codes = (value: string, direction: "up" | "none") => checkSlots(fact(value, direction), anchor, ctx).reasons.map((r) => r.code);
  check("checkSlots: an anchor „vermehrte …“ with DIRECTION up passes (run 9's p36: direction_mismatch up≠none); its words kept with none pass; a slot dropping it a mismatch",
    eq(codes("vermehrte Ausreißer bei kleinen Stichproben", "up"), []) && eq(codes("vermehrte Ausreißer bei kleinen Stichproben", "none"), [])
    && codes("Ausreißer bei kleinen Stichproben", "none").includes("direction_mismatch"),
    [codes("vermehrte Ausreißer bei kleinen Stichproben", "up"), codes("Ausreißer bei kleinen Stichproben", "none")]);
}

// §9 the attempt route
async function attemptRoute() {
  console.log("P9h4 §9 — the attempt route: every key one micro task, code's reading its hint");
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-grade-p9h4-never-queried.db")}`;   // the grader's module builds a client; never queried
  const { gradeAnswer } = await import("../src/lib/concepts/concept-attempt-grade");
  type Item = Parameters<typeof gradeAnswer>[0];
  const run = (k: TermKey, cue: string, text: string) => gradeAnswer({ id: "I1", family: "reverse_cue", form: null, text: cue } as unknown as Item,
    { family: "reverse_cue", key: k } as ItemSecret, { text } as Parameters<typeof gradeAnswer>[2], { lexicon: LOAD as never, exp: 0, chainLast: false });
  const right = [run(SM, SM_CUE, "A"), run(MZ, MZ_CUE, "Null"), run(NEG, NEG_CUE, "Ladung-")];
  const read = (g: (typeof right)[number]) => [g.status, g.grader, (g.codeResult as { verdict?: string }).verdict].join();   // [owner, 2026-10-23] the AI's; code's reading
  check("„A“, „Null“, „Ladung-“ read correct by code, the AI's to grade", right.every((g) => read(g) === "pending,micro,correct"), right.map(read));
  const wrong = [run(SM, SM_CUE, "Supermarkt B"), run(NEG, NEG_CUE, "Ladung+")], o = run(MZ, MZ_CUE, "Messzeitpunkt O");
  check("…„Supermarkt B“, „Ladung+“ read wrong; [owner, 2026-10-19] „Messzeitpunkt O“ (no_match) the micro-grader's",
    wrong.every((g) => read(g) === "pending,micro,wrong") && o.status === "pending" && o.task?.role === "grader_micro", [...wrong, o].map(read));
  const near = run(AM, AM_CUE, "Mittelwert");
  check("…„Mittelwert“ pending with ONE micro task of type term", near.status === "pending" && near.task?.role === "grader_micro" && (near.task as { type?: string }).type === "term", [near.status, near.task]);
}

async function main() {
  await attemptRoute();
  if (failures) {
    console.error(`\nconceptmatch (P9h4): ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptmatch (P9h4): all checks passed (labels, letter frames, lent forms, closer terms, near misses, numbers, directions)");
}
void main();
