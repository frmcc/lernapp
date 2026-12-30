// @suite teamtutor
// Konzept-Lernen team engine — the tutors (docs/concepts-tutors.md): the pure rules.
// Proof, the picture, what the authors and the head tutor see of it, the follow-up question.
/*
 * Pure (no database, no model call); statistics fixtures (root rule 12). The database half: tests/test-team-tutor-db.ts.
 * §1 an answer as a tutor reads it — what a question expects, what a grade's marks say, the order of reading.
 * §2 the picture — a quote is searched in the answer it names; a pattern without proof is dropped, one from a single question
 *    is a hint; an answer and its follow-up are one question; GROWN needs a wrong answer and a later right one; FOLLOW's gates.
 * §3 what the others see — an author gets firm patterns of its concepts or the whole module only; the head tutor's keys; the
 *    sentence nobody wrote.
 * §4 the follow-up question — it quotes him word for word, invents nothing, does not give its answer away.
 * §5 the parsers — blocks by field, no raw-text fallback.
 * §6 the roles and their policy.
 */
import { dayOfIso } from "../src/lib/concepts/concept-calendar";
import type { ItemElement, ItemSecret } from "../src/lib/concepts/concept-item-types";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { ROLE_STATIC, TEAM_RUN_CAPS } from "../src/lib/concepts/concept-team-contract";
import * as T from "../src/lib/concepts/concept-tutor";
import * as IO from "../src/lib/quiz/team-tutor-io";
import { NIGHT_RESERVE_CALLS, TUTOR_CALLS } from "../src/lib/team/team-night";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const P = CONCEPT_POLICY.tutor, TODAY = "2026-11-11", DAY = dayOfIso(TODAY);

let seq = 0;
const answer = (over: Partial<T.TutorAnswer> = {}): T.TutorAnswer => {
  const n = ++seq;
  return { id: `a${n}`, itemId: `i${n}`, rootItemId: `i${n}`, conceptId: "c-var", concept: "Varianz", family: "deep", depth: 2, followUp: false, day: "2026-11-09", gradedAt: `2026-11-09T10:${String(n % 60).padStart(2, "0")}:00.000Z`,
    asked: "Was sagt die Varianz über die Daten?", expected: ["wie weit die Werte streuen"], wrote: "Man quadriert die Abweichungen und teilt durch n.", gaveUp: false, confidence: null, verdict: "partial", missed: [], wrong: [], confusedWith: null, seen: true, fresh: true, ...over };
};
const reply = (over: Partial<T.TutorReply> = {}): T.TutorReply => ({ summary: "Er kennt die Formeln.", voice: null, patterns: [], grown: [], follows: [], ...over });
const picture = (r: T.TutorReply, rows: T.TutorAnswer[]) => T.pictureOfReply(r, new Map(rows.map((a, i) => [`A${i + 1}`, a])), new Map([["C1", "c-var"], ["C2", "c-sd"]]), { semester: 3, subjectMain: "Statistik II", day: TODAY });

console.log("§1 an answer as a tutor reads it");
const el = (id: string, text: string): ItemElement => ({ id, text, factIds: [`f-${id}`], core: true, kind: "fact" });
const deep: ItemSecret = { family: "retry", elements: [el("E1", "die mittlere quadrierte Abweichung"), el("E2", "sie misst die Streuung")] };
check("what a question expects, in its elements' words", eq(T.expectedLines(deep), ["die mittlere quadrierte Abweichung", "sie misst die Streuung"]) && eq(T.expectedLines(null), []));
const said = T.marksSaid([{ id: "E1", mark: "present" }, { id: "E2", mark: "absent" }, { id: "E9", mark: "absent" }] as never, T.elementTexts(deep));
check("a grade's marks: what he left out in words; a mark of an unknown element says nothing", eq(said, { missed: ["sie misst die Streuung"], wrong: [] }), said);
const wrong = T.marksSaid([{ id: "E1", mark: "wrong", quote: "die Wurzel", verified: true }, { id: "E2", mark: "partial" }] as never, T.elementTexts(deep));
check("…and what he said that is wrong, with his words", wrong.wrong[0].includes("he wrote „die Wurzel“") && wrong.missed[0].endsWith("(partly there)"), wrong);
const r1 = answer({ fresh: false, verdict: "pass", gradedAt: "2026-11-08T10:00:00.000Z" }), r2 = answer({ fresh: false, verdict: "fail", gradedAt: "2026-11-01T10:00:00.000Z" }), r3 = answer({ fresh: true, verdict: "pass", gradedAt: "2026-11-10T10:00:00.000Z" });
check("read first: the new answers, then older ones that were not right, then older right ones; shown in his order", eq(T.rankAnswers([r1, r2, r3]).map((a) => a.id), [r3.id, r2.id, r1.id]) && eq(T.rankAnswers([r1, r2, r3], 2).map((a) => a.id), [r3.id, r2.id])
  && eq(T.inOrder([r3, r1, r2]).map((a) => a.id), [r2.id, r1.id, r3.id]));

