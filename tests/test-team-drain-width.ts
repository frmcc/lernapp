// @suite teamdrain
/**
 * The Abo session width (P9i) in the team drainer (docs/concepts-team.md › "Drainer") — a file of
 * `npm run test:teamdrain`.
 *
 * Offline and DB-backed like tests/test-team-drain.ts, on a trimmed copy of its harness: a throwaway
 * SQLite (`prisma db push`), no dotenv, no Turso, no model call; synthetic roles and a fake generate
 * on a MANUAL clock (D42). GEMINI_CLI_SESSIONS_PER_LOGIN is deleted first, so the default width is 1
 * even under `npm run test:teamdrain` (which skips tests/run.mjs's child environment); every
 * scenario passes its width to `lanesFor`. Pinned:
 *   §1 lanesFor at widths 1–3: slot-major ids (slot 0 keeps `abo:<login>`), `maxAboLanes` caps logins
 *      (not lanes), the default width is the knob, no Abo lane for an account the Abo may not serve;
 *   §2 one login of width 3: two background calls at once on slots 1 and 2 while lane 0 takes none,
 *      every task claimed and called once; while he sits the builders still run there and a grade
 *      starts at once on lane 0 (one session of his login stays free for interactive work);
 *   §3 per login: a benched login pauses all its slots; pacing counts every slot's calls (another
 *      login whose id merely starts with the same letters does not), logs one line when it starts
 *      holding and one when it lifts, and the held reader runs in the same slice once it lifts; the
 *      budget is `DrainOptions.team`'s (a preview's --pace: 41 lets the same 40 calls through);
 *   §4 a call that hangs holds only its own lane (the other slot works on; the executor's backstop
 *      frees it at deadline + slack, the retry avoids the login); a stale `abo:L1:2` claim is
 *      recovered with avoidLoginId L1 and runs on the other login;
 *   §5 [P9h2, K8] a quota failure that names its reset („Resets in 2h3m18s“, run 8's items) parks its task
 *      until the reset + 2 min and [P9h3, R5] pauses background work until then at once (the next task makes no
 *      call into it); both run once it passed; agy's „credits balance is too low“ parks on the quota ladder.
 * Test content is statistics only (root rule 12).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const MIN = 60_000;
const env = (k: string, v?: string) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
env("GEMINI_CLI_SESSIONS_PER_LOGIN");

/** A TeamClock that moves only when told: `step` fires the earliest timer. */
class ManualClock {
  private timers: { id: number; at: number; fn: () => void; every: number | null }[] = [];
  private seq = 0;
  constructor(public t: number) {}
  now = () => this.t;
  sleep = (ms: number) => new Promise<void>((resolve) => { this.add(ms, resolve, null); });
  setInterval = (fn: () => void, ms: number): unknown => this.add(ms, fn, ms);
  clearInterval = (h: unknown) => { this.timers = this.timers.filter((x) => x.id !== h); };
  private add(ms: number, fn: () => void, every: number | null) {
    this.timers.push({ id: ++this.seq, at: this.t + Math.max(0, ms), fn, every });
    return this.seq;
  }
  step(): boolean {
    if (!this.timers.length) return false;
    const next = this.timers.reduce((a, b) => (b.at < a.at || (b.at === a.at && b.id < a.id) ? b : a));
    this.t = Math.max(this.t, next.at);
    if (next.every) next.at += next.every;
    else this.timers = this.timers.filter((x) => x !== next);
    next.fn();
    return true;
  }
}

