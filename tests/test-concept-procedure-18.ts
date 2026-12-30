// @suite conceptprocedure
// P14 last review before the commit (2026-10-14), pure (no database): a RESULT or FINAL is one bounded line read without
// recursion (SEC-FIN-01, SEC-FIN-02, LAST-SEC-01); a substitution's prose and function names never become its key's label, nor
// do numbers that state the key (COR-FIN-01, LAST-COR-04); integer degrees of freedom only (COR-FIN-04); a colon after a number
// stops a chain (COR-FIN-02); a nameless step hands on to the chain's last value (LAST-COR-01); an integer's „!“ is a factorial
// wherever it stands (COR-FIN-03, LAST-COR-02); an interval keys nothing (LAST-COR-03, COR-FIN-05); the shared block helpers
// and the normaliser read floods in linear time, exactly as their patterns did (SEC-FIN-03, LAST-SEC-02, SEC-FIN-04).
// Statistics and maths only.
// SECTIONS (grep "^// §"):
//   §1 one bounded line · §2 labels · §3 chains · §4 factorials · §5 intervals · §6 block helpers · §7 the normaliser
import { elementLines, pipeFields, readFields } from "../src/lib/concepts/concept-blocks";
import type { NumberKey, ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import { gradeNumber } from "../src/lib/concepts/concept-keyed-grade";
import { normalizeDe } from "../src/lib/concepts/concept-normalize";
import { askedKeysOf, checkProcedureTask, procedureStages, type ProcedureCheckContext, type ProcedureLayout } from "../src/lib/concepts/concept-procedure";
import { fieldNumberText } from "../src/lib/concepts/concept-procedure-keys";
import { trimMarks } from "../src/lib/concepts/concept-procedure-labels";
import { numberKeysOf, printedNumbers } from "../src/lib/concepts/concept-procedure-numbers";
import { parseDeepReply, parseMicroReply } from "../src/lib/grading/team-grade-parse";
import { parseHoldoutReply } from "../src/lib/quiz/team-exam-parse";
import { parseLinkerReply } from "../src/lib/quiz/team-knowledge-parse";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const pg = (text: string) => [{ sourceId: "x", page: 1, text, tableText: "", figureHeavy: false, textless: false }];
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
/** printedNumbers as [label, value] pairs; "null" when refused, "THROW" when it throws. */
const read = (s: string) => { try { const p = printedNumbers(s); return p === null ? "null" : js(p.map((x) => [x.label, x.value])); } catch { return "THROW"; } };
/** Strings whose reading is not the wanted one, with what they read. */
const misread = (cases: [string, string][]) => cases.filter(([s, want]) => read(s) !== want).map(([s]) => [s, read(s)]);
const keysAt = (text: string, anchor = text) => js(numberKeysOf(Q(text, anchor), "f", "german")?.map((k) => [k.label, k.value]) ?? null);
const timed = <T,>(fn: () => T) => { const t0 = performance.now(); let value: T | "THROW"; try { value = fn(); } catch { value = "THROW"; } return { value, ms: performance.now() - t0 }; };
/** A sub-task on its sheet and Musterlösung (one page each), checked as the reducer checks it. */
const sub = (sheet: string, solution: string[], t: Partial<ProcedureTaskReply>) => {
  const ctx: ProcedureCheckContext = { sheet: pg(sheet), solution: pg(solution.join("\n")), whenFact: null, procedureName: "der t-Test", language: "german" };
  const statement = t.statement ?? sheet;
  return checkProcedureTask({ key: "T1", label: "Aufgabe 1", procedure: "P1", variant: null, statement, statementAnchor: statement.split("\n").pop()?.slice(3) ?? "", statementPage: 1,
    table: null, steps: [], final: null, interpretation: null, selfExplain: null, ...t }, ctx);
};
const stagesOf = (l: ProcedureLayout) => procedureStages(l).map((x) => (x.blank ? `${x.stage}:${x.blank}` : x.stage));
const labelled = (keys: readonly NumberKey[]) => keys.map((k) => `${k.label} = ${k.value}`);
const layoutOf = (r: ReturnType<typeof sub>) => (r.ok ? { steps: r.layout.steps.map((s) => labelled(s.result)), stages: stagesOf(r.layout), faded2: labelled(askedKeysOf(r.layout, "faded", 2)) } : r.reason);
const S1 = "20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).\na) Prüfen Sie gegen den Normwert 22 (α = .05, zweiseitig).";
/** The t-test of S1 with its Musterlösung's lines; the last line is step 3 and the FINAL. */
const tTest = (lines: string[], results = lines) => sub(S1, lines, {
  steps: lines.map((l, i) => step(`Schritt ${i + 1}`, results[i], l)), final: Q(results[results.length - 1], lines[lines.length - 1]) });

// §1 one bounded line
console.log("§1 a RESULT or FINAL is one bounded line, read without recursion (SEC-FIN-01, SEC-FIN-02, LAST-SEC-01)");
const floods = [timed(() => printedNumbers("=x>".repeat(2_000))), timed(() => printedNumbers("=→".repeat(3_000))), timed(() => printedNumbers("= →".repeat(2_000))),
  timed(() => printedNumbers(`t = 2${".".repeat(5_990)}x`)), timed(() => printedNumbers(`a${",".repeat(5_990)}b t = 2`)), timed(() => printedNumbers(`t = 2${"!".repeat(5_990)}x`)),
  timed(() => printedNumbers(`|1|${"|1|".repeat(2_000)} = 2`))];
check("6,000-character RESULTs of „=x>“, „=→“, „= →“, a run of „.“, „,“ or „!“, and of „|1|“: each refused (null) in < 200 ms, never a throw (1.3 s, a stack overflow, 0.1–0.3 s each before)",
  floods.every((r) => r.value === null && r.ms < 200), floods.map((r) => [r.value === "THROW" ? "THROW" : js(r.value), Math.round(r.ms)]));
const chained = "SE = s/√n ⇒ ".repeat(32) + "SE = 0,85";
const deepest = [timed(() => printedNumbers("=→".repeat(200))), timed(() => printedNumbers("=x>".repeat(133))), timed(() => printedNumbers(chained))];
check("…the longest a line may be (400 characters): 200 „=→“, 133 „=x>“, 32 formulas before a stop — read in a loop, no throw, < 200 ms each; the chain keys SE = 0,85",
  deepest.every((r) => r.value !== "THROW" && r.ms < 200) && read(chained) === '[["SE",0.85]]', deepest.map((r) => [js(r.value), Math.round(r.ms)]));
const at400 = `${"x".repeat(391)} t = 2,35`, at401 = `${"x".repeat(392)} t = 2,35`;
check("…counter-case: a 400-character line still reads (its key 2,35), 401 characters are refused", at400.length === 400 && JSON.parse(read(at400))[0]?.[1] === 2.35 && read(at401) === "null", [read(at400), read(at401)]);
const marks = [timed(() => trimMarks(`t = 2${".".repeat(60_000)}`, ".,;:!")), timed(() => trimMarks(`a${",".repeat(60_000)}b`, ",:;"))];
check("trailing marks stripped in linear time: 60,000 „.“ (all go) and 60,000 „,“ inside a word (none go) < 200 ms each",
  marks[0].value === "t = 2" && marks[1].value.length === 60_002 && marks.every((r) => r.ms < 200), marks.map((r) => Math.round(r.ms)));

// §2 labels
console.log("§2 a label names a quantity: prose, function names and its own key's digits never do (COR-FIN-01, LAST-COR-04, COR-FIN-04)");
const PROSE: [string, string][] = [
  ["SE = σ/√n ⇒ eingesetzt 3,82/√20 = 0,85", '[["SE",0.85]]'], ["SE = s/√n → gerundet 0,854 = 0,85", '[["SE",0.85]]'], ["SE = s/√n → numerisch 3,82/√20 = 0,85", '[["SE",0.85]]'],
  ["SE = s/√n ⇒ konkret 3,82/√20 = 0,85", '[["SE",0.85]]'], ["t = (x̄ − μ)/SE ⇒ in Zahlen (24,6 − 22)/0,85 = 3,06", '[["t",3.06]]'], ["SE = s/√n ⇒ Einsetzen ergibt 3,82/√20 = 0,85", '[["SE",0.85]]'],
  ["SE = s/√n ⇒ Wurzel aus 0,7225 = 0,85", '[["SE",0.85]]'], ["s = √s² ⇒ rund √14,59 = 3,82", '[["s",3.82]]'], ["SE = s/√n. Einsetzen ergibt 3,82/√20 = 0,85", '[["SE",0.85]]'],
  ["t = (x̄ − μ)/SE. Das ergibt 2,6/0,85 = 3,06", '[["t",3.06]]'], ["p = P(|T| ≥ 3,06) ⇒ 2 · (1 − pt(3,06; 19)) = 0,0064", '[["p",0.0064]]']];
check("a substitution led by prose („eingesetzt“, „in Zahlen“, „Wurzel aus“, „Das ergibt“ …) or a function's name („pt(…)“) continues the formula's label (they keyed „gerundet 0,854“ …)",
  misread(PROSE).length === 0, misread(PROSE));
const OWN: [string, string][] = [["SE = s/√n ⇒ SE · 2 = 1,7", '[["SE · 2",1.7]]'], ["obere Grenze = Q3 + 1,5 · IQR. Somit obere Grenze = 7 + 6 = 13", '[["obere Grenze",13]]'],
  ["SE = s/√n → 1,96 · SE = 1,67", '[["1,96 · SE",1.67]]'], ["d = (x̄1 − x̄2)/s → x̄1 − x̄2 = 3,4", '[["x̄1 − x̄2",3.4]]'], ["gerundet 0,854 = 0,85", '[[null,0.85]]'], ["Var(X) = 14,59", '[["Var(X)",14.59]]']];
check("counter-cases: a symbol or words alone stay a name („SE · 2“, „obere Grenze“, „1,96 · SE“, „x̄1 − x̄2“, „Var(X)“); a label whose own digits state its key gives way to „Ergebnis“",
  misread(OWN).length === 0 && keysAt("gerundet 0,854 = 0,85") === '[["Ergebnis",0.85]]', misread(OWN));
const DF: [string, string][] = [["t(19; 0,975) = 2,09", '[["t(19; 0,975)",2.09]]'], ["z(0,975) = 1,96", '[["z(0,975)",1.96]]'], ["χ²(4; 0,95) = 9,49", '[["χ²(4; 0,95)",9.49]]'],
  ["F(2; 57; 0,95) = 3,16", '[["F(2; 57; 0,95)",3.16]]'], ["Φ(1,5) = 0,9332", '[["Φ(1,5)",0.9332]]'], ["1 − Φ(1,64) = 0,05", '[["1 − Φ(1,64)",0.05]]'], ["t(19,5) = 2,10", '[["t(19,5)",2.1]]'],
  ["t(28) = 2,35", '[["t",2.35]]'], ["F(2, 57) = 4,2", '[["F",4.2]]'], ["F(2; 57) = 4,2", '[["F",4.2]]'], ["t(df = 28) = 2,35", '[["t",2.35]]'], ["t (28) = 2,35", '[["t",2.35]]']];
check("a bracket holding a decimal stays in the label (a quantile, a function value, Welch's df); integer degrees of freedom go, as the grader strips them",
  misread(DF).length === 0, misread(DF));
const rounded = layoutOf(tTest(["Differenz: 24,6 − 22 = 2,6", "SE = s/√n → gerundet 0,854 = 0,85", "Prüfgröße: t = 2,6 / 0,85 = 3,06"], ["Differenz = 2,6", "SE = s/√n → gerundet 0,854 = 0,85", "t = 2,6 / 0,85 = 3,06"]));
check("end to end: step 2 „SE = s/√n → gerundet 0,854 = 0,85“ — faded:2 asks SE and t, never a field „gerundet 0,854“ stating its own key",
  js(rounded) === js({ steps: [["Differenz = 2.6"], ["SE = 0.85"], ["t = 3.06"]], stages: ["worked", "faded:1", "faded:2", "full"], faded2: ["SE = 0.85", "t = 3.06"] }), rounded);
const quantile = layoutOf(tTest(["Differenz: 24,6 − 22 = 2,6", "Kritischer Wert: t(19; 0,975) = 2,09", "Prüfgröße: t = 2,6 / 0,85 = 3,06"], ["Differenz = 2,6", "t(19; 0,975) = 2,09", "t = 2,6 / 0,85 = 3,06"]));
check("end to end: a step „t(19; 0,975) = 2,09“ before t = 3,06 — faded:2's two fields are told apart (both read „t“ before)",
  typeof quantile !== "string" && js(quantile.faded2) === '["t(19; 0,975) = 2.09","t = 3.06"]', quantile);

// §3 chains
console.log("§3 a colon after a number stops a chain; a nameless step hands on to the chain's last value (COR-FIN-02, LAST-COR-01)");
const COLON: [string, string][] = [["s² = QS/(n − 1) ⇒ mit QS = 90: 90/9 = 10", '[["QS",90]]'], ["s² = QS/(n − 1) mit QS = 90: 90/9 = 10", '[["QS",90]]'],
  ["z = (x − μ)/σ ⇒ für x = 115: (115 − 100)/15 = 1", '[["x",115]]'], ["t = (x̄ − μ)/SE ⇒ mit x̄ = 24,6: (24,6 − 22)/0,85 = 3,06", '[["x̄",24.6]]'], ["QS = 90: 90/9 = 10", '[["QS",90]]']];
check("„label = v: expression = w“ keys v under its label (true pairs: QS = 90, x = 115, x̄ = 24,6; they keyed QS = 10, x = 1, x̄ = 3,06)", misread(COLON).length === 0, misread(COLON));
check("…counter-cases: a ratio glued on both sides („3:2“) still divides, a colon before a word ends a clause as before",
  read("Odds = 3:2 = 1,5") === '[["Odds",1.5]]' && read("SE = 1,21: Prüfgröße t = 2,15") === '[["SE",1.21]]', [read("Odds = 3:2 = 1,5"), read("SE = 1,21: Prüfgröße t = 2,15")]);
const given = layoutOf(tTest(["Differenz: 24,6 − 22 = 2,6", "SE = 3,82 / √20 = 0,85", "t = (x̄ − μ)/SE ⇒ mit x̄ = 24,6: (24,6 − 22)/0,85 = 3,06"], ["Differenz = 2,6", "SE = 0,85", "t = (x̄ − μ)/SE ⇒ mit x̄ = 24,6: (24,6 − 22)/0,85 = 3,06"]));
check("end to end: that line as step 3 and FINAL keys x̄ = 24,6, which the statement prints — worked only, no stage asks „x̄“ = 3,06", js(given) === js({ steps: [["Differenz = 2.6"], ["SE = 0.85"], ["x̄ = 24.6"]], stages: ["worked"], faded2: ["SE = 0.85", "x̄ = 24.6"] }), given);
const NAMELESS: [string, string][] = [["x̄ = Σx/n ⇒ 24 + 26 + 23 + 25 = 98 ⇒ 98/4 = 24,5", '[["x̄",24.5]]'], ["s² = Σ(x − x̄)²/(n − 1) ⇒ 0,25 + 2,25 + 1,25 + 0,25 = 4 ⇒ 4/3 = 1,33", '[["s²",1.33]]'],
  ["SE = s/√n ⇒ √20 = 4,47 ⇒ 3,82/4,47 = 0,85", '[["SE",0.85]]'], ["r = Kov/(s_x · s_y) ⇒ 4,2 · 7,1 = 29,82 ⇒ 12,3/29,82 = 0,41", '[["r",0.41]]'], ["t = (x̄ − μ)/SE ⇒ 24,6 − 22 = 2,6 ⇒ 2,6/0,85 = 3,06", '[["t",3.06]]'],
  ["t = (x̄ − μ)/SE ⇒ 24,6 − 22 = 2,6 → t = 2,6/0,85 = 3,06", '[["t",3.06]]'], ["t = (x̄ − μ)/(s/√n) ⇒ 3,82/√20 = 0,85 ⇒ 2,6/0,85 = 3,06", '[["t",3.06]]'],
  ["F = MQ_A/MQ_R ⇒ 24,8/2 = 12,4 ⇒ 12,4/2,95 = 4,20", '[["F",4.2]]'], ["χ² = Σ (B − E)²/E ⇒ (12 − 10)²/10 = 0,4 ⇒ 0,4 + 1,6 + 2,5 = 4,5", '[["χ²",4.5]]']];
check("a nameless intermediate followed by another nameless step or the formula's own name: the chain's last value under the formula's name (they keyed x̄ = 98, s² = 4, SE = 4,47 …)",
  misread(NAMELESS).length === 0, misread(NAMELESS));
const STAYS: [string, string][] = [["SE = s/√n ⇒ 1,66/√20 = 0,37", '[["SE",0.37]]'], ["t = (x̄ − μ)/SE ⇒ 2,6/0,85 = 3,06 > t_krit = 2,09", '[["t",3.06]]'], ["t = (x̄ − μ)/SE ⇒ 2,6/0,85 = 3,06 bei df = 19", '[["t",3.06]]'],
  ["SE = s/√n ⇒ 3,82/√20 = 0,85 → t = 2,6/0,85 = 3,06", '[["SE",0.85]]']];
check("…counter-cases: a last step keeps the formula's name; before a statement of another name (a comparison, a joining word, an arrow) the value stays", misread(STAYS).length === 0, misread(STAYS));
const VS = "Vier Messwerte: 24, 26, 23, 25.\na) Berechnen Sie die Stichprobenvarianz.", VL = ["x̄ = Σx/n ⇒ 24 + 26 + 23 + 25 = 98 ⇒ 98/4 = 24,5", "s² = Σ(x − x̄)²/(n − 1) ⇒ 0,25 + 2,25 + 1,25 + 0,25 = 4 ⇒ 4/3 = 1,33"];
const variance = sub(VS, VL, { steps: [step("Mittelwert", VL[0], VL[0]), step("Varianz", VL[1], VL[1])], final: Q("s² = 1,33", VL[1]) });
const f1 = variance.ok ? askedKeysOf(variance.layout, "faded", 1)[0] : null;
check("end to end: the variance sheet keys [x̄ = 24,5][s² = 1,33] with worked, faded:1, full; faded:1 grades „1,33“ right and „4“ wrong (it asked s² = 4)",
  variance.ok && js(layoutOf(variance)) === js({ steps: [["x̄ = 24.5"], ["s² = 1.33"]], stages: ["worked", "faded:1", "full"], faded2: ["x̄ = 24.5", "s² = 1.33"] })
  && !!f1 && gradeNumber(fieldNumberText("1,33", f1), f1).ok && !gradeNumber(fieldNumberText("4", f1), f1).ok, layoutOf(variance));

// §4 factorials
console.log("§4 an integer's „!“ is a factorial wherever it stands (COR-FIN-03, LAST-COR-02)");
const FACT = ["Anzahl der Reihenfolgen = 5!", "Anzahl der Möglichkeiten = 4!", "n = 4!", "Anzahl = 10!", "Anzahl = (10 − 1)! = 9!", "Permutationen = 5!.", "Anzahl = 6!, also P = 1/720 ≈ 0,0014",
  "N = 4!; P = 1/24 ≈ 0,042", "|Ω| = 6!; P = 1/6! ≈ 0,0014", "n = 24!"];
check("a factorial at a line's or a segment's end keys nothing (they keyed its base: 5, 4, 10, 9, 6 …)", FACT.every((s) => read(s) === "null"), FACT.map((s) => [s, read(s)]));
check("…before a sentence's end it is a formula: „Anzahl = 5! Somit ist P = 1/120 = 0,0083“ keys P, „n = 24! Damit ist p = 0,05“ keys p (both keyed the base)",
  read("Anzahl = 5! Somit ist P = 1/120 = 0,0083") === '[["P",0.0083]]' && read("n = 24! Damit ist p = 0,05") === '[["p",0.05]]');
check("…and no anchor assigns its base: „Anzahl = 5“ fails „Anzahl = 5! = 120“, „Anzahl = 120“ passes; a decimal's „!“ still marks („t = 3,06!“, its anchor „t = 3,06! > 2,09“)",
  keysAt("Anzahl = 5", "Anzahl = 5! = 120") === "null" && keysAt("Anzahl = 120", "Anzahl = 5! = 120") === '[["Anzahl",120]]' && keysAt("t = 3,06!", "t = 3,06! > 2,09") === '[["t",3.06]]');
const TS = "10 Personen sitzen an einem runden Tisch.\na) Wie viele Sitzordnungen gibt es?", TL = "Anzahl = (10 − 1)! = 9!";
const table = sub(TS, [TL], { steps: [step("Kreis", TL, TL)], final: Q(TL, TL) });
check("end to end: the round table with FINAL „Anzahl = (10 − 1)! = 9!“ is skipped as „number“ (it asked Anzahl = 9 and graded 362880 wrong)", !table.ok && table.reason === "number", table);

// §5 intervals
console.log("§5 an interval keys nothing (LAST-COR-03, COR-FIN-05)");
const CI = ["KI = 24,6 ± 1,78", "KI = 24,6 ± 1,96 · 0,85 = 24,6 ± 1,67", "Intervall = 24,6 ± 1,67 → [22,93; 26,27]", "M ± SD = 24,6 ± 3,82", "KI = 22,93; 26,27", "KI = 22,93 ≤ μ ≤ 26,27",
  "x̄ ± t · SE = 24,6 ± 1,78", "95%-KI für μ = 24,6 ± 1,78", "Konfidenzintervall = 24,6 ± 1,78", "x = 22,93; 26,27", "Δ = [– 0,2; 1,4]", "x = 22,93 ≤ μ ≤ 26,27"];
check("a label naming an interval or holding „±“, a bare second bound after „;“ or inside the bracket, a „≤ … ≤“ pair: refused (they keyed the centre or the lower bound)",
  CI.every((s) => read(s) === "null"), CI.map((s) => [s, read(s)]));
const VALUES: [string, string][] = [["M = 24,6 ± 3,82", '[["M",24.6]]'], ["x̄ = 24,6 ± 3,8 (M ± SD)", '[["x̄",24.6]]'], ["KI-Breite = 3,34", '[["KI-Breite",3.34]]'],
  ["untere Grenze = 22,93", '[["untere Grenze",22.93]]'], ["untere KI-Grenze = 22,93", '[["untere KI-Grenze",22.93]]'], ["M = 24,6; SD = 3,82", '[["M",24.6],["SD",3.82]]'],
  ["24,6; – 0,3", '[[null,24.6],[null,-0.3]]'], ["p = .032 < .05", '[["p",0.032]]']];
check("counter-cases: a value with its spread, one bound, a width, two labelled values, two bare ones, one comparison keep their keys", misread(VALUES).length === 0, misread(VALUES));
const kiTask = tTest(["Differenz: 24,6 − 22 = 2,6", "SE = 3,82 / √20 = 0,85", "KI = 24,6 ± 2,09 · 0,85 = 24,6 ± 1,78"], ["Differenz = 2,6", "SE = 0,85", "KI = 24,6 ± 2,09 · 0,85 = 24,6 ± 1,78"]);
check("end to end: a sub-task whose last step and FINAL is the interval is skipped as „number“ (it asked KI = 24,6)", !kiTask.ok && kiTask.reason === "number", kiTask);

// §6 block helpers
console.log("§6 the shared block helpers in linear time, exactly as their patterns read (SEC-FIN-03, LAST-SEC-02)");
let seed = 20261014;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const pick = (alpha: readonly string[], n: number) => Array.from({ length: 1 + rnd(n) }, () => alpha[rnd(alpha.length)]).join("");
const keysIn = (inner: string) => { const body = /^\s*R\s*(?::|$)/i.test(inner) ? inner.replace(/^\s*R\s*:?/i, "") : inner; return [...new Set([...body.toUpperCase().matchAll(/\b([A-Z]\d+)\b/g)].map((m) => m[1]))]; };
/** An element's text as `\s*\[([^\]]*)\]\s*$` cut its citation before (HEAD's pattern). */
const citedText = (rest: string) => { const t = /\s*\[([^\]]*)\]\s*$/.exec(rest); return t && keysIn(t[1]).length ? rest.slice(0, t.index).trim() : rest; };
/** A pipe line's parts and pages as HEAD's `splitPipes` and page pattern read them. */
function headPipes(value: string): [string, number | null][] {
  const parts: string[] = [];
  let current = "", open = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (!open && "„“”»«‚‘’\"'‹›".includes(ch) && (current.trim() === "" || /^[A-Z][A-Z0-9_]*:$/.test(current.trim()))) open = true;
    else if (open && "“”»«‘’\"'‹›".includes(ch) && current.trim() !== "" && /^(?:$|[\s|[(),;.:!?])/.test(value.slice(i + 1))) open = false;
    else if (!open && ch === "|") { parts.push(current); current = ""; continue; }
    current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter((p, i, all) => p !== "" || (i > 0 && i < all.length - 1))
    .map((p) => { const m = /[[(]\s*(?:S\.|Seite|p\.|page|pp\.)\s*(\d+)[^\])]*[\])]\s*$/i.exec(p); return [p, m ? Number(m[1]) : null]; });
}
const CITE = [" ", "  ", "\t", "[", "]", "F1", "F23", "R", "R:", "R5", ",", "x", "a b", "[F7]", "(", " [ "];
const PIPE = [" ", "|", "\"", "„", "“", "”", "'", "’", "»", "«", "[", "]", "(", ")", "S.", "p.", "pp.", "Seite", "page", "12", "3", "ANCHOR", ":", "ANCHOR:", "A", "_", "x", ".", "?"];
const FIELD = [" ", "\t", "\u00a0", "x", "a b", "\n", "- y", "\u2028", "1"];
const unequal: unknown[] = [];
for (let c = 0; c < 20_000; c++) {
  const rest = pick(CITE, 10), pipe = pick(PIPE, 14), field = pick(FIELD, 10);
  const el = elementLines(`- E1 core: ${rest}`)[0];
  if (el.text !== citedText(rest.trim())) unequal.push(["cite", rest, el.text]);
  if (js(pipeFields(pipe).parts.map((p) => [p.text, p.page])) !== js(/^\s*(?:-|—)?\s*$/.test(pipe) ? [] : headPipes(pipe.trim()))) unequal.push(["pipe", pipe]);
  const want = ["a", ...field.split("\n").map((l) => l.replace(/\s+$/, ""))].join("\n").trim();
  if (readFields(`TEXT: a\n${field}`, ["TEXT"]).TEXT !== want) unequal.push(["field", field]);
}
check("20,000 seeded element lines, pipe lines and continuation lines read exactly as HEAD's patterns read them (citation cut, pipe parts and pages, trailing whitespace)",
  unequal.length === 0, unequal.slice(0, 3));
