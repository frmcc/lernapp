/**
 * The backfill store of the Konzept-Lernen team engine (docs/concepts-team.md, book §4.6 „import“, §5.6 „Backfill“):
 * Nachbauen's Reader join written onto the EXISTING ladder upload it re-read (`commitBackfillUnits`) — the topic
 * lectures that share the upload's `uploadId`, never a new lecture (D73: an upload's 1–3 topic lectures share its
 * handles and its archived file).
 *
 * A join unit is one of the upload's concepts when its EXISTING handle names one (the Reader's word first, a handle
 * never twice), else one of the same name (`concept-reader-join.ts › unitNameKey`, warned); the rest are new. A mapped
 * ladder concept enters the build (`enterBuild`): only team columns (`cardKind` — an adopted one's never Procedure —,
 * tier, emphasis, pages, `moduleCode` when empty, `buildState pending`, `runId`) by a guarded `updateMany` — never rank,
 * tracking, Kern, depth, card, version or any ladder column
 * (root rule 4: its dates are the ladder's): `Concept.card` keeps the v1 card, the typed card arrives as its first
 * revision (`concept-fact-store.ts › commitCardRevision`, which writes `card` for a team unit only). A new unit is born
 * team-lane on its topic's lecture: never tracked, never Kern, rank B (T1) or C, a handle above every handle of the
 * upload (merged ones included). [P11 review r2 SEC-01] A topic lecture he deleted is never rebuilt onto a sibling: once
 * the upload lost one (`lostALecture`), a Reader topic that maps onto no concept left and whose title matches no lecture
 * left loses its new units and its pages (`lostTopicsOf`, `lostPagesOf`: K1 skips the coverage and the gap plan never
 * read). Per lecture: its topic's argument and exam hints, the discipline, the module code when empty and the K1 record
 * (`concept-knowledge-store.ts › K1Record`, units keyed by their stored handles); never the title, summary, notation,
 * language, status, upload or material. Then the skipped pages' transcripts and the Reader's edges (likely repeats as
 * proposed SAME_AS).
 *
 * Row by row, P2002 = already there (D43), never inside `$transaction` (root rule 5), every query scoped to the user.
 * Idempotent: a re-run of the same join maps every unit onto the same row and writes nothing new — a concept this run
 * created is found again by its name, a mapped one is rewritten with the same values, a built one never reset.
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { adoptedDialKind } from "@/lib/concepts/concept-adopt";
import type { CardKind, Tier } from "@/lib/concepts/concept-facts";
import { nextHandles, topicsMatch, upperKey } from "@/lib/concepts/concept-knowledge";
import { unitNameKey, type JoinedUnit, type ReaderJoin } from "@/lib/concepts/concept-reader-join";
import { k1Of, moduleCodeFor, patchCoverage, placeholderCard, type K1Record } from "@/lib/concepts/concept-knowledge-store";
import { LOST_TOPIC_SKIP, dropSkippedTranscripts } from "@/lib/concepts/concept-transcript-store";
import { commitEdges, type EdgeWrite } from "@/lib/concepts/concept-graph-store";

export interface BackfillCommitInput {
  userId: string;
  /** The import run (= its job id): the `runId` of every unit it maps or creates. */
  runId: string;
  /** The OLD upload the run re-reads (`ConceptLecture.uploadId` of its topic lectures). */
  uploadId: string;
  join: ReaderJoin;
  /** The topic lectures the run started with (its input's `lectureIds`): one gone since is a lost topic lecture. */
  lectureIds?: readonly string[];
}
export interface BackfillUnits {
  /** Join handle → its concept (mapped, created now, or this run's row from an earlier call). */
  units: Map<string, { id: string; lectureId: string }>;
  /** Units mapped onto an existing ladder concept of the upload. */
  mapped: number;
  /** Concepts created by this call (lane team). */
  created: number;
  edges: { created: number; existing: number };
  /** [P11 review r2 SEC-01] The Reader topics whose lecture he deleted (refs): their new units not stored, their pages skipped. */
  lost: string[];
  warnings: string[];
}

type Lecture = { id: string; title: string; semester: number; subjectMain: string; moduleCode: string };
type Stored = { id: string; handle: string; name: string; lectureId: string; lane: string; runId: string | null; moduleCode: string };

