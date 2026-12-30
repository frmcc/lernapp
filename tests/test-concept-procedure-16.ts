// @suite conceptprocedure
// P14 visual-check review (2026-10-14) of the round-2 diff, pure (no database): an equation editor's chains and the statement after a
// stop (COR-01, COR-02, RT-02); signs, bullets and the leak side's both signs (COR-03, DS-VIS-R2-04, RT-03, SEC-VR2-04); a coarser
// print the grader accepts states its key (SEC-VR2-02, -03); groups by every shown text, as the brute force and in linear time
// (RT-04, SEC-VR2-01); an integer key's „d,ddd“ (DS-VIS-R2-01, COR-04, RT-06); page-mark and marker floods (SEC-VR2-05, -06).
// Statistics only. The database side: -13 §4 (RT-01), §5 (RT-05); the sitting: -15.
// SECTIONS (grep "^// §"):
//   §1 chains · §2 a statement after a stop · §3 signs and bullets · §4 coarser prints · §5 groups · §6 integer keys · §7 floods
import { countMarkers } from "../src/lib/concepts/concept-blocks";
import type { NumberKey, ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import { gradeNumber } from "../src/lib/concepts/concept-keyed-grade";
import {
  checkProcedureTask, procedureGroups, procedureStages, shownTextsOf, type ProcedureCheckContext, type ProcedureLayout,
} from "../src/lib/concepts/concept-procedure";
import { fieldNumberText, joinSpacedSigns, namedNumbers, namesKeyValue, statesKey } from "../src/lib/concepts/concept-procedure-keys";
import { numberKeysOf, printedNumbers } from "../src/lib/concepts/concept-procedure-numbers";
import { parseDeepReply, parseMicroReply } from "../src/lib/grading/team-grade-parse";
import { parseDepthReply } from "../src/lib/quiz/team-depth-io";
import { parseHoldoutReply } from "../src/lib/quiz/team-exam-parse";
import { parseClosedReply } from "../src/lib/quiz/team-items-parse";
import { PROCEDURE_FIELD_MAX, PROCEDURE_REPLY_MAX, parseProcedureReply } from "../src/lib/quiz/team-procedure-parse";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const key = (id: string, label: string, value: number, decimals: number, anchor = ""): NumberKey =>
  ({ id, label, value, decimals, unit: null, tolerance: decimals >= 1 ? "last_digit" : "exact", anchor, page: 1 });
const pg = (text: string) => [{ sourceId: "x", page: 1, text, tableText: "", figureHeavy: false, textless: false }];
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
/** printedNumbers as [label, value] pairs; "null" when refused. */
const read = (s: string) => { const p = printedNumbers(s); return p === null ? "null" : js(p.map((x) => [x.label, x.value])); };
/** A sub-task on its sheet and Musterlösung (one page each), checked as the reducer checks it. */
const sub = (sheet: string, solution: string[], t: Partial<ProcedureTaskReply>) => {
  const ctx: ProcedureCheckContext = { sheet: pg(sheet), solution: pg(solution.join("\n")), whenFact: null, procedureName: "der t-Test", language: "german" };
  const statement = t.statement ?? sheet;
  return checkProcedureTask({ key: "T1", label: "Aufgabe 1", procedure: "P1", variant: null, statement, statementAnchor: statement.split("\n").pop()?.slice(3) ?? "", statementPage: 1,
    table: null, steps: [], final: null, interpretation: null, selfExplain: null, ...t }, ctx);
};
const stagesOf = (l: ProcedureLayout) => procedureStages(l).map((x) => (x.blank ? `${x.stage}:${x.blank}` : x.stage));
const timed = <T,>(fn: () => T) => { const t0 = performance.now(); const value = fn(); return { value, ms: performance.now() - t0 }; };

// §1 chains
console.log("§1 an equation editor's chains (COR-01) and the chain's stops (RT-02)");
const CHAINS: [string, string][] = [
  ["SE = 1,66 ⋅ 0,5 = 0,83", '[["SE",0.83]]'], ["KI-Breite = 1,96 ∙ 0,85 = 1,67", '[["KI-Breite",1.67]]'], ["SE = 1,66 ∗ 0,5 = 0,83", '[["SE",0.83]]'],
  ["n = 2 ⋅ 10 = 20", '[["n",20]]'], ["SE = 1,66 ∕ 2 = 0,83", '[["SE",0.83]]'], ["p = 2(1 − 0,975) = 0,05", '[["p",0.05]]'], ["|t| = |−2,6 / 0,85| = 3,06", '[["|t|",3.06]]'],
  ["obere Grenze = Q3 + 1,5 · IQR = 7 + 1,5 · 4 = 13", '[["obere Grenze",13]]'], ["Power = 1 − beta = 1 − 0,2 = 0,8", '[["Power",0.8]]'],
  ["p = 2 · (1 − pnorm(2,1)) = 0,036", '[["p",0.036]]'],
];
const wrongChains = CHAINS.filter(([s, want]) => read(s) !== want);
check("⋅ ∙ ∗ ∕, a product „2(…)“, absolute bars, IQR, beta and pnorm(…) read as computation: the value after the last „=“ (they were refused)",
  wrongChains.length === 0, wrongChains.map(([s]) => [s, read(s)]));
const REMARKS = ["SE = 1,21 (gerundet) t = 2,15", "SE = 1,21 (≈ 1,2) t = 2,15", "SE = 1,21 | t = 2,15", "SE = 1,21(gerundet) t = 2,15", "SE = 2(≈ 1,2) t = 2,15", "SE = 1,21 (s. o.) t = 2,15"];
check("counter-case: a remark or a bar between two statements stays refused (never the next statement's value under SE)",
  REMARKS.every((s) => read(s) === "null"), REMARKS.map((s) => [s, read(s)]));
const STOPS: [string, string][] = [
  ["SE = 3,82 : Wurzel(20) = 0,85", '[["SE",0.85]]'], ["SE = 3,82 : Wurzel aus 20 = 0,85", '[["SE",0.85]]'], ["SE = 1,21. Prüfgröße: t = 2,15", '[["SE",1.21]]'],
  ["SE = 1,21, gerundet ergibt das t = 2,15", '[["SE",1.21]]'], ["SE = 1,21 ⟶ t = 2,15", '[["SE",1.21]]'], ["SE = 1,21 ➔ t = 2,15", '[["SE",1.21]]'],
  ["p = 34,5 % · 200 = 69", '[["p",69]]'], ["SE = ca. 1,21 → t = 2,15", '[["SE",1.21]]'], ["SE = 1,21 -> t = 2,15", '[["SE",1.21]]'],
];
const wrongStops = STOPS.filter(([s, want]) => read(s) !== want);
check("a spaced „ : “ divides, a label's „:“ and a clause's „,“ end the chain, arrows past U+21FF (⟶, ➔) stop it, „%“ continues it", wrongStops.length === 0,
  wrongStops.map(([s]) => [s, read(s)]));
const A1 = ["Differenz: 24,6 − 22 = 2,6", "SE = 3,82 / √20 = 0,85"];
const S1 = "20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).\na) Prüfen Sie gegen den Normwert 22: t?";
const finalOf = (fin: string) => {
  const r = sub(S1, [...A1, fin], { steps: [step("Differenz", "Differenz = 2,6", A1[0]), step("Standardfehler", "SE = 0,85", A1[1])], final: Q(fin, fin) });
  return r.ok ? js(r.layout.final.map((k) => [k.label, k.value])) : r.reason;
};
check("end to end: a FINAL „t = 2,6 ⋅ 1,18 = 3,06“, „|t| = |−2,6 / 0,85| = 3,06“, „p = 2(1 − 0,9965) = 0,007“ keys its value (each task was skipped as „number“)",
  finalOf("t = 2,6 ⋅ 1,18 = 3,06") === '[["t",3.06]]' && finalOf("|t| = |−2,6 / 0,85| = 3,06") === '[["|t|",3.06]]' && finalOf("p = 2(1 − 0,9965) = 0,007") === '[["p",0.007]]',
  [finalOf("t = 2,6 ⋅ 1,18 = 3,06"), finalOf("|t| = |−2,6 / 0,85| = 3,06"), finalOf("p = 2(1 − 0,9965) = 0,007")]);
check("…an anchor's operand before ⋅ is never an assigned value: a RESULT printing it alone fails its anchor",
  numberKeysOf(Q("t = 2,6", "t = 2,6 ⋅ 1,18 = 3,06"), "s1", "german") === null && js(numberKeysOf(Q("t = 3,06", "t = 2,6 ⋅ 1,18 = 3,06"), "s1", "german")?.map((k) => k.value)) === "[3.06]");

// §2 a statement after a stop
console.log("§2 a stop with no value before it opens a statement of its own (COR-02)");
const FORMULAS: [string, string][] = [
  ["SE = s/√n ⇒ SE = 1,66/√20 = 0,37", '[["SE",0.37]]'], ["SE = s/√n → SE = 1,66/√20 = 0,37", '[["SE",0.37]]'], ["SE = s/√n. Einsetzen: SE = 1,66/√20 = 0,37", '[["SE",0.37]]'],
  ["z = (x − μ)/σ → z = (130 − 100)/15 = 2", '[["z",2]]'], ["s² = Σ(x − x̄)²/(n − 1). Hier: s² = 90/9 = 10", '[["s²",10]]'], ["SE = 1,66/√n ⇒ SE = 1,66/√20 = 0,37", '[["SE",0.37]]'],
];
const wrongFormulas = FORMULAS.filter(([s, want]) => read(s) !== want);
check("a formula, then its substitution: the substitution's value (none was read, or the formula's first digit: s² = 1, SE = 1,66)",
  wrongFormulas.length === 0, wrongFormulas.map(([s]) => [s, read(s)]));
check("counter-case: a value before the stop stays the value („SE = 1,21 → t = 2,15“, „SE = 3,82 / √20 = 0,85 → t = …“, „t = 2,35 > t_krit = 2,05“, „r = .41 mit p = .002“)",
  read("SE = 1,21 → t = 2,15") === '[["SE",1.21]]' && read("SE = 3,82 / √20 = 0,85 → t = 2,6 / 0,85 = 3,06") === '[["SE",0.85]]'
  && read("t = 2,35 > t_krit = 2,05") === '[["t",2.35]]' && read("r = .41 mit p = .002") === '[["r",0.41]]');

// §3 signs and bullets
console.log("§3 a sign apart from its number, a list's bullet, both signs on the leak side (COR-03, DS-VIS-R2-04, RT-03, SEC-VR2-04)");
check("one value per context: „d ≈ – 0,41“ (a key and its anchor), „r = [– 0,2]“, „24,6; – 0,3“ keep their sign (an interval's pair is refused since the last review, -18); an anchor „Differenz: – 2,4“ assigns −2,4",
  read("d ≈ – 0,41") === '[["d",-0.41]]' && js(numberKeysOf(Q("d ≈ – 0,41", "d ≈ – 0,41"), "f", "german")?.map((k) => k.value)) === "[-0.41]"
  && read("r = [– 0,2]") === '[["r",-0.2]]' && read("24,6; – 0,3") === '[[null,24.6],[null,-0.3]]'
  && js(numberKeysOf(Q("Differenz = – 2,4", "Differenz: – 2,4"), "s1", "german")?.map((k) => k.value)) === "[-2.4]");
check("…counter-cases: a dash after a digit is never joined; a range or a subtraction never turns negative",
  joinSpacedSigns("21,3 – 23,7") === "21,3 – 23,7" && read("Differenz = 24,6 – 22 = 2,6") === '[["Differenz",2.6]]' && read("KI: 22,8 – 26,4") === "[]");
const SE = key("s1.1", "SE", 0.85, 2);
const BULLETED = ["Gegeben:\n– 0,85 (Standardfehler)", "– 0,85 ist SE", "Gegeben:\n- 0,85", "Rechnen Sie mit folgendem Standardfehler:\n– 0,85"];
check("a bullet before a bare number never turns it negative: each text names SE = 0,85 (window and exact; they read −0,85)",
  BULLETED.every((t) => namesKeyValue(t, [SE]) && namesKeyValue(t, [SE], true)) && namesKeyValue("Daten:\n– 22,4\n– 24,7", [key("x", "x̄", 22.4, 1)], true));
check("…a bulleted bare RESULT keys nothing (it keyed −3,06, −34,5 %); the join never crosses a line",
  js(numberKeysOf(Q("- 3,06", "Ergebnis:\n- 3,06"), "s1", "german")) === "[]" && js(numberKeysOf(Q("- 34,5 %", "Anteil:\n- 34,5 %"), "s1", "german")) === "[]"
  && joinSpacedSigns("Ergebnis:\n- 3,06") === "Ergebnis:\n- 3,06" && joinSpacedSigns("d = – 0,41") === "d = -0,41");
const D41 = key("f.1", "d", -0.41, 2);
check("the leak side reads a spaced dash in any place with both signs: a table cell „A | – 0,41“, prose „beträgt – 0,41“, a line „– 0,41“ name d = −0,41",
  ["A | – 0,41", "Die Effektstärke beträgt – 0,41.", "Effekt\n– 0,41"].every((t) => namesKeyValue(t, [D41], true))
  && js(namedNumbers("A | – 0,41").map((n) => n.value).sort()) === "[-0.41,0.41]");
check("…counter-case: „0,41“ without a dash never names −0,41, and a text names each number once", !namesKeyValue("Effekt 0,41", [D41]) && namedNumbers("x̄ = 0,41; 0,41").length === 1);
const S3 = "Gruppe A: Mittelwert 21,3. Gruppe B: Mittelwert 23,7. Gepoolte Streuung 5,85.\nb) Zeigen Sie, dass Cohens d etwa – 0,41 beträgt.";
const A3 = ["Differenz: 21,3 – 23,7 = – 2,4", "d = – 2,4 / 5,85 = – 0,41"];
const cohen = (statement: string, table: string[][] | null = null) => {
  const r = sub(`${S3.split("\n")[0]}\n${statement}${table ? `\n${table.flat().join(" ")}` : ""}`, A3, { statement, table,
    steps: [step("Differenz", "Differenz = – 2,4", A3[0]), step("Effektstärke", "d = – 0,41", A3[1])], final: Q("d = – 0,41", A3[1]) });
  return r.ok ? stagesOf(r.layout) : r.reason;
};
check("end to end: „Zeigen Sie, dass Cohens d etwa – 0,41 beträgt“ builds the worked item only (faded and full showed their answer); a table cell „– 0,41“ too",
  js(cohen("b) Zeigen Sie, dass Cohens d etwa – 0,41 beträgt.")) === '["worked"]' && js(cohen("b) Berechnen Sie Cohens d.", [["d", "– 0,41"]])) === '["worked"]',
  [cohen("b) Zeigen Sie, dass Cohens d etwa – 0,41 beträgt."), cohen("b) Berechnen Sie Cohens d.", [["d", "– 0,41"]])]);
check("…counter-case: a statement without it keeps worked, faded:1 and full", js(cohen("b) Berechnen Sie Cohens d.")) === '["worked","faded:1","full"]', cohen("b) Berechnen Sie Cohens d."));

// §4 coarser prints
console.log("§4 a coarser print the grader accepts states its key (SEC-VR2-02, -03)");
const S4 = "20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).\na) Zeigen Sie, dass t ≈ 3,06 ist (Normwert 22).";
const A4 = ["Differenz: 24,6 – 22 = 2,6", "SE = 3,82 / √20 = 0,854", "t(19) = 2,6 / 0,854 = 3,061"];
const tTest = (statement: string) => {
  const r = sub(`${S4.split("\n")[0]}\n${statement}`, A4, { statement, steps: [step("Differenz", "Differenz = 2,6", A4[0]), step("Standardfehler", "SE = 0,854", A4[1]),
    step("Prüfgröße", "t(19) = 3,061", A4[2])], final: Q("t(19) = 3,061", A4[2]) });
  return r.ok ? { stages: stagesOf(r.layout), graded: gradeNumber(fieldNumberText("3,06", r.layout.final[0]), r.layout.final[0]).ok } : r.reason;
};
check("„Zeigen Sie, dass t ≈ 3,06“ with the key 3,061 (which takes „3,06“ as right): the worked item only (it built faded and full)",
  js(tTest("a) Zeigen Sie, dass t ≈ 3,06 ist (Normwert 22).")) === js({ stages: ["worked"], graded: true }), tTest("a) Zeigen Sie, dass t ≈ 3,06 ist (Normwert 22)."));
check("…counter-case: „Prüfen Sie gegen den Normwert 22.“ keeps every stage", js(tTest("a) Prüfen Sie gegen den Normwert 22.")) === js({ stages: ["worked", "faded:1", "faded:2", "full"], graded: true }));
const pad = key("f.1", "x̄", 24.6, 2), t3 = key("f.1", "t", 3.061, 3), se3 = key("s1.1", "SE", 0.851, 3);
check("statesKey exact: „24,6“ states the padded 24,60, „3,06“ states 3,061 and „0,85“ 0,851/0,850/0,849 — each graded right",
  statesKey({ value: 24.6, decimals: 1 }, pad, true) && statesKey({ value: 3.06, decimals: 2 }, t3, true)
  && [0.851, 0.85, 0.849].every((v) => statesKey({ value: 0.85, decimals: 2 }, { ...se3, value: v }, true) && gradeNumber("0,85", { ...se3, value: v }).ok));
check("…counter-cases: never a coarser one the grader refuses („0,85“ for 0,854, „2,4“ for 2,354), never a whole one („2“ for 2,00), one unit off at the key's precision („0,86“)",
  !statesKey({ value: 0.85, decimals: 2 }, { ...se3, value: 0.854 }, true) && !statesKey({ value: 2.4, decimals: 1 }, key("a", "t", 2.354, 3), true)
  && !statesKey({ value: 2, decimals: 0 }, key("a", "d", 2, 2), true) && !statesKey({ value: 0.86, decimals: 2 }, SE, true));
const one = (g: Map<string, string>) => new Set(g.values()).size === 1;
check("groups: B's „Rechnen Sie mit SE = 0,85 weiter“ links A asking SE = 0,851 (both held, rested and pooled as one); „0,854“ in A does not",
  one(procedureGroups([{ task: "3a", keys: [se3] }, { task: "3b", keys: [key("s2.1", "t", 3.06, 2)], shown: ["Rechnen Sie mit SE = 0,85 weiter."] }]))
  && !one(procedureGroups([{ task: "3a", keys: [{ ...se3, value: 0.854 }] }, { task: "3b", keys: [key("s2.1", "t", 3.06, 2)], shown: ["Rechnen Sie mit SE = 0,85 weiter."] }])));

// §5 groups
console.log("§5 groups by every text an item shows, as the brute force, in linear time (RT-04, SEC-VR2-01)");
const L = (o: Partial<ProcedureLayout>): ProcedureLayout => ({ label: "Aufgabe 3b", statement: "b) Prüfen Sie gegen den Normwert 22.", table: null, steps: [],
  final: [key("f.1", "t", 3.06, 2, "t = 3,06")], interpretation: null, selfExplain: null, selfExplainPrompt: null, variant: null, ...o });
const el = (text: string) => ({ id: "E1", text, factIds: [], core: true, kind: "reasoning" as const });
const SOURCES: [string, ProcedureLayout][] = [["a table cell „SE | 0,85“", L({ table: [["SE", "0,85"]] })],
  ["a step text whose anchor prints nothing of A", L({ steps: [{ id: "s1", text: "Prüfgröße mit SE = 0,85", result: [key("s1.1", "t", 3.06, 2, "t = 3,06")] }] })],
  ["the interpretation", L({ interpretation: el("Bei SE = 0,85 ist t = 3,06 signifikant.") })], ["the self-explanation", L({ selfExplain: el("Weil SE = 0,85 aus a) übernommen wird.") })],
  ["the variant", L({ variant: "einseitig mit SE = 0,85" })]];
const linked = SOURCES.filter(([, l]) => !one(procedureGroups([{ task: "3a", keys: [SE] }, { task: "3b", keys: l.final, shown: shownTextsOf(l) }])));
check("each source alone links B to A asking SE = 0,85: the table, a step text, the interpretation, the self-explanation, the variant", linked.length === 0, linked.map(([n]) => n));
check("…counter-case: B showing none of them stays apart", !one(procedureGroups([{ task: "3a", keys: [SE] }, { task: "3b", keys: L({}).final, shown: shownTextsOf(L({})) }])));
/** The groups before the index (684c227 + r2): every print of B against every asked key of A through `statesKey` exact. */
function bruteGroups(subTasks: { task: string; keys: NumberKey[]; shown: string[] }[]): string[] {
  const root = new Map(subTasks.map((x) => [x.task, x.task]));
  const find = (x: string): string => { let r = x; while (root.get(r) !== r) r = root.get(r) as string; return r; };
  const all = subTasks.map((x) => ({ task: x.task, asked: x.keys.filter((k) => k.decimals >= 1), prints: [...x.keys, ...x.shown.flatMap((t) => namedNumbers(t))] }));
  const shows = (b: (typeof all)[number], a: (typeof all)[number]) => b.prints.some((n) => a.asked.some((k) => statesKey(n, k, true)));
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
    const [x, y] = [find(a.task), find(b.task)];
    if (x !== y && (shows(b, a) || shows(a, b))) root.set(x < y ? y : x, x < y ? x : y);
  }
  return subTasks.map((x) => find(x.task));
}
let seed = 20261014;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const num = () => { const d = rnd(4), v = (rnd(2) ? -1 : 1) * (rnd(300) / 10 ** d + (d ? 0 : rnd(3))); return { v, d, s: v.toFixed(d).replace(".", ",") }; };
const differ: unknown[] = [];
for (let c = 0; c < 1_500; c++) {
  const subs = Array.from({ length: 2 + rnd(4) }, (_, t) => ({ task: `T${t}`, keys: Array.from({ length: 1 + rnd(3) }, (_, j) => { const n = num(); return { ...key(`k${j}`, "x", n.v, n.d), tolerance: rnd(2) ? "last_digit" as const : "exact" as const }; }),
    shown: Array.from({ length: rnd(3) }, () => Array.from({ length: 1 + rnd(4) }, () => num().s).join(" | ")) }));
  const got = [...procedureGroups(subs).values()], want = bruteGroups(subs);
  if (js(got) !== js(want)) differ.push({ subs, got, want });
}
check("1,500 seeded sheets (values with 0–3 decimals, signs, both tolerances): the same groups as the brute force over every print × key", differ.length === 0, differ.slice(0, 1));
const cells = Array.from({ length: 1_000 }, (_, i) => `${20 + (i % 13)},${i % 10}`).join(" | ").slice(0, 6_000);
const big = Array.from({ length: 20 }, (_, t) => ({ task: `T${String(t).padStart(2, "0")}`, keys: Array.from({ length: 40 }, (_, j) => key(`s.${j}`, "x", 1000 + t * 100 + j + 0.123, 3, "SE = 3,82 / √20 = 0,854")),
  shown: [cells, `Aufgabe ${t}`, ...Array.from({ length: 40 }, () => "SE = 3,82 / √20 = 0,854")] }));
