// The team engine's scripted stand-in model (D68): role replies from a JSON fixture or an inline map
// keyed `<role>:<case>` — suites, the walkthrough, and a dev server with CONCEPT_TEAM_FAKE_FILE set.
import fs from "node:fs";
import path from "node:path";
import { ROLE_STATIC, TEAM_ROLES, type TeamRole } from "@/lib/concepts/concept-team-contract";
import type { ServedCall, TeamCall, TeamGenerate, TeamReply } from "@/lib/concepts/concept-team-types";
import { isGeminiCliModel } from "@/lib/llm/gemini-cli-models";
import { isCodexModel } from "@/lib/llm/codex-models";
import { isMuseModel } from "@/lib/llm/muse-models";

/**
 * A `TeamGenerate` that never calls a model. The role of a call is read off its meter label
 * (`ROLE_STATIC[role].meterLabel`, one per role), and its reply is picked from the script by
 * case, most specific first:
 *
 *   `<role>:#<n>`       the n-th call of that role (1-based) since this generator was built
 *   `<role>:~<needle>`  any call whose system instruction or a text part contains <needle>
 *                       (the first such entry in script order)
 *   `<role>:<case>`     the case chosen for the role in `opts.cases` (good, truncated, …)
 *   `<role>:default`    every other call of the role
 *   `<role>:good`       … when the script has no default
 *
 * A picked reply may carry templates that read the request's DATA — its user text parts, never
 * the system instruction (`resolveTemplates`) — since many call-local keys (C1…, Q1…, N1…) are
 * shuffled or row-ordered per call: `{{FIELD@needle}}` is the value of FIELD on the needle's line
 * or in the record that holds it, `{{^@needle}}` the key leading the needle's line, `{{N:NAME}}`
 * the number of NAME blocks the reply keeps. A reply block whose template finds nothing is
 * dropped; one outside every block throws like a missing fixture. A reply without `{{` is served
 * byte for byte.
 *
 * A reply that starts with `!throw` raises instead of answering, so a script can stand in for a
 * failing provider: `!throw Resource has been exhausted (429)` throws an Error with that
 * message, `!throw:InsufficientCreditsError Insufficient credits` one with that name too — the
 * queue classifies it exactly like the real dispatcher's error (concept-team-policy.ts ›
 * classifyFailure). A call with no matching entry throws as well (a transient failure: the task
 * retries, then fails), naming the role and the call number, so a missing fixture is loud — with one
 * exception: a script that names no `goal_reader` case at all answers its goal reader „the slides
 * state none“ (`NO_GOALS_REPLY`, key `GOALS_NONE_KEY`), since that role (2026-10-15) joined after the
 * scripts were written and an upload without lecturer goals runs exactly as before it.
 *
 * Every call awaits `throwIfCancelled` first, as the real dispatcher does at its session gate,
 * so a stop or a fenced drainer ends a scripted call the same way. `calls` records what the
 * queue asked for (model, login, timeout) for the suites to assert on.
 */

/** The goal reader's answer for a script without any `goal_reader` case: no objective, no question. */
export const NO_GOALS_REPLY = ["===SUMMARY_START===", "OBJECTIVES: 0", "QUESTIONS: 0", "===SUMMARY_END==="].join("\n");
/** The key such a call records (`ScriptedCall.key`): built in, never in a script. */
export const GOALS_NONE_KEY = "goal_reader:(none)";

/** One call as the fake saw it. */
export interface ScriptedCall {
  /** 1-based count of this role's calls. */
  n: number;
  role: TeamRole;
  /** The script key that answered, or null when none did. */
  key: string | null;
  model: string;
  stepLabel: string;
  loginId: string | null;
  avoidLoginId: string | null;
  timeoutMin: number;
  userId: string;
  /** Reply blocks dropped because a template in them found nothing (set only when > 0). */
  dropped?: number;
}

export type ScriptedGenerate = TeamGenerate & { calls: ScriptedCall[] };

export interface ScriptedOptions {
  /** The named case each role answers with when no `#n` / `~needle` entry matches. */
  cases?: Partial<Record<TeamRole, string>>;
  /** What served a call; default: the requested model on its provider, the lane's login. */
  served?: (call: TeamCall) => ServedCall | null;
  /** Told of every call as it is recorded (the env fake's process-wide log). */
  onCall?: (call: ScriptedCall) => void;
}

/** meter label → role; every role meters under its own label (the contract suite pins it). */
const ROLE_BY_LABEL = new Map<string, TeamRole>(TEAM_ROLES.map((r) => [ROLE_STATIC[r].meterLabel, r]));

