// @suite conceptknowledge
// Konzept-Lernen P9h5 (part A), pure: an empty builder reply is asked once more, read pages in no unit are gap content, an informed Kern repair.
/**
 * Statistics only (root rule 12): Statistik I's lines (Schäfer, lecture 1: p16, p17, p23–p29). No database, no model call.
 * Run 10's evidence (ORCHESTRATOR-NOTES „Real-run findings — tenth live run“, SYS10-6, SYS10-7): the src comments. Its database
 * half (the settle stage, c2, the builder reducer, the c1 coverage, the repair's input): tests/test-team-upload-p9h5.ts.
 *
 *   §1 SYS10-7 (4): `concept-silent-content.ts › emptyReplyRetry` over the real `concept-build-reduce.ts › reduceBuild` — a units
 *      reply with no FACT or SET for any of its units (each answered EMPTY) gets one `<key>:e1` with the same input; a written fact
 *      (a dropped one too), a unit left without an answer (the executor's `:r1`), a gap or repair call, an `:e1` or `:r1` and a
 *      spent call cap get none; the warnings name the units.
 *   §2 SYS10-7 (4): `› unassignedPages` and `concept-knowledge.ts › computeCoverage` — a read page in no unit and no skip is
 *      content under 40 words too (p16 at 35 words, p29 at 23), in page order in the gap plan; one inside a unit's range, a
 *      trusted SKIP and an unread page stay out; [P9h5b, X6] a page in no unit counts from its first word (`› LOOSE_MIN_WORDS` 1),
 *      a wordless page — textless, without a transcript — stays out;
 *      without the ranges nothing changes. [P9h5 review, COR-1, GEN-01] A skipped page with a large figure but no picture body
 *      (run 10's section slide p20) never counts by its transcript (P9e's `said` is picture-body only); a picture body still
 *      does. [P9h5 review, RULES-5] `› unitSpanOf`, the one range rule of the coverage and the measure's silent block.
 *   §3 SYS10-6 (a): `concept-kern-repair.ts › statusReportsOf`, `› coreFacetsOf`, `› kernCoreGaps`, `› kernRepairPlan`,
 *      `› kernC2Warnings` — run 10's Forschungsprozess shape (flowchart steps only, its build called definition and purpose
 *      EMPTY) gets no repair and its GAP named at the settle and at c2; a Kern whose build did not call them EMPTY gets the repair
 *      naming its missing core facets; a partly EMPTY Kern asks for the rest; without the reports P9g's plan is unchanged.
 */
