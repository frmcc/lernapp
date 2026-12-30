// @suite tickgate
/**
 * The team tick's gate: its plumbing — run with `npm run test:tickgate`.
 *
 * Offline: a throwaway SQLite (`prisma db push`), no dotenv, no Turso, no model call, no network (fetch is stubbed). Pins
 * that a new tick duty cannot slip past `src/lib/team/team-tick-gate.ts › TICK_DUTIES` (the drain route's value imports
 * and `startDrainIfIdle`'s start conditions, read from the TypeScript AST), the role guards (the gate only on the worker;
 * the drain route, the kick and the NotebookLM sweep never there), the gate's secrets and answers, the forward byte for
 * byte, the drain route's shadow line, that no deploy ever sends the worker's names, and the owner's fences in
 * docs/infrastructure.md. Statistics content only (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 duty coverage · §2 the gate route · §3 the drain route · §4 kick and sweep on the worker · §7 the owner's fences
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as ts from "typescript";
import { NextRequest } from "next/server";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const ROLE_ENV = ["SERVICE_ROLE", "K_SERVICE", "K_REVISION", "TEAM_TICK_SECRET", "TEAM_TICK_MAIN_URL", "CONCEPT_TEAM_SECRET"];
const clearRole = () => { for (const k of ROLE_ENV) delete process.env[k]; };
const MAIN = "https://srs-saas-000000000000.europe-west3.run.app";
const SECRET = "tick-standin-secret-0001";

/* ------------------------------------------------------------------ §1 helpers: the AST */
/** The value imports of a module (type-only specifiers and clauses skipped). */
function valueImports(src: string): string[] {
  const sf = ts.createSourceFile("x.ts", src, ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause || st.importClause.isTypeOnly) continue;
    const c = st.importClause;
    if (c.name) out.push(c.name.text);
    if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) out.push(c.namedBindings.name.text);
    if (c.namedBindings && ts.isNamedImports(c.namedBindings)) for (const el of c.namedBindings.elements) if (!el.isTypeOnly) out.push(el.name.text);
  }
  return out;
}
/** Every identifier CALLED anywhere in function `name` (a condition stored in a const first is a call too). */
function calledIn(src: string, name: string): string[] {
  const sf = ts.createSourceFile("x.ts", src, ts.ScriptTarget.Latest, true);
  let fn: ts.FunctionDeclaration | undefined;
  sf.forEachChild((n) => { if (ts.isFunctionDeclaration(n) && n.name?.text === name) fn = n; });
  const out = new Set<string>();
  const calls = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) out.add(n.expression.text);
    n.forEachChild(calls);
  };
  if (fn?.body) calls(fn.body);
  return [...out];
}

