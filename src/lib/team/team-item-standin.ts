// The Kern core stand-in (P9h2, call 1): a Kern whose core item died is served by a live card already written on a core fact.
/**
 * Run 7's Antiretrovirale Kombinationstherapie (ART) ended without a live core item: its core cue retired in round 1 (R23,
 * „Definition und Leitsymptome/-kriterien?“) and again on its redo (R31), while the same first author call had put both
 * core facts live — L40 (reverse) and L41 (forward) on „Antiretrovirale Therapie ist immer Kombinationen“, L42 on „Ziel:
 * Viruslast < 50 Kopien/ml“. The core row is now booked on such a card instead of a new draft, at 0 calls
 * (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run (2026-10-03) → P9h2“, call 1):
 *   - which card (`standInChoice`, pure): the core facts a core cue asks (`coreAskable` over `coreFactsOf`, the CORE
 *     block's) in that order, on each the live forward (`q:forward:<fact>:`) before the live reverse, ties by (createdAt,
 *     id); never an answered card (its answers moved its fact row only), a closed item, a list or a brief. Run 7: L41;
 *   - when (`team-item-loop.ts`): every dead core of a rejection loop (`team-item-acceptance.ts › planRejections`'
 *     `deadCores`), in any run; at the end of an upload's item work, every Kern of its lectures whose core form died before
 *     a card on its core facts was live, or whose core item's check never finished (`sweepStandIns`);
 *   - how (`bookCoreStandIn`): the card's `targets.cores` gains the Kern, and a primary without an unmuted memory row (a
 *     sole core fact, a T3 one) becomes the core — one CAS on the card's version while it is live, ≤ 3 re-read tries, never
 *     a `$transaction`; append-only, a live booking is kept. The bank, the signal, the replay and the coverage all derive
 *     from the card (`concept-memory-events.ts › standInCoresOf`), so no schema changes;
 *   - A1 (`coreForwardsOf`): a core a first loop redoes while no such card exists gets, in the same re-author, a forward on
 *     the first of its core facts a forward may ask.
 * Every outcome is a `KERN_CORE` line in the deciding task's warnings (`concept-kern-handover.ts › kernStandInLine`,
 * `› kernA1Line`). [P9h2 review, P9H2-COR-7] A card booked here keeps its booking while it is suspended, stale or
 * reported (it may come back live); once it retires, the night books the Kern's next live, unanswered card
 * (`rebookStandIns`). Nothing else would: the dead core's mark on its core facts only grows
 * (`concept-items-store.ts › markUnsuitable`), so no CORE block is composed again and no later core can die.
 * [2026-11-28] A Kern the upload's sweep missed — its item work ended early, or no card was live yet — is served by the
 * night (`serveOpenCores`): the card when one is live, else one forward of a core fact, never a core call.
 */
// SECTIONS (grep "^// §"):
//   §1 The choice · §2 The booking · §3 [P9h2 review] The night's re-booking · §4 [2026-11-28] A Kern no call can serve
import { prisma } from "@/lib/db";
import type { CardKind } from "@/lib/concepts/concept-facts";
import { coreAskable } from "@/lib/concepts/concept-item-core-cues";
import { standInCoresOf, targetsOf } from "@/lib/concepts/concept-memory-events";
import { KERN_CORE, kernA1Line, kernStandInLine, type StandInView } from "@/lib/concepts/concept-kern-handover";
import { DB_ITEM_READS, coreFactsOf, cueFormsFor, type ItemFact } from "@/lib/quiz/team-items-reads";

// §1 The choice

/** A Kern's card as the choice reads it; `answered`: some ConceptAttempt names it (rule 4: only an unanswered card is booked). */
export interface StandInItem { id: string; family: string; form: string | null; status: string; holdout: boolean; dedupeKey: string; createdAt: Date; answered: boolean }

/** The facts a Kern's core cue asks, in the CORE block's order: its teachable core facts (`coreFactsOf`), a Theory Kern's onset
 *  or timing claim never (`coreAskable`) — a card asking that claim would not stand for the core. */
export const standInFacts = (kind: CardKind, facts: readonly ItemFact[]): ItemFact[] => coreAskable(kind, coreFactsOf(kind, facts.filter((f) => f.teachable)));

/**
 * The card that stands in for a Kern's dead core item, or null: on its core facts in order (`standInFacts`), the live forward
 * card (`q:forward:<fact>:`) before the live reverse one, the earliest first (createdAt, then id). Never a card he answered, a
 * holdout, one still checking or retired, nor a closed item, a list recall or a study brief (no quick dedupe key of the two
 * forms). Run 7's ART: F1 „… immer Kombinationen“ is asked first; its forward L41 wins over its older reverse L40 and over
 * F2's reverse L42.
 */
