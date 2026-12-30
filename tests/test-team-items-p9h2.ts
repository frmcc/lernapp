// @suite teamitemsio
// Team engine — the second Kern-core fix round after run 7 (P9h2), item side, pure; eleventh file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run (2026-10-03) → P9h2, then
 * run 9 (BINDING)“ and „Real-run findings — seventh live run (2026-10-03) → P9h2 (the core stand-in)“):
 *   §1 (S1) K1, the core stand-in (call 1, A1): a Kern whose core item dies is served by a live, unanswered card on a core
 *      fact — the first core fact first, its forward before its reverse (run 7: L41 for ART after R23 and R31 retired, over L40
 *      and L42), never a Theory Kern's onset card; the loop names the cores no redo follows (`deadCores`); a redone core with
 *      no such card asks, once, a forward of its first core fact a forward may ask (A1, `from` core), never beside a forward
 *      the re-author carries, byte-identical without `coreForwards`; a sole core fact's A1 forward gets its FACT block
 *      without a REJECTED line and books on the core row.
 *   §2 (S2) K2, K3 and K5's lone-claim half — run 7's ART Kern ended without a core item while both its core facts went
 *      live as fact items, and AB0's live core cue was open: (K2) a two-facet core's fact its facet word does not fit — a
 *      number or a goal under criteria, ART's goal (a number fact, SUBJECT „Ziel“) — is asked by its SUBJECT („Definition ;
 *      Ziel“, not „Definition und Leitsymptome/-kriterien“, R23 off_context), and a cue naming that SUBJECT names its facet
 *      (`coreCueFacets` with the core's facts: the rule-6 cue passes with both elements); (K3) a cue word opening a compound
 *      with a VALUE word's stem leaks it (`valueLeaks`: R23's unit name beside its definition's VALUE), and the
 *      CORE block names the core fact's SUBJECT when the unit's name holds such a stem (`coreBlockName`); (K5) a lone claim
 *      is asked by SUBJECT + RELATION, so the open shape of L9 („<unit> – was gilt für <SUBJECT>?“) names it no more
 *      (`element_core`) while „… nach welcher Regel werden sie gebildet?“ and „… ihre Bildung …“ do. The ART and AB0
 *      shapes are rebuilt in statistics. [P9h2 review] The mixed facet and a misfit asked per fact: tests/test-team-items-p9h2r.ts.
 *   §3 (S3) K5's set and sole-core halves (the set's full pins: tests/test-concept-frames-p9h2.ts): a numbered frame's list
 *      draft asks its VALUE names (L30 asked the numbered labels); a Theory onset claim beside the rule leaves the rule its sole core.
 * Every case has its unchanged counterpart. Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 the core stand-in (K1): which card stands in, the loop's dead cores, A1's forward · §2 the core asks: a misfit fact by its SUBJECT, a lone claim by SUBJECT + RELATION, no VALUE stem in the CORE name · §3 K5: a frame's names, the sole core