/* ------------------------------------------------------------------ §7 helpers: the doc's fences */
const fences = (doc: string) => [...doc.matchAll(/^```(\w*)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], body: m[2] }));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-tick-gate-2-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "NOTEBOOKLM_API_URL", "NOTEBOOKLM_API_KEY"]) delete process.env[k];
    clearRole();
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
    const { prisma } = await import("../src/lib/db");
    const { WORKER_ROLE, WORKER_SERVICE } = await import("../src/lib/platform/service-role");
    const { TICK_DUTIES, RENDER_POLL_AWAY_MS, LECTURE_PREWARM_MS, LECTURE_LATE_MS, shadowLine, sweepMiss } = await import("../src/lib/team/team-tick-gate");
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const { startDrainIfIdle } = await import("../src/lib/team/team-kick");
    const { sweepConceptNotebooks } = await import("../src/lib/quiz/concept-nlm-sweep");
    const { POST: gatePost } = await import("../src/app/api/concepts/team/gate/route");
    const { POST: drainPost } = await import("../src/app/api/concepts/team/drain/route");

    // §1 duty coverage
    console.log("§1 every call of the tick is a TICK_DUTIES key or plumbing");
    /** The drain route's other imports, each with its why: not a duty of its own. */
    const PLUMBING: Record<string, string> = {
      NextRequest: "the handler's type", NextResponse: "the answer", after: "keeps the slice past the 202", crypto: "timing-safe auth",
      accessForUser: "a continue's account check", kickOrigin: "the re-kick base", teamUsers: "the accounts the gate walks too",
      startDrainIfIdle: "expanded below", isWorkerService: "the worker's 404", wakeReasons: "the shadow",
      shadowLine: "the shadow's log line", sweepMiss: "the shadow's sweep line",
    };
    /** What startDrainIfIdle calls besides its start conditions. */
    const KICK_PLUMBING: Record<string, string> = {
      isWorkerService: "the worker's no", tell: "onStart", noteKick: "a kick noted for a live drainer", runDrainSlice: "the slice itself",
      defaultGenerate: "the model", selfRekick: "the hand-over",
    };
    const duties = new Set(Object.keys(TICK_DUTIES));
    const coverageIssues = (route: string, kick: string) => [
      ...valueImports(route).filter((n) => !duties.has(n) && !(n in PLUMBING)).map((n) => `the drain route imports ${n}`),
      ...calledIn(kick, "startDrainIfIdle").filter((n) => !duties.has(n) && !(n in KICK_PLUMBING)).map((n) => `startDrainIfIdle calls ${n}`),
    ];
    const ROUTE = read("src/app/api/concepts/team/drain/route.ts");
    const KICK = read("src/lib/team/team-kick.ts");
    const now = coverageIssues(ROUTE, KICK);
    check("the drain route and startDrainIfIdle call nothing the gate does not cover", now.length === 0,
      now.length ? `${now.join(" | ")} — a new tick duty: add its clause to src/lib/team/team-tick-gate.ts › TICK_DUTIES` : undefined);
    check("startDrainIfIdle's start conditions are read (not an empty list)", ["readyCount", "hasRecoverableWork", "heldGrades", "hasLiveSlice"].every((n) => calledIn(KICK, "startDrainIfIdle").includes(n)));
    const extraImport = ROUTE.replace('import { accessForUser } from "@/lib/access/access";', 'import { accessForUser } from "@/lib/access/access";\nimport { realignDials } from "@/lib/concepts/concept-dial-schedule";');
    check("counter-case: a route that imports a new duty is caught", coverageIssues(extraImport, KICK).some((i) => i.includes("realignDials")));
    const fourth = KICK.replace("if (hasLiveSlice(userId)) {", "if (hasLiveSlice(userId) || (await settleMocks(userId))) {");
    check("counter-case: a fourth start condition is caught", fourth !== KICK && coverageIssues(ROUTE, fourth).some((i) => i.includes("settleMocks")));
    const viaConst = KICK.replace("if (hasLiveSlice(userId)) {", "const due = await settleMocks(userId);\n    if (hasLiveSlice(userId) || due) {");
    check("counter-case: a condition stored in a const first is caught", viaConst !== KICK && coverageIssues(ROUTE, viaConst).some((i) => i.includes("settleMocks")));
    const typeOnly = ROUTE.replace('import { NextRequest, NextResponse, after } from "next/server";', 'import { NextRequest, NextResponse, after, type Foo } from "next/server";\nimport type { Bar } from "@/lib/x";');
    check("counter-case: type-only imports are not duties", typeOnly !== ROUTE && coverageIssues(typeOnly, KICK).length === 0, coverageIssues(typeOnly, KICK));

    // §2 the gate route
    console.log("§2 the gate route");
    const gateReq = (body: unknown, auth: string | null = SECRET, host = "srs-saas-uni-eu-000000000000.europe-west3.run.app") =>
      new NextRequest(`https://${host}/api/concepts/team/gate`, {
        method: "POST", body: JSON.stringify(body),
        headers: { host, "content-type": "application/json", ...(auth === null ? {} : { authorization: `Bearer ${auth}` }) },
      });
    check("off the worker: 404", (await gatePost(gateReq({ dry: true }))).status === 404);
    process.env.K_SERVICE = "srs-saas";
    check("on the main service (K_SERVICE srs-saas): 404", (await gatePost(gateReq({ dry: true }))).status === 404);
    process.env.SERVICE_ROLE = WORKER_ROLE;
    check("on the worker without TEAM_TICK_SECRET: 401", (await gatePost(gateReq({ dry: true }))).status === 401);
    process.env.TEAM_TICK_SECRET = SECRET;
    check("a wrong bearer: 401", (await gatePost(gateReq({ dry: true }, "another-standin-secret"))).status === 401);
    check("no bearer: 401", (await gatePost(gateReq({ dry: true }, null))).status === 401);
    for (const [label, url] of [["missing", ""], ["http", "http://srs-saas-000000000000.europe-west3.run.app"], ["a path", `${MAIN}/api`], ["its own host", "https://srs-saas-uni-eu-000000000000.europe-west3.run.app"]]) {
      process.env.TEAM_TICK_MAIN_URL = url;
      check(`TEAM_TICK_MAIN_URL ${label}: 503`, (await gatePost(gateReq({ dry: true }))).status === 503);
    }
    process.env.TEAM_TICK_MAIN_URL = MAIN;
    process.env.K_REVISION = "srs-saas-uni-eu-00099-abc";
    const seen: { url: string; init: RequestInit }[] = [];
    let mainAnswer: () => Promise<Response> = async () => new Response(JSON.stringify({ phase: "tick" }), { status: 202 });
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => { seen.push({ url: String(url), init: init ?? {} }); return mainAnswer(); }) as typeof fetch;
    {
      const res = await gatePost(gateReq({ dry: true }));
      const body = (await res.json()) as { dry: boolean; rev: string; forwarded: boolean; reasons: string[] };
      check("{dry:true} on an empty database: 200, its revision named, nothing forwarded", res.status === 200 && body.dry && body.rev === "srs-saas-uni-eu-00099-abc" && !body.forwarded && seen.length === 0, body);
      const idle = await gatePost(gateReq({ phase: "tick" }));
      const ib = (await idle.json()) as { forwarded: boolean; reasons: string[] };
      check("the Scheduler's tick with nothing to do: 200, idle, nothing forwarded", idle.status === 200 && !ib.forwarded && !ib.reasons.length && seen.length === 0, ib);
      const both = await gatePost(gateReq({ dry: true, force: true }));
      check("{dry, force}: dry wins, nothing forwarded", both.status === 200 && seen.length === 0);
      const forced = await gatePost(gateReq({ force: true }));
      const f = seen[0];
      const h = new Headers(f?.init.headers);
      check("{force:true}: 202 after main's 202", forced.status === 202, forced.status);
      check("the forward is today's tick, byte for byte: POST <main>/api/concepts/team/drain {\"phase\":\"tick\"} with the same Bearer",
        seen.length === 1 && f.url === `${MAIN}/api/concepts/team/drain` && f.init.method === "POST" && f.init.body === '{"phase":"tick"}'
          && h.get("authorization") === `Bearer ${SECRET}` && h.get("x-tick-gate") === "force" && h.get("content-type") === "application/json", { url: f?.url, body: f?.init.body });
      mainAnswer = async () => new Response("{}", { status: 401 });
      check("main refuses (the two secrets differ): 502", (await gatePost(gateReq({ force: true }))).status === 502);
      mainAnswer = async () => { const e = new Error("too slow"); e.name = "TimeoutError"; throw e; };
      check("main too slow: 504", (await gatePost(gateReq({ force: true }))).status === 504);
      mainAnswer = async () => { throw new TypeError("fetch failed"); };
      check("main unreachable: 502", (await gatePost(gateReq({ force: true }))).status === 502);
    }
    globalThis.fetch = realFetch;
    clearRole();

    // §3 the drain route
    console.log("§3 the drain route");
    const drainReq = (headers: Record<string, string> = {}) => new NextRequest(`${MAIN}/api/concepts/team/drain`, {
      method: "POST", body: '{"phase":"tick"}', headers: { host: "srs-saas-000000000000.europe-west3.run.app", "content-type": "application/json", authorization: `Bearer ${SECRET}`, ...headers },
    });
    process.env.CONCEPT_TEAM_SECRET = SECRET;
    process.env.SERVICE_ROLE = WORKER_ROLE;
    check("on the worker (SERVICE_ROLE): 404, even with the secret", (await drainPost(drainReq())).status === 404);
    delete process.env.SERVICE_ROLE;
    process.env.K_SERVICE = WORKER_SERVICE;
    check("on the worker by its service name alone (an older worker script): 404", (await drainPost(drainReq())).status === 404);
    process.env.K_SERVICE = "srs-saas";
    const lines: string[] = [];
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
    const direct = await drainPost(drainReq());
    const gated = await drainPost(drainReq({ "x-tick-gate": "night,ready" }));
    console.log = realLog;
    const shadow = lines.filter((l) => l.startsWith("[tick-gate] shadow:"));
    check("a tick straight from the Scheduler: 202 and one shadow line (gate idle, nothing started)", direct.status === 202 && shadow.length === 1 && shadow[0].includes("gate idle, tick started 0") && !shadow[0].includes("MISS"), lines);
    check("a tick through the gate: no shadow, its reasons in the log line", gated.status === 202 && lines.some((l) => l.endsWith("(gate: night,ready)")), lines);
    const idleV = { forward: [], deferred: [], blind: [] };
    check("shadow: idle gate, a slice started → MISS", shadowLine(idleV, 1).endsWith("tick started 1 — MISS"));
    check("shadow: idle gate on purpose (a quota pause), a slice started → quota-held, no MISS",
      shadowLine({ ...idleV, deferred: ["ready-quota"] }, 1).endsWith(" — quota-held") && !shadowLine({ ...idleV, deferred: ["ready-quota"] }, 1).includes("MISS"));
    check("shadow: the gate would have forwarded → no MISS, its reasons named", shadowLine({ ...idleV, forward: ["ready"] }, 1) === "[tick-gate] shadow: gate forward (ready), tick started 1");
    check("shadow: blind work is named", shadowLine({ ...idleV, blind: ["job daily_reading 50m"] }, 0).includes("blind: job daily_reading 50m"));
    check("shadow: the sweep kicking while the gate would idle → MISS; held back on purpose (nlm-later) or forwarded → none",
      sweepMiss(idleV, 2, "u1") === "[tick-gate] shadow MISS: the sweep kicked 2 for u1" && sweepMiss({ ...idleV, deferred: ["nlm-later"] }, 2, "u1") === null
        && sweepMiss({ ...idleV, forward: ["nlm-due"] }, 2, "u1") === null && sweepMiss(idleV, 0, "u1") === null);
    clearRole();

    // §4 kick and sweep on the worker
    console.log("§4 the kick and the NotebookLM sweep never run on the worker");
    const user = (await prisma.user.create({ data: { email: "gate-2@example.test" } })).id;
    await prisma.appConfig.create({ data: { userId: user, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: true, conceptEngine: "team", notebookLmOverride: true } });
    const run = (await createRun({ userId: user, kind: "upload" }, [{ key: "v1", role: "verifier", priorityClass: 2, input: {} }])).run;
    process.env.SERVICE_ROLE = WORKER_ROLE;
    let began: boolean | null = null;
    const result = await startDrainIfIdle(user, "tick", null, { onStart: (s) => { began = s; }, generate: async () => { throw new Error("no model call"); } });
    const task = await prisma.conceptTask.findFirst({ where: { runId: run.id } });
    check("startDrainIfIdle on the worker: null, told false, the ready task untouched", result === null && began === false && task?.status === "queued" && !task.leaseUntil, { began, status: task?.status });
    const lecture = (await prisma.conceptLecture.create({ data: { userId: user, uploadId: "up-gate-2", subjectMain: "Statistik I", title: "Streuungsmaße" } })).id;
    // his press (`manual`): an automatic row of no Kern would be retired before the deferral this checks
    const row = await prisma.conceptNotebook.create({ data: { userId: user, lectureId: lecture, kind: "video", conceptId: "c-var", title: "Varianz — Streuungsmaße", status: "pending", manual: true } });
    const swept = await sweepConceptNotebooks(user);
    const after = await prisma.conceptNotebook.findUniqueOrThrow({ where: { id: row.id } });
    check("sweepConceptNotebooks on the worker: nothing kicked or checked, the due row untouched", swept.kicked === 0 && swept.checked === 0 && after.error === null && after.notBefore === null, { swept, error: after.error });
    delete process.env.SERVICE_ROLE;
    await sweepConceptNotebooks(user);
    const onMain = await prisma.conceptNotebook.findUniqueOrThrow({ where: { id: row.id } });
    check("…the same sweep off the worker (no NotebookLM service here) defers the row: the guard is what kept it", onMain.notBefore !== null && !!onMain.error, { error: onMain.error });

    const envNames = (/^ENV_NAMES="([^"]*)"$/m.exec(read("deploy-gcp.sh"))?.[1] ?? "").split(/\s+/);
    check("no deploy sends the worker's role, its tick names or a worker's address: this copy runs none",
      envNames.length > 30 && !envNames.some((n) => ["SERVICE_ROLE", "TEAM_TICK_SECRET", "TEAM_TICK_MAIN_URL", "UNI_SYNC_WORKER_URL"].includes(n)), envNames);

    // §7 the owner's fences
    console.log("§7 docs/infrastructure.md: the backstop, the switch and the way back");
    const DOC = read("docs/infrastructure.md");
    const bash = fences(DOC).filter((f) => f.lang === "bash");
    const one = (needle: string) => bash.filter((f) => f.body.includes(needle));
    const sw = one(`--uri "https://${WORKER_SERVICE}-000000000000.europe-west3.run.app/api/concepts/team/gate"`);
    const back = bash.filter((f) => f.body.includes("jobs update http concept-team-tick") && f.body.includes(`--uri "${MAIN}/api/concepts/team/drain"`));
    const backstop = one("jobs create http concept-team-backstop");
    check("the switch, the way back and the backstop each stand in one bash fence of their own", sw.length === 1 && back.length === 1 && backstop.length === 1 && sw[0] !== back[0],
      { sw: sw.length, back: back.length, backstop: backstop.length });
    check("…each carries --format (create and update print the Bearer header otherwise)", [...sw, ...back, ...backstop].every((f) => f.body.includes("--format=")));
    check("…the switch raises the attempt deadline to 90 s, the way back restores 60 s", !!sw[0]?.body.includes("--attempt-deadline 90s") && !!back[0]?.body.includes("--attempt-deadline 60s"));
    check("…the backstop ticks 02:05 Berlin straight at the drain route", !!backstop[0]?.body.includes('--schedule "5 2 * * *"') && !!backstop[0]?.body.includes(`--uri "${MAIN}/api/concepts/team/drain"`));
    const live = DOC.slice(DOC.indexOf("**Live —"), DOC.indexOf("**NOT YET CREATED"));
    check("[switched 2026-11-03] the backstop's row stands under Live, the tick's names the gate",
      live.includes("| `concept-team-backstop` | 02:05 daily |") && /\| `concept-team-tick` \|[^\n]*through the gate on `srs-saas-uni-eu`/.test(live) && !DOC.includes("with the switch (below)"));
    const lectureWords = `${LECTURE_PREWARM_MS / 60_000} min before a Stundenplan event to ${LECTURE_LATE_MS / 60_000} after`;
    check(`the doc's numbers are the gate's: renders at least ${RENDER_POLL_AWAY_MS / 60_000} min apart, ${lectureWords}`,
      DOC.includes(`renders at least ${RENDER_POLL_AWAY_MS / 60_000} min apart`) && DOC.includes(lectureWords));
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
    clearRole();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\ntickgate (tests/test-team-tick-gate-2.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
