// @suite clilogins
/**
 * Gemini-Abo login pool + rotation tests — run with `npm run test:clilogins`.
 *
 * What this exists to pin (src/lib/llm/gemini-cli-logins.ts, and the pool half of
 * geminiCliGenerate in src/lib/llm/gemini-cli-agent.ts):
 *
 *   1. ONE MODULE, ONE TURN — consecutive modules alternate own login → second
 *      account → own login, every call inside a module stays on its turn, and
 *      the parallel modules of a split upload take different turns;
 *   2. between modules a call runs on the login whose turn is NEXT, without
 *      moving the cursor;
 *   3. a login that fails FAST hands the call on and is benched — on agy's real
 *      auth message, "authentication failed or timed out", which a timeout
 *      regex would have kept from failing over; a timeout, a user stop and a
 *      NUL in the prompt (dropped before the spawn) never fail over;
 *   4. a stored login runs in its OWN home: its token, its account;
 *   5. catalogues are per login;
 *   6. no stored login = the old path (no turn claimed, no account named), and
 *      the rows stay out wherever token logins cannot serve;
 *   7. the paste check refuses the two wrong token files that each cost a live
 *      deploy, and the refactored uni-crypto still opens TraiNex passwords;
 *   8. every prompt agy is given opens with NO_SHELL_NOTE, on every login;
 *   9. a row with the server login's address SUPERSEDES it (Settings › „KI“ renewal;
 *      pause, delete and Entfernen: test:cliflow).
 *
 * A stub `agy` on PATH (tests/cli-logins-stub.ts) stands in for the CLI (the test:cliserial trick) and
 * tells logins apart by the token file createCliHome wrote into its $HOME. A
 * throwaway SQLite (`prisma db push`, the test:heartbeat trick) holds the rows
 * and the cursor, so the compare-and-set runs against a real database. No LLM
 * calls, no quota, no network. One child process per scenario: pool, cursor,
 * bench and catalogue caches are module-level and deliberately sticky.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STUB } from "./cli-logins-stub";

type Scenario = "tokens" | "own-only" | "rotation" | "parallel" | "accounts" | "failover" | "timeout" | "gate" | "supersede";
const SCENARIOS: Scenario[] = ["tokens", "own-only", "rotation", "parallel", "accounts", "failover", "timeout", "gate", "supersede"];

const OWN = "frank@example.test";
const SECOND = "emma@example.test";
/** The shape of agy's Linux token file; `token` is what the stub reads back. */
const tokenFor = (who: string) => JSON.stringify({ auth_method: "stub", id_token: "x", token: who });

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function child(scenario: Scenario) {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-logins-stub-"));
  fs.writeFileSync(path.join(stubDir, "agy"), STUB, { mode: 0o755 });
  const logFile = path.join(stubDir, "sessions.log");
  fs.writeFileSync(logFile, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape: the deployment's own login is a token file (→ ephemeral home),
  // no keychain, no relay. Set BEFORE the imports; .env's values are overridden.
  process.env.GEMINI_CLI_OAUTH_CREDS = tokenFor("frank");
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  process.env.GEMINI_SUBSCRIPTION_EMAILS = OWN;
  process.env.NEXTAUTH_SECRET = "test-secret-for-cli-logins";
  delete process.env.UNI_PORTAL_SECRET;
  delete process.env.GEMINI_CLI_MODEL_FLASH;
  delete process.env.GEMINI_CLI_MODEL_PRO;
  for (const k of ["GEMINI_CLI_SESSIONS_PER_LOGIN", ...Object.keys(process.env).filter((e) => e.startsWith("AGY_STUB_") && e !== "AGY_STUB_LOG")]) delete process.env[k];
  // Token logins only serve on Linux; on a Mac they are exercised by forcing
  // them on — the stub does not care about keychains.
  process.env.GEMINI_CLI_TOKEN_LOGINS = scenario === "gate" ? "0" : "1";

  const { prisma } = await import("../src/lib/db");
  const logins = await import("../src/lib/llm/gemini-cli-logins");
  const store = await import("../src/lib/llm/gemini-cli-logins-store");
  const { geminiCliLoginsView } = await import("../src/lib/llm/gemini-cli-logins-view");
  const viewNow = () => geminiCliLoginsView({ configured: true, source: "token" });
  const agent = await import("../src/lib/llm/gemini-cli-agent");
  const { checkGeminiCliLogin } = await import("../src/lib/llm/gemini-cli-check");
  const { resolveGeminiCliSpec } = await import("../src/lib/llm/gemini-cli-catalogue");
  const { GeminiCliGenerationError } = await import("../src/lib/llm/gemini-cli-runtime");
  const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");

  const sessions = () =>
    fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((line) => {
      const [who, active, model, prompt, start, end, head] = line.split("|");
      return { who, active, model, prompt, start: Number(start), end: Number(end), head };
    });
  const generate = async (
    prompt: string,
    opts: { throwIfCancelled?: () => Promise<void>; avoidLogin?: string; onQueued?: (login: string | null) => void; onStarted?: (login: string | null) => void; userId?: string | null } = {},
  ) => {
    const attempts: (string | null)[] = [];
    const res = await agent.geminiCliGenerate(
      // A concrete id the upgrade map does not know, so it never consults the
      // catalogue (test:catalogue pins that). NOT gemini-cli-3.1-pro-high:
      // that retired id is upgraded to the floating Pro alias and would put
      // catalogue reads — and their per-login cache — in the way.
      "gemini-cli-3.6-flash",
      { prompt, systemInstruction: "", attachments: [] },
      opts.throwIfCancelled,
      { onAttempt: (a) => attempts.push(a.login), avoidLogin: opts.avoidLogin, onQueued: opts.onQueued, onStarted: opts.onStarted, userId: opts.userId },
    );
    return { res, attempts };
  };
  const inModule = <T>(run: () => Promise<T>) => logins.withGeminiCliModuleRotation(run);
  const cursor = async () => (await prisma.globalConfig.findUnique({ where: { id: "global" } }))?.cliLoginCursor ?? null;
  const addSecond = async () =>
    (await prisma.geminiCliLogin.create({ data: { email: SECOND, tokenEnc: logins.sealCliToken(tokenFor("emma")) } })).id;
  const ids = async (userId?: string | null) => (await logins.geminiCliLoginPool(true, userId)).map((l) => l.id).join(",");
  // Outcome stamps are fire-and-forget on the dispatch path.
  const settle = () => new Promise((r) => setTimeout(r, 250));
  const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

  if (scenario === "tokens") {
    console.log("the paste check lets agy's Linux token file through, raw or base64");
    const raw = tokenFor("emma");
    const asRaw = logins.normalizeCliToken(raw);
    check("raw JSON is kept verbatim", asRaw.ok && asRaw.token === raw);
    const asB64 = logins.normalizeCliToken(`  ${Buffer.from(raw).toString("base64")}\n`);
    check("base64 of it (with the paste's whitespace) unwraps to the same file", asB64.ok && asB64.token === raw);

    console.log("…and refuses the two wrong files that each cost a live deploy");
    const keychain = logins.normalizeCliToken("go-keyring-base64:ZXlKaGJHY2lPaUpTVXpJMU5pSXNJbXRw");
    check("the macOS keychain blob (not JSON)", !keychain.ok && /Schlüsselbund/.test(keychain.reason), JSON.stringify(keychain));
    const classic = logins.normalizeCliToken(JSON.stringify({ access_token: "a", refresh_token: "r", scope: "s", token_type: "Bearer" }));
    check("the classic Gemini CLI's oauth_creds.json", !classic.ok && /oauth_creds\.json/.test(classic.reason), JSON.stringify(classic));
    check("an empty paste", !logins.normalizeCliToken("   ").ok);
    check("a JSON array", !logins.normalizeCliToken("[1,2]").ok);

    console.log("addresses are normalised, non-addresses refused");
    check("trimmed + lowercased", logins.normalizeLoginEmail("  Emma.Baldauf@Example.TEST ") === "emma.baldauf@example.test");
    check("not an address → null", logins.normalizeLoginEmail("emma") === null && logins.normalizeLoginEmail(42) === null);

    console.log("a token is sealed under its OWN key domain — and TraiNex passwords still open");
    const { decryptSecret, encryptSecret } = await import("../src/lib/platform/uni-crypto");
    const sealed = logins.sealCliToken(raw);
    check("it opens under its domain", decryptSecret(sealed, "gemini-cli-login") === raw);
    let crossed = false;
    try { decryptSecret(sealed); crossed = true; } catch { /* the GCM tag refuses — the point */ }
    check("…and NOT under the TraiNex key", !crossed);
    // A password sealed before the domain parameter existed: its key derivation
    // re-done by hand, exactly as the old module wrote it.
    const legacyKey = createHash("sha256").update(`${process.env.NEXTAUTH_SECRET}:uni-portal-v1`).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", legacyKey, iv);
    const ct = Buffer.concat([cipher.update("hunter2", "utf8"), cipher.final()]);
    const legacy = ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
    check("a TraiNex password sealed by the old code still decrypts", decryptSecret(legacy) === "hunter2");
    check("encryptSecret still defaults to the TraiNex domain", decryptSecret(encryptSecret("x"), "uni-portal") === "x");

    console.log("rotation order");
    const ids = [logins.BUILTIN_LOGIN_ID, "a", "b"];
    check("no cursor yet → the own login", logins.nextLoginId(ids, null) === "builtin");
    check("builtin → a → b → builtin",
      logins.nextLoginId(ids, "builtin") === "a" && logins.nextLoginId(ids, "a") === "b" && logins.nextLoginId(ids, "b") === "builtin");
    check("a cursor on a removed login restarts at the own login", logins.nextLoginId(ids, "gone") === "builtin");
    check("an empty pool has no turn", logins.nextLoginId([], "a") === null);
    const pool = ids.map((id) => ({ id }));
    const order = (start: string, benched: string[] = [], avoid?: string) =>
      logins.orderLogins(pool, start, (id) => benched.includes(id), avoid).map((l) => l.id).join(",");
    check("an order starts at the turn and wraps", order("a") === "a,b,builtin", order("a"));
    check("a benched login moves to the back, not out", order("a", ["a"]) === "b,builtin,a", order("a", ["a"]));
    check("the avoided login goes behind even a benched one", order("a", ["b"], "a") === "builtin,b,a", order("a", ["b"], "a"));
  }

  if (scenario === "own-only") {
    console.log("no stored login: the old path — no turn claimed, no account named");
    const { res, attempts } = await inModule(() => generate("own"));
    check("served by the deployment's own login", res.text === "reply from frank", res.text);
    check("announced once, without an account", attempts.length === 1 && attempts[0] === null, JSON.stringify(attempts));
    check("no account on the result", res.login === undefined, res.login);
    check("the cursor was never touched", (await cursor()) === null);
    const s = sessions()[0];
    check("the own home carries the own token and account", s?.who === "frank" && s?.active === OWN, JSON.stringify(s));
  }

  if (scenario === "rotation") {
    const emmaId = await addSecond();
    // Before anything could read a catalogue: reads are cached per login for hours.
    process.env.AGY_STUB_OLD_CATALOGUE = "emma";

    console.log("consecutive modules alternate: own login, second account, own login");
    const m1 = await inModule(async () => [await generate("m1-a"), await generate("m1-b")]);
    check("module 1 → own login", m1[0].res.text === "reply from frank", m1[0].res.text);
    check("module 1's second call stays on its turn", m1[1].res.text === "reply from frank", m1[1].res.text);
    check("the attempt and the result name the account", m1[0].attempts.join() === OWN && m1[0].res.login === OWN,
      `${m1[0].attempts.join()} / ${m1[0].res.login}`);
    check("cursor → the own login", (await cursor()) === logins.BUILTIN_LOGIN_ID, String(await cursor()));

    const m2 = await inModule(async () => [await generate("m2-a"), await generate("m2-b")]);
    check("module 2 → the second account, both calls", m2.every((c) => c.res.text === "reply from emma"),
      m2.map((c) => c.res.text).join(" / "));
    check("cursor → the second account", (await cursor()) === emmaId);

    console.log("between modules: the login whose turn is NEXT, cursor untouched");
    const between = await generate("between");
    check("an in-between call → own login", between.res.text === "reply from frank", between.res.text);
    check("the cursor did not move", (await cursor()) === emmaId);

    const m3 = await inModule(() => generate("m3"));
    check("module 3 → own login again", m3.res.text === "reply from frank", m3.res.text);

    console.log("a stored login runs in its OWN home: its token, its account");
    const own = sessions().find((s) => s.prompt === "m1-a");
    const second = sessions().find((s) => s.prompt === "m2-a");
    check("own login: own token + account", own?.who === "frank" && own?.active === OWN, JSON.stringify(own));
    check("second account: its token + its google_accounts.json", second?.who === "emma" && second?.active === SECOND, JSON.stringify(second));

    console.log("the shell is off, and every prompt says so up front");
    const heads = sessions().map((s) => s.head);
    check("every prompt agy was given opens with the no-shell note, on either login",
      heads.length > 0 && heads.every((h) => h === agent.NO_SHELL_NOTE), JSON.stringify(heads.map((h) => h?.slice(0, 40))));

    console.log("parallel modules (a split upload) take different turns");
    const [p1, p2] = await Promise.all([inModule(() => generate("p1")), inModule(() => generate("p2"))]);
    check("one module on each account", new Set([p1.res.text, p2.res.text]).size === 2, `${p1.res.text} / ${p2.res.text}`);

    await settle();
    const row = await prisma.geminiCliLogin.findUniqueOrThrow({ where: { id: emmaId } });
    check("the stored login's row records use and success", !!row.lastUsedAt && !!row.lastOkAt && !row.lastErrorAt);

    console.log("the admin view");
    const view = await viewNow();
    const json = JSON.stringify(view);
    check("never carries a token", !json.includes("tokenEnc") && !json.includes('\\"token\\"') && !json.includes("emma\\\""), json.slice(0, 200));
    check("names the next module's login (shared pool)",
      view.turns.find((t) => t.scope === "shared")?.nextLoginId === logins.nextLoginId([logins.BUILTIN_LOGIN_ID, emmaId], await cursor()),
      JSON.stringify(view.turns));

    console.log("the panel's check asks `agy models` on the login's own token");
    const ownCheck = await checkGeminiCliLogin(logins.builtinCliLogin());
    check("own login: authenticated, newest models named", ownCheck.ok && /gemini-3\.7-flash/.test(ownCheck.detail), JSON.stringify(ownCheck));
    const secondCheck = await checkGeminiCliLogin((await store.loadGeminiCliLogin(emmaId))!);
    check("second account: judged by ITS catalogue (no 3.7 there)",
      secondCheck.ok && /gemini-3\.6-flash/.test(secondCheck.detail) && !/3\.7/.test(secondCheck.detail), JSON.stringify(secondCheck));

    console.log("catalogues are per login");
    const emma = await store.loadGeminiCliLogin(emmaId);
    check("own login: flash-latest → 3.7", (await resolveGeminiCliSpec("gemini-cli-flash-latest")).base === "gemini-3.7-flash");
    check("second account, which lists no 3.7: flash-latest → 3.6",
      (await resolveGeminiCliSpec("gemini-cli-flash-latest", emma!)).base === "gemini-3.6-flash");
  }

  if (scenario === "parallel") {
    await addSecond();
    process.env.AGY_STUB_SLEEP = "0.8";
    const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
    // macOS vets an executable the first time it runs: 0.2–0.9 s for this
    // freshly written stub, and both first spawns wait on the same check.
    // Paid here, off the clock (`models` is not logged; HOME holds no login).
    execFileSync("agy", ["models"], { stdio: "ignore", env: { ...process.env, HOME: stubDir } });

    console.log("two modules on two accounts run SIDE BY SIDE — one gate per login");
    const t0 = Date.now();
    const [p1, p2] = await Promise.all([inModule(() => generate("p1")), inModule(() => generate("p2"))]);
    const wall = Date.now() - t0;
    check("one module on each account", new Set([p1.res.text, p2.res.text]).size === 2, `${p1.res.text} / ${p2.res.text}`);
    const first = sessions();
    check("their sessions overlapped in time", first.length === 2 && overlaps(first[0], first[1]), JSON.stringify(first.map((s) => [s.who, s.end - s.start])));
    // Both sessions lie inside the wall clock, so back to back it could not be
    // shorter than their summed lengths — and a slow machine stretches that
    // bound along with the spans.
    const backToBack = first.reduce((ms, s) => ms + s.end - s.start, 0);
    check(`the wall clock is one session, not two (${wall} ms; back to back ${backToBack} ms)`, first.length === 2 && wall < backToBack);
    check("neither call had to wait", p1.attempts.length === 1 && p2.attempts.length === 1);

    console.log("a third module lands on the busy account, waits, and SAYS so");
    fs.writeFileSync(logFile, "");
    const queuedOn: (string | null)[] = [];
    const startedOn: (string | null)[] = [];
    const hooks = { onQueued: (l: string | null) => queuedOn.push(l), onStarted: (l: string | null) => startedOn.push(l) };
    // Turns: own → second → own again. The third queues behind the first.
    const trio = await Promise.all([
      inModule(() => generate("q1", hooks)),
      inModule(() => generate("q2", hooks)),
      inModule(() => generate("q3", hooks)),
    ]);
    check("all three served", trio.every((c) => /reply from/.test(c.res.text)));
    check("exactly one call reported waiting — on the account that was busy", queuedOn.length === 1 && queuedOn[0] === OWN, JSON.stringify(queuedOn));
    check("every call reported starting, once", startedOn.length === 3 && startedOn.filter((l) => l === OWN).length === 2, JSON.stringify(startedOn));
    const spans = sessions();
    const sameAccount = spans.filter((s) => s.who === "frank");
    check("the two sessions on the same account never overlapped", sameAccount.length === 2 && !overlaps(sameAccount[0], sameAccount[1]),
      JSON.stringify(sameAccount.map((s) => [s.start, s.end])));
    const other = spans.find((s) => s.who === "emma");
    check("…while the other account's session ran alongside the first", !!other && sameAccount.some((s) => overlaps(s, other)));
    delete process.env.AGY_STUB_SLEEP;
  }

  if (scenario === "accounts") {
    // Two app accounts. A owns two logins, B owns nothing, C owns nothing either.
    const [userA, userB, userC] = await Promise.all(["a", "b", "c"].map((n) =>
      prisma.user.create({ data: { email: `${n}@app.test` } })));
    const mk = (email: string, who: string, ownerUserId: string | null) =>
      prisma.geminiCliLogin.create({ data: { email, tokenEnc: logins.sealCliToken(tokenFor(who)), ownerUserId } });
    const l1 = await mk("l1@example.test", "l1", userA.id);
    const l2 = await mk("l2@example.test", "l2", userA.id);
    const l3 = await mk("l3@example.test", "l3", null);

    console.log("an account with logins of its OWN rotates over exactly those");
    check("A's pool: its two logins, no server login, nothing shared", (await ids(userA.id)) === `${l1.id},${l2.id}`, await ids(userA.id));
    check("B (owns nothing): the shared pool — server login + the shared row", (await ids(userB.id)) === `builtin,${l3.id}`, await ids(userB.id));
    check("no account at all (a relay, a script): the shared pool", (await ids()) === `builtin,${l3.id}`, await ids());

    console.log("reserving the SERVER login for B takes it out of everyone else's pool");
    check("assign returns true", await store.assignGeminiCliLogin(logins.BUILTIN_LOGIN_ID, userB.id));
    check("B now OWNS something, so B's pool is exactly that — the shared row is not B's any more",
      (await ids(userB.id)) === "builtin", await ids(userB.id));
    check("C (owns nothing): only the shared row is left", (await ids(userC.id)) === l3.id, await ids(userC.id));
    check("A: unchanged", (await ids(userA.id)) === `${l1.id},${l2.id}`);
    await store.assignGeminiCliLogin(l3.id, userB.id);
    check("with the last shared row reserved too, C has NOTHING", (await ids(userC.id)) === "", await ids(userC.id));
    let refused: unknown;
    try { await generate("c1", { userId: userC.id }); } catch (err) { refused = err; }
    check("…and a call for C is refused, never served by someone else's account",
      refused instanceof GeminiCliGenerationError && /reserved for another account/.test(String((refused as Error).message)), String(refused));

    console.log("turns are taken per pool: A's modules alternate l1 → l2 on A's own cursor");
    const a1 = await inModule(() => generate("a1", { userId: userA.id }));
    const a2 = await inModule(() => generate("a2", { userId: userA.id }));
    const a3 = await inModule(() => generate("a3", { userId: userA.id }));
    check("l1, l2, l1", [a1, a2, a3].map((c) => c.res.text).join() === "reply from l1,reply from l2,reply from l1",
      [a1, a2, a3].map((c) => c.res.text).join());
    const cfgA = await prisma.appConfig.findUnique({ where: { userId: userA.id } });
    check("A's cursor lives on A's AppConfig", cfgA?.cliLoginCursor === l1.id, JSON.stringify(cfgA?.cliLoginCursor));
    const globalRow = await prisma.globalConfig.findUnique({ where: { id: "global" } });
    check("…and the shared cursor never moved for A", (globalRow?.cliLoginCursor ?? null) === null);

    console.log("B's modules alternate on B's pool (server login + l3) on B's own cursor");
    const b1 = await inModule(() => generate("b1", { userId: userB.id }));
    const b2 = await inModule(() => generate("b2", { userId: userB.id }));
    check("frank, l3", [b1, b2].map((c) => c.res.text).join() === "reply from frank,reply from l3", [b1, b2].map((c) => c.res.text).join());
    check("A's cursor untouched by B", (await prisma.appConfig.findUnique({ where: { userId: userA.id } }))?.cliLoginCursor === l1.id);

    console.log("the admin view groups by account");
    const view = await viewNow();
    check("rows carry their owner", view.logins.find((l) => l.id === l1.id)?.ownerEmail === "a@app.test");
    check("the server login carries its reservation", view.builtin.ownerUserId === userB.id && view.builtin.ownerEmail === "b@app.test");
    check("accounts are listed with their allowlist status",
      view.accounts.length === 3 && view.accounts.every((a) => a.allowlisted === false));
    const turnsA = view.turns.find((t) => t.scope === userA.id);
    const turnsB = view.turns.find((t) => t.scope === userB.id);
    check("turns per pool: A's next is l2, B's next is l3... after two modules: builtin",
      turnsA?.lastLoginId === l1.id && turnsA?.nextLoginId === l2.id && turnsB?.lastLoginId === l3.id && turnsB?.nextLoginId === "builtin",
      JSON.stringify(view.turns));
    check("no shared pool turns — nothing is shared any more", !view.turns.some((t) => t.scope === "shared"));
    check("returning l3 to the shared pool works", await store.assignGeminiCliLogin(l3.id, null) && (await ids(userC.id)) === l3.id);
  }

  if (scenario === "failover") {
    const emmaId = await addSecond();
    await inModule(() => generate("m1"));

    console.log("a NUL in the prompt (a PDF glyph mapped to <0000>) never reaches agy's argv: no failover, no bench");
    const nul = await generate("n\u0000ul").catch((err: unknown) => ({ attempts: [errText(err)], res: { text: "" } }));
    check("served on the login whose turn is next, the NUL dropped, nothing handed on",
      nul.attempts.join() === SECOND && nul.res.text === "reply from emma" && sessions().at(-1)?.prompt === "nul", nul.attempts.join().slice(0, 160));
    process.env.AGY_STUB_FAIL = "emma";

    console.log("a login that fails fast hands the call on — on agy's real auth message");
    const m2 = await inModule(async () => [await generate("m2-a"), await generate("m2-b")]);
    check("the broken login's call was served by the next one", m2[0].res.text === "reply from frank", m2[0].res.text);
    check("both attempts were announced, in order", m2[0].attempts.join() === `${SECOND},${OWN}`, m2[0].attempts.join());
    check("the result names who served", m2[0].res.login === OWN, m2[0].res.login);
    const retried = sessions().filter((s) => s.prompt === "m2-b").map((s) => s.who);
    check("the benched login is not re-tried within the module", retried.join() === "frank", retried.join());
    await settle();
    const row = await prisma.geminiCliLogin.findUniqueOrThrow({ where: { id: emmaId } });
    check("the failure is stamped on the row", !!row.lastErrorAt && /authentication failed/.test(row.lastError ?? ""), row.lastError ?? "");
    const refused = await checkGeminiCliLogin((await store.loadGeminiCliLogin(emmaId))!);
    check("the panel's check reports the refusal with agy's own reason",
      !refused.ok && !refused.untestable && /authentication required/.test(refused.detail), JSON.stringify(refused));

    console.log("every login refusing → one error naming each");
    process.env.AGY_STUB_FAIL = "emma,frank";
    let all: unknown;
    try { await generate("all"); } catch (err) { all = err; }
    check("a GeminiCliGenerationError", all instanceof GeminiCliGenerationError, errText(all));
    check("naming both accounts", /every Gemini-Abo login failed/.test(errText(all)) && errText(all).includes(OWN) && errText(all).includes(SECOND),
      errText(all));

    console.log("a user stop never fails over");
    process.env.AGY_STUB_FAIL = "";
    const before = sessions().length;
    let stopped: unknown;
    try {
      await generate("stop", { throwIfCancelled: async () => { throw new PipelineCancelledError("german"); } });
    } catch (err) { stopped = err; }
    check("PipelineCancelledError passes through", stopped instanceof PipelineCancelledError, errText(stopped));
    check("nothing was spawned", sessions().length === before, `${sessions().length - before} session(s)`);
  }

  if (scenario === "timeout") {
    const emmaId = await addSecond();
    process.env.AGY_STUB_TIMEOUT = "frank";

    console.log("a timed-out login does not fail over — the request budget is spent");
    let timedOut: unknown;
    try { await inModule(() => generate("t1")); } catch (err) { timedOut = err; }
    check("the timeout surfaces", timedOut instanceof GeminiCliGenerationError && /timed out after 30 min/.test(errText(timedOut)), errText(timedOut));
    check("tagged with the login it ran on, for the fresh-session retry",
      timedOut instanceof GeminiCliGenerationError && timedOut.loginId === logins.BUILTIN_LOGIN_ID);
    check("the second account was never tried", sessions().every((s) => s.who === "frank"), JSON.stringify(sessions()));

    console.log("avoidLogin puts that login last, even on its own turn");
    process.env.AGY_STUB_TIMEOUT = "";
    // Cursor is on the own login now, so the next turn is the second account's.
    const retry = await generate("t2", { avoidLogin: emmaId });
    check("the retry starts on the other account", retry.attempts[0] === OWN && retry.res.text === "reply from frank",
      `${retry.attempts.join()} / ${retry.res.text}`);
  }

  if (scenario === "gate") {
    const emmaId = await addSecond();
    await prisma.geminiCliLogin.create({ data: { email: OWN, tokenEnc: logins.sealCliToken(tokenFor("frank2")) } });
    console.log("GEMINI_CLI_TOKEN_LOGINS=0 keeps the rows out: dispatch as if none existed");
    const { res, attempts } = await inModule(() => generate("gate"));
    check("own login served — a row with its address supersedes nothing here", res.text === "reply from frank", res.text);
    check("no account named", attempts.length === 1 && attempts[0] === null, JSON.stringify(attempts));
    check("no turn claimed", (await cursor()) === null);
    const gated = await checkGeminiCliLogin((await store.loadGeminiCliLogin(emmaId))!);
    check("the check refuses to judge a login this machine cannot use (never stamped as a failure)",
      !gated.ok && gated.untestable === true, JSON.stringify(gated));

    console.log("auto mode: only a Linux box without a keychain login reads the rows");
    delete process.env.GEMINI_CLI_TOKEN_LOGINS;
    check(`on ${process.platform}: ${process.platform === "linux" ? "on" : "off"}`, logins.tokenLoginsEnabled() === (process.platform === "linux"));
    process.env.GEMINI_CLI_LOCAL_LOGIN = "1";
    check("a keychain machine never does", logins.tokenLoginsEnabled() === false);
  }

  if (scenario === "supersede") {
    // frank's env token died; Settings › „KI“ signed the account in again (frank2) for A.
    const userA = await prisma.user.create({ data: { email: "a@app.test" } });
    const emmaId = await addSecond();
    const row = await prisma.geminiCliLogin.create({ data: { email: OWN, tokenEnc: logins.sealCliToken(tokenFor("frank2")), ownerUserId: userA.id } });
    console.log("a row with the server login's address supersedes it; its reservation decides the pool");
    check("A's pool: exactly that row", (await ids(userA.id)) === row.id, await ids(userA.id));
    check("the shared pool lost the server login", (await ids()) === emmaId, await ids());
    console.log("a failed pool read serves the last good one, never „server login alone“ (bug sweep 2026-11-26)");
    {
      const table = prisma.geminiCliLogin as unknown as { findMany: (...a: unknown[]) => Promise<unknown> };
      const realFind = table.findMany, realNow = Date.now;
      let reads = 0;
      table.findMany = async () => { reads++; throw new TypeError("fetch failed"); };
      Date.now = () => realNow() + 31_000; // past POOL_TTL_MS
      let a = "", shared = "";
      try {
        a = await ids(userA.id);
        shared = await ids();
      } finally {
        table.findMany = realFind;
        Date.now = realNow;
      }
      check("expired and the read throws: A's pool is still its row, the shared pool still without the server login — and each call read again (nothing cached)",
        a === row.id && shared === emmaId && reads === 2, `${a} ${shared} ${reads}`);
    }
    const a = await inModule(() => generate("a1", { userId: userA.id }));
    const s = sessions().at(-1);
    check("a pool of that one row dispatches on ITS token and account",
      a.res.text === "reply from frank2" && a.attempts.join() === OWN && s?.active === OWN, `${a.res.text} ${a.attempts} ${s?.active}`);
    await store.assignGeminiCliLogin(row.id, null);
    check("shared, it rotates with the shared rows", (await ids(userA.id)) === `${emmaId},${row.id}`, await ids(userA.id));
    const view = await viewNow();
    check("the view names it; no turn names the server login",
      view.builtin.supersededBy === row.id && view.turns.length === 1 && !JSON.stringify(view.turns).includes("builtin"), JSON.stringify(view.turns));

    console.log("row deleted, then Wiederherstellen: the server login is back exactly as before");
    await store.assignGeminiCliLogin(logins.BUILTIN_LOGIN_ID, userA.id);
    await store.deleteGeminiCliLogin(row.id);
    await store.setBuiltinCliLoginRemoved(false);
    const back = await generate("a2", { userId: userA.id });
    check("A's server login, old unlabelled path, env token",
      (await ids(userA.id)) === "builtin" && back.res.text === "reply from frank" && back.attempts.join() === "", `${back.res.text} ${back.attempts}`);
    check("the view agrees", (await viewNow()).builtin.supersededBy === null);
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cli-logins-test-"));
  let failed = 0;
  try {
    // The real schema, pushed once; every scenario runs on its own copy. `--url`
    // overrides prisma.config.ts, so no env of the developer's can aim this at
    // a database that matters.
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
  if (failed) { console.error(`\n${failed} login-pool scenario(s) FAILED`); process.exit(1); }
  console.log("\nall Gemini-Abo login-pool checks passed");
}
