/**
 * The fixtures of the tier settle's suites (P9b Must 1): a statistics lecture laid out like the
 * Hämatologie run's slides — a running deck header, a lead-in line, one-word list lines, a wrapped
 * line, a hedge in a sibling clause, a picture-body slide with its transcript, a figure slide —
 * never its content (root rule 12); its units, the builder reply shapes and what the stores keep
 * of a built fact. Used by suite conceptknowledge (tests/test-concept-settle.ts,
 * tests/test-concept-settle-order.ts).
 */
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { applyTranscripts, nameLexicon } from "../src/lib/concepts/concept-anchor";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type BuilderReply, type BuiltFact, type KnowledgePage, type UploadFact } from "../src/lib/concepts/concept-knowledge";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { countsAsFigure } from "../src/lib/concepts/concept-settle";

/** A slide of a statistics deck: the running header first, then the slide's own title. */
export const HEADER = "Statistik I – Grundlagen der Inferenz";
export function slide(n: number, title: string, body: string[], extra: Partial<KnowledgePage> & { bodySparse?: boolean; pictureBody?: boolean } = {}): KnowledgePage {
  const text = [HEADER, title, ...body].join("\n");
  return { sourceId: "S", page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}
export const PAGES = applyTranscripts([
  slide(1, "Fehlerarten beim Testen", ["2 Arten von Fehlern", "Typ-I-Fehler (α-Fehler, Fehlalarm)", "Typ-II-Fehler (β-Fehler, übersehener Effekt)"]),
  slide(2, "Kennwerte der Lage", ["Lagemaße:", "Median", "Modus", "Mittelwert",
    "Median (Zentralwert): robust gegen Ausreißer, ca. 50 % der", "Werte liegen darunter"]),
  slide(3, "Streuung", ["Varianz = mittlere quadrierte Abweichung", "Standardabweichung = Wurzel aus der Varianz", "wichtigster Streuungskennwert: Standardabweichung"]),
  slide(4, "Boxplot", [], { bodySparse: true, pictureBody: true }),
  slide(5, "Streudiagramm", ["x-Achse", "Alter", "y-Achse", "Punkte", "r = 0,82 bei n = 120 Personen"], { figureHeavy: true }),
  slide(6, "Konfidenzintervall", [], { bodySparse: true, pictureBody: true }),
], [{ sourceId: "S", page: 6, lines: ["95-%-Konfidenzintervall: M ± 1,96 · SE", "Breite sinkt mit wachsendem n"] }]);
export const NAMES = nameLexicon(PAGES);
export const unit = (id: string, key: string, name: string, kind: BuildUnit["kind"], pageNo: number, extra: Partial<BuildUnit> = {}): BuildUnit =>
  ({ id, key, name, kind, kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "S", pageFrom: pageNo, pageTo: pageNo, inCall: true, ...extra });
export const UNITS = [
  unit("u-err", "U1", "Typ-I-Fehler", "Definition", 1, { tier: "T1", emphasis: 1 }),
  unit("u-lage", "U2", "Lagemaße", "Definition", 2),
  unit("u-str", "U3", "Varianz", "Construct", 3, { kern: true, tier: "T1", emphasis: 3, lectureId: "L2" }),
  unit("u-box", "U4", "Boxplot", "Definition", 4, { tier: "T3", lectureId: "L2" }),
  unit("u-scat", "U5", "Streudiagramm", "Construct", 5, { lectureId: "L2" }),
  unit("u-ki", "U6", "Konfidenzintervall", "Method", 6, { tier: "T1", lectureId: "L3" }),
];
export const fr = (key: string, unitKey: string, facet: string, type: string, subject: string, relation: string, value: string, pageNo: number, anchor: string, extra: Partial<BuilderFactReply> = {}): BuilderFactReply =>
  ({ key, unit: unitKey, facet, type, tier: "-", subject, relation, value, qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: pageNo, anchor, ...extra });
export const reply = (facts: BuilderFactReply[], extra: Partial<BuilderReply> = {}): BuilderReply => ({ facts, sets: [], contrasts: [], procs: [], statuses: [], newUnits: [], ...extra });
export const ROOMY = factCapsOf(30, { ...CONCEPT_POLICY.facts, t2PerLecture: 30, perBuilderCall: 40, perUnit: 10 });
export const ctxOf = (extra: Partial<Parameters<typeof reduceBuild>[1]> = {}): Parameters<typeof reduceBuild>[1] =>
  ({ mode: "units", units: UNITS, pages: PAGES, names: NAMES, existing: [], caps: ROOMY, ...extra });
/** What the stores keep of a built fact, as the next builder's `existing` reads it
 *  (`src/lib/team/team-knowledge-settle.ts › existingFacts`). */
export const stored = (f: BuiltFact, id = `${f.unitId}:${f.key}`): UploadFact => ({
  id, unitId: f.unitId as string, facet: f.draft.facet, type: f.draft.type, tier: f.draft.tier, subject: f.draft.subject, relation: f.draft.relation,
  value: f.draft.value, text: f.text, page: f.page, status: f.draft.setKey && f.status !== "dropped" ? "anchored" : f.status, core: f.core,
  figure: f.anchorKind === "figure", figureCap: f.anchorKind === "figure" && countsAsFigure(f.draft.anchor, PAGES.find((p) => p.page === f.page)),
  setMember: !!f.draft.setKey, note: f.note, anchor: f.draft.anchor,
});
