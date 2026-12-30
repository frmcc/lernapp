export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { fetchModuleGraph } from "@/lib/concepts/concept-graph-view";
import { GRAPH_SHAPE, acceptMerge, graphRequestOf, rejectMerge, removeEdge } from "@/lib/concepts/concept-merge-store";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
/** The longest `?module=` read (a stored code is far shorter: `src/lib/concepts/concept-facts.ts › MODULE_CODE_MAX`). */
const MODULE_PARAM_MAX = 64;

/**
 * A module's „Zusammenhänge“ under the team engine (book §6.1 „graph“, §6.7 „ConceptGraph“, §6.6 item 5; D41, D49, D72):
 *
 *   GET ?module=<code>                                  → ModuleGraphView
 *   POST {action:"merge", proposalId}                   → ModuleGraphView (the target's module); kicks the drain
 *   POST {action:"separate", proposalId}                → ModuleGraphView (the target's module)
 *   POST {action:"remove_edge", edgeId}                 → ModuleGraphView (the edge's `fromModule`)
 *
 * „Zusammenführen“ accepts a merge proposal and enqueues its merge run
 * (`src/lib/concepts/concept-merge-store.ts › acceptMerge`); „Getrennt lassen“ rejects it for good (`› rejectMerge`);
 * „Kein Zusammenhang“ removes an edge of another type (`› removeEdge`). The day view's merge line posts the same
 * actions. The answer is the module graph after the write
 * (`src/lib/concepts/concept-graph-view.ts › fetchModuleGraph`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`); no credit gate (a merge run's
 * reviser parks on credits in the executor, like every queued task). Then the body (400 `{error: GRAPH_SHAPE}`) or the
 * module (400 `{error:"module"}`: missing, or longer than 64 characters once trimmed); an edge that is not his answers
 * 404 `{error:"edge"}`, a module without an unmerged concept of his 404 `{error:"module"}`, a proposal or edge already
 * decided the other way (or not mergeable now) 409 `{error:"state"}`. Logic lives in the two lib files; this route only
 * kicks (D41), after the response, when a merge enqueued its run. Design: `docs/concepts-graph.md`.
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  // [owner, 2026-10-20] the graph is off (`CONCEPT_POLICY.connections`): a stale tab neither reads it nor starts a merge
  if (!CONCEPT_POLICY.connections.on) return NextResponse.json({ error: "engine" }, { status: 409 });
  return { userId };
}

/** The module graph of `moduleCode`, or 404 `{error:"module"}` when no unmerged concept of his carries the code. */
async function graphResponse(userId: string, moduleCode: string | null): Promise<NextResponse> {
  const graph = moduleCode ? await fetchModuleGraph(userId, moduleCode) : null;
  if (!graph) return NextResponse.json({ error: "module" }, { status: 404 });
  return NextResponse.json(graph, { headers: NO_STORE });
}

export async function GET(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const moduleCode = (req.nextUrl.searchParams.get("module") ?? "").trim();
  if (!moduleCode || moduleCode.length > MODULE_PARAM_MAX) {
    return NextResponse.json({ error: "module" }, { status: 400 });
  }
  try {
    return await graphResponse(g.userId, moduleCode);
  } catch (err) {
    console.error("[concepts/graph] read failed:", err);
    return NextResponse.json({ error: "Failed to load the module graph" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const request = graphRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: GRAPH_SHAPE }, { status: 400 });
  }
  try {
    const now = new Date();
    const res = request.action === "remove_edge" ? await removeEdge(g.userId, request.edgeId, now)
      : request.action === "merge" ? await acceptMerge(g.userId, request.proposalId, now)
        : await rejectMerge(g.userId, request.proposalId, now);
    if (res.status === "missing") return NextResponse.json({ error: "edge" }, { status: 404 });
    if (res.status === "state") return NextResponse.json({ error: "state" }, { status: 409 });
    if ("enqueued" in res && res.enqueued) {
      // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(g.userId, "tap", origin);
        } catch (err) {
          console.error("[concepts/graph] kick failed:", err);
        }
      });
    }
    return await graphResponse(g.userId, res.moduleCode);
  } catch (err) {
    console.error("[concepts/graph] action failed:", err);
    return NextResponse.json({ error: "Failed to save the decision" }, { status: 500 });
  }
}
