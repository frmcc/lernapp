// @suite teampolicy
// Konzept-Lernen team engine — P9i2's multi-login failures (K2) and lane 0's even share (O2) in the pure queue policy.
/*
 * Fifth file of `npm run test:teampolicy` (no database, no model). The failures are built by the real code from the
 * 2026-10-03 probe's agy texts (archive/scratch/abo-second-login-2026-10-03.json, `abo2/A/mixed.ts`): each login's
 * line as `src/lib/llm/gemini-cli-agent.ts › geminiCliGenerate` writes it („<login>: <reason, 160 chars>“, the list
 * cut at FAILOVER_TEXT_MAX), the flash floor's `src/lib/llm/gemini-cli-catalogue.ts › floorFailure` and
 * `› floorFailures`, subscriptionOnly's reason by `src/lib/llm/gemini-retry.ts › subscriptionFailureReason` inside a
 * real SubscriptionOnlyError. A = first-login1 (the Server-Login), B = emma2. Pinned:
 *   §1 K2 cases 1–3, A's week out beside B's 5-h window (either order; subscriptionOnly or the floor's raw error):
 *      quota, the soonest reset + 2 min (now + 7,518,000 = 2.09 h; before P9i2 98.09 h on A's line alone), parked
 *      there; case 4, B cut off beside A's week: cut_off, no reset, a retry at once; cases 5–7, an empty reply beside
 *      a quota or credits line (either order): transient, +60 s (case 7 was quota: a 98-h park, and the drainer paused
 *      all his background work as long); case 8, one login's week (bare and as a one-line failover): quota, +98.09 h
 *      as before; case 9, every login's sign-in failed: quota, no reset, the ladder's 15 min, and so a sign-in line
 *      beside B's 5-h window, agy's no-envelope „authentication required“ too (the review); case 10, A's own
 *      „timed out“ beside B's week on a transcriber: transient, +60 s, never the read timeout — a one-line
 *      „timed out after 5 min“ keeps it; bug sweep #49, a one-line sign-in failure (an unlabelled pool: bare,
 *      subscriptionOnly's, floored, „authentication required“ too) on any role: quota, the ladder's 15 min.
 *   §2 O2 at aboLanes 2: two logins → lane 0 takes the reader, a builder and a verifier while he is away and no
 *      background role while he sits; one login (aboLogins 1 or absent) keeps today's rule; the other lane, class 0,
 *      pacing, polite yield and the quota pause as before; width 2 on two logins (aboLanes 4) the same.
 *   §3 [owner, 2026-11-04] quiet at the desk counts as away for lane 0: two logins, he sits (the desk's poll) with no
 *      grade open, no Runde open and no answer for over 3 min (or never) → lane 0 takes the reader, a builder and a
 *      verifier; an answer within 3 min, an open grade, an open Runde or mock, an unknown signal or exception (b) alone
 *      keep it his; the single lane's exception (a) is unchanged; one login keeps short roles only; pacing, yield and
 *      the quota pause still hold; quietAtDesk's 3-min edge.
 * Test content: the agy messages as the runs and the probe logged them, no slide text (root rule 12).
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "../src/lib/concepts/concept-team-contract";
import {
  TEAM_TASK_ERRORS, aboLaneId, classifyFailure, failureAction, isSignInFailure, laneAccepts, quietAtDesk, quotaResetAt, refundsNoReply,
  sittingException, type LaneContext, type LaneSpec,
} from "../src/lib/concepts/concept-team-policy";
import { floorFailure, floorFailures } from "../src/lib/llm/gemini-cli-catalogue";
import { FAILOVER_TEXT_MAX } from "../src/lib/llm/gemini-cli-quota-text";
import { GeminiCliGenerationError } from "../src/lib/llm/gemini-cli-runtime";
import { SubscriptionOnlyError, subscriptionFailureReason } from "../src/lib/llm/gemini-retry";
import { TEAM_ABO_FLASH_FLOOR as FLOOR } from "../src/lib/team/team-models";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const T = CONCEPT_POLICY.team;
const MIN = 60_000;
const now = Date.UTC(2026, 9, 3, 12);
const A = "first-login1@example.test", B = "emma2@example.test";

// the probe's agy texts
const WEEKLY = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4d2h3m18s.";
const WINDOW = "Antigravity CLI error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 2h3m18s.";
const CREDITS = "Antigravity CLI error: Your AI credits balance is too low to continue.";
const CUTOFF = "Antigravity CLI error: The model response exceeded the output token limit before it could finish the task, please try a smaller request";
const EMPTY = "Antigravity CLI returned an empty response — stderr: a tool required the command permission";
const AUTH = "Antigravity CLI error: authentication failed or timed out";
/** agy without an envelope (`src/lib/llm/gemini-cli-process.ts`): stderr's line, the second AUTH_TEXTS entry alone. */
const AUTH_REQUIRED = "Antigravity CLI exited 1: authentication required. Run 'agy' to log in, then retry.";
const TIMED_OUT = "Antigravity CLI error: request timed out";

