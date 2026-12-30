// @suite teammeasure
/**
 * Konzept-Lernen team engine — the measure's unread bar (P9h5, SYS10-7 (3); `scripts/concept-team-silent.ts`,
 * `scripts/concept-team-measure.ts`), pure over a small saved preview shaped like run 10 (Statistik I): statistics content
 * only (root rule 12), Statistik I's own lines. Run 10's measure.txt named nothing of what ended empty: the screenshots p9 and
 * p11–p15 (never planned: a running sub-heading and their captions kept them over BODY_SPARSE_WORDS), p16 and p29 in no unit
 * and no skip, 8 of 25 units without a kept fact; run 9's p24 transcript in no unit and its empty Reader-T2 units likewise.
 * Pinned:
 *   §1 sparse pages not planned for the transcriber (`silentOf`): body words as the P9h5 extractor counts them (a PDF page
 *      without its running lines, a Word page as stored), at most `SPARSE_UNPLANNED_WORDS` (16 listed, 17 not); a planned page,
 *      a page a transcriber task asked, a trusted SKIP and a page of K1's unread ranges never; split by a kept fact; marked
 *      textless, figure-heavy and with the Reader's figure;
 *   §2 read pages in no unit and no skip over the coverage's spans (`unassignedPages`): given to a gap build, else a fact kept,
 *      else silent with its words, the facts that landed there and a stored transcript; a unit without a range holds page 1 as
 *      in the store; two sources by the unit's K1 source, labelled by place; a run saved before P9e (no task pages);
 *   §3 units without a kept fact, by page — nothing written, or why their facts went (`dropReason`, else the status) — a Kern
 *      and a gap build's own unit marked; units whose kept facts are none teachable apart; a teachable fact lists nothing;
 *   §4 the block's lines (`silentLines`); no block for a run without units;
 *   §5 the measure (`measureRun`, `measureLines`): the block right under the transcriber lines, before the accounting, and
 *      printed without a transcriber too; the drops table as before `dropReason` moved (R17); [P9h5 review, COR-1] a large figure
 *      (`largeFigure`, no picture body) is planned in the transcriber line and never named as unplanned.
 */
