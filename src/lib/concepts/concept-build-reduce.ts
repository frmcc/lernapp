/**
 * The builder reduce of the Konzept-Lernen team engine, pure (docs/concepts-knowledge.md, „Quellenbindung
 * (Code-Prüfungen)“, book §5.2.2 „Fact-level checks“, §5.2.5 „Builder“): every code check a
 * builder's FACT passes before it is stored — its unit, TYPE, FACET, TIER and field lengths, its
 * ANCHOR located on the page (`concept-anchor.ts › locateAnchor`), its slots covered by the
 * anchor's words (`› checkSlots`), content, framing, the figure path — then dedupe, sets, the
 * rooms of the call (over one: held for the upload's settle, `concept-settle.ts`, P9b), contrasts,
 * procedure variants, EMPTY facets, retries and repairs.
 *
 * Pure: no I/O. The builder reply comes as `concept-knowledge.ts › BuilderReply`; the stores write
 * what `reduceBuild` decides, row by row.
 */
import {
  FACT_TYPES, HIGH_RISK_TYPES, KIND_FACETS, isCoreFactOf, keySlotOf, personsOf, pictureRead, renderFact, type CardKind, type FactDraft, type FactType, type Tier,
} from "@/lib/concepts/concept-facts";
import {
  anchorAuthorGroups, checkSlots, fragmentAnchor, framedAnchor, isFigureAnchor, locateAnchorOrMiss, nearestHeading,
} from "@/lib/concepts/concept-anchor";
import { regionHeader } from "@/lib/concepts/concept-anchor-cells";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { wordSet, wordsCovered } from "@/lib/concepts/concept-graph";
import { unquote } from "@/lib/concepts/concept-blocks";
import { hasIllegible, transcriptWarningOf } from "@/lib/concepts/concept-transcribe";
import { orderedMisfits, overPositionCap, printedSetName, runningTitles, setStatusOf } from "@/lib/concepts/concept-set-name";
import { countsAsFigure, sparseBody } from "@/lib/concepts/concept-settle";
import { holdOverRooms } from "@/lib/concepts/concept-build-rooms";
import { definitionLinesOf, listMember } from "@/lib/concepts/concept-fact-rows";
import { directionOf, isOutlineFact, noContent, noCoreClaim, slotText, systemOf } from "@/lib/concepts/concept-fact-content";
import { dedupeFacts } from "@/lib/concepts/concept-fact-dedupe";
import { TYPE_FACETS, formsOf, mendReply, parentheticalOf, procedureVariants, valueFromForms } from "@/lib/concepts/concept-build-repairs";
import {
  fieldText, intsIn, isYes, kindOf, pageIndex, tierOf, topicsMatch, upperKey,
  type BuildContext, type BuildReduction, type BuiltContrast, type BuiltFact, type BuiltNewUnit, type BuiltProcedure, type BuiltSet,
  type BuilderReply, type KnowledgePage,
} from "@/lib/concepts/concept-knowledge";

// SECTIONS (grep "^// §"):
//   §1 Limits and tables · §2 The reduce · §3 Contrast features

// §1 Limits and tables

/** Field lengths a fact may not exceed (a longer slot is a paraphrase or a merged claim). */
export const FACT_FIELD_MAX = { subject: 80, relation: 60, value: 220, qualifier: 120 } as const;
/** A contrast's FEATURE at most. */
export const FEATURE_MAX_CHARS = 160;

