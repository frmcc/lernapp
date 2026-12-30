/**
 * The knowledge model of the Konzept-Lernen team engine, pure (docs/concepts-knowledge.md,
 * „Quellenbindung (Code-Prüfungen)“, book §5.2.3–§5.2.5), shared by the knowledge reducers: the
 * upload's pages and fact caps, small readers of model fields ([P9e] a FACT's SYSTEM and DIRECTION:
 * `concept-fact-content.ts`), the Reader and builder replies as parsed and what the builder reduce
 * makes of a builder's, the builder chunks after K1, the slide coverage that decides the gap builds.
 * Beside it, one file each (size cap): the Reader join `concept-reader-join.ts`, the builder reduce
 * `concept-build-reduce.ts`, the tier settle `concept-settle.ts` [P9b], the verifies
 * `concept-verify.ts`. Code checks first, the model's verdict second: a same-model verifier is no
 * proof. Pure: no I/O; the stores (`concept-knowledge-store.ts`) write what it decides.
 */
import { familyOf, type AnchorLevel, type BuilderFamily, type CardKind, type FactDraft, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS, knowledgeTiers, type KnowledgeTiers } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY, buildKey, gapKey } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import type { AcceptForm } from "@/lib/concepts/concept-item-types";
import type { NameLexicon, PageText } from "@/lib/concepts/concept-anchor";
import { normalizeDe, trigramSimilarity } from "@/lib/concepts/concept-normalize";
import { builderRoomOf, gapRoomOf, isCapNote, type BuilderRoom } from "@/lib/concepts/concept-settle";
import { keepsSkippedTranscript, transcriptWordsOf } from "@/lib/concepts/concept-transcribe";
import { restatedPages, type Coverage, type CoverageFact, type CoverageUnit } from "@/lib/concepts/concept-settle-coverage";
import { LOOSE_MIN_WORDS, unassignedPages, type UnitSpan } from "@/lib/concepts/concept-silent-content";
import { gapLinesOf, gapPlanOf, openLinesIn, type GapPage, type PageOpenLines } from "@/lib/concepts/concept-open-lines";

// SECTIONS (grep "^// §"):
//   §1 Pages, caps and small readers · §2 Replies, and what code makes of a builder's · §3 Builder tasks
//   §4 Coverage and gap builds

// §1 Pages, caps and small readers

/** Reader parts join topics whose titles reach this word-trigram similarity (or are equal). */
export const TOPIC_MERGE_TRIGRAM = 0.6;
/** A builder call: ≤ 5 units, ≤ 8 distinct pages, ≤ facts.perBuilderCall expected facts. */
export const BUILD_UNITS_PER_CALL = 5;
export const BUILD_PAGES_PER_CALL = 8;
/** Expected facts a unit yields, for chunking only [J]: Kern, a study, any other unit. */
export const EXPECTED_FACTS = { kern: 6, study: 4, unit: 3 } as const;
/** A content page has at least this many words (and is no trusted SKIP). */
export const CONTENT_MIN_WORDS = 40;
/** Gap builds: ≤ 8 pages each, ≤ 2 calls, once per upload. */
export const GAP_PAGES_PER_CALL = 8;
export const GAP_CALLS_MAX = 2;

/** A page of the upload as the checks read it (ConceptSourcePage); [P9b] body flags when stored, [P9h5] the large-figure flag
 *  (planned for the transcriber, no picture body: `concept-page-model.ts › SourcePageDraft`). */
export interface KnowledgePage extends PageText { title: string; words: number; bodySparse?: boolean; pictureBody?: boolean; largeFigure?: boolean }
/** A page reference inside an upload. */
export interface PageRef { sourceId: string; page: number }

/** The fact caps of one upload (`factCapsOf`): T1 counts non-core facts only (P3c); ≤ `t3PerPage` T3 a page [P9b]. */
export interface FactCaps {
  t1: number; t2: number; t3: number; t3PerPage: number; perKernUnit: number; perUnit: number; setMembersMax: number; perBuilderCall: number; figure: number;
}
/** The upload's picture-body pages ([P9e] its content pages no longer scale T3). */
export interface UploadPageCounts { pictureBodyPages?: number | null }
/** The caps for an upload whose non-core T1 cap is `t1Cap` (`concept-policy.ts › t1CapOf`); [P9e, FID-7]
 *  T3 unbounded (`t3PerPageMax` a page); the figure allowance + figureFactsPerPictureBodyPage a picture-body page. */
