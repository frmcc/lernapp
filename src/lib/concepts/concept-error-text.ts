/**
 * What a student may read of a failed Konzept-Lernen team run or task (SEC-03, docs/concepts-team-upload.md):
 * `ConceptRun.error` and `ConceptTask.error` hold internal text — a reduce exception with server paths
 * and code frames that `concept-team-runs.ts › settleRun` copies in, `no_units`, a German task reason —
 * and never reach a client as stored. What does: a known reason's sentence in his language, the user
 * texts an import's intake stores (`src/lib/team/team-intake.ts › IMPORT_NEEDS_PDF`, a source refusal of
 * `concept-page-model.ts › sourceRefusalText`, either optionally „<file>: “-prefixed as
 * `src/lib/quiz/concept-team-intake.ts › TeamUploadRefusal` writes it) in his language, and for anything
 * else one generic phrase. `concept-team-policy.ts › taskErrorText` maps every stored error through here
 * (the team-runs view, the upload stream, the library's rebuild line).
 *
 * Pure and import-free; English for "english", German for any other UI language.
 */

/** One text in both UI languages. */
interface UserText { de: string; en: string }

/** Why a file is refused before any spend (`concept-page-model.ts › SourceRefusal`; the keys are its
 *  `SourceRefusalCode`): `format` answers 415, the rest 422. */
export const SOURCE_REFUSAL_TEXT: Readonly<Record<"format" | "scan" | "empty" | "unreadable" | "encrypted", UserText>> = {
  format: { de: "Für Konzept-Lernen bitte als PDF hochladen (Word geht auch).", en: "For Konzept-Lernen please upload a PDF (Word works too)." },
  scan: { de: "Diese PDF hat keine Textebene (Scan) — bitte eine PDF mit Text hochladen", en: "This PDF has no text layer (scan) — please upload a PDF with text" },
  empty: { de: "In dieser Datei steht kein Text — bitte die Vorlesung als PDF mit Text hochladen.", en: "This file contains no text — please upload the lecture as a PDF with text." },
  unreadable: { de: "Diese Datei ließ sich nicht lesen — bitte neu als PDF exportieren und hochladen.", en: "This file could not be read — please export it as a PDF again and upload it." },
  encrypted: { de: "Diese PDF ist geschützt — bitte über ‚Drucken → Als PDF sichern‘ neu speichern und hochladen.", en: "This PDF is protected — please re-save it via 'Print → Save as PDF' and upload it again." },
};

/** A Nachbauen whose archived original is no PDF or Word file, or whose archive lost a file: the
 *  run's error in its language — a copy of `src/lib/team/team-intake.ts › IMPORT_NEEDS_PDF` (this
 *  domain never imports team; tests/test-concept-library.ts pins the two equal). */
export const NEEDS_PDF_TEXT = { de: "Für Nachbauen bitte als PDF neu hochladen", en: "To rebuild it, upload it again as a PDF" } as const;

/** What any other stored error reads as: never its text. */
export const RUN_ERROR_GENERIC = { de: "unerwarteter Fehler", en: "unexpected error" } as const;

/** The texts an intake stores for him to read, in either language. */
const USER_TEXTS: readonly UserText[] = [NEEDS_PDF_TEXT, ...Object.values(SOURCE_REFUSAL_TEXT)];
/** A „<file>: “ prefix names a file: one line of at most this many characters (a file name's limit). */
const FILE_NAME_MAX = 255;
/** No line break or other control character (a stack trace's frames, a code frame). */
const oneLine = (s: string) => ![...s].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

const inLanguage = (t: UserText, language: string) => (language === "english" ? t.en : t.de);

/**
 * The needs-PDF text or a source refusal as stored in either language — alone, or after a
 * „<file>: “ prefix naming one file (one line, at most `FILE_NAME_MAX` characters) — as the same
 * text in `language`, the prefix kept. Null for anything else (nothing stored included).
 */
export function userRunText(stored: string | null, language: string): string | null {
  if (!stored) return null;
  for (const t of USER_TEXTS) {
    for (const said of [t.de, t.en]) {
      if (stored === said) return inLanguage(t, language);
      if (!stored.endsWith(`: ${said}`)) continue;
      const file = stored.slice(0, stored.length - said.length - 2);
      if (file.trim() && file.length <= FILE_NAME_MAX && oneLine(file)) return `${file}: ${inLanguage(t, language)}`;
    }
  }
  return null;
}

/**
 * A stored run or task error as he may read it: nothing stored (null, "") → null; a `known` value
 * (its German or its English text, matched exactly) → that key's text in `language` (the other
 * language's where one is missing); the needs-PDF text or a refusal (`userRunText`) → in `language`;
 * anything else → `RUN_ERROR_GENERIC` in `language`, never the stored text.
 */
export function runErrorText(
  stored: string | null,
  language: string,
  known: { de: Readonly<Record<string, string>>; en: Readonly<Record<string, string>> },
): string | null {
  if (!stored) return null;
  const keys = new Set([...Object.keys(known.de), ...Object.keys(known.en)]);
  for (const k of keys) {
    const de: string | undefined = known.de[k], en: string | undefined = known.en[k];
    if (stored === de || stored === en) return language === "english" ? en ?? de ?? null : de ?? en ?? null;
  }
  return userRunText(stored, language) ?? inLanguage(RUN_ERROR_GENERIC, language);
}
