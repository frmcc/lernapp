// @suite cliserial
/**
 * Gemini-Abo session-serialisation test — run with `npm run test:cliserial`.
 *
 * What this exists to pin: `geminiCliGenerate` calls issued CONCURRENTLY must
 * EXECUTE one agy session at a time, on the prod path (ephemeral home from
 * GEMINI_CLI_OAUTH_CREDS) as much as on a real home, attachments or not.
 *
 * Why it matters enough for its own suite: concurrent sessions on the one
 * subscription account get PARKED — no response, no error, CPU idle — and are
 * never served. Measured in prod 2026-08-25 (coExaminers5 fan-out: five
 * issued, two served, three hung until the 30-min backstop killed them and
 * subscriptionOnly failed the grading) and 2026-08-17 (four served, one
 * parked). The old gate condition (attachments AND real home) never matched
 * in prod, so the bug was invisible to every code path test: only actual
 * concurrent execution shows it. Hence this probe — a stub `agy` on PATH
 * records the [start, end] of each "session", and the assertion is that no
 * two intervals overlap. No LLM calls, no quota, no network.
 *
 * The gate's WIDTH (GEMINI_CLI_SESSIONS_PER_LOGIN, `sessionsPerLogin`): unset it
 * is 1 and everything above holds unchanged. Widened, the gate admits that many
 * sessions per login, oldest first, a rejection freeing its slot like a result;
 * a bad value is 1 with one warning. On a real home (the Mac's keychain login)
 * concurrent attachment calls share one settings.json: every agy start must find
 * its own read_file rule and no rule whose file is gone, and each call, a failed
 * one too, takes its rule back out (`releaseCliGuardrails`) BEFORE its files go —
 * the stub checks the file at startup, a poller between the event loop's turns.
 * Every write is a temp file renamed over settings.json (a new inode), and a
 * symlinked settings.json stays a link whose target gets the rule.
 *
 * [P9h3] Widened, a login's attachment calls also start ≥ 1 s apart, oldest
 * first, each holding its slot; plain calls never wait for that, and width 1
 * spaces nothing (a fake clock at the gate, `onStarted` end to end).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Prod shape: token-file auth (→ ephemeral home per call), no local login, no
// relay. Set BEFORE the agent import; whatever .env injected is overridden.
process.env.GEMINI_CLI_OAUTH_CREDS = JSON.stringify({ auth_method: "stub", id_token: "x", token: "y" });
process.env.GEMINI_CLI_LOCAL_LOGIN = "";
process.env.GEMINI_CLI_RELAY_URL = "";
process.env.GEMINI_CLI_RELAY_SECRET = "";
// Width 1, today's gate: the serial pins are written for it, and `npm run
// test:cliserial` does not pass through run.mjs's childEnv. The width checks
// below set the variable themselves and delete it again.
delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
delete process.env.AGY_STUB_RULES;

// A call that never settles empties the event loop, and Node would exit 0 with
// the rest unchecked: that is a failure.
let finished = false;
process.on("beforeExit", () => {
  if (!finished) {
    console.error("\n  ✗ FAIL the suite stopped early: a call never settled");
    process.exit(1);
  }
});

const SESSION_MS = 500;
const FAN_OUT = 5;
const MODEL = "gemini-cli-3.1-pro-high";
const PDF = { data: Buffer.from("x").toString("base64"), mimeType: "application/pdf" };

type Span = { start: number; end: number };

/** The most sessions running at one instant. A session ending at the very
 *  millisecond another starts does not overlap it. */
function peakOverlap(spans: Span[]): number {
  const events = spans.flatMap((s) => [{ at: s.start, d: 1 }, { at: s.end, d: -1 }]).sort((a, b) => a.at - b.at || a.d - b.d);
  let now = 0;
  let peak = 0;
  for (const e of events) peak = Math.max(peak, (now += e.d));
  return peak;
}

