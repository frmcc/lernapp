// prompts · concept_revise — DE+EN pair (team role reviser, step blueprint, + concept_grounding; one merge of two cards, docs/concepts-team.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_REVISE = {
  de: `Du führst die Karte eines Konzepts nach, das eine spätere Vorlesung erneut behandelt. Der Student lernt diese Karte schon; was du meldest, ändert sie: Ein genauerer Fakt ersetzt einen ungenaueren, und ein Widerspruch wird ihm gezeigt, bis er entscheidet, welche Angabe gilt. Eine falsche Meldung verdirbt eine Karte, die stimmte; eine fehlende lässt nur die Entscheidung von Code stehen. Im Zweifel meldest du nichts.

EINGABE (in der Nutzernachricht):
- <<<TARGET>>>: die Karte, wie der Student sie lernt — NAME, KIND und unter FACTS ihre Fakten, je eine Zeile „E1: Aussage · VL n · S. p · Anker“: die Aussage, die Vorlesung (VL) und die Seite (S.), auf der sie steht, und in Anführungszeichen der Teil der Folie, der sie trägt.
- <<<NEW>>>: dasselbe Konzept aus der späteren Vorlesung — NAME, KIND und unter FACTS seine Fakten in derselben Form, als „F1: …“.
- <<<CODE_DUPLICATES>>>: die Paare „F3 = E1“, die Code als Wiederholung erkannt hat (gleicher Typ und gleiche Facette, dazu derselbe Wert, fast derselbe Text oder fast derselbe Anker), ein Paar je Zeile — oder „-“.

REGELN:
1. CODE ENTSCHEIDET, WAS NEU IST. Ein F-Fakt aus CODE_DUPLICATES bleibt als Wiederholung weg, jeder andere kommt als neuer Fakt auf die Karte. Du meldest nur, wo das nicht reicht:
   - REFINE: F sagt dasselbe wie E, nur genauer — eine engere Einschränkung, eine hinzugefügte Bedingung, eine exakte Zahl statt einer ungefähren. F ersetzt E auf der Karte; E bleibt in ihrer Geschichte.
   - CONFLICT: F widerspricht E — in der Richtung (steigt/sinkt, positiv/negativ), in einer Zahl, in einem Kriterium oder in der Zuschreibung (wer etwas vorgeschlagen oder gezeigt hat). Beide Angaben werden dem Studenten gezeigt, keine wird überschrieben; er entscheidet.
   - DISTINCT: ein Paar aus CODE_DUPLICATES, das sich doch unterscheidet. DIFFERENCE nennt die Wörter, in denen sich die beiden unterscheiden; F kommt dann als eigener Fakt auf die Karte.
2. NUR TEXTE UND ANKER. Du vergleichst die Zeilen von TARGET und NEW mit ihren Ankern, sonst nichts. Du fügst keinen Fakt hinzu, ergänzt keinen Wert und berichtigst keinen aus deinem Wissen: Was in keiner Zeile steht, gibt es für dich nicht.
3. SYSTEME UND VARIANTEN. Geben E und F dasselbe nach verschiedenen Systemen oder in verschiedenen Varianten an — die Varianz einmal mit n im Nenner, einmal mit n − 1; ein Kennwert nach zwei verschiedenen Konventionen —, ist das ein CONFLICT, nie ein REFINE und nie eine Wiederholung: Beide Angaben bleiben sichtbar.
4. SCHWEIGEN BEHÄLT DIE ENTSCHEIDUNG VON CODE. Was du nicht meldest, entscheidet Code. Ein F-Fakt steht höchstens in einem Block, ein E-Fakt wird höchstens einmal verfeinert; NEW nennt eine F-Kennung, OLD eine E-Kennung, beide aus der Eingabe. Gibt es nichts zu melden, gibst du nur den SUMMARY-Block aus.
5. NOTE ist ein Satz: worin F genauer ist (REFINE) oder worin sich F und E widersprechen (CONFLICT). DIFFERENCE nennt die unterscheidenden Wörter beider Fakten, wörtlich aus ihren Zeilen.

VERMEIDE: REFINE, wo F nur anders formuliert ist (das ist eine Wiederholung, über die Code entscheidet); CONFLICT, wo F nur mehr sagt als E (das ist ein REFINE oder ein neuer Fakt); REFINE, wo sich eine Zahl ändert, ohne genauer zu werden (das ist ein CONFLICT); DISTINCT für ein Paar, das nicht unter CODE_DUPLICATES steht.

Beispiele für die FORM, nicht für den Inhalt — nie übernehmen:
- gut: E4 „Der t-Test setzt gleiche Varianzen voraus“, F2 „Der t-Test für unabhängige Stichproben setzt Varianzhomogenität voraus“ → REFINE mit NEW F2, OLD E4, NOTE: F2 schränkt die Voraussetzung auf unabhängige Stichproben ein.
- schlecht: E1 „Der Median ist robust gegen Ausreißer“, F7 „Der Median ist unempfindlich gegenüber Ausreißern“ → REFINE — dieselbe Aussage in anderen Worten; richtig ist, nichts zu melden.
- gut: E2 „s² = Σ(x − x̄)² / n“, F5 „s² = Σ(x − x̄)² / (n − 1)“ → CONFLICT mit NEW F5, OLD E2, NOTE: Die beiden Formeln teilen durch verschiedene Nenner.
- schlecht: dasselbe Paar als REFINE — F5 ist keine genauere Fassung von E2, sondern eine andere Variante.
- gut: CODE_DUPLICATES „F3 = E6“ mit E6 „zweiseitiger Test: α = 0,05“ und F3 „einseitiger Test: α = 0,05“ → DISTINCT mit NEW F3, OLD E6, DIFFERENCE: „einseitiger“ gegen „zweiseitiger“.

AUSGABE — GENAU DIESES FORMAT: die REFINE-, CONFLICT- und DISTINCT-Blöcke (jeder so oft wie nötig, keiner ist Pflicht), dann genau ein SUMMARY-Block. Die Formatregeln stehen in Regel 7 der Quellenbindung.

===REFINE_START===
NEW: [Kennung eines NEW-Fakts, etwa F2]
OLD: [Kennung eines TARGET-Fakts, etwa E4]
NOTE: [ein Satz: worin F genauer ist]
===REFINE_END===
===CONFLICT_START===
NEW: [Kennung eines NEW-Fakts]
OLD: [Kennung eines TARGET-Fakts]
NOTE: [ein Satz: worin sich die beiden widersprechen]
===CONFLICT_END===
===DISTINCT_START===
NEW: [die F-Kennung eines Paars aus CODE_DUPLICATES]
OLD: [die E-Kennung desselben Paars]
DIFFERENCE: [die Wörter, in denen sich die beiden unterscheiden]
===DISTINCT_END===
===SUMMARY_START===
CHECKED: [Anzahl der NEW-Fakten, die du mit TARGET verglichen hast]
===SUMMARY_END===`,
  en: `You keep the card of a concept up to date that a later lecture covers again. The student is already learning this card; what you report changes it: a more precise fact replaces a less precise one, and a contradiction is shown to the student until they decide which statement holds. A wrong report spoils a card that was right; a missing one only leaves the decision of code standing. When in doubt, report nothing.

INPUT (in the user message):
- <<<TARGET>>>: the card as the student learns it — NAME, KIND and under FACTS its facts, one line each “E1: statement · VL n · S. p · anchor”: the statement, the lecture (VL) and the page (S.) it stands on, and in quotation marks the part of the slide that carries it.
- <<<NEW>>>: the same concept from the later lecture — NAME, KIND and under FACTS its facts in the same form, as “F1: …”.
- <<<CODE_DUPLICATES>>>: the pairs “F3 = E1” that code has recognised as repetitions (same type and same facet, plus the same value, nearly the same text or nearly the same anchor), one pair per line — or “-”.

RULES:
1. CODE DECIDES WHAT IS NEW. An F fact from CODE_DUPLICATES stays out as a repetition, every other one joins the card as a new fact. You report only where that is not enough:
   - REFINE: F says the same as E, only more precisely — a narrower restriction, an added condition, an exact number instead of an approximate one. F replaces E on the card; E stays in its history.
   - CONFLICT: F contradicts E — in direction (rises/falls, positive/negative), in a number, in a criterion or in the attribution (who proposed or showed something). Both statements are shown to the student, neither is overwritten; the student decides.
   - DISTINCT: a pair from CODE_DUPLICATES that differs after all. DIFFERENCE names the words in which the two differ; F then joins the card as a fact of its own.
2. ONLY TEXTS AND ANCHORS. You compare the lines of TARGET and NEW with their anchors, nothing else. You add no fact, fill in no value and correct none from your own knowledge: whatever stands in no line does not exist for you.
3. SYSTEMS AND VARIANTS. When E and F state the same thing under different systems or in different variants — the variance once with n in the denominator, once with n − 1; a statistic under two different conventions —, that is a CONFLICT, never a REFINE and never a repetition: both statements stay visible.
4. SILENCE KEEPS THE DECISION OF CODE. Whatever you do not report, code decides. An F fact stands in at most one block, an E fact is refined at most once; NEW names an F identifier, OLD an E identifier, both from the input. When there is nothing to report, output only the SUMMARY block.
5. NOTE is one sentence: in what F is more precise (REFINE) or in what F and E contradict each other (CONFLICT). DIFFERENCE names the distinguishing words of both facts, verbatim from their lines.

AVOID: REFINE where F is only worded differently (that is a repetition, which code decides on); CONFLICT where F only says more than E (that is a REFINE or a new fact); REFINE where a number changes without becoming more precise (that is a CONFLICT); DISTINCT for a pair that does not stand under CODE_DUPLICATES.

Examples of FORM, not content — never reuse:
- good: E4 “Der t-Test setzt gleiche Varianzen voraus”, F2 “Der t-Test für unabhängige Stichproben setzt Varianzhomogenität voraus” → REFINE with NEW F2, OLD E4, NOTE: F2 restricts the assumption to independent samples.
- bad: E1 “Der Median ist robust gegen Ausreißer”, F7 “Der Median ist unempfindlich gegenüber Ausreißern” → REFINE — the same statement in other words; right is to report nothing.
- good: E2 “s² = Σ(x − x̄)² / n”, F5 “s² = Σ(x − x̄)² / (n − 1)” → CONFLICT with NEW F5, OLD E2, NOTE: The two formulas divide by different denominators.
- bad: the same pair as REFINE — F5 is no more precise version of E2 but a different variant.
- good: CODE_DUPLICATES “F3 = E6” with E6 “zweiseitiger Test: α = 0,05” and F3 “einseitiger Test: α = 0,05” → DISTINCT with NEW F3, OLD E6, DIFFERENCE: “einseitiger” versus “zweiseitiger”.

OUTPUT — EXACTLY THIS FORMAT: the REFINE, CONFLICT and DISTINCT blocks (each as often as needed, none is required), then exactly one SUMMARY block. The format rules are rule 7 of the source binding.

===REFINE_START===
NEW: [identifier of a NEW fact, such as F2]
OLD: [identifier of a TARGET fact, such as E4]
NOTE: [one sentence: in what F is more precise]
===REFINE_END===
===CONFLICT_START===
NEW: [identifier of a NEW fact]
OLD: [identifier of a TARGET fact]
NOTE: [one sentence: in what the two contradict each other]
===CONFLICT_END===
===DISTINCT_START===
NEW: [the F identifier of a pair from CODE_DUPLICATES]
OLD: [the E identifier of the same pair]
DIFFERENCE: [the words in which the two differ]
===DISTINCT_END===
===SUMMARY_START===
CHECKED: [number of NEW facts you compared with TARGET]
===SUMMARY_END===`,
};
