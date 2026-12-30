// @suite teamitemsio
// Team engine — the P9h4 review's item-side fixes (FID-1/COR-2, COR-6, COR-1, FID-2, RT-2), pure; sixteenth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Errata from P9h4 (2026-10-04)“ › „Review fix round“; the binding scope of
 * „Orchestrator decisions on the ninth run (2026-10-03) …“, items 1, 3 and 5). Each fix holds on any lecture, so the pins are statistics.
 *   §1 FID-1 / COR-2: `team-item-solve.ts › oneFactCue` excuses a COMPOUND only when the check answered from the cue's one fact — its
 *      USES that fact alone, its note citing no other. `team-item-drafts.ts › factDraft` gives every element of a forward cue its one
 *      fact, so P9h4's element test excused every joined cue, the prompt's own „Was ist … und wer zeigte es?“ (zwei Fakten) too.
 *      COR-6: `› truncatedLineOnly` needs a break-off verb; „unvollständig“, „Fragment“ or "incomplete" alone keep an OFF_CONTEXT.
 *   §2 COR-1: `› outsideCoreList` never excuses a rival on the asked unit or SUBJECT — a definition, or a fact on an element's facet —
 *      in another section; run 9's R25/R33 extra (p49's „Folge“ line: property, course) stays outside the list.
 *   §3 FID-2: check 10's value nouns asked per member (`concept-set-cue-words.ts › nounAsks`: a distributive pronoun for the members,
 *      the singular „sein …“) fail as on 4e79305; a distributive as a noun's determiner asks nothing of the members.
 *   §4 RT-2: code's names cue that fails code itself (`team-item-drafts.ts › namesCueDraft`): no item, exactly one `KERN_CORE` line.
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 the solve flags · §2 a rival on the asked subject · §3 per-member value asks · §4 code's names cue failing

import type { ItemFact, ItemSet } from "../src/lib/quiz/team-items-reads";
import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import { setCueIssues } from "../src/lib/concepts/concept-item-checks";
import { valueAsks } from "../src/lib/concepts/concept-set-cue-words";
import { KERN_CORE } from "../src/lib/concepts/concept-kern-handover";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { judgeSolve } from "../src/lib/team/team-item-acceptance";
import { oneFactCue, outsideCoreList, truncatedLineOnly, type SolveFact } from "../src/lib/team/team-item-solve";
import { PAGES, SCALES, byConcept, check, concept, ctxWith, cue, eq, fact, finish, quickInput, stored, targetsOf } from "./team-items-fixtures";

const NO = { yes: false, note: "" };
const res = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "…", verdict: null, uses: ["F1"], operation: "recall", leak: NO, compound: NO,
  offContext: NO, ambiguous: NO, options: {}, ...o });
const fwd = (f: ItemFact, text: string) => stored(`I-${f.id}`, "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: f.text, factIds: [f.id], core: true, kind: "fact" }] },
  { form: "forward", text, targets: targetsOf({ facts: [f.id], primary: { kind: "fact", id: f.id } }) });

// §1 the solve flags

const DEF = fact("F-t-def", { conceptId: "C-t", subject: "t-Test", relation: ":", value: "prüft, ob sich zwei Mittelwerte unterscheiden", page: 3 });
const WHO = fact("F-t-who", { conceptId: "C-t", type: "attribution", facet: "authors", subject: "Gosset", relation: "entwickelte", value: "den t-Test", page: 4 });
const SDL = fact("F-sd-l", { conceptId: "C-sd", subject: "Standardabweichung", relation: ":", value: "misst die Streuung um den Mittelwert, berechnet als Wurzel der Varianz", page: 3 });
const VARD = fact("F-var-d", { conceptId: "C-var", subject: "Varianz", relation: ":", value: "mittlere quadrierte Abweichung vom Mittelwert", page: 3 });
/** Statistik I p25's wrapped line, as the slide breaks it off. */
const VARIABLE = fact("F-var-def", { conceptId: "C-vb", subject: "Variable", relation: ":", value: "Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten",
  anchor: "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten", page: 25 });
