// Gemini-Abo quota per login for the sidebar meter and its details (aboQuotaView): what Google
// still grants each login as `agy -p "/usage"` prints it, the Konzept-Lernen calls each served, its bench, whether the
// asking account dispatches on it. Route: api/admin/abo-quota. The meter's one share per window over those logins:
// gemini-cli-quota-total.ts. Suite: test:cliquota.
import { prisma } from "@/lib/db";
import { aiChoiceOf } from "./ai-source";
import { codexQuotaLogin } from "./codex-quota";
import { geminiCliBuiltinSource } from "./gemini-cli-agent";
import { runAgyRead } from "./gemini-cli-catalogue";
import { loginUntestable, underLoginGate } from "./gemini-cli-check";
import { BUILTIN_LOGIN_ID, builtinCliLogin, geminiCliLoginBenchedUntil, geminiCliLoginPool, type GeminiCliLogin } from "./gemini-cli-logins";
import { loadGeminiCliLogin } from "./gemini-cli-logins-store";
import { geminiCliLoginsView } from "./gemini-cli-logins-view";
import { lastReasonLine } from "./gemini-cli-process";

// §1 Types and constants

/** One line of Google's quota for a login: a model (or the group of models sharing a limit) and what is left of it. */
export interface AboQuotaModel {
  /** agy's own name for it, as printed ("" when it named none): a model, or agy 1.5's group („Gemini Models“). */
  label: string;
  /** Its model id when agy names one (`gemini-4-argon`), else its bucket's (`gemini-5h`) — a display name may not say "Gemini". */
  id: string | null;
  /** The window this share refills in, as agy names it ("5h", "Weekly"); a model can have one line per window. */
  window: string | null;
  /** The share still free, 0–1; null when agy named only a refill time. */
  remaining: number | null;
  /** When it is full again (ISO); null when agy named no time. */
  resetAt: string | null;
}

/** One `/usage` read: its lines; agy's own text when no line could be read out of it; or why the read failed. */
export interface AboQuotaRead {
  at: string;
  models: AboQuotaModel[];
  raw: string | null;
  error: string | null;
}

export interface AboQuotaLoginView {
  /** The ChatGPT account (codex-quota.ts); absent = a Google one. */
  provider?: "chatgpt";
  /** BUILTIN_LOGIN_ID, or the GeminiCliLogin row id. */
  id: string;
  email: string;
  builtin: boolean;
  /** In a pool now: an enabled row, or the server login neither removed nor superseded. */
  active: boolean;
  /** The asking account dispatches on it (geminiCliLoginPool: its own logins, else the shared ones) — what the
   *  sidebar meter adds up. Never a paused, removed or foreign login. */
  mine: boolean;
  ownerEmail: string | null;
  /** The newest read on this instance — kept while a newer one cannot run. */
  quota: AboQuotaRead | null;
  /** A generation held the login for the whole wait: nothing was read this time. */
  busy: boolean;
  /** Why this machine cannot run agy on the login at all (loginUntestable). */
  untestable: string | null;
  /** This instance's bench end (ISO): a fast failure, or a quota text's named reset. */
  benchedUntil: string | null;
  /** The row's last failure when it is newer than its last success; the server login keeps none. */
  lastError: string | null;
  lastErrorAt: string | null;
  /** Konzept-Lernen calls this login served (ConceptTask.loginEmail): the last 24 hours, the last 7 days. */
  calls: { day: number; week: number };
}

export interface AboQuotaView {
  at: string;
  logins: AboQuotaLoginView[];
  /** Why the logins could not be read at all (geminiCliLoginsView). */
  unavailable?: string;
}

