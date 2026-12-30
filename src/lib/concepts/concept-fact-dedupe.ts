/**
 * Dedupe of a builder reply's facts against each other and the upload's stored facts, order-free
 * (P9b, the Hämatologie run of 2026-09-28: which copy of a near-duplicate survived depended on
 * which builder finished first). Two facts repeat each other when their slots are equal, their
 * texts reach `FACT_DEDUPE_TRIGRAM`, one reverses the other (A = B / B = A), [P9e] in a unit only their
 * RELATION differs on one anchor (`relationOnly`), or [P9d, live-run Must 3]
 * both rest on one section-overview line (`concept-fact-content.ts › outlineLineOf`: the deck repeats
 * „Erkrankungen der Erythrozyten: Anämien (Blutarmut)“ on five pages, and three units kept it) or read
 * one anchor from both ends (the same page and anchor, the same content words: „Antigene sind
 * Glykosphingolipide = Agglutinogene“ kept once as a claim and once as „Agglutinogene = …“); held and
 * cap-dropped facts count (a gap build that reads their page again adds nothing, Must 1c) — not a
 * member its set's SET_MEMBERS_MAX dropped (`cap_set`: never placed, a plain copy may stay). Across
 * units the facet's owner keeps the fact (a study's design or result, a theory's evidence) and
 * the other card references it, [P9h5, X4 (a)] then the higher unit (`unitRank`: a Kern, then its Reader
 * tier); otherwise — in the unit too — the copy `preferCopy` ranks first stays. A stored copy that loses is
 * `displaced` (a duplicate of the new copy) while it is still a builder's before the settle; a settled or a
 * dropped copy always stays, and so does a set member against a copy in its own unit: the new copy yields.
 *
 * [P9h5, X4 (a)] Across units a stored set member is no longer fixed. Run 11 (Psychosomatik, 2026-10-04): build:precision:0
 * stored p8's I–IV set under reader:0's T2 twin „Störungsspektrum der Psychosomatik“ at 09:26:10; the Kern „Anteil somatischer
 * und psychischer Faktoren“ (reader:1, the deck's agenda spine) got its p32 copies from build:theory:0 at 09:27:05, and all four
 * died `duplicate_of` the stored members — the Kern ended with 0 kept facts and E13 (MAJOR) on T3 only; in the other order the
 * twin's copies would have died. Each covered member is decided on its own, so a stored set every member of which a better copy
 * covers moves whole (`displaced`, its members duplicates of the new ones) and a partly covered one loses only those members (left
 * with fewer than 2 live members it is no askable set, `team-knowledge-settle.ts › settleSetsOf`; its member ranks as a plain
 * fact): the same live facts and askable sets in every builder order (run 11 replayed in its own, the reverse and a shuffled
 * builder order: one outcome, the Kern's set kept; before, two). Runs 5 and 7–10 (Hämatologie, Statistik I) move no fact by it.
 *
 * Pure: `concept-build-reduce.ts › reduceBuild` calls it; the builder reducer writes the
 * displaced rows (`src/lib/team/team-knowledge-settle.ts › displaceCopies`).
 */
import type { CardKind, FactDraft, FactStatus, FactType, Tier } from "@/lib/concepts/concept-facts";
import { hasNegation, normalizeDe, trigramSimilarity } from "@/lib/concepts/concept-normalize";
import { wordSet } from "@/lib/concepts/concept-graph";
import { outlineLineOf, outlineNamesOf, reversedPair } from "@/lib/concepts/concept-fact-content";
import { builderTierOf, isCapNote } from "@/lib/concepts/concept-settle";
import { factKindRank, tierRank } from "@/lib/concepts/concept-settle-rank";
import type { BuildReduction, FactReference, KnowledgePage, UploadFact } from "@/lib/concepts/concept-knowledge";

