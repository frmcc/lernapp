import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { endpoint, keys } = await req.json();

    if (typeof endpoint !== "string" || !keys?.p256dh || !keys?.auth) {
      return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
    }
    // Only accept a real https push-service endpoint URL.
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      return NextResponse.json({ error: "Invalid endpoint" }, { status: 400 });
    }
    if (parsed.protocol !== "https:") {
      return NextResponse.json({ error: "Endpoint must be https" }, { status: 400 });
    }

    // Don't silently steal an endpoint row that belongs to another user (shared
    // or reused browser). Remove the foreign row first so the upsert below
    // creates a fresh one owned by the current user instead of mutating theirs.
    const existing = await prisma.pushSubscription.findUnique({ where: { endpoint } });
    if (existing && existing.userId !== session.user.id) {
      await prisma.pushSubscription.deleteMany({ where: { endpoint } });
    }

    // Upsert - update if endpoint exists, create if not
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      update: { p256dh: keys.p256dh, auth: keys.auth, userId: session.user.id },
      create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userId: session.user.id },
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error("Push subscribe error:", err);
    const message = err instanceof Error ? err.message : "Failed to subscribe";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { endpoint } = await req.json();
    if (endpoint) {
      await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: session.user.id } });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to unsubscribe";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
