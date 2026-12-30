// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture (owner 2026-10-27), the pure core: no database, no model;
// statistics only (root rule 12).
/*
 * What `src/lib/concepts/concept-attach.ts`, the focus plan `concept-focus-plan.ts`, its client half `concept-attach-view.ts`
 * and the cues of `concept-goals.ts` promise:
 *   §0 the constants and the view file: the refusal sentences restate the caps in both languages, the focus homes;
 *   §1 the check (`verifyAttach`): only verbatim questions, parts under their OF, practice by a cue in a marker's place (the
 *      lead-in's end, never past the previous question's line, at most ATTACH_LEADIN_CHARS; the rest of its line), an
 *      unverified MARKER ignored (more: tests/test-concept-attach-5.ts), unknown handles and the slide
 *      that repeats the question dropped, a solution page only ±1, twins merged, a remark's direction by code (negation
 *      wins, neutral dropped), extras verbatim and a seminar's only, the caps; `leadInOf`, the cues, `mappingOf`;
 *   §2 the focus plan (`focusPlan`): fg from units ∪ slide facts through merge chains (10 hops, a cycle none), Kern never
 *      bg, practice no fg, the guard, a seminar's bg only from minus remarks, fg beats bg across files, PRE never bg,
 *      inactive files ignored, bg never outside the target lectures;
 *   §3 the row transitions: tests/test-concept-attach-2.ts.
 */
// SECTIONS (grep "^  // §"):
//   §0 constants and the view file · §1 the check · §2 the focus plan

import {
  ATTACH_FILE_MAX_BYTES, ATTACH_MAX, ATTACH_PAGES_MAX, ATTACH_PER_UPLOAD_MAX, ATTACH_SOURCE, mappingOf,
  verifyAttach, type AttachMapping, type AttachQuestion, type AttachReply, type AttachStatement,
} from "../src/lib/concepts/concept-attach";
import { focusPlan, foregroundOf, type FocusAttachment, type FocusConcept, type FocusInputs } from "../src/lib/concepts/concept-focus-plan";
import { ATTACH_KINDS, ATTACH_TEXT, attachFocusHomes, attachText } from "../src/lib/concepts/concept-attach-view";
import { ATTACH_LEADIN_CHARS, NEG_RE, POS_RE, PRACTICE_RE, leadInOf } from "../src/lib/concepts/concept-practice-cues";
import type { KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { normalizeDe } from "../src/lib/concepts/concept-normalize";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const many = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i + 1));
const sorted = (s: Iterable<string>) => [...s].sort();

/* ── a Statistik Kontrollfragen sheet and the slides of its lecture ───────────────────── */