/** The provider a model id dispatches to, as the dispatcher's onServed would report it. */
function providerOf(model: string): ServedCall["provider"] {
  if (isGeminiCliModel(model)) return "abo";
  if (isCodexModel(model)) return "codex";
  if (isMuseModel(model)) return "muse";
  return "api";
}

/** Everything a `~needle` case may match: the system instruction and every text part. */
function requestText(call: TeamCall): string {
  const parts = call.request.contents.flatMap((c) => c.parts).map((p) => ("text" in p ? p.text : ""));
  return [call.request.config.systemInstruction, ...parts].join("\n");
}

/** What a template may read: the request's user text parts — the data, never the system instruction. */
function dataTextOf(call: TeamCall): string {
  return call.request.contents.flatMap((c) => c.parts).map((p) => ("text" in p ? p.text : "")).join("\n");
}

/* ── templates ────────────────────────────────────────────────────────────────────────── */

/** `{{FIELD@needle}}` (FIELD a key such as KEY, or `^`) and `{{N:NAME}}`. */
const TEMPLATE_RE = /\{\{(\^|[A-Z][A-Z0-9_]*)@([^\n]+?)\}\}|\{\{N:([A-Z][A-Z0-9_]*)\}\}/g;
const BLOCK_START_RE = /===([A-Z][A-Z0-9_]*)_START===/g;
/** A line's leading key: `F3: …` → F3; also a list line's, `- K1 sibling_value: …` → K1, `- E2 [F4] core: …` → E2,
 *  `- [F3 · S. 6] …` → F3. */
const LEADING_KEY_RE = /^(?:- )?\[?([A-Z][A-Z0-9_]*)(?::|\s|\])/;
/** `scope >> needle`: the needle's first occurrence inside the record that holds the scope's first. */
const SCOPE_SEP = " >> ";
/** Stands for a template that found nothing until its block is dropped (never in a request or reply). */
const UNRESOLVED = "\u0000";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The `===X_START===…===X_END===` spans of a text, start and end offsets (end past `===X_END===`). */
function blockSpans(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  for (const m of text.matchAll(BLOCK_START_RE)) {
    const close = `===${m[1]}_END===`;
    const at = text.indexOf(close, m.index + m[0].length);
    if (at >= 0) spans.push({ start: m.index, end: at + close.length });
  }
  return spans;
}

/** The start of the line holding offset `at`, and the end of that line. */
function lineAt(text: string, at: number): { start: number; end: number } {
  const start = text.lastIndexOf("\n", at - 1) + 1;
  const nl = text.indexOf("\n", at);
  return { start, end: nl < 0 ? text.length : nl };
}

/**
 * The record of the request's data that holds offset `at`, as start and end offsets: the innermost
 * `===X_START===…===X_END===` block around it; outside every block its blank-line paragraph within the
 * `<<<X>>>` section it lies in (that line to the next line starting `<<<`) — a whole CLAIM section among
 * page texts, one node's paragraph inside a NEW section — or within the whole text outside every section.
 */
function recordAt(data: string, at: number, spans: readonly { start: number; end: number }[]): { start: number; end: number } {
  let best: { start: number; end: number } | null = null;
  for (const s of spans) {
    if (s.start <= at && at < s.end && (!best || s.end - s.start < best.end - best.start)) best = s;
  }
  if (best) return best;
  const line = lineAt(data, at);
  // The section: from the last line starting `<<<` up to this one, to the next such line.
  let lo = 0;
  for (const m of data.slice(0, line.end).matchAll(/(?:^|\n)<<</g)) lo = m.index + (m[0].length - 3);
  const next = data.slice(line.end).search(/\n<<</);
  const hi = next < 0 ? data.length : line.end + next;
  // The paragraph inside it: from the last blank line before this line, to the next blank line.
  let start = lo;
  for (const m of data.slice(lo, line.start).matchAll(/\n[ \t]*\n/g)) start = lo + m.index + m[0].length;
  const blank = data.slice(line.end, hi).search(/\n[ \t]*\n/);
  return { start, end: blank < 0 ? hi : line.end + blank };
}

/** Where a template's needle stands in the data (NFC), or -1: its first occurrence; for `scope >> needle`
 *  the needle's first occurrence inside the record that holds the scope's first occurrence. */
function locate(data: string, rawNeedle: string, spans: readonly { start: number; end: number }[]): number {
  const parts = rawNeedle.normalize("NFC").split(SCOPE_SEP);
  if (parts.length === 1) return data.indexOf(parts[0]);
  if (parts.length !== 2 || !parts[0] || !parts[1]) return -1;
  const scope = data.indexOf(parts[0]);
  if (scope < 0) return -1;
  const rec = recordAt(data, scope, spans);
  const at = data.indexOf(parts[1], rec.start);
  return at >= 0 && at + parts[1].length <= rec.end ? at : -1;
}