/** A copy of a near-duplicate as dedupe weighs it (`preferCopy`): a stored fact or a built one. */
export interface DupCopy {
  core: boolean; figure: boolean; setMember: boolean; tier: Tier; note?: string | null; type: FactType; text: string;
  subject: string; relation: string; value: string; page: number; anchor?: string;
  /** A built copy's `slot_word_missing` (its note is not passed); a stored copy's is read off its note. */
  wordless?: boolean;
}
/**
 * Which of two copies of a near-duplicate dedupe keeps (P9b, order-free; [P9e] moved here from the settle along its size cap) — negative: `a`. A set
 * member (its set needs it), a Kern core fact, a text anchor over the figure path, [2026-11-06] the copy whose
 * anchor holds every slot word (a `slot_word_missing` copy is the verifier's — the Median twin of a Mittelwert line), the higher
 * builder tier, the higher `factKindRank` (a rule ranks 3, P9c), the copy whose text reads as its
 * anchor prints it (of A = B and B = A the slide's order), the earlier page, then the text and the
 * slots: never the status (held or anchored) nor which builder finished first, so the same facts in
 * any builder order keep the same copies (`concept-build-reduce.ts › reduceBuild`).
 */
export function preferCopy(a: DupCopy, b: DupCopy): number {
  const slots = (x: DupCopy) => normalizeDe(`${x.subject}|${x.relation}|${x.value}`);
  const verbatim = (x: DupCopy) => Number(!!x.anchor && normalizeDe(x.anchor).includes(normalizeDe(x.text)));
  const wordless = (x: DupCopy) => Number(x.wordless ?? (x.note ?? "").split(",").includes("slot_word_missing"));
  return Number(b.setMember) - Number(a.setMember) || Number(b.core) - Number(a.core) || Number(a.figure) - Number(b.figure)
    || wordless(a) - wordless(b) || tierRank(builderTierOf(a.tier, a.note)) - tierRank(builderTierOf(b.tier, b.note)) || factKindRank(b) - factKindRank(a) || verbatim(b) - verbatim(a) || a.page - b.page
    || normalizeDe(a.text).localeCompare(normalizeDe(b.text)) || slots(a).localeCompare(slots(b));
}

/** Two facts repeat each other at this text similarity. */
export const FACT_DEDUPE_TRIGRAM = 0.8;

/** A fact as the slot comparisons read it (`dedupeFacts`): its text, slots and, when known, source, page and anchor. */
type Reading = { text: string; subject: string; relation: string; value: string; page?: number; anchor?: string | null; sourceId?: string | null };
/** Words only (normalised; brackets and signs out). */
const wordsKey = (s: string | null | undefined): string => normalizeDe(s ?? "").split(/[^a-z0-9]+/).filter(Boolean).join(" ");
/**
 * [P9e, Must 6] Two facts of one unit that differ only in RELATION: the same source, page and anchor (its words),
 * the same SUBJECT (an alias in brackets aside) and either the same words after SUBJECT or the same VALUE under
 * RELATIONs one of which holds no content word the other lacks, negated alike — „Median Eigenschaft: robust“ beside
 * „Median: robust“; the third live run's gap call kept „Lebensdauer: 120 Tage“ and „: 120 Tage“ on one anchor
 * (Must 6). Two predicates on one anchor („setzt voraus“, „ist robust gegen Verletzungen der“) stay two (review
 * P9E-COR-8); `dedupeFacts` asks it in a unit only.
 */
export function relationOnly(a: Reading, b: Reading): boolean {
  const subject = (s: string) => wordsKey(s.replace(/\([^)]*\)/g, " "));
  if (a.page === undefined || a.page !== b.page || (!!a.sourceId && !!b.sourceId && a.sourceId !== b.sourceId) || !wordsKey(a.anchor)
    || wordsKey(a.anchor) !== wordsKey(b.anchor) || subject(a.subject) !== subject(b.subject)) return false;
  if (wordsKey(`${a.relation} ${a.value}`) === wordsKey(`${b.relation} ${b.value}`)) return true;
  const [ra, rb] = [wordSet(a.relation), wordSet(b.relation)];
  const within = (x: Set<string>, y: Set<string>) => [...x].every((w) => y.has(w));
  return wordsKey(a.value) === wordsKey(b.value) && hasNegation(normalizeDe(a.relation)) === hasNegation(normalizeDe(b.relation)) && (within(ra, rb) || within(rb, ra));
}
/** The KIND that owns a facet when two units state the same fact (the other card references it). */
const FACET_OWNER: Readonly<Record<string, CardKind>> = { authors: "Study", design: "Study", result: "Study", evidence: "Theory" };
/** Where a non-owner card shows the owner's fact. */
const REFERENCE_FACET: Partial<Record<CardKind, string>> = { Construct: "shown_by", Theory: "evidence" };
/** Stored statuses a better copy may displace (a builder's, before the settle). */
export const DISPLACEABLE: readonly FactStatus[] = ["anchored", "figure_pending", "cap_held"];
/** A unit as dedupe ranks it across units (`unitRank`): its KIND, [P9h5, X4 (a)] whether it is a Kern and its tier (the
 *  Reader's; a gap build's NEW unit its NEW_UNIT tier) — `BuildUnit` and the reduce's unit reference carry both. */