const RULE = [["rule_out: schließt t aus [F7]", "schließt t aus", '["F7"]'], ["rule_out [F7]: schließt t aus", "schließt t aus", '["F7"]'], ["rule_out  [F7]  : z statt t", "z statt t", '["F7"]'],
  ["rule_out   : z statt t", "z statt t", "[]"]] as const;
check("…edges: of two page references in the last bracket the first counts („[S. 12 (p. 3)“ → 12), a label word without its colon opens no quote („ANCHOR „a | b““ is two parts, „ANCHOR: „a | b““ one)",
  pipeFields("a | [S. 12 (p. 3)").parts[1]?.page === 12 && js(headPipes("a | [S. 12 (p. 3)")) === '[["a",null],["[S. 12 (p. 3)",12]]'
  && pipeFields("ANCHOR „a | b“").parts.length === 2 && pipeFields("ANCHOR: „a | b“").parts.length === 1 && headPipes("ANCHOR „a | b“").length === 2);
check("rule_out lines with one whitespace run before the colon read as before: the citation before or after the meaning, spaces around it",
  RULE.every(([line, text, keys]) => { const e = elementLines(line)[0]; return e?.kind === "rule_out" && e.text === text && js(e.factKeys) === keys; }), RULE.map(([l]) => elementLines(l)[0]));