const CI = fact("F-ci", { conceptId: "C-ci", subject: "Kleine Stichproben", relation: "→", value: "breite Konfidenzintervalle", anchor: "Kleine Stichproben → breite Konfidenzintervalle", page: 7 });
const KM = { Q1: "I-x", F1: DEF.id, F2: WHO.id, F3: SDL.id, F4: VARD.id, F5: VARIABLE.id, F6: CI.id };
const FACTS = new Map<string, SolveFact>([DEF, WHO, SDL, VARD, VARIABLE, CI].map((f) => [f.id, f]));
const T_CUE = fwd(DEF, "t-Test – was prüft er und wer hat ihn entwickelt? Ein Satz."), SD_CUE = fwd(SDL, "Standardabweichung – was misst sie, und wie wird sie berechnet? Ein Satz.");
const compound = (note: string, uses: string[]) => res({ uses, compound: { yes: true, note } });

console.log("§1 the solve flags (FID-1 / COR-2, COR-6)");
const TWO_NOTE = "Zwei Fakten: was er prüft (F1) und wer ihn entwickelte (F2).", twoFacts = compound(TWO_NOTE, ["F1", "F2"]);
check("COMPOUND across two facts stays: the t-Test cue answered from F1 and F2 (the prompt's „Was ist Blocking und wer zeigte es?“, zwei Fakten) — P9h4 excused it",
  !oneFactCue(T_CUE, { note: TWO_NOTE, uses: twoFacts.uses }, KM) && /^compound: Zwei Fakten/.test(judgeSolve(twoFacts, T_CUE, KM, FACTS).reason ?? ""),
  judgeSolve(twoFacts, T_CUE, KM, FACTS));
check("…so does a note citing another fact while the solver used the cue's own (the SD cue's second ask the Varianz, F4), and USES naming no fact or a key the call never showed",
  !judgeSolve(compound("Zwei Konzepte: was die Standardabweichung misst und wie die Varianz (F4) definiert ist.", ["F3"]), SD_CUE, KM, FACTS).ok
  && !oneFactCue(SD_CUE, { note: "zwei Aufgaben", uses: [] }, KM) && !oneFactCue(SD_CUE, { note: "zwei Aufgaben", uses: ["F9"] }, KM));
check("run 9's shape goes live: two asks of one line, USES its one fact, the note citing none (R1, R2, R20, R21 used F11, F12, F11, F7)",
  oneFactCue(SD_CUE, { note: "Die Frage verlangt zwei Aufgaben: was sie misst und wie sie berechnet wird.", uses: ["F3"] }, KM)
  && judgeSolve(compound("Die Frage verlangt zwei Aufgaben: was sie misst und wie sie berechnet wird.", ["F3"]), SD_CUE, KM, FACTS).ok);
const CI_CUE = fwd(CI, "Kleine Stichproben – warum führen sie zu breiten Konfidenzintervallen? Ein Satz.");
const incomplete = ["CONTEXT nennt nur das Ergebnis „breite Konfidenzintervalle“ (F6); den Grund nennt er nicht, eine Antwort bliebe unvollständig.",
  "F6 nennt nur „breite Konfidenzintervalle“; das Warum ist ein Fragment, das CONTEXT nicht trägt.", "F6 only gives „breite Konfidenzintervalle“; any answer would stay incomplete."];
check("OFF_CONTEXT needs a break-off verb: a complete line's end quoted beside „unvollständig“, „Fragment“ or “incomplete” keeps the flag",
  incomplete.every((note) => !truncatedLineOnly(note, CI_CUE, KM, FACTS) && !judgeSolve(res({ uses: ["F6"], offContext: { yes: true, note } }), CI_CUE, KM, FACTS).ok));
const VAR_CUE = fwd(VARIABLE, "Variable – wie ist sie definiert? Ein Satz.");
check("…„bricht … ab“, „abgeschnitten“, „abgebrochen“, “breaks off” and “cut off” still name the break of Statistik I's p25 line",
  ["F5 bricht nach „die Erleben und Verhalten“ ab.", "Der Satz in F5 ist nach „Erleben und Verhalten“ abgeschnitten.", "F5 endet abgebrochen bei „Erleben und Verhalten“.",
    "F5 breaks off after „die Erleben und Verhalten“.", "The line F5 is cut off at „Erleben und Verhalten“."].every((note) => truncatedLineOnly(note, VAR_CUE, KM, FACTS)));

