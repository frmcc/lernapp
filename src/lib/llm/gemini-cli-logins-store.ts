// The Gemini-Abo login pool's bookkeeping: a call's outcome on a stored login, and the Settings › „KI“ panel's writes.
/**
 * gemini-cli-logins-store.ts — §5 of `src/lib/llm/gemini-cli-logins.ts`, moved verbatim (R17) when that
 * file reached its size cap with P9i2's quota bench. It imports the pool module, never the reverse.
 * Callers: `src/lib/llm/gemini-cli-agent.ts › geminiCliGenerate` (outcome stamps) and the admin route
 * `src/app/api/admin/cli-logins/route.ts`. Suites: test:clilogins, test:cliflow.
 */
import { prisma } from "@/lib/db";
import { BUILTIN_LOGIN_ID, invalidateGeminiCliLoginCache, openCliToken, supersedesBuiltin, type GeminiCliLogin } from "./gemini-cli-logins";

const GLOBAL_ID = "global";

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 200);

// §5 Bookkeeping

/** Stamp a call's (or a panel check's) outcome on a stored login. Best effort
 *  and never rejects — callers on the dispatch path fire and forget. The
 *  deployment's own login has no row, so nothing is written for it. */
export function recordGeminiCliLoginOutcome(
  login: { id: string },
  error: string | null,
  opts: { used?: boolean } = {},
): Promise<void> {
  if (login.id === BUILTIN_LOGIN_ID) return Promise.resolve();
  const now = new Date();
  const used = (opts.used ?? true) ? { lastUsedAt: now } : {};
  return prisma.geminiCliLogin
    .update({
      where: { id: login.id },
      data: error === null
        ? { ...used, lastOkAt: now }
        : { ...used, lastErrorAt: now, lastError: error.slice(0, 500) },
    })
    .then(
      () => {},
      (err) => console.warn(`[GeminiCLI] could not record the outcome for login ${login.id}: ${errText(err)}`),
    );
}

/** One stored login with its token decrypted — for the panel's check, which may
 *  test a paused login too. Null when there is no such row; throws when the
 *  token cannot be decrypted. */
export async function loadGeminiCliLogin(id: string): Promise<GeminiCliLogin | null> {
  const row = await prisma.geminiCliLogin.findUnique({ where: { id }, select: { id: true, email: true, tokenEnc: true, ownerUserId: true } });
  return row ? { id: row.id, email: row.email, token: openCliToken(row.tokenEnc), ownerUserId: row.ownerUserId } : null;
}

/** Reserve a login for an app account (or return it to the shared pool with
 *  null). "builtin" reserves the deployment's own login. False when there is
 *  no such login. */
export async function assignGeminiCliLogin(id: string, userId: string | null): Promise<boolean> {
  if (id === BUILTIN_LOGIN_ID) {
    await prisma.globalConfig.upsert({
      where: { id: GLOBAL_ID },
      update: { builtinLoginUserId: userId },
      create: { id: GLOBAL_ID, builtinLoginUserId: userId },
    });
    invalidateGeminiCliLoginCache();
    return true;
  }
  const updated = await prisma.geminiCliLogin.updateMany({ where: { id }, data: { ownerUserId: userId } });
  invalidateGeminiCliLoginCache();
  return updated.count === 1;
}

/** "Entfernen" (true) / "Wiederherstellen" (false) on the deployment's own
 *  login. Only the flag moves: builtinLoginUserId stays, so a restore brings
 *  the reservation back with it. */
export async function setBuiltinCliLoginRemoved(removed: boolean): Promise<void> {
  await prisma.globalConfig.upsert({
    where: { id: GLOBAL_ID },
    update: { builtinLoginRemoved: removed },
    create: { id: GLOBAL_ID, builtinLoginRemoved: removed },
  });
  invalidateGeminiCliLoginCache();
}

/** "Entfernen" on a stored login. A row with the server login's address takes
 *  that ACCOUNT with it: the flag is set first, so no read in between sees
 *  the dead env token revived. False when there is no such row. */
export async function deleteGeminiCliLogin(id: string): Promise<boolean> {
  const row = await prisma.geminiCliLogin.findUnique({ where: { id }, select: { email: true } });
  if (!row) return false;
  if (supersedesBuiltin(row.email)) await setBuiltinCliLoginRemoved(true);
  const deleted = await prisma.geminiCliLogin.deleteMany({ where: { id } });
  invalidateGeminiCliLoginCache();
  return deleted.count === 1;
}
