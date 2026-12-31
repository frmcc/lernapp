// @suite cliflow
/**
 * Gemini-Abo "Konto hinzufügen" flow tests — run with `npm run test:cliflow`.
 *
 * What this exists to pin (src/lib/llm/gemini-cli-login-flow.ts):
 *
 *   1. the flow streams Google's URL, takes the pasted code THROUGH THE DB
 *      row (the paste may reach another Cloud Run instance), types it into
 *      agy over a pseudo-terminal, harvests the token file agy writes, reads
 *      the account out of its id_token — or agy 1.4's id_token_email, or
 *      Google's userinfo when the file names none — and stores the login
 *      encrypted — after agy has ended by itself, or ten seconds later;
 *   2. the same account again RENEWS its token (enabled, errors cleared);
 *   3. the server login's own account is stored like any other (the Settings › „KI“
 *      renewal of a dead GEMINI_CLI_OAUTH_CREDS): its row supersedes the
 *      server login in every pool, under the row's reservation — paused too,
 *      which pauses the account; deleting the row removes the account (the
 *      env token stays off) until "Wiederherstellen" or a new sign-in;
 *   4. a rejected code (at once, though `script` outlives agy on Linux), an agy
 *      that asks for nothing and our own time limit each become a plain
 *      German failure line, and the row records the verdict;
 *   5. where token logins cannot run (a Mac) the flow refuses before doing
 *      anything; and only one login runs at a time;
 *   6. the paste parser takes the bare code or the whole callback URL;
 *   7. "Entfernen" on the server login takes it out of every pool, shared or
 *      reserved, rows of other accounts untouched, its reservation kept for
 *      "Wiederherstellen"; an account left with nothing is refused with the
 *      reason named. Where token logins cannot run, the flag is not read.
 *
 * A stub `agy` on PATH plays agy 1.6.6's `agy login --no-browser` as measured
 * on 2026-12-31 — URL, "Paste the authorization code (or full callback URL)" —
 * and refuses print mode without a login as 1.6.6 does; the code is read from the
 * pty the REAL `script` gives it, so the terminal plumbing is exercised for real. A throwaway SQLite
 * (`prisma db push`) holds the rows. No LLM calls, no quota, no network.
 * One child process per scenario: the flow's one-at-a-time guard and the pool
 * caches are module-level.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Scenario = "add" | "current" | "renew" | "builtin" | "remove" | "badcode" | "noask" | "timeout" | "gate" | "single";
const SCENARIOS: Scenario[] = ["add", "current", "renew", "builtin", "remove", "badcode", "noask", "timeout", "gate", "single"];

const OWN = "frank@example.test";
const SECOND = "emma@example.test";

/** The measured dialogue. A code containing GOOD is "redeemed": the stub
 *  writes the Linux token file (id_token = a JWT whose payload names the
 *  account from AGY_STUB_EMAIL) plus google_accounts.json and ends, or hangs
 *  on afterwards (AGY_STUB_HANG=1) — the flow must not wait for that. AGY_STUB_SHAPE=current
 *  writes agy 1.4's file instead (`id_token_email`, no JWT, no
 *  google_accounts.json), =bare one naming no account at all, =late the bare
 *  one first and the address a second later, =said the bare one and the address
 *  only on the terminal. Anything else is Google's invalid_grant. */
