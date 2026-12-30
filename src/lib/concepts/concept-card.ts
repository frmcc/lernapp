/**
 * The concept card: the mini-blueprint the inventory call writes once per concept from the
 * PDF, and the only ground truth later questions and grading see (docs/concepts.md §3).
 *
 * Stored as versioned JSON ({ v: 1, … }) so a prompt iteration never needs a schema change:
 * a later card version adds fields, `parseCard` keeps reading v1. Pure: no imports, no I/O.
 */

export const CARD_VERSION = 1;
export const STUFEN = [1, 2, 3, 4, 5] as const;
export type Stufe = (typeof STUFEN)[number];

export interface ConceptCard {
  v: typeof CARD_VERSION;
  definition: string;
  keyPoints: string[];
  evidence: string[];
  /** A small worked example (procedures and quantitative A concepts), or "". */
  workedExample: string;
  examRelevance: string;
  /** What a question at Stufe 1…5 should do for this concept; "-" = the level block alone. */
  plans: [string, string, string, string, string];
  /** Question forms that would turn into slide recall for this concept, or "". */
  avoid: string;
}

/** The plan line for one Stufe; "" when the inventory left it out. */
export function planFor(card: ConceptCard, stufe: Stufe): string {
  const line = card.plans[stufe - 1] ?? "";
  return line === "-" ? "" : line;
}

export function serializeCard(card: ConceptCard): string {
  return JSON.stringify(card);
}

/** Reads a stored card; throws on anything that is not a v1 card, so a corrupt row is loud. */
export function parseCard(json: string): ConceptCard {
  const raw = JSON.parse(json) as Partial<ConceptCard>;
  if (raw.v !== CARD_VERSION) throw new Error(`concept card: unsupported version ${String(raw.v)}`);
  const plans = Array.isArray(raw.plans) ? raw.plans.slice(0, 5).map(String) : [];
  while (plans.length < 5) plans.push("-");
  return {
    v: CARD_VERSION,
    definition: String(raw.definition ?? ""),
    keyPoints: Array.isArray(raw.keyPoints) ? raw.keyPoints.map(String) : [],
    evidence: Array.isArray(raw.evidence) ? raw.evidence.map(String) : [],
    workedExample: String(raw.workedExample ?? ""),
    examRelevance: String(raw.examRelevance ?? ""),
    plans: plans as ConceptCard["plans"],
    avoid: String(raw.avoid ?? ""),
  };
}

/**
 * The card as the question writer and the grader read it (one labelled line per field).
 * `partner` renders the short form used for confusion and prerequisite partners.
 */
export function cardText(name: string, card: ConceptCard, opts: { partner?: boolean } = {}): string {
  const lines = [`NAME: ${name}`, `DEFINITION: ${card.definition}`];
  if (opts.partner) return lines.join("\n");
  if (card.keyPoints.length) lines.push(`KEY_POINTS:\n${card.keyPoints.map((p) => `- ${p}`).join("\n")}`);
  if (card.evidence.length) lines.push(`EVIDENCE:\n${card.evidence.map((p) => `- ${p}`).join("\n")}`);
  if (card.workedExample) lines.push(`WORKED_EXAMPLE: ${card.workedExample}`);
  if (card.examRelevance) lines.push(`EXAM_RELEVANCE: ${card.examRelevance}`);
  if (card.avoid) lines.push(`AVOID: ${card.avoid}`);
  return lines.join("\n");
}
