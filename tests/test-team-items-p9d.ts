// @suite teamitemsio
// Team engine — the live Hämatologie re-run's item findings, part 1 (P9d Must 5: homonyms, leaks, UNIT lines, ambiguity), pure.
// Fifth file of `npm run test:teamitemsio`; part 2: tests/test-team-items-p9d-rules.ts; fixtures: tests/team-items-fixtures.ts.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — live P9b re-run“ and its P9d decisions):
 *   §1 homonyms: a key naming its own unit is no homonym of another unit's list member of that name — the run retired eight
 *      reverse cues so (R31–R47), and a re-author could never fix it (Must 5 (a)).
 *   §2 leaks: a set cue's own title, a forward cue's SUBJECT and RELATION, a condition it names (in QUALIFIER or inside
 *      VALUE), the object of a verb RELATION it names are no answer given away — 10 of the run's 13 answer_in_cue were
 *      such; the real leaks stay (Must 5 (b)).
 *   §3 the blind check's CONTEXT carries one UNIT line per item (unit, list, slide title), which the prompt accepts, and a
 *      lead-in SUBJECT reads with its unit's name: a cue naming its unit was off the context four times (Must 5 (c)).
 *   §4 an ambiguity whose rivals all sit inside the item's single core element retires nothing (Must 5).
 * Test content: statistics and psychology (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 homonyms · §2 leaks · §3 UNIT lines · §4 ambiguity

import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import { answerLeaks, relationObject, valueFrames, valueLeaks } from "../src/lib/concepts/concept-item-cues";
import { CONCEPT_ITEM_CHECK } from "../src/lib/prompts/quiz-concept-item-check.prompt";
import type { ItemSet } from "../src/lib/quiz/team-items-reads";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { unitTermOwners } from "../src/lib/team/team-item-keys";
import { ambiguityInside, judgeSolve } from "../src/lib/team/team-item-acceptance";
import {
  LEXICON, byConcept, check, checkFact, concept, ctxOf, ctxWith, cue, eq, fact, finish, quickInput, reads, reasonsOf, stored, targetsOf, taskOf, term, texts,
} from "./team-items-fixtures";

// §1 homonyms (Must 5 (a))
function homonyms() {
  console.log("P9d — a key naming its own unit is no homonym");
  const withMember = { ...LEXICON, terms: [...LEXICON.terms, term("member:F-m-var", "set_member", "F-m-var", "Varianz")] };
  const renamed = (unit: string) => [...byConcept.values()].map((c) => (c.id === "C-var" ? { ...c, name: unit } : c));
  const rev = (unit: string) => reasonsOf(ctxWith([], { lexicon: withMember }, [], renamed(unit)), "F1", "F-var",
    cue("F1", "reverse", "Welches Streuungsmaß mittelt die quadrierten Abstände der Werte zu ihrem Mittelwert?")) ?? ["no draft"];
  check("a list member „Varianz“ of another unit („Streuungsmaße“) names the key's own unit „Varianz“: no homonym, the draft passes",
    !rev("Varianz").length, rev("Varianz"));
  check("…while the key names no unit of its own (its unit is „Streuungsmaße“), the member is another node: a homonym",
    rev("Streuungsmaße").some((r) => r.startsWith("homonym")), rev("Streuungsmaße"));
  check("`unitTermOwners`: every lexicon term naming the unit, in another inflection too, a list member included; nothing for no name",
    eq(unitTermOwners(withMember.terms, "Varianz"), ["C-var", "F-var", "F-m-var"]) && eq(unitTermOwners(withMember.terms, "Varianzen"), ["C-var", "F-var", "F-m-var"])
    && !unitTermOwners(withMember.terms, "").length, unitTermOwners(withMember.terms, "Varianzen"));
  // Review P9D-FID-8: the cleaned count key „2 Lagemaße“ → „Lagemaße“ names its class; a unit „Lagemaße“ beside it is the key's own.
  const twoMeasures = fact("F-2lm", { conceptId: "C-kw", subject: "2 Lagemaße", value: "Median und Modus", page: 4, anchor: "2 Lagemaße: Median und Modus" });
  const withUnit = { ...LEXICON, terms: [...LEXICON.terms, term("concept:C-lage", "concept", "C-lage", "Lagemaße"), term("concept:C-kw", "concept", "C-kw", "Kennwerte")] };
  const unitsBeside = [...byConcept.values(), concept("C-kw", "Kennwerte"), concept("C-lage", "Lagemaße")];
  const counted = reasonsOf(ctxWith([twoMeasures], { lexicon: withUnit }, [], unitsBeside), "F1", "F-2lm",
    cue("F1", "reverse", "Wie heißt die Gruppe der Kennwerte, zu der Median und Modus gehören?")) ?? ["no draft"];
  const otherName = reasonsOf(ctxWith([{ ...twoMeasures, subject: "Lagemaße" }], { lexicon: withUnit }, [], unitsBeside), "F1", "F-2lm",
    cue("F1", "reverse", "Wie heißt die Gruppe der Kennwerte, zu der Median und Modus gehören?")) ?? ["no draft"];
  check("a count key „2 Lagemaße“ beside a unit „Lagemaße“: no homonym (the cleaned key names its class); an uncounted key naming another unit still is one",
    !counted.some((r) => r.startsWith("homonym")) && otherName.some((r) => r.startsWith("homonym")), { counted, otherName });
}

// §2 leaks (Must 5 (b))
const shape = (id: string, name: string, pos: number) => fact(id, { conceptId: "C-vf", type: "example", facet: "example", setId: "S-vf", pos, subject: name, value: "-", keySlot: "value",
  page: 14, accept: [{ form: name, origin: "key" }], anchor: name });
const SHAPES: ItemSet = { id: "S-vf", conceptId: "C-vf", name: "Verteilungsformen", ordered: false, size: 3, status: "complete", anchor: "Verteilungsformen", page: 14,
  members: [shape("F-vf-l", "linkssteile Verteilung", 1), shape("F-vf-r", "rechtssteile Verteilung", 2), shape("F-vf-s", "symmetrische Verteilung", 3)] };
const S2V = fact("F-s2v", { conceptId: "C-var", type: "property", facet: "definition", subject: "Stichprobenvarianz", relation: "teilt durch", value: "n − 1", qualifier: "zur Vermeidung einer Verzerrung",
  keySlot: "subject", page: 3, anchor: "Die Stichprobenvarianz teilt durch n − 1 zur Vermeidung einer Verzerrung." });
function leaks() {
  console.log("P9d — what a cue must name never leaks");
  const labels = SHAPES.members.map((m) => m.subject);
  const vf = ctxWith(SHAPES.members, {}, [SHAPES], [...byConcept.values(), concept("C-vf", "Verteilungsformen")]);
  // P9e Should 1 (b): a multi-word member's head noun alone leaks nothing anyway (`formHead`), so the frame shows on a one-word label.
  check("a set cue's own title („Verteilungsformen“) leaks no member „… Verteilung“ by its stem (the run's R41–R43, R58)",
    eq(answerLeaks("Nenne die drei Verteilungsformen.", ["Verteilung"]), ["vertei…"]) && !answerLeaks("Nenne die drei Verteilungsformen.", ["Verteilung"], ["Verteilungsformen"]).length
    && !answerLeaks("Nenne die drei Verteilungsformen.", labels).length
    && eq(reasonsOf(vf, "S1", "S-vf", cue("S1", "set", "Nenne die drei Verteilungsformen.")), []), reasonsOf(vf, "S1", "S-vf", cue("S1", "set", "Nenne die drei Verteilungsformen.")));
  check("…a member printed whole still leaks",
    (reasonsOf(vf, "S1", "S-vf", cue("S1", "set", "Nenne die drei Verteilungsformen, etwa die symmetrische Verteilung.")) ?? []).some((r) => r.startsWith("answer_in_cue")));
  check("a VALUE word the SUBJECT holds whole („Datenerhebung“ ⊃ „Erhebung“) is no leak: the forward cue must name its SUBJECT (the run's R14, R55)",
    !valueLeaks("Datenerhebung – womit erfolgt sie? Ein Satz.", [checkFact("Datenerhebung", "erfolgt", "als Erhebung mit standardisierten Fragebögen")]).length);
  const SE = checkFact("Standardfehler", "ist", "bei kleinen Stichproben groß und schwankt stark"), MID = checkFact("Median", "liegt", "in der Mitte der Verteilung");
  check("a condition inside VALUE the cue names („bei kleinen Stichproben“) is no leak while VALUE keeps an answer of its own (the run's R22, R68)",
    eq(valueFrames(SE.value), ["bei kleinen Stichproben"]) && !valueLeaks("Standardfehler – wie verhält er sich bei kleinen Stichproben? Ein Satz.", [SE]).length
    && eq(valueLeaks("Standardfehler – wie verhält er sich bei kleinen Stichproben? Ein Satz.", [{ ...SE, value: "bei kleinen Stichproben groß" }]), ["kleinen", "stichproben"]));
  check("…one that is nearly all of VALUE still leaks („in der Mitte“ of „in der Mitte der Verteilung“)", eq(valueLeaks("Median – liegt er in der Mitte? Ein Satz.", [MID]), ["mitte"]));
  const s2v = ctxWith([S2V]);
  const fwd = quickDrafts({ cues: [cue("F1", "forward", "Stichprobenvarianz – wodurch teilt sie zur Vermeidung einer Verzerrung? Ein Satz.")] }, quickInput({ factIds: ["F-s2v"] }), { L1: "L1", F1: "F-s2v" }, s2v).drafts[0];
  check("a QUALIFIER part the cue names („zur Vermeidung einer Verzerrung“) is given: no element, no leak (the run's R16)",
    !!fwd && !fwd.reasons.length && fwd.draft.secret.family === "forward_cue" && fwd.draft.secret.elements.length === 1, fwd?.reasons);
  const OBJ = checkFact("Pilotstudien", "nutzen", "Stichproben für kurze Zeit als Testlauf");
  check("the object of a verb RELATION the cue names with its verb („wie nutzen sie Stichproben?“) is no leak while VALUE keeps an answer (the run's R26)",
    relationObject(OBJ, "Pilotstudien – wie nutzen sie Stichproben? Ein Satz.") === "Stichproben" && !valueLeaks("Pilotstudien – wie nutzen sie Stichproben? Ein Satz.", [OBJ]).length
    && relationObject(OBJ, "Pilotstudien – was tun sie mit Stichproben? Ein Satz.") === null
    && relationObject(checkFact("Median", "ist", "Lagemaß robuster Art"), "Median – ist er ein Lagemaß? Ein Satz.") === null
    && eq(valueLeaks("Pilotstudien – wie nutzen sie Stichproben? Ein Satz.", [{ ...OBJ, value: "Stichproben als Test" }]), ["stichproben"]));
  check("a real leak stays: a VALUE word the cue repeats (the run's R66)",
    eq(valueLeaks("Regression zur Mitte – was geschieht mit den Extremwerten? Ein Satz.", [checkFact("Regression zur Mitte", ":", "Extremwerte nähern sich bei erneuter Messung dem Mittelwert")]), ["extremwerte"]));
}

// §3 UNIT lines (Must 5 (c))
async function unitLines() {
  console.log("P9d — one UNIT line per item in the blind check's CONTEXT");
  const fwd = stored("I-fwd", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: "Standardabweichung ist die Wurzel aus der Varianz", factIds: ["F-sd"], core: true, kind: "fact" }] },
    { text: "Standardabweichung – wie hängt sie mit der Varianz zusammen? Ein Satz.", form: "forward", targets: targetsOf({ facts: ["F-sd"], primary: { kind: "fact", id: "F-sd" } }) });
  const list = stored("I-set", "set_recall", { family: "set_recall", ordered: true, members: [] }, { conceptId: "C-sk", text: "Nenne die vier Skalenniveaus in der richtigen Reihenfolge.",
    targets: targetsOf({ facts: ["F-nom", "F-ord", "F-int", "F-rat"], sets: ["S-sk"], primary: { kind: "set", id: "S-sk" } }) });
  const titled = { ...reads, items: async (_u: string, ids: readonly string[]) => [fwd, list].filter((i) => ids.includes(i.id)),
    pageTitles: async (_u: string, pages: readonly { sourceId: string | null; page: number }[]) => new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, p.page === 3 ? "Streuungsmaße" : "Messniveau"])) };
  const solve = (r: typeof reads, language: "german" | "english" = "german") =>
    itemsIO(r).check.compose(ctxOf({ language }), taskOf("chk:qa:x:solve:0", "item_check", { mode: "solve", itemIds: ["I-fwd", "I-set"], purpose: "draft" })).then((c) => texts(c)[1]);
  const de = await solve(titled), en = await solve(titled, "english"), bare = await solve({ ...titled, pageTitles: undefined });
  check("the UNIT lines come first: the item's unit, its list, its slide's title, the page (a set recall names its list)",
    de.includes("U1: Thema „Standardabweichung“ · Folie „Streuungsmaße“ [S. 3]\n") && de.includes("U2: Thema „Skalenniveaus“ · Liste „Skalenniveaus“ · Folie „Messniveau“ [S. 7]\n")
    && de.indexOf("U2:") < de.indexOf("F1:"), de);
  check("…in the request language, and a reads without slide titles names unit and list only",
    en.includes("U1: topic „Standardabweichung“ · slide „Streuungsmaße“ [p. 3]") && bare.includes("U1: Thema „Standardabweichung“ [S. 3]") && !bare.includes("Folie"), [en, bare]);
  check("CONCEPT_ITEM_CHECK accepts them as context, DE and EN; a core question listing its parts and a counted question on the parts of one statement are one task",
    CONCEPT_ITEM_CHECK.de.includes("Was eine U-Zeile nennt (Thema, Liste, Folientitel), steht im CONTEXT.") && CONCEPT_ITEM_CHECK.en.includes("What a U line names (topic, list, slide title) is in CONTEXT.")
    && CONCEPT_ITEM_CHECK.de.includes("Kern-Frage (FORM core)") && CONCEPT_ITEM_CHECK.en.includes("core question (FORM core)")
    && CONCEPT_ITEM_CHECK.de.includes("die mit ihrer Zahl die Teile EINER Aussage verlangt") && CONCEPT_ITEM_CHECK.en.includes("asks, with their number, for the parts of ONE statement"));
  const lead = fact("F-sd-int", { subject: "Interpretation", relation: ":", value: "mittlere Abweichung vom Mittelwert", keySlot: "value" });
  const leadItem = stored("I-lead", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: lead.text, factIds: [lead.id], core: true, kind: "fact" }] },
    { text: "Standardabweichung – wie wird sie gedeutet? Ein Satz.", form: "forward", targets: targetsOf({ facts: [lead.id], primary: { kind: "fact", id: lead.id } }) });
  const leadReads = { ...titled, items: async () => [leadItem], facts: async (_u: string, ids: readonly string[]) => (ids.includes(lead.id) ? [lead] : []),
    conceptFacts: async () => [lead] };
  const leadText = await itemsIO(leadReads).check.compose(ctxOf(), taskOf("chk:qa:y:solve:0", "item_check", { mode: "solve", itemIds: ["I-lead"], purpose: "draft" })).then((c) => texts(c)[1]);
  check("a plain fact whose SUBJECT only leads in reads with its unit's name in the CONTEXT („Standardabweichung – Interpretation: …“, `renderFact`'s `unitName`)",
    leadText.includes("F1: Standardabweichung – Interpretation: mittlere Abweichung vom Mittelwert [S. 3]"), leadText);
}

