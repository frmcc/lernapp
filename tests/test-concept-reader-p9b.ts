// @suite conceptknowledge
// Konzept-Lernen team engine — the Reader join across a whole upload since P9b (`concept-reader-join.ts ›
// reduceReader`, `concept-reader-upload.ts › repeatSkips`), pure; a statistics deck (root rule 12). Seventh file of
// `npm run test:conceptknowledge` (split from tests/test-concept-reader-join.ts for its size cap).
/*
 * What is pinned (the Hämatologie run's Should 1, 2026-09-28):
 *   §5 far ranges and repeated pages: two parts' ranges of one unit join only ≤ `READER_JOIN_GAP`
 *      pages apart, else the stronger proposal keeps its place (with or without an anchor); a page
 *      repeating a skipped page is skipped, a shared running header is no repeat.
 *   §6 [P9h, decision 1] the bench (`ReaderJoin.kernBench`): per part that read, its Kern proposals as
 *      join handles in reply order — a likely repeat, a unit not proposed and a failed part left out, a
 *      unit named twice in one part once —, the Kern pick within the cap unchanged by it; [P9h2, K4] a
 *      unit whose pages lie outside the part (no page in its range — a far proposal whose place the join
 *      kept in another part —, or another source) left out of its bench, one on a page both parts read
 *      on both, one without pages or a found anchor kept.
 */
