// @suite teamitemsio
// Team engine — the fix round after run 9 (P9h4), item check and solve side, pure; fourteenth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the ninth run (2026-10-03) → P9h4 after
 * P9i2, then runs 10–11 on its commit (BINDING)“, items 1, 3 and 5; „Real-run findings — ninth live run …“ SYS-1, SYS-3, SYS-6).
 * Every fix must hold on any lecture, so the pins are Statistik I's own lines (Schäfer, lecture 1) and statistics shapes.
 *   §1 SYS-1, check 10's value words (`concept-set-cue-words.ts › valueAsks`, read by `concept-item-checks.ts ›
 *      setCueIssues`): run 9's redo R27 „… anhand ihrer beschreibenden Namen …“ failed `set_values: beschreibenden`. A value
 *      word asks only where it asks — never as a title word, an attribute, a negated word, the list's finite verb, the class
 *      noun its count names, a complement or a generic subject (p25's „Merkmale können … variieren“); a values ask still fails.
 *   §2 SYS-1's call 2, code's names cue (`team-item-drafts.ts › namesCueDraft`, `› namesCueText`): a set-like Kern's set row
 *      whose redo dies at code gets „Nenne die {n} {Liste} mit ihren Namen.“ for the redo's check — its own dedupe key, no
 *      model, the redo's KEY_ALTs, a `KERN_CORE` line —; a first round, another list, a Kern with a core fact of its own never;
 *      its rejection in the redo round marks the form unsuitable, no second redo (`team-item-acceptance.ts › planRejections`).
 *   §3 SYS-3, a core recall's AMBIGUOUS about facts outside the section it asks (`team-item-solve.ts › outsideCoreList`, read
 *      by `team-item-acceptance.ts › judgeSolve`): run 9's R25/R33 answered every line under „Definition“ and retired for the
 *      line under „Folge“. A rival in the elements' own section (run 8's R16), an unknown section, USES that miss an element,
 *      a quote nothing carries or a cue of another form keep the flag.
 *   §4 SYS-6, the solve patterns (`team-item-solve.ts › oneFactCue`, `› truncatedLineOnly`, `› notePhrases`): COMPOUND only
 *      across facts (R1, R2, R20, R21), OFF_CONTEXT never for a line the slide breaks off (R31; R19's extra cue word stays),
 *      a bracketed form of the one answer no second answer (R21).
 *   §5 SYS-6, the check prompt (`quiz-concept-item-check.prompt.ts`, DE and EN alike).
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 check 10's value words · §2 code's names cue · §3 a core recall's list section · §4 the solve patterns · §5 the check prompt

import type { ItemFact, ItemSet } from "../src/lib/quiz/team-items-reads";
import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import { setCueIssues } from "../src/lib/concepts/concept-item-checks";
import { asksNumbers } from "../src/lib/concepts/concept-item-drafts";
import { numberedFrame } from "../src/lib/concepts/concept-numbered-frame";
import { valueAsks } from "../src/lib/concepts/concept-set-cue-words";
import { KERN_CORE } from "../src/lib/concepts/concept-kern-handover";
import { CONCEPT_ITEM_CHECK } from "../src/lib/prompts/quiz-concept-item-check.prompt";
import { namesCueText, quickDrafts } from "../src/lib/team/team-item-drafts";
import { judgeSolve, planRejections, type Rejected } from "../src/lib/team/team-item-acceptance";
import { notePhrases, oneFactCue, outsideCoreList, truncatedLineOnly, type SolveFact } from "../src/lib/team/team-item-solve";
import { PAGES, SCALES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput, stored, targetsOf } from "./team-items-fixtures";

// §1 check 10's value words

/** A set cue spec of check 10 over plain labels. */
const spec = (count: number, labels: readonly string[], frame: readonly string[], o: { ordered?: boolean; complete?: boolean } = {}) =>
  ({ count, ordered: !!o.ordered, complete: o.complete ?? true, frame, members: labels.map((label) => ({ label })) });
const values = (text: string, s: ReturnType<typeof spec>) => setCueIssues(text, s).filter((i) => i.code === "set_values").map((i) => i.detail);
const LEVELS = spec(4, ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"], ["Skalenniveaus", "Skalenniveaus"]);
/** Statistik I p25: „Merkmale können von Person zu Person variieren (inter-individuell) oder innerhalb einer Person … (intra-individuell)“. */
const VARIATION = spec(2, ["inter-individuell", "intra-individuell"], ["Variation", "Variablen in der Psychologie"]);
/** Statistik I p22: „Ziele von Wissenschaft: Beschreiben Erklären Vorhersagen Verändern“ — members that are value words themselves. */
const AIMS = spec(4, ["Beschreiben", "Erklären", "Vorhersagen", "Verändern"], ["Ziele von Wissenschaft", "Ziele von Wissenschaft"]);
const CENTRAL = spec(3, ["Modus", "Median", "arithmetisches Mittel"], ["Lagemaße", "Lagemaße"]);
const QS_NAMES = spec(3, ["sequenzielle Quadratsumme", "hierarchische Quadratsumme", "partielle Quadratsumme"], ["3 Arten von Quadratsummen", "Quadratsummen"]);

console.log("§1 check 10's value words (SYS-1)");
check("run 9's R27 shape passes: an attribute of the names it asks is no values ask („… anhand ihrer beschreibenden Namen …“, „… beschreibenden Bezeichnungen“)",
  !values("Nenne die drei Arten von Quadratsummen anhand ihrer beschreibenden Namen (ohne Typenbezeichnungen).", QS_NAMES).length
  && !values("Nenne die drei Arten von Quadratsummen mit ihren beschreibenden Bezeichnungen.", QS_NAMES).length
  && valueAsks("Nenne die drei Arten von Quadratsummen anhand ihrer beschreibenden Namen.") === null);
check("Statistik I: „Nenne die vier Skalenniveaus von Merkmalen.“ passes without „Merkmal“ in the title; so do „… kann ein Merkmal haben?“, „… eines Merkmals.“",
  !values("Nenne die vier Skalenniveaus von Merkmalen.", LEVELS).length && !values("Welche vier Skalenniveaus kann ein Merkmal haben?", LEVELS).length
  && !values("Nenne die drei Lagemaße eines Merkmals.", CENTRAL).length);
check("Statistik I p25: the inter-/intra-individual list asked through its „Merkmale“ passes — a generic subject, a topic before a dash, a clause of its own",
  ["Auf welche zwei Arten können Merkmale variieren?", "Nenne die zwei Arten, wie Merkmale variieren können.", "Merkmale – auf welche zwei Arten können sie variieren?",
    "Wie können Merkmale variieren? Nenne die zwei Arten."].every((t) => !values(t, VARIATION).length));
check("…the class noun its count names, a names word and a title word pass („die drei Merkmale der …“, „Merkmalsnamen“, a list titled „Merkmale der Normalverteilung“)",
  valueAsks("Nenne die drei Merkmale der Normalverteilung.") === null && valueAsks("Nenne die zwei Merkmalsausprägungen einer dichotomen Variable.") === null
  && valueAsks("Welche drei Merkmale hat eine Normalverteilung?") === null && valueAsks("Nenne die vier Skalenniveaus mit ihren Merkmalsnamen.") === null
  && valueAsks("Nenne die Merkmale der Normalverteilung.", ["Merkmale der Normalverteilung"]) === null && valueAsks("Nenne die Merkmale der Normalverteilung.") === "merkmale");
check("the finite verb of the list asks names: „Welche drei Kennwerte beschreiben …?“, a relative clause on the list („…, die … beschreiben.“), English, „und“ inside a phrase",
  !values("Welche drei Kennwerte beschreiben die zentrale Tendenz?", CENTRAL).length && !values("Nenne die drei Kennwerte, die die zentrale Tendenz beschreiben.", CENTRAL).length
  && !values("Nenne die drei Lagemaße, die eine Verteilung beschreiben können.", CENTRAL).length
  && valueAsks("Which three measures describe the central tendency?") === null && valueAsks("Welche drei Modelle erklären die Varianzaufklärung?") === null
  && valueAsks("Welche drei Kennwerte von Lage und Streuung beschreiben eine Verteilung?") === null
  && valueAsks("Nenne die drei Kennwerte, die die Lage und die Streuung einer Verteilung beschreiben.") === null
  && valueAsks("Nenne die vier Ziele, mit denen die Psychologie Erleben und Verhalten beschreiben will.", ["Ziele von Wissenschaft"]) === null);
check("…an attribute, a noun of the verbs as the class, a negated word pass („der beschreibenden Statistik“, „Erklärungsansätze“, „ohne sie zu beschreiben“, „nicht beschreiben“)",
  valueAsks("Nenne die drei Kennwerte der beschreibenden Statistik.") === null && valueAsks("Nenne die drei Erklärungsansätze der Varianzanalyse.") === null
  && !values("Nenne die vier Skalenniveaus, ohne sie zu beschreiben.", LEVELS).length && !values("Nenne die vier Skalenniveaus – nicht beschreiben, nur nennen.", LEVELS).length
  && !values("Nenne die vier Ziele von Wissenschaft.", AIMS).length);
check("a real values ask still fails: an instruction (imperative, first word, coordinated, a „wie“ clause), the members' own noun, a noun added, the head of the ask",
  eq(values("Nenne die vier Skalenniveaus und beschreibe sie.", LEVELS), ["beschreibe"]) && eq(values("Beschreibe die vier Skalenniveaus.", LEVELS), ["beschreibe"])
  && eq(values("Die vier Skalenniveaus nennen und beschreiben.", LEVELS), ["beschreiben"]) && eq(values("Wie lassen sich die vier Skalenniveaus beschreiben?", LEVELS), ["beschreiben"])
  && eq(values("Welche vier Skalenniveaus gibt es und wie definiert man sie?", LEVELS), ["definiert"]) && eq(values("Nenne die vier Skalenniveaus, erkläre sie.", LEVELS), ["erklaere"])
  && eq(values("Nenne die drei Lagemaße mit ihren Werten.", CENTRAL), ["werten"]) && eq(values("Nenne die drei Lagemaße und ihre Merkmale.", CENTRAL), ["merkmale"])
  && eq(values("Nenne die drei Lagemaße samt Zahlenwert.", CENTRAL), ["zahlenwert"]) && eq(values("Nenne die drei Lagemaße und das typische Merkmal.", CENTRAL), ["merkmal"])
  && eq(values("Welche Merkmale haben die vier Skalenniveaus?", LEVELS), ["merkmale"]) && eq(values("Nenne die Merkmale der vier Skalenniveaus.", LEVELS), ["merkmale"])
  && eq(values("Welche vier Skalenniveaus gibt es und welche Merkmale haben sie?", LEVELS), ["merkmale"])
  && eq(values("Welche vier Skalenniveaus gibt es, und wie beschreibt man sie?", LEVELS), ["beschreibt"])
  && eq(values("Nenne die vier Skalenniveaus mit kurzer Beschreibung.", LEVELS), ["beschreibung"]) && valueAsks("Name the four levels and describe them.") === "describe"
  && valueAsks("Name the three measures and their values.") === "values");
check("…and the old pins hold: a member's number in the cue, the count, the order (check 10 unchanged beside the value words)",
  eq([...new Set(setCueIssues("Nenne die drei Skalenniveaus.", LEVELS).map((i) => i.code))], ["set_count"]) && eq(setCueIssues("Nenne die vier Skalenniveaus.", { ...LEVELS, ordered: true }).map((i) => i.code), ["set_order"])
  && eq(setCueIssues("Nenne die vier Stufen ab 30 %.", { count: 4, ordered: false, complete: true, members: [{ label: "A", value: "30 %" }, { label: "B" }, { label: "C" }, { label: "D" }] })
    .filter((i) => i.code === "set_values").map((i) => i.detail), ["30"]));
check("the names words moved with their rule: a numbered list's cue asking its numbers still fails, its names pass (`asksNumbers`)",
  asksNumbers("Nenne die drei Arten von Quadratsummen nach ihrer Typbezeichnung.", numberedFrame(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"])) === "Typbezeichnung"
  && asksNumbers("Wie heißen die Quadratsummen vom Typ I bis III?", numberedFrame(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"])) === null);

// §2 code's names cue

/** The numbered list „3 Arten von Quadratsummen“ (page 8) of a set-like Kern: its members are its only facts, none core. */
const qs = (n: string, value: string, pos: number) => fact(`F-qs-${pos}`, { conceptId: "C-qs", type: "classification", setId: "S-qs", pos, subject: `Typ-${n}-Quadratsumme`, relation: ":", value, page: 8 });
const QS = [qs("I", "sequenzielle Quadratsumme", 1), qs("II", "hierarchische Quadratsumme", 2), qs("III", "partielle Quadratsumme", 3)];
const QS_SET: ItemSet = { ...SCALES, id: "S-qs", conceptId: "C-qs", name: "3 Arten von Quadratsummen", ordered: false, size: 3, anchor: "Typ-I-Quadratsumme (sequenzielle Quadratsumme)", page: 8, members: QS };
const PAGE_8 = "Quadratsummen\nTyp-I-Quadratsumme (sequenzielle Quadratsumme)\nTyp-II-Quadratsumme (hierarchische Quadratsumme)\nTyp-III-Quadratsumme (partielle Quadratsumme)";
/** A list under a Kern with a core fact of its own (the fixtures' Standardabweichung). */
const SD_SET: ItemSet = { ...SCALES, id: "S-sdx", conceptId: "C-sd", name: "Streuungsmaße", ordered: false, size: 4, status: "complete" };
const C2 = ctxWith(QS, { pages: new Map([...PAGES, ["S1|8", PAGE_8]]) }, [QS_SET, SCALES, SD_SET], [...byConcept.values(), concept("C-qs", "Quadratsummen", { kern: true })]);
const redoOf = (setId: string) => [{ ref: setId, form: "set", text: "Nenne die drei Arten von Quadratsummen.", reason: "ambiguous: …" }];
const run = (text: string, setId = "S-qs", redo = true, ctx = C2, keyAlts?: string[]) =>
  quickDrafts({ cues: [{ ...cue("S1", "set", text), ...(keyAlts ? { keyAlts } : {}) }] }, quickInput({ setIds: [setId], ...(redo ? { redo: redoOf(setId) } : {}) }), { L1: "L1", S1: setId }, ctx);
// [P9h6, run-12 S2] the redos name the names: a framed cue without them gets code's names cue at draft time
const dead = run("Nenne die drei Arten von Quadratsummen mit ihren Namen und beschreibe sie.");
const names = dead.drafts.find((d) => d.draft.dedupeKey.endsWith(":names"));

console.log("§2 code's names cue (SYS-1, call 2)");
check("a set-like Kern's set row whose redo dies at code: code writes „Nenne die drei Arten von Quadratsummen mit ihren Namen.“ for the redo's check — passing code, its own dedupe key, no model or prompt, the list's recall",
  dead.drafts.length === 2 && !!dead.drafts[0].reasons.length && !!names && !names.reasons.length && names.draft.text === "Nenne die drei Arten von Quadratsummen mit ihren Namen."
  && names.draft.dedupeKey === "q:set:S-qs:T-q:names" && names.draft.servedModel === null && names.draft.promptKey === null && names.draft.family === "set_recall"
  && names.draft.secret.family === "set_recall" && names.draft.secret.members.length === 3 && eq(names.draft.targets.sets, ["S-qs"]), dead.drafts.map((d) => [d.draft.text, d.reasons]));
check("…said in one `KERN_CORE` line: the Kern, the redo's code reasons, code's cue",
  dead.warnings.filter((w) => w.startsWith(`${KERN_CORE}: „Quadratsummen“ — its set row's redo died at code (set_values: beschreibe)`) && w.includes("„Nenne die drei Arten von Quadratsummen mit ihren Namen.“")).length === 1, dead.warnings);