const A = ATTACH_SOURCE, VL = "src-vl3", VL4 = "src-vl4";
const page = (sourceId: string, n: number, title: string, lines: string[]): KnowledgePage => {
  const text = [title, ...lines].join("\n");
  return { sourceId, page: n, title, text, tableText: "", words: text.split(/\s+/).filter(Boolean).length, figureHeavy: false, textless: false };
};
const Q1 = "Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.";
const Q2 = "Ordnen Sie folgende Variablen einem Skalenniveau zu:";
const Q3 = "Berechnen Sie den Median der Noten 1, 2, 2, 3, 5.";
const QA = "Was misst die Spannweite einer Verteilung?";
const QB = "Was misst der Interquartilsabstand einer Verteilung?";
const QC = "Berechnen Sie die Varianz der Noten 1, 2, 2, 3, 5.";
const QD = "Wie groß ist die Spannweite der Noten 1, 2, 2, 3, 5?";
const PLUS = "Die Skalenniveaus sind klausurrelevant.", MINUS = "Die Berechnung von Quantilen ist nicht klausurrelevant.";
const SHEET: KnowledgePage[] = [
  page(A, 1, "Kontrollfragen Statistik I", [`1. ${Q1}`, `2. ${Q2}`, "a) Studiengang", "b) Schulnote", "c) Körpergröße", "d) Anzahl Geschwister", `3. Nur Übung: ${Q3}`]),
  page(A, 2, "Hinweise und Lösungen", ["Lösung zu 3: Der Median ist 2.", PLUS, MINUS, "Die Folien zu Messfehlern sind nicht so wichtig.",
    "Bitte lesen Sie Kapitel 4 vor der nächsten Sitzung."]),
  page(A, 3, "Zusatzfragen", [`Nur Übung: ${QA}`, QB, `${QC} (freiwillig)`]),
  page(A, 4, "Variablentypen in JASP", ["In JASP wählt man den Variablentyp über das Symbol neben dem Spaltennamen."]),
  page(A, 5, "Nur Übung", ["Die folgenden Aufgaben beziehen sich auf die Notenverteilung der Vorlesung und auf die Tabelle im Anhang dieser Datei.", QD]),
];
const SLIDES: KnowledgePage[] = [
  page(VL, 2, "Skalenniveaus", ["Es gibt fünf Skalenniveaus: Nominal-, Ordinal-, Intervall-, Verhältnis- und Absolutskala."]),
  page(VL, 3, "Nominal- und Ordinalskala", ["Der Studiengang ist nominalskaliert, die Schulnote ordinalskaliert."]),
  page(VL, 4, "Metrische Skalen", ["Die Körpergröße ist verhältnisskaliert, die Anzahl der Geschwister absolutskaliert."]),
  page(VL, 5, "Median", ["Der Median teilt die geordneten Werte in zwei gleich große Hälften."]),
  page(VL, 9, "Lernfragen", [Q1]),
  page(VL4, 2, "Diskrete Merkmale", ["Zählmerkmale wie die Anzahl der Geschwister sind diskret."]),
];
const KEYMAP: Record<string, string> = {
  U1: "c-skalen", U2: "c-nominal", U3: "c-ordinal", U4: "c-metrisch", U5: "c-median",
  D1: `${VL}|2`, D2: `${VL}|3`, D3: `${VL}|4`, D4: `${VL}|5`, D5: `${VL}|9`, D6: `${VL4}|2`,
};
const UPLOADS = [{ uploadId: "up-vl3", sourceIds: [VL] }, { uploadId: "up-vl4", sourceIds: [VL4] }, { uploadId: "up-vl5", sourceIds: ["src-vl5"] }];
type ReplyQ = AttachReply["questions"][number];
const R = (q: Partial<ReplyQ> & { text: string }): ReplyQ => ({ no: null, page: 1, marker: "-", solutionPage: null, slides: [], units: [], ...q });
const P = (of: string, label: string, slides: string[] = [], units: string[] = []) => ({ of, label, slides, units });
const REPLY: AttachReply = {
  questions: [
    R({ no: "1", text: `1. ${Q1}`, marker: "Nur Übung", slides: ["D1", "D5", "D99", "U1"], units: ["U1", "U77", "D1"] }),
    R({ no: "2", text: Q2, slides: ["D2", "D3", "d2"], units: ["U2", "U3", "U4"] }),
    R({ no: "3", text: Q3, marker: "Nur Übung", solutionPage: 2, slides: ["D4"], units: ["U5"] }),
    R({ no: "4", text: "Nennen Sie alle Skalenniveaus und erklären Sie diese." }),
    R({ no: "-", text: `„${Q1}“`, slides: ["D2"] }),
    R({ no: "5", text: "Skalenniveaus" }),
    R({ no: "6", page: 3, text: QA }),
    R({ no: "7", page: 3, text: QB, solutionPage: 5 }),
    R({ no: "8", page: 3, text: QC }),
    R({ no: "9", page: 5, text: QD }),
  ],
  parts: [
    P("2", "a) Studiengang", ["D2"], ["U2"]), P("2", "Schulnote", ["D2"], ["U3"]), P("2", "c) Körpergröße", ["D3"], ["U4"]),
    P("2", "Anzahl Geschwister", ["D3", "D6"], ["U4"]), P("12", "Studiengang"), P("4", "Skalenniveaus"), P("2", "a)"), P("2", "Haarfarbe der Studierenden"),
  ],
  statements: [
    { page: 2, quote: MINUS, slides: [], units: ["U5"] }, { page: 2, quote: `„${PLUS}“`, slides: ["D1"], units: ["U1"] },
    { page: 2, quote: "Die Folien zu Messfehlern sind nicht so wichtig.", slides: [], units: [] },
    { page: 2, quote: "Bitte lesen Sie Kapitel 4 vor der nächsten Sitzung.", slides: [], units: [] },
    { page: 2, quote: PLUS, slides: [], units: [] }, { page: 2, quote: "Die Varianz ist klausurrelevant.", slides: [], units: [] },
    { page: null, quote: "Wichtig", slides: [], units: [] },
  ],
  extras: [{ page: 2, topic: "Variablentypen in JASP" }, { page: 4, topic: "Variablentypen in JASP" }, { page: 4, topic: "Faktorenanalyse in R" }, { page: 4, topic: "R" }],
};
const input = (kind: "kontrollfragen" | "seminar", over: Partial<Parameters<typeof verifyAttach>[1]> = {}) =>
  ({ gen: 3, kind, uploads: UPLOADS, attachPages: SHEET, slidePages: SLIDES, keyMap: KEYMAP, ...over });

