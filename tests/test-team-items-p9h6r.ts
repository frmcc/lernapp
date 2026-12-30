// @suite teamitemsio
// Team engine — the P9h6 part-A review round, keys and drafts: printed pairs, a cue's equals, the names cue's redo, the module's units; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Errata from P9h6 part A“, its review fix round; the review finding named in
 * each section). Every rule must hold on any lecture, so the pins are statistics shapes (root rule 12), never the Hämatologie or
 * Psychosomatik slides. The list grading and the settle's twin slots of the same round: tests/test-concept-sets-p9h6r.ts (size cap).
 *   §1 printed pairs (`team-item-printed-pairs.ts › printedPairs`, `› printedSynonyms`): a side runs to a boundary that closes it, so a
 *      formula or a list beside „=“ hands no operand over as the key's equal (COR-1); an equal naming a class or a description of the key
 *      is pending, a bracket's lead word drops (FID-2: „Median = Lagemaß“ stays pending).
 *   §2 a cue and the key's printed equals (`team-item-printed-pairs.ts › cueKey` in `team-item-drafts.ts › factDraft`): never a leak word
 *      by word; one the cue names whole is pending for that item, never a retirement (GEN-1).
 *   §3 the names cue's redo (`team-item-drafts.ts › setDraft`, `› namesCueDraft`): code's names cue the blind check retired is never
 *      drafted again (COR-2).
 *   §4 the module's units (`concept-module-lexicon.ts › unitsOf`) feed the twin rules (PIN-lexicon-units).
 *   §5 short forms and compound bounds (`team-item-acceptance.ts › judgeCandidates`, `concept-match.ts › nearMiss`: PIN-item5-shortform,
 *      PIN-compound-bounds).
 * No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 printed pairs · §2 a cue's equals · §3 the names cue's redo · §4 the module's units · §5 short forms and bounds

import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import type { ItemFact, ItemSet } from "../src/lib/quiz/team-items-reads";
import type { LexiconTerm, ModuleLexicon, TermKey } from "../src/lib/concepts/concept-item-types";
import { gradeTerm, nearMiss } from "../src/lib/concepts/concept-match";
import { unitsOf } from "../src/lib/concepts/concept-module-lexicon";
import { judgeCandidates } from "../src/lib/team/team-item-acceptance";
import { namesCueDraft, quickDrafts, type DraftUnit } from "../src/lib/team/team-item-drafts";
import { reverseKey, twinOwners } from "../src/lib/team/team-item-keys";
import { pageAliases } from "../src/lib/team/team-item-page-forms";
import { cueKey, printedPairs, printedSynonyms } from "../src/lib/team/team-item-printed-pairs";
import { LEXICON, PAGES, SCALES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput, stored, term } from "./team-items-fixtures";

const unit = (id: string, name: string, from: number, to = from): DraftUnit => ({ id, name, sourceId: "S1", pageFrom: from, pageTo: to });
const slides = (pages: Record<number, string>) => new Map(Object.entries(pages).map(([p, text]) => [`S1|${p}`, { title: text.split("\n")[0], text }]));
const result = (fits: string[]): CheckResult => ({ key: "Q1", fits, why: "", answer: "", verdict: null, uses: [], operation: "recall",
  leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {} }) as CheckResult;

// §1 printed pairs

