// @suite codexpicture
/**
 * Memory pictures on the ChatGPT subscription (docs/concepts-merkbild.md) — run with `npm run test:codexpicture`.
 *
 *   1. one picture: the switches of that run alone, the prompt, the file out of the CLI's home and nothing left there;
 *   2. why there is none: the limit with its reset, a refused picture, a refused sign-in, a stranger;
 *   3. a picture holds no slot of the queue;
 *   4. who draws: the source he chose, with both subscriptions in turn, handed over when one cannot, never a paid API;
 *   5. the sweep stores it, and waits for the sooner reset when both are used up.
 *
 * A throwaway SQLite and stand-ins for `codex` and `agy` on the PATH (the codex one answers as codex-cli 0.180.0 was
 * measured to): no network, no LLM call. Test content is statistics only.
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
const title = (text: string) => process.stdout.write(`${text}\n`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OWNER = "owner@example.test";

/** `mode` beside it: ok | limit | refused | 401 | none | junk | slow. A text run answers at once. */
const CODEX = `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path"), args = process.argv.slice(2);
const at = (f) => path.join(__dirname, f), mode = fs.readFileSync(at("mode"), "utf8").trim();
const say = (o) => process.stdout.write(JSON.stringify(o) + "\\n"), note = (o) => fs.appendFileSync(at("codex.jsonl"), JSON.stringify(o) + "\\n");
if (args[0] === "debug") { say({ models: [{ slug: "gpt-6.2-sol", visibility: "list" }, { slug: "gpt-6-luna", visibility: "list" }] }); return; }
if (args[0] !== "exec") process.exit(2);
const stdin = fs.readFileSync(0, "utf8"), home = process.env.CODEX_HOME, thread = require("node:crypto").randomUUID();
const file = JSON.parse(args.find((a) => a.startsWith("model_instructions_file=")).split("=").slice(1).join("="));
const picture = args.includes("features.image_generation=true");
note({ picture, args, stdin, home, config: fs.readFileSync(path.join(home, "config.toml"), "utf8"), instructions: fs.readFileSync(file, "utf8"), at: Date.now() });
say({ type: "thread.started", thread_id: thread });
const end = (text) => { say({ type: "item.completed", item: { type: "agent_message", text } }); say({ type: "turn.completed", usage: { input_tokens: 10, output_tokens: 5 } }); };
if (!picture) { end("Der Mittelwert ist 4."); return; }
if (mode === "401") { say({ type: "turn.failed", error: { message: "unexpected status 401 Unauthorized: token has been invalidated" } }); process.exit(1); }
const broken = (status, error) => { console.error("2027-01-02T13:53:43Z ERROR codex_core::tools::router: error=image generation failed: http " + status + ": Some(" + JSON.stringify(JSON.stringify({ error })) + ")"); end("I could not make it."); };
if (mode === "limit") return broken("429 Too Many Requests", { type: "usage_limit_reached", message: "The usage limit has been reached", plan_type: "plus", resets_in_seconds: 7200 });
if (mode === "refused") return broken("400 Bad Request", { message: "Your request was rejected by the safety system.", code: "moderation_blocked" });
if (mode === "none") return end("Here is a description instead.");
setTimeout(() => {
  const dir = path.join(home, "generated_images", thread);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "exec-1.png"), mode === "junk" ? Buffer.alloc(4000, 65) : Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(4000, 7)]));
  end("OK");
}, mode === "slow" ? 2000 : 0);
`;

/** `agy.mode` beside it: ok | limit. It draws a JPEG into its conversation's directory. */
const AGY = String.raw`#!/bin/bash
HERE=$(dirname "$0")
if [ "$1" = models ]; then printf 'gemini-3.8-flash-high\tGemini 3.8 Flash (High)\n'; exit 0; fi
if [ "$1 $2" = "-p /usage" ]; then echo '{}'; exit 0; fi
echo "$2" >> "$HERE/agy.log"
if [ "$(cat "$HERE/agy.mode")" = limit ]; then echo '{"event":"result","result":{"status":"ERROR","error":"Individual quota reached. Resets in 5h0m0s."}}'; exit 1; fi
DIR="$HOME/.gemini/antigravity-cli/brain/conversation-1"; mkdir -p "$DIR"
{ printf '\xff\xd8\xff\xe0'; head -c 4000 /dev/zero; } > "$DIR/merkbild_v1.jpg"
echo '{"event":"result","conversation_id":"conversation-1","result":{"status":"SUCCESS","response":"done","usage":{"input_tokens":1,"output_tokens":1}}}'
`;

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const codexAuth = () => {
  const jwt = `${b64({ alg: "none" })}.${b64({ email: "student@example.test", exp: Math.floor(Date.now() / 1000) + 36_000, "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } })}.sig`;
  return JSON.stringify({ auth_mode: "chatgpt", tokens: { id_token: jwt, access_token: jwt, refresh_token: "rt" } });
};

