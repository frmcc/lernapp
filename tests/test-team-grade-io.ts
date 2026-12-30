// @suite teamgradeio
// Konzept-Lernen team engine — the graders' role IO (src/lib/grading/team-grade-{io,parse,reads}.ts): parsers, the coalesced split, compose.
/* Pure (in-memory reads, no DB, no model call), statistics fixtures. §1–§3 parsers · §4 coalesced split · §5 elements shown
 * and mapped back · §6–§8 compose: micro, deep (chain, audit, addenda), appeal · §9 no confidence · §10 the pair files assembled. */
import { gradePromptsFor } from "../src/lib/prompts/grade-prompts";
import { dataLine } from "../src/lib/quiz/team-prompts";
import { mathNotationGradingFor } from "../src/lib/prompts/math-prompts";
import { chemNotationGradingFor } from "../src/lib/prompts/chem-prompts";
import { coalescedMembers, gradeIO, splitCoalesced } from "../src/lib/grading/team-grade-io";
import { parseAppealReply, parseDeepReply, parseMastery, parseMicroReply, type MicroReply } from "../src/lib/grading/team-grade-parse";
import { CALL_MAX_IMAGES, imageShares, marksBack, shownElements, type GradeAttempt, type GradeCard, type GradeItem, type GradeReads } from "../src/lib/grading/team-grade-reads";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { ItemElement, ItemSecret, LexiconTerm } from "../src/lib/concepts/concept-item-types";
import type { ItemConcept, ItemFact } from "../src/lib/quiz/team-items-reads";
import type { TypedCard } from "../src/lib/concepts/concept-facts";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const head = (s: string) => s.trim().slice(0, 120);

// §1 micro parser
console.log("§1 micro parser");
{
  const raw = `===GRADE_START===
**Q:** Q2
TRANSCRIPT: -
E1: present | „je mehr Leute, desto kleiner der SE“
E2: wrong | "die Streuung der Einzelwerte"
E3: absent
CONFUSION: Standardabweichung | "die Streuung der Einzelwerte"
NOTE: Statt der Mittelwerte nennst du die Einzelwerte.
===GRADE_END===
===GRADE_START===
Q: 1
E1: present | "Wurzel der Varianz"
E2: maybe | "egal"
CONFUSION: -
NOTE: -
===GRADE_END===
===GRADE_START===
Q: Q2
E1: absent
===GRADE_END===
===GRADE_START===
E1: absent
===GRADE_END===
===GRADE_START===
Q: Q3`;
  const p = parseMicroReply(raw);
  const [q2, q1] = p.value.grades;
  check("blocks keyed by Q, decorated labels read, a bare „1“ is Q1", p.ok && eq(p.value.grades.map((g) => g.q), ["Q2", "Q1"]));
  check("marks with quotes of either style; absent carries no quote", eq(q2.marks, [
    { id: "E1", mark: "present", quote: "je mehr Leute, desto kleiner der SE" }, { id: "E2", mark: "wrong", quote: "die Streuung der Einzelwerte" }, { id: "E3", mark: "absent", quote: null },
  ]));
  check("CONFUSION partner and quote; „-“ is none", eq(q2.confusion, { partner: "Standardabweichung", quote: "die Streuung der Einzelwerte" }) && q1.confusion === null);
  check("NOTE kept; „-“ is none (also TRANSCRIPT)", q2.note?.startsWith("Statt der") === true && q1.note === null && q2.transcript === null);
  check("an unknown mark reads absent, with a warning", q1.marks[1].mark === "absent" && p.warnings.some((w) => w.includes("unknown mark")));
  check("a repeated Q keeps its first block; one without Q is dropped", p.value.grades.length === 2 && p.warnings.some((w) => w.includes("repeated")) && p.warnings.some((w) => w.includes("without Q")));
  check("an unclosed block: truncated", p.truncated);
  check("no block → not ok", !parseMicroReply("Hier ist meine Bewertung: alles richtig.").ok);
}

