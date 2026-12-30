/**
 * A gap build's NEW_UNITs placed on the upload (docs/concepts-team.md, book §5.2.5 „Builder“) — split from
 * `concept-fact-store.ts › commitFacts` along the size cap (P11 review). The upload is every lecture the run builds:
 * an upload's by its `uploadId` (= the run id), a Nachbauen's by `buildRunId`. A NEW_UNIT whose name an unmerged concept
 * of the upload has (`concept-reader-join.ts › unitNameKey`) is that unit — one already in the build (lane "team", or a
 * `buildState`) first; [P11 review SPEC-02] a ladder concept no Nachbauen join mapped enters the build
 * (`concept-backfill-store.ts › enterBuild`) — else its facts would stand on a concept no settle, verify or card reads,
 * and a new unit of its name would duplicate it. [P11 review r2 COR-01] A merged concept is never that unit (its row
 * only keeps its handle taken), and one `enterBuild` refuses (merged meanwhile) is no unit either: the NEW_UNIT is new, as
 * the join makes it. A new NEW_UNIT is born team-lane on its topic's lecture: rank B/C, never Kern or tracked, the next
 * handle above the upload's (a P2002 re-reads the lecture's handles and takes the next, three tries). [P11 review r2
 * SEC-01] One whose lecture he deleted meanwhile is not placed (warned): a deleted topic never lands on a sibling.
 * [owner, 2026-11-05] A new NEW_UNIT named like an unmerged concept of the module outside the upload (same `moduleCode`
 * or `subjectMain`, as `team-backfill-join.ts › joinContext` reads the Reader's `known`) gets the Reader's code SAME_AS
 * to the one of the very same name, else the oldest (`proposed`, basis "name"; a replay of the reduce proposes it too) —
 * with the upload Linker off nothing else proposes that repeat; the night merges certain names (`concept-merge-auto.ts`).
 *
 * Row by row, never inside `$transaction` (root rule 5); every query scoped to the user. Idempotent: a re-run of the
 * same task finds the units it created by their names.
 */
import { isForeignKeyViolation, isUniqueViolation, prisma } from "@/lib/db";
import { enterBuild } from "@/lib/concepts/concept-backfill-store";
import { nextHandles, type BuiltNewUnit } from "@/lib/concepts/concept-knowledge";
import { placeholderCard } from "@/lib/concepts/concept-knowledge-store";
import { unitNameKey } from "@/lib/concepts/concept-reader-join";
import { commitEdges, type EdgeWrite } from "@/lib/concepts/concept-graph-store";
import { normalizeDe } from "@/lib/concepts/concept-normalize";

/** A unit as `commitFacts` writes onto it. */
export interface PlacedUnit { id: string; lectureId: string; moduleCode: string; handle: string; name: string }
/** The NEW_UNITs of one build reduction: key → unit, the units themselves, how many were created, what went wrong. */
export interface PlacedUnits { ids: Map<string, string>; units: PlacedUnit[]; created: number; warnings: string[] }

const UNIT_SELECT = { id: true, lectureId: true, moduleCode: true, handle: true, name: true, lane: true, buildState: true, mergedIntoId: true, runId: true } as const;
/** A unit the run's builds already read: born team-lane, or a ladder concept a join or NEW_UNIT brought in. */
const inBuild = (c: { lane: string; buildState: string }) => c.lane === "team" || !!c.buildState;