/** One floored call's failure, as the spawn throws it under the team's flash floor. */
const floored = (reason: string) => floorFailure(FLOOR, FLOOR, reason);
/** `geminiCliGenerate`'s line for one login. */
const line = (email: string, err: Error) => `${email}: ${err.message.slice(0, 160)}`;
/** Every login failed under the floor (`floorFailures`), or with a login's own failure among them (its literal list). */
const allFloored = (...pairs: [string, string][]) => floorFailures(pairs.map(([email, reason]) => line(email, floored(reason))), FLOOR);
const everyFailed = (...lines: string[]) => new GeminiCliGenerationError(`every Gemini-Abo login failed — ${lines.join(" | ")}`.slice(0, FAILOVER_TEXT_MAX));
/** subscriptionOnly's refusal of that failure. */
const subOnly = (err: Error, step = "concept_team_builder") => new SubscriptionOnlyError(step, subscriptionFailureReason(err.message));
const task = (role = "builder") => ({ attempts: 1, maxAttempts: 3, parkCount: 0, role });
const outcome = (err: unknown, role = "builder") => {
  const cls = classifyFailure(err);
  const reset = quotaResetAt(err, now);
  return { cls, reset: reset === null ? null : reset - now, action: failureAction(cls, task(role), now, T, err) };
};
const at = (a: ReturnType<typeof outcome>["action"]) => ("notBeforeMs" in a ? a.notBeforeMs - now : null);

console.log("§1 K2: a failover's every login line is read");
const RESET_2H = (2 * 3600 + 3 * 60 + 18) * 1000 + 2 * MIN; // 7,518,000
const RESET_4D = (4 * 86_400 + 2 * 3600 + 3 * 60 + 18) * 1000 + 2 * MIN; // 353,118,000
check("the probe's numbers: B's window + 2 min = 7,518,000 ms (2.09 h), A's week + 2 min = 353,118,000 (98.09 h)",
  RESET_2H === 7_518_000 && RESET_4D === 353_118_000);
const c1 = subOnly(allFloored([A, WEEKLY], [B, WINDOW]));
const c2 = subOnly(allFloored([B, WINDOW], [A, WEEKLY]));
const c3 = allFloored([A, WEEKLY], [B, WINDOW]);
const reason1 = c1.message.split("Grund: ")[1] ?? "";
check("subscriptionOnly keeps both login lines now (the 200-char cut kept A's alone), both resets in it",
  reason1.includes(`${A}: `) && reason1.includes(`${B}: `) && reason1.includes("Resets in 4d2h3m18s") && reason1.includes("Resets in 2h3m18s") && reason1.length > 200,
  [reason1.length, reason1.slice(0, 120)]);
for (const [name, err] of [["1 lane A [A week, B 5-h window], subscriptionOnly", c1], ["2 lane B [B 5-h window, A week], subscriptionOnly", c2], ["3 lane A, the floor's raw error (billed)", c3]] as const) {
  const o = outcome(err);
  check(`case ${name}: quota, B's reset + 2 min (now + 7,518,000), parked there`,
    o.cls === "quota" && o.reset === RESET_2H && o.action.kind === "park" && o.action.reason === "quota" && at(o.action) === RESET_2H, [o.cls, o.reset, o.action]);
}
const c4 = outcome(subOnly(allFloored([B, CUTOFF], [A, WEEKLY])));
check("case 4 lane B [B cut off, A week]: cut_off, no reset, a retry at once on another login",
  c4.cls === "cut_off" && c4.reset === null && c4.action.kind === "retry" && at(c4.action) === 0, c4);
