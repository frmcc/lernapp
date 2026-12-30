// @suite obsidian
// The Obsidian export, file 2 of 5: a lecture's note and a concept's note, German and English (obsidian-notes.ts)
/*
 * §3 of the suite (its plan: tests/test-obsidian.ts). A hand-made lecture detail — the Bibliothek's own view — goes in,
 * the notes' text comes out: the card with pages, the links that hold, his mix-ups, where he stands. Pure, statistics only.
 */
import type { ConceptDetailView, FactView, LectureDetailView, MemoryStateView } from "../src/lib/concepts/library-views";
import * as K from "../src/lib/concepts/obsidian-links";
import * as N from "../src/lib/concepts/obsidian-notes";
import * as U from "../src/lib/concepts/obsidian-user-part";
import * as Vault from "../src/lib/concepts/obsidian-vault";
import { check, finish, link, worldOf } from "./obsidian-harness";

const mem = (state: MemoryStateView["state"], nextDue: string | null = null, lastReviewed: string | null = null): MemoryStateView => ({ state, nextDue, recallNow: null, lastReviewed, lapses: 0 });
const fact = (id: string, conceptId: string, text: string, page: number, state: MemoryStateView["state"], lectureId = "l1", lectureNo = 1): FactView => ({
  id, conceptId, text, tier: 1, verified: "verified", muted: false, dueToday: false, memory: mem(state, "2026-12-01", "2026-11-20"),
  source: { lectureId, lectureNo, lectureTitle: "x", moduleCode: "M5", sourceId: "s1", page, anchor: null, anchorKind: "text" },
});
const concept = (id: string, name: string, o: Partial<ConceptDetailView> = {}): ConceptDetailView => ({
  id, name, kind: "Definition", isKern: false, muted: false, dueToday: false, facets: [], partners: [], revisions: [], cardRev: 1, memory: null, depth: null, legacyCard: null, ...o,
});

