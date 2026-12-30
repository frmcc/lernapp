// Parsing a graded feedback brief: per-task blocks and good-answer bullets (the ladder's assessment, the team's graders).
// v1's summary head, overall section and language sniff left with v1 on 2026-11-29.

/** One task's slice of a graded brief. */
export interface PerTaskAssessment {
  heading: string;        // "Aufgabe 1"
  index: number;          // 1-based task number parsed from the heading
  mastery: number | null; // estimated mastery 0–100
  body: string;           // the per-task write-up (markdown-ish)
}

/**
 * Split a graded brief into the short summary (shown by default) and the
 * per-task assessment blocks the pipeline appends under "# Bewertung pro
 * Aufgabe" / "# Per-Task Assessment" (each a "## Aufgabe N" section carrying
 * "Geschätzte Beherrschung dieser Aufgabe: N %").
 */
export function splitFeedback(feedback: string): { brief: string; perTasks: PerTaskAssessment[] } {
  if (!feedback) return { brief: "", perTasks: [] };
  const m = feedback.match(/\n#{1,3}\s*(?:Bewertung pro Aufgabe|Per-Task Assessment)\s*\n/i);
  if (!m || m.index === undefined) return { brief: feedback.trim(), perTasks: [] };
  const brief = feedback.slice(0, m.index).replace(/\s*-{3,}\s*$/, "").trim();
  const raw = feedback.slice(m.index + m[0].length);
  const perTasks: PerTaskAssessment[] = [];
  // ONE grammar with the server. `buildPerformanceDigest` and
  // `synthesizeUnansweredBlocks` (grading-pipeline.ts) and `REPORT_HEADING_RE`
  // (co-examiners.ts) all read an examiner's per-task heading as
  // `#{1,4}\s*\**\s*(Aufgabe|Task)\s+N` — decorations tolerated, because models
  // routinely bold or over-hash a heading. This splitter required exactly
  // `#{1,3}` + a space + the bare word, so the two disagreed about where a task
  // begins: "## **Aufgabe 2**" merged into task 1's card (mastery chip and all),
  // and "#### Aufgabe 2" produced ZERO blocks — the whole per-task assessment
  // rendered as one blob although the server had read it fine. Measured, not
  // hypothetical; the same class of silent gap as the 0 %-block incident the
  // grading pipeline documents.
  for (const part of raw.split(/\n(?=#{1,4}\s*\**\s*(?:Aufgabe|Task)\s+\d)/i)) {
    const h = part.match(/^#{1,4}\s*(.+?)\s*$/m);
    if (!h) continue;
    const heading = h[1].replace(/\*\*/g, "").trim();
    const num = heading.match(/(\d+)/);
    const masteryM =
      part.match(/Beherrschung dieser Aufgabe:?\s*(\d{1,3})\s*%/i) ||
      part.match(/mastery[^\d%]{0,24}(\d{1,3})\s*%/i);
    perTasks.push({
      heading,
      index: num ? parseInt(num[1], 10) : perTasks.length + 1,
      mastery: masteryM ? Math.max(0, Math.min(100, parseInt(masteryM[1], 10))) : null,
      // Same grammar as the split and the heading match above — a strip that is
      // narrower than the match leaves the heading line sitting at the top of
      // the body and the card renders it twice.
      body: part.replace(/^#{1,4}\s*.+?(?:\n|$)/, "").trim(),
    });
  }
  return { brief, perTasks };
}

/** Below this per-task mastery the result screen offers "Nachziehen" — for any
 *  task that did not land, on a PASS and a REPEAT alike (no pass check). */
export const RETRIEVAL_MASTERY_MAX = 60;
/** A checklist longer than this stops being a checklist. */
const RETRIEVAL_MAX_BULLETS = 10;

/** The co-examiner's "Was eine gute Antwort zeigen müsste" heading — pinned in
 *  both languages by GRADE_PROMPTS (npm run test:prompts). Decorations
 *  tolerated the same way splitFeedback tolerates them on task headings. */
const GOOD_ANSWER_HEADING_RE = /^[\s>]*[-*•]?\s*\**\s*(?:Was eine gute Antwort zeigen müsste|What a good answer would need to demonstrate)\s*:?\s*\**\s*:?\s*$/i;
/** A SIBLING label inside a per-task block ("- Fehlende … Bestandteile:") —
 *  where the good-answer list ends. */
const TASK_LABEL_BULLET_RE = /^[\s>]*[-*•]\s*\**[^:*]{2,70}\**\s*:/;
const BULLET_RE = /^[\s>]*(?:[-*•]|\d+[.)])\s+(.*)$/;
const indentOf = (line: string) => line.length - line.replace(/^[\s>]*/, "").length;

/**
 * The examiner's OWN "what a good answer would need to demonstrate" idea units,
 * pulled out of one per-task assessment block. They are the only ground truth
 * the client has for a self-check list — no LLM call, no server round-trip.
 *
 * The list runs from the heading to the next SIBLING label (or the next
 * markdown heading, or prose at the heading's own indent). Indentation alone
 * would not do: models write these sub-bullets both indented under the label
 * and flat beside it, and the flat variant would otherwise yield nothing.
 * The trade is deliberately conservative — in a FLAT list an idea unit that
 * happens to read "Etwas: …" ends the list early, which shows too few real
 * bullets rather than spilling the next section into the self-check.
 * No match (or none left) simply means no "Nachziehen" on that card.
 */
export function goodAnswerBullets(body: string): string[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => GOOD_ANSWER_HEADING_RE.test(l));
  if (start === -1) return [];
  const base = indentOf(lines[start]);
  const out: string[] = [];
  for (let i = start + 1; i < lines.length && out.length < RETRIEVAL_MAX_BULLETS; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (/^\s*#{1,6}\s/.test(line)) break;
    const bullet = line.match(BULLET_RE);
    if (indentOf(line) <= base && (!bullet || TASK_LABEL_BULLET_RE.test(line))) break;
    if (!bullet) continue;
    const text = bullet[1].replace(/\*\*/g, "").trim();
    // The prompt's own placeholder row, echoed back by a lazy model.
    if (!text || /^[.…]{2,}$/.test(text)) continue;
    out.push(text);
  }
  return out;
}

