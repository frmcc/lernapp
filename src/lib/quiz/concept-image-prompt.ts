// Konzept-Lernen × Merkbilder (docs/concepts-merkbild.md): composes the two prompts (Google's agy, ChatGPT)
// for one concept's Merkbild from its verified/teachable facts (or legacy card fallback) using
// `src/lib/prompts/quiz-merkbild-concept.prompt.ts › MERKBILD_CONCEPT`. Lives in `src/lib/quiz/` because only
// quiz may import `src/lib/prompts/`. No model call, no DB write.
import { prisma } from "@/lib/db";
import {
  isTeachable,
  type AnchorLevel,
  type FactStatus,
  type FactType,
} from "@/lib/concepts/concept-facts";
import { quizPromptsFor } from "@/lib/prompts/quiz-prompts";

export interface MerkbildBriefInput {
  concept: string;
  kind: string;
  module: string;
  lecture: string;
  facts: readonly string[];
}

export interface MerkbildBrief {
  /** For Google's agy. */
  prompt: string;
  /** For ChatGPT's image tool: the same picture, without agy's orders. */
  picturePrompt: string;
  altText: string;
}

const MAX_FACTS = 6;
const FACT_MAX_CHARS = 220;
const ALT_MAX_CHARS = 120;

const oneLine = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

function trimText(raw: string, max: number): string {
  const s = oneLine(raw);
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s;,.:–-]+$/, "")}…`;
}

/** Extract concise fallback lines from the legacy `Concept.card` JSON when a concept has no typed facts yet. */
export function legacyCardFactLines(card: string | null | undefined): string[] {
  if (!card) return [];
  type LegacyCard = { definition?: unknown; keyPoints?: unknown; distinction?: unknown };
  let parsed: LegacyCard | null;
  try {
    parsed = JSON.parse(card) as LegacyCard | null;
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object") return [];
  const out: string[] = [];
  if (typeof parsed.definition === "string" && oneLine(parsed.definition)) {
    out.push(trimText(parsed.definition, FACT_MAX_CHARS));
  }
  if (Array.isArray(parsed.keyPoints)) {
    for (const kp of parsed.keyPoints) {
      if (typeof kp === "string" && oneLine(kp) && out.length < MAX_FACTS) {
        out.push(trimText(kp, FACT_MAX_CHARS));
      }
    }
  }
  if (typeof parsed.distinction === "string" && oneLine(parsed.distinction) && out.length < MAX_FACTS) {
    out.push(trimText(parsed.distinction, FACT_MAX_CHARS));
  }
  return out;
}

/** Fill the bilingual `merkbild_concept` and `merkbild_picture` templates, each in one pass (no recursive placeholder expansion). */
export function merkbildPromptFor(input: MerkbildBriefInput, language: string | undefined): MerkbildBrief {
  const en = language === "english";
  const concept = oneLine(input.concept) || (en ? "Concept" : "Konzept");
  const kind = oneLine(input.kind) || "Definition";
  const moduleLabel = oneLine(input.module) || (en ? "Module" : "Modul");
  const lecture = oneLine(input.lecture) || (en ? "Lecture" : "Vorlesung");
  const factLines = input.facts
    .map((f) => trimText(f, FACT_MAX_CHARS))
    .filter(Boolean)
    .slice(0, MAX_FACTS);
  const factsBlock = factLines.length
    ? factLines.map((f) => `- ${f}`).join("\n")
    : `- ${concept}`;

  const values: Record<string, string> = {
    CONCEPT: concept,
    KIND: kind,
    MODULE: moduleLabel,
    LECTURE: lecture,
    FACTS: factsBlock,
  };
  const templates = quizPromptsFor(en ? "english" : "german");
  const fill = (template: string) => template.replace(/\{\{([A-Z]+)\}\}/g, (_m, key: string) => values[key] ?? "");
  const altText = trimText(en ? `Memory image: ${concept}` : `Merkbild: ${concept}`, ALT_MAX_CHARS);
  return { prompt: fill(templates.merkbild_concept), picturePrompt: fill(templates.merkbild_picture), altText };
}

const TIER_ORDER: Record<string, number> = { T1: 0, T2: 1, T3: 2 };

/** Load a concept's verified/teachable facts (or legacy card fallback) and build its Merkbild prompt.
 *  Returns null if the concept or lecture no longer exists for this user. */
export async function conceptImageBriefFor(
  userId: string,
  conceptId: string,
  language: string | undefined,
): Promise<MerkbildBrief | null> {
  const concept = await prisma.concept.findFirst({
    where: { id: conceptId, userId, mergedIntoId: null },
    select: {
      name: true,
      cardKind: true,
      kind: true,
      card: true,
      lecture: { select: { title: true, moduleCode: true, subjectMain: true } },
    },
  });
  if (!concept) return null;

  const factRows = await prisma.conceptFact.findMany({
    where: { userId, conceptId, muted: false, revTo: null },
    select: {
      text: true,
      tier: true,
      ordinal: true,
      status: true,
      type: true,
      match: true,
      framed: true,
      risk: true,
    },
    orderBy: [{ ordinal: "asc" }],
  });

  const teachable = factRows
    .filter((f) => isTeachable({
      status: f.status as FactStatus,
      type: f.type as FactType,
      match: f.match as AnchorLevel,
      framed: f.framed,
      risk: f.risk,
    }))
    .sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9) || a.ordinal - b.ordinal)
    .map((f) => f.text);

  const facts = teachable.length ? teachable : legacyCardFactLines(concept.card);

  return merkbildPromptFor(
    {
      concept: concept.name,
      kind: concept.cardKind || concept.kind || "Definition",
      module: concept.lecture.moduleCode || concept.lecture.subjectMain,
      lecture: concept.lecture.title,
      facts,
    },
    language,
  );
}
