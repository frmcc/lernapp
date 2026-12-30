export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { DESK_SWITCH_NAMES, parseDeskSwitchRequest, setDeskSwitch } from "@/lib/concepts/concept-desk-switches";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = `Expected {name: ${DESK_SWITCH_NAMES.map((n) => `"${n}"`).join(" | ")}, on: boolean}`;

/**
 * His personal switch on the Heute desk under the team engine (owner, 2026-11-29; `src/lib/concepts/concept-desk-switches.ts`,
 * `docs/concepts-desk.md › "Kurzstart"`):
 *
 *   POST {name: "shortStart", on}     → {ok: true, name, on}   „Kurzstart“
 *
 * Stores the switch (`› setDeskSwitch`: `AppConfig.conceptShortStart`) and nothing else. It changes nothing of what is planned
 * or when it is due — the short start only splits the day's planned items into Runden differently, and it is read with
 * every plan — so no window is re-planned, no date is written and nothing is kicked; the desk reads the deck again after
 * the answer. („Überblick zuerst“, the name "overviewFirst", was removed the day it was built: 400 now.)
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), his own row only; a body of another
 * shape 400.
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
  const request = parseDeskSwitchRequest(await req.json().catch(() => null));
  if (!request) return NextResponse.json({ error: SHAPE }, { status: 400 });
  try {
    await setDeskSwitch(g.userId, request.name, request.on);
    return NextResponse.json({ ok: true, name: request.name, on: request.on }, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/desk-switch] change failed:", err);
    return NextResponse.json({ error: "Failed to change the switch" }, { status: 500 });
  }
}
