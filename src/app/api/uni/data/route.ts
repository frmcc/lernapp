export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { uniGate } from "@/lib/uni/uni-gate";
import { uniSyncRunning } from "@/lib/uni/uni-sync";
import { EVENT_LOOKBACK_MS, EVENT_TAKE } from "@/lib/uni/uni-portal-rows";

/**
 * Everything the Uni-Portal panel renders, in one read. Sizes are naturally
 * small (a course's plan, one archive tree, one inbox), so the panel gets a
 * complete snapshot instead of four waterfalling fetches.
 */
export async function GET() {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  try {
    const userId = gate.userId;
    const [account, events, materials, messages, notices] = await Promise.all([
      prisma.uniPortalAccount.findUnique({
        where: { userId },
        select: { username: true, lastSyncAt: true, lastSyncStatus: true, lastSyncSummary: true },
      }),
      prisma.uniEvent.findMany({
        where: { userId, start: { gte: new Date(Date.now() - EVENT_LOOKBACK_MS) } },
        orderBy: { start: "asc" },
        take: EVENT_TAKE,
      }),
      // A stable order only (never dateText, a "dd.mm.yyyy" string): what the views show is ordered by
      // `src/lib/concepts/lecture-hall-shelves.ts › hallShelves`.
      prisma.uniMaterial.findMany({
        where: { userId },
        orderBy: [{ folderName: "asc" }, { firstSeenAt: "desc" }, { did: "desc" }],
        take: 2000,
      }),
      prisma.uniMessage.findMany({
        where: { userId },
        orderBy: { sentAt: "desc" },
        take: 300,
      }),
      prisma.uniNotice.findMany({
        where: { userId },
        orderBy: { postedAt: "desc" },
        take: 100,
      }),
    ]);

    const schedule = events.map((e) => ({
      id: e.id, uid: e.uid, start: e.start.toISOString(), end: e.end?.toISOString() ?? null,
      title: e.title, location: e.location, description: e.description,
    }));
    const materialRows = materials.map((m) => ({
      did: m.did, folderName: m.folderName, subfolder: m.subfolder, title: m.title, filename: m.filename,
      fileType: m.fileType, sizeMb: m.sizeMb, dateText: m.dateText, uploadedBy: m.uploadedBy,
      isNew: m.isNew, readAt: m.readAt?.toISOString() ?? null, gone: m.gone, linkUrl: m.linkUrl,
    }));

    let summary: Record<string, unknown> | null = null;
    try {
      summary = account?.lastSyncSummary ? JSON.parse(account.lastSyncSummary) : null;
    } catch { /* corrupted column — panel renders without counts */ }

    return NextResponse.json({
      configured: !!account,
      username: account?.username ?? null,
      lastSyncAt: account?.lastSyncAt?.toISOString() ?? null,
      lastSyncStatus: account?.lastSyncStatus ?? null,
      summary,
      syncing: uniSyncRunning(userId),
      events: schedule,
      materials: materialRows,
      messages: messages.map((m) => ({
        mid: m.mid, subject: m.subject, sender: m.sender, senderEmail: m.senderEmail,
        dateText: m.dateText, sentAt: m.sentAt?.toISOString() ?? null, body: m.body,
        attachments: safeAttachments(m.attachments),
      })),
      notices: notices.map((n) => ({
        extId: n.extId, title: n.title, body: n.body, author: n.author,
        dateText: n.dateText, postedAt: n.postedAt?.toISOString() ?? null, gone: n.gone,
      })),
    });
  } catch (err) {
    console.error("[uni/data] failed:", err);
    return NextResponse.json({ error: "Failed to load the portal mirror" }, { status: 500 });
  }
}

function safeAttachments(json: string): { fn: string; url: string }[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is { fn: string; url: string } =>
        typeof a === "object" && a !== null &&
        typeof (a as { fn?: unknown }).fn === "string" &&
        typeof (a as { url?: unknown }).url === "string" &&
        /^https:\/\/(www\.)?trainex32\.de\//i.test((a as { url: string }).url),
    );
  } catch {
    return [];
  }
}
