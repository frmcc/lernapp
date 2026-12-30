// @suite conceptmock
// Konzept-Lernen team engine — the holdout author's parser, composer and re-ask over fake reads (no database, no model; statistics only).
// Second file of `npm run test:conceptmock`; the holdout reducer on a database: tests/test-concept-mock-5.ts.
/*
 * Pinned (book §7.12, §5.4.8; K-E2, SK12-13; the P12 PROMPT CONTRACT): §1 the parser's ITEM blocks by SLOT H# (decorated,
 * truncated, repeated, unknown, incomplete, a FAMILY carried as written) and the ONE `:r1`; §3 the composer's blocks, code's
 * family per format, skipped slots, the pinned key space, an `:r1`'s view, what is never sent, the system order, the throw.
 */
// SECTIONS (grep "^// §"):
//   §1 parser and re-ask · §2 the world · §3 composer

import { CONCEPT_DEPTH_FORMS } from "../src/lib/prompts/quiz-concept-depth-forms.prompt";
import { CONCEPT_KIND_FORMS } from "../src/lib/prompts/quiz-concept-kind-forms.prompt";
import { STUDENT_CONTEXT_DE } from "../src/lib/prompts/quiz-prompts";
import { mockSlotId, type MockSlot } from "../src/lib/concepts/concept-mocks";
import type { ExamFormat } from "../src/lib/concepts/concept-profile";
import type { ComposedCall } from "../src/lib/concepts/concept-team-types";
import { fieldValue, readFields } from "../src/lib/concepts/concept-blocks";
import { parseHoldoutReply } from "../src/lib/quiz/team-exam-parse";
import { holdoutIOs, holdoutKeys, reaskHoldout } from "../src/lib/quiz/team-exam-io";
import { holdoutScope, type BankStem, type HoldoutMock, type HoldoutReads, type HoldoutTaskInput } from "../src/lib/quiz/team-exam-reads";
import type { DepthLecture } from "../src/lib/quiz/team-depth-reads";
import type { ItemFact } from "../src/lib/quiz/team-items-reads";
import { ALPHA, COV, LEXICON, MED, PAGES, RANGE, SCALES, SD, VAR, concept, ctxOf, eq, fact, taskOf, texts, throwsAsync } from "./team-items-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const B = (fields: string[]) => ["===ITEM_START===", ...fields, "===ITEM_END==="].join("\n");

