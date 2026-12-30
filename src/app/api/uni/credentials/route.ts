export const dynamic = "force-dynamic";
// The save path proves the credentials with a live TraiNex login first.
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { uniGate } from "@/lib/uni/uni-gate";
import { encryptSecret } from "@/lib/platform/uni-crypto";
import { TrainexClient, TrainexError } from "@/lib/uni/trainex";
import { dropCachedClient } from "@/lib/uni/uni-sync";

/**
 * The stored TraiNex credentials. WRITE-ONLY like notebookLmKey: no response
 * ever carries the password — clients only learn whether one is stored.
 */

export async function GET() {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  try {
    const account = await prisma.uniPortalAccount.findUnique({
      where: { userId: gate.userId },
      select: { username: true, lastSyncAt: true, lastSyncStatus: true },
    });
    return NextResponse.json({
      configured: !!account,
      username: account?.username ?? null,
      lastSyncAt: account?.lastSyncAt?.toISOString() ?? null,
      lastSyncStatus: account?.lastSyncStatus ?? null,
    });
  } catch (err) {
    console.error("[uni/credentials] GET failed:", err);
    return NextResponse.json({ error: "Failed to load the portal link" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  const de = gate.language !== "english";
  try {
    const body = await req.json();
    const action = body.action ?? "save";

    if (action === "clear") {
      // Disconnect only — the mirrored data stays (it is the point of the tab).
      await prisma.uniPortalAccount.deleteMany({ where: { userId: gate.userId } });
      dropCachedClient(gate.userId);
      return NextResponse.json({ configured: false });
    }

    if (action === "save") {
      const username = typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!username || username.length > 200 || !password || password.length > 200) {
        return NextResponse.json(
          { error: de ? "Login und Passwort eingeben" : "Enter login and password" },
          { status: 400 },
        );
      }
      // Prove the credentials against the real portal BEFORE storing them —
      // a typo must fail here, visibly, not deep inside the first sync.
      try {
        await new TrainexClient().login(username, password);
      } catch (err) {
        const code = err instanceof TrainexError ? err.code : "network";
        if (code === "auth") {
          return NextResponse.json(
            { error: de ? "TraiNex hat den Login abgelehnt — Zugangsdaten prüfen" : "TraiNex rejected the login — check the credentials", code: "auth" },
            { status: 400 },
          );
        }
        // "blocked" is a fact about THIS server's egress, not about the
        // portal: Cloudflare challenges the datacentres it refuses.
        console.error("[uni/credentials] test login failed:", err);
        const error = code === "blocked"
          ? (de
            ? "Dieser Server erreicht TraiNex nicht: Das Portal weist ihn ab (Cloudflare)."
            : "This server cannot reach TraiNex: the portal turns it away (Cloudflare).")
          : (de ? "TraiNex ist gerade nicht erreichbar — später erneut versuchen" : "TraiNex is unreachable right now — try again later");
        return NextResponse.json({ error, code }, { status: 502 });
      }
      await prisma.uniPortalAccount.upsert({
        where: { userId: gate.userId },
        update: { username, passwordEnc: encryptSecret(password), lastSyncStatus: null },
        create: { userId: gate.userId, username, passwordEnc: encryptSecret(password) },
      });
      dropCachedClient(gate.userId);
      return NextResponse.json({ configured: true, username });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("[uni/credentials] POST failed:", err);
    return NextResponse.json({ error: "Failed to store the portal link" }, { status: 500 });
  }
}
