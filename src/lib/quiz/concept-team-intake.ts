/**
 * The request half of a team upload before any spend (book §5.2.1, D46, P3c errata 2–3): the
 * refusals (PDF and Word only — pasted text and every other format answer 415 —, a scan, an
 * empty or unreadable file 422), the page intake of every file with duplicates skipped, the step-1
 * line, and the caps the run carries (`team-knowledge-io.ts › UploadRunCaps`; [P9b] the upload's
 * content pages among them; [P11] his set price beside them). Split from `concept-team-upload.ts`
 * (the run and its stream's watch) along the size cap. No model call.
 */
import fs from "node:fs/promises";
import { prisma } from "@/lib/db";
import {
  CONCEPT_POLICY, factRoleOf, fullSlotsOf, kernCapOf, pagesPerWeekOf, t1CapOf, t2CapOf, uploadsPerWeekOf, weekdayBudgetOf,
} from "@/lib/concepts/concept-policy";
import { TERM_WS2026, budgetFor, parseCalendar, weekdayOf } from "@/lib/concepts/concept-calendar";
import { formMedians } from "@/lib/concepts/concept-attempts";
import { readProjectModules } from "@/lib/concepts/concept-project-scope";
import { sprintKeysOf } from "@/lib/concepts/concept-sprint";
import { openDepthShare, type ModuleProfile } from "@/lib/concepts/concept-profile";
import { setRowSlotsFor } from "@/lib/concepts/concept-set-price";
import { berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { SourceRefusal, sourceRefusalText, type SourceExtract } from "@/lib/concepts/concept-page-model";
import { contentPagesOf, duplicateNotice, duplicateOf, extractSourcePages, sourceFingerprint, type SourceFingerprint } from "@/lib/concepts/concept-pages";
import type { UploadRunCaps } from "@/lib/quiz/team-knowledge-io";
import type { QuizGenerationFile } from "@/lib/quiz/quiz-generator";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEAM_FILE_NAME = /\.(pdf|docx)$/i;

/** The request language as the team reads it: "english", else "german". */
export function teamLanguage(raw: string | undefined | null): "german" | "english" {
  return /^(en|engl)/i.test((raw ?? "").trim()) ? "english" : "german";
}

/** A refusal before any spend, with the file it concerns (null: the upload as a whole). The route
 *  answers `status` (415 for a format, 422 for a scan, an empty or an unreadable file). */
export class TeamUploadRefusal extends Error {
  readonly refusal: SourceRefusal;
  readonly fileName: string | null;
  constructor(refusal: SourceRefusal, fileName: string | null) {
    super(fileName ? `${fileName}: ${refusal.message}` : refusal.message);
    this.name = "TeamUploadRefusal";
    this.refusal = refusal;
    this.fileName = fileName;
  }
  get status(): 415 | 422 {
    return this.refusal.status;
  }
  /** The refusal in the request language, prefixed with the file when the upload had several. */
  text(language: string): string {
    const t = sourceRefusalText(this.refusal.code, language);
    return this.fileName ? `${this.fileName}: ${t}` : t;
  }
}

/**
 * D46, before a byte is read: the team path takes PDF and Word files only. Pasted text, an upload
 * without a file and a file whose name and type are neither PDF nor .docx are refused (415);
 * the bytes decide the rest (`extractSourcePages`). Null: go on.
 */
export function teamUploadRefusal(files: readonly { name?: string; mimeType: string }[], textContent: string): TeamUploadRefusal | null {
  if (textContent.trim()) return new TeamUploadRefusal(new SourceRefusal("format", "pasted text"), null);
  if (!files.length) return new TeamUploadRefusal(new SourceRefusal("format", "no file"), null);
  const other = files.find((f) => !TEAM_FILE_NAME.test(f.name ?? "") && f.mimeType !== "application/pdf" && f.mimeType !== DOCX_MIME);
  return other ? new TeamUploadRefusal(new SourceRefusal("format", `${other.name ?? "?"} (${other.mimeType || "?"})`), files.length > 1 ? other.name ?? null : null) : null;
}

/** One file of the upload after the intake. */
export interface TeamUploadSource {
  file: QuizGenerationFile;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  extract: SourceExtract;
  sha256: string;
}
/** What the intake kept: the files in upload order, the duplicates it skipped, the page counts. */
export interface TeamUploadIntake {
  sources: TeamUploadSource[];
  /** „x.pdf übersprungen — gleicher Inhalt wie y.pdf.“ per skipped file. */
  notices: string[];
  /** [P9b] `contentPages`: the kept files' `concept-pages.ts › contentPagesOf` summed (neither
   *  textless-and-imageless nor a repeat of an earlier page), which `uploadCapsFor` splits the
   *  week's T1 budget by and the run input carries (`UploadRunCaps.contentPages`). */
  stats: { pages: number; textPages: number; tablePages: number; figurePages: number; textlessPages: number; contentPages: number };
}

/**
 * The page intake of an upload, before any spend: the D46 refusal, then every file's pages (a
 * `SourceRefusal` becomes a `TeamUploadRefusal` naming the file when there are several); a file
 * whose bytes or text repeat an earlier one's is skipped with a notice.
 */
export async function teamUploadIntake(files: readonly QuizGenerationFile[], textContent: string, language: string): Promise<TeamUploadIntake> {
  const refused = teamUploadRefusal(files, textContent);
  if (refused) throw refused;
  const sources: TeamUploadSource[] = [];
  const notices: string[] = [];
  const seen: SourceFingerprint[] = [];
  for (const file of files) {
    const name = file.name || file.path.split("/").pop() || "Datei";
    // a file in memory is its base64, an empty one too (the bytes refuse it); only a file without one is read from its path
    const bytes = new Uint8Array(file.base64 !== undefined ? Buffer.from(file.base64, "base64") : await fs.readFile(file.path));
    let extract: SourceExtract;
    try {
      extract = await extractSourcePages({ name, mimeType: file.mimeType, bytes });
    } catch (err) {
      if (err instanceof SourceRefusal) {
        console.warn(`[concept-team-intake] ${name} refused (${err.code}): ${err.detail}`);
        throw new TeamUploadRefusal(err, files.length > 1 ? name : null);
      }
      throw err;
    }
    const fp = sourceFingerprint(name, bytes, extract);
    const dup = duplicateOf(fp, seen);
    if (dup) {
      notices.push(duplicateNotice(name, dup, language));
      continue;
    }
    seen.push(fp);
    sources.push({ file, name, mimeType: file.mimeType, bytes, extract, sha256: fp.sha256 });
  }
  const stats = { pages: 0, textPages: 0, tablePages: 0, figurePages: 0, textlessPages: 0, contentPages: 0 };
  for (const s of sources) {
    stats.pages += s.extract.pageCount;
    stats.textPages += s.extract.stats.textPages;
    stats.tablePages += s.extract.stats.tablePages;
    stats.figurePages += s.extract.stats.figurePages;
    stats.textlessPages += s.extract.stats.textlessPages;
    stats.contentPages += contentPagesOf(s.extract.pages);
  }
  return { sources, notices, stats };
}

/** „1 Seite“ / „40 Seiten“. */
export function countOf(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Step 1's line: „40 Seiten · 2 Tabellen · 5 Abbildungsseiten“ (+ pages without text, skipped files); a zero is left out. */
export function intakeLine(intake: TeamUploadIntake, language: string): string {
  const en = language === "english";
  const s = intake.stats;
  const parts = [en ? countOf(s.pages, "page", "pages") : countOf(s.pages, "Seite", "Seiten")];
  if (s.tablePages) parts.push(en ? countOf(s.tablePages, "table", "tables") : countOf(s.tablePages, "Tabelle", "Tabellen"));
  if (s.figurePages) parts.push(en ? countOf(s.figurePages, "figure page", "figure pages") : countOf(s.figurePages, "Abbildungsseite", "Abbildungsseiten"));
  if (s.textlessPages) parts.push(en ? `${s.textlessPages} without text` : `${s.textlessPages} ohne Text`);
  return [parts.join(" · "), ...intake.notices].join(" · ");
}

/** What the module's exam leaves open (`concept-profile.ts › openDepthShare`): the most open of its confirmed profiles —
 *  Teil I and II may differ, and a depth-4 slot one of them wants is kept —, 1 without a confirmed one. */
function openShareOf(rows: readonly { formatMix: string; confirmedAt: Date | null }[]): number {
  const shares = rows.filter((r) => r.confirmedAt).map((r) => {
    let mix: unknown = {};
    try { mix = JSON.parse(r.formatMix); } catch { /* an unreadable mix counts as unknown */ }
    return openDepthShare({ formatMix: (mix && typeof mix === "object" ? mix : {}) as ModuleProfile["formatMix"], confirmedAt: (r.confirmedAt as Date).toISOString() });
  });
  return shares.length ? Math.max(...shares) : 1;
}

/**
 * The caps of one upload (P3c errata 2–3), written once into its run's input: the Kern cap
 * `kernCapOf(AppConfig.conceptKernCap, CONCEPT_POLICY.kern, weekdayBudgetOf(the upload's 7 days))`
 * and the non-core T1 cap `t1CapOf({weeklyMinutes, uploadsPerWeek, daysToExam, contentPages,
 * pagesPerWeek})` — his budget of the upload's study day and the 6 days after it (his calendar,
 * exam days 0), his team uploads per completed Monday week (all modules, oldest first; before the
 * first, [P16] the larger of the modules with an exam ahead and his active modules, `activeModulesOf`), and the days
 * from the upload to the module's next exam.
 * [P3d] By the minutes per upload (weeklyMinutes ÷ uploadsPerWeek) the depth-4 slots
 * `fullSlotsOf` — [owner, 2026-11-24] times what the module's confirmed exam profile leaves open
 * (`openShareOf`) — and the T2 role `factRoleOf`. [P9b] `contentPages` (the intake's
 * `stats.contentPages`) splits the week's T1 budget by pages: `pagesPerWeekOf` over the same
 * weeks, each past upload counted at its run's `contentPages` (`referencePagesPerUpload` for a run
 * without one); null (no page count) keeps the even split, and the run carries null. [P9b review]
 * The T2 cap `t2CapOf` splits the week's T2 facts by the same pages (`t2Cap`; t2PerLecture
 * without a page count). [P11, FID-5] The set price `setRowSlots`, the slots a set row pays in its
 * tier's cap (`concept-set-price.ts › setRowSlotsFor` over his form medians, `concept-attempts.ts ›
 * formMedians`): `facts.setRowSlots` until he has `planner.measuredMinSamples` set answers. The
 * run input keeps it; the run's settle and studied coverage read it back (`concept-set-price.ts ›
 * setRowSlotsOf`).
 */
export async function uploadCapsFor(userId: string, subjectMain: string, now: Date = new Date(), contentPages: number | null = null): Promise<UploadRunCaps & { setRowSlots: number }> {
  const [cfg, exams, measured, active, profiles] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { conceptKernCap: true, conceptCalendar: true, conceptT1Only: true } }),
    prisma.exam.findMany({ where: { userId }, select: { subjectMain: true, date: true } }),
    formMedians(userId),
    activeModulesOf(userId, subjectMain),
    prisma.conceptModuleProfile.findMany({ where: { userId, subjectMain }, select: { formatMix: true, confirmedAt: true } }),
  ]);
  const examDays = exams.map((e) => berlinDayNumber(e.date));
  const examSet = new Set(examDays);
  const cal = parseCalendar(cfg?.conceptCalendar ?? null, TERM_WS2026, examDays, { ...CONCEPT_POLICY.calendar, intakeCap: CONCEPT_POLICY.planner.intakeCap });
  const today = studyDayNumber(now);
  const days = Array.from({ length: 7 }, (_, i) => today + i).map((day) => ({ weekday: weekdayOf(day), minutes: budgetFor(day, cal, examSet) }));
  const weeklyMinutes = days.reduce((s, d) => s + d.minutes, 0);

  // Team uploads per completed Monday week, oldest first (the current week is not complete).
  const weekStart = (day: number) => day - weekdayOf(day);
  const thisWeek = weekStart(today);
  const since = thisWeek - 7 * CONCEPT_POLICY.facts.t1RateWeeks * 3;
  const runs = await prisma.conceptRun.findMany({
    where: { userId, kind: "upload", status: { notIn: ["failed", "cancelled"] }, createdAt: { gte: new Date((since - 1) * 86_400_000) } },
    select: { createdAt: true, input: true },
  });
  const perWeek = new Map<number, { uploads: number; pages: number }>();
  for (const r of runs) {
    const week = weekStart(studyDayNumber(r.createdAt));
    // [owner, 2026-11-30] a project's source is no upload of his week: its caps are its own (`projectCapsFor`)
    if (week >= thisWeek || week < since || isProjectRun(r.input)) continue;
    const w = perWeek.get(week) ?? { uploads: 0, pages: 0 };
    perWeek.set(week, { uploads: w.uploads + 1, pages: w.pages + pagesOfRun(r.input) });
  }
  const weekCounts: number[] = [], weekPages: number[] = [];
  for (let w = since; w < thisWeek; w += 7) { weekCounts.push(perWeek.get(w)?.uploads ?? 0); weekPages.push(perWeek.get(w)?.pages ?? 0); }
  // Before his first completed week: the modules with an exam ahead, [P16] or his active modules when they are more.
  const modulesAhead = new Set(exams.filter((e) => berlinDayNumber(e.date) >= today).map((e) => e.subjectMain)).size;
  const fallback = Math.max(modulesAhead, active);
  const uploadsPerWeek = uploadsPerWeekOf(weekCounts, fallback);
  const pages = contentPages !== null && Number.isFinite(contentPages) && contentPages >= 1 ? Math.round(contentPages) : null;
  const pagesPerWeek = pages === null ? null : pagesPerWeekOf(weekPages, fallback);

  const next = exams.filter((e) => e.subjectMain === subjectMain).map((e) => berlinDayNumber(e.date)).filter((d) => d >= today).sort((a, b) => a - b)[0];
  const daysToExam = next === undefined ? null : next - today;
  const minutesPerUpload = weeklyMinutes / uploadsPerWeek;
  // [owner, 2026-12-29] a module on „Klausur-Sprint“ is learned in its last month on purpose: the cut an upload close to its
  // exam gets (`facts.t1LateDays`, there for want of days in a normal term) would drop most of what must stick
  const sprint = sprintKeysOf(cfg?.conceptT1Only).some((key) => key.slice(key.indexOf("|") + 1) === subjectMain);
  return {
    kernCap: kernCapOf(cfg?.conceptKernCap ?? null, CONCEPT_POLICY.kern, weekdayBudgetOf(days)),
    t1Cap: t1CapOf({ weeklyMinutes, uploadsPerWeek, daysToExam: sprint ? null : daysToExam, contentPages: pages, pagesPerWeek }),
    t2Cap: t2CapOf({ uploadsPerWeek, contentPages: pages, pagesPerWeek }),
    fullSlots: fullSlotsOf({ minutesPerUpload, daysToExam, openShare: openShareOf(profiles) }),
    t2Spaced: factRoleOf("T2", CONCEPT_POLICY.facts, minutesPerUpload) === "spaced",
    contentPages: pages,
    setRowSlots: setRowSlotsFor(measured),
  };
}

