// dev · Konzept-Lernen team engine (P9): constructed answers through the team's graders → grades.html
/**
 * concept-grade-preview.ts — what the micro-grader, the deep grader, its audit and code's decisions
 * make of constructed answers (book §9.6 P9, docs/concepts-items.md).
 *
 *   npx tsx scripts/concept-grade-preview.ts --items <preview folder> [--answers answers.json] [--max 10] [--out dir]
 *       [--api | --fake echo | --fake replies.json] [--email guest@local.test] [--flash <model>] [--pro <model>] [--max-min 30] [--open]
 *   npx tsx scripts/concept-grade-preview.ts --demo [--fake echo] …      (a built-in statistics lecture)
 *
 * Input: the out folder of `concept-item-preview.ts` (items.db) or `concept-team-preview.ts`
 * (preview.db), COPIED to <out>/grades.db. Up to --max live graded items (deep first) get answers:
 * --answers (`[{ itemId, answer, expect, verdict?, confidence? }]`, a chain one step per line), else
 * three built by code from the elements — „full“ (expect correct / pass), „partial“ (a core element
 * missing; partial / fail), „off“ (a partner's fact; wrong / fail). One preview Runde per kind, the
 * real attempt writer, the REAL drainer with this phase's graders; other roles fail at once. Out:
 * grades.json and grades.html — expected × verdict, each element's mark and quote (found in the
 * answer or not), the feedback he would read, the audit, calls, time and tokens per role.
 *
 * Model: the Abo on this Mac's keychain login; --api the API key from .env (billed); --fake a
 * script (`team-fake.ts › scriptedGenerate`) or `echo` (present when half an element's words stand
 * in the answer; no call). Isolation as the other previews: Turso, push, GCS, relay blanked.
 */
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import type { TeamGenerate, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import type { ElementMark, ItemElement, ItemSecret } from "../src/lib/concepts/concept-item-types";
import { roleStats, type PreviewTask } from "./concept-team-report";

const argv = process.argv.slice(2);
const value = (name: string, fallback = "") => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []))[0] ?? fallback;
const flag = (name: string) => argv.includes(`--${name}`);
function usage(problem?: string): never {
  if (problem) console.error(problem);
  console.error("usage: npx tsx scripts/concept-grade-preview.ts (--items <preview folder> | --demo) [--answers file] [--max 10] [--api | --fake echo|replies.json] … (see the header)");
  process.exit(2);
}

const REPO = path.resolve(__dirname, "..");
const FAKE = value("fake");
const MODE: "abo" | "api" | "fake" = FAKE ? "fake" : flag("api") ? "api" : "abo";
const MAX = Number(value("max", "10"));
const MAX_MIN = Number(value("max-min", "30"));
const EMAIL = value("email", "guest@local.test");
/** Only these roles run; every other fails at once (notBuiltModule, no call). */
const GRADE_ROLES: ReadonlySet<string> = new Set(["grader_micro", "grader_deep", "grader_audit"]);
const GRADED_FAMILIES = ["deep", "chain", "integration", "forward_cue", "statement", "why_wrong", "retry"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Kind = "full" | "partial" | "off" | "given";

// §1 What the preview collects (grades.json)

interface Constructed { itemId: string; kind: Kind; answer: string; expect: string; verdict?: boolean; confidence?: "guess" | "unsure" | "sure" }
interface AnswerView {
  itemId: string; family: string; kind: Kind; answer: string; expect: string; status: string; verdict: string | null; ok: boolean | null; mastery: number | null;
  marks: { element: string; core: boolean; mark: string; quote: string | null; verified: boolean }[]; feedback: string; audit: string; errorRoute: string | null; retry: string | null;
}
interface GradePreviewData {
  v: 1; source: string; createdAt: string; mode: string; models: { pro: string; flash: string }; wallMs: number; stopped: string | null;
  items: { id: string; family: string; depth: number | null; form: string | null; text: string; elements: { text: string; core: boolean; kind: string }[] }[];
  answers: AnswerView[]; tasks: PreviewTask[];
}

function isolate(dbFile: string) {
  if (MODE !== "fake") loadEnv({ quiet: true });
  process.env.DATABASE_URL = `file:${dbFile}`;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "CONCEPT_TEAM_FAKE_FILE",
    "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "GEMINI_CLI_OAUTH_CREDS", "GEMINI_CLI_RELAY_URL", "GEMINI_CLI_RELAY_SECRET",
    "GOOGLE_PRIVATE_KEY", "GOOGLE_SERVICE_ACCOUNT_EMAIL"]) delete process.env[k];
  Object.assign(process.env, { ALLOW_LOCAL_FILE_URLS: "1", GCS_BUCKET_NAME: "concept-grade-preview-local" });
  process.env.GEMINI_SUBSCRIPTION_EMAILS = MODE === "api" ? "" : EMAIL;
  process.env.GEMINI_CLI_LOCAL_LOGIN = MODE === "api" ? "" : "1";
  if (MODE !== "api") delete process.env.GEMINI_API_KEY;
}

