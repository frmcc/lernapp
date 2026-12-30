/**
 * The attempt writer of the Konzept-Lernen team engine (book §5.5, §5.3.6–§5.3.9, §6.4, D20, D61,
 * D64): an answer recorded once per `clientAttemptId` — graded by code at once (a tap: a choice, a
 * statement without a reason; „Weiß ich nicht“), or — [owner, 2026-10-23] every typed answer — stored `pending` with exactly
 * ONE grade task (micro, deep; a chain once, after its last step) — its signal to the dials and its move in the
 * Runde's queue; then his taps: „Erst ansehen“, „Ich meinte das“, „erneut bewerten“, Einspruch,
 * „Frage melden“, a result seen (its RETRY). A grade that lands later comes back through `landGrade`.
 * The machinery is `concept-attempt-grade.ts`, the Runde's rows `concept-runde-queue.ts`, the
 * views and responses `concept-attempt-views.ts`, an answer's move and a repeat's repairs `concept-attempt-finish.ts` (size-cap splits).
 *
 * Library code only enqueues; the route kicks (D41). Root rule 5: row by row, P2002 = already
 * there, CAS on `version`, never a `$transaction`; every query scoped by userId. No date writes:
 * the dials (`concept-memory-store.ts`) own both dates. Confidence never reaches a grader.
 */
// SECTIONS (grep "^// §"): §1 recording · §2 his taps · §3 grades landing, views, minutes
import type { ConceptAttempt, ConceptRunde } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { measuredFormMedians } from "@/lib/concepts/concept-calibration";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { ItemFamily, ReportReason } from "@/lib/concepts/concept-item-contract";
import type { TermMatch } from "@/lib/concepts/concept-item-types";
import { overrideAllowed, type SetGrade } from "@/lib/concepts/concept-keyed-grade";
import { climbContextOf } from "@/lib/concepts/concept-memory";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import { reviseAttemptSignal } from "@/lib/concepts/concept-memory-replay";
import { moduleLexicon } from "@/lib/concepts/concept-module-lexicon";
import { REQUEUE_FAMILIES, THREE_LEVEL_FAMILIES, pendingItems, reportPlan, requeueGap, retryPlacement } from "@/lib/concepts/concept-session";
import { appealStart, equivalenceKey, reverifyStart } from "@/lib/concepts/concept-team-dag";
import { ensureRun } from "@/lib/concepts/concept-team-runs";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import { APPEAL_MAX_CHARS, appealAllowed, retryFor } from "@/lib/concepts/concept-verdicts";
import { ITEM_SELECT, createRetryItem, createWhyWrongItem, keyFactIds, secretOf } from "@/lib/concepts/concept-items-store";
import { hash32, optionIndexOf, optionOrder } from "@/lib/concepts/concept-item-views";
import { applyRundeMove, appendToRunde, dropFromOpenRunden, entriesOf, findRunde, openStudyRunde, queueOf, sealedAnswer } from "@/lib/concepts/concept-runde-queue";
import {
  attemptAndItem, attemptSignal, enqueueGrade, gradeAnswer, gradeTaskFor, languageOf, moveFor, pruneSketches,
  refuse, settleGraded, voidAttempt, withdrawConfidentError, type Refused,
} from "@/lib/concepts/concept-attempt-grade";
import { attemptRequestRefusal, sketchesOf } from "@/lib/concepts/concept-attempt-requests";
import { appealOrphaned, finishAnswer, gradeOrphaned, gradeSpecOf, moveAnswer, suspendDisputed } from "@/lib/concepts/concept-attempt-finish";
import { enqueueAnswerGrade } from "@/lib/concepts/concept-grade-hold";
import { readAttemptViews, responseFor, seenQueue, tapResult, type TapResult } from "@/lib/concepts/concept-attempt-views";
import type { AttemptRequest, AttemptResponse, AttemptView } from "@/lib/concepts/study-views";

// §1 recording