const transients: [string, Error][] = [
  ["5 lane B [B empty reply, A week]", subOnly(allFloored([B, EMPTY], [A, WEEKLY]))],
  ["6 lane B [B empty reply, A credits]", subOnly(allFloored([B, EMPTY], [A, CREDITS]))],
  ["7 lane A [A week, B empty reply] (was quota, 98 h)", subOnly(allFloored([A, WEEKLY], [B, EMPTY]))],
];
for (const [name, err] of transients) {
  const o = outcome(err);
  check(`case ${name}: transient, no reset, retry +60 s`, o.cls === "transient" && o.reset === null && o.action.kind === "retry" && at(o.action) === T.retryDelayMs[0], o);
}
const c8 = [subOnly(floored(WEEKLY)), subOnly(allFloored([A, WEEKLY])), floored(WEEKLY)].map((e) => outcome(e));
check("case 8, one login's week (bare, a one-line failover, raw): quota, now + 353,118,000 (98.09 h) as before",
  c8.every((o) => o.cls === "quota" && o.reset === RESET_4D && o.action.kind === "park" && at(o.action) === RESET_4D), c8);
const c9 = [subOnly(everyFailed(line(A, new Error(AUTH)), line(B, new Error(AUTH)))), everyFailed(line(A, new Error(AUTH)), line(B, new Error(AUTH)))].map((e) => outcome(e));
check("case 9, every login's sign-in failed [auth | auth]: quota, no reset, parked on the ladder's 15 min",
  c9.every((o) => o.cls === "quota" && o.reset === null && o.action.kind === "park" && at(o.action) === T.quotaParkLadderMs[0]), c9);
const mixedAuth = outcome(subOnly(everyFailed(line(A, new Error(AUTH)), line(B, floored(WINDOW)))));
check("…a sign-in failure beside a quota line: quota, but no reset (not every line names one), the ladder and no pause",
  mixedAuth.cls === "quota" && mixedAuth.reset === null && at(mixedAuth.action) === T.quotaParkLadderMs[0], mixedAuth);
const required = [subOnly(allFloored([A, AUTH_REQUIRED], [B, WINDOW])), allFloored([A, AUTH_REQUIRED], [B, WINDOW])].map((e) => outcome(e));
check("…agy's no-envelope „authentication required“ beside B's 5-h window (subscriptionOnly, raw): quota, no reset, parked on the ladder's 15 min — not a 60-s transient retry",
  required.every((o) => o.cls === "quota" && o.reset === null && o.action.kind === "park" && at(o.action) === T.quotaParkLadderMs[0]), required);
const c10 = outcome(subOnly(everyFailed(line(A, new Error(TIMED_OUT)), line(B, floored(WEEKLY))), "concept_team_transcriber"), "transcriber");
check("case 10, a transcriber [A's own „timed out“, B week]: transient, retry +60 s — not the read timeout",
  c10.cls === "transient" && c10.reset === null && c10.action.kind === "retry" && at(c10.action) === T.retryDelayMs[0], c10);
const lone = [new Error("Antigravity CLI timed out after 5 min"), subOnly(new Error("Antigravity CLI timed out after 5 min"), "concept_team_transcriber")].map((e) => outcome(e, "transcriber"));
check("…a one-line „timed out after 5 min“ on a transcriber keeps the read timeout (fails at once)",
  lone.every((o) => o.cls === "timeout" && o.action.kind === "fail" && o.action.error === TEAM_TASK_ERRORS.readTimeout), lone);
const oneLine = outcome(subOnly(everyFailed(line(A, new Error(AUTH)))));
check("one-line texts as before: a one-login failover („every Gemini-Abo login failed — A: …timed out“) stays a quota wait",
  oneLine.cls === "quota" && oneLine.reset === null && classifyFailure(subOnly(new Error("socket hang up"))) === "transient", oneLine);
