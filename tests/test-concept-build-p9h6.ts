// @suite conceptknowledge
// Konzept-Lernen P9h6 (part A, item 7 = run-13 S2), pure: Method's never-core ordered-SET `steps` facet in the reduce, the hand-over
// and the build prompts.
/**
 * Statistics only (root rule 12): Statistik I's p23 „Der Forschungsprozess“, the ten boxes of its transcript as run 13 read them
 * (ORCHESTRATOR-NOTES „Runs 12–13 judged; run 14 parked … → P9h6 part A now“, item 7; judge-run13 K13-2k, ACC13-1: a Method unit
 * without PRECISION goes to the construct family, whose Method line had no steps facet, so construct:0 filed every Forschungsprozess
 * facet EMPTY and E5 went unwritten; run 10's precision:0 filed the same ten steps under logic by chance). No database, no model call.
 *   §1 `concept-facts.ts › KIND_FACETS` Method: steps after logic, criteria still last; `› CORE_FACETS` unchanged; never core by
 *      `› isCoreFactOf` (TYPE step, sequence, or a definition filed under it); `› familyOf` sends Method to construct or precision.
 *   §2 `concept-build-reduce.ts › reduceBuild`: an ordered SET of ten steps under steps on run 13's non-Kern Method unit is kept,
 *      complete, no core; on a Method Kern no step is core (a lone one with content neither; a bare box name still drops no_content);
 *      `concept-build-repairs.ts › TYPE_FACETS` now files a Method unit's sequence under course (the precision block's Ablauf facet)
 *      under steps (before: `facet:course`); still: a step the builder filed under logic stays there (run 11's Anamnese shape), and
 *      the steps facet on a Construct or Definition unit drops.
 *   §3 `concept-kern-handover.ts › kernReady`: a Method Kern holding only that set is ready by it („set“); two steps are not.
 *   §4 the build prompts, DE and EN: the construct block's Method line, the precision block's other-kind line and `CONCEPT_BUILD`
 *      rule 14 list Method's facets = KIND_FACETS.Method in order (steps among them); the core lines name Method's two core facets only.
 */
// SECTIONS (grep "^// §"):
//   §1 the facet · §2 the reduce · §3 the hand-over · §4 the prompts
import { CORE_FACETS, KIND_FACETS, familyOf, isCoreFactOf } from "../src/lib/concepts/concept-facts";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type BuilderReply, type BuiltFact, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { kernReady, type ReadyFact } from "../src/lib/concepts/concept-kern-handover";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN } from "../src/lib/prompts/quiz-prompts";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "src-stat1";

// Statistik I p23 as run 13 read it: a picture page, its ten boxes in the transcript (the fork labels on lines of their own).
const P23: KnowledgePage = {
  sourceId: S, page: 23, title: "DER FORSCHUNGSPROZESS", tableText: "", figureHeavy: false, textless: true, words: 2, pictureBody: true,
  text: ["DER FORSCHUNGSPROZESS", "[aus Bild gelesen]", "Wundern, Raten, Fragen", "bei konfirmatorischer Forschung:", "Theorie",
    "bei konfirmatorischer Forschung:", "Forschungshypothese", "bei explorativer Forschung:", "Forschungsfrage", "Operationalisierung",
    "Durchführung der Studie und Messung", "Daten", "Datenanalyse", "Interpretation", "Implikation für die Theorie"].join("\n"),
};
// Statistik I p25 (text layer): a Construct and a Definition unit for the still-refused cases.
const P25: KnowledgePage = {
  sourceId: S, page: 25, title: "Variablen", tableText: "", figureHeavy: false, textless: false, words: 14,
  text: ["Variablen", "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen", "Merkmalsausprägung: Wert einer Variablen"].join("\n"),
};
const PAGES = [P23, P25];
const NAMES = nameLexicon(PAGES);
/** The ten boxes as run 10's precision:0 wrote them: SUBJECT the box, the fork's condition as QUALIFIER, ANCHOR the box's line(s). */
const BOXES: { subject: string; qualifier: string; anchor: string }[] = [
  { subject: "Wundern, Raten, Fragen", qualifier: "-", anchor: "Wundern, Raten, Fragen" },
  { subject: "Theorie", qualifier: "bei konfirmatorischer Forschung", anchor: "bei konfirmatorischer Forschung: Theorie" },
  { subject: "Forschungshypothese", qualifier: "bei konfirmatorischer Forschung", anchor: "bei konfirmatorischer Forschung: Forschungshypothese" },
  { subject: "Forschungsfrage", qualifier: "bei explorativer Forschung", anchor: "bei explorativer Forschung: Forschungsfrage" },
  ...["Operationalisierung", "Durchführung der Studie und Messung", "Daten", "Datenanalyse", "Interpretation", "Implikation für die Theorie"]
    .map((b) => ({ subject: b, qualifier: "-", anchor: b })),
];
const unit = (id: string, key: string, name: string, kind: BuildUnit["kind"], p: number, o: Partial<BuildUnit> = {}): BuildUnit =>
  ({ id, key, name, kind, kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: S, pageFrom: p, pageTo: p, inCall: true, ...o });
