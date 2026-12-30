/**
 * His taps in the team library and on the day view (book §5.4.9 `muteUnits`, §6.1 „tracking“, §6.7, O9, D48, D73; P13),
 * through `POST /api/concepts/tracking`: a Kern planned or taken out, a concept, fact or set muted or unmuted, a figure
 * fact confirmed or rejected, a picture fact's first-use tap, the side of a number conflict he keeps.
 *
 * Per request: ownership (another account's id: 404) → a unit still being built refuses (409 „state“: a fix commit would
 * preempt its build commit, `src/lib/team/team-code-roles.ts › completeUnits`) → the Kern cap → the writes. Each write
 * writes only what differs and the row steps run on every tap, so the same tap again writes nothing — or finishes what a
 * cut one left (P13 review DS-05). The rows and flags: `concept-tracking-rows.ts` (one CAS per row, ≤ 2 re-reads, then
 * „busy“; never a `$transaction`, root rule 5; a sweep-only row keeps its `updatedAt`). No tap moves a date (root rule 4:
 * taking a tap back restores the plan; a unit's new row is introduced as a card commit introduces it). A lane-„ladder“
 * concept keeps every ladder column — tracking, Stufe, both dates, exam columns, ride scores, `version` (book §3.2, D5: a
 * flip back resumes from them): its taps write its team columns, core row and units only (P13 review DS-01, DS-02).
 */
// SECTIONS (grep "^// §"): §1 the entry · §2 mute · §3 Kern · §4 figures and conflicts
import { prisma } from "@/lib/db";
import { adoptLegacyConcepts, adoptOnPlan } from "@/lib/concepts/concept-adopt";
import { budgetFor, weekdayOf } from "@/lib/concepts/concept-calendar";
import {
  CONFLICT_CLAIM_PREFIX, CONFLICT_KEPT_NOTE, CONFLICT_LOST_NOTE, CONFLICT_NOTE_PREFIX, claimTime, claimedSide, conflictsNamed,
} from "@/lib/concepts/concept-fact-conflicts";
import { CARD_FACT, commitCardRevision, syncUnitRows } from "@/lib/concepts/concept-fact-store";
import type { TypedCard } from "@/lib/concepts/concept-facts";
import { applyImageTracking, retireImageFact } from "@/lib/concepts/concept-image-facts";
import { dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { CONCEPT_POLICY, kernCapOf, weekdayBudgetOf } from "@/lib/concepts/concept-policy";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import {
  CAS_TRIES, FACT_SELECT, casFact, conceptMuted, coreRowOf, coreRule, isBuilding, noteParts, readConcept, readFact, setFactMuted, setSetMuted,
  teachable, withSweepTimes, writeRowMuted, type ConceptRow, type FactRow,
} from "@/lib/concepts/concept-tracking-rows";
import type { TrackingRequest } from "@/lib/concepts/library-views";

/** Written or not (`capBlocked`: the upload's Kern cap stopped a plan); refused: not his 404, not from a picture 400, a
 *  state this tap does not decide 409 „state“, a row that kept changing — or a conflict side another tap decided
 *  meanwhile (`keepConflictFact`) — 409 „busy“. */
export type TrackingOutcome =
  | { ok: true; wrote: boolean; capBlocked?: number }
  | { ok: false; status: 400 | 404 | 409; error: "not_found" | "not_image" | "state" | "busy" };

/** The note his figure tap leaves on a fact (`ConceptFact.note`, comma-joined parts); a conflict tap's:
 *  `concept-fact-conflicts.ts › CONFLICT_KEPT_NOTE`, `› CONFLICT_LOST_NOTE`. */
export const FIGURE_WRONG_NOTE = "student: figure_wrong";

const NOT_FOUND: TrackingOutcome = { ok: false, status: 404, error: "not_found" };
const STATE: TrackingOutcome = { ok: false, status: 409, error: "state" };
const BUSY: TrackingOutcome = { ok: false, status: 409, error: "busy" };
const done = (wrote: boolean): TrackingOutcome => ({ ok: true, wrote });

// §1 the entry

/** A tracking request whose pair the route checked (a pair it refuses finds nothing to act on: 404). */
export async function applyTracking(userId: string, req: TrackingRequest, now: Date = new Date()): Promise<TrackingOutcome> {
  const { target, id, action } = req;
  if (action === "mute" || action === "unmute") return muteUnits(userId, target, id, action === "mute", now);
  if (action === "plan" || action === "unplan") return target === "concept" ? planConcept(userId, id, action === "plan", now) : NOT_FOUND;
  if (target !== "fact") return NOT_FOUND;
  if (action === "figure_ok" || action === "figure_wrong") return confirmFigureFact(userId, id, action === "figure_ok", now);
  if (action === "conflict_keep") return keepConflictFact(userId, id, now);
  return imageTap(userId, req, now);
}

/** image_ok / image_wrong: `concept-image-facts.ts › applyImageTracking` after the ownership and build checks, then the core rule. */
async function imageTap(userId: string, req: TrackingRequest, now: Date): Promise<TrackingOutcome> {
  const f = await readFact(userId, req.id);
  if (!f) return NOT_FOUND;
  if (isBuilding(f.concept.buildState)) return STATE;
  const r = await withSweepTimes(userId, [f.conceptId], async () => {
    const res = await applyImageTracking(userId, req, now);
    if (res?.ok && res.outcome !== "unchanged") await coreRule(userId, f.conceptId);
    return res;
  });
  if (!r || (!r.ok && r.reason === "fact")) return NOT_FOUND;
  if (!r.ok) return r.reason === "not_image" ? { ok: false, status: 400, error: "not_image" } : r.reason === "closed" ? STATE : BUSY;
  return done(r.outcome !== "unchanged");
}

/** [P13 review DS-05] The same tap again after a cut: the card's revision when its latest one does not show the tap yet
 *  (`stale` over its JSON), then the core rule — both write only what differs. */
async function finishTap(userId: string, conceptId: string, stale: (card: Partial<TypedCard>) => boolean, note: string, now: Date): Promise<TrackingOutcome> {
  return withSweepTimes(userId, [conceptId], async () => {
    const latest = await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId }, orderBy: { rev: "desc" }, select: { card: true } });
    const revise = !!latest && stale(parseJson<Partial<TypedCard>>(latest.card, {}));
    if (revise) await commitCardRevision(userId, conceptId, "fix", null, now, note);
    return done((await coreRule(userId, conceptId)) > 0 || revise);
  });
}

