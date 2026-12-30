/**
 * The micro-grader's entries (book §5.3.7, §7.16; split out of `team-grade-io.ts` along its size cap in the P9h5 part-B review round):
 * one answer of a micro call as code shows it to the model and later decides against it (`MicroEntry`, `microEntry`, `microElements`).
 * [owner, 2026-10-23] Every typed answer goes to the AI, one entry each: a key as TYPE term ([owner, 2026-11-01] code's reading of it
 * never reaches the model — no closer term or minimal pair of code's in CONFUSIONS, only the concept's partners), a list as ONE TYPE
 * list entry (every member an element, ORDERED for an ordered set), a calculation as TYPE calc (each number key he filled an
 * element with its Musterlösung quote as the evidence, then the line his stage asks). Read by the composer (`team-grade-io.ts`' micro IO, its appeal context) and the reducer
 * (`src/lib/team/team-grade-reducers.ts`' micro grader). DB reads behind `GradeReads`.
 */
import type { ItemElement, NumberKey } from "@/lib/concepts/concept-item-types";
import { formatNumberKey } from "@/lib/concepts/concept-keyed-grade";
import type { ItemConcept, ItemFact } from "@/lib/quiz/team-items-reads";
import {
  MICRO_TYPES, answerOf, shownElements, type GradeAttempt, type GradeItem, type GradeReads, type MicroTaskInput, type MicroType, type ShownElement,
} from "@/lib/grading/team-grade-reads";

/** What an element's evidence line shows: a fact's anchor and page (a number key's: its Musterlösung quote), and its text. */
export type MicroEvidence = Pick<ItemFact, "anchor" | "page" | "text">;
/** One answer of a micro call: what code shows the model and later decides against. CONFUSIONS are the concept's `partners` only —
 *  [owner, 2026-11-01] code's matcher hints (a closer term, his own term as a minimal pair) were dropped: the AI judges unbiased. */
export interface MicroEntry {
  q: string; taskId: string; attempt: GradeAttempt; item: GradeItem; type: MicroType; cue: string; answer: string;
  elements: ItemElement[]; shown: ShownElement[]; facts: Map<string, MicroEvidence>; partners: ItemConcept["partners"];
  /** A list's ORDERED line; a statement's KEY (`true` | `false`: is the statement true?), else null. */
  ordered: boolean; key: "true" | "false" | null;
}

/** A key's or a list member's element text: its label with every other accepted form. */
const termText = (k: { label: string; keyAlt?: string; accept: readonly { form: string }[] }): string => {
  const forms = [...new Set([k.keyAlt, ...k.accept.map((a) => a.form)].filter((f): f is string => !!f && f !== k.label))];
  return forms.length ? `${k.label} (${forms.join(", ")})` : k.label;
};
/** A list member's element id: its index into the secret's members (the reducer reads its hit by it). */
export const memberElementId = (i: number) => `M${i}`;
/** A number key's element id and the evidence key of its Musterlösung quote (no fact: `isKeyEvidence`). */
const keyElementId = (id: string) => `K:${id}`;
const keyEvidenceId = (id: string) => `key:${id}`;
export const isKeyEvidence = (id: string): boolean => id.startsWith("key:");

/** The number keys a calculation answer was graded on (`codeResult.fields`, in their order), from the secret. */
function askedKeys(item: GradeItem, codeResult: unknown): NumberKey[] {
  const s = item.secret;
  if (s?.family !== "procedure") return [];
  const all = new Map([...s.steps.flatMap((x) => x.result), ...s.final].map((k) => [k.id, k]));
  const fields = (codeResult as { fields?: { key?: unknown }[] } | null)?.fields ?? [];
  return fields.flatMap((f) => { const k = typeof f.key === "string" ? all.get(f.key) : undefined; return k ? [k] : []; });
}

/** The elements a micro type grades: an item's own, a key as E1 (term), every member (list), a calculation's number keys and
 *  its line (calc: the self-explanation of a worked item, else the interpretation). */
