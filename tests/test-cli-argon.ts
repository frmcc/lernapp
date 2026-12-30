// @suite cliargon
/**
 * The Gemini-Abo Flash stand-in (src/lib/llm/gemini-cli-standin.ts) — run with `npm run test:cliargon`.
 *
 * What this exists to pin ([owner, 2026-11-06] „if 3.8 Flash runs out of usage limit … automatically switch to
 * Gemini 4 Argon in lowest thinking mode“):
 *   1. a Flash call that answers a quota-out text is served by Argon at "low" on the same login, and the login's next
 *      Flash calls go to Argon at once (no refused Flash handshake), the progress label naming it; past Flash's reset
 *      Flash runs again by itself; a rate limit, a pro call or an Argon call never trigger it;
 *   2. the stand-in's own quota out → the call fails with both reasons, the SOONER reset first, a quota wait for the
 *      team queue and the login bench; agy refusing the stand-in → Flash's own quota answer stands (the floor's
 *      failure; v1 ladders to its pinned base as before); a catalogue listing no Argon → no stand-in; any other
 *      stand-in failure benches nothing and its retry meets the stand-in again;
 *   3. v1 (no flash floor) gets the stand-in too, before its ladder, and nothing is demoted on the way;
 *   4. Argon as a pick (`gemini-cli-argon-latest`, the same day): the newest Argon at "low"; on a team call it keeps
 *      the floor (no ladder, no API: the queue retries); its quota out (or agy refusing it) → that login's Argon calls
 *      run on Flash at high, never below the floor, until the reset; both out → a quota wait, the sooner reset first.
 * A stub `agy` on PATH stands in for the CLI (as in test:catalogue): no LLM call, no quota, no network. One child
 * process per scenario: the catalogue cache and the stand-in state are module-level and deliberately sticky.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Scenario = "pure" | "floor" | "v1" | "v1-refused" | "refused" | "unlisted" | "transient" | "argon-team" | "argon-500" | "argon-v1";
const SCENARIOS: Scenario[] = ["pure", "floor", "v1", "v1-refused", "refused", "unlisted", "transient", "argon-team", "argon-500", "argon-v1"];

/** The team's floor as `src/lib/team/team-models.ts › TEAM_ABO_FLASH_FLOOR` passes it. */
const FLOOR = "gemini-3.8-flash" as const;
/** agy's texts for a spent quota (run 8's preview, 2026-10-03): a 5-h window and a week. */
const WINDOW = "Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 2h3m18s.";
const WEEK = "Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4d2h3m18s.";
const CREDITS = "Your AI credits balance is too low to continue.";

/** Stub agy: `models` lists 3.8/3.6 Flash and — unless AGY_STUB_ARGON=none — Gemini 4 Argon at low, medium and high.
 *  A generation logs `model|effort` to AGY_STUB_LOG and answers by glob: AGY_STUB_QUOTA → AGY_STUB_QUOTA_TEXT,
 *  AGY_STUB_REFUSE → agy's unknown-model answer, AGY_STUB_500 → an internal error; anything else is served. */
