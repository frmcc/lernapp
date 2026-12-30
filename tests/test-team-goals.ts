// @suite teamgoals
// Konzept-Lernen team engine — the lecturer's own objectives and check questions (the goal reader, owner 2026-10-15), pure:
// no database, no model; statistics only (root rule 12).
/*
 * What `src/lib/concepts/concept-goals.ts`, `src/lib/quiz/team-goals-io.ts` and the Reader's GOALS field promise:
 *   §1 the contract: role `goal_reader` (flash, phase read, degrades, concept_goals + concept_grounding, metered as
 *      concept_team_goals), the check-question headings it names, the reader's concept_read_goals, the scripted fake's
 *      „none“ for a script without the role;
 *   §2 the tasks: one goal reader per upload (group read, before the readers), every reader waits for it with
 *      `onDepFail` "run", the group closure of such a start, none for an upload without pages;
 *   §3 compose and parse: MODULE and every page with text behind the data line (FILE over several files), the pair
 *      texts as the system; OBJECTIVE / QUESTION / SUMMARY parsed by field, „-“ as no answer, „none“ a usable answer;
 *   §4 the check: only what stands verbatim on the slides (line breaks, bullets and numbers aside), an answer only where
 *      it is printed, one goal per text (the copy with an answer kept), reading order and code keys, the caps, a question
 *      the file marks as practice dropped;
 *   §5 the Reader join: GOALS parsed, kept only for verified goals, a goal unit T1 with its emphasis, the answer pages
 *      never skipped, the objectives slide skipped, a join without goals unchanged;
 *   §6 topic lectures and the view: each topic's share with its units' ids, a goal of no unit on every topic, the view
 *      objectives first with concept names and never an answer; the readers' LECTURER_GOALS lines.
 */
// SECTIONS (grep "^  // §"):
//   §1 contract · §2 tasks · §3 compose and parse · §4 the check · §5 the Reader join · §6 topic lectures and the view

import { CONCEPT_GOALS } from "../src/lib/prompts/quiz-concept-goals.prompt";
import { CONCEPT_GROUNDING } from "../src/lib/prompts/quiz-concept-grounding.prompt";
import { CONCEPT_READ_GOALS } from "../src/lib/prompts/quiz-concept-read-goals.prompt";
import { CONCEPT_TEAM_DATA } from "../src/lib/prompts/quiz-concept-team-data.prompt";
import { ROLE_STATIC, TEAM_ROLES, teamRunCap } from "../src/lib/concepts/concept-team-contract";
import { CONCEPT_METER_LABELS } from "../src/lib/concepts/concept-contract";
import { GROUP, groupClosureViolations, uploadStart } from "../src/lib/concepts/concept-team-dag";
import {
  GOALS_KEY, GOALS_MAX, GOALS_PRIORITY, GOAL_EMPHASIS, afterGoals, applyGoals, goalSkips, goalText, goalViewsOf, goalsOf, goalsOfTopic, planGoalsTask,
  verifyGoals, type GoalsTaskInput, type LecturerGoal,
} from "../src/lib/concepts/concept-goals";
import type { KnowledgePage, ReaderPart, ReaderReply } from "../src/lib/concepts/concept-knowledge";
import { reduceReader } from "../src/lib/concepts/concept-reader-join";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord, TeamCall } from "../src/lib/concepts/concept-team-types";
import { goalLines, goalsIO, parseGoalsReply } from "../src/lib/quiz/team-goals-io";
import { parseReaderReply } from "../src/lib/quiz/team-knowledge-parse";
import { GOALS_NONE_KEY, NO_GOALS_REPLY, scriptedGenerate } from "../src/lib/team/team-fake";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fill = (t: string, vars: Record<string, string | number>) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t);
const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[pdf]"));
const SRC = "src-statistik", SRC2 = "src-uebung";

/* ── a statistics deck with an objectives slide and check questions ───────────────────── */

