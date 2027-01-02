// Why a call on the ChatGPT subscription failed: Codex's own texts turned into the ones the team queue already reads
// (src/lib/concepts/concept-team-policy.ts › classifyFailure). Pure. Suite: codex.

/** "quota": wait for the reset. "auth": sign in again. "plan": this account cannot use Codex. "model": not on this plan.
 *  "request": the request itself can never be served. "timeout"/"other": worth another try. */
export type CodexFailureKind = "quota" | "auth" | "plan" | "model" | "request" | "timeout" | "other";

/** A failed call on the ChatGPT subscription. Never falls back to a paid API: the run stops and nothing is billed. */
export class CodexGenerationError extends Error {
  constructor(public readonly kind: CodexFailureKind, message: string) {
    super(message);
    this.name = "CodexGenerationError";
  }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY = 24 * 60 * 60_000;

/** When the limit ends, in ms from now: „try again at 2:06 PM“ (within a day) or „… at Jan 5th, 2027 11:23 PM“. Codex
 *  prints its process's local time, and src/lib/llm/codex-process.ts runs it in UTC. Null when it names none. */
export function codexResetInMs(text: string, nowMs: number): number | null {
  const m = /try again at (?:([A-Z][a-z]{2})[a-z]* (\d{1,2})(?:st|nd|rd|th)?,? (\d{4}),? )?(\d{1,2}):(\d{2})\s*([AP])M/.exec(text);
  if (!m) return null;
  const hour = (Number(m[4]) % 12) + (m[6] === "P" ? 12 : 0), minute = Number(m[5]);
  if (m[1]) {
    const month = MONTHS.indexOf(m[1].toLowerCase());
    return month < 0 ? null : Math.max(0, Date.UTC(Number(m[3]), month, Number(m[2]), hour, minute) - nowMs);
  }
  const now = new Date(nowMs);
  const at = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute);
  // A minute just past is now; anything earlier today means tomorrow.
  return at >= nowMs ? at - nowMs : nowMs - at < 2 * 60_000 ? 0 : at + DAY - nowMs;
}

/** A duration as `src/lib/llm/gemini-cli-quota-text.ts › resetInMs` reads it back. */
function duration(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return `${Math.floor(minutes / 1440)}d${Math.floor((minutes % 1440) / 60)}h${minutes % 60}m`;
}

/** What OpenAI answered, out of Codex's line: the message of an error object it passed through, one line, cut. */
function plain(raw: string): string {
  let text = raw.trim();
  const json = text.indexOf("{");
  if (json >= 0) {
    try {
      const inner = (JSON.parse(text.slice(json)) as { error?: { message?: unknown } }).error?.message;
      if (typeof inner === "string") text = inner;
    } catch { /* not an error object: the line as it is */ }
  }
  return text.replace(/\s+/g, " ").slice(0, 300);
}

/** Codex's failure text as an error whose message the queue classes: a limit waits until the reset it names, a sign-in
 *  or a plan that cannot serve waits for the owner, a request that can never work fails at once, all else is retried. */
export function codexFailure(raw: string, nowMs: number = Date.now()): CodexGenerationError {
  const text = plain(raw) || "no reason given";
  if (/usage limit|usage_limit|quota|rate limit|too many requests|\b429\b/i.test(text)) {
    const seconds = /resets_in_seconds\W+(\d+)/.exec(raw)?.[1];
    const reset = codexResetInMs(text, nowMs) ?? (seconds ? Number(seconds) * 1000 : null);
    return new CodexGenerationError("quota", `ChatGPT quota used up${reset === null ? "" : ` — resets in ${duration(reset)}`} (${text})`);
  }
  if (/use codex with your chatgpt plan|not included in your plan|usage_not_included/i.test(text)) {
    return new CodexGenerationError("plan", `subscription provider not available: this ChatGPT plan does not include Codex (${text})`);
  }
  if (/\b401\b|unauthorized|not logged in|\blog(?:ged)? ?(?:in|out)\b|\bsign(?:ed)? ?(?:in|out)\b|refresh token|token has been invalidated/i.test(text)) {
    return new CodexGenerationError("auth", `ChatGPT authentication failed (${text})`);
  }
  if (/model\b.*\b(?:not supported|does not exist|not available|not found)|model_not_found/i.test(text)) return new CodexGenerationError("model", `Codex: ${text}`);
  if (/context window|context_length|too large|invalid_image|image data/i.test(text)) return new CodexGenerationError("request", `Codex: not CLI-servable (${text})`);
  return new CodexGenerationError("other", `Codex: ${text}`);
}
