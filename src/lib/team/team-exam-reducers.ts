// The holdout author's code half (book §4.4 author_holdout, §5.4.8, §7.12; K-E2, SK12-12, SK12-20): each slot's block built into
// a draft by its family author's own builder, retagged as the mock's holdout, held against the bank, written and sent to the blind
// check. Suite: conceptmock.
// SECTIONS (grep "^// §"):
//   §1 Translation · §2 Drafts · §3 The reducer
import { prisma } from "@/lib/db";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import { setItemStatus, upsertDrafts, type ItemDraft } from "@/lib/concepts/concept-items-store";
import { planCheckTasks } from "@/lib/concepts/concept-item-dag";
import { holdoutDedupeKey } from "@/lib/concepts/concept-mocks";
import { trigramSimilarity } from "@/lib/concepts/concept-normalize";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import type { DepthReplyItem } from "@/lib/quiz/team-depth-io";
import type { DepthScope } from "@/lib/quiz/team-depth-reads";
import { reaskHoldout } from "@/lib/quiz/team-exam-io";
import { QUICK_FAMILIES, type HoldoutReply, type HoldoutReplyItem } from "@/lib/quiz/team-exam-parse";
import { DB_HOLDOUT_READS, holdoutScope, type BankStem, type HoldoutScope, type HoldoutSlot, type HoldoutTaskInput } from "@/lib/quiz/team-exam-reads";
import { DB_ITEM_READS, type CueForm } from "@/lib/quiz/team-items-reads";
import type { ClosedReplyItem, QuickCue } from "@/lib/quiz/team-items-parse";
import { closedDraftSteps } from "@/lib/team/team-item-closed";
import { quickDraftSteps } from "@/lib/team/team-item-drafts";
import { paced } from "@/lib/team/team-pace";
import { draftContext as itemDraftContext } from "@/lib/team/team-item-reducers";
import { depthDrafts, draftContext as depthDraftContext } from "@/lib/team/team-depth-reducers";

/**
 * Code builds, checks and decides every holdout draft (book §5.3.3, §5.3.5, §7.12), never a model:
 *   translation  each block of a slot the call showed becomes its family author's reply item in code's family (`HoldoutSlot.family`;
 *                a FAMILY the author changed is code's again, with a warning): a quick cue (`QuickCue`, key F#/S#), a closed item
 *                (`ClosedReplyItem`, key C#) or a deep item (`DepthReplyItem`, key D#, no steps) — the keys the call's keyMap holds.
 *   drafts       the family builders write them (`team-item-drafts.ts › quickDrafts`, `team-item-closed.ts › closedDrafts`,
 *                `team-depth-reducers.ts › depthDrafts`, over the two exported `draftContext` builders): every authoring check of
 *                the family applies. Each draft is retagged as the mock's holdout — dedupe key `holdoutDedupeKey(mockId, slotId)`,
 *                `holdout` true, `verifying`, author_holdout, concept_holdout_author, the slot's exam format — and rejected when
 *                its text echoes any item of its lecture that is not retired (word-trigram Jaccard ≥ `HOLDOUT_ECHO`, SK12-12;
 *                `HoldoutReads.echoBank`, not the prompt's 30). Neither that bank nor a deep slot's earlier questions hold
 *                this mock's own drafts, so a re-run never rejects its own.
 *   writes       `upsertDrafts` row by row; a fresh draft code rejected is retired with its reasons; the rest go to the blind
 *                check (`planCheckTasks`), whose pass makes them `holdout` (`team-item-reducers.ts › itemCheckReducer`).
 * A slot the reply left out is asked once more (`reaskHoldout`, the `:r1`); a rejected slot never is: no re-author and no
 * unsuitable mark for a holdout draft (K-E2 — the item check's loops count only practice drafts). Idempotent (`reducedAt`, D43).
 */

// §1 Translation

/** SK12-12: a holdout draft whose text shares this much (word-trigram Jaccard, `trigramSimilarity`) with a bank item echoes it. */
export const HOLDOUT_ECHO = 0.5;
/** A bank stem as a rejection reason quotes it. */
const ECHO_QUOTE = 80;

/** A slot's block in code's family: within the quick families any block carries over (the same TEXT, ALT and KEY_ALT); a single
 *  choice, a statement or a deep item only from a block of that family. Null when the block cannot be read so. */
function translate(item: HoldoutReplyItem, s: HoldoutSlot): { quick: QuickCue } | { closed: ClosedReplyItem } | { deep: DepthReplyItem } | null {
  if (QUICK_FAMILIES.has(s.family)) {
    if (!QUICK_FAMILIES.has(item.family)) return null;
    return { quick: { key: s.ref, form: s.family as CueForm, text: item.text, alt: item.alt, keyAlt: item.keyAlt, ...(s.family === "set" && item.keyAlts ? { keyAlts: item.keyAlts } : {}) } };
  }
  if (item.family !== s.family) return null;
  if (s.family === "deep") return { deep: { key: s.ref, form: item.form, operation: item.operation, angle: item.angle, ruleOut: item.ruleOut, elements: item.elements, text: item.text, steps: [] } };
  return { closed: { key: s.ref, format: s.family === "sc" ? "sc" : "statement", stem: item.stem, answer: item.answer, distractors: item.distractors, basis: item.basis,
    statement: item.statement, correction: item.correction } };
}