// §2 mute

/**
 * „Nicht mehr abfragen“ / „Wieder abfragen“: a fact's own row and flag; a set's flag and set row; a concept's facts —
 * every one a card lists, not only the taught ones, so a fact that turns teachable later (a figure's or a picture's
 * „Stimmt“, a kept conflict side) stays muted with it (P13 review DS-04) —, its non-dropped sets, its procedure rows and a
 * lane-„ladder“ concept's core row (muted; back while Kern), never its tracking columns (DS-01, DS-03). A tracked ladder
 * concept the deck heal has not adopted yet is adopted first (its core row). Then the unit's rows (`writeAll`). A dropped
 * set: 409 „state“. Whether a concept counts as muted: `concept-tracking-rows.ts › conceptMuted`.
 */
export async function muteUnits(userId: string, target: "concept" | "fact" | "set", id: string, muted: boolean, now: Date = new Date()): Promise<TrackingOutcome> {
  if (target === "fact") {
    const f = await readFact(userId, id);
    if (!f) return NOT_FOUND;
    if (isBuilding(f.concept.buildState)) return STATE;
    return writeAll(userId, f.conceptId, f.concept.lane, now, f.muted === muted ? [] : [() => setFactMuted(userId, f, muted)]);
  }
  if (target === "set") {
    const s = await prisma.conceptFactSet.findFirst({ where: { id, userId }, select: { id: true, conceptId: true, muted: true, status: true, concept: { select: { buildState: true, lane: true } } } });
    if (!s) return NOT_FOUND;
    if (isBuilding(s.concept.buildState) || s.status === "dropped") return STATE;
    return writeAll(userId, s.conceptId, s.concept.lane, now, s.muted === muted ? [] : [() => setSetMuted(userId, s.id, muted)]);
  }
  const read = await readConcept(userId, id);
  if (!read) return NOT_FOUND;
  if (isBuilding(read.buildState)) return STATE;
  const c = await adoptedFirst(userId, read, now);
  if (!c) return BUSY;
  const left = { userId, conceptId: c.id, muted: !muted };
  const [facts, sets, procs] = await Promise.all([
    prisma.conceptFact.findMany({ where: { ...left, status: { in: CARD_FACT } }, orderBy: [{ page: "asc" }, { ordinal: "asc" }], select: FACT_SELECT }),
    prisma.conceptFactSet.findMany({ where: { ...left, status: { not: "dropped" } }, select: { id: true } }),
    prisma.conceptMemory.findMany({ where: { ...left, unitKind: "procedure" }, select: { unitId: true } }),
  ]);
  const row = (unitKind: string, unitId: string, to: boolean) => () => writeRowMuted(userId, { unitKind, unitId }, to).then((r) => (r === "busy" ? r : Number(r === true)));
  return writeAll(userId, c.id, c.lane, now, [
    ...procs.map((p) => row("procedure", p.unitId, muted)), ...sets.map((x) => () => setSetMuted(userId, x.id, muted)),
    ...(c.lane === "team" ? [] : [row("core", c.id, muted || !c.kern)]), ...facts.map((f) => () => setFactMuted(userId, f, muted)),
  ]);
}