import type { ItemFact, ItemReads, QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { soleCoreOf } from "../src/lib/quiz/team-items-reads";
import { coreAskOf, coreAsksOf, coreBlockName, coreCueFacets, misfitsFacet, namesAsk } from "../src/lib/concepts/concept-item-core-cues";
import { valueLeaks } from "../src/lib/concepts/concept-item-cues";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import { quickDrafts, type DraftContext } from "../src/lib/team/team-item-drafts";
import { FACTS, PAGES, SCALES, SD, byConcept, check, checkFact, concept, ctxOf, ctxWith, cue, eq, fact, finish, quickInput, reads, taskOf, texts } from "./team-items-fixtures";

import { forwardFactsOf, standInChoice, type StandInItem } from "../src/lib/team/team-item-standin";
import { planRejections, type Rejected } from "../src/lib/team/team-item-acceptance";

// §1 the core stand-in (K1): which card stands in, the loop's dead cores, A1's forward

/** A Kern's quick card as the choice reads it (dedupe key `q:<form>:<fact>:<task>`), written `min` minutes into the run. */
const card = (id: string, form: "forward" | "reverse", factId: string, min: number, o: Partial<StandInItem> = {}): StandInItem => ({
  id, family: `${form}_cue`, form, status: "live", holdout: false, dedupeKey: `q:${form}:${factId}:T-${id}`, createdAt: new Date(Date.UTC(2026, 9, 3, 4, min)), answered: false, ...o,
});
/** A Method Kern with two core facts, its definition (first) and its purpose: run 7's ART shape. */
const TT = concept("C-tt", "t-Test", { kind: "Method", kern: true });
const T_DEF = fact("F-tt-def", { conceptId: "C-tt", subject: "t-Test", value: "ein Test für den Unterschied zweier Mittelwerte", page: 21 });
const T_AIM = fact("F-tt-aim", { conceptId: "C-tt", type: "property", facet: "purpose", subject: "t-Test", relation: "prüft", value: "ob sich zwei Mittelwerte überzufällig unterscheiden", page: 21 });
const DEF_R = card("I-1r", "reverse", "F-tt-def", 1), DEF_F = card("I-1f", "forward", "F-tt-def", 2), AIM_R = card("I-2r", "reverse", "F-tt-aim", 0);
const pick = (cards: readonly StandInItem[], facts: readonly ItemFact[] = [T_DEF, T_AIM], kind: "Method" | "Theory" = "Method") => standInChoice(kind, facts, cards)?.id ?? null;
/** A rejected quick draft of the t-Test lecture as the loop counts it. */
const rej = (form: string, ref: string, o: Partial<Rejected & { count: number }> = {}): Rejected & { count: number } => ({
  itemId: `R-${form}-${ref}`, dedupeKey: `q:${form}:${ref}:T-q`, ref, form, facts: form === "core" ? ["F-tt-def", "F-tt-aim"] : [ref], text: `${form}: t-Test – wofür? Ein Satz.`,
  reason: "ambiguous: zwei Antworten passen", lectureId: "L1", role: "author_quick", authorTaskId: "T-q", count: 1, ...o,
});
const ORIGIN = { key: "qa:L1-C-tt", priorityClass: 1, priority: 80 }, FWD = new Map([["C-tt", ["F-tt-def", "F-tt-aim"]]]);
const plan1 = (rs: (Rejected & { count: number })[], key = ORIGIN.key, fwd: ReadonlyMap<string, readonly string[]> = FWD) => planRejections(rs, { ...ORIGIN, key }, new Map(), new Set(), fwd);
const inputOf = (p: ReturnType<typeof planRejections>) => p.followUps[0]?.input as unknown as QuickTaskInput | undefined;
const redoOf = (p: ReturnType<typeof planRejections>) => inputOf(p)?.redo?.map((r) => [r.ref, r.form, r.from ?? null]);

async function s1() {
  console.log("P9h2 §1 (K1) — a live card on a core fact stands in for a dead core item; A1's forward when none is live");
  check("`standInChoice`: on the first core fact its live forward, ahead of its older reverse and the second fact's older reverse (run 7: L41 over L40, L42)",
    pick([AIM_R, DEF_R, DEF_F]) === "I-1f");
  check("…never a retired, unchecked, answered or holdout card (then the first fact's reverse); a fact without one: the next fact's; none: null",
    ["retired", "verifying"].every((status) => pick([AIM_R, DEF_R, { ...DEF_F, status }]) === "I-1r") && pick([AIM_R, DEF_R, { ...DEF_F, answered: true }]) === "I-1r"
    && pick([AIM_R, DEF_R, { ...DEF_F, holdout: true }]) === "I-1r" && pick([AIM_R, { ...DEF_R, answered: true }]) === "I-2r" && pick([{ ...AIM_R, status: "stale" }]) === null);
  check("…of two forwards the earlier, on a tie the smaller id; a list, closed, brief or core item on its facts never",
    pick([DEF_F, card("I-9f", "forward", "F-tt-def", 1)]) === "I-9f" && pick([DEF_F, card("I-0f", "forward", "F-tt-def", 2)]) === "I-0f"
    && pick([{ ...DEF_F, family: "single_choice", dedupeKey: "c:sc:F-tt-def:T-c" }, { ...DEF_F, family: "set_recall", form: null, dedupeKey: "q:set:S-tt:T-q" },
      { ...DEF_F, form: "study_brief", dedupeKey: "q:study_brief:C-tt:T-q" }, { ...DEF_F, form: "core", dedupeKey: "q:core:C-tt:T-q" }]) === null);
  const zgs = (id: string, subject: string, relation: string, value: string) => fact(id, { conceptId: "C-zgs", type: "property", facet: "claim", subject, relation, value, page: 14 });
  const RULE = zgs("F-z-rule", "Stichprobenmittelwerte", "sind", "bei großem n annähernd normalverteilt"), ONSET = zgs("F-z-on", "Die Annäherung", "setzt ein", "ab etwa 30 Beobachtungen");
  check("„Zentraler Grenzwertsatz“ (Theory): a card on its onset claim never stands in, however early (`coreAskable`); `forwardFactsOf` leaves it out too",
    pick([card("I-on", "forward", "F-z-on", 0), card("I-ru", "reverse", "F-z-rule", 5)], [ONSET, RULE], "Theory") === "I-ru"
    && pick([card("I-on", "forward", "F-z-on", 0)], [ONSET, RULE], "Theory") === null && eq(forwardFactsOf("Theory", [ONSET, RULE]), ["F-z-rule"]));
  check("`forwardFactsOf` (A1's facts): the core facts in the choice's order a forward may ask, never one marked forward-unsuitable",
    eq(forwardFactsOf("Method", [T_AIM, T_DEF]), ["F-tt-def", "F-tt-aim"]) && eq(forwardFactsOf("Method", [{ ...T_DEF, unsuitable: ["forward"] }, T_AIM]), ["F-tt-aim"]));

  const core = rej("core", "C-tt"), a1 = plan1([core]);
  const input = inputOf(a1);
  check("`planRejections` A1: a redone core whose Kern has no card standing in asks a forward of its first core fact in the same re-author (the core's text and reason, `from` core)",
    a1.followUps.length === 1 && eq(input?.factIds, ["F-tt-def"]) && eq(input?.coreIds, ["C-tt"]) && eq(a1.a1, [{ kernId: "C-tt", factId: "F-tt-def" }]) && !a1.deadCores.length
    && eq(input?.redo?.[1], { ref: "F-tt-def", form: "forward", text: core.text, reason: core.reason, from: "core" }), input);
  const marked = plan1([core, rej("forward", "F-tt-def", { count: 2 })]), carried = plan1([core, rej("forward", "F-tt-def")]);
  check("…passes over a core fact this loop marks forward-unsuitable; a forward the re-author carries already is A1's (no second entry, the Kern still named)",
    eq(marked.a1, [{ kernId: "C-tt", factId: "F-tt-aim" }]) && eq(redoOf(marked), [["C-tt", "core", null], ["F-tt-aim", "forward", "core"]])
    && eq(carried.a1, [{ kernId: "C-tt", factId: "F-tt-def" }]) && eq(redoOf(carried), [["C-tt", "core", null], ["F-tt-def", "forward", null]]));
  const bare = planRejections([core, rej("reverse", "F-tt-aim")], ORIGIN, new Map());
  check("…without `coreForwards`, or with another Kern's, the follow-ups are byte-identical to P9h's, and nothing is named",
    JSON.stringify(bare.followUps) === JSON.stringify(plan1([core, rej("reverse", "F-tt-aim")], ORIGIN.key, new Map([["C-x", ["F-x"]]])).followUps)
    && eq(redoOf(bare), [["C-tt", "core", null], ["F-tt-aim", "reverse", null]]) && !bare.a1.length && !bare.deadCores.length);
  check("`deadCores`: a core rejection no redo follows — the redo round's, a second one, one no re-author fixes —, never a redone one; no A1 for them",
    eq(plan1([core], "qa:redo:qa:L1-C-tt").deadCores, ["C-tt"]) && eq(plan1([rej("core", "C-tt", { count: 2 })]).deadCores, ["C-tt"])
    && eq(plan1([rej("core", "C-tt", { reason: "element_meaning: a meaning" })]).deadCores, ["C-tt"]) && !plan1([core], "qa:redo:qa:L1-C-tt").followUps.length
    && !plan1([rej("core", "C-tt", { count: 2 })]).a1.length);

  // The Definition Kern „Standardabweichung“: its only core fact F-sd is asked by its core block (P9f, call 3).
  const coreRedo = { ref: "C-sd", form: "core", text: "Standardabweichung – Definition? Ein Satz.", reason: "ambiguous: zwei Definitionen passen" };
  const soleIn = (a1Entry: boolean) => quickInput({ factIds: ["F-sd"], coreIds: ["C-sd"], redo: [coreRedo, { ...coreRedo, ref: "F-sd", form: "forward", ...(a1Entry ? { from: "core" } : {}) }] });
  const composed = async (a1Entry: boolean) => texts(await itemsIO(reads).quick.compose(ctxOf(), taskOf("qa:redo:qa:L1", "author_quick", soleIn(a1Entry)))).join("\n");
  const [withA1, without] = [await composed(true), await composed(false)];
  const block = /===FACT_START===\n([\s\S]*?)===FACT_END===/.exec(withA1)?.[1] ?? "";
  check("sole „Standardabweichung“: A1's forward gets a FACT block — FORMS forward, no REJECTED (its reason stays in the CORE block); a plain forward redo none",
    block.includes("FACT: F1") && block.includes("FORMS: forward") && !block.includes("REJECTED") && /===CORE_START===[\s\S]*REJECTED/.test(withA1) && !without.includes("===FACT_START==="), block);
  const draft = (a1Entry: boolean) => quickDrafts({ cues: [cue("F1", "forward", "Standardabweichung – wie hängt sie mit der Varianz zusammen? Ein Satz.")] }, soleIn(a1Entry),
    { L1: "L1", F1: "F-sd", U1: "C-sd" }, ctxWith([]));
  check("…its draft skips the sole-core rule and books on the core row (primary and cores the Kern), so it never schedules nothing beside a passing core",
    eq(draft(true).drafts[0]?.draft.targets, { facts: ["F-sd"], sets: [], cores: ["C-sd"], procedures: [], edges: [], primary: { kind: "core", id: "C-sd" } })
    && !draft(false).drafts.length && draft(false).warnings.some((w) => w.includes("the Kern's only core fact")), draft(true).drafts[0]?.draft.targets);
  const T3 = { ...T_DEF, id: "F-tt-t3", tier: "T3" as const, subject: "Welch-Test", value: "ein t-Test ohne gleiche Varianzen" };
  const a1Of = (id: string) => quickDrafts({ cues: [cue("F1", "forward", "t-Test – was ist er? Ein Satz.")] }, quickInput({ factIds: [id], coreIds: ["C-tt"],
    redo: [{ ...coreRedo, ref: "C-tt" }, { ...coreRedo, ref: id, form: "forward", from: "core" }] }), { L1: "L1", F1: id, U1: "C-tt" }, ctxWith([T_DEF, T_AIM, T3], {}, [], [...byConcept.values(), TT])).drafts[0]?.draft.targets;
  check("…a core fact with a row of its own keeps it (primary the fact, no cores: a dead core books it later); a T3 one books on the core row",
    eq(a1Of("F-tt-def")?.primary, { kind: "fact", id: "F-tt-def" }) && eq(a1Of("F-tt-def")?.cores, []) && eq(a1Of("F-tt-t3")?.primary, { kind: "core", id: "C-tt" }), [a1Of("F-tt-def"), a1Of("F-tt-t3")]);
}

// §2 the core asks: a misfit fact by its SUBJECT, a lone claim by SUBJECT + RELATION, no VALUE stem in the CORE name

/** Run 7's ART shape: a Clinical Kern whose name opens with its definition's VALUE stem, its goal a number under criteria. */
const IPP = "Iterative Permutationsprüfung (IPP)";
const ipp = (id: string, o: Partial<ItemFact>) => fact(id, { conceptId: "C-ipp", page: 20, ...o });
const IPP_DEF = ipp("F-ipp-def", { subject: "Iterative Prüfung", value: "immer Permutationen der Gruppenlabels", anchor: "Iterative Prüfung, immer Permutationen der Gruppenlabels" });
const IPP_GOAL = ipp("F-ipp-goal", { type: "number", facet: "criteria", subject: "Ziel", relation: ":", value: "Monte-Carlo-Fehler < 0,01", keySlot: "value",
  anchor: "(Ziel: Monte-Carlo-Fehler < 0,01)" });
/** Run 7's AB0 shape: a Theory Kern with one askable claim whose RELATION is a verb of content. */
const IS = "Intervallschätzung";
const KI_RULE = fact("F-ki-rule", { conceptId: "C-is", type: "property", facet: "claim", page: 21, subject: "Konfidenzintervalle", relation: "werden gebildet",
  value: "nur um den Punktschätzer mit seinem Standardfehler", keySlot: "value", anchor: "Konfidenzintervalle werden nur um den Punktschätzer mit seinem Standardfehler gebildet." });
const UNITS = [...byConcept.values(), concept("C-ipp", IPP, { kind: "Clinical", kern: true }), concept("C-is", IS, { kind: "Theory", kern: true })];
const P9H2_PAGES = new Map([...PAGES, ["S1|20", `${IPP}\n${IPP_DEF.anchor} ${IPP_GOAL.anchor}`], ["S1|21", `${IS}\n${KI_RULE.anchor}`]]);
const kernCtx = (): DraftContext => ctxWith([IPP_DEF, IPP_GOAL, KI_RULE], { pages: P9H2_PAGES }, [], UNITS);
/** A core cue's draft for unit `id`: its code reasons and the facts its elements name. */
const coreOf = (id: string, text: string) => {
  const d = quickDrafts({ cues: [cue("U1", "core", text)] }, quickInput({ coreIds: [id] }), { L1: "L1", U1: id }, kernCtx()).drafts[0];
  return { reasons: d?.reasons ?? ["no draft"], elements: d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => e.factIds[0]) : [] };
};

