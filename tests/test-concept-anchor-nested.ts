// @suite conceptanchor
/**
 * Konzept-Lernen team engine — a bullet's parent whose levels the intake flattened (2026-10-19): the slide reader writes every
 * bullet level as „- “ (`concept-slide-text.ts › boxLines` keeps no indent), so the heading walk read a level-1 label as a
 * sibling of its level-2 lines and the slot check dropped correct facts as slot_word_missing:subject. The Entwicklungspsychologie
 * preview (2026-10-19) dropped eight that way (six facts): p9's definitions under „- Entwicklung als Reifung“ / „- … als Sozialisation“, p8's
 * three explanations under „- passive / reaktive / aktive Genotyp-Umwelt Passung“, p13's „→ Kind weist …“ under its bullet
 * „- Sind die Allele … gleich: homozygot“. `concept-line-shapes.ts › bulletParent` reads the parent from structure alone, read by
 * `concept-page-lines.ts › headingWalk` → `concept-anchor.ts › nearestHeading` → `› checkSlots` (a soft `subject_from_heading`,
 * the verifier confirms it). Statistics fixtures only (rule 12), each in one of those shapes; HEAD (9f84dc4) dropped every
 * passing case here. Pins, each beside its still-refused counterpart:
 *   1. p9's shape: a capitalised noun phrase over its run of statements; never the previous block's label;
 *   2. p8's shape: an adjective before its noun („- einseitige Hypothesenprüfung“), after the label over the list (the climb head,
 *      HEAD's heading, keeps its place: the parent is appended, never put first);
 *   3. p13's shape: an arrow line under its bullet; never the other bullet's term;
 *   4. never nesting: a list of names over a statement, verb-initial siblings („- Senkt die …“), a lower-case verb phrase
 *      („- erklärt Varianz“), a label whose own next line is an aside (Hämatologie p27's „- Monozyten“ ⏎ „(…)“);
 *   5. through `reduceBuild`: the p9-shape fact anchored for the verifier (risk, `subject_from_heading`), its sibling too, soft
 *      `slot_word_missing` (2026-11-06: the verifier's, `SOFT_SLOT_REASONS`);
 *   6. [review] the bars, each a false parent of a first draft on a real deck: a short comma item („- Vitamin B12, Folsäure“ under
 *      „- Retikulozytenzahl“, Hämatologie), a capitalised lead or a lead-in below a label (VL09 p65, VL1 p58), parallel siblings
 *      and a negation first („- Keine Einigkeit über …“ ⏎ „- Keine Einigkeit über …“, VL09 p51), one arrow after a list (Psychosomatik
 *      p11, p29) and an arrow under a figure label („QUANTITATIV“ ⏎ „→ Echte Zahlen …“ under „- Sonderform: dichotom …“, Statistik I p26).
 */
import { SOFT_SLOT_REASONS, checkSlots, nameLexicon, nearestHeading } from "../src/lib/concepts/concept-anchor";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const page = (lines: readonly string[], title = lines[0] ?? "") => ({ title, text: lines.join("\n") });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const NAMES = nameLexicon([]);
/** The slot check of SUBJECT `subject` with the anchor as its VALUE, on its page with the root's heading: its reason codes. */
const slots = (subject: string, anchor: string, p: { title: string; text: string }) => {
  const f: Slots = { subject, relation: "-", value: anchor, qualifier: "-", direction: "none", system: null };
  const r = checkSlots(f, anchor, { names: NAMES, pageText: p.text, pageTitle: p.title, heading: nearestHeading(anchor, p) });
  return { ok: r.ok, soft: r.ok && !r.teachableByCode && r.reasons.every((x) => SOFT_SLOT_REASONS.has(x.code)), codes: r.reasons.map((x) => `${x.code}:${x.detail}`) };
};
const passes = (subject: string, anchor: string, p: { title: string; text: string }) => {
  const r = slots(subject, anchor, p);
  return r.soft && r.codes.some((c) => c.startsWith("subject_from_heading:"));
};
const drops = (subject: string, anchor: string, p: { title: string; text: string }, word: string) => slots(subject, anchor, p).codes.includes(`slot_word_missing:subject:${word}`);