export function factCapsOf(t1Cap: number, f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts, pages: UploadPageCounts = {}): FactCaps {
  const count = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
  return {
    t1: Math.max(0, Math.floor(t1Cap)), t2: f.t2PerLecture, t3: Number.POSITIVE_INFINITY,
    t3PerPage: f.t3PerPageMax, perKernUnit: f.perKernUnit, perUnit: f.perUnit, setMembersMax: f.setMembersMax, perBuilderCall: f.perBuilderCall,
    figure: f.figureFactsPerLecture + f.figureFactsPerPictureBodyPage * count(pages.pictureBodyPages),
  };
}

/** `n` free handles "<prefix><k>" after the highest taken one (K…, F…, S…, P…). */
export function nextHandles(taken: Iterable<string>, prefix: string, n: number): string[] {
  let max = 0;
  for (const h of taken) {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(h);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return Array.from({ length: Math.max(0, n) }, (_, i) => `${prefix}${max + i + 1}`);
}

/** A yes in a model field („ja“, „yes“, „true“, „1“). */
export const isYes = (raw: string | null | undefined): boolean => /^\s*(ja|yes|j|y|true|1)\b/i.test(raw ?? "");
/** A field's text, whitespace collapsed; „-“ and „—“ read as empty. */
export const fieldText = (raw: string | null | undefined): string => { const v = (raw ?? "").replace(/\s+/g, " ").trim(); return v === "-" || v === "—" ? "" : v; };
/** Every integer in a field („S. 3–5“ → [3, 5]). */
export const intsIn = (raw: string | null | undefined): number[] => [...(raw ?? "").matchAll(/\d+/g)].map((m) => Number(m[0]));
/** A call-local key as code compares it (trimmed, upper case). */
export const upperKey = (raw: string | null | undefined): string => (raw ?? "").trim().toUpperCase();

/** A tier word ("T1", "1", "t2 (normal)"); null when there is none. */
export function tierOf(raw: string | null | undefined): Tier | null {
  const m = /\bT?\s*([123])\b/i.exec(raw ?? "");
  return m ? (`T${m[1]}` as Tier) : null;
}

/** The KIND words models write (German, English, near forms), matched on the first word. */
const KIND_WORDS: [RegExp, CardKind][] = [
  [/^(studie|study|befund|finding|experiment|fallstudie|case)/, "Study"],
  [/^(theorie|theory|modell|model|position|argument|ansatz)/, "Theory"],
  [/^(konstrukt|construct|phaenomen|phenomenon)/, "Construct"],
  [/^(methode|method|design|forschungsdesign)/, "Method"],
  [/^(verfahren|procedure|rechenverfahren|rechnung|calculation)/, "Procedure"],
  [/^(stoerungsbild|klinisch|clinical|stoerung|disorder)/, "Clinical"],
  [/^(struktur|structure|anatomie|anatomy|pathway)/, "Structure"],
  [/^(begriff|definition|term)/, "Definition"],
];
/** The KIND of a unit, tolerant of German and English words; unknown → Definition (known false). */
export function kindOf(raw: string | null | undefined): { kind: CardKind; known: boolean } {
  const word = (raw ?? "").trim().toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .split(/[\s/,|;()]+/)[0] ?? "";
  for (const [re, kind] of KIND_WORDS) if (re.test(word)) return { kind, known: true };
  return { kind: "Definition", known: false };
}

/** Page lookups over the upload. */
export function pageIndex(pages: readonly KnowledgePage[]) {
  const byKey = new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, p]));
  const counts = new Map<string, number>();
  for (const p of pages) counts.set(p.sourceId, Math.max(counts.get(p.sourceId) ?? 0, p.page));
  return {
    get: (sourceId: string, page: number) => byKey.get(`${sourceId}|${page}`),
    count: (sourceId: string) => counts.get(sourceId) ?? 0,
    sources: [...counts.keys()],
  };
}
export type PageIndex = ReturnType<typeof pageIndex>;

