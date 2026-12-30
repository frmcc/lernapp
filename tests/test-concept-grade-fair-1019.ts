// @suite conceptmatch
/**
 * [owner, 2026-10-19] Fair term grading — a file of `npm run test:conceptmatch`. The Entwicklungspsychologie test (175 labelled
 * answers, three blind labellers) found three systematic false „falsch“ grades of right answers; each section pins its fix.
 * Pure functions, no database, no model call; statistics only (root rule 12).
 *
 * Pinned:
 *   §1 `concept-quote.ts › verifyQuote`'s `minWords` and `concept-verdicts.ts › decideMicro`'s `shortQuotes`: a term answer in a
 *      sentence („die Standardabweichung, also …“) keeps its one-word quote „Standardabweichung“ — without the rule the two-word
 *      minimum dropped it to absent and the answer to wrong (7 of 16 right term answers there); a word not in the answer
 *      still fails, and a deep or forward grade keeps the two-word minimum.
 *   §2 `concept-attempt-grade.ts › gradeAnswer`: [owner, 2026-10-23] every typed key goes to the micro-grader (TYPE term), code's
 *      match kept as its hint — an answer code cannot place (no_match, kept wrong for „Ich meinte das“), another term of the module
 *      and the right key alike.
 *   §3 (its near line of 2026-10-19 left with the whole-list micro entry, [owner, 2026-10-23]: `concept-set-score.ts`' header)
 *   §4 `concept-keyed-grade.ts › gradeSet` and `concept-attempt-grade.ts › gradeAnswer`: [owner, 2026-10-23] the whole list goes to
 *      the micro-grader as TYPE list, code's grade beside it as a hint — its lines' loose claims of 2026-10-19 left with it.
 *   §5 `concept-verdicts.ts › decideMicro`: without a VERDICT a verified partial mark makes the answer partial, never correct.
 */
// SECTIONS (grep "^// §"):
//   §1 one-word quotes for term answers · §2 every key goes to the grader · §4 the list to the grader whole · §5 a half-right answer is partial
import os from "node:os";
import path from "node:path";
import type { ItemElement, ItemSecret, TermKey } from "../src/lib/concepts/concept-item-types";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.log(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}

