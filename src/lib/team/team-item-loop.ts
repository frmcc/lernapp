// The item roles' rejection loop (book §5.3.5, K-R8; split from `team-item-reducers.ts` along the size cap in P9f): a
// lecture's quick author families loop once when their last member finishes — one re-author with the reasons, a second
// rejection marks the form unsuitable — and [P9f Should 4] once the run's item work is done, the redo round included,
// every studied row without a live item is named (`concept-item-rows.ts › rowsWithoutLiveItem`). The reducers
// (`team-item-reducers.ts`) call `familyLoop` and `failedInFamily`. [P9h2, call 1] A Kern whose core item dies is served by a
// live card on its core facts (`team-item-standin.ts`): booked at the kill and swept at the end. Suite: teamitemsio.
// SECTIONS (grep "^// §"):
//   §1 The loop · §2 The end of the item work
import { prisma } from "@/lib/db";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord } from "@/lib/concepts/concept-team-types";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { markUnsuitable } from "@/lib/concepts/concept-items-store";
import { rowsWithoutLiveItem } from "@/lib/concepts/concept-item-rows";
import { DB_ITEM_READS, forwardMayStandIn, type ClosedTaskInput, type QuickTaskInput, type StoredItem } from "@/lib/quiz/team-items-reads";
import {
  authorFamilyOf, dedupePrefix, isRedoFamily, keyBoundReverse, loopFamilies, planRejections, rejectedOf, unplanned, waveOrigin, type Rejected,
} from "@/lib/team/team-item-acceptance";
import { a1Lines, bookCoreStandIn, coreForwardsOf, sweepStandIns } from "@/lib/team/team-item-standin";

// §1 The loop

/**
 * K-R8 (`team-item-acceptance.ts › planRejections`): each rejected draft's count of rejections for its
 * form and ref (retired rows `q|c:<form>:<ref>:*` with a reason, this one included); the closed
 * re-authors read their original targets from the drafts' author tasks; the forms rejected twice are
 * marked unsuitable on their facts. [P9h2, call 1] Then every dead core (`deadCores`) books its stand-in, in any run
 * (`team-item-standin.ts › bookCoreStandIn`: replayed on run 7's DB, its redo round books L41 for ART), and a first round's core redo asks
 * A1's forward when no card stands in yet (`› coreForwardsOf`); each says so in a `KERN_CORE` line.
 */
async function rejectionLoop(userId: string, origin: Pick<TaskRecord<unknown>, "key" | "priorityClass" | "priority">, rejected: readonly Rejected[]): Promise<{ followUps: NewTask[]; unsuitable: number; warnings: string[] }> {
  if (!rejected.length) return { followUps: [], unsuitable: 0, warnings: [] };
  const counted = [];
  for (const r of rejected) {
    counted.push({ ...r, count: await prisma.conceptItem.count({ where: { userId, dedupeKey: { startsWith: dedupePrefix(r.dedupeKey) ?? r.dedupeKey }, status: "retired", rejectReason: { not: null } } }) });
  }
  const authorIds = [...new Set(rejected.flatMap((r) => (r.role === "author_closed" && r.authorTaskId ? [r.authorTaskId] : [])))];
  const authors = authorIds.length ? await prisma.conceptTask.findMany({ where: { id: { in: authorIds }, userId }, select: { id: true, input: true } }) : [];
  const cores = isRedoFamily(origin.key) ? [] : rejected.filter((r) => r.form === "core").map((r) => r.ref);
  const plan = planRejections(counted, origin, new Map(authors.map((a) => [a.id, parseJson<ClosedTaskInput>(a.input, { targets: [] })])), await standInsOf(userId, origin.key, rejected),
    await coreForwardsOf(userId, cores));
  let unsuitable = 0;
  for (const u of plan.unsuitable) if (await markUnsuitable(userId, u.factId, u.form)) unsuitable++;
  const warnings: string[] = [];
  for (const kern of plan.deadCores) { const b = await bookCoreStandIn(userId, kern); if (b.line) warnings.push(b.line); }
  return { followUps: plan.followUps, unsuitable, warnings: [...warnings, ...(await a1Lines(userId, plan.a1))] };
}

/** P9e Should 1 (e): the facts whose reverse died for its key (`keyBoundReverse`) a forward card may ask
 *  (`forwardMayStandIn`) and no forward draft asked yet (`q:forward:<fact>:`). */