/** Two topic titles are one topic: equal, or word trigrams ≥ TOPIC_MERGE_TRIGRAM. */
export const topicsMatch = (a: string, b: string): boolean =>
  normalizeDe(a) === normalizeDe(b) || trigramSimilarity(a, b) >= TOPIC_MERGE_TRIGRAM;

/** One key per page of the upload. */
export const pageKey = (p: PageRef) => `${p.sourceId}|${p.page}`;
/** Pages distinct and in order (source, then page). */
export function sortPages(pages: Iterable<PageRef>): PageRef[] {
  const seen = new Map<string, PageRef>();
  for (const p of pages) seen.set(pageKey(p), p);
  return [...seen.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId) || a.page - b.page);
}

// §2 Replies, and what code makes of a builder's

/** The Reader's MAP block as parsed (fields as written; the join interprets them). */
export interface ReaderMapReply { materialLanguage: string; discipline: string; subfield: string; moduleFit: string; argument: string; notation: string; skip: string }
export interface ReaderTopicReply { key: string; title: string; summary: string }
export interface ReaderUnitReply {
  key: string; topic: string; name: string; kind: string; kern: string; tricky: string; tier: string; precision: string; setLike: string;
  pages: string; anchor: string; emphasis: string; dependsOn: string[]; confusableWith: string[]; existing: string;
  /** The lecturer goals it serves (LECTURER_GOALS keys, `concept-goals.ts`); absent in a reply without GOALS. */ goals?: string[];
}
export interface ReaderFigureReply { key: string; page: number | null; type: string; shows: string; units: string[]; textInLayer: string }
export interface ReaderHintReply { key: string; page: number | null; quote: string; units: string[] }
/** One Reader reply as `team-knowledge-io.ts › readerIO.parse` returns it (`concept-reader-join.ts ›
 *  reduceReader` joins the parts). */
export interface ReaderReply {
  map: ReaderMapReply | null; topics: ReaderTopicReply[]; units: ReaderUnitReply[]; figures: ReaderFigureReply[]; hints: ReaderHintReply[];
  lastPageRead: number | null;
}
/** A finished reader task: its source and page range, and its reply (null = the part failed). */
export interface ReaderPart { key: string; sourceId: string; pages: [number, number]; reply: ReaderReply | null }

/** One builder reply as `team-knowledge-io.ts › builderIO.parse` returns it (fields as written,
 *  ANCHOR unquoted by the parser or here; PAGE its first integer; list fields as id lists). */
export interface BuilderFactReply {
  key: string; unit: string; facet: string; type: string; tier: string; subject: string; relation: string; value: string; qualifier: string;
  direction: string; system: string; set: string; pos: string; alsoCalled: string; page: number | null; anchor: string;
}
export interface BuilderSetReply { key: string; unit: string; name: string; ordered: string; tier: string; size: string }
/** FACTS_B null = „-“: UNIT_B lies outside the call; code fills B's core facts at unit completion. */
export interface BuilderContrastReply { key: string; unitA: string; unitB: string; factsA: string[]; factsB: string[] | null; feature: string }
export interface BuilderProcReply { key: string; unit: string; variants: string; workedExamplePages: string }
export interface BuilderStatusReply { key: string; facts: string[]; empty: string[]; note: string }
export interface BuilderNewUnitReply { key: string; topic: string; name: string; kind: string; tier: string; pages: string }
export interface BuilderReply {
  facts: BuilderFactReply[]; sets: BuilderSetReply[]; contrasts: BuilderContrastReply[]; procs: BuilderProcReply[];
  statuses: BuilderStatusReply[]; newUnits: BuilderNewUnitReply[];
}

/** A unit of the upload as the builder reducer reads it. `key` = its call-local key when the
 *  call showed it (UNITS or ALL_UNITS), else ""; `inCall` = one of the call's UNITS. */
export interface BuildUnit {
  id: string; key: string; name: string; kind: CardKind; kern: boolean; tier: Tier; emphasis: number;
  lectureId: string; sourceId: string; pageFrom: number; pageTo: number; inCall: boolean;
}
/** A fact of the upload already stored (dedupe, rooms). [P9b] `figureCap`: it counts against the figure
 *  taps (`concept-settle.ts › countsAsFigure`; absent = `figure`); `note` marks held and cap-dropped facts;
 *  `locked`: settled, never displaced by a better copy. */
