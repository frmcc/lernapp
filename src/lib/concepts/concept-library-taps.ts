/**
 * The day view's tap lines of the Konzept-Lernen team engine (book §6.6 item 5, D48, D49, D72; P13, P15): the facts
 * waiting for his „Stimmt“ — figure facts, and facts read from a picture that he answered an item on without confirming
 * them —, yesterday's Kern per lecture („Kern gestern: A, B, C — tippen zum Tauschen“), the open number conflicts
 * („Welche Angabe gilt?“) and the merge proposals („Zusammenführen?“, `concept-graph-view.ts › mergeTapViews`), as
 * `study-views.ts › ConceptDayView.taps`; the lecture detail reads its upload's conflicts here too.
 *
 * Reads only, every query scoped to the user. Nothing of a unit still being built (`buildState` pending or unbuilt: the
 * tracking route refuses it) and never an item's text or key: a picture fact's entry carries no words, a figure fact's
 * (never taught before his tap) its own. P15 adds the merge taps. A merge moves facts onto the surviving unit and keeps
 * their own lecture (`ConceptFact.lectureId`): a tap names the lecture whose detail lists the fact (its unit's) and the
 * slide in the fact's own lecture (its „VL n“, module and page).
 */
import type { Prisma } from "@prisma/client";
import { prisma, readOrParts } from "@/lib/db";
import { berlinDateOfDay, studyDayNumber } from "@/lib/concepts/concept-days";
import { CONFLICT_NOTE_PREFIX, conflictGroups, conflictsNamed } from "@/lib/concepts/concept-fact-conflicts";
import { mergeTapViews } from "@/lib/concepts/concept-graph-view";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { IMAGE_ANCHOR } from "@/lib/concepts/concept-image-facts";
import { lectureInfo, type LectureInfo } from "@/lib/concepts/concept-item-views";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import type { ConceptDayView, ConflictTapView, FigureTapView } from "@/lib/concepts/study-views";

// SECTIONS (grep "^// §"): §1 facts awaiting his „Stimmt“ · §2 Kern of yesterday · §3 number conflicts · §4 the day's taps

/** A unit's build states before its card exists: no facet, fact or tap of it is shown (the tracking route answers 409 „state“). */
export const UNIT_BUILDING_STATES: readonly string[] = ["pending", "unbuilt"];
/** A unit whose facts may be shown and tapped: not merged away, its card built (or a ladder concept's). */
const BUILT_UNIT = { mergedIntoId: null, buildState: { notIn: [...UNIT_BUILDING_STATES] } };
/** States of a picture fact a first-use tap is still owed for (`concept-image-facts.ts › imageChecksOf` reads the same). */
export const IMAGE_TAP_OPEN: readonly string[] = ["verified", "anchored"];
/** Statuses a conflict group is read over: its open sides (conflicted, or a kept side not settled yet: verified), and decided
 *  ones whose `conflict_of:` entries still link the rest. */
const CONFLICT_READ = ["conflicted", "retired", "verified"];
/** Ids one IN list names at most (chunked reads; an OR goes out through `src/lib/db.ts › readOrParts`). */
const ID_CHUNK = 200;

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** „K12“ → 12: handles number the units of an upload; one without a number sorts last. */
export const handleNumber = (handle: string): number => { const m = /\d+/.exec(handle); return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER; };
const chunks = <T,>(xs: readonly T[]): T[][] => Array.from({ length: Math.ceil(xs.length / ID_CHUNK) }, (_, i) => xs.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK));

// §1 facts awaiting his „Stimmt“

/** A fact as a tap line reads it: its own lecture (the slide), its unit's lecture (where its lecture detail lists it) and
 *  when that lecture came. */
const TAP_FACT = {
  id: true, lectureId: true, page: true, text: true, moduleCode: true,
  concept: { select: { lectureId: true, lecture: { select: { createdAt: true } } } },
} as const;
type TapFact = Awaited<ReturnType<typeof readTapFacts>>[number];
const readTapFacts = (where: Prisma.ConceptFactWhereInput) => prisma.conceptFact.findMany({ where, select: TAP_FACT });
/** A tap with the age of its lecture, which orders the line. */
interface TapRow { view: FigureTapView; at: number }

