// The graders' code halves (book §4.4, §4.5, §5.3.7, D18–D20, D47, D63): micro and deep grades from the model's VERDICT
// ([owner, 2026-10-23]) and code-checked marks, the audit's resolution, the appeal's acceptance. Suite: teamgrading.
// SECTIONS (grep "^// §"):
//   §1 Shared · §2 Micro grades · §3 Deep grades · §4 Audits · §5 Appeals · §6 The modules
import { prisma } from "@/lib/db";
import { refundCredits } from "@/lib/billing/metering";
import { GRADE_REFUND_ACTION } from "@/lib/concepts/concept-sweeps";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { depthTargetFor, type Depth, type DepthForm, type ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ElementMark, ItemElement, TermMatch } from "@/lib/concepts/concept-item-types";
import type { CardKind } from "@/lib/concepts/concept-facts";
import { isRemedial } from "@/lib/concepts/concept-depth";
import { checkModelText } from "@/lib/concepts/concept-item-checks";
import { normalizeDe, tokensOf } from "@/lib/concepts/concept-normalize";
import type { SetGrade, StatementMatch } from "@/lib/concepts/concept-keyed-grade";
import { FEEDBACK_LABELS, modelLineKeeper } from "@/lib/concepts/concept-feedback-card";
import {
  acceptAppeal, chainElementId, combineChain, decideDeep, decideMicro, needsAudit, resolveAudit,
  type AppealReply, type DeepGradeOutcome, type RetryDraft, type StoredGrade,
} from "@/lib/concepts/concept-verdicts";
import { auditKey, auditTask, equivalenceKey, narrowKey } from "@/lib/concepts/concept-team-dag";
import { cancelWaitingTasks, parseJson, readKeyMap } from "@/lib/concepts/concept-team-queue";
import { attemptAndItem, attemptSignal, setConfidentError, withdrawConfidentError } from "@/lib/concepts/concept-attempt-grade";
import { landGrade } from "@/lib/concepts/concept-attempts";
import { closeRunde } from "@/lib/concepts/concept-runde-store";
import { migrateTwinQuestion } from "@/lib/concepts/concept-adopt";
import { reviseAttemptSignal } from "@/lib/concepts/concept-memory-replay";
import { createRetryItem, setItemStatus } from "@/lib/concepts/concept-items-store";
import { pageWord } from "@/lib/quiz/team-items-reads";
import { appealContext, appealPages, deepContext, type DeepContext, type DeepStep } from "@/lib/grading/team-grade-io";
import { memberElementId, microEntry } from "@/lib/grading/team-grade-micro";
import type { DeepAssessment, DeepReply, MicroReply } from "@/lib/grading/team-grade-parse";
import {
  DB_GRADE_READS, marksBack, type AppealTaskInput, type DeepTaskInput, type GradeAttempt, type GradeReads, type MicroTaskInput,
} from "@/lib/grading/team-grade-reads";
import { appealPatchTasks } from "@/lib/team/team-resolve";
import { parsePatchLine, stagePatches } from "@/lib/team/team-resolve-appeal";

/**
 * Code checks first, the model's marks and VERDICT second; [owner, 2026-10-23] the VERDICT is the grade (book §4.9, §5.3.7):
 *   grader_micro  each coalesced answer takes its own GRADE block by the keyMap; `decideMicro`
 *                 (quotes verified, the VERDICT, else the marks: correct / partial / wrong); a list's
 *                 code result rewritten from the AI's member marks (`listResult`); a correct term
 *                 code had not matched spawns the equivalence check (`chk:eq:<attemptId>`); the
 *                 NOTE is kept only through `checkModelText` (K-R4). The grade lands through
 *                 `concept-attempts.ts › landGrade` (signal once, confident-error gate, the Runde's requeue; the
 *                 Runde he left closed when nothing is left in it, `landAndClose`).
 *   grader_deep   one answer, or a chain's steps in one call (D19): `decideDeep` per step,
 *                 `combineChain`; PROBLEM → void and the item retired (the planner authors a
 *                 replacement on the unit's next need); a missing step → the one targeted retry
 *                 `:r1` (named by this reducer too, so a reduce-only pass never strands the
 *                 answers); MASTERY „-“ or a step still missing after the `:r1` → `ungraded` with
 *                 the calls' credits back (O4); else graded — the audit draw (`needsAudit`: the
 *                 depth update waits while it is pending, D18), the RETRY item, the signal.
 *   grader_audit  the same decision on shuffled elements → `resolveAudit`: confirmed (the deferred
 *                 depth update applies, ≥ 90 counts twice), disputed (the answer stays graded with
 *                 its Einspruch but counts for neither memory nor depth, K-D7), a sure fail's
 *                 confident error confirmed or refuted; failed, either side without a VERDICT, or
 *                 absent after 24 h (`settleStaleAudits`) → a plain single pass.
 *   appeal        `acceptAppeal`: the appeal's VERDICT (raise / keep / lower), `reviseAttemptSignal`, the
 *                 note checked against the card and the pages (else code's line), CARD_WRONG
 *                 patches staged by code (`team-resolve-appeal.ts › stagePatches`) → `verify:patch`
 *                 → `resolve`.
 * A quote credits only from his answer — the model's TRANSCRIPT counts only when the answer
 * carried sketches (K-R4).
 * Confidence never reaches a grader; only the audit draw reads it. Every write is a compare-and-set
 * (on the attempt's status, audit or appeal state), row by row, never a `$transaction`.
 */

// §1 Shared