console.log("§1 printed pairs (COR-1: a side runs to its boundary; FID-2: an equal names the key or stays pending)");
const one = (text: string, key: string) => printedSynonyms({ slides: slides({ 5: text }) }, "S1", new Set([5]), key);
const none = { forms: [], pending: [] };
check("a formula or a list beside „=“ hands no operand over: „Spannweite = Maximum – Minimum“ (and „- “), „Residuum = beobachteter Wert – vorhergesagter Wert“, „Lagemaße = Mittelwert, Median, Modus“, „Objektivität, Reliabilität, Validität = Hauptgütekriterien“ (either side), „Maximum – Minimum (= Spannweite)“, „Gütekriterien = ⏎ - Objektivität ⏎ - Reliabilität“",
  eq(one("Streuungsmaße\nSpannweite = Maximum – Minimum", "Spannweite"), none) && eq(one("Spannweite = Maximum - Minimum", "Spannweite"), none)
  && eq(one("Residuum = beobachteter Wert – vorhergesagter Wert", "Residuum"), none) && eq(one("Lagemaße = Mittelwert, Median, Modus", "Lagemaße"), none)
  && eq(one("Objektivität, Reliabilität, Validität = Hauptgütekriterien", "Hauptgütekriterien"), none) && eq(one("Objektivität, Reliabilität, Validität = Hauptgütekriterien", "Validität"), none)
  && eq(one("Maximum – Minimum (= Spannweite)", "Spannweite"), none) && eq(one("Gütekriterien =\n- Objektivität\n- Reliabilität", "Gütekriterien"), none)
  && !printedPairs("Spannweite = Maximum – Minimum").length, printedPairs("Spannweite = Maximum – Minimum"));
check("…a side its line, a bracket, a colon or another „=“ closes still pairs: „Teststärke = Power“, „• Validität = Gültigkeit“, „Gütekriterium: Validität = Gültigkeit“, „Mittelwert = arithmetisches Mittel = Durchschnitt“, „Median = Zentralwert (der mittlere Wert)“, „Zentralwert (= Median)“",
  eq(one("Teststärke = Power", "Teststärke").forms, ["Power"]) && eq(one("• Validität = Gültigkeit", "Validität").forms, ["Gültigkeit"])
  && eq(one("Gütekriterium: Validität = Gültigkeit", "Validität").forms, ["Gültigkeit"]) && eq(one("Mittelwert = arithmetisches Mittel = Durchschnitt", "Mittelwert").forms, ["arithmetisches Mittel"])
  && eq(one("Median = Zentralwert (der mittlere Wert)", "Median").forms, ["Zentralwert"]) && eq(one("Zentralwert (= Median)", "Median").forms, ["Zentralwert"]));
check("an equal naming a class or a description of the key is pending, never accepted: „Median = Lagemaß“, „Reliabilität = Zuverlässigkeit der Messung“, „Standardabweichung = Wurzel der Varianz“, „Stichprobe = Teilmenge der Population“",
  eq(one("Median = Lagemaß", "Median"), { forms: [], pending: ["Lagemaß"] }) && eq(one("Reliabilität = Zuverlässigkeit der Messung", "Reliabilität"), { forms: [], pending: ["Zuverlässigkeit der Messung"] })
  && eq(one("Standardabweichung = Wurzel der Varianz", "Standardabweichung"), { forms: [], pending: ["Wurzel der Varianz"] })
  && eq(one("Stichprobe = Teilmenge der Population", "Stichprobe"), { forms: [], pending: ["Teilmenge der Population"] }), one("Median = Lagemaß", "Median"));
check("…one naming the key is accepted: one word („Validität = Gültigkeit“), a class word the key's own head ends in („Typ-I-Fehler = Alpha-Fehler“), two words around a part of the key's name („Mittelwert = arithmetisches Mittel“); two words around none pending („Durchschnitt = arithmetisches Mittel“)",
  eq(one("Validität = Gültigkeit", "Validität").forms, ["Gültigkeit"]) && eq(one("Typ-I-Fehler = Alpha-Fehler", "Typ-I-Fehler").forms, ["Alpha-Fehler"])
  && eq(one("Mittelwert = arithmetisches Mittel", "Mittelwert").forms, ["arithmetisches Mittel"]) && eq(one("Durchschnitt = arithmetisches Mittel", "Durchschnitt"), { forms: [], pending: ["arithmetisches Mittel"] }));
check("…a bracket's lead word drops: „Standardabweichung (früher Streuung)“ leaves the pending „Streuung“, „Varianz (auch Streuungsquadrat)“ the pending „Streuungsquadrat“",
  eq(one("Standardabweichung (früher Streuung)", "Standardabweichung"), { forms: [], pending: ["Streuung"] }) && eq(one("Varianz (auch Streuungsquadrat)", "Varianz"), { forms: [], pending: ["Streuungsquadrat"] }));
