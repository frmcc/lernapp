// @suite conceptgrade
/**
 * Konzept-Lernen step 2 — the grader's request/reply contract, run with `npm run test:conceptgrade`.
 * No LLM calls, no database; statistics fixtures only (root rule 12).
 *
 * What is pinned, and why it matters:
 *   1. graderUserParts lays out the contract exactly: one LECTURE block, one ANSWER_ITEM
 *      block per item with every field in order, that item's own images (captioned
 *      "Qn — sketch N" / "Qn — Skizze N", or the image's own label) right after it, then a
 *      closing instruction line.
 *   2. composeGraderPrompt's composition order: concept_grade, then the notation addendum
 *      (chem xor math), then psych only when asked and never beside chem (v1's precedence),
 *      then the language suffix last. An unanswered
 *      item is refused, never sent to be graded.
 *   3. parseGraderReply reads good and decorated ASSESSMENT blocks (decorated Q values too),
 *      clamps MASTERY, accepts yes/ja/no/nein with an optional note, parses ALSO in its
 *      variant spellings, drops an unknown Q and keeps a duplicate's first block, and
 *      releases (never scores) a Q with no block, "MASTERY: -" (even with a note holding a
 *      digit), or an unreadable MASTERY.
 *   4. A graded block's FEEDBACK is v1's own labels verbatim, so
 *      src/lib/grading/feedback-parse.ts › goodAnswerBullets still reads it.
 */
import {
  composeGraderPrompt,
  graderUserParts,
  parseGraderReply,
  GRADER_METER,
  type GraderItem,
} from "../src/lib/grading/concept-grader";
import { CARD_VERSION, type ConceptCard } from "../src/lib/concepts/concept-card";
import type { WriterLecture } from "../src/lib/quiz/concept-questions";
import { conceptLanguageSuffix } from "../src/lib/quiz/concept-inventory";
import { gradePromptsFor } from "../src/lib/prompts/grade-prompts";
import { chemNotationGradingFor } from "../src/lib/prompts/chem-prompts";
import { mathNotationGradingFor } from "../src/lib/prompts/math-prompts";
import { psychDidacticsGradingFor } from "../src/lib/prompts/psych-prompts";
import { goodAnswerBullets } from "../src/lib/grading/feedback-parse";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// ── fixtures ─────────────────────────────────────────────────────────────────
const lecture: WriterLecture = { id: "L1", title: "Streuungsmaße", summary: "Variance and standard deviation.", notation: "x̄ for the sample mean" };
const card = (over: Partial<ConceptCard> = {}): ConceptCard => ({
  v: CARD_VERSION,
  definition: "Average squared deviation from the mean.",
  keyPoints: ["quadratic penalty", "same unit as x²"],
  evidence: ["slide 4"],
  workedExample: "",
  examRelevance: "hoch",
  plans: ["recall", "compare with SD", "vignette", "transfer", "-"],
  avoid: "",
  ...over,
});
const varianz = card();
const sd = card({ definition: "Square root of the variance; same unit as the data." });

const item = (over: Partial<GraderItem> = {}): GraderItem => ({
  q: "Q1",
  conceptName: "Varianz",
  lectureId: "L1",
  stufe: 1,
  kind: "first",
  operation: "explanation",
  card: varianz,
  question: "Explain what the variance measures and why deviations are squared.",
  expected: ["squared deviations", "averaged"],
  alsoCards: [],
  answer: "The variance averages the squared distance of each value from the mean.",
  ...over,
});

