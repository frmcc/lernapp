/**
 * What the Konzept-Lernen team engine's depth roles read (docs/concepts-items.md, book §4.9 „io.compose
 * reads refs from task.input and current DB state“, §7.9, §7.11): the task inputs, a lecture, a
 * concept's cards and history as the depth and relearn authors see them, the drafts rejected before
 * (K-R8), a graded deep answer — and the scopes both the composers (`team-depth-io.ts`) and the
 * reducers (`src/lib/team/team-depth-reducers.ts`) build from them, so an author and its reducer
 * see a slot or target the same way: which slots are still writable, which partners go with them,
 * and — relearn — which fact a statement is built from and code's candidates for it.
 *
 * [P11, book §5.6] A ladder concept read for a legacy call brings the source pages its v1 card's
 * EVIDENCE names (`legacyPagesAt`; none before a „Nachbauen“ saved the file), and its history opens
 * on the ladder grader's last word (`legacyLastOf`) until a deep answer of his is graded.
 *
 * `DepthReads` is the seam (the item roles' `ItemReads` plus five): suites pass rows of their own;
 * `DB_DEPTH_READS` is the database's. Read-only, every query scoped to the user.
 */
import { prisma, readOrParts } from "@/lib/db";
import { CARD_KINDS, cardKindOfLegacy, type CardKind, type TypedCard } from "@/lib/concepts/concept-facts";
import { parseTypedCard } from "@/lib/concepts/concept-typed-card";
import { parseCard, type ConceptCard } from "@/lib/concepts/concept-card";
import { evidencePageRefs, type LegacyPage } from "@/lib/concepts/concept-legacy-card";
import type { ElementMark, ItemElement, ItemSecret, LexiconTerm, MutationCandidate } from "@/lib/concepts/concept-item-types";
import type { DepthAuthorInput, DepthSlotInput, RelearnTarget, RelearnWant } from "@/lib/concepts/concept-item-dag";
import { DEEP_PREVIOUS } from "@/lib/concepts/concept-item-checks";
import { basisAllowed, candidatesFor } from "@/lib/concepts/concept-mutations";
import { chainElementId } from "@/lib/concepts/concept-verdicts";
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { ModulePicture } from "@/lib/concepts/concept-tutor";
import { picturesFor } from "@/lib/concepts/concept-tutor-store";
import { DB_ITEM_READS, coreFactsOf, type ItemConcept, type ItemFact, type ItemReads } from "@/lib/quiz/team-items-reads";

// SECTIONS (grep "^// §"):
//   §1 Inputs, rows and reads · §2 Scopes

// §1 Inputs, rows and reads

export type DepthTaskInput = DepthAuthorInput;
export interface RelearnTaskInput { targets: RelearnTarget[] }
/** Partner cards per slot or target (the slot's asked partner first). */
export const PARTNERS_MAX = 3;
/** Retired drafts per slot (`d:<concept>:<depth>:`) and per relearn target and form (`r:<form>:<attempt>:`). */
export const depthPrefix = (conceptId: string, depth: number) => `d:${conceptId}:${depth}:`;
export const relearnPrefix = (form: RelearnWant, attemptId: string) => `r:${form}:${attemptId}:`;

export interface DepthLecture { id: string; title: string; summary: string; notation: string; moduleCode: string; subjectMain: string; uploadId: string; language: string }
/** A concept's cards: the typed card at its revision, the ladder's v1 card, its raw KIND columns;
 *  read for a legacy call, a lane-"ladder" concept's v1 card brings `legacyPages` ([] before a Nachbauen). */
export interface ConceptCards { typed: TypedCard | null; legacy: ConceptCard | null; cardKind: string | null; legacyKind: string; legacyPages?: LegacyPage[] }
/** His last graded deep answer on a concept: the core elements it missed by their meanings. */
export interface LastDeep { recall: number | null; op: string | null; missed: string[]; nextFocus: string | null; route: string | null }
/** `deep`: the newest deep and chain texts (a chain's steps by line); `relearn`: the relearn items'
 *  texts; `verdicts`: its statements' verdicts, oldest first; `last`: his latest graded deep answer
 *  (a ladder concept without one: the ladder grader's seed, `legacyLastOf`); `lapses`: the core unit's. */