async function child(bin: string) {
  Object.assign(process.env, {
    ADMIN_EMAILS: OWNER, GEMINI_SUBSCRIPTION_EMAILS: OWNER, NEXTAUTH_SECRET: "test-secret-for-pictures", GEMINI_CLI_TOKEN_LOGINS: "1", GEMINI_CLI_LOCAL_LOGIN: "", GEMINI_CLI_RELAY_URL: "",
    GEMINI_CLI_OAUTH_CREDS: JSON.stringify({ auth_method: "stub", id_token: "x", token: "google" }), GEMINI_API_KEY: "stand-in-gemini-key", PATH: `${bin}:${process.env.PATH}`,
  });
  for (const k of ["UNI_PORTAL_SECRET", "GEMINI_CLI_SESSIONS_PER_LOGIN", "SERVICE_ROLE"]) delete process.env[k];
  console.log = console.warn = () => {};
  const mode = (codex: string, agy = "ok") => { fs.writeFileSync(path.join(bin, "mode"), codex); fs.writeFileSync(path.join(bin, "agy.mode"), agy); };
  type Call = { picture: boolean; args: string[]; stdin: string; home: string; config: string; instructions: string; at: number };
  const calls = (): Call[] => (fs.existsSync(path.join(bin, "codex.jsonl")) ? fs.readFileSync(path.join(bin, "codex.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  mode("ok");

  const { prisma } = await import("../src/lib/db");
  const { saveCodexLogin } = await import("../src/lib/llm/codex-login");
  const { codexGenerateImage, pictureFailure } = await import("../src/lib/llm/codex-image");
  const { drawPicture, picturesAllowed } = await import("../src/lib/llm/subscription-picture");
  const { forgetSubscriptionPair, pairSideOut } = await import("../src/lib/llm/subscription-pair");
  const { generateContentWithRetry } = await import("../src/lib/llm/gemini-retry");
  const { merkbildPromptFor } = await import("../src/lib/quiz/concept-image-prompt");
  const { sweepConceptImages } = await import("../src/lib/quiz/concept-image-sweep");
  const store = await import("../src/lib/concepts/concept-image-store");

  const owner = await prisma.user.create({ data: { email: OWNER, plan: "personal" } });
  const guest = await prisma.user.create({ data: { email: "guest@example.test", plan: "free" } });
  await prisma.appConfig.create({ data: {
    userId: owner.id, currentSemester: 1, modulePresets: "[]", language: "german", modelOverride: true, conceptsOverride: true, conceptEngine: "team", aiModel: "codex-sol-latest", stepModels: "{}",
  } });
  await prisma.appConfig.create({ data: { userId: guest.id, currentSemester: 1, modulePresets: "[]", language: "german", aiModel: "codex-sol-latest", stepModels: "{}" } });
  const choose = async (aiModel: string, aiPairModel: string | null = null) => {
    await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiModel, aiPairModel } });
    forgetSubscriptionPair(owner.id);
  };
  await saveCodexLogin(codexAuth());
  const caught = (p: Promise<unknown>) => p.then(() => null, (e: Error & { kind?: string }) => e);

  title("§1 one picture");
  const brief = merkbildPromptFor({ concept: "Varianz", kind: "Definition", module: "Statistik", lecture: "Streuung", facts: ["Mittlere quadrierte Abweichung vom Mittelwert."] }, "german");
  const english = merkbildPromptFor({ concept: "Variance", kind: "Definition", module: "Statistics", lecture: "Spread", facts: ["Mean squared deviation."] }, "english");
  check("ChatGPT gets the same picture to draw, without agy's orders", brief.picturePrompt.includes("Varianz") && brief.picturePrompt.includes("KEIN Text") && !/image-generator|Dateipfad|\{\{/.test(brief.picturePrompt)
    && english.picturePrompt.includes("NO text") && !/image-generator|file path|\{\{/.test(english.picturePrompt) && /image-generator/.test(brief.prompt));
  const described = (prompt: string, tail: number) => prompt.split("\n\n").slice(1, tail || undefined).join("\n\n");
  check("…described in the same words, in both languages", [brief, english].every((b) => described(b.picturePrompt, 0) === described(b.prompt, -1)));
  const img = await codexGenerateImage(brief.picturePrompt, { userId: owner.id });
  const run = calls()[0];
  check("a real image file comes back", img.mimeType === "image/png" && img.bytes.length === 4008 && img.servedModel === "gpt-6-luna");
  check("the prompt goes word for word; the instructions forbid files", run.stdin === brief.picturePrompt && /exactly once/.test(run.instructions) && /no file path/.test(run.instructions));
  check("the image tool is on for this run alone", run.args.includes("features.code_mode_host=true") && run.config.includes("image_generation = false") && run.config.includes("code_mode_host = false") && run.args.join(" ").includes("-s read-only"));
  check("nothing stays in the CLI's home", fs.readdirSync(path.join(run.home, "generated_images")).length === 0);

  title("§2 why there is none");
  const fails = async (m: string) => { mode(m); return caught(codexGenerateImage("x", { userId: owner.id })); };
  const limit = await fails("limit");
  check("the limit, with its reset out of the tool's own message", limit?.kind === "quota" && limit.message.includes("resets in 0d2h0m"), limit?.message);
  const no = await fails("refused");
  check("a refused picture says why", no?.kind === "other" && no.message.includes("rejected by the safety system"), no?.message);
  check("a run without a picture, or with a file that is none", (await fails("none"))?.message === "Codex: the run ended without a picture" && (await fails("junk"))?.message === "Codex: the run ended without a picture");
  check("other noise on stderr is no reason", pictureFailure("WARNING: could not create PATH aliases") === null);
  check("a refused sign-in is one", (await fails("401"))?.kind === "auth");
  const before = calls().length;
  check("a stranger's picture is refused before any run", (await caught(codexGenerateImage("x", { userId: guest.id })))?.kind === "plan" && !(await picturesAllowed(guest.id)) && calls().length === before);

  title("§3 beside the queue");
  mode("slow");
  const ask = () => generateContentWithRetry({} as never, "codex-sol-latest", { contents: [{ role: "user", parts: [{ text: "Was ist ein Median?" }] }] } as never, () => {}, "test", owner.id);
  let drawn = 0;
  const slow = [1, 2].map(() => codexGenerateImage("x", { userId: owner.id }).then(() => { drawn++; }));
  await sleep(700);
  await ask();
  check("two pictures being drawn do not keep a text waiting", drawn === 0, drawn);
  await Promise.all(slow);

  title("§4 who draws");
  mode("ok");
  const by = async () => ((await drawPicture({ google: "FOR-GOOGLE", chatgpt: "FOR-CHATGPT" }, { userId: owner.id })).mimeType === "image/png" ? "codex" : "abo");
  check("ChatGPT alone", (await by()) === "codex" && calls().at(-1)!.stdin === "FOR-CHATGPT" && (await picturesAllowed(owner.id)));
  await choose("gemini-cli-flash-latest");
  check("Google alone", (await by()) === "abo" && fs.readFileSync(path.join(bin, "agy.log"), "utf8").trim() === "FOR-GOOGLE" && (await picturesAllowed(owner.id)));
  await choose("gemini-flash-latest");
  check("on the paid API none is ordered", !(await picturesAllowed(owner.id)) && !(await store.imageSettings(owner.id)).made);
  await choose("gemini-cli-flash-latest", "codex-sol-latest");
  const turns = [await by(), await by(), await by(), await by()];
  check("both: in turn", turns.join() === "abo,codex,abo,codex", turns);
  mode("limit");
  check("ChatGPT at its limit: Google draws, and the texts' state stays untouched", [await by(), await by(), await by()].join() === "abo,abo,abo" && !pairSideOut(owner.id, "codex"));
  forgetSubscriptionPair(owner.id);
  mode("ok", "limit");
  check("Google at its limit: ChatGPT draws", [await by(), await by()].join() === "codex,codex");

  title("§5 the sweep");
  const lecture = await prisma.conceptLecture.create({ data: { userId: owner.id, uploadId: "u1", title: "Streuung", semester: 1, subjectMain: "Statistik", status: "ready" } });
  const concept = (name: string, handle: string) => prisma.concept.create({ data: { userId: owner.id, lectureId: lecture.id, semester: 1, subjectMain: "Statistik", handle, name, rank: "A", card: "{}", kern: true } });
  const one = await concept("Varianz", "K1"), two = await concept("Median", "K2");
  await choose("codex-sol-latest");
  const saved: string[] = [];
  const sweep = () => sweepConceptImages(owner.id, new Date(), { saveBlob: async (p) => { saved.push(p); return `stored://${p}`; }, deleteBlob: async () => {} });
  await store.armConceptImage(owner.id, one.id);
  const first = await sweep();
  const row = await prisma.conceptImage.findFirstOrThrow({ where: { conceptId: one.id } });
  check("a picture of ChatGPT is stored and shown", first.generated === 1 && row.status === "ready" && row.mimeType === "image/png" && saved[0]?.endsWith(".png") === true, [first, row.error]);
  await choose("gemini-cli-flash-latest", "codex-sol-latest");
  mode("limit", "limit");
  await store.armConceptImage(owner.id, two.id);
  const second = await sweep();
  const waits = await prisma.conceptImage.findFirstOrThrow({ where: { conceptId: two.id } });
  const hours = (waits.notBefore!.getTime() - Date.now()) / 3_600_000;
  check("both used up: it waits for the sooner reset (2 h, not 5) and costs no try", second.deferred === 1 && waits.status === "pending" && waits.attempts === 0 && Math.abs(hours - 2.03) < 0.05 && waits.error!.startsWith("Abo-Kontingent leer bis"), [hours, waits.error]);

  await prisma.$disconnect().catch(() => {});
  process.exit(failures ? 1 : 0);
}

if (process.argv[2] === "child") {
  child(process.argv[3]).catch((err) => { console.error(err); process.exit(1); });
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-picture-test-"));
  let status = 1;
  try {
    const db = path.join(dir, "pictures.db"), bin = path.join(dir, "bin"), tmp = path.join(dir, "tmp");
    fs.mkdirSync(bin);
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(bin, "agy"), AGY, { mode: 0o755 });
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
  if (status !== 0) { console.error("\nChatGPT picture checks FAILED"); process.exit(1); }
  console.log("\nall ChatGPT picture checks passed");
}