check("…never in a first round, never when the redo passes code, never for a list of no Kern or of a Kern with a core fact of its own",
  run("Nenne die drei Arten von Quadratsummen und beschreibe sie.", "S-qs", false).drafts.length === 1 && run("Wie heißen die drei Arten von Quadratsummen?").drafts.length === 1
  && run("Nenne die vier Skalenniveaus und beschreibe sie.", "S-sk").drafts.length === 1 && run("Nenne die vier Streuungsmaße und beschreibe sie.", "S-sdx").drafts.length === 1);
const altRun = run("Nenne die drei Arten von Quadratsummen mit ihren Namen und beschreibe sie.", "S-qs", true, C2, ["sequential sum of squares", "hierarchical sum of squares", "partial sum of squares"]);
check("…a redo's KEY_ALTs go along (`setDraft` reads them as for any cue): a different request language keeps them on the members",
  (() => { const c = ctxWith(QS, { language: "english", pages: new Map([...PAGES, ["S1|8", PAGE_8]]) }, [QS_SET], [...byConcept.values(), concept("C-qs", "Quadratsummen", { kern: true })]);
    const r = run("Name the three types of sums of squares by their names and describe them.", "S-qs", true, c, ["sequential sum of squares", "hierarchical sum of squares", "partial sum of squares"]);
    const n = r.drafts.find((d) => d.draft.dedupeKey.endsWith(":names"));
    return n?.draft.text === "Name the three Arten von Quadratsummen by their names." && n.draft.secret.family === "set_recall" && n.draft.secret.members.every((m) => !!m.keyAlt); })()
  && altRun.drafts.length === 2);
