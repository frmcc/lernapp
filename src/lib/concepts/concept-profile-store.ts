/**
 * The exam-profile writes of the Konzept-Lernen team engine (book §5.4.7, §5.4.9, §6.1, D37;
 * docs/concepts-exam.md): the profile form's „Speichern“ / „Profil bestätigen“ per module ×
 * Teil, linked to his Exam row, a changed module code renamed on every copy first; an Altklausur he
 * wrote on paper; the budget editor's one change. What GET shows is
 * `src/lib/concepts/concept-profile-views.ts › fetchProfiles`.
 *
 * Module codes (D37): a module's code lives on its lectures and concepts, with copies on facts,
 * memory rows, items, edges (both ends), mocks and profiles. `renameModuleCode` moves all nine
 * columns by code, so a save renames only when no other (semester, subject) holds the old or the new
 * code — except the Teil pairing: Teil I and Teil II of one module, two subjects whose profiles share
 * the code with disjoint Teile, which rename together. A derived key („S:…“,
 * `src/lib/concepts/concept-facts.ts › moduleCodeOf`) is never shown, so it is never typed either
 * (VIS11-1): an empty field derives the subject's own key.
 *
 * Nothing here re-plans and nothing kicks a drain (D41): the profiles and budget routes run the
 * window recompute and the mock placement after a write. Every write is scoped to the user, row by
 * row or one `updateMany` per column, never inside `$transaction` (root rule 5); no memory date is
 * written (root rule 4: the dial schedule re-derives `nextReviewDate` from the stored ladder day).
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { TERM_WS2026, applyBudgetPatch, dayOfIso, isIsoDay, parseCalendar, serializeCalendar, type BudgetPatch } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { moduleCodeFor } from "@/lib/concepts/concept-knowledge-store";
import { DERIVED_MODULE_PREFIX } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY, kernCapOf } from "@/lib/concepts/concept-policy";
import { validateProfile, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { ProfilesRequest } from "@/lib/concepts/library-views";

// SECTIONS (grep "^// §"): §1 shared · §2 module codes · §3 the profile form · §4 paper mocks · §5 the budget

// §1 shared

const P = CONCEPT_POLICY;
/** The calendar policy every reader parses his stored calendar with (the planner's intake cap included). */
const CALENDAR = { ...P.calendar, intakeCap: P.planner.intakeCap };
/** Write rounds of a budget change: compare-and-set on the stored calendar JSON, the last one unconditional. */
const CALENDAR_ROUNDS = 3;
/** Days a budget change re-derives from today: a new week every day of the coming year, a day off the month ahead. The deck
 *  heal's daily mask covers the same year, so it heals a budget mask that failed — but for an adopted core still on its
 *  copied instants, which it leaves to a team write (`concept-dial-schedule.ts › realignDials`). */
export const MASK_DAYS = { weekdays: 366, offToday: 31 } as const;

/** A refused write: the route answers `status` with `{ error }`. */
export type ProfileRefusal = { ok: false; status: 400 | 404 | 409; error: string };
/** A stored profile or paper mock (its row id), or the refusal. */
export type ProfileWrite = { ok: true; id: string } | ProfileRefusal;
/** The paper mock's fields of `ProfilesRequest` (`action` "paper_mock"). */
export type PaperMockInput = Pick<Extract<ProfilesRequest, { action: "paper_mock" }>, "moduleCode" | "teil" | "date" | "predicted" | "actual">;

const refuse = (status: ProfileRefusal["status"], error: string): ProfileRefusal => ({ ok: false, status, error });
const teilOf = (n: number): 0 | 1 | 2 => (n === 1 || n === 2 ? n : 0);
type Subject = { semester: number; subjectMain: string };
/** A module of the exam layer: (semester, subject), as `concept-memory-events.ts › dialPlanningFor` keys it (SK12-10). */
const subjectKey = (s: Subject): string => `${s.semester}|${s.subjectMain}`;

// §2 module codes

/** Rows `renameModuleCode` moved, per column. */
export interface ModuleCodeRename { lecture: number; concept: number; fact: number; memory: number; item: number; edgeFrom: number; edgeTo: number; mock: number; profile: number }

