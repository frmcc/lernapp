export const dynamic = "force-dynamic";

import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { recomputeConceptSchedule } from "@/lib/concepts/concept-schedule";
import { accessForUser } from "@/lib/access/access";
import { berlinDayNumber } from "@/lib/concepts/concept-days";
import { realignInFull, recomputeExamDials } from "@/lib/concepts/concept-dial-schedule";

/**
 * Exams ("Klausur", "Midterm", …) per module — the input to Konzept-Lernen's exam-aware
 * scheduling. Every write re-plans the module under both engines (the ladder's concepts,
 * the team's dials), each from its pristine dates, so create/edit/delete are fully
 * reversible. The re-plans are idempotent + CAS-guarded and run AFTER the exam write (not in
 * a transaction — a long tx would hold the driver adapter's global mutex and stall the whole
 * app). A re-plan hiccup therefore never rolls back the exam write and never blocks the
 * response — it self-heals on the next exam edit or grade. Tenant-scoped. v1's own recompute
 * (`rescheduled`, its quiz items) left with v1 on 2026-11-29 (docs/decisions.md).
 */

const MAX_LABEL = 60;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function parseDate(input: unknown): Date | null {
  if (typeof input !== "string" || !input) return null;
  const d = new Date(input);
  if (isNaN(d.getTime())) return null;
  const now = Date.now();
  // Sanity window: a Klausur a year back or three years out is a typo.
  if (d.getTime() < now - YEAR_MS || d.getTime() > now + 3 * YEAR_MS) return null;
  return d;
}

/** The ladder engine's re-plan (docs/concepts.md §7 "exams"): its own try/catch, so its failure
 *  can never alter the team's `dialsRescheduled`; only for a user with concepts in the module
 *  (one cheap lookup), so every other response stays byte-identical. */
async function safeRecomputeConcepts(userId: string, semester: number, subjectMain: string): Promise<number> {
  try {
    const any = await prisma.concept.findFirst({ where: { userId, semester, subjectMain }, select: { id: true } });
    if (!any) return 0;
    return (await recomputeConceptSchedule(userId, semester, subjectMain)).rescheduled;
  } catch (err) {
    console.error("[exams] concept recompute failed (the next exam write or grade re-plans):", err);
    return 0;
  }
}

/** The v2 count joins the response only when it is > 0. */
const conceptsPart = (n: number) => (n > 0 ? { conceptsRescheduled: n } : {});

/** The team engine's twin (docs/concepts-exam.md, `concept-dial-schedule.ts › recomputeExamDials`): the study-day mask
 *  around the old and new exam days, the windows, sweeps and Teil pulls, the mocks. Its own try/catch, so it can never
 *  zero or alter the ladder's `conceptsRescheduled`; only for an account on engine "team" (grant and
 *  switch), so every other response stays byte-identical. A failure leaves the next deck read a full re-plan, masks
 *  included (`› realignInFull`; another server process re-plans on its first read of the next study day). */
async function safeRecomputeDials(userId: string, examDays: number[]): Promise<number> {
  try {
    if ((await accessForUser(userId)).conceptEngine !== "team") return 0;
    return await recomputeExamDials(userId, examDays, new Date());
  } catch (err) {
    console.error("[exams] dial recompute failed (the next deck read re-plans in full):", err);
    realignInFull(userId);
    return 0;
  }
}

/** The team count joins the response only when it is > 0. */
const dialsPart = (n: number) => (n > 0 ? { dialsRescheduled: n } : {});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const exams = await prisma.exam.findMany({
      where: { userId: session.user.id },
      orderBy: { date: "asc" },
      select: { id: true, semester: true, subjectMain: true, label: true, date: true },
    });
    return NextResponse.json({ exams });
  } catch (err) {
    console.error("[exams] list failed:", err);
    return NextResponse.json({ error: "Failed to load exams" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  try {
    const body = await req.json();

    if (body.action === "create") {
      const subjectMain = typeof body.subjectMain === "string" ? body.subjectMain.trim().slice(0, 200) : "";
      const semester = Number.isInteger(body.semester) && body.semester >= 1 && body.semester <= 30 ? body.semester : null;
      const label = (typeof body.label === "string" && body.label.trim() ? body.label.trim() : "Klausur").slice(0, MAX_LABEL);
      const date = parseDate(body.date);
      if (!subjectMain || semester === null || !date) {
        return NextResponse.json({ error: "subjectMain, semester and a plausible date are required" }, { status: 400 });
      }
      const exam = await prisma.exam.create({
        data: { userId, semester, subjectMain, label, date },
        select: { id: true, semester: true, subjectMain: true, label: true, date: true },
      });
      const concepts = await safeRecomputeConcepts(userId, semester, subjectMain);
      const dials = await safeRecomputeDials(userId, [berlinDayNumber(exam.date)]);
      return NextResponse.json({ exam, ...conceptsPart(concepts), ...dialsPart(dials) });
    }

    if (body.action === "update") {
      const existing = await prisma.exam.findFirst({
        where: { id: typeof body.id === "string" ? body.id : "", userId },
      });
      if (!existing) {
        return NextResponse.json({ error: "Not Found" }, { status: 404 });
      }
      const data: { label?: string; date?: Date } = {};
      if (body.label !== undefined) {
        const label = typeof body.label === "string" ? body.label.trim().slice(0, MAX_LABEL) : "";
        if (!label) return NextResponse.json({ error: "Invalid label" }, { status: 400 });
        data.label = label;
      }
      if (body.date !== undefined) {
        const date = parseDate(body.date);
        if (!date) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
        data.date = date;
      }
      let exam;
      try {
        exam = await prisma.exam.update({
          where: { id: existing.id },
          data,
          select: { id: true, semester: true, subjectMain: true, label: true, date: true },
        });
      } catch (err) {
        // Raced with a concurrent delete of the same exam → clean 404, not 500.
        if (err && typeof err === "object" && (err as { code?: string }).code === "P2025") {
          return NextResponse.json({ error: "Not Found" }, { status: 404 });
        }
        throw err;
      }
      const concepts = await safeRecomputeConcepts(userId, existing.semester, existing.subjectMain);
      const dials = await safeRecomputeDials(userId, [berlinDayNumber(existing.date), berlinDayNumber(exam.date)]);
      return NextResponse.json({ exam, ...conceptsPart(concepts), ...dialsPart(dials) });
    }

    if (body.action === "delete") {
      const existing = await prisma.exam.findFirst({
        where: { id: typeof body.id === "string" ? body.id : "", userId },
      });
      if (!existing) {
        return NextResponse.json({ error: "Not Found" }, { status: 404 });
      }
      try {
        await prisma.exam.delete({ where: { id: existing.id } });
      } catch (err) {
        // Already deleted by a concurrent request → idempotent success below.
        if (!(err && typeof err === "object" && (err as { code?: string }).code === "P2025")) {
          throw err;
        }
      }
      // Remaining exams (if any) re-govern the module; none → the pristine plan back.
      const concepts = await safeRecomputeConcepts(userId, existing.semester, existing.subjectMain);
      const dials = await safeRecomputeDials(userId, [berlinDayNumber(existing.date)]);
      return NextResponse.json({ deleted: existing.id, ...conceptsPart(concepts), ...dialsPart(dials) });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("[exams] write failed:", err);
    return NextResponse.json({ error: "Failed to save exam" }, { status: 500 });
  }
}
