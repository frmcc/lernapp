// The item roles' code halves (book §4.4, §4.9, §5.3.3–§5.3.5, K-R8): the quick and closed authors'
// drafts written and sent to the blind check, the check's verdicts applied — a draft goes live or is
// retired, an equivalence joins ACCEPT, a key re-check suspends — and the rejection loop. Suite: teamitemsio.
// SECTIONS (grep "^// §"):
//   §1 Context and writes · §3 Authors · §4 Item check (§2, the rejection loop: `team-item-loop.ts`, P9f)
import { prisma } from "@/lib/db";
import type { ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { AcceptForm, ItemSecret } from "@/lib/concepts/concept-item-types";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { parseJson, readKeyMap } from "@/lib/concepts/concept-team-queue";
import { planCheckTasks } from "@/lib/concepts/concept-item-dag";
import { halfKey, splitsOnTimeout } from "@/lib/concepts/concept-team-dag";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import { nameLexicon } from "@/lib/concepts/concept-anchor";
import { uploadPages, uploadUnits } from "@/lib/concepts/concept-upload-store";
import { screenAcceptForms } from "@/lib/concepts/concept-mutations";
import { setItemStatus, upsertDrafts } from "@/lib/concepts/concept-items-store";
import { DB_ITEM_READS, type ClosedTaskInput, type ItemCheckTaskInput, type ItemFact, type ItemSet, type QuickTaskInput, type StoredItem } from "@/lib/quiz/team-items-reads";
import { closedTargets } from "@/lib/quiz/team-items-io";
import { unitDefinitions } from "@/lib/quiz/team-items-context";
import { proRerunTask, reaskTask, type CheckReply, type ClosedReply, type QuickReply } from "@/lib/quiz/team-items-parse";
import { quickDraftSteps, type BuiltDraft, type DraftContext } from "@/lib/team/team-item-drafts";
import { closedDraftSteps } from "@/lib/team/team-item-closed";
import { paced } from "@/lib/team/team-pace";
import { judgeCandidates, judgeOptions, judgeSolve, keyClassTerms, keyLineOf, keyMemberTerms, type CheckVerdict } from "@/lib/team/team-item-acceptance";
import { solveFactIds } from "@/lib/team/team-item-solve";
import { plainNameKey, twinClassTerms, twinUnitsFrom } from "@/lib/concepts/concept-twin-names";
import { failedInFamily, familyLoop } from "@/lib/team/team-item-loop";
import { persistedAlts } from "@/lib/team/team-item-keys";

/**
 * Code checks first, the blind check second, and code decides (book §5.3.5):
 *   author_quick / author_closed  drafts through the authoring checks (`team-item-drafts.ts`,
 *                 `team-item-closed.ts`) and `upsertDrafts` (`verifying`); a failing one is retired
 *                 with its reasons at once; the rest go to `item_check` in chunks
 *                 (`concept-item-dag.ts › planCheckTasks`).
 *   item_check    draft → live (a holdout item → holdout) or retired; the two option lenses land
 *                 on one check note (compare-and-set) and the item goes live only when both passed;
 *                 equivalence → „Ich meinte das“ joins ACCEPT only when FITS is exactly the key;
 *                 key_recheck → a failed key suspends the item; report → the note for `resolve`.
 * Rejection loop (K-R8): a rejected draft gets ONE re-author with its reason (`redo`); the second
 * rejection of a form for the same ref marks the form unsuitable on its facts. P9d Should 1: the
 * loop runs once per lecture, when its quick authors, re-asks and blind checks have all finished
 * (`familyLoop`), and never re-authors a key-bound reason or the redo round. A key the call showed
 * but the reply left out is asked once more (`team-items-parse.ts › reaskTask`, the `:r1`). A flash
 * call that finally fails is re-run once on pro (`› proRerunTask`); a pro one degrades (drafts stay
 * `verifying`, never served).
 * Every write is row by row and idempotent (dedupe keys, CAS on `version`), never a `$transaction`.
 */

// §1 Context and writes

const outcome = (warnings: string[], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome => ({ status: "done", followUps, warnings, commits });
const CAS_TRIES = 3;

/** What the authoring checks read beside the drafts: the rows the author saw (the same reads), the
 *  raw page texts of the lectures' uploads with their name lexicon, the module lexicon; [P9e] the
 *  uploads' units with their pages, each page's title and text (a key's owners, slide forms). */
export async function draftContext<I>(ctx: ReduceContext, task: TaskRecord<I>, lectureIds: readonly string[], facts: readonly ItemFact[], sets: readonly ItemSet[], unitIds: readonly string[]): Promise<DraftContext | null> {
  const lectures = (await Promise.all([...new Set(lectureIds)].map((id) => DB_ITEM_READS.lecture(ctx.userId, id)))).filter((l) => !!l);
  if (!lectures.length) return null;
  const conceptIds = [...new Set([...facts.map((f) => f.conceptId), ...sets.map((s) => s.conceptId), ...unitIds])];
  const uploads = [...new Set(lectures.map((l) => l.uploadId))];
  const [concepts, conceptFacts, pages, units] = await Promise.all([
    DB_ITEM_READS.concepts(ctx.userId, conceptIds), DB_ITEM_READS.conceptFacts(ctx.userId, conceptIds),
    Promise.all(uploads.map((u) => uploadPages(ctx.userId, u))).then((x) => x.flat()), Promise.all(uploads.map((u) => uploadUnits(ctx.userId, u))).then((x) => x.flat()),
  ]);
  const moduleCode = lectures[0].moduleCode || concepts[0]?.moduleCode || "";
  return {
    lecture: lectures[0], concepts: new Map(concepts.map((c) => [c.id, c])), conceptFacts, sets: new Map(sets.map((s) => [s.id, s])),
    facts: new Map([...conceptFacts, ...facts, ...sets.flatMap((s) => s.members)].map((f) => [f.id, f])),
    pages: new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, [p.title, p.text, p.tableText].filter(Boolean).join("\n")])),
    slides: new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, { title: p.title, text: p.text }])),
    units: units.map((u) => ({ id: u.id, name: u.name, sourceId: u.sourceId, pageFrom: u.pageFrom, pageTo: u.pageTo })),
    names: nameLexicon(pages, concepts.filter((c) => c.kind === "Study").map((c) => c.name)).names, lexicon: await DB_ITEM_READS.lexicon(ctx.userId, moduleCode),
    language: ctx.language, taskId: task.id, runId: ctx.run.id, servedModel: ctx.served?.served ?? null,
  };
}

