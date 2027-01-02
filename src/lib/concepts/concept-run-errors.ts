/**
 * The student-facing text of a failed Konzept-Lernen run (docs/concepts.md §6): the graded
 * batch (`src/lib/grading/concept-batch.ts › runConceptBatch`), the refill
 * (`src/lib/quiz/concept-writer.ts › runQuestionRefill`) and the upload
 * (`src/lib/quiz/concept-upload.ts › runConceptUpload`) send this in their `error` event,
 * never a provider's raw text (a Gemini 400 arrived as a JSON blob in the toast). The raw
 * error stays in BackgroundJob.error and the server log.
 *
 * Pure: no import, so a suite reads it without a database. Errors are told apart by their
 * `name` (the classes live in src/lib/llm/, which this domain does not import): the Abo gate
 * first (its reason can itself say "timed out"), then a timeout, then a provider refusal.
 * "Nothing was charged" is said only when the caller knows it: zero spend, or the refund done.
 */

export type ConceptRunKind = "grade" | "refill" | "upload";
export type ConceptErrorCause = "key" | "abo" | "chatgpt" | "both" | "timeout" | "provider" | "generic";
/** What the run cost the student: nothing, refunded, or not known to be either. */
export type ConceptRunCharge = "none" | "refunded" | "unknown";

const ABO_NAMES = new Set(["SubscriptionOnlyError", "GeminiCliGenerationError"]);
/** src/lib/llm/codex-errors.ts: the ChatGPT subscription; it has no fallback. */
const CHATGPT_NAMES = new Set(["CodexGenerationError"]);
/** src/lib/llm/subscription-pair.ts: „Beide Abos“, and neither could. */
const BOTH_NAMES = new Set(["SubscriptionPairError"]);
/** src/lib/llm/gemini-api-key.ts: no API key is stored, or Google refuses the stored one. */
const KEY_NAMES = new Set(["GeminiApiKeyError"]);
const TIMEOUT_NAMES = new Set(["CallTimeoutError", "AbortError", "TimeoutError"]);
const PROVIDER_NAMES = new Set(["ApiError", "MuseApiError", "ClientError", "ServerError"]);
const TIMEOUT_RE = /timed out|timeout|ETIMEDOUT|DEADLINE_EXCEEDED/i;
const PROVIDER_RE = /"error"\s*:|googleapis\.com|got status:?\s*\d{3}|\b(INVALID_ARGUMENT|PERMISSION_DENIED|RESOURCE_EXHAUSTED|UNAUTHENTICATED|FAILED_PRECONDITION|UNAVAILABLE)\b/;

/** Which kind of failure `err` is, by its name, status and message. */
export function conceptErrorCause(err: unknown): ConceptErrorCause {
  const e = (err && typeof err === "object" ? err : {}) as { name?: unknown; message?: unknown; status?: unknown };
  const name = typeof e.name === "string" ? e.name : "";
  const message = typeof e.message === "string" ? e.message : typeof err === "string" ? err : "";
  if (KEY_NAMES.has(name)) return "key";
  if (ABO_NAMES.has(name)) return "abo";
  if (CHATGPT_NAMES.has(name)) return "chatgpt";
  if (BOTH_NAMES.has(name)) return "both";
  if (TIMEOUT_NAMES.has(name) || TIMEOUT_RE.test(message)) return "timeout";
  if (PROVIDER_NAMES.has(name) || typeof e.status === "number" || PROVIDER_RE.test(message)) return "provider";
  return "generic";
}

const WHAT = {
  grade: { de: "die Bewertung", en: "the grading" },
  refill: { de: "das Schreiben der Fragen", en: "writing the questions" },
  upload: { de: "die Auswertung der Vorlesung", en: "reading the lecture" },
} as const;

const NEXT = {
  grade: { de: "deine Antworten bleiben gespeichert.", en: "your answers are kept." },
  refill: { de: "bitte versuche es später erneut.", en: "please try again later." },
  upload: { de: "bitte lade die Vorlesung erneut hoch.", en: "please upload the lecture again." },
} as const;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One short sentence pair in the request language, e.g. "Der KI-Dienst hat die Bewertung
 * gerade abgelehnt. Es wurde nichts berechnet — deine Antworten bleiben gespeichert."
 */
export function conceptRunErrorMessage(kind: ConceptRunKind, language: string, err: unknown, charge: ConceptRunCharge): string {
  const en = language === "english";
  const what = en ? WHAT[kind].en : WHAT[kind].de;
  const head = {
    key: en
      ? `${capitalize(what)} needs a valid API key — check it in Settings under “AI”.`
      : `Für ${what} fehlt ein gültiger API-Schlüssel — prüfe ihn in den Einstellungen unter „KI“.`,
    abo: en
      ? `The Gemini subscription could not take on ${what} just now — please check the subscription login.`
      : `Das Gemini-Abo konnte ${what} gerade nicht übernehmen — bitte prüfe die Abo-Anmeldung.`,
    chatgpt: en
      ? `The ChatGPT subscription could not take on ${what} just now — check it in Settings under “AI”.`
      : `Das ChatGPT-Abo konnte ${what} gerade nicht übernehmen — prüfe es in den Einstellungen unter „KI“.`,
    both: en
      ? `Neither the Google nor the ChatGPT subscription could take on ${what} just now — check them in Settings under “AI”.`
      : `Weder das Google- noch das ChatGPT-Abo konnte ${what} gerade übernehmen — prüfe sie in den Einstellungen unter „KI“.`,
    timeout: en ? "The AI service did not answer in time." : "Der KI-Dienst hat nicht rechtzeitig geantwortet.",
    provider: en ? `The AI service just rejected ${what}.` : `Der KI-Dienst hat ${what} gerade abgelehnt.`,
    generic: en ? `${capitalize(what)} failed.` : `${capitalize(what)} ist fehlgeschlagen.`,
  }[conceptErrorCause(err)];
  const next = en ? NEXT[kind].en : NEXT[kind].de;
  const cost = charge === "none"
    ? (en ? "Nothing was charged" : "Es wurde nichts berechnet")
    : charge === "refunded"
      ? (en ? "The credits spent were refunded" : "Die verbrauchten Credits wurden erstattet")
      : "";
  return `${head} ${cost ? `${cost} — ${next}` : capitalize(next)}`;
}
