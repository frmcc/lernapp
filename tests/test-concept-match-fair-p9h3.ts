// @suite conceptmatch
/**
 * Konzept-Lernen team engine — the eighth live run's unfair keys (P9h3 R3, Must 3 of „Real-run findings — eighth live run
 * (2026-10-03, width 6)“), pure; sixth file of conceptmatch. Natural answers code marked wrong on live items, each beside
 * its still-refused counter-answers:
 *   - a numbered frame's member (run 8's Kern reverse L5, a „Typ-N-<tail>“ key of a four-member list: the head with its
 *     number and the head with the cue's class as tail no match, the tail before „vom Typ N“ a closer term) — its short name
 *     joins the key (`concept-item-keys.ts › frameShortNames` via `concept-keyed-grade.ts › numberedForms`), the matcher
 *     reads it with either numeral, the frame's tail or the cue's class beside it (`concept-match-frames.ts › framesKey`),
 *     and holds the short name headless (`› frameShortOf`: an answer dropping its own head never meets it);
 *   - an arrow term key (L17, a flowchart branch „<term> ↓“ under a cue that states the direction: the term alone a hard
 *     closer term to the other branch „<term> n/↑“) — read by its term (`concept-match-shapes.ts › arrowTermAnswer`);
 *   - a list's members that share a class word the cue names (L28, three „<adjective> <class>“ members under a cue naming
 *     the class: the heads 0 of 3) — each counts by its head (`concept-set-lines.ts › tailHeads` in
 *     `concept-keyed-grade.ts › gradeSet`).
 * L38's list heading (no reverse key) is `test-team-items-p9h3.ts` §2. Test content: statistics (root rule 12) — the sums of
 * squares of a factorial ANOVA, an attenuation flowchart („Reliabilität ↓ → Korrelation ↓“), the forms of regression. No
 * model, no database (the attempt grader is imported with an unused scratch URL).
 */