// ── 1. user parts layout ─────────────────────────────────────────────────────
console.log("user parts layout");
const items = [
  item({ q: "Q1", alsoCards: [{ handle: "K2", name: "Standardabweichung", card: sd }] }),
  item({ q: "Q2", stufe: 5, kind: "maintenance", operation: null, card: card({ plans: ["a", "b", "c", "d", "-"] }), expected: [], images: [{ data: "AAA=", mimeType: "image/png" }, { data: "BBB=", mimeType: "image/png", label: "Foto" }] }),
];
const partsDe = graderUserParts([lecture], items, "german");
const texts = partsDe.filter((p): p is { text: string } => "text" in p).map((p) => p.text);
check("one LECTURE block first", texts[0].startsWith("===LECTURE_START===") && texts[0].includes("LECTURE: L1") && texts[0].includes("TITLE: Streuungsmaße") && texts[0].includes("NOTATION: x̄ for the sample mean"));
const q1Block = texts.find((t) => t.includes("Q: Q1"))!;
check("ANSWER_ITEM fields in order for Q1", /===ANSWER_ITEM_START===\nQ: Q1\nCONCEPT: Varianz\nLECTURE: L1\nLEVEL: 1\nKIND: first\nOPERATION: explanation\nCARD:\nNAME: Varianz/.test(q1Block), q1Block);
check("PLAN_FOR_LEVEL from the card's Stufe", q1Block.includes("PLAN_FOR_LEVEL: recall"));
check("QUESTION verbatim", q1Block.includes("QUESTION: Explain what the variance measures and why deviations are squared."));
check("EXPECTED bulleted when present", q1Block.includes("EXPECTED:\n- squared deviations\n- averaged"));
check("ALSO_CARDS rendered with handle, name and definition", q1Block.includes("ALSO_CARDS:\n- K2: Standardabweichung — Square root of the variance; same unit as the data."));
check("ANSWER on its own line", q1Block.includes("ANSWER:\nThe variance averages the squared distance of each value from the mean."));
check("===ANSWER_ITEM_END=== closes the block", q1Block.trim().endsWith("===ANSWER_ITEM_END==="));
const q2Block = texts.find((t) => t.includes("Q: Q2"))!;
check("null OPERATION renders as -", q2Block.includes("OPERATION: -"));
check("empty EXPECTED renders as -", q2Block.includes("EXPECTED: -"));
check("empty ALSO_CARDS renders as -", q2Block.includes("ALSO_CARDS: -"));
check("a \"-\" plan line falls back to -", q2Block.includes("PLAN_FOR_LEVEL: -"));
check("default German image captions", texts.includes("Q2 — Skizze 1") && texts.includes("Q2 — Skizze 2") === false && texts.includes("Q2 — Foto 2"));
check("no EXAM_MODE line (removed with the R console)", !texts.some((t) => t.includes("EXAM_MODE")));
check("closing instruction last (DE)", texts[texts.length - 1] === "Bewerte jetzt jede Antwort.");
const inlineParts = partsDe.filter((p) => "inlineData" in p) as { inlineData: { data: string; mimeType: string } }[];
check("both images carried as inlineData parts", inlineParts.length === 2 && inlineParts[0].inlineData.data === "AAA=" && inlineParts[1].inlineData.data === "BBB=");

const partsEn = graderUserParts([lecture], [item({ q: "Q3", images: [{ data: "CCC=", mimeType: "image/png" }] })], "english");
const textsEn = partsEn.filter((p): p is { text: string } => "text" in p).map((p) => p.text);
check("default English image caption", textsEn.includes("Q3 — sketch 1"));
check("closing instruction last (EN)", textsEn[textsEn.length - 1] === "Grade every answer now.");
check("no images → no inlineData parts", graderUserParts([lecture], [item({ q: "Q4" })], "english").every((p) => !("inlineData" in p)));
const throwsFor = (it: GraderItem) => { try { graderUserParts([lecture], [it], "german"); return false; } catch { return true; } };
check("an unanswered item (blank, no image) is refused, never graded", throwsFor(item({ q: "Q5", answer: "  \n" })));
check("an image-only answer is an answer", !throwsFor(item({ q: "Q6", answer: "", images: [{ data: "DDD=", mimeType: "image/png" }] })));