async function main() {
  const demo = flag("demo");
  const given = value("items");
  if (!demo && !given) usage();
  if (FAKE && flag("api")) usage("--fake and --api exclude each other");
  if (!Number.isFinite(MAX) || MAX < 1 || !Number.isFinite(MAX_MIN) || MAX_MIN < 1) usage("--max and --max-min are numbers ≥ 1");
  const folder = demo ? null : path.resolve(given);
  const db = folder ? ["items.db", "preview.db"].map((f) => path.join(folder, f)).find((f) => fs.existsSync(f)) : null;
  if (folder && !db) usage(`${folder} holds no items.db or preview.db (run concept-item-preview.ts or concept-team-preview.ts first)`);
  const outDir = path.resolve(value("out", path.join(folder ?? os.tmpdir(), `grades-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`)));
  if (fs.existsSync(path.join(outDir, "grades.db"))) usage(`${outDir} already holds a grade preview — choose another --out`);
  fs.mkdirSync(outDir, { recursive: true });
  const gradesDb = path.join(outDir, "grades.db");
  if (db) fs.copyFileSync(db, gradesDb);
  // The copy's (or the demo's fresh) schema brought up to this checkout's — a throwaway file of this preview only.
  execFileSync(path.join(REPO, "node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${gradesDb}`], { cwd: REPO, stdio: "pipe" });
  isolate(gradesDb);
  const { prisma } = await import("../src/lib/db");
  try {
    const userId = demo ? await seedDemo() : await ownerOf();
    const data = await preview(userId, demo ? "demo" : (db as string));
    fs.writeFileSync(path.join(outDir, "grades.json"), JSON.stringify(data, null, 1));
    const report = path.join(outDir, "grades.html");
    fs.writeFileSync(report, renderReport(data));
    const agree = data.answers.filter((a) => a.ok === true).length, judged = data.answers.filter((a) => a.ok !== null).length;
    console.log(`\n${data.answers.length} answers on ${data.items.length} items · expected class met ${agree}/${judged} · ${data.tasks.filter((t) => t.calls > 0).length} calls`);
    console.log(`report   ${report}`);
    if (flag("open")) execFile("open", [report]);
  } finally {
    await prisma.$disconnect();
  }
}

// §2 The items and their constructed answers

async function ownerOf(): Promise<string> {
  const { prisma } = await import("../src/lib/db");
  const item = await prisma.conceptItem.findFirst({ where: { status: "live", family: { in: GRADED_FAMILIES } }, select: { userId: true } });
  if (!item) throw new Error("the preview's database holds no live item a grader judges");
  return item.userId;
}

const elementsOf = (s: ItemSecret | null): ItemElement[] => (!s ? [] : s.family === "chain" ? s.steps.flatMap((st) => st.elements) : "elements" in s ? s.elements : []);
/** Code's three answers for an item (book §9.6 P9): every element; a core element missing (the
 *  other core and the extra ones given, so the class is partial / fail, never merely thin); a
 *  partner's fact. */
function construct(item: { id: string; family: string; secret: ItemSecret | null }, off: string): Constructed[] {
  const s = item.secret;
  const deep = ["deep", "chain", "integration"].includes(item.family);
  const [good, weak, bad] = deep ? ["pass", "fail", "fail"] : ["correct", "partial", "wrong"];
  if (s?.family === "chain") {
    return [
      { itemId: item.id, kind: "full", answer: s.steps.map((st) => st.elements.map((e) => e.text).join(". ")).join("\n"), expect: good, confidence: "unsure" },
      { itemId: item.id, kind: "partial", answer: s.steps.map((st, i) => (i === 0 ? st.elements.find((e) => e.core)?.text ?? "" : "-")).join("\n"), expect: weak, confidence: "unsure" },
    ];
  }
  const els = elementsOf(s);
  const cores = els.filter((e) => e.core), extras = els.filter((e) => !e.core);
  const thin = cores.length >= 2 ? [...cores.slice(0, -1), ...extras] : extras;
  const truth = s?.family === "statement" ? s.verdict === "true" : undefined;
  return [
    { itemId: item.id, kind: "full", answer: els.map((e) => e.text).join(". "), expect: good, verdict: truth, confidence: "unsure" },
    ...(thin.length ? [{ itemId: item.id, kind: "partial" as const, answer: thin.map((e) => e.text).join(". "), expect: weak, verdict: truth, confidence: "unsure" as const }] : []),
    // a statement's off answer taps the wrong verdict too (code grades it at once, no call)
    { itemId: item.id, kind: "off", answer: off, expect: bad, verdict: truth === undefined ? undefined : !truth, confidence: "unsure" },
  ];
}

async function answersFor(userId: string): Promise<{ items: GradePreviewData["items"]; answers: Constructed[] }> {
  const { prisma } = await import("../src/lib/db");
  const { parseJson } = await import("../src/lib/concepts/concept-team-queue");
  const rows = (await prisma.conceptItem.findMany({ where: { userId, status: "live", family: { in: GRADED_FAMILIES } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }))
    .sort((a, b) => GRADED_FAMILIES.indexOf(a.family) - GRADED_FAMILIES.indexOf(b.family)).slice(0, MAX);
  const items = rows.map((r) => ({ id: r.id, family: r.family, depth: r.depth, form: r.form, text: r.text, secret: parseJson<ItemSecret | null>(r.secret, null) }));
  const file = value("answers");
  if (file) {
    const given = JSON.parse(fs.readFileSync(path.resolve(file), "utf8")) as Omit<Constructed, "kind">[];
    return { items: items.map(view), answers: given.filter((g) => items.some((i) => i.id === g.itemId)).map((g) => ({ ...g, kind: "given" as const })) };
  }
  const answers: Constructed[] = [];
  for (const it of items) {
    const concept = rows.find((r) => r.id === it.id)?.conceptId;
    const edge = concept ? await prisma.conceptEdge.findFirst({ where: { userId, OR: [{ fromId: concept }, { toId: concept }], type: { in: ["CONFUSED_WITH", "RIVAL_OF"] } } }) : null;
    const partner = edge ? (edge.fromId === concept ? edge.toId : edge.fromId) : null;
    const pf = partner ? await prisma.conceptFact.findFirst({ where: { userId, conceptId: partner, status: "verified" }, select: { text: true } }) : null;
    answers.push(...construct(it, pf?.text ?? "Das hat etwas mit dem Mittelwert zu tun, glaube ich."));
  }
  return { items: items.map(view), answers };
}
const view = (i: { id: string; family: string; depth: number | null; form: string | null; text: string; secret: ItemSecret | null }) =>
  ({ id: i.id, family: i.family, depth: i.depth, form: i.form, text: i.text, elements: elementsOf(i.secret).map((e) => ({ text: e.text, core: e.core, kind: e.kind })) });

// §3 Record, drain, read back

async function preview(userId: string, source: string): Promise<GradePreviewData> {
  const { prisma } = await import("../src/lib/db");
  const { parseJson } = await import("../src/lib/concepts/concept-team-queue");
  const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { cancelRunTasks } = await import("../src/lib/concepts/concept-team-runs");
  const { TEAM_ROLE_MODULES, notBuiltModule } = await import("../src/lib/team/team-registry");
  const { microIO, deepIO, auditIO } = await import("../src/lib/grading/team-grade-io");
  const { microReducer, deepReducer, auditReducer } = await import("../src/lib/team/team-grade-reducers");
  const { runDrainSlice } = await import("../src/lib/team/team-drain");
  const { systemTeamClock, geminiTeamGenerate } = await import("../src/lib/team/team-kick");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { teamModelConfig, teamModelFor } = await import("../src/lib/team/team-models");
  const [pro, flash] = [value("pro"), value("flash")];
  if (pro || flash) {
    const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { stepModels: true } });
    const steps = { ...parseJson<Record<string, string>>(cfg?.stepModels, {}), ...(pro && { copruefer: pro }), ...(flash && { topic_scan: flash }) };
    await prisma.appConfig.upsert({ where: { userId }, update: { stepModels: JSON.stringify(steps) }, create: { userId, stepModels: JSON.stringify(steps) } });
  }
  const { items, answers } = await answersFor(userId);
  if (!answers.length) throw new Error("no answer to grade");
  const now = new Date(), day = studyDayNumber(now);
  const recorded: { a: Constructed; attemptId: string | null }[] = [];
  for (const kind of [...new Set(answers.map((a) => a.kind))]) {
    const mine = answers.filter((a) => a.kind === kind);
    const ids = [...new Set(mine.map((a) => a.itemId))];
    const runde = await prisma.conceptRunde.create({ data: {
      userId, key: `grade-preview:${kind}:${now.getTime()}`, mode: "study", semester: 1, subjectMain: "Vorschau", studyDay: day, startedAt: now, queue: JSON.stringify(ids),
      items: JSON.stringify(ids.map((itemId) => ({ itemId, unitKind: null, unitId: null, planKind: "review", criterion: 1, formKey: "deep", minutes: 1, exp: 0, nonPromoting: false, examFormat: false }))),
    } });
    for (const a of mine) {
      const item = items.find((i) => i.id === a.itemId);
      const steps = item?.family === "chain" ? parseJson<ItemSecret | null>((await prisma.conceptItem.findUnique({ where: { id: a.itemId } }))?.secret, null) : null;
      const lines = steps?.family === "chain" ? steps.steps.map((st, i) => ({ stepId: st.id, text: a.answer.split("\n")[i] ?? "-" })) : [{ stepId: undefined, text: a.answer }];
      let last: string | null = null;
      for (const l of lines) {
        const res = await recordAttempt(userId, runde.id, {
          itemId: a.itemId, clientAttemptId: `gp:${runde.id}:${a.itemId}:${l.stepId ?? "a"}`, stepId: l.stepId, answerMs: 60_000, confidence: a.confidence ?? "unsure",
          guessed: false, dontKnow: false, ...(item?.family === "statement" ? { verdict: a.verdict ?? true, reason: l.text } : { text: l.text }),
        }, now);
        last = res.ok ? res.response.attempt.id : last;
        if (!res.ok) console.log(`  … ${a.kind} answer on ${a.itemId} refused: ${res.error}`);
      }
      recorded.push({ a, attemptId: last });
    }
  }
  console.log(`plan     ${recorded.length} answers on ${items.length} items`);
  const registry = Object.fromEntries(Object.entries(TEAM_ROLE_MODULES).map(([role, mod]) => [role, GRADE_ROLES.has(role) ? mod : notBuiltModule(role as Parameters<typeof notBuiltModule>[0])])) as TeamRoleRegistry;
  Object.assign(registry, {
    grader_micro: { role: "grader_micro", ...microIO, ...microReducer }, grader_deep: { role: "grader_deep", ...deepIO, ...deepReducer },
    grader_audit: { role: "grader_audit", ...auditIO, ...auditReducer },
  });
  const generate: TeamGenerate = MODE !== "fake" ? geminiTeamGenerate() : FAKE === "echo" ? echoGrader() : scriptedGenerate(path.resolve(FAKE));
  const cfg = await teamModelConfig(userId);
  const models = { pro: teamModelFor("grader_deep", "pro", cfg), flash: teamModelFor("grader_micro", "flash", cfg) };
  console.log(`model    ${MODE === "fake" ? `scripted (${FAKE})` : MODE === "api" ? "Gemini API key" : "Abo"} · micro ${models.flash} · deep ${models.pro}`);
  const t0 = Date.now();
  const runIds = (await prisma.conceptRun.findMany({ where: { userId, kind: "grade", periodKey: { startsWith: "runde:" } }, select: { id: true } })).map((r) => r.id);
  let stopped: string | null = null;
  const stop = (why: string) => { if (!stopped) { stopped = why; for (const id of runIds) void cancelRunTasks(id, new Date()); console.log(`  … ${why} — stopping (running calls finish)`); } };
  const limit = setTimeout(() => stop(`time limit (${MAX_MIN} min)`), MAX_MIN * 60_000);
  const onSigint = () => (stopped ? process.exit(130) : stop("Ctrl-C"));
  process.on("SIGINT", onSigint);
  try {
    for (let idle = 0; ;) {
      const r = await runDrainSlice(userId, systemTeamClock, generate, { registry, rekick: async () => false });
      const open = await prisma.conceptTask.count({ where: { userId, runId: { in: runIds }, status: { notIn: ["done", "failed", "cancelled", "skipped"] } } });
      if (!open || stopped) break;
      idle = r.executed === 0 ? idle + 1 : 0;
      if (idle >= 3) { stopped ??= "stalled: nothing ready"; break; }
      await sleep(2_000);
    }
  } finally {
    clearTimeout(limit);
    process.off("SIGINT", onSigint);
  }
  const rows = await prisma.conceptAttempt.findMany({ where: { userId, id: { in: recorded.flatMap((r) => (r.attemptId ? [r.attemptId] : [])) } } });
  const tasks: PreviewTask[] = (await prisma.conceptTask.findMany({ where: { userId, runId: { in: runIds } }, orderBy: [{ createdAt: "asc" }, { key: "asc" }] })).map((t) => ({
    key: t.key, role: t.role, tier: t.tier, status: t.status, attempts: t.attempts, calls: t.calls, model: t.model, servedModel: t.servedModel, provider: t.provider, login: t.loginEmail,
    ms: t.ms, inputTokens: t.inputTokens, outputTokens: t.outputTokens, warnings: parseJson<string[]>(t.warnings, []), error: t.error, canaries: null,
    leftOut: !GRADE_ROLES.has(t.role) && t.status === "failed" && t.calls === 0,
  }));
  return {
    v: 1, source, createdAt: new Date(t0).toISOString(), mode: MODE, models, wallMs: Date.now() - t0, stopped, items, tasks,
    answers: recorded.map(({ a, attemptId }) => {
      const row = rows.find((x) => x.id === attemptId);
      const it = items.find((i) => i.id === a.itemId);
      const marks = parseJson<ElementMark[]>(row?.elements, []);
      const els = it?.family === "chain" ? [] : it?.elements ?? [];
      return {
        itemId: a.itemId, family: it?.family ?? "?", kind: a.kind, answer: a.answer, expect: a.expect, status: row?.status ?? "refused", verdict: row?.verdict ?? null,
        ok: row?.status === "graded" ? row.verdict === a.expect : null, mastery: row?.mastery ?? null, audit: row?.audit ?? "none", errorRoute: row?.errorRoute ?? null, retry: row?.retryPrompt ?? null,
        marks: marks.map((m, i) => ({ element: els[i]?.text ?? m.id, core: els[i]?.core ?? false, mark: m.mark, quote: m.quote, verified: m.verified })), feedback: row?.feedback ?? "",
      };
    }),
  };
}

// §4 The echo stand-in and the demo lecture

/** Marks an element present when half its content words stand in the answer, quoting the answer's sentence (no call). */
function echoGrader(): TeamGenerate {
  const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length > 3);
  const block = (t: string, n: string) => [...t.matchAll(new RegExp(`===${n}_START===\\n([\\s\\S]*?)\\n===${n}_END===`, "g"))].map((m) => m[1]);
  return async (call) => {
    await call.throwIfCancelled();
    const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
    const answers = new Map(block(text, "ANSWER").map((b) => [/^Q: (Q\d+)/.exec(b)?.[1] ?? "", b.replace(/^Q: Q\d+\n/, "")]));
    const deep = call.request.config.systemInstruction.includes("===ASSESSMENT_START===");
    const out = block(text, deep ? "STEP" : "ANSWER_ITEM").map((b) => {
      const q = /^Q: (Q\d+)/m.exec(b)?.[1] ?? "Q1", answer = answers.get(q) ?? "";
      const sentences = answer.split(/(?<=[.!?])\s+|\n/).filter((s) => s.trim());
      const marks = [...b.matchAll(/^- (E\d+)[^:]*: (.+?)(?: \(„.*)?$/gm)].map(([, id, meaning]) => {
        const want = words(meaning), have = new Set(words(answer));
        const hit = want.length && want.filter((w) => have.has(w)).length * 2 >= want.length;
        const best = sentences.sort((x, y) => words(y).filter((w) => want.includes(w)).length - words(x).filter((w) => want.includes(w)).length)[0];
        return { id, line: hit && best ? `present | "${best.trim()}"` : "absent", hit };
      });
      const all = marks.length > 0 && marks.every((m) => m.hit), share = marks.length ? marks.filter((m) => m.hit).length / marks.length : 0;
      const lines = marks.map((m) => `${m.id}: ${m.line}`).join("\n");
      if (!deep) return `===GRADE_START===\nQ: ${q}\nTRANSCRIPT: -\n${lines}\nCONFUSION: -\nNOTE: -\n===GRADE_END===`;
      const mastery = Math.round(40 + 55 * share);
      return `===ASSESSMENT_START===\nQ: ${q}\nTRANSCRIPT: -\n${lines}\nRECALL: ${all ? 2 : share > 0 ? 1 : 0}\nOP: ${all ? "pass" : "fail"}\nOP_WHY: -\nCORE_GAP: no\nCONFUSED_WITH: -\n`
        + `CONTRADICTS_PAGE: -\nPROBLEM: no\nPOINTS: -\nMASTERY: ${mastery}\nNEXT_FOCUS: -\nRETRY: -\nFEEDBACK:\n- Geschätzte Beherrschung dieser Aufgabe: ${mastery} %\n`
        + `- Was eine gute Antwort zeigen müsste:\n  - -\n- Was der Student gut gemacht hat:\n  - -\n- Fehlende, vage oder falsche Bestandteile:\n  - -\n- Fachliches Feedback an den Studenten:\n  - -\n===ASSESSMENT_END===`;
    });
    return { text: out.join("\n"), served: null };
  };
}

/** A small statistics lecture (root rule 12) with a forward cue, a statement and a Kern deep item. */
async function seedDemo(): Promise<string> {
  const { prisma } = await import("../src/lib/db");
  const userId = (await prisma.user.create({ data: { email: EMAIL } })).id;
  await prisma.appConfig.create({ data: { userId, language: "german", conceptEngine: "team" } });
  const mod = { semester: 1, subjectMain: "Statistik I", moduleCode: "STAT1" };
  const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "demo", ...mod, title: "Streuungsmaße", summary: "Varianz, Standardabweichung und Standardfehler.", notation: "SD, SE, n", lane: "team", status: "ready" } });
  const src = await prisma.conceptSource.create({ data: { userId, uploadId: "demo", ordinal: 1, name: "demo.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 4, semester: 1, subjectMain: mod.subjectMain, sha256: "demo" } });
  const page = (n: number, text: string) => prisma.conceptSourcePage.create({ data: { userId, sourceId: src.id, page: n, title: `Folie ${n}`, text } });
  await page(2, "Die Standardabweichung ist die Wurzel aus der Varianz.\nSie hat dieselbe Einheit wie die Messwerte.");
  await page(3, "Der Standardfehler ist die Streuung des Mittelwerts über viele Stichproben.\nMit wachsendem Stichprobenumfang sinkt der Standardfehler.");
  const concept = (handle: string, name: string, extra: Record<string, unknown> = {}) =>
    prisma.concept.create({ data: { userId, lectureId: lecture.id, ...mod, handle, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", cardRev: 1, ...extra } });
  const sd = await concept("K1", "Standardabweichung", { kern: true, depth: 2 });
  const se = await concept("K2", "Standardfehler");
  await prisma.conceptEdge.create({ data: { userId, fromId: sd.id, toId: se.id, type: "CONFUSED_WITH", basis: "reasoning", feature: "streut über Stichproben", status: "active", origin: "reader" } });
  const fact = (conceptId: string, handle: string, subject: string, value: string, anchor: string, pg: number) => prisma.conceptFact.create({ data: {
    userId, conceptId, lectureId: lecture.id, moduleCode: mod.moduleCode, sourceId: src.id, handle, type: "definition", facet: "definition", tier: "T1", subject, value,
    text: `${subject}: ${value}`, anchor, page: pg, status: "verified", verifiedBy: "pro" } });
  const f1 = await fact(sd.id, "F1", "Standardabweichung", "Wurzel aus der Varianz", "Die Standardabweichung ist die Wurzel aus der Varianz.", 2);
  const f2 = await fact(sd.id, "F2", "Standardabweichung", "dieselbe Einheit wie die Messwerte", "Sie hat dieselbe Einheit wie die Messwerte.", 2);
  const f3 = await fact(se.id, "F1", "Standardfehler", "sinkt mit wachsendem Stichprobenumfang", "Mit wachsendem Stichprobenumfang sinkt der Standardfehler.", 3);
  for (const [c, ids] of [[sd, [f1.id, f2.id]], [se, [f3.id]]] as const) await prisma.conceptCardRevision.create({ data: { userId, conceptId: c.id, rev: 1, cardKind: "Definition", reason: "build",
    card: JSON.stringify({ v: 2, rev: 1, kind: "Definition", name: c.name, tier: "T1", kern: c.kern, facets: [{ facet: "definition", factIds: ids }], empty: [], sets: [], contrasts: [], pages: [], pending: { figure: [], unverified: [] }, seeAlso: [] }) } });
  const el = (id: string, text: string, factIds: string[], core: boolean, kind: ItemElement["kind"] = "fact"): ItemElement => ({ id, text, factIds, core, kind });
  const item = (key: string, family: string, text: string, secret: ItemSecret, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({ data: {
    userId, ...mod, lectureId: lecture.id, conceptId: sd.id, family, lane: family === "deep" ? "depth" : "breadth", text, secret: JSON.stringify(secret), cardRev: 1, status: "live", dedupeKey: key,
    targets: JSON.stringify({ facts: [f1.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f1.id } }), ...extra } });
  await item("demo:fwd", "forward_cue", "Standardabweichung — was ist sie? Ein Satz.", { family: "forward_cue", elements: [el("E1", "die Wurzel aus der Varianz", [f1.id], true), el("E2", "dieselbe Einheit wie die Messwerte", [f2.id], false)] });
  await item("demo:st", "statement", "Die Standardabweichung ist die Varianz geteilt durch n.", { family: "statement", verdict: "false", factId: f1.id, mutation: "number_other",
    correction: { text: "Die Standardabweichung ist die Wurzel aus der Varianz.", factIds: [f1.id] }, elements: [el("E1", "die Wurzel aus der Varianz", [f1.id], true)] });
  await item("demo:deep", "deep", "Grenze die Standardabweichung vom Standardfehler ab.", { family: "deep", ruleOut: null, elements: [
    el("E1", "die Standardabweichung ist die Wurzel aus der Varianz", [f1.id], true), el("E2", "der Standardfehler sinkt mit wachsendem Stichprobenumfang", [f3.id], true),
    el("E3", "die Standardabweichung beschreibt Personen, der Standardfehler Mittelwerte", [], false, "reasoning")] }, { depth: 2, form: "contrast", operation: "differentiation" });
  return userId;
}

// §5 The report (grades.html)

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const sec = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);
const TONE: Record<string, string> = { correct: "good", pass: "good", graded: "good", done: "good", partial: "wait", pending: "wait", ungraded: "bad", wrong: "bad", fail: "bad", void: "bad", failed: "bad", refused: "bad" };
const st = (s: string | null) => `<span class="st ${TONE[s ?? ""] ?? ""}">${esc(s ?? "—")}</span>`;
const table = (head: string[], rows: string[][]) => `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table></div>`;
const STYLE = `:root{--bg:#fbfaf7;--fg:#1d1d1b;--muted:#6b6a64;--line:#e4e1d8;--good:#1f7a4d;--wait:#8a6d1a;--bad:#b3261e;--chip:#f0ede5}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#171716;--fg:#ecebe6;--muted:#a3a29b;--line:#34332f;--good:#6fcf97;--wait:#e2c16b;--bad:#f28b82;--chip:#252522}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}main{max-width:1100px;margin:0 auto;padding:16px}h1{font-size:1.5rem;margin:.2em 0}
h2{font-size:1.15rem;margin:1.6em 0 .4em}.meta{color:var(--muted);font-size:.85rem}.chip{display:inline-block;background:var(--chip);border-radius:6px;padding:2px 8px;margin:2px 4px 2px 0;font-size:.85rem}
.st{font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.03em}.good{color:var(--good)}.wait{color:var(--wait)}.bad{color:var(--bad)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.88rem}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.item{border-top:1px solid var(--line);padding:10px 0}.ans{margin:8px 0 8px 16px}.ans p{margin:2px 0}pre{white-space:pre-wrap;font:inherit;font-size:.85rem;color:var(--muted);margin:4px 0}`;

function renderReport(d: GradePreviewData): string {
  const classes = [...new Set(d.answers.flatMap((a) => [a.expect, a.verdict ?? a.status]))];
  const matrix = [...new Set(d.answers.map((a) => a.expect))].map((e) => [esc(e), ...classes.map((c) => String(d.answers.filter((a) => a.expect === e && (a.verdict ?? a.status) === c).length))]);
  const answer = (a: AnswerView) => `<div class="ans"><b>${esc(a.kind)}</b> ${st(a.verdict ?? a.status)} <span class="meta">expected ${esc(a.expect)}${a.ok === false ? " · <span class=\"bad\">differs</span>" : ""}
${a.mastery !== null ? ` · ${a.mastery} %` : ""}${a.audit !== "none" ? ` · audit ${esc(a.audit)}` : ""}${a.errorRoute ? ` · route ${esc(a.errorRoute)}` : ""}</span><p>${esc(a.answer)}</p>
${a.marks.length ? `<p class="meta">${a.marks.map((m) => `${m.core ? "●" : "○"} ${esc(m.element)}: <b>${esc(m.mark)}</b>${m.quote ? ` „${esc(m.quote)}“${m.verified ? "" : " <span class=\"bad\">(not in the answer)</span>"}` : ""}`).join("<br>")}</p>` : ""}
${a.retry ? `<p class="meta">RETRY: ${esc(a.retry)}</p>` : ""}${a.feedback ? `<pre>${esc(a.feedback)}</pre>` : ""}</div>`;
  const items = d.items.map((i) => `<div class="item"><b>${esc(i.family)}</b>${i.depth ? ` · Tiefe ${i.depth}` : ""}${i.form ? ` · ${esc(i.form)}` : ""}<p>${esc(i.text)}</p>
<p class="meta">${i.elements.map((e) => `${e.core ? "●" : "○"} ${esc(e.text)} <i>${esc(e.kind)}</i>`).join("<br>")}</p>${d.answers.filter((a) => a.itemId === i.id).map(answer).join("")}</div>`).join("");
  const agree = d.answers.filter((a) => a.ok === true).length, judged = d.answers.filter((a) => a.ok !== null).length;
  const strip = [`${d.mode === "fake" ? "scripted replies" : d.mode === "api" ? "Gemini API" : "Abo"} · micro ${d.models.flash} · deep ${d.models.pro}`, `${sec(d.wallMs)}${d.stopped ? ` (${d.stopped})` : ""}`,
    `${d.answers.length} answers · expected class met ${agree}/${judged}`, `${d.tasks.filter((t) => t.role === "grader_audit").length} audits`];
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bewertungs-Vorschau</title><style>${STYLE}</style><main>
<h1>Bewertungs-Vorschau</h1><p class="meta">${esc(d.source)} — constructed answers graded on a copy of the preview's database; nothing reached an account. ${esc(d.createdAt.slice(0, 16).replace("T", " "))} UTC</p>
<div>${strip.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
<p><b>Judge:</b> is every credited quote really in the answer and does it carry the element? Is each „differs“ the grader's error or the constructed answer's? Would you give the same feedback?</p>
<h2>Expected × verdict</h2>${table(["expected", ...classes.map(esc)], matrix)}
<h2>Items</h2>${items}
<h2>Roles</h2>${table(["role", "tier", "done", "calls", "p50 / p95", "served", "tokens in / out"], roleStats(d.tasks).map((r) => [esc(r.role), esc(r.tier), `${r.done}/${r.tasks}${r.failed ? ` <span class="bad">${r.failed} failed</span>` : ""}`,
    String(r.calls), `${sec(r.p50)} / ${sec(r.p95)}`, esc(r.models.join(", ") || "—"), r.tokensIn ? `${Math.round(r.tokensIn / 1000)}k / ${Math.round(r.tokensOut / 1000)}k` : "—"]))}
<h2>Tasks</h2>${table(["key", "role", "status", "calls", "time", "warnings / error"], d.tasks.map((t) => [esc(t.key), esc(t.role), st(t.status), String(t.calls), sec(t.ms), esc([...t.warnings, t.error ?? ""].filter(Boolean).join(" · "))]))}</main>`;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