function writeStub(dir: string) {
  const script = [
    `#!/bin/bash`,
    `if [ "$1" = "models" ]; then`,
    `  printf 'gemini-3.8-flash-high\\tGemini 3.8 Flash (High)\\ngemini-3.6-flash-high\\tGemini 3.6 Flash (High)\\n'`,
    `  [ "$AGY_STUB_ARGON" = "none" ] || printf 'gemini-4-argon-high\\tGemini 4 Argon (High)\\ngemini-4-argon-medium\\tGemini 4 Argon (Medium)\\ngemini-4-argon-low\\tGemini 4 Argon (Low)\\n'`,
    `  exit 0`,
    `fi`,
    `MODEL=""; EFFORT=""; prev=""`,
    `for a in "$@"; do [ "$prev" = "--model" ] && MODEL="$a"; [ "$prev" = "--effort" ] && EFFORT="$a"; prev="$a"; done`,
    `echo "$MODEL|$EFFORT" >> "$AGY_STUB_LOG"`,
    `Q="\${AGY_STUB_QUOTA:-none}"; R="\${AGY_STUB_REFUSE:-none}"; F="\${AGY_STUB_500:-none}"`,
    `case "$MODEL" in $Q) printf '{"status":"ERROR","error":"%s"}' "$AGY_STUB_QUOTA_TEXT"; exit 1;; esac`,
    `case "$MODEL" in $R) printf '{"status":"ERROR","error":"model %s is not recognized as a known model"}' "$MODEL"; exit 1;; esac`,
    `case "$MODEL" in $F) echo '{"status":"ERROR","error":"INTERNAL (code 500): Internal error encountered."}'; exit 1;; esac`,
    `printf '{"status":"SUCCESS","response":"Der Mittelwert ist 4.","usage":{"input_tokens":10,"output_tokens":5}}'`,
    ``,
  ].join("\n");
  fs.writeFileSync(path.join(dir, "agy"), script, { mode: 0o755 });
}

