// @suite teamitemsio
// Team engine — the fourth live run's item findings (P9f Must 1, Should 2, call 3), pure; eighth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — fourth live run“ and its P9f decisions):
 *   §1 code checks that retired good items (Must 1: 7 of the run's 14 wrong retirements — R1, R5, R7, R8, R13, R15, R29;
 *      R17 and R31's list grading is the grading slot's): a clause VALUE's subject, a class noun named as the class asked,
 *      a printed noun, a member naming a unit, a member of the key's own unit, „für“ that means 'about'. R6, the core cue
 *      that pasted its column after every row, stays retired.
 *   §2 the model check's synonyms of the key (Should 2: R11, R12, R14, R23 and R2's CONTEXT): an acronym's expansion on
 *      record, a variant printed on the key's page, the same answer restated or expanded, a list named otherwise, the
 *      definition of a unit a fact names.
 *   §3 a Kern's only core fact is asked by its core, never by a fact item too (call 3).
 * Every case has its still-rejected counterpart. Test content: statistics and psychology (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 code checks · §2 synonyms of the key · §3 one core fact, one item

import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import type { ItemFact, ItemReads } from "../src/lib/quiz/team-items-reads";
import { soleCoreOf } from "../src/lib/quiz/team-items-reads";
import type { CheckFact } from "../src/lib/concepts/concept-item-checks";
import { cueContradictions } from "../src/lib/concepts/concept-item-checks";
import { valueLeaks, valueSubjectOf } from "../src/lib/concepts/concept-item-cues";
import { printedNoun } from "../src/lib/concepts/concept-item-keys";
import { keyTermKind } from "../src/lib/concepts/concept-item-terms";
import { contrastPairs, normalizeDe, tokensOf, withParts } from "../src/lib/concepts/concept-normalize";
import { gradeTerm } from "../src/lib/concepts/concept-match";
import { keyOwnersOnPage, reverseKey } from "../src/lib/team/team-item-keys";
import { pageAliases } from "../src/lib/team/team-item-page-forms";
import { quickDrafts, type DraftUnit } from "../src/lib/team/team-item-drafts";
import { judgeCandidates, judgeSolve } from "../src/lib/team/team-item-acceptance";
import { ambiguityOverForms, sameAnswerInside, solveFactIds } from "../src/lib/team/team-item-solve";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import {
  FACTS, LEXICON, byConcept, check, concept, ctxOf, ctxWith, cue, eq, fact, finish, quickInput, reads, reasonsOf, stored, targetsOf, taskOf, term, texts,
} from "./team-items-fixtures";

const unit = (id: string, name: string, pageFrom: number, pageTo = pageFrom): DraftUnit => ({ id, name, sourceId: "S1", pageFrom, pageTo });
const cell = (subject: string, value: string, anchor: string, qualifier = ""): CheckFact =>
  ({ id: `F-${subject}`, type: "property", subject, relation: "", value, qualifier, direction: "none", system: null, keySlot: "value", anchor });
const toks = (s: string) => withParts(tokensOf(normalizeDe(s)));
const result = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "", verdict: null, uses: [], operation: "recall",
  leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o }) as CheckResult;