/* ── the module the focus plan reads ──────────────────────────────────────────────────── */

const C = (id: string, lectureId: string, more: Partial<FocusConcept> = {}): FocusConcept =>
  ({ id, lectureId, mergedIntoId: null, kern: false, name: id, cardKind: "Definition", ...more });
const CONCEPTS: FocusConcept[] = [
  ...["c-skalen", "c-nominal", "c-ordinal", "c-metrisch", "c-median", "c-varianz", "c-pre", "c-slide"].map((id) => C(id, "lec-vl3")),
  C("c-kern", "lec-vl3", { kern: true }), C("c-merged", "lec-vl3", { mergedIntoId: "c-mittel" }), C("c-mittel", "lec-vl2"), C("c-vl4", "lec-vl4"),
  ...many(11, (i) => C(`c-a${i - 1}`, "lec-vl2", { mergedIntoId: i === 11 ? null : `c-a${i}` })), // 10 hops to c-a10
  ...many(12, (i) => C(`c-b${i - 1}`, "lec-vl2", { mergedIntoId: i === 12 ? null : `c-b${i}` })), // 11 hops
  C("c-x", "lec-vl2", { mergedIntoId: "c-y" }), C("c-y", "lec-vl2", { mergedIntoId: "c-x" }),
  C("c-oldvar", "lec-vl2", { mergedIntoId: "c-varianz" }),
];
const slide = (sourceId: string, n: number) => ({ sourceId, page: n });
const Qm = (key: string, units: string[], slides: { sourceId: string; page: number }[] = [], more: Partial<AttachQuestion> = {}): AttachQuestion =>
  ({ key, no: null, text: key, page: 1, practice: false, solutionPage: null, slides, units, parts: [], ...more });
const St = (key: string, weight: "plus" | "minus", units: string[], slides: { sourceId: string; page: number }[] = []): AttachStatement =>
  ({ key, quote: key, page: 2, weight, slides, units });
const mapping = (questions: AttachQuestion[], statements: AttachStatement[] = []): AttachMapping => ({ gen: 1, uploads: ["up-vl3"], questions, statements, extras: [], dropped: 0 });
const att = (id: string, kind: "kontrollfragen" | "seminar", m: AttachMapping | null, more: Partial<FocusAttachment> = {}): FocusAttachment =>
  ({ id, kind, uploadId: "up-vl3", focusOn: true, mapping: m, ...more });
