// The Konzept NotebookLM sweep's words (owner, 2026-10-28; TEXT, say, reasonOf, AUTH_TEXTS): every user-facing text a
// ConceptNotebook row can carry, German and English, the Berlin clock time they name, and a short reason from any error.
// Callers: src/lib/quiz/concept-nlm-sweep.ts, api/admin/notebooklm (AUTH_TEXTS); the Bibliothek shows these texts as
// they are (`ConceptNotebookView.error`).
import { NOTEBOOK_POLICY } from "@/lib/concepts/concept-notebook-store";
import { NlmHttpError } from "@/lib/notebooklm/nlm-notebook-ops";

const STALE_DAYS = Math.round(NOTEBOOK_POLICY.staleAfterMs / 86_400_000);

/** HH:MM on the Berlin clock (the owner's), in the user's language. */
const at = (d: Date, en: boolean) =>
  d.toLocaleTimeString(en ? "en-GB" : "de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });

/** Every user-facing text a row can carry, both languages. */
export const TEXT = {
  quota: (d: Date, en: boolean) => (en ? `NotebookLM quota used up — next try from ${at(d, en)}` : `NotebookLM-Kontingent erschöpft — neuer Versuch ab ${at(d, en)}`),
  retry: (d: Date, en: boolean) => (en ? `Failed — next try from ${at(d, en)}` : `Fehlgeschlagen — neuer Versuch ab ${at(d, en)}`),
  failed: (why: string, en: boolean) => (en ? `Failed: ${why}` : `Fehlgeschlagen: ${why}`),
  renderFailed: (why: string, en: boolean) => (en ? `Video failed: ${why}` : `Video fehlgeschlagen: ${why}`),
  partial: (n: number, m: number, en: boolean) => (en ? `${n} of ${m} files could not be loaded` : `${n} von ${m} Dateien konnten nicht geladen werden`),
  auth: { de: "NotebookLM-Anmeldung abgelaufen — ein Admin erneuert sie unter Einstellungen › Erweitert", en: "NotebookLM sign-in expired — an admin renews it in Settings › Advanced" },
  limit: { de: "NotebookLM-Notebook-Limit erreicht — alte Notebooks löschen", en: "NotebookLM notebook limit reached — delete old notebooks" },
  stale: { de: `Nach ${STALE_DAYS} Tagen ohne Erfolg abgebrochen`, en: `Given up after ${STALE_DAYS} days without success` },
  gone: { de: "Konzept nicht mehr vorhanden", en: "Concept no longer exists" },
  noFile: { de: "Keine Datei zur Vorlesung gefunden", en: "No file found for this lecture" },
  unreadable: { de: "NotebookLM konnte die PDF nicht verarbeiten", en: "NotebookLM could not process the PDF" },
  noSources: { de: "Das Notebook hat keine Quelle mehr", en: "The notebook has no source left" },
  unchecked: { de: "Video gestartet — Fertigstellung nicht prüfbar", en: "Video started — completion cannot be checked" },
  noFinish: { de: "Kein Abschluss gemeldet — bitte im Notebook nachsehen", en: "No completion reported — please check the notebook" },
  dropped: { de: "NotebookLM hat das Video verworfen", en: "NotebookLM dropped the video" },
  noService: { de: "NotebookLM ist hier nicht eingerichtet", en: "NotebookLM is not set up here" },
  // a lecture brief ([owner, 2026-11-29]): its direction (one team call) and its render, video or audio
  noDesign: { de: "Die Regie für den Brief ist nicht gelungen — „nochmal“ versucht es neu", en: "The brief's direction did not work — “retry” tries again" },
  briefFailed: (why: string, en: boolean) => (en ? `Brief failed: ${why}` : `Brief fehlgeschlagen: ${why}`),
  briefUnchecked: { de: "Brief gestartet — Fertigstellung nicht prüfbar", en: "Brief started — completion cannot be checked" },
  briefDropped: { de: "NotebookLM hat den Brief verworfen", en: "NotebookLM dropped the brief" },
  briefFormat: { de: "NotebookLM hat das Kurzformat abgelehnt — kein Brief erstellt", en: "NotebookLM refused the short format — no brief made" },
};

/** Every wording a sign-in deferral was ever written with (TEXT.auth now, the first one of 2026-10-28 before), both
 *  languages: what `src/lib/concepts/concept-notebook-store.ts › wakeAuthPaused` matches after a re-login. That domain
 *  may not import this one (ST-graph), so api/admin/notebooklm hands these over. */
export const AUTH_TEXTS: readonly string[] = [
  TEXT.auth.de, TEXT.auth.en,
  "NotebookLM-Anmeldung abgelaufen — ein Admin muss sie erneuern", "NotebookLM sign-in expired — an admin has to renew it",
];

/** A fixed text in both languages. */
export type Pair = { de: string; en: string };
export const say = (t: Pair, en: boolean) => (en ? t.en : t.de);

/** A short, user-readable reason from any error: the wrapper's `detail`, else the message, cut to 100 characters. */
export function reasonOf(e: unknown, en: boolean): string {
  if (e instanceof NlmHttpError) return e.status ? `HTTP ${e.status}` : en ? "NotebookLM does not answer" : "NotebookLM antwortet nicht";
  const msg = e instanceof Error ? e.message : String(e);
  const brace = msg.indexOf("{");
  let detail = "";
  try { detail = brace < 0 ? "" : String((JSON.parse(msg.slice(brace)) as { detail?: unknown }).detail ?? ""); } catch { /* not JSON */ }
  const text = (detail || msg.replace(/^Failed to [^:]+:\s*/, "")).replace(/\s+/g, " ").trim();
  return text.length > 100 ? `${text.slice(0, 99)}…` : text || (en ? "unknown" : "unbekannt");
}
