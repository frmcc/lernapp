export const dynamic = "force-dynamic";

import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { escapeICS, formatICSDate, formatICSDateTime, buildCalendar, icsResponse } from "@/lib/reviews/ics";
import { intervalLabelFor } from "@/lib/reviews/srs";
import { resolveCalendarToken } from "@/lib/reviews/calendar-token";

/**
 * ICS feed of completed reviews (last 60 days) — the "done" companion
 * to /api/calendar.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  let userId: string | null = null;

  if (token) {
    // Preferred: read-only HMAC calendar token (can't be used as a Bearer API key).
    userId = await resolveCalendarToken(token);
    // Backward compat: legacy full-access apiToken (existing subscriptions).
    if (!userId) {
      const config = await prisma.appConfig.findUnique({ where: { apiToken: token } });
      if (config) userId = config.userId;
    }
  }

  if (!userId) {
    const session = await getServerSession(authOptions);
    userId = session?.user?.id || null;
  }

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

  const logs = await prisma.reviewLog.findMany({
    where: {
      userId: userId,
      completedAt: { gte: sixtyDaysAgo }
    },
    orderBy: { completedAt: "asc" },
    take: 1000,
    select: {
      id: true,
      subjectMain: true,
      subjectSub: true,
      level: true,
      passed: true,
      completedAt: true,
    },
  });

  const now = new Date();
  const eventLines: string[] = [];

  for (const log of logs) {
    const reviewDate = new Date(log.completedAt);
    const dateStr = formatICSDate(reviewDate);
    // An all-day event for the day it was completed
    const endDate = new Date(reviewDate);
    endDate.setDate(endDate.getDate() + 1);
    const endDateStr = formatICSDate(endDate);

    const interval = intervalLabelFor(log.level);
    const levelNum = log.level;
    const subjectLabel = log.subjectSub && log.subjectSub.trim() !== "" ? `${log.subjectMain} - ${log.subjectSub}` : log.subjectMain;
    const summary = log.passed ? `Completed: ${subjectLabel}` : `Repeat: ${subjectLabel}`;
    const description = [
      `Abgeschlossen am: ${reviewDate.toLocaleString("de-DE")}`,
      `Level: ${interval} (Level ${levelNum + 1})`,
    ].join("\n");

    eventLines.push(
      "BEGIN:VEVENT",
      `UID:srs-log-${log.id}@srs-quiz`,
      `DTSTAMP:${formatICSDateTime(now)}`,
      `DTSTART;VALUE=DATE:${dateStr}`,
      `DTEND;VALUE=DATE:${endDateStr}`,
      `SUMMARY:${escapeICS(summary)}`,
      `DESCRIPTION:${escapeICS(description)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT"
    );
  }

  // The ✅ in the calendar name is multi-byte — exactly the case the
  // octet-aware fold in lib/ics exists for (char-based folding split it).
  return icsResponse(buildCalendar("✅ Done Quiz Reviews", eventLines), "srs-done.ics");
}
