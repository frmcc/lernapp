// @suite conceptknowledge
// Konzept-Lernen team engine — P9h6 part A, slot A: an acronym's name is never a Kern's core, a misnamed set is no core set, and the
// Kern bar prints a core item asking only a name „on paper“. Split along its size cap: the hand-over's pool, far joins and unaskable
// sets are tests/test-concept-kern-pool-p9h6.ts.
/*
 * What is pinned (ORCHESTRATOR-NOTES „Runs 12–13 judged; run 14 parked … → P9h6 part A now (BINDING)“, item 1; items 2 and 6:
 * tests/test-concept-kern-pool-p9h6.ts):
 *   §1 `concept-fact-headings.ts › acronymName`: a definition without a QUALIFIER whose VALUE spells its SUBJECT's acronym by
 *      initials, leading runs or its English twin — or the reverse — is a name; one word more, a QUALIFIER, a German compound or a
 *      non-definition is none; `› spellsAcronym` (moved here) and `concept-settle-rank.ts › namesOf` are unchanged (run 12's S1:
 *      „HIV: Human Immundeficiency Virus“ was HIV-Infektion's sole core, its core item L38 on paper).
 *   §2 every core side refuses a Method Kern's sole „GLM: generalisiertes lineares Modell“ and takes it with a QUALIFIER:
 *      `team-code-roles.ts › isCoreFact`, `concept-fact-rows.ts › hasCoreToAsk`, `› soleCoreFactOf`, `concept-item-core-cues.ts ›
 *      coreAskable`, `team-items-reads.ts › coreFactsOf`, `concept-build-reduce.ts › reduceBuild`'s flag, the settle's fixed places
 *      (`concept-settle-passes.ts › placeFixed`, a stored core flag too) and `concept-row-reconcile.ts › kernCoreReady`; `kernReady` null.
 *   §3 `concept-kern-handover.ts › misnamedSet`: a set named like another unit and not like its own is no core set (`kernReady`,
 *      `placeFixed`, `concept-kern-repair.ts › kernCoreGaps`); the other unit's own set and a set named by a word of its own unit stay —
 *      [P9h6 review COR-5] a compound part of one too —; [review COR-8] the verify's Kern check (`concept-verify.ts › reduceVerify`) reads it.
 *   §6 the Kern bar (`scripts/concept-team-accounting.ts › kernBar`, `concept-fact-headings.ts › paperKind`): a live core item asking
 *      only an acronym's name is on paper with its own wording; a count heading's wording unchanged.
 * Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 the name rule · §2 every core side · §3 misnamed sets · §6 the Kern bar (§4–§5: tests/test-concept-kern-pool-p9h6.ts)

import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { acronymName, countsOnly, paperKind, spellsAcronym } from "../src/lib/concepts/concept-fact-headings";
import { noCoreClaim } from "../src/lib/concepts/concept-fact-content";
import { NAME_RANK, namesOf } from "../src/lib/concepts/concept-settle-rank";
import { coreAskable } from "../src/lib/concepts/concept-item-core-cues";
import { hasCoreToAsk, soleCoreFactOf } from "../src/lib/concepts/concept-fact-rows";
import { kernReady, misnamedSet, type ReadyFact } from "../src/lib/concepts/concept-kern-handover";
import { kernCoreGaps } from "../src/lib/concepts/concept-kern-repair";
import { reduceVerify, type KernState, type VerifyFact } from "../src/lib/concepts/concept-verify";
import { kernCoreReady } from "../src/lib/concepts/concept-row-reconcile";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { settleTiers } from "../src/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit } from "../src/lib/concepts/concept-settle-types";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { isCoreFact } from "../src/lib/team/team-code-roles";
import { coreFactsOf } from "../src/lib/quiz/team-items-reads";
import { kernBar, kernBarLines, type MeasureItems } from "../scripts/concept-team-accounting";
import type { PreviewFact, PreviewRun, PreviewUnit } from "../scripts/concept-team-report";
import { fact } from "./team-items-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A definition as the name rule reads it (`HeadingFact`). */
const def = (subject: string, value: string, qualifier = "", type = "definition", facet = "definition") => ({ subject, value, qualifier, type, facet });
const GLM_Q = "für nicht normalverteilte abhängige Variablen";

