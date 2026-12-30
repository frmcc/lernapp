/**
 * Psychology-profile prompt addenda (AppConfig.studyProfile === "psych",
 * a column nothing in the app sets — no user ever gets this by default).
 *
 * The BASE prompts are fully subject-universal; this profile sharpens them
 * for psychology degrees the way the chem addenda do for chemistry. Chem
 * mode (the chem grant) takes precedence — a user is either chem or psych,
 * never both.
 *
 * Injection pattern (mirrors chem-prompts.ts / math-prompts.ts), in the ladder's grader
 * (src/lib/grading/concept-grader.ts):
 *   grading:    BASE + MATH_NOTATION_GRADING + PSYCH_DIDACTICS_GRADING + languageInstruction
 * v1's generation addendum left with v1 (2026-11-29, legacy/v1/README.md).
 *
 * German master text, like every base prompt.
 */

/** Appended to the grader's prompt AFTER the math notation addendum for psych-profile users. */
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

/** Selects the examiner addendum for the app language ("english" → EN, else German). */
export function psychDidacticsGradingFor(language: string): string {
  return language === "english" ? PSYCH_DIDACTICS_GRADING_EN : PSYCH_DIDACTICS_GRADING;
}
