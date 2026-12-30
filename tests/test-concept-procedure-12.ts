// @suite conceptprocedure
// P14 review round 2 (pure, no database): a chain read across an arrow or a sentence's end, end to end (COR-01); a sign apart from
// its number in the Musterlösung (SEC-R2-04); the givens and shown results as printed (COR-03); groups by what an item shows
// (COR-02, SEC-R2-01); the self-explanation on the worked item alone (DS14R2-02); the parser's floods, thin spaces and cap
// (SEC-R2-02, COR-04, COR-05, RQ-04, SEC-R2-05); `splitMarkedBlocks` exactly as its pattern, in linear time (SEC-R2-02); a
// worked verdict without a line (COR-06). Statistics only. The database side: -13.
// SECTIONS (grep "^// §"):
//   §1 chains · §2 signs · §3 what states a key · §4 groups · §5 secrets · §6 the parser · §7 marked blocks · §8 the verdict
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptVerdict } from "../src/components/concepts/ConceptVerdict";
import { splitMarkedBlocks } from "../src/lib/concepts/concept-blocks";
import type { NumberKey, ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import { gradeNumber } from "../src/lib/concepts/concept-keyed-grade";
import {
  checkProcedureTask, procedureGroups, procedureItemDrafts, procedureStages, shownTextsOf, type ProcedureCheckContext, type ProcedureLayout,
} from "../src/lib/concepts/concept-procedure";
import { fieldNumberText, joinSpacedSigns, namesKeyValue, statesKey } from "../src/lib/concepts/concept-procedure-keys";
import { printedNumbers } from "../src/lib/concepts/concept-procedure-numbers";
import type { RundeControls } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, VerdictView } from "../src/lib/concepts/study-views";
import { PROCEDURE_REPLY_MAX, parseProcedureReply } from "../src/lib/quiz/team-procedure-parse";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const key = (id: string, label: string, value: number, decimals: number): NumberKey =>
  ({ id, label, value, decimals, unit: null, tolerance: decimals >= 1 ? "last_digit" : "exact", anchor: "", page: 1 });
const pg = (text: string) => [{ sourceId: "x", page: 1, text, tableText: "", figureHeavy: false, textless: false }];
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
const field = (answer: string, k: NumberKey) => gradeNumber(fieldNumberText(answer, k), k);
/** A sub-task on its sheet and Musterlösung (one page each), checked as the reducer checks it. */
const sub = (sheet: string, solution: string[], t: Partial<ProcedureTaskReply>) => {
  const ctx: ProcedureCheckContext = { sheet: pg(sheet), solution: pg(solution.join("\n")), whenFact: null, procedureName: "der t-Test", language: "german" };
  const statement = t.statement ?? sheet;
  return checkProcedureTask({ key: "T1", label: "Aufgabe 1", procedure: "P1", variant: null, statement, statementAnchor: statement.split("\n").pop()?.slice(3) ?? "", statementPage: 1,
    table: null, steps: [], final: null, interpretation: null, selfExplain: null, ...t }, ctx);
};
const stagesOf = (l: ProcedureLayout) => procedureStages(l).map((x) => (x.blank ? `${x.stage}:${x.blank}` : x.stage));

// §1 chains
console.log("§1 a chain across an arrow, end to end (COR-01)");
const S1 = "20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).\na) Prüfen Sie gegen den Normwert 22: t?";
const A1 = ["Differenz: 24,6 – 22 = 2,6", "Standardfehler: SE = 3,82 / √20 = 0,85 → t = 2,6 / 0,85 = 3,06", "Prüfgröße: t(19) = 2,6 / 0,85 = 3,06"];
const arrow = sub(S1, A1, { steps: [step("Differenz", "Differenz = 2,6", A1[0]), step("Standardfehler", "SE = 3,82 / √20 = 0,85 → t = 2,6 / 0,85 = 3,06", A1[1]),
  step("Prüfgröße", "t(19) = 3,06", A1[2])], final: Q("t(19) = 3,06", A1[2]) });
const se = arrow.ok ? arrow.layout.steps[1].result : [];
check("a RESULT copied with „→ t = …“ after SE's value: the step's key is SE = 0,85 — „0,85“ right, t's „3,06“ wrong", se.length === 1 && se[0].label === "SE"
  && se[0].value === 0.85 && field("0,85", se[0]).ok && !field("3,06", se[0]).ok, arrow);
const remark = sub(S1, A1, { steps: [step("Standardfehler", "SE = 0,85 (gerundet) t = 3,06", A1[1]), step("Prüfgröße", "t(19) = 3,06", A1[2])], final: Q("t(19) = 3,06", A1[2]) });
check("…a remark before the next statement („(gerundet) t“) is unreadable: the task is skipped as „number“, never keyed with t's value",
  !remark.ok && remark.reason === "number", remark);
