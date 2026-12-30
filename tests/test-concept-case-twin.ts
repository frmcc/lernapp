// @suite conceptitems
// Konzept-Lernen team engine — „Fall zum Ankreuzen“ (owner, 2026-11-24): the ticked twin of a Kern's vignette, derived by code; pure.
/*
 * No database, no model call; statistics fixtures (root rule 12). The owner's exams are mostly ticked, so a share of a Kern's
 * typed deep refreshes becomes a case he ticks: the vignette of an existing deep item, the concept's name among the concepts
 * he could mistake it for. Pinned:
 *   §1 `concept-case-twin.ts › caseModuleOpen`, `› caseTwinOf` — which module ticks cases, which deep item gets a twin;
 *   §2 `› caseDistractors`, `› namesNest`, `› textNames` — the options are code's: their sources, order and every drop;
 *   §3 the draft (a new family, never a single choice on a fact) and `› caseTwinStands` (what the night retires).
 * Serving, the answer and the views: tests/test-concept-case-serve.ts; the plan and one full path on a real database:
 * tests/test-concept-case-ticks.ts; the night's step and the report: tests/test-concept-case-night.ts.
 */
// SECTIONS (grep "^// §"):
//   §1 eligibility · §2 distractors · §3 the draft, a twin's soundness
import {
  CASE_MAX_DISTRACTORS, caseDedupeKey, caseDistractors, caseModuleOpen, caseTwinOf, caseTwinStands, namesNest, textNames, type CaseConcept, type CaseSource, type CaseWorld,
} from "../src/lib/concepts/concept-case-twin";
import type { ItemSecret } from "../src/lib/concepts/concept-item-types";
import type { ItemDraft } from "../src/lib/concepts/concept-items-store";
import { CONCEPT_POLICY as P, type ConceptPolicy } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const MOD = { semester: 3, subjectMain: "Statistik II" }, KEY = "3|Statistik II";
const concept = (id: string, name: string, o: Partial<CaseConcept> = {}): CaseConcept => ({ id, name, ...MOD, kern: false, lane: "team", mergedIntoId: null, buildState: "built", ...o });
const SE = concept("c-se", "Standardfehler", { kern: true });
const ALL = [
  SE, concept("c-sd", "Standardabweichung"), concept("c-var", "Varianz"), concept("c-ci", "Konfidenzintervall"), concept("c-n", "Stichprobenumfang"),
  concept("c-sem", "Standardfehler des Mittelwerts"), concept("c-me", "Messfehler"), concept("c-iqr", "Interquartilsabstand"),
  concept("c-es", "Effektstärke", { semester: 2, subjectMain: "Statistik I" }), concept("c-old", "Streuungsmaß", { mergedIntoId: "c-var" }),
  concept("c-new", "Spannweite", { buildState: "pending" }), concept("c-var2", "Varianz"),
];
const TEXT = "Eine Forscherin misst in 40 gleich großen Gruppen jeweils die mittlere Reaktionszeit. Die 40 Gruppenmittel liegen eng beieinander, obwohl die einzelnen Zeiten stark schwanken. "
  + "Welche Kenngröße beschreibt, wie genau ein Gruppenmittel den wahren Wert trifft – und warum nicht die Standardabweichung?";