const KF1 = att("kf1", "kontrollfragen", mapping([
  Qm("K1", ["c-skalen"], [slide(VL, 2)]),
  Qm("K2", ["c-merged"], [], { parts: [{ label: "Anzahl Geschwister", slides: [], units: ["c-vl4"] }] }),
  Qm("K3", ["c-median"], [slide(VL, 5)], { practice: true, parts: [{ label: "Varianz", slides: [], units: ["c-varianz"] }] }),
  Qm("K4", ["c-a0", "c-b0", "c-x", "c-gone"]),
], [St("S1", "plus", ["c-nominal"]), St("S2", "minus", ["c-kern"])]));
const SE1 = att("se1", "seminar", mapping([Qm("K1", ["c-ordinal"])], [St("S1", "minus", ["c-metrisch", "c-kern", "c-vl4"], [slide(VL, 5)])]));
const inputsOf = (attachments: FocusAttachment[], dependsOn: Record<string, string[]> = { "c-skalen": ["c-pre"] }): FocusInputs => ({
  attachments,
  lecturesOf: new Map([["up-vl3", ["lec-vl3"]], ["up-vl4", ["lec-vl4"]]]),
  concepts: new Map(CONCEPTS.map((c) => [c.id, c])),
  onSlide: new Map([[`${VL}|2`, ["c-slide"]], [`${VL}|5`, ["c-median"]], [`${VL}|4`, ["c-metrisch"]]]),
  dependsOn: new Map(Object.entries(dependsOn)),
});

