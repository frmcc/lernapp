// @suite conceptparse
/**
 * Konzept-Lernen step 1 — the parsers and upload-time caps, run with `npm run test:conceptparse`.
 * No LLM calls, no database; statistics fixtures only (root rule 12).
 *
 * What is pinned, and why it matters:
 *   1. Marked blocks and labelled fields parse tolerantly (decorated labels, multi-line
 *      values) and never fall back to raw text.
 *   2. The inventory parser owns the bookkeeping: handles are assigned by code, duplicate or
 *      unknown model KEYs and references are dropped, a missing plan line becomes "-".
 *   3. The A cap is the workload lever: ≤ cap A per upload, every topic ≥ 1, round-robin in
 *      importance order, repeats never tracked, ≤ TWO_Q_CAP concepts start with two questions.
 *   4. Question validation: answer options, blanks, near-duplicates and unknown items never
 *      become stored questions; two labelled statements are NOT answer options; a slot after
 *      two failed writes uses the relaxed near-duplicate threshold.
 *   5. The writer's system prompt: base + the level blocks of exactly the Stufen present
 *      (ascending) + the relearn block when asked + student context + language last; every
 *      Stufe 1–5 has a block, and levels 2–5 carry QUIZ_LEVEL_SPECS' mix and §3.1's caps.
 */
import { bulletList, fieldValue, idList, readFields, splitMarkedBlocks } from "../src/lib/concepts/concept-blocks";
import { CARD_VERSION, parseCard, planFor, serializeCard, type ConceptCard } from "../src/lib/concepts/concept-card";
import { A_CAP_MAX, MAX_CONCEPTS, TWO_Q_CAP, applyRankCap, type RankInput } from "../src/lib/concepts/concept-ladder";
import { conceptLanguageSuffix, inventorySystemPrompt, parseInventory } from "../src/lib/quiz/concept-inventory";
import { composeWriterPrompt, composeWriterPromptForSlots } from "../src/lib/quiz/concept-prompt";
import { NEAR_DUPLICATE, NEAR_DUPLICATE_RELAXED, parseQuestions, rejectQuestion, trigramJaccard, writerUserParts, type WriterSlot } from "../src/lib/quiz/concept-questions";
import { QUIZ_LEVEL_SPECS } from "../src/lib/quiz/quiz-level-specs";
import { quizPromptsFor, studentContextFor } from "../src/lib/prompts/quiz-prompts";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// ── 1. blocks and fields ─────────────────────────────────────────────────────
console.log("blocks and fields");
const blocks = splitMarkedBlocks("x ===A_START===\none\n===A_END=== y ====a_start====\ntwo\n==== A_END ==== ===A_START=== open", "A");
check("two closed blocks, tolerant of case, width and spaces", blocks.length === 2 && blocks[0] === "one" && blocks[1] === "two", JSON.stringify(blocks));
check("an unclosed block is dropped", !blocks.some((b) => b.includes("open")));
check("no blocks → empty, never the raw text", splitMarkedBlocks("KEY: C1", "CONCEPT").length === 0 && splitMarkedBlocks(null, "X").length === 0);
const fields = readFields("**KEY:** C1\n- NAME: Standard deviation\nDEFINITION: Spread of values\naround the mean.\nNOTE: not a label\nKEY: C9", ["KEY", "NAME", "DEFINITION"]);
check("bold and list-marked labels read", fields.KEY === "C1" && fields.NAME === "Standard deviation");
check("multi-line value runs to the next known label; unknown lines stay inside", fields.DEFINITION === "Spread of values\naround the mean.\nNOTE: not a label", JSON.stringify(fields.DEFINITION));
check("a repeated label keeps the first value", fields.KEY === "C1");
check("\"-\" reads as none", fieldValue({ X: " - " }, "X") === null && fieldValue({ X: "ok" }, "X") === "ok");
check("id lists: commas, bullets, case, dedupe, junk dropped", JSON.stringify(idList("c3, C7\n- C3; mean")) === JSON.stringify(["C3", "C7"]));
check("bullet lists", JSON.stringify(bulletList("- a\n* b\n-\nc")) === JSON.stringify(["a", "b", "c"]));