export interface ConceptHistory { deep: string[]; relearn: string[]; verdicts: ("true" | "false")[]; last: LastDeep | null; lapses: number }
export interface Rejection { text: string; reason: string }
/** A graded deep answer as the relearn author reads it (chain elements qualified by step). */
export interface GradedAttempt {
  id: string; conceptId: string | null; family: string; depth: number | null; ruleOut: string | null; elements: ItemElement[]; marks: ElementMark[];
  recall: number | null; op: string | null; gapQuote: string | null; gapNote: string | null; confusedWith: string | null; nextFocus: string | null; route: string | null;
}
export interface DepthReads extends ItemReads {
  lectureRows(userId: string, ids: readonly string[]): Promise<DepthLecture[]>;
  /** `o.legacyPages` (a legacy call's slots): a lane-"ladder" concept's v1 card brings its EVIDENCE pages. */
  cards(userId: string, conceptIds: readonly string[], o?: { legacyPages?: boolean }): Promise<Map<string, ConceptCards>>;
  history(userId: string, conceptIds: readonly string[]): Promise<Map<string, ConceptHistory>>;
  /** Retired drafts with a reason per dedupe prefix, newest first. */
  rejections(userId: string, prefixes: readonly string[]): Promise<Map<string, Rejection[]>>;
  attempts(userId: string, ids: readonly string[]): Promise<GradedAttempt[]>;
  /** [2026-12-30] The tutors' pictures of him in these modules (docs/concepts-tutors.md); a suite's reads may leave it out. */
  pictures?(userId: string, modules: readonly { semester: number; subjectMain: string }[]): Promise<ModulePicture[]>;
}

const json = <T,>(t: string | null | undefined, f: T): T => { try { return t ? (JSON.parse(t) as T) : f; } catch { return f; } };
const typedOf = (t: string | undefined) => { try { return t ? parseTypedCard(t) : null; } catch { return null; } };
const legacyOf = (t: string) => { try { return parseCard(t); } catch { return null; } };
const EMPTY_HISTORY: ConceptHistory = { deep: [], relearn: [], verdicts: [], last: null, lapses: 0 };
const DEEP_FAMILIES: ReadonlySet<string> = new Set(["deep", "chain"]);
/** An item's gradable elements; a chain's qualified by step („S2:E1“, as its marks name them). */
export function elementsOf(secret: ItemSecret | null): ItemElement[] {
  if (secret?.family === "chain") return secret.steps.flatMap((s) => s.elements.map((e) => ({ ...e, id: chainElementId(s.id, e.id) })));
  return secret && "elements" in secret ? secret.elements : [];
}
/** The core elements a grade marked absent or wrong: what his answer missed. */
export function missedElements(elements: readonly ItemElement[], marks: readonly ElementMark[]): ItemElement[] {
  const bad = new Set(marks.filter((m) => m.mark === "absent" || m.mark === "wrong").map((m) => m.id));
  return elements.filter((e) => e.core && bad.has(e.id));
}
/** LAST_RESULT's parts of a graded deep answer. */
export const lastDeepOf = (a: Pick<GradedAttempt, "recall" | "op" | "elements" | "marks" | "nextFocus" | "route">): LastDeep =>
  ({ recall: a.recall, op: a.op, missed: missedElements(a.elements, a.marks).map((e) => e.text), nextFocus: a.nextFocus, route: a.route });
const itemText = (text: string, secret: ItemSecret | null) => (secret?.family === "chain" ? secret.steps.map((s) => s.text).join("\n") : text);
/** Graded deep answers one history read takes (newest first, over all its concepts). */
const GRADED_READ = 100;

/** A ladder concept's last words from the ladder grader (`Concept.lastGapNote`, `Concept.nextFocus`). */
export interface LadderNotes { lastGapNote: string | null; nextFocus: string | null }
const oneLine = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
/** LAST_RESULT's seed for a ladder concept no deep answer of his is graded on yet (book §5.6): the
 *  ladder grader's core gap as what he missed, its NEXT_FOCUS; null when both are empty. */
export function legacyLastOf(c: LadderNotes): LastDeep | null {
  const gap = oneLine(c.lastGapNote), focus = oneLine(c.nextFocus);
  return gap || focus ? { recall: null, op: null, missed: gap ? [gap] : [], nextFocus: focus || null, route: null } : null;
}