import { measureLines, measureRun } from "../scripts/concept-team-measure";
import { SPARSE_UNPLANNED_WORDS, dropReason, silentLines, silentOf, type SilentRun } from "../scripts/concept-team-silent";
import { BODY_SPARSE_WORDS, bodyWordsOf, wordsOf } from "../src/lib/concepts/concept-page-model";
import type { PreviewData, PreviewFact, PreviewRun, PreviewSource, PreviewTask, PreviewUnit } from "../scripts/concept-team-report";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Run 10's shape: a deck header and a running sub-heading over a row of screenshots (p2–p7), their captions the only body.
const H = "ZUM WARMWERDEN – WARUM STATISTIK?";
const R = "Beispiel: Absolutes und relatives Risiko";
type Page = PreviewSource["pages"][number];
/** A page draft as the extractor before P9h5 stored it: `bodyWords` with its running lines (P9b's count). */
const page = (n: number, text: string, o: Partial<Page> = {}): Page => {
  const header = o.header ?? null, body = bodyWordsOf(text, header);
  return {
    page: n, label: String(n), title: "", text, tableText: "", words: wordsOf(text), hasTable: false, figureHeavy: false, textless: false, header,
    bodyWords: body, bodySparse: body <= BODY_SPARSE_WORDS, pictureBody: false, ...o,
  };
};
const shot = (n: number, caption: string, o: Partial<Page> = {}) => page(n, `${H}\n${R}\n${caption}`, { header: H, ...o });
const PAGES: Page[] = [
  page(1, "VORLESUNG\nSTATISTIK I\nTHOMAS SCHÄFER"),
  shot(2, "Zahlen und Statistik und ihre Bedeutung: wie viele von 1.000 Personen profitieren von einer Maßnahme, wie viele erleben einen Schaden?"),
  shot(3, "Eine neue Studie erschien im Juli"),
  shot(4, "Die Pressemitteilung nennt eine Senkung des Risikos um zwanzig Prozent pro Jahrzehnt"),
  shot(5, "Absolut sinkt das Risiko von 5 auf 4 in je 1.000 also um 1 in 1.000"),
  shot(6, "Relativ sinkt es um 20 Prozent von 5 auf 4 und das klingt nach viel mehr Nutzen"),
  shot(7, "Fazit: Basisrate beachten", { pictureBody: true }),
  page(8, "DER FORSCHUNGSPROZESS", { textless: true }),
  page(9, "DER ERKENNTNISPROZESS\nZiele von Wissenschaft\nBESCHREIBEN ERKLÄREN VORHERSAGEN VERÄNDERN"),
  page(10, "HYPOTHESEN\nvorläufige Antworten auf Forschungsfragen"),
  page(11, "AUSBLICK STATISTIK II\ninferentielle Datenanalyse"),
  page(12, "LITERATUR"),
  page(13, "VARIABLEN IN DER PSYCHOLOGIE\nVariable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen\nVariablen beschreiben, erklären, vorhersagen und verändern"),
  page(14, "HYPOTHESEN IN DER PSYCHOLOGIE\nHypothesen: vorläufige/vermutete Antworten auf Forschungsfragen\nHypothesen verbinden Theorie und Empirie und stehen am Anfang oder am Ende"),
  page(15, "VARIABLEN IN DER PSYCHOLOGIE\nZwei Möglichkeiten der Beobachtbarkeit", { pictureBody: true }),
  page(16, "VARIABLEN IN DER PSYCHOLOGIE\nÜbung – wie kann man die folgenden Variablen charakterisieren?\nkategorial diskret kontinuierlich latent manifest\nDepressivität\nAbiturnote\nGewissenhaftigkeit"),
  page(17, "FORSCHUNGSPROZESS\nKonfirmatorische Forschung prüft Hypothesen, explorative Forschung sucht nach neuen Zusammenhängen in den Daten und erzeugt Hypothesen"),
];
const SOURCE = { id: "S", name: "01_Wissenschaft_Psychologie_I.pdf", format: "pdf", layout: "slide", pageCount: PAGES.length, pages: PAGES, readerParts: [[1, PAGES.length]],
  stats: { textPages: 16, tablePages: 0, figurePages: 0, textlessPages: 1, words: 0 }, warnings: [] } as unknown as PreviewSource;

