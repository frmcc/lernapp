// The depth roles' rejection loop (book §5.3.5, K-R8, K-P4): a slot's re-author, the pro check of a slot rejected
// twice, and the same loop for the drafts the blind item check rejects. Split from team-depth-reducers.ts. Suite: teamdepthio.
// SECTIONS (grep "^// §"):
//   §1 Re-author · §2 Escalation · §3 Blind rejections
import { prisma } from "@/lib/db";
import type { ItemTargets } from "@/lib/concepts/concept-item-types";
import type { NewTask, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { markUnsuitable, setItemStatus } from "@/lib/concepts/concept-items-store";
import { GROUP, UPLOAD_PRIORITY, taskKey } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { depthPrefix, relearnPrefix, type DepthTaskInput } from "@/lib/quiz/team-depth-reads";

/**
 * Code decides every step of the loop, never a model: a depth slot's first rejection — by the
 * authoring checks at write time (`team-depth-reducers.ts › depthReducer`) or by the blind check
 * (`withDepthLoop` around the item check's reducer) — gets ONE re-author with the rejected version
 * shown as REJECTED (`depthRedoTask`); its second sends the better draft the blind check alone
 * rejected to ONE pro check (`escalate`) while the selector serves the core recall; a relearn
 * statement rejected twice marks its fact's form unsuitable, and a relearn target is never
 * re-authored the same study day (`team-depth-reducers.ts › relearnCarryOver` owes it to the next).
 * Rejections are counted in the bank (a prefix's retired drafts with a reason); every write is a
 * CAS or an idempotent create.
 */

// §1 Re-author

/** A fresh rejected draft with its form's rejection count so far, this one included. */
export interface CountedRejection { prefix: string; ref: string; itemId: string; count: number }
/** The task a re-author or an escalation takes its class and priority (and slots) from. */
export type AuthorOrigin<I> = Pick<TaskRecord<I>, "key" | "role" | "priorityClass" | "priority" | "input">;

/**
 * The re-author of a depth task's rejected slots (K-R8): ONE `da:redo:<task key>` (group depth, the
 * task's class and priority; an `:r1`'s is `da:redo:<base>:r`, never itself an `:r1`) with every
 * slot rejected for the first time (`count` 1), as it was asked. Null when none is owed.
 */
export function depthRedoTask(origin: AuthorOrigin<DepthTaskInput>, rejected: readonly CountedRejection[]): NewTask<DepthTaskInput> | null {
  const again = new Set(rejected.filter((r) => r.count < 2).map((r) => r.ref));
  const slots = origin.input.slots.filter((_, i) => again.has(`D${i + 1}`));
  if (!slots.length) return null;
  const r1 = /:r1$/.test(origin.key);
  return {
    key: taskKey("da", "redo", r1 ? origin.key.slice(0, -":r1".length) : origin.key, ...(r1 ? ["r"] : [])), role: "author_depth", groupKey: GROUP.depth,
    priorityClass: origin.priorityClass, priority: origin.priority, input: { slots: slots.map((s) => ({ ...s, forms: [...s.forms] })), mode: origin.input.mode },
  };
}

// §2 Escalation

/** Reasons only the blind check gives (book §5.3.5): a draft rejected for these alone passed code. */
const BLIND_REASON = /^(leak|compound|off_context|ambiguous|operation|answer|verdict):/;
/**
 * K-R8's escalation of a Kern deep slot rejected twice: the better of its drafts the blind check
 * alone rejected (fewest reasons, then newest) goes back to `verifying` for ONE pro solve check
 * (`chk:esc:<itemId>`, once per draft ever); until one passes, the selector serves the core recall.
 * Null when no such draft is left.
 */
export async function escalate(userId: string, origin: Pick<TaskRecord<unknown>, "priorityClass" | "priority">, prefix: string): Promise<NewTask | null> {
  const rows = await prisma.conceptItem.findMany({
    where: { userId, dedupeKey: { startsWith: prefix }, status: "retired", rejectReason: { not: null } }, orderBy: { updatedAt: "desc" }, select: { id: true, rejectReason: true },
  });
  const parts = (r: { rejectReason: string | null }) => (r.rejectReason ?? "").split("; ").filter(Boolean);
  for (const r of rows.filter((x) => parts(x).length && parts(x).every((p) => BLIND_REASON.test(p))).sort((a, b) => parts(a).length - parts(b).length)) {
    const key = taskKey("chk", "esc", r.id);
    if (await prisma.conceptTask.count({ where: { userId, key } })) continue;
    if (!(await setItemStatus(userId, r.id, "verifying", { from: ["retired"], reason: null }))) continue;
    return {
      key, role: "item_check", tier: "pro", groupKey: GROUP.check, priorityClass: origin.priorityClass, priority: origin.priority - UPLOAD_PRIORITY.checkBelow,
      input: { mode: "solve", itemIds: [r.id], purpose: "draft" },
    };
  }
  return null;
}

// §3 Blind rejections

const DEPTH_DRAFT_KEY = /^d:([^:]+):(\d+):([^:]+):(D\d+)$/;
const RELEARN_DRAFT_KEY = /^r:(statement|contrast):([^:]+):/;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/**
 * K-R8 for the depth roles' drafts the blind check rejected (book §5.3.5): the item check's reducer
 * retires them (`team-item-reducers.ts`, whose own loop covers the quick and closed authors); this
 * runs the depth loop on the drafts this check retired — a slot's first rejection → ONE re-author of
 * its author task's rejected slots (`depthRedoTask`, keyed by the check: `da:redo:<check key>`), its
 * second → ONE pro check of the better draft (`escalate`); a relearn statement's second → its fact's
 * form `statement` unsuitable (never a same-day re-author, K-P4). An escalation's own check
 * (`chk:esc:`) ends the loop: the slot waits for its next need. Idempotent (P2002, CAS).
 */
export async function blindRejections(userId: string, check: Pick<TaskRecord<unknown>, "id" | "key" | "priorityClass" | "priority" | "input">): Promise<{ followUps: NewTask[]; commits: Record<string, number> }> {
  const input = (check.input ?? {}) as { itemIds?: unknown; purpose?: unknown };
  const ids = strings(input.itemIds);
  if (input.purpose !== "draft" || !ids.length || check.key.startsWith("chk:esc:")) return { followUps: [], commits: {} };
  const rows = await prisma.conceptItem.findMany({
    where: { userId, id: { in: ids }, checkTaskId: check.id, status: "retired", rejectReason: { not: null }, OR: [{ dedupeKey: { startsWith: "d:" } }, { dedupeKey: { startsWith: "r:" } }] },
    select: { id: true, dedupeKey: true, targets: true },
  });
  const rejections = (prefix: string) => prisma.conceptItem.count({ where: { userId, dedupeKey: { startsWith: prefix }, status: "retired", rejectReason: { not: null } } });
  const firsts = new Map<string, CountedRejection[]>(), twice = new Set<string>();
  let unsuitable = 0;
  for (const r of rows) {
    const d = DEPTH_DRAFT_KEY.exec(r.dedupeKey);
    if (d) {
      const prefix = depthPrefix(d[1], Number(d[2])), count = await rejections(prefix);
      if (count >= 2) twice.add(prefix);
      else firsts.set(d[3], [...(firsts.get(d[3]) ?? []), { prefix, ref: d[4], itemId: r.id, count }]);
      continue;
    }
    const rl = RELEARN_DRAFT_KEY.exec(r.dedupeKey);
    const factId = parseJson<Partial<ItemTargets>>(r.targets, {}).facts?.[0];
    if (rl?.[1] === "statement" && factId && (await rejections(relearnPrefix("statement", rl[2]))) >= 2 && (await markUnsuitable(userId, factId, "statement"))) unsuitable++;
  }
  const followUps: NewTask[] = [];
  for (const [authorId, rejected] of firsts) {
    const author = await prisma.conceptTask.findFirst({ where: { id: authorId, userId, role: "author_depth" }, select: { priorityClass: true, priority: true, input: true } });
    const slots = author ? parseJson<Partial<DepthTaskInput>>(author.input, {}) : null;
    const redo = author && Array.isArray(slots?.slots) ? depthRedoTask({ key: check.key, role: "author_depth", priorityClass: author.priorityClass, priority: author.priority, input: slots as DepthTaskInput }, rejected) : null;
    if (redo) followUps.push({ ...redo, input: { ...redo.input } });
  }
  let escalated = 0;
  for (const prefix of twice) {
    const esc = await escalate(userId, check, prefix);
    if (esc) { followUps.push(esc); escalated++; }
  }
  return { followUps, commits: rows.length ? { depthRedo: followUps.length - escalated, escalated, unsuitable } : {} };
}

/** The item check's reducer with the depth loop after it (`blindRejections`); the registry's
 *  item_check entry wraps `team-item-reducers.ts › itemCheckReducer` with it. */
export function withDepthLoop<I, P>(base: TeamRoleReducer<I, P>): TeamRoleReducer<I, P> {
  return {
    ...base,
    reduce: async (ctx, task, parsed) => {
      const out = await base.reduce(ctx, task, parsed);
      if (task.reducedAt) return out;
      const loop = await blindRejections(ctx.userId, task);
      return loop.followUps.length || Object.keys(loop.commits).length
        ? { ...out, followUps: [...out.followUps, ...loop.followUps], commits: { ...(out.commits ?? {}), ...loop.commits } } : out;
    },
  };
}