/** Let every queued microtask and the I/O callbacks behind them run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

async function main() {
  // The stub must exist before PATH is consulted, i.e. before any call.
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-stub-"));
  const logFile = path.join(stubDir, "sessions.log");
  process.env.AGY_STUB_LOG = logFile;
  process.env.PATH = `${stubDir}:${process.env.PATH ?? ""}`;
  fs.writeFileSync(
    path.join(stubDir, "agy"),
    `#!/bin/bash
# Stub agy: log [start end] of this "session", pretend to generate, emit a
# valid envelope. Timestamps via python3 — bash date on macOS has no %N.
#
# \`models\` is answered but NOT logged: the floating aliases resolve through
# it (resolveGeminiCliSpec), and it is a catalogue fetch, not a generation —
# what this suite counts and intervals is generation sessions.
if [ "$1" = "models" ]; then
  echo "gemini-3.7-flash-high"
  echo "gemini-3.1-pro-high"
  exit 0
fi
now() { python3 -c 'import time; print(int(time.time()*1000))'; }
if [ -n "\${AGY_STUB_RULES:-}" ]; then
  # The real-home probe: the Nth agy to start takes the Nth of AGY_STUB_SHAPES
  # ('|' between), whichever call it serves: it reads settings.json once it has
  # started up (startup=S), then runs for run=R seconds. Logged per session:
  # read_file rules seen, how many of them point at a file that is gone, how
  # many of this call's own @files have no rule.
  N=1
  until mkdir "$AGY_STUB_RULES.$N" 2>/dev/null || [ "$N" -gt 99 ]; do N=$((N + 1)); done
  SHAPE=$(printf '%s' "\${AGY_STUB_SHAPES:-}" | cut -d'|' -f"$N")
  STARTUP=$(printf '%s' "$SHAPE" | grep -o 'startup=[0-9.]*' | cut -d= -f2)
  RUN=$(printf '%s' "$SHAPE" | grep -o 'run=[0-9.]*' | cut -d= -f2)
  sleep "\${STARTUP:-0}"
  python3 - "$HOME/.gemini/antigravity-cli/settings.json" "$2" >> "$AGY_STUB_RULES" <<'PY'
import json, os, sys
try:
    allow = json.load(open(sys.argv[1])).get("permissions", {}).get("allow", [])
except Exception:
    allow = []
rules = [r for r in allow if isinstance(r, str) and r.startswith("read_file(")]
dead = sum(1 for r in rules if not os.path.exists(r[len("read_file("):-1]))
mine = [w[1:] for w in sys.argv[2].split() if w.startswith("@/")]
missing = sum(1 for p in mine if "read_file(%s)" % p not in rules)
print(len(rules), dead, missing)
PY
  # fail=1: this agy exits 1 once it has read the file, with no envelope.
  case "$SHAPE" in *fail=1*) exit 1 ;; esac
  sleep "\${RUN:-0}"
else
  S=$(now)
  sleep ${SESSION_MS / 1000}
  echo "$S $(now)" >> "\${AGY_STUB_LOG:?}"
fi
echo '{"status":"SUCCESS","response":"stub reply","usage":{"input_tokens":10,"output_tokens":5}}'
`,
    { mode: 0o755 },
  );
  if (spawnSync("bash", ["-c", "command -v python3"]).status !== 0) {
    console.error("SKIP: python3 not on PATH (stub needs ms timestamps)");
    return;
  }

  const { geminiCliGenerate } = await import("../src/lib/llm/gemini-cli-agent");
  const { ATTACHMENT_START_SPACING_MS, SESSIONS_PER_LOGIN_MAX, agyGateBusy, releaseCliGuardrails, sessionsPerLogin, withAgySessionGate, writeCliGuardrails } =
    await import("../src/lib/llm/gemini-cli-runtime");

  let failures = 0;
  const check = (name: string, ok: boolean, detail?: string) => {
    if (ok) console.log(`  ✓ ${name}`);
    else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
  };
  const spansLogged = (): Span[] => fs.readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean)
    .map((l) => l.split(" ").map(Number))
    .map(([start, end]) => ({ start, end }))
    .sort((a, b) => a.start - b.start);

  console.log(`${FAN_OUT} concurrent calls (2 with attachments, ${FAN_OUT - 2} text-only) execute one session at a time`);
  const t0 = Date.now();
  const results = await Promise.all(
    Array.from({ length: FAN_OUT }, (_, i) =>
      geminiCliGenerate(MODEL, {
        prompt: `probe ${i + 1}`,
        systemInstruction: "",
        // A mix, like a real grading run — the gate must not depend on either.
        attachments: i < 2 ? [PDF] : [],
      })),
  );
  const wall = Date.now() - t0;

  check("every call got the stub's reply", results.every((r) => r.text === "stub reply"));

  const spans = spansLogged();
  check(`${FAN_OUT} sessions ran`, spans.length === FAN_OUT, `saw ${spans.length}`);
  for (let i = 1; i < spans.length; i++) {
    const gap = spans[i].start - spans[i - 1].end;
    check(`session ${i + 1} started after session ${i} ended (gap ${gap}ms)`, gap >= 0);
  }
  // Belt and braces on the same fact: strictly sequential sessions cannot
  // finish faster than the sum of their sleeps.
  check(`wall clock ≥ ${FAN_OUT}×${SESSION_MS}ms (got ${wall}ms)`, wall >= FAN_OUT * SESSION_MS);

  console.log("a stop lands AT THE GATE: queued calls are refused before they ever spawn");
  {
    // The grading fan-out's stop path: five calls issued together, the user
    // stops after the first sessions started. Without the gate-slot check the
    // stop waits for ALL serialized sessions (measured 4+ min in prod); with
    // it, everything still queued must throw PipelineCancelledError unspawned.
    const { PipelineCancelledError } = await import("../src/lib/jobs/pipeline-cancel");
    fs.writeFileSync(logFile, "");
    let cancelled = false;
    const throwIfCancelled = async () => { if (cancelled) throw new PipelineCancelledError("german"); };
    setTimeout(() => { cancelled = true; }, Math.round(SESSION_MS * 1.4));
    const t1 = Date.now();
    const settled = await Promise.allSettled(
      Array.from({ length: FAN_OUT }, (_, i) =>
        geminiCliGenerate(MODEL, { prompt: `stop-probe ${i + 1}`, systemInstruction: "", attachments: [] }, throwIfCancelled)),
    );
    const wall2 = Date.now() - t1;
    const rejected = settled.filter((s) => s.status === "rejected");
    const sessions = fs.readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).length;
    check(`most of the fan-out never spawned (${sessions}/${FAN_OUT} sessions ran)`, sessions <= 3, `${sessions}`);
    check(`the queued calls were refused (${rejected.length} rejections)`, rejected.length >= FAN_OUT - 3, `${rejected.length}`);
    check("every refusal is PipelineCancelledError",
      rejected.every((s) => s.status === "rejected" && s.reason instanceof PipelineCancelledError));
    check(`the stop saved wall clock (got ${wall2}ms < ${FAN_OUT * SESSION_MS}ms)`, wall2 < FAN_OUT * SESSION_MS);
  }

  console.log("the width: 1 to 8 as written, unset or empty is 1, anything else 1 with one warning per value");
  {
    const warned: string[] = [];
    const warn = console.warn;
    console.warn = (...args: unknown[]) => { warned.push(args.map(String).join(" ")); };
    const widthOf = (raw: string | undefined) => {
      if (raw === undefined) delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
      else process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = raw;
      return sessionsPerLogin();
    };
    const bad = ["9", "0", "2.5", "abc", "-1", "08"];
    try {
      check("unset → 1, empty → 1", widthOf(undefined) === 1 && widthOf("") === 1 && widthOf("  ") === 1);
      check('"1" → 1, " 3 " → 3', widthOf("1") === 1 && widthOf(" 3 ") === 3);
      check(`the ceiling is 8, and "8" → 8`, SESSIONS_PER_LOGIN_MAX === 8 && widthOf("8") === 8);
      check("no warning for a valid value", warned.length === 0, warned.join(" | "));
      check(`${bad.join(", ")} → 1`, bad.every((raw) => widthOf(raw) === 1));
      for (const raw of bad) widthOf(raw);
      check(`one warning per distinct bad value (${warned.length} for ${bad.length}, asked twice each)`,
        warned.length === bad.length && warned.every((w) => w.includes("GEMINI_CLI_SESSIONS_PER_LOGIN")), warned.join(" | "));
    } finally {
      console.warn = warn;
      delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
    }
  }

  console.log("width 3 at the gate: three start, the rest wait in arrival order, a rejection frees its slot");
  {
    process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = "3";
    const key = "width-probe";
    const started: number[] = [];
    const finish = new Map<number, (ok: boolean) => void>();
    const end = (i: number, ok = true) => finish.get(i)?.(ok);
    const call = (i: number) => withAgySessionGate(key, () => new Promise<number>((resolve, reject) => {
      started.push(i);
      finish.set(i, (ok) => (ok ? resolve(i) : reject(new Error(`probe ${i} failed`))));
    }));
    check("an idle login is not busy", !agyGateBusy(key));
    const p0 = call(0);
    await settle();
    check("one of three slots taken: not busy", started.join() === "0" && !agyGateBusy(key));
    const p1 = call(1);
    const p2 = call(2);
    check("three of three taken: busy", agyGateBusy(key));
    const rest = [3, 4, 5].map(call);
    await settle();
    check(`exactly three started, three wait (started ${started.join()})`, started.join() === "0,1,2");
    end(1, false);
    const r1 = await p1.then(() => "resolved", (e: unknown) => String(e));
    await settle();
    check("the rejection reached its own caller", r1.includes("probe 1 failed"), r1);
    check(`…and freed its slot for the oldest waiter (started ${started.join()})`, started.join() === "0,1,2,3");
    end(0);
    end(2);
    await settle();
    check(`two slots freed: the next two, in order (started ${started.join()})`, started.join() === "0,1,2,3,4,5");
    check("three running and none waiting: busy (full)", agyGateBusy(key));
    end(3);
    await settle();
    check("two running and none waiting: not busy", !agyGateBusy(key));
    end(4);
    end(5);
    const values = await Promise.all([p0, p2, ...rest]);
    check("every other call got its own result", values.join() === "0,2,3,4,5", values.join());
    check("idle again: not busy", !agyGateBusy(key));
    delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
  }

  console.log("[P9h3] attachment calls at the gate, width 3, on a fake clock: ≥ 1 s apart, oldest first, each holding its slot");
  {
    // The gate reads Date.now and setTimeout as it runs: a clock that moves only when a timer fires.
    const real = { now: Date.now, setTimeout: globalThis.setTimeout };
    const t0 = 1_000_000;
    let clock = t0;
    const timers: { at: number; fire: () => void }[] = [];
    Date.now = () => clock;
    (globalThis as { setTimeout: unknown }).setTimeout = (fire: () => void, ms = 0) => timers.push({ at: clock + ms, fire });
    /** Fire the earliest timer, at its deadline or at `at`, then let the gate run. */
    const fireNext = async (at?: number) => {
      const next = timers.sort((x, y) => x.at - y.at).shift();
      if (next) {
        clock = at ?? next.at;
        next.fire();
      }
      await settle();
    };
    const starts = new Map<string, number>();
    const finish = new Map<string, () => void>();
    let issued = 0;
    let settled = 0;
    const call = (key: string, attachments: boolean, ...names: string[]) => names.forEach((name) => {
      issued++;
      void withAgySessionGate(key, () => new Promise<void>((resolve) => {
        starts.set(name, Date.now() - t0);
        finish.set(name, resolve);
      }), attachments).then(() => settled++);
    });
    /** Each call's start in ms after t0, – while it waits. */
    const at = (...names: string[]) => names.map((n) => starts.get(n) ?? "–").join(" ");
    try {
      process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = "3";
      call("spaced", true, "a1", "a2", "a3");
      call("other-login", true, "o1");
      await settle();
      check(`three attachment calls: the first starts at once, as does another login's (${at("a1", "a2", "a3", "o1")})`, at("a1", "a2", "a3", "o1") === "0 – – 0");
      check("…and the two waiting for their turn hold their slots: a fourth call would queue", agyGateBusy("spaced"));
      await fireNext(t0 + 999);
      check(`a timer firing a millisecond early starts nothing and is armed again (${at("a2")})`,
        at("a2") === "–" && timers.length === 1 && timers[0].at === t0 + 1000, JSON.stringify(timers));
      await fireNext();
      await fireNext();
      check(`…each next one ≥ 1 s after the one before, oldest first (${at("a1", "a2", "a3")})`, at("a1", "a2", "a3") === "0 1000 2000" && !timers.length);
      call("plain", false, "p1", "p2", "p3");
      call("mixed", true, "m1", "m2");
      call("mixed", false, "m3");
      await settle();
      check(`three plain calls start at once, and so does one behind a waiting attachment call; one timer, the latter's (${at("p1", "p2", "p3", "m1", "m2", "m3")})`,
        at("p1", "p2", "p3", "m1", "m2", "m3") === "2000 2000 2000 2000 – 2000" && timers.length === 1);
      await fireNext();
      check(`…which starts on its turn (${at("m2")})`, at("m2") === "3000" && !timers.length);
      process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = "1";
      call("serial", true, "s1", "s2");
      await settle();
      check("width 1: the second attachment call queues for the slot", at("s1", "s2") === "3000 –" && agyGateBusy("serial"));
      finish.get("s1")?.();
      await settle();
      check(`…and starts the moment the first settles, no timer armed (${at("s2")})`, at("s2") === "3000" && !timers.length);
      for (const resolve of finish.values()) resolve();
      await settle();
      check(`every call settled (${settled} of ${issued})`, settled === issued);
    } finally {
      Date.now = real.now;
      (globalThis as { setTimeout: unknown }).setTimeout = real.setTimeout;
      delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
    }
  }

  console.log("width 3 end to end: six calls on one login never hold more than three sessions");
  {
    process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = "3";
    fs.writeFileSync(logFile, "");
    const wide = await Promise.all(Array.from({ length: 6 }, (_, i) =>
      geminiCliGenerate(MODEL, { prompt: `wide ${i + 1}`, systemInstruction: "", attachments: i < 2 ? [PDF] : [] })));
    const wideSpans = spansLogged();
    const peak = peakOverlap(wideSpans);
    check("every call got the stub's reply", wide.every((r) => r.text === "stub reply"));
    check("6 sessions ran", wideSpans.length === 6, `saw ${wideSpans.length}`);
    check(`at most three at once (peak ${peak})`, peak <= 3, JSON.stringify(wideSpans));
    check(`…and they did run side by side (peak ${peak})`, peak >= 2, JSON.stringify(wideSpans));
    delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
  }

  console.log("[P9h3] width 3 end to end: three attachment calls on one login start ≥ 1 s apart, three plain ones together");
  {
    process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = "3";
    /** Three calls at once: when each began, its slot and turn taken (the dispatcher's onStarted, just before
     *  the spawn; the stub's python clock would add its own start-up, ~0.2 s apart between sessions under load). */
    const startsOf = async (attachments: boolean) => {
      const at: number[] = [];
      await Promise.all([1, 2, 3].map((i) => geminiCliGenerate(MODEL, { prompt: `turn ${i}`, systemInstruction: "", attachments: attachments ? [PDF] : [] },
        undefined, { onStarted: () => at.push(Date.now()) })));
      return at.sort((x, y) => x - y);
    };
    const att = await startsOf(true);
    const gaps = att.slice(1).map((t, i) => t - att[i]);
    // The gate's turn less the microtask hops to onStarted (a few ms under load);
    // the exact ≥ 1 s is the fake clock's pin above.
    check(`attachment calls ${gaps.join(" and ")} ms apart`, gaps.length === 2 && gaps.every((g) => g >= ATTACHMENT_START_SPACING_MS * 0.95), att.join());
    const plain = await startsOf(false);
    check(`plain calls within ${plain[2] - plain[0]} ms`, plain.length === 3 && plain[2] - plain[0] < ATTACHMENT_START_SPACING_MS / 2, plain.join());
    delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
  }

  console.log("a real home at width 3: every agy start finds its own rule and no dead one, and each call, a failed one too, takes its rule back before its files go");
  {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "cliserial-home-"));
    const rulesLog = path.join(home, "rules.log");
    const settingsFile = path.join(home, ".gemini", "antigravity-cli", "settings.json");
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    // What the owner's own agy keeps there, plus a rule a crashed run left behind.
    const crashRule = `read_file(${path.join(home, "gone", "att-1.pdf")})`;
    fs.writeFileSync(settingsFile, JSON.stringify({
      theme: "dark",
      permissions: { allow: [crashRule, "web_search"], deny: ["run_command"] },
    }));
    const saved = { HOME: process.env.HOME, GEMINI_CLI_OAUTH_CREDS: process.env.GEMINI_CLI_OAUTH_CREDS, GEMINI_CLI_LOCAL_LOGIN: process.env.GEMINI_CLI_LOCAL_LOGIN };
    // The keychain path: createCliHome hands back os.homedir(), which follows HOME.
    process.env.HOME = home;
    process.env.GEMINI_CLI_OAUTH_CREDS = "";
    process.env.GEMINI_CLI_LOCAL_LOGIN = "1";
    process.env.GEMINI_CLI_SESSIONS_PER_LOGIN = "3";
    process.env.AGY_STUB_RULES = rulesLog;
    try {
      check("os.homedir() follows HOME", os.homedir() === home);
      // Staggered, by start order: the first agy is done while the next ones have
      // yet to read the file; three calls queue behind the first three, and the
      // last to start (so the last to write the file) fails: its agy exits 1.
      // [P9h3] Timed for the 1 s start turns (agy at 0, 1, … 5 s): the first ends
      // at ≈ 2.5 s before the second and third read, the third ends and the fifth
      // runs before the fourth reads, and the sixth fails after the rest ended.
      const shapes = ["startup=0 run=2.1", "startup=1.8 run=0", "startup=0.6 run=0.7", "startup=1.6 run=0", "startup=0 run=0.2", "startup=0 run=0 fail=1"];
      process.env.AGY_STUB_SHAPES = shapes.join("|");
      // An agy may start at any moment, so the file is read between the event
      // loop's turns too: never a rule whose file is gone (the crash rule aside,
      // until the first write drops it), never half a file. A release that comes
      // after its workspace is deleted is caught here, in the gap between the two.
      const sightings: string[] = [];
      const poll = setInterval(() => {
        try {
          const live = (JSON.parse(fs.readFileSync(settingsFile, "utf8")) as { permissions?: { allow?: string[] } }).permissions?.allow ?? [];
          for (const r of live) {
            if (r.startsWith("read_file(") && r !== crashRule && !fs.existsSync(r.slice("read_file(".length, -1))) sightings.push(r);
          }
        } catch (err) {
          sightings.push(`unreadable: ${err instanceof Error ? err.message : String(err)}`);
        }
      }, 0);
      const outcomes = await Promise.allSettled(shapes.map((_, i) =>
        geminiCliGenerate(MODEL, { prompt: `home ${i + 1}`, systemInstruction: "", attachments: [PDF] })))
        .finally(() => clearInterval(poll));
      const replies = outcomes.flatMap((o) => (o.status === "fulfilled" ? [o.value.text] : []));
      const seen = fs.readFileSync(rulesLog, "utf8").trim().split("\n").filter(Boolean).map((l) => l.split(" ").map(Number));
      check("every call got the stub's reply, the failing one its failure",
        replies.length === shapes.length - 1 && replies.every((t) => t === "stub reply"),
        outcomes.map((o) => o.status).join());
      check(`every agy start read the file (${seen.length}/${shapes.length})`, seen.length === shapes.length);
      check("…and found its own read_file rule", seen.every(([, , missing]) => missing === 0), JSON.stringify(seen));
      check("…and no rule whose file was already gone", seen.every(([, dead]) => dead === 0), JSON.stringify(seen));
      check(`between the turns: never a rule whose file was gone, never half a file (${sightings.length} sightings)`,
        sightings.length === 0, sightings.slice(0, 3).join(" | "));
      const after = JSON.parse(fs.readFileSync(settingsFile, "utf8")) as { theme?: string; permissions?: { allow?: string[]; deny?: string[] } };
      const allow = after.permissions?.allow ?? [];
      check("afterwards no read_file rule is left, the failed call's neither", !allow.some((r) => r.startsWith("read_file(")), JSON.stringify(after));
      check("…and the owner's own settings are kept", after.theme === "dark" && allow.includes("web_search") && after.permissions?.deny?.join() === "run_command",
        JSON.stringify(after));
      check("no temp file is left beside settings.json", fs.readdirSync(path.dirname(settingsFile)).join() === "settings.json",
        fs.readdirSync(path.dirname(settingsFile)).join());

      // The two halves on their own: concurrent writes keep every live rule, a
      // release takes only its own.
      const files = ["a", "b", "c"].map((n) => path.join(home, `${n}.pdf`));
      for (const f of files) fs.writeFileSync(f, "x");
      const ruleOf = (f: string) => `read_file(${f})`;
      const readRules = (file = settingsFile) => ((JSON.parse(fs.readFileSync(file, "utf8")) as { permissions?: { allow?: string[] } }).permissions?.allow ?? [])
        .filter((r) => r.startsWith("read_file(")).sort().join();
      const inode = fs.statSync(settingsFile).ino;
      await Promise.all(files.map((f) => writeCliGuardrails(home, [f])));
      check("three concurrent writes keep all three rules", readRules() === files.map(ruleOf).sort().join(), readRules());
      check("…each a new file renamed over settings.json, never a rewrite in place (a new inode)", fs.statSync(settingsFile).ino !== inode);
      await releaseCliGuardrails(home, [files[1]]);
      check("a release takes only its own rule", readRules() === [files[0], files[2]].map(ruleOf).sort().join(), readRules());
      await Promise.all([releaseCliGuardrails(home, [files[0]]), releaseCliGuardrails(home, [files[2]])]);
      check("…and two concurrent releases leave none", readRules() === "", readRules());

      // settings.json as a symlink (a dotfiles checkout): written through to its
      // target, the temp file beside the target, and the link stays a link.
      const target = path.join(home, "dotfiles", "settings.json");
      fs.mkdirSync(path.dirname(target));
      fs.renameSync(settingsFile, target);
      fs.symlinkSync(target, settingsFile);
      await writeCliGuardrails(home, [files[1]]);
      check("a symlinked settings.json stays a symlink, and its target gets the rule",
        fs.lstatSync(settingsFile).isSymbolicLink() && readRules(target) === ruleOf(files[1]), `${fs.lstatSync(settingsFile).isSymbolicLink()} ${readRules(target)}`);
      await releaseCliGuardrails(home, [files[1]]);
      check("…a release goes through the link too, and no temp file is left on either side",
        fs.lstatSync(settingsFile).isSymbolicLink() && readRules(target) === ""
          && fs.readdirSync(path.dirname(target)).join() === "settings.json" && fs.readdirSync(path.dirname(settingsFile)).join() === "settings.json",
        `${readRules(target)} | ${fs.readdirSync(path.dirname(target)).join()} | ${fs.readdirSync(path.dirname(settingsFile)).join()}`);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      delete process.env.GEMINI_CLI_SESSIONS_PER_LOGIN;
      delete process.env.AGY_STUB_RULES;
      delete process.env.AGY_STUB_SHAPES;
      fs.rmSync(home, { recursive: true, force: true });
    }
  }

  fs.rmSync(stubDir, { recursive: true, force: true });
  if (failures) { console.error(`\n${failures} serialisation check(s) FAILED`); process.exit(1); }
  console.log("\nall Gemini-Abo serialisation checks passed");
}

main().then(() => { finished = true; }, (err) => { console.error(err); process.exit(1); });
