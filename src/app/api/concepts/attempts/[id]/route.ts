import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { tapRequestOf, type TapAction } from "@/lib/concepts/concept-attempt-requests";
import { markSeen, overrideAttempt, regradeAttempt, requestAppeal } from "@/lib/concepts/concept-attempts";
import type { KickReason } from "@/lib/concepts/concept-team-contract";
import type { TapResponse } from "@/lib/concepts/study-views";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/**
 * His taps on one recorded answer (docs/concepts-items.md › "Runde", book §6.1, §6.4, O4, K-U2):
 *
 *   POST {action:"override"}      „Ich meinte das“ — counts as right for the Runde, a weak memory
 *                                 event, one equivalence check; only where the verdict offered it
 *   POST {action:"appeal", text}  Einspruch on an LLM grade (≤ 1,000 characters, one per answer)
 *   POST {action:"regrade"}       „Nicht bewertet — erneut bewerten“: an `ungraded` answer re-queued
 *   POST {action:"seen"}          he opened a graded result: its RETRY joins his open Runde
 *
 * Every action answers `TapResponse` `{attempt: AttemptView, queue: string[] | null, appended: RundeItemView[],
 * rundeId: string | null}`: the answer as it stands (appeal and regrade show `pending`), the open
 * Runde's queue when the tap moved it and that Runde's id (null without one), and the items it
 * appended (the RETRY after `seen`). A tap the answer does not allow answers 409, a bad appeal 400.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped
 * (a foreign or unknown id answers 404); an unknown action, an inherited name or an appeal without
 * text answers 400 (`concept-attempt-requests.ts › tapRequestOf`). Logic: `concept-attempts.ts`;
 * this route only kicks (D41) after a tap that enqueued work — the equivalence check, the appeal,
 * the regrade.
 */
const KICK: Record<TapAction, KickReason> = { override: "tap", appeal: "appeal", regrade: "regrade", seen: "tap" };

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
  const tap = tapRequestOf(await req.json().catch(() => null));
  if (!tap) {
    return NextResponse.json({ error: "Expected {action:\"override\"|\"appeal\"|\"regrade\"|\"seen\"}" }, { status: 400 });
  }
  const { action } = tap;
  try {
    const { id } = await params;
    const now = new Date();
    const res = action === "override" ? await overrideAttempt(userId, id, now)
      : action === "appeal" ? await requestAppeal(userId, id, tap.text ?? "", now)
      : action === "regrade" ? await regradeAttempt(userId, id, now)
      : action === "seen" ? await markSeen(userId, id, now)
      : null;
    if (!res) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    if (res.enqueued) {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(userId, KICK[action], origin);
        } catch (err) {
          console.error("[concepts/attempts] kick failed:", err);
        }
      });
    }
    const body: TapResponse = { attempt: res.attempt, queue: res.queue, appended: res.appended, rundeId: res.rundeId };
    return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error(`[concepts/attempts] ${action} failed:`, err);
    return NextResponse.json({ error: "Failed to save the tap" }, { status: 500 });
  }
}