/** Drafts written row by row; one the checks rejected is retired at once with its reasons. `fresh`:
 *  written by this reduce (a row already live or reported from an earlier one is kept as it is). */
async function writeDrafts(userId: string, built: readonly BuiltDraft[]): Promise<{ id: string; b: BuiltDraft; fresh: boolean }[]> {
  const res = await upsertDrafts(userId, built.map((b) => b.draft));
  const fresh = new Set([...res.created, ...res.updated]);
  const out: { id: string; b: BuiltDraft; fresh: boolean }[] = [];
  for (const b of built) {
    const id = res.ids.get(b.draft.dedupeKey);
    if (!id) continue;
    if (fresh.has(id) && b.reasons.length) await setItemStatus(userId, id, "retired", { from: ["verifying"], reason: b.reasons.join("; ") });
    out.push({ id, b, fresh: fresh.has(id) });
  }
  return out;
}

// §3 Authors

/** A task an author's reducer writes drafts for and sends to the blind check; `reask` = its `:r1`. */
async function authorOutcome<I>(ctx: ReduceContext, task: TaskRecord<I>, built: { drafts: BuiltDraft[]; warnings: string[] }, reask: NewTask | null): Promise<ReduceOutcome> {
  const written = await writeDrafts(ctx.userId, built.drafts);
  const fresh = written.filter((w) => w.fresh);
  const verifying = fresh.filter((w) => !w.b.reasons.length);
  const rejected = fresh.filter((w) => w.b.reasons.length).length;
  const checks: NewTask[] = planCheckTasks({ key: task.key, priorityClass: task.priorityClass, priority: task.priority }, verifying.map((w) => ({ itemId: w.id, family: w.b.checkFamily })))
    .map((t) => ({ ...t, input: { ...t.input } }));
  const own = [...checks, ...(reask ? [reask] : [])];
  const loop = await familyLoop(ctx, task, own);
  return outcome([...built.warnings, ...loop.warnings], [...own, ...loop.followUps], { drafts: written.length, verifying: verifying.length, rejected, unsuitable: loop.unsuitable });
}