/** Each NEW_UNIT of a build reduction onto the run's upload (module header). */
export async function placeNewUnits(userId: string, runId: string, newUnits: readonly BuiltNewUnit[]): Promise<PlacedUnits> {
  const out: PlacedUnits = { ids: new Map(), units: [], created: 0, warnings: [] };
  if (!newUnits.length) return out;
  const lectures = await prisma.conceptLecture.findMany({
    where: { userId, OR: [{ uploadId: runId }, { buildRunId: runId }] }, select: { id: true, moduleCode: true, semester: true, subjectMain: true },
  });
  const upload = await prisma.concept.findMany({ where: { userId, lectureId: { in: lectures.map((l) => l.id) } }, select: UNIT_SELECT });
  const refused = new Set<string>();
  for (const n of newUnits) {
    const lecture = n.lectureId ? lectures.find((l) => l.id === n.lectureId) : lectures[0];
    if (!lecture) {
      out.warnings.push(n.lectureId && lectures.length ? `NEW_UNIT ${n.key} „${n.name}“: its lecture was deleted — not placed` : `NEW_UNIT ${n.key}: the upload has no lecture any more`);
      continue;
    }
    const named = upload.filter((c) => !c.mergedIntoId && !refused.has(c.id) && unitNameKey(c.name) === unitNameKey(n.name));
    let same: (typeof upload)[number] | undefined = named.find(inBuild) ?? named[0];
    if (same && !inBuild(same)) {
      const moduleCode = same.moduleCode ? null : lecture.moduleCode;
      if (await enterBuild(userId, same.id, runId, { kind: n.kind, tier: n.tier, pageFrom: n.pageFrom, pageTo: n.pageTo, moduleCode })) {
        same.buildState = "pending";
        out.warnings.push(`NEW_UNIT ${n.key} „${n.name}“: ${same.handle}, a ladder concept no unit had mapped, enters the build`);
      } else {
        refused.add(same.id);   // merged meanwhile: never facts on it, the NEW_UNIT is a unit of its own
        same = undefined;
      }
    }
    if (same) {
      out.ids.set(n.key, same.id); out.units.push(same);
      continue;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const [handle] = nextHandles(upload.map((c) => c.handle), "K", 1);
      try {
        const row = await prisma.concept.create({
          data: {
            userId, lectureId: lecture.id, semester: lecture.semester, subjectMain: lecture.subjectMain, handle, name: n.name, rank: n.rank, kind: n.kind,
            card: placeholderCard([]), tracked: false, lane: "team", cardKind: n.kind, moduleCode: lecture.moduleCode, tier: n.tier,
            pageFrom: n.pageFrom, pageTo: n.pageTo, buildState: "pending", runId,
          },
          select: UNIT_SELECT,
        });
        upload.push(row); out.ids.set(n.key, row.id); out.units.push(row); out.created++;
        break;
      } catch (err) {
        if (isForeignKeyViolation(err)) { out.warnings.push(`NEW_UNIT ${n.key} „${n.name}“: its lecture was deleted — not placed`); break; }
        if (!isUniqueViolation(err)) throw err;
        upload.push(...(await prisma.concept.findMany({ where: { userId, lectureId: lecture.id }, select: UNIT_SELECT })));
      }
    }
  }
  // every team unit this run placed — created now or by an earlier try of this reduce (a replay finds it by name)
  const placed = new Set(out.ids.values());
  await proposeModuleRepeats(userId, lectures, upload.filter((u) => placed.has(u.id) && u.lane === "team" && u.runId === runId));
  return out;
}

/** The code SAME_AS of each new unit whose name key an unmerged concept of its module outside the upload has: the one
 *  with the very same name first (what the night's `certainRepeat` merges), else the oldest; idempotent through
 *  `commitEdges` (a repeat finds its edge). */
async function proposeModuleRepeats(userId: string, lectures: readonly { id: string; moduleCode: string; subjectMain: string }[], born: readonly { id: string; lectureId: string | null; name: string }[]): Promise<void> {
  const edges: EdgeWrite[] = [];
  for (const b of born) {
    const lecture = lectures.find((l) => l.id === b.lectureId);
    const key = unitNameKey(b.name);
    if (!lecture || !key) continue;
    const known = await prisma.concept.findMany({
      where: {
        userId, mergedIntoId: null, lectureId: { notIn: lectures.map((l) => l.id) },
        OR: [...(lecture.moduleCode ? [{ moduleCode: lecture.moduleCode }] : []), { subjectMain: lecture.subjectMain }],
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true },
    });
    const keyed = known.filter((c) => unitNameKey(c.name) === key);
    const same = keyed.find((c) => normalizeDe(c.name) === normalizeDe(b.name)) ?? keyed[0];
    if (same) edges.push({ fromId: b.id, toId: same.id, type: "SAME_AS", basis: "name", origin: "code", status: "proposed" });
  }
  if (edges.length) await commitEdges(userId, edges);
}