const unit = (handle: string, name: string, tier: string, pageFrom: number | null, pageTo: number | null, o: Partial<PreviewUnit> = {}): PreviewUnit => ({
  id: `u-${handle}`, handle, name, kind: "Construct", kern: false, tier, rank: "B", pageFrom, pageTo, buildState: "built", lectureId: "L1", card: null, memory: 0, ...o,
});
const fact = (id: string, handle: string, page: number, status: string, note: string | null = null, o: Partial<PreviewFact> = {}): PreviewFact => ({
  id, handle: `F${id}`, unitId: `u-${handle}`, lectureId: "L1", sourceId: "S", page, type: "definition", facet: "definition", tier: "T1", status, text: `Fakt ${id}`, anchor: `Fakt ${id}`,
  anchorKind: "text", match: "exact", subjectFrom: "anchor", risk: false, framed: false, highRisk: false, teachable: status === "verified", verifiedBy: null, verifyQuote: null, note, ...o,
});
const task = (key: string, role: string, o: Partial<PreviewTask> = {}): PreviewTask => ({
  key, role, tier: "flash", status: "done", attempts: 1, calls: 1, model: "gemini-cli-flash-latest", servedModel: "gemini-3.8-flash-high", provider: "abo", login: null, ms: 60_000,
  inputTokens: 1000, outputTokens: 500, warnings: [], error: null, canaries: null, leftOut: false, ...o,
});
const UNITS: PreviewUnit[] = [
  unit("K1", "Absolutes vs. relatives Risiko", "T1", 2, 7, { kern: true }), unit("K2", "Ziele von Wissenschaft", "T2", 8, 10), unit("K3", "Basisrate", "T2", 5, 5),
  unit("K4", "Dichotome Variable", "T2", 6, 6), unit("K5", "Faktenbox", "T2", 7, 7), unit("K6", "Forschungsprozess", "T1", 3, 4, { kern: true, kind: "Method" }),
  unit("K7", "Konfirmatorische vs. explorative Forschung", "T2", 17, 17, { kind: "Method" }),
];
const FACTS: PreviewFact[] = [
  fact("1", "K1", 2, "verified"), fact("2", "K2", 9, "verified"), fact("3", "K1", 14, "verified"),
  fact("4", "K4", 6, "dropped", "slots:qualifier_missing:nur,moegliche"), fact("5", "K4", 6, "duplicate", "duplicate"),
  fact("6", "K5", 7, "figure_pending"), fact("7", "K6", 3, "conflicted", "settled:T2,conflict_of:x"),
  fact("8", "K7", 17, "dropped", "partly: nur Hypothesen prüfen genannt"),
  fact("9", "K2", 15, "dropped", "anchor:not_found"), fact("10", "K2", 15, "dropped", "unsupported: Der Begriff kommt auf Seite 15 nicht vor."),
];
const K1_UNITS = Object.fromEntries(["K1", "K2", "K3", "K4", "K5", "K6"].map((h) => [h, { sourceId: "S", precision: false, pagesUnverified: false }]));
const K1 = {
  topicRef: "T1", skips: [{ sourceId: "S", page: 1, reason: "Titelfolie" }, { sourceId: "S", page: 12, reason: "Literaturhinweise" }],
  uncovered: [{ sourceId: "S", from: 11, to: 11 }], units: K1_UNITS,
  figures: [{ sourceId: "S", page: 9, type: "diagram", shows: "Vier Ziele von Wissenschaft", handles: ["K2"], textInLayer: "yes" }],
};
const TASK_PAGES = { "transcribe:S:0": [7, 10, 15], "gap:0": [13] };
const run = (o: Partial<PreviewRun> & { taskPages?: Record<string, number[]> } = {}): PreviewRun & { taskPages?: Record<string, number[]> } => ({
  id: "R", status: "done", error: null, callCount: 4, callCap: 40, wallMs: 600_000, message: "", stopped: null, phases: [],
  tasks: [task("reader:0", "reader"), task("transcribe:S:0", "transcriber"), task("build:construct:0", "builder"), task("gap:0", "builder"), task("verify:settle:0", "verifier")],
  lectures: [{ id: "L1", title: "Forschungsprozess, Hypothesen und Variablen", summary: "", buildState: "built", argument: [], coverage: { k1: K1 } }],
  units: UNITS, facts: FACTS, edges: [], memory: { rows: 0, byKind: {}, byTier: {}, sweepOnly: 0, bothDates: 0, firstDue: null }, leftOutRoles: [],
  transcribed: [{ sourceId: "S", pages: [7, 15] }], taskPages: TASK_PAGES, ...o,
});
const of = (sources: PreviewSource[], r: SilentRun) => silentOf(sources, r);

