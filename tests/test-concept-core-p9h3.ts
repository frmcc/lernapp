// @suite conceptknowstore
// Konzept-Lernen team engine — the Kern core after run 8 (P9h3, R4), knowledge side: repairs, remarks, participles; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the eighth run (2026-10-03) → P9h3 after
 * P9h2, then run 9 (BINDING)“, R4; „Real-run findings — eighth live run“, Should 1). Run 8's AB0 Kern kept its p19 rule (a
 * „werden … <participle>“ passive) as an askable core, yet p18's importance remark (reader:0's EMPHASIS line) was a second
 * core claim: verify:settle:3 dropped it PARTLY while SUPPORTING the rule, and the drop bought a 2-call Kern repair whose
 * rewrite then stood in the core items as a trivia element.
 *   §1 (a) `concept-verify.ts › reduceVerify`: a dropped core fact earns its unit's repair only while the Kern then keeps no
 *      askable core (`kernCoreGaps` over its verified facts, a T1 set row standing in; a Theory onset and a remark never
 *      count); without the upload state (`VerifyContext.kern`) every drop earns it, as before. [P9h3 review COR-2] A fact
 *      still anchored keeps nothing — two calls in either order: the drop's repair is planned at once, never lost to a later
 *      drop; [review RR-3] a T1 set row stands in through members no core cue asks (a Theory Kern's onset claims).
 *   §2 (b) `concept-fact-content.ts › importanceRemark`: a fact that only rates its SUBJECT's weight is no core claim; the
 *      builder reduce's core flag (`concept-build-reduce.ts › reduceBuild`) leaves it its asked tier and asks no repair for it,
 *      and the stored readers agree (`team-code-roles.ts › isCoreFact`, `concept-fact-rows.ts › hasCoreToAsk`, the CORE block's
 *      `team-items-reads.ts › coreFactsOf`).
 *   §3 (c) `concept-fact-copula.ts › copulaParticiple`: the participle a passive's VALUE carries the verb in.
 * Every case has its unchanged counterpart. Test content: statistics (root rule 12), the shapes run 8's AB0 Kern's.
 */
// SECTIONS (grep "^// §"):
//   §1 a dropped core fact and its repair · §2 an importance remark is no core claim · §3 a passive's participle

import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { renderFact } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type BuilderReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { reduceVerify, type KernState, type VerifierTaskInput, type VerifyFact } from "../src/lib/concepts/concept-verify";
import { importanceRemark } from "../src/lib/concepts/concept-fact-content";
import { copulaParticiple } from "../src/lib/concepts/concept-fact-copula";
import type { KernFact } from "../src/lib/concepts/concept-kern-repair";
import { hasCoreToAsk, soleCoreFactOf } from "../src/lib/concepts/concept-fact-rows";
import { isCoreFact } from "../src/lib/team/team-code-roles";
import { coreFactsOf } from "../src/lib/quiz/team-items-reads";
import { fact } from "./team-items-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Page 15 of a test-theory lecture: a remark line, the rule (a passive whose participle ends the line), an onset line; page 16 a
 *  list of scale levels a Construct Kern recalls by name. */
const page = (n: number, title: string, text: string): KnowledgePage => ({ sourceId: "S1", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length });
const P15 = page(15, "Klassische Testtheorie", "Reliabilität und Validität sind am wichtigsten\nMesswerte werden nur als Summe aus wahrem Wert und Messfehler gebildet\nLernzuwachs beginnt nach drei Wochen Übung");
const P16 = page(16, "Skalenniveaus", "Skalenniveau ist die Messgenauigkeit einer Variable\nNominalskala: Kategorien ohne Rangordnung\nOrdinalskala: Rangordnung ohne gleiche Abstände");
const PAGES = [P15, P16];
const NAMES = nameLexicon(PAGES, []);
const KTT = "Klassische Testtheorie";

// §1 a dropped core fact and its repair

type Line = { id: string; subject: string; relation: string; value: string; unit?: string; page?: number; facet?: string; type?: string; setId?: string | null; status?: string };
const REMARK: Line = { id: "f-rem", subject: "Reliabilität und Validität", relation: "sind", value: "am wichtigsten" };
const RULE: Line = { id: "f-rule", subject: "Messwerte", relation: "werden", value: "nur als Summe aus wahrem Wert und Messfehler gebildet" };
const ONSET: Line = { id: "f-onset", subject: "Lernzuwachs", relation: "beginnt", value: "nach drei Wochen Übung" };
const anchorOf = (l: Line) => `${l.subject} ${l.relation} ${l.value}`;
/** A claimed fact as the verifier reducer reads it (`team-code-roles.ts › toVerifyFact`): `core` as HEAD's rule flags it. */
const vf = (l: Line): VerifyFact => {
  const f = { id: l.id, unitId: l.unit ?? "k-ktt", sourceId: "S1", page: l.page ?? 15, type: "property" as const, status: "anchored" as const, risk: false, framed: false, core: true,
    subject: l.subject, relation: l.relation, value: l.value, qualifier: "", direction: "none" as const, system: null, anchor: anchorOf(l) };
  return { ...f, text: renderFact(f) };
};
/** A stored fact as the Kern check reads it (`team-code-roles.ts › FactRow`). */
const kf = (l: Line): KernFact => ({ id: l.id, conceptId: l.unit ?? "k-ktt", status: l.status ?? "anchored", muted: false, facet: l.facet ?? "claim", type: l.type ?? "property",
  setId: l.setId ?? null, subject: l.subject, relation: l.relation, value: l.value, anchor: anchorOf(l), sourceId: "S1", page: l.page ?? 15, anchorKind: "text" });
const UNITS = [{ id: "k-ktt", name: KTT, kind: "Theory" as const, kern: true }, { id: "k-sk", name: "Skalenniveaus", kind: "Construct" as const, kern: true }];
const kern = (facts: Line[], sets: KernState["sets"] = []): KernState =>
  ({ units: UNITS, facts: facts.map(kf), sets, pageByKey: new Map(PAGES.map((p) => [`S1|${p.page}`, { text: p.text, title: p.title }])) });
const verdict = (key: string, v: string, quote = "-") => ({ key, verdict: v, quote, missing: v === "SUPPORTED" ? "-" : "Validität fehlt", why: "-" });
/** One verify call over `claimed` with `verdicts` (C1, C2, … in order); its repairs and Kern warnings. `repaired`: units with a
 *  repair planned before (`VerifyContext.repairedUnitIds`); a set member is never core (`team-code-roles.ts › isCoreFact`). */
function verify(claimed: Line[], verdicts: { key: string; verdict: string; quote: string; missing: string; why: string }[], state?: KernState, repaired: string[] = []) {
  const input: VerifierTaskInput = { tier: "pro", rerun: false, mode: "build", unitIds: ["k-ktt"], pages: [{ sourceId: "S1", page: 15 }], claims: claimed.map((l, i) => ({ key: `C${i + 1}`, factId: l.id })) };
  const r = reduceVerify(input, verdicts, {
    task: { key: "verify:settle:3", groupKey: "verify", priorityClass: 1, priority: 50 }, facts: new Map(claimed.map((l) => [l.id, { ...vf(l), core: !l.setId }])), pages: PAGES,
    names: NAMES, retry: false, others: [], language: "german", repairedUnitIds: new Set(repaired), ...(state ? { kern: state } : {}),
  });
  return { repairs: r.repairUnitIds, warnings: r.warnings.filter((w) => w.startsWith("Kern")), statuses: r.facts.map((f) => `${f.factId}:${f.status}`) };
}

function repairs() {
  console.log("P9h3 §1 — R4a: a dropped core fact earns the repair only while its Kern keeps no askable core");
  const run8 = [verdict("C1", "PARTLY", "„Reliabilität und Validität sind am wichtigsten“"), verdict("C2", "SUPPORTED", `„${anchorOf(RULE)}“`)];
  const now = verify([REMARK, RULE], run8, kern([REMARK, RULE, ONSET])), before = verify([REMARK, RULE], run8);
  check("run 8's call: the remark dropped PARTLY while the rule is SUPPORTED in the same reply — no repair, a warning names the Kern (before: one repair, 2 calls)",
    eq(now.repairs, []) && eq(now.warnings, [`Kern „${KTT}“ keeps an askable core — no repair build for its dropped core fact`])
    && eq(now.statuses, ["f-rem:dropped", "f-rule:verified"]) && eq(before.repairs, ["k-ktt"]), [now, before]);
  const both = verify([REMARK, RULE], [run8[0], verdict("C2", "UNSUPPORTED")], kern([REMARK, RULE, ONSET]));
  check("…both dropped: the Kern keeps no askable core — the onset claim beside them never counts (a Theory Kern's timing) — one repair, no warning",
    eq(both.repairs, ["k-ktt"]) && !both.warnings.length, both);
  const alone = (status: string) => verify([REMARK], [run8[0]], kern([REMARK, { ...RULE, status }])).repairs;
  check("…a rule this call did not judge counts once verified; still anchored it counts nothing [review COR-2: it may drop in a later call, or stay unverified when its call fails — the repair is planned now]; dropped or waiting for his tap, never",
    eq(alone("verified"), []) && eq(alone("anchored"), ["k-ktt"]) && eq(alone("dropped"), ["k-ktt"]) && eq(alone("figure_pending"), ["k-ktt"]));
  const other: Line = { ...REMARK, id: "f-rem2", subject: "Objektivität", relation: "ist", value: "entscheidend" };
  check("…another importance remark kept beside the drop is no askable core: one repair",
    eq(verify([REMARK, other], [run8[0], verdict("C2", "SUPPORTED", "„Objektivität ist entscheidend“")], kern([REMARK, other])).repairs, ["k-ktt"]));
  const def: Line = { id: "f-sk", unit: "k-sk", page: 16, facet: "definition", type: "definition", subject: "Skalenniveau", relation: "ist", value: "die Messgenauigkeit einer Variable" };
  const nom: Line = { id: "f-nom", unit: "k-sk", page: 16, facet: "definition", type: "classification", setId: "S-sk", subject: "Nominalskala", relation: ":", value: "Kategorien ohne Rangordnung" };
  const ord: Line = { ...nom, id: "f-ord", subject: "Ordinalskala", value: "Rangordnung ohne gleiche Abstände" };
  const T1: KernState["sets"] = [{ id: "S-sk", unitId: "k-sk", tier: "T1" }], dropDef = [verdict("C1", "PARTLY", "„Skalenniveau ist die Messgenauigkeit“")];
  const sk = (sets: KernState["sets"], status = "verified") => verify([def], dropDef, kern([def, { ...nom, status }, { ...ord, status }], sets)).repairs;
  check("…a Construct Kern whose verified list of scale levels he recalls by name sits on T1 keeps its core in that set row: no repair; on T2 it has none",
    eq(sk(T1), []) && eq(sk([{ id: "S-sk", unitId: "k-sk", tier: "T2" }]), ["k-sk"]));
  // [P9h3 review COR-2] The review's two calls: A drops the definition while the members sit anchored in another batch, B then
  // drops both members (no core facts: they add no repair). As built, A planned none and the Kern ended without a core.
  const a = verify([def], dropDef, kern([def, nom, ord], T1));
  const b = verify([nom, ord], [verdict("C1", "UNSUPPORTED"), verdict("C2", "UNSUPPORTED")], kern([{ ...def, status: "dropped" }, nom, ord], T1), a.repairs);
  check("[review COR-2] call A, the members still anchored: the repair at once; call B drops them and plans no second — one repair over both calls",
    eq(a.repairs, ["k-sk"]) && !a.warnings.length && eq(b.repairs, []) && eq(b.statuses, ["f-nom:dropped", "f-ord:dropped"]), [a, b]);
  const early = verify([nom, ord], [verdict("C1", "SUPPORTED", `„${nom.subject}: ${nom.value}“`), verdict("C2", "SUPPORTED", `„${ord.subject}: ${ord.value}“`)], kern([def, nom, ord], T1));
  const late = verify([def], dropDef, kern([def, { ...nom, status: "verified" }, { ...ord, status: "verified" }], T1));
  check("…the other order: B verifies the members first, then A's drop keeps the set row's core — no repair, the Kern named",
    eq(early.statuses, ["f-nom:verified", "f-ord:verified"]) && eq(late.repairs, []) && eq(late.warnings, ["Kern „Skalenniveaus“ keeps an askable core — no repair build for its dropped core fact"]), [early, late]);
  // [P9h3 review RR-3] A Theory Kern's T1 list of onset claims stands in through its members, which no core cue asks.
  const ON2: Line = { ...ONSET, id: "f-on2", subject: "Ermüdung", value: "nach zwei Stunden Übung" };
  const onsets = (status: string, tier = "T1") => verify([RULE], [verdict("C1", "UNSUPPORTED")],
    kern([RULE, { ...ONSET, setId: "S-on", status }, { ...ON2, setId: "S-on", status }], [{ id: "S-on", unitId: "k-ktt", tier }])).repairs;
  check("[review RR-3] a Theory Kern's dropped rule beside its verified T1 list of onset claims: no repair (the set row is its core); members anchored or the list on T2: the repair",
    eq(onsets("verified"), []) && eq(onsets("anchored"), ["k-ktt"]) && eq(onsets("verified", "T2"), ["k-ktt"]), [onsets("verified"), onsets("anchored"), onsets("verified", "T2")]);
  check("…a unit that had its repair gets none either way (unchanged)",
    eq(reduceVerify({ tier: "pro", rerun: false, mode: "build", unitIds: ["k-ktt"], pages: [], claims: [{ key: "C1", factId: "f-rem" }] }, [run8[0]], {
      task: { key: "v", groupKey: null, priorityClass: 1, priority: 1 }, facts: new Map([["f-rem", vf(REMARK)]]), pages: PAGES, names: NAMES, retry: false, others: [], language: "german",
      repairedUnitIds: new Set(["k-ktt"]), kern: kern([REMARK]) }).repairUnitIds, []));
}

// §2 an importance remark is no core claim

const bu: BuildUnit = { id: "k-ktt", key: "U1", name: KTT, kind: "Theory", kern: true, tier: "T1", emphasis: 1, lectureId: "L1", sourceId: "S1", pageFrom: 15, pageTo: 15, inCall: true };
const fr = (key: string, l: Line, o: Partial<BuilderFactReply> = {}): BuilderFactReply => ({ key, unit: "U1", facet: "claim", type: "property", tier: "T2", subject: l.subject,
  relation: l.relation, value: l.value, qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 15, anchor: anchorOf(l), ...o });
const build = (facts: BuilderFactReply[], sets: BuilderReply["sets"] = []) => reduceBuild({ facts, sets, contrasts: [], procs: [], statuses: [], newUnits: [] },
  { mode: "units", units: [bu], pages: PAGES, names: NAMES, existing: [], caps: factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 }) });