async function reduceQuick(ctx: ReduceContext, task: TaskRecord<QuickTaskInput>, parsed: QuickReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return outcome([]);
  const input = task.input;
  const [keyMap, facts, sets] = await Promise.all([readKeyMap(task.id), DB_ITEM_READS.facts(ctx.userId, input.factIds), DB_ITEM_READS.sets(ctx.userId, input.setIds)]);
  const c = await draftContext(ctx, task, [input.lectureId], facts, sets, [...input.studyIds, ...input.coreIds]);
  if (!c) return outcome([`author_quick: lecture ${input.lectureId} is gone`]);
  const own = await ownRowsOf(ctx.userId, facts);
  const built = await paced(ctx, quickDraftSteps(parsed, input, keyMap, own.size ? { ...c, ownRows: own } : c));
  for (const p of persistedAlts(parsed.cues, keyMap, built.drafts, c)) await persistAccept(ctx.userId, p.factId, p.form);   // [P9h6, S3]
  return authorOutcome(ctx, task, built, reaskTask(task, keyMap, built.answered));
}

/** The call's T3 facts with a spaced row of their own (only the attachment focus makes one: an `add` row, also one released
 *  answered, whatever its marker): one flat read, none for a call without a T3 fact. */
async function ownRowsOf(userId: string, facts: readonly ItemFact[]): Promise<Set<string>> {
  const t3 = facts.filter((f) => f.tier === "T3").map((f) => f.id);
  if (!t3.length) return new Set();
  const rows = await prisma.conceptMemory.findMany({ where: { userId, unitKind: "fact", unitId: { in: t3 }, sweepOnly: false }, select: { unitId: true } });
  return new Set(rows.map((r) => r.unitId));
}

/** [P9h6, run 12's S3 (ACC12-7)] A page-verified ALT form joins its fact's ACCEPT (`team-item-keys.ts › persistedAlts`): CAS on the
 *  fact's version like `joinAccept`, the fact only — a live cue's secret is never rewritten; a form already there (any case) is none. */
async function persistAccept(userId: string, factId: string, form: AcceptForm): Promise<void> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const f = await prisma.conceptFact.findFirst({ where: { id: factId, userId }, select: { accept: true, version: true } });
    const list = f ? parseJson<AcceptForm[]>(f.accept, []) : null;
    if (!f || !list || list.some((a) => a.form.toLowerCase() === form.form.toLowerCase())) return;
    if ((await prisma.conceptFact.updateMany({ where: { id: factId, userId, version: f.version }, data: { accept: JSON.stringify([...list, form]), version: { increment: 1 } } })).count) return;
  }
}

async function reduceClosed(ctx: ReduceContext, task: TaskRecord<ClosedTaskInput>, parsed: ClosedReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return outcome([]);
  const [keyMap, scope] = await Promise.all([readKeyMap(task.id), closedTargets(DB_ITEM_READS, ctx.userId, task.input)]);
  const c = await draftContext(ctx, task, scope.targets.map((t) => t.fact.lectureId), [...scope.facts.values()], [], []);
  if (!c) return outcome(["author_closed: its lectures are gone"]);
  const built = await paced(ctx, closedDraftSteps(parsed, scope.targets, keyMap, c));
  return authorOutcome(ctx, task, built, reaskTask(task, keyMap, built.answered));
}

/** A flash call that finally failed (twice the format, or its retries) is re-run once on pro. */
async function onceOnPro<I>(_ctx: ReduceContext, task: TaskRecord<I>): Promise<ReduceOutcome> {
  // [2026-11-28] a composer with nothing left to write (`concept-team-types.ts › NothingToWriteError`): „pro“ would find the same nothing
  const stored = await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { error: true } });
  if (stored?.error === TEAM_TASK_ERRORS.nothingLeft) return { status: "degraded", followUps: [], warnings: [`${task.role} ${task.key}: nothing left to write — no re-run`] };
  const rerun = proRerunTask(task);
  if (!rerun) return { status: "degraded", followUps: [], warnings: [`${task.role} failed on pro — its drafts stay unwritten or verifying`] };
  return { status: "degraded", followUps: [rerun], warnings: [`${task.role} failed on flash — one pro re-run`] };
}