// ── 2. the inventory parser ──────────────────────────────────────────────────
console.log("inventory parser");
const concept = (key: string, topic: string, name: string, rank: string, extra = "") =>
  `===CONCEPT_START===\nKEY: ${key}\nTOPIC: ${topic}\nNAME: ${name}\nRANK: ${rank}\nKIND: Definition\nTRICKY: nein\nSAME_AS: -\nDEPENDS_ON: -\nCONFUSED_WITH: -\nDEFINITION: ${name} in one sentence.\nKEY_POINTS:\n- point\nEVIDENCE:\n- slide 3\nWORKED_EXAMPLE: -\nEXAM_RELEVANCE: hoch\nPLAN_1: p1\nPLAN_2: p2\nPLAN_3: p3\nPLAN_4: p4\nPLAN_5: p5\nAVOID: -\n${extra}===CONCEPT_END===\n`;
const inventoryText = [
  "===LECTURE_START===\nMATERIAL_LANGUAGE: deutsch\nNOTATION: $\\bar{x}$ for the sample mean\n===LECTURE_END===",
  "===TOPIC_START===\nKEY: T1\nTITLE: Streuungsmaße\nSUMMARY: Variance and standard deviation.\n===TOPIC_END===",
  "===TOPIC_START===\nKEY: T2\nTITLE: Konfidenzintervalle\nSUMMARY: Interval estimation.\n===TOPIC_END===",
  concept("C1", "T1", "Varianz", "A").replace("CONFUSED_WITH: -", "CONFUSED_WITH: C2, C99, C1"),
  concept("C2", "T1", "Standardabweichung", "a").replace("DEPENDS_ON: -", "DEPENDS_ON: C1").replace("TRICKY: nein", "TRICKY: yes"),
  concept("C2", "T2", "Konfidenzintervall", "A").replace("PLAN_3: p3\n", ""),
  concept("C4", "T9", "Standardfehler", "B"),
  concept("C5", "T2", "Varianz", "C"),
  "===CONCEPT_START===\nKEY: C6\nNAME: Ohne Definition\nRANK: C\n===CONCEPT_END===",
  concept("C7", "T2", "Irrtumswahrscheinlichkeit", "Z"),
].join("\n\n");
const inv = parseInventory(inventoryText);
check("lecture fields", inv.materialLanguage === "deutsch" && inv.notation.includes("sample mean"));
check("two topics", inv.topics.length === 2 && inv.topics[1].title === "Konfidenzintervalle");
check("handles assigned by code in output order", inv.concepts.map((c) => c.handle).join() === "K1,K2,K3,K4,K5", inv.concepts.map((c) => `${c.handle}:${c.name}`).join());
check("repeated name and missing DEFINITION dropped with warnings", !inv.concepts.some((c) => c.name === "Ohne Definition") && inv.concepts.filter((c) => c.name === "Varianz").length === 1 && inv.warnings.some((w) => w.includes("repeated")));
check("lower-case rank read, unreadable rank → C", inv.concepts[1].rank === "A" && inv.concepts.find((c) => c.name === "Irrtumswahrscheinlichkeit")?.rank === "C");
check("unknown topic → first topic, warned", inv.concepts.find((c) => c.name === "Standardfehler")?.topic === "T1" && inv.warnings.some((w) => w.includes("unknown topic")));
check("references resolve to handles; unknown and self dropped", JSON.stringify(inv.concepts[0].confusedWith) === JSON.stringify(["K2"]) && inv.warnings.some((w) => w.includes("C99")));
check("duplicate KEY: references go to the first", JSON.stringify(inv.concepts[1].dependsOn) === JSON.stringify(["K1"]) && inv.warnings.some((w) => w.includes("used twice")));
check("TRICKY yes/ja read", inv.concepts[1].tricky && !inv.concepts[0].tricky);
check("missing PLAN line stored as \"-\"", inv.concepts[2].card.plans[2] === "-" && planFor(inv.concepts[2].card, 3) === "" && planFor(inv.concepts[2].card, 1) === "p1");
check("no topic block → one default topic", parseInventory(concept("C1", "T1", "Median", "A")).topics.length === 1);
check("nothing parsed → empty concepts, no throw", parseInventory("garbage").concepts.length === 0);
const many = Array.from({ length: MAX_CONCEPTS + 3 }, (_, i) => concept(`C${i + 1}`, "T1", `Kennwert ${i + 1}`, "B")).join("\n");
check(`at most ${MAX_CONCEPTS} concepts kept`, parseInventory(many).concepts.length === MAX_CONCEPTS);

