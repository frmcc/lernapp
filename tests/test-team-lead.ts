// @suite teamlead
// Konzept-Lernen team engine — the team lead (owner, 2026-11-28; docs/concepts-lead.md): its pure rules — the due rule, the brief's text, the reply parser.
/*
 * Pure (no database, no model call); statistics fixtures (root rule 12). The database half: tests/test-team-lead-db.ts.
 * §1 the signature holds his inputs only, `leadDue` (first, changed, heartbeat, quiet), the deltas, the text.
 * §2 the parser — one STATUS, notes need a topic and a text, a close that is also written is dropped.
 * §3 the role's static facts (`ROLE_STATIC.lead`) and its policy.
 */
import * as B from "../src/lib/concepts/concept-lead-brief";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { ROLE_STATIC, TEAM_RUN_CAPS } from "../src/lib/concepts/concept-team-contract";
import * as IO from "../src/lib/quiz/team-lead-io";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Brief = B.LeadBrief;
const SEM = 3, STAT = "Statistik II", METH = "Methodenlehre";
const S = { topicOf: B.topicOf };

console.log("§1 pure: the signature, the due rule, the deltas, the text");
const mod = (name: string, over: Partial<Brief["modules"][number]> = {}): Brief["modules"][number] => ({
  name, semester: SEM, lectures: 3, lastUpload: "2026-11-05", exam: null, daysToExam: null, switches: [],
  kern: { rows: 2, started: 0, withoutCard: 0 }, t1: { waiting: 5, learning: 0, known: 0, parked: 0 }, t2: { waiting: 2, known: 0, parked: 0 }, overdue: 0, answers14: 0, right14: 0, ...over,
});
const brief = (over: Partial<Brief> = {}): Brief => ({
  v: 1, day: "2026-11-11", semester: SEM, activity: { lastAnswer: null, studied14: 0, answers7: 0, right7: 0, answersEver: 0 },
  uploads: { lectures: 4, last7: 4, last28: 4, lastUpload: "2026-11-05" }, modules: [mod(STAT), mod(METH, { lectures: 1 })], modulesLeftOut: 0,
  parked: { t1: 0, t2: 0, changed7: 0 }, nights: { done: 7, degraded: 0, failed: 0, failures: [] }, builds: { done: 2, degraded: 0, failed: 0, failures: [] }, queue: { open: 0, oldestDays: 0 }, ...over,
});
const b0 = brief(), sig0 = B.leadSignature(b0);
const moved = brief({ day: "2026-11-13", parked: { t1: 40, t2: 9, changed7: 49 }, modules: [mod(STAT, { overdue: 30, t1: { waiting: 1, learning: 0, known: 0, parked: 4 }, daysToExam: 12 }), mod(METH, { lectures: 1 })] });
check("what the planner moves by itself and what drifts with the calendar leave the signature alone (parked, overdue, waiting, the day)", B.leadSignature(moved) === sig0);
check("his inputs change it: an answer, a lecture, an exam date, a switch", [
  brief({ activity: { ...b0.activity, answersEver: 1 } }), brief({ uploads: { ...b0.uploads, lectures: 5 } }),
  brief({ modules: [mod(STAT, { exam: "2027-02-10" }), mod(METH, { lectures: 1 })] }), brief({ modules: [mod(STAT, { switches: ["paused"] }), mod(METH, { lectures: 1 })] }),
].every((x) => B.leadSignature(x) !== sig0));
const fail = { role: "author_quick", error: "Fehlgeschlagen nach allen Versuchen (keine Karte mehr zu schreiben)", n: 16 };
check("a failure appearing changes it, the same failure counted higher does not; a stuck queue changes it", B.leadSignature(brief({ nights: { ...b0.nights, failures: [fail] } })) !== sig0
  && B.leadSignature(brief({ nights: { ...b0.nights, failures: [fail] } })) === B.leadSignature(brief({ nights: { ...b0.nights, failures: [{ ...fail, n: 32 }] } }))
  && B.leadSignature(brief({ queue: { open: 3, oldestDays: B.LEAD_QUEUE_STUCK_DAYS } })) !== sig0 && B.leadSignature(brief({ queue: { open: 3, oldestDays: 1 } })) === sig0);
