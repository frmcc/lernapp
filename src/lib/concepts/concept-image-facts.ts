/**
 * The first-use tap of a fact read from a picture (decision (b) of 2026-09-29, docs/concepts-team.md):
 * the transcriber copied a picture-body slide (`concept-transcribe.ts`), a builder anchored a fact
 * in that transcript (anchorKind "image", risk), the pro verifier checked its words against the
 * page image — and the student confirms the fact the first time he practises it. Until then the
 * fact stays verified (`verifiedBy` "pro") and is scheduled like any other.
 *
 * `imageChecksOf` picks, per study Runde, the first item resting on such a fact he has not used
 * yet (no answer to any item on it outside this Runde); its view carries `imageCheck` (`study-views.ts
 * › ImageCheckView`: fact and page, never its words). His tap arrives as the tracking action
 * `image_ok` / `image_wrong`, the figure tap's twin (`applyImageTracking` → `confirmImageFact`):
 * „Stimmt“ makes the fact his (`verifiedBy` "student", never dropped by a model's re-check);
 * „Stimmt nicht“ retires it, retires its items and takes them out of his open Runden, voids the
 * answers its key graded, mutes its memory row (the planner skips it; no date moves, root rule 4)
 * and gives the card its next revision.
 *
 * Row by row, CAS on `version`, never a `$transaction` (root rule 5); every query scoped to the user.
 */
import type { ConceptRunde } from "@prisma/client";
import { prisma, readOrParts } from "@/lib/db";
import type { ItemStatus } from "@/lib/concepts/concept-item-contract";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import { itemsCiting, keyFactIds, secretOf, setItemStatus } from "@/lib/concepts/concept-items-store";
import { dropWorkedWhy } from "@/lib/concepts/concept-procedure-items";
import { voidAttempt } from "@/lib/concepts/concept-attempt-grade";
import { entriesOf, queueOf, updateRunde } from "@/lib/concepts/concept-runde-queue";
import { commitCardRevision } from "@/lib/concepts/concept-fact-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { TrackingRequest } from "@/lib/concepts/library-views";
import type { ImageCheckView } from "@/lib/concepts/study-views";

// SECTIONS (grep "^// §"):
//   §1 The first serve · §2 His tap

const CAS_TRIES = 3;
/** The anchorKind of a fact whose anchor stands in a transcript („aus Bild gelesen“). */
export const IMAGE_ANCHOR = "image";

// §1 The first serve

/** Image-fact states a tap is still owed for (a risk fact is served only once verified). */
const AWAITING: readonly string[] = ["verified", "anchored"];

/** The facts an item rests on: its primary fact first, then the facts its targets name. */
function factsOf(targets: string): string[] {
  const t = targetsOf(targets);
  return [...new Set([...(t.primary?.kind === "fact" ? [t.primary.id] : []), ...t.facts])];
}

/** Of these facts, the ones he has already used: an answer to any item resting on it, recorded
 *  outside this Runde (a Runde he left without answering does not count). */
async function usedOutside(userId: string, factIds: readonly string[], rundeId: string): Promise<Set<string>> {
  const want = new Set(factIds);
  const citing = await readOrParts(factIds.map((id) => ({ targets: { contains: id } })),
    (OR) => prisma.conceptItem.findMany({ where: { userId, OR }, select: { id: true, targets: true } }));
  const factsByItem = new Map(citing.map((i) => [i.id, factsOf(i.targets).filter((id) => want.has(id))] as const).filter(([, ids]) => ids.length));
  if (!factsByItem.size) return new Set();
  const answered = await prisma.conceptAttempt.findMany({
    where: { userId, itemId: { in: [...factsByItem.keys()] }, OR: [{ rundeId: null }, { rundeId: { not: rundeId } }] }, select: { itemId: true },
  });
  return new Set(answered.flatMap((a) => factsByItem.get(a.itemId) ?? []));
}

/**
 * The first-use taps of a Runde, by item id: per fact read from a picture that he has not
 * confirmed (`verifiedBy` not "student") and not used outside this Runde, the FIRST entry in the
 * Runde's order that rests on it — one tap per item (its first such fact in target order), one
 * item per fact. Stable while the Runde lasts (an answer inside it keeps the tap on its entry);
 * gone once he tapped. A mock Runde gets none, and [owner, 2026-11-01] while his „Stimmt“ is off
 * (`CONCEPT_POLICY.pictureTaps`) no Runde does: the fact stays verified by the pro verifier, as the first serve leaves it.
 */
