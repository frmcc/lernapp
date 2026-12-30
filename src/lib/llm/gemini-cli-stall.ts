// Gemini-Abo stall report: what the generation backstop of one `agy -p` spawn found when it killed it. Called by
// runAgy in gemini-cli-process.ts, once per backstop kill; suite clistall.
/**
 * [owner, 2026-11-05] A team call ending „timed out after 20 min“ is a stall, not a slow tail: served calls stay under
 * ~12 min and every stall ends exactly at the backstop (memory abo-team-call-stalls). `runAgy` settles on `close`
 * only — agy exited AND every pipe closed — so two causes look alike: agy itself hung, or agy exited while a process it
 * started still held its pipes (a finished reply then thrown away). One `[GeminiCLI] stall:` line tells them apart:
 * agy's exit (code, signal, when), the envelope's status and reply length, the output sizes and the last output's time,
 * agy's own state and CPU while it runs, the processes started during the call (name, state, parent, CPU; Linux /proc)
 * and stderr's last lines. Never the prompt, the reply or a credential: no command line is read, stderr is filtered by
 * the caller. Reading never throws and the rejection stays the same.
 */
import type { ChildProcess } from "child_process";
import fs from "fs";
import path from "path";

/** Linux's USER_HZ: /proc's clock ticks per second (100 on every architecture Cloud Run offers). */
const CLK_TCK = 100;
/** Processes listed at most, and the slack before the spawn a process counts as "started during the call" (btime is whole seconds). */
const MAX_PROCS = 12;
const START_SLACK_MS = 2_000;

/** One spawn as the backstop sees it: its pid, when it started, its exit (if it came) and its last output. */
export interface AgyWatch {
  pid: number | null;
  spawnedAt: number;
  exitedAt: number | null;
  exitCode: number | null;
  exitSignal: NodeJS.Signals | null;
  lastOutputAt: number | null;
}

/** Record exit and output times of `child` (listeners only: nothing it does changes). */
export function watchAgy(child: ChildProcess, now: () => number = Date.now): AgyWatch {
  const w: AgyWatch = { pid: child.pid ?? null, spawnedAt: now(), exitedAt: null, exitCode: null, exitSignal: null, lastOutputAt: null };
  child.on("exit", (code, signal) => {
    w.exitedAt = now();
    w.exitCode = code;
    w.exitSignal = signal;
  });
  const out = () => { w.lastOutputAt = now(); };
  child.stdout?.on("data", out);
  child.stderr?.on("data", out);
  return w;
}

/** One /proc/<pid>/stat row: name, state, parent, start (epoch ms, null without btime), CPU seconds, threads. */
export interface ProcRow { pid: number; ppid: number; comm: string; state: string; startedAt: number | null; cpuSec: number; threads: number }

/** Parse a /proc/<pid>/stat line. The name sits in the LAST parentheses' span (it may hold spaces and parentheses);
 *  field N of proc(5) is `rest[N - 3]` after it. */
export function procRow(stat: string, bootMs: number | null): ProcRow | null {
  const open = stat.indexOf("(");
  const close = stat.lastIndexOf(")");
  if (open < 0 || close < open) return null;
  const pid = Number(stat.slice(0, open).trim());
  const rest = stat.slice(close + 2).trim().split(/\s+/);
  const field = (n: number) => Number(rest[n - 3]);
  if (!Number.isInteger(pid) || rest.length < 20 || !Number.isFinite(field(22))) return null;
  return {
    pid, ppid: field(4), comm: stat.slice(open + 1, close).replace(/[^\x20-\x7e]/g, "?"), state: rest[0],
    startedAt: bootMs === null ? null : bootMs + (field(22) / CLK_TCK) * 1000,
    cpuSec: (field(14) + field(15)) / CLK_TCK, threads: field(20),
  };
}

/** The processes started since `sinceMs` (all, when /proc/stat names no btime), oldest first, without `selfPid` —
 *  null where there is no /proc (macOS). */
export function readProcs(sinceMs: number, root = "/proc", selfPid = process.pid): ProcRow[] | null {
  let entries: string[];
  try {
    entries = fs.readdirSync(root);
  } catch {
    return null;
  }
  let bootMs: number | null = null;
  try {
    const btime = /^btime (\d+)$/m.exec(fs.readFileSync(path.join(root, "stat"), "utf8"));
    if (btime) bootMs = Number(btime[1]) * 1000;
  } catch {
    // no btime: every row's start stays unknown and every row is listed
  }
  const rows: ProcRow[] = [];
  for (const e of entries) {
    if (!/^\d+$/.test(e) || Number(e) === selfPid) continue;
    try {
      const row = procRow(fs.readFileSync(path.join(root, e, "stat"), "utf8"), bootMs);
      if (row && (row.startedAt === null || row.startedAt >= sinceMs - START_SLACK_MS)) rows.push(row);
    } catch {
      // the process ended meanwhile
    }
  }
  return rows.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || a.pid - b.pid);
}

