// @suite conceptanchor
/**
 * Konzept-Lernen team engine — source binding by code (book §5.2.2), statistics fixtures only. Pins
 * the normaliser, the word lists, `trigramSimilarity` = `trigramJaccard` (50 pairs), `locateAnchor`,
 * every `checkSlots` reason, names, framing, headings, contrasts. The minimal pairs, signs and
 * page breaks, and a pdf-lib deck end to end: tests/test-concept-anchor-edges.ts; P9b's short
 * anchors, miss reasons, transcripts, heading walk and clause-scoped qualifiers:
 * tests/test-concept-anchor-lines.ts.
 */
import {
  ANCHOR_MAX_WORDS, anchorAuthorGroups, anchorWordCount, checkSlots, contrastClash, framedAnchor, isFigureAnchor, locateAnchor,
  nameLexicon, nearestHeading, type PageText, type SlotContext,
} from "../src/lib/concepts/concept-anchor";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import * as LEX from "../src/lib/concepts/concept-lexicon";
import {
  compactForm, confusablePair, contentTokens, contrastPairs, directionsOf, editDistance, findEntries, foldTransliteration, hasEntry,
  hasNegation, normalizeDe, numbersOf, phoneticFold, signalsOf, skeletonOf, stemMatch, stripLeading, tokensOf, trigramSimilarity,
  type NormalizeOptions,
} from "../src/lib/concepts/concept-normalize";
import { trigramJaccard } from "../src/lib/quiz/concept-questions";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const N = (s: string, o?: NormalizeOptions) => normalizeDe(s, o);
/** Invisible characters by code point, never literal here. */
const ch = (...codes: number[]) => String.fromCharCode(...codes);

// 1. normalizeDe, step by step
console.log("normalizeDe");
/** [step, input, normalised] — one row per `normalizeDe` step. */
const STEPS: [string, string, string][] = [
  ["NFKC: ligature, superscript, full width", "ﬁnden χ² ＡＢ", "finden chi2 ab"],
  ["soft hyphen, zero-width chars deleted", `Stich${ch(0xad)}probe Mittel${ch(0x200b)}wert${ch(0xfeff)}`, "stichprobe mittelwert"],
  ["line-end hyphen healed lower → lower only", "Stich-\nprobe, Retest-\nReliabilität", "stichprobe, retest- reliabilitaet"],
  ["dashes and the minus sign → -", "7–11 und −0,5 — Ende", "7-11 und -0.5 - ende"],
  ["arrows „ -> “, fat arrows „ => “, ⬆ → ↑", "H0→H1, A ⇒ B, x->y, Wert ⬆", "h0 -> h1, a => b, x -> y, wert ↑"],
  ["quotes and apostrophes deleted", "„Median“ ‚Modus‘ Cohen’s d", "median modus cohens d"],
  ["bullets at line start deleted, a negative number kept", "• Median\n– Modus\n▪ Spannweite\n-0,5", "median modus spannweite -0.5"],
  ["all whitespace collapsed, trimmed", ` a${ch(0xa0)}b${ch(0x2003)}c\td\n\ne `, "a b c d e"],
  ["lower case, umlauts and ß spelled out, no diacritics", "Größe Äquivalenz Übung Pérez", "groesse aequivalenz uebung perez"],
  ["Greek letters spelled out", "α-Fehler, β, μ, σ², Alpha-Fehler", "alpha-fehler, beta, mu, sigma2, alpha-fehler"],
  ["numbers: decimal comma, leading dot and comma", "r = 0,91; r = .91; r = ,91", "r = 0.91; r = 0.91; r = 0.91"],
  ["numbers: German thousands, never after a leading 0", "N = 10.000 und 1.234,5 und p = 0.050", "n = 10000 und 1234.5 und p = 0.050"],
  ["numbers: thin-space thousands joined before NFKC", `10${ch(0x202f)}000 Personen, 2${ch(0x2009)}500`, "10000 personen, 2500"],
  ["numbers: Prozent → %, spaced", "5 Prozent, 5%, Prozentrang", "5 %, 5 %, prozentrang"],
  ["numbers: „bis“ and a spaced dash make a range", "7 bis 11 und 7 – 11", "7-11 und 7-11"],
];
for (const [step, input, want] of STEPS) check(step, N(input) === want, N(input));
check("keepLines: one \\n between non-empty lines; numbers off", N("Titel\n\n  • erster   Punkt \nzweiter", { keepLines: true }) === "titel\nerster punkt\nzweiter"
  && N("0,91", { numbers: false }) === "0,91");
