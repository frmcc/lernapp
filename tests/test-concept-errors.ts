// @suite conceptbatch
/**
 * Konzept-Lernen (v2) run errors — the student-facing text of a failed batch, refill or upload
 * (`src/lib/concepts/concept-run-errors.ts › conceptRunErrorMessage`). Third file of
 * `npm run test:conceptbatch`. Pure: no model call, no query (the llm error classes are
 * imported from their real modules, with the database pointed at memory first).
 *
 * Pinned:
 *   1. the real error classes land in their cause: the Abo gate (even when its reason says
 *      "timed out"), a timeout, a provider refusal (the Gemini 400 JSON the owner saw in the
 *      toast), anything else generic;
 *   2. the sentences in both languages, "nothing was charged" only when the caller says so;
 *   3. no message ever carries the provider's raw text.
 */

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  // Set BEFORE the first import: src/lib/db.ts picks its adapter at module load (never queried here).
  process.env.DATABASE_URL = "file::memory:";
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  const { conceptErrorCause, conceptRunErrorMessage } = await import("../src/lib/concepts/concept-run-errors");
  const { SubscriptionOnlyError } = await import("../src/lib/llm/gemini-retry");
  const { GeminiCliGenerationError } = await import("../src/lib/llm/gemini-cli-runtime");
  const { CallTimeoutError } = await import("../src/lib/llm/gemini-file-transport");
  const { MuseApiError } = await import("../src/lib/llm/muse-api");
  const { ApiError } = await import("@google/genai");

  const RAW_400 = '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo"}]}}';

  console.log("1. causes");
  {
    check("SubscriptionOnlyError → abo", conceptErrorCause(new SubscriptionOnlyError("concept_grade", "quota")) === "abo");
    check("…even when its reason says it timed out", conceptErrorCause(new SubscriptionOnlyError("concept_grade", "subscription call failed (timed out)")) === "abo");
    check("GeminiCliGenerationError → abo", conceptErrorCause(new GeminiCliGenerationError("agy exited 1")) === "abo");
    check("CallTimeoutError → timeout", conceptErrorCause(new CallTimeoutError("concept_grade", 180_000)) === "timeout");
    check("an AbortError → timeout", conceptErrorCause(Object.assign(new Error("aborted"), { name: "AbortError" })) === "timeout");
    check("the SDK's ApiError (400) → provider", conceptErrorCause(new ApiError({ message: RAW_400, status: 400 })) === "provider");
    check("a plain Error carrying the provider's JSON → provider", conceptErrorCause(new Error(RAW_400)) === "provider");
    check("MuseApiError → provider", conceptErrorCause(new MuseApiError("rate limited", { status: 429 })) === "provider");
    check("a database failure → generic", conceptErrorCause(new Error("SQLITE_BUSY: database is locked")) === "generic");
    check("a thrown string → generic", conceptErrorCause("boom") === "generic");
    check("null → generic", conceptErrorCause(null) === "generic");
  }

  console.log("2. sentences");
  {
    const rejected = new ApiError({ message: RAW_400, status: 400 });
    const de = conceptRunErrorMessage("grade", "german", rejected, "none");
    check("grade · provider · nothing charged (DE)",
      de === "Der KI-Dienst hat die Bewertung gerade abgelehnt. Es wurde nichts berechnet — deine Antworten bleiben gespeichert.", de);
    const en = conceptRunErrorMessage("grade", "english", rejected, "none");
    check("grade · provider · nothing charged (EN)", en === "The AI service just rejected the grading. Nothing was charged — your answers are kept.", en);
    const refunded = conceptRunErrorMessage("grade", "german", rejected, "refunded");
    check("refunded says so", refunded === "Der KI-Dienst hat die Bewertung gerade abgelehnt. Die verbrauchten Credits wurden erstattet — deine Antworten bleiben gespeichert.", refunded);
    const unknown = conceptRunErrorMessage("grade", "german", rejected, "unknown");
    check("an unknown charge claims nothing", unknown === "Der KI-Dienst hat die Bewertung gerade abgelehnt. Deine Antworten bleiben gespeichert.", unknown);
    const abo = conceptRunErrorMessage("grade", "german", new SubscriptionOnlyError("concept_grade", "stale token"), "none");
    check("Abo (DE) points at the login", abo.startsWith("Das Gemini-Abo konnte die Bewertung gerade nicht übernehmen") && abo.includes("Abo-Anmeldung"), abo);
    const aboEn = conceptRunErrorMessage("refill", "english", new GeminiCliGenerationError("login expired"), "none");
    check("Abo (EN) names the run", aboEn === "The Gemini subscription could not take on writing the questions just now — please check the subscription login. Nothing was charged — please try again later.", aboEn);
    const timeout = conceptRunErrorMessage("upload", "german", new CallTimeoutError("concept_inventory", 180_000), "none");
    check("timeout · upload (DE)", timeout === "Der KI-Dienst hat nicht rechtzeitig geantwortet. Es wurde nichts berechnet — bitte lade die Vorlesung erneut hoch.", timeout);
    const generic = conceptRunErrorMessage("upload", "english", new Error("concept inventory: no CONCEPT block could be parsed"), "unknown");
    check("generic · upload (EN)", generic === "Reading the lecture failed. Please upload the lecture again.", generic);
    const refill = conceptRunErrorMessage("refill", "german", new Error("SQLITE_BUSY"), "unknown");
    check("generic · refill (DE)", refill === "Das Schreiben der Fragen ist fehlgeschlagen. Bitte versuche es später erneut.", refill);
    check("anything but \"english\" reads German", conceptRunErrorMessage("grade", "", rejected, "none") === de);
  }

  console.log("3. never the raw text");
  {
    const raws = [RAW_400, "got status: 503 Service Unavailable. {\"error\":{\"status\":\"UNAVAILABLE\"}}", "SQLITE_BUSY: database is locked", "agy exited with code 1: token expired"];
    const leaks: string[] = [];
    for (const kind of ["grade", "refill", "upload"] as const) {
      for (const language of ["german", "english"]) {
        for (const raw of raws) {
          for (const charge of ["none", "refunded", "unknown"] as const) {
            const m = conceptRunErrorMessage(kind, language, new Error(raw), charge);
            if (m.includes("{") || m.includes("status") || m.includes("SQLITE") || m.includes("agy") || m.length > 200) leaks.push(m);
          }
        }
      }
    }
    check("no message carries JSON, a status, a log token or runs past 200 characters", leaks.length === 0, leaks[0]);
  }

  console.log(failures === 0 ? "\nAll concept run-error checks passed." : `\n${failures} check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
