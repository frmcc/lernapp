// @suite conceptadopt
// Konzept-Lernen transition (P11) — the legacy author context: legacyCardView, EVIDENCE pages, the LAST_RESULT seed.
/*
 * Fourth file of `npm run test:conceptadopt`; statistics only, no model call. Pinned (book §5.6):
 *   §1 legacyCardView: cardText, then KIND (a set cardKind, else the ladder KIND's), then PAGES (≤ 4 in
 *      page order, „[Folie <label ?? page>] <title>“, text cut at a word to 2,500); never for a partner.
 *   §2 evidencePageRefs: pages, ranges ≤ 10, lists, every marker; never a year, decimal or bare number.
 *   §3 legacyPagesAt (printed „N“, an overlay's fullest build, else file page N) and the seed.
 *   §4 the depth call over fake reads: KIND, PAGES, the seed's LAST_RESULT; a named graded answer wins;
 *      no partner PAGES; grounded and relearn calls byte-identical with pages in the reads.
 *   §5 DB_DEPTH_READS on a throwaway SQLite: his upload's lecture pages ([] before a Nachbauen), the
 *      seed only without a graded deep answer, also past the graded read's cap.
 */
// SECTIONS (grep "^// §"):
//   §1 legacyCardView · §2 evidencePageRefs · §3 pages and seed · §4 the depth call · §5 the database reads
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cardText, type ConceptCard } from "../src/lib/concepts/concept-card";
import { LEGACY_PAGE_CHARS, LEGACY_PAGES_MAX, LEGACY_RANGE_PAGES, evidencePageRefs, legacyCardView, type LegacyPage } from "../src/lib/concepts/concept-legacy-card";
import type { DepthSlotInput } from "../src/lib/concepts/concept-item-dag";
import type { DepthReads, DepthTaskInput, GradedAttempt, LegacyPageRow } from "../src/lib/quiz/team-depth-reads";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── fixtures (statistics only) ───────────────────────────────────────────────────────────
const card = (o: Partial<ConceptCard>): ConceptCard =>
  ({ v: 1, definition: "", keyPoints: [], evidence: [], workedExample: "", examRelevance: "", plans: ["-", "-", "-", "-", "-"], avoid: "", ...o });
const SE_CARD = card({ definition: "Die Streuung der Stichprobenmittelwerte um den Populationsmittelwert.", keyPoints: ["sinkt mit wachsendem Stichprobenumfang", "SE = SD / √n"],
  evidence: ["Der Standardfehler schätzt die Streuung der Mittelwerte (Folie 10)", "Je größer n, desto kleiner der Standardfehler (Folien 11–12)"], examRelevance: "hoch — Kern" });
const KI_CARD = card({ definition: "Ein Bereich, der den wahren Parameter mit festgelegter Wahrscheinlichkeit überdeckt.", keyPoints: ["wird mit wachsendem n schmaler"],
  evidence: ["Ein 95-%-Intervall überdeckt den Parameter in 95 % der Stichproben (Folie 12)", "Die Breite hängt vom Standardfehler ab (Folie 13, S. 3)"], examRelevance: "hoch" });
const GAP = "Die Richtung des Zusammenhangs mit n fehlte.", FOCUS = "Begründen, warum das Intervall bei kleinem n breiter wird.";
const N_GAP = "Die Abhängigkeit vom Konfidenzniveau fehlte.";
const page = (n: number, label: string | null, title: string, text = `${title}: Folientext`): LegacyPage => ({ page: n, label, title, text });
const SE = { name: "Standardfehler", kind: "Definition", cardKind: null, card: SE_CARD };
const SE_TEXT = cardText("Standardfehler", SE_CARD);