export function standInChoice<T extends StandInItem>(kind: CardKind, facts: readonly ItemFact[], items: readonly T[]): T | null {
  const order = (a: T, b: T) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const f of standInFacts(kind, facts)) {
    for (const form of ["forward", "reverse"] as const) {
      const hit = items.filter((i) => i.status === "live" && !i.holdout && !i.answered && i.family === `${form}_cue` && i.form === form
        && i.dedupeKey.startsWith(`q:${form}:${f.id}:`)).sort(order)[0];
      if (hit) return hit;
    }
  }
  return null;
}

/** [A1] The core facts, in the choice's order, a forward card may ask (`cueFormsFor` with a forward redo: its own forward or
 *  one standing in for its reverse; never a form marked unsuitable). */
export const forwardFactsOf = (kind: CardKind, facts: readonly ItemFact[]): string[] =>
  standInFacts(kind, facts).filter((f) => cueFormsFor(f, ["forward"]).includes("forward")).map((f) => f.id);

// §2 The booking

const CAS_TRIES = 3;
const CUE_FAMILIES = ["reverse_cue", "forward_cue"];
type KernCard = StandInItem & { targets: string; version: number; text: string };
/** A Kern as the booking reads it. */
interface KernCards { name: string; kind: CardKind; facts: ItemFact[]; cards: KernCard[] }

/** The Kern `conceptId` with its facts and its quick cards and their answers — null when it is no Kern, has no unmuted core
 *  row (a set-like Kern is studied through its set row) or a live core item serves its core row. */
async function kernCards(userId: string, conceptId: string): Promise<KernCards | null> {
  const [concept] = await DB_ITEM_READS.concepts(userId, [conceptId]);
  if (!concept?.kern || !(await prisma.conceptMemory.count({ where: { userId, unitKind: "core", unitId: conceptId, muted: false } }))) return null;
  const rows = await prisma.conceptItem.findMany({
    where: { userId, conceptId, family: { in: CUE_FAMILIES } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, family: true, form: true, status: true, holdout: true, dedupeKey: true, createdAt: true, targets: true, version: true, text: true },
  });
  if (rows.some((i) => i.family === "forward_cue" && i.form === "core" && i.status === "live" && targetsOf(i.targets).cores.includes(conceptId))) return null;
  const answered = new Set((await prisma.conceptAttempt.findMany({ where: { userId, itemId: { in: rows.map((i) => i.id) } }, select: { itemId: true } })).map((a) => a.itemId));
  return { name: concept.name, kind: concept.kind, facts: await DB_ITEM_READS.conceptFacts(userId, [conceptId]), cards: rows.map((i) => ({ ...i, answered: answered.has(i.id) })) };
}
/** The live card already booked for the Kern's core row (`standInCoresOf`), if any. */
const bookedOf = (k: KernCards, conceptId: string): KernCard | undefined => k.cards.find((i) => i.status === "live" && standInCoresOf(i).includes(conceptId));
/** A card as its line names it: its form and text, the core fact its dedupe key asks (page, text) and its id. */
function viewOf(k: KernCards, card: KernCard): StandInView {
  const fact = k.facts.find((f) => card.dedupeKey.startsWith(`q:${card.form}:${f.id}:`));
  return { form: card.form ?? card.family, text: card.text, page: fact?.page ?? 0, fact: fact?.text ?? "–", id: card.id };
}

/** What a booking did: the Kern's `KERN_CORE` line (null when nothing stands to be said: no Kern, no core row, or a live
 *  core item serves it), and whether this call wrote the booking. */
export interface StandInBooking { line: string | null; wrote: boolean }

/**
 * [P9h2, call 1] Books the stand-in of Kern `conceptId` (see the file header): a live booking is kept (its line again, no
 * write — a re-run of the deciding task names the same card), else `standInChoice`'s card gains the Kern in its
 * `targets.cores` (and the core as its primary when its own has no unmuted memory row) by one CAS on its version while it
 * is live; a lost CAS re-reads, ≤ 3 tries. `why`: the line's tail after the card (default: its core item retired).
 */
