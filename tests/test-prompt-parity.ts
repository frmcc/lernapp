// @suite parity
/**
 * Bilingual COVERAGE test — run with `npm run test:parity`. Pure, no LLM calls.
 *
 * Sibling to `test:prompts`, and a different question. That suite pins the
 * parser CONTRACT (does the prompt still emit the tokens markers.ts keys on).
 * This one pins COVERAGE: does every prompt the app can send exist in BOTH
 * languages, and is the English one actually English?
 *
 * Why it needs its own suite: the app's UI language is German, so a German
 * prompt is exercised on every run and an English gap can sit undetected until
 * an English-language account hits that exact step. Three failure shapes are
 * possible and all three are silent:
 *   • a key added to QUIZ_PROMPTS_DE and forgotten in _EN (TypeScript catches
 *     this for the typed objects — `typeof QUIZ_PROMPTS_DE` — but NOT for the
 *     function-built prompts, where an `en ?` branch can simply be missing),
 *   • a copy-paste that leaves the German text under the English name,
 *   • a translation that drops a `===MARKER===` or a `{PLACEHOLDER}` and so
 *     silently unparseable output for English users only.
 *
 * THE PAIR-FILE CENSUS (§7) IS THE IMPORTANT ONE: it globs src/lib/prompts/, so a
 * prompt being ADDED is checked without anyone having to extend this file. (v1's
 * explainer registry, its ledger, podcast and generation/tutor addenda and the
 * special sheets left with v1 on 2026-11-29: legacy/v1/README.md.)
 */
import { readdirSync } from "node:fs";
import { GRADE_PROMPTS_DE, GRADE_PROMPTS_EN, gradePromptsFor } from "../src/lib/prompts/grade-prompts";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN, STUDENT_CONTEXT_DE, STUDENT_CONTEXT_EN, quizPromptsFor, studentContextFor } from "../src/lib/prompts/quiz-prompts";
import { CHEM_NOTATION_GRADING, CHEM_NOTATION_GRADING_EN, chemNotationGradingFor } from "../src/lib/prompts/chem-prompts";
import { PSYCH_DIDACTICS_GRADING, PSYCH_DIDACTICS_GRADING_EN, psychDidacticsGradingFor } from "../src/lib/prompts/psych-prompts";
import { MATH_NOTATION_GRADING, MATH_NOTATION_GRADING_EN, mathNotationGradingFor } from "../src/lib/prompts/math-prompts";
import { SHORTLIST_SYSTEM, JUDGE_SYSTEM } from "../src/lib/reading/daily-reading";
import { CATALOGUE_SYSTEM_INSTRUCTION } from "../src/lib/reading/library";
import { intervalLabelFor } from "../src/lib/reviews/srs";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const markersOf = (s: string) => [...new Set([...(s || "").matchAll(/===[A-Z0-9_]+===/g)].map((m) => m[0]))].sort();
const placeholdersOf = (s: string) => [...new Set([...(s || "").matchAll(/\{[A-Z_]+\}/g)].map((m) => m[0]))].sort();
const eq = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

/* German words with no English homograph. Applied to the ENGLISH side only,
   and AFTER quoted spans are removed: a notation addendum legitimately quotes
   BOTH heading spellings ("Aufgabe N" / "Task N") because it must protect both
   from LaTeX wrapping, and that is a parser token, not a translation leak. */
