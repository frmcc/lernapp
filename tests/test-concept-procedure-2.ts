// @suite conceptprocedure
/**
 * P14 — serving Übungsblatt items (book §5.3.1, §5.3.2, §5.4.8, §6.4, D60; spec G): the sub-task rotation, an open mock's
 * hold (SK-07), HEAD's order without sub-tasks (SK-20), the bank, the served stages, SK-01's masks. Pure, then a throwaway
 * SQLite (team-upload-harness.ts › openWorld). Statistics only. More pins: -9, -10.
 */
// SECTIONS (grep "// §"): §1 rotation · §2 held block · §3 the bank · §4 served stages · §5 the open mocks' hold · §6 the day plan and a sitting

import { selectItemForUnit, type BankItem, type SelectUnit } from "../src/lib/concepts/concept-item-select";
import type { ItemSecret, NumberKey } from "../src/lib/concepts/concept-item-types";
import { namesKeyValue } from "../src/lib/concepts/concept-procedure-keys";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);

type Stage = "worked" | "faded" | "full";
type Part = "w" | "f1" | "f2" | "full";
const PU: SelectUnit = { kind: "procedure", id: "P-t", conceptId: "C-t", lastFamily: null, weakMembers: [], hypercorrection: false, productionSuccesses: 0, unsuitableForms: [], deepRejections: 0 };
const it = (id: string, form: Stage, o: Partial<BankItem> = {}): BankItem => ({ id, family: "procedure", status: "live", holdout: false, depth: null, form, exposures: 0, lastServedDay: null, ...o });
/** Sub-task `t`'s four stages. */
const four = (t: string, o: Partial<Record<Part, Partial<BankItem>>> = {}): BankItem[] => [
  it(`${t}-w`, "worked", { subTask: t, blank: null, ...o.w }), it(`${t}-f1`, "faded", { subTask: t, blank: 1, ...o.f1 }),
  it(`${t}-f2`, "faded", { subTask: t, blank: 2, ...o.f2 }), it(`${t}-full`, "full", { subTask: t, blank: null, ...o.full }),
];
const pick = (stage: Stage, bank: readonly BankItem[], today?: number): unknown => {
  const s = selectItemForUnit(PU, { kind: "procedure", stage }, bank, today === undefined ? {} : { today });
  return "itemId" in s ? s.itemId : s.need;
};
const need = (stage: Stage) => ({ kind: "procedure", procedureId: "P-t", stage });
const at = (day: number, exposures = 1) => ({ exposures, lastServedDay: day });
const HOLD = { status: "holdout", holdout: true } as const;
const two = (a: number, b: number, ea = 1, eb = 1) => [...four("A", { w: at(a, ea) }), ...four("B", { w: at(b, eb) })];
const B4 = four("B"), A100 = [...four("A", { w: at(100) }), ...B4];
const bf = (id: string, o: Partial<BankItem> = {}) => it(id, "faded", { subTask: "B", blank: 1, ...o });

// §1 rotation
console.log("§1 the re-solve rotation (spec G, D60)");
check("5 days after A's worked serve, faded → B's faded:1 (item by item, as before P14: A's)",
  pick("faded", A100, 105) === "B-f1" && pick("faded", A100.map((i) => ({ ...i, subTask: undefined })), 105) === "A-f1");
check("15 days after both (same exposures) → the older; none fresh → the longest unseen",
  pick("faded", two(100, 103), 118) === "A-f1" && pick("faded", two(103, 100), 118) === "B-f1" && pick("faded", two(100, 103, 5, 1), 110) === "A-f1" && pick("faded", two(103, 100, 1, 5), 110) === "B-f1");
check("unseen 14 days is fresh: A (1 exposure) beats a staler B (3) on day 118, not 117",
  pick("faded", two(104, 90, 1, 3), 117) === "B-f1" && pick("faded", two(104, 90, 1, 3), 118) === "A-f1");
check("exposures sum over a sub-task: B (1) before A (worked 1 + faded:1 1)", pick("full", [...four("A", { w: at(50), f1: at(50) }), ...four("B", { w: at(50) })], 100) === "B-full");
check("the last serve spans every status: a held-out full or a retired faded:1 rests A",
  pick("worked", [...four("A", { full: { ...HOLD, ...at(100) } }), ...B4], 105) === "B-w" && pick("faded", [...four("A", { f1: { status: "retired", ...at(100) } }), ...B4], 105) === "B-f1"
  && pick("worked", [...four("A", { full: HOLD }), ...B4], 105) === "A-w");
