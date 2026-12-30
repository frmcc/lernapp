// The Gemini-Abo login pool (geminiCliLoginPool) and its module rotation
// (withGeminiCliModuleRotation, geminiCliLoginsForCall). Suite: test:clilogins. The admin
// view: gemini-cli-logins-view.ts; outcome stamps and panel writes: gemini-cli-logins-store.ts.
// SECTIONS (grep "^// §"):
//   §1 Constants and types · §2 Tokens · §3 The pool · §4 Rotation
import { AsyncLocalStorage } from "node:async_hooks";
import { prisma } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/platform/uni-crypto";
import { holdGeminiCliLogin, leastBusyLogin } from "./gemini-cli-load";
import { QUOTA_OUT_WORDS, QUOTA_REPROBE_MS, QUOTA_RESET_SLACK_MS, isQuotaText, resetInMs } from "./gemini-cli-quota-text";

/**
 * MORE THAN ONE Gemini-Abo login — the pool gemini-cli-agent.ts dispatches on,
 * and the rotation that spreads the work across it.
 *
 * Why: one Google account's subscription only takes so much back to back —
 * several modules in a row and its calls start failing. A second account
 * doubles the headroom, but only if the load is actually SPLIT. A failover
 * alone splits nothing: it hammers the first account until it breaks, every
 * time. So the modules take turns, and failover covers what is left.
 *
 * THE POOL, in rotation order:
 *   1. the deployment's OWN login (id "builtin") — whatever the agent has always
 *      spawned with: GEMINI_CLI_OAUTH_CREDS in the container, the keychain on a
 *      GEMINI_CLI_LOCAL_LOGIN machine, or the relay. Its credential never
 *      leaves the environment, and a deployment that adds no login dispatches
 *      exactly as before. In NO pool (builtinLoginOut) while it is REMOVED in
 *      Settings › „KI“ (GlobalConfig.builtinLoginRemoved — its reservation is kept, so
 *      "Wiederherstellen" brings it back as it was), nor while ANY row, enabled
 *      or paused, carries its address (supersedesBuiltin): that row is the
 *      account now, under its own reservation — renewed in Settings › „KI“ like any
 *      other, no .env edit, no redeploy. Pausing the row pauses the account;
 *      deleting it (gemini-cli-logins-store.ts › deleteGeminiCliLogin) removes
 *      the account — the dead env token never comes back on its own. Like the
 *      reservation, both count only where rows are read (tokenLoginsEnabled):
 *      a Mac's keychain login is not the env token.
 *   2. every ENABLED GeminiCliLogin row, oldest first — added in Settings › „KI“: a
 *      Linux-issued agy token, AES-encrypted at rest under its own key domain,
 *      write-only in the API.
 *
 * ONE POOL PER APP ACCOUNT (2026-09-15). A login can be RESERVED for one
 * web-app account (`ownerUserId`; the own login's reservation lives on
 * GlobalConfig.builtinLoginUserId). The rule is "own beats shared": an account
 * that owns logins rotates over exactly those — never a shared login, never the
 * server login unless that is reserved for it — so the owner on one app account
 * and someone else on another can never land on each other's subscription, nor
 * confuse each other's turn-taking. An account that owns nothing sees the
 * shared pool: the server login (if unreserved) plus every unreserved row —
 * today's behaviour, unchanged. The allowlist gate (access.ts) stays the hard
 * rule underneath: a reservation never lets an account past it.
 *
 * ONE MODULE, ONE TURN:
 *   • runQuizGeneration runs each module inside withGeminiCliModuleRotation.
 *     The module's FIRST subscription call claims the login after the pool's
 *     cursor and moves the cursor onto it; every later call of that module
 *     starts there. Lazily — a module that never reaches the subscription (a
 *     SaaS account, an API-model pick) takes no turn.
 *   • everything between modules — grading, the tutor's voice line, the topic
 *     scan — starts on the login the NEXT module will get,
 *     without moving the cursor. The account that sat the last module out
 *     does the in-between work, and the module order stays A, B, A, B.
 *     [P9i2, O3] Unless an unbenched one has fewer calls in flight
 *     (gemini-cli-load.ts): co-examiners sent together use both accounts.
 *   • the cursor is a DB column moved by compare-and-set — the shared pool's
 *     on GlobalConfig, an owning account's on its AppConfig — so the order
 *     survives cold starts, and two Cloud Run instances claiming in the same
 *     instant still get different logins. If the database cannot be written,
 *     the rotation degrades to per-instance — it never stops a run.
 *   • a Konzept-Lernen team lane (src/lib/team/team-drain.ts) holds ONE login
 *     for all of its calls (withGeminiCliLogin): a turn given, not claimed —
 *     the cursor stays where the modules left it.
 *
 * FAILOVER is the agent's half (geminiCliGenerate): a login that fails FAST
 * hands the call to the next one in this order and is benched for
 * LOGIN_BENCH_MS, so the module's remaining calls do not re-pay the failed
 * handshake. A benched login moves to the back, never out — a cooling account
 * still beats no account. [P9i2, K1/O1] 2+ logins: a quota answer benches it
 * to its reset (loginQuotaBenchUntil).
 *
 * TOKEN LOGINS ARE LINUX-ONLY. macOS agy authenticates through the login
 * keychain and nothing else (docs/llm-providers.md §2), so a shipped token file
 * cannot work on the dev Mac — and saas-personal (port 3001) reads PROD's
 * database, where these rows live. Consulting them there would fail every other
 * module over after a wasted handshake, stamp "authentication failed" onto rows
 * that work fine in prod, and drag prod's cursor along. Hence
 * tokenLoginsEnabled().
 */

