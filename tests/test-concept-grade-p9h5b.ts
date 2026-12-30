// @suite conceptmatch
/**
 * Konzept-Lernen team engine — grading after the cross-lecture runs 9–11 (P9h5 part B, slot grade: X1 = call 5 of the eleventh run,
 * X2 = call 6 code-only, X12, the SYS10-8 grading contract and part A's Must 3 shapes of run 11's L19, L30, L35), pure; a file of
 * conceptmatch. Run 11 (Psychosomatik) graded natural answers wrong by a closer term that was the key's own unit („Stressmodell“ for
 * „Stresstheorie“), its twin („Beeinträchtigungsschwere-Score“ for „… (BSS)“, „DSM-5“ for „DSM-5-System“) or a wider name; its ICD codes
 * „F 45.4“, „F 45,3“ wrong, the bare name only pending; its list L33 graded „Alarmreaktion | Resistenz | Erschöpfung“ 1 of 3 for „Phase
 * der Resistenz/Erschöpfung“. Run 10 (Statistik I) graded „latente Variable“ for „manifest“ a closer term to the cue's „Variable“. Test
 * content: statistics (root rule 12) — Lagemaße, Streuungsmaße, Forschungsprozess, Stichproben, Normen, Teststatistiken. No model, no
 * database; each rule beside its still-refused counterpart.
 */