check("counter-case: „SE = 3,82 / √20 = 0,85“ alone keys 0,85; spoken arithmetic („Wurzel aus 20“) stays a computation",
  eq(printedNumbers("SE = 3,82 / √20 = 0,85")?.map((p) => p.value), [0.85]) && eq(printedNumbers("SE = 3,82 / Wurzel aus 20 = 0,85")?.map((p) => p.value), [0.85]));

// §2 signs
console.log("§2 a sign apart from its number in the Musterlösung (SEC-R2-04)");
const S2 = "Gruppe A: Mittelwert 21,3. Gruppe B: Mittelwert 23,7. Gepoolte Streuung 5,85.\nb) Berechnen Sie Cohens d.";
const A2 = ["Differenz: 21,3 – 23,7 = – 2,4", "d = – 2,4 / 5,85 = – 0,41"];
const signed = sub(S2, A2, { steps: [step("Differenz", "Differenz = – 2,4", A2[0]), step("Effektstärke", "d = – 0,41", A2[1])], final: Q("d = – 0,41", A2[1]) });
const [dk] = signed.ok ? signed.layout.final : [];
check("„d = – 0,41“ keys −0,41, „Differenz = – 2,4“ −2,4 (both printed with Word's spaced dash)", !!dk && dk.value === -0.41
  && signed.ok && signed.layout.steps[0].result[0].value === -2.4, signed);
check("…his „– 0,41“, „- 0,41“ and „-0,41“ right, the wrong sign „0,41“ wrong", !!dk && ["– 0,41", "- 0,41", "-0,41", "d = – 0,41"].every((a) => field(a, dk).ok) && !field("0,41", dk).ok);
check("…a text showing „– 0,41“ names the key, „0,41“ does not; a minus between two terms stays one",
  !!dk && namesKeyValue("d = – 0,41", [dk]) && !namesKeyValue("0,41", [dk]) && joinSpacedSigns("21,3 – 23,7") === "21,3 – 23,7" && joinSpacedSigns("(– 2,4)") === "(-2,4)");

// §3 what states a key
console.log("§3 the givens and the shown results as printed (COR-03)");
const S3 = "Messwerte: 22,4 | 23,1 | 24,7 | 25,9 | 26,8\na) Berechnen Sie den Mittelwert.";
const A3 = ["Summe: 22,4 + 23,1 + 24,7 + 25,9 + 26,8 = 122,9", "x̄ = 122,9 / 5 = 24,6"];
const mean = (cells: string[]) => {
  const r = sub(`${S3}\n${cells.join(" ")}`, A3, { statement: "a) Berechnen Sie den Mittelwert.", table: [["Messwerte", ...cells]],
    steps: [step("Summe", "Summe = 122,9", A3[0]), step("Mittelwert", "x̄ = 24,6", A3[1])], final: Q("x̄ = 24,6", A3[1]) });
  return r.ok ? stagesOf(r.layout) : r.reason;
};
check("a data cell one unit off the mean (24,7 beside x̄ = 24,6) drops no stage (it kept only „worked“)",
  eq(mean(["22,4", "23,1", "24,7", "25,9", "26,8"]), ["worked", "faded:1", "full"]), mean(["22,4", "23,1", "24,7", "25,9", "26,8"]));
check("counter-case: the mean printed in the givens („24,6“, or „24,58“, which rounds to it) leaves the worked item alone",
  eq(mean(["22,4", "24,6"]), ["worked"]) && eq(mean(["24,58"]), ["worked"]));
const A4 = ["Streuung: s = 1,66", "Näherung: t ≈ 1,66", "Prüfgröße: t = 2,6 / 1,56 = 1,67"];
const tShown = (first: ReturnType<typeof step>) => {
  const r = sub("Kennwerte: n = 20.\na) Berechnen Sie t.", A4, { steps: [first, step("Prüfgröße", "t = 1,67", A4[2])], final: Q("t = 1,67", A4[2]) });
  return r.ok ? stagesOf(r.layout) : r.reason;
};
check("a shown result of another quantity one unit off (s = 1,66 before t = 1,67) keeps the faded stage; t's own „≈ 1,66“ drops it",
  eq(tShown(step("Streuung", "s = 1,66", A4[0])), ["worked", "faded:1", "full"]) && eq(tShown(step("Näherung", "t ≈ 1,66", A4[1])), ["worked", "full"]));