async function standInsOf(userId: string, originKey: string, rejected: readonly Rejected[]): Promise<Set<string>> {
  const refs = [...new Set(rejected.filter((r) => keyBoundReverse(r, originKey)).map((r) => r.ref))];
  if (!refs.length) return new Set();
  const out = new Set<string>();
  for (const f of await DB_ITEM_READS.facts(userId, refs)) {
    if (!f.teachable || !forwardMayStandIn(f, true)) continue;
    if (!(await prisma.conceptItem.count({ where: { userId, dedupeKey: { startsWith: `q:forward:${f.id}:` } } }))) out.add(f.id);
  }
  return out;
}

/** Task states that are still to finish (`parked` resumes by itself). */
const OPEN_TASK = ["queued", "parked", "running", "reducing"];

/**
 * P9d Should 1: the rejection loop of a lecture's first quick authors (`team-item-acceptance.ts ›
 * loopFamilies`) runs once, when the last of them — each with its `:r1` and `:pro` re-runs and all
 * their blind checks — finishes: one re-author per lecture then carries the reasons of both check
 * modes (the live run planned up to five per lecture, 69 % of its item tokens). A closed author and a
 * redo round loop alone. `self`: the task reducing or failing now; `pending`: the follow-ups it is
 * about to enqueue (a member among them keeps it open). The rejections are the families' retired
 * drafts with a reason that no re-author of the run carries yet (`› unplanned`: a chunk the settle
 * adds later loops on its own); the origin is the first author among them, made unique against the
 * run's earlier re-authors (`› waveOrigin`, review P9D-COR-4: a later wave never reuses a key the
 * queue holds). Two members reducing at the same instant may both wait: their drafts then stay
 * retired without a re-author, never a wrong one. `open`: a member of the families is still to finish.
 */
async function loopOnce(ctx: ReduceContext, self: Pick<TaskRecord<unknown>, "id" | "key" | "priorityClass" | "priority">, pending: readonly NewTask[]): Promise<{ followUps: NewTask[]; unsuitable: number; warnings: string[]; open?: boolean }> {
  const none = { followUps: [], unsuitable: 0, warnings: [] };
  const base = authorFamilyOf(self.key);
  const quick = base.startsWith("qa:") && !isRedoFamily(base)
    ? (await prisma.conceptTask.findMany({ where: { runId: ctx.run.id, userId: ctx.userId, role: "author_quick" }, select: { key: true, input: true } }))
      .map((q) => ({ key: q.key, input: parseJson<Partial<QuickTaskInput>>(q.input, {}) }))
    : [];
  const bases = loopFamilies(base, quick.map((q) => ({ key: q.key, lectureId: q.input.lectureId ?? null })));
  if (pending.some((t) => bases.has(authorFamilyOf(t.key)))) return { ...none, open: true };
  const family = (await prisma.conceptTask.findMany({
    where: { runId: ctx.run.id, userId: ctx.userId, OR: [...bases].flatMap((b) => [{ key: b }, { key: { startsWith: `${b}:` } }, { key: { startsWith: `chk:${b}:` } }]) },
    select: { id: true, key: true, role: true, status: true, priorityClass: true, priority: true },
  })).filter((t) => bases.has(authorFamilyOf(t.key)));
  if (family.some((t) => t.id !== self.id && OPEN_TASK.includes(t.status))) return { ...none, open: true };
  const authors = new Map(family.filter((t) => t.role === "author_quick" || t.role === "author_closed").map((t) => [t.id, t.key]));
  const retired = authors.size ? await prisma.conceptItem.findMany({
    where: { userId: ctx.userId, authorTaskId: { in: [...authors.keys()] }, status: "retired", rejectReason: { not: null } },
    select: { id: true, dedupeKey: true, text: true, lectureId: true, authorTaskId: true, targets: true, rejectReason: true },
  }) : [];
  if (!retired.length) return none;
  // A first round's drafts a re-author of the run already carries plan nothing again; a redo round's own
  // rejections (the same ref and form as the draft its input carries) always reach `planRejections`.
  const round = isRedoFamily(base);
  const redos = round ? [] : (await prisma.conceptTask.findMany({
    where: { runId: ctx.run.id, userId: ctx.userId, OR: [{ key: { startsWith: "qa:redo:" } }, { key: { startsWith: "cl:redo:" } }] }, select: { key: true, role: true, input: true },
  })).filter((t) => isRedoFamily(authorFamilyOf(t.key)));
  // A forward standing in for a key-bound reverse (`from`) carries that reverse too (P9e).
  const carried = redos.flatMap((t) => (parseJson<{ redo?: { ref: string; form: string; from?: string }[] }>(t.input, {}).redo ?? [])
    .flatMap((r) => [r.form, ...(r.from ? [r.from] : [])].map((form) => ({ ref: r.ref, form, role: t.role === "author_closed" ? "author_closed" as const : "author_quick" as const }))));
  const all = retired.flatMap((i) => {
    const r = rejectedOf({ ...i, targets: parseJson<StoredItem["targets"]>(i.targets, { facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null }) }, i.rejectReason ?? "");
    return r ? [r] : [];
  });
  const rejected = round ? all : unplanned(all, carried);
  const first = [...new Set(rejected.map((r) => authorFamilyOf(authors.get(r.authorTaskId ?? "") ?? "")))].filter(Boolean).sort()[0] ?? base;
  const at = family.find((t) => t.key === first) ?? { priorityClass: self.priorityClass, priority: self.priority };
  const origin = { key: waveOrigin(first, new Set(redos.map((t) => authorFamilyOf(t.key)))), priorityClass: at.priorityClass, priority: at.priority };
  return rejectionLoop(ctx.userId, origin, rejected);
}