const deepSecret = (ruleOut: string | null = "c-sd"): ItemSecret => ({ family: "deep", ruleOut, elements: [
  { id: "E1", text: "die Streuung der Gruppenmittel um den wahren Wert", factIds: ["f-def", "f-n"], core: true, kind: "fact" },
  { id: "E2", text: "Zuordnung: Standardfehler", factIds: ["f-assign", "f-def"], core: true, kind: "assign" },
  { id: "E3", text: "sie beschreibt die einzelnen Messwerte", factIds: ["f-sd"], core: false, kind: "rule_out" },
] });
const source = (o: Partial<CaseSource> = {}): CaseSource => ({
  id: "i-deep", ...MOD, moduleCode: "M5", lectureId: "L1", conceptId: "c-se", family: "deep", form: "vignette", status: "live", holdout: false, legacyQuestionId: null,
  depth: 3, cardKind: "Definition", cardRev: 2, text: TEXT, secret: deepSecret(), ...o,
});
const world = (o: Partial<CaseWorld> = {}): CaseWorld => ({
  concepts: new Map(ALL.map((c) => [c.id, c])), modules: new Set([KEY]),
  partners: new Map([["c-se", ["c-var", "c-n", "c-ci", "c-sem", "c-es", "c-old", "c-new", "c-var2", "c-gone"]]]),
  confusions: new Map([["c-se", new Map([["c-me", 1], ["c-ci", 2]])]]), ...o,
});
const skip = (s: Partial<CaseSource>, w: Partial<CaseWorld> = {}, policy: ConceptPolicy["format"] = P.format) => { const t = caseTwinOf(source(s), world(w), policy); return "skip" in t ? t.skip : "draft"; };
const draftOf = (s: Partial<CaseSource> = {}, w: Partial<CaseWorld> = {}): ItemDraft => { const t = caseTwinOf(source(s), world(w)); if ("skip" in t) throw new Error(`no twin: ${t.skip}`); return t.draft; };
const optionIds = (d: ItemDraft) => (d.secret.family === "case_choice" ? d.secret.options.map((o) => o.conceptId) : []);

// §1 eligibility
console.log("§1 which module ticks cases, which deep item gets a twin");
{
  const at = "2026-10-20T08:00:00.000Z", prof = (formatMix: Record<string, number>, confirmedAt: string | null = at) => ({ formatMix, confirmedAt });
  const open = (profiles: ReturnType<typeof prof>[], x: { paused?: boolean; past?: boolean } = {}, policy: ConceptPolicy["format"] = P.format) => caseModuleOpen({ profiles, paused: !!x.paused, past: !!x.past }, policy);
  check("the lever: cases are ticked, from two partner concepts", P.format.caseTicks === true && P.format.caseMinPartners === 2 && CASE_MAX_DISTRACTORS === 3);
  check("a module ticks cases under a CONFIRMED profile with a closed share of its own; mc and Kprim count, a quarter is enough",
    open([prof({ sc: 100 })]) && open([prof({ mc: 25, open_short: 75 })]) && open([prof({ kprim: 50, case: 50 })]));
  check("never under the labelled default: no profile, an unconfirmed one, a confirmed one of unknown format",
    !open([]) && !open([prof({ sc: 100 }, null)]) && !open([prof({})]));
  check("a closed share of 0 ticks none (an open exam; statements alone are no single choice)", !open([prof({ open_short: 60, case: 40 })]) && !open([prof({ statement: 100 })]));
  check("one ticked Teil profile is enough; a paused or a past module ticks none; the lever off: none",
    open([prof({ open_long: 100 }), prof({ sc: 50, calc: 50 })]) && !open([prof({ sc: 100 })], { paused: true }) && !open([prof({ sc: 100 })], { past: true }) &&
    !open([prof({ sc: 100 })], {}, { ...P.format, caseTicks: false }));
  check("a live vignette of an unmerged team Kern in such a module gets a twin", skip({}) === "draft");
  check("no twin: another family or form, not live, held out, a ladder question's twin",
    eq([skip({ family: "chain" }), skip({ form: "contrast" }), skip({ status: "stale" }), skip({ status: "reported" }), skip({ holdout: true }), skip({ legacyQuestionId: "q1" })],
      ["family", "family", "status", "status", "status", "legacy"]));
  const noAssign: ItemSecret = { family: "deep", ruleOut: null, elements: [{ id: "E1", text: "x", factIds: ["f-def"], core: true, kind: "fact" }] };
  check("no twin without an `assign` element (or with an unreadable secret)", skip({ secret: noAssign }) === "assign" && skip({ secret: null }) === "assign" && skip({ secret: { family: "deep" } as ItemSecret }) === "assign");
  const kern = (o: Partial<CaseConcept>) => new Map([...world().concepts, ["c-se", { ...SE, ...o }]]);
  check("no twin: the concept is no Kern, of the ladder lane, merged, or unknown",
    eq([skip({}, { concepts: kern({ kern: false }) }), skip({}, { concepts: kern({ lane: "ladder" }) }), skip({}, { concepts: kern({ mergedIntoId: "c-x" }) }), skip({ conceptId: "c-none" }), skip({ conceptId: null })],
      ["concept", "concept", "concept", "concept", "concept"]));
  check("no twin: its module does not tick cases; the lever off", skip({}, { modules: new Set() }) === "module" && skip({ semester: 2 }) === "module" && skip({}, {}, { ...P.format, caseTicks: false }) === "off");
  check("no twin for a vignette that names its own concept (a tick would give it away)",
    skip({ text: `${TEXT} Ist das der Standardfehler?` }) === "named" && skip({ text: "Wie groß sind die Standardfehlern der Gruppenmittel in diesem Fall, und was folgt daraus für die Schätzung?" }) === "named");
}

