/**
 * The Reader join of the Konzept-Lernen team engine (docs/concepts-knowledge.md, „Quellenbindung
 * (Code-Prüfungen)“, book §5.2.5 „Reader“): the parts of an upload's Reader calls become one map
 * of topics, units (Kern within the upload's cap), edges and figures, plus the page ranges no
 * part read (`reduceReader`; its upload-wide passes: `concept-reader-upload.ts`).
 *
 * Pure: no I/O. `concept-knowledge-store.ts › createTeamLectures` commits what it decides (K1).
 */
import { familyOf, type BuilderFamily, type CardKind, type EdgeBasis, type EdgeOrigin, type EdgeStatus, type EdgeType, type Tier } from "@/lib/concepts/concept-facts";
import type { Rank } from "@/lib/concepts/concept-ladder";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { ANCHOR_MAX_WORDS, locateAnchor } from "@/lib/concepts/concept-anchor";
import { READER_TOPIC_CAP, capTopics } from "@/lib/concepts/concept-reader-topics";
import {
  argumentStep, crowdedNames, emphasisOf, emphasisPages, emphasisQuotes, findQuote, kernRanks, sameReaderUnit, termTwinOf, trustedSkips, twinContext, uncoveredRanges,
} from "@/lib/concepts/concept-reader-upload";
import { normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { applyGoals, goalSkips, type LecturerGoal } from "@/lib/concepts/concept-goals";
import { unquote } from "@/lib/concepts/concept-blocks";
import {
  fieldText, intsIn, isYes, kindOf, pageIndex, tierOf, topicsMatch, upperKey, type KnowledgePage,
  type ReaderMapReply, type ReaderPart, type ReaderReply,
} from "@/lib/concepts/concept-knowledge";

// SECTIONS (grep "^// §"):
//   §1 Limits and quotes · §2 The joined map · §3 The join (its upload-wide passes — Kern within the cap, repeated
//   pages, unread pages — are concept-reader-upload.ts)

// §1 Limits and quotes

/** Units one Reader part keeps at most ({MAX_UNITS}); T3 units beyond it are dropped. Trusted skips and
 *  the emphasis code measures: `concept-reader-upload.ts` (`trustedSkips`, `emphasisOf`) [P9e]. */
export const MAX_UNITS = 30;
/** Two parts' page ranges of one unit join only when they touch or lie at most this many pages
 *  apart (P9b); farther apart, the unit keeps the stronger proposal's place (`strongerPlace`). */
export const READER_JOIN_GAP = 3;

const firstWords = (s: string, n: number): string => s.trim().split(/\s+/).slice(0, n).join(" ");

// §2 The joined map

export interface ArgumentStep { step: string; text: string; pages: number[] }
export interface JoinedTopic {
  ref: string; title: string; summary: string; argument: ArgumentStep[];
  examHints: { sourceId: string; page: number; quote: string }[];
  handles: string[];
}
export interface JoinedUnit {
  handle: string; topicRef: string; name: string; kind: CardKind; family: BuilderFamily;
  kern: boolean; tricky: boolean; tier: Tier; precision: boolean; setLike: boolean;
  rank: Rank; tracked: false; cycleSize: 1 | 2; depthFull: boolean; emphasis: number;
  sourceId: string; pageFrom: number; pageTo: number; pagesUnverified: boolean; anchor: string;
  /** [P9h5 review, FID-3; X5 „Kern first, both page ranges“] The far range of a twin ([P9h6] of any unit) joined into it, on its source:
   *  its builders read it and the coverage counts it (`concept-knowledge.ts › unitPages`, `concept-silent-content.ts › unitSpansOf`). */
  alsoPages?: { from: number; to: number }[];
  dependsOn: string[]; confusableWith: string[];
  /** A likely repeat of this concept of the module (capped at B; a proposed SAME_AS). */
  sameAsId: string | null;
  /** Backfill: the handle of the existing concept this unit is. */
  existing: string | null;
  /** The verified lecturer goals it serves (`concept-goals.ts › applyGoals`). */
  goals?: string[];
}
/** An edge the join proposes; the store resolves handles to ids and orients symmetric types. */
export interface ReaderEdge { fromHandle: string; toHandle: string | null; toConceptId: string | null; type: EdgeType; basis: EdgeBasis; origin: EdgeOrigin; status: EdgeStatus }
export interface JoinedFigure { sourceId: string; page: number; type: string; shows: string; handles: string[]; textInLayer: "yes" | "partly" | "no" }
export interface ReaderJoin {
  ok: boolean; failure: "all_parts_failed" | "no_units" | null;
  language: string; discipline: string; subfield: string; moduleFit: string; notation: string;
  topics: JoinedTopic[]; units: JoinedUnit[]; edges: ReaderEdge[]; figures: JoinedFigure[];
  skips: { sourceId: string; page: number; reason: string }[];
  uncovered: { sourceId: string; from: number; to: number }[];
  /** [P9h, decision 1] Per Reader part that read, its Kern proposals (KERN: ja) as join handles in its reply order — a
   *  likely repeat left out, a unit once —: the bench the settle stage hands the place of a Kern without an askable core
   *  over from (`concept-kern-handover.ts › kernHandover`; saved as `ConceptRun.summary.kernBench`). `units`' Kern pick
   *  (`kernRanks`) is the same with or without it. [P9h2, K4] A unit whose pages lie outside the part's (none in its range,
   *  or another source; one with neither pages nor a found anchor stays) is left out: run 7's reader:1 (pages 24–47)
   *  benched AB0-System from p25, though the join kept its pages at 19–20 (reader:0's place). */
  kernBench: { part: string; handles: string[] }[];
  warnings: string[];
}
export interface ReaderJoinContext {
  pages: readonly KnowledgePage[];
  /** `kernCapOf(AppConfig.conceptKernCap, …, weekdayBudgetOf(…))` for this upload. */
  kernCap: number;
  /** `concept-policy.ts › fullSlotsOf(…)` for this upload [P3d]; default `depth.fullPerLecture`. */
  fullSlots?: number;
  /** The module's existing concepts (every lane): a unit of the same normalised name is a likely repeat. */
  known?: readonly { id: string; name: string }[];
  /** The module profile's note (STUDENT_NOTE): a unit it names gains emphasis. */
  studentNote?: string;
  /** The title the upload form gave (a part without TOPIC blocks gets one topic of this title). */
  lectureTitle?: string;
  /** The upload's verified lecturer goals (its run summary's, `concept-goal-store.ts › runGoalsOf`). */
  goals?: readonly LecturerGoal[];
  depth?: ConceptPolicy["depth"];
}

/** A trailing abbreviation in parentheses: capitals and digits („(SD)“, „(ANOVA)“, „(H0)“) or one
 *  symbol letter („(r)“, „(s²)“, „(σ)“) — never a word („(Welch)“), a year or a phrase. */
const TRAILING_ABBREVIATION = /\s*\(\s*(?:[A-ZÄÖÜ][A-ZÄÖÜ0-9-]{0,7}|\p{L}[²³0-9]?)\s*\)\s*$/u;

/**
 * The normalised name units of two Reader parts are joined by, and a likely repeat is found by
 * (P4 review C04): articles out, a trailing abbreviation out („Standardabweichung (SD)“ =
 * „Standardabweichung“), every other parenthetical kept — „t-Test (abhängige Stichproben)“ and
 * „t-Test (unabhängige Stichproben)“ stay two units.
 */
export function unitNameKey(name: string): string {
  return stripLeading(normalizeDe(name.replace(TRAILING_ABBREVIATION, "").replace(/[()[\]]/g, " "))).replace(/\s+/g, " ").trim();
}
/** The name as it stands on the slides (every parenthetical out): what emphasis looks for. */
const nameNeedle = (name: string): string => stripLeading(normalizeDe(name.replace(/\([^)]*\)/g, " "))).replace(/\s+/g, " ").trim();

