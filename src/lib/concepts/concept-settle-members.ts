/**
 * Who studies through whom in the upload's tier settle (`concept-settle.ts › settleTiers`), pure: the units
 * named after a member of another unit's list (`memberUnitsOf`, [P9e, Must 2a]; [P9f, Must 5] the contiguous
 * run of them), a member-named unit's fact that only restates its member (`restatesMember`), and two readings
 * of one statement on a page that share one studied slot (`nestedTwinsOf`, [P9e, Must 2c]; [P9g, Could 1] a
 * QUALIFIER's words count, so a chart bar read once as a study's number and once as a unit's finding is one
 * reading). Split out of `concept-settle-rank.ts` along its size cap (P9g); the kinds, the band and the order of
 * the candidates stay there. Never a fact's status nor the builder order. [P9h6, run 12's S4] Facts of two label-twin units with one
 * SUBJECT share one studied slot too (`unitTwinsOf`).
 */
import { compactForm, hasPhrase, normalizeDe, stemMatch, stripLeading } from "@/lib/concepts/concept-normalize";
import { memberNamesOf } from "@/lib/concepts/concept-item-terms";
import { coverOf, covered } from "@/lib/concepts/concept-cover";
import { wordSet } from "@/lib/concepts/concept-graph";
import { isFigureAnchor } from "@/lib/concepts/concept-anchor";
import { pageKeyOf, type PartMember } from "@/lib/concepts/concept-settle-rank";
import { definitionLinesOf, listMember } from "@/lib/concepts/concept-fact-rows";
import { isCoreFactOf, type CardKind } from "@/lib/concepts/concept-facts";
import { headTwin, headWordsOf } from "@/lib/concepts/concept-head-names";
import { labelListsOf, plainNameKey, twinUnitsOf, type TwinUnit } from "@/lib/concepts/concept-twin-names";

// SECTIONS (grep "^// §"):
//   §1 Member-named units · §2 Restated members and nested readings · §3 The readers of the settle

// §1 Member-named units

/** A unit named after a member of another unit's list: that list, its unit and the member fact. */
export interface MemberUnit { setId: string; unitId: string; memberId: string }
/** A name as a member's label compares (parentheticals out, articles out, no spaces or hyphens). */
const labelKey = (s: string): string => compactForm(stripLeading(normalizeDe(s.replace(/\([^)]*\)/g, " ")).trim()));
type MemberSource = PartMember & { unitId: string; sourceId: string; page: number };

/**
 * [P9e, Must 2a] The units named after a member of an askable list on a page they span or touch: a
 * unit (never a Kern) whose name is a member's label (`concept-item-terms.ts › memberNamesOf`) in
 * another unit's askable set („Typ-I-Fehler“ beside the set „2 Fehlerarten“; the third Hämatologie
 * run's Typ I–IV beside „4 Arten von Allergien“, IgG … IgE beside „5 Typen“, ALL … CLL beside
 * „Leukämien“) — [P9f, Must 5] and every such sibling unit of the contiguous run after the list, each
 * starting on or before the page after the run so far (the fourth run's list on p37, Typ I–IV on
 * p38–41: only Typ I touched it, and Typ II–IV's restating names took 3 T1 slots). A unit off that run,
 * past a gap page or another unit's slides, keeps its breadth. Such a unit buys no breadth of its own:
 * for breadth, the unit room and the pair its facts are that member's claims (`concept-settle.ts ›
 * settleTiers`), and it counts as studied through the set row or a member claim. The nearest list wins,
 * then the set id. Never a member on an outline line or overview page (review P9E-COR-3: „Inferenzstatistik:
 * t-Test, Varianzanalyse, …“ before the t-Test's own slides lists what the deck goes on to teach). By unit id.
 * [P9h2] A numbered frame's member, labelled by its VALUE, is matched by its SUBJECT (`MemberName.frame`), as before:
 * run 7's units „Typ-I-Allergie“ … „Typ-IV-Allergie“ stay the members of „4 Arten von Allergien“. [P9h5, SYS10-1] A unit named „X-e
 * H“ is named after the member „X“ where H is a head noun of the list's unit name (`concept-head-names.ts › headTwin`): run 10's
 * „Kategoriale Variable“ … „Kontinuierliche Variable“ beside the list „Möglichkeiten der Ausprägungen von Variablen“, „Unabhängige
 * Variable“ and „Abhängige Variable“ beside the Kern „Unabhängige und abhängige Variable“ bought breadth of their own.
 */