check("the text: „in der richtigen Reihenfolge“ for an ordered list, no count for an incomplete one, digits past twelve, English",
  namesCueText("Skalenniveaus", 4, true, "german") === "Nenne die vier Skalenniveaus in der richtigen Reihenfolge mit ihren Namen."
  && namesCueText("Ziele von Wissenschaft", null, false, "german") === "Nenne die Ziele von Wissenschaft mit ihren Namen."
  && namesCueText("Items", 14, false, "german") === "Nenne die 14 Items mit ihren Namen." && namesCueText("levels of measurement", 4, true, "english") === "Name the four levels of measurement in the right order by their names.");
const rejected = (dedupeKey: string): Rejected & { count: number } => ({ itemId: "I-n", dedupeKey, ref: "S-qs", form: "set", facts: QS.map((m) => m.id), text: "…", reason: "ambiguous: …", lectureId: "L1",
  role: "author_quick", authorTaskId: "T-redo", count: 1 });
const redoPlan = planRejections([rejected("q:set:S-qs:T-redo:names")], { key: "qa:redo:qa:F1-F9", priorityClass: 3, priority: 0 }, new Map());
check("…its rejection in the redo round marks the list unsuitable on its members, no second redo (`planRejections`)",
  !redoPlan.followUps.length && eq(redoPlan.unsuitable, QS.map((m) => ({ factId: m.id, form: "set" }))));