/**
 * D37: moves every copy of his module code `from` to `to` — one `updateMany` per column, scoped to
 * him: ConceptLecture, Concept, ConceptFact, ConceptMemory, ConceptItem, ConceptEdge.fromModule,
 * ConceptEdge.toModule, ConceptMock and ConceptModuleProfile LAST. The profile is what
 * `src/lib/concepts/concept-knowledge-store.ts › moduleCodeFor` reads, so a rename cut short leaves the
 * module still known by `from` and the next save's rename finishes the move. No `version` is bumped:
 * a lane-ladder Concept's version is the ladder's, and no reader compares a code. Rows whose
 * `updatedAt` a reader dates or orders by keep it — a sweep-only memory row's is its demotion (the
 * day view), a retired or stale item's its rejection or staleness (`team-depth-reads.ts`,
 * `team-night-upkeep.ts`): they move one `updateMany` per stored instant first (P12-SPEC-03). An
 * empty code (an uncoded ladder row's default) or `from` = `to` moves nothing. Callers check first
 * that no other subject holds either code (`saveProfile`).
 */
export async function renameModuleCode(userId: string, from: string, to: string): Promise<ModuleCodeRename> {
  const moved: ModuleCodeRename = { lecture: 0, concept: 0, fact: 0, memory: 0, item: 0, edgeFrom: 0, edgeTo: 0, mock: 0, profile: 0 };
  if (!from || !to || from === to) return moved;
  const where = { userId, moduleCode: from }, data = { moduleCode: to };
  moved.lecture = (await prisma.conceptLecture.updateMany({ where, data })).count;
  moved.concept = (await prisma.concept.updateMany({ where, data })).count;
  moved.fact = (await prisma.conceptFact.updateMany({ where, data })).count;
  const sweep = { ...where, sweepOnly: true };
  for (const g of await prisma.conceptMemory.groupBy({ by: ["updatedAt"], where: sweep })) {
    moved.memory += (await prisma.conceptMemory.updateMany({ where: { ...sweep, updatedAt: g.updatedAt }, data: { ...data, updatedAt: g.updatedAt } })).count;
  }
  moved.memory += (await prisma.conceptMemory.updateMany({ where, data })).count;
  const dated = { ...where, status: { in: ["retired", "stale"] } };
  for (const g of await prisma.conceptItem.groupBy({ by: ["updatedAt"], where: dated })) {
    moved.item += (await prisma.conceptItem.updateMany({ where: { ...dated, updatedAt: g.updatedAt }, data: { ...data, updatedAt: g.updatedAt } })).count;
  }
  moved.item += (await prisma.conceptItem.updateMany({ where, data })).count;
  moved.edgeFrom = (await prisma.conceptEdge.updateMany({ where: { userId, fromModule: from }, data: { fromModule: to } })).count;
  moved.edgeTo = (await prisma.conceptEdge.updateMany({ where: { userId, toModule: from }, data: { toModule: to } })).count;
  moved.mock = (await prisma.conceptMock.updateMany({ where, data })).count;
  moved.profile = (await prisma.conceptModuleProfile.updateMany({ where, data })).count;
  return moved;
}

/** The other (semester, subject) pairs whose lectures, concepts or profiles hold `code` (key → subject), and those profiles. */
export async function holdersOf(userId: string, code: string, own: string): Promise<{ subjects: Map<string, string>; profiles: { teil: number }[] }> {
  const [lectures, concepts, profiles] = await Promise.all([
    prisma.conceptLecture.groupBy({ by: ["semester", "subjectMain"], where: { userId, moduleCode: code } }),
    prisma.concept.groupBy({ by: ["semester", "subjectMain"], where: { userId, moduleCode: code } }),
    prisma.conceptModuleProfile.findMany({ where: { userId, moduleCode: code }, select: { semester: true, subjectMain: true, teil: true } }),
  ]);
  const others = profiles.filter((x) => subjectKey(x) !== own);
  const subjects = new Map([...lectures, ...concepts, ...others].map((x) => [subjectKey(x), x.subjectMain] as const));
  subjects.delete(own);
  return { subjects, profiles: others };
}

