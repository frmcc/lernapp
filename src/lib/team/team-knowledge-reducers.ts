// The knowledge roles' code halves (book §4.4, §4.9, §5.2.5): the Reader join and K1, the builders' facts (held for the
// upload's tier settle, P9b), the verifier's verdicts and the unit-complete card commit. Suite: teamupload.
// SECTIONS (grep "^// §"):
//   §1 The executor's :r1 · §2 Reader · §3 Builder · §4 Verifier (the upload state and the card commits are
//   team-code-roles.ts's, the settle team-knowledge-settle.ts's, a failed builder team-builder-failed.ts's, the transcriber
//   team-transcribe-reducer.ts's, the linker team-linker-reducer.ts's)
import { prisma } from "@/lib/db";
import { kernCapOf } from "@/lib/concepts/concept-policy";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import { PRIORITY_CLASS, knowledgeTier, type ModelTier } from "@/lib/concepts/concept-team-contract";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleIO, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { GROUP, UPLOAD_PRIORITY, narrowKey, rereadKey, splitsOnTimeout } from "@/lib/concepts/concept-team-dag";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import {
  planBuilderTasks, unitsNamedBy, type BuildUnit, type BuilderReply, type BuilderTaskInput, type ReaderReply,
} from "@/lib/concepts/concept-knowledge";
import { repairTask } from "@/lib/concepts/concept-kern-repair";
import { emptyReplyRetry } from "@/lib/concepts/concept-silent-content";
import { reduceReader } from "@/lib/concepts/concept-reader-join";
import { planRereads, planRestParts } from "@/lib/concepts/concept-reader-reread";
import { reduceBuild } from "@/lib/concepts/concept-build-reduce";
import { reduceVerify, type FactVerdictUpdate, type VerifierTaskInput } from "@/lib/concepts/concept-verify";
import { transcriberRefs, waitForOwnTranscripts } from "@/lib/concepts/concept-transcript-deps";
import { createTeamLectures } from "@/lib/concepts/concept-knowledge-store";
import { runGoalsOf, storeLectureGoals } from "@/lib/concepts/concept-goal-store";
import { failUploadBeforeK1, uploadPages, uploadUnits, type UploadUnit } from "@/lib/concepts/concept-upload-store";
import { applyVerdicts, commitFacts } from "@/lib/concepts/concept-fact-store";
import { uploadCapsOf, verifierIO, type ReaderTaskInput } from "@/lib/quiz/team-knowledge-io";
import type { VerifierReply } from "@/lib/quiz/team-knowledge-parse";
import {
  buildsOpen, completeUnits, definitionSetsOf, factRows, isR1, outcome as done, planUnitOf, quickFollowUps, repairedUnits, roomsUsed, str, toVerifyFact, uploadIdOf,
  uploadState,
} from "@/lib/team/team-code-roles";
import { displaceCopies, existingFacts, settleLateBuild, uploadFactCaps } from "@/lib/team/team-knowledge-settle";
import { verifyHalves } from "@/lib/team/team-knowledge-verifies";
import { saveKernBench } from "@/lib/team/team-knowledge-kern";
import { builderFailed, settleDone } from "@/lib/team/team-builder-failed";
import { backfillRead, backfillReaderFailed, claimJoin, joinBackfill, joinContext, readerParts, type JoinPart } from "@/lib/team/team-backfill-join";