/** A tracked lane-„ladder“ concept the deck heal has not adopted yet is adopted first (`concept-adopt.ts ›
 *  adoptLegacyConcepts`: its core row, P11); any other as read. Null: still not adopted (a concurrent heal holds it) or gone. */
async function adoptedFirst(userId: string, c: ConceptRow, now: Date): Promise<ConceptRow | null> {
  if (c.lane === "team" || c.dialsAdoptedAt || !c.tracked) return c;
  await adoptLegacyConcepts(userId, now);
  const a = await readConcept(userId, c.id);
  return a?.dialsAdoptedAt ? a : null;
}

/** A tap's writes in order up to a refused one, then — either way, and also when there was nothing to write, so the same
 *  tap again finishes a cut one — the unit's rows by the commit's rule (`syncUnitRows`: a set the tap broke or re-formed
 *  gets its rows; it reads the flags, so a later commit keeps them) and a team unit's core rule, the sweep-only rows' times
 *  kept. Busy, or whether anything was written. */
async function writeAll(userId: string, conceptId: string, lane: string, now: Date, writes: readonly (() => Promise<number | "busy">)[]): Promise<TrackingOutcome> {
  let wrote = 0, busy = false;
  for (const w of writes) {
    const r = await w();
    if ((busy = r === "busy")) break;
    wrote += r as number;
  }
  wrote += await withSweepTimes(userId, [conceptId], async () =>
    ((await syncUnitRows(userId, conceptId, now))?.created ?? 0) + (lane === "team" ? await coreRule(userId, conceptId) : 0));
  return busy ? BUSY : done(wrote > 0);
}

// §3 Kern

/**
 * „Einplanen“ / „Aus dem Kern nehmen“ (book §6.7, D38, D73). Muted (`conceptMuted`): 409 „state“. Team: at the upload's
 * cap (its unmerged lane-team Kern counted, `kernCapFor`) `capBlocked`, nothing written; else Kern + kernLocked by a CAS
 * on `version` (+1), the card's revision (`fix` „kern_plan“ | „kern_unplan“, introducing a ready core) and the core rule;
 * the same tap again finishes a cut one (`finishTap`). A topic's last Kern may go (kernLocked keeps it out of the next
 * Reader's hand-over). Ladder: `ladderPlan`.
 */
