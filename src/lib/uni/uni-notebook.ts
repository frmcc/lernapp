// NotebookLM notebooks built from mirrored Uni-Portal material (resolveTarget, resolveOrgTarget, buildNotebook).
// Callers: api/uni/notebook, api/uni/data.
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { createNotebook, deleteNotebook, uploadFile, type NlmTarget } from "@/lib/notebooklm/notebooklm";
import { nlmEndpointForUser } from "@/lib/notebooklm/notebooklm-endpoint";
import { fetchUniMaterial } from "./uni-material-fetch";
import { isQuizableMaterial } from "./uni-material-types";
import { ORG_SCOPE_KEY } from "./uni-portal-rows";

/**
 * NotebookLM notebooks made from mirrored Uni-Portal material.
 *
 * One button per module card, and one for the whole drawer „Organisatorisches“
 * (scope "org": every organisational file in ONE notebook, owner 2026-11-25); a
 * file's own notebook from before keeps its link. A press creates a notebook,
 * names it after the folder, the drawer or the document, uploads the files and
 * then shows a link. When the folder later gains or changes material the link
 * turns back into "make a new one" — that promise is the reason for
 * `sourceSignature` below.
 *
 * The old notebook is never deleted. It is the owner's own Google account, the
 * notebook may carry their notes and chats by then, and a feature that quietly
 * throws that away to "refresh" would be the wrong kind of clever.
 */

export type NotebookScope = "folder" | "material" | "org";
/** NotebookLM's own limit of sources per notebook on the owner's plan (Pro; the free plan stops at 50). A scope with more
 *  usable files takes the newest this many: the rest would only fail one by one after a portal download each. */
export const NLM_MAX_SOURCES = 300;

/** A file of the drawer „Organisatorisches“ as the shelves engine places it
 *  (`src/lib/concepts/lecture-hall-shelves.ts › hallOrgSources`, the same shape): `folder` its shelf title, `day` its
 *  portal date ("YYYY-MM-DD"). */
export interface OrgSource { did: string; folder: string; day: string | null }

/** Materials that can go into a notebook: real files only, no LINK rows, and
 *  nothing the portal has taken down. */
function usable<T extends { fileType: string; linkUrl: string | null; gone: boolean }>(rows: T[]): T[] {
  return rows.filter((m) => !m.gone && !m.linkUrl && isQuizableMaterial(m.fileType));
}

/**
 * The identity of a notebook's source set.
 *
 * Built ONLY from durable fields: the portal's file id, the date it prints and
 * the size. Deliberately NOT `lastSeenAt` (rewritten for every row on every
 * sync — it would make every notebook stale within the hour) and NOT `isNew`
 * (the portal's unread flag, which flips as soon as the file is opened in
 * TraiNex — that is a fact about reading, not about content).
 */
export function sourceSignature(rows: { did: string; dateText: string; sizeMb: number | null }[]): string {
  const parts = rows
    .map((m) => `${m.did}:${m.dateText}:${m.sizeMb ?? ""}`)
    .sort();
  return createHash("sha1").update(parts.join("|")).digest("hex");
}

/** The org scope's sources: the usable rows among `org`, in its order (the drawer's); past NLM_MAX_SOURCES the newest
 *  by portal date win, the order stays. `total` counts the usable rows before that cut. */
function orgRows<T extends { did: string; fileType: string; linkUrl: string | null; gone: boolean }>(
  materials: readonly T[], org: readonly OrgSource[],
): { rows: T[]; total: number } {
  const byDid = new Map(materials.map((m) => [m.did, m]));
  const rows = usable(org.flatMap((o) => byDid.get(o.did) ?? []));
  if (rows.length <= NLM_MAX_SOURCES) return { rows, total: rows.length };
  const day = new Map(org.map((o) => [o.did, o.day ?? ""]));
  const keep = new Set([...rows].sort((a, b) => (day.get(b.did) ?? "").localeCompare(day.get(a.did) ?? "")).slice(0, NLM_MAX_SOURCES).map((m) => m.did));
  return { rows: rows.filter((m) => keep.has(m.did)), total: rows.length };
}

/** The signature a notebook for this scope WOULD have right now, computed
 *  from rows the caller already holds (the data route has all of them, so it
 *  answers staleness without a single extra query). Null when the scope has no
 *  usable sources left at all. The org scope reads `org`, the drawer's files
 *  (`hallOrgSources`). */
export function currentSignature(
  materials: { did: string; folderName: string; dateText: string; sizeMb: number | null; fileType: string; linkUrl: string | null; gone: boolean }[],
  scope: NotebookScope,
  scopeKey: string,
  org: readonly OrgSource[] = [],
): string | null {
  const rows = scope === "org" ? orgRows(materials, org).rows
    : usable(scope === "folder"
      ? materials.filter((m) => m.folderName === scopeKey)
      : materials.filter((m) => m.did === scopeKey));
  return rows.length ? sourceSignature(rows) : null;
}

export interface NotebookTarget {
  scope: NotebookScope;
  scopeKey: string;
  title: string;
  dids: string[];
  signature: string;
  /** Usable files before the NLM_MAX_SOURCES cut (= dids.length unless it cut). */
  total: number;
  /** The org scope: a file's folder, put in front of its source name — one notebook of sixteen folders lists „Prüfungswesen
   *  – Antrag.pdf“, not a bare „Antrag.pdf“. */
  folderOf?: Record<string, string>;
}

/** Resolve what a button press should put in a notebook, or null when there is
 *  nothing usable behind it. */
