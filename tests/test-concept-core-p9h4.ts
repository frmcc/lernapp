// @suite conceptknowstore
// Konzept-Lernen team engine — a count heading is never a Kern's core (P9h4, SYS-2): the predicate, every core side, the order after it.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the ninth run (2026-10-03) → P9h4 after P9i2,
 * then runs 10–11 on its commit (BINDING)“, item 2; „Real-run findings — ninth live run“, SYS-2). Run 9's AB0 Kern took the label over
 * a table, a definition whose VALUE was only a count and a plural noun, as its sole core fact; its live core item asked nothing but
 * the count (trivia, strict: on paper). Runs 10–11's decks print the same shape (Statistik I p27/p28 „Zwei Möglichkeiten der …“).
 *   §1 `concept-fact-headings.ts › countOf`, `› countsBy`, `› countHeading` and `concept-fact-content.ts › noCoreClaim`: the count
 *      headings of Statistik I p26–p28 and the decision's pins are headings; a quantity with a unit, a bound before the count, a
 *      bracketed member list, more after a colon or comma, a verb or a number in the tail, a term counting by its own number and any
 *      facet but definition or claim stay claims; a weight remark is still none (`importanceRemark`, unchanged).
 *   §2 every core side reads the one rule: `concept-item-core-cues.ts › coreAskable`, `src/lib/team/team-code-roles.ts › isCoreFact`,
 *      `concept-fact-rows.ts › hasCoreToAsk` / `› soleCoreFactOf` (so `team-items-reads.ts › soleCoreOf`) and `team-items-reads.ts ›
 *      coreFactsOf` — the Mirrors row `isCoreFact ↔ hasCoreToAsk ↔ soleCoreOf` (`src/lib/AGENTS.md`); a real definition beside a
 *      heading is the sole core, a numeric definition with a unit stays one; [integrator] the builder reduce's core flag
 *      (`concept-build-reduce.ts › reduceBuild`, `recore`) too: no T1 forcing, no repair for a heading.
 *   §3 then the existing order acts, no new route: the hand-over at the settle (`concept-kern-handover.ts › kernReady`,
 *      `› kernHandover`), else P9g's gap repair (`concept-kern-repair.ts › kernCoreGaps`, `› kernRepairPlan`), and the verifier's
 *      repair check (`concept-verify.ts › reduceVerify`: a heading keeps no askable core); a set row that stands in keeps the Kern.
 *   §4 the measure (`scripts/concept-team-accounting.ts › kernBar`, measure only): a live core item asking only count headings is
 *      MISSED „on paper“; one asking more meets the bar.
 * Test content: statistics (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 the predicate · §2 every core side · §3 the order after it · §4 the Kern bar

import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { renderFact, type CardKind } from "../src/lib/concepts/concept-facts";
import { countHeading, countOf, countsBy, countsOnly } from "../src/lib/concepts/concept-fact-headings";
import { importanceRemark, noCoreClaim } from "../src/lib/concepts/concept-fact-content";
import { coreAskable } from "../src/lib/concepts/concept-item-core-cues";
import { hasCoreToAsk, soleCoreFactOf } from "../src/lib/concepts/concept-fact-rows";
import { kernHandover, kernReady, type ReadyFact } from "../src/lib/concepts/concept-kern-handover";
import { kernCoreGaps, kernRepairPlan, type KernFact } from "../src/lib/concepts/concept-kern-repair";
import { reduceVerify, type KernState, type VerifierTaskInput, type VerifyFact } from "../src/lib/concepts/concept-verify";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { isCoreFact } from "../src/lib/team/team-code-roles";
import { coreFactsOf, soleCoreOf } from "../src/lib/quiz/team-items-reads";
import { kernBar, kernBarLines, type MeasureItems } from "../scripts/concept-team-accounting";
import type { PreviewFact, PreviewRun, PreviewUnit } from "../scripts/concept-team-report";
import { fact } from "./team-items-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Statistik I (Schäfer, lecture 1) p25–p28 as text layers, and a page of scale levels.
const page = (n: number, title: string, text: string): KnowledgePage => ({ sourceId: "S1", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).length });
const P25 = page(25, "Variablen in der Psychologie", "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen\nVariablen lassen sich unterscheiden");
const P27 = page(27, "Variablen in der Psychologie", "Zwei Möglichkeiten der Beobachtbarkeit von Variablen\nmanifest: direkt messbar oder beobachtbar\nlatent: nicht direkt messbar oder beobachtbar");
const P28 = page(28, "Variablen in der Psychologie", "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)\nunabhängig: wird systematisch variiert\nabhängig: misst den Effekt der Variation der UV");
const P30 = page(30, "Skalenniveaus", "4 Skalenniveaus\nNominalskala: Kategorien ohne Rangordnung\nOrdinalskala: Rangordnung ohne gleiche Abstände\nIntervallskala: gleiche Abstände ohne natürlichen Nullpunkt\nVerhältnisskala: natürlicher Nullpunkt");
const P31 = page(31, "Erhebung", "Erhebungszeitraum: 12 Wochen\nVarianz: mittlere quadrierte Abweichung vom Mittelwert");
const PAGES = [P25, P27, P28, P30, P31];
const AT = new Map(PAGES.map((p) => [`S1|${p.page}`, { text: p.text, title: p.title }]));