/** A source page as `legacyPagesAt` reads it (rows in source order, then file page). */
export interface LegacyPageRow { sourceId: string; page: number; label: string | null; title: string; text: string; tableText: string }
const printedAs = (label: string | null, n: number) => !!label && /^\d+$/.test(label.trim()) && Number(label) === n;
const fullness = (r: LegacyPageRow) => r.text.length + r.tableText.length;
/**
 * The pages a v1 card's EVIDENCE refs name (`concept-legacy-card.ts › evidencePageRefs`), each once:
 * ref N → the page printed „N“ in the first source that has one (of an overlay's several builds the
 * fullest, a later one on a tie), else file page N in the first source that has it; none → no page.
 * A page's table rows join its text.
 */
export function legacyPagesAt(refs: readonly number[], rows: readonly LegacyPageRow[]): LegacyPage[] {
  const seen = new Set<string>(), out: LegacyPage[] = [];
  for (const n of refs) {
    const printed = rows.filter((r) => printedAs(r.label, n)), first = printed[0]?.sourceId;
    const r = printed.filter((x) => x.sourceId === first).reduce<LegacyPageRow | undefined>((best, x) => (best && fullness(best) > fullness(x) ? best : x), undefined)
      ?? rows.find((x) => x.page === n);
    if (!r || seen.has(`${r.sourceId}|${r.page}`)) continue;
    seen.add(`${r.sourceId}|${r.page}`);
    out.push({ page: r.page, label: r.label, title: r.title, text: [r.text, r.tableText].filter((t) => t.trim()).join("\n") });
  }
  return out;
}

/** Per lane-"ladder" concept with a v1 card, the pages its EVIDENCE names in the lecture sources of
 *  its lecture's upload — [] while the upload has none (before a Nachbauen) or EVIDENCE names none. */
async function legacyPagesOf(userId: string, wants: readonly { id: string; uploadId: string; refs: number[] }[]): Promise<Map<string, LegacyPage[]>> {
  const out = new Map(wants.map((w) => [w.id, [] as LegacyPage[]]));
  const asked = wants.filter((w) => w.refs.length && w.uploadId);
  if (!asked.length) return out;
  const sources = await prisma.conceptSource.findMany({
    where: { userId, kind: "lecture", uploadId: { in: [...new Set(asked.map((w) => w.uploadId))] } }, orderBy: { ordinal: "asc" }, select: { id: true, uploadId: true },
  });
  if (!sources.length) return out;
  const refs = [...new Set(asked.flatMap((w) => w.refs))], rank = new Map(sources.map((x, i) => [x.id, i]));
  const rows = (await prisma.conceptSourcePage.findMany({
    where: { userId, sourceId: { in: sources.map((x) => x.id) }, OR: [{ page: { in: refs } }, { label: { in: refs.map(String) } }] },
    select: { sourceId: true, page: true, label: true, title: true, text: true, tableText: true },
  })).sort((a, b) => (rank.get(a.sourceId) ?? 0) - (rank.get(b.sourceId) ?? 0) || a.page - b.page);
  for (const w of asked) {
    const mine = new Set(sources.filter((x) => x.uploadId === w.uploadId).map((x) => x.id));
    out.set(w.id, legacyPagesAt(w.refs, rows.filter((r) => mine.has(r.sourceId))));
  }
  return out;
}

/** The seed (`legacyLastOf`) for each ladder concept the graded read left without a last answer;
 *  past that read's cap, one more read keeps the seed off a concept with an older graded answer. */
async function seedLegacyLast(userId: string, out: Map<string, ConceptHistory>, ladder: readonly (LadderNotes & { id: string })[], capped: boolean): Promise<void> {
  const open = ladder.filter((c) => !out.get(c.id)?.last && legacyLastOf(c));
  if (!open.length) return;
  const answered = new Set(capped ? (await prisma.conceptItem.findMany({
    where: { userId, conceptId: { in: open.map((c) => c.id) }, family: { in: [...DEEP_FAMILIES] }, attempts: { some: { status: "graded", mode: "practice" } } }, select: { conceptId: true },
  })).flatMap((i) => (i.conceptId ? [i.conceptId] : [])) : []);
  for (const c of open) { const h = out.get(c.id); if (h && !answered.has(c.id)) h.last = legacyLastOf(c); }
}

