// @suite teammeasure
/**
 * Konzept-Lernen team engine — the measure's Kern bar with a core stand-in (P9h2, call 1; `scripts/concept-team-accounting.ts`),
 * pure over a small saved preview and items.json. Statistics content only (root rule 12).
 *
 * Run 7's ART missed the Kern bar („NO live item“) while L41, a forward on its first core fact, was live; P9h2 books such a card as
 * the core row's stand-in (`src/lib/team/team-item-standin.ts`), the item preview writes each item's `cores` and its tasks'
 * warnings, and the measure counts it. Pinned (ORCHESTRATOR-NOTES „Orchestrator decisions on the seventh run (2026-10-03) →
 * P9h2“, call 1 and its acceptance): a core row is met by a live reverse or forward cue — no core recall — whose cores hold its
 * unit (`liveOn`), and its bar line names that card as the judges number the live items („live item (stand-in: L2)“); a live
 * core recall needs no label, a retired card meets nothing; a row a live card carries the core of is no row without a live
 * item (`rowsWithoutItem`); `readItems` keeps the item run's `KERN_CORE` lines, which the measure prints in a block of their
 * own („Kern core stand-ins at the items“), while c2's core lines and the bar's core source stay c2's (an item task's line
 * shares the lead); an items.json written before P9h2 (no `cores`, no such line) prints exactly what it printed before.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { measureRun } from "../scripts/concept-team-measure";
import { accountingLines, kernBar, kernBarLines, kernCoreLines, readItems, rowsWithoutItem, type MeasureItems } from "../scripts/concept-team-accounting";
import { kernCoreLine, kernStandInLine } from "../src/lib/concepts/concept-kern-handover";
import type { PreviewData, PreviewFact, PreviewRun, PreviewTask, PreviewUnit } from "../scripts/concept-team-report";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// „Varianzanalyse“: a Method Kern whose core row asks its definition (F-def) beside its purpose (F-aim), each with a fact row.
const UNIT: PreviewUnit = { id: "u-anova", handle: "K1", name: "Varianzanalyse", kind: "Method", kern: true, tier: "T1", rank: "A", pageFrom: 7, pageTo: 7, buildState: "built", lectureId: "L1", card: null, memory: 0 };
const fact = (id: string, text: string): PreviewFact => ({
  id, handle: `F${id}`, unitId: "u-anova", lectureId: "L1", sourceId: "S", page: 7, type: "definition", facet: "definition", tier: "T1", status: "verified", text, anchor: text,
  anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false, teachable: true, verifiedBy: "pro", verifyQuote: text, note: null,
});
const task = (key: string, warnings: string[]): PreviewTask => ({
  key, role: "barrier", tier: "flash", status: "done", attempts: 0, calls: 0, model: "gemini-cli-flash-latest", servedModel: null, provider: null, login: null, ms: 0, inputTokens: null, outputTokens: null,
  warnings, error: null, canaries: null, leftOut: false,
});
const C2 = kernCoreLine("Varianzanalyse", { kind: "fact", page: 7, layer: "text", facet: "definition", text: "Varianzanalyse: vergleicht mehrere Mittelwerte", of: 2 });
const STAND_IN = kernStandInLine("Varianzanalyse", { form: "forward", text: "Varianzanalyse – wofür? Ein Satz.", page: 7, fact: "Varianzanalyse: vergleicht mehrere Mittelwerte", id: "i-fwd" });
const run = (tasks: PreviewTask[] = [task("c2", [`c2: ${C2}`])]): PreviewRun => ({
  id: "R", status: "done", error: null, callCount: 3, callCap: 40, wallMs: 60_000, message: "", stopped: null, phases: [], tasks,
  lectures: [{ id: "L1", title: "Varianzanalyse", summary: "", buildState: "built", argument: [], coverage: {} }], units: [UNIT],
  facts: [fact("f-def", "Varianzanalyse: vergleicht mehrere Mittelwerte"), fact("f-aim", "Varianzanalyse prüft: Gruppenunterschiede")],
  edges: [], memory: { rows: 3, byKind: {}, byTier: {}, sweepOnly: 0, bothDates: 0, firstDue: null }, leftOutRoles: [], transcribed: [],
  ...{ memoryRows: [{ unitKind: "core", unitId: "u-anova", tier: "T1" }, { unitKind: "fact", unitId: "f-def", tier: "T1" }, { unitKind: "fact", unitId: "f-aim", tier: "T1" }], sets: [] },
} as PreviewRun);
type Item = MeasureItems["items"][number];
/** Items as items.json lists them: the retired core recall, a live reverse on F-aim (L1), the live forward on F-def booked as the stand-in (L2). */
const CORE: Item = { id: "i-core", ref: "u-anova", status: "retired", form: "core", family: "forward_cue", cores: ["u-anova"] };
const REV: Item = { id: "i-rev", ref: "f-aim", status: "live", form: "reverse", family: "reverse_cue", cores: [] };
const FWD: Item = { id: "i-fwd", ref: "f-def", status: "live", form: "forward", family: "forward_cue", cores: ["u-anova"] };
const DATA = { sources: [{ pageCount: 8, pages: [] }] } as unknown as Pick<PreviewData, "sources">;
const strip = (i: Item): Item => ({ ref: i.ref, status: i.status, form: i.form, family: i.family });

