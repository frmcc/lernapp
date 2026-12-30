// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture, part 5 — the post-review rules of the mapping (group B),
// pure: no database, no model; statistics only (root rule 12).
/*
 * npm run test:conceptattach — the check's base rules: tests/test-concept-attach.ts; the call: -3.ts. This file:
 *   §11 C5 (`src/lib/concepts/concept-practice-cues.ts › remarkWeight`): a split, hedged or post-verb negation lowers, a negated or
 *       mixed remark never raises (dropped), plain raising remarks raise; end to end a „kommt nicht dran“ remark is bg.
 *   §12 C6, C12, C13, L6 (`concept-practice-cues.ts › practiceMark`, shared by `concept-attach.ts › verifyAttach` and
 *       `concept-goals.ts › verifyGoals`): a cue counts only in a marker's place — a trailing „(freiwillig)“ the reply left
 *       out marks its own question, never the next; a MARKER on its own line below; a sheet's sentence marks nothing; a
 *       content word („freiwillig gezogen“, „nur Übung oder“) never; a printed answer before the next question never;
 *       inflected headings („Freiwillige Zusatzaufgaben:“) do.
 *   §13 C7: parts by place — an unnumbered stem keeps them, a restarted „1.“ takes its own.
 *   §14 L5: the slide titled with the question that holds its material is kept; a „Lernfragen“ slide or one holding two
 *       of the file's questions is dropped.
 *   §15 B1 (`concept-attach-union.ts › unionMappings`, `concept-attach.ts › mappingComplete`, `concept-focus-plan.ts ›
 *       focusPlan` partial): the union of two passes, idempotent; what one pass missed the other's brings to the
 *       foreground; a partial mapping's foreground acts, its background not. The second review's rules (S2): tests/test-concept-attach-6.ts.
 */
// SECTIONS (grep "^  // §"):
//   §11 remarks · §12 practice in a marker's place · §13 parts by place · §14 the repeating slide · §15 two passes

import {
  ATTACH_PASSES, ATTACH_SOURCE, mappingComplete, mappingOf, verifyAttach, type AttachMapping, type AttachQuestion, type AttachReply,
} from "../src/lib/concepts/concept-attach";
import { unionMappings } from "../src/lib/concepts/concept-attach-union";
import { focusPlan, type FocusAttachment, type FocusConcept, type FocusInputs } from "../src/lib/concepts/concept-focus-plan";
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
const R = (q: Partial<ReplyQ> & { text: string }): ReplyQ => ({ no: null, page: 1, marker: "", solutionPage: null, slides: [], units: [], ...q });
const reply = (questions: ReplyQ[], more: Partial<AttachReply> = {}): AttachReply => ({ questions, parts: [], statements: [], extras: [], ...more });
const KEYMAP: Record<string, string> = { U1: "c-var", U2: "c-sd", U3: "c-iqr", U4: "c-mean", U5: "c-median", D1: `${VL}|2`, D2: `${VL}|3`, D3: `${VL}|4`, D4: `${VL}|5` };
const SLIDES: KnowledgePage[] = [
  page(VL, 2, ["Was misst die Varianz?", "Die Varianz ist die mittlere quadrierte Abweichung der Messwerte von ihrem Mittelwert."]),
  page(VL, 3, ["Lernfragen", "Was misst die Varianz?"]),
  page(VL, 4, ["Wiederholung", "Was misst die Varianz?", "Was misst der Median?", "Beide Fragen beantworten die Folien zu Lage und Streuung der Verteilung ausführlich."]),
  page(VL, 5, ["Median", "Der Median teilt die geordneten Werte in zwei gleich große Hälften."]),
];
const check1 = (pages: KnowledgePage[], r: AttachReply, kind: "kontrollfragen" | "seminar" = "kontrollfragen") =>
  verifyAttach(r, { gen: 1, kind, uploads: [{ uploadId: "up-vl3", sourceIds: [VL] }], attachPages: pages.map((p) => ({ ...p, sourceId: ATTACH_SOURCE })), slidePages: SLIDES, keyMap: KEYMAP });
const practiceOf = (m: AttachMapping) => m.questions.map((q) => [q.text.slice(0, 24), q.practice]);

/* ── the module the plan reads ────────────────────────────────────────────────────────── */

