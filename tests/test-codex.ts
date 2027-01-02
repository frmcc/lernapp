// @suite codex
/**
 * The ChatGPT subscription as the app's AI (docs/llm-providers.md §1.5) — run with `npm run test:codex`.
 *
 *   1. the models: which of OpenAI's versions an id means, and the source it belongs to;
 *   2. the failures: Codex's texts, each in the class the team queue acts on, with the reset it names;
 *   3. signing in: the code out of the CLI's coloured lines, stored sealed, renewed, cancelled, refused;
 *   4. a call: what the CLI is given (no tool, no secret, the PDF as pages), what is read back, never a paid API;
 *   5. the sign-in's tokens: a renewal is written back, never over a newer sign-in, and a run that may renew is alone;
 *   6. who may use it, and what the queue and the error texts make of it.
 *
 * A throwaway SQLite (`prisma db push`), a stand-in `codex` (and poppler) on the PATH that answers as codex-cli 0.180.0
 * was measured to: no network, no LLM call.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) process.stdout.write(`  ✓ ${name}\n`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

const OWNER = "owner@example.test";

/** The stand-in CLI. It gets no environment but PATH and the like, so what it should do lies in files beside it:
 *  `mode` (how a run ends), `auth.json` (what a sign-in writes), and it notes each call in `calls.jsonl`. */
const STUB = `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const here = __dirname, args = process.argv.slice(2), home = process.env.CODEX_HOME;
const mode = fs.readFileSync(path.join(here, "mode"), "utf8").trim();
const note = (o) => fs.appendFileSync(path.join(here, "calls.jsonl"), JSON.stringify(o) + "\\n");
const say = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  if (args[0] === "login") {
    note({ login: args });
    if (mode === "login-off") { console.error("Error logging in with device code: device code login is not enabled for this Codex server."); process.exit(1); }
    process.stdout.write("\\nFollow these steps to sign in with ChatGPT using device code authorization:\\n\\n1. Open this link in your browser and sign in to your account\\n   \\u001b[94mhttps://auth.openai.com/codex/device\\u001b[0m\\n\\n2. Enter this one-time code \\u001b[90m(expires in 15 minutes)\\u001b[0m\\n   \\u001b[94mABCD-12345\\u001b[0m\\n");
    if (mode === "login-wait") await wait(20000);
    await wait(150);
    fs.writeFileSync(path.join(home, "auth.json"), fs.readFileSync(path.join(here, "auth.json")));
    console.log("Successfully logged in");
    return;
  }
  if (args[0] === "debug") { console.log(JSON.stringify({ models: [{ slug: "gpt-6.2-sol", visibility: "list" }, { slug: "gpt-6-sol", visibility: "list" }, { slug: "gpt-6-luna", visibility: "list" }] })); return; }
  const stdin = fs.readFileSync(0, "utf8"), auth = path.join(home, "auth.json"), file = args[args.indexOf("-c") + 1].split("=")[1];
  const images = args.flatMap((a, i) => (a === "-i" ? [path.basename(args[i + 1])] : []));
  note({ args, stdin, images, env: Object.keys(process.env), tz: process.env.TZ, config: fs.readFileSync(path.join(home, "config.toml"), "utf8"), instructions: fs.readFileSync(JSON.parse(file), "utf8"), rt: JSON.parse(fs.readFileSync(auth, "utf8")).tokens.refresh_token, start: Date.now() });
  say({ type: "thread.started", thread_id: "t" });
  say({ type: "item.completed", item: { id: "item_0", type: "error", message: "Code Mode is unavailable because code-mode host is disabled.", severity: "warning" } });
  say({ type: "turn.started" });
  const fail = (message) => { say({ type: "error", message }); say({ type: "turn.failed", error: { message } }); process.exit(1); };
  const model = args[args.indexOf("-m") + 1];
  if (mode === "limit") fail("You\\u2019ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at Jan 5th, 2099 11:23 PM.");
  if (mode === "401") fail("unexpected status 401 Unauthorized: Your authentication token has been invalidated, url: https://chatgpt.com/backend-api/codex/responses");
  if (mode === "model" && args.includes("-m")) fail(JSON.stringify({ error: { message: "The '" + model + "' model is not supported when using Codex with a ChatGPT account.", type: "invalid_request_error" } }));
  if (mode === "silent") process.exit(3);
  if (mode === "empty") { say({ type: "turn.completed", usage: {} }); return; }
  if (mode === "hang") await wait(20000);
  if (mode.startsWith("renew")) {
    const next = JSON.parse(fs.readFileSync(path.join(here, "renewed.json"), "utf8"));
    fs.writeFileSync(auth, JSON.stringify(next));
    if (mode === "renew-slow") await wait(600);
  }
  if (mode === "slow") await wait(1200);
  say({ type: "error", message: "Reconnecting... 2/5" });
  say({ type: "item.completed", item: { id: "item_1", type: "agent_message", text: "Ich sehe es mir an." } });
  say({ type: "item.completed", item: { id: "item_2", type: "agent_message", text: "Der Mittelwert ist 4." } });
  say({ type: "turn.completed", usage: { input_tokens: 100, cached_input_tokens: 10, output_tokens: 20, reasoning_output_tokens: 5 } });
  note({ end: Date.now() });
})();
`;
const POPPLER: Record<string, string> = {
  pdfinfo: `#!/bin/sh\necho "Pages:          $(cat "$1" | tr -dc 0-9)"\n`,
  pdftotext: `#!/bin/sh\nprintf 'Mittelwert $& und Median\\n\\fVarianz\\n\\f'\n`,
  pdftoppm: `#!/bin/sh\nfor last; do :; done\nfor p in 1 2; do echo x > "$last-$p.jpg"; done\n`,
};

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** An auth.json as the CLI writes it. */
const authJson = (rt: string, minutes: number, email = "student@example.test") => {
  const jwt = `${b64({ alg: "none" })}.${b64({ email, exp: Math.floor(Date.now() / 1000) + minutes * 60, "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } })}.sig`;
  return JSON.stringify({ auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: { id_token: jwt, access_token: jwt, refresh_token: rt, account_id: "a" }, last_refresh: "2027-01-02T00:00:00Z" });
};

