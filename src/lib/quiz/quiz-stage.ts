/**
 * One part of a Gemini request's `contents`, as every Konzept-Lernen caller builds it: text, inline bytes or an
 * uploaded file's URI (src/lib/quiz/concept-*.ts, src/lib/grading/concept-*.ts).
 *
 * The file once held v1's quiz stage (`generateQuizStage`: quiz 1 at upload and the PASS follow-ups, one call or two
 * with the `ledgerStep` grant); v1 was removed on 2026-11-29 (docs/decisions.md), its code is
 * `git show v1-final:src/lib/quiz/quiz-stage.ts`.
 */
export type QuizPart =
  | { text: string }
  | { inlineData: { data: string; mimeType: string } }
  | { fileData: { fileUri: string; mimeType: string } };
