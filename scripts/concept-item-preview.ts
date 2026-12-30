// dev · Konzept-Lernen team engine (P8): the quick items and blind checks of a previewed lecture's facts → items.html
/**
 * concept-item-preview.ts — what the team's quick author and item check make of the facts a
 * knowledge preview stored (book §9.6 P8, docs/concepts-items.md).
 *
 *   npx tsx scripts/concept-item-preview.ts --facts <preview folder or its preview.json> [--out dir]
 *       [--api | --fake replies.json | --cloud-login] [--abo-width 1-8] [--pace 1-1000] [--email guest@local.test] [--flash <model>] [--pro <model>]
 *       [--max-min 45] [--open]
 *
 * Input: the out folder of `scripts/concept-team-preview.ts --stage verify` (preview.json and
 * preview.db). The database is COPIED to <out>/items.db and never written in place. On the copy the
 * lecture's first questions are planned exactly as the upload plans them (`team-code-roles.ts ›
 * quickFollowUps`, flushed) into a new run, which the REAL drainer runs with this phase's
 * author_quick and item_check (compose, parse, reducers; every other role fails at once, without a
 * call) until it settles: the drafts, code's authoring checks, the blind check in its modes, the
 * re-authors and the unsuitable marks. Out: items.json and items.html — per lecture and fact the
 * author was sent (`sentFacts`) its cues with their status, the key or elements code set, why a
 * draft was rejected, and per role the calls, time and tokens.
 *
 * Model: the Abo on this Mac's keychain login (subscriptionOnly; --cloud-login: the .env token as in
 * prod, `concept-preview-login.ts`); --api the API key from .env
 * (billed); --fake the scripted stand-in (`team-fake.ts › scriptedGenerate`, no call). Isolation as
 * the knowledge preview: Turso, push, GCS and relay variables blanked, one account, no re-kick.
 * --abo-width N: N agy sessions, so N Abo lanes, on the login (`concept-preview-login.ts ›
 * aboWidthArg`); --pace N: N background calls an hour on it (`› paceArg`, `› pacedTeam`; else the
 * policy's `loginBackgroundCallsPerHour`). The copy keeps the knowledge run's tasks, so their last
 * hour of calls counts against that pacing here too.
 */
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import type { TeamGenerate, TeamRoleRegistry } from "../src/lib/concepts/concept-team-types";
import type { ItemSecret, ItemTargets } from "../src/lib/concepts/concept-item-types";
import { roleStats, type PreviewData, type PreviewTask } from "./concept-team-report";
import { readCallExtras, type CallExtras } from "./concept-team-calls";
import { aboWidthArg, cloudLoginOn, cloudLoginProblem, cloudLoginTmp, envWithDotenv, isolatePreviewEnv, paceArg, pacedTeam } from "./concept-preview-login";

const argv = process.argv.slice(2);
const value = (name: string, fallback = "") => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []))[0] ?? fallback;
const flag = (name: string) => argv.includes(`--${name}`);
function usage(problem?: string): never {
  if (problem) console.error(problem);
  console.error("usage: npx tsx scripts/concept-item-preview.ts --facts <preview folder> [--out dir] [--api | --fake replies.json | --cloud-login] [--abo-width 1-8] [--pace 1-1000] … (see the header)");
  process.exit(2);
}

