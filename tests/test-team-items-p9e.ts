// @suite teamitemsio
// Team engine — the third live run's item findings (P9e Must 1, Should 1, Coulds 1 and 3), pure; seventh file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — third live run“ and its P9e decisions):
 *   §1 studied rows: a set row on T1 is asked although its members stay on T3, and a studied row no call asks is named
 *      (Must 1: the set-like Kern's set row had no item; the DB half is tests/test-team-upload-items-p9e.ts).
 *   §2 rivals of the same answer: the key's own class, a cell restated on another slide, a slide title of its unit
 *      (Should 1 (a), Could 1: 6 of the run's 14 wrong retirements — R1, R18, R19, R26, R28, R31 — and L36).
 *   §3 leaks: a pending form never leaks, a head noun alone never, a compound's first part never (Should 1 (b): 5).
 *   §4 homonyms and terms: a unit on the key's page named as its SUBJECT owns it; a noun the fact prints is a term
 *      (Should 1 (c), (d): 3).
 *   §5 a key-bound death re-drafts the forward form once (Should 1 (e): the facts of R12 and R13 had no item).
 *   §6 one column per core, a cell by its label (Could 3: the AB0 core mixed antibodies and antigens).
 * Test content: statistics and psychology (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 studied rows · §2 rivals of the same answer · §3 leaks · §4 homonyms and terms · §5 forward stand-ins · §6 one column

import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import type { ItemFact, ItemSet } from "../src/lib/quiz/team-items-reads";
import { coreFactsOf, cueFormsFor } from "../src/lib/quiz/team-items-reads";
import { answerLeaks, valueLeaks } from "../src/lib/concepts/concept-item-cues";
import { coreAskOf } from "../src/lib/concepts/concept-item-core-cues";
import { cellLabel, oneColumn, printedNoun, restatesCell, slideTitleTerms } from "../src/lib/concepts/concept-item-keys";
import { itemRefs, questionRefs, uncoveredRows } from "../src/lib/concepts/concept-item-rows";
import { keyTermKind, type KeyTermContext } from "../src/lib/concepts/concept-item-terms";
import { keyOwnersOnPage, reverseKey } from "../src/lib/team/team-item-keys";
import { quickDrafts, type DraftUnit } from "../src/lib/team/team-item-drafts";
import { judgeCandidates, keyClassTerms, planRejections, type Rejected } from "../src/lib/team/team-item-acceptance";
import { gradeTerm } from "../src/lib/concepts/concept-match";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import {
  LEXICON, check, checkFact, concept, ctxOf, ctxWith, cue, eq, fact, finish, quickInput, reads, reasonsOf, stored, taskOf, term, texts,
} from "./team-items-fixtures";

const result = (key: string, fits: string[]): CheckResult => ({ key, fits, why: "…", answer: "", verdict: null, uses: [], operation: null, leak: null, compound: null, offContext: null,
  ambiguous: null, options: {} }) as unknown as CheckResult;
const unit = (id: string, name: string, pageFrom: number, pageTo = pageFrom): DraftUnit => ({ id, name, sourceId: "S1", pageFrom, pageTo });

// §1 studied rows (Must 1)
function rows() {
  console.log("P9e — every studied row gets an item task");
  const row = (unitKind: string, unitId: string, tier: string, muted = false) => ({ unitKind, unitId, tier, muted });
  const studied = [row("set", "S-4sk", "T1"), row("fact", "F-md", "T2"), row("core", "C-sk", "T1"), row("fact", "F-x", "T3"), row("fact", "F-m", "T1", true)];
  check("a T1 set row „4 Skalenniveaus“ whose members stay on T3 is unasked until a call holds its set; T3 and muted rows never count",
    eq(uncoveredRows(studied, questionRefs([{ factIds: ["F-md"] }])).map((r) => r.unitId), ["S-4sk", "C-sk"])
    && eq(uncoveredRows(studied, questionRefs([{ factIds: ["F-md"], setIds: ["S-4sk"], coreIds: ["C-sk"] }])), []), uncoveredRows(studied, questionRefs([{ factIds: ["F-md"] }])));
  check("…a run report reads a live item's targets the same way (its set, its core as `core:<unit>`)",
    eq(uncoveredRows(studied, itemRefs([{ targets: { facts: ["F-md"], sets: ["S-4sk"], cores: ["C-sk"] } }])), []));
}

// §2 rivals of the same answer (Should 1 (a), Could 1)
const T1E = fact("F-t1e", { conceptId: "C-t1e", subject: "Typ-I-Fehler", value: "die fälschliche Ablehnung einer wahren Nullhypothese (α-Fehler)", page: 14,
  accept: [{ form: "Typ-I-Fehler", origin: "key" }], anchor: "Typ-I-Fehler: die fälschliche Ablehnung einer wahren Nullhypothese (α-Fehler)" });
function rivals() {
  console.log("P9e — a rival of the same answer retires nothing");
  const lex = { ...LEXICON, terms: [...LEXICON.terms, term("concept:C-fa", "concept", "C-fa", "2 Fehlerarten"), term("concept:C-t1e", "concept", "C-t1e", "Fehlerentscheidungen"),
    term("member:F-fa-1", "set_member", "F-fa-1", "Typ-I-Fehler"), term("fact:F-t1e", "fact", "F-t1e", "Typ-I-Fehler")] };
  const classes = keyClassTerms("Typ-I-Fehler", "C-t1e", lex.terms, new Map([["F-fa-1", "C-fa"]]));
  check("`keyClassTerms`: the key's own unit and the unit of a list naming it as a member", eq([...classes].sort(), ["concept:C-fa", "concept:C-t1e"]), [...classes]);
  const key = { label: "Typ-I-Fehler", ownerId: "F-t1e", slotType: "term" as const, accept: [{ form: "Typ-I-Fehler", origin: "key" as const }], pending: [] };
  const item = stored("I-t1e", "reverse_cue", { family: "reverse_cue", key }, { text: "Wie heißt die fälschliche Ablehnung einer wahren Nullhypothese?", conceptId: "C-t1e" });
  const keyMap = { Q1: "I-t1e", N1: "fact:F-t1e", "key:F-t1e": "N1", N2: "concept:C-fa", N3: "concept:C-t1e" };
  const labelOf = (id: string) => lex.terms.find((t) => t.id === id)?.label;
  const judged = (purpose: "draft" | "equivalence", cls?: Set<string>) => judgeCandidates(result("Q1", ["N1", "N2", "N3"]), item, keyMap, labelOf, { purpose, lexicon: lex, classes: cls });
  check("the key's list „2 Fehlerarten“ and its unit named beside the key retire no cue (the run's R19, R28); without the classes they did",
    judged("draft", classes).ok && !judged("draft").ok && /fits: also/.test(judged("draft").reason ?? ""), [judged("draft", classes), judged("draft")]);
  check("…an equivalence check excuses no class (it would join ACCEPT)", !judged("equivalence", classes).ok);
  // A cell restated on another slide: the same answer in another spelling.
  const cellA = fact("F-c4", { conceptId: "C-des", type: "property", subject: "Bedingung 3", relation: ":", value: "Faktor A+B", keySlot: "value", page: 4, anchor: "Bedingung 3 | Faktor A+B" });
  const cellB = fact("F-c9", { conceptId: "C-des", type: "property", subject: "Bedingung 3", relation: "manipulierte Faktoren", value: "Faktor A und Faktor B", keySlot: "value", page: 9,
    anchor: "Bedingung 3 | manipulierte Faktoren | Faktor A und Faktor B" });
  const cellC = { ...cellB, id: "F-c9k", relation: "Kontrollgruppe", value: "keine A oder B", anchor: "Bedingung 3 | Kontrollgruppe | keine A oder B" };
  check("`restatesCell`: one unit, one SUBJECT, two pages, the same letter codes; never a negated cell, never one page",
    restatesCell(cellA, cellB) && !restatesCell(cellA, cellC) && !restatesCell(cellA, { ...cellB, page: 4 }) && !restatesCell(cellA, { ...cellB, subject: "Bedingung 2" }));
  const cellLex = { ...LEXICON, terms: [...LEXICON.terms, term("fact:F-c9", "fact", "F-c9", "Faktor A und Faktor B", [], "other")] };
  const cellKey = reverseKey(ctxWith([cellA, cellB, cellC], { lexicon: cellLex }, [], [...[concept("C-des", "Versuchsplan")]]), cellA, []);
  check("…the restated cell is a page form of the key, its fact the key's own: a candidates check naming it names the key",
    cellKey.key.accept.some((a) => a.form === "Faktor A und Faktor B") && !cellKey.reasons.length, cellKey);
  // A slide title of the key's own unit (Could 1, the run's R26/R31).
  const sdPage = { title: "SD", text: "Kennwerte\nSD\nDie Standardabweichung (SD) ist die Wurzel aus der Varianz." };
  const sdLex = { ...LEXICON, terms: [...LEXICON.terms.filter((t) => t.id !== "fact:F-sd"), term("fact:F-sd", "fact", "F-sd", "Standardabweichung"), term("member:F-kw-sd", "set_member", "F-kw-sd", "SD")] };
  const sdFact = fact("F-sd", { subject: "Standardabweichung", value: "die Wurzel aus der Varianz", accept: [{ form: "Standardabweichung", origin: "key" }],
    anchor: "Die Standardabweichung (SD) ist die Wurzel aus der Varianz." });
  const withSlides = (units: DraftUnit[]) => ctxWith([sdFact], { lexicon: sdLex, units, slides: new Map([["S1|3", sdPage]]) });
  const sdKey = (units: DraftUnit[]) => reverseKey(withSlides(units), sdFact, []).key;
  check("a synonym „SD“ on another page (an overview member) is no rival of „Standardabweichung“ when the key's own slide is titled so",
    sdKey([unit("C-sd", "Standardabweichung", 3)]).accept.some((a) => a.form === "SD") && !sdKey([]).accept.some((a) => a.form === "SD"), [sdKey([unit("C-sd", "Standardabweichung", 3)]), sdKey([])]);
  const sdItem = stored("I-sd2", "reverse_cue", { family: "reverse_cue", key: sdKey([unit("C-sd", "Standardabweichung", 3)]) }, { text: "Welches Streuungsmaß ist die Wurzel aus der Varianz?", conceptId: "C-sd" });
  check("…and the candidates check naming „SD“ beside the key passes",
    judgeCandidates(result("Q1", ["N1", "N2"]), sdItem, { Q1: "I-sd2", N1: "fact:F-sd", "key:F-sd": "N1", N2: "member:F-kw-sd" }, (id) => sdLex.terms.find((t) => t.id === id)?.label, { purpose: "draft", lexicon: sdLex }).ok);
  check("`slideTitleTerms`: a term title; a wrapped „<Kopf> der <Term>“ title under a header-filled one; never a body line alone, a phrase or a header's segment",
    eq(slideTitleTerms("SD", "SD\n…"), ["SD"]) && eq(slideTitleTerms("Statistik: - Grundlagen", "Statistik: - Grundlagen\nStammbaum\nder Schlussstatistik\nt-Test"), ["Schlussstatistik"])
    && eq(slideTitleTerms("Statistik:", "[aus Bild gelesen]\nStatistik:\nStammbaum der Schlussstatistik"), ["Schlussstatistik"])
    && eq(slideTitleTerms("Lagemaße: Überblick", "Lagemaße: Überblick\nDefinition\nMedian und Modus"), []) && eq(slideTitleTerms("Median und Modus im Vergleich", ""), [])
    && eq(slideTitleTerms("Grundlagen", "Statistik I – Grundlagen\nLagemaße:"), []));
  const inf = fact("F-inf", { conceptId: "C-inf", subject: "Inferenzstatistik", value: "Schlüsse von der Stichprobe auf die Population", page: 10, accept: [{ form: "Inferenzstatistik", origin: "key" }],
    anchor: "Inferenzstatistik: Schlüsse von der Stichprobe auf die Population" });
  const infCtx = (slides: [string, { title: string; text: string }][]) => ctxWith([inf], { units: [unit("C-inf", "Inferenzstatistik", 10), unit("C-var", "Varianz", 13)], slides: new Map(slides) },
    [], [concept("C-inf", "Inferenzstatistik"), concept("C-var", "Varianz")]);
  const pages = [["S1|10", { title: "Inferenzstatistik", text: "Inferenzstatistik\n…" }], ["S1|11", { title: "Grundlagen", text: "" }],
    ["S1|12", { title: "Statistik: - Grundlagen", text: "Statistik: - Grundlagen\nStammbaum\nder Schlussstatistik" }]] as [string, { title: string; text: string }][];
  type Slide = [string, { title: string; text: string }];
  const keyOf = (p: Slide[], f = inf) => reverseKey(infCtx(p), f, []).key;
  const accepted = (p: Slide[], f = inf) => keyOf(p, f).accept.map((a) => a.form);
  const orphan = (title: string, text: string): Slide[] => [...pages.slice(0, 2), ["S1|12", { title, text }]];
  const named = orphan("Statistik: - Grundlagen", "Statistik: - Grundlagen\nStammbaum\nder Schlussstatistik\nInferenzstatistik: von der Stichprobe zur Population");
  check("Could 1 (review P9E-COR-2): a picture page two pages on, no unit's, that prints the key names „Schlussstatistik“ — pending for the unit key „Inferenzstatistik“, never accepted",
    keyOf(named).pending.includes("Schlussstatistik") && !accepted(named).includes("Schlussstatistik"), keyOf(named));
  check("…a page two on that does not print the key names nothing; a hypernym title („Statistik“) or another unit's name never, on the page or pending",
    !keyOf(pages).pending.includes("Schlussstatistik") && !accepted(pages).includes("Schlussstatistik")
    && ![...accepted(orphan("Statistik", "Statistik\nInferenzstatistik")), ...keyOf(orphan("Statistik", "Statistik\nInferenzstatistik")).pending].includes("Statistik")
    && ![...accepted(orphan("Varianz", "Varianz\nInferenzstatistik")), ...keyOf(orphan("Varianz", "Varianz\nInferenzstatistik")).pending].includes("Varianz"));
  // The slides of a unit over three pages: only the key's own slide speaks for the key, a heading word never.
  const wide = (page: number) => ({ ...inf, page });
  const spread: Slide[] = [["S1|10", { title: "Inferenzstatistik", text: "Inferenzstatistik\n…" }], ["S1|11", { title: "Signifikanztest", text: "Signifikanztest\n…" }],
    ["S1|12", { title: "Beispiel", text: "Beispiel\n…" }], ["S1|13", { title: "Übung", text: "Übung\nInferenzstatistik an Daten" }]];
  const spreadKey = (page: number) => reverseKey(ctxWith([wide(page)], { units: [unit("C-inf", "Inferenzstatistik", 10, 12), unit("C-var", "Varianz", 15)], slides: new Map(spread) },
    [], [concept("C-inf", "Inferenzstatistik"), concept("C-var", "Varianz")]), wide(page), []).key;
  const all = (page: number) => [...spreadKey(page).accept.map((a) => a.form), ...spreadKey(page).pending];
  check("a unit's sub-topic title („Signifikanztest“) is no answer: pending on the key's own slide, nothing from another of its slides; „Beispiel“ and „Übung“ never",
    eq(all(10), ["Inferenzstatistik"]) && spreadKey(11).pending.includes("Signifikanztest") && !spreadKey(11).accept.some((a) => a.form === "Signifikanztest")
    && !all(12).includes("Beispiel") && !all(10).includes("Übung") && !all(12).includes("Übung"), [all(10), all(11), all(12)]);
  const cueText = "Wie heißt der Schluss von der Stichprobe auf die Population?";
  check("…graded: the pending title „Signifikanztest“ is `pending`, „Beispiel“ and „Übung“ are wrong",
    gradeTerm("Signifikanztest", spreadKey(11), { cue: cueText }).verdict === "pending" && gradeTerm("Beispiel", spreadKey(12), { cue: cueText }).verdict === "wrong"
    && gradeTerm("Übung", spreadKey(10), { cue: cueText }).verdict === "wrong");
  check("`slideTitleTerms`: a heading word alone is no term", eq(slideTitleTerms("Zusammenfassung", "Zusammenfassung\n…"), []) && eq(slideTitleTerms("Übung", ""), [])
    && eq(slideTitleTerms("Beispiele der Konditionierung", ""), ["Konditionierung"]));
  const pendItem = stored("I-inf", "reverse_cue", { family: "reverse_cue", key: spreadKey(11) }, { text: cueText, conceptId: "C-inf" });
  const pendLex = { ...LEXICON, terms: [...LEXICON.terms, term("fact:F-inf", "fact", "F-inf", "Inferenzstatistik"), term("concept:C-sig", "concept", "C-sig", "Signifikanztest")] };
  const pendJudged = (purpose: "draft" | "equivalence") => judgeCandidates(result("Q1", ["N1", "N2"]), pendItem, { Q1: "I-inf", N1: "fact:F-inf", "key:F-inf": "N1", N2: "concept:C-sig" },
    (id) => pendLex.terms.find((t) => t.id === id)?.label, { purpose, lexicon: pendLex });
  check("…a candidates check naming the pending title beside the key retires nothing; an equivalence check does", pendJudged("draft").ok && !pendJudged("equivalence").ok, pendJudged("draft"));
}

// §3 leaks (Should 1 (b))
function leaks() {
  console.log("P9e — pending forms, head nouns and compound parts leak nothing");
  const t1e = { ...T1E, accept: [{ form: "Typ-I-Fehler", origin: "key" as const }] };
  const rev = (text: string) => quickDrafts({ cues: [{ ...cue("F1", "reverse", text), alt: ["Fehler vom Typ I", "Fehler 1. Art"] }] }, quickInput({ factIds: ["F-t1e"] }), { L1: "L1", F1: "F-t1e" },
    ctxWith([t1e], {}, [], [concept("C-t1e", "Fehlerentscheidungen")])).drafts[0];
  const d = rev("Welcher Fehlertyp wird als α-Fehler bezeichnet?");
  check("„Welcher Fehlertyp wird als α-Fehler bezeichnet?“ → „Typ-I-Fehler“ passes: its pending forms („Fehler vom Typ I“, off the page) count for nothing",
    !!d && !d.reasons.length && eq((d.draft.secret as { key: { pending: string[] } }).key.pending, ["Fehler vom Typ I", "Fehler 1. Art"]), d?.reasons);
  const klassisch = answerLeaks("Welche klassische Lernform beschreibt Konditionierung durch Reizkopplung?", ["klassische Konditionierung"]);
  check("a multi-word form's head noun alone names the class („Form der Konditionierung“ for „klassische Konditionierung“); beside its discriminating word it leaks",
    !answerLeaks("Welche Form der Konditionierung beschreibt das Lernen durch Reizkopplung?", ["klassische Konditionierung"]).length && eq(klassisch, ["klassi…", "kondit…"]), klassisch);
  const power = checkFact("Teststärke", "steigt mit", "dem Stichprobenumfang");
  check("a cue word that only opens a compound VALUE word („Stichprobe“ of „Stichprobenumfang“) gives it away no more than its first part; a real value word still leaks",
    !valueLeaks("Teststärke – wie hängt sie mit der Stichprobe zusammen? Ein Satz.", [power]).length && valueLeaks("Teststärke – womit steigt sie, mit dem Stichprobenumfang? Ein Satz.", [power]).length > 0);
}

// §4 homonyms and terms (Should 1 (c), (d))
function homonymsAndTerms() {
  console.log("P9e — a unit on the key's page owns it; a printed noun is a term");
  const modus = fact("F-l-mo", { conceptId: "C-lage", subject: "Modus", value: "der häufigste Wert", setId: "S-lage", pos: 2, page: 4, anchor: "Modus (der häufigste Wert)" });
  const lex = { ...LEXICON, terms: [...LEXICON.terms.filter((t) => t.label !== "Modus"), term("concept:C-mo", "concept", "C-mo", "Modus"), term("member:F-l-mo", "set_member", "F-l-mo", "Modus")] };
  const lage: ItemSet = { id: "S-lage", conceptId: "C-lage", name: "Lagemaße", ordered: false, size: 1, status: "partial", anchor: "Lagemaße", page: 4, members: [modus] };
  const concepts = [concept("C-lage", "Lagemaße"), concept("C-mo", "Modus")];
  const reasons = (units: DraftUnit[], f = modus) => reasonsOf(ctxWith([f], { lexicon: lex, units }, f.setId ? [lage] : [], concepts), "F1", f.id,
    cue("F1", "reverse", "Wie heißt der häufigste Wert einer Verteilung?")) ?? ["no draft"];
  // [P9f, the fourth run's R1] a list member keyed by its SUBJECT names the unit of that name wherever it stands: the
  // counterpart on another page is now a plain fact („Modus: der häufigste Wert“, no list), which stays a homonym.
  const plain = { ...modus, id: "F-mo-plain", setId: null, pos: null };
  const lexPlain = { ...lex, terms: [...lex.terms, term("fact:F-mo-plain", "fact", "F-mo-plain", "Modus")] };
  const plainReasons = (units: DraftUnit[]) => reasonsOf(ctxWith([plain], { lexicon: lexPlain, units }, [], concepts), "F1", plain.id,
    cue("F1", "reverse", "Wie heißt der häufigste Wert einer Verteilung?")) ?? ["no draft"];
  check("a unit „Modus“ on the key's page owns the key „Modus“ with the fact's unit „Lagemaße“ (the run's R4, R14); on another page it is a homonym of a plain fact",
    !reasons([unit("C-lage", "Lagemaße", 4), unit("C-mo", "Modus", 4)]).length && !plainReasons([unit("C-lage", "Lagemaße", 4), unit("C-mo", "Modus", 4)]).length
    && plainReasons([unit("C-lage", "Lagemaße", 4), unit("C-mo", "Modus", 7)]).some((r) => r.startsWith("homonym")),
    [reasons([unit("C-mo", "Modus", 4)]), plainReasons([unit("C-mo", "Modus", 7)])]);
  check("`keyOwnersOnPage`: the named unit and every term naming it", eq(keyOwnersOnPage([unit("C-mo", "Modus", 3, 5)], lex.terms, modus), ["C-mo", "C-mo", "F-l-mo"]));
  const KT0: KeyTermContext = { names: [], language: "german" };
  const robust = { type: "property", relation: "ist robust gegen", keySlot: "value", anchor: "Der Median ist robust gegen einzelne Ausreißer." };
  check("a single noun the fact prints is a term („robust gegen einzelne Ausreißer“, the run's R20); never after a copula, at a line's start, or in English",
    keyTermKind("Ausreißer", "german", KT0, robust) === "printed" && keyTermKind("Ausreißer", "german", KT0, { ...robust, relation: "sind" }) === null
    && !printedNoun("Ausreißer", { anchor: "Ausreißer verzerren den Mittelwert." }) && !printedNoun("Ausreißer", robust, "english"));
}

// §5 forward stand-ins (Should 1 (e))
async function standIns() {
  console.log("P9e — a key-bound death re-drafts the forward form once");
  const first = fact("F-ig", { conceptId: "C-sk", type: "property", subject: "Nominalskala", relation: "wird geprüft", value: "als erstes", keySlot: "value", page: 7, anchor: "Nominalskala (wird als erstes geprüft)" });
  const rej = (form: string, reason: string): Rejected & { count: number } => ({ itemId: "I1", dedupeKey: `q:${form}:F-ig:T1`, ref: "F-ig", form, facts: ["F-ig"], text: "Wann wird die Nominalskala geprüft?",
    reason, lectureId: "L1", role: "author_quick", authorTaskId: "T1", count: 1 });
  const origin = { key: "qa:a", priorityClass: 2, priority: 80 };
  const plan = planRejections([rej("reverse", "key_not_term: „als erstes“: not a term")], origin, new Map(), new Set(["F-ig"]));
  const redo = plan.followUps[0]?.input as { factIds: string[]; redo: { form: string; from?: string }[] } | undefined;
  check("a reverse card that died for its key gets ONE forward card in the re-author (`from` reverse); its reverse is marked unsuitable",
    plan.followUps.length === 1 && eq(redo?.factIds, ["F-ig"]) && eq(redo?.redo.map((r) => [r.form, r.from]), [["forward", "reverse"]]) && eq(plan.unsuitable, [{ factId: "F-ig", form: "reverse" }]), plan);
  check("…never without the reducer's stand-in, never in the redo round, never for a reason a re-author fixes alone",
    !planRejections([rej("reverse", "key_not_term: „als erstes“: not a term")], origin, new Map()).followUps.length
    && !planRejections([rej("reverse", "key_not_term: „als erstes“: not a term")], { ...origin, key: "qa:redo:qa:a" }, new Map(), new Set(["F-ig"])).followUps.length
    && eq((planRejections([rej("reverse", "answer_in_cue: erstes")], origin, new Map(), new Set(["F-ig"])).followUps[0]?.input as { redo: { form: string }[] }).redo.map((r) => r.form), ["reverse"]));
  const dead = { ...first, unsuitable: ["reverse"] };
  check("`cueFormsFor`: the redo asks the forward card for the dead reverse", eq(cueFormsFor(dead, ["forward"]), ["forward"]) && eq(cueFormsFor(dead), []));
  const r2 = { ...reads, facts: async (_u: string, ids: readonly string[]) => (ids.includes("F-ig") ? [dead] : []) };
  const composed = await itemsIO(r2).quick.compose(ctxOf(), taskOf("qa:redo:qa:a", "author_quick", quickInput({ factIds: ["F-ig"], redo: [{ ref: "F-ig", form: "forward", from: "reverse",
    text: "Wann wird die Nominalskala geprüft?", reason: "key_not_term: „als erstes“: not a term" }] })));
  const text = texts(composed).join("\n");
  // [P9h5b, X9] the dead reverse cue's own words stay out (run 11's R16 kept R13's frame): its form and reason only
  check("…its block asks FORMS forward and shows the dead card by its own form („- reverse: - — <reason>“, never its text)", text.includes("FORMS: forward")
    && text.includes("- reverse: - — key_not_term: „als erstes“: not a term") && !text.includes("Wann wird die Nominalskala geprüft?"), text.slice(0, 600));
}

// §6 one column (Could 3)
function oneColumnCore() {
  console.log("P9e — a core asks one column of a table; a cell reads by its label");
  const cell = (id: string, subject: string, relation: string, value: string, page: number, tier: ItemFact["tier"] = "T3") => fact(id, { conceptId: "C-des", type: "property", subject, relation, value,
    keySlot: "value", page, tier, anchor: relation === ":" ? `${subject} | ${value}` : `${subject} | ${relation} | ${value}` });
  const facts = [cell("F-a0", "Gruppe 0", ":", "Treatment A+B", 4, "T1"), cell("F-aB", "Gruppe B", ":", "Treatment A", 4),
    cell("F-k0", "Gruppe 0", "Messzeitpunkt", "T0 und T1", 9), cell("F-kA", "Gruppe A", "Messzeitpunkt", "T1", 9), cell("F-kB", "Gruppe B", "Messzeitpunkt", "T2", 9), cell("F-kAB", "Gruppe AB", "Messzeitpunkt", "T3", 9)];
  const kept = oneColumn(facts).map((f) => f.id);
  check("`oneColumn`: the column covering the most rows (four groups at „Messzeitpunkt“), never two columns mixed", eq(kept, ["F-k0", "F-kA", "F-kB", "F-kAB"]), kept);
  check("…a tie keeps the column of the earlier (T1-first) fact; facts that are no cells stay",
    eq(oneColumn([...facts.slice(0, 2), cell("F-aA", "Gruppe A", ":", "Treatment B", 4), cell("F-aAB", "Gruppe AB", ":", "kein Treatment", 4), ...facts.slice(2), fact("F-plain", { conceptId: "C-des" })])
      .map((f) => f.id), ["F-a0", "F-aB", "F-aA", "F-aAB", "F-plain"]));
  const kern = coreFactsOf("Definition", facts.map((f) => ({ ...f, facet: "definition" })));
  check("`coreFactsOf`: the core's facts of one column", kern.every((f) => f.relation === "Messzeitpunkt") && kern.length === 4, kern.map((f) => f.text));
  check("`cellLabel`: „Gruppe A: Antwortformat A“ without the column word its VALUE repeats; „Gruppe A – Messzeitpunkt: T1“ when it repeats none; no label for a plain fact",
    cellLabel(cell("x", "Gruppe A", "Antwortformat", "A Antwortformat", 9)) === "Gruppe A: Antwortformat A" && cellLabel(facts[3]) === "Gruppe A – Messzeitpunkt: T1"
    && cellLabel(facts[0]) === "Gruppe 0: Treatment A+B" && cellLabel(fact("F-plain")) === null);
  check("`coreAskOf`: a cell's ask names its column — [P9f] before its row, never pasted with a colon („Messzeitpunkt bei Gruppe A“, „Messzeitpunkt of Gruppe A“)",
    coreAskOf(facts[3], "Versuchsplan", "german") === "Messzeitpunkt bei Gruppe A" && coreAskOf(facts[3], "Versuchsplan", "english") === "Messzeitpunkt of Gruppe A");
}

async function main() {
  rows();
  rivals();
  leaks();
  homonymsAndTerms();
  await standIns();
  oneColumnCore();
  finish("test-team-items-p9e.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
