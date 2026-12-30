export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { armLectureBrief, ensureBriefDesigns, healBriefDesigns } from "@/lib/concepts/concept-lecture-brief";
import { BRIEF_FORMATS, type BriefFormat, type ConceptNotebookAction, type ConceptNotebookActionResult, type ConceptNotebookCancelResult } from "@/lib/concepts/concept-notebook-contract";
import {
  armConceptVideo, armLectureNotebooks, armLectureVideos, cancelWaiting, needsSweep, notebookService, readNotebooks, resumeCancelled, retryNotebook,
} from "@/lib/concepts/concept-notebook-store";
import { askVideoFile } from "@/lib/concepts/concept-notebook-auto";
import { sweepConceptNotebooks } from "@/lib/quiz/concept-nlm-sweep";
import { TEXT } from "@/lib/quiz/concept-nlm-text";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
/** A module card sends all of its lecture ids at once. */
const LECTURE_IDS_MAX = 60;
const ID_MAX = 100;
const SHAPE = 'Expected {action:"lectures"|"cancel"|"resume", lectureIds: 1–60 ids} | {action:"videos", lectureId} | {action:"video", conceptId} | {action:"brief", lectureId, format:"video"|"audio"} | {action:"retry"|"watch", id}';

/**
 * NotebookLM for Konzept-Lernen (owner, 2026-10-28; docs/concepts-notebooklm.md): the Bibliothek's notebooks.
 *
 *   GET                                      → ConceptNotebooksResponse (lectureId → its notebook, conceptId → its
 *                                              video, makeVideos, pollMs while one is pending or rendering
 *                                              or an upload run is open: fast only for a lecture notebook's kickoff)
 *   POST {action:"lectures", lectureIds}     → port these lectures, one notebook each, titled like the lecture
 *   POST {action:"videos", lectureId}        → the Kern videos of one lecture without videos
 *   POST {action:"video", conceptId}         → one concept's video („Video erstellen“ on its card, any tier)
 *   POST {action:"brief", lectureId, format} → „Brief erstellen“ ([owner, 2026-11-29]): one short brief of this lecture as
 *                                              a video or an audio. The team writes its direction first (ONE call of the
 *                                              role `brief_design`, a run of kind "brief", the drain kicked after the
 *                                              answer), then the sweep makes it like a concept's video; a lecture with
 *                                              no overview stored 409 `no_overview`
 *   POST {action:"retry", id}                → a failed or cancelled row queued again
 *   POST {action:"cancel", lectureIds}       → „Warteschlange abbrechen“: every row of these lectures not started yet
 *                                              stops (200 `{cancelled}`, also with no service: nothing is sent)
 *   POST {action:"resume", lectureIds}       → „Abgebrochene neu starten“: their cancelled rows queued again (202 `{armed}`)
 *   POST {action:"watch", id}                → „Video ansehen“ on a ready video whose file is not in the app yet: fetched
 *                                              now, first in line (202; stored already 409 `up_to_date`; 404 `not_found`)
 *
 * The rows: `src/lib/concepts/concept-notebook-store.ts`. The network work is the sweep's
 * (`src/lib/quiz/concept-nlm-sweep.ts › sweepConceptNotebooks`, never throws), run in `after()`: by a GET when a row is due
 * (`› needsSweep`), by a POST that armed something, by the drain tick (every 10 min; once gated, renders 30 min apart
 * while nothing else runs) and after a team upload's drain.
 * A POST answers 202 `{armed}`, 409 `{armed: 0, reason}` when nothing was armed (a retry of no failed row: 404 `not_found`);
 * with no NotebookLM service at all (neither his own wrapper nor the operator's) every action but a cancel 409
 * `no_service`, nothing queued; a body of another shape 400.
 *
 * Session (401), the `concepts` grant (403 `{error:"concepts"}`), engine "team" (409 `{error:"engine"}`), the NotebookLM
 * grant (403 `{error:"notebooklm"}`: the notebooks land in the operator's Google account; his own switch rules only the
 * automatic videos, never a press: `src/lib/concepts/concept-notebook-auto.ts`); tenant-scoped. Every POST is his press.
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "concepts" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  if (!access.notebookLmGranted) return NextResponse.json({ error: "notebooklm" }, { status: 403 });
  return { userId };
}

const isId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= ID_MAX;

/** The body as a `ConceptNotebookAction` (its known fields only), or null. */
function actionOf(body: unknown): ConceptNotebookAction | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.action === "lectures" || b.action === "cancel" || b.action === "resume") {
    const ids = b.lectureIds;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > LECTURE_IDS_MAX || !ids.every(isId)) return null;
    return { action: b.action, lectureIds: [...new Set(ids)] };
  }
  if (b.action === "videos") return isId(b.lectureId) ? { action: "videos", lectureId: b.lectureId } : null;
  if (b.action === "video") return isId(b.conceptId) ? { action: "video", conceptId: b.conceptId } : null;
  if (b.action === "brief") {
    return isId(b.lectureId) && BRIEF_FORMATS.includes(b.format as BriefFormat) ? { action: "brief", lectureId: b.lectureId, format: b.format as BriefFormat } : null;
  }
  if (b.action === "retry") return isId(b.id) ? { action: "retry", id: b.id } : null;
  if (b.action === "watch") return isId(b.id) ? { action: "watch", id: b.id } : null;
  return null;
}