// §2 deep parser
console.log("§2 deep parser");
{
  const block = (q: string, extra = "") => `===ASSESSMENT_START===
Q: ${q}
TRANSCRIPT: -
E1: present | "die Varianz ist die mittlere quadrierte Abweichung"
E2: partial | „nimmt mit n ab“
E3: absent
RECALL: 2
OP: pass
OP_WHY: Er grenzt beide Maße über ihre Einheit ab.
CORE_GAP: yes | "die SD ist die Varianz geteilt durch n" | hält die SD für Varianz/n
CONFUSED_WITH: -
CONTRADICTS_PAGE:
- "die SD ist die Varianz geteilt durch n" | "Die Standardabweichung ist die Wurzel aus der Varianz" [S. 3]
- "in Quadrateinheiten" | "hat dieselbe Einheit wie die Messwerte" (S. 3)
PROBLEM: no
POINTS: -
MASTERY: 85 %
NEXT_FOCUS: Abgrenzung SD vs. Standardfehler prüfen.
RETRY: -
${extra}FEEDBACK:
- Geschätzte Beherrschung dieser Aufgabe: 85 %
- Was eine gute Antwort zeigen müsste:
  - Varianz und SD
- Fachliches Feedback an den Studenten:
  - Die SD hat die Einheit der Messwerte (S. 3).
===ASSESSMENT_END===`;
  const p = parseDeepReply(block("Q1"), ["Q1"]);
  const a = p.value.assessments[0];
  check("an ASSESSMENT with every field", p.ok && a.q === "Q1" && a.recall === 2 && a.op === "pass" && a.mastery === 85 && a.retry === null && a.points === null);
  check("marks present / partial / absent", eq(a.marks.map((m) => m.mark), ["present", "partial", "absent"]) && a.marks[1].quote === "nimmt mit n ab");
  check("CORE_GAP yes with its quote and the misconception", eq(a.coreGap, { quote: "die SD ist die Varianz geteilt durch n", note: "hält die SD für Varianz/n" }));
  check("CONTRADICTS_PAGE: one line each, both quotes, the page", eq(a.contradictions, [
    { answerQuote: "die SD ist die Varianz geteilt durch n", pageQuote: "Die Standardabweichung ist die Wurzel aus der Varianz", page: 3 },
    { answerQuote: "in Quadrateinheiten", pageQuote: "hat dieselbe Einheit wie die Messwerte", page: 3 },
  ]));
  check("FEEDBACK kept whole", a.feedback.startsWith("- Geschätzte Beherrschung") && a.feedback.includes("(S. 3)") && a.nextFocus?.startsWith("Abgrenzung") === true);
  check("PROBLEM yes — its reason", parseDeepReply(block("Q1").replace("PROBLEM: no", "PROBLEM: yes — mehrdeutig, zwei Antworten vertretbar"), ["Q1"]).value.assessments[0].problem?.note === "mehrdeutig, zwei Antworten vertretbar");
  check("MASTERY „- (…)“ → null, „**72**“ → 72, „100 %“ → 100", parseMastery("- (Skizze 1 unleserlich)") === null && parseMastery("**72**") === 72 && parseMastery("100 %") === 100 && parseMastery("") === null);
  const chain = parseDeepReply([block("Q1"), block("Q3")].join("\n"), ["Q1", "Q2", "Q3"]);
  check("a chain's missing step is a missing key (the :r1 asks it)", chain.ok && eq(chain.missingKeys, ["Q2"]));
  check("a single answer's block without Q reads as its Q1", parseDeepReply(block("Q1").replace("Q: Q1\n", ""), ["Q1"]).value.assessments[0]?.q === "Q1");
  check("POINTS read with a RUBRIC", parseDeepReply(block("Q1").replace("POINTS: -", "POINTS: 5,5"), ["Q1"]).value.assessments[0].points === 5.5);
}

