// @suite conceptmatch
/**
 * Konzept-Lernen team engine — grading after the tenth live run (P9h5 part A, slot S2: Must 3 = SYS10-2 and Should 6 = SYS10-13 of
 * „Real-run findings — tenth live run (2026-10-04, Statistik I, P9h4, the first other lecture)“), pure; a file of conceptmatch. Run 10
 * graded the natural noun phrase of six live adjective keys wrong — „dichotome/diskrete/manifeste/latente Variable“ a closer term to
 * the cue's own „Variable“ or to the key's sub-unit, „abhängige Variablen“ one to the member „abhängig“, „intraindividuelle
 * Variation“ one to its own unit — and a probe graded „quantitativ“ for „qualitativ“ (and back) correct with two edits. Test content:
 * statistics (root rule 12): Statistik I's variable types, UV/AV, inter-/intra-individual variation, qualitative and quantitative
 * variables. No model, no database. [P9h5 review] §3b FID-2 twin keys, §2 RULES-3, §4 RULES-4 (§5, FID-1/COR-3: `-fronts.ts`).
 * [P9h5b, call 5 of the eleventh run] The lexicon's members carry their lists (`setId`): a closer term is code-final (wrong) only as a
 * set sibling, a minimal pair or another code — the counters naming the class, another list's member or the key's unit are pending.
 */
// SECTIONS (grep "^// §"):
//   §1 the key's own inflection · §2 the key's own unit, class or sub-unit · §3 cue words in another number · §3b twin keys ·
//   §4 lists · §6 the pieces (§5 front swaps: tests/test-concept-grade-p9h5-fronts.ts, split along the size cap in P9h5 part B)
import type { LexiconTerm, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { gradeSet, overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { keyAmidCue } from "../src/lib/concepts/concept-match-frames";
import { cueWordsOf, keyWordsOf, ownFormOf, ownInflection, ownTermsFor, withoutCueWords, wordForm } from "../src/lib/concepts/concept-match-natural";
import { prepare } from "../src/lib/concepts/concept-term-forms";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const term = (id: string, label: string, forms: string[] = [], ownerKind: LexiconTerm["ownerKind"] = "concept"): LexiconTerm =>
  ({ id, ownerKind, ownerId: id, label, forms, slotType: "term" });
const key = (label: string, o: { accept?: string[]; ownerId?: string } = {}): TermKey => ({ label, ownerId: o.ownerId ?? `fact:${label}`, slotType: "term",
  pending: [], accept: [{ form: label, origin: "key" }, ...(o.accept ?? []).map((form) => ({ form, origin: "page" as const }))] });
/** Code's grade, then the near-miss route, as `concept-attempt-grade.ts › gradeAnswer` runs them. */
const via = (answer: string, k: TermKey, cue: string | null, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue }), cue);
const v = (answer: string, k: TermKey, cue: string | null, ctx: MatchContext = {}) => { const g = via(answer, k, cue, ctx); return g.verdict === "wrong" ? `wrong:${g.refusal}` : g.verdict; };
const grades = (answers: string[], k: TermKey, cue: string | null, ctx: MatchContext = {}) => answers.map((a) => v(a, k, cue, ctx));
const all = (answers: string[], want: string, k: TermKey, cue: string | null, ctx: MatchContext = {}) => grades(answers, k, cue, ctx).every((g) => g.startsWith(want));

/** [P9h5b, X1; call 5] The lists of run 10's members, as the module lexicon now stores them (`LexiconTerm.setId`): a sibling member is a
 *  code-final closer term of its key; any other closer term goes to the micro-grader. */
