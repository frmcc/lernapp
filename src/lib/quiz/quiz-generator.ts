// The upload intake's shared shapes: the accepted languages, one uploaded file on disk, and the
// temp-file cleanup. Konzept-Lernen's upload routes and runners use them (src/app/api/concepts/upload/route.ts,
// src/lib/quiz/concept-upload.ts, src/lib/quiz/concept-team-*.ts, src/lib/team/team-intake.ts).
// The file once held v1's one-module pipeline (runQuizGeneration: blueprint, quiz 1, tutor and podcast
// prompts); v1 was removed on 2026-11-29 (docs/decisions.md), its code is `git show v1-final:src/lib/quiz/quiz-generator.ts`.
import fs from "fs/promises";

/** The upload form's language field: the allow-list (`"englisch"` passes it but selects German,
 *  src/lib/prompts/AGENTS.md › "Language quirks"). */
export const ALLOWED_LANGUAGES = ["german", "english", "deutsch", "englisch"];

/** One uploaded file as the route wrote it to a temp path: its name, path, MIME type and its bytes as base64. */
export interface QuizGenerationFile {
  name?: string;
  path: string;
  mimeType: string;
  base64?: string;
}

/** Deletes the route's temp files; a file already gone (or never written) is fine. */
export async function cleanupTempFiles(filePaths: QuizGenerationFile[]) {
  for (const fileInfo of filePaths) {
    try {
      await fs.unlink(fileInfo.path);
    } catch {
      // Already gone (or never written) — nothing to do.
    }
  }
}