export function memberUnitsOf(
  units: readonly { id: string; kern: boolean; name?: string; sourceId?: string; pageFrom?: number; pageTo?: number }[],
  membersOf: ReadonlyMap<string, readonly MemberSource[]>, setUnitOf: (setId: string) => string,
): Map<string, MemberUnit> {
  const labels: { setId: string; unitId: string; key: string; label: string; member: MemberSource }[] = [];
  for (const [setId, ms] of [...membersOf].sort(([a], [b]) => a.localeCompare(b))) {
    memberNamesOf(ms.map((m) => ({ type: m.type, ...m.slots }))).forEach((n, i) => {
      const key = labelKey(n.frame ?? n.label);
      if (key && !ms[i].outline) labels.push({ setId, unitId: setUnitOf(setId), key, label: n.frame ?? n.label, member: ms[i] });
    });
  }
  type Named = { id: string; from: number; to: number; key: string; name: string; sourceId: string };
  const named: Named[] = units.flatMap((u) => (u.kern || !u.name || !u.sourceId || u.pageFrom === undefined ? []
    : [{ id: u.id, from: u.pageFrom, to: u.pageTo ?? u.pageFrom, key: labelKey(u.name), name: u.name, sourceId: u.sourceId }])).sort((a, b) => a.from - b.from || a.id.localeCompare(b.id));
  const off = (u: Named, p: number) => (p < u.from ? u.from - p : p > u.to ? p - u.to : 0);
  const hits = new Map<string, { l: (typeof labels)[number]; off: number }[]>();
  for (const setId of [...new Set(labels.map((l) => l.setId))]) {
    const mine = labels.filter((l) => l.setId === setId);
    const pages = mine.map((l) => l.member.page);
    const heads = headWordsOf(units.find((u) => u.id === mine[0].unitId)?.name);
    let end = Math.max(...pages);
    for (const u of named) {
      const l = mine.find((x) => (x.key === u.key || headTwin(x.label, u.name, heads)) && x.unitId !== u.id && x.member.sourceId === u.sourceId);
      if (!l) continue;
      const next = u.from >= Math.min(...pages) && u.from <= end + 1;
      if (next) end = Math.max(end, u.to);
      if (next || off(u, l.member.page) <= 1) hits.set(u.id, [...(hits.get(u.id) ?? []), { l, off: off(u, l.member.page) }]);
    }
  }
  const out = new Map<string, MemberUnit>();
  for (const [id, hs] of hits) {
    const { l } = hs.sort((a, b) => a.off - b.off || a.l.setId.localeCompare(b.l.setId))[0];
    out.set(id, { setId: l.setId, unitId: l.unitId, memberId: l.member.id });
  }
  return out;
}

// §2 Restated members and nested readings

type SlotsOf = Pick<PartMember, "slots">;
const contentOf = (f: SlotsOf): Set<string> => wordSet(`${f.slots.subject} ${f.slots.relation} ${f.slots.value}`);
/** [P9e, Must 2a] Does a member-named unit's fact only restate its member („Typ-II-Allergie: Zytotoxische
 *  Reaktion“ beside the member „Typ-II-Allergie — Zytotoxischer Reaktion“)? Every content word of it stands,
 *  inflection aside, in the member's SUBJECT and VALUE: the set row asks it already, so it stays in the library. */
export function restatesMember(f: SlotsOf, member: SlotsOf): boolean {
  const own = coverOf(normalizeDe(`${member.slots.subject} ${member.slots.value}`));
  return [...contentOf(f)].every((w) => covered(w, own));
}

