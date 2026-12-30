// @suite conceptitems
// Konzept-Lernen team engine — check 13 after runs 12–13 (P9h6 part A, item 9 = run-13 S4): a keyless reverse cue, page abbreviations, negation scope; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Runs 12–13 judged; run 14 parked … → P9h6 part A now (BINDING)“, item 9;
 * archive/scratch/judge-run13-result.json K13-2, IT13-1, ACC13-3). Check 13 (`concept-item-checks.ts › cueContradictions`) retired two
 * right cues of run 13 in code: R3 (#10, 1gtwdmcu) „Welches Merkmal erfasst die Auswirkung der gezielten Veränderung der unabhängigen
 * Variable?“ on p28's „Abhängige Variable: misst den Effekt der Variation der UV“ (a clear wrong retirement: its „unabhängigen“ paired
 * with the hidden key), and R5 (#30), whose „Teilnehmerinnen“ read as a dropped „Nicht-“ although the QUALIFIER names them (run 10's
 * BfS item carried the same flag). Every fix must hold on any lecture; the pins are Statistik I's own lines and statistics shapes.
 *   §1 a reverse cue reads its fact without its key slot (`o.reverse`): R3 passes, so does a cue naming the key's counterpart
 *      (UV, t-Test für abhängige Stichproben) — the key alone is the blind check's; the VALUE keeps its pairs, its directions, its
 *      comparisons, an arrow RELATION its causal rule, a negation its scope. Without options the forward reading holds as before.
 *   §2 every cue form reads an abbreviation of its fact as a page spells it („→ Unabhängige Variable (UV)“, `o.pages`): the
 *      swapped „… der Variation der abhängigen Variable?“ fails; an expansion never pairs with a word the fact prints (run 10's
 *      forward „Abhängige Variable – …“ on „abhängig: …“); a bracket whose words do not spell it, and no page, expand nothing.
 *   §3 a negated scope word that another slot states un-negated is no dropped negation (R5's shape); a real drop still fails, a
 *      negated RELATION still reaches into VALUE, an absence noun outside `CUE_ABSENCE` keeps run 12's R17 shape retired.
 *   §4 `concept-item-drafts.ts › checkCueDraft` passes `{ reverse, pages }`: a reverse cue, a forward cue and a core cue on
 *      Statistik I's p28; the other drafts keep the default.
 *   §5 [owner, 2026-10-20] a cue naming both words of a pair swaps neither when another fact of the item prints the other word
 *      (a contrast); naming only the other, or one fact alone, still fails.
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 the keyless reverse reading · §2 page abbreviations · §3 negation scope · §4 the cue drafts · §5 a contrast names both sides
import { cueContradictions, type CheckFact, type ItemIssue } from "../src/lib/concepts/concept-item-checks";
import { checkCueDraft, checkClosedDraft } from "../src/lib/concepts/concept-item-drafts";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const details = (xs: readonly ItemIssue[]) => xs.filter((x) => x.code === "cue_contradicts").map((x) => x.detail);
/** A fact as check 13 reads it (statistics only). */
const F = (id: string, o: Partial<CheckFact> = {}): CheckFact => ({
  id, type: "definition", subject: "-", relation: ":", value: "-", qualifier: "", direction: "none", system: null, keySlot: "subject", anchor: "", ...o,
});
/** Statistik I, lecture 1, p28 (slides-5: the Wingdings arrow is „→“). */
const P28 = [
  "VARIABLEN IN DER PSYCHOLOGIE", "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei", "Experimenten)",
  "§ unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable", "erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)",
  "→ Unabhängige Variable (UV)", "§ abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A", "und B) oder beschreibt das interessierende Merkmal",
  "→ Abhängige Variable (AV)",
].join("\n");
const AV = F("F-av", { subject: "Abhängige Variable", value: "misst den Effekt der Variation der UV", anchor: "abhängig: misst den Effekt der Variation der UV" });
const UV = F("F-uv", { subject: "Unabhängige Variable", value: "wird systematisch variiert bzw. als Ursache für eine andere Variable erfasst" });
const R3 = "Welches Merkmal erfasst die Auswirkung der gezielten Veränderung der unabhängigen Variable?";
const SWAP = "Welches Merkmal erfasst die Auswirkung der gezielten Variation der abhängigen Variable?";
const rev = (text: string, f: CheckFact, pages: readonly string[] = [P28]) => details(cueContradictions(text, [f], { reverse: true, pages }));
const fwd = (text: string, f: CheckFact, pages: readonly string[] = [P28]) => details(cueContradictions(text, [f], { pages }));
const plain = (text: string, f: CheckFact) => details(cueContradictions(text, [f]));

// §1 the keyless reverse reading
console.log("P9h6 §1 — a reverse cue reads its fact without its key slot");
check("run 13's R3 (#10, 1gtwdmcu) passes as a reverse cue, with or without p28; read forward (no options) it still pairs with the SUBJECT",
  !rev(R3, AV).length && !rev(R3, AV, []).length && eq(plain(R3, AV), ["F-av: unabhaengigen/abhaengige"]), [rev(R3, AV), plain(R3, AV)]);
check("the mirror: a UV reverse cue naming „abhängige Variable“ passes (its pair was with the hidden key „Unabhängige Variable“); forward it pairs",
  !rev("Welche Variable wird systematisch variiert, um ihre Wirkung auf die abhängige Variable zu erfassen?", UV).length
  && eq(plain("Welche Variable wird systematisch variiert, um ihre Wirkung auf die abhängige Variable zu erfassen?", UV), ["F-uv: abhaengige/unabhaengige"]));
const TTEST = F("F-tt", { subject: "t-Test für abhängige Stichproben", value: "vergleicht zwei Messungen derselben Personen" });
const TT_CUE = "Welcher Test vergleicht zwei Messungen derselben Personen – anders als bei unabhängigen Stichproben?";
check("the same shape without an abbreviation: „… anders als bei unabhängigen Stichproben?“ passes for „t-Test für abhängige Stichproben“ (the pair was with the key)",
  !rev(TT_CUE, TTEST).length && eq(plain(TT_CUE, TTEST), ["F-tt: unabhaengigen/abhaengige"]), [rev(TT_CUE, TTEST), plain(TT_CUE, TTEST)]);
const PWERT = F("F-p", { subject: "p-Wert", value: "wird zweiseitig berechnet" });
check("the VALUE keeps its pairs: „p-Wert: wird zweiseitig berechnet“ with „Welcher Kennwert wird einseitig berechnet?“ still fails",
  eq(rev("Welcher Kennwert wird einseitig berechnet?", PWERT), ["F-p: einseitig/zweiseitig"]), rev("Welcher Kennwert wird einseitig berechnet?", PWERT));
const SE = F("F-se", { type: "direction", subject: "Standardfehler", relation: "sinkt", value: "mit wachsendem Stichprobenumfang", direction: "down" });
const SIG = F("F-sig", { type: "criterion", subject: "signifikant", value: "p < .05" });
const ARROW = F("F-arrow", { type: "result", subject: "Lernzeit", relation: "→", value: "Klausurpunktzahl" });
check("…its directions, comparisons and an arrow RELATION's causal rule too (the runs 7–12 pins, read keyless)",
  eq(rev("Welche Größe steigt mit wachsendem Stichprobenumfang?", SE), ["F-se: direction up≠down", "F-se: steigt/sinkt"])
  && eq(rev("Wie heißt ein Ergebnis mit p > .05?", SIG), ["F-sig: p > 0.05"]) && !rev("Wie heißt ein Ergebnis mit p < .05?", SIG).length
  && eq(rev("Was verursacht eine höhere Klausurpunktzahl?", ARROW), ["F-arrow: causal"]) && !rev("Womit hängt die Klausurpunktzahl zusammen?", ARROW).length,
  [rev("Was verursacht eine höhere Klausurpunktzahl?", ARROW), rev("Welche Größe steigt mit wachsendem Stichprobenumfang?", SE)]);
const SHRINK = F("F-shr", { type: "direction", subject: "Varianz der Mittelwerte", relation: "ist bei großem n", value: "verringert", keySlot: "value", direction: "down" });
check("a key that states the fact's direction hides it with the key („verringert“): a reverse cue asking about a rise is the blind check's; forward it still fails",
  !rev("Wie verändert sich die Varianz der Mittelwerte bei großem n – steigt sie?", SHRINK).length
  && eq(plain("Wie verändert sich die Varianz der Mittelwerte bei großem n – steigt sie?", SHRINK), ["F-shr: direction up≠down"]));
const MEDIAN = F("F-md", { type: "property", subject: "Median", value: "kein Einfluss durch Ausreißer" });
check("„Median: kein Einfluss durch Ausreißer“: a cue asserting the influence still fails, reverse and forward",
  eq(rev("Welches Lagemaß unterliegt dem Einfluss durch Ausreißer?", MEDIAN), ["F-md: negation dropped"])
  && eq(fwd("Median – welchen Einfluss haben Ausreißer auf ihn?", MEDIAN), ["F-md: negation dropped"]) && !rev("Welches Lagemaß ist robust?", MEDIAN).length);

// §2 page abbreviations
console.log("P9h6 §2 — an abbreviation of the fact reads as its page spells it");
check("the swapped reverse cue „… der Variation der abhängigen Variable?“ fails on p28 („→ Unabhängige Variable (UV)“); without the page it passes",
  eq(rev(SWAP, AV), ["F-av: abhaengigen/unabhaengige"]) && !rev(SWAP, AV, []).length, rev(SWAP, AV));
const AV10 = F("F-av10", { subject: "abhängig", value: "misst den Effekt der Variation der UV oder beschreibt das interessierende Merkmal" });
check("an expansion never pairs with a word the fact prints, inflected: run 10's forward „Abhängige Variable – welche Rolle …“ on „abhängig: … der UV …“ passes",
  !fwd("Abhängige Variable – welche Rolle kommt ihr im Experiment zu? Ein Satz.", AV10, ["à Unabhängige Variable (UV)"]).length
  && !fwd(SWAP, AV).length && eq(rev(SWAP, AV10, ["à Unabhängige Variable (UV)"]), ["F-av10: abhaengigen/unabhaengige"]),
  fwd("Abhängige Variable – welche Rolle kommt ihr im Experiment zu? Ein Satz.", AV10, ["à Unabhängige Variable (UV)"]));
check("the forward cue „Abhängige Variable – was misst sie?“ passes, so does one spelling the UV out („der unabhängigen Variable“); a reverse cue inflecting it passes",
  !fwd("Abhängige Variable – was misst sie?", AV).length && !fwd("Abhängige Variable – wie erfasst sie die Variation der unabhängigen Variable?", AV).length
  && !rev("Welches Merkmal erfasst die Variation der unabhängigen Variablen?", AV).length);
check("…the page names both halves now: a forward cue heading with „Unabhängige Variable“ on the AV fact is the blind check's, like a fact printing both (without p28 it pairs)",
  !fwd("Unabhängige Variable – was misst sie?", AV).length && eq(plain("Unabhängige Variable – was misst sie?", AV), ["F-av: unabhaengige/abhaengige"]));
check("run 10's slides-4 arrow („à Unabhängige Variable (UV)“), a bullet and a linking word inside the words spell it too; a slash splits words",
  eq(rev(SWAP, AV, ["à Unabhängige Variable (UV)"]), ["F-av: abhaengigen/unabhaengige"]) && eq(rev(SWAP, AV, ["• die Unabhängige Variable (UV)"]), ["F-av: abhaengigen/unabhaengige"])
  && eq(rev(SWAP, AV, ["Unabhängige der Variable ( UV )"]), ["F-av: abhaengigen/unabhaengige"]) && eq(rev(SWAP, AV, ["Faktor/Unabhängige Variable (UV)"]), ["F-av: abhaengigen/unabhaengige"]));
check("no spelling, no expansion: initials that do not spell it, a bracket on the next line, another abbreviation, the abbreviation in prose",
  !rev(SWAP, AV, ["Unabhängige Größe (UV)"]).length && !rev(SWAP, AV, ["→ Unabhängige Variable", "(UV)"]).length && !rev(SWAP, AV, ["→ Unabhängige Variable (AV)"]).length
  && !rev(SWAP, AV, ["Die Unabhängige Variable heißt kurz UV."]).length);
const SEM = F("F-sem", { subject: "Konfidenzintervall", value: "Mittelwert ± 1,96 SEM" });
check("three letters and linking words („Standard Error of the Mean (SEM)“) expand without inventing a contrast; lower case („uv“) is no abbreviation",
  !rev("Welches Intervall liegt um den Mittelwert ± 1,96 Standardfehler?", SEM, ["Standard Error of the Mean (SEM)"]).length
  && !rev(SWAP, { ...AV, value: "misst den Effekt der Variation der uv" }, ["Unabhängige Variable (uv)"]).length);

// §3 negation scope
console.log("P9h6 §3 — a scope word another slot states un-negated");
const RATE = F("F-rate", { type: "result", subject: "Durchfallquote", relation: "ist", value: "geringer als bei Nicht-Teilnehmern", qualifier: "unter den Teilnehmern", keySlot: "value", direction: "down" });
check("VALUE „geringer als bei Nicht-Teilnehmern“ + QUALIFIER „unter den Teilnehmern“: a cue asserting „Teilnehmern“ passes (R5's shape); inflected too",
  !plain("Durchfallquote bei Teilnehmern – wie fällt sie aus? Ein Satz.", RATE).length && !plain("Durchfallquote der Teilnehmer – wie fällt sie aus? Ein Satz.", RATE).length);
check("…without that QUALIFIER the cue really drops „Nicht-“ and fails; a QUALIFIER negating them too keeps it failing",
  eq(plain("Durchfallquote bei Teilnehmern – wie fällt sie aus? Ein Satz.", { ...RATE, qualifier: "" }), ["F-rate: negation dropped"])
  && eq(plain("Durchfallquote bei Teilnehmern – wie fällt sie aus? Ein Satz.", { ...RATE, qualifier: "unter den Nicht-Teilnehmern" }), ["F-rate: negation dropped"]));
const NOEFFECT = F("F-n", { type: "result", subject: "Die Lernzeit", relation: "hat keinen Einfluss auf", value: "die Punktzahl" });
check("a negated RELATION still reaches into VALUE: its word there is negated, not „another slot“",
  eq(plain("Welche Größe bestimmt die Punktzahl, wenn man die Lernzeit erhöht?", NOEFFECT), ["F-n: negation dropped"]));
const CLEAN = F("F-clean", { subject: "Bereinigter Datensatz", relation: "ist", value: "ohne Ausreißer" });
check("an absence noun outside `CUE_ABSENCE` („nach Entfernung“, run 12's R17 shape „nach Abtrennung“) still drops the negation, reverse and forward",
  eq(rev("Wie heißt der Datensatz nach Entfernung der Ausreißer?", CLEAN), ["F-clean: negation dropped"])
  && eq(plain("Wie heißt der Datensatz nach Entfernung der Ausreißer?", CLEAN), ["F-clean: negation dropped"]));

// §4 the cue drafts
console.log("P9h6 §4 — `checkCueDraft` passes the form and the pages");
const names = new Set<string>();
const cue = (form: "reverse" | "forward" | "core", text: string, f: CheckFact = AV) =>
  details(checkCueDraft({ form, text, facts: [f], keyForms: form === "reverse" ? [f.subject] : undefined, named: [f.subject], pages: [P28], names }));
check("on p28: R3 as a reverse cue passes check 13, the swap fails; the forward and core cues pass; a forward cue swapping the SUBJECT's pair fails",
  !cue("reverse", R3).length && eq(cue("reverse", SWAP), ["F-av: abhaengigen/unabhaengige"]) && !cue("forward", "Abhängige Variable – was misst sie?").length
  && !cue("core", "Unabhängige und abhängige Variable – wie lautet ihre jeweilige Definition? Zwei Sätze.").length
  && eq(cue("forward", "Abhängige Variable – wie wird sie variiert?", UV), ["F-uv: abhaengige/unabhaengige"]), [cue("reverse", R3), cue("reverse", SWAP), cue("forward", "Abhängige Variable – wie wird sie variiert?", UV)]);
const closed = checkClosedDraft({
  stem: R3, key: "Abhängige Variable", distractors: [{ candidateId: "K1", text: "Störvariable" }, { candidateId: "K2", text: "Moderatorvariable" }],
  fact: AV, candidates: [], pages: [P28], names,
});
check("a single choice keeps the forward reading (no options): its stem's pair with the fact's SUBJECT still counts",
  details(closed).includes("F-av: unabhaengigen/abhaengige"), details(closed));

// §5 a contrast names both sides
console.log("[owner, 2026-10-20] §5 — a cue naming both words of a pair swaps neither");
{
  const ONE = F("F-one", { subject: "einseitiger Test", relation: "prüft", value: "eine gerichtete Hypothese" });
  const TWO = F("F-two", { subject: "zweiseitiger Test", relation: "prüft", value: "eine ungerichtete Hypothese" });
  check("a contrast cue over both facts passes (the owner's depth preview lost „homozygot vs. heterozygot“ this way); a cue naming only the other side still fails",
    !details(cueContradictions("Worin unterscheidet sich ein einseitiger von einem zweiseitigen Test?", [ONE, TWO])).length
    && eq(details(cueContradictions("Welche Hypothese prüft ein zweiseitiger Test?", [ONE])), ["F-one: zweiseitiger/einseitiger"])
    // [review 2] a cue naming the fact's word in another inflection still swaps when no other fact of the item prints its word
    && eq(details(cueContradictions("Welche Hypothese prüft ein einseitiger Test im Unterschied zum zweiseitigen?", [TWO])), ["F-two: einseitiger/zweiseitiger"]),
    [details(cueContradictions("Worin unterscheidet sich ein einseitiger von einem zweiseitigen Test?", [ONE, TWO])), details(cueContradictions("Welche Hypothese prüft ein zweiseitiger Test?", [ONE]))]);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptitems checks passed (P9h6, check 13)");