export interface AttemptResult { ok: true; response: AttemptResponse; enqueued: boolean }
/**
 * POST /api/concepts/runde/[id] {action:"attempt"} (book §6.4): records his answer to an item of
 * the Runde, idempotent by `clientAttemptId` (a repeat returns the stored view, once it has finished what a failed first
 * request left undone: `concept-attempt-finish.ts › finishAnswer`). 409 when the item
 * is no longer queued or its answer is still being graded (answered elsewhere), or a chain step is out of order; 404 for a foreign or
 * unknown Runde or item; 400 for a letter no option has, 400/413 past a size cap
 * (`concept-attempt-requests.ts › attemptRequestRefusal`). Code grades are stored and signalled at
 * once; an LLM-graded answer is stored `pending` with its ONE grade task (`enqueued` tells the
 * route to kick). A mock seals: no signal, no task, no requeue (the mock's submit, P12). Then the
 * queue moves; a correct single choice brings a why-wrong follow-up one time in three; a deep
 * „Weiß ich nicht“ brings its RETRY like a graded fail.
 */
export async function recordAttempt(userId: string, rundeId: string, req: AttemptRequest, now: Date = new Date()): Promise<AttemptResult | Refused> {
  const runde = await findRunde(userId, rundeId);
  if (!runde) return refuse(404, "runde");
  const refused = attemptRequestRefusal(req);
  if (refused) return refused;
  const known = await prisma.conceptAttempt.findUnique({ where: { userId_clientAttemptId: { userId, clientAttemptId: req.clientAttemptId } } });
  if (known && known.rundeId !== rundeId) return refuse(409, "attempt");
  if (known) { const enqueued = await finishAnswer(userId, runde, known, now); return { ok: true, response: await responseFor(userId, known.id, [], now), enqueued }; }
  const entry = entriesOf(runde).find((e) => e.itemId === req.itemId);
  const item = entry ? await prisma.conceptItem.findFirst({ where: { id: req.itemId, userId }, select: ITEM_SELECT }) : null;
  const secret = item ? secretOf(item) : null;
  if (!entry || !item || !secret) return refuse(404, "item");
  const mock = runde.mode === "mock";
  if (runde.status !== "open" || (!mock && !queueOf(runde).includes(item.id))) return refuse(409, "answered");
  if ("options" in secret && !req.dontKnow && optionIndexOf(req.choice, optionOrder(item.id, entry.exp, secret.options.length)) === null) return refuse(400, "choice");
  const prior = await prisma.conceptAttempt.findMany({ where: { userId, rundeId, itemId: item.id }, select: { itemId: true, status: true, stepId: true, submittedAt: true } });
  if (!mock && pendingItems(prior).has(item.id)) return refuse(409, "answered");   // [owner, 2026-10-23] its answer still with the grader: answered elsewhere
  let chainLast = false;
  if (secret.family === "chain") {
    const done = prior.filter((p) => p.status !== "void" && p.stepId).length;
    if (!secret.steps[done] || req.stepId !== secret.steps[done].id) return refuse(409, "step");
    chainLast = done === secret.steps.length - 1;
  }
  const sketches = sketchesOf(req.sketches);
  if (!Array.isArray(sketches)) return sketches;
  const lexicon = secret.family === "reverse_cue" || secret.family === "set_recall" ? await moduleLexicon(userId, item.moduleCode) : null;
  const g = gradeAnswer(item, secret, req, { lexicon, exp: entry.exp, chainLast });
  const family = item.family as ItemFamily;
  const requeueIndex = family === "chain" ? 0 : prior.length;
  const three = THREE_LEVEL_FAMILIES.has(family);
  let a: ConceptAttempt;
  try {
    a = await prisma.conceptAttempt.create({
      data: {
        userId, itemId: item.id, clientAttemptId: req.clientAttemptId, rundeId, mockId: runde.mockId, stepId: family === "chain" ? req.stepId ?? null : null,
        studyDay: studyDayNumber(now), mode: mock ? "mock" : "practice", requeueIndex, formKey: entry.formKey,
        climbContext: climbContextOf({ mode: mock ? "mock" : "practice", grader: g.grader, requeueIndex, family, nonPromoting: entry.nonPromoting }),
        answerMs: Number.isFinite(req.answerMs) && req.answerMs >= 0 ? Math.round(req.answerMs) : null,
        answerText: (req.members?.length ? req.members.join("\n") : req.text ?? req.reason ?? "").trim(),
        answerPayload: JSON.stringify({ members: req.members ?? null, choice: req.choice ?? null, verdict: req.verdict ?? null, reason: req.reason ?? null, fields: req.fields ?? null, ...g.payload }),
        sketches: sketches.length ? JSON.stringify(sketches) : null, confidence: three && !g.gaveUp ? req.confidence : null, guessFlag: !three && !!req.guessed && !g.gaveUp,
        gaveUp: g.gaveUp, submittedAt: now, status: g.status, grader: g.grader, verdict: g.verdict,
        codeResult: g.codeResult === null ? null : JSON.stringify(g.codeResult), recall: g.recall ?? null, op: g.op ?? null, mastery: g.mastery ?? null,
        gradedAt: g.status === "graded" ? now : null, cardRev: item.cardRev,
      },
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const again = await prisma.conceptAttempt.findUniqueOrThrow({ where: { userId_clientAttemptId: { userId, clientAttemptId: req.clientAttemptId } } });
    return { ok: true, response: await responseFor(userId, again.id, [], now), enqueued: false };
  }
  if (sketches.length) await pruneSketches(userId);
  if (mock) return { ok: true, response: await responseFor(userId, a.id, [], now), enqueued: false };

  let enqueued = false, pending = g.status === "pending";
  if (g.status === "graded") {
    await settleGraded(userId, a, item, secret);
    if (secret.family === "deep" && g.gaveUp) {
      // „Weiß ich nicht“: every core element missed (book §5.3.7 rule 10) — the fallback RETRY
      const missed = secret.elements.filter((e) => e.core);
      const retry = retryFor(null, missed, item.text, await languageOf(userId));
      if (retry) await createRetryItem(userId, a.id, { text: retry.text, elements: missed, author: "code" }, now);
    }
  } else if (g.task) { pending = await enqueueAnswerGrade(userId, runde, a, item, g.task, now); enqueued = true; }
  const appended: string[] = [];
  await moveAnswer(userId, runde, a, item, entry, pending, chainLast, now);
  if (family === "single_choice" && g.verdict === "correct" && hash32(a.id) % 3 === 0) {
    const why = await createWhyWrongItem(userId, a.id, await languageOf(userId), now);
    if (why && (await appendToRunde(userId, rundeId, why, "follow_up", 0, now))) appended.push(why);
  }
  return { ok: true, response: await responseFor(userId, a.id, appended, now), enqueued };
}

/**
 * „Erst ansehen“ on an intake item before he recalls it (book §6.4): a study exposure — the fact
 * with its anchor („So steht es auf der Folie:“), no memory credit, no miss (a `void` attempt with
 * `revealedAt`; no requeue is counted) — and the item comes back as a recall `requeueGap` items
 * later (in-session: its answer only feeds the intake criterion). One exposure per answer he has
 * given the item, so a repeated tap returns it; 409 for an item that is no quick intake here.
 */
export async function recordStudy(userId: string, rundeId: string, itemId: string, now: Date = new Date()): Promise<AttemptResult | Refused> {
  const runde = await findRunde(userId, rundeId);
  const entry = runde ? entriesOf(runde).find((e) => e.itemId === itemId) : undefined;
  const item = entry ? await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { family: true } }) : null;
  if (!runde || !entry || !item) return refuse(404, "item");
  if (runde.status !== "open" || runde.mode === "mock" || !queueOf(runde).includes(itemId)) return refuse(409, "answered");
  if (entry.planKind !== "intake" || !REQUEUE_FAMILIES.has(item.family as ItemFamily)) return refuse(409, "study");
  const prior = await prisma.conceptAttempt.findMany({ where: { userId, rundeId, itemId }, select: { revealedAt: true } });
  const clientAttemptId = `study:${rundeId}:${itemId}:${prior.filter((p) => !p.revealedAt).length}`;
  const count = await prisma.conceptAttempt.count({ where: { userId, rundeId } });
  let a = await prisma.conceptAttempt.findUnique({ where: { userId_clientAttemptId: { userId, clientAttemptId } } });
  if (!a) {
    try {
      a = await prisma.conceptAttempt.create({
        data: {
          userId, itemId, clientAttemptId, rundeId, studyDay: studyDayNumber(now), mode: "practice", climbContext: "in_session", requeueIndex: prior.length,
          formKey: entry.formKey, status: "void", grader: "code", revealedAt: now, submittedAt: now, gradedAt: now,
        },
      });
      await applyRundeMove(userId, rundeId, itemId, { kind: "await", gap: requeueGap(count) }, now);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      a = await prisma.conceptAttempt.findUniqueOrThrow({ where: { userId_clientAttemptId: { userId, clientAttemptId } } });
    }
  }
  return { ok: true, response: await responseFor(userId, a.id, [], now), enqueued: false };
}

