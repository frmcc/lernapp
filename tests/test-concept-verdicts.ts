// @suite conceptverdicts
// Konzept-Lernen team engine — quote verification and the LLM-graded verdicts (book §5.3.7, D17–D19, D63): verifyQuote, code
// RECALL and the pass rules, the assignment by code, rule-out forcing, the MASTERY clamp, the error route, the RETRY, the feedback
// card, audit draws and their resolution (disputed → void), micro grades, appeals and chains; pure, statistics fixtures.
// [owner, 2026-10-23] The deep and micro decisions here carry no VERDICT: they pin the fallback rules (a warning each); the
// VERDICT's authority is tests/test-concept-ai-verdict.ts. Appeals follow the appeal's VERDICT (§7).
import { CONCEPT_POLICY as P } from "../src/lib/concepts/concept-policy";
import {
  QUOTE_HAYSTACK_MAX, foundSpan, quoteEditAllowance, quoteForm, verifyPageQuote, verifyQuote,
} from "../src/lib/concepts/concept-quote";
import {
  APPEAL_WINDOW_DAYS, AUDIT_BORDERLINE_MASTERY, PASS_MASTERY, RETRY_FALLBACK, acceptAppeal, appealAllowed, chainElementId, clampMastery, combineChain, decideDeep,
  decideMicro, deriveErrorRoute, judgeAssignment, needsAudit, recallOf, resolveAudit, resolvePartner, retryFor,
  type AppealReply, type AssignTerms, type AuditInput, type DeepGradeInput, type DeepGradeOutcome, type RawMark, type StoredGrade,
} from "../src/lib/concepts/concept-verdicts";
import { modelLineKeeper, renderDeepFeedback } from "../src/lib/concepts/concept-feedback-card";
import { decideDeep as decideDepth } from "../src/lib/concepts/concept-depth";
import { PASS_FRACTION } from "../src/lib/concepts/concept-ladder";
import type { ElementMark, ItemElement, LexiconTerm } from "../src/lib/concepts/concept-item-types";
import { goodAnswerBullets } from "../src/lib/grading/feedback-parse";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Graded = Extract<DeepGradeOutcome, { status: "graded" }>;
const graded = (o: DeepGradeOutcome): Graded => {
  if (o.status !== "graded") throw new Error(`expected a graded outcome, got ${o.status}`);
  return o;
};

// §1 verifyQuote
console.log("verifyQuote");
const SE = "Der Standardfehler ist die Standardabweichung der Stichprobenkennwerteverteilung. Er wird kleiner, wenn der Stichprobenumfang wächst. " +
  "Die Standardabweichung dagegen beschreibt die Streuung der einzelnen Messwerte, r = .91, im Bereich 7 bis 11.";
check("an exact span verifies; its match is his own words, normalised", verifyQuote(SE, "Er wird kleiner, wenn der Stichprobenumfang wächst").ok &&
  foundSpan(verifyQuote(SE, "Er wird kleiner, wenn der Stichprobenumfang wächst")) === "er wird kleiner wenn der stichprobenumfang waechst");
check("case, quote marks, dashes and punctuation are folded; decimal comma, leading-dot decimals and „bis“ ranges match",
  verifyQuote(SE, "„die Streuung der einzelnen Messwerte“").ok && verifyQuote(SE, "Messwerte, r = 0,91").ok && verifyQuote(SE, "im Bereich 7–11").ok);
check("a typo within 10 % of the fragment verifies (max(1, ⌊0.1 × length⌋) edits)",
  verifyQuote(SE, "Er wird kleiner, wenn der Stichprobenumfang wachst").ok && quoteEditAllowance(9) === 1 && quoteEditAllowance(34) === 3 &&
  !verifyQuote(SE, "Er wird viel kleiner, wenn der Umfang wächst").ok);
check("„…“ splits into fragments matched in order; out of order fails; more than 3 fragments fail",
  verifyQuote(SE, "Der Standardfehler ist … wenn der Stichprobenumfang wächst … Streuung der einzelnen Messwerte").ok &&
  verifyQuote(SE, "Der Standardfehler ist [...] Stichprobenumfang wächst").ok &&
  verifyQuote(SE, "Streuung der einzelnen Messwerte … Der Standardfehler ist").failure === "not_found" &&
  verifyQuote(SE, "Der Standardfehler … ist die … Standardabweichung der … Stichprobenkennwerteverteilung").failure === "too_many_fragments");
check("a one-word fragment is no quote in a longer answer, but is in an answer of ≤ 3 words",
  verifyQuote(SE, "Standardfehler").failure === "fragment_too_short" && verifyQuote("Der Standardfehler.", "Standardfehler").ok &&
  verifyQuote(SE, "Der Standardfehler ist … Stichprobenumfang").failure === "fragment_too_short");
check("empty, „-“ and punctuation-only quotes are empty", ["", "-", "…", null].every((q) => verifyQuote(SE, q).failure === "empty") && verifyQuote("", "Standardfehler").failure === "empty");
check("windows start and end on word edges: „Varianz“ is not found inside „Kovarianz“", !verifyQuote("Kovarianz", "Varianz").ok && verifyQuote("Varianz", "Varianz").ok);
check("an edit may fix a typo, never meaning: a contrast partner, a number, a sign, a negation or a confusable term",
  !verifyQuote("Die Varianz ist die mittlere quadrierte Abweichung.", "Die Kovarianz ist die mittlere quadrierte Abweichung").ok &&
  !verifyQuote("Das Ergebnis war signifikant, p < .01.", "Ergebnis war signifikant, p < .05").ok &&
  !verifyQuote("Das Ergebnis war signifikant, p < .05.", "Ergebnis war signifikant, p > .05").ok &&
  !verifyQuote("Das Ergebnis war nicht signifikant.", "Das Ergebnis war signifikant").ok &&
  !verifyQuote("Der Koeffizient r beträgt 0.3 in der Stichprobe.", "Der Koeffizient t beträgt 0.3 in der").ok &&
  verifyQuote("Der Koeffizient r beträgt 0.3 in der Stichprobe.", "Der Koefizient r beträgt 0.3").ok);
const vq = (answer: string, quote: string) => verifyQuote(answer, quote).ok;
check("C03: a negating prefix or a whole-word swap within the 10 % allowance never verifies the opposite claim",
  !vq("Der Unterschied zwischen den Gruppen ist insignifikant.", "der Unterschied zwischen den Gruppen ist signifikant") &&
  !vq("Das Ergebnis ist unwahrscheinlich bei Gültigkeit der Nullhypothese.", "Das Ergebnis ist wahrscheinlich bei Gültigkeit der Nullhypothese") &&
  !vq("Die Verteilung ist asymmetrisch um den Mittelwert herum.", "Die Verteilung ist symmetrisch um den Mittelwert herum") &&
  !vq("Die Messung ist inkonsistent über die Zeit hinweg.", "Die Messung ist konsistent über die Zeit hinweg") &&
  !vq("Die Varianzen der beiden Gruppen sind ungleich verteilt.", "Die Varianzen der beiden Gruppen sind gleich verteilt") &&
  !vq("Der Zusammenhang zwischen Lernzeit und Note ist in dieser Stichprobe schwach.", "Der Zusammenhang zwischen Lernzeit und Note ist in dieser Stichprobe stark") &&
  !vq("Bei kleinen Stichproben ist der Standardfehler groß.", "Bei großen Stichproben ist der Standardfehler groß") &&
  !vq("Mit wachsendem n nimmt der Standardfehler ab.", "Mit wachsendem n nimmt der Standardfehler zu") &&
  !vq("Das Konfidenzintervall wird bei höherem Niveau schmaler.", "Das Konfidenzintervall wird bei höherem Niveau breiter"));