/**
 * Whether his module may move from `current` to the profile's code. The rename goes by code, so it
 * would carry along any other subject holding `current` and merge into any holding the new code:
 * refused "code_taken" (the new code is another subject's) or "code_shared" (the old one is) —
 * unless it is the Teil pairing: this profile is Teil 1 or 2, exactly one other subject holds either
 * code, its profiles holding them are all the other Teil (at least one: rows alone name no Teil), no
 * other profile of this subject has that Teil (the rename gives them the code too, and (code, Teil)
 * stays unique), and a derived key is the other subject's own as well (a subject never carries
 * another name's „S:…“). `siblings` = this subject's other profiles.
 */
async function codeChangeRefusal(userId: string, p: ModuleProfile, current: string, siblings: readonly { teil: number }[]): Promise<"code_taken" | "code_shared" | null> {
  const own = subjectKey(p);
  const [taken, shared] = await Promise.all([holdersOf(userId, p.moduleCode, own), holdersOf(userId, current, own)]);
  if (!taken.subjects.size && !shared.subjects.size) return null;
  const other = 3 - p.teil, subjects = new Map([...taken.subjects, ...shared.subjects]);
  const profiles = [...taken.profiles, ...shared.profiles];
  const paired = p.teil !== 0 && subjects.size === 1 && profiles.length > 0 && profiles.every((x) => x.teil === other) && !siblings.some((s) => s.teil === other)
    && (!p.moduleCode.startsWith(DERIVED_MODULE_PREFIX) || [...subjects.values()].every((name) => moduleCodeOf(name) === p.moduleCode));
  if (paired) return null;
  return taken.subjects.size ? "code_taken" : "code_shared";
}

// §3 the profile form

/**
 * „Speichern“ — with `confirm` „Profil bestätigen“ as well — of the profile form (`input` = the
 * form's profile). Refused, in this order and before any write:
 * - `concept-profile.ts › validateProfile` against all his profiles → 400 with its text;
 * - an `id` that is no profile of his for this (semester, subject) → 404 "profile";
 * - an `examId` that is no Exam row of his of this semester and subject → 400 "exam", one another
 *   profile links → 409 "exam_linked" (each Teil its own Exam row);
 * - a typed derived key („S:…“) other than the subject's own → 400 "moduleCode";
 * - a code change onto a code another subject holds → 409 "code_taken", of a code another subject
 *   shares → 409 "code_shared" (both but for the Teil pairing, `codeChangeRefusal`);
 * - another profile of this subject and Teil → 409 "exists" (a P2002 on the write likewise).
 * The module's current code (`moduleCodeFor`: a profile's, else the derived key — a new profile's is
 * its sibling Teil's or the derived key) is read before any write; a changed code is renamed on every
 * copy (`renameModuleCode`) BEFORE the profile is written, so a retry after a cut-short rename still
 * reads the old code and completes it (SK12-09). `confirmedAt` is the server's (SK12-23): kept as
 * stored, `now` with `confirm`, never the input's. `windowPlannedFor` stays the dial schedule's.
 */
