// @suite aipair
/**
 * „Beide Abos“: the Google and the ChatGPT subscription in turn (docs/llm-providers.md §1.6) — run with `npm run test:aipair`.
 *
 *   1. the choice: how it is stored, which picks stay, what each side's lanes run on;
 *   2. the ChatGPT quota: read through the CLI's app server, beside a running call, as one more account of the meter;
 *   3. a call: in turn, by what is left, handed over when one side cannot, never to a paid API, both resets named;
 *   4. the queue: lanes of both side by side, work left to the side with more, a side that is out takes nothing.
 *
 * A throwaway SQLite, a stand-in `agy` (tests/cli-logins-stub.ts, plus `/usage`) and `codex` on the PATH: no network, no
 * LLM call. Test content is statistics only.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STUB as AGY } from "./cli-logins-stub";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) process.stdout.write(`  ✓ ${name}\n`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const title = (text: string) => process.stdout.write(`${text}\n`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OWNER = "owner@example.test";
const HOUR = 3_600_000;

/** `google` beside the stub: what is left of its 5-hour window. */
const AGY_USAGE = String.raw`#!/bin/bash
if [ "$1 $2" = "-p /usage" ]; then
  printf '{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[{"name":"Gemini Models","buckets":[{"id":"gemini-weekly","window":"weekly","remaining_fraction":0.9},{"id":"gemini-5h","window":"5h","remaining_fraction":%s}]}]}}}\n' "$(cat "$(dirname "$0")/google")"
  exit 0
fi
${AGY.replace(/^#!.*\n/, "")}`;

/** `codex.json` beside it: { used, week, mode }. The app server refuses to answer before `initialized`, as the real one does. */
const CODEX = `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path"), args = process.argv.slice(2);
const at = (f) => path.join(__dirname, f), set = JSON.parse(fs.readFileSync(at("codex.json"), "utf8"));
const say = (o) => process.stdout.write(JSON.stringify(o) + "\\n"), note = (w) => fs.appendFileSync(at("codex.log"), w + "\\n");
if (args[0] === "debug") { say({ models: [{ slug: "gpt-6.2-sol", visibility: "list" }, { slug: "gpt-6-luna", visibility: "list" }] }); return; }
if (args[0] === "app-server") {
  note("quota");
  let ready = false;
  require("node:readline").createInterface({ input: process.stdin }).on("line", (l) => {
    const m = JSON.parse(l), s = Math.floor(Date.now() / 1000);
    if (m.method === "initialize") say({ id: m.id, result: {} });
    if (m.method === "initialized") { ready = true; say({ method: "configWarning", params: {} }); }
    if (m.method === "account/rateLimits/read") say(!ready ? { id: m.id, error: { message: "Not initialized" } } : set.mode === "no-quota" ? { id: m.id, error: { message: "usage page unavailable" } }
      : { id: m.id, result: { rateLimits: { primary: { usedPercent: set.used, windowDurationMins: 300, resetsAt: s + 7200 }, secondary: { usedPercent: set.week, windowDurationMins: 10080, resetsAt: s + 300000 } } } });
  }).on("close", () => process.exit(0));
  return;
}
fs.readFileSync(0, "utf8");
note("run " + args[args.indexOf("-m") + 1]);
const fail = (message) => { say({ type: "turn.failed", error: { message } }); process.exit(1); };
if (set.mode === "limit") fail("You've hit your usage limit. Try again at Jan 5th, 2099 11:23 PM.".replace("Try", "try"));
if (set.mode === "401") fail("unexpected status 401 Unauthorized: token has been invalidated");
setTimeout(() => { say({ type: "item.completed", item: { type: "agent_message", text: "reply from chatgpt" } }); say({ type: "turn.completed", usage: { input_tokens: 10, output_tokens: 5 } }); }, set.mode === "slow" ? 2500 : 0);
`;

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const codexAuth = () => {
  const jwt = `${b64({ alg: "none" })}.${b64({ email: "student@example.test", exp: Math.floor(Date.now() / 1000) + 36_000, "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } })}.sig`;
  return JSON.stringify({ auth_mode: "chatgpt", tokens: { id_token: jwt, access_token: jwt, refresh_token: "rt" } });
};