const C = (id: string, name: string): FocusConcept => ({ id, lectureId: "lec-vl3", mergedIntoId: null, kern: false, name, cardKind: "Definition" });
const CONCEPTS = [C("c-var", "Varianz"), C("c-sd", "Standardabweichung"), C("c-iqr", "Interquartilsabstand"), C("c-mean", "Arithmetisches Mittel"), C("c-median", "Median"), C("c-range", "Spannweite")];
const att = (m: AttachMapping, more: Partial<FocusAttachment> = {}): FocusAttachment => ({ id: "kf1", kind: "kontrollfragen", uploadId: "up-vl3", focusOn: true, mapping: m, ...more });
const inputsOf = (attachments: FocusAttachment[]): FocusInputs => ({
  attachments, lecturesOf: new Map([["up-vl3", ["lec-vl3"]]]), concepts: new Map(CONCEPTS.map((c) => [c.id, c])), onSlide: new Map(), dependsOn: new Map(),
});
const plan = (attachments: FocusAttachment[]) => { const p = focusPlan(inputsOf(attachments)); return { fg: sorted(p.fg), bg: sorted(p.bg), guardOff: sorted(p.guardOff) }; };

async function main() {
  // §11 remarks
  console.log("§11 C5: a remark's direction — a negation never raises");
  {
    const w = (s: string) => remarkWeight(normalizeDe(s));
    const lowering = ["Das kommt in der Klausur nicht dran.", "Das ist nicht unbedingt klausurrelevant.", "Die Herleitung ist nicht direkt prüfungsrelevant.",
      "Weniger wichtig sind die historischen Details.", "Keine wichtige Rolle spielt die Herleitung.", "Die Herleitung wird in der Klausur nicht abgefragt.",
      "Die Herleitung ist für die Klausur nicht relevant.", "Die Herleitung gehört nicht zum Prüfungsstoff.", "Die Quantile sind nicht klausurrelevant."];
    check("split, hedged and post-verb negations lower", lowering.every((s) => w(s) === "minus"), lowering.map(w));
    const neutral = ["Die Formel müssen Sie nicht auswendig können, aber anwenden können.", "Die Varianz ist klausurrelevant, die Herleitung nicht.",
      "Die Herleitung müssen Sie nicht kennen, die Interpretation ist klausurrelevant.",
      "Das ist nicht so wichtig.", "Das ist unwichtig.", "Bitte lesen Sie Kapitel 4."];
    check("a mixed or negated remark never raises: dropped", neutral.every((s) => w(s) === null), neutral.map(w));
    const raising = ["Die Skalenniveaus sind klausurrelevant.", "Das ist besonders wichtig.", "Die Varianz kommt sicher in der Klausur dran.", "Merken Sie sich die Formel der Varianz."];
    check("plain raising remarks raise", raising.every((s) => w(s) === "plus"), raising.map(w));
    const sheet = [page(ATTACH_SOURCE, 1, ["Kontrollfragen", "1. Was misst die Varianz?", "Die Herleitung der Formel kommt in der Klausur nicht dran."])];
    const m = check1(sheet, reply([R({ no: "1", text: "Was misst die Varianz?", units: ["U1"] })],
      { statements: [{ page: 1, quote: "Die Herleitung der Formel kommt in der Klausur nicht dran.", slides: [], units: ["U2"] }] })).mapping;
    check("end to end: „kommt in der Klausur nicht dran“ is minus, its concept background, never foreground",
      eq(m.statements.map((s) => s.weight), ["minus"]) && eq(plan([att(m)]).fg, ["c-var"]) && plan([att(m)]).bg.includes("c-sd"), { m: m.statements, plan: plan([att(m)]) });
  }

  // §12 practice in a marker's place
  console.log("§12 C6, C12, C13: practice only by a cue in a marker's place");
  {
    const Q1 = "Was misst die Varianz?", Q2 = "Berechnen Sie die Varianz der Werte 2, 4 und 6.", Q3 = "Wie hängen Varianz und Standardabweichung zusammen?";
    const trailing = [page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q1}`, `2. ${Q2} (freiwillig)`, `3. ${Q3}`])];
    const t = check1(trailing, reply([R({ no: "1", text: Q1 }), R({ no: "2", text: Q2, marker: "freiwillig" }), R({ no: "3", text: Q3 })]));
    check("a trailing „(freiwillig)“ the reply left out of QUESTION marks ITS question, never the next; its MARKER is quiet",
      eq(practiceOf(t.mapping).map((x) => x[1]), [false, true, false]) && !t.warnings.some((x) => x.includes("MARKER")), { p: practiceOf(t.mapping), w: t.warnings });
    const unmarked = check1(trailing, reply([R({ no: "1", text: Q1 }), R({ no: "2", text: Q2 }), R({ no: "3", text: Q3 })]));
    check("…by code alone too (no MARKER): the rest of its printed line is its own", eq(practiceOf(unmarked.mapping).map((x) => x[1]), [false, true, false]));
    const below = [page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q1}`, `2. ${Q2}`, "(Zusatzaufgabe, nur zur Übung)", `3. ${Q3}`])];
    const b = check1(below, reply([R({ no: "1", text: Q1 }), R({ no: "2", text: Q2, marker: "Zusatzaufgabe, nur zur Übung" }), R({ no: "3", text: Q3 })]));
    check("a MARKER on its own line below its question marks that question, not the next", eq(practiceOf(b.mapping).map((x) => x[1]), [false, true, false]), practiceOf(b.mapping));
    const Q_SD = "Was versteht man unter der Standardabweichung?";
    const header = [page(ATTACH_SOURCE, 1, ["Kontrollfragen zur Sitzung 4", "Die Bearbeitung ist freiwillig.", `1. ${Q_SD}`, `2. ${Q1}`])];
    const h = check1(header, reply([R({ no: "1", text: Q_SD, marker: "freiwillig" }), R({ no: "2", text: Q1 })]));
    check("a sheet's sentence („Die Bearbeitung ist freiwillig.“) marks no question, not even the first", h.mapping.questions.every((q) => !q.practice), practiceOf(h.mapping));
    const Q_FREE = "Wann ist eine Stichprobe freiwillig gezogen?", Q_ONLY = "Ist die Varianz nur Übung oder auch Interpretation?";
    const content = check1([page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q_FREE}`, `2. ${Q_ONLY}`])], reply([R({ no: "1", text: Q_FREE }), R({ no: "2", text: Q_ONLY })]));
    check("a cue its content uses never marks („freiwillig gezogen“, „nur Übung oder“)", content.mapping.questions.length === 2 && content.mapping.questions.every((q) => !q.practice));
    const Q_CALC = "Berechnen Sie den Modus der Noten 1, 2, 2, 3.";
    const heading = check1([page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q1}`, "Freiwillige Zusatzaufgaben:", `2. ${Q_CALC}`])], reply([R({ no: "1", text: Q1 }), R({ no: "2", text: Q_CALC })]));
    check("L6: an inflected heading right before a question marks it („Freiwillige Zusatzaufgaben:“)", eq(practiceOf(heading.mapping).map((x) => x[1]), [false, true]));
    const label = check1([page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q1}`, `Zusatzaufgabe 2: ${Q_CALC}`])], reply([R({ no: "1", text: Q1 }), R({ no: "2", text: `Zusatzaufgabe 2: ${Q_CALC}` })]));
    check("a numbered label the reply copied into QUESTION („Zusatzaufgabe 2: …“) marks it", eq(practiceOf(label.mapping).map((x) => x[1]), [false, true]), practiceOf(label.mapping));

    // the goal reader, every upload: the same helper
    const G = (question: string, answer = "-", answerPage: number | null = null) => ({ page: 7, question, answer, answerPage });
    const goals = (lines: string[], qs: ReturnType<typeof G>[]) => verifyGoals({ objectives: [], questions: qs }, [page("src-deck", 7, ["Lernfragen", ...lines])]);
    const kept = (r: ReturnType<typeof goals>) => r.goals.map((g) => g.text);
    const g1 = goals([`1. ${Q_FREE}`, `2. ${Q_ONLY}`], [G(Q_FREE), G(Q_ONLY)]);
    check("goals: a check question using „freiwillig“ or „nur Übung“ as its matter is kept", eq(kept(g1), [Q_FREE, Q_ONLY]) && !g1.warnings.some((x) => x.includes("practice")), g1);
    const g2 = goals([`1. ${Q2} (freiwillig)`, `2. ${Q3}`], [G(Q2), G(Q3)]);
    check("goals: a trailing „(freiwillig)“ the goal reader left out drops ITS question, never the next", eq(kept(g2), [Q3]), g2);
    const g3 = goals([`1. ${Q_CALC} (nur zur Übung)`, `2. ${Q1}`], [G(`${Q_CALC} (nur zur Übung)`), G(Q1)]);
    check("goals: „(nur zur Übung)“ in the copied question still drops it", eq(kept(g3), [Q1]), g3);
    const Q_ROOT = "Welches Streuungsmaß ist die Wurzel aus der Varianz?";
    const g4 = goals([`1. ${Q_ROOT}`, "Antwort: Die Standardabweichung; ihre Herleitung ist freiwillig.", `2. ${Q1}`],
      [G(Q_ROOT, "Die Standardabweichung; ihre Herleitung ist freiwillig.", 7), G(Q1)]);
    check("goals: a printed answer holding „freiwillig“ before the next question leaves that question", eq(kept(g4), [Q_ROOT, Q1]) && g4.goals[0].answer !== null, g4);
    const g5 = goals(["Hinweis: Das Tutorium ist freiwillig.", `1. ${Q1}`], [G(Q1)]);
    const g6 = goals(["Die Bearbeitung ist freiwillig.", `1. ${Q_SD}`, `2. ${Q1}`], [G(Q_SD), G(Q1)]);
    check("goals: a remark line or a sheet's sentence before a question drops nothing", eq(kept(g5), [Q1]) && eq(kept(g6), [Q_SD, Q1]), { g5, g6 });
  }

  // §13 parts by place
  console.log("§13 C7: parts under the question printed before them");
  {
    const STEM = "Erläutern Sie, wie die folgenden Kennwerte berechnet werden:", MEAN = "Was misst das arithmetische Mittel einer Verteilung?";
    const bullets = [page(ATTACH_SOURCE, 1, ["Kontrollfragen", `▪ ${STEM}`, "a) Varianz", "b) Standardabweichung", "c) Interquartilsabstand", `▪ ${MEAN}`])];
    const parts = [{ of: "", label: "Varianz", slides: [], units: ["U1"] }, { of: "", label: "Standardabweichung", slides: [], units: ["U2"] }, { of: "", label: "Interquartilsabstand", slides: [], units: ["U3"] }];
    const u = check1(bullets, reply([R({ text: STEM }), R({ text: MEAN, units: ["U4"] })], { parts }));
    check("an unnumbered stem („-“) keeps its parts; the plan puts what they ask in front",
      eq(u.mapping.questions[0].parts.map((p) => p.label), ["Varianz", "Standardabweichung", "Interquartilsabstand"]) && eq(plan([att(u.mapping)]).fg, ["c-iqr", "c-mean", "c-sd", "c-var"]),
      { parts: u.mapping.questions.map((q) => q.parts), w: u.warnings });
    const CALC = "Berechnen Sie die Varianz der Werte 2, 4 und 6.", EXPLAIN = "Erklären Sie die folgenden Maße der Streuung:";
    const restart = [page(ATTACH_SOURCE, 1, ["Übungsaufgaben (freiwillig)", `1. ${CALC}`, "Wiederholungsfragen", `1. ${EXPLAIN}`, "a) Varianz", "b) Standardabweichung"])];
    const r = check1(restart, reply([R({ no: "1", text: CALC, units: ["U5"] }), R({ no: "1", text: EXPLAIN })],
      { parts: [{ of: "1", label: "Varianz", slides: [], units: ["U1"] }, { of: "1", label: "Standardabweichung", slides: [], units: ["U2"] }] }));
    check("a restarted „1.“ takes its own parts (never the practice „1.“ before it): its concepts in front",
      r.mapping.questions[0].practice && r.mapping.questions[0].parts.length === 0 && eq(r.mapping.questions[1].parts.map((p) => p.label), ["Varianz", "Standardabweichung"]) &&
      eq(plan([att(r.mapping)]).fg, ["c-sd", "c-var"]), { q: r.mapping.questions, w: r.warnings });
  }

  // §14 the repeating slide
  console.log("§14 L5: only a slide that repeats the question is dropped");
  {
    const Q1 = "Was misst die Varianz?", Q2 = "Was misst der Median?";
    const sheet = [page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q1}`, `2. ${Q2}`])];
    const m = check1(sheet, reply([R({ no: "1", text: Q1, slides: ["D1", "D2", "D3"] }), R({ no: "2", text: Q2, slides: ["D4"] })]));
    check("the slide titled with the question that holds its material stays; a „Lernfragen“ slide and one holding two of its questions go",
      eq(m.mapping.questions[0].slides, [{ sourceId: VL, page: 2 }]) && eq(m.mapping.questions[1].slides, [{ sourceId: VL, page: 5 }])
      && m.warnings.filter((x) => x.includes("repeats the question")).length === 2, m);
  }

  // §15 two passes
  console.log("§15 B1: two passes, one mapping");
  {
    const Q = (key: string, text: string, units: string[], more: Partial<AttachQuestion> = {}): AttachQuestion =>
      ({ key, no: null, text, page: 1, practice: false, solutionPage: null, slides: [], units, parts: [], ...more });
    const Q1 = "Was misst die Varianz?", Q2 = "Was misst der Median?", Q3 = "Wie berechnet man die Standardabweichung?";
    const pages = [page(ATTACH_SOURCE, 1, ["Kontrollfragen", `1. ${Q1}`, `2. ${Q3}`, `3. ${Q2}`])];
    const base = (questions: AttachQuestion[], more: Partial<AttachMapping> = {}): AttachMapping => ({ gen: 2, uploads: ["up-vl3"], questions, statements: [], extras: [], dropped: 0, ...more });
    const A = base([Q("K1", Q1, ["c-var"], { parts: [{ label: "Formel", slides: [], units: ["c-var"] }] }), Q("K2", Q2, ["c-median"])],
      { statements: [{ key: "S1", quote: "Die Varianz ist klausurrelevant.", page: 1, weight: "plus", slides: [], units: ["c-var"] }], dropped: 2 });
    const B = base([Q("K1", Q1, ["c-mean"], { slides: [{ sourceId: VL, page: 2 }], practice: true, parts: [{ label: "Formel", slides: [], units: ["c-sd"] }, { label: "Beispiel", slides: [], units: [] }] }),
      Q("K2", Q3, ["c-sd"])], { uploads: ["up-vl3", "up-vl4"], extras: [{ topic: "Varianz in R", page: 1 }], dropped: 1 });
    const U = unionMappings(A, B, pages);
    check("the union: questions on their text (slides ∪, units ∪, parts on their label, a mapping's practice from before `marker` OR'd), reading order, keys anew",
      eq(U.questions.map((q) => [q.key, q.text, q.units, q.practice]), [["K1", Q1, ["c-var", "c-mean"], true], ["K2", Q3, ["c-sd"], false], ["K3", Q2, ["c-median"], false]]) &&
      eq(U.questions[0].slides, [{ sourceId: VL, page: 2 }]) && eq(U.questions[0].parts.map((p) => [p.label, p.units]), [["Formel", ["c-var", "c-sd"]], ["Beispiel", []]]), U.questions);
    check("…remarks and extras joined, uploads ∪, dropped the larger pass's", U.statements.length === 1 && eq(U.extras, B.extras) && eq(U.uploads, ["up-vl3", "up-vl4"]) && U.dropped === 2 && U.gen === 2);
    check("idempotent: joining either pass again changes nothing", eq(unionMappings(U, A, pages), U) && eq(unionMappings(U, B, pages), U));
    const onlyA = base([Q("K1", Q1, ["c-var"]), Q("K2", Q2, ["c-median"])]);
    const both = unionMappings(onlyA, base([Q("K1", Q3, ["c-sd"])]), pages);
    check("what pass A missed and pass B found comes to the foreground (Standardabweichung), behind without it",
      plan([att(onlyA)]).bg.includes("c-sd") && plan([att(both)]).fg.includes("c-sd") && !plan([att(both)]).bg.includes("c-sd"), { a: plan([att(onlyA)]), u: plan([att(both)]) });
    check("mappingComplete: a mapping of one call (no passes) and both passes settled are complete, one pass not; mappingOf keeps them",
      mappingComplete(onlyA) && !mappingComplete({ ...onlyA, passes: [1] }) && mappingComplete({ ...onlyA, passes: [...ATTACH_PASSES] }) &&
      eq(mappingOf(JSON.stringify({ ...onlyA, passes: [2, 7] }))?.passes, [2]) && !("passes" in (mappingOf(JSON.stringify(onlyA)) ?? {})));
    const whole = plan([att(onlyA)]), part = plan([att(onlyA, { partial: true })]);
    check("a partial mapping (a pass still maps): its foreground acts, its background not yet; not partial: as before",
      eq(part.fg, whole.fg) && part.bg.length === 0 && whole.bg.length > 0 && eq(plan([att(onlyA, { partial: false })]), whole), { whole, part });
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach (tests/test-concept-attach-5.ts: the mapping's post-review rules): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