// §1 code checks (Must 1)
function codeChecks() {
  console.log("P9f — code checks retire no good item");
  // R7: the clause VALUE's grammatical subject
  const clause = (value: string) => ({ ...cell("Signifikanztest", value, `Unterschied zum Konfidenzintervall: ${value}`), relation: "Unterschied zum Konfidenzintervall:" });
  const long = clause("Teststatistiken werden nicht aus der Stichprobe geschätzt, sondern aus der Nullhypothese abgeleitet");
  check("`valueSubjectOf`: the content word a clause VALUE opens with before its finite verb; never a phrase without one",
    valueSubjectOf(long.value) === "teststatistiken" && valueSubjectOf("Die Residuen sind normalverteilt") === "residuen" && valueSubjectOf("aus der Nullhypothese abgeleitet") === null
    && valueSubjectOf("Teststatistiken aus der Nullhypothese") === null);
  check("a cue naming the clause's subject leaks nothing (the run's R7)",
    !valueLeaks("Signifikanztest – wie kommt es zur Bildung von Teststatistiken? Ein Satz.", [long], ["Signifikanztest"]).length,
    valueLeaks("Signifikanztest – wie kommt es zur Bildung von Teststatistiken? Ein Satz.", [long], ["Signifikanztest"]));
  check("…the rest of the clause still leaks, and so does the subject of a short clause or of no clause at all",
    valueLeaks("Signifikanztest – werden Teststatistiken aus der Stichprobe geschätzt? Ein Satz.", [long], ["Signifikanztest"]).includes("stichprobe")
    && valueLeaks("Signifikanztest – wie entstehen Teststatistiken? Ein Satz.", [clause("Teststatistiken werden abgeleitet")], ["Signifikanztest"]).includes("teststatistiken")
    && valueLeaks("Signifikanztest – wie entstehen Teststatistiken? Ein Satz.", [clause("Teststatistiken aus der Nullhypothese und dem Modell")], ["Signifikanztest"]).includes("teststatistiken"));

  // R8, R6: a class noun named as the class asked
  const zero = cell("Gruppe 0", "keiner", "Gruppe 0 | Messzeitpunkt | keiner", "Messzeitpunkt");
  const cells = [zero, cell("Gruppe A", "Treatment A", "Gruppe A | Treatment A"), cell("Gruppe B", "Treatment B", "Gruppe B | Treatment B")];
  check("a one-noun QUALIFIER and a cell's column named as the class the cue asks within leak nothing (the run's R8)",
    !valueLeaks("Versuchsplan – welche Messzeitpunkte liegen bei Gruppe 0 vor? Ein Satz.", [zero], ["Versuchsplan"]).length
    && !valueLeaks("Versuchsplan – welches Treatment erhalten Gruppe A und Gruppe B? Zwei Sätze.", cells.slice(1), ["Versuchsplan"]).length,
    valueLeaks("Versuchsplan – welche Messzeitpunkte liegen bei Gruppe 0 vor? Ein Satz.", [zero], ["Versuchsplan"]));
  check("…a core cue pasting the column after every row leaks it (R6 stays retired), as does the class named elsewhere or a VALUE that is the class alone",
    valueLeaks("Versuchsplan – was gilt für Gruppe 0, Gruppe A: Treatment und Gruppe B: Treatment? Zwei bis drei Sätze.", cells, ["Versuchsplan"]).includes("treatment")
    && valueLeaks("Versuchsplan – Gruppe 0: wann liegt der Messzeitpunkt? Ein Satz.", [zero], ["Versuchsplan"]).includes("messzeitpunkt")
    && valueLeaks("Versuchsplan – welches Treatment erhält Gruppe C? Ein Satz.", [cell("Gruppe C", "Treatment", "Gruppe C | Treatment")], ["Versuchsplan"]).includes("treatment")
    && valueLeaks("Versuchsplan – welche Messzeitpunkte liegen bei Gruppe 0 vor? Ein Satz.", [{ ...zero, qualifier: "Messzeitpunkt T0" }], ["Versuchsplan"]).length > 0);

  // R13, R29: a printed noun is a term
  check("`printedNoun`: a noun after any word of its line (the run's R13), a noun after its printed adjective (R29), a transcript's line",
    printedNoun("Varianzanalyse", { anchor: "Stufe 2 Varianzanalyse" }) && printedNoun("ANOVA-basierte Kennwerte", { anchor: "ANOVA-basierte Kennwerte: Eta-Quadrat, Omega-Quadrat" })
    && printedNoun("lineare Regression", { anchor: "die lineare Regression schätzt" }) && printedNoun("Varianzanalyse", { anchor: "Stufe 2", pages: ["Modelle\n[aus Bild gelesen]\nStufe 2 Varianzanalyse"] })
    && keyTermKind("Varianzanalyse", "german", { names: [], language: "german" }, { type: "property", relation: "", keySlot: "value", anchor: "Stufe 2 Varianzanalyse" }) === "printed");
  check("…never alone at a line's start, a capitalised first word („Zentrale Tendenz“), a page that is no transcript, three words or English",
    !printedNoun("Varianzanalyse", { anchor: "Varianzanalyse: Vergleich mehrerer Mittelwerte" }) && !printedNoun("Zentrale Tendenz", { anchor: "Zentrale Tendenz" })
    && !printedNoun("Varianzanalyse", { anchor: "Stufe 2", pages: ["Modelle\nStufe 2 Varianzanalyse"] }) && !printedNoun("einfache lineare Regression", { anchor: "die einfache lineare Regression" })
    && !printedNoun("Varianzanalyse", { anchor: "Stufe 2 Varianzanalyse" }, "english"));

  // R1, R15: a member naming a unit, a member of the key's own unit
  const mem = fact("F-kw-var", { conceptId: "C-kw", type: "classification", subject: "Varianz", value: "Streuungsmaß", setId: "S-kw", pos: 1, page: 2, keySlot: "subject", anchor: "Kennwerte: Varianz" });
  const terms = [term("concept:C-var", "concept", "C-var", "Varianz"), term("fact:F-var", "fact", "F-var", "Varianz"), term("member:F-kw-var", "set_member", "F-kw-var", "Varianz")];
  check("`keyOwnersOnPage`: a list member keyed by its SUBJECT names the unit of that name on any page, with its terms (the run's R1); a plain fact only on its page",
    eq(keyOwnersOnPage([unit("C-var", "Varianz", 9)], terms, mem), ["C-var", "C-var", "F-var", "F-kw-var"]) && eq(keyOwnersOnPage([unit("C-var", "Varianz", 9)], terms, { ...mem, setId: null }), []));
  const own = fact("F-lg-md", { conceptId: "C-lage", subject: "Median", value: "robust gegenüber Ausreißern", tier: "T2", page: 4 });
  const ownMember = term("member:F-lg-m", "set_member", "F-lg-m", "Median"), otherMember = term("member:F-kw-m", "set_member", "F-kw-m", "Median");
  check("…a member of the key's own unit labelled as the key is its own line (the run's R15, a T3 member); a member of another unit is none",
    eq(keyOwnersOnPage([], [ownMember, otherMember], own, new Set(["F-lg-md", "F-lg-m"])), ["F-lg-m"]));
  const lageFacts = [own, fact("F-lg-m", { conceptId: "C-lage", subject: "Median", value: "Lagemaß", setId: "S-lage", tier: "T3", keySlot: "value", page: 4 })];
  const lageConcepts = [...byConcept.values(), concept("C-lage", "Lagemaße"), concept("C-kw", "Kennwerte")];
  const lex = (terms: typeof ownMember[]) => ({ ...LEXICON, terms: [...LEXICON.terms.filter((t) => t.label !== "Median"), ...terms] });
  const rev = (terms: typeof ownMember[]) => reasonsOf(ctxWith(lageFacts, { lexicon: lex(terms) }, [], lageConcepts), "F1", "F-lg-md",
    cue("F1", "reverse", "Welches Lagemaß ist robust gegenüber Ausreißern?")) ?? ["no draft"];
  check("…so its reverse cue is no homonym while only its own member shares the name; another unit's member still makes it one",
    !rev([ownMember]).length && rev([ownMember, otherMember]).some((r) => r.startsWith("homonym")), [rev([ownMember]), rev([ownMember, otherMember])]);

  // R5: „für“ meaning 'about'
  check("`contrastPairs`: „für“ and „gegen“ contrast only after the same word, as prepositions („spricht für / gegen“); inside a word as before",
    !contrastPairs(toks("welche Regel gilt für die Testplanung"), toks("Tests werden gegen die Nullhypothese gerechnet")).length
    && eq(contrastPairs(toks("was spricht für die Hypothese"), toks("die Befunde spricht gegen die Hypothese")), [["fuer", "gegen"]])
    && eq(contrastPairs(["fuer"], ["gegen"]), [["fuer", "gegen"]]) && eq(contrastPairs(["dafuer"], ["dagegen"]), [["dafuer", "dagegen"]]));
  const rule = { ...cell("Effektstärke", "es werden nur Tests gegen die Nullhypothese gerechnet", "Effektstärke: es werden nur Tests gegen die Nullhypothese gerechnet"), relation: ":" };
  check("…so a cue asking which rule holds „für“ something contradicts no fact stating „gegen“ (the run's R5); one arguing the other side still does",
    !cueContradictions("Effektstärke – welche Regel gilt für die Testplanung? Ein Satz.", [rule]).length
    && cueContradictions("Effektstärke – was spricht für die Nullhypothese? Ein Satz.", [{ ...rule, value: "das Konfidenzintervall spricht gegen die Nullhypothese" }]).length > 0
    && eq(contrastPairs(toks("welche Argumente für die Hypothese"), toks("ein Argument gegen die Hypothese")), [["fuer", "gegen"]]));
}

