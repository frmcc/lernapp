/**
 * Math-notation prompt addenda for EVERY account (the non-chem default).
 *
 * The app renders KaTeX for all users (components/ChemText.tsx is mounted
 * unconditionally — plain text without $-markup renders byte-identical and
 * never loads the chunk). The quiz-PRODUCING base prompts carry the math
 * rule inline (FACHNOTATION in the `quiz-*.prompt.ts` pairs of this folder,
 * and the retry/mastery/comprehension `grade-*.prompt.ts` pairs); these
 * addenda cover the two surfaces whose
 * base prompts say nothing about notation: the examiners' feedback and the
 * tutor chat.
 *
 * Injection pattern (mirrors chem-prompts.ts — chem REPLACES these, it does
 * not stack, so chem-mode output rules stay single-source):
 *   systemInstruction: BASE + (chemEnabled ? CHEM_… : MATH_…) + languageInstruction
 *
 * German master text, like every base prompt. Careful: template literals —
 * every LaTeX backslash is doubled so the emitted prompt carries `\frac{...}`.
 */

/** Appended to the EXAMINER prompts (co_pruefer, chef_pruefer incl. its
 *  decision retry) for non-chem accounts. Comprehension grading reuses the
 *  same examiners. */
export const MATH_NOTATION_GRADING = `

NOTATION IN DEINEM FEEDBACK:
Die App des Studenten rendert Mathematik nativ (KaTeX). Schreibe mathematische Ausdrücke in deinem
Feedback als Inline-LaTeX zwischen $...$ (z. B. $\\frac{a+b}{c}$, $\\int_0^1 f(x)\\,dx$,
$\\lim_{n \\to \\infty} a_n$), mehrzeilige Herleitungen in $$...$$ auf eigenen Zeilen; kein Leerzeichen
direkt hinter dem öffnenden bzw. vor dem schließenden $. Einfache Symbole und chemische Formeln dürfen
Unicode bleiben (H₂SO₄, ⇌, ΔG, x², π) — kein LaTeX-Zwang für Einfaches. Keine \\begin{...}-Umgebungen
außerhalb der Delimiter, keine HTML-Tags. Die ===MARKER===-Struktur, Abschnitts- und
Aufgaben-Überschriften ("Aufgabe N" / "Task N") bleiben reiner Text. Auch alle Bewertungs- und
Beherrschungs-Prozentangaben (z. B. "Gesamtbeherrschung: 82 %") bleiben reiner Text — niemals in $...$.`;

/** One compact block for the tutor-chat "technical" rules array (single
 *  systemInstruction assembly in api/tutor/chat/route.ts). */
export const MATH_NOTATION_TUTOR =
  "- NOTATION: Dieser Chat rendert Mathematik nativ (KaTeX). Nutze, wo es dem Verständnis dient, " +
  "Inline-LaTeX in $...$ (z. B. $\\frac{a+b}{c}$, $\\int_0^1 f(x)\\,dx$; mehrzeilige Herleitungen in " +
  "$$...$$ auf eigenen Zeilen, kein Leerzeichen direkt innerhalb der Delimiter). Einfache Symbole und " +
  "chemische Formeln bleiben Unicode (H₂SO₄, ⇌, x², π); keine anderen LaTeX-Umgebungen, keine HTML-Tags.";

/** English variant of MATH_NOTATION_GRADING (faithful translation; marker
 *  structure, task-heading protection and plain-text percentage rule kept). */
export const MATH_NOTATION_GRADING_EN = `

NOTATION IN YOUR FEEDBACK:
The student's app renders mathematics natively (KaTeX). Write mathematical expressions in your
feedback as inline LaTeX between $...$ (e.g. $\\frac{a+b}{c}$, $\\int_0^1 f(x)\\,dx$,
$\\lim_{n \\to \\infty} a_n$), multi-line derivations in $$...$$ on their own lines; no space
directly after the opening or before the closing $. Simple symbols and chemical formulas may
stay Unicode (H₂SO₄, ⇌, ΔG, x², π) — no forced LaTeX for simple things. No \\begin{...} environments
outside the delimiters, no HTML tags. The ===MARKER=== structure, section headings and
task headings ("Aufgabe N" / "Task N") stay plain text. All grading and
mastery percentages (e.g. "Overall mastery: 82 %") also stay plain text — never wrap them in $...$.`;

/** English variant of MATH_NOTATION_TUTOR. */
export const MATH_NOTATION_TUTOR_EN =
  "- NOTATION: This chat renders mathematics natively (KaTeX). Where it aids understanding, use " +
  "inline LaTeX in $...$ (e.g. $\\frac{a+b}{c}$, $\\int_0^1 f(x)\\,dx$; multi-line derivations in " +
  "$$...$$ on their own lines, no space directly inside the delimiters). Simple symbols and " +
  "chemical formulas stay Unicode (H₂SO₄, ⇌, x², π); no other LaTeX environments, no HTML tags.";

/** Selects the examiner addendum for the app language ("english" → EN, else German). */
export function mathNotationGradingFor(language: string): string {
  return language === "english" ? MATH_NOTATION_GRADING_EN : MATH_NOTATION_GRADING;
}

/** Selects the tutor-chat rule for the app language ("english" → EN, else German). */
export function mathNotationTutorFor(language: string): string {
  return language === "english" ? MATH_NOTATION_TUTOR_EN : MATH_NOTATION_TUTOR;
}