console.log("§1 sparse pages not planned for the transcriber");
{
  const s = of([SOURCE], run());
  check("the threshold: twice the planner's line", SPARSE_UNPLANNED_WORDS === 2 * BODY_SPARSE_WORDS && SPARSE_UNPLANNED_WORDS === 16);
  check("run 10's shape: the captions without their running sub-heading (6, 12, 16 body words) and a textless page with nothing kept; a page with a kept fact apart, the Reader's figure marked",
    eq(s?.sparse, { quiet: [{ page: "3", notes: ["6"] }, { page: "4", notes: ["12"] }, { page: "5", notes: ["16"] }, { page: "8", notes: ["2", "textless"] }],
      kept: [{ page: "9", notes: ["9", "Reader: diagram"] }] }), s?.sparse);
  check("…p4 is named only through the P9h5 count: stored with its running line it holds 17", PAGES[3].bodyWords === 17 && PAGES[4].bodyWords === 21);
  check("…never p6 (17 body words), the planned p7 and p15, p10 that a transcriber task asked, the skipped p1 and p12, nor p11 in K1's unread range",
    !["6", "7", "15", "10", "1", "12", "11"].some((p) => [...(s?.sparse.quiet ?? []), ...(s?.sparse.kept ?? [])].some((x) => x.page === p)));
  const word = of([{ ...SOURCE, format: "docx" } as unknown as PreviewSource], run());
  check("a Word source keeps P9b's stored count (no running lines): p3 holds 11, p4 and p5 17 and 21", eq(word?.sparse.quiet.map((p) => p.notes[0]), ["11", "2"])
    && eq(word?.sparse.quiet.map((p) => p.page), ["3", "8"]), word?.sparse);
  const heavy = of([{ ...SOURCE, pages: PAGES.map((p) => (p.page === 3 ? { ...p, figureHeavy: true } : p)) }], run());
  check("a figure-heavy page is marked", eq(heavy?.sparse.quiet[0], { page: "3", notes: ["6", "figure-heavy"] }), heavy?.sparse.quiet[0]);
}

console.log("§2 read pages in no unit and no skip");
{
  const s = of([SOURCE], run());
  check("p13 given to a gap build, p14 holding a kept fact (an anchor of another unit landed there), p15 and p16 silent; never the skips p1/p12 or p11 in K1's unread range",
    eq(s?.unassigned, { gap: ["13"], kept: ["14"], silent: [{ page: "15", notes: ["8 words", "2 facts landed, none kept", "transcript read"] }, { page: "16", notes: ["21 words"] }] }), s?.unassigned);
  const older = of([SOURCE], run({ taskPages: undefined }));
  check("a run saved before P9e (no task pages): the gap bucket unknown, p13 counts silent", older?.unassigned.gap === null && eq(older?.unassigned.silent.map((p) => p.page), ["13", "15", "16"]), older?.unassigned);
  const open = { ...K1, skips: [{ sourceId: "S", page: 12, reason: "Literaturhinweise" }] };
  const lectures = (k1: object) => [{ id: "L1", title: "x", summary: "", buildState: "built", argument: [], coverage: { k1 } }];
  const unskipped = of([SOURCE], run({ lectures: lectures(open) }));
  const held = of([SOURCE], run({ lectures: lectures(open), units: [...UNITS, unit("K8", "Variable", "T2", null, null)] }));
  check("p1 without its SKIP is silent; a unit without a range holds page 1, as the store's spans do (`computeAndStoreCoverage`)",
    unskipped?.unassigned.silent[0]?.page === "1" && held?.unassigned.silent[0]?.page === "15", [unskipped?.unassigned.silent, held?.unassigned.silent]);
  const two = (id: string) => ({ ...SOURCE, id, pageCount: 2, pages: [page(1, "Lagemaße und Streuungsmaße der deskriptiven Statistik im Überblick: Mittelwert, Median, Modus, Spannweite, Varianz und Standardabweichung mit Beispielen"), page(2, "Median und Modus")] }) as unknown as PreviewSource;
  const k1two = { topicRef: "T1", skips: [], uncovered: [], figures: [], units: { K1: { sourceId: "S" }, K2: { sourceId: "T" } } };
  const both = of([two("S"), two("T")], run({ lectures: lectures(k1two), units: [unit("K1", "Lagemaße", "T1", 1, 1), unit("K2", "Median", "T2", 2, 2)], facts: [], transcribed: [], taskPages: {} }));
  check("two sources: a unit holds its K1 source's pages only, labels carry the source's place (S p2 = „1:2“, T p1 = „2:1“), the sparse line too",
    eq(both?.unassigned.silent.map((p) => p.page), ["1:2", "2:1"]) && eq(both?.sparse.quiet.map((p) => p.page), ["1:2", "2:2"]), both);
}