check("idempotent", ["Die Varianz ist groß", "r = ,91 bei N = 10.000", "H0 → H1; α = 5 Prozent", "• 7 bis 11"].every((s) => N(N(s)) === N(s)));
check("documented exception: a 3-decimal comma, normalised twice", N("1,960") === "1.960" && N(N("1,960")) === "1960");

// 2. tokens, numbers, forms, entries
console.log("tokens, numbers, forms, entries");
check("tokensOf: signed decimals, ranges, compounds whole; %, ↑ and comparison operators apart",
  eq(tokensOf(N("p < .05 bei -0,5 und 7-11, a-nicht-b. 30% Wert↑")), ["p", "<", "0.05", "bei", "-0.5", "und", "7-11", "a-nicht-b", "30", "%", "wert", "↑"]));
check("numbersOf: by value, both range ends, no sign after a letter", eq(numbersOf(N("n − 1, 7–11, -0,50, t1, 1920er")), ["1", "7", "11", "-0.5", "1920"]));
check("contentTokens drop function words, keep numbers", eq(contentTokens(N("Die Varianz ist 1,69 und die SD")), ["varianz", "1.69", "sd"]));
check("skeletonOf and compactForm", skeletonOf("split-half (r)") === "splithalfr" && compactForm("split-half r") === "splithalfr");
check("stripLeading: articles off; „a priori“, a lone article stay",
  stripLeading("eine stichprobe") === "stichprobe" && stripLeading("a priori") === "a priori" && stripLeading("der") === "der");
check("phoneticFold: c/k, w/v, doubled consonants", phoneticFold("koeffizient") === phoneticFold("coeffizient") && phoneticFold("kolmogorow") === phoneticFold("kolmogorov"));
check("transliterations fold to one spelling", foldTransliteration("chebyshev") === "tschebyschow" && foldTransliteration("median") === "median");
check("editDistance: a transposition is one edit; early exit", editDistance("varianz", "varainz") === 1 && editDistance("median", "modus") === 4
  && editDistance("median", "modus", 1) === 2);
check("stemMatch: inflection yes; new word form, contrast partner no", stemMatch("stichprobe", "stichproben") && stemMatch("verteilung", "verteilungen")
  && !stemMatch("korrelation", "korreliert") && !stemMatch("abhaengig", "unabhaengig"));
check("confusablePair: statistics seed groups", confusablePair("median", "modus") && confusablePair("t", "z") && !confusablePair("median", "mittelwert")
  && !confusablePair("median", "median"));
check("entries: a separable particle within the sentence only",
  findEntries(N("r hängt stark mit n zusammen"), LEX.CORRELATIONAL).length === 1 && !hasEntry(N("r hängt ab. Zusammen"), LEX.CORRELATIONAL));
check("entries: stems, alternatives, adjacency, dash words", hasEntry(N("keinerlei Effekt"), LEX.NEGATION) && hasEntry(N("Werte können streuen"), LEX.MODALITY)
  && hasEntry(N("vor allem"), LEX.QUALIFIER) && !hasEntry(N("vor dem allem"), ["vor allem"]) && hasEntry(N("mit n − 1"), LEX.VARIANT_CUES)
  && hasEntry(N("mit n-1"), LEX.VARIANT_CUES) && !hasEntry(N("Wahrscheinlichkeit"), LEX.MODALITY) && !hasEntry("these results", LEX.MODALITY));
check("negation: „nicht nur … sondern auch“ is none", hasNegation(N("nicht signifikant")) && !hasNegation(N("nicht nur die Varianz, sondern auch der Mittelwert")));
check("directionsOf and signalsOf", eq([...directionsOf(N("Der Standardfehler sinkt"))], ["down"]) && directionsOf(N("steigt oder sinkt")).size === 2
  && eq(signalsOf("Die Werte korrelieren nicht -> Folge"), { up: false, down: false, negation: true, causal: false, correlational: true, arrow: true }));