// SECTIONS (grep "^// §"):
//   §1 call 5: code-final closer terms · §2 „X (Y)“ and a key form's parts · §3 the own unit · §4 genitive ⇔ compound ·
//   §5 a list's cue head and arrows · §6 codes · §7 a limited run (SYS10-8) · §8 run 11's shapes in statistics
import type { LexiconTerm, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { abbreviatedName, codeHeadOf, codeKeyOf, codeNameOf, codesIn, isAbbreviation, joinedCodes, romanCode, romanLabelOf } from "../src/lib/concepts/concept-code-labels";
import { gradeSet } from "../src/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { partialsOf } from "../src/lib/concepts/concept-match-frames";
import { genitiveCompounds } from "../src/lib/concepts/concept-match-natural";
import { theoryTwin } from "../src/lib/concepts/concept-match-shapes";
import { cueHeadOf, namesSibling, setSiblings } from "../src/lib/concepts/concept-set-lines";
import { prepare } from "../src/lib/concepts/concept-term-forms";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const term = (id: string, label: string, o: { forms?: string[]; kind?: LexiconTerm["ownerKind"]; setId?: string; ownerId?: string } = {}): LexiconTerm =>
  ({ id, ownerKind: o.kind ?? "concept", ownerId: o.ownerId ?? id, label, forms: o.forms ?? [], slotType: "term", ...(o.setId ? { setId: o.setId } : {}) });
const key = (label: string, o: { accept?: string[]; ownerId?: string; pending?: string[] } = {}): TermKey => ({ label, ownerId: o.ownerId ?? `fact:${label}`, slotType: "term",
  pending: o.pending ?? [], accept: [{ form: label, origin: "key" }, ...(o.accept ?? []).map((form) => ({ form, origin: "page" as const }))] });
/** Code's grade, then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, ctx), ctx.cue);
const v = (answer: string, k: TermKey, ctx: MatchContext = {}) => { const g = via(answer, k, ctx); return g.verdict === "wrong" ? `wrong:${g.refusal}` : g.verdict; };
const raw = (answer: string, k: TermKey, ctx: MatchContext = {}) => { const g = gradeTerm(answer, k, ctx); return g.verdict === "wrong" ? `wrong:${g.refusal}` : g.verdict; };
const grades = (answers: string[], k: TermKey, ctx: MatchContext = {}) => answers.map((a) => v(a, k, ctx));
const all = (answers: string[], want: string, k: TermKey, ctx: MatchContext = {}) => grades(answers, k, ctx).every((g) => g === want);

// §1 call 5: code-final closer terms
console.log("P9h5b §1 — call 5: a closer term is code-final only as a set sibling, a minimal pair or another code; every other goes to the micro-grader");
{
  /** The Lagemaße as one list (`setId` "lage") and their concept terms; „Varianz“ a concept of its own. */
  const LEX = [
    term("m-median", "Median", { kind: "set_member", setId: "lage", ownerId: "f-median" }), term("m-modus", "Modus", { kind: "set_member", setId: "lage", ownerId: "f-modus" }),
    term("m-mw", "Mittelwert", { kind: "set_member", setId: "lage", ownerId: "f-mw" }), term("c-varianz", "Varianz"), term("c-sd", "Standardabweichung"),
    term("c-quant", "quantitativ"),
  ];
  const MEDIAN = key("Median", { ownerId: "f-median" }), CUE = "Wie heißt der Wert, der eine geordnete Stichprobe in zwei gleich große Hälften teilt?";
  const g = gradeTerm("Mittelwert", MEDIAN, { lexicon: LEX, cue: CUE }), mo = gradeTerm("Modus", MEDIAN, { lexicon: LEX, cue: CUE });
  check("a set sibling (the lexicon's `setId`, the key's own member term): „Mittelwert“ for „Median“ wrong:closer_term with `closer.final`, nearMiss keeps it wrong",
    g.verdict === "wrong" && g.refusal === "closer_term" && g.closer?.label === "Mittelwert" && g.closer.final === true && v("Mittelwert", MEDIAN, { lexicon: LEX, cue: CUE }) === "wrong:closer_term", g);
  check("„Modus“ (a sibling and a seed pair of „Median“): wrong:minimal_pair, its closer final, nearMiss keeps it wrong",
    mo.refusal === "minimal_pair" && mo.closer?.label === "Modus" && mo.closer.final === true && v("Modus", MEDIAN, { lexicon: LEX, cue: CUE }) === "wrong:minimal_pair", mo);
  const SD = key("Standardabweichung", { ownerId: "f-sd" }), SD_CUE = "Wie heißt die Wurzel aus der mittleren quadrierten Abweichung?";
  const h = gradeTerm("Varianz", SD, { lexicon: LEX, cue: SD_CUE });
  check("any other closer term: „Varianz“ (a concept of its own) for „Standardabweichung“ — gradeTerm wrong:closer_term without `final`, nearMiss pending (refusal and closer kept)",
    h.verdict === "wrong" && h.refusal === "closer_term" && !h.closer?.final && eq(via("Varianz", SD, { lexicon: LEX, cue: SD_CUE }), { ...h, verdict: "pending" }), h);
  const QUAL = key("qualitativ", { ownerId: "f-qual" }), Q_CUE = "Wie heißen Merkmale ohne echte Zahlen, mit denen keine Rechenoperationen möglich sind?";
  const q = gradeTerm("quantitatv", QUAL, { lexicon: LEX, cue: Q_CUE });
  check("a minimal pair: „quantitativ“ for „qualitativ“ wrong (the answer's own minimal pair); its typo „quantitatv“ a final closer term „quantitativ“ — nearMiss keeps both wrong",
    v("quantitativ", QUAL, { lexicon: LEX, cue: Q_CUE }) === "wrong:minimal_pair" && gradeTerm("quantitativ", QUAL, { lexicon: LEX, cue: Q_CUE }).closer?.final === true
      && q.refusal === "closer_term" && q.closer?.final === true
      && v("quantitatv", QUAL, { lexicon: LEX, cue: Q_CUE }) === "wrong:closer_term", q);
  check("counterpart: „qualitatv“ (one edit) stays correct; a sibling's natural near miss without any closer stays as P9h4 graded it",
    v("qualitatv", QUAL, { lexicon: LEX, cue: Q_CUE }) === "correct" && v("Medianwert", MEDIAN, { lexicon: LEX, cue: CUE }) !== "correct");
  /** Run 10's shape in statistics: the member „manifest“ beside the unit „Latente Variable“ naming its sibling „latent“, and the class „Variable“. */
  const VARS = [term("c-var", "Variable"), term("c-lat", "Latente Variable"), term("m-man", "manifest", { kind: "set_member", setId: "beob", ownerId: "f-man" }),
    term("m-lat", "latent", { kind: "set_member", setId: "beob", ownerId: "f-lat" })];
  const MAN = key("manifest", { ownerId: "f-man" }), MAN_CUE = "Wie heißt eine Variable, die unmittelbar beobachtet werden kann?";
  const m = gradeTerm("latente Variable", MAN, { lexicon: VARS, cue: MAN_CUE });
  check("a term naming a sibling (`concept-set-lines.ts › namesSibling`): „latente Variable“ for „manifest“ — of the equally near „Variable“ and „Latente Variable“ the code-final one is named, wrong for good",
    m.closer?.label === "Latente Variable" && m.closer.final === true && v("latente Variable", MAN, { lexicon: VARS, cue: MAN_CUE }) === "wrong:closer_term", m);
  check("setSiblings: the key's own member term's list, or a member its name names; never the key's own member",
    eq(setSiblings("f-man", ["manifest"], VARS, []).map((t) => t.label), ["latent"]) && eq(setSiblings("f-other", ["manifest"], VARS, []).map((t) => t.label), ["latent"])
      && setSiblings("f-other", ["Standardfehler"], VARS, []).length === 0);
  check("namesSibling: a part of a sibling's „X/ Y“ and its „X (Y)“ name it; a wider name does not",
    namesSibling(term("c-a", "Ordinalskala"), [term("m-o", "Ordinalskala/ Rangskala", { kind: "set_member" })]) && namesSibling(term("c-b", "Intervallskala"), [term("m-i", "Intervallskala (IS)", { kind: "set_member" })])
      && !namesSibling(term("c-c", "Skala"), [term("m-i", "Intervallskala (IS)", { kind: "set_member" })]));
}