export async function imageChecksOf(userId: string, runde: Pick<ConceptRunde, "id" | "mode" | "items">): Promise<Map<string, ImageCheckView>> {
  const out = new Map<string, ImageCheckView>();
  const entries = runde.mode === "mock" || !CONCEPT_POLICY.pictureTaps.on ? [] : entriesOf(runde);
  if (!entries.length) return out;
  const items = await prisma.conceptItem.findMany({ where: { userId, id: { in: [...new Set(entries.map((e) => e.itemId))] } }, select: { id: true, targets: true } });
  const restsOn = new Map(items.map((i) => [i.id, factsOf(i.targets)]));
  const factIds = [...new Set([...restsOn.values()].flat())];
  if (!factIds.length) return out;
  const facts = await prisma.conceptFact.findMany({
    where: { userId, id: { in: factIds }, anchorKind: IMAGE_ANCHOR, status: { in: [...AWAITING] } }, select: { id: true, page: true, verifiedBy: true },
  });
  const open = new Map(facts.filter((f) => f.verifiedBy !== "student").map((f) => [f.id, f.page]));
  if (!open.size) return out;
  const used = await usedOutside(userId, [...open.keys()], runde.id);
  const asked = new Set<string>();
  for (const e of entries) {
    if (out.has(e.itemId)) continue;
    const factId = (restsOn.get(e.itemId) ?? []).find((id) => open.has(id) && !used.has(id) && !asked.has(id));
    if (!factId) continue;
    asked.add(factId);
    out.set(e.itemId, { factId, page: open.get(factId) as number });
  }
  return out;
}

// §2 His tap

/** What his tap did: `confirmed` („Stimmt“), `retired` („Stimmt nicht“, or its repeat that finished
 *  a cleanup a failure had cut short) or `unchanged` (the same tap again, nothing left to do); refused when the fact is not his, was not read from a picture, is already out of
 *  the lesson (dropped, repeated, conflicted, suspended) or kept changing under the CAS. */
export type ImageTapResult =
  | { ok: true; factId: string; outcome: "confirmed" | "retired" | "unchanged"; retiredItems: string[]; voided: number; rundeIds: string[] }
  | { ok: false; reason: "fact" | "not_image" | "closed" | "busy" };

/** Fact states his tap may still decide. */
const DECIDABLE: ReadonlySet<string> = new Set(["verified", "anchored", "unverified"]);
/** Item states „Stimmt nicht“ retires (a retired item stays as it is). */
const ITEM_OPEN: readonly ItemStatus[] = ["live", "verifying", "holdout", "suspended", "reported", "stale"];
/** The retire note a later reader (the library, a re-check) sees. */
export const IMAGE_WRONG_NOTE = "student: image_wrong";

/**
 * His first-use tap on a fact read from a picture. „Stimmt“ (`correct`): `verified` by the student
 * — an anchored or unverified one becomes teachable, so its card gets a revision (`fix`) that
 * introduces it. „Stimmt nicht“: the fact `retired` (`revTo` = the card's revision so far), then
 * `retireImageFact`. The same tap twice changes nothing — except that a repeated „Stimmt nicht“
 * finishes what a failure cut short after the retire (P9b review: its steps are separate writes,
 * root rule 5), and is `unchanged` only when nothing was left.
 */
export async function confirmImageFact(userId: string, factId: string, correct: boolean, now: Date = new Date()): Promise<ImageTapResult> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const f = await prisma.conceptFact.findFirst({
      where: { id: factId, userId },
      select: { status: true, verifiedBy: true, note: true, version: true, anchorKind: true, conceptId: true, concept: { select: { cardRev: true } } },
    });
    if (!f) return { ok: false, reason: "fact" };
    if (f.anchorKind !== IMAGE_ANCHOR) return { ok: false, reason: "not_image" };
    if (correct && f.status === "verified" && f.verifiedBy === "student") return { ok: true, factId, outcome: "unchanged", retiredItems: [], voided: 0, rundeIds: [] };
    if (!correct && f.status === "retired") {
      const r = f.note === IMAGE_WRONG_NOTE ? await retireImageFact(userId, factId, f.conceptId, now, true) : null;
      return { ok: true, factId, outcome: r?.done ? "retired" : "unchanged", retiredItems: r?.retiredItems ?? [], voided: r?.voided ?? 0, rundeIds: r?.rundeIds ?? [] };
    }
    if (!DECIDABLE.has(f.status)) return { ok: false, reason: "closed" };
    const cas = await prisma.conceptFact.updateMany({
      where: { id: factId, userId, version: f.version },
      data: correct
        ? { status: "verified", verifiedBy: "student", version: { increment: 1 } }
        : { status: "retired", verifiedBy: "student", note: IMAGE_WRONG_NOTE, revTo: f.concept.cardRev, version: { increment: 1 } },
    });
    if (!cas.count) continue;
    if (correct) {
      if (f.status !== "verified") await commitCardRevision(userId, f.conceptId, "fix", null, now, "image_ok");
      return { ok: true, factId, outcome: "confirmed", retiredItems: [], voided: 0, rundeIds: [] };
    }
    const r = await retireImageFact(userId, factId, f.conceptId, now, false);
    return { ok: true, factId, outcome: "retired", retiredItems: r.retiredItems, voided: r.voided, rundeIds: r.rundeIds };
  }
  return { ok: false, reason: "busy" };
}

