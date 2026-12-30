// @suite teamitemsio
// Team engine — the P9h6 part-A review round, lists: brackets, enumerations of labels and the twin units' shared slots; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Errata from P9h6 part A“, its review fix round; the review finding named in
 * each section). Statistics shapes only (root rule 12): Statistik I's p26 nesting, the error types and sums of squares of a test, the
 * scale levels, the measures of central tendency. The keys and drafts of the same round: tests/test-team-items-p9h6r.ts.
 *   §1 brackets (`concept-set-lines.ts › bracketPair` in `concept-keyed-grade.ts › gradeSet`; `team-item-set-draft.ts › listParts`'
 *      `nested`): a bracket names a second member only where the slide prints the nesting, never as a gloss, never in an ordered
 *      recall (GEN-2).
 *   §2 enumerations (`concept-numbered-frame.ts › numberList`, `› withNumberLists`): labels joined by „und“, “and” or commas are labelled
 *      like a range, “through” joins a range (GEN-6).
 *   §3 twin slots (`concept-settle-members.ts › unitTwinsOf` through `› readersOf`): only restated facts share one (COR-4).
 * No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 brackets · §2 enumerations · §3 twin slots

import type { ItemSet } from "../src/lib/quiz/team-items-reads";
import { gradeSet } from "../src/lib/concepts/concept-keyed-grade";
import { numberList, numberRange, numberedFrame, withNumberLists } from "../src/lib/concepts/concept-numbered-frame";
import { readersOf } from "../src/lib/concepts/concept-settle-members";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { SCALES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput } from "./team-items-fixtures";

// §1 brackets

console.log("§1 brackets (GEN-2: only where the slide prints the nesting)");
const list = (labels: string[], ordered: boolean, nested: number[] = []) => ({ ordered, members: labels.map((l, i) => ({ label: l, accept: [{ form: l, origin: "key" as const }],
  position: i + 1, factId: `F${i}`, ...(nested.includes(i) ? { nested: true as const } : {}) })) });
const SK = list(["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"], false);
const graded = (a: string, s: ReturnType<typeof list>) => gradeSet(a.split(" | "), s, {}, {});
check("a bracket glossing its line names no second member: „(= …)“, „(d.h. …)“, „(sog. …)“, „(auch …)“, „(…?)“ and a bare bracket of a list without nesting — a hedge as before P9h6 (the review's probe: 4 of 4)",
  ["(= Ordinalskala)", "(d.h. Ordinalskala)", "(sog. Ordinalskala)", "(auch Ordinalskala)", "(Ordinalskala?)", "(Ordinalskala)"]
    .every((b) => { const r = graded(`Nominalskala ${b} | Intervallskala | Verhältnisskala`, SK); return !r.hits[0] && !r.hits[1] && r.verdict === "partial"; }));
const AUS = (nested: number[] = []) => list(["kategorial", "diskret", "kontinuierlich/stetig", "dichotom/binär"], false, nested);
check("…a hierarchy word prints the nesting: Statistik I's p26 „kategorial (Sonderform: dichotom/binär)“ counts both (run 13's L18)",
  eq(graded("kategorial (Sonderform: dichotom/binär) | diskret | kontinuierlich/stetig", AUS()).hits, [true, true, true, true]));
const bare = graded("kategorial (dichotom) | diskret | kontinuierlich/stetig", AUS());
check("…a bare bracket counts a member only when the slide nests it under a lead not its own (the secret's `nested`); else the line is a hedge as before",
  eq(graded("kategorial (dichotom) | diskret | kontinuierlich/stetig", AUS([3])).hits, [true, true, true, true]) && !bare.hits[0] && !bare.hits[3] && bare.verdict === "partial", bare);
check("…a gloss names no second member even of a nested one: „kategorial (= dichotom)“, „kategorial (sog. dichotom)“, „kategorial (dichotom?)“",
  ["(= dichotom)", "(sog. dichotom)", "(dichotom?)"].every((b) => { const r = graded(`kategorial ${b} | diskret | kontinuierlich/stetig`, AUS([3])); return !r.hits[0] && !r.hits[3]; }));