console.log("§2 the picture and its proof");
const calc1 = answer(), calc2 = answer({ wrote: "Die Standardabweichung ist die Wurzel aus der Varianz.", day: "2026-11-10" }), idk = answer({ wrote: "", gaveUp: true });
const pattern = (evidence: T.RawEvidence[], concepts: string[] = ["C1"]) => ({ what: "Er nennt die Rechnung statt der Bedeutung.", ask: "Verlange die Bedeutung, nicht die Formel.", concepts, evidence });
const firm = picture(reply({ patterns: [pattern([{ key: "A1", quote: "„man quadriert die Abweichungen“" }, { key: "a2", quote: "Wurzel aus der Varianz" }])] }), [calc1, calc2]);
check("a pattern with his words from two questions is firm; the quote is stored in HIS spelling, its concepts by id", firm.picture.patterns.length === 1 && firm.picture.patterns[0].firm && eq(firm.picture.patterns[0].conceptIds, ["c-var"])
  && firm.picture.patterns[0].evidence.some((e) => e.quote === "Man quadriert die Abweichungen") && !firm.warnings.length, firm);
const fake = picture(reply({ patterns: [pattern([{ key: "A1", quote: "Ich verstehe Statistik einfach nicht" }]), pattern([{ key: "A9", quote: "Man quadriert" }])] }), [calc1, calc2]);
check("a quote he never wrote, or one of an answer that was not shown, is no proof: the pattern is dropped, and said so", !fake.picture.patterns.length && fake.warnings.length === 4, fake.warnings);
const single = picture(reply({ patterns: [pattern([{ key: "A1", quote: "Man quadriert die Abweichungen" }])] }), [calc1]);
check("one question is a hint, never firm", single.picture.patterns.length === 1 && !single.picture.patterns[0].firm);
const child = answer({ rootItemId: calc1.itemId, followUp: true, wrote: "Man quadriert sie eben." });
const same = picture(reply({ patterns: [pattern([{ key: "A1", quote: "Man quadriert" }, { key: "A2", quote: "Man quadriert" }])] }), [calc1, child]);
check("an answer and the follow-up on it are ONE question", !same.picture.patterns[0].firm && same.picture.patterns[0].evidence.length === 2);
const gave = picture(reply({ patterns: [pattern([{ key: "A1", quote: "-" }, { key: "A2", quote: "-" }])] }), [idk, calc1]);
check("a „Weiß ich nicht“ may be named without a quote, an answer with words may not", gave.picture.patterns[0].evidence.length === 1 && gave.picture.patterns[0].evidence[0].attemptId === idk.id, gave);
const early = answer({ verdict: "fail", gradedAt: "2026-11-02T10:00:00.000Z", wrote: "Die Varianz ist der Mittelwert." }), late = answer({ verdict: "pass", gradedAt: "2026-11-09T10:00:00.000Z", wrote: "Die Varianz misst die Streuung." });
const grown = (rows: T.TutorAnswer[]) => picture(reply({ grown: [{ what: "Er trennt Lage und Streuung.", evidence: [{ key: "A1", quote: "Die Varianz" }, { key: "A2", quote: "Die Varianz" }] }] }), rows).picture.grown.length;
check("GROWN: an answer that was not right and a LATER one that was — never the other way round", grown([early, late]) === 1 && grown([{ ...early, verdict: "pass" }, { ...late, verdict: "fail" }]) === 0 && grown([late, late]) === 0);
const follow = (a: T.TutorAnswer, quote = "Man quadriert die Abweichungen") => { const p = picture(reply({ follows: [{ key: "A1", quote, why: "warum quadriert", aim: "ob er den Grund kennt" }] }), [a]); return p.picture.follows.length ? "ok" : p.warnings[0].split("dropped: ")[1]; };
check("FOLLOW: his exact words, a result he has seen, not a follow-up again, not older than the days", follow(calc1) === "ok" && follow(calc1, "Man addiert die Abweichungen") === "his words are not in it" && follow(calc1, "Man") === "his words are not in it"
  && follow({ ...calc1, seen: false }) === "he has not seen its result" && follow({ ...calc1, followUp: true }) === "it answers a follow-up already" && follow({ ...calc1, day: "2026-10-20" }) === "it is too old");