// ── 3. rank cap ──────────────────────────────────────────────────────────────
console.log("rank cap");
const rin = (topic: string, rank: "A" | "B" | "C", extra: Partial<RankInput> = {}): RankInput => ({ topic, rank, tricky: false, sameAs: null, ...extra });
const eight = [rin("T1", "A"), rin("T1", "A"), rin("T1", "A"), rin("T1", "A"), rin("T1", "A"), rin("T1", "A"), rin("T2", "A"), rin("T2", "A"), rin("T2", "B")];
const r8 = applyRankCap(eight, 6);
const aOf = (rs: typeof r8, idx: number[]) => idx.filter((i) => rs[i].rank === "A").length;
check("≤ cap A in total", r8.filter((r) => r.rank === "A").length === 6);
check("round-robin across topics: T1 4, T2 2", aOf(r8, [0, 1, 2, 3, 4, 5]) === 4 && aOf(r8, [6, 7, 8]) === 2, JSON.stringify(r8.map((r) => r.rank)));
check("importance order inside a topic: first four T1 A kept", r8.slice(0, 4).every((r) => r.rank === "A") && r8[4].rank === "B" && r8[5].rank === "B");
check("A = tracked, B/C untracked", r8.every((r) => r.tracked === (r.rank === "A")));
const noA = applyRankCap([rin("T1", "B"), rin("T1", "B"), rin("T2", "C"), rin("T2", "B"), rin("T1", "C")], 6);
check("no model A → 3 A, one per topic first", noA.filter((r) => r.rank === "A").length === 3 && noA[0].rank === "A" && noA[2].rank === "A", JSON.stringify(noA.map((r) => r.rank)));
const topicWithoutA = applyRankCap([rin("T1", "A"), rin("T1", "A"), rin("T2", "B"), rin("T2", "C")], 6);
check("a topic without A gets its top concept", topicWithoutA[2].rank === "A" && topicWithoutA[3].rank === "C");
const repeat = applyRankCap([rin("T1", "A", { sameAs: "Mittelwert" }), rin("T1", "A")], 6);
check("a SAME_AS repeat is B, untracked, remembers its rank", repeat[0].rank === "B" && !repeat[0].tracked && repeat[0].rankBeforeSameAs === "A" && repeat[1].tracked);
const tricky = applyRankCap(Array.from({ length: 5 }, () => rin("T1", "A", { tricky: true })), 6);
check(`≤ ${TWO_Q_CAP} concepts start with two questions`, tricky.filter((r) => r.cycleSize === 2).length === TWO_Q_CAP && tricky[0].cycleSize === 2 && tricky[4].cycleSize === 1);
const prereq = applyRankCap([
  rin("T1", "A", { dependsOn: [5, 6] }), rin("T1", "A", { dependsOn: [5] }), rin("T1", "A", { dependsOn: [5, 6] }),
  rin("T2", "A", { dependsOn: [7] }), rin("T2", "A"), rin("T1", "B"), rin("T1", "B"), rin("T2", "C"),
], 6);
check("a free slot goes to the B prerequisite most A concepts build on", prereq[5].rank === "A" && prereq[5].tracked, JSON.stringify(prereq.map((r) => r.rank)));
check("a B needed by fewer than PREREQUISITE_MIN stays B; C is never filled in", prereq[6].rank === "A" ? false : prereq[6].rank === "B" && prereq[7].rank === "C", JSON.stringify(prereq.map((r) => r.rank)));
check("prerequisite fill never exceeds the cap", applyRankCap([rin("T1", "A", { dependsOn: [2] }), rin("T1", "A", { dependsOn: [2] }), rin("T1", "B")], 2).filter((r) => r.rank === "A").length === 2);
check("tricky B never gets two questions", applyRankCap([rin("T1", "B", { tricky: true }), rin("T1", "A")], 1)[0].cycleSize === 1);
check(`cap clamped to 1…${A_CAP_MAX}`, applyRankCap(Array.from({ length: 14 }, () => rin("T1", "A")), 50).filter((r) => r.rank === "A").length === A_CAP_MAX && applyRankCap([rin("T1", "A"), rin("T1", "A")], 0).filter((r) => r.rank === "A").length === 1);

