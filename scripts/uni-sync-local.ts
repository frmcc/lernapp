// ops · run the Uni-Portal sync from this machine against the .env database
/**
 * Runs the Uni-Portal (TraiNex) sync from THIS machine, writing to whatever
 * database .env points at — prod Turso when TURSO_DATABASE_URL is set.
 *
 * A manual or fallback sync, not the design: the server syncs itself
 * every hour. Useful when its egress is challenged by Cloudflare, or to force a fresh mirror by hand. Same code path as
 * the in-app sync (src/lib/uni/uni-sync.ts), so panel status/summary update
 * identically and the deployed app shows the fresh mirror immediately.
 *
 * Run:  npm run uni:sync        (add a launchd interval for hands-off syncs)
 */
import { config as loadEnv } from "dotenv";
loadEnv();

async function main() {
  // Dynamic imports AFTER loadEnv: static imports would hoist above it, and
  // src/lib/db picks its adapter from TURSO_DATABASE_URL at module load.
  const { prisma } = await import("../src/lib/db");
  const { runUniSync } = await import("../src/lib/uni/uni-sync");

  const accounts = await prisma.uniPortalAccount.findMany({
    select: { userId: true, user: { select: { email: true } } },
  });
  if (accounts.length === 0) {
    console.log("Kein TraiNex-Zugang hinterlegt — zuerst im Uni-Portal-Tab verbinden (lokale Instanz, Port 3001).");
    await prisma.$disconnect();
    return 0;
  }

  let failed = 0;
  for (const a of accounts) {
    try {
      const s = await runUniSync(a.userId);
      console.log(
        `✓ ${a.user.email}: ${s.events} Termine${s.planEmpty ? " (Stundenplan im Portal noch leer)" : ""}, ` +
        `${s.materials} Materialien (${s.newMaterials} neu), ${s.messages} Mails (${s.newMessages} neu), ` +
        `${s.notices} Aushänge — ${s.ms}ms`,
      );
    } catch (err) {
      failed++;
      console.error(`✗ ${a.user.email}:`, err instanceof Error ? err.message : err);
    }
  }
  await prisma.$disconnect();
  return failed ? 1 : 0;
}

main().then((code) => process.exit(code));