/** The depth roles' reads against the database (the item roles' plus six); every query scoped to the user. */
export const DB_DEPTH_READS: DepthReads = {
  ...DB_ITEM_READS,
  pictures: picturesFor,
  lectureRows: (userId, ids) => (ids.length ? prisma.conceptLecture.findMany({
    where: { userId, id: { in: [...new Set(ids)] } }, select: { id: true, title: true, summary: true, notation: true, moduleCode: true, subjectMain: true, uploadId: true, language: true },
  }) : Promise.resolve([])),
  async cards(userId, conceptIds, o = {}) {
    const ids = [...new Set(conceptIds)];
    const [rows, revs] = await Promise.all([
      prisma.concept.findMany({ where: { userId, id: { in: ids } }, select: { id: true, cardRev: true, card: true, kind: true, cardKind: true, lane: true, lecture: { select: { uploadId: true } } } }),
      prisma.conceptCardRevision.findMany({ where: { userId, conceptId: { in: ids } }, orderBy: { rev: "desc" }, select: { conceptId: true, rev: true, card: true } }),
    ]);
    const legacy = new Map(rows.map((c) => [c.id, legacyOf(c.card)]));
    const pages = o.legacyPages ? await legacyPagesOf(userId, rows.flatMap((c) => {
      const v1 = legacy.get(c.id);
      return c.lane === "ladder" && v1 ? [{ id: c.id, uploadId: c.lecture.uploadId, refs: evidencePageRefs(v1) }] : [];
    })) : null;
    return new Map(rows.map((c): [string, ConceptCards] => {
      const mine = revs.filter((r) => r.conceptId === c.id), legacyPages = pages?.get(c.id);
      return [c.id, { typed: typedOf((mine.find((r) => r.rev === c.cardRev) ?? mine[0])?.card), legacy: legacy.get(c.id) ?? null, cardKind: c.cardKind, legacyKind: c.kind,
        ...(legacyPages ? { legacyPages } : {}) }];
    }));
  },
  async history(userId, conceptIds) {
    const ids = [...new Set(conceptIds)];
    const out = new Map(ids.map((id) => [id, { deep: [], relearn: [], verdicts: [], last: null, lapses: 0 } as ConceptHistory]));
    if (!ids.length) return out;
    const [items, graded, cores, ladder] = await Promise.all([
      prisma.conceptItem.findMany({
        where: { userId, conceptId: { in: ids }, family: { in: ["deep", "chain", "statement"] }, status: { not: "retired" } },
        orderBy: { createdAt: "desc" }, take: 400, select: { conceptId: true, family: true, text: true, secret: true, authorRole: true },
      }),
      prisma.conceptAttempt.findMany({
        where: { userId, status: "graded", mode: "practice", item: { conceptId: { in: ids }, family: { in: ["deep", "chain"] } } }, orderBy: { submittedAt: "desc" }, take: GRADED_READ,
        select: { recall: true, op: true, elements: true, nextFocus: true, errorRoute: true, item: { select: { conceptId: true, secret: true } } },
      }),
      prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", unitId: { in: ids } }, select: { unitId: true, lapses: true } }),
      prisma.concept.findMany({ where: { userId, id: { in: ids }, lane: "ladder" }, select: { id: true, lastGapNote: true, nextFocus: true } }),
    ]);
    for (const i of items) {
      const h = i.conceptId ? out.get(i.conceptId) : undefined, secret = json<ItemSecret | null>(i.secret, null);
      if (!h) continue;
      if (i.family !== "statement" && h.deep.length < DEEP_PREVIOUS) h.deep.push(itemText(i.text, secret));
      if (i.authorRole === "author_relearn" && h.relearn.length < DEEP_PREVIOUS) h.relearn.push(i.text);
      if (secret?.family === "statement") h.verdicts.unshift(secret.verdict);
    }
    for (const a of graded) {
      const h = a.item.conceptId ? out.get(a.item.conceptId) : undefined;
      if (!h || h.last) continue;
      h.last = lastDeepOf({ ...a, elements: elementsOf(json<ItemSecret | null>(a.item.secret, null)), marks: json<ElementMark[]>(a.elements, []), route: a.errorRoute });
    }
    for (const m of cores) { const h = out.get(m.unitId); if (h) h.lapses = m.lapses; }
    await seedLegacyLast(userId, out, ladder, graded.length >= GRADED_READ);
    return out;
  },
  async rejections(userId, prefixes) {
    const out = new Map(prefixes.map((p) => [p, [] as Rejection[]]));
    if (!prefixes.length) return out;
    const parts = await readOrParts(prefixes.map((p) => ({ dedupeKey: { startsWith: p } })), (OR) => prisma.conceptItem.findMany({
      where: { userId, status: "retired", rejectReason: { not: null }, OR },
      orderBy: { updatedAt: "desc" }, select: { id: true, updatedAt: true, dedupeKey: true, text: true, secret: true, rejectReason: true },
    }));
    const rows = [...new Map(parts.map((r) => [r.id, r])).values()].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    for (const r of rows) for (const p of prefixes) if (r.dedupeKey.startsWith(p)) out.get(p)?.push({ text: itemText(r.text, json<ItemSecret | null>(r.secret, null)), reason: r.rejectReason ?? "" });
    return out;
  },
  async attempts(userId, ids) {
    if (!ids.length) return [];
    const rows = await prisma.conceptAttempt.findMany({
      where: { userId, id: { in: [...new Set(ids)] } },
      select: { id: true, recall: true, op: true, elements: true, coreGapQuote: true, coreGapNote: true, confusedWith: true, nextFocus: true, errorRoute: true,
        item: { select: { conceptId: true, family: true, depth: true, secret: true } } },
    });
    return rows.map((a) => {
      const secret = json<ItemSecret | null>(a.item.secret, null);
      return {
        id: a.id, conceptId: a.item.conceptId, family: a.item.family, depth: a.item.depth, ruleOut: secret?.family === "deep" ? secret.ruleOut : null, elements: elementsOf(secret),
        marks: json<ElementMark[]>(a.elements, []), recall: a.recall, op: a.op, gapQuote: a.coreGapQuote, gapNote: a.coreGapNote, confusedWith: a.confusedWith,
        nextFocus: a.nextFocus, route: a.errorRoute,
      };
    });
  },
};

