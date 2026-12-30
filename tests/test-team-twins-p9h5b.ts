// @suite teamitemsio
// Team engine — P9h5 part B's twins-check slot (X5, X13, SYS10-12), pure; statistics only (root rule 12). No model, no database.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — eleventh live run …“ X5, X13; „Real-run findings — tenth
 * live run …“ SYS10-12; the binding scope „Orchestrator decisions on the eleventh run …“). Each rule holds on any lecture, so the pins are
 * statistics; each pin sits beside its still-refused counterpart.
 *   §1 X5, one term under two names (`concept-twin-names.ts › sameTermNames`, `› codeOf`): an alias list's part, a numeral as its number
 *      word, one inflection, a CODE-Head name as its CODE — never containment, never a shared stem (run 11: „DSM-5-System“ / „DSM-5“ yes;
 *      „Konversionsmodell“ / „Konversionsmodell nach Thure von Uexküll“ and Ausschlussdiagnostik / Ausschlussverfahren no).
 *   §2 X5, twin units (`› labelListsOf`, `› twinUnitsOf`): ≥ 3 shared labels (a set's members, a VALUE's comma items) or one term's names;
 *      run 11's „Holy Seven“ (set) and „Holy 7 nach Alexander“ (one VALUE) — two shared labels make none.
 *   §3 X5, the Reader join (`concept-reader-join.ts › reduceReader`, `concept-reader-upload.ts › termTwinOf`): two parts' units anchored on
 *      one quote or named as one term join (the Kern's place and name, warned); other anchors, one part's two units, an overview line and a
 *      trusted-skip page never.
 *   §4 X5, the item side (`concept-twin-names.ts › twinClassTerms` into `team-item-reducers.ts › reduceCheck`'s classes, read by
 *      `team-item-acceptance.ts › judgeCandidates`; `team-item-keys.ts › unitTermOwners`): the twin and an alias-list term keep a cue live
 *      (run 11's R1, R15, R10), a rival sharing two labels still retires it.
 *   §5 X13 (`team-item-solve.ts › notePhrases`, `› insideCoreElement`, `› sameAnswerInside`, `team-item-same-answer.ts › ownLine`): a
 *      bracket „(oder …)“ offers the phrase before it too; a set member is read as its own line, never its „Set · “ head (run 11's L15, L44).
 *   §6 SYS10-12 (`team-item-acceptance.ts › judgeSolve`, `team-item-same-answer.ts › oneTaskForm`, `team-item-solve.ts › ownPartsOnly`): a
 *      list recall's COMPOUND and a study brief's AMBIGUOUS between its own parts are no reason (run 10's R16, R13); a forward cue's
 *      COMPOUND across two facts still is.
 *   §7 X1, the integrator's wiring (`team-item-acceptance.ts › judgeSolve` passes `MatchContext.ownUnit`, as the student's
 *      `concept-attempt-grade.ts › gradeAnswer` does): the solver's own-unit name solves a reverse key (run 11's L19 shape).
 */
// SECTIONS (grep "^// §"):
//   §1 one term, two names · §2 twin units · §3 the Reader join · §4 the item side · §5 the bracket and the member's line · §6 one task
//   §7 the solve check's own unit

import type { KnowledgePage, ReaderPart, ReaderReply, ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import type { ItemFact } from "../src/lib/quiz/team-items-reads";
import type { ModuleLexicon } from "../src/lib/concepts/concept-item-types";
import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import { reduceReader, unitNameKey } from "../src/lib/concepts/concept-reader-join";
import { aliasParts, codeOf, labelListsOf, plainNameKey, sameTermNames, twinClassTerms, twinUnitsFrom, twinUnitsOf, type TwinUnit } from "../src/lib/concepts/concept-twin-names";
import { unitTermOwners } from "../src/lib/team/team-item-keys";
import { ambiguityInside, judgeCandidates, judgeSolve, keyClassTerms } from "../src/lib/team/team-item-acceptance";
import { notePhrases, sameAnswerInside, type SolveFact } from "../src/lib/team/team-item-solve";
import { oneTaskForm, ownLine } from "../src/lib/team/team-item-same-answer";
import { DES, DES2, RES, check, eq, fact, finish, stored, targetsOf, term } from "./team-items-fixtures";

// §1 one term, two names

console.log("§1 one term, two names (X5: sameTermNames, codeOf)");
const both = (a: string, b: string) => sameTermNames(a, b, unitNameKey) && sameTermNames(b, a, plainNameKey);
const neither = (a: string, b: string) => !sameTermNames(a, b, unitNameKey) && !sameTermNames(a, b, plainNameKey);
check("a numeral as its number word: „Zwei-Stichproben-t-Test“ = „2-Stichproben-t-Test“; „3-Stichproben-t-Test“ is another test",
  both("Zwei-Stichproben-t-Test", "2-Stichproben-t-Test") && neither("Zwei-Stichproben-t-Test", "3-Stichproben-t-Test"));
check("one inflection per word: „Varianzanalysen“ = „Varianzanalyse“, „Lineare Regressionen“ = „Lineare Regression“; „Kovarianzanalyse“ is another",
  both("Varianzanalysen", "Varianzanalyse") && both("Lineare Regressionen", "Lineare Regression") && neither("Varianzanalyse", "Kovarianzanalyse"));
check("an alias list's part: „Varianzanalyse/ ANOVA“ = „ANOVA“ (and = „Varianzanalyse“); „ANCOVA“ is none of its parts",
  both("Varianzanalyse/ ANOVA", "ANOVA") && both("Varianzanalyse/ANOVA", "Varianzanalyse") && neither("Varianzanalyse/ ANOVA", "ANCOVA"));
check("…a unit's slash is no alias list („Punkte/h“, „mmol/l“ stay one name; run 7's „Viruslast < 50 Kopien/ml“), an acronym part is („SD/ Standardabweichung“)",
  eq(aliasParts("Punkte/h"), ["Punkte/h"]) && eq(aliasParts("mmol/l"), ["mmol/l"]) && eq(aliasParts("SD/ Standardabweichung"), ["SD", "Standardabweichung"])
  && neither("Punkte/h", "Punkte"));
check("a CODE-Head name is its CODE: „ISO-3534-Norm“ = „ISO-3534“, „DIN-V“ = „DIN-5“ (the Roman spelling); „ISO-3535“, „ISO-3534-Teil“ are not",
  both("ISO-3534-Norm", "ISO-3534") && both("DIN-V", "DIN-5") && neither("ISO-3534-Norm", "ISO-3535") && neither("ISO-3534-Norm", "ISO-3534-Teil"));
check("codeOf: the contract's spellings (point = comma, an optional hyphen), a CODE-Head; a bracket or a lower-case word is no code",
  eq(codeOf("ISO-3534 (Teil 1)"), null) && eq(codeOf("Iso-3534"), null) && eq(codeOf("Varianzanalyse"), null)
  && codeOf("K12,5")?.code === codeOf("K12.5")?.code && codeOf("ISO3534")?.code === codeOf("ISO-3534")?.code && codeOf("ISO-3534-Norm")?.bare === false);
check("never containment, never a shared stem: „Konfidenzintervall“ ≠ „Konfidenzintervall nach Neyman“, „Mittelwert“ ≠ „Mittelwertvergleich“",
  neither("Konfidenzintervall", "Konfidenzintervall nach Neyman") && neither("Mittelwert", "Mittelwertvergleich") && neither("t-Test", "t-Test nach Welch"));

// §2 twin units

console.log("§2 twin units (X5: labelListsOf, twinUnitsOf)");
const mem = (id: string, unit: string, setId: string, subject: string, value: string) => fact(id, { conceptId: unit, setId, type: "classification", subject, relation: ":", value });
const LAGE = [mem("F-l1", "C-lage", "S-lage", "Median", "mittlerer Wert der geordneten Reihe"), mem("F-l2", "C-lage", "S-lage", "Modus", "häufigster Wert"),
  mem("F-l3", "C-lage", "S-lage", "Mittelwert", "Summe durch Anzahl")];
const OVERVIEW = fact("F-zt", { conceptId: "C-zt", subject: "Maße der zentralen Tendenz", relation: ":", value: "Median, Modus, Mittelwert (arithmetisch)" });
const SPREAD = fact("F-st", { conceptId: "C-kw", subject: "Kennwerte der Klausur", relation: ":", value: "Median, Modus, Varianz, Spannweite" });
const UNITS: TwinUnit[] = twinUnitsFrom([term("concept:C-lage", "concept", "C-lage", "Lagemaße"), term("concept:C-zt", "concept", "C-zt", "Maße der zentralen Tendenz"),
  term("concept:C-kw", "concept", "C-kw", "Kennwerte der Klausur"), term("concept:C-va", "concept", "C-va", "Varianzanalysen"), term("concept:C-va2", "concept", "C-va2", "Varianzanalyse")],
[...LAGE, OVERVIEW, SPREAD]);
const unitOf = (id: string) => UNITS.find((u) => u.id === id) as TwinUnit;
check("a set's member labels and a VALUE's ≥ 3 comma items, brackets out, are label lists; a two-item VALUE is none",
  eq(labelListsOf(LAGE), [["Median", "Modus", "Mittelwert"]]) && eq(labelListsOf([OVERVIEW]), [["Median", "Modus", "Mittelwert"]])
  && eq(labelListsOf([fact("F-2", { value: "Median, Modus" })]), []));
check("two units listing „Median, Modus, Mittelwert“ are twins (a set beside one VALUE, run 11's Holy Seven / Holy 7 nach Alexander)",
  eq(twinUnitsOf(unitOf("C-lage"), UNITS, plainNameKey), ["C-zt"]) && twinUnitsOf(unitOf("C-zt"), UNITS, plainNameKey).includes("C-lage"));
check("…two shared labels make no twin („Median, Modus, Varianz, Spannweite“), one term's two names do („Varianzanalysen“ / „Varianzanalyse“)",
  !twinUnitsOf(unitOf("C-kw"), UNITS, plainNameKey).length && eq(twinUnitsOf(unitOf("C-va"), UNITS, plainNameKey), ["C-va2"]));

// §3 the Reader join

console.log("§3 the Reader join (X5: reduceReader, termTwinOf)");
const page = (n: number, title: string, text: string): KnowledgePage => ({ sourceId: "S1", page: n, title, text, tableText: "", figureHeavy: false, textless: false,
  words: text.split(/\s+/).filter(Boolean).length });
const LINE = "Median, Modus und arithmetisches Mittel beschreiben die Lage einer Verteilung.";
const OUTLINE = "Maße der Lage: Median, Modus und Mittelwert";
const PAGES: KnowledgePage[] = [
  page(1, "Deskriptive Statistik", "Vorlesung 2 im Wintersemester"), page(2, "Gliederung", "Lagemaße\nStreuungsmaße\nNormen"),
  page(3, "Lagemaße", `${LINE}\nDer Median ist robust gegen Ausreißer.\nDer Mittelwert ist es nicht.`),
  page(4, "Überblick", `${OUTLINE}\nMaße der Streuung\nVarianz und Spannweite messen die Streuung.`),
  page(5, "ISO-3534-Norm", "Die ISO-3534-Norm legt die Begriffe der Statistik fest.\nSie gilt international."),
  page(6, "Begriffe", "ISO-3534 definiert Stichprobe, Merkmal und Kennwert.\nDie Norm hat mehrere Teile."),
  page(7, "Streuungsmaße", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\nSie wird quadriert angegeben."),
  page(8, "Spannweite", "Die Spannweite ist die Differenz zwischen Maximum und Minimum.\nSie reagiert stark auf Ausreißer."),
  page(9, "Quartile", "Quartile teilen die geordneten Werte in vier Teile.\nDer Interquartilsabstand ist robust."),
  page(10, "Zusammenfassung", `${LINE}\nDie Streuung ergänzt die Lage.`),
  page(11, "Boxplot", "Der Boxplot zeigt Median und Quartile.\nAusreißer stehen als Punkte."),
];
const unit = (key: string, name: string, pages: string, anchor: string, o: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
  key, topic: "T1", name, kind: "Construct", kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages, anchor, emphasis: "-",
  dependsOn: [], confusableWith: [], existing: "-", ...o,
});
const reply = (units: ReaderUnitReply[], skip = "-"): ReaderReply => ({
  map: { materialLanguage: "Deutsch", discipline: "Statistics", subfield: "Deskriptive Statistik", moduleFit: "ja", notation: "-", argument: "-", skip },
  topics: [{ key: "T1", title: "Lage und Streuung", summary: "Kennwerte einer Verteilung." }], units, figures: [], hints: [], lastPageRead: null,
});
const join = (u0: ReaderUnitReply[], u1: ReaderUnitReply[], skip0 = "-") => reduceReader([
  { key: "reader:0", sourceId: "S1", pages: [1, 6], reply: reply(u0, skip0) } as ReaderPart, { key: "reader:1", sourceId: "S1", pages: [6, 11], reply: reply(u1) } as ReaderPart,
], { pages: PAGES, kernCap: 2, lectureTitle: "Deskriptive Statistik" });
const FILL0 = unit("U9", "Streuungsmaße", "7", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.");
const FILL1 = unit("U9", "Spannweite", "8", "Die Spannweite ist die Differenz zwischen Maximum und Minimum.");
const anchored = join([unit("U1", "Lagemaße im Überblick", "3", LINE), FILL0],
  [unit("U1", "Maße der zentralen Tendenz", "10", LINE, { kern: "ja — die Lage einer Verteilung", tier: "T1" }), FILL1]);
const one = anchored.units.filter((u) => u.name === "Maße der zentralen Tendenz" || u.name === "Lagemaße im Überblick");
check("two parts' units on one anchor quote join: the Kern's name and place (p10), Kern, T1; warned; the bench names the one unit",
  one.length === 1 && one[0].name === "Maße der zentralen Tendenz" && one[0].pageFrom === 10 && one[0].pageTo === 10 && one[0].kern && one[0].tier === "T1"
  && anchored.warnings.some((w) => /joins Lagemaße im Überblick: one concept \(one anchor\)/.test(w)) && anchored.warnings.some((w) => /kept 10–10/.test(w))
  && eq(anchored.kernBench.find((b) => b.part === "reader:1")?.handles, [one[0].handle]), { units: anchored.units.map((u) => [u.handle, u.name, u.pageFrom]), w: anchored.warnings });
const named = join([unit("U1", "Lagemaße", "3", LINE), FILL0], [unit("U1", "Lagemaße", "10", LINE, { kern: "ja", tier: "T1" }), FILL1]);
check("[P9h5 review, FID-3] …and keeps the twin's far range too (`alsoPages` p3: its builders and the coverage read it), warned; [P9h6, run-12 S5] a name join far apart too",
  eq(one[0].alsoPages, [{ from: 3, to: 3 }]) && anchored.warnings.some((w) => /kept 10–10, its twin's 3–3 too/.test(w))
  && eq(named.units.find((u) => u.name === "Lagemaße")?.alsoPages, [{ from: 3, to: 3 }]) && named.warnings.some((w) => /kept 10–10, 3–3 too/.test(w)), one[0].alsoPages);
const other = join([unit("U1", "Lagemaße im Überblick", "3", LINE), FILL0], [unit("U1", "Maße der zentralen Tendenz", "10", "Die Streuung ergänzt die Lage.", { kern: "ja", tier: "T1" }), FILL1]);
check("…other anchors keep two units (a name the other contains joins nothing either)", other.units.length === 4 && !other.warnings.some((w) => /one concept/.test(w)));
const ownPart = join([unit("U1", "Lagemaße im Überblick", "3", LINE), unit("U2", "Maße der zentralen Tendenz", "3", LINE)], [FILL1]);
check("…one part's two units on one anchor are never joined (the Reader told them apart)", ownPart.units.length === 3 && !ownPart.warnings.some((w) => /one concept/.test(w)));
const coded = join([unit("U1", "ISO-3534-Norm", "5", "Die ISO-3534-Norm legt die Begriffe der Statistik fest."), FILL0],
  [unit("U1", "ISO-3534", "6", "ISO-3534 definiert Stichprobe, Merkmal und Kennwert."), FILL1]);
const iso = coded.units.filter((u) => /ISO-3534/.test(u.name));
check("a CODE-Head name and its CODE in two parts are one unit (neither a Kern: the earlier part's name, the touching pages united)",
  iso.length === 1 && iso[0].name === "ISO-3534-Norm" && iso[0].pageFrom === 5 && iso[0].pageTo === 6 && coded.warnings.some((w) => /one concept \(one term\)/.test(w)), iso);
const outline = join([unit("U1", "Lagemaße", "4", OUTLINE), FILL0], [unit("U1", "Maße der Lage", "4", OUTLINE), FILL1]);
const skipped = join([unit("U1", "Gliederung der Lagemaße", "2", "Lagemaße Streuungsmaße Normen"), FILL0], [unit("U1", "Themen", "2", "Lagemaße Streuungsmaße Normen"), FILL1], "S. 2: Gliederung");
check("…never an overview line (an outline line „Maße der Lage: …“ beside „Maße der Streuung“) nor a trusted-skip page",
  outline.units.length === 4 && skipped.units.length === 4 && ![...outline.warnings, ...skipped.warnings].some((w) => /one concept/.test(w)));

// §4 the item side

console.log("§4 the item side (X5: twinClassTerms in reduceCheck's classes, unitTermOwners)");
const TERMS = [term("concept:C-lage", "concept", "C-lage", "Lagemaße"), term("concept:C-zt", "concept", "C-zt", "Maße der zentralen Tendenz"),
  term("concept:C-kw", "concept", "C-kw", "Kennwerte der Klausur"), term("fact:F-zt", "fact", "F-zt", "Maße der zentralen Tendenz"),
  term("concept:C-md", "concept", "C-md", "Median"), term("fact:F-zw", "fact", "F-zw", "Zentralwert"), term("member:F-l9", "set_member", "F-l9", "Median/ Zentralwert"),
  term("member:F-l2", "set_member", "F-l2", "Modus")];
const LEX = { moduleCode: "M2", terms: TERMS };
const ZT_KEY = { label: "Maße der zentralen Tendenz", ownerId: "F-zt", slotType: "term" as const, accept: [{ form: "Maße der zentralen Tendenz", origin: "key" as const }], pending: [] };
const ZW_KEY = { label: "Zentralwert", ownerId: "F-zw", slotType: "term" as const, accept: [{ form: "Zentralwert", origin: "key" as const }], pending: [] };
const zt = stored("I-zt", "reverse_cue", { family: "reverse_cue", key: ZT_KEY }, { conceptId: "C-zt", text: "Wie heißen Median, Modus und Mittelwert zusammen?" });
const zw = stored("I-zw", "reverse_cue", { family: "reverse_cue", key: ZW_KEY }, { conceptId: "C-md", text: "Wie heißt der Wert, der die geordnete Reihe halbiert?" });
const labels = new Map(TERMS.map((t) => [t.id, t.label]));
/** `team-item-reducers.ts › reduceCheck`'s classes: `keyClassTerms` and the twin and alias-list terms (`twinClassTerms`, the plain name key). */
const classesOf = (item: typeof zt, key: typeof ZT_KEY) => new Set([...keyClassTerms(key.label, item.conceptId, TERMS, new Map()), ...twinClassTerms(key, item.conceptId, TERMS, UNITS, plainNameKey)]);
const fits = (fitsKeys: string[]) => ({ key: "Q1", fits: fitsKeys, why: "", answer: "", verdict: null, uses: [], operation: null, leak: null, compound: null,
  offContext: null, ambiguous: null, options: {} }) as CheckResult;
const ZKM = { Q1: "I-zt", "key:F-zt": "N1", N1: "fact:F-zt", N2: "concept:C-lage", N3: "concept:C-kw" };
const cand = (item: typeof zt, key: typeof ZT_KEY, f: string[], km: Record<string, string>, classes = classesOf(item, key)) =>
  judgeCandidates(fits(f), item, km, (id) => labels.get(id), { purpose: "draft", lexicon: LEX, classes });
check("the twin unit is a class of the key: „fits: also Lagemaße“ keeps the cue live (run 11's R1, R15) — without the twin terms it retires",
  classesOf(zt, ZT_KEY).has("concept:C-lage") && cand(zt, ZT_KEY, ["N1", "N2"], ZKM).ok
  && cand(zt, ZT_KEY, ["N1", "N2"], ZKM, new Set(keyClassTerms(ZT_KEY.label, zt.conceptId, TERMS, new Map()))).reason === "fits: also Lagemaße");
check("…a rival sharing two labels („Kennwerte der Klausur“: Median, Modus, Varianz, Spannweite) still retires it",
  !classesOf(zt, ZT_KEY).has("concept:C-kw") && cand(zt, ZT_KEY, ["N1", "N3"], ZKM).reason === "fits: also Kennwerte der Klausur");
const WKM = { Q1: "I-zw", "key:F-zw": "N1", N1: "fact:F-zw", N2: "member:F-l9", N3: "member:F-l2" };
check("an alias-list term with a part naming the key („Median/ Zentralwert“ beside „Zentralwert“) is a class: live (run 11's R10); „Modus“ still retires",
  classesOf(zw, ZW_KEY).has("member:F-l9") && cand(zw, ZW_KEY, ["N1", "N2"], WKM).ok && cand(zw, ZW_KEY, ["N1", "N3"], WKM).reason === "fits: also Modus");
check("unitTermOwners: an alias list naming the unit and a CODE-Head twin are the unit's own; a contained name is not",
  unitTermOwners(TERMS, "Zentralwert").includes("F-l9") && unitTermOwners([term("concept:C-iso", "concept", "C-iso", "ISO-3534")], "ISO-3534-Norm").includes("C-iso")
  && !unitTermOwners([term("concept:C-ci", "concept", "C-ci", "Konfidenzintervall nach Neyman")], "Konfidenzintervall").length);

// §5 the bracket and the member's line

console.log("§5 the bracket and the member's line (X13)");
check("a bracket opening with „oder“ offers its rest and the phrase before it: „„Lagemaß“ (oder Streuungsmaß)“, unquoted, „bzw.“, English “or”",
  eq(notePhrases("„Lagemaß“ (oder Streuungsmaß)"), ["Lagemaß", "Streuungsmaß"]) && eq(notePhrases("Lagemaß (oder Streuungsmaß)"), ["Lagemaß", "Streuungsmaß"])
  && eq(notePhrases("Die Gruppe Lagemaße (bzw. zentrale Tendenz) passt auch."), ["Die Gruppe Lagemaße", "zentrale Tendenz"])
  && eq(notePhrases("a measure of location (or a measure of spread)"), ["a measure of location", "a measure of spread"]));
check("…any other bracket is offered as before, a bracket of fact keys none (P9h4's R21 rule)",
  eq(notePhrases("entweder die Kennwerte (Median, Modus) oder übergeordnet die Lage (F3)"), ["Median, Modus"]));
const MED_M = mem("F-mm", "C-lage", "S-lage", "Median", "robust gegen Ausreißer");
const memberCue = stored("I-mm", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: "Lagemaße · Median — robust gegen Ausreißer", factIds: [MED_M.id], core: true, kind: "fact" }] },
  { form: "forward", text: "Median – wogegen ist er robust? Ein Satz.", conceptId: "C-lage", targets: targetsOf({ facts: [MED_M.id], primary: { kind: "fact", id: MED_M.id } }) });
const MKM = { Q1: "I-mm", F1: MED_M.id };
const MFACTS = new Map<string, SolveFact>([[MED_M.id, MED_M]]);
const NOTE = "„robust gegen Ausreißer“ (oder Lagemaße)";
const NO = { yes: false, note: "" };
const solve = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "robust gegen Ausreißer", verdict: null, uses: ["F1"], operation: "recall",
  leak: NO, compound: NO, offContext: NO, ambiguous: NO, options: {}, ...o });