/** The value of `field` in a record: the first token after the first `FIELD:` at a line start or after `| `. */
function fieldValue(record: string, field: string): string | null {
  const m = new RegExp(`(?:^|\\| )${escapeRe(field)}:[ \\t]*([^\\s|]+)`, "m").exec(record);
  return m ? m[1] : null;
}

/**
 * Fill a fixture reply's templates from a request's data (book D68; the walkthrough's fixtures, whose
 * call-local keys differ per call):
 *
 *   `{{FIELD@needle}}`  the value (first token, up to whitespace or `|`) of the first `FIELD: …` (at a
 *                       line start or after `| `) on the line of the needle's first occurrence, else in
 *                       the record holding it — the enclosing `===X_START===…===X_END===` block, else its
 *                       blank-line paragraph within the `<<<X>>>` section up to the next `<<<` line (a
 *                       section without blank lines is one record) — NFC, case-sensitive
 *   `{{^@needle}}`      the key leading the needle's line (`F3: …` → F3; a list line's, `- K1 kind: …` → K1,
 *                       `- [F3 · S. 6] …` → F3)
 *   `{{N:NAME}}`        the number of `===NAME_START===` blocks the reply keeps, filled last
 *
 * A needle `scope >> needle` is the needle's first occurrence inside the record that holds the scope's
 * first occurrence — for a line several records repeat (a candidate every TARGET lists) or a field
 * that comes before the record's distinctive line.
 *
 * A reply block (`===X_START===…===X_END===`) holding a template that found nothing is dropped
 * (`dropped`); such a template outside every block is listed in `missing` (its needle, or
 * `FIELD@needle` when the needle's record has no such field) — the caller fails the call. A reply
 * without `{{` comes back byte-identical.
 */
export function resolveTemplates(reply: string, dataText: string): { text: string; dropped: number; missing: string[] } {
  if (!reply.includes("{{")) return { text: reply, dropped: 0, missing: [] };
  const data = dataText.normalize("NFC");
  const spans = blockSpans(data);
  const failed: string[] = [];
  const filled = reply.replace(TEMPLATE_RE, (whole, field: string | undefined, rawNeedle: string | undefined) => {
    if (field === undefined || rawNeedle === undefined) return whole;
    const at = locate(data, rawNeedle, spans);
    let value: string | null = null;
    if (at >= 0) {
      if (field === "^") {
        const line = lineAt(data, at);
        value = LEADING_KEY_RE.exec(data.slice(line.start, line.end))?.[1] ?? null;
      } else {
        // The needle's own line first (`KEY: U2 | NAME: …`, `NODE: C3 | NAME: …`), else its record.
        const line = lineAt(data, at);
        const rec = recordAt(data, at, spans);
        value = fieldValue(data.slice(line.start, line.end), field) ?? fieldValue(data.slice(rec.start, rec.end), field);
      }
    }
    if (value !== null) return value;
    failed.push(at < 0 ? rawNeedle : `${field}@${rawNeedle}`);
    return `${UNRESOLVED}${failed.length - 1}${UNRESOLVED}`;
  });
  let dropped = 0;
  let text = filled;
  if (failed.length) {
    let out = "";
    let from = 0;
    for (const s of blockSpans(filled)) {
      if (!filled.slice(s.start, s.end).includes(UNRESOLVED)) continue;
      out += filled.slice(from, s.start);
      from = filled[s.end] === "\n" ? s.end + 1 : s.end;
      dropped++;
    }
    text = out + filled.slice(from);
  }
  const missing: string[] = [];
  text = text.replace(new RegExp(`${UNRESOLVED}(\\d+)${UNRESOLVED}`, "g"), (_, i: string) => {
    const needle = failed[Number(i)];
    if (!missing.includes(needle)) missing.push(needle);
    return needle;
  });
  text = text.replace(/\{\{N:([A-Z][A-Z0-9_]*)\}\}/g, (_, name: string) => String(text.split(`===${name}_START===`).length - 1));
  return { text, dropped, missing };
}

/** Load a script: a fixture file's path (JSON object of strings) or an inline map. */
function loadScript(source: string | Record<string, string>): Map<string, string> {
  const raw: unknown = typeof source === "string"
    ? JSON.parse(fs.readFileSync(path.resolve(source), "utf8"))
    : source;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("scripted fake: the script must be a JSON object of role replies");
  const script = new Map<string, string>();
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const role = key.slice(0, key.indexOf(":"));
    if (!key.includes(":") || !(TEAM_ROLES as readonly string[]).includes(role)) {
      throw new Error(`scripted fake: "${key}" is not "<role>:<case>" with a team role`);
    }
    if (typeof value !== "string") throw new Error(`scripted fake: the reply of "${key}" is not a string`);
    script.set(key, value);
  }
  return script;
}

