// @suite apikey
/**
 * Settings › „KI“: what the app runs on, and the owner's account setting itself up — run with `npm run test:apikey`.
 *
 *   1. the source (src/lib/llm/ai-source.ts): read off the default model; choosing one keeps only its own picks;
 *   2. the API key (src/lib/llm/gemini-api-key.ts): checked for shape, stored sealed, never in a view or a log line, the
 *      stored one before the env's, an unreadable one said so, a refusal told from „no answer“, and a call without a key
 *      or with a refused one fails under one name that the queue lets wait and the error text explains;
 *   3. the owner (src/lib/access/owner-setup.ts): an address on ADMIN_EMAILS gets everything at the first visit, on a
 *      database nobody seeded, and the clock finds it; a second visit writes nothing; a stranger gets nothing;
 *   4. what is missing (src/lib/llm/ai-setup.ts): no login, no key, each in both languages; ready once it is there, and the
 *      queue's lanes follow the source (src/lib/team/team-drain.ts › teamLanes);
 *   5. a login or key that arrives wakes the tasks that waited for one, and no others (src/lib/team/team-quota-pause.ts).
 *
 * A throwaway SQLite (`prisma db push`), a listing function instead of Google: no network, no LLM call.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

const OWNER = "owner@example.test";
const KEY = "stand-in-key-for-the-suite-0001";
const OTHER_KEY = "stand-in-key-for-the-suite-0002";

async function child() {
  process.env.ADMIN_EMAILS = `someone@example.test, ${OWNER.toUpperCase()}`;
  process.env.NEXTAUTH_SECRET = "test-secret-for-the-ai-setup";
  process.env.GEMINI_CLI_TOKEN_LOGINS = "1";
  process.env.GEMINI_CLI_OAUTH_CREDS = "";
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  for (const name of ["GEMINI_SUBSCRIPTION_EMAILS", "GEMINI_API_KEY", "UNI_PORTAL_SECRET", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[name];

  const { prisma } = await import("../src/lib/db");
  const { SOURCE_MODEL, aiSourceOf, isAiSource, picksForSource } = await import("../src/lib/llm/ai-source");
  const { GEMINI_MODELS, SUBSCRIPTION_MODELS } = await import("../src/lib/llm/gemini-models");
  const { TEAM_ALL_KEY, TEAM_API_MODELS, TEAM_ROLE_MODELS } = await import("../src/lib/team/team-role-picks");
  const keys = await import("../src/lib/llm/gemini-api-key");
  const { FIRST_MODEL, ownerNeedsSetup, setUpOwner } = await import("../src/lib/access/owner-setup");
  const { accessFor, accessForUser } = await import("../src/lib/access/access");
  const { aiMissing, sourceReady } = await import("../src/lib/llm/ai-setup");
  const { teamUsers } = await import("../src/lib/team/team-kick");
  const { teamLanes } = await import("../src/lib/team/team-drain");
  const { forgetTeamModelConfig } = await import("../src/lib/team/team-models");
  const { wakeParked } = await import("../src/lib/team/team-quota-pause");
  const { classifyFailure } = await import("../src/lib/concepts/concept-team-policy");
  const { conceptRunErrorMessage } = await import("../src/lib/concepts/concept-run-errors");
  const { FLASH_STEP_KEY } = await import("../src/lib/concepts/concept-team-contract");
  const { invalidateGeminiCliLoginCache, sealCliToken } = await import("../src/lib/llm/gemini-cli-logins");

  console.log("§1 the source");
  check("each source starts on its own Flash, an id the pickers offer", SUBSCRIPTION_MODELS.some((m) => m.id === SOURCE_MODEL.abo) && GEMINI_MODELS.some((m) => m.id === SOURCE_MODEL.api)
    && aiSourceOf(SOURCE_MODEL.abo) === "abo" && aiSourceOf(SOURCE_MODEL.api) === "api");
  check("the first entry of either list is that model (Settings shows it as „Flash (empfohlen)“)", TEAM_ROLE_MODELS[0].id === SOURCE_MODEL.abo && TEAM_API_MODELS[0].id === SOURCE_MODEL.api);
  check("every model offered on the API is a selectable one of the API", TEAM_API_MODELS.every((m) => GEMINI_MODELS.some((g) => g.id === m.id) && aiSourceOf(m.id) === "api"));
  check("the key for everything is the one the team resolves through", TEAM_ALL_KEY === FLASH_STEP_KEY);
  check("the three sources are sources, and nothing else", isAiSource("abo") && isAiSource("codex") && isAiSource("api") && !isAiSource("muse") && !isAiSource(null));
  const mixed = {
    topic_scan: "gemini-cli-argon-latest", "team:reader": "gemini-cli-exact-gemini-4-neon", "team:builder": "gemini-pro-latest",
    "effort:model:gemini-cli-flash-latest": "medium", "effort:step:team:reader": "xhigh",
  };
  check("on the subscription no paid pick stays, the thinking levels do", JSON.stringify(Object.keys(picksForSource(mixed, "abo"))) === JSON.stringify(Object.keys(mixed).filter((k) => k !== "team:builder")));
  check("on the API no subscription pick stays", JSON.stringify(Object.keys(picksForSource(mixed, "api"))) === JSON.stringify(["team:builder", "effort:model:gemini-cli-flash-latest", "effort:step:team:reader"]));

  console.log("§2 the API key");
  const said: string[] = [];
  const real = { log: console.log, warn: console.warn, error: console.error };
  const listen = () => { for (const k of ["log", "warn", "error"] as const) console[k] = (...a: unknown[]) => { said.push(a.map(String).join(" ")); real[k](...a); }; };
  const deaf = () => Object.assign(console, real);
  const shape = (raw: unknown) => { const r = keys.normalizeApiKey(raw); return r.ok ? r.key : r.reason; };
  check("trimmed; empty, too short, with a space or a line break inside: refused", shape(` ${KEY}\n`) === KEY && shape("  ") === "empty" && shape(undefined) === "empty" && shape("abc") === "shape"
    && shape(`${KEY} ${KEY}`) === "shape" && shape(`${KEY}\n${KEY}`) === "shape");
  check("nothing stored, nothing in the env: none", JSON.stringify(await keys.geminiApiKeyView()) === JSON.stringify({ source: null, unreadable: false }) && !(await keys.hasGeminiApiKey()));
  const refused = await (await keys.geminiClient()).models.generateContent({ model: "gemini-flash-latest", contents: "2 + 2" }).then(() => null, (e: unknown) => e);
  check("a call without a key fails by name, before any network", refused instanceof keys.GeminiApiKeyError && refused.reason === "missing", String(refused));
  process.env.GEMINI_API_KEY = OTHER_KEY;
  check("the env's key serves while none is stored", (await keys.geminiApiKeyView()).source === "env");
  listen();
  await keys.saveGeminiApiKey(KEY);
  const row = await prisma.globalConfig.findUniqueOrThrow({ where: { id: "global" } });
  const asked: string[] = [];
  const list = async (key: string) => { asked.push(key); };
  check("stored sealed, not as typed", !!row.geminiApiKeyEnc && !row.geminiApiKeyEnc.includes(KEY) && !Buffer.from(row.geminiApiKeyEnc, "base64").toString("latin1").includes(KEY));
  check("the stored one wins over the env's", (await keys.geminiApiKeyView()).source === "settings" && (await keys.checkStoredGeminiApiKey(list)) === "ok" && asked.join() === KEY, asked.length);
  check("the view says where it comes from and nothing else", JSON.stringify(await keys.geminiApiKeyView()) === JSON.stringify({ source: "settings", unreadable: false }));
  process.env.NEXTAUTH_SECRET = "another-secret-after-a-reinstall";
  const locked = await keys.geminiApiKeyView();
  check("a key sealed under another secret: said so, and the env's serves", locked.unreadable && locked.source === "env", locked);
  process.env.NEXTAUTH_SECRET = "test-secret-for-the-ai-setup";
  const fails = (err: unknown) => keys.checkGeminiApiKey(KEY, async () => { throw err; });
  check("Google's „not valid“, a 403 and a 400 refuse it; no network and a 500 are no verdict", (await fails(new Error("API key not valid. Please pass a valid API key."))) === "refused"
    && (await fails(Object.assign(new Error("x"), { status: 403 }))) === "refused" && (await fails(Object.assign(new Error("x"), { status: 400 }))) === "refused"
    && (await fails(new TypeError("fetch failed"))) === "unreachable" && (await fails(Object.assign(new Error("x"), { status: 500 }))) === "unreachable");
  await keys.removeGeminiApiKey();
  check("removed: the env's again, the column empty", (await keys.geminiApiKeyView()).source === "env" && (await prisma.globalConfig.findUniqueOrThrow({ where: { id: "global" } })).geminiApiKeyEnc === null);
  delete process.env.GEMINI_API_KEY;
  check("…and none to check without either", (await keys.checkStoredGeminiApiKey(list)) === null);
  deaf();
  check("no key in any line of all this", !said.some((l) => l.includes(KEY) || l.includes(OTHER_KEY)));
  for (const reason of ["missing", "refused"] as const) {
    const err = new keys.GeminiApiKeyError(reason);
    check(`„${reason}“: the queue lets the task wait, the text names the tab`, classifyFailure(err) === "long_park"
      && conceptRunErrorMessage("upload", "german", err, "none").includes("Einstellungen unter „KI“") && conceptRunErrorMessage("upload", "english", err, "none").includes("Settings under “AI”"),
      { cls: classifyFailure(err), text: conceptRunErrorMessage("upload", "german", err, "none") });
  }

  console.log("§3 the owner's account");
  const owner = await prisma.user.create({ data: { email: OWNER } });
  const guest = await prisma.user.create({ data: { email: "stranger@example.test" } });
  const read = async (id: string) => {
    const [user, config] = await Promise.all([prisma.user.findUnique({ where: { id } }), prisma.appConfig.findUnique({ where: { userId: id } })]);
    return { user, config };
  };
  const before = await read(owner.id);
  check("a fresh address on ADMIN_EMAILS (any case) needs it, a stranger never", ownerNeedsSetup(before.user, before.config) && !ownerNeedsSetup((await read(guest.id)).user, null) && !ownerNeedsSetup(null, null));
  check("the first models are the sources' own (ChatGPT is chosen later, never the start)", FIRST_MODEL.abo === SOURCE_MODEL.abo && FIRST_MODEL.api === SOURCE_MODEL.api && Object.keys(FIRST_MODEL).length === 2);
  await setUpOwner(owner.id, OWNER, before.config);
  const after = await read(owner.id);
  const access = accessFor(after.user, after.config);
  check("then: Konzept-Lernen on the team engine, own models, handwriting, no bill, the subscription without a paid fallback",
    access.concepts && access.conceptEngine === "team" && access.selfModels && access.scribble && !access.billed && access.subscriptionProvider && access.subscriptionOnly, access);
  check("…and nothing this copy leaves out", !access.uniPortal && !access.chem);
  check("…on the subscription's Flash", after.config?.aiModel === SOURCE_MODEL.abo);
  check("it is set up now; a second visit writes nothing", !ownerNeedsSetup(after.user, after.config));
  check("the clock finds this account and no other", (await teamUsers()).map((u) => u.id).join() === owner.id);
  await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiModel: SOURCE_MODEL.api, conceptEngine: "ladder" } });
  const broken = await read(owner.id);
  check("a lost column is repaired…", ownerNeedsSetup(broken.user, broken.config));
  await setUpOwner(owner.id, OWNER, broken.config);
  const repaired = await read(owner.id);
  check("…without touching the source he chose", repaired.config?.conceptEngine === "team" && repaired.config.aiModel === SOURCE_MODEL.api, repaired.config?.aiModel);
  // The settings route creates a bare row when it is asked first: the page's setup has to complete it.
  await prisma.appConfig.create({ data: { userId: guest.id, currentSemester: 1, modulePresets: "[]", language: "english", aiModel: SOURCE_MODEL.api } });
  check("a stranger with a row of settings has no access to anything", !(await accessForUser(guest.id)).concepts && !(await accessForUser(guest.id)).subscriptionProvider);

  console.log("§4 what is missing");
  const de = (await aiMissing(owner.id)) ?? "";
  check("on the API without a key: says so and where", de.includes("API-Schlüssel") && de.includes("Einstellungen") && de.includes("„KI“") && !(await sourceReady(owner.id, "api")), de);
  process.env.GEMINI_API_KEY = KEY;
  check("with one: nothing missing", (await aiMissing(owner.id)) === null && (await sourceReady(owner.id, "api")));
  delete process.env.GEMINI_API_KEY;
  await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiModel: SOURCE_MODEL.abo, language: "english" } });
  const en = (await aiMissing(owner.id)) ?? "";
  check("on the subscription without a login: the Google account, in English for an English account", en.includes("Google account") && en.includes("Settings") && !(await sourceReady(owner.id, "abo")), en);
  await prisma.geminiCliLogin.create({ data: { email: "abo@example.test", tokenEnc: sealCliToken(JSON.stringify({ auth_method: "stub", token: "stub" })) } });
  invalidateGeminiCliLoginCache();
  check("with a login: nothing missing", (await aiMissing(owner.id)) === null && (await sourceReady(owner.id, "abo")));
  check("a stranger is not served by it", !(await sourceReady(guest.id, "abo")));
  const lanes = async () => { forgetTeamModelConfig(); return (await teamLanes(owner.id)).map((l) => l.kind).join(); };
  const onAbo = await lanes();
  await prisma.appConfig.update({ where: { userId: owner.id }, data: { aiModel: SOURCE_MODEL.api } });
  check("the queue: a lane for the login on the subscription, two for the API once that is the source", onAbo === "code,abo,api" && (await lanes()) === "code,api,api", onAbo);

  console.log("§5 waiting work wakes up");
  const now = new Date("2026-12-30T10:00:00.000Z"), night = new Date("2026-12-31T01:00:00.000Z"), past = new Date("2026-12-30T09:00:00.000Z");
  const run = await prisma.conceptRun.create({ data: { userId: owner.id, kind: "upload", priorityClass: 1, callCap: 10 } });
  const task = (key: string, status: string, parkReason: string | null, notBefore: Date | null) =>
    prisma.conceptTask.create({ data: { runId: run.id, userId: owner.id, key, role: "reader", priorityClass: 1, status, parkReason, notBefore } });
  await task("no-login", "parked", "long_park", night);
  await task("quota", "parked", "quota", night);
  await task("due", "parked", "quota", past);
  await task("backoff", "parked", "transient", night);
  await task("later", "queued", null, night);
  await prisma.conceptDrainer.create({ data: { userId: owner.id, quotaPauseUntil: night } });
  const woken = await wakeParked(owner.id, now);
  const at = Object.fromEntries((await prisma.conceptTask.findMany({ where: { runId: run.id } })).map((t) => [t.key, t.notBefore?.toISOString()]));
  check("the two that waited for an AI may run now; a due one, a retry and a planned one keep their time", woken === 2 && at["no-login"] === now.toISOString() && at.quota === now.toISOString()
    && at.due === past.toISOString() && at.backoff === night.toISOString() && at.later === night.toISOString(), { woken, at });
  check("the quota pause is over", (await prisma.conceptDrainer.findUniqueOrThrow({ where: { userId: owner.id } })).quotaPauseUntil === null);
  check("another account's tasks are not touched", (await wakeParked(guest.id, now)) === 0);

  await prisma.$disconnect().catch(() => {});
  process.exit(failures ? 1 : 0);
}

if (process.argv[2] === "child") {
  child().catch((err) => { console.error(err); process.exit(1); });
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-setup-test-"));
  let status = 1;
  try {
    const db = path.join(dir, "ai.db");
    // `--url` overrides prisma.config.ts, so no env of the developer's can aim this at a database that matters.
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${db}`], { stdio: "pipe" });
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: `file:${db}` };
    delete env.TURSO_DATABASE_URL;
    delete env.TURSO_AUTH_TOKEN;
    status = spawnSync("npx", ["tsx", fileURLToPath(import.meta.url), "child"], { stdio: "inherit", env }).status ?? 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (status !== 0) { console.error("\nAI setup checks FAILED"); process.exit(1); }
  console.log("\nall AI setup checks passed");
}