export async function GET() {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  try {
    const now = new Date();
    // a brief whose direction nobody writes any more (its run cancelled or never made) ends in its retryable error
    await healBriefDesigns(g.userId, TEXT.noDesign, now).catch((err) => console.error("[concepts/notebooks] brief heal failed:", err));
    const view = await readNotebooks(g.userId, now);
    // A due row: the sweep runs after the answer; the view's own pollMs brings its result (fast for a lecture's kickoff).
    if (await needsSweep(g.userId, now).catch(() => false)) after(() => sweepConceptNotebooks(g.userId));
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/notebooks] read failed:", err);
    return NextResponse.json({ error: "Failed to read the notebooks" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const action = actionOf(await req.json().catch(() => null));
  if (!action) return NextResponse.json({ error: SHAPE }, { status: 400 });
  try {
    if (action.action === "cancel") {
      const cancelled = await cancelWaiting(g.userId, action.lectureIds);
      return NextResponse.json({ cancelled } satisfies ConceptNotebookCancelResult, { headers: NO_STORE });
    }
    if (!(await notebookService(g.userId))) {
      return NextResponse.json({ armed: 0, reason: "no_service" } satisfies ConceptNotebookActionResult, { status: 409, headers: NO_STORE });
    }
    let result: ConceptNotebookActionResult;
    if (action.action === "retry") {
      if (!(await retryNotebook(g.userId, action.id))) {
        return NextResponse.json({ armed: 0, reason: "not_found" } satisfies ConceptNotebookActionResult, { status: 404, headers: NO_STORE });
      }
      result = { armed: 1 };
    } else if (action.action === "watch") {
      const asked = await askVideoFile(g.userId, action.id);
      if (asked === "not_found") {
        return NextResponse.json({ armed: 0, reason: "not_found" } satisfies ConceptNotebookActionResult, { status: 404, headers: NO_STORE });
      }
      result = asked === "asked" ? { armed: 1 } : { armed: 0, reason: "up_to_date" };
    } else if (action.action === "resume") {
      const armed = await resumeCancelled(g.userId, action.lectureIds);
      result = armed ? { armed } : { armed: 0, reason: "not_found" };
    } else {
      result = action.action === "lectures" ? await armLectureNotebooks(g.userId, action.lectureIds)
        : action.action === "video" ? await armConceptVideo(g.userId, action.conceptId)
        : action.action === "brief" ? await armLectureBrief(g.userId, action.lectureId, action.format)
        : await armLectureVideos(g.userId, action.lectureId);
    }
    if (result.armed <= 0) {
      return NextResponse.json({ armed: 0, reason: result.reason ?? "not_found" } satisfies ConceptNotebookActionResult, { status: 409, headers: NO_STORE });
    }
    // A brief armed (or queued again) without a direction: the team's one call for it is queued now and the drain kicked
    // after the answer; the sweep claims the row once the direction is stored.
    const directing = action.action === "brief" || action.action === "retry" || action.action === "resume" ? await ensureBriefDesigns(g.userId) : 0;
    const origin = kickOrigin(req.headers);
    // The notebooks are made after the answer (create, upload, the video's start): the Bibliothek watches the rows.
    after(async () => {
      if (directing) await startDrainIfIdle(g.userId, "brief", origin).catch((err) => console.error("[concepts/notebooks] kick failed:", err));
      await sweepConceptNotebooks(g.userId);
    });
    return NextResponse.json({ armed: result.armed } satisfies ConceptNotebookActionResult, { status: 202, headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/notebooks] action failed:", err);
    return NextResponse.json({ error: "Failed to start the notebooks" }, { status: 500 });
  }
}
