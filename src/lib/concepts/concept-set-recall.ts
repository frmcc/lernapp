/**
 * [P9h5, SYS10-8] What one recall of an ordered list asks, pure: the members that share a POS are ONE recall member (a fork's
 * alternatives — either name counts), and a recall never runs across a missing position: when the positions are not
 * contiguous, only the longest run of consecutive positions is asked (at least two, else no recall), never complete, and the
 * items run says so. Run 10 (Statistik I p23, „Der Forschungsprozess“, ORDERED, POS 1–10) lost its POS 8 „Datenanalyse“ at the
 * verifier (the p7 anchor, SYS10-4); its recall drafts R12 and R17 still asked steps 1–7, 9, 10 „in der richtigen Reihenfolge“,
 * and the blind check retired both, rightly, for „Schritt 8 des Forschungsprozesses fehlt im CONTEXT“ (OFF_CONTEXT) — the
 * Forschungsprozess Kern ended with nothing live (run 10's Kern bar MISSED). Run 7's HIV-Verlauf drafted „Phase 1 fehlt“ alike.
 * Runs 7–9 and 11 hold no ordered set whose askable members have a gap or share a POS (run 11's Konversionsmodell lacks its
 * last position, dropped, its Anamneseerhebung its first four, picture-pending: each recalls the rest, as before). The fork shape is
 * latent: run 10's builder wrote its konfirmatorisch/explorativ fork as the distinct POS 2, 3, 4 (AMBIGUOUS on R12 and R17), so
 * only a build that marks alternatives with one POS reaches the merge.
 *
 * Readers, one rule: `team-item-set-draft.ts › listParts` (`team-item-drafts.ts › setDraft`'s secret, count and targets; `›
 * namesCueDraft`'s count) and `team-items-io.ts › composeQuick`'s SET block (MEMBERS, COUNT): the author words the recall the
 * secret grades. Its contracts elsewhere: the reduce keeps members sharing a POS as alternatives and counts distinct positions
 * (`concept-build-reduce.ts › reduceBuild`), and the grader counts no member of the recall's own set as an intrusion
 * (`concept-keyed-grade.ts › gradeSet`) — a line naming a member outside the run is neither hit nor intrusion. An unordered list,
 * or an ordered one whose members all carry distinct, contiguous positions, recalls as before (every askable member, member order).
 */
import { memberRowsOf } from "@/lib/concepts/concept-fact-rows";

/** A recall member: the askable member that names it (`at`: the first of its position in member order), the members of the same
 *  position merged into it as alternatives (`also`, member order) and its position. */
export interface RecallMember { at: number; also: number[]; position: number }
/** One recall of a list: its members in member order, whether it is the whole list (`complete`: the cue states the count) and the
 *  warning the items run prints when the recall leaves positions out (`warning`, null otherwise). */
export interface SetRecall { members: RecallMember[]; complete: boolean; warning: string | null }
/** What the recall reads of a list (`team-items-reads.ts › ItemSet` fits). */
export interface RecallList { name: string; ordered: boolean; status: string; size: number }

/** A recall asks at least this many positions. */
const RECALL_MIN = 2;

/** Sorted distinct positions cut into runs of consecutive ones ([1, 2, 3, 5] → [[1, 2, 3], [5]]). */
function runsOf(positions: readonly number[]): number[][] {
  const runs: number[][] = [];
  for (const p of positions) {
    const last = runs.at(-1);
    if (last && p === (last.at(-1) as number) + 1) last.push(p);
    else runs.push([p]);
  }
  return runs;
}
/** Positions as the warning names them: „1–7, 9–10“, a single one alone („1–3, 5“). */
const spansOf = (positions: readonly number[]): string => runsOf(positions).map((r) => (r.length > 1 ? `${r[0]}–${r.at(-1)}` : String(r[0]))).join(", ");

/**
 * The recall of a list over its askable members (`team-items-reads.ts › askableMembers`, in member order) — see the header. An
 * ordered list whose members all carry a POS: one recall member per position (label: the first in member order), the longest run of
 * consecutive positions when they have a gap (the earliest on a tie; fewer than `RECALL_MIN` → no member), complete only without a
 * gap and with as many positions as the list's size. Anything else — unordered, a member without a POS, distinct and contiguous
 * positions — is P9h5a's recall: every member at its POS (or its place), complete when the list is and every member is askable.
 */
