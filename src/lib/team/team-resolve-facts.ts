// The fact side of the code role `resolve` (book §4.6 „reverify“, §5.3.7 „Appeal“, §5.3.8, D61): a pro re-check's
// verdicts checked by code, and what a fact found on or off its page changes. Suite: teamnight.
// SECTIONS (grep "^// §"):
//   §1 Re-check results · §2 Facts kept and fixed
import { prisma } from "@/lib/db";
import type { ItemFamily, ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { ElementMark, ItemSecret } from "@/lib/concepts/concept-item-types";
import type { ReduceContext } from "@/lib/concepts/concept-team-types";
import { resolveKey } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { reduceVerify, type VerifierTaskInput, type VerifyClaim } from "@/lib/concepts/concept-verify";
import { chainElementId } from "@/lib/concepts/concept-verdicts";
import { nameLexicon } from "@/lib/concepts/concept-anchor";
import type { KnowledgePage } from "@/lib/concepts/concept-knowledge";
import { uploadPages } from "@/lib/concepts/concept-upload-store";
import { commitCardRevision } from "@/lib/concepts/concept-fact-store";
import { itemsCiting, keyFactIds, markItemsStale, setItemStatus } from "@/lib/concepts/concept-items-store";
import { dropFromOpenRunden } from "@/lib/concepts/concept-runde-queue";
import { dropWorkedWhy } from "@/lib/concepts/concept-procedure-items";
import { voidAttempt } from "@/lib/concepts/concept-attempt-grade";
import type { VerifierReply } from "@/lib/quiz/team-knowledge-parse";
import { factRows, toVerifyFact } from "@/lib/team/team-code-roles";

/**
 * Code decides, never a model (book §4.9): a re-check's reply counts only through the upload's own
 * verify rules (`concept-verify.ts › reduceVerify`: SUPPORTED with its quote on the fact's page and
 * its slots covered), an item check only through the note its reducer merged
 * (`team-item-reducers.ts › CheckNote`). A fact confirmed is pro-verified (a suspended one and its
 * items come back); a wrong fact is dropped — the answers it counted against no longer count, its
 * items go stale, its card gets its next revision. `team-resolve.ts` (reports, the key batch) and
 * `team-resolve-appeal.ts` (patches) decide with these. Row by row, CAS on `version`.
 */

// §1 Re-check results

const CAS_TRIES = 3;
/** Fact statuses a confirming re-check may (re)verify; a dropped, repeated or replaced one stays. */
const KEEPABLE = new Set(["verified", "anchored", "suspended", "figure_pending", "unverified"]);
const DEEPISH: ReadonlySet<string> = new Set(["deep", "chain", "integration"]);
/** The item statuses `concept-items-store.ts › markItemsStale` moves to `stale`. */
const STALE_FROM: readonly ItemStatus[] = ["live", "verifying", "holdout"];

/** A fact re-check's outcome: true = on its page (quote checked), false = not (PARTLY, UNSUPPORTED,
 *  CONTRADICTED), null = no usable answer; `taskId` = the verifier task that answered. */
export interface FactResult { factId: string; result: boolean | null; quote: string | null; note: string | null; taskId: string }

/** The pages of the uploads some lectures came from. */
export async function pagesOfLectures(userId: string, lectureIds: readonly string[]): Promise<KnowledgePage[]> {
  const lectures = await prisma.conceptLecture.findMany({ where: { userId, id: { in: [...new Set(lectureIds)] } }, select: { uploadId: true } });
  return (await Promise.all([...new Set(lectures.map((l) => l.uploadId))].map((u) => uploadPages(userId, u)))).flat();
}

/**
 * The code-checked outcome of a fact re-check (`<key>` and its `:r1` in the run): each stored reply
 * through `reduceVerify` against the facts as stored now — verified → true, dropped → false, a
 * SUPPORTED whose quote code cannot place, a table read it cannot confirm or no verdict → null. The
 * `:r1` fills only what the main call left open.
 */
export async function recheckResults(userId: string, runId: string, key: string, language: string): Promise<Map<string, FactResult>> {
  const out = new Map<string, FactResult>();
  const tasks = (await prisma.conceptTask.findMany({ where: { runId, userId, role: "verifier", key: { in: [key, `${key}:r1`] } }, select: { id: true, key: true, input: true, parsed: true } }))
    .sort((a, b) => a.key.length - b.key.length);
  const replies = tasks.map((t) => ({ t, claims: parseJson<{ claims?: VerifyClaim[] }>(t.input, {}).claims ?? [], reply: parseJson<Partial<VerifierReply> | null>(t.parsed, null) }));
  const ids = [...new Set(replies.flatMap((x) => x.claims.flatMap((c) => (c.factId ? [c.factId] : []))))];
  if (!ids.length) return out;
  const owners = await prisma.conceptFact.findMany({ where: { userId, id: { in: ids } }, select: { conceptId: true, lectureId: true } });
  const rows = (await factRows(userId, [...new Set(owners.map((o) => o.conceptId))])).filter((f) => ids.includes(f.id));
  const pages = await pagesOfLectures(userId, owners.map((o) => o.lectureId));
  const pageByKey = new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, p]));
  const facts = new Map(rows.map((f) => [f.id, toVerifyFact(f, new Map(), pageByKey)]));
  const names = nameLexicon(pages);
  for (const x of replies) {
    if (!Array.isArray(x.reply?.verdicts)) continue;
    const input: VerifierTaskInput = { tier: "pro", rerun: true, mode: "recheck", claims: x.claims.filter((c) => c.factId), unitIds: [], pages: [] };
    const red = reduceVerify(input, x.reply.verdicts, { task: { key: x.t.key, groupKey: null, priorityClass: 0, priority: 0 }, facts, pages, names, retry: false, language, others: [] });
    for (const u of red.facts) {
      if (out.get(u.factId)?.result === true || out.get(u.factId)?.result === false) continue;
      out.set(u.factId, { factId: u.factId, result: u.status === "verified" ? true : u.status === "dropped" ? false : null, quote: u.verifyQuote, note: u.note, taskId: x.t.id });
    }
  }
  return out;
}

