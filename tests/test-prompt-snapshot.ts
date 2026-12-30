// @suite snapshot
/**
 * BYTE snapshot of every prompt the app can send — run with `npm run test:snapshot`.
 * Pure, no LLM calls, no DB, no network.
 *
 * Sibling to `test:parity` (does every prompt exist in both languages?) and
 * `test:prompts` (does it still emit the parser's tokens?). This one asks the
 * third question those two cannot: is the TEXT still byte-for-byte what it was?
 * ~280 KB of hand-tuned prompt wording is the product's core asset, and the
 * checks that read it are all substring or regex checks — a dropped sentence, a
 * normalized dash, a lost trailing newline or a template literal re-indented by
 * a formatter passes every one of them and changes what the model is told.
 *
 * So: for every key below, sha256 + byte length of the UTF-8 text, compared
 * against `tests/snapshots/prompt-snapshot.json`. Any difference fails and prints the
 * remedy — an intentional prompt edit is `npm run test:snapshot -- --update`
 * plus the JSON in the same commit, where a reviewer sees exactly which keys
 * moved and by how many bytes.
 *
 * The key set is derived, never hand-listed where the app has its own census:
 * the prompt objects are walked by `Object.keys`. A prompt added without a
 * snapshot entry fails here as an UNKNOWN key. (v1's keys — its quiz, grading,
 * ledger, podcast, generation and tutor texts, the explainer registry, the
 * five-author and blueprint builders — left with v1 on 2026-11-29; their text is
 * in legacy/v1/README.md and their last hashes in git at v1-final.)
 *
 * WHAT A FAILURE PRINTS. Per key: the key, the old and the new byte length and
 * both hashes. The snapshot stores a digest, not the text, so the old bytes of
 * a key cannot be reconstructed from it; the first differing byte offset with
 * ±40 characters of context is therefore located in the SOURCE files the texts
 * come from, against their last committed version (`git show HEAD:<file>`). In
 * the ordinary case — an edit in the working tree — that is exactly the byte
 * that moved. Where git cannot answer (the edit is already committed, no
 * repository), the per-key hashes and lengths still name the key.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { GRADE_PROMPTS_DE, GRADE_PROMPTS_EN, gradePromptsFor } from "../src/lib/prompts/grade-prompts";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN, quizPromptsFor, STUDENT_CONTEXT_DE, STUDENT_CONTEXT_EN, studentContextFor } from "../src/lib/prompts/quiz-prompts";
import { CHEM_NOTATION_GRADING, CHEM_NOTATION_GRADING_EN, chemNotationGradingFor } from "../src/lib/prompts/chem-prompts";
import { MATH_NOTATION_GRADING, MATH_NOTATION_GRADING_EN, mathNotationGradingFor } from "../src/lib/prompts/math-prompts";
import { PSYCH_DIDACTICS_GRADING, PSYCH_DIDACTICS_GRADING_EN, psychDidacticsGradingFor } from "../src/lib/prompts/psych-prompts";
import { SHORTLIST_SYSTEM, JUDGE_SYSTEM } from "../src/lib/reading/daily-reading";
import { CATALOGUE_SYSTEM_INSTRUCTION } from "../src/lib/reading/library";

const SNAPSHOT_URL = new URL("./snapshots/prompt-snapshot.json", import.meta.url);
const SNAPSHOT_PATH = fileURLToPath(SNAPSHOT_URL);
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const UPDATE = process.argv.includes("--update");
const REMEDY = "intentional prompt edit? run: npm run test:snapshot -- --update and commit the JSON";

/** The files the texts above are built from — used only to locate a failure. */
const PROMPT_SOURCES = [
  "src/lib/prompts/grade-prompts.ts",
  "src/lib/prompts/quiz-prompts.ts",
  "src/lib/prompts/quiz-student-context.prompt.ts",
  "src/lib/prompts/chem-prompts.ts",
  "src/lib/prompts/math-prompts.ts",
  "src/lib/prompts/psych-prompts.ts",
  "src/lib/reading/daily-reading.ts",
  "src/lib/reading/library.ts",
];