check("a member's own line, never its „Set · “ head: a note offering „Lagemaße“ is a second answer (run 11's L15) — the head alone carried it",
  ownLine(memberCue.secret && "elements" in memberCue.secret ? memberCue.secret.elements[0] : { text: "", factIds: [] }, MFACTS) === "Median : robust gegen Ausreißer"
  && !ambiguityInside(NOTE, memberCue, MKM, MFACTS) && ambiguityInside(NOTE, memberCue, MKM)
  && judgeSolve(solve({ ambiguous: { yes: true, note: NOTE } }), memberCue, MKM, MFACTS).reason === `ambiguous: ${NOTE}`);
check("…sameAnswerInside reads the member's line too: „Lagemaße“ beside the core fact (F1) stays a second answer (run 11's L44), so does the bracket's",
  !sameAnswerInside("Neben „robust gegen Ausreißer“ (F1) ist auch „Lagemaße“ vertretbar.", memberCue, MKM, MFACTS) && !sameAnswerInside(NOTE, memberCue, MKM, MFACTS)
  && sameAnswerInside("„robust gegen Ausreißer“ (F1)", memberCue, MKM, MFACTS));
const LINE_F = fact("F-qt", { conceptId: "C-qt", subject: "Der Median", relation: "teilt", value: "die geordneten Werte (Rangreihe, Quartile) in zwei Hälften" });
const lineCue = stored("I-qt", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: LINE_F.text, factIds: [LINE_F.id], core: true, kind: "fact" }] },
  { form: "forward", text: "Median – was teilt er? Ein Satz.", conceptId: "C-qt", targets: targetsOf({ facts: [LINE_F.id], primary: { kind: "fact", id: LINE_F.id } }) });
