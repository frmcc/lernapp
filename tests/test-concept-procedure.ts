// @suite conceptprocedure
// P14 — an Übungsblatt's items: `concept-procedure.ts` on pdf-lib pages, the procedure reducer (`openWorld`, no model); the mock pool: -10.
// SECTIONS (grep "// §"):
//   §1 printed numbers · §2 keys and anchors · §3 the task's checks · §4 stages and drafts · §5 the reducer · §6 text pins
import fs from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { PageText } from "../src/lib/concepts/concept-anchor";
import type { ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import { extractSourcePages } from "../src/lib/concepts/concept-pages";
import {
  askedKeysOf, checkProcedureTask, procedureItemDrafts, procedureStages, subTaskKeyOf, type ProcedureCheckContext, type ProcedureLayout,
} from "../src/lib/concepts/concept-procedure";
import { numberKeysOf, printedNumbers } from "../src/lib/concepts/concept-procedure-numbers";
import { namesKeyValue, subTaskOf } from "../src/lib/concepts/concept-procedure-keys";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const same = (a: unknown, b: unknown) => js(a) === js(b);

// §1 printed numbers
check("db.ts not loaded yet", !(globalThis as { prisma?: unknown }).prisma);
const pn = (text: string) => printedNumbers(text)?.map((p) => [p.label, p.value, p.decimals, p.unit]) ?? null;
for (const [text, want] of [
  ["t(28) = 2,35", [["t", 2.35, 2, null]]], ["p = .032", [["p", 0.032, 3, null]]], ["r = −0,41", [["r", -0.41, 2, null]]], ["34,5 %", [[null, 34.5, 1, "%"]]],
  ["x̄ = 4,5 Punkte", [["x̄", 4.5, 1, "Punkte"]]], ["4", [[null, 4, 0, null]]], ["p = .032 < .05", [["p", 0.032, 3, null]]], ["p < .05", []],
  ["t(28) = 2,35, p = .026", [["t", 2.35, 2, null], ["p", 0.026, 3, null]]], ["M = 4 und SD = 2", [["M", 4, 0, null], ["SD", 2, 0, null]]], ["1.234", null], ["p = 1,2 · 10⁻⁴", null], ["1.2e-4", null], ["p = 1/6", null], ["n = 1 234", null],
] as [string, unknown][]) check(`„${text}“ → ${js(want)}`, same(pn(text), want));

// §2 keys and anchors
const SE_A = "SE = √(1,44/30 + 1,21/30) = 0,30", DF_A = "df = 15 + 15 – 2 = 28";
const keys = (text: string, anchor: string, prefix = "s1") => numberKeysOf({ text, anchor, page: 2 }, prefix, "german");
check("SE = 0,30 against its √ chain: one last_digit key",
  same(keys("SE = 0,30", SE_A), [{ id: "s1.1", label: "SE", value: 0.3, decimals: 2, unit: null, tolerance: "last_digit", anchor: SE_A, page: 2 }]));
check("counter-case: „SE = 1,44“ there (an operand) → null", keys("SE = 1,44", SE_A) === null);
const df = keys("df = 28", DF_A, "s2"), t = keys("t(28) = 2,35", "Prüfgröße: t(28) = 2,35", "f");
check("df 28 exact (s2.1), t last_digit (f.1)", df?.[0].tolerance === "exact" && df[0].id === "s2.1" && t?.[0].tolerance === "last_digit" && t[0].id === "f.1");
check("→ null: df 29; an operand after „=“; df inside „t(28)“; p after „<“", keys("df = 29", DF_A) === null && keys("df = 15", DF_A) === null
  && keys("df = 28", "t(28) = 2,35") === null && keys("p = .05", "p = .032 < .05") === null);
check("its last number counts, a star too; unlabelled → Ergebnis / Result", keys("r = .41", "r = .41**")?.length === 1
  && keys("24,6 Punkte", "Der Mittelwert beträgt 24,6 Punkte.")?.[0]?.label === "Ergebnis"
  && numberKeysOf({ text: "24.6", anchor: "The mean is 24.6.", page: 1 }, "f", "english")?.[0]?.label === "Result");
check("no anchor or page → null; a comparison → []", keys("SE = 0,30", "") === null && same(keys("p < .05", "p < .05"), [])
  && numberKeysOf({ text: "SE = 0,30", anchor: SE_A, page: null }, "s1", "german") === null);
check("namesKeyValue: printed value and roundings, never 0 or a whole number", ([["t = 2,35", 2.35, 2, true], ["etwa 2,4", 2.35, 2, true],
  ["df = 28", 28, 0, true], ["2,8", 28, 0, false], ["0,0", 0.032, 3, false], ["p = 0,03", 0.032, 3, true], ["Aufgabe 2", 2.04, 2, false]] as const)
  .every(([text, value, decimals, want]) => namesKeyValue(text, [{ value, decimals }]) === want));

// §3 the task's checks
const S1 = ["Zwei Gruppen mit je 15 Studierenden werden verglichen.", "Gruppe A: Mittelwert 24,6, Varianz 1,44.", "Gruppe B: Mittelwert 23,9, Varianz 1,21."];
const Q1A = "a) Berechnen Sie t für unabhängige Stichproben.", Q1B = "b) Zeigen Sie, dass t(28) = 1,67 gilt.";
const S2 = ["IQ: Mittelwert 100, SD 15.", "Eine Person erreicht 112."], Q2A = "a) Berechnen Sie ihren z-Wert.";
const S3 = "20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).", Q3A = "a) Berechnen Sie den Standardfehler.", Q3B = "b) Prüfen Sie gegen den Normwert 22: t?";
const S4 = "Die Tabelle zeigt einen SPSS-Output.", Q4A = "a) Lesen Sie den p-Wert ab.";
const A = {
  d: "Differenz: D = 24,6 – 23,9 = 0,70", se: "Standardfehler: SE = Wurzel(1,44/15 + 1,21/15) = 0,42", t: "Prüfgröße: t(28) = 0,70 / 0,42 = 1,67",
  i: "Da t(28) = 1,67 < 2,05, wird H0 beibehalten.", why: "Die Varianzen sind ähnlich, daher wird gepoolt.", dev: "Abweichung: 112 – 100 = 12", z: "z = 12 / 15 = 0,80",
  zi: "Sie liegt 0,8 SD darüber.", se3: "SE = 3,82 / Wurzel(20) = 0,85", t3: "t(19) = (24,6 – 22) / 0,85 = 3,06", p: "Der p-Wert beträgt p = .026",
};
const SHEET = [["Übungsblatt 4", "Aufgabe 1", ...S1, Q1A, Q1B], ["Aufgabe 2", ...S2, Q2A, "Aufgabe 3", S3, Q3A, Q3B], ["Aufgabe 4", S4, "T | df | Sig. (2-seitig)", "2,35 | 28 | ,026", Q4A]];
const SOLUTION = [["Musterlösung", "Aufgabe 1a", A.d, A.se, A.t, A.i, A.why], ["Aufgabe 2a", A.dev, A.z, A.zi], ["Aufgabe 3a", A.se3, `3b) ${A.t3}`], ["Aufgabe 4a", `${A.p}.`]];
async function pagesOf(sourceId: string, pages: string[][]): Promise<PageText[]> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) { const p = doc.addPage([595, 842]); lines.forEach((l, i) => p.drawText(l, { x: 50, y: 790 - 20 * i, size: 10, font })); }
  return (await extractSourcePages({ name: `${sourceId}.pdf`, mimeType: "application/pdf", bytes: await doc.save() })).pages
    .map((p) => ({ ...p, sourceId }));
}
const Q = (text: string, anchor: string | null, page: number | null) => ({ text, anchor, page });
const step = (text: string, result: string, anchor: string, page: number) => ({ text, result: Q(result, anchor, page) });
const task = (key: string, label: string, procedure: string | null, lines: string[], page: number, o: Partial<ProcedureTaskReply> = {}): ProcedureTaskReply => ({
  key, label, procedure, variant: null, statement: lines.join("\n"), statementAnchor: lines[lines.length - 1].slice(3), statementPage: page, table: null, steps: [], final: null,
  interpretation: null, selfExplain: null, ...o,
});
const WHY = "Warum wird hier gepoolt?";
const T1A = task("T1", "Aufgabe 1a", "P1", [...S1, Q1A], 1, {
  variant: Q("gepoolt", "daher wird gepoolt", 1), steps: [step("Differenz", "D = 0,70", A.d, 1), step("Standardfehler", "SE = 0,42", A.se, 1), step("Prüfgröße", "t(28) = 1,67", A.t, 1)],
  final: Q("t(28) = 1,67", A.t, 1), interpretation: Q(A.i, A.i, 1), selfExplain: { question: WHY, anchor: A.why, page: 1 },
});
const T1B = task("T2", "Aufgabe 1b", "P1", [...S1, Q1B], 1, { steps: T1A.steps, final: T1A.final });
const T2A = task("T3", "Aufgabe 2a", "P2", [...S2, Q2A], 2, { steps: [step("Abweichung", "Abweichung = 12", A.dev, 2), step("z-Wert", "z = 0,80", A.z, 2)], final: Q("z = 0,80", A.z, 2), interpretation: Q(A.zi, A.zi, 2) });
const SE3 = step("Standardfehler", "SE = 0,85", A.se3, 3);
const T3A = task("T4", "Aufgabe 3a", "P3", [S3, Q3A], 2, { steps: [SE3], final: Q("SE = 0,85", A.se3, 3) });
const T3B = task("T5", "Aufgabe 3b", "P3", [S3, Q3B], 2, { steps: [SE3, step("Prüfgröße", "t(19) = 3,06", A.t3, 3)], final: Q("t(19) = 3,06", A.t3, 3) });
const TABLE = [["T", "df", "Sig. (2-seitig)"], ["2,35", "28", ",026"]];
const T4A = task("T6", "Aufgabe 4a", "P1", [S4, Q4A], 3, { table: TABLE, final: Q("p = .026", A.p, 4) });