/**
 * Code checks first, the model's verdict second; code expands the DAG (book §4.6 „upload“). Every
 * reducer is idempotent (it exits once `reducedAt` is set; its writes are the stores' row-by-row
 * creates, P2002 = there) and tolerant: a unit or lecture deleted mid-run is skipped. The pure
 * decisions are `src/lib/concepts/concept-reader-join.ts`, `concept-build-reduce.ts`,
 * `concept-verify.ts` and `concept-graph.ts`; the writes the knowledge, fact and graph stores'.
 *
 *   reader   the join (`joinReader`) once every reader call is over: [P9h3, R1] ONE re-read of a part
 *            that read no page, `rest` parts of a short one first (`planRestParts`); then ONE reducer joins, commits K1,
 *            [P9h] keeps the Kern bench (`team-knowledge-kern.ts › saveKernBench`) and enqueues the
 *            builders — [P9h4, SYS-11] a builder of picture-body (or [P9h5] large-figure) pages waits for the transcriber tasks
 *            that read ITS pages (`concept-transcript-deps.ts › waitForOwnTranscripts`; P9b decision (b): it
 *            reads the transcript in its page's text). A failed part joins without a reply (its range
 *            uncovered); no part read or no units → the upload fails before K1. An import's parts join onto
 *            the existing upload instead (`team-backfill-join.ts`, P11, with the part reads both joins share).
 *   builder  [P9b Must 1] facts through the checks → rows, held over a room of the call, a stored
 *            copy a better one displaces a duplicate (`displaceCopies`); one repair per Kern unit
 *            whose core fact failed a check; [P9h5] one retry of a reply with no fact for any of its
 *            units (`concept-silent-content.ts › emptyReplyRetry`). No verify and no card: the
 *            upload's settle ranks, drops and verifies once (`team-knowledge-settle.ts`). A repair
 *            after the settle (group verify), or a builder „Fortsetzen“ revived once the settle
 *            was done, settles its own facts into the room left and verifies them; its unit
 *            completes as below.
 *   verifier verdicts → facts; the canary re-run, the Kern repair (group verify), [owner, 2026-10-19]
 *            a timed-out batch's halves (`verifierFailed`); a unit no open
 *            build/verify/repair names any more gets its card (`commitCardRevision` rev 1 +
 *            memory units).
 *   linker   `team-linker-reducer.ts`.
 *
 * First questions (`src/lib/team/team-code-roles.ts › quickFollowUps`): once a lecture has ≥ 30
 * unauthored teachable facts on committed cards, or when no build or verify call of the upload
 * remains open, its facts, sets, study briefs and Kern cores go to `author_quick` in chunks of
 * ≤ 30 (T1 first, then page order). The item check of a chunk is the quick reducer's follow-up
 * (it knows the drafts it wrote); `c2` commits and flushes whatever the verifies left.
 */

// §1 The executor's :r1

/**
 * Will the executor follow this task up with its one targeted `<key>:r1` (team-exec.ts ›
 * narrowFollowUp)? Exactly its rule: the stored reply parsed again by the role's IO has missing
 * keys, the task is no `:r1` itself, and the IO narrows. The `:r1` names the same units, so none
 * of them may complete before it has run.
 */
async function narrowComing<I, P>(task: TaskRecord<I>, io: TeamRoleIO<I, P>): Promise<boolean> {
  if (!narrowKey(task.key) || !io.narrow) return false;
  const row = await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { output: true } });
  if (!row?.output) return false;
  const missing = io.parse(row.output, task).missingKeys;
  return missing.length > 0 && io.narrow(task, missing) !== null;
}

/**
 * The builder and verifier reduces of one run, one at a time (one drainer per user, so one
 * process): two builders finishing together would each keep T1 up to the upload's cap against
 * facts the other has not committed yet (P3c errata 3), and each verdict reads the facts the last
 * one wrote. A reduce that throws only releases the next one.
 */
const runReduces = new Map<string, Promise<unknown>>();
function oneAtATime<T>(runId: string, reduce: () => Promise<T>): Promise<T> {
  const next = (runReduces.get(runId) ?? Promise.resolve()).then(reduce, reduce);
  const tail = next.then(() => undefined, () => undefined);
  runReduces.set(runId, tail);
  void tail.then(() => { if (runReduces.get(runId) === tail) runReduces.delete(runId); });
  return next;
}

// §2 Reader

/**
 * The join (book §5.2.5 „Reader“), once every part is over: [P9h3, R1] a part that read no page gets ONE re-read and a
 * part the Reader left short a rest part first, a short rest part the next (`concept-reader-reread.ts › planRestParts`;
 * Kern counts the whole upload); then ONE reducer (`claimJoin`) joins
 * the parts that read — a failed part's range uncovered; the lecturer goals its goal reader recorded weigh in and land on
 * the topic lectures (`concept-goal-store.ts`) —, commits K1, keeps the Kern bench [P9h] and enqueues the
 * builders. No part read, or no units: the upload fails before K1 (its rows and files go).
 */