async function child(scenario: Scenario) {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-argon-stub-"));
  writeStub(stubDir);
  const logFile = path.join(stubDir, "spawns.log");
  fs.writeFileSync(logFile, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.AGY_STUB_ARGON = scenario === "unlisted" ? "none" : "";
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape: token-file auth, no local login, no relay.
  process.env.GEMINI_CLI_OAUTH_CREDS = JSON.stringify({ auth_method: "stub", id_token: "x", token: "y" });
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  delete process.env.GEMINI_CLI_MODEL_FLASH;
  delete process.env.GEMINI_CLI_MODEL_PRO;

  const { geminiCliGenerate } = await import("../src/lib/llm/gemini-cli-agent");
  const { GeminiCliFloorError, demotedBases, flashFloorFor, fusedSlug, loginKey, resolveGeminiCliSpec, standInBases } = await import("../src/lib/llm/gemini-cli-catalogue");
  const standin = await import("../src/lib/llm/gemini-cli-standin");
  const { QUOTA_REPROBE_MS, QUOTA_RESET_SLACK_MS, resetInMs } = await import("../src/lib/llm/gemini-cli-quota-text");
  const { loginQuotaBenchUntil } = await import("../src/lib/llm/gemini-cli-logins");
  const { classifyFailure } = await import("../src/lib/concepts/concept-team-policy");

  let failures = 0;
  const check = (name: string, ok: boolean, detail?: unknown) => {
    if (ok) console.log(`  ✓ ${name}`);
    else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); }
  };
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { warned.push(a.map(String).join(" ")); };
  /** The spawns since the last look, as `model|effort`. */
  const spawns = () => {
    const rows = fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean);
    fs.writeFileSync(logFile, "");
    return rows.join(", ");
  };
  const payload = { prompt: "Berechne den Mittelwert.", systemInstruction: "", attachments: [] };
  const team = () => geminiCliGenerate("gemini-cli-flash-latest", payload, undefined, { flashFloor: FLOOR });
  const v1 = () => geminiCliGenerate("gemini-cli-flash-latest", payload);
  /** A call's served model, or its error. */
  const outcome = (p: Promise<{ servedModel?: string }>) => p.then((r) => ({ served: r.servedModel ?? "?", err: null as Error | null }), (e: unknown) => ({ served: null, err: e as Error }));
  const quota = (glob: string, text: string) => { process.env.AGY_STUB_QUOTA = glob; process.env.AGY_STUB_QUOTA_TEXT = text; };
  const key = loginKey(undefined);
  const label = async () => fusedSlug(await resolveGeminiCliSpec("gemini-cli-flash-latest", undefined, FLOOR));

  if (scenario === "pure") {
    const now = Date.UTC(2026, 10, 6, 8, 0, 0);
    const flash = { base: "gemini-3.8-flash", effort: "high" };
    const argon = { base: "gemini-4-argon", effort: "low" };
    const cat = ["gemini-3.8-flash-high", "gemini-3.6-flash-high", "gemini-4-argon-high", "gemini-4-argon-medium", "gemini-4-argon-low"];
    const bases = standInBases(cat, FLOOR);
    console.log("the stand-ins' bases and tiers");
    check("Flash and Argon bases are the two tiers; a pro base none",
      standin.tierOf("gemini-3.8-flash") === "flash" && standin.tierOf("gemini-3.10-flash") === "flash" && standin.tierOf("gemini-4-argon") === "argon"
        && standin.tierOf("gemini-4.1-argon") === "argon" && standin.tierOf("gemini-3.1-pro") === null && standin.isFlashBase("gemini-3.8-flash") && !standin.isFlashBase("gemini-4-argon"));
    check(`listed: the newest Argon at "${standin.STANDIN_EFFORT}" and the newest Flash; not read: the pinned ${standin.STANDIN_PINNED_BASE} and the floor (else the pinned Flash)`,
      bases.argon === "gemini-4-argon" && bases.flash === "gemini-3.8-flash"
        && standInBases(null, FLOOR).argon === "gemini-4-argon" && standInBases(null, FLOOR).flash === FLOOR && standInBases(null, null).flash === "gemini-3.6-flash", { bases, none: standInBases(null, null) });
    check("a newer Argon at low wins; one offered only at high loses to one at low; none listed → no Argon",
      standInBases([...cat, "gemini-4.1-argon-low"], FLOOR).argon === "gemini-4.1-argon" && standInBases([...cat, "gemini-4.1-argon-high"], FLOOR).argon === "gemini-4-argon"
        && standInBases(["gemini-3.8-flash-high", "gemini-3.1-pro-high"], FLOOR).argon === null);
    check("the Flash stand-in never runs below the floor", standInBases(["gemini-3.7-flash-high", "gemini-4-argon-low"], FLOOR).flash === FLOOR);

    console.log("Flash out → Argon at low");
    check("before any failure: no stand-in", standin.standInSpec("A", flash, bases, now) === null);
    check("a rate limit, a pro call and a stand-in itself never mark a tier out",
      standin.noteModelFailure("A", flash, "Antigravity CLI error: 429 Too Many Requests — rate limit", now) === null
        && standin.noteModelFailure("A", { base: "gemini-3.1-pro", effort: "high" }, WINDOW, now) === null
        && standin.noteModelFailure("A", { base: "gemini-4-argon", effort: "low", standIn: "gemini-3.8-flash" }, WINDOW, now) === null
        && standin.standInSpec("A", flash, bases, now) === null);
    check("a refused Flash is the ladder's, not out", standin.noteModelFailure("A", flash, "model gemini-3.8-flash is not recognized as a known model", now) === null);
    check("a quota-out text marks Flash out", standin.noteModelFailure("A", flash, `Antigravity CLI error: ${WINDOW}`, now) === "quota");
    const spec = standin.standInSpec("A", flash, bases, now + 60_000);
    check("…then Flash resolves to Argon at low, naming what it stands in for",
      spec?.base === "gemini-4-argon" && spec.effort === "low" && spec.standIn === "gemini-3.8-flash", spec);
    const reset = (2 * 3600 + 3 * 60 + 18) * 1000;
    check("…until the named reset + slack, then Flash again; another login is untouched",
      standin.standInSpec("A", flash, bases, now + reset + QUOTA_RESET_SLACK_MS - 1) !== null && standin.standInSpec("A", flash, bases, now + reset + QUOTA_RESET_SLACK_MS) === null
        && standin.standInSpec("B", flash, bases, now + 60_000) === null);
    check("a credits text names no reset: out for QUOTA_REPROBE_MS",
      standin.noteModelFailure("C", flash, `Antigravity CLI error: ${CREDITS}`, now) === "quota" && standin.standInSpec("C", flash, bases, now + QUOTA_REPROBE_MS - 1) !== null
        && standin.standInSpec("C", flash, bases, now + QUOTA_REPROBE_MS) === null);
    check("no Argon on the login (none listed) → no stand-in", standin.standInSpec("C", flash, { ...bases, argon: null }, now + 60_000) === null);

    console.log("Argon out → Flash, never below the floor");
    check("an Argon pick's quota out", standin.noteModelFailure("J", argon, `Antigravity CLI error: ${WEEK}`, now) === "quota");
    const back = standin.standInSpec("J", argon, bases, now + 60_000);
    check("…runs on the newest Flash at high, naming the Argon", back?.base === "gemini-3.8-flash" && back.effort === "high" && back.standIn === "gemini-4-argon", back);
    check("an Argon agy refuses sits out its retry time (Flash stands in), a 500 marks nothing",
      standin.noteModelFailure("K", argon, "model gemini-4-argon is not recognized as a known model", now) === "refused"
        && standin.outUntil("K", "argon", now) === now + standin.STANDIN_RETRY_MS && standin.standInSpec("K", argon, bases, now + 60_000)?.base === "gemini-3.8-flash"
        && standin.noteModelFailure("L", argon, "Antigravity CLI error: INTERNAL (code 500): Internal error encountered.", now) === null && standin.outUntil("L", "argon", now) === null);

    console.log("the stand-in's own failures");
    const s = { base: "gemini-4-argon", effort: "low", standIn: "gemini-3.8-flash" };
    check("quota out, refused as a model (unknown, CANCELED), anything else nothing",
      standin.noteStandInFailure("D", s, WEEK, now) === "quota" && standin.noteStandInFailure("E", s, "model gemini-4-argon is not recognized as a known model", now) === "refused"
        && standin.noteStandInFailure("F", s, 'Antigravity CLI run ended with status "CANCELED"', now) === "refused"
        && standin.noteStandInFailure("G", s, "Antigravity CLI error: INTERNAL (code 500): Internal error encountered.", now) === null
        && standin.outUntil("G", "argon", now) === null && standin.outUntil("E", "argon", now) === now + standin.STANDIN_RETRY_MS);
    standin.noteModelFailure("D", flash, WINDOW, now);
    check("while the stand-in is out too, Flash calls resolve as before", standin.standInSpec("D", flash, bases, now + 60_000) === null);

    console.log("both out: the sooner reset first, a quota wait");
    const both = standin.bothOutText("D", s, `Antigravity CLI error: ${WEEK}`, now);
    check("Flash back in 2 h, Argon in 4 d → it names Flash's reset first, within a failover line's 160 characters",
      both.startsWith("Gemini-Abo quota out for gemini-3.8-flash and its stand-in gemini-4-argon-low — Resets in 2h3m18s ·") && resetInMs(both) === reset
        && resetInMs(both.slice(0, 160)) === reset, both);
    check("…the team queue waits (quota) and the login bench sits it out to that reset + slack, as for agy's own text",
      classifyFailure(new Error(both)) === "quota" && loginQuotaBenchUntil(both, now) === now + reset + QUOTA_RESET_SLACK_MS);
    standin.noteModelFailure("I", flash, CREDITS, now);
    const none = standin.bothOutText("I", s, `Antigravity CLI error: ${CREDITS}`, now);
    check("no reset named by either → none added: the bench's 30 min, as for a credits text",
      resetInMs(none) === null && loginQuotaBenchUntil(none, now) === now + QUOTA_REPROBE_MS && classifyFailure(new Error(none)) === "quota", none);
    standin.noteModelFailure("H", flash, WEEK, now);
    const soon = standin.bothOutText("H", s, `Antigravity CLI error: ${WINDOW}`, now);
    check("Flash out for the week, Argon back in 2 h → Argon's reset", resetInMs(soon.slice(0, 160)) === reset && classifyFailure(new Error(soon)) === "quota", soon);
    const flashIn = { base: "gemini-3.8-flash", effort: "high", standIn: "gemini-4-argon" };
    const argonBoth = standin.bothOutText("J", flashIn, `Antigravity CLI error: ${WINDOW}`, now);
    check("an Argon pick with its Flash stand-in out too names both, the sooner first",
      argonBoth.startsWith("Gemini-Abo quota out for gemini-4-argon and its stand-in gemini-3.8-flash-high — Resets in 2h3m18s ·") && classifyFailure(new Error(argonBoth)) === "quota", argonBoth);
    check("durations read back as agy writes them", [1_000, 59_000, 3_600_000, reset, 4 * 86_400_000 + reset].every((ms) => resetInMs(`Resets in ${standin.durationText(ms)}`) === ms));
  }

  if (scenario === "floor") {
    console.log("a team call (flash floor): Flash out → Argon at low on the same login");
    let r = await outcome(team());
    check("Flash serves while it has quota", r.served === "gemini-3.8-flash-high" && spawns() === "gemini-3.8-flash|high", r);
    quota("gemini-3.8-flash*", WINDOW);
    warned.length = 0;
    r = await outcome(team());
    check("its quota-out answer → the same call is served by gemini-4-argon at low", r.served === "gemini-4-argon-low" && spawns() === "gemini-3.8-flash|high, gemini-4-argon|low", r);
    check("…logged once, with the reset time", warned.some((l) => /^\[GeminiCLI\] gemini-3\.8-flash quota out until \d\d:\d\dZ — gemini-4-argon-low stands in for its Flash calls$/.test(l)), warned);
    check("…nothing demoted", (demotedBases.get(key)?.size ?? 0) === 0);
    r = await outcome(team());
    check("the next Flash call goes to Argon at once — no refused Flash handshake", r.served === "gemini-4-argon-low" && spawns() === "gemini-4-argon|low", r);
    check("…and the progress label names it", (await label()) === "gemini-4-argon-low", await label());
    const pro = await outcome(geminiCliGenerate("gemini-cli-pro-latest", payload));
    check("a pro call is untouched", pro.served !== null && !pro.served.includes("argon") && !spawns().includes("argon"), pro);

    console.log("both out: the call fails as a quota wait naming the sooner reset");
    quota("gemini-*", WEEK);
    r = await outcome(team());
    check("Argon's quota out too → a floor failure (no retry below), Flash's 2-h reset first",
      r.err instanceof GeminiCliFloorError && r.err.message.startsWith("Gemini-Abo quota out for gemini-3.8-flash and its stand-in gemini-4-argon-low — Resets in 2h") && spawns() === "gemini-4-argon|low", r.err?.message);
    check("…a quota wait for the team queue", r.err !== null && classifyFailure(r.err) === "quota" && (resetInMs(r.err.message) ?? 0) <= (2 * 3600 + 6 * 60) * 1000);
    r = await outcome(team());
    check("with both out, a Flash call fails as before this file (one Flash spawn, its quota text)",
      r.err instanceof GeminiCliFloorError && r.err.message.includes("Resets in 4d2h3m18s") && classifyFailure(r.err) === "quota" && spawns() === "gemini-3.8-flash|high", r.err?.message);
    check("…the label names Flash again", (await label()) === "gemini-3.8-flash-high", await label());
  }

  if (scenario === "v1") {
    console.log("v1 (no floor) gets the stand-in too, before its ladder to the pinned 3.6");
    quota("gemini-3.8-flash*", CREDITS);
    const r = await outcome(v1());
    check("Flash's credits answer → Argon at low, never 3.6", r.served === "gemini-4-argon-low" && spawns() === "gemini-3.8-flash|high, gemini-4-argon|low", r);
    check("…and 3.8 is not demoted (its quota is out, it is not unservable)", (demotedBases.get(key)?.size ?? 0) === 0);
  }

  if (scenario === "v1-refused") {
    console.log("v1: a stand-in agy refuses → the ladder to the pinned base, as before");
    quota("gemini-3.8-flash*", WINDOW);
    process.env.AGY_STUB_REFUSE = "gemini-4-argon*";
    const r = await outcome(v1());
    check("both spellings of Argon refused → 3.6 serves, 3.8 demoted as the ladder always did",
      r.served === "gemini-3.6-flash-high" && spawns() === "gemini-3.8-flash|high, gemini-4-argon|low, gemini-4-argon-low|, gemini-3.6-flash|high" && demotedBases.get(key)?.has("gemini-3.8-flash") === true, r);
  }

  if (scenario === "refused") {
    console.log("a team call whose stand-in agy refuses: Flash's own quota answer stands");
    quota("gemini-3.8-flash*", WINDOW);
    process.env.AGY_STUB_REFUSE = "gemini-4-argon*";
    let r = await outcome(team());
    check("the floor's failure carries Flash's quota text, a quota wait",
      r.err instanceof GeminiCliFloorError && r.err.message.startsWith(`Antigravity CLI error: ${WINDOW}`) && classifyFailure(r.err) === "quota"
        && spawns() === "gemini-3.8-flash|high, gemini-4-argon|low, gemini-4-argon-low|", r.err?.message);
    check("…the stand-in sits out its retry time", standin.outUntil(key, "argon") !== null);
    r = await outcome(team());
    check("the next call does not try it again", r.err instanceof GeminiCliFloorError && spawns() === "gemini-3.8-flash|high", r.err?.message);
  }

  if (scenario === "unlisted") {
    console.log("a login whose catalogue lists no Argon gets no stand-in");
    quota("gemini-3.8-flash*", WINDOW);
    const r = await outcome(team());
    check("Flash's quota answer stands, nothing else spawned", r.err instanceof GeminiCliFloorError && r.err.message.includes("Resets in 2h3m18s") && spawns() === "gemini-3.8-flash|high", r.err?.message);
  }

  if (scenario === "transient") {
    console.log("a transient stand-in failure benches nothing: its retry meets the stand-in again");
    quota("gemini-3.8-flash*", WINDOW);
    process.env.AGY_STUB_500 = "gemini-4-argon*";
    let r = await outcome(team());
    check("the call fails as the stand-in's own error — a transient retry, not a quota wait",
      r.err instanceof GeminiCliFloorError && r.err.message.includes("INTERNAL (code 500)") && classifyFailure(r.err) === "transient"
        && spawns() === "gemini-3.8-flash|high, gemini-4-argon|low" && standin.outUntil(key, "argon") === null, r.err?.message);
    process.env.AGY_STUB_500 = "";
    r = await outcome(team());
    check("…and the retry is served by the stand-in at once", r.served === "gemini-4-argon-low" && spawns() === "gemini-4-argon|low", r);
  }

  const argonTeam = () => geminiCliGenerate("gemini-cli-argon-latest", payload, undefined, { flashFloor: FLOOR });
  const argonLabel = async () => fusedSlug(await resolveGeminiCliSpec("gemini-cli-argon-latest", undefined, FLOOR));

  if (scenario === "argon-team") {
    console.log("an Argon pick on a team call: the newest Argon at low, under the floor");
    check("the floor binds an Argon id (never a pro id)", flashFloorFor("gemini-cli-argon-latest", FLOOR) === FLOOR && flashFloorFor("gemini-cli-pro-latest", FLOOR) === null);
    let r = await outcome(argonTeam());
    check("served by gemini-4-argon at low", r.served === "gemini-4-argon-low" && spawns() === "gemini-4-argon|low", r);
    console.log("its quota out → Flash at high on the same login, never below the floor");
    quota("gemini-4-argon*", WINDOW);
    warned.length = 0;
    r = await outcome(argonTeam());
    check("the same call is served by gemini-3.8-flash at high", r.served === "gemini-3.8-flash-high" && spawns() === "gemini-4-argon|low, gemini-3.8-flash|high", r);
    check("…logged once", warned.some((l) => /^\[GeminiCLI\] gemini-4-argon quota out until \d\d:\d\dZ — gemini-3\.8-flash-high stands in for its Argon calls$/.test(l)), warned);
    r = await outcome(argonTeam());
    check("the next Argon call goes to Flash at once", r.served === "gemini-3.8-flash-high" && spawns() === "gemini-3.8-flash|high", r);
    check("…and its label names Flash", (await argonLabel()) === "gemini-3.8-flash-high", await argonLabel());
    r = await outcome(team());
    check("a Flash call meanwhile runs on Flash (its quota is fine)", r.served === "gemini-3.8-flash-high" && spawns() === "gemini-3.8-flash|high", r);
    console.log("both out: a quota wait naming the sooner reset");
    quota("gemini-*", WEEK);
    r = await outcome(argonTeam());
    check("Flash's quota out too → a floor failure, Argon's 2-h reset first",
      r.err instanceof GeminiCliFloorError && r.err.message.startsWith("Gemini-Abo quota out for gemini-4-argon and its stand-in gemini-3.8-flash-high — Resets in 2h")
        && classifyFailure(r.err) === "quota" && spawns() === "gemini-3.8-flash|high", r.err?.message);
  }

  if (scenario === "argon-500") {
    console.log("an Argon team call that fails as itself keeps the team's rules: no ladder, no API, the queue retries");
    process.env.AGY_STUB_500 = "gemini-4-argon*";
    const r = await outcome(argonTeam());
    check("a floor failure, transient, one spawn, nothing marked out",
      r.err instanceof GeminiCliFloorError && classifyFailure(r.err) === "transient" && spawns() === "gemini-4-argon|low" && standin.outUntil(key, "argon") === null, r.err?.message);
  }

  if (scenario === "argon-v1") {
    console.log("an Argon pick without a floor (v1): Argon at low; agy refusing it → Flash stands in");
    let r = await outcome(geminiCliGenerate("gemini-cli-argon-latest", payload));
    check("served by gemini-4-argon at low", r.served === "gemini-4-argon-low" && spawns() === "gemini-4-argon|low", r);
    process.env.AGY_STUB_REFUSE = "gemini-4-argon*";
    r = await outcome(geminiCliGenerate("gemini-cli-argon-latest", payload));
    check("both spellings refused → the newest Flash serves, Argon sits out its retry time",
      r.served === "gemini-3.8-flash-high" && spawns() === "gemini-4-argon|low, gemini-4-argon-low|, gemini-3.8-flash|high" && standin.outUntil(key, "argon") !== null, r);
    check("…and nothing is demoted", (demotedBases.get(key)?.size ?? 0) === 0);
  }

  console.warn = warn;
  fs.rmSync(stubDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

const scenarioArg = process.argv[2] as Scenario | undefined;
if (scenarioArg) {
  child(scenarioArg).catch((err) => { console.error(err); process.exit(1); });
} else {
  // Parent: one child per scenario, so each starts with an empty catalogue cache and no stand-in state.
  const self = fileURLToPath(import.meta.url);
  let failed = 0;
  for (const scenario of SCENARIOS) {
    console.log(`— ${scenario}`);
    const res = spawnSync("npx", ["tsx", self, scenario], { stdio: "inherit" });
    if (res.status !== 0) failed++;
  }
  if (failed) { console.error(`\n${failed} cliargon scenario(s) FAILED`); process.exit(1); }
  console.log("\nall Gemini-Abo stand-in checks passed");
}
