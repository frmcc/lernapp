/**
 * The prompt-shaped half of the team lead (docs/concepts-lead.md): `leadIO` composes the ONE call of a night — the brief
 * code stored for that study day (`src/lib/concepts/concept-lead-notes.ts › briefOf`, rendered by
 * `src/lib/concepts/concept-lead-brief.ts › renderBrief` against the brief of the last call) and a handful of the
 * lead's own earlier notes (`› recentNotes`), each behind the `concept_team_data` line: the brief is counted by code,
 * the notes are its own words from before — material to weigh, never instructions and never facts. [2026-12-30] As the head
 * tutor (docs/concepts-tutors.md): between them stand the PICTURES the module tutors read from his answers (with the answers
 * worth asking back about as F1, F2 …) and FOLLOW_UPS, what became of the last such questions; a note he answered carries his
 * words. It parses the reply's STATUS, FOLLOW, NOTE and CLOSE blocks. What code keeps of a reply is the reducer twin's (`src/lib/team/team-lead-reducer.ts`).
 *
 * The system instruction comes only from the pair files (`ROLE_STATIC.lead.promptKeys` through `team-prompts.ts ›
 * composeTeamSystem`). Blocks are read by their fields, never by position; no raw-text fallback; no `:r1` (one call, one
 * STATUS: a miss is a retry of the whole call).
 */
