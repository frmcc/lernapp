// @suite conceptprocedure
// P14 review round 1 (pure, no database): keys as printed (COR-01, offline rows 11a/5a), chains that stop (COR-02), what a step or a
// statement states (COR-03, SEC14-01), the self-explanation and the boundaries (COR-06, RQ-05), sub-task groups (SPEC14-01), the
// selector's nearest stage (SPEC14-02, COR-04) and SK-20 (moved from -2), number fields (COR-10), the parser's floods and step cap
// (SEC14-03, RQ-07), the verdict surface (SPEC14-04, -05). Round 2 here: the chain spellings (§2, COR-01), integer thousands and a
// spaced sign in a field (§7, COR-07, SEC-R2-04), the 80,000-line flood (§8, RQ-04); the rest: -12, -13. Statistics only. The database side: -10, -11.
// SECTIONS (grep "^// §"):
//   §1 keys as printed · §2 chains · §3 what states a key · §4 self-explanation, bounds · §5 groups · §6 the selector · §7 number
//   fields · §8 the parser · §9 the verdict surface
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptVerdict } from "../src/components/concepts/ConceptVerdict";
import { selectItemForUnit, type BankItem, type SelectUnit } from "../src/lib/concepts/concept-item-select";
import type { NumberKey, ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import { gradeNumber } from "../src/lib/concepts/concept-keyed-grade";
import {
  PROCEDURE_STEPS_MAX, checkProcedureTask, procedureGroups, procedureItemDrafts, procedureStages, type ProcedureCheckContext,
} from "../src/lib/concepts/concept-procedure";
import { fieldNumberText, namesKeyValue, statesKey, subTaskOf } from "../src/lib/concepts/concept-procedure-keys";
import { numberKeysOf, printedNumbers } from "../src/lib/concepts/concept-procedure-numbers";
import type { RundeControls } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, VerdictView } from "../src/lib/concepts/study-views";
import { CONCEPT_PROCEDURE_AUTHOR } from "../src/lib/prompts/quiz-concept-procedure-author.prompt";
import { PROCEDURE_FIELD_MAX, PROCEDURE_REPLY_LABELS, parseProcedureReply } from "../src/lib/quiz/team-procedure-parse";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);
const key = (id: string, label: string, value: number, decimals: number): NumberKey =>
  ({ id, label, value, decimals, unit: null, tolerance: decimals >= 1 ? "last_digit" : "exact", anchor: "", page: 1 });

// §1 keys as printed
console.log("§1 keys as printed (COR-01)");
const T28 = "Prüfgröße: t(28) = 0,70 / 0,42 = 1,67", R468 = "r = 0,431 / (1,2 · 0,768) = .468";
const K = (text: string, anchor: string) => numberKeysOf({ text, anchor, page: 1 }, "f", "german")?.map((k) => [k.value, k.decimals, k.tolerance]) ?? null;
const OFF: [string, string][] = [["r = .47", R468], ["r = .5", R468], ["p = .03", "p = .032"], ["t = 2,4", "t = 2,354"], ["r = .4", "r = .40"], ["t(28) = 1,7", T28],
  ["t(28) = 2", T28], ["t(28) = 1,670", T28], ["SE = 1", "SE = 1,20"], ["p = .04", "Der p-Wert beträgt p = .037"], ["t(24) = 2,000", "t(24) = 2,4 / 1,2 = 2,00"]];
check("a rounded, truncated, padded or recomputed RESULT → null (11 cases)", OFF.every(([t, a]) => K(t, a) === null), OFF.filter(([t, a]) => K(t, a) !== null));
check("counter-case: as printed, a spelling only („,468“ = „0,468“), a trailing zero kept", eq(K("r = .468", R468), [[0.468, 3, "last_digit"]])
  && eq(K("r = 0,468", "r = ,468"), [[0.468, 3, "last_digit"]]) && eq(K("r = .40", "r = .40"), [[0.4, 2, "last_digit"]]) && eq(K("t(28) = 1,67", T28), [[1.67, 2, "last_digit"]]));