const handleNo = (h: string) => Number(/\d+/.exec(h)?.[0] ?? 0);

/** What a unit brings into the build: its KIND, tier and pages, its emphasis (a Reader unit's), the module code to write
 *  when the concept has none. */
export interface BuildEntry { kind: CardKind; tier: Tier; pageFrom: number | null; pageTo: number | null; emphasis?: number; moduleCode?: string | null }

/**
 * A ladder concept of the upload enters Nachbauen's build — mapped by the join (`commitBackfillUnits`), or named by a gap
 * build's NEW_UNIT (`concept-new-units.ts › placeNewUnits`, P11 review SPEC-02: never a duplicate; [r2 COR-01] one this
 * refuses — merged meanwhile — holds no NEW_UNIT's facts, a new unit does) —: team columns only (module header), guarded
 * by lane "ladder", unmerged and `buildState` "" or "pending" (a built one is never reset). [P11 review COR-01] An
 * adopted concept (`dialsAdoptedAt`) keeps a KIND with depth forms (`concept-adopt.ts › adoptedDialKind`): a Reader's
 * „Verfahren“ would leave its legacy core unplanned and, rebuilt, drop the depth dial its Stufe seeded. Two guarded
 * statements, no read; true when one wrote.
 */
export async function enterBuild(userId: string, conceptId: string, runId: string, u: BuildEntry): Promise<boolean> {
  const where = { id: conceptId, userId, mergedIntoId: null, lane: "ladder", buildState: { in: ["", "pending"] } };
  const data = {
    tier: u.tier, pageFrom: u.pageFrom, pageTo: u.pageTo, ...(u.emphasis !== undefined ? { emphasis: u.emphasis } : {}),
    ...(u.moduleCode ? { moduleCode: u.moduleCode } : {}), buildState: "pending", runId,
  };
  if ((await prisma.concept.updateMany({ where: { ...where, dialsAdoptedAt: null }, data: { ...data, cardKind: u.kind } })).count) return true;
  return (await prisma.concept.updateMany({ where: { ...where, dialsAdoptedAt: { not: null } }, data: { ...data, cardKind: adoptedDialKind(u.kind) } })).count > 0;
}

const span = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** [P11 review r2 SEC-01] Has the upload lost a topic lecture: one the run started with is gone, or its ladder handles (K1…Kn
 *  across the upload, `concept-inventory.ts › parseInventory`; only a lecture delete removes a ladder row — a merge keeps it)
 *  have a gap? `ladder`: the handles of every lane-"ladder" concept of the lectures left. */
function lostALecture(lectures: readonly Lecture[], ladder: readonly string[], started: readonly string[]): boolean {
  if (started.some((id) => !lectures.some((l) => l.id === id))) return true;
  const nos = ladder.map((h) => /^K(\d+)$/i.exec(h.trim())?.[1]);
  if (!nos.length || nos.some((n) => n === undefined)) return false;
  const seen = new Set(nos.map(Number));
  return seen.size < Math.max(...seen);
}

/** [P11 review r2 SEC-01] The join's topics of a lecture he deleted: none unless the upload lost one; then every topic none of
 *  whose units maps onto a concept left (`mapped`) and whose title matches no lecture left (`concept-knowledge.ts ›
 *  topicsMatch`). One of a single lecture the Reader split in two keeps its units: that upload lost nothing. */
function lostTopicsOf(join: ReaderJoin, lectures: readonly Lecture[], mapped: ReadonlyMap<string, unknown>, lost: boolean): Set<string> {
  if (!lost) return new Set();
  return new Set(join.topics.filter((tp) => !join.units.some((u) => u.topicRef === tp.ref && mapped.has(u.handle))
    && !lectures.some((l) => !!tp.title.trim() && topicsMatch(l.title, tp.title))).map((tp) => tp.ref));
}

/** [P11 review r2 SEC-01] The pages of the lost topics: per topic and source the span of its units' pages (twin ranges too),
 *  less every page a unit that stays stands on — K1 skips (`LOST_TOPIC_SKIP`) the coverage and the gap plan never read. */
