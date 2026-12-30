/**
 * The rows of a Runde of the Konzept-Lernen team engine (book §6.4, D21; split from the attempt
 * writer along the size cap): its frozen entries, the queue in code order and its requeue counts,
 * one compare-and-set writer for all three, the move an answer makes in the queue (and the lift of
 * his held grades when it leaves nothing servable, D4), the follow-ups code appends (a RETRY, a
 * why-wrong item), items that left `live` mid-Runde taken out of every open study Runde
 * (`dropFromOpenRunden`), and what an ended Runde does with a chain he left unfinished. The Runde store
 * (`concept-runde-store.ts`) and the attempt writer (`concept-attempts.ts`) both write through here.
 *
 * Root rule 5: one CAS per row on `version` (≤ 3 reads), never a `$transaction`; every query
 * scoped by userId. No date writes, no kick (D41).
 */
import type { ConceptRunde } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { estimateMinutes } from "@/lib/concepts/concept-minutes";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { applyMove, bumpRequeues, insertAt, pendingItems, verdictLanded, type SessionMove } from "@/lib/concepts/concept-session";
import { bumpExposure } from "@/lib/concepts/concept-items-store";
import { HELD_TASK } from "@/lib/concepts/concept-team-contract";

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

const CAS_TRIES = 3;

/** One frozen item of a Runde (`ConceptRunde.items`). */
export interface RundeEntry {
  itemId: string; unitKind: MemoryUnitKind | null; unitId: string | null;
  /** The plan item's kind (`PlanItemKind`), or "retry" / "follow_up" for what code appended. */
  planKind: string;
  /** Correct recalls the unit needs in this Runde (`concept-session.ts › criterionFor`). */
  criterion: number;
  /** `CONCEPT_POLICY.minutesPrior` key (the attempt's `formKey`), planned minutes, and the item's
   *  exposure count its serve froze (the option order his letter maps back through). */
  formKey: string; minutes: number; exp: number;
  nonPromoting: boolean; examFormat: boolean;
}

export const entriesOf = (r: Pick<ConceptRunde, "items">): RundeEntry[] => json<RundeEntry[]>(r.items, []).filter((e) => typeof e?.itemId === "string");
export const queueOf = (r: Pick<ConceptRunde, "queue">): string[] => json<string[]>(r.queue, []);
export const requeuesOf = (r: Pick<ConceptRunde, "requeues">) => json<{ itemId: string; count: number }[]>(r.requeues, []);
export const findRunde = (userId: string, rundeId: string) => prisma.conceptRunde.findFirst({ where: { id: rundeId, userId } });
/** A mock answer is sealed until its sitting's Runde is submitted (SEC12-01; the views' rule, `concept-attempt-views.ts ›
 *  readAttemptViews`): no response may tell what grading made of it — a tap on one answers alike, right or wrong. */
export async function sealedAnswer(userId: string, a: { mode: string; rundeId: string | null }): Promise<boolean> {
  if (a.mode !== "mock") return false;
  return (a.rundeId ? (await findRunde(userId, a.rundeId))?.status : null) !== "submitted";
}
/** His practice answers left ungraded, newest first, each once — but a chain's steps once per Runde
 *  and item (a regrade of any step takes the rest along; only chain answers carry a `stepId`), while
 *  a requeued quick item's two answers count two (P10R2-COR-04): the day's „{k} nicht bewertet —
 *  erneut bewerten“ with its ids (at most `cap`, its latest step for a chain) and the queue view's count. */
export async function ungradedAnswers(userId: string, cap: number): Promise<{ count: number; ids: string[] }> {
  const rows = await prisma.conceptAttempt.findMany({
    where: { userId, mode: "practice", status: "ungraded" }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
    select: { id: true, rundeId: true, itemId: true, stepId: true },
  });
  const one = new Map<string, string>();
  for (const a of rows) {
    const key = a.stepId ? `${a.rundeId ?? a.id}|${a.itemId}` : a.id;
    if (!one.has(key)) one.set(key, a.id);
  }
  const ids = [...one.values()];
  return { count: ids.length, ids: ids.slice(0, cap) };
}
/** The open study Runde of the study day a seen result's RETRY joins: the answer's own while it is
 *  open, else his newest — a second open Runde (one he paused, then started another) never takes
 *  another Runde's RETRY, nor does its queue go back to the one on screen. */
