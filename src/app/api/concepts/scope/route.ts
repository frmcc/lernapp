export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { prisma } from "@/lib/db";
import { recomputeUserWindows } from "@/lib/concepts/concept-dial-schedule";
import { restoreParked } from "@/lib/concepts/concept-catch-up";
import { applyFocus } from "@/lib/concepts/concept-focus-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import {
  T1_ONLY_NAME_MAX, parseCatchUpRequest, parseFocusOnlyRequest, parseGoalsOnlyRequest, parsePausedRequest, parseSemesterCatchUpRequest, parseSemesterPausedRequest,
  parseSprintRequest, parseT1OnlyRequest, setCatchUp, setFocusOnly, setGoalsOnly, setPaused, setSemesterPaused, setSprint, setT1Only, type T1OnlyWrite,
} from "@/lib/concepts/concept-t1-only";
import { studyDayIso } from "@/lib/concepts/concept-contract";
import { ensureSprintRun } from "@/lib/concepts/concept-team-runs";
import { moduleKeyOf } from "@/lib/concepts/concept-plan-load";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = `Expected {semester: integer 0–999, subjectMain: a name of 1–${T1_ONLY_NAME_MAX} characters, t1Only: boolean} or the same with paused, catchUp or sprint: boolean, or {semester, paused} or {semester, catchUp} for a whole semester`;