let inFlight = 0;
/** Until no database call has been in flight for a few event-loop turns. */
async function settle() {
  for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) {
    await new Promise((r) => setImmediate(r));
    quiet = inFlight ? 0 : quiet + 1;
  }
}
/** Advance the clock timer by timer until `p` settles. */
async function drive<T>(p: Promise<T>, clock: ManualClock): Promise<T> {
  const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
  p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
  const limit = clock.now() + 8 * 60 * MIN;
  for (;;) {
    await settle();
    if (s.done) break;
    if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
  }
  if (s.failed) throw s.e;
  return s.v as T;
}
async function until(clock: ManualClock, cond: () => boolean) {
  for (let i = 0; i < 10_000 && (await settle(), !cond()); i++) clock.step();
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-drain-width-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL"]) env(k);
    // The app's client, counted: src/lib/db.ts reuses a client parked on globalThis.
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const counted = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
    });
    (globalThis as { prisma?: unknown }).prisma = counted;
    const { prisma } = await import("../src/lib/db");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { laneLoginId, roleDeadlineMs } = await import("../src/lib/concepts/concept-team-policy");
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const { claimTask } = await import("../src/lib/concepts/concept-team-queue");
    const { runDrainSlice, lanesFor, teamLanes } = await import("../src/lib/team/team-drain");
    const { startDrainIfIdle } = await import("../src/lib/team/team-kick");
    const { acquireDrainer, noteActivity } = await import("../src/lib/team/team-lease");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;
    type Module = import("../src/lib/concepts/concept-team-types").TeamRoleModule<unknown, unknown>;
    type TeamRole = import("../src/lib/concepts/concept-team-contract").TeamRole;
    type DrainOptions = import("../src/lib/team/team-drain").DrainOptions;
    const T = CONCEPT_POLICY.team;

    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    let users = 0;
    const mkUser = async () => (await prisma.user.create({ data: { email: `width${++users}@example.test` } })).id;
    const task = (key: string, role: NewTask["role"], o: Partial<NewTask> = {}): NewTask =>
      ({ key, role, priorityClass: role.startsWith("grader") ? 0 : 2, input: {}, ...o });
    const rows = async (userId: string) => new Map((await prisma.conceptTask.findMany({ where: { userId } })).map((t) => [t.key, t]));
    const grades = (u: string, p: string, keys: string[]) => createRun({ userId: u, kind: "grade", periodKey: `runde:${p}` }, keys.map((k) => task(`gr:${k}`, "grader_deep")));

    /* synthetic roles: a request naming the task, replies of `OK <token>` lines */
    const synth = (role: TeamRole): Module => ({
      role,
      async compose(_ctx, t) {
        return { request: { contents: [{ role: "user", parts: [{ text: `KEY=${t.key}` }] }], config: { systemInstruction: `synthetic ${role}` } }, promptHash: `h-${t.key}` };
      },
      parse(raw) {
        const got = [...raw.matchAll(/^OK (\S+)/gm)].map((m) => m[1]);
        return { ok: got.length > 0, value: got, missingKeys: [], truncated: false, warnings: [] };
      },
      async reduce() { return { status: "done", followUps: [], warnings: [] }; },
    });
    const REG = { ...TEAM_ROLE_MODULES, reader: synth("reader"), builder: synth("builder"), grader_deep: synth("grader_deep") } as Registry;

    /* the fake model: sleeps on the clock, records who served what and when, and the most calls at once per login */
    type Call = { role: string; key: string; login: string | null; avoid: string | null; start: number; end: number };
    const fakeModel = (clock: ManualClock, ms: (c: Call, n: number) => number = () => 1000) => {
      const calls: Call[] = [];
      const active = new Map<string, number>();
      const max = new Map<string, number>();
      const gen: TeamGenerate = async (call) => {
        const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        const c: Call = { role: ROLE_OF.get(call.stepLabel) ?? "?", key: /KEY=(\S+)/.exec(text)?.[1] ?? "", login: call.loginId, avoid: call.avoidLoginId, start: clock.now(), end: -1 };
        calls.push(c);
        const n = calls.filter((x) => x.key === c.key).length;
        const login = call.loginId ?? "api";
        active.set(login, (active.get(login) ?? 0) + 1);
        max.set(login, Math.max(max.get(login) ?? 0, active.get(login) ?? 0));
        try {
          // The first check is where the dispatcher acquires the login's gate: the deadline starts here.
          await call.throwIfCancelled();
          await clock.sleep(ms(c, n));
          return { text: "OK x", served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(call.loginId ? { login: call.loginId } : {}), inputTokens: 10, outputTokens: 5 } };
        } finally {
          c.end = clock.now();
          active.set(login, (active.get(login) ?? 1) - 1);
        }
      };
      return { gen, calls, max, of: (key: string) => calls.filter((c) => c.key === key) };
    };
    const cfg = async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} });
    const pool = (...ids: string[]) => ids.map((id) => ({ id, email: `${id}@example.test` }));
    const lanes = (width: number, ...ids: string[]) => async () => lanesFor(pool(...ids), T, width);
    const base: Omit<DrainOptions, "origin" | "onAcquired" | "rekick"> = { modelConfig: cfg, benched: () => false, registry: REG };
    const drain = (u: string, clock: ManualClock, gen: TeamGenerate, o: Partial<DrainOptions>) => runDrainSlice(u, clock, gen, { ...base, ...o });
    const overlapping = (c: { start: number }, all: { start: number; end: number }[]) => all.filter((x) => x.start <= c.start && (x.end < 0 || x.end > c.start)).length;

    // §1 lanesFor
    console.log("§1 lanesFor: slots, the login cap, the knob");
    {
      const ids = (l: { id: string; index: number }[]) => l.map((x) => `${x.id}#${x.index}`).join();
      check("width 1: one lane per login, the pre-P9i ids (also the default with the knob unset)",
        ids(lanesFor(pool("a", "b"), T, 1)) === "code#0,abo:a#0,abo:b#1,api:0#0" && ids(lanesFor(pool("a", "b"))) === ids(lanesFor(pool("a", "b"), T, 1)));
      check("width 2: slot-major, so the logins spread first and lane 0 is the first login's slot 0",
        ids(lanesFor(pool("a", "b"), T, 2)) === "code#0,abo:a#0,abo:b#1,abo:a:1#2,abo:b:1#3,api:0#0");
      const three = lanesFor(pool("a"), T, 3);
      check("width 3 on one login: three Abo lanes, every one mapping to the login",
        ids(three) === "code#0,abo:a#0,abo:a:1#1,abo:a:2#2,api:0#0" && three.filter((l) => l.kind === "abo").every((l) => l.loginId === "a" && l.email === "a@example.test" && laneLoginId(l.id) === "a"));
      check("maxAboLanes (3) caps logins, not lanes: 4 logins at width 2 → the first 3, six Abo lanes",
        ids(lanesFor(pool("a", "b", "c", "d"), T, 2)) === "code#0,abo:a#0,abo:b#1,abo:c#2,abo:a:1#3,abo:b:1#4,abo:c:1#5,api:0#0" && T.maxAboLanes === 3);
      check("no Abo login: the width changes nothing; a width below 1 or not whole counts as 1",
        ids(lanesFor([], T, 3)) === "code#0,api:0#0,api:1#1" && ids(lanesFor(pool("a"), T, 0)) === "code#0,abo:a#0,api:0#0" && ids(lanesFor(pool("a"), T, 2.5)) === "code#0,abo:a#0,api:0#0");
      const u = await mkUser();
      env("GEMINI_CLI_SESSIONS_PER_LOGIN", "3");
      const knob = ids(lanesFor(pool("a")));
      const refused = ids(await teamLanes(u));
      env("GEMINI_CLI_SESSIONS_PER_LOGIN");
      check("the default width is the knob: GEMINI_CLI_SESSIONS_PER_LOGIN=3 → three lanes on the login", knob === "code#0,abo:a#0,abo:a:1#1,abo:a:2#2,api:0#0", knob);
      check("…an account the Abo may not serve gets no Abo lane at any width", refused === "code#0,api:0#0,api:1#1", refused);
    }

    // §2 one login of width 3
    console.log("§2 one login of width 3: two background calls at once, lane 0 kept free");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const keys = ["a", "b", "c", "d", "e"].map((k) => `build:${k}`);
      const { run } = await createRun({ userId: u, kind: "upload", label: "Streuung" }, keys.map((k) => task(k, "builder")));
      const m = fakeModel(clock, () => 20_000);
      const res = await drive(drain(u, clock, m.gen, { lanes: lanes(3, "L1") }), clock);
      const t = await rows(u);
      check("five builders done, each claimed and called once (the cap counts five)",
        res.executed === 5 && keys.every((k) => t.get(k)?.status === "done" && t.get(k)?.attempts === 1 && m.of(k).length === 1) && (await prisma.conceptRun.findUniqueOrThrow({ where: { id: run.id } })).callCount === 5, res);
      check("two calls at once on the login, never three", m.max.get("L1") === 2, [...m.max]);
      const used = new Set(keys.map((k) => t.get(k)?.laneId));
      check("they ran on slots 1 and 2; lane 0 (abo:L1) took none", used.size === 2 && used.has("abo:L1:1") && used.has("abo:L1:2"), [...used]);

      // He sits: the builders still run on slots 1 and 2, and a grade enqueued mid-run starts at
      // once on lane 0 beside them instead of waiting for a builder to end.
      const v = await mkUser();
      const t0 = clock.now();
      await noteActivity(v, new Date(t0));
      await createRun({ userId: v, kind: "upload" }, ["x", "y", "z"].map((k) => task(`build:${k}`, "builder")));
      const mv = fakeModel(clock, (c) => (c.role === "builder" ? 4 * MIN : 30_000));
      const p = drain(v, clock, mv.gen, { lanes: lanes(3, "L1") });
      await until(clock, () => clock.now() >= t0 + MIN);
      const enqueued = clock.now();
      await grades(v, "sitzt", ["s1"]);
      await drive(p, clock);
      const vt = await rows(v);
      const g = mv.of("gr:s1")[0];
      const builds = mv.calls.filter((c) => c.role === "builder");
      check("while he sits, two builders start at once (on slots 1 and 2)", builds.filter((c) => c.start === t0).length === 2 && ["x", "y", "z"].every((k) => vt.get(`build:${k}`)?.status === "done" && vt.get(`build:${k}`)?.laneId !== "abo:L1"), builds.map((c) => c.start - t0));
      check("…and the grade starts within seconds on lane 0, beside both running builders", !!g && g.start - enqueued < 5_000 && vt.get("gr:s1")?.laneId === "abo:L1" && overlapping(g, builds) === 2 && mv.max.get("L1") === 3, g && [g.start - enqueued, overlapping(g, builds)]);
    }

    // §3 per login: bench and pacing
    console.log("§3 per login: a bench pauses every slot, pacing counts every slot");
    {
      const clock = new ManualClock(Date.now());
      const u = await mkUser();
      const keys = ["a", "b", "c"].map((k) => `build:${k}`);
      await createRun({ userId: u, kind: "upload" }, keys.map((k) => task(k, "builder")));
      const m = fakeModel(clock, () => 20_000);
      await drive(drain(u, clock, m.gen, { lanes: lanes(2, "L1", "L2"), benched: (id) => id === "L2" }), clock);
      const t = await rows(u);
      check("a benched login's slots both wait: every builder ran on L1's slot 1, one at a time",
        keys.every((k) => t.get(k)?.status === "done" && t.get(k)?.laneId === "abo:L1:1") && m.calls.every((c) => c.login === "L1") && m.max.get("L1") === 1, keys.map((k) => t.get(k)?.laneId));

      // Another account's background calls on LP's two slots fill the hour (20 + 20); a login whose id
      // starts with the same letters (LPX, 40 calls) is someone else. Pacing holds the reader on both of
      // LP's slots until the slot rows leave the hour, then it runs in the same (lingering) slice.
      const [p, other] = [await mkUser(), await mkUser()];
      const t1 = clock.now();
      const { run: busy } = await createRun({ userId: other, kind: "night", periodKey: "night:breite" }, ["x0", "x1", "x2"].map((k) => task(k, "builder")));
      const done = (key: string, laneId: string, calls: number, startedAt: number) =>
        prisma.conceptTask.updateMany({ where: { runId: busy.id, key }, data: { laneId, calls, startedAt: new Date(startedAt), status: "done" } });
      await done("x0", "abo:LP", 20, t1 - 50 * MIN);
      await done("x1", "abo:LP:1", 20, t1 - 50 * MIN);
      await done("x2", "abo:LPX", 40, t1 - 10 * MIN);
      await createRun({ userId: p, kind: "upload" }, [task("reader:0", "reader")]);
      await grades(p, "pc", ["pc"]);
      const lines: string[] = [];
      const log = console.log;
      console.log = (...a: unknown[]) => { const s = a.map(String).join(" "); if (s.startsWith("[team]")) lines.push(s); else log(...a); };
      const mp = fakeModel(clock);
      let held: string | undefined;
      try {
        const slice = drain(p, clock, mp.gen, { lanes: lanes(2, "LP") });
        await until(clock, () => clock.now() >= t1 + 5 * MIN);
        held = (await rows(p)).get("reader:0")?.status;
        await drive(slice, clock);
      } finally {
        console.log = log;
      }
      const reader = mp.of("reader:0")[0];
      check("pacing: 20 + 20 background calls on LP's two slots hold background on both (grading runs)",
        held === "queued" && mp.of("gr:pc")[0]?.start - t1 < 5_000 && (await rows(p)).get("gr:pc")?.laneId === "abo:LP", held);
      check("…the reader runs in the same slice once the slot rows leave the hour", !!reader && reader.start - t1 >= 10 * MIN && reader.start - t1 < 11 * MIN + 5_000 && (await rows(p)).get("reader:0")?.status === "done", reader && (reader.start - t1) / MIN);
      check("…one line when pacing starts holding, one when it lifts (LPX never counted)", lines.join("\n") === [
        "[team] LP@example.test paced: 40 background calls in the last hour",
        "[team] LP@example.test pacing lifted: 0 background calls in the last hour",
      ].join("\n"), lines);

      // A preview's --pace N hands the drain the policy with N as the budget (scripts/
      // concept-preview-login.ts › pacedTeam): the drain paces by THAT value. The same 40 calls in
      // LQ's hour that held LP's reader at the policy's 40 hold nothing at 41.
      const q = await mkUser();
      const { run: tempo } = await createRun({ userId: other, kind: "night", periodKey: "night:tempo" }, [task("y0", "builder")]);
      await prisma.conceptTask.updateMany({ where: { runId: tempo.id, key: "y0" }, data: { laneId: "abo:LQ:1", calls: 40, startedAt: new Date(clock.now() - 10 * MIN), status: "done" } });
      await createRun({ userId: q, kind: "upload" }, [task("reader:0", "reader")]);
      const mq = fakeModel(clock), tq = clock.now();
      await drive(drain(q, clock, mq.gen, { lanes: lanes(2, "LQ"), team: { ...T, loginBackgroundCallsPerHour: 41 } }), clock);
      const rq = mq.of("reader:0")[0];
      check("DrainOptions.team paced at 41 (a preview's --pace 41): 40 calls in the login's hour hold nothing, the reader starts at once",
        !!rq && rq.start - tq < 5_000 && (await rows(q)).get("reader:0")?.status === "done", rq && (rq.start - tq) / MIN);
    }

    // §4 a parked call, a stale slot
    console.log("§4 a call that hangs holds only its lane; a stale slot claim avoids its login");
    {
      // D4: the first call of build:park never answers (an agy session parked by the server). The
      // executor's backstop gives it up at its deadline + slack; meanwhile the other slot runs the rest.
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      const rest = ["a", "b", "c", "d"].map((k) => `build:${k}`);
      await createRun({ userId: u, kind: "upload" }, [task("build:park", "builder", { priority: 10 }), ...rest.map((k) => task(k, "builder"))]);
      const m = fakeModel(clock, (c, n) => (c.key === "build:park" && n === 1 ? 60 * MIN : 30_000));
      await drive(drain(u, clock, m.gen, { lanes: lanes(3, "L1") }), clock);
      const t = await rows(u);
      const [hung, retry] = m.of("build:park");
      const freed = roleDeadlineMs("builder") + T.taskLeaseSlackMs;
      check("the other slot ran every other builder while the call hung (two at once at the start)",
        hung?.start === t0 && rest.every((k) => t.get(k)?.status === "done" && m.of(k)[0].end > 0 && m.of(k)[0].end <= t0 + 3 * MIN) && overlapping(m.of(rest[0])[0], m.calls) === 2, rest.map((k) => (m.of(k)[0]?.end - t0) / MIN));
      check("…its lane is freed by the backstop at deadline + slack (22 min for a builder); the retry avoids the login",
        !!retry && retry.start - t0 >= freed && retry.start - t0 < freed + 5_000 && retry.avoid === "L1" && retry.login === "L1" && t.get("build:park")?.status === "done" && t.get("build:park")?.attempts === 2,
        retry && [(retry.start - t0) / MIN, retry.avoid, t.get("build:park")?.attempts]);

      // A dead slice left a claim on slot 2 of L1: recovery reads the login out of the slot id.
      const s = await mkUser();
      const sc = new ManualClock(Date.now());
      const s0 = sc.now();
      await acquireDrainer(s, { holder: "dead", origin: null, clock: sc });
      await createRun({ userId: s, kind: "upload" }, [task("build:stale", "builder")]);
      const row = (await rows(s)).get("build:stale")!;
      await claimTask(row.id, { drainerId: "dead", laneId: "abo:L1:2", model: "gemini-cli-flash-latest", now: new Date(s0), deadlineMs: MIN });
      sc.t = s0 + 4 * MIN;
      const ms = fakeModel(sc);
      const kicked = await drive(startDrainIfIdle(s, "tick", null, { clock: sc, generate: ms.gen, drain: { ...base, lanes: lanes(2, "L1", "L2") }, rekick: async () => false }), sc);
      const st = (await rows(s)).get("build:stale");
      const call = ms.of("build:stale")[0];
      check("a stale claim on abo:L1:2 is requeued avoiding L1 and runs on L2",
        kicked !== null && st?.status === "done" && st.avoidLoginId === "L1" && call?.avoid === "L1" && call.login === "L2" && laneLoginId(st.laneId) === "L2", [st?.avoidLoginId, call?.login, st?.laneId]);
    }

    // §5 [P9h2, K8] a quota failure that names its reset; agy's credit overage
    console.log("§5 [P9h2, K8] a quota failure that names its reset; agy's credit overage");
    {
      /** `m`'s calls, each failing after it ran with `fail`'s message (null: served). */
      const failing = (m: ReturnType<typeof fakeModel>, fail: (key: string, n: number) => string | null): TeamGenerate => async (call) => {
        const key = /KEY=(\S+)/.exec(call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n"))?.[1] ?? "";
        const served = await m.gen(call);
        const message = fail(key, m.of(key).length);
        if (message) throw new Error(message);
        return served;
      };
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      const RESET = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 2h3m18s.";
      await createRun({ userId: u, kind: "upload" }, [task("reader:0", "reader"), task("build:0", "builder")]);
      const m = fakeModel(clock);
      const gen = failing(m, (key, n) => (n === 1 && key === "reader:0" ? RESET : null));
      const slice = drain(u, clock, gen, { lanes: lanes(1, "L1") });
      await until(clock, () => clock.now() >= t0 + MIN);
      const pause = (await prisma.conceptDrainer.findUnique({ where: { userId: u } }))?.quotaPauseUntil?.getTime() ?? 0;
      const mid = await rows(u);
      await drive(slice, clock);
      const both = ["reader:0", "build:0"], r0 = mid.get("reader:0");
      const reset = m.of("reader:0")[0].end + (2 * 3600 + 3 * 60 + 18) * 1000 + 2 * MIN;
      check("a quota failure naming its reset parks the task until the reset + 2 min, the attempt refunded",
        r0?.status === "parked" && r0.parkReason === "quota" && r0.notBefore?.getTime() === reset && r0.attempts === 0, [r0?.status, ((r0?.notBefore?.getTime() ?? 0) - reset) / MIN]);
      check("…[P9h3, R5] and pauses background work until the same reset at once: build:0 makes no call into it",
        pause === reset && mid.get("build:0")?.status === "queued" && m.of("build:0").length === 0, [(pause - reset) / MIN, mid.get("build:0")?.status]);
      clock.t = reset;
      await drive(drain(u, clock, gen, { lanes: lanes(1, "L1") }), clock);
      const after = await rows(u);
      check("…both run once the reset has passed", both.every((k) => after.get(k)?.status === "done") && m.of("reader:0")[1]?.start >= reset && m.of("build:0")[0]?.start >= reset, both.map((k) => after.get(k)?.status));

      const c = await mkUser();
      await grades(c, "c", ["c"]);
      const mc = fakeModel(clock);
      await drive(drain(c, clock, failing(mc, () => "Antigravity CLI error: Your AI credits balance is too low to continue."), { lanes: lanes(1, "L1") }), clock);
      const g = (await rows(c)).get("gr:c");
      const calls = mc.of("gr:c");
      check("agy's credit overage parks on the quota ladder (+15, then +60 min), its attempts refunded, never failed",
        g?.status === "parked" && g.parkReason === "quota" && g.attempts === 0 && calls.length === 2 && calls[1].start - calls[0].end >= 15 * MIN && g.notBefore?.getTime() === calls[1].end + 60 * MIN,
        [g?.status, g?.parkReason, g?.attempts, calls.length]);
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamdrain width check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain width checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
