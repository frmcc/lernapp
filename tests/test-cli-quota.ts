// @suite cliquota
/**
 * The Abo quota behind the sidebar's meter and its details (src/lib/llm/gemini-cli-quota.ts,
 * gemini-cli-quota-total.ts) — run with `npm run test:cliquota`.
 *
 * What this exists to pin:
 *
 *   1. parseAgyUsage reads Google's quota out of every shape `agy -p "/usage"` may print: agy 1.5's measured payload
 *      (groups of models, each with a weekly and a 5-hour bucket, named after the group) and its text twin, and the
 *      shapes accepted before it was known (a model map with quotaInfo, buckets per refill window under a model, a
 *      record list with used percentages and seconds to the reset, an envelope carrying tab-separated text, plain
 *      records with or without a header or window column) — one line per model AND window (the session, the week);
 *      an OAuth prompt, a refusal envelope or prose yield nothing, and a repeat counts once;
 *   2. the meter's total over the view (aboQuotaTotal; its rules one by one: tests/test-cli-quota-total.ts);
 *   3. aboQuotaView reads every login once — the server login, each row, paused ones too — in its own HOME with
 *      its own token, through `-p /usage --output-format json`, and answers from its cache until `refresh`; two
 *      looks at once share one read per login; `mine` marks the logins the asking account dispatches on (its own
 *      beat the shared ones, a paused one never);
 *   4. a refusal becomes agy's own reason (not its progress line), an answer in no known form comes back as
 *      text, a failed read waits two minutes for its retry, and no token ever reaches the view;
 *   5. a login whose gate a generation holds is `busy` after the short wait and keeps its last read for that look,
 *      while its read stays in line and lands, with one spawn, once the generation lets go; a bench shows; where
 *      token logins cannot run, rows are untestable and never spawned; a row with the server login's address
 *      stands in for it;
 *   6. the Konzept-Lernen calls per login: finished tasks in 24 hours and 7 days, by address in any case.
 *
 * A stub `agy` on PATH answers `/usage` per token; a throwaway SQLite (`prisma db push`) holds the rows. No LLM
 * call, no quota, no network. Content: none beyond model names (root rule 12 is about lecture content).
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OWN = "frank@example.test";
const SECOND = "emma@example.test";
const PAUSED = "paula@example.test";
/** agy's Linux token file; `token` is what the stub reads back. SECRET marks what must never reach the view. */
const tokenFor = (who: string) => JSON.stringify({ auth_method: "stub", id_token: "x", token: `${who}-SECRET` });

/** `/usage` per token, in agy 1.5.12's shape (measured 2026-11-26): a group of models with a weekly and a 5-hour
 *  bucket, the Gemini 5-hour share depending on who asks, and the untouched Claude and GPT group with its 1970
 *  reset; a refusal (after agy's progress line) for AGY_STUB_FAIL, prose for AGY_STUB_ODD. Every spawn is logged
 *  who|args. */