// §3 a core recall's list section

/** The Kern „Varianz“: two lines under its slide's „Definition“, one under „Folge“ — as the item reads attach their sections. */
const sec = (id: string, value: string, section: string | null, o: Partial<ItemFact> = {}): ItemFact & { section: string | null } =>
  ({ ...fact(id, { conceptId: "C-var", subject: "Varianz", relation: ":", value, page: 3, ...o }), section });
const D1 = sec("F-d1", "mittlere quadrierte Abweichung vom Mittelwert", "Definition"), D2 = sec("F-d2", "Quadrat der Standardabweichung", "Definition");
const FOLGE = sec("F-f1", "empfindlich gegenüber Ausreißern", "Folge", { type: "property", facet: "course" }), D3 = sec("F-d3", "Summe der Abweichungsquadrate durch n", "Definition");
const NOSEC = sec("F-x", "empfindlich gegenüber Ausreißern", null);
const VAR_FACTS = new Map<string, SolveFact>([D1, D2, FOLGE, D3, NOSEC].map((f) => [f.id, f]));
const coreItem = (form = "core") => stored("I-core", "forward_cue", { family: "forward_cue", elements: [D1, D2].map((f, i) => ({ id: `E${i + 1}`, text: f.text, factIds: [f.id], core: true, kind: "fact" as const })) },
  { form, text: "Varianz – wie lautet die Definition? Zwei Sätze.", conceptId: "C-var", targets: targetsOf({ facts: [D1.id, D2.id], cores: ["C-var"], primary: { kind: "core", id: "C-var" } }) });
