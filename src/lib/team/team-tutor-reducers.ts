// The tutors' code half (owner, 2026-12-30: „a Team of tutors with different Levels … working together through These calls“;
// docs/concepts-tutors.md): which modules' tutors read tonight, what of a tutor's reply is kept (the module's ONE picture),
// and what becomes of the follow-up questions the head tutor picks. Nothing here grades, moves a date or changes what is due.
// Suite: teamtutor.
// SECTIONS (grep "^// §"):
//   §1 The night's part · §2 The module tutor · §3 The follow-up author · §4 The reducers
import { prisma } from "@/lib/db";
import { dayOfIso } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { ItemElement } from "@/lib/concepts/concept-item-types";
import { planCheckTasks } from "@/lib/concepts/concept-item-dag";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { taskKey } from "@/lib/concepts/concept-team-dag";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { followProblem, pictureOfReply, type FollowPick, type FollowReply, type FollowTaskInput, type TutorAnswer, type TutorReply, type TutorTaskInput } from "@/lib/concepts/concept-tutor";
import { answersById, carryFollowUps, draftFollowUp, followSources, lastReading, modulesToRead, savePicture } from "@/lib/concepts/concept-tutor-store";
import { moduleKeyOf } from "@/lib/concepts/library-sync";
import { DB_ITEM_READS } from "@/lib/quiz/team-items-reads";
import { outcome as done } from "@/lib/team/team-code-roles";

// §1 The night's part

export const tutorKey = (studyDay: string, m: { semester: number; subjectMain: string }) => taskKey("tutor", studyDay, moduleKeyOf(m));
export const followTaskKey = (studyDay: string) => taskKey("follow", studyDay);
/** Before the night's authors (`UPLOAD_PRIORITY.quick` and below): what a tutor sees tonight reaches the questions of tonight.
 *  Nothing waits for it — an author whose turn comes first reads the picture of the last reading. */
const TUTOR_PRIORITY = 95;
/** The follow-up author: right after the head tutor picked, before what else is left of the night. */
const FOLLOW_PRIORITY = 90;

/**
 * `plan_night`'s tutor step (0 calls): follow-ups he has not met yet are carried to the new study day or dropped
 * (`concept-tutor-store.ts › carryFollowUps`), then one `tutor` task per module he answered in (`› modulesToRead`), each once
 * per study day. Off (`CONCEPT_POLICY.tutor.on`): nothing at all. A failed read is a warning, never the night's failure.
 */
export async function planTutors(userId: string, studyDay: string, day: number): Promise<{ tasks: NewTask[]; carried: number; dropped: number; warnings: string[] }> {
  if (!CONCEPT_POLICY.tutor.on) return { tasks: [], carried: 0, dropped: 0, warnings: [] };
  try {
    const moved = await carryFollowUps(userId, day);
    const modules = await modulesToRead(userId, day);
    const planned = new Set(modules.length ? (await prisma.conceptTask.findMany({ where: { userId, role: "tutor", key: { in: modules.map((m) => tutorKey(studyDay, m)) } }, select: { key: true } })).map((t) => t.key) : []);
    const tasks = modules.filter((m) => !planned.has(tutorKey(studyDay, m))).map((m): NewTask => {
      const input: TutorTaskInput = { studyDay, semester: m.semester, subjectMain: m.subjectMain };
      return { key: tutorKey(studyDay, m), role: "tutor", priorityClass: PRIORITY_CLASS.night, priority: TUTOR_PRIORITY, input: { ...input } };
    });
    return { tasks, ...moved, warnings: [] };
  } catch (err) {
    return { tasks: [], carried: 0, dropped: 0, warnings: [`tutors ${studyDay}: not planned — ${err instanceof Error ? err.message : String(err)}`] };
  }
}

// §2 The module tutor

/** A tutor's reply onto the module's one picture: every quote is searched in the answer it names, what has no proof is dropped
 *  (`concept-tutor.ts › pictureOfReply`), the rest replaces the last picture whole. */
