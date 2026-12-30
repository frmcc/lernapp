/**
 * Past modules (owner, 2026-11-24: „from past semesters most of the stuff rarely needs to come back … what is important is
 * getting through the current semester … doing a lot of stuff in past semesters is junk volume … we can just keep the Kern
 * things“). A module is PAST once every exam of it lies behind his study day, or — without an exam ahead — its semester lies
 * before `AppConfig.currentSemester`. Of a past module only the Kern concepts' cores stay in his days; its facts and lists
 * rest. A module something he still studies builds on keeps its T1 rows too („related stuff“): one whose profile names a
 * successor, or shares its module code with a later semester's or a Teil II profile (`concept-window.ts › hasSuccessor`'s
 * three cases), while that successor is not past itself.
 *
 * A read-time rule like „Nur T1“ and „Modul pausieren“ (`concept-t1-only.ts`, which merges this map into the module scope
 * every planner and view reads): no ConceptMemory row and no date is written (root rule 4), so a resit's new Exam row, or a
 * named successor, brings the rows back as they stand. Nothing is stored: the map is derived on every read from the Exam
 * rows, the module profiles, his lectures and `currentSemester`. `CONCEPT_POLICY.past.keep` "all" switches the rule off
 * (every module planned as before, byte-identical).
 */
import { prisma } from "@/lib/db";
import { berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

/** A past module: `keepT1` — a module he still studies builds on it, so its T1 rows stay beside its cores. */
export interface PastModule { keepT1: boolean }
export type PastModules = ReadonlyMap<string, PastModule>;
type ModuleRef = { semester: number; subjectMain: string };
export interface PastInput {
  /** His study day (`concept-days.ts › studyDayNumber`); an exam on it is still ahead. */
  today: number;
  /** `AppConfig.currentSemester`, null without a settings row: then only exams make a module past. */
  currentSemester: number | null;
  /** Every module he has: of his lectures, profiles and exams. */
  modules: readonly ModuleRef[];
  exams: readonly (ModuleRef & { day: number })[];
  profiles: readonly (ModuleRef & { moduleCode: string; teil: number; successorCode: string | null })[];
}

/**
 * The past modules by key (`library-sync.ts › moduleKeyOf`). Past: no exam on or after `today`, and either an exam behind
 * it or a semester before the current one. `keepT1`: one of its profiles has a successor that is not past — named by
 * `successorCode` (a code no profile carries yet counts: he named it for a module still to come), or of the same module
 * code in a later semester, or the Teil II of its Teil I.
 */
export function pastModulesOf(x: PastInput, p: ConceptPolicy["past"] = CONCEPT_POLICY.past): Map<string, PastModule> {
  const out = new Map<string, PastModule>();
  if (p.keep === "all") return out;
  const refs = new Map<string, ModuleRef>();
  for (const m of [...x.modules, ...x.profiles, ...x.exams]) if (!refs.has(moduleKeyOf(m))) refs.set(moduleKeyOf(m), m);
  const examDays = new Map<string, number[]>();
  for (const e of x.exams) examDays.set(moduleKeyOf(e), [...(examDays.get(moduleKeyOf(e)) ?? []), e.day]);
  const past = new Set<string>();
  for (const [key, m] of refs) {
    const days = examDays.get(key) ?? [];
    if (days.some((d) => d >= x.today)) continue;
    if (days.length > 0 || (x.currentSemester !== null && m.semester < x.currentSemester)) past.add(key);
  }
  const up = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();
  for (const key of past) {
    const own = x.profiles.filter((pr) => moduleKeyOf(pr) === key);
    const keepT1 = p.successorKeepsT1 && own.some((pr) => {
      const named = up(pr.successorCode), code = up(pr.moduleCode);
      const successors = x.profiles.filter((o) => moduleKeyOf(o) !== key && ((named !== "" && up(o.moduleCode) === named) ||
        (code !== "" && up(o.moduleCode) === code && (o.semester > pr.semester || (pr.teil === 1 && o.teil === 2 && o.semester >= pr.semester)))));
      return successors.some((o) => !past.has(moduleKeyOf(o))) || (named !== "" && !x.profiles.some((o) => up(o.moduleCode) === named));
    });
    out.set(key, { keepT1 });
  }
  return out;
}

/** His past modules on the study day of `at` (an instant, or a study-day number): one read of his settings row, exams,
 *  profiles and lectures' modules. Empty with the rule off — then nothing is read. A failing read throws. */
export async function readPastModules(userId: string, at: Date | number): Promise<Map<string, PastModule>> {
  if (CONCEPT_POLICY.past.keep === "all") return new Map();
  const [cfg, exams, profiles, lectures] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { currentSemester: true } }),
    prisma.exam.findMany({ where: { userId }, select: { semester: true, subjectMain: true, date: true } }),
    prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, successorCode: true } }),
    prisma.conceptLecture.findMany({ where: { userId }, distinct: ["semester", "subjectMain"], select: { semester: true, subjectMain: true } }),
  ]);
  return pastModulesOf({
    today: typeof at === "number" ? at : studyDayNumber(at), currentSemester: cfg?.currentSemester ?? null, modules: lectures,
    exams: exams.map((e) => ({ semester: e.semester, subjectMain: e.subjectMain, day: berlinDayNumber(e.date) })), profiles,
  });
}
