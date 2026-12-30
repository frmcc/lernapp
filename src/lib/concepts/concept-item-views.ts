/**
 * How the Runde serves an item (book §5.3.1, §6.4, K-U7; split from `concept-items-store.ts` along
 * the size cap): never its secret — options in a shuffled order his letter maps back through, the
 * header rule, „Laut Vorlesung:“, a procedure stage's shown and blank steps (P14: each field under
 * its step, no step text naming a number he is asked) — and the lecture numbers and fact source
 * lines every view names, read from the database, never from model text.
 */
// SECTIONS (grep "^// §"): §1 options and sources · §2 serving · §3 procedure stages
import { prisma } from "@/lib/db";
import type { CardKind } from "@/lib/concepts/concept-facts";
import type { Depth, DepthForm, ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ItemSecret, NumberKey } from "@/lib/concepts/concept-item-types";
import { isRelearnItem, secretOf, type ItemRow } from "@/lib/concepts/concept-items-store";
import { orderTimeOf } from "@/lib/concepts/concept-lecture-order";
import { keyFormsOf } from "@/lib/concepts/concept-match";
import { contentTokens, normalizeDe, withParts } from "@/lib/concepts/concept-normalize";
import { namesKeyValue } from "@/lib/concepts/concept-procedure-keys";
import type { AnswerMode, ImageCheckView, RundeItemView, SourceRef } from "@/lib/concepts/study-views";

type Lang = "german" | "english";
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

// §1 options and sources

export const OPTION_LETTERS = ["A", "B", "C", "D", "E"] as const;
type Letter = (typeof OPTION_LETTERS)[number];
/** FNV-1a over a string (32 bits). */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** The serve order of `n` options: a permutation seeded by hash(itemId, exposures) (book §5.3.1),
 *  so a reload shows the same order and his letter maps back (`optionIndexOf`). Position p shows
 *  option `order[p]`. */