/**
 * [owner, 2026-10-19] A first-question chunk that timed out (`concept-team-dag.ts › splitsOnTimeout`: failed at its first
 * timeout) is written again in two halves (`› halfKey`), never re-run on „pro“: its facts split in order; a set, brief
 * or core rides with its concept's facts, else the second half (a chunk of rides alone splits them in order). [bug sweep
 * #46] One fact with its own concept's rides cannot split (its one „half“ is the chunk again, `:h0` after `:h0` up to the
 * run's call cap; a core apart from its sole core fact would ask that fact twice): null, its one pro re-run.
 */
async function quickHalves(ctx: ReduceContext, task: TaskRecord<QuickTaskInput>): Promise<ReduceOutcome | null> {
  if (!splitsOnTimeout(task)) return null;
  const row = await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { error: true } });
  if (row?.error !== TEAM_TASK_ERRORS.timeout) return null;
  const i = task.input;
  const [facts, sets] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId: ctx.userId, id: { in: i.factIds } }, select: { id: true, conceptId: true } }),
    i.setIds.length ? prisma.conceptFactSet.findMany({ where: { userId: ctx.userId, id: { in: i.setIds } }, select: { id: true, conceptId: true } }) : [],
  ]);
  const conceptOf = new Map([...facts, ...sets].map((r) => [r.id, r.conceptId]));
  const cut = Math.ceil(i.factIds.length / 2);
  const halves: QuickTaskInput[] = [i.factIds.slice(0, cut), i.factIds.slice(cut)].map((factIds) => ({ lectureId: i.lectureId, factIds, setIds: [], studyIds: [], coreIds: [] }));
  const first = new Set(halves[0].factIds.map((id) => conceptOf.get(id)));
  const rides = [...i.setIds.map((id) => ["setIds", id, conceptOf.get(id)] as const), ...i.studyIds.map((id) => ["studyIds", id, id] as const), ...i.coreIds.map((id) => ["coreIds", id, id] as const)];
  rides.forEach(([field, id, conceptId], j) => halves[(i.factIds.length ? first.has(conceptId) : j < Math.ceil(rides.length / 2)) ? 0 : 1][field].push(id));
  const followUps: NewTask[] = halves.filter((h) => h.factIds.length + h.setIds.length + h.studyIds.length + h.coreIds.length > 0).map((input, k) => ({
    key: halfKey(task.key, k), role: "author_quick", ...(task.tier ? { tier: task.tier } : {}), ...(task.groupKey ? { groupKey: task.groupKey } : {}),
    priorityClass: task.priorityClass, priority: task.priority, input: { ...input },
  }));
  if (followUps.length < 2) return null;
  return { status: "degraded", followUps, warnings: [`${task.key} timed out — written again in ${followUps.length} half chunk(s)`] };
}

export const quickReducer: TeamRoleReducer<QuickTaskInput, QuickReply> = {
  reduce: reduceQuick, onFailed: async (ctx, task) => failedInFamily(ctx, task, (await quickHalves(ctx, task)) ?? (await onceOnPro(ctx, task))),
};
export const closedReducer: TeamRoleReducer<ClosedTaskInput, ClosedReply> = {
  reduce: reduceClosed,
  onFailed: async (ctx, task) => failedInFamily(ctx, task, { status: "degraded", followUps: [], warnings: [`author_closed ${task.key} failed — its targets wait for the next night`] }),
};

// §4 Item check

/** The check note on an item (`ConceptItem.checkNote`): per lens or mode its outcome, the check tasks. */
export interface CheckNote { purpose: string; results: Record<string, { ok: boolean; reason: string | null; lectureOnly?: boolean }>; taskIds: string[] }

/** One lens or mode's outcome merged into the item's note by CAS (the two option lenses may land together). */
async function mergeNote(userId: string, itemId: string, purpose: string, lens: string, v: CheckVerdict, taskId: string): Promise<{ note: CheckNote; status: string } | null> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const row = await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { checkNote: true, version: true, status: true } });
    if (!row) return null;
    const prev = parseJson<CheckNote | null>(row.checkNote, null);
    const note: CheckNote = {
      purpose, results: { ...(prev?.purpose === purpose ? prev.results : {}), [lens]: { ok: v.ok, reason: v.reason, ...(v.lectureOnly ? { lectureOnly: true } : {}) } },
      taskIds: [...new Set([...(prev?.purpose === purpose ? prev.taskIds : []), taskId])],
    };
    const cas = await prisma.conceptItem.updateMany({ where: { id: itemId, userId, version: row.version }, data: { checkNote: JSON.stringify(note), checkTaskId: taskId, version: { increment: 1 } } });
    if (cas.count) return { note, status: row.status };
  }
  return null;
}

