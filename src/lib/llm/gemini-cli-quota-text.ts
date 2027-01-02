// The Gemini-Abo's quota texts: one pure reader for the login bench and the team engine's failure classes.
/**
 * [P9i2] agy answers a spent quota with a text, and two places act on it: the dispatcher benches the
 * login that said it (`src/lib/llm/gemini-cli-logins.ts › loginQuotaBenchUntil`, K1/O1), and the team
 * engine classifies the failure and parks the task until the reset it names
 * (`src/lib/concepts/concept-team-policy.ts › classifyFailure`, `› quotaResetAt`, K2). Both import this
 * one file, so they can never read the same text two ways. Pure, no imports: the policy stays db-free.
 *
 * A failover's text names every login it tried, one line each: „every Gemini-Abo login failed — <login>:
 * <reason> | <login>: <reason>“ (`src/lib/llm/gemini-cli-agent.ts › geminiCliGenerate`), or the flash
 * floor's `src/lib/llm/gemini-cli-catalogue.ts › floorFailures`. Read as one text, its first quota word
 * decided: the 2026-10-03 probe parked [A weekly quota | B empty reply] 98 h, and a cut at 200 chars kept
 * only A's line of [A weekly | B 5-h window] (98 h, not 2.09 h). `loginLines` hands each line back.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** [P9h2, K8] agy's „Your AI credits balance is too low to continue“ is the Abo's empty overage: run 8's item
 *  preview made 35 failed calls on 12 tasks, 34 of them on it, each retried as transient, then „Individual quota reached“. */
export const QUOTA_WORDS = ["quota", "exhausted", "429", "rate limit", "credits balance is too low", "credit balance is too low"];

/** [P9h2, K8] A quota park that names its reset waits this long past it. */
export const QUOTA_RESET_SLACK_MS = 2 * MINUTE;

/** [P9h3, R5] A reset-less quota outage is probed again this often: past the park ladder, and after a failed probe.
 *  [P9i2, O1] Also how long a login that answered a quota or credits text naming no reset sits out (QUOTA_OUT_WORDS). */
export const QUOTA_REPROBE_MS = 30 * 60_000;

/** [P9i2, O1] A quota or its overage is OUT: run 8's item preview met 34 „credits balance is too low“ texts and
 *  1 „Individual quota reached … Resets in 2h3m18s“. "429", "rate limit" or "exhausted" alone means a rate limit. */
export const QUOTA_OUT_WORDS = ["quota", "credits balance is too low", "credit balance is too low"];

/** [P9i2, K2] How much of a failover's text is kept, in the dispatcher's error and in subscriptionOnly's
 *  „Grund:“: every line of up to three logins (≈ 190 chars each), where 200 kept the first login's alone. */
export const FAILOVER_TEXT_MAX = 700;

/** Does the text hold one of `words` (default QUOTA_WORDS: any quota answer, a rate limit included)? Case-insensitive. */
export function isQuotaText(text: string, words: readonly string[] = QUOTA_WORDS): boolean {
  const lower = text.toLowerCase();
  return words.some((w) => lower.includes(w));
}

const RESET_IN = /resets? in\s+((?:\d+\s*[dhms]\s*)+)/gi;
const RESET_UNIT_MS: Record<string, number> = { d: 24 * HOUR, h: HOUR, m: MINUTE, s: 1000 };

/** [P9h2, K8] The soonest reset a text names, in ms from now („… Resets in 2h3m18s“, run 8's items at 06:07 UTC;
 *  a weekly limit's „Resets in 4d2h3m18s“): d/h/m/s summed, any case. Null when it names none. */
export function resetInMs(text: string): number | null {
  let soonest: number | null = null;
  for (const m of text.matchAll(RESET_IN)) {
    let ms = 0;
    for (const [, n, unit] of m[1].matchAll(/(\d+)\s*([dhms])/gi)) ms += Number(n) * RESET_UNIT_MS[unit.toLowerCase()];
    if (soonest === null || ms < soonest) soonest = ms;
  }
  return soonest;
}

/** A login's label as a failover line opens with it: its address, or the deployment's own login under
 *  `src/lib/llm/gemini-cli-logins.ts › builtinCliLogin`'s „Server-Login“ when no address is configured, or a whole subscription's (subscription-pair.ts). */
const FIRST_LABEL = /(?:^|[\s(])((?:[^\s@|:()]+@[^\s@|:()]+|server-login|google-abo|chatgpt-abo): )/i;
const LINE_LABEL = /^(?:[^\s@|:()]+@[^\s@|:()]+|server-login|google-abo|chatgpt-abo): /i;

/**
 * [P9i2, K2] The login lines of a failover's text, each from its label („<login>: <reason>“) up to the
 * next " | " that opens another label; any other " | " stays inside its line. The first line starts at the
 * text's first label, so whatever wraps the list („every Gemini-Abo login failed — “, subscriptionOnly's
 * „Grund: subscription call failed (“) is left out; no label → []. Two or more lines = a multi-login
 * text. A line cut by FAILOVER_TEXT_MAX is still a line, judged by what is left of it.
 */
export function loginLines(text: string): string[] {
  const segments = text.split(" | ");
  const first = FIRST_LABEL.exec(segments[0]);
  if (!first) return [];
  const lines = [segments[0].slice(first.index + first[0].length - first[1].length)];
  for (const segment of segments.slice(1)) {
    if (LINE_LABEL.test(segment)) lines.push(segment);
    else lines[lines.length - 1] += ` | ${segment}`;
  }
  return lines;
}