/** A fact as the nested-reading check reads it; [P9h5] `heads`: the head nouns of its unit's and its list's names (`readersOf`). */
type ReadingOf = { id: string; sourceId: string; page: number; anchor?: string; slots: PartMember["slots"] & { qualifier?: string }; heads?: ReadonlySet<string> };
/** [P9g, Could 1] A reading's content words: its SUBJECT's, RELATION's, VALUE's and QUALIFIER's (a chart's series label). */
const readingWords = (f: ReadingOf): Set<string> => wordSet(`${f.slots.subject} ${f.slots.relation} ${f.slots.value} ${f.slots.qualifier ?? ""}`);
/**
 * [P9e, Must 2c] Facts reading one statement twice on one page: their anchors nest (one normalised
 * anchor holds the other on word bounds; no figure anchor) and every content word of the one with
 * fewer (≥ 2) stands in the other („Leukämien Symptome: B-Symptomatik (Fieber, …)“ in the Leukämien
 * Kern's core and „B-Symptomatik: Fieber, …“ in a unit of its own; „Lagemaße: Median (…)“ and
 * „Median: …“) — [P9g, Could 1] a QUALIFIER's words count (`readingWords`): run 5's p53 chart bar
 * „Entwicklung … langsamer: 11 (Eisenmangelanämie)“ in a study's unit and „Eisenmangelanämie: Entwicklung
 * langsamer (1-13 Jahre Mädchen)“ in the condition's held 2 T1 slots. They take ONE studied slot
 * (`concept-settle.ts › settleTiers`: the first placed keeps it, a Kern's core first; the other units count
 * as studied through it). Per fact the others it shares that slot with. [P9h5, SYS10-1] SUBJECTs „X“ and „X-e H“, H a head noun of
 * either fact's unit or list (`concept-head-names.ts › headTwin`), are one word: run 10's p28 member „abhängig: misst den Effekt
 * der Variation der UV … oder beschreibt …“ and the unit „Abhängige Variable“'s „Abhängige Variable: misst den Effekt der Variation
 * der UV“ (anchor „abhängig: misst …“) — the truncated twin took a T2 slot of its own.
 */
export function nestedTwinsOf(facts: readonly ReadingOf[]): Map<string, string[]> {
  const byPage = new Map<string, { f: ReadingOf; anchor: string; words: Set<string> }[]>();
  for (const f of facts) {
    const anchor = normalizeDe(f.anchor ?? "");
    if (!anchor || isFigureAnchor(f.anchor ?? "")) continue;
    const key = pageKeyOf(f);
    byPage.set(key, [...(byPage.get(key) ?? []), { f, anchor, words: readingWords(f) }]);
  }
  const out = new Map<string, string[]>();
  const link = (a: string, b: string) => out.set(a, [...(out.get(a) ?? []), b]);
  /** The words beside the SUBJECT, for two readings whose SUBJECTs are one name by „X“ ≈ „X-e H“. */
  const rest = (x: { f: ReadingOf; words: Set<string> }) => { const subject = wordSet(x.f.slots.subject); return [...x.words].filter((w) => !subject.has(w)); };
  const subjectTwins = (x: ReadingOf, y: ReadingOf) => headTwin(x.slots.subject, y.slots.subject, new Set([...(x.heads ?? []), ...(y.heads ?? [])]));
  for (const list of byPage.values()) {
    list.forEach((x, i) => list.slice(i + 1).forEach((y) => {
      const [small, big] = x.words.size <= y.words.size ? [x, y] : [y, x];
      const nest = hasPhrase(big.anchor, small.anchor) || hasPhrase(small.anchor, big.anchor);
      if (nest && small.words.size >= 2 && [...small.words].every((w) => big.words.has(w))) { link(x.f.id, y.f.id); link(y.f.id, x.f.id); return; }
      if (!nest || !subjectTwins(x.f, y.f)) return;
      const [a, b] = [rest(x), rest(y)], [few, more] = a.length <= b.length ? [a, new Set(b)] : [b, new Set(a)];
      if (few.length && few.every((w) => more.has(w))) { link(x.f.id, y.f.id); link(y.f.id, x.f.id); }
    }));
  }
  return out;
}

// §3 The readers of the settle

