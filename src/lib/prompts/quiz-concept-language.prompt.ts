// prompts · concept_language — DE+EN pair (appended last to every Konzept-Lernen call; docs/concepts.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_LANGUAGE = {
  de: `

SPRACHE: Schreibe jeden Ausgabetext (Themen, Karten, Fragen, EXPECTED-Punkte, Feedback) ausschließlich auf {LANGUAGE}. Fachbegriffe übernimmst du so, wie das Material sie verwendet; ist das Material in einer anderen Sprache, setze den Originalbegriff beim ersten Vorkommen in Klammern dahinter. Die Zeilen mit === und alle Feldnamen (KEY:, TOPIC:, ITEM:, TEXT: usw.) bleiben exakt wie vorgegeben auf Englisch.`,
  en: `

LANGUAGE: Write every output text (topics, cards, questions, EXPECTED points, feedback) strictly in {LANGUAGE}. Keep technical terms as the material uses them; if the material is in another language, add the original term in parentheses at its first use. The lines with === and all field names (KEY:, TOPIC:, ITEM:, TEXT:, etc.) stay exactly as specified, in English.`,
};