const R21 = "Es können entweder die einzelnen Angaben (Rangreihe, Quartile) oder übergeordnet die geordneten Werte genannt werden.";
check("run 9's R21 shape stays inside: both readings stand in the one line (no set member, its text as it stands)",
  ambiguityInside(R21, lineCue, { Q1: "I-qt", F1: LINE_F.id }, new Map([[LINE_F.id, LINE_F]])) && judgeSolve(solve({ answer: "die geordneten Werte in zwei Hälften",
    ambiguous: { yes: true, note: R21 } }), lineCue, { Q1: "I-qt", F1: LINE_F.id }, new Map([[LINE_F.id, LINE_F]])).ok);

// §6 one task

console.log("§6 one task (SYS10-12)");
const recall = stored("I-lage", "set_recall", { family: "set_recall", ordered: false, members: LAGE.map((f, i) => ({ label: f.subject, accept: [{ form: f.subject, origin: "key" as const }],
  position: i + 1, factId: f.id })) }, { text: "Nenne die drei Lagemaße.", conceptId: "C-lage" });
const LKM = { Q1: "I-lage", F1: LAGE[0].id, F2: LAGE[1].id, F3: LAGE[2].id };
const LFACTS = new Map<string, SolveFact>(LAGE.map((f) => [f.id, f]));
const listAnswer = { answer: "Median\nModus\nMittelwert", uses: ["F1", "F2", "F3"] };
check("a list recall's COMPOUND is no reason (run 10's R16: „zwei eigenständige Konzepte aus zwei getrennten Fakten“) — its OFF_CONTEXT still is",
  oneTaskForm(recall) && judgeSolve(solve({ ...listAnswer, compound: { yes: true, note: "drei eigenständige Konzepte aus drei Fakten (F1, F2, F3)" } }), recall, LKM, LFACTS).ok
  && !judgeSolve(solve({ ...listAnswer, offContext: { yes: true, note: "CONTEXT nennt keine Lagemaße" } }), recall, LKM, LFACTS).ok);
