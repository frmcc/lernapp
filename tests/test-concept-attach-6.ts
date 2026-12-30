// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture, part 6 — the second review's mapping rules (lead S2), pure:
// no database, no model; statistics only (root rule 12).
/*
 * npm run test:conceptattach — the post-review rules: tests/test-concept-attach-5.ts. This file:
 *   §16 S2 a (`src/lib/concepts/concept-practice-cues.ts › practiceMark`, the rest of the line): cues mark only when they own the
 *       rest of the question's line (a points bracket, the next question's number at most) or stand in a closed bracket of
 *       cues — a printed answer, a hint or a question that starts with a cue word never; the goal reader of every upload too.
 *   §17 S2 b (the lead-in): a cue counts only on the question's own line or on cue lines right above it — a printed answer
 *       („Antwort: Nein, freiwillig“, „Lösung: … ist freiwillig“, punctuated or not) never; a MARKER naming a mid-line cue
 *       that ends the lead-in does (`concept-attach.ts › verifyAttach`); a page without line ends counts no lead-in cue
 *       (third check repair G7: tests/test-concept-attach-7.ts §29), its MARKER still marks.
 *   §18 S2 c: a bare plural heading („Übungsaufgaben“, „Zusatzaufgaben:“) marks no question, not even the first.
 *   §19 S2 d (`concept-attach-union.ts › unionMappings`): practice and the repeating slides read again over the union's questions —
 *       a question one pass missed never shifts the other's; two equal passes give that pass.
 *   §20 S2 e (`concept-practice-cues.ts › remarkWeight`): „nicht weniger wichtig“ never lowers, a negation or „aber“ anywhere in the
 *       quote never raises.
 *   §21 repair (`concept-attach-union.ts › unionMappings`): two quotes of one printed question („?“ or „.“ left out,
 *       „Aufgabe 1:“ kept) are one question in the union — its practice, the next question's and its slides as pass A's, in
 *       both orders; the longer quote stays (its own line's cue read).
 *   §22 repair (`concept-practice-cues.ts › practiceMark`): a label of any „…aufgabe“ / „…frage“ compound or with a sub-number
 *       („Bonusaufgabe (freiwillig)“, „Aufgabe 3b (freiwillig)“) above the question, any short label on its own line
 *       („Übung 4 – freiwillig:“) mark it; a missed question's tail or an answer run onto its line never.
 *   The third check (T1, a bracket of cues owns its line): tests/test-concept-attach-7.ts.
 */
// SECTIONS (grep "^  // §"):
//   §16 the rest of the line · §17 the lead-in · §18 a plural heading · §19 the union read again · §20 remarks
//   §21 two quotes of one question · §22 labels

