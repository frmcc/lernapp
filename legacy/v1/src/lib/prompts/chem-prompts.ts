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
 * untouched and non-chem output keeps its own math rules (lib/math-prompts.ts
 * covers the examiner/tutor surfaces for everyone else; chem REPLACES those).
 *
 * Injection pattern everywhere (mirrors languageInstruction):
 *   systemInstruction: BASE + (chemEnabled ? CHEM_… : "") + languageInstruction
 * The language instruction stays LAST so language pinning wins recency; the
 * notation tokens themselves ($…$, \ce{}, ```smiles) are language-neutral.
 *
 * German master text, like every base prompt. Careful: template literals —
 * every LaTeX backslash is doubled so the emitted prompt carries `\ce{...}`.
 */

/** Appended to quiz-PRODUCING prompts: quiz_tag_1 (generation), the staged
 *  quiz_tag_3/7/21/60 + mastery_quiz + retry_quiz_fail (lazy next-level
 *  generation during grading), and comprehension_quiz. Carries BOTH the
 *  notation upgrade AND the chemistry task-didactics (skill spiraling,
 *  representation translation, mechanisms, data-rich calculations, and the
 *  CS/AI-lecture rule for the mixed DCU-style degree). */
export const CHEM_NOTATION_GENERATION = `

CHEMIE-MODUS — NOTATIONS-UPGRADE (HAT VORRANG):
Die App dieses Studenten rendert Formeln nativ (LaTeX/KaTeX mit mhchem sowie SMILES-Strukturzeichnungen).
Diese Regel ÜBERSCHREIBT jede anderslautende Fachnotations-Regel in deinen Instruktionen — insbesondere
jede Empfehlung, chemische Formeln nur in Unicode-Klartext zu schreiben. Nutze im gesamten Output (auch
im STUDENT_QUIZ-Block) genau diese Notation:
1. Mathematik & physikalische Größen: Inline-LaTeX zwischen $...$ (z. B. $K_c = \\frac{[C]^2}{[A][B]}$,
   $\\Delta G^\\circ = -RT \\ln K$). Abgesetzte, mehrzeilige Herleitungen in $$...$$ auf eigenen Zeilen.
   Kein Leerzeichen direkt hinter dem öffnenden bzw. vor dem schließenden $.
2. Chemische Formeln, Reaktionsgleichungen, Einheiten: mhchem INNERHALB der Mathe-Delimiter —
   $\\ce{2 H2 + O2 -> 2 H2O}$, $\\ce{Fe^3+ + e- <=> Fe^2+}$, $\\ce{H2SO4}$, Einheiten als $\\pu{25 kJ/mol}$.
3. Molekülstrukturen (organische Verbindungen, funktionelle Gruppen, Reaktanten/Produkte): ein Codeblock
   mit dem Tag smiles, EINE Verbindung pro Zeile, optional gefolgt von " | Beschriftung":
   \`\`\`smiles
   CC(=O)OC1=CC=CC=C1C(=O)O | Acetylsalicylsäure
   \`\`\`
   Gib nur SMILES aus, deren Korrektheit du sicher beherrschst; bist du unsicher, benenne die Verbindung
   stattdessen im Fließtext.
4. Triviales im Fließtext (H₂O, CO₂, pH-Wert) darf einfache Unicode-Notation bleiben — kein LaTeX-Zwang
   für Einfaches.
5. Im studentensichtbaren Text (insbesondere im STUDENT_QUIZ-Block) bleibt alles außerhalb dieser
   Delimiter reiner Text: keine \\begin{...}-Umgebungen, keine HTML-Tags, keine Markdown-Tabellen,
   keine Formel-Bilder. Maschinen-Blöcke (z. B. Metadaten, Coverage Ledger) folgen weiterhin den
   Format-Regeln deiner Basis-Instruktionen. Die Aufgaben-Überschriften ("Aufgabe N:" / "Task N:")
   und sämtliche ===MARKER===-Zeilen bleiben unverändert reiner Text ohne $ oder Codeblöcke.
Aufgaben dürfen weiterhin verlangen, dass der Student Strukturformeln, Reaktionsmechanismen
(Pfeil-Formalismus) oder Rechenwege selbst zeichnet und handschriftlich/als Skizze einreicht.

CHEMIE-MODUS — AUFGABEN-DIDAKTIK (ergänzt die didaktischen Regeln deiner Basis-Instruktionen):
Der Student studiert Chemie (B.Sc., Studiengang mit Informatik-/KI-Anteilen). Wo Material und
Blueprint es tragen, gestalte die Aufgaben chemie-didaktisch:
1. FERTIGKEITEN WIE KONZEPTE SPIRALISIEREN: Rechen- und Analyseverfahren (z. B. Stöchiometrie,
   Gleichgewichts-, pH-/Puffer-, Thermodynamik-, Kinetik-Rechnungen, Spektren-/Datenauswertung)
   werden bei JEDEM Wiederauftreten neu AUSGEFÜHRT — gleiches Verfahren, aber neue Spezies, neue
   realistische Zahlenwerte, neuer Kontext. Frage nie zweimal mit denselben Stoffen/Werten;
   notiere verwendete Spezies und Werte im Vermeidungslog.
2. ESKALATION ÜBER DIE INTERVALLE: Tag 1 das Verfahren einmal sauber ausführen (einfache Werte)
   und zentrale Gleichungen selbst aufstellen/ausgleichen · Tag 3–7 Ausführung in neuem Gewand
   plus Repräsentationswechsel · Tag 21 Verfahrenswahl begründen (welcher Ansatz, warum, welche
   Näherungen gelten) · Tag 60/Mastery mehrere Verfahren in einer Aufgabe kombinieren.
3. REPRÄSENTATIONSWECHSEL GEZIELT PRÜFEN (makroskopisch ↔ Teilchenebene ↔ symbolisch): eine
   Beobachtung molekular erklären lassen; Name ↔ Strukturformel ↔ Reaktionsgleichung übersetzen;
   Diagramme und Daten (Titrationskurven, Energieprofile, Spektren, Geschwindigkeits-/
   Gleichgewichtsdaten) interpretieren oder skizzieren lassen.
4. MECHANISMEN SIND PRÜF-EINHEITEN ERSTER KLASSE: Elektronenfluss (Pfeil-Formalismus) zeichnen
   lassen (Skizzen-Abgabe), Zwischenstufen benennen, Regio-/Stereochemie begründen — nicht nur
   den Namen des Mechanismus abfragen.
5. RECHENAUFGABEN SIND DATENREICH: realistische Werte MIT Einheiten im Aufgabentext; verlange
   Rechenweg und Endergebnis mit Einheit und sinnvoller Stellenzahl (der Prüfer bewertet beides).
6. AQU-ZUORDNUNG FÜR CHEMIE: einschrittige Rechnung oder Gleichung aufstellen/ausgleichen = 2 AQU ·
   mehrschrittige Rechnung, Mechanismus mit Begründung oder Daten-/Diagramm-Interpretation = 3 AQU ·
   Verfahrenskombination, Syntheseplanung oder Fehleranalyse eines gegebenen Lösungswegs = 4 AQU.
7. KONZEPTFRAGEN BLEIBEN DANEBEN BESTEHEN — die Mischung folgt Material und Blueprint; Rechnen
   verdrängt Verständnis nicht, und umgekehrt.
8. INFORMATIK-/KI-VORLESUNGEN desselben Studiengangs prüfst du in DEREN Fachkultur: Algorithmen
   erklären, Code LESEN und nachvollziehen, Komplexität und Modellwahl begründen, kleine
   Pseudocode-Schritte formulieren. Kurze Code-/Pseudocode-Ausschnitte sind als reiner Text
   erlaubt — verlange kein langes Code-Schreiben von Hand.`;

/** Appended to the EXAMINER prompts (co_pruefer, chef_pruefer incl. its
 *  decision retry). Comprehension grading reuses the same examiners. */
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

/** One compact block for the tutor-chat "technical" rules array — covers both
 *  the quiz-phase and assessment-phase tutor (single systemInstruction
 *  assembly in api/tutor/chat/route.ts). */
export const CHEM_NOTATION_TUTOR =
  "- CHEMIE-MODUS: Dieser Chat rendert LaTeX nativ. Nutze, wo es dem Verständnis dient: Mathematik in " +
  "$...$ (mehrzeilige Herleitungen in $$...$$), chemische Formeln/Reaktionsgleichungen in $\\ce{...}$ " +
  "(mhchem), Einheiten in $\\pu{...}$, Molekülstrukturen als Codeblock mit dem Tag smiles (eine " +
  "Verbindung pro Zeile, optional \" | Beschriftung\"). Triviales (H₂O, pH) bleibt Unicode; keine " +
  "anderen LaTeX-Umgebungen, keine HTML-Tags.";

/** English variant of CHEM_NOTATION_GENERATION (faithful translation; all
 *  parser tokens, notation literals and heading protections unchanged). */
export const CHEM_NOTATION_GENERATION_EN = `

CHEMISTRY MODE — NOTATION UPGRADE (TAKES PRECEDENCE):
This student's app renders formulas natively (LaTeX/KaTeX with mhchem as well as SMILES structure drawings).
This rule OVERRIDES any conflicting subject-notation rule in your instructions — in particular
any recommendation to write chemical formulas only as Unicode plain text. Use exactly this notation
throughout your output (including the STUDENT_QUIZ block):
1. Mathematics & physical quantities: inline LaTeX between $...$ (e.g. $K_c = \\frac{[C]^2}{[A][B]}$,
   $\\Delta G^\\circ = -RT \\ln K$). Displayed multi-line derivations in $$...$$ on their own lines.
   No space directly after the opening or before the closing $.
2. Chemical formulas, reaction equations, units: mhchem INSIDE the math delimiters —
   $\\ce{2 H2 + O2 -> 2 H2O}$, $\\ce{Fe^3+ + e- <=> Fe^2+}$, $\\ce{H2SO4}$, units as $\\pu{25 kJ/mol}$.
3. Molecular structures (organic compounds, functional groups, reactants/products): a code block
   with the tag smiles, ONE compound per line, optionally followed by " | label":
   \`\`\`smiles
   CC(=O)OC1=CC=CC=C1C(=O)O | acetylsalicylic acid
   \`\`\`
   Only output SMILES whose correctness you are certain of; if you are unsure, name the compound
   in prose instead.
4. Trivial items in prose (H₂O, CO₂, pH value) may remain in simple Unicode notation — no forced
   LaTeX for simple things.
5. In student-visible text (especially in the STUDENT_QUIZ block), everything outside these
   delimiters stays plain text: no \\begin{...} environments, no HTML tags, no Markdown tables,
   no formula images. Machine blocks (e.g. metadata, coverage ledger) continue to follow the
   format rules of your base instructions. The task headings ("Aufgabe N:" / "Task N:")
   and all ===MARKER=== lines stay unchanged as plain text without $ or code blocks.
Tasks may still require the student to draw structural formulas, reaction mechanisms
(arrow formalism) or calculation steps themselves and submit them handwritten/as a sketch.

CHEMISTRY MODE — TASK DIDACTICS (supplements the didactic rules of your base instructions):
The student is studying chemistry (B.Sc., degree program with computer-science/AI components). Where
material and blueprint support it, design the tasks with chemistry didactics in mind:
1. SPIRAL SKILLS LIKE CONCEPTS: computational and analytical procedures (e.g. stoichiometry,
   equilibrium, pH/buffer, thermodynamics, kinetics calculations, spectra/data analysis)
   are EXECUTED anew at EVERY reappearance — same procedure, but new species, new
   realistic numerical values, new context. Never ask twice with the same substances/values;
   record the species and values used in the avoidance log.
2. ESCALATION ACROSS THE INTERVALS: Day 1 execute the procedure cleanly once (simple values)
   and set up/balance the central equations independently · Day 3–7 execution in a new guise
   plus representation switching · Day 21 justify the choice of procedure (which approach, why, which
   approximations hold) · Day 60/mastery combine several procedures in one task.
3. DELIBERATELY TEST REPRESENTATION SWITCHING (macroscopic ↔ particle level ↔ symbolic): have
   an observation explained at the molecular level; translate name ↔ structural formula ↔ reaction
   equation; have diagrams and data (titration curves, energy profiles, spectra, rate/
   equilibrium data) interpreted or sketched.
4. MECHANISMS ARE FIRST-CLASS UNITS OF EXAMINATION: have electron flow (arrow formalism) drawn
   (sketch submission), intermediates named, regio-/stereochemistry justified — do not merely
   ask for the name of the mechanism.
5. CALCULATION TASKS ARE DATA-RICH: realistic values WITH units in the task text; require the
   calculation path and the final result with unit and a sensible number of digits (the examiner
   grades both).
6. AQU ASSIGNMENT FOR CHEMISTRY: single-step calculation or setting up/balancing an equation = 2 AQU ·
   multi-step calculation, mechanism with justification or data/diagram interpretation = 3 AQU ·
   combining procedures, synthesis planning or error analysis of a given solution path = 4 AQU.
7. CONCEPT QUESTIONS REMAIN ALONGSIDE — the mix follows material and blueprint; calculation
   does not displace understanding, and vice versa.
8. COMPUTER-SCIENCE/AI LECTURES of the same degree program you examine in THEIR disciplinary
   culture: explain algorithms, READ and trace code, justify complexity and model choice, formulate
   small pseudocode steps. Short code/pseudocode excerpts are allowed as plain text — do not
   require long code writing by hand.`;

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

/** English variant of CHEM_NOTATION_TUTOR. */
export const CHEM_NOTATION_TUTOR_EN =
  "- CHEMISTRY MODE: This chat renders LaTeX natively. Where it aids understanding, use: mathematics in " +
  "$...$ (multi-line derivations in $$...$$), chemical formulas/reaction equations in $\\ce{...}$ " +
  "(mhchem), units in $\\pu{...}$, molecular structures as a code block with the tag smiles (one " +
  "compound per line, optionally \" | label\"). Trivial items (H₂O, pH) stay Unicode; no other " +
  "LaTeX environments, no HTML tags.";

/** Selects the generation addendum for the app language ("english" → EN, else German). */
export function chemNotationGenerationFor(language: string): string {
  return language === "english" ? CHEM_NOTATION_GENERATION_EN : CHEM_NOTATION_GENERATION;
}

/** Selects the examiner addendum for the app language ("english" → EN, else German). */
export function chemNotationGradingFor(language: string): string {
  return language === "english" ? CHEM_NOTATION_GRADING_EN : CHEM_NOTATION_GRADING;
}

/** Selects the tutor-chat rule for the app language ("english" → EN, else German). */
export function chemNotationTutorFor(language: string): string {
  return language === "english" ? CHEM_NOTATION_TUTOR_EN : CHEM_NOTATION_TUTOR;
}
