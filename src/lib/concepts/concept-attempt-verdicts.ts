/**
 * The verdict and the pro grade he reads about one answer (book §6.4 „Instant feedback“ and
 * `ConceptDeepResult`; split from `concept-attempt-views.ts` along the size cap, P14). [owner,
 * 2026-10-23] „Prüfen“ shows only what the PDF says (D6): the grade and the anchors of the facts the
 * item is bound to — a calculation's Musterlösung quotes —, never a model's words nor code's rendering
 * of the key. Both read what `concept-attempt-views.ts › readAttemptViews` loaded (`ViewData`); no
 * query here. Anchors appear only in a recorded attempt's view; a sealed mock answer gets neither
 * (book §5.3 invariants).
 */
// SECTIONS (grep "^// §"): §1 what the views read · §2 verdicts and grades
import type { ConceptAttempt, ConceptRunde } from "@prisma/client";
import type { ItemElement, ItemSecret, TermMatch } from "@/lib/concepts/concept-item-types";
import { overrideAllowed, type SetGrade, type StatementMatch } from "@/lib/concepts/concept-keyed-grade";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import { chainElementId } from "@/lib/concepts/concept-verdicts";
import type { ItemRow } from "@/lib/concepts/concept-items-store";
import { procedureKeysOf } from "@/lib/concepts/concept-item-views";
import { DEEPISH, type Lang } from "@/lib/concepts/concept-attempt-grade";
import type { ConceptImageRef } from "@/lib/concepts/concept-image-contract";
import type { DeepGradeView, SourceRef, VerdictView } from "@/lib/concepts/study-views";

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

// §1 what the views read

/** What `concept-attempt-views.ts › readAttemptViews` loads once for the attempts it shows. */
export interface ViewData {
  language: Lang; today: number; items: Map<string, ItemRow>; sources: Map<string, SourceRef>;
  concepts: Map<string, { name: string }>; images?: Map<string, ConceptImageRef>;
  follow: Map<string, { id: string; text: string }>; runden: Map<string, ConceptRunde>;
  tasks: { key: string; status: string; input: string }[];
}

/** A secret's gradable elements (a chain's step elements under their step ids). Given its stage (`form`), a
 *  procedure's are only the line `grader_micro` marks [P14]: the self-explanation (worked), else the interpretation. */
export const elementsOf = (s: ItemSecret | null, form?: string | null): ItemElement[] => {
  if (!s) return [];
  if (s.family === "chain") return s.steps.flatMap((st) => st.elements.map((e) => ({ ...e, id: chainElementId(st.id, e.id) })));
  if (s.family === "procedure") return (form === undefined ? [s.selfExplain, s.interpretation] : [form === "worked" ? s.selfExplain : s.interpretation]).filter((e): e is ItemElement => !!e);
  return "elements" in s ? s.elements : [];
};

/** The key fact of a quick item. [P14 review SPEC14-04] A calculation's source is its Musterlösung: only the
 *  line its stage asked can cite a slide — a worked item's self-explanation from the procedure's „when“ fact. */
function keyFactOf(s: ItemSecret, item: ItemRow): string | null {
  if (s.family === "reverse_cue") return s.key.ownerId;
  if (s.family === "single_choice" || s.family === "statement") return s.factId;
  if (s.family === "procedure") return elementsOf(s, item.form).find((e) => e.core)?.factIds[0] ?? null;
  return elementsOf(s).find((e) => e.core)?.factIds[0] ?? targetsOf(item.targets).facts[0] ?? null;
}

/** The facts an item is bound to, in the order its result quotes them (D6, [owner, 2026-10-23]): the key fact
 *  first, then a list's members by position, a statement's correction and elements, a single choice's key
 *  option (never a distractor's), a ticked case's own list (its source's assign facts, then its core elements'), the line a
 *  calculation's stage asked, else its elements' facts in order
 *  (a deep, chain or integration item's core elements first). `concept-attempt-views.ts › loadViews` reads
 *  their sources. */
export function boundFactIds(s: ItemSecret | null, item: ItemRow): string[] {
  if (!s) return [];
  const rest = s.family === "set_recall" ? [...s.members].sort((x, y) => x.position - y.position).map((m) => m.factId)
    : s.family === "single_choice" ? s.options.filter((o) => o.correct).flatMap((o) => o.factIds)
    : s.family === "case_choice" ? s.factIds
    : s.family === "statement" ? [...s.correction.factIds, ...s.elements.flatMap((e) => e.factIds)]
    : s.family === "procedure" ? elementsOf(s, item.form).flatMap((e) => e.factIds)
    : (DEEPISH.has(s.family) ? [...elementsOf(s)].sort((x, y) => Number(y.core) - Number(x.core)) : elementsOf(s)).flatMap((e) => e.factIds);
  return [...new Set([keyFactOf(s, item), ...rest].filter((f): f is string => !!f))];
}