async function joinReader(ctx: ReduceContext, task: TaskRecord<ReaderTaskInput>, all: readonly JoinPart[], keys: readonly string[]): Promise<ReduceOutcome> {
  const run = ctx.run;
  const uploadId = uploadIdOf(run);
  const [sources, pages] = await Promise.all([
    prisma.conceptSource.findMany({ where: { userId: ctx.userId, uploadId }, select: { id: true, pageCount: true, format: true } }), uploadPages(ctx.userId, uploadId)]);
  // [P9h3, R1] A part that read no page is read once more; the join waits for it (`concept-reader-reread.ts`).
  const { tasks: rereads, parts, warnings } = planRereads(all, pages, sources);
  if (rereads.length) return done(warnings, rereads, { rereads: rereads.length });
  const { rests: planned, warnings: unread } = planRestParts(parts, keys, new Map(sources.map((s) => [s.id, s.pageCount])));
  const rests: NewTask[] = planned.map(({ key, part: p, pages: range }) => ({
    key, role: "reader", groupKey: GROUP.read, priorityClass: PRIORITY_CLASS.uploadFirst, priority: UPLOAD_PRIORITY.reader,
    input: { uploadId, sourceId: p.sourceId, pages: range, part: p.input.part, parts: p.input.parts, mode: "rest", ...(p.input.lectureId ? { lectureId: p.input.lectureId } : {}) },
  }));
  if (rests.length) return done([], rests, { restParts: rests.length });
  if (!(await claimJoin(run.id, task.id))) return done([], [], { joinedElsewhere: 1 });

  const { semester, subjectMain, known, studentNote } = await joinContext(ctx, uploadId);
  const caps = uploadCapsOf(run);
  // The lecturer's goals its goal reader recorded (none: as before): T1 for the units naming one, the goals' pages settled.
  const goals = await runGoalsOf(run.id);
  const join = reduceReader(parts, {
    pages, kernCap: caps?.kernCap ?? kernCapOf(null), fullSlots: caps?.fullSlots, known, studentNote, lectureTitle: str(run.input.lectureTitle) || str(run.input.subjectSub), goals,
  });
  for (const w of [...warnings, ...unread, ...join.warnings]) ctx.warn(w);
  if (!join.ok) {
    // No units: the run fails, its waiting tasks (c1) are cancelled, the request's rows and files go.
    await failUploadBeforeK1(ctx.userId, uploadId, "error", ctx.now);
    return { status: "degraded", followUps: [], warnings: [`reader join: ${join.failure}`] };
  }
  const k1 = await createTeamLectures({
    userId: ctx.userId, runId: uploadId, semester, subjectMain, language: ctx.language, join,
    lectureTitle: str(run.input.lectureTitle) || undefined, ...(str(run.input.sourceMaterialContent) ? { sourceMaterialContent: str(run.input.sourceMaterialContent) } : {}),
  });
  // Each topic lecture's share of the goals with its units' ids: the lecture view's „Lernziele des Dozenten“.
  await storeLectureGoals(ctx.userId, k1.lectures, join.units, (handle) => k1.units.get(handle)?.id, goals);
  // [P9h, decision 1] The Readers' Kern proposals per part, for the settle's hand-over (unsaved: a warning, no hand-over).
  const benched = await saveKernBench(run.id, join.kernBench, k1.units);
  const units = (await uploadUnits(ctx.userId, uploadId)).filter((u) => u.buildState === "pending");
  const builders = waitForOwnTranscripts(planBuilderTasks(units.map(planUnitOf)), transcriberRefs(pages));
  return done(benched ? [benched] : [], builders, { lectures: k1.lectures.length, units: k1.units.size, edges: k1.edges.created, uncovered: join.uncovered.length });
}

async function reduceReaderTask(ctx: ReduceContext, task: TaskRecord<ReaderTaskInput>, parsed: ReaderReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  if (backfillRead(ctx.run, task.input)) return joinBackfill(ctx, task, parsed);
  const read = await readerParts(ctx, task, parsed);
  return read ? joinReader(ctx, task, read.parts, read.keys) : done([], [], { waiting: 1 });
}

/**
 * A reader part that failed after its attempts (book §5.2.5 „Failure matrix“): once the other parts are over, the join
 * runs without it — K1 from the parts that read, its range uncovered; [P9h3] a failed re-read's part joins on its first
 * reply. No part read: the upload fails before K1. An import's part: `team-backfill-join.ts › backfillReaderFailed`.
 */