/** K2: a two-facet core's misfit fact is asked by its SUBJECT, and a cue naming it names its facet. */
function misfitAsks() {
  console.log("P9h2 K2 — a two-facet core's fact its facet word does not fit is asked by its SUBJECT");
  const goal = (o: Partial<ItemFact>) => misfitsFacet("Clinical", { ...IPP_GOAL, ...o });
  check("`misfitsFacet`: a number under criteria and a goal SUBJECT there („Ziel“, „Schätzziel“, \"estimation goal\") misfit; a criterion, a number under definition, a one-facet kind's fact never",
    goal({}) && goal({ subject: "Konvergenzschwelle" }) && goal({ type: "property" }) && goal({ type: "property", subject: "Schätzziel" }) && goal({ type: "property", subject: "estimation goal" })
    && !goal({ type: "criterion", subject: "Abbruchkriterium" }) && !goal({ type: "property", subject: "Konvergenz" }) && !goal({ facet: "definition" })
    && !misfitsFacet("Theory", { facet: "claim", type: "number", subject: "Ziel" }) && !misfitsFacet("Method", { facet: "purpose", type: "number", subject: "Ziel" }));
  const crit = { ...IPP_GOAL, id: "F-ipp-crit", type: "criterion" as const, subject: "Abbruchkriterium", value: "Monte-Carlo-Fehler < 0,01" };
  check("`coreAsksOf`: ART's shape asks „Definition ; Ziel“ (HEAD: „Definition und Leitsymptome/-kriterien“), in English the SUBJECT as printed",
    coreAsksOf("Clinical", [IPP_DEF, IPP_GOAL], IPP, "german") === "Definition ; Ziel" && coreAsksOf("Clinical", [IPP_DEF, IPP_GOAL], IPP, "english") === "definition ; Ziel"
    && coreAsksOf("Clinical", [IPP_GOAL], IPP, "german") === "Ziel", coreAsksOf("Clinical", [IPP_DEF, IPP_GOAL], IPP, "german"));
  check("…a fitting criterion keeps the facet words (beside the goal: tests/test-team-items-p9h2r.ts)",
    coreAsksOf("Clinical", [IPP_DEF, crit], IPP, "german") === "Definition und Leitsymptome/-kriterien"
    && coreAsksOf("Clinical", [IPP_DEF, crit], IPP, "english") === "definition and leading symptoms or criteria");
  const MK = "Multikollinearität", mkDef = fact("F-mk-def", { conceptId: "C-mk", subject: MK, value: "hohe Korrelation zwischen den Prädiktoren" });
  const mkVif = fact("F-mk-vif", { conceptId: "C-mk", type: "number", facet: "criteria", subject: MK, relation: "liegt vor bei", value: "VIF > 10", keySlot: "value" });
  check("…a misfit whose SUBJECT is the unit keeps its facet word (its SUBJECT says no more), and a cue naming only its RELATION names no facet of it",
    coreAsksOf("Clinical", [mkDef, mkVif], MK, "german") === "Definition und Leitsymptome/-kriterien"
    && eq(coreCueFacets("Clinical", `${MK} – Definition, und wann liegt sie vor? Zwei Sätze.`, [mkDef, mkVif], MK, "german"), ["definition"]));
  const RULE6 = "Iterative Prüfung – Definition und Ziel? Zwei Sätze.";
  check("`coreCueFacets` with the core's facts: the rule-6 cue names both facets, the goal by „Ziel“; without them (HEAD's call) the definition only; a definition cue the definition only",
    eq(coreCueFacets("Clinical", RULE6, [IPP_DEF, IPP_GOAL], IPP, "german"), ["definition", "criteria"]) && eq(coreCueFacets("Clinical", RULE6), ["definition"])
    && eq(coreCueFacets("Clinical", "Iterative Prüfung – Definition? Ein Satz.", [IPP_DEF, IPP_GOAL], IPP, "german"), ["definition"]), coreCueFacets("Clinical", RULE6, [IPP_DEF, IPP_GOAL], IPP, "german"));
  const rule6 = coreOf("C-ipp", RULE6), wordy = coreOf("C-ipp", "Iterative Prüfung – wie ist sie definiert, und welches Ziel hat sie? Zwei Sätze.");
  check("the core draft (`team-item-drafts.ts › unitDraft` passing the core's facts to `coreCueFacets`): the rule-6 cue passes with both elements",
    !rule6.reasons.length && eq(rule6.elements, ["F-ipp-def", "F-ipp-goal"]) && !wordy.reasons.length && eq(wordy.elements, ["F-ipp-def", "F-ipp-goal"]), [rule6, wordy]);
}