async function child(bin: string) {
  Object.assign(process.env, {
    ADMIN_EMAILS: OWNER, GEMINI_SUBSCRIPTION_EMAILS: OWNER, NEXTAUTH_SECRET: "test-secret-for-pair", GEMINI_CLI_TOKEN_LOGINS: "1", GEMINI_CLI_LOCAL_LOGIN: "", GEMINI_CLI_RELAY_URL: "",
    GEMINI_CLI_OAUTH_CREDS: JSON.stringify({ auth_method: "stub", id_token: "x", token: "google" }), GEMINI_API_KEY: "stand-in-gemini-key", AGY_STUB_LOG: path.join(bin, "agy.log"), PATH: `${bin}:${process.env.PATH}`,
  });
  for (const k of ["UNI_PORTAL_SECRET", "CONCEPT_TEAM_FAKE_FILE", "GEMINI_CLI_SESSIONS_PER_LOGIN", "AGY_STUB_FAIL", "AGY_STUB_QUOTA", "AGY_STUB_WINDOW", "AGY_STUB_CREDITS"]) delete process.env[k];
  const said: string[] = [];
  console.log = console.warn = (...a: unknown[]) => { said.push(a.map(String).join(" ")); };
  const google = (left: number) => fs.writeFileSync(path.join(bin, "google"), String(left));
  const chatgpt = (o: { used?: number; week?: number; mode?: string } = {}) => fs.writeFileSync(path.join(bin, "codex.json"), JSON.stringify({ used: 40, week: 10, mode: "ok", ...o }));
  const log = () => (fs.existsSync(path.join(bin, "codex.log")) ? fs.readFileSync(path.join(bin, "codex.log"), "utf8").trim().split("\n") : []);
  google(0.6);
  chatgpt();

  const { prisma } = await import("../src/lib/db");
  const { aiChoiceOf, isAiChoice, picksForSource } = await import("../src/lib/llm/ai-source");
  const { aiMissing } = await import("../src/lib/llm/ai-setup");
  const { saveCodexLogin, removeCodexLogin } = await import("../src/lib/llm/codex-login");
  const { codexQuotaLines } = await import("../src/lib/llm/codex-quota");
  const { aboQuotaView } = await import("../src/lib/llm/gemini-cli-quota");
  const { aboQuotaTotal } = await import("../src/lib/llm/gemini-cli-quota-total");
  const pairs = await import("../src/lib/llm/subscription-pair");
  const { generateContentWithRetry } = await import("../src/lib/llm/gemini-retry");
  const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
  const { classifyFailure, quotaResetAt } = await import("../src/lib/concepts/concept-team-policy");
  const { conceptRunErrorMessage } = await import("../src/lib/concepts/concept-run-errors");
  const { imageSettings } = await import("../src/lib/concepts/concept-image-store");
  const models = await import("../src/lib/team/team-models");
  const { runDrainSlice, teamLanes } = await import("../src/lib/team/team-drain");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const { createRun } = await import("../src/lib/concepts/concept-team-runs");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");

  const owner = await prisma.user.create({ data: { email: OWNER, plan: "personal" } });
  const PICKS = { topic_scan: "gemini-cli-pro-latest", "team:reader": "codex-luna-latest", "team:builder": "gemini-cli-flash-latest" };
  await prisma.appConfig.create({ data: {
    userId: owner.id, currentSemester: 1, modulePresets: "[]", language: "german", modelOverride: true, conceptsOverride: true, conceptEngine: "team",
    aiModel: "gemini-cli-flash-latest", aiPairModel: "codex-sol-latest", stepModels: JSON.stringify(PICKS),
  } });
  const fresh = () => { pairs.forgetSubscriptionPair(owner.id); models.forgetTeamModelConfig(); };
  await saveCodexLogin(codexAuth());

  title("§1 the choice");
  check("a Google default with a ChatGPT model beside it is both; any other default is itself", aiChoiceOf({ aiModel: "gemini-cli-flash-latest", aiPairModel: "codex-sol-latest" }) === "both"
    && aiChoiceOf({ aiModel: "gemini-cli-flash-latest" }) === "abo" && aiChoiceOf({ aiModel: "codex-sol-latest", aiPairModel: "codex-sol-latest" }) === "codex" && aiChoiceOf({ aiModel: "gemini-flash-latest", aiPairModel: "x" }) === "api" && isAiChoice("both"));
  check("both keeps either subscription's picks, and no paid one", Object.keys(picksForSource({ a: "codex-sol-latest", b: "gemini-cli-pro-latest", c: "gemini-pro-latest" }, "both")).join() === "a,b");
  const cfg = await models.teamModelConfig(owner.id);
  const runsOn = (role: "reader" | "builder", side: "abo" | "codex") => models.teamModelFor(role, "flash", models.sideConfig(cfg, side));
  check("a pick counts on the side its model belongs to; the other side takes its model for everything",
    runsOn("reader", "codex") === "codex-luna-latest" && runsOn("reader", "abo").startsWith("gemini-cli-") && runsOn("builder", "codex") === "codex-sol-latest" && runsOn("builder", "abo") === "gemini-cli-flash-latest", [cfg, runsOn("reader", "abo")]);
  const kinds = async () => (await teamLanes(owner.id)).map((l) => l.kind).join();
  check("the queue gets lanes of both", (await kinds()) === "code,abo,api,api", await kinds());
  check("memory pictures are still made (on Google)", (await imageSettings(owner.id)).made);

  title("§2 the quota");
  const lines = codexQuotaLines({ rateLimits: { primary: { usedPercent: 37, windowDurationMins: 300, resetsAt: 1798900552 }, secondary: { usedPercent: 120, windowDurationMins: 10080, resetsAt: null } } });
  check("the CLI's two windows as the meter reads them", lines.length === 2 && lines[0].window === "5h" && lines[0].remaining === 0.63 && lines[0].resetAt === new Date(1798900552_000).toISOString() && lines[1].window === "weekly" && lines[1].remaining === 0 && lines[1].resetAt === null, lines);
  check("no window, no line", codexQuotaLines({ rateLimits: { primary: null, secondary: {} } }).length === 0 && codexQuotaLines(null).length === 0);
  const view = await aboQuotaView({ userId: owner.id });
  const gpt = view.logins.find((l) => l.provider === "chatgpt");
  const total = aboQuotaTotal(view, Date.now());
  check("the ChatGPT account stands beside the Google one", view.logins.length === 2 && view.logins.every((l) => l.mine) && gpt?.email === "student@example.test" && !gpt.quota?.error, view.logins);
  check("the meter adds the two up", total.session.counted === 2 && Math.abs(total.session.left! - 0.6) < 1e-9 && Math.abs(total.week.left! - 0.9) < 1e-9, total.session);
  const asked = log().filter((l) => l === "quota").length;
  await aboQuotaView({ userId: owner.id });
  check("a second look is answered from the last read", log().filter((l) => l === "quota").length === asked);
  chatgpt({ mode: "no-quota" });
  const stale = await aboQuotaView({ userId: owner.id, refresh: true });
  check("a failed read keeps the last good one", stale.logins.find((l) => l.provider)?.quota?.models.length === 2);
  await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiModel: "codex-sol-latest", aiPairModel: null } });
  const alone = await aboQuotaView({ userId: owner.id });
  check("on ChatGPT alone the Google account does not count", alone.logins.filter((l) => l.mine).map((l) => l.provider).join() === "chatgpt");
  await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiModel: "gemini-cli-flash-latest", aiPairModel: null } });
  check("…and on Google alone the ChatGPT one does not", (await aboQuotaView({ userId: owner.id })).logins.filter((l) => l.mine).every((l) => !l.provider));
  check("nobody else sees it", (await aboQuotaView({ userId: "someone" })).logins.every((l) => !l.provider));
  await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiPairModel: "codex-sol-latest" } });

  title("§3 a call");
  check("clearly more left leads; close or unknown does not", pairs.leanOf({ abo: 0.8, codex: 0.3 }) === "abo" && pairs.leanOf({ abo: 0.1, codex: 0.9 }) === "codex" && pairs.leanOf({ abo: 0.6, codex: 0.5 }) === null && pairs.leanOf({ abo: null, codex: 1 }) === null);
  const ask = async (o: { model?: string; keepSide?: boolean; stop?: boolean } = {}) => {
    let by = "";
    await generateContentWithRetry({ models: { generateContent: () => { throw new Error("THE PAID API WAS CALLED"); } } } as never, o.model ?? "gemini-cli-flash-latest",
      { contents: [{ role: "user", parts: [{ text: "Was ist ein Median?" }] }] } as never, () => {}, "test", owner.id, undefined,
      { keepSide: o.keepSide, onServed: (c) => { by = c.provider; }, throwIfCancelled: async () => { if (o.stop) throw new PipelineCancelledError(); } });
    return by;
  };
  const caught = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e);
  /** The quotas as they are now, read before the call. */
  const known = async () => { fresh(); await aboQuotaView({ userId: owner.id, refresh: true }); pairs.pairLean(owner.id); await sleep(300); };
  chatgpt({ used: 40 });
  await known();
  const turns = [await ask(), await ask(), await ask(), await ask()];
  check("about the same left: in turn", turns.join() === "abo,codex,abo,codex", turns);
  check("the ChatGPT side ran its own model", log().filter((l) => l.startsWith("run")).every((l) => l === "run gpt-6.2-sol"));
  google(0.1);
  await known();
  check("Google nearly used up: ChatGPT serves", [await ask(), await ask(), await ask()].join() === "codex,codex,codex");
  google(0.9);
  chatgpt({ used: 20, week: 95 });
  await known();
  check("a used-up week counts more than a free 5-hour window: Google serves", [await ask(), await ask()].join() === "abo,abo");
  check("a lane of the queue keeps the side it chose", (await ask({ model: "codex-luna-latest", keepSide: true })) === "codex" && log().at(-1) === "run gpt-6-luna");

  chatgpt({ mode: "limit" });
  check("ChatGPT at its limit: Google takes the same call", (await ask({ model: "codex-sol-latest", keepSide: true })) === "abo");
  const before = log().length;
  check("…and ChatGPT is left alone until its reset", pairs.pairSideOut(owner.id, "codex") && !pairs.pairSideOut(owner.id, "abo") && (await ask({ model: "codex-sol-latest", keepSide: true })) === "abo" && log().length === before);
  process.env.AGY_STUB_QUOTA = "google";
  const both = await caught(ask());
  const wait = quotaResetAt(both, Date.now())! - Date.now();
  check("both out: one failure, a quota wait until the sooner reset (Google's 4d2h3m)", both?.name === "SubscriptionPairError" && classifyFailure(both) === "quota" && Math.abs(wait - (98 * HOUR + 5.3 * 60_000)) < 3 * 60_000, [both?.message, wait / HOUR]);
  const again = await caught(ask());
  check("…known from then on without another call, and neither side is held back alone", classifyFailure(again) === "quota" && log().length === before && !pairs.pairSideOut(owner.id, "codex") && !pairs.pairSideOut(owner.id, "abo"));
  const text = (language: string) => conceptRunErrorMessage("grade", language, both, "none");
  check("the error text names both, in both languages", text("german").includes("Weder das Google- noch das ChatGPT-Abo") && text("english").includes("Neither the Google nor the ChatGPT"));
  chatgpt({ used: 40 });
  fresh();
  check("Google out, ChatGPT serves", (await ask({ keepSide: true })) === "codex" && pairs.pairSideOut(owner.id, "abo"));
  delete process.env.AGY_STUB_QUOTA;
  process.env.AGY_STUB_FAIL = "google";
  fresh();
  check("a refused Google sign-in is handed over as well", (await ask({ keepSide: true })) === "codex");
  delete process.env.AGY_STUB_FAIL;
  fresh();
  check("signed in anew: the side is back at once", (await ask({ keepSide: true })) === "abo");
  chatgpt({ mode: "401" });
  check("so is a refused ChatGPT one", (await ask({ model: "codex-sol-latest", keepSide: true })) === "abo" && pairs.pairSideOut(owner.id, "codex"));
  fresh();
  check("a stop is a stop, not a reason to ask the other", (await caught(ask({ stop: true })))?.name === "PipelineCancelledError");
  check("the paid API was never called", !said.some((l) => l.includes("PAID API") || l.includes("falling back to the Gemini API")));

  title("§4 the queue");
  chatgpt({ used: 40 });
  google(0.6);
  type Lean = "abo" | "codex" | null;
  const T = { ...CONCEPT_POLICY.team, sittingMs: 60_000 };
  const start = Date.now();
  /** A clock a hundred times as fast. */
  const clock = { now: () => start + (Date.now() - start) * 100, sleep: (ms: number) => sleep(ms / 100), setInterval: (fn: () => void, ms: number) => setInterval(fn, ms / 100), clearInterval: (h: unknown) => clearInterval(h as NodeJS.Timeout) };
  const reader = {
    role: "reader",
    compose: async (_c: unknown, t: { key: string }) => ({ request: { contents: [{ role: "user", parts: [{ text: t.key }] }], config: {} }, promptHash: t.key }),
    parse: () => ({ ok: true, value: 1, missingKeys: [], truncated: false, warnings: [] }),
    reduce: async () => ({ status: "done", followUps: [], warnings: [] }),
  };
  let round = 0;
  const drain = async (jobs: number, o: { lean?: Lean; out?: Lean } = {}) => {
    const key = `t${++round}`;
    await createRun({ userId: owner.id, kind: "upload", periodKey: key } as never, Array.from({ length: jobs }, (_, i) => ({ key: `${key}:${i}`, role: "reader", priorityClass: 2, input: {} })) as never);
    const ran: { side: string; model: string }[] = [];
    let now = 0, most = 0;
    await runDrainSlice(owner.id, clock as never, (async (call: { model: string; loginId: string | null }) => {
      ran.push({ side: call.model.startsWith("codex-") ? "codex" : "abo", model: call.model });
      most = Math.max(most, ++now);
      await sleep(120);
      now--;
      return { text: "OK", served: null };
    }) as never, { registry: { ...TEAM_ROLE_MODULES, reader } as never, team: T, pair: { out: (_u, side) => side === o.out, lean: () => o.lean ?? null } });
    return { ran, most, abo: ran.filter((r) => r.side === "abo").length, codex: ran.filter((r) => r.side === "codex").length };
  };
  fresh();
  const side = await drain(6);
  check("both work at the same time, each on its own model", side.abo > 0 && side.codex > 0 && side.most === 3 && side.ran.length === 6 && side.ran.every((r) => (r.side === "codex" ? r.model === "codex-luna-latest" : r.model.startsWith("gemini-cli-"))), side);
  const more = await drain(1, { lean: "codex" }), less = await drain(1, { lean: "abo" });
  check("one job goes to the side with more left", more.codex === 1 && more.ran.length === 1 && less.abo === 1 && less.ran.length === 1, [more.ran, less.ran]);
  const busy = await drain(6, { lean: "abo" });
  check("…while that one is busy the other works too", busy.ran.length === 6 && busy.abo > 0 && busy.codex > 0, busy.ran);
  const out = await drain(4, { out: "codex" }), out2 = await drain(4, { out: "abo", lean: "abo" });
  check("a side that is out takes nothing, the other all", out.abo === 4 && out.codex === 0 && out2.codex === 4 && out2.abo === 0, [out.ran, out2.ran]);
  await removeCodexLogin();
  fresh();
  const googles = await kinds(), missing = await aiMissing(owner.id), two = await drain(2);
  check("ChatGPT signed out: the lanes are Google's alone, and nothing is missing", googles === "code,abo,api" && missing === null && two.ran.length === 2 && two.abo === 2, [googles, missing, two.ran]);
  check("…a call as well", (await ask()) === "abo");
  await saveCodexLogin(codexAuth());
  await prisma.globalConfig.updateMany({ data: { builtinLoginRemoved: true } });
  process.env.GEMINI_CLI_OAUTH_CREDS = "";
  fresh();
  const only = await kinds();
  check("Google signed out: ChatGPT's alone", only === "code,api,api" && (await aiMissing(owner.id)) === null && (await ask()) === "codex", only);
  await removeCodexLogin();
  fresh();
  check("neither: he is told so", (await aiMissing(owner.id))?.includes("weder ein Google- noch ein ChatGPT-Konto") === true);

  await prisma.$disconnect().catch(() => {});
  process.exit(failures ? 1 : 0);
}

if (process.argv[2] === "child") {
  child(process.argv[3]).catch((err) => { console.error(err); process.exit(1); });
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pair-test-"));
  let status = 1;
  try {
    const db = path.join(dir, "pair.db"), bin = path.join(dir, "bin"), tmp = path.join(dir, "tmp");
    fs.mkdirSync(bin);
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(bin, "agy"), AGY_USAGE, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "codex"), CODEX, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "package.json"), `{"type":"commonjs"}`);
    // `--url` overrides prisma.config.ts, so no env of the developer's can aim this at a database that matters.
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${db}`], { stdio: "pipe" });
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: `file:${db}`, TMPDIR: tmp };
    delete env.TURSO_DATABASE_URL;
    delete env.TURSO_AUTH_TOKEN;
    status = spawnSync("npx", ["tsx", fileURLToPath(import.meta.url), "child", bin], { stdio: "inherit", env }).status ?? 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (status !== 0) { console.error("\n„Beide Abos“ checks FAILED"); process.exit(1); }
  console.log("\nall „Beide Abos“ checks passed");
}
