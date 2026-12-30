// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture, part 7 — the third check's mapping rule (lead T1) and its
// repair, pure: no database, no model; statistics only (root rule 12).
/*
 * npm run test:conceptattach — the second review's rules: tests/test-concept-attach-6.ts. This file:
 *   §23 T1 (`src/lib/concepts/concept-practice-cues.ts › practiceMark`, shared by `concept-goals.ts › verifyGoals` and
 *       `concept-attach.ts › verifyAttach`): a closed bracket of cues marks only when it owns the rest of the line — an
 *       end mark, a points bracket, the next question's number after it at most, a points bracket or cues before it.
 *   §24 an optional add-on printed after the question („(4 Punkte) Zusatz (freiwillig, 1 Punkt): …“), a cue-only one, or
 *       a printed answer and the next bonus question on its line never mark the main question, quoted or not.
 *   §25 the claim's case E: main question and add-on both in the reply — the main one never practice while the add-on
 *       stays exam; an add-on quoted with its own bracket label is marked by it.
 *   The third check's repair (owner-safe: each practice-cue change only moves practice → exam):
 *   §26 G1 (`concept-practice-cues.ts › practiceMark`): a printed answer holding a content noun („Online-Umfrage
 *       (freiwillig)“, „Rückfrage: freiwillig“) is no cue line — a label word („Bonusaufgabe“, „Zusatzfrage“) still is.
 *   §27 G5 (`› practiceMark`): a bare cue right below a line ending in „?“ („Freiwillig“, „→ freiwillig 2. …“) is that
 *       question's printed answer, never the next question's label; one with a colon or bracket still marks.
 *   §28 G6 (`› practiceMark`): a question whose own text starts with an inflected cue word and a hyphen or dash
 *       („Freiwilligen-Stichproben …“, „Freiwillige – oder …“) is content; a leading label („Zusatzaufgabe – …“) still marks.
 *   §29 G7 (`› practiceMark`): a page without line ends (a range wrapped over a line, a signed table value) counts no
 *       lead-in cue — the previous question's marker or answer never marks the next; its own text still does.
 *   §30 R2 (`› practiceMark`): the question's own-line prefix is no label when a negation stands beside its cues
 *       („Nicht freiwillig:“, „Keine Zusatzaufgabe:“) or it starts as an answer („A:“, „Lsg.:“, „Musterlösung:“).
 *   §31 R1 (`concept-attach-union.ts › unionMappings`): two overlapping quotes are one printed question only where the
 *       shorter stands once on its page and overlaps no other entry — a quote that also begins another printed question
 *       („Was misst die Varianz“ in „Was misst die Varianz einer Stichprobe?“) stays its own; at one place the longer first,
 *       so A∪B = B∪A, and such a quote never cuts the other's line (`concept-attach.ts › practiceOver`).
 */
// SECTIONS (grep "^  // §"):
//   §23 a bracket that owns its line · §24 an add-on after the question · §25 main and add-on both quoted
//   §26 an answer line with a content noun · §27 a bare cue as the previous answer
//   §28 a content question starting with a cue word · §29 a page without lines
//   §30 a negated label, an abbreviated answer · §31 a quote that begins another question