// 3. word lists
console.log("word lists");
{
  const lists = Object.entries(LEX).filter(([k, v]) => !["ANTONYMS", "CONFUSABLE_SEED"].includes(k) && (Array.isArray(v) || v instanceof Set))
    .map(([k, v]) => [k, [...(v as Iterable<string | readonly string[]>)].flat()] as [string, string[]]);
  const bad = lists.flatMap(([k, entries]) => entries.flatMap((e) => e.split("|").flatMap((a) => a.split(" ... ")).flatMap((c) => c.split(" ")))
    .map((w) => w.replace(/\*$/, "")).filter((w) => N(w) !== w).map((w) => `${k}:${w}`));
  check("every match-list word is a normalizeDe fixed point", lists.length >= 20 && !bad.length, bad);
  check("lists speak German and English", ([["ist is", LEX.FREE_CONNECTIVES], ["nicht not", LEX.NEGATION], ["teilweise partly", LEX.QUALIFIER],
    ["mythos myth", LEX.FRAMING_CUES]] as const).every(([w, l]) => w.split(" ").every((x) => hasEntry(x, l))));
  const clash = [...LEX.STOPWORDS].filter((w) => [LEX.NEGATION, LEX.QUALIFIER, LEX.MODALITY, LEX.DIRECTION_UP, LEX.DIRECTION_DOWN].some((l) => hasEntry(w, l)));
  check("no stop word is a negation, qualifier, hedge or direction word", !clash.length, clash);
  check("contrast pairs two stems; confusable groups ≥ 2 different terms", LEX.CONTRAST_PAIRS.every(([x, y]) => x && y && x !== y)
    && Object.values(LEX.CONFUSABLE_SEED).flat().every((g) => g.length >= 2 && new Set(g).size === g.length)
    && LEX.CONFUSABLE_SEED.statistics.some((g) => g.includes("Varianz") && g.includes("Kovarianz")));
  check("ANTONYMS swap two printed forms", LEX.ANTONYMS.every(([x, y]) => x !== y) && LEX.ANTONYMS.some(([x, y]) => x === "steigt" && y === "sinkt"));
}

// 4. trigramSimilarity = trigramJaccard (D67)
console.log("trigram similarity");
{
  const S = [
    "Die Varianz ist die mittlere Abweichung.", "Die SD ist die Wurzel der Varianz!", "Der Median teilt die Stichprobe", "Der t-Test prüft Mittelwerte?",
    "Welch-Test (Welch, 1947).", "Die Varianz ist die mittlere Abweichung vom Median", "Das Intervall hat 95 %", "KORRELATION ≠ Kausalität: r = ,45",
    "Die SD ist die Wurzel der Varianz", "Größe, Maß — ÄÖÜ ß ẞ",
  ];
  const pairs: [string, string][] = S.flatMap((a, i) => S.slice(i + 1).map((b) => [a, b] as [string, string]));
  pairs.push(...S.slice(0, 5).map((a) => [a, a] as [string, string]));
  const sims = pairs.map(([a, b]) => trigramSimilarity(a, b));
  const diff = pairs.filter(([a, b], i) => sims[i] !== trigramJaccard(a, b));
  check("50 pairs: trigramSimilarity === trigramJaccard", pairs.length === 50 && !diff.length, diff);
  check("the pairs span 0 … 1", sims.includes(0) && sims.includes(1) && sims.some((s) => s > 0 && s < 1));
}