const KM = { Q1: "I-core", F1: D1.id, F2: D2.id, F3: FOLGE.id, F4: D3.id, F5: NOSEC.id };
const res = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert und das Quadrat der Standardabweichung.",
  verdict: null, uses: ["F1", "F2"], operation: "recall", leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o });
const amb = (note: string, o: Partial<CheckResult> = {}, item = coreItem()) => judgeSolve(res({ ambiguous: { yes: true, note }, ...o }), item, KM, VAR_FACTS);

console.log("§3 a core recall's list section (SYS-3)");
check("run 9's R25/R33 shape goes live: USES cover both lines under „Definition“, the note's extra fact stands under „Folge“",
  amb("Neben den zwei Punkten der Definition (F1, F2) kann auch die Empfindlichkeit gegenüber Ausreißern (F3) als Definitionsbestandteil vertreten werden.").ok
  && outsideCoreList({ note: "Auch F3 gehört dazu.", uses: ["F1", "F2"] }, coreItem(), KM, VAR_FACTS));
check("…stays retired: a rival in the elements' own section (run 8's R16), an unknown section, USES missing an element, no extra fact cited, a quote nothing carries, a forward cue",
  !amb("Neben F1 und F2 nennt die Definition auch F4.").ok && !amb("Auch F5 ist eine vertretbare Antwort.").ok
  && !amb("Auch F3 ist eine vertretbare Antwort.", { uses: ["F1"] }).ok && !amb("Die zwei Punkte (F1, F2) lassen sich auch einzeln nennen.").ok
  && !amb("Auch F3 oder „die Streuung um den Median“ ist vertretbar.").ok && !amb("Auch F3 ist eine vertretbare Antwort.", {}, coreItem("forward")).ok
  && !outsideCoreList({ note: "Auch F3.", uses: ["F1", "F2"] }, coreItem(), KM, new Map([...VAR_FACTS, [D1.id, { ...D1, section: null }]])));
