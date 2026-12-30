// The studied memory rows against the item work of the Konzept-Lernen team engine (P9e Must 1): which unmuted
// T1/T2 rows (and spaced T3 rows, which only the attachment focus makes) no first-question call asks, or no live item
// serves — every studied row should carry an item.
// [P9f Should 4] After the redo round a row without a LIVE item is named too, not only one without a draft.
/**
 * A memory row (`ConceptMemory`) is asked by a call that holds its unit (book §5.3.1): a fact row by a quick
 * call's facts, a set row by its sets, a Kern's core row by its cores (`core:<unit>`). The pure half (`rowRef`,
 * `questionRefs`, `itemRefs`, `uncoveredRows`) serves the upload's `c2` and the run reports, which read the same
 * rows from a saved run; `unaskedRows` reads them for one upload. The live run left the „4 Arten von
 * Allergien“ set row, a set-like Kern's core, without any item task (its members on T3). [P9f Should 4]
 * `rowsWithoutLiveItem` reads them once a run's item work is done (`team-item-loop.ts › familyLoop`): the
 * fourth run's AB0 core, „4 Arten“ set row, Rh rule, „Abnormer Anstieg“ and „AIDS-definierende Malignome“ had
 * item tasks, every draft retired, and no warning named them. A set or core item serves its row and every fact
 * it asks (its targets), so a fact asked only inside its Kern's core item counts as served.
 */
import { prisma } from "@/lib/db";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import type { ItemTargets } from "@/lib/concepts/concept-item-types";

/** A memory row as the coverage reads it; `sweepOnly` false for a spaced T3 row. */
export interface StudiedRow { unitKind: string; unitId: string; tier: string; muted?: boolean; sweepOnly?: boolean }
/** What a quick call asks (its input's refs). */
export interface QuestionRefs { factIds?: readonly string[]; setIds?: readonly string[]; coreIds?: readonly string[] }
const STUDIED_KINDS: ReadonlySet<string> = new Set(["fact", "set", "core"]);

/** The ref a row is asked by: its fact or set id, `core:<unit>` for a Kern's core row. */
export const rowRef = (r: Pick<StudiedRow, "unitKind" | "unitId">): string => (r.unitKind === "core" ? `core:${r.unitId}` : r.unitId);
/** The refs some quick calls ask. */
export const questionRefs = (inputs: readonly QuestionRefs[]): Set<string> =>
  new Set(inputs.flatMap((i) => [...(i.factIds ?? []), ...(i.setIds ?? []), ...(i.coreIds ?? []).map((id) => `core:${id}`)]));
/** The refs some items serve: their target facts, sets and cores (a run report passes its live items). */
export const itemRefs = (items: readonly { targets: Pick<ItemTargets, "facts" | "sets" | "cores"> }[]): Set<string> =>
  new Set(items.flatMap((i) => [...i.targets.facts, ...i.targets.sets, ...i.targets.cores.map((id) => `core:${id}`)]));
/** The unmuted T1/T2 fact, set and core rows none of `refs` holds; a spaced T3 row too, whatever its marker (the focus's
 *  `add` row, also one released answered, is asked like a T2 fact, `team-night-authoring.ts › quickWorkFor`). */
export const uncoveredRows = <R extends StudiedRow>(rows: readonly R[], refs: ReadonlySet<string>): R[] =>
  rows.filter((r) => !r.muted && (r.tier === "T1" || r.tier === "T2" || (r.tier === "T3" && r.sweepOnly === false)) && STUDIED_KINDS.has(r.unitKind)
    && !refs.has(rowRef(r)));

/** A missing row named for a warning: „set row „4 Skalenniveaus“ (T1) has no item task“. */
async function namedRows(userId: string, missing: readonly StudiedRow[], what: string): Promise<string[]> {
  const ids = (kind: string) => missing.filter((r) => r.unitKind === kind).map((r) => r.unitId);
  const [facts, sets, units] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, id: { in: ids("fact") } }, select: { id: true, text: true } }),
    prisma.conceptFactSet.findMany({ where: { userId, id: { in: ids("set") } }, select: { id: true, name: true } }),
    prisma.concept.findMany({ where: { userId, id: { in: ids("core") } }, select: { id: true, name: true } }),
  ]);
  const name = new Map([...facts.map((f) => [f.id, f.text] as const), ...sets.map((x) => [x.id, x.name] as const), ...units.map((u) => [u.id, u.name] as const)]);
  return missing.map((r) => `${r.unitKind} row „${name.get(r.unitId) ?? r.unitId}“ (${r.tier}) has no ${what}`);
}

/**
 * The studied rows of an upload's units that no `qa:` call of the run asks (`pending` = the calls about to be
 * enqueued), each named for the run's warnings: „set row „4 Skalenniveaus“ (T1) has no item task“.
 */
export async function unaskedRows(userId: string, runId: string, unitIds: readonly string[], pending: readonly NewTask[]): Promise<string[]> {
  if (!unitIds.length) return [];
  const [rows, prior] = await Promise.all([
    prisma.conceptMemory.findMany({ where: { userId, conceptId: { in: [...unitIds] }, muted: false }, select: { unitKind: true, unitId: true, tier: true, muted: true, sweepOnly: true } }),
    prisma.conceptTask.findMany({ where: { runId, key: { startsWith: "qa:" } }, select: { input: true } }),
  ]);
  const parsed = prior.map((t) => { try { return JSON.parse(t.input) as QuestionRefs; } catch { return {}; } });
  const missing = uncoveredRows(rows, questionRefs([...parsed, ...pending.filter((t) => t.role === "author_quick").map((t) => t.input as QuestionRefs)]));
  return missing.length ? namedRows(userId, missing, "item task") : [];
}

/** Item statuses that serve a row: a live item, a holdout kept for the exam. */
const SERVING: readonly string[] = ["live", "holdout"];
/**
 * [P9f Should 4] The studied rows of some lectures that no live (or holdout) item serves (`itemRefs` over its
 * targets), each named for the warnings once the run's item work is done, the redo round included: „core row
 * „AB0-System“ (T1) has no live item“. Rows a call never asked are named by `unaskedRows` at `c2` as well.
 */
export async function rowsWithoutLiveItem(userId: string, lectureIds: readonly string[]): Promise<string[]> {
  if (!lectureIds.length) return [];
  const [rows, items] = await Promise.all([
    prisma.conceptMemory.findMany({ where: { userId, lectureId: { in: [...lectureIds] }, muted: false }, select: { unitKind: true, unitId: true, tier: true, muted: true, sweepOnly: true } }),
    prisma.conceptItem.findMany({ where: { userId, lectureId: { in: [...lectureIds] }, status: { in: [...SERVING] } }, select: { targets: true } }),
  ]);
  const served = itemRefs(items.map((i) => {
    try { return { targets: { facts: [], sets: [], cores: [], ...(JSON.parse(i.targets) as Partial<ItemTargets>) } }; } catch { return { targets: { facts: [], sets: [], cores: [] } }; }
  }));
  const missing = uncoveredRows(rows, served);
  return missing.length ? namedRows(userId, missing, "live item") : [];
}