// §3 appeal parser
console.log("§3 appeal parser");
{
  const raw = `===APPEAL_START===
VERDICT: raise
E1: present | "Wurzel aus der Varianz"
E2: absent
PAGE_SUPPORT: "dieselbe Einheit wie die Messwerte" | "hat dieselbe Einheit wie die Messwerte" [S. 3]
CARD_WRONG: yes
PATCH:
- F2 | TEXT: Die SD hat dieselbe Einheit wie die Messwerte | ANCHOR: "Die Standardabweichung hat dieselbe Einheit wie die Messwerte." [S. 3]
- -
NOTE: „Deine Antwort nennt die Wurzel aus der Varianz (S. 3).“
===APPEAL_END===`;
  const p = parseAppealReply(raw);
  check("VERDICT, re-marks, CARD_WRONG", p.ok && p.value.verdict === "raise" && p.value.cardWrong && eq(p.value.marks.map((m) => m.mark), ["present", "absent"]));
  check("PAGE_SUPPORT: his claim, the page quote, the page", eq(p.value.pageSupport, { answerQuote: "dieselbe Einheit wie die Messwerte", pageQuote: "hat dieselbe Einheit wie die Messwerte", page: 3 }));
  check("PATCH lines kept raw for resolve; a „-“ line dropped", p.value.patches.length === 1 && p.value.patches[0].startsWith("F2 | TEXT:"));
  check("NOTE unquoted", p.value.note === "Deine Antwort nennt die Wurzel aus der Varianz (S. 3).");
  check("an unusable VERDICT or no block: no reply", !parseAppealReply(raw.replace("VERDICT: raise", "VERDICT: erhöhen")).ok && !parseAppealReply("keep").ok);
}

// §4 coalesced members and split
console.log("§4 coalesced members and split");
const task = <I,>(id: string, role: TaskRecord["role"], input: I, o: Partial<TaskRecord<I>> = {}): TaskRecord<I> => ({
  id, runId: "run1", userId: "u1", key: `gr:${(input as { attemptId?: string }).attemptId ?? id}`, role, tier: null, groupKey: "grade", priorityClass: 0, priority: 30, status: "running",
  deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null, servedModel: null,
  notBefore: null, leadTaskId: null, ...o,
});
{
  const [t1, t2, t3] = ["t1", "t2", "t3"].map((id) => task(id, "grader_micro", { attemptId: `a-${id}` }));
  check("members: each once, by task id", eq(coalescedMembers(t3, [t1, t3, t2]).map((t) => t.id), ["t1", "t2", "t3"]) && eq(coalescedMembers(t2, null).map((t) => t.id), ["t2"]));
  const reply: MicroReply = { grades: [{ q: "Q1", transcript: null, marks: [], confusion: null, note: null, verdict: null }, { q: "Q3", transcript: null, marks: [], confusion: null, note: null, verdict: null }] };
  const shares = splitCoalesced(reply, t2, [t3, t1]);
  check("a member without its block gets no share", eq([...shares.keys()], ["t1", "t3"]));
  check("a share carries its positional key and every block", shares.get("t3")?.q === "Q3" && shares.get("t3")?.grades.length === 2);
}

// §5 elements shown and mapped back
console.log("§5 elements shown and mapped back");
const el = (id: string, text: string, o: Partial<ItemElement> = {}): ItemElement => ({ id, text, factIds: [], core: false, kind: "fact", ...o });
{
  const els = ["S2:E1", "S2:E2", "S2:E3", "S2:E4"].map((id, i) => el(id, `Punkt ${i + 1}`));
  const shown = shownElements(els);
  check("a grade shows E1…En in item order, the original id kept", eq(shown.map((e) => [e.id, e.original]), [["E1", "S2:E1"], ["E2", "S2:E2"], ["E3", "S2:E3"], ["E4", "S2:E4"]]));
  const seeds = ["a1", "a2", "a3", "a4", "a5"].map((s) => shownElements(els, s).map((e) => e.original).join(","));
  check("an audit's order: a seeded permutation, stable, never the item's own", seeds.every((o) => o !== els.map((e) => e.id).join(","))
    && eq(shownElements(els, "a3").map((e) => e.original), shownElements(els, "a3").map((e) => e.original)) && seeds.every((o) => eq(o.split(",").sort(), els.map((e) => e.id).sort())));
  const audit = shownElements(els, "a2");
  const back = marksBack([{ id: "E1", mark: "present", quote: "x" }, { id: "E9", mark: "absent", quote: null }], audit);
  check("marks map back to their original ids", back[0].id === audit[0].original && back[1].id === "E9");
}