// §2 his taps

type Tap = TapResult | Refused;

/**
 * „Ich meinte das“ (book §5.3.6, O18): only where `overrideAllowed` offers it, never on a correct answer. The answer counts as
 * right for the Runde (its requeue removed) and becomes a WEAK memory event (`climbContext`
 * "override", `reviseAttemptSignal`: no growth, no lapse, due again next study day, never a climb);
 * a `meant_that` flag, and for a key ONE equivalence check (`chk:eq:<attemptId>`, class 0; a list
 * line has no key of its own to check against) — an override never joins ACCEPT. A confident error
 * it withdraws is dropped, a confirmed one's next-day priority with it.
 */
export async function overrideAttempt(userId: string, attemptId: string, now: Date = new Date()): Promise<Tap> {
  const x = await attemptAndItem(userId, attemptId);
  if (!x) return refuse(404, "attempt");
  const { a, item } = x;
  const family = item.family as ItemFamily;
  const match = parseJson<TermMatch | SetGrade | null>(a.codeResult, null);
  const offered = a.status === "graded" && (a.grader === "code" || a.grader === "micro") && a.mode === "practice" && a.verdict !== "correct" && overrideAllowed(match, family, a.gaveUp, { answer: a.answerText, secret: secretOf(item), cue: item.text }).allowed;
  if (!offered) return a.grader === "override" ? tapResult(userId, a.id, false, now, [], a.rundeId) : refuse(409, "override");
  const previous = await attemptSignal(userId, a.id);
  const cas = await prisma.conceptAttempt.updateMany({
    where: { id: a.id, userId, version: a.version, grader: a.grader },
    data: { grader: "override", climbContext: "override", verdict: "correct", confidentError: "no", version: { increment: 1 } },
  });
  if (!cas.count) return refuse(409, "override");
  const next = await attemptSignal(userId, a.id);
  if (previous && next) await reviseAttemptSignal(next, previous);
  if (a.confidentError === "confirmed") await withdrawConfidentError(userId, a, item);
  if (a.rundeId) await applyRundeMove(userId, a.rundeId, item.id, { kind: "done", line: null }, now);
  await prisma.conceptItemFlag.create({ data: { userId, itemId: item.id, attemptId: a.id, kind: "meant_that", answer: a.answerText } });
  const keyed = family === "reverse_cue";
  if (keyed) {
    const check: NewTask = { key: equivalenceKey(a.id), role: "item_check", priorityClass: 0, input: { mode: "candidates", itemIds: [item.id], purpose: "equivalence", attemptId: a.id } };
    await enqueueGrade(userId, item, a.rundeId, [check], now, `override:${a.id}`);
  }
  return tapResult(userId, a.id, keyed, now, [], a.rundeId);
}

