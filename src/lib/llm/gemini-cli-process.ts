// Gemini-Abo process: one `agy -p` spawn and its JSON envelope, the model-argument forms, agy's error
// messages, the inert relay client and the usage log. Called by geminiCliSpawn in gemini-cli-agent.ts.
import { spawn } from "child_process";
import os from "os";
import { prisma } from "@/lib/db";
import type { GeminiCliModelSpec } from "./gemini-cli-models";
import type { GeminiCliPayload } from "./gemini-cli-payload";
import { logAgyStall, watchAgy, type StallFacts } from "./gemini-cli-stall";
import {
  GEMINI_CLI_GENERATION_TIMEOUT_MIN,
  GEMINI_CLI_GENERATION_TIMEOUT_MS,
  GEMINI_CLI_PRINT_TIMEOUT,
  GeminiCliGenerationError,
  cliEnv,
} from "./gemini-cli-runtime";

export interface GeminiCliResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** The fused selection agy ACTUALLY ran — set by the spawn path (and passed
   *  through from a relay that sets it). For a floating alias this is the
   *  resolution's answer, or the pinned fallback after a ladder demotion, so
   *  the dispatcher's "served by" log line never names a model that did not
   *  run. Absent from an older relay's response — callers fall back to the
   *  requested selection. */
  servedModel?: string;
  /** The Google account that served the call — set only when more than one
   *  login is in play (gemini-cli-logins.ts); the "served by" line names it. */
  login?: string;
}

/** agy takes its whole prompt as ONE command-line argument (`agy -p <prompt>`), and
 *  Linux — Cloud Run's kernel, and gVisor's — refuses any single argument of this
 *  many bytes or more (MAX_ARG_STRLEN, 32 pages; the terminating NUL counts). macOS
 *  has no per-argument cap, which is how a dev run never saw it. */
export const AGY_ARG_MAX_BYTES = 131_072;

/** A prompt agy cannot even be started with. Every login would refuse it
 *  identically, so it never fails over, never benches a login and never lands in a
 *  login's lastError, and the team engine fails its task at once
 *  (`src/lib/concepts/concept-team-policy.ts › classifyFailure`: permanent, by the
 *  message's „prompt too large“ or „not CLI-servable“) — the CALLER has to send
 *  something else. */
export class GeminiCliPromptRefusedError extends GeminiCliGenerationError {
  constructor(message: string) {
    super(message);
    this.name = "GeminiCliPromptRefusedError";
  }
}

/** The refusal past AGY_ARG_MAX_BYTES: the caller has to send less. */
export class GeminiCliPromptTooLargeError extends GeminiCliPromptRefusedError {
  constructor(bytes: number) {
    super(`prompt too large for the Antigravity CLI: ${bytes} bytes, the command line takes under ${AGY_ARG_MAX_BYTES} — send less text per call`);
    this.name = "GeminiCliPromptTooLargeError";
  }
}

/** The refusal for a finished agy prompt, or null. Only where the cap exists: on
 *  Linux spawn would throw a raw E2BIG; on macOS (personal-local, dev) such a prompt
 *  runs, and refusing it there would break what works. */
export function agyPromptRefusal(prompt: string, platform: NodeJS.Platform = process.platform): GeminiCliPromptTooLargeError | null {
  if (platform !== "linux") return null;
  const bytes = Buffer.byteLength(prompt);
  return bytes >= AGY_ARG_MAX_BYTES ? new GeminiCliPromptTooLargeError(bytes) : null;
}

/** Record a subscription-served call in the admin cost view (creditsDeducted
 *  0 — the spend is the owner's subscription, not app money). Fire-and-forget. */
export function logGeminiCliUsage(userId: string, action: string, model: string, inputTokens: number, outputTokens: number): void {
  prisma.tokenUsageLog
    .create({ data: { userId, action, model, backend: "gemini-cli", inputTokens, outputTokens, creditsDeducted: 0 } })
    .catch((err) => console.warn("[GeminiCLI] usage log failed:", err instanceof Error ? err.message : err));
}