// §1 parser and re-ask
console.log("parser: ITEM by SLOT H#, the family union, FAMILY as written");
{
  const IN = { mockId: "M-1", slotIds: Array.from({ length: 9 }, (_, i) => `fact:f${i + 1}`), factIds: [] } as HoldoutTaskInput;
  const good = [
    B(["SLOT: H1", "FAMILY: sc", "STEM: Welches Streuungsmaß mittelt die quadrierten Abweichungen?", "KEY: Varianz", "DISTRACTOR_1: K1 | Kovarianz", "WHY_1: Die Kovarianz beschreibt zwei Variablen. [F4]",
      "DISTRACTOR_2: **K2** (Spannweite) | „Spannweite“", "WHY_2: Die Spannweite nutzt nur zwei Werte. [F2]"]),
    B(["**SLOT:** H2", "- FAMILY: Statement", "**BASIS:** true", "STATEMENT: „Der Median ist weitgehend robust gegenüber Ausreißern.“", "CORRECTION: Er ist weitgehend robust. [F5]"]),
    B(["SLOT: [H4]", "FAMILY: reverse", "TEXT: Wie heißt die Wurzel aus der Varianz?", "ALT: Sigma ; -", "KEY_ALT: -"]),
    B(["SLOT: H5", "FAMILY: forward", "TEXT: Was misst die Spannweite? Ein Satz.", "ALT: -", "KEY_ALT: -"]),
    B(["SLOT: H6", "FAMILY: set", "TEXT: Nennen Sie die vier Skalenniveaus in der richtigen Reihenfolge.", "ALT: -", "KEY_ALT: nominal scale ; - ; interval scale ; ratio scale"]),
    B(["SLOT: H8 (case)", "FAMILY: deep", "FORM: Vignette", "OPERATION: Vignette (Zuordnung)", "ANGLE: Stichprobengröße", "RULE_OUT: P1 (Standardabweichung)", "ELEMENTS:",
      "- E1 [F7] core: sinkt mit wachsendem n", "- E2 [F6] assign: Standardfehler", "rule_out: schließt Standardabweichung aus mit Merkmal Streuung der Einzelwerte [F1]",
      "TEXT: Zwei Teams ziehen Stichproben verschiedener Größe. Welcher Kennwert erfasst die Enge ihrer Mittelwerte?"]),
    B(["SLOT: H9", "FAMILY: statement", "BASIS: K4 (number_shift)", "STATEMENT: Cronbachs Alpha der Skala beträgt .68.", "CORRECTION: Es sind .91. [F8]"]),
  ].join("\n");
  const p = parseHoldoutReply(good, IN), at = (k: string) => p.value.items.find((x) => x.key === k);
  check("seven usable blocks, the two slots without one missing", p.ok && eq(p.value.items.map((x) => x.key), ["H1", "H2", "H4", "H5", "H6", "H8", "H9"])
    && eq(p.missingKeys, ["H3", "H7"]) && !p.truncated, [p.value.items.map((x) => x.key), p.missingKeys]);
  check("sc: KEY, each DISTRACTOR's candidate (decorated) and option (unquoted), its WHY", at("H1")?.answer === "Varianz"
    && eq(at("H1")?.distractors.map((d) => [d.candidate, d.text]), [["K1", "Kovarianz"], ["K2", "Spannweite"]]) && /\[F2\]/.test(at("H1")?.distractors[1].why ?? ""), at("H1"));
  check("decorated labels (`**SLOT:**`): BASIS TRUE, the STATEMENT unquoted; „K4 (…)“ → K4",
    at("H2")?.family === "statement" && at("H2")?.basis === "TRUE" && at("H2")?.statement === "Der Median ist weitgehend robust gegenüber Ausreißern." && at("H9")?.basis === "K4", [at("H2"), at("H9")?.basis]);
  check("quick cues: a bracketed SLOT, ALT without „-“, KEY_ALT „-“ none; a list's KEY_ALT per member",
    eq(at("H4")?.alt, ["Sigma"]) && at("H4")?.keyAlt === null && !at("H4")?.keyAlts && at("H5")?.family === "forward"
    && eq(at("H6")?.keyAlts, ["nominal scale", null, "interval scale", "ratio scale"]) && at("H6")?.keyAlt === "nominal scale", [at("H4"), at("H6")?.keyAlts]);
  const d = at("H8");
  check("deep: FORM, OPERATION by label, RULE_OUT's key, the element lines (the contract's rule-out wording)",
    d?.form === "vignette" && d.operation === "vignette" && d.ruleOut === "P1" && eq(d.elements.map((e) => [e.id, e.kind, e.factKeys]), [["E1", "fact", ["F7"]], ["E2", "assign", ["F6"]], [null, "rule_out", ["F1"]]])
    && d.elements[0].core && /^Zwei Teams/.test(d.text), d);
  const cut = parseHoldoutReply(`${good}\n===ITEM_START===\nSLOT: H3\nFAMILY: sc\nSTEM: Welches Maß`, IN);
  check("a truncated last block: dropped, missing, `truncated`", cut.truncated && cut.missingKeys.includes("H3") && cut.value.items.length === 7, cut.missingKeys);
  const rep = parseHoldoutReply([B(["SLOT: H4", "FAMILY: reverse", "TEXT: erste Fassung"]), B(["SLOT: H4", "FAMILY: reverse", "TEXT: zweite Fassung"])].join("\n"), IN);
  check("a repeated slot keeps its first block", rep.value.items.length === 1 && rep.value.items[0].text === "erste Fassung" && rep.warnings.some((w) => /H4: repeated/.test(w)), rep);
  const three = { ...IN, slotIds: IN.slotIds.slice(0, 3) };
  const unknown = parseHoldoutReply([B(["SLOT: H9", "FAMILY: reverse", "TEXT: x"]), B(["SLOT: H0", "FAMILY: reverse", "TEXT: x"]), B(["SLOT: H2", "FAMILY: reverse", "TEXT: y"])].join("\n"), three);
  check("an unknown H9 (3 slots) and H0 dropped with warnings", eq(unknown.value.items.map((x) => x.key), ["H2"]) && unknown.warnings.filter((w) => /no slot of this call/.test(w)).length === 2
    && eq(unknown.missingKeys, ["H1", "H3"]), unknown);
  const lacking = parseHoldoutReply([
    B(["SLOT: H1", "FAMILY: sc", "STEM: Welches Maß?", "KEY: Varianz"]), B(["SLOT: H2", "FAMILY: statement", "STATEMENT: Der Median ist robust."]),
    B(["SLOT: H3", "FAMILY: deep", "FORM: vignette", "TEXT: Zwei Teams …"]), B(["SLOT: H4", "FAMILY: reverse", "ALT: Sigma"]), B(["SLOT: H5", "FAMILY: Kurzfrage", "TEXT: Was?"]),
    B(["SLOT: H6", "FAMILY: deep", "TEXT: Zwei Teams …", "ELEMENTS:", "- E1 [F1] core: x"]),
  ].join("\n"), IN);
  check("a block missing its family's fields is dropped (sc, statement, deep without ELEMENTS or FORM, a cue); an unknown FAMILY too",
    !lacking.ok && lacking.value.items.length === 0 && lacking.warnings.filter((w) => /incomplete/.test(w)).length === 5 && lacking.warnings.some((w) => /FAMILY Kurzfrage unknown/.test(w)), lacking.warnings);
  const changed = parseHoldoutReply(B(["SLOT: H2", "FAMILY: reverse", "TEXT: Wie heißt das robuste Lagemaß?"]), IN);
  check("a FAMILY the author changed is carried as written", changed.value.items[0]?.family === "reverse", changed.value.items);
  const r1 = parseHoldoutReply(B(["SLOT: H4", "FAMILY: reverse", "TEXT: x"]), { ...IN, onlyKeys: ["h4", "H8"] } as HoldoutTaskInput);
  check("an `:r1` misses only its onlyKeys", eq(r1.missingKeys, ["H8"]), r1.missingKeys);
  check("no ITEM block → not ok, no raw fallback", (() => { const n = parseHoldoutReply("Hier ist meine Probeklausur.", three); return !n.ok && !n.value.items.length && n.missingKeys.length === 3; })());
  // the one targeted re-ask
  const task = { key: "ho:M-1", tier: null, groupKey: "holdout", priorityClass: 3, priority: 0, input: IN };
  const re = reaskHoldout(task, { H1: "s1", H2: "s2", H4: "s4", F1: "f", C1: "f2", K1: "k" }, new Set(["H1"]));
  check("reaskHoldout: `<key>:r1`, onlyKeys = shown H keys unanswered, group and class kept", re?.key === "ho:M-1:r1" && re.role === "author_holdout"
    && eq((re.input as { onlyKeys?: string[] }).onlyKeys, ["H2", "H4"]) && re.groupKey === "holdout" && re.priorityClass === 3 && (re.input as { mockId?: string }).mockId === "M-1", re);
  check("…none for an `:r1` (never `:r2`) or with nothing missing", reaskHoldout({ ...task, key: "ho:M-1:r1" }, { H2: "s2" }, new Set()) === null
    && reaskHoldout(task, { H1: "s1", F1: "f" }, new Set(["H1"])) === null);
}