const TEXT_IN_LAYER = (raw: string): JoinedFigure["textInLayer"] => (/^\s*(ja|yes)/i.test(raw) ? "yes" : /^\s*(teil|part)/i.test(raw) ? "partly" : "no");
const FIGURE_TYPES = ["graph", "diagram", "flowchart", "table", "anatomy", "image", "formula"];

// §3 The join

interface DraftUnit {
  /** The Reader parts that named this unit (a part never joins its own two units). */
  parts: Set<string>;
  topicRef: string; name: string; nameKey: string; needle: string; kind: CardKind; kern: boolean; tricky: boolean;
  /** Its best place among a part's Kern candidates (0 = a part's first; not proposed: Infinity). */
  kernAt: number;
  /** The Kern place and tier of the proposal whose pages, anchor, topic and KIND the unit keeps
   *  (a far part's proposal takes them over only when it is stronger: `strongerPlace`). */
  placeAt: number; placeTier: Tier;
  tier: Tier; precision: boolean; setLike: boolean; sourceId: string; pageFrom: number | null; pageTo: number | null;
  anchor: string; emphasisRaw: { page: number | null; quote: string; sourceId: string }[];
  /** [P9h5 review, FID-3] A twin's far ranges (`JoinedUnit.alsoPages`). */
  also: { from: number; to: number }[];
  /** Indices of the joined units it depends on / is confused with. */
  deps: number[]; confusable: number[]; existing: string | null; goals: string[];
}