/** Print mode answers `/usage` without an agent turn: no quota spent, no conversation left behind (agy ≥ 1.1.11). */
const USAGE_ARGS = ["-p", "/usage", "--output-format", "json"];
/** How long a read is trusted: the meter is a glance, and every read queues on the login's gate. */
const QUOTA_TTL_MS = 10 * 60_000;
/** A failed read is retried sooner — a renewed token should show without a click. */
const QUOTA_ERROR_TTL_MS = 2 * 60_000;
/** A look must not hang behind a generation: it answers after this wait with the last read, shorter than Settings › „KI“'s check. */
const QUOTA_GATE_WAIT_MS = 8_000;
/** How long a read stays in line once its look gave up: it runs between two calls of the generation holding the login,
 *  for the next look. Without it the meter stood still for as long as a build ran, which is when it is watched. */
const QUOTA_QUEUE_MS = 15 * 60_000;
const RAW_MAX_CHARS = 1_500;
const DAY_MS = 24 * 60 * 60_000;
const UNIT_MS: Record<string, number> = { d: DAY_MS, h: 3_600_000, m: 60_000, s: 1_000 };
/** agy 1.5 writes `1970-01-01T00:00:00Z` as the reset of a share nothing was taken from: no time. */
const NO_RESET_BEFORE = Date.UTC(2001, 0, 1);

/** login id → its newest read on this instance. */
const reads = new Map<string, AboQuotaRead>();
/** login id → the read running or in line: every look that asks meanwhile (two tabs, React's dev double mount, the
 *  meter's next poll) shares its one spawn. */
const inflight = new Map<string, Promise<AboQuotaRead | "busy">>();

// §2 Reading agy's answer

const ESC = String.fromCharCode(27);
const ANSI_RE = new RegExp(`${ESC}\\[[0-9;?]*[A-Za-z]`, "g");
const FRACTION_LEFT = ["remaining_fraction", "remainingFraction", "fraction_remaining"];
const PERCENT_LEFT = ["remaining_percentage", "remainingPercentage", "remaining_percent", "remainingPercent", "percent_remaining"];
const PERCENT_USED = ["used_percentage", "usedPercentage", "used_percent", "usedPercent", "percent_used"];
const RESET_AT = ["reset_time", "resetTime", "resets_at", "resetsAt", "reset_at", "resetAt", "refresh_time", "refreshTime"];
const RESET_IN_S = ["reset_in_seconds", "resetInSeconds"];
const LABELS = ["display_name", "displayName", "label", "model_name", "modelName", "name"];
const MODEL_IDS = ["model_id", "modelId", "model"];
const WINDOWS = ["refresh_window_label", "refreshWindowLabel", "window_label", "windowLabel", "window", "refresh_window", "refreshWindow", "period", "bucket", "window_id", "windowId"];
/** A refill window as a bare token ("5h", "24 h", "7d", "weekly", "Session") — never a reset like "3h12m". */
const WINDOW_RE = /^(?:\d+\s*(?:h|hours?|d|days?)|hourly|daily|weekly|monthly|week|day|session|sitzung|woche|tag)$/i;
/** A map key that names a model: `gemini-3.8-flash`, `claude-sonnet-5-5` (not `models`, not `quota_buckets`). */
const MODEL_KEY_RE = /^[a-z][\w.]*-[\w.-]+$/i;
/** A container of refill windows (`quota_buckets`; agy 1.5's `buckets` under a group of models). */
const BUCKET_KEY_RE = /bucket/i;
const HOUR_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, twelve: 12 };
const QUOTA_CHILD = ["quotaInfo", "quota_info", "quota"];
const TEXTS = ["response", "output", "text", "result"];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const firstOf = (o: Record<string, unknown>, keys: string[]): unknown => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null);

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^\s*\d+(?:[.,]\d+)?\s*%?\s*$/.test(v)) return parseFloat(v.replace(",", "."));
  return null;
}

/** "4d2h3m18s", "3h 12m", "in 45m" → milliseconds; null when it is no such duration. */
function durationMs(text: string): number | null {
  const m = /^(?:in\s+)?((?:\d+\s*[dhms]\s*)+)$/i.exec(text.trim());
  if (!m) return null;
  let ms = 0;
  for (const [, n, unit] of m[1].matchAll(/(\d+)\s*([dhms])/gi)) ms += Number(n) * UNIT_MS[unit.toLowerCase()];
  return ms;
}

