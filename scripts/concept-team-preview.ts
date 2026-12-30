// dev · Konzept-Lernen team engine (E2): a lecture through the team's intake, or its knowledge pipeline to the verifier → report.html
/**
 * concept-team-preview.ts — what the team engine makes of a real lecture, measured before he
 * uploads it (book §10.2 item 4, E2; docs/concepts-team.md).
 *
 *   npx tsx scripts/concept-team-preview.ts --file lecture.pdf [--file more.pdf] [--stage intake|verify]
 *       [--subject "Statistik I"] [--title "VL 3 Streuung"] [--lang german|english] [--expect details.txt]
 *       [--kern-cap 3] [--uploads-per-week 6] [--exam 2027-02-10] [--out dir] [--note "what changed"] [--open]
 *     verify only: [--email guest@local.test] [--api | --fake replies.json | --cloud-login] [--abo-width 1-8] [--pace 1-1000] [--pro <model>]
 *       [--flash <model>] [--max-min 90]
 *   npx tsx scripts/concept-team-preview.ts --report <out dir> [--expect details.txt] [--note "…"]   render again, no call
 *
 * Both stages run the upload itself (src/lib/quiz/concept-team-intake.ts › teamUploadIntake, then
 * concept-team-upload.ts › streamTeamUpload); the report shows every page, the tray's events and
 * each Reader call as the drainer composes it. --stage intake (default): no drain, no call.
 * --stage verify: the REAL registry and drainer (team-drain.ts › runDrainSlice) run the upload DAG
 *   (goal reader, Reader, builders, verifier, intake and barrier: cards, memory units) until the run settles;
 *   every other role fails at once, without a call. Canaries in every verify call (run input
 *   `canaries`, D34). --max-min or Ctrl-C stops the run (running calls finish).
 *
 * Isolation: a throwaway SQLite in the out folder (`prisma db push`), Turso, push and GCS variables
 * blanked, files archived as file:// copies, no re-kick, one account (--email), engine "team".
 * Model: the Abo on this Mac's keychain login (subscriptionOnly; --cloud-login: the .env token as in
 * prod, --email its Google account, concept-preview-login.ts); --api the API key from .env (billed);
 * --fake the scripted stand-in (team-fake.ts › scriptedGenerate, no call). --abo-width N: N agy
 * sessions (Abo lanes) per login; --pace N: N background calls an hour per login for this drain
 * (concept-preview-login.ts › pacedTeam; else the policy's). Caps are the
 * upload's own (T1, T2): default calendar, --kern-cap stored, --exam, --uploads-per-week as history.
 * Out folder: report.html, preview.json (P8's item preview reads its facts), preview.db, sources/,
 * measure.txt (the re-run comparison, printed too: scripts/concept-team-measure.ts).
 */
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { config as loadEnv } from "dotenv";
import type { TaskRecord, TeamGenerate, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import type { ReaderTaskInput } from "../src/lib/quiz/team-knowledge-io";
import type { QuizGenerationFile } from "../src/lib/quiz/quiz-generator";
import { parseExpected, renderTeamReport, type PreviewData, type PreviewMode, type PreviewRun } from "./concept-team-report";
import { collectRun } from "./concept-team-collect";
import { p9bExtras, writeMeasure } from "./concept-team-measure";
import { aboWidthArg, cloudLoginOn, cloudLoginProblem, cloudLoginTmp, envWithDotenv, isolatePreviewEnv, paceArg, pacedTeam } from "./concept-preview-login";

const argv = process.argv.slice(2);
const values = (name: string) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []));
const value = (name: string, fallback: string) => values(name)[0] ?? fallback;
const flag = (name: string) => argv.includes(`--${name}`);

function usage(problem?: string): never {
  if (problem) console.error(problem);
  console.error("usage: npx tsx scripts/concept-team-preview.ts --file lecture.pdf [--stage intake|verify] [--abo-width 1-8] [--pace 1-1000] … (see the header)");
  process.exit(2);
}
function num(name: string, min: number, max: number): number | null {
  const raw = values(name)[0];
  if (raw === undefined) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) usage(`--${name} must be a number from ${min} to ${max}`);
  return n;
}