// SECTIONS (grep "^// §"):
//   §1 a numbered frame's member (L5) · §2 an arrow term key (L17) · §3 a list's members by their heads (L28) · §4 the attempt route
import os from "node:os";
import path from "node:path";
import type { ItemSecret, LexiconTerm, ModuleLexicon, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { gradeSet, numberedForms, overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { frameShortNames } from "../src/lib/concepts/concept-item-keys";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { frameShortOf, framesKey } from "../src/lib/concepts/concept-match-frames";
import { arrowTermAnswer } from "../src/lib/concepts/concept-match-shapes";
import { tailHeads } from "../src/lib/concepts/concept-set-lines";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const term = (id: string, label: string, slotType: LexiconTerm["slotType"] = "term"): LexiconTerm => ({ id, ownerKind: "fact", ownerId: id, label, forms: [], slotType });
const key = (label: string, forms: string[] = [], slotType: TermKey["slotType"] = "term"): TermKey =>
  ({ label, ownerId: `fact:${label}`, slotType, pending: [], accept: [{ form: label, origin: "key" }, ...forms.map((form) => ({ form, origin: "page" as const }))] });
/** Code's grade and then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, cue: string | null, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue }), cue);
const verdicts = (answers: string[], k: TermKey, cue: string | null, ctx: MatchContext = {}) => answers.map((a) => [a, via(a, k, cue, ctx).verdict, via(a, k, cue, ctx).refusal]);
const all = (answers: string[], verdict: TermMatch["verdict"], k: TermKey, cue: string | null, ctx: MatchContext = {}) => answers.every((a) => via(a, k, cue, ctx).verdict === verdict);
/** The module's other terms: the frame's peers, the other branch of the flowchart, neighbours of each key. */
const LEX: ModuleLexicon = { moduleCode: "M2", terms: [term("F-q2", "Typ-II-Quadratsumme"), term("F-q3", "Typ-III-Quadratsumme"), term("F-qs", "Quadratsumme"),
  term("F-kn", "Korrelation n/↑", "other"), term("F-obj", "Objektivität"), term("F-var", "Varianz")] } as unknown as ModuleLexicon;

// §1 a numbered frame's member (L5)
console.log("P9h3 §1 — a numbered frame's member by its number (run 8's L5)");
check("frameShortNames: a peer of the frame in the module gives the key its short name as the label writes the number („Typ I“, never „Typ 1“: a cue's „1“ would leak it)",
  eq(frameShortNames("Typ-I-Quadratsumme", ["Varianz", "Typ-II-Quadratsumme"]), ["Typ I"]) && eq(frameShortNames("Phase-2-Studie", ["Phase-3-Studie"]), ["Phase II", "Phase 2"]),
  [frameShortNames("Typ-I-Quadratsumme", ["Typ-II-Quadratsumme"]), frameShortNames("Phase-2-Studie", ["Phase-3-Studie"])]);
check("…none without a peer, beside another tail („Typ-II-Fehler“) or the key itself; `numberedForms` reads labels (a list's, a key and its peer)",
  [frameShortNames("Typ-I-Quadratsumme", []), frameShortNames("Typ-I-Quadratsumme", ["Typ-II-Fehler"]), frameShortNames("Typ-I-Quadratsumme", ["Typ-I-Quadratsumme"])].every((x) => !x.length)
  && eq(numberedForms(["Typ-I-Quadratsumme", "Typ-II-Quadratsumme"]), [["Typ I", "Typ 1"], ["Typ II", "Typ 2"]]) && eq(numberedForms(["Varianz", "Typ-II-Quadratsumme"]), [[], []]));
check("frameShortOf: the label's head and number in either spelling is its short name; another number or a label without a tail is none",
  frameShortOf("Typ-I-Quadratsumme", "Typ I") && frameShortOf("Typ-I-Quadratsumme", "Typ 1") && !frameShortOf("Typ-I-Quadratsumme", "Typ II") && !frameShortOf("Typ I", "Typ I"));
const Q = key("Typ-I-Quadratsumme", ["Typ I"]);
const Q_CUE = "Welche Zerlegung der Quadratsummen rechnet sequenziell, einen Effekt nach dem anderen?";
const naturalQ = ["Typ-I-Quadratsumme", "Typ I", "Typ 1", "Typ-I", "Typ-1-Quadratsumme", "Typ 1 Quadratsumme", "Quadratsumme vom Typ I", "Typ-I-Quadratsummen", "Typ-I-Zerlegung", "Typ I Zerlegung"];
check("the natural answers are code's correct: either numeral, the frame's tail in either number or before the number, the cue's class („Zerlegung“) as the tail",
  all(naturalQ, "correct", Q, Q_CUE, { lexicon: LEX }), verdicts(naturalQ, Q, Q_CUE, { lexicon: LEX }));
check("…by `framesKey` (the head with the number once, beside it only the tail, stop words and words of his cue)",
  ["Typ 1", "Quadratsumme vom Typ I", "Typ-I-Zerlegung"].every((a) => framesKey(a, Q, Q_CUE)) && !framesKey("Typ-I-Zerlegung", Q, "Welche Quadratsumme rechnet sequenziell?")
  && !framesKey("Typ I", key("Typ-I-Quadratsumme"), Q_CUE));
const counterQ = ["Typ II", "Typ 2", "Typ-II-Quadratsumme", "Typ-III-Zerlegung", "Typ I oder Typ II", "nicht Typ I", "Typ", "Quadratsumme", "Typ-I-Varianz"];
check("…another number, two numbers, a negation, the head alone, a foreign tail stay wrong; [P9h5b, call 5] the tail alone („Quadratsumme“, a closer term of no list) is the micro-grader's",
  all(counterQ.filter((a) => a !== "Quadratsumme"), "wrong", Q, Q_CUE, { lexicon: LEX })
  && eq(verdicts(["Quadratsumme"], Q, Q_CUE, { lexicon: LEX }), [["Quadratsumme", "pending", "closer_term"]]), verdicts(counterQ, Q, Q_CUE, { lexicon: LEX }));
const counterHeads = ["Typ-I-Fehler", "Typ-I-Test", "Typ-I-Modell"];
check("…an answer dropping a head of its own (K-B4: „Fehler“, „Test“, „Modell“) never meets the short name, itself the label without its tail: wrong",
  all(counterHeads, "wrong", Q, Q_CUE), verdicts(counterHeads, Q, Q_CUE));
check("…a compound ending in the tail or the cue's class goes to the micro-grader (it may name another thing); with another number it stays wrong",
  via("Typ-I-Varianzzerlegung", Q, Q_CUE, { lexicon: LEX }).verdict === "pending" && via("Typ-II-Varianzzerlegung", Q, Q_CUE, { lexicon: LEX }).verdict === "wrong"
  && !framesKey("Typ-I-Varianzzerlegung", Q, Q_CUE) && framesKey("Typ-I-Varianzzerlegung", Q, Q_CUE, true), verdicts(["Typ-I-Varianzzerlegung", "Typ-II-Varianzzerlegung"], Q, Q_CUE, { lexicon: LEX }));
const OTHER_CUE = "Welche Zerlegung rechnet sequenziell, anders als Typ II?", NOT_CUE = "Welche Zerlegung rechnet nicht hierarchisch, sondern sequenziell?";
check("…a cue that names another member or „nicht“ excuses neither two numbers nor a negation (a cue's word is dropped from his answer, a negation never)",
  via("Typ I", Q, OTHER_CUE).verdict === "correct" && via("Typ I oder Typ II", Q, OTHER_CUE).verdict === "wrong" && via("Typ I", Q, NOT_CUE).verdict === "correct"
  && via("nicht Typ I", Q, NOT_CUE).verdict === "wrong", verdicts(["Typ I oder Typ II", "nicht Typ I"], Q, OTHER_CUE));
const U = key("Mann-Whitney-U-Test"), U_CUE = "Welcher Test setzt keine Normalverteilung voraus?";
check("…while a negation the cue says of another word is still dropped with it (unchanged): „keine Normalverteilung: Mann-Whitney-U-Test“ correct",
  via("keine Normalverteilung: Mann-Whitney-U-Test", U, U_CUE).verdict === "correct" && via("Mann-Whitney-U-Test (keine Normalverteilung)", U, U_CUE).verdict === "correct");
check("without the short name (a key outside a frame, or stored before P9h3) the number alone stays no match and the cue's class a miss",
  via("Typ I", key("Typ-I-Quadratsumme"), Q_CUE).refusal === "no_match" && via("Typ-I-Zerlegung", key("Typ-I-Quadratsumme"), Q_CUE).verdict === "wrong");
const QS = { ordered: false, members: ["Typ-I-Quadratsumme", "Typ-II-Quadratsumme", "Typ-III-Quadratsumme"].map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `F-q${i + 1}` })) };
const QS_CUE = "Nenne die drei Typen von Quadratsummen.";
check("a numbered list (P9f's labels) still counts its numbers, now in any of the member's shapes; a number twice counts once",
  gradeSet(["Typ I", "Typ II", "Typ III"], QS, { cue: QS_CUE }).verdict === "correct" && gradeSet(["Quadratsumme vom Typ I", "Typ-II-Quadratsumme", "Typ 3"], QS, { cue: QS_CUE }).verdict === "correct"
  && gradeSet(["Typ I", "Typ I", "Typ II"], QS, { cue: QS_CUE }).verdict === "partial");