/** A stored fact as the knowledge-side core rules read it (`team-code-roles.ts › FactRow`, `concept-kern-repair.ts › KernFact`). */
type Row = KernFact & { tier: string; text: string; relation: string; anchor: string; anchorKind: string };
const row = (id: string, unit: string, pg: number, subject: string, value: string, o: Partial<Row> = {}): Row => ({
  id, conceptId: unit, status: "verified", muted: false, facet: "definition", type: "definition", setId: null, subject, relation: ":", value,
  anchor: value, sourceId: "S1", page: pg, anchorKind: "text", tier: "T1", text: `${subject}: ${value}`, ...o,
});
const HEAD27 = row("f-h27", "u-var", 27, "Variable", "Zwei Möglichkeiten der Beobachtbarkeit von Variablen");
const DEF25 = row("f-d25", "u-var", 25, "Variable", "Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen");
const HEAD30 = row("f-h30", "u-sk", 30, "Skalenniveaus", "4 Skalenniveaus");
const level = (id: string, name: string, value: string) => row(id, "u-sk", 30, name, value, { setId: "s-sk", anchor: `${name}: ${value}` });
const LEVELS = [level("f-nom", "Nominalskala", "Kategorien ohne Rangordnung"), level("f-ord", "Ordinalskala", "Rangordnung ohne gleiche Abstände"),
  level("f-int", "Intervallskala", "gleiche Abstände ohne natürlichen Nullpunkt"), level("f-ver", "Verhältnisskala", "natürlicher Nullpunkt")];
const WEEKS = row("f-wk", "u-ez", 31, "Erhebungszeitraum", "12 Wochen", { type: "number", anchor: "Erhebungszeitraum: 12 Wochen" });
const VAR31 = row("f-v31", "u-vz", 31, "Varianz", "mittlere quadrierte Abweichung vom Mittelwert", { anchor: "Varianz: mittlere quadrierte Abweichung vom Mittelwert" });

// §1 the predicate

