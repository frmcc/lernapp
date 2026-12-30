// prompts · nlm_concept_video — DE+EN pair (the NotebookLM Video Overview brief of one T1 concept; filled by src/lib/quiz/concept-nlm-brief.ts › videoBriefFor)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const NLM_CONCEPT_VIDEO = {
  de: `Erkläre in diesem Video ausschließlich das Konzept „{{CONCEPT}}“ aus der Vorlesung „{{LECTURE}}“ ({{MODULE}}) — so einprägsam wie nur möglich.
- Fundstelle im Material: Seite {{PAGES}}
- Worum es geht: {{GIST}}
- Nur dieses eine Konzept: Andere Themen des Materials kommen nur vor, wenn man es ohne sie nicht versteht.
- Mach es unvergesslich: ein starkes Bild oder eine Analogie, ein konkretes Beispiel, ein klarer roter Faden und am Ende ein Merksatz, der hängen bleibt.
- Inhaltlich strikt nach dem hochgeladenen Material, nichts dazuerfinden.
- Sprich Deutsch!
- Format: Erklärvideo
- Visueller Stil: Whiteboard`,
  en: `In this video, explain only the concept “{{CONCEPT}}” from the lecture “{{LECTURE}}” ({{MODULE}}) — as memorably as possible.
- Where it is in the material: page {{PAGES}}
- What it is about: {{GIST}}
- Only this one concept: other topics of the material appear only where it cannot be understood without them.
- Make it unforgettable: a strong image or an analogy, a concrete example, a clear thread and, at the end, a takeaway line that sticks.
- Stick strictly to the uploaded material for the content; invent nothing.
- Speak English!
- Format: Explainer video
- Visual style: Whiteboard`,
};
