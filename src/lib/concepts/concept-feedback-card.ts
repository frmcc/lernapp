/**
 * The deep grader's FEEDBACK card as he reads it (docs/concepts-items.md, book §5.3.7 rule 6,
 * K-R4, D62): code writes the mastery line with the clamped number, puts its own good-answer lines
 * (the elements' fact texts with „(S. N)“) in place of the model's, and keeps a „Fachliches
 * Feedback“ line only when the model-text check passes it — so `src/lib/grading/feedback-parse.ts ›
 * splitFeedback` / `goodAnswerBullets` read a consistent card.
 *
 * It fails closed (P7 review C04, RULES-01): a section label is read in feedback-parse's grammar
 * (a bullet, bold or heading marks optional); a line outside a recognised section is dropped; the
 * model's second mastery line, any other line stating a mastery percentage and a second
 * good-answer section are dropped; each „Fachliches Feedback“ bullet or prose line is checked
 * together with its wrapped lines, and nothing there is kept unchecked.
 *
 * Pure; the grader reducers pass `keepLine` (`modelLineKeeper`, on `concept-item-checks.ts ›
 * checkModelText`); `concept-verdicts.ts › decideDeep` renders the card.
 */
import { checkModelText } from "@/lib/concepts/concept-item-checks";
import { normalizeDe, tokensOf } from "@/lib/concepts/concept-normalize";

/** The card's section labels, German and English (the deep grader prompt's wording). */
export const FEEDBACK_LABELS = {
  mastery: ["Geschätzte Beherrschung dieser Aufgabe", "Estimated mastery of this task"],
  good: ["Was eine gute Antwort zeigen müsste", "What a good answer would need to demonstrate"],
  did: ["Was der Student gut gemacht hat", "What the student did well"],
  missing: ["Fehlende, vage oder falsche Bestandteile", "Missing, vague, or wrong components"],
  subject: ["Fachliches Feedback an den Studenten", "Subject-matter feedback to the student"],
} as const;
type LabelKey = keyof typeof FEEDBACK_LABELS;

/**
 * The K-R4 check a grader reducer passes as `keepLine` or `keepNote`: a model line stays only when
 * `concept-item-checks.ts › checkModelText` finds each of its content words and numbers in
 * `basis` (inflected, compounded or a connective) — for a deep card's „Fachliches Feedback“ the
 * cited facts' texts and the PAGES, for a micro NOTE the elements' texts. `extra` = further
 * allowed words (a WHY's candidate value).
 */
export function modelLineKeeper(basis: readonly string[], extra: readonly string[] = []): (line: string) => boolean {
  const tokens = basis.flatMap((t) => tokensOf(normalizeDe(t ?? "")));
  return (line) => checkModelText(line, tokens, extra).ok;
}

/** A label line: indent, an optional bullet („-“, „*“, „•“), heading marks or bold, the label, an
 *  optional colon and what follows it on the line. */
