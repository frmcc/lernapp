// @suite catalogue
/**
 * Gemini-Abo catalogue-resolution tests — run with `npm run test:catalogue`.
 *
 * What this exists to pin: the picker's two entries are FLOATING
 * (`gemini-cli-flash-latest` / `-pro-latest`), and Google gives agy no alias
 * to point at — `agy models` prints concrete ids only. So "latest" is a live
 * lookup, and three things about it must never silently change:
 *
 *   1. it picks the NEWEST version in the tier that offers GEMINI_CLI_EFFORT,
 *   2. it FALLS BACK to a pinned base when the catalogue cannot be read —
 *      a stale subscription model beats a failed step or a billed API demotion,
 *   3. a concrete id never consults the catalogue at all, so every stored pick
 *      and every pipeline dispatches exactly as it did before this existed;
 *   4. the team's opt-in flash floor (`flashFloor`, owner 2026-10-01): an older
 *      base or pick is raised to it, and none of the three drops below it — a
 *      catalogue miss, a demotion, the ladder — happens under it, while a call
 *      without it (v1, the ladder engine) resolves, ladders and spawns exactly
 *      as before;
 *   5. a prompt past the command-line cap (`AGY_ARG_MAX_BYTES`: agy takes the
 *      prompt as ONE argument, Linux refuses one of 128 KiB or more) is refused
 *      on Linux before any spawn as GeminiCliPromptTooLargeError, one byte under
 *      it still spawns, and on macOS — no such cap — it spawns as it always did;
 *   6. agy's raw UTF-8 is decoded as a stream: a pipe chunk cut inside „ü“ never
 *      turns into U+FFFD, on stdout or stderr; a NUL in the prompt is dropped
 *      before the spawn, and an argv Node refuses anyway is a refusal
 *      (GeminiCliPromptRefusedError), never a raw TypeError that benches logins.
 *
 * A stub `agy` on PATH stands in for the CLI (same trick as test:cliserial):
 * no LLM calls, no quota, no network. Each scenario runs in its OWN child
 * process because the catalogue cache is module-level and deliberately sticky.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** What `agy models` prints on the owner's account (2026-08-26), banner and
 *  non-Gemini entries included — the parser must survive both. */
const CATALOGUE = `Fetching available models...
gemini-3.7-flash-high\tGemini 3.7 Flash (High)
gemini-3.7-flash-medium\tGemini 3.7 Flash (Medium)
gemini-3.7-flash-low\tGemini 3.7 Flash (Low)
gemini-3.6-flash-high\tGemini 3.6 Flash (High)
gemini-3.5-flash-high\tGemini 3.5 Flash (High)
gemini-3.1-pro-high\tGemini 3.1 Pro (High)
gemini-3.1-pro-low\tGemini 3.1 Pro (Low)
claude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)
gpt-oss-120b-medium\tGPT-OSS 120B (Medium)`;

type Scenario = "catalogue" | "unreadable" | "envpin" | "ladder" | "floor" | "floor-new" | "floor-miss" | "argmax" | "bytes";
const SCENARIOS: Scenario[] = ["catalogue", "unreadable", "envpin", "ladder", "floor", "floor-new", "floor-miss", "argmax", "bytes"];

/** The team's floor as `src/lib/team/team-models.ts › TEAM_ABO_FLASH_FLOOR` passes it. */
const FLOOR = "gemini-3.8-flash" as const;

/** Stub agy. "ok": answer `models` from the fixture, never generate.
 *  "fail": unauthenticated. "ladder": `models` works AND generations run —
 *  but every 3.7-flash selection dies with the envelope prod produced
 *  (status "CANCELED") while anything else serves, which is exactly the
 *  listed-but-not-servable shape measured 2026-08-27. */
