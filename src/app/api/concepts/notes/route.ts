export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { markNoteRead, replyToNote } from "@/lib/concepts/concept-lead-notes";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * The team lead's notes to him (owner, 2026-11-28; `docs/concepts-lead.md`, `src/lib/concepts/concept-lead-notes.ts`).
 * His open ones come with the day view (`ConceptDayView.notes`), so this only takes one off or stores his answer:
 *
 *   POST {id, read: true} → {ok: true}: „Gelesen“ — the note leaves the desk; 404 when it is not an open note of his
 *   POST {id, reply: "…"} → {ok: true}: „Antworten“ [2026-12-30] — his words for the head tutor's next call (at most
 *                         `CONCEPT_POLICY.tutor.replyChars`), the note is read; 404 as above, 400 for a blank or longer one
 *
 * One status write: no model call, no drain, no plan row. Session (401), the `concepts` grant (403),
 * engine "team" (409 `{error:"engine"}`), tenant-scoped; a body of another shape 400.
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

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const body = (await req.json().catch(() => null)) as { id?: unknown; read?: unknown; reply?: unknown } | null;
  const reply = typeof body?.reply === "string" ? body.reply.trim() : null;
  if (!body || typeof body.id !== "string" || !body.id || body.id.length > 60 || (reply === null ? body.read !== true : !reply || reply.length > CONCEPT_POLICY.tutor.replyChars)) {
    return NextResponse.json({ error: "Expected {id: a note id, read: true} or {id, reply: his words}" }, { status: 400 });
  }
  if (!(await (reply === null ? markNoteRead(g.userId, body.id, new Date()) : replyToNote(g.userId, body.id, reply, new Date())))) return NextResponse.json({ error: "No open note with this id" }, { status: 404 });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
