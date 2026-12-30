// @suite conceptcontracts
/**
 * Konzept-Lernen team engine — the shared contracts, second file (pure, statistics fixtures, root
 * rule 12; split from tests/test-concept-contracts.ts at P9b for its size allowlist): the fact
 * rules (module codes, key slots, persons, the rendered text, teachability, families, the core
 * facets, the set row's price and grading values) and the depth rules (targets, passes, forms,
 * operations).
 */
// SECTIONS (grep "^// §"):
//   §4 facts · §5 depth (§1–§3 and §6–§8: tests/test-concept-contracts.ts)
import { CONCEPT_POLICY as P } from "../src/lib/concepts/concept-policy";
import {
  CARD_KINDS, CORE_FACETS, FACT_TYPES, HIGH_RISK_TYPES, KIND_FACETS, MODULE_CODE_MAX, NON_CORE_TYPES, cardKindOfLegacy, familyOf, isCoreFactOf,
  isTeachable, keySlotOf, moduleCodeOf, personsOf, renderFact, type AnchorLevel, type CardKind, type FactStatus, type FactType,
} from "../src/lib/concepts/concept-facts";
import { factCapsOf } from "../src/lib/concepts/concept-knowledge";
import {
  DEPTH_OPERATIONS, KIND_DEPTH_FORMS, ROUTE_FORMS, depthTargetFor, formAllowed, passesNeeded, type Depth, type DepthForm,
} from "../src/lib/concepts/concept-item-contract";
import { COGNITIVE_OPS } from "../src/lib/quiz/quiz-level-specs";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// §4 facts
console.log("fact rules");
check("module code: an HMU code wins", eq(["M1 Einführung in die Statistik", "  m24 Statistik II", "M12-Methodenlehre", "M3"].map(moduleCodeOf), ["M1", "M24", "M12", "M3"]));
check("else S: + slug, case/spacing-blind", eq(["Mathe", "MA Statistik", "moderne   REGRESSION ", "M1a Statistik"].map(moduleCodeOf),
  ["S:mathe", "S:ma-statistik", "S:moderne-regression", "S:m1a-statistik"]));
const [longA, longB] = ["Wahrscheinlichkeitstheorie und Statistik", "Wahrscheinlichkeitstheorie und Stochastik"].map(moduleCodeOf);
const oek = "Übungen zur Ökonometrie";
check("long names: words + hash, ≤ 20, distinct; umlauts; NFC = NFD; empty → S:modul",
  /^S:statistik-[0-9a-f]{4}$/.test(moduleCodeOf("Statistik für Psychologen")) && /^S:uebungen-zur-[0-9a-f]{4}$/.test(moduleCodeOf(oek)) &&
  moduleCodeOf(oek) === moduleCodeOf(oek.normalize("NFD")) && longA !== longB && Math.max(longA.length, longB.length) <= MODULE_CODE_MAX &&
  moduleCodeOf("") === "S:modul" && moduleCodeOf("!!!") === "S:modul", `${longA} / ${longB}`);
const SUBJECT_SIDE: FactType[] = ["attribution", "definition", "classification", "structure_function", "sequence"];
check("key slot: subject for the name-side types, else value", FACT_TYPES.every((t) => keySlotOf(t) === (SUBJECT_SIDE.includes(t) ? "subject" : "value")));
check("high-risk types", eq([...HIGH_RISK_TYPES].sort(), ["attribution", "criterion", "design", "direction", "formula", "number", "result", "sequence", "structure_function"]));

const bky = [["Benjamini", "Krieger", "Yekutieli"]];
check("persons: ≤ 2 all required; ≥ 3 first required, rest + et al. optional",
  eq(personsOf("Neyman & Pearson (1933)", [["Neyman", "Pearson"]]), { required: ["Neyman", "Pearson"], optional: [] }) &&
  eq(personsOf("Benjamini et al. (2006)", bky), { required: ["Benjamini"], optional: ["Krieger", "Yekutieli", "et al."] }) &&
  eq(personsOf("Krieger", bky), personsOf("Benjamini et al. (2006)", bky)));
check("persons: the named group wins; repeats are no authors",
  eq(personsOf("Benjamini & Hochberg", [["Holm"], ["Benjamini", "Hochberg"]]), { required: ["Benjamini", "Hochberg"], optional: [] }) &&
  eq(personsOf("Neyman & Pearson", [["Cohen", "et al."], ["Neyman", "Pearson"]]), { required: ["Neyman", "Pearson"], optional: [] }) &&
  eq(personsOf("Welch (1947)", [["Welch", "Welch"]]), { required: ["Welch"], optional: [] }));
