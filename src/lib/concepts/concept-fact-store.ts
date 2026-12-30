/**
 * The fact store of the Konzept-Lernen team engine (docs/concepts-team.md, book §5.2.5, §5.5): a
 * builder's facts, sets, procedures and contrasts (`commitFacts`), the verifier's verdicts
 * (`applyVerdicts`) and a unit's typed card revision with its memory units (`commitCardRevision`).
 * A third of the knowledge store split along the size cap (`concept-knowledge-store.ts`: sources,
 * K1, cited pages; `concept-upload-store.ts`: reads, coverage, cleanup); only this third reaches
 * the memory store (`introduceUnits`, the dates' writer), handing it the list
 * `concept-fact-rows.ts › memoryUnitsOf` builds.
 *
 * Row by row, P2002 = already there (D43), CAS on `version` (facts) or `cardRev` (the card
 * pointer), never `$transaction` (root rule 5); every query scoped to the user, a vanished unit
 * skipped. Code checks first, the verifier second: a card shows teachable facts only. Team code
 * never writes a ladder column; Kern depth stays 0 at commit (errata P3b 4).
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { KIND_FACETS, moduleCodeOf, type CardKind, type EdgeType, type FactStatus, type Tier, type TypedCard } from "@/lib/concepts/concept-facts";
import { nextHandles, unitBuildState, type BuildReduction } from "@/lib/concepts/concept-knowledge";
import type { VerifyReduction } from "@/lib/concepts/concept-verify";
import { orientEdge } from "@/lib/concepts/concept-graph";
import { placeNewUnits } from "@/lib/concepts/concept-new-units";
import { legacyCardOf, parseTypedCard, renderTypedCard, serializeTypedCard, toRenderedFact, type RenderedFact } from "@/lib/concepts/concept-typed-card";
import { introduceUnits, pairKeyOf, type IntroduceResult } from "@/lib/concepts/concept-memory-store";
import { memoryUnitsOf } from "@/lib/concepts/concept-fact-rows";
import { kernCoreReady, reconcileSetRows } from "@/lib/concepts/concept-row-reconcile";
import { commitEdges, edgeKey, fillContrastSides, type EdgeWrite } from "@/lib/concepts/concept-graph-store";
import { k1Of } from "@/lib/concepts/concept-knowledge-store";

// SECTIONS (grep "^// §"):
//   §1 Shared · §2 Facts · §3 Verdicts · §4 Card revisions

// §1 Shared

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};
const asTier = (t: string | null | undefined): Tier => (t === "T1" || t === "T3" ? t : "T2");
const asKind = (k: string | null | undefined): CardKind => ((Object.keys(KIND_FACETS) as string[]).includes(k ?? "") ? (k as CardKind) : "Definition");

// §2 Facts

export interface FactCommit {
  /** Model key (F…) → the stored fact, for every fact written or found (dropped ones included). */
  factIds: Map<string, string>;
  /** NEW_UNIT key → the unit created, or the upload's unit of that name. */
  newUnitIds: Map<string, string>;
  setIds: Map<string, string>;
  /** Contrast key → its CONFUSED_WITH edge: the verifier's `contrastId`. */
  contrastIds: Map<string, string>;
  procedureIds: Map<string, string>;
  created: { units: number; facts: number; sets: number; procedures: number; contrasts: number };
  warnings: string[];
}
type UnitRow = { id: string; lectureId: string; moduleCode: string; handle: string; name: string };
const UNIT_SELECT = { id: true, lectureId: true, moduleCode: true, handle: true, name: true } as const;
/** A builder duplicate the reducer dropped: „duplicate“ (inside the unit) or „duplicate_of:<key|id>“. */
const DUP_NOTE = /^duplicate(?:_of:(.+))?$/;

/**
 * A builder task's reduction as rows (book §5.2.5 „Builder“): a gap build's NEW_UNITs (rank B/C,
 * never Kern; a name the upload already has maps onto that unit: `concept-new-units.ts ›
 * placeNewUnits`), sets, facts (handles F… per
 * unit; a repair record rewrites the fact it names by CAS), procedures (one per unit: a later
 * build adds variants) and contrasts (a CONFUSED_WITH edge, origin builder, over the Reader's
 * partner edge when there is one). A duplicate the reducer dropped is stored `duplicate` with
 * `dupOfId`; when another unit's card shows it (`shown_by`, `evidence`) it keeps that facet, so
 * `commitCardRevision` renders the owner's fact there. Idempotent: a re-run of the same task
 * finds its facts by (unit, facet, anchor, text) and its sets and procedures by task.
 */
