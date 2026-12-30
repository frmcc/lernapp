/**
 * [P9h5, SYS10-7 (4)] Content no builder wrote, made visible to the next step: a builder reply with no fact for any of its
 * units is asked once more (`emptyReplyRetry`, the builder reducer's follow-up), and a read page that no unit's range holds
 * and no trusted SKIP names is gap content (`unassignedPages`, read by `concept-knowledge.ts › computeCoverage`).
 *
 * Run 10 (Statistik I, 2026-10-04): build:construct:1 answered all five of its units (p14–p24: Überdiagnose, Faktenbox,
 * Basisrate, Konfirmatorische vs. explorative Forschung, Operationalisierung) with every facet EMPTY, after 52k output tokens,
 * and nothing named them; p16 (the RWI's „20 – 30%“ question, 35 words) and p29 (the Übung grid, 23 words) lay in no unit and
 * no skip, so under 40 words they counted as no content and no gap build saw them (E3's claim and E16 unwritten). The same
 * empty shape in earlier runs: Hämatologie p66's PrEP/PEP pair (runs 4, the P9d and P9e previews: two bare names) and p68's
 * keyword list (run 9, one unit) — a retry there costs one call and most likely comes back empty again; it is named then.
 *
 * Pure: no I/O. The reducer (`src/lib/team/team-knowledge-reducers.ts › reduceBuilderTask`) enqueues the retry and writes the
 * warning; `src/lib/concepts/concept-upload-store.ts › computeAndStoreCoverage` passes the units' ranges and K1's unread pages.
 */
import { GROUP } from "@/lib/concepts/concept-team-dag";
import type { NewTask, TaskRecord } from "@/lib/concepts/concept-team-types";
import type { BuildReduction, BuilderTaskInput, PageRef } from "@/lib/concepts/concept-knowledge";

// SECTIONS (grep "^// §"):
//   §1 An empty builder reply · §2 Read pages in no unit

// §1 An empty builder reply

/** The one retry of a builder task: `<key>:e1` (an `:e1` gets none, nor does an executor's `:r1`). */
export const EMPTY_RETRY_SUFFIX = ":e1";
const IS_RETRY = /:(e1|r1)$/;

/**
 * [P9h5, SYS10-7 (4)] A units call whose reply holds no FACT and no SET for any of its UNITS — each unit answered with EMPTY
 * facets; one without any answer gets the executor's `:r1` (`BuildReduction.retryUnitKeys`), so none comes here — is asked
 * once more: the same input under `<key>:e1`, its tier, group and priority (c1 waits for group build), while the run has a
 * call left (`room`). A gap or repair call never (a gap call owes no unit; a repair has its own rule), an `:e1` or `:r1` never
 * (a second empty reply stays: „… again — they stay without facts“). A dropped or duplicate fact is a written one. Returns the
 * retry (or null) and the warning naming the units (`names`, in the call's order), null when the reply wrote something.
 */
export function emptyReplyRetry(
  task: Pick<TaskRecord<BuilderTaskInput>, "key" | "tier" | "groupKey" | "priorityClass" | "priority" | "input">,
  red: Pick<BuildReduction, "facts" | "sets" | "retryUnitKeys">, o: { names: readonly string[]; room: number },
): { retry: NewTask<BuilderTaskInput> | null; warning: string | null } {
  const mine = new Set(task.input.unitIds);
  const wrote = [...red.facts, ...red.sets].some((x) => x.unitId !== null && mine.has(x.unitId));
  if (task.input.mode !== "units" || wrote || red.retryUnitKeys.length || !mine.size) return { retry: null, warning: null };
  const lead = `${task.key}: no fact for any of its ${mine.size} unit(s) (${o.names.join(", ")})`;
  if (IS_RETRY.test(task.key)) return { retry: null, warning: `${lead} again — they stay without facts` };
  if (o.room < 1) return { retry: null, warning: `${lead} — no call left for its retry` };
  const key = `${task.key}${EMPTY_RETRY_SUFFIX}`;
  return {
    retry: {
      key, role: "builder", ...(task.tier ? { tier: task.tier } : {}), groupKey: task.groupKey ?? GROUP.build,
      priorityClass: task.priorityClass, priority: task.priority, input: { ...task.input },
    },
    warning: `${lead} — asked once more (${key})`,
  };
}

