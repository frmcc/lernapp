// @suite clilogins
/**
 * Gemini-Abo login pool, a spent quota and the load between logins (P9i2) — `npx tsx tests/test-cli-logins-quota.ts`.
 *
 * Pins src/lib/llm/gemini-cli-logins.ts, gemini-cli-load.ts, gemini-cli-quota-text.ts, the pool half of
 * gemini-cli-agent.ts › geminiCliGenerate, gemini-retry.ts › subscriptionFailureReason and the admin route's
 * bench clearing. The owner added a second Abo account (2026-10-03) to take over while the first is spent:
 *
 *   1. K1: a login whose quota text names its reset hands the same call on and sits out until that reset
 *      + 2 min — every module, in-between call and pinned lane starts elsewhere meanwhile, a retry avoiding
 *      the only live login too (the review), reordered, never dropped; with every login out, the
 *      soonest-free one first; a served call clears no bench;
 *   2. O1: a quota or credits text naming no reset benches 30 min, a rate limit 5 min, never shortened; a
 *      pool of ONE login keeps the 5-min bench whatever the text;
 *   3. K2: a failover's text keeps every login's line (subscriptionOnly's „Grund:“ too, through the real
 *      dispatcher): the team reads [A weekly | B 5-h window] as a 2.09-h wait, not A's 98 h;
 *   4. O3: in-between calls sent together start on different logins, one on the login with fewer calls in
 *      flight, ties to whose turn is next;
 *   5. the reader's units, the bench clearing of Settings › „KI“'s „Aktivieren“, „Token manuell ersetzen“ and
 *      „Wiederherstellen“ (wiring, whitespace-collapsed source), no hold left after a call.
 *
 * The stub `agy` (tests/cli-logins-stub.ts) answers with the probe's texts (AGY_STUB_QUOTA weekly,
 * AGY_STUB_WINDOW the 5-hour window, AGY_STUB_CREDITS, AGY_STUB_RATE). frank is the deployment's own login (a
 * token file), emma a stored row. A throwaway SQLite holds rows and the cursor; a counting fake GoogleGenAI
 * stands in for the API. No LLM calls, no network. One child process per scenario (module-level state).
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STUB } from "./cli-logins-stub";

type Scenario = "quota" | "pinned" | "rate" | "single" | "share" | "load" | "reason" | "units";
const SCENARIOS: Scenario[] = ["quota", "pinned", "rate", "single", "share", "load", "reason", "units"];

const OWN = "frank@example.test";
const SECOND = "emma@example.test";
const tokenFor = (who: string) => JSON.stringify({ auth_method: "stub", id_token: "x", token: who });
/** A concrete Abo id the upgrade map does not know: no catalogue read, no ladder (test:clilogins). */
const CLI_MODEL = "gemini-cli-3.6-flash";
/** „Resets in 4d2h3m18s.“ + the 2-min slack, „Resets in 2h3m18s.“ + the slack, O1's 30 min, the 5-min bench. */
const WEEKLY_MS = 353_118_000;
const WINDOW_MS = 7_518_000;
const NO_RESET_MS = 1_800_000;
const BENCH_MS = 300_000;
const REACHED = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in";
const WEEKLY = `${REACHED} 4d2h3m18s.`;
const WINDOW = `${REACHED} 2h3m18s.`;
const CREDITS = "Antigravity CLI error: Your AI credits balance is too low to continue.";
const RATE = "Antigravity CLI error: 429 Too Many Requests: rate limit exceeded";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const near = (got: number | null, want: number, slackMs = 60_000) => got !== null && Math.abs(got - want) <= slackMs;