/** Lecture by lecture (oldest first), then by page; a figure fact before a picture fact on the same page. */
const byLectureThenPage = (a: TapRow, b: TapRow): number => a.at - b.at || cmp(a.view.lectureId, b.view.lectureId) || a.view.page - b.view.page
  || cmp(a.view.anchorKind ?? "figure", b.view.anchorKind ?? "figure") || cmp(a.view.factId, b.view.factId);

/** The lectures a fact names: its own (the slide's „VL n“ and module) — its unit's where that one is gone. */
const slideOf = (info: ReadonlyMap<string, LectureInfo>, f: { lectureId: string; concept: { lectureId: string } }): LectureInfo | undefined =>
  info.get(f.lectureId) ?? info.get(f.concept.lectureId);

async function tapRows(userId: string, facts: readonly TapFact[], kind: "figure" | "image"): Promise<TapRow[]> {
  if (!facts.length) return [];
  const info = await lectureInfo(userId, facts.flatMap((f) => [f.lectureId, f.concept.lectureId]));
  return facts.map((f) => {
    const l = slideOf(info, f);
    return {
      at: f.concept.lecture.createdAt.getTime(),
      view: { factId: f.id, lectureId: f.concept.lectureId, lectureNo: l?.no ?? 0, moduleCode: l?.moduleCode || f.moduleCode, page: f.page, text: kind === "figure" ? f.text : "", anchorKind: kind },
    };
  });
}

/** The facts an item rests on: its primary fact first, then the facts its targets name (as the first-use tap reads them). */
function factsOfTargets(targets: string): string[] {
  const t = targetsOf(targets);
  return [...new Set([...(t.primary?.kind === "fact" ? [t.primary.id] : []), ...t.facts])];
}

/** Of these facts, those he answered an item resting on — in any Runde or mock, whatever became of the answer: the
 *  Runde's first-use tap (`concept-image-facts.ts › imageChecksOf`) never comes back for them. */
async function answeredFacts(userId: string, factIds: readonly string[]): Promise<Set<string>> {
  const want = new Set(factIds);
  const restsOn = new Map<string, string[]>();
  const items = await readOrParts(factIds.map((id) => ({ targets: { contains: id } })),
    (OR) => prisma.conceptItem.findMany({ where: { userId, OR }, select: { id: true, targets: true } }));
  for (const item of items) {
    const ids = factsOfTargets(item.targets).filter((id) => want.has(id));
    if (ids.length) restsOn.set(item.id, ids);
  }
  const out = new Set<string>();
  for (const part of chunks([...restsOn.keys()])) {
    const answers = await prisma.conceptAttempt.findMany({ where: { userId, itemId: { in: part } }, select: { itemId: true }, distinct: ["itemId"] });
    for (const a of answers) for (const id of restsOn.get(a.itemId) ?? []) out.add(id);
  }
  return out;
}

/** His figure facts (`figure_pending`, D48) of built units, each with its words. */
async function figureRows(userId: string): Promise<TapRow[]> {
  return tapRows(userId, await readTapFacts({ userId, status: "figure_pending", concept: BUILT_UNIT }), "figure");
}

/** His facts read from a picture (anchorKind „image“) still owed a first-use tap — verified or anchored, not confirmed
 *  by him, not muted — that he answered an item on, of built units; never their words. */
async function imageRows(userId: string): Promise<TapRow[]> {
  const facts = await readTapFacts({
    userId, anchorKind: IMAGE_ANCHOR, status: { in: [...IMAGE_TAP_OPEN] }, muted: false, OR: [{ verifiedBy: null }, { verifiedBy: { not: "student" } }], concept: BUILT_UNIT,
  });
  if (!facts.length) return [];
  const answered = await answeredFacts(userId, facts.map((f) => f.id));
  return tapRows(userId, facts.filter((f) => answered.has(f.id)), "image");
}

/** „{n} Abbildungs-Fakten warten auf dein „Stimmt““: his figure facts (D48), by lecture, then by page. */
export async function figureTapViews(userId: string): Promise<FigureTapView[]> {
  return (await figureRows(userId)).sort(byLectureThenPage).map((r) => r.view);
}

/** The picture facts he answered an item on without confirming them (anchorKind "image", `text` ""), by lecture, then by
 *  page: their tap passed in the Runde, so the day offers it again. */
export async function imageTapViews(userId: string): Promise<FigureTapView[]> {
  return (await imageRows(userId)).sort(byLectureThenPage).map((r) => r.view);
}

// §2 Kern of yesterday

