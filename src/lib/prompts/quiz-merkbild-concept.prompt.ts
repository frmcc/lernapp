// prompts · merkbild_concept — DE+EN pair (headless agy image-generator brief for one Konzept-Lernen Merkbild)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const MERKBILD_CONCEPT = {
  de: `Nutze den eingebauten Subagenten \`image-generator\`, um GENAU EIN einprägsames Merkbild für das folgende Studienkonzept zu erstellen.

Konzept: {{CONCEPT}} ({{KIND}})
Modul / Vorlesung: {{MODULE}} — {{LECTURE}}
Verifizierte Kernfakten aus den Folien:
{{FACTS}}

Anforderungen an das Merkbild:
- Ein konkretes, unverwechselbares visuelles Bild oder eine klare Analogie, die den Kernmechanismus, den Unterschied oder die Intuition des Konzepts buchstäblich zeigt — keine generischen Symbole (keine leuchtenden Gehirne, Glühbirnen, Puzzleteile oder generische Icons).
- Inhaltlich strikt treu zu den obigen Fakten: niemals Ursache und Wirkung oder Richtungen vertauschen.
- KEIN Text, KEINE Buchstaben, KEINE Zahlen, KEINE Beschriftungen im Bild — reine visuelle Darstellung.
- Einheitlicher Stil: feine redaktionelle Tusche-und-Aquarell-Illustration auf warmem naturweißem Papier, ruhig, klar komponiert, Querformat 4:3, gut lesbar auch auf kleinem Smartphone-Bildschirm.

Warte, bis der \`image-generator\` fertig ist, und antworte dann AUSSCHLIESSLICH mit dem exakten absoluten Dateipfad des erzeugten Bildes.`,
  en: `Use the built-in \`image-generator\` subagent to create EXACTLY ONE memorable visual mnemonic ("Merkbild") for the following study concept.

Concept: {{CONCEPT}} ({{KIND}})
Module / Lecture: {{MODULE}} — {{LECTURE}}
Verified core facts from the slides:
{{FACTS}}

Requirements for the illustration:
- One concrete, unmistakable visual scene or clear analogy that literally depicts the concept's core mechanism, distinction, or intuition — never generic clichés (no glowing brains, lightbulbs, puzzle pieces, or floating icons).
- Strictly faithful to the facts above: never reverse cause and effect or directionality.
- NO text, NO letters, NO numbers, NO labels anywhere in the image — purely visual.
- Consistent style: clean editorial ink-and-watercolor illustration on warm off-white paper, calm and clearly composed, 4:3 landscape aspect ratio, legible even on a small phone screen.

Wait until \`image-generator\` completes, then reply ONLY with the exact absolute file path of the generated image.`,
};
