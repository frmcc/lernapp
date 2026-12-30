/**
 * Konzept-Lernen (v2) grading — the grader's request and reply (docs/concepts.md §4, §6,
 * step 2). ONE call per graded batch: `composeGraderPrompt` builds its system instruction,
 * `graderUserParts` builds its user message (LECTURE blocks, then one ANSWER_ITEM block per
 * graded question, then a closing instruction line), `parseGraderReply`
 * reads the ASSESSMENT blocks and the one BATCH_SUMMARY block back.
 *
 * Sketch/R-plot images follow their own item's block, each as its own part preceded by a
 * caption part ("Q3 — sketch 1" / "Q3 — Skizze 1" by default, so the model can tell which
 * answer a picture belongs to without relying on part order alone); a caller may pass a
 * different `label` per image (say, to distinguish a scan from an R plot) while the pinned
 * default wording stays the fallback.
 *
 * Code, not the model, owns the bookkeeping: a batch-local Q id is assigned by the caller
 * before this module ever sees it; here a block is only ever matched by its own Q field,
 * never by position, so a reordered or partially dropped reply still lands on the right
 * question, exactly as `src/lib/quiz/concept-questions.ts › parseQuestions` matches ITEM.
 * A question the model could not judge — no block at all, "MASTERY: -", or a MASTERY value
 * that will not parse — is RELEASED rather than scored: it stays due, never with a
 * fabricated grade. MASTERY and CORE_GAP always judge the primary concept only; ALSO_CARDS
 * concepts are scored separately under ALSO and never move MASTERY or set CORE_GAP.
 *
 * FEEDBACK is returned verbatim, trimmed: it carries v1's own co_pruefer labels
 * ("Geschätzte Beherrschung dieser Aufgabe" and its siblings; v1's prompt is in
 * legacy/v1/README.md) so
 * `src/lib/grading/feedback-parse.ts › goodAnswerBullets` keeps reading it unchanged — the
 * grader prompt (`src/lib/prompts/grade-concept-grade.prompt.ts`) copies that wording on
 * purpose, in both languages.
 *
 * Nothing here calls a model: dispatch and the two commit points belong to the batch's run
 * file (docs/concepts.md §6, a later step), which imports this module.
 */