// §2 „X (Y)“ and a key form's parts
console.log("P9h5b §2 — „X (Y)“ names X and Y when Y is an abbreviation or a code; a part of a key form is never a closer term, an answer equal to it pending");
{
  const SD = key("Standardabweichung (SD)", { ownerId: "f-sd" }), CUE = "Wie heißt die Wurzel aus der Varianz?";
  check("„Standardabweichung (SD)“: „Standardabweichung“, „SD“, „Standardabweichungen“, „die Standardabweichung“ correct (P9h4: the bare name pending)",
    all(["Standardabweichung", "SD", "Standardabweichungen", "die Standardabweichung", "Standardabweichung (SD)"], "correct", SD, { cue: CUE }), grades(["Standardabweichung", "SD"], SD, { cue: CUE }));
  const VAR = key("Varianz (Streuung)", { ownerId: "f-var" }), LEX = [term("c-var", "Varianz"), term("c-sd", "Standardabweichung")];
  check("counterpart: „Varianz (Streuung)“ — „Streuung“ is no abbreviation: „Varianz“ never correct, never a closer term (the lexicon's „Varianz“): pending through nearMiss",
    raw("Varianz", VAR, { lexicon: LEX }) === "wrong:no_match" && gradeTerm("Varianz", VAR, { lexicon: LEX }).closer === null && v("Varianz", VAR, { lexicon: LEX }) === "pending"
      && v("Varianz", VAR) === "pending", gradeTerm("Varianz", VAR, { lexicon: LEX }));
  check("isAbbreviation / abbreviatedName: „SD“, „ANOVA-II“, „Var“ of „Varianz“ yes; „Streuung“, „Md“ of „Median“, „StatG“ no; a code aside splits",
    isAbbreviation("SD", "Standardabweichung") && isAbbreviation("ANOVA-II", "Varianzanalyse vom Typ II") && isAbbreviation("Var", "Varianz") && !isAbbreviation("Streuung", "Varianz")
      && !isAbbreviation("Md", "Median") && !isAbbreviation("StatG", "Statistikgesetz") && eq(abbreviatedName("Kennwert der Norm (K12)"), ["Kennwert der Norm", "K12"]) && abbreviatedName("Varianz (Streuung)") === null);
  const BONF = key("Bonferroni-Korrektur", { ownerId: "f-bonf" }), B_LEX = [term("p-bonf", "Bonferroni"), term("c-holm", "Holm-Korrektur")], B_CUE = "Wie heißt die Anpassung des Alphaniveaus bei mehreren Tests?";
  check("a term equal to a key form without its last hyphen part (the person „Bonferroni“) is never a closer term: „Bonferroni“ no match in gradeTerm, pending through nearMiss (P9h4: closer term)",
    raw("Bonferroni", BONF, { lexicon: B_LEX, cue: B_CUE }) === "wrong:no_match" && gradeTerm("Bonferroni", BONF, { lexicon: B_LEX, cue: B_CUE }).closer === null
      && v("Bonferroni", BONF, { lexicon: B_LEX, cue: B_CUE }) === "pending");
  check("counterpart: „Holm-Korrektur“ stays a closer term (gradeTerm wrong:closer_term; the micro-grader through nearMiss)",
    raw("Holm-Korrektur", BONF, { lexicon: B_LEX, cue: B_CUE }) === "wrong:closer_term" && v("Holm-Korrektur", BONF, { lexicon: B_LEX, cue: B_CUE }) === "pending");
  check("partialsOf: without the trailing parenthetical, the last word (function words before it off) or the last hyphen part; ≥ 3 letters; never without a label",
    eq(partialsOf("Varianz (Streuung)").map((p) => p.compact), ["varianz", "varianz"]) && eq(partialsOf("Schätzung des Parameters").map((p) => p.compact), ["schaetzung"])
      && eq(partialsOf("Bonferroni-Korrektur").map((p) => p.compact), ["bonferroni"]) && eq(partialsOf("t-Test").map((p) => p.compact), [])
      && eq(partialsOf("Stufe 3").map((p) => p.compact), []) && eq(partialsOf("Typ I").map((p) => p.compact), []) && eq(partialsOf("Faktor (A)").map((p) => p.compact), []));
  check("counterpart: a label never goes: „Stufe“ for „Stufe 3“, „Typ“ for „Typ I“ stay wrong", v("Stufe", key("Stufe 3")) === "wrong:number" && v("Typ", key("Typ I")).startsWith("wrong"),
    [v("Stufe", key("Stufe 3")), v("Typ", key("Typ I"))]);
}

