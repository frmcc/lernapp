export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { attachView } from "@/lib/concepts/concept-attach-queries";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { attachIdOf, isDeckForm, startAttach, startDeckAttach } from "@/lib/quiz/concept-team-attach";
import { kickIfStale, kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/**
 * Kontrollfragen and seminar slides attached to a team lecture
 * (docs/concepts-team-upload.md › "Kontrollfragen und Seminare"; R8):
 *
 *   GET  ?lectureId=&language=&uni=1 → `AttachView` (`src/lib/concepts/concept-attach-queries.ts › attachView`; `uni=1`
 *        with the `uniPortal` grant also lists the module's portal files); while a mapping is open a stale drain is kicked
 *        after the answer (`kickIfStale`), as every team poll does.
 *   POST multipart {lectureId, kind, file | uniDid, language} → 201 `AttachView`; every refusal before any write as
 *        `{ error }` in the request's language (`src/lib/quiz/concept-team-attach.ts › startAttach`); the new run kicks
 *        the drain after the answer (`startDrainIfIdle`, reason "attach").
 *   POST multipart {lectureId, deck: "1", language} → 201 `AttachView`: „Prüffragen der Folien nachlesen“ (owner, 2026-11-17;
 *        `› startDeckAttach`) — no file: the lecture's own check questions read again and mapped like a Kontrollfragen file.
 *        Switched off in this copy (`CONCEPT_POLICY.examCues`): such a form answers 400 like any form without a file.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{ error: "engine" }`); a malformed lecture id 400, a
 * lecture that is not his or no team lecture 404. No credit gate: an attach run takes no module credits (the drain's
 * credits park meters its two calls, the mapping's passes). Logic lives in the lib.
 */
async function gate(): Promise<{ userId: string; uniPortal: boolean } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  return { userId, uniPortal: access.uniPortal };
}

export async function GET(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const lectureId = attachIdOf(req.nextUrl.searchParams.get("lectureId"));
  if (!lectureId) return NextResponse.json({ error: "Invalid lectureId" }, { status: 400 });
  try {
    const view = await attachView(g.userId, lectureId, { uniPortal: g.uniPortal, uni: req.nextUrl.searchParams.get("uni") === "1" });
    if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (view.pollMs !== null) {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await kickIfStale(g.userId, origin);
        } catch (err) {
          console.error("[concepts/attach] kick failed:", err);
        }
      });
    }
    return NextResponse.json(view);
  } catch (err) {
    console.error("[concepts/attach] GET failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const form = await req.formData().catch(() => null);
  try {
    const started = CONCEPT_POLICY.examCues.on && isDeckForm(form) ? await startDeckAttach(g.userId, form) : await startAttach(g.userId, form, { uniPortal: g.uniPortal });
    if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await startDrainIfIdle(g.userId, "attach", origin);
      } catch (err) {
        console.error("[concepts/attach] kick failed:", err);
      }
    });
    return NextResponse.json(await attachView(g.userId, started.lectureId, { uniPortal: g.uniPortal }), { status: 201 });
  } catch (err) {
    console.error("[concepts/attach] POST failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