async function pure() {
  const sheet = await pagesOf("sheet", SHEET), solution = await pagesOf("solution", SOLUTION);
  const ctx = { sheet, solution, whenFact: { id: "f-when", text: "Er vergleicht zwei Mittelwerte." }, procedureName: "der t-Test", language: "german" as const };
  const ok = (t: ProcedureTaskReply, c: ProcedureCheckContext = ctx) => { const r = checkProcedureTask(t, c); return r.ok ? r : null; };
  const why = (t: Partial<ProcedureTaskReply>) => { const r = checkProcedureTask({ ...T1A, ...t }, ctx); return r.ok ? "ok" : r.reason; };
  const r1 = ok(T1A), L1 = r1?.layout as ProcedureLayout;
  check("1a (t-test, 3 steps): anchors located; keys, variant, interpretation, why",
    !!L1 && [...L1.steps.flatMap((s) => s.result), ...L1.final].map((x) => `${x.id}:${x.label}=${x.value}${x.tolerance[0]}${x.page}`).join() === "s1.1:D=0.7l1,s2.1:SE=0.42l1,s3.1:t=1.67l1,f.1:t=1.67l1"
      && L1.variant === "gepoolt" && L1.interpretation?.text === A.i
      && L1.selfExplain?.kind === "reasoning" && L1.selfExplain.text === A.why && L1.selfExplainPrompt === WHY, r1);
  const r2 = ok(T2A), r3a = ok(T3A), r3b = ok(T3B), r4 = ok(T4A);
  check("2a (z), 3a, 3b (a's step first), 4a (output) pass", !!r2 && !!r3a && !!r3b && !!r4
    && r3b.layout.steps[0].result[0].value === 0.85 && r3a.layout.final[0].value === 0.85 && r4.layout.steps.length === 0 && r4.layout.final[0].value === 0.026);
  check("no or an unanchored SELF_EXPLAIN → „when“ fact + code's question; else none", r2?.layout.selfExplain?.kind === "fact" && same(r2.layout.selfExplain.factIds, ["f-when"])
    && r2.layout.selfExplainPrompt === "Warum passt hier der t-Test? Ein Satz." && ok(T2A, { ...ctx, whenFact: null })?.layout.selfExplain === null
    && ok({ ...T1A, selfExplain: { question: WHY, anchor: null, page: null } })?.layout.selfExplain?.kind === "fact");
  const at = (i: number, s: ReturnType<typeof step>) => T1A.steps.map((x, j) => (j === i ? s : x));
  check("a RESULT digit changed, an exponent → number", why({ steps: at(2, step("Prüfgröße", "t(28) = 1,76", A.t, 1)) }) === "number"
    && why({ final: Q("p = 1,2 · 10⁻⁴", A.t, 1) }) === "number");
  check("anchor cited [Q2], printed on Q1 → anchor", why({ steps: at(1, step("Standardfehler", "SE = 0,42", A.se, 2)) }) === "anchor");
  check("a number or word off the sheet, an anchor off [P] → statement", why({ statement: T1A.statement.replace("je 15", "je 16") }) === "statement"
    && why({ statement: `${T1A.statement}\nRechnen Sie schnell.` }) === "statement" && why({ statementPage: 2 }) === "statement");
  const cmp = step("Entscheidung", "t < 2,05", A.i, 1), kept = ok({ ...T1A, steps: [...T1A.steps, cmp] });
  check("a comparison-only step dropped, task kept", kept?.layout.steps.length === 3 && kept.warnings.some((w) => w.includes("STEP_4")));
  check("no numeric step or FINAL → steps", why({ steps: [cmp], final: null }) === "steps");
  check("one step, no FINAL → its keys as f.1", same(ok({ ...T1A, steps: [T1A.steps[2]], final: null })?.layout.final.map((x) => [x.id, x.value]), [["f.1", 1.67]]));
  const wordy = ok({ ...T1A, steps: at(1, step("Jetzt rechnen wir schnell den Standardfehler aus", "SE = 0,42", A.se, 1)) });
  check("a wordy step text → its anchor quote", wordy?.layout.steps[1].text === A.se && wordy.layout.steps[0].text === "Differenz");
  check("unlocated interpretation or VARIANT → none, task kept", ok({ ...T1A, interpretation: Q("Das ist signifikant.", "Das ist signifikant.", 1) })
    ?.layout.interpretation === null && ok({ ...T1A, variant: Q("Welch", "daher wird gepoolt", 2) })?.layout.variant === null);
  const keyQ = ok({ ...T1A, selfExplain: { question: "Warum ist t(28) = 1,67?", anchor: A.why, page: 1 } })?.layout;
  check("a question naming a key → its justification goes too: the „when“ fact (COR-06)", keyQ?.selfExplain?.kind === "fact" && keyQ.selfExplainPrompt === "Warum passt hier der t-Test? Ein Satz.");
  const many = Array.from({ length: 41 }, (_, i) => `x${i} = ${i}`).join("; "), pg = (text: string) => [{ sourceId: "x", page: 1, text, tableText: "", figureHeavy: false, textless: false }];
  const big = checkProcedureTask(task("T1", "A", "P1", ["a) Rechnen Sie."], 1, { final: Q(many, many, 1) }), { ...ctx, sheet: pg("a) Rechnen Sie."), solution: pg(many) });
  check("41 keys in one task → steps", !big.ok && big.reason === "steps");

  // §4 stages and drafts
  const D = { task: "sub", procedureId: "pr-1", conceptId: "c", lectureId: "l", semester: 1, subjectMain: "Statistik I", moduleCode: "M24", runId: "r", authorTaskId: "t", servedModel: "flash" };
  const d1 = procedureItemDrafts(L1, D), d2 = procedureItemDrafts(r2!.layout, D), d4 = procedureItemDrafts(r4!.layout, D);
  check("4 items for 3 steps, 3 for 2, 1 for output reading", same(d1.map((d) => [d.form, d.payload?.blankSteps ?? null]),
    [["worked", null], ["faded", 1], ["faded", 2], ["full", null]]) && same(d2.map((d) => d.form), ["worked", "faded", "full"]) && same(d4.map((d) => [d.form, d.payload?.table]), [["full", TABLE]]));
  check("pr:<task>:<stage>; lane, KIND, live, grounded, no format, author, prompt, model", same(d1.map((d) => d.dedupeKey), ["pr:sub:worked", "pr:sub:faded:1", "pr:sub:faded:2", "pr:sub:full"])
    && d1.every((d) => d.text === L1.statement && same([d.family, d.lane, d.cardKind, d.status, d.gradingMode, d.examFormat, d.authorRole, d.promptKey, d.servedModel],
      ["procedure", "procedure", "Procedure", "live", "grounded", null, "author_procedure", "concept_procedure_author", "flash"])));
  check("its unit; ONE secret, its self-explanation the worked item's (r2 DS14R2-02); task and label; the question on worked only",
    d1.every((d) => same(d.targets, { facts: [], sets: [], cores: [], procedures: ["pr-1"], edges: [], primary: { kind: "procedure", id: "pr-1" } })
      && js(d.secret) === js(d.form === "worked" ? d1[0].secret : { ...d1[0].secret, selfExplain: null }) && !!L1.selfExplain
      && d.payload?.task === "sub" && d.payload.label === "Aufgabe 1a" && (d.form === "worked") === (d.payload.selfExplain === WHY)));
  const shown = ok(T1B);
  check("„Zeigen Sie, dass t(28) = 1,67“ → worked only", same(shown && procedureStages(shown.layout), [{ stage: "worked", blank: null }]));
  check("askedKeysOf: worked none, faded the last 1 or 2 steps, full FINAL", same([askedKeysOf(L1, "worked", null), askedKeysOf(L1, "faded", 1),
    askedKeysOf(L1, "faded", 2), askedKeysOf(L1, "full", null)].map((ks) => ks.map((x) => x.id)), [[], ["s3.1"], ["s2.1", "s3.1"], ["f.1"]]));
  const taken = new Set<string>(), key = (label: string, tk: string, sem = 1) => subTaskKeyOf("0123456789abcdef0123", sem, "Statistik I", label, tk, taken);
  const sub = key("Aufgabe 2b)", "T4");
  taken.add(sub);
  check("sub-task key sha:module:label; a repeat + „:T<n>“; no label → TASK key; module-scoped",
    /^0123456789abcdef:[0-9a-z]+:aufgabe2b$/.test(sub) && key("Aufgabe 2b", "T7") === `${sub}:T7` && key(" ", "T9").endsWith(":T9") && !key("Aufgabe 2b", "T4", 2).startsWith(sub), sub);
  return { sheet, solution, drafts: [...d1, ...d2, ...d4] };
}