// 1. p9's shape
console.log("a flattened bullet's parent: a noun phrase over its statements (p9's shape)");
const lage = page(["Kennwerte der Lage", "- Lage als Mittelwert", "- Summe aller Werte geteilt durch ihre Anzahl, die jeden Wert gleich gewichtet",
  "- Lage als Median", "- mittlerer Wert der geordneten Reihe, der die Werte in zwei gleich große Hälften teilt",
  "- bleibt bei schiefen Verteilungen und einzelnen Extremwerten stabil"]);
const SUM = "Summe aller Werte geteilt durch ihre Anzahl, die jeden Wert gleich gewichtet";
const STABLE = "bleibt bei schiefen Verteilungen und einzelnen Extremwerten stabil";
{
  check("1a. „- Lage als Mittelwert“ heads the statement under it: SUBJECT „Mittelwert“ passes, soft (HEAD: no heading, slot_word_missing:subject:mittelwert)",
    nearestHeading(SUM, lage) === "Lage als Mittelwert" && passes("Mittelwert", SUM, lage), [nearestHeading(SUM, lage), slots("Mittelwert", SUM, lage)]);
  check("1b. …and the second statement of its run: „- Lage als Median“ heads „bleibt bei schiefen …“, SUBJECT „Median“ passes",
    nearestHeading(STABLE, lage) === "Lage als Median" && passes("Median", STABLE, lage), [nearestHeading(STABLE, lage), slots("Median", STABLE, lage)]);
  check("1c. …the previous block's label never heads it: SUBJECT „Mittelwert“ on „bleibt bei schiefen …“ drops",
    drops("Mittelwert", STABLE, lage, "mittelwert"), slots("Mittelwert", STABLE, lage));
}

// 2. p8's shape
console.log("an adjective before its noun, the label over the list kept (p8's shape)");
{
  const tests = page(["Hypothesentests", "Zwei Arten der Hypothesenprüfung", "- einseitige Hypothesenprüfung",
    "- prüft nur eine Richtung des Effekts und verlangt eine Vorhersage vor der Erhebung", "- zweiseitige Hypothesenprüfung",
    "- prüft beide Richtungen des Effekts mit dem halben Alpha in jedem Ausläufer der Verteilung"]);
  const ONE = "prüft nur eine Richtung des Effekts und verlangt eine Vorhersage vor der Erhebung";
  const TWO = "prüft beide Richtungen des Effekts mit dem halben Alpha in jedem Ausläufer der Verteilung";
  check("2a. „Zwei Arten der Hypothesenprüfung“ over the list still heads it first (HEAD's heading), „- einseitige Hypothesenprüfung“ after it",
    nearestHeading(ONE, tests) === "Zwei Arten der Hypothesenprüfung\neinseitige Hypothesenprüfung" && passes("einseitige Hypothesenprüfung", ONE, tests),
    [nearestHeading(ONE, tests), slots("einseitige Hypothesenprüfung", ONE, tests)]);
  check("2b. „- zweiseitige Hypothesenprüfung“ heads the second statement; SUBJECT „einseitige Hypothesenprüfung“ there drops",
    passes("zweiseitige Hypothesenprüfung", TWO, tests) && drops("einseitige Hypothesenprüfung", TWO, tests, "einseitige"),
    [nearestHeading(TWO, tests), slots("einseitige Hypothesenprüfung", TWO, tests)]);
}

// 3. p13's shape
console.log("an arrow line under its bullet (p13's shape)");
{
  const choice = page(["Wahl des t-Tests", "- Werden dieselben Personen zweimal gemessen: Messwiederholung", "→ der t-Test für abhängige Stichproben ist angezeigt",
    "- Werden verschiedene Personen je einmal gemessen: Gruppenvergleich", "→ der t-Test für unabhängige Stichproben ist angezeigt"]);
  const DEP = "→ der t-Test für abhängige Stichproben ist angezeigt";
  check("3a. the bullet over „→ …“ heads it: SUBJECT „Messwiederholung“ passes, soft (HEAD: no heading, slot_word_missing:subject:messwiederholung)",
    nearestHeading(DEP, choice) === "Werden dieselben Personen zweimal gemessen: Messwiederholung" && passes("Messwiederholung", DEP, choice),
    [nearestHeading(DEP, choice), slots("Messwiederholung", DEP, choice)]);
  check("3b. …never the other bullet's term: SUBJECT „Gruppenvergleich“ on the first arrow drops", drops("Gruppenvergleich", DEP, choice, "gruppenvergleich"),
    slots("Gruppenvergleich", DEP, choice));
}