const sp = (n: number) => " ".repeat(n);
const helpers = [timed(() => readFields(`TEXT: a\n${sp(60_000)}x`, ["TEXT"])), timed(() => elementLines(`rule_out${sp(60_000)}x`)), timed(() => elementLines(`- E1 core: a ${"[".repeat(60_000)}`)),
  timed(() => elementLines(`- E1 core: a${sp(60_000)}[F1`)), timed(() => elementLines(`- E1 core: a\n${"x\n".repeat(200_000)}`)), timed(() => pipeFields(`a | [S. ${"1".repeat(60_000)}`)),
  timed(() => pipeFields(`a | ${"(p.1".repeat(15_000)}`)), timed(() => pipeFields(`x${"„".repeat(200_000)}`))];
check("60,000-character runs through readFields, elementLines (rule_out, „[“, spaces before „[F1“, 200,000 wrapped lines) and pipeFields (digits, „(p.1“, 200,000 quote marks): each < 200 ms (13 s, 12 s, 11 s, 13 s, 5 s, … 4.7 s before)",
  helpers.every((r) => r.value !== "THROW" && r.ms < 200), helpers.map((r) => Math.round(r.ms)));
const roles = [timed(() => parseMicroReply(`===GRADE_START===\nQ: Q1\nTRANSCRIPT: a\n${sp(60_000)}x\nE1: present | „a“\n===GRADE_END===`)),
  timed(() => parseDeepReply(`===ASSESSMENT_START===\nQ: Q1\nFEEDBACK: a\n${sp(60_000)}x\n===ASSESSMENT_END===`, ["Q1"])),
  timed(() => parseDeepReply(`===ASSESSMENT_START===\nQ: Q1\nCORE_GAP: a | [S. ${"1".repeat(60_000)}\n===ASSESSMENT_END===`, ["Q1"])),
  timed(() => parseLinkerReply(`===EDGE_START===\nFROM: U1\nTO: U2\nTYPE: x\nWHY: w\na${"\t".repeat(60_000)}b\n===EDGE_END===`)),
  timed(() => parseHoldoutReply(`===ITEM_START===\nSLOT: H1\nFAMILY: deep\nFORM: explain\nTEXT: Warum?\nELEMENTS:\n- E1 core: a${sp(20_000)}b\n===ITEM_END===`, { slotIds: ["s1"] } as never))];