// §6–§9 compose on in-memory reads
const NOW = new Date("2026-10-14T08:00:00Z");
const fact = (id: string, conceptId: string, text: string, anchor: string, page: number, o: Partial<ItemFact> = {}): ItemFact => ({
  id, conceptId, lectureId: "L1", moduleCode: "M5", sourceId: "src1", page, type: "definition", facet: "definition", tier: "T1", status: "verified", subject: text.split(":")[0],
  relation: "", value: text.split(":")[1]?.trim() ?? "", qualifier: "", direction: "none", system: null, variant: null, keySlot: "subject", persons: null, setId: null, pos: null,
  accept: [], anchor, text, unsuitable: [], verifiedBy: "pro", teachable: true, ...o,
} as ItemFact);
const FACTS = [
  fact("f-var", "c-var", "Varianz: mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung.", 2),
  fact("f-sd", "c-sd", "Standardabweichung: Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.", 3),
  fact("f-unit", "c-sd", "Standardabweichung: dieselbe Einheit wie die Messwerte", "Die Standardabweichung hat dieselbe Einheit wie die Messwerte.", 3),
  fact("f-se", "c-se", "Standardfehler: Streuung des Mittelwerts über Stichproben", "Der Standardfehler ist die Streuung des Mittelwerts über viele Stichproben.", 5),
];
const concept = (id: string, name: string, partners: ItemConcept["partners"] = []): ItemConcept =>
  ({ id, name, kind: "Definition", kern: true, lectureId: "L1", moduleCode: "M5", semester: 3, subjectMain: "Statistik II", cardRev: 1, partners });