const SET_OF: Record<string, string> = { "m-kat": "auspr", "m-dich": "auspr", "m-disk": "auspr", "m-kont": "auspr", "m-man": "beob", "m-lat": "beob", "m-uv": "uvav", "m-av": "uvav" };
/** Run 10's lexicon (S:statistik-i), the variable types: the Reader's sub-units, the list members, the class „Variable“, UV/AV. */
const LEX: LexiconTerm[] = [
  term("c-var", "Variable"), term("c-kat", "Kategoriale Variable"), term("c-dich", "Dichotome Variable"), term("c-disk", "Diskrete Variable"),
  term("c-kont", "Kontinuierliche Variable"), term("c-man", "Manifeste Variable"), term("c-lat", "Latente Variable"), term("c-uv", "Unabhängige Variable"),
  term("c-av", "Abhängige Variable"), term("c-uvav", "Unabhängige und abhängige Variable"), term("c-ii", "Inter- vs. intra-individuelle Variation"),
  term("m-kat", "kategorial", [], "set_member"), term("m-dich", "dichotom", ["binär"], "set_member"), term("m-disk", "diskret", [], "set_member"),
  term("m-kont", "kontinuierlich", ["stetig"], "set_member"), term("m-man", "manifest", [], "set_member"), term("m-lat", "latent", [], "set_member"),
  term("m-uv", "unabhängig", [], "set_member"), term("m-av", "abhängig", [], "set_member"), term("f-inter", "inter-individuell", [], "fact"),
  term("f-hyp", "Hypothese", [], "fact"),
].map((t) => ({ ...t, ...(SET_OF[t.id] ? { setId: SET_OF[t.id] } : {}) }));
const L = { lexicon: LEX };
const own = (label: string, accept: string[] = []) => key(label, { accept, ownerId: LEX.find((t) => t.label === label)?.id ?? `fact:${label}` });
const DICH = own("dichotom", ["binär"]), DICH_CUE = "Wie heißt eine Variable, die nur zwei mögliche Merkmalsausprägungen besitzt?";
const DISK = own("diskret"), DISK_CUE = "Wie bezeichnet man eine Variable mit einer endlichen Anzahl möglicher Merkmalswerte?";
const MAN = own("manifest"), MAN_CUE = "Wie wird eine Variable hinsichtlich ihrer Beobachtbarkeit klassifiziert, wenn sie unmittelbar messbar ist, wie etwa das Einkommen?";
const LAT = own("latent"), LAT_CUE = "Wie wird eine Variable hinsichtlich ihrer Beobachtbarkeit klassifiziert, wenn sie nicht unmittelbar messbar ist, sondern erschlossen werden muss, wie Intelligenz?";
const AV = key("Abhängige Variable", { accept: ["AV"], ownerId: "f-av" }), AV_CUE = "Welche Variable erfasst die Auswirkung einer gezielten experimentellen Veränderung?";
const INTRA = key("intraindividuell", { ownerId: "f-intra" }), INTRA_CUE = "Wie nennt man Unterschiede eines Merkmals bei derselben Person über unterschiedliche Zeitpunkte oder Lagen hinweg?";

// §1 the key's own inflection
console.log("P9h5 §1 — the key's own inflected or plural form wins before any closer term (SYS10-2)");
check("run 10's L6: „dichotome Variable“, „eine dichotome Variable“, „binäre Variable“, „dichotome Variablen“ correct (P9h4: a closer term, the cue's „Variable“)",
  all(["dichotome Variable", "eine dichotome Variable", "binäre Variable", "dichotome Variablen", "dichotome", "dichotom"], "correct", DICH, DICH_CUE, L),
  grades(["dichotome Variable", "eine dichotome Variable", "binäre Variable", "dichotome Variablen"], DICH, DICH_CUE, L));
const DICH_COUNTERS = ["kategorial", "diskret", "kontinuierlich", "manifest", "kategoriale Variable", "diskrete Variable", "polytome Variable", "Variable", "Variablen"];
check("…its counters never correct: the other members and their noun phrases wrong (set siblings, code-final); [P9h5b, call 5] another list's member, „polytome Variable“ and the class alone the micro-grader's",
  eq(grades(DICH_COUNTERS, DICH, DICH_CUE, L), ["wrong:closer_term", "wrong:closer_term", "wrong:closer_term", "pending", "wrong:closer_term", "wrong:closer_term", "pending", "pending", "pending"]),
  grades(DICH_COUNTERS, DICH, DICH_CUE, L));
check("run 10's L8: „diskrete Variable“, „diskrete Variablen“, „diskreten Variablen“ correct; „kontinuierliche Variable(n)“, „dichotome Variable“ wrong; [P9h5b, call 5] „stetige Variable“ (nearer the class), „latent“, „Variable“ pending",
  all(["diskrete Variable", "diskrete Variablen", "diskreten Variablen", "eine diskrete Variable"], "correct", DISK, DISK_CUE, L)
  && eq(grades(["kontinuierliche Variable", "kontinuierliche Variablen", "stetige Variable", "dichotome Variable", "latent", "Variable"], DISK, DISK_CUE, L),
    ["wrong:closer_term", "wrong:closer_term", "pending", "wrong:closer_term", "pending", "pending"]),
  grades(["diskrete Variablen", "kontinuierliche Variablen", "stetige Variable", "latent"], DISK, DISK_CUE, L));
