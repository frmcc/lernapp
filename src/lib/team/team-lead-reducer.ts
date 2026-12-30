// The team lead's code half (owner, 2026-11-28; docs/concepts-lead.md): what a night's `lead` reply leaves behind, and
// when the night asks for the call at all. A reply writes notes into the logbook (`ConceptLeadNote`) and, as the head tutor
// [owner, 2026-12-30] (docs/concepts-tutors.md), picks the answers of his the team comes back to: at most
// `tutor.followPerNight`, written by ONE `author_follow` call. No row of his plan, no date, no setting, no grade.
// Suites: teamlead, teamtutor.
// SECTIONS (grep "^// §"):
//   §1 The night's part: the brief and whether a call is due · §2 The reply · §3 The role's reducer
import { prisma } from "@/lib/db";
import { dayOfIso, isIsoDay } from "@/lib/concepts/concept-calendar";
import { leadDue, type LeadDueWhy, type LeadReply, type LeadTaskInput } from "@/lib/concepts/concept-lead-brief";
import { applyLeadNotes, briefOf, lastCalledBrief, recentNotes, repliedSince, saveBrief, tidyLeadNotes } from "@/lib/concepts/concept-lead-notes";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { inventedQuote, pictureWords, type FollowPick } from "@/lib/concepts/concept-tutor";
import { currentPictures, followOutcomes, followSources } from "@/lib/concepts/concept-tutor-store";
import { outcome as done } from "@/lib/team/team-code-roles";
import { buildLeadBrief } from "@/lib/team/team-lead-brief";
import { followTask } from "@/lib/team/team-tutor-reducers";

// §1 The night's part: the brief and whether a call is due

/** The lead task's key inside a night run: one per study day. */
export const leadKey = (studyDay: string) => `lead:${studyDay}`;

/**
 * `plan_night`'s last code step (0 calls): tonight's brief is read fresh, stored (`saveBrief`, once per study day) and
 * compared with the brief of the last call — the ONE `lead` task is returned only when the call is due
 * (`concept-lead-brief.ts › leadDue`: his inputs changed, a failure appeared or went, or the heartbeat's days passed)
 * and the night has a call left for it (a repeat of the same night finds its task there and plans none). A quiet night
 * stores its brief and asks nothing: while no input reaches the
 * team, the lead says nothing and nothing changes. Off (`CONCEPT_POLICY.lead.on`): no read, no row, no task. A failed
 * read is a warning, never the night's failure — the planner does not depend on its lead. `tutors`: the keys of tonight's
 * module tutors — the call waits until they have read (one that failed does not hold it up), and with any of them, or with an
 * answer of his on a note since the last call, it is due.
 */
export async function planLead(userId: string, studyDay: string, day: number, now: Date, hasCall: () => boolean, tutors: readonly string[] = []): Promise<{ task: NewTask | null; why: LeadDueWhy | "off" | "no_call" | "planned" | "error"; warnings: string[] }> {
  if (!CONCEPT_POLICY.lead.on) return { task: null, why: "off", warnings: [] };
  try {
    const brief = await buildLeadBrief(userId, day, now);
    const last = await lastCalledBrief(userId, day);
    let due = leadDue(brief, last, CONCEPT_POLICY.lead.everyDays);
    if (!due.due && last && (tutors.length || (await repliedSince(userId, last.at)))) due = { due: true, why: "changed" };
    if (due.due && !hasCall()) return { task: null, why: "no_call", warnings: [`lead ${studyDay}: its call did not fit the night's calls — it waits for the next night`] };
    await saveBrief(userId, brief, due.why, now);
    if (!due.due) return { task: null, why: due.why, warnings: [] };
    // a repeat of `plan_night` (stale recovery): the day's ONE task exists already — nothing new to plan
    if (await prisma.conceptTask.count({ where: { userId, role: "lead", key: leadKey(studyDay) } })) return { task: null, why: "planned", warnings: [] };
    const input: LeadTaskInput = { studyDay };
    // behind the night's own work (the lowest priority of its class): the authors never wait for the lead
    return { task: { key: leadKey(studyDay), role: "lead", ...(tutors.length ? { deps: [...tutors], onDepFail: "run" as const } : {}), priorityClass: PRIORITY_CLASS.night, priority: -1, input: { ...input } }, why: due.why, warnings: [] };
  } catch (err) {
    return { task: null, why: "error", warnings: [`lead ${studyDay}: the brief could not be read — ${err instanceof Error ? err.message : String(err)}`] };
  }
}

// §2 The reply

/** His own words the call was given, and what else a note may put in quotes: the checked quotes of the pictures, his answers
 *  on notes and on follow-ups, the follow-ups themselves, the names of his modules. */
async function quotable(ctx: ReduceContext, day: number): Promise<string[]> {
  const [pictures, notes, outcomes, brief] = await Promise.all([currentPictures(ctx.userId, day), recentNotes(ctx.userId, ctx.now), followOutcomes(ctx.userId, ctx.now), briefOf(ctx.userId, day)]);
  return [...pictureWords(pictures), ...notes.flatMap((n) => (n.reply ? [n.reply.text] : [])), ...outcomes.flatMap((o) => [o.wrote, o.question]), ...(brief?.modules ?? []).map((m) => m.name)].filter(Boolean);
}

