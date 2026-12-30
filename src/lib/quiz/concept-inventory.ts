/**
 * Konzept-Lernen upload call 1: the concept inventory (docs/concepts.md §4). Composes the
 * system prompt (concept_inventory + concept_language) and parses the reply into topics,
 * concepts and cards.
 *
 * The parser never trusts the model's bookkeeping: handles K1…Kn are assigned HERE, in
 * output order, across the whole upload; the model's own KEYs are only used to resolve its
 * DEPENDS_ON / CONFUSED_WITH references, and a duplicate or unknown KEY is dropped with a
 * warning instead of crashing a later save. A missing PLAN_n is stored as "-" (the level
 * block then governs alone). Nothing here calls a model.
 */
import { quizPromptsFor } from "@/lib/prompts/quiz-prompts";
import { bulletList, fieldValue, idList, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { CARD_VERSION, type ConceptCard } from "@/lib/concepts/concept-card";
import { A_CAP_DEFAULT, A_CAP_MAX, MAX_CONCEPTS, TWO_Q_CAP, type Rank } from "@/lib/concepts/concept-ladder";
import type { QuizPart } from "@/lib/quiz/quiz-stage";

const LECTURE_FIELDS = ["MATERIAL_LANGUAGE", "NOTATION"] as const;
const TOPIC_FIELDS = ["KEY", "TITLE", "SUMMARY"] as const;
const CONCEPT_FIELDS = [
  "KEY", "TOPIC", "NAME", "RANK", "KIND", "TRICKY", "SAME_AS", "DEPENDS_ON", "CONFUSED_WITH",
  "DEFINITION", "KEY_POINTS", "EVIDENCE", "WORKED_EXAMPLE", "EXAM_RELEVANCE",
  "PLAN_1", "PLAN_2", "PLAN_3", "PLAN_4", "PLAN_5", "AVOID",
] as const;

export interface InventoryTopic {
  key: string;
  title: string;
  summary: string;
}

export interface InventoryConcept {
  /** K1…Kn, assigned by code in output order. */
  handle: string;
  /** The model's KEY, kept only for the preview and debugging. */
  modelKey: string;
  topic: string;
  name: string;
  rank: Rank;
  kind: string;
  tricky: boolean;
  sameAs: string | null;
  dependsOn: string[];
  confusedWith: string[];
  card: ConceptCard;
}

export interface ParsedInventory {
  materialLanguage: string;
  notation: string;
  topics: InventoryTopic[];
  concepts: InventoryConcept[];
  warnings: string[];
}

/** The inventory system prompt for one language, placeholders filled. */
export function inventorySystemPrompt(language: string, aCap: number = A_CAP_DEFAULT): string {
  const prompts = quizPromptsFor(language);
  const cap = Math.max(1, Math.min(A_CAP_MAX, Math.floor(aCap)));
  return prompts.concept_inventory
    .replaceAll("{MAX_CONCEPTS}", String(MAX_CONCEPTS))
    .replaceAll("{A_CAP}", String(cap))
    .replaceAll("{TWO_Q_CAP}", String(TWO_Q_CAP))
    + conceptLanguageSuffix(language);
}

/** concept_language with its placeholder filled: always appended last. */
export function conceptLanguageSuffix(language: string): string {
  const en = language === "english";
  return quizPromptsFor(language).concept_language.replaceAll("{LANGUAGE}", en ? "English" : "Deutsch");
}

/** The user parts of call 1: the material, then the module's known concept names. */
export function inventoryUserParts(material: QuizPart[], knownConcepts: readonly string[], language: string): QuizPart[] {
  const en = language === "english";
  const known = knownConcepts.slice(0, 80);
  return [
    ...material,
    { text: `KNOWN_CONCEPTS:${known.length ? "\n" + known.map((n) => `- ${n}`).join("\n") : " -"}` },
    { text: en ? "Here are the materials. Please carry out your system instructions." : "Hier sind die Materialien. Bitte führe deine System-Instruktionen aus." },
  ];
}

const normKey = (s: string | null) => (s || "").trim().toUpperCase();

function rankOf(raw: string | null): Rank | null {
  const r = normKey(raw).charAt(0);
  return r === "A" || r === "B" || r === "C" ? r : null;
}

/** Parses the inventory reply. Never throws; an empty result means "nothing parsed". */
export function parseInventory(text: string): ParsedInventory {
  const warnings: string[] = [];
  const lecture = readFields(splitMarkedBlocks(text, "LECTURE")[0] ?? "", LECTURE_FIELDS);

  const topics: InventoryTopic[] = [];
  for (const body of splitMarkedBlocks(text, "TOPIC")) {
    const f = readFields(body, TOPIC_FIELDS);
    const key = normKey(fieldValue(f, "KEY")) || `T${topics.length + 1}`;
    if (topics.some((t) => t.key === key)) { warnings.push(`topic ${key} repeated — dropped`); continue; }
    if (topics.length === 3) { warnings.push(`topic ${key} beyond 3 — dropped`); continue; }
    topics.push({ key, title: fieldValue(f, "TITLE") ?? "", summary: fieldValue(f, "SUMMARY") ?? "" });
  }
  if (!topics.length) topics.push({ key: "T1", title: "", summary: "" });

  const blocks = splitMarkedBlocks(text, "CONCEPT").map((b) => readFields(b, CONCEPT_FIELDS));
  const concepts: InventoryConcept[] = [];
  const handleOfKey = new Map<string, string>();
  const refs: { dependsOn: string[]; confusedWith: string[] }[] = [];
  const seenNames = new Set<string>();
  for (const f of blocks) {
    const name = fieldValue(f, "NAME");
    const definition = fieldValue(f, "DEFINITION");
    if (!name || !definition) { warnings.push(`concept ${normKey(fieldValue(f, "KEY")) || "?"} without NAME or DEFINITION — dropped`); continue; }
    if (seenNames.has(name.toLowerCase())) { warnings.push(`concept "${name}" repeated — dropped`); continue; }
    if (concepts.length === MAX_CONCEPTS) { warnings.push(`concept "${name}" beyond ${MAX_CONCEPTS} — dropped`); continue; }
    seenNames.add(name.toLowerCase());
    const handle = `K${concepts.length + 1}`;
    const modelKey = normKey(fieldValue(f, "KEY"));
    if (modelKey && handleOfKey.has(modelKey)) warnings.push(`KEY ${modelKey} used twice — references go to the first`);
    else if (modelKey) handleOfKey.set(modelKey, handle);
    let topic = normKey(fieldValue(f, "TOPIC"));
    if (!topics.some((t) => t.key === topic)) {
      if (topic) warnings.push(`concept "${name}": unknown topic ${topic} — put under ${topics[0].key}`);
      topic = topics[0].key;
    }
    let rank = rankOf(fieldValue(f, "RANK"));
    if (!rank) { warnings.push(`concept "${name}": unreadable RANK — treated as C`); rank = "C"; }
    const plans = [1, 2, 3, 4, 5].map((n) => fieldValue(f, `PLAN_${n}`) ?? "-") as ConceptCard["plans"];
    if (plans.includes("-")) warnings.push(`concept "${name}": missing PLAN line(s) stored as "-"`);
    concepts.push({
      handle, modelKey, topic, name, rank,
      kind: fieldValue(f, "KIND") ?? "Other",
      tricky: /^(ja|yes|true|1)\b/i.test(fieldValue(f, "TRICKY") ?? ""),
      sameAs: fieldValue(f, "SAME_AS"),
      dependsOn: [], confusedWith: [],
      card: {
        v: CARD_VERSION,
        definition,
        keyPoints: bulletList(fieldValue(f, "KEY_POINTS")),
        evidence: bulletList(fieldValue(f, "EVIDENCE")),
        workedExample: fieldValue(f, "WORKED_EXAMPLE") ?? "",
        examRelevance: fieldValue(f, "EXAM_RELEVANCE") ?? "",
        plans,
        avoid: fieldValue(f, "AVOID") ?? "",
      },
    });
    refs.push({ dependsOn: idList(fieldValue(f, "DEPENDS_ON")), confusedWith: idList(fieldValue(f, "CONFUSED_WITH")) });
  }
  // references resolve only after every KEY is known (a concept may point forward)
  concepts.forEach((c, i) => {
    const resolve = (ids: string[], what: string) => ids.flatMap((id) => {
      const h = handleOfKey.get(id);
      if (!h) { warnings.push(`concept "${c.name}": ${what} ${id} unknown — dropped`); return []; }
      return h === c.handle ? [] : [h];
    });
    c.dependsOn = [...new Set(resolve(refs[i].dependsOn, "DEPENDS_ON"))];
    c.confusedWith = [...new Set(resolve(refs[i].confusedWith, "CONFUSED_WITH"))];
  });

  return {
    materialLanguage: fieldValue(lecture, "MATERIAL_LANGUAGE") ?? "",
    notation: (fieldValue(lecture, "NOTATION") ?? "").slice(0, 600),
    topics,
    concepts,
    warnings,
  };
}