function lostPagesOf(join: ReaderJoin, lost: ReadonlySet<string>): { sourceId: string; page: number; reason: string }[] {
  const pagesOf = (u: JoinedUnit) => [{ from: u.pageFrom, to: u.pageTo }, ...(u.alsoPages ?? [])].flatMap((r) => span(r.from, r.to));
  const kept = new Set(join.units.filter((u) => !lost.has(u.topicRef)).flatMap((u) => pagesOf(u).map((p) => `${u.sourceId}|${p}`)));
  const spans = new Map<string, { sourceId: string; from: number; to: number }>();
  for (const u of join.units.filter((x) => lost.has(x.topicRef))) {
    for (const p of pagesOf(u)) {
      const k = `${u.topicRef}|${u.sourceId}`, r = spans.get(k);
      spans.set(k, { sourceId: u.sourceId, from: Math.min(r?.from ?? p, p), to: Math.max(r?.to ?? p, p) });
    }
  }
  const out = new Map<string, { sourceId: string; page: number; reason: string }>();
  for (const r of spans.values()) for (const page of span(r.from, r.to)) if (!kept.has(`${r.sourceId}|${page}`)) out.set(`${r.sourceId}|${page}`, { sourceId: r.sourceId, page, reason: LOST_TOPIC_SKIP });
  return [...out.values()];
}

/** The lecture a new unit of each topic lands on: the one holding most of the topic's mapped units, else the one whose
 *  title matches the topic's (`concept-knowledge.ts › topicsMatch`), else the upload's anchor (its oldest lecture). */
function topicLectures(join: ReaderJoin, lectures: readonly Lecture[], mapped: ReadonlyMap<string, { lectureId: string }>): Map<string, Lecture> {
  const out = new Map<string, Lecture>();
  for (const tp of join.topics) {
    const n = new Map<string, number>();
    for (const u of join.units) {
      const at = u.topicRef === tp.ref ? mapped.get(u.handle) : undefined;
      if (at) n.set(at.lectureId, (n.get(at.lectureId) ?? 0) + 1);
    }
    const most = lectures.reduce<Lecture | null>((best, l) => ((n.get(l.id) ?? 0) > (best ? n.get(best.id) ?? 0 : 0) ? l : best), null);
    out.set(tp.ref, most ?? lectures.find((l) => !!tp.title.trim() && topicsMatch(l.title, tp.title)) ?? lectures[0]);
  }
  return out;
}