const STEPS = list(["Hypothesen formulieren", "Signifikanzniveau festlegen", "Teststatistik berechnen", "Entscheidung treffen"], true, [1]);
check("…never in an ordered recall: two steps merged in one line never count as both, a hierarchy word or a nested member aside",
  !graded("Hypothesen formulieren (inkl. Signifikanzniveau festlegen) | Teststatistik berechnen | Entscheidung treffen", STEPS).hits[1]
  && !graded("Hypothesen formulieren (Signifikanzniveau festlegen) | Teststatistik berechnen | Entscheidung treffen", STEPS).hits[1]);
const sub = (id: string, subject: string, value: string, anchor: string, pos: number) =>
  fact(id, { conceptId: "C-aus", type: "classification", facet: "classification", setId: "S-aus", pos, subject, relation: ":", value, anchor, page: 26 });
const P26 = [sub("F-kat", "kategorial", "endlich viele Ausprägungen", "kategorial: endlich viele Ausprägungen", 1),
  sub("F-dis", "diskret", "abzählbar viele Ausprägungen", "diskret: abzählbar viele Ausprägungen", 2),
  sub("F-dic", "dichotom/binär", "nur 2 mögliche Ausprägungen", "Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen", 3)];
const P26_SET: ItemSet = { ...SCALES, id: "S-aus", conceptId: "C-aus", name: "Ausprägungen von Variablen", ordered: false, size: 3, anchor: "kategorial", page: 26, members: P26 };
const p26Draft = quickDrafts({ cues: [cue("S1", "set", "Nenne die drei Ausprägungen von Variablen.")] }, quickInput({ setIds: ["S-aus"] }), { L1: "L1", S1: "S-aus" },
  ctxWith(P26, {}, [P26_SET], [...byConcept.values(), concept("C-aus", "Variablen")])).drafts[0];
const p26Secret = p26Draft?.draft.secret.family === "set_recall" ? p26Draft.draft.secret.members : [];
check("`listParts`: a member printed under a lead not its own („Sonderform: dichotom/binär: …“) is drafted `nested`; the others not",
  eq(p26Secret.map((m) => !!m.nested), [false, false, true]), p26Secret);

// §2 enumerations

console.log("§2 enumerations (GEN-6)");
const framed = (frames: string[], names: string[]) => ({ ordered: false, members: names.map((l, i) => ({ label: l, frame: frames[i], accept: [{ form: l, origin: "key" as const }],
  position: i + 1, factId: `F${i}` })) });