async function planConcept(userId: string, id: string, plan: boolean, now: Date): Promise<TrackingOutcome> {
  const c = await readConcept(userId, id);
  if (!c) return NOT_FOUND;
  if (isBuilding(c.buildState)) return STATE;
  const taught = (await prisma.conceptFact.findMany({ where: { userId, conceptId: c.id }, select: FACT_SELECT })).filter(teachable);
  if (conceptMuted(c, taught, await coreRowOf(userId, c.id))) return STATE;
  if (c.lane !== "team") return ladderPlan(userId, c, plan, now);
  if (c.kern === plan) return finishTap(userId, c.id, (card) => card.kern !== plan, plan ? "kern_plan" : "kern_unplan", now);
  const cap = plan ? await kernCapFor(userId, now) : 0;
  for (let t = 0; t < CAS_TRIES; t++) {
    const x = t ? await readConcept(userId, c.id) : c;
    if (!x) return NOT_FOUND;
    if (x.kern === plan) return done(false);
    if (plan && await prisma.concept.count({ where: { userId, lane: "team", kern: true, mergedIntoId: null, lecture: { uploadId: c.lecture.uploadId } } }) >= cap) {
      return { ok: true, wrote: false, capBlocked: cap };
    }
    if (!(await prisma.concept.updateMany({ where: { id: c.id, userId, version: x.version }, data: { kern: plan, kernLocked: true, version: { increment: 1 } } })).count) continue;
    await withSweepTimes(userId, [c.id], async () => {
      await commitCardRevision(userId, c.id, "fix", null, now, plan ? "kern_plan" : "kern_unplan");
      await coreRule(userId, c.id);
    });
    return done(true);
  }
  return BUSY;
}

/** `concept-policy.ts › kernCapOf` over his weekday budget of the 7 days from today (`budgetFor`, as the day view's). */
async function kernCapFor(userId: string, now: Date): Promise<number> {
  const planning = dialPlanningFor(userId, now);
  const [{ calendar, examDays }, cfg] = await Promise.all([planning.study(), prisma.appConfig.findUnique({ where: { userId }, select: { conceptKernCap: true } })]);
  const week = Array.from({ length: 7 }, (_, i) => ({ weekday: weekdayOf(planning.today + i), minutes: budgetFor(planning.today + i, calendar, examDays) }));
  return kernCapOf(cfg?.conceptKernCap ?? null, CONCEPT_POLICY.kern, weekdayBudgetOf(week));
}

/**
 * A lane-„ladder“ concept's Kern tap (P11's adoption; P13 review DS-01, DS-02): no cap, card revision or twin write (the
 * next deck heal handles twins), none of its ladder columns. Tracked, not adopted: adopted first (`concept-adopt.ts ›
 * adoptLegacyConcepts`). Untracked: a plan joins the depth dial on the team side (`› adoptOnPlan`: Kern, KIND, module
 * code, `dialsAdoptedAt` and a core row as a new unit — also on a repeat, which finishes a cut one); an unplan of one
 * never adopted has nothing to do. Then Kern + kernLocked by a CAS on those two flags (`writeLadder`) and its core row
 * (live while Kern) — a plan brings the core back first, an unplan takes the Kern first: a cut tap never leaves a Kern
 * with a muted core, his mute's look (`conceptMuted`), so the same tap again finishes it.
 */
async function ladderPlan(userId: string, c: ConceptRow, plan: boolean, now: Date): Promise<TrackingOutcome> {
  if (!c.dialsAdoptedAt && !c.tracked && !plan) return done(false);
  let wrote = false;
  if (!c.dialsAdoptedAt || (plan && !c.tracked)) {
    wrote = c.tracked ? (await adoptLegacyConcepts(userId, now)).adopted > 0 : await adoptOnPlan(userId, c.id, now);
    const a = await readConcept(userId, c.id);
    if (!a) return NOT_FOUND;
    if (!a.dialsAdoptedAt) return BUSY;
    c = a;
  }
  const core = () => writeRowMuted(userId, { unitKind: "core", unitId: c.id }, !plan);
  const before = plan ? await core() : false;
  if (before === "busy") return BUSY;
  const w = await writeLadder(userId, c.id, (x) => (x.kern === plan && x.kernLocked ? null : { kern: plan, kernLocked: true }));
  if (w === "busy") return BUSY;
  if (w === "gone") return NOT_FOUND;
  const after = plan ? false : await core();
  if (after === "busy") return BUSY;
  return done(wrote || before === true || after === true || w === "wrote");
}

/** A lane-„ladder“ concept's Kern flags by a CAS on the two flags read — never a ladder column or its `version` (P11). */
async function writeLadder(userId: string, id: string, patch: (c: ConceptRow) => { kern: boolean; kernLocked: boolean } | null): Promise<"wrote" | "same" | "gone" | "busy"> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const c = await readConcept(userId, id);
    if (!c) return "gone";
    const data = patch(c);
    if (!data) return "same";
    if ((await prisma.concept.updateMany({ where: { id, userId, lane: "ladder", kern: c.kern, kernLocked: c.kernLocked }, data })).count) return "wrote";
  }
  return "busy";
}