import { fieldValue, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { cardText, planFor, type ConceptCard, type Stufe } from "@/lib/concepts/concept-card";
import type { QuestionKind, WriterLecture } from "@/lib/quiz/concept-questions";
import { conceptLanguageSuffix } from "@/lib/quiz/concept-inventory";
import type { QuizPart } from "@/lib/quiz/quiz-stage";
import { chemNotationGradingFor } from "@/lib/prompts/chem-prompts";
import { mathNotationGradingFor } from "@/lib/prompts/math-prompts";
import { psychDidacticsGradingFor } from "@/lib/prompts/psych-prompts";
import { gradePromptsFor } from "@/lib/prompts/grade-prompts";

/** TokenUsageLog action label of the grader call. */
export const GRADER_METER = "concept_grade";

export interface GraderItem {
  /** Q1…Qn, batch-local, assigned by the caller. */
  q: string;
  conceptName: string;
  lectureId: string;
  stufe: Stufe;
  kind: QuestionKind;
  /** The question's cognitive operation label, or null when it has none. */
  operation: string | null;
  card: ConceptCard;
  question: string;
  /** Hidden guidance points (EXPECTED); never shown to the student. */
  expected: string[];
  alsoCards: { handle: string; name: string; card: ConceptCard }[];
  answer: string;
  images?: { label?: string; data: string; mimeType: string }[];
}

export interface GradedAnswer {
  q: string;
  mastery: number | null;
  coreGap: boolean;
  coreGapNote: string;
  problem: boolean;
  problemNote: string;
  /** Secondary-concept scores from ALSO, e.g. { K2: 40, K7: 85 }. */
  also: Record<string, number>;
  nextFocus: string;
  /** The block's FEEDBACK text, verbatim and trimmed (v1's own labels). */
  feedback: string;
}

/** The grader's system prompt: concept_grade + the notation addendum + the optional psych
 *  addendum + the language suffix, in that order (docs/concepts.md §4 "Composition").
 *  Chem takes precedence over psych, as it did in v1's grading: with `chem` the psych
 *  addendum is left out. */
export function composeGraderPrompt(language: string, opts: { chem?: boolean; psych?: boolean } = {}): string {
  const notation = opts.chem ? chemNotationGradingFor(language) : mathNotationGradingFor(language);
  return (
    gradePromptsFor(language).concept_grade +
    notation +
    (opts.psych && !opts.chem ? psychDidacticsGradingFor(language) : "") +
    conceptLanguageSuffix(language)
  );
}

/** One ANSWER_ITEM block, exactly the grader contract's field order and layout. */
function answerItemBlock(it: GraderItem): string {
  return [
    "===ANSWER_ITEM_START===",
    `Q: ${it.q}`,
    `CONCEPT: ${it.conceptName}`,
    `LECTURE: ${it.lectureId}`,
    `LEVEL: ${it.stufe}`,
    `KIND: ${it.kind}`,
    `OPERATION: ${it.operation ?? "-"}`,
    `CARD:\n${cardText(it.conceptName, it.card)}`,
    `PLAN_FOR_LEVEL: ${planFor(it.card, it.stufe) || "-"}`,
    `QUESTION: ${it.question}`,
    `EXPECTED:${it.expected.length ? "\n" + it.expected.map((e) => `- ${e}`).join("\n") : " -"}`,
    `ALSO_CARDS:${it.alsoCards.length ? "\n" + it.alsoCards.map((c) => `- ${c.handle}: ${c.name} — ${c.card.definition}`).join("\n") : " -"}`,
    `ANSWER:\n${it.answer}`,
    "===ANSWER_ITEM_END===",
  ].join("\n");
}

/**
 * The grader's user parts: one LECTURE block per lecture, then per item its ANSWER_ITEM
 * block followed immediately by its own sketch images (each a caption part then an
 * inlineData part), then a closing instruction line.
 * Throws for an item with neither answer text nor an image: an unanswered question is never
 * graded (docs/concepts.md §5), so the caller leaves it out of the batch instead.
 */
export function graderUserParts(lectures: WriterLecture[], items: GraderItem[], language: string): QuizPart[] {
  const blank = items.find((it) => !it.answer.trim() && !it.images?.length);
  if (blank) throw new Error(`graderUserParts: ${blank.q} has no answer — an unanswered question is never graded; leave it out of the batch`);
  const en = language === "english";
  const lectureText = lectures
    .map((l) => `===LECTURE_START===\nLECTURE: ${l.id}\nTITLE: ${l.title}\nSUMMARY: ${l.summary}\nNOTATION: ${l.notation || "-"}\n===LECTURE_END===`)
    .join("\n\n");
  const parts: QuizPart[] = [{ text: lectureText }];
  for (const it of items) {
    parts.push({ text: answerItemBlock(it) });
    (it.images ?? []).forEach((img, i) => {
      const word = img.label ?? (en ? "sketch" : "Skizze");
      parts.push({ text: `${it.q} — ${word} ${i + 1}` });
      parts.push({ inlineData: { data: img.data, mimeType: img.mimeType } });
    });
  }
  parts.push({ text: en ? "Grade every answer now." : "Bewerte jetzt jede Antwort." });
  return parts;
}

const ASSESSMENT_FIELDS = ["Q", "MASTERY", "CORE_GAP", "PROBLEM", "ALSO", "NEXT_FOCUS", "FEEDBACK"] as const;

/** A MASTERY value ("85", "85 %", "85%", "**85**", "-"): a number clamped 0–100, or null when
 *  it is missing, does not parse as a number, or starts with a dash — "- (Skizze 1
 *  unleserlich)" is "not assessable" even though a digit follows. */
function parseMastery(raw: string | null): number | null {
  if (raw === null) return null;
  const bare = raw.replace(/^[\s*_`[]+/, "");
  if (/^[-–—]/.test(bare)) return null;
  const m = /(\d{1,3}(?:\.\d+)?)/.exec(bare);
  if (!m) return null;
  return Math.max(0, Math.min(100, Math.round(parseFloat(m[1]))));
}

/** The Q field as a lookup key: "Q3", "**Q3**", "Q3 (Varianz)" → "Q3"; a bare "3" → "Q3". */
function qKey(raw: string | null): string {
  const token = /[A-Za-z]*\d+/.exec(raw ?? "")?.[0] ?? (raw ?? "").trim();
  return (/^\d+$/.test(token) ? `Q${token}` : token).toUpperCase();
}

/** CORE_GAP / PROBLEM: "nein" | "ja — note" | "no" | "yes — note", case-insensitive; a light
 *  "**"/"_"/"`" decoration or an echoed template bracket around the flag word, and "—", "–",
 *  "-" or ":" before the note, are tolerated. */
function parseYesNo(raw: string | null): { flag: boolean; note: string } {
  if (!raw) return { flag: false, note: "" };
  const cleaned = raw.trim().replace(/^[*_`[]+/, "");
  const m = /^(ja|yes|nein|no)\b[*_`\]]*\s*[-–—:]*\s*([\s\S]*)$/i.exec(cleaned);
  if (!m) return { flag: false, note: "" };
  return { flag: /^(ja|yes)$/i.test(m[1]), note: m[2].replace(/[*_`\]]+$/, "").trim() };
}

/** ALSO: "K2=40; K7=85", also commas and "K2: 40" — unmatched fragments are skipped. */
function parseAlso(raw: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw) return out;
  for (const part of raw.split(/[,;\n]/)) {
    const m = /([A-Za-z]+\d+)\s*[:=]\s*(\d{1,3})/.exec(part);
    if (!m) continue;
    out[m[1].toUpperCase()] = Math.max(0, Math.min(100, parseInt(m[2], 10)));
  }
  return out;
}

/**
 * Parses a grader reply against the batch's Q ids. Never throws. Unknown Q blocks are
 * dropped with a warning; a repeated Q keeps the first occurrence; a Q with no block, or
 * whose MASTERY is "-" or unreadable, comes back in `released` (never scored) instead of
 * `graded`.
 */
export function parseGraderReply(text: string, qs: readonly string[]): { graded: GradedAnswer[]; released: { q: string; reason: string }[]; summary: string; warnings: string[] } {
  const warnings: string[] = [];
  const canonicalOf = new Map(qs.map((q) => [q.trim().toUpperCase(), q]));
  const graded: GradedAnswer[] = [];
  const released: { q: string; reason: string }[] = [];
  const seen = new Set<string>();

  for (const body of splitMarkedBlocks(text, "ASSESSMENT")) {
    const f = readFields(body, ASSESSMENT_FIELDS);
    const rawQ = fieldValue(f, "Q");
    const key = qKey(rawQ);
    const canonical = canonicalOf.get(key);
    if (!canonical) { warnings.push(`unknown Q ${rawQ ?? "?"} — dropped`); continue; }
    if (seen.has(key)) { warnings.push(`Q ${canonical} answered twice — the first kept`); continue; }
    seen.add(key);

    const masteryRaw = fieldValue(f, "MASTERY");
    const mastery = parseMastery(masteryRaw);
    if (mastery === null) {
      released.push({ q: canonical, reason: masteryRaw === null ? "not assessable" : `unreadable MASTERY "${masteryRaw}"` });
      continue;
    }
    const coreGap = parseYesNo(fieldValue(f, "CORE_GAP"));
    const problem = parseYesNo(fieldValue(f, "PROBLEM"));
    graded.push({
      q: canonical,
      mastery,
      coreGap: coreGap.flag,
      coreGapNote: coreGap.note,
      problem: problem.flag,
      problemNote: problem.note,
      also: parseAlso(fieldValue(f, "ALSO")),
      nextFocus: fieldValue(f, "NEXT_FOCUS") ?? "",
      feedback: fieldValue(f, "FEEDBACK") ?? "",
    });
  }

  for (const q of qs) {
    const key = q.trim().toUpperCase();
    if (seen.has(key)) continue;
    released.push({ q, reason: "no assessment block" });
    warnings.push(`Q ${q}: no assessment block — released`);
  }

  const summary = splitMarkedBlocks(text, "BATCH_SUMMARY")[0] ?? "";
  return { graded, released, summary, warnings };
}
