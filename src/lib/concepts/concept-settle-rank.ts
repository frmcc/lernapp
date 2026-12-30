/**
 * The ranking of the upload's one tier settle (`concept-settle.ts › settleTiers`; FID-5, P9c; FID-6,
 * P9d), pure: what kind a fact is (`factKindRank`: a definition or criterion first, a rule with a
 * negation or a condition as high as a mechanism, `isRuleFact`), which facts the Reader-T1 band holds
 * (`bandOf`: a unit's defining fact in FID-3's order and ONE boundary fact, its contrast fact else its
 * best rule), and the order of the settle's candidates — plain facts, a set's claim members among
 * them, and the set rows of askable sets — on a tier (`candidateOrder`; docs/concepts-settle.md,
 * „Stufenabgleich (settle)“): the band, a Reader-T1 unit's first studied row, any unit's first,
 * slide breadth, [P9e] a Reader-T3 unit's after the others', kind, emphasis ([P9f, call 2]; T3: emphasis first),
 * FID-3's order, [P9e] a stated restriction, topic and page spread, then builder tier, unit tier, slots,
 * page, [P9f, Should 3] line, text. [P9f] An acronym expansion is a name (`concept-fact-headings.ts › spellsAcronym`), [P9g, Should 1]
 * so is a bare chart number (`bareNumber`); one set's claim members on a page take their kinds in line order
 * (`lineKinds`). Who studies through whom (member-named units, nested readings)
 * is `concept-settle-members.ts` [P9g]. Never a fact's status nor the builder order, so the same facts in
 * any builder order get the same tiers. The settle keeps the state; this file only reads it.
 */