// A statistics deck: p4 the GLM slide, p7 dispersion, p9 tests.
const page = (n: number, title: string, text: string): KnowledgePage => ({ sourceId: "S1", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length });
const P4 = page(4, "Das GLM", "GLM: generalisiertes lineares Modell für nicht normalverteilte abhängige Variablen\nverbindet den linearen Prädiktor über eine Linkfunktion mit dem Erwartungswert");
const P7 = page(7, "Streuungsmaße", "Streuungsmaße\nVarianz: mittlere quadrierte Abweichung vom Mittelwert\nStandardabweichung: Wurzel aus der Varianz\nSpannweite: Maximum minus Minimum");
const P9 = page(9, "Parametrische Tests", "Tests\nt-Test: vergleicht zwei Mittelwerte\nANOVA: vergleicht mehr als zwei Mittelwerte\nF-Test: vergleicht zwei Varianzen");
const PAGES = [P4, P7, P9];
const AT = new Map(PAGES.map((p) => [`S1|${p.page}`, { text: p.text, title: p.title }]));

/** A stored fact as the knowledge-side core rules read it (`team-code-roles.ts › FactRow`, `concept-kern-handover.ts › ReadyFact`). */
type Row = ReadyFact & { id: string; tier: string; text: string; relation: string; anchor: string; anchorKind: string; qualifier: string };
const row = (id: string, unit: string, pg: number, subject: string, value: string, o: Partial<Row> = {}): Row => ({
  id, conceptId: unit, status: "verified", muted: false, facet: "definition", type: "definition", setId: null, subject, relation: ":", value, qualifier: "",
  anchor: `${subject}: ${value}`, sourceId: "S1", page: pg, anchorKind: "text", tier: "T1", text: `${subject}: ${value}`, ...o,
});
const GLM = row("f-glm", "u-glm", 4, "GLM", "generalisiertes lineares Modell");
const GLM_QUALIFIED = { ...GLM, id: "f-glmq", qualifier: GLM_Q };

// §1 the name rule

function nameRule() {
  console.log("§1 — an acronym's expansion without a QUALIFIER is a name (`acronymName`)");
  const names = [def("ANOVA", "Analysis of Variance"), def("GLM", "generalisiertes lineares Modell"), def("SD", "Standardabweichung"), def("Analysis of Variance", "ANOVA"),
    def("SE", "Standardfehler"), def("SEM", "Standard Error of the Mean"), def("„KQ“", "„kleinste Quadrate“")];
  check("names: by leading runs („ANOVA: Analysis of Variance“ = AN|O|VA), by initials („GLM: generalisiertes lineares Modell“, „SEM: Standard Error of the Mean“), by the English twin („SD: Standardabweichung“, „SE: Standardfehler“), the reverse, quoted slots",
    names.every((f) => acronymName(f) && noCoreClaim(f)), names.filter((f) => !acronymName(f)));
  const none = [def("Varianz", "mittlere quadrierte Abweichung"), def("ANOVA", "Analysis of Variance mit Messwiederholung"), def("ANOVA", "Analysis of Variance", "", "property", "claim"),
    def("ANOVA", "Analysis of Variance", "vergleicht mehr als zwei Mittelwerte"), def("MW", "Mittelwert"), def("KS", "Kolmogorow-Smirnow-Test für Normalverteilung"),
    def("Varianzanalyse", "ANOVA ist ein Verfahren"), def("ANOVA", "")];
  check("none: a real definition, one word more, a non-definition, a QUALIFIER („vergleicht mehr als zwei Mittelwerte“), a German compound that does not spell („MW: Mittelwert“), a sentence, an empty VALUE",
    none.every((f) => !acronymName(f)) && !noCoreClaim(none[0]) && !noCoreClaim(none[3]), none.filter((f) => acronymName(f)));
  check("a QUALIFIER counts only with a letter or digit: „-“, „—“ and blanks leave the name a name",
    acronymName(def("GLM", "generalisiertes lineares Modell", "-")) && acronymName(def("GLM", "generalisiertes lineares Modell", "—")) && acronymName(def("GLM", "generalisiertes lineares Modell", "  ")));
  check("`spellsAcronym` (moved to concept-fact-headings.ts) unchanged: initials with a linking word or a hyphen's parts; a VALUE that says more, a word, a code or „-“ none",
    spellsAcronym("GLM", "Generalisiertes Lineares Modell") && spellsAcronym("SEM", "Standard Error of the Mean") && spellsAcronym("ML", "Maximum-Likelihood")
    && spellsAcronym("KQ (Methode)", "kleinste Quadrate") && !spellsAcronym("GLM", "Generalisiertes Lineares Modell (für nicht normalverteilte Daten)")
    && !spellsAcronym("ANOVA", "Analysis of Variance") && !spellsAcronym("Median", "mittlerer Wert") && !spellsAcronym("R2", "Bestimmtheitsmaß") && !spellsAcronym("GLM", "-"));
  const nf = (id: string, unitId: string, subject: string, value: string, qualifier = "") => ({ id, unitId, type: "definition", text: `${subject}: ${value}`, slots: { subject, value, qualifier } });
  const facts = [nf("a", "u", "GLM", "Generalisiertes Lineares Modell"), nf("b", "u", "Linkfunktion", "verbindet Prädiktor und Erwartungswert"), nf("c", "v", "ML", "Maximum-Likelihood"),
    nf("d", "w", "SEM", "Standard Error of the Mean", "für den Mittelwert"), nf("e", "w", "SE", "Standardfehler"), nf("f", "w", "Stichprobe", "Teilmenge der Population")];
  const n = namesOf(facts, () => true);
  check("`namesOf` unchanged: an initials expansion beside another studyable fact ranks as a name; the only fact of its unit and one with a QUALIFIER keep their kind; a twin spelling is no ranking name",
    n.get("a") === NAME_RANK && !n.has("c") && !n.has("d") && !n.has("e") && n.size === 1, [...n]);
}