check("persons: a printed et al. / u. a. is no author but means ≥ 3 (first required)",
  eq(personsOf("Cohen et al. (2003)", [["Cohen", "et al."]]), { required: ["Cohen"], optional: ["et al."] }) &&
  eq(personsOf("Benjamini", [["Benjamini", "Hochberg", "et al."]]), { required: ["Benjamini"], optional: ["Hochberg", "et al."] }) &&
  eq(personsOf("Benjamini u. a.", [["Benjamini", "Krieger", "u. a."]]), { required: ["Benjamini"], optional: ["Krieger", "et al."] }) &&
  eq(personsOf("Hochberg", [["Benjamini", "Hochberg", "et. al."]]), { required: ["Benjamini"], optional: ["Hochberg", "et al."] }) &&
  personsOf("Cohen", [["et al."]]) === null);
check("persons: surnames only (particles, hyphens, accents; initials never)",
  eq(personsOf("van Buuren zeigte", [["S. van Buuren", "K. Groothuis-Oudshoorn"]]), { required: ["S. van Buuren", "K. Groothuis-Oudshoorn"], optional: [] }) &&
  eq(personsOf("Pólya", [["G. Polya"]]), { required: ["G. Polya"], optional: [] }) && personsOf("Wilcoxon", [["J. W. Tukey"]]) === null &&
  personsOf("Der t-Test", [["Welch"]]) === null && personsOf("Welch", []) === null);

const fact = (subject: string, relation: string, value: string, qualifier = "-", system: null | "DSM-5" | "lecture" = null) => ({ subject, relation, value, qualifier, system });
check("text: S R V (Q); colon/dash → S: V; \"-\" empty; arrows stay",
  renderFact(fact("Der Standardfehler", "sinkt mit", "wachsendem n", "bei gleicher Streuung")) === "Der Standardfehler sinkt mit wachsendem n (bei gleicher Streuung)" &&
  renderFact(fact("Standardabweichung", ":", "Wurzel der Varianz")) === "Standardabweichung: Wurzel der Varianz" &&
  renderFact(fact("Median", "–", "50. Perzentil", "")) === "Median: 50. Perzentil" &&
  renderFact(fact("größeres n", "->", "schmaleres Konfidenzintervall")) === "größeres n → schmaleres Konfidenzintervall");
check("text: members SET · POS. S — V; criteria [SYSTEM], never [lecture]",
  renderFact({ ...fact("Nominalskala", ":", "nur Gleichheit"), setName: "Skalenniveaus", pos: 1 }) === "Skalenniveaus · 1. Nominalskala — nur Gleichheit" &&
  renderFact({ ...fact("Intervallskala", "", ""), setName: "Skalenniveaus", pos: null }) === "Skalenniveaus · Intervallskala" &&
  renderFact(fact("Ausreißerkriterium", ":", "mehr als 3 Standardabweichungen vom Mittelwert", "-", "DSM-5")) ===
    "Ausreißerkriterium: mehr als 3 Standardabweichungen vom Mittelwert [DSM-5]" &&
  renderFact(fact("Ausreißerkriterium", ":", "mehr als 3 Standardabweichungen vom Mittelwert", "-", "lecture")) ===
    "Ausreißerkriterium: mehr als 3 Standardabweichungen vom Mittelwert");

// P9b (Should 7): QUALIFIER renders conditions only; a hedge or an approximator stands where the slide prints it
check("text: an approximator before the first number, a hedge before VALUE or after a verb relation's first word, „möglich“ after VALUE",
  renderFact(fact("Median", ":", "50 % der Werte liegen darunter", "ca.")) === "Median: ca. 50 % der Werte liegen darunter" &&
  renderFact(fact("Die Lernzeit", "korreliert positiv mit", "der Klausurpunktzahl", "meist")) === "Die Lernzeit korreliert meist positiv mit der Klausurpunktzahl" &&
  renderFact(fact("Der Median", "ist", "robust gegen Ausreißer", "nur")) === "Der Median ist nur robust gegen Ausreißer" &&
  renderFact(fact("Ein Kausalschluss", ":", "im Experiment", "möglich")) === "Ein Kausalschluss: im Experiment möglich" &&
  renderFact(fact("Reliabilität", ":", "über .80", "i. d. R.")) === "Reliabilität: i. d. R. über .80" &&
  renderFact({ ...fact("Ordinalskala", ":", "Rangfolge", "nur"), setName: "Skalenniveaus", pos: 2 }) === "Skalenniveaus · 2. Ordinalskala — nur Rangfolge");
