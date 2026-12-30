/**
 * The fixtures of suite teamdepthio (tests/test-team-depth-io.ts, tests/test-team-depth-drafts.ts):
 * a statistics lecture as the depth roles read it — a Kern construct with its confusion partner, a
 * study, a ladder concept with its v1 card, graded deep answers, a rejected draft in the bank —, the
 * in-memory `DepthReads` the composers run on, the task inputs, the composed calls whose keyMaps the
 * draft builders read, and the draft context. Statistics only (root rule 12); no database, no model.
 */
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { CardKind } from "../src/lib/concepts/concept-facts";
import { renderTypedCard } from "../src/lib/concepts/concept-typed-card";
import type { DepthSlotInput } from "../src/lib/concepts/concept-item-dag";
import type { ComposedCall } from "../src/lib/concepts/concept-team-types";
import { depthIOs } from "../src/lib/quiz/team-depth-io";
import type { DepthReads, DepthTaskInput, GradedAttempt, RelearnTaskInput } from "../src/lib/quiz/team-depth-reads";
import type { DepthDraftContext } from "../src/lib/team/team-depth-reducers";
import { concept, ctxOf, fact, taskOf, term } from "./team-items-fixtures";

const tally = { failures: 0 };
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { tally.failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
/** The suite file's end: its failures, then exit. */
export function finish(file: string): never {
  if (tally.failures) { console.error(`\n${tally.failures} check(s) failed`); process.exit(1); }
  console.log(`\nteamdepthio (${file}): all checks passed`);
  process.exit(0);
}

// ── fixtures (statistics only) ───────────────────────────────────────────────────────────
const SE_DEF = fact("F-se-def", { conceptId: "C-se", subject: "Standardfehler", value: "die Streuung der Stichprobenmittelwerte um den Populationsmittelwert",
  anchor: "Der Standardfehler ist die Streuung der Stichprobenmittelwerte um den Populationsmittelwert." });
export const SE_N = fact("F-se-n", { conceptId: "C-se", type: "direction", facet: "direction", subject: "Standardfehler", relation: "sinkt mit", value: "wachsendem Stichprobenumfang",
  keySlot: "value", direction: "down", anchor: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang." });
const SE_X = fact("F-se-x", { conceptId: "C-se", status: "anchored", teachable: false, subject: "Standardfehler", value: "ungeprüfte Nebenaussage", anchor: "…" });
export const SD_DEF = fact("F-sd-def", { conceptId: "C-sd", subject: "Standardabweichung", relation: "beschreibt", value: "die Streuung der Einzelwerte um ihren Mittelwert", page: 2,
  anchor: "Die Standardabweichung beschreibt die Streuung der Einzelwerte um ihren Mittelwert." });
const ANS = (id: string, facet: string, subject: string, relation: string, value: string, page = 8) =>
  fact(id, { conceptId: "C-ans", type: facet === "design" ? "design" : facet === "result" ? "result" : "interpretation", facet, subject, relation, value, keySlot: "value", page, anchor: `${subject} ${relation} ${value}.` });
const ANS_DES = ANS("F-ans-des", "design", "Anscombe", "konstruierte", "vier Datensätze mit gleichen Mittelwerten und Korrelationen");
const ANS_RES = ANS("F-ans-res", "result", "Die Streudiagramme der vier Datensätze", "unterscheiden sich", "deutlich");
const ANS_INT = ANS("F-ans-int", "interpretation", "Kennwerte allein", "beschreiben", "die Form eines Zusammenhangs nicht", 9);
const FACTS = [SE_DEF, SE_N, SE_X, SD_DEF, ANS_DES, ANS_RES, ANS_INT];
const CONCEPTS = [
  concept("C-se", "Standardfehler", { kind: "Construct", kern: true, partners: [{ id: "C-sd", name: "Standardabweichung", feature: "Streuung der Mittelwerte statt der Einzelwerte" }] }),
  concept("C-sd", "Standardabweichung", { kind: "Construct" }), concept("C-ans", "Anscombe (1973)", { kind: "Study", kern: true }), concept("C-leg", "Konfidenzintervall"),
];
const KINDS: Record<string, CardKind> = { "C-se": "Construct", "C-sd": "Construct", "C-ans": "Study" };
const rendered = (f: typeof SE_DEF) => ({ id: f.id, text: f.text, page: f.page, anchor: f.anchor, facet: f.facet, tier: f.tier, status: f.status, teachable: f.teachable ?? true });
const SE_CARD = renderTypedCard({ id: "C-se", name: "Standardfehler", kind: "Construct", tier: "T1", kern: true }, [SE_DEF, SE_N].map(rendered), [],
  [{ partnerId: "C-sd", partnerName: "Standardabweichung", feature: "Streuung der Mittelwerte statt der Einzelwerte", factIds: ["F-sd-def"], teachable: true }], null, 1, new Map([["F-sd-def", "verified"]]));
const LEGACY = { v: 1 as const, definition: "Bereich, der den Parameter mit festgelegter Wahrscheinlichkeit überdeckt", keyPoints: ["breiter bei kleinem n"], evidence: [], workedExample: "",
  examRelevance: "hoch", plans: ["-", "-", "-", "-", "-"] as [string, string, string, string, string], avoid: "" };
const PAGES = new Map([["S1|2", SD_DEF.anchor], ["S1|3", `${SE_DEF.anchor} ${SE_N.anchor}`], ["S1|8", `${ANS_DES.anchor} ${ANS_RES.anchor}`], ["S1|9", ANS_INT.anchor]]);
const LEXICON = { moduleCode: "M2", terms: [term("concept:C-se", "concept", "C-se", "Standardfehler", ["SE"]), term("concept:C-sd", "concept", "C-sd", "Standardabweichung", ["SD"])] };
const LECTURE = { id: "L1", title: "VL 5 Stichproben", summary: "Stichprobenverteilung und Standardfehler.", notation: "SE für den Standardfehler", moduleCode: "M2", subjectMain: "M2 Statistik I", uploadId: "U1", language: "german" };
const el = (id: string, factId: string, text: string) => ({ id, text, factIds: [factId], core: true, kind: "fact" as const });
const attempt = (id: string, o: Partial<GradedAttempt>): GradedAttempt => ({
  id, conceptId: "C-se", family: "deep", depth: 3, ruleOut: null, elements: [el("E1", "F-se-def", SE_DEF.text), el("E2", "F-se-n", SE_N.text)],
  marks: [{ id: "E1", mark: "present", quote: "…", verified: true }, { id: "E2", mark: "absent", quote: null, verified: false }], recall: 1, op: "fail", gapQuote: null, gapNote: null,
  confusedWith: null, nextFocus: "die Richtung des Zusammenhangs mit n", route: "memory", ...o,
});
const ATTEMPTS = [
  attempt("A-mem", { depth: 2 }),
  attempt("A-conf", { confusedWith: "C-sd", route: "confusion", marks: [{ id: "E1", mark: "wrong", quote: "die Streuung der Einzelwerte", verified: true }, { id: "E2", mark: "present", quote: "…", verified: true }] }),
  attempt("A-app", { conceptId: "C-ans", family: "chain", elements: [el("S1:E1", "F-ans-des", ANS_DES.text)], marks: [{ id: "S1:E1", mark: "present", quote: "…", verified: true }], route: "application" }),
];
const REJECTED = new Map([["d:C-se:3:", [{ text: "Welcher Kennwert liegt hier vor — der Standardfehler?", reason: "name_by_depth: concept:standardfehler" }]]]);
export const reads: DepthReads = {
  lecture: async () => null, facts: async (_u, ids) => FACTS.filter((f) => ids.includes(f.id)), conceptFacts: async (_u, ids) => FACTS.filter((f) => ids.includes(f.conceptId)),
  concepts: async (_u, ids) => CONCEPTS.filter((c) => ids.includes(c.id)), sets: async () => [], items: async () => [], lexicon: async () => LEXICON, definitions: async () => new Map(),
  mutationContexts: async (_u, fs) => new Map(fs.map((f) => [f.id, { siblings: FACTS.filter((x) => x.conceptId === f.conceptId && x.teachable), pages: [...PAGES.values()], keyForms: [], lexicon: LEXICON }])),
  recentStems: async () => new Map(), meantAnswer: async () => null,
  lectureRows: async (_u, ids) => (ids.includes("L1") ? [LECTURE] : []),
  cards: async (_u, ids) => new Map(ids.map((id) => [id, { typed: id === "C-se" ? SE_CARD : null, legacy: id === "C-leg" ? LEGACY : null, cardKind: KINDS[id] ?? null, legacyKind: "Definition" }])),
  history: async (_u, ids) => new Map(ids.map((id) => [id, { deep: id === "C-se" ? ["Warum wird der Standardfehler kleiner, wenn die Stichprobe wächst?"] : [], relearn: [],
    verdicts: id === "C-se" ? ["true" as const] : [], last: null, lapses: id === "C-ans" ? CONCEPT_POLICY.memory.leechLapses : 0 }])),
  rejections: async (_u, ps) => new Map(ps.map((p) => [p, REJECTED.get(p) ?? []])),
  attempts: async (_u, ids) => ATTEMPTS.filter((a) => ids.includes(a.id)),
};
export const io = depthIOs(reads);
export const SLOT_SE: DepthSlotInput = { conceptId: "C-se", depth: 3, forms: ["vignette"], purpose: "normal", partnerId: "C-sd", examFormat: "open_short", lastResult: "A-mem" };
export const SLOT_ANS: DepthSlotInput = { conceptId: "C-ans", depth: 3, forms: ["chain", "design_logic"], purpose: "normal" };
export const DEPTH_IN: DepthTaskInput = { mode: "grounded", slots: [SLOT_SE, { conceptId: "C-gone", depth: 2, forms: ["contrast"], purpose: "first" }, SLOT_ANS] };
export const RELEARN_IN: RelearnTaskInput = { targets: [
  { attemptId: "A-mem", route: "memory", want: ["statement"] }, { attemptId: "A-conf", route: "confusion", want: ["statement"] },
  { attemptId: "A-app", route: "application", want: ["statement", "contrast"] }, { attemptId: "A-gone", route: "memory", want: ["statement"] },
] };
export const keyOf = (keyMap: Record<string, string>, id: string, prefix = "F") => Object.entries(keyMap).find(([k, v]) => v === id && k.startsWith(prefix))?.[0] ?? "?";
export const block = (name: string, fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");

/** The depth and relearn calls over the fixtures (their keyMaps are what the draft builders resolve). */
export const depthTask = taskOf("da:need:C-se@3-C-ans@3", "author_depth", DEPTH_IN);
const relearnTask = taskOf("ra:2026-10-12", "author_relearn", RELEARN_IN);
export async function composedCalls(): Promise<{ depth: ComposedCall; relearn: ComposedCall }> {
  return { depth: await io.depth.compose(ctxOf(), depthTask), relearn: await io.relearn.compose(ctxOf(), relearnTask) };
}
/** The draft builders' context over the fixtures. */
export const DRAFT_CTX: DepthDraftContext = { pages: PAGES, names: new Set(["anscombe"]), language: "german", taskId: "T-d", runId: "R1", servedModel: "gemini-cli-pro-latest" };