// §2 Read pages in no unit

/** A unit's page range on its source. */
export interface UnitSpan { sourceId: string; pageFrom: number; pageTo: number }

/** [P9h5 review, RULES-5] A unit's range as the coverage reads it (`concept-upload-store.ts › computeAndStoreCoverage`, and so
 *  the measure's silent block, `scripts/concept-team-silent.ts › silentOf`, one rule for both): `pageFrom` else page 1, `pageTo`
 *  at least `pageFrom`, on the first of `sources` that is a string — its K1 unit record's, its first fact's, the upload's first
 *  source — else „“. */
export function unitSpanOf(u: { pageFrom?: number | null; pageTo?: number | null }, sources: readonly unknown[]): UnitSpan {
  const pageFrom = u.pageFrom ?? 1, sourceId = sources.find((x): x is string => typeof x === "string") ?? "";
  return { sourceId, pageFrom, pageTo: Math.max(pageFrom, u.pageTo ?? pageFrom) };
}
/** [P9h5 review, FID-3] A unit's ranges: its span (`unitSpanOf`) and the far range of each twin joined into it (its K1 record's
 *  `alsoPages`, `concept-reader-join.ts › JoinedUnit`) on the same source — run 11's p8 sat in no unit beside „Anteil …“'s 30–32,
 *  became gap content and had its I–IV list re-written. */
export function unitSpansOf(u: { pageFrom?: number | null; pageTo?: number | null }, sources: readonly unknown[], also: unknown): UnitSpan[] {
  const span = unitSpanOf(u, sources), ranges = Array.isArray(also) ? also : [];
  return [span, ...ranges.flatMap((r: { from?: unknown; to?: unknown }) => (Number.isInteger(r?.from) ? [unitSpanOf({ pageFrom: r.from as number, pageTo: Number.isInteger(r.to) ? r.to as number : null }, [span.sourceId])] : []))];
}
/**
 * [P9h5] A read page in no unit is content from this many words of text or transcript on — [P9h5 part B, X6; orchestrator call 1]
 * any word: whatever its word count, such a page is gap-built or named (a title or a label the gap builder leaves out as
 * organisational; a textless page without a transcript says nothing and stays out, `concept-knowledge.ts › computeCoverage`,
 * while the measure's silent block names it, `scripts/concept-team-silent.ts › silentOf`). Part A's floor was the extraction's
 * textless line (5 words). Run 11 (Psychosomatik, P9h4) left p6 (8 words and a 5-word transcript), p7 (1 word and a transcript),
 * p10 (27 words, E1's three areas) and p40 in no unit, no skip and no gap call, unnamed; run 10's p29 (the Übung grid, 23 words)
 * the same. Under part A p7, p10, p40 and p29 are gap content and p6 is named (its transcript restates a covered page,
 * `concept-settle-coverage.ts › restatedPages`); a floor at any count would leave the next such page silent. Every loose page of
 * runs 7–11 holds ≥ 5 words with its transcript, so their gap plans stay as they were.
 */
export const LOOSE_MIN_WORDS: number = 1;

/**
 * [P9h5, SYS10-7 (4)] The read pages in no unit and no skip, as `<sourceId>|<page>`: no unit's range (`spans`: K1's units and a
 * gap build's new ones) holds them, no trusted SKIP names them, and the Reader read them (`unread`: the pages of a part that
 * failed, K1's unread ranges, are no read pages). `computeCoverage` counts them as content from `LOOSE_MIN_WORDS` on (any word),
 * under its 40 words too. Run 10: p16 and p29 (and the outline pages p3, p5, p7, p8, p19, content already). Hämatologie runs 8–9: p24, the
 * blood-group distribution read from its picture (5 words and a 29-word transcript), silent in both; run 7 had it in a unit.
 */
export function unassignedPages(pages: readonly PageRef[], spans: readonly UnitSpan[], skips: readonly PageRef[], unread: readonly PageRef[] = []): Set<string> {
  const key = (p: PageRef) => `${p.sourceId}|${p.page}`;
  const off = new Set([...skips, ...unread].map(key));
  const held = (p: PageRef) => spans.some((u) => u.sourceId === p.sourceId && p.page >= u.pageFrom && p.page <= u.pageTo);
  return new Set(pages.filter((p) => !off.has(key(p)) && !held(p)).map(key));
}
