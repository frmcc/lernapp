/**
 * The team lead's nightly brief (docs/concepts-lead.md): the facts code computes for the ONE `lead` call a night, as a
 * record of fixed size — counts, dates and names, never raw rows and never a sentence a model wrote. The lead (a model)
 * reads the whole picture and tells him what the fixed rules cannot see; the planner (code) keeps choosing every question
 * and date. The record is stored each night (`ConceptLeadNote` kind "brief"), so the next night can say what changed.
 *
 * Restraint is code's, not the prompt's: `leadDue` asks for a call only when one of HIS inputs changed — an answer, an
 * upload, an exam date, a switch — or a failure appeared or went, or the policy's days passed. Numbers the planner moves
 * by itself (parked rows, overdue rows, days to an exam) are no reason: while nothing reaches the team, the lead stays
 * silent (owner, 2026-11-28: „changes would be useless right now because i need input data“).
 *
 * Pure: day numbers and ISO days in, no Date, no I/O. The database side: `src/lib/team/team-lead-brief.ts`.
 */
// SECTIONS (grep "^// §"):
//   §1 The record · §2 Is a call due · §3 What changed · §4 The text of the call (with the planner's rules) · §5 The call's task and reply
import { dayOfIso, weekdayOf } from "@/lib/concepts/concept-calendar";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

// §1 The record

/** Failed tasks of one role with one error, counted. */
export interface LeadFailure { role: string; error: string; n: number }
/** Runs of a window by how they ended, with their failed tasks grouped (the most frequent first, ≤ `LEAD_FAILURES_MAX`). */
export interface LeadRuns { done: number; degraded: number; failed: number; failures: LeadFailure[] }

/** One module of his current semester. Rows: `waiting` never started and still in daily practice, `learning` started and
 *  not yet known, `known` in review, `parked` out of daily practice until the exam's sweep (chronic debt). `switches`: the
 *  scope switches that are on (`LEAD_SWITCHES`). `withoutCard`: Kern rows no live question serves. `project`: the module is an
 *  active Referat project of his (docs/concepts-project.md) — it has no exam, `due` is its day —, absent for a module. */
export interface LeadModule {
  name: string; semester: number;
  lectures: number; lastUpload: string | null;
  exam: string | null; daysToExam: number | null;
  switches: string[];
  kern: { rows: number; started: number; withoutCard: number };
  t1: { waiting: number; learning: number; known: number; parked: number };
  t2: { waiting: number; known: number; parked: number };
  overdue: number;
  answers14: number; right14: number;
  project?: { due: string | null; minutes: number };
}

export interface LeadBrief {
  v: 1;
  /** The study day the night plans (ISO). */
  day: string;
  semester: number;
  activity: { lastAnswer: string | null; studied14: number; answers7: number; right7: number; answersEver: number };
  uploads: { lectures: number; last7: number; last28: number; lastUpload: string | null };
  /** The current semester's modules, most lectures first, at most `LEAD_MODULES_MAX`; `modulesLeftOut` counts the rest. */
  modules: LeadModule[];
  modulesLeftOut: number;
  /** Rows out of daily practice by chronic debt; `changed7`: of them, rows last written in the past 7 days. */
  parked: { t1: number; t2: number; changed7: number };
  /** The night runs of the past 7 days and the upload runs of the past 14. */
  nights: LeadRuns;
  builds: LeadRuns;
  /** Tasks waiting or running now; the age of the oldest in days. */
  queue: { open: number; oldestDays: number };
}

export const LEAD_MODULES_MAX = 12;
export const LEAD_FAILURES_MAX = 5;
/** A queue whose oldest task waited this many days counts as stuck (an input of `leadSignature`). */
export const LEAD_QUEUE_STUCK_DAYS = 2;
/** The scope switches a module's line may name. */
export const LEAD_SWITCHES = ["paused", "aufholen", "klausur_sprint", "nur_t1", "nur_kontrollfragen", "nur_folienhinweise", "past"] as const;

// §2 Is a call due

/**
 * What he and the outside world put in, as one comparable string: his answers, the lectures, each module's exam date and
 * switches, which failures exist (not how many), and whether the queue is stuck. Nothing the planner moves by itself and
 * nothing that drifts with the calendar — two nights without input give the same signature.
 */
export function leadSignature(b: LeadBrief): string {
  const failures = (r: LeadRuns) => r.failures.map((f) => `${f.role}|${f.error}`).sort();
  return JSON.stringify([
    b.activity.answersEver, b.uploads.lectures,
    [...b.modules].sort((x, y) => x.semester - y.semester || x.name.localeCompare(y.name)).map((m) => [m.semester, m.name, m.exam, [...m.switches].sort(), ...(m.project ? [m.project.due] : [])]),
    failures(b.nights), failures(b.builds), b.queue.oldestDays >= LEAD_QUEUE_STUCK_DAYS,
  ]);
}

export type LeadDueWhy = "first" | "changed" | "heartbeat" | "quiet";
/** Is tonight's call due: the first brief, a changed signature, or `everyDays` since the last call (a heartbeat: the lead
 *  may close a note that no longer holds). Else „quiet“: no call, nothing changes. */
