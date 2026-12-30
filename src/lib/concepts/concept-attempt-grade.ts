/**
 * Under the team engine's attempt writer (book §5.3.6–§5.3.9, D20, D61; split from
 * `concept-attempts.ts` along the size cap): an answer's Runde move, a stored attempt's signal to
 * the dials, the confident-error gate, an answer's grade route (code for a tap, [owner, 2026-10-23] the AI for every typed
 * answer), the ONE grade task of an LLM-graded answer. Enqueue only (D41); CAS on `version`, never a `$transaction`; every query scoped by
 * userId; no date writes (the dials own both dates).
 */
// SECTIONS (grep "^// §"): §1 the attempt and its move in the Runde · §2 the signal and confident errors · §3 grading an answer · §4 grade tasks
import type { ConceptAttempt, ConceptRunde } from "@prisma/client";
import { prisma } from "@/lib/db";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import type { AttemptVerdict, Confidence, Depth, ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { AttemptSignal, ItemSecret, TermMatch } from "@/lib/concepts/concept-item-types";
import { gradeChoice, gradeNumber, gradeSet, gradeVerdict } from "@/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss } from "@/lib/concepts/concept-match";
import { asksMemberOf, isClosedFamily, targetsOf, unitRefsOf } from "@/lib/concepts/concept-memory-events";
import { applyAttemptSignal, confirmConfidentError, type SignalResult } from "@/lib/concepts/concept-memory-store";
import { reviseAttemptSignal } from "@/lib/concepts/concept-memory-replay";
import type { StoredLexicon } from "@/lib/concepts/concept-module-lexicon";
import { fieldNumberText } from "@/lib/concepts/concept-procedure-keys";
import { THREE_LEVEL_FAMILIES, answerGiven, confidentErrorGate, isConfidentError, nextMove, requeueCount, type SessionMove } from "@/lib/concepts/concept-session";
import { chainGradeTask, gradeTask, regradeTask, type GradeTarget } from "@/lib/concepts/concept-team-dag";
import { gradingPriority } from "@/lib/concepts/concept-team-periods";
import { cancelWaitingTasks } from "@/lib/concepts/concept-team-queue";
import { ensureRun } from "@/lib/concepts/concept-team-runs";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import { ITEM_SELECT, keyFactIds, setItemStatus, type ItemRow } from "@/lib/concepts/concept-items-store";
import { requeuesOf, type RundeEntry } from "@/lib/concepts/concept-runde-queue";
import { optionIndexOf, optionOrder, procedureKeysOf } from "@/lib/concepts/concept-item-views";
import type { AttemptRequest } from "@/lib/concepts/study-views";

export type Lang = "german" | "english";
export type Refused = { ok: false; status: 400 | 404 | 409 | 413; error: string };
export const refuse = (status: Refused["status"], error: string): Refused => ({ ok: false, status, error });
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

/** D47: the newest this many attempts keep their images. */
export const SKETCH_KEEP = 20;
export const DEEPISH: ReadonlySet<string> = new Set(["deep", "chain", "integration"]);
export async function languageOf(userId: string): Promise<Lang> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  return cfg?.language === "english" ? "english" : "german";
}

// §1 the attempt and its move in the Runde

/** His attempt with its item (server row, secret included), or null when either is not his. */
export async function attemptAndItem(userId: string, attemptId: string) {
  const a = await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId } });
  const item = a ? await prisma.conceptItem.findFirst({ where: { id: a.itemId, userId }, select: ITEM_SELECT }) : null;
  return a && item ? { a, item } : null;
}

/** A quick item's session move after its outcome, with the unit's correct recalls in this Runde
 *  (this answer included) and its requeues so far — [owner, 2026-10-23] D5: or its earlier answers here when
 *  more (a grade that failed after he answered, the call cap or an unreadable reply, left its slot uncounted:
 *  bounded all the same, never a loop); a member's item on its set's row (`asksMemberOf`,
 *  P9c review) is met by its own correct answer (the set's criterion counts list recalls only). An item no longer
 *  `live` (suspended, stale: `concept-runde-queue.ts › dropFromOpenRunden`) leaves the queue, never requeued (bug sweep #34). */