// 5. locateAnchor
console.log("locateAnchor");
const pg = (page: number, text: string, tableText = "", sourceId = "s1"): PageText => ({ sourceId, page, text, tableText, figureHeavy: false, textless: false });
const hit = (page: number, level: string, ambiguous = false, row?: number) => ({ sourceId: "s1", page, level, ...(row === undefined ? {} : { row }), ambiguous });
{
  const V = "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert";
  const pages = [
    pg(1, `Streuungsmaße\n- ${V}\n- Die Standardabweichung ist die Wurzel aus der Varianz`),
    pg(2, "Kennwerte\n- Der Standardfehler des Mittelwerts sinkt mit wachsendem Stichprobenumfang und", "Kennwert | Formelzeichen | Wert\nMittelwert | M | 4,2\nVarianz | s² | 1,69"),
    pg(3, `der Wurzel aus n\nZusammenfassung\n- ${V}`),
    pg(4, "Median\nMedian\nDer Median ist robust gegen Ausreißer (Stichprobe: n = 12)"),
    pg(6, `Wiederholung\n- ${V}`),
  ];
  const at = (a: string, page: number) => locateAnchor(a, pages, { page });
  check("exact on the cited page among three", eq(at(V, 3), hit(3, "exact")));
  check("several, none cited: the first in search order (±1 first), ambiguous", eq(at(V, 5), hit(6, "exact", true)));
  check("a unique match wins whatever was cited", eq(at("Der Median ist robust gegen Ausreißer", 1), hit(4, "exact")));
  check("one pair of surrounding quotes is stripped", at("„Der Median ist robust gegen Ausreißer“", 4)?.level === "exact");
  check("across a page break: exact, the first page", eq(at("sinkt mit wachsendem Stichprobenumfang und der Wurzel aus n", 2), hit(2, "exact")));
  check("table_row: the skeleton inside ONE row, with its index", eq(at("Varianz s² 1,69", 2), hit(2, "table_row", false, 2)) && at("M 4,2 Varianz s²", 2) === null);
  check("skeleton: punctuation and spacing differ", at("Der Median ist robust gegen Ausreißer (Stichprobe: n=12)", 4)?.level === "skeleton");
  check("fuzzy: one edit in a word ≥ 6 chars, none shorter", at("Die Standardabweichnug ist die Wurzel aus der Varianz", 1)?.level === "fuzzy"
    && at("Die Standardabweichung ist die Wurzl aus der Varianz", 1) === null);
  check("fuzzy never forgives a digit or a contrast morpheme", at("Der Median ist robust gegen Ausreißer (Stichprobe: n = 13)", 4) === null
    && at("Die Standardabweichung ist die Wurzel aus der Kovarianz", 1) === null);
  check("1–3 words only as whole lines or a table row (P9b: one word too)", at("Zusammenfassung", 3)?.level === "exact" && at("Mittelwert M 4,2", 2)?.level === "table_row"
    && at("Wiederholung Varianz", 6) === null && locateAnchor("Stichprobe und Population", [pg(1, "- Stichprobe und Population\nText")], { page: 1 })?.level === "exact");
  const long = Array.from({ length: ANCHOR_MAX_WORDS + 1 }, (_, i) => `wort${i}`).join(" ");
  check("more than 25 words: rejected, never cut", at(long, 1) === null && anchorWordCount(long) === 26 && anchorWordCount("„a b c d“") === 4);
  check("exact needs word boundaries: „Varianz ist …“ is not inside „Kovarianz ist …“",
    locateAnchor("Varianz ist ein Maß", [pg(1, "Die Kovarianz ist ein Maß"), pg(2, "Varianz ist ein Maß")], { page: 1 })?.page === 2);
  check("the cited source narrows ±1", locateAnchor(V, [pg(1, "x y z w", "", "s2"), pg(2, V, "", "s1"), pg(2, V, "", "s2")], { page: 1, sourceId: "s2" })?.sourceId === "s2");
  check("figure anchors recognised", isFigureAnchor("[Abbildung S. 14: Kurve rechts oben]") && !isFigureAnchor("Abbildung zeigt die Dichte"));
}

// 6. checkSlots
console.log("checkSlots");
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const fact = (subject: string, relation: string, value: string, qualifier = "-", direction: Slots["direction"] = "none", system: Slots["system"] = null): Slots =>
  ({ subject, relation, value, qualifier, direction, system });
