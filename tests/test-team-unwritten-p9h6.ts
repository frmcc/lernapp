// @suite conceptknowledge
// Konzept-Lernen P9h6 (part A, item 8 = run-13 S3), pure: the open-line gap call's input as composed and the measure line naming the open lines.
/**
 * Statistics only (root rule 12): Statistik I's lines as run 13 stored them (Schäfer, lecture 1: p26, p28) and maths lines. No
 * database, no model call. The open lines themselves and the gap plan: tests/test-team-coverage-p9h6.ts (this file splits off it
 * along the size cap). Evidence (ORCHESTRATOR-NOTES „Runs 12–13 judged …“ item 8, knowledge-K13-1): the src comments.
 *
 *   §1 the builder input: `team-knowledge-io.ts › composeBuilder` prints one PAGE / UNWRITTEN line per page with lines under
 *      GAP_PAGES' page list (FILE in front whenever GAP_PAGES names it), behind the page data line; without gapLines the block is
 *      today's byte for byte; `team-knowledge-lines.ts › unwrittenLines` cuts a line at 200 characters.
 *   §2 the measure: `scripts/concept-team-silent.ts › silentOf` recomputes the open lines over a run's final facts and
 *      `› silentLines` names them in one line — given to a gap build or unplanned; none without open lines.
 */
// SECTIONS (grep "^// §"):
//   §1 the builder input · §2 the measure
import type { BuilderTaskInput, PageRef } from "../src/lib/concepts/concept-knowledge";
import { knowledgeIO } from "../src/lib/quiz/team-knowledge-io";
import { UNWRITTEN_MAX_CHARS, unwrittenLines } from "../src/lib/quiz/team-knowledge-lines";
import type { KnowledgeReads, PageMeta, UnitRow } from "../src/lib/quiz/team-knowledge-reads";
import { dataLine } from "../src/lib/quiz/team-prompts";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { silentLines, silentOf, type SilentRun } from "../scripts/concept-team-silent";
import type { PreviewFact, PreviewSource, PreviewTask, PreviewUnit } from "../scripts/concept-team-report";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const S = "src-stat1", VAR = "VARIABLEN IN DER PSYCHOLOGIE";
// Run 13's p26 and p28 as stored (slides-5: „→“ read from the symbol font), their kept anchors, and the open lines code reads there.
const TEXT: Record<number, string[]> = {
  26: [VAR, "Möglichkeiten der Ausprägungen von Variablen", "§ kategorial: mehrere Ausprägungen, die verschiedenen Kategorien", "entsprechen (Geschlecht, Schulabschluss, Musikgeschmack)",
    "- Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen (schwanger/nicht schwanger, Raucher/Nichtraucher, krank/gesund → Keine echten Zahlen – keine Rechenoperationen möglich",
    "QUALITATIV", "§ diskret: endliche Anzahl möglicher Ausprägungen (Anzahl von", "Geschwistern, Fehlern) → können gezählt werden",
    "§ kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher", "Ausprägungen (Alter, Intelligenz, Temperatur) → müssen gemessen", "werden", "QUANTITATIV",
    "→ Echte Zahlen – Rechenoperationen möglich"],
  28: [VAR, "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei", "Experimenten)", "§ unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable",
    "erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)", "→ Unabhängige Variable (UV)",
    "§ abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A", "und B) oder beschreibt das interessierende Merkmal", "→ Abhängige Variable (AV)"],
};
const ANCHORS: Record<number, string[]> = {
  26: ["kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen (Geschlecht, Schulabschluss, Musikgeschmack)",
    "Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen (schwanger/nicht schwanger, Raucher/Nichtraucher, krank/gesund",
    "diskret: endliche Anzahl möglicher Ausprägungen (Anzahl von Geschwistern, Fehlern) → können gezählt werden",
    "kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher Ausprägungen (Alter, Intelligenz, Temperatur) → müssen gemessen werden"],
  28: ["unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)",
    "abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A und B)"],
};
const OPEN = {
  26: ["→ Keine echten Zahlen – keine Rechenoperationen möglich QUALITATIV", "QUANTITATIV → Echte Zahlen – Rechenoperationen möglich"],
  28: ["oder beschreibt das interessierende Merkmal → Abhängige Variable (AV)"],
};