/** `bank_echo: <similarity> „<stem>“` when `text` echoes one of `bank` (the closest), else nothing. */
export function bankEcho(text: string, bank: readonly BankStem[]): string[] {
  let best: { sim: number; text: string } | null = null;
  for (const b of bank) {
    const sim = trigramSimilarity(text, b.text);
    if (sim >= HOLDOUT_ECHO && (!best || sim > best.sim)) best = { sim, text: b.text };
  }
  if (!best) return [];
  const stem = best.text.replace(/\s+/g, " ").replace(/;/g, ",").trim();
  return [`bank_echo: ${best.sim.toFixed(2)} „${stem.length > ECHO_QUOTE ? `${stem.slice(0, ECHO_QUOTE - 1)}…` : stem}“`];
}

// §2 Drafts

/** The depth scope without this mock's own drafts among a slot's earlier deep questions (`ConceptHistory.deep`, the near-duplicate
 *  check's `previous`): a re-run of the reduce never rejects the draft it wrote itself. Practice items and other mocks' stay. */
async function withoutOwnDrafts(userId: string, mockId: string, ds: DepthScope): Promise<DepthScope> {
  if (!ds.slots.length) return ds;
  const own = new Set((await prisma.conceptItem.findMany({ where: { userId, dedupeKey: { startsWith: holdoutDedupeKey(mockId, "") } }, select: { text: true } })).map((r) => r.text));
  return own.size ? { ...ds, slots: ds.slots.map((s) => ({ ...s, history: { ...s.history, deep: s.history.deep.filter((t) => !own.has(t)) } })) } : ds;
}

/** A slot's draft as its family builder wrote it, with the reasons code rejects it for and the family its blind check reads. */
interface SlotDraft { s: HoldoutSlot; draft: ItemDraft; reasons: string[]; checkFamily: ItemFamily }
type Asked = { s: HoldoutSlot; t: NonNullable<ReturnType<typeof translate>> };

/**
 * The family builders over the translated blocks: quick cues and closed items per lecture (each lecture's draft context names it,
 * so a key reads in that lecture's language), deep items in one call; `answered` = the slots a builder took a block for (a
 * draft or not).
 */
async function slotDrafts(ctx: ReduceContext, task: TaskRecord<HoldoutTaskInput>, scope: HoldoutScope, keyMap: Readonly<Record<string, string>>, asked: readonly Asked[]):
  Promise<{ drafts: SlotDraft[]; warnings: string[]; answered: Set<string> }> {
  const drafts: SlotDraft[] = [], warnings: string[] = [], answered = new Set<string>();
  const byRef = new Map(asked.map((a) => [a.s.ref, a.s]));
  const items = asked.filter((a) => "quick" in a.t || "closed" in a.t);
  const lectureIds = [...new Set(items.map((a) => a.s.lectureId))];
  const base = items.length ? await itemDraftContext(ctx, task, lectureIds, [...scope.facts.values()], [...scope.sets.values()], []) : null;
  if (items.length && !base) warnings.push(`author_holdout ${task.key}: the slots' lectures are gone`);
  if (base) {
    const rows = new Map((await Promise.all(lectureIds.map((id) => DB_ITEM_READS.lecture(ctx.userId, id)))).flatMap((l) => (l ? [[l.id, l] as const] : [])));
    for (const lectureId of lectureIds) {
      const c = { ...base, lecture: rows.get(lectureId) ?? base.lecture }, mine = items.filter((a) => a.s.lectureId === lectureId);
      const q = await paced(ctx, quickDraftSteps({ cues: mine.flatMap((a) => ("quick" in a.t ? [a.t.quick] : [])) }, scope.quick, keyMap, c));
      const k = await paced(ctx, closedDraftSteps({ items: mine.flatMap((a) => ("closed" in a.t ? [a.t.closed] : [])) }, scope.closedTargets, keyMap, c));
      warnings.push(...q.warnings, ...k.warnings);
      for (const ref of [...q.answered, ...k.answered]) { const s = byRef.get(ref); if (s) answered.add(s.key); }
      for (const b of [...q.drafts, ...k.drafts]) {
        const closed = b.form === "sc" || b.form === "statement";
        const s = mine.find((a) => ("closed" in a.t) === closed && a.s.unitId === b.ref)?.s;
        if (s) drafts.push({ s, draft: b.draft, reasons: b.reasons, checkFamily: b.checkFamily });
        else warnings.push(`author_holdout: a ${b.form} draft of ${b.ref} has no slot`);
      }
    }
  }
  const deep = asked.filter((a) => "deep" in a.t);
  if (deep.length && scope.mock) {
    const d = depthDrafts({ items: deep.flatMap((a) => ("deep" in a.t ? [a.t.deep] : [])) }, await withoutOwnDrafts(ctx.userId, scope.mock.id, scope.depthScope), keyMap,
      await depthDraftContext(ctx, task, scope.depthScope.slots.flatMap((x) => [x.concept, ...x.partners])));
    warnings.push(...d.warnings);
    for (const ref of d.answered) { const s = byRef.get(ref); if (s) answered.add(s.key); }
    for (const b of d.drafts) { const s = byRef.get(b.ref); if (s) drafts.push({ s, draft: b.draft, reasons: b.reasons, checkFamily: b.draft.family }); }
  }
  return { drafts, warnings, answered };
}