/** [P9h5 review, FID-3] A twin's far ranges as the joined unit keeps them: clipped to its source, none its final place overlaps, each once. */
function alsoOf(u: DraftUnit, at: { sourceId: string; from: number; to: number }): { alsoPages?: { from: number; to: number }[] } {
  const also = u.sourceId !== at.sourceId ? [] : u.also.filter((r) => r.to < at.from || r.from > at.to).filter((r, i, all) => all.findIndex((x) => x.from === r.from && x.to === r.to) === i);
  return also.length ? { alsoPages: also.map((r) => ({ from: Math.max(1, r.from), to: Math.max(r.from, r.to) })) } : {};
}

/** Is proposal `a` a stronger claim on a unit's place than `b`: an earlier Kern place in its
 *  part, then the higher tier; a tie keeps `b` (the earlier part's). */
function strongerPlace(a: { at: number; tier: Tier }, b: { at: number; tier: Tier }): boolean {
  return a.at < b.at || (a.at === b.at && a.tier < b.tier);
}

/**
 * The join of every Reader part of an upload (called once all reader tasks ended). Units of
 * different parts merge by `unitNameKey` (two units of one part stay two); their pages union only
 * when they touch or lie ≤ `READER_JOIN_GAP` pages apart, else the unit keeps the stronger
 * proposal's pages, anchor, topic and KIND (`strongerPlace`, warned; [P9h6] the other range kept too). Topics join by title (equal
 * or trigram ≥ 0.6); KIND words map tolerantly; each unit's ANCHOR is located and its pages
 * re-centred on it (clipped to the source; unlocatable → the Reader's pages, `pagesUnverified`);
 * at most `READER_TOPIC_CAP` topics (`concept-reader-topics.ts › capTopics`: the smallest merges
 * into the nearer of its two neighbours on the lecture's page axis, its units follow). SKIPs are
 * trusted only on near-empty or agenda-like pages, and a page repeating a skipped page's text is
 * skipped too (`concept-reader-upload.ts › trustedSkips`); EMPHASIS and HINT quotes count only where
 * they are found, [P9e] a unit's name only as whole words off the running header and the skipped
 * pages (`› emphasisOf`); emphasis ≥ 2 lifts a T3 unit to T2; [P9e, FID-1] two units named once with
 * and once without alias-like brackets (an abbreviation or one word, no discriminator) or a lead-in on
 * touching pages are one (`› sameReaderUnit`, the plain name kept; never a variant of a plain name with
 * two bracketed variants: `› crowdedNames`), in one part too; [P9h5, X5] a unit of another part named as a form of one term
 * (`concept-twin-names.ts › sameTermNames`: an alias part, a numeral as its word, an inflection, a CODE-Head name as its CODE) or
 * anchored on the same quote is one too (`› termTwinOf`, warned; run 11's „DSM-5-System“ / „DSM-5“ and the recap figure's two
 * units), the Kern's, else the stronger place's name and place; a unit named like a known concept of the module is a likely repeat (B
 * at most, proposed SAME_AS). Kern within the upload's cap by the Readers' ranks over the whole
 * upload (`concept-reader-upload.ts › kernRanks`), tracked forced false, `depthFull` for the first `fullSlots`
 * Study/Theory/Method Kern; [2026-10-15] a unit naming a verified lecturer goal T1 with its emphasis, the goals' pages
 * settling the skips (`concept-goals.ts › applyGoals`, `› goalSkips`); handles K1…Kn in the Reader's order; [P9h, decision 1] the bench, each part's Kern
 * proposals in reply order ([P9h2, K4] none whose pages lie outside the part: `kernBench`). No reply →
 * `all_parts_failed`; no unit → `no_units`.
 */