function predicate() {
  console.log("P9h4 §1 — a definition or claim whose VALUE only counts a list is a count heading");
  const heads: [string, number][] = [
    ["Zwei Möglichkeiten der Beobachtbarkeit von Variablen", 2], ["Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)", 2],
    ["4 Skalenniveaus", 4], ["5 Typen", 5], ["Zwei Fachrichtungen", 2], ["22 diagnostische Kategorien", 22], ["3 Arten von Merkmalen:", 3],
    ["die drei Gütekriterien", 3], ["4 Lagemaße und Streuungsmaße", 4], ["four scales of measurement", 4],
  ];
  check("`countOf`: Statistik I p27 and p28 as printed, the decision's pins („4 Skalenniveaus“, „5 Typen“, „Zwei Fachrichtungen“), modifiers, a heading colon, an article, a coordinated noun, English",
    heads.every(([v, n]) => countOf(v) === n), heads.map(([v]) => [v, countOf(v)]));
  const claims = [
    "12 Wochen", "120 Tage", "5 Prozent", "5 %", "2 - 4 Stunden", "nur 2 mögliche Ausprägungen", "ca. 100 Versuchspersonen", "mind. 2 Messzeitpunkte",
    "4 Skalenniveaus (Nominal-, Ordinal-, Intervall-, Verhältnisskala)", "4 Skalenniveaus: Nominal, Ordinal, Intervall, Verhältnis", "2 Möglichkeiten, die sich ausschließen",
    "3 Messwiederholungen im Jahr 2020", "2 Gruppen werden verglichen", "Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen",
    "1 abhängige Variable", "Zwei", "2", "2. Messzeitpunkt", "two types used in research", "12 weeks", "10-fache Varianz", "42 Millionen",
    "Zwei Möglichkeiten der Messung werden unterschieden", "120 Studierende", "drei bis vier Faktoren", "two kinds of variables measured", "2 Varianten: mit Messwiederholung",
  ];
  check("…never a quantity with a unit (time, %, Prozent, a range), a bound or estimate before the count, a bracketed member list, more after a colon or comma, a number or verb in the tail, a definition sentence, one, a bare count, an ordinal, a three-digit sample, a range in words, an English verb or unit",
    claims.every((v) => countOf(v) === null), claims.filter((v) => countOf(v) !== null));
  check("`countsBy`: a SUBJECT counting by the number itself — digits, a number word starting a (compound) word, a stem — and none other",
    countsBy("dichotom/binär", 2) && countsBy("bivariate Statistik", 2) && countsBy("Vierfeldertafel", 4) && countsBy("Zweifaktorielle Varianzanalyse", 2) && countsBy("Big Five", 5)
    && countsBy("Two-Factor Theory", 2) && countsBy("Big 5", 5) && !countsBy("Skalenniveaus", 4) && !countsBy("Variable", 2) && !countsBy("DSM-5", 22) && !countsBy("Lagemaße", 2));
  const def = (subject: string, value: string, facet = "definition", type = "definition") => ({ subject, value, facet, type });
  check("`countHeading`: a definition (TYPE or FACET) or a claim (FACET) whose VALUE only counts — p27's and p30's labels, a Theory claim, a classification filed as definition",
    countHeading(HEAD27) && countHeading(HEAD30) && countHeading(def("Messtheorie", "4 Skalenniveaus", "claim", "property"))
    && countHeading(def("Variablen", "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)", "definition", "classification")));
  check("…not when its SUBJECT counts by the number („dichotom/binär: 2 mögliche Ausprägungen“, „bivariate Statistik: 2 Variablen“, „Vierfeldertafel: 4 Felder“), nor on another facet (a result, a procedure's when, a property), nor a quantity",
    !countHeading(def("dichotom/binär", "2 mögliche Ausprägungen")) && !countHeading(def("bivariate Statistik", "2 Variablen")) && !countHeading(def("Vierfeldertafel", "4 Felder"))
    && !countHeading(def("Faktorenanalyse", "3 Faktoren", "result", "result")) && !countHeading(def("t-Test", "2 unabhängige Stichproben", "when", "property"))
    && !countHeading(def("Skala", "4 Antwortstufen", "properties", "property")) && !countHeading(WEEKS) && !countHeading(DEF25) && !countHeading(VAR31));
  check("`noCoreClaim`: a weight remark or a count heading; a real definition, a numeric one with a unit and a frequency are none; `importanceRemark` unchanged",
    noCoreClaim({ relation: "sind", value: "am wichtigsten" }) && noCoreClaim(HEAD30) && !noCoreClaim(DEF25) && !noCoreClaim(WEEKS) && !noCoreClaim({ relation: "ist", value: "am häufigsten" })
    && importanceRemark({ relation: "sind", value: "am wichtigsten" }) && !importanceRemark(HEAD30));
}

// §2 every core side