// §2 a rival on the asked subject

/** The Kern „Varianz“ as the item reads attach their sections: two definition lines under „Definition“. */
const sec = (id: string, value: string, section: string, o: Partial<ItemFact> = {}): ItemFact & { section: string } =>
  ({ ...fact(id, { conceptId: "C-var", subject: "Varianz", relation: ":", value, page: 3, ...o }), section });
const D1 = sec("F-d1", "mittlere quadrierte Abweichung vom Mittelwert", "Definition"), D2 = sec("F-d2", "Quadrat der Standardabweichung", "Definition");
const RIVAL = sec("F-r", "Summe der quadrierten Abweichungen geteilt durch n − 1", "Streuungsmaße im Überblick", { page: 9 });
const FOLGE = sec("F-f", "empfindlich gegenüber Ausreißern", "Folge", { type: "property", facet: "course" });
const ON_FACET = sec("F-df", "beschreibt die Streuung um den Mittelwert", "Interpretation", { type: "property" });
const OTHER = sec("F-o", "Varianz der Gruppenmittelwerte", "Varianzanalyse", { conceptId: "C-anova", subject: "Effektvarianz", page: 12 });
const V_FACTS = new Map<string, SolveFact>([D1, D2, RIVAL, FOLGE, ON_FACET, OTHER].map((f) => [f.id, f]));
const CORE = stored("I-core", "forward_cue", { family: "forward_cue", elements: [D1, D2].map((f, i) => ({ id: `E${i + 1}`, text: f.text, factIds: [f.id], core: true, kind: "fact" as const })) },
  { form: "core", text: "Varianz – wie lautet die Definition? Zwei Sätze.", conceptId: "C-var", targets: targetsOf({ facts: [D1.id, D2.id], cores: ["C-var"], primary: { kind: "core", id: "C-var" } }) });
const VKM = { Q1: "I-core", F1: D1.id, F2: D2.id, F3: RIVAL.id, F4: FOLGE.id, F5: ON_FACET.id, F6: OTHER.id };
const outside = (f: string) => outsideCoreList({ note: `Neben F1 und F2 ist auch ${f} eine vertretbare Antwort.`, uses: ["F1", "F2"] }, CORE, VKM, V_FACTS);

console.log("§2 a rival on the asked subject (COR-1)");
check("a second definition of „Varianz“ on another slide stays retired (P9h4 excused it: another section), so does a fact on the elements' facet",
  !outside("F3") && !outside("F5") && !judgeSolve(res({ uses: ["F1", "F2"], ambiguous: { yes: true, note: "F3 gibt eine zweite Definition der Varianz (Division durch n − 1)." } }), CORE, VKM, V_FACTS).ok);
check("…R25's shape stays live (the „Folge“ line: property, course), and another unit's definition under another SUBJECT is no rival on the asked one",
  outside("F4") && outside("F6") && judgeSolve(res({ uses: ["F1", "F2"], ambiguous: { yes: true, note: "Auch die Empfindlichkeit gegenüber Ausreißern (F4) wäre vertretbar." } }), CORE, VKM, V_FACTS).ok);

// §3 per-member value asks