const page = (n: number, title: string, lines: string[], sourceId = SRC): KnowledgePage => {
  const text = [title, ...lines].join("\n");
  return { sourceId, page: n, title, text, tableText: "", words: text.split(/\s+/).filter(Boolean).length, figureHeavy: false, textless: false };
};
const PAGES: KnowledgePage[] = [
  page(1, "Statistik I", ["Vorlesung 3: Streuungsmaße"]),
  page(2, "Lernziele dieser Sitzung", [
    "▪ Sie können die Varianz einer Stichprobe berechnen und",
    "interpretieren.",
    "▪ Sie können den Interquartilsabstand gegen Ausreißer abgrenzen.",
    "▪ Sie kennen die Spannweite als einfachstes Streuungsmaß.",
  ]),
  page(3, "Varianz", [
    "Die Varianz ist die mittlere quadrierte Abweichung der Messwerte vom Mittelwert.",
    "Die Standardabweichung ist die Wurzel aus der Varianz.",
  ]),
  page(4, "Interquartilsabstand", [
    "Der Interquartilsabstand ist die Differenz zwischen dem dritten und dem ersten Quartil.",
    "Ausreißer am Rand der Verteilung beeinflussen ihn kaum.",
  ]),
  page(5, "Überprüfung des Wissens", [
    "1. Welches Streuungsmaß ist die Wurzel aus der Varianz?",
    "2. Wie nennt man die Differenz zwischen größtem und kleinstem Messwert?",
  ]),
  page(6, "Überprüfung des Wissens", [
    "1. Welches Streuungsmaß ist die Wurzel aus der Varianz?",
    "▪ Standardabweichung",
    "2. Wie nennt man die Differenz zwischen größtem und kleinstem Messwert?",
    "▪ Spannweite",
  ]),
];
const O_VAR = "Sie können die Varianz einer Stichprobe berechnen und interpretieren.";
const O_IQR = "Sie können den Interquartilsabstand gegen Ausreißer abgrenzen.";
const O_RANGE = "Sie kennen die Spannweite als einfachstes Streuungsmaß.";
const Q_SD = "Welches Streuungsmaß ist die Wurzel aus der Varianz?";
const Q_RANGE = "Wie nennt man die Differenz zwischen größtem und kleinstem Messwert?";

const block = (name: string, fields: [string, string | number][]) => [`===${name}_START===`, ...fields.map(([k, v]) => `${k}: ${v}`), `===${name}_END===`].join("\n");
const GOOD_REPLY = [
  block("OBJECTIVE", [["PAGE", 2], ["TEXT", O_VAR]]),
  block("OBJECTIVE", [["PAGE", 2], ["TEXT", `„${O_IQR}“`]]),
  block("OBJECTIVE", [["PAGE", 2], ["TEXT", `▪ ${O_RANGE}`]]),
  block("QUESTION", [["PAGE", 5], ["QUESTION", `1. ${Q_SD}`], ["ANSWER", "Standardabweichung"], ["ANSWER_PAGE", 6]]),
  block("QUESTION", [["PAGE", 6], ["QUESTION", Q_RANGE], ["ANSWER", "Spannweite"], ["ANSWER_PAGE", "-"]]),
  block("SUMMARY", [["OBJECTIVES", 3], ["QUESTIONS", 2]]),
].join("\n");

const goalsOfReply = (raw: string, pages: readonly KnowledgePage[] = PAGES) => verifyGoals(parseGoalsReply(raw).value, pages);

