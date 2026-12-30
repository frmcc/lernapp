// @suite teamitemsio
// Team engine — the fifth live run's item findings (P9g Must 5, Must 6, Could 1), pure; ninth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — fifth live run“ and its P9g decisions):
 *   §1 an acronym's expansion is no core element (Must 5: L56/L57 asked the QUALIFIER while the core was the unasked
 *      expansion, so a full answer failed recall), and a code check rejects a forward cue that does not ask every core
 *      element (the run's shape, an expansion asked while it is no core); [review] „der vollständige Name“ asks the name,
 *      „bedeutet“ only with the acronym itself asked.
 *   §2 code checks that retired good items (Must 6: R3, R5, R7, R10, R12): an „und“ pair key, a numbered short form of
 *      the key, an absence word read as the negation, a noun alone on a transcript's line.
 *   §3 a sibling naming a finer unit of the core's word is the same answer (Could 1: R6); a note citing another sibling
 *      too still retires (R9, a right retirement).
 *   §4 [integrator, call 1] a Kern's core facts (`coreFactsOf`, what its core cue asks) hold its definition lines (rule 11's
 *      set, `concept-fact-rows.ts › definitionLinesOf`) together; a list he recalls by name and a set of one stay out.
 * Every case has its still-rejected counterpart. Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 acronym expansions · §2 code checks · §3 the same answer said finer · §4 definition lines in the core

import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import type { ItemElement } from "../src/lib/concepts/concept-item-types";
import type { CheckFact } from "../src/lib/concepts/concept-item-checks";
import { cueContradictions } from "../src/lib/concepts/concept-item-checks";
import { asksExpansion, isExpansion, unaskedCoreIssues } from "../src/lib/concepts/concept-item-elements";
import { printedNoun } from "../src/lib/concepts/concept-item-keys";
import { keyTermIssues, keyTermKind, type KeyTermContext } from "../src/lib/concepts/concept-item-terms";
import { recallOf } from "../src/lib/concepts/concept-verdicts";
import { gradeTerm } from "../src/lib/concepts/concept-match";
import { judgeCandidates, judgeSolve } from "../src/lib/team/team-item-acceptance";
import { numberedShortForms } from "../src/lib/team/team-item-short-forms";
import { sameAnswerInside } from "../src/lib/team/team-item-solve";
import { namesUnit, unitDefinitions } from "../src/lib/quiz/team-items-context";
import { coreFactsOf, type ItemFact, type ItemReads } from "../src/lib/quiz/team-items-reads";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { LEXICON, PAGES, check, ctxWith, eq, fact, finish, quickInput, reasonsOf, stored, targetsOf, term } from "./team-items-fixtures";

const result = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "", verdict: null, uses: [], operation: "recall",
  leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o }) as CheckResult;
const KT0: KeyTermContext = { names: [], language: "german" };
const checkFact = (o: Partial<CheckFact>): CheckFact => ({ id: "F-x", type: "definition", subject: "-", relation: ":", value: "-", qualifier: "", direction: "none", system: null,
  keySlot: "subject", anchor: "", ...o });

