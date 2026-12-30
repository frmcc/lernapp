/**
 * The drainer's quota pause (docs/concepts-team.md › "Drainer"; suites teampolicy, teamdrain): when background calls may
 * start while an Abo quota is out, and where a quota park moves the pause. Pure — the drainer (`src/lib/team/team-drain.ts`)
 * reads `ConceptDrainer.quotaPauseUntil`, counts its quota parks and writes the pause back, only ever later.
 *
 * [P9h3, R5] Run 8's item preview (2026-10-03) met the Abo's individual quota: 35 failed calls on 12 tasks from 05:48 to
 * 06:07 UTC, 34 of them „Your AI credits balance is too low to continue“ (no reset named) and one „Individual quota reached …
 * Resets in 2h3m18s“ (05:55:13); the window reset at 07:58:31. Under P9h2 a task that only saw the credits text waited 15 min,
 * 60 min, then for the next night (02:00 Berlin, ≈ 16 h after the reset), and the pause took the latest park's own time, so a
 * later 15-min park could shorten a named reset. Now:
 *   - the pause never moves earlier (pause = max(pause, until)), and a quota failure that names its reset raises it at once;
 *   - a pause that has passed stays on the drainer row until a call is served: until then ONE background call probes at a
 *     time (`quotaHold`), a failed probe sets the next one `QUOTA_REPROBE_MS` later (`pauseAfterQuotaPark`), and a served
 *     call ends the pause and releases the quota parks;
 *   - past the 15/60-min ladder a reset-less quota park waits `QUOTA_REPROBE_MS`, not for the night
 *     (`src/lib/concepts/concept-team-policy.ts › parkUntil`).
 * Interactive work (class 0) is never held: it still tries on its own park ladder, as under the pause before.
 * [P9i2] `QUOTA_REPROBE_MS` lives in `src/lib/llm/gemini-cli-quota-text.ts`: the one 30-min constant, also the bench of a
 * login whose quota text names no reset (O1).
 */
import { QUOTA_REPROBE_MS } from "@/lib/llm/gemini-cli-quota-text";

/** [P9h3, R5] The pause has passed but no call was served since (the row is still set): background work goes one probe at
 *  a time. Null — no pause row — never probes. */
export function quotaProbing(pauseUntilMs: number | null, nowMs: number): boolean {
  return pauseUntilMs !== null && pauseUntilMs <= nowMs;
}

/**
 * [P9h3, R5] Does the quota pause hold a background call now (`LaneContext.quotaPaused`)? While `quotaPauseUntil` lies
 * ahead, every background call waits; once it has passed, one probe goes at a time: `probeInFlight` = a background call
 * this slice started while probing is still running. Run 8 at width 6 would otherwise have sent five calls into the
 * outage at every expiry.
 */
export function quotaHold(pauseUntilMs: number | null, nowMs: number, probeInFlight: boolean): boolean {
  return pauseUntilMs !== null && (pauseUntilMs > nowMs || probeInFlight);
}

/**
 * [P9h3, R5] Where one quota park moves the pause; null: it stays. Probing (`quotaProbing`): the failed probe sets the
 * next one `QUOTA_REPROBE_MS` on. Otherwise the second quota park within the drainer's window (`parksInWindow`, this one
 * counted) pauses until this park's own time `untilMs` (P2's rule). Never earlier than the pause already holds, so a reset
 * named before („Resets in 2h3m18s“) outlasts the 15-min parks after it.
 */
export function pauseAfterQuotaPark(pauseUntilMs: number | null, untilMs: number, parksInWindow: number, nowMs: number): number | null {
  const next = quotaProbing(pauseUntilMs, nowMs) ? nowMs + QUOTA_REPROBE_MS : parksInWindow >= 2 ? untilMs : null;
  return next !== null && (pauseUntilMs === null || next > pauseUntilMs) ? next : null;
}

/** [P9h3, R5] Did an executed task's call reach the model — a reply came back (parsed, or unreadable even after the
 *  format reminder)? Such a call ends a pause that has passed. A thrown call (quota, cut-off, timeout …) did not. */
export function callServed(res: { calls: number; failure: string | null }): boolean {
  return res.calls > 0 && (res.failure === null || res.failure === "parse_miss");
}
