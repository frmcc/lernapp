export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { fetchBatchAssessment } from "@/lib/concepts/concept-queries";

/**
 * One graded Konzept-Lernen batch (docs/concepts.md §6 "Batch"): its answers, grades,
 * feedback, retained images and per-concept outcomes, as
 * src/lib/concepts/concept-contract.ts › ConceptBatchView. The desk fetches it once the run's
 * progress reaches CONCEPT_GRADE_RESULT_STEP (commit A). Session (401), the `concepts` grant
 * (403), tenant-scoped: a foreign or unknown id answers 404. Outcomes carry next DATES, never
 * the next question's text; no question's expected points are ever sent.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await accessForUser(userId)).concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const view = await fetchBatchAssessment(userId, id);
    if (!view) {
      return NextResponse.json({ error: "Not Found or Unauthorized" }, { status: 404 });
    }
    return NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/batches] read failed:", err);
    return NextResponse.json({ error: "Failed to load the grading result" }, { status: 500 });
  }
}