async function readerFailed(ctx: ReduceContext, task: TaskRecord<ReaderTaskInput>): Promise<ReduceOutcome> {
  if (backfillRead(ctx.run, task.input)) return backfillReaderFailed(ctx, task);
  const failed = (tail: string, out: ReduceOutcome = done()): ReduceOutcome =>
    ({ ...out, status: "degraded", warnings: [`reader part ${task.key} failed — ${tail}`, ...out.warnings] });
  const read = await readerParts(ctx, task, null);
  if (!read) return failed("the other parts join without it");
  return failed(rereadKey(task.key) ? "its pages stay uncovered" : "its part joins on its first reply", await joinReader(ctx, task, read.parts, read.keys));
}

// §3 Builder

async function reduceBuilderTask(ctx: ReduceContext, task: TaskRecord<BuilderTaskInput>, parsed: BuilderReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const input = task.input;
  const [s, keyMap, repaired] = await Promise.all([uploadState(ctx.userId, ctx.run), readKeyMap(task.id), repairedUnits(task.runId)]);
  const keyOf = new Map(Object.entries(keyMap).filter(([k]) => /^U\d+$/i.test(k)).map(([k, id]) => [id, k.toUpperCase()]));
  const inCall = new Set(input.unitIds);
  const units: BuildUnit[] = s.units.map((u) => ({
    id: u.id, key: keyOf.get(u.id) ?? "", name: u.name, kind: u.kind, kern: u.kern, tier: u.tier, emphasis: u.emphasis,
    lectureId: u.lectureId, sourceId: u.sourceId, pageFrom: u.pageFrom, pageTo: u.pageTo, inCall: inCall.has(u.id),
  }));
  const topicIds = Object.entries(keyMap).filter(([k]) => /^T\d+$/i.test(k));
  const titles = new Map((await prisma.conceptLecture.findMany({ where: { userId: ctx.userId, id: { in: topicIds.map(([, id]) => id) } }, select: { id: true, title: true } })).map((l) => [l.id, l.title]));
  // After the settle (a repair in group verify, a revived build) every stored fact is settled: locked.
  const late = task.groupKey === GROUP.verify || (await settleDone(task.runId));
  const red = reduceBuild(parsed, {
    mode: input.mode, units, topics: topicIds.map(([key, lectureId]) => ({ key: key.toUpperCase(), title: titles.get(lectureId) ?? "", lectureId })),
    pages: s.pages, names: s.names, existing: existingFacts(s, task.id, late), existingSets: s.sets.map((x) => ({ unitId: x.unitId, ordered: x.ordered })),
    caps: uploadFactCaps(ctx.run, s.pages),
    // [P9e, Must 6] A gap call's room per planned page (`concept-settle.ts › gapRoomOf`); a gap planned before P9e has none.
    gapRoom: input.mode === "gap" && input.room?.perPage ? { pages: input.gapPages ?? input.pages, perPage: input.room.perPage } : undefined,
    repair: input.mode === "repair" ? Object.fromEntries(Object.entries(keyMap).filter(([k]) => /^F\d+$/i.test(k)).map(([k, id]) => [k.toUpperCase(), id])) : undefined,
    repairedUnitIds: new Set([...repaired, ...(input.mode === "repair" ? input.unitIds : [])]),
  });
  const commit = await commitFacts(ctx.userId, { runId: task.runId, taskId: task.id }, red);
  const displaced = await displaceCopies(ctx.userId, red, commit.factIds);
  const warnings = [...red.warnings, ...commit.warnings, ...red.rejected.map((r) => `${r.key}: ${r.reason}`)];
  const commits = {
    facts: commit.created.facts, units: commit.created.units, sets: commit.created.sets, contrasts: commit.created.contrasts,
    held: red.facts.filter((f) => f.status === "cap_held").length, displaced,
  };

  // A repair after the settle (group verify), or a build „Fortsetzen“ revived after the settle ran
  // (a failed builder of a degraded run): its facts settled into the room the upload has left,
  // verified in batches of their own; the unit completes once nothing names it any more.
  if (late) {
    const late = await settleLateBuild(ctx, task);
    const busy = new Set(late.verifies.flatMap((t) => unitsNamedBy(t.input)));
    const committed = await completeUnits(ctx, task.runId, input.unitIds, busy);
    const quick = await quickFollowUps(ctx.userId, task.runId, s.uploadId, !late.verifies.length && !(await buildsOpen(task.runId, task.id)));
    return {
      status: "done", followUps: [...late.verifies, ...quick], warnings,
      commits: { ...commits, verifies: late.verifies.length, dropped: late.settlement.counts.dropped, cards: committed.length, quick: quick.length },
    };
  }

  // Before the settle: no verify and no card. A Kern core that failed a check gets its one repair,
  // told the room its unit has left with this build's facts stored.
  const wanted = red.repairUnits.filter((r) => !repaired.has(r.unitId) && s.unitById.has(r.unitId));
  const used = wanted.length ? roomsUsed({ facts: await factRows(ctx.userId, s.units.map((u) => u.id)), sets: s.sets }) : new Map<string, number>();
  const repairs = wanted.map((r) => repairTask(planUnitOf(s.unitById.get(r.unitId) as UploadUnit),
    r.factKeys.flatMap((k) => { const factId = commit.factIds.get(k); return factId ? [{ factId, note: red.facts.find((f) => f.key === k)?.note ?? "" }] : []; }), used));
  // [P9h5, SYS10-7] A reply with no fact for any of its units is asked once more (`concept-silent-content.ts › emptyReplyRetry`).
  const empty = emptyReplyRetry(task, red, { names: input.unitIds.map((id) => s.unitById.get(id)?.name ?? id), room: ctx.run.callCap - ctx.run.callCount });
  if (empty.warning) warnings.push(empty.warning);
  const again = empty.retry ? [empty.retry] : [];
  return { status: "done", followUps: [...repairs, ...again], warnings, commits: { ...commits, repairs: repairs.length, ...(again.length ? { retries: 1 } : {}) } };
}