/** Sources once each by what they print: anchor (a figure's none) and page. */
function distinct(sources: readonly (SourceRef | null | undefined)[]): SourceRef[] {
  const seen = new Set<string>();
  return sources.filter((x): x is SourceRef => {
    if (!x) return false;
    const k = `${x.sheet ? "sheet" : x.lectureId}|${x.anchorKind === "figure" ? "" : x.anchor?.trim() ?? ""}|${x.page ?? ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** A calculation's PDF is its Musterlösung (D6): the anchors of the keys its stage asks and the line it asked
 *  (an interpretation's or a self-explanation's own quote), each „Musterlösung S. n“ without a link; a worked
 *  item's self-explanation from the procedure's „when“ fact cites its slide. */
function sheetSources(s: Extract<ItemSecret, { family: "procedure" }>, item: ItemRow, d: ViewData): SourceRef[] {
  const sheet = (anchor: string, page: number | null): SourceRef => ({
    lectureId: item.lectureId ?? "", lectureNo: 0, lectureTitle: "", moduleCode: item.moduleCode, moduleName: item.subjectMain, sourceId: null, page, anchor, anchorKind: "text", sheet: true,
  });
  // a secret stored before P14 has no steps or FINAL keys to quote
  const asked = Array.isArray(s.steps) && Array.isArray(s.final) ? procedureKeysOf(s, item.form, json<Record<string, unknown>>(item.payload, {})) : [];
  const keys = asked.filter((k) => k.anchor?.trim()).map((k) => sheet(k.anchor, k.page > 0 ? k.page : null));
  const line = elementsOf(s, item.form)[0];
  const said = !line ? [] : line.factIds.length ? line.factIds.map((f) => d.sources.get(f)) : [sheet(line.text, null)];
  return distinct([...keys, ...said]);
}

// §2 verdicts and grades

/**
 * The verdict of a quick or procedure answer (book §6.4 „Instant feedback“; D6, [owner, 2026-10-23]): never
 * before the attempt is recorded; the grade — the AI's (D1) or code's on a tap —, the PDF's words (every
 * bound fact's source, `boundFactIds`; a calculation's Musterlösung quotes), a statement's key, whether
 * „Ich meinte das“ is offered (never on an answer already right: the AI's correct over code's no_match). An answer still with the micro-grader (or left ungraded), „Weiß ich nicht“
 * and „Erst ansehen“ read `dont_know`: the slide alone, the rail reads its state.
 */
export function verdictView(a: ConceptAttempt, item: ItemRow, s: ItemSecret | null, d: ViewData): VerdictView | null {
  const family = item.family;
  const waiting = a.status === "pending" || a.status === "ungraded";
  if (!s || DEEPISH.has(family) || (a.status === "void" && !a.revealedAt) || (a.status !== "graded" && !waiting && !a.revealedAt)) return null;
  const code = json<Record<string, unknown> | null>(a.codeResult, null);
  const v: VerdictView = {
    result: a.gaveUp || a.revealedAt || waiting ? "dont_know" : a.grader === "override" || a.verdict === "correct" ? "correct" : a.verdict === "partial" ? "partial" : "wrong",
    sources: s.family === "procedure" ? sheetSources(s, item, d) : distinct(boundFactIds(s, item).map((f) => d.sources.get(f))), overridable: false,
  };
  if (s.family === "statement") v.statementTruth = (code as StatementMatch | null)?.truth ?? s.verdict === "true";
  // [owner, 2026-11-24] a ticked case: the verdict, the right option (the concept's name) and the bound facts' slides — nothing else
  if (s.family === "case_choice") v.rightOption = s.options.find((o) => o.correct)?.text;
  if ((family === "reverse_cue" || family === "set_recall") && (a.grader === "code" || a.grader === "micro") && a.status === "graded" && a.verdict !== "correct") {
    v.overridable = overrideAllowed(code as TermMatch | SetGrade | null, family, a.gaveUp, { answer: a.answerText, secret: s, cue: item.text }).allowed;
  }
  const image = item.conceptId ? d.images?.get(item.conceptId) : undefined;
  if (image) v.image = image;
  return v;
}

/** A pro grade as he reads it (book §6.4 `ConceptDeepResult`; D6): the AI's verdict (D1), the element facts'
 *  anchors core first, the audit, and what an appeal is checked against — the card revision for an item
 *  with a concept (VIS15-5) and the pages; `mastery` orders the summary's two weakest only. */
export function deepView(a: ConceptAttempt, item: ItemRow, s: ItemSecret | null, d: ViewData): DeepGradeView | null {
  if (!DEEPISH.has(item.family) || (a.status !== "graded" && !(a.status === "void" && a.audit === "disputed"))) return null;
  const sources = distinct(boundFactIds(s, item).map((f) => d.sources.get(f)));
  const pages = [...new Set(elementsOf(s).flatMap((e) => e.factIds).map((f) => d.sources.get(f)?.page ?? null).filter((p): p is number => p !== null))].sort((x, y) => x - y);
  const image = item.conceptId ? d.images?.get(item.conceptId) : undefined;
  return {
    mastery: a.mastery ?? 0, verdict: a.verdict === "pass" ? "pass" : "fail", sources,
    audit: a.audit as DeepGradeView["audit"], cardRev: item.conceptId ? a.cardRev ?? item.cardRev ?? 0 : null, pages,
    ...(image ? { image } : {}),
  };
}