const NAMES = nameLexicon([pg(1, "Neyman & Pearson (1933)\nBox, Hunter und Hunter (1978)\nWelch, 1947")]);
const run = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => checkSlots(f, anchor, { names: NAMES, pageText: "", pageTitle: "", heading: null, ...over });
const codes = (r: ReturnType<typeof run>) => r.reasons.map((x) => `${x.code}${x.detail ? `:${x.detail}` : ""}`);
const is = (f: Slots, anchor: string, want: string[], over: Partial<SlotContext> = {}) => eq(codes(run(f, anchor, over)), want);
const ok = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => run(f, anchor, over).ok;
const has = (f: Slots, anchor: string, code: string) => codes(run(f, anchor)).includes(code);
{
  const SF = "Standardfehler", SU = "mit wachsendem Stichprobenumfang", MR = "Der Median ist robust gegen Ausreißer", AGE = "Alter der Kinder: 7 bis 11 Jahre";
  const A = `Der ${SF} sinkt meist ${SU}`;
  const good = run(fact(SF, "sinkt", SU, "meist", "down"), A);
  check("a faithful fact passes, code-teachable", good.ok && good.teachableByCode && good.subjectFrom === "anchor" && !good.reasons.length, codes(good));
  check("slot_word_missing: slot and word; a word inside an anchor word is covered",
    is(fact(SF, "sinkt", "mit wachsendem Umfang der Population", "meist", "down"), A, ["slot_word_missing:value:population"]));
  check("inflection and compounds covered; a new word form not",
    ok(fact("Standardfehlers", "hängt ab von", "Stichprobenumfang"), "Der Standardfehler hängt vom Umfang der Stichproben ab")
    && is(fact("Merkmale", "zeigen", "eine Korrelation"), "Die Merkmale korrelieren", ["slot_word_missing:value:korrelation", "slot_word_missing:relation:zeigen"]));
  check("a negating prefix blocks the substring cover",
    is(fact("Stichproben", "sind", "abhängig"), "Die Stichproben sind unabhängig", ["slot_word_missing:value:abhaengig", "contrast_clash:abhaengig/unabhaengig"]));
  const W = { pageTitle: "Der Welch-Test", pageText: "Der Welch-Test\n- vergleicht zwei Mittelwerte bei ungleichen Varianzen" };
  const WA = "vergleicht zwei Mittelwerte bei ungleichen Varianzen";
  const fromTitle = run(fact("Welch-Test", "vergleicht", "zwei Mittelwerte", "bei ungleichen Varianzen"), WA, W);
  check("SUBJECT may come from the page title (subjectFrom title)", fromTitle.ok && fromTitle.subjectFrom === "title", codes(fromTitle));
  check("…or the nearest heading; VALUE never", run(fact("Voraussetzungen", ":", "gleiche Varianzen"), "gleiche Varianzen in beiden Gruppen", { heading: "Voraussetzungen" })
    .subjectFrom === "title" && is(fact("Mittelwerte", "sind", "Welch-Test"), WA, ["slot_word_missing:value:welch-test"], W));
  check("RELATION: free connective, same class, or covered", ok(fact("Median", ":", "robust gegen Ausreißer"), MR)
    && ok(fact("Welch", "zeigte", "die Näherung für ungleiche Varianzen"), "Welch wies die Näherung für ungleiche Varianzen nach"));
  const H = fact("H0 verworfen", "->", "Fehler 1. Art möglich");
  const HA = "H0 verworfen → Fehler 1. Art möglich";
  check("arrows: „->“ only against an arrow; a causal word over one upgrades", ok(H, HA) && is(H, "H0 verworfen, Fehler 1. Art möglich", ["slot_word_missing:relation:->"])
    && is({ ...H, relation: "führt zu" }, HA, ["slot_word_missing:relation:fuehrt", "causal_upgrade:fuehrt zu"]));
  check("causal_upgrade over a correlation", has(fact("Übung", "bewirkt", "bessere Werte"), "Übung korreliert mit besseren Werten", "causal_upgrade:bewirkt"));
  const RR = "Die Retest-Reliabilität beträgt r = .85";
  check("number_missing by value; ranges need both ends", ok(fact("Retest-Reliabilität", "beträgt", "r = 0,85"), RR)
    && is(fact("Retest-Reliabilität", "beträgt", "r = 0,80"), RR, ["number_missing:0.8"]) && ok(fact("Alter", ":", "7-11 Jahre"), AGE)
    && is(fact("Alter", ":", "7-12 Jahre"), AGE, ["number_missing:12"]));
  check("direction_mismatch: a flipped word, or a direction not printed",
    has(fact(SF, "steigt", SU, "meist"), A, "direction_mismatch:up≠down") && is(fact("Median", "ist", "robust gegen Ausreißer", "-", "up"), MR, ["direction_mismatch:up≠none"]));
  const both = run(fact("Konfidenzintervall", "wird", "breiter", "-", "up"), "Das Konfidenzintervall wird breiter, wenn die Sicherheit steigt, und schmaler, wenn n sinkt");
  check("direction_ambiguous: both classes in the anchor → verifier", both.ok && !both.teachableByCode && eq(codes(both), ["direction_ambiguous:up"]), codes(both));
  check("negation_missing and negation_added", is(fact("Unterschied", "ist", "signifikant"), "Der Unterschied ist nicht signifikant", ["negation_missing:nicht"])
    && is(fact("Unterschied", "ist", "kein Effekt"), "Der Unterschied ist ein Effekt", ["negation_added:value:kein"]));
  check("„nicht nur … sondern auch“ is no negation to keep",
    ok(fact("Streuung", "hängt ab von", "der Varianz und dem Mittelwert"), "Die Streuung hängt nicht nur von der Varianz, sondern auch vom Mittelwert ab"));
  check("qualifier_missing: restrictions and hedges stay", is(fact(SF, "sinkt", SU, "-", "down"), A, ["qualifier_missing:meist"])
    && is(fact("Verteilung", "ist", "normal"), "Die Verteilung ist vermutlich normal", ["qualifier_missing:vermutlich"]));
  const NP = "Neyman & Pearson (1933) formulierten das Testkonzept";
  const BH = "Box, Hunter und Hunter (1978) beschrieben die Versuchsplanung";
  check("authors_incomplete: two authors both, three the first", is(fact("Neyman", "formulierten", "das Testkonzept"), NP, ["authors_incomplete:Pearson"])
    && ok(fact("Neyman und Pearson", "formulierten", "das Testkonzept"), NP) && ok(fact("Box", "beschrieben", "die Versuchsplanung"), BH)
    && is(fact("Hunter", "beschrieben", "die Versuchsplanung"), BH, ["authors_incomplete:Box"]));
  check("contrast_clash: one side swapped for its partner", has(fact("Test", "ist", "zweiseitig"), "Der Test ist einseitig", "contrast_clash:zweiseitig/einseitig"));
  const R = "Die Reliabilität der Diagnosen nach DSM-5 liegt bei κ = .60";
  const irr = (system: Slots["system"]) => fact("Reliabilität", "liegt bei", "κ = .60", "-", "none", system);
  check("system_missing: anchor or page must print it; lecture unchecked", ok(irr("DSM-5"), R) && is(irr("ICD-11"), R, ["system_missing:ICD-11"])
    && ok(irr("ICD-11"), R, { pageText: "Vergleich mit ICD-11" }) && ok(irr("lecture"), R)
    && is(irr("DSM-5"), "Die Reliabilität nach DSM-5-TR liegt bei κ = .60", ["system_missing:DSM-5"]));
  const T = "Verfahren | Reliabilität\nRetest | ,85\nSplit-half | ,80\nParalleltest | ,82";
  const flat = "Retest Split-half Paralleltest ,85 ,80 ,82";
  check("a table fact in one row passes (row given or found, header adds)",
    ok(fact("Split-half", "-", "0,80"), "Split-half | ,80", { tableRow: "Split-half | ,80", tableText: T }) && ok(fact("Split-half", "-", "0,80"), flat, { tableText: T })
    && ok(fact("Split-half-Reliabilität", "-", "0,80"), `Verfahren Reliabilität ${flat}`, { tableText: T }));
  check("table_rows_mixed: subject in one row, number in another", is(fact("Split-half", "-", "0,85"), flat, ["table_rows_mixed:split-half 0.85"], { tableText: T }));
  const unconf = run(fact("Kennwert", ":", "0,85"), "Kennwert Retest ,85 Split-half", { tableText: T });
  check("table_unconfirmed: a flat column read only → verifier", unconf.ok && !unconf.teachableByCode
    && eq(codes(unconf), ["table_unconfirmed:kennwert 0.85"]), codes(unconf));
  check("anchor_question: an anchor ending in „?“", has(fact("Effekt", "ist", "groß"), "„Ist der Effekt groß?“", "anchor_question:?"));
  check("„-“ slots are empty", ok(fact("Median", "-", "-", "-"), "Der Median"));
}