// §1 Constants and types
export const BUILTIN_LOGIN_ID = "builtin";

/** One login as the dispatcher sees it. */
export interface GeminiCliLogin {
  /** BUILTIN_LOGIN_ID, or the GeminiCliLogin row id. */
  id: string;
  /** The Google account. For a token login also the active account agy is told
   *  about (google_accounts.json in its ephemeral home). */
  email: string;
  /** The Linux token file's content — null for the deployment's own login,
   *  whose credential stays wherever the environment keeps it. */
  token: string | null;
  /** The app account this login is reserved for; null = shared. */
  ownerUserId: string | null;
}

/** How the deployment's own login is wired (gemini-cli-agent.ts ›
 *  geminiCliBuiltinSource). The admin view lives in gemini-cli-logins-view.ts. */
export type GeminiCliBuiltinSource = "token" | "keychain" | "relay" | null;

/** How long a login that failed fast sits at the back of the order: long enough
 *  that the rest of a module skips it, short enough that an account whose rate
 *  limit has cooled down is back in turn without anyone touching the panel. */
export const LOGIN_BENCH_MS = 5 * 60_000;

/** [P9i2, SK-11] The longest a named reset benches a login: a weekly quota's span
 *  („Resets in 4d2h3m18s“, the 2026-10-03 probe); a garbled „9999h“ is no year. */
export const LOGIN_BENCH_MAX_MS = 7 * 24 * 60 * 60_000;

/** Own key domain in uni-crypto.ts: a TraiNex ciphertext never opens as a CLI
 *  token, nor the other way round. */
const TOKEN_KEY_DOMAIN = "gemini-cli-login";

/** The rows sit on the dispatch path of every subscription call (a module makes
 *  five or more), so they are read at most this often per process. The admin
 *  route invalidates on write, so its own instance sees a change at once. */
const POOL_TTL_MS = 30_000;
/** A PEEK need not be exact to the second — in-between work only wants "whoever
 *  is not on modules right now". Claims always read the cursor fresh. */
const CURSOR_TTL_MS = 15_000;
/** A real token file is a few KB; this only stops a mis-paste from being stored. */
const MAX_TOKEN_CHARS = 64_000;
const GLOBAL_ID = "global";

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 200);

/** Can token logins serve on THIS machine (see the header)? Linux without a
 *  local keychain login — i.e. the container. GEMINI_CLI_TOKEN_LOGINS overrides
 *  both ways: "1" for the offline suite, which stubs agy on a Mac; "0" to keep
 *  the rows out on a Linux box. Deliberately absent from deploy-gcp.sh's
 *  allowlist — prod needs no override. */