export interface UploadFact {
  id: string; unitId: string; facet: string; type: FactType; tier: Tier; subject: string; relation: string; value: string; text: string;
  page: number; status: FactStatus; core: boolean; figure: boolean; setMember: boolean; figureCap?: boolean; note?: string | null; locked?: boolean; anchor?: string;
}
export interface BuildContext {
  mode: "units" | "gap" | "repair";
  units: readonly BuildUnit[];
  /** Gap mode: the upload's topic lectures, for NEW_UNIT's TOPIC (key or title). */
  topics?: readonly { key: string; title: string; lectureId: string }[];
  pages: readonly KnowledgePage[];
  names: NameLexicon;
  existing: readonly UploadFact[];
  /** The upload's live sets: each takes one slot of its unit, its members none [P9c]. */
  existingSets?: readonly { unitId: string; ordered: boolean }[];
  caps: FactCaps;
  /** [P9e, Must 6] Gap mode: its gap pages and the facts each keeps (`BuilderRoom.perPage`); none elsewhere. */
  gapRoom?: { pages: readonly PageRef[]; perPage: number };
  /** Repair mode: the REPAIR records' call-local keys → the fact ids they rewrite. */
  repair?: Readonly<Record<string, string>>;
  /** Units that already had their one repair. */
  repairedUnitIds?: ReadonlySet<string>;
}

/** `cap_held`: over a room of its call; the settle ranks it [P9b]. */
export type BuiltStatus = "anchored" | "figure_pending" | "cap_held" | "dropped";
export interface BuiltFact {
  /** The model's F-key (the call's local key). */
  key: string;
  /** The unit it belongs to; a gap fact of a NEW_UNIT carries `newUnitKey` instead. */
  unitId: string | null; newUnitKey: string | null;
  /** Repair mode: the stored fact this record rewrites. */
  replacesId: string | null;
  draft: FactDraft; text: string; sourceId: string; lectureId: string; page: number;
  /** `image`: in a page's transcript (P9b decision b). */
  anchorKind: "text" | "table_row" | "figure" | "image"; match: AnchorLevel; status: BuiltStatus;
  note: string | null; risk: boolean; framed: boolean; core: boolean; accept: AcceptForm[];
}
export interface BuiltSet {
  key: string; unitId: string | null; newUnitKey: string | null; name: string; ordered: boolean; tier: Tier; size: number;
  status: "complete" | "partial" | "dropped"; memberKeys: string[]; page: number | null; anchor: string | null;
}
export interface BuiltContrast {
  key: string; unitA: string; unitB: string; factKeysA: string[]; factKeysB: string[];
  /** Blank when its words are not the cited facts' (or it is too long). */
  feature: string;
  /** B's facts are filled at unit completion; FEATURE is re-checked then (`contrastFeatureOk`). */
  fillB: boolean; note: string | null;
}
export interface BuiltProcedure { key: string; unitId: string; variants: Record<string, { value: string; factKey: string }>; workedExamplePages: number[] }
export interface BuiltNewUnit { key: string; name: string; kind: CardKind; tier: Tier; rank: "B" | "C"; lectureId: string; sourceId: string; pageFrom: number; pageTo: number }
/** A card facet that shows another unit's fact (`shown_by`, `evidence`). */
export interface FactReference { unitId: string; facet: string; factId: string | null; factKey: string | null }
export interface BuildReduction {
  facts: BuiltFact[]; sets: BuiltSet[]; contrasts: BuiltContrast[]; procedures: BuiltProcedure[]; newUnits: BuiltNewUnit[];
  empty: { unitId: string; facets: string[]; note: string }[];
  references: FactReference[];
  /** Stored copies a better copy of this reply replaces (order-free dedupe, P9b): each becomes a
   *  duplicate of `byKey` with `note`, on `facet` when its card shows the kept copy. */
  displaced: { factId: string; byKey: string; note: string; facet: string | null }[];
  /** Call-local keys of units with neither a FACT nor an EMPTY facet: one targeted `:r1`. */
  retryUnitKeys: string[];
  /** Kern units whose core fact failed a code check: one repair each (never a second). */
  repairUnits: { unitId: string; factKeys: string[] }[];
  /** Records that cannot be stored (unknown unit). */
  rejected: { key: string; reason: string }[];
  warnings: string[];
}