export async function commitFacts(userId: string, task: { runId: string; taskId: string }, red: BuildReduction): Promise<FactCommit> {
  const out: FactCommit = {
    factIds: new Map(), newUnitIds: new Map(), setIds: new Map(), contrastIds: new Map(), procedureIds: new Map(),
    created: { units: 0, facts: 0, sets: 0, procedures: 0, contrasts: 0 }, warnings: [],
  };
  const named = [...red.facts, ...red.sets].map((x) => x.unitId).filter((id): id is string => !!id);
  const ids = [...new Set([...named, ...red.procedures.map((p) => p.unitId), ...red.contrasts.flatMap((c) => [c.unitA, c.unitB])])];
  const units = new Map<string, UnitRow>((await prisma.concept.findMany({ where: { userId, id: { in: ids }, mergedIntoId: null }, select: UNIT_SELECT })).map((u) => [u.id, u]));

  // A gap build's NEW_UNITs onto the upload (`concept-new-units.ts`: a ladder concept no Nachbauen join mapped enters the build).
  const placed = await placeNewUnits(userId, task.runId, red.newUnits);
  for (const u of placed.units) units.set(u.id, u);
  out.newUnitIds = placed.ids; out.created.units = placed.created; out.warnings.push(...placed.warnings);
  const unitOf = (unitId: string | null, newKey: string | null) => (unitId ? units.get(unitId) : newKey ? units.get(out.newUnitIds.get(newKey) ?? "") : undefined);
  const conceptIds = [...units.keys()];

  const sets = await prisma.conceptFactSet.findMany({ where: { userId, conceptId: { in: conceptIds } }, select: { id: true, conceptId: true, handle: true, name: true, runId: true } });
  for (const s of red.sets) {
    const unit = unitOf(s.unitId, s.newUnitKey);
    if (!unit) { out.warnings.push(`SET ${s.key}: its unit is gone`); continue; }
    if (s.status === "dropped") continue;
    const had = sets.find((x) => x.conceptId === unit.id && x.runId === task.runId && x.name === s.name);
    if (had) { out.setIds.set(s.key, had.id); continue; }
    const [handle] = nextHandles(sets.filter((x) => x.conceptId === unit.id).map((x) => x.handle), "S", 1);
    const row = await prisma.conceptFactSet.create({
      data: { userId, conceptId: unit.id, lectureId: unit.lectureId, runId: task.runId, handle, name: s.name, ordered: s.ordered, tier: s.tier, size: s.size, status: s.status, page: s.page, anchor: s.anchor },
      select: { id: true, conceptId: true, handle: true, name: true, runId: true },
    });
    sets.push(row); out.setIds.set(s.key, row.id); out.created.sets++;
  }

  const stored = await prisma.conceptFact.findMany({ where: { userId, conceptId: { in: conceptIds } }, select: { id: true, conceptId: true, handle: true, buildTaskId: true, facet: true, anchor: true, text: true } });
  const handles = new Map<string, string[]>();
  for (const f of stored) handles.set(f.conceptId, [...(handles.get(f.conceptId) ?? []), f.handle]);
  const sameKey = (conceptId: string, facet: string, anchor: string, text: string) => `${conceptId}|${facet}|${anchor}|${text}`;
  const mine = new Map(stored.filter((f) => f.buildTaskId === task.taskId).map((f) => [sameKey(f.conceptId, f.facet, f.anchor, f.text), f.id]));
  const storedIds = new Set(stored.map((f) => f.id));
  // A reference: the dropped duplicate of a unit whose card shows the owner's fact.
  const refFacet = new Map<string, string>();
  for (const r of red.references) {
    const loser = red.facts.find((f) => f.unitId === r.unitId && f.note === `duplicate_of:${r.factId ?? r.factKey}`);
    if (loser) refFacet.set(loser.key, r.facet);
  }
  const isDup = (f: BuildReduction["facts"][number]) => f.status === "dropped" && DUP_NOTE.test(f.note ?? "");
  const ordered = [...red.facts.filter((f) => !isDup(f)), ...red.facts.filter(isDup)];
  for (const f of ordered) {
    const unit = unitOf(f.unitId, f.newUnitKey);
    if (!unit) { out.warnings.push(`FACT ${f.key}: its unit is gone`); continue; }
    const d = f.draft;
    const facet = refFacet.get(f.key) ?? d.facet;
    const found = mine.get(sameKey(unit.id, facet, d.anchor, f.text));
    if (found) { out.factIds.set(f.key, found); continue; }
    const target = isDup(f) ? DUP_NOTE.exec(f.note ?? "")?.[1] : undefined;
    const dupOfId = target ? out.factIds.get(target) ?? (storedIds.has(target) ? target : null) : null;
    const setId = d.setKey ? out.setIds.get(d.setKey) ?? null : null;
    const data = {
      lectureId: f.lectureId || unit.lectureId, moduleCode: unit.moduleCode, sourceId: f.sourceId || null, runId: task.runId,
      ordinal: red.facts.indexOf(f), type: d.type, facet, tier: d.tier, subject: d.subject, relation: d.relation, value: d.value, qualifier: d.qualifier,
      direction: d.direction, system: d.system, variant: d.variant, setId, setPos: setId ? d.pos : null, alsoCalled: JSON.stringify(d.alsoCalled),
      keySlot: d.keySlot, persons: JSON.stringify(d.persons ?? {}), subjectFrom: d.subjectFrom, accept: JSON.stringify(f.accept), text: f.text,
      anchor: d.anchor, page: f.page, anchorKind: f.anchorKind, match: f.match, status: isDup(f) ? "duplicate" : f.status,
      risk: f.risk, framed: f.framed, note: f.note, dupOfId, buildTaskId: task.taskId,
    };
    if (f.replacesId) {
      const old = await prisma.conceptFact.findFirst({ where: { id: f.replacesId, userId, conceptId: unit.id }, select: { version: true } });
      const res = old ? await prisma.conceptFact.updateMany({
        where: { id: f.replacesId, userId, version: old.version },
        data: { ...data, verifiedBy: null, verifyQuote: null, verifyTaskId: null, version: { increment: 1 } },
      }) : { count: 0 };
      if (res.count) { out.factIds.set(f.key, f.replacesId); continue; }
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const [handle] = nextHandles(handles.get(unit.id) ?? [], "F", 1);
      handles.set(unit.id, [...(handles.get(unit.id) ?? []), handle]);
      try {
        const row = await prisma.conceptFact.create({ data: { userId, conceptId: unit.id, handle, ...data }, select: { id: true } });
        out.factIds.set(f.key, row.id); out.created.facts++;
        break;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;   // a concurrent writer took the handle: the next one
        if (attempt === 2) out.warnings.push(`FACT ${f.key}: no free handle after 3 tries`);
      }
    }
  }

  for (const p of red.procedures) {
    const unit = units.get(p.unitId);
    if (!unit) continue;
    const variants: Record<string, { value: string; factId: string }> = {};
    for (const [k, v] of Object.entries(p.variants)) { const id = out.factIds.get(v.factKey); if (id) variants[k] = { value: v.value, factId: id }; }
    const had = await prisma.conceptProcedure.findFirst({ where: { userId, conceptId: unit.id, status: "active" }, orderBy: { createdAt: "asc" } });
    if (had) {
      const merged = { ...variants, ...json<Record<string, { value: string; factId: string }>>(had.variants, {}) };
      const pages = [...new Set([...json<number[]>(had.workedExamplePages, []), ...p.workedExamplePages])].sort((a, b) => a - b);
      await prisma.conceptProcedure.updateMany({ where: { id: had.id, userId }, data: { variants: JSON.stringify(merged), workedExamplePages: JSON.stringify(pages) } });
      out.procedureIds.set(p.key, had.id);
      continue;
    }
    const taken = await prisma.conceptProcedure.findMany({ where: { conceptId: unit.id }, select: { handle: true } });
    const row = await prisma.conceptProcedure.create({
      data: {
        userId, conceptId: unit.id, handle: nextHandles(taken.map((x) => x.handle), "P", 1)[0], variants: JSON.stringify(variants),
        workedExamplePages: JSON.stringify(p.workedExamplePages), builtBy: task.taskId, status: "active",
      },
      select: { id: true },
    });
    out.procedureIds.set(p.key, row.id); out.created.procedures++;
  }

  const contrasts = red.contrasts.filter((c) => units.has(c.unitA) && units.has(c.unitB));
  const edges = await commitEdges(userId, contrasts.map((c): EdgeWrite => ({
    fromId: c.unitA, toId: c.unitB, type: "CONFUSED_WITH", basis: "builder", origin: "builder", status: "active", feature: c.feature,
    factIds: [...c.factKeysA, ...c.factKeysB].map((k) => out.factIds.get(k)).filter((id): id is string => !!id),
    sourceLectureId: units.get(c.unitA)?.lectureId ?? null, taskId: task.taskId,
  })));
  for (const c of contrasts) {
    const o = orientEdge("CONFUSED_WITH", c.unitA, c.unitB);
    const id = edges.ids.get(edgeKey(o.fromId, o.toId, "CONFUSED_WITH"));
    if (id) out.contrastIds.set(c.key, id);
  }
  out.created.contrasts = edges.created + edges.updated;
  return out;
}

