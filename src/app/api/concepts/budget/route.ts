export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { recomputeMaskedDates, recomputeUserWindows } from "@/lib/concepts/concept-dial-schedule";
import { placeUserMocks } from "@/lib/concepts/concept-mock-placement";
import { fetchDayPlan } from "@/lib/concepts/concept-plan-queries";
import { saveBudget } from "@/lib/concepts/concept-profile-store";
import type { BudgetRequest } from "@/lib/concepts/library-views";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = "Expected at least one of {weekdays: seven minutes Mon..Sun, offToday: false, kernCap: integer}";

/**
 * The budget editor under the team engine (book §2.5, §5.4.4, §6.1 „budget“, D38;
 * `docs/concepts-exam.md › "Modulprofil, Altklausur, Budget"`):
 *
 *   POST {weekdays?, offToday?, kernCap?}  → ConceptDayView (today's day view as planned now); kicks the drain
 *
 * At least one field: `weekdays` seven finite minute counts (Monday first), `offToday` false („Heute doch
 * lernen“: a day off given back; „Heute frei nehmen“, true, is gone [owner, 2026-11-03] — today's study earns
 * tomorrow's TV time, `src/lib/concepts/tv-status.ts`), `kernCap` an integer (stored clamped to 1–6). The change is stored
 * (`src/lib/concepts/concept-profile-store.ts › saveBudget`); the study days it touched get their due
 * days masked again (`src/lib/concepts/concept-dial-schedule.ts › recomputeMaskedDates`: a new week
 * over the coming year, a day off over the coming month; the Kern cap alone touches none); then the
 * windows are re-planned and the mocks placed on the new capacity (`› recomputeUserWindows`,
 * `src/lib/concepts/concept-mock-placement.ts › placeUserMocks`) — a failure there is logged, the
 * change stands (the next deck read re-plans) — and the day view is read
 * (`src/lib/concepts/concept-plan-queries.ts › fetchDayPlan`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a
 * body of another shape 400. This route only kicks (D41): after the change, reason "tap".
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

/** The body as a `BudgetRequest` (its known fields only), or null: no field, or one of the wrong kind. */
function budgetRequestOf(body: unknown): BudgetRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const patch: BudgetRequest = {};
  if (b.weekdays !== undefined) {
    if (!Array.isArray(b.weekdays) || b.weekdays.length !== 7 || !b.weekdays.every((m) => typeof m === "number" && Number.isFinite(m))) return null;
    patch.weekdays = b.weekdays as number[];
  }
  if (b.offToday !== undefined) {
    if (typeof b.offToday !== "boolean" || b.offToday) return null;
    patch.offToday = b.offToday;
  }
  if (b.kernCap !== undefined) {
    if (typeof b.kernCap !== "number" || !Number.isInteger(b.kernCap)) return null;
    patch.kernCap = b.kernCap;
  }
  return Object.keys(patch).length ? patch : null;
}

/** The windows re-planned and the mocks placed on the new budget; a failure is logged and the change stands. */
async function replanAfterBudget(userId: string, now: Date): Promise<void> {
  try {
    await recomputeUserWindows(userId, now);
    await placeUserMocks(userId, now);
  } catch (err) {
    console.error("[concepts/budget] re-plan after the change failed (the next deck read re-plans):", err);
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const request = budgetRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: SHAPE }, { status: 400 });
  }
  try {
    const now = new Date();
    const range = await saveBudget(g.userId, request, now);
    if (range) await recomputeMaskedDates(g.userId, range.maskFrom, range.maskTo, now);
    await replanAfterBudget(g.userId, now);
    const view = (await fetchDayPlan(g.userId, now)).view;
    if (!view) throw new Error("concepts budget: today's plan came without its day view");
    // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await startDrainIfIdle(g.userId, "tap", origin);
      } catch (err) {
        console.error("[concepts/budget] kick failed:", err);
      }
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/budget] change failed:", err);
    return NextResponse.json({ error: "Failed to change the study budget" }, { status: 500 });
  }
}
