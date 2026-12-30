// prompts · nlm_lecture_brief — DE+EN pair (a lecture brief's NotebookLM instruction: code's frame around the director's five fields)
// filled by src/lib/quiz/team-brief-design-io.ts › lectureBriefFor; docs/concepts-brief.md
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const NLM_LECTURE_BRIEF = {
  de: `Mach einen kurzen Einstieg in die Vorlesung „{{LECTURE}}“ ({{MODULE}}) — höchstens zwei Minuten. Er macht neugierig und zeigt, warum das Thema wichtig ist; er erklärt nicht die ganze Vorlesung.
- Beginne so: {{HOOK}}
- Warum es wichtig ist: {{WHY}}
- Der Bogen: {{ARC}}
- Ende mit dieser offenen Frage: {{CLOSE}}
- Ton: {{TONE}}
- Keine Begrüßung, keine Zusammenfassung am Schluss, keine Quizfragen.
- Inhaltlich strikt nach dem hochgeladenen Material, nichts dazuerfinden.
- Sprich Deutsch!`,
  en: `Make a short way into the lecture “{{LECTURE}}” ({{MODULE}}) — two minutes at most. It sparks curiosity and shows why the topic matters; it does not explain the whole lecture.
- Open like this: {{HOOK}}
- Why it matters: {{WHY}}
- The arc: {{ARC}}
- End on this open question: {{CLOSE}}
- Tone: {{TONE}}
- No greeting, no summary at the end, no quiz questions.
- Stick strictly to the uploaded material for the content; invent nothing.
- Speak English!`,
};