export async function moveFor(userId: string, runde: ConceptRunde, a: ConceptAttempt, item: ItemRow, entry: RundeEntry, outcome: "correct" | "partial" | "wrong" | "pending"): Promise<SessionMove> {
  if (item.status !== "live" && runde.mode !== "mock") return { kind: "none" };
  const units = entry.unitId ? [entry.unitId] : unitRefsOf(item.family as ItemFamily, targetsOf(item.targets)).map((u) => u.id);
  const member = asksMemberOf(item.family, targetsOf(item.targets).primary?.kind);
  const [have, before, retryTries] = await Promise.all([
    member ? Promise.resolve(outcome === "correct" ? 1 : 0) : sessionCorrectOf(userId, a, units),
    prisma.conceptAttempt.findMany({ where: { userId, rundeId: runde.id, submittedAt: { lt: a.submittedAt } }, select: { itemId: true, status: true } }),
    item.family === "retry" ? prisma.conceptAttempt.count({ where: { userId, itemId: item.id, status: { not: "void" } } }) : Promise.resolve(0),
  ]);
  const served = before.filter((x) => x.itemId === item.id && x.status !== "void").length;
  return nextMove({
    family: item.family as ItemFamily, mode: runde.mode === "mock" ? "mock" : "study", outcome, closed: isClosedFamily(item.family as ItemFamily),
    need: member ? 1 : entry.criterion, have, requeues: Math.max(served, requeueCount(requeuesOf(runde), item.id)), attemptCount: before.length, retryTries,
  });
}

// §2 the signal and confident errors

type SignalItem = Pick<ItemRow, "family" | "lane" | "depth" | "form" | "targets">;
/** The dials' view of a stored attempt (book §5.3.9); `over` for a revision's new version. */
export function signalOf(a: ConceptAttempt, item: SignalItem, sessionCorrect: number, over: Partial<AttemptSignal> = {}): AttemptSignal {
  const family = item.family as ItemFamily;
  const v = a.verdict;
  return {
    attemptId: a.id, userId: a.userId, itemId: a.itemId, family, lane: item.lane as AttemptSignal["lane"], depth: (item.depth ?? null) as Depth | null,
    unitRefs: unitRefsOf(family, targetsOf(item.targets)), codeGraded: a.grader === "code" || a.grader === "override", closed: isClosedFamily(family),
    outcome: v === "correct" || v === "partial" || v === "wrong" ? v : null, recall: a.recall === 0 || a.recall === 1 || a.recall === 2 ? a.recall : null,
    op: a.op === "pass" || a.op === "fail" ? a.op : null, pass: v === "pass" ? true : v === "fail" ? false : null, masteryShown: a.mastery,
    confidence: a.confidence === "guess" || a.confidence === "unsure" || a.confidence === "sure" ? a.confidence : null, guessFlag: a.guessFlag, gaveUp: a.gaveUp,
    climbContext: a.climbContext as AttemptSignal["climbContext"], answerMs: a.answerMs, audit: a.audit as AttemptSignal["audit"], void: a.status === "void",
    requeueIndex: a.requeueIndex, sessionCorrect, retry: family === "retry", errorRoute: (a.errorRoute as AttemptSignal["errorRoute"]) ?? null,
    confusedWithConceptId: a.confusedWith, form: item.form ?? "", mockId: a.mockId, studyDay: a.studyDay, at: a.submittedAt.toISOString(), ...over,
  };
}

/** Correct production recalls of the attempt's units in its Runde, this one included (the dial's
 *  intake criterion counts them per Runde, like `concept-memory-events.ts › attemptHistory`); a
 *  member's item on its set's row is no recall of the set (`asksMemberOf`, P9c review). */