export async function openStudyRunde(userId: string, rundeId: string | null, studyDay: number): Promise<ConceptRunde | null> {
  const where = { userId, status: "open", mode: "study", studyDay };
  const own = rundeId ? await prisma.conceptRunde.findFirst({ where: { ...where, id: rundeId } }) : null;
  return own ?? prisma.conceptRunde.findFirst({ where, orderBy: { startedAt: "desc" } });
}

/** A code-appended follow-up (a RETRY „Nachfassen“, a why-wrong question): a sentence answer, the
 *  forward cue's prior minutes, in-session, never an intake. */
export function followUpEntry(itemId: string, planKind: "retry" | "follow_up", exp: number): RundeEntry {
  return { itemId, unitKind: null, unitId: null, planKind, criterion: 1, formKey: "forward", minutes: estimateMinutes("forward", {}, CONCEPT_POLICY.minutesPrior), exp, nonPromoting: false, examFormat: false };
}

export interface RundeChange { queue?: string[]; requeues?: { itemId: string; count: number }[]; items?: RundeEntry[]; status?: string; endedAt?: Date }
/** Compare-and-set on a Runde's `version` (≤ 3 reads): `change` sees the current row and returns
 *  what to write, or null to leave it. The row as written, or null when it is gone or kept losing. */
export async function updateRunde(userId: string, rundeId: string, change: (r: ConceptRunde) => RundeChange | null): Promise<ConceptRunde | null> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const r = await findRunde(userId, rundeId);
    if (!r) return null;
    const c = change(r);
    if (!c) return r;
    const data = {
      ...(c.queue ? { queue: JSON.stringify(c.queue) } : {}), ...(c.requeues ? { requeues: JSON.stringify(c.requeues) } : {}),
      ...(c.items ? { items: JSON.stringify(c.items) } : {}), ...(c.status ? { status: c.status } : {}), ...(c.endedAt ? { endedAt: c.endedAt } : {}),
    };
    const cas = await prisma.conceptRunde.updateMany({ where: { id: r.id, userId, version: r.version }, data: { ...data, version: { increment: 1 } } });
    if (cas.count) return { ...r, ...data, version: r.version + 1 };
  }
  return null;
}

/** The Runde's items whose latest answer is still being graded (`concept-session.ts › pendingItems`). */
export async function pendingInRunde(userId: string, rundeId: string): Promise<Set<string>> {
  return pendingItems(await prisma.conceptAttempt.findMany({ where: { userId, rundeId }, select: { itemId: true, status: true, submittedAt: true, stepId: true } }));
}

/** [owner, 2026-10-23] D4: lift his held micro grades now (notBefore → now, CAS on the fresh condition
 *  `concept-team-contract.ts › HELD_TASK`, so a parked or backed-off task keeps its own wait): the next pick
 *  claims them, coalesced (`concept-grade-hold.ts`). Returns the tasks lifted. */
export async function flushHeldGrades(userId: string, now: Date): Promise<number> {
  const res = await prisma.conceptTask.updateMany({ where: { userId, ...HELD_TASK, notBefore: { gt: now } }, data: { notBefore: now } });
  return res.count;
}

/** The Runde after an answer's move (`concept-session.ts › applyMove`; a landed verdict by
 *  `verdictLanded`): a requeue counted, the item otherwise out of the queue; [owner, 2026-10-23] D5:
 *  a slot's gap passes over the items still being graded (`pendingInRunde`, read once before the CAS).
 *  D4: a move that leaves nothing he can be served — every queued item waits for its grade, whatever
 *  answer or tap made it so — lifts the holds (`flushHeldGrades`), so he never waits out a hold. */
export async function applyRundeMove(userId: string, rundeId: string, itemId: string, move: SessionMove, now: Date = new Date(), landed = false): Promise<ConceptRunde | null> {
  const pending = await pendingInRunde(userId, rundeId);
  const written = await updateRunde(userId, rundeId, (r) => {
    const { queue, requeued } = (landed ? verdictLanded : applyMove)(queueOf(r), itemId, move, pending);
    return { queue, ...(requeued ? { requeues: bumpRequeues(requeuesOf(r), itemId) } : {}) };
  });
  if (written?.status === "open" && pending.size && queueOf(written).every((id) => pending.has(id))) await flushHeldGrades(userId, now);
  return written;
}

