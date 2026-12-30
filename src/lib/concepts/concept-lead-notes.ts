/**
 * The team lead's logbook on the database (docs/concepts-lead.md; table `ConceptLeadNote`): the nightly brief snapshots
 * and the notes of the `lead` call. Everything here is built so that years of nights leave nothing behind that could
 * bend a later call (owner, 2026-11-28: „nothing builds up that would break them or create a weird AI inversion loop“):
 *   - ONE row per topic (`note:<topic>`): a later night updates or closes a note, it never stacks a second one;
 *   - a note expires (`CONCEPT_POLICY.lead.noteDays`), at most `notesOpenMax` are open for him, and rows past
 *     `keepDays` are deleted — the table has a ceiling;
 *   - what goes back into a call is a handful of his own recent notes, marked as his own and never as fact
 *     (`recentNotes`); the facts of every call come fresh from the database (`src/lib/team/team-lead-brief.ts`);
 *   - a note he read is not shown again for the same wording, and reopens only after `reopenDays` (no nagging) — until
 *     then a new wording is not stored, so the row keeps the words he read and the next night can still bring the new ones;
 *   - [2026-12-30] what he answers on a note (`replyToNote`) goes back into the calls as HIS words, with its day.
 * The table also holds the tutors' pictures (kind "picture", `concept-tutor-store.ts`); this file only prunes them.
 * No model call, no prompt text. Row by row, every write idempotent (a re-run of the reducer writes the same again).
 */
// SECTIONS (grep "^// §"):
//   §1 Keys and caps · §2 The brief snapshots · §3 Notes: write, close, expire, prune · §4 Notes: read
import { isUniqueViolation, prisma } from "@/lib/db";
import { dayOfIso, isoOfDay } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { leadSignature, parseBrief, type LeadBrief, type LeadDueWhy } from "@/lib/concepts/concept-lead-brief";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { LeadNoteView } from "@/lib/concepts/study-views";

// §1 Keys and caps

export const LEAD_TEXT_MAX = 420;
export const LEAD_WHY_MAX = 320;
const DAY_MS = 86_400_000;
const briefKey = (day: number) => `brief:${day}`;
const noteKey = (topic: string) => `note:${topic}`;

/** One note of a reply as the reducer hands it over (already parsed; `topic` a slug of `concept-lead-brief.ts › topicOf`). */
export interface LeadNoteDraft { topic: string; audience: "student" | "team"; text: string; why: string }
/** A note as a later call sees it again: its own words, with what became of them. */
export interface LeadNoteMemory { topic: string; audience: string; status: string; text: string; day: string; read: boolean; reply?: { text: string; day: string } }
/** What he answered on a note (the row's `data`): his words, when, and the writing of the note they answer (`to`, its
 *  `studyDay` then). A night may run on the evening before the day it plans, so a note's day can lie AHEAD of the day he
 *  answers it on: the two are never compared, `to` and the instant are. */
function replyOf(data: string): { text: string; at: Date; to: number } | null {
  try {
    const v = JSON.parse(data) as { reply?: unknown; repliedAt?: unknown; to?: unknown } | null;
    const at = typeof v?.repliedAt === "string" ? new Date(v.repliedAt) : null;
    return v && typeof v.reply === "string" && v.reply && at && Number.isFinite(at.getTime()) && typeof v.to === "number" ? { text: v.reply, at, to: v.to } : null;
  } catch {
    return null;
  }
}

// §2 The brief snapshots

/**
 * Tonight's brief, stored once per study day (`brief:<day>`; a repeat keeps the first): the record, its signature and
 * why a call is or is not due. `status` "open" = a call was planned for it, "closed" = a quiet night (no call) — the
 * last OPEN one is what the next night compares with (`lastCalledBrief`), so quiet nights never reset the heartbeat. `now`
 * is kept with it: what he answers later is news to the next call (`repliedSince`).
 */
