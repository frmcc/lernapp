/**
 * The ONE progress-message convention the client reads back as state.
 *
 * Progress travels as plain strings (every pipeline wraps and forwards
 * `(message) => …`), so a module's "queued at the Gemini-Abo gate" state has
 * no field of its own. It is expressed as a message that starts with one of
 * these prefixes — written by gemini-retry.ts, recognised by the dashboard's
 * task queue (src/components/jobs/TaskQueuePanel.tsx › TaskQueuePanel). Pure and dependency-free on purpose: the client bundle
 * imports it too.
 */

const QUEUED_PREFIX = {
  german: "Wartet auf das Gemini-Abo",
  english: "Waiting for the Gemini subscription",
} as const;

/** The status line for a call that is queued behind another session on the
 *  same subscription account (src/lib/llm/gemini-cli-agent.ts, per-login gate). */
export function queuedMessage(language: string | undefined, login: string | null, stepLabel: string): string {
  const en = language === "english";
  const who = login ? ` · ${login}` : "";
  return en
    ? `${QUEUED_PREFIX.english}${who} — busy with another call right now (${stepLabel})…`
    : `${QUEUED_PREFIX.german}${who} — gerade mit einem anderen Aufruf belegt (${stepLabel})…`;
}

export function isQueuedMessage(message: string | null | undefined): boolean {
  return !!message && (message.startsWith(QUEUED_PREFIX.german) || message.startsWith(QUEUED_PREFIX.english));
}
