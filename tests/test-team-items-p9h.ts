// @suite teamitemsio
// Team engine — the Kern-core fix round after run 6 (P9h decisions 2 and 3: rules (d) and (f)), item side, pure; tenth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions after run 6's Kern miss (2026-10-03) → P9h“,
 * the spec's M1 and M2):
 *   §1 (f) a lone claim core whose SUBJECT names something other than the unit asks that SUBJECT, as a claim beside
 *      others does: run 5's AB0 Kern, left with one askable rule once (d) struck its picture cells, asked „Kernaussage“,
 *      so its live cue — which named the rule's SUBJECT — failed `element_core`; an open „im Kern“ cue for such a core
 *      names nothing (run 2 retired it as ambiguous). A SUBJECT that is the unit or a pronoun keeps the facet word and
 *      „im Kern“; a lone definition or function keeps its facet (decision 3 narrows the rule to claims).
 *   §2 (d), the item side: a fact read from a picture (anchorKind image or figure) is core only as a definition, an
 *      assumption or a formula — a chart cell or a flowchart box is in neither `coreFactsOf` nor `soleCoreOf` (run 5's
 *      and run 6's p52 cells were a Kern's criteria, run 6's its sole core); the database read carries `anchorKind`
 *      (`itemFactOf`); a cue asking only the struck facet names nothing (`element_core`, run 5's p52 cue); the run-5
 *      AB0 shape — a rule, an onset claim and a picture cell — asks the rule's SUBJECT.
 * Every case has its unchanged counterpart. Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 a lone claim asks its SUBJECT · §2 picture-read facts in the core

import type { ItemConcept, ItemFact } from "../src/lib/quiz/team-items-reads";
import { coreFactsOf, itemFactOf, soleCoreOf } from "../src/lib/quiz/team-items-reads";
import { coreAskOf, coreAskable, coreAsksOf, namesAsk } from "../src/lib/concepts/concept-item-core-cues";
import { quickDrafts, type DraftContext } from "../src/lib/team/team-item-drafts";
import { PAGES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput } from "./team-items-fixtures";

/** A core cue's draft for unit `id`, and the facts its elements name. */
const coreDraft = (c: DraftContext, id: string, text: string) =>
  quickDrafts({ cues: [cue("U1", "core", text)] }, quickInput({ coreIds: [id] }), { L1: "L1", U1: id }, c).drafts[0];
const elementIds = (d: ReturnType<typeof coreDraft>) => (d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => e.factIds[0]) : []);
const ids = (fs: readonly ItemFact[]) => fs.map((f) => f.id);

// §1 a lone claim asks its SUBJECT (f)
const UNIT = "Zentraler Grenzwertsatz";
const zgs = (id: string, o: Partial<ItemFact>) => fact(id, { conceptId: "C-zgs", type: "property", facet: "claim", page: 14, ...o });
/** The rule: its SUBJECT names something other than the unit. */
const RULE = zgs("F-z-rule", { subject: "Stichprobenmittelwerte", relation: "sind", value: "bei großem n annähernd normalverteilt",
  anchor: "Stichprobenmittelwerte sind bei großem n annähernd normalverteilt." });
/** An onset claim beside it: a Theory Kern never asks it (`coreAskable`), so the rule is the core's one askable fact. */
const ONSET = zgs("F-z-on", { subject: "Die Annäherung", relation: "setzt ein", value: "ab etwa 30 Beobachtungen", anchor: "Die Annäherung setzt ab etwa 30 Beobachtungen ein." });
/** The unit's own claim (its article and inflection aside), and a claim under a pronoun. */
const SELF = zgs("F-z-self", { subject: "Der Zentrale Grenzwertsatz", relation: "besagt", value: "dass Mittelwerte unabhängiger Zufallsvariablen gegen eine Normalverteilung streben",
  anchor: "Der Zentrale Grenzwertsatz besagt, dass Mittelwerte unabhängiger Zufallsvariablen gegen eine Normalverteilung streben." });
const PRONOUN = zgs("F-z-pro", { subject: "Er", relation: "gilt", value: "für Zufallsvariablen mit endlicher Varianz", anchor: "Er gilt für Zufallsvariablen mit endlicher Varianz." });
const ZGS = concept("C-zgs", UNIT, { kind: "Theory", kern: true });
const PAGE_14 = new Map([...PAGES, ["S1|14", `${UNIT}\n${[RULE, ONSET, SELF, PRONOUN].map((f) => f.anchor).join("\n")}`]]);
const OPEN = "Was besagt der Zentrale Grenzwertsatz im Kern? Ein Satz.";
const NAMED = "Zentraler Grenzwertsatz – was gilt für Stichprobenmittelwerte? Ein Satz.";

function loneClaim() {
  console.log("P9h (f) — a lone claim core asks its SUBJECT when that names something other than the unit");
  check("`coreAskOf`: a lone claim asks its SUBJECT, in German and English, as it does beside other claims (cc9ce54: „Kernaussage“)",
    coreAskOf(RULE, UNIT, "german", true) === "Stichprobenmittelwerte" && coreAskOf(RULE, UNIT, "german") === "Stichprobenmittelwerte"
    && coreAskOf({ ...RULE, subject: "sample means" }, "central limit theorem", "english", true) === "sample means", coreAskOf(RULE, UNIT, "german", true));
  check("`coreAsksOf`: the core's ASKS, the onset claim beside the rule left out, is the rule's SUBJECT — what the quick author must name",
    coreAsksOf("Theory", [RULE, ONSET], UNIT, "german") === "Stichprobenmittelwerte", coreAsksOf("Theory", [RULE, ONSET], UNIT, "german"));
  check("…a SUBJECT that is the unit, or a pronoun, keeps the facet word „Kernaussage“",
    coreAsksOf("Theory", [SELF], UNIT, "german") === "Kernaussage" && coreAsksOf("Theory", [PRONOUN], UNIT, "german") === "Kernaussage"
    && coreAsksOf("Theory", [{ ...SELF, subject: "central limit theorem" }], "central limit theorem", "english") === "core claim");
  const def = fact("F-z-def", { conceptId: "C-se", subject: "Stichprobenverteilung", value: "die Verteilung eines Kennwerts über alle Stichproben" });
  const fn = fact("F-z-fn", { conceptId: "C-km", type: "structure_function", facet: "function", subject: "Die Diagonale", relation: "enthält", value: "die Varianzen der Variablen" });
  check("…a lone definition or function keeps its facet whatever its SUBJECT names (decision 3: claims only)",
    coreAsksOf("Construct", [def], "Standardfehler", "german") === "Definition" && coreAsksOf("Structure", [fn], "Kovarianzmatrix", "german") === "Funktion"
    && coreAsksOf("Construct", [def], "standard error", "english") === "definition");
  check("`namesAsk`: an open „im Kern“ cue no longer names a lone claim asked by its SUBJECT, a cue naming the SUBJECT does; „im Kern“ and „Kernaussage“ still name the unit's own claim",
    !namesAsk(OPEN, RULE, UNIT, "german", true) && namesAsk(NAMED, RULE, UNIT, "german", true) && namesAsk(OPEN, SELF, UNIT, "german", true)
    && namesAsk(OPEN, PRONOUN, UNIT, "german", true) && namesAsk("Zentraler Grenzwertsatz – was ist seine Kernaussage? Ein Satz.", SELF, UNIT, "german", true)
    && !namesAsk("What does the central limit theorem state at its core?", { ...RULE, subject: "sample means" }, "central limit theorem", "english", true));
  const rule = ctxWith([RULE, ONSET], { pages: PAGE_14 }, [], [...byConcept.values(), ZGS]);
  const named = coreDraft(rule, "C-zgs", NAMED), open = coreDraft(rule, "C-zgs", OPEN);
  check("a core cue naming the rule's SUBJECT passes with the rule as its one element (the shape of run 5's live AB0 cue)",
    eq(elementIds(named), ["F-z-rule"]) && !named?.reasons.length, named?.reasons);
  check("…an open „im Kern“ cue for it names none of its asks (`element_core`)",
    (open?.reasons ?? []).some((r) => r.startsWith("element_core: the core cue names none of Stichprobenmittelwerte")), open?.reasons);
  const self = coreDraft(ctxWith([SELF], { pages: PAGE_14 }, [], [...byConcept.values(), ZGS]), "C-zgs", OPEN);
  check("…while the unit's own claim passes the open „im Kern“ cue with its one element",
    eq(elementIds(self), ["F-z-self"]) && !self?.reasons.length, self?.reasons);
}

// §2 picture-read facts in the core (d)
const boot = (id: string, o: Partial<ItemFact>) => fact(id, { conceptId: "C-boot", page: 15, ...o });
const B_DEF = boot("F-b-def", { subject: "Bootstrap", relation: "ist", value: "wiederholtes Ziehen mit Zurücklegen aus der Stichprobe", anchorKind: "text",
  anchor: "Bootstrap ist wiederholtes Ziehen mit Zurücklegen aus der Stichprobe." });
/** A flowchart box read from the slide's picture, filed under purpose: TYPE property, so no core under (d). */
const B_BOX = boot("F-b-box", { type: "property", facet: "purpose", subject: "Bootstrap", relation: "schätzt", value: "den Standardfehler eines Kennwerts", anchorKind: "image",
  anchor: "Bootstrap schätzt den Standardfehler eines Kennwerts" });
const BOOT = concept("C-boot", "Bootstrap", { kind: "Method", kern: true });
const KERN: Pick<ItemConcept, "kern" | "kind"> = { kern: true, kind: "Method" };
/** A chart cell of the run-5 AB0 shape: a number read from a picture, filed under the Theory Kern's claim. */
const CELL = zgs("F-z-cell", { type: "number", subject: "Schiefe der Mittelwerte bei n = 5", relation: "=", value: "0,8", anchorKind: "image", anchor: "n = 5: Schiefe 0,8" });

function pictureCore() {
  console.log("P9h (d) — a fact read from a picture is core only as a definition, an assumption or a formula");
  const kind = (anchorKind: string | null | undefined) => ids(coreFactsOf("Method", [B_DEF, { ...B_BOX, anchorKind }]));
  check("`coreFactsOf`: a box read from the picture (image) or on the figure path (figure) is no core fact beside the text definition",
    eq(kind("image"), ["F-b-def"]) && eq(kind("figure"), ["F-b-def"]), [kind("image"), kind("figure")]);
  check("…the same box from the text layer, a table row or a row with no anchorKind (a suite's own) is core as before",
    eq(kind("text"), ["F-b-def", "F-b-box"]) && eq(kind("table_row"), ["F-b-def", "F-b-box"]) && eq(kind(undefined), ["F-b-def", "F-b-box"]) && eq(kind(null), ["F-b-def", "F-b-box"]));
  const when = fact("F-t-when", { conceptId: "C-t", type: "assumption", facet: "when", subject: "Der t-Test", relation: "setzt voraus", value: "normalverteilte Mittelwerte", anchorKind: "image", page: 16 });
  const formula = fact("F-t-for", { conceptId: "C-t", type: "formula", facet: "formula", subject: "t", relation: "=", value: "(M − μ) / (s / √n)", anchorKind: "figure", page: 16 });
  const critical = fact("F-t-crit", { conceptId: "C-t", type: "number", facet: "formula", subject: "Kritischer Wert bei df = 20", relation: "=", value: "2,09", anchorKind: "image", page: 16 });
  const pictureDef = { ...B_DEF, id: "F-b-pdef", anchorKind: "image" };
  check("…a picture-read definition, assumption or formula stays core (`PICTURE_CORE_TYPES`); a chart number beside them does not",
    eq(ids(coreFactsOf("Method", [pictureDef])), ["F-b-pdef"]) && eq(ids(coreFactsOf("Procedure", [when, formula, critical])), ["F-t-when", "F-t-for"]),
    ids(coreFactsOf("Procedure", [when, formula, critical])));
  check("`soleCoreOf`: a picture's box is never a Kern's only core (run 6's) — beside the text definition that definition is, alone none; from the text layer it is",
    soleCoreOf(KERN, [B_DEF, B_BOX]) === "F-b-def" && soleCoreOf(KERN, [B_BOX]) === null && soleCoreOf(KERN, [{ ...B_BOX, anchorKind: "text" }]) === "F-b-box"
    && soleCoreOf(KERN, [pictureDef]) === "F-b-pdef", [soleCoreOf(KERN, [B_DEF, B_BOX]), soleCoreOf(KERN, [B_BOX])]);
  const row: Parameters<typeof itemFactOf>[0] = {
    id: "F-row", conceptId: "C-boot", lectureId: "L1", moduleCode: "M2", sourceId: "S1", page: 15, type: "property", facet: "purpose", tier: "T1", status: "verified", match: "exact",
    framed: false, risk: true, muted: false, subject: "Bootstrap", relation: "schätzt", value: "den Standardfehler eines Kennwerts", qualifier: "", direction: "none", system: null, variant: null,
    keySlot: "subject", persons: "{}", setId: null, setPos: null, accept: "[]", alsoCalled: "[]", anchor: B_BOX.anchor, text: B_BOX.text, unsuitableForms: "[]", verifiedBy: "pro", note: null,
    anchorKind: "image",
  };
  check("`itemFactOf`: the database read carries `anchorKind`, so the rule reaches every item reader (`DB_ITEM_READS` selects it)",
    itemFactOf(row).anchorKind === "image" && eq(ids(coreFactsOf("Method", [B_DEF, itemFactOf(row)])), ["F-b-def"]) && itemFactOf({ ...row, anchorKind: "text" }).anchorKind === "text");
  const c = ctxWith([B_DEF, B_BOX], {}, [], [...byConcept.values(), BOOT]);
  const purpose = coreDraft(c, "C-boot", "Bootstrap – Zweck? Ein Satz."), definition = coreDraft(c, "C-boot", "Bootstrap – Definition? Ein Satz.");
  check("a core cue asking only the struck facet names none of the core (`element_core`, run 5's p52 cue); the definition cue passes with its one element",
    (purpose?.reasons ?? []).some((r) => r.startsWith("element_core")) && eq(elementIds(definition), ["F-b-def"]) && !definition?.reasons.length, [purpose?.reasons, definition?.reasons]);
  const ab0 = coreFactsOf("Theory", [RULE, ONSET, CELL]);
  const shape = coreDraft(ctxWith([RULE, ONSET, CELL], { pages: PAGE_14 }, [], [...byConcept.values(), ZGS]), "C-zgs", NAMED);
  check("the run-5 AB0 shape: its picture cell struck, the rule is the one askable claim beside the onset — ASKS its SUBJECT, the named cue passes with one element",
    eq(ids(ab0), ["F-z-rule", "F-z-on"]) && coreAsksOf("Theory", coreAskable("Theory", ab0), UNIT, "german") === "Stichprobenmittelwerte"
    && eq(elementIds(shape), ["F-z-rule"]) && !shape?.reasons.length, [ids(ab0), shape?.reasons]);
}

loneClaim();
pictureCore();
finish("test-team-items-p9h.ts");
