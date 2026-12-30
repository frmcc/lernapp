// The Uni-Portal sync (runUniSync): logs into TraiNex and mirrors its surfaces into the Uni*
// tables. Invariants: src/lib/uni/AGENTS.md.
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/platform/uni-crypto";
import {
  TrainexClient,
  TrainexError,
  parseArchive,
  parseIcs,
  parseMailDate,
  parseMailList,
  parseMailPopup,
  parseNotices,
} from "./trainex";
import { UNFILED_FOLDER, kindOfSubfolder } from "@/lib/uni/uni-material-kinds";

/**
 * The Uni-Portal sync: logs into TraiNex with the user's stored credentials
 * and mirrors the four surfaces (Stundenplan via the portal's iCal export,
 * Lernmaterial archive, Maileingang, Aktuelles) into the Uni* tables.
 *
 * Write style: sequential upserts, NEVER inside $transaction — the Prisma
 * driver adapters hold one global lock per transaction (root AGENTS.md rule 5), and a
 * ~150-row sync would block every other query app-wide for its duration.
 *
 * Deletion stance:
 *  - events: rows in the synced window that vanished from the export ARE
 *    deleted (a cancelled lecture must leave the plan);
 *  - materials & notices: never deleted, only marked `gone` (the mirror is
 *    also an archive of what the university takes down);
 *  - mails: never deleted (the portal purges them after 6 months — this
 *    table is what makes them permanent).
 */

export interface UniSyncSummary {
  events: number;
  planEmpty: boolean;
  materials: number;
  newMaterials: number;
  messages: number;
  newMessages: number;
  notices: number;
  ms: number;
}

/** How far back the schedule window reaches: cancelled events are only
 *  reconciled from here forward, older rows are history and stay. */
const SCHEDULE_LOOKBACK_MS = 7 * 24 * 3600 * 1000;

/** Mail bodies fetched per sync — a backlog drains over a few syncs instead of
 *  hammering the portal with one burst. */
const MAX_BODY_FETCHES = 25;

/* A logged-in client is ~4 round trips to build; downloads and back-to-back
 * syncs reuse it for a few minutes instead. In-process only, like the access
 * resolver's TTL caches. */
const clientCache = new Map<string, { client: TrainexClient; exp: number }>();
const CLIENT_TTL_MS = 10 * 60_000;

export function dropCachedClient(userId: string): void {
  clientCache.delete(userId);
}

export async function trainexClientFor(userId: string): Promise<TrainexClient> {
  const hit = clientCache.get(userId);
  if (hit && hit.exp > Date.now() && hit.client.authenticated) return hit.client;
  const account = await prisma.uniPortalAccount.findUnique({ where: { userId } });
  if (!account) throw new TrainexError("auth", "Kein TraiNex-Zugang hinterlegt");
  const client = new TrainexClient();
  await client.login(account.username, decryptSecret(account.passwordEnc));
  clientCache.set(userId, { client, exp: Date.now() + CLIENT_TTL_MS });
  return client;
}

/* One sync per user at a time; a second request joins the running one. */
const running = new Map<string, Promise<UniSyncSummary>>();

export function uniSyncRunning(userId: string): boolean {
  return running.has(userId);
}

export async function runUniSync(userId: string): Promise<UniSyncSummary> {
  const inFlight = running.get(userId);
  if (inFlight) return inFlight;
  const job = doSync(userId).finally(() => running.delete(userId));
  running.set(userId, job);
  return job;
}