function sides() {
  console.log("P9h4 §2 — every core side reads the one rule (Mirrors: isCoreFact ↔ hasCoreToAsk ↔ soleCoreOf)");
  const construct = { kern: true, kind: "Construct" as const };
  check("`coreAskable` drops the heading, keeps the definition beside it; a Theory claim heading too",
    eq(coreAskable("Construct", [HEAD27, DEF25]).map((f) => f.id), ["f-d25"]) && coreAskable("Construct", [HEAD30]).length === 0
    && coreAskable("Theory", [{ ...HEAD30, facet: "claim", type: "property" }]).length === 0);
  check("`isCoreFact`: the heading is no core fact, the definition and a numeric one with a unit are (a Construct Kern)",
    !isCoreFact(construct, HEAD27, P27) && !isCoreFact(construct, HEAD30, P30) && isCoreFact(construct, DEF25, P25) && isCoreFact(construct, WEEKS, P31));
  check("`hasCoreToAsk`: a Kern whose only core is a heading has none (no core row no cue asks); with the definition it has one; „Erhebungszeitraum: 12 Wochen“ alone is one",
    !hasCoreToAsk("Construct", [HEAD27], AT) && !hasCoreToAsk("Construct", [HEAD30], AT) && hasCoreToAsk("Construct", [HEAD27, DEF25], AT) && hasCoreToAsk("Construct", [WEEKS], AT));
  check("`soleCoreFactOf`: beside a heading the definition is the sole core (it carries the core row; the heading keeps a fact row of its own); a heading alone is no sole core",
    soleCoreFactOf("Construct", [HEAD27, DEF25], AT) === "f-d25" && soleCoreFactOf("Construct", [HEAD30], AT) === null);
  const item = (r: Row) => fact(r.id, { conceptId: r.conceptId, type: r.type as never, facet: r.facet, subject: r.subject, relation: ":", value: r.value, page: r.page, anchor: r.anchor ?? "" });
  check("`coreFactsOf` (the CORE block, the core draft, the stand-in) and `soleCoreOf` agree: the definition, never the heading",
    eq(coreFactsOf("Construct", [item(HEAD27), item(DEF25)]).map((f) => f.id), ["f-d25"]) && coreFactsOf("Construct", [item(HEAD30)]).length === 0
    && soleCoreOf({ kern: true, kind: "Construct" }, [item(HEAD27), item(DEF25)]) === "f-d25" && soleCoreOf({ kern: true, kind: "Construct" }, [item(HEAD30)]) === null);
  // [integrator] The builder reduce reads the same rule (`noCoreClaim` in its core flag and in `recore`): a Construct Kern's p27 label.
  const unit: BuildUnit = { id: "u-var", key: "U1", name: "Variable", kind: "Construct", kern: true, tier: "T1", emphasis: 1, lectureId: "L1", sourceId: "S1", pageFrom: 25, pageTo: 27, inCall: true };
  const reply = (key: string, r: Row, o: Partial<BuilderFactReply> = {}): BuilderFactReply => ({ key, unit: "U1", facet: "definition", type: "definition", tier: "T2", subject: r.subject,
    relation: ":", value: r.value, qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: r.page, anchor: r.page === 25 ? `${r.subject}: ${r.value}` : r.value, ...o });
  const build = (facts: BuilderFactReply[], sets: { key: string; unit: string; name: string; ordered: string; tier: string; size: string }[] = []) => reduceBuild(
    { facts, sets, contrasts: [], procs: [], statuses: [], newUnits: [] },
    { mode: "units", units: [unit], pages: PAGES, names: nameLexicon(PAGES, []), existing: [], caps: factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 }) });
  const r = build([reply("F1", HEAD27), reply("F2", DEF25)]), f = (k: string) => r.facts.find((x) => x.key === k);
  const released = build([reply("F1", HEAD27, { set: "S1" }), reply("F2", DEF25)], [{ key: "S1", unit: "U1", name: "Beobachtbarkeit", ordered: "nein", tier: "T1", size: "2" }]);
  const lost = build([reply("F1", HEAD27, { anchor: "Zwei Möglichkeiten der Messung von Variablen stehen nicht auf der Folie" }), reply("F2", DEF25)]);
  check("[integrator] the builder reduce: the p27 heading is no core fact and keeps its asked tier (before: core, forced to T1), the p25 definition is core on T1; released from its set (`recore`) still none; failing the checks it asks no repair",
    f("F1")?.core === false && f("F1")?.draft.tier === "T2" && f("F1")?.status === "anchored" && f("F2")?.core === true && f("F2")?.draft.tier === "T1"
    && released.facts.find((x) => x.key === "F1")?.core === false && released.facts.find((x) => x.key === "F1")?.draft.setKey === null
    && lost.facts.find((x) => x.key === "F1")?.status === "dropped" && !lost.repairUnits.length,
    { r: r.facts.map((x) => [x.key, x.core, x.draft.tier, x.status, x.note]), released: released.facts.map((x) => [x.key, x.core, x.draft.setKey]), repairs: lost.repairUnits });
}

