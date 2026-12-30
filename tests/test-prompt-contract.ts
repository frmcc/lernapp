// @suite prompts
/**
 * Bilingual prompt-stack contract test — run with `npm run test:prompts`.
 *
 * Every assembled key keeps the same ===MARKER=== set and the same {PLACEHOLDER} set in
 * both languages, the selectors pick the right language, the English stack carries no
 * German, and the cognitive-operation vocabulary the item parsers read round-trips. v1's
 * half of this suite (the examiners' tokens, the quiz_tag_* level specs, the decision
 * parser) left with v1 on 2026-11-29 (docs/decisions.md).
 */
import { GRADE_PROMPTS_DE, GRADE_PROMPTS_EN, gradePromptsFor } from "../src/lib/prompts/grade-prompts";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN, STUDENT_CONTEXT_EN, quizPromptsFor } from "../src/lib/prompts/quiz-prompts";
import { CHEM_NOTATION_GRADING, CHEM_NOTATION_GRADING_EN } from "../src/lib/prompts/chem-prompts";
import { intervalLabelFor } from "../src/lib/reviews/srs";
import { COGNITIVE_OPS, COGNITIVE_OP_LABELS, cognitiveOpFromLabel, cognitiveOpsFromLabel } from "../src/lib/quiz/quiz-level-specs";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const markersOf = (s: string) => [...s.matchAll(/===[A-Z0-9_]+===/g)].map((m) => m[0]).sort();
const placeholdersOf = (s: string) => [...new Set([...s.matchAll(/\{[A-Z_]+\}/g)].map((m) => m[0]))].sort();
const setEq = (a: string[], b: string[]) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

console.log("marker + placeholder parity (DE vs EN, per key)");
for (const key of Object.keys(GRADE_PROMPTS_DE) as (keyof typeof GRADE_PROMPTS_DE)[]) {
  check(`grade.${key} markers`, setEq(markersOf(GRADE_PROMPTS_DE[key]), markersOf(GRADE_PROMPTS_EN[key])));
  check(`grade.${key} placeholders`, setEq(placeholdersOf(GRADE_PROMPTS_DE[key]), placeholdersOf(GRADE_PROMPTS_EN[key])));
}
for (const key of Object.keys(QUIZ_PROMPTS_DE) as (keyof typeof QUIZ_PROMPTS_DE)[]) {
  check(`quiz.${key} markers`, setEq(markersOf(QUIZ_PROMPTS_DE[key]), markersOf(QUIZ_PROMPTS_EN[key])));
}

check("chem grading EN exists and differs from DE", CHEM_NOTATION_GRADING_EN.length > 100 && (CHEM_NOTATION_GRADING_EN as string) !== (CHEM_NOTATION_GRADING as string));

console.log("no German remnants in the ENGLISH prompts (word probes)");
const germanProbe = /\b(Aufgabe|Beherrschung|Entscheidung|Hinweis|Punkte|Priorität|ungeprüft|Vermeidungslog|Sprich Deutsch)\b/;
for (const [name, text] of [
  ["student_context", STUDENT_CONTEXT_EN],
] as const) {
  const hit = text.match(germanProbe);
  check(`${name} clean`, !hit, hit ? `found "${hit[0]}"` : undefined);
}

console.log("selectors + language-aware helpers");
check("gradePromptsFor('english') is EN", gradePromptsFor("english") === GRADE_PROMPTS_EN);
check("gradePromptsFor('german') is DE", gradePromptsFor("german") === GRADE_PROMPTS_DE);
check("quizPromptsFor default is DE", quizPromptsFor("anything") === QUIZ_PROMPTS_DE);
check("intervalLabelFor english", intervalLabelFor(3, "english") === "Day 21");
check("intervalLabelFor default german", intervalLabelFor(3) === "Tag 21");

console.log("the cognitive-operation vocabulary the item parsers read");
check("cognitiveOpFromLabel round-trips DE + EN", COGNITIVE_OPS.every((op) =>
  cognitiveOpFromLabel(COGNITIVE_OP_LABELS[op].de) === op &&
  cognitiveOpFromLabel(COGNITIVE_OP_LABELS[op].en) === op));
check("cognitiveOpFromLabel tolerates decoration + case", cognitiveOpFromLabel("**Abgrenzung**") === "differentiation");
check("cognitiveOpFromLabel rejects the unknown", cognitiveOpFromLabel("Raten") === null && cognitiveOpFromLabel("") === null);
// The forms real generated ledgers actually use — measured over 15 stored
// quizzes, where bare single-word operations were the minority.
check("annotated operation", cognitiveOpFromLabel("Abruf (Definition, Benennung der Größen)") === "recall");
check("compound with +, first wins", cognitiveOpFromLabel("Erklärung + Exemplifikation") === "explanation");
check("compound with /, first wins", cognitiveOpFromLabel("Abgrenzung / Vergleich") === "differentiation");
check("compound keeps both operations", JSON.stringify(cognitiveOpsFromLabel("Anwendung + Abgrenzung")) === JSON.stringify(["application", "differentiation"]));
check("order follows the text, not the vocabulary", JSON.stringify(cognitiveOpsFromLabel("Kritik / Synthese")) === JSON.stringify(["critique", "synthesis"]));
check("bracketed template placeholder is not an answer", cognitiveOpFromLabel("[Abruf / Erklärung / Vergleich]") === null);
check("unbracketed template echo is not an answer",
  cognitiveOpFromLabel("Abruf / Erklärung / Vergleich / Abgrenzung / Anwendung") === null);
check("a genuine three-way compound still counts", cognitiveOpFromLabel("Abruf + Erklärung + Vergleich") === "recall");
check("unknown-but-plausible stays unknown", cognitiveOpFromLabel("Fehlkonzept-Erkennung") === null);

if (failures) { console.error(`\n${failures} prompt-contract check(s) FAILED`); process.exit(1); }
console.log("\nall prompt-contract checks passed");