// §3 Verdicts

/** Statuses a model verdict never moves: a merge's, an appeal's or his own decision. */
const HELD: ReadonlySet<string> = new Set(["retired", "duplicate", "conflicted", "suspended"]);

/**
 * A verify task's verdicts (book §5.2.5 „Verifier“) onto the facts by CAS on `version`, with
 * `verifyTaskId` (a fact he confirmed, or one a merge or appeal holds, is left alone); a
 * derivation SUPPORTED makes its builder contrast `basis source`, else FEATURE is blanked.
 */
export async function applyVerdicts(userId: string, taskId: string, red: Pick<VerifyReduction, "facts" | "contrasts">): Promise<{ facts: number; contrasts: number; skipped: number }> {
  const out = { facts: 0, contrasts: 0, skipped: 0 };
  for (const u of red.facts) {
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const row = await prisma.conceptFact.findFirst({ where: { id: u.factId, userId }, select: { version: true, status: true, verifiedBy: true } });
      if (!row || HELD.has(row.status) || row.verifiedBy === "student") break;
      const res = await prisma.conceptFact.updateMany({
        where: { id: u.factId, userId, version: row.version },
        data: { status: u.status, verifiedBy: u.verifiedBy, verifyQuote: u.verifyQuote, note: u.note, verifyTaskId: taskId, version: { increment: 1 } },
      });
      done = res.count > 0;
    }
    if (done) out.facts++; else out.skipped++;
  }
  for (const c of red.contrasts) {
    const res = await prisma.conceptEdge.updateMany({
      where: { id: c.contrastId, userId, origin: "builder" },
      data: c.teachable ? { basis: "source" } : { basis: "reasoning", ...(c.blankFeature ? { feature: "" } : {}) },
    });
    if (res.count) out.contrasts++; else out.skipped++;
  }
  return out;
}