check("statesKey exact: the key's own printing or a longer one rounding to it — never the window, nor a coarser one the grader refuses (-16 §4)",
  statesKey({ value: 0.854, decimals: 3 }, key("a", "SE", 0.85, 2), true) && !statesKey({ value: 0.86, decimals: 2 }, key("a", "SE", 0.85, 2), true)
  && statesKey({ value: 0.86, decimals: 2 }, key("a", "SE", 0.85, 2)) && !statesKey({ value: 2.4, decimals: 1 }, key("a", "t", 2.354, 3), true));

// §4 groups
console.log("§4 groups by what an item shows (COR-02, SEC-R2-01)");
const [SE85, T306, D26, DF9] = [key("s1.1", "SE", 0.85, 2), key("s2.1", "t", 3.06, 2), key("s1.1", "Differenz", 2.6, 1), key("s1.1", "df", 9, 0)];
const one = (g: Map<string, string>) => new Set(g.values()).size === 1;
check("3b's statement „Rechnen Sie mit SE = 0,85.“ shows 3a's answer: one group",
  one(procedureGroups([{ task: "3a", keys: [SE85] }, { task: "3b", keys: [D26, T306], shown: ["b) Prüfen Sie gegen 22. Rechnen Sie mit SE = 0,85."] }])));
check("…3b's own step „t(19) = 2,6 / 0,85 = 3,06“ (an operand, no copied SE step): one group",
  one(procedureGroups([{ task: "3a", keys: [SE85] }, { task: "3b", keys: [D26, T306], shown: ["t(19) = 2,6 / 0,85 = 3,06"] }])));
check("…3b's SE printed at another precision (0,854 states 0,85), and the reverse direction (3a shows 3b's t): one group",
  one(procedureGroups([{ task: "3a", keys: [SE85] }, { task: "3b", keys: [key("s1.1", "SE", 0.854, 3)] }]))
  && one(procedureGroups([{ task: "3a", keys: [SE85], shown: ["danach t = 3,06"] }, { task: "3b", keys: [T306] }])));
const apart = procedureGroups([{ task: "1b", keys: [DF9, key("s2.1", "t", 2.35, 2)], shown: ["df = 10 – 1 = 9"] }, { task: "3", keys: [DF9, key("s2.1", "t", 1.8, 2)], shown: ["df = 9"] },
  { task: "4", keys: [SE85], shown: ["Mittelwert 24,6, Normwert 22"] }, { task: "5", keys: [T306], shown: ["dort war SE ≈ 0,86"] }]);
check("counter-case: an integer key links nothing (two t-tests with df = 9), nor another sub-task's value one unit off („0,86“ beside 0,85)",
  eq([...apart.values()], ["1b", "3", "4", "5"]), [...apart]);
const L5 = sub(S1, A1, { steps: [step("Mittelwert gegen Normwert", "Differenz = 2,6", A1[0]), step("Prüfgröße", "t(19) = 3,06", A1[2])], final: Q("t(19) = 3,06", A1[2]) });
// [visual-check review RT-04] the step text no anchor contains (each source alone links: -16 §5)
check("shownTextsOf: the statement, the step texts and every key's anchor", L5.ok && L5.layout.steps[0].text === "Mittelwert gegen Normwert"
  && [S1.split("\n")[1], "Mittelwert gegen Normwert", A1[0], A1[2]].every((t) => shownTextsOf(L5.layout).some((s) => s.includes(t))));

// §5 secrets
console.log("§5 the self-explanation on the worked item alone (DS14R2-02)");
const WHEN = { id: "f-when", text: "Der t-Test prüft einen Mittelwert gegen einen Normwert." };
const withWhen = checkProcedureTask({ key: "T1", label: "Aufgabe 3b", procedure: "P1", variant: null, statement: S1, statementAnchor: "Prüfen Sie gegen den Normwert 22", statementPage: 1,
  table: null, steps: [step("Differenz", "Differenz = 2,6", A1[0]), step("Prüfgröße", "t(19) = 3,06", A1[2])], final: Q("t(19) = 3,06", A1[2]), interpretation: null, selfExplain: null },
  { sheet: pg(S1), solution: pg(A1.join("\n")), whenFact: WHEN, procedureName: "der t-Test", language: "german" });
const drafts = withWhen.ok ? procedureItemDrafts(withWhen.layout, { task: "3b", procedureId: "P", conceptId: "C", lectureId: "L", semester: 1, subjectMain: "Statistik I",
  moduleCode: "M1", runId: "r", authorTaskId: "t", servedModel: null }) : [];