const pg = (text: string) => [{ sourceId: "x", page: 1, text, tableText: "", figureHeavy: false, textless: false }];
const SHEET = "Zwei Gruppen mit je 15 Personen: Mittelwerte 24,6 und 23,9. Std.-Fehler der Differenz | ,4203 a) Berechnen Sie t für unabhängige Stichproben.";
const SOL = ["Differenz: D = 24,6 – 23,9 = 0,70.", "Standardfehler: SE = 0,4203 ≈ 0,42.", "Damit s_D = 0,42.", "Prüfgröße: t(28) = 0,70 / 0,42 = 1,67.",
  "Da t(28) = 1,67 < 2,05, wird H0 beibehalten.", "Die Varianzen sind ähnlich, daher wird gepoolt."];
const CTX: ProcedureCheckContext = { sheet: pg(SHEET), solution: pg(SOL.join(" ")), whenFact: { id: "f-when", text: "Er vergleicht zwei Mittelwerte." }, procedureName: "der t-Test", language: "german" };
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
const [D, SE, SD, TT, DECIDE] = [step("Differenz", "D = 0,70", SOL[0]), step("Standardfehler", "SE = 0,42", SOL[1]), step("Damit", "s_D = 0,42", SOL[2]),
  step("Prüfgröße", "t(28) = 1,67", SOL[3]), step("Entscheidung", "t(28) = 1,67 < 2,05", SOL[4])];
const WHY = "Warum wird hier gepoolt?";
const TASK: ProcedureTaskReply = { key: "T1", label: "Aufgabe 1", procedure: "P1", variant: null, statement: "Zwei Gruppen mit je 15 Personen: Mittelwerte 24,6 und 23,9.\na) Berechnen Sie t für unabhängige Stichproben.",
  statementAnchor: "Berechnen Sie t für unabhängige Stichproben", statementPage: 1, table: null, steps: [D, SE, TT], final: Q("t(28) = 1,67", SOL[3]), interpretation: null,
  selfExplain: { question: WHY, anchor: SOL[5], page: 1 } };
const run = (t: Partial<ProcedureTaskReply>, ctx: ProcedureCheckContext = CTX) => checkProcedureTask({ ...TASK, ...t }, ctx);
const reason = (t: Partial<ProcedureTaskReply>) => { const r = run(t); return r.ok ? "ok" : r.reason; };
check("the whole check: a rounded or a padded FINAL skips the task as „number“; as printed it is taken",
  reason({ final: Q("t(28) = 1,7", SOL[3]) }) === "number" && reason({ final: Q("t(28) = 1,670", SOL[3]) }) === "number" && reason({}) === "ok");

// §2 chains
console.log("§2 chains that stop (COR-02; r2 COR-01)");
const pn = (text: string) => printedNumbers(text)?.map((p) => [p.label, p.value]) ?? null;
const CHAINS: [string, unknown][] = [["t = 2,35 > t_krit = 2,05", [["t", 2.35]]], ["z = 1,80 < z_krit = 1,96", [["z", 1.8]]], ["t(28) = 2,35 bei α = .05", [["t", 2.35]]],
  ["t = 2,35 bei df = 28", [["t", 2.35]]], ["r = .41 mit p = .002", [["r", 0.41]]]];
check("a comparison or a joining word ends the chain: the value before it (the five strings)", CHAINS.every(([t, want]) => eq(pn(t), want)), CHAINS.map(([t]) => pn(t)));
const LEGIT: [string, unknown][] = [["s² = 90 / 9 = 10", [["s²", 10]]], ["SE = √(10/30) = 0,577 ≈ 0,58", [["SE", 0.58]]], ["df = n1 + n2 − 2 = 15 + 15 − 2 = 28", [["df", 28]]],
  ["SE = Wurzel(1,44/15 + 1,21/15) = 0,42", [["SE", 0.42]]], ["z = (x − μ) / σ = (127 − 100) / 15 = 1,80", [["z", 1.8]]], ["p = .032 < .05", [["p", 0.032]]],
  ["SE = 3,82 / Wurzel aus 20 = 0,85", [["SE", 0.85]]], ["r = Kov(x, y) / (s_x · s_y) = 12,4 / (3,1 · 5,2) = 0,77", [["r", 0.77]]], ["Var(X) = E(X²) − E(X)² = 5,2 − 2,1² = 0,79", [["Var(X)", 0.79]]]];