function writeStub(dir: string, kind: "ok" | "fail" | "ladder") {
  const models = `if [ "$1" = "models" ]; then cat <<'EOF'\n${CATALOGUE}\nEOF\n  exit 0\nfi\n`;
  const body =
    kind === "fail"
      ? `echo "Error: authentication required" >&2\nexit 1\n`
      : kind === "ok"
        ? `exit 1\n`
        : [
            `MODEL=""; prev=""`,
            `for a in "$@"; do if [ "$prev" = "--model" ]; then MODEL="$a"; fi; prev="$a"; done`,
            `case "$MODEL" in`,
            `  gemini-3.7-flash*) echo '{"status":"CANCELED","response":""}'; exit 1;;`,
            `  *) echo '{"status":"SUCCESS","response":"stub reply","usage":{"input_tokens":10,"output_tokens":5}}';;`,
            `esac`,
            ``,
          ].join("\n");
  fs.writeFileSync(path.join(dir, "agy"), `#!/bin/bash\n${kind === "fail" ? "" : models}${body}`, { mode: 0o755 });
}

/** Stub agy for the floor scenarios. `models` per AGY_STUB_MODELS: the fixture (newest flash
 *  3.7, below the floor), "new" (3.9 above it) or "none" (unauthenticated: a catalogue miss).
 *  Every generation logs `model|argv|prompt bytes` (prompt masked) to AGY_STUB_LOG; a model matching the
 *  glob AGY_STUB_FAIL dies with the envelope run 4's 3.8 calls produced (INTERNAL, code 500). */
function writeFloorStub(dir: string) {
  const script = [
    `#!/bin/bash`,
    `if [ "$1" = "models" ]; then`,
    `  if [ "$AGY_STUB_MODELS" = "none" ]; then echo "Error: authentication required" >&2; exit 1; fi`,
    `  if [ "$AGY_STUB_MODELS" = "new" ]; then printf 'gemini-3.9-flash-high\tGemini 3.9 Flash (High)\ngemini-3.8-flash-high\tGemini 3.8 Flash (High)\ngemini-3.6-flash-high\tGemini 3.6 Flash (High)\n'; exit 0; fi`,
    `  cat <<'EOF'
${CATALOGUE}
EOF`,
    `  exit 0`,
    `fi`,
    `MODEL=""; ARGV=""; prev=""; FAIL="$AGY_STUB_FAIL"; [ -z "$FAIL" ] && FAIL=none`,
    `for a in "$@"; do`,
    `  if [ "$prev" = "-p" ]; then ARGV="$ARGV <prompt>"; PLEN=$(printf %s "$a" | LC_ALL=C wc -c | tr -d ' '); else ARGV="$ARGV $a"; fi`,
    `  [ "$prev" = "--model" ] && MODEL="$a"`,
    `  prev="$a"`,
    `done`,
    `echo "$MODEL|$ARGV|$PLEN" >> "$AGY_STUB_LOG"`,
    `case "$MODEL" in $FAIL) echo '{"status":"ERROR","error":"INTERNAL (code 500): Internal error encountered."}'; exit 1;; esac`,
    `echo '{"status":"SUCCESS","response":"stub reply","usage":{"input_tokens":10,"output_tokens":5}}'`,
    ``,
  ].join("\n");
  fs.writeFileSync(path.join(dir, "agy"), script, { mode: 0o755 });
}

/** Stub agy for "bytes": logs the prompt's byte count and answers in pieces cut INSIDE a character, the way a
 *  pipe hands agy's raw UTF-8 over (8 KB chunks on macOS) — „ü“ and „„“ split across writes; stderr likewise
 *  for a prompt ending in "fail". */
function writeBytesStub(dir: string) {
  const script = [
    `#!/bin/bash`,
    `prev=""; for a in "$@"; do [ "$prev" = "-p" ] && P="$a"; prev="$a"; done`,
    `printf %s "$P" | LC_ALL=C wc -c | tr -d ' ' >> "$AGY_STUB_LOG"`,
    `case "$P" in *fail) printf 'Pr\\303' >&2; sleep 0.3; printf '\\274fung abgebrochen\\n' >&2; echo '{"status":"ERROR","error":"INTERNAL"}'; exit 1;; esac`,
    `printf '{"status":"SUCCESS","response":"Pr\\303'; sleep 0.3; printf '\\274fung \\342\\200'; sleep 0.3; printf '\\236Mittelwert\\342\\200\\234"}'`,
    ``,
  ].join("\n");
  fs.writeFileSync(path.join(dir, "agy"), script, { mode: 0o755 });
}