import { NON_CORE_TYPES, isCoreFactOf, pictureRead, type CardKind, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { hasEntry, normalizeDe } from "@/lib/concepts/concept-normalize";
import { memberRowsOf } from "@/lib/concepts/concept-fact-rows";
import { slotText } from "@/lib/concepts/concept-fact-content";
import { spellsAcronym } from "@/lib/concepts/concept-fact-headings";

// SECTIONS (grep "^// §"):
//   §1 The kind of a fact · §2 The Reader-T1 band · §3 The order of the candidates · §4 The parts of a set

// §1 The kind of a fact

/** A value with a number and a unit, a range or a comparison („< 150.000/µl“, „6 Monate“, „43 bis 49 %“, „IQ < 70“). */
const THRESHOLD_RE = new RegExp([
  String.raw`[<>≤≥]\s*\d`,
  String.raw`\d\s*(?:%|‰|\/)`,
  String.raw`\d\s*(?:bis|to|–|-)\s*\d`,
  String.raw`\d\s*(?:mg|g|kg|µg|μg|ng|ml|dl|l|µl|μl|mmol|mol|mm|cm|mmhg|hz|db|iu|ie|sek|min|h|std|stunden?|tagen?|tage|wochen?|monaten?|monate|jahren?|jahre|ssw|kopien|zellen|punkte|points?|days?|weeks?|months?|years?|hours?)\b`,
  String.raw`\b(?:mindestens|höchstens|mehr als|weniger als|at least|at most|more than|less than)\s+\d`,
].join("|"), "i");
/** Cue words (normalised, `concept-normalize.ts › findEntries` syntax) of a mechanism, a consequence, a therapy. */
const MECHANISM_CUES: readonly string[] = [
  "bind*", "gebunden", "aktivier*", "hemm*", "blockier*", "stimulier*", "vermittel*", "regulier*", "ausschuett*", "freigesetzt|freisetz*",
  "zerstoer*", "greif* ... an|angegriffen", "dring* ... ein|eindring*", "mechanismus|mechanismen",
  "activat*", "inhibit*", "stimulat*", "mediat*", "regulat*", "releas*", "destroy*", "mechanism*",
];
const CONSEQUENCE_CUES: readonly string[] = [
  "folge|folgen|folgeerkrank*", "fuehrt* ... zu|fuehren ... zu|fuehrte* ... zu", "verursach*", "komplikation*", "auswirkung*", "konsequenz*",
  "risiko*", "spaetfolge*", "schaeden|schaedigung*", "tod|todes*", "->",
  "consequen*", "complication*", "lead* to|led to", "result* in", "risk*", "damage*", "death*",
];
const THERAPY_CUES: readonly string[] = [
  "therapie*|therapeut*", "behandl*", "prophylax*", "medikament*|medikation*", "impf*", "transfusion*", "transplant*", "chemotherap*",
  "bestrahl*", "psychotherap*", "intervention*", "verabreich*",
  "treat*", "therap*", "prophyla*", "vaccin*", "medicat*",
];
/** Cue words of a rule's negation or condition (normalised, DE and EN). */
export const RULE_CUES: readonly string[] = [
  "nur", "nicht", "erst", "ausschliesslich", "nie|niemals", "ausser", "sofern", "vorausgesetzt",
  "only", "not", "never", "unless", "except", "provided",
];

type KindInput = { type: FactType | string; text: string };
/** A rule (FID-5): no definition, criterion or classification, no example, step or sequence, and it
 *  states a negation or a condition („Agglutinine werden nur gebildet gegen …“, „nicht durch Kontakt mit …“). */
export const isRuleFact = (f: KindInput): boolean =>
  !NON_CORE_TYPES.has(f.type) && f.type !== "definition" && f.type !== "criterion" && f.type !== "classification" && hasEntry(normalizeDe(f.text), RULE_CUES);

/**
 * The kind rank of a fact (higher first): a definition or criterion 6, a classification 5, a
 * threshold with unit 4, a mechanism — or a rule (`isRuleFact`, P9c) — 3, a consequence 2, a therapy
 * or prophylaxis 1, the rest 0, an example or a process step −1 (the narrative steps come last; an
 * ordered set of them is a set). Dedupe reads it too (`concept-fact-dedupe.ts › preferCopy`).
 */
export function factKindRank(f: KindInput): number {
  if (f.type === "definition" || f.type === "criterion") return 6;
  if (f.type === "classification") return 5;
  if ((f.type === "number" || f.type === "result" || f.type === "property") && THRESHOLD_RE.test(f.text)) return 4;
  const t = normalizeDe(f.text);
  if (f.type === "structure_function" || f.type === "direction" || hasEntry(t, MECHANISM_CUES) || isRuleFact(f)) return 3;
  if (hasEntry(t, CONSEQUENCE_CUES)) return 2;
  if (hasEntry(t, THERAPY_CUES)) return 1;
  return f.type === "example" || f.type === "step" || f.type === "sequence" ? -1 : 0;
}

/** [P9f, call 2] The kind of a name: an acronym expansion that is not its unit's only fact (`spellsAcronym`;
 *  [P9g, Should 1] a bare chart number at most this, `namesOf`). */
export const NAME_RANK = 1;

/**
 * [P9g, Should 1] A bare number: a VALUE that is only a number or a percentage („11“, „7,7“, „ca. 80 %“) — on the
 * chart path a bar or a cell read without what it measures (run 5's Bergmann „11“ held a T1 slot by the range in its
 * SUBJECT; `namesOf`). A threshold with a unit („< 150.000/μl“, „120 Tage“) or a range is none.
 */
export function bareNumber(value: string): boolean {
  return /^(?:ca\.?|etwa|rund|~)?\s*\d+(?:[.,]\d+)*\s*(?:%|‰)?$/i.test(value.trim().replace(/[.;!?]+$/, ""));
}

/** A fact as `namesOf` reads it. */
type NameInput = KindInput & { id: string; unitId: string; slots: { subject: string; value: string; qualifier?: string }; figure?: boolean; picture?: boolean };
/**
 * [P9f, call 2; P9g, Should 1] The names among the settle's facts, each with the kind it ranks at: an acronym
 * expansion without a QUALIFIER (`spellsAcronym`; run 4's „ALL“ carries age and prognosis there — the QUALIFIER
 * carve-out is the settle slot's reading) at `NAME_RANK`, a bare chart number (`bareNumber`; [P9g review] read from a
 * picture, `figure` or `picture` — a text slide's „15 %“ or „2 Agglutinogene“ keeps its kind) at `NAME_RANK` or
 * its own kind when that is lower (a name never rises). Never its unit's only fact he can study now
 * (`studyable`): that keeps its kind. A name is never a unit's defining fact and buys no slide breadth
 * (`candidateOrder`).
 */
export function namesOf<F extends NameInput>(facts: readonly F[], studyable: (f: F) => boolean): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of facts) {
    const acronym = spellsAcronym(f.slots.subject, f.slots.value) && !slotText(f.slots.qualifier ?? "");
    const chart = bareNumber(f.slots.value) && (!!f.figure || !!f.picture);
    if ((!acronym && !chart) || !facts.some((g) => g.id !== f.id && g.unitId === f.unitId && studyable(g))) continue;
    out.set(f.id, acronym ? NAME_RANK : Math.min(NAME_RANK, factKindRank(f)));
  }
  return out;
}

