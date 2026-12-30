// @suite teampolicy
// Konzept-Lernen team engine — P9h3's quota rules (R5), pure: the 30-min re-probe past the ladder, the pause that never shortens, one probe at a time.
/*
 * Fourth file of `npm run test:teampolicy` (no database, no model). Pinned with run 8's stopped item attempt (2026-10-03):
 * 34 calls failed „Your AI credits balance is too low to continue“ (no reset named) from 05:48:52 UTC, one „Individual quota
 * reached … Resets in 2h3m18s“ at 05:55:13, and the window reset at 07:58:31.
 *   §1 parkUntil: past the 15/60-min ladder a reset-less quota park waits QUOTA_REPROBE_MS (30 min), on every later park,
 *      not the next night (P9h2: 02:00 Berlin, ≈ 16 h past the reset); a named reset still wins on every step; credits and
 *      an unavailable provider keep their waits; failureAction parks with the same time.
 *   §2 quotaProbing, quotaHold: no pause row never holds; a pause ahead holds every background call; a pause that has
 *      passed (to the millisecond) holds only while a probe is in flight.
 *   §3 pauseAfterQuotaPark: one park pauses nothing; the second within the window pauses until its own time; never earlier
 *      than the pause holds (the named 08:00:31 outlasts the 15-min parks after it — P9h2 shortened it to the latest park);
 *      a later time raises it; while probing, any quota park sets the next probe 30 min on.
 *   §4 callServed: a reply (parsed, or unreadable after the reminder) ends a passed pause; a thrown call or no call does not.
 *   §5 run 8's stopped attempt replayed on these rules (every call fails until the reset): one probe at 06:03:52, then one
 *      every 30 min; the fifth (08:04:08, 5.6 min after the reset) is served — P9h2 parked the third failures until the night.
 * Test content: the agy messages as run 8 logged them, no slide text (root rule 12).
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { CREDITS_PARK_MS, failureAction, parkUntil } from "../src/lib/concepts/concept-team-policy";
import { nextNightStart } from "../src/lib/concepts/concept-team-periods";
import { callServed, pauseAfterQuotaPark, quotaHold, quotaProbing } from "../src/lib/concepts/concept-team-quota";
import { QUOTA_REPROBE_MS } from "../src/lib/llm/gemini-cli-quota-text";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const T = CONCEPT_POLICY.team;
const MIN = 60_000;
const at = (hms: string) => Date.parse(`2026-10-03T${hms}Z`);
const utc = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString().slice(11, 19));
const CREDITS = new Error("Antigravity CLI error: Your AI credits balance is too low to continue. — stderr: error: Your AI credits balance is too low to continue.");
const RESET = new Error("Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 2h3m18s.");
const task = (parkCount: number) => ({ attempts: 1, maxAttempts: 3, parkCount, role: "item_check" });

console.log("§1 parkUntil: 30 min past the ladder, not the night");
{
  const now = at("06:07:00");
  check("QUOTA_REPROBE_MS is 30 min; the ladder is the policy's 15 and 60 min", QUOTA_REPROBE_MS === 30 * MIN && T.quotaParkLadderMs.join() === [15 * MIN, 60 * MIN].join());
  const steps = [0, 1, 2, 3, 7].map((c) => parkUntil("quota", c, now, T, CREDITS) - now);
  check("a credits-only quota park waits 15, 60, then 30 min on every later park", steps.join() === [15, 60, 30, 30, 30].map((m) => m * MIN).join(), steps.map((m) => m / MIN));
  check("…never the next night (P9h2's third park: 02:00 Berlin = 00:00 UTC on the 4th, ≈ 16 h past the 07:58 reset)",
    parkUntil("quota", 2, now, T, CREDITS) !== nextNightStart(now) && utc(nextNightStart(now)) === "00:00:00");
  const due = now + (2 * 3600 + 3 * 60 + 18) * 1000 + 2 * MIN;
  check("a named reset still wins on every step, the third too", [0, 1, 2, 5].every((c) => parkUntil("quota", c, now, T, RESET) === due));
  check("credits wait an hour, an unavailable provider the night, as before",
    parkUntil("credits", 4, now, T, CREDITS) === now + CREDITS_PARK_MS && parkUntil("long_park", 2, now, T, CREDITS) === nextNightStart(now));
  const short = { ...T, quotaParkLadderMs: [5 * MIN] } as ConceptPolicy["team"];
  check("a policy's own ladder is used first, then the re-probe", parkUntil("quota", 0, now, short) === now + 5 * MIN && parkUntil("quota", 1, now, short) === now + 30 * MIN);
  const p = failureAction("quota", task(2), now, T, CREDITS);
  check("failureAction parks the third credits failure 30 min on, its attempt refunded", p.kind === "park" && p.reason === "quota" && p.notBeforeMs === now + 30 * MIN, p);
}

console.log("§2 quotaProbing, quotaHold: one probe at a time once the pause has passed");
{
  const now = at("06:04:00");
  check("no pause row: never probing, never held", !quotaProbing(null, now) && !quotaHold(null, now, false) && !quotaHold(null, now, true));
  check("a pause ahead holds every background call, probe or not", quotaHold(now + 1, now, false) && quotaHold(now + 1, now, true) && !quotaProbing(now + 1, now));
  check("a pause that has passed (to the millisecond) is probing: the first call goes, the next waits for it",
    quotaProbing(now, now) && quotaProbing(now - 30 * MIN, now) && !quotaHold(now, now, false) && quotaHold(now, now, true) && !quotaHold(now - MIN, now, false));
}

console.log("§3 pauseAfterQuotaPark: two parks pause, the pause never moves earlier, a failed probe sets the next");
{
  const t = at("05:48:52"), until = t + 15 * MIN;
  check("one quota park pauses nothing; the second within the window pauses until its own time (P2)",
    pauseAfterQuotaPark(null, until, 1, t) === null && pauseAfterQuotaPark(null, until, 2, t) === until && pauseAfterQuotaPark(null, until, 5, t) === until);
  const named = at("08:00:31"), now = at("05:56:00");
  check("run 8: the reset named at 05:55:13 (08:00:31) is never shortened by the 15-min parks after it (P9h2: 06:11:00)",
    pauseAfterQuotaPark(named, now + 15 * MIN, 2, now) === null && pauseAfterQuotaPark(named, now + 60 * MIN, 9, now) === null);
  check("…a later park time raises it (pause = max(pause, until))", pauseAfterQuotaPark(named, named + MIN, 2, now) === named + MIN && pauseAfterQuotaPark(until, until + 1, 2, t) === until + 1);
  const probe = at("06:04:01");
  check("probing (the pause passed): the failed probe sets the next 30 min on, even as the window's first park, whatever its own time",
    pauseAfterQuotaPark(at("06:03:52"), probe + 60 * MIN, 1, probe) === probe + 30 * MIN && pauseAfterQuotaPark(at("06:03:52"), probe + 15 * MIN, 3, probe) === probe + 30 * MIN);
}

console.log("§4 callServed: a reply ends a passed pause");
check("a parsed reply or an unreadable one after the reminder is served; a thrown call, a cap or no call is not",
  callServed({ calls: 1, failure: null }) && callServed({ calls: 2, failure: "parse_miss" }) && !callServed({ calls: 1, failure: "quota" })
  && !callServed({ calls: 1, failure: "cut_off" }) && !callServed({ calls: 0, failure: null }) && !callServed({ calls: 1, failure: "cap" }));

console.log("§5 run 8's stopped attempt on these rules: one probe every 30 min, served 5 min after the reset");
{
  // Five tasks fail at 05:48:52 (two parks within the window pause until 06:03:52); each probe takes 4 s and fails until
  // the window resets at 07:58:31, then it is served.
  const back = at("07:58:31"), first = at("05:48:52");
  let pause = pauseAfterQuotaPark(pauseAfterQuotaPark(null, first + 15 * MIN, 1, first), first + 15 * MIN, 2, first);
  const probes: number[] = [];
  let served: number | null = null;
  for (let guard = 0; pause !== null && served === null && guard < 20; guard++) {
    const start = pause, end = start + 4_000;
    probes.push(start);
    if (start >= back) served = end;
    else pause = pauseAfterQuotaPark(pause, end + 60 * MIN, 1, end) ?? pause;
  }
  check("the pause first runs to 06:03:52 (the second park's time)", utc(probes[0]) === "06:03:52", probes.map(utc));
  check("then one probe every 30 min (+ its 4 s): 06:33:56, 07:04:00, 07:34:04",
    probes.slice(1, 4).map(utc).join() === "06:33:56,07:04:00,07:34:04", probes.map(utc));
  check("the fifth probe (08:04:08) is served 5.6 min after the reset — P9h2 parked the third failures until 02:00 Berlin",
    probes.length === 5 && utc(served) === "08:04:12" && (probes[4] - back) / MIN < 6, [probes.length, utc(served)]);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall team-policy P9h3 checks passed");