check("…a used fact restating an element covers it; the other flags still reject on their own",
  outsideCoreList({ note: "Auch F3.", uses: ["F2", "F6"] }, coreItem(), { ...KM, F6: "F-d1b" }, new Map([...VAR_FACTS, ["F-d1b", { ...D1, value: "mittlere quadrierte Abweichung vom Mittelwert (Varianz)" }]]))
  && !judgeSolve(res({ ambiguous: { yes: true, note: "Auch F3." }, leak: { yes: true, note: "x" } }), coreItem(), KM, VAR_FACTS).ok);

// §4 the solve patterns

/** Statistik I p25's text layer wraps „…, die Erleben und Verhalten ⏎ betreffen“: the fact's line breaks off as the slide prints it. */
const VARIABLE = fact("F-var-def", { conceptId: "C-vb", subject: "Variable", relation: ":", value: "Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten",
  anchor: "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten", page: 25 });
const SD_LINE = fact("F-sd-line", { conceptId: "C-sd", subject: "Standardabweichung", relation: ":", value: "misst die Streuung um den Mittelwert, berechnet als Wurzel der Varianz", page: 3 });
const fwd = (f: ItemFact, text: string, more: ItemFact[] = []) => stored(`I-${f.id}`, "forward_cue",
  { family: "forward_cue", elements: [f, ...more].map((x, i) => ({ id: `E${i + 1}`, text: x.text, factIds: [x.id], core: i === 0, kind: "fact" as const })) },
  { form: "forward", text, targets: targetsOf({ facts: [f.id, ...more.map((x) => x.id)], primary: { kind: "fact", id: f.id } }) });