const spec = (count: number, labels: readonly string[], frame: readonly string[]) => ({ count, ordered: false, complete: true, frame, members: labels.map((label) => ({ label })) });
const values = (text: string, s: ReturnType<typeof spec>) => setCueIssues(text, s).filter((i) => i.code === "set_values").map((i) => i.detail);
const LEVELS = spec(4, ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"], ["Skalenniveaus", "Skalenniveaus"]);
const CENTRAL = spec(3, ["Modus", "Median", "arithmetisches Mittel"], ["Lagemaße", "Lagemaße"]);

console.log("§3 per-member value asks (FID-2)");
check("a value noun each member gets fails (4e79305 failed these; P9h4's first rule passed them): „für jedes der vier …“, „zu jedem ein …“, „Ordne jedem …“",
  ["Nenne für jedes der vier Skalenniveaus ein Merkmal.", "Nenne die vier Skalenniveaus und gib zu jedem ein Merkmal an.", "Welche vier Skalenniveaus gibt es? Nenne zu jedem ein Merkmal.",
    "Ordne jedem der vier Skalenniveaus ein Merkmal zu.", "Nenne die vier Skalenniveaus und für jedes ein typisches Merkmal."].every((t) => eq(values(t, LEVELS), ["merkmal"])));
check("…„für jedes seinen Wert“, „für jedes den Wert“, „berechne für jedes den Wert“; English “for every level”",
  ["Nenne die drei Lagemaße und gib für jedes seinen Wert an.", "Nenne die drei Lagemaße und für jedes den Wert in den Daten.", "Nenne die drei Lagemaße und berechne für jedes den Wert."]
    .every((t) => eq(values(t, CENTRAL), ["wert"])) && valueAsks("Name the four levels of measurement and give one feature for every level.", ["levels of measurement"]) === "feature");
check("a distributive as a noun's determiner asks nothing of the members („für jedes Merkmal“, „in jeder Studie“); the names cues still pass",
  !values("Nenne für jedes Merkmal die drei Lagemaße.", CENTRAL).length && !values("Nenne die drei Lagemaße, die für jedes Merkmal berechnet werden können.", CENTRAL).length
  && !values("Nenne die vier Skalenniveaus von Merkmalen in jeder Studie.", LEVELS).length && !values("Nenne die vier Skalenniveaus von Merkmalen.", LEVELS).length);

// §4 code's names cue failing

/** The numbered list of a set-like Kern named by its first member's line (`concept-set-name.ts › printedSetName`'s fallback). */
const qs = (n: string, value: string, pos: number) => fact(`F-qs-${pos}`, { conceptId: "C-qs", type: "classification", setId: "S-qs", pos, subject: `Typ-${n}-Quadratsumme`, relation: ":", value, page: 8 });
const QS = [qs("I", "sequenzielle Quadratsumme", 1), qs("II", "hierarchische Quadratsumme", 2), qs("III", "partielle Quadratsumme", 3)];
const QS_SET: ItemSet = { ...SCALES, id: "S-qs", conceptId: "C-qs", name: "Typ-I-Quadratsumme (sequenzielle Quadratsumme)", ordered: false, size: 3, anchor: QS[0].subject, page: 8, members: QS };
const PAGE_8 = "Quadratsummen\nTyp-I-Quadratsumme (sequenzielle Quadratsumme)\nTyp-II-Quadratsumme (hierarchische Quadratsumme)\nTyp-III-Quadratsumme (partielle Quadratsumme)";
const C2 = ctxWith(QS, { pages: new Map([...PAGES, ["S1|8", PAGE_8]]) }, [QS_SET, SCALES], [...byConcept.values(), concept("C-qs", "Quadratsummen", { kern: true })]);
const dead = quickDrafts({ cues: [cue("S1", "set", "Nenne die drei Arten von Quadratsummen und beschreibe sie.")] },
  quickInput({ setIds: ["S-qs"], redo: [{ ref: "S-qs", form: "set", text: "Nenne die drei Arten von Quadratsummen.", reason: "ambiguous: …" }] }), { L1: "L1", S1: "S-qs" }, C2);

console.log("§4 code's names cue failing code (RT-2)");
check("its cue „Nenne die drei Typ-I-Quadratsumme (sequenzielle Quadratsumme) mit ihren Namen.“ fails code: no `:names` draft, one „… fails too (answer_in_cue …): no item“ line",
  !dead.drafts.some((d) => d.draft.dedupeKey.endsWith(":names")) && dead.drafts.length === 1
  && dead.warnings.filter((w) => w.startsWith(`${KERN_CORE}: „Quadratsummen“ — its set row's redo died at code`) && /fails too \(answer_in_cue: [^)]*\): no item$/.test(w)).length === 1,
  [dead.drafts.map((d) => [d.draft.dedupeKey, d.reasons]), dead.warnings]);

finish("test-team-items-p9h4r.ts");