// ── 4. questions ─────────────────────────────────────────────────────────────
console.log("questions");
const card: ConceptCard = { v: CARD_VERSION, definition: "Average squared deviation from the mean.", keyPoints: [], evidence: [], workedExample: "", examRelevance: "", plans: ["p1", "p2", "p3", "p4", "p5"], avoid: "" };
const slot = (item: string, extra: Partial<WriterSlot> = {}): WriterSlot => ({
  item, handle: "K1", conceptName: "Varianz", lectureId: "L1", stufe: 1, kind: "first", slot: 1, count: 1, card,
  partners: [], previous: [], lastResult: null, alsoCandidates: [], changeRepresentation: false, relaxDuplicates: false, ...extra,
});
const qBlock = (item: string, text: string, extra = "") => `===QUESTION_START===\nITEM: ${item}\nSLOT: 1\nOPERATION: Erklärung (in eigenen Worten)\nANGLE: meaning\nALSO: ${extra || "-"}\nEXPECTED:\n- squared deviations\n- averaged\nTEXT: ${text}\n===QUESTION_END===`;
const good = "Explain in your own words what the variance of a data set measures and why the deviations are squared.";
const reply = [
  qBlock("S1", good, "K7, K2"),
  qBlock("s2", "Which of these is the variance?\nA) the mean\nB) the spread\nC) the median"),
  qBlock("S3", "Compute the variance of the values 2, 4 and ____ given a mean of 4."),
  qBlock("S4", "Too short?"),
  qBlock("S9", good),
  qBlock("S1", "A second answer for the same item that should never replace the first one."),
  qBlock("S6", "Statement A) and statement B) below describe two data sets.\nA) values close to their mean\nB) values far from their mean\nWhich one has the larger variance, and why?"),
].join("\n");
const parsed = parseQuestions(reply, [slot("S1", { alsoCandidates: [{ handle: "K2", name: "Standardabweichung", card }] }), slot("S2"), slot("S3"), slot("S4"), slot("S5"), slot("S6")]);
check("valid question kept with its item's Stufe and kind", parsed.questions.some((q) => q.item === "S1" && q.slot.stufe === 1 && q.slot.kind === "first" && q.text === good));
check("operation normalised to the ledger vocabulary", parsed.questions.find((q) => q.item === "S1")?.operation === "explanation");
check("ALSO filtered to the offered candidates", JSON.stringify(parsed.questions.find((q) => q.item === "S1")?.also) === JSON.stringify(["K2"]));
check("three lettered options rejected as multiple choice (item id case-insensitive)", parsed.debts.some((d) => d.item === "S2" && d.reason.includes("multiple choice")));
check("two labelled statements are NOT answer options", parsed.questions.some((q) => q.item === "S6"));
check("a blank rejected", parsed.debts.some((d) => d.item === "S3" && d.reason === "fill-in-the-blank"));
check("too short rejected", parsed.debts.some((d) => d.item === "S4" && d.reason.startsWith("too short")));
check("unknown ITEM dropped; a missing item is debt", parsed.warnings.some((w) => w.includes("S9")) && parsed.debts.some((d) => d.item === "S5" && d.reason === "no question returned"));
check("a repeated item keeps the first answer", parsed.questions.filter((q) => q.item === "S1").length === 1 && parsed.questions.find((q) => q.item === "S1")?.text === good);
check("near-duplicate of an earlier question rejected", rejectQuestion(good, [good.replace("data set", "sample")]) === "near-duplicate of an earlier question" && rejectQuestion(good, ["What is a confidence interval and how do we read one in practice?"]) === null);
check("trigram similarity bounds", trigramJaccard(good, good) === 1 && trigramJaccard(good, "short") === 0);
const prevQ = "Explain in your own words why the sample variance divides by n minus one instead of n when it is used to estimate the spread of a population from a small random sample.";
const nearQ = "Explain in your own words why the sample variance divides by n minus one instead of n when it is used to estimate the spread of a population from one small random survey.";
const copyQ = "Describe in your own words why the sample variance divides by n minus one instead of n when it is used to estimate the spread of a population from a small random sample.";
const nearSim = trigramJaccard(prevQ, nearQ);
check(`fixture sits between the thresholds (${NEAR_DUPLICATE} ≤ ${nearSim.toFixed(3)} < ${NEAR_DUPLICATE_RELAXED})`, nearSim >= NEAR_DUPLICATE && nearSim < NEAR_DUPLICATE_RELAXED);
const strict = parseQuestions(qBlock("S1", nearQ), [slot("S1", { previous: [prevQ] })]);
const relaxed = parseQuestions(qBlock("S1", nearQ), [slot("S1", { previous: [prevQ], relaxDuplicates: true })]);
const relaxedCopy = parseQuestions(qBlock("S1", copyQ), [slot("S1", { previous: [prevQ], relaxDuplicates: true })]);
check("strict slot: a 0.6–0.8 near-duplicate is debt", !strict.questions.length && strict.debts[0]?.reason === "near-duplicate of an earlier question");
check("relaxDuplicates slot: the same text is kept", relaxed.questions.length === 1 && relaxed.questions[0].text === nearQ);
check("relaxDuplicates slot: a ≥ 0.8 copy is still debt", !relaxedCopy.questions.length && relaxedCopy.debts[0]?.reason === "near-duplicate of an earlier question");
const itemPart = writerUserParts([{ id: "L1", title: "Streuung", summary: "Varianz und Standardabweichung.", notation: "-" }],
  [slot("S1", { changeRepresentation: true }), slot("S2")], "german")[1];