check("due: the first brief, a changed signature, the heartbeat; else quiet", eq(B.leadDue(b0, null, 7), { due: true, why: "first" })
  && eq(B.leadDue(brief({ activity: { ...b0.activity, answersEver: 3 } }), { day: "2026-11-10", signature: sig0 }, 7), { due: true, why: "changed" })
  && eq(B.leadDue(brief({ day: "2026-11-17" }), { day: "2026-11-10", signature: sig0 }, 7), { due: true, why: "heartbeat" })
  && eq(B.leadDue(brief({ day: "2026-11-16" }), { day: "2026-11-10", signature: sig0 }, 7), { due: false, why: "quiet" })
  && eq(B.leadDue(brief({ day: "2027-11-10" }), { day: "2026-11-10", signature: sig0 }, 0), { due: false, why: "quiet" }));
const later = brief({ day: "2026-11-14", activity: { lastAnswer: "2026-11-13", studied14: 2, answers7: 12, right7: 9, answersEver: 12 }, uploads: { ...b0.uploads, lectures: 6 }, parked: { t1: 40, t2: 0, changed7: 40 },
  modules: [mod(STAT, { exam: "2027-02-10", daysToExam: 88, switches: ["nur_t1"], kern: { rows: 2, started: 1, withoutCard: 1 } }), mod(METH, { lectures: 1 })] });
check("the deltas name what moved since the last call's brief", eq(B.briefDeltas(later, b0),
  ["answers +12", "lectures +2", "parked T1 +40", `„${STAT}“ exam date none → 2027-02-10`, `„${STAT}“ switches none → nur_t1`, `„${STAT}“ Kern without a question +1`]) && eq(B.briefDeltas(b0, null), []));
const text = B.renderBrief(later, b0);
check("the text: labelled lines, his numbers, the SINCE line, one line per module — and no time measurement anywhere", text.startsWith("DAY: 2026-11-14 (Saturday)\nSEMESTER: 3\n")
  && text.includes("ACTIVITY: last answer 2026-11-13 (1 days ago) · studied on 2 of the last 14 days · last 7 days: 12 answers, 75 % right · ever: 12 answers")
  && text.includes("SINCE_LAST_BRIEF (2026-11-11): answers +12 · lectures +2") && text.includes(`- ${STAT} | semester 3 | 3 lectures, last upload 2026-11-05 | exam 2027-02-10 (in 88 days) | switches: nur_t1 | Kern: 2 rows, 1 started, 1 without a question`)
  && text.includes(`- ${METH} | semester 3 | 1 lectures, last upload 2026-11-05 | NO exam date | switches: none`) && !/minute|second|duration|\bms\b/i.test(text.slice(0, text.indexOf("PLANNER_RULES"))), text);
const rules = B.plannerRules();
check("the planner's rules close the text, rendered from the policy: the intake cap, the days until a unit is parked, the sweep days, a module without an exam date", text.endsWith(rules.join("\n")) && rules.length === 7
  && rules[0].includes(`${CONCEPT_POLICY.calendar.weekdayMinutes[0]} minutes`) && rules[0].includes(`at most ${CONCEPT_POLICY.planner.intakeCap} new units`)
  && rules[1].includes(`within ${CONCEPT_POLICY.planner.t1IntakeDebtStudyDays} study days`) && rules[1].includes(`within ${CONCEPT_POLICY.planner.intakeDebtStudyDays},`)
  && rules[2].includes(`days ${CONCEPT_POLICY.window.t3SweepFrom} to ${CONCEPT_POLICY.window.t3SweepTo} before`) && rules[2].includes("NO exam date has no such days"), rules);
check("…and „Aufholen“ by its name on his screen: what it brings back, that nothing is parked while on, the intake cap that still holds — a switch word of a module's line",
  rules[5].startsWith("- switch aufholen (on his screen „Aufholen“") && rules[5].includes("nothing of that module is parked") && rules[5].includes(`at most ${CONCEPT_POLICY.planner.intakeCap} new units a day`)
  && (B.LEAD_SWITCHES as readonly string[]).includes("aufholen"), rules[5]);
check("…and „Klausur-Sprint“ by its name on his screen: overdue on purpose, no backlog, nothing parked, the month from the policy",
  rules[6].startsWith("- switch klausur_sprint (on his screen „Klausur-Sprint“)") && rules[6].includes(`last ${CONCEPT_POLICY.sprint.days} days`) && rules[6].includes("no backlog") && rules[6].includes("nothing of it is parked")
  && (B.LEAD_SWITCHES as readonly string[]).includes("klausur_sprint"), rules[6]);
check("the same record gives the same text; a first brief says so; a stored snapshot reads back, a foreign one is null", B.renderBrief(later, b0) === text && B.renderBrief(b0).includes("SINCE_LAST_BRIEF: this is the first brief")
  && eq(B.parseBrief(JSON.stringify(later)), later) && B.parseBrief("{\"v\":2}") === null && B.parseBrief("not json") === null);