// 4. Never nesting
console.log("shapes that are no nesting (still refused)");
{
  const names = page(["Zentrale Tendenz", "- Mittelwert", "- Median", "- Modus", "- beschreiben gemeinsam die Mitte einer Verteilung mit einem einzigen Wert"]);
  const ALL = "beschreiben gemeinsam die Mitte einer Verteilung mit einem einzigen Wert";
  check("4a. a list of names over a statement: the last name never heads it (SUBJECT „Modus“ drops)",
    nearestHeading(ALL, names) === null && drops("Modus", ALL, names, "modus"), [nearestHeading(ALL, names), slots("Modus", ALL, names)]);
  const boot = page(["Bootstrap", "- Senkt die Annahmen über die Verteilung", "- Erhöht die Rechenzeit bei großen Stichproben deutlich, vor allem bei vielen Ziehungen"]);
  const TIME = "Erhöht die Rechenzeit bei großen Stichproben deutlich, vor allem bei vielen Ziehungen";
  const r2 = page(["Determinationskoeffizient", "- erklärt Varianz", "- liegt zwischen 0 und 1 und steigt mit jedem weiteren Prädiktor im Modell"]);
  const RANGE = "liegt zwischen 0 und 1 und steigt mit jedem weiteren Prädiktor im Modell";
  check("4b. verb-initial siblings („- Senkt die …“) and a lower-case verb phrase („- erklärt Varianz“) head nothing",
    nearestHeading(TIME, boot) === null && drops("Annahmen", TIME, boot, "annahmen") && nearestHeading(RANGE, r2) === null && drops("Varianz", RANGE, r2, "varianz"),
    [nearestHeading(TIME, boot), nearestHeading(RANGE, r2)]);
  const spread = page(["Streuungsmaße", "- Spannweite", "(größter minus kleinster Wert, empfindlich für Ausreißer)",
    "- Quartilsabstand zwischen dem ersten und dem dritten Quartil, robust gegen Extremwerte"]);
  const IQR = "Quartilsabstand zwischen dem ersten und dem dritten Quartil, robust gegen Extremwerte";
  check("4c. a label whose own next line is an aside, no bulleted statement, is a sibling: SUBJECT „Spannweite“ drops",
    nearestHeading(IQR, spread) === null && drops("Spannweite", IQR, spread, "spannweite"), [nearestHeading(IQR, spread), slots("Spannweite", IQR, spread)]);
}

// 5. Through the reduce
console.log("through reduceBuild (2026-10-19)");
{
  const p: KnowledgePage = { sourceId: "s1", page: 9, text: lage.text, tableText: "", figureHeavy: false, textless: false, title: lage.title,
    words: lage.text.split(/\s+/).length };
  const unit = (id: string, key: string, name: string): BuildUnit => ({ id, key, name, kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1",
    sourceId: "s1", pageFrom: 9, pageTo: 9, inCall: true });
  const f = (key: string, u: string, subject: string): BuilderFactReply => ({ key, unit: u, facet: "definition", type: "definition", tier: "T2", subject,
    relation: "ist", value: SUM, qualifier: "-", direction: "none", system: "-", set: "", pos: "-", alsoCalled: "-", page: 9, anchor: `„${SUM}“` });
  const built = reduceBuild({ facts: [f("F1", "U1", "Mittelwert"), f("F2", "U2", "Median")], sets: [], contrasts: [], procs: [], newUnits: [], statuses: [] },
    { mode: "units", units: [unit("u1", "U1", "Mittelwert"), unit("u2", "U2", "Median")], pages: [p], names: nameLexicon([p]), existing: [],
      caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) }).facts;
  const mw = built.find((x) => x.key === "F1"), md = built.find((x) => x.key === "F2"), median = slots("Median", SUM, lage);
  check("5a. the Mittelwert definition is anchored for the verifier (risk, subject_from_heading); the same line as a Median fact is soft (slot_word_missing:subject:median, 2026-11-06: the verifier's) and loses the dedupe to it (HEAD: both dropped)",
    mw?.status === "anchored" && !!mw.risk && (mw.note ?? "").includes("subject_from_heading")
    && md?.status === "dropped" && md.note === "duplicate_of:F1" && median.soft && median.codes.includes("slot_word_missing:subject:median"),
    [[mw?.status, mw?.note, mw?.risk], [md?.status, md?.note, md?.risk], median]);
}