/** A refill time as agy may write it: an ISO date, epoch seconds or milliseconds, a duration from now. */
function timeOf(v: unknown, now: number): string | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 1e9) return new Date(v > 1e12 ? v : v * 1000).toISOString();
  if (typeof v !== "string" || !v.trim()) return null;
  const dur = durationMs(v);
  if (dur !== null) return new Date(now + dur).toISOString();
  const t = /\d{4}-\d{2}-\d{2}/.test(v) ? Date.parse(v) : NaN;
  return Number.isNaN(t) || t < NO_RESET_BEFORE ? null : new Date(t).toISOString();
}

/** A refill window written out, as agy 1.5 names its buckets („Weekly Limit Remaining“, „Five Hour Limit Remaining“),
 *  as a window token ("weekly", "5h"); null for anything that names no limit. */
function windowPhrase(text: string): string | null {
  if (!/limit/i.test(text)) return null;
  if (/week/i.test(text)) return "weekly";
  if (/da(?:y|ily)/i.test(text)) return "daily";
  const hours = /(\d+|[a-z]+)[\s-]*hours?/i.exec(text);
  const n = hours ? Number(hours[1]) || HOUR_WORDS[hours[1].toLowerCase()] : 0;
  return n ? `${n}h` : null;
}

function remainingOf(o: Record<string, unknown>): number | null {
  const fraction = num(firstOf(o, FRACTION_LEFT));
  if (fraction !== null) return clamp01(fraction > 1 ? fraction / 100 : fraction);
  const left = num(firstOf(o, PERCENT_LEFT));
  if (left !== null) return clamp01(left / 100);
  const used = num(firstOf(o, PERCENT_USED));
  return used === null ? null : clamp01(1 - used / 100);
}

function resetOf(o: Record<string, unknown>, now: number): string | null {
  const at = timeOf(firstOf(o, RESET_AT), now);
  if (at) return at;
  const seconds = num(firstOf(o, RESET_IN_S));
  return seconds === null ? null : new Date(now + seconds * 1000).toISOString();
}