const CONCEPTS = [concept("c-sd", "Standardabweichung", [{ id: "c-se", name: "Standardfehler", feature: "streut über Stichproben" }]), concept("c-se", "Standardfehler"), concept("c-var", "Varianz")];
const typed = (conceptId: string, name: string, ids: string[]): GradeCard => ({
  kind: "typed", facts: new Map(FACTS.filter((f) => ids.includes(f.id)).map((f) => [f.id, { id: f.id, text: f.text, page: f.page, anchor: f.anchor, facet: "definition", tier: "T1", status: "verified", teachable: true }])),
  card: { v: 2, rev: 1, kind: "Definition", name, tier: "T1", kern: true, facets: [{ facet: "definition", factIds: ids }], empty: [], sets: [], contrasts: [], pages: [], pending: { figure: [], unverified: [] }, seeAlso: [] } as TypedCard,
});
const term = (id: string, ownerId: string, label: string, forms: string[] = []): LexiconTerm => ({ id, ownerKind: "concept", ownerId, label, forms: [label, ...forms], slotType: "term" });
const item = (id: string, family: GradeItem["family"], text: string, secret: ItemSecret, o: Partial<GradeItem> = {}): GradeItem => ({
  id, family, lane: "breadth", form: null, depth: null, operation: null, cardKind: "Definition", text, secret, targets: { facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null },
  conceptId: "c-sd", lectureId: "L1", moduleCode: "M5", cardRev: 1, gradingMode: "grounded", holdout: false, status: "live", ...o,
});
/** An answer as the composers read it; every one tapped „sicher“ (§9). */
const attempt = (id: string, itemId: string, answerText: string, o: Partial<GradeAttempt> = {}): GradeAttempt => ({
  id, itemId, rundeId: "R1", stepId: null, answerText, payload: {}, sketches: [], cardRev: 1, status: "pending", gaveUp: false, elements: [],
  confidence: "sure", ...o,
} as GradeAttempt);
const SD_ELEMENTS = [el("E1", "Die SD ist die Wurzel aus der Varianz", { factIds: ["f-sd"], core: true }), el("E2", "Sie hat dieselbe Einheit wie die Messwerte", { factIds: ["f-unit"] })];
const ITEMS = [
  item("i-fwd", "forward_cue", "Standardabweichung — was ist sie? Ein Satz.", { family: "forward_cue", elements: SD_ELEMENTS }),
  item("i-st", "statement", "Die Standardabweichung ist die Varianz geteilt durch n.", { family: "statement", verdict: "false", factId: "f-sd", mutation: "number_other", correction: { text: "Wurzel", factIds: ["f-sd"] }, elements: [SD_ELEMENTS[0]] }),
  item("i-rc", "reverse_cue", "Wie heißt die Wurzel aus der Varianz?", { family: "reverse_cue", key: { label: "Standardabweichung", ownerId: "f-sd", slotType: "term", accept: [{ form: "Standardabweichung", origin: "key" }, { form: "SD", origin: "page" }], pending: ["Wurzelstreuung"] } }),
  item("i-deep", "deep", "Grenze die Standardabweichung vom Standardfehler ab.", { family: "deep", ruleOut: "c-se", elements: [
    el("E1", "Die SD ist die Wurzel aus der Varianz", { factIds: ["f-sd"], core: true }), el("E2", "Der SE streut über Stichproben", { factIds: ["f-se"], core: true }),
    el("E3", "begründet, warum der SE mit n sinkt", { kind: "reasoning" }), el("E4", "schließt den Standardfehler als Streuung der Einzelwerte aus", { kind: "rule_out", core: true }),
  ] }, { lane: "depth", depth: 2, form: "contrast", operation: "differentiation", cardRev: 1 }),
  item("i-chain", "chain", "Studie zum Standardfehler", { family: "chain", steps: [
    { id: "S1", text: "Welche Größe schätzt der Standardfehler?", elements: [el("E1", "die Streuung des Mittelwerts", { factIds: ["f-se"], core: true })] },
    { id: "S2", text: "Was geschieht mit ihm bei größerem n?", elements: [el("E1", "er sinkt", { core: true, kind: "reasoning" }), el("E2", "Wurzel-n-Gesetz", { kind: "reasoning" })] },
    { id: "S3", text: "Was folgt daraus für die Planung?", elements: [el("E1", "größere Stichproben", { core: true, kind: "reasoning" })] },
  ] }, { lane: "depth", depth: 3, form: "chain", conceptId: "c-se" }),
];
const ATTEMPTS = [
  attempt("a1", "i-fwd", "Die SD ist die Wurzel aus der Varianz.", { sketches: [{ label: "", data: "aGk=", mimeType: "image/png" }] }),
  attempt("a2", "i-st", "weil die SD die Wurzel aus der Varianz ist", { payload: { verdict: false }, codeResult: { verdict: "correct", truth: false, chosen: false, mutation: "number_other", correction: null } }),
  attempt("a3", "i-rc", "Wurzelstreuung", { confidence: null }),
  attempt("a4", "i-fwd", "schon bewertet", { status: "graded" }),
  attempt("d1", "i-deep", "Die SD ist die Wurzel aus der Varianz, der SE die Streuung der Mittelwerte.", { grader: "deep", confidence: "sure" }),
  attempt("c1", "i-chain", "die Streuung des Mittelwerts", { stepId: "S1", grader: "deep" }),
  attempt("c2", "i-chain", "er sinkt mit Wurzel n", { stepId: "S2", grader: "deep" }),
];
let CHEM = false;
const onPage = (page: number) => FACTS.filter((f) => f.page === page).map((f) => f.anchor).join("\n");
const READS: GradeReads = {
  attempts: async (_u, ids) => ids.flatMap((id) => ATTEMPTS.filter((a) => a.id === id)),
  chainSteps: async (_u, a) => ATTEMPTS.filter((x) => x.itemId === a.itemId && x.stepId),
  item: async (_u, id) => ITEMS.find((i) => i.id === id) ?? null,
  lecture: async () => ({ id: "L1", title: "Streuungsmaße", summary: "Varianz, Standardabweichung und Standardfehler.", notation: "SD, SE, n" }),
  facts: async (_u, ids) => FACTS.filter((f) => ids.includes(f.id)),
  concepts: async (_u, ids) => CONCEPTS.filter((c) => ids.includes(c.id)),
  card: async (_u, id) => (id === "c-sd" ? typed("c-sd", "Standardabweichung", ["f-sd", "f-unit"]) : id === "c-se" ? typed("c-se", "Standardfehler", ["f-se"]) : null),
  citedPages: async (_u, ids) => [...new Set(FACTS.filter((f) => ids.includes(f.id)).map((f) => f.page))]
    .map((page) => ({ sourceId: "src1", page, label: null, title: `Folie ${page}`, text: onPage(page), factIds: [] })),
  pageTexts: async (_u, _s, pages) => new Map(pages.map((p) => [p, `Seite ${p}: ${onPage(p)}`])),
  lexicon: async () => ({ moduleCode: "M5", terms: [term("t-sd", "c-sd", "Standardabweichung", ["SD"]), term("t-se", "c-se", "Standardfehler", ["SE"]), term("t-var", "c-var", "Varianz")] }),
  chem: async () => CHEM,
};
const RUN: RunRecord = { id: "run1", userId: "u1", kind: "grade", status: "running", jobId: null, periodKey: "runde:R1", language: "german", subjectMain: "Statistik II", priorityClass: 0, callCap: 40, callCount: 0, input: {} };
const ctxOf = (o: Partial<ComposeContext> = {}): ComposeContext => ({
  userId: "u1", language: "german", now: NOW, run: RUN, pdf: async () => Buffer.alloc(0), pageTexts: async () => new Map(), formatReminder: false, onlyKeys: null, coalesced: null, ...o,
});
const io = gradeIO(READS);
const userText = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[image]")).join("\n");
const composed: { name: string; call: ComposedCall }[] = [];