// §3 the own unit
console.log("P9h5b §3 — the own unit (MatchContext.ownUnit): a key form with a theory head swapped, added or dropped, else pending; never a closer term or hedge rival");
{
  const LEX = [term("u-stich", "Stichprobenmodell"), term("u-zieh", "Stichprobenziehung"), term("c-pop", "Population")];
  const K = key("Stichprobentheorie", { ownerId: "f-st" }), CUE = "Welche Lehre beschreibt, wie aus einer Auswahl auf die Grundgesamtheit geschlossen wird?";
  check("unit „Stichprobenmodell“, key „Stichprobentheorie“: „Stichprobenmodell“, „das Stichprobenmodell“ correct with ownUnit (run 11's L19 shape)",
    all(["Stichprobenmodell", "das Stichprobenmodell"], "correct", K, { lexicon: LEX, cue: CUE, ownUnit: "u-stich" }), grades(["Stichprobenmodell"], K, { lexicon: LEX, cue: CUE, ownUnit: "u-stich" }));
  check("counterpart: without ownUnit „Stichprobenmodell“ is a closer term (not code-final) — pending through nearMiss, never correct",
    raw("Stichprobenmodell", K, { lexicon: LEX, cue: CUE }) === "wrong:closer_term" && v("Stichprobenmodell", K, { lexicon: LEX, cue: CUE }) === "pending");
  check("a non-theory own-unit name („Stichprobenziehung“) is a pending form: pending in gradeTerm itself, no hedge rival (with ownUnit „… oder Stichprobenziehung“ is no hedge)",
    raw("Stichprobenziehung", K, { lexicon: LEX, cue: CUE, ownUnit: "u-zieh" }) === "pending"
      && raw("Stichprobentheorie oder Stichprobenziehung", K, { lexicon: LEX, cue: CUE, ownUnit: "u-zieh" }) !== "wrong:hedge"
      && raw("Stichprobentheorie oder Stichprobenziehung", K, { lexicon: LEX, cue: CUE }) === "wrong:hedge");
  check("its name beside other words is the micro-grader's: „Stichprobenmodell nach Neyman“ pending with ownUnit (nearMiss reads only the stored forms)",
    v("Stichprobenmodell nach Neyman", K, { lexicon: LEX, cue: CUE, ownUnit: "u-stich" }) === "pending");
  check("theoryTwin: a theory head swapped, added or dropped (DE and EN), a linking letter aside; two other stems or two same heads never",
    theoryTwin("Stichprobenmodell", "Stichprobentheorie") && theoryTwin("Reliabilität", "Reliabilitätskonzept") && theoryTwin("sampling model", "sampling theory")
      && theoryTwin("Varianzanalyse", "Varianzanalysemodell") && !theoryTwin("Stichprobenmodell", "Populationsmodell") && !theoryTwin("Stichprobenziehung", "Stichprobentheorie"));
  const SET = { ordered: false, members: [{ label: "Zufallsstichprobe", accept: [{ form: "Zufallsstichprobe", origin: "key" as const }], position: 1, factId: "f-z" },
    { label: "Klumpenstichprobe", accept: [{ form: "Klumpenstichprobe", origin: "key" as const }], position: 2, factId: "f-k" }] };
  check("a list never reads ownUnit: „Stichprobenmodell | Klumpenstichprobe“ grades alike with and without it",
    eq(gradeSet(["Stichprobenmodell", "Klumpenstichprobe"], SET, { lexicon: LEX, ownUnit: "u-stich" }), gradeSet(["Stichprobenmodell", "Klumpenstichprobe"], SET, { lexicon: LEX })));
}