// §3 The reducer

const outcome = (warnings: string[], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome => ({ status: "done", followUps, warnings, commits });

async function reduceHoldout(ctx: ReduceContext, task: TaskRecord<HoldoutTaskInput>, parsed: HoldoutReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return outcome([]);
  const [keyMap, scope] = await Promise.all([readKeyMap(task.id), holdoutScope(DB_HOLDOUT_READS, ctx.userId, task.input)]);
  const mock = scope.mock;
  if (!mock || !scope.slots.length) return outcome([`author_holdout ${task.key}: no slot left to write`, ...scope.warnings]);
  const warnings = [...scope.warnings], answered = new Set<string>(), asked: Asked[] = [];
  for (const item of parsed.items) {
    if (!keyMap[item.key]) { warnings.push(`ITEM ${item.key}: not asked`); continue; }
    const s = scope.slots.find((x) => x.key === item.key);
    // gone since the call (its row, its blueprint entry): nothing to ask again
    if (!s) { answered.add(item.key); warnings.push(`ITEM ${item.key}: its slot is no longer written`); continue; }
    // the key its builder reads names another row now (a slot dropped before it since the call): asked again
    if (keyMap[s.ref] !== s.unitId) { warnings.push(`ITEM ${item.key}: its slot's key ${s.ref} names another row since the call`); continue; }
    if (item.family !== s.family) warnings.push(`ITEM ${item.key}: FAMILY ${item.family} ≠ code's ${s.family}, code's kept`);
    const t = translate(item, s);
    if (!t) { warnings.push(`ITEM ${item.key}: no ${s.family} fields`); continue; }
    asked.push({ s, t });
  }
  const built = await slotDrafts(ctx, task, scope, keyMap, asked);
  for (const k of built.answered) answered.add(k);
  const echo = built.drafts.length ? await DB_HOLDOUT_READS.echoBank(ctx.userId, built.drafts.map((d) => d.s.lectureId), mock.id) : new Map<string, BankStem[]>();
  const drafts = built.drafts.map((d) => ({
    ...d, reasons: [...d.reasons, ...bankEcho(d.draft.text, echo.get(d.s.lectureId) ?? [])],
    draft: { ...d.draft, dedupeKey: holdoutDedupeKey(mock.id, d.s.slotId), holdout: true, status: "verifying" as const, authorRole: "author_holdout", promptKey: "concept_holdout_author",
      examFormat: d.s.slot.format },
  }));
  const res = await upsertDrafts(ctx.userId, drafts.map((d) => d.draft));
  const fresh = new Set([...res.created, ...res.updated]);
  const verifying: { itemId: string; family: ItemFamily }[] = [];
  let rejected = 0;
  for (const d of drafts) {
    const id = res.ids.get(d.draft.dedupeKey);
    if (!id || !fresh.has(id)) continue;
    if (!d.reasons.length) verifying.push({ itemId: id, family: d.checkFamily });
    else if (await setItemStatus(ctx.userId, id, "retired", { from: ["verifying"], reason: d.reasons.join("; ") })) rejected++;
  }
  const checks = planCheckTasks({ key: task.key, priorityClass: task.priorityClass, priority: task.priority }, verifying).map((t) => ({ ...t, input: { ...t.input } }));
  const reask = reaskHoldout(task, keyMap, answered);
  return outcome([...warnings, ...built.warnings], [...checks, ...(reask ? [reask] : [])], { drafts: res.ids.size, verifying: verifying.length, rejected, reask: reask ? 1 : 0 });
}

/** author_holdout's reducer; registered with `team-exam-io.ts › holdoutIO`. A finally failed call degrades: its fresh slots stay
 *  empty and drop at the mock's start (`concept-mocks.ts › shrinkBlueprint`). */
export const holdoutReducer: TeamRoleReducer<HoldoutTaskInput, HoldoutReply> = {
  reduce: reduceHoldout,
  onFailed: async (_ctx, task) => ({ status: "degraded", followUps: [], warnings: [`author_holdout ${task.key} failed — its fresh slots stay empty and drop at the start`] }),
};
