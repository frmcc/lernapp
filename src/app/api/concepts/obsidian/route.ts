export const dynamic = "force-dynamic";

/**
 * His Konzept-Lernen as notes for an Obsidian vault (`src/lib/concepts/obsidian-export.ts`): `scripts/sync-obsidian.ts` on
 * his Mac asks for the index, then for each lecture, and writes the files.
 *
 *   GET /api/concepts/obsidian                  → ObsidianIndex: the start note, the timeline, the module notes, his lectures
 *   GET /api/concepts/obsidian?lecture=<id>     → ObsidianLecture: that lecture's note and its concepts' notes
 *   GET /api/concepts/obsidian?connect          → the read-only key for the script, as plain text — session only
 *   GET /api/concepts/obsidian?plugin           → the Obsidian plugin as a zip, his key inside — session only
 *   GET /api/concepts/obsidian?plugin=vault     → a starter vault with the plugin installed, as a zip — session only
 *
 * Auth: Bearer read-only key (`src/lib/reviews/calendar-token.ts › readTokenFor`, scope "obsidian": it opens this route and
 * nothing else, writes nothing, and ends when his `calendarTokenVersion` is raised) or the session — else 401; the `concepts`
 * grant — else 403; a lecture that is not his answers 404. `?connect` is how the script's setup gets its key: he opens it
 * signed in and copies the line; a request that came with a key never gets one.
 * `?plugin` is the same for a device without a shell (`src/lib/concepts/obsidian-plugin.ts`): the plugin syncs inside
 * Obsidian, on a phone too, and its download carries the app's address and the key, so nothing is typed there.
 * Read-only: no row is written, no run starts, no model is called. A lecture costs what opening it in the Bibliothek
 * costs. The script holds this URL: it is frozen (`src/app/api/AGENTS.md`).
 */
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { obsidianIndex, obsidianLecture } from "@/lib/concepts/obsidian-export";
import { pluginZip } from "@/lib/concepts/obsidian-plugin";
import { readTokenFor, resolveReadToken } from "@/lib/reviews/calendar-token";

/** A lecture id is a cuid; longer than any, short enough to bound the query. */
const ID_MAX = 100;
const PRIVATE = { "Cache-Control": "private, no-store" };

/** A request that presents a key is that key's or nobody's (an unknown one never falls back to a session); without one
 *  it is the signed-in user's. */
async function resolveUser(req: NextRequest): Promise<{ userId: string; bySession: boolean } | null> {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) {
    const userId = await resolveReadToken("obsidian", header.slice(7).trim());
    return userId ? { userId, bySession: false } : null;
  }
  const session = await getServerSession(authOptions);
  return session?.user?.id ? { userId: session.user.id, bySession: true } : null;
}

/** The address his devices reach the app at: the deployment's own (`NEXTAUTH_URL`), else what the proxy forwarded. */
function publicOrigin(req: NextRequest): string {
  const own = (process.env.NEXTAUTH_URL ?? "").trim().replace(/\/+$/, "");
  if (own) return own;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return host ? `${req.headers.get("x-forwarded-proto") ?? "https"}://${host}` : req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  const who = await resolveUser(req);
  if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { userId } = who;
  if (!(await accessForUser(userId)).concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  const params = req.nextUrl.searchParams, lecture = params.get("lecture");
  try {
    if (params.has("connect") || params.has("plugin")) {
      if (!who.bySession) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const config = await prisma.appConfig.findUnique({ where: { userId }, select: { calendarTokenVersion: true, language: true } });
      const key = readTokenFor("obsidian", userId, config?.calendarTokenVersion ?? 0);
      if (params.has("connect")) return new NextResponse(`${key}\n`, { headers: { ...PRIVATE, "Content-Type": "text/plain; charset=utf-8" } });
      const vault = params.get("plugin") === "vault";
      const zip = await pluginZip(vault ? "vault" : "plugin", { server: publicOrigin(req), key, german: config?.language !== "english" });
      return new NextResponse(new Uint8Array(zip), { headers: { ...PRIVATE, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${vault ? "Lernkarte" : "lernen-sync"}.zip"` } });
    }
    if (lecture === null) return NextResponse.json(await obsidianIndex(userId), { headers: PRIVATE });
    const found = lecture.length > 0 && lecture.length <= ID_MAX ? await obsidianLecture(userId, lecture) : null;
    return found ? NextResponse.json(found, { headers: PRIVATE }) : NextResponse.json({ error: "Not Found" }, { status: 404 });
  } catch (err) {
    console.error("[concepts/obsidian] read failed:", err);
    return NextResponse.json({ error: "Failed to read the export" }, { status: 500 });
  }
}