export function leadDue(b: LeadBrief, last: { day: string; signature: string } | null, everyDays: number): { due: boolean; why: LeadDueWhy } {
  if (!last) return { due: true, why: "first" };
  if (last.signature !== leadSignature(b)) return { due: true, why: "changed" };
  if (everyDays > 0 && dayOfIso(b.day) - dayOfIso(last.day) >= everyDays) return { due: true, why: "heartbeat" };
  return { due: false, why: "quiet" };
}

// §3 What changed

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/** What moved since the brief the last call saw, as short phrases (empty: nothing to say, or no brief before). */
export function briefDeltas(now: LeadBrief, before: LeadBrief | null): string[] {
  if (!before) return [];
  const out: string[] = [];
  const num = (label: string, a: number, b: number) => { if (a !== b) out.push(`${label} ${signed(a - b)}`); };
  num("answers", now.activity.answersEver, before.activity.answersEver);
  num("lectures", now.uploads.lectures, before.uploads.lectures);
  num("parked T1", now.parked.t1, before.parked.t1);
  num("parked T2", now.parked.t2, before.parked.t2);
  const was = new Map(before.modules.map((m) => [`${m.semester}|${m.name}`, m]));
  for (const m of now.modules) {
    const old = was.get(`${m.semester}|${m.name}`);
    if (!old) { out.push(`new module „${m.name}“`); continue; }
    if (old.exam !== m.exam) out.push(`„${m.name}“ exam date ${old.exam ?? "none"} → ${m.exam ?? "none"}`);
    if ((old.project?.due ?? null) !== (m.project?.due ?? null)) out.push(`„${m.name}“ due date ${old.project?.due ?? "none"} → ${m.project?.due ?? "none"}`);
    const a = [...m.switches].sort().join(", "), b = [...old.switches].sort().join(", ");
    if (a !== b) out.push(`„${m.name}“ switches ${b || "none"} → ${a || "none"}`);
    if (m.kern.withoutCard !== old.kern.withoutCard) out.push(`„${m.name}“ Kern without a question ${signed(m.kern.withoutCard - old.kern.withoutCard)}`);
  }
  return out;
}

// §4 The text of the call

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const share = (right: number, n: number) => (n > 0 ? `${n} answers, ${Math.round((100 * right) / n)} % right` : "0 answers");
const runsLine = (r: LeadRuns) => `${r.done} done · ${r.degraded} degraded · ${r.failed} failed`;
const failureLines = (label: string, r: LeadRuns) => r.failures.map((f) => `${label}: ${f.role} × ${f.n} — ${f.error}`);

/** What a module works towards. A Referat project has no exam and needs none, so its line never reads „NO exam date“. */
function aimOf(m: LeadModule, today: number): string {
  if (m.project) {
    const due = m.project.due ? `due ${m.project.due} (in ${dayOfIso(m.project.due) - today} days)` : "no due date";
    return `a Referat project, no exam: ${due}, planned apart from the study day on its own ${m.project.minutes} minutes a day`;
  }
  return m.exam ? `exam ${m.exam} (in ${m.daysToExam} days)` : "NO exam date";
}

function moduleLine(m: LeadModule, today: number): string {
  return [
    `- ${m.name}`, `semester ${m.semester}`, `${m.lectures} lectures, last upload ${m.lastUpload ?? "-"}`, aimOf(m, today),
    `switches: ${m.switches.length ? m.switches.join(", ") : "none"}`,
    `Kern: ${m.kern.rows} rows, ${m.kern.started} started, ${m.kern.withoutCard} without a question`,
    `T1: ${m.t1.waiting} waiting, ${m.t1.learning} learning, ${m.t1.known} known, ${m.t1.parked} parked`,
    `T2: ${m.t2.waiting} waiting, ${m.t2.known} known, ${m.t2.parked} parked`,
    `overdue ${m.overdue}`, `last 14 days: ${share(m.right14, m.answers14)}`,
  ].join(" | ");
}

/**
 * What the code planner does by itself, in a few lines for the lead — rendered from the policy, so a changed number
 * changes the text and the lead never reasons from a stale rule. Without it „parked“ is a word; with it the lead can
 * say what a number means for him (a module without an exam date has no sweep days; days count whether he studied or not).
 */