/** The kernel function a live process sleeps in (`ep_poll`: waiting on the network or a pipe), or null. */
export function readWchan(pid: number, root = "/proc"): string | null {
  try {
    const w = fs.readFileSync(path.join(root, String(pid), "wchan"), "utf8").trim();
    return w && w !== "0" ? w.replace(/[^\x20-\x7e]/g, "?").slice(0, 40) : null;
  } catch {
    return null;
  }
}

/** What the caller knows at the kill — sizes and the envelope's shape, never its text. */
export interface StallFacts {
  /** agy's --print-timeout, in minutes. */
  minutes: number;
  /** The envelope stdout held (null: none parsed): its status, the reply's length, whether it named an error. */
  envelope: { status: string | null; replyChars: number; error: boolean } | null;
  stdoutBytes: number;
  stderrBytes: number;
  /** stderr's last lines, OAuth URLs already dropped (`gemini-cli-process.ts › stderrTail`). */
  stderrTail: string[];
}

/** The stall line, without its `[GeminiCLI] stall:` prefix. */
export function agyStallReport(w: AgyWatch, facts: StallFacts, procs: ProcRow[] | null, nowMs: number, wchan: string | null = null): string {
  const at = (t: number) => `${Math.round((t - w.spawnedAt) / 1000)} s`;
  const own = w.pid === null ? undefined : procs?.find((p) => p.pid === w.pid);
  const state = w.exitedAt !== null
    ? `agy had exited ${w.exitSignal ? `by ${w.exitSignal}` : w.exitCode} at ${at(w.exitedAt)}, yet its pipes stayed open (a process it started holds them)`
    : `agy still running${own ? ` (state ${own.state}, ${own.cpuSec.toFixed(1)} s CPU, ${own.threads} threads${wchan ? `, waiting in ${wchan}` : ""})` : ""}`;
  const env = facts.envelope;
  const reply = !env
    ? (facts.stdoutBytes ? "stdout holds no complete envelope" : "no reply on stdout")
    : env.replyChars > 0 && !env.error && /^(success|completed|ok)$/i.test(env.status ?? "")
      ? `a finished reply (${env.status}, ${env.replyChars} chars) was thrown away`
      : `envelope ${env.status ?? "without status"}${env.error ? " naming an error" : ""}, reply ${env.replyChars} chars`;
  const sizes = `stdout ${facts.stdoutBytes} B, stderr ${facts.stderrBytes} B, last output ${w.lastOutputAt === null ? "never" : `at ${at(w.lastOutputAt)}`}`;
  const others = procs?.filter((p) => p.pid !== w.pid) ?? null;
  const list = others === null
    ? "process list: no /proc"
    : others.length
      ? `started during the call: ${others.slice(0, MAX_PROCS).map((p) => `${p.pid} ${p.comm} ${p.state} ppid ${p.ppid}${p.startedAt === null ? "" : ` +${at(p.startedAt)}`} ${p.cpuSec.toFixed(1)} s CPU`).join("; ")}${others.length > MAX_PROCS ? ` (+${others.length - MAX_PROCS} more)` : ""}`
      : "no other process started during the call is alive";
  const tail = facts.stderrTail.length ? `stderr: ${facts.stderrTail.map((l) => JSON.stringify(l)).join(" | ")}` : "stderr: nothing to show";
  return [`killed at ${at(nowMs)} (pid ${w.pid ?? "?"}, --print-timeout ${facts.minutes}m)`, state, reply, sizes, list, tail].join(" · ");
}

/** Log the stall line of `w` at the backstop, BEFORE the kill (a killed agy's children lose their parent). Never throws. */
export function logAgyStall(w: AgyWatch, facts: StallFacts, now: () => number = Date.now): void {
  try {
    const procs = readProcs(w.spawnedAt);
    const wchan = w.pid !== null && w.exitedAt === null ? readWchan(w.pid) : null;
    console.warn(`[GeminiCLI] stall: ${agyStallReport(w, facts, procs, now(), wchan)}`);
  } catch (err) {
    console.warn(`[GeminiCLI] stall: report failed (${err instanceof Error ? err.message : String(err)})`);
  }
}