const SOLVE = new Map<string, SolveFact>([VARIABLE, SD_LINE, D1, D2].map((f) => [f.id, f]));
const KM4 = { Q1: "I-x", F1: VARIABLE.id, F2: SD_LINE.id, F3: D1.id };
const solve = (item: ReturnType<typeof stored>, o: Partial<CheckResult>) => judgeSolve(res({ uses: ["F1", "F2", "F3"], answer: "…", ...o }), item, KM4, SOLVE);
const SD_CUE = fwd(SD_LINE, "Standardabweichung – was misst sie, und wie wird sie berechnet? Ein Satz.");

console.log("§4 the solve patterns (SYS-6)");
check("COMPOUND only across facts: two asks joined in a cue of one fact line are one task (R1, R2, R20, R21); two facts, or a cue joining nothing, keep the flag",
  oneFactCue(SD_CUE, { note: "zwei Aufgaben", uses: ["F2"] }, KM4) && solve(SD_CUE, { uses: ["F2"], compound: { yes: true, note: "Die Frage verlangt zwei Aufgaben: was sie misst und wie sie berechnet wird." } }).ok
  && !oneFactCue(fwd(SD_LINE, "Standardabweichung – was misst sie, und wie lautet die Varianz?", [D1]), { note: "", uses: ["F2"] }, KM4)
  && !oneFactCue(fwd(SD_LINE, "Standardabweichung – welche Rolle spielt sie?"), { note: "", uses: ["F2"] }, KM4)
  && !solve(fwd(SD_LINE, "Standardabweichung – welche Rolle spielt sie?"), { compound: { yes: true, note: "zwei Konzepte" } }).ok);
const VAR_CUE = fwd(VARIABLE, "Variable – wie ist sie definiert? Ein Satz.");
check("OFF_CONTEXT never for a line the slide breaks off: R31's note shape (the break quoted, the missing word offered „z. B.“ or „wie“) goes live — Statistik I p25's wrapped line",
  truncatedLineOnly("Der Text in F1 bricht nach „die Erleben und Verhalten“ grammatikalisch unvollständig ab; das Verb (z. B. „betreffen“) fehlt im CONTEXT.", VAR_CUE, KM4, SOLVE)
  && solve(VAR_CUE, { offContext: { yes: true, note: "In F1 bricht der Satz bei „Erleben und Verhalten“ ab (das Wort wie „betreffen“ fehlt im Kontext)." } }).ok);
check("…but R19's shape stays: a word of the cue the CONTEXT lacks beside the break, a quote that ends no line of the item, another fact cited, no break-off word",
  !truncatedLineOnly("In F1 bricht der Satz bei „Erleben und Verhalten“ ab, und die Einordnung als „Persönlichkeitsmerkmal“ steht nicht im Kontext.", VAR_CUE, KM4, SOLVE)
  && !truncatedLineOnly("In F1 bricht der Satz bei „Merkmalsausprägungen“ ab.", VAR_CUE, KM4, SOLVE) && !truncatedLineOnly("In F1 und F2 bricht der Satz bei „Erleben und Verhalten“ ab.", VAR_CUE, KM4, SOLVE)
  && truncatedLineOnly("F1 bricht bei „Erleben und Verhalten“ ab.", VAR_CUE, KM4, SOLVE)
  && !truncatedLineOnly("Der Begriff „Erleben und Verhalten“ fehlt im CONTEXT.", VAR_CUE, KM4, SOLVE));