// SECTIONS (grep "^// §"):
//   §5 far ranges, repeated pages · §6 the bench (§1–§4: tests/test-concept-reader-join.ts)
import type { KnowledgePage, ReaderPart, ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import { reduceReader, type JoinedUnit } from "../src/lib/concepts/concept-reader-join";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A page of a statistics lecture. */
function page(sourceId: string, n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage {
  return { sourceId, page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}

// §5 far ranges and repeated pages (P9b)
console.log("far ranges and repeated pages");
{
  // A statistics deck with a running header, a picture page that carries only the header, and the
  // outline shown again at the end.
  const HEADER = "Statistik I – Deskriptive Statistik";
  const OUTLINE = "Gliederung der Vorlesung\nLagemaße und Streuungsmaße\nKorrelation und Regression\nDer t-Test für zwei Gruppen\nZusammenfassung und Ausblick";
  const S5 = [
    page("S5", 1, "Gliederung", OUTLINE),
    page("S5", 2, "Lagemaße", `${HEADER}\nDer Median teilt die geordneten Werte in zwei Hälften.\nDie Spannweite ist die Differenz aus Maximum und Minimum.`),
    page("S5", 3, HEADER, HEADER, { figureHeavy: true }),
    page("S5", 4, "Streuung", `${HEADER}\nDie Varianz misst die Streuung um den Mittelwert.`),
    ...Array.from({ length: 6 }, (_, i) => page("S5", 5 + i, `Beispiel ${i + 1}`, `${HEADER}\nBeispielrechnung ${i + 1} mit den Werten der Stichprobe`)),
    page("S5", 11, "Median und Ausreißer", `${HEADER}\nDer Median ist robust gegen Ausreißer.`),
    page("S5", 12, HEADER, HEADER, { figureHeavy: true }),
    page("S5", 13, "Gliederung", OUTLINE),
  ];
  const unit = (key: string, name: string, kind: string, extra: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
    key, topic: "T1", name, kind, kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages: "", anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-", ...extra,
  });
  const parts: ReaderPart[] = [
    { key: "reader:0", sourceId: "S5", pages: [1, 7], reply: {
      map: { materialLanguage: "Deutsch", discipline: "statistics", subfield: "Deskriptive Statistik", moduleFit: "ja", notation: "-", argument: "", skip: "S. 1: Gliederung; S. 3: Bild ohne Text" },
      topics: [{ key: "T1", title: "Lagemaße", summary: "" }],
      units: [unit("U1", "Median", "Begriff", { pages: "2", anchor: "„Der Median teilt die geordneten Werte in zwei Hälften.“" }), unit("U2", "Varianz", "Konstrukt", { pages: "4" }),
        unit("U3", "Spannweite", "Begriff", { tier: "T3", pages: "2", anchor: "„Die Spannweite ist die Differenz aus Maximum und Minimum.“" })],
      figures: [], hints: [], lastPageRead: 7,
    } },
    { key: "reader:1", sourceId: "S5", pages: [7, 13], reply: {
      map: null, topics: [{ key: "T1", title: "Robuste Kennwerte", summary: "" }],
      units: [unit("U1", "Median", "Konstrukt", { kern: "ja — robust gegen Ausreißer", tier: "T1", pages: "11", anchor: "„Der Median ist robust gegen Ausreißer.“" }),
        unit("U2", "Varianz", "Konstrukt", { pages: "6" }), unit("U3", "Spannweite", "Begriff", { pages: "10" })],
      figures: [], hints: [], lastPageRead: 13,
    } },
  ];
  const j = reduceReader(parts, { pages: S5, kernCap: 2 });
  const u = (name: string) => j.units.find((x) => x.name === name) as JoinedUnit;
  const topicTitle = (x: JoinedUnit) => j.topics.find((t) => t.ref === x.topicRef)?.title;
  check("ranges 9 pages apart: the stronger proposal (Kern, T1, p. 11) takes pages, anchor, topic and KIND; warned",
    u("Median").pageFrom === 11 && u("Median").pageTo === 11 && !u("Median").pagesUnverified && u("Median").anchor === "Der Median ist robust gegen Ausreißer."
    && u("Median").kind === "Construct" && topicTitle(u("Median")) === "Robuste Kennwerte" && u("Median").kern
    && j.warnings.some((w) => w.startsWith("unit Median:") && w.endsWith("kept 11–11, 2–2 too")), JSON.stringify(u("Median")));   // [P9h6, run-12 S5] the other range too
  check("a stronger far proposal without an anchor still moves the place: the old anchor does not pull the pages back (T2 on p. 10 beats T3 on p. 2)",
    u("Spannweite").pageFrom === 10 && u("Spannweite").pageTo === 10 && u("Spannweite").pagesUnverified && u("Spannweite").tier === "T2", JSON.stringify(u("Spannweite")));
  check("ranges 2 pages apart union (4–6), unwarned", u("Varianz").pageFrom === 4 && u("Varianz").pageTo === 6 && !j.warnings.some((w) => w.startsWith("unit Varianz:")));
  check("the outline shown again (p. 13) repeats the skipped p. 1: skipped too; a page sharing only the running header with a skipped page (p. 12) is not",
    eq(j.skips.map((s) => `${s.page}:${s.reason}`), ["1:Gliederung", "3:Bild ohne Text", "13:Wiederholung von S. 1"])
    && j.warnings.includes("S. 13 skipped: it repeats the skipped S. 1"), JSON.stringify(j.skips));
}

// §6 the bench (P9h)
console.log("the bench: each part's Kern proposals for the hand-over at the settle");
{
  const S6 = [
    page("S6", 1, "Streuung", "Die Varianz misst die Streuung um den Mittelwert.\nDie Standardabweichung (SD) ist die Wurzel aus der Varianz."),
    page("S6", 2, "Lage", "Der Mittelwert ist der Schwerpunkt der Werte.\nDie Spannweite ist die Differenz aus Maximum und Minimum."),
    page("S6", 3, "Tests", "Der Welch-Test vergleicht zwei Mittelwerte bei ungleichen Varianzen."),
  ];
  const unit = (key: string, name: string, kern: string, pages: string): ReaderUnitReply => ({
    key, topic: "T1", name, kind: "Begriff", kern, tricky: "nein", tier: "T1", precision: "nein", setLike: "nein", pages, anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-",
  });
  const reply = (units: ReaderUnitReply[]) => ({ map: null, topics: [{ key: "T1", title: "Streuung und Tests", summary: "" }], units, figures: [], hints: [], lastPageRead: null });
  const parts: ReaderPart[] = [
    { key: "reader:0", sourceId: "S6", pages: [1, 2], reply: reply([
      unit("U1", "Varianz", "ja", "1"), unit("U2", "Standardabweichung (SD)", "ja", "1"), unit("U3", "Mittelwert", "ja", "2"),
      unit("U4", "Spannweite", "nein", "2"), unit("U5", "Standardabweichung", "ja", "1")]) },
    { key: "reader:1", sourceId: "S6", pages: [3, 3], reply: reply([unit("U1", "Welch-Test", "ja", "3"), unit("U2", "Varianz", "ja", "3")]) },
    { key: "reader:2", sourceId: "S6", pages: [4, 5], reply: null },
  ];
  const j = reduceReader(parts, { pages: S6, kernCap: 2, known: [{ id: "old-mean", name: "Der Mittelwert" }] });
  const h = (name: string) => j.units.find((x) => x.name.startsWith(name))?.handle;
  check("each part's proposals in reply order: the likely repeat (Mittelwert), the unit not proposed and the failed part left out, the SD named twice listed once",
    j.units.filter((x) => x.name.startsWith("Standardabweichung")).length === 1
    && eq(j.kernBench, [{ part: "reader:0", handles: [h("Varianz"), h("Standardabweichung")] }, { part: "reader:1", handles: [h("Welch-Test"), h("Varianz")] }]), JSON.stringify(j.kernBench));
  check("…the Kern pick within the cap is the join's own: each part's first proposal (Varianz, Welch-Test)",
    eq(j.units.filter((x) => x.kern).map((x) => x.name), ["Varianz", "Welch-Test"]), JSON.stringify(j.units.map((x) => `${x.name}:${x.kern}`)));
  check("…no part read, no bench", eq(reduceReader([parts[2]], { pages: S6, kernCap: 2 }).kernBench, []));

  // [P9h2, K4] A unit whose pages lie outside the part leaves that part's bench. Two parts of one deck share p5; a second
  // source has two pages, so S7's p2 is outside its part by the source alone.
  const S7 = [
    ...["Lagemaße", "Streuung", "Standardabweichung", "Spannweite", "Konfidenzintervall", "t-Test", "Welch-Test", "Effektstärke", "Rückblick", "Ausblick"]
      .map((title, i) => page("S7", i + 1, title, `${title}\nFolie ${i + 1} der Vorlesung Statistik I`)),
    page("S8", 1, "Übung", "Übung\nMedian einer Stichprobe"), page("S8", 2, "Lösung", "Lösung\nVarianz einer Stichprobe"),
  ];
  const far: ReaderPart[] = [
    { key: "reader:0", sourceId: "S7", pages: [1, 5], reply: reply([unit("U1", "Varianz", "ja", "2"), unit("U2", "Standardabweichung", "ja", "3"), unit("U3", "Konfidenzintervall", "ja", "5")]) },
    { key: "reader:1", sourceId: "S7", pages: [5, 10], reply: reply([
      unit("U1", "t-Test", "ja", "6"), unit("U2", "Standardabweichung", "ja", "9"), unit("U3", "Konfidenzintervall", "ja", "5"), unit("U4", "Effektstärke", "ja", "")]) },
    { key: "reader:2", sourceId: "S8", pages: [1, 2], reply: reply([unit("U1", "Varianz", "ja", "2"), unit("U2", "Median", "ja", "1")]) },
  ];
  const k = reduceReader(far, { pages: S7, kernCap: 3 });
  const hk = (name: string) => k.units.find((x) => x.name === name)?.handle;
  const at = (name: string) => { const x = k.units.find((y) => y.name === name); return x ? `${x.sourceId}:${x.pageFrom}–${x.pageTo}` : "-"; };
  check("[P9h2] pages outside the part leave its bench: Standardabweichung (kept at p3, the first part's place, 6 pages from the second's p9) and Varianz (kept on S7's p2, not S8's) leave the later benches",
    at("Standardabweichung") === "S7:3–3" && at("Varianz") === "S7:2–2"
    && eq(k.kernBench.find((b) => b.part === "reader:1")?.handles, [hk("t-Test"), hk("Konfidenzintervall"), hk("Effektstärke")])
    && eq(k.kernBench.find((b) => b.part === "reader:2")?.handles, [hk("Median")]), `${JSON.stringify(k.kernBench)} ${at("Standardabweichung")} ${at("Varianz")}`);
  check("[P9h2] …a unit on the page both parts read stays on both benches, one without pages or a found anchor (Effektstärke) on its own",
    at("Konfidenzintervall") === "S7:5–5" && eq(k.kernBench.find((b) => b.part === "reader:0")?.handles, [hk("Varianz"), hk("Standardabweichung"), hk("Konfidenzintervall")])
    && k.warnings.includes("unit Effektstärke: no pages and no anchor found"), JSON.stringify(k.kernBench));
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (reader join, P9b).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (reader join, P9b).");