const itemText = "text" in itemPart && typeof itemPart.text === "string" ? itemPart.text : "";
const itemBlocks = itemText.split("===ITEM_END===");
check("CHANGE_REPRESENTATION: yes for a leech slot, no otherwise — one line per item",
  /\nCHANGE_REPRESENTATION: yes\n/.test(itemBlocks[0]) && /\nCHANGE_REPRESENTATION: no\n/.test(itemBlocks[1]) && (itemText.match(/CHANGE_REPRESENTATION:/g) ?? []).length === 2);

// ── 5. prompts and card storage ──────────────────────────────────────────────
console.log("prompts and card storage");
const invDe = inventorySystemPrompt("german", 6);
const invEn = inventorySystemPrompt("english", 99);
check("inventory placeholders filled (DE)", !/\{[A-Z_]+\}/.test(invDe) && invDe.includes("Höchstens 6 A-Konzepte") && invDe.trimEnd().endsWith("auf Englisch."));
check("inventory A cap clamped (EN)", invEn.includes(`At most ${A_CAP_MAX} A concepts`) && invEn.includes("strictly in English"));
const writer = composeWriterPrompt("english", [1, 1]);
check("writer = base + level 1 + language last", writer.includes("===QUESTION_START===") && writer.includes("LEVEL 1 · DAY-1 STANDARD") && writer.trimEnd().endsWith("in English."));
const en = quizPromptsFor("english");
const de = quizPromptsFor("german");
const mixed = composeWriterPrompt("english", [3, 1], { relearn: true });
check("Stufen [3,1] + relearn = base, level 1, level 3, relearn, student context, language — in that order",
  mixed === en.concept_questions + en.concept_level_1 + en.concept_level_3 + en.concept_relearn + studentContextFor("english") + conceptLanguageSuffix("english"));