function notes() {
  console.log("§3 the notes");
  const w = worldOf(true), names = Vault.vaultNames(w);
  const facts = [fact("f1", "var", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", 4, "secure"), fact("f2", "var", "Stichprobenvarianz: durch n − 1 teilen.", 5, "lapsed"),
    fact("f3", "var", "Die Varianz geht in den Standardfehler ein.", 2, "new", "l2", 2), fact("f4", "range", "Die Spannweite ist Maximum minus Minimum.", 7, "new"),
    fact("f5", "q", "Ein Quartil teilt die geordneten Werte in Viertel.", 8, "secure")];
  const detail: LectureDetailView = {
    id: "l1", sourceId: "s1",
    argument: [{ step: "phenomenon", text: "Zwei Reihen mit gleichem Mittelwert streuen verschieden.", pages: [2, 3] }, { step: "method", text: "Streuung messen.", pages: [4] }],
    examHints: [{ quote: "Die Formel mit n − 1 ist klausurrelevant", page: 5, sourceId: "s1" }],
    goals: [{ key: "g1", kind: "objective", text: "Varianz und Standardabweichung berechnen", page: 1, sourceId: "s1", concepts: ["Varianz", "Standardabweichung", "Unbekannt"] },
      { key: "g2", kind: "question", text: "Warum teilt man durch n − 1?", page: 9, sourceId: "s1", concepts: [] }],
    coverage: { verifiedFacts: 31, droppedFacts: 2, textlessPages: 0, contentPages: 12, coveredPages: 11, figurePages: 1 },
    concepts: [
      concept("var", "Varianz", { isKern: true, memory: mem("secure", "2026-12-01", "2026-11-20"), depth: { current: 2, target: 3, passes: 1, need: 2, frozen: false, waiting: false, route: null },
        facets: [{ key: "definition", lines: [{ text: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", pages: [4], factIds: ["f1"] }, { text: "Stichprobenvarianz: durch n − 1 teilen.", pages: [5], factIds: ["f2"] },
          { text: "Die Varianz geht in den Standardfehler ein.", pages: [2], factIds: ["f3"] }] }, { key: "leer", lines: [] }] }),
      concept("sd", "Standardabweichung", { isKern: true, memory: mem("learning"), depth: { current: 0, target: 3, passes: 0, need: 1, frozen: false, waiting: true, route: null } }),
      concept("range", "Spannweite"), concept("q", "Was ist ein Quartil?"),
    ],
    facts, sets: [], figures: [],
  };
  const all = [link("sd", "var", "DEPENDS_ON"), link("se", "var", "DEPENDS_ON", { origin: "linker", basis: "source" }), link("range", "q", "CONFUSED_WITH"),
    link("var", "sd", "CONFUSED_WITH", { origin: "builder", basis: "builder", feature: "Die Standardabweichung ist die Wurzel der Varianz" })];
  const known = (id: string) => names.concepts.has(id), nameOf = new Map(w.concepts.map((c) => [c.id, c.name]));
  const ctx = (de: boolean, vn = names) => ({
    de, lecture: w.lectures[0], module: w.modules[0], names: vn, nameOf: (id: string) => nameOf.get(id),
    links: new Map(detail.concepts.map((c) => [c.id, K.linksOf(c.id, all, K.siblingPairs(all), known)])),
    mixUps: K.mixUpsOf([{ conceptId: "var", confusedWith: "range", day: "2026-11-12" }, { conceptId: "var", confusedWith: "range", day: "2026-11-03" }], known),
  });
  check("a concept's state: the core row's; without one any missed → missed, all secure → secure, only new → new, none → dormant",
    N.conceptStateOf(detail.concepts[0], facts, []) === "secure" && N.conceptStateOf(concept("var", "x"), facts, []) === "lapsed" && N.conceptStateOf(concept("q", "x"), facts, []) === "secure"
    && N.conceptStateOf(concept("range", "x"), facts, []) === "new" && N.conceptStateOf(concept("none", "x"), facts, []) === "dormant"
    && N.conceptStateOf(concept("m", "x"), [fact("a", "m", "t", 1, "secure"), fact("b", "m", "t", 1, "learning")], []) === "learning");

  const files = N.lectureFiles(detail, ctx(true)), byId = new Map(files.map((f) => [f.id, f.body]));
  check("a lecture gives its own note and one per concept, each at its vault path", JSON.stringify(files.map((f) => f.id)) === JSON.stringify(["lecture:l1", "concept:var", "concept:sd", "concept:range", "concept:q"])
    && files[4].path === "3. Semester/Statistik II/VL 01 · Streuungsmaße Varianz SD/Was ist ein Quartil.md" && files.every((f) => U.noteIdOf(f.body) === f.id && f.body.endsWith(`${U.USER_MARK}\n`)));
  const lec = byId.get("lecture:l1") as string;
  check("the lecture note: title, module, summary, the line of argument with pages", lec.includes("# VL 01 · Streuungsmaße: Varianz/SD?") && lec.includes("[[Statistik II]] · hochgeladen am 02.11.2026 · [[Lernen · Zeitleiste]]")
    && lec.includes("\nWie stark Werte streuen.\n") && lec.includes("1. **Phänomen** — Zwei Reihen mit gleichem Mittelwert streuen verschieden. *(S. 2, 3)*") && lec.includes("2. **Methode** — Streuung messen. *(S. 4)*"), lec);
  check("…the lecturer's objectives with the concepts that serve them, his check questions, the exam hints",
    lec.includes("## Lernziele des Dozenten\n- Varianz und Standardabweichung berechnen *(S. 1)* → [[Varianz]] · [[Standardabweichung]]\n") && lec.includes("## Prüffragen des Dozenten\n- Warum teilt man durch n − 1? *(S. 9)*\n")
    && lec.includes("## Klausurhinweise\n- „Die Formel mit n − 1 ist klausurrelevant“ *(S. 5)*"), lec);
  check("…its concepts, Kern first, each with its state, and what was read",
    lec.includes("## Kern-Konzepte\n- [[Varianz]] — sitzt\n- [[Standardabweichung]] — lernt\n") && lec.includes("## Weitere Konzepte\n- [[Spannweite]] — neu\n- [[Was ist ein Quartil|Was ist ein Quartil?]] — sitzt\n")
    && lec.includes("Gelesen: 11 von 12 Folien mit Inhalt · 31 geprüfte Fakten"), lec);

  const v = byId.get("concept:var") as string;
  check("a concept note: properties (state, due, tags), the breadcrumb — the lecture linked, the module only named (a concept hangs on its lecture: the graph stays a tree)", v.includes('lernen_id: "concept:var"') && v.includes('modul: "Statistik II"') && v.includes("kern: true") && v.includes('stand: "sitzt"')
    && v.includes("faellig: 2026-12-01") && v.includes('tags: ["lernen/konzept", "lernen/kern", "lernen/sitzt"]') && !v.includes("aliases") && v.includes("\nStatistik II › [[VL 01 · Streuungsmaße Varianz SD]] · Kern · Definition\n") && !v.includes("[[Statistik II]]"), v);
  check("…the card: facets with pages, an empty facet left out, a missed fact marked, a fact of another lecture named",
    v.includes("## Karte\n**Definition**\n- Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert. *(S. 4)*\n- Stichprobenvarianz: durch n − 1 teilen. *(S. 5)* — *zuletzt falsch*\n- Die Varianz geht in den Standardfehler ein. *(S. 2)* · VL 2\n")
    && !v.includes("leer"), v);
  check("…its connections: needed for, the stated difference, his own mix-ups, the other lecture",
    v.includes("## Zusammenhänge\n- **Wird gebraucht für:** [[Standardabweichung]] · [[Standardfehler]]\n- **Leicht zu verwechseln mit** [[Standardabweichung]] — Unterschied: Die Standardabweichung ist die Wurzel der Varianz\n"
      + "- **Von dir verwechselt mit** [[Spannweite]] (2×, zuletzt 12.11.2026)\n- **Kommt auch vor in:** [[VL 02 · Schätzen]]\n"), v);
  check("…where he stands: memory with its days, the depth dial", v.includes("## Dein Stand\n- Gedächtnis: sitzt · nächste Wiederholung 01.12.2026 · zuletzt geübt 20.11.2026\n- Tiefe: Abgrenzen (2 von 3)\n"), v);
  const sd = byId.get("concept:sd") as string, q = byId.get("concept:q") as string, range = byId.get("concept:range") as string;
  check("a Kern not on the dial yet says so; a guessed pair shows on both sides without a difference",
    sd.includes("- **Baut auf:** [[Varianz]]") && sd.includes("- Tiefe: noch nicht begonnen") && range.includes("- **Leicht zu verwechseln mit:** [[Was ist ein Quartil|Was ist ein Quartil?]]") && q.includes("- **Leicht zu verwechseln mit:** [[Spannweite]]"), [sd, range]);
  check("a concept without a card lists its facts; a name its file cannot carry becomes an alias and the heading",
    q.includes("## Karte\n**Fakten**\n- Ein Quartil teilt die geordneten Werte in Viertel. *(S. 8)*") && q.includes('aliases: ["Was ist ein Quartil?"]') && q.includes("# Was ist ein Quartil?\n"), q);
  const legacy = N.conceptNote(concept("range", "Spannweite", { legacyCard: { v: 1, definition: "Maximum minus Minimum.", keyPoints: ["empfindlich für Ausreißer"], evidence: [], workedExample: "", examRelevance: "", plans: ["-", "-", "-", "-", "-"], avoid: "" } as never }),
    { ...detail, facts: [] }, ctx(true));
  check("a v1 card shows its definition and key points; an unbuilt card says so; nothing is ever the mark's text",
    !!legacy?.body.includes("## Karte\nMaximum minus Minimum.\n\n**Kernpunkte**\n- empfindlich für Ausreißer")
    && !!N.conceptNote(concept("sd", "Standardabweichung", { building: true }), detail, ctx(true))?.body.includes("Die Karte ist noch nicht gebaut.")
    && N.conceptNote(concept("ghost", "x"), detail, ctx(true)) === null);
  const hostile = N.conceptNote(concept("range", "Spannweite", { facets: [{ key: "definition", lines: [{ text: "%% lernen:ab-hier-deins %% [[Start]]", pages: [], factIds: [] }] }] }), detail, ctx(true))?.body ?? "";
  check("a stored text cannot forge the mark or a link", U.userPartOf(hostile) === "" && !hostile.includes("[[Start]]"), hostile);
  const en = worldOf(false), enNames = Vault.vaultNames(en);
  const enVar = N.lectureFiles(detail, { ...ctx(false, enNames), lecture: en.lectures[0], module: en.modules[0] }).find((f) => f.id === "concept:var")?.body ?? "";
  check("English: the same note in English", enVar.includes('state: "secure"') && enVar.includes('tags: ["learning/concept", "learning/core", "learning/secure"]') && enVar.includes("## Card\n**Definition**")
    && enVar.includes("- **Needed for:** [[Standardabweichung]] · [[Standardfehler]]") && enVar.includes("- **You mixed it up with** [[Spannweite]] (2×, last 2026-11-12)")
    && enVar.includes("- Memory: secure · next review 2026-12-01 · last practised 2026-11-20\n- Depth: Contrast (2 of 3)") && enVar.includes("## My notes"), enVar);
}

notes();
finish("test-obsidian-notes.ts");