const STUB = String.raw`#!/bin/bash
WHO=$(grep -o '"token":"[^"]*"' "$HOME/.gemini/antigravity-cli/antigravity-oauth-token" 2>/dev/null | tail -1 | cut -d'"' -f4 | sed 's/-SECRET$//')
[ -z "$WHO" ] && WHO=none
echo "$WHO|$*" >> "$AGY_STUB_LOG"
[ "$1 $2" = "-p /usage" ] || { echo "unexpected: $*" >&2; exit 2; }
case ",$AGY_STUB_FAIL," in *",$WHO,"*) echo "Fetching available models..." >&2; echo "Error: authentication required. Run 'agy' to log in, then retry." >&2; exit 1;; esac
if [ "$WHO" = "$AGY_STUB_ODD" ]; then echo "Your plan renews soon."; exit 0; fi
case "$WHO" in frank) LEFT=0.72;; emma) LEFT=0.15;; *) LEFT=0.5;; esac
printf '{"status":"SUCCESS","command":{"name":"usage","data":{"groups":[{"name":"Gemini Models","buckets":[{"id":"gemini-weekly","name":"Weekly Limit Remaining","window":"weekly","remaining_fraction":0.4,"reset_time":"2026-11-07T09:12:00Z"},{"id":"gemini-5h","name":"Five Hour Limit Remaining","window":"5h","remaining_fraction":%s,"reset_time":"2026-11-03T13:00:00Z"}]},{"name":"Claude and GPT models","buckets":[{"id":"3p-weekly","name":"Weekly Limit Remaining","window":"weekly","remaining_fraction":1,"reset_time":"1970-01-01T00:00:00Z"},{"id":"3p-5h","name":"Five Hour Limit Remaining","window":"5h","remaining_fraction":1,"reset_time":"1970-01-01T00:00:00Z"}]}]}}}\n' "$LEFT"
`;

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const js = JSON.stringify;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function child() {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-quota-stub-"));
  fs.writeFileSync(path.join(stubDir, "agy"), STUB, { mode: 0o755 });
  const logFile = path.join(stubDir, "spawns.log");
  fs.writeFileSync(logFile, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape, as in test:clilogins: the server login is a token file, no keychain, no relay; token logins
  // forced on (a Mac never runs them otherwise).
  process.env.GEMINI_CLI_OAUTH_CREDS = tokenFor("frank");
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  process.env.GEMINI_SUBSCRIPTION_EMAILS = OWN;
  process.env.NEXTAUTH_SECRET = "test-secret-for-cli-quota";
  process.env.GEMINI_CLI_TOKEN_LOGINS = "1";
  delete process.env.UNI_PORTAL_SECRET;
  delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
  delete process.env.AGY_STUB_FAIL;
  delete process.env.AGY_STUB_ODD;

  const { prisma } = await import("../src/lib/db");
  const { benchGeminiCliLogin, invalidateGeminiCliLoginCache, sealCliToken } = await import("../src/lib/llm/gemini-cli-logins");
  const { withAgySessionGate } = await import("../src/lib/llm/gemini-cli-runtime");
  const quota = await import("../src/lib/llm/gemini-cli-quota");
  const { aboQuotaTotal } = await import("../src/lib/llm/gemini-cli-quota-total");
  type View = Awaited<ReturnType<typeof quota.aboQuotaView>>;
  type Login = View["logins"][number];
  const spawns = () => fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => {
    const [who, args] = l.split("|");
    return { who, args };
  });
  const of = (v: View, email: string) => v.logins.find((l) => l.email === email);
  /** A login's Gemini 5-hour share, as the stub answers it per token. */
  const fiveH = (l: Login | undefined) => l?.quota?.models.find((m) => m.label === "Gemini Models" && m.window === "5h")?.remaining;
  const near = (a: number | null | undefined, b: number) => typeof a === "number" && Math.abs(a - b) < 1e-9;

  // §1 parseAgyUsage
  console.log("every shape /usage may print");
  const NOW = Date.parse("2026-11-03T08:00:00.000Z");
  const p = (s: string) => quota.parseAgyUsage(s, NOW);
  const GROUPS = [
    { name: "Gemini Models", description: "Models within this group: Gemini 4 Argon, Gemini 3.8 Flash", buckets: [
      { id: "gemini-weekly", name: "Weekly Limit Remaining", description: "You have used some of your weekly limit, it will fully refresh in 4 days, 22 hours.", window: "weekly", remaining_fraction: 0.7882156372070312, reset_time: "2026-12-01T01:01:20Z" },
      { id: "gemini-5h", name: "Five Hour Limit Remaining", description: "You have used some of your 5-hour limit, it will fully refresh in 2 hours, 32 minutes.", window: "5h", remaining_fraction: 0.729473888874054, reset_time: "2026-11-26T04:34:44Z" },
    ] },
    { name: "Claude and GPT models", description: "Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B", buckets: [
      { id: "3p-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 1, reset_time: "1970-01-01T00:00:00Z" },
      { id: "3p-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 1, reset_time: "1970-01-01T00:00:00Z" },
    ] },
  ];
  const RESPONSE = "Gemini Models\tWeekly Limit Remaining\t79%\t2026-12-01T01:01:20Z\nGemini Models\tFive Hour Limit Remaining\t73%\t2026-11-26T04:34:44Z\n"
    + "Claude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z\nClaude and GPT models\tFive Hour Limit Remaining\t100%\t1970-01-01T00:00:00Z\n";
  const real = p(js({ conversation_id: "", status: "SUCCESS", response: RESPONSE, duration_seconds: 0, num_turns: 0,
    usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 },
    command: { name: "usage", data: { description: "Within each group, models share a weekly limit and a 5-hour limit.", groups: GROUPS } } }));
  check("agy 1.5.12's payload: a group's weekly and 5-hour bucket as two lines named after the GROUP, the bucket's id kept; a 1970 reset is no time", js(real) === js([
    { label: "Gemini Models", id: "gemini-weekly", window: "weekly", remaining: 0.7882156372070312, resetAt: "2026-12-01T01:01:20.000Z" },
    { label: "Gemini Models", id: "gemini-5h", window: "5h", remaining: 0.729473888874054, resetAt: "2026-11-26T04:34:44.000Z" },
    { label: "Claude and GPT models", id: "3p-weekly", window: "weekly", remaining: 1, resetAt: null },
    { label: "Claude and GPT models", id: "3p-5h", window: "5h", remaining: 1, resetAt: null },
  ]), js(real));
  const realText = p(js({ status: "SUCCESS", response: RESPONSE }));
  check("its text twin alone: the window written out after the group's name („Five Hour Limit Remaining“ → 5h)", js(realText) === js([
    { label: "Gemini Models", id: null, window: "weekly", remaining: 0.79, resetAt: "2026-12-01T01:01:20.000Z" },
    { label: "Gemini Models", id: null, window: "5h", remaining: 0.73, resetAt: "2026-11-26T04:34:44.000Z" },
    { label: "Claude and GPT models", id: null, window: "weekly", remaining: 1, resetAt: null },
    { label: "Claude and GPT models", id: null, window: "5h", remaining: 1, resetAt: null },
  ]), js(realText));
  const map = p(js({ models: {
    "gemini-3.8-flash": { displayName: "Gemini 3.8 Flash", quotaInfo: { remainingFraction: 0.72, resetTime: "2026-11-03T13:00:00Z" } },
    "gemini-4-argon": { displayName: "Argon", quotaInfo: { remainingFraction: 0.18, resetTime: "2026-11-07T09:12:00Z" } },
    "claude-opus-5-5": { quotaInfo: { remainingFraction: 1 } },
  } }));
  check("a model map with quotaInfo: each model named by its displayName, else its key; the key kept as its id", js(map) === js([
    { label: "Gemini 3.8 Flash", id: "gemini-3.8-flash", window: null, remaining: 0.72, resetAt: "2026-11-03T13:00:00.000Z" },
    { label: "Argon", id: "gemini-4-argon", window: null, remaining: 0.18, resetAt: "2026-11-07T09:12:00.000Z" },
    { label: "claude-opus-5-5", id: "claude-opus-5-5", window: null, remaining: 1, resetAt: null },
  ]), js(map));
  const buckets = p(js({ models: [
    { model_id: "gemini-3.8-flash", display_name: "Gemini 3.8 Flash", quota_buckets: [
      { refresh_window_label: "5h", remaining_fraction: 0.72, reset_time: "2026-11-03T13:00:00Z" },
      { refresh_window_label: "Weekly", remaining_fraction: 0.4, reset_time: "2026-11-07T09:12:00Z" },
    ] },
    { model_id: "gemini-4-argon", display_name: "Gemini 4 Argon", quota_buckets: { "5h": { remaining_fraction: 0.5 }, weekly: { remaining_fraction: 0.9, reset_in_seconds: 86_400 } } },
  ] }));
  check("buckets per model, as a list or keyed by window: one line per window, named after the model holding them", js(buckets) === js([
    { label: "Gemini 3.8 Flash", id: "gemini-3.8-flash", window: "5h", remaining: 0.72, resetAt: "2026-11-03T13:00:00.000Z" },
    { label: "Gemini 3.8 Flash", id: "gemini-3.8-flash", window: "Weekly", remaining: 0.4, resetAt: "2026-11-07T09:12:00.000Z" },
    { label: "Gemini 4 Argon", id: "gemini-4-argon", window: "5h", remaining: 0.5, resetAt: null },
    { label: "Gemini 4 Argon", id: "gemini-4-argon", window: "weekly", remaining: 0.9, resetAt: new Date(NOW + 86_400_000).toISOString() },
  ]), js(buckets));
  const list = p(js({ usage: [
    { model: "Gemini 3.8 Flash", used_percentage: 28, reset_in_seconds: 3600 },
    { model: "Gemini 4 Argon", remaining_percentage: 40, resets_at: 1762500000 },
  ] }));
  check("a record list: a used percentage turns into what is left; seconds and epoch seconds into times", js(list) === js([
    { label: "Gemini 3.8 Flash", id: "Gemini 3.8 Flash", window: null, remaining: 0.72, resetAt: new Date(NOW + 3_600_000).toISOString() },
    { label: "Gemini 4 Argon", id: "Gemini 4 Argon", window: null, remaining: 0.4, resetAt: new Date(1762500000 * 1000).toISOString() },
  ]), js(list));
  const envelope = p(js({ status: "SUCCESS", response: "MODEL\tREMAINING\tRESETS\nGemini 3.8 Flash\t72%\t2026-11-03T13:00:00Z\nClaude Sonnet 5.5\t100%\t-\n" }));
  check("an envelope carrying tab-separated records under a header", js(envelope) === js([
    { label: "Gemini 3.8 Flash", id: null, window: null, remaining: 0.72, resetAt: "2026-11-03T13:00:00.000Z" },
    { label: "Claude Sonnet 5.5", id: null, window: null, remaining: 1, resetAt: null },
  ]), js(envelope));
  const windows = p("MODEL\tWINDOW\tREMAINING\tRESETS\nGemini 3.8 Flash\t5h\t72%\t2026-11-03T13:00:00Z\nGemini 3.8 Flash\tweekly\t40%\t2026-11-07T09:12:00Z\n");
  check("a window column: the session and the week as two lines of one model", js(windows) === js([
    { label: "Gemini 3.8 Flash", id: null, window: "5h", remaining: 0.72, resetAt: "2026-11-03T13:00:00.000Z" },
    { label: "Gemini 3.8 Flash", id: null, window: "weekly", remaining: 0.4, resetAt: "2026-11-07T09:12:00.000Z" },
  ]), js(windows));
  const plain = p("Gemini 3.8 Flash\t72%\t4d2h3m18s");
  const plainReset = NOW + 4 * 86_400_000 + 2 * 3_600_000 + 3 * 60_000 + 18_000;
  check("a plain record without a header: a bare percentage is what is left, a duration counts from now", js(plain) === js([
    { label: "Gemini 3.8 Flash", id: null, window: null, remaining: 0.72, resetAt: new Date(plainReset).toISOString() },
  ]), js(plain));
  const before = p("Gemini 3.8 Flash\t5h\t72%\t3h12m");
  const after = p("Gemini 3.8 Flash\t72%\t5h");
  check("without a header a window token before the share is the window, after it the reset",
    before[0]?.window === "5h" && before[0]?.resetAt === new Date(NOW + 3 * 3_600_000 + 12 * 60_000).toISOString()
      && after[0]?.window === null && after[0]?.resetAt === new Date(NOW + 5 * 3_600_000).toISOString(), js([before, after]));
  const used = p("MODEL\tUSED\nGemini 3.8 Flash\t30%");
  check("a header that calls the share used", used.length === 1 && used[0].remaining === 0.7, js(used));
  check("an OAuth prompt, a refusal envelope, prose: nothing",
    p("Authentication required. Please visit the URL to log in:\n  https://accounts.google.com/o/oauth2/auth?x=1\n").length === 0
      && p(js({ status: "ERROR", error: "authentication failed or timed out" })).length === 0 && p("Your plan renews soon.").length === 0);
  const twice = p(js([{ model: "Gemini 3.8 Flash", remaining_fraction: 0.5 }, { model: "Gemini 3.8 Flash", remaining_fraction: 0.9 }]));
  check("a model and window count once, the first one", js(twice) === js([{ label: "Gemini 3.8 Flash", id: "Gemini 3.8 Flash", window: null, remaining: 0.5, resetAt: null }]), js(twice));

  // §2 the view: one read per login, the cache, the calls
  const user = await prisma.user.create({ data: { email: "owner@app.test" } });
  const emma = await prisma.geminiCliLogin.create({ data: { email: SECOND, tokenEnc: sealCliToken(tokenFor("emma")) } });
  await prisma.geminiCliLogin.create({ data: { email: PAUSED, tokenEnc: sealCliToken(tokenFor("paula")), enabled: false } });
  const run = await prisma.conceptRun.create({ data: { userId: user.id, kind: "upload", priorityClass: 1, callCap: 10 } });
  const H = 3_600_000;
  const task = (key: string, loginEmail: string | null, agoMs: number | null) => prisma.conceptTask.create({
    data: { runId: run.id, userId: user.id, key, role: "author", priorityClass: 1, loginEmail, finishedAt: agoMs === null ? null : new Date(Date.now() - agoMs) },
  });
  await task("t1", OWN, 1 * H);
  await task("t2", OWN, 2 * H);
  await task("t3", "Frank@Example.TEST", 3 * H);
  await task("t4", OWN, 72 * H);
  await task("t5", OWN, 100 * H);
  await task("t6", OWN, 240 * H); // older than a week
  await task("t7", OWN, null); // not finished
  await task("t8", SECOND, 2 * H);
  await task("t9", null, 1 * H); // served by the API

  console.log("one read per login, in its own home, through print mode's /usage");
  const v1 = await quota.aboQuotaView();
  check("three logins: the server login first, then the rows by age, the paused one too",
    v1.logins.map((l) => `${l.email}:${l.builtin ? "builtin" : "row"}:${l.active ? "on" : "off"}`).join() === `${OWN}:builtin:on,${SECOND}:row:on,${PAUSED}:row:off`,
    v1.logins.map((l) => l.email).join());
  const s1 = spawns();
  check("one spawn per login, each with its own token, `-p /usage --output-format json`",
    s1.length === 3 && ["frank", "emma", "paula"].every((w) => s1.some((s) => s.who === w)) && s1.every((s) => s.args === "-p /usage --output-format json"), js(s1));
  const own = of(v1, OWN);
  check("the server login's lines: the Gemini group per window (week 40 %, 5 h 72 %), the Claude and GPT group full", js(own?.quota?.models) === js([
    { label: "Gemini Models", id: "gemini-weekly", window: "weekly", remaining: 0.4, resetAt: "2026-11-07T09:12:00.000Z" },
    { label: "Gemini Models", id: "gemini-5h", window: "5h", remaining: 0.72, resetAt: "2026-11-03T13:00:00.000Z" },
    { label: "Claude and GPT models", id: "3p-weekly", window: "weekly", remaining: 1, resetAt: null },
    { label: "Claude and GPT models", id: "3p-5h", window: "5h", remaining: 1, resetAt: null },
  ]), js(own?.quota));
  check("emma's own share: 15 %", fiveH(of(v1, SECOND)) === 0.15, js(of(v1, SECOND)?.quota));
  check("mine without an asking account: the shared pool — the server login and emma, never the paused one",
    v1.logins.map((l) => (l.mine ? "mine" : "other")).join() === "mine,mine,other", js(v1.logins.map((l) => [l.email, l.mine])));
  const sum = aboQuotaTotal(v1, NOW);
  check("the meter's total over them: 5 h (72 % + 15 %) / 2, week 40 %, each with its reset; one login not counted",
    near(sum.session.left, 0.435) && sum.session.counted === 2 && sum.session.nextAt === "2026-11-03T13:00:00.000Z"
      && near(sum.week.left, 0.4) && sum.week.fullAt === "2026-11-07T09:12:00.000Z" && sum.others === 1, js([sum.session, sum.week, sum.others]));
  check("calls: finished tasks of the address in any case — 24 h, 7 days; older, unfinished and API tasks left out",
    js(own?.calls) === js({ day: 3, week: 5 }) && js(of(v1, SECOND)?.calls) === js({ day: 1, week: 1 }) && js(of(v1, PAUSED)?.calls) === js({ day: 0, week: 0 }),
    js(v1.logins.map((l) => l.calls)));
  check("no token reaches the view", !js(v1).includes("SECRET"));
  check("nothing busy, untestable or benched", v1.logins.every((l) => !l.busy && !l.untestable && !l.benchedUntil && !l.quota?.error));

  console.log("the cache, and „Aktualisieren“");
  await quota.aboQuotaView();
  check("a second look within ten minutes spawns nothing", spawns().length === 3, String(spawns().length));
  // Own beats shared: with emma reserved for the asking account, it dispatches on her alone.
  await prisma.geminiCliLogin.update({ where: { id: emma.id }, data: { ownerUserId: user.id } });
  invalidateGeminiCliLoginCache();
  const reserved = await quota.aboQuotaView({ userId: user.id });
  const unasked = await quota.aboQuotaView();
  check("mine for an account that owns a login: that login alone; for no account: what is left shared",
    reserved.logins.map((l) => (l.mine ? "mine" : "other")).join() === "other,mine,other"
      && unasked.logins.map((l) => (l.mine ? "mine" : "other")).join() === "mine,other,other"
      && near(aboQuotaTotal(reserved, NOW).session.left, 0.15) && aboQuotaTotal(reserved, NOW).others === 2 && spawns().length === 3,
    js([reserved.logins.map((l) => l.mine), unasked.logins.map((l) => l.mine)]));
  await prisma.geminiCliLogin.update({ where: { id: emma.id }, data: { ownerUserId: null } });
  invalidateGeminiCliLoginCache();
  await quota.aboQuotaView({ refresh: true });
  check("refresh reads every login anew", spawns().length === 6, String(spawns().length));
  const [twinA, twinB] = await Promise.all([quota.aboQuotaView({ refresh: true }), quota.aboQuotaView({ refresh: true })]);
  check("two looks at once share one read per login", spawns().length === 9 && js(twinA.logins.map((l) => l.quota)) === js(twinB.logins.map((l) => l.quota)),
    String(spawns().length));

  // §3 a refusal, an answer in no known form
  console.log("a refusal, an answer in no known form");
  process.env.AGY_STUB_FAIL = "emma";
  process.env.AGY_STUB_ODD = "paula";
  const v2 = await quota.aboQuotaView({ refresh: true });
  const refused = of(v2, SECOND)?.quota;
  check("a refusal: agy's own reason, not its progress line, and no lines",
    !!refused && /authentication required/.test(refused.error ?? "") && !/Fetching/.test(refused.error ?? "") && refused.models.length === 0, js(refused));
  const odd = of(v2, PAUSED)?.quota;
  check("an answer in no known form comes back as agy's text", !!odd && odd.raw === "Your plan renews soon." && odd.models.length === 0 && odd.error === null, js(odd));
  delete process.env.AGY_STUB_FAIL;
  delete process.env.AGY_STUB_ODD;
  const beforeLook = spawns().length;
  await quota.aboQuotaView();
  check("within two minutes a failed read is not retried without a click", spawns().length === beforeLook, String(spawns().length - beforeLook));

  // §4 busy, bench, untestable, the stand-in row
  console.log("a generation holding a login");
  let release: () => void = () => {};
  const held = withAgySessionGate(emma.id, () => new Promise<void>((r) => { release = r; }));
  const emmaSpawns = () => spawns().filter((s) => s.who === "emma").length;
  const emmaBefore = emmaSpawns();
  const v3 = await quota.aboQuotaView({ refresh: true });
  const busy = of(v3, SECOND);
  check("busy after the short wait, its last read kept", !!busy?.busy && /authentication required/.test(busy.quota?.error ?? ""), js(busy));
  check("the others were read meanwhile", !of(v3, OWN)?.busy && fiveH(of(v3, PAUSED)) === 0.5, js(of(v3, PAUSED)?.quota));
  check("its read stays in line: nothing spawned while the generation holds the login", emmaSpawns() === emmaBefore, String(emmaSpawns() - emmaBefore));
  release();
  await held;
  // The read in line runs once the generation lets go; a look meanwhile asks nothing new (her last read is two minutes fresh).
  let landed = of(await quota.aboQuotaView(), SECOND);
  for (let i = 0; i < 100 && landed?.quota?.error; i++) {
    await sleep(50);
    landed = of(await quota.aboQuotaView(), SECOND);
  }
  check("once the generation lets go, the read in line lands for the next look: one spawn, her 15 %, not busy",
    emmaSpawns() === emmaBefore + 1 && !landed?.busy && !landed?.quota?.error && fiveH(landed) === 0.15, js([emmaSpawns() - emmaBefore, landed]));

  console.log("a bench");
  benchGeminiCliLogin(emma.id, Date.now() + 60 * 60_000);
  const benched = Date.parse(of(await quota.aboQuotaView(), SECOND)?.benchedUntil ?? "");
  check("a bench shows with its end", Math.abs(benched - (Date.now() + 60 * 60_000)) < 5_000, String(benched));

  console.log("where token logins cannot run");
  process.env.GEMINI_CLI_TOKEN_LOGINS = "0";
  const beforeGate = spawns().length;
  const v5 = await quota.aboQuotaView({ refresh: true });
  check("rows untestable and never spawned; the server login still read",
    /nicht prüfbar/.test(of(v5, SECOND)?.untestable ?? "") && !!of(v5, PAUSED)?.untestable && !of(v5, OWN)?.untestable
      && spawns().slice(beforeGate).map((s) => s.who).join() === "frank", js(spawns().slice(beforeGate)));
  process.env.GEMINI_CLI_TOKEN_LOGINS = "1";

  console.log("a row with the server login's address");
  await prisma.geminiCliLogin.create({ data: { email: OWN, tokenEnc: sealCliToken(tokenFor("frank")) } });
  const v6 = await quota.aboQuotaView();
  check("it stands in for the server login: one entry for the address, a row", v6.logins.filter((l) => l.email === OWN).map((l) => l.builtin).join() === "false",
    js(v6.logins.map((l) => [l.email, l.builtin])));

  fs.rmSync(stubDir, { recursive: true, force: true });
  await prisma.$disconnect().catch(() => {});
  process.exit(failures ? 1 : 0);
}

if (process.argv[2] === "child") {
  child().catch((err) => { console.error(err); process.exit(1); });
} else {
  const self = fileURLToPath(import.meta.url);
  if (spawnSync("bash", ["-c", "command -v grep && command -v cut && command -v sed"], { stdio: "pipe" }).status !== 0) {
    console.error("SKIP: grep, cut and sed are needed on PATH (the agy stub)");
    process.exit(0);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cli-quota-test-"));
  let status = 1;
  try {
    const db = path.join(dir, "quota.db");
    // `--url` overrides prisma.config.ts, so no env of the developer's can aim this at a database that matters.
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=file:${db}`], { stdio: "pipe" });
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: `file:${db}` };
    delete env.TURSO_DATABASE_URL;
    delete env.TURSO_AUTH_TOKEN;
    status = spawnSync("npx", ["tsx", self, "child"], { stdio: "inherit", env }).status ?? 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (status !== 0) { console.error("\nAbo-Kontingent checks FAILED"); process.exit(1); }
  console.log("\nall Abo-Kontingent checks passed");
}