/**
 * „Nicht bewertet — erneut bewerten“ (O4, D20): an `ungraded` answer goes back to `pending` with
 * its n-th regrade task (`gr:<attemptId>:g<n>`, `concept-team-dag.ts › regradeTask`) — into the
 * Runde's grade run, or a run of its own (`regrade:<attemptId>:<n>`) when that one was stopped or
 * failed. A chain is graded as one: a tap on any of its steps regrades it through its last step
 * answered, all steps in the one call. A sealed mock answer refuses like a graded one (SEC12-01). A re-tap on an answer
 * a failed tap left `pending` with no open task enqueues it (`concept-attempt-finish.ts › gradeOrphaned`).
 */
export async function regradeAttempt(userId: string, attemptId: string, now: Date = new Date()): Promise<Tap> {
  const x = await attemptAndItem(userId, attemptId);
  if (!x) return refuse(404, "attempt");
  const { item } = x;
  const family = item.family as ItemFamily;
  const steps = family === "chain" && x.a.rundeId
    ? await prisma.conceptAttempt.findMany({ where: { userId, rundeId: x.a.rundeId, itemId: item.id, stepId: { not: null }, status: { not: "void" } }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }] })
    : [];
  const a = steps[steps.length - 1] ?? x.a;
  if (await sealedAnswer(userId, a)) return refuse(409, "regrade");
  // n before the orphan check: a double tap racing the first tap's enqueue then names the same task (one per run key)
  const n = 1 + (await prisma.conceptTask.count({ where: { userId, key: { startsWith: `gr:${a.id}:g` } } }));
  const orphan = await gradeOrphaned(userId, a);
  if (a.status !== "ungraded" && !orphan) return a.status === "pending" ? tapResult(userId, attemptId, false, now, [], a.rundeId) : refuse(409, "regrade");
  const ids = [...new Set([a.id, ...steps.map((s) => s.id)])];
  const flipped = orphan ? null : await prisma.conceptAttempt.updateMany({ where: { userId, id: { in: ids }, status: "ungraded" }, data: { status: "pending" } });
  if (flipped && !flipped.count) return tapResult(userId, attemptId, false, now, [], a.rundeId);
  await enqueueGrade(userId, item, a.rundeId, [await gradeTaskFor(userId, a, item, gradeSpecOf(item), n)], now, `regrade:${a.id}:${n}`);
  return tapResult(userId, attemptId, true, now, [], a.rundeId);
}