/** K3: a VALUE stem opening a compound leaks it; the CORE block names a SUBJECT instead of such a unit name. */
async function valueStemNames() {
  console.log("P9h2 K3 — a cue word opening a compound with a VALUE stem leaks it; the CORE block names no such unit");
  const R23 = "Iterative Permutationsprüfung (IPP) – Definition und Leitsymptome/-kriterien? Zwei Sätze.";
  check("`valueLeaks`: „Permutationsprüfung“ opens with the stem of „Permutationen“ — a leak though the cue may name the unit (HEAD: none)",
    eq(valueLeaks(R23, [IPP_DEF], [IPP]), ["permutationen"]) && eq(valueLeaks("Permutationsprüfung – was gilt? Ein Satz.", [IPP_DEF]), ["permutationen"]), valueLeaks(R23, [IPP_DEF], [IPP]));
  check("…never a word that only shares a prefix („Standardabweichung“ beside „Standardfehler“, „Stichprobenumfang“ beside „Stichprobenverteilung“), nor the fact's own SUBJECT („Permutationsverteilung“, the cue's to name)",
    !valueLeaks("Was gilt für die Standardabweichung der Stichprobe? Ein Satz.", [checkFact("Die Stichprobe", "hat", "einen kleinen Standardfehler")]).length
    && !valueLeaks("Was gilt für den Stichprobenumfang? Ein Satz.", [checkFact("Der Standardfehler", "hängt ab von", "der Stichprobenverteilung")]).length
    && !valueLeaks("Permutationsverteilung – woraus entsteht sie? Ein Satz.", [checkFact("Permutationsverteilung", "entsteht aus", "allen Permutationen der Daten")]).length);
  check("the R23-shaped core cue fails code now (`answer_in_cue`), where the blind check had to retire it",
    coreOf("C-ipp", R23).reasons.some((r) => r === "answer_in_cue: permutationen"), coreOf("C-ipp", R23).reasons);
  const resampling = { ...IPP_DEF, id: "F-ipp-rs", subject: "Resamplingplan" }, resGoal = { ...IPP_GOAL, id: "F-ipp-rg", value: "stabile Resamplings < 1 %" };
  check("`coreBlockName`: a unit holding a core VALUE's stem is named by that fact's SUBJECT; one holding none keeps its name; a SUBJECT that holds another core VALUE's stem keeps the unit's",
    coreBlockName(IPP, [IPP_DEF, IPP_GOAL]) === "Iterative Prüfung" && coreBlockName(IS, [KI_RULE]) === IS && coreBlockName("Standardabweichung", [SD]) === "Standardabweichung"
    && coreBlockName(IPP, [resampling, resGoal]) === IPP, coreBlockName(IPP, [IPP_DEF, IPP_GOAL]));
  const io = itemsIO({ ...reads, concepts: async (_u, ids) => UNITS.filter((c) => ids.includes(c.id)),
    conceptFacts: async (_u, ids) => [...FACTS, IPP_DEF, IPP_GOAL, KI_RULE].filter((f) => ids.includes(f.conceptId)) } as ItemReads);
  const body = texts(await io.quick.compose(ctxOf(), taskOf("qa:core", "author_quick", quickInput({ coreIds: ["C-ipp", "C-is", "C-sd"] }) as QuickTaskInput)))[1];
  check("the CORE blocks: ART's shape shows its definition's SUBJECT and „Definition ; Ziel“; AB0's its unit and SUBJECT + RELATION; a plain Kern as before",
    body.includes("CORE: U1\nCONCEPT: Iterative Prüfung\nKIND: Clinical\nASKS: Definition ; Ziel\nFACTS:") && body.includes(`CORE: U2\nCONCEPT: ${IS}\nKIND: Theory\nASKS: Konfidenzintervalle werden gebildet\nFACTS:`)
    && body.includes("CORE: U3\nCONCEPT: Standardabweichung\nKIND: Definition\nASKS: Definition\nFACTS:"), body);
}

