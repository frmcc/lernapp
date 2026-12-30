import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { reportItemOrTwin } from "@/lib/concepts/concept-case-report";
import type { ReportReason } from "@/lib/concepts/concept-item-contract";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/** `concept-item-contract.ts › ReportReason`, as the report menu offers them (book §6.4). */
const REASONS: readonly ReportReason[] = ["leak", "ambiguous", "wrong_key", "not_in_lecture", "slide_differs", "unclear", "other"];

/**
 * „Frage melden“ / „Folie sagt etwas anderes“ on one item (docs/concepts-items.md › "Runde",
 * book §5.3.8, §6.1):
 *
 *   POST {action:"report", reason, note?, attemptId?}  → {voided: true, queue: string[] | null}
 *
 * The item is never served again, his answers to it in the Runde count for nothing, it leaves the
 * Runde's queue („Melden & überspringen“ before answering; `queue` = the open Runde's queue, null
 * without one), and its re-check runs (`concept-attempts.ts › reportItem`); a differing slide
 * suspends its facts at once. The note is kept (≤ 500 characters). A „Fall zum Ankreuzen“ (code
 * derived it) is retired at once instead, with no re-check (`concept-case-report.ts › reportItemOrTwin`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped
 * (a foreign or unknown item answers 404); an unknown reason answers 400. The route kicks the
 * re-check (D41).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const access = await accessForUser(userId);
  if (!access.concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  if (access.conceptEngine !== "team") {
    return NextResponse.json({ error: "engine" }, { status: 409 });
  }
  const body = (await req.json().catch(() => null)) as { action?: unknown; reason?: unknown; note?: unknown; attemptId?: unknown } | null;
  const reason = REASONS.find((r) => r === body?.reason);
  const note = body?.note ?? null, attemptId = body?.attemptId ?? null;
  if (body?.action !== "report" || !reason || (note !== null && typeof note !== "string") || (attemptId !== null && typeof attemptId !== "string")) {
    return NextResponse.json({ error: "Expected {action:\"report\", reason, note?, attemptId?}" }, { status: 400 });
  }
  try {
    const { id } = await params;
    const res = await reportItemOrTwin(userId, id, { reason, note: note as string | null, attemptId: attemptId as string | null }, new Date());
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    if (res.enqueued) {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(userId, "report", origin);
        } catch (err) {
          console.error("[concepts/items] kick failed:", err);
        }
      });
    }
    return NextResponse.json({ voided: true, queue: res.queue }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/items] report failed:", err);
    return NextResponse.json({ error: "Failed to save the report" }, { status: 500 });
  }
}