/** A family member that finally failed without a pro re-run still closes its family (`familyLoop`). */
export async function failedInFamily(ctx: ReduceContext, task: TaskRecord<unknown>, out: ReduceOutcome): Promise<ReduceOutcome> {
  if (out.followUps.length) return out;
  const loop = await familyLoop(ctx, task, []);
  return { ...out, followUps: loop.followUps, warnings: [...out.warnings, ...loop.warnings] };
}

// §2 The end of the item work

/** The roles whose tasks are a run's item work: the quick and closed authors, their blind checks. */
const ITEM_ROLES = ["author_quick", "author_closed", "item_check"];

/**
 * [P9f Should 4] The rejection loop of `self`'s families (`loopOnce`), then, when it plans no re-author and no other
 * item task of the run is open (`pending`: the follow-ups `self` is about to enqueue — a check among them keeps the
 * work open), the run's item work is done, the redo round included: every unmuted T1/T2 row of the lectures its quick
 * authors asked that no live item serves is named in the warnings (`concept-item-rows.ts › rowsWithoutLiveItem`) —
 * the fourth run's AB0 core, „4 Arten“ set row, Rh rule and „AIDS-definierende Malignome“ had drafts, all retired,
 * and nothing said so. Only for the lectures whose first questions the run asked (`quickFollowUps`' calls, any class
 * but the night's: the item preview runs them in a run of its own); a night's quick calls ask a few rows, never all.
 * The run's last item task names them, so they come exactly once. [P9h2, call 1] The loop's `KERN_CORE` lines come on every
 * path; before the rows are named, a Kern of those lectures whose core died earlier, or whose core item's check never
 * finished, books its stand-in (`team-item-standin.ts › sweepStandIns`): run 7's ART row leaves the list (9 → 8 rows).
 */
export async function familyLoop(ctx: ReduceContext, self: Pick<TaskRecord<unknown>, "id" | "key" | "priorityClass" | "priority">, pending: readonly NewTask[]): Promise<{ followUps: NewTask[]; unsuitable: number; warnings: string[] }> {
  const loop = await loopOnce(ctx, self, pending);
  const out = { followUps: loop.followUps, unsuitable: loop.unsuitable, warnings: loop.warnings };
  if (loop.open || loop.followUps.length || pending.some((t) => ITEM_ROLES.includes(t.role))) return out;
  const open = await prisma.conceptTask.count({ where: { runId: ctx.run.id, userId: ctx.userId, id: { not: self.id }, role: { in: ITEM_ROLES }, status: { in: OPEN_TASK } } });
  if (open) return out;
  const first = await prisma.conceptTask.findMany({ where: { runId: ctx.run.id, userId: ctx.userId, role: "author_quick", priorityClass: { not: PRIORITY_CLASS.night } }, select: { input: true } });
  const lectures = [...new Set(first.flatMap((q) => parseJson<Partial<QuickTaskInput>>(q.input, {}).lectureId ?? []))];
  const swept = await sweepStandIns(ctx.userId, lectures);
  return { ...out, warnings: [...out.warnings, ...swept, ...(await rowsWithoutLiveItem(ctx.userId, lectures)).map((w) => `items done: ${w}`)] };
}
