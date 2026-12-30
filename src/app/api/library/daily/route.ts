export const dynamic = "force-dynamic";

/**
 * The Abendkapitel trigger (docs/daily-reading.md §5.2) — what the server's
 * cron calls (scripts/vps-cron.sh; the Cloud Scheduler jobs of the same names
 * are paused since 2026-11-26). Three phases, one route:
 *
 *   19:00  POST {"phase":"run"}     choose tonight's chapter (2+ Abo calls)
 *   20:00  POST {"phase":"notify"}  push "your chapter is ready" for a run
 *                                   that exists and was not yet read
 *   22:30  POST {"phase":"late"}    the same run again, but ONLY for a day
 *                                   that has no chapter yet — and it pushes
 *                                   its own reveal, because 20:00 is gone
 *
 * Bearer-secret auth (DAILY_READING_SECRET) — no session, this is a machine
 * endpoint. The RUN phase returns 202 immediately and does the work in
 * after(): the caller's deadline is short (the cron's curl --max-time 300;
 * Cloud Scheduler's capped at 30 minutes) and a slow evening outlasts it. The
 * rented server is always on, so the work runs to its end; Cloud Run needed
 * --no-cpu-throttling for this shape. The NOTIFY phase is a cheap read +
 * webpush, answered synchronously.
 *
 * WHO runs is not in the request: every account whose admin grant says
 * `dailyReading` (in practice: exactly one). The grant is the single-tenancy
 * gate, so the route re-resolves it per user rather than trusting a body.
 *
 * Idempotent by construction — DailyReading is unique per (user, day), so
 * the caller's retry re-does the evening instead of duplicating it, and with
 * `subscriptionOnly` a failed Abo call already FAILED loudly rather than
 * billing anyone (that retry is therefore doing real work). A failure that
 * throws still leaves a row: the pipeline is entered through
 * `runDailyReadingGuarded`, so the dashboard can tell a dead run apart from an
 * evening the job never reached.
 *
 * ONE CLOCK PER REQUEST. `now` is read once at the top and everything below —
 * the run's own `forDate`, both guards, the reveal push — is derived from it.
 * Re-reading the clock in the push step is how a late run that finished after
 * Berlin midnight looked up yesterday's row, found nothing, and announced
 * nothing.
 */
import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import crypto from "crypto";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/db";
import { runDailyReadingGuarded, dayStart, dailyReadingUsers, shouldLatePhaseRun } from "@/lib/reading/daily-reading";
import { sendPushNotification } from "@/lib/platform/push";

/** Same in-flight window as the podcast route: a hung job blocks retriggers
 *  for this long, then Scheduler's next attempt gets through.
 *
 *  THE LATE PHASE CANNOT USE IT — see the guard below. */
const IN_FLIGHT_MS = 30 * 60 * 1000;

function authorized(req: NextRequest): boolean {
  const secret = process.env.DAILY_READING_SECRET?.trim();
  if (!secret) return false; // unset secret = endpoint off, never open
  const got = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim());
  const want = Buffer.from(secret);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** The reveal push. ONE implementation, two callers: the 20:00 notify phase
 *  sends it for the whole account list, and a LATE run sends it for the single
 *  user it just produced a chapter for — a chapter chosen at 22:30 has already
 *  missed 20:00, so it has to announce itself or it stays silent until the
 *  owner happens to open the app. Re-checking the row here (rather than
 *  trusting the caller) is what keeps "already read" and "not ready" honest in
 *  both.
 *
 *  `forDate` IS PASSED IN, NEVER RE-DERIVED. It used to call `dayStart()`
 *  itself, which is a different day than the run's as soon as a 22:30 run
 *  finishes after Berlin midnight: the chapter is stored under the day it was
 *  chosen for, the push looked under the new one, found no row, and reported
 *  "no run today" into a return value nobody read. Both callers now hand down
 *  the day the request pinned, and both log what came back. */