// §3 Builder tasks

/** A unit as the builder planner reads it (a Concept row after K1); [P9h5 review, FID-3] a twin's far ranges too (K1's `alsoPages`). */
export interface PlanUnit { id: string; kind: CardKind; precision: boolean; kern: boolean; tier: Tier; sourceId: string; pageFrom: number; pageTo: number; alsoPages?: readonly { from: number; to: number }[] }
/** A REPAIR record: a stored fact and its code note; [P9h5, SYS10-6 (a)] or, `factId` "", a core `facet` the unit lacks
 *  (`concept-kern-repair.ts › kernRepairPlan`). */
export interface RepairRecord { factId: string; note: string; facet?: string }
/** A builder task's input (refs only); `room` fills {FACT_CAP_CALL}, {FACTS_PER_KERN}, {FACTS_PER_UNIT} [P9b], {FACTS_PER_GAP_PAGE} [P9e];
 *  [P9h6] `gapLines`: an open-line gap call's lines only (`planGapTasks`). */
export type BuilderTaskInput = {
  family: BuilderFamily; unitIds: string[]; pages: PageRef[]; mode: "units" | "gap" | "repair";
  repair?: RepairRecord[]; gapPages?: PageRef[]; chunkOrder: number; room?: BuilderRoom; gapLines?: PageOpenLines[];
};

const FAMILY_ORDER: readonly BuilderFamily[] = ["study", "theory", "precision", "procedure", "construct"];
export const unitPages = (u: PlanUnit): PageRef[] => [{ from: u.pageFrom, to: u.pageTo }, ...(u.alsoPages ?? [])]
  .flatMap((r) => Array.from({ length: Math.max(1, r.to - r.from + 1) }, (_, i) => ({ sourceId: u.sourceId, page: r.from + i })));
/** Expected facts of a unit, for chunking only. */
export function expectedFactsOf(u: Pick<PlanUnit, "kern" | "kind">, f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts): number {
  if (u.kern) return Math.min(f.perKernUnit, EXPECTED_FACTS.kern);
  return Math.min(f.perUnit, u.kind === "Study" ? EXPECTED_FACTS.study : EXPECTED_FACTS.unit);
}

/**
 * The builder tasks of an upload after K1: per family (familyOf), Kern units first, then by
 * page; a call takes ≤ 5 units, ≤ 8 distinct pages and ≤ facts.perBuilderCall expected facts
 * (a unit spanning more than 8 pages goes alone). Keys `build:<family>:<i>`, group build; the
 * first chunk of a family runs in class 1 (the first facts), the rest in class 2; chunks with a
 * Kern unit rank first. Each call carries its room (`builderRoomOf`); the construct family runs
 * on `tiers.construct` (pro since P9b), the rest on the role's pro.
 */
export function planBuilderTasks(
  units: readonly PlanUnit[], f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts, stored: ReadonlyMap<string, number> = new Map(), tiers: KnowledgeTiers = knowledgeTiers(),
): NewTask<BuilderTaskInput>[] {
  const chunks: { family: BuilderFamily; units: PlanUnit[]; order: number }[] = [];
  for (const family of FAMILY_ORDER) {
    const mine = units.filter((u) => familyOf(u.kind, u.precision) === family)
      .map((u, i) => ({ u, i }))
      .sort((a, b) => Number(b.u.kern) - Number(a.u.kern) || a.u.sourceId.localeCompare(b.u.sourceId) || a.u.pageFrom - b.u.pageFrom || a.i - b.i)
      .map((x) => x.u);
    let current: PlanUnit[] = [];
    const flush = () => { if (current.length) chunks.push({ family, units: current, order: chunks.filter((c) => c.family === family).length }); current = []; };
    for (const u of mine) {
      const pages = new Set([...current.flatMap(unitPages), ...unitPages(u)].map(pageKey));
      const facts = [...current, u].reduce((s, x) => s + expectedFactsOf(x, f), 0);
      if (current.length && (current.length >= BUILD_UNITS_PER_CALL || pages.size > BUILD_PAGES_PER_CALL || facts > f.perBuilderCall)) flush();
      current.push(u);
      if (unitPages(u).length > BUILD_PAGES_PER_CALL) flush();
    }
    flush();
  }
  const ranked = chunks.map((c, i) => ({ c, i })).sort((a, b) => Number(b.c.units.some((u) => u.kern)) - Number(a.c.units.some((u) => u.kern)) || a.i - b.i);
  return ranked.map(({ c }, rank) => ({
    key: buildKey(c.family, c.order), role: "builder", groupKey: GROUP.build, ...familyTier(c.family, tiers),
    priorityClass: c.order === 0 ? PRIORITY_CLASS.uploadFirst : PRIORITY_CLASS.upload,
    priority: UPLOAD_PRIORITY.builder - Math.min(rank, 9),
    input: {
      family: c.family, unitIds: c.units.map((u) => u.id), pages: sortPages(c.units.flatMap(unitPages)), mode: "units", chunkOrder: c.order,
      room: builderRoomOf(c.units, stored, f),
    },
  }));
}
/** A flash construct builder carries its tier; every pro builder takes the role's. */
export const familyTier = (family: BuilderFamily, tiers: KnowledgeTiers) => (family === "construct" && tiers.construct === "flash" ? { tier: "flash" as const } : {});