/** The page a figure anchor names („[Abbildung S. 14: …]“). */
const FIGURE_PAGE_RE = /^\[\s*(?:Abbildung|Abb\.?|Grafik|Figure|Fig\.?)\s*(?:S\.|Seite|p\.|page)?\s*(\d+)/i;
/** Normalised words of a text as one string, for whole-word containment. */
const containsWords = (hay: string, needle: string): boolean => {
  const n = normalizeDe(needle);
  if (!n) return false;
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`).test(normalizeDe(hay));
};

interface UnitRef { id: string | null; newKey: string | null; key: string; name: string; kind: CardKind; kern: boolean; tier: Tier; emphasis: number; lectureId: string; sourceId: string; pageFrom: number; inCall: boolean }
/** A fact while the checks run: its reply order, its unit, why it was dropped (a failed code check
 *  earns a Kern unit its repair; a set cap or a duplicate does not), and whether it costs a tap. [P9h review
 *  P9H-COR-1] `picture`: code knew it was read from a picture before its anchor kind said so (`readFromPicture`). */
interface Working extends BuiltFact { order: number; unitRef: UnitRef; reason: "checks" | "cap" | "dup" | null; figureCap: boolean; outline: boolean; picture: boolean }

const live = (f: { status: string }) => f.status !== "dropped";
/** [P9h, decision 2] Was a fact read from a picture (`concept-facts.ts › pictureRead`: a transcript line, the figure path)?
 *  [review P9H-COR-1] Also when code knew it before the anchor kind was set: an anchor that names a figure or holds a
 *  transcript's illegible mark, a figure's labels stitched together (`Working.picture`). */
const readFromPicture = (f: Working): boolean => f.picture || pictureRead(f.anchorKind);

// §2 The reduce

/**
 * A builder reply through the code checks (book §5.2.2, §5.2.5): each FACT's unit, TYPE, FACET
 * (coerced from TYPE), TIER (a Kern unit's core facts T1), slots (unquoted, lengths); its ANCHOR
 * located (a miss drops it `anchor:<reason>`, never on an illegible mark), its slots covered by the
 * anchor's words (`checkSlots`), content (`noContent`), framing; the figure path only for a figure
 * anchor „[Abbildung S. 14: …]“, a textless or body-sparse page (anchor found or not) or a figure's
 * labels stitched into an anchor (`fragmentAnchor`) — a bullet beside a picture is text (SPEC-01),
 * a transcript line an `image` anchor (risk, P9b decision b); a soft slot reason marks it `risk`.
 * ACCEPT takes ALSO_CALLED only for a subject key; an example, a step, a set member (but [P9g] a definition
 * line) or [P9d] a fact on an outline line (`concept-fact-content.ts › isOutlineFact`) is never core, [P9h] nor one
 * read from a picture but a definition, an assumption or a formula (`isCoreFactOf`), [P9h3] nor a remark that only rates
 * its SUBJECT's weight, [P9h4] nor a count heading (`concept-fact-content.ts › noCoreClaim`). Then set membership
 * (when ordered, [P9h5, SYS10-8] a POS shared by alternatives, SET_MEMBERS_MAX and SIZE by distinct positions; ≥ 2 live members:
 * settled before dedupe, so a member its set loses never wins a dedupe as a member), dedupe (held
 * and tier-cap-dropped facts and A = B / B = A count, [P9d] one outline line one fact; across units the facet's owner keeps it, [P9h5,
 * X4 (a)] then the higher unit (a Kern, then the Reader tier), else the copy `preferCopy` ranks first, in the unit too — a stored copy that loses is `displaced`
 * unless settled, a set member in its own unit or no builder's any more: order-free, P9b), the sets' status (< SIZE
 * partial, < 2 dropped), the rooms, contrasts, procedure variants (a VARIANT_CUE in the cited
 * anchor), EMPTY facets. [P9d] A set's NAME is what its page prints (`concept-set-name.ts ›
 * printedSetName`, live-run Could 5); a builder NOTE doubting a transcript is a run warning
 * (`concept-transcribe.ts › transcriptWarningOf`); a body-sparse page's miss keeps `anchor:<reason>`
 * in its note on the figure path (Must 6).
 *
 * Rooms [P9b Must 1a]: a plain fact over its unit's, the call's, the taps', its tier's or [P9e Must 6] its gap
 * page's room is HELD (`cap_held`), never dropped: `concept-build-rooms.ts › holdOverRooms` [P9g split]. [P9e]
 * Repairs proposed by `concept-build-repairs.ts` (split brackets, escaped breaks, ALSO_CALLED as VALUE, a parenthesis).
 */
export function reduceBuild(reply: BuilderReply, ctx: BuildContext): BuildReduction {
  const warnings: string[] = [];
  const rejected: BuildReduction["rejected"] = [];
  const idx = pageIndex(ctx.pages);
  const byKey = new Map<string, UnitRef>();
  for (const u of ctx.units) if (u.key) byKey.set(upperKey(u.key), { ...u, newKey: null });

  // NEW_UNIT (gap mode only): never Kern; rank B when T1, else C.
  const newUnits: BuiltNewUnit[] = [];
  for (const n of reply.newUnits) {
    if (ctx.mode !== "gap") { warnings.push(`NEW_UNIT ${n.key} outside gap mode — ignored`); continue; }
    const name = fieldText(n.name);
    if (!name) { rejected.push({ key: n.key, reason: "new_unit_name" }); continue; }
    const { kind } = kindOf(n.kind);
    const tier = tierOf(n.tier) ?? "T2";
    const topic = ctx.topics?.find((t) => upperKey(t.key) === upperKey(n.topic) || (fieldText(n.topic) && topicsMatch(t.title, n.topic)));
    const range = intsIn(n.pages);
    const near = ctx.units.find((u) => range.length && range[0] >= u.pageFrom && range[0] <= u.pageTo) ?? ctx.units[0];
    const lectureId = topic?.lectureId ?? near?.lectureId ?? ctx.topics?.[0]?.lectureId ?? "";
    const sourceId = near?.sourceId ?? idx.sources[0] ?? "";
    const from = range.length ? Math.min(...range) : near?.pageFrom ?? 1;
    const built: BuiltNewUnit = { key: upperKey(n.key), name, kind, tier, rank: tier === "T1" ? "B" : "C", lectureId, sourceId, pageFrom: from, pageTo: range.length ? Math.max(...range) : from };
    newUnits.push(built);
    byKey.set(built.key, { id: null, newKey: built.key, key: built.key, name, kind, kern: false, tier, emphasis: 0, lectureId, sourceId, pageFrom: from, inCall: true });
  }
  const unitRefOf = (raw: string): UnitRef | null => byKey.get(upperKey(raw)) ?? null;

  const setReplies = new Map(reply.sets.map((s) => [upperKey(s.key), s]));
  const facts: Working[] = [];
  const namedUnits = new Set<string>();
  reply.facts.map((x) => mendReply(x, ctx.pages)).forEach((r, order) => {
    const key = upperKey(r.key);
    const unit = unitRefOf(r.unit);
    if (!unit) { rejected.push({ key, reason: `unknown unit ${r.unit || "?"}` }); return; }
    namedUnits.add(unit.key);
    if (ctx.mode === "units" && !unit.inCall) { rejected.push({ key, reason: `unit ${unit.key} is not one of the call's units` }); return; }
    const drop = (w: Working, note: string, reason: Working["reason"] = "checks") => { w.status = "dropped"; w.note = note; w.reason = reason; };

    let type = (r.type.trim().toLowerCase() as FactType);
    if (!(FACT_TYPES as readonly string[]).includes(type)) { warnings.push(`${key}: TYPE "${r.type}" unknown — property`); type = "property"; }
    const kindFacets = KIND_FACETS[unit.kind];
    let facet = r.facet.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const facetOk = kindFacets.includes(facet);
    if (!facetOk) facet = TYPE_FACETS[type].find((x) => kindFacets.includes(x)) ?? "";
    // [P9h5, X4 (b)] A Theory's classification is its typology, never its claim (core) — run 11's gap:0 (`concept-facts.ts › KIND_FACETS`).
    if (unit.kind === "Theory" && type === "classification") facet = "classification";
    const setReply = fieldText(r.set) ? setReplies.get(upperKey(r.set)) : undefined;
    // An example, a step or a set member is never core (P9b review); a member released below becomes core then (`recore`).
    // [P9h3, R4b] Nor a remark that only rates its SUBJECT's weight: run 8's p18 „ABO-System – ist – am wichtigsten“ (reader:0's
    // EMPHASIS line) was AB0's core claim, and its PARTLY drop bought a 2-call repair; [P9h4, SYS-2] nor a count heading (run 9's
    // p25 „AB0-System: 4 Blutgruppen“, forced to T1 as AB0's core). Both: `noCoreClaim`, the rule of every core side.
    const core = unit.kern && isCoreFactOf(unit.kind, { facet, type, setMember: !!setReply }) && !noCoreClaim({ type, facet, subject: r.subject, relation: r.relation, value: r.value, qualifier: r.qualifier });
    const asked: Tier = tierOf(r.tier) ?? (setReply ? tierOf(setReply.tier) : null) ?? unit.tier;
    const tier: Tier = core ? "T1" : asked;
    let anchor = unquote(r.anchor);
    // [P9e, Must 2b] An empty VALUE takes the ALSO_CALLED forms its anchor prints (`valueFromForms`).
    const named = valueFromForms({ type, value: slotText(r.value), alsoCalled: r.alsoCalled }, anchor);
    const subject = slotText(r.subject), relation = slotText(r.relation), value = named.value, qualifier = slotText(r.qualifier);
    const citedPage = r.page ?? unit.pageFrom;
    const draft: FactDraft = {
      unitKey: unit.key, facet, type, tier, subject, relation, value, qualifier, direction: directionOf(r.direction),
      system: systemOf(r.system, type), variant: null, keySlot: keySlotOf(type), persons: null, subjectFrom: "anchor",
      setKey: setReply ? upperKey(r.set) : null, pos: intsIn(r.pos)[0] ?? null,
      alsoCalled: [], page: citedPage, anchor,
    };
    const w: Working = {
      key, unitId: unit.id, newUnitKey: unit.newKey, replacesId: ctx.mode === "repair" ? ctx.repair?.[key] ?? null : null,
      draft, text: "", sourceId: unit.sourceId, lectureId: unit.lectureId, page: citedPage,
      anchorKind: "text", match: "exact", status: "anchored", note: null, risk: HIGH_RISK_TYPES.has(type), framed: false, core, accept: [],
      order, unitRef: unit, reason: null, figureCap: false, outline: false, picture: false,
    };
    facts.push(w);
    // [P9h, decision 2] A fact read from a picture (a transcript line, the figure path) is core only by its TYPE (`concept-facts.ts ›
    // PICTURE_CORE_TYPES`): a chart cell, a label or a flowchart box keeps its asked tier — before any check that can drop it, so
    // the drop asks no repair (runs 5 and 6 forced Anämien's p52 lab cell to T1 as its core). `read` [review P9H-COR-1]: code
    // knows the picture before the anchor kind says so (`readFromPicture`) — a figure anchor or a transcript's illegible mark
    // here, a figure's stitched labels before the slot checks; `recore` reads the same flag.
    const pictureCore = (read = false) => {
      if (read) w.picture = true;
      if (w.core && !isCoreFactOf(unit.kind, { facet, type, setMember: false, pictureRead: readFromPicture(w) })) { w.core = false; draft.tier = asked; }
    };
    pictureCore(isFigureAnchor(anchor) || hasIllegible(anchor));
    if (!facet) return drop(w, `facet:${r.facet || "-"}`);
    if (!subject) return drop(w, "subject_missing");
    if (subject.length > FACT_FIELD_MAX.subject || relation.length > FACT_FIELD_MAX.relation || value.length > FACT_FIELD_MAX.value || qualifier.length > FACT_FIELD_MAX.qualifier) return drop(w, "field_length");
    if (!anchor) return drop(w, "anchor_missing");

    const figurePath = { status: "figure_pending", anchorKind: "figure", match: "figure", risk: true, figureCap: true } as const;
    if (isFigureAnchor(anchor)) {
      const printed = intsIn(FIGURE_PAGE_RE.exec(anchor)?.[1])[0] ?? citedPage;
      w.page = Math.min(Math.max(1, printed), idx.count(unit.sourceId) || printed);
      Object.assign(w, figurePath);
    } else if (hasIllegible(anchor)) {
      return drop(w, "anchor:illegible");
    } else {
      const located = locateAnchorOrMiss(anchor, ctx.pages, { sourceId: unit.sourceId, page: citedPage });
      if ("miss" in located) {
        // A body the slide prints as a picture: his tap (P9b Should 2), else the locator's reason (Must 4).
        if (sparseBody(idx.get(unit.sourceId, citedPage))) Object.assign(w, figurePath, { note: `anchor:${located.miss}` });
        else return drop(w, `anchor:${located.miss}`);
      } else {
        const hit = located;
        const page = idx.get(hit.sourceId, hit.page) as KnowledgePage;
        Object.assign(w, { sourceId: hit.sourceId, page: hit.page, match: hit.level, anchorKind: hit.fromImage ? "image" : hit.level === "table_row" ? "table_row" : "text" });
        if (hit.fromImage) w.risk = true;
        // A cell-wise anchor's slots are read against its logical row (`concept-anchor-cells.ts › cellRowHit`),
        // a table row's words against its own table's header.
        const inRow = hit.level === "table_row" && hit.row !== undefined;
        const tableRow = inRow ? hit.cells ?? page.tableText.split("\n")[hit.row!] : undefined;
        const tableHeader = inRow ? regionHeader(page, hit.row!) ?? undefined : undefined;
        const heading = nearestHeading(anchor, page);
        const slotCtx = { names: ctx.names, pageText: page.text, pageTitle: page.title, heading, tableRow, tableHeader, tableText: page.tableText };
        // [P9e, Should 3] A list line's parenthetical is its member's content ([P9f] a category's members its VALUE), kept when the repair passes.
        const wide = hit.level === "exact" ? parentheticalOf(draft, anchor, page.text, reply.facts) : null;
        if (wide && wide.qualifier.length <= FACT_FIELD_MAX.qualifier && checkSlots({ ...draft, ...wide }, wide.anchor, slotCtx).ok) {
          Object.assign(draft, wide);
          anchor = wide.anchor;
        }
        // [P9d, Must 3] A fact on an outline line „<Kategorie>: X“ is never core: the Kern waits for a real definition (no repair).
        if (isOutlineFact(draft, page)) { w.outline = true; if (w.core) { w.core = false; draft.tier = asked; } }
        // The figure path: a textless page, or a figure's labels stitched into an anchor (never a transcript line) — known before
        // the slot checks [review P9H-COR-1], so a cell of it they drop asks no repair.
        const figured = !hit.fromImage && (page.textless || (page.figureHeavy && hit.level !== "table_row" && fragmentAnchor(anchor, page)));
        pictureCore(figured);
        const check = checkSlots(draft, anchor, slotCtx);
        // [2026-11-06] A missing slot word is the verifier's only where the verifier reads the fact: never on the figure path
        // or under a flat table read, both of which the night confirms by code (`concept-tracking.ts › trustFigureFacts`).
        const unread = (figured || check.reasons.some((x) => x.code === "table_unconfirmed")) && check.reasons.some((x) => x.code === "slot_word_missing");
        if (!check.ok || unread) return drop(w, `slots:${check.reasons.map((x) => x.code + (x.detail ? `:${x.detail}` : "")).join(",")}`);
        if (noContent(draft, anchor, page, heading)) return drop(w, "no_content");
        draft.subjectFrom = check.subjectFrom;
        // A soft reason (direction ambiguous, a flat table read) leaves the fact to the verifier:
        // `risk` keeps it from being taught on code checks alone (`isTeachable`).
        if (!check.teachableByCode) { w.risk = true; w.note = check.reasons.map((x) => x.code).join(","); }
        if (framedAnchor(anchor, page)) { w.framed = true; w.risk = true; }
        if (figured) Object.assign(w, { status: "figure_pending", anchorKind: "figure", risk: true, figureCap: countsAsFigure(anchor, page) });
      }
    }
    pictureCore();
    draft.page = w.page;
    if (type === "attribution") draft.persons = personsOf(draft.subject, anchorAuthorGroups(anchor, ctx.names));
    draft.alsoCalled = formsOf(named.alsoCalled).filter((form) => ctx.pages.some((p) => containsWords(`${p.text}\n${p.tableText}`, form)));
    // ALSO_CALLED names the SUBJECT: an accepted answer only for a subject key; a value key keeps the
    // forms as subject aliases its cue may name (P9b Must 8).
    const keyText = draft.keySlot === "subject" ? draft.subject : draft.value;
    const forms = draft.keySlot === "subject" ? [keyText, ...draft.alsoCalled] : [keyText];
    w.accept = [...new Set(forms.filter(Boolean))].map((form, i) => ({ form, origin: i === 0 && form === keyText ? "key" : "page" }));
  });

  // Sets, membership first (P9b review: before dedupe, so a member that its set loses never wins a
  // dedupe as a set member): the set's unit and name, members of that unit, valid POS (alternatives share one) when ordered,
  // SET_MEMBERS_MAX, ≥ 2 live members; a released member is plain (and core when its facet is), [P9g, Must 3; call 1] so is
  // for the core rule a line of a set of definition lines (`concept-fact-rows.ts › definitionLinesOf`, rule 11's set). [P9h3, R4b]
  // `recore` never makes an importance remark [P9h4] or a count heading core: it re-reads every plain fact, so run 8's p18 would be core again here.
  const unitIdOf = (f: Working) => f.unitId ?? `new:${f.newUnitKey}`;
  const release = (fs: readonly Working[]) => fs.forEach((f) => { f.draft.setKey = null; f.draft.pos = null; });
  const recore = () => {
    const lines = definitionLinesOf(facts.filter(live).map((f) => ({ ...f.draft, setId: f.draft.setKey })));
    for (const f of facts) {
      if (f.core || f.outline || listMember({ setId: f.draft.setKey }, lines) || !f.unitRef.kern || noCoreClaim(f.draft)
        || !isCoreFactOf(f.unitRef.kind, { facet: f.draft.facet, type: f.draft.type, setMember: false, pictureRead: readFromPicture(f) })) continue;
      f.core = true; f.draft.tier = "T1";
    }
  };
  for (const f of facts) if (f.draft.setKey && !setReplies.has(f.draft.setKey)) release([f]);
  const planned: { s: BuilderReply["sets"][number]; key: string; unit: UnitRef; ordered: boolean; size: number; inSet: Working[] }[] = [];
  for (const s of reply.sets) {
    const key = upperKey(s.key);
    const unit = unitRefOf(s.unit);
    const members = facts.filter((f) => f.draft.setKey === key);
    if (!unit || !fieldText(s.name)) { rejected.push({ key, reason: unit ? "set_name" : `unknown unit ${s.unit || "?"}` }); release(members); continue; }
    const ordered = isYes(s.ordered);
    const mine = members.filter((f) => unitIdOf(f) === (unit.id ?? `new:${unit.newKey}`));
    release(members.filter((f) => !mine.includes(f)));
    const size = Math.max(intsIn(s.size)[0] ?? mine.length, 1);
    // A POS invalid or [P9f review] against its page's line order leaves (`concept-set-name.ts › orderedMisfits`); [P9h5] the cap counts positions.
    if (ordered) {
      const o = orderedMisfits(key, mine, size, (sourceId, page) => idx.get(sourceId, page)?.text);
      warnings.push(...o.warnings);
      release(o.leave);
    }
    const inSet = mine.filter((f) => f.draft.setKey === key).sort((a, b) => (a.draft.pos ?? 0) - (b.draft.pos ?? 0) || a.order - b.order);
    overPositionCap(inSet.filter(live), ctx.caps.setMembersMax, ordered).forEach((f) => { f.status = "dropped"; f.note = "cap_set"; f.reason = "cap"; });
    if (inSet.filter(live).length < 2) release(inSet);
    planned.push({ s, key, unit, ordered, size, inSet });
  }
  recore();

  // Dedupe (P9b: order-free; `concept-fact-dedupe.ts › dedupeFacts`).
  for (const f of facts) f.text = renderFact(f.draft);
  const { references, displaced, gone } = dedupeFacts(facts, ctx.existing, ctx.units, (f, note) => { f.status = "dropped"; f.note = note; f.reason = "dup"; }, ctx.pages);

  // Sets after dedupe: < 2 live members dropped (released), < SIZE partial ([P9h5] ordered: not exactly positions 1…SIZE).
  const sets: BuiltSet[] = [], running = runningTitles(ctx.pages);   // [P9h5 review, FID-6] never a running title for a list
  for (const { s, key, unit, ordered, size, inSet } of planned) {
    const survivors = inSet.filter((f) => live(f) && f.draft.setKey === key);
    const tier = tierOf(s.tier) ?? unit.tier;
    const status: BuiltSet["status"] = setStatusOf(survivors, size, ordered);
    if (status === "dropped") release(inSet);
    const asked = fieldText(s.name);
    const name = status === "dropped" ? asked : printedSetName(asked, survivors.map((f) => ({ anchor: f.draft.anchor, subject: f.draft.subject, page: idx.get(f.sourceId, f.page) })), unit.name, running);
    if (name !== asked) warnings.push(`SET ${key}: name "${asked}" ${running.has(normalizeDe(asked).trim()) ? "is a running title" : "not printed on its page"} — named "${name}"`);
    for (const f of inSet) if (f.draft.setKey) f.text = renderFact({ ...f.draft, setName: name, pos: ordered ? f.draft.pos : null });
    sets.push({
      key, unitId: unit.id, newUnitKey: unit.newKey, name, ordered, tier, size, status,
      memberKeys: status === "dropped" ? [] : survivors.map((f) => f.key), page: survivors[0]?.page ?? null, anchor: survivors[0]?.draft.anchor ?? null,
    });
  }
  recore();

  // Rooms (P9b Must 1a): over one, the fact is held for the upload's settle, never dropped here (`concept-build-rooms.ts`).
  holdOverRooms(facts, sets, ctx, gone);

  // Contrasts (a held fact may be cited: the card shows a contrast only once every cited fact is verified).
  const liveByKey = new Map(facts.filter(live).map((f) => [f.key, f]));
  const contrasts: BuiltContrast[] = [];
  for (const c of reply.contrasts) {
    const key = upperKey(c.key);
    const a = unitRefOf(c.unitA), b = unitRefOf(c.unitB);
    if (!a || !b || a === b) { rejected.push({ key, reason: "contrast_units" }); continue; }
    if (ctx.mode === "units" && !a.inCall && !b.inCall) { rejected.push({ key, reason: "contrast_outside_call" }); continue; }
    if (!a.id || !b.id) { rejected.push({ key, reason: "contrast_new_unit" }); continue; }
    const side = (keys: string[], u: UnitRef) => keys.map(upperKey).filter((k) => liveByKey.get(k)?.unitRef === u);
    const factKeysA = side(c.factsA, a);
    const factKeysB = c.factsB ? side(c.factsB, b) : [];
    if (!factKeysA.length && !factKeysB.length) { rejected.push({ key, reason: "contrast_no_facts" }); continue; }
    // UNIT_B outside the call has no facts here: code fills B's core facts at unit completion.
    const fillB = c.factsB === null || (!factKeysB.length && !b.inCall);
    let feature = fieldText(c.feature);
    let note: string | null = null;
    if (feature.length > FEATURE_MAX_CHARS) { feature = ""; note = "feature_length"; }
    else if (!fillB && feature && !contrastFeatureOk(feature, [...factKeysA, ...factKeysB].map((k) => (liveByKey.get(k) as Working).text))) { feature = ""; note = "feature_words"; }
    contrasts.push({ key, unitA: a.id, unitB: b.id, factKeysA, factKeysB, feature, fillB, note });
  }

  // Procedure variants: key and value known, the cited fact live and its anchor a VARIANT_CUE.
  const procedures: BuiltProcedure[] = [];
  for (const p of reply.procs) {
    const unit = unitRefOf(p.unit);
    if (!unit?.id) { rejected.push({ key: upperKey(p.key), reason: "proc_unit" }); continue; }
    const variants = procedureVariants(p, (k) => { const f = liveByKey.get(k); return f?.unitRef === unit ? f : undefined; }, warnings);
    procedures.push({ key: upperKey(p.key), unitId: unit.id, variants, workedExamplePages: [...new Set(intsIn(p.workedExamplePages))].sort((x, y) => x - y) });
  }

  // EMPTY facets, retries, repairs.
  const empty: BuildReduction["empty"] = [];
  const withEmpty = new Set<string>();
  for (const s of reply.statuses) {
    const doubt = transcriptWarningOf(s.note);
    if (doubt) warnings.push(`${upperKey(s.key)}: ${doubt}`);
    const unit = unitRefOf(s.key);
    if (!unit?.id) continue;
    const facets = s.empty.map((x) => x.trim().toLowerCase().replace(/[\s-]+/g, "_")).filter((x) => KIND_FACETS[unit.kind].includes(x));
    if (facets.length) withEmpty.add(unit.key);
    empty.push({ unitId: unit.id, facets: [...new Set(facets)], note: fieldText(s.note) });
  }
  const retryUnitKeys = ctx.mode === "units"
    ? ctx.units.filter((u) => u.inCall && u.key && !namedUnits.has(upperKey(u.key)) && !withEmpty.has(upperKey(u.key))).map((u) => upperKey(u.key))
    : [];
  const repairUnits: BuildReduction["repairUnits"] = [];
  if (ctx.mode === "units") {
    for (const f of facts) {
      if (!f.core || f.reason !== "checks" || !f.unitId || ctx.repairedUnitIds?.has(f.unitId)) continue;
      const entry = repairUnits.find((r) => r.unitId === f.unitId);
      if (entry) entry.factKeys.push(f.key); else repairUnits.push({ unitId: f.unitId, factKeys: [f.key] });
    }
  }
  const out = facts.map((f): BuiltFact => ({
    key: f.key, unitId: f.unitId, newUnitKey: f.newUnitKey, replacesId: f.replacesId, draft: f.draft, text: f.text, sourceId: f.sourceId,
    lectureId: f.lectureId, page: f.page, anchorKind: f.anchorKind, match: f.match, status: f.status, note: f.note, risk: f.risk, framed: f.framed,
    core: f.core, accept: f.accept,
  }));
  return { facts: out, sets, contrasts, procedures, newUnits, empty, references, displaced, retryUnitKeys, repairUnits, rejected, warnings };
}

// §3 Contrast features

/** A FEATURE uses only its cited facts' words (+ contrast connectives) and ≤ 160 chars. */
export function contrastFeatureOk(feature: string, citedTexts: readonly string[]): boolean {
  if (feature.length > FEATURE_MAX_CHARS) return false;
  const allowed = new Set<string>();
  for (const t of citedTexts) for (const tok of wordSet(t)) allowed.add(tok);
  return wordsCovered(feature, allowed);
}