// ── 2. composition order ─────────────────────────────────────────────────────
console.log("composition order");
const baseDe = gradePromptsFor("german").concept_grade;
const mathDe = mathNotationGradingFor("german");
const chemDe = chemNotationGradingFor("german");
const psychDe = psychDidacticsGradingFor("german");
const langDe = conceptLanguageSuffix("german");
const plain = composeGraderPrompt("german");
check("concept_grade first, verbatim", plain.startsWith(baseDe));
check("math notation addendum by default", plain.includes(mathDe) && !plain.includes(chemDe));
check("no psych by default", !plain.includes(psychDe));
check("language suffix last", plain.endsWith(langDe));
const full = composeGraderPrompt("german", { psych: true });
const at = (s: string, needle: string) => s.indexOf(needle);
check("order: base < notation < psych < language", at(full, baseDe) === 0 && at(full, mathDe) > 0 && at(full, psychDe) > at(full, mathDe) && at(full, langDe) > at(full, psychDe));
const chem = composeGraderPrompt("german", { chem: true, psych: true });
check("chem swaps in for math", chem.includes(chemDe) && !chem.includes(mathDe));
check("chem takes precedence over psych, as in v1", !chem.includes(psychDe) && at(chem, langDe) > at(chem, chemDe) && chem.endsWith(langDe));
check("meter label", GRADER_METER === "concept_grade");
check("both language halves keep the primary-only rule", gradePromptsFor("german").concept_grade.includes("MASTERY und CORE_GAP beurteilen NUR das HAUPTKONZEPT") && gradePromptsFor("english").concept_grade.includes("MASTERY and CORE_GAP judge the PRIMARY concept only"));

// ── 3. parsing good and decorated blocks ─────────────────────────────────────
console.log("parsing replies");
const assess = (q: string, mastery: string, opts: { coreGap?: string; problem?: string; also?: string; nextFocus?: string; feedback?: string } = {}) => `===ASSESSMENT_START===
Q: ${q}
MASTERY: ${mastery}
CORE_GAP: ${opts.coreGap ?? "nein"}
PROBLEM: ${opts.problem ?? "nein"}
ALSO: ${opts.also ?? "-"}
NEXT_FOCUS: ${opts.nextFocus ?? "the confusion partner next"}
FEEDBACK:
${opts.feedback ?? `- Geschätzte Beherrschung dieser Aufgabe: ${mastery} %
- Was eine gute Antwort zeigen müsste:
  - nennt die quadrierte Abweichung
- Was der Student gut gemacht hat:
  - klare Definition
- Fehlende, vage oder falsche Bestandteile:
  - -
- Fachliches Feedback an den Studenten:
  - weiter so`}
===ASSESSMENT_END===`;

const goodReply = [
  assess("Q1", "85", { also: "K2=40; K7=85" }),
  assess("Q2", "30", { coreGap: "ja — verwechselt Varianz mit Standardabweichung" }),
].join("\n\n") + "\n\n===BATCH_SUMMARY_START===\nInsgesamt solide, arbeite als Nächstes an der Abgrenzung zur Standardabweichung.\n===BATCH_SUMMARY_END===";
const r1 = parseGraderReply(goodReply, ["Q1", "Q2"]);
check("both graded, none released", r1.graded.length === 2 && r1.released.length === 0, JSON.stringify(r1));
check("mastery read", r1.graded.find((g) => g.q === "Q1")?.mastery === 85);
check("ALSO parsed (K2=40; K7=85)", JSON.stringify(r1.graded.find((g) => g.q === "Q1")?.also) === JSON.stringify({ K2: 40, K7: 85 }));
check("CORE_GAP yes with note", r1.graded.find((g) => g.q === "Q2")?.coreGap === true && r1.graded.find((g) => g.q === "Q2")?.coreGapNote === "verwechselt Varianz mit Standardabweichung");
check("BATCH_SUMMARY captured", r1.summary.includes("Abgrenzung zur Standardabweichung"));
check("FEEDBACK verbatim works with goodAnswerBullets", JSON.stringify(goodAnswerBullets(r1.graded.find((g) => g.q === "Q1")!.feedback)) === JSON.stringify(["nennt die quadrierte Abweichung"]));

const decorated = `===ASSESSMENT_START===
- **Q:** Q1
**MASTERY:** 92 %
- CORE_GAP: **ja** — confuses variance with standard deviation
PROBLEM: **nein**
ALSO: k2: 40, K7=85
NEXT_FOCUS: ask for the formula next
FEEDBACK:
- Geschätzte Beherrschung dieser Aufgabe: 92 %
- Was eine gute Antwort zeigen müsste:
  - -
===ASSESSMENT_END===`;
const r2 = parseGraderReply(decorated, ["Q1"]);
check("decorated labels and bold flag word still parse", r2.graded.length === 1 && r2.graded[0].mastery === 92 && r2.graded[0].coreGap === true, JSON.stringify(r2));
check("decorated CORE_GAP note trimmed of trailing marks", r2.graded[0].coreGapNote === "confuses variance with standard deviation");
check("ALSO mixes ':' and '=' and lower-case handles", JSON.stringify(r2.graded[0].also) === JSON.stringify({ K2: 40, K7: 85 }));