/** Who studies through whom among the settle's facts (`readersOf`). */
export interface Readers {
  /** The member-named units, by unit id (`memberUnitsOf`). */
  memberUnits: Map<string, MemberUnit>;
  /** The unit a fact ranks in (a member-named unit's: its list's unit) and the set it counts in (its own, else its list). */
  homeUnit: (unitId: string) => string;
  homeSet: (f: { unitId: string; setId: string | null }) => string | null;
  /** Per fact the facts it shares one studied slot with (`nestedTwinsOf`, [P9h6] `unitTwinsOf`; a set row's riders aside). */
  twins: Map<string, string[]>;
  /** [P9g, Must 3; call 1] A Kern's definition lines (`concept-fact-rows.ts › definitionLinesOf`) its KIND's core facets hold:
   *  plain facts for the core rule, so core facts. */
  coreLines: Set<string>;
  /** Facts another row asks, library only and outside the page bound: a member-named unit's fact that only restates its
   *  member (`restatesMember`: the set row asks it) and [P9g] a Kern's definition line (its core row asks the lines). */
  carried: Set<string>;
  /** [P9g review] The core pick among the `coreLines` of one set: the line with more content words first, so a one-word
   *  gloss („Konfidenzintervall: „Vertrauensbereich““) never sits on top of the lines it glosses by a text tie-break;
   *  0 for any other pair. */
  lineOrder: (a: { id: string; setId: string | null }, b: { id: string; setId: string | null }) => number;
}
/** A fact as `readersOf` reads it. */
type ReaderFact = MemberSource & ReadingOf & { slots: { keySlot: string } };

/**
 * [P9h6, run 12's S4 (K12-9, ACC12-3)] Facts of two label-twin units — one concept the Reader split, `concept-twin-names.ts ›
 * twinUnitsOf` over the settle's units with their facts' label lists (`› labelListsOf`) and sources — whose SUBJECTs are one name
 * (`› plainNameKey`) take ONE studied slot, riders aside (`linked`: the facts that may hold one): run 12's „AB0-System“ (p18–20) and
 * „Blutgruppen – das AB0-System“ (p25) each held the „4 Blutgruppen“ table, and both „Blutgruppe 0“ members went to T1 (p20 „kein
 * Agglutinogen“, p25 „kein Antigen“: a row with no live item). Per fact the twin units' facts it shares that slot with. [P9h6 review
 * COR-4] Only two readings of one statement: members of the twins' lists (the row printed twice), or one TYPE and facet whose VALUEs share a
 * content word (`restated`) — a property or an example of the same SUBJECT („Median – ist – robust gegenüber Ausreißern“ beside the member
 * „Median: mittlerer Wert“) keeps its own slot; linked, it was shadowed to T3 once the member was studied.
 */
export function unitTwinsOf<F extends ReaderFact>(facts: readonly F[], units: readonly { id: string; name?: string }[], linked: (f: F) => boolean): Map<string, string[]> {
  const byUnit = new Map<string, F[]>();
  for (const f of facts) byUnit.set(f.unitId, [...(byUnit.get(f.unitId) ?? []), f]);
  const twinUnits: TwinUnit[] = units.flatMap((u) => {
    const fs = byUnit.get(u.id) ?? [];
    return u.name ? [{ id: u.id, name: u.name, sources: [...new Set(fs.map((f) => f.sourceId))], lists: labelListsOf(fs.map((f) => ({ setId: f.setId, type: String(f.type),
      keySlot: f.slots.keySlot, subject: f.slots.subject, value: f.slots.value, relation: f.slots.relation, sourceId: f.sourceId }))) }] : [];
  });
  const out = new Map<string, string[]>(), seen = new Set<string>();
  const link = (a: string, b: string) => { if (!seen.has(`${a}|${b}`)) { seen.add(`${a}|${b}`); out.set(a, [...(out.get(a) ?? []), b]); } };
  for (const u of twinUnits) for (const id of twinUnitsOf(u, twinUnits, plainNameKey)) {
    for (const a of (byUnit.get(u.id) ?? []).filter(linked)) for (const b of (byUnit.get(id) ?? []).filter(linked)) {
      const k = plainNameKey(a.slots.subject);
      if (k && k === plainNameKey(b.slots.subject) && restated(a, b)) { link(a.id, b.id); link(b.id, a.id); }
    }
  }
  return out;
}
/** [P9h6 review COR-4] Two facts of one SUBJECT in two twin units that read one statement: both list members, or one TYPE and facet with a
 *  VALUE content word in common (`concept-graph.ts › wordSet`; one inflection apart too, `concept-normalize.ts › stemMatch`). */
