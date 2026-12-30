// Exam rows from GET /api/exams and the local-day countdown helpers.

/** One exam row from GET /api/exams. */
export interface ExamRow { id: string; semester: number; subjectMain: string; label: string; date: string }

const EXAM_DAY_MS = 24 * 60 * 60 * 1000;

/** The exam's CALENDAR date as a local-midnight Date. Exam dates are entered
 *  as date-only strings and stored as UTC midnight; reading that instant with
 *  local getters shifts it a day backwards for every UTC-negative timezone,
 *  so the calendar fields are taken from the ISO string itself. */
export function examLocalDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Whole LOCAL days until the exam (0 = today, negative = past) — same
 *  day-boundary convention as isDueLocal, so "heute/morgen" flips at local
 *  midnight, not at the stored UTC timestamp. round() absorbs DST days. */
export function examDaysUntil(iso: string): number {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((examLocalDate(iso).getTime() - todayStart.getTime()) / EXAM_DAY_MS);
}

export function examCountdownLabel(iso: string, de: boolean): string {
  const d = examDaysUntil(iso);
  if (d < 0) return de ? "vorbei" : "past";
  if (d === 0) return de ? "heute" : "today";
  if (d === 1) return de ? "morgen" : "tomorrow";
  return de ? `in ${d} T.` : `in ${d} d`;
}