check("text: conditions stay in parentheses beside an inline hedge; a bare „wenn“/„dann“ is left out; a hedge VALUE already carries is not repeated",
  renderFact(fact("Konfidenzintervall", ":", "95 % Überdeckung", "ca.; bei großem n")) === "Konfidenzintervall: ca. 95 % Überdeckung (bei großem n)" &&
  renderFact(fact("Varianz", ":", "null", "wenn")) === "Varianz: null" && renderFact(fact("Die Streuung", "sinkt", "", "dann")) === "Die Streuung sinkt" &&
  renderFact(fact("Median", ":", "ca. 50 % der Werte", "ca.")) === "Median: ca. 50 % der Werte" &&
  renderFact(fact("Power", "steigt mit", "dem Stichprobenumfang", "meist; bei festem Alpha")) === "Power steigt meist mit dem Stichprobenumfang (bei festem Alpha)" &&
  ["ca.", "nur", "wenn", "eher", "immer", "usually", "about"].every((q) => !/\((ca\.|nur|wenn|eher|immer|usually|about)\)/.test(renderFact(fact("Median", ":", "50 % der Werte", q)))));
// P9d (live-run Must 5c, Could 3): a SUBJECT that only leads in names its unit; brackets as the student reads them.
const inUnit = (subject: string, value: string, unitName: string | null, extra: object = {}) => renderFact({ ...fact(subject, ":", value), unitName, ...extra });
check("P9d text: a lead-in SUBJECT („Interpretation“, „Mögliche Ursachen“) reads „UNIT – SUBJECT“; never when it names the unit, for a set member or without a unit",
  inUnit("Interpretation", "95 % der Intervalle enthalten μ", "Konfidenzintervall") === "Konfidenzintervall – Interpretation: 95 % der Intervalle enthalten μ" &&
  inUnit("Mögliche Ursachen", "Messfehler", "Ausreißer") === "Ausreißer – Mögliche Ursachen: Messfehler" &&
  inUnit("Interpretation des Konfidenzintervalls", "95 %", "Konfidenzintervall") === "Interpretation des Konfidenzintervalls: 95 %" &&
  inUnit("Folgen", "verzerrte Schätzer", "Ausreißer", { setName: "Probleme", pos: null }) === "Probleme · Folgen — verzerrte Schätzer" &&
  inUnit("Folgen", "verzerrte Schätzer", null) === "Folgen: verzerrte Schätzer" && inUnit("Varianz", "Streuung", "Kennwerte") === "Varianz: Streuung");
check("P9d text: brackets balance — a bracket as RELATION, a closer without its opener, an opener left open; an enumerator „1)“ stays",
  renderFact(fact("Mittelwert", "(", "anfällig für Ausreißer")) === "Mittelwert (anfällig für Ausreißer)" &&
  renderFact(fact("t-Test", ":", "t (df = 2)) oder Welch-Test")) === "t-Test: t (df = 2) oder Welch-Test" &&
  renderFact(fact("Welch-Test", ":", "ungleiche Varianzen (robust")) === "Welch-Test: ungleiche Varianzen (robust)" &&
  renderFact(fact("1) Hypothesen", ":", "vor der Erhebung")) === "1) Hypothesen: vor der Erhebung" &&
  renderFact(fact("Test", ":", "[H0 (Nullhypothese] verworfen")) === "Test: [H0 (Nullhypothese)] verworfen");

const teach = (status: FactStatus, type: FactType, match: AnchorLevel, framed = false) => isTeachable({ status, type, match, framed });
check("teachable: verified; anchored low-risk unframed exact/skeleton/row",
  teach("verified", "number", "fuzzy", true) && teach("anchored", "definition", "exact") && teach("anchored", "property", "skeleton") && teach("anchored", "example", "table_row"));
check("not teachable: high-risk, framed, fuzzy/figure, not anchored",
  !teach("anchored", "number", "exact") && !teach("anchored", "definition", "exact", true) && !teach("anchored", "definition", "fuzzy") &&
  !teach("anchored", "definition", "figure") && (["figure_pending", "unverified", "dropped", "duplicate"] as FactStatus[]).every((s) => !teach(s, "definition", "exact")));
check("P9b: a fact held over its call's room (cap_held) is never teachable, whatever its match or type",
  (["exact", "skeleton", "table_row", "fuzzy", "figure"] as AnchorLevel[]).every((m) => !teach("cap_held", "definition", m) && !teach("cap_held", "number", m)));

const FAMILY: [CardKind, boolean, string][] = [["Study", true, "study"], ["Theory", true, "theory"], ["Procedure", true, "procedure"],
  ["Clinical", false, "precision"], ["Structure", false, "precision"], ["Construct", false, "construct"], ["Method", false, "construct"],
  ["Definition", false, "construct"], ["Construct", true, "precision"], ["Method", true, "precision"], ["Definition", true, "precision"]];
