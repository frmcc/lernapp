// @suite teampolicy
// Konzept-Lernen team engine — the queue policy and the DAG templates, pure (no database, no model).
/*
 * What is pinned, and why it matters:
 *   §1 classifyFailure: names first, then the text; a SubscriptionOnlyError by its „Grund:“ reason
 *      only (the real classes of src/lib/llm, billing, jobs, team) — the wrong class parks a task
 *      for a night or burns its attempts on a quota wall (an empty login pool waits for the night).
 *   §2 failureAction and parkUntil: retry delays, the quota ladder 15 min → 60 min → [P9h3] 30 min a time,
 *      attempts refunded on parks and fences, the not-built reason.
 *   §3 laneAccepts: code/Abo/API routing, class 0 never held back, lane 0 of several, the
 *      single-login sitting rule and its two bounded exceptions (orchestrator note 5), pacing,
 *      polite yield and the quota pause (never lifted by an exception).
 *   §4 deadlines, claim order, the slice launch rule, the poll kick (2 min), grading priority.
 *   §5 nights and weeks across both DST switches; lane ids.
 *   §6 the DAG: keys (a regrade never collides with a :r1), reader parts, start templates, creation
 *      order, group closure on every run kind's shape — and that a broken barrier is caught.
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { PRIORITY_CLASS, type RunKind } from "../src/lib/concepts/concept-team-contract";
import {
  CREDITS_PARK_MS, DEADLINE_MIN_MS, TEAM_TASK_ERRORS, aboLaneId, classifyFailure, failureAction, laneAccepts, laneLoginId,
  launchAllowed, parkUntil, prefersOtherLane, roleDeadlineMs, taskErrorText, taskOrder, type LaneContext, type LaneSpec,
} from "../src/lib/concepts/concept-team-policy";
import { gradingPriority, isoWeekOf, nextNight, nextNightStart, nightStartOn, periodicDue, pollShouldKick } from "../src/lib/concepts/concept-team-periods";
import {
  C1_KEY, GROUP, assertGroupClosure, auditTask, chunk, enqueueOrder, gradeKey, gradeTask, groupClosureViolations, groupDep, importPriority,
  importStart, mockSubmitTasks, narrowKey, nightStart, readerParts, regradeKey, regradeTask, reverifyStart, taskKey, uploadStart,
  type DagNode,
} from "../src/lib/concepts/concept-team-dag";
import { templateShape } from "../src/lib/concepts/concept-team-shapes";
import { SubscriptionOnlyError } from "../src/lib/llm/gemini-retry";
import { InsufficientCreditsError } from "../src/lib/billing/metering";
import { PipelineCancelledError } from "../src/lib/jobs/pipeline-cancel";
import { TeamRoleNotBuiltError } from "../src/lib/team/team-registry";
import { GeminiCliPromptTooLargeError } from "../src/lib/llm/gemini-cli-process";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const MIN = 60_000;
const T = CONCEPT_POLICY.team;
const at = (iso: string) => new Date(iso).getTime();
const utc = (ms: number) => new Date(ms).toISOString();
const named = (name: string, message = "") => Object.assign(new Error(message), { name });

// §1 classifyFailure
console.log("§1 failure classes");
const sub = (reason: string, step = "concept_team_quick") => new SubscriptionOnlyError(step, reason);
const classes: [string, unknown, string][] = [
  ["a stop", new PipelineCancelledError("german"), "cancelled"],
  ["a fenced slice", named("DrainerFencedError", "timed out"), "fenced"],
  ["missing credits", new InsufficientCreditsError(), "credits"],
  ["a role not built yet", new TeamRoleNotBuiltError("reader"), "permanent"],
  ["the agy backstop", new Error("Antigravity CLI timed out after 13 min"), "timeout"],
  ["a call timeout by name", named("CallTimeoutError", "call exceeded"), "timeout"],
  ["Abo: every login failed (a login's own auth line says timed out)", sub("subscription call failed (every Gemini-Abo login failed — a@b.test: authentication failed or timed out)"), "quota"],
  ["Abo: a timeout inside a subscription failure", sub("subscription call failed (Antigravity CLI timed out after 30 min)"), "timeout"],
  ["Abo: the payload cannot be served", sub("payload not CLI-servable (audio / File-API part / over the 32 MB attachment cap)"), "permanent"],
  ["a prompt past one command line, by name", new GeminiCliPromptTooLargeError(142_918), "permanent"],
  ["…and wrapped, though its byte count reads „429“", sub(`subscription call failed (${new GeminiCliPromptTooLargeError(142_918).message})`), "permanent"],
  ["Abo: provider not available", sub("subscription provider not available for this account (allowlist or credentials)"), "long_park"],
  ["Abo: an empty login pool waits for the night, not for its retries", sub("subscription call failed (no Gemini-Abo login is available to this account — every login is reserved for another account, paused, or removed in Settings)"), "long_park"],
  ["Abo: an unknown reason stays transient", sub("subscription call failed (socket hang up)"), "transient"],
  ["the Abo prefix is never read (a step label saying quota)", sub("subscription call failed (ECONNRESET)", "quota 429 exhausted"), "transient"],
  ["the API's resource exhausted", new Error("[429 Too Many Requests] Resource has been exhausted (e.g. check quota)."), "quota"],
  ["a quota word in any case", new Error("QUOTA exceeded for model"), "quota"],
  ["a thrown string", "quota", "quota"],
  ["anything else", new Error("socket hang up"), "transient"],
  ["nothing at all", undefined, "transient"],
];
for (const [name, err, want] of classes) check(`${name} → ${want}`, classifyFailure(err) === want, classifyFailure(err));

// §2 failureAction, parkUntil
console.log("§2 what a failure does");
const now = at("2026-10-12T10:00:00Z"); // Monday 12:00 CEST
const task = (attempts: number, parkCount = 0) => ({ attempts, maxAttempts: 3, parkCount });
const a1 = failureAction("transient", task(1), now);
const a2 = failureAction("transient", task(2), now);
check("transient: first retry after 60 s, avoiding the login", a1.kind === "retry" && a1.notBeforeMs === now + 60_000 && a1.avoidLogin);
check("transient: second retry after 300 s", a2.kind === "retry" && a2.notBeforeMs === now + 300_000);
const a3 = failureAction("transient", task(3), now);
check("transient: fails after the third attempt", a3.kind === "fail" && a3.error === TEAM_TASK_ERRORS.transient);
const t1 = failureAction("timeout", task(1), now);
check("timeout: retries at once on another login", t1.kind === "retry" && t1.notBeforeMs === now);
const t3 = failureAction("timeout", task(3), now);
check("timeout: fails with its own reason after the last attempt", t3.kind === "fail" && t3.error === TEAM_TASK_ERRORS.timeout);
const p3 = failureAction("parse_miss", task(3), now);
check("a parse miss after the last attempt fails as unreadable", p3.kind === "fail" && p3.error === TEAM_TASK_ERRORS.parse);
check("a stop cancels, a fence requeues with the attempt refunded",
  failureAction("cancelled", task(1), now).kind === "cancel" && JSON.stringify(failureAction("fenced", task(3), now)) === JSON.stringify({ kind: "requeue", refund: true }));
const perm = failureAction("permanent", task(1), now, T, sub("payload not CLI-servable (x)"));
const notBuilt = failureAction("permanent", task(1), now, T, new TeamRoleNotBuiltError("builder"));
check("permanent fails at once: too large vs not built yet",
  perm.kind === "fail" && perm.error === "Datei zu groß für das Abo" && notBuilt.kind === "fail" && notBuilt.error === "noch nicht gebaut");
const blocked = sub("subscription call failed (Antigravity CLI error: Your previous response was blocked by content safety filters)");
const blockedT = failureAction(classifyFailure(blocked), { ...task(1), role: "transcriber" }, now, T, blocked);
const blockedB = failureAction(classifyFailure(blocked), { ...task(1), role: "builder" }, now, T, blocked);
check("[P9d review FID-6] a transcriber's content-safety block fails at once (its pages are read in groups); another role still retries",
  blockedT.kind === "fail" && blockedT.error === TEAM_TASK_ERRORS.contentBlock && blockedB.kind === "retry"
  && failureAction("transient", { ...task(1), role: "transcriber" }, now, T, sub("transcriber down")).kind === "retry");
const nightAfter = nextNightStart(now);
const q = [0, 1, 2, 5].map((c) => parkUntil("quota", c, now));
check("quota ladder: +15 min, +60 min, then [P9h3] +30 min a time, not the night", q[0] === now + 15 * MIN && q[1] === now + 60 * MIN && q[2] === now + 30 * MIN && q[3] === now + 30 * MIN, q.map(utc).join(" "));
check("credits wait an hour, an unavailable provider the night", parkUntil("credits", 4, now) === now + CREDITS_PARK_MS && parkUntil("long_park", 0, now) === nightAfter);
const qa = failureAction("quota", task(3, 1), now);
check("a quota failure parks even on the last attempt (refunded, not failed)", qa.kind === "park" && qa.reason === "quota" && qa.notBeforeMs === now + 60 * MIN);
const shortLadder = { ...T, quotaParkLadderMs: [5 * MIN] } as ConceptPolicy["team"];
check("the ladder comes from the policy", parkUntil("quota", 0, now, shortLadder) === now + 5 * MIN && parkUntil("quota", 1, now, shortLadder) === now + 30 * MIN);
// SEC-03 (its table: test-concept-library.ts)
check("a reason in his language, else generic", taskErrorText(TEAM_TASK_ERRORS.cap, "english") === "Call limit reached"
  && taskErrorText("Call limit reached", "german") === TEAM_TASK_ERRORS.cap && taskErrorText("Freitext", "german") === "unerwarteter Fehler");

// §3 laneAccepts
console.log("§3 lanes");
const abo0: LaneSpec = { id: aboLaneId("L1"), kind: "abo", loginId: "L1", email: "a@b.test", index: 0 };
const abo1: LaneSpec = { id: aboLaneId("L2"), kind: "abo", loginId: "L2", email: "c@d.test", index: 1 };
const api: LaneSpec = { id: "api:0", kind: "api", loginId: null, email: null, index: 0 };
const code: LaneSpec = { id: "code", kind: "code", loginId: null, email: null, index: 0 };
const PRO = "gemini-cli-pro-latest";
const FLASH = "gemini-cli-flash-latest";
const micro = { priorityClass: PRIORITY_CLASS.interactive, role: "grader_micro" as const, model: FLASH };
const reader = { priorityClass: PRIORITY_CLASS.uploadFirst, role: "reader" as const, model: PRO };
const verifier = { priorityClass: PRIORITY_CLASS.upload, role: "verifier" as const, model: FLASH };
const barrier = { priorityClass: PRIORITY_CLASS.upload, role: "barrier" as const, model: null };
const apiReader = { ...reader, model: "gemini-pro-latest" };
const calm: LaneContext = { aboLanes: 1, sitting: false, paced: false, yielding: false, quotaPaused: false };
const sitting: LaneContext = { ...calm, sitting: true };
const everything: LaneContext = { ...calm, sitting: true, paced: true, yielding: true, quotaPaused: true };
const shortVerifier = { ...T, singleLaneSittingP95Ms: 250_000 } as ConceptPolicy["team"];   // above the verifier's p95 (220 s since 2026-10-15), below the reader's (270 s)

check("code tasks only on the code lane, the code lane only code",
  laneAccepts(code, barrier, everything) && !laneAccepts(abo0, barrier, calm) && !laneAccepts(api, barrier, calm) && !laneAccepts(code, micro, calm));
check("an Abo model only on Abo lanes, any other model only on the API lane, no model nowhere",
  !laneAccepts(api, reader, calm) && !laneAccepts(abo0, apiReader, calm) && laneAccepts(api, apiReader, calm) && !laneAccepts(abo0, { ...reader, model: null }, calm));
check("class 0 is never held back (sitting, paced, yielding, quota pause)", laneAccepts(abo0, micro, everything) && laneAccepts({ ...abo0, index: 0 }, micro, { ...everything, aboLanes: 3 }));
check("one lane, he is not sitting: background runs", laneAccepts(abo0, reader, calm) && laneAccepts(abo0, verifier, calm));
check("one lane, he is sitting: no reader, no verifier (p95 220 s > 60 s)", !laneAccepts(abo0, reader, sitting) && !laneAccepts(abo0, verifier, sitting));
check("…a role within the short limit may run while he sits", laneAccepts(abo0, verifier, sitting, shortVerifier) && !laneAccepts(abo0, reader, sitting, shortVerifier));
const quietFor = (ms: number | null, interactiveOpen: boolean | undefined): LaneContext => ({ ...sitting, interactiveOpen, sinceLastAttemptMs: ms });
check("exception (a): nothing interactive open and his last answer > 3 min ago", laneAccepts(abo0, reader, quietFor(3 * MIN + 1, false)));
check("exception (a): not at exactly 3 min, not at 2 min", !laneAccepts(abo0, reader, quietFor(3 * MIN, false)) && !laneAccepts(abo0, reader, quietFor(2 * MIN, false)));
check("exception (a): not while a grade is queued or running", !laneAccepts(abo0, reader, quietFor(30 * MIN, true)));
check("exception (a): an unknown interactive state never opens it", !laneAccepts(abo0, reader, quietFor(30 * MIN, undefined)));
check("exception (a): no answer yet counts as quiet", laneAccepts(abo0, reader, quietFor(null, false)));
const starved = (ms: number): LaneContext => ({ ...sitting, interactiveOpen: true, sinceLastAttemptMs: 0, oldestBackgroundWaitMs: ms });
check("exception (b): the oldest ready background task waited > 20 min", laneAccepts(abo0, reader, starved(20 * MIN + 1)) && !laneAccepts(abo0, reader, starved(20 * MIN)));
check("exceptions never lift pacing, polite yield or the quota pause",
  !laneAccepts(abo0, reader, { ...starved(60 * MIN), paced: true }) && !laneAccepts(abo0, reader, { ...quietFor(30 * MIN, false), yielding: true })
  && !laneAccepts(abo0, reader, { ...starved(60 * MIN), quotaPaused: true }));
check("the thresholds come from the policy",
  laneAccepts(abo0, reader, quietFor(2 * MIN, false), { ...T, sittingQuietMs: MIN } as ConceptPolicy["team"])
  && laneAccepts(abo0, reader, starved(6 * MIN), { ...T, backgroundMaxWaitMs: 5 * MIN } as ConceptPolicy["team"]));
const two: LaneContext = { ...calm, aboLanes: 2 };
check("two lanes: lane 0 keeps long background roles off", !laneAccepts(abo0, reader, two) && !laneAccepts(abo0, verifier, two));
check("two lanes: lane 0 takes a short role only while he is not sitting",
  laneAccepts(abo0, verifier, two, shortVerifier) && !laneAccepts(abo0, verifier, { ...two, sitting: true }, shortVerifier));
check("two lanes: the other lane takes everything, even while he sits", laneAccepts(abo1, reader, { ...two, sitting: true }) && laneAccepts(abo1, verifier, { ...two, sitting: true }));
check("two lanes: pacing and polite yield hold the other lane too", !laneAccepts(abo1, reader, { ...two, paced: true }) && !laneAccepts(abo1, reader, { ...two, yielding: true }));
check("API lane: background waits only for the quota pause (yield and pacing are the Abo's)",
  laneAccepts(api, apiReader, { ...sitting, yielding: true, paced: true }) && !laneAccepts(api, apiReader, { ...calm, quotaPaused: true }));
check("a task avoiding its login prefers another lane only when there is one",
  prefersOtherLane(abo0, "L1", 2) && !prefersOtherLane(abo0, "L1", 1) && !prefersOtherLane(abo1, "L1", 2) && !prefersOtherLane(api, "L1", 2));

// §4 deadlines, order, launch, poll, priority
console.log("§4 deadlines, order, launch rule, polls, grading priority");
check("deadline = clamp(3 × p95, 4, 20 min) for graders, else 20 min",
  roleDeadlineMs("grader_micro") === 480_000 && roleDeadlineMs("reader") === 20 * MIN && roleDeadlineMs("barrier") === DEADLINE_MIN_MS
  && roleDeadlineMs("grader_deep") === 480_000);
const rows = [
  { id: "c", priorityClass: 2, priority: 90, createdAt: 3 }, { id: "a", priorityClass: 0, priority: 10, createdAt: 9 },
  { id: "d", priorityClass: 2, priority: 90, createdAt: 1 }, { id: "b", priorityClass: 1, priority: 100, createdAt: 5 }, { id: "e", priorityClass: 2, priority: 95, createdAt: 7 },
];
check("claim order: class up, priority down, oldest first", [...rows].sort(taskOrder).map((r) => r.id).join("") === "abedc");
check("launch: a 10-min call at minute 44 still fits, at minute 45 nothing launches",
  launchAllowed(0, 44 * MIN, 10 * MIN) && !launchAllowed(0, 45 * MIN, MIN) && launchAllowed(0, 35 * MIN, 20 * MIN) && !launchAllowed(0, 40 * MIN, 20 * MIN));
check("poll kick: only when the heartbeat is older than 2 min and work is ready",
  pollShouldKick(null, now, 1) && !pollShouldKick(null, now, 0) && !pollShouldKick(now - 2 * MIN, now, 5) && pollShouldKick(now - 2 * MIN - 1, now, 5) && !pollShouldKick(now - 10 * MIN, now, 0));
const gp = (p: Partial<Parameters<typeof gradingPriority>[0]>) => gradingPriority({ examInDays: null, weak: false, kern: false, confidence: null, role: "grader_deep", ...p });
check("near exam > weak > Kern > the rest", gp({ examInDays: 21 }) > gp({ weak: true, kern: true, role: "grader_micro", confidence: "sure" }) && gp({ weak: true }) > gp({ kern: true, role: "grader_micro", confidence: "sure" }) && gp({ kern: true }) > gp({ role: "grader_micro", confidence: "sure" }));
check("the closer the exam, the higher; beyond 21 days or past, no exam bonus", gp({ examInDays: 2 }) > gp({ examInDays: 3 }) && gp({ examInDays: 22 }) === gp({}) && gp({ examInDays: -1 }) === gp({}) && gp({ examInDays: 0 }) === 4010);
check("roles: micro > mock > deep > appeal; „sicher“ a little ahead",
  gp({ role: "grader_micro" }) > gp({ role: "mock" }) && gp({ role: "mock" }) > gp({ role: "grader_deep" }) && gp({ role: "grader_deep" }) > gp({ role: "appeal" }) && gp({ confidence: "sure" }) === gp({}) + 5);

// §5 nights, weeks, lane ids
console.log("§5 nights, weeks, lane ids");
check("summer: the night starts at 02:00 CEST = 00:00 UTC", utc(nextNightStart(at("2026-09-25T12:00:00Z"))) === "2026-09-26T00:00:00.000Z");
check("strictly after: at 02:00 itself the next night is tomorrow's", utc(nextNightStart(at("2026-09-26T00:00:00Z"))) === "2026-09-27T00:00:00.000Z" && utc(nextNightStart(at("2026-09-25T23:59:00Z"))) === "2026-09-26T00:00:00.000Z");
check("winter: 02:00 CET = 01:00 UTC", utc(nextNightStart(at("2026-12-10T12:00:00Z"))) === "2026-12-11T01:00:00.000Z");
check("spring switch: 02:00 does not exist, the night starts at 03:00 CEST", utc(nightStartOn("2026-03-29")) === "2026-03-29T01:00:00.000Z" && utc(nextNightStart(at("2026-03-28T12:00:00Z"))) === "2026-03-29T01:00:00.000Z");
check("autumn switch: the first 02:00 counts, the next night is winter time",
  utc(nightStartOn("2026-10-25")) === "2026-10-25T00:00:00.000Z" && utc(nextNightStart(at("2026-10-25T12:00:00Z"))) === "2026-10-26T01:00:00.000Z");
const nn = nextNight(at("2026-10-12T20:00:00Z"));
check("a deferring reducer targets the next night by its date", nn.studyDay === "2026-10-13" && utc(nn.startMs) === "2026-10-13T00:00:00.000Z", `${nn.studyDay} ${utc(nn.startMs)}`);
check("ISO weeks (the year of the Thursday)", isoWeekOf("2026-09-26") === "2026-W39" && isoWeekOf("2027-01-01") === "2026-W53" && isoWeekOf("2024-12-30") === "2025-W01" && isoWeekOf("2026-01-01") === "2026-W01");
const due = (nowIso: string, activeIso: string | null) => periodicDue(at(nowIso), activeIso ? at(activeIso) : null);
const d1 = due("2026-09-26T00:30:00Z", null); // Saturday 02:30 CEST
check("Saturday 02:30: tonight's night and this week's run", d1.nights.length === 1 && d1.nights[0].studyDay === "2026-09-26" && utc(d1.nights[0].startMs) === "2026-09-26T00:00:00.000Z" && d1.week === "2026-W39", JSON.stringify(d1));
const d2 = due("2026-09-25T10:00:00Z", null);
check("Friday noon, no desk visit today: nothing", d2.nights.length === 0 && d2.week === null);
const d3 = due("2026-09-25T10:00:00Z", "2026-09-25T09:00:00Z");
check("Friday noon after a deck read today: the study day's night", d3.nights.length === 1 && d3.nights[0].studyDay === "2026-09-25");
check("a visit that belongs to yesterday's study day (03:30) does not count", due("2026-09-25T10:00:00Z", "2026-09-25T01:30:00Z").nights.length === 0);
const d5 = due("2026-09-25T22:30:00Z", "2026-09-25T22:00:00Z"); // Saturday 00:30 CEST, still study day Friday
check("00:30 is still the evening's study day; the week waits for 02:00", d5.nights.length === 1 && d5.nights[0].studyDay === "2026-09-25" && d5.week === null);
check("in [02:00, 04:00) only the coming day's night, even after a visit", due("2026-09-26T01:30:00Z", "2026-09-26T01:00:00Z").nights.map((n) => n.studyDay).join() === "2026-09-26");
check("Sunday still ensures the week, Monday no longer", due("2026-09-27T10:00:00Z", null).week === "2026-W39" && due("2026-09-28T10:00:00Z", null).week === null);
check("lane ids carry the login", laneLoginId(aboLaneId("L7")) === "L7" && laneLoginId("api:0") === null && laneLoginId("code") === null && laneLoginId("L9") === "L9" && laneLoginId(null) === null);

// §6 the DAG
console.log("§6 DAG templates and group closure");
check("task keys join parts; an empty part is refused", taskKey("verify", "build:study:0", 1) === "verify:build:study:0:1" && (() => { try { taskKey("gr", ""); return false; } catch { return true; } })());
check("chunks of at most n", JSON.stringify(chunk([1, 2, 3, 4, 5, 6, 7], 3)) === "[[1,2,3],[4,5,6],[7]]" && chunk([1, 2], 0).length === 2);
check("a targeted retry once: :r1, never :r2", narrowKey("qa:f1-f9") === "qa:f1-f9:r1" && narrowKey("qa:f1-f9:r1") === null);
const parts = (n: number) => JSON.stringify(readerParts(n));
check("reader parts: one per started 30 pages, one page of overlap",
  parts(0) === "[]" && parts(1) === "[[1,1]]" && parts(30) === "[[1,30]]" && parts(31) === "[[1,16],[16,31]]" && parts(45) === "[[1,23],[23,45]]"
  && parts(60) === "[[1,31],[31,60]]" && parts(61) === "[[1,21],[21,41],[41,61]]", `${parts(31)} ${parts(60)} ${parts(61)}`);
const up = uploadStart({ uploadId: "up1", sources: [{ sourceId: "s1", pageCount: 45 }, { sourceId: "s2", pageCount: 12 }, { sourceId: "s3", pageCount: 0 }] });
const readers = up.filter((t) => t.role === "reader");
check("upload start: one reader per part, keys in upload order, class 1 priority 100",
  readers.map((t) => t.key).join() === "reader:0,reader:1,reader:2" && readers.every((t) => t.groupKey === GROUP.read && t.priorityClass === PRIORITY_CLASS.uploadFirst && t.priority === 100)
  && JSON.stringify(readers[1].input) === JSON.stringify({ uploadId: "up1", sourceId: "s1", pages: [23, 45], part: 1, parts: 2, mode: "new" }) && (readers[2].input as { sourceId: string }).sourceId === "s2");
const c1 = up.find((t) => t.key === C1_KEY);
// P9b: no verify runs before the tier settle (c1 → gap builds → settle → verifies → c2), so c1 waits for read and build only.
check("upload start: c1 waits for read and build and runs whatever failed",
  !!c1 && c1.role === "barrier" && JSON.stringify(c1.deps) === JSON.stringify([groupDep(GROUP.read), groupDep(GROUP.build)]) && c1.onDepFail === "run");
const imp = importStart({ lectureId: "l1", uploadId: "u1", examInDays: 12 });
check("import: class 5, oldest exam first, c1 also waits for the intake",
  imp.every((t) => t.priorityClass === PRIORITY_CLASS.backfill && t.priority === -12) && JSON.stringify(imp[1].deps) === JSON.stringify(["intake", groupDep(GROUP.read), groupDep(GROUP.build)])
  && importPriority(null) < importPriority(200));
check("grade tasks: class 0, gr:<id>, a regrade its own key",
  gradeTask({ attemptId: "a1", role: "grader_micro", priority: 30 }).key === "gr:a1" && gradeTask({ attemptId: "a1", role: "grader_micro", priority: 30 }).priorityClass === 0
  && regradeTask({ attemptId: "a1", role: "grader_deep", priority: 0 }, 2).key === "gr:a1:g2");
// A grade's targeted retry and his first regrade must never share a key: the second enqueue would
// read as "already there" and his answer would stay ungraded (P2 review; docs/concepts-team.md › "Queue").
const regrades = [1, 2, 3].map((n) => regradeKey("a1", n));
check("a regrade never collides with a grade's :r1, and a regrade may narrow once",
  !regrades.includes(narrowKey(gradeKey("a1")) as string) && regrades.every((k) => narrowKey(k) === `${k}:r1` && narrowKey(`${k}:r1`) === null) && new Set(regrades).size === 3, regrades.join());
const ms = mockSubmitTasks([{ attemptId: "m1", role: "grader_deep", priority: 20 }, { attemptId: "m2", role: "grader_micro", priority: 20 }]);
check("mock submit: every answer graded, every open answer audited after its own grade, a micro answer never",
  ms.map((t) => `${t.key}<${(t.deps ?? []).join("+")}>`).join() === "gr:m1<>,au:m1<gr:m1>,gr:m2<>" && ms[1].role === "grader_audit" && ms[1].priorityClass === PRIORITY_CLASS.upload
  && (auditTask("a9").deps ?? []).length === 0, ms.map((t) => t.key).join());
const nightAt = new Date("2026-10-13T00:00:00Z");
check("night start: plan_night at the night's 02:00, class 3", JSON.stringify(nightStart("2026-10-13", nightAt).map((t) => [t.key, t.role, t.priorityClass, t.notBefore?.toISOString()])) === JSON.stringify([["plan_night", "plan_night", 3, "2026-10-13T00:00:00.000Z"]]));
const rv = reverifyStart({ itemId: "i1", factIds: [], reason: "slide_differs" });
check("reverify: a slide_differs report runs at class 1; resolve waits for what exists",
  rv.every((t) => t.priorityClass === PRIORITY_CLASS.uploadFirst) && JSON.stringify(rv.at(-1)?.deps) === JSON.stringify(["chk:item:i1"]) && rv.at(-1)?.onDepFail === "run");
const order = enqueueOrder([
  { key: "link", deps: ["c2"] }, { key: "c2", deps: [groupDep(GROUP.gap)] }, { key: "gap:0", groupKey: GROUP.gap }, { key: "x", deps: ["y"] }, { key: "gap:1", groupKey: GROUP.gap }, { key: "y", deps: ["x"] },
]);
check("creation order: groups before their barrier, deps before dependants, a cycle last", order.map((t) => t.key).join() === "gap:0,gap:1,c2,link,x,y", order.map((t) => t.key).join());
const KINDS: RunKind[] = ["upload", "import", "sheet", "grade", "mock", "appeal", "merge", "night", "week", "reverify", "hall", "attach"];
for (const kind of KINDS) {
  const v = groupClosureViolations(templateShape(kind));
  check(`group closure holds on the ${kind} template`, v.length === 0, v.join(" | "));
}
check("assertGroupClosure passes a closed DAG", (() => { try { assertGroupClosure(templateShape("upload")); return true; } catch { return false; } })());
const broken = templateShape("upload").map((n): DagNode => (n.key === C1_KEY ? { ...n, deps: [groupDep(GROUP.build)] } : n));
const bv = groupClosureViolations(broken);
check("c1 without the read group would open before the builds exist — caught", bv.some((v) => v.includes("build:study:0")) && (() => { try { assertGroupClosure(broken); return false; } catch { return true; } })(), bv.join(" | "));
const late: DagNode[] = [
  { key: "a", groupKey: "quick" }, { key: "b", deps: ["a"] }, { key: "late", groupKey: "quick", createdBy: "b" }, { key: "bar", deps: [groupDep(GROUP.quick)] },
];
check("a group grown by a task downstream of nothing the barrier waits on — caught", groupClosureViolations(late).some((v) => v.includes("late")));
check("…but fine once the barrier also waits for its creator", groupClosureViolations(late.map((n) => (n.key === "bar" ? { ...n, deps: [groupDep(GROUP.quick), "b"] } : n))).length === 0);
// P9b: the settle opens after the gap group and c2 after every verify — a Kern repair in group verify included.
const shape = templateShape("upload");
const early = shape.map((n): DagNode => (n.key === "c2" ? { ...n, deps: [] } : n.key === "repair:unit2" ? { ...n, groupKey: GROUP.build } : n));
check("the upload template: transcriber and its :r1 in group read, the settle after the gaps, c2 after the verifies it enqueued",
  shape.some((n) => n.key === "transcribe:src1:0" && n.groupKey === GROUP.read) && shape.some((n) => n.key === "transcribe:src1:0:r1" && n.createdBy === "transcribe:src1:0")
  && JSON.stringify(shape.find((n) => n.key === "settle")?.deps) === JSON.stringify([groupDep(GROUP.gap)]) && shape.find((n) => n.key === "c2")?.createdBy === "settle"
  && JSON.stringify(shape.find((n) => n.key === "build:precision:0")?.deps) === JSON.stringify([groupDep(GROUP.read)]));
check("…a verifier's repair put in the build group would grow it after c1 opened — caught", groupClosureViolations(early).some((v) => v.includes("repair:unit2")), groupClosureViolations(early).join(" | "));
check("an unknown dep and a barrier inside its own group are caught",
  groupClosureViolations([{ key: "x", deps: ["nope"] }]).length === 1 && groupClosureViolations([{ key: "g", groupKey: "gap", deps: [groupDep(GROUP.gap)] }]).length === 1);

if (failures) {
  console.error(`\n${failures} teampolicy check(s) failed.`);
  process.exit(1);
}
console.log("\nAll teampolicy checks passed.");