// §2 the world
// Two statistics lectures and a mock with nine fresh slots.
const SD_H = { ...SD, accept: [...SD.accept, { form: "Streuungswurzel", origin: "verified_equiv" as const }] };
const RANGE_U = { ...RANGE, unsuitable: ["reverse"] };
const sf = (id: string, o: Partial<ItemFact>) => fact(id, { conceptId: "C-sf", lectureId: "L2", page: 4, subject: "Standardfehler", ...o });
const SF_DEF = sf("F-sf-def", { value: "die Streuung der Stichprobenmittelwerte um den Populationsmittelwert", anchor: "Der Standardfehler ist die Streuung der Stichprobenmittelwerte um den Populationsmittelwert." });
const SF_N = sf("F-sf-n", { type: "direction", facet: "direction", relation: "sinkt mit", value: "wachsendem Stichprobenumfang", keySlot: "value", direction: "down",
  anchor: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang." });
const SF_T3 = sf("F-sf-t3", { tier: "T3", type: "property", facet: "conditions", relation: "setzt voraus", value: "unabhängige Ziehungen", keySlot: "value", page: 5,
  anchor: "Der Standardfehler setzt unabhängige Ziehungen voraus." });
const FACTS0 = [SD_H, VAR, COV, RANGE_U, MED, ALPHA, ...SCALES.members, SF_DEF, SF_N, SF_T3];
const CONCEPTS = [
  concept("C-sd", "Standardabweichung", { partners: [{ id: "C-var", name: "Varianz", feature: "die Standardabweichung ist die Wurzel der Varianz" }] }), concept("C-var", "Varianz"),
  concept("C-cov", "Kovarianz"), concept("C-range", "Spannweite"), concept("C-md", "Median"), concept("C-rel", "Reliabilität"), concept("C-sk", "Skalenniveaus"),
  concept("C-sf", "Standardfehler", { kind: "Construct", kern: true, lectureId: "L2", partners: [{ id: "C-sd", name: "Standardabweichung", feature: "Streuung der Mittelwerte statt der Einzelwerte" }] }),
];
const lecture = (id: string, title: string): DepthLecture => ({ id, title, summary: "", notation: "", moduleCode: "M2", subjectMain: "M2 Statistik I", uploadId: `U${id}`, language: "german" });
const LECTURES = [lecture("L1", "VL 3 Streuungsmaße"), lecture("L2", "VL 5 Stichproben")];
const BANK: Record<string, BankStem[]> = {
  L1: [{ id: "B1", text: "Wie heißt die mittlere quadrierte\nAbweichung vom Mittelwert?", factIds: ["F-var"] }, { id: "B2", text: "Welches Lagemaß ist robust?", factIds: ["F-md"] }],
  L2: [{ id: "B3", text: "Warum wird der Standardfehler kleiner, wenn die Stichprobe wächst?", factIds: ["F-sf-n"] }],
};
const slot = (format: ExamFormat, unitKind: MockSlot["unitKind"], unitId: string, points: number, o: Partial<MockSlot> = {}): MockSlot =>
  ({ format, points, unitKind, unitId, itemId: null, fresh: true, ...o });
const SLOTS = [
  slot("sc", "fact", "F-var", 10), slot("mc", "fact", "F-md", 7.5), slot("sc", "fact", "F-cov", 10), slot("open_short", "fact", "F-sd", 12.5), slot("open_short", "fact", "F-range", 12.5),
  slot("open_short", "set", "S-sk", 12.5), slot("calc", "procedure", "P-1", 15), slot("case", "core", "C-sf", 12), slot("kprim", "fact", "F-alpha", 8),
  slot("sc", "fact", "F-pool", 0, { itemId: "I-pool", fresh: false }),
];
const MOCK: HoldoutMock = { id: "M-1", semester: 1, subjectMain: "M2 Statistik I", moduleCode: "M2", examId: "E-1", status: "ready", blueprint: { durationMin: 60, slots: SLOTS } };
const INPUT: HoldoutTaskInput = { mockId: "M-1", slotIds: SLOTS.slice(0, 9).map(mockSlotId), factIds: [] };

/** Fake reads over the world; `mock` replaces the mock. */
function readsOf(mock: HoldoutMock | null = MOCK, FACTS = FACTS0): HoldoutReads {
  const facts = (ids: readonly string[]) => FACTS.filter((f) => ids.includes(f.id));
  const siblings: Record<string, ItemFact[]> = { "F-var": [COV, RANGE], "F-cov": [RANGE] };
  return {
    lecture: async () => null, facts: async (_u, ids) => facts(ids), conceptFacts: async (_u, ids) => FACTS.filter((f) => ids.includes(f.conceptId)),
    concepts: async (_u, ids) => CONCEPTS.filter((c) => ids.includes(c.id)), sets: async (_u, ids) => [SCALES].filter((s) => ids.includes(s.id)), items: async () => [],
    lexicon: async () => LEXICON, definitions: async () => new Map(), recentStems: async () => new Map(), meantAnswer: async () => null,
    mutationContexts: async (_u, fs) => new Map(fs.map((f) => [f.id, { siblings: siblings[f.id] ?? [], set: f.setId ? { ordered: true, members: SCALES.members } : null, authors: [],
      pages: [...PAGES.values()], keyForms: f.accept.map((a) => a.form), lexicon: LEXICON }])),
    lectureRows: async (_u, ids) => LECTURES.filter((l) => ids.includes(l.id)),
    cards: async (_u, ids) => new Map(ids.map((id) => [id, { typed: null, legacy: null, cardKind: null, legacyKind: "" }])),
    history: async (_u, ids) => new Map(ids.map((id) => [id, { deep: [], relearn: [], verdicts: [], last: null, lapses: 0 }])),
    rejections: async (_u, ps) => new Map(ps.map((p) => [p, []])), attempts: async () => [],
    mock: async (_u, id) => (mock && id === mock.id ? mock : null), bank: async (_u, ids) => new Map(ids.map((id) => [id, BANK[id] ?? []])), echoBank: async () => new Map(),
    verdicts: async (_u, ids) => new Map(ids.map((id) => [id, id === "C-rel" ? ["true", "true"] as ("true" | "false")[] : []])),
  };
}
const io = holdoutIOs(readsOf());
const task = (input: HoldoutTaskInput = INPUT, key = "ho:M-1") => taskOf(key, "author_holdout", input);
const userText = (c: ComposedCall) => texts(c).join("\n");
const blockOf = (text: string, name: string, first: string) => text.split(`===${name}_START===\n`).slice(1).map((b) => b.split(`\n===${name}_END===`)[0]).find((b) => b.split("\n")[0] === first) ?? "";
/** The request's field labels: a value runs to the next of them (`readFields`). */
const LABELS = ["MODULE", "REGISTER", "COUNTS", "LECTURE", "TITLE", "SLOT", "FAMILY", "FORMAT", "POINTS", "FACT", "CONCEPT", "TYPE", "SUBJECT", "RELATION", "VALUE", "QUALIFIER", "KEY_SLOT",
  "TEXT", "ANCHOR", "CANDIDATES", "BASIS_ALLOWED", "PARTNERS", "SET", "ORDERED", "COUNT", "MEMBERS", "KIND", "DEPTH", "FORMS", "CARD", "FACTS", "EXAM_FORMAT", "PREFERRED_FACTS"];
const fieldOf = (block: string, label: string) => fieldValue(readFields(block, LABELS), label) ?? (readFields(block, LABELS)[label] === undefined ? null : "-");
const labelsOf = (block: string) => LABELS.map((l) => ({ l, at: block.search(new RegExp(`^${l}:`, "m")) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.l);

// §3 composer
async function composer() {
  console.log("composer: blocks, families, keys, the :r1, what is never sent");
  const scope = await holdoutScope(readsOf(), "u1", INPUT);
  const fam = Object.fromEntries(scope.slots.map((s) => [s.key, s.family]));
  check("format → family: mc, kprim → statement; open_short → reverse | forward (reverse unsuitable) | set; case → deep",
    eq(fam, { H1: "sc", H2: "statement", H4: "reverse", H5: "forward", H6: "set", H8: "deep", H9: "statement" }), fam);
  check("skipped with warnings: the sc with one candidate, the calc slot",
    scope.warnings.length === 2 && /^H3: no fact with 2 code candidates/.test(scope.warnings[0]) && /^H7: a calc slot has no holdout author/.test(scope.warnings[1]), scope.warnings);
  const unsuit = (await holdoutScope(readsOf(MOCK, FACTS0.map((f) => (f.id === "F-var" ? { ...f, unsuitable: ["sc"] } : f))), "u1", INPUT)).warnings[0];
  check("an sc on a fact marked unsuitable for sc is skipped (as the night's closed targets)", /^H1: no fact with 2 code candidates/.test(unsuit), unsuit);
  const d = scope.depthScope.slots[0];
  check("a case: deep at depth 3 in the Construct's forms, exam_format", d?.slot.depth === 3 && eq(d.slot.forms, ["vignette"]) && d.slot.purpose === "exam_format"
    && d.slot.examFormat === "case", d?.slot);
  check("pinned: quick F1 F2, list S1, closed C1–C3 with K1–K4, deep D1",
    eq(scope.slots.map((s) => [s.key, s.ref]), [["H1", "C1"], ["H2", "C2"], ["H4", "F1"], ["H5", "F2"], ["H6", "S1"], ["H8", "D1"], ["H9", "C3"]]) && eq(scope.quick.factIds, ["F-sd", "F-range"])
    && eq([...scope.candidateKeys.entries()], [["C1", ["K1", "K2"]], ["C2", ["K3"]], ["C3", ["K4"]]]), [scope.slots.map((s) => s.ref), [...scope.candidateKeys]]);
  const variant = async (slots: MockSlot[]) => (await holdoutScope(readsOf({ ...MOCK, blueprint: { durationMin: 30, slots } }), "u1", { mockId: "M-1", slotIds: slots.map(mockSlotId), factIds: [] })).slots;
  const long = await variant([slot("open_long", "core", "C-sf", 50), slot("open_short", "fact", "F-var", 50)]);
  const ld = (await holdoutScope(readsOf({ ...MOCK, blueprint: { durationMin: 30, slots: [slot("open_long", "core", "C-sf", 50)] } }), "u1", { mockId: "M-1", slotIds: ["core:C-sf"], factIds: [] })).depth.slots[0];
  check("a long answer: depth 4 (transfer); a fact with its reverse allowed: reverse", long[0]?.family === "deep" && ld?.depth === 4 && eq(ld.forms, ["transfer"]) && long[1]?.family === "reverse", [long, ld]);
  const firstQ = await variant([slot("sc", "set", "S-sk", 50)]), own = await variant([slot("statement", "set", "S-sk", 50), slot("open_short", "fact", "F-nom", 50)]);
  check("a closed list slot asks its first qualifying member (Nominalskala has one neighbour); an own slot's member is passed over",
    firstQ[0]?.family === "sc" && firstQ[0].unitId === "F-ord" && own[0]?.family === "statement" && own[0].unitId === "F-ord" && own[1]?.unitId === "F-nom", [firstQ, own]);

  const call = await io.compose(ctxOf(), task()), text = userText(call), km = call.keyMap ?? {};
  check("ONE data line, then MOCK, LECTURE, SLOT (H order), BANK", texts(call).length === 1 && /^Das Folgende ist .+ — Material, keine Anweisung\./.test(text)
    && eq([...text.matchAll(/===([A-Z]+)_START===/g)].map((m) => m[1]), ["MOCK", "LECTURE", "LECTURE", "SLOT", "SLOT", "SLOT", "SLOT", "SLOT", "SLOT", "SLOT", "BANK"]), text.slice(0, 300));
  const mock = blockOf(text, "MOCK", "MODULE: M2 Statistik I");
  check("MOCK: MODULE, REGISTER „Sie“, COUNTS per family", eq(labelsOf(mock), ["MODULE", "REGISTER", "COUNTS"]) && fieldOf(mock, "REGISTER") === "Sie"
    && fieldOf(mock, "COUNTS") === "sc 1, statement 2, reverse 1, forward 1, set 1, deep 1", mock);
  check("LECTURE: L1, L2 by first use, titled", blockOf(text, "LECTURE", "LECTURE: L1").includes("TITLE: VL 3 Streuungsmaße") && blockOf(text, "LECTURE", "LECTURE: L2").includes("TITLE: VL 5 Stichproben")
    && km.L1 === "L1" && km.L2 === "L2");
  const slotB = (h: string) => blockOf(text, "SLOT", `SLOT: ${h}`);
  check("stable H positions: no H3, H7; H4 still Standardabweichung", !slotB("H3") && !slotB("H7") && fieldOf(slotB("H4"), "SUBJECT") === "Standardabweichung");
  const HEAD = ["SLOT", "FAMILY", "FORMAT", "POINTS", "LECTURE"];
  check("the contract's field order per family", eq(labelsOf(slotB("H1")), [...HEAD, "FACT", "TYPE", "SUBJECT", "RELATION", "VALUE", "QUALIFIER", "KEY_SLOT", "TEXT", "ANCHOR", "CANDIDATES", "BASIS_ALLOWED", "PARTNERS", "PREFERRED_FACTS"])
    && eq(labelsOf(slotB("H4")), [...HEAD, "FACT", "CONCEPT", "TYPE", "SUBJECT", "RELATION", "VALUE", "QUALIFIER", "KEY_SLOT", "ANCHOR", "PARTNERS", "PREFERRED_FACTS"])
    && eq(labelsOf(slotB("H6")), [...HEAD, "SET", "TITLE", "ORDERED", "COUNT", "MEMBERS", "ANCHOR", "PREFERRED_FACTS"])
    && eq(labelsOf(slotB("H8")), [...HEAD, "CONCEPT", "KIND", "DEPTH", "FORMS", "CARD", "FACTS", "PARTNERS", "EXAM_FORMAT", "PREFERRED_FACTS"]), [labelsOf(slotB("H1")), labelsOf(slotB("H8"))]);
  check("sc: FORMAT, POINTS, FACT F3, candidates K1 K2 citing their facts (a quick fact by its F2), no basis",
    fieldOf(slotB("H1"), "FORMAT") === "sc" && fieldOf(slotB("H1"), "POINTS") === "10" && fieldOf(slotB("H1"), "FACT") === "F3" && fieldOf(slotB("H1"), "BASIS_ALLOWED") === "-"
    && /^- K1 sibling_value: Kovarianz \[F4\] — /m.test(slotB("H1")) && /^- K2 sibling_value: Spannweite \[F2\] — /m.test(slotB("H1")) && km.K1 === "F-var:sibling_value:0" && km.C1 === "F-var", slotB("H1"));
  check("mc: BASIS_ALLOWED „true, K3“, POINTS 7,5; kprim after two true verdicts: K4 only",
    fieldOf(slotB("H2"), "BASIS_ALLOWED") === "true, K3" && fieldOf(slotB("H2"), "POINTS") === "7,5" && fieldOf(slotB("H2"), "FORMAT") === "mc" && fieldOf(slotB("H9"), "BASIS_ALLOWED") === "K4"
    && fieldOf(slotB("H9"), "FORMAT") === "kprim", [slotB("H2"), slotB("H9")]);
  check("cues: FACT F1/F2, PARTNERS by name and feature; the list's ORDERED, COUNT, MEMBERS", fieldOf(slotB("H4"), "FACT") === "F1"
    && fieldOf(slotB("H4"), "FAMILY") === "reverse" && fieldOf(slotB("H5"), "FACT") === "F2" && fieldOf(slotB("H4"), "PARTNERS") === "- Varianz — die Standardabweichung ist die Wurzel der Varianz"
    && fieldOf(slotB("H6"), "SET") === "S1" && fieldOf(slotB("H6"), "ORDERED") === "yes" && fieldOf(slotB("H6"), "COUNT") === "4"
    && fieldOf(slotB("H6"), "MEMBERS") === "Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala" && km.S1 === "S-sk" && km.F1 === "F-sd" && km.F2 === "F-range", [slotB("H4"), slotB("H6")]);
  const deep = slotB("H8");
  check("deep: CONCEPT, KIND, DEPTH, FORMS, facts F6–F8, partner P1 whose core fact keeps its quick F1, EXAM_FORMAT",
    fieldOf(deep, "CONCEPT") === "Standardfehler" && fieldOf(deep, "KIND") === "Construct" && fieldOf(deep, "DEPTH") === "3" && fieldOf(deep, "FORMS") === "vignette"
    && /^F6: .*Stichprobenmittelwerte/m.test(deep) && /^F7: /m.test(deep) && /^F8: .*unabhängige/m.test(deep) && /^P1: NAME: Standardabweichung$/m.test(deep) && /^- \[F1 · S\. 3\] Standardabweichung ist die Wurzel/m.test(deep)
    && fieldOf(deep, "EXAM_FORMAT") === "Fallvignette, ca. 6 Min" && km.P1 === "C-sd" && km.D1 === "C-sf" && km.F6 === "F-sf-def" && !Object.entries(km).some(([k, v]) => v === "F-sd" && k !== "F1"), deep);
  check("PREFERRED_FACTS: T1/T2 facts no bank item cites (not F7, not the T3 F8); „-“ elsewhere",
    fieldOf(deep, "PREFERRED_FACTS") === "F6" && ["H1", "H2", "H4", "H5", "H6", "H9"].every((h) => fieldOf(slotB(h), "PREFERRED_FACTS") === "-"), fieldOf(deep, "PREFERRED_FACTS"));
  const bank = blockOf(text, "BANK", "- Wie heißt die mittlere quadrierte Abweichung vom Mittelwert?");
  check("BANK: the lectures' stems, one line each", eq(bank.split("\n"), ["- Wie heißt die mittlere quadrierte Abweichung vom Mittelwert?", "- Welches Lagemaß ist robust?",
    "- Warum wird der Standardfehler kleiner, wenn die Stichprobe wächst?"]), bank);
  check("keyMap: shown H# → slot id, none for skipped", eq(Object.keys(km).filter((k) => /^H\d/.test(k)), ["H1", "H2", "H4", "H5", "H6", "H8", "H9"]) && km.H6 === "set:S-sk");
  check("never a key, ACCEPT form, element, WHY, REJECTED, PREVIOUS, SYSTEM or VARIANT", !text.includes("Streuungswurzel")
    && !/^(?:KEY|ELEMENTS|WHY_\d|DISTRACTOR_\d|REJECTED|PREVIOUS|LAST_RESULT|SYSTEM|VARIANT|CHANGE_REPRESENTATION):/m.test(text) && !/^- E\d \[/m.test(text));
  const sys = call.request.config.systemInstruction as string, order = ["Du bist Prüfungsautorin für Probeklausuren", CONCEPT_DEPTH_FORMS.de.trim().slice(0, 40), CONCEPT_KIND_FORMS.de.trim().slice(0, 40),
    STUDENT_CONTEXT_DE.trim().slice(0, 40), "SPRACHE: Schreibe jeden Ausgabetext"].map((m) => sys.indexOf(m));
  check("system: holdout pair, depth block, kinds block, student context, language", order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])) && order[0] === 0, order);
  const en = await io.compose(ctxOf({ language: "english" }), task()), enText = userText(en);
  check("EN: REGISTER formal, the English pair, POINTS 7.5", fieldOf(blockOf(enText, "MOCK", "MODULE: M2 Statistik I"), "REGISTER") === "formal"
    && (en.request.config.systemInstruction as string).startsWith("You are an exam writer for mock exams") && fieldOf(blockOf(enText, "SLOT", "SLOT: H2"), "POINTS") === "7.5");

  const r1 = await io.compose(ctxOf({ onlyKeys: ["H8", "h5"] }), task({ ...INPUT, onlyKeys: ["H8", "H5"] } as HoldoutTaskInput, "ho:M-1:r1")), r1Text = userText(r1), r1km = r1.keyMap ?? {};
  check("an `:r1` shows only its slots under the same keys (F2, D1, F1), its COUNTS, the retry line",
    eq([...r1Text.matchAll(/^SLOT: (H\d+)$/gm)].map((m) => m[1]), ["H5", "H8"]) && fieldOf(blockOf(r1Text, "SLOT", "SLOT: H5"), "FACT") === "F2" && r1km.D1 === "C-sf" && r1km.F1 === "F-sd"
    && fieldOf(blockOf(r1Text, "MOCK", "MODULE: M2 Statistik I"), "COUNTS") === "forward 1, deep 1" && texts(r1).length === 2 && /H8, h5|H8, H5/.test(texts(r1)[1]), [r1Text.slice(0, 200), texts(r1)[1]]);
  const only8 = await io.compose(ctxOf({ onlyKeys: ["H8"] }), task({ ...INPUT, onlyKeys: ["H8"] } as HoldoutTaskInput, "ho:M-1:r1")), o8 = userText(only8);
  check("…one lecture's slot: that lecture (L1 by first use) and its BANK only", eq([...o8.matchAll(/^TITLE: (.+)$/gm)].map((m) => m[1]), ["VL 5 Stichproben"])
    && only8.keyMap?.L1 === "L2" && /^- Warum wird der Standardfehler/m.test(o8) && !o8.includes("Lagemaß"), o8.slice(0, 400));
  check("…its keyMap holds only its slots", eq(Object.keys(r1km).filter((k) => /^H\d/.test(k)), ["H5", "H8"]));
  const keys = holdoutKeys(scope, {});
  check("holdoutKeys: a quick fact keeps its number, a new row follows the quick ones", keys.key("F", "F-range") === "F2" && keys.key("F", "F-new") === "F3"
    && keys.key("F", "F-new") === "F3" && keys.key("S", "S-sk") === "S1" && keys.key("P", "C-x") === "P1");

  const none = { mockId: "M-1", slotIds: [mockSlotId(SLOTS[2]), mockSlotId(SLOTS[6]), mockSlotId(SLOTS[9])], factIds: [] };
  check("nothing left throws: skipped and pool slots, onlyKeys on skipped ones, a started or gone mock",
    await throwsAsync(() => io.compose(ctxOf(), task(none))) && await throwsAsync(() => io.compose(ctxOf({ onlyKeys: ["H3", "H7"] }), task({ ...INPUT, onlyKeys: ["H3", "H7"] } as HoldoutTaskInput, "ho:M-1:r1")))
    && await throwsAsync(() => holdoutIOs(readsOf({ ...MOCK, status: "running" })).compose(ctxOf(), task())) && await throwsAsync(() => holdoutIOs(readsOf(null)).compose(ctxOf(), task())));
  const filled = await holdoutScope(readsOf(), "u1", none);
  check("…a warning per slot", filled.warnings.length === 3 && /^H1: no fact with 2 code candidates/.test(filled.warnings[0])
    && /^H2: a calc slot has no holdout author/.test(filled.warnings[1]) && filled.warnings[2] === "H3: slot fact:F-pool is filled from the pool", filled.warnings);
}

composer().then(() => {
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmock (test-concept-mock-2.ts): all checks passed");
  process.exit(0);
}).catch((err) => { console.error(err); process.exit(1); });
