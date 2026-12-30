// The Settings › „KI“ view of the Gemini-Abo login pool (geminiCliLoginsView): token-free rows, the
// accounts, whose turn is next. Callers: admin page, api/admin/cli-logins. Suite: test:clilogins.
import { prisma } from "@/lib/db";
import { geminiSubscriptionEmail } from "@/lib/access/access";
import {
  BUILTIN_LOGIN_ID,
  builtinCliLogin,
  nextLoginId,
  supersedesBuiltin,
  tokenLoginsEnabled,
  type GeminiCliBuiltinSource,
} from "./gemini-cli-logins";

const GLOBAL_ID = "global";

export interface GeminiCliLoginRowView {
  id: string;
  email: string;
  enabled: boolean;
  added: string;
  lastUsed: string | null;
  lastOk: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  /** Which outcome is newer — the status dot. */
  health: "ok" | "error" | "unknown";
  /** The app account this login is reserved for; null = shared. */
  ownerUserId: string | null;
  ownerEmail: string | null;
}

/** An app account as the panel's "Für Konto" choice sees it. */
export interface GeminiCliAccountView {
  id: string;
  email: string;
  /** On GEMINI_SUBSCRIPTION_EMAILS — without it the account cannot reach the
   *  subscription at all (access.ts), reservations or not. */
  allowlisted: boolean;
}

/** One pool's turn-taking: whose turn the most recent module took, whose the
 *  next one takes. `scope` is "shared" or the owning account's id. */
export interface GeminiCliPoolTurns {
  scope: string;
  lastLoginId: string | null;
  nextLoginId: string | null;
}

/** Everything Settings › „KI“ shows about the pool. Token-free by construction. Dates
 *  arrive pre-formatted in one fixed zone, so the server render and the client
 *  cannot disagree about them. */
export interface GeminiCliLoginsView {
  /** Does THIS instance read the rows at all (tokenLoginsEnabled)? */
  tokenLoginsActive: boolean;
  builtin: {
    id: string;
    email: string;
    configured: boolean;
    source: GeminiCliBuiltinSource;
    ownerUserId: string | null;
    ownerEmail: string | null;
    /** The row, enabled or paused, with the server login's address that
     *  stands in for it (supersedesBuiltin) — the server login is then in no
     *  pool. Only where this instance reads rows, like the dispatcher; null
     *  otherwise. */
    supersededBy: string | null;
    /** Removed in Settings › „KI“ (GlobalConfig.builtinLoginRemoved) — the stored flag,
     *  shown on every instance so it can be restored from any; it keeps the
     *  server login out of the pools below. */
    removed: boolean;
  };
  logins: GeminiCliLoginRowView[];
  accounts: GeminiCliAccountView[];
  /** One entry per pool that has anything to rotate. */
  turns: GeminiCliPoolTurns[];
  /** Why the rows could not be read at all, e.g. the migration has not reached
   *  this database yet. */
  unavailable?: string;
}

const stamp = (d: Date | null | undefined): string | null =>
  d
    ? d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

export async function geminiCliLoginsView(builtin: { configured: boolean; source: GeminiCliBuiltinSource }): Promise<GeminiCliLoginsView> {
  const own = builtinCliLogin();
  const view: GeminiCliLoginsView = {
    tokenLoginsActive: tokenLoginsEnabled(),
    builtin: { id: own.id, email: own.email, ...builtin, ownerUserId: null, ownerEmail: null, supersededBy: null, removed: false },
    logins: [],
    accounts: [],
    turns: [],
  };
  try {
    const [rows, global, users] = await Promise.all([
      prisma.geminiCliLogin.findMany({
        orderBy: { createdAt: "asc" },
        select: { id: true, email: true, enabled: true, createdAt: true, lastUsedAt: true, lastOkAt: true, lastErrorAt: true, lastError: true, ownerUserId: true },
      }),
      prisma.globalConfig.findUnique({ where: { id: GLOBAL_ID }, select: { cliLoginCursor: true, builtinLoginUserId: true, builtinLoginRemoved: true } }),
      prisma.user.findMany({ select: { id: true, email: true }, orderBy: { createdAt: "asc" } }),
    ]);
    const emailOf = new Map(users.map((u) => [u.id, u.email]));
    view.accounts = users.map((u) => ({ id: u.id, email: u.email, allowlisted: geminiSubscriptionEmail(u.email) }));
    const builtinOwner = global?.builtinLoginUserId ?? null;
    view.builtin.ownerUserId = builtinOwner;
    view.builtin.ownerEmail = builtinOwner ? emailOf.get(builtinOwner) ?? null : null;
    view.builtin.removed = global?.builtinLoginRemoved ?? false;
    if (builtin.configured && view.tokenLoginsActive) {
      view.builtin.supersededBy = rows.find((r) => supersedesBuiltin(r.email))?.id ?? null;
    }
    view.logins = rows.map((r) => ({
      id: r.id,
      email: r.email,
      enabled: r.enabled,
      added: stamp(r.createdAt)!,
      lastUsed: stamp(r.lastUsedAt),
      lastOk: stamp(r.lastOkAt),
      lastErrorAt: stamp(r.lastErrorAt),
      lastError: r.lastError,
      health: !r.lastOkAt && !r.lastErrorAt
        ? "unknown"
        : (r.lastOkAt?.getTime() ?? 0) >= (r.lastErrorAt?.getTime() ?? 0) ? "ok" : "error",
      ownerUserId: r.ownerUserId,
      ownerEmail: r.ownerUserId ? emailOf.get(r.ownerUserId) ?? null : null,
    }));

    // The same pools the dispatcher builds — own login first (unless it is
    // removed or a row supersedes it), enabled rows by age.
    const ownOn = builtin.configured && !view.builtin.removed && !view.builtin.supersededBy;
    const pools = new Map<string, string[]>();
    const sharedIds = [
      ...(ownOn && !builtinOwner ? [BUILTIN_LOGIN_ID] : []),
      ...rows.filter((r) => r.enabled && !r.ownerUserId).map((r) => r.id),
    ];
    pools.set("shared", sharedIds);
    const owners = new Set<string>(rows.filter((r) => r.enabled && r.ownerUserId).map((r) => r.ownerUserId!));
    if (ownOn && builtinOwner) owners.add(builtinOwner);
    for (const userId of owners) {
      pools.set(userId, [
        ...(ownOn && builtinOwner === userId ? [BUILTIN_LOGIN_ID] : []),
        ...rows.filter((r) => r.enabled && r.ownerUserId === userId).map((r) => r.id),
      ]);
    }
    const ownerCursors = owners.size
      ? new Map((await prisma.appConfig.findMany({ where: { userId: { in: [...owners] } }, select: { userId: true, cliLoginCursor: true } })).map((c) => [c.userId, c.cliLoginCursor]))
      : new Map<string, string | null>();
    for (const [scope, ids] of pools) {
      if (ids.length <= 1) continue;
      const cursor = scope === "shared" ? (global?.cliLoginCursor ?? null) : (ownerCursors.get(scope) ?? null);
      view.turns.push({
        scope,
        nextLoginId: nextLoginId(ids, cursor),
        lastLoginId: cursor && ids.includes(cursor) ? cursor : null,
      });
    }
  } catch (err) {
    view.unavailable = (err instanceof Error ? err.message : String(err)).slice(0, 200);
  }
  return view;
}