// ── 4. released cases ─────────────────────────────────────────────────────────
console.log("released (never scored)");
const missingAndBad = [assess("Q1", "-"), assess("Q2", "unclear scrawl, cannot read")].join("\n\n");
const r3 = parseGraderReply(missingAndBad, ["Q1", "Q2", "Q3"]);
check("MASTERY \"-\" releases the answer", r3.released.some((x) => x.q === "Q1") && !r3.graded.some((g) => g.q === "Q1"));
check("an unreadable MASTERY releases the answer", r3.released.some((x) => x.q === "Q2"));
check("a Q with no block at all is released", r3.released.some((x) => x.q === "Q3" && x.reason === "no assessment block"));
check("nothing released ends up graded too", r3.graded.length === 0);

// ── 5. clamping, yes/ja/no/nein, unknown & duplicate Q ────────────────────────
console.log("clamping and flags");
check("clamped above 100", parseGraderReply(assess("Q1", "140"), ["Q1"]).graded[0].mastery === 100);
check("\"85 %\" and \"85%\" both read as 85", parseGraderReply(assess("Q1", "85 %"), ["Q1"]).graded[0].mastery === 85 && parseGraderReply(assess("Q1", "85%"), ["Q1"]).graded[0].mastery === 85);
const flags = (coreGap: string) => parseGraderReply(assess("Q1", "70", { coreGap }), ["Q1"]).graded[0];
check("English yes/no accepted", flags("yes — mixes up mean and median").coreGap === true && flags("no").coreGap === false);
check("German ja/nein accepted, case-insensitive", flags("JA — Kernfehler").coreGap === true && flags("NEIN").coreGap === false);
check("a bare flag with no note leaves an empty note", flags("ja").coreGapNote === "");
check("en dash, colon and an echoed template bracket tolerated", flags("ja – verwechselt s mit s²").coreGapNote === "verwechselt s mit s²" && flags("yes: mixes up mean and median").coreGapNote === "mixes up mean and median" && flags("[ja — Kernfehler]").coreGap === true && flags("[ja — Kernfehler]").coreGapNote === "Kernfehler" && flags("[nein]").coreGap === false);
const dashNote = parseGraderReply(assess("Q1", "- (Skizze 1 unleserlich)"), ["Q1"]);
check("\"- (Skizze 1 …)\" is not assessable, never mastery 1", dashNote.graded.length === 0 && dashNote.released.some((x) => x.q === "Q1"));
const qVariants = parseGraderReply([assess("**Q1**", "70"), assess("Q2 (Varianz)", "60"), assess("3", "50")].join("\n\n"), ["Q1", "Q2", "Q3"]);
check("decorated or bare Q values still match their id", qVariants.graded.map((g) => g.q).join(",") === "Q1,Q2,Q3" && qVariants.released.length === 0, JSON.stringify(qVariants.warnings));

const dup = [assess("Q1", "60", { nextFocus: "first" }), assess("Q1", "99", { nextFocus: "second" }), assess("Q9", "50")].join("\n\n");
const r4 = parseGraderReply(dup, ["Q1"]);
check("unknown Q dropped with a warning", r4.warnings.some((w) => w.includes("Q9")) && r4.graded.every((g) => g.q !== "Q9"));
check("a repeated Q keeps the first block", r4.graded.length === 1 && r4.graded[0].nextFocus === "first" && r4.warnings.some((w) => w.includes("twice")));

// ── 6. no reply at all ─────────────────────────────────────────────────────────
console.log("degenerate replies");
const empty = parseGraderReply("garbage, no markers at all", ["Q1", "Q2"]);
check("nothing parsed → every Q released, no throw", empty.graded.length === 0 && empty.released.length === 2 && empty.summary === "");

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptgrade checks passed");