/** A draft's verdict: rejected at once by any lens; live (or holdout) once every lens it needs passed. */
async function applyDraft(ctx: ReduceContext, task: TaskRecord<ItemCheckTaskInput>, item: StoredItem, v: CheckVerdict): Promise<"live" | "retired" | "waiting" | "skipped"> {
  const lens = task.input.mode === "options" ? task.input.lens ?? "context" : task.input.mode;
  const merged = await mergeNote(ctx.userId, item.id, "draft", lens, v, task.id);
  if (!merged || merged.status !== "verifying") return "skipped";
  const results = Object.values(merged.note.results);
  if (results.some((r) => !r.ok)) {
    return (await setItemStatus(ctx.userId, item.id, "retired", { from: ["verifying"], reason: results.filter((r) => !r.ok).map((r) => r.reason).join("; ") })) ? "retired" : "skipped";
  }
  if (task.input.mode === "options" && !(merged.note.results.context && merged.note.results.world)) return "waiting";
  const status: ItemStatus = item.holdout ? "holdout" : "live";
  return (await setItemStatus(ctx.userId, item.id, status, { from: ["verifying"], lectureOnly: !!merged.note.results.world?.lectureOnly })) ? "live" : "skipped";
}

/** The equivalence of „Ich meinte das“ (book §5.3.5–§5.3.6): FITS exactly the key → his string joins
 *  ACCEPT (verified_equiv) on the fact and its reverse cues, after the module-wide screen (check 9);
 *  a string naming another node X → the attempt records X as its confusion. The flag is resolved. */
async function applyEquivalence(ctx: ReduceContext, task: TaskRecord<ItemCheckTaskInput>, item: StoredItem, v: CheckVerdict, keyMap: Readonly<Record<string, string>>): Promise<string> {
  const s = item.secret;
  const answer = await DB_ITEM_READS.meantAnswer(ctx.userId, item.id, task.input.attemptId);
  if (s?.family !== "reverse_cue" || !answer) return "none";
  let result = "none";
  if (v.ok) {
    const fact = (await DB_ITEM_READS.facts(ctx.userId, [s.key.ownerId]))[0];
    const screen = screenAcceptForms({ label: s.key.label, own: new Set([s.key.ownerId, ...(fact ? [fact.conceptId] : [])]) }, [{ form: answer, origin: "verified_equiv" }], await DB_ITEM_READS.lexicon(ctx.userId, item.moduleCode));
    if (screen.kept.length && fact) { await joinAccept(ctx.userId, fact.id, fact.conceptId, screen.kept[0]); result = "joined"; } else result = "screened";
  } else {
    const own = keyLineOf(keyMap, s.key.ownerId);
    const other = v.fits.find((termId) => termId !== (own ? keyMap[own] : null) && /^(concept|fact|member):/.test(termId));
    const concept = !other ? null : other.startsWith("concept:") ? other.slice("concept:".length)
      : (await DB_ITEM_READS.facts(ctx.userId, [other.replace(/^(fact|member):/, "")]))[0]?.conceptId ?? null;
    if (concept && task.input.attemptId) await prisma.conceptAttempt.updateMany({ where: { id: task.input.attemptId, userId: ctx.userId, confusedWith: null }, data: { confusedWith: concept } });
    result = concept ? "other" : "none";
  }
  await prisma.conceptItemFlag.updateMany({
    where: { userId: ctx.userId, itemId: item.id, kind: { in: ["meant_that", "equivalence"] }, status: "open", ...(task.input.attemptId ? { attemptId: task.input.attemptId } : {}) },
    data: { status: "resolved", resolvedAt: ctx.now, resolution: JSON.stringify({ result, reason: v.reason, taskId: task.id }) },
  });
  return result;
}