const STUB = String.raw`#!/bin/bash
if [ "$1" = "models" ]; then echo "gemini-3.7-flash-high"; exit 0; fi
if [ "$1 $2" != "login --no-browser" ] || [ "$AGY_STUB_SHAPE" = "noask" ]; then
  echo "Error: authentication required. Run 'agy login' or 'agy' to log in, then retry."
  exit 1
fi
echo "Open this URL in a browser to sign in with Google:"
echo ""
echo "  https://accounts.google.com/o/oauth2/auth?client_id=stub&redirect_uri=https%3A%2F%2Fantigravity.google%2Foauth-callback&response_type=code&state=STUBSTATE"
echo ""
echo "Paste the authorization code (or full callback URL) and press Enter:"
read -r CODE
case "$CODE" in
  *GOOD*)
    mkdir -p "$HOME/.gemini/antigravity-cli"
    TOKEN_FILE="$HOME/.gemini/antigravity-cli/antigravity-oauth-token"
    if [ "$AGY_STUB_SHAPE" = "current" ]; then
      printf '{"auth_method":"oauth","id_token_email":"%s","token":{"access_token":"stub-access","refresh_token":"stub-refresh-%s"}}' "$AGY_STUB_EMAIL" "$CODE" > "$TOKEN_FILE"
    elif [ "$AGY_STUB_SHAPE" = "bare" ] || [ "$AGY_STUB_SHAPE" = "late" ] || [ "$AGY_STUB_SHAPE" = "said" ]; then
      printf '{"auth_method":"oauth","token":{"access_token":"stub-access","refresh_token":"stub-refresh-%s"}}' "$CODE" > "$TOKEN_FILE"
      if [ "$AGY_STUB_SHAPE" = "late" ]; then
        sleep 1.2
        printf '{"auth_method":"oauth","id_token_email":"%s","token":{"access_token":"stub-access","refresh_token":"stub-refresh-%s"}}' "$AGY_STUB_EMAIL" "$CODE" > "$TOKEN_FILE"
      elif [ "$AGY_STUB_SHAPE" = "said" ]; then
        echo "Signed in as $AGY_STUB_EMAIL."
      fi
    else
      PAYLOAD=$(printf '{"email":"%s","sub":"1"}' "$AGY_STUB_EMAIL" | base64 | tr '+/' '-_' | tr -d '=\n')
      printf '{"auth_method":"oauth","id_token":"eyJhbGciOiJSUzI1NiJ9.%s.sig","token":{"access_token":"stub-access","refresh_token":"stub-refresh-%s"}}' "$PAYLOAD" "$CODE" > "$TOKEN_FILE"
      printf '{"active":"%s","old":[]}' "$AGY_STUB_EMAIL" > "$HOME/.gemini/google_accounts.json"
    fi
    echo "$CODE" >> "${"$"}{AGY_STUB_LOG:?}"
    if [ -n "$AGY_STUB_HANG" ]; then sleep 30; fi
    ;;
  *)
    echo 'Error: token exchange failed: oauth2: "invalid_grant" "Bad Request"'
    exit 1
    ;;
esac
`;

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function child(scenario: Scenario) {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-flow-stub-"));
  fs.writeFileSync(path.join(stubDir, "agy"), STUB, { mode: 0o755 });
  const logFile = path.join(stubDir, "codes.log");
  fs.writeFileSync(logFile, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.AGY_STUB_EMAIL = scenario === "builtin" ? OWN : SECOND;
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape, as in test:clilogins: the own login is a token file.
  process.env.GEMINI_CLI_OAUTH_CREDS = JSON.stringify({ auth_method: "stub", id_token: "x", token: "frank" });
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  // "builtin": the env's first address matches Google's in any case or spacing.
  process.env.GEMINI_SUBSCRIPTION_EMAILS = scenario === "builtin" ? ` ${OWN.toUpperCase()} ;other@example.test` : OWN;
  process.env.NEXTAUTH_SECRET = "test-secret-for-cli-login-flow";
  delete process.env.UNI_PORTAL_SECRET;
  delete process.env.AGY_STUB_SHAPE;
  delete process.env.AGY_STUB_HANG;
  // The flow is gated to where token logins run; on a Mac the suite forces it.
  process.env.GEMINI_CLI_TOKEN_LOGINS = scenario === "gate" ? "0" : "1";

  const { prisma } = await import("../src/lib/db");
  const flow = await import("../src/lib/llm/gemini-cli-login-flow");
  const logins = await import("../src/lib/llm/gemini-cli-logins");
  const store = await import("../src/lib/llm/gemini-cli-logins-store");
  const { decryptSecret } = await import("../src/lib/platform/uni-crypto");
  const { geminiCliLoginsView } = await import("../src/lib/llm/gemini-cli-logins-view");
  const viewNow = () => geminiCliLoginsView({ configured: true, source: "token" });
  const removedFlag = async () => (await prisma.globalConfig.findUnique({ where: { id: "global" } }))?.builtinLoginRemoved ?? false;

  type Ev = import("../src/lib/llm/gemini-cli-login-flow").GeminiCliLoginFlowEvent;
  /** Run a flow; hand `codeFor(url)` over the DB the moment the URL arrives. */
  const run = async (codeFor: ((url: string) => string) | null, flowOpts: { ownerUserId?: string | null; windowMs?: number } = {}) => {
    const events: Ev[] = [];
    const t0 = Date.now();
    await flow.runGeminiCliLoginFlow((e) => {
      events.push(e);
      if (e.event === "url" && codeFor) {
        // The paste, as the route does it — from "another instance".
        void sleep(150).then(() => flow.deliverGeminiCliLoginCode(e.flowId, codeFor(e.url)));
      }
    }, undefined, flowOpts);
    return { events, ms: Date.now() - t0 };
  };
  const kinds = (events: Ev[]) => events.map((e) => e.event).join(",");
  const last = (events: Ev[]) => events[events.length - 1];
  const codesTyped = () => fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean);
  const flowRow = (id: string) => prisma.geminiCliLoginFlow.findUniqueOrThrow({ where: { id } });

  if (scenario === "add") {
    console.log("the paste parser");
    check("a bare code passes through", flow.parseAuthorizationCode("  4/0AVG7fiQGOOD-abc_XYZ  ") === "4/0AVG7fiQGOOD-abc_XYZ");
    check("the whole callback URL yields its code, decoded",
      flow.parseAuthorizationCode("https://antigravity.google/oauth-callback?code=4%2F0AVG7fiQGOOD-abc&state=x") === "4/0AVG7fiQGOOD-abc");
    check("junk is refused", flow.parseAuthorizationCode("hello world") === null && flow.parseAuthorizationCode("") === null);

    console.log("click → URL → paste → token harvested → login stored");
    const tmpBefore = new Set(fs.readdirSync(os.tmpdir()));
    const { events, ms } = await run(() => "https://antigravity.google/oauth-callback?code=4%2FGOOD-add&state=STUBSTATE");
    check("events: url, exchanging, done", kinds(events) === "url,exchanging,done", kinds(events));
    const url = events.find((e) => e.event === "url");
    check("the URL is Google's, with the hosted redirect", url?.event === "url" && /accounts\.google\.com/.test(url.url) && /antigravity\.google/.test(decodeURIComponent(url.url)), url && "url" in url ? url.url : "");
    check("expiresAt leaves him about four minutes", url?.event === "url" && Math.abs(Date.parse(url.expiresAt) - Date.now() - flow.LOGIN_WINDOW_MS) < 9_000 && flow.LOGIN_WINDOW_MS === 4 * 60_000);
    const done = last(events);
    check("done names the account from the id_token", done.event === "done" && done.email === SECOND && done.outcome === "added", JSON.stringify(done));
    check("the code reached agy over the pty, URL-decoded", codesTyped().join() === "4/GOOD-add", codesTyped().join());
    check(`agy's own end is seen at once, though script outlives it (${ms} ms)`, ms < 6_000);
    const row = await prisma.geminiCliLogin.findUnique({ where: { email: SECOND } });
    check("a login row exists, enabled, with a fresh OK", !!row && row.enabled && !!row.lastOkAt && !row.lastError);
    const stored = row ? decryptSecret(row.tokenEnc, "gemini-cli-login") : "";
    check("the stored token is the file agy wrote (encrypted at rest)", /stub-refresh-4\/GOOD-add/.test(stored) && row!.tokenEnc.startsWith("v1:") && !row!.tokenEnc.includes("stub-refresh"));
    const fr = done.event === "done" ? await flowRow(done.flowId) : null;
    check("the flow row: done, account named, code cleared", fr?.status === "done" && fr.email === SECOND && fr.code === null, JSON.stringify(fr));
    const pool = await logins.geminiCliLoginPool(true);
    check("the pool now rotates over both", pool.map((l) => l.email).join() === `${OWN},${SECOND}`, pool.map((l) => l.email).join());
    const leftovers = fs.readdirSync(os.tmpdir()).filter((d) => /^gemini-cli-(login|home)-/.test(d) && !tmpBefore.has(d));
    check("neither the workspace nor the HOME is left behind", leftovers.length === 0, leftovers.join());
  }

  if (scenario === "current") {
    // Google's userinfo, faked in-process: the suite makes no network call.
    const asked: { url: string; auth: string }[] = [];
    let userinfo: { status: number; body: unknown } = { status: 200, body: { email: "Userinfo@Example.test", verified_email: true } };
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      asked.push({ url: String(input), auth: new Headers(init?.headers).get("authorization") ?? "" });
      return new Response(JSON.stringify(userinfo.body), { status: userinfo.status });
    }) as typeof fetch;

    console.log("agy 1.4's token file: the address as id_token_email, no JWT, no google_accounts.json");
    process.env.AGY_STUB_SHAPE = "current";
    const current = await run(() => "4/GOOD-current");
    const done = last(current.events);
    check("done names the account from id_token_email", done.event === "done" && done.email === SECOND && done.outcome === "added", JSON.stringify(done));
    check("…without asking Google", asked.length === 0, JSON.stringify(asked));
    const row = await prisma.geminiCliLogin.findUnique({ where: { email: SECOND } });
    check("the stored token is the file agy wrote", !!row && /"id_token_email"/.test(decryptSecret(row.tokenEnc, "gemini-cli-login")));

    console.log("the address arrives after the token: agy may finish first");
    process.env.AGY_STUB_SHAPE = "late";
    const late = last((await run(() => "4/GOOD-late-address")).events);
    check("done names the account", late.event === "done" && late.email === SECOND, JSON.stringify(late));
    console.log("the address only on the terminal");
    process.env.AGY_STUB_SHAPE = "said";
    const said = last((await run(() => "4/GOOD-said")).events);
    check("done names the account agy printed, without the full stop", said.event === "done" && said.email === SECOND, JSON.stringify(said));
    check("…still without asking Google", asked.length === 0, JSON.stringify(asked));
    console.log("an agy that does not end is not waited for");
    process.env.AGY_STUB_SHAPE = "current";
    process.env.AGY_STUB_HANG = "1";
    const hung = await run(() => "4/GOOD-hung");
    check(`done after the settling time (${hung.ms} ms)`, last(hung.events).event === "done" && hung.ms < 15_000, kinds(hung.events));
    delete process.env.AGY_STUB_HANG;

    console.log("a file naming no account: Google's userinfo answers");
    process.env.AGY_STUB_SHAPE = "bare";
    const bare = await run(() => "4/GOOD-bare");
    const named = last(bare.events);
    check("done names the account userinfo returned, lowercased", named.event === "done" && named.email === "userinfo@example.test", JSON.stringify(named));
    check("userinfo got the access token in the header, not the URL",
      asked.length === 1 && /googleapis\.com\/oauth2\/v2\/userinfo$/.test(asked[0].url) && asked[0].auth === "Bearer stub-access", JSON.stringify(asked));

    console.log("…and when Google says no, the token is discarded as before");
    userinfo = { status: 401, body: { error: "invalid_token" } };
    const before = await prisma.geminiCliLogin.count();
    const refused = await run(() => "4/GOOD-refused");
    const failed = last(refused.events);
    check("failed: no e-mail in the token", failed.event === "failed" && /keine E-Mail im Token/.test(failed.error), JSON.stringify(failed));
    check("no row was stored", (await prisma.geminiCliLogin.count()) === before);
    delete process.env.AGY_STUB_SHAPE;
  }

  if (scenario === "renew") {
    await prisma.geminiCliLogin.create({
      data: { email: SECOND, tokenEnc: logins.sealCliToken('{"token":"old"}'), enabled: false, lastErrorAt: new Date(), lastError: "authentication failed" },
    });
    const owner = await prisma.user.create({ data: { email: "owner@app.test" } });
    console.log("the same account again renews its token — and moves to the chosen app account");
    const { events } = await run(() => "4/GOOD-renew", { ownerUserId: owner.id });
    const done = last(events);
    check("outcome renewed", done.event === "done" && done.outcome === "renewed" && done.email === SECOND, JSON.stringify(done));
    const row = await prisma.geminiCliLogin.findUniqueOrThrow({ where: { email: SECOND } });
    check("token replaced, re-enabled, errors cleared",
      /stub-refresh-4\/GOOD-renew/.test(decryptSecret(row.tokenEnc, "gemini-cli-login")) && row.enabled && row.lastError === null && row.lastErrorAt === null);
    check("reserved for the chosen account", row.ownerUserId === owner.id, String(row.ownerUserId));
    check("still one row", (await prisma.geminiCliLogin.count()) === 1);
  }

  if (scenario === "builtin") {
    console.log("the server login's own account is stored like any other");
    const owner = await prisma.user.create({ data: { email: "owner@app.test" } });
    const first = last((await run(() => "4/GOOD-own", { ownerUserId: owner.id })).events);
    check("outcome added", first.event === "done" && first.outcome === "added" && first.email === OWN, JSON.stringify(first));
    const row = await prisma.geminiCliLogin.findUniqueOrThrow({ where: { email: OWN } });
    check("a row, enabled, reserved for the chosen account, holding the harvested token",
      row.enabled && row.ownerUserId === owner.id && /stub-refresh-4\/GOOD-own/.test(decryptSecret(row.tokenEnc, "gemini-cli-login")));
    /** The pool as "who:credential" — a row of the account, or the server login. */
    const pool = async (userId?: string) =>
      (await logins.geminiCliLoginPool(true, userId)).map((l) => `${l.email === OWN ? (l.token ? "row" : "builtin") : l.id}:${l.token ? "token" : "env"}`).join();

    console.log("…and its row SUPERSEDES the server login");
    check("the chosen account's pool: the row, on its own token", (await pool(owner.id)) === "row:token", await pool(owner.id));
    check("the server login is in no pool — the shared one is empty now", (await pool()) === "", await pool());
    const again = last((await run(() => "4/GOOD-own2")).events);
    check("signing in again renews it and moves it to the shared pool",
      again.event === "done" && again.outcome === "renewed" && (await pool()) === "row:token", `${JSON.stringify(again)} ${await pool()}`);
    check("still one row", (await prisma.geminiCliLogin.count()) === 1);

    console.log("paused, the ACCOUNT is paused — the dead env token never revives");
    const setEnabled = async (enabled: boolean) => {
      await prisma.geminiCliLogin.update({ where: { id: row.id }, data: { enabled } });
      logins.invalidateGeminiCliLoginCache();
    };
    await setEnabled(false);
    check("paused: in no pool at all", (await pool()) === "", await pool());
    const paused = await viewNow();
    check("the view: the paused row still stands in, not removed, nothing to rotate",
      paused.builtin.supersededBy === row.id && !paused.builtin.removed && paused.turns.length === 0, JSON.stringify(paused.builtin));
    await setEnabled(true);
    check("re-enabled: the row again", (await pool()) === "row:token", await pool());

    console.log("deleted in Settings › „KI“, the account goes with it");
    check("deleteGeminiCliLogin finds the row", await store.deleteGeminiCliLogin(row.id));
    check("…sets the removed flag", (await removedFlag()) === true);
    check("…and the env token stays off", (await pool()) === "", await pool());
    const gone = await viewNow();
    check("the view: removed, nothing stands in", gone.builtin.removed && gone.builtin.supersededBy === null && gone.logins.length === 0, JSON.stringify(gone.builtin));
    check("an unknown id deletes nothing", !(await store.deleteGeminiCliLogin("nope")));

    console.log("while removed, signing the account in again brings it back as a row");
    const third = last((await run(() => "4/GOOD-own3")).events);
    check("outcome added, the row serves", third.event === "done" && third.outcome === "added" && (await pool()) === "row:token", `${JSON.stringify(third)} ${await pool()}`);
    check("the flag is left alone — the row counts either way", (await removedFlag()) === true);
    const newRow = await prisma.geminiCliLogin.findUniqueOrThrow({ where: { email: OWN } });
    await store.setBuiltinCliLoginRemoved(false);
    check("Wiederherstellen while a row stands in changes nothing", (await pool()) === "row:token", await pool());
    await store.deleteGeminiCliLogin(newRow.id);
    check("deleted again: removed again", (await removedFlag()) === true && (await pool()) === "", await pool());
    await store.setBuiltinCliLoginRemoved(false);
    check("Wiederherstellen: the server login, env token", (await pool()) === "builtin:env", await pool());
  }

  if (scenario === "remove") {
    const agent = await import("../src/lib/llm/gemini-cli-agent");
    const { GeminiCliGenerationError } = await import("../src/lib/llm/gemini-cli-runtime");
    const [userA, userB] = await Promise.all(["a", "b"].map((n) => prisma.user.create({ data: { email: `${n}@app.test` } })));
    const emma = await prisma.geminiCliLogin.create({ data: { email: SECOND, tokenEnc: logins.sealCliToken('{"token":"emma"}') } });
    const ids = async (userId?: string) =>
      (await logins.geminiCliLoginPool(true, userId)).map((l) => (l.id === emma.id ? "emma" : l.id)).join();

    console.log("Entfernen takes the server login out of the shared pool; other rows stay");
    check("before: server login + emma", (await ids()) === "builtin,emma", await ids());
    await store.setBuiltinCliLoginRemoved(true);
    check("removed: emma alone", (await ids()) === "emma", await ids());
    const removed = await viewNow();
    check("the view reports it; with one login left nothing rotates",
      removed.builtin.removed && removed.builtin.supersededBy === null && removed.turns.length === 0, JSON.stringify(removed));
    await store.setBuiltinCliLoginRemoved(false);
    check("Wiederherstellen: back, first in turn", (await ids()) === "builtin,emma", await ids());
    check("the view rotates both again", (await viewNow()).turns.find((t) => t.scope === "shared")?.nextLoginId === "builtin");

    console.log("…and out of the pool it is reserved for; the reservation survives");
    await store.assignGeminiCliLogin(logins.BUILTIN_LOGIN_ID, userA.id);
    await store.assignGeminiCliLogin(emma.id, userB.id);
    check("A: the server login; B: emma; nothing shared",
      (await ids(userA.id)) === "builtin" && (await ids(userB.id)) === "emma" && (await ids()) === "", `${await ids(userA.id)} / ${await ids(userB.id)} / ${await ids()}`);
    await store.setBuiltinCliLoginRemoved(true);
    check("removed: A's pool is EMPTY, B keeps emma", (await ids(userA.id)) === "" && (await ids(userB.id)) === "emma", `${await ids(userA.id)} / ${await ids(userB.id)}`);
    const cfg = await prisma.globalConfig.findUniqueOrThrow({ where: { id: "global" } });
    check("flag set, reservation kept", cfg.builtinLoginRemoved && cfg.builtinLoginUserId === userA.id, JSON.stringify(cfg));
    const view = await viewNow();
    check("the view: removed, still reserved for A, no turn names it",
      view.builtin.removed && view.builtin.ownerUserId === userA.id && !JSON.stringify(view.turns).includes("builtin"), JSON.stringify(view.turns));
    let refused: unknown;
    try {
      await agent.geminiCliGenerate("gemini-cli-3.6-flash", { prompt: "x", systemInstruction: "", attachments: [] }, undefined, { userId: userA.id });
    } catch (err) { refused = err; }
    const why = refused instanceof Error ? refused.message : String(refused);
    check("a call for A is refused, the removal named as a reason — never served by B's account",
      refused instanceof GeminiCliGenerationError && /no Gemini-Abo login is available to this account/.test(why) && /removed in Settings/.test(why), why);
    await store.setBuiltinCliLoginRemoved(false);
    check("Wiederherstellen: A's server login again", (await ids(userA.id)) === "builtin" && !(await viewNow()).builtin.removed, await ids(userA.id));
  }

  if (scenario === "badcode") {
    console.log("a code Google rejects fails with a plain reason");
    const { events, ms } = await run(() => "4/BAD-malformed");
    const done = last(events);
    check("events: url, exchanging, failed", kinds(events) === "url,exchanging,failed", kinds(events));
    check("names the rejection", done.event === "failed" && /abgelehnt/.test(done.error), JSON.stringify(done));
    check(`within seconds, not at the flow's ceiling (${ms} ms)`, ms < 6_000);
    check("no row", (await prisma.geminiCliLogin.count()) === 0);
    const fr = done.event === "failed" && done.flowId ? await flowRow(done.flowId) : null;
    check("the flow row records the verdict", fr?.status === "failed" && /abgelehnt/.test(fr.error ?? ""), JSON.stringify(fr));
    console.log("a paste after the verdict is refused with it");
    const late = done.event === "failed" && done.flowId ? await flow.deliverGeminiCliLoginCode(done.flowId, "4/GOOD-late") : null;
    check("refused, status failed", !!late && !late.ok && late.status === "failed", JSON.stringify(late));
  }

  if (scenario === "noask") {
    console.log("an agy that asks for no login at all fails at once, in its own words");
    process.env.AGY_STUB_SHAPE = "noask";
    const { events, ms } = await run(null);
    const done = last(events);
    check(`one failed event within seconds (${ms} ms)`, kinds(events) === "failed" && ms < 6_000, kinds(events));
    check("names agy's reason", done.event === "failed" && /authentication required/.test(done.error), JSON.stringify(done));
  }

  if (scenario === "timeout") {
    console.log("no code within the window (here 2 s) fails with the reason");
    const { events } = await run(null, { windowMs: 2_000 });
    const done = last(events);
    check("events: url, failed", kinds(events) === "url,failed", kinds(events));
    check("says the time is over", done.event === "failed" && /Zeit abgelaufen/.test(done.error), JSON.stringify(done));
    console.log("a paste for an unknown flow");
    const unknown = await flow.deliverGeminiCliLoginCode("nope", "4/GOOD-x");
    check("refused", !unknown.ok && /Unbekannte/.test(unknown.reason), JSON.stringify(unknown));
    console.log("a paste that is not a code");
    const junk = done.event === "failed" && done.flowId ? await flow.deliverGeminiCliLoginCode(done.flowId, "hello") : null;
    check("refused before touching the row", !!junk && !junk.ok && /Google-Code/.test(junk.reason), JSON.stringify(junk));
  }

  if (scenario === "gate") {
    console.log("where token logins cannot run, the flow refuses before doing anything");
    const { events, ms } = await run(() => "4/GOOD-x");
    const done = last(events);
    check("one failed event, immediately", kinds(events) === "failed" && ms < 1_000, `${kinds(events)} in ${ms} ms`);
    check("says so", done.event === "failed" && /nur auf dem Server/.test(done.error), JSON.stringify(done));
    check("no flow row, no agy", (await prisma.geminiCliLoginFlow.count()) === 0 && codesTyped().length === 0);
    console.log("…and the removed flag is prod's: this machine's own login still serves here");
    await store.setBuiltinCliLoginRemoved(true);
    check("the flag is not read where token logins cannot run",
      (await logins.geminiCliLoginPool(true)).map((l) => l.id).join() === logins.BUILTIN_LOGIN_ID && (await viewNow()).builtin.removed);
  }

  if (scenario === "single") {
    console.log("one login at a time");
    const first = run(() => "4/GOOD-first");
    await sleep(200);
    const second = await run(() => "4/GOOD-second");
    check("the second refuses at once", kinds(second.events) === "failed" && /schon eine Anmeldung/.test((last(second.events) as { error: string }).error), kinds(second.events));
    const { events } = await first;
    check("the first still completes", last(events).event === "done", kinds(events));
    check("exactly one code was typed", codesTyped().join() === "4/GOOD-first", codesTyped().join());
    console.log("…and a new one may start afterwards");
    process.env.AGY_STUB_EMAIL = "third@example.test";
    const third = await run(() => "4/GOOD-third");
    check("the next login runs", last(third.events).event === "done" && (last(third.events) as { email: string }).email === "third@example.test", kinds(third.events));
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
  if (spawnSync("bash", ["-c", "command -v script && command -v base64"], { stdio: "pipe" }).status !== 0) {
    console.error("SKIP: `script` (a pseudo-terminal) and base64 are needed on PATH");
    process.exit(0);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cli-flow-test-"));
  let failed = 0;
  try {
    const template = path.join(dir, "template.db");
    // `--url` overrides prisma.config.ts, so no env of the developer's can aim
    // this at a database that matters.
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${template}`], { stdio: "pipe" });
    for (const scenario of SCENARIOS) {
      const db = path.join(dir, `${scenario}.db`);
      fs.copyFileSync(template, db);
      const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: `file:${db}` };
      delete env.TURSO_DATABASE_URL;
      delete env.TURSO_AUTH_TOKEN;
      console.log(`\n[${scenario}]`);
      const res = spawnSync("npx", ["tsx", self, scenario], { stdio: "inherit", env });
      if (res.status !== 0) failed++;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failed) { console.error(`\n${failed} login-flow scenario(s) FAILED`); process.exit(1); }
  console.log("\nall Gemini-Abo login-flow checks passed");
}