async function sessionCorrectOf(userId: string, a: ConceptAttempt, unitIds: readonly string[]): Promise<number> {
  const counts = (x: { verdict: string | null; gaveUp: boolean; climbContext: string }, family: string) =>
    x.verdict === "correct" && !x.gaveUp && x.climbContext !== "override" && !isClosedFamily(family as ItemFamily);
  if (!a.rundeId || !unitIds.length) return 0;
  const rows = await prisma.conceptAttempt.findMany({
    where: { userId, rundeId: a.rundeId, status: "graded", submittedAt: { lte: a.submittedAt } },
    select: { verdict: true, gaveUp: true, climbContext: true, item: { select: { family: true, targets: true } } },
  });
  return rows.filter((r) => {
    const t = targetsOf(r.item.targets);
    return counts(r, r.item.family) && !asksMemberOf(r.item.family, t.primary?.kind) && unitRefsOf(r.item.family as ItemFamily, t).some((u) => unitIds.includes(u.id));
  }).length;
}

/** The signal of a stored attempt, or null when it or its item is gone. */
export async function attemptSignal(userId: string, attemptId: string, over: Partial<AttemptSignal> = {}): Promise<AttemptSignal | null> {
  const a = await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId } });
  const item = a ? await prisma.conceptItem.findFirst({ where: { id: a.itemId, userId }, select: ITEM_SELECT }) : null;
  if (!a || !item) return null;
  const units = unitRefsOf(item.family as ItemFamily, targetsOf(item.targets)).map((u) => u.id);
  return signalOf(a, item, await sessionCorrectOf(userId, a, units), over);
}

/** A final attempt to the dials, once (`applyAttemptSignal` claims `signalSentAt`); an ungraded,
 *  pending or void attempt never signals. */
export async function emitSignal(userId: string, attemptId: string): Promise<SignalResult | null> {
  const s = await attemptSignal(userId, attemptId);
  return s ? applyAttemptSignal(s) : null;
}

/** The confident-error gate (D61, K-M1/M2; `phase` = the unit's before the answer): a quick error
 *  of commission past intake → `checking`, or `confirmed` at once when every key fact is pro- or
 *  student-verified; a deep fail „sicher“ → `checking` (the audit decides, rule d); a procedure's
 *  wrong „sicher“ → `confirmed` (its keys are printed numbers, P14) — [owner, 2026-10-23] the AI's wrong, so only when code read
 *  a number wrong too (none when code read every key right). A RETRY or a why-wrong follow-up (practice after feedback) is never one. */
export async function gateConfidentError(userId: string, a: ConceptAttempt, item: ItemRow, secret: ItemSecret, phase: string | null): Promise<"no" | "checking" | "confirmed"> {
  const family = item.family as ItemFamily;
  if (family === "retry" || family === "why_wrong" || family === "case_choice") return "no";   // a ticked case has no key fact to re-check
  const unitPhase = phase === "new" || phase === "learning" || phase === "review" || phase === "relearn" ? phase : null;
  if (!isConfidentError({ family, outcome: a.verdict as AttemptVerdict | null, confidence: a.confidence as Confidence | null, guessFlag: a.guessFlag, gaveUp: a.gaveUp, answer: answerGiven(a), requeueIndex: a.requeueIndex, unitPhase })) return "no";
  const code = json<{ fields?: unknown[]; verdict?: string }>(a.codeResult, {});
  if (family === "procedure" && code.fields?.length && code.verdict === "correct") return "no";
  const quick = !THREE_LEVEL_FAMILIES.has(family);
  const ids = quick ? keyFactIds(secret, item) : [];
  const keyFacts = ids.length ? await prisma.conceptFact.findMany({ where: { userId, id: { in: ids } }, select: { id: true, verifiedBy: true } }) : [];
  const state = confidentErrorGate({ keyed: quick, keyFacts, printed: family === "procedure" });
  await setConfidentError(userId, a.id, state);
  return state;
}

/** The memory phase of the unit an item schedules, read before its answer is signalled. */
export async function phaseBefore(userId: string, item: ItemRow): Promise<string | null> {
  const p = targetsOf(item.targets).primary ?? unitRefsOf(item.family as ItemFamily, targetsOf(item.targets))[0] ?? null;
  return p ? (await prisma.conceptMemory.findFirst({ where: { userId, unitKind: p.kind, unitId: p.id }, select: { phase: true } }))?.phase ?? null : null;
}

