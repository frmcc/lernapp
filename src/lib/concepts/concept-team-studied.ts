/**
 * What he studies of each build run's upload (P9b Should 9), as the run views and the desk's „Im Bau“
 * badges show it — split from `src/lib/concepts/concept-team-view.ts` along the size cap (P11 visual
 * check). Read-only.
 */
import { prisma } from "@/lib/db";
import type { RunKind, TeamStudiedView } from "@/lib/concepts/concept-team-contract";

/** Upload and import runs: the build runs. Their view always shows the six upload stages, in this
 *  order (`concept-team-view.ts › teamRunView`), and their upload stores a studied coverage. */
export const BUILD_KINDS: ReadonlySet<RunKind> = new Set<RunKind>(["upload", "import"]);
/** A run as `studiedViews` reads it. */
type BuildRun = { id: string; jobId: string | null; kind: string };

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
type StoredStudied = { topics: Record<string, unknown>[]; t1UnitsWithout?: unknown; studiedFacts?: unknown; rows?: Partial<Record<"T1" | "T2", Record<string, unknown>>> };
/** A studied tier's memory rows as stored (none before the first card commit, or before P9c). */
const rowsOf = (r: Record<string, unknown> | undefined) => ({ fact: count(r?.fact), set: count(r?.set), core: count(r?.core), procedure: count(r?.procedure), slots: count(r?.slots) });
/** The studied coverage a lecture's `coverage` JSON holds, or null (none stored yet, unreadable). */
function storedStudied(coverage: string | undefined): StoredStudied | null {
  try {
    const studied = (JSON.parse(coverage ?? "{}") as { studied?: Partial<StoredStudied> }).studied;
    return studied && Array.isArray(studied.topics) ? (studied as StoredStudied) : null;
  } catch {
    return null;
  }
}
/**
 * What he studies of each build run's upload (P9b Should 9), by run id: the studied coverage its
 * lectures store (`concept-upload-store.ts › StoredCoverage`, the same on every lecture of the
 * upload) with the topic lectures' titles; [P9c] each topic's set rows and studied set members, each
 * studied tier's memory rows and slots. A run whose upload stored none yet has no entry. An upload
 * run finds its lectures by their `uploadId` (its id or its job's); [P13] an import run (Nachbauen) by
 * their `buildRunId` too — `concept-backfill.ts › startBackfill` gives the topic lectures it rebuilds
 * the run as `buildRunId` while they keep the OLD upload's id. One query for every run.
 */
export async function studiedViews(runs: readonly BuildRun[]): Promise<Map<string, TeamStudiedView>> {
  const builds = runs.filter((r) => BUILD_KINDS.has(r.kind as RunKind));
  const out = new Map<string, TeamStudiedView>();
  if (!builds.length) return out;
  const uploadIds = [...new Set(builds.flatMap((r) => [r.id, ...(r.jobId ? [r.jobId] : [])]))];
  const imports = builds.filter((r) => r.kind === "import").map((r) => r.id);
  const lectures = await prisma.conceptLecture.findMany({
    where: { OR: [{ uploadId: { in: uploadIds } }, ...(imports.length ? [{ buildRunId: { in: imports } }] : [])] },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, uploadId: true, buildRunId: true, title: true, coverage: true },
  });
  for (const r of builds) {
    const mine = lectures.filter((l) => l.uploadId === r.id || l.uploadId === r.jobId || (r.kind === "import" && l.buildRunId === r.id));
    const studied = storedStudied(mine[0]?.coverage);
    if (!studied) continue;
    const titles = new Map(mine.map((l) => [l.id, l.title]));
    out.set(r.id, {
      topics: studied.topics.map((t) => ({
        lectureId: String(t.lectureId ?? ""), title: titles.get(String(t.lectureId ?? "")) ?? "", t1: count(t.t1), t2: count(t.t2), t3: count(t.t3),
        units: count(t.units), studiedUnits: count(t.studiedUnits), sets: count(t.sets), setMembers: count(t.setMembers),
      })),
      t1UnitsWithout: Array.isArray(studied.t1UnitsWithout) ? (studied.t1UnitsWithout as { name?: unknown }[]).map((u) => String(u.name ?? "")) : [],
      studiedFacts: count(studied.studiedFacts), rows: { T1: rowsOf(studied.rows?.T1), T2: rowsOf(studied.rows?.T2) },
    });
  }
  return out;
}
