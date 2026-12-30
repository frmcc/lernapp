// prompts · SPECIAL_SHEET_NOTES — per-language sheet notes ({german, english}) interpolated by three grade prompts
// imported by src/lib/prompts/grade-{retry-quiz-fail,mastery-quiz,comprehension-quiz}.prompt.ts; pinned by test:snapshot
/**
 * The NOTES line the three special sheets open with — mastery, comprehension
 * and repeat, in both languages.
 *
 * It is a constant rather than three more literals because the sheet is
 * written TWICE: the one-shot prompts below print it as part of their output
 * template, and `assembleSpecialQuiz` (src/lib/quiz/quiz-generators5.ts, grant
 * `generators5`) builds the same sheet in code. The two copies drifted once
 * already — the ensemble kept "Beantworte alle Fragen handschriftlich" long
 * after the prompts had dropped it, so under the grant the examiners and the
 * tutor read a sheet that told the student to write by hand while every other
 * sheet did not. Both sides now read these strings.
 */
export const SPECIAL_SHEET_NOTES = {
  german: {
    mastery: "Beantworte alle Fragen in eigenen Worten und ohne im Skript nachzuschlagen. Zeige, dass du das Thema auch nach langer Zeit noch aktiv abrufen, anwenden und vernetzen kannst.",
    comprehension: "Beantworte alle Fragen in eigenen Worten und ohne im Skript nachzuschlagen. Dieser Check misst dein tatsächliches Verständnis — das Ergebnis verändert deinen Wiederholungs-Zeitplan nicht.",
    repeat: "Beantworte alle Fragen in eigenen Worten und ohne im Skript nachzuschlagen. Achte besonders auf die Aspekte, die beim letzten Mal unklar waren.",
  },
  english: {
    mastery: "Answer all questions in your own words and without looking anything up in your lecture notes. Show that you can still actively recall, apply, and connect the topic even after a long time.",
    comprehension: "Answer all questions in your own words and without looking anything up in your lecture notes. This check measures your actual understanding — the result does not change your repetition schedule.",
    repeat: "Answer all questions in your own words and without looking anything up in your lecture notes. Pay particular attention to the aspects that were unclear last time.",
  },
} as const;