// §4 genitive ⇔ compound
console.log("P9h5b §4 — genitive ⇔ compound (X2): „H der X“ reads as X+H both ways; EN „H of X“ as „X H“");
{
  check("„Schätzung des Parameters“ ⇔ „Parameterschätzung“, „Parameter-Schätzung“ — either side the key",
    v("Parameterschätzung", key("Schätzung des Parameters")) === "correct" && v("Parameter-Schätzung", key("Schätzung des Parameters")) === "correct"
      && v("Schätzung des Parameters", key("Parameterschätzung")) === "correct");
  check("„Phase der Datenerhebung“ ⇔ „Datenerhebungsphase“ (a linking s), „phase of planning“ ⇔ „planning phase“",
    v("Datenerhebungsphase", key("Phase der Datenerhebung")) === "correct" && v("Phase der Datenerhebung", key("Datenerhebungsphase")) === "correct"
      && v("planning phase", key("phase of planning")) === "correct" && v("phase of planning", key("planning phase")) === "correct");
  check("counterparts: „Schätzung der Varianz“ for „Parameterschätzung“, „Phase der Planung“ for „Datenerhebungsphase“ never correct",
    v("Schätzung der Varianz", key("Parameterschätzung")) !== "correct" && v("Phase der Planung", key("Datenerhebungsphase")) !== "correct" && v("Planungsphase", key("Phase der Datenerhebung")) !== "correct");
  check("genitiveCompounds: X without its genitive „-s“, each linking letter; three tokens with a genitive article or „of“ only",
    genitiveCompounds(prepare("Schätzung des Parameters").tokens).includes("parameterschaetzung") && genitiveCompounds(prepare("Phase der Datenerhebung").tokens).includes("datenerhebungsphase")
      && eq(genitiveCompounds(prepare("phase of planning").tokens), ["planning phase"]) && eq(genitiveCompounds(prepare("Test für Stichproben").tokens), []));
  const LEX = [term("c-ausw", "Phase der Auswertung")];
  check("a lexicon term's genitive form is its compound too (closer detection stays symmetric): „Auswertungsphase“ for „Datenerhebungsphase“ names „Phase der Auswertung“",
    gradeTerm("Auswertungsphase", key("Datenerhebungsphase"), { lexicon: LEX }).closer?.label === "Phase der Auswertung");
}

// §5 a list's cue head and arrows
console.log("P9h5b §5 — a head the cue names comes off the members and off a line (X2, call 6 code-only); arrow-joined members split");
{
  const m = (label: string, i: number) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `f-${i}` });
  const SET = { ordered: true, members: ["Phase der Planung", "Phase der Datenerhebung", "Auswertung"].map(m) };
  const CUE = "Nenne die drei Phasen einer Studie in der richtigen Reihenfolge.";
  const verdict = (a: string | string[], cue = CUE) => gradeSet(a, SET, { cue }).verdict;
  check("„Planung | Datenerhebung | Auswertung“, the compounds „Planungsphase | Datenerhebungsphase | Auswertungsphase“, one numbered line correct",
    verdict(["Planung", "Datenerhebung", "Auswertung"]) === "correct" && verdict(["Planungsphase", "Datenerhebungsphase", "Auswertungsphase"]) === "correct"
      && verdict("1. Planung 2. Datenerhebung 3. Auswertung") === "correct");
  check("arrows: „Planung → Datenerhebung → Auswertung“, „Planungsphase -> Datenerhebungsphase -> Auswertungsphase“ correct (split at the arrows)",
    verdict("Planung → Datenerhebung → Auswertung") === "correct" && verdict("Planungsphase -> Datenerhebungsphase -> Auswertungsphase") === "correct");
  const erholung = gradeSet(["Planung", "Datenerhebung", "Phase der Erholung"], SET, { cue: CUE });
  check("counterparts: „Phase der Erholung“ a miss (its head off: „Erholung“, still no member) — partial; a swapped order partial",
    erholung.verdict === "partial" && erholung.lines[2].member === null && erholung.lines[2].match.verdict === "wrong" && verdict(["Datenerhebung", "Planung", "Auswertung"]) === "partial", erholung.lines);
  check("counterpart: a cue that names no head („Nenne die drei Schritte …“) strips none — „Planung | Datenerhebung | Auswertung“ no correct recall",
    verdict(["Planung", "Datenerhebung", "Auswertung"], "Nenne die drei Schritte einer Studie in der richtigen Reihenfolge.") !== "correct");
  const head = cueHeadOf(SET.members.map((x) => x.label), CUE);
  check("cueHeadOf: the members' names without the head, the member that lacks it, a line stripped",
    !!head && eq(head.shorts, [["Planung"], ["Datenerhebung"], []]) && eq(head.lacks, [false, false, true]) && eq(head.strip("Auswertungsphase"), ["Auswertungs", "Auswertung"]) && eq(head.strip("Phase der Erholung"), ["Erholung"]), head && { shorts: head.shorts, lacks: head.lacks });
}

