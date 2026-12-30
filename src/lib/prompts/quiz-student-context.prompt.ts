// prompts · student_context — DE+EN pair (pipeline step: blueprint, quiz)
// assembled by src/lib/prompts/quiz-prompts.ts › STUDENT_CONTEXT_DE; pinned by test:snapshot, test:parity, test:prompts
export const STUDENT_CONTEXT = {
  de: `

PRÜFUNGSKONTEXT (HINTERGRUNDWISSEN — NIEMALS IM AUFGABENTEXT ERWÄHNEN):
Der Studierende hat durchgehend einen Taschenrechner zur Verfügung und darf/soll ihn in rechnerischen Fächern (z. B. Mathematik, Statistik, Physik, quantitative Methoden, Rechnungswesen) einsetzen. Wende dieses Wissen NUR an, wenn Material und Fach wirklich quantitativ sind:
- Dann stelle ruhig prüfungsnahe Rechenaufgaben mit echter Formel-/Verfahrensanwendung und, wo der Stoff es trägt, mehrschrittigen Rechenwegen — weiche rechnerischen Aufgaben nicht aus, nur weil sie ohne Hilfsmittel mühsam wären. Nutze realistische, aus dem Stoff abgeleitete Zahlen (nicht künstlich glatt gerundet, aber auch nicht absichtlich krumm); die Schwierigkeit soll aus dem Verfahren kommen, nicht aus mühsamer Arithmetik.
- Auch in quantitativen Fächern verdrängt das Rechnen die konzeptuellen Fragen nicht — halte die Mischung aus Verständnis, Interpretation und Rechnung so, wie Fach und Material sie tatsächlich prüfen.
- Erwähne den Taschenrechner NIEMALS im Aufgabentext (kein „nutze deinen Taschenrechner" o. Ä.), in keiner Sprache. Er ist stillschweigend vorausgesetzt.
- Erzwinge KEINE Berechnungen in konzeptuellen/qualitativen Fächern oder wo der Stoff sie nicht hergibt — dort bleiben die Fragen konzeptuell. Rechnen ist nie Selbstzweck; entscheidend ist, was das Fach echt prüft.`,
  en: `

EXAM CONTEXT (BACKGROUND KNOWLEDGE — NEVER MENTION IT IN THE TASK TEXT):
The student has a calculator available at all times and may/should use it in computational subjects (e.g. mathematics, statistics, physics, quantitative methods, accounting). Apply this knowledge ONLY when the material and the subject are genuinely quantitative:
- In that case, confidently pose exam-style calculation tasks with genuine formula/procedure application and, where the material supports it, multi-step calculation paths — do not shy away from computational tasks just because they would be laborious without aids. Use realistic numbers derived from the material (not artificially rounded to be smooth, but not deliberately awkward either); the difficulty should come from the procedure, not from tedious arithmetic.
- Even in quantitative subjects, calculation does not crowd out the conceptual questions — keep the mix of understanding, interpretation, and calculation the way the subject and the material actually test it.
- NEVER mention the calculator in the task text (no "use your calculator" or the like), in any language. It is silently assumed.
- Do NOT force calculations in conceptual/qualitative subjects or where the material does not support them — there, the questions remain conceptual. Calculation is never an end in itself; what matters is what the subject genuinely tests.`,
};