check("…through the roles: micro TRANSCRIPT and deep FEEDBACK with 60,000 spaces, a deep CORE_GAP with 60,000 digits, a linker EDGE line with 60,000 tabs, a holdout ELEMENTS line with 20,000 spaces: each < 200 ms",
  roles.every((r) => r.value !== "THROW" && r.ms < 200), roles.map((r) => Math.round(r.ms)));

// §7 the normaliser
console.log("§7 normalizeDe's arrows and comparisons in linear time, the same output (SEC-FIN-04)");
const norm = [timed(() => normalizeDe(`a${sp(40_000)}b`)), timed(() => normalizeDe(`a${sp(40_000)}→${sp(40_000)}b`)), timed(() => normalizeDe(`t${"\t".repeat(40_000)}<= 2`))];
check("40,000 spaces (around an arrow, before a comparison too): each < 200 ms (8 s before)", norm.every((r) => r.ms < 200), norm.map((r) => Math.round(r.ms)));
const SAME: [string, string, boolean][] = [["a  →  b", "a -> b", false], ["x<=y", "x <= y", false], ["μ1 ≠ μ2", "mu1 != mu2", false], ["- → x", "-> x", false], ["p  ⇒\n  q", "p =>\nq", true],
  ["t > 2,05", "t > 2.05", false], ["Wert < -0,5", "wert < -0.5", false], ["a -->b", "a -> b", false]];
check("…its output unchanged: spaced arrows and comparisons, a bullet before an arrow, lines kept", SAME.every(([s, want, lines]) => normalizeDe(s, { keepLines: lines }) === want),
  SAME.map(([s, , lines]) => normalizeDe(s, { keepLines: lines })));

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptprocedure (tests/test-concept-procedure-18.ts): all checks passed");
