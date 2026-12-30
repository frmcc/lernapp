// dev · Konzept-Lernen steps 1–2: run a lecture through the two upload calls, or grade answers to its questions, and write a report
/**
 * concept-preview.ts — see what Konzept-Lernen (v2) makes of a real lecture, before anything
 * is stored (docs/concepts.md, steps 1–2).
 *
 * Preview mode (step 1) — upload the material, get concepts, cards and first questions:
 *   npx tsx scripts/concept-preview.ts --file path/to/lecture.pdf [--file more.pdf]
 *       [--subject "Ethics of AI"] [--lang german|english] [--model gemini-cli-flash-latest]
 *       [--a-cap 6] [--known "Concept A; Concept B"] [--out dir] [--note "what changed"] [--open]
 *
 * Grade mode (step 2) — grade a batch of answers to a previous preview's questions:
 *   npx tsx scripts/concept-preview.ts --grade <preview-out-dir> --answers <answers.json>
 *       [--lang german|english] [--model gemini-cli-flash-latest]
 *       [--out dir] [--note "what changed"] [--open]
 *
 * Preview mode runs src/lib/quiz/concept-upload.ts › draftConceptUpload — the same two calls
 * the step-3 upload route will make: the inventory (with the PDF) and the first questions
 * (text only). It writes report.html, draft.json and the raw model replies to --out (default:
 * a folder in the system temp dir) and prints the path.
 *
 * Grade mode reads a preview's draft.json plus an answers.json ({ "S1": "answer text", … },
 * keyed by the question ITEM ids draft.json's questions carry — an absent or blank id is
 * simply not graded, never scored as 0) and runs ONE grader call, exactly the request/reply contract of
 * src/lib/grading/concept-grader.ts. It writes grade.json, grader.txt (the raw reply) and
 * grade-report.html to --out (default <preview-out-dir>/grade-<timestamp>).
 *
 * Neither mode writes to any database; a batch grading run computes no schedule (that is
 * step 4's ladder) — only a preview outcome per concept from this one batch's grades.
 *
 * Isolation, exactly as scripts/dev-local.sh: the Turso variables are blanked so no code
 * can reach prod, the database is the local dev-local.db (only to resolve the account the
 * Abo gate checks), and the Gemini-Abo runs on this Mac's own keychain login for
 * --email (default guest@local.test). With --api the calls go to the Gemini API with
 * GEMINI_API_KEY from .env instead (billed to that key, not metered).
 */
import { config as loadEnv } from "dotenv";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ConceptDraft } from "../src/lib/quiz/concept-upload";
import type { WriterLecture } from "../src/lib/quiz/concept-questions";
import type { Stufe } from "../src/lib/concepts/concept-card";
import type { GraderItem, GradedAnswer } from "../src/lib/grading/concept-grader";
import { renderGradeReport, renderReport, type BatchRow } from "./concept-report";

const argv = process.argv.slice(2);
const values = (name: string) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []));
const value = (name: string, fallback: string) => values(name)[0] ?? fallback;
const flag = (name: string) => argv.includes(`--${name}`);

const FILES = values("file");
const LANG = value("lang", "german") === "english" ? "english" : "german";
const USE_API = flag("api");
const MODEL = value("model", USE_API ? "gemini-flash-latest" : "gemini-cli-flash-latest");
const EMAIL = value("email", "guest@local.test");
const A_CAP = parseInt(value("a-cap", "6"), 10);
const KNOWN = value("known", "").split(";").map((s) => s.trim()).filter(Boolean);
const SUBJECT = value("subject", "");

// ── grade mode ───────────────────────────────────────────────────────────────
const GRADE_DIR = value("grade", "");
const ANSWERS_FILE = value("answers", "");

/** dev-local.db of the main checkout when run from a worktree, else the cwd's. */
function devDb(): string {
  const explicit = values("db")[0];
  if (explicit) return path.resolve(explicit);
  const here = path.resolve("dev-local.db");
  if (fs.existsSync(here)) return here;
  const main = path.resolve("../../../dev-local.db");
  return fs.existsSync(main) ? main : here;
}

function mimeOf(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".txt" || ext === ".md") return "text/plain";
  throw new Error(`unsupported file type ${ext} (pdf, png, jpg, txt, md)`);
}

async function main() {
  if (GRADE_DIR) return runGrade();
  return runPreview();
}