check("counter-case: a computation runs to its last „=“ (variables, √, Wurzel, brackets)", LEGIT.every(([t, want]) => eq(pn(t), want)), LEGIT.map(([t]) => pn(t)));
check("a word right after a number inside a chain is refused (null)", pn("t = 2,35 df = 28") === null && pn("SE = 1,2 Punkte / √4 = 0,6") === null);
const R2: [string, unknown][] = [["SE = 1,21 → t = 2,15", [["SE", 1.21]]], ["SE = 1,21 ⇒ t = 2,15", [["SE", 1.21]]], ["SE = 1,21. Prüfgröße: t = 2,15", [["SE", 1.21]]],
  ["SE = 3,82 / √10 = 1,21 → t = (24,6 − 22) / 1,21 = 2,15", [["SE", 1.21]]], ["SE = 1,21 (gerundet) t = 2,15", null], ["SE = 1,21 (≈ 1,2) t = 2,15", null], ["SE = 1,21 | t = 2,15", null],
  ["SE = Wurzel(1,46) (gerundet) t = 2,15", null]];
check("r2 COR-01: an arrow or a sentence's end stops a chain (the value before it); a remark, a word or another sign after a number refuses it",
  R2.every(([t, want]) => eq(pn(t), want)), R2.map(([t]) => pn(t)));
const tKey = numberKeysOf({ text: "t = 2,35 bei df = 28", anchor: "Prüfgröße: t = 2,35 bei df = 28", page: 1 }, "f", "german")?.[0];
check("…the key is t = 2,35: „2,35“ right, the df „28“ wrong", !!tKey && tKey.value === 2.35 && gradeNumber("2,35", tKey).ok && !gradeNumber("28", tKey).ok, tKey);

// §3 what states a key
console.log("§3 what states a key (COR-03, SEC14-01)");
const [K42, K167, K28] = [key("s2.1", "SE", 0.42, 2), key("s3.1", "t", 1.67, 2), key("s1.1", "df", 28, 0)];
check("namesKeyValue: more decimals that round to it, the last digit's tolerance (what the grader accepts)", namesKeyValue("t = 2,354", [{ value: 2.35, decimals: 2 }])
  && namesKeyValue("Standardfehler: SE = √(1,44/15 + 1,21/15) = 0,4203", [K42]) && namesKeyValue("t(28) = 0,70 / 0,42 = 1,6667", [K167])
  && namesKeyValue("1,66", [K167]) && namesKeyValue("s = √10 = 3,1623", [key("s", "s", 3.16, 2)]));
check("counter-case: another value, an integer key by a rounding, beyond the tolerance, a rounding at another precision",
  !namesKeyValue("0,4203", [key("x", "SE", 0.45, 2)]) && !namesKeyValue("28,4", [K28]) && !namesKeyValue("1,65", [K167]) && !namesKeyValue("Aufgabe 2", [{ value: 2.04, decimals: 2 }])
  && statesKey({ value: 28, decimals: 1 }, K28) && namesKeyValue("2,4", [{ value: 2.354, decimals: 3 }]) && !namesKeyValue("2,40", [{ value: 2.354, decimals: 3 }]));
const layoutOf = (t: Partial<ProcedureTaskReply>) => { const r = run(t); if (!r.ok) throw new Error(r.detail); return r; };
const stagesOf = (t: Partial<ProcedureTaskReply>) => procedureStages(layoutOf(t).layout).map((x) => (x.blank ? `${x.stage}:${x.blank}` : x.stage));
const TABLE = [["Std.-Fehler der Differenz", ",4203"]];
check("a sheet TABLE printing ,4203 drops faded:2 (it asks SE = 0,42), keeps faded:1 and full", eq(stagesOf({ table: TABLE }), ["worked", "faded:1", "full"])
  && eq(stagesOf({}), ["worked", "faded:1", "faded:2", "full"]));
