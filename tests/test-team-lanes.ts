// @suite teamlanes
/**
 * Konzept-Lernen team lanes on the Gemini-Abo — run with `npm run test:teamlanes`.
 *
 * What this exists to pin: the additive options of the llm layer the team engine drives
 * its lanes with (docs/concepts-team.md › "Abo-Lanes"). Each is a no-op for v1, which
 * passes none of them, so nothing else would notice if one of them broke:
 *
 *   1. `withGeminiCliLogin` starts every call of a lane on its login WITHOUT moving the
 *      rotation cursor — v1's module order stays what it would have been without the
 *      lane — and changes nothing else: failover and bench, `avoidLogin`, and the
 *      account's own pool (a pin can never reach a login outside it);
 *   2. a pinned call still queues in its login's `withAgySessionGate`, pinned or not,
 *      while lanes on two logins run side by side;
 *   3. `geminiCliLoginBenched` answers what the dispatcher's bench decided;
 *   4. `timeoutMin` reaches agy's `--print-timeout` from every layer, and without it the
 *      argv is byte-identical to the one every v1 call has always spawned;
 *   5. `generateContentWithRetry`'s opts: `onServed` reports what served — the Abo, the
 *      API, the Abo's and Muse's API fallbacks — with its tokens, exactly when the
 *      comparison lane hears it; `avoidLogin` goes last; `noTimeoutRetry` skips the
 *      fresh-session retry; a pin never lets an account past the Abo gate (root rule 2);
 *      `flashFloor` raises the base, and a failure goes to the queue, never the API.
 *
 * A stub `agy` on PATH (the test:clilogins trick; tests/team-lanes-stub.ts) logs who served (the
 * token in its $HOME), the prompt's last line, its session span and its argv with the prompt masked.
 * Every scenario child deletes GEMINI_CLI_SESSIONS_PER_LOGIN (P9i): the gate is one session per login
 * under `npm run test:teamlanes` too, whatever the shell exports.
 * A throwaway SQLite (`prisma db push`) holds users, login rows and the cursor. A fake
 * GoogleGenAI stands in for the API. No LLM calls, no quota, no network. One child
 * process per scenario: pool, cursor, bench and access caches are module-level.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STUB } from "./team-lanes-stub";

type Scenario = "argv" | "pin" | "gate" | "dispatch";
const SCENARIOS: Scenario[] = ["argv", "pin", "gate", "dispatch"];

const OWN = "frank@example.test";
const SECOND = "emma@example.test";
const THIRD = "lena@example.test";
/** On the subscription allowlist too, but without subscriptionOnly: its failures fall back. */
const BILLED_ABO = "max@example.test";
/** A concrete Abo id the upgrade map does not know, so no catalogue read gets in the way. */
const CLI_MODEL = "gemini-cli-3.6-flash";
const tokenFor = (who: string) => JSON.stringify({ auth_method: "stub", id_token: "x", token: who });

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function child(scenario: Scenario) {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-lanes-stub-"));
  fs.writeFileSync(path.join(stubDir, "agy"), STUB, { mode: 0o755 });
  const logFile = path.join(stubDir, "sessions.log");
  fs.writeFileSync(logFile, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape: the own login is a token file (→ ephemeral home), no keychain, no
  // relay, token logins forced on (the stub does not care about keychains). Set
  // BEFORE the imports.
  process.env.GEMINI_CLI_OAUTH_CREDS = tokenFor("frank");
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  process.env.GEMINI_CLI_TOKEN_LOGINS = "1";
  process.env.GEMINI_SUBSCRIPTION_EMAILS = `${OWN},${BILLED_ABO}`;
  process.env.NEXTAUTH_SECRET = "test-secret-for-team-lanes";
  for (const k of ["GEMINI_CLI_MODEL_FLASH", "GEMINI_CLI_MODEL_PRO", "GEMINI_CLI_SESSIONS_PER_LOGIN", "META_MODEL_API_KEY", "AGY_STUB_FAIL", "AGY_STUB_TIMEOUT", "AGY_STUB_500", "AGY_STUB_SLEEP"]) delete process.env[k];

  const { prisma } = await import("../src/lib/db");
  const logins = await import("../src/lib/llm/gemini-cli-logins");
  const agent = await import("../src/lib/llm/gemini-cli-agent");
  const { runAgy } = await import("../src/lib/llm/gemini-cli-process");
  const { GEMINI_CLI_EFFORT, geminiCliApiFallbackModel } = await import("../src/lib/llm/gemini-cli-models");
  const { generateContentWithRetry, SubscriptionOnlyError } = await import("../src/lib/llm/gemini-retry");
  const { GeminiCliFloorError } = await import("../src/lib/llm/gemini-cli-catalogue");
  const { classifyFailure } = await import("../src/lib/concepts/concept-team-policy");
  const { runInLane } = await import("../src/lib/llm/compare-lanes");
  type LaneCall = import("../src/lib/llm/compare-models").LaneCall;
  type Served = LaneCall & { inputTokens?: number; outputTokens?: number };

  const sessions = () =>
    fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((line) => {
      const [who, prompt, start, end, argv] = line.split("|");
      return { who, prompt, start: Number(start), end: Number(end), argv: (argv ?? "").trim() };
    });
  const of = (prompt: string) => sessions().filter((s) => s.prompt === prompt);
  const generate = async (
    prompt: string,
    opts: { avoidLogin?: string; onQueued?: (login: string | null) => void; userId?: string | null; timeoutMin?: number } = {},
  ) => {
    const attempts: (string | null)[] = [];
    const res = await agent.geminiCliGenerate(CLI_MODEL, { prompt, systemInstruction: "", attachments: [] }, undefined, {
      onAttempt: (a) => attempts.push(a.login), avoidLogin: opts.avoidLogin, onQueued: opts.onQueued, userId: opts.userId, timeoutMin: opts.timeoutMin,
    });
    return { text: res.text, attempts };
  };
  const pin = logins.withGeminiCliLogin;
  const inModule = logins.withGeminiCliModuleRotation;
  const cursor = async () => (await prisma.globalConfig.findUnique({ where: { id: "global" } }))?.cliLoginCursor ?? null;
  /** A stored login, as Settings › „KI“ adds one: the pool is re-read on the next call. */
  const addLogin = async (email: string, who: string, ownerUserId: string | null = null) => {
    const row = await prisma.geminiCliLogin.create({ data: { email, tokenEnc: logins.sealCliToken(tokenFor(who)), ownerUserId } });
    logins.invalidateGeminiCliLoginCache();
    return row.id;
  };
  const addUser = (email: string, cfg: { modelOverride?: boolean; subscriptionOnlyOverride?: boolean } = {}) =>
    prisma.user.create({ data: { email, appConfig: { create: cfg } } });
  const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));
  /** The argv every v1 spawn has had since the print timeout exists, prompt masked. */
  const v1Argv = (model: string[], timeout = "30m") =>
    ["-p", "<prompt>", ...model, "--output-format", "json", "--print-timeout", timeout, "--log-file", os.devNull].join(" ");
  const split = ["--model", "gemini-3.6-flash", "--effort", GEMINI_CLI_EFFORT];

  /** Stands in for the Gemini API: counts calls and reports fixed usage. */
  let apiCalls = 0;
  const fakeAi = {
    models: {
      generateContent: async () => {
        apiCalls++;
        return { text: "api reply", candidates: [], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 7, thoughtsTokenCount: 3 } };
      },
    },
  } as unknown as import("@google/genai").GoogleGenAI;
  const request = (text: string) => ({ contents: [{ role: "user", parts: [{ text }] }], config: { systemInstruction: "Answer in one line." } });
  const dispatch = (model: string, text: string, userId: string, opts?: Parameters<typeof generateContentWithRetry>[7]) =>
    generateContentWithRetry(fakeAi, model, request(text), () => {}, "Team lanes", userId, undefined, opts);

  if (scenario === "argv") {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-lanes-work-"));
    const spec = { base: "gemini-3.6-flash", effort: GEMINI_CLI_EFFORT };
    const last = () => sessions().at(-1)?.argv ?? "";

    console.log("without a deadline, runAgy spawns the argv every v1 call has always had");
    await runAgy("split", spec, "split", workDir, workDir);
    check("split form", last() === v1Argv(split), last());
    await runAgy("fused", spec, "fused", workDir, workDir);
    check("fused form", last() === v1Argv(["--model", `gemini-3.6-flash-${GEMINI_CLI_EFFORT}`]), last());
    await runAgy("bare", spec, "bare", workDir, workDir);
    check("bare form", last() === v1Argv(["--model", "gemini-3.6-flash"]), last());

    console.log("timeoutMin moves --print-timeout and nothing else");
    await runAgy("split", spec, "t7", workDir, workDir, 7);
    check("7 → 7m", last() === v1Argv(split, "7m"), last());
    await runAgy("split", spec, "t4.2", workDir, workDir, 4.2);
    check("a fraction rounds UP to whole minutes (4.2 → 5m: a Go duration needs its unit)", last() === v1Argv(split, "5m"), last());
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      await runAgy("split", spec, `bad-${bad}`, workDir, workDir, bad);
      check(`${bad} is no deadline → the default 30m`, last() === v1Argv(split), last());
    }

    console.log("…reaching it through the Abo dispatcher");
    const plain = await generate("agent-default");
    check("geminiCliGenerate without timeoutMin: the v1 argv", of("agent-default")[0]?.argv === v1Argv(split) && plain.text === "reply from frank",
      of("agent-default")[0]?.argv);
    await generate("agent-9", { timeoutMin: 9 });
    check("geminiCliGenerate({ timeoutMin: 9 }) → 9m", of("agent-9")[0]?.argv === v1Argv(split, "9m"), of("agent-9")[0]?.argv);

    console.log("…and through generateContentWithRetry");
    const user = await addUser(OWN, { modelOverride: true });
    const res = await dispatch(CLI_MODEL, "retry-12", user.id, { timeoutMin: 12 });
    check("opts.timeoutMin: 12 → 12m", of("retry-12")[0]?.argv === v1Argv(split, "12m") && res.text === "reply from frank", of("retry-12")[0]?.argv);
    const v1 = await dispatch(CLI_MODEL, "retry-v1", user.id);
    check("a v1 call (no opts at all) → the v1 argv", of("retry-v1")[0]?.argv === v1Argv(split) && v1.text === "reply from frank", of("retry-v1")[0]?.argv);
    fs.rmSync(workDir, { recursive: true, force: true });
  }

  if (scenario === "pin") {
    const emmaId = await addLogin(SECOND, "emma");
    const lenaId = await addLogin(THIRD, "lena");
    // Shared pool in rotation order: builtin (frank), emma, lena.

    console.log("a pinned lane runs every call on its login and never moves the cursor");
    const lane = await pin(lenaId, async () => [await generate("lane-a"), await generate("lane-b")]);
    check("both calls on the pinned login", lane.every((c) => c.text === "reply from lena"), lane.map((c) => c.text).join(" / "));
    check("announced on that account", lane.every((c) => c.attempts.join() === THIRD), lane.map((c) => c.attempts.join()).join(" / "));
    check("the second login pinned: served there", (await pin(emmaId, () => generate("lane-emma"))).text === "reply from emma");
    check("the own login pinned: served there", (await pin(logins.BUILTIN_LOGIN_ID, () => generate("lane-own"))).text === "reply from frank");
    check("the cursor was never touched", (await cursor()) === null, String(await cursor()));

    console.log("v1's module order is exactly what it would have been without the lanes");
    const order: string[] = [];
    order.push((await inModule(() => generate("m1"))).text);
    await pin(lenaId, () => generate("lane-between"));
    order.push((await inModule(() => generate("m2"))).text);
    await pin(emmaId, () => generate("lane-between-2"));
    order.push((await inModule(() => generate("m3"))).text);
    order.push((await inModule(() => generate("m4"))).text);
    check("frank, emma, lena, frank", order.join() === "reply from frank,reply from emma,reply from lena,reply from frank", order.join());
    check("the cursor is on the last module's login", (await cursor()) === logins.BUILTIN_LOGIN_ID, String(await cursor()));

    console.log("a pin inside a module takes no turn of its own");
    const nested = await inModule(() => pin(emmaId, () => generate("nested")));
    check("served on the pin", nested.text === "reply from emma", nested.text);
    check("the module's turn was not claimed (cursor unchanged)", (await cursor()) === logins.BUILTIN_LOGIN_ID, String(await cursor()));

    console.log("a pin picks where the order starts — nothing else");
    check("a login no pool knows: the pool's first, no error", (await pin("gone", () => generate("gone"))).text === "reply from frank");
    const avoided = await pin(emmaId, () => generate("avoid", { avoidLogin: emmaId }));
    check("avoidLogin on the pinned login: it goes last, the next in rotation serves",
      avoided.text === "reply from lena" && avoided.attempts[0] === THIRD, `${avoided.text} / ${avoided.attempts.join()}`);

    console.log("failover and bench are the dispatcher's, pinned or not");
    process.env.AGY_STUB_FAIL = "emma";
    const failed = await pin(emmaId, () => generate("fail"));
    check("the pinned login failed fast and handed the call on", failed.text === "reply from lena" && failed.attempts.join() === `${SECOND},${THIRD}`,
      `${failed.text} / ${failed.attempts.join()}`);
    check("geminiCliLoginBenched: the failed login is benched", logins.geminiCliLoginBenched(emmaId));
    check("…the one that served is not", !logins.geminiCliLoginBenched(lenaId) && !logins.geminiCliLoginBenched(logins.BUILTIN_LOGIN_ID));
    check("…nor a login nobody ever tried", !logins.geminiCliLoginBenched("never-tried"));
    delete process.env.AGY_STUB_FAIL;
    const benched = await pin(emmaId, () => generate("benched"));
    check("a pin on a benched login starts elsewhere (why a lane waits out the bench)",
      benched.text === "reply from lena" && !of("benched").some((s) => s.who === "emma"), `${benched.text} / ${of("benched").map((s) => s.who)}`);
    check("the cursor never moved through any of it", (await cursor()) === logins.BUILTIN_LOGIN_ID, String(await cursor()));

    console.log("a pin never leaves the account's pool");
    const [anna, ben] = await Promise.all([addUser("anna@app.test"), addUser("ben@app.test")]);
    const annaLogin = await addLogin("anna.abo@example.test", "anna", anna.id);
    await addLogin("anna.abo2@example.test", "anna2", anna.id);
    const annas = await pin(lenaId, () => generate("anna-pinned-shared", { userId: anna.id }));
    check("an account owning logins pinned to a shared one: served by its own", annas.text === "reply from anna", annas.text);
    const bens = await pin(annaLogin, () => generate("ben-pinned-foreign", { userId: ben.id }));
    check("an account pinned to someone else's reserved login: never served there",
      bens.text === "reply from frank" && !of("ben-pinned-foreign").some((s) => s.who === "anna"), bens.text);
    const annaCfg = await prisma.appConfig.findUnique({ where: { userId: anna.id } });
    check("the owning account's own cursor did not move either", (annaCfg?.cliLoginCursor ?? null) === null, String(annaCfg?.cliLoginCursor));
  }

  if (scenario === "gate") {
    const emmaId = await addLogin(SECOND, "emma");
    process.env.AGY_STUB_SLEEP = "0.6";
    const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
    // macOS vets a new executable on its first run (0.2–0.9 s, concurrent first runs
    // wait together): paid here, off the clock. `models` is not logged.
    execFileSync("agy", ["models"], { stdio: "ignore", env: { ...process.env, HOME: stubDir } });

    console.log("two lanes on ONE login never hold two sessions at once");
    const queuedOn: (string | null)[] = [];
    const [a, b] = await Promise.all([
      pin(emmaId, () => generate("same-1", { onQueued: (l) => queuedOn.push(l) })),
      pin(emmaId, () => generate("same-2", { onQueued: (l) => queuedOn.push(l) })),
    ]);
    const same = sessions();
    check("both served on the pinned login", a.text === "reply from emma" && b.text === "reply from emma", `${a.text} / ${b.text}`);
    check("their sessions did not overlap", same.length === 2 && !overlaps(same[0], same[1]), JSON.stringify(same.map((s) => [s.start, s.end])));
    check("exactly one reported waiting, on that account", queuedOn.length === 1 && queuedOn[0] === SECOND, JSON.stringify(queuedOn));

    console.log("a lane and a v1 module on the same login queue behind each other");
    fs.writeFileSync(logFile, "");
    const [mod, laneCall] = await Promise.all([
      inModule(() => generate("v1-module")),
      pin(logins.BUILTIN_LOGIN_ID, () => generate("lane-own")),
    ]);
    const own = sessions();
    check("both on the own login (the module's first turn, the lane's pin)", mod.text === "reply from frank" && laneCall.text === "reply from frank",
      `${mod.text} / ${laneCall.text}`);
    check("one session after the other", own.length === 2 && !overlaps(own[0], own[1]), JSON.stringify(own.map((s) => [s.start, s.end])));

    console.log("lanes on two logins run side by side");
    fs.writeFileSync(logFile, "");
    const t0 = Date.now();
    await Promise.all([pin(logins.BUILTIN_LOGIN_ID, () => generate("side-own")), pin(emmaId, () => generate("side-emma"))]);
    const wall = Date.now() - t0;
    const side = sessions();
    check("one session per login", side.map((s) => s.who).sort().join() === "emma,frank", side.map((s) => s.who).join());
    check("their sessions overlapped", side.length === 2 && overlaps(side[0], side[1]), JSON.stringify(side.map((s) => [s.who, s.start, s.end])));
    const backToBack = side.reduce((ms, s) => ms + s.end - s.start, 0);
    check(`the wall clock is one session, not two (${wall} ms; back to back ${backToBack} ms)`, side.length === 2 && wall < backToBack);
  }

  if (scenario === "dispatch") {
    const emmaId = await addLogin(SECOND, "emma");
    const only = await addUser(OWN, { modelOverride: true, subscriptionOnlyOverride: true });
    const listen = () => {
      const heard: Served[] = [];
      return { heard, onServed: (c: Served) => heard.push(c) };
    };

    console.log("onServed reports the Abo call — model, account, tokens — as the comparison lane hears it");
    const abo = listen();
    const lane = { group: "team-lanes", calls: [] as LaneCall[] };
    const res = await runInLane(lane, () => pin(emmaId, () => dispatch(CLI_MODEL, "abo", only.id, { onServed: abo.onServed, timeoutMin: 6 })));
    const h = abo.heard[0];
    check("served on the pinned login", res.text === "reply from emma", res.text);
    check("heard exactly once", abo.heard.length === 1, JSON.stringify(abo.heard));
    check("provider abo, the served selection, the account",
      h?.provider === "abo" && h.served === `gemini-3.6-flash-${GEMINI_CLI_EFFORT}` && h.requested === CLI_MODEL && h.login === SECOND && h.step === "Team lanes",
      JSON.stringify(h));
    check("with the tokens agy reported", h?.inputTokens === 10 && h.outputTokens === 5, JSON.stringify(h));
    const noted = lane.calls[0];
    check("the comparison lane heard the same call, without the tokens", lane.calls.length === 1 &&
      (["step", "requested", "served", "provider", "login"] as const).every((k) => noted[k] === h?.[k]) && !("inputTokens" in noted),
      JSON.stringify(lane.calls));
    check("timeoutMin reached agy", of("abo")[0]?.argv === v1Argv(split, "6m"), of("abo")[0]?.argv);

    console.log("avoidLogin: the avoided login goes last, even pinned");
    const avoid = listen();
    await pin(emmaId, () => dispatch(CLI_MODEL, "avoid", only.id, { avoidLogin: emmaId, onServed: avoid.onServed }));
    check("served by the other account", avoid.heard[0]?.login === OWN && of("avoid").every((s) => s.who === "frank"), JSON.stringify(avoid.heard));

    console.log("noTimeoutRetry: a timeout is the queue's to retry, not the dispatcher's");
    process.env.AGY_STUB_TIMEOUT = "emma";
    const retried = await pin(emmaId, () => dispatch(CLI_MODEL, "timeout-retried", only.id));
    check("without it (subscriptionOnly): a fresh session on the other account serves",
      retried.text === "reply from frank" && of("timeout-retried").map((s) => s.who).join() === "emma,frank",
      `${retried.text} / ${of("timeout-retried").map((s) => s.who)}`);
    const flagged = listen();
    let thrown: unknown;
    try {
      await pin(emmaId, () => dispatch(CLI_MODEL, "timeout-flagged", only.id, { noTimeoutRetry: true, onServed: flagged.onServed }));
    } catch (err) { thrown = err; }
    check("with it: SubscriptionOnlyError naming the timeout (classifyFailure's input)",
      thrown instanceof SubscriptionOnlyError && /timed out/i.test(errText(thrown)), errText(thrown));
    check("exactly one session ran", of("timeout-flagged").length === 1, JSON.stringify(of("timeout-flagged")));
    check("nothing was reported served", flagged.heard.length === 0);
    check("a timeout benches nobody", !logins.geminiCliLoginBenched(emmaId));
    delete process.env.AGY_STUB_TIMEOUT;

    console.log("onServed on the API: the model that billed, tokens as metering sums them");
    const api = listen();
    const before = apiCalls;
    const viaApi = await dispatch("gemini-flash-latest", "api", only.id, { onServed: api.onServed });
    check("the API served", viaApi.text === "api reply" && apiCalls === before + 1 && of("api").length === 0);
    check("provider api, requested = served", api.heard.length === 1 && api.heard[0].provider === "api" &&
      api.heard[0].requested === "gemini-flash-latest" && api.heard[0].served === "gemini-flash-latest", JSON.stringify(api.heard));
    check("input 12, output 7 + 3 thoughts", api.heard[0]?.inputTokens === 12 && api.heard[0]?.outputTokens === 10, JSON.stringify(api.heard[0]));

    console.log("a fallback is reported as what served it, never as what was asked for");
    const muse = listen();
    await dispatch("muse-spark-1.3-contributor", "muse", only.id, { onServed: muse.onServed });
    check("Muse without a key → the API served, and says so",
      muse.heard.length === 1 && muse.heard[0].provider === "api" && muse.heard[0].requested === "muse-spark-1.3-contributor" &&
      muse.heard[0].served === "gemini-pro-latest", JSON.stringify(muse.heard));
    const billed = await addUser(BILLED_ABO, { modelOverride: true });
    process.env.AGY_STUB_FAIL = "frank,emma";
    const fell = listen();
    const fallback = await pin(emmaId, () => dispatch(CLI_MODEL, "abo-down", billed.id, { onServed: fell.onServed }));
    check("every login down, no subscriptionOnly → the API served",
      fallback.text === "api reply" && of("abo-down").length === 2, `${fallback.text} / ${of("abo-down").length} session(s)`);
    check("…reported as the API, with the tier's fallback model",
      fell.heard.length === 1 && fell.heard[0].provider === "api" && fell.heard[0].requested === CLI_MODEL &&
      fell.heard[0].served === geminiCliApiFallbackModel(CLI_MODEL), JSON.stringify(fell.heard));
    delete process.env.AGY_STUB_FAIL;

    console.log("flashFloor: the floor's base runs; a model failure goes back to the queue");
    const fl = listen();
    const F = { flashFloor: "gemini-3.8-flash" } as const;
    await pin(emmaId, () => dispatch(CLI_MODEL, "floor", billed.id, { ...F, onServed: fl.onServed }));
    check("a 3.6 id runs the floor in v1's argv", of("floor")[0]?.argv === v1Argv(["--model", "gemini-3.8-flash", "--effort", GEMINI_CLI_EFFORT]) &&
      fl.heard[0]?.served === `gemini-3.8-flash-${GEMINI_CLI_EFFORT}`, of("floor")[0]?.argv);
    process.env.AGY_STUB_500 = "frank,emma";
    const api0 = apiCalls;
    let fe: unknown;
    try { await pin(emmaId, () => dispatch(CLI_MODEL, "fdown", billed.id, F)); } catch (err) { fe = err; }
    check("both logins fail: GeminiCliFloorError, transient, no API call (v1: „abo-down“)",
      fe instanceof GeminiCliFloorError && apiCalls === api0 && of("fdown").length === 2 && classifyFailure(fe) === "transient", errText(fe));
    delete process.env.AGY_STUB_500;

    console.log("a pin never lets an account past the Abo gate (root rule 2)");
    const outsider = await addUser("sam@example.test", { modelOverride: true });
    const out = listen();
    await pin(logins.BUILTIN_LOGIN_ID, () => dispatch(CLI_MODEL, "outsider", outsider.id, { onServed: out.onServed }));
    check("no agy session for an account off the allowlist", of("outsider").length === 0, JSON.stringify(of("outsider")));
    check("the API served it, reported as such", out.heard[0]?.provider === "api", JSON.stringify(out.heard));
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-lanes-test-"));
  let failed = 0;
  try {
    // The real schema, pushed once; every scenario runs on its own copy. `--url`
    // overrides prisma.config.ts, so no env of the developer's can aim this at a
    // database that matters.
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
  if (failed) { console.error(`\n${failed} team-lane scenario(s) FAILED`); process.exit(1); }
  console.log("\nall team-lane checks passed");
}
