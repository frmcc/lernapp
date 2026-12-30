/**
 * The reading half of the Konzept-Lernen team engine's graders (docs/concepts-items.md, book §5.3.7):
 * the task inputs, the attempt, item, lecture and card shapes the graders read, `GradeReads` with its
 * database implementation `DB_GRADE_READS` (every query scoped to the user; suites pass rows of their
 * own), and the rendering composer and reducer share — `shownElements` (call-local ids, an
 * audit's seeded order), `marksBack` and a call's image shares (`imageShares`, D47). Split from `./team-grade-io.ts` (the composers and the role
 * IO) and `./team-grade-parse.ts` (the reply parsers) like the item roles' IO (book §4.4).
 *
 * No request is built here, and nothing here renders his confidence: `GradeAttempt.confidence` is
 * read by the reducers' audit draw only.
 */
import { prisma } from "@/lib/db";
import type { ItemFamily, ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { ElementMark, ItemElement, ItemSecret, ItemTargets, ModuleLexicon } from "@/lib/concepts/concept-item-types";
import type { TypedCard } from "@/lib/concepts/concept-facts";
import { parseCard, type ConceptCard } from "@/lib/concepts/concept-card";
import { parseTypedCard, toRenderedFact, type RenderedFact } from "@/lib/concepts/concept-typed-card";
import { citedPageText, type CitedPage } from "@/lib/concepts/concept-knowledge-store";
import { moduleLexicon } from "@/lib/concepts/concept-module-lexicon";
import type { GradeMode, RawMark, VerifiedContradiction } from "@/lib/concepts/concept-verdicts";
import { chemEnabledForUser } from "@/lib/access/chem-access";
import { DB_ITEM_READS, seededOrder, type ItemConcept, type ItemFact } from "@/lib/quiz/team-items-reads";

/** What a micro grade judges (`concept-attempt-grade.ts › microType` names it). [owner, 2026-10-23] `list`: a whole list
 *  against every member; `calc`: a calculation's numbers and line against the Musterlösung (a task of before, `interpret` or
 *  `self_explain`, grades as `calc` by its family: `team-grade-micro.ts › microEntry`). */
export type MicroType = "forward" | "study_brief" | "reason" | "retry" | "why_wrong" | "term" | "list" | "calc";
export const MICRO_TYPES: readonly MicroType[] = ["forward", "study_brief", "reason", "retry", "why_wrong", "term", "list", "calc"];
export interface MicroTaskInput { attemptId: string; type?: string }
/** A chain's grade names its step answers (`chain`, first to last; `attemptId` = the last). */
export interface DeepTaskInput { attemptId: string; chain?: string[] }
export interface AppealTaskInput { attemptId: string }

export interface GradeSketch { label: string; data: string; mimeType: string }
/** An attempt as the graders read it — his answer, and the stored grade an appeal is against. */
export interface GradeAttempt {
  id: string; itemId: string; rundeId: string | null; stepId: string | null; answerText: string; payload: Record<string, unknown>;
  sketches: GradeSketch[]; mode: string; cardRev: number | null; submittedAt: Date; status: string; gaveUp: boolean;
  grader: string; verdict: string | null; recall: number | null; op: string | null; mastery: number | null; elements: ElementMark[];
  coreGap: boolean | null; coreGapQuote: string | null; coreGapNote: string | null; confusedWith: string | null; contradicts: VerifiedContradiction[];
  feedback: string | null; appealText: string | null; errorRoute: string | null;
  /** Read by the reducers only — never rendered into a request (his confidence never reaches a grader). */
  codeResult: unknown; climbContext: string; confidence: string | null; audit: string; confidentError: string; appeal: string; signalled: boolean; priority: number;
}
export interface GradeItem {
  id: string; family: ItemFamily; lane: string; form: string | null; depth: number | null; operation: string | null; cardKind: string | null; text: string;
  secret: ItemSecret | null; targets: ItemTargets; conceptId: string | null; lectureId: string | null; moduleCode: string; cardRev: number | null;
  gradingMode: GradeMode; holdout: boolean; status: ItemStatus;
}
export interface GradeLecture { id: string; title: string; summary: string; notation: string }
/** A card at a revision (the typed card and its facts), or a ladder concept's v1 card. */
export type GradeCard = { kind: "typed"; card: TypedCard; facts: Map<string, RenderedFact> } | { kind: "legacy"; name: string; card: ConceptCard };
export interface GradeReads {
  attempts(userId: string, ids: readonly string[]): Promise<GradeAttempt[]>;
  /** A chain's step answers of the Runde, first to last (void ones left out). */
  chainSteps(userId: string, a: Pick<GradeAttempt, "id" | "rundeId" | "itemId">): Promise<GradeAttempt[]>;
  item(userId: string, id: string): Promise<GradeItem | null>;
  lecture(userId: string, id: string): Promise<GradeLecture | null>;
  facts(userId: string, ids: readonly string[]): Promise<ItemFact[]>;
  concepts(userId: string, ids: readonly string[]): Promise<ItemConcept[]>;
  /** The concept's card at `rev` (null = its current revision). */
  card(userId: string, conceptId: string, rev: number | null): Promise<GradeCard | null>;
  citedPages(userId: string, factIds: readonly string[]): Promise<CitedPage[]>;
  /** Whole pages of a source (text and table rows), for the appeal. */
  pageTexts(userId: string, sourceId: string, pages: readonly number[]): Promise<Map<number, string>>;
  lexicon(userId: string, moduleCode: string): Promise<ModuleLexicon>;
  chem(userId: string): Promise<boolean>;
}

const json = <T,>(text: string | null | undefined, fallback: T): T => { try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; } };
const EMPTY_TARGETS: ItemTargets = { facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null };
const ATTEMPT_SELECT = {
  id: true, itemId: true, rundeId: true, stepId: true, answerText: true, answerPayload: true, sketches: true, mode: true, cardRev: true, submittedAt: true,
  status: true, gaveUp: true, grader: true, verdict: true, recall: true, op: true, mastery: true, elements: true, coreGap: true, coreGapQuote: true, coreGapNote: true,
  confusedWith: true, contradicts: true, feedback: true, appealText: true, errorRoute: true, codeResult: true, climbContext: true, confidence: true, audit: true,
  confidentError: true, appeal: true, signalSentAt: true, priority: true,
} as const;
type AttemptRow = { [K in keyof typeof ATTEMPT_SELECT]: unknown } & { id: string; itemId: string; submittedAt: Date };
function gradeAttemptOf(r: AttemptRow): GradeAttempt {
  const s = <T,>(v: unknown, f: T) => (v === null || v === undefined ? f : (v as T));
  return {
    id: r.id, itemId: r.itemId, rundeId: s(r.rundeId, null), stepId: s(r.stepId, null), answerText: s(r.answerText, ""), payload: json(s<string | null>(r.answerPayload, null), {}),
    sketches: json<GradeSketch[]>(s<string | null>(r.sketches, null), []), mode: s(r.mode, "practice"), cardRev: s(r.cardRev, null),
    submittedAt: r.submittedAt, status: s(r.status, "pending"), gaveUp: s(r.gaveUp, false), grader: s(r.grader, "code"), verdict: s(r.verdict, null), recall: s(r.recall, null),
    op: s(r.op, null), mastery: s(r.mastery, null), elements: json<ElementMark[]>(s<string | null>(r.elements, null), []), coreGap: s(r.coreGap, null),
    coreGapQuote: s(r.coreGapQuote, null), coreGapNote: s(r.coreGapNote, null), confusedWith: s(r.confusedWith, null),
    contradicts: json<VerifiedContradiction[]>(s<string | null>(r.contradicts, null), []), feedback: s(r.feedback, null), appealText: s(r.appealText, null), errorRoute: s(r.errorRoute, null),
    codeResult: json<unknown>(s<string | null>(r.codeResult, null), null), climbContext: s(r.climbContext, "spaced"), confidence: s(r.confidence, null), audit: s(r.audit, "none"),
    confidentError: s(r.confidentError, "no"), appeal: s(r.appeal, "none"), signalled: !!r.signalSentAt, priority: s(r.priority, 0),
  };
}
/** Every fact a typed card names. */
export const cardFactIds = (c: TypedCard) => [...new Set([...c.facets.flatMap((f) => f.factIds), ...c.sets.flatMap((s) => s.memberIds), ...c.contrasts.flatMap((x) => x.factIds),
  ...Object.values(c.procedure?.variants ?? {}).map((v) => v.factId)])];