// §1 acronym expansions (Must 5: L56, L57)
function expansions() {
  console.log("P9g — an acronym's expansion is a name, its QUALIFIER the core a forward cue asks");
  const glm = fact("F-glm", { conceptId: "C-sd", type: "classification", subject: "GLM", relation: "=", value: "generalisiertes lineares Modell",
    qualifier: "eher bei Zähldaten, hier flexible Verteilung", page: 13, anchor: "GLM = generalisiertes lineares Modell (eher bei Zähldaten, hier flexible Verteilung)" });
  const kqs = fact("F-kqs", { conceptId: "C-sd", type: "classification", subject: "KQS", relation: "=", value: "kleinste Quadrate Schätzung",
    qualifier: "lineare Modelle, eher anfällig für Ausreißer", page: 13, anchor: "KQS = kleinste Quadrate Schätzung (lineare Modelle, eher anfällig für Ausreißer)" });
  const mse = fact("F-mse", { conceptId: "C-sd", type: "definition", subject: "MSE", relation: ":", value: "mean squared error", page: 13, anchor: "MSE: mean squared error" });
  const pages = new Map([...PAGES, ["S1|13", "Modelle\nGLM = generalisiertes lineares Modell (eher bei Zähldaten, hier flexible Verteilung)\nKQS = kleinste Quadrate Schätzung (lineare Modelle, eher anfällig für Ausreißer)\nMSE: mean squared error"]]);
  const c = ctxWith([glm, kqs, mse], { pages });
  const draft = (f: typeof glm, text: string) => {
    const d = quickDrafts({ cues: [{ key: "F1", form: "forward", text, alt: [] }] }, quickInput({ factIds: [f.id] }), { L1: "L1", F1: f.id }, c).drafts[0];
    return { reasons: d?.reasons ?? ["no draft"], elements: d?.draft.secret?.family === "forward_cue" ? d.draft.secret.elements : [] };
  };
  const cores = (e: readonly ItemElement[]) => e.map((x) => `${x.core ? "*" : ""}${x.text}`);
  check("`isExpansion`: a VALUE that only spells out its SUBJECT's acronym; a VALUE saying more, or no acronym, is none",
    isExpansion(glm) && isExpansion(kqs) && isExpansion(mse) && !isExpansion({ subject: "GLM", value: "ein Modell für Zähldaten" }) && !isExpansion({ subject: "Varianz", value: "Varianz" }));
  const l56 = draft(glm, "GLM – nenne die zwei typischen Merkmale bezüglich Datenart und Verteilung. Ein Satz.");
  const l57 = draft(kqs, "KQS – nenne die zwei typischen Merkmale bezüglich Einsatzgebiet und Robustheit. Ein Satz.");
  check("the expansion line is no core element; the QUALIFIER's part — a condition (the run's L56) or content (L57) — is the core the cue asks",
    eq(cores(l56.elements), ["GLM = generalisiertes lineares Modell", "*eher bei Zähldaten, hier flexible Verteilung"])
    && eq(cores(l57.elements), ["KQS = kleinste Quadrate Schätzung", "*lineare Modelle, eher anfällig für Ausreißer"]) && !l56.reasons.length && !l57.reasons.length, [l56, l57]);
  const answered = (els: readonly ItemElement[]) => recallOf(els.map((e) => ({ id: e.id, mark: e.text.includes("=") ? "absent" : "present" })) as never, els);
  const before: ItemElement[] = [{ ...l56.elements[0], core: true }, { ...l56.elements[1], core: false }];
  check("…so a full answer to what the cue asks recalls every core element; the run's elements (the expansion core) failed it",
    answered(l56.elements) === 2 && answered(l57.elements) === 2 && answered(before) === 0, [answered(l56.elements), answered(before)]);
  const why = (els: readonly ItemElement[], text: string, f = glm) => unaskedCoreIssues(text, [checkFact(f)], els).map((i) => i.code);
  check("`unaskedCoreIssues`: a cue that does not ask a core element is rejected (`element_core`) — the run's elements under L56's cue",
    eq(why(before, "GLM – nenne die zwei typischen Merkmale bezüglich Datenart und Verteilung. Ein Satz."), ["element_core"]));
  const asksName = draft(glm, "GLM – wofür steht diese Abkürzung? Ein Satz.");
  check("…as is a cue that asks what the acronym stands for while its line is no core element (the core stays unasked)",
    asksName.reasons.some((r) => r.startsWith("element_core")), asksName.reasons);
  const alone = draft(mse, "MSE – wofür steht diese Abkürzung?"), other = draft(mse, "MSE – welche Fehlerart wird so gemessen? Ein Satz.");
  check("an expansion with no QUALIFIER keeps its line the core: a cue asking what it stands for passes, one asking something else is rejected",
    eq(cores(alone.elements), ["*MSE: mean squared error"]) && !alone.reasons.length && other.reasons.some((r) => r.startsWith("element_core")), [alone.reasons, other.reasons]);
  check("`asksExpansion`: „wofür steht“, „Abkürzung“, „ausgeschrieben“, ‚stand for‘; never „Bedeutung“ or a content question",
    asksExpansion("Wofür steht GLM?") && asksExpansion("GLM – wie lautet die ausgeschriebene Form?") && asksExpansion("What does GLM stand for?")
    && !asksExpansion("GLM – welche Bedeutung hat die Linkfunktion?") && !asksExpansion("GLM – bei welchen Daten wird es eingesetzt?"));
  // [P9g review] More ways to ask the name; „bedeutet“ only with the acronym itself asked.
  check("…„der vollständige Name“, „Langbezeichnung“, „verbirgt sich hinter“, „Was heißt GLM?“, „Was bedeutet GLM?“ ask it too",
    asksExpansion("GLM – wie lautet der vollständige englische Name?") && asksExpansion("GLM – die deutsche Langbezeichnung?")
    && asksExpansion("Welcher Fachbegriff verbirgt sich hinter GLM?") && asksExpansion("Was heißt GLM?", "GLM") && asksExpansion("Was bedeutet GLM? Ein Satz.", "GLM")
    && asksExpansion("What does GLM mean?", "GLM"));
  check("…never „bedeutet“ about something else („was bedeutet die Wahl prognostisch“, „Was bedeutet GLM für die Varianz?“) or „Was heißt das?“",
    !asksExpansion("GLM – was bedeutet die Wahl der Linkfunktion für die Varianz, und wann wird es eingesetzt?", "GLM")
    && !asksExpansion("Was bedeutet GLM für die Varianz?", "GLM") && !asksExpansion("GLM – was heißt das für die Residuen?", "GLM"));
  const longName = draft(mse, "MSE – wie lautet der vollständige englische Name?"), meaning = draft(glm, "GLM – was bedeutet die Wahl prognostisch, und bei welchen Daten wird es eingesetzt? Zwei Merkmale.");
  check("…so a cue asking the full name of an expansion without a QUALIFIER passes, and one asking its QUALIFIER with „bedeutet“ is not read as asking the name",
    !longName.reasons.length && !meaning.reasons.some((r) => r.startsWith("element_core")), [longName.reasons, meaning.reasons]);
  const sd = fact("F-sdq", { conceptId: "C-sd", subject: "Standardabweichung", value: "die Wurzel aus der Varianz", qualifier: "in der Einheit der Messwerte, eher anschaulich", page: 3 });
  const plain = quickDrafts({ cues: [{ key: "F1", form: "forward", text: "Standardabweichung – wie ist sie definiert? Ein Satz.", alt: [] }] }, quickInput({ factIds: [sd.id] }), { L1: "L1", F1: sd.id },
    ctxWith([sd])).drafts[0];
  check("…a fact that spells no acronym keeps its line the one core element, its QUALIFIER part non-core without a count",
    plain?.draft.secret?.family === "forward_cue" && eq(plain.draft.secret.elements.map((e) => e.core), [true, false]), plain?.draft.secret);
}

