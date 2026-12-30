/**
 * The tutors' picture of him on the database (docs/concepts-tutors.md; the pure rules: `concept-tutor.ts`): which modules he
 * answered in, the answers a tutor reads, the ONE stored picture per module, and the follow-up questions on his answers.
 *
 * A picture is a row of the head tutor's logbook (`ConceptLeadNote`, kind "picture", key `picture:<semester>|<subjectMain>`):
 * rewritten whole by the next reading, never stacked, never read by a tutor again. A renamed module simply has no picture
 * under its new name until the next night reads it afresh; the old row is no longer listed and ends with `lead.keepDays`
 * (`concept-lead-notes.ts › tidyLeadNotes`).
 *
 * A follow-up question is an item of family `retry` (key `follow:<attemptId>`, one per answer ever): his Runde opens with it
 * (`concept-runde-store.ts › waitingRetries`), it books on no unit and moves no date.
 *
 * No model call, no prompt text; row by row, every query by userId.
 */
// SECTIONS (grep "^// §"):
//   §1 Modules and answers · §2 The pictures · §3 The follow-up questions
import { isUniqueViolation, prisma } from "@/lib/db";
import { berlinDateOfDay } from "@/lib/concepts/concept-days";
import { dayOfIso, isoOfDay } from "@/lib/concepts/concept-calendar";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ElementMark, ItemElement, ItemSecret } from "@/lib/concepts/concept-item-types";
import { DEEPISH } from "@/lib/concepts/concept-attempt-grade";
import { ITEM_SELECT, setItemStatus, upsertDrafts, type ItemRow } from "@/lib/concepts/concept-items-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { pastOn, readT1OnlySafely, wholeRestOn } from "@/lib/concepts/concept-t1-only";
import { FOLLOW_PREFIX, elementTexts, expectedLines, followKey, isRight, marksSaid, parsePicture, type ModulePicture, type TutorAnswer } from "@/lib/concepts/concept-tutor";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

// §1 Modules and answers

const json = <T,>(text: string | null | undefined, fallback: T): T => { try { return text ? ((JSON.parse(text) as T) ?? fallback) : fallback; } catch { return fallback; } };
/** Families he answers with a tap: no words of his, nothing a tutor could read. */
const TAPPED = ["single_choice", "case_choice"];
/** Rows read per module and for the night's look at all modules (newest first). */
const MODULE_ROWS = 400, LOOK_ROWS = 6_000;
/** A „Nachfassen“ on an answer he gave before: the same question once more, never a second proof. */
const FOLLOW_FAMILIES = new Set(["retry", "why_wrong"]);

/** His graded practice answers of the reading window in words of his own (never a mock's, never a holdout's). */
const readable = (userId: string, day: number) => ({
  userId, status: "graded", mode: "practice", gradedAt: { not: null }, studyDay: { gte: day - CONCEPT_POLICY.tutor.windowDays },
  AND: [{ OR: [{ answerText: { not: "" } }, { gaveUp: true }, { transcriptBased: true }] }],
});

export interface TutorModule { semester: number; subjectMain: string; fresh: number }
/**
 * The modules worth a reading for study day `day`: he gave at least `tutor.freshMin` answers there since the module's last
 * picture, and the module is one he studies (not past, not paused, its sprint not still waiting). The most new answers
 * first, at most `tutor.modulesPerNight`; the rest is read the next night.
 */
export async function modulesToRead(userId: string, day: number): Promise<TutorModule[]> {
  const [rows, pictures, switches] = await Promise.all([
    prisma.conceptAttempt.findMany({
      where: { ...readable(userId, day), item: { holdout: false, family: { notIn: TAPPED } } }, orderBy: { gradedAt: "desc" }, take: LOOK_ROWS,
      select: { gradedAt: true, item: { select: { semester: true, subjectMain: true } } },
    }),
    storedPictures(userId), readT1OnlySafely(userId, day),
  ]);
  const through = new Map(pictures.map((p) => [moduleKeyOf(p), p.readThrough]));
  const out = new Map<string, TutorModule>();
  for (const r of rows) {
    const key = moduleKeyOf(r.item);
    if (wholeRestOn(switches, key) || pastOn(switches, key) || (r.gradedAt as Date).toISOString() <= (through.get(key) ?? "")) continue;
    const m = out.get(key) ?? { semester: r.item.semester, subjectMain: r.item.subjectMain, fresh: 0 };
    m.fresh++;
    out.set(key, m);
  }
  return [...out.values()].filter((m) => m.fresh >= CONCEPT_POLICY.tutor.freshMin)
    .sort((a, b) => b.fresh - a.fresh || a.semester - b.semester || a.subjectMain.localeCompare(b.subjectMain)).slice(0, CONCEPT_POLICY.tutor.modulesPerNight);
}