/** The graders' reads against the database; every query scoped to the user. */
export const DB_GRADE_READS: GradeReads = {
  async attempts(userId, ids) {
    if (!ids.length) return [];
    const rows = await prisma.conceptAttempt.findMany({ where: { userId, id: { in: [...new Set(ids)] } }, select: ATTEMPT_SELECT });
    return ids.flatMap((id) => { const r = rows.find((x) => x.id === id); return r ? [gradeAttemptOf(r)] : []; });
  },
  async chainSteps(userId, a) {
    const rows = await prisma.conceptAttempt.findMany({
      where: { userId, rundeId: a.rundeId, itemId: a.itemId, stepId: { not: null }, status: { not: "void" } }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }], select: ATTEMPT_SELECT,
    });
    return rows.map(gradeAttemptOf);
  },
  async item(userId, id) {
    const r = await prisma.conceptItem.findFirst({ where: { id, userId } });
    return r ? {
      id: r.id, family: r.family as ItemFamily, lane: r.lane, form: r.form, depth: r.depth, operation: r.operation, cardKind: r.cardKind, text: r.text,
      secret: json<ItemSecret | null>(r.secret, null), targets: json<ItemTargets>(r.targets, EMPTY_TARGETS), conceptId: r.conceptId, lectureId: r.lectureId, moduleCode: r.moduleCode,
      cardRev: r.cardRev, gradingMode: r.gradingMode === "legacy" ? "legacy" : "grounded", holdout: r.holdout, status: r.status as ItemStatus,
    } : null;
  },
  lecture: (userId, id) => prisma.conceptLecture.findFirst({ where: { id, userId }, select: { id: true, title: true, summary: true, notation: true } }),
  facts: (userId, ids) => DB_ITEM_READS.facts(userId, ids),
  concepts: (userId, ids) => DB_ITEM_READS.concepts(userId, ids),
  async card(userId, conceptId, rev) {
    const c = await prisma.concept.findFirst({ where: { id: conceptId, userId }, select: { name: true, card: true, cardRev: true } });
    if (!c) return null;
    const want = rev && rev > 0 ? rev : c.cardRev;
    const row = want > 0 ? await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId, rev: { lte: want } }, orderBy: { rev: "desc" } }) : null;
    if (row) {
      try {
        const card = parseTypedCard(row.card);
        const facts = await prisma.conceptFact.findMany({ where: { userId, id: { in: cardFactIds(card) } } });
        return { kind: "typed", card, facts: new Map(facts.map((f) => [f.id, toRenderedFact(f)])) };
      } catch { /* a broken revision falls back to the v1 card */ }
    }
    try { return { kind: "legacy", name: c.name, card: parseCard(c.card) }; } catch { return null; }
  },
  citedPages: (userId, factIds) => citedPageText(userId, factIds),
  async pageTexts(userId, sourceId, pages) {
    const rows = pages.length ? await prisma.conceptSourcePage.findMany({ where: { userId, sourceId, page: { in: [...pages] } }, select: { page: true, text: true, tableText: true } }) : [];
    return new Map(rows.map((r) => [r.page, [r.text, r.tableText].filter(Boolean).join("\n")]));
  },
  lexicon: (userId, moduleCode) => moduleLexicon(userId, moduleCode),
  chem: (userId) => chemEnabledForUser(userId),
};