// Bug sweep #49: an unlabelled pool (the server login alone) throws agy's sign-in failure raw, with no failover text.
const signIn: [string, Error][] = [
  ["bare", new Error(AUTH)], ["subscriptionOnly", subOnly(new Error(AUTH))], ["floored", floored(AUTH)],
  ["floored „authentication required“", floored(AUTH_REQUIRED)], ["subscriptionOnly, floored „required“", subOnly(floored(AUTH_REQUIRED))],
];
for (const role of ["builder", "verifier", "transcriber"]) {
  const os = signIn.map(([name, err]) => ({ name, ...outcome(err, role) }));
  check(`#49 one-line sign-in failure on a ${role} (${signIn.map(([n]) => n).join(", ")}): quota, no reset, parked on the ladder's 15 min — not a timeout retry or a read-timeout fail`,
    os.every((o) => o.cls === "quota" && o.reset === null && o.action.kind === "park" && o.action.reason === "quota" && at(o.action) === T.quotaParkLadderMs[0]), os);
}
// [credits-run review] Each of them, a failover's line too, gives its call back (`src/lib/team/team-exec.ts › runModelTask`); a quota, credits or timeout text never.
check("#49 every sign-in text is one (`isSignInFailure`), a failover's login line too; a quota, credits or timeout text is none, `refundsNoReply` still refuses a quota park",
  signIn.every(([, err]) => isSignInFailure(err)) && isSignInFailure(subOnly(everyFailed(line(A, new Error(AUTH)), line(B, floored(WINDOW)))))
  && [subOnly(floored(WEEKLY)), floored(CREDITS), new Error("Antigravity CLI timed out after 5 min"), subOnly(new Error("socket hang up"))].every((e) => !isSignInFailure(e))
  && !refundsNoReply("socket hang up", "quota"));

console.log("§2 O2: lane 0 also takes long roles while he is away, with two logins");
const lane0: LaneSpec = { id: aboLaneId("L1"), kind: "abo", loginId: "L1", email: A, index: 0 };
const lane1: LaneSpec = { id: aboLaneId("L2"), kind: "abo", loginId: "L2", email: B, index: 1 };
const PRO = "gemini-cli-pro-latest", FLASH = "gemini-cli-flash-latest";
const reader = { priorityClass: PRIORITY_CLASS.uploadFirst, role: "reader" as const, model: PRO };
const builder = { priorityClass: PRIORITY_CLASS.upload, role: "builder" as const, model: FLASH };
const verifier = { priorityClass: PRIORITY_CLASS.upload, role: "verifier" as const, model: FLASH };
const micro = { priorityClass: PRIORITY_CLASS.interactive, role: "grader_micro" as const, model: FLASH };
const long = [reader, builder, verifier];
const away: LaneContext = { aboLanes: 2, aboLogins: 2, sitting: false, paced: false, yielding: false, quotaPaused: false };
/** He sits and answers: a grade open, his answer just in, a Runde open (the drainer always passes these three). */
const sits: LaneContext = { ...away, sitting: true, interactiveOpen: true, sinceLastAttemptMs: 0, inRunde: true };
const shortVerifier = { ...T, singleLaneSittingP95Ms: 250_000 } as ConceptPolicy["team"];   // above the verifier's p95 (220 s since 2026-10-15), below the reader's (270 s)
check("two logins, he is away: lane 0 takes the reader, a builder and a verifier", long.every((t) => laneAccepts(lane0, t, away)));
check("…while he sits and answers: no background role on lane 0, not even a short one (his interactive slot)",
  long.every((t) => !laneAccepts(lane0, t, sits)) && !laneAccepts(lane0, verifier, sits, shortVerifier) && laneAccepts(lane0, micro, sits));
const noLogins: LaneContext = { aboLanes: 2, sitting: false, paced: false, yielding: false, quotaPaused: false };
for (const [name, ctx] of [["aboLogins 1", { ...away, aboLogins: 1 }], ["aboLogins absent", noLogins]] as [string, LaneContext][]) {
  check(`one login (${name}): today's rule — lane 0 keeps long roles off, a short one only while he is away`,
    long.every((t) => !laneAccepts(lane0, t, ctx) && !laneAccepts(lane0, t, { ...ctx, sitting: true }))
    && laneAccepts(lane0, verifier, ctx, shortVerifier) && !laneAccepts(lane0, verifier, { ...ctx, sitting: true }, shortVerifier));
}
check("the other lane takes everything, sitting or not; class 0 runs on lane 0 always",
  long.every((t) => laneAccepts(lane1, t, away) && laneAccepts(lane1, t, sits)) && laneAccepts(lane0, micro, { ...sits, paced: true, yielding: true, quotaPaused: true }));
check("pacing, polite yield and the quota pause still hold lane 0's long roles",
  long.every((t) => !laneAccepts(lane0, t, { ...away, paced: true }) && !laneAccepts(lane0, t, { ...away, yielding: true }) && !laneAccepts(lane0, t, { ...away, quotaPaused: true })));