// §2 synonyms of the key (Should 2)
async function synonyms() {
  console.log("P9f — a synonym, expansion or variant of the key retires nothing");
  const mad = fact("F-mad", { conceptId: "C-sm", subject: "MAD", value: "mittlere Distanz zum Median", page: 6, accept: [{ form: "MAD", origin: "key" }], anchor: "MAD: mittlere Distanz zum Median" });
  const exp = fact("F-mad-x", { conceptId: "C-sm", subject: "mittlere absolute Abweichung", value: "MAD", page: 5, tier: "T3", anchor: "mittlere absolute Abweichung: MAD" });
  const syn = fact("F-disp", { conceptId: "C-sm", subject: "Streuung", relation: "=", value: "Dispersion", page: 5, tier: "T3", anchor: "Streuung = Dispersion" });
  const anova = fact("F-anova", { conceptId: "C-sm", type: "property", subject: "Mittelwertvergleiche", relation: "nutzen", value: "ANOVA", keySlot: "value", page: 6, anchor: "Mittelwertvergleiche nutzen ANOVA" });
  const lexicon = { ...LEXICON, terms: [...LEXICON.terms, term("fact:F-mad", "fact", "F-mad", "MAD"), term("fact:F-mad-x", "fact", "F-mad-x", "mittlere absolute Abweichung"),
    term("fact:F-disp", "fact", "F-disp", "Streuung"), term("concept:C-dsp", "concept", "C-dsp", "Dispersion"), term("fact:F-anova", "fact", "F-anova", "ANOVA", [], "other"),
    term("concept:C-ea", "concept", "C-ea", "einfaktorielle ANOVA"), term("member:F-zw", "set_member", "F-zw", "zweifaktorielle ANOVA"), term("concept:C-ttest", "concept", "C-ttest", "t-Test")] };
  const slides = new Map([["S1|5", { title: "Streuungsmaße", text: "Streuungsmaße\nmittlere absolute Abweichung: MAD\nStreuung = Dispersion\nt-Test" }],
    ["S1|6", { title: "Streuungsmaße II", text: "MAD: mittlere Distanz zum Median\nMittelwertvergleiche nutzen ANOVA\neinfaktorielle ANOVA" }],
    ["S1|9", { title: "Versuchspläne", text: "zweifaktorielle ANOVA" }]]);
  const concepts = [...byConcept.values(), concept("C-sm", "Streuungsmaße", { pageFrom: 5, pageTo: 6 } as never)];
  const c = ctxWith([mad, exp, syn, anova], { lexicon, slides, units: [unit("C-sm", "Streuungsmaße", 5, 6), unit("C-ttest", "t-Test", 12)] }, [], concepts);
  const al = (f: ItemFact) => pageAliases(c, f, f.keySlot === "value" ? f.value : f.subject);
  check("`pageAliases`: an acronym's expansion on record is accepted (the run's R23), either way round",
    eq(al(mad).forms, ["mittlere absolute Abweichung"]) && eq(al(exp).forms, ["MAD"]), [al(mad), al(exp)]);
  check("…[P9h6, re-premised] a synonym on record printed on the key's page as „Streuung = Dispersion“ is accepted; a variant printed on its pages stays pending (the run's R14)",
    eq(al(syn), { forms: ["Dispersion"], pending: [], owners: ["C-dsp"], printed: ["Dispersion"] }) && eq(al(anova).pending, ["einfaktorielle ANOVA"]) && !al(anova).forms.length, [al(syn), al(anova)]);
  check("…a variant printed off the key's pages, a different term on them and a number its definition states are none of these",
    !al(anova).pending.includes("zweifaktorielle ANOVA") && ![...al(mad).forms, ...al(mad).pending].includes("t-Test")
    && !pageAliases(ctxWith([fact("F-alpha5", { conceptId: "C-sm", subject: "Signifikanzniveau", value: "0,05", page: 5 })], { lexicon: { ...lexicon, terms: [...lexicon.terms, term("fact:F-a5", "fact", "F-a5", "0,05", [], "number")] }, slides,
      units: [unit("C-sm", "Streuungsmaße", 5, 6)] }, [], concepts), fact("F-alpha5", { conceptId: "C-sm", subject: "Signifikanzniveau", value: "0,05", page: 5 }), "Signifikanzniveau").forms.length);
  const key = reverseKey(c, anova, []).key;
  const keyMap = { Q1: "I-an", N1: "fact:F-anova", N2: "concept:C-ea", N3: "member:F-zw", "key:F-anova": "N1" };
  const item = stored("I-an", "reverse_cue", { family: "reverse_cue", key }, { text: "Welches Verfahren nutzen Mittelwertvergleiche?" });
  const labels = new Map(lexicon.terms.map((t) => [t.id, t.label]));
  const judged = (fits: string[]) => judgeCandidates(result({ fits }), item, keyMap, (id) => labels.get(id), { purpose: "draft", lexicon });
  check("…so a candidates check naming the key and its printed variant retires nothing, [P9h6, re-premised] nor one naming a variant off its pages that holds the key (the grader sends it pending); the variant grades pending, never right",
    judged(["N1", "N2"]).ok && judged(["N1", "N3"]).ok && gradeTerm("einfaktorielle ANOVA", key).verdict === "pending", [judged(["N1", "N2"]), judged(["N1", "N3"]), key.pending]);
  const madKey = reverseKey(c, mad, []).key;
  const madItem = stored("I-mad", "reverse_cue", { family: "reverse_cue", key: madKey }, { text: "Welches Streuungsmaß misst die mittlere Distanz zum Median?" });
  check("…and one naming the acronym and its expansion retires nothing: the expansion is the key's own line",
    judgeCandidates(result({ fits: ["N1", "N2"] }), madItem, { Q1: "I-mad", N1: "fact:F-mad", N2: "fact:F-mad-x", "key:F-mad": "N1" }, (id) => labels.get(id), { purpose: "draft", lexicon }).ok
    && gradeTerm("mittlere absolute Abweichung", madKey).verdict === "correct");

  // R11, R12: the same answer restated or expanded
  const q1 = fact("F-q1", { conceptId: "C-av", subject: "Varianzanalyse", relation: ":", value: "Quadratsummenzerlegung", page: 5 });
  const q2 = fact("F-q2", { conceptId: "C-list", subject: "Varianzanalyse", relation: "", value: "Streuungszerlegung/Quadratsummenzerlegung", page: 3, setId: "S-v" });
  const q3 = fact("F-q3", { conceptId: "C-av", subject: "Varianzanalyse", relation: ":", value: "Zerlegung der Quadratsummen in Effekt und Fehler", page: 5 });
  const q4 = fact("F-q4", { conceptId: "C-av", subject: "Varianzanalyse", relation: ":", value: "Voraussetzung: normalverteilte Residuen", page: 5 });
  const fwd = stored("I-q", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: "Varianzanalyse: Quadratsummenzerlegung", factIds: ["F-q1"], core: true, kind: "fact" }] },
    { text: "Varianzanalyse – welches Prinzip liegt ihr zugrunde?", conceptId: "C-av", targets: targetsOf({ facts: ["F-q1"] }) });
  const qMap = { Q1: "I-q", F1: "F-q1", F2: "F-q2", F3: "F-q3", F4: "F-q4" };
  const solveFacts = new Map([q1, q2, q3, q4].map((f) => [f.id, f]));
  const ambiguous = (note: string, o: Partial<CheckResult> = {}) => judgeSolve(result({ ambiguous: { yes: true, note }, answer: "Quadratsummenzerlegung", uses: ["F1"], ...o }), fwd, qMap, solveFacts);
  check("`sameAnswerInside`: a second answer that restates the core fact (a list member's „Streuungszerlegung/…“) or expands it on its page is the same answer (R11, R12)",
    ambiguous("Neben „Quadratsummenzerlegung“ (F1, F2) beschreibt F3 dieselbe Zerlegung; auch „Streuungszerlegung“ (F2).").ok
    && sameAnswerInside("F3 zerlegt die Quadratsummen", fwd, qMap, solveFacts), ambiguous("Neben „Quadratsummenzerlegung“ (F1, F2) beschreibt F3 dieselbe Zerlegung; auch „Streuungszerlegung“ (F2)."));
  check("…another fact of the subject saying something else is a second answer, so is a quote no such fact carries",
    !ambiguous("Neben „Quadratsummenzerlegung“ (F1) nennt F4 die Normalverteilung als Grundlage.").ok && !ambiguous("Auch „Regressionsanalyse“ (F3) wäre vertretbar.").ok);
  check("…an answer from a fact restating the core one uses the asked fact (the run's R12: the list member's form); one from another fact misses it",
    judgeSolve(result({ answer: "Streuungszerlegung", uses: ["F2"] }), fwd, qMap, solveFacts).ok
    && judgeSolve(result({ answer: "normalverteilte Residuen", uses: ["F4"] }), fwd, qMap, solveFacts).reason === "answer: misses the asked fact");
  check("`solveFactIds`: the elements' facts, list members and every CONTEXT fact of the call", eq(solveFactIds([fwd], qMap).sort(), ["F-q1", "F-q2", "F-q3", "F-q4"]));

  // R31: a list named otherwise
  const e1 = fact("F-e1", { conceptId: "C-err", subject: "Typ-I-Fehler", value: "Alpha-Fehler/falsch positiv", setId: "S-err" });
  const e2 = fact("F-e2", { conceptId: "C-err", subject: "Typ-II-Fehler", value: "Beta-Fehler/falsch negativ", setId: "S-err" });
  const setItem = stored("I-err", "set_recall", { family: "set_recall", ordered: false, members: [
    { label: "Typ-I-Fehler", accept: [{ form: "Typ-I-Fehler", origin: "key" }], position: 1, factId: "F-e1" },
    { label: "Typ-II-Fehler", accept: [{ form: "Typ-II-Fehler", origin: "key" }], position: 2, factId: "F-e2" }] });
  const errFacts = new Map([e1, e2].map((f) => [f.id, f]));
  check("`ambiguityOverForms`: a list recall's second answer naming its members otherwise — their short labels, their VALUEs' parts — is no second list (R31)",
    ambiguityOverForms("Neben den vollen Namen ist auch die Nennung der Typen (Typ I bis Typ II) oder der Bezeichnungen (Alpha-Fehler, Beta-Fehler) vertretbar.", setItem, errFacts));
  check("…a phrase naming no member, or no phrase at all, is another list", !ambiguityOverForms("Auch (Typ I bis Typ III) wäre vertretbar.", setItem, errFacts)
    && !ambiguityOverForms("Auch eine andere Einteilung wäre vertretbar.", setItem, errFacts));

  // R2: the definition of a unit the fact names
  const out = fact("F-out", { conceptId: "C-out", type: "property", subject: "Ausreißer", relation: "=", value: "Werte weit außerhalb der übrigen Verteilung", tier: "T3", page: 2 });
  const outPlain = fact("F-out2", { conceptId: "C-out", type: "property", subject: "Ausreißer", relation: "verzerren", value: "den Mittelwert", tier: "T3", page: 2 });
  const medFwd = stored("I-mdf", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: "Median ist weitgehend robust gegenüber Ausreißern", factIds: ["F-md"], core: true, kind: "fact" }] },
    { text: "Median – wie reagiert er auf extreme Werte?", conceptId: "C-md", targets: targetsOf({ facts: ["F-md"] }) });
  const r2: ItemReads = { ...reads, lexicon: async () => ({ ...LEXICON, terms: [...LEXICON.terms, term("concept:C-out", "concept", "C-out", "Ausreißer")] }),
    conceptFacts: async (_u, ids) => [...FACTS, outPlain, out].filter((f) => ids.includes(f.conceptId)), items: async (_u, ids) => [medFwd].filter((i) => ids.includes(i.id)) };
  const contextOf = async (rd: ItemReads) => texts(await itemsIO(rd).check.compose(ctxOf(), taskOf("chk:qa:x:solve:0", "item_check", { mode: "solve", purpose: "draft", itemIds: ["I-mdf"] }))).join("\n");
  const shown = await contextOf(r2);
  check("the solve CONTEXT carries the definition of a unit the fact names, inflected too (the run's R2: p19's definition beside F15)",
    shown.includes("Ausreißer = Werte weit außerhalb der übrigen Verteilung") && !shown.includes("verzerren den Mittelwert"), shown.slice(0, 900));
  const undefinedUnit = await contextOf({ ...r2, conceptFacts: async (_u, ids) => [...FACTS, outPlain].filter((f) => ids.includes(f.conceptId)) });
  const test = fact("F-otest", { conceptId: "C-otest", type: "property", subject: "Ausreißertest", relation: "=", value: "Prüfung auf extreme Werte", tier: "T3", page: 2 });
  const unnamed = await contextOf({ ...r2, lexicon: async () => ({ ...LEXICON, terms: [...LEXICON.terms, term("concept:C-otest", "concept", "C-otest", "Ausreißertest")] }),
    conceptFacts: async (_u, ids) => [...FACTS, test].filter((f) => ids.includes(f.conceptId)) });
  check("…none when the named unit defines nothing, nor for a unit whose name the fact does not print as a word of its own („Ausreißertest“)",
    !undefinedUnit.includes("verzerren den Mittelwert") && !undefinedUnit.includes("Werte weit außerhalb") && !unnamed.includes("Prüfung auf extreme Werte"));
  // [P9f review, FID-1] The cap counts units that bring a definition: run 4's R2 call named four units before the one it needed.
  const five = fact("F-md5", { conceptId: "C-md", type: "property", subject: "Median", relation: "ist", value: "robuster als Mittelwert, Quartile, Perzentile und Dezile gegenüber Ausreißern", page: 4 });
  const fiveFwd = stored("I-md5", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: five.text, factIds: ["F-md5"], core: true, kind: "fact" }] },
    { text: "Median – wie verhält er sich bei extremen Werten?", conceptId: "C-md", targets: targetsOf({ facts: ["F-md5"] }) });
  const mw = fact("F-mw", { conceptId: "C-mw", type: "property", subject: "Mittelwert", relation: "reagiert", value: "empfindlich auf Ausreißer", tier: "T3", page: 2 });
  const quiet = ["C-mw", "C-qu", "C-pz", "C-dz"].map((id, i) => term(`concept:${id}`, "concept", id, ["Mittelwert", "Quartile", "Perzentile", "Dezile"][i]));
  const crowded = texts(await itemsIO({ ...r2, facts: async (_u, ids) => [five, ...FACTS].filter((f) => ids.includes(f.id)), items: async (_u, ids) => [fiveFwd].filter((i) => ids.includes(i.id)),
    lexicon: async () => ({ ...LEXICON, terms: [...LEXICON.terms, ...quiet, term("concept:C-out", "concept", "C-out", "Ausreißer")] }),
    conceptFacts: async (_u, ids) => [...FACTS, mw, outPlain, out].filter((f) => ids.includes(f.conceptId)) }).check.compose(ctxOf(),
    taskOf("chk:qa:x:solve:0", "item_check", { mode: "solve", purpose: "draft", itemIds: ["I-md5"] }))).join("\n");
  check("…the cap counts units that bring one: four named units without a definition, first in the lexicon, leave the fifth's in CONTEXT; they add nothing",
    crowded.includes("Ausreißer = Werte weit außerhalb der übrigen Verteilung") && !crowded.includes("empfindlich auf Ausreißer"), crowded.slice(0, 900));
}