const cites = (d: (typeof drafts)[number]) => (d.secret.family === "procedure" ? d.secret.selfExplain?.factIds ?? null : null);
check("worked cites the „when“ fact; faded and full hold no self-explanation, the rest of the secret the same",
  eq(drafts.map((d) => [d.form, cites(d)]), [["worked", ["f-when"]], ["faded", null], ["full", null]])
  && drafts.every((d) => js({ ...d.secret, selfExplain: null }) === js({ ...drafts[0].secret, selfExplain: null })), drafts.map((d) => [d.form, cites(d)]));

// §6 the parser
console.log("§6 the parser's floods, thin spaces and cap (SEC-R2-02, COR-04, COR-05, RQ-04, SEC-R2-05)");
const block = (stepLine: string, statement = "a) Berechnen Sie t.") => ["===TASK_START===", "TASK: T1", "LABEL: Aufgabe 1", "PROCEDURE: P1", `STATEMENT: ${statement}`,
  "STATEMENT_ANCHOR: „Berechnen Sie t.“ [P1]", stepLine, "===TASK_END==="].join("\n");
const timed = (raw: string) => { const t0 = performance.now(); const r = parseProcedureReply(raw); return { r, ms: performance.now() - t0 }; };
const STEP = "STEP_1: Prüfgröße | RESULT: t = 1,67 | ANCHOR: „t = 1,67“ [Q1]";
const floods = { eq40k: timed("=".repeat(40_000)), open3k: timed(`===TASK_START${"=".repeat(3_000)}`), open40k: timed(`===TASK_START${"=".repeat(40_000)}`),
  line20k: timed(block(`${STEP}${"=".repeat(20_000)}`)), zeros: timed(block(`STEP${"0".repeat(20_000)}`)), starts: timed("===TASK_START===\n".repeat(20_000)),
  blank80k: timed(block(STEP).replace("TASK: T1", `TASK: T1${"\n".repeat(80_000)}`)) };
check("„=“ × 40,000, „===TASK_START“ + 3,000 and 40,000 „=“, a STEP line with 20,000 „=“, „STEP“ + 20,000 zeros, 20,000 open markers, 80,000 blank lines: each < 1.5 s",
  Object.values(floods).every((f) => f.ms < 1_500) && floods.open3k.r.truncated && floods.line20k.r.value.tasks.length === 1 && floods.blank80k.r.value.tasks[0]?.label === "Aufgabe 1",
  Object.fromEntries(Object.entries(floods).map(([k, f]) => [k, Math.round(f.ms)])));
const thinTask = parseProcedureReply(block("STEP_1: Summe | RESULT: Summe = 12\u202F340 | ANCHOR: „Summe = 12\u202F340“ [Q1]")).value.tasks[0], thinStep = thinTask?.steps[0];
const thinCheck = thinTask ? checkProcedureTask(thinTask, { sheet: pg("a) Berechnen Sie t."), solution: pg("Summe = 12\u202F340"), whenFact: null, procedureName: "x", language: "german" }) : null;
check("a thin space inside a digit group survives the parser: „Summe = 12 340“ keys 12340 (it read as no number)",
  thinStep?.result?.text === "Summe = 12\u202F340" && !!thinCheck?.ok && thinCheck.layout.final[0]?.value === 12340, thinCheck);
check("…counter-case: a run of other spaces still folds to one", parseProcedureReply(block(`STEP_1: Prüfgröße | RESULT: t =\u00A0\u00A0\t1,67 | ANCHOR: „t = 1,67“ [Q1]`))
  .value.tasks[0]?.steps[0]?.result?.text === "t = 1,67");
const spaced = (() => { const t0 = performance.now(); const p = printedNumbers(`t = 0,70 /${" ".repeat(40_000)}0,42 = 1,67`); return { p, ms: performance.now() - t0 }; })();
check("printedNumbers folds its own whitespace: 40,000 spaces in a RESULT < 1.5 s; digits split by a tab or a line break refused like a space",
  spaced.ms < 1_500 && spaced.p?.[0]?.value === 1.67 && printedNumbers("n = 1\t234") === null && printedNumbers("n = 1\n234") === null, spaced.ms);
const capped = parseProcedureReply(`${block(STEP)}\n${"x".repeat(PROCEDURE_REPLY_MAX)}\n${block(STEP).replace("T1", "T2")}`);
check("a reply past PROCEDURE_REPLY_MAX is cut there: truncated, the block before kept, the one after not read",
  capped.truncated && capped.value.tasks.length === 1 && capped.warnings.some((w) => w.includes(`cut at ${PROCEDURE_REPLY_MAX}`)), capped.warnings);