const cost = timed(() => procedureGroups(big));
check("20 sub-tasks × 40 keys sharing a 6,000-character table: < 200 ms (7.6 s with 26 keys before), each sub-task its own group",
  cost.ms < 200 && new Set(cost.value.values()).size === 20, Math.round(cost.ms));

// §6 integer keys
console.log("§6 an integer key's „d,ddd“: the thousands only where they fit and the German decimal does not (DS-VIS-R2-01, COR-04, RT-06)");
const field = (answer: string, k: NumberKey) => gradeNumber(fieldNumberText(answer, k), k).ok;
const GERMAN: [string, number][] = [["5,000", 5], ["4,998", 5], ["12,000", 12], ["–2,000", -2], ["1,234", 1], ["34,375", 34], ["34,375 %", 34], ["52,333", 52], ["7,125", 7], ["24,998", 25], ["25,000", 25]];
const refused = GERMAN.filter(([a, v]) => !field(a, key("f.1", "n", v, 0)));
check("a German answer with three decimals to a whole key is right — as with two or four („numberFits“ rounds; they read 5000, 34375 …)", refused.length === 0, refused);
check("…English thousands to a large key stay right: „1,645“ for n = 1645, „12,340“, „2,500“, „1,234,567“; „1,64“ wrong",
  field("1,645", key("f.1", "n", 1645, 0)) && field("12,340", key("f.1", "n", 12340, 0)) && field("2,500", key("f.1", "N", 2500, 0)) && field("1,234,567", key("f.1", "N", 1234567, 0))
  && !field("1,64", key("f.1", "n", 1645, 0)));