const RANGE4 = fact("F-range4", { conceptId: "C-range", subject: "Spannweite", value: "die Differenz zwischen Maximum und Minimum", page: 4, anchor: "Die Spannweite ist die Differenz zwischen Maximum und Minimum.",
  accept: [{ form: "Spannweite", origin: "key" }] });
const P4 = "Streuungsmaße\nDie Spannweite ist die Differenz zwischen Maximum und Minimum.\nSpannweite = Maximum – Minimum";
const rangeKey = reverseKey(ctxWith([RANGE4], { units: [unit("C-range", "Spannweite", 4)], slides: new Map([["S1|4", { title: "Streuungsmaße", text: P4 }]]), pages: new Map([["S1|4", P4]]) },
  [], [concept("C-range", "Spannweite")]), RANGE4, []).key;
check("…so the reverse key „Spannweite“ on that page accepts no „Maximum“ (the review's probe graded „Maximum“ right)",
  eq(rangeKey.accept.map((a) => a.form), ["Spannweite"]) && gradeTerm("Maximum", rangeKey, { lexicon: LEXICON }).verdict !== "correct", rangeKey);
const LAGE = fact("F-lage", { conceptId: "C-lage", subject: "Lagemaße", value: "Kennwerte der zentralen Tendenz einer Verteilung", page: 20, accept: [{ form: "Lagemaße", origin: "key" }],
  anchor: "Lagemaße: Kennwerte der zentralen Tendenz einer Verteilung" });
const LAGE_TEXT = "Lagemaße\nLagemaße: Kennwerte der zentralen Tendenz einer Verteilung\nLagemaße = Mittelwert, Median, Modus";
const lageLex: ModuleLexicon = { ...LEXICON, terms: [...LEXICON.terms, term("concept:C-lage", "concept", "C-lage", "Lagemaße"), term("concept:C-mw", "concept", "C-mw", "Mittelwert")] };
const lageCtx = ctxWith([LAGE], { lexicon: lageLex, units: [unit("C-lage", "Lagemaße", 20)], slides: new Map([["S1|20", { title: "Lagemaße", text: LAGE_TEXT }]]),
  pages: new Map([["S1|20", LAGE_TEXT]]) }, [], [concept("C-lage", "Lagemaße"), concept("C-mw", "Mittelwert")]);
check("…and „Lagemaße = Mittelwert, Median, Modus“ makes no other unit's term the key's own: „Mittelwert“ never grades right for „Lagemaße“",
  !pageAliases(lageCtx, LAGE, "Lagemaße").owners.includes("C-mw") && gradeTerm("Mittelwert", reverseKey(lageCtx, LAGE, []).key, { lexicon: lageLex }).verdict !== "correct",
  pageAliases(lageCtx, LAGE, "Lagemaße"));

// §2 a cue's equals

console.log("§2 a cue and the key's printed equals (GEN-1)");
const VAL = fact("F-val", { conceptId: "C-val", subject: "Validität", value: "das Ausmaß, in dem ein Test misst, was er messen soll", page: 6, accept: [{ form: "Validität", origin: "key" }],
  anchor: "Validität: das Ausmaß, in dem ein Test misst, was er messen soll" });
const MW = fact("F-mw", { conceptId: "C-mw", subject: "Mittelwert", value: "die Summe der Werte geteilt durch ihre Anzahl", page: 7, accept: [{ form: "Mittelwert", origin: "key" }],
  anchor: "Mittelwert: die Summe der Werte geteilt durch ihre Anzahl" });
const GLOSS = slides({ 6: "Gütekriterien\nValidität: das Ausmaß, in dem ein Test misst, was er messen soll\nValidität = Gültigkeit",
  7: "Lagemaße\nMittelwert: die Summe der Werte geteilt durch ihre Anzahl\nMittelwert = arithmetisches Mittel" });