// ── The census ───────────────────────────────────────────────────────────────

type Entry = { sha256: string; bytes: number };
const actual = new Map<string, Entry>();

function add(key: string, text: string): void {
  if (actual.has(key)) throw new Error(`duplicate snapshot key ${key} — every key must name one text`);
  if (typeof text !== "string") throw new Error(`snapshot key ${key} is not a string`);
  const buf = Buffer.from(text, "utf8");
  actual.set(key, { sha256: createHash("sha256").update(buf).digest("hex"), bytes: buf.length });
}

/** Resolver results that are objects are pinned as their JSON — key order included. */
const addJson = (key: string, value: unknown) => add(key, JSON.stringify(value));

const LANGUAGES = ["german", "english", "englisch", "klingonisch"] as const;

// 1. Shipped constants, every key of every prompt object, both languages.
for (const [name, obj] of [["QUIZ_PROMPTS_DE", QUIZ_PROMPTS_DE], ["QUIZ_PROMPTS_EN", QUIZ_PROMPTS_EN],
  ["GRADE_PROMPTS_DE", GRADE_PROMPTS_DE], ["GRADE_PROMPTS_EN", GRADE_PROMPTS_EN]] as [string, Record<string, string>][]) {
  for (const key of Object.keys(obj)) add(`${name}.${key}`, obj[key]);
}
add("STUDENT_CONTEXT_DE", STUDENT_CONTEXT_DE);
add("STUDENT_CONTEXT_EN", STUDENT_CONTEXT_EN);

// 2. Every resolver, for the two shipped languages and two that must fall back to German.
const OBJECT_RESOLVERS: [string, (l: string) => unknown][] = [
  ["quizPromptsFor", quizPromptsFor],
  ["gradePromptsFor", gradePromptsFor],
];
const STRING_RESOLVERS: [string, (l: string) => string][] = [
  ["studentContextFor", studentContextFor],
  ["chemNotationGradingFor", chemNotationGradingFor],
  ["mathNotationGradingFor", mathNotationGradingFor],
  ["psychDidacticsGradingFor", psychDidacticsGradingFor],
];
for (const lang of LANGUAGES) {
  for (const [name, fn] of OBJECT_RESOLVERS) addJson(`${name}("${lang}")`, fn(lang));
  for (const [name, fn] of STRING_RESOLVERS) add(`${name}("${lang}")`, fn(lang));
}

// 3. Every raw exported constant of the three addenda modules.
for (const [name, text] of [
  ["CHEM_NOTATION_GRADING", CHEM_NOTATION_GRADING],
  ["CHEM_NOTATION_GRADING_EN", CHEM_NOTATION_GRADING_EN],
  ["MATH_NOTATION_GRADING", MATH_NOTATION_GRADING],
  ["MATH_NOTATION_GRADING_EN", MATH_NOTATION_GRADING_EN],
  ["PSYCH_DIDACTICS_GRADING", PSYCH_DIDACTICS_GRADING],
  ["PSYCH_DIDACTICS_GRADING_EN", PSYCH_DIDACTICS_GRADING_EN],
] as [string, string][]) add(name, text);

// 4. The three English-only system instructions (D15: they stay English by design).
add("SHORTLIST_SYSTEM", SHORTLIST_SYSTEM);
add("JUDGE_SYSTEM", JUDGE_SYSTEM);
add("CATALOGUE_SYSTEM_INSTRUCTION", CATALOGUE_SYSTEM_INSTRUCTION);

// ── Compare or update ────────────────────────────────────────────────────────

const sortedJson = (entries: Map<string, Entry>): string => {
  const out: Record<string, Entry> = {};
  for (const key of [...entries.keys()].sort()) out[key] = entries.get(key)!;
  return `${JSON.stringify(out, null, 2).replace(/\r\n/g, "\n")}\n`;
};

