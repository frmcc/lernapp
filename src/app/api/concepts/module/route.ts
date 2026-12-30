export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { MODULE_NAME_MAX, parseRenameRequest, renameModule } from "@/lib/concepts/concept-module-rename";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = `Expected {semester: integer 0–999, subjectMain: the module's name, name: its new name of 1–${MODULE_NAME_MAX} characters}`;

/**
 * A module of Konzept-Lernen renamed — „Umbenennen“ on its card in the Bibliothek (owner, 2026-11-24;
 * `src/lib/concepts/concept-module-rename.ts › renameModule`):
 *
 *   POST {semester, subjectMain, name} → {ok: true, subjectMain: <the new name>}
 *
 * Every copy of the name moves (its rows, keys, switches, preset), the lectures last, so a rename cut short is finished by
 * the same request again. Refused before any write: 400 `{error: "name" | "same"}`, 404 `{error: "not_found"}`, 409
 * `{error: "taken" | "busy" | "code_taken"}` (another module holds the name; a Runde, mock, upload or build of it is in
 * work; another module holds the code the new name derives).
 *
 * Session (401), the `concepts` grant (403), tenant-scoped; a body of another shape 400. No model call, no drain kick, no
 * date written: the day plan reads the new name on its next read.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  const request = parseRenameRequest(await req.json().catch(() => null));
  if (!request) return NextResponse.json({ error: SHAPE }, { status: 400 });
  try {
    const res = await renameModule(userId, request, new Date());
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ ok: true, subjectMain: res.subjectMain }, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/module] rename failed (the same request again finishes it):", err);
    return NextResponse.json({ error: "Failed to rename the module" }, { status: 500 });
  }
}
