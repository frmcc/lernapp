// reviews · the read-only key of a scope (readTokenFor, resolveReadToken): the Obsidian export's; the secret is snapshotted at module load.
import crypto from "crypto";
import { prisma } from "@/lib/db";

/**
 * A stateless, READ-ONLY, REVOCABLE key for a reader that sends no session cookie: the Obsidian export's sync and
 * plugin (`src/app/api/concepts/obsidian/route.ts`). It is no `apiToken`: it writes nothing and opens only the routes
 * that ask for its scope.
 *
 * An HMAC of "<scope>:<userId>:<version>", so bumping AppConfig.calendarTokenVersion ends every key handed out before
 * (the column keeps its name from the calendar feeds, which this copy does not have).
 *
 * Format: "<userId>.<base64url-hmac>". userIds are cuids (no "."), the signature is base64url (no "."), so the single
 * "." is an unambiguous separator.
 */
const SECRET =
  process.env.CALENDAR_TOKEN_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  process.env.AUTH_SECRET ||
  "";

export type ReadScope = "obsidian";
const sign = (scope: ReadScope, userId: string, version: number): string =>
  crypto.createHmac("sha256", SECRET).update(`${scope}:${userId}:${version}`).digest("base64url");

/** The read-only key of `scope` for this user at his current `calendarTokenVersion`. */
export function readTokenFor(scope: ReadScope, userId: string, version: number = 0): string {
  return `${userId}.${sign(scope, userId, version)}`;
}

/** The userId iff `token` is the user's CURRENT key of `scope`, else null. Reads the live version, compares in constant
 *  time, fails closed and never throws. */
export async function resolveReadToken(scope: ReadScope, token: string | null | undefined): Promise<string | null> {
  // Fail closed: with no configured secret, HMAC("", ...) depends only on the
  // PUBLIC userId, so any token would be forgeable. Refuse to validate.
  if (!SECRET) return null;
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null; // no separator (or empty userId) ⇒ not our format
  const userId = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!sig) return null;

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

  const want = sign(scope, userId, version);
  // timingSafeEqual throws on length mismatch — guard first.
  if (sig.length !== want.length) return null;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want)) ? userId : null;
  } catch {
    return null;
  }
}