function textOf(o: Record<string, unknown>, keys: string[]): string | null {
  const v = firstOf(o, keys);
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function windowOf(o: Record<string, unknown>, key: string | null): string | null {
  const v = firstOf(o, WINDOWS);
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" && v > 0) return v % 86_400 === 0 ? `${v / 86_400}d` : `${Math.round(v / 3_600)}h`;
  return key && WINDOW_RE.test(key) ? key : null;
}

/** The model a nested bucket belongs to: the nearest enclosing object that names one. */
interface Owner {
  label: string | null;
  id: string | null;
}

/** Every quota line of a JSON payload, however agy nests it: an object carrying a share or a refill time (itself or
 *  under quotaInfo) — named by its label field, else by the model enclosing it, else by its id or key — with the
 *  window it refills in. A `bucket` (a member of a `*bucket*` container) is a window of what holds it: its own name
 *  is the window's („Weekly Limit Remaining“), so the holder names the line. Strings under `response`/`text` are kept
 *  for the line reader. */
function walk(v: unknown, key: string | null, owner: Owner, now: number, out: AboQuotaModel[], texts: string[], bucket = false): void {
  if (typeof v === "string") {
    if (key && TEXTS.includes(key)) texts.push(v);
    return;
  }
  const holdsBuckets = !!key && BUCKET_KEY_RE.test(key);
  if (Array.isArray(v)) {
    for (const item of v) walk(item, null, owner, now, out, texts, holdsBuckets);
    return;
  }
  if (!isObj(v)) return;
  const info = QUOTA_CHILD.map((k) => v[k]).find(isObj) ?? v;
  const remaining = remainingOf(info);
  const resetAt = resetOf(info, now);
  if (remaining !== null || resetAt !== null) {
    const keyName = key && !/^\d+$/.test(key) && !QUOTA_CHILD.includes(key) && !WINDOW_RE.test(key) ? key : null;
    const id = textOf(v, MODEL_IDS) ?? textOf(info, MODEL_IDS) ?? owner.id ?? textOf(v, ["id"]) ?? keyName;
    const label = (bucket ? owner.label : null) ?? textOf(v, LABELS) ?? textOf(info, LABELS) ?? owner.label ?? id ?? "";
    out.push({ label, id, window: windowOf(info, key) ?? windowOf(v, key), remaining, resetAt });
    return;
  }
  const id = textOf(v, MODEL_IDS) ?? (key && MODEL_KEY_RE.test(key) ? key : null) ?? textOf(v, ["id"]);
  const label = textOf(v, LABELS);
  const named = id || label ? { label: label ?? owner.label ?? id, id: id ?? owner.id } : owner;
  for (const [k, child] of Object.entries(v)) walk(child, k, named, now, out, texts, holdsBuckets);
}

type Column = "label" | "window" | "left" | "used" | "reset";
const columnOf = (head: string): Column =>
  /window|fenster|period|zeitraum|bucket/i.test(head) ? "window"
    : /used|verbraucht/i.test(head) ? "used"
    : /remain|left|frei|übrig/i.test(head) ? "left"
    : /reset|refresh|erneu/i.test(head) ? "reset"
    : "label";

/** Print mode's plain answer: one tab-separated record per line, with or without a header line. A bare percentage
 *  counts as what is LEFT (agy's /usage panel shows the remaining share) unless the header calls it used; without a
 *  header a window token ("5h", "weekly") before the share is the window, after it the reset. agy 1.5 writes the
 *  window out after the group's name („Gemini Models ⇥ Weekly Limit Remaining ⇥ 79% ⇥ <time>“, windowPhrase). */
function readLines(text: string, now: number): AboQuotaModel[] {
  const out: AboQuotaModel[] = [];
  let columns: Column[] | null = null;
  for (const line of text.replace(ANSI_RE, "").split(/\r?\n/)) {
    const cells = line.split(/\t| {2,}/).map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) continue;
    if (!columns && !out.length && cells.every((c) => !/\d/.test(c))) {
      columns = cells.map(columnOf);
      continue;
    }
    let label: string | null = null;
    let window: string | null = null;
    let remaining: number | null = null;
    let resetAt: string | null = null;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const column = columns?.[i];
      if (window === null && (column === "window" || (!columns && remaining === null && WINDOW_RE.test(cell)))) {
        window = cell;
        continue;
      }
      const phrase: string | null = window === null && label !== null && remaining === null ? windowPhrase(cell) : null;
      if (phrase) {
        window = phrase;
        continue;
      }
      const pct =/^(\d{1,3}(?:[.,]\d+)?)\s*%$/.exec(cell);
      const share = pct ? parseFloat(pct[1].replace(",", ".")) / 100 : column === "left" || column === "used" ? num(cell) : null;
      if (share !== null && remaining === null) {
        const left = share > 1 ? share / 100 : share;
        remaining = clamp01(column === "used" ? 1 - left : left);
        continue;
      }
      const time = timeOf(cell, now);
      if (time !== null && resetAt === null) {
        resetAt = time;
        continue;
      }
      if (label === null && /[a-z]/i.test(cell)) label = cell;
    }
    if (label !== null && (remaining !== null || resetAt !== null)) out.push({ label, id: null, window, remaining, resetAt });
  }
  return out;
}

/**
 * Google's quota lines out of `agy -p "/usage"` output: the structured payload of `--output-format json`, or one
 * tab-separated record per line — one line per model and refill window (the session's hours, the week).
 * Measured on agy 1.5.12 (2026-11-26): `command.data.groups[]`, each `{ name: "Gemini Models", buckets: [{ id:
 * "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction, reset_time }, { id:
 * "gemini-5h", …, window: "5h", … }] }` — every model of a group shares ONE weekly and ONE 5-hour limit, a second
 * group holds the Claude and GPT models — and the same as text under `response`. Before that its shape was unknown,
 * so any nesting and every field name the agy 1.4.12 binary carries for it (quota_buckets, refresh_window_label, …)
 * stay accepted. [] = nothing recognised: `raw` then keeps agy's text as it came.
 */