// §4 figures and conflicts

/**
 * A figure fact's tap (O9, D48) on `figure_pending`: „Stimmt“ → `verified` by him and the card's revision (`fix`
 * „figure_ok“) that introduces it (T1 or spaced T2: a phase-new row on its intake day; other T2: sweep-only, no date; T3:
 * none; a muted fact none, `muteUnits`); „Stimmt nicht“ → `retired` by him (`FIGURE_WRONG_NOTE`, `revTo`), then
 * `retireImageFact` („figure_wrong“). The same „Stimmt“ again finishes a revision a cut one left (`finishTap`: the latest
 * card still waits for the figure); a repeated „Stimmt nicht“ finishes a cut cleanup. Else 409 „state“. Then the core rule.
 */
export async function confirmFigureFact(userId: string, factId: string, correct: boolean, now: Date = new Date()): Promise<TrackingOutcome> {
  const f = await readFact(userId, factId);
  if (!f) return NOT_FOUND;
  if (isBuilding(f.concept.buildState)) return STATE;
  const decided = (x: FactRow) => (correct ? x.status === "verified" && x.verifiedBy === "student" : x.status === "retired" && noteParts(x.note).includes(FIGURE_WRONG_NOTE));
  if (correct && decided(f)) return finishTap(userId, f.conceptId, (card) => !!card.pending?.figure?.includes(f.id), "figure_ok", now);
  if (!decided(f) && f.status !== "figure_pending") return STATE;
  return withSweepTimes(userId, [f.conceptId], async () => {
    let wrote: boolean;
    if (decided(f)) wrote = (await retireImageFact(userId, factId, f.conceptId, now, true, "figure_wrong")).done;
    else {
      const cas = await casFact(userId, factId, (x) => (x.status !== "figure_pending" ? null
        : correct ? { status: "verified", verifiedBy: "student" } : { status: "retired", verifiedBy: "student", note: FIGURE_WRONG_NOTE, revTo: x.concept.cardRev }));
      if (cas === "busy") return BUSY;
      if (!cas.wrote) return cas.row && decided(cas.row) ? done(false) : cas.row ? STATE : NOT_FOUND;
      if (correct) await commitCardRevision(userId, f.conceptId, "fix", null, now, "figure_ok");
      else await retireImageFact(userId, factId, f.conceptId, now, false, "figure_wrong");
      wrote = true;
    }
    if (wrote) await coreRule(userId, f.conceptId);
    return done(wrote);
  });
}

/** The verifier a figure fact the night confirmed names (`ConceptFact.verifiedBy`): code, never „student“ — no word of his
 *  stands behind it, so a model's re-check may still drop it, and a confident error resting on it still gets its key check. */
export const FIGURE_TRUSTED_BY = "code";

/**
 * [owner, 2026-11-01] With his „Stimmt“ switched off (`CONCEPT_POLICY.pictureTaps`) the night confirms his figure facts itself
 * (`team-night.ts › runPlanNight`, before it plans the day, so its authors already see them): every `figure_pending` fact of a
 * built unit turns `verified` by `FIGURE_TRUSTED_BY`, and its unit gets ONE revision (`fix` „figure_auto“) that introduces
 * them as „Stimmt“ would, then the core rule. A unit still being built waits for a later night; a fact that changed meanwhile
 * stays as it is (the CAS). How many it confirmed.
 */
export async function trustFigureFacts(userId: string, now: Date = new Date()): Promise<number> {
  const pending = await prisma.conceptFact.findMany({
    where: { userId, status: "figure_pending", concept: { mergedIntoId: null } },
    select: { id: true, conceptId: true, concept: { select: { buildState: true } } },
  });
  const byUnit = new Map<string, string[]>();
  for (const f of pending) if (!isBuilding(f.concept.buildState)) byUnit.set(f.conceptId, [...(byUnit.get(f.conceptId) ?? []), f.id]);
  let confirmed = 0;
  for (const [conceptId, ids] of byUnit) {
    confirmed += await withSweepTimes(userId, [conceptId], async () => {
      let wrote = 0;
      for (const id of ids) {
        const cas = await casFact(userId, id, (x) => (x.status === "figure_pending" && !isBuilding(x.concept.buildState) ? { status: "verified", verifiedBy: FIGURE_TRUSTED_BY } : null));
        if (cas !== "busy" && cas.wrote) wrote++;
      }
      if (wrote) {
        await commitCardRevision(userId, conceptId, "fix", null, now, "figure_auto");
        await coreRule(userId, conceptId);
      }
      return wrote;
    });
  }
  return confirmed;
}