/** Einspruch (book §5.3.7): a graded LLM grade, one per attempt, within 14 days, ≤ 1,000 chars
 *  wrapped as data by the composer; the appeal run (`appeal:<attemptId>`, class 0) — again for a tap whose
 *  run never got its task (`concept-attempt-finish.ts › appealOrphaned`). */
export async function requestAppeal(userId: string, attemptId: string, text: string, now: Date = new Date()): Promise<Tap> {
  const x = await attemptAndItem(userId, attemptId);
  if (!x) return refuse(404, "attempt");
  const { a, item } = x;
  const argument = (text ?? "").trim();
  if (!argument || argument.length > APPEAL_MAX_CHARS) return refuse(400, "appeal");
  const allowed = appealAllowed({
    family: item.family as ItemFamily, gradedBy: a.grader as "code" | "micro" | "deep" | "override", status: a.status as "pending" | "graded" | "ungraded" | "void",
    appeal: a.appeal, gradedDay: a.gradedAt ? studyDayNumber(a.gradedAt) : null, today: studyDayNumber(now),
  });
  const orphan = !allowed && (await appealOrphaned(userId, a));
  if (!allowed && !orphan) return refuse(409, "appeal");
  const cas = orphan ? null : await prisma.conceptAttempt.updateMany({ where: { id: a.id, userId, appeal: "none" }, data: { appeal: "pending", appealText: argument, version: { increment: 1 } } });
  if (cas && !cas.count) return refuse(409, "appeal");
  await ensureRun({ userId, kind: "appeal", periodKey: `appeal:${a.id}`, subjectMain: item.subjectMain, language: await languageOf(userId) }, appealStart(a.id), now);
  return tapResult(userId, a.id, true, now, [], a.rundeId);
}