check("run 10's L27/L28: „manifeste Variable(n)“, „latente Variable(n)“ correct for their own key; „latente Variable“ for „manifest“ a closer term, and back ([P9h5b, call 5] another list's member pending)",
  all(["manifeste Variable", "manifeste Variablen", "manifesten Variablen"], "correct", MAN, MAN_CUE, L) && all(["latente Variable", "latente Variablen"], "correct", LAT, LAT_CUE, L)
  && eq(grades(["latente Variable", "latente Variablen", "latent", "diskrete Variable"], MAN, MAN_CUE, L), ["wrong:closer_term", "wrong:closer_term", "wrong:closer_term", "pending"])
  && eq(grades(["manifeste Variable", "manifeste Variablen", "manifest", "kontinuierlich"], LAT, LAT_CUE, L), ["wrong:closer_term", "wrong:closer_term", "wrong:closer_term", "pending"]),
  [grades(["latente Variable", "latente Variablen", "latent", "diskrete Variable"], MAN, MAN_CUE, L), grades(["manifeste Variable"], LAT, LAT_CUE, L)]);
check("run 10's L21: „abhängige Variablen“, „die abhängigen Variablen“ correct (P9h4: a closer term, the member „abhängig“); „abhängig“ to the micro-grader",
  eq(grades(["abhängige Variablen", "die abhängigen Variablen", "Abhängige Variable (AV)", "abhängig"], AV, AV_CUE, L), ["correct", "correct", "correct", "pending"]),
  grades(["abhängige Variablen", "die abhängigen Variablen", "Abhängige Variable (AV)", "abhängig"], AV, AV_CUE, L));
check("…its counters never correct: „unabhängige Variable(n)“, „unabhängig“ minimal pairs; „UV“, „Störvariable(n)“ no match; [P9h5b, call 5] „Variable(n)“, „abhängige Störvariable“ the micro-grader's",
  eq(grades(["unabhängige Variable", "unabhängige Variablen", "unabhängig"], AV, AV_CUE, L), ["wrong:minimal_pair", "wrong:minimal_pair", "wrong:minimal_pair"])
  && eq(grades(["UV", "Störvariable", "Störvariablen", "Variable", "Variablen", "abhängige Störvariable"], AV, AV_CUE, L), ["wrong:no_match", "wrong:no_match", "wrong:no_match", "pending", "pending", "pending"]),
  grades(["UV", "Störvariable", "Variable", "abhängige Störvariable"], AV, AV_CUE, L));
check("an inflection beyond the number endings is the micro-grader's (P9h4's „Alphas“ for „Alpha“): „diskretes“, „latentes Konstrukt“ pending, never code's correct",
  v("diskretes", DISK, DISK_CUE, L) === "pending" && v("latentes Konstrukt", LAT, LAT_CUE, L) === "pending" && v("Alphas", key("Alpha"), "Wie heißt das Signifikanzniveau?") === "pending");
check("a typo-close key still never shields another term (P7 review SPEC-01): „Kovariate“ for „Kovarianz“ a closer term with it ([P9h5b, call 5] not code-final: the micro-grader's), correct with two edits without it",
  gradeTerm("Kovariate", key("Kovarianz"), { lexicon: [term("kvt", "Kovariate")] }).refusal === "closer_term" && v("Kovariate", key("Kovarianz"), null, { lexicon: [term("kvt", "Kovariate")] }) === "pending"
  && eq(gradeTerm("Kovariate", key("Kovarianz")).edits, 2));

// §2 the key's own unit, class or sub-unit
console.log("P9h5 §2 — no closer term from the key's own unit, class or sub-unit (SYS10-2)");
check("run 10's L19: „intraindividuelle Variation“, „intra-individuelle Variation(en)“ to the micro-grader (P9h4: a closer term, its own unit), never wrong",
  all(["intraindividuelle Variation", "intra-individuelle Variation", "intraindividuelle Variationen", "intra-individuelle Variationen"], "pending", INTRA, INTRA_CUE, L)
  && all(["intraindividuell", "intra-individuell", "intraindividuelle Unterschiede"], "correct", INTRA, INTRA_CUE, L),
  grades(["intraindividuelle Variation", "intra-individuelle Variation"], INTRA, INTRA_CUE, L));
