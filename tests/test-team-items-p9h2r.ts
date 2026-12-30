// @suite teamitemsio
// Team engine — the P9h2 review's core-ask fixes (K2-MIXED-FACET, P9H2-COR-3): a misfit fact asked and checked per fact; pure; twelfth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Errata from P9h2 (2026-10-03)“ › „Review fix round“; decision
 * K2 of „Orchestrator decisions on the seventh run (2026-10-03) → P9h2, then run 9 (BINDING)“: a two-facet core's fact
 * whose TYPE misfits its facet — a number or a goal under criteria — is asked by its own SUBJECT):
 *   §1 a mixed facet (a fitting criterion beside a goal): the P9h2 tree asked the facet word for both, so the goal was
 *      asked as a criterion again (R23's failure mode), and a „… – Definition und Ziel?“ cue named no criteria facet.
 *      Now `concept-item-core-cues.ts › coreAsksOf` asks per fact („Definition ; Leitsymptome/-kriterien ; Ziel“),
 *      `› coreCueFacets` and `› namesFacetFact` name each fact by its own ask, and the core draft
 *      (`team-item-drafts.ts › unitDraft`) keeps only the facts its cue names.
 *   §2 a facet of two misfits: a cue naming one misfit's SUBJECT credited the whole facet, so the draft graded an element
 *      its cue never asked; now only the named misfit is an element, a criteria word names none of them, and a one-word
 *      ask closing a compound („Prüfziels“, as run 7's R31 „… Therapieziels“) still names it.
 *   §3 [2026-10-27] a T3 fact with a spaced foreground row of its own (the attachment focus's `add` row,
 *      `DraftContext.ownRows`): A1's forward for its Kern's rejected core books on that row, never on the core; without the
 *      row it books on the core as before (tests/test-team-items-p9h2.ts).
 * Every case has its unchanged counterpart. Test content: statistics (root rule 12); the shapes are run 7's ART Kern's.
 */
// SECTIONS (grep "^// §"):
//   §1 a mixed facet · §2 a facet of two misfits · §3 a T3 fact's own row

import type { ItemFact } from "../src/lib/quiz/team-items-reads";
import { coreAsksOf, coreCueFacets, namesFacetFact } from "../src/lib/concepts/concept-item-core-cues";
import { quickDrafts, type DraftContext } from "../src/lib/team/team-item-drafts";
import { PAGES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput } from "./team-items-fixtures";

/** Run 7's ART shape in statistics: a Clinical Kern, its definition, a fitting criterion, a goal and a minimum count. */
const IPP = "Iterative Permutationsprüfung (IPP)", SUBJ = "Iterative Prüfung";
const ipp = (id: string, o: Partial<ItemFact>) => fact(id, { conceptId: "C-ipp", page: 20, ...o });
const DEF = ipp("F-ipp-def", { subject: SUBJ, value: "immer Permutationen der Gruppenlabels", anchor: "Iterative Prüfung, immer Permutationen der Gruppenlabels" });
const CRIT = ipp("F-ipp-crit", { type: "criterion", facet: "criteria", subject: "Abbruchkriterium", relation: ":", value: "stabile p-Werte in aufeinanderfolgenden Läufen",
  anchor: "Abbruchkriterium: stabile p-Werte in aufeinanderfolgenden Läufen" });
const GOAL = ipp("F-ipp-goal", { type: "number", facet: "criteria", subject: "Ziel", relation: ":", value: "Monte-Carlo-Fehler < 0,01", keySlot: "value",
  anchor: "(Ziel: Monte-Carlo-Fehler < 0,01)" });
const CONV = ipp("F-ipp-conv", { type: "number", facet: "criteria", subject: "Mindestzahl der Permutationen", relation: ":", value: "10.000", keySlot: "value",
  anchor: "(Mindestzahl der Permutationen: 10.000)" });
const UNITS = [...byConcept.values(), concept("C-ipp", IPP, { kind: "Clinical", kern: true })];

/** The core draft of a Kern holding `facts` for cue `text`: its code reasons and the facts its elements name. */
function coreOf(facts: ItemFact[], text: string) {
  const pages = new Map([...PAGES, ["S1|20", `${IPP}\n${facts.map((f) => f.anchor).join(" ")}`]]);
  const ctx: DraftContext = ctxWith(facts, { pages }, [], UNITS);
  const d = quickDrafts({ cues: [cue("U1", "core", text)] }, quickInput({ coreIds: ["C-ipp"] }), { L1: "L1", U1: "C-ipp" }, ctx).drafts[0];
  return { reasons: d?.reasons ?? ["no draft"], elements: d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => e.factIds[0]) : [] };
}

// §1 a mixed facet

function mixedFacet() {
  console.log("P9h2 review §1 — a goal beside a fitting criterion is asked and named by its own SUBJECT");
  check("`coreAsksOf`: [definition; criterion; goal] asks „Definition ; Leitsymptome/-kriterien ; Ziel“ (before: „Definition und Leitsymptome/-kriterien“), in English too",
    coreAsksOf("Clinical", [DEF, CRIT, GOAL], IPP, "german") === "Definition ; Leitsymptome/-kriterien ; Ziel"
    && coreAsksOf("Clinical", [DEF, CRIT, GOAL], IPP, "english") === "definition ; leading symptoms or criteria ; Ziel", coreAsksOf("Clinical", [DEF, CRIT, GOAL], IPP, "german"));
  check("…unchanged: a fitting criterion alone keeps the facet words; a goal alone beside the definition asks „Definition ; Ziel“",
    coreAsksOf("Clinical", [DEF, CRIT], IPP, "german") === "Definition und Leitsymptome/-kriterien" && coreAsksOf("Clinical", [DEF, GOAL], IPP, "german") === "Definition ; Ziel");
  const AIM = `${SUBJ} – Definition und Ziel? Zwei Sätze.`, CRITS = `${SUBJ} – Definition und Kriterien? Zwei Sätze.`;
  check("`namesFacetFact`: the goal by „Ziel“, never by a criteria word; the criterion by the criteria word, never by „Ziel“",
    namesFacetFact("Clinical", AIM, GOAL, IPP, "german") && !namesFacetFact("Clinical", CRITS, GOAL, IPP, "german")
    && namesFacetFact("Clinical", CRITS, CRIT, IPP, "german") && !namesFacetFact("Clinical", AIM, CRIT, IPP, "german") && namesFacetFact("Clinical", AIM, DEF, IPP, "german"));
  check("`coreCueFacets` on the mixed facet: „… Definition und Ziel?“ names the criteria facet through its goal (before: the definition only); either word names it",
    eq(coreCueFacets("Clinical", AIM, [DEF, CRIT, GOAL], IPP, "german"), ["definition", "criteria"]) && eq(coreCueFacets("Clinical", CRITS, [DEF, CRIT, GOAL], IPP, "german"), ["definition", "criteria"])
    && eq(coreCueFacets("Clinical", `${SUBJ} – Definition? Ein Satz.`, [DEF, CRIT, GOAL], IPP, "german"), ["definition"]), coreCueFacets("Clinical", AIM, [DEF, CRIT, GOAL], IPP, "german"));
  const aim = coreOf([DEF, CRIT, GOAL], AIM), crits = coreOf([DEF, CRIT, GOAL], CRITS), all = coreOf([DEF, CRIT, GOAL], `${SUBJ} – Definition, Kriterien und Ziel? Drei Sätze.`);
  check("the core draft keeps the facts its cue names: the goal cue the definition and the goal, the criterion cue the definition and the criterion, a cue naming all three all three",
    !aim.reasons.length && eq(aim.elements, ["F-ipp-def", "F-ipp-goal"]) && !crits.reasons.length && eq(crits.elements, ["F-ipp-def", "F-ipp-crit"])
    && !all.reasons.length && eq(all.elements, ["F-ipp-def", "F-ipp-crit", "F-ipp-goal"]), [aim, crits, all]);
}

// §2 a facet of two misfits

function twoMisfits() {
  console.log("P9h2 review §2 — two misfits under one facet: each is an element only when the cue names its own ask");
  check("`coreAsksOf` asks each misfit by its SUBJECT: „Definition ; Ziel ; Mindestzahl der Permutationen“",
    coreAsksOf("Clinical", [DEF, GOAL, CONV], IPP, "german") === "Definition ; Ziel ; Mindestzahl der Permutationen");
  const one = coreOf([DEF, GOAL, CONV], `${SUBJ} – Definition und Ziel? Zwei Sätze.`), both = coreOf([DEF, GOAL, CONV], `${SUBJ} – Definition, Ziel und Mindestzahl der Permutationen? Drei Sätze.`);
  const other = coreOf([DEF, GOAL, CONV], `${SUBJ} – Definition und Mindestzahl der Permutationen? Zwei Sätze.`);
  check("a cue naming one misfit's SUBJECT keeps that misfit only (before: both, an element the cue never asks); naming both keeps both",
    !one.reasons.length && eq(one.elements, ["F-ipp-def", "F-ipp-goal"]) && eq(other.elements, ["F-ipp-def", "F-ipp-conv"])
    && !both.reasons.length && eq(both.elements, ["F-ipp-def", "F-ipp-goal", "F-ipp-conv"]), [one, other, both]);
  const word = coreOf([DEF, GOAL, CONV], `${SUBJ} – Definition und Kriterien? Zwei Sätze.`), none = coreOf([DEF, GOAL, CONV], `${SUBJ} – welche Kriterien gelten? Zwei Sätze.`);
  check("a criteria word names no misfit (the definition alone); a cue naming nothing of the core fails `element_core`",
    eq(word.elements, ["F-ipp-def"]) && none.reasons.some((r) => r.startsWith("element_core")), [word, none]);
  const R31 = `${SUBJ} – Definition und Kriterien des Prüfziels? Zwei Sätze.`;
  check("a one-word ask closing a compound names it (R31's „… Therapieziels“ shape: „Prüfziels“ names „Ziel“); a word it only opens („Zielgröße“) or a short first part („Endziel“) does not",
    namesFacetFact("Clinical", R31, GOAL, IPP, "german") && eq(coreOf([DEF, GOAL], R31).elements, ["F-ipp-def", "F-ipp-goal"])
    && !namesFacetFact("Clinical", `${SUBJ} – Definition und Zielgröße? Zwei Sätze.`, GOAL, IPP, "german") && !namesFacetFact("Clinical", `${SUBJ} – Definition und Endziel? Zwei Sätze.`, GOAL, IPP, "german"));
  const self = { ...GOAL, id: "F-ipp-self", subject: SUBJ };
  check("a misfit whose SUBJECT is the unit is named by the facet word, as before (its SUBJECT says no more)",
    namesFacetFact("Clinical", `${SUBJ} – Definition und Kriterien? Zwei Sätze.`, self, SUBJ, "german") && !namesFacetFact("Clinical", `${SUBJ} – Definition und Ziel? Zwei Sätze.`, self, SUBJ, "german"));
}

// §3 a T3 fact's own row

function ownRow() {
  console.log("§3 a T3 fact with its own foreground row: A1's forward books there");
  const TT = concept("C-tt", "t-Test", { kind: "Method", kern: true });
  const T_DEF = fact("F-tt-def", { conceptId: "C-tt", subject: "t-Test", value: "ein Test für den Unterschied zweier Mittelwerte", page: 21 });
  const T_AIM = fact("F-tt-aim", { conceptId: "C-tt", type: "property", facet: "purpose", subject: "t-Test", relation: "prüft", value: "ob sich zwei Mittelwerte überzufällig unterscheiden", page: 21 });
  const T3 = { ...T_DEF, id: "F-tt-t3", tier: "T3" as const, subject: "Welch-Test", value: "ein t-Test ohne gleiche Varianzen" };
  const redo = { ref: "C-tt", form: "core", text: "t-Test – Definition? Ein Satz.", reason: "ambiguous: zwei Definitionen passen" };
  const a1 = (o: Partial<DraftContext>) => quickDrafts({ cues: [cue("F1", "forward", "t-Test – was ist er? Ein Satz.")] }, quickInput({ factIds: ["F-tt-t3"], coreIds: ["C-tt"],
    redo: [redo, { ...redo, ref: "F-tt-t3", form: "forward", from: "core" }] }), { L1: "L1", F1: "F-tt-t3", U1: "C-tt" }, ctxWith([T_DEF, T_AIM, T3], o, [], [...byConcept.values(), TT])).drafts[0]?.draft.targets;
  check("with its add row the T3 fact's A1 forward books on that row (primary the fact, no core); without it on the core row, as before",
    eq(a1({ ownRows: new Set(["F-tt-t3"]) }), { facts: ["F-tt-t3"], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: "F-tt-t3" } })
    && eq(a1({})?.primary, { kind: "core", id: "C-tt" }) && eq(a1({ ownRows: new Set(["F-other"]) })?.primary, { kind: "core", id: "C-tt" }), [a1({ ownRows: new Set(["F-tt-t3"]) }), a1({})]);
}

mixedFacet();
twoMisfits();
ownRow();
finish("test-team-items-p9h2r.ts");
