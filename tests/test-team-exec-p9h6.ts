// @suite teamdrain
/**
 * Konzept-Lernen team engine — P9h6 part A, item 11 (run-13 S7): a denied shell tool, its retry, what a call without a reply
 * costs and the first transcriber read. Run 13 (Statistik I): 4 of 34 attempts were auto-denied shell tools (11.9 of 34.8 min;
 * one item redo denied 3 of 3 with the same prompt), the measure booked them cut_off, prod's shape made 36 of 40 calls (7
 * failures), and p11's recitation block failed the single 12-page first read whole. Run 12: 1 denial in 64 attempts. Offline and
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso, no model call: a stub generate on a MANUAL clock through the
 * real drainer and executor). Pinned:
 *   §1 the classes (`concept-team-policy.ts › classifyFailure`, `› storedFailureClass`): a denied tool is `denied` — bare, as
 *      subscriptionOnly's „Grund:“, under the flash floor, as a stored row (`scripts/concept-team-calls.ts › failedClassOf`), as
 *      one login's line of a two-login failover — apart from a cut-off (`cut_off`) and a content block (transient);
 *   §2 the actions (`failureAction`): a denial retries at once until maxAttempts, then fails as transient; a transcriber's
 *      denial retries too, its content block and read timeout still fail at once;
 *   §3 the count rule (`refundsNoReply`): a no-reply attempt after a no-reply attempt gives its call back — never after a parse
 *      miss, never for a cap, a stop, a fence, a park or a refusal;
 *   §4 the executor (`src/lib/team/team-exec.ts › runModelTask`): [denied, served] — the retry ends with NO_SHELL_NOTE, count 2;
 *      [denied ×3] — count net 1, failed; [cut off, served] — the retry byte-identical, count 2; [parse miss, denied, served] —
 *      count 4; an attempt with a reply refunds nothing; a transcriber's block fails at once, its denial retries with the note;
 *   §5 the plan split (`concept-transcribe.ts › planTranscribeTasks`): ONE planned call over 6 pages goes out in parts of ≤ 6.
 * Re-premised in place: tests/test-team-policy-p9h2.ts §1, tests/test-concept-team-measure-p9h3.ts §1, -p9h4.ts §1/§5 (run 7's
 * gap:0 kept its denial: `denied`, not `cut_off`). Test content: statistics only (root rule 12); the agy texts as the runs logged them.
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
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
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

// The agy texts as the runs kept them (a login's reason inside subscriptionOnly's „Grund:“ is cut at 200 characters).
const DENIED = "Antigravity CLI returned an empty response — stderr: jetski: no output produced — a tool required the \"command\" permission that headless mode cannot prompt for, so it was auto-denied. Add an allow-rule";
const CUT = "Antigravity CLI error: Your previous response was cut off because it exceeded the output token limit\nPlease continue from where you left off, keeping your response shorter\nRetries remaining: 3";
const BLOCKED = "Antigravity CLI error: Your previous response was blocked by content safety filters: The generated content was filtered";
const WEEKLY = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4d2h3m18s.";
const A = "first-login1@example.test", B = "emma2@example.test";
const BODY = "Aufgabe: Varianz und Standardabweichung der Klausurpunkte (n = 24)";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-exec-p9h6-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL"]) env(k);
    // The app's client, counted: src/lib/db.ts reuses a client parked on globalThis (so every import below is dynamic).
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const counted = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: { $allModels: { async $allOperations({ args, query }) { inFlight++; try { return await query(args); } finally { inFlight--; } } } },
    });
    (globalThis as { prisma?: unknown }).prisma = counted;
    const { prisma } = await import("../src/lib/db");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { PRIORITY_CLASS } = await import("../src/lib/concepts/concept-team-contract");
    const {
      NO_REPLY_CLASSES, PARSE_MISS_ERROR, TEAM_TASK_ERRORS, classifyFailure, failureAction, refundsNoReply, storedFailureClass,
    } = await import("../src/lib/concepts/concept-team-policy");
    const { FIRST_READ_PAGES_PER_CALL, planTranscribeTasks, transcribeKey } = await import("../src/lib/concepts/concept-transcribe");
    const { createRun } = await import("../src/lib/concepts/concept-team-runs");
    const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
    const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
    const { TEAM_ABO_FLASH_FLOOR: FLOOR } = await import("../src/lib/team/team-models");
    const { NO_SHELL_NOTE } = await import("../src/lib/llm/gemini-cli-agent");
    const { SubscriptionOnlyError, subscriptionFailureReason } = await import("../src/lib/llm/gemini-retry");
    const { floorFailure, floorFailures } = await import("../src/lib/llm/gemini-cli-catalogue");
    const { failedClassOf } = await import("../scripts/concept-team-calls");
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    type TeamGenerate = import("../src/lib/concepts/concept-team-types").TeamGenerate;
    type TeamRequest = import("../src/lib/concepts/concept-team-types").TeamRequest;
    type Registry = import("../src/lib/concepts/concept-team-types").TeamRoleRegistry;
    type Module = import("../src/lib/concepts/concept-team-types").TeamRoleModule<unknown, unknown>;
    type TeamRole = import("../src/lib/concepts/concept-team-contract").TeamRole;
    const T = CONCEPT_POLICY.team;
    const now = Date.UTC(2026, 9, 5, 11, 4);

    /** subscriptionOnly's refusal of an agy failure, as `gemini-retry.ts` throws it for a team step. */
    const subOnly = (msg: string, step = "concept_team_builder") => new SubscriptionOnlyError(step, subscriptionFailureReason(msg));
    /** The executor's stored error of a retry: the message, cut to 500 characters (`src/lib/platform/error-cause.ts › errText`). */
    const stored = (err: Error) => err.message.slice(0, 500);
    const floored = (reason: string) => floorFailure(FLOOR, FLOOR, reason);
    const line = (email: string, err: Error) => `${email}: ${err.message.slice(0, 160)}`;
    const allFloored = (...pairs: [string, string][]) => floorFailures(pairs.map(([email, reason]) => line(email, floored(reason))), FLOOR);
    const attempt = (attempts: number, role = "builder") => ({ attempts, maxAttempts: 3, parkCount: 0, role });

    // §1 the classes
    console.log("§1 a denied tool is `denied`, apart from a cut-off and a content block");
    {
      const forms = [new Error(DENIED), subOnly(DENIED), floored(DENIED), subOnly(floored(DENIED).message)];
      check("run 13's denial is `denied`: bare, as subscriptionOnly's „Grund:“, under the flash floor, both (before P9h6: cut_off)",
        forms.every((e) => classifyFailure(e) === "denied"), forms.map((e) => classifyFailure(e)));
      check("…its stored retry error reads `denied` too (`storedFailureClass`), and so does the measure (`failedClassOf`)",
        forms.every((e) => storedFailureClass(stored(e)) === "denied" && failedClassOf({ status: "queued", error: stored(e), lastWarning: null }) === "denied"),
        forms.map((e) => [storedFailureClass(stored(e)), failedClassOf({ status: "queued", error: stored(e), lastWarning: null })]));
      check("…and the run-13 redo's final failure, by its last warning: `denied`",
        failedClassOf({ status: "failed", error: TEAM_TASK_ERRORS.transient, lastWarning: stored(subOnly(DENIED, "concept_team_quick")) }) === "denied");
      const cut = [new Error(CUT), subOnly(CUT), floored(CUT)];
      check("an output-token cut-off stays `cut_off` in every form", cut.every((e) => classifyFailure(e) === "cut_off" && storedFailureClass(stored(e)) === "cut_off"),
        cut.map((e) => classifyFailure(e)));
      check("a content block is transient (a transcriber's fails at once, §2)", classifyFailure(subOnly(BLOCKED, "concept_team_transcriber")) === "transient");
      const cutAt160 = line(B, floored(DENIED));
      check("a failover's line keeps 160 characters: „headless mode cannot prompt“ survives, „auto-denied“ does not",
        cutAt160.includes("headless mode cannot prompt") && !cutAt160.includes("auto-denied"), cutAt160);
      const twoLogin = [subOnly(allFloored([B, DENIED], [A, WEEKLY]).message), subOnly(allFloored([A, WEEKLY], [B, DENIED]).message), allFloored([B, DENIED], [A, WEEKLY])];
      check("a two-login failover with one login denied beside the other's week: `denied`, either order, subscriptionOnly or raw",
        twoLogin.every((e) => classifyFailure(e) === "denied"), twoLogin.map((e) => classifyFailure(e)));
      check("…beside it a cut-off line stays cut_off and a blocked line transient (P9i2's first non-quota line)",
        classifyFailure(subOnly(allFloored([B, CUT], [A, WEEKLY]).message)) === "cut_off" && classifyFailure(subOnly(allFloored([B, BLOCKED], [A, WEEKLY]).message)) === "transient");
      check("a one-line „every Gemini-Abo login failed“ stays a quota wait (P9i2, as for a cut-off)",
        classifyFailure(subOnly(`every Gemini-Abo login failed — ${line(B, new Error(DENIED))}`)) === "quota");
      check("the no-reply classes: cut_off, denied, timeout, transient", eq([...NO_REPLY_CLASSES].sort(), ["cut_off", "denied", "timeout", "transient"]));
    }

    // §2 the actions
    console.log("§2 a denial retries at once until maxAttempts; a transcriber's block and read timeout still fail at once");
    {
      const err = subOnly(DENIED);
      const a = [1, 2].map((n) => failureAction(classifyFailure(err), attempt(n), now, T, err));
      check("attempts 1 and 2: a retry at once on another login (a cut-off's rule; the note rides on it, §4)",
        a.every((x) => x.kind === "retry" && x.notBeforeMs === now && x.avoidLogin), a);
      const last = failureAction("denied", attempt(3), now, T, err);
      check("…the third fails as transient („Fehlgeschlagen nach allen Versuchen“, run 13's redo)", last.kind === "fail" && last.error === TEAM_TASK_ERRORS.transient, last);
      const trErr = subOnly(DENIED, "concept_team_transcriber"), tr = failureAction(classifyFailure(trErr), attempt(1, "transcriber"), now, T, trErr);
      check("a transcriber's denial retries at once too", tr.kind === "retry" && tr.notBeforeMs === now, tr);
      const blocked = subOnly(BLOCKED, "concept_team_transcriber"), tb = failureAction(classifyFailure(blocked), attempt(1, "transcriber"), now, T, blocked);
      const failover = allFloored([B, BLOCKED], [A, WEEKLY]), tf = failureAction(classifyFailure(failover), attempt(1, "transcriber"), now, T, failover);
      const timedOut = new Error("Antigravity CLI timed out after 5 min"), tt = failureAction(classifyFailure(timedOut), attempt(1, "transcriber"), now, T, timedOut);
      check("…its content block fails at once (a failover's blocked line too), its read timeout too",
        tb.kind === "fail" && tb.error === TEAM_TASK_ERRORS.contentBlock && tf.kind === "fail" && tf.error === TEAM_TASK_ERRORS.contentBlock
        && tt.kind === "fail" && tt.error === TEAM_TASK_ERRORS.readTimeout, [tb, tf, tt]);
    }

    // §3 the count rule
    console.log("§3 a no-reply attempt after a no-reply attempt gives its call back");
    {
      const den = stored(subOnly(DENIED)), cut = stored(subOnly(CUT)), blocked = stored(subOnly(BLOCKED)), hangup = stored(subOnly("socket hang up"));
      check("after a denial: a denial, a cut-off, a timeout, a transient error (a content block among them) give it back",
        (["denied", "cut_off", "timeout", "transient"] as const).every((f) => refundsNoReply(den, f)));
      check("…after a cut-off, a content block or a transport error alike", refundsNoReply(cut, "denied") && refundsNoReply(blocked, "transient") && refundsNoReply(hangup, "timeout"));
      check("the first attempt (no error kept) counts", !refundsNoReply(null, "denied") && !refundsNoReply(undefined, "transient") && !refundsNoReply("", "cut_off"));
      check("never after a parse miss (its call had a reply: PARSE_MISS_ERROR), never for a parse miss",
        storedFailureClass(PARSE_MISS_ERROR) === "parse_miss" && !refundsNoReply(PARSE_MISS_ERROR, "denied") && !refundsNoReply(den, "parse_miss"));
      check("never for a cap, a stop, a fence, a quota, credits or long_park park, or a refusal",
        (["cap", "cancelled", "fenced", "quota", "credits", "long_park", "permanent"] as const).every((f) => !refundsNoReply(den, f)));
      check("…nor after a stored quota text (a park keeps the error before it; a quota attempt itself is never given back)",
        !refundsNoReply(stored(subOnly(WEEKLY)), "denied"));
    }

    // §4 the executor through the drainer
    console.log("§4 the executor: the note on a denial's retry only, a no-reply attempt counted once per task");
    {
      let users = 0;
      const mkUser = async () => (await prisma.user.create({ data: { email: `exec${++users}@example.test` } })).id;
      const task = (key: string, role: NewTask["role"], o: Partial<NewTask> = {}): NewTask => ({ key, role, priorityClass: PRIORITY_CLASS.uploadFirst, input: {}, ...o });
      /* a synthetic role: the task's key and a statistics line (a transcriber's cut PDF after them, as `team-transcribe-io.ts`
         attaches it); a format reminder appends its own part, as `team-prompts.ts › withReminder` does */
      const PDF = { inlineData: { data: "JVBERi0xLjQK", mimeType: "application/pdf" } };
      const synth = (role: TeamRole): Module => ({
        role,
        async compose(ctx, t) {
          const parts = [{ text: `KEY=${t.key}` }, { text: BODY }, ...(role === "transcriber" ? [PDF] : []), ...(ctx.formatReminder ? [{ text: "FORMAT: OK <token>" }] : [])];
          return { request: { contents: [{ role: "user", parts }], config: { systemInstruction: `synthetic ${role}` } }, promptHash: `h-${t.key}` };
        },
        parse(raw) {
          const got = [...raw.matchAll(/^OK (\S+)/gm)].map((m) => m[1]);
          return { ok: got.length > 0, value: got, missingKeys: [], truncated: false, warnings: [] };
        },
        async reduce() { return { status: "done", followUps: [], warnings: [] }; },
      });
      const REG = { ...TEAM_ROLE_MODULES, builder: synth("builder"), transcriber: synth("transcriber") } as Registry;
      type Outcome = "deny" | "cut" | "block" | "junk" | "ok";
      type Call = { key: string; n: number; request: TeamRequest; start: number; end: number };
      /** The stub generate: per task key its scripted outcomes, call by call; each call recorded with a copy of its request. */
      const fakeModel = (clock: ManualClock, script: Record<string, Outcome[]>) => {
        const calls: Call[] = [];
        const gen: TeamGenerate = async (call) => {
          const text = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");
          const key = /KEY=(\S+)/.exec(text)?.[1] ?? "";
          const c: Call = { key, n: calls.filter((x) => x.key === key).length, request: JSON.parse(JSON.stringify(call.request)) as TeamRequest, start: clock.now(), end: -1 };
          calls.push(c);
          await call.throwIfCancelled();
          await clock.sleep(1000);
          c.end = clock.now();
          const out = script[key]?.[c.n] ?? "ok";
          if (out !== "ok" && out !== "junk") throw subOnly(out === "deny" ? DENIED : out === "cut" ? CUT : BLOCKED, call.stepLabel);
          return {
            text: out === "junk" ? "Hier fehlt jeder Block." : "OK x",
            served: { step: call.stepLabel, requested: call.model, served: call.model, provider: "abo", ...(call.loginId ? { login: call.loginId } : {}), inputTokens: 10, outputTokens: 5 },
          };
        };
        return { gen, calls, of: (key: string) => calls.filter((c) => c.key === key) };
      };
      const cfg = async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} });
      const drain = (u: string, clock: ManualClock, gen: TeamGenerate) =>
        runDrainSlice(u, clock, gen, { modelConfig: cfg, benched: () => false, registry: REG, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }], T, 1) });
      /** One task alone in a run of its own user, its script played through one drain. */
      const play = async (key: string, role: NewTask["role"], outcomes: Outcome[]) => {
        const u = await mkUser(), clock = new ManualClock(Date.now());
        const { run } = await createRun({ userId: u, kind: "upload", label: "Streuungsmaße" }, [task(key, role)]);
        const m = fakeModel(clock, { [key]: outcomes });
        await drive(drain(u, clock, m.gen), clock);
        const row = await prisma.conceptTask.findFirstOrThrow({ where: { userId: u, key } });
        return { calls: m.of(key), row, count: (await prisma.conceptRun.findUniqueOrThrow({ where: { id: run.id } })).callCount };
      };
      const partsOf = (c: Call | undefined) => (c ? c.request.contents.at(-1)?.parts.map((p) => ("text" in p ? p.text : "")) ?? [] : []);
      const noted = (c: Call | undefined) => partsOf(c).at(-1) === NO_SHELL_NOTE;

      const a = await play("build:a", "builder", ["deny", "ok"]);
      check("[denied, served]: the first request is the composed one (no note); the retry, at once, ends with NO_SHELL_NOTE after the same parts",
        a.calls.length === 2 && eq(partsOf(a.calls[0]), [`KEY=build:a`, BODY]) && eq(partsOf(a.calls[1]), [`KEY=build:a`, BODY, NO_SHELL_NOTE])
        && a.calls[1].start === a.calls[0].end && eq(a.calls[1].request.config, a.calls[0].request.config), a.calls.map(partsOf));
      check("…done after 2 attempts, the run's count 2 (a served retry counts)", a.row.status === "done" && a.row.attempts === 2 && a.row.calls === 2 && a.count === 2,
        [a.row.status, a.row.attempts, a.row.calls, a.count]);

      const b = await play("build:b", "builder", ["deny", "deny", "deny"]);
      check("[denied, denied, denied]: the run's count net 1 (each later denial gave its call back); the task's calls stay 3",
        b.calls.length === 3 && b.count === 1 && b.row.calls === 3, [b.calls.length, b.count, b.row.calls]);
      check("…failed after maxAttempts as transient, the denial in its warnings; both retries carried the note, the first did not",
        b.row.status === "failed" && b.row.attempts === 3 && b.row.error === TEAM_TASK_ERRORS.transient && (b.row.warnings ?? "").includes("auto-denied")
        && !noted(b.calls[0]) && noted(b.calls[1]) && noted(b.calls[2]), [b.row.status, b.row.attempts, b.row.error, b.calls.map(noted)]);

      const c = await play("build:c", "builder", ["cut", "ok"]);
      check("[cut off, served]: the retry at once, byte-identical (no note); the run's count 2",
        c.calls.length === 2 && JSON.stringify(c.calls[1].request) === JSON.stringify(c.calls[0].request) && c.calls[1].start === c.calls[0].end
        && c.row.status === "done" && c.count === 2, [c.calls.map(partsOf), c.count]);

      const d = await play("build:d", "builder", ["junk", "junk", "deny", "ok"]);
      check("[parse miss, denied, served]: the miss's two calls (the reminder's part last, no note), the denial 60 s later as composed, the note after it",
        d.calls.length === 4 && eq(partsOf(d.calls[1]), [`KEY=build:d`, BODY, "FORMAT: OK <token>"]) && eq(partsOf(d.calls[2]), [`KEY=build:d`, BODY])
        && d.calls[2].start - d.calls[1].end >= MIN && eq(partsOf(d.calls[3]), [`KEY=build:d`, BODY, NO_SHELL_NOTE]), d.calls.map((x) => [partsOf(x), x.start - d.calls[0].start]));
      check("…the run's count 4: the denial after a parse miss gives nothing back (that call had a reply)", d.row.status === "done" && d.count === 4, [d.row.status, d.count]);
      const g = await play("build:g", "builder", ["deny", "junk", "deny", "ok"]);
      check("[denied, (unreadable reply, its reminder denied), served]: an attempt that had a reply gives nothing back — count 4; the note on both of its calls",
        g.calls.length === 4 && g.count === 4 && g.row.status === "done" && !noted(g.calls[0]) && g.calls.slice(1).every(noted), [g.count, g.calls.map(noted)]);

      const e = await play(transcribeKey("src-stat", 0), "transcriber", ["block"]);
      check("a content-blocked transcriber still fails at once: one attempt, „Vom Inhaltsfilter blockiert“, the run's count 1",
        e.calls.length === 1 && e.row.status === "failed" && e.row.attempts === 1 && e.row.error === TEAM_TASK_ERRORS.contentBlock && e.count === 1,
        [e.calls.length, e.row.status, e.row.attempts, e.row.error, e.count]);
      const f = await play(transcribeKey("src-stat", 1), "transcriber", ["deny", "ok"]);
      check("a transcriber's denial retries at once with the note: its parts and its cut PDF as composed, the note after them",
        f.calls.length === 2 && eq(f.calls[0].request.contents[0].parts, [{ text: `KEY=${f.row.key}` }, { text: BODY }, PDF])
        && eq(f.calls[1].request.contents[0].parts, [{ text: `KEY=${f.row.key}` }, { text: BODY }, PDF, { text: NO_SHELL_NOTE }])
        && f.calls[1].start === f.calls[0].end && f.row.status === "done" && f.count === 2, [f.calls.map(partsOf), f.count]);
    }

    // §5 the plan split
    console.log("§5 a lone first read over 6 pages goes out in parts of ≤ 6");
    {
      const range = (n: number) => Array.from({ length: n }, (_, i) => 1 + i);
      type Src = { sourceId: string; pages: number[] };
      const sizes = (...src: Src[]) => planTranscribeTasks("up-1", src).map((t) => t.input.pages.length);
      // Run 13's plan for Statistik I (P9h5's large figures): 12 pages, ONE call at the policy's 12.
      const STAT1 = [1, 2, 6, 9, 10, 11, 12, 13, 14, 15, 20, 23];
      check(`FIRST_READ_PAGES_PER_CALL is 6; the policy's per call stays ${T.transcribePagesPerCall}`, FIRST_READ_PAGES_PER_CALL === 6 && T.transcribePagesPerCall === 12);
      check("run 13's 12 pages: 6 + 6, keys transcribe:<source>:0 and :1, part of 2 each",
        eq(planTranscribeTasks("up-1", [{ sourceId: "src-stat", pages: STAT1 }]).map((t) => [t.key, t.input.pages, t.input.part, t.input.parts]),
          [[transcribeKey("src-stat", 0), [1, 2, 6, 9, 10, 11], 0, 2], [transcribeKey("src-stat", 1), [12, 13, 14, 15, 20, 23], 1, 2]]));
      check("7 pages: 4 + 3; 6 pages: one call as before; a source without pages beside the lone one changes nothing",
        eq(sizes({ sourceId: "S", pages: range(7) }), [4, 3]) && eq(sizes({ sourceId: "S", pages: range(6) }), [6])
        && eq(sizes({ sourceId: "leer", pages: [] }, { sourceId: "S", pages: range(8) }), [4, 4]));
      check("several planned calls stay as they are: 13 pages (7 + 6), two sources (8 + 3), 21 pages (11 + 10)",
        eq(sizes({ sourceId: "S", pages: range(13) }), [7, 6]) && eq(sizes({ sourceId: "S", pages: range(8) }, { sourceId: "U", pages: range(3) }), [8, 3])
        && eq(sizes({ sourceId: "S", pages: range(21) }), [11, 10]));
      const imp = planTranscribeTasks("up-2", [{ sourceId: "S", pages: range(12) }], { perCall: 12, priorityClass: PRIORITY_CLASS.backfill, priority: -30 });
      check("an explicit perCall (an import's backfill) is unchanged: 12 pages, one call", imp.length === 1 && imp[0].input.parts === 1);
      const again = planTranscribeTasks("up-1", [{ sourceId: "src-stat", pages: [...STAT1].reverse() }]);
      check("the intake's re-enqueue (the same sources) plans the same keys: the queue keeps the tasks that exist",
        eq(again.map((t) => [t.key, t.input.pages.length]), [[transcribeKey("src-stat", 0), 6], [transcribeKey("src-stat", 1), 6]]));
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamdrain P9h6 check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamdrain P9h6 checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