/** A fact as `lineKinds` reads it. */
type LineInput = KindInput & { id: string; setId: string | null; sourceId: string; page: number; line?: number; outline?: boolean };
/**
 * [P9g, Should 1; call 3] The kind each fact ranks by — its own (`factKindRank`), a name's (`names`, `namesOf`) — with
 * the claim members of ONE set on one page in the page's line order: their kinds, highest first, go to their lines in
 * order (a shared line: by its own kind, then text), so the builder's TYPE label never ranks a later line before an
 * earlier one (run 5's p33: IgD's structure_function took IgM's T1 slot), and the set competes with the kinds it has.
 * A claim member: a set's member that rides no set row (`rides`), with a line, no name, no example, step or sequence,
 * no outline fact. A kind per fact, so the order stays one order whatever the builder order.
 */
export function lineKinds<F extends LineInput>(facts: readonly F[], names: ReadonlyMap<string, number>, rides: (f: F) => boolean): Map<string, number> {
  const out = new Map(facts.map((f) => [f.id, names.get(f.id) ?? factKindRank(f)]));
  const groups = new Map<string, F[]>();
  for (const f of facts) {
    if (!f.setId || f.line === undefined || names.has(f.id) || NON_CORE_TYPES.has(f.type) || f.outline || rides(f)) continue;
    const key = `${f.setId}|${pageKeyOf(f)}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  for (const g of groups.values()) {
    const kinds = g.map((f) => out.get(f.id) as number).sort((x, y) => y - x);
    [...g].sort((x, y) => (x.line as number) - (y.line as number) || (out.get(y.id) as number) - (out.get(x.id) as number) || normalizeDe(x.text).localeCompare(normalizeDe(y.text)) || x.id.localeCompare(y.id))
      .forEach((f, i) => out.set(f.id, kinds[i]));
  }
  return out;
}

// §2 The Reader-T1 band

type FacetInput = { type: FactType | string; facet: string };
/** Facets that set a unit apart from its neighbours (a boundary fact of the band). */
const CONTRAST_FACETS: ReadonlySet<string> = new Set(["distinction", "differential"]);
/** A contrast fact: filed under distinction or differential, no example, step or sequence. */
export const isContrastFact = (f: FacetInput): boolean => CONTRAST_FACETS.has(f.facet) && !NON_CORE_TYPES.has(f.type);
/** A defining fact of a unit: a definition or criterion by TYPE or FACET, never an example or a step. */
export const isDefining = (f: FacetInput): boolean =>
  !NON_CORE_TYPES.has(f.type) && (f.type === "definition" || f.type === "criterion" || f.facet === "definition" || f.facet === "criteria");
/** FID-3's order among a unit's defining facts: a TYPE definition, then one filed under definition, then a criterion. */
export const definitionRank = (f: FacetInput): number => (f.type === "definition" ? 2 : f.facet === "definition" ? 1 : 0);

/** A candidate of the settle as the ranking reads it: a plain fact (a set's claim member included),
 *  or the set row of an askable set with the members that have no row of their own. */
export interface RankedCandidate {
  /** The fact's id, or `set:<set id>`. */
  key: string;
  kind: "fact" | "set";
  /** Its unit; its page (a set row: its first member's). */
  unitId: string; sourceId: string; page: number;
  /** `factKindRank` (a set row: its best rowless member that is no example or step, an ordered set
   *  at least 3, a set whose members all have rows −1). */
  rank: number;
  /** Its builder's tier (a set row: its members' best), the highest tier it may take outside the
   *  band and a Reader-T1 unit's first studied row. */
  builder: Tier;
  /** The slots it spends on a studied tier: a fact 1, a set row `facts.setRowSlots`; and the facts
   *  it studies there: a fact itself, a set row its members without a row of their own. */
  slots: number; carries: number;
  /** Normalised text (a set row: the set's name). */
  text: string;
  /** The fact of a plain candidate; null for a set row. */
  fact: FacetInput & { text: string } | null;
  /** Its set (a member's, a set row's own), else null: a member never stands for its unit's definition. */
  setId: string | null;
  /** On the figure path (a set row: every rowless member): it waits for his tap, so it buys no breadth. */
  figure: boolean;
  /** [P9e, call 4] An example or step of a Reader-T1 unit with no other fact he can study now: the
   *  last resort that buys the unit its first row. */
  lastResort?: boolean;
  /** [P9e, call 5] The Reader tier of the unit it stands in when that is not `unitId` — a member-named unit
   *  ranking in its list's unit (`memberUnitsOf`): the Reader-T3 ceiling and order read the fact's own unit. */
  readerTier?: Tier;
  /** [P9f, call 2] An acronym expansion, no QUALIFIER, not its unit's only fact (`spellsAcronym`), or [P9g, Should 1]
   *  a bare chart number (`bareNumber`): a name (`namesOf`), never a unit's defining fact (the band, slide breadth,
   *  FID-3's order) and [P9g] never a page's opener (`candidateOrder` key 5). */
  name?: boolean;
  /** [P9f, Should 3] The line its anchor starts on, on its page (`concept-settle-types.ts › SettleFact.line`;
   *  a set row: its first member's): ties go by the page's line order before text. */
  line?: number;
}
type FactCandidate = RankedCandidate & { fact: NonNullable<RankedCandidate["fact"]> };

const TIERS: readonly Tier[] = ["T1", "T2", "T3"];
/** A tier's index (T1 0 … T3 2). */
export const tierRank = (t: Tier): number => TIERS.indexOf(t);
/** A fact's or candidate's page key. */
export const pageKeyOf = (c: { sourceId: string; page: number }): string => `${c.sourceId}|${c.page}`;
/** [P9f, Should 3] A candidate's line on its page for `candidateOrder`'s ties (one without: after those with);
 *  the band keeps text order (a title line „Anämie (Blutarmut)“ stands above the definition). */
const lineOf = (c: Pick<RankedCandidate, "line">): number => c.line ?? Number.MAX_SAFE_INTEGER;
const byTies = (a: RankedCandidate, b: RankedCandidate) =>
  b.rank - a.rank || tierRank(a.builder) - tierRank(b.builder) || a.sourceId.localeCompare(b.sourceId) || a.page - b.page || a.text.localeCompare(b.text) || a.key.localeCompare(b.key);

/**
 * The band (key 1): for every Reader-T1 unit its best defining fact while no fact already placed on
 * a studied tier defines it (`defined`) — FID-3's order, then kind, builder tier, page, text; never a
 * set member's definition („ALL — akute lymphatische Leukämie“ is a form's, not the unit's) nor [P9f,
 * call 2] a name (`RankedCandidate.name`) — and ONE boundary fact: its contrast fact (`isContrastFact`)
 * first, else its best rule (`isRuleFact`). Plain candidates only; how long a band fact ranks first is
 * `candidateOrder`'s.
 */
export function bandOf(units: readonly { id: string; tier: Tier }[], candidates: readonly RankedCandidate[], defined: (unitId: string) => boolean): Set<string> {
  const band = new Set<string>();
  for (const u of units) {
    if (u.tier !== "T1") continue;
    const mine = candidates.filter((c): c is FactCandidate => c.kind === "fact" && c.unitId === u.id && !!c.fact);
    const top = defined(u.id) ? undefined : mine.filter((c) => isDefining(c.fact) && !c.setId && !c.name).sort((a, b) => definitionRank(b.fact) - definitionRank(a.fact) || byTies(a, b))[0];
    if (top) band.add(top.key);
    const boundary = mine.filter((c) => !band.has(c.key) && (isContrastFact(c.fact) || isRuleFact(c.fact)))
      .sort((a, b) => Number(isContrastFact(b.fact)) - Number(isContrastFact(a.fact)) || byTies(a, b))[0];
    if (boundary) band.add(boundary.key);
  }
  return band;
}

// §3 The order of the candidates

/** What the settle has placed so far, as the order reads it. */
export interface RankState {
  units: ReadonlyMap<string, { tier: Tier; emphasis: number; lectureId: string }>;
  band: ReadonlySet<string>;
  /** The best tier (`tierRank`) each unit holds so far — a Kern's core on top counts as T1: it is a
   *  studied row. */
  best: ReadonlyMap<string, number>;
  /** Pages with a studied (T1/T2) fact in the caps. */
  studiedPages: ReadonlySet<string>;
  /** The claim members a Reader-T1 list's pair still needs, by set (`PAIR`, `pairNeedOf`). */
  pairNeed: ReadonlyMap<string, number>;
  /** What is placed per topic lecture and per page. */
  topicUse: ReadonlyMap<string, number>; pageUse: ReadonlyMap<string, number>;
}

/** Does a candidate buy breadth — a unit's first studied row? Content he can study now: no example,
 *  step or course of them (rank < 0) — [P9e, call 4] unless it is its Reader-T1 unit's last resort —
 *  and nothing waiting for his tap. */
export const buysBreadth = (c: Pick<RankedCandidate, "rank" | "figure" | "lastResort">): boolean => (c.rank >= 0 || !!c.lastResort) && !c.figure;

/**
 * The order of two candidates on `tier` (negative: `a` first):
 * 1. the band — a defining or contrast fact while its slide has no studied fact, a rule always;
 * 2. [P9d] a Reader-T1 unit's first studied row — its defining fact, its set row or its best claim
 *    member, whichever ranks first below (`buysBreadth`) —, before any unit's second (FID-6: a claim
 *    member ranks on its own, so a list never falls to T3 as one block);
 * 3. breadth — any other unit's first row on this tier, before any unit's second;
 * 4. [P9d] a Reader-T1 list's claim member while its pair is short (`RankState.pairNeed`), the first
 *    second rows;
 * 5. slide breadth — a candidate on a page without a studied fact, or [P9d] a unit's first row by its
 *    own defining fact (FID-3: a unit opens with what it is, even on a slide another unit studies —
 *    „Hämatokrit = Volumenanteil …“ beside „Erythrozyten transportieren Sauerstoff“); [P9g, Should 1] never
 *    a name (run 5's AIDS acronym took a T1 slot only because its page had no studied fact);
 * then [P9e, call 5] a Reader-T3 unit's candidate (its own unit's tier: `RankedCandidate.readerTier`)
 * after every Reader-T1/T2 one that reached the same key (it reaches T2 at most: `concept-settle.ts ›
 * settleTiers`);
 * 6. the kind (`RankedCandidate.rank`, [P9g, Should 1; call 3] one set's claim members' in line order: `lineKinds`;
 * [P9f, call 2] on T1 and T2 before the emphasis, which only breaks
 * ties within a kind there; the library's page bound keeps the emphasis first); 7. the unit's emphasis;
 * 8. FID-3's order among a unit's own defining facts (`definitionRank`, never a name; [P9g, Must 2] in a
 * unit of any Reader tier: run 5's Reader-T2 „Thrombozytose“ studied the slide's sign error „< 500.000/μl“
 * by a text tie-break over its definition „krankhafter Überschuss“; [P9g review] only between two candidates
 * of ONE unit — across units it took MCV's T2 slot for B-Symptomatik, a topic already studied),
 * then [P9e] a fact that states a restriction (`RULE_CUES`: „nur … gegen nicht vorhandene“) before one of
 * its kind that does not; 9. the fewest placed on its topic, then on its page;
 * 10. builder tier, unit tier, the more facts a slot studies (a list's row before one of its own
 * claims), page, [P9f, Should 3] the line its anchor starts on (a page prints „IgG, IgM, IgA, IgD, IgE“:
 * IgG first), text, unit, key.
 */
export function candidateOrder(a: RankedCandidate, b: RankedCandidate, tier: Tier, s: RankState): number {
  const unit = (c: RankedCandidate) => s.units.get(c.unitId) as { tier: Tier; emphasis: number; lectureId: string };
  const ua = unit(a), ub = unit(b);
  const inBand = (c: RankedCandidate) => Number(s.band.has(c.key) && !!c.fact && (isRuleFact(c.fact) || !s.studiedPages.has(pageKeyOf(c))));
  const fresh = (c: RankedCandidate) => Number(buysBreadth(c) && (s.best.get(c.unitId) ?? 9) > tierRank(tier));
  const readerFresh = (c: RankedCandidate) => (unit(c).tier === "T1" ? fresh(c) : 0);
  const pair = (c: RankedCandidate) => Number(c.kind === "fact" && !!c.setId && (s.pairNeed.get(c.setId) ?? 0) > 0 && buysBreadth(c) && !fresh(c));
  const defining = (c: RankedCandidate) => !!c.fact && !c.setId && !c.name && isDefining(c.fact);
  const opens = (c: RankedCandidate) => Number(!c.name && (!s.studiedPages.has(pageKeyOf(c)) || (!!fresh(c) && defining(c))));
  const defRank = (c: RankedCandidate) => (defining(c) ? definitionRank(c.fact as FacetInput) : -1);
  const readerT3 = (c: RankedCandidate) => Number((c.readerTier ?? unit(c).tier) === "T3");
  const restricts = (c: RankedCandidate) => Number(!!c.fact && hasEntry(c.text, RULE_CUES));
  return inBand(b) - inBand(a) || readerFresh(b) - readerFresh(a) || fresh(b) - fresh(a) || pair(b) - pair(a) || opens(b) - opens(a)
    || readerT3(a) - readerT3(b) || (tier === "T3" ? ub.emphasis - ua.emphasis || b.rank - a.rank : b.rank - a.rank || ub.emphasis - ua.emphasis)
    || (a.unitId === b.unitId ? defRank(b) - defRank(a) : 0) || restricts(b) - restricts(a)
    || (s.topicUse.get(ua.lectureId) ?? 0) - (s.topicUse.get(ub.lectureId) ?? 0) || (s.pageUse.get(pageKeyOf(a)) ?? 0) - (s.pageUse.get(pageKeyOf(b)) ?? 0)
    || tierRank(a.builder) - tierRank(b.builder) || tierRank(ua.tier) - tierRank(ub.tier) || b.carries / b.slots - a.carries / a.slots || a.sourceId.localeCompare(b.sourceId) || a.page - b.page
    || lineOf(a) - lineOf(b) || a.text.localeCompare(b.text) || a.unitId.localeCompare(b.unitId) || a.key.localeCompare(b.key);
}

// §4 The parts of a set

/** A set member as its parts read it (and `concept-settle-members.ts`); [P9h] read from a picture when `figure` or `picture`
 *  (a transcript line, `concept-settle-types.ts › SettleFact.picture`): core then only by its TYPE (`fillsCore`). */
export type PartMember = { id: string; setId: string | null; type: FactType | string; facet: string; figure: boolean; outline?: boolean;
  picture?: boolean; slots: { subject: string; relation: string; value: string; keySlot: string } };
/**
 * [P9d, FID-6] The parts of the askable sets (`askable`: their ids): each set's live members
 * (`membersOf`), those with a row of their own (`rowMember`: a claim, a member the list recall never
 * asks — `concept-fact-rows.ts › memberRowsOf`, the card commit's rule), which rank as plain facts,
 * and the rest (`riders`), which ride the set's row. Sets are divisible: the row and each claim
 * member are candidates of their own.
 */
export function setPartsOf<M extends PartMember>(facts: readonly M[], askable: ReadonlySet<string>): { membersOf: Map<string, M[]>; rowMember: Set<string>; riders: Map<string, M[]> } {
  const membersOf = new Map<string, M[]>(), riders = new Map<string, M[]>(), rowMember = new Set<string>();
  for (const f of facts) if (f.setId && askable.has(f.setId)) membersOf.set(f.setId, [...(membersOf.get(f.setId) ?? []), f]);
  for (const [setId, ms] of membersOf) {
    const { row } = memberRowsOf(ms.map((m) => ({ type: m.type, ...m.slots })));
    ms.forEach((m, i) => { if (row[i]) rowMember.add(m.id); });
    riders.set(setId, ms.filter((m) => !rowMember.has(m.id)));
  }
  return { membersOf, rowMember, riders };
}

/** [P9d] Does a set fill a Kern's core facet — a member filed under a core facet of the KIND, no
 *  example, step or outline line („4 Arten von Allergien“: four forms filed under definition)? A
 *  Kern without a core fact of its own then has that set's row as its core. [P9h, decision 2] A member read
 *  from a picture — the settle's `figure`/`picture`, a stored row's `anchorKind` — fills it only by a definition,
 *  assumption or formula TYPE (`concept-facts.ts › isCoreFactOf`): a table of chart cells is no core to ask.
 *  [P9h5, X4 c; call 4] Or `named` ≥ `NAMED_CORE_MIN` (`concept-set-recall.ts › namedMembersOf`), whatever facet, TYPE or layer. */
export const fillsCore = (kind: CardKind, members: readonly (Pick<PartMember, "facet" | "type" | "outline" | "picture"> & { figure?: boolean; anchorKind?: string | null })[], named = 0): boolean =>
  named >= NAMED_CORE_MIN || members.some((m) => isCoreFactOf(kind, { facet: m.facet, type: m.type, setMember: false, outline: m.outline, pictureRead: !!m.figure || !!m.picture || pictureRead(m.anchorKind) }));
/** [P9h5, X4 c] The named members a set needs to be a Kern's core on its own. */
export const NAMED_CORE_MIN = 3;
/** [P9d] The pair a list of claims forms in a Reader-T1 unit: two claim members he can study
 *  (`buysBreadth`) studied against each other („IgG“ beside „IgM“, „ALL“ beside „AML“) — a claim
 *  member studied alone has no contrast. */
export const PAIR = 2;
/** What each Reader-T1 list of ≥ `PAIR` studyable claims still needs for its pair: `PAIR` less its
 *  claims already on a studied tier (`studied`). `claimsOf`: per set its claim members (a member with
 *  a row of its own) and [P9e] the facts of a unit named after one of its members (`memberUnitsOf`). */
export function pairNeedOf<M extends Pick<PartMember, "figure">>(
  claimsOf: ReadonlyMap<string, readonly M[]>, unitTierOf: (setId: string) => Tier, kindOf: (m: M) => number, studied: (m: M) => boolean,
): Map<string, number> {
  const need = new Map<string, number>();
  for (const [setId, ms] of claimsOf) {
    const claims = ms.filter((m) => buysBreadth({ rank: kindOf(m), figure: m.figure }));
    if (unitTierOf(setId) === "T1" && claims.length >= PAIR) need.set(setId, PAIR - claims.filter(studied).length);
  }
  return need;
}