// §1 the builder input
/** A gap call composed over fake reads (two files: „01_Statistik_I.pdf“ = S, „02_Statistik_I.pdf“ any other source). */
async function composed(input: BuilderTaskInput): Promise<ComposedCall> {
  const meta = (r: PageRef): PageMeta => ({ sourceId: r.sourceId, page: r.page, label: String(r.page), title: `Folie ${r.page}`, words: 60, hasTable: false, figureHeavy: false, textless: false, pictureBody: false });
  const unit = (id: string): UnitRow => ({ id, name: `Einheit ${id}`, kind: "Construct", kern: false, tier: "T2", pageFrom: 25, pageTo: 28, lectureId: "L1" });
  const reads: KnowledgeReads = {
    sources: async (_u, ids) => ids.map((id) => ({ id, name: id === S ? "01_Statistik_I.pdf" : "02_Statistik_I.pdf", format: "pdf", pageCount: 29 })),
    pages: async (_u, refs) => refs.filter((r) => r.page <= 29).map(meta),
    lecture: async () => ({ module: "Statistik I", moduleCode: "M2", lectureTitle: "Variablen", studentNote: "", existing: [] }),
    units: async (_u, ids) => ({ units: ids.map(unit), others: [], topics: [{ lectureId: "L1", title: "Variablen" }], module: "Statistik I", notation: "" }),
    facts: async () => [], contrasts: async () => [], nodes: async () => [],
  };
  const run: RunRecord = { id: "R", userId: "U", kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "Statistik I",
    priorityClass: 1, callCap: 40, callCount: 0, input: { kernCap: 3, t1Cap: 8 } };
  const ctx: ComposeContext = { userId: "U", language: "german", now: new Date("2026-10-05T12:00:00Z"), run, formatReminder: false, onlyKeys: null, coalesced: null,
    pdf: async () => Buffer.from("%PDF-1.4"), pageTexts: async (_s, ps) => new Map(ps.map((n) => [n, { text: `Text ${n}`, tableText: "" }])) };
  const task: TaskRecord<BuilderTaskInput> = { id: "t", runId: "R", userId: "U", key: "gap:1", role: "builder", tier: "pro", groupKey: "gap", priorityClass: 2, priority: 60,
    status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null, avoidLoginId: null,
    servedModel: null, notBefore: null, leadTaskId: null };
  return knowledgeIO(reads).builder.compose(ctx, task);
}
const gapBlock = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[pdf]")).find((t) => t.includes("<<<GAP_PAGES>>>")) ?? "";

