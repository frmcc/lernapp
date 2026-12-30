// @suite teamdrain
/**
 * P9h3's quota pause in the team drainer (R5; docs/concepts-team.md › "Drainer") — a file of `npm run test:teamdrain`.
 *
 * Offline and DB-backed like tests/test-team-drain-width.ts, on a trimmed copy of its harness: a throwaway SQLite (`prisma db
 * push`), no dotenv, no Turso, no model call; synthetic builders and graders and a fake generate on a MANUAL clock (D42); the
 * width is passed to `lanesFor` (GEMINI_CLI_SESSIONS_PER_LOGIN deleted). Run 8's stopped item attempt (2026-10-03, width 6)
 * met the Abo's quota: 34 calls failed „Your AI credits balance is too low to continue“, one „… Resets in 2h3m18s“; P9h2 sent
 * a credits-only task to the night on its third park and took the latest park's time as the pause. Pinned:
 *   §1 a pause that has passed (no call served since): ONE background call probes while the login's other slot waits;
 *      served, it clears the pause row and the other builders run two at a time; [P9h3 review RR-2] an interactive grade
 *      is never the probe: started then, a background call still probes beside it, also once a paced login lifts while the
 *      grade runs;
 *   §2 a probe that fails with the credits text sets the next probe 30 min on and nothing else goes in between; the first
 *      probe served after the quota is back ends the pause and releases the quota parks (a task parked to +60 min runs at
 *      once) — [review RR-2] never a credits or a long_park park, which keep their notBefore; the measure's reader
 *      (`scripts/concept-team-calls.ts`) counts the run's attempts minus served and its parks — [review FID-1] by the reason
 *      the claim kept, with the row's last notBefore;
 *   §3 two reset-less quota parks within 10 min never shorten a pause ahead (pause = max(pause, until); P9h2 set it to the
 *      second park's 15 min): background waits for it while interactive grades still try; the row's own write
 *      (`team-quota-pause.ts › raiseQuotaPause`) never lowers it, and a served call never ends a pause still ahead;
 *      [review RR-2] `› watchQuotaResets` raises a named reset, and a failing raise never hides the call's own error;
 *   §4 [credits-run review] a stale sign-in's failed probes give their calls back (`concept-team-policy.ts › isSignInFailure`), so a
 *      run with little room left is served once the login is renewed; a quota probe still counts and meets the cap.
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

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-drain-p9h3-test-"));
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
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
    const { setQuotaPause } = await import("../src/lib/team/team-lease");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { callBlockOf, readCallExtras } = await import("../scripts/concept-team-calls");
    const { endQuotaPause, raiseQuotaPause, watchQuotaResets } = await import("../src/lib/team/team-quota-pause");
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;
    type Module = import("../src/lib/concepts/concept-team-types").TeamRoleModule<unknown, unknown>;
    type TeamRole = import("../src/lib/concepts/concept-team-contract").TeamRole;
    const T = CONCEPT_POLICY.team;

    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    let users = 0;
    const mkUser = async () => (await prisma.user.create({ data: { email: `quota${++users}@example.test` } })).id;
    const task = (key: string, role: NewTask["role"], o: Partial<NewTask> = {}): NewTask =>
      ({ key, role, priorityClass: role.startsWith("grader") ? 0 : 2, input: {}, ...o });
    const rows = async (userId: string) => new Map((await prisma.conceptTask.findMany({ where: { userId } })).map((t) => [t.key, t]));
    const pauseOf = async (userId: string) => (await prisma.conceptDrainer.findUnique({ where: { userId } }))?.quotaPauseUntil?.getTime() ?? null;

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
    const REG = { ...TEAM_ROLE_MODULES, builder: synth("builder"), grader_deep: synth("grader_deep") } as Registry;

    /* the fake model: sleeps on the clock, records who served what and when, and the most calls at once per login; `fail`
       (checked when the call ends) throws its message instead of the reply */
    type Call = { role: string; key: string; login: string | null; start: number; end: number };
    const fakeModel = (clock: ManualClock, fail: (key: string) => string | null = () => null, ms = 1000) => {
      const calls: Call[] = [];
      const active = new Map<string, number>();
      const max = new Map<string, number>();
      const gen: TeamGenerate = async (call) => {
        const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        const c: Call = { role: ROLE_OF.get(call.stepLabel) ?? "?", key: /KEY=(\S+)/.exec(text)?.[1] ?? "", login: call.loginId, start: clock.now(), end: -1 };
        calls.push(c);
        const login = call.loginId ?? "api";
        active.set(login, (active.get(login) ?? 0) + 1);
        max.set(login, Math.max(max.get(login) ?? 0, active.get(login) ?? 0));
        try {
          await call.throwIfCancelled();
          await clock.sleep(ms);
        } finally {
          c.end = clock.now();
          active.set(login, (active.get(login) ?? 1) - 1);
        }
        const message = fail(c.key);
        if (message) throw new Error(message);
        return { text: "OK x", served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(call.loginId ? { login: call.loginId } : {}), inputTokens: 10, outputTokens: 5 } };
      };
      return { gen, calls, max, of: (key: string) => calls.filter((c) => c.key === key) };
    };
    const cfg = async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} });
    const lanes = (width: number, ...ids: string[]) => async () => lanesFor(ids.map((id) => ({ id, email: `${id}@example.test` })), T, width);
    const drain = (u: string, clock: ManualClock, gen: TeamGenerate, width: number) =>
      runDrainSlice(u, clock, gen, { modelConfig: cfg, benched: () => false, registry: REG, lanes: lanes(width, "L1") });
    /** The drainer's `[team]` lines while `work` runs. */
    const logged = async <R>(work: () => Promise<R>): Promise<{ value: R; lines: string[] }> => {
      const lines: string[] = [];
      const log = console.log;
      console.log = (...a: unknown[]) => { const s = a.map(String).join(" "); if (s.startsWith("[team]")) lines.push(s); else log(...a); };
      try { return { value: await work(), lines }; } finally { console.log = log; }
    };
    const CREDITS = "Antigravity CLI error: Your AI credits balance is too low to continue. — stderr: error: Your AI credits balance is too low to continue.";

    // §1 one probe once the pause has passed
    console.log("§1 a passed pause: one background call probes, served it ends the pause");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await setQuotaPause(u, new Date(t0 - MIN));
      const keys = ["a", "b", "c", "d"].map((k) => `build:${k}`);
      await createRun({ userId: u, kind: "upload", label: "Streuung" }, keys.map((k) => task(k, "builder")));
      const m = fakeModel(clock, () => null, 20_000);
      const { lines } = await logged(() => drive(drain(u, clock, m.gen, 3), clock));
      const builds = keys.map((k) => m.of(k)[0]);
      const probe = builds.reduce((a, b) => (b.start < a.start ? b : a));
      const t = await rows(u);
      check("the first background call goes alone: the login's other slot starts nothing before it ends",
        builds.every((c) => c === probe || c.start >= probe.end) && probe.start === t0, builds.map((c) => [c.key, (c.start - t0) / 1000]));
      check("…served, it clears the pause row, and the other three run two at a time on slots 1 and 2",
        (await pauseOf(u)) === null && builds.filter((c) => c.start === probe.end).length === 2 && m.max.get("L1") === 2
        && keys.every((k) => t.get(k)?.status === "done" && t.get(k)?.laneId !== "abo:L1"), [await pauseOf(u), m.max.get("L1")]);
      check("…with one line naming it", lines.join("\n") === "[team] quota pause ended by a served call: 0 quota park(s) released", lines);
    }
    {
      // [P9h3 review RR-2] `Slice.pick` sets the probe on background work only: a grade is interactive, never held, never the probe.
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await setQuotaPause(u, new Date(t0 - MIN));
      await createRun({ userId: u, kind: "grade", periodKey: "runde:p" }, [task("gr:a", "grader_deep")]);
      const keys = ["a", "b", "c"].map((k) => `build:${k}`);
      await createRun({ userId: u, kind: "upload" }, keys.map((k) => task(k, "builder")));
      const m = fakeModel(clock, () => null, 20_000);
      await logged(() => drive(drain(u, clock, m.gen, 3), clock));
      const g = m.of("gr:a")[0], builds = keys.map((k) => m.of(k)[0]), probe = builds.filter((c) => c?.start === t0);
      check("an interactive grade started once the pause has passed: a background call still probes beside it, the other builders wait for the probe",
        g?.start === t0 && probe.length === 1 && builds.every((c) => !!c && (c === probe[0] || c.start >= probe[0].end)) && (await pauseOf(u)) === null,
        [g && (g.start - t0) / 1000, builds.map((c) => c && [c.key, (c.start - t0) / 1000])]);
    }
    {
      // …and a grade claimed while the builders wait for another reason (the login paced) is no probe either: once the pacing
      // lifts, a background call probes while the grade still runs. Had the grade become the probe, every builder would wait
      // for its end. (A grade claimed before any background call was looked at could not show it: the drainer reads the pause
      // only for background work.)
      const u = await mkUser(), other = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await setQuotaPause(u, new Date(t0 - MIN));
      // A full hour's background calls on L2 (another account) 59 min ago: the login is paced until they leave the hour. L2, so
      // the other cases' login L1 keeps its own budget.
      const { run: old } = await createRun({ userId: other, kind: "upload" }, [task("build:old", "builder")]);
      await prisma.conceptTask.updateMany({ where: { runId: old.id }, data: {
        status: "done", laneId: "abo:L2:1", calls: T.loginBackgroundCallsPerHour, startedAt: new Date(t0 - 59 * MIN), finishedAt: new Date(t0 - 58 * MIN) } });
      const keys = ["a", "b"].map((k) => `build:${k}`);
      await createRun({ userId: u, kind: "upload" }, keys.map((k) => task(k, "builder")));
      void clock.sleep(5_000).then(() => createRun({ userId: u, kind: "grade", periodKey: "runde:p" }, [task("gr:a", "grader_deep")]));
      const slow = fakeModel(clock, () => null, 20_000), long = fakeModel(clock, () => null, 5 * MIN);
      const gen: TeamGenerate = (call) => (ROLE_OF.get(call.stepLabel) === "grader_deep" ? long : slow).gen(call);
      const { lines } = await logged(() => drive(runDrainSlice(u, clock, gen, { modelConfig: cfg, benched: () => false, registry: REG, lanes: lanes(3, "L2") }), clock));
      const g = long.of("gr:a")[0], first = keys.map((k) => slow.of(k)[0]).filter(Boolean).sort((x, y) => x.start - y.start)[0];
      check("the login paced, a grade claimed once the pause has passed is no probe: when the pacing lifts a background call probes while the grade still runs",
        !!g && !!first && g.start < first.start && first.start < g.end && first.start - t0 >= MIN && lines.some((l) => l.includes("paced: 40 background calls")) && lines.some((l) => l.includes("pacing lifted")),
        [g && [(g.start - t0) / 1000, (g.end - t0) / 1000], first && [first.key, (first.start - t0) / 1000], lines]);
    }

    // §2 a failed probe, the next 30 min on, the served probe releases the parks
    console.log("§2 a failed probe sets the next 30 min on; the served one releases the quota parks");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now(), back = t0 + 40 * MIN;
      await setQuotaPause(u, new Date(t0 - MIN));
      const { run } = await createRun({ userId: u, kind: "upload" }, [task("build:a", "builder", { priority: 10 }), task("build:b", "builder", { priority: 5 }), task("build:c", "builder")]);
      const m = fakeModel(clock, () => (clock.now() < back ? CREDITS : null));
      const one = await logged(() => drive(drain(u, clock, m.gen, 3), clock));
      const a1 = m.of("build:a")[0], p1 = await pauseOf(u), r1 = await rows(u);
      check("round 1: build:a probes alone and fails; it parks 15 min, the pause moves 30 min past the probe, b and c make no call",
        m.calls.length === 1 && !!a1 && p1 === a1.end + 30 * MIN && r1.get("build:a")?.status === "parked" && r1.get("build:a")?.notBefore?.getTime() === a1.end + 15 * MIN
        && r1.get("build:b")?.status === "queued" && r1.get("build:c")?.status === "queued", [m.calls.length, p1 === null ? null : (p1 - t0) / MIN]);
      check("…one line for the moved pause", one.lines.join("\n") === `[team] quota pause until ${new Date(a1.end + 30 * MIN).toISOString()}`, one.lines);
      clock.t = p1 ?? clock.t;
      await drive(drain(u, clock, m.gen, 3), clock);
      const a2 = m.of("build:a")[1], p2 = await pauseOf(u), r2 = await rows(u);
      check("round 2 at the pause: the same one probe (build:a, ready since its park) fails again, the next probe 30 min on, its park +60 min",
        m.calls.length === 2 && a2?.start === p1 && p2 === a2.end + 30 * MIN && r2.get("build:a")?.notBefore?.getTime() === a2.end + 60 * MIN && r2.get("build:b")?.status === "queued",
        [m.calls.length, p2 === null ? null : (p2 - t0) / MIN]);
      clock.t = p2 ?? clock.t;
      // [P9h3 review RR-2] beside the quota park: a credits park and a long_park park, each with its own time ahead
      const { run: other } = await createRun({ userId: u, kind: "upload" }, [task("build:d", "builder"), task("build:e", "builder")]);
      const own = { "build:d": ["credits", clock.t + 45 * MIN], "build:e": ["long_park", clock.t + 6 * 60 * MIN] } as const;
      for (const [key, [reason, at]] of Object.entries(own)) {
        await prisma.conceptTask.updateMany({ where: { runId: other.id, key }, data: { status: "parked", parkReason: reason, parkCount: 1, notBefore: new Date(at) } });
      }
      const three = await logged(() => drive(drain(u, clock, m.gen, 3), clock));
      const [b, a3, c] = [m.of("build:b")[0], m.of("build:a")[2], m.of("build:c")[0]], r3 = await rows(u);
      check("round 3, the quota back: build:b probes alone and is served; the pause row is cleared",
        b?.start === p2 && a3?.start >= b.end && c?.start >= b.end && (await pauseOf(u)) === null, [b && (b.start - t0) / MIN, a3 && (a3.start - t0) / MIN]);
      check("…build:a's park (+60 min) is released: it runs at once beside build:c, not at its own time",
        a3?.start === b.end && c?.start === b.end && a3.start < (r2.get("build:a")?.notBefore?.getTime() ?? 0) && ["a", "b", "c"].every((k) => r3.get(`build:${k}`)?.status === "done"),
        [(a3?.start ?? 0) - t0, (r2.get("build:a")?.notBefore?.getTime() ?? 0) - t0]);
      check("…one line naming the released park", three.lines.join("\n") === "[team] quota pause ended by a served call: 1 quota park(s) released", three.lines);
      check("…only the quota park: the credits and the long_park parks keep their reason and their own notBefore, and make no call",
        Object.entries(own).every(([key, [reason, at]]) => r3.get(key)?.status === "parked" && r3.get(key)?.parkReason === reason && r3.get(key)?.notBefore?.getTime() === at && !m.of(key).length),
        Object.keys(own).map((k) => [k, r3.get(k)?.status, r3.get(k)?.parkReason, ((r3.get(k)?.notBefore?.getTime() ?? 0) - clock.t) / MIN]));
      const block = callBlockOf("knowledge run", (await readCallExtras(run.id, u)).callRows);
      check("the measure's reader: 5 attempts − 3 served = 2 failed, build:a's two parks as quota (the claim kept their reason), its last notBefore the served probe's end, two lanes",
        block.attempts === 5 && block.served === 3 && JSON.stringify(block.failed) === JSON.stringify([{ cls: "quota", n: 2 }])
        && block.parks.length === 1 && block.parks[0].key === "build:a" && block.parks[0].reason === "quota" && block.parks[0].count === 2 && !block.parks[0].parked
        && block.parks[0].notBefore === new Date(b.end).toISOString() && block.lanes.join() === "abo:L1:1,abo:L1:2" && block.inFlight[0].peak === 2, block);
    }

    // §3 the pause never moves earlier
    console.log("§3 two reset-less quota parks never shorten a pause ahead");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now(), ahead = t0 + 2 * 60 * MIN;
      await setQuotaPause(u, new Date(ahead));
      await createRun({ userId: u, kind: "grade", periodKey: "runde:q" }, ["a", "b"].map((k) => task(`gr:${k}`, "grader_deep")));
      await createRun({ userId: u, kind: "upload" }, [task("build:x", "builder")]);
      const m = fakeModel(clock, (key) => (key.startsWith("gr:") ? "RESOURCE_EXHAUSTED: quota" : null));
      await drive(drain(u, clock, m.gen, 1), clock);
      const t = await rows(u), [ga, gb] = [m.of("gr:a")[0], m.of("gr:b")[0]];
      check("the interactive grades still try under the pause and park on the ladder, two within 10 min",
        !!ga && !!gb && gb.end - ga.end < 10 * MIN && ["a", "b"].every((k) => t.get(`gr:${k}`)?.parkReason === "quota"), [ga?.end, gb?.end]);
      check("…the pause stays at its later time (P9h2: the second park's 15 min), and build:x makes no call",
        (await pauseOf(u)) === ahead && m.of("build:x").length === 0 && t.get("build:x")?.status === "queued", [((await pauseOf(u)) ?? 0) - t0]);
      const lower = await raiseQuotaPause(u, t0 + MIN), kept = await pauseOf(u), ended = await endQuotaPause(u, clock.now());
      const later = await raiseQuotaPause(u, ahead + MIN);
      check("`raiseQuotaPause` only moves it later (one conditional write); `endQuotaPause` leaves a pause ahead alone",
        !lower && kept === ahead && ended === null && (await pauseOf(u)) === ahead + MIN && later, [lower, kept === ahead, ended, later]);
      // [P9h3 review RR-2] the drainer's raise failing (a locked database) is warned; the call still fails with its own error
      const own = new Error("Individual quota reached. Resets in 1h"), warned: string[] = [], warn = console.warn;
      const seen: number[] = [];
      let thrown: unknown = null;
      console.warn = (...a: unknown[]) => { warned.push(a.map(String).join(" ")); };
      try {
        await watchQuotaResets(async () => { throw own; }, clock, async (until) => { seen.push(until); throw new Error("database is locked"); })({} as never);
      } catch (e) { thrown = e; } finally { console.warn = warn; }
      check("`watchQuotaResets`: the named reset + 2 min goes to its raise; the raise failing is warned, and the call's own error is rethrown",
        thrown === own && seen.join() === String(clock.now() + 62 * MIN) && warned.join("\n") === "[team] quota pause not raised: database is locked", [String(thrown), seen, warned]);
    }

    // §4 a failed sign-in probe gives its call back
    console.log("§4 a failed sign-in probe gives its call back; a quota probe still counts");
    {
      const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
      /** One builder in a run with room for 2 calls, probing until its text stops 3 h on: each round at the next ready time. */
      const probes = async (text: string) => {
        const u = await mkUser();
        const clock = new ManualClock(Date.now());
        const renewed = clock.now() + 180 * MIN;
        await setQuotaPause(u, new Date(clock.now() - MIN));
        const { run } = await createRun({ userId: u, kind: "upload", callCap: 2 }, [task("build:a", "builder")]);
        const m = fakeModel(clock, () => (clock.now() < renewed ? text : null));
        const row = async () => (await rows(u)).get("build:a");
        for (let round = 0; round < 12 && ["queued", "parked"].includes((await row())?.status ?? ""); round++) {
          await drive(drain(u, clock, m.gen, 1), clock);
          clock.t = Math.max(clock.t, (await pauseOf(u)) ?? 0, (await row())?.notBefore?.getTime() ?? 0);
        }
        const count = (await prisma.conceptRun.findUniqueOrThrow({ where: { id: run.id } })).callCount;
        return { calls: m.of("build:a").length, status: (await row())?.status, error: (await row())?.error, count };
      };
      const signIn = await probes("Antigravity CLI error: authentication failed or timed out");
      check("a stale sign-in with room for 2 calls: every failed probe gives its call back, and the renewed login serves the task (the run's count 1)",
        signIn.calls >= 4 && signIn.status === "done" && signIn.count === 1, signIn);
      const quota = await probes(CREDITS);
      check("…a quota probe still counts (never given back): the cap ends it after 2 calls",
        quota.calls === 2 && quota.status === "failed" && quota.error === TEAM_TASK_ERRORS.cap && quota.count === 2, quota);
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamdrain P9h3 check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain P9h3 checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
