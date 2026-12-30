export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { LECTURE_ORDER_LIMITS, parseLectureOrderRequest, setLectureOrder } from "@/lib/concepts/concept-lecture-order";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = `Expected {semester: integer 0–999, subjectMain: a name of 1–${LECTURE_ORDER_LIMITS.subject} characters, uploadIds: 1–${LECTURE_ORDER_LIMITS.uploads} distinct ids, VL 1 first}`;

/**
 * His order of a module's lectures in the Bibliothek [owner, 2026-11-18] (`src/lib/concepts/concept-lecture-order.ts`;
 * the team library's „Reihenfolge ändern“, `src/hooks/useLectureOrder.ts`):
 *
 *   POST {semester, subjectMain, uploadIds}  → {ok: true}; uploadIds = every upload of the module, VL 1 first
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a body of another shape
 * 400; a list that is not exactly the module's uploads now (one came or went meanwhile) 409 `{error:"stale"}`, nothing
 * written. No date moves, no re-plan, no kick: „VL n“ is read anew wherever it shows.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  const request = parseLectureOrderRequest(await req.json().catch(() => null));
  if (!request) return NextResponse.json({ error: SHAPE }, { status: 400 });
  try {
    const res = await setLectureOrder(userId, request);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/library/order] the order was not saved:", err);
    return NextResponse.json({ error: "Failed to save the lecture order" }, { status: 500 });
  }
}