/** A graded practice answer settles once: the unit's phase read first, the signal, the recall the
 *  dial predicted (`keepPredicted`), then the confident-error gate (after the signal, which clears
 *  the old priority flag). True when this call applied the signal (`applyAttemptSignal` claims
 *  `signalSentAt`: of two racing calls one settles). */
export async function settleGraded(userId: string, a: ConceptAttempt, item: ItemRow, secret: ItemSecret): Promise<boolean> {
  if (a.signalSentAt) return false;
  const phase = await phaseBefore(userId, item);
  const res = await emitSignal(userId, a.id);
  if (!res?.applied) return false;
  await keepPredicted(userId, a, item, res);
  if (a.confidentError === "no") await gateConfidentError(userId, a, item, secret, phase);
  return true;
}

/** A spaced review keeps the recall the dial predicted for its primary unit before grading
 *  (`SignalResult.units[].predicted`) in `answerPayload.predicted`, once (CAS on `version`), for
 *  `concept-rounds.ts › calibrationFactor` (orchestrator erratum 8, P8 review SPEC-01; it skips an
 *  intake's 0 and single choices). */
export async function keepPredicted(userId: string, a: Pick<ConceptAttempt, "id" | "climbContext">, item: Pick<ItemRow, "family" | "targets">, res: SignalResult): Promise<boolean> {
  if (a.climbContext !== "spaced") return false;
  const primary = targetsOf(item.targets).primary;
  if (primary && asksMemberOf(item.family, primary.kind)) return false;   // one member's cue is no review of its set (P9c)
  const predicted = (res.units.find((u) => primary && u.kind === primary.kind && u.id === primary.id) ?? res.units[0])?.predicted;
  if (typeof predicted !== "number" || !Number.isFinite(predicted)) return false;
  for (let tries = 0; tries < 3; tries++) {
    const row = await prisma.conceptAttempt.findFirst({ where: { id: a.id, userId }, select: { answerPayload: true, version: true } });
    const payload = json<Record<string, unknown>>(row?.answerPayload, {});
    if (!row || typeof payload.predicted === "number") return false;
    const cas = await prisma.conceptAttempt.updateMany({ where: { id: a.id, userId, version: row.version }, data: { answerPayload: JSON.stringify({ ...payload, predicted }), version: { increment: 1 } } });
    if (cas.count) return true;
  }
  return false;
}

/** A confident error's state, forward only (D61): `confirmed` → next-day priority on its unit;
 *  `refuted` → the attempt void (`reviseAttemptSignal`), the item `suspended` („Diese Frage war
 *  fehlerhaft — zählt nicht“). The gate, the night's key re-check and the audit call it. */
export async function setConfidentError(userId: string, attemptId: string, state: "checking" | "confirmed" | "refuted"): Promise<boolean> {
  const from = state === "checking" ? ["no"] : state === "confirmed" ? ["no", "checking"] : ["checking", "confirmed"];
  const cas = await prisma.conceptAttempt.updateMany({ where: { id: attemptId, userId, confidentError: { in: from } }, data: { confidentError: state, version: { increment: 1 } } });
  if (!cas.count) return false;
  const x = await attemptAndItem(userId, attemptId);
  if (!x) return true;
  if (state === "confirmed") {
    const unit = unitRefsOf(x.item.family as ItemFamily, targetsOf(x.item.targets))[0];
    if (unit) await confirmConfidentError(userId, unit, attemptId);
  }
  if (state === "refuted") {
    await voidAttempt(userId, x.a);
    await setItemStatus(userId, x.item.id, "suspended");
  }
  return true;
}

/** „Ich meinte das“ on a confirmed confident error (P8 review C07): its unit loses the next-day
 *  priority `confirmConfidentError` gave it, unless a review newer than the attempt's study day
 *  landed (it already cleared or set the flag). CAS on the memory row's `version`. */
export async function withdrawConfidentError(userId: string, a: Pick<ConceptAttempt, "studyDay">, item: Pick<ItemRow, "family" | "targets">): Promise<boolean> {
  const unit = unitRefsOf(item.family as ItemFamily, targetsOf(item.targets))[0];
  for (let tries = 0; unit && tries < 3; tries++) {
    const r = await prisma.conceptMemory.findFirst({ where: { userId, unitKind: unit.kind, unitId: unit.id }, select: { id: true, version: true, highConfError: true, lastReviewAt: true } });
    if (!r?.highConfError || (r.lastReviewAt && studyDayNumber(r.lastReviewAt) > a.studyDay)) return false;
    const cas = await prisma.conceptMemory.updateMany({ where: { id: r.id, userId, version: r.version }, data: { highConfError: false, version: { increment: 1 } } });
    if (cas.count) return true;
  }
  return false;
}