check("families (PRECISION: construct → precision)", FAMILY.every(([k, precision, f]) => familyOf(k, precision) === f));
const LEGACY: [string, string, CardKind][] = [["Definition", "", "Definition"], ["Model", "", "Theory"], ["ARGUMENT", "", "Theory"],
  ["Finding", "", "Study"], ["Method", "  ", "Method"], ["Method", "x̄ = 12,4", "Procedure"], ["Mechanism", "", "Structure"], ["Other", "", "Construct"],
  ["  ", "", "Definition"], ["Verteilung", "", "Construct"], ["Theory / Model", "", "Theory"]];
const legacyMiss = LEGACY.filter(([k, w, want]) => cardKindOfLegacy(k, w) !== want);
check("legacy KINDs", !legacyMiss.length, JSON.stringify(legacyMiss));
check("core facets are facets of their KIND", CARD_KINDS.every((k) => CORE_FACETS[k].length > 0 && CORE_FACETS[k].every((f) => KIND_FACETS[k].includes(f)) &&
  new Set(KIND_FACETS[k]).size === KIND_FACETS[k].length));
check("P9b: a Clinical core is its definition and its criteria", eq(CORE_FACETS.Clinical, ["definition", "criteria"]));
check("P9b review: an example, a step or a sequence is never core, nor a set member, whatever its facet",
  eq([...NON_CORE_TYPES].sort(), ["example", "sequence", "step"]) && isCoreFactOf("Clinical", { facet: "definition", type: "definition", setMember: false })
  && isCoreFactOf("Clinical", { facet: "criteria", type: "criterion", setMember: false }) && !isCoreFactOf("Clinical", { facet: "definition", type: "example", setMember: false })
  && !isCoreFactOf("Clinical", { facet: "definition", type: "classification", setMember: true }) && !isCoreFactOf("Procedure", { facet: "when", type: "step", setMember: false })
  && !isCoreFactOf("Clinical", { facet: "course", type: "property", setMember: false }));
check("P9d: a fact on a section-overview line is never core; a Structure has a properties facet that is not core (live-run Must 3, Should 4)",
  !isCoreFactOf("Clinical", { facet: "definition", type: "definition", setMember: false, outline: true }) && isCoreFactOf("Clinical", { facet: "definition", type: "definition", setMember: false, outline: false })
  && KIND_FACETS.Structure.includes("properties") && KIND_FACETS.Structure.indexOf("properties") === KIND_FACETS.Structure.indexOf("function") + 1 && !CORE_FACETS.Structure.includes("properties"));
// P9c (FID-5): one settle, every memory row inside its tier's cap; a named list is ONE set row. The
// values live only in the policy (no Mirrors = row); the prototype's switches never ship.
check("P9c: a set row costs 2 slots of its tier (facts.setRowSlots), a set answer may miss one member from 5 unordered members (memory.setMissAllowedFrom)",
  P.facts.setRowSlots === 2 && P.memory.setMissAllowedFrom === 5 && Number.isInteger(P.memory.setMissAllowedFrom) && P.facts.setRowSlots > 1);
check("P9c: no settle switch, no size-aware price, no partial keep, no set intake criterion in the policy (the set minutes stay the priors set 0.75 and intake_set 1.5)",
  ["setsInCap", "setSizeSlots"].every((k) => !(k in P.facts)) && ["setPartialKeep", "intakeCriterionSet"].every((k) => !(k in P.memory))
  && P.minutesPrior.set === 0.75 && P.minutesPrior.intake_set === 1.5);
// The caps' page scaling (P9b Must 2, Should 2): the arithmetic, the floor, bad counts as 0.
const caps = (pages: Parameters<typeof factCapsOf>[2]) => factCapsOf(7, P.facts, pages);
check("P9e (FID-7): no T3 total, ≤ t3PerPageMax a page; P9b: the figure taps + one per picture-body page",
  caps({ pictureBodyPages: 24 }).t3 === Number.POSITIVE_INFINITY && caps({ pictureBodyPages: 24 }).t3PerPage === P.facts.t3PerPageMax
  && caps({ pictureBodyPages: 24 }).figure === P.facts.figureFactsPerLecture + 24 * P.facts.figureFactsPerPictureBodyPage
  && caps({ pictureBodyPages: 0 }).figure === P.facts.figureFactsPerLecture && !("t3PerContentPage" in P.facts),
  JSON.stringify(caps({ pictureBodyPages: 24 })));