const glossCtx = ctxWith([VAL, MW], { units: [unit("C-val", "Validität", 6), unit("C-mw", "Mittelwert", 7)], slides: GLOSS,
  pages: new Map([...GLOSS].map(([k, s]) => [k, s.text])) }, [], [...byConcept.values(), concept("C-val", "Validität"), concept("C-mw", "Mittelwert")]);
const reverse = (f: ItemFact, text: string) => quickDrafts({ cues: [cue("F1", "reverse", text)] }, quickInput({ factIds: [f.id] }), { L1: "L1", F1: f.id }, glossCtx).drafts[0];
const keyOf = (d: ReturnType<typeof reverse>): TermKey | null => (d?.draft.secret.family === "reverse_cue" ? d.draft.secret.key : null);
const namedVal = reverse(VAL, "Welches Gütekriterium bezeichnet die Gültigkeit eines Tests?"), plainVal = reverse(VAL, "Welches Gütekriterium beschreibt die Angemessenheit einer Messung für ihren Zweck?");
check("a cue naming the printed equal „Gültigkeit“ is no leak: no reason, the equal pending for that item (the review retired it answer_in_cue)",
  !!namedVal && !namedVal.reasons.length && !!keyOf(namedVal)?.pending.includes("Gültigkeit") && !keyOf(namedVal)?.accept.some((a) => a.form === "Gültigkeit"), namedVal);
check("…a cue that does not name it keeps it accepted: „Gültigkeit“ grades right",
  !!plainVal && !plainVal.reasons.length && gradeTerm("Gültigkeit", keyOf(plainVal) as TermKey).verdict === "correct", plainVal);
const arith = reverse(MW, "Welcher Lagewert wird arithmetisch aus allen Werten berechnet?");
check("a word of an accepted equal never leaks alone: „arithmetisch“ beside „Mittelwert = arithmetisches Mittel“ retires nothing, the equal still accepted",
  !!arith && !arith.reasons.length && !!keyOf(arith)?.accept.some((a) => a.form === "arithmetisches Mittel"), arith);
check("`cueKey`: the label and every other form leak as before; only the printed forms leave the leak list",
  eq(cueKey({ label: "Validität", ownerId: "F-val", slotType: "term", accept: [{ form: "Validität", origin: "key" }, { form: "Gültigkeit", origin: "page" }, { form: "Validity", origin: "page" }], pending: [] },
    ["Gültigkeit"], "Wie heißt dieses Gütekriterium?").leak, ["Validität", "Validität", "Validity"]));

// §3 the names cue's redo

console.log("§3 the names cue's redo (COR-2)");
const fa = (n: string, value: string, pos: number) =>
  fact(`F-fa-${pos}`, { conceptId: "C-fa", type: "classification", facet: "classification", setId: "S-fa", pos, subject: `Typ-${n}-Fehler`, relation: ":", value, page: 13 });
const FA = [fa("I", "Alpha-Fehler", 1), fa("II", "Beta-Fehler", 2)];
const FA_SET: ItemSet = { ...SCALES, id: "S-fa", conceptId: "C-fa", name: "Zwei Fehlerarten", ordered: false, size: 2, anchor: "Typ-I-Fehler: Alpha-Fehler", page: 13, members: FA };
const PAGE_13 = "Fehlerarten\nTyp-I-Fehler: Alpha-Fehler (die Nullhypothese wird fälschlich verworfen)\nTyp-II-Fehler: Beta-Fehler (die Nullhypothese wird fälschlich beibehalten)";
const FC = ctxWith(FA, { pages: new Map([...PAGES, ["S1|13", PAGE_13]]) }, [FA_SET], [...byConcept.values(), concept("C-fa", "Fehlerarten", { kern: true })]);
const NAMES = "Nenne die zwei Fehlerarten mit ihren Namen.", OWN = "Welche zwei Fehler können bei einer Testentscheidung auftreten?";
const setRun = (text: string, redo: { ref: string; form: string; text: string; reason: string }[] = []) =>
  quickDrafts({ cues: [cue("S1", "set", text)] }, quickInput({ setIds: ["S-fa"], redo }), { L1: "L1", S1: "S-fa" }, FC);