// SECTIONS (grep "^// §"):
//   §1 the empty reply · §2 read pages in no unit · §3 the informed repair
import { emptyReplyRetry, unassignedPages, unitSpanOf, unitSpansOf, EMPTY_RETRY_SUFFIX, LOOSE_MIN_WORDS } from "../src/lib/concepts/concept-silent-content";
import { computeCoverage, factCapsOf, unitPages, type BuildUnit, type BuilderReply, type BuilderTaskInput, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { transcriberRefs, transcriptDep, waitForOwnTranscripts } from "../src/lib/concepts/concept-transcript-deps";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { KIND_FACETS } from "../src/lib/concepts/concept-facts";
import * as kr from "../src/lib/concepts/concept-kern-repair";
import type { KernFact } from "../src/lib/concepts/concept-kern-repair";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "src-stat1";
const page = (n: number, title: string, lines: string[], o: Partial<KnowledgePage> = {}): KnowledgePage => ({
  sourceId: S, page: n, title, text: [title, ...lines].join("\n"), tableText: "", figureHeavy: false, textless: false, words: lines.join(" ").split(/\s+/).filter(Boolean).length, ...o,
});

// §1 the empty reply
console.log("SYS10-7 (4): a builder reply with no fact for any of its units is asked once more (emptyReplyRetry)");
{
  // Statistik I p17, p23 (its transcript), p24 as text layers; the five units of run 10's build:construct:1, two of them here.
  const PAGES = [
    page(17, "Beispiel: Brustkrebs-Screening bei Frauen", ["Der statistische Trick besteht darin, dass man absolutes Risiko und relatives Risiko", "durcheinanderbringt:"]),
    page(24, "Hypothesen in der Psychologie", ["Hypothesen: vorläufige/vermutete", "Antworten auf Forschungsfragen", "§ sollten widerlegbar und", "operationalisierbar sein"]),
  ];
  const bu = (id: string, key: string, name: string, kind: "Construct" | "Method", pg: number): BuildUnit => ({
    id, key, name, kind, kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: S, pageFrom: pg, pageTo: pg, inCall: true,
  });
  const units = [bu("u-base", "U1", "Basisrate", "Construct", 17), bu("u-op", "U2", "Operationalisierung", "Method", 24)];
  const allEmpty = (o: Partial<BuilderReply> = {}): BuilderReply => ({
    facts: [], sets: [], contrasts: [], procs: [], newUnits: [],
    statuses: [{ key: "U1", facts: [], empty: [...KIND_FACETS.Construct], note: "-" }, { key: "U2", facts: [], empty: [...KIND_FACETS.Method], note: "-" }], ...o,
  });
  const reduce = (reply: BuilderReply, mode: BuilderTaskInput["mode"] = "units") => reduceBuild(reply, {
    mode, units, pages: PAGES, names: nameLexicon(PAGES, []), existing: [], caps: factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 }),
  });
  const input: BuilderTaskInput = {
    family: "construct", unitIds: ["u-base", "u-op"], pages: [{ sourceId: S, page: 17 }, { sourceId: S, page: 24 }], mode: "units", chunkOrder: 1, room: { call: 16, perKern: 10, perUnit: 5 },
  };
  const task = (key: string, i: BuilderTaskInput = input) => ({ key, tier: null, groupKey: "build", priorityClass: 2, priority: 88, input: i });
  const names = ["Basisrate", "Operationalisierung"];
  const red = reduce(allEmpty());
  const out = emptyReplyRetry(task("build:construct:1"), red, { names, room: 21 });
  check("run 10's shape: every unit answered EMPTY, no FACT, no SET → one retry `build:construct:1:e1`, the same input, group, class and priority; no tier of its own",
    red.facts.length === 0 && red.retryUnitKeys.length === 0 && EMPTY_RETRY_SUFFIX === ":e1" && out.retry?.key === "build:construct:1:e1" && out.retry.role === "builder"
    && out.retry.groupKey === "build" && out.retry.priorityClass === 2 && out.retry.priority === 88 && eq(out.retry.input, input) && out.retry.input !== input
    && !("tier" in out.retry), out);
  check("…the warning names the call and its units", out.warning === "build:construct:1: no fact for any of its 2 unit(s) (Basisrate, Operationalisierung) — asked once more (build:construct:1:e1)", out.warning);
  check("…a flash builder's retry keeps its tier", emptyReplyRetry({ ...task("build:construct:1"), tier: "flash" }, red, { names, room: 21 }).retry?.tier === "flash");
  const wrote = reduce(allEmpty({
    facts: [{ key: "F1", unit: "U2", facet: "definition", type: "definition", tier: "T2", subject: "Hypothesen", relation: "sollten", value: "widerlegbar und operationalisierbar sein",
      qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 24, anchor: "sollten widerlegbar und operationalisierbar sein" }],
  }));
  const dropped = reduce(allEmpty({
    facts: [{ key: "F1", unit: "U1", facet: "definition", type: "definition", tier: "T2", subject: "Basisrate", relation: "ist", value: "die Häufigkeit in der Bevölkerung",
      qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 17, anchor: "Die Basisrate ist die Häufigkeit in der Bevölkerung" }],
  }));
  check("a reply that wrote a fact for one unit — or one the checks dropped — is no empty reply",
    wrote.facts.length === 1 && emptyReplyRetry(task("build:construct:1"), wrote, { names, room: 21 }).warning === null
    && dropped.facts[0]?.status === "dropped" && emptyReplyRetry(task("build:construct:1"), dropped, { names, room: 21 }).retry === null, [wrote.facts.map((f) => f.status), dropped.facts.map((f) => [f.status, f.note])]);
  const silent = reduce(allEmpty({ statuses: [{ key: "U1", facts: [], empty: [...KIND_FACETS.Construct], note: "-" }] }));
  check("a unit without any answer is the executor's `:r1`, not an empty reply", eq(silent.retryUnitKeys, ["U2"]) && eq(emptyReplyRetry(task("build:construct:1"), silent, { names, room: 21 }), { retry: null, warning: null }));
  check("a gap or repair call never", emptyReplyRetry(task("gap:0", { ...input, mode: "gap" }), reduce(allEmpty({ statuses: [] }), "gap"), { names, room: 21 }).warning === null
    && emptyReplyRetry(task("repair:u-op", { ...input, unitIds: ["u-op"], mode: "repair" }), red, { names, room: 21 }).retry === null);
  const again = emptyReplyRetry(task("build:construct:1:e1"), red, { names, room: 21 }), narrow = emptyReplyRetry(task("build:construct:1:r1"), red, { names, room: 21 });
  check("the retry's own empty reply gets none and says so; an `:r1` gets none",
    again.retry === null && again.warning === "build:construct:1:e1: no fact for any of its 2 unit(s) (Basisrate, Operationalisierung) again — they stay without facts" && narrow.retry === null, [again, narrow]);
  const capped = emptyReplyRetry(task("build:construct:1"), red, { names, room: 0 });
  check("a spent call cap: no retry, the warning says why", capped.retry === null && capped.warning === "build:construct:1: no fact for any of its 2 unit(s) (Basisrate, Operationalisierung) — no call left for its retry", capped);
}