export function reduceReader(parts: readonly ReaderPart[], ctx: ReaderJoinContext): ReaderJoin {
  const warnings: string[] = [];
  const idx = pageIndex(ctx.pages);
  const depth = ctx.depth ?? CONCEPT_POLICY.depth;
  const good = parts.filter((p) => p.reply !== null);
  const uncovered = uncoveredRanges(parts, idx);
  const empty = (failure: ReaderJoin["failure"]): ReaderJoin => ({
    ok: false, failure, language: "", discipline: "", subfield: "", moduleFit: "", notation: "",
    topics: [], units: [], edges: [], figures: [], skips: [], uncovered, kernBench: [], warnings,
  });
  if (!good.length) return empty("all_parts_failed");

  // Topics: equal or similar titles across parts are one topic.
  const topics: JoinedTopic[] = [];
  const topicOf = new Map<string, string>();   // "<part>|<T#>" → topic ref
  const partTopic = new Map<string, string>(); // part → its first topic ref
  for (const part of good) {
    const reply = part.reply as ReaderReply;
    const list = reply.topics.length ? reply.topics : [{ key: "T1", title: ctx.lectureTitle ?? "", summary: "" }];
    for (const t of list) {
      let topic = topics.find((x) => x.title && t.title && topicsMatch(x.title, t.title));
      if (!topic) {
        topic = { ref: `T${topics.length + 1}`, title: t.title.trim(), summary: t.summary.trim(), argument: [], examHints: [], handles: [] };
        topics.push(topic);
      } else if (!topic.summary && t.summary.trim()) topic.summary = t.summary.trim();
      topicOf.set(`${part.key}|${upperKey(t.key)}`, topic.ref);
      if (!partTopic.has(part.key)) partTopic.set(part.key, topic.ref);
    }
  }

  // Units: MAX_UNITS per part (T3 overflow dropped), joined by normalised name.
  const units: DraftUnit[] = [];
  const unitOf = new Map<string, number>();   // "<part>|<U#>" → index
  const proposals: { part: ReaderPart; units: number[] }[] = [];   // [P9h] each part's KERN: ja units, reply order
  const crowded = crowdedNames(good.flatMap((part) => (part.reply as ReaderReply).units.map((u) => fieldText(u.name))), unitNameKey);
  const twins = twinContext(good, ctx.pages, idx, unitNameKey, warnings);
  for (const part of good) {
    const reply = part.reply as ReaderReply;
    let list = reply.units.filter((u) => fieldText(u.name));
    while (list.length > MAX_UNITS) {
      const i = list.map((u) => tierOf(u.tier)).lastIndexOf("T3");
      if (i < 0) break;
      warnings.push(`${part.key}: unit ${list[i].key} dropped (T3 beyond ${MAX_UNITS} units)`);
      list = list.filter((_, j) => j !== i);
    }
    let kernSeen = 0;
    for (const u of list) {
      const { kind, known } = kindOf(u.kind);
      const kernAt = isYes(u.kern) ? kernSeen++ : Infinity;
      if (!known) warnings.push(`${part.key}: unit ${u.key} KIND "${u.kind}" unknown — Definition`);
      const tier = tierOf(u.tier) ?? "T2";
      const range = intsIn(u.pages);
      const nameKey = unitNameKey(u.name);
      const topicRef = topicOf.get(`${part.key}|${upperKey(u.topic)}`) ?? (partTopic.get(part.key) as string);
      const place = { name: fieldText(u.name), sourceId: part.sourceId, pageFrom: range.length ? Math.min(...range) : null, pageTo: range.length ? Math.max(...range) : null };
      const named = units.findIndex((x) => x.nameKey === nameKey && nameKey !== "" && !x.parts.has(part.key));
      const twin = named >= 0 ? -1 : units.findIndex((x) => sameReaderUnit(x, place, unitNameKey, crowded));
      const term = named >= 0 || twin >= 0 ? -1 : termTwinOf(units, { ...place, anchor: unquote(u.anchor), part: part.key }, twins);
      const found = named >= 0 ? named : twin >= 0 ? twin : term;
      const emphasisRaw = emphasisQuotes(u.emphasis).map((q) => ({ ...q, sourceId: part.sourceId }));
      if (found >= 0) {
        const x = units[found];
        if ((twin >= 0 && sameReaderUnit(x, place, unitNameKey, crowded)?.plain === "b")
          || (term >= 0 && strongerPlace({ at: kernAt, tier }, { at: x.placeAt, tier: x.placeTier }))) Object.assign(x, { name: place.name, nameKey, needle: nameNeedle(u.name) });
        x.kern ||= isYes(u.kern); x.kernAt = Math.min(x.kernAt, kernAt); x.tricky ||= isYes(u.tricky); x.precision ||= isYes(u.precision); x.setLike ||= isYes(u.setLike);
        if (x.sourceId === part.sourceId && range.length) {
          const from = Math.min(...range), to = Math.max(...range);
          if (x.pageFrom === null || x.pageTo === null) { x.pageFrom = from; x.pageTo = to; }
          else if (from - x.pageTo <= READER_JOIN_GAP && x.pageFrom - to <= READER_JOIN_GAP) {
            x.pageFrom = Math.min(x.pageFrom, from);
            x.pageTo = Math.max(x.pageTo, to);
            if (strongerPlace({ at: kernAt, tier }, { at: x.placeAt, tier: x.placeTier })) Object.assign(x, { placeAt: kernAt, placeTier: tier });
          } else {
            // Far apart (a term defined early and taken up again later, a recap slide): one place, the other range too — [P9h5 review,
            // FID-3] a twin's (run 11's „Anteil …“ left p8 in no unit), [P9h6, run-12 S5] every one's (run 12's p60 „> 450.000/μl“ unbuilt).
            const takeOver = strongerPlace({ at: kernAt, tier }, { at: x.placeAt, tier: x.placeTier });
            const kept = takeOver ? `${from}–${to}` : `${x.pageFrom}–${x.pageTo}`, other = takeOver ? { from: x.pageFrom, to: x.pageTo } : { from, to };
            x.also.push(other);
            warnings.push(`unit ${x.name}: pages ${x.pageFrom}–${x.pageTo} and ${from}–${to} (${part.key}) lie more than ${READER_JOIN_GAP} pages apart — kept ${kept}, ${term >= 0 ? "its twin's " : ""}${other.from}–${other.to} too`);
            // The anchor moves with the place (else locating the old one would pull the pages back).
            if (takeOver) Object.assign(x, { pageFrom: from, pageTo: to, topicRef, kind, anchor: unquote(u.anchor), placeAt: kernAt, placeTier: tier });
          }
        }
        if (tier < x.tier) x.tier = tier;   // "T1" < "T2": the higher weight wins
        x.emphasisRaw.push(...emphasisRaw);
        x.goals.push(...(u.goals ?? []));
        x.parts.add(part.key);
        unitOf.set(`${part.key}|${upperKey(u.key)}`, found);
        continue;
      }
      unitOf.set(`${part.key}|${upperKey(u.key)}`, units.length);
      units.push({
        parts: new Set([part.key]), topicRef, name: fieldText(u.name), nameKey, needle: nameNeedle(u.name), kind, kern: isYes(u.kern), kernAt, placeAt: kernAt, placeTier: tier,
        tricky: isYes(u.tricky), tier, precision: isYes(u.precision), setLike: isYes(u.setLike), sourceId: part.sourceId,
        pageFrom: range.length ? Math.min(...range) : null, pageTo: range.length ? Math.max(...range) : null,
        anchor: unquote(u.anchor), emphasisRaw, also: [], deps: [], confusable: [], existing: fieldText(u.existing) || null, goals: [...(u.goals ?? [])],
      });
    }
    for (const u of list) {
      const self = unitOf.get(`${part.key}|${upperKey(u.key)}`) as number;
      const refs = (keys: string[], into: number[], field: string) => {
        for (const k of keys) {
          const other = unitOf.get(`${part.key}|${upperKey(k)}`);
          if (other === undefined) { if (fieldText(k)) warnings.push(`${part.key}: unit ${u.key} ${field} ${k} unknown — ignored`); continue; }
          if (other !== self && !into.includes(other)) into.push(other);
        }
      };
      refs(u.dependsOn, units[self].deps, "DEPENDS_ON");
      refs(u.confusableWith, units[self].confusable, "CONFUSABLE_WITH");
    }
    proposals.push({ part, units: list.filter((u) => isYes(u.kern)).map((u) => unitOf.get(`${part.key}|${upperKey(u.key)}`) as number) });
  }
  if (!units.length) return empty("no_units");

  // Pages: locate each anchor, re-centre on it, clip to the source.
  const located = units.map((u): { sourceId: string; from: number; to: number; unverified: boolean } => {
    const count = idx.count(u.sourceId) || Math.max(u.pageTo ?? 1, 1);
    const clip = (n: number) => Math.min(count, Math.max(1, n));
    const from = u.pageFrom !== null ? clip(u.pageFrom) : null;
    const to = u.pageTo !== null ? clip(u.pageTo) : from;
    const hit = u.anchor ? locateAnchor(firstWords(u.anchor, ANCHOR_MAX_WORDS), ctx.pages, { sourceId: u.sourceId, page: from ?? 1 }) : null;
    if (!hit) {
      if (from === null) warnings.push(`unit ${u.name}: no pages and no anchor found`);
      return { sourceId: u.sourceId, from: from ?? 1, to: Math.max(from ?? 1, to ?? 1), unverified: true };
    }
    if (hit.sourceId === u.sourceId && from !== null && to !== null && hit.page >= from && hit.page <= to) {
      return { sourceId: u.sourceId, from, to, unverified: false };
    }
    // The anchor introduces the unit: its page starts the range, the Reader's width kept.
    const width = from !== null && to !== null ? to - from : 0;
    return { sourceId: hit.sourceId, from: hit.page, to: Math.min(idx.count(hit.sourceId) || hit.page, hit.page + width), unverified: false };
  });

  // Hints (located), emphasis, tier bound.
  const hints: { sourceId: string; page: number; quote: string; units: number[] }[] = [];
  for (const part of good) {
    for (const h of (part.reply as ReaderReply).hints) {
      const at = findQuote(h.quote, ctx.pages, h.page !== null ? { sourceId: part.sourceId, page: h.page } : null);
      if (!at) { warnings.push(`${part.key}: HINT ${h.key} not found on the pages — dropped`); continue; }
      const us = h.units.map((k) => unitOf.get(`${part.key}|${upperKey(k)}`)).filter((i): i is number => i !== undefined);
      hints.push({ ...at, quote: unquote(h.quote), units: us });
    }
  }
  const skips = goalSkips(trustedSkips(good, ctx.pages, idx, warnings), ctx.goals, ctx.pages);
  const views = emphasisPages(ctx.pages, skips), note = normalizeDe(ctx.studentNote ?? "");
  const emphasis = units.map((u, i) => emphasisOf(u.needle, views, {
    quoted: u.emphasisRaw.some((q) => findQuote(q.quote, ctx.pages, q.page !== null ? { sourceId: q.sourceId, page: q.page } : null)),
    hinted: hints.some((h) => h.units.includes(i)), note, hintQuotes: hints.map((h) => h.quote),
  }));
  units.forEach((u, i) => { if (emphasis[i] >= 2 && u.tier === "T3") u.tier = "T2"; });
  applyGoals(units, emphasis, ctx.goals);

  // Topics: at most READER_TOPIC_CAP, the smallest merged into the nearer of its neighbours on the page axis.
  const places = units.map((u, i) => ({ topicRef: u.topicRef, sourceIndex: Math.max(0, idx.sources.indexOf(located[i].sourceId)), pageFrom: located[i].from, pageTo: located[i].to }));
  const titled = (ref: string) => topics.find((t) => t.ref === ref)?.title || ref;
  for (const m of capTopics(topics, places)) warnings.push(`topic „${titled(m.from)}“ merged into „${titled(m.into)}“ (at most ${READER_TOPIC_CAP} topics)`);
  places.forEach((p, i) => { units[i].topicRef = p.topicRef; });

  // Likely repeats, Kern, handles.
  const known = new Map((ctx.known ?? []).map((k) => [unitNameKey(k.name), k.id]));
  const sameAs = units.map((u) => (u.nameKey ? known.get(u.nameKey) ?? null : null));
  const ranks = kernRanks(units, sameAs, emphasis, ctx.kernCap);
  const handles = units.map((_, i) => `K${i + 1}`);
  let full = 0;
  const joined = units.map((u, i): JoinedUnit => {
    const kern = ranks[i].rank === "A";
    const depthFull = kern && full < (ctx.fullSlots ?? depth.fullPerLecture) && depth.fullKinds.includes(u.kind);
    if (depthFull) full++;
    if (u.kern && !kern) warnings.push(`unit ${u.name}: Kern proposed, over the cap — kept as a concept with facts`);
    return {
      handle: handles[i], topicRef: u.topicRef, name: u.name, kind: u.kind, family: familyOf(u.kind, u.precision),
      kern, tricky: u.tricky, tier: u.tier, precision: u.precision, setLike: u.setLike,
      rank: ranks[i].rank, tracked: false, cycleSize: ranks[i].cycleSize, depthFull, emphasis: emphasis[i],
      sourceId: located[i].sourceId, pageFrom: located[i].from, pageTo: located[i].to, pagesUnverified: located[i].unverified,
      anchor: u.anchor, ...alsoOf(u, located[i]), dependsOn: u.deps.map((d) => handles[d]), confusableWith: u.confusable.map((d) => handles[d]),
      sameAsId: sameAs[i], existing: u.existing, ...(u.goals.length ? { goals: u.goals } : {}),
    };
  });
  for (const u of joined) topics.find((t) => t.ref === u.topicRef)?.handles.push(u.handle);

  // Reader edges and repeat proposals.
  const edges: ReaderEdge[] = [];
  const pairs = new Set<string>();
  for (const u of joined) {
    for (const h of u.dependsOn) edges.push({ fromHandle: u.handle, toHandle: h, toConceptId: null, type: "DEPENDS_ON", basis: "reasoning", origin: "reader", status: "active" });
    for (const h of u.confusableWith) {
      const k = [u.handle, h].sort().join("|");
      if (pairs.has(k)) continue;
      pairs.add(k);
      edges.push({ fromHandle: u.handle, toHandle: h, toConceptId: null, type: "CONFUSED_WITH", basis: "reasoning", origin: "reader", status: "active" });
    }
    if (u.sameAsId) edges.push({ fromHandle: u.handle, toHandle: null, toConceptId: u.sameAsId, type: "SAME_AS", basis: "name", origin: "code", status: "proposed" });
  }

  // Figures, hints onto topics, argument per topic (the trusted skips are the emphasis pass's).
  const figures: JoinedFigure[] = [];
  for (const part of good) {
    for (const g of (part.reply as ReaderReply).figures) {
      const count = idx.count(part.sourceId);
      if (g.page === null || g.page < 1 || (count && g.page > count)) { warnings.push(`${part.key}: FIGURE ${g.key} page out of range — dropped`); continue; }
      const type = g.type.trim().toLowerCase();
      figures.push({
        sourceId: part.sourceId, page: g.page, type: FIGURE_TYPES.includes(type) ? type : "image", shows: fieldText(g.shows),
        handles: g.units.map((k) => unitOf.get(`${part.key}|${upperKey(k)}`)).filter((i): i is number => i !== undefined).map((i) => handles[i]),
        textInLayer: TEXT_IN_LAYER(g.textInLayer),
      });
    }
  }
  for (const h of hints) {
    const refs = new Set(h.units.map((i) => joined[i].topicRef));
    for (const t of topics) if (!refs.size || refs.has(t.ref)) t.examHints.push({ sourceId: h.sourceId, page: h.page, quote: h.quote });
  }
  const maps = good.map((p) => (p.reply as ReaderReply).map).filter((m): m is ReaderMapReply => m !== null);
  const steps = maps.flatMap((m) => m.argument.split("\n")).map(argumentStep).filter((s): s is ArgumentStep => s !== null);
  for (const t of topics) {
    const tu = joined.filter((u) => u.topicRef === t.ref);
    const mine = steps.filter((s) => !s.pages.length || s.pages.some((p) => tu.some((u) => p >= u.pageFrom && p <= u.pageTo)));
    t.argument = mine.length ? mine : steps;
  }
  const first = (f: (m: ReaderMapReply) => string) => maps.map((m) => fieldText(f(m))).find(Boolean) ?? "";
  // [P9h2, K4] A bench keeps a unit only with a page in its part's range (`ReaderJoin.kernBench`).
  const inPart = (i: number, p: ReaderPart) => (units[i].pageFrom === null && located[i].unverified)
    || (located[i].sourceId === p.sourceId && located[i].from <= p.pages[1] && located[i].to >= p.pages[0]);
  return {
    ok: true, failure: null,
    language: first((m) => m.materialLanguage), discipline: first((m) => m.discipline).toLowerCase(), subfield: first((m) => m.subfield),
    moduleFit: first((m) => m.moduleFit), notation: first((m) => m.notation).slice(0, 600),
    topics: topics.filter((t) => t.handles.length), units: joined, edges, figures, skips, uncovered,
    kernBench: proposals.map((b) => ({ part: b.part.key, handles: [...new Set(b.units.filter((i) => !sameAs[i] && inPart(i, b.part)).map((i) => handles[i]))] })), warnings,
  };
}
