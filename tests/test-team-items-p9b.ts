// @suite teamitemsio
// Konzept-Lernen team engine — the Hämatologie run's item findings (P9b) through the item roles' code, pure (no database, no model).
// Third file of `npm run test:teamitemsio`; fixtures: tests/team-items-fixtures.ts; the words and checks alone: tests/test-concept-item-words.ts.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — Hämatologie–Immunologie“):
 *   §1 keys (Must 8, Must 10 (3)): a value key never accepts its SUBJECT's ALSO_CALLED names (the run
 *      graded the SUBJECT's printed alias right for a percentage), which a cue may name; the unit's own name in
 *      another inflection is the key's form, graded right and one candidate line with it; a hypernym
 *      beside the key retires nothing when the grader would refuse it, another term still does.
 *   §2 forward cues (Must 9, Must 10 (1)): the run's AB0-rule and Rh-induction shapes — a negation
 *      in a sibling phrase, a contrast frame — pass code; a condition the card names is no element;
 *      two joined questions and a pasted SUBJECT are rejected.
 *   §3 Kern cores (Must 7): a Clinical core's cue names definition and criteria (ASKS, code's
 *      words); its elements are capped to what it names; none named or no count rejects; examples,
 *      steps and set members filed under a core facet are never core elements (P9b review).
 *   §4 the solve check's CONTEXT (Should 6): a forward cue sees its unit's other facts of its page,
 *      live or dropped over a cap; another page, another unit and a statement do not.
 *   §5 prompts: the quick author's REJECTED legend names the new reasons; ASKS and the sibling
 *      CONTEXT are described in both halves.
 */
// SECTIONS (grep "^// §"):
//   §1 keys · §2 forward cues · §3 Kern cores · §4 solve CONTEXT · §5 prompts

import type { CheckResult, QuickReply } from "../src/lib/quiz/team-items-parse";
import type { ItemSecret, TermKey } from "../src/lib/concepts/concept-item-types";
import { gradeTerm } from "../src/lib/concepts/concept-match";
import { memberAcceptOf } from "../src/lib/concepts/concept-item-terms";
import { coreFactsOf, type ItemCheckTaskInput, type ItemFact, type ItemReads, type QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { checkCandidates, itemsIO } from "../src/lib/quiz/team-items-io";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { reverseKey } from "../src/lib/team/team-item-keys";
import { judgeCandidates } from "../src/lib/team/team-item-acceptance";
import { CONCEPT_QUICK_AUTHOR } from "../src/lib/prompts/quiz-concept-quick-author.prompt";
import { CONCEPT_ITEM_CHECK } from "../src/lib/prompts/quiz-concept-item-check.prompt";
import {
  B_NOM, FACTS, LEXICON, MED, byConcept, byFact, check, concept, ctxOf, draftCtx, eq, fact, finish, reads, stored, targetsOf, taskOf, term, texts,
} from "./team-items-fixtures";

const res = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "", verdict: null, uses: [], operation: null,
  leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o });
const cue = (key: string, form: QuickReply["cues"][number]["form"], text: string): QuickReply["cues"][number] => ({ key, form, text, alt: [] });

// ── fixtures of this file (statistics and psychology; the slide structure of the run, never its content)
/** A value key whose SUBJECT has an ALSO_CALLED name (Must 8: the run's percentage key with a printed alias). */
const R2 = fact("F-r2", { conceptId: "C-rel", type: "number", facet: "properties", subject: "Der Determinationskoeffizient", relation: "beträgt", value: "ca. 30 %", keySlot: "value",
  accept: [{ form: "ca. 30 %", origin: "key" }, { form: "Bestimmtheitsmaß", origin: "page" }], aliases: ["Bestimmtheitsmaß"], page: 5,
  anchor: "Der Determinationskoeffizient (=Bestimmtheitsmaß) beträgt ca. 30 %." });
/** A key in another inflection than its unit's name (Must 10 (3): a plural key in its singular unit). */
const SPW = fact("F-spw", { conceptId: "C-range", subject: "Spannweiten", value: "die Differenzen zwischen Maximum und Minimum je Gruppe", page: 4,
  anchor: "Spannweiten: die Differenzen zwischen Maximum und Minimum je Gruppe", accept: [{ form: "Spannweiten", origin: "key" }] });
