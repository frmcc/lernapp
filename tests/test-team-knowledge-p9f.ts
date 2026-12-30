// @suite teamknowio
/**
 * Konzept-Lernen team engine P9f — the verify claim of an ordered set's member and the builder
 * prompt's split, pure (fake reads, no database, no model; statistics only). Third file of
 * `npm run test:teamknowio`, beside tests/test-team-knowledge-io.ts and its parser twin.
 *
 * Pinned, with the case that still holds or is still rejected beside each fix:
 *   §1 run-4 Must 3 — a slide prints its steps as lines, so the verifier's claim for a step carries
 *      no step number of ours (`concept-verify.ts › claimTextOf`, `concept-facts.ts ›
 *      withoutStepNumber`); the card text keeps it; an unordered member whose own SUBJECT prints a
 *      number, a renamed set and a fact outside a set keep their text; code passes each step's
 *      verbatim line as its quote, and a PARTLY still drops the step. [P9f review] So code holds an
 *      ordered set's POS to its page's line order (`concept-set-name.ts › orderedMisfits`, through
 *      `reduceBuild`): misnumbered steps leave the set; steps in line order keep it.
 *   §2 the verifier composer (`team-knowledge-io.ts › knowledgeIO`) sends that claim in a CLAIM block
 *      and in a contrast's SOURCE line; a plain fact's claim is its text; [P9g revert, run 6] so is an
 *      example's, never marked „z. B.“.
 *   §3 run-4 Could 1 — CONCEPT_BUILD rule 11 keeps lines that define a term only together as one SET
 *      (DE and EN); its examples moved to CONCEPT_BUILD_OUTPUT along the size cap: once in a
 *      builder's system, after the family block that points down to them (construct and, [P9f
 *      review] study), before the AVOID list.
 */
import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { renderFact, withoutStepNumber } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { claimTextOf, reduceVerify, type VerifierTaskInput, type VerifyFact } from "../src/lib/concepts/concept-verify";
import { ROLE_STATIC } from "../src/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { knowledgeIO, knowledgePlaceholders } from "../src/lib/quiz/team-knowledge-io";
import type { FactRow, KnowledgeReads } from "../src/lib/quiz/team-knowledge-reads";
import { composeTeamSystem } from "../src/lib/quiz/team-prompts";
import { CONCEPT_BUILD } from "../src/lib/prompts/quiz-concept-build.prompt";
import { CONCEPT_BUILD_OUTPUT } from "../src/lib/prompts/quiz-concept-build-output.prompt";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : `[pdf ${p.inlineData.mimeType}]`));

// A slide that prints the steps of computing a variance as lines, without numbers.
const PAGE_TEXT = "Vorgehen:\nzuerst den Mittelwert berechnen\ndann die Abweichungen quadrieren\nzuletzt die Summe durch n − 1 teilen";
const PAGES: KnowledgePage[] = [{ sourceId: "S", page: 7, title: "Varianz berechnen", text: PAGE_TEXT, tableText: "", figureHeavy: false, textless: false, words: 18 }];
const NAMES = nameLexicon(PAGES, []);
type Step = VerifyFact & { step: { set: string; pos: number } };
const step = (id: string, pos: number, subject: string, value: string, anchor: string): Step => {
  const f = { id, unitId: "k", sourceId: "S", page: 7, type: "step" as const, status: "anchored" as const, risk: false, framed: false, core: false,
    subject, relation: "", value, qualifier: "", direction: "none" as const, system: null, anchor };
  return { ...f, text: renderFact({ ...f, setName: "Vorgehen", pos }), step: { set: "Vorgehen", pos } };
};
const STEPS = [step("s1", 1, "Mittelwert", "berechnen", "zuerst den Mittelwert berechnen"), step("s2", 2, "Abweichungen", "quadrieren", "dann die Abweichungen quadrieren"),
  step("s3", 3, "Summe", "durch n − 1 teilen", "zuletzt die Summe durch n − 1 teilen")];