const ROOMY = factCapsOf(30, { ...CONCEPT_POLICY.facts, t2PerLecture: 30, perBuilderCall: 40, perUnit: 12, perKernUnit: 12 });
const ctx = (units: BuildUnit[]): Parameters<typeof reduceBuild>[1] => ({ mode: "units", units, pages: PAGES, names: NAMES, existing: [], caps: ROOMY });
const fr = (key: string, u: string, facet: string, type: string, subject: string, qualifier: string, anchor: string, p: number, o: Partial<BuilderFactReply> = {}): BuilderFactReply =>
  ({ key, unit: u, facet, type, tier: "-", subject, relation: "-", value: "-", qualifier, direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: p, anchor, ...o });
/** The ten boxes as ONE ordered SET of `u` under `facet`, TYPE `type`, POS 1–10 (`boxes`: a slice keeps its positions). */
const stepsReply = (u: string, facet: string, type: string, boxes = BOXES): BuilderReply => ({
  facts: boxes.map((b) => fr(`F${BOXES.indexOf(b) + 1}`, u, facet, type, b.subject, b.qualifier, b.anchor, 23, { set: "S1", pos: String(BOXES.indexOf(b) + 1) })),
  sets: [{ key: "S1", unit: u, name: "Der Forschungsprozess", ordered: "ja", tier: "-", size: String(boxes.length) }],
  contrasts: [], procs: [], statuses: [], newUnits: [],
});
const view = (f: BuiltFact) => [f.status, f.draft.facet, f.core, f.draft.setKey, f.draft.pos];

// §1 the facet
console.log("item 7 (run-13 S2): Method has a never-core steps facet after logic");
{
  const m = KIND_FACETS.Method;
  check("KIND_FACETS.Method = definition, purpose, logic, steps, strengths, threats, example, criteria (steps right after logic, criteria last)",
    eq(m, ["definition", "purpose", "logic", "steps", "strengths", "threats", "example", "criteria"]) && m.indexOf("steps") === m.indexOf("logic") + 1 && m[m.length - 1] === "criteria", m);
  check("CORE_FACETS unchanged (Method definition and purpose; every KIND as before)",
    eq(CORE_FACETS, { Study: ["design", "result"], Theory: ["claim"], Construct: ["definition"], Method: ["definition", "purpose"], Procedure: ["when", "formula"], Clinical: ["definition", "criteria"], Structure: ["function"], Definition: ["definition"] }));
  check("isCoreFactOf('Method', steps) is false for TYPE step, sequence, and even a definition filed under steps; Method's definition stays core",
    !isCoreFactOf("Method", { facet: "steps", type: "step", setMember: false }) && !isCoreFactOf("Method", { facet: "steps", type: "sequence", setMember: false })
    && !isCoreFactOf("Method", { facet: "steps", type: "definition", setMember: false }) && isCoreFactOf("Method", { facet: "definition", type: "definition", setMember: false }));
  check("familyOf: a Method unit goes to construct without PRECISION and to precision with it — the two blocks whose Method lines list steps",
    familyOf("Method", false) === "construct" && familyOf("Method", true) === "precision");
}