const ANSWER_SELECT = {
  id: true, itemId: true, stepId: true, studyDay: true, answerText: true, answerPayload: true, gaveUp: true, confidence: true, verdict: true, elements: true, confusedWith: true, seen: true, gradedAt: true,
  item: { select: { conceptId: true, family: true, depth: true, text: true, secret: true, parentAttemptId: true, semester: true, subjectMain: true } },
} as const;

/** What he wrote: his text, else his handwriting as the grader read it. */
function wroteOf(a: { answerText: string; answerPayload: string }): string {
  const transcript = json<{ grade?: { transcript?: unknown } }>(a.answerPayload, {}).grade?.transcript;
  return a.answerText.trim() || (typeof transcript === "string" ? transcript.trim() : "");
}

/** Answers by id or of a module, as a tutor reads them. `seen`: he knows the result — only a deep one waits to be opened
 *  (`concept-attempts.ts › markSeen`); a quick answer's verdict stands under it at once. `since`: the grade the last reading went up to („“ = none yet). */
async function answersWhere(userId: string, where: Record<string, unknown>, since: string, take: number): Promise<TutorAnswer[]> {
  const rows = await prisma.conceptAttempt.findMany({ where: { ...where, userId, status: "graded", gradedAt: { not: null } }, orderBy: { gradedAt: "desc" }, take, select: ANSWER_SELECT });
  const parents = [...new Set(rows.flatMap((r) => (FOLLOW_FAMILIES.has(r.item.family) && r.item.parentAttemptId ? [r.item.parentAttemptId] : [])))];
  const names = [...new Set(rows.flatMap((r) => [r.item.conceptId, r.confusedWith]).filter((x): x is string => !!x))];
  const [roots, concepts] = await Promise.all([
    parents.length ? prisma.conceptAttempt.findMany({ where: { userId, id: { in: parents } }, select: { id: true, itemId: true } }) : [],
    names.length ? prisma.concept.findMany({ where: { userId, id: { in: names } }, select: { id: true, name: true } }) : [],
  ]);
  const rootOf = new Map(roots.map((r) => [r.id, r.itemId])), nameOf = new Map(concepts.map((c) => [c.id, c.name]));
  return rows.map((r) => {
    const secret = json<ItemSecret | null>(r.item.secret, null), followUp = FOLLOW_FAMILIES.has(r.item.family);
    const step = secret?.family === "chain" ? secret.steps.find((s) => s.id === r.stepId)?.text ?? "" : "";
    const said = marksSaid(json<ElementMark[]>(r.elements, []), elementTexts(secret, r.stepId)), gradedAt = (r.gradedAt as Date).toISOString();
    return {
      id: r.id, itemId: r.itemId, rootItemId: (followUp && rootOf.get(r.item.parentAttemptId ?? "")) || r.itemId, conceptId: r.item.conceptId, concept: nameOf.get(r.item.conceptId ?? "") ?? "",
      family: r.item.family, depth: r.item.depth, followUp, day: isoOfDay(r.studyDay), gradedAt, asked: [r.item.text, step].filter((t) => t.trim()).join(" → "),
      expected: expectedLines(secret, r.stepId), wrote: wroteOf(r), gaveUp: r.gaveUp, confidence: r.confidence, verdict: r.verdict ?? "", ...said,
      confusedWith: r.confusedWith ? nameOf.get(r.confusedWith) ?? null : null, seen: r.seen || !DEEPISH.has(r.item.family as ItemFamily), fresh: gradedAt > since,
    };
  }).filter((a) => a.wrote || a.gaveUp);
}

/** The module's answers of the reading window, the newest `MODULE_ROWS`; `fresh` against its stored picture. */
export async function moduleAnswers(userId: string, at: { semester: number; subjectMain: string }, day: number): Promise<TutorAnswer[]> {
  const before = (await storedPictures(userId, [pictureKey(at)]))[0];
  return answersWhere(userId, { ...readable(userId, day), item: { semester: at.semester, subjectMain: at.subjectMain, holdout: false, family: { notIn: TAPPED } } }, before?.readThrough ?? "", MODULE_ROWS);
}
/** The answers a call read, by id (its reducer checks the reply's quotes against them). */
export const answersById = (userId: string, ids: readonly string[], since = ""): Promise<TutorAnswer[]> =>
  ids.length ? answersWhere(userId, { id: { in: [...new Set(ids)] } }, since, ids.length) : Promise.resolve([]);

// §2 The pictures

const pictureKey = (m: { semester: number; subjectMain: string }) => `picture:${moduleKeyOf(m)}`;