const REPO = path.resolve(__dirname, "..");
const FILES = values("file");
const STAGE = value("stage", "intake");
const LANG: "german" | "english" = value("lang", "german") === "english" ? "english" : "german";
const FAKE = value("fake", "");
const MODE: PreviewMode = STAGE === "intake" ? "offline" : FAKE ? "fake" : flag("api") ? "api" : "abo";
const EMAIL = value("email", "guest@local.test");
const CLOUD = cloudLoginOn(argv, MODE);
const WIDTH = aboWidthArg(argv);
const PACE = paceArg(argv);
const EXAM = value("exam", "");
const MAX_MIN = num("max-min", 1, 600) ?? 90;
const UPLOADS_PER_WEEK = num("uploads-per-week", 1, 30) ?? 6;
/** Only these roles run under --stage verify; the rest fail at once (notBuiltModule, no call). */
const VERIFY_ROLES: ReadonlySet<string> = new Set(["goal_reader", "reader", "transcriber", "builder", "verifier", "intake", "barrier"]);
const TERMINAL = ["done", "degraded", "failed", "cancelled"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const secs = (t0: number) => ((Date.now() - t0) / 1000).toFixed(0).padStart(4);

function expectedDetails(): string[] {
  const file = values("expect")[0];
  if (!file) return [];
  return parseExpected(fs.readFileSync(path.resolve(file), "utf8"));
}

function writeReport(outDir: string, data: PreviewData): string {
  fs.writeFileSync(path.join(outDir, "preview.json"), JSON.stringify(data, null, 1));
  const report = path.join(outDir, "report.html");
  fs.writeFileSync(report, renderTeamReport(data));
  writeMeasure(outDir, data);
  if (flag("open")) execFile("open", [report]);
  return report;
}

/** --report: the saved preview.json rendered again (a new --expect list, a changed renderer). */
function rerender(dir: string) {
  const file = path.join(path.resolve(dir), "preview.json");
  if (!fs.existsSync(file)) usage(`no preview.json in ${dir}`);
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as PreviewData;
  if (values("expect").length) data.expected = expectedDetails();
  if (values("note").length) data.note = value("note", "");
  console.log(`report   ${writeReport(path.resolve(dir), data)}`);
}

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const mimeOf = (file: string) => ({ ".pdf": "application/pdf", ".docx": DOCX })[path.extname(file).toLowerCase()] ?? "application/octet-stream";

/** Everything app code reads from the environment, set before the first app module loads. */
function isolate(dbFile: string) {
  if (MODE === "abo" || MODE === "api") loadEnv({ quiet: true });
  isolatePreviewEnv(process.env, { mode: MODE, dbFile, email: EMAIL, bucket: "concept-team-preview-local", cloudLogin: CLOUD, aboWidth: WIDTH.width });
  if (CLOUD) cloudLoginTmp();
}

async function main() {
  if (WIDTH.problem) usage(WIDTH.problem);
  if (PACE.problem) usage(PACE.problem);
  if (values("report").length) return rerender(value("report", ""));
  if (!FILES.length) usage();
  if (STAGE !== "intake" && STAGE !== "verify") usage(`--stage is intake or verify, not "${STAGE}"`);
  if (FAKE && flag("api")) usage("--fake and --api exclude each other");
  const login = cloudLoginProblem(argv, MODE, envWithDotenv, values("email").length > 0);
  if (login) usage(login);
  try {
    if (FAKE) JSON.parse(fs.readFileSync(path.resolve(FAKE), "utf8"));
  } catch (err) {
    usage(`--fake ${FAKE}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (EXAM && !/^\d{4}-\d{2}-\d{2}$/.test(EXAM)) usage("--exam is a date yyyy-mm-dd");
  for (const f of FILES) if (!fs.existsSync(path.resolve(f))) usage(`no file ${f}`);
  const expected = expectedDetails();
  const subject = value("subject", path.parse(FILES[0]).name);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = path.resolve(value("out", path.join(os.tmpdir(), "concept-team-preview", `${path.parse(FILES[0]).name}-${stamp}`)));
  if (fs.existsSync(path.join(outDir, "preview.db"))) usage(`${outDir} already holds a preview — choose another --out`);
  fs.mkdirSync(path.join(outDir, "sources"), { recursive: true });
  // The archive: each file copied into the out folder, read back by its file:// URL.
  const files: QuizGenerationFile[] = FILES.map((f, i) => {
    const copy = path.join(outDir, "sources", `${i + 1}-${path.basename(f)}`);
    fs.copyFileSync(path.resolve(f), copy);
    return { name: path.basename(f), path: copy, mimeType: mimeOf(f) };
  });
  const dbFile = path.join(outDir, "preview.db");
  execFileSync(path.join(REPO, "node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${dbFile}`], { cwd: REPO, stdio: "pipe" });
  isolate(dbFile);

  const { prisma } = await import("../src/lib/db");
  try {
    const data = await preview({ files, subject, expected });
    const report = writeReport(outDir, data);
    const run = data.run;
    console.log(run ? `\n${run.units.length} units · ${run.facts.filter((f) => f.status === "verified").length}/${run.facts.length} facts verified · ${run.callCount} calls · run ${run.status}`
      : `\n${data.sources.reduce((s, x) => s + x.pageCount, 0)} pages · ${data.prompts.length} Reader part(s) composed · ${data.refused.length} refused or skipped`);
    console.log(`report   ${report}`);
    if (!data.sources.length) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

/** The upload history a fresh database lacks: --uploads-per-week team uploads in each of the last
 *  `facts.t1RateWeeks` completed Monday weeks, so the upload's own T1 cap reads that rate. */
async function seedHistory(userId: string, now: Date): Promise<void> {
  const { prisma } = await import("../src/lib/db");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { RUN_CLASS } = await import("../src/lib/concepts/concept-team-dag");
  const { weekdayOf } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const weeks = CONCEPT_POLICY.facts.t1RateWeeks;
  const monday = studyDayNumber(now) - weekdayOf(studyDayNumber(now));
  await prisma.conceptRun.createMany({
    data: Array.from({ length: Math.round(UPLOADS_PER_WEEK * weeks) }, (_, i) => {
      const at = new Date(berlinDateOfDay(monday - 7 * (1 + (i % weeks)) + 2).getTime() + 12 * 3_600_000); // a Wednesday noon
      return { userId, kind: "upload", status: "done", label: "Verlauf (Vorschau)", priorityClass: RUN_CLASS.upload, callCap: 0, createdAt: at, completedAt: at };
    }),
  });
}

async function preview(o: { files: QuizGenerationFile[]; subject: string; expected: string[] }): Promise<PreviewData> {
  const { prisma } = await import("../src/lib/db");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { readerParts } = await import("../src/lib/concepts/concept-team-dag");
  const { cancelRunTasks, readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { parseJson, readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { TeamUploadRefusal, teamUploadIntake } = await import("../src/lib/quiz/concept-team-intake");
  const { TEAM_UPLOAD_JOB_TYPE, streamTeamUpload } = await import("../src/lib/quiz/concept-team-upload");
  const { readerIO } = await import("../src/lib/quiz/team-knowledge-io");
  const { createSourceReader } = await import("../src/lib/team/team-exec");
  const { teamModelConfig, teamModelFor } = await import("../src/lib/team/team-models");

  const now = new Date(), t0 = Date.now();
  const [pro, flash] = [values("pro")[0], values("flash")[0]];
  const stepModels = { ...(pro && { blueprint: pro, next_quiz: pro, copruefer: pro }), ...(flash && { topic_scan: flash }) };
  const { id: userId } = await prisma.user.create({
    data: {
      email: EMAIL, name: "Team-Vorschau",
      appConfig: {
        create: {
          language: LANG, currentSemester: 1, modulePresets: JSON.stringify([o.subject]), modelOverride: true,
          aiModel: MODE === "api" ? "gemini-flash-latest" : "gemini-cli-flash-latest", stepModels: JSON.stringify(stepModels),
          subscriptionOnlyOverride: MODE === "abo", conceptsOverride: true, conceptEngine: "team", conceptKernCap: num("kern-cap", 1, 6),
        },
      },
    },
    select: { id: true },
  });
  if (EXAM) await prisma.exam.create({ data: { userId, semester: 1, subjectMain: o.subject, date: new Date(`${EXAM}T09:00:00+01:00`) } });
  await seedHistory(userId, now);
  const cfg = await teamModelConfig(userId);
  const data: PreviewData = {
    v: 1, id: "", stage: STAGE as PreviewData["stage"], createdAt: now.toISOString(), files: o.files.map((f) => f.name ?? path.basename(f.path)), subject: o.subject,
    language: LANG, mode: MODE, models: { pro: teamModelFor("reader", "pro", cfg), flash: teamModelFor("verifier", "flash", cfg) }, login: MODE === "abo" ? EMAIL : null,
    note: value("note", ""), caps: { kernCap: 0, t1Cap: 0, t2Cap: CONCEPT_POLICY.facts.t2PerLecture, callCap: 0, uploadsPerWeek: UPLOADS_PER_WEEK, exam: EXAM || null },
    sources: [], refused: [], prompts: [], upload: { lines: [], done: null, error: null }, run: null, expected: o.expected,
  };

  // §1 The intake, before any spend: its own refusals and duplicate rule.
  let intake: Awaited<ReturnType<typeof teamUploadIntake>>;
  try {
    intake = await teamUploadIntake(o.files, "", LANG);
  } catch (err) {
    if (!(err instanceof TeamUploadRefusal)) throw err;
    data.refused.push({ name: err.fileName ?? data.files.join(", "), reason: `${err.status} · ${err.text(LANG)}` });
    return data;
  }
  const skipped = o.files.filter((f) => !intake.sources.some((s) => s.file === f));
  intake.notices.forEach((notice, i) => data.refused.push({ name: skipped[i]?.name ?? "?", reason: notice }));

  // §2 The upload: archive (file:// copies), sources and pages, the run, its watch.
  const { id: jobId } = await prisma.backgroundJob.create({
    data: { type: TEAM_UPLOAD_JOB_TYPE, status: "pending", userId, subjectMain: o.subject, subjectSub: value("title", "") || "Konzepte" }, select: { id: true },
  });
  data.id = jobId;
  const archive = async (a: { files: QuizGenerationFile[] }) => {
    const archived = a.files.map((f) => ({ url: pathToFileURL(f.path).href, mimeType: f.mimeType, name: f.name ?? path.basename(f.path) }));
    return { content: JSON.stringify({ fileUrl: archived[0]?.url ?? "", files: archived, filesExpected: archived.length }), urls: archived.map((f) => f.url) };
  };
  // Once the run exists: canaries on in its input, then (verify) the drain beside the stream.
  let ready: Promise<void> = Promise.resolve();
  let drained: Promise<Omit<PreviewRun, "wallMs"> | null> = Promise.resolve(null);
  const onEnqueued = () => {
    ready = (async () => {
      const row = await prisma.conceptRun.findUniqueOrThrow({ where: { id: jobId }, select: { input: true } });
      await prisma.conceptRun.update({ where: { id: jobId }, data: { input: JSON.stringify({ ...parseJson<Record<string, unknown>>(row.input, {}), canaries: true }) } });
    })();
    // A drain that throws stops the run and its watch; both are awaited below, never unhandled.
    if (STAGE === "verify") drained = ready.then(() => drainRun(jobId, userId, t0)).catch(async (err: unknown) => {
      await cancelRunTasks(jobId).catch(() => undefined);
      throw err;
    });
    ready.catch(() => undefined);
    drained.catch(() => undefined);
  };
  console.log(`upload   ${intake.stats.pages} pages from ${intake.sources.length} file(s) · stage ${STAGE}`);
  // The tray's NDJSON events; intake cuts the stream at once, verify keeps it (a real one: 15 min).
  await streamTeamUpload({
    userId, jobId, subjectMain: o.subject, subjectSub: value("title", ""), language: LANG, intake,
    archive, deleteArchived: async () => {}, streamMs: STAGE === "intake" ? 0 : MAX_MIN * 60_000,
  }, (event, d) => {
    const ms = Date.now() - t0, message = String(d.message ?? "");
    if (event === "progress") data.upload.lines.push({ step: Number(d.step), message, ms });
    if (event === "done" && STAGE === "verify") data.upload.done = { continued: d.continued === true, message, ms };
    if (event === "error") data.upload.error = message;
    if (event !== "job") console.log(`  … ${secs(t0)} s  ${event === "progress" ? `[${d.step}/5]` : event} ${STAGE === "intake" && event === "done" ? "(stream cut: stage intake drains nothing)" : message}`);
  }, onEnqueued);
  await ready;
  const collected = await drained;
  data.run = collected && { ...collected, wallMs: Date.now() - t0 };

  const saved = await prisma.conceptSource.findMany({ where: { userId, uploadId: jobId }, orderBy: { ordinal: "asc" }, select: { id: true } });
  data.sources = intake.sources.map((s, i) => ({ ...s.extract, id: saved[i]?.id ?? `unsaved-${i + 1}`, name: s.name, readerParts: readerParts(s.extract.pageCount) }));
  const run = await readRun(jobId);
  if (!run) return data;
  Object.assign(data.caps, { kernCap: Number(run.input.kernCap) || 0, t1Cap: Number(run.input.t1Cap) || 0, t2Cap: Number(run.input.t2Cap) || data.caps.t2Cap, callCap: run.callCap });

  // §3 What the Reader is sent (composed as the drainer does, never sent here).
  const reader = createSourceReader(userId);
  for (const t of await prisma.conceptTask.findMany({ where: { runId: run.id, role: "reader" }, orderBy: { key: "asc" }, select: { id: true } })) {
    const task = await readTask(t.id);
    if (!task) continue;
    try {
      const call = await readerIO.compose({ userId, language: LANG, now, run, ...reader, formatReminder: false, onlyKeys: null, coalesced: null }, task as unknown as TaskRecord<ReaderTaskInput>);
      const parts = call.request.contents.flatMap((c) => c.parts);
      data.prompts.push({
        key: task.key, system: call.request.config.systemInstruction, promptHash: call.promptHash,
        user: parts.map((p) => ("text" in p ? p.text : `[attached: ${p.inlineData.mimeType}]`)).join("\n\n"),
        attachments: parts.flatMap((p) => ("inlineData" in p ? [`${p.inlineData.mimeType} ${(p.inlineData.data.length * 0.75 / 1024).toFixed(0)} KB`] : [])),
      });
    } catch (err) {
      data.prompts.push({ key: task.key, system: `(not composed: ${err instanceof Error ? err.message : String(err)})`, user: "", attachments: [], promptHash: "" });
    }
  }
  return data;
}

// §4 The drain: the real registry (roles past the verifier left out) and drainer, to the run's end

async function drainRun(runId: string, userId: string, t0: number): Promise<Omit<PreviewRun, "wallMs">> {
  const { prisma } = await import("../src/lib/db");
  const { TEAM_ROLE_MODULES, notBuiltModule } = await import("../src/lib/team/team-registry");
  const { runDrainSlice } = await import("../src/lib/team/team-drain");
  const { systemTeamClock, geminiTeamGenerate } = await import("../src/lib/team/team-kick");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { cancelRunTasks } = await import("../src/lib/concepts/concept-team-runs");
  const { sessionsPerLogin } = await import("../src/lib/llm/gemini-cli-runtime");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const registry = Object.fromEntries(Object.entries(TEAM_ROLE_MODULES)
    .map(([role, mod]) => [role, VERIFY_ROLES.has(role) ? mod : notBuiltModule(role as Parameters<typeof notBuiltModule>[0])])) as TeamRoleRegistry;
  const generate: TeamGenerate = MODE === "fake" ? scriptedGenerate(path.resolve(FAKE)) : geminiTeamGenerate();
  const team = pacedTeam(CONCEPT_POLICY.team, PACE.pace);
  console.log(`model    ${MODE === "fake" ? `scripted (${FAKE})` : MODE === "api" ? "Gemini API key" : `Abo via ${EMAIL}${CLOUD ? " (cloud login)" : ""}`} · ${sessionsPerLogin()} Abo sessions and ${team.loginBackgroundCallsPerHour} background calls/h per login · draining until the run settles (≤ ${MAX_MIN} min)`);

  // A stop (time limit, Ctrl-C) cancels the run's waiting tasks; running calls finish.
  let stopped: string | null = null;
  let wake = () => {};
  const stop = (why: string) => {
    if (stopped) return;
    stopped = why;
    console.log(`  … ${secs(t0)} s  ${why} — stopping the run (running calls finish; Ctrl-C again quits)`);
    void cancelRunTasks(runId, new Date()).catch((e) => console.error("  stop failed:", e)).finally(() => wake());
  };
  const limit = setTimeout(() => stop(`time limit (${MAX_MIN} min)`), MAX_MIN * 60_000);
  const onSigint = () => (stopped ? process.exit(130) : stop("Ctrl-C"));
  process.on("SIGINT", onSigint);
  try {
    for (let idle = 0; ;) {
      const r = await runDrainSlice(userId, systemTeamClock, generate, { registry, team, rekick: async () => false });
      const row = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { status: true } });
      if (!row || TERMINAL.includes(row.status)) break;
      // Work waits (park, retry): sleep to the earliest notBefore, drain again.
      const next = await prisma.conceptTask.findFirst({
        where: { runId, status: { in: ["queued", "parked"] }, notBefore: { gt: new Date() } }, orderBy: { notBefore: "asc" }, select: { notBefore: true },
      });
      idle = r.executed === 0 && !next ? idle + 1 : 0;
      if (idle >= 3) {
        stopped ??= "stalled: nothing ready, nothing waiting for a time";
        console.log(`  … ${secs(t0)} s  the run stalled — see its tasks in the report`);
        break;
      }
      const ms = Math.min(60_000, Math.max(2_000, (next?.notBefore?.getTime() ?? Date.now() + 5_000) - Date.now()));
      await Promise.race([sleep(ms), new Promise<void>((r) => { wake = r; })]);
    }
  } finally {
    clearTimeout(limit);
    process.off("SIGINT", onSigint);
  }
  const run = await collectRun(runId, userId, stopped, LANG, VERIFY_ROLES);
  return { ...run, ...(await p9bExtras(runId, userId, run.facts)) };
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
