// @suite teampolicy
// Konzept-Lernen team engine — P9h2's failure rules (K6, K8) in the pure queue policy: a cut-off session, agy's credit overage, a named reset.
/*
 * Third file of `npm run test:teampolicy` (no database, no model). Pinned, with the live runs' own agy texts:
 *   §1 K6 (run 7's gap:0, 8 uncovered pages): an output-token cut-off is `cut_off` and — [P9h6, run-13 S7] its own
 *      class since P9h6 — an auto-denied tool `denied`, bare, as subscriptionOnly's „Grund:“ and as a flash-floor
 *      failure; both retry at once on another login,
 *      still within maxAttempts (a timeout's rule; before P9h2: transient, 60 s, then 300 s idle at the settle
 *      barrier); the last attempt fails as transient; a transcriber's cut-off retries too (no read-timeout fail),
 *      its content block still fails at once; „every Gemini-Abo login failed“ and a timeout keep their classes.
 *   §2 K8 (run 8's item preview): „Your AI credits balance is too low to continue“ is a quota park (attempt
 *      refunded, never failed — run 8 burned its retries on it as transient); a quota failure that names
 *      „Resets in <h>h<m>m<s>s“ parks until that reset + 2 min on every park step (not the 15/60-min ladder or
 *      the night), the earliest of a failover's logins; a step label never counts; credits and an unavailable
 *      provider keep their own waits.
 * Test content: the agy messages as the runs logged them, no slide text (root rule 12).
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { CREDITS_PARK_MS, TEAM_TASK_ERRORS, classifyFailure, failureAction, parkUntil, quotaResetAt } from "../src/lib/concepts/concept-team-policy";
import { nextNightStart } from "../src/lib/concepts/concept-team-periods";
import { QUOTA_RESET_SLACK_MS } from "../src/lib/llm/gemini-cli-quota-text";
import { SubscriptionOnlyError } from "../src/lib/llm/gemini-retry";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const T = CONCEPT_POLICY.team;
const MIN = 60_000;
const now = Date.parse("2026-10-03T06:07:00Z");
const sub = (reason: string, step = "concept_team_builder") => new SubscriptionOnlyError(step, reason);
/** `src/lib/llm/gemini-cli-catalogue.ts › floorFailure`'s shape: agy's reason first, the floor after it. */
const floored = (reason: string) => Object.assign(new Error(`${reason} [gemini-3.8-flash under the flash floor gemini-3.8-flash: no retry below]`), { name: "GeminiCliFloorError" });
const failed = (msg: string) => `subscription call failed (${msg.slice(0, 200)})`;   // `gemini-retry.ts › refuseFallback`'s reason
const task = (attempts: number, parkCount = 0, role = "builder") => ({ attempts, maxAttempts: 3, parkCount, role });

// run 7's knowledge log (02:28–04:50 UTC), gap:0's attempts 1 and 2
const CUT = "Antigravity CLI error: Your previous response was cut off because it exceeded the output token limit\nPlease continue from where you left off, keeping your response shorter\nRetries remaining: 3";
const DENIED = "Antigravity CLI returned an empty response — stderr: jetski: no output produced — a tool required the \"command\" permission that headless mode cannot prompt for, so it was auto-denied. Add an allow-rule";
// run 8's item preview (06:07 UTC)
const CREDITS = "Antigravity CLI error: Your AI credits balance is too low to continue. — stderr: error: Your AI credits balance is too low to continue.";
const RESET = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 2h3m18s. — stderr: error: Individual quota reached. Please upgrade your subscription to increase your limits.";

console.log("§1 K6: a cut-off session and an auto-denied tool retry at once");
const cutForms = [new Error(CUT), sub(failed(CUT)), floored(CUT), sub(failed(floored(CUT).message))];
const deniedForms = [new Error(DENIED), sub(failed(DENIED)), floored(DENIED), sub(failed(floored(DENIED).message))];
check("the output-token cut-off is cut_off: bare, as subscriptionOnly's reason, under the flash floor (gap:0's attempt 1)",
  cutForms.every((e) => classifyFailure(e) === "cut_off"), cutForms.map((e) => classifyFailure(e)));
check("[P9h6] the auto-denied shell tool is `denied` in every form (gap:0's attempt 2, its stored error; `cut_off` before P9h6)",
  deniedForms.every((e) => classifyFailure(e) === "denied"), deniedForms.map((e) => classifyFailure(e)));
const c1 = failureAction(classifyFailure(cutForms[1]), task(1), now, T, cutForms[1]);
const c2 = failureAction(classifyFailure(deniedForms[1]), task(2), now, T, deniedForms[1]);
check("attempts 1 and 2 retry at once on another login (before P9h2: +60 s, then +300 s)",
  c1.kind === "retry" && c1.notBeforeMs === now && c1.avoidLogin && c2.kind === "retry" && c2.notBeforeMs === now, [c1, c2]);
const c3 = failureAction("cut_off", task(3), now, T, cutForms[1]);
check("…still within maxAttempts: the third cut-off fails as transient („Fehlgeschlagen nach allen Versuchen“)",
  c3.kind === "fail" && c3.error === TEAM_TASK_ERRORS.transient, c3);