check("C03: a typo, a compound split or an article dropped still verifies",
  vq("Der Standardfehler wird kleiner, wenn der Stichprobenumfang wächst.", "Der Standartfehler wird kleiner, wenn der Stichprobenumfang wächst") &&
  vq("Der Standardfehler wird kleiner, wenn der Stichprobenumfang wächst.", "Der Standardfehler wird kleiner, wenn der Stichproben umfang wächst") &&
  vq("Der Standardfehler wird kleiner, wenn der Stichprobenumfang wächst.", "Der Standardfehler wird kleiner wenn Stichprobenumfang wächst"));
check("a faithful later window is found when the first near-miss is not",
  verifyQuote("Die Kovarianz ist ungleich null. Die Varianz ist die mittlere quadrierte Abweichung.", "Varianz ist die mittlere quadrierte Abweichung").ok);
const long = `${"Die Stichprobe ist klein. ".repeat(400)}Der Median ist robust gegen Ausreißer.`;
check("the haystack is checked up to 8,000 normalised characters", QUOTE_HAYSTACK_MAX === 8_000 && quoteForm(long).length > 8_000 &&
  !verifyQuote(long, "Der Median ist robust gegen Ausreißer").ok && verifyQuote(long.slice(-200), "Der Median ist robust gegen Ausreißer").ok);
const PAGES = [
  { page: 7, text: "Standardfehler: Standardabweichung der Stichprobenkennwerteverteilung. Der Standardfehler sinkt mit wachsendem Stichprobenumfang n." },
  { page: 8, text: "Die Standardabweichung beschreibt die Streuung der Einzelwerte um den Mittelwert." },
];
check("page quotes: the cited page first, then the others; never across a page break",
  verifyPageQuote(PAGES, "Der Standardfehler sinkt mit wachsendem Stichprobenumfang", 8)?.page === 7 &&
  verifyPageQuote(PAGES, "Streuung der Einzelwerte um den Mittelwert", null)?.page === 8 &&
  verifyPageQuote(PAGES, "wachsendem Stichprobenumfang n. Die Standardabweichung beschreibt", null) === null);