check("…its counters never correct: the other half, its noun phrase, „individuelle Variation“ wrong; a hedge naming both halves keeps its unit as closer term ([P9h5b, call 5] the micro-grader's)",
  all(["interindividuell", "inter-individuell", "interindividuelle Variation", "interindividuelle Unterschiede", "individuelle Variation"], "wrong", INTRA, INTRA_CUE, L)
  && gradeTerm("inter- und intraindividuelle Variation", INTRA, { ...L, cue: INTRA_CUE }).refusal === "closer_term" && v("inter- und intraindividuelle Variation", INTRA, INTRA_CUE, L) === "pending",
  grades(["interindividuelle Variation", "inter- und intraindividuelle Variation", "individuelle Variation"], INTRA, INTRA_CUE, L));
const forms = (...xs: string[]) => xs.map(prepare), others = LEX.map((t) => [t.label, ...t.forms].map(prepare));
const ownOf = (answer: string, k: string[], cue: string | null) => ownTermsFor(prepare(answer), forms(...k), others, cue ? prepare(cue) : null);
const intraOwn = ownOf("intraindividuelle Variation", ["intraindividuell"], INTRA_CUE), avOwn = ownOf("abhängig", ["Abhängige Variable", "AV"], AV_CUE);
check("ownTermsFor: the unit holding the key with the answer's word after it, the class, the member and the key's list unit are the key's own; another member never",
  !!intraOwn?.(forms("Inter- vs. intra-individuelle Variation")) && !intraOwn(forms("inter-individuell")) && !!avOwn?.(forms("abhängig"))
  && !!avOwn(forms("Variable")) && !avOwn(forms("unabhängig")) && !!avOwn(forms("Unabhängige und abhängige Variable"))
  && ownOf("unabhängige und abhängige Variable", ["Abhängige Variable"], AV_CUE) === null);
check("[RULES-3] …a rival sharing a key word stays one („Intraindividuelle Stabilität“, „Unabhängige Variable“)",
  !!intraOwn && !intraOwn(forms("Intraindividuelle Stabilität")) && !!avOwn && !avOwn(forms("Unabhängige Variable")) && !avOwn(forms("Störvariable")));
check("…none when the answer holds no key form or adds a word no term places after it; a word before the key („interne Validität“) stays a rival",
  ownOf("interindividuelle Variation", ["intraindividuell"], INTRA_CUE) === null && ownOf("abhängige Störvariable", ["Abhängige Variable"], AV_CUE) === null
  && ownTermsFor(prepare("interne Validität"), forms("Validität"), [forms("interne Validität")], null) === null
  && !ownOf("inter- und intraindividuelle Variation", ["intraindividuell"], INTRA_CUE));
check("…labels and numbers are words: „Stichprobe B“ never holds „Stichprobe A“, „Stichprobe 2“ is no sub-unit of „Stichprobe“",
  ownTermsFor(prepare("Stichprobe B"), forms("Stichprobe A"), [forms("Stichprobe B")], prepare("Welche Stichprobe erhielt A?")) === null
  && ownTermsFor(prepare("Stichprobe 2"), forms("Stichprobe"), [forms("Stichprobe 2")], null) === null);
check("the key is as near as its words the cue does not echo: „abhängig“ for „Abhängige Variable“ is no nearer the member „unabhängig“ (P9h4: a closer term)",
  eq(withoutCueWords(prepare("Abhängige Variable"), cueWordsOf(prepare(AV_CUE)))?.tokens, ["abhaengige"]) && withoutCueWords(prepare("Abhängige Variable"), []) === null
  && withoutCueWords(prepare("Variable"), cueWordsOf(prepare(AV_CUE))) === null && via("abhängig", AV, AV_CUE, L).closer === null);
check("the class alone stays a closer term without the cue's word (it names no key word; [P9h5b, call 5] the micro-grader's), the unit's other member wrong",
  gradeTerm("Variable", AV, { ...L, cue: "Was erfasst die Auswirkung einer gezielten Veränderung?" }).closer?.label === "Variable"
  && v("Variable", AV, "Was erfasst die Auswirkung einer gezielten Veränderung?", L) === "pending" && v("Störvariable", AV, "Was erfasst die Auswirkung einer gezielten Veränderung?", L).startsWith("wrong"));

