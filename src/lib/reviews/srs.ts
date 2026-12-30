// The ladder's interval labels (Tag 1 … Tag 365) that old ReviewLog rows are labelled by — the done feed
// (src/app/api/calendar/done/route.ts) names each graded review with them. v1's level system (quiz columns per level,
// next review dates, examAwareNextReview, task counting) left with v1 on 2026-11-29 (docs/decisions.md):
// `git show v1-final:src/lib/reviews/srs.ts`.

/** The label of each ladder level; levels 0–4 were the standard intervals, 5+ the mastery loop. */
export const INTERVAL_LABELS = ["Tag 1", "Tag 3", "Tag 7", "Tag 21", "Tag 60", "Tag 180", "Tag 365"] as const;
const INTERVAL_LABELS_EN = ["Day 1", "Day 3", "Day 7", "Day 21", "Day 60", "Day 180", "Day 365"] as const;

/** Human label for the interval a given level sits at ("Tag 365" for 6+); English gets "Day N". */
export function intervalLabelFor(level: number, language?: string): string {
  const labels = language === "english" ? INTERVAL_LABELS_EN : INTERVAL_LABELS;
  return labels[Math.min(level, labels.length - 1)] || labels[0];
}