/** A verified equivalent joins the fact's ACCEPT and every reverse cue of that fact (CAS each row). */
async function joinAccept(userId: string, factId: string, conceptId: string, form: AcceptForm): Promise<void> {
  const add = (list: AcceptForm[]) => (list.some((a) => a.form.toLowerCase() === form.form.toLowerCase()) ? null : [...list, form]);
  for (let t = 0; t < CAS_TRIES; t++) {
    const f = await prisma.conceptFact.findFirst({ where: { id: factId, userId }, select: { accept: true, version: true } });
    const next = f && add(parseJson<AcceptForm[]>(f.accept, []));
    if (!f || !next || (await prisma.conceptFact.updateMany({ where: { id: factId, userId, version: f.version }, data: { accept: JSON.stringify(next), version: { increment: 1 } } })).count) break;
  }
  const cues = await prisma.conceptItem.findMany({ where: { userId, conceptId, family: "reverse_cue", status: { notIn: ["retired"] } }, select: { id: true } });
  for (const { id } of cues) {
    for (let t = 0; t < CAS_TRIES; t++) {
      const row = await prisma.conceptItem.findFirst({ where: { id, userId }, select: { secret: true, version: true } });
      const s = parseJson<ItemSecret | null>(row?.secret, null);
      const next = s?.family === "reverse_cue" && s.key.ownerId === factId ? add(s.key.accept) : null;
      if (!row || !next || s?.family !== "reverse_cue") break;
      const cas = await prisma.conceptItem.updateMany({ where: { id, userId, version: row.version }, data: { secret: JSON.stringify({ ...s, key: { ...s.key, accept: next } }), version: { increment: 1 } } });
      if (cas.count) break;
    }
  }
}

async function reduceCheck(ctx: ReduceContext, task: TaskRecord<ItemCheckTaskInput>, parsed: CheckReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return outcome([]);
  const input = task.input, warnings: string[] = [];
  const [keyMap, stored] = await Promise.all([readKeyMap(task.id), DB_ITEM_READS.items(ctx.userId, input.itemIds)]);
  const items = new Map(stored.map((i) => [i.id, i]));
  const solveFacts = input.mode === "solve" ? new Map((await DB_ITEM_READS.facts(ctx.userId, solveFactIds(stored, keyMap))).map((f) => [f.id, f])) : new Map<string, ItemFact>();
  // A night's check may span modules: each item is solved against its own module's lexicon; a
  // candidates verdict names the other terms that fit by their labels.
  const modules = input.mode === "options" ? [] : [...new Set(stored.map((i) => i.moduleCode))];
  const lexicons = new Map(await Promise.all(modules.map(async (m) => [m, await DB_ITEM_READS.lexicon(ctx.userId, m)] as const)));
  const labels = new Map<string, string>([
    ...[...lexicons.values()].flatMap((l) => l.terms.map((t) => [t.id, t.label] as const)),
    ...stored.flatMap((i) => (i.secret?.family === "reverse_cue" ? [[`key:${i.id}`, i.secret.key.label] as const] : [])),   // a key missing from the lexicon
  ]);
  const labelOf = (termId: string) => labels.get(termId);
  // [P9g, Could 1] The definitions of the units the solve call's facts name: a sibling naming a finer unit of the core's
  // own word is the same answer (`team-item-solve.ts › sameAnswerInside`). Code reads them; the CONTEXT never shows them.
  const defs = input.mode === "solve" ? await unitDefinitions(DB_ITEM_READS, ctx.userId, [...lexicons.values()].flatMap((l) => l.terms), [...solveFacts.values()].map((f) => f.value),
    new Set(stored.flatMap((i) => (i.conceptId ? [i.conceptId] : [])))) : [];
  // P9e Should 1 (a): the key's own classes (its unit, a list's unit naming it) are no rival.
  const keyed = input.mode === "candidates" ? stored.flatMap((i) => (i.secret?.family === "reverse_cue" ? [{ i, key: i.secret.key }] : [])) : [];
  const memberIds = [...new Set(keyed.flatMap(({ i, key }) => keyMemberTerms(key.label, lexicons.get(i.moduleCode)?.terms ?? []).map((t) => t.ownerId)))];
  const unitOfMember = new Map(memberIds.length ? (await DB_ITEM_READS.facts(ctx.userId, memberIds)).map((f) => [f.id, f.conceptId] as const) : []);
  // [P9h5, X5] An alias-list term naming the key and its unit's twins are its classes too (`concept-twin-names.ts › twinClassTerms`):
  // run 11 retired R10 for the member „Konversionsstörungen/ dissoziative …“ beside its key, R1 and R15 for „Holy Seven“, the twin of
  // the key's unit „Holy 7 nach Alexander“. The module's units and their facts are read once per call.
  const units = new Map(await Promise.all([...new Set(keyed.map(({ i }) => i.moduleCode))].map(async (m) => {
    const terms = lexicons.get(m)?.terms ?? [];
    return [m, twinUnitsFrom(terms, await DB_ITEM_READS.conceptFacts(ctx.userId, terms.filter((t) => t.ownerKind === "concept").map((t) => t.ownerId)))] as const;
  })));
  const classes = new Map(keyed.map(({ i, key }) => [i.id, new Set([...keyClassTerms(key.label, i.conceptId, lexicons.get(i.moduleCode)?.terms ?? [], unitOfMember),
    ...twinClassTerms(key, i.conceptId, lexicons.get(i.moduleCode)?.terms ?? [], units.get(i.moduleCode) ?? [], plainNameKey)])]));
  const counts: Record<string, number> = {};
  const bump = (k: string) => { counts[k] = (counts[k] ?? 0) + 1; };
  const answered = new Set<string>();
  for (const r of parsed.results) {
    const item = keyMap[r.key] ? items.get(keyMap[r.key]) : undefined;
    if (!item) { warnings.push(`RESULT ${r.key}: no such item in this call`); continue; }
    answered.add(r.key);
    const v = input.mode === "candidates" ? judgeCandidates(r, item, keyMap, labelOf, { purpose: input.purpose, lexicon: lexicons.get(item.moduleCode), classes: classes.get(item.id) })
      : input.mode === "solve" ? judgeSolve(r, item, keyMap, solveFacts, lexicons.get(item.moduleCode), defs) : judgeOptions(r, item, keyMap, r.key, input.lens ?? "context");
    if (input.purpose === "draft") bump(await applyDraft(ctx, task, item, v));
    else if (input.purpose === "equivalence") {
      bump(`equivalence_${await applyEquivalence(ctx, task, item, v, keyMap)}`);
    } else {
      await mergeNote(ctx.userId, item.id, input.purpose, input.mode === "options" ? input.lens ?? "context" : input.mode, v, task.id);
      if (input.purpose === "key_recheck" && !v.ok && (await setItemStatus(ctx.userId, item.id, "suspended", { from: ["live"], reason: `key_recheck: ${v.reason}` }))) bump("suspended");
      bump(v.ok ? "confirmed" : "failed");
    }
  }
  const reask = reaskTask(task, keyMap, answered);
  const own = reask ? [reask] : [];
  const loop = input.purpose === "draft" ? await familyLoop(ctx, task, own) : { followUps: [], unsuitable: 0, warnings: [] };
  return outcome([...warnings, ...loop.warnings], [...own, ...loop.followUps], { ...counts, unsuitable: loop.unsuitable });
}