// §2 distractors
console.log("§2 the options are code's: sources, order, drops");
{
  const names = (s: Partial<CaseSource> = {}, w: Partial<CaseWorld> = {}) => caseDistractors(source(s), SE, world(w)).map((c) => c.name);
  check("his confusions first (most often first), then the edge partners by name; three at most", eq(names(), ["Konfidenzintervall", "Messfehler", "Stichprobenumfang"]));
  check("the RULE_OUT partner leads when the text does not name it", eq(names({ text: TEXT.replace(" – und warum nicht die Standardabweichung?", "?") }), ["Standardabweichung", "Konfidenzintervall", "Messfehler"]));
  check("…and is dropped where the vignette asks „und warum nicht …?“ — inflected too", !names().includes("Standardabweichung") &&
    !names({ text: "Die Gruppenmittel liegen eng beieinander, anders als die Standardabweichungen der einzelnen Gruppen vermuten lassen. Welche Kenngröße ist gemeint?" }).includes("Standardabweichung"));
  const edgesOnly = (ids: string[]) => names({ secret: deepSecret(null) }, { partners: new Map([["c-se", ids]]), confusions: new Map() });
  check("edge partners alone, by name; a name once (two concepts called „Varianz“)", eq(edgesOnly(["c-var2", "c-n", "c-var", "c-ci"]), ["Konfidenzintervall", "Stichprobenumfang", "Varianz"]) &&
    caseDistractors(source({ secret: deepSecret(null) }), SE, world({ partners: new Map([["c-se", ["c-var2", "c-var"]]]), confusions: new Map() })).map((c) => c.id).join() === "c-var");
  check("dropped: a merged concept, one not built, one of another module, an unknown id, the concept itself",
    eq(edgesOnly(["c-old", "c-new", "c-es", "c-gone", "c-se", "c-var", "c-ci"]), ["Konfidenzintervall", "Varianz"]));
  check("dropped: a narrower term („Standardfehler des Mittelwerts“)", eq(edgesOnly(["c-sem", "c-var", "c-ci"]), ["Konfidenzintervall", "Varianz"]));
  check("no fill-in from unrelated concepts: without an edge, a rule-out or a confusion a concept is never an option",
    !names().includes("Interquartilsabstand") && eq(edgesOnly([]), []) && skip({ secret: deepSecret(null) }, { partners: new Map(), confusions: new Map() }) === "partners");
  check("fewer than two left → no twin; exactly two → a twin of three options",
    skip({ secret: deepSecret(null) }, { partners: new Map([["c-se", ["c-var", "c-sem", "c-old"]]]), confusions: new Map() }) === "partners" &&
    eq(optionIds(draftOf({ secret: deepSecret(null) }, { partners: new Map([["c-se", ["c-var", "c-ci"]]]), confusions: new Map() })), ["c-se", "c-ci", "c-var"]));
  check("namesNest: a phrase on word edges, letters inside a compound, equal names; not two terms that share a stem",
    namesNest("Validität", "interne Validität") && namesNest("Partialkorrelation", "Korrelation") && namesNest("Varianz", "die Varianz") && namesNest("Stichprobe", "Zufallsstichprobe") &&
    !namesNest("Standardfehler", "Standardabweichung") && !namesNest("interne Validität", "externe Validität") && !namesNest("Median", "Modus") && namesNest("", "Median"));
  check("namesNest: never a contrast pair the matcher knows — the other concept is the wrong option an exam asks, in either order",
    !namesNest("abhängige Variable", "unabhängige Variable") && !namesNest("unabhängige Variable", "abhängige Variable") && !namesNest("Varianz", "Kovarianz") &&
    !namesNest("einseitiger Test", "zweiseitiger Test") && namesNest("Varianz", "Varianz") && namesNest("Reliabilität", "Retest-Reliabilität"));
  check("namesNest: a name under four letters only as a whole word", namesNest("t", "t-Test") && !namesNest("IQR", "Antiquariat") && namesNest("Test", "Hypothesentest"));
  check("textNames: the name as a phrase, by its skeleton, a long one-word name by its stem; never a word that only shares a prefix",
    textNames("Warum nicht der Median?", "Median") && textNames("der t Test zeigt", "t-Test") && textNames("mehrere Konfidenzintervalle", "Konfidenzintervall") &&
    !textNames(TEXT, "Standardfehler") && !textNames(TEXT, "Varianz") && !textNames("Die Kovarianz ist positiv.", "Varianz") && textNames("egal", ""));
}