// §3 cue words in another number
console.log("P9h5 §3 — a cue word in another number or case is his cue's (SYS10-2)");
const KAT = own("kategorial"), KAT_CUE = "Wie nennt man Variablen mit mehreren Ausprägungen, die unterschiedlichen Klassen entsprechen, wie etwa beim Schulabschluss?";
check("run 10's R5: „kategoriale Variable“ under „Wie nennt man Variablen …?“ correct (P9h4: a hedge with „Variable“), „Kategoriale Variable“ and „kategoriale Variablen“ too; the siblings wrong, [P9h5b, call 5] the class pending",
  all(["kategoriale Variable", "Kategoriale Variable", "kategoriale Variablen"], "correct", KAT, KAT_CUE, L)
  && eq(grades(["dichotome Variable", "diskrete Variable", "kontinuierliche Variablen", "Variable", "Variablen", "nominal"], KAT, KAT_CUE, L),
    ["wrong:closer_term", "wrong:closer_term", "wrong:closer_term", "pending", "pending", "wrong:no_match"]),
  grades(["kategoriale Variable", "dichotome Variable", "Variable"], KAT, KAT_CUE, L));
check("keyAmidCue reads an inflected key word and a cue word in another number („diskrete Variablen“ under „… eine Variable …“); never without the key",
  keyAmidCue(prepare("diskrete Variablen"), forms("diskret"), prepare(DISK_CUE)) && keyAmidCue(prepare("Variablen diskreten"), forms("diskret"), prepare(DISK_CUE))
  && !keyAmidCue(prepare("kontinuierliche Variablen"), forms("diskret"), prepare(DISK_CUE)) && !keyAmidCue(prepare("diskrete Merkmale"), forms("diskret"), prepare(DISK_CUE)));
check("a cue's labels are never echoes (the „A“ of „… erhielt A?“ is what „Stichprobe A“ asks); words of ≥ 3 letters are",
  eq(cueWordsOf(prepare("Welche Stichprobe erhielt A im Test?")), ["stichprobe", "erhielt", "test"]) && cueWordsOf(null).length === 0);
check("the P9h4 review's pin holds: the cue's class word alone („Variablen“ for „UV“) stays a closer term ([P9h5b, call 5] the micro-grader's), „Variable-UV“ no match",
  gradeTerm("Variablen", key("UV", { accept: ["unabhängige Variable"] }), { cue: "Welche Variable wird im Experiment variiert?", lexicon: [term("t-vars", "Variablen")] }).refusal === "closer_term"
  && eq(grades(["Variablen", "Variable-UV"], key("UV", { accept: ["unabhängige Variable"] }), "Welche Variable wird im Experiment variiert?", { lexicon: [term("t-vars", "Variablen")] }),
    ["pending", "wrong:no_match"]));

// §3b keys holding their twin (FID-2)
console.log("P9h5 review §3b — a key holding its twin (FID-2, GEN-02)");
const DICH_T = own("dichotom", ["binär", "Dichotome Variable"]), MAN_T = own("manifest", ["Manifeste Variable"]), DISK_T = own("diskret", ["Diskrete Variable"]);
check("drafted L6/L8/L27 (P9h5a: pending): „binäre Variable“, „Variable dichotom/diskret/manifest“ correct; other twins wrong ([P9h5b, call 5] the class pending)",
  all(["binäre Variable", "binäre Variablen", "Variable dichotom", "dichotome Variablen"], "correct", DICH_T, DICH_CUE, L) && all(["Variable manifest"], "correct", MAN_T, MAN_CUE, L)
  && all(["Variable diskret"], "correct", DISK_T, DISK_CUE, L) && all(["diskrete Variable"], "wrong", DICH_T, DICH_CUE, L) && all(["polytome Variable", "Variablen"], "pending", DICH_T, DICH_CUE, L)
  && all(["latente Variable", "Variable latent"], "wrong", MAN_T, MAN_CUE, L) && all(["Variable kontinuierlich"], "wrong", DISK_T, DISK_CUE, L));