async function child(scenario: Scenario) {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-quota-stub-"));
  fs.writeFileSync(path.join(stubDir, "agy"), STUB, { mode: 0o755 });
  const logFile = path.join(stubDir, "sessions.log");
  fs.writeFileSync(logFile, "");
  // Every stub switch the shell may export, before the log this child sets.
  for (const k of Object.keys(process.env)) if (k.startsWith("AGY_STUB_")) delete process.env[k];
  process.env.AGY_STUB_LOG = logFile;
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape, as in test:clilogins: the own login is a token file, no keychain, no relay. Set BEFORE the imports.
  process.env.GEMINI_CLI_OAUTH_CREDS = tokenFor("frank");
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  process.env.GEMINI_SUBSCRIPTION_EMAILS = OWN;
  process.env.NEXTAUTH_SECRET = "test-secret-for-cli-logins-quota";
  process.env.GEMINI_CLI_TOKEN_LOGINS = "1";
  for (const k of ["UNI_PORTAL_SECRET", "GEMINI_CLI_MODEL_FLASH", "GEMINI_CLI_MODEL_PRO", "GEMINI_CLI_SESSIONS_PER_LOGIN", "META_MODEL_API_KEY"]) delete process.env[k];

  const { prisma } = await import("../src/lib/db");
  const logins = await import("../src/lib/llm/gemini-cli-logins");
  const load = await import("../src/lib/llm/gemini-cli-load");
  const quota = await import("../src/lib/llm/gemini-cli-quota-text");
  const agent = await import("../src/lib/llm/gemini-cli-agent");
  const { generateContentWithRetry, SubscriptionOnlyError, subscriptionFailureReason } = await import("../src/lib/llm/gemini-retry");
  const { GeminiCliGenerationError } = await import("../src/lib/llm/gemini-cli-runtime");
  const FRANK = logins.BUILTIN_LOGIN_ID;

  const sessions = () =>
    fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((line) => {
      const [who, , , prompt, from, to] = line.split("|");
      return { who, prompt, start: Number(from), end: Number(to) };
    });
  /** Who was spawned for `prompt`, in order („frank,emma“). */
  const of = (prompt: string) => sessions().filter((s) => s.prompt === prompt).map((s) => s.who).join();
  const generate = async (prompt: string, userId?: string, avoidLogin?: string) => {
    const attempts: (string | null)[] = [];
    const res = await agent.geminiCliGenerate(CLI_MODEL, { prompt, systemInstruction: "", attachments: [] }, undefined, {
      onAttempt: (a) => attempts.push(a.login), userId, avoidLogin,
    });
    return { text: res.text, attempts };
  };
  const refused = async (prompt: string, userId?: string): Promise<Error | null> => {
    try { await generate(prompt, userId); return null; } catch (err) { return err instanceof Error ? err : new Error(String(err)); }
  };
  const inModule = logins.withGeminiCliModuleRotation;
  const pin = logins.withGeminiCliLogin;
  const end = (id: string) => logins.geminiCliLoginBenchedUntil(id);
  const cursor = async () => (await prisma.globalConfig.findUnique({ where: { id: "global" } }))?.cliLoginCursor ?? null;
  const addSecond = async (ownerUserId: string | null = null) =>
    (await prisma.geminiCliLogin.create({ data: { email: SECOND, tokenEnc: logins.sealCliToken(tokenFor("emma")), ownerUserId } })).id;
  const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
  /** macOS vets a new executable on its first run (0.2–0.9 s): paid off the clock. `models` is not logged. */
  const warmStub = () => execFileSync("agy", ["models"], { stdio: "ignore", env: { ...process.env, HOME: stubDir } });
  const noHolds = (ids: string[]) => ids.every((id) => load.geminiCliLoginLoad(id) === 0);

  if (scenario === "quota") {
    const emmaId = await addSecond();
    console.log("a weekly quota on one login: the other serves the same call; the quota login sits out until its reset");
    const m1 = await inModule(() => generate("m1"));
    check("module 1 → frank", m1.text === "reply from frank", m1.text);
    process.env.AGY_STUB_QUOTA = "emma";
    const t0 = Date.now();
    const m2 = await inModule(() => generate("m2"));
    const t1 = Date.now();
    check("module 2 (emma's turn) is served by frank, both attempts announced", m2.text === "reply from frank" && m2.attempts.join() === `${SECOND},${OWN}`,
      `${m2.text} / ${m2.attempts.join()}`);
    const emmaEnd = end(emmaId);
    check("emma's bench ends at her reset + 2 min (end − 353,118,000 inside the call)",
      emmaEnd !== null && emmaEnd - WEEKLY_MS >= t0 && emmaEnd - WEEKLY_MS <= t1, `${emmaEnd === null ? "none" : emmaEnd - WEEKLY_MS - t0} ms`);
    check("frank, who served, is not benched", end(FRANK) === null);

    const m3 = await inModule(() => generate("m3"));
    check("module 3 (frank's turn) → frank", m3.text === "reply from frank" && m3.attempts.join() === OWN, m3.attempts.join());
    const between = await generate("between");
    check("an in-between call on emma's turn starts on frank — no emma spawn",
      between.text === "reply from frank" && between.attempts.join() === OWN && !of("between").includes("emma"), of("between"));
    const m4 = await inModule(() => generate("m4"));
    check("module 4 (emma's turn) spawns frank only", m4.text === "reply from frank" && of("m4") === "frank", of("m4"));
    check("…and still takes emma's turn: the module order is unchanged", (await cursor()) === emmaId, String(await cursor()));

    console.log("credits on frank too: every login refuses — one error naming both; frank sits out 30 min");
    process.env.AGY_STUB_CREDITS = "frank";
    const emmaBefore = end(emmaId) as number;
    const t2 = Date.now();
    const both = await refused("both");
    const t3 = Date.now();
    const msg = both?.message ?? "";
    check("a GeminiCliGenerationError naming both accounts",
      both instanceof GeminiCliGenerationError && /every Gemini-Abo login failed/.test(msg) && msg.includes(OWN) && msg.includes(SECOND), msg);
    check("frank: no reset named → benched 30 min (±60 s)", near(end(FRANK), t2 + NO_RESET_MS), String((end(FRANK) ?? 0) - t2));
    const emmaNow = end(emmaId) as number;
    check("emma keeps her weekly bench (never shortened; the stub's fixed text re-anchors it to this call at most)",
      emmaNow >= emmaBefore && emmaNow - WEEKLY_MS <= t3, `${emmaNow - emmaBefore} ms later`);
    const reason = subscriptionFailureReason(msg);
    check("subscriptionFailureReason keeps both addresses and the named reset", reason.includes(OWN) && reason.includes(SECOND) && reason.includes("Resets in 4d2h3m18s"), reason);
    const oneLine = `Antigravity CLI error: ${"x".repeat(277)}`;
    check("…a one-line message of 300 chars keeps 200, as before",
      oneLine.length === 300 && subscriptionFailureReason(oneLine) === `subscription call failed (${oneLine.slice(0, 200)})`);

    console.log("quota cleared, credits on both: emma's reset is never shortened by a 30-min answer");
    delete process.env.AGY_STUB_QUOTA;
    process.env.AGY_STUB_CREDITS = "frank,emma";
    const emmaHeld = end(emmaId);
    const again = await refused("again");
    check("every login refuses again", again instanceof GeminiCliGenerationError, String(again));
    check("emma's bench end unchanged", end(emmaId) === emmaHeld, `${end(emmaId)} vs ${emmaHeld}`);
    check("frank tried first: his bench ends first (soonest-free first)", of("again") === "frank,emma", of("again"));

    console.log("all cleared: modules start on the soonest-free login whatever their turn; a served call clears nothing");
    delete process.env.AGY_STUB_CREDITS;
    const [frankHeld, emmaHeld2] = [end(FRANK), end(emmaId)];
    const m5 = await inModule(() => generate("m5"));
    const m6 = await inModule(() => generate("m6"));
    check("frank's turn: attempts[0] = frank", m5.attempts[0] === OWN && m5.text === "reply from frank", `${m5.attempts.join()} / ${m5.text}`);
    check("emma's turn: attempts[0] = frank too (both benched, his bench ends first)", m6.attempts[0] === OWN && m6.text === "reply from frank" && (await cursor()) === emmaId,
      `${m6.attempts.join()} / ${m6.text}`);
    check("both bench ends unchanged after frank served", end(FRANK) === frankHeld && end(emmaId) === emmaHeld2);
    check("no hold left on either login", noHolds([FRANK, emmaId]));
  }

  if (scenario === "pinned") {
    const emmaId = await addSecond();
    console.log("a team lane pinned to the quota login: the other serves, the lane's next call starts there");
    process.env.AGY_STUB_QUOTA = "emma";
    const t0 = Date.now();
    const lane = await pin(emmaId, () => generate("lane"));
    const t1 = Date.now();
    check("frank serves the pinned call, emma tried first", lane.text === "reply from frank" && lane.attempts.join() === `${SECOND},${OWN}`, `${lane.text} / ${lane.attempts.join()}`);
    const emmaEnd = end(emmaId);
    check("emma benched until her reset + 2 min", emmaEnd !== null && emmaEnd - WEEKLY_MS >= t0 && emmaEnd - WEEKLY_MS <= t1);
    const lane2 = await pin(emmaId, () => generate("lane-2"));
    check("the lane's next call spawns no emma", lane2.text === "reply from frank" && of("lane-2") === "frank", of("lane-2"));
    console.log("[review] a retry avoiding frank, the only live login (a team or v1 retry): frank alone");
    const retry = await pin(FRANK, () => generate("retry", undefined, FRANK));
    const peek = await generate("peek", undefined, FRANK);
    check("pinned to frank, avoiding frank: no emma spawn (before: emma first)", retry.text === "reply from frank" && of("retry") === "frank", of("retry"));
    check("…between modules (the peek) too", peek.text === "reply from frank" && of("peek") === "frank", of("peek"));
    check("the cursor never moved", (await cursor()) === null);
    check("no hold left", noHolds([FRANK, emmaId]));
  }

  if (scenario === "rate") {
    const emmaId = await addSecond();
    await inModule(() => generate("m1"));
    console.log("a rate limit (429, no quota word, no reset) hands the call on and benches the 5 min");
    process.env.AGY_STUB_RATE = "emma";
    const t0 = Date.now();
    const m2 = await inModule(() => generate("m2"));
    check("frank serves", m2.text === "reply from frank" && m2.attempts.join() === `${SECOND},${OWN}`, `${m2.text} / ${m2.attempts.join()}`);
    check("emma benched 5 min (±60 s)", near(end(emmaId), t0 + BENCH_MS), String((end(emmaId) ?? 0) - t0));
  }

  if (scenario === "single") {
    const userU = await prisma.user.create({ data: { email: "u@app.test" } });
    const emmaId = await addSecond(userU.id);
    const pool = (await logins.geminiCliLoginPool(true, userU.id)).map((l) => l.id).join();
    check("U's pool: emma alone (reserved for U)", pool === emmaId, pool);
    console.log("a pool of ONE login: nothing to hand over to — the 5-min bench, whatever the text");
    process.env.AGY_STUB_QUOTA = "emma";
    const t0 = Date.now();
    const err = await refused("single", userU.id);
    check("the call fails naming emma", err instanceof GeminiCliGenerationError && err.message.includes(SECOND), String(err));
    check("emma benched 5 min (±60 s), not until the reset", near(end(emmaId), t0 + BENCH_MS), String((end(emmaId) ?? 0) - t0));
    delete process.env.AGY_STUB_QUOTA;
    const before = end(emmaId);
    const ok = await generate("single-ok", userU.id);
    check("cleared: emma serves (benched, but the pool's only login)", ok.text === "reply from emma", ok.text);
    check("…and her bench is unchanged by the served call", end(emmaId) === before);
  }

  if (scenario === "share" || scenario === "load") {
    const emmaId = await addSecond();
    warmStub();
    await generate("warm"); // pool rows and cursor cached: the next picks are one synchronous step
    process.env.AGY_STUB_SLEEP = "0.8";
    fs.writeFileSync(logFile, "");

    if (scenario === "share") {
      console.log("two in-between calls sent together start on two logins (O3), not both on the next turn");
      const [c0, c1] = await Promise.all([generate("s0"), generate("s1")]);
      check("call 0 on the next-turn login (frank)", c0.text === "reply from frank" && c0.attempts.join() === OWN, `${c0.text} / ${c0.attempts.join()}`);
      check("call 1 on the other (emma)", c1.text === "reply from emma" && c1.attempts.join() === SECOND, `${c1.text} / ${c1.attempts.join()}`);
      const spans = sessions();
      check("their sessions overlapped", spans.length === 2 && overlaps(spans[0], spans[1]), JSON.stringify(spans.map((s) => [s.who, s.start, s.end])));
    } else {
      console.log("an in-between call starts on the login with fewer calls in flight; idle, on the next turn");
      const pinned = pin(FRANK, () => generate("pinned"));
      await sleep(100);
      check("the pinned call holds frank (the next-turn login)", load.geminiCliLoginLoad(FRANK) === 1 && load.geminiCliLoginLoad(emmaId) === 0);
      const between = await generate("between");
      check("an in-between call meanwhile runs on emma", between.text === "reply from emma" && between.attempts.join() === SECOND, `${between.text} / ${between.attempts.join()}`);
      check("the pinned call served on frank", (await pinned).text === "reply from frank");
      check("no hold left", noHolds([FRANK, emmaId]));
      const idle = await generate("idle");
      check("idle: the next-turn login (frank)", idle.text === "reply from frank" && idle.attempts.join() === OWN, `${idle.text} / ${idle.attempts.join()}`);

      console.log("three logins: a benched login is never the least-busy pick, idle or not");
      const lenaId = (await prisma.geminiCliLogin.create({ data: { email: "lena@example.test", tokenEnc: logins.sealCliToken(tokenFor("lena")) } })).id;
      logins.invalidateGeminiCliLoginCache();
      logins.benchGeminiCliLogin(FRANK, Date.now() + 60_000);
      const busy = pin(emmaId, () => generate("busy"));
      await sleep(100);
      const third = await generate("third");
      check("frank (next turn) benched, emma busy: lena serves", third.text === "reply from lena" && third.attempts[0] === "lena@example.test", `${third.text} / ${third.attempts.join()}`);
      await busy;
      check("no hold left on any of the three", noHolds([FRANK, emmaId, lenaId]));
    }
    check("no hold left at the end", noHolds([FRANK, emmaId]));
  }

  if (scenario === "reason") {
    const emmaId = await addSecond();
    const only = await prisma.user.create({ data: { email: OWN, appConfig: { create: { modelOverride: true, subscriptionOnlyOverride: true } } } });
    const { classifyFailure, quotaResetAt } = await import("../src/lib/concepts/concept-team-policy");
    let apiCalls = 0;
    const fakeAi = {
      models: { generateContent: async () => { apiCalls++; return { text: "api reply", candidates: [], usageMetadata: {} }; } },
    } as unknown as import("@google/genai").GoogleGenAI;
    const request = { contents: [{ role: "user", parts: [{ text: "reason" }] }], config: { systemInstruction: "Answer in one line." } };
    await inModule(() => generate("m1")); // frank's module: the next turn is emma's, so her weekly line leads
    console.log("subscriptionOnly through the real dispatcher: [emma weekly | frank 5-h window] keeps both lines (K2)");
    process.env.AGY_STUB_QUOTA = "emma";
    process.env.AGY_STUB_WINDOW = "frank";
    const now = Date.now();
    let thrown: unknown;
    try { await generateContentWithRetry(fakeAi, CLI_MODEL, request, () => {}, "Quota reason", only.id); } catch (err) { thrown = err; }
    const msg = thrown instanceof Error ? thrown.message : String(thrown);
    const grund = msg.split("Grund:")[1] ?? "";
    check("a SubscriptionOnlyError", thrown instanceof SubscriptionOnlyError, msg);
    check("both logins tried, emma first (Flash, then Argon)", of("reason") === "emma,emma,frank,frank", of("reason"));
    check("its „Grund:“ names both accounts and both resets",
      grund.includes(SECOND) && grund.includes(OWN) && grund.includes("Resets in 4d2h3m18s") && grund.includes("Resets in 2h3m18s"), grund);
    check("the team reads it as a quota wait", classifyFailure(thrown) === "quota", classifyFailure(thrown));
    check("…until the 5-h window's reset + 2 min, not the week's", near(quotaResetAt(thrown, now), now + WINDOW_MS, 1_000), String((quotaResetAt(thrown, now) ?? 0) - now));
    check("no API call (subscriptionOnly)", apiCalls === 0, String(apiCalls));
    check("no hold left", noHolds([FRANK, emmaId]));
  }

  if (scenario === "units") {
    console.log("the quota-text reader (gemini-cli-quota-text.ts)");
    check('resetInMs("Resets in 1d2h") = 93,600,000, any case', quota.resetInMs("Resets in 1d2h") === 93_600_000 && quota.resetInMs("RESETS IN 1D2H") === 93_600_000);
    check("the soonest of several; none → null", quota.resetInMs(`${WEEKLY} | ${WINDOW}`) === 7_398_000 && quota.resetInMs(CREDITS) === null);
    const lines = (t: string) => JSON.stringify(quota.loginLines(t));
    const two = "every Gemini-Abo login failed — Server-Login: a | emma@example.test: b", inner = "x (frank@example.test: a | b | emma@example.test: c)";
    check("a server-login label and an address: two lines", lines(two) === JSON.stringify(["Server-Login: a", "emma@example.test: b"]), lines(two));
    check("a \" | \" that opens no label stays in its line", lines(inner) === JSON.stringify(["frank@example.test: a | b", "emma@example.test: c)"]), lines(inner));
    check("a label cut by the length limit is no line of its own", quota.loginLines("every Gemini-Abo login failed — frank@example.test: a | emma@exa").length === 1);
    check("a one-login text without a label: no lines", quota.loginLines(WEEKLY).length === 0);
    check("rate limit: quota text, not out; credits: out", quota.isQuotaText(RATE) && !quota.isQuotaText(RATE, quota.QUOTA_OUT_WORDS) && quota.isQuotaText(CREDITS, quota.QUOTA_OUT_WORDS));

    console.log("loginQuotaBenchUntil: the reset + 2 min (at most a week), 30 min without one, nothing for a rate limit or auth");
    const now = Date.now();
    const until = (t: string) => logins.loginQuotaBenchUntil(t, now);
    check("weekly → +353,118,000; window → +7,518,000", until(WEEKLY) === now + WEEKLY_MS && until(WINDOW) === now + WINDOW_MS);
    check('"…quota reached. Resets in 9999h" → capped: +604,920,000', until("Individual quota reached. Resets in 9999h") === now + 604_920_000);
    check("credits (no reset) → +1,800,000", until(CREDITS) === now + NO_RESET_MS);
    check("a rate limit → undefined (5 min); a named reset wins", until(RATE) === undefined && until(`${RATE}. Resets in 1h`) === now + 3_720_000);
    check("agy's auth failure → undefined", until("Antigravity CLI error: authentication failed or timed out") === undefined);

    console.log("benches: never shortened; Settings › „KI“'s clear lifts a long one, keeps a 5-min one");
    logins.benchGeminiCliLogin("u-week", Date.now() + WEEKLY_MS);
    const week = end("u-week");
    logins.benchGeminiCliLogin("u-week");
    logins.benchFailedLogin("u-week", CREDITS, 2);
    check("a 5-min and a 30-min answer keep the weekly end", end("u-week") === week);
    logins.benchFailedLogin("u-one", WEEKLY, 1);
    check("a pool of one: a weekly text benches 5 min", near(end("u-one"), Date.now() + BENCH_MS, 5_000));
    logins.clearGeminiCliLoginBench("u-week");
    logins.clearGeminiCliLoginBench("u-one");
    check("clear lifts the weekly bench and keeps the 5-min one", end("u-week") === null && end("u-one") !== null && !logins.geminiCliLoginBenched("u-week"));
    check("a login never benched: null", end("never") === null);

    console.log("orderLogins: benched logins soonest-free first when told their ends");
    const pool = ["a", "b", "c"].map((id) => ({ id }));
    const ends: Record<string, number> = { b: 200, c: 100 };
    const order = (benchEnd?: (id: string) => number) => logins.orderLogins(pool, "a", (id) => id in ends, undefined, benchEnd).map((l) => l.id).join();
    check("without ends: rotation order (today's)", order() === "a,b,c", order());
    check("with ends: c (sooner) before b", order((id) => ends[id]) === "a,c,b", order((id) => ends[id]));
    const ord = (e: Record<string, number>) => logins.orderLogins(pool, "a", (id) => id in e, "c", (id) => e[id]).map((l) => l.id).join();
    check("the avoided login goes behind a 5-min bench, ahead of a reset's", ord({ b: now + BENCH_MS }) === "a,b,c" && ord({ b: now + WEEKLY_MS }) === "a,c,b");

    console.log("gemini-cli-load.ts: holds, idempotent releases, the least-busy pick");
    const ra = load.holdGeminiCliLogin("a");
    load.holdGeminiCliLogin("a");
    const rb = load.holdGeminiCliLogin("b");
    check("loads counted", load.geminiCliLoginLoad("a") === 2 && load.geminiCliLoginLoad("b") === 1 && load.geminiCliLoginLoad("c") === 0);
    check("least busy: c; c skipped: b; all skipped: null",
      load.leastBusyLogin(pool, () => false)?.id === "c" && load.leastBusyLogin(pool, (id) => id === "c")?.id === "b" && load.leastBusyLogin(pool, () => true) === null);
    ra();
    ra();
    rb();
    check("a release counts once", load.geminiCliLoginLoad("a") === 1 && load.geminiCliLoginLoad("b") === 0);
    check("a tie goes to the first in turn order", load.leastBusyLogin([{ id: "b" }, { id: "c" }], () => false)?.id === "b");

    console.log("the admin route clears a long bench on „Token manuell ersetzen“, „Aktivieren“ and „Wiederherstellen“");
    const route = fs.readFileSync(path.join(process.cwd(), "src", "app", "api", "admin", "cli-logins", "route.ts"), "utf8").replace(/\s+/g, " ");
    const replaceAt = route.indexOf('action === "replace_token"');
    const enableAt = route.indexOf('action === "set_enabled"');
    const deleteAt = route.indexOf('action === "delete"');
    const restoreAt = route.indexOf('action === "restore_builtin")', route.indexOf('action === "remove_builtin"'));
    const wired = 'if (!updated.count) return fail("Unbekannter Login.", 404); clearGeminiCliLoginBench(id); }';
    check("replace_token: cleared after its update succeeded", route.slice(replaceAt, enableAt).includes(wired));
    check("set_enabled: cleared after its update succeeded", route.slice(enableAt, deleteAt).includes(wired));
    check("restore_builtin: the server login's bench", route.slice(restoreAt).includes('if (action === "restore_builtin") clearGeminiCliLoginBench(BUILTIN_LOGIN_ID);'));
  }

  fs.rmSync(stubDir, { recursive: true, force: true });
  await prisma.$disconnect().catch(() => {});
  process.exit(failures ? 1 : 0);
}

