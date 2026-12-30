// prompts · concept_build_procedure — DE+EN pair (family block after concept_build: KIND Procedure, its variants via {VARIANT_KEYS}; docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_BUILD_PROCEDURE = {
  de: `FAMILIENBLOCK · VERFAHREN
Alle Einheiten dieses Auftrags sind Rechen- und Auswerteverfahren mit Schritten (KIND Procedure). Mit diesen Fakten wird später gerechnet: Jede Zahl, jedes Symbol und jede Variante muss genau so stehen wie auf der Folie.

FACETTEN (in der Reihenfolge der Karte; der übliche TYPE in Klammern):
- when (property): wann das Verfahren angewendet wird — die Fragestellung oder Datenlage, wie die Seite sie nennt.
- assumptions (assumption): Voraussetzungen (etwa Normalverteilung, Varianzhomogenität), nur wenn gedruckt.
- steps (step): die Rechenschritte als geordnetes SET, ein Faktum je Schritt, in der Reihenfolge der Seite.
- formula (formula): die Formel so, wie sie gedruckt ist — mit den Symbolen der Folie, in einfacher Schreibweise (x̄, s², Σ, √, n − 1, Brüche als a / b); nie umgestellt, gekürzt oder aus dem Gedächtnis vervollständigt.
- variant (formula oder property): welche Variante die Vorlesung verwendet — siehe VARIANTEN.
- worked_example (number oder step): die Zahlen des durchgerechneten Beispiels der Folie als Zahl-Fakten — Ausgangswerte, Zwischenergebnisse, Ergebnis, genau wie gedruckt; seine Seiten gehören in WORKED_EXAMPLE_PAGES des PROC-Blocks.
- output (property): was das Verfahren liefert und wie die Folie es liest (Kennwert, Entscheidung), wie gedruckt.
- misreadings (critique): typische Fehldeutungen — nur die, die die Folie nennt.

KERNFACETTEN: when, formula. Bei einer KERN-Einheit kommen sie zuerst und sind T1; geben die Seiten sie nicht her, stehen sie unter EMPTY.

VARIANTEN: Für jede Verfahrens-Einheit ein PROC-Block. Unter VARIANTS steht je Zeile schlüssel = wert (F#), nur mit diesen Schlüsseln und Werten: {VARIANT_KEYS}. F# ist das Faktum dieser Antwort, dessen ANCHOR die Variante auf der Folie zeigt — die Formel mit „n − 1“, das Wort „Welch“, „zweiseitig“, „Regressionshypothese“. Nennt die Folie eine Variante nicht, bleibt sie ungesetzt: keine Zeile, kein Standardwert aus dem Lehrbuch. Zeigt die Folie keine Variante, steht unter VARIANTS „-“.

WARNUNGEN:
- Nie rechnen: kein Ergebnis, das nicht gedruckt ist, kein Zwischenschritt, den die Folie überspringt, keine Rundung.
- Nie eine Formel aus dem Gedächtnis ergänzen. Steht die Formel nur als Bild auf einer angehängten Seite, ist sie ein Abbildungs-Faktum (Regel 10).
- Die Symbole der Folie behalten (s oder σ, n oder N, x̄ oder M): ein anderes Symbol ist ein anderes Faktum.
- Eine Faustregel oder Konvention („ab n = 30“, „α = .05“) nur, wenn gedruckt, mit genau dieser Zahl.

BEISPIELE (Beispiel für die FORM, nicht für den Inhalt — nie übernehmen):
- Standardabweichung, Folie mit „n − 1“ im Nenner: formula wie gedruckt (F4); PROC-Zeile „sd_denominator = n-1 (F4)“.
- t-Test für unabhängige Stichproben, Folie: „bei ungleichen Varianzen: Welch-Test“: ein variant-Faktum mit genau diesem Beleg (F7); PROC-Zeile „ttest_ind = welch (F7)“. Nennt die Folie keine Variante, bleibt ttest_ind ungesetzt.
- Standardmessfehler: das Intervall um den beobachteten Wert (Äquivalenzhypothese) und das um den geschätzten wahren Wert (Regressionshypothese) sind verschiedene Varianten; „sem_ci = observed“ oder „sem_ci = estimated_true“ nur mit einem Faktum, dessen Beleg die Hypothese oder den „wahren Wert“ nennt.`,
  en: `FAMILY BLOCK · PROCEDURES
All units of this task are calculation and analysis procedures with steps (KIND Procedure). These facts are later used for calculating: every number, every symbol and every variant must stand exactly as on the slide.

FACETS (in the card's order; the usual TYPE in brackets):
- when (property): when the procedure is used — the research question or data situation, as the page names it.
- assumptions (assumption): preconditions (such as normality, homogeneity of variance), only when printed.
- steps (step): the calculation steps as an ordered SET, one fact per step, in the page's order.
- formula (formula): the formula exactly as printed — with the slide's symbols, in plain notation (x̄, s², Σ, √, n − 1, fractions as a / b); never rearranged, shortened or completed from memory.
- variant (formula or property): which variant the lecture uses — see VARIANTS.
- worked_example (number or step): the numbers of the slide's worked example as number facts — input values, intermediate results, result, exactly as printed; its pages go into WORKED_EXAMPLE_PAGES of the PROC block.
- output (property): what the procedure yields and how the slide reads it (statistic, decision), as printed.
- misreadings (critique): typical misinterpretations — only those the slide names.

CORE FACETS: when, formula. In a KERN unit they come first and are T1; if the pages do not provide them, they go under EMPTY.

VARIANTS: one PROC block for each procedure unit. Under VARIANTS, one line each: key = value (F#), only with these keys and values: {VARIANT_KEYS}. F# is the fact of this answer whose ANCHOR shows the variant on the slide — the formula with “n − 1”, the word “Welch”, “two-tailed”, “true score”. If the slide does not name a variant, it stays unset: no line, no textbook default. If the slide shows no variant at all, VARIANTS is “-”.

WARNINGS:
- Never calculate: no result that is not printed, no intermediate step the slide skips, no rounding.
- Never complete a formula from memory. If the formula exists only as an image on an attached page, it is a figure fact (rule 10).
- Keep the slide's symbols (s or σ, n or N, x̄ or M): a different symbol is a different fact.
- A rule of thumb or convention (“from n = 30”, “α = .05”) only when printed, with exactly that number.

EXAMPLES (Example of FORM, not content — never reuse):
- Standard deviation, slide with “n − 1” in the denominator: formula as printed (F4); PROC line “sd_denominator = n-1 (F4)”.
- Independent-samples t-test, slide: “with unequal variances: Welch test”: a variant fact with exactly this evidence (F7); PROC line “ttest_ind = welch (F7)”. If the slide names no variant, ttest_ind stays unset.
- Standard error of measurement: the interval around the observed score (equivalence hypothesis) and the one around the estimated true score (regression hypothesis) are different variants; “sem_ci = observed” or “sem_ci = estimated_true” only with a fact whose evidence names the hypothesis or the “true score”.`,
};
