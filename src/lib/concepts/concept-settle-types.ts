/**
 * What the upload's tier settle reads and returns (`concept-settle.ts › settleTiers`; P9b Must 1,
 * FID-5, FID-6): its units, facts and sets, and the settlement the team reducers write row by row
 * (`src/lib/team/team-knowledge-settle.ts › runSettleStage`). Split out of `concept-settle.ts` along
 * its size cap when P9e's rules (member-named units, nested readings, a set-like Kern's core on top)
 * grew the settle; the ranking stays in `concept-settle-rank.ts`.
 *
 * Types only: no I/O, no logic.
 */
import type { CardKind, FactStatus, FactType, Tier } from "@/lib/concepts/concept-facts";

/** A unit as the settle reads it: the Reader's tier and emphasis (0–5), its topic lecture; [P9e] its
 *  name and pages, by which a unit named after a member of a list counts as that member. */
export interface SettleUnit { id: string; kind: CardKind; kern: boolean; tier: Tier; emphasis: number; lectureId: string; name?: string; sourceId?: string; pageFrom?: number; pageTo?: number }
/** A code-passed fact of the upload as the settle reads it. */
export interface SettleFact {
  id: string; unitId: string; sourceId: string; page: number; type: FactType; facet: string;
  /** The stored tier: the builder's until the settle (a builder reduce no longer demotes). */
  tier: Tier;
  status: FactStatus; note: string | null;
  /** A Kern's core fact (`concept-facts.ts › isCoreFactOf`): the first of its facet is T1 on top. [P9g, call 1] The settle
   *  reads a Kern's definition line as core too (`concept-settle-members.ts › readersOf`), whatever this says. */
  core: boolean;
  /** On the figure path (anchorKind figure): kept, it waits for his tap. */
  figure: boolean;
  /** [P9g review] Read from a picture's transcript (anchorKind image): with `figure`, the chart path on which a bare number
   *  is a name (`concept-settle-rank.ts › namesOf`). */
  picture?: boolean;
  /** It costs one of his taps (`countsAsFigure`). */
  figureCap: boolean;
  text: string;
  /** Its set: an askable set's member without a row of its own rides the set row, one with a row
   *  ranks as a plain fact (`concept-settle-rank.ts › setPartsOf`). */
  setId: string | null;
  /** [P9h5, X4 c] Its position in its set (`ConceptFact.setPos`, from `src/lib/team/team-knowledge-settle.ts › settleFactOf`), absent
   *  when it has none: two alternatives of an ordered set share one and count once among the members he names
   *  (`concept-set-recall.ts › namedMembersOf`). */
  pos?: number;
  /** Its slots: whether a member keeps a row of its own (`concept-fact-rows.ts › memberRowsOf`); [P9f, call 2]
   *  its QUALIFIER: an acronym expansion that carries one („ALL = akute lymphatische Leukämie (eher im Kindesalter,
   *  …)“) teaches more than a name (`concept-settle.ts › settleTiers`). */
  slots: { subject: string; relation: string; value: string; keySlot: string; qualifier?: string };
  /** [P9e] Its anchor: two readings of one statement on a page share a studied slot (`nestedTwinsOf`). */
  anchor?: string;
  /** [P9f, Should 3] The line of its page its anchor starts on (`src/lib/team/team-knowledge-settle.ts ›
   *  settleFactOf`), absent when not found: ties go by the page's line order before text. */
  line?: number;
  /** [P9d] On an outline line „<Kategorie>: X“ (`concept-fact-content.ts › isOutlineFact`) or [P9e] on
   *  an overview page (`› outlinePagesOf`): never core, never the band's defining fact, never T1/T2. */
  outline?: boolean;
  /** Already on a committed card (a later settle): keeps tier and status, fills the rooms. */
  locked?: boolean;
}
/** A live set of the upload (complete or partial) as the settle reads it. */
export interface SettleSet {
  id: string; unitId: string; ordered: boolean; name: string;
  /** ≥ 2 live members he can recall by name (`team-items-reads.ts › askableMembers`): a set row, a
   *  candidate of its own. Otherwise (a course of statements, a set of claims) no set row: its
   *  members rank as plain facts. */
  askable: boolean;
  /** [P9d] Its stored tier (`ConceptFactSet.tier`): a locked row with no rowless member keeps it. */
  tier?: Tier;
}
export interface SettleUpdate { factId: string; tier: Tier; status: "anchored" | "verified" | "figure_pending" | "dropped"; note: string | null }
export interface Settlement {
  /** Every ranked fact whose tier, status or note changes. */
  updates: SettleUpdate[];
  /** Held facts kept as anchored: to the verify batches (`concept-verify.ts › planBatchVerifyTasks`). */
  promoted: string[];
  /** The tier of every kept fact (core, locked and set members included). */
  tiers: Record<string, Tier>;
  /** Facts kept per tier (every set member counted) and on top (`core`), figure-pending, promoted, dropped. */
  counts: { T1: number; T2: number; T3: number; core: number; figure: number; promoted: number; dropped: number };
  /** The tier of every placed set row, a locked one included (`ConceptFactSet.tier`). */
  setTiers: Record<string, Tier>;
  /** [P9d] A set-like Kern's core (`fillsCore`): its set row, [P9e, FID-4a] first on T1 on top of the cap. */
  coreSets: string[];
  /** [P9e, Must 2a] Units named after a member of a list (`memberUnitsOf`) → that list's set id. */
  memberUnits: Record<string, string>;
  /** Askable sets whose row found no place: their rowless members drop with them, their claim
   *  members keep their own places. */
  droppedSets: string[];
  /** Members of the placed sets without a row of their own: studied through the set row. */
  noRow: string[];
  /** The slots each tier's cap spent (the core rows on top apart): a fact 1, a set row
   *  `facts.setRowSlots` (on T3 one). */
  slots: Record<Tier, number>;
}
/** [P9f, Should 1] What the refill after verification writes (`concept-settle.ts › refillTiers`). */
export interface Refill {
  /** Library facts risen into a freed T1 or T2 slot (a set row's riders with it); nothing else. */
  updates: SettleUpdate[];
  /** Set rows risen from T3 with them. */
  setTiers: Record<string, Tier>;
  /** The slots of T1 and T2 still empty after the refill. */
  left: { T1: number; T2: number };
}
