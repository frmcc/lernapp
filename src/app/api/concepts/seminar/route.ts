export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { seminarView } from "@/lib/concepts/concept-seminar-queries";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { isDeckForm } from "@/lib/quiz/concept-team-attach";
import { seminarModuleOf, startDeckAttachModule, startSeminar } from "@/lib/quiz/concept-team-seminar";
import { kickIfStale, kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/**
 * The seminars of one module (owner, 2026-11-05: a seminar uploaded for the whole module from the upload menu or the
 * Bibliothek's module card; docs/concepts-attach.md › "Seminare eines Moduls"; R8):
 *
 *   GET  ?semester=&subjectMain=&language=&uni=1 → `SeminarView` (`src/lib/concepts/concept-seminar-queries.ts ›
 *        seminarView`; `uni=1` with the `uniPortal` grant also lists the module's portal files, seminars first); while a
 *        mapping is open a stale drain is kicked after the answer (`kickIfStale`), as every team poll does.
 *   POST multipart {semester, subjectMain, file | uniDid, language} → 201 `SeminarView`; every refusal before any write as
 *        `{ error }` in the request's language (`src/lib/quiz/concept-team-seminar.ts › startSeminar`); the new run kicks
 *        the drain after the answer (`startDrainIfIdle`, reason "attach").
 *   POST multipart {semester, subjectMain, deck: "1", language} → 201 `{ok, started, skipped}`: „Prüffragen der Folien
 *        nachlesen“ for every ready team lecture of the module (owner, 2026-11-17; `› startDeckAttachModule`), no file.
 *        Switched off in this copy (`CONCEPT_POLICY.examCues`): such a form answers 400 like any form without a file.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{ error: "engine" }`), as `concepts/attach`; a malformed
 * module 400. No credit gate: the run's two calls are metered by the drain's credits park. Logic lives in the lib.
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
  const q = req.nextUrl.searchParams;
  const mod = seminarModuleOf(q.get("semester"), q.get("subjectMain"));
  if (!mod) return NextResponse.json({ error: "Invalid module" }, { status: 400 });
  try {
    const view = await seminarView(g.userId, mod, { uniPortal: g.uniPortal, uni: q.get("uni") === "1" });
    if (view.pollMs !== null) {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await kickIfStale(g.userId, origin);
        } catch (err) {
          console.error("[concepts/seminar] kick failed:", err);
        }
      });
    }
    return NextResponse.json(view);
  } catch (err) {
    console.error("[concepts/seminar] GET failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const form = await req.formData().catch(() => null);
  try {
    const decks = CONCEPT_POLICY.examCues.on && isDeckForm(form) ? await startDeckAttachModule(g.userId, form) : null;
    const started = decks ?? await startSeminar(g.userId, form, { uniPortal: g.uniPortal });
    if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await startDrainIfIdle(g.userId, "attach", origin);
      } catch (err) {
        console.error("[concepts/seminar] kick failed:", err);
      }
    });
    if (decks?.ok) return NextResponse.json({ ok: true, started: decks.started, skipped: decks.skipped }, { status: 201 });
    return NextResponse.json(await seminarView(g.userId, started.module, { uniPortal: g.uniPortal }), { status: 201 });
  } catch (err) {
    console.error("[concepts/seminar] POST failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
