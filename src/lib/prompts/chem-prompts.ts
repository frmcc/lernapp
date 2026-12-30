/**
 * Chemistry-mode prompt addenda (the per-user chem grant — see
 * src/lib/access/chem-access.ts).
 *
 * The BASE prompts (the `quiz-*.prompt.ts` and `grade-*.prompt.ts` pairs in
 * this folder) mandate math
 * as $…$-LaTeX (KaTeX renders for every account) with Unicode for simple
 * symbols/chemistry. Chem-mode accounts additionally get mhchem equations and
 * SMILES structure drawings, so these addenda are appended AFTER the base
 * prompt (they take precedence where the rules differ) — the base files stay
 * untouched and non-chem output keeps its own math rules (math-prompts.ts
 * covers the graders for everyone else; chem REPLACES it). Only the graders'
 * addendum is left: v1's generation and tutor addenda left with v1
 * (2026-11-29, legacy/v1/README.md).
 *
 * Injection pattern (mirrors languageInstruction):
 *   systemInstruction: BASE + (chemEnabled ? CHEM_… : MATH_…) + languageInstruction
 * The language instruction stays LAST so language pinning wins recency; the
 * notation tokens themselves ($…$, \ce{}, ```smiles) are language-neutral.
 *
 * German master text, like every base prompt. Careful: template literals —
 * every LaTeX backslash is doubled so the emitted prompt carries `\ce{...}`.
 */

/** Appended to the graders' prompts for chem accounts (born as v1's examiner addendum). */
export const CHEM_NOTATION_GRADING = `

CHEMIE-MODUS — PRÜFER-ERWEITERUNG (HAT VORRANG VOR ANDERSLAUTENDEN NOTATIONS-REGELN):
Der Student studiert Chemie (B.Sc.); seine App rendert LaTeX/mhchem und SMILES nativ.
A) Notation in deinem Feedback: Mathematik in $...$, Reaktionsgleichungen/Formeln in $\\ce{...}$,
   Einheiten in $\\pu{...}$, Molekülstrukturen als Codeblock mit dem Tag smiles (eine Verbindung pro
   Zeile, optional " | Beschriftung"). Triviales (H₂O, pH) darf Unicode bleiben. Keine anderen
   LaTeX-Umgebungen, keine HTML-Tags. Die ===MARKER===-Struktur, die Abschnitts-Überschriften und die
   Aufgaben-Überschriften ("Aufgabe N" / "Task N") bleiben reiner Text. Auch alle Bewertungs- und
   Beherrschungs-Prozentangaben (z. B. "Gesamtbeherrschung: 82 %") bleiben reiner Text — niemals in
   $...$ oder \\pu{...} einpacken.
B) Prüfe mit der Strenge eines Chemie-Prüfers und benenne Verstöße explizit als Fehler:
   Einheiten und Größenordnungen, signifikante Stellen, korrekte IUPAC-Nomenklatur, stöchiometrisch
   ausgeglichene Gleichungen (Massen- UND Ladungsbilanz), Oxidationszahlen, Zustandssymbole (s, l, g, aq)
   wo relevant, plausibler Elektronenfluss in Mechanismen. Ein numerisch richtiges Ergebnis mit falscher
   oder fehlender Einheit ist NICHT vollständig korrekt; eine unausgeglichene Reaktionsgleichung ebenfalls nicht.
C) Skizzen des Studenten können gezeichnete Strukturformeln, Mechanismen mit Elektronenpfeilen,
   Orbitaldiagramme oder Reaktionsschemata sein: interpretiere sie fachlich (Bindungen, Ladungen,
   Pfeilrichtung, Stereochemie), wohlwollend bei zittriger Strichführung, aber streng in der Chemie.
D) GETIPPTE ANTWORTEN: Der Student tippt oft auf Handy/Tablet. Akzeptiere Formeln in jeder lesbaren
   Schreibweise gleichwertig — ASCII (H2SO4, Fe3+, SO4^2-, ->, <=>), Unicode (H₂SO₄, Fe³⁺, ⇌) oder
   LaTeX. Bewerte die CHEMIE, niemals die Typografie: fehlende Tiefstellung ist KEIN Fehler; eine
   falsche Formel, fehlende Ladung oder unausgeglichene Gleichung bleibt einer. Gleiches gilt für
   Einheiten (mol/L ≙ mol·L⁻¹) und Pfeile (-> ≙ →).`;

/** English variant of CHEM_NOTATION_GRADING (faithful translation; marker
 *  structure, task-heading protection and plain-text percentage rule kept). */
export const CHEM_NOTATION_GRADING_EN = `

CHEMISTRY MODE — EXAMINER EXTENSION (TAKES PRECEDENCE OVER CONFLICTING NOTATION RULES):
The student is studying chemistry (B.Sc.); their app renders LaTeX/mhchem and SMILES natively.
A) Notation in your feedback: mathematics in $...$, reaction equations/formulas in $\\ce{...}$,
   units in $\\pu{...}$, molecular structures as a code block with the tag smiles (one compound per
   line, optionally " | label"). Trivial items (H₂O, pH) may stay Unicode. No other
   LaTeX environments, no HTML tags. The ===MARKER=== structure, the section headings and the
   task headings ("Aufgabe N" / "Task N") stay plain text. All grading and
   mastery percentages (e.g. "Overall mastery: 82 %") also stay plain text — never wrap them in
   $...$ or \\pu{...}.
B) Grade with the rigor of a chemistry examiner and explicitly name violations as errors:
   units and orders of magnitude, significant figures, correct IUPAC nomenclature, stoichiometrically
   balanced equations (mass AND charge balance), oxidation numbers, state symbols (s, l, g, aq)
   where relevant, plausible electron flow in mechanisms. A numerically correct result with a wrong
   or missing unit is NOT fully correct; neither is an unbalanced reaction equation.
C) The student's sketches may be drawn structural formulas, mechanisms with electron-pushing arrows,
   orbital diagrams or reaction schemes: interpret them chemically (bonds, charges,
   arrow direction, stereochemistry), charitably toward shaky penmanship, but strictly on the chemistry.
D) TYPED ANSWERS: The student often types on a phone/tablet. Accept formulas in any readable
   notation as fully equivalent — ASCII (H2SO4, Fe3+, SO4^2-, ->, <=>), Unicode (H₂SO₄, Fe³⁺, ⇌) or
   LaTeX. Grade the CHEMISTRY, never the typography: a missing subscript is NOT an error; a
   wrong formula, missing charge or unbalanced equation remains one. The same applies to
   units (mol/L ≙ mol·L⁻¹) and arrows (-> ≙ →).`;

/** Selects the examiner addendum for the app language ("english" → EN, else German). */
export function chemNotationGradingFor(language: string): string {
  return language === "english" ? CHEM_NOTATION_GRADING_EN : CHEM_NOTATION_GRADING;
}