const LABEL_LINE = /^([\s>]*)(?:([-•]|\*(?!\*))\s*)?(?:#{1,6}\s*)?\**\s*([^:*#]+?)\s*\**\s*(?::\s*\**\s*(.*?)\s*\**)?\s*$/;
/** A bullet or numbered line and its text. */
const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/;
/** Any line stating a mastery percentage: only code's line may. */
const MASTERY_STATED = /(?:beherrschung|mastery)[^\n]{0,80}?\d{1,3}\s*%/i;

interface Label { key: LabelKey; lang: 0 | 1; prefix: string; rest: string }

function labelOf(line: string): Label | null {
  const m = LABEL_LINE.exec(line);
  if (!m) return null;
  const name = m[3].trim().toLowerCase();
  for (const key of Object.keys(FEEDBACK_LABELS) as LabelKey[]) {
    const lang = FEEDBACK_LABELS[key].findIndex((l) => l.toLowerCase() === name);
    if (lang >= 0) return { key, lang: lang as 0 | 1, prefix: `${m[1]}${m[2] ?? "-"} `, rest: (m[4] ?? "").trim() };
  }
  return null;
}

const indentOf = (line: string) => line.length - line.trimStart().length;

/**
 * The FEEDBACK block as he reads it (book §5.3.7 rule 6): every label in one form („- Label:“);
 * the mastery line with the clamped number; code's good-answer lines in place of the model's; the
 * „Was der Student gut gemacht hat“ and „Fehlende … Bestandteile“ sections as written; in
 * „Fachliches Feedback“ each bullet or prose line (with the more indented lines wrapped under it)
 * kept only when `keepLine` passes the whole of it. Lines before the first label, a repeated
 * mastery line or good-answer section and any other mastery percentage are dropped; a missing
 * mastery or good-answer section is added.
 */
export function renderDeepFeedback(text: string, x: { masteryShown: number; goodAnswer: readonly string[]; keepLine: (line: string) => boolean; language: "german" | "english" }): string {
  const out: string[] = [];
  let section: LabelKey | null = null;
  let lang: 0 | 1 = x.language === "german" ? 0 : 1;
  let prefix = "- ";
  const seen = new Set<LabelKey>();
  const sub = (p: string) => " ".repeat(Math.max(2, p.length));
  const goodLines = (p: string) => x.goodAnswer.map((g) => `${sub(p)}- ${g}`);
  /** The „Fachliches Feedback“ line being read, with its wrapped lines. */
  let unit: { lines: string[]; words: string[]; indent: number } | null = null;
  const flush = () => {
    const words = unit?.words.join(" ") ?? "";
    if (unit && !MASTERY_STATED.test(words) && x.keepLine(words)) out.push(...unit.lines);
    unit = null;
  };

  for (const line of (text ?? "").replace(/\r\n/g, "\n").split("\n")) {
    const label = labelOf(line);
    if (label) {
      flush();
      const again = seen.has(label.key);
      if (!seen.size) prefix = label.prefix;
      seen.add(label.key);
      lang = label.lang;
      section = label.key;
      if (label.key === "mastery") { if (!again) out.push(`${label.prefix}${FEEDBACK_LABELS.mastery[lang]}: ${x.masteryShown} %`); continue; }
      if (label.key === "good") { if (!again) out.push(`${label.prefix}${FEEDBACK_LABELS.good[lang]}:`, ...goodLines(label.prefix)); continue; }
      if (label.key === "subject") {
        out.push(`${label.prefix}${FEEDBACK_LABELS.subject[lang]}:`);
        if (label.rest) { unit = { lines: [`${sub(label.prefix)}- ${label.rest}`], words: [label.rest], indent: indentOf(line) }; flush(); }
        continue;
      }
      out.push(`${label.prefix}${FEEDBACK_LABELS[label.key][lang]}:${label.rest ? ` ${label.rest}` : ""}`);
      continue;
    }
    if (section === null || section === "mastery" || section === "good" || (line.trim() && MASTERY_STATED.test(line))) continue;
    if (section !== "subject") { out.push(line); continue; }
    if (!line.trim()) { flush(); continue; }
    const bullet = BULLET.exec(line);
    if (!bullet && unit && indentOf(line) > unit.indent) { unit.lines.push(line); unit.words.push(line.trim()); continue; }
    flush();
    unit = { lines: [line], words: [(bullet ? bullet[1] : line).trim()], indent: indentOf(line) };
  }
  flush();

  const head: string[] = [];
  if (!seen.has("mastery")) head.push(`${prefix}${FEEDBACK_LABELS.mastery[lang]}: ${x.masteryShown} %`);
  if (!seen.has("good") && x.goodAnswer.length) head.push(`${prefix}${FEEDBACK_LABELS.good[lang]}:`, ...goodLines(prefix));
  const at = seen.has("mastery") ? out.findIndex((l) => labelOf(l)?.key === "mastery") + 1 : 0;
  out.splice(at, 0, ...head);
  return out.join("\n").trim();
}