export function tokenLoginsEnabled(): boolean {
  const flag = process.env.GEMINI_CLI_TOKEN_LOGINS?.trim();
  if (flag === "1") return true;
  if (flag === "0") return false;
  return process.platform === "linux" && process.env.GEMINI_CLI_LOCAL_LOGIN !== "1";
}

// §2 Tokens

/** A token as pasted or shipped: the raw file content, or base64 of it
 *  (env-var- and clipboard-safe). The format is agy's own and opaque to us, so
 *  the only heuristic is: pure base64 that decodes to JSON was wrapped;
 *  anything else is taken verbatim. createCliHome applies the same function to
 *  GEMINI_CLI_OAUTH_CREDS. */
export function decodeCliToken(raw: string): string {
  const value = raw.trim();
  if (!value.startsWith("{") && /^[A-Za-z0-9+/=\s]+$/.test(value)) {
    try {
      const decoded = Buffer.from(value, "base64").toString("utf8");
      if (decoded.trim().startsWith("{")) return decoded;
    } catch { /* not base64 — keep raw */ }
  }
  return value;
}

export type CliTokenCheck = { ok: true; token: string } | { ok: false; reason: string };

/** Shape-checks a pasted token BEFORE it is stored, against the two wrong files
 *  that have each already cost a live deploy (docs/llm-providers.md §2): the
 *  macOS keychain blob (not JSON at all) and the classic Gemini CLI's
 *  oauth_creds.json (JSON, but another OAuth client — access_token /
 *  refresh_token where agy's file has `token`). Whether a token actually
 *  AUTHENTICATES only agy can say: that is the panel's check. */
export function normalizeCliToken(raw: string): CliTokenCheck {
  if (!raw.trim()) return { ok: false, reason: "Kein Token eingefügt." };
  if (raw.length > MAX_TOKEN_CHARS) return { ok: false, reason: "Das ist zu lang für eine agy-Tokendatei." };
  const token = decodeCliToken(raw).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(token);
  } catch {
    return {
      ok: false,
      reason: "Das ist kein JSON — so sieht der macOS-Schlüsselbund-Eintrag aus, nicht die Linux-Tokendatei. Das Token muss unter Linux entstehen (Anleitung unten).",
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "Die Tokendatei muss ein JSON-Objekt sein." };
  }
  const fields = parsed as Record<string, unknown>;
  if (!("token" in fields) && ("refresh_token" in fields || "access_token" in fields)) {
    return {
      ok: false,
      reason: "Das ist ~/.gemini/oauth_creds.json der klassischen Gemini CLI — ein anderer OAuth-Client. Gebraucht wird ~/.gemini/antigravity-cli/antigravity-oauth-token.",
    };
  }
  return { ok: true, token };
}

/** Lowercased address, or null when it is not one. */
export function normalizeLoginEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function sealCliToken(token: string): string {
  return encryptSecret(token, TOKEN_KEY_DOMAIN);
}

export function openCliToken(tokenEnc: string): string {
  return decryptSecret(tokenEnc, TOKEN_KEY_DOMAIN);
}

// §3 The pool

/** The deployment's own login as a pool member. Its label is the subscription
 *  allowlist's first entry — the address createCliHome has always written as
 *  agy's active account, i.e. the Google account GEMINI_CLI_OAUTH_CREDS
 *  belongs to. Its reservation (GlobalConfig.builtinLoginUserId) is filled in
 *  by the pool loader; here it reads as shared. */
export function builtinCliLogin(): GeminiCliLogin {
  const email = (process.env.GEMINI_SUBSCRIPTION_EMAILS || "").split(/[,|;]/)[0]?.trim() || "Server-Login";
  return { id: BUILTIN_LOGIN_ID, email, token: null, ownerUserId: null };
}

/** Does a stored login with this address stand in for the deployment's own
 *  login (header, point 1)? Any such row, enabled or paused. */
export function supersedesBuiltin(email: string): boolean {
  return email.trim().toLowerCase() === builtinCliLogin().email.trim().toLowerCase();
}

