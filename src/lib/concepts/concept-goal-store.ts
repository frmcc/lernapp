/**
 * Where an upload's lecturer goals live (`concept-goals.ts`; docs/concepts-team-upload.md › "Lernziele"): the goal
 * reader's reducer records the verified goals once into its run's summary (`ConceptRun.summary.goals`, a compare-and-set
 * like the Kern bench's), where every reader part (`src/lib/quiz/team-knowledge-reads.ts › DB_KNOWLEDGE_READS`) and the
 * Reader join read them; at K1 each topic lecture stores its share (`ConceptLecture.goals`, with the ids of its units that
 * name them), which the lecture view reads (`concept-lecture-detail.ts`).
 *
 * Row by row, no `$transaction` (root rule 5); idempotent: a re-run records nothing new and writes the same rows.
 */
import { prisma } from "@/lib/db";
import { goalsOf, goalsOfTopic, type LecturerGoal } from "@/lib/concepts/concept-goals";

/** The run summary as an object ({} for anything else). */
function summaryOf(stored: string | null | undefined): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(stored || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Records a run's verified goals once — an empty list too: „the slides state none“ — and returns what the run holds then
 * (a re-run gets the first record back); null when the run is gone or its summary kept changing (three compare-and-set
 * tries): the readers then go without LECTURER_GOALS, as before the goal reader.
 */
export async function recordRunGoals(runId: string, goals: readonly LecturerGoal[]): Promise<LecturerGoal[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { summary: true } });
    if (!row) return null;
    const summary = summaryOf(row.summary);
    if (Array.isArray(summary.goals)) return goalsOf(summary.goals);
    const res = await prisma.conceptRun.updateMany({ where: { id: runId, summary: row.summary }, data: { summary: JSON.stringify({ ...summary, goals }) } });
    if (res.count) return [...goals];
  }
  return null;
}

/** A run's verified goals: [] before its goal reader recorded them, when it found none, or for a run without one. */
export async function runGoalsOf(runId: string): Promise<LecturerGoal[]> {
  const row = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { summary: true } });
  return row ? goalsOf(summaryOf(row.summary).goals) : [];
}

/**
 * K1: every topic lecture of the upload stores its goals (`concept-goals.ts › goalsOfTopic`: those naming one of its units,
 * with their ids, and those naming no unit at all); a lecture with none keeps `[]`. Returns the lectures written.
 */
export async function storeLectureGoals(
  userId: string, lectures: readonly { id: string; topicRef: string }[], units: readonly { handle: string; topicRef: string; goals?: string[] }[],
  idOf: (handle: string) => string | undefined, goals: readonly LecturerGoal[],
): Promise<number> {
  if (!goals.length) return 0;
  let written = 0;
  for (const lecture of lectures) {
    const mine = goalsOfTopic(goals, units, lecture.topicRef, idOf);
    if (!mine.length) continue;
    const res = await prisma.conceptLecture.updateMany({ where: { id: lecture.id, userId }, data: { goals: JSON.stringify(mine) } });
    written += res.count;
  }
  return written;
}