// §2 Scopes

/** A concept as a depth or relearn call reads it: its row, KIND, cards, teachable facts and the
 *  names that give it away — its name, the name without a trailing „(1973)“, its lexicon forms. */
export interface ScopeConcept { row: ItemConcept; kind: CardKind; cards: ConceptCards; facts: ItemFact[]; forms: string[] }
const compact = (s: string) => compactForm(stripLeading(normalizeDe(s)));
function nameForms(row: ItemConcept, terms: readonly LexiconTerm[]): string[] {
  const name = compact(row.name);
  const own = terms.filter((t) => t.ownerId === row.id || (t.ownerKind !== "seed" && compact(t.label) === name));
  const forms = [row.name, row.name.replace(/\s*\([^)]*\)\s*$/, ""), ...own.flatMap((t) => [t.label, ...t.forms])].map((f) => f.trim()).filter(Boolean);
  return forms.filter((f, i) => forms.findIndex((g) => compact(g) === compact(f)) === i);
}
async function loadConcepts(reads: DepthReads, userId: string, ids: readonly string[], legacyPages = false): Promise<Map<string, ScopeConcept>> {
  const want = [...new Set(ids)];
  if (!want.length) return new Map();
  const [rows, facts, cards] = await Promise.all([reads.concepts(userId, want), reads.conceptFacts(userId, want), reads.cards(userId, want, { legacyPages })]);
  const lexicons = new Map(await Promise.all([...new Set(rows.map((r) => r.moduleCode))].map(async (m) => [m, (await reads.lexicon(userId, m)).terms] as const)));
  return new Map(rows.map((row) => {
    const c = cards.get(row.id) ?? { typed: null, legacy: null, cardKind: null, legacyKind: "" };
    const kind = (CARD_KINDS as readonly string[]).includes(c.cardKind ?? "") ? (c.cardKind as CardKind) : c.legacy ? cardKindOfLegacy(c.legacyKind, c.legacy.workedExample) : row.kind;
    return [row.id, { row, kind, cards: c, facts: facts.filter((f) => f.conceptId === row.id && f.teachable), forms: nameForms(row, lexicons.get(row.moduleCode) ?? []) }];
  }));
}
/** Loads the concepts `ids` names that `into` lacks. */
async function addConcepts(reads: DepthReads, userId: string, into: Map<string, ScopeConcept>, ids: readonly string[]): Promise<void> {
  for (const [id, c] of await loadConcepts(reads, userId, ids.filter((x) => !into.has(x)))) into.set(id, c);
}

