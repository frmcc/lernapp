// @suite teampolicy
// Konzept-Lernen team engine — the Abo session width (P9i) in the pure lane policy: slot lane ids and lane 0.
/*
 * Second file of `npm run test:teampolicy` (no database, no model; the lanes themselves come from
 * src/lib/team/team-drain.ts › lanesFor, which imports the database: suite teamdrain). Pinned:
 *   - lane ids: slot 0 keeps `abo:<loginId>` (the id of the one lane per login before P9i), slot k ≥ 1
 *     is `abo:<loginId>:<k>`, and `laneLoginId` gives the login for every slot — so stale recovery's
 *     avoidLoginId names the login, never a slot; API and code lanes name none;
 *   - `laneAccepts` unchanged, read with slots: `aboLanes` counts every login's every slot, lane 0 is
 *     the first login's slot 0. On ONE login of width 3, lane 0 keeps long background roles off
 *     (sitting or not) and takes a short one only while he is away, so one session of his login
 *     stays free for interactive work; slots 1 and 2 take everything, even while he sits; pacing,
 *     polite yield and the quota pause hold every slot; width 1 keeps the single-lane sitting rule;
 *   - `prefersOtherLane` compares logins: a task avoiding L1 prefers another lane on any L1 slot.
 * Test content is statistics only (root rule 12).
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "../src/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "../src/lib/concepts/concept-team-contract";
import { aboLaneId, laneAccepts, laneLoginId, prefersOtherLane, type LaneContext, type LaneSpec } from "../src/lib/concepts/concept-team-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const T = CONCEPT_POLICY.team;
const MIN = 60_000;

console.log("§1 slot lane ids");
check("slot 0 keeps the pre-P9i id, slot k ≥ 1 appends :k", aboLaneId("L1") === "abo:L1" && aboLaneId("L1", 0) === "abo:L1" && aboLaneId("L1", 1) === "abo:L1:1" && aboLaneId("builtin", 7) === "abo:builtin:7");
check("every slot names its login", [0, 1, 2, 7].every((k) => laneLoginId(aboLaneId("ckvarianz01", k)) === "ckvarianz01") && laneLoginId("abo:builtin:3") === "builtin");
check("a login id that ends in digits keeps them (only a :k suffix is a slot)", laneLoginId("abo:L90") === "L90" && laneLoginId("abo:L9:0") === "L9" && laneLoginId(aboLaneId("L9", 12)) === "L9");
check("the API and code lanes name no login; an empty Abo id none; a bare id is a login", laneLoginId("api:1") === null && laneLoginId("code") === null && laneLoginId("abo:") === null && laneLoginId("abo::2") === null && laneLoginId("L9") === "L9" && laneLoginId(undefined) === null);

console.log("§2 lane 0 on one login of width 3");
// lanesFor's order for one login at width 3: abo:L1#0, abo:L1:1#1, abo:L1:2#2 (pinned in teamdrain).
const slot = (k: number, login = "L1", index = k): LaneSpec => ({ id: aboLaneId(login, k), kind: "abo", loginId: login, email: `${login}@example.test`, index });
const [s0, s1, s2] = [slot(0), slot(1), slot(2)];
const PRO = "gemini-cli-pro-latest";
const FLASH = "gemini-cli-flash-latest";
const micro = { priorityClass: PRIORITY_CLASS.interactive, role: "grader_micro" as const, model: FLASH };
const reader = { priorityClass: PRIORITY_CLASS.uploadFirst, role: "reader" as const, model: PRO };
const builder = { priorityClass: PRIORITY_CLASS.upload, role: "builder" as const, model: FLASH };
const verifier = { priorityClass: PRIORITY_CLASS.upload, role: "verifier" as const, model: FLASH };
const away: LaneContext = { aboLanes: 3, sitting: false, paced: false, yielding: false, quotaPaused: false };
const sits: LaneContext = { ...away, sitting: true };
// A verifier within the short limit stands in for a short background role (none is short at 60 s).
const shortVerifier = { ...T, singleLaneSittingP95Ms: 250_000 } as ConceptPolicy["team"];   // above the verifier's p95 (220 s since 2026-10-15), below the reader's (270 s)

check("lane 0 always takes interactive work (sitting, paced, yielding, quota pause)",
  laneAccepts(s0, micro, away) && laneAccepts(s0, micro, { ...sits, paced: true, yielding: true, quotaPaused: true }));
check("lane 0 keeps long background roles off, sitting or not",
  [reader, builder, verifier].every((t) => !laneAccepts(s0, t, away) && !laneAccepts(s0, t, sits)));
check("…a short background role only while he is away", laneAccepts(s0, verifier, away, shortVerifier) && !laneAccepts(s0, verifier, sits, shortVerifier));
check("slots 1 and 2 of the same login take every background role, even while he sits",
  [s1, s2].every((l) => [reader, builder, verifier].every((t) => laneAccepts(l, t, away) && laneAccepts(l, t, sits))));
check("pacing, polite yield and the quota pause hold every slot (never class 0)",
  [s1, s2].every((l) => !laneAccepts(l, reader, { ...away, paced: true }) && !laneAccepts(l, reader, { ...away, yielding: true }) && !laneAccepts(l, reader, { ...away, quotaPaused: true }) && laneAccepts(l, micro, { ...away, paced: true })));
const quiet: LaneContext = { ...sits, aboLanes: 1, interactiveOpen: false, sinceLastAttemptMs: 30 * MIN };
check("width 1 keeps the single-lane sitting rule and its exceptions (P9i changes nothing there)",
  !laneAccepts(s0, reader, { ...sits, aboLanes: 1 }) && laneAccepts(s0, reader, { ...away, aboLanes: 1 }) && laneAccepts(s0, reader, quiet));

console.log("§3 lane 0 across logins, and the avoided login");
// Two logins at width 2, slot-major: abo:L1#0, abo:L2#1, abo:L1:1#2, abo:L2:1#3.
const two = { ...away, aboLanes: 4 };
const [a0, b0, a1, b1] = [slot(0, "L1", 0), slot(0, "L2", 1), slot(1, "L1", 2), slot(1, "L2", 3)];
check("only the first login's slot 0 is lane 0: the other three lanes take the reader while he sits",
  !laneAccepts(a0, reader, { ...two, sitting: true }) && [b0, a1, b1].every((l) => laneAccepts(l, reader, { ...two, sitting: true })));
check("a task avoiding L1 prefers another lane on every L1 slot, never on L2's",
  prefersOtherLane(a0, "L1", 4) && prefersOtherLane(a1, "L1", 4) && !prefersOtherLane(b0, "L1", 4) && !prefersOtherLane(b1, "L1", 4));
check("…and on one login of width 3 as well (the drainer finds no other login and takes it there)",
  prefersOtherLane(s1, "L1", 3) && prefersOtherLane(s2, "L1", 3) && !prefersOtherLane(s1, "L2", 3) && !prefersOtherLane(s0, "L1", 1));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall team-policy width checks passed");