const wide: LaneContext = { ...away, aboLanes: 4 };
check("width 2 on two logins (aboLanes 4): lane 0 the same, the other three lanes everything",
  long.every((t) => laneAccepts(lane0, t, wide) && !laneAccepts(lane0, t, { ...wide, sitting: true }))
  && [1, 2, 3].every((index) => long.every((t) => laneAccepts({ ...lane1, index }, t, { ...wide, sitting: true }))));
check("one live lane (aboLanes 1): the single-lane sitting rule, whatever aboLogins says",
  laneAccepts(lane0, reader, { ...away, aboLanes: 1, aboLogins: 1 }) && !laneAccepts(lane0, reader, { ...sits, aboLanes: 1, aboLogins: 1 }));

console.log("§3 [owner, 2026-11-04] quiet at the desk counts as away for lane 0");
const watching = (sinceLastAttemptMs: number | null, interactiveOpen = false, inRunde = false): LaneContext =>
  ({ ...sits, interactiveOpen, sinceLastAttemptMs, inRunde });
check("two logins, the desk open while lectures build, no answer for 10 min: lane 0 takes the reader, a builder and a verifier",
  long.every((t) => laneAccepts(lane0, t, watching(10 * MIN))));
check("…and with no answer ever (null)", long.every((t) => laneAccepts(lane0, t, watching(null))));
check("an answer within 3 min keeps lane 0 his", long.every((t) => !laneAccepts(lane0, t, watching(2 * MIN))));
check("an open grade keeps lane 0 his, a quiet minute or not",
  long.every((t) => !laneAccepts(lane0, t, watching(10 * MIN, true)) && !laneAccepts(lane0, t, watching(null, true))));
check("an open Runde or mock keeps lane 0 his, however long he pauses (a long answer, a mock grading at its end)",
  long.every((t) => !laneAccepts(lane0, t, watching(10 * MIN, false, true)) && !laneAccepts(lane0, t, watching(null, false, true))));
check("an unknown interactive or Runde signal never counts as quiet",
  long.every((t) => !laneAccepts(lane0, t, { ...watching(10 * MIN), interactiveOpen: undefined })
    && !laneAccepts(lane0, t, { ...watching(10 * MIN), inRunde: undefined })));
check("the single lane's exception (a) ignores the Runde signal (one login: unchanged)",
  sittingException({ ...watching(10 * MIN, false, true), aboLanes: 1, aboLogins: 1 })
  && laneAccepts(lane0, reader, { ...watching(10 * MIN, false, true), aboLanes: 1, aboLogins: 1 }));
const starvedOnly: LaneContext = { ...sits, interactiveOpen: true, sinceLastAttemptMs: 0, oldestBackgroundWaitMs: 60 * MIN };
check("exception (b) alone does not open lane 0 (the other lane takes background), though it opens a single lane",
  long.every((t) => !laneAccepts(lane0, t, starvedOnly) && laneAccepts(lane1, t, starvedOnly)) && sittingException(starvedOnly)
  && laneAccepts(lane0, reader, { ...starvedOnly, aboLanes: 1, aboLogins: 1 }));
check("one login (aboLogins 1), quiet: lane 0 a short role only",
  long.every((t) => !laneAccepts(lane0, t, { ...watching(10 * MIN), aboLogins: 1 }))
  && laneAccepts(lane0, verifier, { ...watching(10 * MIN), aboLogins: 1 }, shortVerifier));
check("pacing, polite yield and the quota pause still hold lane 0 when quiet",
  long.every((t) => !laneAccepts(lane0, t, { ...watching(10 * MIN), paced: true }) && !laneAccepts(lane0, t, { ...watching(10 * MIN), yielding: true })
    && !laneAccepts(lane0, t, { ...watching(10 * MIN), quotaPaused: true })));
check("width 2 on two logins, quiet: lane 0 takes long roles too",
  long.every((t) => laneAccepts(lane0, t, { ...watching(10 * MIN), aboLanes: 4 })));
check("quietAtDesk's edge: exactly sittingQuietMs is not quiet, one ms more is",
  !quietAtDesk(watching(T.sittingQuietMs)) && quietAtDesk(watching(T.sittingQuietMs + 1)));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall team-policy P9i2 checks passed");