console.log("§2 the parser");
const blk = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
const good = IO.parseLeadReply([blk("STATUS", "STATE: act", "SUMMARY: Vier Module ohne Klausurtermin, 906 Fakten geparkt."),
  blk("NOTE", "TOPIC: Klausurtermine fehlen", "FOR: student", "TEXT: Bei vier Modulen fehlt der Klausurtermin.", "WHY: 4 von 6 Modulen ohne Termin"),
  blk("FOLLOW", "PICK: F2", "AIM: ob er den Unterschied sieht"), blk("FOLLOW", "PICK: -", "AIM: x"),
  blk("NOTE", "TOPIC: parken_halten", "FOR: team", "TEXT: Ich würde das Parken anhalten, solange er nicht lernt.", "WHY: -"),
  blk("CLOSE", "TOPIC: alte_notiz")].join("\n"));
check("STATUS, the answer it comes back to (a FOLLOW without a key is none), two notes (a topic becomes a slug, FOR decides the audience, an empty WHY is empty) and a close", good.ok && good.value.state === "act" && good.value.summary.startsWith("Vier Module")
  && eq(good.value.notes.map((n) => [n.topic, n.audience, n.why]), [["klausurtermine_fehlen", "student", "4 von 6 Modulen ohne Termin"], ["parken_halten", "team", ""]]) && eq(good.value.closes, ["alte_notiz"]) && eq(good.value.follows, [{ key: "F2", aim: "ob er den Unterschied sieht" }]), good);
const quiet = IO.parseLeadReply(blk("STATUS", "STATE: quiet = nichts zu sagen", "SUMMARY: -"));
check("a quiet night is a whole reply: STATUS alone, no note", quiet.ok && quiet.value.state === "quiet" && quiet.value.summary === "" && !quiet.value.notes.length && !quiet.value.closes.length, quiet);
const odd = IO.parseLeadReply([blk("STATUS", "STATE: alarm", "SUMMARY: x"), blk("NOTE", "TOPIC: -", "FOR: student", "TEXT: ohne Thema"), blk("NOTE", "TOPIC: thema_a", "FOR: student", "TEXT: -"),
  blk("NOTE", "TOPIC: thema_b", "TEXT: erste"), blk("NOTE", "TOPIC: thema_b", "TEXT: zweite"), blk("CLOSE", "TOPIC: thema_b"), "===NOTE_START===\nTOPIC: offen"].join("\n"));
check("an unknown STATE reads watch; a note without a usable topic or a text is dropped; a topic twice keeps the first; FOR missing = team; a close that is also written is dropped; an unclosed NOTE is truncation",
  odd.ok && odd.value.state === "watch" && eq(odd.value.notes.map((n) => [n.topic, n.audience, n.text]), [["thema_b", "team", "erste"]]) && !odd.value.closes.length && odd.truncated && odd.warnings.length === 5, odd);
check("no STATUS, no reply (never a raw-text fallback)", !IO.parseLeadReply("Alles gut, nichts zu tun.").ok && !IO.parseLeadReply(blk("NOTE", "TOPIC: x_y_z", "TEXT: t")).ok);
check("topics: lower case, a–z 0–9 _, 3–40 characters", S.topicOf("  Klausur-Termine FEHLEN!  ") === "klausur_termine_fehlen" && S.topicOf("ab") === null && S.topicOf(null) === null && (S.topicOf("x".repeat(80)) ?? "").length === 40);


console.log("§3 the role and its policy");
const R = ROLE_STATIC.lead, P = CONCEPT_POLICY.lead;
check("the team lead: flash in its own phase, degrades, composes concept_lead + concept_language, no run kind of its own (it rides the night's cap)",
  R.tier === "flash" && R.phase === "lead" && R.onFail === "degrade" && R.stepKey === "next_quiz" && R.meterLabel === "concept_team_lead"
  && eq([...R.promptKeys], ["concept_lead", "concept_language"]) && !("lead" in TEAM_RUN_CAPS));
check("the policy as shipped: on, a weekly heartbeat, few notes, a ceiling on everything kept", P.on === true && P.everyDays === 7 && P.studentPerNight === 2 && P.teamPerNight === 3
  && P.notesOpenMax === 3 && P.noteDays === 21 && P.reopenDays === 7 && P.memoryNotes === 8 && P.keepDays === 180, P);

console.log(failures ? `\n${failures} FAIL` : "\nteamlead (pure): all passed");
process.exit(failures ? 1 : 0);