/** A key whose unit's head names a wider term (Must 10 (3): a compound key beside its head term). */
const SMW = fact("F-smw", { conceptId: "C-smw", subject: "Stichprobenmittelwert", value: "der Mittelwert der Messwerte einer Stichprobe", page: 3,
  anchor: "Stichprobenmittelwert: der Mittelwert der Messwerte einer Stichprobe", accept: [{ form: "Stichprobenmittelwert", origin: "key" }] });
/** The run's AB0 rule as statistics: a negation in a sibling phrase, the RELATION a verb. */
const CI = fact("F-ci", { conceptId: "C-se", type: "property", facet: "properties", subject: "Konfidenzintervalle", relation: "werden berechnet", value: "nur aus nicht fehlenden Werten",
  keySlot: "value", page: 12, anchor: "Konfidenzintervalle werden nur aus nicht fehlenden Werten berechnet." });
/** The run's Rh induction as statistics: a contrast frame and a negated alternative in QUALIFIER. */
const TSTAT = fact("F-t", { conceptId: "C-test", type: "property", facet: "properties", subject: "Die Prüfgröße des t-Tests", relation: "wird bestimmt", value: "durch die Stichprobenstreuung",
  qualifier: "Unterschied zum z-Test; nicht durch die bekannte Populationsstreuung", keySlot: "value", page: 6,
  anchor: "Unterschied zum z-Test: Die Prüfgröße wird nicht durch die bekannte Populationsstreuung bestimmt, sondern durch die Stichprobenstreuung." });
/** A condition beside the claim (Must 9: a condition that opens the slide's sentence). */
const RETEST = fact("F-rt", { conceptId: "C-rel", type: "property", facet: "properties", subject: "Die Messwerte", relation: "nähern sich", value: "dem Mittelwert an",
  qualifier: "bei der nächsten Messung", keySlot: "value", page: 5, anchor: "Bei der nächsten Messung nähern sich die Messwerte dem Mittelwert an." });
/** A Clinical Kern (psychology): its definition and its criteria. */
const GAD = concept("C-gad", "Generalisierte Angststörung", { kind: "Clinical", kern: true });
const GAD_DEF = fact("F-gad-def", { conceptId: "C-gad", type: "definition", facet: "definition", subject: "Generalisierte Angststörung", relation: ":", value: "anhaltende, übermäßige Sorgen über alltägliche Dinge",
  page: 20, anchor: "Generalisierte Angststörung: anhaltende, übermäßige Sorgen über alltägliche Dinge" });
const GAD_CRIT = fact("F-gad-crit", { conceptId: "C-gad", type: "criterion", facet: "criteria", subject: "Generalisierte Angststörung", relation: "Kriterien:", value: "Anspannung, Ruhelosigkeit und Schlafstörungen über mindestens sechs Monate",
  keySlot: "value", page: 20, anchor: "Kriterien: Anspannung, Ruhelosigkeit und Schlafstörungen über mindestens sechs Monate" });
/** The unit's other facts of the Median's page: one live, one dropped over a cap, one on another page. */
const MED_MIDDLE = fact("F-md-mid", { conceptId: "C-md", subject: "Median", value: "der Wert in der Mitte der geordneten Daten", page: 4 });
const MED_CAP = fact("F-md-cap", { conceptId: "C-md", subject: "Median", relation: "teilt", value: "die geordneten Werte in zwei gleich große Hälften", page: 4, status: "dropped", note: "cap:T3", teachable: false });
const MED_FAR = fact("F-md-far", { conceptId: "C-md", subject: "Median", value: "das 50. Perzentil", page: 9 });