/** Voids an attempt: a signalled one revised as void (`reviseAttemptSignal`), a pending one's
 *  waiting grade tasks (its own, or its chain's one) cancelled — it stays void, never `ungraded`. */
export async function voidAttempt(userId: string, a: Pick<ConceptAttempt, "id" | "status" | "signalSentAt"> & { gradeTaskId?: string | null }, now: Date = new Date()): Promise<void> {
  if (a.status === "void") return;
  const previous = a.signalSentAt ? await attemptSignal(userId, a.id) : null;
  await prisma.conceptAttempt.updateMany({ where: { id: a.id, userId }, data: { status: "void", version: { increment: 1 } } });
  if (previous) {
    const next = await attemptSignal(userId, a.id);
    if (next) await reviseAttemptSignal(next, previous);
  }
  if (a.status === "pending") {
    const tasks = await prisma.conceptTask.findMany({
      where: { userId, status: { in: ["queued", "parked"] }, OR: [{ key: { startsWith: `gr:${a.id}` } }, ...(a.gradeTaskId ? [{ id: a.gradeTaskId }] : [])] }, select: { id: true },
    });
    await cancelWaitingTasks(tasks.map((t) => t.id), now);
  }
}

// §3 grading an answer

export type GradeTaskSpec = { role: "grader_micro"; type: string } | { role: "grader_deep" } | { role: "chain" };
export interface Graded {
  status: "graded" | "pending"; grader: "code" | "micro" | "deep"; verdict: AttemptVerdict | null; gaveUp: boolean;
  codeResult: unknown; recall?: 0 | 1 | 2; op?: "pass" | "fail"; mastery?: number;
  /** The ONE grade task an LLM-graded answer needs (a chain's only after its last step). */
  task: GradeTaskSpec | null;
  /** Kept in `answerPayload` beside his answer (the option order, a chain step's place). */
  payload: Record<string, unknown>;
}

/** A family's micro type (the answer's task, a regrade's, a mock submit's): [owner, 2026-10-23] a key `term`, a whole list
 *  `list`, a statement's tap with its reason `reason`, a calculation's numbers and line `calc`. */
const MICRO_OF: Readonly<Record<string, string>> = { reverse_cue: "term", set_recall: "list", statement: "reason", procedure: "calc", retry: "retry", why_wrong: "why_wrong" };
export const microType = (item: Pick<ItemRow, "family" | "form">): string => MICRO_OF[item.family] ?? (item.form === "study_brief" ? "study_brief" : "forward");
/**
 * Routes an answer (book §5.3.6): [owner, 2026-10-23] every typed answer is the AI's — pending with its ONE micro task
 * (`microType`; the AI's VERDICT decides, „gut genug“), code's reading kept beside as its hint: a key against the module lexicon
 * (the ground of „Ich meinte das“), a list, a statement's tap with a typed reason, a calculation's number fields (through
 * `fieldNumberText` first, SK-03); deep answers grader_deep's. Code grades only what holds nothing to judge: a tapped option
 * (his letter through the serve order), a statement's tap without a reason (right or wrong), a worked calculation with no key and
 * no self-explanation (any sentence), and „Weiß ich nicht“ or nothing written in every family, no call.
 */