const restated = layoutOf({ steps: [D, SE, TT, DECIDE] });
check("a step restating an earlier step's result („t(28) = 1,67 < 2,05“) is dropped, the task kept",
  restated.layout.steps.length === 3 && restated.warnings.some((w) => w.includes("STEP_4 dropped: it restates")) && eq(stagesOf({ steps: [D, SE, TT, DECIDE] }), stagesOf({})));
check("another label, the same value: kept, but no faded stage asks what a shown step prints",
  layoutOf({ steps: [SE, SD, TT] }).layout.steps.length === 3 && eq(stagesOf({ steps: [SE, SD, TT] }), ["worked", "faded:1", "full"]));

// §4 self-explanation, bounds
console.log("§4 the self-explanation and the boundaries (COR-06, RQ-05)");
const se = (question: string, ctx = CTX) => { const l = run({ selfExplain: { question, anchor: SOL[5], page: 1 } }, ctx); return l.ok ? [l.layout.selfExplain?.kind ?? null, l.layout.selfExplainPrompt] : null; };
const FITS = ["fact", "Warum passt hier der t-Test? Ein Satz."];
const q200 = `Warum ${"a".repeat(193)}?`, q201 = `Warum ${"a".repeat(194)}?`;
check("a kept question keeps its justification (200 characters too)", eq(se(WHY), ["reasoning", WHY]) && q200.length === 200 && eq(se(q200), ["reasoning", q200]));
check("dropped — no „?“, 201 characters, naming a key — → the „when“ fact with code's question, never the justification alone",
  eq(se("Warum wird gepoolt."), FITS) && eq(se(q201), FITS) && eq(se("Warum ist der Standardfehler hier 0,42?"), FITS) && eq(se("Warum ist t = 1,6667?"), FITS));
check("…without a „when“ fact: none (code's default line, any sentence counts)", eq(se("Warum wird gepoolt.", { ...CTX, whenFact: null }), [null, null]));
const many = (n: number) => Array.from({ length: n }, (_, i) => `x${i} = ${i}`).join("; ");
const keysTask = (n: number) => checkProcedureTask({ ...TASK, steps: [], final: Q(many(n), many(n)), statement: "a) Rechnen Sie.", statementAnchor: "Rechnen Sie." },
  { ...CTX, sheet: pg("a) Rechnen Sie."), solution: pg(many(n)) });
const k40 = keysTask(40), k41 = keysTask(41);
check("exactly 40 keys pass, 41 are „steps“", k40.ok && k40.layout.final.length === 40 && !k41.ok && k41.reason === "steps");
const labelled = (label: string) => layoutOf({ label }).layout.label;
check("a LABEL of 61 characters → 59 + „…“; 60 kept", labelled("A".repeat(61)) === `${"A".repeat(59)}…` && labelled("B".repeat(60)) === "B".repeat(60));

// §5 groups
console.log("§5 sub-task groups (SPEC14-01)");
const [SE85, T306, Z80] = [key("s1.1", "SE", 0.85, 2), key("s2.1", "t", 3.06, 2), key("s1.1", "z", 0.8, 2)];
const g = procedureGroups([{ task: "s:m:aufgabe3b", keys: [SE85, T306] }, { task: "s:m:aufgabe3a", keys: [SE85] }, { task: "s:m:aufgabe2", keys: [Z80] }]);
check("3b repeats 3a's SE: one group, keyed by the smaller key; 2 alone", eq([...g], [["s:m:aufgabe3b", "s:m:aufgabe3a"], ["s:m:aufgabe3a", "s:m:aufgabe3a"], ["s:m:aufgabe2", "s:m:aufgabe2"]]));
const chain = procedureGroups([{ task: "c", keys: [key("a", "x", 1.5, 1)] }, { task: "b", keys: [key("a", "x", 1.5, 1), key("b", "y", 2.5, 1)] }, { task: "a", keys: [key("b", "y", 2.5, 1)] }]);
check("…transitively: c–b by 1,5, b–a by 2,5 → one group „a“", [...chain.values()].every((v) => v === "a"));
const ctxOf = (task: string, group?: string) => ({ task, ...(group ? { group } : {}), procedureId: "P", conceptId: "C", lectureId: "L", semester: 1, subjectMain: "Statistik I",
  moduleCode: "M1", runId: "r", authorTaskId: "t", servedModel: null });
