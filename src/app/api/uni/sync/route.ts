export const dynamic = "force-dynamic";
// A full sync is ~10 portal round trips plus a mail-body backlog.
export const maxDuration = 300;

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { uniGate } from "@/lib/uni/uni-gate";
import { runUniSync } from "@/lib/uni/uni-sync";
import { TrainexError } from "@/lib/uni/trainex";

export async function POST() {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  try {
    // Deduped inside runUniSync: a second request while one runs simply joins it.
    const summary = await runUniSync(gate.userId);
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    // Cloudflare blocked this server's egress (a datacentre TraiNex refuses): leave the DB marker
    // that the optional Mac agent watches (scripts/uni-sync-agent.ts).
    if (err instanceof TrainexError && err.code === "blocked") {
      await prisma.uniPortalAccount
        .updateMany({ where: { userId: gate.userId }, data: { syncRequestedAt: new Date() } })
        .catch(() => undefined);
      return NextResponse.json({ ok: false, delegated: true, code: "blocked" }, { status: 202 });
    }
    // The human-readable reason is also persisted as lastSyncStatus, so the
    // panel shows it even when this response is missed. The code travels along
    // so the panel can render it appropriately.
    if (err instanceof TrainexError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.code === "auth" ? 400 : 502 });
    }
    console.error("[uni/sync] failed:", err);
    return NextResponse.json({ error: "Synchronisierung fehlgeschlagen" }, { status: 500 });
  }
}
