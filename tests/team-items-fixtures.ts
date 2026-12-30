/**
 * The fixtures of suite teamitemsio (tests/test-team-items-io.ts, tests/test-team-items-drafts.ts):
 * a statistics lecture as the item roles read it — facts, concepts with a partner, a list, a study,
 * the module lexicon, page texts, stored items and code's candidates —, the in-memory `ItemReads`
 * the composers run on, the compose context and task builders, and the draft context of the
 * reducers' pure half. Statistics only (root rule 12); no database, no model.
 */
import { CONCEPT_TEAM_DATA } from "../src/lib/prompts/quiz-concept-team-data.prompt";
import { renderFact } from "../src/lib/concepts/concept-facts";
import type { ItemSecret, ItemTargets, LexiconTerm, ModuleLexicon, MutationCandidate } from "../src/lib/concepts/concept-item-types";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { ItemConcept, ItemFact, ItemReads, ItemSet, QuickTaskInput, StoredItem } from "../src/lib/quiz/team-items-reads";
import type { QuickReply } from "../src/lib/quiz/team-items-parse";
import type { CheckFact } from "../src/lib/concepts/concept-item-checks";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import { quickDrafts, type DraftContext } from "../src/lib/team/team-item-drafts";

const tally = { failures: 0 };
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { tally.failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
/** The suite file's end: its failures, then exit. */
export function finish(file: string): never {
  if (tally.failures) { console.error(`\n${tally.failures} check(s) failed`); process.exit(1); }
  console.log(`\nteamitemsio (${file}): all checks passed`);
  process.exit(0);
}

export const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const throwsAsync = async (fn: () => Promise<unknown>) => { try { await fn(); return false; } catch { return true; } };
const labelOf = (key: string) => new RegExp(`${key}=([^|\\n]+)`).exec(CONCEPT_TEAM_DATA.de)?.[1].trim() ?? "?";
export const dataLineDe = (key: string) => CONCEPT_TEAM_DATA.de.split("\n")[0].replace("{LABEL}", labelOf(key));
export const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[pdf]"));

// ── fixtures (statistics only) ───────────────────────────────────────────────────────────
export const fact = (id: string, o: Partial<ItemFact> = {}): ItemFact => {
  const f: ItemFact = {
    id, conceptId: "C-sd", lectureId: "L1", moduleCode: "M2", sourceId: "S1", page: 3, type: "definition", facet: "definition", tier: "T1", status: "verified",
    subject: "-", relation: "ist", value: "-", qualifier: "", direction: "none", system: null, variant: null, keySlot: "subject", persons: null, setId: null, pos: null,
    accept: [], anchor: "", text: "", unsuitable: [], verifiedBy: "flash", teachable: true, ...o,
  };
  return { ...f, text: o.text ?? renderFact(f) };
};
export const SD = fact("F-sd", { subject: "Standardabweichung", value: "die Wurzel aus der Varianz", anchor: "Die Standardabweichung (SD) ist die Wurzel aus der Varianz.",
  accept: [{ form: "Standardabweichung", origin: "key" }, { form: "SD", origin: "page" }] });
export const VAR = fact("F-var", { conceptId: "C-var", subject: "Varianz", value: "die mittlere quadrierte Abweichung vom Mittelwert", anchor: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert." });
export const COV = fact("F-cov", { conceptId: "C-cov", subject: "Kovarianz", value: "das gemeinsame Streuen zweier Variablen", anchor: "Die Kovarianz beschreibt das gemeinsame Streuen zweier Variablen.", page: 4 });
export const RANGE = fact("F-range", { conceptId: "C-range", subject: "Spannweite", value: "die Differenz zwischen Maximum und Minimum", anchor: "Die Spannweite ist die Differenz zwischen Maximum und Minimum.", page: 4 });
export const MED = fact("F-md", { conceptId: "C-md", subject: "Median", value: "robust gegenüber Ausreißern", qualifier: "weitgehend", anchor: "Der Median ist weitgehend robust gegenüber Ausreißern.", page: 4 });
export const ALPHA = fact("F-alpha", { conceptId: "C-rel", type: "number", facet: "properties", subject: "Cronbachs Alpha der Skala", relation: "beträgt", value: ".91", keySlot: "value",
  anchor: "Cronbachs Alpha der Skala beträgt .91.", page: 5 });
export const PEARSON = fact("F-pf", { conceptId: "C-test", type: "attribution", facet: "authors", subject: "Pearson & Filon", relation: "entwickelten", value: "einen Test für abhängige Korrelationen",
  persons: { required: ["Pearson", "Filon"], optional: [] }, anchor: "Pearson & Filon (1898) entwickelten einen Test für abhängige Korrelationen.", page: 6 });
export const LONG = fact("F-long", { conceptId: "C-se", type: "property", facet: "properties", subject: "Die Breite des Konfidenzintervalls", relation: "hängt ab von",
  value: "der Streuung, dem Stichprobenumfang und dem Konfidenzniveau", keySlot: "value", page: 5 });
export const RISKY = fact("F-risky", { conceptId: "C-rel", type: "number", status: "anchored", subject: "Die Retest-Reliabilität", relation: "beträgt", value: "r = .84", keySlot: "value", teachable: false });
export const scale = (id: string, name: string, pos: number, value: string) => fact(id, { conceptId: "C-sk", type: "sequence", facet: "properties", setId: "S-sk", pos, subject: name, value, page: 7,
  accept: [{ form: name, origin: "key" }], anchor: `${pos}. ${name}: ${value}` });
export const NOM = scale("F-nom", "Nominalskala", 1, "Kategorien ohne Rangordnung"), ORD = scale("F-ord", "Ordinalskala", 2, "Rangordnung ohne gleiche Abstände");
export const INT = scale("F-int", "Intervallskala", 3, "gleiche Abstände ohne natürlichen Nullpunkt"), RAT = scale("F-rat", "Verhältnisskala", 4, "gleiche Abstände mit natürlichem Nullpunkt");
/** The Skalenniveaus as the builder writes a list (book §7.3 rule 11: the term in SUBJECT, the
 *  feature in VALUE) under TYPEs that key their VALUE — the first Abo run's shape (P8b): `example`
 *  members with no VALUE, `property` members whose VALUE is the feature; ACCEPT as the builder
 *  seeds it (the key side, so a feature or nothing), the stored text with the list's name. */
export const member = (id: string, name: string, pos: number, value: string, type: ItemFact["type"]) => {
  const m = fact(id, { conceptId: "C-sk", type, facet: "example", setId: "S-built", pos, subject: name, value, keySlot: "value", page: 7,
    accept: value === "-" ? [] : [{ form: value, origin: "key" }], anchor: `${pos}. ${name}${value === "-" ? "" : `: ${value}`}` });
  return { ...m, text: renderFact({ ...m, setName: "Skalenniveaus", pos }) };
};
export const B_NOM = member("F-b-nom", "Nominalskala", 1, "-", "example"), B_ORD = member("F-b-ord", "Ordinalskala", 2, "Rangordnung ohne gleiche Abstände", "property");
export const B_INT = member("F-b-int", "Intervallskala", 3, "-", "example"), B_RAT = member("F-b-rat", "Verhältnisskala", 4, "gleiche Abstände mit natürlichem Nullpunkt", "property");
/** An English deck's key for a German request (KEY_ALT, P8b); „Standardfehler“ is a seed term of the lexicon. */
export const SE_EN = fact("F-se", { conceptId: "C-se", subject: "standard error", value: "the standard deviation of the sampling distribution", page: 9,
  anchor: "The standard error is the standard deviation of the sampling distribution.", accept: [{ form: "standard error", origin: "key" }] });
/** A value key that is no term to know (a descriptive phrase): a forward card may stand in for its reverse one (quick author rule 2). */
export const PHRASE = fact("F-phrase", { conceptId: "C-se", type: "property", facet: "properties", subject: "Befunde aus Laborexperimenten", relation: "sind", value: "nur begrenzt übertragbar",
  keySlot: "value", page: 5, anchor: "Befunde aus Laborexperimenten sind nur begrenzt übertragbar." });
/** A value key that IS a term though no node (P8b review CR-8): its forward card never stands in for the reverse one. */
export const TERM_VALUE = fact("F-termv", { conceptId: "C-se", type: "property", facet: "properties", subject: "Ungleiche Residuenvarianzen", relation: "heißen", value: "Heteroskedastizität",
  keySlot: "value", page: 5, anchor: "Ungleiche Residuenvarianzen heißen Heteroskedastizität." });
/** A fact true only under a view (review IQ-3): a forward card names the scope. */
export const SCOPED = fact("F-scope", { conceptId: "C-se", subject: "Wahrscheinlichkeit", value: "ein Grad subjektiver Überzeugung", qualifier: "aus bayesianischer Sicht", page: 12,
  anchor: "Aus bayesianischer Sicht ist Wahrscheinlichkeit ein Grad subjektiver Überzeugung." });
/** A list of claims (review IQ-2, the run's „Assumptions“ as statistics): a pronoun SUBJECT, claim TYPEs — no member to recall by name. */
export const claim = (id: string, subject: string, value: string, pos: number, type: ItemFact["type"] = "assumption") => fact(id, { conceptId: "C-reg", type, facet: "properties",
  setId: "S-ass", pos, subject, relation: "sind", value, keySlot: "value", page: 10, accept: [{ form: value, origin: "key" }], anchor: `${subject} sind ${value}` });
export const A_NORM = claim("F-a-norm", "Sie", "normalverteilt", 1), A_IND = claim("F-a-ind", "Die Residuen", "unabhängig", 2);
/** An English deck's ordered list (a set cue's KEY_ALT per member, review CR-2). */
export const enScale = (id: string, name: string, pos: number) => fact(id, { conceptId: "C-lm", type: "sequence", facet: "properties", setId: "S-lm", pos, subject: name, page: 11,
  accept: [{ form: name, origin: "key" }], anchor: `${pos}. ${name}` });
export const EN_LEVELS = [enScale("F-lm-nom", "nominal scale", 1), enScale("F-lm-ord", "ordinal scale", 2), enScale("F-lm-int", "interval scale", 3), enScale("F-lm-rat", "ratio scale", 4)];
export const DES = fact("F-des", { conceptId: "C-ans", type: "design", facet: "design", subject: "Anscombe", relation: "konstruierte", value: "vier Datensätze mit gleichen Kennwerten", page: 8 });
export const RES = fact("F-res", { conceptId: "C-ans", type: "result", facet: "result", subject: "Die Streudiagramme der vier Datensätze", relation: "unterscheiden sich", value: "deutlich", page: 8 });
export const DES2 = fact("F-des2", { conceptId: "C-ans", type: "design", facet: "design", status: "anchored", subject: "Anscombe", relation: "berechnete", value: "Korrelationen", page: 8 });
export const FACTS = [SD, VAR, COV, RANGE, MED, ALPHA, PEARSON, LONG, RISKY, NOM, ORD, INT, RAT, DES, RES, DES2, B_NOM, B_ORD, B_INT, B_RAT, SE_EN, PHRASE, TERM_VALUE, SCOPED, A_NORM, A_IND, ...EN_LEVELS];
export const byFact = new Map(FACTS.map((f) => [f.id, f]));

export const concept = (id: string, name: string, o: Partial<ItemConcept> = {}): ItemConcept => ({
  id, name, kind: "Definition", kern: false, lectureId: "L1", moduleCode: "M2", semester: 1, subjectMain: "M2 Statistik I", cardRev: 1, partners: [], ...o,
});
export const CONCEPTS = [
  concept("C-sd", "Standardabweichung", { kern: true, partners: [{ id: "C-var", name: "Varianz", feature: "die Standardabweichung ist die Wurzel der Varianz" }] }),
  concept("C-var", "Varianz"), concept("C-cov", "Kovarianz"), concept("C-range", "Spannweite"), concept("C-md", "Median"), concept("C-rel", "Reliabilität"),
  concept("C-test", "Test für abhängige Korrelationen"), concept("C-se", "Konfidenzintervall"), concept("C-sk", "Skalenniveaus"), concept("C-ans", "Anscombe (1973)", { kind: "Study" }),
];
export const byConcept = new Map(CONCEPTS.map((c) => [c.id, c]));
export const SCALES: ItemSet = { id: "S-sk", conceptId: "C-sk", name: "Skalenniveaus", ordered: true, size: 4, status: "complete", anchor: "Nominal-, Ordinal-, Intervall-, Verhältnisskala", page: 7, members: [NOM, ORD, INT, RAT] };
export const PARTIAL: ItemSet = { ...SCALES, id: "S-part", status: "partial", size: 5 };
export const THIN: ItemSet = { ...SCALES, id: "S-thin", members: [NOM, { ...ORD, teachable: false }] };
export const BUILT: ItemSet = { ...SCALES, id: "S-built", members: [B_NOM, B_ORD, B_INT, B_RAT] };
export const ASSUMPTIONS: ItemSet = { id: "S-ass", conceptId: "C-reg", name: "Annahmen der Regression", ordered: false, size: 2, status: "complete", anchor: "Annahmen der Regression", page: 10, members: [A_NORM, A_IND] };
export const LEVELS: ItemSet = { id: "S-lm", conceptId: "C-lm", name: "levels of measurement", ordered: true, size: 4, status: "complete", anchor: "levels of measurement", page: 11, members: EN_LEVELS };
export const term = (id: string, ownerKind: LexiconTerm["ownerKind"], ownerId: string, label: string, forms: string[] = [], slotType: LexiconTerm["slotType"] = "term"): LexiconTerm =>
  ({ id, ownerKind, ownerId, label, forms, slotType });
export const LEXICON: ModuleLexicon = {
  moduleCode: "M2", terms: [
    term("concept:C-sd", "concept", "C-sd", "Standardabweichung"), term("fact:F-sd", "fact", "F-sd", "Standardabweichung", ["SD"]),
    term("concept:C-var", "concept", "C-var", "Varianz"), term("fact:F-var", "fact", "F-var", "Varianz"), term("concept:C-cov", "concept", "C-cov", "Kovarianz"),
    term("concept:C-range", "concept", "C-range", "Spannweite"), term("concept:C-md", "concept", "C-md", "Median"),
    term("member:F-nom", "set_member", "F-nom", "Nominalskala"), term("member:F-ord", "set_member", "F-ord", "Ordinalskala"),
    term("member:F-int", "set_member", "F-int", "Intervallskala"), term("member:F-rat", "set_member", "F-rat", "Verhältnisskala"),
    term("fact:F-pf", "fact", "F-pf", "Pearson & Filon", [], "person"), term("seed:3:1", "seed", "seed:standardfehler", "Standardfehler"), term("seed:2:1", "seed", "seed:modus", "Modus"),
  ],
};
/** An English deck's lexicon (P8b review CR-1): its terms in English, the statistics seeds — German ones too — as `moduleLexicon` adds them. */
export const EN_LEXICON: ModuleLexicon = {
  moduleCode: "M2", terms: [
    term("concept:C-se", "concept", "C-se", "standard error"), term("concept:C-var", "concept", "C-var", "variance"), term("concept:C-lm", "concept", "C-lm", "levels of measurement"),
    ...EN_LEVELS.map((m) => term(`member:${m.id}`, "set_member", m.id, m.subject)),
    ...["Varianz", "Kovarianz", "Median", "Modus", "Standardabweichung", "Standardfehler", "Konfidenzintervall", "Teststärke", "standard deviation"].map((l, i) => term(`seed:x:${i}`, "seed", `seed:${l.toLowerCase()}`, l)),
  ],
};
export const PAGES = new Map([
  ["S1|3", "Streuungsmaße\nDie Standardabweichung (SD) ist die Wurzel aus der Varianz. Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."],
  ["S1|4", "Die Kovarianz beschreibt das gemeinsame Streuen zweier Variablen. Die Spannweite ist die Differenz zwischen Maximum und Minimum. Der Median ist weitgehend robust gegenüber Ausreißern."],
  ["S1|5", "Reliabilität\nCronbachs Alpha der Skala beträgt .91. Die Breite des Konfidenzintervalls hängt ab von der Streuung, dem Stichprobenumfang und dem Konfidenzniveau."],
  ["S1|6", "Pearson & Filon (1898) entwickelten einen Test für abhängige Korrelationen."],
  ["S1|7", "Skalenniveaus: 1. Nominalskala 2. Ordinalskala 3. Intervallskala 4. Verhältnisskala"],
  ["S1|8", "Anscombe (1973): vier Datensätze mit gleichen Kennwerten — die Streudiagramme unterscheiden sich deutlich."],
  ["S1|9", "Sampling\nThe standard error is the standard deviation of the sampling distribution."],
  ["S1|10", "Annahmen der Regression: Sie sind normalverteilt. Die Residuen sind unabhängig."], ["S1|11", "Levels of measurement: 1. nominal scale 2. ordinal scale 3. interval scale 4. ratio scale"],
  ["S1|12", "Aus bayesianischer Sicht ist Wahrscheinlichkeit ein Grad subjektiver Überzeugung."],
]);
export const LECTURE = { id: "L1", title: "VL 3 Streuung und Zusammenhang", moduleCode: "M2", subjectMain: "M2 Statistik I", semester: 1, uploadId: "U1", language: "german" };
export const targetsOf = (t: Partial<ItemTargets>): ItemTargets => ({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...t });
export const stored = (id: string, family: StoredItem["family"], secret: ItemSecret, o: Partial<StoredItem> = {}): StoredItem => ({
  id, family, form: null, depth: null, text: "…", secret, targets: targetsOf({}), conceptId: "C-sd", lectureId: "L1", moduleCode: "M2", status: "verifying", holdout: false,
  lectureOnly: false, checkNote: null, version: 0, authorRole: "author_quick", authorTaskId: "T-q", dedupeKey: `q:reverse:${id}:T-q`, ...o,
});
export const SD_KEY = { label: "Standardabweichung", ownerId: "F-sd", slotType: "term" as const, accept: [{ form: "Standardabweichung", origin: "key" as const }, { form: "SD", origin: "page" as const }], pending: [] };
export const REV_SD = stored("I-sd", "reverse_cue", { family: "reverse_cue", key: SD_KEY }, { text: "Welches Streuungsmaß ist die Quadratwurzel der Varianz?", targets: targetsOf({ facts: ["F-sd"], primary: { kind: "fact", id: "F-sd" } }) });
export const cand = (id: string, kind: MutationCandidate["kind"], value: string, factIds: string[], why = "…"): MutationCandidate => ({ id, kind, value, factIds, why });
export const K_COV = cand("F-var:sibling_value:0", "sibling_value", "Kovarianz", ["F-cov", "F-var"], COV.text);
export const K_RANGE = cand("F-var:sibling_value:1", "sibling_value", "Spannweite", ["F-range", "F-var"], RANGE.text);
export const K_MD_DROP = cand("F-md:qualifier_drop:0", "qualifier_drop", renderFact({ ...MED, qualifier: "" }), ["F-md"], MED.text);
export const SC_ITEM = stored("I-sc", "single_choice", {
  family: "single_choice", factId: "F-var", options: [
    { text: "Varianz", correct: true, source: "fact", candidateId: null, factIds: ["F-var"], mutation: null, whyWrong: null },
    { text: "Kovarianz", correct: false, source: "partner", candidateId: K_COV.id, factIds: K_COV.factIds, mutation: "sibling_value", whyWrong: "…" },
    { text: "Spannweite", correct: false, source: "partner", candidateId: K_RANGE.id, factIds: K_RANGE.factIds, mutation: "sibling_value", whyWrong: "…" },
  ],
}, { text: "Wie heißt die mittlere quadrierte Abweichung der Werte vom Mittelwert?", conceptId: "C-var", authorRole: "author_closed", dedupeKey: "c:sc:F-var:T-c" });

/** In-memory reads over the fixtures (the composers' seam). */
export const reads: ItemReads = {
  lecture: async (_u, id) => (id === "L1" ? LECTURE : null),
  facts: async (_u, ids) => ids.flatMap((id) => (byFact.has(id) ? [byFact.get(id) as ItemFact] : [])),
  conceptFacts: async (_u, ids) => FACTS.filter((f) => ids.includes(f.conceptId)),
  concepts: async (_u, ids) => ids.flatMap((id) => (byConcept.has(id) ? [byConcept.get(id) as ItemConcept] : [])),
  sets: async (_u, ids) => [SCALES, PARTIAL, THIN, BUILT, ASSUMPTIONS, LEVELS].filter((s) => ids.includes(s.id)),
  items: async (_u, ids) => [REV_SD, SC_ITEM, ...EXTRA_ITEMS].filter((i) => ids.includes(i.id)),
  lexicon: async () => LEXICON,
  definitions: async (_u, terms) => new Map(terms.flatMap((t) => { const f = byFact.get(t.ownerId); return f ? [[t.ownerId, f.text] as [string, string]] : t.ownerKind === "concept" ? [[t.ownerId, `${t.label} (Definition)`] as [string, string]] : []; })),
  // Varianz's siblings are exactly Kovarianz and Spannweite, so code's candidate ids are the fixtures' (`<fact>:sibling_value:<n>`).
  mutationContexts: async (_u, fs) => new Map(fs.map((f) => [f.id, { siblings: f.id === "F-var" ? [COV, RANGE] : [], authors: [PEARSON], pages: [...PAGES.values()], keyForms: f.accept.map((a) => a.form), lexicon: LEXICON }])),
  recentStems: async (_u, ids) => new Map(ids.includes("C-var") ? [["C-var", ["Welches Maß quadriert die Abweichungen?"]]] : []),
  meantAnswer: async (_u, itemId, attemptId) => (itemId === "I-sd" && attemptId === "A-1" ? "Standard-Abweichung" : null),
};
export const STEP_ITEM = stored("I-chain", "chain", { family: "chain", steps: [{ id: "S1", text: "Welche Frage stellte Anscombe mit seinen Datensätzen?", elements: [] }, { id: "S2", text: "Was zeigen die Streudiagramme?", elements: [] }] },
  { depth: 3, form: "chain", conceptId: "C-ans", targets: targetsOf({ facts: ["F-des", "F-res"] }) });
export const STATEMENT_ITEM = stored("I-st", "statement", { family: "statement", verdict: "false", factId: "F-md", mutation: "qualifier_drop", correction: { text: MED.text, factIds: ["F-md"] }, elements: [] },
  { text: "Der Median ist robust gegenüber Ausreißern.", conceptId: "C-md", targets: targetsOf({ facts: ["F-md"], primary: { kind: "fact", id: "F-md" } }) });
const EXTRA_ITEMS: StoredItem[] = [STEP_ITEM, STATEMENT_ITEM];

const RUN: RunRecord = { id: "R1", userId: "u1", kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "M2 Statistik I", priorityClass: 1, callCap: 40, callCount: 0, input: {} };
export const ctxOf = (o: Partial<ComposeContext> = {}): ComposeContext => ({
  userId: "u1", language: "german", now: new Date("2026-10-12T10:00:00Z"), run: RUN, pdf: async () => Buffer.from(""), pageTexts: async () => new Map(),
  formatReminder: false, onlyKeys: null, coalesced: null, ...o,
});
export const taskOf = <I,>(key: string, role: TaskRecord["role"], input: I): TaskRecord<I> => ({
  id: `T-${key}`, runId: "R1", userId: "u1", key, role, tier: null, groupKey: "quick", priorityClass: 1, priority: 80, status: "running", deps: [], attempts: 1, maxAttempts: 3,
  calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
});
export const io = itemsIO(reads);

/** The pure draft builders' context over the fixtures. */
export function draftCtx(o: Partial<DraftContext> = {}): DraftContext {
  return {
    lecture: LECTURE, concepts: byConcept, facts: byFact, conceptFacts: FACTS, sets: new Map([["S-sk", SCALES]]), pages: PAGES, names: new Set(["pearson", "filon", "anscombe"]),
    lexicon: LEXICON, language: "german", taskId: "T-q", runId: "R1", servedModel: "gemini-cli-flash-latest", ...o,
  };
}

// The P9d files' draft helpers (tests/test-team-items-p9d.ts, tests/test-team-items-p9d-rules.ts).
export const cue = (key: string, form: QuickReply["cues"][number]["form"], text: string): QuickReply["cues"][number] => ({ key, form, text, alt: [] });
export const quickInput = (o: Partial<QuickTaskInput>): QuickTaskInput => ({ lectureId: "L1", factIds: [], setIds: [], studyIds: [], coreIds: [], ...o });
/** A draft context with more facts, sets and concepts than the shared fixtures hold. */
export const ctxWith = (facts: readonly ItemFact[], o: Partial<DraftContext> = {}, sets: readonly ItemSet[] = [], concepts = [...byConcept.values()]): DraftContext =>
  draftCtx({ facts: new Map([...byFact, ...facts.map((f) => [f.id, f] as [string, ItemFact])]), conceptFacts: [...byFact.values(), ...facts],
    sets: new Map(sets.map((s) => [s.id, s])), concepts: new Map(concepts.map((c) => [c.id, c])), ...o });
/** The reasons code rejects one cue for (`quickDrafts`); undefined when it wrote no draft. */
export const reasonsOf = (c: DraftContext, key: string, id: string, q: QuickReply["cues"][number], extra: Partial<QuickTaskInput> = {}) =>
  quickDrafts({ cues: [q] }, quickInput({ ...(key.startsWith("F") ? { factIds: [id] } : key.startsWith("S") ? { setIds: [id] } : { coreIds: [id] }), ...extra }), { L1: "L1", [key]: id }, c).drafts[0]?.reasons;
export const checkFact = (subject: string, relation: string, value: string, qualifier = ""): CheckFact =>
  ({ id: "F-x", type: "property", subject, relation, value, qualifier, direction: "none", system: null, keySlot: "value", anchor: `${subject} ${relation} ${value}` });