const MORE = [R2, SPW, SMW, CI, TSTAT, RETEST, GAD_DEF, GAD_CRIT, MED_MIDDLE, MED_FAR];
const facts = new Map([...byFact, ...MORE.map((f) => [f.id, f] as [string, ItemFact])]);
const concepts = new Map([...byConcept, [GAD.id, GAD], ["C-smw", concept("C-smw", "Stichprobenmittelwert")]]);
const ctx = (o: Parameters<typeof draftCtx>[0] = {}) => draftCtx({ facts, concepts, conceptFacts: [...FACTS, ...MORE], ...o });
const draftOf = (id: string, c: QuickReply["cues"][number], input: Partial<QuickTaskInput> = {}) =>
  quickDrafts({ cues: [c] }, { lectureId: "L1", factIds: [id], setIds: [], studyIds: [], coreIds: [], ...input }, { L1: "L1", [c.key]: id }, ctx());

// §1 keys
function keys() {
  console.log("P9b: keys — a value key's forms, the unit's own name, hypernyms");
  const r2 = reverseKey(ctx(), R2, []);
  check("Must 8: a value key never accepts its SUBJECT's ALSO_CALLED name — the key alone; „Bestimmtheitsmaß“ grades wrong for the percentage",
    eq(r2.key.accept.map((a) => [a.form, a.origin]), [["ca. 30 %", "key"]]) && gradeTerm("Bestimmtheitsmaß", r2.key, { lexicon: LEXICON }).verdict !== "correct", r2.key.accept);
  const named = draftOf("F-r2", cue("F1", "reverse", "Wie hoch ist das Bestimmtheitsmaß der Skala ungefähr in Prozent?"));
  check("…and a reverse cue may name that SUBJECT's alias: no answer_in_cue (Must 8: the run's twin was retired as answer_in_cue)",
    named.drafts.length === 1 && !named.drafts[0].reasons.some((r) => r.startsWith("answer_in_cue")), named.drafts[0]?.reasons);
  check("Must 8: a value-keyed list member labelled by SUBJECT keeps SUBJECT's ALSO_CALLED names as its page forms (`aliases`), the VALUE never",
    eq(memberAcceptOf({ ...B_NOM, accept: [], aliases: ["Nominalniveau"] }), [{ form: "Nominalskala", origin: "key" }, { form: "Nominalniveau", origin: "page" }]));

  const spwLexicon = { ...LEXICON, terms: [...LEXICON.terms, term("fact:F-spw", "fact", "F-spw", "Spannweiten")] };
  const spw = reverseKey(ctx({ lexicon: spwLexicon }), SPW, []);
  check("Must 10 (3): the unit's own name in another inflection is a page form of the key — graded right even with the unit in the lexicon (Must 10 (3))",
    eq(spw.key.accept.map((a) => [a.form, a.origin]), [["Spannweiten", "key"], ["Spannweite", "page"]]) && !spw.reasons.length
    && gradeTerm("Spannweite", spw.key, { lexicon: spwLexicon }).verdict === "correct", { accept: spw.key.accept, reasons: spw.reasons });
  const oldKey: TermKey = { label: "Spannweiten", ownerId: "F-spw", slotType: "term", accept: [{ form: "Spannweiten", origin: "key" }], pending: [] };
  const merged = checkCandidates([{ itemId: "I-spw", key: oldKey, definition: SPW.text, unit: ["C-range", "F-range", "F-spw"] }], LEXICON.terms, new Map(), "seed");
  const unmerged = checkCandidates([{ itemId: "I-spw", key: oldKey, definition: SPW.text }], LEXICON.terms, new Map(), "seed");
  check("…a key stored before (no such form) still gets one candidate line: its unit's inflected names fold into it; without the unit they stand apart",
    merged.filter((l) => /^Spannweite/.test(l.label)).length === 1 && merged.find((l) => l.label === "Spannweiten")?.ownerIds.includes("C-range") === true
    && unmerged.filter((l) => /^Spannweite/.test(l.label)).length === 2, [merged.map((l) => [l.label, l.ownerIds]), unmerged.map((l) => l.label)]);

  const smwKey: TermKey = { label: "Stichprobenmittelwert", ownerId: "F-smw", slotType: "term", accept: [{ form: "Stichprobenmittelwert", origin: "key" }], pending: [] };
  const item = stored("I-smw", "reverse_cue", { family: "reverse_cue", key: smwKey }, { text: "Welcher Kennwert fasst die Messwerte genau einer Stichprobe zusammen?", conceptId: "C-smw" });
  const keyMap = { Q1: "I-smw", N1: "fact:F-smw", N2: "concept:C-mw", N3: "concept:C-md", N4: "fact:F-sds2", "key:F-smw": "N1" };
  const labels: Record<string, string> = { "fact:F-smw": "Stichprobenmittelwert", "concept:C-mw": "Mittelwert", "concept:C-md": "Median", "fact:F-sds2": "Stichprobenmittelwerte" };
  const judge = (fits: string[], o: Parameters<typeof judgeCandidates>[4] = { purpose: "draft" }) => judgeCandidates(res({ fits }), item, keyMap, (id) => labels[id], o);
  check("Must 10 (3): on a cue's check a hypernym beside the key („Mittelwert“ for „Stichprobenmittelwert“) retires nothing — the grader refuses it, so he learns the exact term",
    judge(["N1", "N2"]).ok && judge(["N1", "N2"], { purpose: "draft", lexicon: LEXICON }).ok && judge(["N1", "N2"], { purpose: "key_recheck" }).ok && judge(["N1", "N2"], { purpose: "report" }).ok);
  check("…never on an equivalence check (his hypernym would join ACCEPT) nor without a purpose (the reducer's call before the wiring)",
    judge(["N1", "N2"], { purpose: "equivalence", lexicon: LEXICON }).reason === "fits: also Mittelwert" && judge(["N1", "N2"], {}).reason === "fits: also Mittelwert");
  check("…the key's own inflection is the key, alone or beside it, for every purpose; the hypernym alone and another term beside the key still retire (the EoAI strictness)",
    judge(["N4"]).ok && judge(["N1", "N4"]).ok && judge(["N4"], { purpose: "equivalence" }).ok && judge(["N2"]).reason === "fits: not the key but Mittelwert"
    && judge(["N1", "N3"]).reason === "fits: also Median" && judge(["N1", "N2", "N3"]).reason === "fits: also Median", [judge(["N4"]), judge(["N2"]), judge(["N1", "N3"])]);
}