export interface DedupeUnit { kind: CardKind; kern?: boolean; tier?: Tier }
/**
 * [P9h5, X4 (a)] A unit's rank when two units hold one fact, after the facet's owner and before `preferCopy`: a Kern 0, else
 * its tier (T1 1, T2 2, T3 3), a unit without one last (4) — so a Kern keeps its list against a Reader-T2 twin's stored
 * copy (run 11's „Anteil somatischer und psychischer Faktoren“ against „Störungsspektrum der Psychosomatik“), whichever
 * builder finished first.
 */
export const unitRank = (u: Omit<DedupeUnit, "kind"> | undefined): number => (u?.kern ? 0 : u?.tier ? 1 + tierRank(u.tier) : 4);
const MOVABLE: ReadonlySet<string> = new Set(DISPLACEABLE);
const stored = (s: FactStatus) => s !== "dropped" && s !== "duplicate" && s !== "retired";
/** A set member dropped over its set's SET_MEMBERS_MAX: no rival (its fact never found a place). */
const CAP_SET_RE = /(?:^|,)cap_set(?:,|$)/;

/** A built fact as dedupe reads it (the builder reduce's working fact); `drop` marks one. `sourceId`
 *  finds its page for the overview-line check [P9d]. */
export interface DedupeFact {
  key: string; order: number; unitId: string | null; newUnitKey: string | null; replacesId: string | null; unitRef: DedupeUnit;
  draft: FactDraft; text: string; page: number; core: boolean; anchorKind: string; status: string; note: string | null; sourceId?: string;
}
export interface Dedupe {
  references: FactReference[]; displaced: BuildReduction["displaced"];
  /** The stored facts displaced (they take no room any more). */
  gone: ReadonlySet<string>;
}
/** A copy of a near-duplicate while dedupe weighs it: built in this reply, or stored; [P9h5] `rank`: its unit's (`unitRank`). */
interface Copy<F> { fact?: F; stored?: UploadFact; unitId: string; kind: CardKind; rank: number; facet: string; copy: DupCopy }

/**
 * Dedupe `facts` (reply order; their `text` rendered) against each other and `existing`: each
 * live fact meets its rivals — first in its unit, then across units — and the best of all of them
 * stays (a stored copy that may not move first — locked, no builder's status any more, or [P9h5, X4 (a)] a set member in
 * its own unit —, then the facet's owner, [P9h5] the unit's rank (`unitRank`; one unit, one rank), `preferCopy`, the unit
 * id; a full tie keeps the rival; [P9d] a copy that only classifies on an overview line after one that
 * states its content). The losers: a built one through `drop` („duplicate“ in the unit,
 * „duplicate_of:<key or id>“ across units, with a reference for its card), a stored one
 * `displaced`. A built fact that kept others and loses later hands them to its winner.
 * [P9d] With the upload's `pages`, a fact on a section-overview line repeats every fact on that line —
 * built or stored, on any page that repeats it, or anchored on that very line (a stored fact's page is
 * found through its unit's `sourceId`) — that classifies the same of its names (`outlineNamesOf`; review
 * P9D-COR-7: „Median – Lagemaße“ and „Modus – Lagemaße“ on „Lagemaße: Median, Modus“ stay apart, and two
 * members of one reply's set never repeat each other this way); with or without the pages, two facts with
 * one anchor on one page and the same content words (`oneReading`) repeat each other — two readings saying
 * different things stay apart.
 */