// §2 an arrow term key (L17)
console.log("P9h3 §2 — an arrow term key by its term (run 8's L17)");
const V = key("Korrelation ↓", [], "other");
const V_CUE = "Welche Kennzahl ist bei einer verringerten Reliabilität ebenfalls vermindert?";
const naturalV = ["Korrelation", "die Korrelation", "Korrelation ↓", "↓ Korrelation", "Korrelation vermindert", "verminderte Korrelation", "Korrelation sinkt", "Korrelation (verringert)",
  "Korrelation ist ebenfalls vermindert", "Korrelation deutlich verringert", "Korelation"];
check("the cue states the direction: the term alone, with the key's direction in words or as its arrow, with stop, degree and cue words, are code's correct",
  all(naturalV, "correct", V, V_CUE, { lexicon: LEX }), verdicts(naturalV, V, V_CUE, { lexicon: LEX }));
check("…the other branch „Korrelation n/↑“ is no closer term for them (before P9h3 the term alone was its hard closer term)",
  naturalV.every((a) => via(a, V, V_CUE, { lexicon: LEX }).closer === null));
const contrastV = ["Korrelation ↑", "Korrelation erhöht", "erhöhte Korrelation", "Korrelation steigt", "Korrelation unverändert", "Korrelation normal", "Korrelation n/↑", "Korrelation nicht vermindert", "Korrelation hoch"];
check("the other direction, its state, no change, the other branch, a negation: wrong at once as a minimal pair (no „Ich meinte das“)",
  contrastV.every((a) => { const m = via(a, V, V_CUE, { lexicon: LEX }); return m.verdict === "wrong" && m.refusal === "minimal_pair" && !overrideAllowed(m, "reverse_cue", false).allowed; }),
  verdicts(contrastV, V, V_CUE, { lexicon: LEX }));