type Lang = "german" | "english";
const done = (warnings: string[], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome => ({ status: "done", followUps, warnings, commits });
const degraded = (warnings: string[]): ReduceOutcome => ({ status: "degraded", followUps: [], warnings });
const langOf = (ctx: ReduceContext): Lang => (ctx.language === "english" ? "english" : "german");
const DEEPISH: ReadonlySet<string> = new Set(["deep", "chain", "integration"]);
/** Audits wait at most this long; then the primary grade counts as a plain single pass (D18). */
export const AUDIT_MAX_WAIT_MS = 24 * 60 * 60_000;
/** Longest NEXT_FOCUS kept for the next author (never shown to him). */
const NEXT_FOCUS_MAX = 300;

/**
 * The frame words a model line may use beside its basis (K-R4): a micro NOTE names what was
 * missing or confused in the elements' words (prompt rule 7: „fehlt“, „statt“, „nennst“,
 * „verwechselt mit“); an appeal NOTE also says what was checked and where the grade goes.
 */
export const NOTE_FRAME: Record<Lang, readonly string[]> = {
  german: ["fehlt", "fehlen", "fehlte", "gefehlt", "statt", "anstatt", "anstelle", "nennst", "nennt", "genannt", "schreibst", "beschreibst", "verwechselt", "verwechselst",
    "verwechslung", "du", "dir", "dich", "dein", "deine", "deiner", "deinem", "deinen", "antwort", "richtig", "falsch", "noch", "aber"],
  english: ["missing", "missed", "miss", "misses", "instead", "you", "your", "name", "names", "named", "write", "wrote", "confused", "confuse", "confusion", "answer",
    "correct", "wrong", "still", "but"],
};
const APPEAL_FRAME: Record<Lang, readonly string[]> = {
  german: [...NOTE_FRAME.german, "einspruch", "bewertung", "geprüft", "geprueft", "verglichen", "folie", "folien", "seite", "karte", "steigt", "bleibt", "sinkt", "zeigt",
    "steht", "trägt", "traegt", "belegt", "deshalb", "daher", "weil", "also", "ich", "habe", "hast", "punkt", "teil"],
  english: [...NOTE_FRAME.english, "appeal", "grade", "grading", "checked", "compared", "slide", "slides", "page", "card", "rises", "stays", "drops", "shows", "states",
    "carries", "supports", "therefore", "because", "so", "i", "have", "point", "part"],
};

/** The calls' credits back when they graded nothing (a CAS zeroes the row first, so each pays out
 *  once). The queue's `refundTaskCredits` covers only tasks that end failed, cancelled or skipped;
 *  these end `done` — the reply came, it graded nothing. */
async function refundTasks(userId: string, taskIds: readonly string[]): Promise<number> {
  let refunded = 0;
  for (const id of taskIds) {
    const row = await prisma.conceptTask.findFirst({ where: { id, userId }, select: { credits: true } });
    if (!row?.credits || row.credits <= 0) continue;
    const took = await prisma.conceptTask.updateMany({ where: { id, credits: row.credits }, data: { credits: 0 } });
    if (!took.count) continue;
    await refundCredits(userId, GRADE_REFUND_ACTION, row.credits);
    refunded += row.credits;
  }
  return refunded;
}
/** A task and, for its `:r1`, the task it retries: both calls graded nothing when the `:r1` ends
 *  ungraded (book §4.5), so both refund. */
async function withParentIds(task: Pick<TaskRecord, "id" | "key" | "runId">): Promise<string[]> {
  if (!task.key.endsWith(":r1")) return [task.id];
  const parent = await prisma.conceptTask.findFirst({ where: { runId: task.runId, key: task.key.slice(0, -3) }, select: { id: true } });
  return parent ? [task.id, parent.id] : [task.id];
}
/** The one targeted retry of a grade whose reply missed some steps (book §4.5): `<key>:r1` asking
 *  only them, as the executor's `narrow` names it; null for an `:r1` (never an `:r2`). */
function narrowRetry<I extends object>(task: Pick<TaskRecord<I>, "key" | "role" | "priorityClass" | "priority" | "input">, missing: readonly string[]): NewTask | null {
  const key = narrowKey(task.key);
  return key ? { key, role: task.role, priorityClass: task.priorityClass, priority: task.priority, input: { ...task.input, onlyKeys: [...missing] } } : null;
}
/** Did this answer carry sketches (still stored, or read into a TRANSCRIPT at its first grading)?
 *  Only then may a quote stand in the model's TRANSCRIPT (K-R4: credit only his own words). */
const hadSketches = (a: GradeAttempt | null | undefined) => !!a && (a.sketches.length > 0 || !!(a.payload.grade as { transcript?: unknown } | undefined)?.transcript);
/** Pending answers → `ungraded` (O4: stored, never counted, one tap re-queues them). */
const ungrade = (userId: string, ids: readonly string[]) => prisma.conceptAttempt.updateMany({ where: { userId, id: { in: [...ids] }, status: "pending" }, data: { status: "ungraded" } });
/** The Q key the call gave this answer (the saved keyMap), else a fallback. */
const qOf = (keyMap: Readonly<Record<string, string>>, attemptId: string) => Object.keys(keyMap).find((k) => /^Q\d+$/.test(k) && keyMap[k] === attemptId) ?? null;
/** A `:r1`'s blocks joined with those its parent task saved (the parent's first). */
async function withParent<T extends { q: string }>(task: Pick<TaskRecord, "key" | "runId">, own: readonly T[], field: "assessments"): Promise<T[]> {
  if (!task.key.endsWith(":r1")) return [...own];
  const parent = await prisma.conceptTask.findFirst({ where: { runId: task.runId, key: task.key.slice(0, -3) }, select: { parsed: true } });
  const saved = parseJson<Record<string, T[]> | null>(parent?.parsed, null)?.[field] ?? [];
  return [...saved, ...own.filter((x) => !saved.some((s) => s.q === x.q))];
}
/** A model line's basis words (normalised tokens). */
const basisOf = (texts: readonly (string | null | undefined)[]) => texts.flatMap((t) => tokensOf(normalizeDe(t ?? "")));
/** The grade lands (`concept-attempts.ts › landGrade`); when it was the last a Runde he left waited for („Wird noch bewertet …“,
 *  then „Zurück“: a pause, no end), the Runde closes as his end would have, without the day plan's next Runde
 *  (`concept-runde-store.ts › closeRunde`), so the desk, TV and widget stop counting it open (backend sweep C3). */
async function landAndClose(userId: string, attemptId: string): Promise<void> {
  const { drained } = await landGrade(userId, attemptId);
  if (drained) await closeRunde(userId, drained.rundeId, drained.at, { ifDrained: true });
}

// §2 Micro grades

/** Micro types whose answer is a term, a list or numbers: a one-word quote counts (`MicroGradeInput.shortQuotes`). */
const SHORT_QUOTE_TYPES: ReadonlySet<string> = new Set(["term", "list", "calc"]);
/**
 * [owner, 2026-10-23] A list's code grade rewritten from the AI's marks (`team-grade-micro.ts › memberElementId`): a member is hit
 * when the AI marked it present (`concept-verdicts.ts › decideMicro` and a raising `› acceptAppeal` keep an unverified present mark), the
 * verdict the AI's; code's lines and intrusions stay beside as hints — `concept-items-store.ts › weakMembersOf` and the views
 * read the AI's hits; on a correct VERDICT a member the reply has no line for (`marked`) keeps code's exact hit, an absent stays a miss.
 */
function listResult(code: SetGrade | null, members: number, marks: readonly ElementMark[], verdict: "correct" | "partial" | "wrong", marked?: ReadonlySet<string>): SetGrade {
  const hits = Array.from({ length: members }, (_, i) => {
    const id = memberElementId(i);
    return marks.some((m) => m.id === id && m.mark === "present") || (verdict === "correct" && !!marked && !marked.has(id) && code?.hits?.[i] === true);
  });
  const base = code ?? { lines: [], inOrder: [], orderOk: null, intrusions: [] };
  return { ...base, verdict, hits, inOrder: hits.map((h, i) => (h ? base.inOrder[i] ?? null : null)) };
}

function microGrader(reads: GradeReads): TeamRoleReducer<MicroTaskInput, MicroReply> {
  return {
    async reduce(ctx, task, parsed) {
      if (task.reducedAt) return done([]);
      const { userId } = ctx, lang = langOf(ctx), attemptId = task.input.attemptId;
      const keyMap = await readKeyMap(task.id);
      const q = qOf(keyMap, attemptId) ?? parsed.q ?? "Q1";
      const e = await microEntry(reads, userId, { ...task.input, taskId: task.id }, q, lang);
      if (!e) {
        const [a] = await reads.attempts(userId, [attemptId]);
        if (a?.status === "graded") await landAndClose(userId, attemptId);   // a re-run: it landed, maybe not signalled yet
        return done([`${task.key}: answer ${attemptId} is no longer pending (${a?.status ?? "gone"})`]);
      }
      const single = !parsed.q && parsed.grades.length === 1;
      const g = parsed.grades.find((x) => x.q === q) ?? (single ? parsed.grades[0] : undefined);
      if (!g) {
        await ungrade(userId, [attemptId]);
        // The call's credits sit on its lead: back only when it carried this answer alone (a shared
        // call graded its other answers).
        const shared = await prisma.conceptTask.count({ where: { leadTaskId: task.leadTaskId ?? task.id, id: { not: task.id } } });
        if (!shared) await refundTasks(userId, [task.id]);
        return degraded([`${task.key}: the reply holds no block ${q} for this answer — left ungraded${shared ? "" : ", credits back"}`]);
      }
      const partners = e.partners.map((p) => ({ id: p.id, names: [p.name] }));
      const basis = basisOf([...e.elements.map((x) => x.text), ...e.partners.flatMap((p) => [p.name, p.feature]), ...[...e.facts.values()].map((f) => f.text)]);
      const keepNote = (note: string) => checkModelText(note, basis, NOTE_FRAME[lang]).ok;
      const transcript = hadSketches(e.attempt) ? g.transcript : null;
      const raw = marksBack(g.marks, e.shown);
      // a statement's tap decides a block without a VERDICT (`decideMicro`'s fallback)
      const tap = e.type === "reason" ? (e.attempt.codeResult as StatementMatch | null)?.verdict ?? null : null;
      const out = decideMicro(e.elements, {
        marks: raw, confusion: g.confusion, note: g.note, answer: e.answer, transcript, partners, keepNote, verdict: g.verdict, shortQuotes: SHORT_QUOTE_TYPES.has(e.type), tap,
      });
      const verdict = out.verdict, s = e.item.secret;
      const list = s?.family === "set_recall" ? listResult(e.attempt.codeResult as SetGrade | null, s.members.length, out.marks, verdict, new Set(raw.map((m) => m.id))) : null;
      const cas = await prisma.conceptAttempt.updateMany({
        where: { id: attemptId, userId, status: "pending" },
        data: {
          status: "graded", grader: "micro", verdict, elements: JSON.stringify(out.marks), confusedWith: out.confusedWith, feedback: out.note ?? "", ...(list ? { codeResult: JSON.stringify(list) } : {}),
          transcriptBased: out.transcriptBased, servedModel: ctx.served?.served ?? null, gradedAt: ctx.now,
          answerPayload: JSON.stringify({ ...e.attempt.payload, grade: { transcript } }), version: { increment: 1 },
        },
      });
      if (!cas.count) return done([`${task.key}: answer ${attemptId} changed while grading`]);
      // a correct key code had not matched exactly (or by a typo) is checked once for ACCEPT; code's own hit needs no call
      const followUps: NewTask[] = e.type === "term" && verdict === "correct" && (e.attempt.codeResult as TermMatch | null)?.verdict !== "correct"
        ? [{ key: equivalenceKey(attemptId), role: "item_check", priorityClass: PRIORITY_CLASS.interactive, input: { mode: "candidates", itemIds: [e.item.id], purpose: "equivalence", attemptId } }]
        : [];
      await landAndClose(userId, attemptId);
      return done([...out.warnings.map((w) => `${q}:${w}`), ...(g.note && !out.note ? [`${q}: NOTE dropped (words not in the elements)`] : [])], followUps, { graded: 1 });
    },
    // The queue leaves the answer `ungraded` and refunds the call (concept-team-queue.ts › finishTask).
    onFailed: async (_ctx, task) => degraded([`${task.key}: micro grade failed — answer ${task.input.attemptId} left ungraded`]),
  };
}

// §3 Deep grades

/** What a good answer shows, rendered by code (K-R4): core first, each fact element as its facts'
 *  texts with „(S. N)“, any other element as its checked text. */
function goodAnswer(elements: readonly ItemElement[], g: DeepContext, lang: Lang): string[] {
  const w = pageWord(lang);
  const lines = [...elements].sort((a, b) => Number(b.core) - Number(a.core)).flatMap((e) => {
    const facts = e.factIds.map((id) => g.facts.get(id)).filter((f): f is NonNullable<typeof f> => !!f);
    return facts.length ? facts.map((f) => `${f.text} (${w} ${f.page})`) : [e.text.trim()];
  });
  return [...new Set(lines.filter(Boolean))];
}

/** One step's decision: a step he never reached is graded by code as unanswered (never shown). */
function decideStep(st: DeepStep, a: DeepAssessment | undefined, g: DeepContext, lang: Lang, keepLine: (line: string) => boolean): DeepGradeOutcome {
  const facts = [...g.facts.values()].map((f) => ({ id: f.id, page: f.page, anchor: f.anchor }));
  const base = {
    answer: st.answer, question: st.question, family: g.item.family, form: (g.item.form ?? null) as DepthForm | null, ruleOut: g.ruleOut?.id ?? null,
    pages: g.pages.map((p) => ({ page: p.page, text: p.text })), facts, partners: g.partners, assign: g.assign, language: lang,
  };
  if (!a) return decideDeep([], st.elements, "fail", g.mode, { ...base, parsed: true, recall: 0, mastery: 0, verdict: "fail", coreGap: null, contradictions: [], confusedWith: null, problem: null, retry: null, transcript: null, feedback: null });
  return decideDeep(marksBack(a.marks, st.shown), st.elements, a.op ?? "fail", g.mode, {
    ...base, parsed: true, recall: a.recall, mastery: a.mastery, verdict: a.verdict, coreGap: a.coreGap, contradictions: a.contradictions, confusedWith: a.confusedWith, problem: a.problem,
    retry: a.retry, transcript: hadSketches(st.attempt) ? a.transcript : null, feedback: { text: a.feedback, goodAnswer: goodAnswer(st.elements, g, lang), keepLine },
  });
}

/** A chain's card: its mastery, then each step's checked card under „Schritt k“ (its mastery line kept). */
function chainFeedback(steps: readonly { outcome: DeepGradeOutcome }[], mastery: number, lang: Lang): string {
  const step = lang === "english" ? "Step" : "Schritt";
  const cards = steps.map((s, i) => (s.outcome.status === "graded" && s.outcome.feedback ? `${step} ${i + 1}:\n${s.outcome.feedback}` : null)).filter(Boolean);
  return [`- ${FEEDBACK_LABELS.mastery[lang === "english" ? 1 : 0]}: ${mastery} %`, ...cards].join("\n\n");
}

interface DeepDecision { outcome: DeepGradeOutcome; byStep: { st: DeepStep; a: DeepAssessment | undefined; outcome: DeepGradeOutcome }[]; missing: string[] }
/** The grade of a deep context from its assessments: per step, then the chain. */
function decideAll(g: DeepContext, assessments: readonly DeepAssessment[], lang: Lang): DeepDecision {
  const byQ = new Map(assessments.map((a) => [a.q, a]));
  const keepLine = modelLineKeeper([...[...g.facts.values()].map((f) => f.text), ...g.pages.map((p) => p.text)]);
  const byStep = g.steps.map((st) => { const a = st.q ? byQ.get(st.q) : undefined; return { st, a, outcome: decideStep(st, a, g, lang, keepLine) }; });
  const missing = g.steps.filter((st) => st.q && !byQ.has(st.q)).map((st) => st.q as string);
  const chain = g.item.family === "chain";
  const outcome = chain ? combineChain(byStep.map((s) => ({ stepId: s.st.stepId ?? "", outcome: s.outcome })), lang) : byStep[0]?.outcome ?? { status: "ungraded", reason: "unparseable" };
  if (chain && outcome.status === "graded") outcome.feedback = chainFeedback(byStep, outcome.verdict.masteryShown, lang);
  return { outcome, byStep, missing };
}

/** [owner, 2026-10-23] A step the model reached gave no readable VERDICT: code's fallback rule decided it (`decideDeep`). */
const noVerdict = (d: DeepDecision) => d.byStep.some((s) => s.a && s.a.verdict === null);
/** Every answer a deep task stands for (a chain: each answered step; its last is `main`). */
const answersOf = (g: DeepContext) => [...new Set([...g.steps.flatMap((s) => (s.attempt ? [s.attempt.id] : [])), g.main.id])];
/** The audit's input: the answer, and a chain's step answers (its parse expects one ASSESSMENT each). */
const auditInput = (g: DeepContext): Record<string, unknown> => (g.item.family === "chain" ? { attemptId: g.main.id, chain: answersOf(g) } : { attemptId: g.main.id });

/** The retry item's elements: the missed ones (a chain's step-qualified, as `combineChain` names them). */
function retryElements(g: DeepContext, retry: RetryDraft): ItemElement[] {
  const all = g.item.family === "chain" ? g.steps.flatMap((st) => st.elements.map((e) => ({ ...e, id: chainElementId(st.stepId ?? "", e.id) }))) : g.steps[0]?.elements ?? [];
  return all.filter((e) => retry.elementIds.includes(e.id));
}

/** The concept's depth dial as the audit draw reads it (D18). */
async function auditInputOf(userId: string, g: DeepContext, pass: boolean, masteryShown: number, extra: { transcriptBased: boolean; borderline: boolean }) {
  const c = g.item.conceptId ? await prisma.concept.findFirst({ where: { id: g.item.conceptId, userId }, select: { kern: true, cardKind: true, depthFull: true, depth: true, depthPasses: true } }) : null;
  const depth = g.item.family === "integration" || !g.item.depth ? null : (Math.max(1, Math.min(4, g.item.depth)) as Depth);
  const target = c?.kern && c.cardKind ? depthTargetFor(c.cardKind as CardKind, c.depthFull, CONCEPT_POLICY.depth) : null;
  const countsForClimb = !!c?.kern && depth !== null && g.main.climbContext === "spaced" && depth === c.depth && !isRemedial((g.item.form ?? "explain") as DepthForm, null, depth, CONCEPT_POLICY.depth);
  return {
    attemptId: g.main.id, pass, masteryShown, confidence: (["guess", "unsure", "sure"] as const).find((x) => x === g.main.confidence) ?? null,
    mode: g.main.mode === "mock" ? "mock" as const : "practice" as const, holdout: g.item.holdout, ...extra, countsForClimb, depth, target, passesSoFar: c?.depthPasses ?? 0,
  };
}

function deepGrader(reads: GradeReads): TeamRoleReducer<DeepTaskInput, DeepReply> {
  return {
    async reduce(ctx, task, parsed) {
      if (task.reducedAt) return done([]);
      const { userId } = ctx, lang = langOf(ctx);
      const g = await deepContext(reads, userId, task.input);
      if (!g) return done([`${task.key}: answer or item gone`]);
      if (g.main.status !== "pending") {
        // A re-run after this grade was written: land it again (idempotent) and keep its audit queued.
        const again = g.main.status === "graded" && g.main.audit === "pending" ? [{ ...auditTask(g.main.id, task.priority), input: auditInput(g) }] : [];
        if (g.main.status === "graded") { await landAndClose(userId, g.main.id); await migrateTwinQuestion(userId, g.main.id); }
        return done([`${task.key}: answer ${g.main.id} is no longer pending (${g.main.status})`], again);
      }
      const ids = answersOf(g);
      const d = decideAll(g, await withParent(task, parsed.assessments, "assessments"), lang);
      if (d.missing.length) {
        // The missing steps are asked once more (`<key>:r1`); the executor enqueues it on a live
        // call, and this reducer names it too, so a reduce-only pass (a slice that died after the
        // reply was saved, a reduce that threw) never strands the answers `pending` — P2002 keeps
        // it one task. Only that retry's answer decides, never a grade on part of a chain.
        const retry = narrowRetry(task, d.missing);
        if (retry) return done([`${task.key}: ${d.missing.join(", ")} missing — waiting for the targeted retry`], [retry]);
        await ungrade(userId, ids);
        await refundTasks(userId, await withParentIds(task));
        return degraded([`${task.key}: ${d.missing.join(", ")} still missing — answer left ungraded, credits back`]);
      }
      const o = d.outcome;
      if (o.status === "ungraded") {
        await ungrade(userId, ids);
        await refundTasks(userId, await withParentIds(task));
        return degraded([`${task.key}: ${o.reason} — answer left ungraded, credits back`]);
      }
      if (o.status === "void") {
        await prisma.conceptAttempt.updateMany({ where: { userId, id: { in: ids }, status: "pending" }, data: { status: "void", problem: true, problemNote: o.note.slice(0, 500), gradedAt: ctx.now, servedModel: ctx.served?.served ?? null } });
        await setItemStatus(userId, g.item.id, "retired", { reason: `grader_problem: ${o.note}`.slice(0, 500) });
        return done([`${task.key}: PROBLEM — the item is retired, the answer does not count`], [], { voided: ids.length });
      }
      const a = d.byStep.find((s) => s.outcome.status === "graded" && !s.outcome.pass)?.a ?? d.byStep.find((s) => s.a)?.a;
      const audit = needsAudit(await auditInputOf(userId, g, o.pass, o.verdict.masteryShown, { transcriptBased: o.transcriptBased, borderline: o.borderline }));
      const points = g.rubric?.length ? d.byStep.reduce((s, x) => s + (x.a?.points ?? 0), 0) : null;
      const transcript = d.byStep.map((s) => (hadSketches(s.st.attempt) ? s.a?.transcript : null)).filter(Boolean).join("\n") || null;
      const record = { modelOp: o.modelOp, modelMastery: g.item.family === "chain" ? o.verdict.masteryShown : a?.mastery ?? null, transcript, ...(noVerdict(d) ? { verdictMissing: true } : {}) };
      let graded = 0;
      for (const at of g.attempts.length ? g.attempts : [g.main]) {
        const cas = await prisma.conceptAttempt.updateMany({
          where: { id: at.id, userId, status: "pending" },
          data: {
            status: "graded", grader: "deep", verdict: o.pass ? "pass" : "fail", recall: o.verdict.recall, op: o.verdict.op, mastery: o.verdict.masteryShown,
            elements: JSON.stringify(o.marks), coreGap: !!o.verdict.coreGap, coreGapQuote: o.verdict.coreGap?.quote ?? null, coreGapNote: o.verdict.coreGap?.note ?? null,
            confusedWith: o.verdict.confusedWith, contradicts: JSON.stringify(o.contradictions), problem: false, nextFocus: a?.nextFocus?.slice(0, NEXT_FOCUS_MAX) ?? null,
            retryPrompt: o.verdict.retryText, feedback: o.feedback ?? "", points, errorRoute: o.verdict.errorRoute, transcriptBased: o.transcriptBased,
            servedModel: ctx.served?.served ?? null, gradedAt: ctx.now, audit: audit.audit ? "pending" : "none",
            answerPayload: JSON.stringify({ ...at.payload, grade: record }), version: { increment: 1 },
          },
        });
        graded += cas.count;
      }
      if (!graded) return done([`${task.key}: answer changed while grading`]);
      // A parent no longer `live` left that state after it was served (a re-check dropped its fact, a slide report suspended it):
      // nothing would mark a RETRY made now stale, and he would be asked and graded on that fact again in the same sitting.
      if (o.retry && g.main.mode === "practice" && g.item.status === "live") await createRetryItem(userId, g.main.id, { text: o.retry.text, elements: retryElements(g, o.retry), author: "grader_deep" }, ctx.now);
      await landAndClose(userId, g.main.id);
      await migrateTwinQuestion(userId, g.main.id);
      const followUps: NewTask[] = audit.audit ? [{ ...auditTask(g.main.id, task.priority), input: auditInput(g) }] : [];
      const warnings = [...o.warnings, ...(o.recallDisagrees ? ["RECALL: the model's differs from code's (code wins)"] : []), `audit: ${audit.audit ? "drawn" : "not drawn"} (${audit.rule} ${audit.rate})`];
      return done(warnings, followUps, { graded, retry: o.retry ? 1 : 0 });
    },
    // The queue leaves the answers `ungraded` and refunds the failed call (concept-team-queue.ts ›
    // finishTask); a failed `:r1` refunds the grade call it retried too (it graded nothing either).
    onFailed: async (ctx, task) => {
      const parent = (await withParentIds(task)).slice(1);
      if (parent.length) await refundTasks(ctx.userId, parent);
      return degraded([`${task.key}: deep grade failed — answer ${task.input.attemptId} left ungraded`]);
    },
  };
}

// §4 Audits

/**
 * The audit's end on the primary answer and a chain's other steps (CAS on `audit = pending`;
 * `mainId` = the answer that signalled, a chain's last step): the state (confirmed / disputed /
 * none), the signal revised — so the deferred depth update applies (confirmed, or none: a plain
 * pass) or the attempt leaves memory and depth (disputed: the signal's `audit` voids it there, the
 * row stays `graded` with its Einspruch, book §5.3.7, and its error route goes, rule 9) —, and a
 * sure fail's confident error confirmed or refuted (none: dropped, never charged without its
 * second grading).
 */
async function finishAudit(userId: string, ids: readonly string[], mainId: string, res: ReturnType<typeof resolveAudit>, result: unknown, taskId: string | null): Promise<boolean> {
  const before = await prisma.conceptAttempt.findFirst({ where: { id: mainId, userId }, select: { signalSentAt: true, confidentError: true } });
  const previous = before?.signalSentAt ? await attemptSignal(userId, mainId) : null;
  const cas = await prisma.conceptAttempt.updateMany({
    where: { userId, id: { in: [...ids] }, audit: "pending" },
    data: { audit: res.audit, ...(res.audit === "disputed" ? { errorRoute: null } : {}), auditResult: JSON.stringify(result), ...(taskId ? { auditTaskId: taskId } : {}), version: { increment: 1 } },
  });
  if (!cas.count) return false;
  const next = previous ? await attemptSignal(userId, mainId) : null;
  if (previous && next) await reviseAttemptSignal(next, previous);
  if (res.confidentError) await setConfidentError(userId, mainId, res.confidentError);
  else if (before?.confidentError === "checking") await prisma.conceptAttempt.updateMany({ where: { id: mainId, userId, confidentError: "checking" }, data: { confidentError: "no", version: { increment: 1 } } });
  return true;
}

function auditGrader(reads: GradeReads): TeamRoleReducer<DeepTaskInput, DeepReply> {
  return {
    async reduce(ctx, task, parsed) {
      if (task.reducedAt) return done([]);
      const { userId } = ctx, lang = langOf(ctx);
      const g = await deepContext(reads, userId, task.input, { audit: true });
      if (!g || g.main.audit !== "pending") return done([`${task.key}: no audit pending on ${task.input.attemptId}`]);
      const ids = answersOf(g);
      const d = decideAll(g, await withParent(task, parsed.assessments, "assessments"), lang);
      const retry = d.missing.length ? narrowRetry(task, d.missing) : null;
      if (retry) return done([`${task.key}: ${d.missing.join(", ")} missing — waiting for the targeted retry`], [retry]);
      const o = d.outcome;
      if (d.missing.length || o.status !== "graded") {
        await finishAudit(userId, ids, g.main.id, resolveAudit({ pass: false, masteryShown: 0 }, null), { absent: o.status === "graded" ? "missing" : o.status }, task.id);
        return degraded([`${task.key}: the second grading gave no verdict — the primary grade counts as a single pass`]);
      }
      // [owner, 2026-10-23] two AI verdicts compared, never one against code's fallback rule (`noVerdict`): else absent
      if (noVerdict(d) || (g.main.payload.grade as { verdictMissing?: boolean } | undefined)?.verdictMissing) {
        await finishAudit(userId, ids, g.main.id, resolveAudit({ pass: false, masteryShown: 0 }, null), { absent: "no_verdict" }, task.id);
        return degraded([`${task.key}: a grading without a readable VERDICT — the primary grade counts as a single pass`]);
      }
      const res = resolveAudit({ pass: g.main.verdict === "pass", masteryShown: g.main.mastery ?? 0 }, { pass: o.pass }, { confidentError: g.main.confidentError === "checking" });
      const changed = await finishAudit(userId, ids, g.main.id, res, { pass: o.pass, masteryShown: o.verdict.masteryShown, recall: o.verdict.recall, op: o.verdict.op, marks: o.marks }, task.id);
      return done(changed ? [`audit ${res.audit}${res.fastPass ? " (fast path)" : ""}`] : [`${task.key}: the audit was settled meanwhile`], [], { [res.audit]: changed ? 1 : 0 });
    },
    onFailed: async (ctx, task) => {
      const g = await deepContext(reads, ctx.userId, task.input, { audit: true });
      if (g?.main.audit === "pending") await finishAudit(ctx.userId, answersOf(g), g.main.id, resolveAudit({ pass: false, masteryShown: 0 }, null), { absent: "failed" }, task.id);
      return degraded([`${task.key}: the audit failed — the primary grade counts as a single pass`]);
    },
  };
}

/** The answer a grade signalled and its audit is keyed by (`au:<id>`): a chain's step resolves to
 *  its chain's signalled step, else its last answered one; any other answer is its own. */
function auditedAnswer(g: DeepContext): string {
  if (g.item.family !== "chain") return g.main.id;
  return g.attempts.find((a) => a.signalled)?.id ?? [...g.steps].reverse().find((st) => st.attempt)?.attempt?.id ?? g.main.id;
}

/**
 * Audits still pending 24 h after their grade (D18: „absent after 24 h → a plain single pass“),
 * settled per grade: a chain's steps as one, through the step that signalled (its deferred depth
 * update and its confident-error gate sit there). A waiting audit task is cancelled, then the audit
 * settles as none; a running one is left alone. For the night run (`team-night.ts › plan_night`).
 * Returns the grades settled.
 */
export async function settleStaleAudits(userId: string, now: Date = new Date(), reads: GradeReads = DB_GRADE_READS): Promise<number> {
  const stale = await prisma.conceptAttempt.findMany({
    where: { userId, audit: "pending", gradedAt: { lt: new Date(now.getTime() - AUDIT_MAX_WAIT_MS) } }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }], select: { id: true },
  });
  const seen = new Set<string>();
  let settled = 0;
  for (const { id } of stale) {
    if (seen.has(id)) continue;
    const step = await deepContext(reads, userId, { attemptId: id }, { audit: true });
    const mainId = step ? auditedAnswer(step) : id;
    const g = step && mainId !== id ? await deepContext(reads, userId, { attemptId: mainId }, { audit: true }) : step;
    if (!g) continue;
    const ids = answersOf(g);
    ids.forEach((x) => seen.add(x));
    const tasks = await prisma.conceptTask.findMany({ where: { userId, key: { startsWith: auditKey(mainId) }, status: { in: ["queued", "parked", "running", "reducing"] } }, select: { id: true, status: true } });
    if (tasks.some((t) => t.status === "running" || t.status === "reducing")) continue;
    await cancelWaitingTasks(tasks.map((t) => t.id), now);
    if (await finishAudit(userId, ids, mainId, resolveAudit({ pass: false, masteryShown: 0 }, null), { absent: "stale" }, null)) settled++;
  }
  return settled;
}