/** Is the deployment's own login out of every pool (header, point 1)? Removed
 *  in Settings › „KI“, or ANY row carries its address — paused, or even one whose token
 *  cannot be decrypted (the panel shows it; "Token ersetzen" cures it). The
 *  admin view's pools apply the same two conditions. */
function builtinLoginOut(removed: boolean, rowEmails: string[]): boolean {
  return removed || rowEmails.some(supersedesBuiltin);
}

/** What the database says about the pool: every enabled stored login with its
 *  reservation, whom the deployment's own login is reserved for, and whether
 *  that login is out (builtinLoginOut). */
interface PoolRows {
  logins: GeminiCliLogin[];
  builtinOwner: string | null;
  builtinOut: boolean;
}

let rowCache: { at: number; rows: PoolRows } | null = null;
let rowsWarnedAt = 0;
const undecryptableWarned = new Set<string>();

async function loadPoolRows(): Promise<PoolRows> {
  if (!tokenLoginsEnabled()) return { logins: [], builtinOwner: null, builtinOut: false };
  if (rowCache && Date.now() - rowCache.at < POOL_TTL_MS) return rowCache.rows;
  const rows: PoolRows = { logins: [], builtinOwner: null, builtinOut: false };
  try {
    const [stored, global] = await Promise.all([
      // Paused rows too: their addresses count for builtinLoginOut.
      prisma.geminiCliLogin.findMany({
        orderBy: { createdAt: "asc" },
        select: { id: true, email: true, enabled: true, tokenEnc: true, ownerUserId: true },
      }),
      prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { builtinLoginUserId: true, builtinLoginRemoved: true } }),
    ]);
    rows.builtinOwner = global?.builtinLoginUserId ?? null;
    rows.builtinOut = builtinLoginOut(global?.builtinLoginRemoved ?? false, stored.map((row) => row.email));
    for (const row of stored) {
      if (!row.enabled) continue;
      try {
        rows.logins.push({ id: row.id, email: row.email, token: openCliToken(row.tokenEnc), ownerUserId: row.ownerUserId });
      } catch {
        // Sealed under a NEXTAUTH_SECRET this deployment no longer has. Nothing
        // a retry fixes — the panel's "Token ersetzen" does.
        if (!undecryptableWarned.has(row.id)) {
          undecryptableWarned.add(row.id);
          console.warn(`[GeminiCLI] login ${row.email}: stored token cannot be decrypted (NEXTAUTH_SECRET changed?) — left out of the rotation`);
        }
      }
    }
  } catch (err) {
    // Not cached (sweep 2026-11-26): the last good read serves, else the own login alone.
    if (Date.now() - rowsWarnedAt > 10 * 60_000) {
      rowsWarnedAt = Date.now();
      console.warn(`[GeminiCLI] extra Abo logins unreadable (${errText(err)}) — ${rowCache ? "last good read" : "own login only"}`);
    }
    return rowCache ? rowCache.rows : rows;
  }
  rowCache = { at: Date.now(), rows };
  return rows;
}

/** The logins one app account may dispatch on, in rotation order — its own
 *  ones when it owns any (the server login included only when reserved for
 *  it), else the shared pool. No account (a relay, a script): the shared pool.
 *  A removed or superseded server login is in no pool (builtinLoginOut) — an
 *  account it was reserved for then owns nothing active, like one whose only
 *  row is paused. */
export async function geminiCliLoginPool(builtinConfigured: boolean, userId?: string | null): Promise<GeminiCliLogin[]> {
  const { logins, builtinOwner, builtinOut } = await loadPoolRows();
  const builtin = builtinConfigured && !builtinOut ? { ...builtinCliLogin(), ownerUserId: builtinOwner } : null;
  if (userId) {
    const own = logins.filter((l) => l.ownerUserId === userId);
    const builtinOwn = builtin && builtinOwner === userId ? [builtin] : [];
    if (own.length || builtinOwn.length) return [...builtinOwn, ...own];
  }
  return [...(builtin && !builtinOwner ? [builtin] : []), ...logins.filter((l) => !l.ownerUserId)];
}