/** The join written onto the upload (module header). Throws on a join without units, as K1 does. */
export async function commitBackfillUnits(t: BackfillCommitInput): Promise<BackfillUnits> {
  const { userId, runId, uploadId, join } = t;
  if (!join.ok || !join.units.length) throw new Error(`commitBackfillUnits: the Reader join has no units (${join.failure ?? "empty"})`);
  const out: BackfillUnits = { units: new Map(), mapped: 0, created: 0, edges: { created: 0, existing: 0 }, lost: [], warnings: [] };
  const lectures: Lecture[] = await prisma.conceptLecture.findMany({
    where: { userId, uploadId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, title: true, semester: true, subjectMain: true, moduleCode: true },
  });
  if (!lectures.length) {
    out.warnings.push(`backfill: upload ${uploadId} has no lecture any more — nothing written`);
    return out;
  }
  const all = await prisma.concept.findMany({
    where: { userId, lectureId: { in: lectures.map((l) => l.id) } },
    select: { id: true, handle: true, name: true, lectureId: true, lane: true, runId: true, moduleCode: true, mergedIntoId: true },
  });
  const ladderHandles = all.filter((c) => c.lane === "ladder").map((c) => c.handle);
  const live: Stored[] = all.filter((c) => !c.mergedIntoId).sort((a, b) => handleNo(a.handle) - handleNo(b.handle) || a.handle.localeCompare(b.handle));
  const codes = new Map<string, string>();
  const codeOf = async (l: Pick<Lecture, "semester" | "subjectMain">): Promise<string> => {
    const key = `${l.semester}|${l.subjectMain}`;
    if (!codes.has(key)) codes.set(key, await moduleCodeFor(userId, l.semester, l.subjectMain));
    return codes.get(key) as string;
  };

  // Mapping: every EXISTING handle first (in the join's order, a concept once), then the same name among the rest.
  const onto = new Map<string, Stored>();   // join handle → its existing concept
  const takenBy = new Map<string, string>();   // concept id → the unit mapped onto it
  const why = new Map<string, string>();   // join handle → why its EXISTING maps nothing
  const take = (u: JoinedUnit, c: Stored) => { onto.set(u.handle, c); takenBy.set(c.id, u.name); out.units.set(u.handle, { id: c.id, lectureId: c.lectureId }); };
  const byHandle = new Map<string, Stored>();
  for (const c of live) if (!byHandle.has(upperKey(c.handle))) byHandle.set(upperKey(c.handle), c);
  for (const u of join.units) {
    const h = upperKey(u.existing);
    if (!h) continue;
    const c = byHandle.get(h);
    if (!c) why.set(u.handle, `EXISTING ${h} is no live concept of this upload`);
    else if (takenBy.has(c.id)) why.set(u.handle, `EXISTING ${h} is taken by „${takenBy.get(c.id)}“`);
    else take(u, c);
  }
  for (const u of join.units) {
    const key = unitNameKey(u.name);
    const c = onto.has(u.handle) || !key ? undefined : live.find((x) => !takenBy.has(x.id) && unitNameKey(x.name) === key);
    if (!c) continue;
    take(u, c);
    // This run's own row from an earlier call (a reducer re-run) is the unit itself, no name match.
    if (!(c.lane === "team" && c.runId === runId)) out.warnings.push(`unit „${u.name}“: mapped onto ${c.handle} „${c.name}“ by its name (${why.get(u.handle) ?? "no EXISTING"})`);
  }
  for (const u of join.units) {
    const c = onto.get(u.handle);
    if (!c || c.lane !== "ladder") continue;
    out.mapped++;
    const lecture = lectures.find((l) => l.id === c.lectureId) as Lecture;
    const moduleCode = c.moduleCode ? null : await codeOf(lecture);
    await enterBuild(userId, c.id, runId, { kind: u.kind, tier: u.tier, emphasis: u.emphasis, pageFrom: u.pageFrom, pageTo: u.pageTo, moduleCode });
  }

  // [P11 review r2 SEC-01] A deleted topic lecture's topic: no new unit, its pages skipped.
  const lost = lostTopicsOf(join, lectures, out.units, lostALecture(lectures, ladderHandles, t.lectureIds ?? []));
  const lostSkips = lostPagesOf(join, lost), lostKeys = new Set(lostSkips.map((p) => `${p.sourceId}|${p.page}`));
  const skips = [...join.skips.filter((p) => !lostKeys.has(`${p.sourceId}|${p.page}`)), ...lostSkips];
  for (const tp of join.topics.filter((x) => lost.has(x.ref))) {
    out.lost.push(tp.ref);
    out.warnings.push(`topic „${tp.title}“: its lecture was deleted — ${join.units.filter((u) => u.topicRef === tp.ref).length} unit(s) not rebuilt, its pages skipped`);
  }

  // New units: their topic's lecture, the next handles of the WHOLE upload (planned up front, so a partner named later is known).
  const lectureOf = topicLectures(join, lectures, out.units);
  const fresh = join.units.filter((u) => !out.units.has(u.handle) && !lost.has(u.topicRef));
  const taken = new Set(all.map((c) => c.handle));
  const handleOf = new Map([...onto].map(([h, c]) => [h, c.handle]));
  nextHandles(taken, "K", fresh.length).forEach((h, i) => handleOf.set(fresh[i].handle, h));
  for (const u of fresh) {
    const lecture = lectureOf.get(u.topicRef) ?? lectures[0];
    const partners = [...new Set([...u.confusableWith, ...u.dependsOn])].flatMap((h) => (handleOf.has(h) ? [handleOf.get(h) as string] : []));
    let handle = handleOf.get(u.handle) as string;
    for (let attempt = 0; attempt < 3 && !out.units.has(u.handle); attempt++) {
      try {
        const row = await prisma.concept.create({
          data: {
            userId, lectureId: lecture.id, semester: lecture.semester, subjectMain: lecture.subjectMain, handle, name: u.name, rank: u.tier === "T1" ? "B" : "C",
            kind: u.kind, card: placeholderCard(partners), tracked: false, cycleSize: 1, lane: "team", cardKind: u.kind, moduleCode: await codeOf(lecture),
            tier: u.tier, emphasis: u.emphasis, kern: false, depthFull: false, pageFrom: u.pageFrom, pageTo: u.pageTo, buildState: "pending", runId,
          },
          select: { id: true, lectureId: true },
        });
        taken.add(handle);
        handleOf.set(u.handle, handle);
        out.units.set(u.handle, row);
        out.created++;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        // (lecture, handle) taken meanwhile: the same unit (a concurrent commit) maps, another takes the next free handle.
        const other = await prisma.concept.findFirst({ where: { userId, lectureId: lecture.id, handle }, select: { id: true, name: true, lectureId: true } });
        if (other && unitNameKey(other.name) === unitNameKey(u.name)) { out.units.set(u.handle, { id: other.id, lectureId: other.lectureId }); break; }
        taken.add(handle);
        handle = nextHandles([...taken, ...handleOf.values()], "K", 1)[0];
        handleOf.set(u.handle, handle);
      }
    }
    if (!out.units.has(u.handle)) out.warnings.push(`unit „${u.name}“: no free handle after 3 tries — not stored`);
    else if (why.has(u.handle)) out.warnings.push(`unit „${u.name}“: ${why.get(u.handle)} — a new concept ${handleOf.get(u.handle)}`);
  }

  // Per lecture: its topic (the one most of its units come from), the lecture's team columns and its K1 record.
  const order = new Map(join.topics.map((tp, i) => [tp.ref, i]));
  for (const l of lectures) {
    const mine = join.units.filter((u) => out.units.get(u.handle)?.lectureId === l.id);
    const own = new Set(mine.map((u) => u.handle));
    const n = new Map<string, number>();
    for (const u of mine) n.set(u.topicRef, (n.get(u.topicRef) ?? 0) + 1);
    const ref = [...n].sort((a, b) => b[1] - a[1] || (order.get(a[0]) ?? 0) - (order.get(b[0]) ?? 0))[0]?.[0] ?? "";
    const topic = join.topics.find((tp) => tp.ref === ref);
    const moduleCode = l.moduleCode ? null : await codeOf(l);
    const data = {
      ...(topic ? { argument: JSON.stringify(topic.argument), examHints: JSON.stringify(topic.examHints) } : {}),
      ...(join.discipline ? { discipline: join.discipline } : {}), ...(moduleCode ? { moduleCode } : {}),
    };
    if (Object.keys(data).length) await prisma.conceptLecture.updateMany({ where: { id: l.id, userId }, data });
    const stored = (h: string) => handleOf.get(h) ?? h;
    await patchCoverage(userId, l.id, (cov) => {
      const old = k1Of(JSON.stringify(cov));
      const extras = Object.fromEntries(mine.map((u) => [stored(u.handle), { sourceId: u.sourceId, precision: u.precision, pagesUnverified: u.pagesUnverified, ...(u.alsoPages ? { alsoPages: u.alsoPages } : {}) }]));
      const k1: K1Record = {
        topicRef: old.topicRef || ref, skips, uncovered: join.uncovered,
        figures: join.figures.filter((f) => (!f.handles.length || f.handles.some((h) => own.has(h))) && !lostKeys.has(`${f.sourceId}|${f.page}`)).map((f) => ({ ...f, handles: f.handles.map(stored) })),
        units: { ...extras, ...old.units },
      };
      return { ...cov, k1 };
    });
  }

  // [P9d] A page the Reader skipped keeps no transcript; the Reader's edges between the units, likely repeats proposed.
  await dropSkippedTranscripts(userId, uploadId, skips);
  const edges: EdgeWrite[] = [];
  for (const e of join.edges) {
    const from = out.units.get(e.fromHandle);
    const toId = e.toHandle ? out.units.get(e.toHandle)?.id : e.toConceptId;
    if (from && toId) edges.push({ fromId: from.id, toId, type: e.type, basis: e.basis, origin: e.origin, status: e.status, sourceLectureId: from.lectureId });
  }
  const committed = await commitEdges(userId, edges);
  out.edges = { created: committed.created, existing: committed.existing + committed.updated };
  return out;
}