// §5 Appeals

/** The stored grade an appeal is against (the answer's columns and its `answerPayload.grade`). */
function storedGradeOf(a: GradeAttempt, family: ItemFamily): StoredGrade {
  const rec = (a.payload.grade ?? {}) as { modelOp?: "pass" | "fail"; modelMastery?: number | null };
  const op = a.op === "pass" || a.op === "fail" ? a.op : null;
  const v = a.verdict;
  return {
    kind: DEEPISH.has(family) ? "deep" : "micro", marks: a.elements, modelOp: rec.modelOp ?? op, op, mastery: rec.modelMastery ?? a.mastery, masteryShown: a.mastery,
    recall: a.recall === 0 || a.recall === 1 || a.recall === 2 ? a.recall : null, pass: v === "pass" ? true : v === "fail" ? false : null,
    coreGap: a.coreGap && a.coreGapQuote ? { quote: a.coreGapQuote } : null, contradictions: a.contradicts, confusedWith: a.confusedWith,
    errorRoute: (a.errorRoute as StoredGrade["errorRoute"]) ?? null, outcome: v === "correct" || v === "partial" || v === "wrong" ? v : null,
  };
}

/** Code's own note when the model's does not pass the check: where the grade went and why. */
function appealLine(state: "raised" | "kept" | "lowered", missed: readonly ItemElement[], support: { page: number; quote: string } | null, lang: Lang): string {
  const en = lang === "english";
  const head = en ? { raised: "Appeal checked: the grade rises.", kept: "Appeal checked: the grade stays.", lowered: "Appeal checked: the grade drops." }[state]
    : { raised: "Einspruch geprüft: Die Bewertung steigt.", kept: "Einspruch geprüft: Die Bewertung bleibt.", lowered: "Einspruch geprüft: Die Bewertung sinkt." }[state];
  const gap = state !== "raised" && missed.length ? ` ${en ? "Missing" : "Gefehlt hat"}: ${missed.map((e) => e.text.trim()).join("; ")}.` : "";
  const slide = support ? ` ${en ? "Slide" : "Folie"} ${pageWord(lang)} ${support.page}: „${support.quote}“.` : "";
  return `${head}${gap}${slide}`;
}