// §2 the reduce
console.log("reduceBuild: an ordered SET of ten steps under steps is kept on a Method unit, never core; other kinds still refuse the facet");
{
  // Run 13: Forschungsprozess is a Method unit, T2, no Kern, no PRECISION → construct:0.
  const meth = unit("u-proc", "U3", "Forschungsprozess", "Method", 23);
  const r = reduceBuild(stepsReply("U3", "steps", "step"), ctx([meth]));
  const set = r.sets[0];
  check("run 13's shape: all ten steps kept under steps (anchored, from the transcript), set members at POS 1–10, none core",
    r.facts.length === 10 && r.facts.every((f, i) => eq(view(f), ["anchored", "steps", false, "S1", i + 1]) && f.anchorKind === "image"),
    r.facts.map((f) => [...view(f), f.note]));
  check("…the set: ordered, SIZE 10, complete, all ten members, named as printed; no POS or order warning, nothing rejected",
    set?.ordered === true && set.size === 10 && set.status === "complete" && eq(set.memberKeys, BOXES.map((_, i) => `F${i + 1}`))
    && set.name === "Der Forschungsprozess" && !r.warnings.some((w) => /POS|stands above/.test(w)) && !r.rejected.length, { set, warnings: r.warnings, rejected: r.rejected });

  // Run 10: the same unit as a Method Kern (T1): its steps are never core — set members or a lone step.
  const kern = unit("u-proc", "U3", "Forschungsprozess", "Method", 23, { kern: true, tier: "T1" });
  const k = reduceBuild(stepsReply("U3", "steps", "step"), ctx([kern]));
  check("on a Method Kern: the ten steps kept, set complete, no core flag on any of them",
    k.facts.length === 10 && k.facts.every((f) => f.status === "anchored" && f.draft.facet === "steps" && !f.core) && k.sets[0]?.status === "complete",
    k.facts.map((f) => [...view(f), f.note]));
  const lone = reduceBuild({
    facts: [fr("F1", "U3", "steps", "step", "Theorie", "bei konfirmatorischer Forschung", "bei konfirmatorischer Forschung: Theorie", 23),
      fr("F2", "U3", "steps", "step", "Operationalisierung", "-", "Operationalisierung", 23)],
    sets: [], contrasts: [], procs: [], statuses: [], newUnits: [],
  }, ctx([kern]));
  check("…a lone step with content under steps on the Kern (no set): kept, not core (before: facet:steps); still: a bare box name without content drops no_content",
    eq(view(lone.facts[0]), ["anchored", "steps", false, null, null]) && lone.facts[1].status === "dropped" && lone.facts[1].note === "no_content",
    lone.facts.map((f) => [...view(f), f.note]));

  // TYPE_FACETS (`concept-build-repairs.ts`, unchanged) reaches the new facet: sequence → steps, pathway, procedure, course; step → steps, procedure.
  const course = reduceBuild(stepsReply("U3", "course", "sequence"), ctx([meth]));
  check("a Method unit's sequence filed under course (the precision block's „Ablauf … unter course“) now lands under steps, the set complete (before: facet:course, all dropped)",
    course.facts.every((f) => f.status === "anchored" && f.draft.facet === "steps") && course.sets[0]?.status === "complete", course.facts.map((f) => [f.draft.facet, f.status, f.note]));
  const proc = reduceBuild(stepsReply("U3", "procedure", "step"), ctx([meth]));
  check("…a step filed under procedure (a Study/Procedure facet) too", proc.facts.every((f) => f.status === "anchored" && f.draft.facet === "steps"), proc.facts.map((f) => [f.draft.facet, f.note]));
  const logic = reduceBuild(stepsReply("U3", "logic", "step"), ctx([meth]));
  check("still: a step the builder filed under logic (a Method facet) stays under logic — run 11's Anamnese shape; no repair moves an own-kind facet",
    logic.facts.every((f) => f.status === "anchored" && f.draft.facet === "logic") && logic.sets[0]?.status === "complete", logic.facts.map((f) => [f.draft.facet, f.note]));

  // Still refused: the facet on a kind that has none for a step.
  const cons = unit("u-var", "U4", "Variable", "Construct", 25), def = unit("u-mag", "U5", "Merkmalsausprägung", "Definition", 25);
  const off = reduceBuild({
    facts: [fr("F1", "U4", "steps", "step", "Variable", "-", "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen", 25),
      fr("F2", "U5", "steps", "sequence", "Merkmalsausprägung", "-", "Merkmalsausprägung: Wert einer Variablen", 25)],
    sets: [], contrasts: [], procs: [], statuses: [], newUnits: [],
  }, ctx([cons, def]));
  check("still refused: the steps facet on a Construct (TYPE step) or a Definition unit (TYPE sequence) drops facet:steps",
    off.facts.every((f) => f.status === "dropped" && f.note === "facet:steps"), off.facts.map((f) => [f.status, f.note]));
  const consSteps = reduceBuild(stepsReply("U4", "steps", "step", BOXES.slice(0, 3)), ctx([{ ...cons, pageFrom: 23, pageTo: 25 }]));
  check("…so an ordered set under steps on a Construct unit keeps no member (each dropped facet:steps, the set dropped)",
    consSteps.facts.every((f) => f.status === "dropped" && f.note === "facet:steps") && consSteps.sets[0]?.status === "dropped", consSteps.facts.map((f) => f.note));
}