// §3 the order after it

function order() {
  console.log("P9h4 §3 — then the existing order acts: the hand-over, else P9g's repair; the verifier's repair check");
  const ready = (kind: CardKind, unit: string, facts: Row[], sets: { id: string; unitId: string }[] = []) => kernReady({ id: unit, kind }, facts as ReadyFact[], sets, AT);
  check("`kernReady`: a Kern whose only core is a heading is not ready (before: „fact“); its definition makes it „fact“; a set row of named levels on its core facet makes it „set“",
    ready("Construct", "u-sk", [HEAD30]) === null && ready("Construct", "u-var", [HEAD27]) === null && ready("Construct", "u-var", [HEAD27, DEF25]) === "fact"
    && ready("Construct", "u-sk", [HEAD30, ...LEVELS], [{ id: "s-sk", unitId: "u-sk" }]) === "set", ready("Construct", "u-sk", [HEAD30, ...LEVELS], [{ id: "s-sk", unitId: "u-sk" }]));
  const units = [{ id: "u-var", tier: "T1" as const, emphasis: 2, index: 0 }, { id: "u-vz", tier: "T1" as const, emphasis: 1, index: 1 }];
  const readiness = new Map([["u-var", ready("Construct", "u-var", [HEAD27])], ["u-vz", ready("Construct", "u-vz", [VAR31])]]);
  check("`kernHandover`: the heading-only Kern hands its place to the next ready unit on its part's bench (the hand-over at the settle)",
    eq(kernHandover(["u-var"], [{ part: "reader:0", unitIds: ["u-var", "u-vz"] }], readiness, units), [{ from: "u-var", to: "u-vz", how: "fact", own: true }]));
  const gaps = kernCoreGaps([{ id: "u-var", name: "Variable", kind: "Construct", kern: true }, { id: "u-sk", name: "Skalenniveaus", kind: "Construct", kern: true }],
    [HEAD27, HEAD30, ...LEVELS], [{ id: "s-sk", unitId: "u-sk", tier: "T1" }], AT, (f) => !f.muted && f.status === "verified");
  const plan = kernRepairPlan(gaps, { repaired: new Set(), room: 5 });
  check("`kernCoreGaps` + `kernRepairPlan`: a Kern that keeps it (no successor) is a gap and gets its one repair build; a T1 set row of named levels closes the gap",
    eq(gaps.map((g) => g.unitId), ["u-var"]) && eq(plan.repair, ["u-var"]) && plan.warnings[0] === "Kern without an askable core: „Variable“ — one repair build planned (group verify)", [gaps, plan]);
  const claimed: VerifyFact = { id: DEF25.id, unitId: "u-var", sourceId: "S1", page: 25, type: "definition", status: "anchored", risk: false, framed: false, core: true, subject: DEF25.subject,
    relation: ":", value: DEF25.value, qualifier: "", direction: "none", system: null, anchor: DEF25.value, text: renderFact({ subject: DEF25.subject, relation: ":", value: DEF25.value, qualifier: "", system: null }) };
  const state: KernState = { units: [{ id: "u-var", name: "Variable", kind: "Construct", kern: true }], facts: [HEAD27, { ...DEF25, status: "anchored" }], sets: [], pageByKey: AT };
  const input: VerifierTaskInput = { tier: "pro", rerun: false, mode: "build", unitIds: ["u-var"], pages: [{ sourceId: "S1", page: 25 }], claims: [{ key: "C1", factId: DEF25.id }] };
  const r = reduceVerify(input, [{ key: "C1", verdict: "PARTLY", quote: "-", missing: "Erleben fehlt", why: "-" }], {
    task: { key: "verify:settle:1", groupKey: "verify", priorityClass: 1, priority: 50 }, facts: new Map([[DEF25.id, claimed]]), pages: PAGES,
    names: nameLexicon(PAGES, []), retry: false, others: [], language: "german", kern: state,
  });
  check("`reduceVerify`: the definition dropped while only the heading stays verified — the Kern keeps no askable core, so P9g's repair is planned (before: „keeps an askable core“, none)",
    eq(r.repairUnitIds, ["u-var"]) && !r.warnings.some((w) => w.includes("keeps an askable core")), [r.repairUnitIds, r.warnings]);
}