function appealGrader(reads: GradeReads): TeamRoleReducer<AppealTaskInput, AppealReply> {
  return {
    async reduce(ctx, task, parsed) {
      if (task.reducedAt) return done([]);
      const { userId } = ctx, lang = langOf(ctx);
      const x = await appealContext(reads, userId, task.input, lang);
      if (!x || x.appealed.appeal !== "pending") return done([`${task.key}: no appeal pending on ${task.input.attemptId}`]);
      const g = x.deep, family = g.item.family;
      const keyMap = await readKeyMap(task.id);
      const elements = x.elements.map((e) => ({ ...e, id: e.original }));
      const reply: AppealReply = { ...parsed, marks: parsed.marks.map((m) => ({ ...m, id: keyMap[m.id] ?? x.elements.find((e) => e.id === m.id)?.original ?? m.id })) };
      const answer = x.micro ? x.micro.answer : g.steps.map((st) => st.answer).filter(Boolean).join("\n");
      const transcripts = g.attempts.map((a) => (a.payload.grade as { transcript?: string | null } | undefined)?.transcript).filter(Boolean).join("\n") || null;
      const decision = acceptAppeal(reply, storedGradeOf(g.main, family), {
        elements, answer, transcript: transcripts, pages: await appealPages(reads, userId, g), mode: g.mode, ruleOut: g.ruleOut?.id ?? null, assign: g.assign, family,
        form: (g.item.form ?? null) as DepthForm | null,
      });
      // The note's basis is the card, the elements and the pages — never his answer or his argument,
      // so a note cannot affirm his claim in his own words (K-R4, D62).
      const cardFacts = [...g.facts.values()].map((f) => f.text);
      const basis = basisOf([...cardFacts, ...elements.map((e) => e.text), ...g.pages.map((p) => p.text)]);
      const noteOk = !!decision.note.trim() && checkModelText(decision.note, basis, APPEAL_FRAME[lang], { negation: true }).ok;
      const marks = new Map(decision.marks.map((m: ElementMark) => [m.id, m.mark]));
      const reason = noteOk ? decision.note.trim() : appealLine(decision.state, elements.filter((e) => e.core && marks.get(e.id) !== "present"), decision.pageSupport, lang);
      const note = JSON.stringify({ reason, before: decision.before, after: decision.after, state: decision.state, pageSupport: decision.pageSupport });
      const main = g.main.id, changed = decision.state !== "kept";
      const previous = changed && g.main.signalled ? await attemptSignal(userId, main) : null;
      const ms = x.micro?.item.secret;
      const list = changed && ms?.family === "set_recall" && decision.outcome ? listResult(x.micro?.attempt.codeResult as SetGrade | null, ms.members.length, decision.marks, decision.outcome) : null;
      const grade = !changed ? {} : {
        ...(x.micro ? { verdict: decision.outcome } : { verdict: decision.pass ? "pass" : "fail", recall: decision.recall, op: decision.op, mastery: decision.after, errorRoute: decision.errorRoute }),
        elements: JSON.stringify(decision.marks), ...(list ? { codeResult: JSON.stringify(list) } : {}),
      };
      // The appealed answer's state and its new grade in one compare-and-set; a chain's other steps follow.
      const cas = await prisma.conceptAttempt.updateMany({
        where: { id: x.appealed.id, userId, appeal: "pending" },
        data: { appeal: decision.state, appealNote: note, appealTaskId: task.id, ...grade, version: { increment: 1 } },
      });
      if (!cas.count) return done([`${task.key}: the appeal was settled meanwhile`]);
      if (changed) {
        const others = answersOf(g).filter((id) => id !== x.appealed.id);
        if (others.length) await prisma.conceptAttempt.updateMany({ where: { userId, id: { in: others } }, data: { ...grade, version: { increment: 1 } } });
        const next = previous ? await attemptSignal(userId, main) : null;
        if (previous && next) await reviseAttemptSignal(next, previous);
      }
      // [owner, 2026-10-23] a raised answer is no confident error (withdrawn as by „Ich meinte das“, a confirmed one's priority too)
      const ce = g.main.confidentError;
      if (decision.state === "raised" && (ce === "confirmed" || ce === "checking")
        && (await prisma.conceptAttempt.updateMany({ where: { id: main, userId, confidentError: ce }, data: { confidentError: "no", version: { increment: 1 } } })).count && ce === "confirmed") {
        const row = await attemptAndItem(userId, main);
        if (row) await withdrawConfidentError(userId, row.a, row.item);
      }
      // CARD_WRONG: every fact a PATCH line names is re-checked by pro; a patch code accepts is staged
      // as its correction (unverified) and checked in the same call (book §5.3.7, §4.6 „appeal“).
      const lines = decision.recheck ?? [];
      const patched = [...new Set(lines.map((l) => /^\s*[-•]?\s*([A-Za-z]+\d+)\s*\|/.exec(l)?.[1]?.toUpperCase()).map((k) => (k ? keyMap[k] : undefined)).filter((id): id is string => !!id && g.facts.has(id)))];
      const patches = lines.map((l) => parsePatchLine(l, keyMap)).filter((p): p is NonNullable<typeof p> => !!p && patched.includes(p.factId));
      const staged = parsed.cardWrong && patches.length ? await stagePatches(ctx, x.appealed.id, patches) : [];
      const followUps = parsed.cardWrong ? appealPatchTasks(x.appealed.id, patched, PRIORITY_CLASS.interactive, staged, patches) : [];
      return done([...(noteOk ? [] : ["NOTE replaced by code's line (words not on the card or the pages)"]), ...(parsed.cardWrong && !followUps.length ? ["CARD_WRONG without a readable PATCH"] : [])],
        followUps, { [decision.state]: 1 });
    },
    onFailed: async (_ctx, task) => degraded([`${task.key}: the appeal failed — its view shows the error, the grade stands`]),
  };
}

// §6 The modules

export interface GradeReducers {
  micro: TeamRoleReducer<MicroTaskInput, MicroReply>;
  deep: TeamRoleReducer<DeepTaskInput, DeepReply>;
  audit: TeamRoleReducer<DeepTaskInput, DeepReply>;
  appeal: TeamRoleReducer<AppealTaskInput, AppealReply>;
}
/** The graders' reducers over a set of reads (suites and the grade preview pass the database's). */
export function gradeReducers(reads: GradeReads): GradeReducers {
  return { micro: microGrader(reads), deep: deepGrader(reads), audit: auditGrader(reads), appeal: appealGrader(reads) };
}
const DB_REDUCERS = gradeReducers(DB_GRADE_READS);
/** grader_micro (IO `src/lib/grading/team-grade-io.ts › microIO`). */
export const microReducer = DB_REDUCERS.micro;
/** grader_deep (IO `› deepIO`). */
export const deepReducer = DB_REDUCERS.deep;
/** grader_audit (IO `› auditIO`, the deep prompt on shuffled elements). */
export const auditReducer = DB_REDUCERS.audit;
/** appeal (IO `› appealIO`). */
export const appealReducer = DB_REDUCERS.appeal;