// §7 marked blocks
console.log("§7 marked blocks in linear time, exactly as the pattern (SEC-R2-02)");
/** HEAD's (684c227) `splitMarkedBlocks` verbatim: the reference its linear reading must equal. */
function headBlocks(text: string, name: string): string[] {
  const re = new RegExp(`={3,}\\s*${name}_START\\s*={3,}([\\s\\S]*?)={3,}\\s*${name}_END\\s*={3,}`, "gi");
  return [...text.matchAll(re)].map((m) => m[1].replace(/^\s*\n/, "").replace(/\s+$/, ""));
}
let seed = 20261013;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const ALPHA = ["=", "=", "===", "======", " ", "\n", "\t", "ITEM_START", "ITEM_END", "item_start", "Item_End", "KEY: C1", "x", "ITEM", "_END"];
const differ: string[] = [];
for (let c = 0; c < 20_000; c++) {
  const s = Array.from({ length: 1 + rnd(14) }, () => ALPHA[rnd(ALPHA.length)]).join("");
  if (!eq(splitMarkedBlocks(s, "ITEM"), headBlocks(s, "ITEM"))) differ.push(s);
}
check("20,000 seeded texts of markers, runs of „=“, spaces and case: the same blocks as HEAD's pattern", differ.length === 0, differ.slice(0, 3));
check("…its edges: a glued empty block, an END before a later END, an overlapping START", ["===ITEM_START======ITEM_END===", "===ITEM_START=====ITEM_END===",
  "===ITEM_START======ITEM_END===\nC1\n===ITEM_END===", "===ITEM_END======ITEM_START===x===ITEM_END==="].every((s) => eq(splitMarkedBlocks(s, "ITEM"), headBlocks(s, "ITEM"))));
const t0 = performance.now();
const flood = [splitMarkedBlocks(`===GRADE_START${"=".repeat(40_000)}`, "GRADE"), splitMarkedBlocks("===ITEM_START===\n".repeat(20_000), "ITEM"), splitMarkedBlocks(" ".repeat(40_000), "ITEM")];
check("every role's floods (40,000 „=“ after an open marker, 20,000 open markers, 40,000 spaces) < 1.5 s, nothing guessed", performance.now() - t0 < 1_500
  && flood.every((b) => b.length === 0), Math.round(performance.now() - t0));

// §8 the verdict
console.log("§8 a worked verdict without a line (COR-06)");
const keyed = (keys: string, v: () => unknown) => Object.fromEntries(keys.split(" ").map((k) => [k, v()]));
const noop = () => {};
const WORKED = { id: "pw", family: "procedure", ...keyed("integrationForm labelKey headerConcept depth kind criterion", () => null), ...keyed("intake examFormat refresh", () => false),
  answerMode: "numeric", gradedBy: "code", confidenceMode: "none", moduleCode: "M5", moduleName: "Statistik II", headerLecture: "", estSeconds: 180, text: S1,
  procedure: { stage: "worked", steps: [], fields: [], table: null, selfExplain: "Erkläre in einem Satz, warum der letzte Schritt so gerechnet wird.", interpretation: null } } as unknown as RundeItemView;
const shown = (quote: string | null, language = "german") => renderToStaticMarkup(h(ConceptVerdict, { item: WORKED, attempt: { id: "a1", itemId: "pw", rundeId: "r1", state: "graded",
  gradedBy: "micro", countsAs: "miss", ...keyed("confidence micro deep appeal retry followUp next queuePos gradedAt", () => null),
  ...keyed("regradable guessed appealAllowed seen", () => false), dontKnow: true, confidentError: "no", label: { moduleCode: "M5", family: "procedure", concept: null },
  verdict: { result: "dont_know", overridable: false, sources: quote ? [{ lectureId: "", lectureNo: 0, lectureTitle: "", moduleCode: "M5", sourceId: null, page: null, anchor: quote,
    anchorKind: "text", sheet: true }] : [] } satisfies VerdictView } as AttemptView, reported: false, language, actions: new Proxy({}, { get: () => noop }) as RundeControls, trust: null, onNext: noop }))
  .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const none = shown(null), noneEn = shown(null, "english"), line = shown("Die Varianzen sind ähnlich, daher wird gepoolt.");
check("„Weiß ich nicht“ on a worked item with no line: a headline without a colon (DE + EN), nothing promised under it",
  none.startsWith("Notiert — die Musterlösung hat dazu keinen Satz.") && !none.includes("So steht es") && noneEn.startsWith("Noted — the model solution has no sentence on this."), [none, noneEn]);
check("counter-case: with its justification the headline and its Musterlösung quote (D6)", line.startsWith("So steht es in der Musterlösung: „Die Varianzen sind ähnlich"), line);

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptprocedure (tests/test-concept-procedure-12.ts): all checks passed");
