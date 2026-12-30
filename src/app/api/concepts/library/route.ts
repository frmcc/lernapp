export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { fetchLibrarySummary } from "@/lib/concepts/concept-library-queries";
import { fetchConceptLibrary } from "@/lib/concepts/concept-queries";

/**
 * The Konzept-Lernen library (docs/concepts.md §6): the user's lectures with their
 * concepts, as src/lib/concepts/concept-contract.ts › ConceptLibraryData. Session (401),
 * then the `concepts` grant (403). Open questions are counted, never sent; a question's
 * hidden expected points never leave the server. Lectures a crashed upload left
 * "building" for 15 minutes are swept first.
 *
 * Engine "team" (book §6.7, `docs/concepts-desk.md › "Bibliothek"`): the summaries instead —
 * his modules and lectures (`src/lib/concepts/concept-library-queries.ts › fetchLibrarySummary`,
 * `ConceptTeamLibraryData`; reads only, no sweep); a lecture's detail loads from
 * GET /api/concepts/lectures/[id]. Engine "ladder" answers exactly as before.
 */
export async function GET() {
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
    if (access.conceptEngine === "team") {
      const summary = await fetchLibrarySummary(userId, new Date());
      return NextResponse.json(summary, { headers: { "Cache-Control": "private, no-store" } });
    }
    const library = await fetchConceptLibrary(userId);
    return NextResponse.json(library, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/library] read failed:", err);
    return NextResponse.json({ error: "Failed to load the concept library" }, { status: 500 });
  }
}
