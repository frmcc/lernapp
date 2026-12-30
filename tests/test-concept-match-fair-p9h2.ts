// @suite conceptmatch
/**
 * Konzept-Lernen team engine — the seventh live run's two unfair keys and its bound trap (P9h2 K7, Must 3), pure;
 * fourth file of conceptmatch. Natural answers code marked wrong on live items, each beside its still-refused
 * counterpart: a VALUE key printed after its own label (run 7's L15, a „Label: N Einheit“ key: its number with its unit a
 * hard closer term, rounded no match; R3 retired for naming the label noun) — the lead goes and a rest that opens
 * with its number is a number key (`team-item-keys.ts › valueLead`, `› reverseKey`); an arrow key (L36 „↓“:
 * „erniedrigt“, „sinkt“, „vermindert“ wrong, „verringert“ a closer term) takes its direction in words
 * (`concept-match-shapes.ts › statesArrow`, `concept-lexicon.ts › DIRECTION_DOWN` with „erniedrig*“); a bound word
 * before a number is its sign (L42, a „Label < N Einheit/ml“ key: „unter N …“ a hard number refusal;
 * `› withBoundSigns` in `concept-match-world.ts › numberRule` and `› numberWords`). Test content: statistics (root rule 12).
 * [P9h2 review] §5: an arrow answer passes only bare (P9H2-COR-1: an alternative, a no-change or hedge word stays wrong;
 * its direction among other words or its state word goes to the micro-grader), the L36 panel's residual direction
 * words, a duration's „lang“ (L15's panel), and a bound before the key's number (P9H2-COR-2: the comparatives of age,
 * time and frequency are signs, „ab“ and an unlisted comparative go to the micro-grader, never the hard refusal).
 * No model, no database (the attempt grader is imported with an unused scratch URL).
 */