async function main() {
  // §0 constants and the view file
  console.log("the constants and the view file: kinds, the refusal sentences restate the caps, the focus homes");
  {
    check("two kinds: kontrollfragen and seminar", eq([...ATTACH_KINDS], ["kontrollfragen", "seminar"]));
    const both = (k: keyof typeof ATTACH_TEXT, s: string) => ATTACH_TEXT[k].de.includes(s) && ATTACH_TEXT[k].en.includes(s);
    check("„höchstens 4 Dateien“, „25 MB“, „40“ Seiten restate the caps in both languages",
      both("full", String(ATTACH_PER_UPLOAD_MAX)) && both("tooLarge", `${ATTACH_FILE_MAX_BYTES / 1024 / 1024} MB`) && both("pages", String(ATTACH_PAGES_MAX)));
    check("every sentence has a German and a different English text",
      Object.values(ATTACH_TEXT).every((t: { de: string; en: string }) => t.de.trim() && t.en.trim() && t.de !== t.en));
    check("attachText: English for english, German otherwise, {k} filled",
      attachText("lifted", "german", 3) === "davon 3 neu eingeplant" && attachText("lifted", "english", 3) === "3 newly scheduled"
      && attachText("form", "") === ATTACH_TEXT.form.de);
    check("a lost control of one attachment: itself, its status line, the heading",
      eq(attachFocusHomes("attach:focus:a1"), ["attach:focus:a1", "attach:status:a1", "attach:heading"])
      && eq(attachFocusHomes("attach:status:a1"), ["attach:status:a1", "attach:heading"]));
    check("a section control: itself, the heading; another section's key or none: nowhere",
      eq(attachFocusHomes("attach:submit"), ["attach:submit", "attach:heading"]) && eq(attachFocusHomes("attach:heading"), ["attach:heading"])
      && eq(attachFocusHomes("sheet:submit"), []) && eq(attachFocusHomes(null), []));
  }

  // §1 the check
  console.log("the check: only what stands verbatim in the file, practice by text or lead-in, handles and caps");
  {
    const { mapping: m, warnings } = verifyAttach(REPLY, input("kontrollfragen"));
    const texts = m.questions.map((q) => q.text);
    check("verbatim questions kept in reading order (K1…), their number off; the paraphrase and a two-word text dropped",
      eq(m.questions.map((q) => q.key), ["K1", "K2", "K3", "K4", "K5", "K6", "K7"]) && eq(texts, [Q1, Q2, Q3, QA, QB, QC, QD]), texts);
    check("drops are warned", warnings.some((w) => w.includes("Nennen Sie alle") && w.includes("not in the file")) && warnings.some((w) => w.includes("under 3 words")));
    check("a question asked twice keeps its first copy (its slides, not the twin's)", warnings.some((w) => w.includes("asked twice"))
      && eq(m.questions[0].slides, [slide(VL, 2)]));
    const [k1, k2, k3, kA, kB, kC, kD] = m.questions;
    check("practice via the lead-in („3. Nur Übung:“ before the question) and via the rest of its line („(freiwillig)“ the reply left out)", k3.practice && kA.practice && kC.practice);
    check("the lead-in stops at the previous question: the one after „Nur Übung: …?“ is no practice", !kB.practice);
    check(`the lead-in reads at most ${ATTACH_LEADIN_CHARS} characters: a „Nur Übung“ heading before a long intro marks nothing`, !kD.practice);
    check("an unverified MARKER is ignored and warned; a verified one is quiet", !k1.practice && !k2.practice
      && warnings.filter((w) => w.includes("MARKER")).length === 1 && warnings.some((w) => w.includes(Q1.slice(0, 20)) && w.includes("MARKER")));
    check("slides: unknown handles (D99, a U handle) dropped, the slide repeating the question dropped, case and twins folded",
      eq(k1.slides, [slide(VL, 2)]) && eq(k2.slides, [slide(VL, 3), slide(VL, 4)]) && warnings.some((w) => w.includes("D5 repeats the question"))
      && warnings.some((w) => w.includes("slide D99 unknown")) && warnings.some((w) => w.includes("slide U1 unknown")));
    check("units: U handles of the keyMap as concept ids; unknown (U77, a D handle) dropped",
      eq(k1.units, ["c-skalen"]) && eq(k2.units, ["c-nominal", "c-ordinal", "c-metrisch"]) && warnings.some((w) => w.includes("unit U77 unknown")));
    check("the solution page within ±1 is kept, one two pages off is none", k3.solutionPage === 2 && kB.solutionPage === null && k1.solutionPage === null
      && warnings.some((w) => w.includes("solution page 5")));
    check("parts attach by OF, their letter off, slides and units resolved (a later upload's slide too)",
      eq(k2.parts.map((p) => p.label), ["Studiengang", "Schulnote", "Körpergröße", "Anzahl Geschwister"])
      && eq(k2.parts[3].slides, [slide(VL, 4), slide(VL4, 2)]) && eq(k2.parts[0].units, ["c-nominal"]), k2.parts);
    check("a part with an unknown OF or the OF of a dropped question, a one-letter label and one not beside its question are dropped",
      ["OF 12 is no kept", "OF 4 is no kept", "under 4 letters", "not beside K2"].every((s) => warnings.some((w) => w.includes(s))));
    check("remarks: direction from code, negation wins, reading order S1…; neutral, „nicht so wichtig“, twins, unverified, short dropped",
      eq(m.statements.map((s) => [s.key, s.quote, s.weight]), [["S1", PLUS, "plus"], ["S2", MINUS, "minus"]])
      && eq(m.statements[0].units, ["c-skalen"]) && warnings.filter((w) => w.includes("neither raises nor lowers")).length === 2, m.statements);
    check("a Kontrollfragen file has no extras", m.extras.length === 0 && warnings.some((w) => w.includes("only a seminar")));
    check("uploads: the target and every later one with a slide in the call; dropped = parsed − kept",
      eq(m.uploads, ["up-vl3", "up-vl4"]) && m.gen === 3 && m.dropped === (10 + 8 + 7 + 4) - (7 + 4 + 2 + 0), m);
    const sem = verifyAttach(REPLY, input("seminar")).mapping;
    check("a seminar's extra: its topic verbatim on its cited page ±1, at least 4 letters", eq(sem.extras, [{ topic: "Variablentypen in JASP", page: 4 }]));

    const cap = page(A, 1, "Übungsblatt", [
      ...many(45, (i) => `Berechnen Sie den Mittelwert der Reihe ${i}.`), ...many(22, (i) => `Reihe ${i} ist klausurrelevant.`), ...many(22, (i) => `Thema Reihe ${i}`),
    ]);
    const capReply: AttachReply = {
      questions: many(45, (i) => R({ no: String(i), text: `Berechnen Sie den Mittelwert der Reihe ${i}.`, slides: many(12, (j) => `D${j}`), units: many(12, (j) => `U${j}`) })).reverse(),
      parts: [...many(10, (i) => P("1", `Reihe ${i}`)), P("45", "Reihe 45")],
      statements: many(22, (i) => ({ page: 1, quote: `Reihe ${i} ist klausurrelevant.`, slides: [], units: [] })),
      extras: many(22, (i) => ({ page: 1, topic: `Thema Reihe ${i}` })),
    };
    const keyMap = Object.fromEntries([...many(12, (j) => [`D${j}`, `${VL}|${j}`]), ...many(12, (j) => [`U${j}`, `c-${j}`])]);
    const c = verifyAttach(capReply, input("seminar", { attachPages: [cap], slidePages: [], keyMap })).mapping;
    check(`the caps: ${ATTACH_MAX.questions} questions (reading order), ${ATTACH_MAX.slides} slides and ${ATTACH_MAX.units} units each, ${ATTACH_MAX.parts} parts, `
      + `${ATTACH_MAX.statements} remarks, ${ATTACH_MAX.extras} extras; a part of a capped question dropped`,
      c.questions.length === 40 && c.questions[0].text.endsWith("Reihe 1.") && c.questions[39].text.endsWith("Reihe 40.")
      && c.questions.every((q) => q.slides.length === 8 && q.units.length === 8) && c.questions[0].parts.length === 8
      && c.statements.length === 20 && c.statements[0].key === "S1" && c.extras.length === 20, { q: c.questions.length, s: c.statements.length });

    check("leadInOf: back to the previous question's end, at most max, never a word's tail",
      leadInOf("abc def ghi jkl", 0, 12, 100) === "abc def ghi" && leadInOf("abc def ghi jkl", 4, 12, 100) === "def ghi"
      && leadInOf("abc def ghi jkl", 0, 12, 6) === "ghi" && leadInOf("abc", 0, 0, 80) === "");
    check("a cut inside „unfreiwillig“ never reads as „freiwillig“", !PRACTICE_RE.test(leadInOf("unfreiwillig: frage", 0, 14, 12)));
    const n = (s: string) => normalizeDe(s);
    check("the cues on normalised text: negation wins, „nicht (so) wichtig“ and „unwichtig“ raise nothing, „besonders wichtig“ raises",
      NEG_RE.test(n(MINUS)) && POS_RE.test(n(MINUS)) && !POS_RE.test(n("Das ist nicht so wichtig.")) && !POS_RE.test(n("Das ist unwichtig."))
      && POS_RE.test(n("Das ist besonders wichtig.")) && PRACTICE_RE.test(n("Nur zur Übung")) && PRACTICE_RE.test(n("Freiwillige Zusatzaufgaben")) && !PRACTICE_RE.test(n("unfreiwillig")));
    check("mappingOf: a stored mapping reads back equal; none, bad JSON, a list or no generation is null",
      eq(mappingOf(JSON.stringify(m)), m) && [null, "", "{", "[]", JSON.stringify({ ...m, gen: 0 })].every((r) => mappingOf(r) === null));
    const odd = mappingOf(JSON.stringify({ ...m, questions: [...m.questions, { key: "K9" }, null], statements: [{ ...m.statements[0], weight: "neutral" }], dropped: -1 }));
    check("mappingOf keeps only well-formed entries", odd?.questions.length === 7 && odd.statements.length === 0 && odd.dropped === 0);
  }

  // §2 the focus plan
  console.log("the focus plan: foreground, background, the guard, PRE, Kern, merges");
  {
    const plan = focusPlan(inputsOf([KF1]));
    check("fg = the survivors of the units and of the facts on the cited slides; an older lecture's survivor, a later upload's concept",
      eq(sorted(plan.fg), ["c-a10", "c-mittel", "c-nominal", "c-skalen", "c-slide", "c-vl4"]), sorted(plan.fg));
    check("merge chains: 10 hops resolve, 11 hops, a cycle or an unread id give none", plan.fg.has("c-a10") && !plan.fg.has("c-b11") && !plan.fg.has("c-x") && !plan.fg.has("c-y"));
    check("practice gives no fg, its parts neither", !plan.fg.has("c-median") && !plan.fg.has("c-varianz"));
    check("bg = every other unmerged, non-Kern concept of the target lecture, minus FG and PRE",
      eq(sorted(plan.bg), ["c-median", "c-metrisch", "c-ordinal", "c-varianz"]) && !plan.bg.has("c-kern") && !plan.bg.has("c-pre") && eq(sorted(plan.pre), ["c-pre"]), sorted(plan.bg));
    check("desired: fg and bg per concept, nothing for the rest", plan.desired.get("c-skalen") === "fg" && plan.desired.get("c-varianz") === "bg"
      && !plan.desired.has("c-kern") && !plan.desired.has("c-pre") && plan.desired.size === 10);
    check("bg never leaves the target lectures", [...plan.bg].every((id) => CONCEPTS.find((c) => c.id === id)?.lectureId === "lec-vl3"));
    const pre = focusPlan(inputsOf([KF1], { "c-skalen": ["c-pre", "c-oldvar"] }));
    check("a PRE target merged since protects its survivor", pre.pre.has("c-varianz") && !pre.bg.has("c-varianz"));

    const later = att("kf2", "kontrollfragen", mapping([Qm("K1", ["c-vl4"])]));
    const merged = att("kf3", "kontrollfragen", mapping([Qm("K1", ["c-merged"])]));
    const g = focusPlan(inputsOf([later]));
    check("the guard: a Kontrollfragen file without fg in its target lectures backgrounds nothing", g.bg.size === 0 && g.guardOff.has("kf2") && g.fg.has("c-vl4"));
    const h = focusPlan(inputsOf([merged]));
    check("… a target concept merged into an older survivor in fg keeps the guard", !h.guardOff.has("kf3") && h.bg.has("c-varianz") && h.fg.has("c-mittel"));

    const se = focusPlan(inputsOf([SE1]));
    check("a seminar backgrounds only what its minus remarks name (units and slide facts), in its targets, never Kern",
      eq(sorted(se.bg), ["c-median", "c-metrisch"]) && eq(sorted(se.fg), ["c-ordinal"]) && se.guardOff.size === 0);
    const both = focusPlan(inputsOf([KF1, SE1]));
    check("fg beats bg across two attachments", both.fg.has("c-ordinal") && !both.bg.has("c-ordinal") && both.bg.has("c-metrisch"));

    const ignored = [att("off", "kontrollfragen", KF1.mapping, { focusOn: false }), att("none", "kontrollfragen", null), att("orphan", "kontrollfragen", KF1.mapping, { uploadId: "up-gone" })];
    const idle = focusPlan(inputsOf(ignored));
    check("switched off, unmapped or orphaned attachments are ignored", idle.desired.size === 0 && idle.active.length === 0 && eq(focusPlan(inputsOf([KF1, ...ignored])).active, ["kf1"]));
    check("foregroundOf of a mapping-less attachment is empty", foregroundOf(att("none", "seminar", null), inputsOf([])).size === 0);
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach: all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