async function main() {
  console.log("§1 the builder input (composeBuilder, unwrittenLines)");
  const at = (n: number): PageRef => ({ sourceId: S, page: n });
  const base: BuilderTaskInput = { family: "precision", unitIds: ["a"], pages: [at(26), at(28)], mode: "gap", gapPages: [at(26), at(28)], chunkOrder: 1 };
  const block = gapBlock(await composed({ ...base, gapLines: [{ sourceId: S, page: 26, lines: OPEN[26] }, { sourceId: S, page: 28, lines: OPEN[28] }] }));
  check("the open-line call: one PAGE / UNWRITTEN line per page under the page list, the lines as printed in „…“ joined by „ · “, behind the page data line",
    block === `${dataLine("page", "german")}\n<<<GAP_PAGES>>>\n26, 28\nPAGE 26 | UNWRITTEN: „${OPEN[26][0]}“ · „${OPEN[26][1]}“\nPAGE 28 | UNWRITTEN: „${OPEN[28][0]}“\n<<<END GAP_PAGES>>>`, block);
  const plain = gapBlock(await composed(base));
  check("…without gapLines the block is today's, byte for byte (no data line, no UNWRITTEN line)", plain === "<<<GAP_PAGES>>>\n26, 28\n<<<END GAP_PAGES>>>", plain);
  const T = "src-stat1-b", other = { sourceId: T, page: 3 };
  const two = gapBlock(await composed({ ...base, pages: [at(26), other], gapPages: [at(26), other], gapLines: [{ sourceId: S, page: 26, lines: OPEN[26] }] }));
  check("…over two files: FILE in front of the UNWRITTEN line, as on GAP_PAGES' own lines; a page without lines gets none",
    two.includes(`FILE: 01_Statistik_I.pdf | PAGES: 26\nFILE: 02_Statistik_I.pdf | PAGES: 3\nFILE: 01_Statistik_I.pdf | PAGE 26 | UNWRITTEN: „${OPEN[26][0]}“`)
    && !two.includes("PAGE 3 |"), two);
  const long = `Die Varianz ${"und die Standardabweichung ".repeat(12)}beschreiben die Streuung`;
  const cut = unwrittenLines([{ sourceId: S, page: 5, lines: [long, "  "] }], [at(5)], new Map());
  const quoted = /„(.*)“$/.exec(cut[0] ?? "")?.[1] ?? "";
  check("unwrittenLines: a line cut to UNWRITTEN_MAX_CHARS (200) with „…“; a blank line left out; none for a page without lines",
    UNWRITTEN_MAX_CHARS === 200 && quoted.length === 200 && quoted.endsWith("…") && long.startsWith(quoted.slice(0, -1).trimEnd()) && !cut[0].includes(" · ")
    && eq(unwrittenLines([], [at(5)], new Map()), []), cut);

  console.log("§2 the measure (silentOf, silentLines)");
  const words = (lines: readonly string[]) => lines.join(" ").split(/\s+/).length;
  const draft = (n: number) => ({ page: n, label: String(n), title: VAR, text: TEXT[n].join("\n"), tableText: "", words: words(TEXT[n]), hasTable: false, figureHeavy: false,
    textless: false, header: null, bodyWords: words(TEXT[n]), bodySparse: false, pictureBody: false });
  const source = { id: S, name: "01_Statistik_I.pdf", format: "pdf", layout: "slide", pageCount: 29, pages: [26, 27, 28].map((n) => (TEXT[n] ? draft(n) : { ...draft(26), page: n, text: VAR })),
    readerParts: [[1, 29]], stats: { textPages: 3, tablePages: 0, figurePages: 0, textlessPages: 0, words: 0 }, warnings: [] } as unknown as PreviewSource;
  const pf = (page: number, anchor: string, i: number): PreviewFact => ({ id: `f${page}.${i}`, handle: `F${i}`, unitId: "u-var", lectureId: "L1", sourceId: S, page, type: "definition",
    facet: "definition", tier: "T2", status: "verified", text: anchor, anchor, anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false,
    teachable: true, verifiedBy: null, verifyQuote: null, note: null });
  const unit: PreviewUnit = { id: "u-var", handle: "K1", name: "Variable", kind: "Construct", kern: false, tier: "T2", rank: "B", pageFrom: 26, pageTo: 28, buildState: "built",
    lectureId: "L1", card: null, memory: 0 };
  const task = (key: string): PreviewTask => ({ key, role: "builder", status: "done" } as unknown as PreviewTask);
  const run = (o: Partial<SilentRun> = {}): SilentRun => ({ tasks: [task("gap:0")], units: [unit], transcribed: [],
    lectures: [{ id: "L1", title: "Variablen", summary: "", buildState: "built", argument: [], coverage: { k1: { skips: [], uncovered: [], figures: [], units: { K1: { sourceId: S } } } } }],
    facts: [26, 28].flatMap((n) => ANCHORS[n].map((a, i) => pf(n, a, i))), taskPages: { "gap:0": [5] }, ...o });
  const s = silentOf([source], run());
  check("silentOf: the open lines over the run's final facts, by page (p26 2, p28 1), none given to a gap build",
    eq(s?.open, [{ page: "26", lines: 2, gap: false }, { page: "28", lines: 1, gap: false }]), s?.open);
  const line = (r: SilentRun) => silentLines(silentOf([source], r)).find((l) => l.startsWith("  open lines"));
  check("silentLines: one line in the bucket form, under the page lines", line(run()) === "  open lines on pages with kept facts 3 [p26 2, p28 1] = given to a gap build 0 [] + unplanned 3 [p26 2, p28 1]"
    && silentLines(s).indexOf(line(run()) as string) === 4, silentLines(s));
  check("…a page a gap build had counts as given", line(run({ taskPages: { "gap:0": [5], "gap:1": [26] } }))
    === "  open lines on pages with kept facts 3 [p26 2, p28 1] = given to a gap build 2 [p26 2] + unplanned 1 [p28 1]");
  check("…a run saved before P9e says the gap bucket is unknown", line(run({ taskPages: undefined }))?.includes("= given to a gap build – (a run saved before P9e) + unplanned 3") === true);
  check("…and a run without open lines prints no such line (its anchors read from pictures cover no printed line)",
    line(run({ facts: run().facts.map((f) => ({ ...f, anchorKind: "image" })) })) === undefined);

  if (failures) {
    console.error(`\n${failures} P9h6 unwritten-line check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll P9h6 unwritten-line checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