// §2 every core side

function sides() {
  console.log("§2 — a Method Kern's sole „GLM: generalisiertes lineares Modell“ is no core on any side; with a QUALIFIER it is");
  const method = { kern: true, kind: "Method" as const };
  check("`isCoreFact`: the name none, the qualified expansion one", !isCoreFact(method, GLM, P4) && isCoreFact(method, GLM_QUALIFIED, P4));
  check("`hasCoreToAsk` / `soleCoreFactOf`: no core to ask, no sole core; with the QUALIFIER both",
    !hasCoreToAsk("Method", [GLM], AT) && soleCoreFactOf("Method", [GLM], AT) === null && hasCoreToAsk("Method", [GLM_QUALIFIED], AT) && soleCoreFactOf("Method", [GLM_QUALIFIED], AT) === "f-glmq");
  check("`coreAskable`: drops the name, keeps the qualified expansion", coreAskable("Method", [GLM]).length === 0 && eq(coreAskable("Method", [GLM_QUALIFIED]).map((f) => f.id), ["f-glmq"]));
  const item = (r: Row) => fact(r.id, { conceptId: r.conceptId, subject: r.subject, relation: ":", value: r.value, qualifier: r.qualifier, page: r.page, anchor: r.anchor });
  check("`coreFactsOf` (CORE block, core draft, stand-in): none, then the qualified one",
    coreFactsOf("Method", [item(GLM)]).length === 0 && eq(coreFactsOf("Method", [item(GLM_QUALIFIED)]).map((f) => f.id), ["f-glmq"]));
  check("`kernReady`: null for the name alone, „fact“ with the QUALIFIER (the hand-over then keeps the Kern)",
    kernReady({ id: "u-glm", kind: "Method" }, [GLM], [], AT) === null && kernReady({ id: "u-glm", kind: "Method" }, [GLM_QUALIFIED], [], AT) === "fact");
  // The builder reduce's core flag (and `recore`): a Method Kern's p4 expansion.
  const unit: BuildUnit = { id: "u-glm", key: "U1", name: "Generalisiertes lineares Modell", kind: "Method", kern: true, tier: "T1", emphasis: 1, lectureId: "L1", sourceId: "S1", pageFrom: 4, pageTo: 4, inCall: true };
  const reply = (key: string, qualifier: string): BuilderFactReply => ({ key, unit: "U1", facet: "definition", type: "definition", tier: "T2", subject: "GLM", relation: ":",
    value: "generalisiertes lineares Modell", qualifier, direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 4, anchor: "GLM: generalisiertes lineares Modell" });
  const build = (q: string) => reduceBuild({ facts: [reply("F1", q)], sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
    { mode: "units", units: [unit], pages: PAGES, names: nameLexicon(PAGES, []), existing: [], caps: factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 }) }).facts[0];
  const bare = build("-"), qualified = build(GLM_Q);
  check("`reduceBuild`: the name is no core and keeps its asked tier (T2); with the QUALIFIER core on T1",
    bare?.core === false && bare?.draft.tier === "T2" && qualified?.core === true && qualified?.draft.tier === "T1", [bare?.core, bare?.draft.tier, qualified?.core, qualified?.draft.tier]);
  // The settle's fixed places: a stored core flag of an older reduce never puts the name on top.
  const sf = (id: string, qualifier: string): SettleFact => ({ id, unitId: "u-glm", sourceId: "S1", page: 4, type: "definition", facet: "definition", tier: "T1", status: "verified",
    note: null, core: true, figure: false, figureCap: false, text: "GLM: generalisiertes lineares Modell", setId: null, slots: { subject: "GLM", relation: ":", value: "generalisiertes lineares Modell", keySlot: "subject", qualifier }, anchor: "GLM: generalisiertes lineares Modell" });
  const su: SettleUnit = { id: "u-glm", kind: "Method", kern: true, tier: "T1", emphasis: 1, lectureId: "L1", name: "Generalisiertes lineares Modell" };
  const caps = { ...factCapsOf(3), t2: 3, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2 };
  const s1 = settleTiers([sf("n", "")], [su], caps), s2 = settleTiers([sf("q", GLM_Q)], [su], caps);
  check("`placeFixed`: a stored core flag on the name puts nothing on top (it ranks as a plain fact); the qualified expansion is on top",
    s1.counts.core === 0 && s2.counts.core === 1 && s2.tiers.q === "T1", [s1.counts, s2.counts]);
}