/**
 * What „Stimmt nicht“ takes out with a retired picture fact: every item resting on it (targets or
 * secret) goes `retired` and leaves the queue of every open Runde; the answers its key graded
 * (`keyFactIds`: a keyed item's key, a list member, a choice's or statement's fact, a forward cue's
 * core element) are voided — graded ones revised as void, pending ones' grade tasks cancelled
 * (`voidAttempt`); a deep answer that merely touched the fact keeps its grade. Then its memory row
 * is muted and the card gets its next revision (`fix`), which no longer lists the fact. `repeat`
 * (a repeated tap on the retired fact): the items an earlier pass retired (`reason`) count as
 * its own, and the card is revised only while its latest revision still lists the fact — every
 * step idempotent, `done` whether any was left. [P13] `reason` (the items' `rejectReason` and the
 * revision's note): „image_wrong“ here; the tracking taps' „figure_wrong“ and „conflict_lost“
 * (`concept-tracking.ts › confirmFigureFact`, `› keepConflictFact`) retire a fact the same way.
 */
export async function retireImageFact(
  userId: string, factId: string, conceptId: string, now: Date, repeat: boolean, reason = "image_wrong",
): Promise<{ retiredItems: string[]; voided: number; rundeIds: string[]; done: boolean }> {
  // [P14 review r2 DS14R2-02] a worked calculation whose self-explanation cites the fact keeps its steps without that line
  await dropWorkedWhy(userId, [factId], ITEM_OPEN);
  const cited = await itemsCiting(userId, [factId], repeat ? [...ITEM_OPEN, "retired"] : ITEM_OPEN);
  const items = cited.length ? await prisma.conceptItem.findMany({ where: { userId, id: { in: cited } }, select: { id: true, status: true, rejectReason: true, secret: true, targets: true } }) : [];
  const retiredItems: string[] = [];
  for (const i of items) if (ITEM_OPEN.includes(i.status as ItemStatus) && await setItemStatus(userId, i.id, "retired", { from: ITEM_OPEN, reason })) retiredItems.push(i.id);
  const ours = items.filter((i) => retiredItems.includes(i.id) || (i.status === "retired" && i.rejectReason === reason));
  const keyed = ours.filter((i) => { const s = secretOf(i); return !!s && keyFactIds(s, i).includes(factId); }).map((i) => i.id);
  const answers = keyed.length ? await prisma.conceptAttempt.findMany({
    where: { userId, itemId: { in: keyed }, status: { in: ["graded", "pending"] } }, select: { id: true, status: true, signalSentAt: true, gradeTaskId: true },
  }) : [];
  for (const a of answers) await voidAttempt(userId, a, now);

  const out = new Set(ours.map((i) => i.id));
  const rundeIds: string[] = [];
  const open = out.size ? await prisma.conceptRunde.findMany({ where: { userId, status: "open", OR: [...out].map((id) => ({ queue: { contains: id } })) }, select: { id: true } }) : [];
  for (const r of open) {
    let moved = false;
    await updateRunde(userId, r.id, (x) => {
      const q = queueOf(x);
      moved = q.some((id) => out.has(id));
      return moved ? { queue: q.filter((id) => !out.has(id)) } : null;
    });
    if (moved) rundeIds.push(r.id);
  }

  const muted = (await prisma.conceptMemory.updateMany({ where: { userId, unitKind: "fact", unitId: factId, muted: false }, data: { muted: true, version: { increment: 1 } } })).count;
  const latest = repeat ? await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId }, orderBy: { rev: "desc" }, select: { card: true } }) : null;
  const revise = !repeat || !!latest?.card.includes(`"${factId}"`);
  if (revise) await commitCardRevision(userId, conceptId, "fix", null, now, reason);
  return { retiredItems, voided: answers.length, rundeIds, done: retiredItems.length + answers.length + rundeIds.length + muted > 0 || revise };
}

/**
 * A tracking request's image tap (target "fact", action `image_ok` | `image_wrong`) → his tap on
 * that fact; null for every other request — the figure tap (`figure_ok` / `figure_wrong`) and the
 * plan and mute actions belong to the library's `applyTracking` (P13), which hands these two here.
 */
export async function applyImageTracking(userId: string, req: TrackingRequest, now: Date = new Date()): Promise<ImageTapResult | null> {
  if (req.action !== "image_ok" && req.action !== "image_wrong") return null;
  if (req.target !== "fact") return { ok: false, reason: "not_image" };
  return confirmImageFact(userId, req.id, req.action === "image_ok", now);
}