export async function saveProfile(userId: string, input: unknown, confirm: boolean, now: Date): Promise<ProfileWrite> {
  const mine = await prisma.conceptModuleProfile.findMany({ where: { userId }, select: { id: true, semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true } });
  const valid = validateProfile(input, mine.map((m) => ({ id: m.id, moduleCode: m.moduleCode, teil: teilOf(m.teil) })));
  if (!valid.ok) return refuse(400, valid.error);
  const p = valid.profile, own = subjectKey(p);
  const stored = p.id === null ? null : mine.find((m) => m.id === p.id) ?? null;
  if (p.id !== null && (!stored || subjectKey(stored) !== own)) return refuse(404, "profile");
  if (p.examId !== null) {
    const exam = await prisma.exam.findFirst({ where: { id: p.examId, userId, semester: p.semester, subjectMain: p.subjectMain }, select: { id: true } });
    if (!exam) return refuse(400, "exam");
    if (mine.some((m) => m.examId === p.examId && m.id !== p.id)) return refuse(409, "exam_linked");
  }
  if (p.moduleCode.startsWith(DERIVED_MODULE_PREFIX) && p.moduleCode !== moduleCodeOf(p.subjectMain)) return refuse(400, "moduleCode");
  const siblings = mine.filter((m) => m.id !== p.id && subjectKey(m) === own);
  const current = await moduleCodeFor(userId, p.semester, p.subjectMain);
  const renames = p.moduleCode !== current;
  if (renames) {
    const refusal = await codeChangeRefusal(userId, p, current, siblings);
    if (refusal) return refuse(409, refusal);
  }
  if (siblings.some((m) => m.teil === p.teil)) return refuse(409, "exists");
  if (renames) await renameModuleCode(userId, current, p.moduleCode);

  const fields = {
    moduleCode: p.moduleCode, teil: p.teil, examId: p.examId, formatMix: JSON.stringify(p.formatMix), durationMin: p.durationMin,
    aids: JSON.stringify(p.aids), literature: JSON.stringify(p.literature), teilScope: p.teilScope, software: p.software,
    successorCode: p.successorCode, hasAltklausur: p.hasAltklausur, source: p.source, note: p.note,
    ...(confirm ? { confirmedAt: now } : {}),
  };
  try {
    if (!stored) {
      const row = await prisma.conceptModuleProfile.create({ data: { userId, semester: p.semester, subjectMain: p.subjectMain, ...fields }, select: { id: true } });
      return { ok: true, id: row.id };
    }
    const res = await prisma.conceptModuleProfile.updateMany({ where: { id: stored.id, userId }, data: { ...fields, version: { increment: 1 } } });
    return res.count ? { ok: true, id: stored.id } : refuse(404, "profile");
  } catch (err) {
    if (isUniqueViolation(err)) return refuse(409, "exists");
    throw err;
  }
}

/** „Profil bestätigen“ on a stored profile: `confirmedAt` = now (from then its format mix counts,
 *  `concept-profile.ts › effectiveMix`); no profile of his → 404 "profile". */
export async function confirmProfile(userId: string, id: string, now: Date): Promise<ProfileWrite> {
  if (typeof id !== "string" || !id) return refuse(404, "profile");
  const res = await prisma.conceptModuleProfile.updateMany({ where: { id, userId }, data: { confirmedAt: now, version: { increment: 1 } } });
  return res.count ? { ok: true, id } : refuse(404, "profile");
}

// §4 paper mocks

const isPercent = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;

/**
 * „Altklausur auf Papier eintragen“: an old exam he wrote on paper, with the score he predicted and
 * the one he got (`date` ISO yyyy-mm-dd, both integers 0–100). The profile of (`moduleCode`, `teil`)
 * names the exam: none → 404 "profile"; no linked Exam row of his → 409 "exam"; „Altklausur
 * vorhanden“ not ticked → 409 "altklausur"; a bad date or percentage → 400 "date" | "predicted" |
 * "actual". Stored as the exam's ONE paper mock (`ConceptMock` kind "paper", graded, dated by
 * `plannedDay`, `gradedAt` now, the profile's minutes else `CONCEPT_POLICY.mock.defaultMinutes`): a
 * later Altklausur for the same exam replaces it (SK12-24). It feeds the calibration's forecasts only.
 */