import { ATTACH_SOURCE, mappingOf, verifyAttach, type AttachMapping, type AttachReply } from "../src/lib/concepts/concept-attach";
import { unionMappings } from "../src/lib/concepts/concept-attach-union";
import { focusPlan, type FocusAttachment, type FocusConcept } from "../src/lib/concepts/concept-focus-plan";
import { verifyGoals } from "../src/lib/concepts/concept-goals";
import { remarkWeight } from "../src/lib/concepts/concept-practice-cues";
import type { KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { normalizeDe } from "../src/lib/concepts/concept-normalize";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (s: Iterable<string>) => [...s].sort();

const VL = "src-vl3";
const page = (sourceId: string, n: number, lines: string[]): KnowledgePage => {
  const text = lines.join("\n");
  return { sourceId, page: n, title: lines[0] ?? "", text, tableText: "", words: text.split(/\s+/).filter(Boolean).length, figureHeavy: false, textless: false };
};
type ReplyQ = AttachReply["questions"][number];
const R = (q: Partial<ReplyQ> & { text: string }): ReplyQ => ({ no: null, page: 1, marker: "-", solutionPage: null, slides: [], units: [], ...q });
const reply = (questions: ReplyQ[]): AttachReply => ({ questions, parts: [], statements: [], extras: [] });
const KEYMAP: Record<string, string> = { U1: "c-var", U2: "c-sd", U3: "c-iqr", U4: "c-mean", U5: "c-median", D1: `${VL}|2`, D2: `${VL}|4` };
const SLIDES: KnowledgePage[] = [
  page(VL, 2, ["Was misst die Varianz?", "Die Varianz ist die mittlere quadrierte Abweichung der Messwerte von ihrem Mittelwert."]),
  page(VL, 4, ["Wiederholung", "Was misst die Varianz?", "Was misst der Median?", "Beide Fragen beantworten die Folien zu Lage und Streuung der Verteilung ausführlich."]),
];
const sheetOf = (lines: string[]) => [page(ATTACH_SOURCE, 1, lines)];
const attach = (sheet: KnowledgePage[], questions: ReplyQ[]) =>
  verifyAttach(reply(questions), { gen: 1, kind: "kontrollfragen", uploads: [{ uploadId: "up-vl3", sourceIds: [VL] }], attachPages: sheet, slidePages: SLIDES, keyMap: KEYMAP });
const flags = (m: AttachMapping) => m.questions.map((q) => q.practice);
const G = (question: string, answer = "-", answerPage: number | null = null) => ({ page: 7, question, answer, answerPage });
const goals = (lines: string[], qs: ReturnType<typeof G>[]) => verifyGoals({ objectives: [], questions: qs }, [page("src-deck", 7, lines)]);
const kept = (r: ReturnType<typeof goals>) => r.goals.map((g) => g.text);

const C = (id: string, name: string): FocusConcept => ({ id, lectureId: "lec-vl3", mergedIntoId: null, kern: false, name, cardKind: "Definition" });
const CONCEPTS = [C("c-var", "Varianz"), C("c-sd", "Standardabweichung"), C("c-iqr", "Interquartilsabstand"), C("c-mean", "Arithmetisches Mittel"), C("c-median", "Median")];
const plan = (m: AttachMapping) => {
  const a: FocusAttachment = { id: "kf1", kind: "kontrollfragen", uploadId: "up-vl3", focusOn: true, mapping: m };
  const p = focusPlan({ attachments: [a], lecturesOf: new Map([["up-vl3", ["lec-vl3"]]]), concepts: new Map(CONCEPTS.map((c) => [c.id, c])), onSlide: new Map(), dependsOn: new Map() });
  return { fg: sorted(p.fg), bg: sorted(p.bg) };
};

const Q_SEL = "Welche Stichprobenart entsteht bei Selbstanmeldung zu einer Online-Umfrage?";
const Q_VAR = "Was misst die Varianz?", Q_IQR = "Was misst der Interquartilsabstand?", Q_MED = "Wann ist der Median robuster als der Mittelwert?";
const Q_CALC = "Berechnen Sie die Varianz der Werte 2, 4 und 6.";

async function main() {
  // §16 the rest of the line
  console.log("§16 S2 a: cues mark only when they own the rest of the question's line");
  {
    const content = [" Freiwillige Stichprobe (Selbstselektion).", " – Freiwillige Teilnehmer unterscheiden sich systematisch von den übrigen.",
      " (freiwillige Teilnahme, Selbstselektion)", "\tFreiwillige Stichprobe", " Freiwillige Stichproben – warum sind sie verzerrt?"];
    const gKept = content.map((tail) => kept(goals(["Lernfragen", `1. ${Q_SEL}${tail}`, `2. ${Q_VAR}`], [G(Q_SEL), G(Q_VAR)])));
    check("goals: an answer, a hint, a tab column or a second question that starts with a cue word keeps the Prüffrage",
      gKept.every((k) => eq(k, [Q_SEL, Q_VAR])), gKept);
    const answered = goals(["Lernfragen", `1. ${Q_SEL} Freiwillige Stichprobe (Selbstselektion).`, `2. ${Q_VAR}`], [G(Q_SEL, "Freiwillige Stichprobe (Selbstselektion).", 7), G(Q_VAR)]);
    check("goals: the same with the printed answer in the reply: kept, its answer too", eq(kept(answered), [Q_SEL, Q_VAR]) && answered.goals[0].answer !== null, answered);
    const aFlags = content.map((tail) => flags(attach(sheetOf(["Kontrollfragen", `1. ${Q_SEL}${tail}`, `2. ${Q_VAR}`]), [R({ no: "1", text: Q_SEL }), R({ no: "2", text: Q_VAR })]).mapping));
    check("attach: the same tails leave the question an exam question", aFlags.every((f) => eq(f, [false, false])), aFlags);
    const markers = [" (freiwillig)", " [nur zur Übung]", " – Zusatzaufgabe", " Freiwillig.", " Zusatzaufgabe (2 Punkte)", " (freiwillig, 2 Punkte)"];
    const gDrop = markers.map((tail) => kept(goals(["Lernfragen", `1. ${Q_CALC}${tail}`, `2. ${Q_VAR}`], [G(Q_CALC), G(Q_VAR)])));
    const aMark = markers.map((tail) => flags(attach(sheetOf(["Kontrollfragen", `1. ${Q_CALC}${tail}`, `2. ${Q_VAR}`]), [R({ no: "1", text: Q_CALC }), R({ no: "2", text: Q_VAR })]).mapping));
    check("a marker that owns the rest of the line still marks: „(freiwillig)“, „[nur zur Übung]“, „– Zusatzaufgabe“, „Freiwillig.“, „Zusatzaufgabe (2 Punkte)“, „(freiwillig, 2 Punkte)“",
      gDrop.every((k) => eq(k, [Q_VAR])) && aMark.every((f) => eq(f, [true, false])), { gDrop, aMark });
    const next = sheetOf(["Kontrollfragen", `1. ${Q_CALC} – Zusatzaufgabe 2. ${Q_VAR}`, `3. ${Q_MED}`]);
    const n = attach(next, [R({ no: "1", text: Q_CALC }), R({ no: "2", text: Q_VAR }), R({ no: "3", text: Q_MED })]);
    const gn = goals(["Lernfragen", `1. ${Q_CALC} – Zusatzaufgabe 2. ${Q_VAR}`, `3. ${Q_MED}`], [G(Q_CALC), G(Q_VAR), G(Q_MED)]);
    check("…and before the next question's number on the same line („– Zusatzaufgabe 2.“): its own question, never the next",
      eq(flags(n.mapping), [true, false, false]) && eq(kept(gn), [Q_VAR, Q_MED]), { a: flags(n.mapping), g: kept(gn) });
  }

  // §17 the lead-in
  console.log("§17 S2 b: a lead-in cue counts on the question's own line or on cue lines right above it");
  {
    const Q1 = "Ist die Teilnahme an einer Online-Befragung für die Stichprobe verpflichtend?", Q2 = "Welche Verzerrung entsteht bei Selbstselektion einer Stichprobe?";
    const answers = ["Nein, die Teilnahme ist freiwillig", "Antwort: Nein, freiwillig", "Lösung: Die Teilnahme ist freiwillig", "Antwort: Nein, freiwillig."];
    const a = answers.map((x) => flags(attach(sheetOf(["Kontrollfragen zur Sitzung 3", `1. ${Q1}`, x, `2. ${Q2}`]), [R({ no: "1", text: Q1 }), R({ no: "2", text: Q2 })]).mapping));
    check("attach: a printed answer line before the next question, punctuated or not, marks nothing", a.every((f) => eq(f, [false, false])), a);
    const g = answers.map((x) => kept(goals(["Lernfragen", `1. ${Q1}`, x, `2. ${Q2}`], [G(Q1), G(Q2)])));
    check("goals: the same with no answer in the reply — both Prüffragen kept", g.every((k) => eq(k, [Q1, Q2])), g);
    const bare = goals(["Lernfragen", `1. ${Q1}`, "Freiwillig", `2. ${Q2}`], [G(Q1, "Freiwillig", 7), G(Q2)]);
    check("goals: a bare cue printed as the answer („Freiwillig“) is skipped as that answer, never the next question's marker",
      eq(kept(bare), [Q1, Q2]) && bare.goals[0].answer === "Freiwillig", bare);
    const cueLines = [["Freiwillig:", `2. ${Q2}`], [`Freiwillig: 2. ${Q2}`], ["Nur zur Übung:", `2. ${Q2}`], [`Zusatzaufgabe: ${Q2}`], ["Zusatzaufgabe:", `2. ${Q2}`]];
    const c = cueLines.map((x) => flags(attach(sheetOf(["Kontrollfragen", `1. ${Q1}`, ...x]), [R({ no: "1", text: Q1 }), R({ no: "2", text: Q2 })]).mapping));
    const cg = cueLines.map((x) => kept(goals(["Lernfragen", `1. ${Q1}`, ...x], [G(Q1), G(Q2)])));
    check("a cue line right above it, or a cue on its own line before it, still marks it („Freiwillig:“, „Nur zur Übung:“, „Zusatzaufgabe:“)",
      c.every((f) => eq(f, [false, true])) && cg.every((k) => eq(k, [Q1])), { c, cg });
    const remark = sheetOf(["Kontrollfragen", `1. ${Q1}`, "Diese Aufgabe ist freiwillig", `2. ${Q2}`]);
    const named = attach(remark, [R({ no: "1", text: Q1 }), R({ no: "2", text: Q2, marker: "freiwillig" })]);
    const unnamed = attach(remark, [R({ no: "1", text: Q1 }), R({ no: "2", text: Q2 })]);
    check("attach: a mid-line cue ending the lead-in marks only when the question's MARKER names it (kept as its marker); goals: never",
      eq(flags(named.mapping), [false, true]) && named.mapping.questions[1].marker === "freiwillig" && !named.warnings.some((w) => w.includes("MARKER"))
      && eq(flags(unnamed.mapping), [false, false]) && eq(kept(goals(["Lernfragen", `1. ${Q1}`, "Diese Aufgabe ist freiwillig", `2. ${Q2}`], [G(Q1), G(Q2)])), [Q1, Q2]),
      { named: named.mapping.questions, w: named.warnings, unnamed: flags(unnamed.mapping) });
    const long = "Für alle, die vertiefen möchten: Zusatzaufgabe, nur zur Übung, freiwillig, kein Klausurstoff, nicht prüfungsrelevant";
    const cutLine = attach(sheetOf(["Kontrollfragen", `1. ${Q_VAR}`, long, `2. ${Q_CALC}`]), [R({ no: "1", text: Q_VAR }), R({ no: "2", text: Q_CALC })]);
    check("a line the lead-in's window cuts is read whole: the words before the window end the lead-in, its cues after them mark nothing",
      long.length > 80 && eq(flags(cutLine.mapping), [false, false]), flags(cutLine.mapping));
    // „Noten 1 – 5“ broken over two lines: the two normalised forms differ in length, the page has no line ends
    const noLines = sheetOf(["Kontrollfragen zu den Noten 1 –", "5", `1. ${Q_IQR}`, "Nur zur Übung:", `2. ${Q_CALC}`]);
    const nl = attach(noLines, [R({ no: "1", text: Q_IQR }), R({ no: "2", text: Q_CALC })]);
    const nlMarker = attach(noLines, [R({ no: "1", text: Q_IQR }), R({ no: "2", text: Q_CALC, marker: "Nur zur Übung" })]);
    check("a page without line ends counts no lead-in cue (its lines unknown, it may be the previous question's): „Nur zur Übung:“ before a question marks it only as its MARKER",
      normalizeDe(noLines[0].text).length !== normalizeDe(noLines[0].text, { keepLines: true }).length && eq(flags(nl.mapping), [false, false])
      && eq(flags(nlMarker.mapping), [false, true]), { nl: flags(nl.mapping), marker: flags(nlMarker.mapping) });
  }

  // §18 a plural heading
  console.log("§18 S2 c: a bare plural heading marks no question");
  {
    for (const head of ["Übungsaufgaben", "Zusatzaufgaben:"]) {
      const lines = [head, `1. ${Q_VAR}`, `2. ${Q_IQR}`, `3. ${Q_MED}`];
      const g = goals(lines, [G(Q_VAR), G(Q_IQR), G(Q_MED)]);
      const a = attach(sheetOf(lines), [R({ no: "1", text: Q_VAR }), R({ no: "2", text: Q_IQR }), R({ no: "3", text: Q_MED })]);
      check(`„${head}“ above 1. … 3.: all three kept by the goal reader, none practice in an attachment`,
        eq(kept(g), [Q_VAR, Q_IQR, Q_MED]) && !g.warnings.some((w) => w.includes("practice")) && eq(flags(a.mapping), [false, false, false]), { g, a: flags(a.mapping) });
    }
    const marked = attach(sheetOf(["Übungsaufgaben (freiwillig)", `1. ${Q_CALC}`, `2. ${Q_IQR}`]), [R({ no: "1", text: Q_CALC }), R({ no: "2", text: Q_IQR })]);
    const named = attach(sheetOf(["Kontrollfragen", `1. ${Q_VAR}`, "Übungsaufgaben", `2. ${Q_CALC}`]), [R({ no: "1", text: Q_VAR }), R({ no: "2", text: Q_CALC, marker: "Übungsaufgaben" })]);
    check("„Übungsaufgaben (freiwillig)“ still marks the question below it (its first, as before); a MARKER naming the bare heading does not",
      eq(flags(marked.mapping), [true, false]) && eq(flags(named.mapping), [false, false]), { marked: flags(marked.mapping), named: flags(named.mapping) });
  }

  // §19 the union read again
  console.log("§19 S2 d: practice and the repeating slides read again over the union's questions");
  {
    const R3 = (marker = "-") => [R({ no: "1", text: Q_CALC, units: ["U1"], marker }), R({ no: "2", text: Q_IQR, units: ["U3"] }), R({ no: "3", text: Q_MED, units: ["U5"] })];
    const trailing = sheetOf(["Kontrollfragen zur Sitzung 4", `1. ${Q_CALC} (freiwillig)`, `2. ${Q_IQR}`, `3. ${Q_MED}`]);
    const tA = attach(trailing, R3()).mapping, tB = attach(trailing, R3().slice(1)).mapping, tU = unionMappings(tA, tB, trailing, SLIDES);
    check("the plan's sheet, pass B missing Q1: Q2 no practice, Interquartilsabstand in front — as pass A alone",
      eq(flags(tU), [true, false, false]) && plan(tU).fg.includes("c-iqr") && eq(plan(tU), plan(tA)), { u: flags(tU), plan: plan(tU) });
    const below = sheetOf(["Kontrollfragen zur Sitzung 4", `1. ${Q_CALC}`, "(freiwillig)", `2. ${Q_IQR}`, `3. ${Q_MED}`]);
    const bA = attach(below, R3("freiwillig")).mapping, bB = attach(below, R3().slice(1)).mapping;
    const bU = unionMappings(bA, bB, below, SLIDES), bU2 = unionMappings(bB, bA, below, SLIDES);
    check("a MARKER right below Q1 (pass A) and a pass B that missed Q1 (its Q2 practice alone): the union keeps Q2 an exam question, either order",
      eq(flags(bB), [true, false]) && eq(flags(bU), [true, false, false]) && eq(flags(bU2), [true, false, false]) && bU.questions[0].marker === "freiwillig"
      && plan(bU).fg.includes("c-iqr") && !plan(bU).bg.includes("c-iqr"), { b: flags(bB), u: flags(bU), u2: flags(bU2), plan: plan(bU) });
    const line = sheetOf(["Kontrollfragen", `1. ${Q_VAR} 2. ${Q_IQR} (freiwillig)`, `3. ${Q_MED}`]);
    const R3L = [R({ no: "1", text: Q_VAR, units: ["U1"] }), R({ no: "2", text: Q_IQR, units: ["U3"] }), R({ no: "3", text: Q_MED, units: ["U5"] })];
    const lA = attach(line, R3L).mapping, lB = attach(line, [R3L[0], R3L[2]]).mapping, lU = unionMappings(lA, lB, line, SLIDES);
    // T1 (tests/test-concept-attach-7.ts): the bracket after the missed second question no longer marks the first in pass B either
    check("two questions on one line, pass B missing the second: the first owns its line only up to the second in the union (Varianz in front); pass B alone keeps it exam too",
      eq(flags(lB), [false, false]) && eq(flags(lU), [false, true, false]) && plan(lU).fg.includes("c-var"), { b: flags(lB), u: flags(lU) });
    const same = [tA, bA, lA].every((m) => eq(unionMappings(m, m, m === tA ? trailing : m === bA ? below : line, SLIDES), m));
    const idem = eq(unionMappings(bU, bA, below, SLIDES), bU) && eq(unionMappings(bU, bB, below, SLIDES), bU) && eq(unionMappings(lU, lB, line, SLIDES), lU);
    check("two equal passes give that pass byte for byte; joining either pass again changes nothing", same && idem);
    const recap = sheetOf(["Kontrollfragen", `1. ${Q_VAR}`, "2. Was misst der Median?"]);
    const rA = attach(recap, [R({ no: "1", text: Q_VAR, slides: ["D2", "D1"] }), R({ no: "2", text: "Was misst der Median?" })]).mapping;
    const rB = attach(recap, [R({ no: "1", text: Q_VAR, slides: ["D2", "D1"] })]).mapping;
    const rU = unionMappings(rA, rB, recap, SLIDES), rU2 = unionMappings(rB, rA, recap, SLIDES);
    check("the recap slide pass A dropped (it holds two of the file's questions) stays dropped though pass B, missing one, kept it",
      eq(rB.questions[0].slides, [{ sourceId: VL, page: 4 }, { sourceId: VL, page: 2 }]) && eq(rU.questions[0].slides, [{ sourceId: VL, page: 2 }])
      && eq(rU2.questions[0].slides, [{ sourceId: VL, page: 2 }]), { b: rB.questions[0].slides, u: rU.questions[0].slides, u2: rU2.questions[0].slides });
    const legacy = (m: AttachMapping): AttachMapping => ({ ...m, questions: m.questions.map((q) => { const { marker, ...rest } = q; return marker === undefined ? q : rest; }) });
    const lg = unionMappings(legacy(bA), bB, below, SLIDES);
    check("mappingOf keeps a question's marker; a mapping stored before it reads its practice as marked (the union ORs it, as before)",
      eq(mappingOf(JSON.stringify(bA)), bA) && !("marker" in (mappingOf(JSON.stringify(legacy(bA)))?.questions[0] ?? {}))
      && lg.questions[0].practice && !("marker" in lg.questions[0]), lg.questions);
  }

  // §20 remarks
  console.log("§20 S2 e: a remark never flips");
  {
    const w = (s: string) => remarkWeight(normalizeDe(s));
    const notMinus = ["Nicht weniger wichtig ist die Standardabweichung.", "Ein nicht weniger wichtiges Maß ist der Interquartilsabstand.", "Keineswegs weniger wichtig ist der Median."];
    check("„nicht weniger wichtig“ (as important) never lowers", notMinus.every((s) => w(s) !== "minus"), notMinus.map(w));
    const notPlus = ["Die Effektstärke ist wichtig für die Praxis; in der Klausur kommt sie nicht dran.", "Die Herleitung ist wichtig für das Verständnis. Prüfungsrelevant ist sie aber nicht.",
      "Die Varianz ist wichtig, aber die Herleitung kommt so nicht dran.", "Das Konfidenzintervall ist keineswegs wichtig."];
    check("a negation or „aber“ anywhere in the quote never raises: dropped", notPlus.every((s) => w(s) === null), notPlus.map(w));
    const keep = { "Wichtig für die Klausur!": "plus", "Klausurrelevant!": "plus", "Das ist nicht prüfungsrelevant.": "minus", "Weniger wichtig sind die historischen Details.": "minus" };
    check("„Wichtig für die Klausur!“ and „Klausurrelevant!“ raise, „nicht prüfungsrelevant“ and a plain „weniger wichtig“ lower",
      Object.entries(keep).every(([s, v]) => w(s) === v), Object.keys(keep).map(w));
  }

  // §21 two quotes of one question
  console.log("§21 repair: two quotes of one printed question are one question in the union");
  {
    const R3 = (q1: string, marker = "-") => [R({ no: "1", text: q1, units: ["U1"], marker }), R({ no: "2", text: Q_IQR, units: ["U3"] }), R({ no: "3", text: Q_MED, units: ["U5"] })];
    const tail = sheetOf(["Kontrollfragen zur Sitzung 4", `1. ${Q_CALC} (freiwillig)`, `2. ${Q_IQR}`, `3. ${Q_MED}`]);
    const label = sheetOf(["Kontrollfragen zur Sitzung 4", `Aufgabe 1: ${Q_CALC} (freiwillig)`, `Aufgabe 2: ${Q_IQR}`, `Aufgabe 3: ${Q_MED}`]);
    const scenes: [string, KnowledgePage[], string][] = [["„.“ left out", tail, Q_CALC.slice(0, -1)], ["„Aufgabe 1:“ kept", label, `Aufgabe 1: ${Q_CALC}`]];
    for (const [name, sheet, twin] of scenes) {
      const A = attach(sheet, R3(Q_CALC, "freiwillig")).mapping, B = attach(sheet, R3(twin)).mapping;
      const U = unionMappings(A, B, sheet, SLIDES), U2 = unionMappings(B, A, sheet, SLIDES);
      check(`pass B quotes Q1 with ${name}: one K per printed question, Q1 practice and Varianz in the background as in pass A — either order`,
        eq(flags(A), [true, false, false]) && eq(flags(B), [true, false, false]) && eq(flags(U), [true, false, false]) && eq(flags(U2), [true, false, false])
        && eq(plan(U), plan(A)) && eq(plan(U2), plan(A)) && eq(unionMappings(U, A, sheet, SLIDES), U) && eq(unionMappings(U, B, sheet, SLIDES), U),
        { u: U.questions.map((q) => [q.text, q.practice]), u2: U2.questions.map((q) => [q.text, q.practice]), plan: plan(U) });
    }
    const task = `${Q_CALC} Deuten Sie das Ergebnis.`, two2 = sheetOf(["Kontrollfragen zur Sitzung 4", `1. ${task} – Zusatzaufgabe`, `2. ${Q_IQR}`]);
    const sA = attach(two2, [R({ no: "1", text: Q_CALC }), R({ no: "2", text: Q_IQR })]).mapping, sB = attach(two2, [R({ no: "1", text: task }), R({ no: "2", text: Q_IQR })]).mapping;
    const sU = unionMappings(sA, sB, two2, SLIDES), sU2 = unionMappings(sB, sA, two2, SLIDES);
    check("pass A quoting only the task's first sentence, pass B all of it: the longer quote stays, its „– Zusatzaufgabe“ marks it — either order",
      eq(flags(sA), [false, false]) && eq(flags(sB), [true, false]) && eq(sU.questions.map((q) => [q.text, q.practice]), [[task, true], [Q_IQR, false]]) && eq(sU2, sU), { u: sU.questions, u2: sU2.questions });
    const Q_ZS = "Was ist eine Zufallsstichprobe?", M = "Zusatzaufgabe, nur zur Übung";
    const below = sheetOf(["Kontrollfragen zur Sitzung 4", `1. ${Q_MED}`, `2. ${Q_ZS}`, `(${M})`, `3. ${Q_IQR}`]);
    const bA = attach(below, [R({ no: "1", text: Q_MED, units: ["U5"] }), R({ no: "2", text: Q_ZS, units: ["U2"], marker: M }), R({ no: "3", text: Q_IQR, units: ["U3"] })]).mapping;
    const bB = attach(below, [R({ no: "1", text: Q_MED, units: ["U5"] }), R({ no: "2", text: Q_ZS.slice(0, -1), units: ["U2"] })]).mapping;
    const bU = unionMappings(bA, bB, below, SLIDES), bU2 = unionMappings(bB, bA, below, SLIDES);
    check("a MARKER line below Q2, pass B dropping its „?“ and missing Q3: Q3 stays an exam question, Interquartilsabstand in front — either order",
      eq(flags(bA), [false, true, false]) && eq(flags(bU), [false, true, false]) && eq(flags(bU2), [false, true, false]) && plan(bU).fg.includes("c-iqr") && plan(bU2).fg.includes("c-iqr"),
      { u: flags(bU), u2: flags(bU2) });
    const worked = page(VL, 12, ["Beispiel: Varianz", Q_CALC, "Mittelwert 4; Abweichungen -2, 0 und 2; Quadratsumme 8; geteilt durch n - 1 = 2 ergibt die Varianz 4."]);
    const two = sheetOf(["Kontrollfragen zur Sitzung 4", `1. ${Q_CALC}`, `2. ${Q_IQR}`]);
    const att = (q1: string) => verifyAttach(reply([R({ no: "1", text: q1, slides: ["D3"] }), R({ no: "2", text: Q_IQR })]),
      { gen: 1, kind: "kontrollfragen", uploads: [{ uploadId: "up-vl3", sourceIds: [VL] }], attachPages: two, slidePages: [...SLIDES, worked], keyMap: { ...KEYMAP, D3: `${VL}|12` } }).mapping;
    const wA = att(Q_CALC), wB = att(Q_CALC.slice(0, -1)), at12 = (m: AttachMapping) => m.questions.map((q) => q.slides.map((x) => x.page));
    check("a worked example posing Q1 that both passes kept stays on Q1 in the union, either order (two quotes count once)",
      eq(at12(wA), [[12], []]) && eq(at12(wB), [[12], []]) && eq(at12(unionMappings(wA, wB, two, [...SLIDES, worked])), [[12], []]) && eq(at12(unionMappings(wB, wA, two, [...SLIDES, worked])), [[12], []]),
      { a: at12(wA), u: at12(unionMappings(wA, wB, two, [...SLIDES, worked])) });
  }

  // §22 labels
  console.log("§22 repair: a question's label marks it — a compound, a sub-number, a short label on its own line");
  {
    const lead = (lines: string[]) => ({ g: kept(goals(lines, [G(Q_VAR), G(Q_IQR), G(Q_MED)])), a: flags(attach(sheetOf(lines), [R({ text: Q_VAR }), R({ text: Q_IQR }), R({ text: Q_MED })]).mapping) });
    const marked = [["Bonusaufgabe (freiwillig)", Q_IQR], ["Bonusfrage – freiwillig:", Q_IQR], ["Aufgabe 3b (freiwillig)", Q_IQR], [`Bonusfrage (freiwillig) ${Q_IQR}`],
      [`Übung 4 – freiwillig: ${Q_IQR}`], [`Exkurs, nur zur Übung: ${Q_IQR}`], [`Aufgabe 3b (freiwillig) ${Q_IQR}`]].map((x) => lead(["Kontrollfragen", `1. ${Q_VAR}`, ...x, `3. ${Q_MED}`]));
    check("goals drop it, an attachment without a MARKER reads it as practice: „Bonusaufgabe (freiwillig)“, „Bonusfrage – freiwillig:“, „Aufgabe 3b (freiwillig)“ above; „Bonusfrage (freiwillig)“, „Übung 4 – freiwillig:“, „Exkurs, nur zur Übung:“, „Aufgabe 3b (freiwillig)“ before it",
      marked.every((r) => eq(r.g, [Q_VAR, Q_MED]) && eq(r.a, [false, true, false])), marked);
    const free = [[`1. Was ist Streuung? (freiwillig) 2. ${Q_IQR}`], [`Antwort: Nein, freiwillig 2. ${Q_IQR}`], [`Nein, freiwillig 2. ${Q_IQR}`]]
      .map((x) => lead(["Kontrollfragen", `1. ${Q_VAR}`, ...x, `3. ${Q_MED}`]));
    check("a missed question's tail („? (freiwillig) 2.“) or an answer run onto its line never marks it",
      free.every((r) => eq(r.g, [Q_VAR, Q_IQR, Q_MED]) && eq(r.a, [false, false, false])), free);
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach (tests/test-concept-attach-6.ts: the second review's mapping rules): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