// §2 read pages in no unit
console.log("SYS10-7 (4): a read page in no unit and no skip is gap content (unassignedPages, computeCoverage)");
{
  // Statistik I: p16 (35 words, the 20–30 % question) and p29 (the Übung grid, 23 words) sat in no unit and no skip in run 10.
  const P = [
    page(1, "Vorlesung Statistik I", ["Thomas Schäfer"]),
    page(16, "Beispiel: Brustkrebs-Screening bei Frauen", ["Fazit des Leibniz-Institut für Wirtschaftsforschung:", "Wie kommen die Berichte nun aber zu der Behauptung, dass das Screening die", "Sterblichkeit um 20 – 30% verringert?"]),
    page(17, "Beispiel: Brustkrebs-Screening bei Frauen", ["Unterschlagen wird, dass sich die Sterblichkeit von 5 auf 4 in je 1.000 Frauen", "reduziert, also um 1 in 1.000, oder um 0,1 Prozentpunkte"]),
    page(23, "Der Forschungsprozess", [], { textless: true, words: 2 }),
    page(24, "Hypothesen in der Psychologie", ["Hypothesen: vorläufige/vermutete", "Antworten auf Forschungsfragen"]),
    page(28, "Variablen in der Psychologie", ["unabhängig: wird systematisch variiert", "abhängig: misst den Effekt der Variation der UV"]),
    page(29, "Variablen in der Psychologie", ["Übung – wie kann man die folgenden Variablen charakterisieren?", "kategorial diskret kontinuierlich latent manifest", "Depressivität", "Anzahl von Krankheits-Diagnosen", "Gedächtnisleistung", "Abiturnote"]),
    page(30, "Variablen in der Psychologie", ["Religionszugehörigkeit", "Aufmerksamkeit", "Gewissenhaftigkeit"]),
  ];
  const spans = [{ sourceId: S, pageFrom: 17, pageTo: 17 }, { sourceId: S, pageFrom: 21, pageTo: 24 }, { sourceId: S, pageFrom: 28, pageTo: 28 }];
  const skips = [{ sourceId: S, page: 1 }], unread = [{ sourceId: S, page: 30 }];
  const loose = unassignedPages(P, spans, skips, unread);
  check("p16 and p29 are read pages in no unit and no skip; p1 (a skip), p30 (unread), p17, p23, p24, p28 (in a unit) are not",
    eq([...loose].sort(), [`${S}|16`, `${S}|29`]), [...loose]);
  const fact = { sourceId: S, lectureId: "L1", status: "anchored" as const, teachable: true, figure: false };
  const facts = [{ ...fact, page: 17 }, { ...fact, page: 24 }, { ...fact, page: 28 }];
  const before = computeCoverage(P, facts, [], skips);
  const after = computeCoverage(P, facts, [], skips, { spans, unread });
  check("without the ranges the coverage is the old one: none of these pages reaches 40 words, so no gap page", before.contentPages === 0 && before.gapCalls.length === 0, before);
  check("with them p16 and p29 count as content, both uncovered, both in the one gap call in page order",
    after.contentPages === 2 && eq(after.uncovered.map((p) => p.page), [16, 29]) && eq(after.gapCalls.map((c) => c.map((p) => p.page)), [[16, 29]]), after);
  check("…once the gap builds ran, they stay uncovered but plan nothing", computeCoverage(P, facts, [], skips, { spans, unread, gapDone: true }).gapCalls.length === 0
    && computeCoverage(P, facts, [], skips, { spans, unread, gapDone: true }).uncovered.length === 2);
  const blank = page(31, "Variablen in der Psychologie", [], { textless: true, words: 0 });
  const read31 = page(31, "Variablen in der Psychologie", ["[aus Bild gelesen]", "manifest: direkt messbar oder beobachtbar (Alter, Geschlecht, Herzfrequenz)"], { textless: true, words: 0 });
  check("a textless page in no unit counts only with a transcript; an empty page never",
    computeCoverage([blank], [], [], [], { spans: [] }).contentPages === 0 && computeCoverage([read31], [], [], [], { spans: [] }).contentPages === 1
    && computeCoverage([page(32, "Leer", [], { words: 0 })], [], [], [], { spans: [] }).contentPages === 0);
  const title = page(33, "Literatur", ["Bortz und Schuster"]), four = page(34, "Übung", ["Welche Variablen sind latent?"]);
  // [P9h5b, X6; call 1] part A's floor of 5 words left run 11's p6/p7/p40 and run 10's p29 silent: any word now counts
  check("from LOOSE_MIN_WORDS (1: any word) a read page in no unit is content whatever its word count (a 3-word „Literatur“ page, a 4-word line, 5 words); a page without a word never",
    LOOSE_MIN_WORDS === 1 && computeCoverage([title], [], [], [], { spans: [] }).contentPages === 1 && four.words === 4
    && computeCoverage([four], [], [], [], { spans: [] }).contentPages === 1 && computeCoverage([page(35, "Übung", ["Welche der Variablen sind latent?"])], [], [], [], { spans: [] }).contentPages === 1
    && computeCoverage([page(36, "Leer", [], { words: 0 })], [], [], [], { spans: [] }).contentPages === 0);
  check("a page inside a unit's range keeps the 40-word rule (p17's text is covered anyway: no gap page)",
    !computeCoverage(P, [], [], skips, { spans, unread }).uncovered.some((p) => [17, 24, 28].includes(p.page)));
  // [P9h5 review, COR-1, GEN-01] Run 10's p20 (a section slide the Reader skipped, its picture ≈ 60 % of the page) with a transcript
  // its picture carries: a large figure plans it, but only a picture body's kept transcript makes a skipped page content (P9e).
  const cover = ["[aus Bild gelesen]", "Statistik Forschungsmethoden Hypothesen Variablen Stichprobe Population Messung Datenanalyse Interpretation Theorie Empirie Forschungsfrage"];
  const p20 = page(20, "Variablen", cover, { words: 1, largeFigure: true, pictureBody: false, bodySparse: true });
  const skip20 = [{ sourceId: S, page: 20 }];
  const asLarge = computeCoverage([p20], [], [], skip20, { spans: [] }), asPicture = computeCoverage([{ ...p20, pictureBody: true }], [], [], skip20, { spans: [] });
  check("[P9h5 review, COR-1, GEN-01] a skipped large-figure page that is no picture body: its transcript makes it no content, no gap page; as a picture body it does (P9e's lift)",
    asLarge.contentPages === 0 && !asLarge.gapCalls.length && asPicture.contentPages === 1 && eq(asPicture.gapCalls.map((c) => c.map((x) => x.page)), [[20]]), { asLarge, asPicture });
  const refs = transcriberRefs([{ ...p20 }, page(21, "Variablen", ["Text"]), { ...page(22, "Daten", []), pictureBody: true }]);
  const waits = waitForOwnTranscripts([{ key: "b:0", role: "builder", priorityClass: 2, input: { family: "construct", unitIds: ["u"], pages: [20, 21, 22].map((n) => ({ sourceId: S, page: n })), mode: "units", chunkOrder: 0 } }], refs);
  check("[P9h5 review] the join's builders wait for every page a transcriber reads: the large figure p20 and the picture body p22, never the text page p21 (`transcriberRefs`)",
    eq(refs.map((r) => r.page), [20, 22]) && eq(waits[0].deps, [transcriptDep(S, 20), transcriptDep(S, 22)]), waits[0].deps);
  check("[P9h5 review, RULES-5] unitSpanOf: page 1 without a range, the end never before the start, the first string source (K1's, the first fact's, the upload's)",
    eq(unitSpanOf({ pageFrom: null, pageTo: null }, [undefined, "s-fact", S]), { sourceId: "s-fact", pageFrom: 1, pageTo: 1 })
    && eq(unitSpanOf({ pageFrom: 21, pageTo: 19 }, [S]), { sourceId: S, pageFrom: 21, pageTo: 21 }) && eq(unitSpanOf({ pageFrom: 3, pageTo: 5 }, [null, undefined]), { sourceId: "", pageFrom: 3, pageTo: 5 }));
  // [P9h5 review, FID-3] a twin joined far away keeps its range (K1's `alsoPages`): a span of the unit, and pages its builders read
  const twin = unitSpansOf({ pageFrom: 30, pageTo: 32 }, [S], [{ from: 8, to: 8 }]), p8 = page(8, "Lagemaße", ["Median, Modus und Mittelwert beschreiben die Lage."]);
  check("[P9h5 review, FID-3] unitSpansOf: a unit's span and its twin's far range (p8 beside 30–32), so p8 is no gap content; without it p8 is; unitPages reads both",
    eq(twin, [{ sourceId: S, pageFrom: 30, pageTo: 32 }, { sourceId: S, pageFrom: 8, pageTo: 8 }]) && eq(unitSpansOf({ pageFrom: 30, pageTo: 32 }, [S], undefined), [twin[0]])
    && computeCoverage([p8], [], [], [], { spans: twin }).contentPages === 0 && computeCoverage([p8], [], [], [], { spans: [twin[0]] }).contentPages === 1
    && eq(unitPages({ id: "u", kind: "Theory", precision: false, kern: true, tier: "T1", sourceId: S, pageFrom: 30, pageTo: 31, alsoPages: [{ from: 8, to: 8 }] }).map((r) => r.page), [30, 31, 8]), twin);
}