const base = layoutOf({}).layout, drafted = procedureItemDrafts(base, ctxOf("s:m:aufgabe3b", "s:m:aufgabe3a")), own = procedureItemDrafts(base, ctxOf("s:m:aufgabe3a", "s:m:aufgabe3a"));
check("drafts: another's group in the payload, read first by subTaskOf; its own group none (task = rotation key)",
  drafted.every((d) => d.payload?.group === "s:m:aufgabe3a" && d.payload.task === "s:m:aufgabe3b" && subTaskOf(d.payload, "id") === "s:m:aufgabe3a")
  && own.every((d) => !("group" in (d.payload ?? {})) && subTaskOf(d.payload, "id") === "s:m:aufgabe3a"));

// §6 the selector
console.log("§6 the selector's nearest stage (SPEC14-02, COR-04)");
type Stage = "worked" | "faded" | "full";
const STAGES: readonly Stage[] = ["worked", "faded", "full"];
const PU: SelectUnit = { kind: "procedure", id: "P-t", conceptId: "C-t", lastFamily: null, weakMembers: [], hypercorrection: false, productionSuccesses: 0, unsuitableForms: [], deepRejections: 0 };
const it = (id: string, form: Stage, o: Partial<BankItem> = {}): BankItem => ({ id, family: "procedure", status: "live", holdout: false, depth: null, form, exposures: 0, lastServedDay: null, ...o });
const pick = (stage: Stage, bank: readonly BankItem[], today?: number): unknown => {
  const s = selectItemForUnit(PU, { kind: "procedure", stage }, bank, today === undefined ? {} : { today });
  return "itemId" in s ? s.itemId : s.need;
};
const need = (stage: Stage) => ({ kind: "procedure", procedureId: "P-t", stage });
const HOLD = { status: "holdout", holdout: true } as const;
const outputs = [it("o1", "full", { subTask: "O1" }), it("o2", "full", { subTask: "O2" })];
check("output read-offs only (one full each): served at worked and faded, never stuck", pick("worked", outputs, 100) === "o1" && pick("faded", outputs, 100) === "o1");
const shows = [it("z1", "worked", { subTask: "Z1" })];
check("a „Zeigen Sie, dass …“ unit (worked only) at faded and full → its worked item", pick("faded", shows, 100) === "z1" && pick("full", shows, 100) === "z1");
const tookFull = [it("a-w", "worked", { subTask: "A" }), it("a-f1", "faded", { subTask: "A", blank: 1 }), it("a-f2", "faded", { subTask: "A", blank: 2 }), it("a-u", "full", { subTask: "A", ...HOLD })];
check("a mock took its only full item: at full → its faded:1 (nearest, the smaller blank)", pick("full", tookFull, 100) === "a-f1");
check("ties go to the easier stage: at faded, worked before full", pick("faded", [it("w", "worked", { subTask: "W" }), it("u", "full", { subTask: "U" })], 100) === "w");
const heldA = tookFull.map((i) => (i.id === "a-u" ? { ...i, heldOpen: true as const } : i));
check("a held group never stands in: B's worked, else the need", pick("full", [...heldA, it("b-w", "worked", { subTask: "B" })], 100) === "b-w" && eq(pick("full", heldA, 100), need("full")));
const rest = [it("a", "faded", { subTask: "A", groupLastDay: 97 }), it("b", "faded", { subTask: "B", exposures: 1, lastServedDay: 60 })];
check("a group served in another unit's bank 3 days ago rests: B first; 14 days later A again",
  pick("faded", rest, 100) === "b" && pick("faded", rest.map((i) => ({ ...i, groupLastDay: i.groupLastDay === undefined ? undefined : 86 })), 100) === "a");