// §4 Card revisions

/** Why a card got a new revision (`ConceptCardRevision.reason`). */
export type CardRevisionReason = "build" | "repair" | "merge" | "appeal" | "fix" | "backfill";
export interface CardCommit {
  conceptId: string; rev: number;
  /** False: that revision already existed (a unit's build commit repeated, or this task's revision). */
  created: boolean;
  buildState: "built" | "empty"; card: TypedCard;
  /** The memory units handed to `introduceUnits` (null when nothing was committed). */
  introduced: IntroduceResult | null;
}

/** Facts a card lists: taught, pending or waiting (never dropped, repeated or replaced ones). */
export const CARD_FACT: FactStatus[] = ["anchored", "verified", "figure_pending", "unverified", "conflicted", "suspended"];
/** Facets through which a card shows another unit's fact (the builder reducer's references). */
const REFERENCE_FACETS = ["shown_by", "evidence"];
/** Edge states a card lists under „siehe auch“ (a proposal or a rejected merge is no neighbour). */
const SEE_ALSO: ReadonlySet<string> = new Set(["active", "accepted", "applied"]);
/** Located pages a card carries at most (from the unit's range). */
const CARD_PAGES_MAX = 12;
const FACT_CARD_SELECT = {
  id: true, conceptId: true, lectureId: true, sourceId: true, text: true, page: true, anchor: true, facet: true, tier: true, status: true,
  type: true, match: true, framed: true, risk: true, muted: true, setId: true, setPos: true, dupOfId: true, subject: true, relation: true, value: true, keySlot: true,
  anchorKind: true, qualifier: true,
} as const;
const idsOf = (text: string): string[] => json<unknown[]>(text, []).map(String);