// §4 Verifier

async function reduceVerifierTask(ctx: ReduceContext, task: TaskRecord<VerifierTaskInput>, parsed: VerifierReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const input = task.input;
  const [s, repaired] = await Promise.all([uploadState(ctx.userId, ctx.run), repairedUnits(task.runId)]);
  const claimed = new Set(input.claims.flatMap((c) => (c.factId ? [c.factId] : [])));
  const lines = definitionSetsOf(s.facts);
  const facts = new Map(s.facts.filter((f) => claimed.has(f.id)).map((f) => [f.id, toVerifyFact(f, s.unitById, s.pageByKey, lines)]));
  const red = reduceVerify(input, parsed.verdicts, {
    task: { key: task.key, groupKey: task.groupKey, priorityClass: task.priorityClass, priority: task.priority }, facts, pages: s.pages, names: s.names,
    retry: isR1(task), repairedUnitIds: repaired, language: ctx.language, kern: s,
    others: s.facts.filter((f) => (f.status === "anchored" || f.status === "verified") && !claimed.has(f.id)).map((f) => toVerifyFact(f, s.unitById, s.pageByKey, lines)),
  });
  const applied = await applyVerdicts(ctx.userId, task.id, red);
  const warnings = [...red.warnings];
  for (const [type, t] of Object.entries(red.canaries)) if (t?.passed) warnings.push(`canary ${type} passed ${t.passed}× — the call's SUPPORTED verdicts are void`);

  // The Kern repair: a unit whose core fact the verifier dropped, once — after the settle, so in
  // group verify (c2 waits for it); it is told the room its unit has left after these verdicts.
  const verdict = new Map(red.facts.map((f) => [f.factId, f.status as string]));
  const used = roomsUsed({ facts: s.facts.map((f) => (verdict.has(f.id) ? { ...f, status: verdict.get(f.id) as string } : f)), sets: s.sets });
  const repairs = red.repairUnitIds.filter((id) => s.unitById.has(id) && !repaired.has(id)).map((id): NewTask<BuilderTaskInput> => {
    const notes = red.facts.filter((f) => f.status === "dropped" && facts.get(f.factId)?.unitId === id && facts.get(f.factId)?.core).map((f) => ({ factId: f.factId, note: f.note ?? "" }));
    return { ...repairTask(planUnitOf(s.unitById.get(id) as UploadUnit), notes, used), groupKey: GROUP.verify };
  });
  const followUps: NewTask[] = [...(red.rerun ? [red.rerun] : []), ...repairs];

  const willNarrow = await narrowComing(task, verifierIO);
  const busy = new Set(willNarrow ? input.unitIds : followUps.flatMap((t) => unitsNamedBy(t.input as { unitIds?: unknown })));
  const committed = await completeUnits(ctx, task.runId, input.unitIds, busy);
  const flush = !followUps.length && !willNarrow && !(await buildsOpen(task.runId, task.id));
  const quick = await quickFollowUps(ctx.userId, task.runId, s.uploadId, flush);
  const count = (st: FactVerdictUpdate["status"]) => red.facts.filter((f) => f.status === st).length;
  return {
    status: "done", followUps: [...followUps, ...quick], warnings,
    commits: { verified: count("verified"), dropped: count("dropped"), anchored: count("anchored"), figure: count("figure_pending"), skipped: applied.skipped, repairs: repairs.length, cards: committed.length, quick: quick.length },
  };
}