export function optionOrder(itemId: string, exposures: number, n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  let seed = hash32(`${itemId}|${exposures}`) || 1;
  for (let i = n - 1; i > 0; i--) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0;
    const j = seed % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** The option index his letter picked, null for none or an unknown letter. */
export function optionIndexOf(letter: string | null | undefined, order: readonly number[]): number | null {
  const p = OPTION_LETTERS.indexOf((letter ?? "").trim().toUpperCase() as Letter);
  return p >= 0 && p < order.length ? order[p] : null;
}

export const letterOf = (index: number, order: readonly number[]): string | null => (order.indexOf(index) >= 0 ? OPTION_LETTERS[order.indexOf(index)] : null);
/** A lecture as the headers and source lines name it („VL n“ = the n-th upload of its module). */
export interface LectureInfo { id: string; no: number; title: string; moduleCode: string; subjectMain: string }
/** „VL n“ and title per lecture: n counts the uploads of its module (semester + subject) in his order (upload order unless
 *  he moved one, `concept-lecture-order.ts › orderTimeOf`), as `concept-team-view.ts › lectureNumberOf` does, in two queries for any number. */
export async function lectureInfo(userId: string, lectureIds: readonly string[]): Promise<Map<string, LectureInfo>> {
  const ids = [...new Set(lectureIds)].filter(Boolean);
  const out = new Map<string, LectureInfo>();
  if (!ids.length) return out;
  const own = await prisma.conceptLecture.findMany({ where: { userId, id: { in: ids } }, select: { id: true, uploadId: true, title: true, moduleCode: true, semester: true, subjectMain: true } });
  const modules = [...new Map(own.map((l) => [`${l.semester}|${l.subjectMain}`, { semester: l.semester, subjectMain: l.subjectMain }])).values()];
  const all = await prisma.conceptLecture.findMany({ where: { userId, OR: modules }, select: { uploadId: true, semester: true, subjectMain: true, createdAt: true, orderAt: true } });
  const first = new Map<string, number>();
  for (const l of all) {
    const k = `${l.semester}|${l.subjectMain}|${l.uploadId}`;
    first.set(k, Math.min(first.get(k) ?? Infinity, orderTimeOf(l)));
  }
  for (const l of own) {
    const mine = first.get(`${l.semester}|${l.subjectMain}|${l.uploadId}`) ?? 0;
    const no = 1 + [...first.entries()].filter(([k, t]) => k.startsWith(`${l.semester}|${l.subjectMain}|`) && !k.endsWith(`|${l.uploadId}`) && t < mine).length;
    out.set(l.id, { id: l.id, no, title: l.title, moduleCode: l.moduleCode, subjectMain: l.subjectMain });
  }
  return out;
}

/** The source line of each fact (lecture, file, page, verbatim anchor; the module's name for a derived
 *  code, VIS11-1), from the database — never from model text (book §5.3 invariants). */
export async function factSources(userId: string, factIds: readonly string[], lectures?: Map<string, LectureInfo>): Promise<Map<string, SourceRef>> {
  const ids = [...new Set(factIds)].filter(Boolean);
  if (!ids.length) return new Map();
  const facts = await prisma.conceptFact.findMany({ where: { userId, id: { in: ids } }, select: { id: true, lectureId: true, sourceId: true, page: true, anchor: true, anchorKind: true, moduleCode: true } });
  const known = lectures ?? new Map<string, LectureInfo>();
  const missing = facts.map((f) => f.lectureId).filter((id) => !known.has(id));
  if (missing.length) for (const [k, v] of await lectureInfo(userId, missing)) known.set(k, v);
  return new Map(facts.map((f) => {
    const l = known.get(f.lectureId);
    return [f.id, {
      lectureId: f.lectureId, lectureNo: l?.no ?? 0, lectureTitle: l?.title ?? "", moduleCode: l?.moduleCode || f.moduleCode, moduleName: l?.subjectMain, sourceId: f.sourceId,
      page: f.page > 0 ? f.page : null, anchor: f.anchor || null, anchorKind: f.anchorKind === "figure" || f.anchorKind === "image" ? f.anchorKind : "text",
    }];
  }));
}

// §2 serving

const QUICK: ReadonlySet<string> = new Set(["reverse_cue", "forward_cue", "set_recall", "statement", "single_choice", "why_wrong"]);
const ANSWER_MODE: Record<ItemFamily, AnswerMode> = {
  reverse_cue: "line", forward_cue: "sentence", retry: "sentence", why_wrong: "sentence", set_recall: "lines", single_choice: "choice",
  statement: "verdict", procedure: "numeric", deep: "sheet", integration: "sheet", chain: "chain", case_choice: "choice",
};
/** [owner, 2026-11-24] The question code puts under a ticked case's vignette (`case_choice`): the source text itself asked for a
 *  written assignment („… und warum nicht Y?“), which code cannot rewrite — so the line says that a tick is all it wants. */
export const CASE_QUESTION = {
  german: "Nur ankreuzen, ohne Begründung: Welches Konzept beschreibt das am besten?", english: "Just tick, no reasons needed: which concept does this describe best?",
} as const;

const RUBRIC_HEADINGS = {
  german: { CLAIM: "Behauptung", EVIDENCE: "Evidenz", ALTERNATIVE: "Alternative", LIMIT: "Grenze" },
  english: { CLAIM: "Claim", EVIDENCE: "Evidence", ALTERNATIVE: "Alternative", LIMIT: "Limit" },
} as const;
export const PER_LECTURE = { german: "Laut Vorlesung: ", english: "According to the lecture: " } as const;
/** The printed words an item's answer is made of (its key with its KEY_ALT, ACCEPT and pending
 *  forms, members with theirs, key option, core elements): what a header must never show (K-U7). */
export function answerWordsOf(secret: ItemSecret | null): string[] {
  if (!secret) return [];
  switch (secret.family) {
    case "reverse_cue": return [...keyFormsOf(secret.key), ...(secret.key.persons?.required ?? [])];
    case "set_recall": return secret.members.flatMap((m) => [m.label, ...(m.keyAlt ? [m.keyAlt] : []), ...m.accept.map((a) => a.form)]);
    case "single_choice": return secret.options.filter((o) => o.correct).map((o) => o.text);
    case "statement": return [secret.correction.text];
    case "forward_cue": case "retry": case "why_wrong": return secret.elements.filter((e) => e.core).map((e) => e.text);
    default: return [];
  }
}

const wordSet = (s: string) => withParts(contentTokens(normalizeDe(s))).filter((t) => t.length >= 3 && !/^\d/.test(t));
/** Does the lecture title share a word with the answer (the same word, or ≥ 6 letters in common at
 *  the start, an inflection)? Then the header shows „VL n“ alone. */
export function titleLeaks(title: string, answerWords: readonly string[]): boolean {
  const t = wordSet(title);
  const a = answerWords.flatMap(wordSet);
  return t.some((x) => a.some((y) => x === y || (x.length >= 6 && y.length >= 6 && x.slice(0, 6) === y.slice(0, 6))));
}

/** The form a deep item's label names before its depth (`RundeItemView.depthForm`, `AttemptView.label`;
 *  VIS11-2): its form — a twin's only where its ladder question decided it, by an operation
 *  (`concept-adopt.ts › twinFormOf`) or as a relearn's worked contrast, never twinFormOf's default
 *  „explain“ for a question that named no operation (its depth names it then); null for every other item. */
export function labelFormOf(item: Pick<ItemRow, "family" | "form" | "operation" | "legacyQuestionId">): DepthForm | null {
  if (item.family !== "deep" || !item.form) return null;
  const defaulted = !!item.legacyQuestionId && !item.operation?.trim() && item.form !== "worked_contrast";
  return defaulted ? null : (item.form as DepthForm);
}

export interface ServeContext {
  language: Lang; mode: "study" | "mock"; lecture: LectureInfo | null; conceptName: string | null;
  /** The exposures its serve froze (the option order). */
  exposures: number;
  intake: boolean; criterion: { need: number; have: number } | null; examFormat: boolean; refresh: boolean; estSeconds: number;
  /** A chain's current step (0-based). */
  chainStep?: number;
  /** Planned as a relearn slot (`PlanItemKind` "relearn"): „Wiederholung“. */
  relearn?: boolean;
  retryOf?: RundeItemView["retryOf"];
  /** The first-use tap of a fact read from a picture (`concept-image-facts.ts › imageChecksOf`). */
  imageCheck?: ImageCheckView | null;
}

/**
 * An item as the Runde serves it (book §5.3.1, §6.4): never its secret — no key, ACCEPT form,
 * element, verdict or WHY_WRONG line; options in the serve order with letters; the header rule
 * (K-U7): quick items „VL n“ (+ „ · title“ only when the title holds no answer word) and never the
 * concept (a term's key IS its name, relearn statements included), deep items of depth 1–2,
 * relearn contrasts and RETRYs the concept's name, everything else (depth ≥ 3, chains,
 * integration, procedures, any mock item) the module only — a ticked case too (`case_choice`: its concept is the answer; its
 * text is the source vignette, then `CASE_QUESTION`, its options the concept names in the serve order); a single choice the world lens doubted
 * reads „Laut Vorlesung: …“; a RETRY carries its parent result (K-U2); a study item on a fact read
 * from a picture carries his first-use tap (`imageCheck`, decision (b)); a twin of a ladder question
 * (P11) carries that question's id (`legacyQuestionId`: his draft stays under the ladder desk's key,
 * `runde-sync.ts › draftKeysOf`), every other item no such key. [P11 visual check] A deep item carries
 * its form, which its label names before its depth (`depthForm`, VIS11-2; a twin's as `labelFormOf`
 * decides); a twin keeps the title its ladder card showed (`src/components/concepts/ConceptSitting.tsx`):
 * its concept's name where the ladder named it (Stufe 1–2, relearn — the same rule), else its
 * lecture's title, the topic, without „· Stufe n“ — never the family label (VIS11-3).
 */
export function serveItemView(item: ItemRow, ctx: ServeContext): RundeItemView {
  const secret = secretOf(item);
  const payload = json<Record<string, unknown>>(item.payload, {});
  const family = item.family as ItemFamily;
  const de = ctx.language !== "english";
  const relearn = !!ctx.relearn || isRelearnItem(item);
  const quick = QUICK.has(family);
  const named = ctx.mode !== "mock" && (family === "retry" || (family === "deep" && (relearn || (item.depth ?? 0) <= 2)));
  const ladderTitle = item.legacyQuestionId && ctx.mode !== "mock" ? ctx.lecture?.title.trim() || null : null;
  const depthForm = labelFormOf(item);
  const lectureLabel = ctx.lecture ? `${de ? "VL" : "Lecture"} ${ctx.lecture.no}` : "";
  const headerLecture = ctx.mode === "mock" || !quick || !lectureLabel ? ""
    : ctx.lecture?.title && !titleLeaks(ctx.lecture.title, answerWordsOf(secret)) ? `${lectureLabel} · ${ctx.lecture.title}` : lectureLabel;
  const view: RundeItemView = {
    id: item.id, family, integrationForm: family === "integration" ? (item.form as RundeItemView["integrationForm"]) : null, labelKey: relearn ? "relearn" : null,
    ...(depthForm ? { depthForm } : {}),
    // [owner, 2026-10-23] the AI grades every typed answer, code only a tapped option (a statement's bare tap too)
    answerMode: ANSWER_MODE[family], gradedBy: family === "single_choice" || family === "case_choice" ? "code" : family === "deep" || family === "chain" || family === "integration" ? "pro" : "flash",
    confidenceMode: ctx.mode === "mock" ? "none" : family === "deep" || family === "chain" || family === "integration" || (family === "procedure" && item.form === "full") ? "three"
      : family === "procedure" ? "none" : "guess_flag",
    moduleCode: item.moduleCode, moduleName: item.subjectMain, headerLecture, headerConcept: (named ? ctx.conceptName : null) ?? ladderTitle,
    depth: (item.depth ?? null) as Depth | null, kind: (item.cardKind ?? null) as CardKind | null, text: item.text,
    intake: ctx.intake, criterion: ctx.criterion, examFormat: ctx.examFormat || !!item.examFormat, refresh: ctx.refresh, estSeconds: ctx.estSeconds,
    ...(item.legacyQuestionId ? { legacyQuestionId: item.legacyQuestionId } : {}),
  };
  if (secret?.family === "single_choice") {
    const order = optionOrder(item.id, ctx.exposures, secret.options.length);
    view.options = order.map((i, p) => ({ key: OPTION_LETTERS[p], text: secret.options[i].text }));
    if (item.lectureOnly) view.text = PER_LECTURE[ctx.language] + item.text;
  }
  if (secret?.family === "case_choice") {
    const order = optionOrder(item.id, ctx.exposures, secret.options.length);
    view.options = order.map((i, p) => ({ key: OPTION_LETTERS[p], text: secret.options[i].text }));
    view.text = `${item.text.trim()}\n\n${CASE_QUESTION[ctx.language]}`;
  }
  if (family === "statement") view.statement = item.text;
  if (secret?.family === "set_recall") {
    view.set = { ordered: typeof payload.ordered === "boolean" ? payload.ordered : secret.ordered, showSize: payload.complete !== false,
      size: typeof payload.count === "number" ? payload.count : secret.members.length };
  }
  if (secret?.family === "chain" && secret.steps.length) {
    const k = Math.min(Math.max(0, ctx.chainStep ?? 0), secret.steps.length - 1);
    view.chain = { stepCount: secret.steps.length, step: { key: secret.steps[k].id, prompt: secret.steps[k].text } };
  }
  if (secret?.family === "procedure") view.procedure = procedureView(secret, item.form, payload, de);
  if (secret?.family === "integration") view.rubricHeadings = secret.rubric ? secret.rubric.map((r) => RUBRIC_HEADINGS[ctx.language][r.id]) : null;
  if (ctx.retryOf !== undefined) view.retryOf = ctx.retryOf;
  if (ctx.imageCheck && ctx.mode !== "mock") view.imageCheck = ctx.imageCheck;
  return view;
}

// §3 procedure stages

type ProcedureSecret = Extract<ItemSecret, { family: "procedure" }>;
const stageOf = (form: string | null): "worked" | "faded" | "full" => (form === "worked" || form === "faded" ? form : "full");
/** The first blank step of a stage (D60, backward fading): worked none, faded the last step (or
 *  the last `payload.blankSteps`), full every step (the task alone). */
function blankFromOf(s: ProcedureSecret, form: string | null, payload: Record<string, unknown>): number {
  const st = stageOf(form);
  return st === "faded" ? Math.max(0, s.steps.length - (typeof payload.blankSteps === "number" ? payload.blankSteps : 1)) : st === "full" ? 0 : s.steps.length;
}

/** The keys he fills in at a stage, each with the 1-based step it stands under: faded the blank steps'
 *  results, full the FINAL keys (no step), worked none. */
function askedOf(s: ProcedureSecret, form: string | null, payload: Record<string, unknown>): { key: NumberKey; step: number | null }[] {
  const st = stageOf(form);
  if (st === "full") return s.final.map((key) => ({ key, step: null }));
  if (st === "worked") return [];
  const from = Math.trunc(blankFromOf(s, form, payload));   // as `slice` read it before P14
  return s.steps.flatMap((x, i) => (i >= from ? x.result.map((key) => ({ key, step: i + 1 })) : []));
}

/** The number keys he fills in at a stage: faded the blank steps' results, full the FINAL keys. */
export function procedureKeysOf(s: ProcedureSecret, form: string | null, payload: Record<string, unknown>): NumberKey[] {
  return askedOf(s, form, payload).map((a) => a.key);
}

const SELF_EXPLAIN = { de: "Erkläre in einem Satz, warum der letzte Schritt so gerechnet wird.", en: "Explain in one sentence why the last step is computed this way." } as const;
const INTERPRET = { de: "Was bedeutet das Ergebnis? Ein Satz.", en: "What does the result mean? One sentence." } as const;

/** SK-01 (P14): a faded item's step text — shown or blank — that names a key the item asks
 *  (`concept-procedure-keys.ts › namesKeyValue`) reads „{labels} berechnen“ / "Compute {labels}" of the
 *  step's own keys instead: „t = (4,5 − 3,2)/0,55 = 2,36“ → „t berechnen“ (a step without a key, which
 *  no sheet builds: „Schritt {n} berechnen“). */
function stepText(step: ProcedureSecret["steps"][number], n: number, asked: readonly NumberKey[], de: boolean): string {
  if (!asked.length || !namesKeyValue(step.text, asked)) return step.text;
  const labels = [...new Set(step.result.map((k) => k.label.trim()).filter(Boolean))].join(", ") || (de ? `Schritt ${n}` : `step ${n}`);
  return de ? `${labels} berechnen` : `Compute ${labels}`;
}

/**
 * A procedure stage as served (book §5.3.1, §6.4, D60): shown steps carry their results, blank ones
 * become the fields. [P14] Each field names its step (`step`; a full item's FINAL fields none); a
 * faded item's step texts never name a number it asks (`stepText`, SK-01); a worked item always
 * asks its self-explanation — the author's question, else code's line (without
 * `secret.selfExplain` a non-empty sentence counts, `concept-attempt-grade.ts › gradeAnswer`); a
 * faded or full item whose Musterlösung states an interpretation asks for it in one sentence (his
 * line goes out as `AttemptRequest.reason`).
 */
function procedureView(s: ProcedureSecret, form: string | null, payload: Record<string, unknown>, de: boolean): NonNullable<RundeItemView["procedure"]> {
  const st = stageOf(form);
  const blankFrom = blankFromOf(s, form, payload);
  const asked = askedOf(s, form, payload);
  const masked = st === "faded" ? asked.map((a) => a.key) : [];
  const show = (keys: readonly NumberKey[]) =>
    keys.map((k) => `${k.label} = ${de ? k.value.toFixed(k.decimals).replace(".", ",") : k.value.toFixed(k.decimals)}${k.unit ? ` ${k.unit}` : ""}`).join("; ");
  const steps = st === "full" ? [] : s.steps.map((x, i) => ({ id: x.id, text: stepText(x, i + 1, masked, de), shown: i < blankFrom ? show(x.result) : null, blank: i >= blankFrom }));
  const prompt = typeof payload.selfExplain === "string" && payload.selfExplain.trim() ? payload.selfExplain : null;
  return {
    stage: st, steps, fields: asked.map(({ key, step }) => ({ key: key.id, label: key.label, unit: key.unit, step })),
    table: Array.isArray(payload.table) ? (payload.table as string[][]) : null,
    selfExplain: st === "worked" ? prompt ?? SELF_EXPLAIN[de ? "de" : "en"] : null,
    interpretation: st !== "worked" && s.interpretation ? INTERPRET[de ? "de" : "en"] : null,
  };
}