// §2 forward cues
function forward() {
  console.log("P9b: forward cues — the run's false triggers, conditions, wording");
  const ci = draftOf("F-ci", cue("F1", "forward", "Konfidenzintervalle – aus welchen Daten werden sie berechnet? Ein Satz."));
  const t = draftOf("F-t", cue("F1", "forward", "Die Prüfgröße des t-Tests – wodurch wird sie im Unterschied zum z-Test bestimmt? Ein Satz."));
  check("Must 10 (1)/(2): the AB0-rule shape (negation in a sibling phrase, the RELATION verb named) and the Rh-induction shape (a contrast frame named) pass code",
    ci.drafts.length === 1 && !ci.drafts[0].reasons.length && t.drafts.length === 1 && !t.drafts[0].reasons.length, [ci.drafts[0]?.reasons, t.drafts[0]?.reasons]);
  const tEls = t.drafts[0]?.draft.secret.family === "forward_cue" ? t.drafts[0].draft.secret.elements.map((e) => [e.id, e.core]) : null;
  check("…its one core element is the statement; the negated alternative is a non-core element (never demanded)", eq(tEls, [["E1", true], ["E2", false]]), tEls);
  const asserting = draftOf("F-ci", cue("F1", "forward", "Warum werden Konfidenzintervalle aus fehlenden Werten berechnet? Ein Satz."));
  check("…a cue asserting the negated words still contradicts its fact", asserting.drafts[0]?.reasons.some((r) => r.includes("negation dropped")) === true, asserting.drafts[0]?.reasons);

  const unnamed = draftOf("F-rt", cue("F1", "forward", "Die Messwerte – wohin nähern sie sich an? Ein Satz."));
  const namedCond = draftOf("F-rt", cue("F1", "forward", "Bei einer Folgemessung: Wohin nähern sich die Messwerte an? Ein Satz."));
  const els = (b: typeof unnamed) => (b.drafts[0]?.draft.secret.family === "forward_cue" ? b.drafts[0].draft.secret.elements.map((e) => [e.text, e.core]) : null);
  check("Must 9: a condition the card does not ask for is a non-core element (the run's „wohin treten sie über?“); named in the card it is none, and it leaks nothing",
    eq(els(unnamed), [["Die Messwerte nähern sich dem Mittelwert an", true], ["bei der nächsten Messung", false]]) && !unnamed.drafts[0].reasons.length
    && eq(els(namedCond), [["Die Messwerte nähern sich dem Mittelwert an", true]]) && !namedCond.drafts[0].reasons.length, [els(unnamed), els(namedCond), namedCond.drafts[0]?.reasons]);

  const compound = draftOf("F-md", cue("F1", "forward", "Median – wie viele und welche Eigenschaften hat er bei extremen Werten?"));
  const pasted = draftOf("F-sd", cue("F1", "forward", "Standardabweichung – wie hängt sie mit der Varianz zusammen? Ein Satz."));
  const pastedFact = { ...MED, id: "F-md-p", subject: "Median (Md)" };
  const pastedDraft = quickDrafts({ cues: [cue("F1", "forward", "Median (Md) – wie verhält er sich bei extremen Werten? Ein Satz.")] },
    { lectureId: "L1", factIds: [pastedFact.id], setIds: [], studyIds: [], coreIds: [] }, { L1: "L1", F1: pastedFact.id }, ctx({ facts: new Map([...facts, [pastedFact.id, pastedFact]]) }));
  check("Could H18: two questions joined („wie viele und welche“) and a SUBJECT pasted with its parentheses are rejected; the plain subject is not",
    compound.drafts[0]?.reasons.some((r) => r.startsWith("compound_cue")) === true && pastedDraft.drafts[0]?.reasons.some((r) => r.startsWith("paraphrase: pasted SUBJECT")) === true
    && !pasted.drafts[0]?.reasons.some((r) => r.includes("pasted")), [compound.drafts[0]?.reasons, pastedDraft.drafts[0]?.reasons]);
}