const many = picture(reply({ patterns: Array.from({ length: 7 }, () => pattern([{ key: "A1", quote: "Man quadriert" }])) }), [calc1]);
check(`at most ${P.patternsMax} patterns`, many.picture.patterns.length === P.patternsMax);
const voice = (rows: T.TutorAnswer[]) => picture(reply({ voice: { text: "knapp, in Rechenschritten", evidence: rows.map((a, i) => ({ key: `A${i + 1}`, quote: a.wrote.split(" ").slice(0, 3).join(" ") })) } }), rows).picture.voice;
check("how he writes needs two of his answers", voice([calc1, calc2])?.text === "knapp, in Rechenschritten" && voice([calc1]) === null);
check("the picture says how far it read and how much was new; it reads back, a foreign one is null", firm.picture.readThrough === [calc1.gradedAt, calc2.gradedAt].sort()[1] && firm.picture.answers === 2 && firm.picture.fresh === 2
  && eq(T.parsePicture(JSON.stringify(firm.picture)), firm.picture) && T.parsePicture("{\"v\":2}") === null && T.parsePicture("x") === null && T.parsePicture(null) === null);

console.log("§3 what the others see of it");
const pic: T.ModulePicture = { ...firm.picture, patterns: [firm.picture.patterns[0], { ...single.picture.patterns[0], what: "Ein Hinweis aus einer Frage." }] };
const lines = T.learnerLines(pic, new Set(["c-var"]), DAY);
check("an author reads the firm pattern with his words and what to ask — never the hint from one question, never a grade", !!lines && lines.includes("PATTERN_1: Er nennt die Rechnung") && lines.includes("HE_WROTE: „") && lines.includes("ASK_SO_THAT: Verlange die Bedeutung")
  && !lines.includes("Ein Hinweis") && !/right|wrong|partial|fail|pass/.test(lines), lines);
check("other concepts: nothing, and the call goes out as if there were no tutors; a pattern of the whole module reaches every author", T.learnerLines(pic, new Set(["c-other"]), DAY) === null && T.learnerLines(null, new Set(["c-var"]), DAY) === null
  && !!T.learnerLines({ ...pic, patterns: [{ ...pic.patterns[0], conceptIds: [] }] }, new Set(["c-other"]), DAY));
check(`…and only while an answer behind it lies in the last ${P.windowDays} days`, T.learnerLines(pic, new Set(["c-var"]), DAY + P.windowDays + 5) === null);
const withFollows: T.ModulePicture = { ...pic, follows: [{ attemptId: "x1", day: "2026-11-10", quote: "Man quadriert", why: "warum", aim: "Grund" }, { attemptId: "x2", day: "2026-11-10", quote: "teilt durch n", why: "warum n", aim: "Grund" }, { attemptId: "x3", day: "2026-10-01", quote: "alt", why: "", aim: "" }] };
const seen = T.renderPictures([withFollows], DAY, new Set(["x1"]));
check("the head tutor: the hint marked as one, the answers to come back to under keys — none that had its follow-up, none too old", seen.text.includes("one question so far, a hint") && seen.text.includes("PATTERN (2 questions)") && eq(seen.keys, { F1: "x2" }) && seen.text.includes("F1 (2026-11-10): he wrote „teilt durch n“"), seen);
const words = T.pictureWords([withFollows]);
check("a note may quote only what he wrote: an invented sentence is found, a real one, a button's name and a short term are not", T.inventedQuote("Du schreibst oft „ich weiß nicht, was das bedeutet“.", words) === "ich weiß nicht, was das bedeutet"
  && T.inventedQuote("Du schreibst „Man quadriert die Abweichungen“.", words) === null && T.inventedQuote("Schalte „Aufholen“ ein.", words) === null && T.inventedQuote("Kein Zitat.", []) === null);

console.log("§4 the follow-up question");
const needs = [el("E1", "Durch das Quadrieren heben sich positive und negative Abweichungen nicht auf")], wrote = calc1.wrote, asked = calc1.asked;
const problem = (text: string, by = needs) => T.followProblem(text, wrote, by, asked);
check("a question on his own words passes", problem("Du hast geschrieben: „Man quadriert die Abweichungen“. Was ginge schief, wenn man es ließe?") === null, problem("Du hast geschrieben: „Man quadriert die Abweichungen“. Was ginge schief, wenn man es ließe?"));
check("without his words, with invented ones, too short, too long: none", problem("Was ginge schief, wenn man die Abweichungen nicht quadriert?") === "it does not quote his answer" && !!problem("Du schreibst „Man quadriert“ und „das macht man eben immer so“. Warum?")?.startsWith("it quotes words he did not write")
  && problem("„Man quadriert“?") === "too short" && problem(`„Man quadriert“ ${"und warum ".repeat(60)}?`) === "too long");