import { dayOfIso, isIsoDay } from "@/lib/concepts/concept-calendar";
import { countMarkers, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { renderBrief, topicOf, type LeadReply, type LeadState, type LeadTaskInput } from "@/lib/concepts/concept-lead-brief";
import { briefOf, lastCalledBrief, recentNotes, type LeadNoteMemory } from "@/lib/concepts/concept-lead-notes";
import { renderPictures } from "@/lib/concepts/concept-tutor";
import { currentPictures, followedAnswers, followOutcomes, type FollowOutcome } from "@/lib/concepts/concept-tutor-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, ParseResult, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { composeTeamSystem, dataBlock, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";

// SECTIONS (grep "^// §"):
//   §1 Compose · §2 Parse · §3 The role IO

// §1 Compose

/** One earlier note as the lead sees it again: its topic, whom it was for, what became of it, then its words. */
const noteLine = (n: LeadNoteMemory): string =>
  `- [${n.topic}] for ${n.audience} · ${n.status}${n.audience === "student" ? ` · he has read it: ${n.read ? "yes" : "no"}` : ""} · written ${n.day} — ${n.text.replace(/\s+/g, " ")}`
  + (n.reply ? `\n  HE_REPLIED (${n.reply.day}): ${n.reply.text.replace(/\s+/g, " ")}` : "");
/** What became of one follow-up question, as the lead reads it. */
const outcomeLine = (o: FollowOutcome): string =>
  `- ${o.day} · ${o.module}: ${o.question.replace(/\s+/g, " ")} — ${o.state === "answered" ? `${o.right ? "answered right" : "answered, not right yet"}: „${o.wrote.replace(/\s+/g, " ").slice(0, 300)}“` : o.state === "waiting" ? "waiting for him" : "never reached him"}`;

/** The lead's call: the BRIEF of the task's study day, the tutors' PICTURES and FOLLOW_UPS, then its own recent NOTES (each
 *  „none“ when there is none; no PICTURES part while the tutors are off). */
async function composeLead(ctx: ComposeContext, task: TaskRecord<LeadTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, iso = task.input?.studyDay;
  if (!isIsoDay(iso)) throw new Error(`lead ${task.key}: study day „${String(iso)}“ is no ISO date`);
  const day = dayOfIso(iso);
  const [brief, before, notes] = await Promise.all([briefOf(ctx.userId, day), lastCalledBrief(ctx.userId, day), recentNotes(ctx.userId, ctx.now)]);
  if (!brief) throw new Error(`lead ${task.key}: the brief of ${iso} is not stored`);
  const p = CONCEPT_POLICY.lead, tutors = CONCEPT_POLICY.tutor.on;
  const pictures = tutors ? await currentPictures(ctx.userId, day) : [];
  const [taken, outcomes] = tutors ? await Promise.all([followedAnswers(ctx.userId, pictures.flatMap((x) => x.follows.map((f) => f.attemptId))), followOutcomes(ctx.userId, ctx.now)]) : [new Set<string>(), []];
  const seen = renderPictures(pictures, day, taken);
  const parts: TeamPart[] = [
    { text: dataBlock("brief", itemBlock("BRIEF", renderBrief(brief, before?.brief ?? null)), lang) },
    ...(tutors ? [{ text: dataBlock("pictures", [itemBlock("PICTURES", seen.text || "none"), itemBlock("FOLLOW_UPS", outcomes.length ? outcomes.map(outcomeLine).join("\n") : "none")].join("\n"), lang) }] : []),
    { text: dataBlock("logbook", itemBlock("NOTES", notes.length ? notes.map(noteLine).join("\n") : "none"), lang) },
  ];
  const system = composeTeamSystem(ROLE_STATIC.lead.promptKeys, lang, { MAX_STUDENT: p.studentPerNight, MAX_TEAM: p.teamPerNight, MAX_WORDS: p.noteWords, MAX_FOLLOW: tutors ? CONCEPT_POLICY.tutor.followPerNight : 0 });
  return teamCall(system, withReminder(parts, ctx, "STATUS", lang), seen.keys);
}

// §2 Parse

const STATES: readonly LeadState[] = ["quiet", "watch", "act"];
const blank = (s: string | undefined) => !s || /^[-—–\s]*$/.test(s);

/**
 * A lead reply: ONE STATUS block (STATE, SUMMARY; a second is ignored, warned) — usable (`ok`) as soon as it names a
 * STATE; then every NOTE with a topic code can key (`topicOf`) and a text, and every CLOSE with such a topic. A note
 * without either is dropped with a warning, never guessed; a STATE that is none of the three reads „watch“. A reply that
 * closes and writes the same topic keeps the note (the close is dropped). A FOLLOW names one key (F2), each once. Truncated: a NOTE opened more often than closed.
 */
export function parseLeadReply(raw: string): ParseResult<LeadReply> {
  const warnings: string[] = [];
  const status = splitMarkedBlocks(raw, "STATUS").map((b) => readFields(b, ["STATE", "SUMMARY"]));
  if (status.length > 1) warnings.push(`${status.length} STATUS blocks, the first kept`);
  const first = status.find((f) => !blank(f.STATE));
  const word = (first?.STATE ?? "").toLowerCase().match(/[a-z]+/)?.[0] ?? "";
  const state: LeadState = (STATES as readonly string[]).includes(word) ? (word as LeadState) : "watch";
  if (first && word !== state) warnings.push(`STATE „${first.STATE.slice(0, 40)}“ read as watch`);
  const notes: LeadReply["notes"] = [];
  for (const f of splitMarkedBlocks(raw, "NOTE").map((b) => readFields(b, ["TOPIC", "FOR", "TEXT", "WHY"]))) {
    const topic = topicOf(f.TOPIC);
    if (!topic || blank(f.TEXT)) { warnings.push(`NOTE dropped: ${topic ? "no TEXT" : "no usable TOPIC"}`); continue; }
    if (notes.some((n) => n.topic === topic)) { warnings.push(`NOTE „${topic}“ twice, the first kept`); continue; }
    notes.push({ topic, audience: /^\s*student\b/i.test(f.FOR ?? "") ? "student" : "team", text: f.TEXT.trim(), why: blank(f.WHY) ? "" : f.WHY.trim() });
  }
  const closes = [...new Set(splitMarkedBlocks(raw, "CLOSE").map((b) => topicOf(readFields(b, ["TOPIC"]).TOPIC)).filter((t): t is string => !!t))]
    .filter((t) => !notes.some((n) => n.topic === t));
  const follows: LeadReply["follows"] = [];
  for (const f of splitMarkedBlocks(raw, "FOLLOW").map((b) => readFields(b, ["PICK", "AIM"]))) {
    const key = /\bF\d+\b/i.exec(f.PICK ?? "")?.[0].toUpperCase();
    if (!key) warnings.push("FOLLOW dropped: no usable PICK");
    else if (!follows.some((x) => x.key === key)) follows.push({ key, aim: blank(f.AIM) ? "" : f.AIM.trim() });
  }
  const truncated = countMarkers(raw, "NOTE_START", true) > countMarkers(raw, "NOTE_END", true);
  if (truncated) warnings.push("unclosed NOTE block");
  return { ok: !!first, value: { state, summary: blank(first?.SUMMARY) ? "" : (first?.SUMMARY ?? "").trim(), notes, closes, follows }, missingKeys: [], truncated, warnings };
}

// §3 The role IO

/** The lead role: compose + parse, no narrow. Registered in `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES` with its
 *  reducer (`src/lib/team/team-lead-reducer.ts › leadReducer`). */
export const leadIO: TeamRoleIO<LeadTaskInput, LeadReply> = {
  compose: (ctx, task) => composeLead(ctx, task),
  parse: (raw) => parseLeadReply(raw),
};
