// Read-only, revocable tokens for the calendar feeds (calendarTokenFor, resolveCalendarToken) and, in a scope of
// its own, for the Obsidian export (readTokenFor, resolveReadToken); secrets are snapshotted at module load.
import crypto from "crypto";
import { prisma } from "@/lib/db";

/**
 * Stateless-ish, READ-ONLY, REVOCABLE calendar tokens.
 *
 * The calendar feeds (`/api/calendar`, `/api/calendar/done`) are consumed by
 * Apple/Google Calendar, which can't send a session cookie — so the URL needs a
 * token. That token must NOT be the user's `apiToken` (which also authorizes
 * generate/grade via Bearer): sharing a calendar URL would leak full account
 * control.
 *
 * The token is an HMAC of "<userId>:<calendarTokenVersion>", so it:
 *   - authorizes ONLY the read-only ICS routes (it is not an apiToken, so it
 *     can't be used as a Bearer credential), and
 *   - is REVOCABLE per user: bumping AppConfig.calendarTokenVersion changes the
 *     signed message, so every previously-shared feed URL stops validating.
 *
 * Backward compatibility: version 0 signs over the bare userId (the original
 * format), so calendar subscriptions created before rotation existed keep
 * working until the user actively rotates.
 *
 * Format: "<userId>.<base64url-hmac>". userIds are cuids (no "."), the signature
 * is base64url (no "."), so the single "." is an unambiguous separator.
 */
const SECRET =
  process.env.CALENDAR_TOKEN_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  process.env.AUTH_SECRET ||
  "";

/** Version 0 → legacy userId-only message; >0 → "userId:version". */
function messageFor(userId: string, version: number): string {
  return version > 0 ? `${userId}:${version}` : userId;
}

function sign(userId: string, version: number): string {
  return crypto.createHmac("sha256", SECRET).update(messageFor(userId, version)).digest("base64url");
}

/**
 * The read-only calendar token to embed in a feed URL for this user. Pass the
 * user's current AppConfig.calendarTokenVersion (defaults to 0 for a user with
 * no config row yet).
 */
export function calendarTokenFor(userId: string, version: number = 0): string {
  return `${userId}.${sign(userId, version)}`;
}

/**
 * Returns the userId iff `token` is a valid calendar token for the user's
 * CURRENT version, else null. Async because it reads the live version so a
 * rotated (bumped) version invalidates old tokens. Constant-time signature
 * comparison; fails closed and never throws.
 */
export async function resolveCalendarToken(token: string | null | undefined): Promise<string | null> {
  return resolveSigned(token, sign);
}

/** The user a "<userId>.<signature>" token names iff its signature is `expected(userId, his current version)`, else null. */
async function resolveSigned(token: string | null | undefined, expected: (userId: string, version: number) => string): Promise<string | null> {
  // Fail closed: with no configured secret, HMAC("", ...) depends only on the
  // PUBLIC userId, so any token would be forgeable. Refuse to validate.
  if (!SECRET) return null;
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null; // no separator (or empty userId) ⇒ not our format
  const userId = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!sig) return null;

  // The user's current token version; a token signed for an older version
  // (i.e. from before a rotation) will no longer match.
  let version = 0;
  try {
    const config = await prisma.appConfig.findUnique({
      where: { userId },
      select: { calendarTokenVersion: true },
    });
    version = config?.calendarTokenVersion ?? 0;
  } catch {
    return null; // fail closed on a DB error
  }

  const want = expected(userId, version);
  // timingSafeEqual throws on length mismatch — guard first.
  if (sig.length !== want.length) return null;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want)) ? userId : null;
  } catch {
    return null;
  }
}

/**
 * A second kind of read-only token, for a reader that is not a calendar: the Obsidian export's sync on the owner's Mac
 * (`src/app/api/concepts/obsidian/route.ts`). Same format and the same revocation counter as the calendar token — renewing
 * the calendar links ends these too — but signed over "<scope>:<userId>:<version>", so neither opens the other's routes
 * and a shared calendar URL never reads the export. Like the calendar token it is no apiToken: it writes nothing.
 */
export type ReadScope = "obsidian";
const signScoped = (scope: ReadScope) => (userId: string, version: number): string =>
  crypto.createHmac("sha256", SECRET).update(`${scope}:${userId}:${version}`).digest("base64url");

/** The read-only token of `scope` for this user at his current `calendarTokenVersion`. */
export function readTokenFor(scope: ReadScope, userId: string, version: number = 0): string {
  return `${userId}.${signScoped(scope)(userId, version)}`;
}

/** The userId iff `token` is the user's current token of `scope`, else null (fails closed, never throws). */
export async function resolveReadToken(scope: ReadScope, token: string | null | undefined): Promise<string | null> {
  return resolveSigned(token, signScoped(scope));
}
