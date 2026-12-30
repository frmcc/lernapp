// @suite conceptmatch
/**
 * Konzept-Lernen team engine — the fifth live run's grading finding (P9g Should 3), pure; third file of
 * conceptmatch. Natural answers code marked wrong on live items: a rounding word before a number
 * (the run's L23, L24), a percent sign on a bare chart value (L34), one word of the key's stem (L53), a
 * „none“ answer to a key that says none (L1), and a title of the key's unit printed by its fact's stem
 * (L21: pending, never correct by code). Each fix sits beside its still-refused counterpart: another
 * number, a hedge between two numbers, a bound, another unit, a long tail, another term of the module,
 * another class, a sub-topic title. Plus Must 5's grading side: a forward cue whose expansion line is
 * non-core passes on what it asks. Test content: statistics (root rule 12). No model, no database (the
 * attempt grader is imported with an unused scratch URL).
 */
// SECTIONS (grep "^// §"):
//   §1 a number's rounding word and unit · §2 stems · §3 none · §4 the attempt route · §5 a title of the key's unit · §6 Must 5
import os from "node:os";
import path from "node:path";
import type { ItemElement, ItemSecret, LexiconTerm, NumberKey, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { ROUNDING_WORDS, STEM_MIN, STEM_TAIL, saysNone, stemSiblings } from "../src/lib/concepts/concept-match-shapes";
import { prepare } from "../src/lib/concepts/concept-term-forms";
import { decideMicro } from "../src/lib/concepts/concept-verdicts";
import type { DraftUnit } from "../src/lib/team/team-item-drafts";
import { reverseKey } from "../src/lib/team/team-item-keys";
import { concept, ctxWith, fact } from "./team-items-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const key = (label: string, extra: Partial<TermKey> = {}): TermKey => ({ label, ownerId: `fact:${label}`, slotType: "term", pending: [], accept: [{ form: label, origin: "key" }], ...extra });
const numberKey = (label: string, value: number, unit: string | null): TermKey => {
  const number: NumberKey = { id: `fact:${label}`, label, value, decimals: 0, unit, tolerance: "exact", anchor: `Stichprobe: ${label}`, page: 4 };
  return key(label, { slotType: "number", number });
};
const term = (id: string, label: string): LexiconTerm => ({ id, ownerKind: "concept", ownerId: id, label, forms: [], slotType: "term" });
const is = (m: TermMatch, verdict: TermMatch["verdict"], refusal: TermMatch["refusal"] = null) => m.verdict === verdict && m.refusal === refusal;
/** Code's grade and then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue }), cue);
const verdicts = (answers: string[], k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => answers.map((a) => via(a, k, cue, ctx).verdict);

// §1 a number's rounding word and unit (L23, L24, L34)
console.log("P9g — a rounding word before a number, a percent on a bare number");
const N120 = numberKey("120 Personen", 120, "Personen");
const SIZE_CUE = "Wie viele Personen umfasste die Stichprobe der Hauptstudie?";
check("ROUNDING_WORDS pinned (ca., circa, zirka, etwa, ungefähr, rund, annähernd, about, approx., around, roughly)",
  eq([...ROUNDING_WORDS], ["ca", "circa", "zirka", "etwa", "ungefaehr", "rund", "annaehernd", "about", "approx", "approximately", "around", "roughly"]));
check("„ca./etwa/circa/rund/ungefähr 120 Personen“ and „ca. 120“ grade as „120 Personen“ (the run's L24: before P9g no_match)",
  ["ca. 120 Personen", "etwa 120 Personen", "circa 120 Personen", "rund 120 Personen", "ungefähr 120 Personen", "ca. 120"].every((a) => is(gradeTerm(a, N120, { cue: SIZE_CUE }), "correct")));
check("…a range key without a NumberKey too: „ca. 5-12 Wochen“ for „5 - 12 Wochen“ (L23)",
  is(gradeTerm("ca. 5-12 Wochen", key("5 - 12 Wochen", { slotType: "number" })), "correct") && is(gradeTerm("ca. 5–12 Wochen", key("5 - 12 Wochen", { slotType: "number" })), "correct"));
check("another number behind the rounding word stays the number refusal: „ca. 12 Personen“ for „120 Personen“, „etwa 10 Wochen“ for „5 - 12 Wochen“",
  is(gradeTerm("ca. 12 Personen", N120), "wrong", "number") && is(gradeTerm("etwa 10 Wochen", key("5 - 12 Wochen", { slotType: "number" })), "wrong", "number"));
check("a hedge between two numbers stays refused: „ca. 100 oder 120 Personen“, „zwischen 100 und 120“",
  is(gradeTerm("ca. 100 oder 120 Personen", N120), "wrong", "number") && is(gradeTerm("zwischen 100 und 120", N120), "wrong", "number"));
check("a bound is no rounding word („mindestens 120 Personen“), and one after the number stays a word: code says wrong; [P9h2] „über 120 Personen“ reads as „> 120“, the number refusal",
  ["mindestens 120 Personen", "120 Personen ca."].every((a) => is(gradeTerm(a, N120), "wrong", "no_match")) && is(gradeTerm("über 120 Personen", N120), "wrong", "number"));
const BARE = numberKey("11", 11, null);
check("a bare number key takes a percent sign: „11 %“, „11%“, „11 Prozent“, „ca. 11 %“ for the chart value „11“ (L34: before P9g no_match)",
  ["11 %", "11%", "11 Prozent", "ca. 11 %"].every((a) => is(gradeTerm(a, BARE), "correct")) && is(gradeTerm("11", BARE), "correct"));
check("…another number, another unit, or a key with a unit of its own stays wrong: „12 %“; „11 Jahre“; „11 %“ for „11 Punkte“",
  is(gradeTerm("12 %", BARE), "wrong", "number") && is(gradeTerm("11 Jahre", BARE), "wrong", "no_match") && is(gradeTerm("11 %", numberKey("11 Punkte", 11, "Punkte")), "wrong", "no_match"));

// §2 stems (L53)
console.log("P9g — one word of the key's stem goes to the micro-grader");
check("STEM_MIN and STEM_TAIL pinned; `stemSiblings` reads letters only and never one word", STEM_MIN === 8 && STEM_TAIL === 4
  && stemSiblings("standardisiert", "standardisierung") && !stemSiblings("standardisierung", "standardisierung") && !stemSiblings("faktor-a", "faktor-ab"));
const STD = key("Standardisierung");
check("„standardisiert“, „Standardisierer“ for „Standardisierung“ and „Mehrebenenmodellierer“ for „Mehrebenenmodellierung“ are pending; code's result keeps its no_match (the run's L53: before P9g wrong)",
  is(gradeTerm("standardisiert", STD), "wrong", "no_match") && is(via("standardisiert", STD), "pending", "no_match") && is(via("Standardisierer", STD), "pending", "no_match")
  && is(gradeTerm("Mehrebenenmodellierer", key("Mehrebenenmodellierung")), "wrong", "no_match") && is(via("Mehrebenenmodellierer", key("Mehrebenenmodellierung")), "pending", "no_match"));
check("a long tail is another word: „Standardabweichung“ for „Standardisierung“, „Signifikanzniveau“ for „Signifikanz“ stay wrong; a minimal pair stays one („Varianzheterogenität“)",
  is(via("Standardabweichung", STD), "wrong", "no_match") && is(via("Signifikanzniveau", key("Signifikanz")), "wrong", "no_match")
  && is(via("Varianzheterogenität", key("Varianzhomogenität")), "wrong", "minimal_pair"));
check("…a real different term of the module is no stem sibling: „Prädiktion“ for „Prädiktor“ is a closer term ([P9h5b, call 5] of no list: the micro-grader's, its refusal kept); an unrelated word no match",
  is(gradeTerm("Prädiktion", key("Prädiktor"), { lexicon: [term("C-pred", "Prädiktion")] }), "wrong", "closer_term")
  && is(via("Prädiktion", key("Prädiktor"), null, { lexicon: [term("C-pred", "Prädiktion")] }), "pending", "closer_term") && is(via("Kriterium", key("Prädiktor")), "wrong", "no_match"));
check("…only a one-word answer, never a word echoed from the cue",
  is(via("standardisiert nach z", STD), "wrong", "no_match") && is(via("standardisiert", STD, "Wie heißt es, wenn Rohwerte standardisiert werden?"), "wrong", "no_match"));

// §3 none (L1)
console.log("P9g — a „none“ answer to a key that says none goes to the micro-grader");
const NONE = key("kein Unterschied", { pending: ["keiner"] });
const NONE_CUE = "Welche Effekte zeigte die Kontrollbedingung?";
check('`saysNone`: „kein …“, „gar keine“, "none at all" say none; „weder … noch“, "neither … nor" neither; „nicht signifikant“ nothing',
  saysNone(prepare("kein Effekt")) === "none" && saysNone(prepare("gar keine")) === "none" && saysNone(prepare("none at all")) === "none"
  && saysNone(prepare("weder A noch B")) === "neither" && saysNone(prepare("neither A nor B")) === "neither" && saysNone(prepare("nicht signifikant")) === null);
check("„kein Effekt“ (its class from the cue), „weder A noch B“, „kein A- und kein B-Effekt“, „gar keiner“ are pending (L1: before P9g the first two wrong)",
  eq(verdicts(["kein Effekt", "weder A noch B", "kein A- und kein B-Effekt", "gar keiner"], NONE, NONE_CUE), ["pending", "pending", "pending", "pending"])
  && is(gradeTerm("kein Effekt", NONE, { cue: NONE_CUE }), "wrong", "no_match"));
check("…never correct by code; the key's own spelling and its pending form unchanged",
  is(via("kein Unterschied", NONE, NONE_CUE), "correct") && is(via("keiner", NONE, NONE_CUE), "pending"));
check("a none answer naming another class stays wrong: „kein Messfehler“", is(via("kein Messfehler", NONE, NONE_CUE), "wrong", "no_match"));
check("a none answer to a key that says something stays wrong: „keiner“, „weder A noch B“ for „Haupteffekt A“",
  eq(verdicts(["keiner", "weder A noch B"], key("Haupteffekt A"), "Welcher Effekt wurde signifikant?"), ["wrong", "wrong"]));
check("an answer that says something to a none key stays wrong: „ein großer Effekt“, „nicht signifikant“",
  eq(verdicts(["ein großer Effekt", "nicht signifikant"], NONE, NONE_CUE), ["wrong", "wrong"]));
check("P9f's routes unchanged: plural folding stays correct, a word behind „Non-“ never routes",
  is(via("Varianz", key("Varianzen")), "correct") && is(via("Responder", key("Non-Responder Gruppen")), "wrong", "no_match"));

// §4 the attempt route
async function attemptRoute() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-match-p9g-never-queried.db")}`;   // the attempt grader's module builds a client; it is never queried
  const { gradeAnswer } = await import("../src/lib/concepts/concept-attempt-grade");
  type Item = Parameters<typeof gradeAnswer>[0];
  const run = (k: TermKey, cue: string, text: string) => {
    const secret: ItemSecret = { family: "reverse_cue", key: k };
    const item = { id: "I1", family: "reverse_cue", form: null, text: cue } as unknown as Item;
    return gradeAnswer(item, secret, { text } as Parameters<typeof gradeAnswer>[2], { lexicon: null, exp: 0, chainLast: false });
  };
  const rounded = run(N120, SIZE_CUE, "ca. 120 Personen"), none = run(NONE, NONE_CUE, "kein Effekt"), stem = run(STD, "Wie heißt die z-Transformation von Rohwerten?", "standardisiert");
  // [owner, 2026-10-23] every key is the AI's (ONE micro task of type term): code's reading is its hint
  const term = (g: ReturnType<typeof run>, want: string) => g.status === "pending" && g.grader === "micro" && eq(g.task, { role: "grader_micro", type: "term" })
    && (g.codeResult as { verdict?: string }).verdict === want;
  check("gradeAnswer: a rounded number the AI's, code's reading correct; a none answer and a stem sibling the AI's, code's reading pending",
    term(rounded, "correct") && term(none, "pending") && term(stem, "pending"), [rounded, none, stem]);
  const other = run(N120, SIZE_CUE, "ca. 12 Personen");
  check("…another number: the AI's, code's reading wrong", term(other, "wrong"), other);
}

// §5 a title of the key's unit (L21)
function unitTitles() {
  console.log("P9g — a title of the key's unit its fact prints by the stem: pending");
  const unit = (id: string, name: string, pageFrom: number, pageTo = pageFrom): DraftUnit => ({ id, name, sourceId: "S1", pageFrom, pageTo });
  const sch = fact("F-sch", { conceptId: "C-sch", subject: "Schlussstatistik", value: "Schlüsse von der Stichprobe auf die Population (inferenzstatistische Verfahren)", page: 10,
    accept: [{ form: "Schlussstatistik", origin: "key" }], anchor: "Schlussstatistik: Schlüsse von der Stichprobe auf die Population (inferenzstatistische Verfahren)" });
  const slides = (p12: string): [string, { title: string; text: string }][] => [["S1|10", { title: "Schlussstatistik", text: "Schlussstatistik\nSchlüsse von der Stichprobe auf die Population" }],
    ["S1|11", { title: "Signifikanztest", text: "Signifikanztest\n…" }], ["S1|12", { title: "Statistik: - Grundlagen", text: `Statistik: - Grundlagen\nStammbaum\nder ${p12}\n[aus Bild gelesen]` }]];
  const keyOf = (units: DraftUnit[], p12 = "Inferenzstatistik", f = sch) => reverseKey(ctxWith([f], { units, slides: new Map(slides(p12)) }, [],
    [concept("C-sch", "Schlussstatistik"), concept("C-var", "Varianz")]), f, []).key;
  const own = [unit("C-sch", "Schlussstatistik", 10, 12), unit("C-var", "Varianz", 15)];
  const k = keyOf(own);
  check("„Stammbaum der Inferenzstatistik“ on a page only the key's unit covers, its fact printing „inferenzstatistische“: pending, never accepted (the run's L21)",
    k.pending.includes("Inferenzstatistik") && !k.accept.some((a) => a.form === "Inferenzstatistik"), k);
  const cue = "Wie heißt der Schluss von der Stichprobe auf die Population?";
  check("…graded: „Inferenzstatistik“ pending, a typo of it pending, the key correct, another word wrong",
    eq(["Inferenzstatistik", "Inferenzstatisitk", "Schlussstatistik", "Deskriptivstatistik"].map((a) => via(a, k, cue).verdict), ["pending", "pending", "correct", "wrong"]));
  check("a sub-topic title its fact does not print names nothing (P9e's pin): „Signifikanztest“ on p11, „Testtheorie“ on p12",
    !k.pending.includes("Signifikanztest") && !keyOf(own, "Testtheorie").pending.includes("Testtheorie"), keyOf(own, "Testtheorie"));
  // [P9h6, run-12 S3] every slide of the key's unit is read so, one another unit covers too (`team-item-page-forms.ts › slideForms`)
  const shared = keyOf([...own, unit("C-tree", "Testbaum", 12)]);
  check("…a page another unit covers too the same: pending, never accepted",
    shared.pending.includes("Inferenzstatistik") && !shared.accept.some((a) => a.form === "Inferenzstatistik"), shared);
}

// §6 Must 5: a forward cue's expansion line is non-core (the items slot's `team-item-drafts.ts › factDraft`)
function mustFive() {
  console.log("P9g — Must 5's grading side: the core is what the cue asks");
  const els: ItemElement[] = [{ id: "E1", text: "GLM = allgemeines lineares Modell", factIds: ["F-glm"], core: false, kind: "fact" },
    { id: "E2", text: "eher bei metrischen Kriterien, hier gute Interpretierbarkeit", factIds: ["F-glm"], core: true, kind: "fact" }];
  const answer = "Es passt eher bei metrischen Kriterien, hier gute Interpretierbarkeit.";
  const micro = (marks: { id: string; mark: "present" | "absent"; quote: string | null }[]) => decideMicro(els, { marks, confusion: null, note: null, answer, partners: [] }).verdict;
  check("decideMicro: the asked qualifier present, the unasked expansion absent → correct (no change in `concept-verdicts.ts` needed)",
    micro([{ id: "E1", mark: "absent", quote: null }, { id: "E2", mark: "present", quote: "eher bei metrischen Kriterien, hier gute Interpretierbarkeit" }]) === "correct");
  check("…the asked part missing is no pass", micro([{ id: "E1", mark: "absent", quote: null }, { id: "E2", mark: "absent", quote: null }]) === "wrong");
}

async function main() {
  await attemptRoute();
  unitTitles();
  mustFive();
  if (failures) {
    console.error(`\nconceptmatch (P9g): ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptmatch (P9g): all checks passed (rounding words, bare percent, stems, none answers, unit titles, Must 5)");
}
void main();