export async function recordPaperMock(userId: string, req: PaperMockInput, now: Date): Promise<ProfileWrite> {
  const code = typeof req.moduleCode === "string" ? req.moduleCode.trim() : "";
  const teil = req.teil;
  const profile = code && (teil === 0 || teil === 1 || teil === 2)
    ? await prisma.conceptModuleProfile.findFirst({ where: { userId, moduleCode: code, teil }, orderBy: [{ semester: "desc" }, { createdAt: "desc" }],
      select: { semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, hasAltklausur: true, durationMin: true } })
    : null;
  if (!profile) return refuse(404, "profile");
  const exam = profile.examId ? await prisma.exam.findFirst({ where: { id: profile.examId, userId }, select: { id: true } }) : null;
  if (!exam) return refuse(409, "exam");
  if (!profile.hasAltklausur) return refuse(409, "altklausur");
  if (!isIsoDay(req.date)) return refuse(400, "date");
  if (!isPercent(req.predicted)) return refuse(400, "predicted");
  if (!isPercent(req.actual)) return refuse(400, "actual");

  const fields = {
    semester: profile.semester, subjectMain: profile.subjectMain, moduleCode: profile.moduleCode, teil: profile.teil,
    plannedDay: berlinDateOfDay(dayOfIso(req.date)), status: "graded", durationMin: profile.durationMin ?? P.mock.defaultMinutes,
    predictedScore: req.predicted, score: req.actual, gradedAt: now,
  };
  const key = { userId_examId_kind: { userId, examId: exam.id, kind: "paper" } };
  for (let round = 0; round < 2; round++) {
    const existing = await prisma.conceptMock.findUnique({ where: key, select: { id: true } });
    if (existing) {
      await prisma.conceptMock.updateMany({ where: { id: existing.id, userId }, data: { ...fields, version: { increment: 1 } } });
      return { ok: true, id: existing.id };
    }
    try {
      const row = await prisma.conceptMock.create({ data: { userId, examId: exam.id, kind: "paper", ...fields }, select: { id: true } });
      return { ok: true, id: row.id };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;   // a parallel entry created it: the next round replaces that one
    }
  }
  throw new Error("concept profile store: the paper mock kept vanishing");
}

// §5 the budget

/**
 * The budget editor's one change (`BudgetRequest`): `weekdays` (seven minutes, Mon..Sun) or `offToday`
 * („Heute frei nehmen“ / back) through `concept-calendar.ts › applyBudgetPatch` on his calendar,
 * stored as `AppConfig.conceptCalendar` only when it changed (a calendar he never edited stays null =
 * the policy's defaults), by compare-and-set on the stored JSON; `kernCap` stored as
 * `AppConfig.conceptKernCap` through `concept-policy.ts › kernCapOf` (rounded, clamped to
 * capMin…capMax: 0 → 1, 9 → 6). Returns the study days whose masked dates the route re-derives: a
 * changed week [today, today + 366], a given `offToday` [today, today + 31] (today = his study day),
 * else (the Kern cap alone, or nothing changed) null.
 */
export async function saveBudget(userId: string, patch: BudgetPatch, now: Date): Promise<{ maskFrom: number; maskTo: number } | null> {
  const today = studyDayNumber(now);
  const kernCap = typeof patch.kernCap === "number" && Number.isFinite(patch.kernCap) ? kernCapOf(patch.kernCap, P.kern) : null;
  for (let round = 1; ; round++) {
    const [cfg, exams] = await Promise.all([
      prisma.appConfig.findUnique({ where: { userId }, select: { conceptCalendar: true } }),
      prisma.exam.findMany({ where: { userId }, select: { date: true } }),
    ]);
    const stored = cfg?.conceptCalendar ?? null;
    const before = parseCalendar(stored, TERM_WS2026, exams.map((e) => berlinDayNumber(e.date)), CALENDAR);
    const after = applyBudgetPatch(before, patch, today, P.calendar);
    const weekChanged = after.weekdayMinutes.some((m, i) => m !== before.weekdayMinutes[i]);
    const range = weekChanged ? { maskFrom: today, maskTo: today + MASK_DAYS.weekdays }
      : typeof patch.offToday === "boolean" ? { maskFrom: today, maskTo: today + MASK_DAYS.offToday } : null;
    const calendar = serializeCalendar(after);
    const data = { ...(calendar !== serializeCalendar(before) ? { conceptCalendar: calendar } : {}), ...(kernCap !== null ? { conceptKernCap: kernCap } : {}) };
    if (!Object.keys(data).length) return range;
    if (!cfg) {
      try {
        await prisma.appConfig.create({ data: { userId, ...data } });
        return range;
      } catch (err) {
        if (isUniqueViolation(err) && round < CALENDAR_ROUNDS) continue;   // his settings row appeared meanwhile: patch that one
        throw err;
      }
    }
    // the last round writes over whatever another tab stored meanwhile: his latest tap wins
    const last = round >= CALENDAR_ROUNDS;
    const res = await prisma.appConfig.updateMany({ where: last ? { userId } : { userId, conceptCalendar: stored }, data });
    if (res.count || last) return range;
  }
}