async function main() {
  // §1 contract
  console.log("the contract: role goal_reader, the reader's addendum, the scripted fake");
  {
    const g = ROLE_STATIC.goal_reader;
    check("goal_reader: flash, phase read, degrades (the readers then go without LECTURER_GOALS), 3 attempts",
      g.tier === "flash" && g.phase === "read" && g.onFail === "degrade" && g.maxAttempts === 3 && g.p95Ms > g.p50Ms);
    check("its prompt keys: concept_goals, then concept_grounding (a knowledge role: the source binding, no concept_language)",
      eq([...g.promptKeys], ["concept_goals", "concept_grounding"]));
    check("metered as concept_team_goals, its own label", g.meterLabel === "concept_team_goals" && (CONCEPT_METER_LABELS as readonly string[]).includes("concept_team_goals")
      && TEAM_ROLES.filter((r) => ROLE_STATIC[r].meterLabel === "concept_team_goals").length === 1);
    check("the reader composes concept_read, concept_read_goals, concept_grounding", eq([...ROLE_STATIC.reader.promptKeys], ["concept_read", "concept_read_goals", "concept_grounding"]));
    check("both pairs carry DE and EN; the reader's addendum names LECTURER_GOALS and the GOALS field in both",
      !!CONCEPT_GOALS.de && !!CONCEPT_GOALS.en && ["de", "en"].every((l) => {
        const t = CONCEPT_READ_GOALS[l as "de" | "en"];
        return t.includes("<<<LECTURER_GOALS>>>") && t.includes("GOALS: [") && t.includes("GOALS: -");
      }));
    check("the goal reader's format names OBJECTIVE, QUESTION and SUMMARY in both halves",
      ["de", "en"].every((l) => ["===OBJECTIVE_START===", "===QUESTION_START===", "ANSWER_PAGE:", "===SUMMARY_START==="].every((m) => CONCEPT_GOALS[l as "de" | "en"].includes(m))));
    check("the check-question headings: Kontroll-, Lern- and Verständnisfragen in both halves, EN also in English",
      ["„Kontrollfragen“", "„Lernfragen“", "„Verständnisfragen“"].every((h) => CONCEPT_GOALS.de.includes(h))
      && ["“Kontrollfragen”", "“Lernfragen”", "“Verständnisfragen”", "“Check questions”", "“Comprehension questions”"].every((h) => CONCEPT_GOALS.en.includes(h)));
    check("the data pair has a goals label in both halves", ["de", "en"].every((l) => / goals=/.test(CONCEPT_TEAM_DATA[l as "de" | "en"])));
    const fake = scriptedGenerate({ "reader:default": "x" });
    const call = (label: string): TeamCall => ({
      model: "m", request: { contents: [{ role: "user", parts: [{ text: "MODULE: Statistik I" }] }], config: { systemInstruction: "s" } }, stepLabel: label as TeamCall["stepLabel"],
      userId: "u", language: "german", loginId: null, timeoutMin: 5, avoidLoginId: null, throwIfCancelled: async () => {}, onSpend: () => {}, progress: () => {},
    });
    const none = await fake(call("concept_team_goals"));
    check("a script without any goal_reader case: the fake answers „none“ under its built-in key", none.text === NO_GOALS_REPLY && fake.calls[0]?.key === GOALS_NONE_KEY
      && parseGoalsReply(none.text).ok && parseGoalsReply(none.text).value.objectives.length === 0);
    const loud = scriptedGenerate({ "goal_reader:#2": GOOD_REPLY });
    let threw = false;
    try { await loud(call("concept_team_goals")); } catch { threw = true; }
    check("a script naming a goal_reader case stays loud for a call it does not cover", threw);
  }

  // §2 tasks
  console.log("the tasks: one goal reader per upload, the readers wait for it");
  {
    const sources = [{ sourceId: SRC, pageCount: 64, name: "vl3.pdf" }, { sourceId: SRC2, pageCount: 2 }];
    const goals = planGoalsTask("up1", sources);
    check("one task: key goals, role goal_reader, group read, the reader's class, above the readers",
      !!goals && goals.key === GOALS_KEY && goals.role === "goal_reader" && goals.groupKey === GROUP.read && goals.priorityClass === 1 && goals.priority === GOALS_PRIORITY);
    check("its input: the upload and every file with pages, names kept", eq(goals?.input, { uploadId: "up1", sources: [{ sourceId: SRC, pageCount: 64, name: "vl3.pdf" }, { sourceId: SRC2, pageCount: 2 }] }));
    check("no task for an upload without a page", planGoalsTask("up1", [{ sourceId: SRC, pageCount: 0 }]) === null);
    const start = uploadStart({ uploadId: "up1", sources: sources.map((s) => ({ sourceId: s.sourceId, pageCount: s.pageCount })) });
    const tasks = afterGoals(start, goals);
    const readers = tasks.filter((t) => t.role === "reader");
    check("the goal reader comes first; every reader (3 parts + 1) waits for it, whatever its end (onDepFail run)",
      tasks[0]?.key === GOALS_KEY && readers.length === 4 && readers.every((r) => eq(r.deps, [GOALS_KEY]) && r.onDepFail === "run"));
    check("the barrier keeps its deps; nothing else changes", eq(tasks.slice(1).filter((t) => t.role !== "reader"), start.filter((t) => t.role !== "reader")));
    check("the group closure holds with the goal reader in group read", groupClosureViolations(tasks).length === 0, groupClosureViolations(tasks));
    check("without a goal reader the start is unchanged", eq(afterGoals(start, null), start));
    check("the upload's cap is its kind's: the +1 comes at run creation (extraCalls)", teamRunCap("upload", 25) === 40);
  }

  // §3 compose and parse
  console.log("compose and parse");
  {
    const run: RunRecord = { id: "run1", userId: "u", kind: "upload", status: "running", jobId: "run1", periodKey: null, language: "german", subjectMain: "Statistik I", priorityClass: 1, callCap: 41, callCount: 0, input: {} };
    const texts2 = new Map(PAGES.map((p) => [p.page, { text: p.text, tableText: "" }]));
    const ctx = (over: Partial<ComposeContext> = {}): ComposeContext => ({
      userId: "u", language: "german", now: new Date(0), run, pdf: async () => Buffer.from(""), formatReminder: false, onlyKeys: null, coalesced: null,
      pageTexts: async (sourceId, pages) => new Map(pages.flatMap((n) => {
        if (sourceId === SRC2) return n === 1 ? [[n, { text: "Übung\nAufgabe 1: Berechnen Sie die Varianz.", tableText: "" }] as const] : [];
        const t = texts2.get(n);
        return t ? [[n, t] as const] : [];
      })),
      ...over,
    });
    const task = (input: GoalsTaskInput): TaskRecord<GoalsTaskInput> => ({
      id: "t1", runId: "run1", userId: "u", key: GOALS_KEY, role: "goal_reader", tier: null, groupKey: GROUP.read, priorityClass: 1, priority: GOALS_PRIORITY,
      status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null,
      avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
    });
    const one = await goalsIO.compose(ctx(), task({ uploadId: "run1", sources: [{ sourceId: SRC, pageCount: 6 }] }));
    const parts = texts(one);
    check("system: the concept_goals and concept_grounding pair texts", one.request.config.systemInstruction === fill(`${CONCEPT_GOALS.de.trim()}\n\n${CONCEPT_GROUNDING.de.trim()}`, { ANCHOR_MAX_WORDS: 25, LANGUAGE: "Deutsch" }));
    check("user: MODULE, then the six pages with text, each behind the data line, no FILE for one file",
      parts[0] === "MODULE: Statistik I" && parts.length === 7 && parts.slice(1).every((p, i) => p.includes(`<<<PAGE ${i + 1}>>>`) && p.startsWith("Das Folgende ist der Folientext")) && !parts.some((p) => p.includes("FILE:")));
    const two = texts(await goalsIO.compose(ctx(), task({ uploadId: "run1", sources: [{ sourceId: SRC, pageCount: 6, name: "vl3.pdf" }, { sourceId: SRC2, pageCount: 3, name: "uebung.pdf" }] })));
    check("two files: FILE on every page, the second file's empty pages left out", two.length === 8 && two[1].includes("FILE: vl3.pdf") && two[7].includes("FILE: uebung.pdf"));
    const reminded = texts(await goalsIO.compose(ctx({ formatReminder: true }), task({ uploadId: "run1", sources: [{ sourceId: SRC, pageCount: 6 }] })));
    check("a total miss: the format reminder last", reminded.length === 8 && reminded[7] !== parts[6]);

    const parsed = parseGoalsReply(GOOD_REPLY);
    check("parse: 3 objectives, 2 questions by field, the answer page or null, no warning", parsed.ok && !parsed.truncated && parsed.value.objectives.length === 3
      && parsed.value.questions.length === 2 && parsed.value.questions[0].answerPage === 6 && parsed.value.questions[1].answerPage === null && parsed.warnings.length === 0, parsed.warnings);
    const none = parseGoalsReply(NO_GOALS_REPLY);
    check("„none“ is a usable answer", none.ok && !none.truncated && none.value.objectives.length + none.value.questions.length === 0);
    const dash = parseGoalsReply(block("QUESTION", [["PAGE", 5], ["QUESTION", Q_SD], ["ANSWER", "-"], ["ANSWER_PAGE", "-"]]));
    check("„-“ as ANSWER is none; no SUMMARY: truncated, still usable", dash.ok && dash.truncated && dash.value.questions[0].answer === "");
    const broken = parseGoalsReply(`${block("OBJECTIVE", [["PAGE", 2]])}\n===QUESTION_START===\nPAGE: 5\nQUESTION: ${Q_SD}`);
    check("an OBJECTIVE without TEXT dropped; an unclosed block is truncation", broken.value.objectives.length === 0 && broken.truncated && broken.warnings.some((w) => w.includes("unclosed")));
    check("no block at all: not usable", !parseGoalsReply("Hier sind die Lernziele: keine.").ok);
  }

  // §4 the check
  console.log("the check: only what stands verbatim on the slides");
  {
    const { goals, warnings } = goalsOfReply(GOOD_REPLY);
    check("3 objectives over a line break, a quote and a bullet: all found on p2, keyed O1–O3 in reading order",
      eq(goals.filter((g) => g.kind === "objective").map((g) => [g.key, g.page, g.text]), [["O1", 2, O_VAR], ["O2", 2, O_IQR], ["O3", 2, O_RANGE]]), warnings);
    check("2 questions: the list number off, Q1 on its page 5 with the answer of page 6, Q2 with its answer on page 6",
      eq(goals.filter((g) => g.kind === "question").map((g) => [g.key, g.page, g.text, g.answer, g.answerPage]), [["Q1", 5, Q_SD, "Standardabweichung", 6], ["Q2", 6, Q_RANGE, "Spannweite", 6]]));
    check("goalText: quotes, a list number and a bullet off, whitespace collapsed", goalText("„2.  Wie   nennt man\n die Spannweite?“") === "Wie nennt man die Spannweite?" && goalText("▪ Sie kennen x y") === "Sie kennen x y");
    const invented = goalsOfReply([
      block("OBJECTIVE", [["PAGE", 2], ["TEXT", "Sie können eine Regressionsgerade schätzen."]]),
      block("OBJECTIVE", [["PAGE", 2], ["TEXT", "Lernziele"]]),
      block("QUESTION", [["PAGE", 6], ["QUESTION", Q_SD], ["ANSWER", "die Varianz selbst"], ["ANSWER_PAGE", 6]]),
    ].join("\n"));
    check("an invented objective and a two-word heading are dropped and warned; an answer not printed beside its question is dropped, the question kept",
      invented.goals.length === 1 && invented.goals[0].kind === "question" && invented.goals[0].answer === null
      && invented.warnings.some((w) => w.includes("not on the slides")) && invented.warnings.some((w) => w.includes("under 3 words")) && invented.warnings.some((w) => w.includes("not beside it")), invented.warnings);
    const twice = goalsOfReply([
      block("QUESTION", [["PAGE", 5], ["QUESTION", Q_SD], ["ANSWER", "-"]]),
      block("QUESTION", [["PAGE", 6], ["QUESTION", Q_SD], ["ANSWER", "Standardabweichung"], ["ANSWER_PAGE", 6]]),
    ].join("\n"));
    check("a question copied twice is one goal: its first place, the answer of the copy that has one", twice.goals.length === 1 && twice.goals[0].page === 5 && twice.goals[0].answer === "Standardabweichung");
    const wrongPage = goalsOfReply(block("OBJECTIVE", [["PAGE", 9], ["TEXT", O_IQR]]));
    check("a wrong cited page: found on its real page", wrongPage.goals[0]?.page === 2);
    const many = goalsOfReply(Array.from({ length: GOALS_MAX.objective + 3 }, () => 0).map((_, i) => block("OBJECTIVE", [["PAGE", 3], ["TEXT", i % 2 ? "Die Standardabweichung ist die Wurzel aus der Varianz." : O_VAR]])).join("\n"));
    check("the same text twice is one goal (no cap hit from repeats)", many.goals.length === 2);
    const multi = [...PAGES, page(1, "Übung", ["Sie können die Varianz einer Stichprobe berechnen und interpretieren."], SRC2)];
    const across = verifyGoals({ objectives: [{ page: 1, text: O_VAR }], questions: [] }, multi);
    check("over two files the first file's copy wins (reading order: file, page, place)", across.goals[0]?.sourceId === SRC && across.goals[0]?.page === 2);
    const Q_ROBUST = "Welches Streuungsmaß ist robust gegen Ausreißer?", Q_IQR = "Was beschreibt der Interquartilsabstand genau?";
    const O_EXTRA = "Sie lösen jede Zusatzaufgabe zur Varianz ohne Hilfe.", Q_CALC = "Berechnen Sie die Spannweite der Werte 2, 4 und 9.";
    const drillPage = page(7, "Lernfragen", [`1. ${Q_ROBUST}`, "Nur zur Übung:", `2. ${Q_CALC}`, `3. ${Q_IQR}`, "4. Wie lautet die Formel der Varianz? (freiwillig)", O_EXTRA]);
    const drill = verifyGoals({ objectives: [{ page: 7, text: O_EXTRA }], questions: [Q_ROBUST, Q_CALC, Q_IQR, "Wie lautet die Formel der Varianz? (freiwillig)"]
      .map((question) => ({ page: 7, question, answer: "-", answerPage: null })) }, [...PAGES, drillPage]);
    check("practice: „Nur zur Übung:“ before a question or „(freiwillig)“ in it drops it, warned; the lead-in stops at the previous question; never an objective",
      eq(drill.goals.map((g) => [g.key, g.text]), [["O1", O_EXTRA], ["Q1", Q_ROBUST], ["Q2", Q_IQR]]) && drill.warnings.filter((w) => w.includes("practice")).length === 2, drill);
    check("goalsOf: a stored list read back, malformed entries dropped", eq(goalsOf([...goals, { key: "X", kind: "hint" }, null, 3]), goals) && eq(goalsOf("no"), []));
  }

  // §5 the Reader join
  console.log("the Reader join: GOALS, T1, emphasis, skips");
  {
    const { goals } = goalsOfReply(GOOD_REPLY);
    const unitBlock = (key: string, name: string, tier: string, page: number, anchor: string, goalField: string) => block("UNIT", [
      ["KEY", key], ["TOPIC", "T1"], ["NAME", name], ["KIND", "Definition"], ["KERN", "nein"], ["TRICKY", "nein"], ["TIER", tier], ["PRECISION", "nein"], ["SET_LIKE", "nein"],
      ["PAGES", page], ["ANCHOR", `„${anchor}“`], ["EMPHASIS", "-"], ["GOALS", goalField], ["DEPENDS_ON", "-"], ["CONFUSABLE_WITH", "-"], ["EXISTING", "-"],
    ]);
    const raw = [
      block("MAP", [["MATERIAL_LANGUAGE", "Deutsch"], ["DISCIPLINE", "statistics"], ["SUBFIELD", "Deskriptive Statistik"], ["MODULE_FIT", "ja"], ["ARGUMENT", "-"], ["NOTATION", "-"],
        ["SKIP", "S. 1: Titelfolie; S. 2: Lernziele; S. 5: Fragen; S. 6: Fragen"]]),
      block("TOPIC", [["KEY", "T1"], ["TITLE", "Streuungsmaße"], ["SUMMARY", "Varianz und Interquartilsabstand."]]),
      unitBlock("U1", "Varianz", "T2", 3, "Die Varianz ist die mittlere quadrierte Abweichung", "O1"),
      unitBlock("U2", "Interquartilsabstand", "T3", 4, "Der Interquartilsabstand ist die Differenz zwischen", "O2, Q7"),
      unitBlock("U3", "Standardabweichung", "T2", 3, "Die Standardabweichung ist die Wurzel aus der Varianz", "Q1"),
      unitBlock("U4", "Mittelwert", "T2", 3, "vom Mittelwert", "-"),
      block("SUMMARY", [["UNITS", 4], ["FIGURES", 0], ["LAST_PAGE_READ", 6]]),
    ].join("\n");
    const reply = parseReaderReply(raw, { pages: [1, 6] });
    check("the reader parse reads GOALS by field (keys only, „-“ none)", eq(reply.value.units.map((u) => u.goals), [["O1"], ["O2", "Q7"], ["Q1"], []]));
    const parts: ReaderPart[] = [{ key: "reader:0", sourceId: SRC, pages: [1, 6], reply: reply.value as ReaderReply }];
    const plain = reduceReader(parts, { pages: PAGES, kernCap: 3 });
    const withGoals = reduceReader(parts, { pages: PAGES, kernCap: 3, goals });
    const by = (j: typeof plain, name: string) => j.units.find((u) => u.name === name);
    check("without goals: tiers as the Reader gave, no GOALS on a joined unit", by(plain, "Varianz")?.tier === "T2" && by(plain, "Interquartilsabstand")?.tier === "T3"
      && plain.units.every((u) => u.goals === undefined));
    check("with goals: a unit naming one is T1 (T2 and T3 alike), the others keep theirs",
      by(withGoals, "Varianz")?.tier === "T1" && by(withGoals, "Interquartilsabstand")?.tier === "T1" && by(withGoals, "Standardabweichung")?.tier === "T1" && by(withGoals, "Mittelwert")?.tier === "T2");
    check("only verified keys stay (Q7 is none)", eq(by(withGoals, "Interquartilsabstand")?.goals, ["O2"]) && eq(by(withGoals, "Varianz")?.goals, ["O1"]));
    check("emphasis: an objective +2, a question +1", (by(withGoals, "Varianz")?.emphasis ?? 0) - (by(plain, "Varianz")?.emphasis ?? 0) === GOAL_EMPHASIS.objective
      && (by(withGoals, "Standardabweichung")?.emphasis ?? 0) - (by(plain, "Standardabweichung")?.emphasis ?? 0) === GOAL_EMPHASIS.question);
    const skipped = (j: typeof plain) => j.skips.map((s) => s.page).sort((a, b) => a - b);
    check("skips: the Reader's 1, 2, 5, 6 trusted without goals; with goals the answer page 6 is content again, 1, 2, 5 stay",
      eq(skipped(plain), [1, 2, 5, 6]) && eq(skipped(withGoals), [1, 2, 5]), [skipped(plain), skipped(withGoals)]);
    const unskipped: ReaderPart[] = [{ ...parts[0], reply: { ...(reply.value as ReaderReply), map: { ...(reply.value as ReaderReply).map!, skip: "S. 1: Titelfolie" } } }];
    check("an objectives slide the Reader kept is skipped as „Lernziele“ by code", reduceReader(unskipped, { pages: PAGES, kernCap: 3, goals }).skips.some((s) => s.page === 2 && s.reason === "Lernziele"));
    const draft: { goals: string[]; tier: "T1" | "T2" | "T3" }[] = [{ goals: ["o1", "Q2"], tier: "T3" }, { goals: [], tier: "T2" }];
    const em = [4, 1];
    applyGoals(draft, em, goals);
    check("applyGoals: keys upper-cased and checked, both kinds counted once, emphasis capped at 5", eq(draft[0].goals, ["O1", "Q2"]) && draft[0].tier === "T1" && em[0] === 5 && draft[1].tier === "T2" && em[1] === 1);
    check("goalSkips without goals returns the skips unchanged", eq(goalSkips([{ sourceId: SRC, page: 6, reason: "x" }], [], PAGES), [{ sourceId: SRC, page: 6, reason: "x" }]));
  }

  // §6 topic lectures and the view
  console.log("topic lectures, the view and the readers' lines");
  {
    const { goals } = goalsOfReply(GOOD_REPLY);
    const units = [
      { handle: "K1", topicRef: "T1", goals: ["O1"] }, { handle: "K2", topicRef: "T2", goals: ["O2"] }, { handle: "K3", topicRef: "T1", goals: ["O2", "Q1"] }, { handle: "K4", topicRef: "T2" },
    ];
    const ids = new Map([["K1", "c1"], ["K2", "c2"], ["K3", "c3"], ["K4", "c4"]]);
    const t1 = goalsOfTopic(goals, units, "T1", (h) => ids.get(h)), t2 = goalsOfTopic(goals, units, "T2", (h) => ids.get(h));
    check("topic T1: O1 (c1), O2 (its own c3 only), O3 and Q2 (no unit anywhere: every topic), Q1 (c3)",
      eq(t1.map((g) => [g.key, g.units]), [["O1", ["c1"]], ["O2", ["c3"]], ["O3", []], ["Q1", ["c3"]], ["Q2", []]]));
    check("topic T2: O2 (c2), O3 and Q2 — never a goal only another topic's units name", eq(t2.map((g) => [g.key, g.units]), [["O2", ["c2"]], ["O3", []], ["Q2", []]]));
    const names = new Map([["c1", "Varianz"], ["c3", "Interquartilsabstand"]]);
    const view = goalViewsOf(JSON.stringify([...t1].reverse()), names);
    check("the view: objectives first, concept names (a concept gone since left out), never an answer",
      eq(view.map((g) => [g.key, g.kind, g.concepts]), [["O3", "objective", []], ["O2", "objective", ["Interquartilsabstand"]], ["O1", "objective", ["Varianz"]], ["Q2", "question", []], ["Q1", "question", ["Interquartilsabstand"]]])
      && view.every((g) => !("answer" in g)));
    check("a broken stored value is no goal", eq(goalViewsOf("{", names), []) && eq(goalViewsOf("", names), []));
    const lines = goalLines(goals, "german").split("\n");
    check("LECTURER_GOALS lines: key, page and text; a question's answer after → with its page when it stands elsewhere",
      lines[0] === `O1 · S. 2 · ${O_VAR}` && lines[3] === `Q1 · S. 5 · ${Q_SD} → Standardabweichung (S. 6)` && lines[4] === `Q2 · S. 6 · ${Q_RANGE} → Spannweite`);
    check("in English „p.“", goalLines(goals.slice(0, 1), "english") === `O1 · p. 2 · ${O_VAR}`);
    const asked: LecturerGoal[] = [{ key: "Q1", kind: "question", text: Q_SD, answer: null, sourceId: SRC, page: 5, answerPage: null }];
    check("a question without a printed answer has no arrow", goalLines(asked, "german") === `Q1 · S. 5 · ${Q_SD}`);
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nteamgoals: all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