/** An element as the prompt shows it: call-local id (E1…), its original id kept. */
export interface ShownElement extends ItemElement { original: string }
/**
 * The elements in the order and with the ids a call shows them: E1…En in item order, or — an
 * audit (K-D7, book §5.3.7) — in an order seeded by the attempt and never the item's own, so the
 * second grading never reads the first one's element order. Composer and reducer call it alike, so a reply's E3 maps
 * back to the same element.
 */
export function shownElements(elements: readonly ItemElement[], shuffleSeed: string | null = null): ShownElement[] {
  let order = shuffleSeed ? seededOrder(elements, `audit|${shuffleSeed}`, (e) => e.id) : [...elements];
  // A draw that landed on the item's own order is turned by one: an audit never reads the first order.
  if (shuffleSeed && order.length > 1 && order.every((e, i) => e.id === elements[i].id)) order = [...order.slice(1), order[0]];
  return order.map((e, i) => ({ ...e, id: `E${i + 1}`, original: e.id }));
}
/** Images a deep, audit or appeal call carries at most (D47; a coalesced micro call keeps to the
 *  same number through `team-drain.ts › MICRO_CALL_MAX_IMAGES`). */
export const CALL_MAX_IMAGES = 20;
/**
 * How many of each step's sketches one call shows (D47): all when they fit; else one per step in
 * turn, from the last step (his final answer) back to the first, until CALL_MAX_IMAGES — so every
 * step keeps some and none crowds the others out.
 */
export function imageShares(counts: readonly number[], max: number = CALL_MAX_IMAGES): number[] {
  const shares = counts.map(() => 0);
  for (let left = max, moved = true; left > 0 && moved;) {
    moved = false;
    for (let i = counts.length - 1; i >= 0 && left > 0; i--) if (shares[i] < counts[i]) { shares[i]++; left--; moved = true; }
  }
  return shares;
}
/** A reply's marks with their original element ids (unknown call-local ids kept, for the warning). */
export function marksBack(marks: readonly RawMark[], shown: readonly ShownElement[]): RawMark[] {
  return marks.map((m) => ({ ...m, id: shown.find((e) => e.id === m.id)?.original ?? m.id }));
}

/** His answer as the grader reads it: a statement's reason behind the verdict he tapped (the
 *  micro-grader judges both together, [owner, 2026-10-23]), every other answer as he typed it. */
export function answerOf(a: Pick<GradeAttempt, "answerText" | "payload">, family: ItemFamily, language: string): string {
  const text = a.answerText.trim();
  if (family !== "statement" || typeof a.payload.verdict !== "boolean") return text;
  const said = language === "english" ? (a.payload.verdict ? "True." : "False.") : (a.payload.verdict ? "Stimmt." : "Stimmt nicht.");
  return `${said} ${text}`.trim();
}
