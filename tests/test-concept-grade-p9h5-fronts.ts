// @suite conceptmatch
/**
 * Konzept-Lernen team engine — grading after the tenth live run, the front swaps (P9h5 part A, Should 6 = SYS10-13, and its review's
 * FID-1, COR-3), pure; a file of conceptmatch. §5 moved verbatim from `tests/test-concept-grade-p9h5.ts` along the size cap (P9h5
 * part B's integrator: that file's call-5 re-premise crossed 28,000 B; its helpers copied). Two edits that change a word's first
 * letters make another word, a minimal pair; a German misspelling is one written letter, a typo. Test content: statistics (root
 * rule 12). No model, no database.
 *   §6 the P9h5 part-B review round, each rule beside the case it still refuses: [FID-4] a list's near-miss lines code no longer marks
 *      ([owner, 2026-10-23] the list goes to the micro-grader whole; code's verdict stays its hint); [FID-6] Roman counts, alias parts; [GEN-B4] elliptical coordination, Latin plurals, a
 *      3–4-letter head, the title's compound tail; [FID-5] a trailing attribution's bare name; [COR-1, GEN-B1] a code of the key's own
 *      system beside no key name; [RULES-1] a part shorter than 5 letters, an arrow line's later hits, a code-shaped answer for a key
 *      without a code.
 */