// §2 code checks (Must 6: R3, R5, R7, R10, R12)
function codeChecks() {
  console.log("P9g — code checks retire no good item");
  // R5, R10: a numbered short form of the key
  check("`numberedShortForms`: the key's words up to its own number, both spellings; none without a number or ending in it",
    eq(numberedShortForms("Typ-I-Fehler"), ["Typ I", "Typ 1"]) && eq(numberedShortForms("Typ 2 Quadratsumme"), ["Typ II", "Typ 2"])
    && eq(numberedShortForms("Varianz"), []) && eq(numberedShortForms("Typ II"), []));
  const key = { label: "Typ-I-Fehler", ownerId: "F-t1", slotType: "term" as const, accept: [{ form: "Typ-I-Fehler", origin: "key" as const }], pending: ["Alpha-Fehler"] };
  const item = stored("I-t1", "reverse_cue", { family: "reverse_cue", key }, { text: "Wie heißt der Fehler, eine wahre Nullhypothese abzulehnen?" });
  const labels = new Map([["fact:F-t1", "Typ-I-Fehler"], ["fact:F-ty1", "Typ I"], ["fact:F-ty2", "Typ II"], ["fact:F-ty1b", "Typ 1"]]);
  const keyMap = { Q1: "I-t1", N1: "fact:F-t1", N2: "fact:F-ty1", N3: "fact:F-ty2", N4: "fact:F-ty1b", "key:F-t1": "N1" };
  const judged = (fits: string[]) => judgeCandidates(result({ fits }), item, keyMap, (id) => labels.get(id), { purpose: "draft", lexicon: LEXICON });
  check("a candidates check naming the key and its numbered short form („Typ I“, „Typ 1“ of a summary slide) retires nothing (the run's R5, R10)",
    judged(["N1", "N2"]).ok && judged(["N1", "N4"]).ok && judged(["N2"]).ok, [judged(["N1", "N2"]), judged(["N2"])]);
  check("…another number („Typ II“) is still a rival, beside the key or alone", judged(["N1", "N3"]).reason === "fits: also Typ II" && !judged(["N3"]).ok);

  // R7: an absence word is the negation
  const nul = checkFact({ id: "F-nul", subject: "Nullbefund", value: "wenn ein Test keine Unterschiede zwischen Gruppen findet", anchor: "wenn ein Test keine Unterschiede zwischen Gruppen findet" });
  check("a cue naming the absence („das Ausbleiben von …“, „fehlen“) keeps the fact's negation (the run's R7)",
    !cueContradictions("Wie heißt das Ausbleiben von Unterschieden zwischen Gruppen, die ein Test findet?", [nul]).length
    && !cueContradictions("Wie heißt es, wenn einem Test Unterschiede zwischen Gruppen fehlen?", [nul]).length
    && !cueContradictions("Wie heißt es, wenn ein Test keinerlei Unterschiede zwischen Gruppen findet?", [nul]).length,
    cueContradictions("Wie heißt das Ausbleiben von Unterschieden zwischen Gruppen, die ein Test findet?", [nul]));
  check("…a cue asserting the negated words without one still contradicts — „Fehler“ is no absence",
    cueContradictions("Wie heißt es, wenn ein Test Unterschiede zwischen Gruppen findet?", [nul]).some((i) => i.detail.endsWith("negation dropped"))
    && cueContradictions("Wie heißt der Fehler, wenn ein Test Unterschiede zwischen Gruppen findet?", [nul]).some((i) => i.detail.endsWith("negation dropped")));

  // R12: a noun alone on a transcript's line
  const figure = "Modelle\n[aus Bild gelesen]\nStichprobe\nGrundgesamtheit\nZiehen mit Zurücklegen";
  check("`printedNoun`: a noun alone on a transcript's line is printed (the run's R12), and its key a term",
    printedNoun("Grundgesamtheit", { anchor: "Grundgesamtheit Ziehen mit Zurücklegen", pages: [figure] })
    && keyTermKind("Grundgesamtheit", "german", KT0, { type: "property", relation: "aus", keySlot: "value", anchor: "Grundgesamtheit Ziehen mit Zurücklegen", pages: [figure] }) === "printed"
    && keyTermKind("Grundgesamtheit", "german", KT0, { type: "property", relation: "aus", keySlot: "value", anchor: "Grundgesamtheit Ziehen mit Zurücklegen" }) === null);
  check("…never alone on a slide's own line, inside a longer line's start, lower-case, or in English",
    !printedNoun("Grundgesamtheit", { anchor: "Grundgesamtheit Ziehen mit Zurücklegen", pages: ["Modelle\nGrundgesamtheit\nZiehen"] })
    && !printedNoun("Grundgesamtheit", { anchor: "Grundgesamtheit Ziehen", pages: ["[aus Bild gelesen]\nGrundgesamtheit der Studierenden"] })
    && !printedNoun("Grundgesamtheit", { anchor: "x", pages: ["[aus Bild gelesen]\ngrundgesamtheit"] })
    && !printedNoun("Grundgesamtheit", { anchor: "x", pages: [figure] }, "english"));

  // R3: an „und“ pair of terms
  const cell = { type: "property", relation: ":", keySlot: "value", anchor: "Bedingung 0 | Treatment | Faktor-A und Faktor-B" };
  check("`printedNoun`: a word before „und“ and a printed noun is one too (a table cell's „Faktor-A und Faktor-B“); never beside a lower-case word or alone",
    printedNoun("Faktor-A", cell) && printedNoun("Faktor-B", cell) && !printedNoun("Faktor-A", { anchor: "Bedingung 0 | Faktor-A und keiner" })
    && !printedNoun("Faktor-A", { anchor: "Bedingung 0 | Faktor-A" }));
  check("`keyTermIssues`: an „und“ pair whose every part is a term is one (the run's R3), as `anyOrder` grades it",
    keyTermKind("Faktor-A und Faktor-B", "german", KT0, cell) === "pair" && !keyTermIssues("Faktor-A und Faktor-B", null, KT0, cell).length
    && keyTermKind("Varianz und Kovarianz", "german", { names: ["Varianz", "Kovarianz"], language: "german" }) === "pair");
  const pairKey = (label: string) => ({ label, ownerId: "F-pair", slotType: "other" as const, accept: [{ form: label, origin: "key" as const }], pending: [] });
  check("…split as `concept-match.ts › anyOrder` splits it („und“, „and“, „+“): every pair code calls a term grades its parts in any order",
    ["Faktor-A und Faktor-B", "Faktor-A + Faktor-B", "Faktor-A and Faktor-B"].every((k) => keyTermKind(k, "german", KT0, cell) === "pair"
      && gradeTerm("Faktor-B und Faktor-A", pairKey(k)).verdict === "correct")
    && keyTermKind("Faktor-A, Faktor-B", "german", KT0, cell) === null);
  // [P9g review] The splitter and the part limit are `concept-match.ts › KEY_JOINER`, `› JOINED_MAX` (imported, no copy).
  const seven = ["Varianz", "Kovarianz", "Median", "Modus", "Mittelwert", "Spannweite", "Quartil"], kt7: KeyTermContext = { names: seven, language: "german" };
  check("…at most JOINED_MAX parts: six terms make a pair, seven none",
    keyTermKind(seven.slice(0, 6).join(" und "), "german", kt7) === "pair" && keyTermKind(seven.join(" und "), "german", kt7) === null);
  check("…a pair with a part that is no term, or a slide phrase, still is none",
    keyTermIssues("schnell und einfach", null, KT0, cell).some((i) => i.code === "key_not_term")
    && keyTermIssues("Faktor-A und deutlich besser", null, KT0, cell).some((i) => i.code === "key_not_term")
    && keyTermKind("Varianz und schnell", "german", { names: ["Varianz"], language: "german" }) === null);
  const pair = fact("F-pair", { conceptId: "C-sd", type: "property", subject: "Bedingung 0", relation: ":", value: "Faktor-A und Faktor-B", keySlot: "value", page: 14,
    anchor: "Bedingung 0 | Treatment | Faktor-A und Faktor-B" });
  const rev = reasonsOf(ctxWith([pair], { pages: new Map([...PAGES, ["S1|14", "Versuchsplan\n| Bedingung 0 | Bedingung 1\nTreatment | Faktor-A und Faktor-B | keiner"]]) }), "F1", pair.id,
    { key: "F1", form: "reverse", text: "Welche Faktoren erhält die Bedingung 0 im Versuchsplan?", alt: [] });
  check("…so its reverse cue drafts without `key_not_term`", !!rev && !rev.some((r) => r.startsWith("key_not_term")), rev);
}