function remarks() {
  console.log("P9h3 §2 — R4b: a remark that only rates its SUBJECT's weight is no core claim");
  check("`importanceRemark`: run 8's p18 shape (as written and as repaired), „ist entscheidend“, „spielt eine zentrale Rolle“, „gilt als wichtig“, “is crucial”",
    importanceRemark(REMARK) && importanceRemark({ relation: "ist", value: "am wichtigsten" }) && importanceRemark({ relation: "ist", value: "entscheidend" })
    && importanceRemark({ relation: "spielt", value: "eine zentrale Rolle" }) && importanceRemark({ relation: "gilt als", value: "besonders wichtig" }) && importanceRemark({ relation: "is", value: "crucial" }));
  check("…never a rating that names its object, a claim with content, a frequency, „signifikant“, a definition or an empty VALUE",
    !importanceRemark({ relation: ":", value: "wichtige Rolle bei der Schätzung der Reliabilität" }) && !importanceRemark(RULE) && !importanceRemark({ relation: "ist", value: "am häufigsten" })
    && !importanceRemark({ relation: "ist", value: "signifikant" }) && !importanceRemark({ relation: "ist", value: "Bedeutung", type: "definition" }) && !importanceRemark({ relation: "ist", value: "-" }));
  const r = build([fr("F1", REMARK), fr("F2", RULE)]), f = (k: string) => r.facts.find((x) => x.key === k);
  check("the builder reduce: the remark under the Theory Kern's claim facet is no core fact and keeps its asked tier (before: core, forced to T1); the rule beside it is core on T1",
    f("F1")?.core === false && f("F1")?.draft.tier === "T2" && f("F1")?.status === "anchored" && f("F2")?.core === true && f("F2")?.draft.tier === "T1", r.facts.map((x) => [x.key, x.core, x.draft.tier, x.status, x.note]));
  const nowhere = (l: Line) => ({ anchor: `${l.subject} ${l.value} steht nicht auf der Folie` });
  const lost = build([fr("F1", REMARK, nowhere(REMARK)), fr("F2", RULE)]), lostCore = build([fr("F1", REMARK), fr("F2", RULE, nowhere(RULE))]);
  const alone = build([fr("F1", REMARK, { set: "S1" }), fr("F2", RULE)], [{ key: "S1", unit: "U1", name: "Gütekriterien", ordered: "nein", tier: "T1", size: "2" }]);
  check("…nor once its one-member set is released (`recore`, which makes a released claim core)", alone.facts.find((x) => x.key === "F1")?.core === false
    && alone.facts.find((x) => x.key === "F1")?.draft.setKey === null, alone.facts.map((x) => [x.key, x.core, x.draft.setKey]));
  check("…a remark failing the checks asks no repair; a core claim failing them still does (unchanged)",
    lost.facts.find((x) => x.key === "F1")?.status === "dropped" && !lost.repairUnits.length && eq(lostCore.repairUnits.map((x) => x.unitId), ["k-ktt"]), [lost.repairUnits, lostCore.repairUnits]);
  const row = (l: Line) => ({ id: l.id, facet: "claim", type: "property", setId: null, subject: l.subject, relation: l.relation, value: l.value, anchor: anchorOf(l),
    anchorKind: "text", sourceId: "S1", page: 15 });
  const at = new Map([["S1|15", P15]]), theory = { kern: true, kind: "Theory" as const };
  check("the stored readers agree: the remark is no core fact (`isCoreFact`), a Kern with it alone has no core to ask (`hasCoreToAsk`: P9g's gap repair, never a core row no cue asks); beside it the rule is the sole core",
    !isCoreFact(theory, row(REMARK), P15) && isCoreFact(theory, row(RULE), P15) && !hasCoreToAsk("Theory", [row(REMARK)], at) && hasCoreToAsk("Theory", [row(REMARK), row(RULE)], at)
    && soleCoreFactOf("Theory", [row(REMARK), row(RULE)], at) === "f-rule");
  const item = (l: Line) => fact(l.id, { conceptId: "k-ktt", type: "property", facet: "claim", subject: l.subject, relation: l.relation, value: l.value, page: 15, anchor: anchorOf(l) });
  check("…and the CORE block's facts (`coreFactsOf`): the rule, never the remark", eq(coreFactsOf("Theory", [item(REMARK), item(RULE)]).map((f) => f.id), ["f-rule"]));
}

