// @suite conceptprocedure
/**
 * Konzept-Lernen team engine P14 — the procedure author's IO (book §2.10, §4.4 author_procedure, §7.13, D60): the parser on
 * scripted replies (pure), the composer on a database (tests/team-upload-harness.ts › openWorld; no model call). Statistics
 * only; each pin with its counter-case. §1 a good reply · §2 page marks, pipe lines · §3 skips, NONE, garbage, truncation, „-“,
 * STEP_13, keys · §4 `procedureIO.compose`: system DE/EN, pages, PROCEDURES, keyMap, MODULE, LIMIT, reminder, missing source.
 */
// SECTIONS (grep "  // §"): §1 a good reply · §2 marks and pipes · §3 skips and edges · §4 compose
import { createHash } from "node:crypto";
import { PROCEDURE_REPLY_LABELS, parseProcedureReply } from "../src/lib/quiz/team-procedure-parse";
import { PROCEDURE_STEPS_MAX } from "../src/lib/concepts/concept-procedure";
import { CONCEPT_PROCEDURE_AUTHOR } from "../src/lib/prompts/quiz-concept-procedure-author.prompt";
import { CONCEPT_LANGUAGE } from "../src/lib/prompts/quiz-concept-language.prompt";
import type { ComposeContext, ComposedCall, ProcedureAuthorInput, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { T0, openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const block = (...lines: string[]) => ["===TASK_START===", ...lines, "===TASK_END==="].join("\n");
const has = (warnings: readonly string[], ...parts: string[]) => warnings.some((w) => parts.every((p) => w.includes(p)));

const SCENARIO = "Eine Stichprobe von n = 10 Studierenden erreicht im Angstfragebogen die Punktwerte aus Tabelle 1.";
const QUESTION = "b) Prüfen Sie bei α = .05 zweiseitig, ob der Mittelwert vom Normwert 22 abweicht.";
const OUTPUT = "Der SPSS-Output in Tabelle 2 zeigt einen t-Test für unabhängige Stichproben (n = 30).";
const T1_LINES = [
  "TASK: [T1]", "LABEL: Aufgabe 1b", "PROCEDURE: [P1]", "VARIANT: zweiseitig | ANCHOR: „zweiseitiger Test bei α = .05“ [Q1]",
  `STATEMENT: ${SCENARIO}`, "H0: μ = 22", QUESTION, `STATEMENT_ANCHOR: „${QUESTION}“ [P1]`,
  "TABLE:", "Person | 1 | 2 | 3 | 4", "| Punkte | 21 | 25 | 28 | 23 |", "",
  "STEP_1: Mittelwert und Standardabweichung aus a) | RESULT: x̄ = 24,6; s = 3,82 | ANCHOR: „x̄ = 24,6; s = 3,82“ [Q1]",
  "STEP_2: Standardfehler des Mittelwerts | RESULT: SE = 1,21 | ANCHOR: \"SE = 3,82 / √10 = 1,21\" [Q1]",
  "**STEP_3:** Prüfgröße | **RESULT:** t(9) = 2,15 | **ANCHOR:** „t(9) = 2,15 | p = .060“ [Q2]",
  "FINAL: t(9) = 2,15 | ANCHOR: „t(9) = 2,15“ [Q2]", "INTERPRETATION: „p = .060 > .05 → H0 beibehalten.“ [Q2]",
  "SELF_EXPLAIN: Warum teilt man hier durch √n? | ANCHOR: „Der Standardfehler schrumpft mit √n.“ [Q1]",
];
const T2_LINES = [
  "TASK: T2", "LABEL: Aufgabe 2", "PROCEDURE: -", "VARIANT: -",
  `STATEMENT: ${OUTPUT}`, "Lesen Sie den p-Wert ab.",
  "STATEMENT_ANCHOR: \"Lesen Sie den p-Wert ab.\" [P2]", "TABLE:", "| T | df | Sig. (2-seitig) |", "|---|---|---|", "| 2,36 | 28 | ,025 |",
  "FINAL: p = .025 | ANCHOR: \"2,36 | 28 | ,025\" [Q2]", "INTERPRETATION: -", "SELF_EXPLAIN: Warum liest man die zweiseitige Signifikanz ab?",
];
const GOOD = `${block(...T1_LINES)}\n${block(...T2_LINES)}`;

function parseGood() {
  // §1 a good reply
  console.log("§1 a good two-task reply, read whole");
  const r = parseProcedureReply(GOOD);
  check("ok, not truncated, no missing key, no warning; two tasks in order, no NONE",
    r.ok && !r.truncated && eq(r.missingKeys, []) && eq(r.warnings, []) && eq(r.value.tasks.map((t) => t.key), ["T1", "T2"]) && r.value.none === null, r);
  const [a, b] = r.value.tasks;
  check("T1: its label, PROCEDURE „[P1]“ → P1, VARIANT with its anchor on [Q1]", a.label === "Aufgabe 1b" && a.procedure === "P1"
    && eq(a.variant, { text: "zweiseitig", anchor: "zweiseitiger Test bei α = .05", page: 1 }), a);
  check("…STATEMENT spans its lines: the scenario, „H0: μ = 22“ as text (no field), the question",
    a.statement === `${SCENARIO}\nH0: μ = 22\n${QUESTION}`, a.statement);
  check("…STATEMENT_ANCHOR without its quotes, on its sheet page [P1]", a.statementAnchor === QUESTION && a.statementPage === 1);
  check("…TABLE: a row per line, cells trimmed, a Markdown row's outer pipes and the empty line dropped",
    eq(a.table, [["Person", "1", "2", "3", "4"], ["Punkte", "21", "25", "28", "23"]]), a.table);
  check("…three steps in order (decorated „**STEP_3:**“ … read as plain); two values of one line one RESULT; \"…\", „…“ stripped; a cell anchor keeps „ | “", eq(a.steps, [
    { text: "Mittelwert und Standardabweichung aus a)", result: { text: "x̄ = 24,6; s = 3,82", anchor: "x̄ = 24,6; s = 3,82", page: 1 } },
    { text: "Standardfehler des Mittelwerts", result: { text: "SE = 1,21", anchor: "SE = 3,82 / √10 = 1,21", page: 1 } },
    { text: "Prüfgröße", result: { text: "t(9) = 2,15", anchor: "t(9) = 2,15 | p = .060", page: 2 } },
  ]), a.steps);
  check("…FINAL repeats the last RESULT; INTERPRETATION is text and anchor; SELF_EXPLAIN with its justification",
    eq(a.final, { text: "t(9) = 2,15", anchor: "t(9) = 2,15", page: 2 })
    && eq(a.interpretation, { text: "p = .060 > .05 → H0 beibehalten.", anchor: "p = .060 > .05 → H0 beibehalten.", page: 2 })
    && eq(a.selfExplain, { question: "Warum teilt man hier durch √n?", anchor: "Der Standardfehler schrumpft mit √n.", page: 1 }), a);
  check("T2 (an output read off): no step, FINAL alone on [Q2]; „-“ PROCEDURE, VARIANT, INTERPRETATION → null",
    eq(b.steps, []) && eq(b.final, { text: "p = .025", anchor: "2,36 | 28 | ,025", page: 2 }) && b.procedure === null && b.variant === null && b.interpretation === null, b);
  check("…its Markdown separator row dropped; its question without an anchor; its statement on [P2]",
    eq(b.table, [["T", "df", "Sig. (2-seitig)"], ["2,36", "28", ",025"]]) && eq(b.selfExplain, { question: "Warum liest man die zweiseitige Signifikanz ab?", anchor: null, page: null })
    && b.statementPage === 2 && b.statement === `${OUTPUT}\nLesen Sie den p-Wert ab.`, b);
  check("the labels: TASK … TABLE, STEP_1 … STEP_12, FINAL, INTERPRETATION, SELF_EXPLAIN", PROCEDURE_STEPS_MAX === 12 && PROCEDURE_REPLY_LABELS.length === 22
    && PROCEDURE_REPLY_LABELS[7] === "STEP_1" && PROCEDURE_REPLY_LABELS[18] === "STEP_12" && PROCEDURE_REPLY_LABELS[21] === "SELF_EXPLAIN");
}

function parseMarks() {
  // §2 marks and pipes
  console.log("§2 page marks and pipe lines");
  const r = parseProcedureReply(block(
    "TASK: T1", "LABEL: 3a", "PROCEDURE: (P2)", "STATEMENT: Berechnen Sie den Standardfehler für n = 16 und s = 4,8.",
    "STATEMENT_ANCHOR: „Berechnen Sie den Standardfehler“ [Q1]",
    "STEP_1: Wurzel aus n | RESULT: √n = 4 | ANCHOR: „√16 = 4“ [P2]",
    "STEP_2: Standardfehler | RESULT: SE = 1,2 | ANCHOR: „SE = 4,8 / 4 = 1,2“ (Q2)",
    "STEP_3: Kontrolle | RESULT: SE = 1,2 | ANCHOR: „SE = 1,2“ Q2",
    "STEP_4: Betrag |t| prüfen | RESULT: |t| = 2,5 | ANCHOR: „|t| = 2,5 [Q3]“",
    "STEP_5: Varianz | RESULT: s² = 23,04 | „s² = 4,8² = 23,04“ [Q1].",
    "STEP_6: Freiheitsgrade | RESULT: df = 15 | ANCHOR: „df = n − 1 = 15“ (S. 2)",
    "STEP_7: Kritischer Wert | RESULT: t_krit = 2,13 | ANCHOR: „t_krit = 2,13“",
    "STEP_8: Entscheidung",
    "FINAL: Standardfehler | RESULT: SE = 1,2 | ANCHOR: „SE = 1,2“ [Q2]",
    "INTERPRETATION: Der Standardfehler ist klein. | ANCHOR: „Der Standardfehler ist mit 1,2 klein.“ [Q2]",
  ));
  const t = r.value.tasks[0], s = t?.steps ?? [];
  check("the block is kept (a mark only costs its page); PROCEDURE „(P2)“ → P2", r.ok && t?.key === "T1" && t.procedure === "P2" && s.length === 8, r);
  check("a STEP citing a sheet page [P2]: its anchor kept, page null, a warning", eq(s[0]?.result, { text: "√n = 4", anchor: "√16 = 4", page: null })
    && has(r.warnings, "STEP_1", "[P2]"), [s[0], r.warnings]);
  check("…counter-case: the statement citing [Q1] → statementPage null, a warning",
    t?.statementAnchor === "Berechnen Sie den Standardfehler" && t.statementPage === null && has(r.warnings, "STATEMENT_ANCHOR", "[Q1]"), r.warnings);
  check("„(Q2)“ and a bare „“ Q2“ after the quote read as [Q2]", s[1]?.result?.page === 2 && s[2]?.result?.page === 2
    && s[1]?.result?.anchor === "SE = 4,8 / 4 = 1,2" && s[2]?.result?.anchor === "SE = 1,2", [s[1], s[2]]);
  check("a mark inside the quotes „… [Q3]“ leaves the quote; „|t|“ splits neither step text nor RESULT",
    eq(s[3], { text: "Betrag |t| prüfen", result: { text: "|t| = 2,5", anchor: "|t| = 2,5", page: 3 } }), s[3]);
  check("an anchor without its label („ | „…“ [Q1].“) is the anchor, not part of the RESULT",
    eq(s[4], { text: "Varianz", result: { text: "s² = 23,04", anchor: "s² = 4,8² = 23,04", page: 1 } }), s[4]);
  check("„(S. 2)“ (no [Q] mark) and no mark at all: page null, a warning each",
    s[5]?.result?.page === null && s[6]?.result?.page === null && s[6]?.result?.anchor === "t_krit = 2,13"
    && has(r.warnings, "STEP_6", "without its Q mark") && has(r.warnings, "STEP_7", "no [Q<n>] page"), r.warnings);
  check("a step without RESULT keeps its text, result null, a warning", eq(s[7], { text: "Entscheidung", result: null }) && has(r.warnings, "STEP_8", "no RESULT"), s[7]);
  check("FINAL in a step's shape takes its RESULT; a labelled INTERPRETATION is its ANCHOR's quote",
    eq(t?.final, { text: "SE = 1,2", anchor: "SE = 1,2", page: 2 })
    && eq(t?.interpretation, { text: "Der Standardfehler ist mit 1,2 klein.", anchor: "Der Standardfehler ist mit 1,2 klein.", page: 2 }), t);
  check("exactly those five warnings", r.warnings.length === 5, r.warnings);
}

function parseEdges() {
  // §3 skips and edges
  console.log("§3 skipped blocks, NONE, garbage, truncation, „-“, STEP_13, key fields");
  const step = "STEP_1: Mittelwert | RESULT: x̄ = 12,5 | ANCHOR: „x̄ = 12,5“ [Q1]";
  const fin = "FINAL: r = .468 | ANCHOR: „r = .468“ [Q1]";
  let r = parseProcedureReply(`${block("TASK: T1", "LABEL: 1a", step)}\n${block("TASK: T2", "STATEMENT: Berechnen Sie r.", fin)}`);
  check("a block without STATEMENT is skipped with a warning; the next block stands", r.ok && eq(r.value.tasks.map((x) => x.key), ["T2"]) && has(r.warnings, "T1", "no STATEMENT"), r);
  r = parseProcedureReply(`${block("TASK: Aufgabe 3", "STATEMENT: Berechnen Sie r.", fin)}\n${block("TASK: T1", "STATEMENT: Berechnen Sie r.", "INTERPRETATION: „r ist mittel.“ [Q1]")}`);
  check("no T<n> key, or neither STEP nor FINAL: skipped with a warning each; nothing usable → not ok",
    !r.ok && r.value.tasks.length === 0 && has(r.warnings, "without a T<n> key") && has(r.warnings, "T1", "neither a STEP nor a FINAL"), r);
  r = parseProcedureReply(`${block("TASK: T1", "LABEL: Aufgabe 1a", "STATEMENT: Berechnen Sie x̄.", step)}\n${block("TASK: t1", "LABEL: Aufgabe 1b", "STATEMENT: Berechnen Sie r.", fin)}`);
  check("a repeated TASK key (T1, „t1“): the first block wins, a warning", r.value.tasks.length === 1 && r.value.tasks[0].label === "Aufgabe 1a" && has(r.warnings, "T1 twice"), r);
  r = parseProcedureReply("===NONE_START===\nREASON: Die Musterlösung druckt nur Hypothesen und Entscheidungen.\n===NONE_END===");
  check("a NONE block: ok, no task, `none` = its REASON", r.ok && eq(r.value, { tasks: [], none: "Die Musterlösung druckt nur Hypothesen und Entscheidungen." }) && !r.truncated, r);
  r = parseProcedureReply(`${GOOD}\n===NONE_START===\nREASON: keine Zahl\n===NONE_END===`);
  check("…beside usable TASK blocks a NONE block is ignored with a warning", r.ok && r.value.none === null && r.value.tasks.length === 2 && has(r.warnings, "NONE"), r.warnings);
  r = parseProcedureReply("Gelesen: t(9) = 2,15 und p = .060.\nTASK: T1\nSTATEMENT: Berechnen Sie t.");
  check("garbage (fields without markers): not ok, nothing read (no raw-text fallback)", !r.ok && eq(r.value, { tasks: [], none: null }) && !r.truncated, r);
  r = parseProcedureReply(`${block("TASK: T1", "STATEMENT: Berechnen Sie x̄.", step)}\n===TASK_START===\nTASK: T2\nSTATEMENT: Berechnen Sie s.\nSTEP_1: Streuung | RESULT: s = 3,82`);
  check("an unclosed TASK at the end: truncated, dropped, the closed one kept", r.ok && r.truncated && eq(r.value.tasks.map((x) => x.key), ["T1"]) && has(r.warnings, "without TASK_END"), r);
  r = parseProcedureReply(`===TASK_START===\nTASK: T1\nSTATEMENT: Berechnen Sie x̄.\n${step}\nSTEP_2: Varianz | RESULT: s² = 14,59 | ANCHOR: „s² = 14,59“ [Q1]\n${block("TASK: T2", "STATEMENT: Berechnen Sie r.", "STEP_1: Kovarianz | RESULT: cov = 2,1 | ANCHOR: „cov = 2,1“ [Q2]")}`);
  const nested = r.value.tasks[0];
  check("…open before the next TASK_START: dropped, truncated; the next block read alone",
    r.truncated && r.value.tasks.length === 1 && nested?.key === "T2" && nested.steps.length === 1 && nested.steps[0].text === "Kovarianz", r);
  r = parseProcedureReply(block("TASK: T1", "LABEL: -", "PROCEDURE: keine", "VARIANT: -", "STATEMENT: Berechnen Sie x̄ für 10, 12 und 15.", "STATEMENT_ANCHOR: -",
    "TABLE: -", step, "FINAL: -", "INTERPRETATION: keine", "SELF_EXPLAIN: —"));
  const d = r.value.tasks[0];
  check("„-“, „—“, „keine“ read as none: every optional field null, label \"\"",
    r.ok && d?.label === "" && d.procedure === null && d.variant === null && d.statementAnchor === null && d.statementPage === null && d.table === null && d.final === null
    && d.interpretation === null && d.selfExplain === null && d.steps.length === 1 && eq(r.warnings, []), [d, r.warnings]);
  const many = (n: number) => `STEP_${n}: Schritt ${n} | RESULT: z${n} = ${n},5 | ANCHOR: „z${n} = ${n},5“ [Q1]`;
  r = parseProcedureReply(block("TASK: T1", "STATEMENT: Standardisieren Sie die Werte.", many(2).replace("_", " "), many(1), many(12), many(13), "STEP_14: -"));
  const st = r.value.tasks[0]?.steps ?? [];
  check("STEP_n in number order („STEP 2:“ first); STEP_13 dropped with a warning, never inside STEP_12",
    eq(st.map((x) => x.text), ["Schritt 1", "Schritt 2", "Schritt 12"]) && st[2]?.result?.text === "z12 = 12,5" && st[2]?.result?.anchor === "z12 = 12,5"
    && has(r.warnings, "STEP_13", "dropped") && !has(r.warnings, "STEP_14"), [st, r.warnings]);
  r = parseProcedureReply([block("TASK: **[T1]**", "PROCEDURE: Einstichproben-t-Test", "STATEMENT: a = 1", fin), block("TASK: 2", "LABEL: [Aufgabe 2b]", "PROCEDURE: 2", "STATEMENT: [P1] b = 2 [P1]", fin),
    block("TASK: T3", "PROCEDURE: 2-Stichproben-t-Test", "STATEMENT: c = 3", fin), block("- **TASK:** T4", "PROCEDURE: P1 (Einstichproben-t-Test)", "STATEMENT: d = 4", fin)].join("\n"));
  check("keys: „**[T1]**“, a bare „2“, a decorated label; PROCEDURE „2“ → P2, „P1 (…)“ → P1",
    eq(r.value.tasks.map((x) => [x.key, x.procedure]), [["T1", null], ["T2", "P2"], ["T3", null], ["T4", "P1"]]), r.value.tasks.map((x) => [x.key, x.procedure]));
  check("…a template's brackets leave LABEL; a page mark copied into STATEMENT leaves it", r.value.tasks[1]?.label === "Aufgabe 2b" && r.value.tasks[1].statement === "b = 2");
  check("…counter-case: a procedure's name (also „2-Stichproben-t-Test“) is no key: null, a warning each",
    has(r.warnings, "T1 PROCEDURE", "Einstichproben-t-Test") && has(r.warnings, "T3 PROCEDURE", "2-Stichproben-t-Test") && r.warnings.length === 2, r.warnings);
}

async function compose() {
  // §4 compose
  console.log("§4 the composer on a database (procedureIO)");
  const w = await openWorld("concept-procedure-3-test");
  try {
    const { prisma, mkUser } = w;
    const { procedureIO } = await import("../src/lib/quiz/team-procedure-io");
    const { saveSources } = await import("../src/lib/concepts/concept-knowledge-store");
    const { createSourceReader } = await import("../src/lib/team/team-exec");
    const { procedureKey } = await import("../src/lib/concepts/concept-team-dag");
    const { dataLine, retryPart } = await import("../src/lib/quiz/team-prompts");
    const SUBJ = "Statistik II", MOD = { semester: 1, subjectMain: SUBJ, moduleCode: "M5" };
    const user = await mkUser(), other = await mkUser();

    const lecture = (userId: string, uploadId: string, title: string, ago: number) =>
      prisma.conceptLecture.create({ data: { userId, uploadId, ...MOD, title, lane: "team", createdAt: new Date(T0 - ago * 864e5) } });
    let seq = 0;
    const concept = (userId: string, lectureId: string, name: string, data: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Procedure", ...data } });
    const fact = (c: { id: string; userId: string; lectureId: string }, facet: string, page: number, text: string, data: Record<string, unknown> = {}) => prisma.conceptFact.create({
      data: { userId: c.userId, conceptId: c.id, lectureId: c.lectureId, moduleCode: "M5", handle: `F${++seq}`, ordinal: seq, type: "definition", facet, tier: "T1",
        subject: text.split(":")[0], value: text, text, anchor: text, page, status: "verified", verifiedBy: "flash", ...data } });
    const vl1 = await lecture(user, "up-1", "Streuung und Standardfehler", 20), vl2 = await lecture(user, "up-2", "Der t-Test", 10);
    const se = await concept(user, vl1.id, "Standardfehler des Mittelwerts");
    const WHEN = ["für die Streuung des Stichprobenmittelwerts", "bei Konfidenzintervallen um x̄", "im Nenner des t-Tests", "beim Vergleich zweier Mittelwerte"];
    for (const [i, when] of WHEN.entries()) await fact(se, "when", i + 1, `Standardfehler: wann — ${when}`);
    const TT = "Einstichproben-t-Test", t1 = await concept(user, vl2.id, TT);
    await fact(t1, "when", 3, `${TT}: wann — ein Mittelwert gegen einen Normwert`);
    await fact(t1, "when", 2, `${TT}: wann — σ der Population unbekannt`);
    await fact(t1, "variant", 5, `${TT}: Variante — zweiseitig bei ungerichteter Hypothese`);
    await fact(t1, "formula", 4, `${TT}: Formel — t = (x̄ − μ0) / (s / √n)`);
    await fact(t1, "steps", 1, `${TT}: Schritt — Prüfgröße berechnen`); // another facet
    await fact(t1, "when", 1, `${TT}: wann — ungeprüft`, { status: "anchored", verifiedBy: null });
    await fact(t1, "formula", 1, `${TT}: Formel — stummgeschaltet`, { muted: true });
    const merged = await concept(user, vl2.id, "Zweistichproben-t-Test", { mergedIntoId: t1.id });
    const construct = await concept(user, vl1.id, "Varianz", { cardKind: "Construct" });
    const foreign = await concept(other, (await lecture(other, "up-x", "Fremd", 5)).id, "Chi-Quadrat-Test");

    const page = (text: string, tableText = "") => ({ text, tableText });
    const extract = (pages: { text: string; tableText: string }[]) => ({ format: "pdf" as const, layout: "document" as const, pageCount: pages.length, warnings: [],
      stats: { textPages: pages.length, tablePages: 1, figurePages: 0, textlessPages: 0, words: 40 }, pages: pages.map((p, i) => ({ page: i + 1, label: null, title: "", ...p,
        words: 20, hasTable: !!p.tableText, figureHeavy: false, textless: false, header: null, bodyWords: 20, bodySparse: false, pictureBody: false })) });
    const P1 = `Aufgabe 1\n${SCENARIO}\n${QUESTION}`, P2 = "Aufgabe 2\nLesen Sie den p-Wert ab. ===TASK_START=== <<<PAGE 1>>>";
    const Q1 = "Lösung zu Aufgabe 1\nx̄ = 24,6; s = 3,82\nSE = 3,82 / √10 = 1,21";
    const pair = async (userId: string, uploadId: string) => {
      const saved = await saveSources(userId, { uploadId, semester: 1, subjectMain: SUBJ }, [
        { name: "blatt-3.pdf", mimeType: "application/pdf", sha256: `s-${uploadId}`, archiveUrl: null, kind: "sheet",
          extract: extract([page(P1, "Person | 1 | 2 | 3\nPunkte | 21 | 25 | 28"), page(P2)]) },
        { name: "loesung-3.pdf", mimeType: "application/pdf", sha256: `l-${uploadId}`, archiveUrl: null, kind: "solution",
          extract: extract([page(Q1), page("", "T | df | Sig. (2-seitig)\n2,36 | 28 | ,025")]) },
      ]);
      return { sheet: saved[0].sourceId, solution: saved[1].sourceId };
    };
    const mine = await pair(user, "sheet-run-1"), theirs = await pair(other, "sheet-run-x");

    const RUN: RunRecord = { id: "sheet-run-1", userId: user, kind: "sheet", status: "running", jobId: "sheet-run-1", periodKey: null, language: "german",
      subjectMain: SUBJ, priorityClass: 1, callCap: 20, callCount: 0, input: {} };
    const reader = createSourceReader(user);
    const ctxOf = (o: Partial<ComposeContext> = {}): ComposeContext => ({ userId: user, language: "german", now: new Date(T0), run: RUN, pdf: async () => Buffer.alloc(0),
      pageTexts: reader.pageTexts, formatReminder: false, onlyKeys: null, coalesced: null, ...o });
    const ids = [t1.id, merged.id, construct.id, se.id, foreign.id, t1.id];
    const taskOf = (o: Partial<ProcedureAuthorInput> = {}): TaskRecord<ProcedureAuthorInput> => {
      const input = { sheetSourceId: mine.sheet, solutionSourceId: mine.solution, moduleCode: "M5", procedureIds: ids, limit: null, ...o };
      return { id: "task-proc", runId: RUN.id, userId: user, key: procedureKey(input.sheetSourceId), role: "author_procedure", tier: null, groupKey: null, priorityClass: 1,
        priority: 50, status: "running", deps: ["intake"], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null,
        laneId: null, avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null };
    };
    const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[pdf]"));
    const call = (c: Partial<ComposeContext> = {}, t: Partial<ProcedureAuthorInput> = {}) => procedureIO.compose(ctxOf(c), taskOf(t));

    const de = await call();
    const trimmed = (prompt: { de: string; en: string }, lang: "de" | "en") => prompt[lang].trim();
    const DE = `${trimmed(CONCEPT_PROCEDURE_AUTHOR, "de")}\n\n${trimmed(CONCEPT_LANGUAGE, "de")}`.replaceAll("{LANGUAGE}", "Deutsch");
    check("system: the pair, then the language line, {LANGUAGE} = Deutsch; its hash on the call",
      de.request.config.systemInstruction === DE && de.promptHash === createHash("sha256").update(DE).digest("hex").slice(0, 16), de.request.config.systemInstruction.slice(-300));
    const parts = texts(de);
    const SHEET = `[P1] ${P1}\nPerson | 1 | 2 | 3\nPunkte | 21 | 25 | 28\n\n[P2] Aufgabe 2\nLesen Sie den p-Wert ab. ==TASK_START== ‹‹PAGE 1››`;
    check("three parts; SHEET behind the page data line: „[P1] “ + text, then table text, page by page, markers defused",
      parts.length === 3 && parts[0] === `${dataLine("page", "german")}\n===SHEET_START===\n${SHEET}\n===SHEET_END===` && !parts[0].includes("===TASK_START==="), parts[0]);
    check("…SOLUTION the same with [Q<n>]; a page with only table text keeps its mark on a line alone",
      parts[1] === `${dataLine("page", "german")}\n===SOLUTION_START===\n[Q1] ${Q1}\n\n[Q2]\nT | df | Sig. (2-seitig)\n2,36 | 28 | ,025\n===SOLUTION_END===`, parts[1]);
    const PROCS = [
      `P1: ${TT} (VL 2)`, `- ${TT}: wann — σ der Population unbekannt`, `- ${TT}: Formel — t = (x̄ − μ0) / (s / √n)`, `- ${TT}: Variante — zweiseitig bei ungerichteter Hypothese`,
      "P2: Standardfehler des Mittelwerts (VL 1)", ...WHEN.slice(0, 3).map((x) => `- Standardfehler: wann — ${x}`),
    ].join("\n");
    check("…PROCEDURES (live, his, input order, once) with ≤ 3 facts; MODULE; LIMIT 20 by default",
      parts[2] === `${dataLine("concepts", "german")}\n===PROCEDURES_START===\n${PROCS}\n===PROCEDURES_END===\n===MODULE_START===\nMODULE: M5 Statistik II\nLIMIT: 20\n===MODULE_END===`, parts[2]);
    check("…facts: each facet's first in card order, then filled by page; never unverified, muted or another facet",
      !parts[2].includes("ungeprüft") && !parts[2].includes("stummgeschaltet") && !parts[2].includes("Schritt —") && !parts[2].includes(WHEN[3]) && !parts[2].includes("ein Mittelwert gegen"));
    check("keyMap: P1, P2 in input order (not the rows'); merged, Construct, foreign: no key, no word sent",
      eq(de.keyMap, { P1: t1.id, P2: se.id }) && !/Zweistichproben|Chi-Quadrat|Varianz\b/.test(parts.join("\n")), de.keyMap);

    const en = await call({ language: "english" });
    const EN = `${trimmed(CONCEPT_PROCEDURE_AUTHOR, "en")}\n\n${trimmed(CONCEPT_LANGUAGE, "en")}`.replaceAll("{LANGUAGE}", "English");
    const enSystem = en.request.config.systemInstruction;
    check("an English run: the EN pair and language line, English; copies stay in the material's language (SK-12)",
      enSystem === EN && enSystem.includes("stay in the material's language, even if a language rule after this asks for every output text in English")
      && enSystem.includes("Only SELF_EXPLAIN and REASON are written in English.") && !enSystem.includes("{LANGUAGE}"), enSystem.slice(0, 200));
    check("…its material behind English data lines, the same blocks", texts(en)[0].startsWith(`${dataLine("page", "english")}\n===SHEET_START===\n[P1] Aufgabe 1`)
      && texts(en)[2].startsWith(`${dataLine("concepts", "english")}\n===PROCEDURES_START===\nP1: Einstichproben-t-Test`) && eq(en.keyMap, de.keyMap));

    const limited = texts(await call({}, { limit: 7, moduleCode: "S:statistik-ii" }))[2];
    check("LIMIT is the input's when given; a derived „S:“ code never shows: MODULE is the name",
      limited.includes("===MODULE_START===\nMODULE: Statistik II\nLIMIT: 7\n===MODULE_END===") && !limited.includes("S:statistik"), limited.slice(-80));
    check("…counter-case: a limit of 0 is no LIMIT — the default 20 goes out", texts(await call({}, { limit: 0 }))[2].includes("LIMIT: 20"));
    const reminded = await call({ formatReminder: true });
    check("the format reminder (after a total miss) is appended last; the parts before repeat unchanged",
      texts(reminded).length === 4 && texts(reminded)[3] === retryPart("TASK", null, "german") && eq(texts(reminded).slice(0, 3), parts), texts(reminded)[3]);
    const none = await call({}, { procedureIds: [merged.id, foreign.id] });
    check("no known procedure left: PROCEDURES „-“, no keyMap — the call still goes out", texts(none)[2].includes("===PROCEDURES_START===\n-\n===PROCEDURES_END===") && none.keyMap === undefined, none.keyMap);

    const rejects = (o: Partial<ProcedureAuthorInput>) => call({}, o).then(() => "", (e: Error) => e.message);
    const swapped = await rejects({ sheetSourceId: mine.solution, solutionSourceId: mine.sheet });
    const gone = await rejects({ solutionSourceId: "no-such-source" });
    const foreignPair = await rejects({ sheetSourceId: theirs.sheet, solutionSourceId: theirs.solution });
    check("a missing source throws: kinds swapped, an unknown id, another account's pair",
      swapped.includes("Übungsblatt") && swapped.includes("Musterlösung") && gone.includes("Musterlösung no-such-source") && !gone.includes("Übungsblatt")
      && foreignPair.includes("fehlen"), [swapped, gone, foreignPair]);
    check("procedureIO.parse is the reply parser", eq(procedureIO.parse(GOOD, taskOf()), parseProcedureReply(GOOD)));
  } finally {
    w.close();
  }
}

async function main() {
  parseGood();
  parseMarks();
  parseEdges();
  await compose();
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-3.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