async function composeChecks() {
  console.log("§6 micro compose");
  {
    const [t1, t2, t3, t4] = [["tb", "a1", "forward"], ["tc", "a2", "reason"], ["ta", "a3", "term"], ["td", "a4", "forward"]].map(([id, attemptId, type]) => task(id, "grader_micro", { attemptId, type }));
    const call = await io.micro.compose(ctxOf({ coalesced: [t1, t3, t4] }), t2);
    composed.push({ name: "micro", call });
    const text = userText(call);
    check("Q keys by task id; a graded answer is left out", eq(call.keyMap, { Q1: "a3", Q2: "a1", Q3: "a2" }), call.keyMap);
    check("each answer behind the data line, in its ANSWER block", text.split(dataLine("answer", "german")).length === 4 && text.includes("===ANSWER_START===\nQ: Q3\nStimmt nicht. weil die SD"));
    check("TYPE per answer; a term's key as E1 with forms and anchor", text.includes("TYPE: term") && text.includes("- E1 core: Standardabweichung (SD) („Die Standardabweichung ist die Wurzel aus der Varianz.“ S. 3)"));
    check("elements with core flags and anchors; CONFUSIONS", text.includes("- E2: Sie hat dieselbe Einheit wie die Messwerte („Die Standardabweichung hat dieselbe Einheit") && text.includes("- Standardfehler — streut über Stichproben"));
    const parts = call.request.contents[0].parts;
    const cap = parts.findIndex((p) => "text" in p && p.text === "Q2 — Skizze 1");
    check("a sketch follows its answer behind its caption", cap > 0 && "inlineData" in parts[cap + 1]);
    check("the micro prompt and the language line", call.request.config.systemInstruction.includes("===GRADE_START===") && call.request.config.systemInstruction.includes("Deutsch"));
    const en = userText(await io.micro.compose(ctxOf({ language: "english" }), t2));
    check("English: the data line and „False.“ before a statement's reason", en.includes("The following is the student's answer") && en.includes("False. weil"));
    let threw = false;
    try { await io.micro.compose(ctxOf(), t4); } catch { threw = true; }
    check("a call with no pending answer throws (never an empty call)", threw);
  }

  console.log("§7 deep compose");
  {
    const t = task("td1", "grader_deep", { attemptId: "d1" });
    const call = await io.deep.compose(ctxOf(), t);
    composed.push({ name: "deep", call });
    const text = userText(call);
    check("TASK fields", ["CONCEPT: Standardabweichung", "DEPTH: 2", "FORM: contrast", "OPERATION: differentiation", "RULE_OUT: Standardfehler"].every((s) => text.includes(s)) && !text.includes("EXAM_MODE"));
    check("CARD with fact keys; FACTS with page and anchor", text.includes("- [F1 · S. 3] Standardabweichung: Wurzel aus der Varianz") && /F2 \[S\. 5\]: Standardfehler: .* — „Der Standardfehler/.test(text));
    check("PARTNER_CARDS: the rule-out partner's card", /===PARTNER_CARDS_START===\nNAME: Standardfehler/.test(text));
    check("PAGES behind the slide-text data line", text.includes(`${dataLine("page", "german")}\n===PAGES_START===\n[S. 3] Folie 3`));
    check("ELEMENTS: fact keys and core, reasoning and rule-out labelled", ["- E1 [F1] core: Die SD", "- E2 [F2] core: Der SE", "- E3 reasoning: begründet", "- E4 rule_out: schließt"].every((s) => text.includes(s)));
    check("keyMap: Q1 → the answer, F-keys → facts", call.keyMap?.Q1 === "d1" && call.keyMap?.F1 === "f-sd" && call.keyMap?.F2 === "f-se");
    const sys = call.request.config.systemInstruction;
    check("the deep prompt + maths addendum", sys.includes("===ASSESSMENT_START===") && sys.includes(head(mathNotationGradingFor("german"))));
    const audit = await io.audit.compose(ctxOf(), task("au", "grader_audit", { attemptId: "d1" }));
    const order = (c: ComposedCall) => [...userText(c).matchAll(/^- E\d+(?: \[[^\]]*\])?(?: [a-z_ ]+)?: (.+)$/gm)].map((m) => m[1]);
    check("the audit shows the same elements in its own order (seeded by the answer)", eq([...order(audit)].sort(), [...order(call)].sort()) && !eq(order(audit), order(call)), order(audit));

    const chain = await io.deep.compose(ctxOf(), task("tc", "grader_deep", { attemptId: "c2", chain: ["c1", "c2"] }));
    composed.push({ name: "chain", call: chain });
    const ct = userText(chain);
    check("a chain: one call, a STEP per answered step, the unreached one never shown", (ct.match(/===STEP_START===/g) ?? []).length === 2 && ct.includes("Q: Q2\nQUESTION: Was geschieht") && !ct.includes("Planung"));
    check("a chain: keyMap Q per step answer", chain.keyMap?.Q1 === "c1" && chain.keyMap?.Q2 === "c2");
    check("a chain's parse expects its answered steps", eq(io.deep.parse("x", task("tc", "grader_deep", { attemptId: "c2", chain: ["c1", "c2"] })).missingKeys, ["Q1", "Q2"]));
    const narrowed = io.deep.narrow?.(task("tc", "grader_deep", { attemptId: "c2", chain: ["c1", "c2"] }), ["Q2"]);
    check("narrow: the same role and input (the executor names the :r1)", narrowed?.role === "grader_deep" && eq(narrowed?.input, { attemptId: "c2", chain: ["c1", "c2"] }));
    const r1 = await io.deep.compose(ctxOf({ onlyKeys: ["Q2"] }), task("tc:r1", "grader_deep", { attemptId: "c2", chain: ["c1", "c2"] }));
    check("D47: ≤ CALL_MAX_IMAGES (20) images a call — all when they fit, else one per step in turn from the last step", CALL_MAX_IMAGES === 20 && eq(imageShares([6, 1, 6]), [6, 1, 6])
      && eq(imageShares([6, 6, 6, 6]), [5, 5, 5, 5]) && eq(imageShares([10, 10, 10]), [6, 7, 7]) && eq(imageShares([0, 25]), [0, 20]), imageShares([10, 10, 10]));
    const sk = (n: number) => Array.from({ length: n }, () => ({ label: "", data: "aGk=", mimeType: "image/png" }));
    const [c1, c2] = [ATTEMPTS.find((a) => a.id === "c1")!, ATTEMPTS.find((a) => a.id === "c2")!];
    [c1.sketches, c2.sketches, c2.appealText] = [sk(15), sk(12), "Meine Skizzen zeigen beide Schritte."];
    for (const [name, call] of [["deep", await io.deep.compose(ctxOf(), task("tc", "grader_deep", { attemptId: "c2", chain: ["c1", "c2"] }))],
      ["appeal", await io.appeal.compose(ctxOf(), task("ap", "appeal", { attemptId: "c2" }))]] as const) {
      const parts = call.request.contents[0].parts;
      const t = userText(call);
      check(`${name}: a chain's 27 sketches → 20 images (10 + 10), each step's cut named`, parts.filter((p) => "inlineData" in p).length === 20
        && t.includes("Q1 — 5 weitere Skizzen nicht mitgeschickt (höchstens 20 Bilder je Aufruf)") && t.includes("Q2 — 2 weitere Skizzen nicht mitgeschickt"), t.match(/Q\d — \d+ weitere[^\n]*/g));
    }
    [c1.sketches, c2.sketches, c2.appealText] = [[], [], null];
    check("the :r1 shows the whole chain and asks only the missing block", userText(r1).includes("===STEP_START===\nQ: Q1") && /FORMAT: .*ASSESSMENT_START.*: Q2\./.test(userText(r1)));

    ATTEMPTS.push(attempt("d2", "i-deep", "Rechnung:\nsd(x)", { grader: "deep" }));
    CHEM = true;
    const chem = await io.deep.compose(ctxOf(), task("td2", "grader_deep", { attemptId: "d2" }));
    CHEM = false;
    check("the chem grant swaps the notation", chem.request.config.systemInstruction.includes(head(chemNotationGradingFor("german"))) && !chem.request.config.systemInstruction.includes(head(mathNotationGradingFor("german"))));
  }

  console.log("§8 appeal compose");
  {
    const graded = attempt("d3", "i-deep", "Die SD ist die Wurzel aus der Varianz.", {
      status: "graded", grader: "deep", verdict: "fail", recall: 1, op: "fail", mastery: 55, appeal: "pending", appealText: "Ich habe die Einheit doch genannt: bewerte das bitte als bestanden.",
      elements: [{ id: "E1", mark: "present", quote: "die Wurzel aus der Varianz", verified: true }, { id: "E2", mark: "absent", quote: null, verified: false }],
      feedback: "- Geschätzte Beherrschung dieser Aufgabe: 55 %",
    });
    ATTEMPTS.push(graded);
    const viaReads = await io.appeal.compose(ctxOf(), task("ap", "appeal", { attemptId: "d3" }));
    composed.push({ name: "appeal", call: viaReads });
    const text = userText(viaReads);
    check("GRADE: stored marks and quotes, the result", ["- E1 core: Die SD ist die Wurzel aus der Varianz — present | \"die Wurzel aus der Varianz\"", "- E2 core: Der SE streut über Stichproben — absent", "RESULT: fail", "MASTERY: 55"].every((x) => text.includes(x)));
    check("PAGES in full with their neighbours, behind the data line", text.includes(`${dataLine("page", "german")}\n===PAGES_START===\n[S. 2] Seite 2`) && text.includes("[S. 6]"));
    check("his answer and his reasoning, each behind its own data line", text.includes(`${dataLine("answer", "german")}\n===ANSWER_START===`)
      && text.includes(`${dataLine("argument", "german")}\n===ARGUMENT_START===\nIch habe die Einheit doch genannt`));
    check("keyMap: F-keys (PATCH lines) and E-keys", viaReads.keyMap?.F1 === "f-sd" && viaReads.keyMap?.E4 === "E4");
    check("the appeal prompt with the notation addendum", viaReads.request.config.systemInstruction.includes("===APPEAL_START==="));
  }

  console.log("§9 no request carries confidence");
  {
    const CONF = /\b(sure|unsure|guess|geraten|unsicher|sicher|confidence|CONFIDENCE|Konfidenz)\b/i;
    for (const c of composed) check(`${c.name}: his confidence („sicher“) never reaches the grader`, !CONF.test(userText(c.call)), CONF.exec(userText(c.call))?.[0]);
  }
}

// §10 the pair files are assembled
console.log("§10 the pair files are assembled");
check("concept_micro_grade, concept_deep_grade, concept_appeal assembled (DE and EN)", (["german", "english"] as const).every((l) => ["concept_micro_grade", "concept_deep_grade", "concept_appeal"]
  .every((k) => ((gradePromptsFor(l) as Record<string, unknown>)[k] as string | undefined ?? "").length > 1000)));

void composeChecks().catch((err: unknown) => { failures++; console.error(`  ✗ FAIL compose threw — ${err instanceof Error ? err.stack : String(err)}`); }).then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nteamgradeio: all checks passed");
});
