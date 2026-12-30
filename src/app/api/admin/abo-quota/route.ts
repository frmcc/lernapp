import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isAdminEmail } from "@/lib/access/admin";
import { aboQuotaView } from "@/lib/llm/gemini-cli-quota";

// Owner-only: the sidebar's quota meter and its details — per Gemini-Abo
// login what Google still grants it (`agy -p "/usage"`, read-only: no quota spent), whether the
// asking account dispatches on it, and the Konzept-Lernen calls it served
// (src/lib/llm/gemini-cli-quota.ts). Gated by ADMIN_EMAILS, like every admin/* route.
// `?refresh=1` reads every login anew instead of answering from the ten-minute cache.

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const refresh = req.nextUrl.searchParams.get("refresh") === "1";
  return NextResponse.json(await aboQuotaView({ refresh, userId: session.user.id }));
}
