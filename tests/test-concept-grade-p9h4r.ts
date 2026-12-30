// @suite conceptmatch
/**
 * Konzept-Lernen team engine — the P9h4 review's grading fixes (GEN-1, COR-4, COR-3, FID-3, RT-3), pure; a file of conceptmatch.
 * ORCHESTRATOR-NOTES „Errata from P9h4 (2026-10-04)“ › „Review fix round“. Each fix must hold on any lecture: Statistik I prints its
 * arrows as a lone „à“, a key may carry a two-letter abbreviation, a list member's lexicon term names its SUBJECT.
 *   §1 GEN-1: `concept-term-forms.ts › textTokens` reads a lone „à“ as an arrow; only an ASCII „a“ opens a text as a label.
 *   §2 COR-4: `› labelSwap` swaps only on the key form's own one-letter (Roman, number) label — the answer's two letters holding it
 *      („AB“ for „A“) —, and an l for an I is a look-alike (`› lookalikeLabel`): `no_match`, its override open.
 *   §3 COR-3: `concept-match-world.ts › keyWorld` lends forms only from a term labelled by the key's own side.
 *   §4 FID-3: `› nearMiss` keeps another member's trailing label wrong (`concept-match-frames.ts › otherTrailingLabel`).
 *   §5 RT-3: `› keyOnly`'s one-letter guard and `› closerTerm`'s `keyAmidCue` each decide an answer of their own.
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 the arrow glyph · §2 labels · §3 lent forms · §4 near misses · §5 the deciding guards
import type { LexiconTerm, TermKey, TermMatch } from "../src/lib/concepts/concept-item-types";
import { overrideAllowed } from "../src/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss, type MatchContext } from "../src/lib/concepts/concept-match";
import { keyAmidCue, otherTrailingLabel } from "../src/lib/concepts/concept-match-frames";
import { isMinimalPair, labelSwap, lookalikeLabel, prepare } from "../src/lib/concepts/concept-term-forms";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const term = (id: string, label: string, forms: string[] = [], ownerId = id, ownerKind: LexiconTerm["ownerKind"] = "fact"): LexiconTerm =>
  ({ id, ownerKind, ownerId, label, forms, slotType: "term" });
const key = (label: string, o: { accept?: string[]; ownerId?: string } = {}): TermKey => ({ label, ownerId: o.ownerId ?? `fact:${label}`, slotType: "term", pending: [],
  accept: [{ form: label, origin: "key" }, ...(o.accept ?? []).map((form) => ({ form, origin: "page" as const }))] });
const via = (answer: string, k: TermKey, cue: string | null, ctx: MatchContext = {}): TermMatch => nearMiss(answer, k, gradeTerm(answer, k, { ...ctx, cue }), cue);
const v = (answer: string, k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => { const g = via(answer, k, cue, ctx); return g.verdict === "wrong" ? `wrong:${g.refusal}` : g.verdict; };
const grades = (answers: string[], k: TermKey, cue: string | null = null, ctx: MatchContext = {}) => answers.map((a) => v(a, k, cue, ctx));

// §1 the arrow glyph
console.log("P9h4 review §1 — a lone „à“ is an arrow (GEN-1)");
const UV_P28 = key("à Unabhängige Variable (UV)"), UV_CUE = "Wie heißt die Variable, die systematisch variiert wird?";
check("Statistik I p28's „à Unabhängige Variable (UV)“: its glyph-free answer correct (P9h4: a minimal pair, final), „UV“ too; „Abhängige Variable (AV)“ wrong",
  eq(grades(["Unabhängige Variable (UV)", "unabhängige Variable (UV)", "UV", "Abhängige Variable (AV)"], UV_P28, UV_CUE), ["correct", "correct", "correct", "wrong:minimal_pair"]),
  grades(["Unabhängige Variable (UV)", "unabhängige Variable (UV)", "UV", "Abhängige Variable (AV)"], UV_P28, UV_CUE));
check("…and the other way round, and no minimal pair for the authoring screen (p26's „à Echte Zahlen“, „à Keine echten Zahlen“)",
  v("à Unabhängige Variable (UV)", key("Unabhängige Variable (UV)"), UV_CUE) === "correct" && !isMinimalPair("à Echte Zahlen", "Echte Zahlen")
  && !isMinimalPair("à Keine echten Zahlen", "keine echten Zahlen") && !isMinimalPair("à Abhängige Variable (AV)", "Abhängige Variable (AV)"));
check("the glyph is dropped wherever it stands alone (p17's „… auf 30 Prozent à damit …“); inside a word it stays; an ASCII „A“ still opens a label, a folded „á“ never",
  eq(prepare("à Echte Zahlen").tokens, ["echte", "zahlen"]) && eq(prepare("aufgerundet auf 30 Prozent à damit").tokens, ["aufgerundet", "auf", "30", "%", "damit"])
  && eq(prepare("vis-à-vis").tokens, ["vis-a-vis"]) && eq(prepare("A und B").content, ["a", "b"]) && eq(prepare("á Echte Zahlen").tokens, ["echte", "zahlen"]),
  [prepare("aufgerundet auf 30 Prozent à damit").tokens, prepare("vis-à-vis").tokens, prepare("á Echte Zahlen").tokens]);

// §2 labels
console.log("P9h4 review §2 — a swap needs the key form's own label; an l for an I is a look-alike (COR-4)");
check("two letters of the key form are no label of their own: „Kennwert s“ for „Kennwert SD“, „d negativ“ for „KI negativ“ (run 9's L20: „D negativ“ for the lent „Rh negativ“) — no swap, no minimal pair",
  labelSwap(prepare("Kennwert s"), prepare("Kennwert SD")) === null && labelSwap(prepare("d negativ"), prepare("KI negativ")) === null && !isMinimalPair("d negativ", "KI negativ"));
check("…the answer's two letters holding the key's one-letter label swap („Gruppe AB“ for „Gruppe A“, „Korrelation rs“ for „Korrelation r“); one letter, a Roman or a number as before",
  labelSwap(prepare("Gruppe AB"), prepare("Gruppe A")) === "swap" && labelSwap(prepare("Korrelation rs"), prepare("Korrelation r")) === "swap"
  && labelSwap(prepare("Gruppe C"), prepare("Gruppe A")) === "swap" && labelSwap(prepare("Typ IV"), prepare("Typ II")) === "swap" && labelSwap(prepare("Gruppe A"), prepare("Gruppe AB")) === null);
check("an l (or a 1 among letters) for an I: „Typ ll“, „Typ 11“ for „Typ II“, „Typ-l-Fehler“, „Achse l“, „l“ wrong no_match (P9h4: a minimal pair); „Typ 2“, „Achse 1“ correct",
  eq(grades(["Typ ll", "Typ 11", "Typ 2", "Typ 1"], key("Typ II")), ["wrong:no_match", "wrong:no_match", "correct", "wrong:minimal_pair"])
  && eq(grades(["Typ-l-Fehler", "Typ 1 Fehler", "Typ-II-Fehler"], key("Typ-I-Fehler", { accept: ["Typ I"] }), "Wie heißt der Fehler erster Art?"), ["wrong:no_match", "correct", "wrong:minimal_pair"])
  && eq(grades(["Achse l", "l", "Achse 1"], key("Achse I"), "Auf welcher Achse liegt die Ursache?"), ["wrong:no_match", "wrong:no_match", "correct"]),
  [grades(["Typ ll", "Typ 11", "Typ 2", "Typ 1"], key("Typ II")), grades(["Achse l", "l", "Achse 1"], key("Achse I"), "Auf welcher Achse liegt die Ursache?")]);
check("…the override stays open for the look-alike, lookalikeLabel reads l/I, ll/II, 11/II, O/0 — never 1/I, a real other label",
  overrideAllowed(via("Typ ll", key("Typ II"), null), "reverse_cue", false).allowed && !overrideAllowed(via("Typ IV", key("Typ II"), null), "reverse_cue", false).allowed
  && lookalikeLabel("l", "i") && lookalikeLabel("ll", "ii") && lookalikeLabel("11", "ii") && lookalikeLabel("o", "0") && !lookalikeLabel("1", "i") && !lookalikeLabel("v", "i"));

// §3 lent forms
console.log("P9h4 review §3 — a key borrows forms only from a term of its own side (COR-3)");
/** Statistik I p27: „manifest: direkt messbar oder beobachtbar“, a list member keyed by its VALUE; its lexicon term names the member. */
const MAN = key("direkt messbar oder beobachtbar", { ownerId: "f-man" }), MAN_CUE = "Manifeste Variablen – wie lassen sie sich erfassen?";
const MEMBERS = { lexicon: [term("t-man", "manifest", ["beobachtbare Variable"], "f-man", "set_member"), term("t-lat", "latent", [], "f-lat", "set_member")] };
check("the member's own label is the cue's subject, never code's correct for its VALUE key: „manifest“ wrong, „beobachtbare Variable“ for the micro-grader (P9h4: both correct)",
  eq(grades(["manifest", "beobachtbare Variable"], MAN, MAN_CUE, MEMBERS), ["wrong:no_match", "pending"]), grades(["manifest", "beobachtbare Variable"], MAN, MAN_CUE, MEMBERS));