// §3 the same answer said finer (Could 1: R6, R9)
async function finer() {
  console.log("P9g — a sibling naming a finer unit of the core's word is the same answer");
  const core = fact("F-av1", { conceptId: "C-av", subject: "Varianzanalyse", relation: ":", value: "ein globales Verfahren, kein paarweiser Vergleich", page: 5 });
  const sib = fact("F-av2", { conceptId: "C-av", subject: "Varianzanalyse", relation: ":", value: "Prüfung durch den F-Test der Effekt- und Fehlervarianz", page: 5 });
  const other = fact("F-av3", { conceptId: "C-av", subject: "Varianzanalyse", relation: ":", value: "setzt normalverteilte Residuen voraus", page: 5 });
  const def = fact("F-ft", { conceptId: "C-ft", subject: "F-Test", relation: ":", value: "globaler Signifikanztest", page: 6 });
  const flat = fact("F-ft2", { conceptId: "C-ft", subject: "F-Test", relation: ":", value: "Quotient zweier Varianzen", page: 6 });
  const fwd = stored("I-av", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: core.text, factIds: ["F-av1"], core: true, kind: "fact" }] },
    { text: "Varianzanalyse – nach welchem Prinzip prüft sie? Ein Satz.", conceptId: "C-av", targets: targetsOf({ facts: ["F-av1"] }) });
  const keyMap = { Q1: "I-av", F1: "F-av1", F2: "F-av2", F3: "F-av3" };
  const facts = new Map([core, sib, other].map((f) => [f.id, f]));
  const note = "F1 nennt ein globales Verfahren, während F2 die Prüfung durch den F-Test der Effekt- und Fehlervarianz nennt.";
  const solve = (n: string, defs: (typeof def)[]) => judgeSolve(result({ ambiguous: { yes: true, note: n }, answer: core.value, uses: ["F1"] }), fwd, keyMap, facts, undefined, defs);
  check("`sameAnswerInside`: a sibling on the core's page naming a unit the lecture defines with the core's own word is the same answer (the run's R6)",
    solve(note, [def]).ok && sameAnswerInside(note, fwd, keyMap, facts, [def]), solve(note, [def]));
  check("…not without that definition, not when the definition shares no core word, and not beside another sibling saying something else (R9 stays retired)",
    !solve(note, []).ok && !solve(note, [flat]).ok && !solve("F2 (Prüfung durch den F-Test) oder F3 (normalverteilte Residuen) beantworten die Frage ebenso.", [def]).ok);
  const reads = { conceptFacts: async (_u: string, ids: string[]) => [def, flat, other].filter((f) => ids.includes(f.conceptId)) } as unknown as ItemReads;
  const terms = [term("concept:C-ft", "concept", "C-ft", "F-Test"), term("concept:C-av", "concept", "C-av", "Varianzanalyse"), term("concept:C-sk", "concept", "C-sk", "Skala")];
  const found = await unitDefinitions(reads, "u1", terms, [sib.value, other.value], new Set(["C-av"]));
  check("`unitDefinitions`: the definition of each unit the texts name, the item's own unit aside, a short name never („Skala“ inside nothing here)",
    eq(found.map((f) => f.id), ["F-ft"]) && namesUnit("Prüfung durch den F-Test", "F-Test") && namesUnit("mit Ausreißern", "Ausreißer") && !namesUnit("Testtheorie", "Test"), found.map((f) => f.id));
}