/** K5: a lone claim's core is asked by SUBJECT + RELATION. */
function loneClaimRelation() {
  console.log("P9h2 K5 — a lone claim core is asked by SUBJECT + RELATION");
  const copula = { ...KI_RULE, relation: "sind", value: "Intervalle um den Punktschätzer" };
  check("`coreAskOf`: a lone claim with a verb of content asks SUBJECT + RELATION (P9h: the SUBJECT alone), in English too; a copula keeps the SUBJECT; [P9h3, R4c] beside other claims too",
    coreAskOf(KI_RULE, IS, "german", true) === "Konfidenzintervalle werden gebildet" && coreAsksOf("Theory", [KI_RULE], IS, "german") === "Konfidenzintervalle werden gebildet"
    && coreAskOf({ ...KI_RULE, subject: "confidence intervals", relation: "are formed" }, "interval estimation", "english", true) === "confidence intervals are formed"
    && coreAskOf(copula, IS, "german", true) === "Konfidenzintervalle" && coreAskOf(KI_RULE, IS, "german") === "Konfidenzintervalle werden gebildet", coreAskOf(KI_RULE, IS, "german", true));
  const names = (cueText: string, f = KI_RULE, unit = IS, language = "german") => namesAsk(cueText, f, unit, language, true);
  check("`namesAsk`: the open „was gilt für …?“ names it no more; its RELATION as the participle, the verb, its noun or a compound's last part does; „Abbildung“ and a SUBJECT not named do not",
    !names("Intervallschätzung – was gilt für Konfidenzintervalle? Ein Satz.") && names("Konfidenzintervalle – nach welcher Regel werden sie gebildet? Ein Satz.")
    && names("Wie bildet man Konfidenzintervalle? Ein Satz.") && names("Konfidenzintervalle – welche Regel gilt für ihre Bildung? Ein Satz.")
    && names("Konfidenzintervalle – welche Regel gilt für die Intervallbildung? Ein Satz.") && !names("Konfidenzintervalle – was zeigt ihre Abbildung? Ein Satz.")
    && !names("Intervallschätzung – nach welcher Regel wird gebildet? Ein Satz.")
    && names("Around what are confidence intervals formed? One sentence.", { ...KI_RULE, subject: "confidence intervals", relation: "are formed" }, "interval estimation", "english")
    && names("Intervallschätzung – was gilt für Konfidenzintervalle? Ein Satz.", copula));
  const open = coreOf("C-is", "Intervallschätzung – was gilt für Konfidenzintervalle? Ein Satz."), rule = coreOf("C-is", "Konfidenzintervalle – nach welcher Regel werden sie gebildet? Ein Satz.");
  check("the core draft: run 7's L9 shape fails `element_core` naming the ask; the rule's shape passes with its one element",
    open.reasons.some((r) => r === "element_core: the core cue names none of Konfidenzintervalle werden gebildet") && !rule.reasons.length && eq(rule.elements, ["F-ki-rule"]), [open, rule]);
}