check("inside: blank none < 1 < 2 (faded:2 once faded:1 was served), the oldest serve, id",
  pick("faded", B4, 100) === "B-f1" && pick("faded", four("B", { f1: at(80) }), 100) === "B-f2" && pick("faded", [...B4, bf("B-f0", { blank: null })], 100) === "B-f0"
  && pick("faded", [bf("B-f1", at(80)), bf("B-f1b", at(70))], 100) === "B-f1b" && pick("faded", [bf("B-y"), bf("B-x")], 100) === "B-x");
check("no today: all fresh (A's 1 exposure over B's 2); none live at the stage → the nearest (SPEC14-02); none at all → the need",
  pick("worked", two(100, 50, 1, 2)) === "A-w" && pick("worked", two(100, 50, 1, 2), 105) === "B-w" && pick("full", four("A").filter((i) => i.form !== "full"), 100) === "A-f1"
  && eq(pick("full", [], 100), need("full")));
check("SK-20: singletons by HEAD's best — 3 exposures / 30 days vs 1 / 15 days", pick("faded", [it("X", "faded", at(70, 3)), it("Y", "faded", at(85, 1))], 100) === "Y");
// SK-20 (HEAD's pick without sub-tasks, 400 seeded banks): tests/test-concept-procedure-9.ts

// §2 held block
console.log("§2 an open mock's hold (SK-07)");
const heldA = four("A", { full: { ...HOLD, heldOpen: true } }), freeA = four("A", { full: HOLD }), busyB = four("B", { w: at(60, 2) });
check("A's full item held by an open mock blocks A's worked and faded", pick("worked", [...heldA, ...busyB], 100) === "B-w" && pick("faded", [...heldA, ...busyB], 100) === "B-f1");
check("counter-case: released → A serves", pick("worked", [...freeA, ...busyB], 100) === "A-w" && pick("faded", [...freeA, ...busyB], 100) === "A-f1");
check("a held live item blocks its sub-task too; held alone → the need",
  pick("faded", [...four("A", { f2: { heldOpen: true } }), ...busyB], 100) === "B-f1" && eq(pick("faded", heldA, 100), need("faded")));
check("a hold without a sub-task blocks that item alone", pick("faded", [it("X", "faded", { heldOpen: true }), it("Y", "faded", at(99, 3))], 100) === "Y");

/* ── the database ── */

type ProcSecret = Extract<ItemSecret, { family: "procedure" }>;
const nk = (id: string, label: string, value: number, decimals: number, anchor = ""): NumberKey =>
  ({ id, label, value, decimals, unit: null, tolerance: decimals >= 1 ? "last_digit" : "exact", anchor, page: 2 });
const step = (n: number, text: string, result: NumberKey[]) => ({ id: `s${n}`, text, result });
const dez = (v: number, d: number) => v.toFixed(d).replace(".", ",");
type TTest = { n: number; g: [string, string]; m: [number, number]; s: [number, number]; se: number; t: number };
/** A t-test as the Musterlösung prints it: df, D, SE, t, FINAL „t(df) = …“. */
function tTest(x: TTest, why: boolean): ProcSecret {
  const df = 2 * x.n - 2, d = Math.round((x.m[0] - x.m[1]) * 10) / 10, diff = `${dez(x.m[0], 1)} − ${dez(x.m[1], 1)}`;
  const texts = [`Freiheitsgrade df = ${x.n} + ${x.n} − 2 = ${df}`, `Mittelwertsdifferenz D = ${diff} = ${dez(d, 1)}`,
    `Standardfehler SE = √(${dez(x.s[0], 1)}²/${x.n} + ${dez(x.s[1], 1)}²/${x.n}) = ${dez(x.se, 2)}`, `t = (${diff})/${dez(x.se, 2)} = ${dez(x.t, 2)}`];
  const keys = [nk("s1.1", "df", df, 0), nk("s2.1", "D", d, 1), nk("s3.1", "SE", x.se, 2), nk("s4.1", "t", x.t, 2)];
  const el = (text: string) => (why ? { id: "E1", text, factIds: [], core: true, kind: "reasoning" as const } : null);
  return { family: "procedure", procedure: "t-Test", variant: null, steps: texts.map((text, i) => step(i + 1, text, [{ ...keys[i], anchor: text }])),
    final: [{ ...keys[3], id: "f.1", anchor: `t(${df}) = ${dez(x.t, 2)}` }], interpretation: el("Der Unterschied ist signifikant."), selfExplain: el("t misst D in Standardfehlern.") };
}
const T: Record<"A" | "B", TTest> = {
  A: { n: 15, g: ["A", "B"], m: [4.5, 3.2], s: [1.6, 1.4], se: 0.55, t: 2.36 }, B: { n: 12, g: ["C", "D"], m: [7.2, 5.6], s: [2.1, 1.9], se: 0.82, t: 1.95 },
};
const SECRET = { A: tTest(T.A, true), B: tTest(T.B, false) };
const textOf = (x: TTest) => `Je ${x.n} Personen pro Gruppe. Gruppe ${x.g[0]}: M = ${dez(x.m[0], 1)} (s = ${dez(x.s[0], 1)}), Gruppe ${x.g[1]}: M = ${dez(x.m[1], 1)} `
  + `(s = ${dez(x.s[1], 1)}). Berechnen Sie den t-Wert für unabhängige Stichproben.`;