// §4 the Kern bar

function measure() {
  console.log("P9h4 §4 — the Kern bar prints a live core item asking only count headings „on paper“ (measure only)");
  const pf = (r: Row): PreviewFact & { setId?: string | null } => ({ id: r.id, handle: r.id, unitId: r.conceptId, lectureId: "L1", sourceId: "S1", page: r.page, type: r.type, facet: r.facet,
    tier: "T1", status: "verified", text: r.text, anchor: r.anchor ?? "", anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false,
    teachable: true, verifiedBy: "flash", verifyQuote: null, note: null, setId: r.setId });
  const unit = (id: string, name: string): PreviewUnit => ({ id, handle: "K1", name, kind: "Construct", kern: true, tier: "T1", rank: "A", pageFrom: 25, pageTo: 30, buildState: "built",
    lectureId: "L1", card: null, memory: 1 });
  const run = { tasks: [], units: [unit("u-sk", "Skalenniveaus"), unit("u-var", "Variable")], facts: [HEAD30, HEAD27, DEF25].map(pf), sets: [],
    memoryRows: [{ unitKind: "core", unitId: "u-sk", tier: "T1", conceptId: "u-sk" }, { unitKind: "core", unitId: "u-var", tier: "T1", conceptId: "u-var" }] } as unknown as PreviewRun;
  type Item = MeasureItems["items"][number];
  const core = (ref: string, ...texts: string[]): Item => ({ id: `c-${ref}`, ref, status: "live", form: "core", family: "forward_cue", text: "– Definition? Ein Satz.", elements: texts.map((text) => ({ text, core: true })) });
  const items: MeasureItems = { items: [{ id: "r", ref: "f-nom", status: "live", form: "reverse", family: "reverse_cue" }, core("u-sk", HEAD30.text), core("u-var", HEAD27.text, DEF25.text)] };
  const [sk, vr] = kernBar(run, items);
  check("a live core item asking only „Skalenniveaus: 4 Skalenniveaus“ is no live item: MISSED, on paper as the judges number it (L2)",
    sk.live === false && sk.onPaper === "L2" && kernBarLines([sk])[2] === "  MISSED „Skalenniveaus“ · core row · NO live item beyond count headings (on paper: L2) · core: –", kernBarLines([sk]));
  check("…one asking the heading and the definition meets the bar; an items.json row without elements reads as before (met)",
    vr.live === true && vr.onPaper === undefined && kernBar(run, { items: [{ id: "x", ref: "u-sk", status: "live", form: "core", family: "forward_cue" }] })[0].live === true);
  check("`countsOnly`: the core elements only (a non-core element aside), each found among its unit's facts by text; an element of no fact asks more",
    countsOnly([{ text: HEAD30.text, core: true }, { text: "Skalenniveaus: Messgenauigkeit", core: false }], [pf(HEAD30)]) && !countsOnly([{ text: HEAD30.text, core: true }], [])
    && !countsOnly([], [pf(HEAD30)]));
}

predicate();
sides();
order();
measure();
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log("test-concept-core-p9h4.ts: all checks passed");