/** [owner, 2026-10-20] A blind check of drafts that timed out (`concept-team-dag.ts › splitsOnTimeout`: ≥ 2 items, failed at its first
 *  timeout) checks its items again in two halves (`› halfKey`, in order; a half that times out is halved again), never on „pro“. */
async function checkHalves(task: TaskRecord<ItemCheckTaskInput>): Promise<ReduceOutcome | null> {
  if (!splitsOnTimeout(task)) return null;
  const row = await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { error: true } });
  if (row?.error !== TEAM_TASK_ERRORS.timeout) return null;
  const ids = task.input.itemIds, cut = Math.ceil(ids.length / 2);
  const followUps: NewTask[] = [ids.slice(0, cut), ids.slice(cut)].map((itemIds, k) => ({ key: halfKey(task.key, k), role: "item_check", ...(task.tier ? { tier: task.tier } : {}),
    ...(task.groupKey ? { groupKey: task.groupKey } : {}), priorityClass: task.priorityClass, priority: task.priority, input: { ...task.input, itemIds } }));
  return { status: "degraded", followUps, warnings: [`${task.key} timed out — its ${ids.length} drafts checked again in two halves`] };
}

export const itemCheckReducer: TeamRoleReducer<ItemCheckTaskInput, CheckReply> = {
  reduce: reduceCheck,
  onFailed: async (ctx, task) => {
    const out = (await checkHalves(task)) ?? (await onceOnPro(ctx, task));
    return task.input.purpose === "draft" ? failedInFamily(ctx, task, out) : out;
  },
};