check("…a missing, null or NaN page count counts 0 (the lecture's taps)",
  [caps({}), caps({ pictureBodyPages: null }), caps({ pictureBodyPages: Number.NaN })]
    .every((c) => c.t3 === Number.POSITIVE_INFINITY && c.figure === P.facts.figureFactsPerLecture && c.t1 === 7));

// §5 depth
console.log("depth rules");
const TARGET: [CardKind, boolean, number][] = [["Procedure", true, 0], ["Study", true, 4], ["Theory", true, 4], ["Method", true, 4],
  ["Study", false, 3], ["Construct", true, 3], ["Definition", false, 3], ["Clinical", true, 3]];
check("target: Procedure 0; full-rank Study/Theory/Method 4; else 3", TARGET.every(([k, full, t]) => depthTargetFor(k, full, P.depth) === t));
const passes = (target: number) => ([1, 2, 3, 4] as Depth[]).map((d) => passesNeeded(d, target));
check("passes: target 3 → 1, 1, 1; target 4 → 1, 1, 2 (into 4), 2 (at 4)", eq(passes(3).slice(0, 3), [1, 1, 1]) && eq(passes(4), [1, 1, 2, 2]));
const lenient = { ...P.depth, passesAtFour: 1 };
check("passes: a varied policy slice is read (≥ 2 → 2, else 1)",
  eq(([1, 2, 3, 4] as Depth[]).map((d) => passesNeeded(d, 4, lenient)), [1, 1, 1, 1]) &&
  passesNeeded(1, 3, { ...P.depth, passesBelowFour: 3 }) === 2 && eq(([1, 2, 3, 4] as Depth[]).map((d) => passesNeeded(d, 4, P.depth)), passes(4)));
const F = (...f: string[]) => new Set(f);
const FORMS: [DepthForm, CardKind, Set<string>, boolean, boolean?][] = [
  ["operationalise", "Construct", F("measured_by"), true], ["operationalise", "Construct", F("definition"), false],
  ["operationalise", "Study", F("measured_by"), false], ["operationalise", "Method", F("measured_by"), false],
  ["design_logic", "Method", F("design"), true], ["design_logic", "Study", F("result"), false],
  ["design_logic", "Theory", F("design"), false], ["interpret_finding", "Procedure", F(), true], ["interpret_finding", "Theory", F(), false],
  ["worked_contrast", "Construct", F(), false], ["methods_lens", "Study", F(), true, true], ["worked_contrast", "Procedure", F(), false, true],
  ["vignette", "Theory", F(), true], ["vignette", "Study", F(), false], ["chain", "Study", F(), true], ["own_example", "Theory", F(), false],
  ["critique", "Construct", F(), false],
];
const formMiss = FORMS.filter(([form, kind, facets, want, route]) => formAllowed(form, kind, facets, { route }) !== want);
check("forms: needed facts, routes only as a route, else the KIND table", !formMiss.length, JSON.stringify(formMiss));
// Every form a KIND lists must be writable for some concept of it: its facets plus the fact types.
const unreachable = CARD_KINDS.flatMap((k) => Object.values(KIND_DEPTH_FORMS[k]).flat()
  .filter((f) => !formAllowed(f as DepthForm, k, new Set<string>([...KIND_FACETS[k], ...FACT_TYPES]))).map((f) => `${k}:${f}`));
check("every listed form is reachable; Method depth 2 = contrast, design_logic (no measured_by facet)",
  !unreachable.length && eq(KIND_DEPTH_FORMS.Method[2], ["contrast", "design_logic"]) && !KIND_FACETS.Method.includes("measured_by"),
  unreachable.join(", "));
check("explain for every KIND with a dial; none for Procedure; no route form listed",
  CARD_KINDS.filter((k) => k !== "Procedure").every((k) => formAllowed("explain", k, F()) && eq(Object.keys(KIND_DEPTH_FORMS[k]), ["1", "2", "3", "4"])) &&
  Object.keys(KIND_DEPTH_FORMS.Procedure).length === 0 && CARD_KINDS.every((k) => Object.values(KIND_DEPTH_FORMS[k]).flat().every((f) => !ROUTE_FORMS.has(f as DepthForm))));
check("depth operations are COGNITIVE_OPS ids", Object.values(DEPTH_OPERATIONS).every((l) => l.every((op) => (COGNITIVE_OPS as readonly string[]).includes(op))) &&
  DEPTH_OPERATIONS[1].includes("recall") && DEPTH_OPERATIONS[4].includes("transfer"));

if (failures) {
  console.error(`\nconceptcontracts: ${failures} check(s) failed (facts, depth)`);
  process.exit(1);
}
console.log("\nall conceptcontracts checks passed (facts, depth)");
