// The Prisma client singleton (prisma): libSQL (Turso) when TURSO_DATABASE_URL is set,
// better-sqlite3 on ./dev.db otherwise. Built at module load.
import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

// Use a singleton pattern for the Prisma client
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

function createPrismaClient(): PrismaClient {
  // Production / Turso: use the libSQL driver adapter.
  if (process.env.TURSO_DATABASE_URL) {
    const adapter = new PrismaLibSql({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
      fetch: turnFirstFetch(globalThis.fetch),
    });
    return new PrismaClient({ adapter });
  }

  // Local development: file-backed SQLite via the better-sqlite3 adapter.
  // Prisma 7 removed the datasource `url` from the schema, so an adapter must be
  // supplied on EVERY path — a bare `new PrismaClient()` can no longer connect.
  // Default to ./dev.db when DATABASE_URL is unset (e.g. during `next build`
  // page-data collection, which imports this module but never queries), so
  // construction never throws at build time.
  const fileUrl = process.env.DATABASE_URL?.startsWith("file:")
    ? process.env.DATABASE_URL
    : "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url: fileUrl });
  return new PrismaClient({ adapter });
}

/** The event loop standing this long counts as held: the next queries let it turn first (`turnFirstFetch`). */
export const LOOP_GAP_MS = 250;

/**
 * Turso is reached over HTTP on kept-alive sockets, and it closes a socket that stays idle. While a long synchronous pass
 * holds the event loop, nothing reads that close: the next query is written onto the dead socket and fails with
 * „TypeError: fetch failed“ (cause `SocketError: other side closed`, `UND_ERR_SOCKET`) — a POST is never retried. Prod,
 * 2026-11-24: the day planner (~8 s of date conversions) failed profiles and deck reads; 2026-11-25/26: the team's item
 * reducers (7–11 s over a large module's lexicon) failed on every retry, and four uploads ended degraded with items missing.
 *
 * So the client's fetch knows when the loop stood: a heartbeat every third of `gapMs` (an unref'd timer; it cannot beat
 * while the loop is held). A query waits one full turn of the loop — a timer, then its I/O phase, where a closed socket is
 * noticed, then `setImmediate` — when the heartbeat is overdue by `gapMs` (the pass has only just ended), or when a held
 * stretch was counted and no query has turned the loop since: that second case is every OTHER request of the process,
 * whose answer arrived during the stretch and is read after it („[concepts/deck] read failed“ beside the team's lines).
 * Then it goes out, on a live or a fresh socket. One immediate alone is not enough (it runs before the next I/O phase); a
 * query while the loop turns freely never waits. The same turn inside a reducer's own long pass:
 * `src/lib/team/team-pace.ts › paced`. Suite: teamstall (tests/test-team-reduce-stall.ts).
 */
export function turnFirstFetch(inner: typeof fetch, gapMs: number = LOOP_GAP_MS): typeof fetch {
  let beat = Date.now(), held = 0, turned = 0;
  const pulse: { unref?: () => void } = setInterval(() => {
    const now = Date.now();
    if (now - beat > gapMs) held++;
    beat = now;
  }, Math.max(10, Math.floor(gapMs / 3)));
  pulse.unref?.();
  return async (input, init) => {
    while (Date.now() - beat > gapMs || held !== turned) {
      await new Promise<void>((resolve) => { setTimeout(() => setImmediate(resolve), 0); });
      turned = held;
    }
    return inner(input, init);
  };
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * Whether a write failed on a unique index — "the row is there already". better-sqlite3 surfaces it as Prisma's P2002;
 * Turso over libSQL does not: its constraint error arrives as a DriverAdapterError with `extendedCode` 1 and no Prisma
 * code (prod, 2026-10-16: every team tick for the owner failed on a re-enqueued task key since 2026-10-15), so the
 * message is read too.
 */
export function isUniqueViolation(err: unknown): boolean {
  return isConstraintViolation(err, "P2002", /UNIQUE constraint failed/i);
}

/**
 * Whether a write failed on a foreign key — "its parent row is gone" (a lecture deleted meanwhile). better-sqlite3
 * surfaces it as Prisma's P2003; Turso over libSQL sends the same raw DriverAdapterError as for a unique index
 * (`isUniqueViolation`), so the message is read too.
 */
export function isForeignKeyViolation(err: unknown): boolean {
  return isConstraintViolation(err, "P2003", /FOREIGN KEY constraint failed/i);
}

/**
 * Turso refuses an expression tree deeper than 100 ("Expression tree is too large (maximum depth 100)"); local SQLite allows
 * 1000, so no suite sees it. An OR of n terms is about n deep, an IN list is flat (prod, 2026-10-20: about 100 picture facts
 * in one OR failed every day-view read — the desk, profiles, the library's exam rows). A data-sized OR goes out in parts.
 */
export const OR_TERMS_MAX = 50;

/** One read per part of at most OR_TERMS_MAX terms, one after another, the rows in part order; no read for no terms. A row
 *  that terms of two parts match comes twice, and no orderBy or take holds across parts. */
export async function readOrParts<T, R>(terms: readonly T[], read: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const rows: R[] = [];
  for (let i = 0; i < terms.length; i += OR_TERMS_MAX) rows.push(...(await read(terms.slice(i, i + OR_TERMS_MAX))));
  return rows;
}

/** Prisma's code, or the SQLite text a driver error carries on itself or its cause (Turso sends no Prisma code). */
function isConstraintViolation(err: unknown, prismaCode: string, sqliteText: RegExp): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown; cause?: { originalMessage?: unknown; message?: unknown } | null };
  if (e.code === prismaCode) return true;
  const texts = [e.message, e.cause?.originalMessage, e.cause?.message].filter((t): t is string => typeof t === "string");
  return texts.some((t) => sqliteText.test(t));
}
