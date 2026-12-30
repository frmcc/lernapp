/**
 * What the Runde's views read from his answers (book §6.4 „Instant feedback“, „Flash-graded
 * items“, „Deep items“, §6.5 summary, §6.9): the summary's lists (deep results and the two open,
 * micro rows, the answers left ungraded), the results that landed during a Runde and their names,
 * an appeal's ruling, the source link, and the line the desk's live region speaks when an answer
 * lands — [owner, 2026-10-23] each a verdict word (`concept-labels.ts › verdictWordOf`), never a
 * model's note, a percentage or what was missing (D6). Moved out of the views (`docs/INDEX.md ›
 * "Placement"`: hooks and tests read them too; P10 review round). Pure and client-safe: no React,
 * fetch or clock.
 */
// SECTIONS (grep "^// §"): §1 the summary · §2 landed results · §3 appeals, sources
import { familyLabelOf, resultHeadOf, resultToastText, verdictWordOf } from "@/lib/concepts/concept-labels";
import { DEEP_FAMILIES, REQUEUE_FAMILY_KEYS, viewOf, type RundePhase, type RundeState } from "@/lib/concepts/runde-state";
import type { AttemptView, RundeIntroView, RundeItemView, RundeView, SourceRef } from "@/lib/concepts/study-views";

// §1 the summary

/** The Runde's deep results, graded and still with the grader; a chain once, by its last step (its
 *  earlier steps carry `next` and are never a result of their own). */
export function summaryResults(runde: Pick<RundeView, "attempts">): AttemptView[] {
  return runde.attempts.filter((a) => a.next === null && (a.deep !== null || (a.state === "pending" && a.gradedBy === "deep")));
}

/** The two weakest graded results by mastery: open until he says otherwise (`ConceptAssessment › weakestIds`). */
export function weakestResultIds(results: readonly AttemptView[]): Set<string> {
  const graded = results.filter((a) => a.deep !== null);
  return new Set([...graded].sort((x, y) => (x.deep?.mastery ?? 101) - (y.deep?.mastery ?? 101)).slice(0, 2).map((a) => a.id));
}

/** Whether a result is open: opened elsewhere, else his own tap here, else one of the two weakest. */
export function resultOpen(id: string, openResultId: string | null, toggled: Readonly<Record<string, boolean>>, weakest: ReadonlySet<string>): boolean {
  return id === openResultId || (toggled[id] ?? weakest.has(id));
}

/** The results the summary shows open by default that he has not seen yet: once the Runde ended
 *  they count as seen (their RETRYs then lead his next Runde, K-U2). */
export function summarySeenIds(s: RundeState): string[] {
  if (s.phase !== "summary" || !s.ended || !s.runde) return [];
  const results = summaryResults(s.runde);
  const open = weakestResultIds(results);
  return results.filter((a) => open.has(a.id) && a.state === "graded" && !!a.deep && !a.seen).map((a) => a.id);
}

/** The Runde's micro-graded answers, one row per item (its latest such answer), each read as its verdict word (D6).
 *  They fill in as grades land; [owner, 2026-11-01] a newer answer still graded hides the older grade it replaces
 *  (no stale „Nicht ganz“ beside its rail's ⧗), a newer one code graded („Weiß ich nicht“) never does. */
export function microRows(runde: Pick<RundeView, "attempts">): AttemptView[] {
  const latest = new Map<string, AttemptView>();
  for (const a of runde.attempts) if (a.next === null && (a.state === "pending" || (a.state === "graded" && a.micro))) latest.set(a.itemId, a);
  return [...latest.values()].filter((a) => a.state === "graded" && !!a.micro);
}

/** „Runde fertig“, his quick answers sorted (design pass 2026-12-30): `again`, each item whose last answer was no hit;
 *  `ruled`, the right ones he appealed (their ruling shows); `right`, the names of the others, each once and none that is
 *  also in `again`. The micro grades are `microRows`; an item without one stands by its last answer graded by code, so a „Weiß ich
 *  nicht“ is listed too. A newer answer still graded, ungraded or voided leaves its item out. */
export function recapOf(runde: Pick<RundeView, "attempts" | "items">, de: boolean): { again: AttemptView[]; ruled: AttemptView[]; right: string[] } {
  const micro = new Map(microRows(runde).map((a) => [a.itemId, a]));
  const last = new Map<string, AttemptView>();
  for (const a of runde.attempts) if (a.next === null && a.deep === null && a.gradedBy !== "deep") last.set(a.itemId, a);
  const rows = [...last.values()].map((a) => micro.get(a.itemId) ?? a).filter((a) => a.state === "graded" && (a.countsAs === "miss" || verdictWordOf(a, de) !== null));
  const again = rows.filter((a) => a.countsAs === "miss" || verdictWordOf(a, de)?.tone !== "pass");
  const passed = rows.filter((a) => !again.includes(a));
  const open = new Set(again.map((a) => resultName(a, runde.items, de)));
  const right = passed.filter((a) => !a.appeal).map((a) => resultName(a, runde.items, de));
  return { again, ruled: passed.filter((a) => !!a.appeal), right: [...new Set(right)].filter((name) => !open.has(name)) };
}