// §6 codes
console.log("P9h5b §6 — codes (X12): a reading joined only where a key form holds a code; another code a minimal pair; a code name and its Roman spelling");
{
  const K = key("Kennziffer K 12", { ownerId: "f-k12" });
  check("„Kennziffer K 12“: „K12“, „K 12“, „Kennziffer K12“ correct (the code it is named by, a code written apart joined)",
    all(["K12", "K 12", "Kennziffer K12", "k12"], "correct", K), grades(["K12", "K 12", "Kennziffer K12", "k12"], K));
  check("counterparts: „K13“, „K12.0“, „Kennziffer K 13“ wrong:minimal_pair (another code)",
    all(["K13", "K12.0", "Kennziffer K 13"], "wrong:minimal_pair", K), grades(["K13", "K12.0", "Kennziffer K 13"], K));
  const ISO = key("ISO-3534-Norm", { ownerId: "f-iso" }), CLAIM = [term("c-iso", "ISO-3534")];
  check("„ISO-3534-Norm“ (a CODE-Head name): „ISO-3534“, „ISO 3534“ correct when no other unit's concept holds the code; pending when one does",
    all(["ISO-3534", "ISO 3534"], "correct", ISO) && all(["ISO-3534", "ISO 3534"], "pending", ISO, { lexicon: CLAIM }) && v("ISO-3535", ISO) === "wrong:minimal_pair",
    { free: grades(["ISO-3534", "ISO 3534"], ISO), claimed: grades(["ISO-3534", "ISO 3534"], ISO, { lexicon: CLAIM }) });
  check("„Stufe 3“: „Stufe III“ correct (its Roman spelling); counterpart „Stufe 4“ still the number refusal, „Stufe IV“ a minimal pair",
    v("Stufe III", key("Stufe 3")) === "correct" && v("Stufe 4", key("Stufe 3")) === "wrong:number" && v("Stufe IV", key("Stufe 3")) === "wrong:minimal_pair");
  const num = (label: string, symbol: string, value: number): TermKey => ({ ...key(label), slotType: "number", number: { id: "n", label: symbol, value, decimals: 2, unit: null, tolerance: "exact", anchor: label, page: 1 } });
  check("a number key never reads a statistic's symbol as a code: „N 30“ for „N = 30“, „F 4,51“ for „F = 4,51“ correct as numbers; „F 4,52“ the number refusal",
    v("N 30", num("N = 30", "N", 30)) === "correct" && v("F 4,51", num("F = 4,51", "F", 4.51)) === "correct" && v("F 4,52", num("F = 4,51", "F", 4.51)) === "wrong:number");
  const A = key("Anhang K 12 der Norm", { ownerId: "f-a" }), A_LEX = [term("c-a13", "Anhang K 13")];
  check("a term with another code than his is no closer term when a key form holds his code: „Anhang K 12“ pending (no closer), „Anhang K 13“ a minimal pair",
    gradeTerm("Anhang K 12", A, { lexicon: A_LEX }).closer === null && v("Anhang K 12", A, { lexicon: A_LEX }) === "pending" && v("Anhang K 13", A, { lexicon: A_LEX }) === "wrong:minimal_pair",
    [gradeTerm("Anhang K 12", A, { lexicon: A_LEX }), gradeTerm("Anhang K 13", A, { lexicon: A_LEX })]);
  check("codesIn / codeKeyOf: as written, spaced, Roman after a separator, a point = a comma; lower-case letters only when a key's letters name them",
    eq(codesIn("Q1 bis Q3, ISO 3534, DIN-V").map((h) => h.key), ["Q1", "Q3", "ISO3534", "DIN5"]) && codeKeyOf("K12,5") === "K12.5" && codeKeyOf("K12.50") === "K12.50"
      && eq(codesIn("k 12 und Stufe 3").map((h) => h.key), []) && eq(codesIn("k 12", new Set(["K"])).map((h) => h.key), ["K12"]) && codeKeyOf("Kennziffer K12") === null);
  check("joinedCodes / romanCode / romanLabelOf / codeHeadOf / codeNameOf",
    joinedCodes("Kennziffer K 12") === "Kennziffer K12" && joinedCodes("N 30", new Set(), (l) => l === "N") === "N 30" && romanCode("ISO-9") === "ISO-IX" && romanCode("K12") === null
      && romanLabelOf("Stufe 3") === "Stufe III" && romanLabelOf("nach 5 Sitzungen") === null && codeHeadOf("ISO-3534-Norm") === "ISO-3534" && codeHeadOf("ISO-3534-1") === null
      && codeNameOf("Kennziffer K 12") === "K12" && codeNameOf("K12") === null);
}

