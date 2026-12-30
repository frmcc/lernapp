// hallGate: the check every /api/concepts/hall/* route passes — signed in AND holding the `concepts` grant, and the Hörsaal
// switched on; it also says whether the account may take decks from the Uni-Portal (the `uniPortal` grant).
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { deckIdOf } from "@/lib/concepts/lecture-hall";

/**
 * The Hörsaal-Modus is a Konzept-Lernen surface (docs/concepts-hall.md), so every hall route asks for the session (401)
 * and the `concepts` grant (403; also while `CONCEPT_POLICY.hall.on` is false — the marks' outbox keeps a press refused with
 * a 403), in the shape of `src/lib/uni/uni-gate.ts › uniGate`: either the context or a ready-made
 * error response. Picking a deck from the Uni-Portal additionally needs `uniPortal`, which the route checks with the
 * flag returned here.
 */
export async function hallGate(): Promise<{ userId: string; uniPortal: boolean } | { error: NextResponse }> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const access = await accessForUser(userId);
  if (!access.concepts) {
    return { error: NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 }) };
  }
  if (!CONCEPT_POLICY.hall.on) {
    return { error: NextResponse.json({ error: "Der Hörsaal ist zurzeit ausgeschaltet." }, { status: 403 }) };
  }
  return { userId, uniPortal: access.uniPortal };
}

/** A deck id from a route's `[id]` segment, or the 400 answer for a malformed one. */
export async function deckParam(params: Promise<{ id: string }>): Promise<{ deckId: string } | { error: NextResponse }> {
  const deckId = deckIdOf((await params).id);
  return deckId ? { deckId } : { error: NextResponse.json({ error: "Invalid deck id" }, { status: 400 }) };
}