/** agy's --output-format json envelope (documented fields; be lenient). */
interface AgyEnvelope {
  status?: string;
  response?: string;
  usage?: { input_tokens?: number; output_tokens?: number; thinking_tokens?: number; total_tokens?: number };
  error?: { message?: string } | string;
}

/** agy prints exactly one JSON envelope on stdout in --output-format json
 *  mode. Scan from the first `{` and tolerate stray leading lines; returns
 *  null when stdout carries no envelope at all (flag errors exit 2 with an
 *  empty stdout). */
function parseAgyEnvelope(stdout: string): AgyEnvelope | null {
  const start = stdout.indexOf("{");
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(stdout.slice(start)) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as AgyEnvelope) : null;
  } catch {
    return null;
  }
}

/** [owner, 2026-11-05] What the stall report may say about an envelope: its status, the reply's length and
 *  whether it named an error — never its text (`gemini-cli-stall.ts`). */
function envelopeFacts(e: AgyEnvelope | null): StallFacts["envelope"] {
  return e ? { status: e.status ?? null, replyChars: (e.response ?? "").trim().length, error: !!e.error } : null;
}

/** First stderr line worth logging, with any OAuth URL dropped: those lines
 *  are a live authorization URL carrying code_challenge and state, and they
 *  crowd out the actual error. */
export function firstMeaningfulLine(stderr: string): string {
  const line = stderr
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.includes("accounts.google.com") && !/^Waiting for authentication/i.test(l));
  return line || "";
}

/** [owner, 2026-11-05] stderr's last `n` lines worth logging, each cut to 160 characters, under the same
 *  OAuth rule as firstMeaningfulLine (the stall report's tail). */
export function stderrTail(stderr: string, n: number): string[] {
  return stderr.split("\n").map((l) => l.trim()).filter((l) => l && firstMeaningfulLine(l) === l).slice(-n).map((l) => l.slice(0, 160));
}

/** agy's reason for a failed read-only run (`agy models`, `/usage`): its LAST
 *  line that is neither progress ("Fetching available models...", the whole
 *  reason Settings › „KI“'s check showed on 2026-11-03) nor a live OAuth URL. */
export function lastReasonLine(text: string): string {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/(\.\.\.|…)$/.test(l) && firstMeaningfulLine(l) === l);
  return lines[lines.length - 1] ?? "";
}

/** Errors that mean "agy rejected the MODEL/EFFORT SELECTION" — fragments
 *  taken verbatim from the 1.1.8 error paths. Anything else (auth, quota,
 *  network) must NOT trigger the alternate-form retry below. */
