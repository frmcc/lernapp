export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { attachView } from "@/lib/concepts/concept-attach-queries";
import { attachScopeOf } from "@/lib/concepts/concept-seminar-queries";
import { attachLectureOf, detachAttach, remapAttach, retryAttach, setAttachFocus, type AttachActionResult } from "@/lib/concepts/concept-attach-store";
import { attachIdOf } from "@/lib/quiz/concept-team-attach";
import { teamLanguage } from "@/lib/quiz/concept-team-intake";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const ACTIONS = ["focus_on", "focus_off", "remap", "retry"] as const;

/**
 * One attached file (docs/concepts-team-upload.md › "Kontrollfragen und Seminare"; R8):
 *
 *   PATCH {action: "focus_on" | "focus_off" | "remap" | "retry", language?} → the `AttachView` of the attachment's first
 *         topic lecture (`src/lib/concepts/concept-attach-store.ts › setAttachFocus`, `› remapAttach`, `› retryAttach`); a
 *         new or resumed run kicks the drain after the answer (`startDrainIfIdle`, reason "attach"); 409
 *         `{ error: "state" }` while a mapping is open (remap) or when nothing failed (retry).
 *   DELETE → `{ removed: true }` (`› detachAttach`: switched off, its run stopped, the plan back as before, the row gone);
 *         a failure after the switch answers 500 with the file kept and off (harmless: the card shows it off, the night's
 *         focus acts without it) — the next DELETE removes it; the night does not.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{ error: "engine" }`); a malformed id or body 400, an
 * attachment that is not his 404 — a module seminar too, before any write (it acts through `concepts/seminar/[id]`).
 * Logic lives in the lib.
 */
async function gate(params: Promise<{ id: string }>): Promise<{ userId: string; uniPortal: boolean; id: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  const id = attachIdOf((await params).id);
  if (!id) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if ((await attachScopeOf(userId, id))?.module) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { userId, uniPortal: access.uniPortal, id };
}

const refused = (out: Exclude<AttachActionResult, { ok: true }>) => NextResponse.json({ error: out.error }, { status: out.status });

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(params);
  if (g instanceof NextResponse) return g;
  const body = (await req.json().catch(() => null)) as { action?: unknown; language?: unknown } | null;
  const action = ACTIONS.find((a) => a === body?.action);
  if (!action) return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  try {
    const now = new Date();
    const out = action === "remap" ? await remapAttach(g.userId, g.id, teamLanguage(typeof body?.language === "string" ? body.language : null), now)
      : action === "retry" ? await retryAttach(g.userId, g.id, now)
        : await setAttachFocus(g.userId, g.id, action === "focus_on", now);
    if (!out.ok) return refused(out);
    if (out.started) {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(g.userId, "attach", origin);
        } catch (err) {
          console.error("[concepts/attach] kick failed:", err);
        }
      });
    }
    const lectureId = await attachLectureOf(g.userId, g.id);
    const view = lectureId ? await attachView(g.userId, lectureId, { uniPortal: g.uniPortal }) : null;
    if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(view);
  } catch (err) {
    console.error("[concepts/attach] PATCH failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(params);
  if (g instanceof NextResponse) return g;
  try {
    const out = await detachAttach(g.userId, g.id, new Date());
    if (!out.ok) return refused(out);
    return NextResponse.json({ removed: true });
  } catch (err) {
    console.error("[concepts/attach] DELETE failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