/** HEAD's (684c227) rule verbatim, at the nearest stage with a live item (SPEC14-02). */
const NEAREST = { worked: ["worked", "faded", "full"], faded: ["faded", "worked", "full"], full: ["full", "faded", "worked"] } as const;
function head(stage: Stage, bank: readonly BankItem[], today?: number): unknown {
  for (const at of NEAREST[stage]) {
    const items = bank.filter((i) => i.status === "live" && !i.holdout && i.family === "procedure" && i.form === at);
    const fresh = items.filter((i) => i.lastServedDay === null || today === undefined || today - i.lastServedDay >= 14);
    const best = [...fresh].sort((a, b) => a.exposures - b.exposures || (a.lastServedDay ?? -Infinity) - (b.lastServedDay ?? -Infinity) || a.id.localeCompare(b.id))[0] ?? null;
    const item = best ?? [...items].sort((a, b) => (a.lastServedDay ?? -Infinity) - (b.lastServedDay ?? -Infinity) || a.id.localeCompare(b.id))[0];
    if (item) return item.id;
  }
  return need(stage);
}
let seed = 20261013;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const STATUSES = ["live", "live", "live", "retired", "verifying", "holdout"] as const;
const differ: unknown[] = [];
for (let c = 0; c < 400; c++) {
  const bank = Array.from({ length: rnd(8) }, (_, k) => {
    const status = STATUSES[rnd(STATUSES.length)];
    return it(`${"xbqa"[rnd(4)]}${k}`, STAGES[rnd(3)], { status, holdout: status === "holdout" || rnd(12) === 0, exposures: rnd(4), lastServedDay: rnd(3) ? 60 + rnd(50) : null });
  });
  const today = rnd(4) ? 80 + rnd(50) : undefined;
  for (const stage of STAGES) if (!eq(pick(stage, bank, today), head(stage, bank, today))) differ.push({ stage, today, bank });
}
check("SK-20: without sub-tasks exactly HEAD's pick, nearest stage first (400 seeded banks × 3 stages)", differ.length === 0, differ.slice(0, 2));

// §7 number fields
console.log("§7 number fields (COR-10; r2 COR-07, SEC-R2-04)");
const grade = (answer: string, k: NumberKey) => gradeNumber(fieldNumberText(answer, k), k);
const [NEG, BIG, INT] = [key("d", "d", -0.41, 2), key("x", "M", 1234.5, 1), key("n", "n", 1645, 0)];
check("„- 0,41“, „d = – 0,41“, „1,234.5“, „1 645“, „z = 1 645“ read right; „1,234“, „12,340“ for an integer (r2 COR-07)",
  grade("- 0,41", NEG).ok && grade("d = – 0,41", NEG).ok && grade("1,234.5", BIG).ok && grade("1 645", INT).ok && grade("z = 1 645", INT).ok && grade("1.645", key("z", "z", 1.645, 3)).ok
  && grade("1,234", key("n", "n", 1234, 0)).ok && grade("12,340", key("n", "n", 12340, 0)).ok && grade("2,500", key("n", "N", 2500, 0)).ok);
check("counter-case: two numbers stay two, a range and the German reading stay (a key with decimals, „0,500“, „1,2345“)",
  grade("1 645 2", INT).reason === "several" && fieldNumberText("5 - 3", 0) === "5 - 3" && !grade("0,41", NEG).ok && !grade("1,234", BIG).ok
  && fieldNumberText("0,500", 0) === "0,500" && fieldNumberText("1,2345", 0) === "1,2345" && fieldNumberText("1.234,5", 1) === "1.234,5");