// §3 the informed repair
console.log("SYS10-6 (a): a Kern repair names its missing core facets, and runs not when its pages hold no line of one");
{
  const keyMap = JSON.stringify({ U1: "u-proz", U2: "u-var", T1: "L1" });
  const rows = [
    { input: JSON.stringify({ mode: "units", unitIds: ["u-proz", "u-var"] }), keyMap,
      parsed: JSON.stringify({ statuses: [{ key: "U1", empty: ["definition", "purpose", "strengths", "threats", "example"] }, { key: "u2", empty: ["Measured By", "non-example"] }] }) },
    { input: JSON.stringify({ mode: "gap", unitIds: ["u-proz"] }), keyMap, parsed: JSON.stringify({ statuses: [{ key: "U1", empty: ["logic"] }] }) },
    { input: JSON.stringify({ mode: "repair", unitIds: ["u-var"] }), keyMap: JSON.stringify({ U1: "u-var" }), parsed: JSON.stringify({ statuses: [{ key: "U1", empty: ["definition"] }] }) },
    { input: JSON.stringify({ mode: "units", unitIds: ["u-var"] }), keyMap: JSON.stringify({ U1: "u-var", U2: "u-proz" }), parsed: JSON.stringify({ statuses: [{ key: "U2", empty: ["purpose"] }] }) },
    { input: JSON.stringify({ mode: "units", unitIds: ["u-proz"] }), keyMap, parsed: null },
    { input: "{", keyMap: "{", parsed: "{" },
  ];
  const reports = kr.statusReportsOf(rows);
  check("`statusReportsOf`: each units or repair reply's EMPTY facets for its own units (key through its keyMap, facet spelled as the reducer does); a gap reply, a status for a unit outside its call and an unparsed row add nothing",
    eq([...reports.entries()], [["u-proz", [["definition", "purpose", "strengths", "threats", "example"]]], ["u-var", [["measured_by", "non_example"], ["definition"]]]]), [...reports.entries()]);
  // Statistik I p23: the research process read from the picture — ten boxes as sequence facts under logic (run 10's Forschungsprozess).
  const at = new Map([[`${S}|23`, { title: "Der Forschungsprozess", text: "Der Forschungsprozess\n[aus Bild gelesen]\nWundern, Raten, Fragen\nTheorie\nForschungshypothese\nOperationalisierung" }]]);
  const box = (id: string, subject: string, o: Partial<KernFact> = {}): KernFact => ({
    id, conceptId: "u-proz", status: "verified", muted: false, facet: "logic", type: "sequence", setId: null, subject, value: "-", anchor: subject, sourceId: S, page: 23,
    anchorKind: "image", ...o,
  });
  const boxes = [box("b1", "Wundern, Raten, Fragen"), box("b2", "Theorie"), box("b3", "Forschungshypothese"), box("b4", "Operationalisierung")];
  const kern = [{ id: "u-proz", name: "Forschungsprozess", kind: "Method" as const, kern: true }];
  const live = (f: KernFact) => !f.muted && (f.status === "anchored" || f.status === "verified");
  const plain = kr.kernCoreGaps(kern, boxes, [], at, live);
  check("without the reports a gap keeps P9g's shape exactly (no `facets`)", eq(plain, [{ unitId: "u-proz", name: "Forschungsprozess", waiting: [] }]), plain);
  const gaps = kr.kernCoreGaps(kern, boxes, [], at, live, reports);
  check("with them: definition and purpose are `empty` — its build called both EMPTY and filed no fact on either — so nothing is `missing`",
    eq(gaps, [{ unitId: "u-proz", name: "Forschungsprozess", waiting: [], facets: { missing: [], empty: ["definition", "purpose"] } }]), gaps);
  const plan = kr.kernRepairPlan(gaps, { repaired: new Set(), room: 5 });
  check("`kernRepairPlan`: no repair build, the GAP named (run 10 spent two calls and 4.9 minutes on it)",
    plan.repair.length === 0 && plan.asks.size === 0
    && eq(plan.warnings, [`${kr.KERN_CORE_GAP}: „Forschungsprozess“ — its pages hold no line for definition, purpose (EMPTY in every build of it), no repair build`]), plan);
  check("…and c2 names it again: no core row",
    eq(kr.kernC2Warnings(gaps, { repaired: new Set() }), [`${kr.KERN_CORE_GAP}: „Forschungsprozess“ — its pages hold no line for definition, purpose (EMPTY in every build of it), no repair build; no core row`]));
  const informed = kr.kernCoreGaps(kern, boxes, [], at, live, new Map([["u-proz", [["strengths", "threats"]]]]));
  const iplan = kr.kernRepairPlan(informed, { repaired: new Set(), room: 5 });
  check("a build that did not call them EMPTY: the repair, naming definition and purpose as REPAIR records without a fact",
    eq(iplan.repair, ["u-proz"]) && eq(iplan.asks.get("u-proz"), [{ factId: "", facet: "definition", note: kr.MISSING_FACET_NOTE }, { factId: "", facet: "purpose", note: kr.MISSING_FACET_NOTE }])
    && iplan.warnings[0] === `${kr.KERN_CORE_GAP}: „Forschungsprozess“ — one repair build planned (group verify), asking for definition, purpose`, iplan);
  const twice = kr.kernCoreGaps(kern, boxes, [], at, live, new Map([["u-proz", [["definition", "purpose"], ["purpose"]]]]));
  check("two builds: only what EVERY one called EMPTY is `empty` — the repair asks for definition alone",
    eq(twice[0].facets, { missing: ["definition"], empty: ["purpose"] }) && eq(kr.kernRepairPlan(twice, { repaired: new Set(), room: 5 }).asks.get("u-proz")?.map((r) => r.facet), ["definition"]), twice);
  const filed = kr.kernCoreGaps(kern, [...boxes, box("d1", "Forschungsprozess", { facet: "definition", type: "definition", status: "dropped", anchorKind: "text" })], [], at, live, reports);
  check("a fact filed on a core facet (even one the checks dropped) means a line exists: that facet is asked for",
    eq(filed[0].facets, { missing: ["definition"], empty: ["purpose"] }), filed);
  const proc = [{ id: "u-t", name: "t-Test für unabhängige Stichproben", kind: "Procedure" as const, kern: true }];
  const steps = [box("s1", "Mittelwerte berechnen", { conceptId: "u-t", facet: "steps", type: "step", anchorKind: "text" })];
  const partly = kr.kernCoreGaps(proc, steps, [], at, live, new Map([["u-t", [["formula", "variant"]]]]));
  check("a Procedure Kern whose build called only its formula EMPTY: the repair asks for `when` alone",
    eq(partly[0].facets, { missing: ["when"], empty: ["formula"] }) && eq(kr.kernRepairPlan(partly, { repaired: new Set(), room: 5 }).asks.get("u-t")?.map((r) => r.facet), ["when"]), partly);
  const none = kr.kernCoreGaps(kern, boxes, [], at, live, new Map());
  check("no build answered for the unit (its call failed, a gap build's unit): every core facet is asked for", eq(none[0].facets, { missing: ["definition", "purpose"], empty: [] }), none);
  check("without facets P9g's plan and warning are unchanged (one uninformed repair)",
    eq(kr.kernRepairPlan(plain, { repaired: new Set(), room: 5 }), { repair: ["u-proz"], asks: new Map(), warnings: [`${kr.KERN_CORE_GAP}: „Forschungsprozess“ — one repair build planned (group verify)`] })
    && kr.kernRepairPlan(plain, { repaired: new Set(), room: 5 }).asks.size === 0);
  const both = [...gaps, ...informed.map((g) => ({ ...g, unitId: "u-other", name: "Hypothese" }))];
  const order = kr.kernRepairPlan(both, { repaired: new Set(), room: 1 });
  check("a GAP its pages cannot fill takes no room: the one call left goes to the Kern a repair can help", eq(order.repair, ["u-other"]) && order.warnings[1].includes("„Hypothese“ — one repair build planned"), order);
  check("…a repair already spent and a core waiting for his tap keep their reasons first",
    kr.kernRepairPlan(gaps, { repaired: new Set(["u-proz"]), room: 5 }).warnings[0].endsWith("its one repair build was spent, no second")
    && kr.kernRepairPlan([{ ...gaps[0], waiting: [{ sourceId: S, page: 23 }] }], { repaired: new Set(), room: 5 }).warnings[0].endsWith("its core waits for his tap (p23), no repair build")
    && kr.kernC2Warnings(gaps, { repaired: new Set(["u-proz"]) })[0].endsWith("none after its repair build; no core row"));
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptknowledge (test-team-knowledge-p9h5.ts): all checks passed");