const restated = (a: ReaderFact, b: ReaderFact): boolean => {
  if (a.setId && b.setId) return true;
  const other = [...wordSet(b.slots.value)];
  return String(a.type) === String(b.type) && a.facet === b.facet && [...wordSet(a.slots.value)].some((w) => other.some((x) => x === w || stemMatch(w, x)));
};
/** Two twin maps as one (each fact's twins once, the nested readings first). */
function withTwins(a: Map<string, string[]>, b: ReadonlyMap<string, readonly string[]>): Map<string, string[]> {
  for (const [id, xs] of b) a.set(id, [...new Set([...(a.get(id) ?? []), ...xs])]);
  return a;
}
/**
 * [P9e, Must 2] The readers of `concept-settle.ts › settleTiers` over its ranked `facts`: the units named after a
 * member of an askable list (`membersOf` by set id, `setUnitOf` its unit) rank in that list's unit as its member's
 * claims, the facts of theirs that only restate the member stay in the library, and two readings of one statement
 * on a page take one studied slot — every fact but a set row's rider (`rides`) read for that. [P9g, Must 3; call 1]
 * The members of a set of definition lines (never `askable`) are plain facts for the core rule: a Kern unit's line
 * filed under a core facet is core (`coreLines`; the settle puts the first of its facet on top), and the core row
 * asks the lines together, so the others take no studied slot of their own (`carried`). Run 5's Anämien Kern: its
 * p49 definition line is the core, „Blutarmut“ no T1 slot — [P9g review] by content words (`lineOrder`), not by text.
 * [P9h, decision 2] A line read from a picture (`figure`, `picture`) is core only by its TYPE (`concept-facts.ts ›
 * PICTURE_CORE_TYPES`): p49's transcript lines are TYPE definition and stay core. [P9h6, run 12's S4] Two label-twin units' facts of
 * one SUBJECT take one studied slot too (`unitTwinsOf`); the signature is unchanged.
 */
export function readersOf<F extends ReaderFact>(facts: readonly F[], units: readonly (Parameters<typeof memberUnitsOf>[0][number] & { kind: CardKind })[],
  membersOf: ReadonlyMap<string, readonly F[]>, setUnitOf: (setId: string) => string, rides: (f: F) => boolean, askable: (setId: string) => boolean): Readers {
  const memberUnits = memberUnitsOf(units, membersOf, setUnitOf);
  const byId = new Map(facts.map((f) => [f.id, f]));
  const unitOf = new Map(units.map((u) => [u.id, u]));
  const restates = (f: F) => { const m = memberUnits.get(f.unitId); return !!m && !f.setId && restatesMember(f, byId.get(m.memberId) as F); };
  const lines = definitionLinesOf(facts.filter((f) => !askable(f.setId as string)).map((f) => ({ ...f, ...f.slots })));
  const kernLine = (f: F) => {
    const u = unitOf.get(f.unitId);
    return !!u?.kern && !listMember(f, lines) && !!f.setId && isCoreFactOf(u.kind, { ...f, setMember: false, pictureRead: f.figure || !!f.picture });
  };
  const words = new Map(facts.filter(kernLine).map((f) => [f.id, contentOf(f).size]));
  const coreLines = new Set(words.keys());
  const headsOf = (f: F) => headWordsOf(unitOf.get(f.unitId)?.name, f.setId && membersOf.has(f.setId) ? unitOf.get(setUnitOf(f.setId))?.name : undefined);
  return {
    memberUnits, homeUnit: (unitId) => memberUnits.get(unitId)?.unitId ?? unitId, homeSet: (f) => f.setId ?? memberUnits.get(f.unitId)?.setId ?? null,
    twins: withTwins(nestedTwinsOf(facts.filter((f) => !rides(f)).map((f) => ({ ...f, heads: headsOf(f) }))), unitTwinsOf(facts, units, (f) => !rides(f))),
    coreLines, carried: new Set([...facts.filter(restates).map((f) => f.id), ...coreLines]),
    lineOrder: (a, b) => (a.setId === b.setId && words.has(a.id) && words.has(b.id) ? (words.get(b.id) as number) - (words.get(a.id) as number) : 0),
  };
}
