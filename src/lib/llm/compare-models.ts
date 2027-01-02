// The shape of one served model call as a lane records it (src/lib/llm/compare-lanes.ts): what was asked for, what
// served it, on which provider and login. Born as comparison mode's model list and run summaries; that mode left with
// v1 on 2026-11-29 (docs/decisions.md), the dispatcher (src/lib/llm/gemini-retry.ts) still reports each call this way.

/** The four providers a step can be served by. */
export type CompareProvider = "api" | "abo" | "codex" | "muse";

/** One model call inside a lane, as the dispatcher saw it served
 *  (src/lib/llm/compare-lanes.ts › noteLaneCall). */
export interface LaneCall {
  /** The dispatcher's step label ("Kern-Karten", "Bewertung", …). */
  step: string;
  /** The model the step asked for. */
  requested: string;
  /** What served it: the API model, the Abo selection agy was given, or the Muse id.
   *  Differs in provider from `requested` exactly when the call fell back. */
  served: string;
  provider: CompareProvider;
  /** Abo only, and only with more than one login: the Google account. */
  login?: string;
}