// §2 the deep decision (grounded)
console.log("deep decision");
const E: ItemElement[] = [
  { id: "E1", text: "Standardfehler = Standardabweichung der Stichprobenkennwerteverteilung", factIds: ["F1"], core: true, kind: "fact" },
  { id: "E2", text: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang", factIds: ["F2"], core: true, kind: "fact" },
  { id: "E3", text: "Die Standardabweichung beschreibt die Streuung der Einzelwerte", factIds: ["F3"], core: false, kind: "fact" },
];
const FACTS = [
  { id: "F1", page: 7, anchor: "Standardabweichung der Stichprobenkennwerteverteilung" },
  { id: "F2", page: 7, anchor: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang n" },
  { id: "F3", page: 8, anchor: "Die Standardabweichung beschreibt die Streuung der Einzelwerte um den Mittelwert" },
];
const M_ALL: RawMark[] = [
  { id: "E1", mark: "present", quote: "Der Standardfehler ist die Standardabweichung der Stichprobenkennwerteverteilung" },
  { id: "E2", mark: "present", quote: "Er wird kleiner, wenn der Stichprobenumfang wächst" },
  { id: "E3", mark: "present", quote: "beschreibt die Streuung der einzelnen Messwerte" },
];
const extra = (o: Partial<DeepGradeInput> = {}): Omit<DeepGradeInput, "marks" | "op"> => ({
  parsed: true, recall: 2, mastery: 86, coreGap: null, contradictions: [], confusedWith: null, problem: null, retry: null,
  answer: SE, transcript: null, question: "Grenze den Standardfehler von der Standardabweichung ab.", family: "deep", form: "contrast",
  ruleOut: null, pages: PAGES, facts: FACTS, partners: [{ id: "c-sd", names: ["Standardabweichung", "SD"] }], assign: null, language: "german", ...o,
});
const dd = (marks: RawMark[], o: Partial<DeepGradeInput> & { op?: "pass" | "fail"; mode?: "grounded" | "legacy"; elements?: ItemElement[] } = {}) =>
  decideDeep(marks, o.elements ?? E, o.op ?? "pass", o.mode ?? "grounded", extra(o));

const g1 = graded(dd(M_ALL));
check("every core fact element present with a verified quote, OP pass: RECALL 2, pass, MASTERY as given",
  g1.pass && g1.verdict.verdict === "pass" && g1.verdict.recall === 2 && g1.verdict.op === "pass" && g1.verdict.masteryShown === 86 &&
  g1.marks.every((m) => m.verified) && g1.retry === null && g1.verdict.errorRoute === null && !g1.recallDisagrees && !g1.transcriptBased);
const g2 = graded(dd([M_ALL[0], { id: "E2", mark: "present", quote: "Er wird größer, wenn die Varianz wächst" }, M_ALL[2]], { mastery: 88, recall: 2 }));
check("a present mark whose quote is not in his answer becomes absent: RECALL 1, fail, MASTERY clamped to 79, logged disagreement",
  g2.marks[1].mark === "absent" && !g2.marks[1].verified && g2.verdict.recall === 1 && !g2.pass && g2.verdict.masteryShown === 79 && g2.recallDisagrees);
const g3 = graded(dd([{ id: "E1", mark: "wrong", quote: "Der Standardfehler ist die Standardabweichung der Stichprobenkennwerteverteilung" }, M_ALL[1]], { mastery: 40, recall: 1 }));
check("a verified wrong core element: RECALL 0 → fail, error route memory", g3.verdict.recall === 0 && !g3.pass && g3.verdict.errorRoute === "memory");
check("a partial core element: RECALL 1", graded(dd([M_ALL[0], { ...M_ALL[1], mark: "partial" }])).verdict.recall === 1);
check("an unverified wrong mark charges nothing (absent)", graded(dd([M_ALL[0], { id: "E2", mark: "wrong", quote: "Er wird größer" }])).marks[1].mark === "absent");
check("unknown and repeated element ids are dropped with a warning",
  eq(graded(dd([...M_ALL, { id: "E9", mark: "present", quote: "x" }, { ...M_ALL[0], mark: "absent" }])).warnings, ["unknown_element:E9", "repeated_mark:E1", "verdict_missing"]));
check("RECALL reads the core fact elements only (a non-core element never lowers it)", graded(dd(M_ALL.slice(0, 2))).verdict.recall === 2 &&
  recallOf([{ id: "E1", mark: "present", quote: null, verified: true }], E) === 1);
check("PASS_MASTERY is the ladder's PASS_FRACTION (80)", PASS_MASTERY === Math.round(PASS_FRACTION * 100) && PASS_MASTERY === 80);
check("MASTERY is clamped to the verdict: a pass ≥ 80, a fail ≤ 79, 0–100 whole numbers",
  clampMastery(72, true) === 80 && clampMastery(93.6, true) === 94 && clampMastery(95, false) === 79 && clampMastery(-5, false) === 0 && clampMastery(140, true) === 100 &&
  graded(dd(M_ALL, { mastery: 60 })).verdict.masteryShown === 80);
check("OP fail from the model fails a RECALL-2 answer (error route application)",
  (() => { const g = graded(dd(M_ALL, { op: "fail" })); return !g.pass && g.verdict.recall === 2 && g.verdict.errorRoute === "application"; })());
check("unparseable → ungraded; MASTERY „-“ → ungraded (never silently graded); PROBLEM → void, even without MASTERY",
  eq(dd(M_ALL, { parsed: false }), { status: "ungraded", reason: "unparseable" }) && eq(dd(M_ALL, { mastery: null }), { status: "ungraded", reason: "no_mastery" }) &&
  eq(dd(M_ALL, { problem: { note: "Zwei Antworten passen." }, mastery: null }), { status: "void", reason: "problem", note: "Zwei Antworten passen." }));
check("a verified core gap fails a RECALL-2 answer; an unverified one is ignored",
  !graded(dd(M_ALL, { coreGap: { quote: "Er wird kleiner, wenn der Stichprobenumfang wächst", note: "Richtung" } })).pass &&
  graded(dd(M_ALL, { coreGap: { quote: "Der Standardfehler ist immer größer als die Standardabweichung", note: "x" } })).pass &&
  graded(dd(M_ALL, { coreGap: { quote: "Er wird kleiner, wenn der Stichprobenumfang wächst", note: "Richtung" } })).verdict.coreGap?.note === "Richtung");
const contraCore = { answerQuote: "Er wird kleiner, wenn der Stichprobenumfang wächst", pageQuote: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang", page: 7 };
const gC = graded(dd(M_ALL, { contradictions: [contraCore] }));
check("a verified page contradiction on a core element fails (tied by its span and by the cited fact's anchor)",
  !gC.pass && gC.contradictions.length === 1 && gC.contradictions[0].core && eq(gC.contradictions[0].elementIds, ["E2"]));
check("the contradicted core element is the RETRY's element although its mark stands present", gC.marks[1].mark === "present" && eq(gC.retry?.elementIds, ["E2"]));
check("an OP-only fail (every core element present) brings no RETRY: the route is its remedy", graded(dd(M_ALL, { op: "fail" })).retry === null);
const SE_B = "Der Standardfehler ist die Standardabweichung der Stichprobenkennwerteverteilung. Er wird kleiner, wenn der Stichprobenumfang wächst. " +
  "Die Standardabweichung beschreibt die Streuung der Stichprobenmittelwerte.";
const gNC = graded(dd([M_ALL[0], M_ALL[1]], {
  answer: SE_B, contradictions: [{ answerQuote: "Die Standardabweichung beschreibt die Streuung der Stichprobenmittelwerte", pageQuote: "Die Standardabweichung beschreibt die Streuung der Einzelwerte", page: 8 }],
}));
check("a verified contradiction on a non-core element is shown but does not fail", gNC.pass && gNC.contradictions.length === 1 && !gNC.contradictions[0].core && eq(gNC.contradictions[0].elementIds, ["E3"]));
check("a contradiction with either quote not found is dropped",
  graded(dd(M_ALL, { contradictions: [{ ...contraCore, pageQuote: "Der Standardfehler steigt mit dem Stichprobenumfang" }] })).pass &&
  graded(dd(M_ALL, { contradictions: [{ ...contraCore, answerQuote: "Er wird größer mit dem Umfang" }] })).contradictions.length === 0);
const gT = graded(dd(M_ALL, { answer: "", transcript: SE }));
check("quotes found only in the handwriting transcript count, and mark the grade transcript-based", gT.pass && gT.transcriptBased && graded(dd(M_ALL, { transcript: "-" })).transcriptBased === false);
check("legacy pass = OP pass ∧ MASTERY ≥ 80 ∧ no verified core gap (RECALL not required)",
  graded(dd([], { mode: "legacy", mastery: 80 })).pass && !graded(dd([], { mode: "legacy", mastery: 79 })).pass &&
  !graded(dd(M_ALL, { mode: "legacy", mastery: 90, coreGap: { quote: "Er wird kleiner, wenn der Stichprobenumfang wächst", note: "x" } })).pass &&
  !graded(dd(M_ALL, { mode: "legacy", mastery: 90, op: "fail" })).pass);
const gB = graded(dd(M_ALL.slice(0, 2)));
check("a pass with exactly its core elements and none of the others is borderline (audit rule a)", gB.borderline && !g1.borderline);

// RETRY
const missed = [E[1]];
check("RETRY: the grader's line when 10–200 characters and free of the missed core's value words",
  eq(retryFor("Wie hängt der Standardfehler mit dem Umfang der Stichprobe zusammen?", missed, "Grenze den Standardfehler ab.", "german"),
    { text: "Wie hängt der Standardfehler mit dem Umfang der Stichprobe zusammen?", elementIds: ["E2"], fallback: false }));
check("RETRY: a line naming the missed value (sinkt, an inflection of it …) is replaced by the fixed fallback",
  eq(retryFor("Der Standardfehler sinkt — schreib auf, warum.", missed, "Grenze den Standardfehler ab.", "german"),
    { text: RETRY_FALLBACK.german, elementIds: ["E2"], fallback: true }) &&
  retryFor("Was passiert bei einem wachsenden Umfang der Erhebung?", missed, "Grenze den Standardfehler ab.", "german")?.fallback === true);
check("RETRY: too short, „-“ or none → the fallback (English in English)",
  retryFor("Warum?", missed, "q", "german")?.fallback === true && retryFor("-", missed, "q", "english")?.text === RETRY_FALLBACK.english &&
  retryFor(null, missed, "q", "german")?.text === "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat.");
check("RETRY: none when every core element is present; the deep grade carries it on a miss",
  retryFor("Egal was hier steht, es ist lang genug.", [], "q", "german") === null && g1.retry === null &&
  eq(g2.retry?.elementIds, ["E2"]) && g2.verdict.retryText === g2.retry?.text);

// feedback card
const FB = [
  "- Geschätzte Beherrschung dieser Aufgabe: 72 %",
  "- Was eine gute Antwort zeigen müsste:",
  "  - Standardfehler als Streuung der Mittelwerte",
  "  - etwas, das nur das Modell meint",
  "- Was der Student gut gemacht hat:",
  "  - Die Definition ist korrekt.",
  "- Fehlende, vage oder falsche Bestandteile:",
  "  - Keine.",
  "- Fachliches Feedback an den Studenten:",
  "  - Der Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 7).",
  "  - Der Standardfehler ist immer kleiner als 1.",
  "    Das gilt für jede Verteilung.",
].join("\n");
const GOOD = ["Standardfehler = Standardabweichung der Stichprobenkennwerteverteilung (S. 7)", "Der Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 7)"];
const keepLine = (line: string) => !/immer/.test(line);
const card = renderDeepFeedback(FB, { masteryShown: 80, goodAnswer: GOOD, keepLine, language: "german" });
check("feedback: the mastery line shows the clamped number", card.split("\n")[0] === "- Geschätzte Beherrschung dieser Aufgabe: 80 %");
check("feedback: the good-answer bullets are code's fact lines, read back by feedback-parse › goodAnswerBullets", eq(goodAnswerBullets(card), GOOD) && !card.includes("nur das Modell"));
check("feedback: a „Fachliches Feedback“ bullet failing the model-text check is dropped with its wrapped line; the rest stays as written",
  card.includes("sinkt mit wachsendem Stichprobenumfang (S. 7).") && !card.includes("immer kleiner") && !card.includes("jede Verteilung") &&
  card.includes("  - Die Definition ist korrekt.") && card.includes("  - Keine."));
const bare = renderDeepFeedback("- What the student did well:\n  - Clear contrast.", { masteryShown: 79, goodAnswer: GOOD, keepLine, language: "english" });
check("feedback: missing mastery and good-answer sections are added, in the card's language",
  bare.startsWith("- Estimated mastery of this task: 79 %\n- What a good answer would need to demonstrate:") && eq(goodAnswerBullets(bare), GOOD));
check("feedback: decideDeep renders the card when given one", graded(dd(M_ALL, { mastery: 72, feedback: { text: FB, goodAnswer: GOOD, keepLine } })).feedback === card);
const PLAIN = [
  "Geschätzte Beherrschung dieser Aufgabe: 72 %",
  "Was eine gute Antwort zeigen müsste:",
  "- etwas, das nur das Modell meint",
  "Fachliches Feedback an den Studenten:",
  "- Der Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 7).",
  "- Der Standardfehler ist immer kleiner als 1.",
  "Ein Absatz über Quantenmechanik, der immer gilt.",
].join("\n");
const plain = renderDeepFeedback(PLAIN, { masteryShown: 60, goodAnswer: GOOD, keepLine, language: "german" });
check("feedback fails closed (C04, RULES-01): plain labels are read; no model mastery, model good-answer bullet or rejected line survives",
  plain.split("\n")[0] === "- Geschätzte Beherrschung dieser Aufgabe: 60 %" && !plain.includes("72 %") && !plain.includes("nur das Modell") &&
  !plain.includes("immer") && plain.includes("sinkt mit wachsendem Stichprobenumfang (S. 7).") && eq(goodAnswerBullets(plain), GOOD) &&
  plain.split("\n").filter((l) => l.includes("Beherrschung")).length === 1);
const heads = renderDeepFeedback(["## Geschätzte Beherrschung dieser Aufgabe: 91 %", "**Was eine gute Antwort zeigen müsste:**", "  - Modellzeile",
  "## Fachliches Feedback an den Studenten", "- Der Standardfehler ist immer kleiner als 1.", "Der Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 7)."].join("\n"),
  { masteryShown: 79, goodAnswer: GOOD, keepLine, language: "german" });
check("feedback: heading and bold labels are labels; a prose line decides on its own; the card reads in one label form",
  heads.startsWith("- Geschätzte Beherrschung dieser Aufgabe: 79 %\n- Was eine gute Antwort zeigen müsste:") && !heads.includes("91 %") && !heads.includes("Modellzeile") &&
  !heads.includes("immer") && heads.includes("\nDer Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 7).") && heads.includes("- Fachliches Feedback an den Studenten:") &&
  eq(goodAnswerBullets(heads), GOOD));
const twice = renderDeepFeedback([FB, "- Geschätzte Beherrschung dieser Aufgabe: 95 %", "- Was eine gute Antwort zeigen müsste:", "  - noch eine Modellzeile",
  "Vorab: Beherrschung etwa 90 % geschätzt."].join("\n"), { masteryShown: 80, goodAnswer: GOOD, keepLine: () => true, language: "german" });
check("feedback: a second mastery line or good-answer section of the model and any other mastery percentage are dropped; lines before the first label too",
  !twice.includes("95 %") && !twice.includes("noch eine Modellzeile") && !twice.includes("90 %") && eq(goodAnswerBullets(twice), GOOD) &&
  !renderDeepFeedback("Einleitung vor jedem Label.\n- Was der Student gut gemacht hat:\n  - Gut.", { masteryShown: 80, goodAnswer: [], keepLine, language: "german" }).includes("Einleitung"));
const keepReal = modelLineKeeper([...GOOD, ...PAGES.map((p) => p.text)]);
check("modelLineKeeper (checkModelText, K-R4): a line in the facts' and pages' words stays, one with its own content words is dropped",
  keepReal("Der Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 7).") && !keepReal("Der Standardfehler ist immer kleiner als 1.") &&
  !keepReal("Der Standardfehler sinkt mit wachsendem Stichprobenumfang (S. 9).") &&
  renderDeepFeedback(FB, { masteryShown: 80, goodAnswer: GOOD, keepLine: keepReal, language: "german" }) === card);

// §3 the assignment and the rule-out (K-D3)
console.log("assignment and rule-out");
const term = (id: string, ownerId: string, label: string, forms: string[] = []): LexiconTerm => ({ id, ownerKind: "concept", ownerId, label, forms: [label, ...forms], slotType: "term" });
const REG = term("t-reg", "c-reg", "Regression zur Mitte", ["Regressionseffekt"]);
const TERMS: AssignTerms = { concept: REG, others: [term("t-ceil", "c-ceil", "Deckeneffekt", ["Ceiling-Effekt"]), term("t-floor", "c-floor", "Bodeneffekt"), term("t-lin", "c-lin", "Regression", ["lineare Regression"])] };
const V: ItemElement[] = [
  { id: "V1", text: "Zuordnung: Regression zur Mitte", factIds: ["F10"], core: true, kind: "assign" },
  { id: "V2", text: "Extreme Messwerte enthalten viel Messfehler und liegen bei Wiederholung näher am Mittelwert", factIds: ["F11"], core: true, kind: "fact" },
  { id: "V3", text: "Ein Deckeneffekt scheidet aus: die Werte liegen nicht an der Obergrenze", factIds: ["F12"], core: true, kind: "rule_out" },
];
const VA = "Das ist Regression zur Mitte: extreme Werte enthalten viel Zufallsfehler und liegen bei der Wiederholung näher am Mittelwert. " +
  "Ein Deckeneffekt kann es nicht sein, weil die Werte nicht an der Obergrenze der Skala liegen.";
const VM: RawMark[] = [
  { id: "V1", mark: "present", quote: "Das ist Regression zur Mitte" },
  { id: "V2", mark: "present", quote: "extreme Werte enthalten viel Zufallsfehler" },
  { id: "V3", mark: "present", quote: "Ein Deckeneffekt kann es nicht sein" },
];
const vx = (o: Partial<DeepGradeInput> & { elements?: ItemElement[] } = {}) => ({ elements: V, answer: VA, form: "vignette" as const, ruleOut: "c-ceil", assign: TERMS,
  partners: [{ id: "c-ceil", names: ["Deckeneffekt"] }], question: "Die schwächsten Studierenden im ersten Test schneiden im zweiten besser ab. Erkläre.", ...o });
const gV = graded(dd(VM, vx()));
check("the assignment naming the concept is present (a term inside its name is no second naming); rule-out present: pass",
  gV.pass && gV.assign?.mark === "present" && gV.assign.termId === "t-reg" && gV.verdict.op === "pass");
const VW = "Das ist ein Deckeneffekt, weil die Werte beim zweiten Test höher liegen. Extreme Werte enthalten viel Zufallsfehler. Ein Bodeneffekt kann es nicht sein.";
const gW = graded(dd([{ id: "V1", mark: "present", quote: "Das ist ein Deckeneffekt" }, VM[1], { id: "V3", mark: "present", quote: "Ein Bodeneffekt kann es nicht sein" }], vx({ answer: VW })));
check("an assignment naming the rule-out partner is wrong whatever the model marked: OP fails, the partner is the confusion",
  gW.assign?.mark === "wrong" && gW.assign.partnerId === "c-ceil" && gW.marks[0].mark === "wrong" && gW.verdict.op === "fail" && !gW.pass &&
  gW.verdict.confusedWith === "c-ceil" && gW.verdict.errorRoute === "confusion");
check("a negated partner in the assignment is a rule-out, not a hedge", judgeAssignment("kein Deckeneffekt, sondern Regression zur Mitte", TERMS).mark === "present" &&
  judgeAssignment("Regression zur Mitte oder ein Deckeneffekt", TERMS).mark === "wrong" && judgeAssignment("Das liegt am Zufall", TERMS).mark === "absent");
check("another term of the slot type (not the partner) is wrong too, with no partner", judgeAssignment("Das ist ein Bodeneffekt", TERMS).termId === "t-floor");
check("terms are matched like typed keys (concept-match.ts › termsInText): a typo still names the concept, a partner stays a partner",
  judgeAssignment("Das ist Regresion zur Mitte", TERMS).mark === "present" && judgeAssignment("Das ist ein Deckeneffect", TERMS).termId === "t-ceil" &&
  judgeAssignment("Das ist der Regressionseffekt", TERMS).mark === "present");
check("a negation covers its mention up to the contrast; „nicht nur“ negates nothing",
  judgeAssignment("Das ist keine Regression zur Mitte, sondern ein Deckeneffekt", TERMS).mark === "wrong" &&
  judgeAssignment("nicht um einen typischen Deckeneffekt, vielmehr Regression zur Mitte", TERMS).mark === "present" &&
  judgeAssignment("nicht nur ein Deckeneffekt, sondern auch Regression zur Mitte", TERMS).mark === "wrong");
const gU = graded(dd([{ id: "V1", mark: "present", quote: "Das ist sicher Regression zur Mitte" }, VM[1], VM[2]], vx()));
check("an assignment whose quote is not in the answer is absent: OP forced to fail (application)", gU.marks[0].mark === "absent" && gU.verdict.op === "fail" && gU.verdict.errorRoute === "application");
const gR = graded(dd([VM[0], VM[1]], vx()));
check("RULE_OUT set and its element not present: OP forced to fail although the model said pass", gR.verdict.op === "fail" && !gR.pass && gR.verdict.recall === 2);
check("RULE_OUT without a rule-out element: not forced, logged",
  (() => { const g = graded(dd(VM.slice(0, 2), vx({ elements: V.slice(0, 2) }))); return g.pass && g.warnings.includes("rule_out_without_element"); })());
check("an assignment element without its terms is absent (logged)", (() => { const g = graded(dd(VM, vx({ assign: null }))); return !g.pass && g.warnings.includes("assign_without_terms"); })());
check("CONFUSED_WITH counts only for a known partner name", resolvePartner("deckeneffekt", [{ id: "c-ceil", names: ["Deckeneffekt"] }]) === "c-ceil" &&
  resolvePartner("-", [{ id: "c-ceil", names: ["Deckeneffekt"] }]) === null && resolvePartner("Varianz", [{ id: "c-ceil", names: ["Deckeneffekt"] }]) === null &&
  graded(dd(M_ALL, { op: "fail", confusedWith: "SD" })).verdict.errorRoute === "confusion" &&
  graded(dd(M_ALL, { op: "fail", confusedWith: "Varianz" })).warnings.includes("confused_with_unknown"));

// §4 error route
console.log("error route");
const route = (o: Partial<Parameters<typeof deriveErrorRoute>[0]> = {}) =>
  deriveErrorRoute({ disputed: false, pass: false, recall: 1, op: "fail", confusedWith: null, family: "deep", form: "vignette", ...o });
check("disputed → none; a pass → none", route({ disputed: true, recall: 0 }) === null && route({ pass: true, recall: 2, op: "pass" }) === null);
check("RECALL 0 → memory, before any confusion", route({ recall: 0, confusedWith: "c-ceil" }) === "memory");
check("a verified partner → confusion", route({ confusedWith: "c-ceil" }) === "confusion");
check("OP failed in a methods form → method (design logic, interpreting a finding, critique, methods lens, study design)",
  (["design_logic", "interpret_finding", "critique", "methods_lens", "study_design"] as const).every((form) => route({ form }) === "method"));
check("OP failed otherwise → application; a fail on a core gap with OP pass → none", route() === "application" && route({ form: null }) === "application" &&
  route({ op: "pass", recall: 2 }) === null);

// §5 audits (D18, K-D7)
console.log("audits");
const au = (o: Partial<AuditInput> = {}): AuditInput => ({
  attemptId: "att-1", pass: true, masteryShown: 88, confidence: "unsure", mode: "practice", holdout: false, transcriptBased: false, borderline: false,
  countsForClimb: true, depth: 2, target: 3, passesSoFar: 0, ...o,
});
check("mock and holdout answers: 100 %", needsAudit(au({ mode: "mock" })).rule === "mock" && needsAudit(au({ holdout: true, pass: false })).audit);
check("a fail at „sicher“: 100 %, before any remedy", eq(needsAudit(au({ pass: false, masteryShown: 60, confidence: "sure" })), { audit: true, rule: "sure_fail", rate: 1 }));
check("a fast-path candidate (≥ 90 where two passes are needed) and the counted pass that climbs into or completes depth 4: 100 %",
  needsAudit(au({ masteryShown: 92, depth: 3, target: 4 })).rule === "fast_path" && needsAudit(au({ masteryShown: 86, depth: 3, target: 4, passesSoFar: 1 })).rule === "depth_four" &&
  needsAudit(au({ masteryShown: 81, depth: 4, target: 4, passesSoFar: 1 })).rule === "depth_four" && needsAudit(au({ masteryShown: 95, depth: 2, target: 3 })).rule === "sample");
check("SPEC-07: the first of two passes toward depth 4 climbs nothing and draws by the other rules",
  needsAudit(au({ masteryShown: 86, depth: 3, target: 4, passesSoFar: 0 })).rule === "sample" &&
  needsAudit(au({ masteryShown: 81, depth: 4, target: 4, passesSoFar: 0 })).rule === "borderline");
check("a pass that would not count (in session, refresh, remedial) is never a climb audit", needsAudit(au({ masteryShown: 92, depth: 3, target: 4, countsForClimb: false })).rule === "sample");
check("the borderline band is MASTERY 70–85 (a pass shows 80–85): 85 is borderline, 86 is not",
  eq(AUDIT_BORDERLINE_MASTERY, [70, 85]) && needsAudit(au({ masteryShown: 85 })).rule === "borderline" && needsAudit(au({ masteryShown: 86 })).rule === "sample");
check("transcript-based passes 50 %, borderline passes (MASTERY 70–85 or exactly the core) 20 %, the rest 10 %",
  needsAudit(au({ transcriptBased: true, masteryShown: 82 })).rate === P.audit.transcriptPassRate && P.audit.transcriptPassRate === 0.5 &&
  needsAudit(au({ masteryShown: 84 })).rate === P.audit.baseRate + P.audit.borderlineExtra && needsAudit(au({ masteryShown: 93, borderline: true })).rule === "borderline" &&
  needsAudit(au({ masteryShown: 93 })).rate === 0.1 && needsAudit(au({ pass: false, masteryShown: 60 })).rule === "sample" && needsAudit(au({ depth: null, target: null, masteryShown: 95 })).rule === "sample");
const share = (o: Partial<AuditInput>) => Array.from({ length: 4000 }, (_, i) => needsAudit(au({ ...o, attemptId: `att-${i}` })).audit).filter(Boolean).length / 4000;
const s10 = share({ masteryShown: 93 }), s20 = share({ masteryShown: 84 }), s50 = share({ transcriptBased: true });
check("the draws hit their rates (4,000 attempt ids)", Math.abs(s10 - 0.1) < 0.02 && Math.abs(s20 - 0.2) < 0.025 && Math.abs(s50 - 0.5) < 0.03, `${s10} · ${s20} · ${s50}`);
check("the draw is deterministic per attempt id and reads the policy",
  eq(needsAudit(au({ attemptId: "x-7", masteryShown: 93 })), needsAudit(au({ attemptId: "x-7", masteryShown: 93 }))) &&
  !needsAudit(au({ masteryShown: 93 }), { ...P, audit: { ...P.audit, baseRate: 0 } }).audit && needsAudit(au({ masteryShown: 93 }), { ...P, audit: { ...P.audit, baseRate: 1 } }).audit);
check("same verdict → confirmed (≥ 90 then counts as both); a different one → disputed and void; none after 24 h → a plain pass",
  eq(resolveAudit({ pass: true, masteryShown: 92 }, { pass: true }), { audit: "confirmed", void: false, fastPass: true, confidentError: null }) &&
  resolveAudit({ pass: true, masteryShown: 85 }, { pass: true }).fastPass === false &&
  eq(resolveAudit({ pass: true, masteryShown: 92 }, { pass: false }), { audit: "disputed", void: true, fastPass: false, confidentError: null }) &&
  eq(resolveAudit({ pass: true, masteryShown: 92 }, null), { audit: "none", void: false, fastPass: false, confidentError: null }));
check("a sure fail's confident error is confirmed with the audit, refuted by a dispute",
  resolveAudit({ pass: false, masteryShown: 50 }, { pass: false }, { confidentError: true }).confidentError === "confirmed" &&
  resolveAudit({ pass: false, masteryShown: 50 }, { pass: true }, { confidentError: true }).confidentError === "refuted");
{
  const st = { depth: 3, passes: 0, lastPassDay: null, lastDeepDay: null, route: null, routePartnerId: null, routeDay: null, lastForm: null };
  const base = { itemDepth: 3, form: "vignette" as const, route: null, nonPromoting: false, context: "spaced" as const, pass: true, recall: 2 as const,
    masteryShown: 92, confidence: "sure" as const, errorRoute: null, partnerId: null };
  const confirmed = resolveAudit({ pass: true, masteryShown: 92 }, { pass: true });
  const disputed = resolveAudit({ pass: true, masteryShown: 92 }, { pass: false });
  check("the depth dial reads the resolution: confirmed ≥ 90 completes a two-pass step at once; disputed counts nothing",
    decideDepth(st, 4, { ...base, audit: confirmed.audit === "confirmed" ? "confirmed" : "none", void: confirmed.void }, 100, "term", "Theory", P.depth).outcome === "climb" &&
    decideDepth(st, 4, { ...base, audit: "disputed", void: disputed.void }, 100, "term", "Theory", P.depth).outcome === "not_counted");
}

// §6 micro grades and statements
console.log("micro grades");
const ME: ItemElement[] = [
  { id: "E1", text: "Der Median ist der Wert, der die geordneten Daten halbiert", factIds: ["F20"], core: true, kind: "fact" },
  { id: "E2", text: "Der Median ist robust gegen Ausreißer", factIds: ["F21"], core: false, kind: "fact" },
];
const MA = "Der Median teilt die sortierten Werte in zwei gleich große Hälften und ist robust gegen Ausreißer.";
const micro = (marks: RawMark[], o: Partial<Parameters<typeof decideMicro>[1]> = {}) =>
  decideMicro(ME, { marks, confusion: null, note: null, answer: MA, partners: [{ id: "c-mod", names: ["Modus"] }], ...o });
const P1: RawMark = { id: "E1", mark: "present", quote: "teilt die sortierten Werte in zwei gleich große Hälften" };
const P2: RawMark = { id: "E2", mark: "present", quote: "robust gegen Ausreißer" };
check("every core element present and none wrong → correct", micro([P1, P2]).verdict === "correct" && micro([P1]).verdict === "correct");
check("a non-core element wrong → partial; a core element wrong → wrong; nothing present → wrong",
  micro([P1, { ...P2, mark: "wrong" }]).verdict === "partial" && micro([{ ...P1, mark: "wrong" }, P2]).verdict === "wrong" && micro([]).verdict === "wrong");
check("a present mark without a verified quote is absent", micro([{ ...P1, quote: "halbiert die geordneten Daten genau" }, P2]).verdict === "partial");
check("the NOTE reaches him only through the model-text check; „-“ never",
  micro([P1], { note: "Median halbiert.", keepNote: () => true }).note === "Median halbiert." && micro([P1], { note: "Median halbiert." }).note === null &&
  micro([P1], { note: "Median ist immer 0.", keepNote: (n) => !/immer/.test(n) }).note === null && micro([P1], { note: "-", keepNote: () => true }).note === null);
check("a CONFUSION partner counts with a known name and a verified quote only",
  micro([P1], { confusion: { partner: "Modus", quote: "zwei gleich große Hälften" } }).confusedWith === "c-mod" &&
  micro([P1], { confusion: { partner: "Modus", quote: "der häufigste Wert" } }).confusedWith === null &&
  micro([P1], { confusion: { partner: "Mittelwert", quote: "zwei gleich große Hälften" } }).confusedWith === null);
const noCore = ME.map((e) => ({ ...e, core: false }));
check("an element list without a core flag counts every element as core (still answerable correctly)",
  decideMicro(noCore, { marks: [P1, P2], confusion: null, note: null, answer: MA, partners: [] }).verdict === "correct" &&
  decideMicro(noCore, { marks: [P1], confusion: null, note: null, answer: MA, partners: [] }).verdict === "partial");
const keepNote = modelLineKeeper(ME.map((e) => e.text));
check("a NOTE in the elements' words passes the real check; one with its own content words is dropped",
  micro([P1], { note: "Der Median halbiert die geordneten Daten.", keepNote }).note === "Der Median halbiert die geordneten Daten." &&
  micro([P1], { note: "Der Median ist der häufigste Wert.", keepNote }).note === null);

// §7 appeals
console.log("appeals");
const allowed = (o: Partial<Parameters<typeof appealAllowed>[0]> = {}) =>
  appealAllowed({ family: "deep", gradedBy: "deep", status: "graded", appeal: "none", gradedDay: 100, today: 105, ...o });
check("LLM-graded deep, chain, integration, forward-cue and statement answers — [owner, 2026-10-23] keys, lists and calculations too —, once, within 14 days",
  APPEAL_WINDOW_DAYS === 14 && allowed() && allowed({ family: "forward_cue", gradedBy: "micro" }) && allowed({ family: "statement", gradedBy: "micro" }) &&
  (["reverse_cue", "set_recall", "procedure"] as const).every((family) => allowed({ family, gradedBy: "micro" })) &&
  allowed({ today: 114 }) && !allowed({ today: 115 }) && !allowed({ appeal: "kept" }));
check("never for a code-graded key, an override, an ungraded, void or pending attempt, or a retry",
  !allowed({ family: "reverse_cue", gradedBy: "code" }) && !allowed({ gradedBy: "override" }) && !allowed({ status: "ungraded" }) && !allowed({ status: "void" }) &&
  !allowed({ status: "pending" }) && !allowed({ family: "retry", gradedBy: "micro" }) && !allowed({ gradedDay: null }));
const failMarks: ElementMark[] = [
  { id: "E1", mark: "present", quote: M_ALL[0].quote, verified: true }, { id: "E2", mark: "absent", quote: null, verified: false }, { id: "E3", mark: "absent", quote: null, verified: false },
];
const stored = (o: Partial<StoredGrade> = {}): StoredGrade => ({
  kind: "deep", marks: failMarks, modelOp: "pass", op: "pass", mastery: 74, masteryShown: 74, recall: 1, pass: false, coreGap: null, contradictions: [],
  confusedWith: null, errorRoute: "application", outcome: null, ...o,
});
const reply = (o: Partial<AppealReply> = {}): AppealReply => ({ verdict: "raise", marks: M_ALL, pageSupport: null, cardWrong: false, patches: [], note: "Du hast den Umfang genannt.", ...o });
const ctx = { elements: E, answer: SE, transcript: null, pages: PAGES, mode: "grounded" as const, ruleOut: null, assign: null, family: "deep" as const, form: "contrast" as const };
const up = acceptAppeal(reply(), stored(), ctx);
check("raise: re-marks with verified answer quotes make the grade pass → raised, 74 → 80, the route cleared",
  up.state === "raised" && up.pass === true && up.recall === 2 && up.before === 74 && up.after === 80 && up.errorRoute === null && up.marks[1].mark === "present");
check("[owner, 2026-10-23] raise with quotes not in his answer → raised all the same (the VERDICT decides); the unverified re-mark is not stored",
  (() => { const d = acceptAppeal(reply({ marks: [{ id: "E2", mark: "present", quote: "Er wird mit mehr Personen genauer" }] }), stored(), ctx); return d.state === "raised" && d.pass === true && d.marks[1].mark === "absent"; })());
check("a re-mark that improves the grade is still kept when the grader asked to keep it", acceptAppeal(reply({ verdict: "keep" }), stored(), ctx).state === "kept");
const passMarks: ElementMark[] = M_ALL.map((m) => ({ ...m, verified: true }));
const down = acceptAppeal(reply({ verdict: "lower", marks: [{ id: "E2", mark: "wrong", quote: "Er wird kleiner, wenn der Stichprobenumfang wächst" }] }),
  stored({ marks: passMarks, recall: 2, pass: true, mastery: 85, masteryShown: 85, errorRoute: null }), ctx);
check("lower: a verified wrong quote on a core element → lowered, 85 → 79", down.state === "lowered" && down.pass === false && down.after === 79 && down.recall === 0 && down.errorRoute === "memory");
check("[owner, 2026-10-23] lower without a quote → lowered all the same (85 → 79), the stored marks kept (an absent re-mark withdraws none)",
  (() => { const d = acceptAppeal(reply({ verdict: "lower", marks: [{ id: "E2", mark: "absent", quote: null }] }), stored({ marks: passMarks, recall: 2, pass: true, masteryShown: 85 }), ctx);
    return d.state === "lowered" && d.pass === false && d.after === 79 && d.marks[1].mark === "present"; })());
const GAP = "Er wird kleiner, wenn der Stichprobenumfang wächst";
const gapStored = stored({ marks: passMarks, recall: 2, pass: false, coreGap: { quote: GAP }, masteryShown: 79, errorRoute: null });
const support = (pageQuote: string, answerQuote: string | null) => reply({ marks: [], pageSupport: { pageQuote, page: 7, answerQuote } });
check("a verified PAGE_SUPPORT (his claim quoted from his answer, the page quote on a page) lifts the core gap that claim overlaps → raised, 79 → 80",
  (() => { const d = acceptAppeal(support("Der Standardfehler sinkt mit wachsendem Stichprobenumfang", GAP), gapStored, ctx); return d.state === "raised" && d.after === 80 && eq(d.pageSupport, { page: 7, quote: "Der Standardfehler sinkt mit wachsendem Stichprobenumfang" }); })());
check("SPEC-03/C07: a PAGE_SUPPORT without an answer quote, with one not in his answer, or with a page quote on no page is not shown (the VERDICT still raises)",
  [support("Der Standardfehler sinkt mit wachsendem Stichprobenumfang", null), support("Der Standardfehler sinkt mit wachsendem Stichprobenumfang", "Er wird mit mehr Personen genauer"),
    support("Der Standardfehler steigt mit dem Umfang", GAP)].every((r) => { const d = acceptAppeal(r, gapStored, ctx); return d.state === "raised" && d.pageSupport === null; }));
check("[owner, 2026-10-23] a raise passes a fail whose re-marks leave RECALL 0: RECALL 1 at least, OP pass, 55 → 80, the route cleared (before: kept)",
  (() => {
    const none: ElementMark[] = E.map((e) => ({ id: e.id, mark: "absent" as const, quote: null, verified: false }));
    const d = acceptAppeal(reply({ marks: [] }), stored({ marks: none, recall: 0, mastery: 55, masteryShown: 55, errorRoute: "memory" }), ctx);
    return d.state === "raised" && d.recall === 1 && d.op === "pass" && d.after === 80 && d.errorRoute === null;
  })() && acceptAppeal(reply(), stored({ marks: passMarks, recall: 2, pass: true, masteryShown: 85 }), ctx).state === "kept");
check("an appeal decides again from the grader's own OP: a verified assignment re-mark lifts a forced OP fail",
  (() => {
    const vStored: StoredGrade = { ...stored(), marks: [{ id: "V1", mark: "absent", quote: null, verified: false }, { id: "V2", mark: "present", quote: VM[1].quote, verified: true },
      { id: "V3", mark: "present", quote: VM[2].quote, verified: true }], modelOp: "pass", op: "fail", recall: 2, pass: false, masteryShown: 79 };
    const d = acceptAppeal(reply({ marks: [VM[0]] }), vStored, { ...ctx, elements: V, answer: VA, ruleOut: "c-ceil", assign: TERMS, form: "vignette" });
    return d.state === "raised" && d.op === "pass" && d.pass === true;
  })());
check("CARD_WRONG with PATCH lines asks for a recheck; without PATCH none",
  eq(acceptAppeal(reply({ verdict: "keep", cardWrong: true, patches: ["F2 | TEXT: … | ANCHOR: „…“ [S. 7]"] }), stored(), ctx).recheck, ["F2 | TEXT: … | ANCHOR: „…“ [S. 7]"]) &&
  acceptAppeal(reply({ cardWrong: true }), stored(), ctx).recheck === null);
{
  // [owner, 2026-10-23] a micro appeal by its VERDICT alone: raise → correct, lower → wrong, keep → as stored
  const mStored = (outcome: "correct" | "partial" | "wrong"): StoredGrade => ({ ...stored(), kind: "micro", outcome,
    marks: [{ id: "E1", mark: "absent", quote: null, verified: false }, { id: "E2", mark: "present", quote: P2.quote, verified: true }] });
  const mctx = (family: "forward_cue" | "statement" | "reverse_cue") => ({ ...ctx, elements: ME, answer: MA, family });
  const up2 = acceptAppeal(reply({ marks: [P1] }), mStored("partial"), mctx("forward_cue"));
  check("a micro appeal: raise → correct (partial and wrong alike), the verified re-mark stored", up2.state === "raised" && up2.outcome === "correct" && up2.marks[0].mark === "present"
    && acceptAppeal(reply({ marks: [] }), mStored("wrong"), mctx("reverse_cue")).outcome === "correct");
  check("…lower → wrong without a quote; keep → as stored; a raise of a correct, a lower of a wrong answer is kept",
    acceptAppeal(reply({ verdict: "lower", marks: [] }), mStored("correct"), mctx("forward_cue")).outcome === "wrong"
    && acceptAppeal(reply({ verdict: "keep", marks: [P1] }), mStored("partial"), mctx("forward_cue")).state === "kept"
    && acceptAppeal(reply(), mStored("correct"), mctx("forward_cue")).state === "kept" && acceptAppeal(reply({ verdict: "lower" }), mStored("wrong"), mctx("forward_cue")).state === "kept");
  check("a statement-reason appeal follows the same rule as a forward cue's (before: the statement rule)",
    ["statement", "forward_cue"].every((f) => acceptAppeal(reply({ marks: [P1, { ...P2, mark: "wrong" }] }), mStored("partial"), mctx(f as "statement")).outcome === "correct"));
}

// §8 chains (D19, K-D4)
console.log("chains");
const step = (pass: boolean, o: Partial<DeepGradeInput> = {}) => dd(pass ? M_ALL : [M_ALL[0]], { mastery: pass ? 90 : 70, ...o });
const steps = (...outcomes: DeepGradeOutcome[]) => outcomes.map((outcome, i) => ({ stepId: `S${i + 1}`, outcome }));
const chainPass = graded(combineChain(steps(step(true), step(true)), "german"));
check("a chain passes only when every step passes", chainPass.pass && chainPass.verdict.masteryShown === 90 && chainPass.retry === null);
const chainFail = graded(combineChain(steps(step(true), step(false, { retry: "Wie hängt der Standardfehler mit dem Umfang zusammen?" })), "german"));
check("one failed step fails the chain: the lowest RECALL, OP of all steps, MASTERY ≤ 79, the failed step's route (none: RECALL 1, OP pass) and RETRY",
  !chainFail.pass && chainFail.verdict.recall === 1 && chainFail.verdict.masteryShown === 79 && chainFail.verdict.errorRoute === null &&
  chainFail.retry?.text === "Wie hängt der Standardfehler mit dem Umfang zusammen?");
check("missed elements of several steps share the fixed RETRY", combineChain(steps(step(false), step(false)), "english").status === "graded" &&
  graded(combineChain(steps(step(false), step(false)), "english")).retry?.text === RETRY_FALLBACK.english);
check("C05: steps that reuse E1–E3 stay apart — marks, RETRY elements and contradictions are step-qualified",
  eq(chainFail.marks.map((m) => [m.id, m.mark]), [["S1:E1", "present"], ["S1:E2", "present"], ["S1:E3", "present"], ["S2:E1", "present"], ["S2:E2", "absent"], ["S2:E3", "absent"]]) &&
  eq(chainFail.retry?.elementIds, [chainElementId("S2", "E2")]) && chainElementId("S2", "E2") === "S2:E2" &&
  eq(graded(combineChain(steps(step(true), dd(M_ALL, { contradictions: [contraCore] })), "german")).contradictions[0].elementIds, ["S2:E2"]));
check("an ungraded or void step makes the chain ungraded or void",
  combineChain(steps(step(true), dd(M_ALL, { mastery: null })), "german").status === "ungraded" &&
  combineChain(steps(step(true), dd(M_ALL, { problem: { note: "x" } })), "german").status === "void" && combineChain([], "german").status === "ungraded");

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptverdicts checks passed");