async function child(bin: string) {
  Object.assign(process.env, {
    ADMIN_EMAILS: OWNER, NEXTAUTH_SECRET: "test-secret-for-codex", GEMINI_CLI_TOKEN_LOGINS: "1", GEMINI_CLI_OAUTH_CREDS: "", GEMINI_CLI_LOCAL_LOGIN: "", GEMINI_CLI_RELAY_URL: "",
    GEMINI_API_KEY: "stand-in-gemini-key", OPENAI_API_KEY: "stand-in-openai-key", CODEX_API_KEY: "stand-in-codex-key", PATH: `${bin}:${process.env.PATH}`,
  });
  for (const name of ["GEMINI_SUBSCRIPTION_EMAILS", "UNI_PORTAL_SECRET", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[name];
  const mode = (m: string) => fs.writeFileSync(path.join(bin, "mode"), m);
  type Call = { args: string[]; stdin: string; images: string[]; env: string[]; tz: string; config: string; instructions: string; rt: string; start: number };
  const calls = (): Call[] => (fs.existsSync(path.join(bin, "calls.jsonl")) ? fs.readFileSync(path.join(bin, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []).filter((c) => c.args);
  // Everything the app logs is kept (and searched for tokens at the end), not shown; check() and title() write past it.
  const said: string[] = [];
  console.log = console.warn = (...a: unknown[]) => { said.push(a.map(String).join(" ")); };
  const title = (text: string) => process.stdout.write(`${text}\n`);
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const { prisma } = await import("../src/lib/db");
  const { CODEX_MODELS, CODEX_EFFORT, codexModelName, isCodexModel } = await import("../src/lib/llm/codex-models");
  const { SOURCE_MODEL, aiSourceOf, isAiSource, picksForSource } = await import("../src/lib/llm/ai-source");
  const { codexFailure, codexResetInMs, CodexGenerationError } = await import("../src/lib/llm/codex-errors");
  const login = await import("../src/lib/llm/codex-login");
  const flows = await import("../src/lib/llm/codex-login-flow");
  const { checkCodexLogin } = await import("../src/lib/llm/codex-dispatch");
  const { readCodexEvents } = await import("../src/lib/llm/codex-process");
  const { generateContentWithRetry } = await import("../src/lib/llm/gemini-retry");
  const { aiMissing, sourceReady } = await import("../src/lib/llm/ai-setup");
  const { classifyFailure, quotaResetAt } = await import("../src/lib/concepts/concept-team-policy");
  const { conceptRunErrorMessage } = await import("../src/lib/concepts/concept-run-errors");
  const { imageSettings } = await import("../src/lib/concepts/concept-image-store");
  const { forgetTeamModelConfig, teamModelFor } = await import("../src/lib/team/team-models");
  const { teamLanes } = await import("../src/lib/team/team-drain");
  const { decryptSecret } = await import("../src/lib/platform/uni-crypto");
  const stored = async () => {
    const row = await prisma.globalConfig.findUnique({ where: { id: "global" } });
    return row?.codexAuthEnc ? JSON.parse(decryptSecret(row.codexAuthEnc, "codex-login")).tokens.refresh_token as string : null;
  };

  title("§1 the models");
  const list = [{ slug: "gpt-6-sol", visibility: "list" }, { slug: "gpt-6.10-sol", visibility: "list" }, { slug: "gpt-6.9-sol", visibility: "list" }, { slug: "gpt-7-sol", visibility: "hide" }, { slug: "gpt-6-luna", visibility: "list" }, { slug: "gpt-6.5-sol-mini", visibility: "list" }];
  check("an id means its family's newest offered version (6.10 over 6.9; a hidden one and another size never)", codexModelName("codex-sol-latest", list) === "gpt-6.10-sol" && codexModelName("codex-luna-latest", list) === "gpt-6-luna");
  check("a family the account has not falls to the recommended one; an empty list to Codex's own default", codexModelName("codex-astra-latest", list) === "gpt-6.10-sol" && codexModelName("codex-sol-latest", []) === null);
  check("the source starts on the recommended model, and every offered one belongs to it", CODEX_MODELS[0].id === SOURCE_MODEL.codex && CODEX_MODELS.every((m) => isCodexModel(m.id) && aiSourceOf(m.id) === "codex") && isAiSource("codex"));
  check("choosing a source leaves no pick of another", JSON.stringify(picksForSource({ a: "codex-luna-latest", b: "gemini-pro-latest", c: "gemini-cli-flash-latest" }, "codex")) === `{"a":"codex-luna-latest"}`
    && !("a" in picksForSource({ a: "codex-luna-latest" }, "api")) && !("a" in picksForSource({ a: "codex-luna-latest" }, "abo")));
  check("the team runs every role on the account's ChatGPT model, a role's own pick first", teamModelFor("reader", "pro", { defaultModel: "codex-sol-latest", stepModels: {} }) === "codex-sol-latest"
    && teamModelFor("tutor", "pro", { defaultModel: "codex-sol-latest", stepModels: {} }) === "codex-sol-latest" && teamModelFor("reader", "flash", { defaultModel: "codex-sol-latest", stepModels: { "team:reader": "codex-luna-latest" } }) === "codex-luna-latest");

  title("§2 the failures");
  const now = Date.UTC(2027, 0, 2, 12, 0);
  const soon = "You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at ";
  check("a limit's reset today, tomorrow and on a date", codexResetInMs(`${soon}2:06 PM.`, now) === 126 * 60_000 && codexResetInMs(`${soon}11:59 AM.`, now) === 0 && codexResetInMs(`${soon}12:30 AM.`, now) === 750 * 60_000
    && codexResetInMs(`${soon}Jan 5th, 2027 11:23 PM.`, now) === Date.UTC(2027, 0, 5, 23, 23) - now && codexResetInMs("try again later", now) === null);
  const limit = codexFailure(`${soon}2:06 PM.`, now);
  check("the queue waits for exactly that reset (+ its 2 min)", limit.kind === "quota" && classifyFailure(limit) === "quota" && quotaResetAt(limit, now) === now + 128 * 60_000, limit.message);
  const classes: [string, string, string][] = [
    [soon.replace(" or try again at ", "."), "quota", "quota"],
    ["exceeded retry limit, last status: 429 Too Many Requests", "quota", "quota"],
    ["unexpected status 401 Unauthorized: Your authentication token has been invalidated, url: x", "auth", "quota"],
    ["Your access token could not be refreshed because your refresh token was already used. Please log out and sign in again.", "auth", "quota"],
    ["To use Codex with your ChatGPT plan, upgrade to Plus: https://chatgpt.com/explore/plus.", "plan", "long_park"],
    ["Codex ran out of room in the model's context window.", "request", "permanent"],
    ["We’re currently experiencing high demand, which may cause temporary errors.", "other", "transient"],
  ];
  for (const [text, kind, cls] of classes) { const e = codexFailure(text, now); check(`„${text.slice(0, 48)}…“ → ${kind}, the queue: ${cls}`, e.kind === kind && classifyFailure(e) === cls, { kind: e.kind, cls: classifyFailure(e) }); }
  check("a passed-through error object is read, not shown", codexFailure(`{"error":{"message":"The 'x' model is not supported when using Codex with a ChatGPT account."}}`).kind === "model" && !codexFailure(`{"error":{"message":"boom"}}`).message.includes("{"));
  const done = readCodexEvents(`noise\n{"type":"error","message":"Reconnecting... 1/5"}\n{"type":"item.completed","item":{"type":"agent_message","text":"a"}}\n{"type":"turn.completed","usage":{"input_tokens":3,"output_tokens":2}}\n`);
  check("a notice on the way is no failure; a run that never completes is one", done.failed === null && done.text === "a" && done.inputTokens === 3 && readCodexEvents(`{"type":"error","message":"gone"}`).failed === "gone");

  title("§3 signing in");
  const owner = await prisma.user.create({ data: { email: OWNER } });
  const guest = await prisma.user.create({ data: { email: "stranger@example.test" } });
  await prisma.appConfig.create({ data: { userId: owner.id, currentSemester: 1, modulePresets: "[]", language: "english", modelOverride: true, aiModel: SOURCE_MODEL.codex } });
  check("nobody signed in: said so, with the way there", (await aiMissing(owner.id))?.includes("ChatGPT account") === true && !(await sourceReady(owner.id, "codex")));
  const end = async () => { for (let i = 0; i < 80 && ["starting", "waiting"].includes(flows.codexLoginFlow()?.phase ?? ""); i++) await sleep(50); return flows.codexLoginFlow(); };
  let arrived = 0;
  const start = () => flows.startCodexLogin(async () => { arrived++; });
  mode("ok");
  fs.writeFileSync(path.join(bin, "auth.json"), authJson("rt-first", 600));
  const begun = { ...(await start()) };
  check("the address and the code, without the colours", begun.phase === "waiting" && begun.url === "https://auth.openai.com/codex/device" && begun.code === "ABCD-12345", begun);
  check("the code lasts 15 minutes", Math.abs(begun.expiresAt! - Date.now() - 15 * 60_000) < 5_000);
  const same = await start();
  check("a second press joins the one under way", same.id === begun.id);
  check("it ends by itself, and waiting work is started", (await end())?.phase === "done" && arrived === 1);
  const view = await login.codexLoginView();
  check("signed in: whose it is, nothing else", view.signedIn && view.email === "student@example.test" && view.plan === "plus" && !JSON.stringify(view).includes("rt-first"), view);
  const row = await prisma.globalConfig.findUniqueOrThrow({ where: { id: "global" } });
  check("stored sealed", (await stored()) === "rt-first" && !row.codexAuthEnc!.includes("rt-first") && !Buffer.from(row.codexAuthEnc!, "base64").toString("latin1").includes("refresh_token"));
  check("the source is ready for him, not for a stranger", (await sourceReady(owner.id, "codex")) && (await aiMissing(owner.id)) === null && !(await sourceReady(guest.id, "codex")));
  fs.writeFileSync(path.join(bin, "auth.json"), JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: "sk-x", tokens: null }));
  await start();
  check("an API key's sign-in is turned away, the stored one stays", (await end())?.error === "no_subscription" && (await stored()) === "rt-first");
  mode("login-off");
  await start();
  check("device codes switched off in ChatGPT: told as that", (await end())?.error === "device_off", flows.codexLoginFlow());
  mode("login-wait");
  await start();
  flows.cancelCodexLogin();
  await sleep(200);
  check("cancelled: gone, the stored one stays", flows.codexLoginFlow() === null && (await stored()) === "rt-first");
  process.env.GEMINI_CLI_TOKEN_LOGINS = "0";
  check("not on a Mac", (await start()).error === "unsupported" && !(await login.codexLoginView()).supported && !(await login.hasCodexLogin()));
  process.env.GEMINI_CLI_TOKEN_LOGINS = "1";
  process.env.NEXTAUTH_SECRET = "another-secret";
  const locked = await login.codexLoginView();
  check("sealed under another secret: said so", locked.unreadable && !locked.signedIn);
  process.env.NEXTAUTH_SECRET = "test-secret-for-codex";

  title("§4 a call");
  // Any touch of the paid API's client ends the suite's call with this.
  const paid = new Proxy({}, { get() { throw new Error("the paid API was asked"); } }) as never;
  const data = (text: string) => Buffer.from(text).toString("base64");
  const request = (parts: object[] = [{ text: "Was ist der Mittelwert von 2, 4, 6?" }]) => ({ contents: [{ role: "user", parts }], config: { systemInstruction: "Du prüfst Statistik." } }) as never;
  const progress: string[] = [], served: unknown[] = [];
  const ask = (o: { model?: string; request?: never; user?: string; timeoutMin?: number; stop?: () => Promise<void> } = {}) => generateContentWithRetry(
    paid, o.model ?? "codex-sol-latest", o.request ?? request(), (m) => progress.push(m), "Lesen", o.user ?? owner.id, () => { served.push("billed"); },
    { language: "german", onServed: (s) => served.push(s), timeoutMin: o.timeoutMin, throwIfCancelled: o.stop }).then((r) => r.text, (e: Error) => e);
  mode("ok");
  check("the last message is the answer", (await ask()) === "Der Mittelwert ist 4.");
  check("who served it, and nothing billed", JSON.stringify(served) === JSON.stringify([{ step: "Lesen", requested: "codex-sol-latest", served: `gpt-6.2-sol-${CODEX_EFFORT}`, provider: "codex", inputTokens: 100, outputTokens: 20 }]), served);
  check("the progress line names the source and the model", progress.at(-1) === "ChatGPT-Abo gpt-6.2-sol (Lesen)...", progress);
  const first = calls()[0];
  check("the prompt on stdin, the step's instruction in Codex's own place", first.stdin === "Was ist der Mittelwert von 2, 4, 6?" && first.instructions.startsWith("Du prüfst Statistik.") && first.args.at(-1) === "-" && !first.args.join(" ").includes("Mittelwert"));
  check("no secret of this server reaches the CLI, and its clock is UTC", first.tz === "UTC" && !first.env.some((n) => /KEY|SECRET|TOKEN|DATABASE|EMAIL/.test(n)), first.env);
  check("no shell, no files, no web, no subagents; the subscription only", ["shell_tool = false", "unified_exec = false", "view_image = false", "apps = false", "plugins = false", 'web_search = "disabled"', 'forced_login_method = "chatgpt"', 'sandbox_mode = "read-only"', "[agents]\nenabled = false"].every((l) => first.config.includes(l)));
  await sleep(50);
  const usage = await prisma.tokenUsageLog.findFirstOrThrow();
  check("in the usage table at no cost", usage.backend === "codex" && usage.creditsDeducted === 0 && usage.inputTokens === 100);
  await ask({ request: request([{ text: "Folien:" }, { inlineData: { data: data("2"), mimeType: "application/pdf;charset=UTF-8" } }, { text: "Skizze:" }, { inlineData: { data: data("x"), mimeType: "image/png" } }]) });
  const files = calls().at(-1)!;
  check("a PDF goes as its pages, in order, then the picture", files.images.join() === "att-1-page-1.jpg,att-1-page-2.jpg,att-2.png", files.images);
  check("each page's text layer stands beside its picture's number, as it is", files.stdin.includes(`number="1" picture="#1">\nMittelwert $& und Median\n</page>`) && files.stdin.includes(`number="2" picture="#2">\nVarianz`) && files.stdin.includes("Skizze:\n\n[Attached file: att-2.png, picture #3]"), files.stdin);
  const before = calls().length;
  const refused = async (o: Parameters<typeof ask>[0], kind: string, cls: string) => { const e = await ask(o); return e instanceof CodexGenerationError && e.kind === kind && classifyFailure(e) === cls; };
  check("a PDF over the page limit, and sound: refused before any run, for good", (await refused({ request: request([{ inlineData: { data: data("101"), mimeType: "application/pdf" } }]) }, "request", "permanent"))
    && (await refused({ request: request([{ text: "a" }, { inlineData: { data: data("x"), mimeType: "audio/mpeg" } }]) }, "request", "permanent")) && calls().length === before);
  check("pages that could not all be drawn: refused, never half read", await refused({ request: request([{ inlineData: { data: data("3"), mimeType: "application/pdf" } }]) }, "request", "permanent"));
  mode("model");
  progress.length = 0;
  const fallen = calls().length;
  check("a model the plan does not have: once more on Codex's default", (await ask()) === "Der Mittelwert ist 4." && calls().length === fallen + 2 && !calls().at(-1)!.args.includes("-m"));
  mode("limit");
  check("a used-up quota fails as that, and the paid API is not asked", await refused({}, "quota", "quota"));
  mode("silent");
  check("a CLI that dies without a word, and an empty reply: tried again later", await refused({}, "other", "transient"));
  mode("empty");
  check("…the empty reply", await refused({}, "other", "transient"));
  mode("hang");
  const t0 = Date.now();
  check("the time limit ends the run", await refused({ timeoutMin: 0.01 }, "timeout", "timeout") && Date.now() - t0 < 8_000);
  const stopped = await ask({ stop: async () => { throw Object.assign(new Error("stop"), { name: "PipelineCancelledError" }); } });
  check("his stop passes through as a stop", (stopped as Error).name === "PipelineCancelledError");
  mode("401");
  check("a refused sign-in: the queue waits, Settings says it", (await refused({}, "auth", "quota")) && (await login.codexLoginView()).refused);
  check("„Prüfen“ names it", JSON.stringify(await checkCodexLogin()).includes('"why":"auth"'));
  mode("ok");
  const good = await checkCodexLogin();
  check("…and once it works again that is gone", good.ok && good.model === `gpt-6.2-sol-${CODEX_EFFORT}` && !(await login.codexLoginView()).refused, good);

  title("§5 the tokens");
  fs.writeFileSync(path.join(bin, "renewed.json"), authJson("rt-second", 600));
  mode("renew");
  await ask();
  check("a renewal by the CLI is written back", (await stored()) === "rt-second");
  mode("ok");
  await ask();
  check("…and the next run has it", calls().at(-1)!.rt === "rt-second");
  const overlap = () => { const runs = calls().slice(-3).map((c) => c.start).sort((a, b) => a - b); return runs[1] - runs[0] < 1200 && runs[2] - runs[0] >= 1200; };
  mode("slow");
  progress.length = 0;
  await Promise.all([ask(), ask(), ask()]);
  check("two runs at once, the third waits and says so", overlap() && progress.some((p) => p.startsWith("Wartet auf die KI")), calls().slice(-3).map((c) => c.start));
  check("„Prüfen“ does not wait behind a run", await (async () => { const runs = Promise.all([ask(), ask()]); await sleep(400); const c = await checkCodexLogin(); await runs; return !c.ok && c.why === "busy"; })());
  await login.saveCodexLogin(authJson("rt-old", 3));
  fs.writeFileSync(path.join(bin, "renewed.json"), authJson("rt-new", 600));
  mode("renew-slow");
  await Promise.all([ask(), ask(), ask()]);
  const sent = calls().slice(-3).map((c) => c.rt);
  check("about to expire: one run alone renews, no second one ever sends the same refresh token", sent[0] === "rt-old" && sent[1] === "rt-new" && sent[2] === "rt-new", sent);
  fs.writeFileSync(path.join(bin, "renewed.json"), authJson("rt-stale", 600));
  const old = ask();
  await sleep(250);
  await login.saveCodexLogin(authJson("rt-other-account", 600, "other@example.test"));
  await old;
  check("a run on the old sign-in never writes its tokens over a new one", (await stored()) === "rt-other-account");
  mode("ok");
  await ask();
  check("…and the next run is on the new one", calls().at(-1)!.rt === "rt-other-account");
  const gone = ask();
  await login.removeCodexLogin();
  await gone;
  const left = fs.readdirSync(os.tmpdir()).filter((n) => /^codex-(home|run|in)-/.test(n));
  check("signed out: nothing stored, nothing left on the disk, and a call waits for an account", (await stored()) === null && left.length === 0 && (await refused({}, "plan", "long_park")), left);

  title("§6 who, and what follows");
  await login.saveCodexLogin(authJson("rt-last", 600));
  const runs = calls().length;
  check("a stranger's call is refused before any run", (await refused({ user: guest.id }, "plan", "long_park")) && calls().length === runs);
  forgetTeamModelConfig();
  check("the queue has as many lanes for it as runs fit", (await teamLanes(owner.id)).filter((l) => l.kind === "api").length === login.CODEX_SLOTS && (await teamLanes(owner.id)).every((l) => l.kind !== "abo"));
  const pictures = await imageSettings(owner.id);
  check("memory pictures are ordered on it too (drawing them: tests/test-codex-picture.ts)", pictures.shown && pictures.made);
  const text = (language: string) => conceptRunErrorMessage("upload", language, limit, "none");
  check("the error text names the source, in both languages", text("german").includes("ChatGPT-Abo") && text("german").includes("nichts berechnet") && text("english").includes("ChatGPT subscription"), text("german"));
  check("no token in any line of all this", !said.some((l) => /rt-|eyJ/.test(l)));
  check("a token counts as about to expire for longer than a run may last", login.RENEWAL_NEAR_MS > 30 * 60_000);
  await login.removeCodexLogin();

  await prisma.$disconnect().catch(() => {});
  process.exit(failures ? 1 : 0);
}

if (process.argv[2] === "child") {
  child(process.argv[3]).catch((err) => { console.error(err); process.exit(1); });
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chatgpt-test-"));
  let status = 1;
  try {
    const db = path.join(dir, "codex.db"), bin = path.join(dir, "bin"), tmp = path.join(dir, "tmp");
    fs.mkdirSync(bin);
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(bin, "codex"), STUB, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "package.json"), `{"type":"commonjs"}`);
    for (const [name, script] of Object.entries(POPPLER)) fs.writeFileSync(path.join(bin, name), script, { mode: 0o755 });
    // `--url` overrides prisma.config.ts, so no env of the developer's can aim this at a database that matters.
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${db}`], { stdio: "pipe" });
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: `file:${db}`, TMPDIR: tmp };
    delete env.TURSO_DATABASE_URL;
    delete env.TURSO_AUTH_TOKEN;
    status = spawnSync("npx", ["tsx", fileURLToPath(import.meta.url), "child", bin], { stdio: "inherit", env }).status ?? 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (status !== 0) { console.error("\nChatGPT subscription checks FAILED"); process.exit(1); }
  console.log("\nall ChatGPT subscription checks passed");
}
