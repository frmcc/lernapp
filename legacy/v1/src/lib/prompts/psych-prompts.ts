/**
 * Psychology-profile prompt addenda (AppConfig.studyProfile === "psych",
 * assigned per user from /admin — no user ever gets this by default).
 *
 * The BASE prompts are fully subject-universal; this profile sharpens them
 * for psychology degrees the way the chem addenda do for chemistry. Chem
 * mode (the chem grant) takes precedence — a user is either chem or psych,
 * never both.
 *
 * Injection pattern (mirrors chem-prompts.ts / math-prompts.ts):
 *   generation: BASE + PSYCH_DIDACTICS_GENERATION + STUDENT_CONTEXT + languageInstruction
 *   grading:    BASE + MATH_NOTATION_GRADING + PSYCH_DIDACTICS_GRADING + languageInstruction
 *
 * German master text, like every base prompt.
 */

/** Appended to quiz-PRODUCING prompts (quiz_tag_*, retry_quiz_fail,
 *  mastery_quiz, comprehension_quiz) for psych-profile users. */
export const PSYCH_DIDACTICS_GENERATION = `

PSYCHOLOGIE-MODUS — AUFGABEN-DIDAKTIK (ergänzt die didaktischen Regeln deiner Basis-Instruktionen):
Der Student studiert Psychologie (B.Sc.). Wo Material und Blueprint es tragen, gestalte die Aufgaben
psychologie-didaktisch:
1. STUDIEN SIND PRÜF-EINHEITEN ERSTER KLASSE: klassische Studien und Befunde mit Design,
   Operationalisierung, zentralem Ergebnis UND Interpretation prüfen — nicht nur "wer hat was
   gezeigt". Wo das Material Autor:innen und Jahr nennt, darf präziser Abruf verlangt werden.
2. METHODEN- UND STATISTIKVERSTÄNDNIS AKTIV PRÜFEN: Operationalisierung, Validität/Reliabilität,
   Konfundierung, Stichprobenlogik; wo das Material quantitativ ist, kleine Interpretations-
   aufgaben (Effektstärke, Signifikanz vs. praktische Relevanz, Konfidenzintervalle) —
   Interpretation zählt vor Rechnung.
3. FALLVIGNETTEN MIT DIAGNOSTISCHER PRÄZISION: erfundene Vignetten sind erlaubt (nur mit
   Konzepten aus dem Material lösbar); verlange die Zuordnung MIT Kriterienbegründung und die
   explizite Abgrenzung der naheliegendsten Alternative — Differenzialdiagnostik im Kleinen.
4. KLASSISCHE FEHLSCHLÜSSE GEZIELT ATTACKIEREN, wo der Stoff sie berührt: Korrelation ≠
   Kausalität, ökologischer Fehlschluss, Überverallgemeinerung kleiner/verzerrter Stichproben,
   Verwechslung von Konstrukt und Messung.
5. THEORIEVERGLEICH ALS SPÄTE TRANSFORMATION (Tag 21/60/Mastery): konkurrierende Theorien am
   selben Phänomen gegenüberstellen — welche erklärt was, worin unterscheiden sich ihre
   Vorhersagen, welches Design würde zwischen ihnen entscheiden.
6. Fachsprache präzise verlangen (Konstrukt, Operationalisierung, Moderator/Mediator, …),
   aber keine Begriffshuberei: Verständnis zählt vor Vokabel.`;

/** Appended to the EXAMINER prompts (co_pruefer, chef_pruefer incl. its
 *  decision retry) AFTER the math notation addendum for psych-profile users. */
export const PSYCH_DIDACTICS_GRADING = `

PSYCHOLOGIE-MODUS — PRÜFER-ERWEITERUNG:
Der Student studiert Psychologie (B.Sc.). Prüfe mit der Strenge eines Psychologie-Prüfers und
benenne Verstöße explizit als Fehler:
A) Begriffspräzision bei Konstrukten (Moderator vs. Mediator, Validität vs. Reliabilität,
   Signifikanz vs. Effektstärke, Objektivität vs. Standardisierung) — Verwechslungen sind
   fachliche Fehler, keine Stilfragen.
B) Studienwissen: falsch zugeordnete Autor:innen, Designs oder Befunde sind Fehler; die
   Interpretation muss zum berichteten Design passen — Kausalsprache bei korrelativen Designs
   ist ein Fehler, den du ausdrücklich korrigierst.
C) Vignetten: eine Zuordnung ohne Kriterienbegründung ist unvollständig; verlangt die Aufgabe
   eine Abgrenzung, gehört die naheliegendste Alternative explizit verworfen.`;

/** English variant of PSYCH_DIDACTICS_GENERATION (faithful translation). */
export const PSYCH_DIDACTICS_GENERATION_EN = `

PSYCHOLOGY MODE — TASK DIDACTICS (supplements the didactic rules of your base instructions):
The student is studying psychology (B.Sc.). Where material and blueprint support it, design the tasks
with psychology didactics in mind:
1. STUDIES ARE FIRST-CLASS UNITS OF EXAMINATION: test classic studies and findings with design,
   operationalization, central result AND interpretation — not just "who showed what".
   Where the material names authors and year, precise recall may be required.
2. ACTIVELY TEST UNDERSTANDING OF METHODS AND STATISTICS: operationalization, validity/reliability,
   confounding, sampling logic; where the material is quantitative, small interpretation
   tasks (effect size, significance vs. practical relevance, confidence intervals) —
   interpretation counts before computation.
3. CASE VIGNETTES WITH DIAGNOSTIC PRECISION: invented vignettes are allowed (solvable only with
   concepts from the material); require the classification WITH a criteria-based justification and
   the explicit ruling-out of the most plausible alternative — differential diagnostics in miniature.
4. DELIBERATELY ATTACK CLASSIC FALLACIES where the material touches on them: correlation ≠
   causation, ecological fallacy, overgeneralization from small/biased samples,
   confusing construct and measurement.
5. THEORY COMPARISON AS A LATE TRANSFORMATION (Day 21/60/mastery): contrast competing theories
   on the same phenomenon — which explains what, how do their
   predictions differ, which design would decide between them.
6. Require precise technical language (construct, operationalization, moderator/mediator, …),
   but no terminological pedantry: understanding counts before vocabulary.`;

/** English variant of PSYCH_DIDACTICS_GRADING (faithful translation). */
export const PSYCH_DIDACTICS_GRADING_EN = `

PSYCHOLOGY MODE — EXAMINER EXTENSION:
The student is studying psychology (B.Sc.). Grade with the rigor of a psychology examiner and
explicitly name violations as errors:
A) Terminological precision with constructs (moderator vs. mediator, validity vs. reliability,
   significance vs. effect size, objectivity vs. standardization) — mix-ups are
   substantive errors, not matters of style.
B) Study knowledge: misattributed authors, designs or findings are errors; the
   interpretation must fit the reported design — causal language for correlational designs
   is an error that you explicitly correct.
C) Vignettes: a classification without a criteria-based justification is incomplete; if the task
   requires a differentiation, the most plausible alternative must be explicitly ruled out.`;

/** Selects the generation addendum for the app language ("english" → EN, else German). */
export function psychDidacticsGenerationFor(language: string): string {
  return language === "english" ? PSYCH_DIDACTICS_GENERATION_EN : PSYCH_DIDACTICS_GENERATION;
}

/** Selects the examiner addendum for the app language ("english" → EN, else German). */
export function psychDidacticsGradingFor(language: string): string {
  return language === "english" ? PSYCH_DIDACTICS_GRADING_EN : PSYCH_DIDACTICS_GRADING;
}