const unquoted = (s: string) => (s || "").replace(/[„"“”'][^"“”„'\n]{0,80}["“”'']/g, " ");
const GERMAN_WORD = /\b(Aufgaben?|Beherrschung|Entscheidung|Hinweise?|Priorität|Vermeidungslog|Abschnitte?|Bewertung|Antworten?|Erklärung|Begründung|Vorlesung|Studierende|Verwechslung|Formulierung|Kurzabruf|Punktzahl|nicht|oder|eine|und)\b/;
const looksGerman = (s: string) => GERMAN_WORD.test(unquoted(s));

// ── 1. Every DE/EN pair the app ships ────────────────────────────────────────
type Pair = [name: string, de: string, en: string];
const pairs: Pair[] = [];
for (const k of Object.keys(GRADE_PROMPTS_DE)) {
  pairs.push([`grade.${k}`, GRADE_PROMPTS_DE[k as keyof typeof GRADE_PROMPTS_DE], GRADE_PROMPTS_EN[k as keyof typeof GRADE_PROMPTS_EN]]);
}
for (const k of Object.keys(QUIZ_PROMPTS_DE)) {
  pairs.push([`quiz.${k}`, QUIZ_PROMPTS_DE[k as keyof typeof QUIZ_PROMPTS_DE], QUIZ_PROMPTS_EN[k as keyof typeof QUIZ_PROMPTS_EN]]);
}
pairs.push(["student_context", STUDENT_CONTEXT_DE, STUDENT_CONTEXT_EN]);
pairs.push(["chem.grading", CHEM_NOTATION_GRADING, CHEM_NOTATION_GRADING_EN]);
pairs.push(["psych.grading", PSYCH_DIDACTICS_GRADING, PSYCH_DIDACTICS_GRADING_EN]);
pairs.push(["math.grading", MATH_NOTATION_GRADING, MATH_NOTATION_GRADING_EN]);

console.log(`every shipped prompt exists on both sides (${pairs.length} pairs)`);
for (const [name, de, en] of pairs) {
  check(`${name}: DE present`, !!de && de.trim().length > 20);
  check(`${name}: EN present`, !!en && en.trim().length > 20);
  check(`${name}: not the same text under both names`, de !== en);
  check(`${name}: markers identical`, eq(markersOf(de), markersOf(en)), `DE=[${markersOf(de)}] EN=[${markersOf(en)}]`);
  check(`${name}: placeholders identical`, eq(placeholdersOf(de), placeholdersOf(en)), `DE=[${placeholdersOf(de)}] EN=[${placeholdersOf(en)}]`);
  check(`${name}: EN carries no untranslated German`, !looksGerman(en), (GERMAN_WORD.exec(unquoted(en)) || [])[0]);
}

// Key-set parity is type-enforced for these two (`typeof X_DE`), but a cast
// or a widened type would void that silently — assert it at runtime too.
console.log("key sets match exactly");
for (const [name, de, en] of [
  ["grade", GRADE_PROMPTS_DE, GRADE_PROMPTS_EN], ["quiz", QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN],
] as [string, object, object][]) {
  check(`${name}: DE and EN have the same keys`,
    JSON.stringify(Object.keys(de).sort()) === JSON.stringify(Object.keys(en).sort()),
    `DE=[${Object.keys(de).sort()}] EN=[${Object.keys(en).sort()}]`);
}

// ── 3. Resolvers pick the right side, and default to German ──────────────────
console.log("language resolvers");
{
  const cases: [string, (l: string) => unknown, unknown, unknown][] = [
    ["quizPromptsFor", quizPromptsFor, QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN],
    ["gradePromptsFor", gradePromptsFor, GRADE_PROMPTS_DE, GRADE_PROMPTS_EN],
    ["studentContextFor", studentContextFor, STUDENT_CONTEXT_DE, STUDENT_CONTEXT_EN],
    ["chemNotationGradingFor", chemNotationGradingFor, CHEM_NOTATION_GRADING, CHEM_NOTATION_GRADING_EN],
    ["psychDidacticsGradingFor", psychDidacticsGradingFor, PSYCH_DIDACTICS_GRADING, PSYCH_DIDACTICS_GRADING_EN],
    ["mathNotationGradingFor", mathNotationGradingFor, MATH_NOTATION_GRADING, MATH_NOTATION_GRADING_EN],
  ];
  for (const [name, fn, de, en] of cases) {
    check(`${name}("english") → EN`, fn("english") === en);
    check(`${name}("german") → DE`, fn("german") === de);
    // Anything unrecognised must land on German, the app's default — never on
    // undefined, which would send an empty system instruction.
    check(`${name}(garbage) → DE (never undefined)`, fn("klingonisch") === de);
  }
}

// The interval labels name graded reviews in the done feed in both languages.
console.log("interval labels");
for (let level = 0; level <= 5; level++) {
  const de = intervalLabelFor(level, "german");
  const en = intervalLabelFor(level, "english");
  check(`level ${level}: both languages present and distinct`, !!de && !!en && de !== en, `de="${de}" en="${en}"`);
}

// ── 4. The deliberate English-only prompts, pinned as such ───────────────────
// Not an oversight and not to be "fixed": these three serve the single-tenant
// Abendkapitel/library path, whose material is English and whose reader is one
// person. Both daily-reading prompts pin the ANSWER language explicitly
// because their input quotes German feedback and a model answering in the
// input's register has been seen live. Pinned here so the intent is visible
// and a future translation is a deliberate act rather than a silent drift.
console.log("deliberately English-only (single-tenant library path)");
{
  check("daily-reading SHORTLIST_SYSTEM pins its answer language", /answer in ENGLISH regardless/i.test(SHORTLIST_SYSTEM));
  check("daily-reading JUDGE_SYSTEM pins its answer language", /answer in ENGLISH regardless/i.test(JUDGE_SYSTEM));
  check("library CATALOGUE_SYSTEM_INSTRUCTION is English", !looksGerman(CATALOGUE_SYSTEM_INSTRUCTION) && CATALOGUE_SYSTEM_INSTRUCTION.length > 100);
}

// ── 7. One file per prompt: no orphan, every pair wired ─────────────────────
// Each `<quiz|grade>-<key>.prompt.ts` in src/lib/prompts/ exports exactly one
// const shaped `{ de, en }`, and both halves are the ones an assembler ships.
// Globbing the folder is what makes this survive a prompt being ADDED: a new
// pair file nobody assembles type-checks, snapshots and reaches no model, and a
// prompt whose pair file went missing would leave an assembler exporting text
// that lives nowhere. Neither is visible in the other sections.
const PAIR_FILES = readdirSync(new URL("../src/lib/prompts/", import.meta.url)).filter((f) => f.endsWith(".prompt.ts")).sort();
const shippedDe = new Set<string>([...Object.values(QUIZ_PROMPTS_DE), ...Object.values(GRADE_PROMPTS_DE), STUDENT_CONTEXT_DE]);
const shippedEn = new Set<string>([...Object.values(QUIZ_PROMPTS_EN), ...Object.values(GRADE_PROMPTS_EN), STUDENT_CONTEXT_EN]);
const wiredDe = new Set<string>();

async function checkPairFiles() {
  console.log(`one file per prompt: every pair file is wired into an assembler (${PAIR_FILES.length} files)`);
  for (const file of PAIR_FILES) {
    const mod = (await import(`../src/lib/prompts/${file}`)) as Record<string, unknown>;
    const names = Object.keys(mod).filter((n) => n !== "default");
    const one = names.length === 1;
    check(`${file}: exports exactly one const`, one, names.join(", ") || "(none)");
    if (!one) continue;
    const value = mod[names[0]] as { de?: unknown; en?: unknown } | undefined;
    const shaped = !!value && typeof value === "object" && typeof value.de === "string" && typeof value.en === "string";
    check(`${file}: ${names[0]} is a { de, en } pair`, shaped, shaped ? undefined : typeof value);
    if (!shaped) continue;
    const de = value.de as string;
    const en = value.en as string;
    check(`${file}: markers identical`, eq(markersOf(de), markersOf(en)), `DE=[${markersOf(de)}] EN=[${markersOf(en)}]`);
    check(`${file}: placeholders identical`, eq(placeholdersOf(de), placeholdersOf(en)), `DE=[${placeholdersOf(de)}] EN=[${placeholdersOf(en)}]`);
    check(`${file}: EN carries no untranslated German`, !looksGerman(en), (GERMAN_WORD.exec(unquoted(en)) || [])[0]);
    check(`${file}: the DE half is the text an assembler ships`, shippedDe.has(de), "orphan: no assembler exports it");
    check(`${file}: the EN half is the text an assembler ships`, shippedEn.has(en), "orphan: no assembler exports it");
    wiredDe.add(de);
  }
  check(`every assembled prompt comes from a pair file (${wiredDe.size}/${shippedDe.size})`,
    wiredDe.size === shippedDe.size,
    wiredDe.size < shippedDe.size
      ? `${shippedDe.size - wiredDe.size} assembled prompt(s) have no pair file`
      : `${wiredDe.size - shippedDe.size} pair file(s) are not assembled`);
}

// The pair files are read with `import()`, so the verdict waits for that promise.
void checkPairFiles().then(() => {
  if (failures) { console.error(`\n${failures} bilingual-coverage check(s) FAILED`); process.exit(1); }
  console.log("\nall bilingual-coverage checks passed");
});