export function setRecall(list: RecallList, members: readonly { pos?: number | null }[]): SetRecall {
  const asBefore = (): SetRecall => ({
    members: members.map((m, i) => ({ at: i, also: [], position: m.pos ?? i + 1 })), complete: list.status === "complete" && members.length === list.size, warning: null,
  });
  if (!list.ordered || !members.length || members.some((m) => typeof m.pos !== "number" || !Number.isInteger(m.pos))) return asBefore();
  const first = new Map<number, number>(), alternatives = new Map<number, number[]>();
  members.forEach((m, i) => {
    const p = m.pos as number;
    if (first.has(p)) (alternatives.get(p) as number[]).push(i);
    else { first.set(p, i); alternatives.set(p, []); }
  });
  const positions = [...first.keys()].sort((a, b) => a - b), runs = runsOf(positions);
  if (runs.length === 1 && positions.length === members.length) return asBefore();
  const gap = runs.length > 1, run = runs.reduce((a, b) => (b.length > a.length ? b : a));
  const kept = gap ? run : positions;
  const asked = kept.length < RECALL_MIN ? []
    : kept.map((p) => ({ at: first.get(p) as number, also: alternatives.get(p) as number[], position: p })).sort((a, b) => a.at - b.at);
  const why = asked.length ? (gap ? `recall limited to ${spansOf(run)}` : null) : `no recall (no ${RECALL_MIN} consecutive positions)`;
  return {
    members: asked, complete: !gap && asked.length > 0 && list.status === "complete" && asked.length === list.size,
    warning: why ? `ordered set „${list.name}“: positions ${spansOf(positions)} — ${why}` : null,
  };
}

/** What `hasRecall` reads of a live member: its slots (`concept-fact-rows.ts › memberRowsOf`) and its stored POS (`ConceptFact.setPos`). */
type LiveMember = Parameters<typeof memberRowsOf>[0][number] & { setPos?: number | null };
/**
 * [P9h5, SYS10-8; the integrator] Does a list have a recall at all — the item planner's test (`src/lib/team/team-code-roles.ts ›
 * quickFollowUps`): ≥ `RECALL_MIN` of its live members he recalls by name (`concept-fact-rows.ts › memberRowsOf`'s askable, the rule
 * of `team-items-reads.ts › askableMembers`: a list of claims has none) and, ordered, ≥ `RECALL_MIN` recall members (`setRecall`:
 * consecutive positions). Before, any 2 askable members passed: an ordered list without two consecutive positions (a 3-step list
 * whose step 2 died at its verify) would be planned, compose no SET block (`team-items-io.ts › composeQuick`) and, alone in its
 * task, throw „keine Karte mehr zu schreiben“ after the run's call count was bumped. Runs 7–11 hold no such list.
 */
export function hasRecall(ordered: boolean, members: readonly LiveMember[]): boolean {
  const { askable } = memberRowsOf(members);
  const named = members.filter((_, i) => askable[i]);
  return named.length >= RECALL_MIN && setRecall({ name: "", ordered, status: "partial", size: named.length }, named.map((m) => ({ pos: m.setPos }))).members.length >= RECALL_MIN;
}

/**
 * [P9h5, X4 c; call 4] A set's members he recalls by name (`concept-fact-rows.ts › memberRowsOf`'s askable over them) that rest on no
 * outline line (`outline`) and are no example TYPE — an ordered set's by distinct position (`pos`: two alternatives at one position
 * count once; a member without one counts alone). ≥ `NAMED_CORE_MIN` make the set a core-less Kern's core (`fillsCore`) whatever
 * its facet, TYPE or layer: run 10's Forschungsprozess (10 transcript sequence steps) and run 11's I–IV typology of „Anteil
 * somatischer und psychischer Faktoren“ (4 transcript classifications) had none and lost their Kern places (GAP, hand-over). [P9h5 review,
 * FID-7] Ordered with every POS: the members of its recall (`concept-set-recall.ts › setRecall`, the longest run of consecutive positions):
 * positions 1, 3, 5 are 3 positions but no recall, so they filled the core and no item could ask it. Moved here from
 * `concept-settle-rank.ts` along its size cap (its `NAMED_CORE_MIN` and `fillsCore` stay there).
 */
export function namedMembersOf(members: readonly { type: string; keySlot: string; subject: string; value: string; outline?: boolean; pos?: number | null }[], ordered = false): number {
  const { askable } = memberRowsOf(members);
  const named = members.filter((m, i) => askable[i] && !m.outline && m.type !== "example");
  if (ordered && named.length && named.every((m) => Number.isInteger(m.pos))) return setRecall({ name: "", ordered, status: "partial", size: named.length }, named).members.length;
  return ordered ? new Set(named.map((m, i) => (typeof m.pos === "number" ? `p${m.pos}` : `i${i}`))).size : named.length;
}