async function reduceTutor(ctx: ReduceContext, task: TaskRecord<TutorTaskInput>, parsed: TutorReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const { studyDay, semester, subjectMain } = task.input, [keyMap, last] = await Promise.all([readKeyMap(task.id), lastReading(ctx.userId, task.input)]);
  if (last.taskId === task.id) return done();
  const byId = new Map((await answersById(ctx.userId, Object.entries(keyMap).flatMap(([k, id]) => (k.startsWith("A") ? [id] : [])), last.readThrough)).map((a) => [a.id, a]));
  const pick = <T,>(prefix: string, of: (id: string) => T | undefined) => new Map(Object.entries(keyMap).flatMap(([k, id]): [string, T][] => { const v = k.startsWith(prefix) ? of(id) : undefined; return v === undefined ? [] : [[k, v]]; }));
  const answers = pick<TutorAnswer>("A", (id) => byId.get(id));
  if (!answers.size) return done([`tutor ${task.key}: none of the answers it read is there any more`]);
  const { picture, warnings } = pictureOfReply(parsed, answers, pick<string>("C", (id) => id), { semester, subjectMain, day: studyDay });
  await savePicture(ctx.userId, picture, { taskId: task.id, model: ctx.served?.served ?? null });
  return done(warnings, [], { pictures: 1, patterns: picture.patterns.length, firm: picture.patterns.filter((p) => p.firm).length, grown: picture.grown.length, follows: picture.follows.length });
}

/** A tutor call that failed for good leaves the module's last picture as it stands; its new answers are read the next night. */
async function tutorFailed(_ctx: ReduceContext, task: TaskRecord<TutorTaskInput>): Promise<ReduceOutcome> {
  return { status: "degraded", followUps: [], warnings: [`tutor ${task.key} failed — the module's last picture stays, the next night reads again`] };
}

// §3 The follow-up author

/** The ONE `author_follow` task of a night for the head tutor's picks (null: none). */
export function followTask(studyDay: string, picks: readonly FollowPick[]): NewTask | null {
  const input: FollowTaskInput = { studyDay, picks: [...picks] };
  return picks.length ? { key: followTaskKey(studyDay), role: "author_follow", priorityClass: PRIORITY_CLASS.night, priority: FOLLOW_PRIORITY, input: { ...input } } : null;
}

/** The follow-ups as drafts for the blind check: graded against the facts they name, quoting only what he wrote
 *  (`concept-tutor.ts › followProblem`). One that fails here is dropped for good — a follow-up is worth nothing if it is not
 *  right, and nothing of his plan waits for it. */
async function reduceFollow(ctx: ReduceContext, task: TaskRecord<FollowTaskInput>, parsed: FollowReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const keyMap = await readKeyMap(task.id), warnings = parsed.skipped.map((s) => `${s.key}: no follow-up — ${s.reason}`);
  const sources = new Map((await followSources(ctx.userId, parsed.questions.flatMap((q) => keyMap[q.key] ?? []), dayOfIso(task.input.studyDay), task.id)).map((s) => [s.attemptId, s]));
  const facts = new Map((await DB_ITEM_READS.conceptFacts(ctx.userId, [...sources.values()].map((s) => s.item.conceptId as string))).map((f) => [f.id, f]));
  const day = Math.max(dayOfIso(task.input.studyDay), studyDayNumber(ctx.now)), drafts: { itemId: string; family: "retry" }[] = [];
  for (const q of parsed.questions) {
    const src = sources.get(keyMap[q.key] ?? "");
    const needs = q.needs.flatMap((k) => { const f = facts.get(keyMap[k] ?? ""); return f && f.teachable && f.conceptId === src?.item.conceptId ? [f] : []; }).slice(0, 3);
    const elements = needs.map((f, i): ItemElement => ({ id: `E${i + 1}`, text: f.text, factIds: [f.id], core: true, kind: "fact" }));
    const problem = !src ? "its answer is not open any more" : !elements.length ? "it names no fact of the concept" : followProblem(q.text, src.answer.wrote, elements, src.answer.asked);
    const id = src && !problem ? await draftFollowUp(ctx.userId, src, { text: q.text, elements }, { day, taskId: task.id, model: ctx.served?.served ?? null }) : null;
    if (id) drafts.push({ itemId: id, family: "retry" });
    else warnings.push(`${q.key}: follow-up dropped — ${problem ?? "not stored"}`);
  }
  return done(warnings, planCheckTasks(task, drafts).map((t): NewTask => ({ ...t, input: { ...t.input } })), { followUps: drafts.length });
}

/** A follow-up call that failed for good: no question comes back tomorrow, everything else runs as always. */
async function followFailed(_ctx: ReduceContext, task: TaskRecord<FollowTaskInput>): Promise<ReduceOutcome> {
  return { status: "degraded", followUps: [], warnings: [`author_follow ${task.key} failed — no follow-up question tomorrow`] };
}

// §4 The reducers

/** The module tutor's reducer; its IO is `src/lib/quiz/team-tutor-io.ts › tutorIO`. */
export const tutorReducer: TeamRoleReducer<TutorTaskInput, TutorReply> = { reduce: reduceTutor, onFailed: tutorFailed };
/** The follow-up author's reducer; its IO is `› followIO`. */
export const followReducer: TeamRoleReducer<FollowTaskInput, FollowReply> = { reduce: reduceFollow, onFailed: followFailed };
