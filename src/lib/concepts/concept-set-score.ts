/**
 * A list answer's score (book §5.3.6), pure. Split out of `concept-keyed-grade.ts › gradeSet` along its size cap in the P9h5 part-B
 * review round: the score of its lines (`scoreSet`: the members hit, the longest ordered run, the intrusions, the verdict by
 * `concept-memory.ts › setHitsNeeded`). `gradeSet` builds the lines.
 *
 * [owner, 2026-10-23] A Runde's list goes to the micro-grader whole (TYPE list, every member an element:
 * `src/lib/grading/team-grade-micro.ts › microElements`), its verdict the AI's; code's score is its hint. The near-line folds of
 * P9h5 (run 11's L33 „Alarmphase | Resistenzphase | …“) and the loose claims of 2026-10-19 left with it, and so did the near and
 * loose lines they read. The blind check stays code-only (`team-item-acceptance.ts › judgeSolve` grades strict).
 *
 * [P9h6, run-12 S2] Members a line only numbers (`concept-numbered-frame.ts › numbersOnly`: „Typ I–IV“) are `labelled`: never a hit,
 * they lift a list with no intrusion to partial (`scoreSet`).
 */
import type { SetLine, SetGrade } from "@/lib/concepts/concept-keyed-grade";
import type { SetMatch } from "@/lib/concepts/concept-item-types";

/** Indices (into `seq`) of one longest strictly increasing subsequence. */
function longestIncreasing(seq: readonly number[]): Set<number> {
  const len = seq.map(() => 1);
  const prev = seq.map(() => -1);
  let end = -1;
  for (let i = 0; i < seq.length; i++) {
    for (let j = 0; j < i; j++) if (seq[j] < seq[i] && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
    if (end < 0 || len[i] > len[end]) end = i;
  }
  const out = new Set<number>();
  for (let i = end; i >= 0; i = prev[i]) out.add(i);
  return out;
}

/** The score of a list answer's lines (`gradeSet`'s rule): a member hit by its first line, the order of an ordered set the longest
 *  increasing run of the hit members' positions, the intrusions; correct = `needed` members, no intrusion, in order when ordered;
 *  partial = at least half the members; else wrong. `positions`: each member's position, in member order.
 *  [P9h6, run-12 S2 (IT12-1, ACC12-2)] `labelled`: the members a line only numbered (`SetGrade.labelled`) — with no intrusion, the name
 *  hits and the labelled members no name hit are at least half the members → at least partial, with no name hit too; never correct by
 *  labels (the blind check's strict grade never passes on them), `hits` stay the name hits. Run 12's L21 graded the slide's own labels
 *  „Typ I, Typ II, Typ III, Typ IV“ and „Typ I–IV“ 0 of 4 for good: the student is told „falsch“ for the slide's words. */
export function scoreSet(lines: readonly Pick<SetLine, "member" | "intrusion" | "text">[], positions: readonly number[], ordered: boolean, needed: number,
  labelled: readonly number[] = []): Pick<SetGrade, "verdict" | "hits" | "orderOk" | "intrusions" | "inOrder"> {
  const hitLine = positions.map((_, i) => { const n = lines.findIndex((l) => l.member === i); return n < 0 ? null : n; });
  const hits = hitLine.map((n) => n !== null);
  const hitCount = hits.filter(Boolean).length;
  const hitMembers = lines.flatMap((l) => (l.member === null ? [] : [l.member]));
  const inRun = ordered ? longestIncreasing(hitMembers.map((i) => positions[i])) : new Set<number>();
  const inOrder = positions.map((_, i) => (!ordered || hitLine[i] === null ? null : inRun.has(hitMembers.indexOf(i))));
  const orderOk = ordered ? inRun.size === hitCount : null;
  const intrusions = lines.filter((l) => l.intrusion).map((l) => l.text);
  const named = hitCount + new Set(labelled.filter((i) => i >= 0 && i < positions.length && !hits[i])).size;   // [P9h6] labels count to partial
  const verdict: SetMatch["verdict"] = positions.length && hitCount >= needed && !intrusions.length && orderOk !== false
    ? "correct" : positions.length && hitCount > 0 && hitCount * 2 >= positions.length ? "partial"
      : positions.length && !intrusions.length && named > 0 && named * 2 >= positions.length ? "partial" : "wrong";
  return { verdict, hits, orderOk, intrusions, inOrder };
}