export function microElements(item: GradeItem, type: MicroType, codeResult: unknown = null, language = "german"): ItemElement[] {
  const s = item.secret;
  if (!s) return [];
  if (s.family === "reverse_cue") return [{ id: "E1", text: termText(s.key), factIds: [s.key.ownerId], core: true, kind: "fact" }];
  if (s.family === "set_recall") {
    return s.members.map((m, i) => ({ m, i })).sort((x, y) => x.m.position - y.m.position)
      .map(({ m, i }) => ({ id: memberElementId(i), text: termText(m), factIds: m.factId ? [m.factId] : [], core: true, kind: "fact" }));
  }
  if (s.family === "procedure") {
    const keys = askedKeys(item, codeResult).map((k): ItemElement => ({ id: keyElementId(k.id), text: `${k.label} = ${formatNumberKey(k, language === "english" ? "english" : "german")}`,
      factIds: [keyEvidenceId(k.id)], core: true, kind: "fact" }));
    return [...keys, ...[item.form === "worked" ? s.selfExplain : s.interpretation].filter((e): e is ItemElement => !!e)];
  }
  return "elements" in s ? s.elements : [];
}
/** The type an answer's task grades by: a list and a calculation by their family (a task enqueued before 2026-10-23 said
 *  term, interpret or self_explain), else the task's own, else the family's. */
const microTypeOf = (raw: unknown, item: GradeItem): MicroType => {
  if (item.family === "set_recall") return "list";
  if (item.family === "procedure") return "calc";
  const t = MICRO_TYPES.find((x) => x === raw);
  if (t) return t;
  if (item.family === "statement") return "reason";
  if (item.family === "reverse_cue") return "term";
  return item.family === "retry" ? "retry" : item.family === "why_wrong" ? "why_wrong" : item.form === "study_brief" ? "study_brief" : "forward";
};

/** A calculation's answer as the grader reads it: each number key he was asked with what he typed in its field, then his line. */
function calcAnswer(a: GradeAttempt, keys: readonly NumberKey[]): string {
  const typed = (a.payload.fields ?? {}) as Record<string, unknown>;
  const line = typeof a.payload.reason === "string" ? a.payload.reason : a.answerText;
  return [...keys.map((k) => `${k.label} = ${typeof typed[k.id] === "string" && (typed[k.id] as string).trim() ? (typed[k.id] as string).trim() : "-"}`), line.trim()].filter(Boolean).join("\n");
}

/** One micro answer's entry (null when its answer or item is gone, or — unless `anyStatus` — the
 *  answer is no longer pending). */
export async function microEntry(reads: GradeReads, userId: string, ref: MicroTaskInput & { taskId: string }, q: string, language: string, opts: { anyStatus?: boolean } = {}): Promise<MicroEntry | null> {
  const [attempt] = await reads.attempts(userId, [ref.attemptId]);
  const item = attempt ? await reads.item(userId, attempt.itemId) : null;
  if (!attempt || !item || (!opts.anyStatus && attempt.status !== "pending")) return null;
  const type = microTypeOf(ref.type, item);
  const elements = microElements(item, type, attempt.codeResult, language);
  const [facts, concepts] = await Promise.all([reads.facts(userId, elements.flatMap((e) => e.factIds)), item.conceptId ? reads.concepts(userId, [item.conceptId]) : Promise.resolve([])]);
  const evidence = new Map<string, MicroEvidence>(facts.map((f) => [f.id, f]));
  const keys = type === "calc" ? askedKeys(item, attempt.codeResult) : [];
  for (const k of keys) evidence.set(keyEvidenceId(k.id), { anchor: k.anchor, page: k.page, text: `${k.label} = ${formatNumberKey(k)}` });
  const s = item.secret;
  return {
    q, taskId: ref.taskId, attempt, item, type, cue: item.text, answer: type === "calc" ? calcAnswer(attempt, keys) : answerOf(attempt, item.family, language),
    elements, shown: shownElements(elements), facts: evidence, partners: concepts[0]?.partners ?? [],
    ordered: s?.family === "set_recall" && s.ordered, key: s?.family === "statement" ? (s.verdict === "true" ? "true" : "false") : null,
  };
}
