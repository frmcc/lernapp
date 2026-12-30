/**
 * What he studies of an upload after its settle (P9b Should 9; [P9c] set rows and memory rows): per
 * topic lecture the teachable facts by tier, the units with a studied fact, the set rows and studied
 * set members, and the rows and slots of each studied tier. Split out of `concept-settle.ts` (its §3)
 * when the settle crossed the size cap (P9d review); the settle itself stays there. [P9e, Must 6]
 * Also which picture pages only restate a covered slide (`restatedPages`), so the gap plan
 * (`concept-knowledge.ts › computeCoverage`) never spends a gap page on one, and that plan's types (`Coverage`); [P9h6] the
 * open lines and their gap call live in `concept-open-lines.ts`.
 *
 * Pure: no I/O; `src/lib/concepts/concept-upload-store.ts › computeAndStoreCoverage` reads the rows.
 */
import type { FactStatus, Tier } from "@/lib/concepts/concept-facts";
import type { PageRef } from "@/lib/concepts/concept-knowledge";
import type { GapPage, PageOpenLines } from "@/lib/concepts/concept-open-lines";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { ownText, type PageText } from "@/lib/concepts/concept-anchor";
import { wordSet } from "@/lib/concepts/concept-graph";

// SECTIONS (grep "^// §"):
//   §1 The slide coverage · §2 Restated pages · §3 Studied coverage

// §1 The slide coverage

/** A fact as the coverage reads it: one teachable, held or cap-dropped covers its page (P9b); [P9h6, run-13 S3] its anchor and
 *  `anchorKind` mark the printed lines it covers (`concept-open-lines.ts › openLinesIn`: a text anchor only). */
export interface CoverageFact {
  sourceId: string; page: number; lectureId: string; status: FactStatus; teachable: boolean; figure: boolean; note?: string | null;
  anchor?: string | null; anchorKind?: string | null;
}
export interface CoverageUnit { lectureId: string; buildState: string }
/** An upload's slide coverage (`concept-knowledge.ts › computeCoverage`), stored on each lecture of the upload
 *  (`ConceptLecture.coverage`), `lectureShare` per lecture. */
export interface Coverage {
  contentPages: number; coveredPages: number;
  /** [P9d] Of `contentPages`, those counted with a transcript. */
  transcriptPages: number;
  /** Of `coveredPages`, those with only held or cap-dropped facts [P9b]. */
  capCovered: number;
  textPages: number; figurePages: number; figureConfirmed: number; textlessPages: number;
  factsVerified: number; factsDropped: number;
  factsByStatus: Record<string, number>; unitsByState: Record<string, number>;
  lectureShare: Record<string, { facts: number; verified: number; dropped: number; units: number; built: number }>;
  /** Content pages without a teachable fact, in page order. */
  uncovered: PageRef[];
  textless: PageRef[];
  /** [P9h6, run-13 S3] The content pages with a kept text-anchored fact and the lines their builders left unwritten, as printed
   *  (`concept-open-lines.ts › openLinesIn`), in page order; never stored (the measure recomputes them). */
  openLines: PageOpenLines[];
  /** The gap builds still allowed: ≤ 2 calls × ≤ 8 pages of `uncovered`, in page order (none once the upload had them).
   *  [P9g revert, run 6] No open-line rank: a page with a kept fact is covered here too. [P9h6] While a call is left, one more
   *  of the `openLines` pages, each carrying its lines (`concept-open-lines.ts › gapPlanOf`). */
  gapCalls: GapPage[][];
}

// §2 Restated pages

/** A transcript restates a covered page when at least this share of its content words stands in that
 *  page's own title, text and rows (the third Hämatologie run: p15 ↔ p13 58 %, p16 ↔ p17 76 %; every
 *  other transcript ≤ 27 % on any page). */
export const TRANSCRIPT_RESTATES = 0.5;

/**
 * [P9e, Must 6] The pages (`<sourceId>|<page>`) whose accepted transcript restates another page of
 * their source that `covered` says is covered — a text slide shown again as a picture („Thrombozyten
 * III“ repeating „Thrombozyten I“ as an image beside a diagram): a gap build there only writes the
 * covered slide's facts again. Pages without a transcript are never restated.
 */