/** An item check's verdict on an item, from the note its reducer merged: every lens it ran ok →
 *  true, any failed → false; null when the note is not this check's or its `:r1`'s (neither answered). */
export async function itemCheckResult(userId: string, runId: string, checkKey: string, itemId: string, purpose: string): Promise<boolean | null> {
  const [tasks, item] = await Promise.all([
    prisma.conceptTask.findMany({ where: { runId, key: { in: [checkKey, `${checkKey}:r1`] } }, select: { id: true } }),
    prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { checkNote: true } }),
  ]);
  const note = parseJson<{ purpose?: string; results?: Record<string, { ok?: boolean }>; taskIds?: string[] } | null>(item?.checkNote, null);
  if (!note || note.purpose !== purpose || !tasks.some((t) => note.taskIds?.includes(t.id))) return null;
  const results = Object.values(note.results ?? {});
  return results.length ? results.every((r) => r.ok === true) : null;
}

/** The runs that held a re-check of this item so far (its report's run, each night's retry): a
 *  `resolve` of it and its `:w` wait count once per run. */
export async function reverifyTries(userId: string, itemId: string): Promise<number> {
  const rows = await prisma.conceptTask.findMany({ where: { userId, role: "resolve", key: { in: [resolveKey(itemId), `${resolveKey(itemId)}:w`] } }, select: { runId: true } });
  return new Set(rows.map((r) => r.runId)).size;
}

// §2 Facts kept and fixed

/** Did this graded answer count a wrong fact against him? A keyed item whose key is the fact; a
 *  deep, chain or integration answer that missed or contradicted an element citing it (a chain's
 *  marks are step-qualified, `concept-verdicts.ts › chainElementId`, and so are its elements here). */
