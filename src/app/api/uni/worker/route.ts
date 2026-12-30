export const dynamic = "force-dynamic";
export const maxDuration = 600;

import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { TrainexClient, TrainexError } from "@/lib/uni/trainex";
import { runUniSync, trainexClientFor, dropCachedClient } from "@/lib/uni/uni-sync";
import { encryptSecret } from "@/lib/platform/uni-crypto";

/**
 * The Uni-Portal's machine endpoint: the hourly sweep of the server's own cron
 * (scripts/vps-crontab › uni-portal-sync), which mirrors every connected
 * account. Its other actions (sync, verify, connect, file) served the original
 * project's second service and have no caller in this copy.
 *
 * Cloudflare in front of TraiNex refuses some datacentres (measured by the
 * original: only Google's Frankfurt passed); where it refuses this server too,
 * a sweep ends as `blocked` (docs/flat-rate-server.md).
 *
 * Auth is the repo's machine-endpoint pattern (api/library/daily): one bearer
 * secret, timing-safe, fails CLOSED when unset — an unset secret means this
 * endpoint is off, never open.
 */

function authorized(req: NextRequest): boolean {
  const secret = process.env.UNI_SYNC_SECRET?.trim();
  if (!secret) return false; // unset secret = endpoint off, never open
  const got = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim());
  const want = Buffer.from(secret);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Mirrors older than this are refreshed by the scheduled run.
 *
 *  DELIBERATELY UNDER THE SCHEDULE INTERVAL. Cloud Scheduler fires
 *  `uni-portal-sync` hourly at a fixed minute (:07) and a scrape takes ~9-10s,
 *  so `lastSyncAt` always lands a few seconds AFTER the minute the next sweep
 *  starts. At exactly 60 min the comparison lost that race every time: measured
 *  over 24h of production logs, the sweep alternated 1-of-1 / 0-of-1 and the
 *  mirror actually refreshed every TWO hours, not every one. The bar has to sit
 *  below the interval by more than one run's duration. */
const BASELINE_MS = 50 * 60_000;

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    /* Cloud Scheduler may send an empty body — defaults to the sweep. */
  }
  const action = typeof body.action === "string" ? body.action : "sync";

  try {
    /* ── verify: prove credentials before the main service stores them ── */
    if (action === "verify") {
      const username = typeof body.username === "string" ? body.username : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!username || !password) {
        return NextResponse.json({ error: "username and password required" }, { status: 400 });
      }
      try {
        await new TrainexClient().login(username, password);
        return NextResponse.json({ ok: true });
      } catch (err) {
        const code = err instanceof TrainexError ? err.code : "network";
        return NextResponse.json({ ok: false, code, error: err instanceof Error ? err.message : "failed" });
      }
    }

    /* ── connect: verify AND store, so the deployed app can onboard ── */
    if (action === "connect") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      const username = typeof body.username === "string" ? body.username : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!userId || !username || !password) {
        return NextResponse.json({ error: "userId, username and password required" }, { status: 400 });
      }
      try {
        await new TrainexClient().login(username, password);
      } catch (err) {
        const code = err instanceof TrainexError ? err.code : "network";
        return NextResponse.json({ ok: false, code, error: err instanceof Error ? err.message : "failed" });
      }
      await prisma.uniPortalAccount.upsert({
        where: { userId },
        update: { username, passwordEnc: encryptSecret(password), lastSyncStatus: null },
        create: { userId, username, passwordEnc: encryptSecret(password) },
      });
      dropCachedClient(userId);
      return NextResponse.json({ ok: true });
    }

    /* ── file: stream one material or mail attachment back ── */
    if (action === "file") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      const did = typeof body.did === "string" ? body.did : "";
      const url = typeof body.url === "string" ? body.url : "";
      if (!userId || (!did && !url)) {
        return NextResponse.json({ error: "userId and did|url required" }, { status: 400 });
      }
      const fetchOnce = async () => {
        const client = await trainexClientFor(userId);
        if (did) {
          const resolved = await client.resolveMaterialUrl(did);
          if (!resolved) throw new TrainexError("parse", "Die Datei ist im Portal nicht mehr verlinkt");
          return client.downloadBinary(resolved.url, resolved.referer);
        }
        // Attachment URLs are validated by the CALLER against that user's own
        // synced mails; this side only accepts portal hosts.
        if (!/^https:\/\/(www\.)?trainex32\.de\//i.test(url)) {
          throw new TrainexError("parse", "Ungültige Datei-URL");
        }
        return client.downloadBinary(url);
      };
      let file: { buffer: Buffer; contentType: string };
      try {
        file = await fetchOnce();
      } catch (err) {
        if (err instanceof TrainexError && err.code === "session") {
          dropCachedClient(userId);
          file = await fetchOnce();
        } else {
          throw err;
        }
      }
      return new Response(new Uint8Array(file.buffer), {
        headers: {
          "Content-Type": file.contentType,
          "Cache-Control": "private, no-store",
        },
      });
    }

    /* ── sync: one account, or a sweep of everything due ── */
    if (action === "sync") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      if (userId) {
        const summary = await runUniSync(userId);
        return NextResponse.json({ ok: true, summary });
      }
      // Sweep (Cloud Scheduler): every account whose mirror is stale or that
      // asked for a sync the main service could not serve itself.
      const accounts = await prisma.uniPortalAccount.findMany({
        select: { userId: true, lastSyncAt: true, syncRequestedAt: true },
      });
      const force = body.force === true;
      const results: { userId: string; ok: boolean; detail: string }[] = [];
      for (const a of accounts) {
        const last = a.lastSyncAt?.getTime() ?? 0;
        const pending = !!a.syncRequestedAt && a.syncRequestedAt.getTime() > last;
        if (!force && !pending && Date.now() - last < BASELINE_MS) continue;
        try {
          const s = await runUniSync(a.userId);
          results.push({ userId: a.userId, ok: true, detail: `${s.events}/${s.materials}/${s.messages}/${s.notices} in ${s.ms}ms` });
        } catch (err) {
          results.push({ userId: a.userId, ok: false, detail: err instanceof Error ? err.message : "failed" });
        }
      }
      console.log(`[uni/worker] sweep: ${results.length} of ${accounts.length} account(s) synced`);
      return NextResponse.json({ ok: true, synced: results.length, accounts: accounts.length, results });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("[uni/worker] failed:", err);
    if (err instanceof TrainexError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.code === "auth" ? 400 : 502 });
    }
    return NextResponse.json({ error: "Worker failed" }, { status: 500 });
  }
}

/** Health probe — says whether the secret is configured, nothing more. */
export async function GET() {
  return NextResponse.json({ worker: "uni", configured: !!process.env.UNI_SYNC_SECRET?.trim() });
}