/** The answers it comes back to, as the follow-up author gets them: a key the call showed, its answer still open for one
 *  (`concept-tutor-store.ts › followSources`), at most `tutor.followPerNight`; the head tutor's AIM, else the module tutor's. */
async function followPicks(ctx: ReduceContext, taskId: string, day: number, follows: LeadReply["follows"], warnings: string[]): Promise<FollowPick[]> {
  const p = CONCEPT_POLICY.tutor;
  if (!p.on || !follows.length) return [];
  const keyMap = await readKeyMap(taskId), open = new Set((await followSources(ctx.userId, follows.flatMap((f) => keyMap[f.key] ?? []), day)).map((s) => s.attemptId));
  const seen = new Map((await currentPictures(ctx.userId, day)).flatMap((x) => x.follows).map((f) => [f.attemptId, f])), out: FollowPick[] = [];
  for (const f of follows) {
    const from = seen.get(keyMap[f.key] ?? "");
    if (!from || !open.has(from.attemptId)) warnings.push(`FOLLOW ${f.key} dropped: ${keyMap[f.key] ? "its answer is not open for one any more" : "no such key"}`);
    else if (out.length >= p.followPerNight) warnings.push(`FOLLOW ${f.key} dropped: over the night's ${p.followPerNight}`);
    else out.push({ attemptId: from.attemptId, quote: from.quote, why: from.why, aim: f.aim || from.aim });
  }
  return out;
}

/**
 * A reply onto the logbook: at most the policy's notes per night for him and for the team (the rest dropped, warned),
 * each on its topic's ONE row — a note for him that quotes a sentence he never wrote is dropped (`inventedQuote`) —; the
 * closes; the night's STATE and SUMMARY onto its brief row; then the logbook's ceiling (`tidyLeadNotes`). Its FOLLOW picks
 * become the night's ONE `author_follow` task. Nothing else is written. A re-run writes the same again.
 */
async function reduceLead(ctx: ReduceContext, task: TaskRecord<LeadTaskInput>, parsed: LeadReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const iso = task.input?.studyDay;
  if (!isIsoDay(iso)) throw new Error(`lead ${task.key}: study day „${String(iso)}“ is no ISO date`);
  const day = dayOfIso(iso), p = CONCEPT_POLICY.lead, warnings: string[] = [];
  const said = parsed.notes.some((n) => n.audience === "student") ? await quotable(ctx, day) : [], invented = new Set<string>();
  for (const n of parsed.notes) {
    const quote = n.audience === "student" ? inventedQuote(`${n.text}\n${n.why}`, said) : null;
    if (quote) { invented.add(n.topic); warnings.push(`note „${n.topic}“ dropped: he never wrote „${quote.slice(0, 80)}“`); }
  }
  const pick = (audience: "student" | "team", max: number) => {
    const mine = parsed.notes.filter((n) => n.audience === audience && !invented.has(n.topic));
    if (mine.length > max) warnings.push(`${mine.length - max} note(s) for the ${audience} over the night's ${max} dropped`);
    return mine.slice(0, max);
  };
  const notes = [...pick("student", p.studentPerNight), ...pick("team", p.teamPerNight)];
  const model = ctx.served?.served ?? null;
  const res = await applyLeadNotes(ctx.userId, day, notes, parsed.closes, { taskId: task.id, model, now: ctx.now });
  if (res.cut) warnings.push(`${res.cut} note(s) cut to their cap`);
  await prisma.conceptLeadNote.updateMany({ where: { userId: ctx.userId, key: `brief:${day}`, kind: "brief" }, data: { text: parsed.summary.slice(0, 600), why: parsed.state, model, taskId: task.id } });
  const tidy = await tidyLeadNotes(ctx.userId, ctx.now);
  const follow = followTask(iso, await followPicks(ctx, task.id, day, parsed.follows, warnings));
  return done(warnings, follow ? [follow] : [], { notes: res.written, reopened: res.reopened, held: res.held, closed: res.closed, expired: tidy.expired, deleted: tidy.deleted, forStudent: notes.filter((n) => n.audience === "student").length, follows: follow ? (follow.input as { picks: unknown[] }).picks.length : 0 });
}

/** A lead call that failed for good leaves no note that night; the planner and every other role ran as always. */
async function leadFailed(_ctx: ReduceContext, task: TaskRecord<LeadTaskInput>): Promise<ReduceOutcome> {
  return { status: "degraded", followUps: [], warnings: [`lead ${task.key} failed — no note tonight; the night's plan is untouched`] };
}

// §3 The role's reducer

/** The lead's reducer; its IO is `src/lib/quiz/team-lead-io.ts › leadIO`. */
export const leadReducer: TeamRoleReducer<LeadTaskInput, LeadReply> = { reduce: reduceLead, onFailed: leadFailed };