const CELLS = fact("F-ex", { conceptId: "C-vb", subject: "Kontinuierliche Variablen", relation: "sind", value: "prinzipiell unendlich viele Ausprägungen (Alter, Intelligenz, Temperatur), die gemessen werden müssen", page: 26 });
const CELL_CUE = fwd(CELLS, "Kontinuierliche Variablen – welche Ausprägungen haben sie? Ein Satz.");
const KM5 = { Q1: "I-x", F1: CELLS.id, F2: SD_LINE.id };
check("a bracketed form of the one answer is no second answer (R21): the note's bracket inside the line goes live; a bracket of fact keys offers nothing; a bracket naming the outside stays",
  judgeSolve(res({ uses: ["F1"], answer: "…", ambiguous: { yes: true, note: "Es können entweder die Beispiele (Alter, Intelligenz, Temperatur) oder übergeordnet unendlich viele Ausprägungen genannt werden." } }), CELL_CUE, KM5,
    new Map<string, SolveFact>([[CELLS.id, CELLS], [SD_LINE.id, SD_LINE]])).ok
  && eq(notePhrases("Neben F1 (F2, F3) auch „Median“ (S. 4), (z. B. „120“) und (Alter, Intelligenz)"), ["Median", "120", "Alter, Intelligenz"])
  && !judgeSolve(res({ uses: ["F1"], answer: "…", ambiguous: { yes: true, note: "Auch die Streuung (Wurzel der Varianz) ist eine Antwort." } }), CELL_CUE, KM5,
    new Map<string, SolveFact>([[CELLS.id, CELLS], [SD_LINE.id, SD_LINE]])).ok);

// §5 the check prompt

console.log("§5 the check prompt (SYS-6)");
check("rule 3: two questions ONE fact line answers are one task; the old counted-parts sentence stays (DE, EN)",
  CONCEPT_ITEM_CHECK.de.includes("— ebenso zwei Fragen, die EINE Faktzeile beantwortet („Was misst sie, und wie wird sie berechnet?“).")
  && CONCEPT_ITEM_CHECK.en.includes("— and so do two questions ONE fact line answers (“What does it measure, and how is it computed?”).")
  && CONCEPT_ITEM_CHECK.de.includes("die mit ihrer Zahl die Teile EINER Aussage verlangt") && CONCEPT_ITEM_CHECK.en.includes("asks, with their number, for the parts of ONE statement")
  && CONCEPT_ITEM_CHECK.de.includes("„Was ist Blocking und wer zeigte es?“ (zwei Fakten) — COMPOUND yes.") && CONCEPT_ITEM_CHECK.en.includes("“What is blocking and who showed it?” (two facts) — COMPOUND yes."));
check("rule 4: a line the slide breaks off is its wording, no OFF_CONTEXT; rule 5: what the same fact says otherwise or more precisely is no second answer (DE, EN)",
  CONCEPT_ITEM_CHECK.de.includes("Bricht eine Faktzeile mitten im Satz ab, wie die Folie sie druckt, ist das ihr Wortlaut — ihr fehlendes Ende ist kein OFF_CONTEXT.")
  && CONCEPT_ITEM_CHECK.en.includes("When a fact line breaks off mid-sentence as the slide prints it, that is its wording — its missing end is no OFF_CONTEXT.")
  && CONCEPT_ITEM_CHECK.de.includes("Was derselbe Fakt in anderen Worten oder genauer sagt (etwa die Beispiele in seiner Klammer), ist keine zweite Antwort.")
  && CONCEPT_ITEM_CHECK.en.includes("What the same fact says in other words or more precisely (say the examples in its brackets) is no second answer."));

finish("test-team-items-p9h4.ts");