export interface ReportResult { ok: true; voided: true; queue: string[] | null; enqueued: boolean }
/**
 * „Frage melden“ / „Folie sagt etwas anderes“ (book §5.3.8, `concept-session.ts › reportPlan`): the
 * item is `reported` (never served again; its report count goes up), his answers to it in the Runde
 * are void, it leaves the Runde's queue („Melden & überspringen“ before answering) and every other open study Runde's
 * (`concept-runde-queue.ts › dropFromOpenRunden`: yesterday's, not yet abandoned, would serve it again), a flag row keeps
 * his reason, note and the re-check's task ids; the item re-check and, for a wrong key, off-lecture
 * material or a differing slide, a pro recheck of its facts run as a `reverify` run; a differing
 * slide suspends the facts and their other items at once, out of his open Runden too (`suspendDisputed`).
 * „Danke — die Frage zählt nicht und wird geprüft.“
 */
export async function reportItem(userId: string, itemId: string, input: { reason: ReportReason; note?: string | null; attemptId?: string | null }, now: Date = new Date()): Promise<ReportResult | Refused> {
  const item = await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: ITEM_SELECT });
  const secret = item ? secretOf(item) : null;
  if (!item) return refuse(404, "item");
  const plan = reportPlan(input.reason);
  const from = input.attemptId ? await prisma.conceptAttempt.findFirst({ where: { id: input.attemptId, userId, itemId }, select: { rundeId: true, answerText: true } }) : null;
  const runde = from?.rundeId ? await findRunde(userId, from.rundeId)
    : await prisma.conceptRunde.findFirst({ where: { userId, status: "open", studyDay: studyDayNumber(now), queue: { contains: itemId } }, orderBy: { startedAt: "desc" } });
  await prisma.conceptItem.updateMany({ where: { id: itemId, userId }, data: { status: plan.itemStatus, reportCount: { increment: 1 }, version: { increment: 1 } } });
  if (runde) {
    for (const a of await prisma.conceptAttempt.findMany({ where: { userId, rundeId: runde.id, itemId }, select: { id: true, status: true, signalSentAt: true, gradeTaskId: true } })) await voidAttempt(userId, a, now);
    await applyRundeMove(userId, runde.id, itemId, { kind: "none" }, now);
  }
  await dropFromOpenRunden(userId, [itemId], now);   // and out of any other open study Runde still queueing it (bug sweep #34)
  const t = targetsOf(item.targets);
  const facts = [...new Set([...t.facts, ...(secret ? keyFactIds(secret, item) : [])])];
  if (plan.suspendFacts && facts.length) await suspendDisputed(userId, itemId, facts, now);
  const tasks = reverifyStart({ itemId, factIds: plan.factRecheckClass !== null ? facts : [], reason: input.reason, priorityClass: plan.factRecheckClass ?? plan.itemRecheckClass });
  const { run } = await ensureRun({ userId, kind: "reverify", periodKey: `reverify:${itemId}`, subjectMain: item.subjectMain, language: await languageOf(userId) }, tasks, now);
  const taskIds = (await prisma.conceptTask.findMany({ where: { runId: run.id, key: { in: tasks.map((x) => x.key) } }, select: { id: true } })).map((x) => x.id);
  await prisma.conceptItemFlag.create({
    data: {
      userId, itemId, attemptId: input.attemptId ?? null, kind: plan.flagKind, reason: input.reason, note: (input.note ?? "").trim().slice(0, 500),
      answer: from?.answerText ?? null, taskIds: JSON.stringify(taskIds),
    },
  });
  const fresh = runde ? await findRunde(userId, runde.id) : null;
  return { ok: true, voided: true, queue: fresh ? await seenQueue(userId, fresh) : null, enqueued: true };
}