export function plannerRules(p: Pick<ConceptPolicy, "planner" | "window" | "calendar" | "sprint"> = CONCEPT_POLICY): string[] {
  const pl = p.planner, w = p.window, min = p.calendar.weekdayMinutes;
  return [
    `- a study day has ${min[0]} minutes by default (Sunday ${min[6]}); at most ${pl.intakeCap} new units are started a day, Kern first`,
    `- "parked": a T1 unit not started within ${pl.t1IntakeDebtStudyDays} study days, or a T2 unit within ${pl.intakeDebtStudyDays}, leaves daily practice — the days count whether he studied or not`,
    `- a parked unit comes back only in the days ${w.t3SweepFrom} to ${w.t3SweepTo} before its module's exam, at most ${w.t3PerModuleDay} per module and day, asked once; a module with NO exam date has no such days`,
    `- Kern is never parked; a Kern "without a question" cannot be asked until one is written`,
    `- switches: paused = the whole module rests, nothing of it is parked, its clock restarts when it resumes · nur_t1 = T2 and T3 rest · nur_kontrollfragen, nur_folienhinweise = only what the lecturer's questions and slide hints name is practised · past = an earlier module, only its Kern returns`,
    `- switch aufholen (on his screen „Aufholen“: on a module's card in the Bibliothek, or one button for a whole semester): the units parked before he was ever asked them went back into daily practice, and while it is on nothing of that module is parked; still at most ${pl.intakeCap} new units a day, so a backlog takes its days — switched off, the clock restarts`,
    `- switch klausur_sprint (on his screen „Klausur-Sprint“): on purpose he studies the module only in the last ${p.sprint.days} days before its exam — until then all of it rests, then it is planned apart from the study day with no minute limit; its overdue units are no backlog, and nothing of it is parked`,
  ];
}

/** The brief as the lead reads it: labelled lines, English machine labels in both languages (his module names as they
 *  are), the planner's rules last (`plannerRules`). `before`: the brief of the last call, for the SINCE line. Same record
 *  → same text. */
export function renderBrief(b: LeadBrief, before: LeadBrief | null = null): string {
  const today = dayOfIso(b.day);
  const since = b.activity.lastAnswer ? today - dayOfIso(b.activity.lastAnswer) : null;
  const deltas = briefDeltas(b, before);
  return [
    `DAY: ${b.day} (${WEEKDAYS[weekdayOf(today)] ?? "-"})`,
    `SEMESTER: ${b.semester}`,
    `ACTIVITY: last answer ${b.activity.lastAnswer ? `${b.activity.lastAnswer} (${since} days ago)` : "never"} · studied on ${b.activity.studied14} of the last 14 days`
      + ` · last 7 days: ${share(b.activity.right7, b.activity.answers7)} · ever: ${b.activity.answersEver} answers`,
    `UPLOADS: ${b.uploads.lectures} lectures · last 7 days: ${b.uploads.last7} · last 28 days: ${b.uploads.last28} · last upload ${b.uploads.lastUpload ?? "-"}`,
    `PARKED: T1 ${b.parked.t1} · T2 ${b.parked.t2} · written in the last 7 days: ${b.parked.changed7}`,
    `NIGHTS (last 7 days): ${runsLine(b.nights)}`, ...failureLines("NIGHT_FAILURE", b.nights),
    `BUILDS (uploads, last 14 days): ${runsLine(b.builds)}`, ...failureLines("BUILD_FAILURE", b.builds),
    `QUEUE: ${b.queue.open} open tasks${b.queue.open ? `, the oldest ${b.queue.oldestDays} days old` : ""}`,
    `SINCE_LAST_BRIEF${before ? ` (${before.day})` : ""}: ${before ? (deltas.length ? deltas.join(" · ") : "nothing changed") : "this is the first brief"}`,
    `MODULES (${b.modules.length}${b.modulesLeftOut ? `, ${b.modulesLeftOut} more left out` : ""}):`,
    ...b.modules.map((m) => moduleLine(m, today)),
    "PLANNER_RULES (what the code planner does by itself):", ...plannerRules(),
  ].join("\n");
}

/** A stored snapshot back as a brief, or null when it is no brief of this version (an older row never breaks a night). */
export function parseBrief(json: string | null | undefined): LeadBrief | null {
  try {
    const v: unknown = json ? JSON.parse(json) : null;
    const b = v as Partial<LeadBrief> | null;
    return b && b.v === 1 && typeof b.day === "string" && Array.isArray(b.modules) && !!b.activity && !!b.uploads && !!b.parked && !!b.nights && !!b.builds && !!b.queue ? (b as LeadBrief) : null;
  } catch {
    return null;
  }
}

// §5 The call's task and reply

/** A `lead` task's input: the study day whose stored brief it reads (`ConceptLeadNote` key `brief:<day>`). */
export interface LeadTaskInput { studyDay: string }
export type LeadState = "quiet" | "watch" | "act";
/** A reply as parsed (`src/lib/quiz/team-lead-io.ts › parseLeadReply`): its one STATUS, its notes with a usable topic and
 *  text, the topics it closes, and [2026-12-30] the answers it comes back to (`key`: F1 … of the call's PICTURES). */
export interface LeadReply {
  state: LeadState; summary: string;
  notes: { topic: string; audience: "student" | "team"; text: string; why: string }[];
  closes: string[];
  follows: { key: string; aim: string }[];
}

/** A note's topic as a stable slug: lower case, `a–z 0–9 _`, 3–40 characters — or null (a note without one is dropped:
 *  code could not find it again to update or close it). */
export function topicOf(raw: string | null | undefined): string | null {
  const slug = (raw ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return slug.length >= 3 ? slug : null;
}