export async function saveBrief(userId: string, brief: LeadBrief, why: LeadDueWhy, now: Date): Promise<void> {
  const day = dayOfIso(brief.day);
  const data = { userId, key: briefKey(day), studyDay: day, kind: "brief", topic: why, status: why === "quiet" ? "closed" : "open", data: JSON.stringify({ brief, signature: leadSignature(brief), at: now.toISOString() }) };
  try {
    await prisma.conceptLeadNote.create({ data });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
}

/** The stored brief of a study day, or null. */
export async function briefOf(userId: string, day: number): Promise<LeadBrief | null> {
  const row = await prisma.conceptLeadNote.findUnique({ where: { userId_key: { userId, key: briefKey(day) } }, select: { data: true } });
  return row ? parseBrief(JSON.stringify((JSON.parse(row.data) as { brief?: unknown }).brief ?? null)) : null;
}

/** The latest brief BEFORE `day` a call was planned for: its day, signature, record and when it was read (null: none yet, or
 *  unreadable; a brief stored before 2026-12-30 names no instant: its row's). */
export async function lastCalledBrief(userId: string, day: number): Promise<{ day: string; signature: string; brief: LeadBrief; at: Date } | null> {
  const row = await prisma.conceptLeadNote.findFirst({ where: { userId, kind: "brief", status: "open", studyDay: { lt: day } }, orderBy: { studyDay: "desc" }, select: { studyDay: true, data: true, createdAt: true } });
  if (!row) return null;
  try {
    const v = JSON.parse(row.data) as { brief?: unknown; signature?: unknown; at?: unknown };
    const brief = parseBrief(JSON.stringify(v.brief ?? null)), at = typeof v.at === "string" ? new Date(v.at) : row.createdAt;
    return brief && typeof v.signature === "string" ? { day: isoOfDay(row.studyDay), signature: v.signature, brief, at: Number.isFinite(at.getTime()) ? at : row.createdAt } : null;
  } catch {
    return null;
  }
}

// §3 Notes: write, close, expire, prune

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * A reply's notes onto their topic rows, then the closes. A new topic is created; an existing one is rewritten in place:
 * open stays open; closed or expired reopens; one he READ keeps `read` for the same wording and reopens for a new one
 * only `reopenDays` after he read it — or at once when he answered this writing of it: then the new words answer him. Before
 * that a new wording is held back whole (`held`): stored, the row would name words he never saw as the ones he read, and
 * the same words would stay hidden for good. A note of an unknown audience is the team's. Returns what happened, for the
 * task's commits. `closes`: topics the lead says no longer hold (open or read rows only).
 */
export async function applyLeadNotes(userId: string, day: number, notes: readonly LeadNoteDraft[], closes: readonly string[], ctx: { taskId: string; model: string | null; now: Date }):
  Promise<{ written: number; reopened: number; held: number; closed: number; cut: number }> {
  const p = CONCEPT_POLICY.lead, out = { written: 0, reopened: 0, held: 0, closed: 0, cut: 0 };
  const expiresAt = new Date(ctx.now.getTime() + p.noteDays * DAY_MS);
  for (const n of notes) {
    const text = cut(n.text.trim(), LEAD_TEXT_MAX), why = cut(n.why.trim(), LEAD_WHY_MAX);
    if (text !== n.text.trim() || why !== n.why.trim()) out.cut++;
    const audience = n.audience === "student" ? "student" : "team";
    const fresh = { studyDay: day, audience, text, why, model: ctx.model, taskId: ctx.taskId, expiresAt };
    const row = await prisma.conceptLeadNote.findUnique({ where: { userId_key: { userId, key: noteKey(n.topic) } }, select: { id: true, status: true, text: true, readAt: true, studyDay: true, data: true } });
    if (!row) {
      try {
        await prisma.conceptLeadNote.create({ data: { userId, key: noteKey(n.topic), kind: "note", topic: n.topic, status: "open", ...fresh } });
        out.written++;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
      continue;
    }
    const reply = replyOf(row.data), rested = !row.readAt || reply?.to === row.studyDay || ctx.now.getTime() - row.readAt.getTime() >= p.reopenDays * DAY_MS;
    const reopen = row.status === "closed" || row.status === "expired" || (row.status === "read" && row.text !== text && rested);
    if (row.status === "read" && row.text !== text && !rested) { out.held++; continue; }
    await prisma.conceptLeadNote.update({ where: { id: row.id }, data: { ...fresh, ...(reopen ? { status: "open", readAt: null } : {}) } });
    out.written++;
    if (reopen) out.reopened++;
  }
  for (const topic of new Set(closes)) {
    out.closed += (await prisma.conceptLeadNote.updateMany({ where: { userId, key: noteKey(topic), kind: "note", status: { in: ["open", "read"] } }, data: { status: "closed" } })).count;
  }
  return out;
}

/**
 * The logbook's ceiling, run after every reply: open notes past their day expire; of the notes open for HIM only the
 * newest `notesOpenMax` stay (the older expire); briefs, tutors' pictures and settled notes past `keepDays` are deleted. Idempotent.
 */
export async function tidyLeadNotes(userId: string, now: Date): Promise<{ expired: number; deleted: number }> {
  const p = CONCEPT_POLICY.lead;
  let expired = (await prisma.conceptLeadNote.updateMany({ where: { userId, kind: "note", status: "open", expiresAt: { lt: now } }, data: { status: "expired" } })).count;
  const open = await prisma.conceptLeadNote.findMany({ where: { userId, kind: "note", audience: "student", status: "open" }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: { id: true } });
  const over = open.slice(p.notesOpenMax).map((r) => r.id);
  if (over.length) expired += (await prisma.conceptLeadNote.updateMany({ where: { userId, id: { in: over }, status: "open" }, data: { status: "expired" } })).count;
  const deleted = (await prisma.conceptLeadNote.deleteMany({
    where: { userId, updatedAt: { lt: new Date(now.getTime() - p.keepDays * DAY_MS) }, OR: [{ kind: "brief" }, { kind: "picture" }, { kind: "note", status: { not: "open" } }] },
  })).count;
  return { expired, deleted };
}

// §4 Notes: read

/** His own recent notes for the next call (`memoryNotes` at most, the open ones first, then the newest settled): what the
 *  lead said and what became of it — shown to it as its own words, never as facts. */
export async function recentNotes(userId: string, now: Date): Promise<LeadNoteMemory[]> {
  const p = CONCEPT_POLICY.lead;
  const rows = await prisma.conceptLeadNote.findMany({
    where: { userId, kind: "note", OR: [{ status: "open" }, { updatedAt: { gte: new Date(now.getTime() - p.memoryDays * DAY_MS) } }] },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: 4 * p.memoryNotes, select: { topic: true, audience: true, status: true, text: true, studyDay: true, readAt: true, data: true },
  });
  const ranked = [...rows.filter((r) => r.status === "open"), ...rows.filter((r) => r.status !== "open")].slice(0, p.memoryNotes);
  return ranked.map((r) => { const reply = replyOf(r.data); return { topic: r.topic, audience: r.audience, status: r.status, text: r.text, day: isoOfDay(r.studyDay), read: !!r.readAt, ...(reply ? { reply: { text: reply.text, day: isoOfDay(studyDayNumber(reply.at)) } } : {}) }; });
}

/** The notes the Heute desk shows: open, for him, not past their day, the newest first, at most `notesOpenMax`. */
export async function studentNotes(userId: string, now: Date): Promise<LeadNoteView[]> {
  const rows = await prisma.conceptLeadNote.findMany({
    where: { userId, kind: "note", audience: "student", status: "open", OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: CONCEPT_POLICY.lead.notesOpenMax, select: { id: true, topic: true, text: true, why: true, studyDay: true },
  });
  return rows.map((r) => ({ id: r.id, topic: r.topic, text: r.text, why: r.why, day: isoOfDay(r.studyDay) }));
}

/** „Gelesen“: his open note is read (it leaves the desk); false when it is not his, no note for him, or not open. */
export async function markNoteRead(userId: string, id: string, now: Date): Promise<boolean> {
  const res = await prisma.conceptLeadNote.updateMany({ where: { id, userId, kind: "note", audience: "student", status: "open" }, data: { status: "read", readAt: now } });
  return res.count > 0;
}

/** „Antworten“: his words on one of his open notes, kept in the row's `data` with the instant and the writing they answer
 *  (`replyOf`; cut at `tutor.replyChars`); the note counts as read and leaves the desk, and the head tutor reads his answer in its next call. False as `markNoteRead`. */
export async function replyToNote(userId: string, id: string, text: string, now: Date): Promise<boolean> {
  const reply = text.trim().slice(0, CONCEPT_POLICY.tutor.replyChars);
  if (!reply) return false;
  const open = { id, userId, kind: "note", audience: "student", status: "open" };
  const row = await prisma.conceptLeadNote.findFirst({ where: open, select: { studyDay: true } });
  if (!row) return false;
  const res = await prisma.conceptLeadNote.updateMany({ where: open, data: { status: "read", readAt: now, data: JSON.stringify({ reply, repliedAt: now.toISOString(), to: row.studyDay }) } });
  return res.count > 0;
}

/** Has he answered a note since `at` (when the last call's brief was read)? Then the head tutor's next call is due. */
export async function repliedSince(userId: string, at: Date): Promise<boolean> {
  const rows = await prisma.conceptLeadNote.findMany({ where: { userId, kind: "note", audience: "student", data: { contains: '"reply":' } }, select: { data: true } });
  return rows.some((r) => { const reply = replyOf(r.data); return !!reply && reply.at >= at; });
}