const tc = failureAction("cut_off", task(1, 0, "transcriber"), now, T, cutForms[0]);
const blocked = sub(failed("Antigravity CLI error: Your previous response was blocked by content safety filters: The generated content was filtered"), "concept_team_transcriber");
const tb = failureAction(classifyFailure(blocked), task(1, 0, "transcriber"), now, T, blocked);
check("a transcriber's cut-off retries at once too; its content block still fails at once",
  tc.kind === "retry" && tc.notBeforeMs === now && tb.kind === "fail" && tb.error === TEAM_TASK_ERRORS.contentBlock, [tc, tb]);
check("„every Gemini-Abo login failed“ stays a quota wait, a timeout a timeout, an unknown text transient",
  classifyFailure(sub(failed("every Gemini-Abo login failed — a@b.test: your previous response was cut off because it exceeded the output token limit"))) === "quota"
  && classifyFailure(sub(failed("Antigravity CLI timed out after 12 min"))) === "timeout" && classifyFailure(sub(failed("Antigravity CLI returned an empty response"))) === "transient");
const t1 = failureAction("transient", task(1), now);
check("a transient error keeps its delay (+60 s)", t1.kind === "retry" && t1.notBeforeMs === now + 60_000, t1);

console.log("§2 K8: agy's credit overage is a quota, a named reset is the park time");
const creditForms = [new Error(CREDITS), sub(failed(CREDITS), "concept_team_check"), floored(CREDITS), sub(failed(floored(CREDITS).message), "concept_team_quick"),
  new Error("Your AI credit balance is too low to continue")];
check("„Your AI credits balance is too low to continue“ is a quota in every form (run 8: transient before P9h2)",
  creditForms.every((e) => classifyFailure(e) === "quota"), creditForms.map((e) => classifyFailure(e)));
const cr = [1, 2, 3].map((a) => failureAction(classifyFailure(creditForms[1]), task(a, a - 1, "item_check"), now, T, creditForms[1]));
check("…so it parks on the ladder, attempt refunded, even on the last attempt — never „Fehlgeschlagen nach allen Versuchen“",
  cr.every((x) => x.kind === "park" && x.reason === "quota") && cr.map((x) => (x.kind === "park" ? x.notBeforeMs - now : 0)).join() === [15 * MIN, 60 * MIN, 30 * MIN].join(), cr);
const reset = sub(failed(RESET), "concept_team_check");
const due = now + (2 * 3600 + 3 * 60 + 18) * 1000 + 2 * MIN;
check("QUOTA_RESET_SLACK_MS is 2 min", QUOTA_RESET_SLACK_MS === 2 * MIN);
check("„Individual quota reached … Resets in 2h3m18s“ is a quota whose reset quotaResetAt reads (+2 min: 08:12:18 UTC)",
  classifyFailure(reset) === "quota" && quotaResetAt(reset, now) === due && new Date(due).toISOString() === "2026-10-03T08:12:18.000Z", new Date(quotaResetAt(reset, now) ?? 0).toISOString());
const parks = [0, 1, 2, 5].map((c) => failureAction("quota", task(3, c, "item_check"), now, T, reset));
check("a quota failure with a reset parks until it on every step — not 15 min, 60 min or the night",
  parks.every((p) => p.kind === "park" && p.reason === "quota" && p.notBeforeMs === due), parks);
check("parkUntil reads the same reset (the drainer's park and quota pause), and the ladder without one",
  parkUntil("quota", 0, now, T, reset) === due && parkUntil("quota", 0, now, T, creditForms[1]) === now + 15 * MIN && parkUntil("quota", 1, now) === now + 60 * MIN);
check("credits and an unavailable provider keep their waits, whatever the text says",
  parkUntil("credits", 0, now, T, reset) === now + CREDITS_PARK_MS && parkUntil("long_park", 0, now, T, reset) === nextNightStart(now));
const forms: [string, number | null][] = [
  ["Resets in 45m", 45 * MIN], ["resets in 30s.", 30_000], ["Resets in 1d2h", 26 * 60 * MIN], ["Resets in 2 h 5 m", 125 * MIN],
  ["a@b.test: quota reached. Resets in 3h | c@d.test: quota reached. Resets in 1h10m", 70 * MIN], ["Quota exhausted", null], ["Resets soon", null],
];
check("quotaResetAt reads d/h/m/s in any combination, the earliest of a failover's logins; none → null (the ladder)",
  forms.every(([text, ms]) => quotaResetAt(new Error(text), now) === (ms === null ? null : now + ms + 2 * MIN)), forms.map(([t]) => quotaResetAt(new Error(t), now)));
check("subscriptionOnly's step label is never read (only its „Grund:“)",
  quotaResetAt(sub(failed("socket hang up"), "concept_team_check Resets in 1h"), now) === null && quotaResetAt(sub(failed("Quota exceeded. Resets in 1h")), now) === now + 62 * MIN);
const short = { ...T, quotaParkLadderMs: [5 * MIN] } as ConceptPolicy["team"];
check("the ladder still comes from the policy when no reset is named", parkUntil("quota", 0, now, short, creditForms[0]) === now + 5 * MIN);

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall team-policy P9h2 checks passed");