/** Is this upload run a project's source (its input names the project, `concept-team-upload.ts › runTeamUpload`)? */
function isProjectRun(input: string): boolean {
  if (!input.includes('"project"')) return false;
  try { return typeof (JSON.parse(input) as Record<string, unknown>).project === "string"; } catch { return false; }
}

/**
 * [owner, 2026-11-30] The caps of one SOURCE of a Referat or project (docs/concepts-project.md), written into its run's
 * input as an upload's are: the same pure rules on the project's own minutes — its 7 days at `minutes` a day and ONE
 * source a week (no page split: a project's sources come at once, not week by week), so T1 is
 * ⌊7 × minutes ÷ t1BudgetMinutesPerFact⌋ in t1CapRange and T2 `t2PerLecture` — with `CONCEPT_POLICY.project`'s Kern cap
 * and depth-4 slots. T2 is ALWAYS spaced, whatever the minutes: a sweep-only fact is asked only in the sweep days before
 * an exam, and a project has none — on sweeps its T2 facts would never be asked at all. No exam is read (a project has none), nor his calendar, his
 * uploads a week or his Kern cap: a project never moves an upload's caps, and no upload moves a project's.
 */
export async function projectCapsFor(userId: string, minutes: number, contentPages: number | null = null): Promise<UploadRunCaps & { setRowSlots: number }> {
  const weeklyMinutes = 7 * Math.max(0, minutes);
  const pages = contentPages !== null && Number.isFinite(contentPages) && contentPages >= 1 ? Math.round(contentPages) : null;
  return {
    kernCap: CONCEPT_POLICY.project.kernCap,
    t1Cap: t1CapOf({ weeklyMinutes, uploadsPerWeek: 1, daysToExam: null }),
    t2Cap: t2CapOf({ uploadsPerWeek: 1 }),
    fullSlots: CONCEPT_POLICY.project.fullSlots,
    t2Spaced: true,
    contentPages: pages,
    setRowSlots: setRowSlotsFor(await formMedians(userId)),
  };
}