// §3 Kern cores
async function cores() {
  console.log("P9b: a Clinical core names definition and criteria");
  const core = (text: string) => quickDrafts({ cues: [cue("U1", "core", text)] }, { lectureId: "L1", factIds: [], setIds: [], studyIds: [], coreIds: ["C-gad"] }, { L1: "L1", U1: "C-gad" }, ctx()).drafts[0];
  const facetsOf = (d: ReturnType<typeof core>) => (d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => [e.factIds[0], e.core]) : null);
  const both = core("Generalisierte Angststörung – Definition und Leitsymptome/-kriterien? Zwei bis drei Sätze.");
  const crit = core("Generalisierte Angststörung – welche Leitsymptome gehören dazu? Zwei bis drei Sätze.");
  const none = core("Was besagt das Konzept der Generalisierten Angststörung im Kern? Zwei bis drei Sätze.");
  const uncounted = core("Generalisierte Angststörung – Definition und Leitsymptome?");
  check("Must 7: a Clinical core is its definition and its criteria — both core elements when the cue names both (Must 7: the run's core counted only the criteria)",
    eq(facetsOf(both), [["F-gad-def", true], ["F-gad-crit", true]]) && !both?.reasons.length && eq(both?.draft.targets.cores, ["C-gad"]), [facetsOf(both), both?.reasons]);
  check("…capped to what the cue names: „Leitsymptome“ alone keeps the criteria; a cue naming neither is rejected (element_core); two core elements need a count (core_count)",
    eq(facetsOf(crit), [["F-gad-crit", true]]) && !crit?.reasons.length && none?.reasons.some((r) => r.startsWith("element_core: the core cue names none of definition, criteria")) === true
    && uncounted?.reasons.some((r) => r.startsWith("core_count")) === true, [facetsOf(crit), none?.reasons, uncounted?.reasons]);
  // A Clinical Kern whose definition facet also holds its forms (a SET, written first) and examples
  // (TYPE example, a Clinical unit has no example facet): neither is core (P9b review FID-1, PQ-01).
  const dep = (id: string, o: Partial<ItemFact>) => fact(id, { conceptId: "C-dep", facet: "definition", page: 30, subject: "Depression", ...o });
  const DEP = [
    ...["leichte Episode", "mittelgradige Episode", "schwere Episode"].map((v, i) => dep(`F-dep-f${i}`, { type: "classification", value: v, setId: "S-dep-forms", pos: i + 1 })),
    ...["Grübeln", "Hoffnungslosigkeit", "sozialer Rückzug"].map((v, i) => dep(`F-dep-x${i}`, { type: "example", value: v, keySlot: "value" })),
    dep("F-dep-def", { type: "definition", relation: ":", value: "anhaltend gedrückte Stimmung und Interessenverlust" }),
    dep("F-dep-crit", { type: "criterion", facet: "criteria", relation: "Kriterien:", value: "über mindestens 14 Tage, fünf von neun Symptomen", keySlot: "value" }),
  ];
  const depCtx = draftCtx({ facts: new Map([...facts, ...DEP.map((f) => [f.id, f] as [string, ItemFact])]), concepts: new Map([...concepts, ["C-dep", concept("C-dep", "Depression", { kind: "Clinical", kern: true })]]),
    conceptFacts: [...FACTS, ...MORE, ...DEP] });
  const depCore = quickDrafts({ cues: [cue("U1", "core", "Depression – Definition und Leitsymptome/-kriterien? Zwei bis drei Sätze.")] },
    { lectureId: "L1", factIds: [], setIds: [], studyIds: [], coreIds: ["C-dep"] }, { L1: "L1", U1: "C-dep" }, depCtx).drafts[0];
  check("…a Clinical Kern's forms SET and examples under definition are no core facts: its core item asks the definition and the criteria only",
    eq(coreFactsOf("Clinical", DEP).map((f) => f.id), ["F-dep-def", "F-dep-crit"]) && eq(facetsOf(depCore), [["F-dep-def", true], ["F-dep-crit", true]]) && !depCore?.reasons.length,
    [coreFactsOf("Clinical", DEP).map((f) => f.id), facetsOf(depCore), depCore?.reasons]);

  const coreReads: ItemReads = { ...reads, concepts: async (_u, ids) => ids.flatMap((id) => (concepts.has(id) ? [concepts.get(id)!] : [])),
    conceptFacts: async (_u, ids) => [...FACTS, ...MORE].filter((f) => ids.includes(f.conceptId)) };
  const io = itemsIO(coreReads);
  const block = async (coreIds: string[], language: "german" | "english" = "german") =>
    texts(await io.quick.compose(ctxOf({ language }), taskOf("qa:core", "author_quick", { lectureId: "L1", factIds: [], setIds: [], studyIds: [], coreIds } as QuickTaskInput)))[1];
  const de = await block(["C-gad"]), en = await block(["C-gad"], "english"), single = await block(["C-sd"]);
  check("…the CORE block tells the author what to name (ASKS, code's words, the request language); P9d Should 6, changed on purpose: a one-facet core too, its lone fact by its facet",
    de.includes("KIND: Clinical\nASKS: Definition und Leitsymptome/-kriterien\nFACTS:") && en.includes("ASKS: definition and leading symptoms or criteria") && single.includes("KIND: Definition\nASKS: Definition\nFACTS:"), [de, single]);
}