/** `last`: the graded deep answer the slot's `lastResult` names (plan_night passes its id), else
 *  his latest one on the concept. */
export interface DepthSlotScope {
  key: string; slot: DepthSlotInput; concept: ScopeConcept; lecture: DepthLecture; partners: ScopeConcept[]; history: ConceptHistory; last: LastDeep | null; rejected: Rejection[];
}
export interface DepthScope { legacy: boolean; slots: DepthSlotScope[]; warnings: string[] }
/** The slots of a depth call still writable (D by input position): a concept with its lecture and —
 *  grounded — a teachable fact, or — legacy — its v1 card (with its EVIDENCE pages); its partners
 *  (the asked one first). */
export async function depthScope(reads: DepthReads, userId: string, input: DepthTaskInput): Promise<DepthScope> {
  const legacy = input.mode === "legacy", warnings: string[] = [];
  const concepts = await loadConcepts(reads, userId, input.slots.map((s) => s.conceptId), legacy);
  const partnerIds = (s: DepthSlotInput) => [...new Set([...(s.partnerId ? [s.partnerId] : []), ...(concepts.get(s.conceptId)?.row.partners.map((p) => p.id) ?? [])])]
    .filter((id) => id !== s.conceptId).slice(0, PARTNERS_MAX);
  await addConcepts(reads, userId, concepts, input.slots.flatMap(partnerIds));
  const [lectures, history, rejections, lasts] = await Promise.all([
    reads.lectureRows(userId, input.slots.flatMap((s) => concepts.get(s.conceptId)?.row.lectureId ?? [])),
    reads.history(userId, input.slots.map((s) => s.conceptId)), reads.rejections(userId, input.slots.map((s) => depthPrefix(s.conceptId, s.depth))),
    reads.attempts(userId, input.slots.flatMap((s) => (s.lastResult ? [s.lastResult] : []))),
  ]);
  const slots: DepthSlotScope[] = [];
  input.slots.forEach((slot, i) => {
    const key = `D${i + 1}`, concept = concepts.get(slot.conceptId), lecture = lectures.find((l) => l.id === concept?.row.lectureId);
    if (!concept || !lecture) warnings.push(`${key}: concept ${slot.conceptId} or its lecture is gone`);
    else if (legacy ? !concept.cards.legacy : !concept.facts.length) warnings.push(`${key}: ${concept.row.name} has no ${legacy ? "v1 card" : "teachable fact"}`);
    else {
      const h = history.get(slot.conceptId) ?? EMPTY_HISTORY, last = lasts.find((a) => a.id === slot.lastResult && a.conceptId === slot.conceptId);
      slots.push({ key, slot, concept, lecture, partners: partnerIds(slot).flatMap((id) => concepts.get(id) ?? []), history: h, last: last ? lastDeepOf(last) : h.last,
        rejected: rejections.get(depthPrefix(slot.conceptId, slot.depth)) ?? [] });
    }
  });
  return { legacy, slots, warnings };
}

export interface RelearnScope {
  key: string; target: RelearnTarget; attempt: GradedAttempt; concept: ScopeConcept; depth: number; fact: ItemFact; missed: ItemFact[];
  confused: ScopeConcept | null; partners: ScopeConcept[]; candidates: MutationCandidate[]; basis: { true: boolean; candidateIds: string[] };
  history: ConceptHistory; rejected: Record<RelearnWant, Rejection[]>;
}
/**
 * The targets of a relearn call (T by input position, at most `relearn.targetsPerDay`): a graded
 * deep answer whose concept still has a teachable fact. FACT by route (book §7.11): confusion → the
 * first fact whose candidates hold the partner's feature (partner candidates first), else as
 * memory; memory, application, method → the first fact he missed, else the first core fact. A fact
 * whose statement was rejected twice is passed over while another is left. BASIS_ALLOWED keeps the
 * concept's statements near half true (`basisAllowed`).
 */
