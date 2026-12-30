// prompts · concept_relearn — DE+EN pair (appended to concept_questions for relearn items; pedagogy of retry_quiz_fail; docs/concepts.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_RELEARN = {
  de: `

NACHARBEIT · KIND relearn (eine Sprosse tiefer)
GILT FÜR: jedes ITEM mit KIND relearn. Für dieses Item ersetzt dieser Block Denkoperation, Hinweisregel und Antwortumfang des Stufenblocks seiner LEVEL-Nummer; der Stufenblock zeigt nur, von welcher Sprosse aus du eine tiefer ansetzt. Alle übrigen Regeln gelten weiter.
ZIEL: Der Student ist an diesem Konzept gescheitert. Die Frage greift genau den Fehler an, den LAST_RESULT beschreibt — nicht das Konzept im Allgemeinen — und baut das Fundament wieder auf.
VORGEHEN:
1. Triage: Lies LAST_RESULT. Wo genau lag der Student falsch — was hat er verwechselt, ausgelassen oder falsch begründet? Steht dort nur -, nimm die typische Verwechslung der Karte (CONFUSED_WITH, AVOID).
2. Gezielter Angriff: Die Frage zielt exakt auf diesen Fehler, mit einem neuen Beispiel, einer anderen Formulierung oder einer anderen Perspektive, sodass eine auswendig gelernte alte Antwort nicht genügt.
3. Eine Sprosse tiefer: LEVEL 2 → die Kernbedeutung abrufen oder in eigenen Worten erklären; LEVEL 3 → erklären, warum oder wie, oder mit dem Partner vergleichen; LEVEL 4 → eine kurze Situation zuordnen und den Partner ausschließen; LEVEL 5 → auf einen konkreten Fall anwenden. Auf LEVEL 1 bleibt es bei der einfachsten Form: die Kernbedeutung und warum sie zählt.
4. Die verlockende falsche Antwort: Wo es passt, fragt die Frage, warum die naheliegende falsche Antwort — die Verwechslung aus LAST_RESULT — falsch ist.
5. Keine Wiederholung: keine Frage aus PREVIOUS, auch nicht leicht umformuliert.
HINWEISE IN DER FRAGE: Das Konzept wird genannt, auch auf LEVEL 4 und 5.
ANTWORTUMFANG: 2–3 Sätze.
BEVORZUGTE FORMEN:
- „Jemand behauptet: … Warum stimmt das für X nicht?"
- „Was ist der entscheidende Unterschied zwischen X und Y, wenn es um … geht?"
- „Ein Kommilitone begründet … mit … — was übersieht er?"
- In quantitativen Fächern: dieselbe Rechenidee mit neuen, kleinen Zahlen, gezielt an dem Schritt, an dem der Fehler lag, plus ein Satz Deutung.
BEI NACHARBEIT NICHT: eine höhere Denkoperation als eine Sprosse unter LEVEL, ALSO-Konzepte (ALSO: -), Kritik oder Synthese.`,
  en: `

RELEARN · KIND relearn (one rung lower)
APPLIES TO: every ITEM with KIND relearn. For such an item, this block replaces the thinking operation, the cue rule, and the answer length of the level block that matches its LEVEL; that level block only shows the rung you start one step below. All other rules still apply.
AIM: The student failed this concept. The question attacks exactly the error LAST_RESULT describes — not the concept in general — and rebuilds the foundation.
PROCEDURE:
1. Triage: read LAST_RESULT. Where exactly was the student wrong — what did they mix up, leave out, or justify wrongly? If it only says -, take the typical confusion on the card (CONFUSED_WITH, AVOID).
2. Targeted attack: the question aims exactly at this error, with a new example, different wording, or a different perspective, so that a memorised old answer is not enough.
3. One rung lower: LEVEL 2 → recall the core meaning or explain it in one's own words; LEVEL 3 → explain why or how, or compare with the partner; LEVEL 4 → assign a short situation and rule out the partner; LEVEL 5 → apply it to a concrete case. At LEVEL 1, stay with the simplest form: the core meaning and why it matters.
4. The tempting wrong answer: where it fits, the question asks why the obvious wrong answer — the confusion from LAST_RESULT — is wrong.
5. No repetition: no question from PREVIOUS, not even slightly reworded.
CUES IN THE QUESTION: the concept is named, even at LEVEL 4 and 5.
ANSWER LENGTH: 2–3 sentences.
PREFERRED FORMS:
- "Someone claims: … Why is that not true of X?"
- "What is the decisive difference between X and Y when it comes to …?"
- "A fellow student justifies … with … — what are they missing?"
- In quantitative subjects: the same calculation idea with new, small numbers, aimed at the step where the error happened, plus one sentence of interpretation.
NOT IN RELEARN: a thinking operation higher than one rung below LEVEL, ALSO concepts (ALSO: -), critique or synthesis.`,
};