// §3 the hand-over
console.log("kernReady: a Method Kern holding only its ten-step set is ready by the set");
{
  const kern = unit("u-proc", "U3", "Forschungsprozess", "Method", 23, { kern: true, tier: "T1" });
  const pages = new Map(PAGES.map((p) => [`${p.sourceId}|${p.page}`, { text: p.text, title: p.title }]));
  /** The reduced facts as the stores keep them (`team-code-roles.ts › FACT_SELECT`: setId, setPos). */
  const ready = (fs: readonly BuiltFact[]): ReadyFact[] => fs.map((f) => ({
    conceptId: kern.id, status: f.status, muted: false, facet: f.draft.facet, type: f.draft.type, setId: f.draft.setKey ? "set-proc" : null,
    subject: f.draft.subject, value: f.draft.value, relation: f.draft.relation, anchor: f.draft.anchor, sourceId: f.sourceId, page: f.page,
    keySlot: f.draft.keySlot, anchorKind: f.anchorKind, setPos: f.draft.pos,
  }));
  const sets = [{ id: "set-proc", unitId: kern.id, ordered: true }];
  const all = reduceBuild(stepsReply("U3", "steps", "step"), ctx([kern])).facts;
  const two = reduceBuild(stepsReply("U3", "steps", "step", BOXES.slice(0, 2)), ctx([kern])).facts;
  check("the Kern with only the ten steps under steps: kernReady „set“ (≥ 3 named members of an ordered set, call 4)",
    kernReady({ id: kern.id, kind: "Method" }, ready(all), sets, pages) === "set", ready(all).map((f) => [f.facet, f.setPos, f.status]));
  check("…two steps are no core set (null): the Kern is handed over as before", two.length === 2 && kernReady({ id: kern.id, kind: "Method" }, ready(two), sets, pages) === null);
}

// §4 the prompts
console.log("the build prompts, DE and EN: Method's facets = KIND_FACETS.Method in the construct block, the precision block and rule 14");
{
  const listOf = (text: string, re: RegExp) => (re.exec(text)?.[1] ?? "").split(", ").filter(Boolean);
  for (const [lang, prompts] of [["de", QUIZ_PROMPTS_DE], ["en", QUIZ_PROMPTS_EN]] as const) {
    const P = prompts as Record<string, string>;
    const methodLine = /\nMethod:\n(- [^\n]*)/.exec(P.concept_build_construct)?.[1] ?? "";
    const constructFacets = methodLine.split(" · ").map((seg) => /^(?:- )?([a-z_]+)(?= \(|:)/.exec(seg)?.[1] ?? "?");
    check(`${lang}: the construct block's Method line lists KIND_FACETS.Method in order, steps (step) between logic and strengths, criteria (criterion) as it was`,
      eq(constructFacets, KIND_FACETS.Method) && /· steps \(step\): [^·]*SET[^·]* · strengths \(property\)/.test(methodLine) && /· criteria \(criterion\):/.test(methodLine), constructFacets);
    const other = listOf(P.concept_build_precision, /Method — ([a-z_]+(?:, [a-z_]+)*)/);
    check(`${lang}: the precision block's other-kind line lists KIND_FACETS.Method in order`, eq(other, KIND_FACETS.Method), other);
    const rule14 = /\n14\. [^\n]*/.exec(P.concept_build)?.[0] ?? "";
    const table = listOf(rule14, /Method — ([a-z_]+(?:, [a-z_]+)*)/);
    check(`${lang}: CONCEPT_BUILD rule 14 lists KIND_FACETS.Method in order`, eq(table, KIND_FACETS.Method), table);
    const coreLines = [P.concept_build_construct, P.concept_build_precision].map((t) => /\n(?:KERNFACETTEN|CORE FACETS):([^\n]*)/.exec(t)?.[1] ?? "");
    check(`${lang}: the core lines still name Method's definition and purpose only (steps never core)`,
      coreLines.every((l) => (lang === "de" ? /Method definition und purpose ·/ : /Method definition and purpose ·/).test(l) && !/\bsteps\b/.test(l)), coreLines);
  }
}

if (failures) {
  console.error(`\n${failures} P9h6 build check(s) failed.`);
  process.exit(1);
}
console.log("\nAll P9h6 build checks passed.");