export function gradeAnswer(item: ItemRow, secret: ItemSecret, req: AttemptRequest, ctx: { lexicon: StoredLexicon | null; exp: number; chainLast: boolean }): Graded {
  const text = (req.text ?? "").trim();
  // a sketch alone (Scribble) is an answer: only nothing at all is „nichts geschrieben“
  const blank = !text && !req.sketches?.length;
  const base = { payload: {}, task: null } as Pick<Graded, "payload" | "task">;
  const code = (verdict: AttemptVerdict, codeResult: unknown, gaveUp: boolean, extra: Partial<Graded> = {}): Graded =>
    ({ ...base, status: "graded", grader: "code", verdict, gaveUp, codeResult, ...extra });
  const pending = (grader: "micro" | "deep", task: GradeTaskSpec | null, codeResult: unknown = null, extra: Partial<Graded> = {}): Graded =>
    ({ ...base, status: "pending", grader, verdict: null, gaveUp: false, codeResult, task, ...extra });
  const lex = { lexicon: ctx.lexicon ?? undefined, cue: item.text };
  const micro = (codeResult: unknown = null) => pending("micro", { role: "grader_micro", type: microType(item) }, codeResult);
  switch (secret.family) {
    case "reverse_cue": {
      if (req.dontKnow || !text) return code("wrong", { verdict: "wrong", matchedForm: null, edits: null, refusal: "empty", closer: null } satisfies TermMatch, true);
      return micro(nearMiss(text, secret.key, gradeTerm(text, secret.key, { ...lex, ownUnit: item.conceptId ?? undefined }), item.text));
    }
    case "set_recall": {
      const answer = req.members?.length ? req.members : text;
      if (req.dontKnow || !(typeof answer === "string" ? answer : answer.join("")).trim()) return code("wrong", null, true);
      return micro(gradeSet(answer, secret, lex));
    }
    case "single_choice": case "case_choice": {
      const order = optionOrder(item.id, ctx.exp, secret.options.length);
      const index = req.dontKnow ? null : optionIndexOf(req.choice, order);
      const m = gradeChoice(index, secret);
      return code(m.verdict, m, index === null, { payload: { order } });
    }
    case "statement": {
      const chosen = req.dontKnow || typeof req.verdict !== "boolean" ? null : req.verdict;
      const m = gradeVerdict(chosen, secret);
      if (chosen === null) return code("wrong", m, true);
      return (req.reason ?? req.text ?? "").trim() ? micro(m) : code(m.verdict, m, false);
    }
    case "forward_cue": case "retry": case "why_wrong":
      return req.dontKnow || !text ? code("wrong", null, true) : micro();
    case "deep": case "integration":
      return req.dontKnow || blank ? code("fail", null, true, { recall: 0, op: "fail", mastery: 0 }) : pending("deep", { role: "grader_deep" });
    case "chain":
      return pending("deep", ctx.chainLast ? { role: "chain" } : null, null, { gaveUp: !!req.dontKnow || blank, payload: { stepId: req.stepId ?? null } });
    case "procedure": {
      const keys = procedureKeysOf(secret, item.form, json<Record<string, unknown>>(item.payload, {}));
      const fields = keys.map((k) => ({ key: k.id, ...gradeNumber(fieldNumberText(req.fields?.[k.id] ?? "", k), k) }));
      const ok = fields.filter((f) => f.ok).length;
      const verdict: AttemptVerdict = !keys.length || ok === keys.length ? "correct" : ok * 2 >= keys.length ? "partial" : "wrong";
      const explain = item.form === "worked" ? secret.selfExplain : secret.interpretation;
      const said = (req.reason ?? (keys.length ? "" : text)).trim();
      const empty = !said && fields.every((f) => f.reason === "missing");
      if (req.dontKnow || empty) return code("wrong", { fields }, true);
      return keys.length || explain ? micro({ fields, verdict }) : code(verdict, { fields }, false);
    }
  }
}

/** D47 (`SKETCH_KEEP`): older attempts lose their images. */
export async function pruneSketches(userId: string): Promise<void> {
  const old = await prisma.conceptAttempt.findMany({ where: { userId, sketches: { not: null } }, orderBy: { submittedAt: "desc" }, skip: SKETCH_KEEP, select: { id: true } });
  if (old.length) await prisma.conceptAttempt.updateMany({ where: { userId, id: { in: old.map((o) => o.id) } }, data: { sketches: null } });
}

// §4 grade tasks

/** The grade task's place in class 0 (`gradingPriority`): exam near, a weak unit, Kern, role, „sicher“;
 *  the stored exam date read as its Berlin day: an exam today still counts (C05). */