async function dbTests(world: Awaited<ReturnType<typeof openWorld>>, p: Awaited<ReturnType<typeof pure>>) {
  const { prisma } = world;
  const [{ procedureKeysOf }, { procedureReducer }, { createRun, readRun }, { sheetStart }, { readTask }, { berlinDateOfDay }, { dayOfIso }] = await Promise.all([
    import("../src/lib/concepts/concept-item-views"), import("../src/lib/team/team-procedure-reducers"), import("../src/lib/concepts/concept-team-runs"),
    import("../src/lib/concepts/concept-team-dag"), import("../src/lib/concepts/concept-team-queue"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-calendar")]);
  check("askedKeysOf = procedureKeysOf on every draft", p.drafts.every((d) => same(procedureKeysOf(d.secret as never, d.form ?? null, d.payload ?? {}),
    askedKeysOf(d.secret as never, d.form as "faded", (d.payload?.blankSteps as 1 | 2 | undefined) ?? null))));

  // §5 the reducer
  const T = dayOfIso("2026-11-02"), at = (day: number) => new Date(berlinDateOfDay(day).getTime() + 36e6), MOD = { semester: 1, subjectMain: "Statistik I" };
  let seq = 0;
  const userId = await world.mkUser();
  const lectureOf = (u: string, day: number, moduleCode = "") => prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...MOD, moduleCode, title: "VL", lane: "team", createdAt: at(day) } });
  const lecture = await lectureOf(userId, T - 20);
  const concept = (name: string, tier: string, o: { userId?: string; lectureId?: string; moduleCode?: string } = {}) => prisma.concept.create({
    data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Procedure", tier, ...o } });
  const [c1, c2, c3] = [await concept("t-Test", "T1"), await concept("z-Standardisierung", "T2"), await concept("Einstichproben-t-Test", "T3")];
  const p1 = await prisma.conceptProcedure.create({ data: { userId, conceptId: c1.id, handle: "P1" } });
  await prisma.conceptMemory.create({ data: { userId, conceptId: c1.id, lectureId: lecture.id, ...MOD, unitKind: "procedure", unitId: p1.id, tier: "T1", stage: 2,
    ladderDueDate: berlinDateOfDay(T + 3), nextReviewDate: berlinDateOfDay(T + 3) } });
  const source = async (uploadId: string, kind: string, pages: PageText[], sha256: string) => (await prisma.conceptSource.create({ data: {
    userId, uploadId, ordinal: 0, kind, name: kind, mimeType: "application/pdf", format: "pdf", pageCount: pages.length, ...MOD, sha256,
    pages: { create: pages.map((pg) => ({ userId, page: pg.page, title: pg.title ?? "", text: pg.text, tableText: pg.tableText })) } } })).id;
  /** A sheet run as the stream and the composer leave it. */
  const sheetRun = async (limit: number | null = null, keyMap: Record<string, string> = { P1: c1.id, P2: c2.id, P3: c3.id }) => {
    const jobId = `job-${++seq}`, sheetSourceId = await source(jobId, "sheet", p.sheet, "5ac0ffee5ac0ffee5ac0"), solutionSourceId = await source(jobId, "solution", p.solution, `s${seq}`);
    const { run } = await createRun({ userId, kind: "sheet", jobId, subjectMain: MOD.subjectMain },
      sheetStart({ sheetSourceId, solutionSourceId, moduleCode: "M24", procedureIds: Object.values(keyMap), ...(limit ? { limit } : {}) }), at(T));
    const { id } = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, role: "author_procedure" } });
    await prisma.conceptTask.update({ where: { id }, data: { keyMap: js(keyMap) } });
    const ctx = async () => ({ userId, language: "german" as const, now: at(T), run: (await readRun(run.id))!, served: null, taskId: id, warn: () => {} });
    return {
      run, taskId: id, solutionSourceId, reduce: async (tasks: ProcedureTaskReply[], none: string | null = null) => procedureReducer.reduce(await ctx(), (await readTask(id)) as never, { tasks, none }),
      failed: async () => procedureReducer.onFailed!(await ctx(), (await readTask(id)) as never), summary: async () => JSON.parse((await prisma.conceptRun.findUniqueOrThrow({ where: { id: run.id } })).summary),
    };
  };
  const T4B = { ...T4A, key: "T7", label: "4b", table: [TABLE[1]] };
  const REPLY = [T1A, T1B, T2A, T3A, T3B, T4A, T4B, { ...T2A, key: "T8", label: "Aufgabe 9", procedure: "P9" }, { ...T3A, key: "T9", label: "Aufgabe 10" }];
  const count = () => prisma.conceptItem.count({ where: { userId } });
  const r1 = await sheetRun(8), out1 = await r1.reduce(REPLY), s1 = (await r1.summary()).sheet;
  const items = await prisma.conceptItem.findMany({ where: { userId } }), procs = await prisma.conceptProcedure.findMany({ where: { userId } });
  const rows = await prisma.conceptMemory.findMany({ where: { userId, unitKind: "procedure" } }), unitOf = (c: { id: string }) => procs.find((x) => x.conceptId === c.id)!;
  check("14 live items of 7 tasks; P9 no_procedure; past LIMIT limit", out1.status === "done" && items.length === 14 && items.every((i) => i.status === "live")
    && same([s1.tasks, s1.taken, s1.items, s1.kept, s1.units, s1.none], [9, 7, 14, 0, 3, null])
    && same(s1.skipped, [{ task: "T8", label: "Aufgabe 9", reason: "no_procedure" }, { task: "T9", label: "Aufgabe 10", reason: "limit" }]), [out1, s1]);
  check("P1 reused; P2, P3 created and introduced (module code, P3 T3); firstDue",
    procs.length === 3 && unitOf(c1).id === p1.id && unitOf(c2).builtBy === r1.taskId && unitOf(c3).handle === "P1" && rows.length === 3
      && rows.find((r) => r.unitId === p1.id)?.stage === 2 && rows.find((r) => r.unitId === unitOf(c3).id)?.tier === "T3"
      && rows.filter((r) => r.unitId !== p1.id).every((r) => r.moduleCode === "S:statistik-i" && r.lectureId === lecture.id)
      && s1.firstDue === rows.map((r) => r.nextReviewDate!.toISOString()).sort()[0], s1.firstDue);
  const outputs = items.filter((i) => i.text === T4A.statement), taskOf = (i: { payload: string }) => JSON.parse(i.payload).task;
  check("equal statements, other labels/tables → two sub-tasks; one p read off → one group", new Set(outputs.map(taskOf)).size === 2
    && new Set(outputs.map((i) => subTaskOf(i.payload, i.id))).size === 1);
  const again = await r1.reduce(REPLY);
  check("same task again: nothing new, own rows still built", (await count()) === 14 && (await r1.summary()).sheet.items === 14 && again.commits?.kept === 0);
  const r2 = await sheetRun();
  await r2.reduce([{ ...T2A, statement: Q2A }, T3A]);
  const s2 = (await r2.summary()).sheet;
  check("same sheet again (a statement reworded) → kept", same([s2.items, s2.kept, s2.taken], [0, 4, 2]) && (await count()) === 14, s2);
  const r3 = await sheetRun(), none = await r3.reduce([], "Nichts gedruckt."), s3 = (await r3.summary()).sheet;
  check("NONE → tasks 0, its reason, degraded", none.status === "degraded" && s3.tasks === 0 && s3.units === 0 && s3.none === "Nichts gedruckt.");
  const r4 = await sheetRun();
  await prisma.conceptSource.delete({ where: { id: r4.solutionSourceId } });
  check("a gone Musterlösung → degraded, no task", (await r4.reduce([T2A])).status === "degraded" && (await r4.summary()).sheet.tasks === 0);
  const r5 = await sheetRun(), setSummary = (v: unknown) => prisma.conceptRun.update({ where: { id: r5.run.id }, data: { summary: js(v) } });
  await setSummary({ textPages: 7 });
  const f1 = await r5.failed(), sum1 = await r5.summary();
  await setSummary({ ...sum1, sheet: { ...sum1.sheet, tasks: 5 } });
  await r5.failed();
  check("onFailed: a failed summary once, other keys kept", f1.status === "degraded" && sum1.textPages === 7 && sum1.sheet.failed === true
    && sum1.sheet.tasks === 0 && (await r5.summary()).sheet.tasks === 5);
  const c4 = await concept("Zweistichproben-z-Test", "T2");
  const proc = prisma.conceptProcedure as unknown as { create: (a: { data: { conceptId: string } }) => Promise<unknown> }, create = proc.create;
  let raced = 0;
  proc.create = async (a) => { if (a.data.conceptId === c4.id && !raced++) await create({ data: { userId, conceptId: c4.id, handle: "P1" } } as never); return create(a); };
  const r6 = await sheetRun(null, { P1: c4.id });
  try { await r6.reduce([{ ...T2A, label: "Aufgabe 2 (z-Test)", procedure: "P1" }]); } finally { proc.create = create; }
  const c4p = await prisma.conceptProcedure.findMany({ where: { conceptId: c4.id } });
  check("a P2002 race on P1 → the winner reused, one active procedure, its items", raced === 1
    && c4p.length === 1 && c4p[0].builtBy === null && (await prisma.conceptItem.count({ where: { userId, targets: { contains: c4p[0].id } } })) === 3);

  // the keyMap's filters (RQ-01): a merged-away concept, another KIND, another module (semester; r2 RQ14R2-01: subject) map onto nothing
  const [gone, def, far, other] = [await concept("Welch-Test", "T2"), await concept("Varianz", "T1"), await concept("Chi²-Test", "T1"), await concept("Kruskal-Wallis-Test", "T1")];
  await prisma.concept.update({ where: { id: gone.id }, data: { mergedIntoId: c1.id } });
  await prisma.concept.update({ where: { id: def.id }, data: { cardKind: "Definition" } });
  await prisma.concept.update({ where: { id: far.id }, data: { semester: 2 } });
  await prisma.concept.update({ where: { id: other.id }, data: { subjectMain: "Statistik II" } });
  const before = await count(), r7 = await sheetRun(null, { P1: gone.id, P2: def.id, P3: far.id, P4: other.id }), three = [gone.id, def.id, far.id, other.id];
  await r7.reduce([{ ...T2A, procedure: "P1" }, { ...T3A, procedure: "P2" }, { ...T1A, procedure: "P3" }, { ...T4A, procedure: "P4" }]);
  const s7 = (await r7.summary()).sheet;
  check("merged, another KIND, another semester or subject → no_procedure ×4; no unit, row or item", same(s7.skipped.map((x: { reason: string }) => x.reason), Array(4).fill("no_procedure"))
    && (await prisma.conceptProcedure.count({ where: { conceptId: { in: three } } })) + (await prisma.conceptMemory.count({ where: { conceptId: { in: three } } })) === 0
    && (await count()) === before, s7);
  // RQ-05: code's self-explanation takes the „when“ fact verified first, before an earlier anchored one
  const c5 = await concept("Gepaarter t-Test", "T1");
  const fact = (handle: string, ordinal: number, status: string) => prisma.conceptFact.create({ data: { userId, conceptId: c5.id, lectureId: lecture.id, handle, ordinal,
    type: "definition", facet: "when", subject: "gepaarter t-Test", text: `${handle}: zwei abhängige Messungen`, anchor: "zwei abhängige Messungen", page: 1, status } });
  await fact("F1", 0, "anchored");
  const verified = await fact("F2", 1, "verified");
  await (await sheetRun(null, { P1: c5.id })).reduce([{ ...T2A, label: "Aufgabe 2 (gepaart)", procedure: "P1" }]);
  const c5Items = await prisma.conceptItem.findMany({ where: { userId, conceptId: c5.id } });
  check("…its worked item's secret cites the verified „when“ fact, faded and full none (r2 DS14R2-02)", c5Items.length === 3
    && c5Items.every((i) => same(JSON.parse(i.secret).selfExplain?.factIds, i.form === "worked" ? [verified.id] : undefined)), c5Items.map((i) => i.secret));

  // §6 text pins
  for (const file of ["src/lib/concepts/concept-procedure.ts", "src/lib/concepts/concept-procedure-numbers.ts", "src/lib/team/team-procedure-reducers.ts"]) {
    const src = fs.readFileSync(file, "utf8");
    const dates = [...src.matchAll(/\b(ladderDueDate|nextReviewDate|lastReviewAt|windowDay|pullDay|lastServedAt)\s*:\s*([^,}\n]+)/g)].map((m) => m[2].trim());
    check(`${file}: no $transaction, no date written`, !src.includes("$transaction")
      && dates.every((v) => v === "true" || /^"(asc|desc)"$/.test(v) || /^\{\s*(lt|lte|gt|gte|not)\b/.test(v)), dates);
  }
}

async function main() {
  const p = await pure();
  const world = await openWorld("concept-procedure");
  try { await dbTests(world, p); } finally { await world.prisma.$disconnect().catch(() => {}); world.close(); }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure.ts): all checks passed");
}
main().catch((err) => { console.error(err); process.exit(1); });