check("one that gives its answer away: none", problem("Du schreibst „Man quadriert die Abweichungen“. Stimmt es, dass sich durch das Quadrieren positive und negative Abweichungen nicht aufheben?") === "it gives its answer away",
  problem("Du schreibst „Man quadriert die Abweichungen“. Stimmt es, dass sich durch das Quadrieren positive und negative Abweichungen nicht aufheben?"));

console.log("§5 the parsers");
const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");
const t = IO.parseTutorReply([B("READ", "SUMMARY: Er kennt die Formeln."), B("VOICE", "TEXT: knapp", "EVIDENCE:", "A1: „Man quadriert“", "- A2: „Wurzel“"),
  B("PATTERN", "WHAT: Rechnung statt Bedeutung", "ASK: verlange die Bedeutung", "CONCEPTS: C1, C2", "EVIDENCE:", "A1: „Man quadriert“", "**A3**: -"), B("PATTERN", "WHAT: -", "EVIDENCE:", "A1: x"),
  B("GROWN", "WHAT: trennt Lage und Streuung", "EVIDENCE:", "A1: „a“", "A2: „b“"), B("FOLLOW", "ANSWER: A2", "QUOTE: „Wurzel aus der Varianz“", "WHY: Grund fehlt", "AIM: ob er ihn kennt")].join("\n"));
check("a tutor's reply: READ, VOICE, PATTERN, GROWN, FOLLOW with their proofs; a block without its line is dropped", t.ok && t.value.summary === "Er kennt die Formeln." && eq(t.value.voice?.evidence.map((e) => e.key), ["A1", "A2"])
  && t.value.patterns.length === 1 && eq(t.value.patterns[0].concepts, ["C1", "C2"]) && eq(t.value.patterns[0].evidence.map((e) => e.key), ["A1", "A3"]) && t.value.grown.length === 1 && t.value.follows[0].key === "A2" && t.warnings.length === 1, t);
check("no READ, no reply; an unclosed block is truncation", !IO.parseTutorReply("Er rechnet gern.").ok && IO.parseTutorReply(`${B("READ", "SUMMARY: x")}\n===PATTERN_START===\nWHAT: y`).truncated);
const f = IO.parseFollowReply([B("QUESTION", "PICK: Q1", "NEEDS: F1, F3", "SKIP: -", "TEXT: Du hast „Man quadriert“ geschrieben. Warum?"), B("QUESTION", "PICK: Q2", "NEEDS: -", "SKIP: kein Fakt deckt es", "TEXT: -"), B("QUESTION", "PICK: Q1", "NEEDS: F1", "TEXT: noch eine")].join("\n"));
check("a follow-up reply: the question with its facts, the skip with its reason, a second of the same pick ignored; his quote's marks stay", f.ok && eq(f.value.questions, [{ key: "Q1", needs: ["F1", "F3"], text: "Du hast „Man quadriert“ geschrieben. Warum?" }])
  && eq(f.value.skipped, [{ key: "Q2", reason: "kein Fakt deckt es" }]) && f.warnings.length === 1 && !IO.parseFollowReply("nichts").ok, f);

console.log("§6 the roles and their policy");
const R = ROLE_STATIC;
check("the tutor and the follow-up author: flash, degrade, their own meters, no run kind of their own", (["tutor", "author_follow"] as const).every((r) => R[r].tier === "flash" && R[r].onFail === "degrade") && R.tutor.meterLabel === "concept_team_tutor"
  && R.author_follow.meterLabel === "concept_team_follow" && !("tutor" in TEAM_RUN_CAPS));
check("their calls come on top of the night's: the authors keep the 26 they had", TUTOR_CALLS === P.modulesPerNight + 4 && NIGHT_RESERVE_CALLS === 4 + TUTOR_CALLS && TEAM_RUN_CAPS.night - NIGHT_RESERVE_CALLS === 26, [TUTOR_CALLS, NIGHT_RESERVE_CALLS, TEAM_RUN_CAPS.night]);
check("the policy as shipped: on, at most 4 modules and 2 follow-ups a night, a pattern from 2 questions on, 60 days", P.on === true && P.modulesPerNight === 4 && P.freshMin === 3 && P.followPerNight === 2 && P.firmQuestions === 2 && P.windowDays === 60 && P.followKeepDays === 4, P);

console.log(failures ? `\n${failures} FAIL` : "\nteamtutor (pure): all passed");
process.exit(failures ? 1 : 0);