/**
 * He opened a graded result (book §5.3.8, K-U2): `seen`, and its RETRY — live, of today — goes into
 * the answer's own Runde while open, else his newest open one (`openStudyRunde`), `requeueGap`
 * items after its head („Nachfassen kommt gleich in dieser Runde“), else it leads his next Runde.
 */
export async function markSeen(userId: string, attemptId: string, now: Date = new Date()): Promise<Tap> {
  const a = await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId }, select: { id: true, seen: true, rundeId: true } });
  if (!a) return refuse(404, "attempt");
  if (!a.seen) await prisma.conceptAttempt.updateMany({ where: { id: a.id, userId }, data: { seen: true } });
  const today = studyDayNumber(now);
  const retry = await prisma.conceptItem.findFirst({ where: { userId, dedupeKey: `retry:${attemptId}`, status: "live" }, select: { id: true, expiresDay: true } });
  const open = await openStudyRunde(userId, a.rundeId, today);
  if (!retry || (retry.expiresDay !== null && retry.expiresDay < today) || !open) return tapResult(userId, a.id, false, now, [], open?.id);
  const [answered, held] = await Promise.all([
    prisma.conceptAttempt.count({ where: { userId, itemId: retry.id, status: { not: "void" } } }),
    prisma.conceptRunde.count({ where: { userId, status: "open", items: { contains: retry.id } } }),
  ]);
  const place = retryPlacement({ seen: true, rundeOpen: true, attemptCount: await prisma.conceptAttempt.count({ where: { userId, rundeId: open.id } }) });
  const added = !answered && !held && place.where === "this_runde" && (await appendToRunde(userId, open.id, retry.id, "retry", place.gap, now));
  return tapResult(userId, a.id, false, now, added ? [retry.id] : [], open.id);
}

// §3 grades landing, views, minutes

/** What a landing did: signalled, the queue as he then sees it (or null), and the Runde it drained — at the grade's time. */
export interface Landed { signalled: boolean; queue: string[] | null; drained: { rundeId: string; at: Date } | null }

/** [backend sweep C3] A quick landing's Runde left with nothing to serve or wait for: open, his study, its queue empty and no
 *  quick answer still graded (whose miss would re-slot its item: the summary's „Wird noch bewertet …“, `runde-state.ts ›
 *  summaryWaits`); a deep answer keeps grading after the end, as on his end. One count, only once the queue is empty. */
async function drainedRunde(userId: string, runde: ConceptRunde | null, at: Date): Promise<Landed["drained"]> {
  if (runde?.status !== "open" || runde.mode !== "study" || queueOf(runde).length) return null;
  const waiting = await prisma.conceptAttempt.count({ where: { userId, rundeId: runde.id, status: "pending", stepId: null, item: { family: { in: [...REQUEUE_FAMILIES, "retry"] } } } });
  return waiting ? null : { rundeId: runde.id, at };
}

/**
 * A grader's reducer (P9) stored a grade on the attempt: the confident-error gate, the signal
 * (once; a deep grade's depth waits while its audit is `pending`, D18), and — in an open Runde — the
 * landed verdict re-slots the item (`concept-session.ts › verdictLanded`: a quick miss comes back
 * in this Runde, O13). Idempotent: a grade that already landed
 * (a reducer re-run) neither signals nor moves the Runde again. The queue as he then sees it, or null; `drained` names the
 * Runde a quick landing — or its re-run — left with nothing to serve or wait for (`drainedRunde`), which the reducer closes
 * (`src/lib/team/team-grade-reducers.ts`: this file cannot reach `concept-runde-store.ts`, which imports it).
 */