/** A side he kept: `verified` with `CONFLICT_KEPT_NOTE` — settled, or a claim still naming its other sides (`claimedSide`). */
const kept = (x: FactRow): boolean => x.status === "verified" && noteParts(x.note).includes(CONFLICT_KEPT_NOTE);
/** A side as two keeps of one conflict weigh it: its id and when he chose it (a settled side: never behind a claim). */
type Choice = { id: string; at: number };
/** Is choice `a` ahead of `b`? The later one — his last tap —, on the same instant the smaller id. */
const ahead = (a: Choice, b: Choice): boolean => a.at > b.at || (a.at === b.at && a.id < b.id);
/** A conflict side's note with `add` in place of any kept note, lost note and claim instant; `settle` drops its
 *  `conflict_of:` entries too. */
const sideNote = (note: string | null, add: readonly string[], settle = false): string =>
  [...noteParts(note).filter((n) => n !== CONFLICT_KEPT_NOTE && n !== CONFLICT_LOST_NOTE && !n.startsWith(CONFLICT_CLAIM_PREFIX)
    && !(settle && n.startsWith(CONFLICT_NOTE_PREFIX))), ...add].join(",");

/** The direct partners of a conflict side (`concept-fact-conflicts.ts`): the facts its note names and those naming it, his
 *  only, by id. */
