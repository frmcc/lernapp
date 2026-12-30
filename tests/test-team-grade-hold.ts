// @suite teamdrain
/**
 * The hold of a quick grade in the team queue and its drainer (D4, [owner, 2026-10-23]) — run with `npm run test:teamdrain`.
 *
 * Offline, DB-backed like tests/test-team-drain.ts: a throwaway SQLite (`prisma db push`), no dotenv, no Turso, no model call;
 * a synthetic grader_micro answers on a MANUAL clock, advanced only once every database call has returned. Pins
 * `src/lib/concepts/concept-team-contract.ts › siblingWhere` through `src/lib/concepts/concept-team-queue.ts ›
 * claimSiblingsForCoalescing` (a lead takes fresh held siblings along — never a parked or backed-off one), and that the drainer
 * really wakes for a hold: a kick with only held work starts a slice that lingers to the hold and serves the batch in ONE call
 * (`src/lib/team/team-kick.ts › startDrainIfIdle`), and a passed hold no slice holds counts as stale for a poll (`› kickIfStale`);
 * [review 10-24] a starved background call about to take his only Abo lane while he sits lifts his held grades first
 * (`src/lib/concepts/concept-grade-hold.ts › heldGradesFirst` in the drainer's pick): the grade he gave runs before it.
 * Statistics content only (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 held siblings · §2 a kick with only held work · §3 a poll after a passed hold · §4 held grades before a starved background call
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const SEC = 1_000;
const MIN = 60 * SEC;

/** A TeamClock that moves only when told: `step` fires the earliest timer (tests/test-team-drain.ts's). */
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
async function settle() {
  for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) {
    await new Promise((r) => setImmediate(r));
    quiet = inFlight ? 0 : quiet + 1;
  }
}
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-grade-hold-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const counted = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
    });
    (globalThis as { prisma?: unknown }).prisma = counted;
    const { prisma } = await import("../src/lib/db");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { HELD_TASK, ROLE_STATIC, TEAM_ROLES } = await import("../src/lib/concepts/concept-team-contract");
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const q = await import("../src/lib/concepts/concept-team-queue");
    const { IDLE_RESCAN_MS, lanesFor } = await import("../src/lib/team/team-drain");
    const { startDrainIfIdle, kickIfStale } = await import("../src/lib/team/team-kick");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    type TaskRecord = import("../src/lib/concepts/concept-team-types").TaskRecord;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;
    type Module = import("../src/lib/concepts/concept-team-types").TeamRoleModule<unknown, unknown>;
    type DrainOptions = import("../src/lib/team/team-drain").DrainOptions;

    const HOLD = CONCEPT_POLICY.team.microHoldMs;
    const ROLE_OF = new Map<string, string>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));
    let users = 0;
    const mkUser = async () => (await prisma.user.create({ data: { email: `hold${++users}@example.test` } })).id;
    const mkAttempt = async (userId: string, id: string) => {
      const item = await prisma.conceptItem.create({ data: { userId, semester: 1, subjectMain: "Statistik", family: "reverse_cue", lane: "breadth", text: "Wie heißt der häufigste Wert?", secret: "{}", dedupeKey: `d:${id}` } });
      await prisma.conceptAttempt.create({ data: { id, userId, itemId: item.id, clientAttemptId: `c-${id}`, studyDay: 1 } });
    };
    /** The Runde's grade run with one grader_micro task per answer (`notBefore` per answer: its hold, or none). */
    const grades = async (userId: string, period: string, answers: [string, Date | undefined][]) => {
      for (const [id] of answers) await mkAttempt(userId, id);
      const tasks: NewTask[] = answers.map(([id, notBefore]) => ({ key: `gr:${id}`, role: "grader_micro", priorityClass: 0, input: { attemptId: id, type: "term" }, ...(notBefore ? { notBefore } : {}) }));
      return (await createRun({ userId, kind: "grade", periodKey: `runde:${period}` }, tasks)).run;
    };
    const row = (runId: string, key: string) => prisma.conceptTask.findUniqueOrThrow({ where: { runId_key: { runId, key } } });

    /* a synthetic micro grader (one OK line per answer it was asked) and the fake model on the clock */
    const attemptOf = (t: TaskRecord) => String((t.input as { attemptId?: string }).attemptId);
    const micro: Module = {
      role: "grader_micro",
      async compose(ctx, t) {
        const members = [t, ...(ctx.coalesced ?? [])].map((m) => attemptOf(m as TaskRecord));
        return { request: { contents: [{ role: "user", parts: [{ text: `KEY=${t.key}\nATT=${members.join(",")}` }] }], config: { systemInstruction: "synthetic grader_micro" } }, promptHash: `h-${t.key}`, keyMap: {} };
      },
      parse(raw) {
        const got = [...raw.matchAll(/^OK (\S+)/gm)].map((m) => m[1]);
        return { ok: got.length > 0, value: got, missingKeys: [], truncated: false, warnings: [] };
      },
      splitCoalesced: (got: unknown, lead: TaskRecord, sibs: TaskRecord[]) => new Map([lead, ...sibs].filter((m) => (got as string[]).includes(attemptOf(m))).map((m) => [m.id, [attemptOf(m)]] as [string, unknown])),
      async reduce() { return { status: "done", followUps: [], warnings: [] }; },
    };
    const REG = { ...TEAM_ROLE_MODULES, grader_micro: micro, author_depth: { ...micro, role: "author_depth" } } as Registry;
    type Call = { role: string; att: string[]; start: number };
    const fakeModel = (clock: ManualClock) => {
      const calls: Call[] = [];
      const gen: TeamGenerate = async (call) => {
        const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
        const att = (/ATT=(\S*)/.exec(text)?.[1] ?? "").split(",").filter(Boolean);
        calls.push({ role: ROLE_OF.get(call.stepLabel) ?? "?", att, start: clock.now() });
        await call.throwIfCancelled();
        await clock.sleep(ROLE_OF.get(call.stepLabel) === "author_depth" ? 130 * SEC : 5 * SEC);
        return { text: att.map((a) => `OK ${a}`).join("\n"), served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(call.loginId ? { login: call.loginId } : {}), inputTokens: 10, outputTokens: 5 } };
      };
      return { gen, calls };
    };
    const base: Omit<DrainOptions, "origin" | "onAcquired" | "rekick"> = {
      lanes: async () => lanesFor([{ id: "L1", email: "L1@example.test" }]), modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), benched: () => false, registry: REG,
    };
    const kickOpts = (clock: ManualClock, gen: TeamGenerate) => ({ clock, generate: gen, drain: base, rekick: async () => false });

    // §1 held siblings
    console.log("§1 a micro lead takes its fresh held siblings along — never a parked or backed-off one");
    {
      const u = await mkUser();
      const t0 = new Date("2026-10-14T08:00:00Z");
      const at = (s: number) => new Date(t0.getTime() + s * SEC);
      const run = await grades(u, "s1", [["a0", undefined], ["h1", at(25)], ["h2", at(29)], ["p1", at(900)], ["b1", at(60)], ["r1", at(-1)], ["h3", at(28)]]);
      const P1 = await row(run.id, "gr:p1"), B1 = await row(run.id, "gr:b1"), R1 = await row(run.id, "gr:r1");
      await prisma.conceptTask.update({ where: { id: P1.id }, data: { status: "parked", parkCount: 1, parkReason: "quota" } });
      await prisma.conceptTask.update({ where: { id: B1.id }, data: { attempts: 1, error: "timeout" } });
      await prisma.conceptTask.update({ where: { id: R1.id }, data: { attempts: 1 } });
      const claim = { drainerId: "D", laneId: "abo:L1", model: "gemini-cli-flash-latest", now: t0, deadlineMs: 4 * MIN };
      check("a held task is no lead: its own claim waits for its hold (claimTask: not ready)", !(await q.claimTask((await row(run.id, "gr:h3")).id, claim)));
      const lead = (await q.readTask((await row(run.id, "gr:a0")).id))!;
      const won = await q.claimTask(lead.id, claim);
      const taken = await q.claimSiblingsForCoalescing(lead, claim);
      const keys = (await Promise.all(taken.map((t) => q.readTask(t.id)))).map((t) => t!.key).sort();
      check("the lead claims the held h1, h2, h3 (fresh: queued, attempts 0, parkCount 0) and the retry r1 whose wait has passed",
        won && JSON.stringify(keys) === JSON.stringify(["gr:h1", "gr:h2", "gr:h3", "gr:r1"]) && taken.every((t) => t.leadTaskId === lead.id), keys);
      check("…never the parked p1 nor the backed-off b1 (attempts 1, notBefore ahead): both still wait",
        (await row(run.id, "gr:p1")).status === "parked" && (await row(run.id, "gr:b1")).status === "queued" && (await row(run.id, "gr:b1")).leadTaskId === null);
      check("HELD_TASK is the fresh condition", JSON.stringify(HELD_TASK) === JSON.stringify({ role: "grader_micro", status: "queued", attempts: 0, parkCount: 0 }));
      const deepLead = await createRun({ userId: u, kind: "grade", periodKey: "runde:s1-deep" }, [{ key: "gr:dd", role: "grader_deep", priorityClass: 0, input: {} }]);
      const dl = (await q.readTask((await row(deepLead.run.id, "gr:dd")).id))!;
      await q.claimTask(dl.id, claim);
      check("a grader_deep lead takes nothing along (one pro call each)", (await q.claimSiblingsForCoalescing(dl, claim)).length === 0);
    }

    // §2 a kick with only held work
    console.log("§2 a kick that finds only held work starts a slice that lingers to the hold and serves the batch in one call");
    {
      const u = await mkUser();
      const clock = new ManualClock(Date.now());
      const t = clock.now();
      const run = await grades(u, "s2", [["x1", new Date(t + HOLD)], ["x2", new Date(t + 20 * SEC + HOLD)]]);
      const m = fakeModel(clock);
      const res = await drive(startDrainIfIdle(u, "grade", null, kickOpts(clock, m.gen)), clock);
      check("the kick starts a slice although nothing is ready yet", res?.acquired === true, res);
      check("ONE flash call, once the first hold passed (within the idle re-scan), carrying both answers — the second still inside its hold",
        m.calls.length === 1 && m.calls[0].start >= t + HOLD && m.calls[0].start <= t + HOLD + IDLE_RESCAN_MS && JSON.stringify([...m.calls[0].att].sort()) === JSON.stringify(["x1", "x2"]),
        m.calls.map((c) => ({ att: c.att, after: c.start - t })));
      check("…both graded (done)", (await row(run.id, "gr:x1")).status === "done" && (await row(run.id, "gr:x2")).status === "done");
      const v = await mkUser();
      const none = await startDrainIfIdle(v, "grade", null, kickOpts(clock, fakeModel(clock).gen));
      check("no hold and nothing ready: still no slice", none === null);
    }

    // §3 a poll after a passed hold
    console.log("§3 a passed hold no slice holds is stale for a GET poll, even with a fresh heartbeat");
    {
      const clock = new ManualClock(Date.now());
      const now = clock.now();
      const drainerRow = (userId: string, o: { holder?: string; leaseUntil?: Date } = {}) =>
        prisma.conceptDrainer.create({ data: { userId, heartbeatAt: new Date(now - 10 * SEC), ...o } });
      const passed = await mkUser();
      await grades(passed, "p", [["y1", new Date(now - SEC)]]);
      await drainerRow(passed);
      const m = fakeModel(clock);
      const kicked = await drive(kickIfStale(passed, null, kickOpts(clock, m.gen)), clock);
      check("released lease, heartbeat 10 s old, a hold that passed: the poll kicks and the answer is graded", kicked?.executed === 1 && m.calls.length === 1 && m.calls[0].att[0] === "y1", kicked);
      const waiting = await mkUser();
      await grades(waiting, "w", [["y2", new Date(now + 20 * SEC)]]);
      await drainerRow(waiting);
      const m2 = fakeModel(clock);
      check("a hold still running: no kick (a passed hold, not a held one, is stale)", (await kickIfStale(waiting, null, kickOpts(clock, m2.gen))) === null && m2.calls.length === 0);
      const leased = await mkUser();
      await grades(leased, "l", [["y3", new Date(now - SEC)]]);
      await drainerRow(leased, { holder: "other-instance", leaseUntil: new Date(now + MIN) });
      const m3 = fakeModel(clock);
      check("a live lease elsewhere: no kick (its lingering slice claims the passed hold)", (await kickIfStale(leased, null, kickOpts(clock, m3.gen))) === null && m3.calls.length === 0);
      const plain = await mkUser();
      await grades(plain, "n", [["y4", undefined]]);
      await drainerRow(plain);
      const m4 = fakeModel(clock);
      check("D29 unchanged: a ready task without a hold under a fresh heartbeat waits for the stale rule", (await kickIfStale(plain, null, kickOpts(clock, m4.gen))) === null && m4.calls.length === 0);
    }

    // §4 held grades before a starved background call
    console.log("§4 [review 10-24] one Abo lane, he sits, a background call waited past backgroundMaxWaitMs: his held grade still runs first");
    for (const ageMin of [21, 5]) {
      const clock = new ManualClock(Date.now() + ageMin * MIN);
      const t = clock.now(), u = await mkUser();
      // the background task ready since wall time now (= t − ageMin), his answer just now (he sits), its grade held
      await createRun({ userId: u, kind: "upload", priorityClass: 1, label: "bg" }, [{ key: "bg:depth", role: "author_depth", priorityClass: 1, input: { attemptId: "bg" } }], new Date(Date.now()));
      await mkAttempt(u, `s4-${ageMin}`);
      await prisma.conceptAttempt.update({ where: { id: `s4-${ageMin}` }, data: { submittedAt: new Date(t) } });
      await createRun({ userId: u, kind: "grade", periodKey: `runde:s4-${ageMin}` }, [{ key: `gr:s4-${ageMin}`, role: "grader_micro", priorityClass: 0, input: { attemptId: `s4-${ageMin}`, type: "term" }, notBefore: new Date(t + HOLD) }], new Date(t));
      const m = fakeModel(clock);
      await drive(startDrainIfIdle(u, "grade", null, kickOpts(clock, m.gen)), clock);
      const order = m.calls.map((c) => ({ role: c.role, after: c.start - t }));
      check(ageMin > 20
        ? "starved (21 min): the grade's hold is lifted and its call starts within the idle re-scan, the background call after it (before: the 130 s call first)"
        : "not starved (5 min): the hold runs out as before, the grade at its end, the background call after it",
      order[0]?.role === "grader_micro" && order[0].after <= (ageMin > 20 ? IDLE_RESCAN_MS : HOLD + IDLE_RESCAN_MS) && order[0].after >= (ageMin > 20 ? 0 : HOLD)
        && order.some((c) => c.role === "author_depth" && c.after >= order[0].after), order);
    }
  } finally {
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall teamdrain checks passed (the hold, D4)");
}
main().catch((err) => { console.error(err); process.exit(1); });