/**
 * The gap builds after c1 (`computeCoverage(…).gapCalls`): one pro call per page group, every
 * unit of the upload as ALL_UNITS, the family of the units nearest the pages (construct when
 * none), the room of the upload's emptiest units, [P9e] one per gap page (`concept-settle.ts ›
 * gapRoomOf`). Group gap; the settle verifies its facts (P9b).
 */
export function planGapTasks(calls: readonly (readonly GapPage[])[], units: readonly PlanUnit[], stored: ReadonlyMap<string, number> = new Map()): NewTask<BuilderTaskInput>[] {
  return calls.slice(0, GAP_CALLS_MAX).filter((c) => c.length).map((call, i) => {
    const { refs: pages, lines } = gapLinesOf(call);
    const votes = new Map<BuilderFamily, number>();
    const off = (u: PlanUnit, p: PageRef) => Math.min(Math.abs(u.pageFrom - p.page), Math.abs(u.pageTo - p.page));
    for (const p of pages) {
      const near = units.filter((u) => u.sourceId === p.sourceId).sort((a, b) => off(a, p) - off(b, p))[0];
      if (near) { const fam = familyOf(near.kind, near.precision); votes.set(fam, (votes.get(fam) ?? 0) + 1); }
    }
    const family = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "construct";
    const gap = sortPages(pages);
    return {
      key: gapKey(i), role: "builder", tier: "pro", groupKey: GROUP.gap, priorityClass: PRIORITY_CLASS.upload, priority: UPLOAD_PRIORITY.gapBuild,
      input: { family, unitIds: units.map((u) => u.id), pages: gap, mode: "gap", gapPages: gap, chunkOrder: i, room: gapRoomOf(builderRoomOf(units, stored), gap.length), ...(lines.length ? { gapLines: lines } : {}) },
    };
  });
}

// §4 Coverage and gap builds

/**
 * An upload's slide coverage (book §5.2.5): content pages = no trusted SKIP ([P9e] a kept transcript
 * makes a skipped page content), ≥ 40 words ([P9d] an accepted transcript's counted,
 * `concept-transcribe.ts › transcriptWordsOf`) — [P9e, review P9E-COR-10] a picture page whose transcript
 * says something (`› keepsSkippedTranscript`, the store's threshold) at any count; covered = ≥ 1 teachable fact or one held or
 * cap-dropped (`capCovered`, P9b), or [P9e] a transcript restating a covered page
 * (`concept-settle-coverage.ts › restatedPages`); figure, confirmed-figure and textless pages, facts
 * by status, units by build state; the uncovered: ≤ 2 gap builds of ≤ 8 pages, once. [P9g revert, run 6] A page with
 * a kept fact is covered for the gap plan too, the uncovered pages go in page order (P9g's open-line rank spent the
 * room on half-built pages that wrote repeats and dropped four uncovered pages (p8, p42, p50, p64)). [P9h5] With the units'
 * ranges (`spans`), a read page in no unit and no skip is content from its first word on (`unassignedPages`, `LOOSE_MIN_WORDS`;
 * [P9h5 part B, X6] whatever its word count — run 11's p6 and p10; a textless one only with a transcript). [P9h6, run-13 S3] The
 * open lines of pages with kept facts (`concept-open-lines.ts`) get one call after the uncovered pages'.
 */