check("only the Stufen present: no level 2, 4 or 5 block", ![en.concept_level_2, en.concept_level_4, en.concept_level_5].some((b) => mixed.includes(b)));
const noRelearn = composeWriterPrompt("german", [3, 1]);
check("no relearn block unless asked", !noRelearn.includes(de.concept_relearn) && noRelearn === de.concept_questions + de.concept_level_1 + de.concept_level_3 + studentContextFor("german") + conceptLanguageSuffix("german"));
const all = composeWriterPrompt("german", [5, 2, 5, 4, 3, 1]);
const positions = [de.concept_level_1, de.concept_level_2, de.concept_level_3, de.concept_level_4, de.concept_level_5].map((b) => all.indexOf(b));
check("every Stufe 1–5 composes, each block once, ascending", positions.every((p, i) => p > 0 && (i === 0 || p > positions[i - 1])) && all.split(de.concept_level_5).length === 2);
const throws = (stufen: number[]) => { try { composeWriterPrompt("german", stufen); return false; } catch { return true; } };
check("only an empty list or an unknown Stufe throws", throws([]) && throws([0]) && throws([6]) && throws([2, 7]) && !throws([2]) && !throws([5]));
check("composeWriterPromptForSlots adds the relearn block exactly when a slot is a relearn item",
  composeWriterPromptForSlots("english", [slot("S1", { stufe: 3 }), slot("S2", { stufe: 1, kind: "relearn" })]) === mixed &&
  composeWriterPromptForSlots("german", [slot("S1", { stufe: 3, kind: "normal" }), slot("S2")]) === noRelearn);
const answerCaps: [string, string, string][] = [
  ["concept_level_2", "3–4", "3–4"], ["concept_level_3", "3–5", "3–5"], ["concept_level_4", "4–6", "4–6"],
  ["concept_level_5", "4–6", "4–6"], ["concept_relearn", "2–3", "2–3"],
];
for (const [key, capDe, capEn] of answerCaps) {
  const d = (de as Record<string, string>)[key];
  const e = (en as Record<string, string>)[key];
  check(`${key}: §3.1 answer cap in both halves, no TARGET LENGTH`,
    d.includes(`ANTWORTUMFANG: ${capDe} Sätze.`) && e.includes(`ANSWER LENGTH: ${capEn} sentences.`) && !/Zielumfang|TARGET LENGTH|Target length/.test(d + e));
}
for (const level of [2, 3, 4, 5] as const) {
  const spec = QUIZ_LEVEL_SPECS[level - 1];
  const d = (de as Record<string, string>)[`concept_level_${level}`];
  const e = (en as Record<string, string>)[`concept_level_${level}`];
  check(`concept_level_${level}: ${spec.promptKey}'s mix copied (weights + wording, DE and EN)`,
    spec.mix.every((b) => d.includes(`ca. ${b.pct} % ${b.de}`) && e.includes(`approx. ${b.pct} % ${b.en}`)),
    spec.mix.filter((b) => !d.includes(`ca. ${b.pct} % ${b.de}`) || !e.includes(`approx. ${b.pct} % ${b.en}`)).map((b) => b.de).join(" | "));
  check(`concept_level_${level}: headed STUFE ${level} / LEVEL ${level}`, d.includes(`STUFE ${level} · TAG-`) && e.includes(`LEVEL ${level} · DAY-`));
}
check("concept_level_5 carries the maintenance subsection (mastery_quiz rules 1–4)", de.concept_level_5.includes("WARTUNG (KIND maintenance") && en.concept_level_5.includes("MAINTENANCE (KIND maintenance"));
check("the base prompt routes relearn and maintenance items and names CHANGE_REPRESENTATION (DE and EN)",
  [de.concept_questions, en.concept_questions].every((b) => b.includes("KIND relearn") && b.includes("KIND maintenance") && b.includes("CHANGE_REPRESENTATION")));
const roundTrip = parseCard(serializeCard(card));
check("card round-trips", JSON.stringify(roundTrip) === JSON.stringify(card));
let badVersion = false;
try { parseCard(JSON.stringify({ ...card, v: 2 })); } catch { badVersion = true; }
check("an unknown card version is loud", badVersion);

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptparse checks passed");