const NAMED = key("manifest", { ownerId: "f-man" });
check("…a term labelled as the key still lends its forms (run 9's L20 „negativ“ lends „Rh-“): „beobachtbare Variable“ for the name key „manifest“ correct",
  v("beobachtbare Variable", NAMED, "Wie heißt eine direkt messbare Variable?", MEMBERS) === "correct");

// §4 near misses
console.log("P9h4 review §4 — another member's label behind a shortened head stays wrong (FID-3)");
check("„Gruppe B“ for „Versuchsgruppe A“ wrong (P9h4: pending through the shared head; 4e79305: wrong), „Gruppe A“ pending — with or without a lexicon",
  eq(grades(["Gruppe B", "Gruppe A", "Gruppe C"], key("Versuchsgruppe A")), ["wrong:no_match", "pending", "wrong:no_match"])
  && eq(grades(["Gruppe B", "Gruppe A"], key("Versuchsgruppe A"), null, { lexicon: [term("t-b", "Versuchsgruppe B"), term("t-k", "Kontrollgruppe")] }), ["wrong:no_match", "pending"])
  && otherTrailingLabel(prepare("Gruppe B"), [prepare("Versuchsgruppe A")]) && !otherTrailingLabel(prepare("Gruppe A"), [prepare("Versuchsgruppe A")]));