/**
 * [P16, the owner's question of 2026-10-14] His active modules — the first-week fallback `uploadCapsFor` passes to
 * `concept-policy.ts › uploadsPerWeekOf` and `› pagesPerWeekOf` when they outnumber the modules with an exam ahead: the
 * distinct modules (`subjectMain`) of his module profiles and lectures in the current semester (`AppConfig.currentSemester`;
 * 1, the column default, without a config), plus the upload's own module (a new one has neither yet), at least 1. With
 * one upload a week standing in for a week he has not completed, ANY deck of ≥ 16 content pages kept the T1 ceiling
 * (`facts.t1UploadCeiling`) in his first week; three modules split the week's T1 budget three ways, as entering their
 * Klausur dates does (minutesPerUpload, fullSlots, t2Spaced and t2Cap follow). A completed upload week still wins.
 * [owner, 2026-11-30] A project's module is none of them (`concept-project-scope.ts`).
 */
export async function activeModulesOf(userId: string, subjectMain: string): Promise<number> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { currentSemester: true } });
  const semester = cfg?.currentSemester ?? 1;
  const [profiles, lectures, projects] = await Promise.all([
    prisma.conceptModuleProfile.findMany({ where: { userId, semester }, distinct: ["subjectMain"], select: { subjectMain: true } }),
    prisma.conceptLecture.findMany({ where: { userId, semester }, distinct: ["subjectMain"], select: { subjectMain: true } }),
    readProjectModules(userId),
  ]);
  const mine = (s: string) => !projects.has(`${semester}|${s}`);
  return new Set([subjectMain, ...profiles.map((p) => p.subjectMain).filter(mine), ...lectures.map((l) => l.subjectMain).filter(mine)]).size;
}

/** A past upload's content pages for the weekly page rate: its run's `contentPages`, else (a run
 *  made before P9b, an unreadable input) `facts.referencePagesPerUpload`. */
function pagesOfRun(input: string): number {
  let pages: unknown = null;
  try { pages = (JSON.parse(input) as Record<string, unknown>).contentPages; } catch { /* no page count */ }
  return typeof pages === "number" && Number.isFinite(pages) && pages >= 1 ? Math.round(pages) : CONCEPT_POLICY.facts.referencePagesPerUpload;
}