async function child(scenario: Scenario) {
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-cat-stub-"));
  const floored = scenario.startsWith("floor") || scenario === "argmax";
  if (scenario === "bytes") writeBytesStub(stubDir);
  else if (floored) writeFloorStub(stubDir);
  else writeStub(stubDir, scenario === "unreadable" ? "fail" : scenario === "ladder" ? "ladder" : "ok");
  const logFile = path.join(stubDir, "sessions.log");
  fs.writeFileSync(logFile, "");
  process.env.AGY_STUB_LOG = logFile;
  process.env.AGY_STUB_MODELS = scenario === "floor-new" ? "new" : scenario === "floor-miss" ? "none" : "fixture";
  process.env.AGY_STUB_FAIL = scenario === "floor" ? "gemini-3.[78]-flash*" : "";
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  // Prod shape: token-file auth, no local login, no relay.
  process.env.GEMINI_CLI_OAUTH_CREDS = JSON.stringify({ auth_method: "stub", id_token: "x", token: "y" });
  process.env.GEMINI_CLI_LOCAL_LOGIN = "";
  process.env.GEMINI_CLI_RELAY_URL = "";
  process.env.GEMINI_CLI_RELAY_SECRET = "";
  if (scenario === "envpin") process.env.GEMINI_CLI_MODEL_FLASH = "gemini-9.9-flash";
  else delete process.env.GEMINI_CLI_MODEL_FLASH;
  delete process.env.GEMINI_CLI_MODEL_PRO;

  const { geminiCliGenerate, NO_SHELL_NOTE } = await import("../src/lib/llm/gemini-cli-agent");
  const { AGY_ARG_MAX_BYTES, GeminiCliPromptRefusedError, GeminiCliPromptTooLargeError, agyPromptRefusal, runAgy } = await import("../src/lib/llm/gemini-cli-process");
  const { geminiCliModelSpec, GEMINI_CLI_EFFORT } = await import("../src/lib/llm/gemini-cli-models");
  const {
    resolveGeminiCliSpec, flashFloorFor, belowFlashFloor, relayModelAtFloor, geminiCliResolvedSlug, demotedBases, loginKey, DEMOTION_MS,
    GeminiCliFloorError, floorFailure, floorFailures,
  } = await import("../src/lib/llm/gemini-cli-catalogue");
  const { SubscriptionOnlyError } = await import("../src/lib/llm/gemini-retry");
  const { classifyFailure } = await import("../src/lib/concepts/concept-team-policy");

  let failures = 0;
  const check = (name: string, ok: boolean, detail?: string) => {
    if (ok) console.log(`  ✓ ${name}`);
    else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
  };
  const resolved = async (id: string) => (await resolveGeminiCliSpec(id)).base;
  const atFloor = async (id: string) => (await resolveGeminiCliSpec(id, undefined, flashFloorFor(id, FLOOR))).base;
  const payload = { prompt: "probe", systemInstruction: "", attachments: [] };
  /** The spawns since the last call: agy's `--model` and its argv, prompt masked. */
  const spawns = () => {
    const rows = fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => ({ model: l.split("|")[0], argv: l.split("|")[1].trim(), bytes: Number(l.split("|")[2] ?? 0) }));
    fs.writeFileSync(logFile, "");
    return rows;
  };
  /** The argv every v1 spawn has (test:teamlanes pins its flags), for one base. */
  const argvOf = (base: string) => ["-p", "<prompt>", "--model", base, "--effort", GEMINI_CLI_EFFORT, "--output-format", "json", "--print-timeout", "30m", "--log-file", os.devNull].join(" ");

  if (scenario === "catalogue") {
    console.log("a floating alias resolves to the newest version the catalogue offers at high");
    check("flash-latest → gemini-3.7-flash", (await resolved("gemini-cli-flash-latest")) === "gemini-3.7-flash",
      await resolved("gemini-cli-flash-latest"));
    check("pro-latest → gemini-3.1-pro (the newest Pro there IS)",
      (await resolved("gemini-cli-pro-latest")) === "gemini-3.1-pro", await resolved("gemini-cli-pro-latest"));
    check(`the resolved call still runs at "${GEMINI_CLI_EFFORT}"`,
      (await resolveGeminiCliSpec("gemini-cli-flash-latest")).effort === GEMINI_CLI_EFFORT);

    console.log("a retired PINNED id is upgraded to its alias — that is how 3.6 stops being served");
    check("3.6-flash-high → gemini-3.7-flash", (await resolved("gemini-cli-3.6-flash-high")) === "gemini-3.7-flash",
      await resolved("gemini-cli-3.6-flash-high"));
    check("3.1-pro-high → gemini-3.1-pro", (await resolved("gemini-cli-3.1-pro-high")) === "gemini-3.1-pro");

    console.log("a concrete id the map does not know passes through untouched");
    // The catalogue holds 3.7; an explicit 3.6 pick must NOT be floated to it.
    check("an explicit gemini-cli-3.6-flash stays on 3.6",
      (await resolved("gemini-cli-3.6-flash")) === "gemini-3.6-flash", await resolved("gemini-cli-3.6-flash"));
    check("sync spec agrees for concrete ids", geminiCliModelSpec("gemini-cli-3.6-flash").base === "gemini-3.6-flash");
  }

  if (scenario === "unreadable") {
    console.log("an unreadable catalogue falls back to the pinned base (never throws, never demotes)");
    check("flash-latest → gemini-3.6-flash", (await resolved("gemini-cli-flash-latest")) === "gemini-3.6-flash",
      await resolved("gemini-cli-flash-latest"));
    check("pro-latest → gemini-3.1-pro", (await resolved("gemini-cli-pro-latest")) === "gemini-3.1-pro",
      await resolved("gemini-cli-pro-latest"));
    check(`effort survives the fallback ("${GEMINI_CLI_EFFORT}")`,
      (await resolveGeminiCliSpec("gemini-cli-pro-latest")).effort === GEMINI_CLI_EFFORT);
  }

  if (scenario === "envpin") {
    console.log("GEMINI_CLI_MODEL_FLASH outranks the catalogue (the no-redeploy rename escape hatch)");
    check("flash-latest → the pinned gemini-9.9-flash",
      (await resolved("gemini-cli-flash-latest")) === "gemini-9.9-flash", await resolved("gemini-cli-flash-latest"));
    check("the un-pinned tier still floats", (await resolved("gemini-cli-pro-latest")) === "gemini-3.1-pro");
    const higher = "gemini-10.0-flash" as const;
    check("under a floor above it the pin is raised (9.9 < 10.0 per part), without one it holds",
      (await resolveGeminiCliSpec("gemini-cli-flash-latest", undefined, higher)).base === higher && (await resolved("gemini-cli-flash-latest")) === "gemini-9.9-flash");
  }

  if (scenario === "ladder") {
    console.log('a LISTED newest the account cannot serve (prod\'s status "CANCELED") ladders to the pinned base');
    const payload = { prompt: "probe", systemInstruction: "", attachments: [] };
    const res = await geminiCliGenerate("gemini-cli-flash-latest", payload);
    check("the alias call still succeeds", res.text === "stub reply", res.text.slice(0, 40));
    check("servedModel names the pinned fallback", res.servedModel === "gemini-3.6-flash-high", res.servedModel);
    check("the failing newest is demoted for the cooldown",
      (await resolved("gemini-cli-flash-latest")) === "gemini-3.6-flash", await resolved("gemini-cli-flash-latest"));
    const concrete = await geminiCliGenerate("gemini-cli-3.1-pro-high", payload);
    check("a concrete id is untouched by the ladder", concrete.servedModel === "gemini-3.1-pro-high", concrete.servedModel);
  }

  if (scenario === "floor") {
    console.log("the floor binds a flash Abo id only — never a pro id, the API, Muse, or a call without it");
    check("flash ids, retired ones too", flashFloorFor("gemini-cli-flash-latest", FLOOR) === FLOOR && flashFloorFor("gemini-cli-3.6-flash-high", FLOOR) === FLOOR);
    check("…not the rest", [flashFloorFor("gemini-cli-pro-latest", FLOOR), flashFloorFor("gemini-flash-latest", FLOOR), flashFloorFor("muse-spark-1.3-contributor", FLOOR),
      flashFloorFor("gemini-cli-flash-latest", undefined)].every((f) => f === null));
    check("versions compare per part: 3.7 is below, 3.10 and the floor itself are not, a pro base never",
      belowFlashFloor("gemini-3.7-flash", FLOOR) && !belowFlashFloor("gemini-3.10-flash", FLOOR) && !belowFlashFloor(FLOOR, FLOOR) && !belowFlashFloor("gemini-3.1-pro", FLOOR));

    console.log("an older base or pick is raised to the floor; without it nothing changes");
    check("flash-latest: the catalogue's newest 3.7 → the floor; v1 keeps 3.7",
      (await atFloor("gemini-cli-flash-latest")) === FLOOR && (await resolved("gemini-cli-flash-latest")) === "gemini-3.7-flash");
    check("a concrete 3.6 pick (a „Themen-Scan“ or --flash id) → the floor; v1 keeps 3.6",
      (await atFloor("gemini-cli-3.6-flash")) === FLOOR && (await resolved("gemini-cli-3.6-flash")) === "gemini-3.6-flash");
    check("a pick above the floor runs as picked; a pro alias is not floored",
      (await atFloor("gemini-cli-3.9-flash-high")) === "gemini-3.9-flash" && (await atFloor("gemini-cli-pro-latest")) === "gemini-3.1-pro");
    check("a relay gets the floor's concrete id for an alias or an older pick, a newer pick as it is",
      relayModelAtFloor("gemini-cli-flash-latest", FLOOR) === "gemini-cli-3.8-flash" && relayModelAtFloor("gemini-cli-3.6-flash", FLOOR) === "gemini-cli-3.8-flash" &&
      relayModelAtFloor("gemini-cli-3.9-flash", FLOOR) === "gemini-cli-3.9-flash" && relayModelAtFloor("gemini-cli-flash-latest", null) === "gemini-cli-flash-latest");

    console.log("THE LADDER (3.7 and 3.8 fail): v1 drops to the pinned 3.6 and demotes; a floored call never");
    const v1 = await geminiCliGenerate("gemini-cli-flash-latest", payload);
    check("v1: 3.7, then the pinned 3.6 serves and 3.7 is demoted — unchanged",
      spawns().map((x) => x.model).join() === "gemini-3.7-flash,gemini-3.6-flash" && v1.servedModel === `gemini-3.6-flash-${GEMINI_CLI_EFFORT}` &&
      (await resolved("gemini-cli-flash-latest")) === "gemini-3.6-flash", v1.servedModel);
    let thrown: unknown;
    try {
      await geminiCliGenerate("gemini-cli-flash-latest", payload, undefined, { flashFloor: FLOOR });
    } catch (err) { thrown = err; }
    const why = thrown instanceof Error ? thrown.message : String(thrown);
    const ran = spawns();
    check("floored: v1's demotion is ignored, the raised 3.8 runs — and nothing below it", ran.map((x) => x.model).join() === FLOOR, JSON.stringify(ran));
    check("…its failure throws GeminiCliFloorError naming agy's reason", thrown instanceof GeminiCliFloorError && /INTERNAL \(code 500\)/.test(why), why);
    check("…which the team queue retries with its backoff (classifyFailure: transient, bare or as subscriptionOnly's „Grund:“)",
      classifyFailure(thrown) === "transient" && classifyFailure(new SubscriptionOnlyError("concept_team_check", `subscription call failed (${why.slice(0, 200)})`)) === "transient");
    // [P9f review, P9F-COR-5] agy's reason leads a floored error: run 4's one login hit a quota under 200 characters of prefix.
    const QUOTA = "Antigravity CLI error: Resource has been exhausted (e.g. check quota).";
    const asSub = (e: Error) => new SubscriptionOnlyError("concept_team_check", `subscription call failed (${e.message.slice(0, 200)})`);
    const quotaOne = floorFailure(FLOOR, FLOOR, QUOTA), quotaAll = floorFailures([`frank@example.test: ${quotaOne.message.slice(0, 160)}`], FLOOR);
    check("…while a quota under the floor stays a quota wait: agy's reason leads, one call or every login, bare or through subscriptionOnly's cut",
      why.startsWith("Antigravity CLI") && [quotaOne, quotaAll].every((e) => classifyFailure(e) === "quota" && classifyFailure(asSub(e)) === "quota"), quotaAll.message);
    check("…and demotes nothing", !demotedBases.get(loginKey())?.has(FLOOR) && [...(demotedBases.get(loginKey())?.keys() ?? [])].join() === "gemini-3.7-flash");

    console.log("argv: the floor moves the base, nothing else");
    process.env.AGY_STUB_FAIL = "";
    const ok = await geminiCliGenerate("gemini-cli-3.6-flash", payload, undefined, { flashFloor: FLOOR });
    const raised = spawns();
    await geminiCliGenerate("gemini-cli-3.6-flash", payload);
    const plain = spawns();
    check("a floored 3.6 pick spawns v1's argv on the floor's base and says so", raised.length === 1 && raised[0].argv === argvOf(FLOOR) && ok.servedModel === `${FLOOR}-${GEMINI_CLI_EFFORT}`, raised[0]?.argv);
    check("the same call without the floor: v1's default argv, unchanged", plain.length === 1 && plain[0].argv === argvOf("gemini-3.6-flash"), plain[0]?.argv);
  }

  if (scenario === "floor-new") {
    console.log("DEMOTION: a newer flash than the floor is welcome, and a v1 bench never drops a floored call");
    check("flash-latest → 3.9, with or without the floor", (await atFloor("gemini-cli-flash-latest")) === "gemini-3.9-flash" && (await resolved("gemini-cli-flash-latest")) === "gemini-3.9-flash");
    demotedBases.set(loginKey(), new Map([["gemini-3.9-flash", Date.now() + DEMOTION_MS]]));
    check("3.9 benched: v1 sits it out on the pinned 3.6", (await resolved("gemini-cli-flash-latest")) === "gemini-3.6-flash");
    const res = await geminiCliGenerate("gemini-cli-flash-latest", payload, undefined, { flashFloor: FLOOR });
    check("…a floored call still runs 3.9", spawns().map((x) => x.model).join() === "gemini-3.9-flash" && res.servedModel === `gemini-3.9-flash-${GEMINI_CLI_EFFORT}`, res.servedModel);
  }

  if (scenario === "floor-miss") {
    console.log("CATALOGUE MISS: v1 falls back to the pinned 3.6, a floored call dispatches the floor itself");
    check("the floor, not the pin; v1 keeps the pin", (await atFloor("gemini-cli-flash-latest")) === FLOOR && (await resolved("gemini-cli-flash-latest")) === "gemini-3.6-flash");
    check("the progress line names the floor", (await geminiCliResolvedSlug("gemini-cli-flash-latest", FLOOR)) === `${FLOOR}-${GEMINI_CLI_EFFORT}`);
    const res = await geminiCliGenerate("gemini-cli-flash-latest", payload, undefined, { flashFloor: FLOOR });
    const floorRun = spawns();
    await geminiCliGenerate("gemini-cli-flash-latest", payload);
    const v1Run = spawns();
    check("…and spawns it with v1's argv", floorRun.length === 1 && floorRun[0].argv === argvOf(FLOOR) && res.servedModel === `${FLOOR}-${GEMINI_CLI_EFFORT}`, floorRun[0]?.argv);
    check("v1's call: the pinned 3.6 with its default argv, unchanged", v1Run.length === 1 && v1Run[0].argv === argvOf("gemini-3.6-flash"), v1Run[0]?.argv);
  }

  if (scenario === "argmax") {
    console.log("THE COMMAND LINE: where one argument is capped, a prompt past it never reaches a spawn");
    const cap = AGY_ARG_MAX_BYTES;
    const atCap = agyPromptRefusal("x".repeat(cap), "linux");
    check("Linux: AT the cap is refused, one byte under is not",
      atCap instanceof GeminiCliPromptTooLargeError && agyPromptRefusal("x".repeat(cap - 1), "linux") === null);
    check("…counted in bytes, not characters", agyPromptRefusal("ä".repeat(cap / 2), "linux") instanceof GeminiCliPromptTooLargeError);
    check("…and the refusal names its size", !!atCap && atCap.message.includes(`${cap} bytes`), atCap?.message.slice(0, 120));
    check("macOS caps no single argument: nothing is refused there", agyPromptRefusal("x".repeat(2 * cap), "darwin") === null);

    // The wiring, on this machine: what agy is handed for a prompt with no system instruction.
    const linux = process.platform === "linux";
    const fill = (argvBytes: number) => "x".repeat(argvBytes - Buffer.byteLength(`${NO_SHELL_NOTE}\n\n`));
    const gen = (prompt: string, systemInstruction = "") => geminiCliGenerate("gemini-cli-3.1-pro-high", { prompt, systemInstruction, attachments: [] });
    const outcome = async (prompt: string, systemInstruction = "") => {
      try { await gen(prompt, systemInstruction); return { err: null as unknown, runs: spawns() }; } catch (err) { return { err, runs: spawns() }; }
    };
    const under = await outcome(fill(cap - 1));
    check("one byte under the cap spawns, with exactly that argument",
      under.err === null && under.runs.length === 1 && under.runs[0].bytes === cap - 1, `${String(under.err).slice(0, 80)} ${JSON.stringify(under.runs.map((r) => r.bytes))}`);
    const at = await outcome(fill(cap));
    if (linux) check("AT the cap on Linux: GeminiCliPromptTooLargeError, nothing spawned", at.err instanceof GeminiCliPromptTooLargeError && at.runs.length === 0, String(at.err).slice(0, 120));
    else check("AT the cap on macOS: spawned as it always was", at.err === null && at.runs.length === 1 && at.runs[0].bytes === cap, String(at.err).slice(0, 120));
    // The note and the prompt alone stay under; only the system instruction carries it over.
    const sys = await outcome(fill(cap - 300), "y".repeat(400));
    if (linux) check("the system instruction counts: it alone pushes the prompt over", sys.err instanceof GeminiCliPromptTooLargeError && sys.runs.length === 0, String(sys.err).slice(0, 120));
    else check("the system instruction rides in the same argument (over the cap: Linux would refuse it)",
      sys.err === null && sys.runs.length === 1 && sys.runs[0].bytes >= cap && agyPromptRefusal("x".repeat(sys.runs[0].bytes), "linux") !== null, JSON.stringify(sys.runs.map((r) => r.bytes)));
  }

  if (scenario === "bytes") {
    console.log("BYTES: agy's raw UTF-8 arrives in pieces, and a NUL in study text never reaches the argv");
    const gen = (prompt: string) => geminiCliGenerate("gemini-cli-3.6-flash", { prompt, systemInstruction: "", attachments: [] });
    const logged = () => { const rows = fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean); fs.writeFileSync(logFile, ""); return rows.join(); };
    const reply = "Prüfung „Mittelwert“";
    const ok = await gen("probe");
    check("a reply cut inside „ü“ and „„“ is decoded whole, no U+FFFD", ok.text === reply, JSON.stringify(ok.text));
    const failed = await gen("probe fail").then(() => "served", (err: unknown) => String(err));
    check("…stderr too: the error carries agy's hint intact", failed.includes("stderr: Prüfung abgebrochen"), failed.slice(0, 160));
    logged();
    const nul = await gen("Mittel\u0000wert").then((r) => r.text, (err: unknown) => String(err));
    check("a NUL in the prompt (a PDF glyph mapped to <0000>) is dropped: it spawns once and is served",
      nul === reply && logged() === String(Buffer.byteLength(`${NO_SHELL_NOTE}\n\nMittelwert`)), nul.slice(0, 160));
    const refused = await runAgy("split", { base: "gemini-3.6-flash\u0000", effort: GEMINI_CLI_EFFORT }, "probe", stubDir, stubDir).then(() => null, (err: unknown) => err);
    check("an argv Node will not take is a refusal, not a raw TypeError: nothing spawned, a team task fails as permanent",
      refused instanceof GeminiCliPromptRefusedError && /not CLI-servable/.test(refused.message) && logged() === "" && classifyFailure(refused) === "permanent", String(refused).slice(0, 160));
  }

  fs.rmSync(stubDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

const scenarioArg = process.argv[2] as Scenario | undefined;
if (scenarioArg) {
  child(scenarioArg).catch((err) => { console.error(err); process.exit(1); });
} else {
  // Parent: one child per scenario, so each gets a virgin catalogue cache.
  const self = fileURLToPath(import.meta.url);
  let failed = 0;
  for (const scenario of SCENARIOS) {
    const res = spawnSync("npx", ["tsx", self, scenario], { stdio: "inherit" });
    if (res.status !== 0) failed++;
  }
  if (failed) { console.error(`\n${failed} catalogue scenario(s) FAILED`); process.exit(1); }
  console.log("\nall Gemini-Abo catalogue checks passed");
}