/** Every answer left ungraded, a chain's steps once (its latest: regrading one step takes the others
 *  along, `concept-attempts.ts › regradeAttempt`) — a requeued quick item's two answers are two
 *  (P10R2-COR-04; = `concept-runde-queue.ts › ungradedAnswers`). */
export function ungradedIdsOf(runde: Pick<RundeView, "attempts">): string[] {
  const one = new Map(runde.attempts.filter((a) => a.state === "ungraded").map((a) => [a.label.family === "chain" ? `chain|${a.itemId}` : a.id, a.id]));
  return [...one.values()];
}

/** An answer's name: the concept once graded, else its item's family label (the answer's own label —
 *  its depth and form — when the item is not in the Runde). */
export function resultName(a: AttemptView, items: readonly RundeItemView[], de: boolean): string {
  return a.label.concept ?? familyLabelOf(items.find((i) => i.id === a.itemId) ?? a.label, de);
}

// §2 landed results

/** His answers to an item in this Runde, each as its latest view, oldest first; a chain's earlier
 *  steps (`next` ≠ null) left out — they never render as results, rows or toasts. */
export function answersAt(s: RundeState, itemId: string): AttemptView[] {
  const out: AttemptView[] = [];
  for (const a of s.runde?.attempts ?? []) {
    if (a.itemId !== itemId) continue;
    const v = viewOf(s, a);
    if (v.next === null) out.push(v);
  }
  return out;
}

/** The deep results that landed while the Runde was open (`RundeState.landed`), newest first, each
 *  once: graded (with its `DeepGradeView`) or left ungraded — the rail's „Neue Ergebnisse“ and the
 *  header pill below xl. A micro grade shows on its row instead. */
export function landedResults(s: RundeState): AttemptView[] {
  const out: AttemptView[] = [];
  const seen = new Set<string>();
  for (const id of [...s.landed].reverse()) {
    const v = s.views[id];
    if (!v || seen.has(id) || v.next !== null) continue;
    if (v.deep !== null || (v.state === "ungraded" && DEEP_FAMILIES.has(v.label.family))) {
      seen.add(id);
      out.push(v);
    }
  }
  return out;
}

/** A result's name: its concept once graded, else its family as its label reads it — a deep item's form or depth
 *  (`concept-labels › familyLabelOf`). */
export const resultLabel = (v: AttemptView, de: boolean): string => v.label.concept ?? familyLabelOf(v.label, de);

/** „{i} von {n}“ and „+{k} nochmal“: n = the Runde's items (appended RETRYs included), i = the items
 *  answered, reported or looked at first („Erst ansehen“, P10R2-UI-09) so far plus the one on screen
 *  while it is new, k = such items queued again for real — an item whose latest answer is still
 *  being graded holds only a tentative slot (`concept-session.ts › nextMove` "await") and is no
 *  requeue until its grade lands (VIS-3). A chain counts once its last step is in. */
export function progressOf(s: RundeState): { i: number; n: number; again: number } | null {
  const t = tallyOf(s);
  return t && { i: Math.max(1, Math.min(t.n, t.answered + t.onScreen)), n: t.n, again: t.again };
}

/** What `progressOf` and `throughOf` count: the items answered (reported, looked at first; a pending answer counts), the
 *  one on screen while it is new, the Runde's items, the answered ones queued again for real, and the answered ones whose
 *  grade may still bring them back (`owed`: a quick answer being graded, as `runde-state.ts › summaryWaits` counts them). */
function tallyOf(s: RundeState): { answered: number; onScreen: number; n: number; again: number; owed: number } | null {
  const r = s.runde;
  if (!r || r.items.length === 0) return null;
  const done = new Set([...s.voided, ...s.studied]);
  const waiting = new Set<string>(), owed = new Set<string>();
  for (const a of r.attempts) {
    const v = viewOf(s, a);
    if (v.next !== null) continue;
    done.add(a.itemId);
    if (v.state === "pending") waiting.add(a.itemId);
    else waiting.delete(a.itemId);
    if (v.state === "pending" && REQUEUE_FAMILY_KEYS.has(v.label.family)) owed.add(a.itemId);
    else owed.delete(a.itemId);
  }
  const ids = new Set(r.items.map((it) => it.id));
  const answered = [...done].filter((id) => ids.has(id)).length;
  const onScreen = s.cursor !== null && ids.has(s.cursor) && !done.has(s.cursor) ? 1 : 0;
  const again = r.queue.filter((id) => done.has(id) && !waiting.has(id)).length;
  return { answered, onScreen, n: r.items.length, again, owed: owed.size };
}

/** How far through the Runde he is, 0–1 (polish P7: the ink line under the header): the items answered over the items plus
 *  those queued again („+{k} nochmal“) — so it moves at the verdict or the send, not on „Weiter“; a miss that comes back
 *  moves it less than a pass, its second answer the rest; full only when nothing is owed: never beside „+{k} nochmal“, and
 *  one step short while a quick answer is still being graded (its miss would bring the item back; the pass fills the line).
 *  It can drop (a grade lands as a miss, a RETRY is appended): the view holds its furthest (`ConceptRundeHeader.tsx ›
 *  ConceptRundeLine`), so the line never runs back. */