// §1 legacyCardView
console.log("§1 legacyCardView: the v1 card, KIND, PAGES");
{
  check("no pages: the v1 card as cardText writes it, then KIND — nothing else", legacyCardView(SE) === `${SE_TEXT}\nKIND: Definition`, legacyCardView(SE));
  const kinds: [string, string | null, string, string][] = [ // ladder KIND, Concept.cardKind, worked example → KIND
    ["Definition", null, "", "Definition"], ["Mechanism", null, "", "Structure"], ["Method", null, "", "Method"], ["Method", null, "SE = 15 / √25 = 3", "Procedure"],
    ["Other", null, "", "Construct"], ["Definition", "Construct", "", "Construct"], ["Theory", "Formel", "", "Theory"], ["Study", "", "", "Study"], ["", null, "", "Definition"],
  ];
  const kindLine = ([kind, cardKind, workedExample]: (typeof kinds)[number]) =>
    legacyCardView({ ...SE, kind, cardKind, card: { ...SE_CARD, workedExample } }).split("\n").find((l) => l.startsWith("KIND: "));
  const wrong = kinds.filter((k) => kindLine(k) !== `KIND: ${k[3]}`).map((k) => [...k, kindLine(k)]);
  check("KIND: a set cardKind wins, else the ladder KIND's (Method + worked example → Procedure)", !wrong.length, wrong);

  const long = Array.from({ length: 400 }, (_, i) => `Messwert${i + 1}`).join(" "); // the limit falls inside a word
  const pages = [
    page(16, "14", "Konfidenzintervall"), // a fifth page with something on it: past LEGACY_PAGES_MAX
    page(14, "12", "Standardfehler", "Standardfehler\nSE = SD / √n\n\n   schätzt die Streuung der Mittelwerte  "),
    page(9, "7", "  ", " \n "), // nothing on it: takes no place
    page(3, null, "", "Stichprobenverteilung des Mittelwerts"),
    page(15, "13", "Stichprobengröße", long),
    page(12, "10", "Varianz", ""),
  ];
  const view = legacyCardView(SE, pages), block = view.slice(view.indexOf("\nPAGES:\n") + 1);
  const heads = [...block.matchAll(/^\[Folie [^\]]+\].*$/gm)].map((m) => m[0]);
  check(`PAGES after KIND: the first ${LEGACY_PAGES_MAX} pages with something on them, in page order`,
    view.startsWith(`${SE_TEXT}\nKIND: Definition\nPAGES:\n`) && eq(heads, ["[Folie 3]", "[Folie 10] Varianz", "[Folie 12] Standardfehler", "[Folie 13] Stichprobengröße"]), heads);
  check("a page's text: its title's repeat dropped, blank lines and indents folded; a title alone is its head",
    block.includes("[Folie 3]\nStichprobenverteilung des Mittelwerts\n[Folie 10] Varianz\n[Folie 12] Standardfehler\nSE = SD / √n\nschätzt die Streuung der Mittelwerte\n[Folie 13]"), block.slice(0, 300));
  const cut = block.split("[Folie 13] Stichprobengröße\n")[1] ?? "";
  check(`a long text is cut at a word to ≤ ${LEGACY_PAGE_CHARS} characters, „…“ marking the cut`, cut.length <= LEGACY_PAGE_CHARS && cut.length > LEGACY_PAGE_CHARS - 12
    && cut.endsWith("…") && long.startsWith(cut.slice(0, -1)) && long[cut.length - 1] === " ", { length: cut.length, tail: cut.slice(-20) });
  const body = (text: string) => legacyCardView(SE, [page(1, null, "", text)]).split("[Folie 1]\n")[1];
  const exact = `${"Mittelwert ".repeat(227)}Median`.slice(0, LEGACY_PAGE_CHARS), word = "1".repeat(3000);
  check("exactly the limit stays whole; one long word is cut hard", exact.length === LEGACY_PAGE_CHARS && body(exact) === exact
    && body(word) === `${"1".repeat(LEGACY_PAGE_CHARS - 1)}…`, [body(exact).length, body(word).length]);
  check("a partner: NAME, DEFINITION and KIND — never PAGES", legacyCardView(SE, pages, { partner: true }) === `NAME: Standardfehler\nDEFINITION: ${SE_CARD.definition}\nKIND: Definition`);
  check("empty pages → no PAGES line; the caller's array is not reordered", legacyCardView(SE, [page(9, "7", "", " ")]) === `${SE_TEXT}\nKIND: Definition` && pages[0].page === 16);
}

