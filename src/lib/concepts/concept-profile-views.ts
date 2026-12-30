/**
 * What GET /api/concepts/profiles shows in the Konzept-Lernen team engine (book §5.4.9, §6.8;
 * docs/concepts-exam.md): his exam profiles per module × Teil, his Exam rows for the forms'
 * Teil selects, his calibration over the last 7 and 28 study days
 * with the forecasts of his mocks, and his app mocks. The readiness rows are the day view's and reach the panel from the
 * deck (`ProfilesData.readiness` stays empty). Reads only: the writes behind the same route
 * are `src/lib/concepts/concept-profile-store.ts`'s.
 *
 * Calibration: `src/lib/concepts/concept-calibration.ts › calibrationBuckets` over his graded spaced
 * practice answers, each module (a module code: Teil I and Teil II of one module share it) named
 * by its subjects. Forecasts: an app mock he sat (submitted or graded) and an Altklausur he entered
 * („paper“), each with its prediction, dated inside the window — an app mock by the day he started
 * it, a paper mock by the day he wrote it; „Ergebnis“ only once graded.
 */
import { prisma } from "@/lib/db";
import { CALIBRATION_TREND_WEEKS, calibrationBuckets, calibrationWindowStart, weekStartOf, type CalibrationAttempt } from "@/lib/concepts/concept-calibration";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import type { AttemptStatus, ClimbContext, Confidence } from "@/lib/concepts/concept-item-contract";
import { dayOf, dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { mockViewOf } from "@/lib/concepts/concept-mocks";
import { EXAM_FORMATS, type ExamFormat, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { CalibrationView, ProfilesData } from "@/lib/concepts/library-views";
import type { MockView } from "@/lib/concepts/study-views";

// SECTIONS (grep "^// §"): §1 profiles, exams, mocks · §2 calibration · §3 the view

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};
const teilOf = (n: number): 0 | 1 | 2 => (n === 1 || n === 2 ? n : 0);
const pick = <T extends string>(v: string | null, allowed: readonly T[]): T | null => ((allowed as readonly string[]).includes(v ?? "") ? (v as T) : null);
/** A row's module code; the column's default "" reads as the subject's derived code (`concept-mocks.ts › mockViewOf`'s rule). */
const codeOf = (r: { moduleCode: string; subjectMain: string }): string => r.moduleCode || moduleCodeOf(r.subjectMain);

// §1 profiles, exams, mocks

type ProfileRow = Awaited<ReturnType<typeof readProfiles>>[number];
const readProfiles = (userId: string) => prisma.conceptModuleProfile.findMany({
  where: { userId }, orderBy: [{ semester: "asc" }, { subjectMain: "asc" }, { teil: "asc" }],
  select: { id: true, semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, formatMix: true, durationMin: true, aids: true, literature: true,
    teilScope: true, software: true, successorCode: true, hasAltklausur: true, source: true, note: true, confirmedAt: true },
});

/** A stored profile as the form reads it back: the JSON columns parsed tolerantly (a share that is no
 *  positive number, an aid or chapter that is no string, an unknown enum value is left out). */
function profileOf(r: ProfileRow): ModuleProfile {
  const rawMix = json<Record<string, unknown>>(r.formatMix, {});
  const formatMix: Partial<Record<ExamFormat, number>> = {};
  for (const f of EXAM_FORMATS) {
    const v = rawMix?.[f];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) formatMix[f] = v;
  }
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);
  const lit = json<{ slides?: unknown; chapters?: unknown }>(r.literature, {});
  return {
    id: r.id, semester: r.semester, subjectMain: r.subjectMain, moduleCode: r.moduleCode, teil: teilOf(r.teil), examId: r.examId,
    formatMix, durationMin: r.durationMin, aids: strings(json<unknown>(r.aids, [])),
    literature: { slides: typeof lit?.slides === "boolean" ? lit.slides : true, chapters: strings(lit?.chapters) },
    teilScope: r.teilScope === "cumulative" ? "cumulative" : "own", software: pick(r.software, ["spss", "r", "none"] as const), successorCode: r.successorCode,
    hasAltklausur: r.hasAltklausur, source: pick(r.source, ["trainex", "lecturer", "altklausur", "estimate"] as const), note: r.note,
    confirmedAt: r.confirmedAt ? r.confirmedAt.toISOString() : null,
  };
}