console.log("P9h2 — a card standing in for a dead core item meets the Kern bar, as the judges number it");
{
  const bar = kernBar(run(), { items: [CORE, REV, FWD] });
  check("`liveOn`: the core row with no live core recall is met by the live forward whose cores hold its unit; `standIn` is its place among the live items",
    bar[0].live === true && bar[0].standIn === "L2" && kernBarLines(bar)[2].startsWith("  met    „Varianzanalyse“ · core row · live item (stand-in: L2) · core: p7 text layer"), kernBarLines(bar));
  check("…a retired card, a core recall's cores, or a set recall carrying the unit meet nothing: NO live item, no label",
    kernBar(run(), { items: [CORE, REV, { ...FWD, status: "retired" }] })[0].live === false && kernBar(run(), { items: [CORE, REV, { ...FWD, status: "retired" }] })[0].standIn === undefined
    && kernBar(run(), { items: [{ ...CORE, ref: "u-other", status: "live" }, REV] })[0].live === false
    && kernBar(run(), { items: [{ ...FWD, family: "set_recall", form: null }] })[0].live === false);
  const both = kernBar(run(), { items: [REV, FWD, { ...CORE, status: "live" }] });
  check("…a live core recall meets it without a label, a card standing in beside it", both[0].live === true && both[0].standIn === undefined && kernBarLines(both)[2].includes("· live item · "));
  check("`rowsWithoutItem`: the core row a live card carries the core of is no row without a live item; retired, it is",
    eq(rowsWithoutItem(run(), { items: [CORE, REV, FWD] }), []) && eq(rowsWithoutItem(run(), { items: [CORE, REV, { ...FWD, status: "retired" }] }), ["core „Varianzanalyse“ (T1)", "fact „Varianzanalyse: vergleicht mehrere Mittelwerte“ (T1)"]));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-measure-p9h2-"));
  try {
    const write = (name: string, data: object) => { fs.writeFileSync(path.join(dir, name), JSON.stringify(data)); return path.join(dir, name); };
    const items = readItems(write("items.json", { items: [CORE, REV, FWD], tasks: [{ key: "chk:qa:redo:qa:a:solve:0", warnings: [STAND_IN, "items done: fact row „x“ (T1) has no live item"] }, { key: "qa:a", warnings: ["CUE F1 reverse: form not asked"] }] }));
    check("`readItems` keeps the item run's KERN_CORE lines after their task's key, nothing else",
      eq(items?.kernCores, [`chk:qa:redo:qa:a:solve:0: ${STAND_IN}`]) && eq(items?.items.map((i) => i.id), ["i-core", "i-rev", "i-fwd"]), items?.kernCores);
    const lines = accountingLines(measureRun(DATA, run(), items));
    const at = lines.indexOf("Kern core stand-ins at the items (1):");
    check("the measure prints them as their own block before the Kern bar, and the bar meets the Kern (1 of 1)",
      at > 0 && lines[at + 1] === `  chk:qa:redo:qa:a:solve:0: ${STAND_IN}` && lines.includes("Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): 1 of 1 final Kern(s) met")
      && lines.indexOf("Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): 1 of 1 final Kern(s) met") > at, lines.slice(Math.max(0, at - 1)));
    const mixed = run([task("chk:qa:redo:qa:a:solve:0", [STAND_IN]), task("c2", [`c2: ${C2}`])]);
    check("c2's core lines and the bar's core source stay c2's, though an item task's line shares the lead",
      eq(kernCoreLines(mixed), [`c2: ${C2}`]) && kernBar(mixed, { items: [CORE, REV, FWD] })[0].source === kernBar(run(), { items: [CORE, REV, FWD] })[0].source
      && kernBar(mixed, null)[0].source === "p7 text layer, definition: „Varianzanalyse: vergleicht mehrere Mittelwerte“ — 1 of 2 core facts", kernCoreLines(mixed));
    const old = readItems(write("old.json", { items: [CORE, REV, FWD].map(strip), tasks: [{ key: "qa:a", warnings: [] }] }));
    const oldLines = accountingLines(measureRun(DATA, run(), old));
    check("an items.json written before P9h2 (no cores, no stand-in line) reads and prints as before: the core row missed and named, no stand-in block",
      !!old && !("kernCores" in old) && kernBar(run(), old)[0].live === false && !("standIn" in kernBar(run(), old)[0])
      && oldLines.includes("  core „Varianzanalyse“ (T1)") && !oldLines.some((l) => l.startsWith("Kern core stand-ins")) && oldLines.includes("Kern bar (no gap at c2, a core row or a T1 set row, a live item on it): 0 of 1 final Kern(s) met"),
      oldLines.slice(-4));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const preview = fs.readFileSync(path.join("scripts", "concept-item-preview.ts"), "utf8").replace(/\s+/g, " ");
  check("[text pin] the item preview's `collect` writes each item's cores into items.json", preview.includes("cores: Array.isArray(t?.cores) ? t.cores : []"));
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall teammeasure checks passed (P9h2)");