console.log("§3 units without a kept fact");
{
  const s = of([SOURCE], run());
  check("by page: a Kern whose one fact is conflicted, a unit with nothing written, one whose facts were dropped and duplicate, a gap build's own unit (not in K1)",
    eq(s?.empty, [
      { tier: "T1", name: "Forschungsprozess", pages: "p3–4", kern: true, gap: false, facts: [{ reason: "conflicted", n: 1 }] },
      { tier: "T2", name: "Basisrate", pages: "p5", kern: false, gap: false, facts: [] },
      { tier: "T2", name: "Dichotome Variable", pages: "p6", kern: false, gap: false, facts: [{ reason: "duplicate", n: 1 }, { reason: "slots:qualifier_missing", n: 1 }] },
      { tier: "T2", name: "Konfirmatorische vs. explorative Forschung", pages: "p17", kern: false, gap: true, facts: [{ reason: "partly", n: 1 }] },
    ]), s?.empty);
  check("…the unit whose kept fact waits for his tap apart; a unit with a teachable fact (K1, K2) in neither list",
    eq(s?.untaught, [{ tier: "T2", name: "Faktenbox", pages: "p7", kern: false, gap: false, facts: [{ reason: "figure_pending", n: 1 }] }]) && s?.units === 7, s?.untaught);
  const noK1 = of([SOURCE], run({ lectures: [{ id: "L1", title: "x", summary: "", buildState: "built", argument: [], coverage: {} }] }));
  check("a lecture without a K1 record marks no gap unit", noK1?.empty.every((u) => !u.gap) === true);
  check("`dropReason` moved verbatim (R17): the note's first reason, a slot check's kind, duplicate, no note",
    dropReason({ status: "dropped", note: "slots:qualifier_missing:nur,moegliche" }) === "slots:qualifier_missing" && dropReason({ status: "duplicate", note: null }) === "duplicate"
    && dropReason({ status: "dropped", note: "partly: nur Datenanalyse genannt" }) === "partly" && dropReason({ status: "dropped", note: null }) === "(no note)");
}

console.log("§4 the block's lines");
{
  const lines = silentLines(of([SOURCE], run()));
  check("the head, the two page lines in the bucket line's form, one unit a line", eq(lines, [
    "",
    "unread bar (P9h5, SYS10-7): pages no transcriber or unit took, units that kept nothing",
    "  sparse pages not planned for the transcriber (body words ≤ 16, running lines aside — a picture may hold what they say) 5 = nothing kept 4 [3 (6), 4 (12), 5 (16), 8 (2; textless)] + a fact kept 1 [9 (9; Reader: diagram)]",
    "  read pages in no unit and no skip 4 = given to a gap build 1 [13] + a fact kept 1 [14] + silent 2 [15 (8 words; 2 facts landed, none kept; transcript read), 16 (21 words)]",
    "  units without a kept fact (4 of 7, any tier; nothing written for 1):",
    "    T1 Kern „Forschungsprozess“ p3–4 — 1 written, none kept: conflicted 1",
    "    T2 „Basisrate“ p5 — nothing written",
    "    T2 „Dichotome Variable“ p6 — 2 written, none kept: duplicate 1, slots:qualifier_missing 1",
    "    T2 „Konfirmatorische vs. explorative Forschung“ p17 (gap unit) — 1 written, none kept: partly 1",
    "  units whose kept facts are none teachable (1; figure_pending waits for his tap):",
    "    T2 „Faktenbox“ p7 — figure_pending 1",
  ]), lines);
  const older = silentLines(of([SOURCE], run({ taskPages: undefined })));
  check("a run saved before P9e says the gap bucket is unknown", older[3].startsWith("  read pages in no unit and no skip 4 = given to a gap build – (a run saved before P9e) + a fact kept 1 [14] + silent 3 [13 (21 words)"), older[3]);
  const quiet = silentLines(of([SOURCE], run({ units: [unit("K1", "Absolutes vs. relatives Risiko", "T1", 1, 17)], facts: [FACTS[0]] })));
  check("nothing to name: every count 0, the unit lines end without a colon", quiet.includes("  units without a kept fact (0 of 1, any tier; nothing written for 0)")
    && quiet.includes("  units whose kept facts are none teachable (0; figure_pending waits for his tap)") && quiet[3].includes(" 0 = given to a gap build 0 [] + a fact kept 0 [] + silent 0 []"), quiet);
  check("no block for a run without units (it never reached the Reader's join)", of([SOURCE], run({ units: [] })) === null && silentLines(null).length === 0);
}