export function throughOf(s: RundeState): number | null {
  const t = tallyOf(s);
  if (!t) return null;
  const all = t.n + t.again;
  return Math.min(t.answered, t.owed > 0 ? all - 1 : all) / all;
}

/** Every item is answered and none is queued again (a grade may still be awaited): the Runde ran to its end, so its
 *  summary keeps the line (polish P7) — an early end's does not. */
export function answeredAll(s: RundeState): boolean {
  const t = tallyOf(s);
  return !!t && t.again === 0 && t.answered === t.n;
}

/** A chain's steps answered in this Runde: the first step's prompt while the item view still shows
 *  it, each later one from the step before (`AttemptView.next.text`), and every step's reference. */
export function chainDone(s: RundeState, item: RundeItemView): { prompt: string | null; reference: string }[] {
  const steps = (s.runde?.attempts ?? []).filter((a) => a.itemId === item.id).map((a) => viewOf(s, a)).filter((v) => v.next !== null);
  const firstShown = !!item.chain && !steps.some((v) => v.next?.stepId === item.chain?.step.key);
  return steps.map((v, i) => ({ prompt: i === 0 ? (firstShown ? item.chain?.step.prompt ?? null : null) : steps[i - 1].next?.text ?? null, reference: v.next?.reference ?? "" }));
}

/**
 * What the desk's live region says when an answer lands while he is on the dashboard (book §6.9;
 * off it a toast says it): a deep result as its toast reads, a micro grade's verdict word, an
 * appeal's ruling, an answer left ungraded; nothing for a voided one.
 */
export function landedLine(a: AttemptView, de: boolean): string | null {
  const head = resultHeadOf(a.label, de);
  const ruled = a.appeal && a.appeal.state !== "pending" && a.appeal.state !== "error";
  if (ruled) return `${head}: ${de ? "Einspruch" : "Appeal"} — ${appealOutcome(a, de)}`;
  if (a.state === "ungraded") return `${head}: ${de ? "Nicht bewertet — erneut bewerten" : "Not graded — grade again"}`;
  if (a.state !== "graded") return null;
  if (a.micro && !a.deep) return `${head}: ${verdictWordOf(a, de)?.text ?? (de ? "Nicht ganz" : "Not quite")}`;
  return resultToastText(a, de);
}

// §3 appeals, sources

/** An appeal's ruling as he reads it (book §6.4, Appendix A „appeal“; D6): the answer's verdict word
 *  after it — the appeal model's VERDICT decides (D1) —, never its note. */
export function appealOutcome(a: Pick<AttemptView, "appeal" | "state" | "countsAs" | "verdict" | "deep">, de: boolean): string {
  const word = verdictWordOf(a, de)?.text;
  switch (a.appeal?.state) {
    case "raised": return `${de ? "Angehoben" : "Raised"}: ${word ?? (de ? "Richtig" : "Correct")}`;
    case "lowered": return `${de ? "Gesenkt" : "Lowered"}: ${word ?? (de ? "Nicht ganz" : "Not quite")}`;
    case "kept": return word ? `${de ? "Bleibt" : "Stays"}: ${word}` : (de ? "Bleibt" : "Stays");
    // Its task stopped or failed: the appeal stays filed (one per attempt), the ruling has not come.
    case "error": return de ? "Einspruch eingelegt" : "Appealed";
    default: return de ? "Einspruch wird geprüft…" : "Checking your appeal…";
  }
}

/** The slide in its archived file (book §6.1, K-U6): `?source=` names the upload the anchor was
 *  read from (a lecture may hold several); without a page there is no `#page=` to jump to. */
export function sourceHref(source: Pick<SourceRef, "lectureId" | "sourceId" | "page">): string {
  const query = source.sourceId ? `?source=${encodeURIComponent(source.sourceId)}` : "";
  const page = source.page !== null ? `#page=${source.page}` : "";
  return `/api/concepts/source/${encodeURIComponent(source.lectureId)}${query}${page}`;
}

/**
 * [2026-11-29] „Überblick zuerst“ inside the Runde: the intro to show INSTEAD of the item on screen — a study Runde, he is
 * about to answer (`answering`), the item is one of a lecture's first questions (`RundeView.intros`), he has not gone on
 * from that lecture's intro in this Runde (`seen`: its lecture ids) and answered none of its first questions yet. Null
 * otherwise: a mock, a verdict, a lecture under way. It is no item — the queue, the progress and the criterion never see it.
 */
export function introFor(runde: RundeView | null, cursor: string | null, phase: RundePhase, seen: readonly string[]): RundeIntroView | null {
  if (!runde || runde.mode !== "study" || phase !== "answering" || !cursor) return null;
  return runde.intros?.find((i) => i.itemIds.includes(cursor) && !seen.includes(i.lectureId) && !runde.attempts.some((a) => i.itemIds.includes(a.itemId))) ?? null;
}