export async function bookCoreStandIn(userId: string, conceptId: string, why?: string): Promise<StandInBooking> {
  let name = conceptId;
  for (let tries = 0; tries < CAS_TRIES; tries++) {
    const k = await kernCards(userId, conceptId);
    if (!k) return { line: null, wrote: false };
    name = k.name;
    const booked = bookedOf(k, conceptId);
    if (booked) return { line: kernStandInLine(k.name, viewOf(k, booked), why), wrote: false };
    const pick = standInChoice(k.kind, k.facts, k.cards);
    if (!pick) return { line: kernStandInLine(k.name, null), wrote: false };
    const t = targetsOf(pick.targets);
    const rowed = !!t.primary && (await prisma.conceptMemory.count({ where: { userId, unitKind: t.primary.kind, unitId: t.primary.id, muted: false } })) > 0;
    let raw: Record<string, unknown> = {};
    try { const v: unknown = JSON.parse(pick.targets); if (v && typeof v === "object" && !Array.isArray(v)) raw = v as Record<string, unknown>; } catch { /* `t` holds what it targets */ }
    const targets = { ...t, ...raw, cores: [...new Set([...t.cores, conceptId])], primary: rowed ? t.primary : { kind: "core", id: conceptId } };
    const cas = await prisma.conceptItem.updateMany({ where: { id: pick.id, userId, version: pick.version, status: "live" }, data: { targets: JSON.stringify(targets), version: { increment: 1 } } });
    if (cas.count) return { line: kernStandInLine(k.name, viewOf(k, pick), why), wrote: true };
  }
  return { line: `${KERN_CORE}: „${name}“ — no stand-in: its card changed under ${CAS_TRIES} bookings`, wrote: false };
}

/**
 * [P9h2, call 1 (b)] The end of an upload's item work: every Kern of `lectureIds` with an unmuted core row, no live core item
 * and no live booking, whose core form died (marked unsuitable on one of its core facts — a round-1 death before a card on
 * them was live) or whose core item still waits for its check (a degraded check: it stays `verifying`, and a night never
 * re-authors it, `team-night-authoring.ts › inFlight`), books its stand-in. Only its own writes are named, so a re-run
 * names none; a Kern whose core was never drafted keeps its need, and a night writes it.
 */