async function doSync(userId: string): Promise<UniSyncSummary> {
  const t0 = Date.now();
  try {
    dropCachedClient(userId); // a sync always proves the credentials afresh
    const client = await trainexClientFor(userId);

    /* ── Stundenplan ─────────────────────────────────────────────────── */
    const windowStart = new Date(Date.now() - SCHEDULE_LOOKBACK_MS);
    const { ics, planEmpty } = await client.fetchScheduleIcs(windowStart);
    const events = parseIcs(ics);
    for (const ev of events) {
      await prisma.uniEvent.upsert({
        where: { userId_uid: { userId, uid: ev.uid } },
        update: { start: ev.start, end: ev.end, title: ev.title, location: ev.location, description: ev.description, syncedAt: new Date() },
        create: { userId, uid: ev.uid, start: ev.start, end: ev.end, title: ev.title, location: ev.location, description: ev.description },
      });
    }
    // Reconcile cancellations inside the window the export covers.
    await prisma.uniEvent.deleteMany({
      where: { userId, start: { gte: windowStart }, uid: { notIn: events.map((e) => e.uid) } },
    });

    /* ── Lernmaterial ────────────────────────────────────────────────── */
    const archive = await client.fetchArchivePage();
    const materials = parseArchive(archive.html);
    const knownDids = new Set(
      (await prisma.uniMaterial.findMany({ where: { userId }, select: { did: true } })).map((m) => m.did),
    );
    let newMaterials = 0;
    // readAt is the app's own „gelesen“ (src/lib/uni/AGENTS.md): never in either payload, so a sync keeps it.
    for (const m of materials) {
      if (!knownDids.has(m.did)) newMaterials++;
      await prisma.uniMaterial.upsert({
        where: { userId_did: { userId, did: m.did } },
        update: {
          folderName: m.folderName, subfolder: m.subfolder, title: m.title, filename: m.filename, fileType: m.fileType,
          sizeMb: m.sizeMb, dateText: m.dateText, uploadedBy: m.uploadedBy, isNew: m.isNew,
          linkUrl: m.linkUrl, lastSeenAt: new Date(), gone: false,
        },
        create: {
          userId, did: m.did, folderName: m.folderName, subfolder: m.subfolder, title: m.title, filename: m.filename,
          fileType: m.fileType, sizeMb: m.sizeMb, dateText: m.dateText, uploadedBy: m.uploadedBy,
          isNew: m.isNew, linkUrl: m.linkUrl,
        },
      });
    }
    if (materials.length > 0) {
      await prisma.uniMaterial.updateMany({
        where: { userId, did: { notIn: materials.map((m) => m.did) }, gone: false },
        data: { gone: true },
      });
    }

    /* ── Maileingang ─────────────────────────────────────────────────── */
    const mailPage = await client.fetchMailListPage();
    const mailRows = parseMailList(mailPage.html);
    const knownMids = new Set(
      (await prisma.uniMessage.findMany({ where: { userId }, select: { mid: true } })).map((m) => m.mid),
    );
    let newMessages = 0;
    let bodyBudget = MAX_BODY_FETCHES;
    for (const row of mailRows) {
      if (knownMids.has(row.mid)) continue;
      let body = "";
      let senderEmail = "";
      let attachments: { fn: string; url: string }[] = [];
      if (bodyBudget > 0) {
        bodyBudget--;
        try {
          const popupUrl = new URL(row.popupUrl, mailPage.finalUrl).href;
          const popup = await client.getPage(popupUrl);
          const parsed = parseMailPopup(popup.html, popup.finalUrl);
          body = parsed.body;
          senderEmail = parsed.senderEmail;
          attachments = parsed.attachments;
        } catch (err) {
          // List row still lands; the body is retried on the next sync.
          console.error(`[uni-sync] mail body ${row.mid} failed:`, err);
        }
      }
      await prisma.uniMessage.upsert({
        where: { userId_mid: { userId, mid: row.mid } },
        update: {},
        create: {
          userId, mid: row.mid, subject: row.subject, sender: row.sender, senderEmail,
          dateText: row.dateText, sentAt: parseMailDate(row.dateText), body,
          attachments: JSON.stringify(attachments),
        },
      });
      newMessages++;
    }
    // Bodies that failed on an earlier sync (empty) get another chance.
    if (bodyBudget > 0) {
      const missing = await prisma.uniMessage.findMany({
        where: { userId, body: "" },
        select: { mid: true },
        take: bodyBudget,
      });
      const rowByMid = new Map(mailRows.map((r) => [r.mid, r]));
      for (const { mid } of missing) {
        const row = rowByMid.get(mid);
        if (!row) continue; // scrolled off the list — content likely purged
        try {
          const popup = await client.getPage(new URL(row.popupUrl, mailPage.finalUrl).href);
          const parsed = parseMailPopup(popup.html, popup.finalUrl);
          if (parsed.body) {
            await prisma.uniMessage.update({
              where: { userId_mid: { userId, mid } },
              data: { body: parsed.body, senderEmail: parsed.senderEmail, attachments: JSON.stringify(parsed.attachments) },
            });
          }
        } catch (err) {
          console.error(`[uni-sync] mail body retry ${mid} failed:`, err);
        }
      }
    }

    /* ── Aktuelles ───────────────────────────────────────────────────── */
    const noticesPage = await client.fetchNoticesPage();
    const notices = parseNotices(noticesPage.html);
    for (const n of notices) {
      await prisma.uniNotice.upsert({
        where: { userId_extId: { userId, extId: n.extId } },
        update: { title: n.title, body: n.body, author: n.author, dateText: n.dateText, postedAt: n.postedAt, lastSeenAt: new Date(), gone: false },
        create: { userId, extId: n.extId, title: n.title, body: n.body, author: n.author, dateText: n.dateText, postedAt: n.postedAt },
      });
    }
    if (notices.length > 0) {
      await prisma.uniNotice.updateMany({
        where: { userId, extId: { notIn: notices.map((n) => n.extId) }, gone: false },
        data: { gone: true },
      });
    }

    const summary: UniSyncSummary = {
      events: events.length,
      planEmpty,
      materials: materials.length,
      newMaterials,
      messages: mailRows.length,
      newMessages,
      notices: notices.length,
      ms: Date.now() - t0,
    };
    await prisma.uniPortalAccount.update({
      where: { userId },
      data: { lastSyncAt: new Date(), lastSyncStatus: "ok", lastSyncSummary: JSON.stringify(summary) },
    });
    console.log(`[uni-sync] ${userId}: ok in ${summary.ms}ms — ${summary.events} events, ${summary.materials} materials (${summary.newMaterials} new; ${folderCounts(materials)}; subfolders ${subfolderKinds(materials)}), ${summary.messages} mails (${summary.newMessages} new), ${summary.notices} notices`);
    return summary;
  } catch (err) {
    const message = err instanceof TrainexError ? err.message : "Synchronisierung fehlgeschlagen";
    console.error(`[uni-sync] ${userId} failed:`, err);
    await prisma.uniPortalAccount
      .update({ where: { userId }, data: { lastSyncStatus: message } })
      .catch(() => undefined); // account row may not exist (yet)
    throw err;
  }
}

/** How many folders the page named, and how many files it named none for (`uni-material-kinds.ts › UNFILED_FOLDER`: more than a
 *  handful means the archive's markup moved) — counts only, no names. */
function folderCounts(materials: readonly { folderName: string }[]): string {
  const unfiled = materials.filter((m) => m.folderName === UNFILED_FOLDER).length;
  return `folders ${new Set(materials.map((m) => m.folderName)).size}, unfiled ${unfiled}`;
}

/** The parsed files by their subfolder's kind ("lecture 30, seminar 12, none 40") — the log line's check that the real
 *  archive names its subfolders the way the kind rules expect; counts only, no names. */
function subfolderKinds(materials: readonly { subfolder: string }[]): string {
  const counts = new Map<string, number>();
  for (const m of materials) {
    const kind = kindOfSubfolder(m.subfolder) ?? (m.subfolder ? "other" : "none");
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${k} ${n}`).join(", ") || "none";
}