async function runPreview() {
  if (!FILES.length) {
    console.error("usage: npx tsx scripts/concept-preview.ts --file lecture.pdf [--lang english] [--open] (see the header)");
    process.exit(2);
  }
  loadEnv({ quiet: true });
  // dev-local.sh's isolation, set before any app module loads
  process.env.TURSO_DATABASE_URL = "";
  process.env.TURSO_AUTH_TOKEN = "";
  process.env.DATABASE_URL = `file:${devDb()}`;
  if (!USE_API) {
    process.env.GEMINI_SUBSCRIPTION_EMAILS = EMAIL;
    process.env.GEMINI_CLI_LOCAL_LOGIN = "1";
    process.env.GEMINI_CLI_OAUTH_CREDS = "";
    process.env.GEMINI_CLI_RELAY_URL = "";
  }

  const { GoogleGenAI } = await import("@google/genai");
  const { prisma } = await import("../src/lib/db");
  const { draftConceptUpload, materialParts } = await import("../src/lib/quiz/concept-upload");

  let userId: string | undefined;
  if (!USE_API) {
    const user = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
    if (!user) throw new Error(`no user ${EMAIL} in ${process.env.DATABASE_URL} — run scripts/seed-dev-local.ts first, or use --api`);
    userId = user.id;
  }

  const files = FILES.map((f) => ({ name: path.basename(f), mimeType: mimeOf(f), bytes: fs.readFileSync(path.resolve(f)) }));
  const material = materialParts(files.filter((f) => f.mimeType !== "text/plain"), files.filter((f) => f.mimeType === "text/plain").map((f) => f.bytes.toString("utf8")).join("\n\n"), LANG);
  if (SUBJECT) material.unshift({ text: `${LANG === "english" ? "Module" : "Modul"}: ${SUBJECT}` });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = path.resolve(value("out", path.join(os.tmpdir(), "concept-preview", `${path.parse(FILES[0]).name}-${stamp}`)));
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`files    ${files.map((f) => `${f.name} (${(f.bytes.length / 1048576).toFixed(1)} MB)`).join(", ")}`);
  console.log(`model    ${MODEL}${USE_API ? " (API key)" : ` (Abo via ${EMAIL})`} · language ${LANG} · A-cap ${A_CAP}`);
  const t0 = Date.now();
  let spent = 0;
  const draft = await draftConceptUpload({
    ai: new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "unset" }),
    material,
    knownConcepts: KNOWN,
    language: LANG,
    aCap: A_CAP,
    models: { inventory: MODEL, questions: MODEL },
    userId,
    progress: (m) => console.log(`  … ${m}`),
    onSpend: (c) => { spent += c; },
  }).catch(async (err: unknown) => {
    await prisma.$disconnect();
    throw err;
  });
  await prisma.$disconnect();

  fs.writeFileSync(path.join(outDir, "inventory.txt"), draft.raw.inventory);
  fs.writeFileSync(path.join(outDir, "questions.txt"), draft.raw.questions);
  fs.writeFileSync(path.join(outDir, "draft.json"), JSON.stringify({ model: MODEL, language: LANG, files: files.map((f) => f.name), ...draft, raw: undefined }, null, 2));
  const html = renderReport({ draft, model: MODEL, lang: LANG, files: files.map((f) => f.name), totalMs: Date.now() - t0, api: USE_API, credits: spent, note: value("note", "") });
  const report = path.join(outDir, "report.html");
  fs.writeFileSync(report, html);

  const tracked = draft.concepts.filter((c) => c.tracked).length;
  console.log(`\n${draft.concepts.length} concepts (${tracked} A tracked) · ${draft.questions.length}/${draft.slots.length} questions · ${draft.warnings.length} warnings · ${draft.calls} calls · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  console.log(`report   ${report}`);
  if (flag("open")) execFile("open", [report]);
}

// ── grade mode ───────────────────────────────────────────────────────────────
/** The draft.json runPreview writes: draftConceptUpload's ConceptDraft minus its raw replies
 *  (dropped before the JSON.stringify) plus the three fields the report also wants. */
type PreviewDraft = Omit<ConceptDraft, "raw"> & { model: string; language: string; files: string[] };

const itemIndex = (item: string): number => parseInt(item.replace(/^\D+/, ""), 10) || 0;

function loadPreviewDraft(dir: string): PreviewDraft {
  const file = path.join(path.resolve(dir), "draft.json");
  if (!fs.existsSync(file)) throw new Error(`no draft.json in ${dir} — run a preview (--file) first`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as PreviewDraft;
}

/**
 * This batch's preview verdict for one concept, from only ITS graded rows (an ungraded
 * sibling in the same cycle is not counted for or against it — the real decide-when-every-
 * slot-is-graded rule is step 4's, this is a one-batch preview): a void row (PROBLEM: yes) is
 * left out of the mean and never costs a lapse (docs/concepts.md §5); mean mastery ≥
 * `passFraction` (src/lib/concepts/concept-ladder.ts › PASS_FRACTION) and no core gap
 * climbs a Stufe; anything else comes back as a relearn; no graded row at all (every row
 * released, or none of the concept's questions were in this batch) stays due.
 */
function conceptOutcome(stufe: Stufe, graded: readonly GradedAnswer[], passFraction: number): string {
  if (!graded.length) return "not graded (stays due)";
  const counted = graded.filter((g) => !g.problem);
  if (!counted.length) return "question void (PROBLEM) — a new question replaces it, concept unchanged";
  const mean = counted.reduce((sum, g) => sum + (g.mastery ?? 0), 0) / counted.length;
  const anyCoreGap = counted.some((g) => g.coreGap);
  if (mean / 100 >= passFraction && !anyCoreGap) return `would climb to Stufe ${Math.min(5, stufe + 1)}`;
  return "would come back in 1–3 days (relearn)";
}

async function runGrade() {
  if (!GRADE_DIR || !ANSWERS_FILE) {
    console.error(
      "usage: npx tsx scripts/concept-preview.ts --grade <preview-out-dir> --answers answers.json " +
      "[--lang english] [--model gemini-cli-flash-latest] [--out dir] [--note \"…\"] [--open] (see the header)",
    );
    process.exit(2);
  }
  const draft = loadPreviewDraft(GRADE_DIR);
  const answers = JSON.parse(fs.readFileSync(path.resolve(ANSWERS_FILE), "utf8")) as Record<string, string>;

  const langFlag = value("lang", "");
  const lang = langFlag === "english" || langFlag === "german" ? langFlag : draft.language === "english" ? "english" : "german";

  // A blank value counts as unanswered (an answers template with every id is fine): never graded.
  const answered = draft.questions
    .filter((q) => typeof answers[q.item] === "string" && answers[q.item].trim() !== "")
    .sort((a, b) => itemIndex(a.item) - itemIndex(b.item));
  if (!answered.length) {
    console.error(`no answered questions: none of the ${Object.keys(answers).length} key(s) in ${ANSWERS_FILE} match a question ITEM in ${GRADE_DIR}/draft.json`);
    process.exit(2);
  }
  const unmatched = Object.keys(answers).filter((k) => !draft.questions.some((q) => q.item === k));
  if (unmatched.length) console.log(`  (ignoring ${unmatched.length} answer key(s) with no matching question item: ${unmatched.join(", ")})`);

  const conceptByHandle = new Map(draft.concepts.map((c) => [c.handle, c]));
  const rows: BatchRow[] = answered.map((question, i) => ({
    item: question.item,
    q: `Q${i + 1}`,
    handle: question.slot.handle,
    conceptName: question.slot.conceptName,
    lectureId: question.slot.lectureId,
    stufe: question.slot.stufe,
    kind: question.slot.kind,
    operation: question.operation,
    question: question.text,
    answer: answers[question.item],
  }));
  const rowsByHandle = new Map<string, BatchRow[]>();
  for (const r of rows) rowsByHandle.set(r.handle, [...(rowsByHandle.get(r.handle) ?? []), r]);

  const items: GraderItem[] = rows.map((r, i) => ({
    q: r.q,
    conceptName: r.conceptName,
    lectureId: r.lectureId,
    stufe: r.stufe,
    kind: r.kind,
    operation: r.operation,
    card: answered[i].slot.card,
    question: r.question,
    expected: answered[i].expected,
    alsoCards: answered[i].also.flatMap((h) => {
      const c = conceptByHandle.get(h);
      return c ? [{ handle: h, name: c.name, card: c.card }] : [];
    }),
    answer: r.answer,
  }));
  const usedLectureIds = new Set(items.map((it) => it.lectureId));
  const lectures: WriterLecture[] = draft.lectures.filter((l) => usedLectureIds.has(l.id));

  loadEnv({ quiet: true });
  // dev-local.sh's isolation, set before any app module loads
  process.env.TURSO_DATABASE_URL = "";
  process.env.TURSO_AUTH_TOKEN = "";
  process.env.DATABASE_URL = `file:${devDb()}`;
  if (!USE_API) {
    process.env.GEMINI_SUBSCRIPTION_EMAILS = EMAIL;
    process.env.GEMINI_CLI_LOCAL_LOGIN = "1";
    process.env.GEMINI_CLI_OAUTH_CREDS = "";
    process.env.GEMINI_CLI_RELAY_URL = "";
  }

  const { GoogleGenAI } = await import("@google/genai");
  const { prisma } = await import("../src/lib/db");
  const { generateContentWithRetry } = await import("../src/lib/llm/gemini-retry");
  const { withGeminiCliModuleRotation } = await import("../src/lib/llm/gemini-cli-logins");
  const { composeGraderPrompt, graderUserParts, parseGraderReply, GRADER_METER } = await import("../src/lib/grading/concept-grader");
  const { PASS_FRACTION } = await import("../src/lib/concepts/concept-ladder");

  let userId: string | undefined;
  if (!USE_API) {
    const user = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
    if (!user) throw new Error(`no user ${EMAIL} in ${process.env.DATABASE_URL} — run scripts/seed-dev-local.ts first, or use --api`);
    userId = user.id;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = path.resolve(value("out", path.join(path.resolve(GRADE_DIR), `grade-${stamp}`)));
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`batch    ${items.length} answered question(s) · ${lectures.length} lecture(s)`);
  console.log(`model    ${MODEL}${USE_API ? " (API key)" : ` (Abo via ${EMAIL})`} · language ${lang}`);
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "unset" });
  let spent = 0;
  const t0 = Date.now();
  const replyText = await withGeminiCliModuleRotation(async () => {
    const progress = (m: string) => console.log(`  … ${m}`);
    const res = await generateContentWithRetry(ai, MODEL, {
      contents: [{ role: "user", parts: graderUserParts(lectures, items, lang) }],
      config: { systemInstruction: composeGraderPrompt(lang) },
    }, progress, GRADER_METER, userId, (c: number) => { spent += c; }, { language: lang });
    return res.text || "";
  }).catch(async (err: unknown) => {
    await prisma.$disconnect();
    throw err;
  });
  await prisma.$disconnect();
  const totalMs = Date.now() - t0;

  const result = parseGraderReply(replyText, items.map((it) => it.q));
  const gradedByQ = new Map(result.graded.map((g) => [g.q, g]));
  const releasedByQ = new Map(result.released.map((r) => [r.q, r.reason]));
  const outcomeByHandle = new Map<string, string>();
  for (const [handle, hRows] of rowsByHandle) {
    const graded = hRows.flatMap((r) => { const g = gradedByQ.get(r.q); return g ? [g] : []; });
    outcomeByHandle.set(handle, conceptOutcome(hRows[0].stufe, graded, PASS_FRACTION));
  }

  fs.writeFileSync(path.join(outDir, "grader.txt"), replyText);
  fs.writeFileSync(path.join(outDir, "grade.json"), JSON.stringify({
    model: MODEL, language: lang,
    sourceDir: path.resolve(GRADE_DIR), answersFile: path.resolve(ANSWERS_FILE),
    batch: rows.map(({ item, q, handle, conceptName, lectureId, stufe, kind }) => ({ item, q, handle, conceptName, lectureId, stufe, kind })),
    graded: result.graded, released: result.released, summary: result.summary, warnings: result.warnings,
    outcomes: [...outcomeByHandle.entries()].map(([handle, outcome]) => ({ handle, conceptName: rowsByHandle.get(handle)![0].conceptName, outcome })),
    timings: { totalMs }, calls: 1, credits: spent,
  }, null, 2));
  const html = renderGradeReport({
    rows, gradedByQ, releasedByQ, outcomeByHandle,
    summary: result.summary, warnings: result.warnings,
    model: MODEL, lang, api: USE_API, credits: spent, totalMs,
    note: value("note", ""), sourceDir: path.resolve(GRADE_DIR),
  });
  const report = path.join(outDir, "grade-report.html");
  fs.writeFileSync(report, html);

  console.log(`\n${result.graded.length} graded, ${result.released.length} released (stays due) · ${spent} credit(s) · ${(totalMs / 1000).toFixed(0)} s`);
  console.log(`report   ${report}`);
  if (flag("open")) execFile("open", [report]);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