// §5 the deciding guards
console.log("P9h4 review §5 — `keyOnly`'s one-letter guard and `closerTerm`'s keyAmidCue decide answers of their own (RT-3)");
const SD = key("Standardabweichung", { accept: ["SD"] });
check("a stray label beside the key's forms is no key-only answer: „Standardabweichung (SD) A“ pending, „Standardabweichung (SD)“ correct",
  eq(grades(["Standardabweichung (SD) A", "Standardabweichung (SD)"], SD, "Wie heißt die Wurzel aus der Varianz?"), ["pending", "correct"]));
const UV = key("UV", { accept: ["unabhängige Variable"] }), UV_LEX = { lexicon: [term("t-vars", "Variablen")] }, CUE = "Welche Variable wird im Experiment variiert?";
check("the cue's word glued to the key names no closer term („Variable-UV“ wrong no_match, „Variable-unabhängige Variable“ pending; without keyAmidCue both the closer term „Variablen“, [P9h5b, call 5] which alone is the micro-grader's)",
  eq(grades(["Variable-UV", "Variable-unabhängige Variable"], UV, CUE, UV_LEX), ["wrong:no_match", "pending"])
  && keyAmidCue(prepare("Variable-UV"), [prepare("UV")], prepare(CUE)) && gradeTerm("Variablen", UV, { ...UV_LEX, cue: CUE }).refusal === "closer_term"
  && v("Variablen", UV, CUE, UV_LEX) === "pending");

if (failures) {
  console.error(`\nconceptmatch (P9h4 review): ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptmatch (P9h4 review): all checks passed (the arrow glyph, labels, lent forms, near misses, the deciding guards)");