const brief = stored("I-ans", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: DES.text, factIds: [DES.id], core: true, kind: "fact" },
  { id: "E2", text: RES.text, factIds: [RES.id], core: true, kind: "fact" }] }, { form: "study_brief", conceptId: "C-ans",
  text: "Anscombe – Vorgehen und Ergebnis (mit Richtung) in zwei Sätzen.", targets: targetsOf({ facts: [DES.id, RES.id], primary: { kind: "fact", id: DES.id } }) });
const BKM = { Q1: "I-ans", F1: DES.id, F2: RES.id, F3: DES2.id };
const BFACTS = new Map<string, SolveFact>([DES, RES, DES2].map((f) => [f.id, f]));
const briefAnswer = { answer: "Anscombe konstruierte vier Datensätze mit gleichen Kennwerten; ihre Streudiagramme unterscheiden sich deutlich.", uses: ["F1", "F2"], operation: "integration" };
const own = "für das Vorgehen kann sowohl F1 (vier Datensätze mit gleichen Kennwerten) als auch F2 (die Streudiagramme unterscheiden sich) herangezogen werden.";
check("a study brief's AMBIGUOUS between its own design and result is no reason, nor its COMPOUND (run 10's R13)",
  judgeSolve(solve({ ...briefAnswer, compound: { yes: true, note: "zwei Aufgaben (Vorgehen und Ergebnis)" }, ambiguous: { yes: true, note: own } }), brief, BKM, BFACTS).ok);