export async function relearnScope(reads: DepthReads, userId: string, input: RelearnTaskInput): Promise<{ targets: RelearnScope[]; warnings: string[] }> {
  const asked = input.targets.slice(0, CONCEPT_POLICY.relearn.targetsPerDay), warnings: string[] = [];
  const attempts = new Map((await reads.attempts(userId, asked.map((t) => t.attemptId))).map((a) => [a.id, a]));
  const conceptIds = [...attempts.values()].flatMap((a) => (a.conceptId ? [a.conceptId] : []));
  const concepts = await loadConcepts(reads, userId, conceptIds);
  const partnerIds = (a: GradedAttempt) => [...new Set([a.confusedWith, a.ruleOut, ...(concepts.get(a.conceptId ?? "")?.row.partners.map((p) => p.id) ?? [])])]
    .filter((id): id is string => !!id && id !== a.conceptId).slice(0, PARTNERS_MAX);
  await addConcepts(reads, userId, concepts, [...attempts.values()].flatMap(partnerIds));
  const [history, rejections, contexts] = await Promise.all([
    reads.history(userId, conceptIds), reads.rejections(userId, asked.flatMap((t) => [relearnPrefix("statement", t.attemptId), relearnPrefix("contrast", t.attemptId)])),
    reads.mutationContexts(userId, [...new Set(conceptIds)].flatMap((id) => concepts.get(id)?.facts ?? [])),
  ]);
  const targets: RelearnScope[] = [];
  asked.forEach((target, i) => {
    const a = attempts.get(target.attemptId), c = a?.conceptId ? concepts.get(a.conceptId) : undefined;
    if (!a || !c || !DEEP_FAMILIES.has(a.family)) { warnings.push(`T${i + 1}: attempt ${target.attemptId} is gone or no deep answer`); return; }
    const confusedId = target.route === "confusion" ? a.confusedWith ?? a.ruleOut : null;
    const confused = confusedId ? concepts.get(confusedId) ?? null : null;
    const byId = new Map(c.facts.map((f) => [f.id, f]));
    const missed = [...new Set(missedElements(a.elements, a.marks).flatMap((e) => e.factIds))].flatMap((id) => byId.get(id) ?? []);
    const ranked = [...new Set([...missed, ...coreFactsOf(c.kind, c.facts), ...c.facts])];
    const order = ranked.filter((f) => !f.unsuitable.includes("statement")).length ? ranked.filter((f) => !f.unsuitable.includes("statement")) : ranked;
    const theirs = new Set(confused?.facts.map((f) => f.id) ?? []);
    const cands = (f: ItemFact) => {
      const m = contexts.get(f.id);
      return m ? candidatesFor(f, { ...m, siblings: [...(confused?.facts ?? []), ...m.siblings.filter((s) => !theirs.has(s.id))] }, "statement") : [];
    };
    const fromPartner = (cs: MutationCandidate[]) => cs.filter((x) => x.factIds.some((id) => theirs.has(id)));
    const fact = (confused && order.find((f) => fromPartner(cands(f)).length)) || order[0];
    if (!fact) { warnings.push(`T${i + 1}: ${c.row.name} has no teachable fact`); return; }
    const all = cands(fact), candidates = [...fromPartner(all), ...all.filter((x) => !fromPartner(all).includes(x))];
    const h = history.get(c.row.id) ?? EMPTY_HISTORY;
    targets.push({
      key: `T${i + 1}`, target, attempt: a, concept: c, depth: Math.max(1, a.depth ?? 1), fact, missed, confused, candidates, basis: basisAllowed(h.verdicts, candidates),
      partners: partnerIds(a).filter((id) => id !== confused?.row.id).flatMap((id) => concepts.get(id) ?? []), history: h,
      rejected: { statement: rejections.get(relearnPrefix("statement", a.id)) ?? [], contrast: rejections.get(relearnPrefix("contrast", a.id)) ?? [] },
    });
  });
  return { targets, warnings };
}