// §3 one core fact, one item (call 3)
function oneCoreFact() {
  console.log("P9f — a Kern's only core fact is asked by its core, never by a fact item too");
  const kern = byConcept.get("C-sd")!;
  const sd = FACTS.find((f) => f.id === "F-sd")!;
  const second = fact("F-sd-2", { subject: "Standardabweichung", value: "in der Einheit der Messwerte", page: 3 });
  check("`soleCoreOf`: a Kern's only teachable core fact; none beside a second, for a unit no Kern, or on an outline line",
    soleCoreOf(kern, [sd]) === "F-sd" && soleCoreOf(kern, [sd, second]) === null && soleCoreOf({ ...kern, kern: false }, [sd]) === null && soleCoreOf(kern, [{ ...sd, outline: true }]) === null);
  const reply = { cues: [cue("F1", "reverse", "Welches Streuungsmaß ist die Quadratwurzel der Varianz?"), cue("U1", "core", "Standardabweichung – Definition? Ein Satz.")] };
  const keyMap = { L1: "L1", F1: "F-sd", U1: "C-sd" };
  const both = quickDrafts(reply, quickInput({ factIds: ["F-sd"], coreIds: ["C-sd"] }), keyMap, ctxWith([]));
  check("a call holding the Kern's core drafts no fact item of its only core fact — a warning instead; the core draft asks it",
    !both.drafts.some((d) => d.ref === "F-sd") && both.drafts.some((d) => d.form === "core" && d.facts.includes("F-sd")) && both.warnings.some((w) => w.includes("only core fact")), both.warnings);
  const plain = quickDrafts(reply, quickInput({ factIds: ["F-sd"] }), { L1: "L1", F1: "F-sd" }, ctxWith([]));
  const twoCore = quickDrafts(reply, quickInput({ factIds: ["F-sd"], coreIds: ["C-sd"] }), keyMap, ctxWith([second]));
  check("…a call without the core, or a Kern with two core facts, drafts the fact item as before", plain.drafts.some((d) => d.ref === "F-sd") && twoCore.drafts.some((d) => d.ref === "F-sd"));
}

async function main() {
  codeChecks();
  await synonyms();
  oneCoreFact();
  finish("test-team-items-p9f.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