const FE = framed(["Typ-I-Fehler", "Typ-II-Fehler"], ["Alpha-Fehler", "Beta-Fehler"]), EN = framed(["Type I error", "Type II error"], ["alpha error", "beta error"]);
const QS = framed(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"], ["sequenziell", "hierarchisch", "eindeutig"]);
const QE = framed(["Type I sum of squares", "Type II sum of squares", "Type III sum of squares"], ["sequential", "hierarchical", "unique"]);
const labelled = (a: string, s: ReturnType<typeof framed>) => { const r = gradeSet(a.split(" | "), s, {}, {}); return r.verdict === "partial" && !r.hits.some(Boolean) ? r.labelled : null; };
check("labels joined by „und“, “and”, commas or “through” are labelled like a range — partial, no name hit (the review's probe graded them 0 of n, „Typ I, II und III“ 1 of 3)",
  eq(labelled("Typ I und Typ II", FE), [0, 1]) && eq(labelled("Typ-I- und Typ-II-Fehler", FE), [0, 1]) && eq(labelled("Types I and II", EN), [0, 1])
  && eq(labelled("Type I and Type II errors", EN), [0, 1]) && eq(labelled("type 1 and type 2", EN), [0, 1]) && eq(labelled("Typ I, II und III", QS), [0, 1, 2])
  && eq(labelled("Type I, II and III", QE), [0, 1, 2]) && eq(labelled("Type I through III", QE), [0, 1, 2]), [labelled("Typ I, II und III", QS), gradeSet(["Typ I, II und III"], QS, {}, {})]);
const feFrames = numberedFrame(["Typ-I-Fehler", "Typ-II-Fehler"]) ?? [], qsFrames = numberedFrame(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"]) ?? [];
check("`numberList`: ≥ 2 of the frame's own numbers, each once, joined; none for one number, a repeat, a number off the frame, another word, a trailing joiner",
  eq(numberList("Typ I, II und III", qsFrames), [0, 1, 2]) && numberList("Typ I", feFrames) === null && numberList("Typ I und Typ I", feFrames) === null
  && numberList("Typ I und Typ IV", feFrames) === null && numberList("Typ I und Varianz", feFrames) === null && numberList("Typ I und", feFrames) === null
  && eq(numberRange("Type I thru III", numberedFrame(["Type I sum of squares", "Type II sum of squares", "Type III sum of squares"]) ?? []), [0, 1, 2]));
const tags = [["typi", "typ1", "typifehler", "typ1fehler"], ["typii", "typ2", "typiifehler", "typ2fehler"]];
const whole = withNumberLists(feFrames, tags);
check("`withNumberLists`: a run of comma pieces stays one only where a piece alone reads nothing („Typ I, II“); „Typ I, Typ II“ splits as before; without a frame `whole` as given",
  !!whole?.("Typ I, II") && !whole?.("Typ I, Typ II") && withNumberLists(null, tags) === undefined);
const mixed = gradeSet(["Typ I und Beta-Fehler"], FE, {}, {});
check("…a name beside a number is no enumeration: „Typ I und Beta-Fehler“ hits Beta-Fehler, labels Typ I", mixed.hits[1] && !mixed.hits[0] && eq(mixed.labelled, [0]), mixed);

// §3 twin slots

console.log("§3 twin slots (COR-4: only a restated fact shares a twin's slot)");
const rf = (id: string, unitId: string, setId: string | null, subject: string, relation: string, value: string, page: number, type = "classification", facet = "classification") =>
  ({ id, setId, type, facet, figure: false, unitId, sourceId: "S1", page, anchor: `${subject} ${relation} ${value}`, slots: { subject, relation, value, keySlot: "subject" } });
const TL = ["Modus", "Median", "arithmetisches Mittel"].map((s, i) => rf(`F-l${i}`, "C-lage", "S-lage", s, ":", ["häufigster Wert", "mittlerer Wert", "Durchschnitt"][i], 3));
const TZ = ["Modus", "Median", "arithmetisches Mittel"].map((s, i) => rf(`F-z${i}`, "C-zt", "S-zt", s, ":", ["häufigster Wert", "teilt die Verteilung in zwei Hälften", "Summe durch n"][i], 8));
const ROB = rf("F-rob", "C-zt", null, "Median", "ist", "robust gegenüber Ausreißern", 9, "property", "properties");
const ROB2 = rf("F-rob2", "C-lage", null, "Median", "ist", "robust gegen Ausreißer", 4, "property", "properties");
const EX = rf("F-ex", "C-lage", null, "Median", "Beispiel", "Einkommensverteilung", 4, "example", "example");
const EASY = rf("F-easy", "C-lage", null, "Median", "ist", "leicht zu berechnen", 4, "property", "properties");
const TF = [...TL, ...TZ, ROB, EX], TU = [{ id: "C-lage", name: "Lagemaße", p: 3 }, { id: "C-zt", name: "Maße der zentralen Tendenz", p: 8 }]
  .map((u) => ({ id: u.id, kern: false, name: u.name, sourceId: "S1", pageFrom: u.p, pageTo: u.p + 1, kind: "Construct" as const }));
const twinsOf = (fs: typeof TF) => { const sets = new Map(["S-lage", "S-zt"].map((s) => [s, fs.filter((f) => f.setId === s)]));
  return readersOf(fs, TU, sets, (s) => (sets.get(s) ?? [])[0]?.unitId ?? "", () => false, () => true).twins; };
const tw = twinsOf(TF), tw2 = twinsOf([...TF, ROB2]), tw3 = twinsOf([...TF, EASY]);
check("the twins' members share a slot; a property or an example of the same SUBJECT keeps its own (the review shadowed „robust gegenüber Ausreißern“ to T3)",
  eq(tw.get("F-l1"), ["F-z1"]) && eq(tw.get("F-z1"), ["F-l1"]) && !tw.has("F-rob") && !tw.has("F-ex"), Object.fromEntries(tw));
check("…one TYPE and facet whose VALUEs share a word (one inflection apart) restate one reading: the two robustness claims share a slot",
  eq(tw2.get("F-rob"), ["F-rob2"]) && eq(tw2.get("F-rob2"), ["F-rob"]) && !tw2.has("F-ex"), Object.fromEntries(tw2));
check("…one TYPE and facet saying another thing of the SUBJECT do not: „robust gegenüber Ausreißern“ and „leicht zu berechnen“ keep their own slots",
  !tw3.has("F-rob") && !tw3.has("F-easy"), Object.fromEntries(tw3));

finish("test-concept-sets-p9h6r.ts");
