/**
 * The Reader's topics capped by code (P6b, real-run finding 2; P9b; book §5.2.5 „Reader“): an
 * upload keeps at most `READER_TOPIC_CAP` topics. While there are more, the smallest topic (fewest
 * units, then the narrowest page range, then the later one) merges into one of its two neighbours
 * on the lecture's page axis — the topics ordered by the median page of their units — whichever
 * median lies nearer (the one before on a tie); its units follow. Only a neighbour can take it, so
 * one wide or scattered topic no longer swallows the topics around it (P9b: a unit spanning
 * pages 14–60 let one topic absorb three others in the 2026-09-28 run). The prompt asks for 1–3
 * topics; this holds the cap when a Reader splits a family of theories or a recap into topics of
 * their own.
 *
 * Pure: `concept-reader-join.ts › reduceReader` calls it on its joined topics and draft units
 * before Kern is ranked.
 */

/** Topics one upload keeps at most (the Reader prompt's „1–3 Themen“). */
export const READER_TOPIC_CAP = 3;

/** A unit's place for the cap: its topic and located pages (`sourceIndex` orders the sources). */
export interface TopicUnit { topicRef: string; sourceIndex: number; pageFrom: number; pageTo: number }
export interface CapTopic { ref: string; title: string; summary: string }
export interface TopicMerge { from: string; into: string }

/** A position on one axis over all sources (source order first, then the page). */
const at = (u: TopicUnit, page: number) => u.sourceIndex * 100_000 + page;
/** A unit's centre on that axis. */
const centre = (u: TopicUnit) => at(u, (u.pageFrom + u.pageTo) / 2);

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Merges topics until at most `cap` of them hold units (topics without units do not count);
 * mutates `units[].topicRef` and fills an empty summary of the merged-into topic from the merged
 * one. Returns the merges in order (for a warning each).
 */
export function capTopics(topics: readonly CapTopic[], units: TopicUnit[], cap = READER_TOPIC_CAP): TopicMerge[] {
  const merges: TopicMerge[] = [];
  const limit = Math.max(1, Math.floor(cap));
  for (;;) {
    const live = topics.map((t, index) => {
      const mine = units.filter((u) => u.topicRef === t.ref);
      const width = mine.length ? Math.max(...mine.map((u) => at(u, u.pageTo))) - Math.min(...mine.map((u) => at(u, u.pageFrom))) : 0;
      return { t, index, count: mine.length, width, mid: mine.length ? median(mine.map(centre)) : 0 };
    }).filter((x) => x.count > 0);
    if (live.length <= limit) return merges;
    const small = [...live].sort((a, b) => a.count - b.count || a.width - b.width || b.index - a.index)[0];
    const axis = [...live].sort((a, b) => a.mid - b.mid || a.index - b.index);
    const k = axis.indexOf(small);
    const before = axis[k - 1], after = axis[k + 1];
    const into = !before ? after : !after ? before : after.mid - small.mid < small.mid - before.mid ? after : before;
    for (const u of units) if (u.topicRef === small.t.ref) u.topicRef = into.t.ref;
    const target = topics[into.index] as CapTopic;
    if (!target.summary.trim() && small.t.summary.trim()) target.summary = small.t.summary;
    merges.push({ from: small.t.ref, into: into.t.ref });
  }
}