// SECTIONS (grep "^// §"):
//   §1 a VALUE key's label lead · §2 an arrow key's direction · §3 a bound word before a number · §4 the attempt route ·
//   §5 [P9h2 review] arrow answers beside their direction, the residual words, a bound the matcher cannot read
import os from "node:os";
import path from "node:path";
import type { ItemSecret, ModuleLexicon, NumberKey, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { answerLeaks } from "../src/lib/concepts/concept-item-cues";
import { overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { BOUND_SIGNS, NUMBER_FILLERS, UNIT_SLASH_WORDS, arrowNear, arrowOf, statesArrow, unknownBound, withBoundSigns } from "../src/lib/concepts/concept-match-shapes";
import { directionsOf, normalizeDe, signalsOf } from "../src/lib/concepts/concept-normalize";
import { prepare } from "../src/lib/concepts/concept-term-forms";
import { reverseKey, valueLead } from "../src/lib/team/team-item-keys";
import { LEXICON, concept, ctxWith, cue, eq, fact, reasonsOf, term } from "./team-items-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const key = (label: string, extra: Partial<TermKey> = {}): TermKey => ({ label, ownerId: `fact:${label}`, slotType: "other", pending: [], accept: [{ form: label, origin: "key" }], ...extra });
const numberKey = (label: string, value: number, unit: string | null, accept: string[] = []): TermKey => {
  const number: NumberKey = { id: `fact:${label}`, label, value, decimals: 0, unit, tolerance: "exact", anchor: `Ziel: ${label}`, page: 9 };
  return key(label, { slotType: "number", number, accept: [{ form: label, origin: "key" }, ...accept.map((form) => ({ form, origin: "page" as const }))] });
};
/** Code's grade and then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, cueText: string | null = null, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue: cueText }), cueText);
const verdicts = (answers: string[], k: TermKey, cueText: string | null = null, ctx: MatchContext = {}) => answers.map((a) => via(a, k, cueText, ctx).verdict);
const all = (answers: string[], verdict: TermMatch["verdict"], k: TermKey, cueText: string | null = null, ctx: MatchContext = {}) => verdicts(answers, k, cueText, ctx).every((v) => v === verdict);

// §1 a VALUE key's label lead (L15, R3)
console.log("P9h2 — a VALUE key printed after its own label");
const value = { keySlot: "value" } as const;
check("valueLead: „Bearbeitungszeit: 120 Minuten“ → „120 Minuten“, a number; „Verfahren: Bootstrap“ → „Bootstrap“, no number",
  eq(valueLead(value, "Bearbeitungszeit: 120 Minuten"), { rest: "120 Minuten", number: true }) && eq(valueLead(value, "Verfahren: Bootstrap"), { rest: "Bootstrap", number: false }));
check("…a sign or a rounding word may open the number („Ziel: < 5 %“, „Dauer: ca. 120 Minuten“), the space may be missing („Dauer:120 Minuten“); two numbers are no number key",
  valueLead(value, "Ziel: < 5 %")?.number === true && valueLead(value, "Dauer: ca. 120 Minuten")?.number === true && eq(valueLead(value, "Dauer:120 Minuten"), { rest: "120 Minuten", number: true })
  && valueLead(value, "Alter: 18 bis 65 Jahre")?.number === false);
check("no lead: a parenthesised rest (`cleanKeyLabel`'s „signifikant: (p < .05)“), a lead with a digit, four words, a SUBJECT key, a ratio",
  [valueLead(value, "signifikant: (p < .05)"), valueLead(value, "Studie 2: 120 Personen"), valueLead(value, "Dauer der gesamten Erhebung: 120 Minuten"),
    valueLead({ keySlot: "subject" }, "Bearbeitungszeit: 120 Minuten"), valueLead(value, "Verhältnis 2:1")].every((x) => x === null));
const HT = fact("F-ht", { conceptId: "C-ht", type: "property", facet: "properties", subject: "Hauptstudie", relation: ":", value: "Bearbeitungszeit: 120 Minuten", keySlot: "value", page: 9,
  anchor: "Bearbeitungszeit: 120 Minuten", accept: [{ form: "Bearbeitungszeit: 120 Minuten", origin: "key" }] });
const PILOT = fact("F-pilot", { conceptId: "C-pilot", type: "property", facet: "properties", subject: "Pilotstudie", relation: ":", value: "5 - 12 Minuten", keySlot: "value", page: 8,
  anchor: "Pilotstudie: 5 - 12 Minuten" });
const LEX: ModuleLexicon = { ...LEXICON, terms: [...LEXICON.terms, term("fact:F-ht", "fact", "F-ht", "Bearbeitungszeit: 120 Minuten", [], "other"), term("fact:F-pilot", "fact", "F-pilot", "5 - 12 Minuten", [], "other")] };
const slides = new Map([["S1|8", { title: "Pilotstudie", text: "Pilotstudie: 5 - 12 Minuten" }], ["S1|9", { title: "Hauptstudie", text: "Hauptstudie\nBearbeitungszeit: 120 Minuten" }]]);
const pages = new Map([["S1|8", "Pilotstudie: 5 - 12 Minuten"], ["S1|9", "Hauptstudie\nBearbeitungszeit: 120 Minuten"]]);
const ctx = ctxWith([HT, PILOT], { lexicon: LEX, slides, pages }, [], [concept("C-ht", "Hauptstudie", { kind: "Study" }), concept("C-pilot", "Pilotstudie", { kind: "Study" })]);
const K = reverseKey(ctx, HT, []).key;
check("reverseKey: label „120 Minuten“, a number key (value 120, unit „Minuten“, the NumberKey keeps the whole line), no pending form of its own line",
  K.label === "120 Minuten" && K.slotType === "number" && K.number?.value === 120 && K.number?.unit === "Minuten" && K.number?.label === "Bearbeitungszeit: 120 Minuten"
  && eq(K.accept, [{ form: "120 Minuten", origin: "key" }]) && eq(K.pending, []), K);
const OLD = key("Bearbeitungszeit: 120 Minuten");   // the key before P9h2 (slot other, the whole line)
const HT_CUE = "Wie viele Minuten dauert die Bearbeitung in der Hauptstudie?";
check("before P9h2 the whole line was the key: „120 Minuten“ a closer term to the pilot's „5 - 12 Minuten“ (run 7's L15 trap), „ca. 120 Minuten“ never correct ([P9h5b, call 5] a closer term of no list: the micro-grader's)",
  via("120 Minuten", OLD, HT_CUE, { lexicon: LEX }).refusal === "closer_term" && via("ca. 120 Minuten", OLD, HT_CUE, { lexicon: LEX }).verdict === "pending"
  && via("ca. 120 Minuten", OLD, HT_CUE, { lexicon: LEX }).refusal === "closer_term",
  [via("120 Minuten", OLD, HT_CUE, { lexicon: LEX }), via("ca. 120 Minuten", OLD, HT_CUE, { lexicon: LEX })]);
const natural15 = ["120 Minuten", "120", "ca. 120 Minuten", "etwa 120 Minuten", "Bearbeitungszeit 120 Minuten", "Bearbeitungszeit: 120 Minuten"];
check("now every natural answer is correct by code", all(natural15, "correct", K, HT_CUE, { lexicon: LEX }), verdicts(natural15, K, HT_CUE, { lexicon: LEX }));
const counter15 = ["12 Minuten", "5 - 12 Minuten", "über 120 Minuten", "1200 Minuten", "120 Sekunden", "ca. 12 Minuten"];
check("…another number, the pilot's range, a bound, another unit stay wrong", all(counter15, "wrong", K, HT_CUE, { lexicon: LEX }), verdicts(counter15, K, HT_CUE, { lexicon: LEX }));
const LEAD_CUE = "Wie viele Minuten beträgt die Bearbeitungszeit der Hauptstudie?";
check("a cue naming the label noun leaks nothing of the key („bearbei…“ leaked from the whole line: run 7's R3)",
  eq(answerLeaks(LEAD_CUE, [K.label, ...K.accept.map((a) => a.form)]), []) && answerLeaks(LEAD_CUE, [OLD.label]).length > 0, answerLeaks(LEAD_CUE, [OLD.label]));
const drafted = reasonsOf(ctx, "F1", "F-ht", cue("F1", "reverse", LEAD_CUE));
check("…so its reverse draft passes code (before P9h2: answer_in_cue)", eq(drafted, []), drafted);
const BOOT = fact("F-boot", { conceptId: "C-ht", type: "property", facet: "properties", subject: "Hauptstudie", relation: ":", value: "Verfahren: Bootstrap", keySlot: "value", page: 9 });
const KB = reverseKey(ctxWith([BOOT], { slides, pages }), BOOT, []).key;
check("a lead before a word goes too, and the key stays a term key („Bootstrap“, slot other)", KB.label === "Bootstrap" && KB.slotType === "other" && !KB.number, KB);

// §2 an arrow key's direction (L36)
console.log("P9h2 — an arrow key takes its direction in words");
check("„erniedrig*“ is a downward direction word now (UP's „erhoeh*“ had no counterpart)",
  eq([...directionsOf(normalizeDe("erniedrigt"))], ["down"]) && eq([...directionsOf(normalizeDe("erhöht"))], ["up"]) && signalsOf("Der Kennwert ist erniedrigt.").down);
check("arrowOf: a bare arrow names its direction (⬇ normalises to ↓); two arrows, a word beside it or no arrow name none",
  arrowOf("↓") === "down" && arrowOf("↑") === "up" && arrowOf("⬇") === "down" && [arrowOf("↓↓"), arrowOf("Standardfehler ↓"), arrowOf("sinkt"), arrowOf("-")].every((x) => x === null));
const DOWN = key("↓", { ownerId: "F-se-n" });
const UP = key("↑", { ownerId: "F-power-n" });
const SE_CUE = "In welche Richtung verändert sich der Standardfehler, wenn der Stichprobenumfang wächst?";
const LEX_DIR: ModuleLexicon = { ...LEXICON, terms: [...LEXICON.terms, term("fact:F-geringer", "fact", "F-geringer", "geringer", [], "other")] };
const naturalDown = ["sinkt", "erniedrigt", "vermindert", "verringert", "nimmt ab", "wird kleiner", "Der Standardfehler sinkt", "↓"];
check("„↓“: „sinkt“, „erniedrigt“, „vermindert“, „verringert“ (no closer term „geringer“), „nimmt ab“, „wird kleiner“ are correct by code",
  all(naturalDown, "correct", DOWN, SE_CUE, { lexicon: LEX_DIR }), verdicts(naturalDown, DOWN, SE_CUE, { lexicon: LEX_DIR }));
const counterDown = ["steigt", "erhöht", "↑", "nicht erniedrigt", "steigt oder sinkt", "bleibt gleich", "hoch"];
check("…the other direction, both, a negated one, none, the other state („hoch“) stay wrong (the state „niedrig“: §5)", all(counterDown, "wrong", DOWN, SE_CUE, { lexicon: LEX_DIR }), verdicts(counterDown, DOWN, SE_CUE, { lexicon: LEX_DIR }));
check("„↑“ mirrors it: „steigt“, „erhöht“, „nimmt zu“ correct, „sinkt“, „erniedrigt“ wrong",
  eq(verdicts(["steigt", "erhöht", "nimmt zu", "sinkt", "erniedrigt"], UP, "Wie verändert sich die Teststärke mit dem Stichprobenumfang?"), ["correct", "correct", "correct", "wrong", "wrong"]));
check("only a bare arrow key reads words: a term key „sinkt“ or a number key never", !statesArrow("erniedrigt", "sinkt") && !statesArrow("sinkt", "< 5 %") && statesArrow("sinkt", "↓"));

// §3 a bound word before a number (L42)
console.log("P9h2 — a bound word before a number is its sign");
check("BOUND_SIGNS pinned: unter, unterhalb, weniger/kleiner/niedriger/[review] geringer/kürzer/jünger/früher/seltener als, under, below, less/fewer/lower/smaller/shorter/younger/earlier than → <; the mirror → >",
  eq(BOUND_SIGNS.map(([w, s]) => `${w.join(" ")}${s}`), ["unter<", "unterhalb<", "weniger als<", "kleiner als<", "niedriger als<", "geringer als<", "kuerzer als<", "juenger als<", "frueher als<",
    "seltener als<", "under<", "below<", "less than<", "fewer than<", "lower than<", "smaller than<", "shorter than<", "younger than<", "earlier than<",
    "ueber>", "oberhalb>", "mehr als>", "groesser als>", "hoeher als>", "laenger als>", "aelter als>", "spaeter als>", "haeufiger als>", "oefter als>",
    "over>", "above>", "more than>", "greater than>", "higher than>", "larger than>", "longer than>", "older than>", "later than>"]) && eq([...UNIT_SLASH_WORDS], ["pro", "per"]));
const before = prepare("über mindestens 14 Tage"), word = prepare("unter der Nachweisgrenze");
check("withBoundSigns: „mehr als 2 Gruppen“ → „> 2“, „unter 5 %“ → „< 5“; a bound before a word stays the same form",
  eq(withBoundSigns(prepare("mehr als 2 Gruppen")).signs, [">"]) && eq(withBoundSigns(prepare("unter 5 %")).tokens, ["<", "5", "%"])
  && withBoundSigns(before) === before && withBoundSigns(word) === word);
const QUOTE = numberKey("Abbruchquote < 5 %", 5, "%", ["< 5 %"]);
const Q_CUE = "Welches Ziel gilt für die Abbruchquote der Studie?";
const natural42 = ["< 5 %", "unter 5 %", "weniger als 5 %", "Abbruchquote unter 5 Prozent", "kleiner als 5 %", "less than 5 %"];
check("„Abbruchquote < 5 %“: „unter“, „weniger als“, „kleiner als“, “less than” read as „<“ — correct by code (before P9h2: the number refusal)",
  all(natural42, "correct", QUOTE, Q_CUE), verdicts(natural42, QUOTE, Q_CUE));
const counter42 = ["über 5 %", "mehr als 5 %", "> 5 %", "5 %", "unter 50 %", "mindestens 5 %", "above 5 %"];
check("…the other bound, no bound, another number, a bound with its edge stay wrong", all(counter42, "wrong", QUOTE, Q_CUE), verdicts(counter42, QUOTE, Q_CUE));
const WORDED = numberKey("unter 5 %", 5, "%");
check("a key printed with the word takes the sign: „< 5 %“ correct, „> 5 %“ and „über 5 %“ wrong",
  eq(verdicts(["< 5 %", "unter 5 %", "> 5 %", "über 5 %"], WORDED, Q_CUE), ["correct", "correct", "wrong", "wrong"]));
const PER_WEEK = numberKey("Abbrüche < 3 Fälle/Woche", 3, "Fälle/Woche", ["< 3 Fälle/Woche"]);
check("a unit with „/“ takes „pro“: „unter 3 Fälle pro Woche“ correct, „über 3 Fälle pro Woche“ wrong; a unit without „/“ never",
  eq(verdicts(["unter 3 Fälle pro Woche", "weniger als 3 Fälle/Woche", "über 3 Fälle pro Woche"], PER_WEEK, "Welches Ziel gilt für die Abbrüche?"), ["correct", "correct", "wrong"])
  && via("unter 5 pro %", QUOTE, Q_CUE).verdict !== "correct");
check("a flipped sign on a key without a NumberKey stays the number refusal („p über .05“ for „p < .05“)",
  via("p über .05", key("p < .05"), "Wann ist der Test signifikant?").refusal === "number" && via("p < .05", key("p < .05")).verdict === "correct");

// §5 [P9h2 review] arrow answers beside their direction, the residual words, a bound the matcher cannot read
console.log("P9h2 review — an arrow answer passes bare; the state, extra words and an unread bound go to the micro-grader");
const hedgedDown = ["erniedrigt oder normal", "sinkt oder bleibt gleich", "erniedrigt oder unverändert", "sinkt bzw. bleibt konstant", "vielleicht sinkt er", "eventuell erniedrigt",
  "erst sinkt er, dann bleibt er gleich", "sinkt – oder doch nicht?", "eher erniedrigt"];
check("P9H2-COR-1: an alternative, a no-change or hedge word beside the direction stays wrong (before the review: correct by code), as before P9h2",
  all(hedgedDown, "wrong", DOWN, SE_CUE, { lexicon: LEX_DIR }) && hedgedDown.every((a) => !statesArrow(a, "↓", SE_CUE) && !arrowNear(a, "↓")),
  verdicts(hedgedDown, DOWN, SE_CUE, { lexicon: LEX_DIR }));
const bareDown = ["deutlich erniedrigt", "sinkt ab", "er nimmt deutlich ab", "Der Standardfehler wird kleiner", "↓ (erniedrigt)"];
check("…a degree word, the particle „ab“, a separable verb's gap, the cue's own words and the arrow beside its word stay correct by code",
  all(bareDown, "correct", DOWN, SE_CUE, { lexicon: LEX_DIR }), verdicts(bareDown, DOWN, SE_CUE, { lexicon: LEX_DIR }));
const ECHO_CUE = "Sinkt der Standardfehler, oder bleibt er gleich, wenn der Stichprobenumfang wächst?";
check("…a hedge or no-change word never passes, even when the cue holds it („bleibt gleich“), and a separable verb's gap words count („nimmt bei Frauen ab“: the micro-grader)",
  eq(verdicts(["sinkt oder bleibt gleich", "er sinkt"], DOWN, ECHO_CUE), ["wrong", "correct"]) && !statesArrow("nimmt bei Frauen ab", "↓", SE_CUE)
  && via("nimmt bei Frauen ab", DOWN, SE_CUE).verdict === "pending", verdicts(["sinkt oder bleibt gleich", "er sinkt"], DOWN, ECHO_CUE));
const nearDown = ["niedrig", "kleiner bei großen Stichproben", "sinkt bei großen Stichproben"];
check("K7: the arrow's state („niedrig“) and its direction among other words go to the micro-grader (pending), never code's correct; the cue decides a lab arrow from a change arrow",
  eq(verdicts(nearDown, DOWN, SE_CUE, { lexicon: LEX_DIR }), ["pending", "pending", "pending"]) && nearDown.every((a) => !statesArrow(a, "↓", SE_CUE))
  && !statesArrow("sinkt bei Frauen", "↓", SE_CUE) && eq(verdicts(["hoch", "nicht niedrig", "niedrig oder normal"], DOWN, SE_CUE), ["wrong", "wrong", "wrong"])
  && via("hoch", UP, "Wie verändert sich die Teststärke?").verdict === "pending", verdicts(nearDown, DOWN, SE_CUE, { lexicon: LEX_DIR }));
check("K7: „abgesenkt“, „herabgesetzt“, „abgefallen“ state a fall, „angehoben“, „heraufgesetzt“ a rise (L36's panel); negated or the other way they stay wrong",
  eq(verdicts(["abgesenkt", "herabgesetzt", "abgefallen", "nicht abgesenkt", "angehoben"], DOWN, SE_CUE), ["correct", "correct", "correct", "wrong", "wrong"])
  && eq(verdicts(["angehoben", "heraufgesetzt", "abgesenkt"], UP, "Wie verändert sich die Teststärke?"), ["correct", "correct", "wrong"])
  && eq([...directionsOf(normalizeDe("Absenkung"))], ["down"]) && eq([...directionsOf(normalizeDe("Anhebung"))], ["up"]));
check("K7: a duration's „lang“ claims nothing („120 Minuten lang“ correct, L15's panel); „später“ and a bound beside it stay wrong",
  NUMBER_FILLERS.has("lang") && eq(verdicts(["120 Minuten lang", "120 Minuten später", "über 120 Minuten lang"], K, HT_CUE, { lexicon: LEX }), ["correct", "wrong", "wrong"]));
const MONTHS_CUE = "Wie lange dauerte die Erhebung mindestens?";
const SIX = key("mehr als 6 Monate"), SIX_N = numberKey("mehr als 6 Monate", 6, "Monate");
check("P9H2-COR-2: a comparative of time is a sign — „länger als 6 Monate“ for „mehr als 6 Monate“: the number key correct, the term key the micro-grader (before the review: the hard number refusal)",
  eq(verdicts(["länger als 6 Monate", "kürzer als 6 Monate", "länger als 7 Monate"], SIX_N, MONTHS_CUE), ["correct", "wrong", "wrong"])
  && via("länger als 6 Monate", SIX, MONTHS_CUE).verdict === "pending" && via("kürzer als 6 Monate", SIX, MONTHS_CUE).refusal === "number");
const AGE = "Welche Teilnehmenden wurden ausgeschlossen?", U18 = key("unter 18 Jahren"), O65 = numberKey("über 65 Jahre", 65, "Jahre");
check("…of age: „jünger als 18 Jahre“ for „unter 18 Jahren“ the micro-grader, „älter als 18 Jahre“ the refusal; „älter als 65 Jahre“ for the number key „über 65 Jahre“ correct, „jünger als 65 Jahre“ wrong",
  via("jünger als 18 Jahre", U18, AGE).verdict === "pending" && via("älter als 18 Jahre", U18, AGE).refusal === "number"
  && eq(verdicts(["älter als 65 Jahre", "jünger als 65 Jahre"], O65, AGE), ["correct", "wrong"]));
check("…a bound the matcher cannot read before the key's number („ab 65 Jahren“, „tiefer als 30“) is no refusal: the micro-grader decides; another number is still refused",
  unknownBound(withBoundSigns(prepare("ab 65 Jahren"))) && unknownBound(prepare("n tiefer als 30")) && !unknownBound(withBoundSigns(prepare("mehr als 30"))) && !unknownBound(prepare("als 30"))
  && via("ab 65 Jahren", O65, AGE).verdict === "pending" && via("ab 66 Jahren", O65, AGE).refusal === "number"
  && via("n tiefer als 30", key("n unter 30")).verdict === "pending" && via("n tiefer als 40", key("n unter 30")).refusal === "number");
const SMALL = key("n unter 30"), geringer = via("n geringer als 30", SMALL, "Ab welcher Stichprobengröße gilt eine Stichprobe als klein?");
check("…„n geringer als 30“ for the term key „n unter 30“ is no_match again, its override allowed (before the review: the hard number refusal, no override); „n größer als 30“ refused",
  geringer.refusal === "no_match" && overrideAllowed(geringer, "reverse_cue", false).allowed && via("n größer als 30", SMALL).refusal === "number", geringer);

// §4 the attempt route
async function attemptRoute() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-match-p9h2-never-queried.db")}`;   // the attempt grader's module builds a client; it is never queried
  const { gradeAnswer } = await import("../src/lib/concepts/concept-attempt-grade");
  type Item = Parameters<typeof gradeAnswer>[0];
  const run = (k: TermKey, cueText: string, text: string) => {
    const secret: ItemSecret = { family: "reverse_cue", key: k };
    const item = { id: "I1", family: "reverse_cue", form: null, text: cueText } as unknown as Item;
    return gradeAnswer(item, secret, { text } as Parameters<typeof gradeAnswer>[2], { lexicon: null, exp: 0, chainLast: false });
  };
  const graded = [run(K, HT_CUE, "120 Minuten"), run(DOWN, SE_CUE, "erniedrigt"), run(QUOTE, Q_CUE, "unter 5 %")];
  // [owner, 2026-10-23] every key is the AI's (pending, ONE micro task): code's reading stays its hint
  const read = (g: (typeof graded)[number]) => [g.status, g.grader, (g.codeResult as { verdict?: string }).verdict].join();
  check("gradeAnswer: the three natural answers read correct by code, the AI's to grade", graded.every((g) => read(g) === "pending,micro,correct"), graded.map(read));
  const wrong = [run(DOWN, SE_CUE, "erhöht"), run(QUOTE, Q_CUE, "über 5 %")];
  check("…and their counter-answers read wrong", wrong.every((g) => read(g) === "pending,micro,wrong"), wrong.map(read));
}

async function main() {
  await attemptRoute();
  if (failures) {
    console.error(`\nconceptmatch (P9h2): ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptmatch (P9h2): all checks passed (label leads, arrow keys, bound signs)");
}
void main();