// §4 the solve check's CONTEXT
async function solveContext() {
  console.log("P9b: a forward cue's solve CONTEXT holds its unit's other facts of its page");
  const fwd = stored("I-md-fwd", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: MED.text, factIds: ["F-md"], core: true, kind: "fact" }] } as ItemSecret,
    { conceptId: "C-md", form: "forward", text: "Median – wie verhält er sich bei extremen Werten? Ein Satz.", targets: targetsOf({ facts: ["F-md"], primary: { kind: "fact", id: "F-md" } }) });
  const statement = stored("I-md-st", "statement", { family: "statement", verdict: "true", factId: "F-md", mutation: null, correction: { text: MED.text, factIds: ["F-md"] }, elements: [] },
    { conceptId: "C-md", text: "Der Median ist weitgehend robust gegenüber Ausreißern.", targets: targetsOf({ facts: ["F-md"], primary: { kind: "fact", id: "F-md" } }) });
  const siblingReads: ItemReads = {
    ...reads, items: async (_u, ids) => [fwd, statement].filter((i) => ids.includes(i.id)),
    conceptFacts: async (_u, ids) => [...FACTS, MED_MIDDLE, MED_FAR].filter((f) => ids.includes(f.conceptId)),
    anchoredFacts: async (_u, ids) => [MED_CAP].filter((f) => ids.includes(f.conceptId)),
  };
  const io = itemsIO(siblingReads);
  const contextOf = async (itemId: string) => {
    const call = await io.check.compose(ctxOf(), taskOf(`chk:${itemId}`, "item_check", { mode: "solve", itemIds: [itemId], purpose: "draft" } as ItemCheckTaskInput));
    return { text: texts(call)[1], keyMap: call.keyMap ?? {} };
  };
  const f = await contextOf("I-md-fwd"), s = await contextOf("I-md-st");
  check("Should 6: the forward cue's CONTEXT holds the unit's other facts of its page — live and dropped over a cap — with keys; never another page's",
    f.text.includes(MED_MIDDLE.text) && f.text.includes(MED_CAP.text) && !f.text.includes(MED_FAR.text) && Object.values(f.keyMap).includes("F-md-cap"), f.text);
  check("…a statement's CONTEXT stays its own fact (siblings would judge its verdict)", !s.text.includes(MED_MIDDLE.text) && !s.text.includes(MED_CAP.text), s.text);
  const noAnchored = await itemsIO({ ...siblingReads, anchoredFacts: undefined }).check.compose(ctxOf(), taskOf("chk:x", "item_check", { mode: "solve", itemIds: ["I-md-fwd"], purpose: "draft" } as ItemCheckTaskInput));
  check("…a reads without `anchoredFacts` shows the live siblings only", texts(noAnchored)[1].includes(MED_MIDDLE.text) && !texts(noAnchored)[1].includes(MED_CAP.text));
}