/**
 * „Kern gestern: A, B, C — tippen zum Tauschen“: his lane-team lectures whose first card revisions (`build`, rev 1) were
 * committed on study day `today − 1`, each with the names of its unmerged Kern units of built cards in handle order; a
 * lecture without one is left out. Lectures oldest first.
 */
export async function kernTapViews(userId: string, today: number): Promise<ConceptDayView["taps"]["kern"]> {
  const revisions = await prisma.conceptCardRevision.findMany({
    where: { userId, rev: 1, reason: "build", createdAt: { gte: berlinDateOfDay(today - 1), lt: berlinDateOfDay(today + 1) }, concept: { lecture: { lane: "team" } } },
    select: { createdAt: true, concept: { select: { lectureId: true } } },
  });
  const ids = [...new Set(revisions.filter((r) => studyDayNumber(r.createdAt) === today - 1).map((r) => r.concept.lectureId))];
  if (!ids.length) return [];
  const [lectures, kern, info] = await Promise.all([
    prisma.conceptLecture.findMany({ where: { userId, id: { in: ids }, lane: "team" }, select: { id: true, title: true, moduleCode: true, createdAt: true } }),
    prisma.concept.findMany({ where: { userId, lectureId: { in: ids }, kern: true, ...BUILT_UNIT }, select: { lectureId: true, handle: true, name: true } }),
    lectureInfo(userId, ids),
  ]);
  return lectures.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || cmp(a.id, b.id)).flatMap((l) => {
    const names = kern.filter((k) => k.lectureId === l.id).sort((a, b) => handleNumber(a.handle) - handleNumber(b.handle) || cmp(a.handle, b.handle)).map((k) => k.name);
    return names.length ? [{ lectureId: l.id, lectureNo: info.get(l.id)?.no ?? 0, lectureTitle: l.title, moduleCode: l.moduleCode, names }] : [];
  });
}

// §3 number conflicts

/** A fact as a conflict group reads it: its own lecture (the slide) and its unit's (its lecture detail, its upload). */
const CONFLICT_FACT = {
  id: true, lectureId: true, status: true, note: true, subject: true, page: true, anchor: true, sourceId: true, moduleCode: true,
  concept: { select: { lectureId: true, buildState: true, lecture: { select: { uploadId: true, createdAt: true } } } },
} as const;

/**
 * The open number conflicts of his uploads (`concept-fact-conflicts.ts › conflictGroups`, P9d): one view per group of at
 * least `minSides` sides with a side in the uploads, none touching a unit still being built. The groups run once over the
 * uploads' conflicted, retired and verified facts — by their unit's lecture or their own (a merge moves a fact onto
 * another lecture's unit and keeps its own) — plus the partners their `conflict_of:` entries name, so a group a merge
 * spans stays whole and both lectures list it. A side is its fact with its unit's lecture (whose detail lists it) and the
 * slide in its own lecture (its „VL n“, file, page and verbatim anchor; that lecture's id as `slideLectureId` where it is
 * not the unit's, VIS15-4); sides in (lecture, page) order, the view's
 * lectures, module and subject the first side's. `uploadId` null: every upload of his with an open side — a conflicted
 * fact, or a kept side not settled yet (verified, still naming its partners: `› claimedSide`, P13 review r2). Groups by
 * the first side's unit lecture (oldest first), then by page.
 */