async function storedPictures(userId: string, keys?: readonly string[]): Promise<ModulePicture[]> {
  const rows = await prisma.conceptLeadNote.findMany({ where: { userId, kind: "picture", ...(keys ? { key: { in: [...keys] } } : {}) }, orderBy: { key: "asc" }, select: { data: true } });
  return rows.flatMap((r) => parsePicture(r.data) ?? []);
}
/** The module's last reading: the grade it went up to („“: never read) and the task that wrote it. */
export async function lastReading(userId: string, m: { semester: number; subjectMain: string }): Promise<{ readThrough: string; taskId: string | null }> {
  const row = await prisma.conceptLeadNote.findUnique({ where: { userId_key: { userId, key: pictureKey(m) } }, select: { data: true, taskId: true } });
  return { readThrough: parsePicture(row?.data)?.readThrough ?? "", taskId: row?.taskId ?? null };
}

/** The module's ONE picture, rewritten whole. Idempotent: a re-run writes the same again. */
export async function savePicture(userId: string, p: ModulePicture, ctx: { taskId: string; model: string | null }): Promise<void> {
  const key = pictureKey(p), data = { studyDay: dayOfIso(p.day), kind: "picture", topic: p.subjectMain, text: p.summary, data: JSON.stringify(p), model: ctx.model, taskId: ctx.taskId };
  try {
    await prisma.conceptLeadNote.create({ data: { userId, key, audience: "team", author: "tutor", ...data } });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    await prisma.conceptLeadNote.updateMany({ where: { userId, key, kind: "picture" }, data });
  }
}

/** The pictures of the modules he studies now — the ones that still have a lecture, are not past and do not rest —, the
 *  newest reading first, none older than the reading window. `day`: the study day the night plans. */
export async function currentPictures(userId: string, day: number): Promise<ModulePicture[]> {
  const pictures = (await storedPictures(userId)).filter((p) => day - dayOfIso(p.day) <= CONCEPT_POLICY.tutor.windowDays);
  if (!pictures.length) return [];
  const [modules, switches] = await Promise.all([prisma.conceptLecture.groupBy({ by: ["semester", "subjectMain"], where: { userId } }), readT1OnlySafely(userId, day)]);
  const known = new Set(modules.map(moduleKeyOf));
  return pictures.filter((p) => { const k = moduleKeyOf(p); return known.has(k) && !wholeRestOn(switches, k) && !pastOn(switches, k); })
    .sort((a, b) => b.readThrough.localeCompare(a.readThrough) || a.subjectMain.localeCompare(b.subjectMain));
}

/** The pictures an author's call reads: of the modules its concepts belong to. */
export async function picturesFor(userId: string, modules: readonly { semester: number; subjectMain: string }[]): Promise<ModulePicture[]> {
  const keys = [...new Set(modules.map(pictureKey))];
  return CONCEPT_POLICY.tutor.on && keys.length ? storedPictures(userId, keys) : [];
}

// §3 The follow-up questions

/** How far back the head tutor sees what became of the follow-ups (days). */
const OUTCOME_DAYS = 14;
const ANSWERED = { not: "void" } as const;

/** Of these answers, those that had a follow-up question already (whatever became of it) — but for the ones task `mine` wrote
 *  itself (a re-run of its reducer writes them again). */
export async function followedAnswers(userId: string, attemptIds: readonly string[], mine?: string): Promise<Set<string>> {
  if (!attemptIds.length) return new Set();
  const rows = await prisma.conceptItem.findMany({ where: { userId, dedupeKey: { in: [...new Set(attemptIds)].map(followKey) } }, select: { dedupeKey: true, authorTaskId: true } });
  return new Set(rows.filter((r) => !mine || r.authorTaskId !== mine).map((r) => r.dedupeKey.slice(FOLLOW_PREFIX.length)));
}

export interface FollowOutcome { day: string; module: string; question: string; state: "answered" | "waiting" | "not_asked"; right: boolean | null; wrote: string }
/** What became of the follow-up questions of the last `OUTCOME_DAYS` days, the newest first. */
export async function followOutcomes(userId: string, now: Date): Promise<FollowOutcome[]> {
  const rows = await prisma.conceptItem.findMany({
    where: { userId, family: "retry", dedupeKey: { startsWith: FOLLOW_PREFIX }, createdAt: { gte: new Date(now.getTime() - OUTCOME_DAYS * 86_400_000) } }, orderBy: { createdAt: "desc" }, take: 12,
    select: { subjectMain: true, text: true, status: true, expiresDay: true, attempts: { where: { status: "graded" }, orderBy: { submittedAt: "asc" }, take: 1, select: { verdict: true, answerText: true, answerPayload: true, gaveUp: true } } },
  });
  return rows.map((r) => {
    const a = r.attempts[0];
    return {
      day: r.expiresDay === null ? "-" : isoOfDay(r.expiresDay), module: r.subjectMain, question: r.text, state: a ? "answered" : r.status === "live" ? "waiting" : "not_asked",
      right: a ? isRight(a.verdict) : null, wrote: a ? (a.gaveUp ? "Weiß ich nicht" : wroteOf(a)) : "",
    };
  });
}