const REPO = path.resolve(__dirname, "..");
const FAKE = value("fake");
const MODE: "abo" | "api" | "fake" = FAKE ? "fake" : flag("api") ? "api" : "abo";
const CLOUD = cloudLoginOn(argv, MODE);
const WIDTH = aboWidthArg(argv);
const PACE = paceArg(argv);
const MAX_MIN = Number(value("max-min", "45"));
/** Only these roles run; every other fails at once (notBuiltModule, no call). */
const ITEM_ROLES: ReadonlySet<string> = new Set(["author_quick", "item_check"]);
const TERMINAL = ["done", "degraded", "failed", "cancelled"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// §1 What the preview collects (items.json)

/** [P9h2] `cores`: the Kern cores the item serves (`targets.cores`: a core recall's own, a card's standing in for a dead
 *  core item), which the measure's Kern bar reads. */
interface ItemRowView {
  id: string; family: string; form: string | null; status: string; text: string; ref: string; lectureId: string | null; conceptId: string | null; cores: string[];
  key: { label: string; keyAlt: string | null; accept: string[]; pending: string[]; persons: string[] } | null; elements: { text: string; core: boolean }[]; members: string[];
  reject: string | null; check: string | null; author: string | null; lectureOnly: boolean;
}
/** [P9h3, R5] With the item run's call rows and the drainer's quota pause at its end (`concept-team-calls.ts ›
 *  readCallExtras`), which the measure prints (`concept-team-measure.ts`: failed attempts by class, parks, calls in flight). */
interface ItemPreviewData extends CallExtras {
  v: 1; source: string; createdAt: string; mode: string; models: { pro: string; flash: string }; runId: string; runStatus: string; callCount: number; callCap: number;
  wallMs: number; stopped: string | null; lectures: { id: string; title: string }[];
  facts: { id: string; lectureId: string; concept: string; text: string; tier: string; page: number; unsuitable: string[] }[];
  items: ItemRowView[]; tasks: PreviewTask[];
}

function isolate(dbFile: string, email: string) {
  if (MODE !== "fake") loadEnv({ quiet: true });
  isolatePreviewEnv(process.env, { mode: MODE, dbFile, email, bucket: "concept-item-preview-local", cloudLogin: CLOUD, aboWidth: WIDTH.width });
  if (CLOUD) cloudLoginTmp();
}

async function main() {
  if (WIDTH.problem) usage(WIDTH.problem);
  if (PACE.problem) usage(PACE.problem);
  const given = value("facts");
  if (!given) usage();
  const folder = path.resolve(given.endsWith(".json") ? path.dirname(given) : given);
  const json = path.join(folder, "preview.json"), db = path.join(folder, "preview.db");
  if (!fs.existsSync(json) || !fs.existsSync(db)) usage(`${folder} holds no preview.json and preview.db (run concept-team-preview.ts --stage verify first)`);
  if (FAKE && flag("api")) usage("--fake and --api exclude each other");
  if (!Number.isFinite(MAX_MIN) || MAX_MIN < 1) usage("--max-min is a number of minutes ≥ 1");
  const knowledge = JSON.parse(fs.readFileSync(json, "utf8")) as PreviewData;
  const login = cloudLoginProblem(argv, MODE, envWithDotenv, !!(value("email") || knowledge.login));
  if (login) usage(login);
  if (!knowledge.run) usage(`${json} is an intake-stage preview: no facts to author from`);
  const outDir = path.resolve(value("out", path.join(folder, `items-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`)));
  if (fs.existsSync(path.join(outDir, "items.db"))) usage(`${outDir} already holds an item preview — choose another --out`);
  fs.mkdirSync(outDir, { recursive: true });
  const itemsDb = path.join(outDir, "items.db");
  fs.copyFileSync(db, itemsDb);
  // The copy's schema brought up to this checkout's (a throwaway file of this preview only).
  execFileSync(path.join(REPO, "node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${itemsDb}`], { cwd: REPO, stdio: "pipe" });
  const email = value("email", knowledge.login ?? "guest@local.test");
  isolate(itemsDb, email);
  const { prisma } = await import("../src/lib/db");
  try {
    const data = await preview(knowledge, json, email);
    fs.writeFileSync(path.join(outDir, "items.json"), JSON.stringify(data, null, 1));
    const report = path.join(outDir, "items.html");
    fs.writeFileSync(report, renderItemReport(data));
    const count = (s: string) => data.items.filter((i) => i.status === s).length;
    console.log(`\n${data.items.length} drafts · ${count("live")} live · ${count("retired")} rejected · ${count("verifying")} unchecked · ${data.callCount} calls · run ${data.runStatus}`);
    console.log(`report   ${report}`);
    if (flag("open")) execFile("open", [report]);
  } finally {
    await prisma.$disconnect();
  }
}

// §2 Plan the first questions, drain, read back

async function preview(knowledge: PreviewData, source: string, email: string): Promise<ItemPreviewData> {
  const { prisma } = await import("../src/lib/db");
  const { createRun, cancelRunTasks } = await import("../src/lib/concepts/concept-team-runs");
  const { enqueueTasks, parseJson } = await import("../src/lib/concepts/concept-team-queue");
  const { quickFollowUps } = await import("../src/lib/team/team-code-roles");
  const { TEAM_ROLE_MODULES, notBuiltModule } = await import("../src/lib/team/team-registry");
  const { runDrainSlice } = await import("../src/lib/team/team-drain");
  const { systemTeamClock, geminiTeamGenerate } = await import("../src/lib/team/team-kick");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  const { teamModelConfig, teamModelFor } = await import("../src/lib/team/team-models");
  const { sessionsPerLogin } = await import("../src/lib/llm/gemini-cli-runtime");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");

  const upload = await prisma.conceptRun.findUnique({ where: { id: knowledge.id }, select: { userId: true, language: true, subjectMain: true } });
  if (!upload) throw new Error(`the preview's upload run ${knowledge.id} is not in its database`);
  const userId = upload.userId;
  const [pro, flash] = [value("pro"), value("flash")];
  if (pro || flash) {
    const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { stepModels: true } });
    const steps = { ...parseJson<Record<string, string>>(cfg?.stepModels, {}), ...(pro && { next_quiz: pro }), ...(flash && { topic_scan: flash }) };
    await prisma.appConfig.update({ where: { userId }, data: { stepModels: JSON.stringify(steps) } });
  }
  const cfg = await teamModelConfig(userId);
  const t0 = Date.now();
  const { run } = await createRun({ userId, kind: "night", periodKey: `item-preview:${t0}`, label: "Fragen-Vorschau", language: upload.language === "english" ? "english" : "german", subjectMain: upload.subjectMain, callCap: 200 });
  const tasks = await quickFollowUps(userId, run.id, knowledge.id, true);
  if (!tasks.length) throw new Error("no committed card with teachable facts: nothing for author_quick");
  await enqueueTasks(run, tasks);
  console.log(`plan     ${tasks.length} author_quick call(s) over ${new Set(tasks.map((t) => String((t.input as { lectureId?: string }).lectureId))).size} lecture(s)`);

  const registry = Object.fromEntries(Object.entries(TEAM_ROLE_MODULES)
    .map(([role, mod]) => [role, ITEM_ROLES.has(role) ? mod : notBuiltModule(role as Parameters<typeof notBuiltModule>[0])])) as TeamRoleRegistry;
  const generate: TeamGenerate = MODE === "fake" ? scriptedGenerate(path.resolve(FAKE)) : geminiTeamGenerate();
  const team = pacedTeam(CONCEPT_POLICY.team, PACE.pace);
  console.log(`model    ${MODE === "fake" ? `scripted (${FAKE})` : MODE === "api" ? "Gemini API key" : CLOUD ? `Abo via ${email} (cloud login)` : "Abo"} · ${sessionsPerLogin()} Abo sessions and ${team.loginBackgroundCallsPerHour} background calls/h per login · flash ${teamModelFor("item_check", "flash", cfg)} · pro ${teamModelFor("author_closed", "pro", cfg)}`);

  let stopped: string | null = null;
  const stop = (why: string) => { if (!stopped) { stopped = why; void cancelRunTasks(run.id, new Date()); console.log(`  … ${why} — stopping (running calls finish)`); } };
  const limit = setTimeout(() => stop(`time limit (${MAX_MIN} min)`), MAX_MIN * 60_000);
  const onSigint = () => (stopped ? process.exit(130) : stop("Ctrl-C"));
  process.on("SIGINT", onSigint);
  try {
    for (let idle = 0; ;) {
      const r = await runDrainSlice(userId, systemTeamClock, generate, { registry, team, rekick: async () => false });
      const row = await prisma.conceptRun.findUnique({ where: { id: run.id }, select: { status: true } });
      if (!row || TERMINAL.includes(row.status)) break;
      // Work waits (a park, a retry delay): sleep to the earliest notBefore, then drain again.
      const next = await prisma.conceptTask.findFirst({ where: { runId: run.id, status: { in: ["queued", "parked"] }, notBefore: { gt: new Date() } }, orderBy: { notBefore: "asc" }, select: { notBefore: true } });
      idle = r.executed === 0 && !next ? idle + 1 : 0;
      if (idle >= 3) {
        stopped ??= "stalled: nothing ready, nothing waiting for a time";
        console.log("  … the run stalled — see its tasks in the report");
        break;
      }
      await sleep(Math.min(60_000, Math.max(1_000, (next?.notBefore?.getTime() ?? Date.now() + 2_000) - Date.now())));
    }
  } finally {
    clearTimeout(limit);
    process.off("SIGINT", onSigint);
  }
  return collect(knowledge, source, run.id, t0, stopped, { pro: teamModelFor("author_closed", "pro", cfg), flash: teamModelFor("item_check", "flash", cfg) });
}

async function collect(knowledge: PreviewData, source: string, runId: string, t0: number, stopped: string | null, models: ItemPreviewData["models"]): Promise<ItemPreviewData> {
  const { prisma } = await import("../src/lib/db");
  const { parseJson } = await import("../src/lib/concepts/concept-team-queue");
  const run = await prisma.conceptRun.findUniqueOrThrow({ where: { id: runId } });
  const rows = await prisma.conceptItem.findMany({ where: { runId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const items: ItemRowView[] = rows.map((r) => {
    const s = parseJson<ItemSecret | null>(r.secret, null), t = parseJson<ItemTargets | null>(r.targets, null);
    return {
      id: r.id, family: r.family, form: r.form, status: r.status, text: r.text, ref: /^[qc]:[^:]+:([^:]+):/.exec(r.dedupeKey)?.[1] ?? t?.primary?.id ?? "", lectureId: r.lectureId, conceptId: r.conceptId,
      cores: Array.isArray(t?.cores) ? t.cores : [],
      key: s?.family === "reverse_cue" ? { label: s.key.label, keyAlt: s.key.keyAlt ?? null, accept: s.key.accept.map((a) => `${a.form} (${a.origin})`), pending: s.key.pending, persons: s.key.persons?.required ?? [] } : null,
      elements: s && "elements" in s ? s.elements.map((e) => ({ text: e.text, core: e.core })) : [], members: s?.family === "set_recall" ? s.members.map((m) => (m.keyAlt ? `${m.keyAlt} (${m.label})` : m.label)) : [],
      reject: r.rejectReason, check: r.checkNote, author: r.authorTaskId, lectureOnly: r.lectureOnly,
    };
  });
  const lectureIds = [...new Set(knowledge.run?.lectures.map((l) => l.id) ?? [])];
  const facts = await prisma.conceptFact.findMany({ where: { lectureId: { in: lectureIds } }, orderBy: [{ page: "asc" }, { ordinal: "asc" }], select: { id: true, lectureId: true, conceptId: true, text: true, tier: true, page: true, unsuitableForms: true, concept: { select: { name: true } } } });
  const sent = await sentFacts(run.userId, runId);
  const tasks: PreviewTask[] = (await prisma.conceptTask.findMany({ where: { runId }, orderBy: [{ createdAt: "asc" }, { key: "asc" }] })).map((t) => ({
    key: t.key, role: t.role, tier: t.tier, status: t.status, attempts: t.attempts, calls: t.calls, model: t.model, servedModel: t.servedModel, provider: t.provider, login: t.loginEmail,
    ms: t.ms, inputTokens: t.inputTokens, outputTokens: t.outputTokens, warnings: parseJson<string[]>(t.warnings, []), error: t.error, canaries: null, leftOut: !ITEM_ROLES.has(t.role) && t.status === "failed" && t.calls === 0,
  }));
  return {
    v: 1, source, createdAt: new Date(t0).toISOString(), mode: MODE, models, runId, runStatus: run.status, callCount: run.callCount, callCap: run.callCap, wallMs: Date.now() - t0, stopped,
    lectures: (knowledge.run?.lectures ?? []).map((l) => ({ id: l.id, title: l.title })),
    facts: facts.filter((f) => sent.has(f.id)).map((f) => ({
      id: f.id, lectureId: f.lectureId, concept: f.concept.name, text: f.text, tier: f.tier, page: f.page, unsuitable: parseJson<string[]>(f.unsuitableForms, []),
    })),
    items, tasks, ...(await readCallExtras(runId, run.userId)),
  };
}

/** The facts the quick author was sent (P9b Could): what its calls' keyMaps showed — a FACT block's
 *  fact, a SET block's askable members, a STUDY or CORE block's facts as the composer picks them —,
 *  never a fact of the lecture no call carried. */
async function sentFacts(userId: string, runId: string): Promise<Set<string>> {
  const { prisma } = await import("../src/lib/db");
  const { parseJson } = await import("../src/lib/concepts/concept-team-queue");
  const { DB_ITEM_READS, askableMembers, coreFactsOf, studyFactsOf } = await import("../src/lib/quiz/team-items-reads");
  const rows = await prisma.conceptTask.findMany({ where: { runId, role: "author_quick" }, select: { input: true, keyMap: true } });
  const out = new Set<string>();
  for (const row of rows) {
    const keyMap = parseJson<Record<string, string>>(row.keyMap, {}), input = parseJson<{ studyIds?: string[]; coreIds?: string[] }>(row.input, {});
    const shown = (prefix: string) => Object.entries(keyMap).filter(([k]) => new RegExp(`^${prefix}\\d+$`).test(k)).map(([, id]) => id);
    shown("F").forEach((id) => out.add(id));
    for (const s of await DB_ITEM_READS.sets(userId, shown("S"))) askableMembers(s.members).forEach((m) => out.add(m.id));
    const units = shown("U");
    const [concepts, unitFacts] = await Promise.all([DB_ITEM_READS.concepts(userId, units), DB_ITEM_READS.conceptFacts(userId, units)]);
    for (const c of concepts) {
      const mine = unitFacts.filter((f) => f.conceptId === c.id);
      if (input.coreIds?.includes(c.id)) coreFactsOf(c.kind, mine).forEach((f) => out.add(f.id));
      if (input.studyIds?.includes(c.id)) (studyFactsOf(mine) ?? []).forEach((f) => out.add(f.id));
    }
  }
  return out;
}

// §3 The report (items.html)

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const sec = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);
const TONE: Record<string, string> = { live: "good", holdout: "good", done: "good", verifying: "wait", running: "wait", queued: "wait", degraded: "wait", retired: "bad", failed: "bad", suspended: "bad" };
const st = (s: string) => `<span class="st ${TONE[s] ?? ""}">${esc(s)}</span>`;
const table = (head: string[], rows: string[][]) => `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table></div>`;
const STYLE = `:root{--bg:#fbfaf7;--fg:#1d1d1b;--muted:#6b6a64;--line:#e4e1d8;--good:#1f7a4d;--wait:#8a6d1a;--bad:#b3261e;--chip:#f0ede5}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#171716;--fg:#ecebe6;--muted:#a3a29b;--line:#34332f;--good:#6fcf97;--wait:#e2c16b;--bad:#f28b82;--chip:#252522}}
:root[data-theme="dark"]{--bg:#171716;--fg:#ecebe6;--muted:#a3a29b;--line:#34332f;--good:#6fcf97;--wait:#e2c16b;--bad:#f28b82;--chip:#252522}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}main{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:1.5rem;margin:.2em 0}h2{font-size:1.15rem;margin:1.6em 0 .4em}.meta{color:var(--muted);font-size:.85rem}.chip{display:inline-block;background:var(--chip);border-radius:6px;padding:2px 8px;margin:2px 4px 2px 0;font-size:.85rem}
.st{font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.03em}.good{color:var(--good)}.wait{color:var(--wait)}.bad{color:var(--bad)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.88rem}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.fact{border-top:1px solid var(--line);padding:10px 0}.cue{margin:6px 0 6px 16px}.cue p{margin:2px 0}`;

function renderItemReport(d: ItemPreviewData): string {
  const count = (pred: (i: ItemRowView) => boolean) => d.items.filter(pred).length;
  const forms = [...new Set(d.items.map((i) => i.form ?? i.family))];
  const strip = [`${d.mode === "fake" ? "scripted replies" : d.mode === "api" ? "Gemini API" : "Abo"} · flash ${d.models.flash} · pro ${d.models.pro}`,
    `${d.callCount}/${d.callCap} calls · ${sec(d.wallMs)} · run ${d.runStatus}${d.stopped ? ` (${d.stopped})` : ""}`,
    `${d.items.length} drafts · ${count((i) => i.status === "live")} live · ${count((i) => i.status === "retired")} rejected · ${count((i) => i.status === "verifying")} unchecked`,
    `unsuitable marks: ${d.facts.filter((f) => f.unsuitable.length).length}`];
  const byForm = forms.map((f) => [esc(f), ...["live", "retired", "verifying"].map((s) => String(count((i) => (i.form ?? i.family) === f && i.status === s)))]);
  const cue = (i: ItemRowView) => `<div class="cue">${st(i.status)} <b>${esc(i.form ?? i.family)}</b>${i.lectureOnly ? " <span class=\"meta\">(laut Vorlesung)</span>" : ""}<p>${esc(i.text)}</p>
${i.key ? `<p class="meta">Key: <b>${esc(i.key.label)}</b>${i.key.keyAlt ? ` · KEY_ALT <b>${esc(i.key.keyAlt)}</b>` : ""} · ACCEPT ${esc(i.key.accept.join(", "))}${i.key.pending.length ? ` · pending ${esc(i.key.pending.join(", "))}` : ""}${i.key.persons.length ? ` · persons ${esc(i.key.persons.join(", "))}` : ""}</p>` : ""}
${i.elements.length ? `<p class="meta">Elements: ${i.elements.map((e) => `${e.core ? "●" : "○"} ${esc(e.text)}`).join(" · ")}</p>` : ""}${i.members.length ? `<p class="meta">Members: ${esc(i.members.join(" → "))}</p>` : ""}
${i.reject ? `<p class="bad">Rejected: ${esc(i.reject)}</p>` : ""}${i.check && i.status !== "retired" ? `<p class="meta">Check: ${esc(i.check)}</p>` : ""}</div>`;
  const lectureBlock = (l: { id: string; title: string }) => {
    const facts = d.facts.filter((f) => f.lectureId === l.id);
    const factBlocks = facts.map((f) => `<div class="fact"><b>${esc(f.concept)}</b> <span class="meta">· ${esc(f.tier)} · p. ${f.page}${f.unsuitable.length ? ` · <span class="bad">unsuitable: ${esc(f.unsuitable.join(", "))}</span>` : ""}</span>
<p>${esc(f.text)}</p>${d.items.filter((i) => i.ref === f.id).map(cue).join("")}</div>`).join("");
    const units = d.items.filter((i) => i.lectureId === l.id && !facts.some((f) => f.id === i.ref));
    return `<h2>${esc(l.title)}</h2>${factBlocks}${units.length ? `<div class="fact"><b>Lists, study briefs, cores</b>${units.map(cue).join("")}</div>` : ""}`;
  };
  const roles = roleStats(d.tasks);
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fragen-Vorschau</title><style>${STYLE}</style><main>
<h1>Fragen-Vorschau</h1><p class="meta">${esc(d.source)} — quick items and blind checks on a copy of the preview's database; nothing reached an account. ${esc(d.createdAt.slice(0, 16).replace("T", " "))} UTC</p>
<div>${strip.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
<p><b>Judge:</b> does each live cue fit only its key among this lecture's concepts? does it give nothing away? was each rejection right?</p>
<h2>By form</h2>${table(["form", "live", "rejected", "unchecked"], byForm)}
${d.lectures.map(lectureBlock).join("")}
<h2>Roles</h2>${table(["role", "tier", "done", "calls", "p50 / p95", "served", "tokens in / out"], roles.map((r) => [esc(r.role), esc(r.tier), `${r.done}/${r.tasks}${r.failed ? ` <span class="bad">${r.failed} failed</span>` : ""}`,
    String(r.calls), `${sec(r.p50)} / ${sec(r.p95)}`, esc(r.models.join(", ") || "—"), r.tokensIn ? `${Math.round(r.tokensIn / 1000)}k / ${Math.round(r.tokensOut / 1000)}k` : "—"]))}
<h2>Tasks</h2>${table(["key", "role", "status", "calls", "time", "warnings / error"], d.tasks.map((t) => [esc(t.key), esc(t.role), st(t.status), String(t.calls), sec(t.ms),
    esc([...t.warnings, t.error ?? ""].filter(Boolean).join(" · "))]))}</main>`;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