// §7 a limited run (SYS10-8)
console.log("P9h5b §7 — a lexicon term of a secret member's own list (LexiconTerm.setId) is neither hit nor intrusion (SYS10-8's grading contract)");
{
  const steps = ["Fragestellung", "Hypothesenbildung", "Operationalisierung", "Datenerhebung", "Datenanalyse"];
  const lexicon = [...steps.map((s, i) => term(`m-${i}`, s, { kind: "set_member", setId: "fp", ownerId: `f-${i}` })), term("m-x", "Stichprobenziehung", { kind: "set_member", setId: "other", ownerId: "f-x" })];
  const SECRET = { ordered: true, members: steps.slice(0, 3).map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `f-${i}` })) };
  const CUE = "Nenne die ersten drei Phasen des Forschungsprozesses in der richtigen Reihenfolge.";
  const full = gradeSet(steps, SECRET, { lexicon, cue: CUE });
  check("the secret = positions 1–3 of a 5-member ordered list: the full correct 5-line answer correct (members 4, 5 neither hit nor intrusion)",
    full.verdict === "correct" && full.intrusions.length === 0 && full.lines.slice(3).every((l) => l.member === null && !l.intrusion), full.lines.map((l) => [l.text, l.member, l.intrusion]));
  const other = gradeSet([...steps.slice(0, 3), "Stichprobenziehung"], SECRET, { lexicon, cue: CUE });
  check("counterpart: a term of another list still intrudes; without the `setId` contract members 4, 5 intruded (P9h5a's grade)",
    other.verdict !== "correct" && eq(other.intrusions, ["Stichprobenziehung"])
      && gradeSet(steps, SECRET, { lexicon: lexicon.map((t) => ({ ...t, setId: undefined })), cue: CUE }).intrusions.length === 2);
}

// §8 run 11's shapes in statistics
console.log("P9h5b §8 — part A's Must 3 shapes of run 11 (L19, L30, L35) in statistics");
{
  check("L30's shape: key „Reliabilität“ on its unit „Reliabilitätskonzept“ — the unit's name correct with ownUnit, a closer term without it",
    v("Reliabilitätskonzept", key("Reliabilität"), { lexicon: [term("u-rel", "Reliabilitätskonzept")], ownUnit: "u-rel" }) === "correct"
      && raw("Reliabilitätskonzept", key("Reliabilität"), { lexicon: [term("u-rel", "Reliabilitätskonzept")] }) === "wrong:closer_term");
  const TWIN = [term("c-sd", "Standardabweichung"), term("c-var", "Varianz")];
  check("L35's shape: key „Standardabweichung (SD)“ beside its twin concept „Standardabweichung“ — „Standardabweichung“, „Standard-Abweichung“ correct, never the twin's closer term",
    all(["Standardabweichung", "Standard-Abweichung", "Standardabweichung (SD)"], "correct", key("Standardabweichung (SD)"), { lexicon: TWIN }) && v("Varianz", key("Standardabweichung (SD)"), { lexicon: TWIN }) === "pending");
  check("L19's shape: see §3 (unit „Stichprobenmodell“, key „Stichprobentheorie“)", true);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nall P9h5b grade checks passed");