export interface FollowSource { attemptId: string; item: ItemRow; answer: TutorAnswer }
/** The answers a follow-up may still come back to, with the question they answered: his, graded, their result seen, no
 *  follow-up yet (but `mine`'s), and in a module he studies on study day `day`. In the order asked. */
export async function followSources(userId: string, attemptIds: readonly string[], day: number, mine?: string): Promise<FollowSource[]> {
  const ids = [...new Set(attemptIds)];
  if (!ids.length) return [];
  const [rows, answers, taken, switches] = await Promise.all([
    prisma.conceptAttempt.findMany({ where: { userId, id: { in: ids }, status: "graded" }, select: { id: true, item: { select: ITEM_SELECT } } }),
    answersById(userId, ids), followedAnswers(userId, ids, mine), readT1OnlySafely(userId, day),
  ]);
  return ids.flatMap((id) => {
    const row = rows.find((r) => r.id === id), answer = answers.find((a) => a.id === id);
    const key = row ? moduleKeyOf(row.item) : "";
    return row && answer && answer.seen && answer.wrote && row.item.conceptId && !taken.has(id) && !wholeRestOn(switches, key) && !pastOn(switches, key) ? [{ attemptId: id, item: row.item, answer }] : [];
  });
}

/** One follow-up as a draft of the bank (`verifying` until the blind check passed it): its answer's module, concept and
 *  lecture, its elements the facts it needs. It serves no unit and names no depth, so it moves nothing of his plan.
 *  `updated`/`kept` rows (a re-run) return their id too. */
export async function draftFollowUp(userId: string, src: Pick<FollowSource, "attemptId" | "item">, q: { text: string; elements: readonly ItemElement[] }, at: { day: number; taskId: string; model: string | null }): Promise<string | null> {
  const it = src.item, dedupeKey = followKey(src.attemptId);
  const res = await upsertDrafts(userId, [{
    dedupeKey, semester: it.semester, subjectMain: it.subjectMain, moduleCode: it.moduleCode, lectureId: it.lectureId, conceptId: it.conceptId, family: "retry", lane: "depth", depth: null,
    cardKind: it.cardKind, text: q.text, secret: { family: "retry", elements: [...q.elements] }, cardRev: it.cardRev, parentAttemptId: src.attemptId,
    targets: { facts: [...new Set(q.elements.flatMap((e) => e.factIds))], sets: [], cores: [], procedures: [], edges: [], primary: null },
    authorRole: "author_follow", authorTaskId: at.taskId, servedModel: at.model, expiresDay: at.day,
  }]);
  return res.ids.get(dedupeKey) ?? null;
}

/**
 * The follow-ups he has not met yet, moved to study day `day` (0 calls, `plan_night`): one waits `tutor.followKeepDays`
 * study days for his next Runde, then — or when its module rests by now, or its blind check never came — it is retired.
 * One he answered stays as it is.
 */
export async function carryFollowUps(userId: string, day: number): Promise<{ carried: number; dropped: number }> {
  const rows = await prisma.conceptItem.findMany({
    where: { userId, family: "retry", status: { in: ["live", "verifying"] }, dedupeKey: { startsWith: FOLLOW_PREFIX }, expiresDay: { lt: day }, attempts: { none: { status: ANSWERED } } },
    select: { id: true, status: true, semester: true, subjectMain: true, createdAt: true },
  });
  if (!rows.length) return { carried: 0, dropped: 0 };
  const switches = await readT1OnlySafely(userId, day), oldest = berlinDateOfDay(day - CONCEPT_POLICY.tutor.followKeepDays);
  const keep = rows.filter((r) => { const k = moduleKeyOf(r); return r.status === "live" && r.createdAt >= oldest && !wholeRestOn(switches, k) && !pastOn(switches, k); }), kept = new Set(keep.map((r) => r.id));
  const carried = keep.length ? (await prisma.conceptItem.updateMany({ where: { userId, id: { in: [...kept] }, status: "live" }, data: { expiresDay: day, version: { increment: 1 } } })).count : 0;
  let dropped = 0;
  for (const r of rows) if (!kept.has(r.id) && (await setItemStatus(userId, r.id, "retired", { from: ["live", "verifying"], reason: "follow_up_expired" }))) dropped++;
  return { carried, dropped };
}
