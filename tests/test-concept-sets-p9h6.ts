// @suite teamitemsio
// Team engine — P9h6 part A, slot B (runs 12–13's S2 and S5): a framed list's names cue, its labels and closers, a member's lead and its bracket; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Runs 12–13 judged; run 14 parked on emma2's 5-hour cap → P9h6 part A
 * now (BINDING)“, items 3 and 10; the run-12 and run-13 reports' S2 and S5). Every rule must hold on any lecture, so the pins are
 * statistics shapes: the two error types of a test („Typ-I-Fehler: Alpha-Fehler“, the number in SUBJECT, the name in VALUE), the sums
 * of squares of a factorial ANOVA, and Statistik I's scale levels with p26's sub-bullet „- Sonderform: dichotom: …“.
 *   §1 item 3 (a) `team-item-drafts.ts › setDraft` with `team-item-set-draft.ts › framedNamesCue`: a list its VALUEs name within a
 *      numbered frame, whose cue asks no names, is drafted with code's names cue (`› namesCueText`), a `CUE … set:` warning, the same
 *      dedupe key and secret; a cue with a names word („Wie heißen …?“, „Benenne …“), an unframed list, a title naming a member and a
 *      names cue failing its own check keep the author's cue (run 12's L21 „Nenne die vier Arten von Allergien.“ live and unfair).
 *   §2 item 3 (b) `concept-numbered-frame.ts › numberRange`, `› numbersOnly` and `concept-keyed-grade.ts › gradeSet`: a line that only
 *      numbers members — a tag or a range („Typ I–II“, „Typ I bis II“, read whole) — marks them `labelled`, partial in both modes (also
 *      with no name hit), never correct, never with an intrusion; a grade with no label carries no `labelled` key (run 12: 0 of 4).
 *   §3 item 3 (d) `concept-keyed-grade.ts › gradeSet`: a member's frame term never intrudes (run 12's „Typ IV verzögerter Typ“,
 *      „Typ-IV-Allergie (verzögerter Typ)“: wrong for good). [owner, 2026-10-23] Its near line (item 3 c) left with the whole-list
 *      micro entry: the list goes to the micro-grader whole.
 *   §4 item 10 (a) `team-items-context.ts › sectionLine`: a list member's anchor lead prints in front of its SUBJECT when it is not its
 *      own label and the line lacks it (run 13's R2 retired OFF_CONTEXT on p26's own „Sonderform“); plain facts are unchanged.
 *   §5 item 10 (b) `concept-set-lines.ts › bracketPair` in `gradeSet`: a member named in a line's bracket beside the member it hits
 *      counts (run 13's L18 slide answer 3 of 4); a hedge, contrast or negation, a number, the line's own member: no credit.
 *   §6 the numbered cues of tests/test-team-items-p9h3.ts §1 (a), re-premised there (no `set_values`, code's names cue): each draws a
 *      `CUE … set:` warning naming its own text; „Benenne …“ and „… nach ihrer Typbezeichnung …“ keep the author's cue and its check.
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 the names cue · §2 labels · §3 closers · §4 a member's lead · §5 brackets · §6 p9h3's numbered cues

import type { ItemSecret, LexiconTerm } from "../src/lib/concepts/concept-item-types";
import type { ItemFact, ItemSet } from "../src/lib/quiz/team-items-reads";
import { gradeSet, type SetGrade } from "../src/lib/concepts/concept-keyed-grade";
import { numberRange, numberedFrame, numbersOnly } from "../src/lib/concepts/concept-numbered-frame";
import { bracketPair } from "../src/lib/concepts/concept-set-lines";
import { nestedMember, sectionLine } from "../src/lib/quiz/team-items-context";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { asksNames } from "../src/lib/team/team-item-set-draft";
import { PAGES, SCALES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput } from "./team-items-fixtures";

type SetSecret = Extract<ItemSecret, { family: "set_recall" }>;

// §1 the names cue

/** A member of „Zwei Fehlerarten“ on page 13: its number in SUBJECT, its name in VALUE. */
const fa = (n: string, value: string, pos: number, setId = "S-fa") =>
  fact(`F-${setId}-${pos}`, { conceptId: "C-fa", type: "classification", setId, pos, subject: `Typ-${n}-Fehler`, relation: ":", value, page: 13 });
const FA = [fa("I", "Alpha-Fehler", 1), fa("II", "Beta-Fehler", 2)];
const FA_SET: ItemSet = { ...SCALES, id: "S-fa", conceptId: "C-fa", name: "Zwei Fehlerarten", ordered: false, size: 2, anchor: "Typ-I-Fehler: Alpha-Fehler", page: 13, members: FA };
/** The same list named after its members (the names cue would give them away), and named with a count of another thing (it fails). */
const LEAK = [fa("I", "Alpha-Fehler", 1, "S-fl"), fa("II", "Beta-Fehler", 2, "S-fl")];
const LEAK_SET: ItemSet = { ...FA_SET, id: "S-fl", name: "Alpha-Fehler und Beta-Fehler", members: LEAK };
const COUNTED = [fa("I", "Alpha-Fehler", 1, "S-fc"), fa("II", "Beta-Fehler", 2, "S-fc")];
const COUNTED_SET: ItemSet = { ...FA_SET, id: "S-fc", name: "Fehlerarten beim Testen von 3 Hypothesen", members: COUNTED };
const PAGE_13 = "Fehlerarten\nTyp-I-Fehler: Alpha-Fehler (die Nullhypothese wird fälschlich verworfen)\nTyp-II-Fehler: Beta-Fehler (die Nullhypothese wird fälschlich beibehalten)";
const C = ctxWith([...FA, ...LEAK, ...COUNTED], { pages: new Map([...PAGES, ["S1|13", PAGE_13]]) }, [FA_SET, LEAK_SET, COUNTED_SET, SCALES],
  [...byConcept.values(), concept("C-fa", "Fehlerarten")]);
/** One set cue through `quickDrafts` (→ `setDraft`): its draft and the call's warnings. */
const run = (text: string, set: ItemSet = FA_SET) => quickDrafts({ cues: [cue("S1", "set", text)] }, quickInput({ setIds: [set.id] }), { L1: "L1", S1: set.id }, C);
const NAMES_CUE = "Nenne die zwei Fehlerarten mit ihren Namen.";

function s1() {
  console.log("P9h6 §1 (item 3 a) — a framed list whose cue asks no names gets code's names cue at draft time");
  const plain = run("Nenne die zwei Fehlerarten."), d = plain.drafts[0];
  check("a plain cue → code's names cue „Nenne die zwei Fehlerarten mit ihren Namen.“, no reason, the author's dedupe key (before: the plain cue, live by the solver's note)",
    d?.draft.text === NAMES_CUE && !d.reasons.length && d.draft.dedupeKey === "q:set:S-fa:T-q" && d.draft.promptKey === "concept_quick_author", d?.draft);
  check("…the secret is the author's own: the VALUE names, the numbered SUBJECTs as `frame`",
    eq((d?.draft.secret as SetSecret).members.map((m) => [m.label, m.frame]), [["Alpha-Fehler", "Typ-I-Fehler"], ["Beta-Fehler", "Typ-II-Fehler"]]), d?.draft.secret);
  check("…a `CUE <key> set:` warning names the case",
    plain.warnings.includes(`CUE S1 set: a numbered list its VALUEs name, the cue asking no names: code's names cue „${NAMES_CUE}“ for „Nenne die zwei Fehlerarten.“`), plain.warnings);
  const kept = ["Wie heißen die zwei Fehlerarten?", "Benenne die zwei Fehlerarten.", "Nenne die zwei Fehlerarten mit ihren Bezeichnungen.", "Wie nennt man die zwei Fehlerarten?"];
  check("a cue with a names word is never replaced („Wie heißen …?“, „Benenne …“, „…bezeichnungen“, „nennt man“): its text, no warning",
    kept.every((t) => run(t).drafts[0]?.draft.text === t && !run(t).warnings.length && !run(t).drafts[0]?.reasons.length), kept.map((t) => run(t).warnings));
  const scales = run("Nenne die vier Skalenniveaus in der richtigen Reihenfolge.", SCALES);
  check("an unframed list keeps its cue and draws no warning (run 10's lists, run 11's Selye phases)",
    scales.drafts[0]?.draft.text === "Nenne die vier Skalenniveaus in der richtigen Reihenfolge." && !scales.warnings.length, scales.warnings);
  const leak = run("Nenne die zwei Fehlerarten.", LEAK_SET);
  check("a list named after its members keeps the author's cue: a names cue would give them away (`titleNamesMember`)",
    leak.drafts[0]?.draft.text === "Nenne die zwei Fehlerarten."
    && eq(leak.warnings, ["CUE S1 set: the list's name „Alpha-Fehler und Beta-Fehler“ names its member „Alpha-Fehler“: the author's cue stays"]), leak.warnings);
  const failing = run("Nenne die zwei Fehlerarten.", COUNTED_SET);
  check("code's names cue failing its own check keeps the author's cue, the warning says why (its title's „3“ is another count)",
    failing.drafts[0]?.draft.text === "Nenne die zwei Fehlerarten." && failing.warnings.length === 1
    && failing.warnings[0].startsWith("CUE S1 set: code's names cue „Nenne die zwei Elemente von „Fehlerarten beim Testen von 3 Hypothesen“ mit ihren Namen.“ fails (set_count: 3 ≠ 2")
    && failing.warnings[0].endsWith("): the author's cue stays"), failing.warnings);
  check("`asksNames`: a names word anywhere, the list verb too, or a names pair; never a plain list verb or a numbering word",
    ["Benenne die Fehler.", "Wie heißen sie?", "mit ihren Namen", "nach ihrer Typbezeichnung", "Wie nennt man sie?", "Name the two errors by their names."].every(asksNames)
    && !["Nenne die zwei Fehlerarten.", "Name the two errors.", "nach ihrer Typnummer", "in römischen Ziffern"].some(asksNames));
}

// §2 labels

const SECRET = run(NAMES_CUE).drafts[0]?.draft.secret as SetSecret;
const g = (answer: string | string[], strict = false, s: Pick<SetSecret, "ordered" | "members"> = SECRET, lexicon: LexiconTerm[] = []) => gradeSet(answer, s, { lexicon }, { strict });
const hits = (x: SetGrade) => x.hits.map(Number).join("");
/** The sums of squares of a factorial ANOVA, numbered in a frame of three: „Typ I–II“ written without its spaces is „typiii“. */
const QS3 = numberedFrame(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"]);
const term = (id: string, label: string): LexiconTerm => ({ id, ownerKind: "concept", ownerId: id, label, forms: [], slotType: "term" });

function s2() {
  console.log("P9h6 §2 (item 3 b) — labels: a line only numbering members marks them labelled, partial, never correct");
  const labels = ["Typ I, Typ II", "Typ I–II", "Typ I bis II", "Typ 1–2", "Typ I bis Typ II", "Typ-I-Fehler, Typ-II-Fehler"];
  check("partial in both modes, no name hit, both labelled: „Typ I, Typ II“, „Typ I–II“, „Typ I bis II“, „Typ 1–2“, … (before: wrong 0 of 2)",
    labels.every((a) => [false, true].every((st) => g(a, st).verdict === "partial" && hits(g(a, st)) === "00" && eq(g(a, st).labelled, [0, 1]))),
    labels.map((a) => [a, g(a).verdict, g(a).labelled]));
  check("the names are correct and carry no `labelled` key (every other stored grade byte-identical): „Alpha-Fehler, Beta-Fehler“, „Typ I: Alpha-Fehler; Typ II: Beta-Fehler“",
    ["Alpha-Fehler, Beta-Fehler", "Typ I: Alpha-Fehler; Typ II: Beta-Fehler"].every((a) => g(a).verdict === "correct" && !("labelled" in g(a)) && g(a, true).verdict === "correct"));
  check("labels are never correct: a name beside a label is partial (strict too), the label no hit",
    g("Alpha-Fehler, Typ II").verdict === "partial" && g("Alpha-Fehler, Typ II", true).verdict === "partial" && hits(g("Alpha-Fehler, Typ II")) === "10" && eq(g("Alpha-Fehler, Typ II").labelled, [1]),
    g("Alpha-Fehler, Typ II"));
  const lex = [term("C-var", "Varianz")];
  check("an intrusion beside the labels lifts nothing: „Typ I, Typ II, Varianz“ wrong; counters stay wrong („Gamma-Fehler, Delta-Fehler“, „Typ III“)",
    g("Typ I, Typ II, Varianz", false, SECRET, lex).verdict === "wrong" && g("Gamma-Fehler, Delta-Fehler").verdict === "wrong" && g("Typ III").verdict === "wrong"
    && !("labelled" in g("Typ III")), [g("Typ I, Typ II, Varianz", false, SECRET, lex)]);
  check("`numberRange`: the frame's numbers after its head words — a dash, „bis“, „to“, „…“, the head again, the tail beside, the head in the plural or a compound",
    ["Typ I–III", "Typ 1–3", "Typ I bis III", "Typ I to III", "Typ I … III", "Typ I bis Typ III", "Typ-I- bis Typ-III-Quadratsumme", "Typen I–III", "Typ I–III-Quadratsummen",
      "Quadratsummentypen I–III"]
      .every((t) => eq(numberRange(t, QS3!), [0, 1, 2])) && eq(numberRange("Typ II–III", QS3!), [1, 2]),
    ["Typ I–III", "Typ-I- bis Typ-III-Quadratsumme"].map((t) => numberRange(t, QS3!)));
  check("…none: no head, a number of no member, a falling range, „und“, one number, any other word",
    ["I–III", "Typ I–IV", "Typ III–I", "Typ I und III", "Typ I", "Typ I–III sequenziell", "Varianz Typ I–III"].every((t) => numberRange(t, QS3!) === null));
  check("`numbersOnly` reads a range whole before a tag: „Typ I–II“ is members I and II, never the tag „typiii“ of member III; a tag alone is its member",
    eq(numbersOnly("Typ I–II", [["typi"], ["typii"], ["typiii"]], QS3), [0, 1]) && eq(numbersOnly("Typ III", [["typi"], ["typii"], ["typiii"]], QS3), [2])
    && numbersOnly("Typ IV", [["typi"], ["typii"], ["typiii"]], QS3) === null);
}

// §3 closers

/** A three-member list with a frame (the sums of squares), and a module whose units are named after its members. */
const QS_SECRET: Pick<SetSecret, "ordered" | "members"> = { ordered: false, members: [["sequenzielle Quadratsumme", "Typ-I-Quadratsumme"],
  ["hierarchische Quadratsumme", "Typ-II-Quadratsumme"], ["partielle Quadratsumme", "Typ-III-Quadratsumme"]]
  .map(([label, frame], i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `F-qs${i + 1}`, frame })) };
const UNITS = ["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"].map((l, i) => term(`C-t${i + 1}`, l));

function s3() {
  console.log("P9h6 §3 (item 3 d) — an own-frame closer is no intrusion");
  const own = g("Typ I, Typ II, Typ-III-Quadratsumme (partiell)", false, QS_SECRET, UNITS);
  check("a line whose closer term is member III's frame: the frame term is no intrusion (before: an intrusion, wrong for good)",
    !own.intrusions.length && own.lines[2].match.refusal === "closer_term" && own.lines[2].match.closer?.label === "Typ-III-Quadratsumme",
    own.lines.map((l) => [l.text, l.intrusion, l.match.refusal, l.match.closer?.label]));
  check("[owner, 2026-10-23] no near lines any more, strict or not (the list goes to the micro-grader whole)",
    !("near" in own) && !("near" in g("Typ I, Typ II, Typ-III-Quadratsumme (partiell)", true, QS_SECRET, UNITS)));
  check("two labels and the frame line: partial, the labels kept", own.verdict === "partial" && eq(own.labelled, [0, 1]));
  const names = g("sequenzielle Quadratsumme, hierarchische Quadratsumme, Typ-III-Quadratsumme (partiell)", false, QS_SECRET, UNITS);
  check("two names and the frame line: partial, member III open", names.verdict === "partial" && hits(names) === "110", hits(names));
}

// §4 a member's lead

/** Statistik I's scale levels as a builder writes p26's list: „dichotom“ a sub-bullet „Sonderform:“ of the list, a fourth member. */
const sn = (subject: string, value: string, anchor: string, pos: number, o: Partial<ItemFact> = {}) =>
  fact(`F-sn${pos}`, { conceptId: "C-sn", type: "classification", setId: "S-sn", pos, subject, relation: ":", value, anchor, page: 26, ...o });
const NOMINAL = sn("nominal", "Kategorien ohne Rangordnung", "- nominal: Kategorien ohne Rangordnung", 1);
const DICHOTOM = sn("dichotom", "nur 2 mögliche Ausprägungen", "- Sonderform: dichotom: nur 2 mögliche Ausprägungen", 2);
const ORDINAL = sn("ordinal", "Rangordnung ohne gleiche Abstände", "Ordinalskala: ordinal: Rangordnung ohne gleiche Abstände", 3);
const METRISCH = sn("metrisch", "gleiche Abstände", "- metrisch: gleiche Abstände", 4);
const member = (f: ItemFact) => sectionLine(f, { ...f, setName: "Skalenniveaus", pos: null }, false);

function s4() {
  console.log("P9h6 §4 (item 10 a) — a list member's anchor lead prints in front of its SUBJECT");
  check("p26's sub-bullet: „Skalenniveaus · Sonderform: dichotom — nur 2 mögliche Ausprägungen“ (before: „Skalenniveaus · dichotom — …“)",
    member(DICHOTOM) === "Skalenniveaus · Sonderform: dichotom — nur 2 mögliche Ausprägungen", member(DICHOTOM));
  check("unchanged: an own-label lead („Ordinalskala:“ before „ordinal“), no lead, a lead the anchor does not go on from with the SUBJECT, a line holding it",
    member(ORDINAL) === "Skalenniveaus · ordinal — Rangordnung ohne gleiche Abstände" && member(NOMINAL) === "Skalenniveaus · nominal — Kategorien ohne Rangordnung"
    && member(sn("dichotom", "Geschlecht", "- Beispiel: Geschlecht (männlich/weiblich)", 5)) === "Skalenniveaus · dichotom — Geschlecht"
    && member(sn("dichotom", "Sonderform mit 2 Ausprägungen", "- Sonderform: dichotom: Sonderform mit 2 Ausprägungen", 6)) === "Skalenniveaus · dichotom — Sonderform mit 2 Ausprägungen",
    [member(ORDINAL), member(NOMINAL)]);
  const plain = { ...DICHOTOM, setId: null, pos: null };
  check("a plain fact's line is as before: its facet word („dichotom · Sonderform: …“), its unit lead",
    sectionLine(plain, { ...plain, unitName: "Skalenniveaus" }, true) === "dichotom · Sonderform: nur 2 mögliche Ausprägungen",
    sectionLine(plain, { ...plain, unitName: "Skalenniveaus" }, true));
}

// §5 brackets

/** The scale levels' recall as its list draft keys it (unordered, each by its SUBJECT; [P9h6 review GEN-2] dichotom `nested`: its anchor's
 *  lead „Sonderform:“ is not its own label, `team-items-context.ts › nestedMember`, as `team-item-set-draft.ts › listParts` drafts it). */
const SN: Pick<SetSecret, "ordered" | "members"> = { ordered: false, members: [NOMINAL, DICHOTOM, ORDINAL, METRISCH]
  .map((m, i) => ({ label: m.subject, accept: [{ form: m.subject, origin: "key" as const }], position: i + 1, factId: m.id, ...(nestedMember(m) ? { nested: true as const } : {}) })) };
const sg = (answer: string, strict = false) => gradeSet(answer.split(" | "), SN, {}, { strict });

function s5() {
  console.log("P9h6 §5 (item 10 b) — a member in a line's bracket counts beside the member it hits, never after a hedge");
  const nested = ["nominal (Sonderform: dichotom) | ordinal | metrisch", "nominal (davon dichotom als Sonderform) | ordinal | metrisch", "nominal (inkl. dichotom) | ordinal | metrisch",
    "nominal (dichotom) | ordinal | metrisch"];
  check("the slide's nesting is 4 of 4, strict too: „nominal (Sonderform: dichotom) | ordinal | metrisch“, „… (davon dichotom als Sonderform) …“ (before: 3 of 4); [P9h6 review GEN-2] the bare bracket through dichotom's `nested`",
    nested.every((a) => sg(a).verdict === "correct" && hits(sg(a)) === "1111" && sg(a, true).verdict === "correct"), nested.map((a) => [a, hits(sg(a))]));
  const none = ["nominal (oder dichotom) | ordinal | metrisch", "nominal (bzw. dichotom) | ordinal | metrisch", "nominal (nicht dichotom) | ordinal | metrisch",
    "nominal (im Gegensatz zu metrisch) | ordinal | dichotom", "nominal (anders als metrisch) | ordinal | dichotom", "nominal (statt dichotom) | ordinal | metrisch"];
  check("no credit for a hedge, contrast or negation in the bracket: the bracketed member stays a miss, the line grades as before",
    none.every((a) => sg(a).verdict !== "correct" && sg(a).lines.length === 3), none.map((a) => [a, hits(sg(a))]));
  check("…nor for a number, nor for the line's own member, nor without a member before the bracket",
    hits(sg("nominal (2 Ausprägungen) | ordinal | metrisch")) === "1011" && hits(sg("nominal (Nominalskala) | ordinal | metrisch")) === "1011"
    && hits(sg("Skala (dichotom) | ordinal | metrisch")) === "0111");
  const hit = (t: string) => SN.members.findIndex((m) => m.label === t.trim()), other = (t: string, i: number) => { const k = hit(t); return k >= 0 && k !== i ? k : null; };
  check("`bracketPair`: the name and the bracket without its fillers; none for a piece that is a member as written",
    eq(bracketPair("nominal (Sonderform: dichotom)", (t) => (hit(t) < 0 ? null : hit(t)), other), ["nominal", "dichotom"])
    && bracketPair("nominal (dichotom)", (t) => (hit(t) < 0 ? null : hit(t)), (t, i) => (t === "nominal (dichotom)" ? 0 : other(t, i))) === null);
}

// §6 p9h3's numbered cues

/** P9h3's fixture: „3 Arten von Quadratsummen“ on page 8, the number in SUBJECT, the name in VALUE. */
const qs = (n: string, value: string, pos: number) =>
  fact(`F-S-qs-${pos}`, { conceptId: "C-qs", type: "classification", setId: "S-qs", pos, subject: `Typ-${n}-Quadratsumme`, relation: ":", value, page: 8 });
const QS = [qs("I", "sequenzielle Quadratsumme", 1), qs("II", "hierarchische Quadratsumme", 2), qs("III", "partielle Quadratsumme/eindeutige Quadratsumme", 3)];
const QS_SET: ItemSet = { ...SCALES, id: "S-qs", conceptId: "C-qs", name: "3 Arten von Quadratsummen", ordered: false, size: 3, anchor: "Typ-I-Quadratsumme (sequenzielle Quadratsumme)", page: 8, members: QS };
const PAGE_8 = "Quadratsummen\nTyp-I-Quadratsumme (sequenzielle Quadratsumme): wird schrittweise berechnet\nTyp-II-Quadratsumme (hierarchische Quadratsumme): "
  + "wird je Effekt bereinigt\nTyp-III-Quadratsumme (partielle Quadratsumme/eindeutige Quadratsumme): wird für alle Effekte bereinigt";
const C8 = ctxWith(QS, { pages: new Map([...PAGES, ["S1|8", PAGE_8]]) }, [QS_SET], [...byConcept.values(), concept("C-qs", "Quadratsummen", { kern: true })]);
const draft8 = (text: string) => quickDrafts({ cues: [cue("S1", "set", text)] }, quickInput({ setIds: ["S-qs"] }), { L1: "L1", S1: "S-qs" }, C8);
const numbersAsked = (rs: readonly string[]) => rs.filter((r) => r.startsWith("set_values:") && r.includes("numbered list"));

function s6() {
  console.log("P9h6 §6 — p9h3 §1 (a)'s numbered cues: the numbers without a names word draft as code's names cue, with a warning");
  const six = ["Nenne die drei Quadratsummen vom Typ I bis III.", "Nenne die drei Quadratsummen-Typen I–III.", "Nenne die drei Arten von Quadratsummen (I, II und III).",
    "Nenne die drei Arten von Quadratsummen nach ihrer Nummer.", "Nenne die drei Arten von Quadratsummen in römischen Ziffern.", "Nenne die drei Arten von Quadratsummen mit Typnummer."];
  const cueText = "Nenne die drei Arten von Quadratsummen mit ihren Namen.";
  check("the frame's numbers and a numbering word without a names word: code's names cue, no `set_values`, a CUE warning (P9h3: `set_values`, the redo asked the names)",
    six.every((t) => { const r = draft8(t); return r.drafts[0]?.draft.text === cueText && !numbersAsked(r.drafts[0].reasons).length && !r.drafts[0].reasons.length
      && r.warnings.some((w) => w.startsWith("CUE S1 set: a numbered list its VALUEs name") && w.includes(`for „${t}“`)); }),
    six.map((t) => [draft8(t).drafts[0]?.draft.text, draft8(t).drafts[0]?.reasons, draft8(t).warnings]));
  const kept = ["Benenne die drei Quadratsummen vom Typ I bis III.", "Nenne die drei Arten von Quadratsummen nach ihrer Typbezeichnung (nicht nach ihrer Bezeichnung)."];
  check("„Benenne …“ and „… nach ihrer Typbezeichnung …“ keep the author's cue and its check (`set_values`, P9h3's reason)",
    kept.every((t) => draft8(t).drafts[0]?.draft.text === t && numbersAsked(draft8(t).drafts[0].reasons).length === 1 && !draft8(t).warnings.length),
    kept.map((t) => draft8(t).drafts[0]?.reasons));
}

s1();
s2();
s3();
s4();
s5();
s6();
finish("test-concept-sets-p9h6.ts");