check("…counter-cases: a wrong German decimal stays wrong („5,999“ for 5, „34,6“ for 34), and without a key's value no thousands reading",
  !field("5,999", key("f.1", "z", 5, 0)) && !field("34,6", key("f.1", "q", 34, 0)) && fieldNumberText("1,645", 0) === "1,645" && fieldNumberText("1,645", key("f.1", "n", 1645, 0)) === "1645");

// §7 floods
console.log("§7 page-mark and marker floods (SEC-VR2-05, -06)");
const fill = (unit: string, n: number) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
const W = PROCEDURE_FIELD_MAX - 40;
const markBlock = (flood: string) => {
  let s = "===TASK_START===\nTASK: T1\nLABEL: a\nSTATEMENT: x\nSTATEMENT_ANCHOR: „x“ [P1]\n";
  for (let i = 1; i <= 12; i++) s += `STEP_${i}: a | RESULT: t = 1 ${fill(flood, W / 2)} | ANCHOR: „t = 1“ ${fill(flood, W / 2)}\n`;
  return `${s}FINAL: t = 1 | ANCHOR: ${fill(flood, W)}\nINTERPRETATION: ${fill(flood, W)}\nSELF_EXPLAIN: Warum? | ANCHOR: ${fill(flood, W)}\n===TASK_END===\n`;
};
const marks = ["(P1 ", "[Q1 ", "(S. 1 ", "[P1,"].map((f) => timed(() => parseProcedureReply(fill(markBlock(f), PROCEDURE_REPLY_MAX))).ms);
check("a reply of 400,000 characters whose fields are page-mark floods („(P1 “, „[Q1 “, „(S. 1 “, „[P1,“): each < 1.5 s (≈ 5 s before)", marks.every((ms) => ms < 1_500), marks.map(Math.round));
const marked = parseProcedureReply(["===TASK_START===", "TASK: T1", "LABEL: Aufgabe 1", "PROCEDURE: P1", "STATEMENT: a) Berechnen Sie t.", "STATEMENT_ANCHOR: „Berechnen Sie t.“ [P1]",
  `STEP_1: Prüfgröße | RESULT: t = 1,67 | ANCHOR: „t = 1,67 ${"x".repeat(300)}“ (Q2, zweiter Absatz)`, "===TASK_END==="].join("\n")).value.tasks[0]?.steps[0]?.result;
