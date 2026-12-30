// @suite teamdrain
/**
 * P9i2's lanes with a second Abo login (K3, O2; docs/concepts-team.md › "Drainer") — a file of `npm run test:teamdrain`.
 *
 * Offline and DB-backed on a trimmed copy of tests/test-team-drain-p9h3.ts's harness: a throwaway SQLite (`prisma db
 * push`), no dotenv, no Turso, no model call; synthetic builders and graders and a fake generate on a MANUAL clock (D42);
 * width 1 (GEMINI_CLI_SESSIONS_PER_LOGIN deleted). Two logins, L1 (lane 0, the Server-Login) and L2; a bench is injected
 * (`DrainOptions.benched`, as `src/lib/llm/gemini-cli-logins.ts › geminiCliLoginBenched` answers it), here to a time on
 * the manual clock. Before P9i2 the sitting rule counted a benched login's lane: with L1 benched to its weekly reset, L2
 * (index 1) took every long role while he sat, his grades waiting behind a call of up to 4.5 min (the 2026-10-03
 * investigation, A4.6); and lane 0 took only grader_micro, so every long role fell on login 2 (A4.4). Pinned:
 *   (1) [K3] L1 benched, he sits (activity at t0, his last answer at t0 − 1 min): the lone live L2 takes no builder
 *       before exception (a) opens at t0 + 2 min, then takes it; a grade starts at once on abo:L2;
 *   (2) both benched (L1 to t0 + 5 min, L2 to t0 + 60 min): no call on any lane before t0 + 5 min, the API lane
 *       included (routing counts every Abo lane: never the paid API); the builder and a class-0 grade wait, then the
 *       grade runs first, on abo:L1;
 *   (3) [O2] none benched: away, two builders start at t0, one on abo:L1 and one on abo:L2; while he sits, every
 *       builder runs on abo:L2 (lane 0 stays his interactive slot);
 *   (4) [K3] L2 benched, he sits (his last answer at t0 − 1 min): the lone live L1 keeps the single-login rule — no
 *       builder before exception (a) opens at t0 + 2 min, then on abo:L1. Only K3 decides it: without K3 L1 is lane 0
 *       of two and takes no long role while he sits (O2 opens lane 0 only while he is away; the review found the old
 *       away-premise passing with K3 reverted);
 *   (5) [K2] `team-quota-pause.ts › watchQuotaResets` on the probe's failures: [A week | B empty reply] raises no pause,
 *       [A week | B 5-h window] raises it to B's reset + 2 min (now + 7,518,000);
 *   (6) [K3] width 2, L1 benched: L2's slot 0 is lane 0 of the live lanes and one live login keeps the one-login rule —
 *       away or sitting, every builder runs on abo:L2:1 and abo:L2 takes none;
 *   (7) [owner, 2026-11-04] none benched, he only watches the desk (its poll at t0, his last answer 10 min old, no
 *       grade or Runde open): two builders start at t0, one per login; an open Runde keeps lane 0 his — started 20 min
 *       ago with his last answer 4 min old, or 1 min ago with none: every builder on abo:L2; the same Runde ended: one
 *       per login again (`concept-team-policy.ts › quietAtDesk`);
 *   (8) [owner, 2026-11-04] a background retry avoiding L1, on a fake modelling the dispatcher (one session per login; a
 *       pinned call avoiding its own login runs on the other after its call): L2 busy 10 min, abo:L1 builds the rest and
 *       L2 serves the retry after its call (before: L1 claimed it and idled in L2's gate); L2 freeing at 30 s serves it; a
 *       grade's retry is still claimed at once; while a call crossed (its avoid, or a failover seen by the bench) the old
 *       rule holds, so the retry crosses to the idle gate at once (`team-drain.ts › Slice`).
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-drain-p9i2-test-"));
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
    const { noteActivity } = await import("../src/lib/team/team-lease");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { watchQuotaResets } = await import("../src/lib/team/team-quota-pause");
    const { floorFailure, floorFailures } = await import("../src/lib/llm/gemini-cli-catalogue");
    const { SubscriptionOnlyError, subscriptionFailureReason } = await import("../src/lib/llm/gemini-retry");
    const { TEAM_ABO_FLASH_FLOOR: FLOOR } = await import("../src/lib/team/team-models");
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;
    type Module = import("../src/lib/concepts/concept-team-types").TeamRoleModule<unknown, unknown>;
    type TeamRole = import("../src/lib/concepts/concept-team-contract").TeamRole;
    const T = CONCEPT_POLICY.team;

    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    let users = 0;
    const mkUser = async () => (await prisma.user.create({ data: { email: `second${++users}@example.test` } })).id;
    const task = (key: string, role: NewTask["role"], o: Partial<NewTask> = {}): NewTask =>
      ({ key, role, priorityClass: role.startsWith("grader") ? 0 : 2, input: {}, ...o });
    const rows = async (userId: string) => new Map((await prisma.conceptTask.findMany({ where: { userId } })).map((t) => [t.key, t]));
    /** He sits: his activity at `at`, his last answer `answeredAgoMs` before it. */
    const sits = async (userId: string, at: number, answeredAgoMs: number) => {
      const item = await prisma.conceptItem.create({ data: { userId, semester: 1, subjectMain: "Statistik", family: "deep", lane: "depth", text: "Was misst die Varianz?", secret: "{}", dedupeKey: `d:${userId}:${at}` } });
      await prisma.conceptAttempt.create({ data: { userId, itemId: item.id, clientAttemptId: item.id, studyDay: 1, submittedAt: new Date(at - answeredAgoMs) } });
      await noteActivity(userId, new Date(at));
    };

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

    /* the fake model: sleeps on the clock (a builder 20 s, a grade 1 s), records who served what and when */
    type Call = { role: string; key: string; login: string | null; start: number; end: number };
    const fakeModel = (clock: ManualClock) => {
      const calls: Call[] = [];
      const gen: TeamGenerate = async (call) => {
        const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        const c: Call = { role: ROLE_OF.get(call.stepLabel) ?? "?", key: /KEY=(\S+)/.exec(text)?.[1] ?? "", login: call.loginId, start: clock.now(), end: -1 };
        calls.push(c);
        try {
          await call.throwIfCancelled();
          await clock.sleep(c.role === "builder" ? 20_000 : 1000);
        } finally {
          c.end = clock.now();
        }
        return { text: "OK x", served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(call.loginId ? { login: call.loginId } : {}), inputTokens: 10, outputTokens: 5 } };
      };
      return { gen, calls, of: (key: string) => calls.filter((c) => c.key === key) };
    };
    const cfg = async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} });
    /** A drain over L1 and L2 (`width` sessions each), each login benched until its time on the clock (none: never). */
    const drain = (u: string, clock: ManualClock, gen: TeamGenerate, benchedUntil: Record<string, number> = {}, width = 1) =>
      runDrainSlice(u, clock, gen, {
        modelConfig: cfg, benched: (id) => clock.now() < (benchedUntil[id] ?? -Infinity), registry: REG,
        lanes: async () => lanesFor(["L1", "L2"].map((id) => ({ id, email: `${id}@example.test` })), T, width),
      });
    const secs = (c: Call | undefined, t0: number) => (c ? [c.key, c.login, (c.start - t0) / 1000] : null);

    console.log("(1) [K3] L1 benched, he sits: the lone live L2 follows the single-login sitting rule");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await sits(u, t0, MIN);
      await createRun({ userId: u, kind: "upload", label: "Streuung" }, [task("build:a", "builder")]);
      await createRun({ userId: u, kind: "grade", periodKey: "runde:a" }, [task("gr:a", "grader_deep")]);
      const m = fakeModel(clock);
      await drive(drain(u, clock, m.gen, { L1: Infinity }), clock);
      const [b, g] = [m.of("build:a")[0], m.of("gr:a")[0]], t = await rows(u);
      check("no builder before t0 + 2 min (exception (a): his answer then 3 min old), then on abo:L2 (before P9i2: at once)",
        !!b && b.login === "L2" && b.start - t0 > 2 * MIN && b.start - t0 < 2 * MIN + 15_000 && t.get("build:a")?.laneId === "abo:L2", secs(b, t0));
      check("…the grade starts at once on abo:L2; nothing ran on L1 or the API", !!g && g.login === "L2" && g.start === t0 && m.calls.every((c) => c.login === "L2"), m.calls.map((c) => secs(c, t0)));
    }

    console.log("(2) both logins benched: nothing runs anywhere, the API lane included, until the first bench ends");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await createRun({ userId: u, kind: "upload", label: "Streuung" }, [task("build:b", "builder")]);
      await createRun({ userId: u, kind: "grade", periodKey: "runde:b" }, [task("gr:b", "grader_deep")]);
      const m = fakeModel(clock);
      const slice = drain(u, clock, m.gen, { L1: t0 + 5 * MIN, L2: t0 + 60 * MIN });
      await until(clock, () => clock.now() >= t0 + 4 * MIN);
      const mid = await rows(u);
      await drive(slice, clock);
      const [b, g] = [m.of("build:b")[0], m.of("gr:b")[0]], t = await rows(u);
      check("at t0 + 4 min both wait queued, unclaimed (attempts 0)", ["build:b", "gr:b"].every((k) => mid.get(k)?.status === "queued" && mid.get(k)?.attempts === 0), ["build:b", "gr:b"].map((k) => mid.get(k)?.status));
      check("no call on any lane before t0 + 5 min, api:0 included", m.calls.length === 2 && m.calls.every((c) => c.login !== null && c.start >= t0 + 5 * MIN), m.calls.map((c) => secs(c, t0)));
      check("…then the class-0 grade runs first, on abo:L1, and the builder after it on abo:L1 (L2 still benched)",
        !!g && !!b && g.login === "L1" && g.start - t0 < 5 * MIN + 5_000 && b.login === "L1" && b.start >= g.end
        && t.get("gr:b")?.laneId === "abo:L1" && t.get("build:b")?.laneId === "abo:L1", [secs(g, t0), secs(b, t0)]);
    }

    console.log("(3) [O2] none benched: two logins share the background while he is away, lane 0 stays free while he sits");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await createRun({ userId: u, kind: "upload", label: "Streuung" }, ["c", "d"].map((k) => task(`build:${k}`, "builder")));
      const m = fakeModel(clock);
      await drive(drain(u, clock, m.gen), clock);
      const builds = ["c", "d"].map((k) => m.of(`build:${k}`)[0]);
      check("away: both builders start at t0, one on abo:L1 and one on abo:L2 (before P9i2: both on L2, one after the other)",
        builds.every((c) => c?.start === t0) && builds.map((c) => c?.login).sort().join() === "L1,L2", builds.map((c) => secs(c, t0)));
      const s = await mkUser();
      const sc = new ManualClock(Date.now());
      const s0 = sc.now();
      await sits(s, s0, 0);
      await createRun({ userId: s, kind: "upload", label: "Streuung" }, ["e", "f"].map((k) => task(`build:${k}`, "builder")));
      const ms = fakeModel(sc);
      await drive(drain(s, sc, ms.gen), sc);
      const t = await rows(s);
      check("he sits: every builder runs on abo:L2, one after the other", ms.calls.length === 2 && ms.calls.every((c) => c.login === "L2")
        && ["e", "f"].every((k) => t.get(`build:${k}`)?.laneId === "abo:L2"), ms.calls.map((c) => secs(c, s0)));
    }

    console.log("(4) [K3] L2 benched, he sits: the lone live L1 keeps the single-login rule and its exception (a)");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      await sits(u, t0, MIN);
      await createRun({ userId: u, kind: "upload", label: "Streuung" }, [task("build:g", "builder")]);
      const m = fakeModel(clock);
      await drive(drain(u, clock, m.gen, { L2: Infinity }), clock);
      const b = m.of("build:g")[0];
      check("no builder before t0 + 2 min (exception (a): his answer then 3 min old), then on abo:L1 (without K3, lane 0 of two: none while he sits)",
        !!b && b.login === "L1" && b.start - t0 > 2 * MIN && b.start - t0 < 2 * MIN + 15_000 && (await rows(u)).get("build:g")?.laneId === "abo:L1" && m.calls.length === 1, secs(b, t0));
    }

    console.log("(5) [K2] watchQuotaResets on the probe's two-login failures");
    {
      const WEEKLY = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4d2h3m18s.";
      const WINDOW = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 2h3m18s.";
      const EMPTY = "Antigravity CLI returned an empty response — stderr: a tool required the command permission";
      const both = (a: string, b: string) => {
        const lines = [["first-login1@example.test", a], ["emma2@example.test", b]].map(([email, why]) => `${email}: ${floorFailure(FLOOR, FLOOR, why).message.slice(0, 160)}`);
        return new SubscriptionOnlyError("concept_team_builder", subscriptionFailureReason(floorFailures(lines, FLOOR).message));
      };
      const clock = new ManualClock(Date.parse("2026-10-03T12:00:00Z"));
      const watch = async (err: Error) => {
        const raised: number[] = [];
        let thrown: unknown = null;
        try { await watchQuotaResets(async () => { throw err; }, clock, async (until) => { raised.push(until); })({} as never); } catch (e) { thrown = e; }
        return { raised, rethrown: thrown === err };
      };
      const seven = await watch(both(WEEKLY, EMPTY)), one = await watch(both(WEEKLY, WINDOW));
      check("case 7 [A week | B empty reply]: no pause raised (before P9i2: 98 h for all his background work), the error rethrown",
        seven.raised.length === 0 && seven.rethrown, seven);
      check("case 1 [A week | B 5-h window]: the pause to B's reset + 2 min, now + 7,518,000, the error rethrown",
        one.raised.join() === String(clock.now() + 7_518_000) && one.rethrown, one);
    }

    console.log("(6) [K3] width 2, L1 benched: L2's slot 0 is lane 0, and one live login keeps the one-login rule");
    for (const sitting of [false, true]) {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t0 = clock.now();
      if (sitting) await sits(u, t0, 0);
      await createRun({ userId: u, kind: "upload", label: "Streuung" }, ["h", "i"].map((k) => task(`build:${k}`, "builder")));
      const m = fakeModel(clock);
      await drive(drain(u, clock, m.gen, { L1: Infinity }, 2), clock);
      const t = await rows(u), [h, i] = ["h", "i"].map((k) => m.of(`build:${k}`)[0]);
      check(`${sitting ? "he sits" : "he is away"}: every builder runs on abo:L2:1, one after the other; abo:L2 (lane 0 of the live lanes) takes none`,
        ["h", "i"].every((k) => t.get(`build:${k}`)?.laneId === "abo:L2:1") && !!h && !!i && (h.start >= i.end || i.start >= h.end) && m.calls.every((c) => c.login === "L2"),
        ["h", "i"].map((k) => t.get(`build:${k}`)?.laneId));
    }

    console.log("(7) [owner, 2026-11-04] he only watches the desk: both logins build at once; an open Runde keeps lane 0 his");
    {
      const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
      /** Two builders for a user set up by `setup` at t0; who served them, when, and on which lanes. */
      const twoBuilds = async (setup: (u: string, t0: number) => Promise<void>) => {
        const u = await mkUser();
        const clock = new ManualClock(Date.now());
        const t0 = clock.now();
        await setup(u, t0);
        await createRun({ userId: u, kind: "upload", label: "Streuung" }, ["j", "k"].map((k) => task(`build:${k}`, "builder")));
        const m = fakeModel(clock);
        await drive(drain(u, clock, m.gen), clock);
        const t = await rows(u);
        const builds = ["j", "k"].map((k) => m.of(`build:${k}`)[0]);
        return {
          parallel: builds.every((c) => c?.start === t0) && builds.map((c) => c?.login).sort().join() === "L1,L2",
          onL2: m.calls.length === 2 && m.calls.every((c) => c.login === "L2") && ["j", "k"].every((k) => t.get(`build:${k}`)?.laneId === "abo:L2"),
          seen: builds.map((c) => secs(c, t0)),
        };
      };
      const openRunde = (u: string, t0: number, startedAgoMs: number, status = "open") => prisma.conceptRunde.create({
        data: { userId: u, key: `1|Statistik#1@${t0}`, semester: 1, subjectMain: "Statistik", studyDay: studyDayNumber(new Date(t0)), startedAt: new Date(t0 - startedAgoMs), status },
      });
      const desk = await twoBuilds((u, t0) => sits(u, t0, 10 * MIN));
      check("the desk's poll at t0, his last answer 10 min old, no Runde open: both builders start at t0, one on abo:L1 and one on abo:L2 (before: both on L2)",
        desk.parallel, desk.seen);
      const paused = await twoBuilds(async (u, t0) => { await openRunde(u, t0, 20 * MIN); await sits(u, t0, 4 * MIN); });
      check("a Runde open 20 min, his last answer 4 min old, no grade open: every builder on abo:L2, one after the other", paused.onL2, paused.seen);
      const ended = await twoBuilds(async (u, t0) => { await openRunde(u, t0, 20 * MIN, "done"); await sits(u, t0, 4 * MIN); });
      check("…the same Runde ended: both builders start at t0, one per login", ended.parallel, ended.seen);
      const fresh = await twoBuilds(async (u, t0) => { await openRunde(u, t0, MIN); await noteActivity(u, new Date(t0)); });
      check("a Runde started 1 min ago, no answer yet: every builder on abo:L2", fresh.onL2, fresh.seen);
    }

    console.log("(8) [owner, 2026-11-04] a background retry avoiding L1 waits for busy L2 while abo:L1 builds on");
    {
      /** The dispatcher in miniature (`gemini-cli-logins.ts › orderLogins`, `withAgySessionGate`): one session per login,
       *  and a pinned call avoiding its own login runs on the other one, after that login's running call; `failsAfter(key)`
       *  ms into it a call fails fast, benches its login for 5 min (`bench`) and runs again on the other one. */
      const gated = (clock: ManualClock, ms: (key: string) => number, failsAfter: (key: string) => number | undefined, bench: Record<string, number>) => {
        type Gated = { key: string; lane: string | null; avoid: string | null; served: string | null; start: number; end: number };
        const calls: Gated[] = [];
        const busy = new Map<string, Promise<void>>();
        const gen: TeamGenerate = async (call) => {
          const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
          const other = (l: string | null) => (l === "L1" ? "L2" : "L1");
          const served = call.loginId && call.avoidLoginId === call.loginId ? other(call.loginId) : call.loginId;
          const c: Gated = { key: /KEY=(\S+)/.exec(text)?.[1] ?? "", lane: call.loginId, avoid: call.avoidLoginId, served, start: -1, end: -1 };
          calls.push(c);
          const hold = async (gate: string, forMs: number) => {
            while (busy.has(gate)) await busy.get(gate);
            let free = () => {};
            busy.set(gate, new Promise<void>((resolve) => { free = resolve; }));
            try {
              if (c.start < 0) {
                c.start = clock.now();
                // The deadline counts from here, as the dispatcher's first check runs once the gate is held.
                await call.throwIfCancelled();
              }
              await clock.sleep(forMs);
            } finally {
              busy.delete(gate);
              free();
            }
          };
          const fails = failsAfter(c.key);
          if (fails !== undefined && served) {
            await hold(served, fails);
            bench[served] = clock.now() + 5 * MIN;
            c.served = other(served);
          }
          await hold(c.served ?? "api", ms(c.key));
          c.end = clock.now();
          return { text: "OK x", served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(served ? { login: served } : {}), inputTokens: 10, outputTokens: 5 } };
        };
        return { gen, of: (key: string) => calls.filter((c) => c.key === key) };
      };
      type Spec = { key: string; role?: NewTask["role"]; priority?: number; avoid?: string; ms?: number; readyAt?: number; failsAfter?: number };
      /** Tasks for a fresh user (builders of 20 s unless `role`, `ms`); `avoid` as a retry left it, `readyAt` its notBefore
       *  after t0 (ms); where and when each call ran, in seconds after t0. */
      const runs = async (specs: Spec[]) => {
        const u = await mkUser();
        const clock = new ManualClock(Date.now());
        const t0 = clock.now();
        await createRun({ userId: u, kind: "upload", label: "Streuung" }, specs.map((s) => task(s.key, s.role ?? "builder", { priority: s.priority ?? 0 })));
        for (const s of specs.filter((x) => x.avoid)) {
          await prisma.conceptTask.updateMany({ where: { userId: u, key: s.key }, data: { avoidLoginId: s.avoid, attempts: 1, ...(s.readyAt ? { notBefore: new Date(t0 + s.readyAt) } : {}) } });
        }
        const spec = (key: string) => specs.find((s) => s.key === key);
        const bench: Record<string, number> = {};
        const m = gated(clock, (key) => spec(key)?.ms ?? 20_000, (key) => spec(key)?.failsAfter, bench);
        await drive(drain(u, clock, m.gen, bench), clock);
        const t = await rows(u);
        const at = (key: string) => {
          const c = m.of(key)[0];
          return c ? { lane: c.lane, served: c.served, avoid: c.avoid, start: (c.start - t0) / 1000 } : null;
        };
        return { at, done: specs.every((s) => t.get(s.key)?.status === "done"), seen: specs.map((s) => [s.key, at(s.key)]) };
      };

      // L2 runs a 10-min builder; the retry avoiding L1 comes before x and y in claim order.
      const tail = await runs([
        { key: "build:long", priority: 10, avoid: "L1", ms: 10 * MIN }, { key: "build:retry", priority: 5, avoid: "L1" },
        { key: "build:x" }, { key: "build:y" },
      ]);
      const [r, x, y] = ["build:retry", "build:x", "build:y"].map(tail.at);
      check("L2 busy for 10 min: abo:L1 builds x at 0 s and y at 20 s; L2 serves the retry after its call, still avoiding L1 (before: L1 claimed it at 20 s and idled in L2's gate, y after it)",
        tail.done && x?.served === "L1" && x.start === 0 && y?.served === "L1" && y.start === 20 && r?.lane === "L2" && r.served === "L2" && r.avoid === "L1" && r.start === 600, tail.seen);

      const early = await runs([
        { key: "build:first", priority: 10, avoid: "L1", ms: 30_000 }, { key: "build:retry", priority: 5, avoid: "L1" },
        { key: "build:x" }, { key: "build:y" }, { key: "build:z" },
      ]);
      const e = early.at("build:retry");
      check("L2 frees at 30 s while abo:L1 still builds: L2 serves the retry at 30 s", early.done && e?.lane === "L2" && e.served === "L2" && e.start === 30, early.seen);

      // His grade's retry, ready at 5 s while both build: class 0 is claimed at once by abo:L1, its call served by L2 as before.
      const graded = await runs([
        { key: "build:long", priority: 10, avoid: "L1", ms: 10 * MIN }, { key: "build:x" }, { key: "build:y" },
        { key: "gr:retry", role: "grader_deep", avoid: "L1", readyAt: 5000 },
      ]);
      const g = graded.at("gr:retry");
      check("a grade's retry is still claimed at once by abo:L1, and L2 serves it after its call (unchanged)",
        graded.done && g?.lane === "L1" && g.avoid === "L1" && g.served === "L2" && g.start === 600, graded.seen);

      // abo:L2's call crossed onto L1's gate (a grade avoiding L2, claimed at once): L2's own gate is free, so when abo:L1 frees
      // it claims the retry avoiding L1 and L2 serves it at once — as before, rather than waiting for abo:L2's crossed call.
      const crossed = await runs([
        { key: "build:long", priority: 10, avoid: "L2", ms: 10 * MIN }, { key: "gr:cross", role: "grader_deep", avoid: "L2", readyAt: 5000 },
        { key: "build:retry", avoid: "L1", readyAt: 10_000 },
      ]);
      const [cg, cr] = ["gr:cross", "build:retry"].map(crossed.at);
      check("abo:L2's call waits in L1's gate: abo:L1 claims the retry avoiding L1 at 600 s and L2's free gate serves it at once",
        crossed.done && cg?.lane === "L2" && cg.served === "L1" && cg.start === 600 && cr?.lane === "L1" && cr.served === "L2" && cr.start === 600, crossed.seen);

      // abo:L2's builder fails fast on L2 at 10 s and runs again in L1's gate for 12 min; L2's bench ends at 310 s. The beat
      // saw the bench, so at 400 s abo:L1 claims the retry avoiding L1 and L2's idle gate serves it at once, as before.
      const moved = await runs([
        { key: "build:moved", avoid: "L1", ms: 12 * MIN, failsAfter: 10_000 }, { key: "build:retry", avoid: "L1", readyAt: 400_000 },
      ]);
      const [mm, mr] = ["build:moved", "build:retry"].map(moved.at);
      check("a call that failed over keeps its lane busy: the retry avoiding L1 still runs at once on L2's idle gate (400 s), not after it",
        moved.done && mm?.lane === "L2" && mm.served === "L1" && mr?.lane === "L1" && mr.served === "L2" && mr.start === 400, moved.seen);
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamdrain P9i2 check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain P9i2 checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