import { ATTACH_SOURCE, verifyAttach, type AttachMapping, type AttachReply } from "../src/lib/concepts/concept-attach";
import { unionMappings } from "../src/lib/concepts/concept-attach-union";
import { focusPlan, type FocusConcept } from "../src/lib/concepts/concept-focus-plan";
import { verifyGoals } from "../src/lib/concepts/concept-goals";
import type { KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { normalizeDe } from "../src/lib/concepts/concept-normalize";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const page = (sourceId: string, n: number, lines: string[]): KnowledgePage => {
  const text = lines.join("\n");
  return { sourceId, page: n, title: lines[0] ?? "", text, tableText: "", words: text.split(/\s+/).filter(Boolean).length, figureHeavy: false, textless: false };
};
type ReplyQ = AttachReply["questions"][number];
const R = (text: string): ReplyQ => ({ no: null, page: 1, text, marker: "-", solutionPage: null, slides: [], units: [] });
const attach = (lines: string[], questions: string[]): (boolean | null)[] => {
  const reply: AttachReply = { questions: questions.map(R), parts: [], statements: [], extras: [] };
  const m: AttachMapping = verifyAttach(reply, { gen: 1, kind: "kontrollfragen", uploads: [{ uploadId: "up-vl4", sourceIds: ["src-vl4"] }],
    attachPages: [page(ATTACH_SOURCE, 1, lines)], slidePages: [], keyMap: {} }).mapping;
  return questions.map((q) => m.questions.find((x) => x.text === q)?.practice ?? null);
};
type GoalQ = { question: string; answer?: string };
/** Which questions the goal reader keeps (true) — a dropped one is practice or lost. */
const goals = (lines: string[], qs: GoalQ[]): boolean[] => {
  const r = verifyGoals({ objectives: [], questions: qs.map((q) => ({ page: 7, question: q.question, answer: q.answer ?? "-", answerPage: q.answer ? 7 : null })) },
    [page("src-deck", 7, lines)]);
  return qs.map((q) => r.goals.some((g) => g.text === q.question));
};
/** Both readers over one page: `kept` from the goal reader, `practice` from the attach check. */
const both = (lines: string[], qs: GoalQ[]) => ({ kept: goals(lines, qs), practice: attach(lines, qs.map((q) => q.question)) });

const Q_CALC = "Berechnen Sie die Varianz der Werte 1, 2 und 6.";
const Q_MEAN = "Berechnen Sie den Mittelwert und die Varianz der Werte 2, 4 und 6.";
const Q_VAR = "Was misst die Varianz einer Verteilung?";
const Q_SD = "Wie hängen Varianz und Standardabweichung zusammen?";
const Q_IQR = "Was misst der Interquartilsabstand?";
const ADDON = "Nennen Sie ein Beispiel für eine große Varianz.";

async function main() {
  // §23 a bracket that owns its line
  console.log("§23 T1: a bracket of cues marks only when it owns the rest of the question's line");
  {
    const tails = [" (freiwillig)", " (freiwillig, 2 Punkte)", " [nur zur Übung]", " (2 Punkte) (freiwillig)", " (freiwillig) (2 Punkte)", " Zusatzaufgabe (freiwillig, 2 Punkte)"];
    const left = tails.map((tail) => both(["Lernfragen", `1. ${Q_CALC}${tail}`, `2. ${Q_IQR}`], [{ question: Q_CALC }, { question: Q_IQR }]));
    check("left out of the reply, it marks its own question, never the next: „(freiwillig)“, „(freiwillig, 2 Punkte)“, „[nur zur Übung]“, „(2 Punkte) (freiwillig)“, „(freiwillig) (2 Punkte)“, „Zusatzaufgabe (freiwillig, 2 Punkte)“",
      left.every((r) => eq(r.kept, [false, true]) && eq(r.practice, [true, false])), left);
    const quoted = [`${Q_CALC} (freiwillig)`, `${Q_CALC} (freiwillig, 2 Punkte)`, `${Q_CALC} (2 Punkte) (freiwillig)`, `(freiwillig) ${Q_CALC}`]
      .map((q) => both(["Lernfragen", `1. ${q}`, `2. ${Q_IQR}`], [{ question: q }, { question: Q_IQR }]));
    check("copied into the question, at its end or as its leading label („(freiwillig) Berechnen …“), it still marks it",
      quoted.every((r) => eq(r.kept, [false, true]) && eq(r.practice, [true, false])), quoted);
    const lines = ["Kontrollfragen", `1. ${Q_CALC} (freiwillig) 2. ${Q_IQR}`, `3. ${Q_VAR}`];
    const next = both(lines, [{ question: Q_CALC }, { question: Q_IQR }, { question: Q_VAR }]);
    check("…and before the next question's number on the same line („(freiwillig) 2.“): its own question, never the next",
      eq(next.kept, [false, true, true]) && eq(next.practice, [true, false, false]), next);
  }

  // §24 an add-on after the question
  console.log("§24 T1: an optional add-on, an answer or a bonus question after it never marks the main question");
  {
    const sheets: [string, string[], GoalQ[]][] = [
      ["(4 Punkte) Zusatz (freiwillig, 1 Punkt): …", ["Kontrollfragen zur Sitzung 4", `1. ${Q_MEAN} (4 Punkte) Zusatz (freiwillig, 1 Punkt): Interpretieren Sie die Varianz.`, `2. ${Q_IQR} (2 Punkte)`], [{ question: Q_MEAN }, { question: Q_IQR }]],
      ["(2 Punkte) Zusatz (1 Punkt, freiwillig): …", ["Kontrollfragen zur Sitzung 4", `1. ${Q_VAR} (2 Punkte) Zusatz (1 Punkt, freiwillig): Nennen Sie ein Beispiel.`, `2. ${Q_IQR} (2 Punkte)`], [{ question: Q_VAR }, { question: Q_IQR }]],
      ["(4 Punkte) Zusatz (freiwillig): …", ["Kontrollfragen zur Sitzung 4", `1. ${Q_MEAN} (4 Punkte) Zusatz (freiwillig): Interpretieren Sie die Varianz.`, `2. ${Q_IQR} (2 Punkte)`], [{ question: Q_MEAN }, { question: Q_IQR }]],
      ["Antwort: … 2. Bonus (freiwillig, 2 P.): …", ["Lernfragen", `1. ${Q_SD} Antwort: SD = Wurzel der Varianz. 2. Bonus (freiwillig, 2 P.): Herleitung`, `3. ${Q_IQR}`], [{ question: Q_SD }, { question: Q_IQR }]],
      ["the same, the answer in the reply", ["Lernfragen", `1. ${Q_SD} Antwort: SD = Wurzel der Varianz. 2. Bonus (freiwillig, 2 P.): Herleitung`, `3. ${Q_IQR}`], [{ question: Q_SD, answer: "SD = Wurzel der Varianz." }, { question: Q_IQR }]],
    ];
    const out = sheets.map(([name, lines, qs]) => ({ name, ...both(lines, qs) }));
    check("left out of the reply: the goal reader keeps the main Prüffrage, the attach check reads it as exam („(4 Punkte) Zusatz (freiwillig, 1 Punkt): …“, points first, cue-only „Zusatz (freiwillig): …“, „Antwort: … 2. Bonus (freiwillig, 2 P.): …“ with and without the answer)",
      out.every((r) => eq(r.kept, [true, true]) && eq(r.practice, [false, false])), out);
    const own = [`${Q_VAR} (2 Punkte) Zusatz (freiwillig, 1 Punkt): Nennen Sie ein Beispiel.`, `${Q_CALC} (freiwillig) Hinweis: Nutzen Sie die Formel der Stichprobenvarianz.`]
      .map((q) => both(["Kontrollfragen", `1. ${q}`, `2. ${Q_IQR}`], [{ question: q }, { question: Q_IQR }]));
    check("copied into the question with more words after it (the whole line with its add-on, a hint): kept, exam",
      own.every((r) => eq(r.kept, [true, true]) && eq(r.practice, [false, false])), own);
  }

  // §25 main and add-on both quoted
  console.log("§25 T1: main question and add-on both in the reply");
  {
    const line = `1. ${Q_VAR} (2 Punkte) Zusatz (freiwillig, 1 Punkt): ${ADDON}`;
    const e = both(["Kontrollfragen zur Sitzung 4", line, `2. ${Q_IQR} (2 Punkte)`], [{ question: Q_VAR }, { question: ADDON }, { question: Q_IQR }]);
    check("case E: the main question stays exam and kept, so the add-on never ends up exam beside a practice main question (the add-on, its label in the main question's line, stays exam too)",
      eq(e.kept, [true, true, true]) && eq(e.practice, [false, false, false]) && !(e.practice[0] && !e.practice[1]), e);
    const labelled = `(freiwillig, 1 Punkt): ${ADDON}`;
    const l = both(["Kontrollfragen zur Sitzung 4", `1. ${Q_VAR} (2 Punkte) ${labelled}`, `2. ${Q_IQR} (2 Punkte)`], [{ question: Q_VAR }, { question: labelled }, { question: Q_IQR }]);
    check("an add-on quoted with its own bracket label („(freiwillig, 1 Punkt): …“) is practice by it; the main question stays exam",
      eq(l.kept, [true, false, true]) && eq(l.practice, [false, true, false]), l);
  }

  // §26 an answer line with a content noun
  console.log("§26 repair G1: a printed answer holding „…umfrage“ or „Rückfrage“ is no label line");
  {
    const Q_HOW = "Wie wurden die Daten im Fallbeispiel erhoben?", Q_BIAS = "Welche Verzerrung ist dadurch zu erwarten?";
    const answers = ["Online-Umfrage (freiwillig)", "Online-Umfrage, freiwillig", "Mitarbeiterumfrage – freiwillig", "Rückfrage: freiwillig", "Nachfrage (freiwillig)"];
    const below = answers.map((x) => both(["Kontrollfragen mit Lösungen", `1. ${Q_HOW}`, x, `2. ${Q_BIAS}`], [{ question: Q_HOW }, { question: Q_BIAS }]));
    const lettered = both(["Kontrollfragen mit Lösungen", `a) ${Q_HOW}`, "Mitarbeiterumfrage – freiwillig", `b) ${Q_BIAS}`], [{ question: Q_HOW }, { question: Q_BIAS }]);
    const missed = both(["Kontrollfragen mit Lösungen", `1. ${Q_HOW}`, "Online-Umfrage (freiwillig)", `2. ${Q_BIAS}`], [{ question: Q_BIAS }]);
    check("Q1's printed answer („Online-Umfrage (freiwillig)“, „Mitarbeiterumfrage – freiwillig“, „Rückfrage: freiwillig“ …) left out of the reply, or Q1 missed: Q2 kept and exam",
      [...below, lettered].every((r) => eq(r.kept, [true, true]) && eq(r.practice, [false, false])) && eq(missed.kept, [true]) && eq(missed.practice, [false]), { below, lettered, missed });
    const labels = ["Bonusaufgabe (freiwillig)", "Zusatzfrage (freiwillig)", "Bonus-Frage (freiwillig)", "Hausaufgabe (freiwillig)", "Kontrollfragen (freiwillig)"]
      .map((x) => both(["Kontrollfragen", `1. ${Q_VAR}`, x, `2. ${Q_IQR}`, `3. ${Q_SD}`], [{ question: Q_VAR }, { question: Q_IQR }, { question: Q_SD }]));
    check("a label word still marks the question below it: „Bonusaufgabe“, „Zusatzfrage“, „Bonus-Frage“, „Hausaufgabe“, „Kontrollfragen“ (freiwillig)",
      labels.every((r) => eq(r.kept, [true, false, true]) && eq(r.practice, [false, true, false])), labels);
  }

  // §27 a bare cue as the previous question's answer
  console.log("§27 repair G5: a bare cue right below a „?“ line is that question's answer, never the next one's label");
  {
    const Q_DUTY = "Ist die Teilnahme an der Lehrevaluation verpflichtend?", Q_BIAS = "Welche Verzerrung ist bei dieser Stichprobe zu erwarten?";
    const sheet = (...mid: string[]) => ["Kontrollfragen mit Lösungen", `1. ${Q_DUTY}`, ...mid];
    const cases = [
      ...["Freiwillig", "freiwillig", "→ freiwillig"].map((x) => both(sheet(x, `2. ${Q_BIAS}`), [{ question: Q_DUTY }, { question: Q_BIAS }])),
      both(sheet(`→ freiwillig 2. ${Q_BIAS}`), [{ question: Q_DUTY }, { question: Q_BIAS }]),
      both(sheet("Freiwillig", `2. ${Q_BIAS}`), [{ question: Q_DUTY, answer: "Die Teilnahme ist freiwillig" }, { question: Q_BIAS }]),
    ];
    const missed = both(sheet("Freiwillig", `2. ${Q_BIAS}`), [{ question: Q_BIAS }]);
    check("Q1's printed answer „Freiwillig“ (below it, „→ freiwillig“, run onto Q2's line) left out of the reply, paraphrased, or Q1 missed: Q2 kept and exam",
      cases.every((r) => eq(r.kept, [true, true]) && eq(r.practice, [false, false])) && eq(missed.kept, [true]) && eq(missed.practice, [false]), { cases, missed });
    const labels = [["Freiwillig:"], ["(freiwillig)"], ["Nur zur Übung:"], [`Freiwillig: 2. ${Q_BIAS}`]]
      .map((x) => both(sheet(...x, ...(x[0].includes(Q_BIAS) ? [] : [`2. ${Q_BIAS}`])), [{ question: Q_DUTY }, { question: Q_BIAS }]));
    const afterTask = both(["Kontrollfragen", `1. ${Q_CALC}`, "Zusatzaufgabe", `2. ${Q_BIAS}`], [{ question: Q_CALC }, { question: Q_BIAS }]);
    check("a label with a colon or bracket below a „?“ line, and a bare „Zusatzaufgabe“ below a task that ends in „.“, still mark the next question",
      [...labels, afterTask].every((r) => eq(r.kept, [true, false]) && eq(r.practice, [false, true])), { labels, afterTask });
  }

  // §28 a content question that starts with a cue word
  console.log("§28 repair G6: a question starting „Freiwilligen-…“ or „Freiwillige – oder …“ is content, never a label");
  {
    const content = ["Freiwilligen-Stichproben sind oft verzerrt. Warum?", "Freiwillige – oder Zufallsstichprobe: Welche ist repräsentativer?",
      "Freiwilligen- oder Zufallsstichprobe: Welche ist repräsentativer?", "Freiwilligen- und Quotenstichproben: Worin unterscheiden sie sich?",
      "Übungsaufgaben-Datensatz: Berechnen Sie den Mittelwert der Werte 2, 4 und 6."].map((q) => both(["Kontrollfragen", `1. ${q}`, `2. ${Q_IQR}`], [{ question: q }, { question: Q_IQR }]));
    check("quoted as the reader copies it: kept and exam („Freiwilligen-Stichproben …“, „Freiwillige – oder …“, „Freiwilligen- oder …“, „Übungsaufgaben-Datensatz: …“)",
      content.every((r) => eq(r.kept, [true, true]) && eq(r.practice, [false, false])), content);
    const labels = [`Zusatzaufgabe – ${Q_CALC}`, `Freiwillig - ${Q_CALC}`, `Zusatzaufgabe 3 – ${Q_CALC}`, `Zusatzaufgabe 3: ${Q_CALC}`, `Nur zur Übung: ${Q_CALC}`]
      .map((q) => both(["Kontrollfragen", `1. ${q}`, `2. ${Q_IQR}`], [{ question: q }, { question: Q_IQR }]));
    check("a leading label copied into the question still marks it („Zusatzaufgabe – …“, „Freiwillig - …“, „Zusatzaufgabe 3 – …“, „Zusatzaufgabe 3: …“, „Nur zur Übung: …“)",
      labels.every((r) => eq(r.kept, [false, true]) && eq(r.practice, [true, false])), labels);
  }

  // §29 a page without lines
  console.log("§29 repair G7: on a page without line ends no lead-in cue counts — never the previous question's marker or answer");
  {
    const Q_DUTY = "Ist die Teilnahme verpflichtend?", Q_BIAS = "Welche Verzerrung entsteht dadurch?", Q_MEDIAN = "Bestimmen Sie den Median der Werte 1 – 5.";
    const wrapped = ["Kontrollfragen", "Antworten Sie auf einer Skala von 1 bis", "7.", `1. ${Q_VAR} (nicht klausurrelevant)`, `2. ${Q_IQR}`];
    const sheets: [string[], GoalQ[], string][] = [
      [wrapped, [{ question: Q_VAR }, { question: Q_IQR }], ""],
      [["Kontrollfragen mit Lösungen", "1. Bestimmen Sie den Median der Werte 1 –", "5.", `2. ${Q_DUTY}`, "Antwort: Nein, freiwillig", `3. ${Q_BIAS}`],
        [{ question: Q_MEDIAN }, { question: Q_DUTY }, { question: Q_BIAS }], ""],
      [["Kontrollfragen", `1. ${Q_VAR} (freiwillig)`, `2. ${Q_IQR}`], [{ question: Q_VAR }, { question: Q_IQR }], "x\n2\n-1\n4"],
    ];
    const noLines = sheets.map(([lines, qs, table]) => {
      const raw = `${lines.join("\n")}\n${table}`;
      const r = both(lines.concat(table ? table.split("\n") : []), qs);
      return { lineless: normalizeDe(raw).length !== normalizeDe(raw, { keepLines: true }).length, ...r };
    });
    check("a wrapped range („1 bis⏎7“, „1 –⏎5“) or a signed table value: Q1's trailing marker never marks Q2, a printed answer never marks Q3 — every question kept and exam",
      noLines.every((r) => r.lineless && r.kept.every(Boolean) && r.practice.every((x) => x === false)), noLines);
    const lined = both(["Kontrollfragen", "Antworten Sie auf einer Skala von 1 bis 7.", `1. ${Q_VAR} (nicht klausurrelevant)`, `2. ${Q_IQR}`], [{ question: Q_VAR }, { question: Q_IQR }]);
    const own = both(wrapped.slice(0, 3).concat(`1. Nur zur Übung: ${Q_CALC}`, `2. ${Q_IQR}`), [{ question: `Nur zur Übung: ${Q_CALC}` }, { question: Q_IQR }]);
    check("the same page with its lines marks Q1 by its tail; without lines a label in the question's own text still marks it",
      eq(lined.kept, [false, true]) && eq(lined.practice, [true, false]) && eq(own.kept, [false, true]) && eq(own.practice, [true, false]), { lined, own });
  }

  // §30 a negated label, an abbreviated answer
  console.log("§30 repair R2: a negation on the question's own line, or an answer label run onto it, never marks it");
  {
    const one = (prefix: string) => both(["Kontrollfragen", `${prefix}${Q_VAR}`], [{ question: Q_VAR }]);
    const negated = ["Nicht freiwillig: ", "Pflichtaufgabe, nicht freiwillig: ", "3. Pflicht – nicht freiwillig: ", "Klausurrelevant, nicht nur zur Übung: ",
      "Diese Aufgabe ist nicht freiwillig: ", "Keine Zusatzaufgabe: "].map(one);
    const Q_ANON = "Ist die Teilnahme an der Studie anonym oder freiwillig?";
    const runOn = ["A: Ja, freiwillig", "Lsg.: freiwillig", "Antw.: freiwillig", "Lös.: freiwillig", "Musterlösung: freiwillig", "Lösungshinweis: freiwillig"]
      .map((x) => both([`1. ${Q_ANON}`, `${x} 2. ${Q_VAR}`], [{ question: Q_ANON }, { question: Q_VAR }]));
    check("„Nicht freiwillig:“, „Pflichtaufgabe, nicht freiwillig:“, „Keine Zusatzaufgabe:“ … before it, or the previous answer („A: Ja, freiwillig“, „Lsg.:“, „Musterlösung:“ …) run onto its line: kept and exam",
      negated.every((r) => eq(r.kept, [true]) && eq(r.practice, [false])) && runOn.every((r) => eq(r.kept, [true, true]) && eq(r.practice, [false, false])), { negated, runOn });
    const labels = ["Nur zur Übung: ", "Freiwillig: ", "Nicht klausurrelevant: ", "Übung 4 – freiwillig: ", "Kein Klausurstoff: "].map(one);
    check("a label of cues still marks it, a negated cue too („Nicht klausurrelevant:“, „Kein Klausurstoff:“)",
      labels.every((r) => eq(r.kept, [false]) && eq(r.practice, [true])), labels);
  }

  // §31 a quote that also begins another printed question
  console.log("§31 repair R1: the union joins two quotes only where the shorter stands once — never one that begins another question");
  {
    const Q_SVAR = "Was misst die Varianz einer Stichprobe?", Q_MED = "Wann ist der Median robuster als der Mittelwert?";
    const sheet = [page(ATTACH_SOURCE, 1, ["Kontrollfragen zur Sitzung 3", `1. ${Q_SVAR} – Zusatzaufgabe`, `2. ${Q_VAR.replace(" einer Verteilung", "")}`, `3. ${Q_MED}`])];
    const pass = (qs: ReplyQ[]) => verifyAttach({ questions: qs, parts: [], statements: [], extras: [] }, { gen: 1, kind: "kontrollfragen",
      uploads: [{ uploadId: "up-vl3", sourceIds: ["src-vl3"] }], attachPages: sheet, slidePages: [], keyMap: { U1: "c-svar", U2: "c-var", U3: "c-median" } }).mapping;
    const C = (id: string, name: string): FocusConcept => ({ id, lectureId: "lec-vl3", mergedIntoId: null, kern: false, name, cardKind: "Definition" });
    const concepts = new Map([C("c-svar", "Stichprobenvarianz"), C("c-var", "Varianz"), C("c-median", "Median"), C("c-random", "Zufallsstichprobe"), C("c-range", "Spannweite")].map((c) => [c.id, c]));
    const plan = (m: AttachMapping) => {
      const p = focusPlan({ attachments: [{ id: "kf1", kind: "kontrollfragen", uploadId: "up-vl3", focusOn: true, mapping: m }], lecturesOf: new Map([["up-vl3", ["lec-vl3"]]]),
        concepts, onSlide: new Map(), dependsOn: new Map() });
      return { fg: [...p.fg].sort(), bg: [...p.bg].sort() };
    };
    const view = (m: AttachMapping) => m.questions.map((q) => `${q.practice ? "P" : "e"}:${q.text}:${q.units.join(",")}`);
    const svar = { ...R(Q_SVAR), marker: "Zusatzaufgabe", units: ["U1"] }, med = { ...R(Q_MED), units: ["U3"] }, bare = { ...R("Was misst die Varianz"), units: ["U2"] };
    const runs = [[[svar, med], [svar, bare, med]], [[svar, med], [bare, med]]].map(([qa, qb]) => {
      const a = pass(qa), b = pass(qb), ab = unionMappings(a, b, sheet), ba = unionMappings(b, a, sheet);
      return { ab: view(ab), ba: view(ba), planAB: plan(ab), planBA: plan(ba) };
    });
    check("Q2 quoted without its „?“ („Was misst die Varianz“, also the start of Q1) stays its own exam question: c-var in front, A∪B = B∪A (pass B with Q1 and without)",
      runs.every((r) => r.planAB.fg.includes("c-var") && eq(r.planAB, r.planBA) && eq(r.ab, r.ba) && r.ab.some((q) => q === "e:Was misst die Varianz:c-var")), runs);
    const lines = ["Kontrollfragen", `1. ${Q_CALC} Zusatzaufgabe: ${ADDON}`, `2. ${Q_IQR}`];
    const two = [page(ATTACH_SOURCE, 1, lines)];
    const inTwo = (qs: ReplyQ[]) => verifyAttach({ questions: qs, parts: [], statements: [], extras: [] }, { gen: 1, kind: "kontrollfragen",
      uploads: [{ uploadId: "up-vl3", sourceIds: ["src-vl3"] }], attachPages: two, slidePages: [], keyMap: {} }).mapping;
    const whole = `${Q_CALC} Zusatzaufgabe: ${ADDON}`;
    const u = unionMappings(inTwo([R(Q_CALC), R(`Zusatzaufgabe: ${ADDON}`), R(Q_IQR)]), inTwo([R(whole), R(Q_IQR)]), two);
    check("a quote overlapping two kept questions (the whole line over a task and its add-on) joins neither: the line keeps its three entries, the add-on still practice",
      eq(u.questions.map((q) => q.text), [whole, Q_CALC, `Zusatzaufgabe: ${ADDON}`, Q_IQR]) && u.questions[2].practice, view(u));
    const marked = [page(ATTACH_SOURCE, 1, ["Kontrollfragen zur Sitzung 4", Q_SVAR, "(Zusatzaufgabe, nur zur Übung)", "Was ist eine Zufallsstichprobe?", "Was misst die Varianz?"])];
    const inMarked = (qs: ReplyQ[]) => verifyAttach({ questions: qs, parts: [], statements: [], extras: [] }, { gen: 1, kind: "kontrollfragen",
      uploads: [{ uploadId: "up-vl3", sourceIds: ["src-vl3"] }], attachPages: marked, slidePages: [], keyMap: { U1: "c-svar", U2: "c-random", U3: "c-var" } }).mapping;
    const below = "(Zusatzaufgabe, nur zur Übung)";
    const mA = inMarked([{ ...R("Was misst die Varianz einer Stichprobe"), marker: below, units: ["U1"] }, { ...R("Was ist eine Zufallsstichprobe?"), units: ["U2"] },
      { ...R("Was misst die Varianz?"), units: ["U3"] }]);
    const mB = inMarked([{ ...R(Q_SVAR), marker: below, units: ["U1"] }, { ...R("Was misst die Varianz"), units: ["U3"] }]);
    const kept = [plan(unionMappings(mA, mB, marked)), plan(unionMappings(mB, mA, marked))];
    check("the unjoined quote placed inside Q1 never cuts Q1's line: Q1's MARKER below it still marks Q1, never the next question — both orders as pass A",
      kept.every((p) => eq(p, plan(mA))) && plan(mA).fg.includes("c-random") && plan(mA).bg.includes("c-svar") && view(mB)[0].startsWith("P:"), { kept, a: plan(mA), b: view(mB) });
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach (tests/test-concept-attach-7.ts: the third check's mapping rule): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