/** A verify call that failed after its attempts (book §5.2.5 „Failure matrix“): its facts stay
 *  anchored (`verify_failed`; low-risk teachable, high-risk not; an unconfirmed table read goes
 *  to the figure path), and its units complete. [owner, 2026-10-19] A batch or half that timed out
 *  (`splitsOnTimeout`: failed at its first timeout) is verified again in halves (`verifyHalves`) instead. */
async function verifierFailed(ctx: ReduceContext, task: TaskRecord<VerifierTaskInput>): Promise<ReduceOutcome> {
  const input = task.input;
  const row = splitsOnTimeout(task) ? await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { error: true } }) : null;
  const halves = row?.error === TEAM_TASK_ERRORS.timeout ? await verifyHalves(ctx, task) : [];
  if (halves.length) {
    const committed = await completeUnits(ctx, task.runId, input.unitIds, new Set(halves.flatMap((t) => t.input.unitIds)));
    return { status: "degraded", followUps: halves, warnings: [`${task.key} timed out — its claims are verified again in halves`], commits: { cards: committed.length } };
  }
  const ids = input.claims.flatMap((c) => (c.factId ? [c.factId] : []));
  const rows = ids.length ? await prisma.conceptFact.findMany({ where: { userId: ctx.userId, id: { in: ids }, status: "anchored" }, select: { id: true, note: true } }) : [];
  const updates: FactVerdictUpdate[] = rows.map((f) => {
    const table = (f.note ?? "").split(",").includes("table_unconfirmed");
    return { factId: f.id, status: table ? "figure_pending" : "anchored", verifiedBy: null, verifyQuote: null, note: table ? "table_unconfirmed" : "verify_failed" };
  });
  await applyVerdicts(ctx.userId, task.id, { facts: updates, contrasts: [] });
  const committed = await completeUnits(ctx, task.runId, input.unitIds);
  return { status: "degraded", followUps: [], warnings: [`${task.key} failed: ${updates.length} fact(s) stay unverified`], commits: { cards: committed.length } };
}

/** The Reader (book §5.2.5 „Reader“): the join, K1, the builders; an import's join `team-backfill-join.ts ›
 *  joinBackfill`. IO `team-knowledge-io.ts › readerIO`. */
export const readerReducer: TeamRoleReducer<ReaderTaskInput, ReaderReply> = { reduce: reduceReaderTask, onFailed: readerFailed };
/** The builders (book §5.2.5 „Builder“): the construct family (its units and repairs) on
 *  `knowledgeTier("constructBuilder")` — pro since P9b decision (c) —, the rest and every gap
 *  build pro. IO `› builderIO`. */
export const builderReducer: TeamRoleReducer<BuilderTaskInput, BuilderReply> = {
  tierFor: (task): ModelTier => task.tier ?? (task.input.family === "construct" && task.input.mode !== "gap" ? knowledgeTier("constructBuilder") : "pro"),
  reduce: (ctx, task, parsed) => oneAtATime(task.runId, () => reduceBuilderTask(ctx, task, parsed)), onFailed: builderFailed,
};
/** The Source Verifier (book §5.2.5 „Verifier“): `knowledgeTier("verifier")` — pro since P9b
 *  decision (c) —, pro for high-risk calls and re-runs whatever it says. IO `› verifierIO`. */
export const verifierReducer: TeamRoleReducer<VerifierTaskInput, VerifierReply> = {
  tierFor: (task): ModelTier => task.tier ?? task.input.tier ?? knowledgeTier("verifier"),
  reduce: (ctx, task, parsed) => oneAtATime(task.runId, () => reduceVerifierTask(ctx, task, parsed)), onFailed: verifierFailed,
};