export function dedupeFacts<F extends DedupeFact>(
  facts: readonly F[], existing: readonly UploadFact[], units: readonly (DedupeUnit & { id: string; sourceId?: string })[], drop: (f: F, note: string) => void,
  pages?: readonly KnowledgePage[],
): Dedupe {
  const references: FactReference[] = [];
  const displaced: BuildReduction["displaced"] = [];
  const gone = new Set<string>();
  const live = (f: F) => f.status !== "dropped";
  const unitIdOf = (f: F) => f.unitId ?? `new:${f.newUnitKey}`;
  const tupleKey = (f: { subject: string; relation: string; value: string }) => `${normalizeDe(f.subject)}|${normalizeDe(f.relation)}|${normalizeDe(f.value)}`;
  const same = (a: Reading, b: Reading, sameUnit: boolean) =>
    tupleKey(a) === tupleKey(b) || trigramSimilarity(a.text, b.text) >= FACT_DEDUPE_TRIGRAM || reversedPair(a, b) || (sameUnit && relationOnly(a, b));
  // One overview line, one fact [P9d]: the line a fact rests on (null off an overview, for a figure or without
  // pages) — a stored fact's page found through its unit's source — so a copy weighs the same built or stored.
  const pageAt = new Map((pages ?? []).map((p) => [`${p.sourceId}|${p.page}`, p]));
  const sources = new Set((pages ?? []).map((p) => p.sourceId));
  const sourceOfUnit = new Map(units.map((u) => [u.id, u.sourceId ?? (sources.size === 1 ? [...sources][0] : undefined)]));
  // Per fact its overview line and the line's names it classifies (`outlineNamesOf`).
  const lines = new Map<object, { line: string | null; names: string }>();
  const lineAt = (key: object, f: { subject: string; value: string; anchor?: string | null; type: string; facet: string }, sourceId: string | undefined, pageNo: number, figure: boolean) => {
    if (!lines.has(key)) {
      const page = sourceId && !figure && f.anchor ? pageAt.get(`${sourceId}|${pageNo}`) : undefined;
      const read = { ...f, anchor: f.anchor ?? "" };
      lines.set(key, page ? { line: outlineLineOf(read, page), names: outlineNamesOf(read, page) } : { line: null, names: "" });
    }
    return lines.get(key)!;
  };
  const lineOf = (f: F) => lineAt(f, f.draft, f.sourceId, f.page, f.anchorKind === "figure").line;
  const storedLineOf = (e: UploadFact) => lineAt(e, e, sourceOfUnit.get(e.unitId), e.page, e.figure).line;
  const namesOf = (x: F | UploadFact) => ("draft" in x ? lineAt(x, x.draft, x.sourceId, x.page, x.anchorKind === "figure") : lineAt(x, x, sourceOfUnit.get(x.unitId), x.page, x.figure)).names;
  const anchorKey = (a: string | null | undefined) => normalizeDe(a ?? "");
  const onLine = (line: string | null, anchor: string | null | undefined, own: string) => !!line && !!anchorKey(anchor) && (anchorKey(anchor) === line || anchorKey(anchor) === own);
  const twin = (la: string | null, anchorA: string | null | undefined, lb: string | null, anchorB: string | null | undefined) =>
    (!!la && la === lb) || onLine(la, anchorB, anchorKey(anchorA)) || onLine(lb, anchorA, anchorKey(anchorB));
  const lineTwin = (a: F | UploadFact, b: F | UploadFact, la: string | null, anchorA: string | null | undefined, lb: string | null, anchorB: string | null | undefined) =>
    twin(la, anchorA, lb, anchorB) && namesOf(a) === namesOf(b);
  // One anchor read from both ends [P9d]: the same page (of one source) and anchor, the same content words.
  const wordsOf = (x: { subject: string; relation: string; value: string }) =>
    [...new Set(normalizeDe(`${x.subject} ${x.relation} ${x.value}`).split(/[^a-z0-9]+/).filter(Boolean))].sort().join(" ");
  const oneReading = (a: FactDraft, sa: string | undefined, b: { page: number; anchor?: string | null; subject: string; relation: string; value: string }, sb: string | undefined) =>
    a.page === b.page && (!sa || !sb || sa === sb) && !!anchorKey(a.anchor) && anchorKey(a.anchor) === anchorKey(b.anchor) && wordsOf(a) === wordsOf(b);
  const storedTwin = (e: UploadFact, f: F) =>
    lineTwin(f, e, lineOf(f), f.draft.anchor, storedLineOf(e), e.anchor) || oneReading(f.draft, f.sourceId, e, sourceOfUnit.get(e.unitId));
  const oneSet = (g: F, f: F) => !!f.draft.setKey && f.draft.setKey === g.draft.setKey && unitIdOf(f) === unitIdOf(g);
  const builtTwin = (g: F, f: F) =>
    (!oneSet(g, f) && lineTwin(f, g, lineOf(f), f.draft.anchor, lineOf(g), g.draft.anchor)) || oneReading(f.draft, f.sourceId, g.draft, g.sourceId);
  const existingLive = existing.filter((e) => stored(e.status) || (e.status === "dropped" && isCapNote(e.note) && !CAP_SET_RE.test(e.note ?? "")));
  const unitOf = new Map(units.map((u) => [u.id, u]));
  const ofFact = (g: F): Copy<F> => ({
    fact: g, unitId: unitIdOf(g), kind: g.unitRef.kind, rank: unitRank(g.unitRef), facet: g.draft.facet,
    copy: { ...g.draft, core: g.core, figure: g.anchorKind === "figure", setMember: !!g.draft.setKey, note: null, text: g.text, page: g.page,
      wordless: (g.note ?? "").split(",").includes("slot_word_missing") },
  });
  const ofStored = (e: UploadFact): Copy<F> => ({ stored: e, unitId: e.unitId, kind: unitOf.get(e.unitId)?.kind ?? "Definition", rank: unitRank(unitOf.get(e.unitId)), facet: e.facet, copy: e });
  // [P9h5, X4 (a)] A stored set member is fixed in its own unit only: across units its better rival displaces it (order-free).
  const fixed = (c: Copy<F>, sameUnit: boolean) => !!c.stored && (!!c.stored.locked || (sameUnit && c.stored.setMember) || !MOVABLE.has(c.stored.status));
  const owns = (c: Copy<F>) => FACET_OWNER[c.facet] === c.kind;
  // [P9d] A copy on an overview line only classifies: a copy that states the line's content keeps it.
  const classifies = (c: Copy<F>) => (c.fact ? lineOf(c.fact) : c.stored ? storedLineOf(c.stored) : null) !== null;
  const first = (a: Copy<F>, b: Copy<F>, sameUnit: boolean) => Number(fixed(b, sameUnit)) - Number(fixed(a, sameUnit)) || Number(classifies(a)) - Number(classifies(b))
    || Number(owns(b)) - Number(owns(a)) || a.rank - b.rank || preferCopy(a.copy, b.copy) || a.unitId.localeCompare(b.unitId);
  const repoint = (from: string, to: string) => {
    for (const g of facts) if (g.note === `duplicate_of:${from}`) g.note = `duplicate_of:${to}`;
    for (const r of references) if (r.factKey === from) r.factKey = to;
    for (const d of displaced) if (d.byKey === from) { d.byKey = to; if (d.note === `duplicate_of:${from}`) d.note = `duplicate_of:${to}`; }
  };
  const lose = (c: Copy<F>, keep: Copy<F>, sameUnit: boolean) => {
    const note = sameUnit ? "duplicate" : `duplicate_of:${keep.fact?.key ?? keep.stored?.id}`;
    const facet = sameUnit ? undefined : REFERENCE_FACET[c.kind];
    if (c.stored) { gone.add(c.stored.id); displaced.push({ factId: c.stored.id, byKey: keep.fact?.key ?? "", note, facet: facet ?? null }); return; }
    const f = c.fact as F;
    drop(f, note);
    if (f.unitId && facet && keep.stored?.status !== "dropped") references.push({ unitId: f.unitId, facet, factId: keep.stored?.id ?? null, factKey: keep.fact?.key ?? null });
    if (keep.fact) repoint(f.key, keep.fact.key);
  };
  for (const f of facts) {
    const mine = { text: f.text, ...f.draft, sourceId: f.sourceId };
    for (const sameUnit of [true, false]) {
      if (!live(f)) break;
      const rivals = [
        ...existingLive.filter((e) => (e.unitId === f.unitId) === sameUnit && e.id !== f.replacesId && !gone.has(e.id)
          && (same({ ...e, sourceId: sourceOfUnit.get(e.unitId) }, mine, sameUnit) || storedTwin(e, f))).map(ofStored),
        ...facts.filter((g) => g.order < f.order && live(g) && (unitIdOf(g) === unitIdOf(f)) === sameUnit
          && (same({ text: g.text, ...g.draft, sourceId: g.sourceId }, mine, sameUnit) || builtTwin(g, f))).map(ofFact),
      ];
      if (!rivals.length) continue;
      const me = ofFact(f), best = rivals.reduce((x, y) => (first(y, x, sameUnit) < 0 ? y : x));
      if (first(best, me, sameUnit) <= 0) lose(me, best, sameUnit);
      else for (const r of rivals) lose(r, me, sameUnit);
    }
  }
  return { references, displaced, gone };
}