const KONT_T = key("kontinuierlich", { accept: ["stetig", "Kontinuierliche Variable"] }), ORD_T = key("ordinal", { accept: ["rangskaliert", "Ordinale Skala"] });
const SK = { lexicon: [term("t-var", "Variable", ["Variablen"]), term("t-skala", "Skala"), term("t-nom", "Nominalskala")] };
const KC = "Wie nennt man eine Variable, deren Werte gemessen werden?", OC = "Wie heißt eine Skala, die nur eine Rangfolge ausdrückt?";
check("an alias plus the head („stetige Variable“, „Skala ordinal“) correct; „diskrete Variable“, „Nominalskala“ never ([P9h5b, call 5] closer terms of no list here: the micro-grader's)",
  all(["stetige Variable", "stetige Variablen", "Variable kontinuierlich"], "correct", KONT_T, KC, SK) && all(["rangskalierte Skala", "Skala ordinal"], "correct", ORD_T, OC, SK)
  && v("diskrete Variable", KONT_T, KC, SK) === "pending" && v("Nominalskala", ORD_T, OC, SK) === "pending"
  && gradeTerm("Nominalskala", ORD_T, { ...SK, cue: OC }).refusal === "closer_term");
const tm = (label: string, pos: number, ...forms: string[]) => ({ label, accept: forms.map((form) => ({ form, origin: "page" as const })), position: pos, factId: label });
const twinSet = (lines: string[]) => gradeSet(lines, { ordered: false, members: [tm("kontinuierlich", 1, "stetig", "Kontinuierliche Variable"), tm("diskret", 2, "abzählbar", "Diskrete Variable")] },
  { cue: "Nenne die zwei Arten metrischer Variablen." }, { strict: true }).verdict;
check("…as list lines: „stetige Variable | diskrete Variable“ and its plural 2 of 2",
  twinSet(["stetige Variable", "diskrete Variable"]) === "correct" && twinSet(["stetige Variablen", "abzählbare Variablen"]) === "correct");
const printed = (...xs: string[]) => xs.map((x) => ({ printed: x, p: prepare(x) }));
check("keyWordsOf: a twin's head is no key word, unless another form holds it",
  eq(keyWordsOf("dichotom", printed("dichotom", "binär", "Dichotome Variable")), ["dichotom", "binaer", "dichotome"])
  && keyWordsOf("dichotom", printed("Dichotome Variable", "Variable dichotom")).includes("variable"));

// §4 lists
console.log("P9h5 §4 — a list recalled in the members' natural noun phrases (SYS10-1's R11/R16 on the grading side)");
const UVAV = { ordered: false, members: [{ label: "unabhängig", accept: [{ form: "unabhängig", origin: "key" as const }], position: 1, factId: "m-uv" },
  { label: "abhängig", accept: [{ form: "abhängig", origin: "key" as const }], position: 2, factId: "m-av" }] };
const SET_CUE = "Variablen nach ihrer Funktion im Experiment – nenne die zwei Arten.", setV = (lines: string[]) => gradeSet(lines, UVAV, { lexicon: LEX, cue: SET_CUE }, { strict: true });
check("run 10's R11: „Unabhängige Variable | Abhängige Variable“ 2 of 2 under its cue (P9h4: 0 of 2, „not the list“), in either order and number",
  ["Unabhängige Variable|Abhängige Variable", "abhängige Variable|unabhängige Variable", "unabhängige Variablen|abhängige Variablen"].every((s) => setV(s.split("|")).verdict === "correct"));
check("…„Störvariable | AV“, „UV | Störvariable“ wrong; one member twice partial, its override closed",
  setV(["Störvariable", "AV"]).verdict === "wrong" && setV(["UV", "Störvariable"]).verdict === "wrong" && setV(["abhängige Variable", "abhängige Variable"]).verdict === "partial"
  && !overrideAllowed(setV(["abhängige Variable", "abhängige Variable"]), "set_recall", false).allowed);
const OBS = { ordered: false, members: [{ label: "manifest", accept: [{ form: "manifest", origin: "key" as const }], position: 1, factId: "m-man" },
  { label: "latent", accept: [{ form: "latent", origin: "key" as const }], position: 2, factId: "m-lat" }] };
