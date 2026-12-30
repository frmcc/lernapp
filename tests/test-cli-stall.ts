// @suite clistall
// The stall line agy's generation backstop logs (src/lib/llm/gemini-cli-stall.ts) — run with `npm run test:clistall`.
/**
 * What this exists to pin ([owner, 2026-11-05]): a backstop kill tells its two causes apart and never logs a reply,
 * a prompt or an OAuth URL. Offline: no DB, no LLM, no agy — `sh` stands in for it, a temp directory for /proc.
 *   1. `watchAgy` sees agy's exit while a process it started still holds its pipes: Node's `exit` came, `close` did not
 *      (runAgy settles on `close` only — the case where a finished reply is thrown away);
 *   2. `procRow` / `readProcs` read a /proc tree: a name with spaces and parentheses, start from btime, CPU, threads,
 *      only processes started during the call, never the caller; null without /proc (macOS);
 *   3. `agyStallReport` names exit, reply shape, sizes, the processes and stderr's tail; capped list;
 *   4. `stderrTail` drops OAuth lines and cuts long ones; `logAgyStall` never throws;
 *   5. runAgy's backstop logs the line BEFORE it kills (text pin), with the rejection unchanged;
 *   6. [owner, 2026-11-06] runAgy's linger (AGY_LINGER_MS): a complete envelope with agy still running settles from it
 *      after the linger — a reply resolves, an error envelope rejects as `close` would — and agy is killed, with one
 *      `[GeminiCLI] lingered:` line; an agy that exits settles on `close` as before; a cut envelope never settles early.
 *      A stub `agy` on PATH (a shell script) stands in for the CLI.
 * Test content is statistics only (root rule 12).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agyStallReport, logAgyStall, procRow, readProcs, readWchan, watchAgy, type AgyWatch, type ProcRow } from "../src/lib/llm/gemini-cli-stall";
import { AGY_LINGER_MS, runAgy, stderrTail } from "../src/lib/llm/gemini-cli-process";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("1. agy exits while a process it started holds its pipes: `exit` comes, `close` does not");
  {
    const reply = '{"status":"SUCCESS","response":"Der Mittelwert der Stichprobe ist 4."}';
    const child = spawn("sh", ["-c", `sleep 20 & echo "$!" >&2; printf '%s' '${reply}'; exit 0`], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdin?.end();
    const w = watchAgy(child);
    let closed = false;
    let err = "";
    child.on("close", () => { closed = true; });
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (d: string) => { err += d; });
    await new Promise((r) => child.on("exit", r));
    await sleep(500);
    check("exit code 0 and the exit time are recorded, output seen", w.exitedAt !== null && w.exitCode === 0 && w.exitSignal === null && w.lastOutputAt !== null && w.pid === child.pid, w);
    check("…but `close` has not come: the background sleep still holds stdout and stderr", !closed);
    const report = agyStallReport(w, { minutes: 20, envelope: { status: "SUCCESS", replyChars: 36, error: false }, stdoutBytes: reply.length, stderrBytes: err.length, stderrTail: [] }, readProcs(w.spawnedAt), Date.now());
    check("the report says agy exited and its pipes stayed open, and that a finished reply was thrown away",
      /agy had exited 0 at \d+ s, yet its pipes stayed open/.test(report) && report.includes("a finished reply (SUCCESS, 36 chars) was thrown away"), report);
    check("…and never the reply's text", !report.includes("Mittelwert"), report);
    if (process.platform === "linux") check("…and names the sleep holding the pipes (Linux /proc)", / sleep S ppid /.test(report), report);
    else check("…without /proc (this platform) it says so", report.includes("process list: no /proc"), report);
    const holder = Number(err.trim());
    if (Number.isInteger(holder) && holder > 0) process.kill(holder, "SIGKILL");
    await Promise.race([new Promise((r) => child.on("close", r)), sleep(5000)]);
    check("once the holder is gone, `close` comes", closed);
  }

  console.log("2. a /proc tree");
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-stall-proc-"));
    try {
      const boot = 1_700_000_000;
      // proc(5) fields 3–24: state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime cutime
      // cstime priority nice num_threads itrealvalue starttime vsize rss
      const stat = (pid: number, comm: string, state: string, ppid: number, startSec: number, cpuTicks = 0, threads = 1) =>
        `${pid} (${comm}) ${[state, ppid, pid, pid, 0, -1, 4194560, 0, 0, 0, 0, cpuTicks, 10, 0, 0, 20, 0, threads, 0, startSec * 100, 1000, 10].join(" ")}\n`;
      const put = (pid: number, line: string) => { fs.mkdirSync(path.join(root, String(pid))); fs.writeFileSync(path.join(root, String(pid), "stat"), line); };
      fs.writeFileSync(path.join(root, "stat"), `cpu  1 2 3 4\nbtime ${boot}\nprocesses 99\n`);
      put(1, stat(1, "node", "S", 0, 10));
      put(200, stat(200, "agy (go) x", "S", 1, 5000, 230, 23));
      put(210, stat(210, "pdf helper", "R", 200, 5001, 40));
      put(300, stat(300, "self", "S", 1, 5002));
      put(400, stat(400, "bad", "S", 1, 5003).slice(0, 12));
      fs.mkdirSync(path.join(root, "net"));
      fs.writeFileSync(path.join(root, "200", "wchan"), "ep_poll\n");
      const spawnedAt = (boot + 5000) * 1000;
      const rows = readProcs(spawnedAt, root, 300);
      check("only processes started during the call, oldest first, never the caller or a malformed row",
        rows?.map((r) => r.pid).join() === "200,210", rows);
      const agy = rows?.[0];
      check("a name with spaces and parentheses, its parent, state, start from btime, CPU and threads",
        agy?.comm === "agy (go) x" && agy.ppid === 1 && agy.state === "S" && agy.startedAt === spawnedAt && agy.cpuSec === 2.4 && agy.threads === 23, agy);
      check("procRow refuses a line without its fields", procRow("12 (x) S 1", null) === null && procRow("garbage", null) === null);
      check("without btime every row is listed, its start unknown", (() => {
        fs.writeFileSync(path.join(root, "stat"), "cpu  1 2 3 4\n");
        const all = readProcs(spawnedAt, root, 300);
        return all?.length === 3 && all.every((r) => r.startedAt === null);
      })());
      check("no /proc: null", readProcs(spawnedAt, path.join(root, "missing")) === null);
      check("readWchan reads where a process sleeps, null where it cannot", readWchan(200, root) === "ep_poll" && readWchan(210, root) === null);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  console.log("3. the report");
  {
    const exited: AgyWatch = { pid: 200, spawnedAt: 0, exitedAt: 412_000, exitCode: 0, exitSignal: null, lastOutputAt: 411_000 };
    const helper: ProcRow = { pid: 4790, ppid: 1, comm: "pdftotext", state: "S", startedAt: 30_000, cpuSec: 0.4, threads: 1 };
    const a = agyStallReport(exited, { minutes: 20, envelope: { status: "SUCCESS", replyChars: 15211, error: false }, stdoutBytes: 15420, stderrBytes: 380, stderrTail: ["Reading file vorlesung.pdf"] }, [helper], 1_230_000);
    check("exited: kill time, pid, exit, a thrown-away reply, sizes, the helper and the tail",
      a === 'killed at 1230 s (pid 200, --print-timeout 20m) · agy had exited 0 at 412 s, yet its pipes stayed open (a process it started holds them) · a finished reply (SUCCESS, 15211 chars) was thrown away · stdout 15420 B, stderr 380 B, last output at 411 s · started during the call: 4790 pdftotext S ppid 1 +30 s 0.4 s CPU · stderr: "Reading file vorlesung.pdf"', a);
    const running: AgyWatch = { ...exited, exitedAt: null, exitCode: null, lastOutputAt: null };
    const own: ProcRow = { pid: 200, ppid: 1, comm: "agy", state: "S", startedAt: 0, cpuSec: 2.4, threads: 23 };
    const b = agyStallReport(running, { minutes: 20, envelope: null, stdoutBytes: 0, stderrBytes: 0, stderrTail: [] }, [own], 1_230_000, "ep_poll");
    check("running: agy's own state, CPU, threads and wait, no reply, no output, nothing else alive",
      b.includes("agy still running (state S, 2.4 s CPU, 23 threads, waiting in ep_poll)") && b.includes("no reply on stdout") && b.includes("last output never")
        && b.includes("no other process started during the call is alive") && b.includes("stderr: nothing to show"), b);
    const c = agyStallReport({ ...exited, exitCode: null, exitSignal: "SIGTERM" }, { minutes: 6, envelope: null, stdoutBytes: 120, stderrBytes: 0, stderrTail: [] }, null, 390_000);
    check("a signal exit, a partial stdout, no /proc", c.includes("agy had exited by SIGTERM at 412 s") && c.includes("stdout holds no complete envelope") && c.includes("process list: no /proc") && c.includes("--print-timeout 6m"), c);
    const d = agyStallReport(running, { minutes: 20, envelope: { status: "ERROR", replyChars: 0, error: true }, stdoutBytes: 90, stderrBytes: 0, stderrTail: [] }, [], 1_230_000);
    check("an error envelope is named as such, not as a thrown-away reply", d.includes("envelope ERROR naming an error, reply 0 chars") && !d.includes("thrown away"), d);
    const many = Array.from({ length: 14 }, (_, i): ProcRow => ({ ...helper, pid: 5000 + i }));
    const e = agyStallReport(running, { minutes: 20, envelope: null, stdoutBytes: 0, stderrBytes: 0, stderrTail: [] }, many, 1_230_000);
    check("the list is capped at 12, the rest counted", e.includes("5011 pdftotext") && !e.includes("5012 pdftotext") && e.includes("(+2 more)"), e);
  }

  console.log("4. stderr's tail and the logger");
  {
    const err = [
      "Antigravity CLI 1.5.0",
      "Authentication required. Please visit the URL to log in: https://accounts.google.com/o/oauth2/auth?code_challenge=abc&state=xyz",
      "Waiting for authentication (timeout 60s)...",
      "Reading file streuung.pdf",
      "x".repeat(300),
      "tool read_file finished",
      "",
    ].join("\n");
    const tail = stderrTail(err, 3);
    check("the last three lines worth logging, each cut to 160 characters, no OAuth URL, no auth wait",
      tail.length === 3 && tail[0] === "Reading file streuung.pdf" && tail[1] === "x".repeat(160) && tail[2] === "tool read_file finished"
        && stderrTail(err, 9).every((l) => !l.includes("accounts.google.com") && !/^Waiting for authentication/.test(l)), tail);
    const lines: string[] = [];
    const warn = console.warn;
    console.warn = (...args: unknown[]) => { lines.push(args.map(String).join(" ")); };
    try {
      logAgyStall({ pid: null, spawnedAt: Date.now() - 1000, exitedAt: null, exitCode: null, exitSignal: null, lastOutputAt: null }, { minutes: 20, envelope: null, stdoutBytes: 0, stderrBytes: 0, stderrTail: [] });
      logAgyStall({ pid: 1, spawnedAt: Date.now(), exitedAt: null, exitCode: null, exitSignal: null, lastOutputAt: null }, null as never);
    } finally {
      console.warn = warn;
    }
    check("one `[GeminiCLI] stall:` line per kill; a broken input logs a failed report instead of throwing",
      lines.length === 2 && lines[0].startsWith("[GeminiCLI] stall: killed at 1 s (pid ?, --print-timeout 20m)") && lines[1].startsWith("[GeminiCLI] stall: report failed"), lines);
  }

  console.log("5. runAgy's backstop logs before it kills, and rejects as before");
  {
    const src = fs.readFileSync(path.join("src", "lib", "llm", "gemini-cli-process.ts"), "utf8");
    const timer = src.slice(src.indexOf("genTimer = setTimeout("), src.indexOf("}, backstopMs);"));
    const logAt = timer.indexOf("logAgyStall(watch,");
    check("the stall line is written inside the backstop, before hardKill, and the rejection's message is unchanged",
      logAt > 0 && logAt < timer.indexOf("hardKill();") && timer.includes("reject(new GeminiCliGenerationError(`Antigravity CLI timed out after ${minutes} min`));")
        && src.includes("const watch = watchAgy(child);"), timer.slice(0, 400));
  }

  console.log("6. runAgy's linger: a complete envelope settles the call, agy is killed");
  {
    const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-linger-stub-"));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "agy-linger-home-"));
    const pidFile = path.join(stubDir, "pid");
    // AGY_STUB_MODE: "linger" (a reply, then idle), "exit" (a reply, then exit), "error" (an error envelope, then
    // idle), "cut" (half an envelope, then idle). The pid lands in AGY_STUB_PID so the suite can see the kill.
    fs.writeFileSync(path.join(stubDir, "agy"), [
      "#!/bin/bash",
      'echo $$ > "$AGY_STUB_PID"',
      'case "$AGY_STUB_MODE" in',
      `  exit) printf '%s' '{"status":"SUCCESS","response":"Der Median ist 3.","usage":{"input_tokens":7,"output_tokens":4}}'; exit 0;;`,
      `  error) printf '%s' '{"status":"ERROR","error":"Individual quota reached. Resets in 2h3m18s."}';;`,
      `  cut) printf '%s' '{"status":"SUCCESS","response":"Die Varianz'"}";;`,
      `  *) printf '%s' '{"status":"SUCCESS","response":"Der Median ist 3.","usage":{"input_tokens":7,"output_tokens":4}}';;`,
      "esac",
      "exec sleep 30",
      "",
    ].join("\n"), { mode: 0o755 });
    const pathBefore = process.env.PATH;
    process.env.PATH = `${stubDir}:${pathBefore ?? ""}`;
    process.env.AGY_STUB_PID = pidFile;
    const warned: string[] = [];
    const warn = console.warn;
    console.warn = (...a: unknown[]) => { warned.push(a.map(String).join(" ")); };
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const stubPid = () => Number(fs.readFileSync(pidFile, "utf8").trim());
    const spec = { base: "gemini-3.8-flash", effort: "high" };
    const LINGER = 400;
    /** One runAgy under `mode`: what it settled to, how long it took, and the stub's pid. */
    const run = async (mode: string, waitMs = 10_000) => {
      process.env.AGY_STUB_MODE = mode;
      fs.rmSync(pidFile, { force: true });
      const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-linger-run-"));
      const t0 = Date.now();
      const p = runAgy("split", spec, "Berechne den Median.", home, workDir, 20, LINGER).then(
        (r) => ({ ok: true as const, text: r.text, out: r.outputTokens }),
        (e: unknown) => ({ ok: false as const, msg: e instanceof Error ? e.message : String(e) }),
      );
      const settled = await Promise.race([p, sleep(waitMs).then(() => null)]);
      return { settled, ms: Date.now() - t0, pid: fs.existsSync(pidFile) ? stubPid() : 0, p };
    };
    try {
      check(`the linger default is 30 s (${AGY_LINGER_MS} ms)`, AGY_LINGER_MS === 30_000);

      warned.length = 0;
      const a = await run("linger");
      await sleep(300);
      check("a reply with agy still running resolves after the linger, tokens kept", a.settled?.ok === true && a.settled.text === "Der Median ist 3." && a.settled.out === 4 && a.ms >= LINGER && a.ms < 5_000, { ...a, p: undefined });
      check("…agy is killed", a.pid > 0 && !alive(a.pid), a.pid);
      check("…one lingered line: pid, status and size, never the reply", warned.filter((l) => l.startsWith("[GeminiCLI] lingered:")).length === 1
        && warned.some((l) => l.includes(`pid ${a.pid}`) && l.includes("(SUCCESS, 17 chars)") && l.includes("still running") && !l.includes("Median")), warned);

      warned.length = 0;
      const b = await run("exit");
      check("an agy that exits settles on close at once, no lingered line", b.settled?.ok === true && b.settled.text === "Der Median ist 3." && b.ms < LINGER + 2_000 && !warned.some((l) => l.includes("lingered")), { ...b, p: undefined, warned });

      warned.length = 0;
      const c = await run("error");
      await sleep(300);
      check("an error envelope with agy still running rejects as close would, after the linger", c.settled?.ok === false && c.settled.msg === "Antigravity CLI error: Individual quota reached. Resets in 2h3m18s." && c.ms >= LINGER, { ...c, p: undefined });
      check("…agy is killed", c.pid > 0 && !alive(c.pid), c.pid);

      warned.length = 0;
      const d = await run("cut", LINGER * 4);
      check("half an envelope never settles early (no linger armed)", d.settled === null && d.pid > 0 && alive(d.pid) && !warned.some((l) => l.includes("lingered")), { ...d, p: undefined, warned });
      if (d.pid > 0) process.kill(d.pid, "SIGKILL");
      const dEnd = await Promise.race([d.p, sleep(5_000).then(() => null)]);
      check("…and settles on close once agy is gone, as before", dEnd?.ok === false && /exited null|unparseable/.test(dEnd.msg), dEnd);
    } finally {
      console.warn = warn;
      process.env.PATH = pathBefore;
      fs.rmSync(stubDir, { recursive: true, force: true });
      fs.rmSync(home, { recursive: true, force: true });
    }
  }

  if (failures) {
    console.error(`\n${failures} clistall check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll clistall checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