/** The unit its card commit and row step read. */
const cardUnit = (userId: string, conceptId: string) => prisma.concept.findFirst({
  where: { id: conceptId, userId, mergedIntoId: null },
  select: {
    id: true, handle: true, name: true, cardKind: true, tier: true, kern: true, lane: true, card: true, cardRev: true, buildState: true,
    lectureId: true, semester: true, subjectMain: true, moduleCode: true, pageFrom: true, pageTo: true,
    lecture: { select: { language: true, uploadId: true, coverage: true } },
  },
});
type CardUnit = NonNullable<Awaited<ReturnType<typeof cardUnit>>>;

/**
 * A unit's typed card revision (book §5.2.5 „Unit complete“; merge, appeal, fix, backfill later):
 * rendered by code from its facts (a reference facet shows the owning unit's fact), teachable
 * sets, builder contrasts (teachable only with source basis and verified facts cited from both
 * sides), active procedure, located pages and graph neighbours; stored as rev cardRev + 1, then
 * the pointer moves by CAS on `cardRev` with `buildState` built|empty and, for a team unit only,
 * the v1 projection `legacyCardOf` in `Concept.card` (partner handles kept). Then its memory units
 * (`unitRows`). Idempotent: `build` once per unit, any reason once per task — a revision already stored (a
 * repeat, a concurrent commit, a crash between the steps) is finished, never skipped: pointer
 * CAS, then `introduceUnits`. Null: gone, merged, not his.
 */
export async function commitCardRevision(
  userId: string, conceptId: string, reason: CardRevisionReason, taskId?: string | null, now: Date = new Date(), note = "",
): Promise<CardCommit | null> {
  const unit = await cardUnit(userId, conceptId);
  if (!unit) return null;
  let stored = reason === "build" && unit.cardRev >= 1
    ? await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId, rev: unit.cardRev } })
    : taskId ? await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId, taskId, reason }, orderBy: { rev: "desc" } }) : null;

  await fillContrastSides(userId, conceptId);
  const kind = asKind(unit.cardKind);
  const r = await cardReads(userId, conceptId);
  const { own, facts, teachable, setRows, contrasts, seeAlso, cited, proc } = r;
  const sets: TypedCard["sets"] = setRows.map((s) => ({
    setId: s.id, name: s.name, ordered: s.ordered,
    memberIds: own.filter((f) => f.setId === s.id).sort((a, b) => (a.setPos ?? 0) - (b.setPos ?? 0)).map((f) => f.id),
  }));
  const procedure = proc ? { variants: json<Record<string, { value: string; factId: string }>>(proc.variants, {}), workedExamplePages: json<number[]>(proc.workedExamplePages, []) } : null;

  const sourceId = k1Of(unit.lecture.coverage).units[unit.handle]?.sourceId ?? own.find((f) => f.sourceId)?.sourceId ?? null;
  const from = unit.pageFrom;
  const range = sourceId && from ? Array.from({ length: Math.min(CARD_PAGES_MAX, Math.max(1, (unit.pageTo ?? from) - from + 1)) }, (_, i) => ({ lectureId: unit.lectureId, sourceId, page: from + i })) : [];
  const pages = [...range, ...own.filter((f) => f.sourceId && teachable.has(f.id)).map((f) => ({ lectureId: f.lectureId, sourceId: f.sourceId as string, page: f.page }))];

  const card = renderTypedCard(
    { id: conceptId, name: unit.name, kind, tier: asTier(unit.tier), kern: unit.kern, pages, seeAlso },
    facts, sets, contrasts, procedure, stored?.rev ?? unit.cardRev + 1, new Map(cited.map((f) => [f.id, f.status as FactStatus])),
  );
  const buildState = unitBuildState(facts);
  if (!stored) {
    try {
      await prisma.conceptCardRevision.create({ data: { userId, conceptId, rev: card.rev, cardKind: kind, card: serializeTypedCard(card), reason, sourceId, taskId: taskId ?? null, note } });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      stored = await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId, rev: card.rev } });   // a concurrent commit of the same rev
      if (!stored) return null;
    }
  }
  const rev = stored?.rev ?? card.rev;
  let legacy: string | null = null;
  if (unit.lane === "team") {
    const partnerHandles = json<{ partners?: unknown }>(unit.card, {}).partners;
    const v1 = legacyCardOf(card, new Map(facts.map((f) => [f.id, f])), unit.lecture.language);
    legacy = JSON.stringify(Array.isArray(partnerHandles) && partnerHandles.length ? { ...v1, partners: partnerHandles } : v1);
  }
  await prisma.concept.updateMany({ where: { id: conceptId, userId, cardRev: { lt: rev } }, data: { cardRev: rev, buildState, ...(legacy ? { card: legacy } : {}) } });
  const introduced = await unitRows(userId, unit, r, buildState === "built", reason === "backfill", now);
  return { conceptId, rev, created: !stored, buildState, card: stored ? parseTypedCard(stored.card) : card, introduced };
}