// 6. The bars (review): every page here gave a first draft's rule a false parent; HEAD and the fix give none.
console.log("the bars: no parent (review)");
{
  const none = (lines: string[], anchor: string, subject: string, word: string, also: string | null = null) => {
    const p = page(lines);
    return nearestHeading(anchor, p) === also && drops(subject, anchor, p, word);
  };
  check("6a. a short comma item is no statement: „- Mittelwert“ never heads „- Median, Modus und Spannweite“",
    none(["Kennwerte", "- Mittelwert", "- Median, Modus und Spannweite"], "Median, Modus und Spannweite", "Mittelwert", "mittelwert"));
  check("6b. a capitalised lead names its own subject: „- Stichprobe“ never heads „- Messung: Fragebogen …“",
    none(["Studiendesign", "- Stichprobe", "- umfasst 120 Studierende aus drei Hochschulen im ersten Semester",
      "- Messung: Fragebogen zur Prüfungsangst vor und nach der Klausur"], "Messung: Fragebogen zur Prüfungsangst vor und nach der Klausur", "Stichprobe", "stichprobe"));
  const LEAD_IN = "Erfassung der Antwortzeiten in jedem einzelnen Durchgang des Versuchs";
  check("6c. a lead-in in the run (> 6 words) heads its own items: „- Experiment“ never heads the item under „- Erfassung der Antwortzeiten …:“",
    none(["Methoden", "- Experiment", "- gezielte Variation eines Faktors, um seine Wirkung auf die Messwerte zu prüfen", `- ${LEAD_IN}:`,
      "- Mittelwert und Streuung der Reaktionszeiten über alle Durchgänge hinweg"], "Mittelwert und Streuung der Reaktionszeiten über alle Durchgänge hinweg",
    "Experiment", "experiment", LEAD_IN));
  check("6d. parallel siblings and a negation first are no parent: „- Normalverteilung der Werte“ ⏎ „- Normalverteilung der Residuen …“, „- Keine Robustheit …“",
    none(["Annahmen der Varianzanalyse", "- Normalverteilung der Werte", "- Normalverteilung der Residuen in jeder Gruppe des Modells, geprüft mit dem Q-Q-Plot"],
      "Normalverteilung der Residuen in jeder Gruppe des Modells, geprüft mit dem Q-Q-Plot", "Werte", "werte")
    && none(["Kritik am t-Test", "- Keine Robustheit gegen Ausreißer", "- schiefe Verteilungen bei kleinen Stichproben verzerren den t-Wert zusätzlich"],
      "schiefe Verteilungen bei kleinen Stichproben verzerren den t-Wert zusätzlich", "Robustheit", "robustheit"));
  check("6e. one arrow after a list may sum it up: the last bullet never heads it (SUBJECT „Median“ on „→ beide beschreiben …“ drops)",
    none(["Lagemaße", "- Der Mittelwert nutzt alle Werte", "- Der Median nutzt nur die Rangfolge", "→ beide beschreiben die Mitte einer Verteilung"],
      "→ beide beschreiben die Mitte einer Verteilung", "Median", "median"));
  check("6f. an arrow under a figure label hangs under no bullet: „- Sonderform dichotom …“ never heads „METRISCH“ ⏎ „→ echte Zahlen …“",
    none(["Skalenniveaus", "- Sonderform dichotom: nur zwei Ausprägungen, keine echten Zahlen", "METRISCH", "→ echte Zahlen, Rechenoperationen möglich",
      "- ordinal: Rangfolge ohne gleiche Abstände", "→ Median und Perzentile sind erlaubt"], "→ echte Zahlen, Rechenoperationen möglich", "dichotom", "dichotom"));
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