type MockRow = Awaited<ReturnType<typeof readMocks>>[number];
/** Every mock of his, app and paper: the app mocks are listed, both kinds forecast. */
const readMocks = (userId: string) => prisma.conceptMock.findMany({
  where: { userId },
  select: { id: true, kind: true, semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, plannedDay: true, status: true, durationMin: true,
    predictedScore: true, score: true, pinned: true, startedAt: true, submittedAt: true, createdAt: true },
});

/** His app mocks as the day view shows them (`concept-mocks.ts › mockViewOf`): by planned day (none
 *  last), then subject and Teil. A paper mock is a result, never a sitting, and is not listed. */
function mockViews(mocks: readonly MockRow[]): MockView[] {
  const app = mocks.filter((m) => m.kind !== "paper").map((m) => ({ row: m, day: dayOf(m.plannedDay) }));
  app.sort((a, b) => (a.day ?? Infinity) - (b.day ?? Infinity) || a.row.subjectMain.localeCompare(b.row.subjectMain) || a.row.teil - b.row.teil
    || a.row.createdAt.getTime() - b.row.createdAt.getTime());
  return app.map(({ row, day }) => mockViewOf({ ...row, plannedDay: day }));
}

// §2 calibration

/** Item families answered with the three-level submit (sicher / unsicher / geraten); a full procedure
 *  too, a worked or faded stage asks for none, every other quick item the „geraten“ flag
 *  (`src/lib/concepts/concept-item-views.ts › serveItemView`'s confidenceMode). */
const THREE_LEVEL: ReadonlySet<string> = new Set(["deep", "chain", "integration"]);
const CONFIDENCES: readonly Confidence[] = ["sure", "unsure", "guess"];

type AttemptRow = Awaited<ReturnType<typeof readCalibrationAttempts>>[number];
/** His graded spaced practice answers of [from, today] — the only ones the calibration counts
 *  (`calibrationBuckets` re-checks), with the module and subject of their items. */
const readCalibrationAttempts = (userId: string, from: number, today: number) => prisma.conceptAttempt.findMany({
  where: { userId, mode: "practice", status: "graded", climbContext: "spaced", studyDay: { gte: from, lte: today } },
  select: { studyDay: true, mode: true, status: true, climbContext: true, confidence: true, guessFlag: true, gaveUp: true, verdict: true,
    item: { select: { family: true, form: true, moduleCode: true, semester: true, subjectMain: true } } },
});

function calibrationAttemptOf(a: AttemptRow): CalibrationAttempt {
  const family = a.item.family;
  return {
    moduleCode: codeOf(a.item), studyDay: a.studyDay, mode: a.mode === "mock" ? "mock" : "practice", status: a.status as AttemptStatus, climbContext: a.climbContext as ClimbContext,
    asked: THREE_LEVEL.has(family) || (family === "procedure" && a.item.form === "full") ? "three" : family === "procedure" ? "none" : "guess_flag",
    confidence: pick(a.confidence, CONFIDENCES), guessFlag: a.guessFlag, gaveUp: a.gaveUp, right: a.verdict === "correct" || a.verdict === "pass",
  };
}

/** A module's name: its subjects, earliest semester first — Teil I and Teil II of one module under one
 *  code read „Statistik I / Statistik II“. */
function moduleNames(attempts: readonly AttemptRow[]): Map<string, string> {
  const subjects = new Map<string, Map<string, number>>();
  for (const a of attempts) {
    const code = codeOf(a.item), names = subjects.get(code) ?? new Map<string, number>();
    names.set(a.item.subjectMain, Math.min(names.get(a.item.subjectMain) ?? Infinity, a.item.semester));
    subjects.set(code, names);
  }
  return new Map([...subjects].map(([code, names]) => [code, [...names].sort(([a, sa], [b, sb]) => sa - sb || a.localeCompare(b)).map(([n]) => n).join(" / ")]));
}

/** The day a mock's forecast is dated: a paper mock the day he wrote it (its stored date), an app mock
 *  the study day he started it (an early start is the day he sat it, not the planned one). */
function forecastDayOf(m: MockRow): number | null {
  if (m.kind === "paper") return dayOf(m.plannedDay);
  return m.startedAt ? studyDayNumber(m.startedAt) : m.submittedAt ? studyDayNumber(m.submittedAt) : dayOf(m.plannedDay);
}