// SECTIONS (grep "^// §"):
//   §5 front swaps · §6 the P9h5 part-B review round
import type { LexiconTerm, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { gradeSet, overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { partialsOf } from "../src/lib/concepts/concept-match-frames";
import { wordForm } from "../src/lib/concepts/concept-match-natural";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { frontEdits, isMinimalPair } from "../src/lib/concepts/concept-term-forms";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const key = (label: string, o: { accept?: string[]; ownerId?: string } = {}): TermKey => ({ label, ownerId: o.ownerId ?? `fact:${label}`, slotType: "term",
  pending: [], accept: [{ form: label, origin: "key" }, ...(o.accept ?? []).map((form) => ({ form, origin: "page" as const }))] });
/** Code's grade, then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, cue: string | null, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue }), cue);
const v = (answer: string, k: TermKey, cue: string | null, ctx: MatchContext = {}) => { const g = via(answer, k, cue, ctx); return g.verdict === "wrong" ? `wrong:${g.refusal}` : g.verdict; };
const grades = (answers: string[], k: TermKey, cue: string | null, ctx: MatchContext = {}) => answers.map((a) => v(a, k, cue, ctx));
const all = (answers: string[], want: string, k: TermKey, cue: string | null, ctx: MatchContext = {}) => grades(answers, k, cue, ctx).every((g) => g.startsWith(want));

// §5 front swaps
console.log("P9h5 §5 — two edits that swap a word's front make another word (SYS10-13)");
const QUAL = key("qualitativ"), QUANT = key("quantitativ"), Q_CUE = "Wie heißen Variablen ohne echte Zahlen, mit denen keine Rechenoperationen möglich sind?";
check("„quantitativ“ for „qualitativ“ and back wrong, a minimal pair with its override closed (P9h4: correct, two edits); „qualitatv“, „quantitatv“ correct",
  v("quantitativ", QUAL, Q_CUE) === "wrong:minimal_pair" && v("qualitativ", QUANT, Q_CUE) === "wrong:minimal_pair" && isMinimalPair("quantitativ", "qualitativ")
  && isMinimalPair("qualitativ", "quantitativ") && !overrideAllowed(via("quantitativ", QUAL, Q_CUE), "reverse_cue", false).allowed
  && eq(gradeTerm("qualitatv", QUAL).edits, 1) && v("qualitatv", QUAL, Q_CUE) === "correct" && v("quantitatv", QUANT, Q_CUE) === "correct",
  [v("quantitativ", QUAL, Q_CUE), v("qualitativ", QUANT, Q_CUE), v("qualitatv", QUAL, Q_CUE)]);
check("…their noun phrases: „qualitative Variable(n)“ correct under the cue, „quantitative Variable“ wrong",
  all(["qualitative Variable", "qualitative Variablen", "qualitative"], "correct", QUAL, Q_CUE) && all(["quantitative Variable", "quantitative"], "wrong", QUAL, Q_CUE));
const HC = "Wie nennt man eine vermutete Antwort auf eine Forschungsfrage?";
check("[FID-1] a German misspelling is one written letter, a typo (P9h5a: minimal pairs); a typo's „oe“ no umlaut",
  ["Hüpothese|Hypothese", "Nullhüpothese|Nullhypothese", "Hüpothesentest|Hypothesentest", "Stöchprobe|Stichprobe", "kwalitativ|qualitativ", "Oerationalisierunk|Operationalisierung"]
    .every((x) => { const [a, k] = x.split("|"); return v(a, key(k), HC) === "correct" && !isMinimalPair(a, k); }) && v("quantitativ", QUAL, Q_CUE) === "wrong:minimal_pair");
check("[COR-3] the front is six written letters (no doubled consonant pulls a seventh in): „Imtellegenz“, „xorrelztions…“ correct",
  v("Imtellegenz", key("Intelligenz"), null) === "correct" && v("xorrelztionskoeffizient", key("Korrelationskoeffizient"), null) === "correct" && frontEdits("imtellegenz", "intelligenz") === 1);
check("„Deduktion“ for „Induktion“ wrong (two letters of its front swapped); a typo stays one: letters moved („Realibilität“), dropped behind the front, one edit",
  v("Deduktion", key("Induktion"), null) === "wrong:minimal_pair" && v("Realibilität", key("Reliabilität"), null) === "correct"
  && v("Signifkanz", key("Signifikanz"), null) === "correct" && v("Standradabweichung", key("Standardabweichung"), null) === "correct"
  && v("signifikant", key("Signifikanz"), null) === "correct");
check("frontEdits: two for „quanti…“/„qualit…“, none for „Kovariate“/„Kovarianz“ (its edits behind the front), one for a dropped letter",
  frontEdits("quantitativ", "qualitativ") === 2 && frontEdits("kovariate", "kovarianz") === 0 && frontEdits("sgnifikanz", "signifikanz") === 1);

// §6 the P9h5 part-B review round
console.log("P9h5b review §6 — near-miss lines, Roman counts, alias parts, ellipses, Latin and short heads, attributions, codes");
{
  const set = (labels: string[], ordered = false) => ({ ordered, members: labels.map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: null })) });
  const PH = set(["Phase der Planung", "Phase der Erhebung", "Phase der Auswertung"], true), PH_CUE = "Nenne die drei Phasen einer Studie in der richtigen Reihenfolge.";
  const g = (a: string | string[], s = PH, cue = PH_CUE, lexicon?: LexiconTerm[]) => gradeSet(a, s, { cue, lexicon });
  const stadium = g("Planungsstadium, Erhebungsstadium, Auswertungsstadium"), sammlung = g(["Planung", "Datensammlungsphase", "Auswertung"]);
  check("[FID-4] lines sharing only a stem or compound head with an open member stay code's misses (all three „…stadium“; „Datensammlungsphase“ for „Phase der Erhebung“) — [owner, 2026-10-23] no near lines: the micro-grader reads the whole list",
    stadium.verdict === "wrong" && sammlung.verdict === "partial" && !("near" in stadium) && !("near" in sammlung), [stadium, sammlung]);
  check("…a swapped order of an ordered set: partial", g(["Erhebung", "Planung", "Auswertung"]).verdict === "partial");
  const SK = set(["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"], true), SK_CUE = "Nenne die vier Skalenniveaus in der richtigen Reihenfolge.";
  check("[FID-6] a Roman count in one line („I. … II. … IV. …“) and undotted („I Nominalskala, II …“) split like „1. … 2. …“: 4 of 4 (was a hedge, 2 of 4)",
    g("I. Nominalskala II. Ordinalskala III. Intervallskala IV. Verhältnisskala", SK, SK_CUE).verdict === "correct"
    && g("I Nominalskala, II Ordinalskala, III Intervallskala, IV Verhältnisskala", SK, SK_CUE).verdict === "correct"
    && g("II Ordinalskala, III Intervallskala", SK, SK_CUE).verdict !== "correct");
  const KW = set(["Lagemaß", "Streuung/ Dispersion", "Schiefe"]), KW_CUE = "Nenne die drei Arten von Kennwerten.";
  check("[FID-6] an alias-list label's parts are its names („Streuung“, „Dispersion“ for „Streuung/ Dispersion“), beside another unit „Streuung“ too",
    g(["Lagemaß", "Streuung", "Schiefe"], KW, KW_CUE).verdict === "correct" && g(["Lagemaß", "Dispersion", "Schiefe"], KW, KW_CUE).verdict === "correct"
    && g(["Lagemaß", "Streuung", "Schiefe"], KW, KW_CUE, [{ id: "c", ownerKind: "concept", ownerId: "u-str", label: "Streuung", forms: [], slotType: "term" }]).verdict === "correct");
  const VAL = set(["Inhaltsvalidität", "Kriteriumsvalidität", "Konstruktvalidität"]), REL = set(["Retest-Reliabilität", "Paralleltest-Reliabilität", "Split-Half-Reliabilität"]);
  check("[GEN-B4] an elliptical coordination takes its last word's tail: „Inhalts-, Kriteriums- und Konstruktvalidität“, „Retest-, Paralleltest- und Split-Half-Reliabilität“, „Nominal-, Ordinal-, Intervall-, Verhältnisskala“",
    g("Inhalts-, Kriteriums- und Konstruktvalidität", VAL, "Nenne die drei Arten der Validität.").verdict === "correct"
    && g("Retest-, Paralleltest- und Split-Half-Reliabilität", REL, "Nenne die drei Arten der Reliabilität.").verdict === "correct"
    && g("Nominal-, Ordinal-, Intervall-, Verhältnisskala", SK, SK_CUE).verdict === "correct");
  const ST = set(["Planungsstadium", "Erhebungsstadium", "Auswertungsstadium"], true), MASS = set(["Lagemaß", "Streuungsmaß", "Zusammenhangsmaß"]);
  check("[GEN-B4] a Latin plural („Stadien“ / „-stadium“), a short head („Maße“ / „-maß“), the title's compound tail („Skalenniveaus“ / „-skala“) come off",
    wordForm("kriterien", "kriterium") === "number" && wordForm("skalen", "skala") === "number" && wordForm("typen", "typus") === "number"
    && g("Planung, Erhebung, Auswertung", ST, "Nenne die drei Stadien einer Studie in der richtigen Reihenfolge.").verdict === "correct"
    && g("Lage, Streuung, Zusammenhang", MASS, "Nenne die drei Maße.").verdict === "correct" && g("nominal, ordinal, intervall, verhältnis", SK, SK_CUE).verdict === "correct"
    && g("Lage, Streuung, Schiefe", set(["Lagemaß", "Streuungsmaß", "Schiefe"]), "Nenne die drei Maße.").verdict === "correct");
  check("…never a cue that names no head: „nominal, ordinal, interval, ratio“ for the English scales under „levels of measurement“ stays a miss",
    gradeSet("nominal, ordinal, interval, ratio", set(["nominal scale", "ordinal scale", "interval scale", "ratio scale"]), { cue: "Name the four levels of measurement." }).verdict === "wrong");
  const RHO = key("Rho nach Spearman"), CUE = "Wie heißt das Rangkorrelationsmaß?";
  check("[FID-5] a trailing attribution's bare name is a part of the key: „Rho“ for „Rho nach Spearman“ pending (was wrong); „Tau“ wrong; „nach der Intervention“ no name",
    v("Rho", RHO, CUE) === "pending" && v("Tau", RHO, CUE) === "wrong:no_match" && partialsOf("Rho nach Spearman").some((p) => p.compact === "rho")
    && !partialsOf("Messung nach der Intervention").some((p) => p.compact === "messung"));
  const H0 = key("Nullhypothese (H0)"), H_CUE = "Wie heißt die Hypothese, die keinen Effekt annimmt?", R2 = key("Bestimmtheitsmaß (R²)"), K12 = key("Kennwert der Norm (K12)");
  const ISO: LexiconTerm[] = [{ id: "c-iso", ownerKind: "concept", ownerId: "u-iso", label: "ISO-3534", forms: [], slotType: "term" }];
  check("[COR-1, GEN-B1] only a code of the key's system beside no key name is another code: „H1“, „K13“ wrong; „G1 und G2“, „nicht H1“, „SPSS 27“, „(ISO-3534)“ pending; „… in Gruppe G1“ no_match, no minimal pair",
    v("H1", H0, H_CUE) === "wrong:minimal_pair" && v("K13", K12, null) === "wrong:minimal_pair"
    && all(["Nullhypothese: kein Unterschied zwischen G1 und G2", "Nullhypothese (kein Unterschied zwischen M1 und M2)", "Nullhypothese, nicht H1", "Nullhypothese (Gegenteil von H1)"], "pending", H0, H_CUE)
    && v("Bestimmtheitsmaß (in SPSS 27 ausgegeben)", R2, null) === "pending" && v("Kennwert der Norm (ISO-3534)", K12, null) === "pending"
    && v("Kennwert der Norm (ISO-3534)", K12, null, { lexicon: ISO }) === "pending" && v("Hypothese ohne Effekt in Gruppe G1", H0, H_CUE) === "wrong:no_match",
    grades(["H1", "Nullhypothese: kein Unterschied zwischen G1 und G2", "Nullhypothese, nicht H1"], H0, H_CUE));
  check("[RULES-1] a part shorter than 5 letters is pending („Holm“ for „Holm-Korrektur“), a lone frame word stays wrong („Typ“ for „Typ I“)",
    v("Holm", key("Holm-Korrektur"), null) === "pending" && v("Typ", key("Typ I"), null).startsWith("wrong"));
  const ARROW = set(["Hypothese", "Stichprobe", "Test"], true), arrow = g("Erholung → Stichprobe → Test", ARROW, "Nenne die drei Schritte in der richtigen Reihenfolge.");
  check("[RULES-1] an arrow line whose first piece names no member: partial with both later hits (`arrowPieces`)",
    arrow.verdict === "partial" && eq(arrow.lines.map((l) => l.member), [null, 1, 2]), arrow.lines.map((l) => [l.text, l.member]));
  check("[RULES-1] a code-shaped answer for a key without a code is never another code: „Quartil Q1“ for „unteres Quartil“, „Kennwert K12“ for „Kennwert“ pending",
    v("Quartil Q1", key("unteres Quartil"), null) === "pending" && v("Kennwert K12", key("Kennwert"), null) === "pending");
}

if (failures) {
  console.error(`\nconceptmatch (P9h5 fronts): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptmatch (P9h5 fronts): all checks passed (front swaps, written spellings; the part-B review round)");