const hedgeV = ["Korrelation erhöht oder vermindert", "Korrelation normal oder erhöht", "Korrelation vielleicht vermindert"];
check("…both directions, an alternative, a hedge word: wrong as a hedge",
  hedgeV.every((a) => via(a, V, V_CUE, { lexicon: LEX }).refusal === "hedge"), verdicts(hedgeV, V, V_CUE, { lexicon: LEX }));
const otherV = ["Objektivität", "Objektivität vermindert", "vermindert", "↓", "Reliabilität", "Kovarianz"];
check("…the direction alone, the cue's own term stay wrong as before; [P9h5b, call 5] another term of no list („Objektivität“, „Kovarianz“) is the micro-grader's, its closer term kept",
  all(["vermindert", "↓", "Reliabilität"], "wrong", V, V_CUE, { lexicon: LEX })
  && ["Objektivität", "Objektivität vermindert", "Kovarianz"].every((a) => { const m = via(a, V, V_CUE, { lexicon: LEX }); return m.verdict === "pending" && m.refusal === "closer_term"; }),
  verdicts(otherV, V, V_CUE, { lexicon: LEX }));
const SILENT = "Welche Kennzahl hängt von der Reliabilität ab?";
check("a cue that states no direction: the term alone goes to the micro-grader (never the closer term), with the key's direction it is correct, the other wrong",
  via("Korrelation", V, SILENT, { lexicon: LEX }).verdict === "pending" && via("Korrelation vermindert", V, SILENT, { lexicon: LEX }).verdict === "correct"
  && via("Korrelation erhöht", V, SILENT, { lexicon: LEX }).verdict === "wrong", verdicts(["Korrelation", "Korrelation vermindert", "Korrelation erhöht"], V, SILENT, { lexicon: LEX }));
check("a state word („niedrig“, as `arrowNear`) and other words beside the term go to the micro-grader",
  all(["Korrelation niedrig", "Korrelation der Messwerte vermindert"], "pending", V, V_CUE, { lexicon: LEX }), verdicts(["Korrelation niedrig", "Korrelation der Messwerte vermindert"], V, V_CUE, { lexicon: LEX }));
check("arrowTermAnswer reads only a term with one arrow: never the other branch („n/↑“, two marks), a lone arrow (`statesArrow`'s) or an answer without the term",
  arrowTermAnswer("Korrelation", "Korrelation ↓", V_CUE) === "correct" && [arrowTermAnswer("Korrelation", "Korrelation n/↑", V_CUE), arrowTermAnswer("Korrelation n erhöht", "Korrelation n/↑", V_CUE),
    arrowTermAnswer("vermindert", "↓", V_CUE), arrowTermAnswer("Objektivität", "Korrelation ↓", V_CUE)].every((x) => x === null));

// §3 a list's members by their heads (L28)
console.log("P9h3 §3 — a list's members by their heads where they share the class the cue names (run 8's L28)");
const R = ["Lineare Regression", "Quadratische Regression", "Logistische Regression"];
const R_CUE = "Nenne die drei Formen der Regression aus der Vorlesung.";
check("tailHeads: each member's head where every name ends in the class the cue names — as written, in the other number or in a compound („Regressionsformen“)",
  eq(tailHeads(R, R_CUE), [["Lineare"], ["Quadratische"], ["Logistische"]]) && eq(tailHeads(R, "Nenne die drei Regressionsformen."), tailHeads(R, R_CUE))
  && eq(tailHeads(R, "Welche drei Regressionen kennst du?"), tailHeads(R, R_CUE)));