// 7. names, framing, headings, contrasts
console.log("names, framing, headings, contrasts");
{
  const lex = nameLexicon([
    pg(1, "Neyman und Pearson (1933) sowie Cohen et al. (1988); vgl. (Welch, 1947)\nDie Studie (2019) und der Kolmogorov-Smirnov-Test (1933)"),
    pg(2, "", "Autor | Jahr\nTukey (1977) | EDA"),
  ], ["Box & Cox: Transformationen"]);
  check("citations: und, et al., (Jahr), „, Jahr“, tables, „&“ in unit names",
    eq(lex.groups, [["Neyman", "Pearson"], ["Cohen", "et al."], ["Welch"], ["Kolmogorov-Smirnov"], ["Tukey"], ["Box", "Cox"]]), lex.groups);
  check("names normalised, transliterations folded; no Studie, Test, der",
    ["neyman", "pearson", "cohen", "welch", "kolmogorow", "smirnow", "tukey", "box", "cox"].every((n) => lex.names.has(n))
    && !["studie", "test", "der"].some((n) => lex.names.has(n)));
  check("anchorAuthorGroups: whole groups with a member in the anchor",
    eq(anchorAuthorGroups("Nach Neyman wird α vorab festgelegt", lex), [["Neyman", "Pearson"]]) && eq(anchorAuthorGroups("Kolmogorow-Smirnow prüft", lex), [["Kolmogorov-Smirnov"]]));
  const page = { title: "Signifikanz", text: "Signifikanz\nMythos:\n- Ein kleines p beweist einen großen Effekt\n- p hängt vom Stichprobenumfang ab\n\n- Effektstärken ergänzen p" };
  check("framing: line before, anchor, title; not two lines up; no „Forschungsfrage:“",
    framedAnchor("Ein kleines p beweist einen großen Effekt", page) && framedAnchor("Früher nahm man an, p messe den Effekt", { text: "", title: "" })
    && framedAnchor("Effektstärken ergänzen p", { ...page, title: "Kritik: p-Werte" }) && !framedAnchor("Effektstärken ergänzen p", page)
    && !framedAnchor("p hängt vom Stichprobenumfang ab", { text: "Forschungsfrage: Wovon hängt p ab?\nNeu\n- p hängt vom Stichprobenumfang ab", title: "Signifikanz" }));
  const slide = { title: "t-Test", text: "t-Test\nVoraussetzungen:\n- normalverteilte Werte\nDie Werte streuen ähnlich.\nWeitere Annahmen\n- unabhängige Messungen" };
  check("nearestHeading: a colon line or list head; never the title or a sentence",
    nearestHeading("normalverteilte Werte", slide) === "Voraussetzungen" && nearestHeading("unabhängige Messungen", slide) === "Weitere Annahmen"
    && nearestHeading("Die Werte streuen ähnlich.", slide) === "Voraussetzungen" && nearestHeading("Voraussetzungen", slide) === null
    && nearestHeading("gleiche Varianzen", { title: "Welch-Test", text: "Welch-Test\n- gleiche Varianzen" }) === null);
  check("contrastClash: inflected, contained, compounds; symmetric", [["einseitiger Test", "zweiseitigen Test"], ["Varianz", "Kovarianz"],
    ["abhängige Stichproben", "unabhängige Stichproben"], ["Stichprobenverteilung", "Populationsverteilung"], ["Reliabilität", "Validität"],
    ["Nullhypothese", "Alternativhypothese"]].every(([a, b]) => contrastClash(a, b) && contrastClash(b, a)));
  check("contrastClash: none with both sides in both texts, or unrelated terms", !contrastClash("Varianz und Kovarianz", "Kovarianz und Varianz")
    && !contrastClash("Median", "Mittelwert") && !contrastClash("Varianz", "Varianzen") && eq(contrastPairs(["einseitig"], ["zweiseitig", "einseitig"]), []));
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (normaliser, lists, locate, slots, names)");