/** After a panel write, so this instance does not serve a stale pool for 30 s. */
export function invalidateGeminiCliLoginCache(): void {
  rowCache = null;
  cursorCache.clear();
}

// §4 Rotation

/** The id after `cursor`, wrapping. The first id when there is no cursor yet or
 *  it names a login that has left the pool. */
export function nextLoginId(ids: string[], cursor: string | null | undefined): string | null {
  if (!ids.length) return null;
  const at = cursor ? ids.indexOf(cursor) : -1;
  return ids[(at + 1) % ids.length];
}

/** The order ONE call tries the pool in: `startId` first, then onward in
 *  rotation order, wrapping. Benched logins move behind the rest and `avoidId`
 *  (the login whose session just timed out) goes last of all — reordered,
 *  never dropped, because a cooling login is still a better last resort than
 *  none. [P9i2, K1] Given `benchEnd`, benched logins go soonest-free first,
 *  and one with more than LOGIN_BENCH_MS left (a reset, O1) behind `avoidId`
 *  too: a team retry avoids its own lane's login, so with one account out for
 *  the week every retry on the other spawned the spent one first (review probe). */
export function orderLogins<T extends { id: string }>(
  pool: T[],
  startId: string | null,
  benched: (id: string) => boolean,
  avoidId?: string,
  benchEnd?: (id: string) => number,
): T[] {
  const start = Math.max(0, pool.findIndex((l) => l.id === startId));
  const rotated = [...pool.slice(start), ...pool.slice(0, start)];
  const long = Date.now() + LOGIN_BENCH_MS;
  const end = (l: T) => (benchEnd && benched(l.id) ? benchEnd(l.id) : 0);
  const rank = (l: T) => (end(l) > long ? 3 : l.id === avoidId ? 2 : benched(l.id) ? 1 : 0);
  return rotated
    .map((login, i) => ({ login, i, rank: rank(login), end: end(login) }))
    .sort((a, b) => a.rank - b.rank || a.end - b.end || a.i - b.i)
    .map((x) => x.login);
}

/** login id → epoch ms it may lead an order again. Per process, like the
 *  catalogue's demotions: a cooldown, not a verdict. */
const benchedUntil = new Map<string, number>();

/** Bench a login that failed fast: for LOGIN_BENCH_MS, or until `untilMs` when
 *  that is later ([P9i2, K1] a quota's named reset, benchFailedLogin). Never
 *  shortened: a later, shorter answer keeps the longer bench. */
export function benchGeminiCliLogin(id: string, untilMs = 0): void {
  benchedUntil.set(id, Math.max(benchedUntil.get(id) ?? 0, Date.now() + LOGIN_BENCH_MS, untilMs));
}

/**
 * [P9i2, K1/O1] Until when a login that answered `msg` sits at the back of a
 * pool of two or more; undefined = LOGIN_BENCH_MS. A quota text naming its
 * reset → the reset + QUOTA_RESET_SLACK_MS (at most LOGIN_BENCH_MAX_MS); a
 * quota or credits text naming none → QUOTA_REPROBE_MS (run 8: 34 credits
 * texts, 1 reset text); a rate limit alone → undefined. Why: the 5-min bench
 * put the owner's account, out for the week (2026-10-03), back in front every
 * 5 min: each module, in-between call and team lane paid its refused
 * handshake first (the P9i2 investigation).
 */
export function loginQuotaBenchUntil(msg: string, nowMs: number): number | undefined {
  if (!isQuotaText(msg)) return undefined;
  const reset = resetInMs(msg);
  if (reset !== null) return nowMs + Math.min(reset, LOGIN_BENCH_MAX_MS) + QUOTA_RESET_SLACK_MS;
  return isQuotaText(msg, QUOTA_OUT_WORDS) ? nowMs + QUOTA_REPROBE_MS : undefined;
}

/** [P9i2, K1] The dispatcher's bench after a failed attempt (geminiCliGenerate):
 *  in an order of two or more the text decides (loginQuotaBenchUntil); a pool of
 *  one keeps LOGIN_BENCH_MS, as before — nothing to hand the work to. */