/**
 * Items that left `live` while open Runden still queue them — the other items of a fact a „Folie sagt etwas anderes“
 * suspended (`concept-attempt-finish.ts › suspendDisputed`), the items a wrong or appeal-corrected fact made stale
 * (`src/lib/team/team-resolve-facts.ts › voidAgainst`): out of the queue of every open study Runde, one CAS per Runde
 * (never a `$transaction`, root rule 5), so none is served and graded again against what is in dispute in the sitting it
 * was frozen into (bug sweep #34; a landing grade never puts one back, `concept-attempt-grade.ts › moveFor`). A mock's
 * sitting keeps its questions (its result leaves out what does not count, `concept-mock-submit.ts`). D4: a Runde left with
 * nothing he can be served lifts the holds, as an answer's move does. The Runden changed.
 */
export async function dropFromOpenRunden(userId: string, itemIds: readonly string[], now: Date = new Date()): Promise<string[]> {
  const out = new Set(itemIds);
  if (!out.size) return [];
  const changed: string[] = [];
  for (const { id } of await prisma.conceptRunde.findMany({ where: { userId, status: "open", mode: "study" }, select: { id: true } })) {
    let moved = false;
    const written = await updateRunde(userId, id, (x) => {
      const q = queueOf(x);
      moved = x.status === "open" && q.some((i) => out.has(i));
      return moved ? { queue: q.filter((i) => !out.has(i)) } : null;
    });
    if (!written || !moved) continue;
    changed.push(id);
    const pending = await pendingInRunde(userId, id);
    if (pending.size && queueOf(written).every((i) => pending.has(i))) await flushHeldGrades(userId, now);
  }
  return changed;
}

/** Appends a code-built follow-up (a why-wrong item, a RETRY) to an open Runde `gap` items after
 *  its head — [owner, 2026-10-23] D5: `gap` items he can be served (`pendingInRunde` passed over) —,
 *  frozen at the item's next exposure. False when the Runde is closed or already holds it. */
export async function appendToRunde(userId: string, rundeId: string, itemId: string, planKind: "retry" | "follow_up", gap: number, now: Date): Promise<boolean> {
  const item = await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { exposures: true } });
  if (!item) return false;
  const pending = gap > 0 ? await pendingInRunde(userId, rundeId) : new Set<string>();
  let added = false;
  const written = await updateRunde(userId, rundeId, (x) => {
    added = false;
    if (x.status !== "open" || entriesOf(x).some((e) => e.itemId === itemId)) return null;
    added = true;
    return { items: [...entriesOf(x), followUpEntry(itemId, planKind, item.exposures + 1)], queue: insertAt(queueOf(x), itemId, gap, pending) };
  });
  if (!written) added = false;
  if (added) await bumpExposure(userId, [itemId], now);
  return added;
}

/**
 * A chain he left before its last step, in a Runde that is over (ended, or abandoned by a later
 * study day): its step answers were waiting for the ONE grade after the last step, which will not
 * come. They become `ungraded` (O4: stored, never counted, „Nicht bewertet — erneut bewerten“; a
 * regrade grades the steps he wrote, the rest as unanswered). Read from the Runde's frozen entries,
 * not its queue: a chain `dropFromOpenRunden` took out mid-way waits just the same. A chain he
 * finished is no such chain: its steps carry their grade task. Returns the answers changed.
 */
export async function closeUnfinishedChains(userId: string, runde: Pick<ConceptRunde, "id" | "items">): Promise<number> {
  const frozen = entriesOf(runde).map((e) => e.itemId);
  if (!frozen.length) return 0;
  const chains = await prisma.conceptItem.findMany({ where: { userId, id: { in: frozen }, family: "chain" }, select: { id: true } });
  if (!chains.length) return 0;
  const res = await prisma.conceptAttempt.updateMany({
    where: { userId, rundeId: runde.id, itemId: { in: chains.map((c) => c.id) }, stepId: { not: null }, status: "pending", gradeTaskId: null },
    data: { status: "ungraded" },
  });
  return res.count;
}