/**
 * A module's study scope under the team engine — „Nur T1 lernen“ in the Bibliothek (owner, 2026-11-01;
 * `src/lib/concepts/concept-t1-only.ts`, `docs/concepts-schedule.md › "Nur T1"`):
 *
 *   POST {semester, subjectMain, t1Only}     → {ok: true, t1Only}; kicks the drain
 *   {focusOnly} and {goalsOnly} (the two strict switches) are switched off in this copy: 400 while
 *   `CONCEPT_POLICY.examCues.on` is false
 *   POST {semester, subjectMain, paused}     → {ok: true, paused}; „Modul pausieren“ (owner, 2026-11-24), the same way
 *   POST {semester, paused}                  → {ok: true, paused}; every module of that semester in one write
 *   POST {semester, subjectMain, catchUp}    → {ok: true, catchUp, restored}; „Aufholen“ (owner, 2026-11-28)
 *   POST {semester, catchUp}                 → {ok: true, catchUp, restored}; every module of that semester in one write
 *   POST {semester, subjectMain, sprint}     → {ok: true, sprint, restored}; „Klausur-Sprint“ (owner, 2026-12-29)
 *
 * The switch is stored per module key (`src/lib/concepts/concept-t1-only.ts › setT1Only`: one compare-and-set on
 * `AppConfig.conceptT1Only`; the state it already has writes nothing), no memory row is written. After a change the windows
 * are re-planned (`src/lib/concepts/concept-dial-schedule.ts › recomputeUserWindows`, as the budget route does) — a failure
 * there is logged and the change stands (the next deck read re-plans); the day plan reads the switch on its next read.
 * A strict switch — „Nur Kontrollfragen“ (`› setFocusOnly`) or „Nur Folien-Hinweise“ (`› setGoalsOnly`, the lectures' own
 * Lernziele and Prüffragen as a source) — first has the focus writer mark or wake the module's rows
 * (`src/lib/concepts/concept-focus-store.ts › applyFocus`: markers only, no date); a failure there is logged too — the
 * night's `reconcileFocus` writes what is missing. A body is read as ONE switch: `t1Only`, else `focusOnly`, else `goalsOnly`,
 * else `paused` (without `subjectMain`: the semester's modules, read from his lectures — `› setSemesterPaused`), else
 * `catchUp` the same two ways. „Aufholen“ (`› setCatchUp`) rests nothing: while on, the night parks nothing of the module, and
 * every „on“ brings back what was parked before he ever answered it (`src/lib/concepts/concept-catch-up.ts ›
 * restoreParked` — also on an „on“ that changed nothing, so a failed restore is repaired by sending it again; a failure
 * there is logged and the switch stands). `restored` counts the rows that reached his daily practice: not the ones another
 * switch of the module rests, nor the ones his attached Kontrollfragen keep in their background.
 *
 * „Klausur-Sprint“ (`› setSprint`, docs/concepts-sprint.md) comes last: every „on“ restores the parked rows the same way, and
 * asks the team for the sprint's first deep questions (`concept-team-runs.ts › ensureSprintRun`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a body of another shape
 * 400. This route only kicks (D41): after the request, reason "tap".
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
  const body: unknown = await req.json().catch(() => null);
  const cues = CONCEPT_POLICY.examCues.on; // off in this copy: a strict switch's body is no request (400)
  const t1 = parseT1OnlyRequest(body), files = t1 || !cues ? null : parseFocusOnlyRequest(body), goals = t1 || files || !cues ? null : parseGoalsOnlyRequest(body);
  const strict = files ?? goals; // a strict switch: the focus writer marks the rows after it
  const pause = t1 || strict ? null : parsePausedRequest(body), term = t1 || strict || pause ? null : parseSemesterPausedRequest(body);
  const caught = t1 || strict || pause || term ? null : parseCatchUpRequest(body), termCaught = t1 || strict || pause || term || caught ? null : parseSemesterCatchUpRequest(body);
  const sprint = t1 || strict || pause || term || caught || termCaught ? null : parseSprintRequest(body);
  try {
    const now = new Date();
    let res: T1OnlyWrite;
    let catching: { semester: number; subjectMain: string }[] | null = null;
    if (t1) res = await setT1Only(g.userId, t1, now);
    else if (strict) res = await (files ? setFocusOnly : setGoalsOnly)(g.userId, strict, now);
    else if (pause) res = await setPaused(g.userId, pause, now);
    else if (term) {
      // the semester's modules as his lectures name them (a module is its lectures' subject)
      const modules = await prisma.conceptLecture.findMany({ where: { userId: g.userId, semester: term.semester }, distinct: ["subjectMain"], select: { semester: true, subjectMain: true } });
      res = await setSemesterPaused(g.userId, modules, term.on, now);
    } else if (caught || termCaught) {
      catching = caught ? [caught] : await prisma.conceptLecture.findMany({ where: { userId: g.userId, semester: termCaught?.semester }, distinct: ["subjectMain"], select: { semester: true, subjectMain: true } });
      res = await setCatchUp(g.userId, catching, (caught ?? termCaught)?.on === true, now);
    } else if (sprint) {
      if (sprint.on) catching = [sprint];
      res = await setSprint(g.userId, sprint, now);
    } else return NextResponse.json({ error: SHAPE }, { status: 400 });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    let restored = 0;
    if (res.changed || (catching && res.on)) {
      try {
        if (strict) await applyFocus(g.userId, strict, now);
        if (catching && res.on) restored = (await restoreParked(g.userId, catching, now)).planned;
        await recomputeUserWindows(g.userId, now);
        // [owner, 2026-12-30] an upload writes no deep questions: the first ones now, not tonight (nothing when it still waits)
        if (sprint && res.on) await ensureSprintRun(g.userId, { key: moduleKeyOf(sprint), studyDay: studyDayIso(now), by: `on:${moduleKeyOf(sprint)}` }, now);
      } catch (err) {
        console.error("[concepts/scope] re-plan after the switch failed (the next deck read re-plans):", err);
      }
    }
    // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await startDrainIfIdle(g.userId, "tap", origin);
      } catch (err) {
        console.error("[concepts/scope] kick failed:", err);
      }
    });
    if (sprint) return NextResponse.json({ ok: true, sprint: res.on, restored }, { headers: NO_STORE });
    if (catching) return NextResponse.json({ ok: true, catchUp: res.on, restored }, { headers: NO_STORE });
    return NextResponse.json({ ok: true, [t1 ? "t1Only" : files ? "focusOnly" : goals ? "goalsOnly" : "paused"]: res.on }, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/scope] switch failed:", err);
    return NextResponse.json({ error: "Failed to change the module's study scope" }, { status: 500 });
  }
}