// §8 the parser
console.log("§8 the parser's floods and its step cap (SEC14-03, RQ-07; r2 RQ-04 — the round-2 floods: -12 §6)");
const block = (anchor: string, statement = "a) Berechnen Sie t.") => ["===TASK_START===", "TASK: T1", "LABEL: Aufgabe 1", "PROCEDURE: P1", `STATEMENT: ${statement}`,
  "STATEMENT_ANCHOR: „Berechnen Sie t.“ [P1]", `STEP_1: Prüfgröße | RESULT: t = 1,67 | ANCHOR: „${anchor}“ [Q1]`, "===TASK_END==="].join("\n");
const timed = (raw: string) => { const t0 = performance.now(); const r = parseProcedureReply(raw); return { r, ms: performance.now() - t0 }; };
const spaces = timed(block(`t = 0,70 /${" ".repeat(40_000)}0,42 = 1,67`)), lines = timed(block("t = 1,67").replace("TASK: T1", `TASK: T1${"\n".repeat(80_000)}`));
check("40,000 spaces in an ANCHOR, 80,000 blank lines: well under a second (before: 12.9 s; 1.9 s for 20,000 lines, quadratic; r2 RQ-04)", spaces.ms < 1_500 && lines.ms < 1_500
  && spaces.r.value.tasks[0]?.steps[0]?.result?.anchor === "t = 0,70 / 0,42 = 1,67" && lines.r.value.tasks[0]?.label === "Aufgabe 1", { spaces: spaces.ms, lines: lines.ms });
const long = parseProcedureReply(block("t = 1,67", `a) ${"Rechnen Sie. ".repeat(1_000)}`)).value.tasks[0]?.statement ?? "";
check("a field keeps its first PROCEDURE_FIELD_MAX characters (a 13,003-character statement)", long.length <= PROCEDURE_FIELD_MAX && long.length > PROCEDURE_FIELD_MAX - 20, long.length);
const de = CONCEPT_PROCEDURE_AUTHOR.de, en = CONCEPT_PROCEDURE_AUTHOR.en, cap = `STEP_${PROCEDURE_STEPS_MAX}`;
check("one step cap: the parser's labels end at STEP_12 = PROCEDURE_STEPS_MAX, the prompt says it (DE „zwölf“, EN „twelve“)", PROCEDURE_STEPS_MAX === 12
  && PROCEDURE_REPLY_LABELS.includes(cap) && !PROCEDURE_REPLY_LABELS.includes(`STEP_${PROCEDURE_STEPS_MAX + 1}`) && de.includes(`höchstens ${cap}`) && de.includes("höchstens zwölf")
  && en.includes(`at most ${cap}`) && en.includes("at most twelve"));

// §9 the verdict surface
console.log("§9 the verdict surface (SPEC14-04, SPEC14-05)");
const keyed = (keys: string, v: () => unknown) => Object.fromEntries(keys.split(" ").map((k) => [k, v()]));
const noop = () => {};
const controls = new Proxy({}, { get: () => noop }) as RundeControls;
const item = (id: string, stage: Stage, fields: { key: string; label: string; unit: null; step: number | null }[]) => ({ id, family: "procedure",
  ...keyed("integrationForm labelKey headerConcept depth kind criterion", () => null), ...keyed("intake examFormat refresh", () => false), answerMode: "numeric", gradedBy: "code",
  confidenceMode: "none", moduleCode: "M5", moduleName: "Statistik II", headerLecture: "", estSeconds: 180, text: "x̄ = 52, s = 10, n = 25. Weicht μ von 48 ab?",
  procedure: { stage, steps: [], fields, table: null, selfExplain: stage === "worked" ? "Warum durch SE? Ein Satz." : null, interpretation: stage === "worked" ? null : "Was bedeutet das Ergebnis? Ein Satz." } }) as unknown as RundeItemView;
