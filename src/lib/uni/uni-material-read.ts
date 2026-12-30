// Uni-Portal: the app's own „gelesen“ (owner, 2026-10-24: „Option, alles als gelesen zu markieren“) — UniMaterial.readAt
// set or cleared for some of an account's files, or for all its unread ones. Written by opening a file
// (`src/app/api/uni/file/route.ts`), opening a uni deck (`src/lib/concepts/lecture-hall-decks.ts › openDeck`) and POST
// /api/uni/read („Alle als gelesen“, a link row, the undo). App-side only: the sync never writes readAt and TraiNex never
// learns it (src/lib/uni/AGENTS.md). Server only.

import { prisma } from "@/lib/db";

/** Which files: a list of dids (a click, a module's „Alle gelesen“, an undo), or every unread file of the account. */
export type ReadSelection = { dids: string[] } | { all: true };

/** At most this many dids per request — a whole portal mirror fits (the data route reads 2 000 rows). */
export const READ_DIDS_MAX = 2000;
const DID = /^\d{1,12}$/;

/** A POST /api/uni/read body checked: exactly one of `{ dids }` (1…READ_DIDS_MAX TraiNex dids, deduplicated) or
 *  `{ all: true }`, and `read` (default true) — `false`, the undo, only with dids. Anything else → null. */
export function parseReadBody(raw: unknown): { sel: ReadSelection; read: boolean } | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const body = raw as { dids?: unknown; all?: unknown; read?: unknown };
  if (body.read !== undefined && typeof body.read !== "boolean") return null;
  const read = body.read ?? true;
  if (body.all !== undefined) {
    return body.all === true && body.dids === undefined && read ? { sel: { all: true }, read } : null;
  }
  if (!Array.isArray(body.dids) || body.dids.length === 0 || body.dids.length > READ_DIDS_MAX) return null;
  if (!body.dids.every((d): d is string => typeof d === "string" && DID.test(d))) return null;
  return { sel: { dids: [...new Set(body.dids)] }, read };
}

/**
 * Marks files read (`read`, readAt = `now`) or unread again (readAt = null) and answers the dids whose state really
 * flipped — what an undo sends back, so a file read before stays read. `{ all: true }` takes only the unread ones (bold on
 * the portal, still there, readAt null): the badge's files. A file already read keeps its first reading. One read and one
 * write, both scoped to the account (another account's did matches nothing); never a transaction, never a row-sized OR.
 */
export async function markMaterialsRead(userId: string, sel: ReadSelection, read: boolean, now: Date): Promise<{ changed: string[] }> {
  if ("dids" in sel && sel.dids.length === 0) return { changed: [] };
  const state = read ? { readAt: null } : { readAt: { not: null } };
  const scope = "all" in sel ? { isNew: true, gone: false } : { did: { in: [...new Set(sel.dids)] } };
  const rows = await prisma.uniMaterial.findMany({ where: { userId, ...scope, ...state }, select: { did: true } });
  const changed = rows.map((r) => r.did);
  if (changed.length === 0) return { changed };
  await prisma.uniMaterial.updateMany({ where: { userId, did: { in: changed }, ...state }, data: { readAt: read ? now : null } });
  return { changed };
}