export async function uploadConflicts(userId: string, uploadId: string | null, minSides: number): Promise<ConflictTapView[]> {
  const uploads = uploadId !== null ? [uploadId] : [...new Set((await prisma.conceptFact.findMany({
    where: { userId, OR: [{ status: "conflicted" }, { status: "verified", note: { contains: CONFLICT_NOTE_PREFIX } }] },
    select: { concept: { select: { lecture: { select: { uploadId: true } } } } },
  })).map((f) => f.concept.lecture.uploadId))];
  if (!uploads.length) return [];
  const lectures = new Set((await prisma.conceptLecture.findMany({ where: { userId, uploadId: { in: uploads } }, select: { id: true } })).map((l) => l.id));
  const facts = await prisma.conceptFact.findMany({
    where: { userId, status: { in: CONFLICT_READ }, OR: [{ concept: { lecture: { uploadId: { in: uploads } } } }, { lectureId: { in: [...lectures] } }] },
    select: CONFLICT_FACT,
  });
  const byId = new Map(facts.map((f) => [f.id, f]));
  const named = [...new Set(facts.flatMap((f) => conflictsNamed(f.note)))].filter((id) => !byId.has(id));
  for (const part of chunks(named)) {
    for (const f of await prisma.conceptFact.findMany({ where: { userId, id: { in: part }, status: { in: CONFLICT_READ } }, select: CONFLICT_FACT })) byId.set(f.id, f);
  }
  const uploadSet = new Set(uploads);
  const inUploads = (id: string) => { const f = byId.get(id); return !!f && (uploadSet.has(f.concept.lecture.uploadId) || lectures.has(f.lectureId)); };
  const groups = conflictGroups([...byId.values()])
    .filter((g) => g.length >= minSides && g.some(inUploads) && g.every((id) => !UNIT_BUILDING_STATES.includes(byId.get(id)?.concept.buildState ?? "")));
  if (!groups.length) return [];
  const sidesOf = (g: string[]) => g.flatMap((id) => { const f = byId.get(id); return f ? [f] : []; });
  const info = await lectureInfo(userId, groups.flatMap(sidesOf).flatMap((f) => [f.lectureId, f.concept.lectureId]));
  const views = groups.map((g) => {
    const sides = sidesOf(g).map((f) => ({ f, l: slideOf(info, f) }))
      .sort((a, b) => (a.l?.no ?? 0) - (b.l?.no ?? 0) || a.f.page - b.f.page || cmp(a.f.id, b.f.id));
    const { f: first, l } = sides[0];
    const view: ConflictTapView = {
      id: g[0], moduleCode: l?.moduleCode || first.moduleCode, ...(l ? { moduleName: l.subjectMain } : {}),
      lectureId: first.concept.lectureId, lectureNo: l?.no ?? 0, subject: first.subject,
      sides: sides.map(({ f, l: fl }) => ({
        factId: f.id, lectureId: f.concept.lectureId, ...(fl && fl.id !== f.concept.lectureId ? { slideLectureId: fl.id } : {}),
        lectureNo: fl?.no ?? 0, sourceId: f.sourceId, page: f.page, anchor: f.anchor,
      })),
    };
    return { view, at: first.concept.lecture.createdAt.getTime() };
  });
  return views.sort((a, b) => a.at - b.at || a.view.sides[0].page - b.view.sides[0].page || cmp(a.view.id, b.view.id)).map((v) => v.view);
}

/** „Welche Angabe gilt?“ on the day view: every open conflict of his with two sides or more (a lone side waits in the library). */
export async function conflictTapViews(userId: string): Promise<ConflictTapView[]> {
  return uploadConflicts(userId, null, 2);
}

// §4 the day's taps

/**
 * The day view's taps (`concept-plan-queries.ts › dayView`) on study day `today`: the figure facts and the answered picture
 * facts in one list by lecture, then by page; yesterday's Kern; the conflicts with two sides or more; the ≤ 3 oldest
 * merge proposals he can merge now (`concept-graph-view.ts › mergeTapViews`, D49), and `mergesMore` — the offerable
 * ones beyond them — only when there are any (a day without merges keeps P13's shape), with `mergesMoreKey`, the module
 * that line opens (theirs, across modules the library's first of them).
 */
export async function dayTaps(userId: string, today: number): Promise<ConceptDayView["taps"]> {
  // [owner, 2026-11-01] no figure or picture lines while his „Stimmt“ is off (`CONCEPT_POLICY.pictureTaps`): he trusts the model
  const asks = CONCEPT_POLICY.pictureTaps.on;
  const [figures, images, kern, conflicts, merges] = await Promise.all([
    asks ? figureRows(userId) : Promise.resolve([]), asks ? imageRows(userId) : Promise.resolve([]), kernTapViews(userId, today), conflictTapViews(userId),
    // [owner, 2026-10-20] no merge lines while the graph is off (`CONCEPT_POLICY.connections`): the night merges repeats itself
    CONCEPT_POLICY.connections.on ? mergeTapViews(userId) : Promise.resolve({ merges: [], more: 0, moreKey: "" }),
  ]);
  return {
    figures: [...figures, ...images].sort(byLectureThenPage).map((r) => r.view), merges: merges.merges, kern, conflicts,
    ...(merges.more > 0 ? { mergesMore: merges.more, ...(merges.moreKey ? { mergesMoreKey: merges.moreKey } : {}) } : {}),
  };
}
