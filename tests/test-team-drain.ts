// @suite teamdrain
/**
 * The Konzept-Lernen team drainer (docs/concepts-team.md › "Drainer") — run with `npm run test:teamdrain`.
 *
 * Offline, DB-backed like tests/test-concept-store.ts: a throwaway SQLite (`prisma db push`), no
 * dotenv, no Turso, no model call. Synthetic roles are registered by the suite (P2 builds no real
 * role); a fake generate answers on a MANUAL clock (D42), advanced only once every database call
 * has returned, so nothing waits on wall-clock time. Pins book §9.4 (one drainer, takeover, fence,
 * handshake, per-login seriality, interactive first, launch rule + re-kick base order, format
 * retry, `:r1`, quota ladder, timeout avoidLoginId, micro coalescing, onServed), orchestrator note
 * 5 (the sitting rule's two exceptions) and the rest of the team domain's P2 code. [P9i2] §1: he
 * is away, both logins take background (O2); §4's linger: he sits, L2 benched, the live L1 refuses
 * the reader — K-U4's single-lane rule; lane 0's rule refused it before K3 too, so K3's own pins are
 * tests/test-team-drain-p9i2.ts (1), (4) and (6). Test content is statistics only (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 a synthetic DAG through two Abo lanes · §2 one drainer per user, lane refresh
//   §3 takeover, stale recovery, fence · §4 exit handshake, linger · §5 launch rule, hand-over, self re-kick
//   §6 format reminder, parse misses, :r1 · §7 quota ladder and pause, timeouts · §8 micro coalescing
//   §9 sitting exceptions, polite yield, pacing · §10 not built, cap, reducer retries, refund, stop
//   §11 kicks, teamUsers, lanes, models, fake, lease · §12 recovered failures, long calls, the gate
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-drain-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    // The knob gone: lanesFor's default width is 1 here, as before P9i (widths: tests/test-team-drain-width.ts).
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN"]) env(k);
    // The app's client, counted: src/lib/db.ts reuses a client parked on globalThis.
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const counted = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
    });
    (globalThis as { prisma?: unknown }).prisma = counted;
    const { prisma } = await import("../src/lib/db");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { ROLE_STATIC, TEAM_ROLES, CODE_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { TEAM_TASK_ERRORS, classifyFailure, roleDeadlineMs: roleDeadline } = await import("../src/lib/concepts/concept-team-policy");
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const { claimTask } = await import("../src/lib/concepts/concept-team-queue");
    const { GRADE_REFUND_ACTION } = await import("../src/lib/concepts/concept-sweeps");
    const { runDrainSlice, lanesFor, teamLanes, handshakeStep } = await import("../src/lib/team/team-drain");
    const { startDrainIfIdle, kickIfStale, kickOrigin, rekickBase, selfRekick, teamUsers } = await import("../src/lib/team/team-kick");
    const { DrainerFencedError, acquireDrainer, heartbeat, releaseDrainer, noteActivity, noteKick } = await import("../src/lib/team/team-lease");
    const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
    const { TEAM_ROLE_MODULES, isNotBuilt, notBuiltModule } = await import("../src/lib/team/team-registry");
    const { teamModelFor, teamModelConfig, forgetTeamModelConfig, TEAM_ALL_FLASH, TEAM_PRO_ROLES, TEAM_ABO_FLASH_FLOOR: FLOOR } = await import("../src/lib/team/team-models");
    const { scriptedGenerate, fakeGenerateFromEnv } = await import("../src/lib/team/team-fake");
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    type TaskRecord = import("../src/lib/concepts/concept-team-types").TaskRecord;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;
    type Module = import("../src/lib/concepts/concept-team-types").TeamRoleModule<unknown, unknown>;
    type TeamRole = import("../src/lib/concepts/concept-team-contract").TeamRole;
    type DrainOptions = import("../src/lib/team/team-drain").DrainOptions;

    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    let users = 0;
    const mkUser = async () => (await prisma.user.create({ data: { email: `team${++users}@example.test` } })).id;
    const task = (key: string, role: NewTask["role"], o: Partial<NewTask> = {}): NewTask =>
      ({ key, role, priorityClass: role.startsWith("grader") ? 0 : 2, input: {}, ...o });
    const rows = async (userId: string) => new Map((await prisma.conceptTask.findMany({ where: { userId } })).map((t) => [t.key, t]));
    /** An answer (and its item) submitted at `at`, with `images` sketches. */
    const mkAttempt = async (userId: string, at: number, images = 0) => {
      const item = await prisma.conceptItem.create({ data: { userId, semester: 1, subjectMain: "Statistik", family: "deep", lane: "depth", text: "Was misst die Varianz?", secret: "{}", dedupeKey: `d:${at}:${Math.random()}` } });
      const sketches = images ? JSON.stringify(Array.from({ length: images }, (_, i) => ({ label: `Skizze ${i}`, image: "aGk=" }))) : null;
      return (await prisma.conceptAttempt.create({ data: { userId, itemId: item.id, clientAttemptId: item.id, studyDay: 1, submittedAt: new Date(at), sketches } })).id;
    };

    /* synthetic roles: a request that names the task and its answers, replies of `OK <token>` lines */
    const tokens = (raw: string) => [...raw.matchAll(/^OK (\S+)/gm)].map((m) => m[1]);
    const attemptOf = (t: TaskRecord) => String((t.input as { attemptId?: string }).attemptId);
    const synth = (role: TeamRole, o: { follow?: (t: TaskRecord) => NewTask[]; narrow?: boolean; split?: boolean; throwReduce?: boolean } = {}): Module => ({
      role,
      async compose(ctx, t) {
        const members = [t, ...(ctx.coalesced ?? [])].map((m) => attemptOf(m as TaskRecord));
        const text = [`KEY=${t.key}`, `ATT=${members.join(",")}`, ctx.formatReminder ? "REMIND" : "", ctx.onlyKeys ? `ONLY=${ctx.onlyKeys.join(",")}` : ""].join("\n");
        // The call-local key map (ComposedCall.keyMap): saved on the task for its reducer.
        return { request: { contents: [{ role: "user", parts: [{ text }] }], config: { systemInstruction: `synthetic ${role}` } }, promptHash: `h-${t.key}`, keyMap: { T1: t.id } };
      },
      parse(raw, t) {
        const got = tokens(raw);
        const want = (t.input as { expect?: string[] }).expect ?? [];
        return { ok: got.length > 0, value: got, missingKeys: want.filter((w) => !got.includes(w)), truncated: false, warnings: [] };
      },
      ...(o.narrow ? { narrow: (t: TaskRecord) => ({ key: "ignored", role, priorityClass: t.priorityClass, input: { ...t.input } }) } : {}),
      ...(o.split ? { splitCoalesced: (got: unknown, lead: TaskRecord, sibs: TaskRecord[]) => new Map([lead, ...sibs].filter((m) => (got as string[]).includes(attemptOf(m))).map((m) => [m.id, [attemptOf(m)]] as [string, unknown])) } : {}),
      async reduce(_ctx, t) {
        if (o.throwReduce) throw new Error("reducer broke");
        return { status: "done", followUps: o.follow?.(t as TaskRecord) ?? [], warnings: [] };
      },
    });
    const reg = (o: Partial<Registry>): Registry => ({ ...TEAM_ROLE_MODULES, ...o } as Registry);
    const REG = reg({ reader: synth("reader"), builder: synth("builder"), verifier: synth("verifier"), grader_deep: synth("grader_deep"), grader_micro: synth("grader_micro", { split: true }) });

    /* the fake model: sleeps on the clock, records who served what and when */
    type Call = { role: string; key: string; att: string[]; login: string | null; avoid: string | null; start: number; end: number; remind: boolean; only: string | null; floor?: string | null; spawned?: boolean; refused?: string };
    /** `gate`: ms queued at the login's agy gate first — the dispatcher checks as a call acquires it. */
    const fakeModel = (clock: ManualClock, answer: (c: Call, n: number) => string | Error, o: { ms?: Record<string, number> | ((c: Call, n: number) => number); checkAfter?: boolean; spend?: number; gate?: (c: Call, n: number) => number } = {}) => {
      const calls: Call[] = [];
      const active = new Map<string, number>();
      const max = { login: 0, all: 0 };
      let all = 0;
      const gen: TeamGenerate = async (call) => {
        const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        const c: Call = {
          role: ROLE_OF.get(call.stepLabel) ?? "?", key: /KEY=(\S+)/.exec(text)?.[1] ?? "", att: (/ATT=(\S*)/.exec(text)?.[1] ?? "").split(",").filter(Boolean),
          login: call.loginId, avoid: call.avoidLoginId, start: clock.now(), end: -1, remind: text.includes("REMIND"), only: /ONLY=(\S+)/.exec(text)?.[1] ?? null, floor: call.flashFloor,
        };
        calls.push(c);
        const n = calls.filter((x) => x.key === c.key).length;
        const login = call.loginId ?? "api";
        active.set(login, (active.get(login) ?? 0) + 1);
        max.login = Math.max(max.login, active.get(login) ?? 0);
        max.all = Math.max(max.all, ++all);
        try {
          if (o.gate) {
            await clock.sleep(o.gate(c, n));
            try { await call.throwIfCancelled(); } catch (e) { c.refused = (e as Error).name; throw e; }
            c.spawned = true;
          } else if (!o.checkAfter) await call.throwIfCancelled();
          await clock.sleep(typeof o.ms === "function" ? o.ms(c, n) : o.ms?.[c.role] ?? 1000);
          if (o.checkAfter) await call.throwIfCancelled();
          const a = answer(c, n);
          if (a instanceof Error) throw a;
          if (o.spend) call.onSpend(o.spend);
          return { text: a, served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(call.loginId ? { login: call.loginId } : {}), inputTokens: 10, outputTokens: 5 } };
        } finally {
          c.end = clock.now();
          active.set(login, (active.get(login) ?? 1) - 1);
          all--;
        }
      };
      return { gen, calls, max, of: (key: string) => calls.filter((c) => c.key === key) };
    };
    const ok = () => "OK x";
    const cfg = async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} });
    const lanes = (...ids: string[]) => async () => lanesFor(ids.map((id) => ({ id, email: `${id}@example.test` })));
    const base: Omit<DrainOptions, "origin" | "onAcquired" | "rekick"> = { lanes: lanes("L1"), modelConfig: cfg, benched: () => false, registry: REG };
    const drain = (u: string, clock: ManualClock, gen: TeamGenerate, o: Partial<DrainOptions> = {}) => runDrainSlice(u, clock, gen, { ...base, ...o });
    const kick = (u: string, clock: ManualClock, gen: TeamGenerate, o: Partial<DrainOptions> = {}) =>
      startDrainIfIdle(u, "tick", null, { clock, generate: gen, drain: { ...base, ...o }, rekick: async () => false });
    const runOf = async (id: string) => prisma.conceptRun.findUniqueOrThrow({ where: { id } });
    const grades = (u: string, p: string, keys: string[], o: Partial<NewTask> = {}) =>
      createRun({ userId: u, kind: "grade", periodKey: `runde:${p}` }, keys.map((k) => task(`gr:${k}`, "grader_deep", o)));

    // §1 a synthetic DAG through two Abo lanes
    console.log("synthetic DAG through two Abo lanes");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const barrier: number[] = [];
      const R = reg({
        ...REG,
        reader: synth("reader", { follow: () => [task("build:a", "builder", { groupKey: "build" }), task("build:b", "builder", { groupKey: "build" }), task("c1", "barrier", { deps: ["group:build", "group:verify"] })] }),
        builder: synth("builder", { follow: (t) => [task(`verify:${t.key}`, "verifier", { groupKey: "verify" })] }),
        barrier: { role: "barrier", run: async (ctx) => { barrier.push(await prisma.conceptTask.count({ where: { runId: ctx.run.id, groupKey: { in: ["build", "verify"] }, status: { not: "done" } } })); return { status: "done", followUps: [], warnings: [] }; } },
      });
      const { run: up } = await createRun({ userId: u, kind: "upload", label: "Statistik" }, [task("reader:0", "reader", { priorityClass: 1, groupKey: "read" })]);
      const { run: gr } = await grades(u, "r1", ["a1", "a2", "a3"]);
      const m = fakeModel(clock, ok, { ms: { reader: 30_000, builder: 20_000, verifier: 5_000, grader_deep: 10_000 } });
      const res = await drive(drain(u, clock, m.gen, { lanes: lanes("L1", "L2"), registry: R, origin: "https://app.example.test" }), clock);
      const t = await rows(u);
      check("all nine tasks ran and are done", res.acquired && res.executed === 9 && t.size === 9 && [...t.values()].every((x) => x.status === "done"), res);
      check("both runs settle done", (await runOf(up.id)).status === "done" && (await runOf(gr.id)).status === "done");
      check("the barrier opened only after its groups were done", barrier.join() === "0", barrier);
      check("one call per login at a time, two logins side by side", m.max.login === 1 && m.max.all === 2, m.max);
      const bg = [...t.values()].filter((x) => x.priorityClass > 0 && x.role !== "barrier");
      check("[P9i2, O2] he is away: background runs on both logins (abo:L1 takes at least one), one call per login at a time",
        bg.some((x) => x.laneId === "abo:L1") && bg.some((x) => x.laneId === "abo:L2") && bg.every((x) => x.laneId === "abo:L1" || x.laneId === "abo:L2") && t.get("c1")?.laneId === "code" && m.max.login === 1, bg.map((x) => [x.key, x.laneId]));
      check("interactive first: every grade started before the reader", m.of("reader:0")[0].start >= Math.max(...m.calls.filter((c) => c.role === "grader_deep").map((c) => c.start)));
      check("served model, provider and login recorded per task", [...t.values()].filter((x) => x.role !== "barrier").every((x) => x.servedModel === x.model && x.provider === "abo" && x.loginEmail === x.laneId?.slice(4)));
      check("the composer's key map is saved on its task", [...t.values()].filter((x) => x.role !== "barrier").every((x) => x.keyMap === JSON.stringify({ T1: x.id })));
      // Override 2 (P9f): TEAM_ALL_FLASH puts the pro-tier reader and verifier on the team's flash; every call carries the floor.
      check("TEAM_ALL_FLASH: the reader and the verifier (pro tier) run the flash, every call under TEAM_ABO_FLASH_FLOOR", TEAM_ALL_FLASH && ROLE_STATIC.reader.tier === "pro"
        && ["reader:0", "verify:build:a"].every((k) => t.get(k)?.model === "gemini-cli-flash-latest") && FLOOR === "gemini-3.8-flash" && m.calls.every((c) => c.floor === FLOOR));
      check("the call cap counts every call", (await runOf(up.id)).callCount === 5 && (await runOf(gr.id)).callCount === 3);
      const d = await prisma.conceptDrainer.findUnique({ where: { userId: u } });
      check("the lease is released and keeps the kicking origin", d?.holder === null && d.baseUrl === "https://app.example.test" && d.slices === 1, d);
    }

    // §2 one drainer per user, lane refresh
    console.log("one drainer per user, lanes recomputed");
    {
      const [u, v] = [await mkUser(), await mkUser()];
      const clock = new ManualClock(Date.now());
      await grades(u, "x", ["1"]);
      await grades(v, "y", ["2"]);
      const m = fakeModel(clock, ok, { ms: { grader_deep: 60_000 } });
      const a = drain(u, clock, m.gen, { holder: "A" });
      await until(clock, () => m.calls.length === 1);
      const b = await drive(drain(u, clock, m.gen, { holder: "B" }), clock);
      check("a second holder is refused while the lease is live", !b.acquired);
      const k = await drive(startDrainIfIdle(u, "grade", null, { clock, generate: m.gen, drain: base }), clock);
      const d = await prisma.conceptDrainer.findUnique({ where: { userId: u } });
      check("a kick while live starts nothing and notes the kick", k === null && d?.kickReason === "grade" && !!d.kickedAt);
      const [ra, rv] = await Promise.all([drive(a, clock), drive(drain(v, clock, m.gen), clock)]);
      check("another user drains beside it", ra.executed === 1 && rv.acquired && rv.executed === 1);

      const w = await mkUser();
      const t0 = clock.now();
      await grades(w, "w", ["w1", "w2", "w3"]);
      let pool = ["L1"];
      const mw = fakeModel(clock, ok, { ms: { grader_deep: 4 * MIN } });
      const p = drain(w, clock, mw.gen, { lanes: async () => lanesFor(pool.map((id) => ({ id, email: `${id}@example.test` }))) });
      await until(clock, () => mw.calls.length === 1);
      pool = ["L1", "L2"];
      await drive(p, clock);
      const w3 = mw.of("gr:w3")[0];
      check("a login added mid-slice gets a lane at the 5-min refresh while L1 stays busy", w3?.login === "L2" && w3.start - t0 >= 5 * MIN && w3.start - t0 < 5 * MIN + 5_000, mw.calls.map((c) => [c.login, c.start - t0]));
    }

    // §3 takeover, stale recovery, fence
    console.log("takeover after 90 s, stale recovery, fence");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await acquireDrainer(u, { holder: "dead", origin: null, clock });
      await grades(u, "s", ["s1", "s2"]);
      const s1 = (await rows(u)).get("gr:s1")!;
      await claimTask(s1.id, { drainerId: "dead", laneId: "abo:L1", model: "gemini-cli-pro-latest", now: new Date(t0), deadlineMs: 5 * MIN });
      const m = fakeModel(clock, ok);
      clock.t = t0 + 30_000;
      check("30 s after the last beat the lease still holds", !(await drive(drain(u, clock, m.gen), clock)).acquired);
      clock.t = t0 + 91_000;
      const late = await drive(drain(u, clock, m.gen), clock);
      check("after 90 s a kick takes over", late.acquired && (await rows(u)).get("gr:s2")?.status === "done");
      check("a task whose lease still runs is left alone", (await rows(u)).get("gr:s1")?.status === "running");
      clock.t = t0 + 8 * MIN;
      const r = await drive(kick(u, clock, m.gen), clock);
      check("stale work alone starts a drain; the dead lane's login is avoided", r !== null && (await rows(u)).get("gr:s1")?.status === "done" && m.of("gr:s1")[0]?.avoid === "L1");

      const f = await mkUser();
      await grades(f, "f", ["f1", "f2"]);
      const fm = fakeModel(clock, ok, { ms: { grader_deep: 60_000 }, checkAfter: true });
      const p = drain(f, clock, fm.gen, { holder: "A" });
      await until(clock, () => fm.calls.length === 1);
      await prisma.conceptDrainer.update({ where: { userId: f }, data: { holder: "C" } });
      const res = await drive(p, clock);
      const fr = await rows(f);
      check("a lost beat fences the slice: nothing more is claimed", res.fenced && fm.calls.length === 1 && fr.get("gr:f2")?.status === "queued" && fr.get("gr:f2")?.attempts === 0);
      check("the fenced call goes back to the queue, attempt refunded", fr.get("gr:f1")?.status === "queued" && fr.get("gr:f1")?.attempts === 0);
      check("the other holder's lease is untouched", (await prisma.conceptDrainer.findUnique({ where: { userId: f } }))?.holder === "C");
      // Met at an agy gate, a fence must pass the llm layer untouched (no bench, no ladder, no
      // wrapping as a subscription failure that would classify as quota): it is a stop there.
      const fence = new DrainerFencedError();
      check("a fence is a PipelineCancelledError to the llm layer and still classifies as fenced", fence instanceof PipelineCancelledError && fence.name === "DrainerFencedError" && classifyFailure(fence) === "fenced");
    }

    // §4 exit handshake, linger
    console.log("exit handshake, linger");
    {
      const hs = (launchable: boolean, acceptable: boolean, kicked: boolean, timeLeft: boolean) => handshakeStep({ launchable, acceptable, kicked, timeLeft });
      check("continue while time is left and work or a late kick is there", hs(true, true, false, true) === "continue" && hs(false, false, true, true) === "continue");
      check("hand over when only the launch time holds it", hs(true, true, false, false) === "handover" && hs(false, true, false, true) === "handover");
      check("stop when nothing is open, even after a kick without time", hs(false, false, false, true) === "stop" && hs(false, false, true, false) === "stop");
      // [2026-11-30] A kick dated ahead of this clock (another server's clock, a walk database on the real clock) counts once.
      // Before, every handshake read it as late and continued: on sqlite a loop that never yielded, for the whole launch time.
      // The lanes count the rounds and throw past 10, so a regression fails here instead of hanging the suite.
      {
        const u = await mkUser();
        const clock = new ManualClock(Date.now());
        await grades(u, "ahead", ["1"]);
        await noteKick(u, "tap", new Date(clock.now() + 24 * 60 * MIN));
        let rounds = 0;
        const counted = async () => { if (++rounds > 10) throw new Error("handshake loop"); return lanes("L1")(); };
        const out = await drive(drain(u, clock, fakeModel(clock, ok).gen, { lanes: counted }), clock).then((r) => ({ r, e: null }), (e: unknown) => ({ r: null, e }));
        check("a kick dated ahead of the clock continues the slice once, then it stops", !out.e && out.r?.executed === 1 && rounds === 2, { rounds, e: String(out.e ?? "") });
      }
      // [P9i2] He sits (a fresh answer) and L2 is benched: the live login L1 refuses the reader (K-U4's single-lane rule;
      // lane 0's rule before K3 alike, so no K3 pin); the slice lingers, and a grade enqueued meanwhile (with his next
      // answer) runs on L1 without a second slice (every role on one flash: P9f).
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await mkAttempt(u, t0);
      await noteActivity(u, new Date(t0));
      await createRun({ userId: u, kind: "upload" }, [task("reader:0", "reader")]);
      let bench = true;
      const m = fakeModel(clock, ok);
      const p = drain(u, clock, m.gen, { lanes: lanes("L1", "L2"), benched: (id) => bench && id === "L2" });
      await until(clock, () => clock.now() >= t0 + 3 * MIN);
      await mkAttempt(u, clock.now());
      await grades(u, "late", ["late"]);
      await until(clock, () => m.of("gr:late")[0]?.end > 0);
      bench = false;
      const res = await drive(p, clock);
      const t = await rows(u);
      check("work enqueued while the slice lingers runs in the same slice", res.slices === 1 && t.get("gr:late")?.laneId === "abo:L1" && m.of("gr:late")[0].start - t0 < 3 * MIN + 5_000);
      check("…the lone L1 never took the reader; it runs on abo:L2 once the bench ends", t.get("reader:0")?.status === "done" && t.get("reader:0")?.laneId === "abo:L2" && m.of("reader:0").length === 1 && m.of("reader:0")[0].start > m.of("gr:late")[0].end);
    }

    // §5 launch rule, hand-over, self re-kick
    console.log("launch rule, hand-over, self re-kick");
    {
      const short = { ...CONCEPT_POLICY.team, sliceLaunchMs: 10 * MIN, sliceHardMs: 20 * MIN };
      const setup = async () => {
        const u = await mkUser();
        await grades(u, "l", ["g1", "g2"]);
        await createRun({ userId: u, kind: "upload" }, [task("reader:0", "reader", { priorityClass: 1 })]);
        return u;
      };
      const clock = new ManualClock(Date.now());
      const [u, v] = [await setup(), await setup()];
      const m = fakeModel(clock, ok, { ms: { grader_deep: 4 * MIN, reader: MIN } });
      const handed: (string | null)[] = [];
      const res = await drive(drain(u, clock, m.gen, { team: short, origin: "https://a.example.test", rekick: async (_u, b) => { handed.push(b); return true; } }), clock);
      check("at minute 8 a 13.5-min reader would overrun the 20-min slice: handed over, not launched", res.handedOver && m.calls.length === 2 && (await rows(u)).get("reader:0")?.status === "queued", res);
      check("the hand-over gets the stored origin", handed.join() === "https://a.example.test");
      const mv = fakeModel(clock, ok, { ms: { grader_deep: 4 * MIN, reader: MIN } });
      const rv = await drive(drain(v, clock, mv.gen, { team: short, rekick: async () => false }), clock);
      check("no request took it: a fresh slice in this process runs it", rv.slices === 2 && !rv.handedOver && (await rows(v)).get("reader:0")?.status === "done" && (await prisma.conceptDrainer.findUnique({ where: { userId: v } }))?.slices === 2, rv);

      env("CONCEPT_TEAM_BASE_URL", "https://base.example.test/");
      env("NEXTAUTH_URL", "https://auth.example.test");
      const b1 = rekickBase("https://stored.example.test");
      env("CONCEPT_TEAM_BASE_URL", " ");
      const b2 = [rekickBase("https://stored.example.test"), rekickBase(null)];
      env("NEXTAUTH_URL");
      check("base order: CONCEPT_TEAM_BASE_URL, the stored origin, NEXTAUTH_URL (blank = unset)", b1 === "https://base.example.test" && b2.join() === "https://stored.example.test,https://auth.example.test" && rekickBase(null) === null);
      const sent: { url: string; init: RequestInit }[] = [];
      const fetch202 = (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response(null, { status: 202 }); }) as unknown as typeof fetch;
      const noSecret = await selfRekick("u1", "https://s.example.test", fetch202);
      env("CONCEPT_TEAM_SECRET", "s3cret");
      const yes = await selfRekick("u1", "https://s.example.test", fetch202);
      const h = new Headers(sent[0]?.init.headers);
      check("the re-kick posts continue with the Bearer secret; no secret, no re-kick", !noSecret && yes && sent.length === 1 && sent[0].url === "https://s.example.test/api/concepts/team/drain" && h.get("authorization") === "Bearer s3cret" && sent[0].init.body === JSON.stringify({ phase: "continue", userId: "u1" }));
      const refused = await selfRekick("u1", "https://s.example.test", (async () => new Response(null, { status: 401 })) as unknown as typeof fetch);
      const thrown = await selfRekick("u1", "https://s.example.test", (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch);
      env("CONCEPT_TEAM_SECRET");
      check("a refused or failed re-kick continues in-process", !refused && !thrown);
      const origin = (hd: Record<string, string>) => kickOrigin(new Headers(hd));
      check("kick origin: the Host reached, never X-Forwarded-Host", origin({ host: "app.example.test", "x-forwarded-host": "evil.example.test" }) === "https://app.example.test" && origin({ host: "localhost:3002" }) === "http://localhost:3002" && origin({ host: "a b" }) === null);
    }

    // §6 format reminder, parse misses, :r1
    console.log("format reminder, parse misses, :r1");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const { run } = await createRun({ userId: u, kind: "upload" }, [task("reader:0", "reader"), task("build:x", "builder"), task("verify:v", "verifier", { input: { expect: ["a", "b"] } })]);
      const m = fakeModel(clock, (c) => (c.key === "reader:0" ? (c.remind ? "OK r" : "Hier fehlt jeder Block.") : c.key === "build:x" ? "immer noch nichts" : "OK a"));
      await drive(drain(u, clock, m.gen, { registry: reg({ ...REG, verifier: synth("verifier", { narrow: true }) }) }), clock);
      const t = await rows(u);
      const r = m.of("reader:0");
      check("a total miss gets ONE reminder call, not an attempt", r.length === 2 && !r[0].remind && r[1].remind && t.get("reader:0")?.status === "done" && t.get("reader:0")?.attempts === 1 && t.get("reader:0")?.calls === 2);
      const b = m.of("build:x");
      check("misses after the reminder retry after 60 s, then 300 s, then fail unreadable", b.length === 6 && b[2].start - b[1].end >= 60_000 && b[4].start - b[3].end >= 300_000 && t.get("build:x")?.status === "failed" && t.get("build:x")?.error === TEAM_TASK_ERRORS.parse, b.map((c) => c.start - b[0].start));
      check("a partial parse: one :r1 with only the missing keys, never :r2", m.of("verify:v:r1")[0]?.only === "b" && t.get("verify:v:r1")?.status === "done" && !t.has("verify:v:r1:r1") && t.size === 4);
      check("every call counts against the cap", (await runOf(run.id)).callCount === 10);
    }

    // §7 quota ladder and pause, timeouts
    console.log("quota ladder and pause, timeouts");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      await grades(u, "q", ["q"]);
      const m = fakeModel(clock, () => new Error("Resource has been exhausted (429)"));
      await drive(drain(u, clock, m.gen), clock);
      const q = (await rows(u)).get("gr:q")!;
      const c = m.of("gr:q");
      check("quota parks +15 min, then +60 min, attempts refunded", c.length === 2 && c[1].start - c[0].end >= 15 * MIN && q.status === "parked" && q.parkReason === "quota" && q.parkCount === 2 && q.attempts === 0 && q.notBefore?.getTime() === c[1].end + 60 * MIN);
      clock.t = q.notBefore!.getTime();
      await drive(drain(u, clock, m.gen), clock);
      const q3 = (await rows(u)).get("gr:q")!;
      check("[P9h3, R5] the third park re-probes 30 min on, not the night", q3.parkCount === 3 && q3.notBefore?.getTime() === m.of("gr:q")[2].end + 30 * MIN);

      const p = await mkUser();
      const t0 = clock.now();
      await createRun({ userId: p, kind: "upload" }, [task("reader:0", "reader"), task("build:0", "builder")]);
      const mp = fakeModel(clock, (c, n) => (n === 1 && /^(reader|build):0$/.test(c.key) ? new Error("RESOURCE_EXHAUSTED: quota") : "OK x"));
      const slice = drain(p, clock, mp.gen);
      await until(clock, () => clock.now() >= t0 + MIN);
      const pause = (await prisma.conceptDrainer.findUnique({ where: { userId: p } }))?.quotaPauseUntil?.getTime() ?? 0;
      await createRun({ userId: p, kind: "upload", jobId: null, label: "spät" }, [task("verify:late", "verifier")]);
      await grades(p, "p", ["p1"]);
      await until(clock, () => mp.of("gr:p1")[0]?.end > 0);
      const mid = await rows(p);
      await drive(slice, clock);
      check("two quota parks within 10 min pause background work until the second park's end", pause === mp.of("build:0")[0].end + 15 * MIN, pause);
      check("…interactive still runs while background waits", mid.get("gr:p1")?.status === "done" && mid.get("verify:late")?.status === "queued");
      check("…and background resumes after the pause", mp.of("verify:late")[0]?.start >= pause && (await rows(p)).get("reader:0")?.status === "done");

      const o = await mkUser();
      await grades(o, "o", ["o"]);
      const mo = fakeModel(clock, () => new Error("gemini-cli: agy timed out after 6 min"), { ms: (_c, n) => (n === 1 ? 20 * MIN : 1000) });
      await drive(drain(o, clock, mo.gen, { lanes: lanes("L1", "L2") }), clock);
      const oc = mo.of("gr:o");
      const ot = (await rows(o)).get("gr:o");
      check("a hung call hits the executor's deadline; each timeout retries at once on the other login", oc.map((x) => `${x.login}<${x.avoid}`).join() === "L1<null,L2<L1,L1<L2" && oc[1].start - oc[0].start < 12 * MIN, oc.map((x) => [x.login, x.avoid, x.start - oc[0].start]));
      check("…and fails with its own reason after the last attempt", ot?.status === "failed" && ot.error === TEAM_TASK_ERRORS.timeout);
    }

    // §8 micro coalescing
    console.log("micro coalescing");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const atts: string[] = [];
      for (let i = 0; i < 10; i++) atts.push(await mkAttempt(u, clock.now() - MIN, i < 4 ? 6 : 0));
      const { run } = await createRun({ userId: u, kind: "grade", periodKey: "runde:m" }, atts.map((a) => task(`gr:${a}`, "grader_micro", { input: { attemptId: a } })));
      let first = true;
      const m = fakeModel(clock, (c) => { const skip = first; first = false; return c.att.filter((a) => !(skip && a === atts[2])).map((a) => `OK ${a}`).join("\n"); });
      await drive(drain(u, clock, m.gen), clock);
      const t = await rows(u);
      const lead = (a: string) => t.get(`gr:${a}`)!;
      check("one call serves ≤ 8 answers within 20 images (the 4th 6-image answer waits)", m.calls.length === 2 && m.calls[0].att.length === 8 && !m.calls[0].att.includes(atts[3]), m.calls.map((c) => c.att.length));
      check("a missing block is requeued alone and leads the next call", m.calls[1].att.join() === [atts[2], atts[3], atts[9]].join() && lead(atts[9]).leadTaskId === lead(atts[2]).id);
      check("every answer done; siblings tagged with their lead; the cap counted once per call", [...t.values()].every((x) => x.status === "done") && lead(atts[1]).leadTaskId === lead(atts[0]).id && lead(atts[1]).calls === 0 && lead(atts[0]).calls === 1 && (await runOf(run.id)).callCount === 2);

      // A slice died after saving one coalesced reply: each member reduces its own share, a
      // member without a block gets a fresh call.
      const v = await mkUser();
      await createRun({ userId: v, kind: "grade", periodKey: "runde:r" }, ["p1", "p2", "p3"].map((a) => task(`gr:${a}`, "grader_micro", { input: { attemptId: a } })));
      const vt = await rows(v);
      const leadId = vt.get("gr:p1")!.id;
      await prisma.conceptTask.updateMany({ where: { userId: v }, data: { status: "reducing", output: "OK p1\nOK p2", attempts: 1, drainerId: "dead", leaseUntil: new Date(clock.now() - MIN) } });
      await prisma.conceptTask.updateMany({ where: { userId: v, key: { not: "gr:p1" } }, data: { leadTaskId: leadId } });
      const mv = fakeModel(clock, (c) => c.att.map((a) => `OK ${a}`).join("\n"));
      await drive(kick(v, clock, mv.gen), clock);
      const after = await rows(v);
      check("a recovered coalesced reply is split per answer, no call", after.get("gr:p1")?.parsed === '["p1"]' && after.get("gr:p2")?.parsed === '["p2"]' && after.get("gr:p2")?.status === "done");
      check("…the answer without a block is called again on its own", mv.calls.length === 1 && mv.calls[0].att.join() === "p3" && after.get("gr:p3")?.status === "done");
    }

    // §9 sitting exceptions, polite yield, pacing
    console.log("sitting exceptions, polite yield, pacing");
    {
      const clock = new ManualClock(Date.now());
      const sitting = async (readerWaitedMs: number) => {
        const u = await mkUser();
        const t0 = clock.now();
        await mkAttempt(u, t0 - MIN);
        await noteActivity(u, new Date(t0));
        await createRun({ userId: u, kind: "upload" }, [task("reader:0", "reader", { priorityClass: 1 })]);
        await prisma.conceptTask.updateMany({ where: { userId: u }, data: { updatedAt: new Date(t0 - readerWaitedMs) } });
        const m = fakeModel(clock, ok);
        await drive(drain(u, clock, m.gen), clock);
        return m.of("reader:0")[0].start - t0;
      };
      const a = await sitting(0);
      check("sitting, last answer 1 min ago: the reader starts once it is > 3 min old (a)", a > 2 * MIN && a < 2 * MIN + 15_000, a);
      const b = await sitting(19 * MIN);
      check("…a background task waiting 19 min starts as it passes 20 min (b)", b > MIN && b < MIN + 15_000, b);

      const y = await mkUser();
      const t0 = clock.now();
      const job = await prisma.backgroundJob.create({ data: { userId: y, type: "quiz_generation", status: "processing", subjectMain: "Statistik", updatedAt: new Date(t0) } });
      await createRun({ userId: y, kind: "upload" }, [task("reader:0", "reader")]);
      await grades(y, "y", ["y1"]);
      const my = fakeModel(clock, ok);
      const py = drain(y, clock, my.gen);
      await until(clock, () => clock.now() >= t0 + 3 * MIN);
      await prisma.backgroundJob.update({ where: { id: job.id }, data: { status: "done" } });
      await drive(py, clock);
      const yr = my.of("reader:0")[0]?.start - t0;
      check("polite yield: a live v1 job holds background, not grading", my.of("gr:y1")[0]?.start - t0 < 5_000 && yr >= 3 * MIN && yr < 3 * MIN + 20_000, yr);

      const [p, other] = [await mkUser(), await mkUser()];
      const t1 = clock.now();
      const { run: busy } = await createRun({ userId: other, kind: "night", periodKey: "night:x" }, [task("x", "builder")]);
      await prisma.conceptTask.updateMany({ where: { runId: busy.id }, data: { laneId: "abo:LP", calls: 40, startedAt: new Date(t1 - 10 * MIN), status: "done" } });
      await createRun({ userId: p, kind: "upload" }, [task("reader:0", "reader")]);
      await grades(p, "pc", ["pc"]);
      const mp = fakeModel(clock, ok);
      await drive(drain(p, clock, mp.gen, { lanes: lanes("LP") }), clock);
      const held = (await rows(p)).get("reader:0")?.status;
      clock.t = t1 + 51 * MIN;
      await drive(drain(p, clock, mp.gen, { lanes: lanes("LP") }), clock);
      check("pacing: 40 background calls on this login in the last hour hold background (any account)", held === "queued" && mp.of("gr:pc").length === 1);
      check("…until the hour has passed", (await rows(p)).get("reader:0")?.status === "done");
    }

    // §10 not built, cap, reducer retries, refund, stop
    console.log("not-built roles, cap, reducer retries, refund, stop");
    {
      const clock = new ManualClock(Date.now());
      const u = await mkUser();
      const { run } = await createRun({ userId: u, kind: "week", periodKey: "week:2026-W45" }, [task("plan_week", "plan_week"), task("int:m1", "author_integration", { priorityClass: 3 })]);
      const m = fakeModel(clock, ok);
      // Every role is built since P15: the real registry with its week roles stood in, so the executor's
      // „noch nicht gebaut“ path stays pinned (before any call or cap bump).
      const standIns = { plan_week: notBuiltModule("plan_week"), author_integration: notBuiltModule("author_integration") };
      await drive(drain(u, clock, m.gen, { registry: { ...TEAM_ROLE_MODULES, ...standIns } }), clock);
      const t = await rows(u);
      check("a not-built role fails at once, without a call or a cap bump", m.calls.length === 0 && [...t.values()].every((x) => x.status === "failed" && x.error === TEAM_TASK_ERRORS.notBuilt) && (await runOf(run.id)).callCount === 0 && (await runOf(run.id)).status === "degraded");
      const keys = Object.keys(TEAM_ROLE_MODULES).sort();
      // Each phase swapped its roles' stand-ins for the real modules (P6 … P14); P15 built the last three (the reviser,
      // the integration author, plan_week), so no entry is a stand-in any more.
      check("the registry: every role, nothing else, every one built (P15)", keys.join() === [...TEAM_ROLES, ...CODE_ROLES].sort().join()
        && keys.every((k) => !isNotBuilt(TEAM_ROLE_MODULES[k as keyof Registry])) && Object.values(standIns).every(isNotBuilt));

      const c = await mkUser();
      const { run: capped } = await createRun({ userId: c, kind: "grade", periodKey: "runde:c", callCap: 1 }, [task("gr:c1", "grader_deep"), task("gr:c2", "grader_deep")]);
      await drive(drain(c, clock, fakeModel(clock, ok).gen), clock);
      const ct = await rows(c);
      check("the call cap: the second call is refused, the run degrades", ct.get("gr:c1")?.status === "done" && ct.get("gr:c2")?.error === TEAM_TASK_ERRORS.cap && (await runOf(capped.id)).status === "degraded");

      const r = await mkUser();
      await createRun({ userId: r, kind: "upload" }, [task("build:r", "builder")]);
      const mr = fakeModel(clock, ok);
      const R = reg({ ...REG, builder: synth("builder", { throwReduce: true }) });
      const tries: string[] = [];
      for (let i = 0; i < 3; i++) {
        await drive(kick(r, clock, mr.gen, { registry: R }), clock);
        const row = (await rows(r)).get("build:r")!;
        tries.push(`${row.status}:${row.reduceTries}`);
      }
      const last = (await rows(r)).get("build:r")!;
      check("a throwing reducer is retried by the next slice, then fails with its reply kept", tries.join() === "reducing:1,reducing:2,failed:3" && mr.calls.length === 1 && last.output === "OK x" && last.error?.startsWith(TEAM_TASK_ERRORS.reduce) === true, tries);

      const g = await mkUser();
      await grades(g, "g", ["g"]);
      const before = (await prisma.user.findUniqueOrThrow({ where: { id: g } })).tokenBalance;
      await drive(drain(g, clock, fakeModel(clock, () => "kein Block", { spend: 5 }).gen), clock);
      const gt = (await rows(g)).get("gr:g");
      const log = await prisma.tokenUsageLog.findFirst({ where: { userId: g, action: GRADE_REFUND_ACTION } });
      check("a failed grader refunds what its six calls spent", gt?.status === "failed" && gt.credits === 0 && log?.creditsDeducted === -30 && (await prisma.user.findUniqueOrThrow({ where: { id: g } })).tokenBalance === before + 30);

      const s = await mkUser();
      const job = await prisma.backgroundJob.create({ data: { userId: s, type: "concept_team_upload", status: "processing", subjectMain: "Statistik", cancelRequested: true } });
      const { run: stopped } = await createRun({ userId: s, kind: "upload", jobId: job.id }, [task("reader:0", "reader"), task("build:0", "builder", { deps: ["reader:0"] })]);
      await drive(drain(s, clock, fakeModel(clock, ok).gen), clock);
      const st = await rows(s);
      check("the tray's stop cancels the running call and the whole run", st.get("reader:0")?.status === "cancelled" && st.get("build:0")?.status === "cancelled" && (await runOf(stopped.id)).status === "cancelled" && (await prisma.backgroundJob.findUnique({ where: { id: job.id } }))?.status === "cancelled");
    }

    // §11 kicks, teamUsers, lanes, models, fake, lease
    console.log("kicks, teamUsers, lanes, models, fake, lease");
    {
      const clock = new ManualClock(Date.now());
      const u = await mkUser();
      let told: boolean | null = null;
      const none = await startDrainIfIdle(u, "deck", null, { clock, generate: fakeModel(clock, ok).gen, drain: base, onStart: (s) => { told = s; } });
      check("nothing ready: no drain, no drainer row", none === null && told === false && !(await prisma.conceptDrainer.findUnique({ where: { userId: u } })));
      await grades(u, "k", ["k"]);
      await prisma.conceptDrainer.create({ data: { userId: u, heartbeatAt: new Date(clock.now() - MIN) } });
      const m = fakeModel(clock, ok);
      const fresh = await drive(kickIfStale(u, null, { clock, generate: m.gen, drain: base }), clock);
      clock.t += 2 * MIN;
      const stale = await drive(kickIfStale(u, null, { clock, generate: m.gen, drain: base, rekick: async () => false }), clock);
      check("a poll kicks only on a heartbeat older than 2 min with work ready", fresh === null && stale?.executed === 1 && m.calls.length === 1);

      const [a, b, c] = [await mkUser(), await mkUser(), await mkUser()];
      await prisma.appConfig.create({ data: { userId: a, conceptsOverride: true, conceptEngine: "team" } });
      await prisma.appConfig.create({ data: { userId: b, conceptsOverride: true, conceptEngine: "ladder" } });
      await prisma.appConfig.create({ data: { userId: c, conceptsOverride: false, conceptEngine: "team" } });
      const tu = (await teamUsers()).map((x) => x.id);
      check("teamUsers: the concepts grant AND engine team", tu.includes(a) && !tu.includes(b) && !tu.includes(c));

      const ids = (l: { id: string; index: number }[]) => l.map((x) => `${x.id}#${x.index}`).join();
      check("lanes: code first, ≤ 3 Abo lanes in pool order, one API lane (two without Abo)", ids(lanesFor([])) === "code#0,api:0#0,api:1#1" && ids(lanesFor(["a", "b", "c", "d"].map((id) => ({ id, email: id })))) === "code#0,abo:a#0,abo:b#1,abo:c#2,api:0#0");
      check("…an account the Abo may not serve gets no Abo lane", ids(await teamLanes(u)) === "code#0,api:0#0,api:1#1");

      // The pure model resolution (tier defaults, TEAM_ALL_FLASH both ways, TEAM_ABO_FLASH_MODEL, TEAM_PRO_ROLES): tests/test-team-models.ts.
      await prisma.appConfig.create({ data: { userId: u, modelOverride: true, aiModel: "gemini-cli-pro-latest", stepModels: JSON.stringify({ copruefer: "gemini-pro-latest" }) } });
      forgetTeamModelConfig(u); // the lanes above read it before his row existed
      const c1 = await teamModelConfig(u, clock.now());
      await prisma.appConfig.update({ where: { userId: u }, data: { stepModels: "{}" } });
      const c2 = await teamModelConfig(u, clock.now() + MIN);
      forgetTeamModelConfig(u);
      const c3 = await teamModelConfig(u, clock.now() + MIN);
      check("the account's picks are read once per 5 min", c1.defaultModel === "gemini-cli-pro-latest" && c1.stepModels.copruefer === "gemini-pro-latest" && c2 === c1 && !c3.stepModels.copruefer);
      check("P9g, TEAM_PRO_ROLES on the account's config: empty, the builders run the flash; [\"builder\"], the Abo's pro, every other role the flash",
        TEAM_PRO_ROLES.length === 0 && teamModelFor("builder", "pro", c3) === "gemini-cli-flash-latest" && teamModelFor("builder", "pro", c3, undefined, true, ["builder"]) === "gemini-cli-pro-latest"
        && teamModelFor("verifier", "pro", c3, undefined, true, ["builder"]) === "gemini-cli-flash-latest");

      const fixture = path.join(dir, "replies.json");
      fs.writeFileSync(fixture, JSON.stringify({ "reader:#2": "zweiter", "reader:~Varianz": "Nadel", "reader:default": "Standard", "builder:good": "gut", "verifier:default": "!throw:InsufficientCreditsError Insufficient credits", "linker:default": "!throw Resource has been exhausted (429)" }));
      const fake = scriptedGenerate(fixture);
      const say = (role: TeamRole, text = "Mittelwert") => fake({ model: "gemini-cli-pro-latest", request: { contents: [{ role: "user", parts: [{ text }] }], config: { systemInstruction: "s" } }, stepLabel: ROLE_STATIC[role].meterLabel, userId: u, language: "german", loginId: "L1", timeoutMin: 5, avoidLoginId: null, throwIfCancelled: async () => {}, onSpend: () => {}, progress: () => {} });
      const replies = [await say("reader"), await say("reader"), await say("reader", "die Varianz"), await say("builder")];
      check("scripted fake: default, #n, ~needle, good; served on the model's provider and login", replies.map((x) => x.text).join() === "Standard,zweiter,Nadel,gut" && replies[0].served?.provider === "abo" && replies[0].served.login === "L1");
      const errs = await Promise.all([say("verifier"), say("linker"), say("appeal")].map((p) => p.then(() => null, (e: Error) => e)));
      check("…!throw raises by name, a missing reply is loud, every call is recorded", classifyFailure(errs[0]) === "credits" && classifyFailure(errs[1]) === "quota" && /no reply for appeal call #1/.test(errs[2]?.message ?? "") && fake.calls.length === 7 && fake.calls[1].key === "reader:#2");
      let refused = false;
      try { scriptedGenerate({ "nobody:x": "y" }); } catch { refused = true; }
      const nodeEnv = process.env.NODE_ENV;
      const set = (v?: string) => { (process.env as Record<string, string | undefined>).NODE_ENV = v; };
      env("CONCEPT_TEAM_FAKE_FILE", fixture);
      set("production");
      const prod = fakeGenerateFromEnv();
      set("development");
      const dev = fakeGenerateFromEnv();
      set(nodeEnv);
      env("CONCEPT_TEAM_FAKE_FILE");
      check("…a key without a team role is refused; a dev server uses the file, production never", refused && prod === null && dev !== null);

      const l = await acquireDrainer(u, { holder: "H", origin: "https://one.example.test", clock });
      clock.t += MIN;
      const beat = !!l && (await heartbeat(l, clock));
      check("a beat extends the lease", beat && (await prisma.conceptDrainer.findUnique({ where: { userId: u } }))?.leaseUntil?.getTime() === clock.now() + CONCEPT_POLICY.team.drainerLeaseMs);
      await releaseDrainer(l!);
      const again = await acquireDrainer(u, { holder: "H2", origin: null, clock });
      const lateBeat = await heartbeat(l!, clock);
      const d = await prisma.conceptDrainer.findUnique({ where: { userId: u } });
      check("release frees it; an origin-less acquire keeps the stored base URL; a late beat writes nothing", !!again && lateBeat && d?.holder === "H2" && d.baseUrl === "https://one.example.test");
    }

    // §12 recovered failures, long calls, the gate
    console.log("recovered failures settle, long calls keep their lease, gate waits");
    {
      // A dead slice used up two tasks' attempts: recovery fails them, and the rest of a final
      // failure follows at once — onFailed, dependants skipped or barriers open, runs settle.
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await acquireDrainer(u, { holder: "dead", origin: null, clock });
      const job = await prisma.backgroundJob.create({ data: { userId: u, type: "concept_team_upload", status: "processing", subjectMain: "Statistik" } });
      const { run: up } = await createRun({ userId: u, kind: "upload", jobId: job.id }, [task("verify:x", "verifier", { groupKey: "verify" }), task("c1", "barrier", { deps: ["group:verify"], onDepFail: "run" })]);
      const att = await mkAttempt(u, t0 - MIN);
      const { run: gr } = await createRun({ userId: u, kind: "grade", periodKey: "runde:dead" }, [task("gr:dead", "grader_deep", { input: { attemptId: att } }), task("au:dead", "grader_audit", { deps: ["gr:dead"], priorityClass: 2 })]);
      for (const key of ["verify:x", "gr:dead"]) {
        const row = (await rows(u)).get(key)!;
        await claimTask(row.id, { drainerId: "dead", laneId: "abo:L1", model: "gemini-cli-pro-latest", now: new Date(t0), deadlineMs: MIN });
        await prisma.conceptTask.update({ where: { id: row.id }, data: { attempts: row.maxAttempts, ...(key === "gr:dead" ? { credits: 4 } : {}) } });
      }
      const ran: string[] = [];
      const code = (role: "barrier" | "resolve") => ({ role, run: async (_ctx: unknown, t: TaskRecord) => { ran.push(t.key); return { status: "done" as const, followUps: [], warnings: [] }; } });
      const R = reg({
        ...REG, barrier: code("barrier"), resolve: code("resolve"),
        verifier: { ...synth("verifier"), onFailed: async (_ctx, t) => ({ status: "done", followUps: [task(`unbuilt:${t.key}`, "resolve")], warnings: [] }) },
      });
      const before = (await prisma.user.findUniqueOrThrow({ where: { id: u } })).tokenBalance;
      clock.t = t0 + 4 * MIN;
      const m = fakeModel(clock, ok);
      const res = await drive(kick(u, clock, m.gen, { registry: R }), clock);
      const t = await rows(u);
      check("stale work alone starts the drain; the used-up tasks fail without a call", res !== null && m.calls.length === 0 && t.get("verify:x")?.status === "failed" && t.get("verify:x")?.error === TEAM_TASK_ERRORS.transient);
      check("…its onFailed runs and its barrier opens", [...ran].sort().join() === "c1,unbuilt:verify:x" && t.get("c1")?.status === "done" && t.get("unbuilt:verify:x")?.status === "done", ran);
      check("…the upload settles degraded and completes its job", (await runOf(up.id)).status === "degraded" && !!(await runOf(up.id)).completedAt && (await prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } })).status === "done");
      const balance = (await prisma.user.findUniqueOrThrow({ where: { id: u } })).tokenBalance;
      check("…the grader refunds its credits, its answer is ungraded, its audit skipped, its run settles",
        t.get("gr:dead")?.status === "failed" && t.get("gr:dead")?.credits === 0 && balance === before + 4 && (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: att } })).status === "ungraded"
        && t.get("au:dead")?.status === "skipped" && (await runOf(gr.id)).status === "degraded");

      // A reply that arrives after the claim lease ran out (9 min, no block; the reminder 9 min
      // more, on a 15.5-min lease) is reduced once: the slice's beat keeps its lease, and the code
      // lane never takes a task this slice is executing.
      const v = await mkUser();
      const vc = new ManualClock(Date.now());
      let reduces = 0;
      const slow: Module = { ...synth("reader"), async reduce() { reduces++; await vc.sleep(30_000); return { status: "done", followUps: [], warnings: [] }; } };
      await createRun({ userId: v, kind: "upload" }, [task("reader:0", "reader", { priorityClass: 1 })]);
      const mv = fakeModel(vc, (_c, n) => (n === 1 ? "kein Block" : "OK x"), { ms: { reader: 9 * MIN } });
      await drive(drain(v, vc, mv.gen, { registry: reg({ ...REG, reader: slow }) }), vc);
      check("a call that outlasts its claim lease is reduced once", mv.calls.length === 2 && reduces === 1 && (await rows(v)).get("reader:0")?.status === "done", { calls: mv.calls.length, reduces });

      // Queued behind another session on the login: the deadline starts at the gate.
      const w = await mkUser();
      const wc = new ManualClock(Date.now());
      await grades(w, "gate", ["q1"]);
      const mw = fakeModel(wc, ok, { gate: () => 10 * MIN, ms: { grader_deep: MIN } });
      await drive(drain(w, wc, mw.gen), wc);
      const q1 = (await rows(w)).get("gr:q1");
      check("10 min queued at the gate do not count against a 5.4-min deadline", mw.calls.length === 1 && mw.calls[0].spawned === true && q1?.status === "done" && q1.attempts === 1);

      // A call still queued when it could no longer end inside the slice is given up and
      // abandoned: the retry runs on the other login, the orphan never spawns.
      const x = await mkUser();
      const xc = new ManualClock(Date.now());
      const x0 = xc.now();
      await grades(x, "orphan", ["o1"]);
      const short = { ...CONCEPT_POLICY.team, sliceLaunchMs: 15 * MIN, sliceHardMs: 20 * MIN };
      const mx = fakeModel(xc, ok, { gate: (_c, n) => (n === 1 ? 30 * MIN : 0), ms: { grader_deep: MIN } });
      await drive(drain(x, xc, mx.gen, { team: short, lanes: lanes("L1", "L2") }), xc);
      await until(xc, () => (mx.calls[0]?.end ?? 0) > 0);
      const [o1, o2] = mx.calls;
      const give = short.sliceHardMs - roleDeadline("grader_deep"); // the last start that still ends inside the slice
      check("a call queued past the slice's last start is given up; its orphan never spawns, the retry runs on the other login",
        mx.calls.length === 2 && o1.refused === "CallAbandonedError" && !o1.spawned && o2.spawned === true && o2.login !== o1.login && o2.start - x0 === give
        && (await rows(x)).get("gr:o1")?.status === "done", mx.calls.map((c) => [c.login, c.start - x0, c.spawned, c.refused]));
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamdrain check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