async function main() {
  process.env.DATABASE_URL = `file:${path.join(os.tmpdir(), "concept-grade-fair-1019-never-queried.db")}`;   // the attempt grader's module builds a client; never queried
  const { verifyQuote, quoteHaystack } = await import("../src/lib/concepts/concept-quote");
  const { decideMicro } = await import("../src/lib/concepts/concept-verdicts");
  const { gradeAnswer } = await import("../src/lib/concepts/concept-attempt-grade");

  // §1 one-word quotes for term answers
  console.log("§1 a term answer's one-word quote counts");
  {
    const answer = "die Standardabweichung, also die Wurzel aus der Varianz";
    const E1: ItemElement = { id: "E1", text: "Standardabweichung", factIds: ["F1"], core: true, kind: "fact" };
    const marks = [{ id: "E1", mark: "present" as const, quote: "Standardabweichung" }];
    const g = (shortQuotes: boolean) => decideMicro([E1], { marks, confusion: null, note: null, answer, transcript: null, partners: [], shortQuotes });
    check("verifyQuote: a one-word quote of a long answer fails at the two-word minimum, passes with minWords 1",
      !verifyQuote(quoteHaystack(answer), "Standardabweichung").ok && verifyQuote(quoteHaystack(answer), "Standardabweichung", 1).ok);
    check("…a word not in the answer fails either way", !verifyQuote(quoteHaystack(answer), "Varianzanalyse", 1).ok);
    check("decideMicro with shortQuotes (no VERDICT: the marks decide): the term present, the answer correct; without it (a deep or forward grade) absent and wrong",
      g(true).verdict === "correct" && g(true).marks[0].verified && g(false).verdict === "wrong" && !g(false).marks[0].verified, [g(true), g(false)]);
  }

  // §2 every key goes to the grader
  console.log("§2 [owner, 2026-10-23] every typed key goes to the micro-grader, code's match its hint");
  {
    const key: TermKey = { label: "Standardabweichung", ownerId: "F1", slotType: "term", accept: [{ form: "Standardabweichung", origin: "key" }], pending: [] };
    const secret: ItemSecret = { family: "reverse_cue", key };
    type Item = Parameters<typeof gradeAnswer>[0];
    const item = { id: "I1", family: "reverse_cue", form: null, text: "Welches Streuungsmaß ist die Wurzel aus der Varianz?", conceptId: "C1" } as unknown as Item;
    const lexicon = { terms: [{ label: "Standardfehler", ownerId: "C2", slotType: "term", forms: [] }] } as unknown as Parameters<typeof gradeAnswer>[3]["lexicon"];
    const run = (text: string) => gradeAnswer(item, secret, { text } as Parameters<typeof gradeAnswer>[2], { lexicon, exp: 0, chainLast: false });
    const syn = run("Sigma"), pair = run("Standardfehler"), right = run("Standardabweichung");
    const micro = (g: typeof syn) => g.status === "pending" && g.grader === "micro" && g.verdict === null && JSON.stringify(g.task) === JSON.stringify({ role: "grader_micro", type: "term" });
    const m = (g: typeof syn) => g.codeResult as { verdict: string; refusal: string | null };
    check("a word no form matches (no_match): pending, ONE micro task of type term, its match kept wrong (for „Ich meinte das“)",
      micro(syn) && m(syn).verdict === "wrong" && m(syn).refusal === "no_match", syn);
    check("…another term of the module and the key itself too: pending with code's „falsch“ / „richtig“ kept as the hint",
      micro(pair) && m(pair).verdict !== "correct" && micro(right) && m(right).verdict === "correct", [pair, right]);
    const blank = run("");
    check("…„nichts geschrieben“ stays code's „falsch“, no call", blank.status === "graded" && blank.grader === "code" && blank.verdict === "wrong" && blank.gaveUp && !blank.task, blank);
  }

  // §4 the list goes to the grader whole
  console.log("§4 the list goes to the micro-grader whole, code's grade beside it");
  {
    const { gradeSet } = await import("../src/lib/concepts/concept-keyed-grade");
    const member = (label: string, position: number) => ({ label, accept: [{ form: label, origin: "key" as const }], position, factId: `F${position}` });
    const setOf = (labels: string[], ordered = false) => ({ ordered, members: labels.map((l, i) => member(l, i + 1)) });
    const lex = (label: string, forms: string[] = []) => ({ terms: [{ id: "T1", ownerKind: "concept", ownerId: "C9", label, forms, slotType: "term" }] }) as never;
    const REG = setOf(["einfache lineare Regression", "multiple lineare Regression", "logistische Regression"]), regLabels = REG.members.map((m) => m.label);
    const answer = "Regression mit einem Prädiktor; Regression mit mehreren Prädiktoren; Varianzanalyse";
    const g = gradeSet(answer, REG, { lexicon: lex("Varianzanalyse") });
    check("three lines no member holds (one an intrusion, a term of the module): code's „falsch“, no near or loose lines stored",
      g.verdict === "wrong" && !("near" in g) && !("loose" in g) && g.lines[2].intrusion, g);
    type Item = Parameters<typeof gradeAnswer>[0];
    const listItem = { id: "I2", family: "set_recall", form: null, text: "Nenne die drei Regressionsarten.", conceptId: "C1" } as unknown as Item;
    const listed = gradeAnswer(listItem, { family: "set_recall", ...REG } as ItemSecret, { members: answer.split("; ") } as Parameters<typeof gradeAnswer>[2], { lexicon: lex("Varianzanalyse"), exp: 0, chainLast: false });
    const allRight = gradeAnswer(listItem, { family: "set_recall", ...REG } as ItemSecret, { members: regLabels } as Parameters<typeof gradeAnswer>[2], { lexicon: null, exp: 0, chainLast: false });
    check("[owner, 2026-10-23] gradeAnswer: a list goes to the micro-grader whole (ONE task, TYPE list), code's grade kept beside — a wrong one and a right one alike",
      [listed, allRight].every((x) => x.status === "pending" && x.grader === "micro" && JSON.stringify(x.task) === JSON.stringify({ role: "grader_micro", type: "list" }))
      && (listed.codeResult as { verdict?: string }).verdict === "wrong" && (allRight.codeResult as { verdict?: string }).verdict === "correct", [listed, allRight]);
  }

  // §5 a half-right answer is partial
  console.log("§5 [owner, 2026-10-20] the micro-grader's partial mark: part of the meaning, a required part missing");
  {
    const E1: ItemElement = { id: "E1", text: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", factIds: ["F1"], core: true, kind: "fact" };
    const answer = "die Varianz misst, wie weit die Werte vom Mittelwert abweichen";
    const g = (mark: "partial" | "absent", quote: string | null) => decideMicro([E1], { marks: [{ id: "E1", mark, quote }], confusion: null, note: null, answer, transcript: null, partners: [] });
    check("no VERDICT: a verified partial mark → partial (before: only „falsch“ or „richtig“; the labellers said „teilweise“ 25 times, the grader 9); never correct",
      g("partial", "wie weit die Werte vom Mittelwert abweichen").verdict === "partial" && g("partial", "wie weit die Werte vom Mittelwert abweichen").marks[0].verified);
    check("…a partial mark whose quote is not in the answer counts as absent: wrong", g("partial", "die Summe der Abweichungsquadrate").verdict === "wrong" && g("absent", null).verdict === "wrong");
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptmatch (fair 1019): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