// §2 evidencePageRefs
console.log("§2 evidencePageRefs: the page numbers EVIDENCE names");
{
  const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const table: [string, string[], number[]][] = [
    ["„Folie 12“", ["SE sinkt mit n (Folie 12)"], [12]],
    ["„Folien 3–4“ (en dash)", ["KI-Breite (Folien 3–4)"], [3, 4]],
    ["„Folien 3-4“ (hyphen)", ["KI-Breite (Folien 3-4)"], [3, 4]],
    ["„Folien 12 bis 14“", ["Lagemaße (Folien 12 bis 14)"], [12, 13, 14]],
    ["„S. 7“", ["SE-Formel (S. 7)"], [7]],
    ["„Seite 7“", ["SE-Formel (Seite 7)"], [7]],
    ["\"slide 5\"", ["Sampling distribution (slide 5)"], [5]],
    ["\"p. 5\"", ["Sampling distribution (p. 5)"], [5]],
    ["\"pp. 5-6\"", ["Sampling distribution (pp. 5-6)"], [5, 6]],
    ["a list: „Folien 3, 5 und 7“", ["Skalenniveaus (Folien 3, 5 und 7)"], [3, 5, 7]],
    ["„Folien 3/4“ = two slides", ["Varianz, SD (Folien 3/4)"], [3, 4]],
    ["„Folie 12/45“ = slide 12 of 45", ["Varianz (Folie 12/45)"], [12]],
    [`a range of exactly ${LEGACY_RANGE_PAGES} pages`, ["Deskriptive Statistik (Folien 3–12)"], span(3, 2 + LEGACY_RANGE_PAGES)],
    ["a range one page wider names none", ["Die ganze Vorlesung (Folien 3–13)"], []],
    ["a falling range names none", ["Lagemaße (Folien 5–3)"], []],
    ["a year without a marker", ["Anscombe (1973): vier Datensätze"], []],
    ["a year in a list after a marker", ["Replikation (Folie 12, 2019)"], [12]],
    ["a year after a marker", ["Metaanalyse (S. 2019)"], []],
    ["a decimal is no page", ["Konfidenzniveau (Folie 3.2)"], []],
    ["„s.“ (siehe), „Bsp.“, „Abb.“, „VL 5“, „Seitenverhältnis“ are no markers", ["siehe s. 7, Bsp. 3, Abb. 4, VL 5, Seitenverhältnis 4 zu 3"], []],
    ["„p <“ is no page marker", ["Signifikant bei p < .05 (Folie 9)"], [9]],
    ["page 0 is none", ["Titelfolie (Folie 0)"], []],
    ["no reference at all", ["Mittelwert und Ausreißer"], []],
    ["„Folie12“ and „Folien: 3, 4“", ["Mittelwert (Folie12)", "Streuung (Folien: 3, 4)"], [3, 4, 12]],
    ["the team projection's line „S. 3: „…““", ["S. 3: „Der Standardfehler sinkt bei n = 25 auf 2.“"], [3]],
    ["mixed markers over lines: distinct, ascending", ["t-Test (Folie 14)", "Effektstärke (S. 3; Folien 12–13)", "Power (Folie 12)"], [3, 12, 13, 14]],
    ["no EVIDENCE lines", [], []],
  ];
  for (const [name, evidence, want] of table) {
    const got = evidencePageRefs({ evidence });
    check(`${name} → [${want.join(", ")}]`, eq(got, want), got);
  }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-adopt-4-"));
  const dbUrl = `file:${path.join(dir, "adopt4.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const { DB_DEPTH_READS: R, legacyLastOf, legacyPagesAt } = await import("../src/lib/quiz/team-depth-reads");
    const { depthIO, depthIOs, lastResultOf } = await import("../src/lib/quiz/team-depth-io");
    const F = await import("./team-depth-fixtures");
    const I = await import("./team-items-fixtures");

    // §3 pages and seed
    console.log("§3 legacyPagesAt and legacyLastOf (pure)");
    const row = (sourceId: string, n: number, label: string | null, title: string, text = `${title}: Folientext`, tableText = ""): LegacyPageRow => ({ sourceId, page: n, label, title, text, tableText });
    const KI = "KI = x̄ ± 1,96 · SE", WIDTH = "Breite = 2 · 1,96 · SE";
    const ROWS = [row("S1", 3, null, "Stichprobenverteilung"), row("S1", 5, "7", "Varianz"), row("S1", 7, null, "SD"), row("S1", 14, "12", "KI", KI),
      row("S1", 15, "12", "KI", `${KI}\nDie Breite sinkt mit n.`, "n | Breite\n25 | 0,78"), row("S1", 16, "13", "Breite", WIDTH), row("S1", 17, "13", "Breite", WIDTH),
      row("S2", 12, "12", "Übungsblatt"), row("S2", 20, "20", "Anhang")];
    const at = (refs: number[]) => legacyPagesAt(refs, ROWS).map((p) => `${p.label ?? "-"}@${p.page}`);
    check("ref 12 → the fuller build printed „12“ (first source first), table rows joined",
      eq(at([12]), ["12@15"]) && legacyPagesAt([12], ROWS)[0].text === `${KI}\nDie Breite sinkt mit n.\nn | Breite\n25 | 0,78`, legacyPagesAt([12], ROWS));
    check("equal builds → the later; ref 3 → file page 3; ref 7 → printed „7“ (file page 5)",
      eq(at([13]), ["13@17"]) && eq(at([3]), ["-@3"]) && eq(at([7]), ["7@5"]), [at([13]), at([3]), at([7])]);
    check("a page named twice once; a label only the second source has; an unknown ref → none",
      eq(at([5, 7]), ["7@5"]) && eq(at([20]), ["20@20"]) && eq(at([99]), []) && eq(at([]), []), [at([5, 7]), at([20]), at([99])]);
    const seed = legacyLastOf({ lastGapNote: GAP, nextFocus: FOCUS });
    check("the seed: the ladder gap as MISSED, its NEXT_FOCUS, nothing else", eq(seed, { recall: null, op: null, missed: [GAP], nextFocus: FOCUS, route: null }), seed);
    check("one note is enough; whitespace folds to one line; both empty (or blank) → null",
      eq(legacyLastOf({ lastGapNote: null, nextFocus: FOCUS })?.missed, []) && legacyLastOf({ lastGapNote: GAP, nextFocus: null })?.nextFocus === null
      && eq(legacyLastOf({ lastGapNote: "Richtung\n   fehlte", nextFocus: " Breite  begründen " }), { recall: null, op: null, missed: ["Richtung fehlte"], nextFocus: "Breite begründen", route: null })
      && legacyLastOf({ lastGapNote: null, nextFocus: null }) === null && legacyLastOf({ lastGapNote: "  ", nextFocus: "\n\t" }) === null);
    const seedLine = `RECALL - · OP - · MISSED ${GAP} · NEXT_FOCUS ${FOCUS} · ROUTE -`;
    check("LAST_RESULT of the seed", lastResultOf(seed) === seedLine && lastResultOf(null) === "-", lastResultOf(seed));

    // §4 the depth call
    console.log("§4 the depth call over fake reads");
    const KI_PAGES = [page(14, "12", "Konfidenzintervall", `Konfidenzintervall\n${KI}`), page(16, "13", "Breite des Intervalls", WIDTH), page(3, null, "Stichprobenverteilung")];
    const SE_PAGES = [page(12, "10", "Standardfehler", "SE = SD / √n")];
    const mine = new Map<string, { card: ConceptCard; cardKind: string | null; pages: LegacyPage[]; always: boolean }>([
      ["C-ki", { card: KI_CARD, cardKind: null, pages: KI_PAGES, always: false }],
      ["C-se1", { card: SE_CARD, cardKind: "Construct", pages: SE_PAGES, always: true }], // pages even unasked: a partner must still show none
    ]);
    const rows = [I.concept("C-ki", "Konfidenzintervall", { kern: true, cardRev: 0, partners: [{ id: "C-se1", name: "Standardfehler", feature: "Streuung der Mittelwerte statt des Bereichs" }] }),
      I.concept("C-se1", "Standardfehler", { cardRev: 0 })];
    const A_KI: GradedAttempt = {
      id: "A-ki", conceptId: "C-ki", family: "deep", depth: 2, ruleOut: null, recall: 1, op: "pass", gapQuote: null, gapNote: null, confusedWith: null, nextFocus: "Zusammenhang mit dem Konfidenzniveau", route: "memory",
      elements: [{ id: "E1", text: "die Breite hängt vom Standardfehler ab", factIds: [], core: true, kind: "legacy" }, { id: "E2", text: "ein größeres n macht das Intervall schmaler", factIds: [], core: true, kind: "legacy" }],
      marks: [{ id: "E1", mark: "present", quote: "…", verified: true }, { id: "E2", mark: "absent", quote: null, verified: false }],
    };
    const base = F.reads, cardCalls: [string[], boolean][] = [];
    const reads: DepthReads = {
      ...base,
      concepts: async (u, ids) => [...(await base.concepts(u, ids)), ...rows.filter((c) => ids.includes(c.id))],
      async cards(u, ids, o) {
        cardCalls.push([[...ids], !!o?.legacyPages]);
        const out = await base.cards(u, ids);
        for (const id of ids) {
          const m = mine.get(id);
          if (m) out.set(id, { typed: null, legacy: m.card, cardKind: m.cardKind, legacyKind: "Definition", ...(o?.legacyPages || m.always ? { legacyPages: m.pages } : {}) });
        }
        return out;
      },
      async history(u, ids) { // the database's seed for C-ki (§5 pins the database's own)
        const out = await base.history(u, ids);
        if (out.has("C-ki")) out.set("C-ki", { deep: [], relearn: [], verdicts: [], last: legacyLastOf({ lastGapNote: GAP, nextFocus: FOCUS }), lapses: 0 });
        return out;
      },
      attempts: async (u, ids) => [...(await base.attempts(u, ids)), ...(ids.includes("A-ki") ? [A_KI] : [])],
    };
    const io = depthIOs(reads);
    const slotOf = (s: Partial<DepthSlotInput>): DepthSlotInput => ({ conceptId: "C-ki", depth: 2, forms: ["contrast"], purpose: "normal", partnerId: "C-se1", ...s });
    const legacyTask = (slots: Partial<DepthSlotInput>[]) => I.taskOf<DepthTaskInput>("da:need:C-ki@2", "author_depth", { mode: "legacy", slots: slots.map(slotOf) });
    const slotsOf = (text: string) => text.split("===SLOT_START===").slice(1);
    const [mode, data] = I.texts(await io.depth.compose(I.ctxOf(), legacyTask([{}])));
    const d1 = slotsOf(data)[0] ?? "";
    const kiView = legacyCardView({ name: "Konfidenzintervall", kind: "Definition", cardKind: null, card: KI_CARD }, KI_PAGES);
    check("legacy: the slot's CARD is legacyCardView with its EVIDENCE pages",
      mode === "ELEMENT_MODE: legacy" && d1.includes(`CARD:\n${kiView}\nFACTS: -`) && kiView.includes("KIND: Definition\nPAGES:\n[Folie 3] Stichprobenverteilung\n")
      && kiView.includes(`[Folie 12] Konfidenzintervall\n${KI}\n[Folie 13] Breite des Intervalls`), d1);
    check("LAST_RESULT: the ladder grader's gap and NEXT_FOCUS", d1.includes(`LAST_RESULT: ${seedLine}\n`), d1);
    check("PARTNERS: the short card with its KIND, no pages", d1.includes(`PARTNERS:\nP1: NAME: Standardfehler\nDEFINITION: ${SE_CARD.definition}\nKIND: Construct\nPREVIOUS:`)
      && !d1.includes("[Folie 10]"), d1);
    check("pages are asked for the slot concepts only", eq(cardCalls, [[["C-ki"], true], [["C-se1"], false]]), cardCalls);
    const graded = slotsOf(I.texts(await io.depth.compose(I.ctxOf(), legacyTask([{ lastResult: "A-ki" }])))[1])[0] ?? "";
    check("a graded deep answer the slot names wins over the seed", graded.includes("LAST_RESULT: RECALL 1 · OP pass · MISSED ein größeres n macht das Intervall schmaler · NEXT_FOCUS Zusammenhang mit dem Konfidenzniveau · ROUTE memory\n")
      && !graded.includes(GAP), graded);
    const two = slotsOf(I.texts(await io.depth.compose(I.ctxOf(), legacyTask([{}, { conceptId: "C-se1", partnerId: null }])))[1]);
    check("a slot that is another slot's partner: pages on its own CARD only",
      (two[1] ?? "").includes("KIND: Construct\nPAGES:\n[Folie 10] Standardfehler\nSE = SD / √n") && (two[0] ?? "").includes("P1: NAME: Standardfehler\nDEFINITION:") && !(two[0] ?? "").includes("[Folie 10]"), two);
    const leg = I.texts(await F.io.depth.compose(I.ctxOf(), I.taskOf("da:need:leg", "author_depth", { mode: "legacy", slots: [{ conceptId: "C-leg", depth: 2, forms: ["contrast"], purpose: "normal" }] })))[1];
    const v1 = (await base.cards("u1", ["C-leg"])).get("C-leg")?.legacy;
    check("no pages, no seed: the old CARD plus KIND, LAST_RESULT „-“", !!v1 && leg.includes(`CARD:\n${cardText("Konfidenzintervall", v1)}\nKIND: Definition\nFACTS: -`)
      && leg.includes("LAST_RESULT: -"), leg);
    const groundedAsks: boolean[] = [];
    const paged: DepthReads = { ...base, async cards(u, ids, o) {
      groundedAsks.push(!!o?.legacyPages);
      const out = await base.cards(u, ids);
      for (const [id, c] of out) out.set(id, { ...c, legacyPages: KI_PAGES });
      return out;
    } };
    const relearnTask = I.taskOf("ra:2026-10-12", "author_relearn", F.RELEARN_IN);
    const [g0, g1, r0, r1] = await Promise.all([depthIOs(base).depth.compose(I.ctxOf(), F.depthTask), depthIOs(paged).depth.compose(I.ctxOf(), F.depthTask),
      depthIOs(base).relearn.compose(I.ctxOf(), relearnTask), depthIOs(paged).relearn.compose(I.ctxOf(), relearnTask)]);
    check("grounded and relearn calls: byte-identical with pages in the reads, never asked", eq(g0, g1) && eq(r0, r1) && groundedAsks.length > 0 && groundedAsks.every((p) => !p), groundedAsks);

    // §5 the database reads
    console.log("§5 DB_DEPTH_READS: legacy pages and the seed on a database");
    const MOD = { semester: 2, subjectMain: "Statistik I" };
    const userId = (await prisma.user.create({ data: { email: "adopt4@example.test" } })).id;
    const other = (await prisma.user.create({ data: { email: "adopt4-other@example.test" } })).id;
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: "up-ki", ...MOD, title: "Konfidenzintervalle", status: "ready" } });
    let seq = 0;
    const concept = (name: string, c: ConceptCard, extra: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", kind: "Definition", tracked: true, card: JSON.stringify(c), ...extra },
    });
    const ki = await concept("Konfidenzintervall", KI_CARD, { lastGapNote: GAP, nextFocus: FOCUS });
    const se = await concept("Standardfehler", card({ definition: SE_CARD.definition, evidence: ["Die Mittelwerte streuen um μ (Folie 3)"] }));
    const n = await concept("Stichprobengröße", card({ definition: "Die Zahl der Beobachtungen einer Stichprobe.", evidence: ["(S. 3)"] }), { lastGapNote: N_GAP });
    const team = await concept("Varianz", card({ definition: "Die mittlere quadrierte Abweichung.", evidence: ["(Folie 12)"] }),
      { lane: "team", tracked: false, cardKind: "Construct", buildState: "built", lastGapNote: "Die Quadrierung fehlte.", nextFocus: "Warum quadriert man?" });
    const ids = [ki.id, se.id, team.id];
    const pre = await R.cards(userId, ids, { legacyPages: true });
    check("no source yet: a ladder concept [], a team concept and a plain read none",
      eq(pre.get(ki.id)?.legacyPages, []) && eq(pre.get(se.id)?.legacyPages, []) && pre.get(team.id)?.legacyPages === undefined && (await R.cards(userId, [ki.id])).get(ki.id)?.legacyPages === undefined,
      [...pre.values()].map((c) => c.legacyPages));
    const source = (uid: string, kind: string, ordinal: number) => prisma.conceptSource.create({
      data: { userId: uid, uploadId: "up-ki", ordinal, kind, name: `${kind}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: 20, ...MOD, sha256: `${uid}-${kind}` },
    });
    const lec = await source(userId, "lecture", 0), sheet = await source(userId, "sheet", 1), foreign = await source(other, "lecture", 0);
    const sp = (s: { id: string; userId: string }, p: number, label: string | null, title: string, text: string, tableText = "") =>
      prisma.conceptSourcePage.create({ data: { sourceId: s.id, userId: s.userId, page: p, label, title, text, tableText } });
    await sp(lec, 3, null, "Stichprobenverteilung", "Stichprobenverteilung\nDie Mittelwerte vieler Stichproben streuen um μ.");
    await sp(lec, 12, "10", "Standardfehler", "SE = SD / √n");
    await sp(lec, 14, "12", "Konfidenzintervall", KI);
    await sp(lec, 15, "12", "Konfidenzintervall", `${KI}\nDie Breite sinkt mit wachsendem n.`, "n | Breite\n25 | 0,78\n100 | 0,39");
    await sp(lec, 16, "13", "Breite des Intervalls", WIDTH);
    await sp(sheet, 1, "3", "Übungsblatt", "Aufgabe 3: Berechne das 95-%-Intervall.");
    await sp(foreign, 14, "12", "Fremd", "Eine fremde Folie.");
    const post = await R.cards(userId, ids, { legacyPages: true });
    const shape = (id: string) => post.get(id)?.legacyPages?.map((p) => [p.page, p.label, p.title]);
    check("refs 3, 12, 13 → file page 3 (only the sheet prints „3“), the fuller „12“, „13“ — his lecture only",
      eq(shape(ki.id), [[3, null, "Stichprobenverteilung"], [15, "12", "Konfidenzintervall"], [16, "13", "Breite des Intervalls"]])
      && post.get(ki.id)?.legacyPages?.[1]?.text === `${KI}\nDie Breite sinkt mit wachsendem n.\nn | Breite\n25 | 0,78\n100 | 0,39` && !JSON.stringify(post.get(ki.id)).includes("fremde"),
      post.get(ki.id)?.legacyPages);
    check("another ladder concept reads its own refs; a team concept or a plain read none",
      eq(shape(se.id), [[3, null, "Stichprobenverteilung"]]) && post.get(team.id)?.legacyPages === undefined && (await R.cards(userId, [ki.id])).get(ki.id)?.legacyPages === undefined, shape(se.id));
    const history = (cs: { id: string }[]) => R.history(userId, cs.map((c) => c.id));
    const h0 = await history([ki, se, n, team]);
    check("history: the seed for a ladder concept with notes; none without notes or on the team lane",
      eq(h0.get(ki.id)?.last, seed) && h0.get(se.id)?.last === null && eq(h0.get(n.id)?.last?.missed, [N_GAP]) && h0.get(n.id)?.last?.nextFocus === null
      && h0.get(team.id)?.last === null, [...h0.values()].map((h) => h.last));
    const call = I.texts(await depthIO.compose(I.ctxOf({ userId }), I.taskOf("da:need:db", "author_depth", { mode: "legacy", slots: [{ conceptId: ki.id, depth: 2, forms: ["contrast"], purpose: "normal" }] })))[1];
    check("the database's legacy call: KIND, three pages, the seed", call.includes("KIND: Definition\nPAGES:\n[Folie 3] Stichprobenverteilung\nDie Mittelwerte vieler Stichproben streuen um μ.\n[Folie 12] Konfidenzintervall\n")
      && call.includes(`[Folie 13] Breite des Intervalls\n${WIDTH}\nFACTS: -`) && call.includes(`LAST_RESULT: ${seedLine}\n`), call);
    const item = (conceptId: string, key: string) => prisma.conceptItem.create({ data: {
      userId, ...MOD, lectureId: lecture.id, conceptId, family: "deep", lane: "depth", depth: 2, form: "explain", text: "Warum wird das Intervall bei kleinem n breiter?", gradingMode: "legacy",
      status: "live", authorRole: "legacy", dedupeKey: `legacy:${key}`, secret: JSON.stringify({ family: "deep", ruleOut: null, elements: A_KI.elements }),
    } });
    const attempt = (itemId: string, key: string, at: Date, extra: Record<string, unknown> = {}) =>
      prisma.conceptAttempt.create({ data: { userId, itemId, clientAttemptId: key, studyDay: 0, submittedAt: at, ...extra } });
    const gradedRow = { status: "graded", grader: "deep", recall: 1, op: "pass", nextFocus: A_KI.nextFocus, errorRoute: "memory", elements: JSON.stringify(A_KI.marks) };
    await attempt((await item(n.id, "q-n")).id, "n-pending", new Date("2026-10-01T09:00:00Z"));
    await attempt((await item(ki.id, "q-ki")).id, "ki-graded", new Date("2026-10-01T10:00:00Z"), gradedRow);
    const h1 = await history([ki, n]);
    check("a graded deep answer replaces the seed; a pending one does not",
      eq(h1.get(ki.id)?.last, { recall: 1, op: "pass", missed: ["ein größeres n macht das Intervall schmaler"], nextFocus: A_KI.nextFocus, route: "memory" })
      && eq(h1.get(n.id)?.last?.missed, [N_GAP]), [...h1.values()].map((h) => h.last));
    const seItem = await item(se.id, "q-se");
    for (let i = 0; i < 100; i++) await attempt(seItem.id, `se-${i}`, new Date(Date.parse("2026-10-02T08:00:00Z") + i * 60_000), gradedRow);
    const h2 = await history([ki, se, n]);
    check("past the graded read's cap: no seed with an older graded answer, the seed without one",
      h2.get(ki.id)?.last === null && h2.get(se.id)?.last?.recall === 1 && eq(h2.get(n.id)?.last?.missed, [N_GAP]), [...h2.values()].map((h) => h.last));
  } finally {
    await (await import("../src/lib/db")).prisma.$disconnect().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n${failures} FAIL` : "\nconceptadopt (test-concept-adopt-4.ts): all checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