export function gradedAgainst(family: ItemFamily, secret: ItemSecret | null, keyFacts: readonly string[], marks: readonly ElementMark[], wrong: ReadonlySet<string>): boolean {
  if (!DEEPISH.has(family)) return keyFacts.some((id) => wrong.has(id));
  const elements = secret && "elements" in secret ? secret.elements
    : secret?.family === "chain" ? secret.steps.flatMap((s) => s.elements.map((e) => ({ ...e, id: chainElementId(s.id, e.id) }))) : [];
  const hit = new Set(elements.filter((e) => e.factIds.some((id) => wrong.has(id))).map((e) => e.id));
  return marks.some((m) => hit.has(m.id) && (m.mark === "absent" || m.mark === "wrong"));
}

/**
 * Facts a pro re-check confirmed: `verified` by pro (one he confirmed himself stays his), back
 * from `suspended`; items a „Folie sagt etwas anderes“ suspended come back when none of their facts
 * is still out, the suspension had no reason of its own (a failed key check) and no answer of theirs
 * was refuted.
 */
export async function keepFacts(userId: string, kept: readonly FactResult[]): Promise<{ kept: number; restored: number }> {
  const back: string[] = [];
  let n = 0;
  for (const r of kept) {
    for (let t = 0; t < CAS_TRIES; t++) {
      const f = await prisma.conceptFact.findFirst({ where: { id: r.factId, userId }, select: { status: true, verifiedBy: true, version: true } });
      if (!f || !KEEPABLE.has(f.status)) break;
      const cas = await prisma.conceptFact.updateMany({
        where: { id: r.factId, userId, version: f.version },
        data: { status: "verified", verifiedBy: f.verifiedBy === "student" ? "student" : "pro", verifyQuote: r.quote, verifyTaskId: r.taskId, note: null, version: { increment: 1 } },
      });
      if (cas.count) { n++; if (f.status === "suspended") back.push(r.factId); break; }
    }
  }
  let restored = 0;
  for (const itemId of await itemsCiting(userId, back, ["suspended"])) {
    const item = await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { rejectReason: true, targets: true, secret: true } });
    const refuted = await prisma.conceptAttempt.count({ where: { userId, itemId, confidentError: "refuted" } });
    if (!item || item.rejectReason || refuted) continue;
    const cited = [...new Set([...parseJson<{ facts?: string[] }>(item.targets, {}).facts ?? [], ...[...item.secret.matchAll(/"([a-z0-9]{20,})"/g)].map((m) => m[1])])];
    const out = await prisma.conceptFact.count({ where: { userId, id: { in: cited }, status: { in: ["suspended", "dropped", "retired"] } } });
    if (!out && (await setItemStatus(userId, itemId, "live", { from: ["suspended"] }))) restored++;
  }
  return { kept: n, restored };
}

/** His graded answers a wrong fact counted against (`gradedAgainst`), except `keep`: voided through
 *  `reviseAttemptSignal`; then the fact's live, verifying and holdout items go stale — [P14 review r2 DS14R2-02] a worked
 *  calculation whose self-explanation cites it loses that line instead and stays (`concept-procedure-items.ts › dropWorkedWhy`);
 *  [P14 visual-check review RT-01] one a report suspended through the fact too, and comes back live when nothing else keeps it out.
 *  [bug sweep #34] A practice answer still `pending` whose key rests on the fact is voided too, its grade task cancelled
 *  (`voidAttempt`; a deep one's marks are not in yet and it keeps its grade, as `concept-image-facts.ts › retireImageFact`
 *  does) — a Probeklausur's sealed one is not: it is graded at the submit, its slot scored (`concept-mock-submit.ts`) —, and the items out of `live` leave every open study Runde (`concept-runde-queue.ts › dropFromOpenRunden`): none
 *  comes back in the sitting to be graded against the fact that was dropped. */