// §4 ambiguity (Must 5)
function ambiguity() {
  console.log("P9d — an ambiguity inside the single core element");
  const BONF = fact("F-bonf", { conceptId: "C-bonf", type: "property", facet: "purpose", subject: "Bonferroni-Korrektur", relation: ":", value: "Alpha geteilt durch die Zahl der Tests, gegen die Alpha-Kumulierung" });
  const item = stored("I-bonf", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: BONF.text, factIds: ["F-bonf"], core: true, kind: "fact" }] },
    { text: "Bonferroni-Korrektur – was bewirkt sie? Ein Satz.", form: "forward", targets: targetsOf({ facts: ["F-bonf"] }) });
  const keyMap = { Q1: "I-bonf", F1: "F-bonf", F2: "F-var" };
  const res = (note: string): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "Alpha geteilt durch die Zahl der Tests", verdict: null, uses: ["F1"], operation: "recall",
    leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: true, note }, options: {} });
  const solve = (note: string) => judgeSolve(res(note), item, keyMap, new Map([["F-bonf", BONF]]));
  const inside = "sowohl „Alpha geteilt durch die Zahl der Tests“ als auch „gegen die Alpha-Kumulierung“ (F1) sind vertretbar";
  check("rivals quoted from the element (and citing only its fact) retire nothing (the run's R61: two parts of one fact line)",
    ambiguityInside(inside, item, keyMap) && solve(inside).ok, solve(inside));
  check("…a rival from another fact (F2) or one the element does not carry („Holm-Korrektur“) still retires",
    !solve("auch F2 beantwortet sie").ok && !solve("auch „Holm-Korrektur“ ist vertretbar").ok && !ambiguityInside("eine andere Lesart", item, keyMap));
}

async function main() {
  homonyms();
  leaks();
  await unitLines();
  ambiguity();
  finish("test-team-items-p9d.ts");
}
main().catch((e) => { console.error(e); process.exit(1); });