/** The script key answering the n-th call of `role`, or null. */
function pickKey(script: Map<string, string>, role: TeamRole, n: number, text: () => string, chosen: string | undefined): string | null {
  const exact = `${role}:#${n}`;
  if (script.has(exact)) return exact;
  const prefix = `${role}:~`;
  for (const key of script.keys()) {
    if (key.startsWith(prefix) && text().includes(key.slice(prefix.length))) return key;
  }
  for (const name of [chosen, "default", "good"]) {
    if (name && script.has(`${role}:${name}`)) return `${role}:${name}`;
  }
  return null;
}

/** A reply directive: `!throw[:Name] message` raises instead of answering. */
function replyOrThrow(reply: string): string {
  const m = /^!throw(?::([A-Za-z]\w*))?(?:\s+([\s\S]*))?$/.exec(reply);
  if (!m) return reply;
  const err = new Error(m[2]?.trim() || "scripted failure");
  if (m[1]) err.name = m[1];
  throw err;
}

/**
 * A stand-in `TeamGenerate` from a fixture path or an inline map (suites before P16 pass
 * inline maps). The script is read once, when the generator is built.
 */
export function scriptedGenerate(source: string | Record<string, string>, opts: ScriptedOptions = {}): ScriptedGenerate {
  const script = loadScript(source);
  const counts = new Map<TeamRole, number>();
  const calls: ScriptedCall[] = [];
  const generate = async (call: TeamCall): Promise<TeamReply> => {
    const role = ROLE_BY_LABEL.get(call.stepLabel);
    if (!role) throw new Error(`scripted fake: no team role meters as "${call.stepLabel}"`);
    const n = (counts.get(role) ?? 0) + 1;
    counts.set(role, n);
    let text: string | null = null;
    const silentGoals = role === "goal_reader" && ![...script.keys()].some((k) => k.startsWith("goal_reader:"));
    const key = silentGoals ? GOALS_NONE_KEY : pickKey(script, role, n, () => (text ??= requestText(call)), opts.cases?.[role]);
    const record: ScriptedCall = {
      n, role, key, model: call.model, stepLabel: call.stepLabel, loginId: call.loginId,
      avoidLoginId: call.avoidLoginId, timeoutMin: call.timeoutMin, userId: call.userId,
    };
    calls.push(record);
    opts.onCall?.(record);
    await call.throwIfCancelled();
    if (!key) throw new Error(`scripted fake: no reply for ${role} call #${n}`);
    const filled = silentGoals ? { text: NO_GOALS_REPLY, dropped: 0, missing: [] } : resolveTemplates(replyOrThrow(script.get(key)!), dataTextOf(call));
    if (filled.missing.length) throw new Error(`scripted fake: ${role} call ${n} (${key}): "${filled.missing[0]}" not in the request`);
    if (filled.dropped > 0) record.dropped = filled.dropped;
    const reply = filled.text;
    const served = opts.served
      ? opts.served(call)
      : {
        step: call.stepLabel, requested: call.model, served: call.model, provider: providerOf(call.model),
        ...(call.loginId ? { login: call.loginId } : {}),
        inputTokens: Math.ceil(requestText(call).length / 4), outputTokens: Math.ceil(reply.length / 4),
      };
    return { text: reply, served };
  };
  return Object.assign(generate, { calls });
}

/**
 * The fake a dev server runs on instead of the Abo: only when `CONCEPT_TEAM_FAKE_FILE` names a
 * fixture AND the process is not production — a production server always calls the model. Read
 * per slice, so an edited fixture takes effect on the next drain.
 */
export function fakeGenerateFromEnv(): ScriptedGenerate | null {
  const file = (process.env.CONCEPT_TEAM_FAKE_FILE ?? "").trim();
  if (!file || process.env.NODE_ENV === "production") return null;
  return scriptedGenerate(file, { onCall: logEnvFakeCall });
}

/** How many env-fake calls this process keeps in `envFakeCalls`. */
export const ENV_FAKE_LOG_MAX = 5_000;

/**
 * Every call an env fake of this process answered (`fakeGenerateFromEnv`: one generator per drain
 * slice, so `n` restarts per slice), oldest first, the last ENV_FAKE_LOG_MAX — which fixture key
 * answered each, for the walkthrough's report (`scripts/concept-team-walkthrough.ts`).
 */
export const envFakeCalls: ScriptedCall[] = [];

function logEnvFakeCall(call: ScriptedCall): void {
  envFakeCalls.push(call);
  if (envFakeCalls.length > ENV_FAKE_LOG_MAX) envFakeCalls.splice(0, envFakeCalls.length - ENV_FAKE_LOG_MAX);
}
