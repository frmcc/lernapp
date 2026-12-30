/**
 * [owner, 2026-10-20] Clear repeats merge themselves: with the graph's visible half off (`concept-policy.ts ›
 * CONCEPT_POLICY.connections`) nobody taps „Zusammenführen“ any more, and the owner wants no concept twice. A merge cannot be
 * undone, so the night takes only a proposed SAME_AS whose two names ARE the same (`certainRepeat`: equal once normalised,
 * or one side adding nothing but an abbreviation in capitals, „Standardabweichung (SD)“) — whoever proposed it, the Reader's
 * name key (which also drops a symbol in brackets: „Effektstärke (d)“ / „Effektstärke (η²)“ stay apart here), the v1
 * inventory model's legacy edge or the Linker — through the path his tap took (`concept-merge-store.ts › acceptMerge`:
 * offerable only, one merge per concept at a time, the reviser's merge run). Never EXTENDS („baut aus“ is no repeat).
 * A merge that two runs did not apply comes back proposed (`› retryMerges`): taken once more after `RETRY_AFTER_DAYS`,
 * never after `MAX_MERGE_RUNS` runs. ≤ `AUTO_MERGES_PER_NIGHT` a night, oldest first, over ALL his proposals (an uncertain
 * one costs no call). Called by `src/lib/team/team-night.ts`' plan_night.
 */
import { prisma, readOrParts } from "@/lib/db";
import { acceptMerge } from "@/lib/concepts/concept-merge-store";
import { normalizeDe } from "@/lib/concepts/concept-normalize";

/** Merges started a night at most (each a merge run of ≤ 2 reviser calls). */
export const AUTO_MERGES_PER_NIGHT = 4;
/** A merge that ended unapplied (its edge proposed again) is taken once more after this many days. */
export const RETRY_AFTER_DAYS = 7;
/** Merge runs an edge may have had: two runs, then one more round of two after `RETRY_AFTER_DAYS`. */
export const MAX_MERGE_RUNS = 4;
/** A trailing abbreviation in capitals („(SD)“, „(ANOVA)“, „(IQR)“): a second name, no other concept. */
const CAPS_ABBREVIATION = /\s*\(\s*[A-ZÄÖÜ][A-ZÄÖÜ0-9-]+\s*\)\s*$/;

/** Do two concept names name the same concept for certain: equal once normalised, or one only adds a capitals
 *  abbreviation the other lacks. A symbol in brackets („(d)“, „(η²)“, „(s²)“) or two different abbreviations never. */
export function certainRepeat(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  if (normalizeDe(a) === normalizeDe(b)) return true;
  const ca = CAPS_ABBREVIATION.test(a), cb = CAPS_ABBREVIATION.test(b);
  return ca !== cb && normalizeDe(a.replace(CAPS_ABBREVIATION, "")) === normalizeDe(b.replace(CAPS_ABBREVIATION, ""));
}

/** The night's merges of certain repeats: how many it started. */
export async function autoMergeRepeats(userId: string, now: Date = new Date()): Promise<number> {
  const edges = await prisma.conceptEdge.findMany({
    where: { userId, type: "SAME_AS", status: "proposed" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, from: { select: { name: true } }, to: { select: { name: true } } },
  });
  const certain = edges.filter((e) => certainRepeat(e.from.name, e.to.name));
  if (!certain.length) return 0;
  const runs = await readOrParts(certain.map((e) => ({ periodKey: { startsWith: `merge:${e.id}:` } })),
    (OR) => prisma.conceptRun.findMany({ where: { userId, kind: "merge", OR }, select: { id: true, periodKey: true, createdAt: true } }));
  const history = new Map<string, { n: number; last: number }>();
  for (const r of new Map(runs.map((x) => [x.id, x])).values()) {
    const id = /^merge:(.+):\d+$/.exec(r.periodKey ?? "")?.[1];
    if (!id) continue;
    const h = history.get(id) ?? { n: 0, last: 0 };
    history.set(id, { n: h.n + 1, last: Math.max(h.last, r.createdAt.getTime()) });
  }
  const due = (id: string) => { const h = history.get(id); return !h || (h.n < MAX_MERGE_RUNS && now.getTime() - h.last >= RETRY_AFTER_DAYS * 86_400_000); };
  let started = 0;
  for (const e of certain) {
    if (started >= AUTO_MERGES_PER_NIGHT) break;
    if (due(e.id) && (await acceptMerge(userId, e.id, now)).status === "accepted") started++;
  }
  return started;
}