const tableOf = (x: TTest) => [["Gruppe", "n", "M", "s"], ...[0, 1].map((i) => [x.g[i], String(x.n), dez(x.m[i], 1), dez(x.s[i], 1)])];
const TASK = { A: "5d41402abc4b2a76:1k2f9qz:aufgabe2b", B: "5d41402abc4b2a76:1k2f9qz:aufgabe3a" };
const WHY = "Warum wird die Mittelwertsdifferenz durch den Standardfehler geteilt?";
const PARTS = [["w", "worked", "worked", null], ["f1", "faded", "faded:1", 1], ["f2", "faded", "faded:2", 2], ["full", "full", "full", null]] as const;
const MOD = { semester: 1, subjectMain: "Statistik II", moduleCode: "M5" };
const NOW = new Date("2026-11-18T09:00:00Z");   // a Wednesday of the winter term, 10:00 in Berlin
const strings = (x: unknown): string[] => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === "object" ? Object.values(x).flatMap(strings) : []);

async function main() {
  const W = await openWorld("concept-procedure-2-test");
  const { prisma } = W;
  try {
    const { berlinDateOfDay, studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const { ITEM_SELECT, unitBanks } = await import("../src/lib/concepts/concept-items-store");
    const { procedureKeysOf, serveItemView } = await import("../src/lib/concepts/concept-item-views");
    const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
    const { planInputFor } = await import("../src/lib/concepts/concept-plan-candidates");
    const { startMock } = await import("../src/lib/concepts/concept-mock-store");
    const { submitMock } = await import("../src/lib/concepts/concept-mock-submit");
    const today = studyDayNumber(NOW), due = berlinDateOfDay(today);
    // a lecture, its concept and one unit due today (a new procedure P1 without unitId)
    async function unitOf(userId: string, title: string, name: string, kind: string, unitKind: string, unitId?: string) {
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${title}`, ...MOD, title, lane: "team", status: "ready", buildState: "ready" } });
      const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: "K1", name, rank: "A", card: "{}", lane: "team", cardKind: kind, tier: "T1" } });
      const id = unitId ?? (await prisma.conceptProcedure.create({ data: { userId, conceptId: concept.id, handle: "P1", stage: 2 } })).id;
      await prisma.conceptMemory.create({ data: { userId, conceptId: concept.id, lectureId: lecture.id, ...MOD, unitKind, unitId: id, tier: "T1", phase: "review", stage: 2, reps: 2, ladderDueDate: due, nextReviewDate: due } });
      return { lecture: lecture.id, concept: concept.id, id };
    }
    // his module: procedure P1 (stage 2, due today), sub-tasks A and B × 4 stages, a pre-P14 faded item
    async function world(userId: string) {
      const { lecture, concept, id: proc } = await unitOf(userId, `Mittelwerte-${userId}`, "t-Test für unabhängige Stichproben", "Procedure", "procedure");
      const base = { userId, ...MOD, lectureId: lecture, conceptId: concept, family: "procedure", lane: "procedure", cardKind: "Procedure", status: "live", authorRole: "author_procedure",
        targets: js({ facts: [], sets: [], cores: [], procedures: [proc], edges: [], primary: { kind: "procedure", id: proc } }) };
      const ids: Record<string, string> = {};
      for (const t of ["A", "B"] as const) {
        for (const [part, form, key, blank] of PARTS) {
          const payload = { task: TASK[t], label: `Aufgabe ${t === "A" ? "2b" : "3a"}`, ...(blank ? { blankSteps: blank } : {}), table: tableOf(T[t]), ...(part === "w" && t === "A" ? { selfExplain: WHY } : {}) };
          ids[`${t}-${part}`] = (await prisma.conceptItem.create({ data: { ...base, form, text: textOf(T[t]), payload: js(payload), secret: js(SECRET[t]), dedupeKey: `pr:${TASK[t]}:${key}` } })).id;
        }
      }
      ids.legacy = (await prisma.conceptItem.create({ data: { ...base, form: "faded", text: textOf(T.B), secret: js(SECRET.B), dedupeKey: "legacy:faded" } })).id;
      return { concept, proc, ids };
    }
    const u1 = await W.mkUser();
    const w1 = await world(u1);
    const I = w1.ids;
    // u3: a fact unit „Varianz“ whose cue a ready mock holds out (§5), and no procedure yet
    const u3 = await W.mkUser();
    const v3 = await unitOf(u3, "Streuungsmaße", "Varianz", "Definition", "fact", "F-var");
    const cue3 = (await prisma.conceptItem.create({ data: { userId: u3, ...MOD, lectureId: v3.lecture, conceptId: v3.concept, ...HOLD, family: "reverse_cue", lane: "breadth",
      text: "Wie heißt das Streuungsmaß?", dedupeKey: "q:1:F-var", targets: js({ facts: ["F-var"], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: "F-var" } }),
      secret: js({ family: "reverse_cue", key: { label: "Varianz", ownerId: "F-var", slotType: "term", accept: [{ form: "Varianz", origin: "key" }], pending: [] } }) } })).id;

    // §3 the bank
    console.log("§3 the bank's sub-task fields (unitBanks)");
    const banks = await unitBanks(u1, [{ kind: "procedure", id: w1.proc, conceptId: w1.concept }]), b3 = await unitBanks(u3, [{ kind: "fact", id: "F-var", conceptId: v3.concept }]);
    const pb = banks.get(`procedure:${w1.proc}`)?.bank ?? [];
    const sub = (k: string) => { const b = pb.find((x) => x.id === I[k]); return b ? [b.subTask, b.blank] : null; };
    check("each stage carries payload.task; faded:1 / faded:2 their blank",
      (["A", "B"] as const).every((t) => eq(PARTS.map(([p]) => sub(`${t}-${p}`)), [[TASK[t], null], [TASK[t], 1], [TASK[t], 2], [TASK[t], null]])));
    check("a pre-P14 item without payload: its own sub-task, no blank", eq(sub("legacy"), [I.legacy, null]));
    check("a procedure entry: HEAD's fields + subTask, blank (no heldOpen)",
      eq(pb.find((x) => x.id === I["A-f1"]), { id: I["A-f1"], family: "procedure", status: "live", holdout: false, depth: null, form: "faded", exposures: 0, lastServedDay: null,
        targetId: w1.proc, examFormat: null, subTask: TASK.A, blank: 1 }));
    check("a reverse cue's entry is byte-equal to HEAD's shape",
      js(b3.get("fact:F-var")?.bank) === js([{ id: cue3, family: "reverse_cue", status: "holdout", holdout: true, depth: null, form: null, exposures: 0, lastServedDay: null, targetId: "F-var", examFormat: null }]));

    // §4 served stages
    console.log("§4 the served stages (serveItemView)");
    const rowsById = new Map((await prisma.conceptItem.findMany({ where: { userId: u1 }, select: ITEM_SELECT })).map((r) => [r.id, r]));
    const row = (k: string) => rowsById.get(I[k]) as NonNullable<ReturnType<typeof rowsById.get>>;
    type Lang = "german" | "english";
    const serve = (r: ReturnType<typeof row>, mode: "study" | "mock" = "study", language: Lang = "german") => serveItemView(r, {
      language, mode, lecture: null, conceptName: "t-Test", exposures: 0, intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 180 });
    const proc = (k: string, language: Lang = "german") => serve(row(k), "study", language).procedure;
    const SHOWN = ["df = 28", "D = 1,3", "SE = 0,55", "t = 2,36"];
    const shown = (n: number) => ({ id: `s${n}`, text: SECRET.A.steps[n - 1].text, shown: SHOWN[n - 1], blank: false });
    const blankStep = (n: number, text: string) => ({ id: `s${n}`, text, shown: null, blank: true });
    const field = (key: string, label: string, step: number | null) => ({ key, label, unit: null, step });
    const ASK = "Was bedeutet das Ergebnis? Ein Satz.", WHY_CODE = "Erkläre in einem Satz, warum der letzte Schritt so gerechnet wird.";
    const view = (stage: Stage, steps: unknown[], fields: unknown[], selfExplain: string | null, interpretation: string | null) =>
      ({ stage, steps, fields, table: tableOf(T.A), selfExplain, interpretation });
    check("worked: all steps shown, no field, the author's „Warum …?“", eq(proc("A-w"), view("worked", [1, 2, 3, 4].map(shown), [], WHY, null)));
    check("faded:1: step 4 blank with its field, the line; „t = (4,5 − 3,2)/0,55 = 2,36“ → „t berechnen“",
      eq(proc("A-f1"), view("faded", [shown(1), shown(2), shown(3), blankStep(4, "t berechnen")], [field("s4.1", "t", 4)], null, ASK)));
    check("faded:2: steps 3, 4 blank, a field under each, both masked",
      eq(proc("A-f2"), view("faded", [shown(1), shown(2), blankStep(3, "SE berechnen"), blankStep(4, "t berechnen")], [field("s3.1", "SE", 3), field("s4.1", "t", 4)], null, ASK)));
    check("full: no steps, the FINAL field (step null), the line", eq(proc("A-full"), view("full", [], [field("f.1", "t", null)], null, ASK)));
    check("no interpretation → no line; worked without selfExplain (or a blank question) → code's line",
      ["B-f1", "B-f2", "B-full", "B-w"].every((k) => proc(k)?.interpretation === null) && proc("B-w")?.selfExplain === WHY_CODE
      && serve({ ...row("A-w"), payload: js({ task: TASK.A, label: "Aufgabe 2b", selfExplain: "  " }) }).procedure?.selfExplain === WHY_CODE);
    check("English: the lines, decimal points", proc("A-f2", "english")?.steps[1].shown === "D = 1.3" && proc("A-f2", "english")?.interpretation === "What does the result mean? One sentence."
      && proc("B-w", "english")?.selfExplain === "Explain in one sentence why the last step is computed this way.");
    const conf = (k: string, mode: "study" | "mock") => serve(row(k), mode).confidenceMode;
    check("confidence: three for full in study, else none (any mock); numeric, by the AI",
      conf("A-full", "study") === "three" && ["A-w", "A-f1", "A-f2"].every((k) => conf(k, "study") === "none") && PARTS.every(([p]) => conf(`A-${p}`, "mock") === "none")
      && serve(row("A-f1")).answerMode === "numeric" && serve(row("A-f1")).gradedBy === "flash");
    const asked = (k: string) => procedureKeysOf(SECRET[k[0] as "A"], row(k).form, JSON.parse(row(k).payload));
    const leaks = (k: string, mode: "study" | "mock" = "study") => strings(serve(row(k), mode)).filter((s) => namesKeyValue(s, asked(k)));
    check("the leak pin: no string of a faded or full view names an asked number (raw step texts do)",
      ["A-f1", "A-f2", "A-full", "B-f1", "B-f2", "B-full"].every((k) => asked(k).length > 0 && !leaks(k).length && !leaks(k, "mock").length)
      && namesKeyValue(SECRET.A.steps[3].text, asked("A-f1")) && namesKeyValue(SECRET.A.steps[2].text, asked("A-f2")));
    check("the worked view shows them all",
      (["A", "B"] as const).every((t) => [...SECRET[t].steps.flatMap((s) => s.result), ...SECRET[t].final].every((k) => strings(serve(row(`${t}-w`))).some((s) => namesKeyValue(s, [k])))));
    check("procedureKeysOf reads blankSteps as at HEAD (slice): 0, 5, 1.5, \"2\"; an unknown form is full",
      eq([0, 5, 1.5, "2"].map((b) => procedureKeysOf(SECRET.A, "faded", { blankSteps: b }).map((k) => k.id)), [[], ["s1.1", "s2.1", "s3.1", "s4.1"], ["s3.1", "s4.1"], ["s4.1"]])
      && eq(procedureKeysOf(SECRET.A, "x", {}), SECRET.A.final));
    // a shown step naming an asked key; two keys in one step; a keyless step (no sheet builds one)
    const V: ProcSecret = { ...SECRET.B, procedure: "Stichprobenvarianz", steps: [step(1, "Quadratsumme QS = 24; geteilt durch n − 1 = 4 ergibt sich s² = 6", [nk("s1.1", "QS", 24, 0)]),
      step(2, "s² = 24/4 = 6", [nk("s2.1", "s²", 6, 0)]), step(3, "s = √6 = 2,45", [nk("s3.1", "s", 2.45, 2)])], final: [nk("f.1", "s", 2.45, 2)] };
    const asV = (secret: ProcSecret, blankSteps: 1 | 2, language: Lang = "german") =>
      serve({ ...row("A-f1"), secret: js(secret), payload: js({ task: "v", label: "Aufgabe 1", blankSteps }) }, "study", language).procedure;
    const vText = (secret: ProcSecret, blankSteps: 1 | 2, language: Lang = "german") => asV(secret, blankSteps, language)?.steps.map((s) => s.text);
    check("SK-01 on a shown step: faded:2 asks s² = 6 → step 1 „QS berechnen“ (faded:1 keeps it)",
      eq(vText(V, 2), ["QS berechnen", "s² berechnen", "s berechnen"]) && asV(V, 2)?.steps[0].shown === "QS = 24" && eq(vText(V, 1), [V.steps[0].text, V.steps[1].text, "s berechnen"])
      && eq(vText(V, 2, "english"), ["Compute QS", "Compute s²", "Compute s"]));
    const V2: ProcSecret = { ...V, steps: [V.steps[0], step(2, "s² = 24/4 = 6; s = √6 = 2,45", [nk("s2.1", "s²", 6, 0), nk("s2.2", "s", 2.45, 2)])] };
    const V3: ProcSecret = { ...V, steps: [V.steps[0], step(2, "Damit ist s = 2,45", []), V.steps[2]] };
    check("two keys → „s², s berechnen“, both fields under it; a keyless step → „Schritt 2 berechnen“",
      eq(vText(V2, 1), ["QS berechnen", "s², s berechnen"])
      && eq(asV(V2, 1)?.fields.map((f) => [f.key, f.step]), [["s2.1", 2], ["s2.2", 2]]) && eq(vText(V3, 1), [V.steps[0].text, "Schritt 2 berechnen", "s berechnen"]));

    // §5 the open mocks' hold
    console.log("§5 an open mock's hold (loadPlanData)");
    const heldIn = async (userId: string, unit: string) => ((await loadPlanData(userId, NOW, today)).banks.get(unit)?.bank ?? []).filter((b) => b.heldOpen).map((b) => b.id);
    const bp = (unitKind: string, unitId: string, itemId: string, format = "calc") => js({ durationMin: 8, slots: [{ format, points: 100, unitKind, unitId, itemId, fresh: false }] });
    const mock = (userId: string, examId: string, status: string, blueprint: string, kind = "app") =>
      prisma.conceptMock.create({ data: { userId, ...MOD, examId, kind, status, durationMin: 8, plannedDay: berlinDateOfDay(today + 5), blueprint } });
    const u2 = await W.mkUser();
    const w2 = await world(u2);
    const x = w2.ids["A-full"], unit2 = `procedure:${w2.proc}`, groupA = (ids: Record<string, string>) => js(PARTS.map(([p]) => ids[`A-${p}`]).sort());
    await prisma.conceptItem.update({ where: { id: x }, data: HOLD });
    const m2 = await mock(u2, "exam-m5", "planned", bp("procedure", w2.proc, x));
    const held: Record<string, boolean> = {};
    for (const status of ["planned", "proposed", "ready", "running", "submitted", "graded", "skipped"]) {
      await prisma.conceptMock.update({ where: { id: m2.id }, data: { status } });
      held[status] = js((await heldIn(u2, unit2)).sort()) === groupA(w2.ids);
    }
    check("held while planned, proposed, ready, running — the named item's whole group (SEC14-02); not submitted, graded, skipped",
      eq(Object.keys(held).filter((k) => held[k]), ["planned", "proposed", "ready", "running"]), held);
    await mock(u2, "exam-m5", "ready", bp("procedure", w2.proc, x), "paper");
    await mock(u1, "exam-other", "ready", bp("procedure", w2.proc, x));
    await mock(u2, "exam-m6", "planned", "{}");
    check("never by a paper mock, another account's, an unassembled one", !(await heldIn(u2, unit2)).length);
    await mock(u3, "exam-u3", "ready", bp("fact", "F-var", cue3, "open_short"));
    const noProc = await heldIn(u3, "fact:F-var");
    await world(u3);
    check("no procedure item → no read, nothing marked; with one, a named cue too", !noProc.length && eq(await heldIn(u3, "fact:F-var"), [cue3]), { noProc });

    // §6 the day plan and a sitting
    console.log("§6 the day plan around the hold; a sitting");
    await prisma.conceptItem.update({ where: { id: I.legacy }, data: { status: "retired" } });
    await prisma.conceptItem.update({ where: { id: I["B-w"] }, data: { exposures: 1, lastServedAt: new Date(NOW.getTime() - 30 * 86_400_000) } });
    await prisma.conceptItem.update({ where: { id: I["A-full"] }, data: HOLD });
    const exam = await prisma.exam.create({ data: { userId: u1, semester: 1, subjectMain: MOD.subjectMain, date: berlinDateOfDay(today + 12) } });
    const m1 = await mock(u1, exam.id, "ready", bp("procedure", w1.proc, I["A-full"]));
    const name = (id: string | null) => Object.entries(I).find(([, v]) => v === id)?.[0] ?? id;
    const slot = async () => { const D = await loadPlanData(u1, NOW, today); return name(planInputFor(D, D.today).slots.get(`procedure:${w1.proc}`)?.itemId ?? null); };
    const whileHeld = await slot();
    await prisma.conceptMock.update({ where: { id: m1.id }, data: { status: "skipped" } });
    const released = await slot();
    check("the day's slot: B's faded:1 while A is held; A's once the mock is skipped", whileHeld === "B-f1" && released === "A-f1", { whileHeld, released });
    await prisma.conceptMock.update({ where: { id: m1.id }, data: { status: "ready" } });
    const unit1 = `procedure:${w1.proc}`, later = (min: number) => new Date(NOW.getTime() + min * 60_000);
    const sat = await startMock(u1, m1.id, 70, NOW);
    const runde = "ok" in sat ? null : sat;
    const running = await heldIn(u1, unit1);
    const again = await startMock(u1, m1.id, 70, later(10));
    const resumed = await heldIn(u1, unit1);
    const statusOf = async () => (await prisma.conceptMock.findUniqueOrThrow({ where: { id: m1.id } })).status;
    check("a started sitting holds A; paused and resumed (same Runde) too",
      !!runde && js(running.sort()) === groupA(I) && !("ok" in again) && again.id === runde.id && js(resumed.sort()) === groupA(I) && (await statusOf()) === "running", { running, resumed });
    const sitting = runde?.items.find((v) => v.id === I["A-full"]);
    check("the sitting: no confidence, the FINAL field, the line, no leak",
      sitting?.confidenceMode === "none" && eq(sitting?.procedure?.fields, [field("f.1", "t", null)]) && sitting?.procedure?.interpretation === ASK
      && strings(sitting).length > 0 && !strings(sitting).some((s) => namesKeyValue(s, SECRET.A.final)));
    const submitted = runde ? await submitMock(u1, runde.id, later(20)) : null;
    const after = await heldIn(u1, unit1), next = await slot(), status = await statusOf();
    check("submitted → released; the sitting's serve rests A: still B's faded:1",
      submitted?.ok === true && !after.length && ["submitted", "graded"].includes(status) && next === "B-f1", { after, next, status });
  } finally {
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptprocedure (test-concept-procedure-2.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