check("round 1: a cue asking no names is drafted with code's names cue (P9h6 item 3)", setRun("Nenne die zwei Fehlerarten.").drafts[0]?.draft.text === NAMES);
const again = setRun(OWN, [{ ref: "S-fa", form: "set", text: NAMES, reason: "ambiguous: the cue fits two lists" }]);
check("the redo after the blind check retired code's names cue keeps the author's rephrasing — its check, a warning, one draft (the review drafted the retired text again)",
  again.drafts.length === 1 && again.drafts[0].draft.text === OWN && again.warnings.some((w) => w.includes("was retired before: the author's cue stays")), again);
check("…a redo whose retired cue was the author's own still gets code's names cue",
  setRun(OWN, [{ ref: "S-fa", form: "set", text: "Welche Fehler gibt es beim Testen?", reason: "ambiguous: …" }]).drafts[0]?.draft.text === NAMES);
const dead = namesCueDraft(FC, cue("S1", "set", "x"), "S-fa", ["set_values: x"], [NAMES]), alive = namesCueDraft(FC, cue("S1", "set", "x"), "S-fa", ["set_values: x"]);
check("`namesCueDraft`: a set-like Kern whose redo died at code gets no names cue when its retired cue was that very cue — its line says so; without that, as P9h4",
  dead.built === null && /was retired before: no item$/.test(dead.line ?? "") && alive.built?.draft.text === NAMES, [dead, alive.line]);

// §4 the module's units

console.log("§4 the module's units (PIN-lexicon-units)");
const uf = (id: string, conceptId: string, setId: string | null, subject: string, value: string) => ({ id, conceptId, sourceId: "S1", setId, type: "classification", keySlot: "subject", subject, value, relation: ":" });
const UFACTS = [uf("F-l1", "C-lage", "S-lage", "Modus", "häufigster Wert"), uf("F-l2", "C-lage", "S-lage", "Median", "mittlerer Wert"), uf("F-l3", "C-lage", "S-lage", "arithmetisches Mittel", "Durchschnitt"),
  uf("F-z1", "C-zt", "S-zt", "Modus", "häufigster Wert"), uf("F-z2", "C-zt", "S-zt", "Median", "teilt die Verteilung in zwei Hälften"), uf("F-z3", "C-zt", "S-zt", "arithmetisches Mittel", "Summe durch n"),
  uf("F-f1", "C-fe", "S-fe", "Typ-I-Fehler", "Alpha-Fehler"), uf("F-f2", "C-fe", "S-fe", "Typ-II-Fehler", "Beta-Fehler")];
const UTERMS: LexiconTerm[] = [term("concept:C-lage", "concept", "C-lage", "Lagemaße"), term("concept:C-zt", "concept", "C-zt", "Maße der zentralen Tendenz"),
  term("concept:C-fe", "concept", "C-fe", "Fehlerarten"), ...UFACTS.map((f) => ({ ...term(`member:${f.id}`, "set_member", f.id, f.subject), setId: f.setId as string }))];
const UNITS = unitsOf(UTERMS, UFACTS);
check("`unitsOf`: each concept term's unit with its label lists, sources and fact ids; a value-named numbered frame's members with their frame and names",
  eq(UNITS.map((u) => [u.id, u.name, u.lists, u.sources, u.factIds]), [["C-lage", "Lagemaße", [["Modus", "Median", "arithmetisches Mittel"]], ["S1"], ["F-l1", "F-l2", "F-l3"]],
    ["C-zt", "Maße der zentralen Tendenz", [["Modus", "Median", "arithmetisches Mittel"]], ["S1"], ["F-z1", "F-z2", "F-z3"]], ["C-fe", "Fehlerarten", [["Typ-I-Fehler", "Typ-II-Fehler"]], ["S1"], ["F-f1", "F-f2"]]])
  && eq(UNITS[2].frames, [{ factId: "F-f1", frame: "Typ-I-Fehler", names: ["Alpha-Fehler"] }, { factId: "F-f2", frame: "Typ-II-Fehler", names: ["Beta-Fehler"] }]) && !UNITS[0].frames, UNITS);