export function computeCoverage(
  pages: readonly KnowledgePage[], facts: readonly CoverageFact[], units: readonly CoverageUnit[],
  skips: readonly PageRef[], opts: { gapDone?: boolean; spans?: readonly UnitSpan[]; unread?: readonly PageRef[] } = {},
): Coverage {
  const ref = (p: PageRef): PageRef => ({ sourceId: p.sourceId, page: p.page });
  const skipped = new Set(skips.map(pageKey));
  const taught = new Set(facts.filter((f) => f.teachable).map(pageKey));
  const capped = new Set(facts.filter((f) => f.status === "cap_held" || (f.status === "dropped" && isCapNote(f.note))).map(pageKey));
  const figureTaught = new Set(facts.filter((f) => f.teachable && f.figure).map(pageKey));
  const words = (p: KnowledgePage) => p.words + transcriptWordsOf(p.text);
  const said = (p: KnowledgePage) => !!p.pictureBody && keepsSkippedTranscript(p.text);
  const loose = opts.spans ? unassignedPages(pages, opts.spans, skips, opts.unread) : new Set<string>();
  const enough = (p: KnowledgePage) => words(p) >= CONTENT_MIN_WORDS || (loose.has(pageKey(p)) && words(p) >= LOOSE_MIN_WORDS);
  const content = pages.filter((p) => said(p) || ((!p.textless || words(p) > p.words) && enough(p) && (!skipped.has(pageKey(p)) || words(p) > p.words)));
  const isCovered = (p: PageRef) => taught.has(pageKey(p)) || capped.has(pageKey(p)), restated = restatedPages(pages, isCovered);
  const uncovered = content.filter((p) => !isCovered(p) && !restated.has(pageKey(p))).map(ref);
  const figurePages = pages.filter((p) => p.figureHeavy);
  const tally = <T,>(items: readonly T[], keyOf: (x: T) => string) => items.reduce<Record<string, number>>((o, x) => ((o[keyOf(x)] = (o[keyOf(x)] ?? 0) + 1), o), {});
  const lectureShare: Coverage["lectureShare"] = {};
  const share = (id: string) => (lectureShare[id] ??= { facts: 0, verified: 0, dropped: 0, units: 0, built: 0 });
  for (const f of facts) {
    const s = share(f.lectureId);
    if (f.status === "dropped") s.dropped++; else s.facts++;
    if (f.status === "verified") s.verified++;
  }
  for (const u of units) { const s = share(u.lectureId); s.units++; if (u.buildState === "built") s.built++; }
  const openLines = openLinesIn(pages, facts, content);
  const gapCalls = opts.gapDone ? [] : gapPlanOf(uncovered, openLines, GAP_PAGES_PER_CALL, GAP_CALLS_MAX);
  return {
    contentPages: content.length, coveredPages: content.length - uncovered.length, transcriptPages: content.filter((p) => words(p) > p.words).length,
    capCovered: content.filter((p) => !taught.has(pageKey(p)) && capped.has(pageKey(p))).length, textPages: pages.filter((p) => !p.textless).length,
    figurePages: figurePages.length, figureConfirmed: figurePages.filter((p) => figureTaught.has(pageKey(p))).length,
    textlessPages: pages.filter((p) => p.textless).length,
    factsVerified: facts.filter((f) => f.status === "verified").length, factsDropped: facts.filter((f) => f.status === "dropped").length,
    factsByStatus: tally(facts, (f) => f.status), unitsByState: tally(units, (u) => u.buildState || "pending"),
    lectureShare, uncovered, textless: pages.filter((p) => p.textless).map(ref), gapCalls, openLines,
  };
}

/** A unit's build state at completion: built with a teachable fact, else empty. */
export function unitBuildState(facts: readonly { teachable: boolean }[]): "built" | "empty" {
  return facts.some((f) => f.teachable) ? "built" : "empty";
}

/** The units a knowledge task's input names: a unit is complete when no open build, verify or
 *  repair task names it. */
export function unitsNamedBy(input: { unitIds?: unknown }): string[] {
  return Array.isArray(input.unitIds) ? input.unitIds.map(String) : [];
}