/** First differing byte of two buffers, or -1 when one is a prefix of the other. */
function firstDiff(a: Buffer, b: Buffer): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}

const context = (buf: Buffer, offset: number) =>
  JSON.stringify(buf.subarray(Math.max(0, offset - 40), Math.min(buf.length, offset + 40)).toString("utf8"));

/** Where did the bytes move? Answered from the source files, against HEAD. */
function locateSourceEdits(): string[] {
  const lines: string[] = [];
  for (const rel of PROMPT_SOURCES) {
    if (!existsSync(`${REPO_ROOT}${rel}`)) continue;
    let head: Buffer;
    try {
      head = execFileSync("git", ["show", `HEAD:${rel}`], { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 });
    } catch {
      continue;
    }
    const now = readFileSync(`${REPO_ROOT}${rel}`);
    const off = firstDiff(head, now);
    if (off < 0) continue;
    lines.push(`  ${rel}: first differing byte offset ${off} (HEAD ${head.length} B → now ${now.length} B)`);
    lines.push(`    HEAD ±40: ${context(head, off)}`);
    lines.push(`    now  ±40: ${context(now, off)}`);
  }
  return lines;
}

if (UPDATE) {
  const before = existsSync(SNAPSHOT_PATH) ? JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) as Record<string, Entry> : {};
  writeFileSync(SNAPSHOT_PATH, sortedJson(actual), "utf8");
  let changed = 0;
  for (const [key, entry] of actual) {
    const old = before[key];
    if (!old) { console.log(`  + ${key} (${entry.bytes} B)`); changed++; }
    else if (old.sha256 !== entry.sha256) { console.log(`  ~ ${key} (${old.bytes} B → ${entry.bytes} B)`); changed++; }
  }
  for (const key of Object.keys(before)) if (!actual.has(key)) { console.log(`  - ${key} (${before[key].bytes} B)`); changed++; }
  console.log(`\nwrote ${actual.size} prompt hashes to tests/snapshots/prompt-snapshot.json (${changed} key(s) added, changed or removed)`);
  process.exit(0);
}

if (!existsSync(SNAPSHOT_PATH)) {
  console.error(`prompt-snapshot.json missing at ${SNAPSHOT_PATH}\n${REMEDY}`);
  process.exit(1);
}

const expected = JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) as Record<string, Entry>;
const failures: string[] = [];

for (const [key, entry] of actual) {
  const old = expected[key];
  if (!old) {
    failures.push(`UNKNOWN KEY ${key} — not in the snapshot (${entry.bytes} B, sha256 ${entry.sha256})`);
    continue;
  }
  if (old.sha256 === entry.sha256 && old.bytes === entry.bytes) continue;
  failures.push(
    `CHANGED ${key}\n    bytes  ${old.bytes} → ${entry.bytes}\n    sha256 ${old.sha256}\n        →  ${entry.sha256}`,
  );
}
for (const key of Object.keys(expected)) {
  if (!actual.has(key)) failures.push(`MISSING KEY ${key} — the snapshot has it, this run does not (${expected[key].bytes} B)`);
}

console.log(`prompt byte snapshot: ${actual.size} keys, ${[...actual.values()].reduce((n, e) => n + e.bytes, 0)} bytes of prompt text`);

if (failures.length) {
  console.error(`\n${failures.length} prompt snapshot difference(s):\n`);
  for (const f of failures) console.error(`  ${f}`);
  const located = locateSourceEdits();
  if (located.length) {
    console.error("\nwhere the source changed since HEAD:");
    for (const l of located) console.error(l);
  } else {
    console.error("\n(no prompt source file differs from HEAD — the edit is committed; compare with the commit that last wrote the JSON)");
  }
  console.error(`\n${REMEDY}`);
  process.exit(1);
}

console.log("\nevery prompt is byte-identical to the snapshot");
