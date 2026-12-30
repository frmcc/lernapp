export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { fetchConceptDeck } from "@/lib/concepts/concept-queries";
import { ensurePeriodicRuns } from "@/lib/concepts/concept-team-runs";
import { noteActivity } from "@/lib/team/team-lease";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/**
 * The Konzept-Lernen desk (docs/concepts.md §5 "Daily plan", §6): today's due questions in
 * rounds under the daily cap, as src/lib/concepts/concept-contract.ts › ConceptDeckData.
 * Session (401), then the `concepts` grant (403); every query is the user's. Only questions
 * of DUE concepts are sent, never a question's hidden expected points. The read heals first
 * (`src/lib/concepts/concept-queries.ts › fetchConceptDeck`): stale claims, stale batches,
 * dead uploads and stuck cycles.
 *
 * Engine "team" (docs/concepts-team.md › "Kicks"): a deck read is also a kick. After the
 * response, it notes that he is at the desk (the lanes' sitting signal), ensures tonight's
 * and this week's runs exist, and starts a drain slice when work is ready — kept alive by
 * `after()`. Engine "ladder" does none of it.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const access = await accessForUser(userId);
  if (!access.concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  try {
    const deck = await fetchConceptDeck(userId, new Date(), access.conceptEngine);
    if (access.conceptEngine === "team") {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await noteActivity(userId);
          await ensurePeriodicRuns(userId);
          await startDrainIfIdle(userId, "deck", origin);
        } catch (err) {
          // The deck is already answered; the next read, poll or tick kicks again.
          console.error("[concepts/deck] team kick failed:", err);
        }
      });
    }
    return NextResponse.json(deck, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/deck] read failed:", err);
    return NextResponse.json({ error: "Failed to load today's questions" }, { status: 500 });
  }
}