export async function landGrade(userId: string, attemptId: string): Promise<Landed> {
  const x = await attemptAndItem(userId, attemptId);
  const secret = x ? secretOf(x.item) : null;
  if (!x || !secret || x.a.status !== "graded" || x.a.mode !== "practice") return { signalled: false, queue: null, drained: null };
  const { a, item } = x;
  const at = a.gradedAt ?? new Date();
  const quick = REQUEUE_FAMILIES.has(item.family as ItemFamily) || item.family === "retry";
  const signalled = !a.signalSentAt && (await settleGraded(userId, a, item, secret));
  const runde = quick && a.rundeId ? await findRunde(userId, a.rundeId) : null;
  if (!signalled) return { signalled, queue: null, drained: await drainedRunde(userId, runde, at) };   // a re-run: no move again
  const entry = runde ? entriesOf(runde).find((e) => e.itemId === item.id) : undefined;
  if (!runde || !entry || runde.status !== "open") return { signalled, queue: null, drained: null };
  const outcome = a.verdict === "correct" ? "correct" : a.verdict === "partial" ? "partial" : "wrong";
  const next = await applyRundeMove(userId, runde.id, item.id, await moveFor(userId, runde, a, item, entry, outcome), at, true);
  return { signalled, queue: next ? await seenQueue(userId, next) : null, drained: await drainedRunde(userId, next, at) };
}

/**
 * GET /api/concepts/attempts?ids= (≤ 40) and the day view's results: his attempts as he reads them,
 * in the order asked, foreign and unknown ids left out (`concept-attempt-views.ts ›
 * readAttemptViews`).
 */
export function attemptViews(userId: string, ids: readonly string[], now: Date = new Date()): Promise<AttemptView[]> {
  return readAttemptViews(userId, ids, now);
}

/** Minutes he spent answering today (Σ answerMs of the study day's attempts; every state counts,
 *  the time was spent) — the planner's minutes done and `endRunde`'s budget check. [owner, 2026-11-30] `projects`
 *  (`concept-project-scope.ts › modulesApart`, by module key): the answers of those modules are left out — a
 *  project's or a running sprint's minutes are its own, never his day's; without one the same single sum as before. */
export async function minutesDoneToday(userId: string, now: Date = new Date(), projects: ReadonlyMap<string, unknown> = new Map()): Promise<number> {
  const where = { userId, studyDay: studyDayNumber(now) };
  let ms: number;
  if (!projects.size) ms = (await prisma.conceptAttempt.aggregate({ where, _sum: { answerMs: true } }))._sum.answerMs ?? 0;
  else {
    const rows = await prisma.conceptAttempt.findMany({ where, select: { answerMs: true, item: { select: { semester: true, subjectMain: true } } } });
    ms = rows.filter((a) => !projects.has(`${a.item.semester}|${a.item.subjectMain}`)).reduce((s, a) => s + (a.answerMs ?? 0), 0);
  }
  return Math.round((ms / 60_000) * 10) / 10;
}

/** The measured median minutes per form (`concept-calibration.ts › measuredFormMedians`: the last
 *  `planner.measuredWindow` per form) over his recent first-serve practice answers with a time. */
export async function formMedians(userId: string, window = 1_000): Promise<ReturnType<typeof measuredFormMedians>> {
  const rows = await prisma.conceptAttempt.findMany({
    where: { userId, mode: "practice", requeueIndex: 0, answerMs: { gt: 0 }, formKey: { not: "" } }, orderBy: { submittedAt: "desc" }, take: window,
    select: { formKey: true, answerMs: true, submittedAt: true, mode: true, requeueIndex: true },
  });
  return measuredFormMedians(rows.map((r) => ({ formKey: r.formKey, answerMs: r.answerMs, at: r.submittedAt.getTime(), mode: "practice" as const, requeueIndex: r.requeueIndex })));
}