async function s2() {
  misfitAsks();
  await valueStemNames();
  loneClaimRelation();
}

// §3 K5: a frame's names, the sole core

function s3() {
  console.log("P9h2 §3 — K5: a numbered frame's list draft asks its names; an onset claim is no second core");
  const qs = (n: string, value: string, pos: number) => fact(`F-qs${pos}`, { conceptId: "C-sk", type: "classification", setId: "S-qs", pos, subject: `Typ-${n}-Quadratsumme`, relation: ":", value });
  const set = { ...SCALES, id: "S-qs", name: "Quadratsummen", size: 2, members: [qs("I", "sequenzielle Quadratsumme", 1), qs("II", "hierarchische Quadratsumme", 2)] };
  const s = quickDrafts({ cues: [cue("S1", "set", "Nenne die zwei Arten von Quadratsummen.")] }, quickInput({ setIds: ["S-qs"] }), { L1: "L1", S1: "S-qs" }, ctxWith(set.members, {}, [set])).drafts[0]?.draft.secret;
  check("the list draft asks a numbered frame by its VALUE names and accepts their first parts (before: „Typ-I-Quadratsumme“, so „Typ I“ passed), its SUBJECT as `frame`",
    s?.family === "set_recall" && eq(s.members.map((m) => m.accept.map((a) => a.form)), [["sequenzielle Quadratsumme", "sequenzielle"], ["hierarchische Quadratsumme", "hierarchische"]])
    && eq(s.members.map((m) => m.frame), ["Typ-I-Quadratsumme", "Typ-II-Quadratsumme"]), s);
  const rule = fact("F-r", { type: "property", facet: "claim", subject: "Stichprobenmittelwerte", relation: "sind", value: "annähernd normalverteilt" });
  const onset = { ...rule, id: "F-o", subject: "Die Annäherung", relation: "beginnt", value: "bei etwa 30 Beobachtungen" };
  check("soleCoreOf: a Theory Kern's onset claim beside its rule leaves the rule its sole core (before: none, run 7's AB0 REG-1); a Construct counts both",
    soleCoreOf({ kern: true, kind: "Theory" }, [rule, onset]) === "F-r" && soleCoreOf({ kern: true, kind: "Construct" }, [rule, onset].map((f) => ({ ...f, facet: "definition" }))) === null);
}

async function main() {
  await s1();
  await s2();
  s3();
  finish("test-team-items-p9h2.ts");
}
main().catch((err) => { console.error(err); process.exit(1); });