const scenarioArg = process.argv[2] as Scenario | undefined;
if (scenarioArg) {
  child(scenarioArg).catch((err) => { console.error(err); process.exit(1); });
} else {
  const self = fileURLToPath(import.meta.url);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cli-logins-quota-test-"));
  let failed = 0;
  try {
    // The real schema, pushed once; every scenario runs on its own copy. `--url` overrides
    // prisma.config.ts, so no env of the developer's can aim this at a database that matters.
    const template = path.join(dir, "template.db");
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${template}`], { stdio: "pipe" });
    if (spawnSync("bash", ["-c", "command -v grep && command -v cut"], { stdio: "pipe" }).status !== 0) {
      throw new Error("the stub needs grep and cut on PATH");
    }
    for (const scenario of SCENARIOS) {
      const db = path.join(dir, `${scenario}.db`);
      fs.copyFileSync(template, db);
      const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: `file:${db}` };
      // src/lib/db.ts would pick libSQL — i.e. production — over the file.
      delete env.TURSO_DATABASE_URL;
      delete env.TURSO_AUTH_TOKEN;
      console.log(`\n[${scenario}]`);
      const res = spawnSync("npx", ["tsx", self, scenario], { stdio: "inherit", env });
      if (res.status !== 0) failed++;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failed) { console.error(`\n${failed} quota/load scenario(s) FAILED`); process.exit(1); }
  console.log("\nall Gemini-Abo quota and load checks passed");
}