check("…an AMBIGUOUS citing another fact of the study (F3: „berechnete Korrelationen“, no element) still retires it",
  !judgeSolve(solve({ ...briefAnswer, ambiguous: { yes: true, note: "für das Vorgehen kommt auch F3 in Frage" } }), brief, BKM, BFACTS).ok);
const T_DEF = fact("F-t", { conceptId: "C-t", subject: "t-Test", relation: ":", value: "prüft, ob sich zwei Mittelwerte unterscheiden" });
const T_WHO = fact("F-tw", { conceptId: "C-t", type: "attribution", facet: "authors", subject: "Gosset", relation: "entwickelte", value: "den t-Test" });
const tCue = stored("I-t", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: T_DEF.text, factIds: [T_DEF.id], core: true, kind: "fact" }] },
  { form: "forward", text: "t-Test – was prüft er und wer hat ihn entwickelt? Ein Satz.", conceptId: "C-t", targets: targetsOf({ facts: [T_DEF.id], primary: { kind: "fact", id: T_DEF.id } }) });
check("a forward cue's COMPOUND across two facts still retires it (the prompt's own „… und wer zeigte es?“, zwei Fakten)",
  !oneTaskForm(tCue) && /^compound: /.test(judgeSolve(solve({ answer: "prüft Mittelwertunterschiede; Gosset", uses: ["F1", "F2"], compound: { yes: true, note: "zwei Fakten (F1, F2)" } }),
    tCue, { Q1: "I-t", F1: T_DEF.id, F2: T_WHO.id }, new Map<string, SolveFact>([T_DEF, T_WHO].map((f) => [f.id, f as ItemFact]))).reason ?? ""));

