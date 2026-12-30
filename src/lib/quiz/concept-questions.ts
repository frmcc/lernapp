/**
 * The Konzept-Lernen question writer's request and reply (docs/concepts.md §4): the ITEM
 * blocks one call answers, the parser for its QUESTION blocks, and the validation code
 * applies to every question before it is stored.
 *
 * Code, not the model, owns the bookkeeping: the Stufe and kind of a question come from its
 * item, never from the reply; an unknown ITEM is dropped; a question that fails validation
 * leaves its slot as question debt. Nothing here calls a model.
 */
import { bulletList, fieldValue, idList, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { cardText, planFor, type ConceptCard, type Stufe } from "@/lib/concepts/concept-card";
import { cognitiveOpFromLabel, type CognitiveOp } from "@/lib/quiz/quiz-level-specs";
import type { QuizPart } from "@/lib/quiz/quiz-stage";

export type QuestionKind = "first" | "normal" | "relearn" | "maintenance";

export interface WriterLecture {
  /** L1…; the id the items point to. */
  id: string;
  title: string;
  summary: string;
  notation: string;
}

export interface WriterSlot {
  /** S1…; the id the model must return. */
  item: string;
  handle: string;
  conceptName: string;
  lectureId: string;
  stufe: Stufe;
  kind: QuestionKind;
  slot: 1 | 2;
  count: 1 | 2;
  card: ConceptCard;
  partners: { name: string; card: ConceptCard }[];
  previous: string[];
  lastResult: string | null;
  alsoCandidates: { handle: string; name: string; card: ConceptCard }[];
  /** A leech (docs/concepts.md §5): the writer changes the representation (a worked example
   *  or a contrast pair). Sent as `CHANGE_REPRESENTATION: yes|no`. */
  changeRepresentation: boolean;
  /** After 2 consecutive failed writes: the near-duplicate check uses NEAR_DUPLICATE_RELAXED. */
  relaxDuplicates: boolean;
}

export interface WrittenQuestion {
  item: string;
  slot: WriterSlot;
  operation: CognitiveOp | null;
  angle: string;
  also: string[];
  expected: string[];
  text: string;
}

export interface WriterResult {
  questions: WrittenQuestion[];
  /** Slots without a valid question: question debt, with the reason. */
  debts: { item: string; reason: string }[];
  warnings: string[];
}

const QUESTION_FIELDS = ["ITEM", "SLOT", "OPERATION", "ANGLE", "ALSO", "EXPECTED", "TEXT"] as const;
const MIN_CHARS = 40;
const MAX_CHARS = 900;
/** A line opening with a lettered option ("A)", "(b)", "C."): three or more distinct letters
 *  are answer options; two labelled statements to compare or classify are legitimate. */
const OPTION_LINE_RE = /^\s*\(?([A-Da-d])[).:]\s+\S/gm;
const CLOZE_RE = /_{3,}|\[\s*\.{3}\s*\]/;
/** Near-duplicate threshold on word trigrams; relaxed after repeated failed writes
 *  (`WriterSlot.relaxDuplicates`). */
export const NEAR_DUPLICATE = 0.6;
export const NEAR_DUPLICATE_RELAXED = 0.8;

/** The user parts of one writer call: lecture context, then one ITEM block per slot. */
export function writerUserParts(lectures: readonly WriterLecture[], slots: readonly WriterSlot[], language: string): QuizPart[] {
  const en = language === "english";
  const lectureText = lectures.map((l) =>
    `===LECTURE_START===\nLECTURE: ${l.id}\nTITLE: ${l.title}\nSUMMARY: ${l.summary}\nNOTATION: ${l.notation || "-"}\n===LECTURE_END===`).join("\n\n");
  const itemText = slots.map((s) => [
    "===ITEM_START===",
    `ITEM: ${s.item}`,
    `CONCEPT: ${s.conceptName}`,
    `LECTURE: ${s.lectureId}`,
    `LEVEL: ${s.stufe}`,
    `KIND: ${s.kind}`,
    `SLOT: ${s.slot}`,
    `COUNT: ${s.count}`,
    `CARD:\n${cardText(s.conceptName, s.card)}`,
    `PLAN_FOR_LEVEL: ${planFor(s.card, s.stufe) || "-"}`,
    `PARTNERS:${s.partners.length ? "\n" + s.partners.map((p) => cardText(p.name, p.card, { partner: true })).join("\n\n") : " -"}`,
    `PREVIOUS:${s.previous.length ? "\n" + s.previous.map((q) => `- ${q}`).join("\n") : " -"}`,
    `LAST_RESULT: ${s.lastResult || "-"}`,
    `CHANGE_REPRESENTATION: ${s.changeRepresentation ? "yes" : "no"}`,
    `ALSO_CANDIDATES:${s.alsoCandidates.length ? "\n" + s.alsoCandidates.map((c) => `- ${c.handle}: ${c.name} — ${c.card.definition}`).join("\n") : " -"}`,
    "===ITEM_END===",
  ].join("\n")).join("\n\n");
  return [
    { text: lectureText },
    { text: itemText },
    { text: en ? "Write one question per ITEM now." : "Schreibe jetzt eine Frage pro ITEM." },
  ];
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Word-trigram Jaccard similarity of two texts (0…1). */
export function trigramJaccard(a: string, b: string): number {
  const grams = (s: string) => {
    const w = words(s);
    const out = new Set<string>();
    for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
    return out;
  };
  const x = grams(a);
  const y = grams(b);
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const g of x) if (y.has(g)) inter++;
  return inter / (x.size + y.size - inter);
}

/** Why a question text may not be stored, or null when it passes. */
export function rejectQuestion(text: string, previous: readonly string[], threshold: number = NEAR_DUPLICATE): string | null {
  const t = text.trim();
  if (t.length < MIN_CHARS) return `too short (${t.length} < ${MIN_CHARS} chars)`;
  if (t.length > MAX_CHARS) return `too long (${t.length} > ${MAX_CHARS} chars)`;
  const letters = new Set([...t.matchAll(OPTION_LINE_RE)].map((m) => m[1].toUpperCase()));
  if (letters.size >= 3) return "answer options (multiple choice)";
  if (CLOZE_RE.test(t)) return "fill-in-the-blank";
  const dup = previous.find((p) => trigramJaccard(t, p) >= threshold);
  if (dup) return "near-duplicate of an earlier question";
  return null;
}

/** Parses a writer reply against the call's slots. Never throws. */
export function parseQuestions(text: string, slots: readonly WriterSlot[]): WriterResult {
  const bySlot = new Map(slots.map((s) => [s.item.toUpperCase(), s]));
  const questions: WrittenQuestion[] = [];
  const warnings: string[] = [];
  const done = new Set<string>();
  for (const body of splitMarkedBlocks(text, "QUESTION")) {
    const f = readFields(body, QUESTION_FIELDS);
    const item = (fieldValue(f, "ITEM") ?? "").toUpperCase();
    const slot = bySlot.get(item);
    if (!slot) { warnings.push(`unknown ITEM ${item || "?"} — dropped`); continue; }
    if (done.has(item)) { warnings.push(`ITEM ${item} answered twice — the first kept`); continue; }
    const questionText = fieldValue(f, "TEXT") ?? "";
    const reason = rejectQuestion(questionText, slot.previous, slot.relaxDuplicates ? NEAR_DUPLICATE_RELAXED : NEAR_DUPLICATE);
    if (reason) { warnings.push(`ITEM ${item}: ${reason}`); continue; }
    done.add(item);
    questions.push({
      item: slot.item,
      slot,
      operation: cognitiveOpFromLabel(fieldValue(f, "OPERATION")),
      angle: fieldValue(f, "ANGLE") ?? "",
      also: idList(fieldValue(f, "ALSO")).filter((h) => slot.alsoCandidates.some((c) => c.handle === h)),
      expected: bulletList(fieldValue(f, "EXPECTED")),
      text: questionText.trim(),
    });
  }
  const debts = slots.filter((s) => !done.has(s.item.toUpperCase())).map((s) => ({
    item: s.item,
    reason: warnings.find((w) => w.startsWith(`ITEM ${s.item.toUpperCase()}:`))?.replace(/^ITEM \S+: /, "") ?? "no question returned",
  }));
  return { questions, debts, warnings };
}