async function voidAgainst(userId: string, wrongIds: readonly string[], now: Date, keep: string | null): Promise<{ voided: number; stale: number }> {
  const wrong = new Set(wrongIds);
  const itemIds = await itemsCiting(userId, wrongIds, ["live", "verifying", "holdout", "suspended", "reported", "stale"]);
  const items = itemIds.length ? await prisma.conceptItem.findMany({ where: { userId, id: { in: itemIds } }, select: { id: true, family: true, secret: true, targets: true } }) : [];
  let voided = 0;
  for (const item of items) {
    const secret = parseJson<ItemSecret | null>(item.secret, null);
    const keys = secret ? keyFactIds(secret, item) : [];
    const attempts = await prisma.conceptAttempt.findMany({ where: { userId, itemId: item.id, OR: [{ status: "graded" }, { status: "pending", mode: "practice" }], ...(keep ? { id: { not: keep } } : {}) },
      select: { id: true, status: true, signalSentAt: true, gradeTaskId: true, elements: true } });
    for (const a of attempts) {
      if (!gradedAgainst(item.family as ItemFamily, secret, keys, parseJson<ElementMark[]>(a.elements, []), wrong)) continue;
      await voidAttempt(userId, a, now);
      voided++;
    }
  }
  await dropWorkedWhy(userId, wrongIds, [...STALE_FROM, "suspended"]);
  const stale = await markItemsStale(userId, wrongIds);
  const out = itemIds.length ? await prisma.conceptItem.findMany({ where: { userId, id: { in: itemIds }, status: { not: "live" } }, select: { id: true } }) : [];
  await dropFromOpenRunden(userId, out.map((i) => i.id), now);
  return { voided, stale };
}

/**
 * Facts a pro re-check found not on their page (or an appeal replaced): `dropped` (`retired` when a
 * corrected fact refines it) with the re-check's reason and `revTo` = the card's revision so far;
 * their memory units are muted (the planner skips them); the answers they counted against no longer
 * count; their items go stale; each card gets its next revision (`fix`, or `appeal`).
 */
export async function fixWrongFacts(ctx: ReduceContext, wrong: readonly FactResult[], reason: "fix" | "appeal", opts: { keep?: string | null; retired?: ReadonlySet<string>; note?: string } = {}) {
  const hit: { id: string; conceptId: string }[] = [];
  for (const r of wrong) {
    for (let t = 0; t < CAS_TRIES; t++) {
      const f = await prisma.conceptFact.findFirst({ where: { id: r.factId, userId: ctx.userId }, select: { status: true, verifiedBy: true, version: true, conceptId: true, concept: { select: { cardRev: true } } } });
      // a fact he confirmed himself is never dropped by a model's re-check
      if (!f || f.verifiedBy === "student" || ["dropped", "retired", "duplicate"].includes(f.status)) break;
      const retired = opts.retired?.has(r.factId) ?? false;
      const cas = await prisma.conceptFact.updateMany({
        where: { id: r.factId, userId: ctx.userId, version: f.version },
        data: { status: retired ? "retired" : "dropped", note: `recheck: ${r.note ?? "-"}`, verifyTaskId: r.taskId, revTo: f.concept.cardRev, version: { increment: 1 } },
      });
      if (cas.count) { hit.push({ id: r.factId, conceptId: f.conceptId }); break; }
    }
  }
  if (!hit.length) return { dropped: 0, voided: 0, stale: 0, revisions: 0 };
  const ids = hit.map((h) => h.id);
  await prisma.conceptMemory.updateMany({ where: { userId: ctx.userId, unitKind: "fact", unitId: { in: ids } }, data: { muted: true, version: { increment: 1 } } });
  const { voided, stale } = await voidAgainst(ctx.userId, ids, ctx.now, opts.keep ?? null);
  let revisions = 0;
  for (const conceptId of new Set(hit.map((h) => h.conceptId))) {
    if ((await commitCardRevision(ctx.userId, conceptId, reason, ctx.taskId, ctx.now, opts.note ?? ""))?.created) revisions++;
  }
  return { dropped: hit.length, voided, stale, revisions };
}

