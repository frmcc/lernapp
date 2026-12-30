// ops · the Mac-side Uni-Portal fallback sync agent (npm run uni:agent)
/**
 * The Mac-side Uni-Portal sync agent — the FALLBACK counterpart to delegated
 * syncs, not the design. The server scrapes TraiNex directly. Only when that attempt
 * is blocked (egress Cloudflare challenges) does the app MARK the wish instead
 * (syncRequestedAt, written by POST /api/uni/sync); this
 * long-running loop, on residential egress, fulfils it:
 *
 *   - every POLL it serves pending requests (syncRequestedAt > lastSyncAt) —
 *     that is the in-app sync button and the open-the-tab freshness trigger;
 *   - independently it re-syncs any account whose mirror is older than
 *     BASELINE (the "hourly" schedule);
 *   - a failing account backs off for 5 minutes instead of hammering the
 *     portal once per poll.
 *
 * Runs against whatever database .env names (prod Turso in practice). Meant
 * to live under launchd with KeepAlive; a plist of your own in ~/Library/
 * LaunchAgents starts it. Manual run: npm run uni:agent
 */
import { config as loadEnv } from "dotenv";
loadEnv();

const POLL_MS = 60_000;
const BASELINE_MS = 60 * 60_000;
const FAIL_BACKOFF_MS = 5 * 60_000;

const ts = () => new Date().toISOString().slice(0, 19).replace("T", " ");

async function main() {
  // Dynamic imports AFTER loadEnv — src/lib/db picks its adapter at load time.
  const { prisma } = await import("../src/lib/db");
  const { runUniSync } = await import("../src/lib/uni/uni-sync");

  console.log(`[${ts()}] uni-sync-agent up — poll ${POLL_MS / 1000}s, baseline ${BASELINE_MS / 60000}min`);
  let stop = false;
  process.on("SIGTERM", () => { stop = true; });
  process.on("SIGINT", () => { stop = true; });

  const nextTryAt = new Map<string, number>();
  let announcedIdle = false;

  while (!stop) {
    try {
      const accounts = await prisma.uniPortalAccount.findMany({
        select: { userId: true, lastSyncAt: true, syncRequestedAt: true, user: { select: { email: true } } },
      });
      if (accounts.length === 0) {
        if (!announcedIdle) {
          console.log(`[${ts()}] no TraiNex account stored yet — waiting (connect one with: npm run uni:connect)`);
          announcedIdle = true;
        }
      }
      for (const a of accounts) {
        const last = a.lastSyncAt?.getTime() ?? 0;
        const pending = !!a.syncRequestedAt && a.syncRequestedAt.getTime() > last;
        const stale = Date.now() - last > BASELINE_MS;
        if (!pending && !stale) continue;
        if ((nextTryAt.get(a.userId) ?? 0) > Date.now()) continue;
        try {
          const s = await runUniSync(a.userId);
          nextTryAt.delete(a.userId);
          console.log(
            `[${ts()}] ✓ ${a.user.email} (${pending ? "angefordert" : "Baseline"}): ` +
            `${s.events} Termine${s.planEmpty ? " (Plan im Portal leer)" : ""}, ${s.materials} Materialien (${s.newMaterials} neu), ` +
            `${s.messages} Mails (${s.newMessages} neu), ${s.notices} Aushänge — ${s.ms}ms`,
          );
        } catch (err) {
          nextTryAt.set(a.userId, Date.now() + FAIL_BACKOFF_MS);
          console.error(`[${ts()}] ✗ ${a.user.email}:`, err instanceof Error ? err.message : err);
        }
      }
    } catch (err) {
      // DB hiccup — log and keep looping; launchd would restart us anyway.
      console.error(`[${ts()}] poll failed:`, err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  console.log(`[${ts()}] uni-sync-agent stopping`);
  await prisma.$disconnect();
}

main().then(() => process.exit(0));