const WORKED = item("pw", "worked", []), FADED = item("pf", "faded", [{ key: "s3.1", label: "t", unit: null, step: 3 }]);
const vw = (o: Partial<VerdictView>): VerdictView => ({ result: "correct", sources: [], overridable: false, ...o });
const attempt = (it: RundeItemView, v: VerdictView, o: Partial<AttemptView> = {}) => ({ id: `a-${it.id}`, itemId: it.id, rundeId: "r1", state: "graded", gradedBy: "code", countsAs: "miss",
  ...keyed("confidence micro deep appeal retry followUp next queuePos gradedAt", () => null), ...keyed("regradable guessed dontKnow appealAllowed seen", () => false),
  confidentError: "no", label: { moduleCode: "M5", family: "procedure", concept: null }, verdict: v, ...o }) as AttemptView;
const shown = (it: RundeItemView, a: AttemptView) => renderToStaticMarkup(h(ConceptVerdict, { item: it, attempt: a, reported: false, language: "german",
  actions: controls, trust: null, onNext: noop })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// [owner, 2026-10-23] D6: the reveal quotes the Musterlösung (its justification, its interpretation) or the „when“ fact's slide — never „Gesucht war“
const JUSTIFY = "Die Varianzen sind ähnlich, daher wird gepoolt.", SRC = { lectureId: "l", lectureNo: 2, lectureTitle: "t-Tests", moduleCode: "M5", sourceId: "s", page: 4,
  anchor: "vergleicht zwei Mittelwerte", anchorKind: "text" as const };
const sheet = (anchor: string) => ({ lectureId: "", lectureNo: 0, lectureTitle: "", moduleCode: "M5", sourceId: null, page: null, anchor, anchorKind: "text" as const, sheet: true as const });
const gaveUp = shown(WORKED, attempt(WORKED, vw({ result: "dont_know", sources: [sheet(JUSTIFY)] }), { dontKnow: true }));
check("worked „Weiß ich nicht“: the Musterlösung's justification under its headline", gaveUp.startsWith(`So steht es in der Musterlösung: „${JUSTIFY}“ Musterlösung`), gaveUp);
const missed = shown(WORKED, attempt(WORKED, vw({ result: "partial", sources: [sheet(JUSTIFY)] }), { gradedBy: "micro" }));
check("worked, micro-graded „Teilweise richtig“: the same quote, no „Gesucht war“", missed.startsWith(`Teilweise richtig „${JUSTIFY}“`) && !missed.includes("Gesucht war"), missed);
const fact = shown(WORKED, attempt(WORKED, vw({ result: "dont_know", sources: [SRC] }), { dontKnow: true }));
check("…its „when“ fact: the slide's headline, source line and report", fact.startsWith("So steht es auf der Folie: „vergleicht zwei Mittelwerte“ Folie 4") && fact.includes("Folie sagt etwas anderes")
  && !fact.includes("Musterlösung"), fact);
const fadedMiss = shown(FADED, attempt(FADED, vw({ result: "partial", sources: [sheet("t = 1,67"), sheet("Der Unterschied ist signifikant.")] })));
check("faded, its interpretation missed: the Musterlösung's lines in order, no field rows, no „Deutung laut Musterlösung“",
  fadedMiss.startsWith("Teilweise richtig „t = 1,67“ Musterlösung „Der Unterschied ist signifikant.“ Musterlösung") && !fadedMiss.includes("Deutung laut") && fadedMiss.includes("Musterlösung sagt etwas anderes"), fadedMiss);
const pending = shown(WORKED, attempt(WORKED, vw({ result: "dont_know", sources: [sheet(JUSTIFY)] }), { state: "pending", countsAs: "pending", gradedBy: "micro" }));
check("a worked explanation still pending: the Musterlösung's quote and „Wird bewertet …“ (no „Erklärung abgegeben“)",
  pending.startsWith(`So steht es in der Musterlösung: Wird bewertet … „${JUSTIFY}“ Musterlösung`) && !pending.includes("Erklärung abgegeben"), pending);

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nconceptprocedure (tests/test-concept-procedure-9.ts): all checks passed");