// §3 a passive's participle

function participles() {
  console.log("P9h3 §3 — R4c: the participle a passive's VALUE carries the verb in");
  check("`copulaParticiple`: „werden“ + a VALUE ending in its participle (run 8's p19 shape) → the participle as printed; „wird … ausgelöst“; English “are” + its first word",
    copulaParticiple(RULE.relation, RULE.value) === "gebildet" && copulaParticiple("wird", "durch zu kleine Stichproben ausgelöst") === "ausgelöst"
    && copulaParticiple("are", "formed only from the true score and the error") === "formed");
  check("…none when the RELATION holds more than „werden“ (run 7's „werden gebildet“), for „sind“ (an adjective: „sind unkorreliert“), a VALUE of the participle alone (the answer), an „un-“ word or two coordinated predicates",
    copulaParticiple("werden gebildet", "nur als Summe aus wahrem Wert und Messfehler") === null && copulaParticiple("sind", "unsystematisch und unkorreliert") === null
    && copulaParticiple("werden", "gebildet") === null && copulaParticiple("werden", "als Fehler unkorreliert") === null && copulaParticiple("werden", "im Modell gebildet und geprüft") === null
    && copulaParticiple("werden", "aus der Varianz der Messwerte") === null && copulaParticiple("sind", "an der Schätzung der Varianz beteiligt") === null
    && copulaParticiple("werden häufig", "aus Stichproben geschätzt") === null);
}

repairs();
remarks();
participles();
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log("test-concept-core-p9h3.ts: all checks passed");
