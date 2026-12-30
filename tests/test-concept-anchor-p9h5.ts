// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9h5 part A, SYS10-4: an anchor stays on its cited page (`concept-anchor-locate.ts ›
 * searchOrder`, `› locateOrdered`, `concept-anchor.ts › locateAnchorOrMiss`). Statistics fixtures only (rule 12): run 10's
 * Statistik I deck, its p7 outline and p23's transcribed research process. Eighth file of `npm run test:conceptanchor`.
 * HEAD (d14354d) searched every page's own text before any transcript, so run 10's step 8 „Datenanalyse“ (a box of p23's
 * transcript, cited p23) landed on p7's wrapped outline line „DATENANALYSE“ twice (build and repair), and run 9's p20
 * „4 Blutgruppen“ on p25. Pins, each beside its HEAD outcome:
 *   1. run 10's shape: the cited page whole first — p23's transcript before p7's own text; p7 cited keeps p7; all ten
 *      anchors of the builder's set on p23; beyond the cited page today's order (±1 and the rest, own texts first);
 *   2. a 1–3-word anchor never leaves a cited page that holds it, its transcript included: twice there `too_short`,
 *      inside a line `not_line_aligned`; a cited page without a transcript no longer loses it to another's transcript;
 *   3. a long anchor likewise: the cited page's transcript before another page's own text, its own text before its
 *      transcript, its skeleton before another page's exact; a page break into the cited page from the page before stays
 *      exact on that first page (never the cited page's fuzzy); run 9's shape, a count label read from a picture;
 *   4. through `reduceBuild`: the research process's ten members all on p23 (`image`), none on p7 — the set 10 of 10.
 */
import { applyTranscripts, locateAnchorOrMiss, type PageText } from "../src/lib/concepts/concept-anchor";
import { searchOrder } from "../src/lib/concepts/concept-anchor-locate";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { nameLexicon } from "../src/lib/concepts/concept-anchor";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const pg = (page: number, lines: readonly string[], title = lines[0] ?? "", extra: Partial<KnowledgePage> = {}): KnowledgePage =>
  ({ sourceId: "s1", page, text: lines.join("\n"), tableText: "", figureHeavy: false, textless: false, title, words: lines.join(" ").split(/\s+/).length, ...extra });
/** The locator's answer as „level@page“ (+ „:img“ from a transcript, „:amb“ ambiguous), or „miss:<reason>“. */
const at = (anchor: string, pages: readonly PageText[], page: number, sourceId: string | undefined = "s1") => {
  const r = locateAnchorOrMiss(anchor, pages, sourceId ? { sourceId, page } : { page });
  return "miss" in r ? `miss:${r.miss}` : `${r.level}@${r.page}${r.fromImage ? ":img" : ""}${r.ambiguous ? ":amb" : ""}`;
};

// Run 10's deck (Statistik I, lecture 1): p7 the outline (text layer), p22 a text page, p23 the research process as a picture
// (title only; its ten boxes in the transcript), p24 a text page.
const OUTLINE = pg(7, ["AUSBLICK AUF DIE VORLESUNG", "DIE WISSENSCHAFTLICHE SICHT AUF DEN MENSCHEN",
  "DATEN BESCHREIBEN UND FORSCHUNGSFRAGEN BEANTWORTEN – DESKRIPTIVE DATENANALYSE", "HYPOTHESEN | VARIABLEN | MESSEN",
  "§ | TABELLEN UND ABBILDUNGEN | GRAFISCHE DATENANALYSE", "AUSBLICK STATISTIK II:",
  "ERKENNTNISSE AUS STUDIEN VERALLGEMEINERN UND HYPOTHESEN PRÜFEN – INFERENTIELLE", "DATENANALYSE"]);
const STEPS = ["Wundern, Raten, Fragen", "bei konfirmatorischer Forschung:", "Theorie", "bei konfirmatorischer Forschung:", "Forschungshypothese",
  "bei explorativer Forschung:", "Forschungsfrage", "Operationalisierung", "Durchführung der Studie und Messung", "Daten", "Datenanalyse",
  "Interpretation", "Implikation für die Theorie"];
const DECK = applyTranscripts([
  OUTLINE,
  pg(22, ["DER ERKENNTNISPROZESS", "Wie kommt die Wissenschaft zu ihren Erkenntnissen?"]),
  pg(23, ["DER FORSCHUNGSPROZESS"], "DER FORSCHUNGSPROZESS", { textless: true, words: 2, bodySparse: true, pictureBody: true }),
  pg(24, ["HYPOTHESEN IN DER PSYCHOLOGIE", "Hypothesen: vorläufige/vermutete Antworten auf Forschungsfragen"]),
], [{ sourceId: "s1", page: 23, lines: STEPS }]);
/** The builder's ten anchors for the set „Der Forschungsprozess“ (run 10's build:precision:0, F1–F10). */
const ANCHORS = ["Wundern, Raten, Fragen", "bei konfirmatorischer Forschung: Theorie", "bei konfirmatorischer Forschung: Forschungshypothese",
  "bei explorativer Forschung: Forschungsfrage", "Operationalisierung", "Durchführung der Studie und Messung", "Daten", "Datenanalyse",
  "Interpretation", "Implikation für die Theorie"];

// 1. Run 10's shape
console.log("SYS10-4: run 10's p23 and p7 (P9h5)");
check("1a. „Datenanalyse“ cited p23 stays on p23, read from its transcript (HEAD: exact@7, p7's wrapped outline line)",
  at("Datenanalyse", DECK, 23) === "exact@23:img", at("Datenanalyse", DECK, 23));
check("1b. …cited p7 it stays on p7's own line; cited without a source (`readEscapes`) the same",
  at("Datenanalyse", DECK, 7) === "exact@7" && at("Datenanalyse", DECK, 23, undefined) === "exact@23:img", [at("Datenanalyse", DECK, 7), at("Datenanalyse", DECK, 23, undefined)]);
check("1c. all ten anchors of the builder's set stand on p23 (HEAD: nine, step 8 on p7)",
  ANCHORS.every((a) => at(a, DECK, 23) === "exact@23:img"), ANCHORS.map((a) => at(a, DECK, 23)));
check("1d. beyond the cited page the order is today's: cited p22 (a neighbour, holding nothing) finds p7's own line before p23's transcript",
  at("Datenanalyse", DECK, 22) === "exact@7", at("Datenanalyse", DECK, 22));
const so = searchOrder(DECK, { sourceId: "s1", page: 23 });
check("1e. searchOrder: the tiers are the cited page, then ±1 and the rest; a page break into the cited page may start on it or the page before",
  so.tiers[0].map((p) => p.page).join() === "23" && so.tiers[1].map((p) => p.page).join() === "22,24,7" && so.breaks.map((p) => p.page).join() === "23,22"
  && so.order.map((p) => p.page).join() === "23,22,24,7", { tiers: so.tiers.map((t) => t.map((p) => p.page)), breaks: so.breaks.map((p) => p.page) });

// 2. Short anchors never leave a cited page that holds them
console.log("short anchors and the cited page's transcript (P9h5)");
{
  const elsewhere = pg(5, ["Streuungsmaße", "Varianz", "Spannweite"]);
  const twice = applyTranscripts([pg(3, ["Boxplot"]), elsewhere], [{ sourceId: "s1", page: 3, lines: ["Varianz", "Median", "Varianz"] }]);
  const inLine = applyTranscripts([pg(3, ["Boxplot"]), elsewhere], [{ sourceId: "s1", page: 3, lines: ["die Varianz der Stichprobe"] }]);
  check("2a. the cited page's transcript holds it twice: too_short; only inside a line: not_line_aligned (HEAD both: exact@5)",
    at("Varianz", twice, 3) === "miss:too_short" && at("Varianz", inLine, 3) === "miss:not_line_aligned", [at("Varianz", twice, 3), at("Varianz", inLine, 3)]);
  check("2b. …the other page cited still finds its own line; a page holding it nowhere leaves for the one that does",
    at("Varianz", twice, 5) === "exact@5" && at("Spannweite", twice, 3) === "exact@5", [at("Varianz", twice, 5), at("Spannweite", twice, 3)]);
  // HEAD's hole: the own-text pass kept the cited page, the transcript pass searched only the transcribed pages.
  const hole = applyTranscripts([pg(3, ["Lagemaße", "Median", "Modus", "Median"]), pg(6, ["Kennwerte"])], [{ sourceId: "s1", page: 6, lines: ["Median"] }]);
  check("2c. a cited page without a transcript that holds it twice is too_short, never another page's transcript line (HEAD: exact@6:img)",
    at("Median", hole, 3) === "miss:too_short" && at("Median", hole, 6) === "exact@6:img", [at("Median", hole, 3), at("Median", hole, 6)]);
}

// 3. Long anchors: the cited page first and whole
console.log("long anchors: the cited page first and whole (P9h5)");
{
  const V = "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert";
  const pages = applyTranscripts([pg(3, ["Streuung", "Abbildung rechts"]), pg(4, ["Streuungsmaße", `- ${V}`]), pg(9, ["Zusammenfassung", "Abbildung rechts unten"])],
    [{ sourceId: "s1", page: 3, lines: [V, "Abbildung rechts"] }]);
  check("3a. a sentence in the cited page's transcript and another page's own text: the cited page (HEAD: exact@4); cited there, the other page",
    at(V, pages, 3) === "exact@3:img" && at(V, pages, 4) === "exact@4", [at(V, pages, 3), at(V, pages, 4)]);
  check("3b. the cited page's own text wins over its transcript; an anchor the cited page holds nowhere goes where it stands (unique: not ambiguous)",
    at("Abbildung rechts", pages, 3) === "exact@3" && at("Abbildung rechts unten", pages, 3) === "exact@9", [at("Abbildung rechts", pages, 3), at("Abbildung rechts unten", pages, 3)]);
  const M = "Der Median ist robust gegen Ausreißer (Stichprobe: n=12)";
  const robust = [pg(4, ["Median", "Der Median ist robust gegen Ausreißer (Stichprobe: n = 12)"]), pg(9, ["Zusammenfassung", M])];
  check("3c. first and whole: the cited page's skeleton wins over another page's exact (HEAD: exact@9)",
    at(M, robust, 4) === "skeleton@4" && at(M, robust, 9) === "exact@9", [at(M, robust, 4), at(M, robust, 9)]);
  // A page break into the cited page from the page before: exact on that first page, as ever — never the cited page's fuzzy
  // (ten of its eleven words stand on p3).
  const breakPages = [pg(2, ["Kennwerte", "- Der Standardfehler des Mittelwerts sinkt mit wachsendem"]), pg(3, ["Stichprobenumfang und der Wurzel aus n sowie mit sinkender Streuung", "Zusammenfassung"])];
  const B = "wachsendem Stichprobenumfang und der Wurzel aus n sowie mit sinkender Streuung";
  check("3d. a page break into the cited page starting on the page before stays exact there (HEAD: exact@2; without the break starts: fuzzy@3)",
    at(B, breakPages, 3) === "exact@2" && at(B, breakPages, 2) === "exact@2", [at(B, breakPages, 3), at(B, breakPages, 2)]);
  // Run 9's shape (p20 → p25), a statistics stand-in: a count label read from a picture, the same words after a colon elsewhere.
  const levels = applyTranscripts([pg(20, ["Skalenniveaus"], "Skalenniveaus", { bodySparse: true, pictureBody: true }), pg(25, ["Messen", "Messniveau: 4 Skalenniveaus", "Nominalskala"])],
    [{ sourceId: "s1", page: 20, lines: ["4 Skalenniveaus", "Nominal | Ordinal | Intervall | Verhältnis"] }]);
  check("3e. run 9's shape: a label in the cited picture's transcript stays there (HEAD: exact@25, the line after „Messniveau:“)",
    at("4 Skalenniveaus", levels, 20) === "exact@20:img" && at("4 Skalenniveaus", levels, 25) === "exact@25", [at("4 Skalenniveaus", levels, 20), at("4 Skalenniveaus", levels, 25)]);
}

// 4. Through the reduce: the set keeps its ten steps on p23
console.log("the research process through reduceBuild (P9h5)");
{
  const unit: BuildUnit = { id: "u1", key: "U1", name: "Forschungsprozess", kind: "Method", kern: true, tier: "T1", emphasis: 0, lectureId: "L1",
    sourceId: "s1", pageFrom: 21, pageTo: 24, inCall: true };
  const step = (i: number): BuilderFactReply => {
    const [lead, subject] = ANCHORS[i].includes(": ") ? ANCHORS[i].split(": ") : ["", ANCHORS[i]];
    return { key: `F${i + 1}`, unit: "U1", facet: "logic", type: "sequence", tier: "T1", subject, relation: "-", value: "-", qualifier: lead || "-",
      direction: "none", system: "-", set: "S1", pos: String(i + 1), alsoCalled: "-", page: 23, anchor: `„${ANCHORS[i]}“` };
  };
  const red = reduceBuild({ facts: ANCHORS.map((_, i) => step(i)), sets: [{ key: "S1", unit: "U1", name: "Der Forschungsprozess", ordered: "ja", tier: "T1", size: "10" }],
    contrasts: [], procs: [], newUnits: [], statuses: [] },
  { mode: "units", units: [unit], pages: DECK as KnowledgePage[], names: nameLexicon(DECK), existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  const members = red.facts.filter((f) => f.draft.setKey === "S1");
  const where = red.facts.map((f) => `${f.key}:${f.status}@${f.page}:${f.anchorKind}`);
  check("4a. every member anchored on p23 from the transcript, none on p7 — so p7 counts covered by none (HEAD: F8 anchored@7 text)",
    members.length === 10 && members.every((f) => f.status === "anchored" && f.page === 23 && f.anchorKind === "image" && f.risk) && !red.facts.some((f) => f.page === 7), where);
  check("4b. the set keeps its ten members (HEAD: ten at reduce, step 8 on p7; nine after the verifier dropped it there)",
    red.sets.length === 1 && red.sets[0].status === "complete" && members.map((f) => f.draft.pos).join() === "1,2,3,4,5,6,7,8,9,10",
    { sets: red.sets.map((s) => [s.name, s.status]), pos: members.map((f) => f.draft.pos) });
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9h5 SYS10-4)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9h5: an anchor stays on its cited page)");