check("…counter-case: a mark after a long quote is still read (its page 2, the quote without it)", marked?.page === 2 && !!marked.anchor?.endsWith("x"), marked);
/** The counters' pattern before (684c227), verbatim. */
const headCount = (raw: string, label: string) => raw.match(new RegExp(`={3,}\\s*${label}`, "gi"))?.length ?? 0;
seed = 20261015;
const ALPHA = ["=", "==", "===", "======", " ", "\n", "\t", "ITEM_START", "item_start", "ITEM_END", "x", "ITEM", "_START", " "];
const miscount: string[] = [];
for (let c = 0; c < 20_000; c++) {
  const s = Array.from({ length: 1 + rnd(12) }, () => ALPHA[rnd(ALPHA.length)]).join("");
  if (countMarkers(s, "ITEM_START") !== headCount(s, "ITEM_START")) miscount.push(s);
}
check("countMarkers: 20,000 seeded texts of markers, runs of „=“, whitespace and case — the same count as the pattern", miscount.length === 0, miscount.slice(0, 3));
const flood = `===ITEM_START${"=".repeat(80_000)}`, gradeFlood = flood.replace("ITEM", "GRADE"), deepFlood = flood.replace("ITEM", "ASSESSMENT");
const roles = [timed(() => parseDepthReply(flood, { slots: [] } as never)), timed(() => parseHoldoutReply(flood, { slotIds: [] } as never)),
  timed(() => parseClosedReply(flood, { targets: [] } as never)), timed(() => parseMicroReply(gradeFlood)), timed(() => parseDeepReply(deepFlood, []))];
check("an open marker and 80,000 „=“ through the depth, holdout, closed, micro and deep parsers: each < 1.5 s (43–50 s before), truncated, nothing guessed",
  roles.every((r) => r.ms < 1_500 && r.value.truncated && !r.value.ok), roles.map((r) => Math.round(r.ms)));

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptprocedure (tests/test-concept-procedure-16.ts): all checks passed");