const QUARTIL = renderFact({ subject: "1. Quartil", relation: "", value: "25 % der Werte liegen darunter", qualifier: "", system: null, setName: "Quartile", pos: null });

async function main() {
  // §1 the claim and the reduce
  console.log("a step's verify claim without our step number (claimTextOf, reduceVerify)");
  check("the card text keeps the step number; the claim drops it (line order is the order)", STEPS[1].text === "Vorgehen · 2. Abweichungen — quadrieren"
    && eq(STEPS.map(claimTextOf), ["Vorgehen · Mittelwert — berechnen", "Vorgehen · Abweichungen — quadrieren", "Vorgehen · Summe — durch n − 1 teilen"]), STEPS.map(claimTextOf).join(" | "));
  check("… never a number of the text itself: an unordered member (no step), a renamed set, a fact outside a set",
    claimTextOf({ text: QUARTIL, step: null }) === "Quartile · 1. Quartil — 25 % der Werte liegen darunter" && withoutStepNumber(STEPS[1].text, "Ablauf", 2) === STEPS[1].text
    && withoutStepNumber("2. Weltkrieg: 1939–1945", "Vorgehen", 2) === "2. Weltkrieg: 1939–1945" && claimTextOf({ text: "Varianz: mittlere quadrierte Abweichung" }) === "Varianz: mittlere quadrierte Abweichung");
  const ctx = { task: { key: "verify:settle:0", groupKey: null, priorityClass: 1, priority: 0 }, facts: new Map(STEPS.map((x) => [x.id, x as VerifyFact])), pages: PAGES, names: NAMES,
    retry: true, others: [], language: "german" };
  const input: VerifierTaskInput = { tier: "pro", rerun: false, mode: "build", unitIds: ["k"], pages: [{ sourceId: "S", page: 7 }], claims: STEPS.map((x, i) => ({ key: `C${i + 1}`, factId: x.id })) };
  const supported = reduceVerify(input, STEPS.map((x, i) => ({ key: `C${i + 1}`, verdict: "SUPPORTED", quote: x.anchor, missing: "-", why: "-" })), ctx).facts;
  check("code passes each step's verbatim line as its quote (the number is no slot)", supported.length === 3 && supported.every((u) => u.status === "verified"), JSON.stringify(supported));
  const partly = reduceVerify(input, [{ key: "C2", verdict: "PARTLY", quote: STEPS[1].anchor, missing: "die Nummer", why: "-" }], ctx).facts;
  check("… while a PARTLY still drops its step, and a claim left without a verdict in the `:r1` stays anchored", partly.find((u) => u.factId === "s2")?.status === "dropped"
    && partly.filter((u) => u.factId !== "s2").every((u) => u.status === "anchored" && u.note === "verify_failed"));
  // [P9f review, P9F-COR-3] The claim carries no number: the build reduce holds POS to the page's line order.
  const unit: BuildUnit = { id: "k", key: "U1", name: "Varianz", kind: "Procedure", kern: false, tier: "T2", emphasis: 0, lectureId: "L", sourceId: "S", pageFrom: 7, pageTo: 7, inCall: true };
  const built = (order: number[]) => reduceBuild({ facts: STEPS.map((x, i): BuilderFactReply => ({ key: `F${i + 1}`, unit: "U1", facet: "steps", type: "step", tier: "T2",
    subject: x.subject, relation: "", value: x.value, qualifier: "-", direction: "none", system: "-", set: "S1", pos: String(order[i]), alsoCalled: "-", page: 7, anchor: x.anchor })),
  sets: [{ key: "S1", unit: "U1", name: "Vorgehen", ordered: "ja", tier: "T2", size: "3" }], contrasts: [], procs: [], statuses: [], newUnits: [] },
  { mode: "units", units: [unit], pages: PAGES, names: NAMES, existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  const inOrder = built([1, 2, 3]), swapped = built([2, 1, 3]);
  check("steps numbered in the page's line order keep their ordered set", inOrder.sets[0]?.status === "complete" && inOrder.facts.every((f) => f.draft.setKey === "S1"),
    JSON.stringify([inOrder.sets, inOrder.warnings]));
  check("… misnumbered steps (POS 2 on the first line) leave it: plain facts, no order the page denies, a warning",
    swapped.sets[0]?.status === "dropped" && swapped.facts.every((f) => !f.draft.setKey && f.draft.pos === null) && swapped.warnings.some((w) => w.includes("left its order")),
    JSON.stringify([swapped.sets, swapped.warnings]));

  // §2 the verifier composer
  console.log("the verifier composer sends the step's claim (knowledgeIO › verifier)");
  const row = (id: string, o: Partial<FactRow>): FactRow => ({ id, conceptId: "k", sourceId: "S", page: 7, facet: "definition", type: "definition", subject: "Varianz", relation: ":",
    value: "mittlere quadrierte Abweichung", qualifier: "", text: "Varianz: mittlere quadrierte Abweichung", anchor: "GEHEIMER ANKER", anchorKind: "text", ...o });
  const ROWS: Record<string, FactRow> = { s2: row("s2", { type: "step", text: STEPS[1].text, step: STEPS[1].step }), q1: row("q1", { text: QUARTIL, step: null }), v: row("v", {}) };
  const reads: KnowledgeReads = {
    sources: async (_u, ids) => ids.map((id) => ({ id, name: `${id}.pdf`, format: "pdf", pageCount: 9 })),
    pages: async () => [], lecture: async () => { throw new Error("unused"); }, units: async () => { throw new Error("unused"); }, nodes: async () => [],
    facts: async (_u, ids) => ids.map((id) => ROWS[id]),
    contrasts: async (_u, ids) => ids.map((id) => ({ id, feature: "Varianz quadriert", a: { name: "Varianz", facts: [ROWS.s2] }, b: { name: "Spannweite", facts: [] } })),
  };
  const run: RunRecord = { id: "R", userId: "U", kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "M2 Statistik I",
    priorityClass: 1, callCap: 40, callCount: 0, input: { kernCap: 3, t1Cap: 8 } };
  const cctx: ComposeContext = { userId: "U", language: "german", now: new Date("2026-10-12T08:00:00Z"), run, formatReminder: false, onlyKeys: null, coalesced: null,
    pdf: async () => Buffer.from("%PDF-1.4 fake"), pageTexts: async (_s, p) => new Map(p.map((n) => [n, { text: n === 7 ? PAGE_TEXT : `Text ${n}`, tableText: "" }])) };
  const vin: VerifierTaskInput = { tier: "pro", rerun: false, mode: "build", unitIds: ["k"], pages: [{ sourceId: "S", page: 7 }],
    claims: [{ key: "C1", factId: "s2" }, { key: "C2", factId: "q1" }, { key: "C3", factId: "v" }, { key: "C4", contrastId: "x" }] };
  const task: TaskRecord<VerifierTaskInput> = { id: "t", runId: "R", userId: "U", key: "verify:settle:0", role: "verifier", tier: null, groupKey: "verify", priorityClass: 1, priority: 90,
    status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input: vin, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null,
    servedModel: null, notBefore: null, leadTaskId: null };
  const claims = texts(await knowledgeIO(reads).verifier.compose(cctx, task)).filter((t) => t.startsWith("<<<CLAIM>>>"));
  check("an ordered member's CLAIM and a contrast's SOURCE line without our step number", claims.length === 4 && claims[0].includes("CLAIM: Vorgehen · Abweichungen — quadrieren")
    && !claims[0].includes("2.") && claims[3].includes("- [7] Vorgehen · Abweichungen — quadrieren") && !claims[3].includes("2. Abweichungen"), claims.join(" | "));
  check("… an unordered member keeps the number its own SUBJECT prints, a plain fact its text", claims[1].includes("CLAIM: Quartile · 1. Quartil — 25 % der Werte liegen darunter")
    && claims[2].includes("CLAIM: Varianz: mittlere quadrierte Abweichung"));
  // [P9g revert, run 6] P9g marked an example's claim „z. B. …“; the verifier answered PARTLY on the mark (run 6's p18).
  ROWS.ex = row("ex", { type: "example", subject: "Lagemaße", value: "Median", text: "Lagemaße: Median" });
  const exClaims = texts(await knowledgeIO(reads).verifier.compose(cctx, { ...task, input: { ...vin, claims: [{ key: "C1", factId: "ex" }, { key: "C2", factId: "s2" }] } }))
    .filter((t) => t.startsWith("<<<CLAIM>>>"));
  check("… an example's CLAIM is its text as written, no „z. B.“ of ours; the step beside it still without our number",
    exClaims.length === 2 && exClaims[0].includes("CLAIM: Lagemaße: Median") && !/z\. ?B\./.test(exClaims[0]) && exClaims[1].includes("CLAIM: Vorgehen · Abweichungen — quadrieren"),
    exClaims.join(" | "));

  // §3 the builder prompt
  console.log("CONCEPT_BUILD rule 11 and the examples after the family block");
  check("rule 11: lines that define a term only together are one SET, never one line alone, in both languages",
    CONCEPT_BUILD.de.includes("Bestimmen mehrere Zeilen unter einer Überschrift wie „Definition“ den Begriff erst zusammen, sind sie eine Liste: ein SET der Einheit")
    && CONCEPT_BUILD.de.includes("nie eine dieser Zeilen allein als Definition.")
    && CONCEPT_BUILD.en.includes("When several lines under a heading such as “Definition” define the term only together, they are a list: a SET of the unit")
    && CONCEPT_BUILD.en.includes("never one of those lines alone as the definition."));
  check("… the rule beside it unchanged: a cause or type list stays its parent's SET", CONCEPT_BUILD.de.includes("Eine Ursachen- oder Typenliste auf der Seite ihres Oberbegriffs bleibt das SET seiner Einheit")
    && CONCEPT_BUILD.en.includes("A cause or type list on the page of its parent term stays the SET of the parent's unit"));
  // [P9f review] Every family block that points at an example points down to it: construct at (b), study at (c).
  for (const [family, letter, slideDe, slideEn] of [["construct", "b", "S. 12", "p. 12"], ["study", "c", "S. 21", "p. 21"]] as const) {
    for (const lang of ["german", "english"] as const) {
      const half = lang === "german" ? "de" : "en";
      const sys = composeTeamSystem(ROLE_STATIC.builder.promptKeys.map((k) => k.replace("{family}", family)), lang, knowledgePlaceholders(run));
      const at = (t: string) => sys.indexOf(t), count = (t: string) => sys.split(t).length - 1;
      const [ref, ex, avoid, up] = half === "de" ? [`(Beispiel ${letter} unten)`, `(${letter}) Folie ${slideDe}:`, "VERMEIDE:", `(Beispiel ${letter} oben)`]
        : [`(example ${letter} below)`, `(${letter}) Slide ${slideEn}:`, "AVOID:", `(example ${letter} above)`];
      check(`${lang}, ${family}: the core examples once, after the family block that points down to them, before the AVOID list; CONCEPT_BUILD holds none`,
        count(ex) === 1 && at(ref) >= 0 && at(ref) < at(ex) && at(ex) < at(avoid) && !sys.includes(up) && !CONCEPT_BUILD[half].includes(ex) && CONCEPT_BUILD_OUTPUT[half].includes(ex));
    }
  }

  if (failures) {
    console.error(`\n${failures} teamknowio check(s) failed (P9f).`);
    process.exit(1);
  }
  console.log("\nAll teamknowio checks passed (P9f).");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