// §3 the draft, a twin's soundness
console.log("§3 the draft and what the night retires");
const DRAFT = draftOf();
const SECRET = DRAFT.secret as Extract<ItemSecret, { family: "case_choice" }>;
{
  check("a family of its own in the CORE unit's bank, live at once: source's module, lecture, concept, depth, KIND and text",
    eq({ ...DRAFT, secret: null, targets: null }, { dedupeKey: "case:i-deep", ...MOD, moduleCode: "M5", lectureId: "L1", conceptId: "c-se", family: "case_choice", lane: "breadth", depth: 3,
      form: "case", cardKind: "Definition", examFormat: "sc", text: TEXT, secret: null, targets: null, cardRev: 2, status: "live", holdout: false, authorRole: "code" }) && caseDedupeKey("i-deep") === DRAFT.dedupeKey);
  check("its secret: the source, the concept, exactly one correct option — the concept itself — then the partner concepts",
    SECRET.sourceItemId === "i-deep" && SECRET.conceptId === "c-se" && eq(SECRET.options, [{ text: "Standardfehler", correct: true, conceptId: "c-se" },
      { text: "Konfidenzintervall", correct: false, conceptId: "c-ci" }, { text: "Messfehler", correct: false, conceptId: "c-me" }, { text: "Stichprobenumfang", correct: false, conceptId: "c-n" }]));
  check("its facts: the assign element's first, then the core elements', each once — never a rule-out's", eq(SECRET.factIds, ["f-assign", "f-def", "f-n"]));
  check("its targets: those facts, the core as its ONE unit", eq(DRAFT.targets, { facts: ["f-assign", "f-def", "f-n"], sets: [], cores: ["c-se"], procedures: [], edges: [], primary: { kind: "core", id: "c-se" } }));
  check("derived twice, the same draft (the night's step is idempotent by its dedupe key)", eq(draftOf(), DRAFT));
  const cs = world().concepts, live = { status: "live", holdout: false, text: TEXT }, twin = { text: TEXT, secret: DRAFT.secret };
  check("a twin stands while its source is live with the same text and every option concept is there, unmerged", caseTwinStands(twin, live, cs) === "ok");
  check("retired: its source gone, no longer live, held out, or reading differently",
    eq([null, { ...live, status: "stale" }, { ...live, status: "retired" }, { ...live, holdout: true }, { ...live, text: `${TEXT} ` }].map((s) => caseTwinStands(twin, s, cs)), Array(5).fill("source")));
  const merged = new Map([...cs, ["c-me", { ...ALL[6], mergedIntoId: "c-var" }]]), gone = new Map([...cs].filter(([id]) => id !== "c-ci")), noKern = new Map([...cs].filter(([id]) => id !== "c-se"));
  check("retired: an option concept merged or gone — the concept itself too; an unreadable secret",
    eq([merged, gone, noKern].map((m) => caseTwinStands(twin, live, m)), ["option", "option", "option"]) && caseTwinStands({ text: TEXT, secret: null }, live, cs) === "option" &&
    caseTwinStands({ text: TEXT, secret: deepSecret() }, live, cs) === "option" && caseTwinStands({ text: TEXT, secret: { family: "case_choice" } as ItemSecret }, live, cs) === "option");
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nall case-twin checks passed");