const obsV = (lines: string[]) => gradeSet(lines, OBS, { lexicon: LEX, cue: "Variablen nach ihrer Beobachtbarkeit – nenne die zwei Arten." }, { strict: true });
check("the observability list: „manifeste Variable | latente Variable“ 2 of 2 (P9h4: 0 of 2); „manifestes | latentes“ no hit, the override open (each line pending no_match, as the near-miss route sends it)",
  obsV(["manifeste Variable", "latente Variable"]).verdict === "correct" && obsV(["manifestes", "latentes"]).verdict === "wrong"
  && obsV(["manifestes", "latentes"]).lines.every((l) => l.match.verdict === "pending" && l.match.refusal === "no_match") && overrideAllowed(obsV(["manifestes", "latentes"]), "set_recall", false).allowed,
  obsV(["manifestes", "latentes"]).lines.map((l) => [l.member, l.match.verdict, l.match.refusal]));
check("…a long member's inflection within the typo tolerance stays a hit, as before („unabhängiges | abhängiges“)", setV(["unabhängiges", "abhängiges"]).verdict === "correct");
const PROC = { ordered: true, members: ["Wundern, Raten, Fragen", "Theorie", "Forschungshypothese"].map((label, i) => tm(label, i + 1, label)) };
const procV = (a: string | string[]) => gradeSet(a, PROC, { cue: "Nenne die ersten drei Schritte des Forschungsprozesses." }, { strict: true }).verdict;
check("[RULES-4] a comma label graded whole (run 10's box „Wundern, Raten, Fragen“): own line, comma line, numbered; a piece no hit",
  procV(["Wundern, Raten, Fragen", "Theorie", "Forschungshypothese"]) === "correct" && procV("Wundern, Raten, Fragen, Theorie, Forschungshypothese") === "correct"
  && procV("1. Wundern, Raten, Fragen\n2. Theorie\n3. Forschungshypothese") === "correct" && procV(["Raten", "Theorie", "Forschungshypothese"]) !== "correct");

// §6 the pieces
console.log("P9h5 §6 — the pieces: wordForm, ownInflection, a hyphen compound in the near-miss route");
check("wordForm: the same, the other number („dichotome“, „variablen“), an inflection („latentes“, „abhängiger“/„abhängige“), else none",
  wordForm("variable", "variable") === "same" && wordForm("dichotome", "dichotom") === "number" && wordForm("variablen", "variable") === "number"
  && wordForm("latentes", "latent") === "inflected" && wordForm("abhaengiger", "abhaengige") === "inflected" && wordForm("quantitativ", "qualitativ") === null
  && wordForm("test", "tests") === null && wordForm("intraindividuell", "interindividuell") === null);
check("ownInflection: word for word, or each hyphen compound written together; the numbers equal; never the form itself",
  eq(ownInflection(prepare("abhängige Variablen"), prepare("Abhängige Variable")), { edits: 1, number: true })
  && eq(ownInflection(prepare("interindividuelle"), prepare("inter-individuell")), { edits: 1, number: true })
  && eq(ownInflection(prepare("diskretes"), prepare("diskret")), { edits: 1, number: false }) && ownInflection(prepare("diskret"), prepare("diskret")) === null
  && ownInflection(prepare("Faktoren 2"), prepare("Faktor 1")) === null && eq(ownInflection(prepare("Faktoren 1"), prepare("Faktor 1")), { edits: 1, number: true }));
const side = (x: string, headless = false) => ({ printed: x, p: prepare(x), headless });
check("ownFormOf: an inflection that is another term's own spelling is none (its closer term decides); a pending form's never correct; headless meets whole",
  ownFormOf([side("latentes")], [side("latent")], [], [{ forms: [prepare("latentes")] }]) === null && ownFormOf([side("latente")], [], [side("latent")], [])?.number === false
  && ownFormOf([side("latente")], [side("latent")], [], [])?.number === true && ownFormOf([side("latente", true)], [side("latent", true)], [], []) === null);
check("a hyphen compound shares as one word on the near-miss route („inter-individuelle Unterschiede“ for „inter-individuell“ pending), its other half never",
  v("interindividuelle Unterschiede", own("inter-individuell"), "Wie bezeichnet man eine Variation von Merkmalen, die zwischen verschiedenen Personen auftritt?", L) === "pending"
  && v("intra-individuelle Unterschiede", own("inter-individuell"), "Wie bezeichnet man eine Variation von Merkmalen, die zwischen verschiedenen Personen auftritt?", L).startsWith("wrong"));

if (failures) {
  console.error(`\nconceptmatch (P9h5): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptmatch (P9h5): all checks passed (own inflections, own units, cue words in another number, lists, front swaps, the pieces)");
