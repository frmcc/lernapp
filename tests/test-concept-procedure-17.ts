// @suite conceptprocedure
// P14 visual-check recheck (2026-10-14) of the review fixes, pure (no database): a value before a chain's stop with what marks
// it — significance stars, „!“ after decimals, „…“, „%“ — stays the value (RC-01, RECHK-05); an equation editor's star „∗“ after
// a value is a significance star (RC-02); a statement's label without the words leading into it, a nameless one continuing the
// formula's (RC-05, RECHK-03); a glued bracket that computes nothing is a remark (RECHK-01); a negative integer key with English
// thousands (RECHK-04); every role's marker count linear on both sides (RC-03, RECHK-02). The final review (2026-10-14): a star
// before a bracket or a number multiplies, a „± …“ tail computes, an integer's „!“ is its factorial (COR-01, COR-02, SEC-01); a
// named statement keeps its own label, a word in capitals is never a lead word (COR-03, COR-04); star runs and df brackets read
// in linear time (SEC-01, SEC-02); the transcriber's END count (FINAL-07). Statistics and maths only. The database side:
// -13 §4 (RECHK-06); the sitting after a reload: -15 §2 (RC-04).
// SECTIONS (grep "^// §"):
//   §1 a value before a stop · §2 stars · §3 labels · §4 glued brackets · §5 negative integer keys · §6 marker counts
import { countMarkers } from "../src/lib/concepts/concept-blocks";
import type { NumberKey, ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import { gradeNumber } from "../src/lib/concepts/concept-keyed-grade";
import { checkProcedureTask, procedureStages, type ProcedureCheckContext, type ProcedureLayout } from "../src/lib/concepts/concept-procedure";
import { fieldNumberText } from "../src/lib/concepts/concept-procedure-keys";
import { numberKeysOf, printedNumbers } from "../src/lib/concepts/concept-procedure-numbers";
import { parseBuilderReply, parseLinkerReply, parseReaderReply, parseVerifierReply } from "../src/lib/quiz/team-knowledge-parse";
import { parseTranscriberReply } from "../src/lib/quiz/team-transcribe-io";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const pg = (text: string) => [{ sourceId: "x", page: 1, text, tableText: "", figureHeavy: false, textless: false }];
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
/** printedNumbers as [label, value] pairs; "null" when refused. */
const read = (s: string) => { const p = printedNumbers(s); return p === null ? "null" : js(p.map((x) => [x.label, x.value])); };
/** Strings whose reading is not the wanted one, with what they read. */
const misread = (cases: [string, string][]) => cases.filter(([s, want]) => read(s) !== want).map(([s]) => [s, read(s)]);
/** A sub-task on its sheet and Musterlösung (one page each), checked as the reducer checks it. */
const sub = (sheet: string, solution: string[], t: Partial<ProcedureTaskReply>) => {
  const ctx: ProcedureCheckContext = { sheet: pg(sheet), solution: pg(solution.join("\n")), whenFact: null, procedureName: "der t-Test", language: "german" };
  const statement = t.statement ?? sheet;
  return checkProcedureTask({ key: "T1", label: "Aufgabe 1", procedure: "P1", variant: null, statement, statementAnchor: statement.split("\n").pop()?.slice(3) ?? "", statementPage: 1,
    table: null, steps: [], final: null, interpretation: null, selfExplain: null, ...t }, ctx);
};
const stagesOf = (l: ProcedureLayout) => procedureStages(l).map((x) => (x.blank ? `${x.stage}:${x.blank}` : x.stage));
const labelled = (keys: readonly NumberKey[]) => keys.map((k) => `${k.label} = ${k.value}`);
const S1 = "20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).\na) Prüfen Sie gegen den Normwert 22 (α = .05, zweiseitig).";
/** The t-test of S1 whose last step and FINAL are `last`, its Musterlösung's lines `lines` (step 3's anchor the last line). */
const tTest = (last: string, lines = ["Differenz: 24,6 − 22 = 2,6", "SE = 3,82 / √20 = 0,85", `Prüfgröße: ${last}`]) => {
  const r = sub(S1, lines, { steps: [step("Differenz", "Differenz = 2,6", lines[0]), step("Standardfehler", "SE = 0,85", lines[1]),
    ...lines.slice(2, -1).map((l) => step("Also", l, l)), step("Prüfgröße", last, lines[lines.length - 1])], final: Q(last, lines[lines.length - 1]) });
  return r.ok ? { steps: r.layout.steps.map((s) => labelled(s.result)), final: labelled(r.layout.final), stages: stagesOf(r.layout), warnings: r.warnings } : r.reason;
};

// §1 a value before a stop
console.log("§1 a value marked before a chain's stop stays the value (RC-01, RECHK-05)");
const MARKED: [string, string][] = [
  ["t(19) = 3,06** > t_krit = 2,09", '[["t",3.06]]'], ["t(28) = 2,35* mit p = .026", '[["t",2.35]]'], ["F(2, 57) = 4,2* → p = .02", '[["F",4.2]]'],
  ["r = .40** bei n = 30", '[["r",0.4]]'], ["r = .40** (n = 30) > r_krit = .36", '[["r",0.4]]'], ["n = 24,5! Damit ist p = 0,05", '[["n",24.5]]'],
  ["t = 3,06! > t_krit = 2,09", '[["t",3.06]]'], ["t = 3,06… > t_krit = 2,09", '[["t",3.06]]'], ["SE = 1,21 --> t = 2,15", '[["SE",1.21]]'],
];
check("stars, „!“ after decimals, „…“, a spaced remark after the stars, a long arrow's shaft: the value before the stop (they keyed t_krit, p, n, the next statement; an integer's „!“ is a factorial since the last review, -18)",
  misread(MARKED).length === 0, misread(MARKED));
const PERCENT: [string, string][] = [["Anteil = 34,5 % → n = 69", '[["Anteil",34.5]]'], ["p = 3,4 % < 5 %", '[["p",3.4]]']];
check("„%“ after the value before the stop: „Anteil = 34,5 % → n = 69“ keys Anteil = 34,5, „p = 3,4 % < 5 %“ p = 3,4 (RECHK-05)", misread(PERCENT).length === 0, misread(PERCENT));
const FORMULA: [string, string][] = [["SE = 3,82 / √20 → t = 3,06", '[["t",3.06]]'], ["Var = 3,82² → SD = 3,82", '[["SD",3.82]]'],
  ["p = 2(1 − 0,975) > α = .05", '[["α",0.05]]'], ["SE = 1,66 * 0,5 → t = 2,4", '[["t",2.4]]'],
  ["p = 2 * (1 − 0,975) → p = 0,05", '[["p",0.05]]'], ["p = 2*(1 − 0,975) → p = 0,05", '[["p",0.05]]'], ["SE = 3,82 ∗ (1/√20) → SE = 0,85", '[["SE",0.85]]'],
  ["n = 2 * (10) → n = 20", '[["n",20]]'], ["QS = 2,5 * (20 − 1) → QS = 47,5", '[["QS",47.5]]'], ["r = .40**(n = 30) > r_krit = .36", '[["r_krit",0.36]]'],
  ["x̄ = 24,6 ± 1,2 > μ = 22", '[["μ",22]]'], ["Grenze = 24,6 ± 1,78 → untere Grenze = 22,82", '[["untere Grenze",22.82]]'],
  ["Anzahl = 5! → Anzahl = 120", '[["Anzahl",120]]'], ["n = 4! → n = 24", '[["n",24]]'], ["|Ω| = 6! → P = 1/6! = 0,0014", '[["P",0.0014]]'],
  ["Permutationen = 5! > 100", "null"], ["Anzahl = 5! → 120", "null"]];
check("counter-case: an operator (a star before a bracket or a number too), a power, a glued bracket, a „± …“ tail or an integer's „!“ after the number is a formula — the statement after the stop, never its first digit; a factorial without one is refused (final review COR-01, COR-02: they keyed p = 2, SE = 3,82, n = 2, QS = 2,5, x̄, Grenze = 24,6, Anzahl = 5, n = 4, |Ω| = 6)",
  misread(FORMULA).length === 0, misread(FORMULA));
const keysAt = (text: string, anchor = text) => js(numberKeysOf(Q(text, anchor), "f", "german")?.map((k) => [k.label, k.value]) ?? null);
const anchored: [string, string, string][] = [
  ["p = 2 * (1 − 0,975) → p = 0,05", "df = 2; p = 2 * (1 − 0,975) → p = 0,05", '[["p",0.05]]'], ["QS = 2,5*(20 − 1) → QS = 47,5", "s² = 2,5, also QS = 2,5*(20 − 1) → QS = 47,5", '[["QS",47.5]]'],
  ["t = 2,35* (df = 28) > t_krit = 2,05", "t = 2,35* (df = 28) > t_krit = 2,05", '[["t_krit",2.05]]'], ["KI = 24,6 ± 1,67 → KI = [22,93; 26,27]", "KI = 24,6 ± 1,67 → KI = [22,93; 26,27]", "null"],
  ["KI = 24,6 ± 1,96 * (0,85) → KI = [22,9; 26,3]", "KI = 24,6 ± 1,96 * (0,85) → KI = [22,9; 26,3]", "null"]];
const unanchored = anchored.filter(([t, a, want]) => keysAt(t, a) !== want).map(([t, a]) => [t, keysAt(t, a)]);
check("…through the anchor: no operand is keyed where another number is assigned („df = 2; p = 2 * …“ → p = 0,05, „s² = 2,5, also QS = 2,5*(…)“ → 47,5), a single star before a remark multiplies (→ t_krit), an interval's centre never keys „KI“",
  unanchored.length === 0, unanchored);
const SF = "5 Personen stellen sich in einer Reihe auf.\na) Wie viele Reihenfolgen gibt es?", LF = "Anzahl der Reihenfolgen = 5! → Anzahl = 120";
const perm = sub(SF, [LF], { steps: [step("Fakultät", LF, LF)], final: Q(LF, LF) });
check("end to end: a FINAL „Anzahl der Reihenfolgen = 5! → Anzahl = 120“ asks Anzahl = 120 (it asked „Anzahl der Reihenfolgen = 5“)",
  perm.ok && js(labelled(perm.layout.final)) === '["Anzahl = 120"]', perm.ok ? labelled(perm.layout.final) : perm);
const starred = tTest("t(19) = 3,06** > t_krit = 2,09");
check("end to end: step 3 and FINAL „t(19) = 3,06** > t_krit = 2,09“ key t = 3,06 with every stage (faded and full asked the table's t_krit = 2,09)",
  js(starred) === js(tTest("t(19) = 3,06 > t_krit = 2,09")) && typeof starred !== "string" && js(starred.final) === '["t = 3.06"]'
  && js(starred.stages) === '["worked","faded:1","faded:2","full"]', starred);

// §2 stars
console.log("§2 an equation editor's star „∗“ (U+2217) after a value is a significance star (RC-02)");
const STARRED = ["r = .40∗∗", "r = 0,41∗", "t(19) = 3,06∗∗", "p = ,002∗∗∗", "r = .40 ∗∗"];
const keyed = STARRED.map((s) => js(numberKeysOf(Q(s, `Ergebnis: ${s}`), "f", "german")?.map((k) => k.value) ?? null));
check("„r = .40∗∗“, „r = 0,41∗“, „t(19) = 3,06∗∗“, „p = ,002∗∗∗“, „r = .40 ∗∗“: each keys its value against its anchor (each was „number“)",
  js(keyed) === js(["[0.4]", "[0.41]", "[3.06]", "[0.002]", "[0.4]"]), keyed);
const SR = "Für n = 30 Personen liegen Kovarianz 3,2 sowie Streuungen 2 und 4 vor.\na) Berechnen Sie die Korrelation r und prüfen Sie sie.";
const AR = ["Korrelation: r = 3,2 / (2 · 4) = 0,40", "Ergebnis: r = .40∗∗"];
const corr = sub(SR, AR, { steps: [step("Korrelation", "r = 3,2 / (2 · 4) = 0,40", AR[0]), step("Signifikanz", "r = .40∗∗", AR[1])], final: Q("r = .40∗∗", AR[1]) });
check("…end to end: a FINAL „r = .40∗∗“ under „Ergebnis: r = .40∗∗“ builds the sub-task, r = 0,40 (it was skipped as „number“ — and never came back)",
  corr.ok && js(labelled(corr.layout.final)) === '["r = 0.4"]', corr.ok ? labelled(corr.layout.final) : corr);
check("counter-case: „∗“ before a number multiplies — „SE = 1,66 ∗ 0,5 = 0,83“ assigns 0,83, never the operand 1,66",
  numberKeysOf(Q("SE = 1,66", "SE = 1,66 ∗ 0,5 = 0,83"), "s1", "german") === null && js(numberKeysOf(Q("SE = 0,83", "SE = 1,66 ∗ 0,5 = 0,83"), "s1", "german")?.map((k) => k.value)) === "[0.83]");
check("…nor the operand after it: an anchor „r = 1,66 ∗ 0,5“ (or „*“) never assigns 0,5 (final review FINAL-08)",
  numberKeysOf(Q("r = 0,5", "r = 1,66 ∗ 0,5"), "s1", "german") === null && numberKeysOf(Q("r = 0,5", "r = 1,66 * 0,5"), "s1", "german") === null);

// §3 labels
console.log("§3 a statement's label without the words leading into it (RC-05, RECHK-03)");
const LABELS: [string, string][] = [
  ["SE = s/√n. Somit SE = 3,82/√20 = 0,85", '[["SE",0.85]]'], ["s² = Σ(x − x̄)²/(n − 1). Damit gilt s² = 90/9 = 10", '[["s²",10]]'],
  ["SE = s/√n → also SE = 0,85", '[["SE",0.85]]'], ["t = (x̄ − μ)/SE. Also ist t = 2,6/0,85 = 3,06", '[["t",3.06]]'], ["SE = σ/√n ⇒ hier SE = 15/√25 = 3", '[["SE",3]]'],
  ["x̄ = Σx/n. Also x̄ = 45/3 = 15", '[["x̄",15]]'], ["SE = s/√n. Daraus folgt, dass SE = 0,85", '[["SE",0.85]]'], ["t = (x̄ − μ)/SE bei α = 0,05", '[["α",0.05]]'], ["x̄ = 24,6, somit SE = 0,85", '[["x̄",24.6],["SE",0.85]]'],
];
check("arrow-, sentence- and joining-word-led statements are labelled by their symbol („Somit SE“, „Damit gilt s²“, „also SE“, „hier SE“, „ei α“ …)",
  misread(LABELS).length === 0, misread(LABELS));
check("…a substitution without a name of its own continues the formula's label: „SE = s/√n ⇒ 1,66/√20 = 0,37“ → SE (it read „1,66/√20“)",
  read("SE = s/√n ⇒ 1,66/√20 = 0,37") === '[["SE",0.37]]');
const NAMED: [string, string][] = [
  ["t = (x̄ − μ)/(s/√n) ⇒ s/√n = 3,82/√20 = 0,85", '[["s/√n",0.85]]'], ["χ² = Σ(B − E)²/E ⇒ χ²/df = 12,4/4 = 3,1", '[["χ²/df",3.1]]'], ["β = 1 − Φ(z) ⇒ 1 − β = 0,80", '[["1 − β",0.8]]'],
  ["R² = 1 − QS_R/QS_T ⇒ 1 − R² = 0,63", '[["1 − R²",0.63]]'], ["t = (x̄ − 22)/SE ⇒ x̄ − 22 = 2,6", '[["x̄ − 22",2.6]]'], ["d = (x̄1 − x̄2)/s → x̄1 − x̄2 = 3,4", '[["x̄1 − x̄2",3.4]]'],
  ["SE = s/√n ⇒ t_krit · SE = 2,09 · 0,85 = 1,78", '[["t_krit · SE",1.78]]'], ["SE = s/√n → 1,96 · SE = 1,67", '[["1,96 · SE",1.67]]'], ["s² = QS/(n − 1) ⇒ √s² = √14,59 = 3,82", '[["√s²",3.82]]'],
  ["SE = s/√n ⇒ 2 · SE = 1,7", '[["2 · SE",1.7]]'], ["t = (x̄1 − x̄2)/SE mit x̄1 = 24,6 und x̄2 = 22,0", '[["x̄1",24.6],["x̄2",22]]'], ["z = (x − μ)/σ → p̂1 = 0,45", '[["p̂1",0.45]]'],
  ["df = n1 + n2 − 2 mit n1 + n2 = 40", '[["n1 + n2",40]]'], ["t = (x̄ − μ)/(s/√n). Zunächst s/√n = 3,82/√20 = 0,85", '[["s/√n",0.85]]'], ["SE = σ/√n ⇒ 3,8/√20 = 0,85", '[["SE",0.85]]'],
];
check("…a statement after a stop that names a quantity keeps its own label — only a nameless one continues the formula's (final review COR-03: they read SE, χ², β, R², t, d, z, df)",
  misread(NAMED).length === 0, misread(NAMED));
const CAPS: [string, string][] = [["OR für Raucher = 2,5", '[["OR für Raucher",2.5]]'], ["OR (Rauchen) = 2,5", '[["OR (Rauchen)",2.5]]'], ["ES nach Cohen = 0,8", '[["ES nach Cohen",0.8]]'],
  ["ES (d) = 0,8", '[["ES (d)",0.8]]'], ["Es gilt SE = 0,85", '[["SE",0.85]]']];
check("…a word in capitals is never a lead word: „OR für Raucher“, „ES nach Cohen“ stay whole, „Es gilt SE“ → SE (final review COR-04: „Raucher“, „nach Cohen“)", misread(CAPS).length === 0, misread(CAPS));
const L2 = ["Differenz: 24,6 − 22 = 2,6", "t = (x̄ − μ)/(s/√n) ⇒ s/√n = 3,82/√20 = 0,85", "Prüfgröße: t(19) = 2,6 / 0,85 = 3,06"];
const sn = sub(S1, L2, { steps: [step("Differenz", "Differenz = 2,6", L2[0]), step("Standardfehler", L2[1], L2[1]), step("Prüfgröße", "t(19) = 2,6 / 0,85 = 3,06", L2[2])], final: Q("t(19) = 2,6 / 0,85 = 3,06", L2[2]) });
check("end to end: step 2 „t = (x̄ − μ)/(s/√n) ⇒ s/√n = 3,82/√20 = 0,85“ keys s/√n = 0,85 — faded:2 asks s/√n and t, never two fields labelled t",
  sn.ok && js(sn.layout.steps.map((x) => labelled(x.result))) === '[["Differenz = 2.6"],["s/√n = 0.85"],["t = 3.06"]]' && js(stagesOf(sn.layout)) === '["worked","faded:1","faded:2","full"]',
  sn.ok ? sn.layout.steps.map((x) => labelled(x.result)) : sn);
const GRENZE = "obere Grenze = Q3 + 1,5 · IQR. Somit obere Grenze = 7 + 6 = 13";
check("counter-cases: a label's last word stays („ES = 0,5“, „also = 2“), a multi-word label stays whole („… Somit obere Grenze = 7 + 6 = 13“ → obere Grenze)",
  read("ES = 0,5") === '[["ES",0.5]]' && read("also = 2") === '[["also",2]]' && read(GRENZE) === '[["obere Grenze",13]]', [read("ES = 0,5"), read("also = 2"), read(GRENZE)]);
const restated = tTest("t(19) = 2,6 / 0,85 = 3,06", ["Differenz: 24,6 − 22 = 2,6", "SE = 3,82 / √20 = 0,85", "SE = s/√n → also SE = 0,85", "t(19) = 2,6 / 0,85 = 3,06"]);
check("end to end: a step „SE = s/√n → also SE = 0,85“ after „SE = 0,85“ is dropped as a restatement — faded:2 kept (it was a new step „also SE“ and faded:2 went)",
  typeof restated !== "string" && js(restated.steps) === '[["Differenz = 2.6"],["SE = 0.85"],["t = 3.06"]]' && js(restated.stages) === '["worked","faded:1","faded:2","full"]'
  && restated.warnings.some((w) => w.includes("restates")), restated);

// §4 glued brackets
console.log("§4 a bracket glued to a number is a product only when it computes (RECHK-01)");
const GLUED = ["SE = 1,21(ca.) t = 2,15", "SE = 1,21(s.o.) t = 2,15", "SE = 1,21(a) t = 2,15", "SE = 1,21(KI) t = 2,15", "SE = 1,21(df) t = 2,15",
  "SE = 0,85(!) t = 3,06", "x̄ = 24,6(SD) s = 3,82", "SE = 1,21(> 1) t = 2,15"];
check("„(ca.)“, „(s.o.)“, „(a)“, „(KI)“, „(df)“, „(!)“, „(SD)“, „(> 1)“ glued to a value: refused (they lent SE the next statement's value)",
  GLUED.every((s) => read(s) === "null"), GLUED.map((s) => [s, read(s)]));
check("…and the anchor check never lets one through: „SE = 1,21(ca.) t = 2,15“ keys nothing", numberKeysOf(Q("SE = 1,21(ca.) t = 2,15", "SE = 1,21(ca.) t = 2,15"), "s1", "german") === null);
check("counter-case: a bracket that computes stays a product („p = 2(1 − 0,975) = 0,05“, „2(n − 1)“, „p = 2 · (1 − pnorm(2,1)) = 0,036“)",
  read("p = 2(1 − 0,975) = 0,05") === '[["p",0.05]]' && read("df = 2(n − 1) = 38") === '[["df",38]]' && read("p = 2 · (1 − pnorm(2,1)) = 0,036") === '[["p",0.036]]');
check("…digits alone or signs alone compute (FINAL-08): „Q = 2(19) → Q = 38“, „df = 2(n − m) → df = 38“ read as products",
  read("Q = 2(19) → Q = 38") === '[["Q",38]]' && read("df = 2(n − m) → df = 38") === '[["df",38]]', [read("Q = 2(19) → Q = 38"), read("df = 2(n − m) → df = 38")]);

// §5 negative integer keys
console.log("§5 a negative integer key with English thousands (RECHK-04)");
const key = (value: number): NumberKey => ({ id: "f.1", label: "n", value, decimals: 0, unit: null, tolerance: "exact", anchor: "", page: 1 });
const field = (answer: string, value: number) => gradeNumber(fieldNumberText(answer, key(value)), key(value)).ok;
check("„-1,645“ and „– 1,645“ are right for −1645 (the sign joins the thousands reading)", field("-1,645", -1645) && field("– 1,645", -1645) && field("−1,645", -1645));
check("…counter-cases: the sign counts — „-1,645“ is wrong for +1645, „1,645“ for −1645; for −2 it is the German −1,645, right as „4,998“ for 5",
  !field("-1,645", 1645) && !field("1,645", -1645) && field("-1,645", -2) && !field("-1,645", -3));

// §6 marker counts
console.log("§6 every role's marker count in linear time, both sides (RC-03, RECHK-02)");
let seed = 20261016;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const ALPHA = ["=", "==", "===", "======", " ", "\n", "\t", "UNIT_START", "unit_start", "UNIT_END", "x", "UNIT", "_START", " "];
const miscount: string[] = [];
for (let c = 0; c < 20_000; c++) {
  const s = Array.from({ length: 1 + rnd(14) }, () => ALPHA[rnd(ALPHA.length)]).join("");
  if (countMarkers(s, "UNIT_START", true) !== (s.match(/={3,}\s*UNIT_START\s*={3,}/gi)?.length ?? 0)) miscount.push(s);
}
check("countMarkers(…, true): 20,000 seeded texts of markers, runs of „=“, whitespace and case — the same count as `={3,}\\s*X\\s*={3,}` (gi)", miscount.length === 0, miscount.slice(0, 3));
const timed = <T,>(fn: () => T) => { const t0 = performance.now(); const value = fn(); return { value, ms: performance.now() - t0 }; };
const flood = (name: string) => `===${name}_START${"=".repeat(20_000)}`;
const roles = [timed(() => parseReaderReply(flood("MAP"))), timed(() => parseBuilderReply(flood("FACT"), { mode: "units", unitIds: [] })),
  timed(() => parseVerifierReply(flood("VERDICT"), { claims: [] })), timed(() => parseLinkerReply(flood("EDGE"))),
  timed(() => parseTranscriberReply(flood("TRANSCRIPT"), { pages: [1] })), timed(() => parseVerifierReply("=".repeat(20_000), { claims: [] }))];
check("an open marker and 20,000 „=“ through the reader, builder, verifier, linker and transcriber (and 20,000 „=“ alone): each < 1.5 s (6–23 s before), truncated",
  roles.every((r) => r.ms < 1_500 && r.value.truncated), roles.map((r) => Math.round(r.ms)));
const closed = parseLinkerReply("===EDGE_START===\nKEY: E1\n===EDGE_END===\n===SUMMARY_START===\nEDGES: 1\n===SUMMARY_END===");
const cut = parseLinkerReply("===EDGE_START===\nKEY: E1\n===EDGE_END===\n===EDGE_START===\nKEY: E2\n===SUMMARY_START===\nEDGES: 2\n===SUMMARY_END===");
const bare = parseLinkerReply("===SUMMARY_START===\nEDGES: 1\n===SUMMARY_END===\n===EDGE_START===\nKEY: E1\n===EDGE_END");
check("counter-case: a closed reply is not truncated; an EDGE opened twice and closed once is, and so is one whose END lacks its closing „===“ (as the pattern read it)",
  !closed.truncated && [cut, bare].every((r) => r.truncated && r.warnings.some((w) => w.includes("unclosed block: EDGE"))), [closed.warnings, cut.warnings, bare.warnings]);
const PAGE1 = "===TRANSCRIPT_START===\nPAGE: 1\nTEXT: Mittelwert und Streuung\n===TRANSCRIPT_END";
const tClosed = parseTranscriberReply(`${PAGE1}===\n===SUMMARY_START===\nPAGES: 1\n===SUMMARY_END===`, { pages: [1] });
const tBare = parseTranscriberReply(`===SUMMARY_START===\nPAGES: 1\n===SUMMARY_END===\n${PAGE1}`, { pages: [1] });
check("…the transcriber's twin (FINAL-07): its last TRANSCRIPT_END without its closing „===“ is truncated with „unclosed block: TRANSCRIPT“, the closed reply is not",
  !tClosed.truncated && tBare.truncated && tBare.warnings.some((w) => w.includes("unclosed block: TRANSCRIPT")), [tClosed.warnings, tBare.warnings]);
const reads = [timed(() => printedNumbers(`t = 3,06${"*".repeat(40)} n > t_krit = 2,09`)), timed(() => printedNumbers(`t = 3,06${"*".repeat(5_000)}${"∗".repeat(5_000)} x > t_krit = 2,09`)),
  timed(() => printedNumbers(`Daten (${"1,".repeat(5_000)}1 Punkte) = 2`)), timed(() => printedNumbers(`t(${"1,".repeat(40)}1 x) = 2`))];
check("a star run (40, then 5,000 „*“ and 5,000 „∗“) before a word and a stop, a df bracket of 5,000 comma-joined digits (and 40 unclosed by a digit): each read < 200 ms (final review SEC-01: 24 stars ≈ 1.5–5.7 s, doubling per star; SEC-02: 40 items ≈ 31 s)",
  reads.every((r) => r.ms < 200), reads.map((r) => Math.round(r.ms)));

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptprocedure (tests/test-concept-procedure-17.ts): all checks passed");
