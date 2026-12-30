export const dynamic = "force-dynamic";

import { prisma } from "@/lib/db";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";

/**
 * Hidden debug feed for the owner's task-debug panel: the most recent LLM
 * calls of the OWN account, straight from the metering log — exact model,
 * backend ("gemini-cli" = Gemini-Abo, "official" = Gemini API; older rows may
 * still say "claude", "wrapper" or "fallback" from removed providers), token
 * counts and credits per pipeline step. Admin-gated like the panel itself.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const calls = await prisma.tokenUsageLog.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 120,
      select: {
        action: true, model: true, backend: true,
        inputTokens: true, outputTokens: true, creditsDeducted: true, createdAt: true,
      },
    });
    return NextResponse.json({ calls });
  } catch (err) {
    console.error("[debug/llm-calls] failed:", err);
    return NextResponse.json({ error: "Failed to load calls" }, { status: 500 });
  }
}