console.log("§5 the measure: the block under the transcriber lines");
{
  const data = { sources: [SOURCE] } as Pick<PreviewData, "sources">;
  const m = measureRun(data, run());
  check("`measureRun` carries the block", eq(m.silent, of([SOURCE], run())));
  const lines = measureLines(m);
  const t = lines.findIndex((l) => l.startsWith("transcriber: 2 picture-body page(s) planned [7, 15]"));
  const head = lines.indexOf("unread bar (P9h5, SYS10-7): pages no transcriber or unit took, units that kept nothing");
  const calls = lines.findIndex((l) => l.startsWith("transcriber calls"));
  check("right under the transcriber line and its bucket line, before the accounting's transcriber calls",
    t > 0 && lines[t + 1].startsWith("  planned 2 = transcript read 2") && lines[t + 2] === "" && head === t + 3 && calls > head + 9, [t, head, calls]);
  check("…its lines as `silentLines` prints them", eq(lines.slice(head - 1, head + 10), silentLines(m.silent)), lines.slice(head - 1, head + 10));
  check("the drops table as before the move: by `dropReason` (a conflicted fact is no drop)", ["     1  duplicate", "     1  partly", "     1  slots:qualifier_missing", "     1  unsupported", "     1  anchor:not_found"]
    .every((l) => lines.includes(l)) && !lines.includes("     1  conflicted"), lines.filter((l) => /^ {5}\d/.test(l)));
  const bare = measureLines(measureRun({ sources: [{ ...SOURCE, pages: PAGES.map((p) => ({ ...p, pictureBody: false })) }] } as Pick<PreviewData, "sources">,
    run({ tasks: [task("reader:0", "reader")], taskPages: {}, transcribed: [] })));
  check("a run without a transcriber and without a planned page prints no transcriber line but the block (p7 and p15 now unplanned)",
    !bare.some((l) => l.startsWith("transcriber:")) && bare.some((l) => l.startsWith("  sparse pages not planned for the transcriber") && l.includes("7 (3)") && l.includes("15 (8)")),
    bare.filter((l) => l.startsWith("  sparse")));
  check("a run without units prints no block", !measureLines(measureRun(data, run({ units: [] }))).some((l) => l.startsWith("unread bar")));
  const big = measureLines(measureRun({ sources: [{ ...SOURCE, pages: PAGES.map((p) => (p.page === 4 ? { ...p, largeFigure: true } : p)) }] } as Pick<PreviewData, "sources">, run()));
  const sparseLine = big.find((l) => l.startsWith("  sparse pages not planned for the transcriber")) ?? "";
  check("[P9h5 review, COR-1] a large figure is planned beside the picture bodies, no picture body: the transcriber line lists p4, the silent block no longer names it",
    big.some((l) => l.startsWith("transcriber: 3 picture-body page(s) planned [4, 7, 15]")) && !/[[ ]4 \(/.test(sparseLine) && /[[ ]5 \(/.test(sparseLine), [big.filter((l) => l.startsWith("transcriber")), sparseLine]);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall teammeasure checks passed (P9h5)");