async function gradePriority(userId: string, item: ItemRow, role: "grader_micro" | "grader_deep", confidence: string | null, today: number): Promise<number> {
  const primary = targetsOf(item.targets).primary;
  const [mem, concept, exam] = await Promise.all([
    primary ? prisma.conceptMemory.findFirst({ where: { userId, unitKind: primary.kind, unitId: primary.id }, select: { lapses: true, lastCorrect: true } }) : null,
    item.conceptId ? prisma.concept.findFirst({ where: { id: item.conceptId, userId }, select: { kern: true } }) : null,
    prisma.exam.findFirst({ where: { userId, semester: item.semester, subjectMain: item.subjectMain, date: { gte: berlinDateOfDay(today) } }, orderBy: { date: "asc" }, select: { date: true } }),
  ]);
  const examInDays = exam ? Math.max(0, berlinDayNumber(exam.date) - today) : null;
  return gradingPriority({ examInDays, weak: (mem?.lapses ?? 0) >= 2 || mem?.lastCorrect === false, kern: !!concept?.kern, confidence, role });
}

/** The grade task of an answer (`gr:<attemptId>`; a chain's under its last step, all steps in one call). */
export async function gradeTaskFor(userId: string, a: ConceptAttempt, item: ItemRow, spec: GradeTaskSpec, n = 0): Promise<NewTask> {
  const role = spec.role === "grader_micro" ? "grader_micro" : "grader_deep";
  const priority = await gradePriority(userId, item, role, a.confidence, a.studyDay);
  if (spec.role === "chain") {
    const steps = await prisma.conceptAttempt.findMany({ where: { userId, rundeId: a.rundeId, itemId: a.itemId, stepId: { not: null }, status: { not: "void" } }, orderBy: { submittedAt: "asc" }, select: { id: true } });
    const task = chainGradeTask({ attemptId: a.id, stepAttemptIds: steps.map((s) => s.id), priority });
    return n > 0 ? { ...regradeTask({ attemptId: a.id, role: "grader_deep", priority }, n), input: task.input } : task;
  }
  const target: GradeTarget = { attemptId: a.id, role, priority, ...(spec.role === "grader_micro" ? { type: spec.type } : {}) };
  return n > 0 ? regradeTask(target, n) : gradeTask(target);
}

/**
 * Enqueue into the Runde's grade run (`runde:<rundeId>`, class 0, D20): after he stopped its grading
 * a new answer lands cancelled (stored `ungraded`, O4) until he resumes; a tap's work (`own`: a
 * regrade, an equivalence check) gets its own run `own` when the Runde's was stopped or failed (book
 * §4.6 „grade“). Each grader task's answers (a chain's steps too) carry its run, task and priority:
 * the run view counts them, a stop finds them.
 */
export async function enqueueGrade(userId: string, item: ItemRow, rundeId: string | null, tasks: readonly NewTask[], now: Date, own: string | null = null): Promise<void> {
  let periodKey = rundeId ? `runde:${rundeId}` : own ?? `answer:${tasks[0]?.key ?? item.id}`;
  if (rundeId && own) {
    const run = await prisma.conceptRun.findFirst({ where: { userId, kind: "grade", periodKey }, select: { status: true } });
    if (run?.status === "cancelled" || run?.status === "failed") periodKey = own;
  }
  const { run } = await ensureRun({ userId, kind: "grade", periodKey, subjectMain: item.subjectMain, language: await languageOf(userId) }, tasks, now);
  for (const t of tasks) {
    if (t.role !== "grader_micro" && t.role !== "grader_deep") continue;
    const input = t.input as { attemptId?: unknown; chain?: unknown };
    const ids = [input.attemptId, ...(Array.isArray(input.chain) ? input.chain : [])].filter((x): x is string => typeof x === "string");
    const task = await prisma.conceptTask.findUnique({ where: { runId_key: { runId: run.id, key: t.key } }, select: { id: true } });
    await prisma.conceptAttempt.updateMany({ where: { userId, id: { in: [...new Set(ids)] } }, data: { runId: run.id, gradeTaskId: task?.id ?? null, priority: t.priority ?? 0 } });
  }
}