/** [P13] The commit's row step alone, for a tap (`concept-tracking.ts`): `unitRows` over `commitCardRevision`'s reads, no
 *  card revision, Concept or edge write: a set a tap broke or re-formed gets its rows (T2 as a fix). Null: gone. `focusAdd`:
 *  the focus layer's (`NewUnit.focusAdd`). */
export async function syncUnitRows(userId: string, conceptId: string, now: Date = new Date(), opts: { focusAdd?: true } = {}): Promise<IntroduceResult | null> {
  const unit = await cardUnit(userId, conceptId);
  if (!unit) return null;
  const r = await cardReads(userId, conceptId);
  return unitRows(userId, unit, r, unitBuildState(r.facts) === "built", false, now, opts.focusAdd);
}

/** A unit's facts (own, and those its references show), sets, contrasts, neighbours and active procedure. */
async function cardReads(userId: string, conceptId: string) {
  const rows = await prisma.conceptFact.findMany({
    where: { userId, conceptId, OR: [{ status: { in: CARD_FACT } }, { status: "duplicate", facet: { in: REFERENCE_FACETS }, dupOfId: { not: null } }] },
    orderBy: [{ page: "asc" }, { ordinal: "asc" }], select: FACT_CARD_SELECT,
  });
  const own = rows.filter((r) => r.status !== "duplicate");
  const refs = rows.filter((r) => r.status === "duplicate");
  const owners = refs.length ? await prisma.conceptFact.findMany({ where: { userId, id: { in: refs.map((r) => r.dupOfId as string) }, status: { in: CARD_FACT } }, select: FACT_CARD_SELECT }) : [];
  const facts: RenderedFact[] = own.map(toRenderedFact);
  for (const r of refs) {
    const owner = owners.find((o) => o.id === r.dupOfId);
    if (owner && !facts.some((f) => f.id === owner.id && f.facet === r.facet)) facts.push(toRenderedFact({ ...owner, facet: r.facet }));
  }
  const teachable = new Set(facts.filter((f) => f.teachable).map((f) => f.id));
  const setRows = await prisma.conceptFactSet.findMany({ where: { userId, conceptId, status: { not: "dropped" } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, ordered: true, tier: true, muted: true } });
  const edges = await prisma.conceptEdge.findMany({
    where: { userId, OR: [{ fromId: conceptId }, { toId: conceptId }], status: { notIn: ["rejected", "removed"] } },
    orderBy: { createdAt: "asc" }, select: { fromId: true, toId: true, type: true, origin: true, status: true, basis: true, feature: true, factIds: true },
  });
  const partnerOf = (e: { fromId: string; toId: string }) => (e.fromId === conceptId ? e.toId : e.fromId);
  const isContrast = (e: { type: string; origin: string }) => e.type === "CONFUSED_WITH" && e.origin === "builder";
  const contrastEdges = edges.filter(isContrast);
  const partners = new Map((await prisma.concept.findMany({ where: { userId, id: { in: contrastEdges.map(partnerOf) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const foreign = [...new Set(contrastEdges.flatMap((e) => idsOf(e.factIds)))].filter((id) => !own.some((f) => f.id === id));
  const cited = foreign.length ? await prisma.conceptFact.findMany({ where: { userId, id: { in: foreign } }, select: { id: true, conceptId: true, status: true } }) : [];
  const conceptOf = new Map([...own, ...cited].map((f) => [f.id, f.conceptId]));
  const contrasts: TypedCard["contrasts"] = contrastEdges.flatMap((e) => {
    const partnerId = partnerOf(e);
    const partnerName = partners.get(partnerId);
    if (!partnerName) return [];
    const factIds = idsOf(e.factIds);
    const sides = new Set(factIds.map((id) => conceptOf.get(id)));
    return [{ partnerId, partnerName, feature: e.feature, factIds, teachable: e.basis === "source" && sides.has(conceptId) && sides.has(partnerId) }];
  });
  const seeAlso = [...new Map(edges.filter((e) => !isContrast(e) && SEE_ALSO.has(e.status))
    .map((e) => [`${partnerOf(e)}|${e.type}`, { conceptId: partnerOf(e), type: e.type as EdgeType }])).values()];

  const proc = await prisma.conceptProcedure.findFirst({ where: { userId, conceptId, status: "active" }, orderBy: { createdAt: "asc" }, select: { id: true, variants: true, workedExamplePages: true } });
  return { own, facts, teachable, setRows, contrasts, seeAlso, cited, proc };
}

/**
 * A unit's memory units: `introduceUnits` over `concept-fact-rows.ts › memoryUnitsOf` [P9c] (teachable facts with a row of
 * their own, ONE row per unit set, a built Kern's core once it has one to ask (`kernCoreReady`), the procedure once a when,
 * steps or formula fact is taught; T2 intake days spread by its index in the upload, T2 spaced when its run chose so,
 * `UploadRunCaps.t2Spaced`), then its set and member rows reconciled both ways (`concept-row-reconcile.ts ›
 * reconcileSetRows`: muted only, no date).
 */
async function unitRows(userId: string, unit: CardUnit, r: Awaited<ReturnType<typeof cardReads>>, built: boolean, backfill: boolean, now: Date, focusAdd?: true): Promise<IntroduceResult> {
  const { own, facts, teachable, setRows, contrasts, seeAlso, proc } = r;
  const upRun = await prisma.conceptRun.findFirst({ where: { id: unit.lecture.uploadId, userId }, select: { input: true } });
  const lectures = await prisma.conceptLecture.findMany({ where: { userId, uploadId: unit.lecture.uploadId }, select: { id: true } });
  const counts = await prisma.conceptMemory.groupBy({ by: ["tier"], where: { userId, lectureId: { in: lectures.map((l) => l.id) } }, _count: { _all: true } });
  const index = new Map(counts.map((c) => [c.tier, c._count._all]));
  const next = (tier: Tier) => { const i = index.get(tier) ?? 0; index.set(tier, i + 1); return i; };
  const partner = contrasts.find((c) => c.teachable)?.partnerId ?? contrasts[0]?.partnerId ?? seeAlso.find((s) => s.type === "CONFUSED_WITH")?.conceptId ?? null;
  const pairKey = partner ? pairKeyOf(unit.id, partner) : null;
  const paired = new Set(contrasts.filter((c) => c.teachable).flatMap((c) => c.factIds));
  const common = {
    conceptId: unit.id, semester: unit.semester, subjectMain: unit.subjectMain, moduleCode: unit.moduleCode || moduleCodeOf(unit.subjectMain), backfill, focusAdd,
    t2Spaced: json<{ t2Spaced?: unknown }>(upRun?.input, {}).t2Spaced === true,
  };
  const core = unit.kern ? await kernCoreReady(userId, asKind(unit.cardKind), own.filter((f) => teachable.has(f.id) && !f.muted)) : null;
  const units = memoryUnitsOf({
    common, unit: { lectureId: unit.lectureId, tier: unit.tier, kern: unit.kern, built, core: !!core?.ready, soleCore: core?.sole }, facts: own, teachable, shown: facts,
    sets: setRows, pairKey, paired, procedureId: proc?.id ?? null, next,
  });
  const introduced = await introduceUnits(userId, units, now);
  await reconcileSetRows(userId, unit.id, own.map((f) => ({ ...f, live: teachable.has(f.id) && !f.muted })));
  return introduced;
}