export function benchFailedLogin(id: string, msg: string, poolSize: number): void {
  benchGeminiCliLogin(id, poolSize >= 2 ? loginQuotaBenchUntil(msg, Date.now()) : undefined);
}

function isBenched(id: string): boolean {
  return (benchedUntil.get(id) ?? 0) > Date.now();
}

/** Is this login cooling off after a fast failure? A team lane pinned to it
 *  pauses until the bench ends instead of opening every call with the
 *  handshake that just failed (its calls would start elsewhere anyway). */
export function geminiCliLoginBenched(id: string): boolean {
  return isBenched(id);
}

/** [P9i2] When this login's bench ends (epoch ms); null when it is not benched. */
export function geminiCliLoginBenchedUntil(id: string): number | null {
  return isBenched(id) ? (benchedUntil.get(id) as number) : null;
}

/** [P9i2, SK-11] Settings › „KI“'s „Aktivieren“, „Token manuell ersetzen“, „Wiederherstellen“:
 *  the owner says the login works again, so a bench past LOGIN_BENCH_MS (a
 *  reset, O1's 30 min) ends on this instance. A 5-min bench stays (pools of one). */
export function clearGeminiCliLoginBench(id: string): void {
  if ((benchedUntil.get(id) ?? 0) > Date.now() + LOGIN_BENCH_MS) benchedUntil.delete(id);
}

/** Where a pool keeps its turn marker: the shared pool on GlobalConfig, an
 *  owning account on its AppConfig. Two pools never share a cursor, so two
 *  accounts never move each other's turn. */
interface CursorScope {
  key: string;
  read(): Promise<string | null>;
  /** Compare-and-set: move only if nobody moved it since `expected` was read.
   *  A missing row is created with the schema defaults — for GlobalConfig the
   *  row getGlobalConfig() creates on first use anyway; a concurrent creator
   *  wins on the unique key and the caller simply reads again. */
  move(expected: string | null, next: string): Promise<boolean>;
}

const sharedScope: CursorScope = {
  key: "shared",
  read: async () => (await prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { cliLoginCursor: true } }))?.cliLoginCursor ?? null,
  move: async (expected, next) => {
    const moved = await prisma.globalConfig.updateMany({ where: { id: GLOBAL_ID, cliLoginCursor: expected }, data: { cliLoginCursor: next } });
    if (moved.count === 1) return true;
    if (expected !== null) return false;
    return prisma.globalConfig.create({ data: { id: GLOBAL_ID, cliLoginCursor: next } }).then(() => true, () => false);
  },
};

function ownScope(userId: string): CursorScope {
  return {
    key: `user:${userId}`,
    read: async () => (await prisma.appConfig.findUnique({ where: { userId }, select: { cliLoginCursor: true } }))?.cliLoginCursor ?? null,
    move: async (expected, next) => {
      const moved = await prisma.appConfig.updateMany({ where: { userId, cliLoginCursor: expected }, data: { cliLoginCursor: next } });
      if (moved.count === 1) return true;
      if (expected !== null) return false;
      return prisma.appConfig.create({ data: { userId, cliLoginCursor: next } }).then(() => true, () => false);
    },
  };
}

const cursorCache = new Map<string, { at: number; cursor: string | null }>();
/** This instance's own idea of each cursor — what the rotation falls back to
 *  when the database cannot be read or written. */
const localCursor = new Map<string, string | null>();

function remember(scope: CursorScope, cursor: string): string {
  localCursor.set(scope.key, cursor);
  cursorCache.set(scope.key, { at: Date.now(), cursor });
  return cursor;
}

/** Claims of one process run one after another: the parallel modules of a
 *  topic split start together, and each must read the cursor the previous
 *  claim wrote. */
let claimQueue: Promise<unknown> = Promise.resolve();