/** The forecasts dated in [from, today]: app mocks he submitted (the result once graded) and paper mocks,
 *  each with his prediction; by date, then module. */
function forecastsIn(mocks: readonly MockRow[], from: number, today: number): CalibrationView["forecasts"] {
  const out: { day: number; f: CalibrationView["forecasts"][number] }[] = [];
  for (const m of mocks) {
    const paper = m.kind === "paper";
    if (m.predictedScore === null || (!paper && m.status !== "submitted" && m.status !== "graded")) continue;
    const day = forecastDayOf(m);
    if (day === null || day < from || day > today) continue;
    out.push({ day, f: { moduleCode: codeOf(m), kind: paper ? "paper" : "mock", date: isoOfDay(day), predicted: m.predictedScore, actual: paper || m.status === "graded" ? m.score : null } });
  }
  out.sort((a, b) => a.day - b.day || a.f.moduleCode.localeCompare(b.f.moduleCode) || a.f.kind.localeCompare(b.f.kind));
  return out.map((x) => x.f);
}

/**
 * His calibration over the last 7 and the last 28 study days (`calibrationWindowStart` under his
 * calendar), ending today's study day: the buckets per module of
 * `src/lib/concepts/concept-calibration.ts › calibrationBuckets` named by their subjects, and the
 * forecasts dated inside each window. The answers are read once, from the earlier of the 28-day
 * window and the sparkline's first Monday.
 */
async function calibrationViews(userId: string, now: Date, mocks: readonly MockRow[]): Promise<ProfilesData["calibration"]> {
  const planning = dialPlanningFor(userId, now);
  const { isStudy } = await planning.study();
  const today = planning.today;
  const from7 = calibrationWindowStart(today, 7, isStudy), from28 = calibrationWindowStart(today, 28, isStudy);
  const rows = await readCalibrationAttempts(userId, Math.min(from28, weekStartOf(today) - 7 * (CALIBRATION_TREND_WEEKS - 1)), today);
  const attempts = rows.map(calibrationAttemptOf), names = moduleNames(rows);
  const view = (window: CalibrationView["window"], from: number): CalibrationView => ({
    window,
    modules: calibrationBuckets(attempts, { from, today }).map((b) => ({
      moduleCode: b.moduleCode, moduleName: names.get(b.moduleCode) ?? "", levels: b.levels, guessedQuick: b.guessedQuick, unflaggedQuick: b.unflaggedQuick,
      sureWrongThisWeek: b.sureWrongThisWeek, trend: b.trend,
    })),
    forecasts: forecastsIn(mocks, from, today),
  });
  return { d7: view("7d", from7), d28: view("28d", from28) };
}

// §3 the view

/**
 * GET /api/concepts/profiles: his profiles (semester, subject, Teil order) parsed into `ModuleProfile`;
 * every Exam row of his for the Teil selects (by date; `date` the ISO day); the calibration over 7 and 28 study days
 * with his mock forecasts; his app mocks. [2026-12-01] `readiness` empty: the panel reads the day view's exam rows off
 * the module card (`library-sync.ts › withDayExams`, the deck the desk holds). Until then this read planned his whole
 * day for them — on 2026-11-24 a plan that timed out failed it („Prüfungsprofile konnten nicht geladen werden“), and a
 * slow one still kept „Prüfung & Profil“ waiting or let it give up; now nothing here depends on the plan.
 */
export async function fetchProfiles(userId: string, now: Date): Promise<ProfilesData> {
  const mocksRead = readMocks(userId);
  const [profiles, exams, mocks, calibration] = await Promise.all([
    readProfiles(userId),
    prisma.exam.findMany({ where: { userId }, orderBy: [{ date: "asc" }, { createdAt: "asc" }], select: { id: true, semester: true, subjectMain: true, label: true, date: true } }),
    mocksRead,
    mocksRead.then((m) => calibrationViews(userId, now, m)),
  ]);
  return {
    profiles: profiles.map(profileOf),
    exams: exams.map((e) => ({ id: e.id, semester: e.semester, subjectMain: e.subjectMain, label: e.label, date: isoOfDay(dayOf(e.date) as number) })),
    readiness: [],
    calibration,
    mocks: mockViews(mocks),
  };
}