export async function sweepStandIns(userId: string, lectureIds: readonly string[]): Promise<string[]> {
  if (!lectureIds.length) return [];
  const kerns = await prisma.concept.findMany({ where: { userId, lectureId: { in: [...lectureIds] }, kern: true, mergedIntoId: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  const lines: string[] = [];
  for (const { id } of kerns) {
    const k = await kernCards(userId, id);
    if (!k || bookedOf(k, id)) continue;
    const dead = standInFacts(k.kind, k.facts).some((f) => f.unsuitable.includes("core"));
    const unchecked = k.cards.some((i) => i.family === "forward_cue" && i.form === "core" && i.status === "verifying" && targetsOf(i.targets).cores.includes(id));
    if (!dead && !unchecked) continue;
    const b = await bookCoreStandIn(userId, id, dead ? undefined : "its core item's check never finished");
    if (b.wrote && b.line) lines.push(b.line);
  }
  return lines;
}

/** [P9h2, A1] Per core-rejected Kern among `kernIds` that has no card to stand in yet (`standInChoice` finds none, none is
 *  booked; a Kern with an unmuted core row and no live core item), its core facts a forward may ask (`forwardFactsOf`), for
 *  `team-item-acceptance.ts › planRejections`. A Kern without such a fact is left out. */
export async function coreForwardsOf(userId: string, kernIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const id of new Set(kernIds)) {
    const k = await kernCards(userId, id);
    if (!k || bookedOf(k, id) || standInChoice(k.kind, k.facts, k.cards)) continue;
    const facts = forwardFactsOf(k.kind, k.facts);
    if (facts.length) out.set(id, facts);
  }
  return out;
}

/** [P9h2, A1] The line per Kern whose core redo also asks a forward of one of its core facts (`kernA1Line`). */
export async function a1Lines(userId: string, a1: readonly { kernId: string; factId: string }[]): Promise<string[]> {
  if (!a1.length) return [];
  const [kerns, facts] = await Promise.all([DB_ITEM_READS.concepts(userId, a1.map((x) => x.kernId)), DB_ITEM_READS.facts(userId, a1.map((x) => x.factId))]);
  return a1.map((x) => {
    const f = facts.find((y) => y.id === x.factId);
    return kernA1Line(kerns.find((y) => y.id === x.kernId)?.name ?? x.kernId, f?.page ?? 0, f?.text ?? "–");
  });
}

// §3 [P9h2 review] The night's re-booking

/**
 * [P9h2 review, P9H2-COR-7] Re-books every Kern whose booked card retired (`team-night.ts › runPlanNight`, before the
 * day's needs): a report, a stale re-check or a grader problem retires a card, and its Kern's core row would wait
 * without an item for good, the review's case after run 9. Each Kern (no merged one) gets `bookCoreStandIn`'s next live,
 * unanswered card or nothing (a live core item or booking serves it, or none is left: no write). Returns the lines of
 * its own writes, so a second night names none.
 */
export async function rebookStandIns(userId: string): Promise<string[]> {
  const gone = await prisma.conceptItem.findMany({
    where: { userId, status: "retired", family: { in: CUE_FAMILIES }, targets: { contains: '"cores":["' } }, select: { family: true, form: true, targets: true },
  });
  const ids = [...new Set(gone.flatMap((i) => standInCoresOf(i)))];
  if (!ids.length) return [];
  const kerns = await prisma.concept.findMany({ where: { userId, id: { in: ids }, kern: true, mergedIntoId: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  const lines: string[] = [];
  for (const { id } of kerns) {
    const b = await bookCoreStandIn(userId, id, "its stand-in retired");
    if (b.wrote && b.line) lines.push(b.line);
  }
  return lines;
}

// §4 [2026-11-28] A Kern no call can serve

/** A Kern whose core row nothing serves and whose CORE block no call composes any more, left without a card by
 *  `serveOpenCores`. `forwardFacts`: its core facts a forward may still ask (`forwardFactsOf`), in the choice's order;
 *  each with its own lecture (the call's LECTURE block); `card`: a live card stood ready but another write beat its booking
 *  — the next night books it, no call tonight. */
export interface OpenCore { kernId: string; name: string; forwardFacts: { id: string; lectureId: string }[]; card: boolean }

/** Why the night books a card for a Kern the upload's sweep never reached (the line's tail). */
const OPEN_WHY = "no call can write its core";
/** Is the Kern's CORE block still composable (`src/lib/quiz/team-items-io.ts › composeQuick`'s rule): a core fact to ask
 *  and „core“ marked on none of them? */
const coreWritable = (k: KernCards): boolean => {
  const core = standInFacts(k.kind, k.facts);
  return core.length > 0 && !core.some((f) => f.unsuitable.includes("core"));
};

/**
 * [2026-11-28, the owner's live data] Every Kern with an unmuted core row that no live core item and no live booking
 * serves and whose core no call can write (`coreWritable`). The upload books such a Kern once, at the end of its item
 * work (`sweepStandIns`), and only if that work ended and a card was live then; a Kern it missed kept a core need, each
 * night planned an `author_quick` holding nothing but that core, the composer had nothing to write, and the call failed
 * after its retries with its `:pro` re-run — 8 Kerns, 16 failed tasks a night, up to 23 nights (2026-11-28). Here, before
 * the day's needs: `bookCoreStandIn`'s card when one is live (0 calls, its `KERN_CORE` line); the rest is returned for
 * `team-night-authoring.ts › authoringTasks`, which plans no core call for it and asks one forward of a core fact
 * instead (A1). A Kern whose core a call can still write keeps its need: a night writes it. Reads: the unserved core
 * rows in three queries, then `kernCards` per Kern left.
 */
export async function serveOpenCores(userId: string): Promise<{ lines: string[]; open: OpenCore[] }> {
  const rows = await prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", muted: false }, select: { unitId: true } });
  if (!rows.length) return { lines: [], open: [] };
  const serving = await prisma.conceptItem.findMany({ where: { userId, status: "live", family: { in: CUE_FAMILIES }, targets: { contains: '"cores":["' } }, select: { targets: true } });
  const served = new Set(serving.flatMap((i) => targetsOf(i.targets).cores));
  const ids = rows.map((r) => r.unitId).filter((id) => !served.has(id));
  if (!ids.length) return { lines: [], open: [] };
  const kerns = await prisma.concept.findMany({ where: { userId, id: { in: ids }, kern: true, mergedIntoId: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  const lines: string[] = [], open: OpenCore[] = [];
  for (const { id } of kerns) {
    const k = await kernCards(userId, id);
    if (!k || bookedOf(k, id) || coreWritable(k)) continue;
    const card = !!standInChoice(k.kind, k.facts, k.cards);
    const b = card ? await bookCoreStandIn(userId, id, OPEN_WHY) : null;
    if (b?.wrote) { if (b.line) lines.push(b.line); continue; }
    const forward = card ? [] : forwardFactsOf(k.kind, k.facts);
    open.push({ kernId: id, name: k.name, forwardFacts: k.facts.filter((f) => forward.includes(f.id)).sort((x, y) => forward.indexOf(x.id) - forward.indexOf(y.id)).map((f) => ({ id: f.id, lectureId: f.lectureId })), card });
  }
  return { lines, open };
}