// §7 the solve check's own unit

console.log("§7 the solve check grades a reverse key with its item's own unit (X1: `judgeSolve` passes `MatchContext.ownUnit`)");
const ST_KEY = { label: "Stichprobentheorie", ownerId: "F-st", slotType: "term" as const, accept: [{ form: "Stichprobentheorie", origin: "key" as const }], pending: [] };
const ST_LEX: ModuleLexicon = { moduleCode: "M2", terms: [term("concept:C-st", "concept", "C-st", "Stichprobenmodell"), term("concept:C-pop", "concept", "C-pop", "Population")] };
const stCue = (conceptId: string | null) => stored("I-st", "reverse_cue", { family: "reverse_cue", key: ST_KEY },
  { text: "Welche Lehre beschreibt, wie aus einer Auswahl auf die Grundgesamtheit geschlossen wird?", conceptId, targets: targetsOf({ facts: ["F-st"], primary: { kind: "fact", id: "F-st" } }) });
const stAnswer = solve({ answer: "Stichprobenmodell", uses: [] });
check("its own unit's name „Stichprobenmodell“ (a theory head swapped) solves the key „Stichprobentheorie“ on that unit; on no unit it stays „answer: not the key“",
  judgeSolve(stAnswer, stCue("C-st"), { Q1: "I-st" }, new Map(), ST_LEX).ok
  && judgeSolve(stAnswer, stCue(null), { Q1: "I-st" }, new Map(), ST_LEX).reason === "answer: not the key"
  && judgeSolve(solve({ answer: "Population", uses: [] }), stCue("C-st"), { Q1: "I-st" }, new Map(), ST_LEX).reason === "answer: not the key");

finish("test-team-twins-p9h5b.ts");