const median = fact("F-z2", { conceptId: "C-zt", type: "classification", facet: "classification", setId: "S-zt", pos: 2, subject: "Median", relation: ":", value: "teilt die Verteilung in zwei Hälften", page: 8 });
const owners = (units: ModuleLexicon["units"]) => twinOwners({ lexicon: { moduleCode: "M2", terms: UTERMS, units } }, median, "Median");
check("…which the twin rules read: from `unitsOf`, the label twin „Lagemaße“ and its „Median“ are the key's own; without units, nothing",
  owners(UNITS).includes("C-lage") && owners(UNITS).includes("F-l2") && !owners(undefined).length, owners(UNITS));

// §5 short forms and bounds

console.log("§5 short forms and compound bounds (PIN-item5-shortform, PIN-compound-bounds)");
const TYP: TermKey = { label: "Typ I", ownerId: "F-qt1", slotType: "term", accept: [{ form: "Typ I", origin: "key" }], pending: [] };
const QLEX: ModuleLexicon = { moduleCode: "M2", terms: [term("fact:F-qt1", "fact", "F-qt1", "Typ I"), term("concept:C-q1", "concept", "C-q1", "Typ-I-Quadratsumme"),
  term("concept:C-q2", "concept", "C-q2", "Typ-II-Quadratsumme")] };
const qLabels = new Map(QLEX.terms.map((t) => [t.id, t.label]));
// The cue names no head („Quadratsumme“): the head-twin rule (`concept-head-names.ts › headTwin`) owns nothing, only the short form does.
const qItem = stored("I-qt1", "reverse_cue", { family: "reverse_cue", key: TYP }, { text: "Welche Zerlegung der Varianz folgt der Reihenfolge der Faktoren?", conceptId: "C-qs" });
const qJudge = (fits: string[]) => judgeCandidates(result(fits), qItem, { Q1: "I-qt1", N1: "fact:F-qt1", N2: "concept:C-q1", N3: "concept:C-q2", "key:F-qt1": "N1" },
  (id) => qLabels.get(id), { purpose: "draft", lexicon: QLEX });
check("a long form the grader does not accept („Typ-I-Quadratsumme“ for „Typ I“: wrong) is the key's own by its short form — beside the key and alone; „Typ-II-Quadratsumme“ retires",
  gradeTerm("Typ-I-Quadratsumme", TYP, { lexicon: QLEX }).verdict !== "correct" && qJudge(["N1", "N2"]).ok && qJudge(["N2"]).ok && !qJudge(["N1", "N3"]).ok
  && qJudge(["N1", "N3"]).reason === "fits: also Typ-II-Quadratsumme", [qJudge(["N1", "N2"]), qJudge(["N2"]), qJudge(["N1", "N3"])]);
const near = (answer: string, label: string) => { const key: TermKey = { label, ownerId: "F-x", slotType: "term", accept: [{ form: label, origin: "key" }], pending: [] };
  return nearMiss(answer, key, gradeTerm(answer, key, {})).verdict; };
check("`nearMiss` at its bounds: a head of 3 letters („Typ“ for „Fehlertyp“) and a modifier of 1 or 2 letters („Test“ for „t-Test“, „Wert“ for „p-Wert“, „IQ-Wert“) stay wrong; „Abweichung“ for „Standardabweichung“, „Wert“ for „Kennwert“ pending",
  near("Typ", "Fehlertyp") === "wrong" && near("Test", "t-Test") === "wrong" && near("Wert", "p-Wert") === "wrong" && near("Wert", "IQ-Wert") === "wrong"
  && near("Abweichung", "Standardabweichung") === "pending" && near("Wert", "Kennwert") === "pending",
  [near("Typ", "Fehlertyp"), near("Test", "t-Test"), near("Wert", "p-Wert"), near("Abweichung", "Standardabweichung"), near("Wert", "Kennwert")]);

finish("test-team-items-p9h6r.ts");