async function notifyReveal(
  user: { id: string; email: string | null },
  forDate: Date,
): Promise<{ user: string | null; pushed: boolean; reason?: string }> {
  const reading = await prisma.dailyReading.findUnique({
    where: { userId_forDate: { userId: user.id, forDate } },
    select: { id: true, status: true, readAt: true, chapterId: true },
  });
  if (!reading || reading.status !== "ready") {
    return { user: user.email, pushed: false, reason: reading?.status ?? "no run today" };
  }
  if (reading.readAt) {
    return { user: user.email, pushed: false, reason: "already read" };
  }
  // Soft reference — the chapter row names the push, its absence does not
  // break it.
  const chapter = await prisma.libraryChapter.findUnique({
    where: { id: reading.chapterId },
    select: { title: true, wordCount: true, book: { select: { author: true } } },
  });
  await sendPushNotification({
    userId: user.id,
    title: "Your chapter for tonight",
    body: chapter
      ? `${chapter.book.author} — "${chapter.title}" (~${Math.max(1, Math.round(chapter.wordCount / 200))} min)`
      : "Tonight's reading is ready.",
    tag: "daily-reading",
    url: "/",
  });
  return { user: user.email, pushed: true };
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let phase = "run";
  try {
    const body = await req.json();
    if (body?.phase === "notify") phase = "notify";
    else if (body?.phase === "late") phase = "late";
  } catch {
    /* empty body = run */
  }
  // "late" is the 19:00 run with a guard in front of it — same pipeline, same
  // code path, only fewer users reach it.
  const lateRun = phase === "late";

  // The one clock this request uses (header). `today` is Berlin midnight, the
  // key every stage of the evening writes under.
  const now = new Date();
  const today = dayStart(now);

  const users = await dailyReadingUsers();
  if (!users.length) {
    return NextResponse.json({ error: "no account carries the dailyReading grant" }, { status: 409 });
  }

  // ── 20:00 — the reveal push ──
  if (phase === "notify") {
    const results: { user: string | null; pushed: boolean; reason?: string }[] = [];
    for (const user of users) {
      const outcome = await notifyReveal(user, today);
      // Scheduler throws the response body away, so the log line is the only
      // record that 20:00 happened at all.
      console.log(`[DailyReading] reveal ${user.email}: ${outcome.pushed ? "pushed" : `not pushed — ${outcome.reason}`}`);
      results.push(outcome);
    }
    return NextResponse.json({ phase, results });
  }

  // ── 19:00 — the run · 22:30 — the late second chance ──
  //
  // The 19:00 run can only read the assessments that EXIST at 19:00. On a
  // lecture evening the owner studies afterwards, the run finds zero reviews,
  // writes `skipped` — and nothing ever re-triggers, so the feature is silent
  // on exactly the evenings it was built for. The late phase is that second
  // chance; the pipeline below is unchanged, because it is idempotent by
  // construction (header above: every stage upserts on userId_forDate).
  //
  // THE GUARD MUST READ DailyReading, NOT BackgroundJob. The in-flight check
  // below only asks whether a job is *running*, and the 19:00 job is long
  // since `done` by 22:30 — so on its own it would wave the late run straight
  // through and re-pick an evening that already has a chapter, at the cost of
  // two more subscription calls and a different book than the one already
  // pushed at 20:00.
  //
  // AND THE OTHER WAY ROUND: when the 19:00 job is NOT done by 22:30, there is
  // no DailyReading row yet either — a run writes one only when it ends — so
  // this guard sees nothing and the in-flight one has to catch it. That is why
  // the window below widens for the late phase.
  const started: string[] = [];
  const skipped: { user: string | null; reason: string }[] = [];

  for (const user of users) {
    if (lateRun) {
      const row = await prisma.dailyReading.findUnique({
        where: { userId_forDate: { userId: user.id, forDate: today } },
        select: { status: true },
      });
      // The decision itself lives in src/lib/reading/daily-reading.ts (and is pinned
      // there): a missing row or `skipped` may be re-run, everything else has
      // had its evening decided.
      if (!shouldLatePhaseRun(row)) {
        skipped.push({ user: user.email, reason: `already ${row?.status}` });
        continue;
      }
    }

    // THE OTHER BRAKE, and it has two settings.
    //
    // Normal path: 30 minutes. It exists for a job that hung and will never
    // finish — at 19:00 the only daily_reading job that can still be
    // `processing` IS a hung one, and Scheduler's next attempt has to get past
    // it eventually. Keep it.
    //
    // Late path: the whole owner's day. The DailyReading row is written only at
    // terminal points, so a 19:00 run STILL CHOOSING at 22:30 has written
    // nothing for the guard above to see — and at 210 minutes old it is far
    // outside any 30-minute window. Both brakes waved it through, a second
    // pipeline started, and the evening cost two more subscription calls and a
    // race between two writers on one row. Any unfinished job created since
    // Berlin midnight now blocks the late phase.
    //
    // The trade: a job whose container died leaves `processing` behind and
    // costs that evening its second chance. That is the cheaper mistake — the
    // 19:00 run is unaffected the next day, and a duplicate run is not.
    const inFlightSince = lateRun ? today : new Date(now.getTime() - IN_FLIGHT_MS);
    const inFlight = await prisma.backgroundJob.findFirst({
      where: {
        userId: user.id,
        type: "daily_reading",
        status: { in: ["pending", "processing"] },
        createdAt: { gte: inFlightSince },
      },
      select: { id: true },
    });
    if (inFlight) {
      skipped.push({ user: user.email, reason: "already running" });
      continue;
    }

    const job = await prisma.backgroundJob.create({
      data: { type: "daily_reading", status: "processing", subjectMain: "Abendkapitel", subjectSub: "Library", userId: user.id },
    });
    started.push(user.email ?? user.id);

    after(async () => {
      try {
        // Guarded: a thrown pipeline (SubscriptionOnlyError is the expected one
        // here) writes its own `error` row for `now`'s day before coming back,
        // so the dashboard shows a failed evening instead of no card at all.
        // `now` is the request's clock — the row and the push below share it.
        const result = await runDailyReadingGuarded({
          userId: user.id,
          ai: new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }),
          progress: (m) => console.log(`[DailyReading] ${m}`),
          now,
        });
        console.log(`[DailyReading] ${user.email}: ${result.status} — ${result.detail}`);
        await prisma.backgroundJob.update({
          where: { id: job.id },
          data: {
            status: result.status === "error" ? "error" : "done",
            error: result.status === "error" ? result.detail : null,
            completedAt: new Date(),
          },
        });
        // The 20:00 notify job is hours gone by the time a late run finishes,
        // so the late run carries its own reveal. Its own catch: the chapter
        // exists either way, and a dead push subscription must not turn a
        // successful evening into an errored job.
        if (lateRun && result.status === "ready") {
          const outcome = await notifyReveal(user, today).catch((e) => {
            console.error("[DailyReading] late push failed:", e);
            return null;
          });
          // A silent "no run today" from a mismatched day is exactly what this
          // step used to swallow — so the outcome is logged, not discarded.
          if (outcome) {
            console.log(`[DailyReading] late reveal ${user.email}: ${outcome.pushed ? "pushed" : `not pushed — ${outcome.reason}`}`);
          }
        }
      } catch (err) {
        // Reached only by something OUTSIDE the pipeline now (the job update
        // itself, the push): runDailyReadingGuarded returns rather than throws.
        console.error("[DailyReading] run failed:", err);
        await prisma.backgroundJob.update({
          where: { id: job.id },
          data: { status: "error", error: String(err).slice(0, 500), completedAt: new Date() },
        }).catch(() => {});
      }
    });
  }

  return NextResponse.json({ phase, started, skipped }, { status: 202 });
}