async function sidesOf(userId: string, f: FactRow): Promise<FactRow[]> {
  const named = conflictsNamed(f.note);
  const [others, naming] = await Promise.all([
    named.length ? prisma.conceptFact.findMany({ where: { userId, id: { in: named } }, select: FACT_SELECT }) : Promise.resolve([] as FactRow[]),
    prisma.conceptFact.findMany({ where: { userId, note: { contains: `${CONFLICT_NOTE_PREFIX}${f.id}` } }, select: FACT_SELECT }),
  ]);
  return [...new Map([...others, ...naming.filter((p) => conflictsNamed(p.note).includes(f.id))].filter((p) => p.id !== f.id).map((p) => [p.id, p])).values()]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * A side of the conflict `me` keeps, judged inside its CAS on the fresh row — never on an earlier read (P13 review r2:
 * COR2-01, DS2-01, RR2-RT-01): conflicted, or a claim behind `me` → retired as lost (by him, its entries kept,
 * `CONFLICT_LOST_NOTE` in place of a kept note or claim instant, `revTo`), then its items (`retireImageFact`
 * „conflict_lost“): true. Never retired: a claim ahead of `me` ("ahead") and a settled side ("settled"). Anything else
 * (lost already, never part of a conflict): false.
 */
async function loseSide(userId: string, id: string, me: Choice, now: Date): Promise<boolean | "ahead" | "settled" | "busy"> {
  const cas = await casFact(userId, id, (x) => (x.status === "conflicted" || (claimedSide(x) && ahead(me, { id: x.id, at: claimTime(x.note) }))
    ? { status: "retired", verifiedBy: "student", revTo: x.concept.cardRev, note: sideNote(x.note, [CONFLICT_LOST_NOTE]) } : null));
  if (cas === "busy") return cas;
  if (cas.wrote && cas.row) {
    await retireImageFact(userId, id, cas.row.conceptId, now, false, "conflict_lost");
    return true;
  }
  return !cas.row || !kept(cas.row) ? false : claimedSide(cas.row) ? "ahead" : "settled";
}

/**
 * His choice on a number conflict (P9d H19, `concept-fact-conflicts.ts`), safe against a tap on another side of it at
 * any moment, from any device (P13 review COR-03; round 2: every decision inside a CAS on the fresh row):
 * (1) the side is claimed — conflicted → `verified` with `CONFLICT_KEPT_NOTE` and this tap's instant
 * (`conflict_claim:<ms>`), its `conflict_of:` entries kept until it settles; a claim of his not settled yet (a keep cut
 * after its claim) takes this tap's instant; (2) each direct partner (`loseSide`): a conflicted one, or a claim behind
 * this one, retires; a claim ahead of it — a later tap, on the same instant the smaller id — wins: this call yields
 * (409 „busy“; that side's keep retires this one); a settled side is never undone: this side retires instead (409
 * „busy“); a lost partner's cleanup is finished again while this side is unsettled; (3) the card's revision (`fix`
 * „conflict_kept“), then the settle — by him, its entries and instant replaced by `CONFLICT_KEPT_NOTE` — unless a later
 * tap retired it meanwhile (409 „busy“). An unsettled claim stays an open side on his screens
 * (`concept-fact-conflicts.ts › claimedSide`): the same tap again finishes a cut one, a tap on another side decides
 * against it. A chain's far side stays conflicted. A settled side retires a partner still conflicted, else writes
 * nothing; a retired or never conflicted fact, or a side being built: 409 „state“. Its `muted` flag stays (a muted
 * concept's side stays muted). Then — on every way out, once anything was written — the core rules.
 */
export async function keepConflictFact(userId: string, factId: string, now: Date = new Date()): Promise<TrackingOutcome> {
  const f = await readFact(userId, factId);
  if (!f) return NOT_FOUND;
  if (isBuilding(f.concept.buildState) || (f.status !== "conflicted" && !kept(f))) return STATE;
  const before = await sidesOf(userId, f);
  if (before.some((p) => (p.status === "conflicted" || kept(p)) && isBuilding(p.concept.buildState))) return STATE;
  const unsettled = f.status === "conflicted" || claimedSide(f);
  const units = [...new Set([f.conceptId, ...before.map((p) => p.conceptId)])];
  return withSweepTimes(userId, units, async () => {
    let wrote = false, me: Choice = { id: factId, at: Number.POSITIVE_INFINITY };
    /** Every way out: the core rules of the units touched once anything was written (a yield after a retire too). */
    const end = async (out: TrackingOutcome): Promise<TrackingOutcome> => {
      if (wrote) for (const id of units) await coreRule(userId, id);
      return out;
    };
    if (unsettled) {
      const at = now.getTime(), note = (x: FactRow) => sideNote(x.note, [CONFLICT_KEPT_NOTE, `${CONFLICT_CLAIM_PREFIX}${at}`]);
      const claim = await casFact(userId, factId, (x) => (x.status === "conflicted" ? { status: "verified", note: note(x) }
        : claimedSide(x) && claimTime(x.note) < at ? { note: note(x) } : null));
      if (claim === "busy") return BUSY;
      if (!claim.row) return NOT_FOUND;
      if (!claim.wrote && !kept(claim.row)) return STATE;   // decided meanwhile: another side's keep retired it
      wrote = claim.wrote;
      me = { id: factId, at: claim.wrote ? at : claimedSide(claim.row) ? claimTime(claim.row.note) : Number.POSITIVE_INFINITY };
    }
    for (const p of await sidesOf(userId, f)) {
      const r = await loseSide(userId, p.id, me, now);
      if (r === "busy" || r === "ahead") return end(BUSY);   // ahead: a later tap chose that side — its keep retires this one
      if (r === "settled") {   // a settled side is never undone: this one gives way
        wrote = (await loseSide(userId, factId, { id: p.id, at: Number.POSITIVE_INFINITY }, now)) === true || wrote;
        return end(BUSY);
      }
      if (r) wrote = true;
      else if (unsettled && p.status === "retired" && noteParts(p.note).includes(CONFLICT_LOST_NOTE)) {
        wrote = (await retireImageFact(userId, p.id, p.conceptId, now, true, "conflict_lost")).done || wrote;
      }
    }
    const x = await readFact(userId, factId);
    if (!x || !kept(x)) return end(BUSY);   // a later tap on another side retired it meanwhile
    if (claimedSide(x)) {
      await commitCardRevision(userId, f.conceptId, "fix", null, now, "conflict_kept");
      wrote = true;
      const settled = await casFact(userId, factId, (y) => (claimedSide(y) ? { verifiedBy: "student", note: sideNote(y.note, [CONFLICT_KEPT_NOTE], true) } : null));
      if (settled === "busy" || !settled.row || !kept(settled.row)) return end(BUSY);
    }
    return end(done(wrote));
  });
}