export function restatedPages(pages: readonly (PageText & { title: string })[], covered: (p: PageText) => boolean): Set<string> {
  const said = (p: PageText): string[] => {
    const own = ownText(p.text);
    if (own === p.text) return [];
    return [...wordSet(p.text.split("\n").slice(own === "" ? 1 : own.split("\n").length + 1).join("\n"))];
  };
  const shown = pages.filter(covered).map((q) => ({ q, words: wordSet(`${q.title}\n${ownText(q.text)}\n${ownText(q.tableText ?? "")}`) }));
  const out = new Set<string>();
  for (const p of pages) {
    const words = said(p);
    if (words.length && shown.some(({ q, words: w }) => q !== p && q.sourceId === p.sourceId && words.filter((x) => w.has(x)).length >= TRANSCRIPT_RESTATES * words.length)) out.add(`${p.sourceId}|${p.page}`);
  }
  return out;
}

// §3 Studied coverage

/** What he studies of one topic lecture: teachable facts per tier, its units and the studied ones;
 *  [P9c] its set rows on T1/T2 and the studied members of those sets (counted in t1/t2 too). */
export interface StudiedTopic { lectureId: string; t1: number; t2: number; t3: number; units: number; studiedUnits: number; sets: number; setMembers: number }
/** [P9c] The memory rows a studied tier holds, by kind, and the slots they weigh (a set row
 *  `facts.setRowSlots`, any other row 1). */
export interface StudiedRows { fact: number; set: number; core: number; procedure: number; slots: number }
export interface StudiedCoverage {
  topics: StudiedTopic[];
  /** Reader-T1 units without a studied (T1/T2, teachable) fact, in unit order. */
  t1UnitsWithout: { id: string; name: string }[];
  studiedFacts: number;
  /** [P9c] Memory rows on T1 and T2 (T3 is the library: none). */
  rows: Record<"T1" | "T2", StudiedRows>;
}

/**
 * Honest coverage (P9b Should 9): per topic lecture the teachable facts by tier — studied means
 * T1 or T2 (T3 is the library) — and the units with a studied fact; plus every Reader-T1 unit
 * without one. Figure pages and page counts do not stand in for what he learns. [P9c] A unit set's
 * members count as studied facts although they have no row of their own; `memory` (the upload's
 * unmuted ConceptMemory rows) adds each topic's set rows and studied set members, and the rows and
 * slots of each studied tier.
 */
export function studiedCoverage(
  units: readonly { id: string; name: string; lectureId: string; tier: Tier }[],
  facts: readonly { unitId: string; tier: Tier; teachable: boolean; setId?: string | null }[],
  memory: readonly { conceptId: string; unitKind: string; unitId: string; tier: Tier }[] = [],
  f: Pick<ConceptPolicy["facts"], "setRowSlots"> = CONCEPT_POLICY.facts,
): StudiedCoverage {
  const topics = new Map<string, StudiedTopic>();
  const topic = (lectureId: string) => {
    let t = topics.get(lectureId);
    if (!t) topics.set(lectureId, (t = { lectureId, t1: 0, t2: 0, t3: 0, units: 0, studiedUnits: 0, sets: 0, setMembers: 0 }));
    return t;
  };
  const unitOf = new Map(units.map((u) => [u.id, u]));
  for (const u of units) topic(u.lectureId).units++;
  const rows: StudiedCoverage["rows"] = { T1: { fact: 0, set: 0, core: 0, procedure: 0, slots: 0 }, T2: { fact: 0, set: 0, core: 0, procedure: 0, slots: 0 } };
  const setRows = new Set<string>();
  for (const m of memory) {
    if (m.tier === "T3") continue;
    const r = rows[m.tier];
    if (m.unitKind === "set" || m.unitKind === "core" || m.unitKind === "procedure") r[m.unitKind]++; else r.fact++;
    r.slots += m.unitKind === "set" ? f.setRowSlots : 1;
    if (m.unitKind !== "set") continue;
    setRows.add(m.unitId);
    const u = unitOf.get(m.conceptId);
    if (u) topic(u.lectureId).sets++;
  }
  const studied = new Set<string>();
  let studiedFacts = 0;
  for (const x of facts) {
    const u = unitOf.get(x.unitId);
    if (!u || !x.teachable) continue;
    const t = topic(u.lectureId);
    if (x.tier === "T1") t.t1++; else if (x.tier === "T2") t.t2++; else t.t3++;
    if (x.tier === "T3") continue;
    studiedFacts++; studied.add(u.id);
    if (x.setId && setRows.has(x.setId)) t.setMembers++;
  }
  for (const u of units) if (studied.has(u.id)) topic(u.lectureId).studiedUnits++;
  return {
    topics: [...topics.values()],
    t1UnitsWithout: units.filter((u) => u.tier === "T1" && !studied.has(u.id)).map((u) => ({ id: u.id, name: u.name })),
    studiedFacts,
    rows,
  };
}