check("…none when the cue names no class, the names differ in their last word, a label holds several names („/“) or is the class alone; a head under 4 letters names nothing",
  [tailHeads(R, "Nenne die drei Verfahren."), tailHeads(["Lineare Regression", "Lineare Korrelation"], R_CUE),
    tailHeads(["Regression", "Lineare Regression"], R_CUE)].every((x) => x.every((h) => !h.length)) && eq(tailHeads(["AB Regression", "Lineare Regression"], R_CUE), [[], ["Lineare"]])
  // [P9h5 review, FID-6] a „/“ label gives no class head, but its parts are its names (`concept-set-lines.ts › aliasPartsOf`)
  && eq(tailHeads(["Lineare Regression", "Logistische/binäre Regression"], R_CUE), [[], ["Logistische", "binäre Regression"]]));
const RS = { ordered: false, members: R.map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `F-r${i + 1}` })) };
const graded = (answer: string | string[], cue = R_CUE) => gradeSet(answer, RS, { cue, lexicon: LEX }).verdict;
const naturalR: (string | string[])[] = [["linear", "quadratisch", "logistisch"], ["lineare", "quadratische", "logistische"], ["Lineare Regression", "quadratisch", "logistisch"],
  ["lineare Regressionen", "quadratische Regressionen", "logistische Regressionen"], "linear, quadratisch, logistisch"];
check("gradeSet: the heads alone, in either ending, mixed with whole names, with the class in the other number, as one text: correct (before: 0 of 3)",
  naturalR.every((a) => graded(a) === "correct"), naturalR.map((a) => graded(a)));
check("…two heads or one twice partial, the class alone three times or other words wrong",
  graded(["linear", "quadratisch"]) === "partial" && graded(["linear", "linear", "logistisch"]) === "partial" && graded(["Regression", "Regression", "Regression"]) === "wrong"
  && graded(["multipel", "hierarchisch", "schrittweise"]) === "wrong");
check("…under a cue that names no class the heads stay a miss (unchanged)", graded(["linear", "quadratisch", "logistisch"], "Nenne die drei Verfahren aus der Vorlesung.") === "wrong");

// §4 the attempt route
async function attemptRoute() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-match-p9h3-never-queried.db")}`;   // the attempt grader's module builds a client; it is never queried
  const { gradeAnswer } = await import("../src/lib/concepts/concept-attempt-grade");
  type Item = Parameters<typeof gradeAnswer>[0];
  const run = (secret: ItemSecret, cue: string, text: string, members?: string[]) => {
    const item = { id: "I1", family: secret.family, form: null, text: cue } as unknown as Item;
    return gradeAnswer(item, secret, { text, ...(members ? { members } : {}) } as Parameters<typeof gradeAnswer>[2], { lexicon: LEX as never, exp: 0, chainLast: false });
  };
  const right = [run({ family: "reverse_cue", key: Q }, Q_CUE, "Typ-I-Zerlegung"), run({ family: "reverse_cue", key: V }, V_CUE, "Korrelation"),
    run({ family: "set_recall", ...RS }, R_CUE, "", ["linear", "quadratisch", "logistisch"])];
  // [owner, 2026-10-23] every typed answer is the AI's (pending, ONE micro task): code's reading stays its hint
  const read = (g: (typeof right)[number]) => [g.status, g.grader, (g.codeResult as { verdict?: string }).verdict].join();
  check("gradeAnswer: the three natural answers read correct by code, the AI's to grade", right.every((g) => read(g) === "pending,micro,correct"), right.map(read));
  const wrong = [run({ family: "reverse_cue", key: Q }, Q_CUE, "Typ II"), run({ family: "reverse_cue", key: V }, V_CUE, "Korrelation erhöht")];
  const list = run({ family: "set_recall", ...RS }, R_CUE, "", ["hierarchisch", "multipel", "schrittweise"]);
  check("…and their counter-answers read wrong; [owner, 2026-10-19] the list's three lines code placed nowhere are loose — the micro-grader's",
    wrong.every((g) => read(g) === "pending,micro,wrong") && list.status === "pending" && list.task?.role === "grader_micro", [...wrong, list].map(read));
}

async function main() {
  await attemptRoute();
  if (failures) {
    console.error(`\nconceptmatch (P9h3): ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptmatch (P9h3): all checks passed (numbered frames, arrow term keys, list heads)");
}
void main();
