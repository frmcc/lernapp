export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { recomputeUserWindows } from "@/lib/concepts/concept-dial-schedule";
import { placeUserMocks } from "@/lib/concepts/concept-mock-placement";
import { confirmProfile, recordPaperMock, saveProfile } from "@/lib/concepts/concept-profile-store";
import { fetchProfiles } from "@/lib/concepts/concept-profile-views";
import type { ProfilesRequest } from "@/lib/concepts/library-views";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = 'Expected {action:"save", profile, confirm?} | {action:"confirm", id} | {action:"paper_mock", moduleCode, teil, date, predicted, actual}';

/**
 * His module profiles, the exam panel's readiness, the calibration and the mocks under the team
 * engine (book §5.4.7, §5.4.9, §6.1 „profiles“, §6.8, D37; `docs/concepts-exam.md › "Modulprofil, Altklausur, Budget"`):
 *
 *   GET                                                               → ProfilesData
 *   POST {action:"save", profile, confirm?}                           → ProfilesData; kicks the drain
 *   POST {action:"confirm", id}                                       → ProfilesData
 *   POST {action:"paper_mock", moduleCode, teil, date, predicted, actual}  → ProfilesData
 *
 * `save` stores the form's profile of one module × Teil (`src/lib/concepts/concept-profile-store.ts
 * › saveProfile`: validated, linked to his Exam row, a changed module code renamed on every copy
 * first; `confirm` true confirms it too), then re-plans the windows and places the mocks
 * (`src/lib/concepts/concept-dial-schedule.ts › recomputeUserWindows`,
 * `src/lib/concepts/concept-mock-placement.ts › placeUserMocks`) — a failure there is logged and the
 * save stands: the next deck read re-plans. `confirm` confirms a stored profile; `paper_mock` records
 * an Altklausur he wrote on paper (the exam's one paper mock).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a
 * body of another shape 400; the store's refusals answer their status with `{error}` (400 with the
 * validation's text, "exam", "moduleCode", "date", "predicted", "actual"; 404 "profile"; 409
 * "exam_linked", "code_taken", "code_shared", "exists", "exam", "altklausur"). Logic lives in
 * `concept-profile-store.ts` and `concept-profile-views.ts`; this route only kicks (D41): after a
 * save, reason "tap" (a mock placed for a near exam may have its assembly due).
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  return { userId };
}

/** The body as a `ProfilesRequest`, or null for any other shape (the values are the store's to judge). */
function profilesRequestOf(body: unknown): ProfilesRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.action === "save") {
    if (!("profile" in b) || (b.confirm !== undefined && typeof b.confirm !== "boolean")) return null;
    return { action: "save", profile: b.profile, confirm: b.confirm === true };
  }
  if (b.action === "confirm") return typeof b.id === "string" && b.id ? { action: "confirm", id: b.id } : null;
  if (b.action === "paper_mock") {
    const { moduleCode, teil, date, predicted, actual } = b;
    if (typeof moduleCode !== "string" || (teil !== 0 && teil !== 1 && teil !== 2) || typeof date !== "string" || typeof predicted !== "number" || typeof actual !== "number") return null;
    return { action: "paper_mock", moduleCode, teil, date, predicted, actual };
  }
  return null;
}

/** The windows re-planned and the mocks placed after a save; a failure is logged and the save stands. */
async function replanAfterSave(userId: string, now: Date): Promise<void> {
  try {
    await recomputeUserWindows(userId, now);
    await placeUserMocks(userId, now);
  } catch (err) {
    console.error("[concepts/profiles] re-plan after the save failed (the next deck read re-plans):", err);
  }
}

export async function GET() {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  try {
    return NextResponse.json(await fetchProfiles(g.userId, new Date()), { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/profiles] read failed:", err);
    return NextResponse.json({ error: "Failed to load the module profiles" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const request = profilesRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: SHAPE }, { status: 400 });
  }
  try {
    const now = new Date();
    const res = request.action === "save" ? await saveProfile(g.userId, request.profile, request.confirm === true, now)
      : request.action === "confirm" ? await confirmProfile(g.userId, request.id, now)
        : await recordPaperMock(g.userId, request, now);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    if (request.action === "save") {
      await replanAfterSave(g.userId, now);
      // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(g.userId, "tap", origin);
        } catch (err) {
          console.error("[concepts/profiles] kick failed:", err);
        }
      });
    }
    return NextResponse.json(await fetchProfiles(g.userId, now), { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/profiles] action failed:", err);
    return NextResponse.json({ error: "Failed to save the module profile" }, { status: 500 });
  }
}