export function parseAgyUsage(stdout: string, now = Date.now()): AboQuotaModel[] {
  const text = stdout.replace(ANSI_RE, "").trim();
  const values: unknown[] = [];
  try {
    values.push(JSON.parse(text));
  } catch {
    for (const line of text.split("\n")) {
      try {
        values.push(JSON.parse(line));
      } catch { /* not a JSON line */ }
    }
  }
  const out: AboQuotaModel[] = [];
  const texts: string[] = [];
  for (const v of values) walk(v, null, { label: null, id: null }, now, out, texts);
  for (const t of [...texts, text]) {
    if (out.length) break;
    out.push(...readLines(t, now));
  }
  // One line per model AND window: a model's session and weekly shares are two lines, a repeat is dropped.
  const seen = new Set<string>();
  return out.filter((m) => {
    const key = `${m.label}\u0000${m.window ?? ""}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

// §3 One login

/** agy's text for the view when nothing in it could be read — never a live OAuth URL. */
function rawOf(stdout: string): string | null {
  const text = stdout
    .replace(ANSI_RE, "")
    .split("\n")
    .filter((l) => !l.includes("accounts.google.com"))
    .join("\n")
    .trim();
  return text ? text.slice(0, RAW_MAX_CHARS) : null;
}

/** One `/usage` read on `login`, in line behind whatever holds the login; "busy" when that took longer than
 *  QUOTA_QUEUE_MS (its slot then spawns nothing). */
async function readQuota(login: GeminiCliLogin): Promise<AboQuotaRead | "busy"> {
  try {
    const out = await underLoginGate(login, (home) => runAgyRead(home, USAGE_ARGS), QUOTA_QUEUE_MS);
    const at = new Date().toISOString();
    if (out === "busy") return "busy";
    if (!out || out.code === null) return { at, models: [], raw: null, error: "agy ließ sich nicht starten oder hing länger als 30 s." };
    const models = parseAgyUsage(out.stdout);
    if (models.length) return { at, models, raw: null, error: null };
    if (out.code !== 0) {
      return { at, models, raw: null, error: lastReasonLine(out.stderr) || lastReasonLine(out.stdout) || `agy endete mit Code ${out.code}.` };
    }
    return { at, models, raw: rawOf(out.stdout), error: null };
  } catch (err) {
    return { at: new Date().toISOString(), models: [], raw: null, error: (err instanceof Error ? err.message : String(err)).slice(0, 240) };
  }
}

/** readQuota, joined by every look that asks while it runs or waits in line. Its read is kept the moment it lands,
 *  whether or not a look still waits for it. */
function readOnce(id: string, login: GeminiCliLogin): Promise<AboQuotaRead | "busy"> {
  let read = inflight.get(id);
  if (!read) {
    read = readQuota(login)
      .then((result) => {
        if (result !== "busy") reads.set(id, result);
        return result;
      })
      .finally(() => inflight.delete(id));
    inflight.set(id, read);
  }
  return read;
}

/** A look's wait for a read: "busy" after QUOTA_GATE_WAIT_MS — the read itself stays in line (QUOTA_QUEUE_MS). */
function lookAt(read: Promise<AboQuotaRead | "busy">): Promise<AboQuotaRead | "busy"> {
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<"busy">((resolve) => { timer = setTimeout(() => resolve("busy"), QUOTA_GATE_WAIT_MS); });
  return Promise.race([read, waited]).finally(() => clearTimeout(timer));
}

// §4 The view

/** The ChatGPT account's calls in that map: they carry no address. */
const CODEX_CALLS = "codex";

/** Konzept-Lernen calls per serving login (lower-cased address) since `since`. */
async function callsSince(since: number): Promise<Map<string, number>> {
  const groups = await prisma.conceptTask.groupBy({
    by: ["loginEmail"],
    where: { loginEmail: { not: null }, finishedAt: { gte: new Date(since) } },
    _count: { _all: true },
  });
  const calls = new Map<string, number>();
  for (const g of groups) {
    const key = (g.loginEmail ?? "").toLowerCase();
    calls.set(key, (calls.get(key) ?? 0) + g._count._all);
  }
  calls.set(CODEX_CALLS, await prisma.conceptTask.count({ where: { provider: "codex", finishedAt: { gte: new Date(since) } } }));
  return calls;
}

/**
 * Every Gemini-Abo login with Google's quota for it — the server login (unless a row stands in for it) and every row,
 * paused ones too. Reads are spawned only for logins whose last read is stale (QUOTA_TTL_MS) or on `refresh`, all
 * logins at once (each on its own gate); a login busy with a generation keeps its last read for this look, and its
 * read lands once the generation's running call ends (readOnce). `userId`: the asking account, whose logins are
 * marked `mine`; without one, the shared pool's.
 */
export async function aboQuotaView(opts: { refresh?: boolean; userId?: string | null } = {}): Promise<AboQuotaView> {
  const now = Date.now();
  const at = new Date(now).toISOString();
  const builtin = geminiCliBuiltinSource();
  const pool = await geminiCliLoginsView(builtin);
  if (pool.unavailable) return { at, logins: [], unavailable: pool.unavailable };
  const [day, week] = await Promise.all([callsSince(now - DAY_MS), callsSince(now - 7 * DAY_MS)])
    .catch((): [Map<string, number>, Map<string, number>] => [new Map(), new Map()]);
  const config = opts.userId ? await prisma.appConfig.findUnique({ where: { userId: opts.userId }, select: { aiModel: true, aiPairModel: true } }).catch(() => null) : null;
  const choice = config ? aiChoiceOf(config) : "abo";
  // On ChatGPT alone no Google account serves him.
  const mine = new Set((choice === "codex" ? [] : await geminiCliLoginPool(builtin.configured, opts.userId).catch(() => [])).map((l) => l.id));
  const entries = [
    ...(pool.builtin.configured && !pool.builtin.supersededBy
      ? [{ id: BUILTIN_LOGIN_ID, email: pool.builtin.email, builtin: true, active: !pool.builtin.removed, ownerEmail: pool.builtin.ownerEmail, lastError: null, lastErrorAt: null }]
      : []),
    ...pool.logins.map((r) => ({
      id: r.id,
      email: r.email,
      builtin: false,
      active: r.enabled,
      ownerEmail: r.ownerEmail,
      lastError: r.health === "error" ? r.lastError : null,
      lastErrorAt: r.health === "error" ? r.lastErrorAt : null,
    })),
  ];
  const chatgpt = codexQuotaLogin(opts.userId, choice === "codex" || choice === "both", {
    day: day.get(CODEX_CALLS) ?? 0, week: week.get(CODEX_CALLS) ?? 0,
  }, opts.refresh).catch(() => null);
  const logins = await Promise.all(entries.map(async (entry): Promise<AboQuotaLoginView> => {
    const login = entry.builtin ? builtinCliLogin() : await loadGeminiCliLogin(entry.id).catch(() => null);
    const untestable = login ? loginUntestable(login) : "Der Login ließ sich nicht laden.";
    const known = reads.get(entry.id);
    const fresh = !!known && now - Date.parse(known.at) < (known.error ? QUOTA_ERROR_TTL_MS : QUOTA_TTL_MS);
    const busy = !!login && !untestable && (opts.refresh || !fresh) && (await lookAt(readOnce(entry.id, login))) === "busy";
    const benched = geminiCliLoginBenchedUntil(entry.id);
    const key = entry.email.toLowerCase();
    return {
      ...entry,
      mine: mine.has(entry.id),
      quota: reads.get(entry.id) ?? null,
      busy,
      untestable,
      benchedUntil: benched ? new Date(benched).toISOString() : null,
      calls: { day: day.get(key) ?? 0, week: week.get(key) ?? 0 },
    };
  }));
  const own = await chatgpt;
  return { at, logins: own ? [...logins, own] : logins };
}
