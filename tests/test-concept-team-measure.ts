// @suite teammeasure
/**
 * Konzept-Lernen team engine — the live-run measure (`scripts/concept-team-measure.ts`,
 * `scripts/concept-team-accounting.ts`), pure over a small saved preview; run with
 * `npm run test:teammeasure`. Statistics content only (root rule 12).
 *
 * Pinned [P9f, run-4 Should 4]: a studied set, core or procedure row counts as studying its unit
 * (a run saved before P9f finds a set's unit through its members, a core row is its unit; a T3 row,
 * a fact row and a procedure row without its unit count nothing), so a Reader-T1 unit studied only
 * as a list is no gap while one studying nothing still is; every unmuted T1/T2 row without a LIVE
 * item is listed — a retired draft or a draft of another row does not count, a T3 row is never
 * listed, and without items.json there is no list; the served models per role, a call nothing
 * served by the model it asked; the command line the live run calls third (`--items`, `--out`)
 * and its usage errors; measure.txt lands in `--out`. [P9g, fifth-run Must 4] Every warning the settle
 * stage and c2 wrote about a Kern without an askable core is listed after its task's key (c2's lead
 * dropped), another warning never; a run without one prints no block. [P9g, fifth-run Could 1] A row
 * without a live item is named in full, one a line (none: one line saying so); under the headline the
 * run's output tokens against its budget as the run view reckons them — the sources' text pages summed,
 * code steps left out, over and within, the floor without counted pages, no budget. [P9h, decision 4]
 * The settle stage's Kern hand-overs (written without a lead, [review RT-4]) and c2's core line per final Kern
 * (its „c2: “ dropped) are listed after their task's key, each block apart from the other and from the gap warnings;
 * the Kern bar has one row per final Kern in preview order: the Kern whose place it took, its core row
 * or else a T1 set row of its unit (a T3 set row, another unit's set row: none), its core source (a set
 * row's studied members by page and layer; a core row's from c2's line naming it, written by
 * `concept-kern-handover.ts › kernCoreLine`, none in a run saved before P9h), a gap only when c2
 * warned (the settle stage's warning before a repair is none), a LIVE item of its row's form on its row (a retired one
 * is none; [review P9H-COR-3] a Study Kern's live study brief is none for its core row); without items.json the live item
 * is unknown and only a Kern without a row or with a gap is a known miss; a run without a Kern says so.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { measureArgs, measureLines, measureRun, writeMeasure, type MeasureExtras } from "../scripts/concept-team-measure";
import { buildLines } from "../scripts/concept-team-build-lines";
import {
  accountingLines, kernBar, kernBarLines, kernCoreLines, kernGapWarnings, kernHandoverWarnings, rowStudiedUnits, rowsWithoutItem, whereFrom,
  type KernBarRow, type MeasureItems,
} from "../scripts/concept-team-accounting";
import { outputBudgetLine } from "../scripts/concept-team-budget";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { tokenBudgetOf } from "../src/lib/concepts/concept-team-tokens";
import { KERN_CORE_GAP } from "../src/lib/concepts/concept-kern-repair";
import { KERN_CORE, KERN_HANDOVER, kernCoreLine, kernHandoverLine } from "../src/lib/concepts/concept-kern-handover";
import type { PreviewData, PreviewFact, PreviewRun, PreviewTask, PreviewUnit } from "../scripts/concept-team-report";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// A statistics lecture: „Skalenniveaus“ (Reader-T1, studied only as its T1 set row), „Streuungsmaße“
// (Reader-T1 Kern, studied only as its core row), „Varianz“ (Reader-T1, a T2 fact row), „Median“
// (Reader-T1, nothing studied), „Bootstrap“ (Reader-T3, a T3 set row only), „t-Test“ (a procedure row).
const unit = (id: string, name: string, tier: string, o: Partial<PreviewUnit> = {}): PreviewUnit => ({
  id, handle: `K${id}`, name, kind: "Definition", kern: false, tier, rank: "A", pageFrom: 2, pageTo: 3, buildState: "built", lectureId: "L1", card: null, memory: 0, ...o,
});
const fact = (id: string, unitId: string, tier: string, text: string, o: Partial<PreviewFact> & { setId?: string | null } = {}): PreviewFact & { setId?: string | null } => ({
  id, handle: `F${id}`, unitId, lectureId: "L1", sourceId: "S", page: 2, type: "definition", facet: "definition", tier, status: "verified", text, anchor: text,
  anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false, teachable: true, verifiedBy: "pro", verifyQuote: text, note: null, ...o,
});
const task = (key: string, role: string, calls: number, servedModel: string | null, model = "gemini-cli-flash-latest"): PreviewTask => ({
  key, role, tier: "flash", status: "done", attempts: calls, calls, model, servedModel, provider: "abo", login: null, ms: 1000 * calls, inputTokens: 100, outputTokens: 50,
  warnings: [], error: null, canaries: null, leftOut: false,
});
const UNITS = [unit("u-skal", "Skalenniveaus", "T1"), unit("u-streu", "Streuungsmaße", "T1", { kern: true }), unit("u-var", "Varianz", "T1"), unit("u-med", "Median", "T1"),
  unit("u-boot", "Bootstrap", "T3"), unit("u-t", "t-Test", "T2", { kind: "Procedure" })];
const FACTS = [
  fact("f-nom", "u-skal", "T3", "Skalenniveaus · Nominalskala — Kategorien", { setId: "s-skal" }),
  fact("f-ord", "u-skal", "T3", "Skalenniveaus · Ordinalskala — Rangordnung", { setId: "s-skal" }),
  fact("f-streu", "u-streu", "T3", "Streuungsmaße: beschreiben die Variabilität"),
  fact("f-var", "u-var", "T2", "Varianz: mittlere quadrierte Abweichung"),
  fact("f-med", "u-med", "T3", "Median: der mittlere Wert"),
  fact("f-b1", "u-boot", "T3", "Verfahren · Ziehen mit Zurücklegen", { setId: "s-boot" }),
];
const ROWS: NonNullable<MeasureExtras["memoryRows"]> = [
  { unitKind: "set", unitId: "s-skal", tier: "T1" }, { unitKind: "core", unitId: "u-streu", tier: "T1" }, { unitKind: "fact", unitId: "f-var", tier: "T2" },
  { unitKind: "set", unitId: "s-boot", tier: "T3" }, { unitKind: "procedure", unitId: "p-t", tier: "T2" },
];
const SETS = [{ id: "s-skal", name: "Skalenniveaus", tier: "T1", status: "complete", ordered: false }, { id: "s-boot", name: "Verfahren", tier: "T3", status: "complete", ordered: true }];
const run = (o: Partial<PreviewRun & MeasureExtras> = {}): PreviewRun & Partial<MeasureExtras> => ({
  id: "R", status: "done", error: null, callCount: 6, callCap: 40, wallMs: 600_000, message: "", stopped: null, phases: [],
  tasks: [task("read:0", "reader", 1, "gemini-3.8-flash-high"), task("build:0", "builder", 2, "gemini-3.8-flash-high"), task("build:1", "builder", 1, "gemini-3.9-flash-high"),
    task("verify:0", "verifier", 1, null), task("intake", "intake", 0, null)],
  lectures: [{ id: "L1", title: "Deskriptive Statistik", summary: "", buildState: "built", argument: [], coverage: {} }], units: UNITS, facts: FACTS,
  edges: [], memory: { rows: 5, byKind: {}, byTier: {}, sweepOnly: 0, bothDates: 0, firstDue: null }, leftOutRoles: [],
  sets: SETS, memoryRows: ROWS, transcribed: [], ...o,
});
const DATA = { sources: [{ pageCount: 4, pages: [] }] } as unknown as Pick<PreviewData, "sources">;

console.log("a studied set, core or procedure row studies its unit (rowStudiedUnits, measureRun)");
{
  const studied = rowStudiedUnits({ facts: FACTS, sets: SETS, memoryRows: ROWS });
  check("a T1 set row its set's unit (found through its members in a run saved before P9f), a core row its unit",
    eq([...studied].sort(), ["u-skal", "u-streu"]), [...studied].join(", "));
  check("… never a T3 row, a fact row (its fact counts) or a procedure row without its unit", !studied.has("u-boot") && !studied.has("u-var") && !studied.has("u-t"));
  const saved = rowStudiedUnits({ facts: [], sets: [{ ...SETS[0], conceptId: "u-skal" }], memoryRows: [...ROWS.slice(0, 1), { unitKind: "procedure", unitId: "p-t", tier: "T2", conceptId: "u-t" }] });
  check("[saved since P9f] a set's and a procedure row's unit read from `conceptId`", eq([...saved].sort(), ["u-skal", "u-t"]));
  const m = measureRun(DATA, run());
  check("Reader-T1 units studying nothing: the unit with no studied fact or row only (a set row and a core row are study)",
    eq(m.t1Without, ["Median"]), m.t1Without.join(", "));
  check("… the topic counts the units its rows study as well (Skalenniveaus, Streuungsmaße, Varianz)", m.topics[0].studiedUnits === 3 && m.topics[0].units === 6);
  const bare = measureRun(DATA, run({ memoryRows: undefined, sets: undefined }));
  check("… a run saved without memory rows counts studied facts only", eq(bare.t1Without, ["Skalenniveaus", "Streuungsmaße", "Median"]), bare.t1Without.join(", "));
}

console.log("studied rows without a live item (rowsWithoutItem through measureRun)");
{
  const items: MeasureItems = { items: [{ ref: "s-skal", status: "live" }, { ref: "u-streu", status: "retired" }, { ref: "f-med", status: "live" }, { ref: "p-t", status: "verifying" }] };
  const listed = rowsWithoutItem({ facts: FACTS, units: UNITS, sets: SETS, memoryRows: ROWS }, items);
  check("every unmuted T1/T2 row whose unit is no live draft's ref: a retired core draft, a fact row without any draft, an unchecked procedure draft",
    eq(listed, ["core „Streuungsmaße“ (T1)", "fact „Varianz: mittlere quadrierte Abweichung“ (T2)", "procedure „p-t“ (T2)"]), listed.join(" | "));
  check("… never the set row its live set_recall draft asks, nor a T3 row; a live draft of a fact without a row lists nothing",
    !listed.some((x) => x.includes("Skalenniveaus") || x.includes("Verfahren") || x.includes("Median")));
  check("with items.json the measure carries the list, without it none", eq(measureRun(DATA, run(), items).rowsWithoutItem, listed) && measureRun(DATA, run()).rowsWithoutItem === null);
}

console.log("[P9g, Could 1] a row without a live item in full, one a line (rowsWithoutItem, accountingLines)");
{
  const long = "Varianz: die mittlere quadrierte Abweichung der Messwerte von ihrem arithmetischen Mittel,\n  geteilt durch n − 1";
  const facts = [...FACTS.filter((f) => f.id !== "f-var"), fact("f-var", "u-var", "T2", long)];
  const whole = "fact „Varianz: die mittlere quadrierte Abweichung der Messwerte von ihrem arithmetischen Mittel, geteilt durch n − 1“ (T2)";
  const listed = rowsWithoutItem({ facts, units: UNITS, sets: SETS, memoryRows: ROWS }, { items: [] });
  check("a row's fact named in full (white space as one space), never cut at 60 characters", listed.includes(whole) && !listed.some((x) => x.length < whole.length && x.startsWith("fact „Varianz")), listed.join(" | "));
  const lines = accountingLines(measureRun(DATA, run({ facts }), { items: [] }));
  const at = lines.indexOf("studied rows without a live item (4):");
  check("… one row a line under its count", at >= 0 && lines.slice(at + 1, at + 5).every((l) => l.startsWith("  ")) && lines[at + 3] === `  ${whole}`, lines.slice(at, at + 5).join(" | "));
  const all: MeasureItems = { items: ["s-skal", "u-streu", "f-var", "p-t"].map((ref) => ({ ref, status: "live" })) };
  check("… every row with a live item: one line saying none", accountingLines(measureRun(DATA, run({ facts }), all)).includes("studied rows without a live item (0): none"));
}

console.log("[P9g, Could 1] the output budget under the headline (outputBudgetOf, outputBudgetLine)");
{
  const spent = (key: string, role: string, outputTokens: number): PreviewTask => ({ ...task(key, role, 1, "gemini-3.8-flash-high"), outputTokens });
  const src = (textPages: number) => ({ pageCount: textPages + 2, pages: [], stats: { textPages, tablePages: 0, figurePages: 0, textlessPages: 2, words: 900 } });
  const deck = { sources: [src(36), src(24)] } as unknown as Pick<PreviewData, "sources">;
  const budget = tokenBudgetOf({ kind: "upload", textPages: 60 }) as number;
  const tasks = (output: number) => [spent("read:0", "reader", output / 4), spent("build:0", "builder", output / 2), spent("verify:0", "verifier", output / 4), spent("c1", "barrier", 99_000)];
  const over = measureRun(deck, run({ tasks: tasks(1.25 * budget) }));
  check("the sources' text pages summed (as the upload records them), every model call's output, a code step's none",
    over.budget.textPages === 60 && over.budget.budget === budget && budget === Math.max(CONCEPT_POLICY.team.lectureOutputTokenBudget, 60 * CONCEPT_POLICY.team.outputTokensPerTextPage)
    && over.budget.output === 1.25 * budget && over.budget.overBudget, JSON.stringify(over.budget));
  const line = measureLines(over)[1];
  check("… the second line of measure.txt names output, budget, share and basis: over budget",
    line === outputBudgetLine(over.budget) && line.startsWith(`output tokens ${(1.25 * budget / 1e6).toFixed(2)}M of the budget ${(budget / 1e6).toFixed(2)}M (125 %; the larger of `)
    && line.includes("× 60 text pages") && line.endsWith("· OVER BUDGET"), line);
  const within = measureRun(deck, run({ tasks: tasks(budget / 2) }));
  check("… within it: no alarm", !within.budget.overBudget && measureLines(within)[1].includes("(50 %;") && measureLines(within)[1].endsWith("· within"), measureLines(within)[1]);
  const floor = measureRun(DATA, run());
  check("… sources without counted pages: the floor; a run held to no budget says so",
    floor.budget.textPages === null && floor.budget.budget === CONCEPT_POLICY.team.lectureOutputTokenBudget
    && measureLines(floor)[1].includes(`the floor ${(CONCEPT_POLICY.team.lectureOutputTokenBudget / 1e6).toFixed(2)}M, no text pages counted`)
    && outputBudgetLine({ output: 5_000, budget: null, textPages: 60, overBudget: false }) === "output tokens 0.01M · no output budget", measureLines(floor)[1]);
}

console.log("[P9g, Must 4] the Kerns without an askable core, as the settle stage and c2 warned (kernGapWarnings)");
{
  const warned = (key: string, warnings: string[]): PreviewTask => ({ ...task(key, "barrier", 0, null), warnings });
  const tasks = [
    ...run().tasks,
    warned("settle", [`${KERN_CORE_GAP}: „Streuungsmaße“ — one repair build planned (group verify)`, "settle: 3 T1 slot(s) stay empty"]),
    warned("verify:settle:0", ["canary definition passed 1× — the call's SUPPORTED verdicts are void"]),
    warned("c2", [`c2: ${KERN_CORE_GAP}: „Streuungsmaße“ — none after its repair build; no core row`, "c2: refill: 1 T2 slot(s) stay empty — no verified library fact may take them"]),
  ];
  const listed = kernGapWarnings({ tasks });
  check("each warning about a Kern without an askable core after its task's key, in task order, c2's lead dropped; no other warning",
    eq(listed, [`settle: ${KERN_CORE_GAP}: „Streuungsmaße“ — one repair build planned (group verify)`, `c2: ${KERN_CORE_GAP}: „Streuungsmaße“ — none after its repair build; no core row`]),
    listed.join(" | "));
  const m = measureRun(DATA, run({ tasks }));
  const lines = accountingLines(m);
  check("… the measure carries them and prints them as one block (measure.txt and the preview log)",
    eq(m.kernGaps, listed) && lines.includes("Kerns without an askable core (2 warning(s); one c2 names has no core row):") && lines.includes(`  ${listed[1]}`), lines.join(" | "));
  check("… a run without such a warning: an empty list and no block", eq(measureRun(DATA, run()).kernGaps, [])
    && !accountingLines(measureRun(DATA, run())).some((l) => l.startsWith("Kerns without")));
}

console.log("[P9h, decision 4] the Kern hand-overs, c2's core lines and the Kern bar (kernHandoverWarnings, kernCoreLines, kernBar)");
{
  // After the settle stage: „Lagemaße“ handed its place to „Skalenniveaus“ (a set-like Kern, its T1 set row), „Streuungsmaße“
  // got its repair and has its core at c2, „Bootstrap“ (only a T3 set row) none. Final Kerns in preview order.
  const final = new Set(["u-skal", "u-streu", "u-boot"]);
  const units = [...UNITS.map((u) => ({ ...u, kern: final.has(u.id) })), unit("u-lage", "Lagemaße", "T1")];
  const warned = (key: string, warnings: string[]): PreviewTask => ({ ...task(key, "barrier", 0, null), warnings });
  // The lines as the settle stage and c2 write them (`concept-kern-handover.ts › kernHandoverLine`, `› kernCoreLine`).
  const skalCore = { kind: "set", name: "Skalenniveaus", members: 2, tier: "T1" } as const;
  const handover = kernHandoverLine("Lagemaße", "Skalenniveaus", true, { waiting: [], unread: [3] }, skalCore);
  const setCore = kernCoreLine("Skalenniveaus", skalCore);
  const streuCore = "p2 text layer, definition: „Streuungsmaße: beschreiben die Variabilität“ — its sole core fact";
  const factCore = kernCoreLine("Streuungsmaße", { kind: "fact", page: 2, layer: "text", facet: "definition", text: "Streuungsmaße: beschreiben die Variabilität", of: 1 });
  const tasks = [
    ...run().tasks,
    warned("settle", [handover, `${KERN_CORE_GAP}: „Streuungsmaße“ — one repair build planned (group verify)`, "settle: 3 T1 slot(s) stay empty"]),
    warned("c2", [`c2: ${setCore}`, `c2: ${factCore}`, `c2: ${KERN_CORE_GAP}: „Bootstrap“ — no repair build; no core row`, "c2: refill: 1 T2 slot(s) stay empty"]),
  ];
  const r = run({ units, tasks });
  check("the hand-over after its task's key, as the settle stage writes it (no lead of its own); c2's core lines after „c2“, its lead dropped",
    handover.startsWith(`${KERN_HANDOVER}: „Lagemaße“ → „Skalenniveaus“`) && factCore === `${KERN_CORE}: „Streuungsmaße“ — ${streuCore}`
    && eq(kernHandoverWarnings(r), [`settle: ${handover}`]) && eq(kernCoreLines(r), [`c2: ${setCore}`, `c2: ${factCore}`]), [...kernHandoverWarnings(r), ...kernCoreLines(r)].join(" | "));
  check("… each block holds its own lead only: the gap list no hand-over or core line, neither of them a gap warning",
    eq(kernGapWarnings(r), [`settle: ${KERN_CORE_GAP}: „Streuungsmaße“ — one repair build planned (group verify)`, `c2: ${KERN_CORE_GAP}: „Bootstrap“ — no repair build; no core row`])
    && ![...kernHandoverWarnings(r), ...kernCoreLines(r)].some((w) => w.includes(KERN_CORE_GAP)), kernGapWarnings(r).join(" | "));

  // As items.json carries them: a set recall's family (its form unset in the store), a core item's form.
  const items: MeasureItems = { items: [{ ref: "s-skal", status: "live", form: null, family: "set_recall" }, { ref: "u-streu", status: "retired", form: "core", family: "forward_cue" },
    { ref: "f-var", status: "live", form: "forward", family: "forward_cue" }] };
  const bar = kernBar(r, items);
  const want: KernBarRow[] = [
    { name: "Skalenniveaus", from: "Lagemaße", row: { kind: "set", unitId: "s-skal", set: "Skalenniveaus" }, source: "p2 text layer", gap: false, live: true },
    { name: "Streuungsmaße", from: null, row: { kind: "core", unitId: "u-streu", set: null }, source: streuCore, gap: false, live: false },
    { name: "Bootstrap", from: null, row: null, source: null, gap: true, live: false },
  ];
  check("one row per final Kern in preview order: the Kern whose place it took, its row (a set row's unit through its members in a run saved before P9f), "
    + "its core source (a set row's studied members by page and layer, a core row's from c2's line), a gap only when c2 warned, a LIVE item on its row "
    + "(a retired core draft is none)", eq(bar, want), JSON.stringify(bar));
  check("… a T3 set row is no T1 set row, nor is another unit's set row", bar[2].row === null
    && kernBar({ ...r, units: units.map((u) => ({ ...u, kern: u.id === "u-var" })) }, items)[0].row === null);

  const m = measureRun(DATA, r, items), lines = accountingLines(m);
  const at = lines.indexOf("Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): 1 of 3 final Kern(s) met");
  check("the measure carries the three and prints them: the hand-over block, c2's core lines, then the Kern bar with one verdict a Kern",
    eq(m.kernHandovers, kernHandoverWarnings(r)) && eq(m.kernCores, kernCoreLines(r)) && eq(m.kernBar, want)
    && lines.includes("Kern hand-overs at the settle (1):") && lines.includes(`  settle: ${handover}`)
    && lines.includes("Kern cores at c2 (2; one line per final Kern with a core to ask):") && lines.includes(`  c2: ${factCore}`) && at > 0
    && eq(lines.slice(at + 1, at + 4), [
      "  met    „Skalenniveaus“ (took the place of „Lagemaße“) · T1 set row „Skalenniveaus“ · live item · core: p2 text layer",
      `  MISSED „Streuungsmaße“ · core row · NO live item · core: ${streuCore}`,
      "  MISSED „Bootstrap“ · NO core row or T1 set row · NO live item · GAP at c2 · core: –",
    ]), lines.slice(Math.max(0, at), at + 4).join(" | "));
  const unknown = kernBarLines(kernBar(r, null));
  check("… without items.json the live item is unknown: a Kern with a row and no gap neither met nor missed, one without a row or with a gap MISSED",
    unknown[1] === "Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): 0 of 3 final Kern(s) met, 2 unknown without items.json"
    && unknown[2].startsWith("  –      „Skalenniveaus“") && unknown[2].includes(" · live item – · ") && unknown[4].startsWith("  MISSED „Bootstrap“"), unknown.join(" | "));
  const before = kernBar(run({ units }), items);
  check("[a run saved before P9h] no c2 line: a set row's source still its studied members, a core row's none; no hand-over, no gap",
    before[0].source === "p2 text layer" && before[0].from === null && before[1].source === null && !before.some((k) => k.gap)
    && whereFrom([{ page: 46, anchorKind: "figure" }, { page: 45, anchorKind: "image" }, { page: 45, anchorKind: "image" }]) === "p45, p46 figure/transcript", JSON.stringify(before));
  // [review P9H-COR-3] A Study Kern's study brief and its core item share one ref, the unit (`quickFollowUps` drafts both).
  const study = run({ units: [unit("u-welch", "Welch-Studie", "T1", { kind: "Study", kern: true })], memoryRows: [{ unitKind: "core", unitId: "u-welch", tier: "T1" }] });
  const coreItem = { ref: "u-welch", status: "retired", form: "core", family: "forward_cue" }, brief = { ref: "u-welch", status: "live", form: "study_brief", family: "forward_cue" };
  check("[review P9H-COR-3] only a live draft of its row's form counts: a Study Kern whose core item retired misses the bar beside its live study brief; its live core item meets it",
    kernBar(study, { items: [coreItem, brief] })[0].live === false && kernBar(study, { items: [brief, { ...coreItem, status: "live" }] })[0].live === true
    && kernBarLines(kernBar(study, { items: [coreItem, brief] }))[2].startsWith("  MISSED „Welch-Studie“ · core row · NO live item"), kernBarLines(kernBar(study, { items: [coreItem, brief] })).join(" | "));
  check("… and the bar is printed for every run, one without a Kern saying so",
    accountingLines(measureRun(DATA, run({ units: UNITS.map((u) => ({ ...u, kern: false })) }))).slice(-2).join(" | ") === " | Kern bar: no final Kern");
}

console.log("served models per role; the command line; measure.txt in --out");
{
  const m = measureRun(DATA, run());
  check("per role the models that served its calls, in role order; a call nothing served shows the model it asked; no row for a task without a call",
    eq(m.served, [{ role: "reader", models: { "gemini-3.8-flash-high": 1 } }, { role: "builder", models: { "gemini-3.8-flash-high": 2, "gemini-3.9-flash-high": 1 } },
      { role: "verifier", models: { "gemini-cli-flash-latest (asked, none served)": 1 } }]), JSON.stringify(m.served));
  check("the live run's third command: the preview folder, --items, --out ([P9h3] --db none)", eq(measureArgs(["/p/preview", "--items", "/p/items"]), { dir: "/p/preview", items: "/p/items", out: null, db: null })
    && eq(measureArgs(["--out", "/x", "/p/preview", "--items", "/p/items/items.json"]), { dir: "/p/preview", items: "/p/items/items.json", out: "/x", db: null })
    && eq(measureArgs(["/p/preview"]), { dir: "/p/preview", items: null, out: null, db: null }));
  check("… a usage error: no folder, two folders, a flag without its value, an unknown flag", [[], ["/a", "/b"], ["/p", "--items"], ["/p", "--items", "--out", "/x"], ["/p", "--item", "/x"]]
    .every((a) => measureArgs(a) === null));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-measure-test-"));
  try {
    const log = console.log;
    console.log = () => {};   // writeMeasure prints the tables as well
    try { writeMeasure(dir, { ...(DATA as PreviewData), run: run() }, { items: [{ ref: "s-skal", status: "live" }] }); } finally { console.log = log; }
    const text = fs.readFileSync(path.join(dir, "measure.txt"), "utf8");
    check("measure.txt is written where it is told, with the gap line, the item rows, the served models and [P9h] the Kern bar",
      text.includes("Reader-T1 units without a studied fact or set/core row (1): Median") && text.includes("studied rows without a live item (3)")
      && text.includes("served models (calls): reader gemini-3.8-flash-high ×1")
      && text.includes("Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): 0 of 1 final Kern(s) met\n  MISSED „Streuungsmaße“ · core row · NO live item · core: –"),
      text.split("\n").filter((l) => /Reader-T1|studied rows|served|Kern bar|Streuungsmaße“ ·/.test(l)).join(" | "));
    // [P9h5 review, RULES-3] X4 (b) names the classification in the measure: the file ends with the two build lines (`buildLines`).
    const tail = buildLines({ ...(DATA as PreviewData), run: run() }.run as Parameters<typeof buildLines>[0]);
    check("…and ends with the two build lines (`scripts/concept-team-build-lines.ts › buildLines`: Theory classifications, ordered sets with a gap)",
      tail.length === 2 && text.endsWith(`${tail.join("\n")}\n`), JSON.stringify(text.trim().split("\n").slice(-2)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (failures) {
  console.error(`\n${failures} teammeasure check(s) failed.`);
  process.exit(1);
}
console.log("\nAll teammeasure checks passed.");