function claimModuleTurn(scope: CursorScope, ids: string[]): Promise<string> {
  const claim = async (): Promise<string> => {
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const current = await scope.read();
        const next = nextLoginId(ids, current)!;
        if (await scope.move(current, next)) return remember(scope, next);
      }
      throw new Error("the cursor kept moving through five compare-and-set attempts");
    } catch (err) {
      console.warn(`[GeminiCLI] login rotation cannot use the database (${errText(err)}) — rotating per instance`);
      return remember(scope, nextLoginId(ids, localCursor.get(scope.key) ?? null)!);
    }
  };
  const turn = claimQueue.then(claim, claim);
  claimQueue = turn.then(() => {}, () => {});
  return turn;
}

async function peekNextTurn(scope: CursorScope, ids: string[]): Promise<string> {
  let cached = cursorCache.get(scope.key);
  if (!cached || Date.now() - cached.at >= CURSOR_TTL_MS) {
    let cursor = localCursor.get(scope.key) ?? null;
    try {
      cursor = await scope.read();
    } catch { /* keep this instance's own */ }
    cached = { at: Date.now(), cursor };
    cursorCache.set(scope.key, cached);
  }
  return nextLoginId(ids, cached.cursor)!;
}

/** The turn one module holds, claimed by its first subscription call. */
interface ModuleTurn {
  claimed?: Promise<string>;
}

const moduleTurn = new AsyncLocalStorage<ModuleTurn>();

/** Run one module as one turn of the rotation (see the header). */
export function withGeminiCliModuleRotation<T>(run: () => Promise<T>): Promise<T> {
  return moduleTurn.run({}, run);
}

/** Run every subscription call inside `run` on `loginId` first — one team lane
 *  (src/lib/team/team-drain.ts), one login. The turn is handed in, not
 *  claimed: the cursor never moves, so v1's module order is exactly what it
 *  would have been without the lane. Everything else is the rotation's: the
 *  pin only picks where the order STARTS, so a login outside the account's
 *  pool cannot be reached through it (the order starts at the pool's first
 *  login instead), a benched login still moves to the back, `avoidLogin`
 *  behind the live ones, and a login failing fast still hands the call on.
 *  Each spawn still queues in its login's withAgySessionGate. */
export function withGeminiCliLogin<T>(loginId: string, run: () => Promise<T>): Promise<T> {
  return moduleTurn.run({ claimed: Promise.resolve(loginId) }, run);
}

/** The logins one subscription call tries, in order — plus whether token logins
 *  are in play at all. When they are not (`labelled` false) the order is the
 *  deployment's own login or nothing, the agent takes its old path unchanged,
 *  and no turn is claimed: with one login there is nothing to rotate.
 *  [P9i2, O3] `release` ends the call's hold on its first login (gemini-cli-load.ts);
 *  a pool of one holds nothing. */
export async function geminiCliLoginsForCall(
  builtinConfigured: boolean,
  opts: { userId?: string | null; avoidId?: string } = {},
): Promise<{ order: GeminiCliLogin[]; labelled: boolean; release: () => void }> {
  const pool = await geminiCliLoginPool(builtinConfigured, opts.userId);
  const labelled = pool.some((l) => l.token !== null);
  if (pool.length <= 1) return { order: pool, labelled, release: () => {} };
  const ids = pool.map((l) => l.id);
  // An account rotating over its OWN logins keeps its own cursor.
  const scope = opts.userId && pool.some((l) => l.ownerUserId === opts.userId) ? ownScope(opts.userId) : sharedScope;
  const turn = moduleTurn.getStore();
  let start: string;
  if (turn) {
    turn.claimed ??= claimModuleTurn(scope, ids);
    start = await turn.claimed;
  } else {
    // [P9i2, O3] The least-busy unbenched login, ties to the next turn (gemini-cli-load.ts).
    const next = await peekNextTurn(scope, ids);
    start = leastBusyLogin(orderLogins(pool, next, () => false), (id) => isBenched(id) || id === opts.avoidId)?.id ?? next;
  }
  // [P9i2, O3] Ordered and held in one synchronous step after the last await, on
  // every path: a sibling call picking in the same tick already sees this hold.
  const order = orderLogins(pool, start, isBenched, opts.avoidId, (id) => benchedUntil.get(id) ?? 0);
  return { order, labelled, release: holdGeminiCliLogin(order[0].id) };
}