export const MODEL_SELECTION_REJECTED =
  /is not recognized as a known model|invalid model selection|requires --effort|has no .+ effort \(available|conflicts with --effort|--effort is not supported|invalid --effort|Available models:/i;

/** The subset of those that mean "this MODEL has no such reasoning level" —
 *  the model id itself is fine, the pinned GEMINI_CLI_EFFORT is what agy
 *  refuses (the catalogue carries e.g. `gpt-oss-120b-medium` with no high tier,
 *  and models that reject `--effort` outright). Retrying the other SPELLING
 *  would fail identically, so this is the one case that earns a third attempt
 *  with no --effort at all: a model that cannot think at "high" should still
 *  run on the subscription rather than send the step to the paid API.
 *  Deliberately NOT including `requires --effort`, which says the opposite. */
export const EFFORT_UNSUPPORTED = /has no .+ effort \(available|conflicts with --effort|--effort is not supported|invalid --effort/i;

/** Message cap. The default is short on purpose — this cap is what keeps
 *  300-character OAuth URLs out of the app log. A model-selection rejection is
 *  the one exception: agy answers it with the FULL catalogue ("\nAvailable
 *  models: …"), which is precisely the answer to the open question in
 *  geminiCliModelSpec, and 300 chars would cut it off before the first id. */
function capAgyMessage(msg: string): string {
  return MODEL_SELECTION_REJECTED.test(msg) ? msg.slice(0, 2000) : msg.slice(0, 300);
}

/** How a model selection is spelled on the command line — see the open
 *  question in geminiCliModelSpec:
 *    split → --model gemini-3.6-flash --effort high   (base-centric catalogue)
 *    fused → --model gemini-3.6-flash-high            (effort-suffixed ids)
 *    bare  → --model gpt-oss-120b                     (last resort, no effort)
 *  "split" goes first: agy resolves a (base, effort) pair to the suffixed id
 *  itself, so it is the form that can work under either catalogue shape.
 *  "bare" is never tried speculatively — only after agy has said this model has
 *  no such reasoning level (EFFORT_UNSUPPORTED). */
export type AgyModelArgForm = "split" | "fused" | "bare";

function modelArgs(form: AgyModelArgForm, spec: GeminiCliModelSpec): string[] {
  if (form === "bare" || !spec.effort) return ["--model", spec.base];
  return form === "split"
    ? ["--model", spec.base, "--effort", spec.effort]
    : ["--model", `${spec.base}-${spec.effort}`];
}

/**
 * [owner, 2026-11-06] How long agy may keep running after it printed a COMPLETE envelope before the call settles
 * from it and agy is killed. Since 1.1.27 `-p` waits for its session shutdown after printing (conversation history,
 * background tasks) — history no call reads: every prod HOME is a throwaway mkdtemp. Normally that takes seconds
 * (499 served calls: time = output tokens / ~150 tok/s + 0–10 s); on 2026-11-05 five calls (1 builder, 4 of 10
 * verifiers) printed a finished SUCCESS answer at 181–347 s and then sat idle — no child, empty stderr — until the
 * 1,230-s backstop threw the answer away (`gemini-cli-stall.ts`'s lines). Same checks as `close`; the argv is unchanged.
 */
export const AGY_LINGER_MS = 30_000;

/** One spawn of `agy -p`. Always rejects with a GeminiCliGenerationError so
 *  gemini-retry.ts reliably gets its API fallback, never a raw system error (an
 *  argv Node refuses: GeminiCliPromptRefusedError).
 *  `timeoutMin` sets agy's --print-timeout and the backstop together; only the
 *  team engine passes it (its task deadline), everyone else gets the 30-min
 *  default, and with it the argv this spawn has always had. `lingerMs`: see
 *  AGY_LINGER_MS (suites pass less). */
export function runAgy(
  form: AgyModelArgForm,
  spec: GeminiCliModelSpec,
  prompt: string,
  home: string,
  workDir: string,
  timeoutMin: number = GEMINI_CLI_GENERATION_TIMEOUT_MIN,
  lingerMs: number = AGY_LINGER_MS,
): Promise<GeminiCliResult> {
  // --print-timeout is a Go duration (see GEMINI_CLI_PRINT_TIMEOUT): whole
  // minutes with the unit, so anything but a positive number is the default and
  // a fraction rounds up. The default IS the constants — a call without a
  // deadline spawns exactly the argv it always has — and a deadline keeps the
  // backstop's lead on agy.
  const minutes = Number.isFinite(timeoutMin) && timeoutMin > 0 ? Math.ceil(timeoutMin) : GEMINI_CLI_GENERATION_TIMEOUT_MIN;
  const printTimeout = minutes === GEMINI_CLI_GENERATION_TIMEOUT_MIN ? GEMINI_CLI_PRINT_TIMEOUT : `${minutes}m`;
  const backstopMs = GEMINI_CLI_GENERATION_TIMEOUT_MS + (minutes - GEMINI_CLI_GENERATION_TIMEOUT_MIN) * 60_000;
  return new Promise<GeminiCliResult>((resolve, reject) => {
    // --output-format json (NOT stream-json): stream-json wraps the very same
    // object one level deeper as {"event":"result","result":{…}}, which this
    // parser would not recognise, and it yields no earlier failure signal to
    // pay for that. --log-file: every run otherwise drops a ~10 KB log into
    // $HOME/.gemini/antigravity-cli/log with no rotation and nothing ever
    // reclaiming it — one file per LLM call, on a container tmpfs.
    // The prompt without U+0000: Node refuses an argument holding one (and C
    // could not pass it anyway), and study material carries it — a PDF font
    // whose ToUnicode maps a glyph to <0000> reads „\u0000 Der Mittelwert“.
    const child = spawn(
      "agy",
      [
        "-p", prompt.replace(/\0/g, ""),
        ...modelArgs(form, spec),
        "--output-format", "json",
        "--print-timeout", printTimeout,
        "--log-file", os.devNull,
      ],
      {
        env: cliEnv(home),
        // Always a dedicated, EMPTY directory: cwd becomes the agent's
        // workspace root (`workspaceDirs=[<cwd>]`) and files inside the
        // workspace are readable without any permission prompt. The old
        // `?? os.tmpdir()` made all of /tmp the workspace on every
        // attachment-free call — including the CLI's own OAuth token — with a
        // prompt built from user-supplied study material. Injection bait.
        cwd: workDir,
        // stdin MUST be a pipe, never "ignore". Node's "ignore" hands the
        // child /dev/null, which is a CHARACTER DEVICE, and agy takes that for
        // a terminal it can prompt on: with missing or stale credentials it
        // prints an OAuth URL and blocks a hard-coded 60s ("Waiting for
        // authentication (timeout 60s)...") before failing. That wait is NOT
        // governed by --print-timeout — measured identical ~60.4s at
        // --print-timeout 1s, 5s, 90s and the 5m default. With a pipe, agy
        // sees a non-interactive stdin and fails in ~0.8s with
        // "authentication required. Run 'agy' to log in, then retry."
        // Since every failure here falls back to the metered API, "ignore"
        // put a ~60s stall in front of EVERY call while the upstream auth bug
        // (#479 in the header) is open. ~75x measured difference.
        stdio: ["pipe", "pipe", "pipe"] as const,
      },
    );
    // Close stdin immediately — we never feed the CLI anything, and an fd left
    // open is one more thing that could hold the process.
    child.stdin?.end();
    // [owner, 2026-11-05] agy's exit and last output, for the backstop's stall line.
    const watch = watchAgy(child);

    let stdout = "";
    let stderr = "";
    let settled = false;
    let genTimer: NodeJS.Timeout | null = null;
    let lingerTimer: NodeJS.Timeout | null = null;

    /** Settle exactly once and drop the timers, so neither can fire after the
     *  promise resolved nor keep the event loop alive. */
    const done = () => {
      settled = true;
      if (genTimer) clearTimeout(genTimer);
      if (lingerTimer) clearTimeout(lingerTimer);
    };

    /** Kill AND let go of the pipes. Destroying the streams is the part that
     *  matters: a killed child whose pipes are still attached leaves Node
     *  handles behind, which was measured holding a process open for minutes
     *  after its promise had already rejected. The defensive half is the
     *  grandchild case — if agy ever forks (1.1.8 forked nothing in a 12s
     *  observation, so this is precaution, not a measured fact), an inherited
     *  pipe would do the same. Note SIGKILL reaches the child only, not a
     *  process group: spawn() is not detached. Only ever called on a path that
     *  has already rejected. */
    const hardKill = () => {
      child.kill("SIGKILL");
      child.stdin?.destroy();
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
    };

    // Generation backstop — deliberately generous, see the constants.
    genTimer = setTimeout(() => {
      if (settled) return;
      done();
      // [owner, 2026-11-05] What it found, logged before the kill (gemini-cli-stall.ts); the rejection is unchanged.
      logAgyStall(watch, {
        minutes, envelope: envelopeFacts(parseAgyEnvelope(stdout)), stdoutBytes: Buffer.byteLength(stdout),
        stderrBytes: Buffer.byteLength(stderr), stderrTail: stderrTail(stderr, 3),
      });
      hardKill();
      reject(new GeminiCliGenerationError(`Antigravity CLI timed out after ${minutes} min`));
    }, backstopMs);

    // Decoded as streams: a pipe hands the envelope over in chunks (8 KB on
    // macOS, up to 64 KiB on Linux), and a chunk decoded on its own turns an
    // „ü“ cut at its edge into two U+FFFD that JSON.parse lets through.
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => {
      stdout += d;
      // [owner, 2026-11-06] A complete envelope: agy has AGY_LINGER_MS to exit, then the call settles from it.
      if (settled || lingerTimer || !stdout.trimEnd().endsWith("}") || !parseAgyEnvelope(stdout)) return;
      lingerTimer = setTimeout(() => {
        lingerTimer = null;
        const parsed = parseAgyEnvelope(stdout);
        if (settled || !parsed) return;
        done();
        const e = envelopeFacts(parsed);
        const at = (t: number | null) => (t === null ? "?" : `${Math.round((t - watch.spawnedAt) / 1000)} s`);
        console.warn(`[GeminiCLI] lingered: agy (pid ${watch.pid ?? "?"}) printed its whole envelope (${e?.status ?? "no status"}, ${e?.replyChars ?? 0} chars) by ${at(watch.lastOutputAt)} and was ${watch.exitedAt === null ? "still running" : `gone since ${at(watch.exitedAt)} with its pipes held`} ${Math.round(lingerMs / 1000)} s later — settled from it, agy killed`);
        hardKill();
        settle(parsed, null);
      }, lingerMs);
    });
    child.stderr.on("data", (d: string) => { stderr += d; });

    child.on("error", (err) => {
      if (settled) return;
      done();
      reject(new GeminiCliGenerationError(`Antigravity CLI could not be started: ${err.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      done();
      settle(parseAgyEnvelope(stdout), code);
    });

    /** The verdict on agy's output (`close`, or the linger with code null). Parse
     *  stdout FIRST, whatever the exit code. agy writes the JSON envelope to
     *  stdout and every diagnostic to stderr, and it still emits a complete
     *  envelope when it fails: an unauthenticated run exits 1 with stdout
     *  {"status":"ERROR",…,"error":"authentication failed or timed out",…} while
     *  stderr holds only the OAuth URL and banner. Keying the message off stderr
     *  (as this once did) produced "Antigravity CLI exited 1: Authentication
     *  required. Please visit the URL to log in: https://accounts.google.com/o/oauth2/auth?…"
     *  — 300 characters of live OAuth URL, complete with code_challenge and
     *  state, in the app log, and the actual reason never appeared. */
    function settle(parsed: AgyEnvelope | null, code: number | null): void {
      if (parsed) {
        const errMsg = typeof parsed.error === "string" ? parsed.error : parsed.error?.message;
        if (errMsg) {
          // The envelope error is generic ("authentication failed or timed
          // out") while the actionable reason sits on stderr — surface both,
          // or every container-auth iteration needs another blind deploy.
          const hint = firstMeaningfulLine(stderr);
          reject(new GeminiCliGenerationError(
            `Antigravity CLI error: ${capAgyMessage(errMsg)}${hint && !errMsg.includes(hint) ? ` — stderr: ${hint.slice(0, 200)}` : ""}`,
          ));
          return;
        }
        if (parsed.status && !/^(success|completed|ok)$/i.test(parsed.status)) {
          reject(new GeminiCliGenerationError(`Antigravity CLI run ended with status "${parsed.status}"`));
          return;
        }
        const text = (parsed.response || "").trim();
        if (!text) {
          // Measured shape of a soft-denied tool call: status SUCCESS, empty
          // response, reason ONLY on stderr ("a tool required the read_file
          // permission …"). Ship the reason with the error.
          const hint = firstMeaningfulLine(stderr);
          reject(new GeminiCliGenerationError(`Antigravity CLI returned an empty response${hint ? ` — stderr: ${hint.slice(0, 200)}` : ""}`));
          return;
        }
        resolve({ text, inputTokens: parsed.usage?.input_tokens ?? 0, outputTokens: parsed.usage?.output_tokens ?? 0 });
        return;
      }

      // No envelope. That is the shape of a flag/usage error — agy exits 2
      // with an EMPTY stdout and the reason plus the full usage block on
      // stderr — so stderr is all we have left.
      reject(
        new GeminiCliGenerationError(
          code === 0
            ? `Antigravity CLI produced unparseable output: ${stdout.slice(0, 200)}`
            : `Antigravity CLI exited ${code}: ${capAgyMessage(firstMeaningfulLine(stderr) || stdout.slice(0, 200) || "no output")}`,
        ),
      );
    }
  }).catch((err: unknown) => {
    if (err instanceof GeminiCliGenerationError) throw err;
    // Anything else is `spawn` throwing synchronously, before any process exists
    // (only ENOENT, EACCES and the fd/process limits arrive as "error"). An argv
    // it will not take — E2BIG, an invalid argument — is the same on every login:
    // a refusal, never a login's failure.
    const code = (err as NodeJS.ErrnoException | null)?.code ?? "";
    const msg = `Antigravity CLI could not be started: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`;
    throw code === "E2BIG" || code.startsWith("ERR_INVALID_ARG") ? new GeminiCliPromptRefusedError(`prompt not CLI-servable — ${msg}`) : new GeminiCliGenerationError(msg);
  });
}

/** Ship one generation to the owner's Mac relay (scripts/gemini-abo-relay.ts)
 *  — the machine whose keychain login agy can actually use, reached through a
 *  stable HTTPS tunnel. Any failure (Mac asleep, tunnel down, wrong secret,
 *  relay timeout) throws GeminiCliGenerationError, which dispatch turns into
 *  the API fallback: an offline Mac costs money, never availability. */
export async function geminiCliRelayGenerate(model: string, payload: GeminiCliPayload): Promise<GeminiCliResult> {
  const url = process.env.GEMINI_CLI_RELAY_URL!.trim().replace(/\/+$/, "") + "/generate";
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), GEMINI_CLI_GENERATION_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GEMINI_CLI_RELAY_SECRET!.trim()}` },
      body: JSON.stringify({ model, payload }),
      signal: abort.signal,
    });
    const body = await res.text();
    if (!res.ok) {
      // The relay forwards agy's real error text — surface it, capped.
      throw new GeminiCliGenerationError(`relay ${res.status}: ${body.slice(0, 300)}`);
    }
    const parsed = JSON.parse(body) as Partial<GeminiCliResult>;
    if (typeof parsed.text !== "string" || !parsed.text.trim()) {
      throw new GeminiCliGenerationError("relay returned an empty response");
    }
    return {
      text: parsed.text,
      inputTokens: parsed.inputTokens ?? 0,
      outputTokens: parsed.outputTokens ?? 0,
      // The relay resolves floating aliases itself — its answer is the truth
      // about what ran. An older relay omits the field; callers then name the
      // requested selection.
      servedModel: typeof parsed.servedModel === "string" ? parsed.servedModel : undefined,
    };
  } catch (err) {
    if (err instanceof GeminiCliGenerationError) throw err;
    const msg = err instanceof Error ? (err.name === "AbortError" ? `timed out after ${GEMINI_CLI_GENERATION_TIMEOUT_MIN} min` : err.message) : String(err);
    throw new GeminiCliGenerationError(`relay unreachable: ${msg.slice(0, 200)}`);
  } finally {
    clearTimeout(timer);
  }
}