// §5 prompts
function prompts() {
  console.log("P9b: the prompts name the new reasons and inputs");
  const legend = (t: string) => t.slice(0, t.indexOf("DEINE AUFGABE") > 0 ? t.indexOf("DEINE AUFGABE") : t.indexOf("YOUR TASK"));
  check("the quick author's REJECTED legend names core_count, element_core and compound_cue in both halves; the CORE block's ASKS is described",
    [CONCEPT_QUICK_AUTHOR.de, CONCEPT_QUICK_AUTHOR.en].every((t) => ["core_count", "element_core", "compound_cue", "ASKS"].every((w) => legend(t).includes(w))));
  check("the item check describes the sibling facts in CONTEXT and asks AMBIGUOUS and OFF_CONTEXT about them, in both halves",
    CONCEPT_ITEM_CHECK.de.includes("von derselben Folie") && CONCEPT_ITEM_CHECK.en.includes("from the same slide")
    && CONCEPT_ITEM_CHECK.de.includes("ein anderer Fakt aus CONTEXT") && CONCEPT_ITEM_CHECK.en.includes("another fact in CONTEXT")
    && CONCEPT_ITEM_CHECK.de.includes("eine Rangfolge") && CONCEPT_ITEM_CHECK.en.includes("a ranking"));
  check("no example copies a haematology slide (root rule 12, and the re-run is not measured against its own prompt)",
    ![CONCEPT_QUICK_AUTHOR.de, CONCEPT_QUICK_AUTHOR.en, CONCEPT_ITEM_CHECK.de, CONCEPT_ITEM_CHECK.en].some((t) => /Blut|Erythro|Leuk|Agglutin|Rhesus|Plasma|Lymphozyt|blood|leuk/i.test(t)));
}

async function main() {
  keys();
  forward();
  await cores();
  await solveContext();
  prompts();
  finish("test-team-items-p9b.ts");
}
main().catch((err) => { console.error(err); process.exit(1); });