export async function resolveTarget(userId: string, scope: NotebookScope, scopeKey: string): Promise<NotebookTarget | null> {
  if (scope === "folder") {
    const rows = usable(await prisma.uniMaterial.findMany({
      where: { userId, folderName: scopeKey },
      select: { did: true, dateText: true, sizeMb: true, fileType: true, linkUrl: true, gone: true },
    }));
    if (rows.length === 0) return null;
    return { scope, scopeKey, title: scopeKey, dids: rows.map((r) => r.did), signature: sourceSignature(rows), total: rows.length };
  }
  const row = await prisma.uniMaterial.findFirst({
    where: { userId, did: scopeKey },
    select: { did: true, title: true, dateText: true, sizeMb: true, fileType: true, linkUrl: true, gone: true },
  });
  if (!row || usable([row]).length === 0) return null;
  return { scope, scopeKey, title: row.title, dids: [row.did], signature: sourceSignature([row]), total: 1 };
}

/** The drawer „Organisatorisches“ as one notebook: `org` is its files in drawer order (the route reads them with
 *  `hallOrgSources`), `title` the drawer's name in the user's language. Null when none of them is usable. */
export async function resolveOrgTarget(userId: string, org: readonly OrgSource[], title: string): Promise<NotebookTarget | null> {
  if (org.length === 0) return null;
  const materials = await prisma.uniMaterial.findMany({
    where: { userId, did: { in: org.map((o) => o.did) } },
    select: { did: true, dateText: true, sizeMb: true, fileType: true, linkUrl: true, gone: true },
  });
  const { rows, total } = orgRows(materials, org);
  if (rows.length === 0) return null;
  const folderOf = Object.fromEntries(org.map((o) => [o.did, o.folder]));
  return { scope: "org", scopeKey: ORG_SCOPE_KEY, title, dids: rows.map((r) => r.did), signature: sourceSignature(rows), total, folderOf };
}

/** A source's name in NotebookLM: the portal's file name, in the org scope behind its folder; no path separators. */
function sourceName(target: NotebookTarget, did: string, filename: string): string {
  const folder = target.folderOf?.[did];
  return (folder ? `${folder} – ${filename}` : filename).replace(/[\\/]+/g, "-");
}

/** NotebookLM's own title limit is generous, but a folder name plus a prefix
 *  can still run long; the podcast path truncates at 50 for the same reason. */
function notebookTitle(target: NotebookTarget): string {
  const base = target.scope === "material" ? target.title : `Uni · ${target.title}`;
  return base.length > 80 ? base.slice(0, 79) + "…" : base;
}

/**
 * Create the notebook and fill it. Long-running (one upload per file, each
 * through the portal and then into NotebookLM), so callers run it detached and
 * the UI watches the row.
 *
 * Failure stance: the notebook is created FIRST and stored immediately, so a
 * half-filled notebook is still reachable rather than orphaned in the owner's
 * Google account with no link anywhere. Individual files that fail are counted
 * and named in `error`, and the row still ends up `ready` as long as at least
 * one source made it — a folder where one PDF is broken should not lose the
 * other sixteen.
 */
export async function buildNotebook(userId: string, target: NotebookTarget, rowId: string): Promise<void> {
  const ep: NlmTarget = (await nlmEndpointForUser(userId)) ?? undefined;
  const failed: string[] = [];
  let uploaded = 0;
  try {
    const notebookId = await createNotebook(notebookTitle(target), ep);
    const notebookUrl = `https://notebooklm.google.com/notebook/${notebookId}`;
    // Stored before the uploads: from here on the notebook exists and is
    // findable even if the rest of this run dies.
    await prisma.uniNotebook.update({ where: { id: rowId }, data: { notebookId, notebookUrl } });

    for (const did of target.dids) {
      try {
        const file = await fetchUniMaterial(userId, did, { forQuiz: true });
        await uploadFile(notebookId, "", file.buffer, sourceName(target, did, file.filename), ep);
        uploaded++;
        // Progress on the row: the panel shows it, and each write moves `updatedAt`, which the route's re-press guard and
        // the tick gate's keep-alive (`src/lib/team/team-tick-gate.ts › UNI_NOTEBOOK_LIVE_MS`) read — an org notebook of
        // a hundred files runs well past either window measured from its start.
        await prisma.uniNotebook.update({ where: { id: rowId }, data: { sourceCount: uploaded } }).catch(() => undefined);
      } catch (err) {
        const name = err instanceof Error ? err.message : String(err);
        console.error(`[uni-notebook] source ${did} failed:`, name);
        failed.push(did);
      }
    }

    if (uploaded === 0) {
      // Nothing made it in: remove the empty shell rather than leaving a
      // titled, sourceless notebook behind in the owner's Google account.
      // Only ever in this branch — a notebook with even one source stays.
      await deleteNotebook(notebookId, ep).catch(() => undefined);
      await prisma.uniNotebook.update({ where: { id: rowId }, data: { notebookId: null, notebookUrl: null } }).catch(() => undefined);
      throw new Error(
        target.dids.length === 1
          ? "Die Datei konnte nicht in das Notebook geladen werden"
          : `Keine der ${target.dids.length} Dateien konnte in das Notebook geladen werden`,
      );
    }
    await prisma.uniNotebook.update({
      where: { id: rowId },
      data: {
        status: "ready",
        sourceCount: uploaded,
        completedAt: new Date(),
        error: failed.length ? `${failed.length} von ${target.dids.length} Dateien konnten nicht geladen werden` : null,
      },
    });
    console.log(`[uni-notebook] ${target.scope} "${target.scopeKey}": ${uploaded}/${target.dids.length} sources`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Notebook konnte nicht erstellt werden";
    console.error(`[uni-notebook] ${target.scope} "${target.scopeKey}" failed:`, err);
    await prisma.uniNotebook
      .update({ where: { id: rowId }, data: { status: "error", error: message, sourceCount: uploaded } })
      .catch(() => undefined);
  }
}