/** `kernCoreReady` over rows the card commit selects (`concept-fact-store.ts › FACT_CARD_SELECT`, now with `qualifier`); without a
 *  source no page is read, so no database is touched. */
async function cardCommit() {
  const rows = (q: string) => [{ ...GLM, qualifier: q, sourceId: null }];
  const [bare, qualified] = await Promise.all([kernCoreReady("u1", "Method", rows("")), kernCoreReady("u1", "Method", rows(GLM_Q))]);
  check("`kernCoreReady` (the card commit's core row): not ready with the name alone, ready with the QUALIFIER (it is the sole core)",
    bare.ready === false && bare.sole === null && qualified.ready === true && qualified.sole === "f-glm", [bare, qualified]);
}

// §3 misnamed sets

function misnamed() {
  console.log("§3 — a set named like another unit and not like its own is no core set (`misnamedSet`)");
  const units = [{ id: "u-var", name: "Varianz" }, { id: "u-str", name: "Streuungsmaße" }, { id: "u-pt", name: "Parametrische Tests" }, { id: "u-t", name: "Tests" }];
  const member = (id: string, unit: string, setId: string, subject: string, value: string, pg: number) => row(id, unit, pg, subject, value, { setId, setPos: null });
  const onVar = [member("m1", "u-var", "s-var", "Varianz", "mittlere quadrierte Abweichung vom Mittelwert", 7), member("m2", "u-var", "s-var", "Standardabweichung", "Wurzel aus der Varianz", 7),
    member("m3", "u-var", "s-var", "Spannweite", "Maximum minus Minimum", 7)];
  const onStr = onVar.map((f) => ({ ...f, id: `${f.id}s`, conceptId: "u-str", setId: "s-str" }));
  const onPt = [member("t1", "u-pt", "s-pt", "t-Test", "vergleicht zwei Mittelwerte", 9), member("t2", "u-pt", "s-pt", "ANOVA", "vergleicht mehr als zwei Mittelwerte", 9),
    member("t3", "u-pt", "s-pt", "F-Test", "vergleicht zwei Varianzen", 9)];
  const sets = [{ id: "s-var", unitId: "u-var", name: "Streuungsmaße" }, { id: "s-str", unitId: "u-str", name: "Streuungsmaße" }, { id: "s-pt", unitId: "u-pt", name: "Tests" }];
  check("`misnamedSet`: „Streuungsmaße“ on „Varianz“ beside the unit „Streuungsmaße“ is; on its own unit not; „Tests“ on „Parametrische Tests“ beside „Tests“ not (a word of its own unit); no units or no name: never",
    misnamedSet(sets[0], units) && !misnamedSet(sets[1], units) && !misnamedSet(sets[2], units) && !misnamedSet(sets[0]) && !misnamedSet({ unitId: "u-var" }, units)
    && !misnamedSet({ unitId: "u-var", name: "4 Streuungsmaße" }, units));
  const parts = [{ id: "u-ha", name: "Hypothesenarten" }, { id: "u-h", name: "Hypothese" }, { id: "u-st", name: "Skalentypen" }, { id: "u-s", name: "Skala" }];
  check("[P9h6 review COR-5] a set named by a compound part of its own unit's name is its own: „Hypothesen“ on „Hypothesenarten“ beside „Hypothese“, „Skalen“ on „Skalentypen“ beside „Skala“ (one inflection); „Streuungsmaße“ on „Varianz“ still misnamed",
    !misnamedSet({ unitId: "u-ha", name: "Hypothesen" }, parts) && !misnamedSet({ unitId: "u-st", name: "Skalen" }, parts) && misnamedSet(sets[0], units)
    && misnamedSet({ unitId: "u-st", name: "Hypothese" }, parts));
  const ready = (unit: string, facts: Row[], u = units) => kernReady({ id: unit, kind: "Construct" }, facts.map((f) => ({ ...f, facet: "properties", type: "property" })), sets, AT, u);
  check("`kernReady`: the misnamed set readies nothing (before, without the units: „set“); the other unit's own set and the own-word set still „set“",
    ready("u-var", onVar) === null && kernReady({ id: "u-var", kind: "Construct" }, onVar.map((f) => ({ ...f, facet: "properties", type: "property" })), sets, AT) === "set"
    && ready("u-str", onStr) === "set" && ready("u-pt", onPt) === "set");
  const gaps = kernCoreGaps([{ id: "u-var", name: "Varianz", kind: "Construct", kern: true }, { id: "u-str", name: "Streuungsmaße", kind: "Construct", kern: false }],
    onVar.map((f) => ({ ...f, facet: "properties", type: "property" })), sets.map((s) => ({ ...s, tier: "T1" })), AT, () => true);
  check("`kernCoreGaps`: a T1 set misnamed so closes no gap", eq(gaps.map((g) => g.unitId), ["u-var"]), gaps);
  // [P9h6 review COR-8] The verify's Kern check (`concept-verify.ts › keepsAskableCore`) reads every unit for the set name, as c2 does.
  const drop = { ...row("f-vdef", "u-var", 7, "Varianz", "mittlere quadrierte Abweichung vom Mittelwert"), status: "anchored" };
  const vf: VerifyFact = { id: "f-vdef", unitId: "u-var", sourceId: "S1", page: 7, type: "definition", status: "anchored", risk: false, framed: false, core: true, text: drop.text,
    subject: "Varianz", relation: ":", value: "mittlere quadrierte Abweichung vom Mittelwert", qualifier: "", direction: "none", system: null, anchor: drop.anchor };
  const vsets = [{ id: "s-var", unitId: "u-var", tier: "T1", name: "Streuungsmaße" }];
  const repairsOn = (us: KernState["units"]) => reduceVerify({ tier: "pro", rerun: false, mode: "build", unitIds: ["u-var"], pages: [{ sourceId: "S1", page: 7 }], claims: [{ key: "C1", factId: "f-vdef" }] },
    [{ key: "C1", verdict: "PARTLY", quote: "„Varianz: mittlere quadrierte Abweichung“", missing: "vom Mittelwert fehlt", why: "-" }],
    { task: { key: "verify:settle:1", groupKey: "verify", priorityClass: 1, priority: 50 }, facts: new Map([["f-vdef", vf]]), pages: PAGES, names: nameLexicon(PAGES, []), retry: false,
      others: [], language: "german", kern: { units: us, facts: [drop, ...onVar.map((f) => ({ ...f, facet: "properties", type: "property" }))], sets: vsets, pageByKey: AT } }).repairUnitIds;
  const VAR_KERN = { id: "u-var", name: "Varianz", kind: "Construct" as const, kern: true };
  check("[P9h6 review COR-8] its only T1 set named like another unit keeps the Kern no core at the verify either: the dropped definition plans the repair; without that unit the set stands in (no repair)",
    eq(repairsOn([VAR_KERN, { id: "u-str", name: "Streuungsmaße", kind: "Construct", kern: false }]), ["u-var"]) && eq(repairsOn([VAR_KERN]), []),
    [repairsOn([VAR_KERN, { id: "u-str", name: "Streuungsmaße", kind: "Construct", kern: false }]), repairsOn([VAR_KERN])]);
  // The settle: a set-like Kern's set row on top only when the set is not misnamed.
  const sfm = (f: Row, unitId: string, setId: string): SettleFact => ({ id: f.id, unitId, sourceId: "S1", page: f.page, type: "property", facet: "properties", tier: "T2", status: "verified",
    note: null, core: false, figure: false, figureCap: false, text: f.text, setId, slots: { subject: f.subject, relation: ":", value: f.value, keySlot: "subject" }, anchor: f.anchor });
  const kernVar: SettleUnit = { id: "u-var", kind: "Construct", kern: true, tier: "T1", emphasis: 1, lectureId: "L1", name: "Varianz" };
  const other: SettleUnit = { id: "u-str", kind: "Construct", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", name: "Streuungsmaße" };
  const set = (id: string, unitId: string, name: string): SettleSet => ({ id, unitId, ordered: false, name, askable: true });
  const caps = { ...factCapsOf(6), t2: 6, t3PerPage: 6, perKernUnit: 6, perUnit: 4, figure: 2 };
  const withOther = settleTiers(onVar.map((f) => sfm(f, "u-var", "s-var")), [kernVar, other], caps, { sets: [set("s-var", "u-var", "Streuungsmaße")] });
  const alone = settleTiers(onVar.map((f) => sfm(f, "u-var", "s-var")), [kernVar], caps, { sets: [set("s-var", "u-var", "Streuungsmaße")] });
  check("`placeFixed`: the misnamed set is no set-like Kern's core (coreSets empty); without the unit „Streuungsmaße“ it is",
    withOther.coreSets.length === 0 && eq(alone.coreSets, ["s-var"]), [withOther.coreSets, alone.coreSets]);
}

// §6 the Kern bar

function measure() {
  console.log("§6 — the Kern bar prints a live core item asking only an acronym's name „on paper“");
  const pf = (r: Row): PreviewFact & { setId?: string | null } => ({ id: r.id, handle: r.id, unitId: r.conceptId, lectureId: "L1", sourceId: "S1", page: r.page, type: r.type, facet: r.facet,
    tier: "T1", status: "verified", text: r.text, anchor: r.anchor, anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false,
    teachable: true, verifiedBy: "flash", verifyQuote: null, note: null, setId: r.setId });
  const unit = (id: string, name: string): PreviewUnit => ({ id, handle: "K1", name, kind: "Method", kern: true, tier: "T1", rank: "A", pageFrom: 4, pageTo: 4, buildState: "built",
    lectureId: "L1", card: null, memory: 1 });
  const HEAD = row("f-h", "u-sk", 30, "Skalenniveaus", "4 Skalenniveaus");
  const run = { tasks: [], units: [unit("u-glm", "Generalisiertes lineares Modell"), unit("u-sk", "Skalenniveaus")], facts: [GLM, HEAD].map(pf), sets: [],
    memoryRows: [{ unitKind: "core", unitId: "u-glm", tier: "T1", conceptId: "u-glm" }, { unitKind: "core", unitId: "u-sk", tier: "T1", conceptId: "u-sk" }] } as unknown as PreviewRun;
  type Item = MeasureItems["items"][number];
  const core = (ref: string, text: string): Item => ({ id: `c-${ref}`, ref, status: "live", form: "core", family: "forward_cue", text: "– Definition? Ein Satz.", elements: [{ text, core: true }] });
  const [glm, sk] = kernBar(run, { items: [core("u-glm", GLM.text), core("u-sk", HEAD.text)] });
  check("the name's core item: MISSED, on paper (L1) with the names wording (`namesOnly`)",
    glm.live === false && glm.onPaper === "L1" && glm.namesOnly === true
    && kernBarLines([glm])[2] === "  MISSED „Generalisiertes lineares Modell“ · core row · NO live item beyond acronyms' names (on paper: L1) · core: –", kernBarLines([glm]));
  check("…a count heading's row and wording unchanged (no `namesOnly`)",
    sk.onPaper === "L2" && !("namesOnly" in sk) && kernBarLines([sk])[2] === "  MISSED „Skalenniveaus“ · core row · NO live item beyond count headings (on paper: L2) · core: –", kernBarLines([sk]));
  check("`paperKind`: „name“, „count“, null for a core element asking more; `countsOnly` its count case",
    paperKind([{ text: GLM.text, core: true }], [pf(GLM)]) === "name" && paperKind([{ text: HEAD.text, core: true }], [pf(HEAD)]) === "count"
    && paperKind([{ text: GLM.text, core: true }, { text: "GLM: verbindet den Prädiktor über eine Linkfunktion", core: true }], [pf(GLM)]) === null
    && paperKind([{ text: GLM.text, core: true }, { text: HEAD.text, core: true }], [pf(GLM), pf(HEAD)]) === "name"
    && countsOnly([{ text: HEAD.text, core: true }], [pf(HEAD)]) && !countsOnly([{ text: GLM.text, core: true }], [pf(GLM)]));
}

async function main() {
  nameRule();
  sides();
  await cardCommit();
  misnamed();
  measure();
  if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
  console.log("test-concept-kern-p9h6.ts: all checks passed");
}
void main();