// §4 definition lines in the core (call 1, Must 3)
function definitionLines() {
  console.log("P9g — a Kern's core cue asks its definition lines together");
  const line = (id: string, setId: string, subject: string, value: string, tier: "T1" | "T3" = "T3") => fact(id, { conceptId: "C-ki", subject, value, setId, tier });
  const lines = [line("F-l1", "S-def", "Konfidenzintervall", "ein Bereich um einen Schätzwert", "T1"), line("F-l2", "S-def", "Konfidenzintervall", "überdeckt den wahren Wert mit 95 %")];
  const purpose = fact("F-pu", { conceptId: "C-ki", type: "property", facet: "purpose", subject: "Konfidenzintervall", value: "zeigt die Genauigkeit einer Schätzung", tier: "T3" });
  const ids = (fs: readonly ItemFact[]) => coreFactsOf("Method", fs).map((f) => f.id);
  check("`coreFactsOf`: both definition lines of one term (rule 11's set) are core beside the purpose — the core cue asks the lines together, the T1 line first",
    eq(ids([...lines, purpose]), ["F-l1", "F-l2", "F-pu"]), ids([...lines, purpose]));
  const bare = [line("F-m1", "S-lage", "Lagemaße", "Median"), line("F-m2", "S-lage", "Lagemaße", "Modus")];
  const untaught = [lines[0], { ...lines[1], teachable: false }];
  check("…a list he recalls by name stays its set's, a set left with one teachable line is a list member again, and an untaught line is never core",
    eq(ids([...bare, purpose]), ["F-pu"]) && eq(ids([...untaught, purpose]), ["F-pu"]) && eq(ids([lines[0], purpose]), ["F-pu"]), [ids([...bare, purpose]), ids([...untaught, purpose])]);
}

async function main() {
  expansions();
  codeChecks();
  await finer();
  definitionLines();
  finish("test-team-items-p9g.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
