// @suite teamitemsio
// Team engine — P9h6 part A, slot C (items 4 and 5): printed names grade right, twins; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Runs 12–13 judged; run 14 parked … → P9h6 part A now“, items 4 and 5 =
 * run 12's S3 (IT12-2, ACC12-6, ACC12-7) and S4 (IT12-4, IT12-5, ACC12-3, ACC12-4, K12-5, knowledge-K12-9)). Every rule must hold
 * on any lecture, so the pins are statistics shapes (root rule 12), never the Hämatologie slides.
 *   §1 twins (`team-item-keys.ts › twinOwners`, `ModuleLexicon.units`): a label twin's same-named member is the key's own; an
 *      unrelated unit's member of that name stays a homonym (run 12's R1/R12 „homonym: Blutgruppe 0“).
 *   §2 candidates (`team-item-acceptance.ts › judgeCandidates`, `team-item-short-forms.ts › isNumberedShortForm`): a rival whose
 *      numbered short form is the key is the key's own (R3/R26 „fits: also Typ-I-Allergie“); a rival graded pending is excused,
 *      never one the grader names a closer term for (run 11's R21 „Konversionsmodell“ stays retired).
 *   §3 inheritance (`team-item-keys.ts › inheritedFrame`): a short numbered key takes its ONE long twin's frame and VALUE names.
 *   §4 printed pairs (`team-item-printed-pairs.ts › printedSynonyms`, `team-item-page-forms.ts › pageAliases`): „X = Y“, „X=Y“, „X (= Y)“, „X („Y“)“ beside the
 *      key are accepted on its pages, pending elsewhere in its source; an unquoted „X (Y)“ pending only (L5's „Immunglobuline“).
 *   §5 ALT persistence (`team-item-keys.ts › persistedAlts`): an on-page ALT joins its fact (R17's „Serum“ → its redo L69).
 *   §6 the matcher (`concept-match.ts › nearMiss`, `concept-match-world.ts › codeFinal`): a compound head goes pending („Serum“ of
 *      „Blutserum“); a set sibling is final only when the answer would grade right for it („weiße Blutkörperchen“ for „Leukozyten“).
 *   §7 stems (`team-item-page-forms.ts › slideForms`): a covered page's title the fact's page prints by its stem is pending (L40).
 *   §8 the settle (`concept-settle-members.ts › readersOf`): two twin units' facts of one SUBJECT share one studied slot.
 * No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 twins · §2 candidates · §3 inheritance · §4 printed pairs · §5 ALT persistence · §6 the matcher · §7 stems · §8 the settle

import type { CheckResult, QuickReply } from "../src/lib/quiz/team-items-parse";
import type { ItemFact } from "../src/lib/quiz/team-items-reads";
import type { LexiconTerm, LexiconUnit, ModuleLexicon, TermKey } from "../src/lib/concepts/concept-item-types";
import { gradeTerm, nearMiss } from "../src/lib/concepts/concept-match";
import { readersOf } from "../src/lib/concepts/concept-settle-members";
import { inheritedFrame, persistedAlts, reverseKey, twinOwners } from "../src/lib/team/team-item-keys";
import { pageAliases, slideForms } from "../src/lib/team/team-item-page-forms";
import { printedPairs, printedSynonyms } from "../src/lib/team/team-item-printed-pairs";
import { isNumberedShortForm } from "../src/lib/team/team-item-short-forms";
import { judgeCandidates } from "../src/lib/team/team-item-acceptance";
import { quickDrafts, type DraftContext, type DraftUnit } from "../src/lib/team/team-item-drafts";
import { check, concept, ctxWith, eq, fact, finish, quickInput, stored, term } from "./team-items-fixtures";

const result = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "", verdict: null, uses: [], operation: "recall",
  leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o }) as CheckResult;
const unit = (id: string, name: string, from: number, to = from): DraftUnit => ({ id, name, sourceId: "S1", pageFrom: from, pageTo: to });
const member = (id: string, conceptId: string, setId: string, subject: string, value: string, page: number) =>
  fact(id, { conceptId, type: "classification", facet: "classification", setId, subject, relation: ":", value, page, accept: [{ form: subject, origin: "key" }], anchor: `${subject}: ${value}` });
const memberTerm = (m: ItemFact): LexiconTerm => ({ ...term(`member:${m.id}`, "set_member", m.id, m.subject), setId: m.setId as string });
const slides = (pages: Record<number, string>) => new Map(Object.entries(pages).map(([p, text]) => [`S1|${p}`, { title: text.split("\n")[0], text }]));

// §1 twins

console.log("§1 twins (run 12's S4: IT12-4, ACC12-3, K12-5)");
const LAGE = ["Modus", "Median", "arithmetisches Mittel"].map((s, i) => member(`F-l${i}`, "C-lage", "S-lage", s, ["häufigster Wert", "mittlerer Wert", "Durchschnitt"][i], 3));
const ZT = ["Modus", "Median", "arithmetisches Mittel"].map((s, i) => member(`F-z${i}`, "C-zt", "S-zt", s, ["häufigster Wert", "teilt die Verteilung in zwei Hälften", "Summe durch n"][i], 8));
const BOX = ["Median", "Quartile", "Whisker"].map((s, i) => member(`F-b${i}`, "C-box", "S-box", s, ["Linie in der Box", "Grenzen der Box", "Linien bis 1,5 IQR"][i], 12));
const lexUnit = (id: string, name: string, ms: ItemFact[]): LexiconUnit => ({ id, name, lists: [ms.map((m) => m.subject)], sources: ["S1"], factIds: ms.map((m) => m.id) });
const TWIN_UNITS = [lexUnit("C-lage", "Lagemaße", LAGE), lexUnit("C-zt", "Maße der zentralen Tendenz", ZT), lexUnit("C-box", "Boxplot", BOX)];
const twinLex = (withBox: boolean): ModuleLexicon => ({ moduleCode: "M2", units: TWIN_UNITS.filter((u) => withBox || u.id !== "C-box"), terms: [
  term("concept:C-lage", "concept", "C-lage", "Lagemaße"), term("concept:C-zt", "concept", "C-zt", "Maße der zentralen Tendenz"), ...[...LAGE, ...ZT].map(memberTerm),
  ...(withBox ? [term("concept:C-box", "concept", "C-box", "Boxplot"), ...BOX.map(memberTerm)] : [])] });
const twinCtx = (withBox: boolean) => ctxWith([...LAGE, ...ZT, ...BOX], { lexicon: twinLex(withBox), units: [unit("C-lage", "Lagemaße", 3), unit("C-zt", "Maße der zentralen Tendenz", 8), unit("C-box", "Boxplot", 12)] },
  [], [concept("C-lage", "Lagemaße"), concept("C-zt", "Maße der zentralen Tendenz"), concept("C-box", "Boxplot")]);
check("`twinOwners`: the twin unit „Lagemaße“ and its member „Median“ are the key „Median“'s own (the label path: 3 of 3 labels, one deck, „-maße“ shared)",
  eq(twinOwners(twinCtx(false), ZT[1], "Median").sort(), ["C-lage", "F-l1"]), twinOwners(twinCtx(false), ZT[1], "Median"));
check("…so the member key „Median“ of „Maße der zentralen Tendenz“ passes the screen: no homonym of the twin's member",
  !reverseKey(twinCtx(false), ZT[1], []).reasons.some((r) => r.startsWith("homonym")), reverseKey(twinCtx(false), ZT[1], []).reasons);
check("…while the same label in an unrelated unit („Boxplot“: Median, Quartile, Whisker) is still a homonym; without the lexicon's units nothing changes",
  reverseKey(twinCtx(true), ZT[1], []).reasons.some((r) => r === "homonym: Median") && !twinOwners(twinCtx(true), ZT[1], "Median").includes("F-b0")
  && !twinOwners({ lexicon: { ...twinLex(false), units: undefined } }, ZT[1], "Median").length);

// §2 candidates

console.log("§2 candidates (run 12's S4: IT12-5, ACC12-4)");
check("`isNumberedShortForm`: „Typ I“ is „Typ-I-Fehler“'s, „Typ 1“ too; never „Typ-II-Fehler“'s, never a label without its own number",
  isNumberedShortForm("Typ I", "Typ-I-Fehler") && isNumberedShortForm("Typ 1", "Typ-I-Fehler") && !isNumberedShortForm("Typ I", "Typ-II-Fehler")
  && !isNumberedShortForm("Typ I", "Typ I") && !isNumberedShortForm("Typ-I-Fehler", "Typ I"));
const TYP_KEY: TermKey = { label: "Typ I", ownerId: "F-t1", slotType: "term", accept: [{ form: "Typ I", origin: "key" }], pending: [] };
const TYP_LEX: ModuleLexicon = { moduleCode: "M2", terms: [term("fact:F-t1", "fact", "F-t1", "Typ I"), term("concept:C-t1", "concept", "C-t1", "Typ-I-Fehler"),
  term("concept:C-t2", "concept", "C-t2", "Typ-II-Fehler"), term("concept:C-md", "concept", "C-md", "Median"), term("concept:C-zw", "concept", "C-zw", "Zentralwert"),
  term("fact:F-holm", "fact", "F-holm", "Holm-Korrektur"), term("concept:C-holm", "concept", "C-holm", "Holm")] };
const labels = new Map(TYP_LEX.terms.map((t) => [t.id, t.label]));
const typItem = stored("I-t1", "reverse_cue", { family: "reverse_cue", key: TYP_KEY }, { text: "Welcher Fehler verwirft eine wahre Nullhypothese?", conceptId: "C-fe" });
const typMap = { Q1: "I-t1", N1: "fact:F-t1", N2: "concept:C-t1", N3: "concept:C-t2", "key:F-t1": "N1" };
const judge = (fits: string[], item = typItem, map: Record<string, string> = typMap) => judgeCandidates(result({ fits }), item, map, (id) => labels.get(id), { purpose: "draft", lexicon: TYP_LEX });
check("`judgeCandidates`: „Typ-I-Fehler“ beside the key „Typ I“ is the key's own line (its short form is the key), alone too; „Typ-II-Fehler“ stays a rival",
  judge(["N1", "N2"]).ok && judge(["N2"]).ok && !judge(["N1", "N3"]).ok && judge(["N1", "N3"]).reason === "fits: also Typ-II-Fehler", [judge(["N1", "N2"]), judge(["N1", "N3"])]);
const HOLM: TermKey = { label: "Holm-Korrektur", ownerId: "F-holm", slotType: "term", accept: [{ form: "Holm-Korrektur", origin: "key" }], pending: [] };
const holmItem = stored("I-holm", "reverse_cue", { family: "reverse_cue", key: HOLM }, { text: "Welche Korrektur passt die Alphas schrittweise an?" });
const holmMap = { Q1: "I-holm", N1: "fact:F-holm", N2: "concept:C-holm", "key:F-holm": "N1" };
check("…a rival the grader sends pending is excused (`nearMiss` over `gradeTerm`: „Holm“, a part of the key's name, beside „Holm-Korrektur“), never on an equivalence check",
  judge(["N1", "N2"], holmItem, holmMap).ok && gradeTerm("Holm", HOLM, { lexicon: TYP_LEX }).verdict === "wrong"
  && !judgeCandidates(result({ fits: ["N1", "N2"] }), holmItem, holmMap, (id) => labels.get(id), { purpose: "equivalence", lexicon: TYP_LEX }).ok, judge(["N1", "N2"], holmItem, holmMap));
const MD1: TermKey = { label: "Median", ownerId: "F-md1", slotType: "term", accept: [{ form: "Median", origin: "key" }], pending: [] };
const mdItem = stored("I-md1", "reverse_cue", { family: "reverse_cue", key: MD1 }, { text: "Welcher Lagewert teilt die geordneten Werte in zwei Hälften?" });
const mdJudge = judge(["N1", "N2"], mdItem, { Q1: "I-md1", N1: "concept:C-md", N2: "concept:C-zw", "key:F-md1": "N1" });
check("…but a rival the grader names as a closer term is another term of the module that fits the cue: it retires (run 11's R21 „Konversionsmodell“; P9e's strictness)",
  !mdJudge.ok && mdJudge.reason === "fits: also Zentralwert" && nearMiss("Zentralwert", MD1, gradeTerm("Zentralwert", MD1, { lexicon: TYP_LEX })).verdict === "pending", mdJudge);

const MAN: TermKey = { label: "manifest", ownerId: "F-man", slotType: "term", accept: [{ form: "manifest", origin: "key" }], pending: [] };
const manItem = stored("I-r7", "reverse_cue", { family: "reverse_cue", key: MAN }, { conceptId: null, text: "Wie nennt man Merkmale, die unmittelbar erfasst werden können?" });
const manJudge = (fits: string[]) => judgeCandidates(result({ fits }), manItem, { Q1: "I-r7", N1: "fact:F-man", "key:F-man": "N1", N2: "concept:C-man" },
  (id) => (id === "concept:C-man" ? "Manifeste Variable" : undefined), { purpose: "draft" });
check("[re-premised from tests/test-team-items-p9h5.ts §4] the head noun decides: without „Variable“ in cue or unit „Manifeste Variable“ is not the key's line; beside the key it is now excused — no lexicon, the grader sends it pending (a near miss)",
  !manJudge(["N2"]).ok && manJudge(["N1", "N2"]).ok, [manJudge(["N2"]), manJudge(["N1", "N2"])]);

// §3 inheritance

console.log("§3 inheritance (run 12's S4: IT12-5; objection C-twin-unfair)");
const FE = [member("F-f1", "C-fe", "S-fe", "Typ-I-Fehler", "Alpha-Fehler", 14), member("F-f2", "C-fe", "S-fe", "Typ-II-Fehler", "Beta-Fehler", 14)];
const QS = [member("F-q1", "C-fe", "S-qs", "Typ-I-Quadratsumme", "Sequenzielle Quadratsumme", 15), member("F-q3", "C-fe", "S-qs", "Typ-III-Quadratsumme", "Partielle Quadratsumme", 15)];
const T1 = fact("F-t1", { conceptId: "C-fe", type: "classification", facet: "classification", subject: "Typ I", relation: ":", value: "wahre Nullhypothese verworfen", page: 16,
  accept: [{ form: "Typ I", origin: "key" }], anchor: "Typ I: wahre Nullhypothese verworfen" });
const feLex = (ms: ItemFact[]): ModuleLexicon => ({ moduleCode: "M2", terms: [term("fact:F-t1", "fact", "F-t1", "Typ I"), term("concept:C-fe", "concept", "C-fe", "Fehlerarten"),
  term("concept:C-t1", "concept", "C-t1", "Typ-I-Fehler"), ...ms.map(memberTerm)] });
const feCtx = (ms: ItemFact[]) => ctxWith([T1, ...ms], { lexicon: feLex(ms), units: [unit("C-fe", "Fehlerarten", 14, 16), unit("C-t1", "Typ-I-Fehler", 17)] }, [],
  [concept("C-fe", "Fehlerarten"), concept("C-t1", "Typ-I-Fehler")]);
const typForms = (c: DraftContext) => reverseKey(c, T1, []).key.accept.map((a) => a.form);
check("`inheritedFrame`: the key „Typ I“ beside „Typ-I-Fehler: Alpha-Fehler“ / „Typ-II-Fehler: Beta-Fehler“ takes „Typ-I-Fehler“ and „Alpha-Fehler“; the member and the unit „Typ-I-Fehler“ are its own",
  eq(inheritedFrame(feCtx(FE), T1, "Typ I"), { forms: ["Typ-I-Fehler", "Alpha-Fehler"], owners: ["F-f1", "C-t1"] }), inheritedFrame(feCtx(FE), T1, "Typ I"));
check("…so `reverseKey` accepts both (the unit's term no other term), never „Beta-Fehler“; „Alpha-Fehler“ grades right, „Beta-Fehler“ and „Typ-II-Fehler“ wrong",
  typForms(feCtx(FE)).includes("Typ-I-Fehler") && typForms(feCtx(FE)).includes("Alpha-Fehler") && !typForms(feCtx(FE)).includes("Beta-Fehler")
  && gradeTerm("Alpha-Fehler", reverseKey(feCtx(FE), T1, []).key).verdict === "correct" && gradeTerm("Beta-Fehler", reverseKey(feCtx(FE), T1, []).key).verdict === "wrong"
  && gradeTerm("Typ-II-Fehler", reverseKey(feCtx(FE), T1, []).key).verdict === "wrong", typForms(feCtx(FE)));
check("…two candidate frames („Typ-I-Fehler“ and „Typ-I-Quadratsumme“) give nothing; a frame not named by its VALUEs none either",
  eq(inheritedFrame(feCtx([...FE, ...QS]), T1, "Typ I"), { forms: [], owners: [] }) && !typForms(feCtx([...FE, ...QS])).includes("Alpha-Fehler")
  && eq(inheritedFrame(feCtx(FE.map((m, i) => ({ ...m, value: ["verwirft eine wahre H0 mit p kleiner als alpha", "behält eine falsche H0"][i] }))), T1, "Typ I").forms, []));
const inhItem = stored("I-t1i", "reverse_cue", { family: "reverse_cue", key: reverseKey(feCtx(FE), T1, []).key }, { text: "Welcher Fehler verwirft eine wahre Nullhypothese?", conceptId: "C-fe" });
const feLabels = new Map([...feLex(FE).terms, term("concept:C-t2", "concept", "C-t2", "Typ-II-Fehler")].map((t) => [t.id, t.label]));
const inhJudge = (fits: string[]) => judgeCandidates(result({ fits }), inhItem, { Q1: "I-t1i", N1: "fact:F-t1", N2: "member:F-f1", N3: "concept:C-t2", "key:F-t1": "N1" },
  (id) => feLabels.get(id), { purpose: "draft", lexicon: feLex(FE) });
check("…and its check: „Typ-I-Fehler“ beside the key passes, „Typ-II-Fehler“ stays a rival that retires it (a minimal pair of the inherited frame)",
  inhJudge(["N1", "N2"]).ok && inhJudge(["N1", "N3"]).reason === "fits: also Typ-II-Fehler", [inhJudge(["N1", "N2"]), inhJudge(["N1", "N3"])]);

// §4 printed pairs

console.log("§4 printed pairs (run 12's S3: IT12-2 a; objections C-L5-scope, C-bracket-synonyms)");
const PAGES4 = slides({ 3: "Lagemaße\nMittelwert = arithmetisches Mittel\nMedian (z. B. 5)", 5: "Streuungsmaße\nStreuung =Dispersion\nVarianz („Streuung“)\nStandardabweichung (SD)",
  6: "Varianz\nVarianz (Streuungsmaß)\nkategorial (Geschlecht, Schulabschluss)", 9: "Zusammenfassung\nStreuung\n=Dispersion\nQuelle: Bortz (= Statistik für Sozialwissenschaftler)" });
const pc = { slides: PAGES4 };
check("`printedPairs`: „X = Y“, „X =Y“ across a line break, „X („Y“)“ equal; „X (Y)“ a bracket; a source line none",
  eq(printedPairs("Streuung\n=Dispersion"), [{ x: "Streuung", y: "Dispersion", shape: "equal" }]) && printedPairs("Varianz („Streuung“)")[0]?.shape === "equal"
  && printedPairs("Varianz (Streuungsmaß)")[0]?.shape === "bracket" && !printedPairs("Quelle: Bortz (= Statistik für Sozialwissenschaftler)").length
  && eq(printedPairs("Zentralwert (= Median)"), [{ x: "Zentralwert", y: "Median", shape: "equal" }]), printedPairs("Streuung\n=Dispersion"));
check("on the key's page accepted: „Mittelwert = arithmetisches Mittel“, „Streuung =Dispersion“, „Varianz („Streuung“)“ — either side the key",
  eq(printedSynonyms(pc, "S1", new Set([3]), "Mittelwert").forms, ["arithmetisches Mittel"]) && eq(printedSynonyms(pc, "S1", new Set([3]), "arithmetisches Mittel").forms, ["Mittelwert"])
  && printedSynonyms(pc, "S1", new Set([5]), "Streuung").forms.includes("Dispersion") && eq(printedSynonyms(pc, "S1", new Set([5]), "Varianz").forms, ["Streuung"]));
check("„Streuung ⏎ =Dispersion“ on the key's page accepted, on another unit's page only pending (p5's quoted „Varianz“ too); never both",
  eq(printedSynonyms(pc, "S1", new Set([9]), "Streuung"), { forms: ["Dispersion"], pending: ["Varianz"] })
  && eq(printedSynonyms(pc, "S1", new Set([7]), "Streuung"), { forms: [], pending: ["Dispersion", "Varianz"] }), printedSynonyms(pc, "S1", new Set([7]), "Streuung"));
check("none: „kategorial (Geschlecht, Schulabschluss)“, „Median (z. B. 5)“; „Standardabweichung (SD)“ left to the existing rules; „Varianz (Streuungsmaß)“ pending, never accepted",
  eq(printedSynonyms(pc, "S1", new Set([6]), "kategorial"), { forms: [], pending: [] }) && eq(printedSynonyms(pc, "S1", new Set([3]), "Median"), { forms: [], pending: [] })
  && eq(printedSynonyms(pc, "S1", new Set([5]), "Standardabweichung"), { forms: [], pending: [] })
  && eq(printedSynonyms(pc, "S1", new Set([6]), "Varianz"), { forms: [], pending: ["Streuung", "Streuungsmaß"] }), printedSynonyms(pc, "S1", new Set([6]), "Varianz"));
check("the key side is word for word the key, an inflection too, never a shared stem: „Antwortrate = Rücklaufquote“ names „Antwortrate“, not „Antwort“",
  eq(printedSynonyms({ slides: slides({ 4: "Befragung\nAntwortrate = Rücklaufquote" }) }, "S1", new Set([4]), "Antwortraten").forms, ["Rücklaufquote"])
  && eq(printedSynonyms({ slides: slides({ 4: "Befragung\nAntwortrate = Rücklaufquote" }) }, "S1", new Set([4]), "Antwort"), { forms: [], pending: [] }));
const MW = fact("F-mw", { conceptId: "C-lage2", subject: "Mittelwert", value: "Summe der Werte geteilt durch n", page: 3, accept: [{ form: "Mittelwert", origin: "key" }] });
const mwCtx = ctxWith([MW], { slides: PAGES4, units: [unit("C-lage2", "Lagemaße", 3)], lexicon: { moduleCode: "M2", terms: [term("fact:F-mw", "fact", "F-mw", "Mittelwert"),
  term("concept:C-am", "concept", "C-am", "Arithmetisches Mittel")] } }, [], [concept("C-lage2", "Lagemaße")]);
check("`pageAliases` → `reverseKey`: the printed name is an accepted form, its lexicon term an owner (no other term): „arithmetisches Mittel“ grades right",
  pageAliases(mwCtx, MW, "Mittelwert").owners.includes("C-am") && gradeTerm("arithmetisches Mittel", reverseKey(mwCtx, MW, []).key).verdict === "correct", pageAliases(mwCtx, MW, "Mittelwert"));

// §5 ALT persistence

console.log("§5 ALT persistence (run 12's S3: ACC12-7)");
const AM = fact("F-am", { conceptId: "C-lage2", subject: "Arithmetisches Mittel", value: "Summe der Werte geteilt durch ihre Anzahl", page: 4, accept: [{ form: "Arithmetisches Mittel", origin: "key" }],
  anchor: "Arithmetisches Mittel (Mittelwert): Summe der Werte geteilt durch ihre Anzahl" });
const N = fact("F-n", { conceptId: "C-lage2", type: "property", facet: "properties", subject: "Stichprobengröße", relation: "heißt", value: "Anzahl", keySlot: "value", page: 4,
  anchor: "Stichprobengröße heißt Anzahl (Fallzahl)" });
const altCtx = ctxWith([AM, N], { pages: new Map([["S1|4", "Lagemaße II\nArithmetisches Mittel (Mittelwert): Summe der Werte geteilt durch ihre Anzahl\nStichprobengröße heißt Anzahl (Fallzahl)"]]),
  lexicon: { moduleCode: "M2", terms: [term("fact:F-am", "fact", "F-am", "Arithmetisches Mittel"), term("fact:F-n", "fact", "F-n", "Anzahl")] } }, [], [concept("C-lage2", "Lagemaße")]);
const reply = (alt: string[], id = "F1"): QuickReply => ({ cues: [{ key: id, form: "reverse", text: "Wie heißt die Summe der Werte, geteilt durch ihre Anzahl (arithmetisches Mittel)?", alt }] });
const alts = (alt: string[], f = AM) => { const r = reply(alt), map = { L1: "L1", F1: f.id }; return persistedAlts(r.cues, map, quickDrafts(r, quickInput({ factIds: [f.id] }), map, altCtx).drafts, altCtx); };
check("`persistedAlts`: an on-page ALT of a retired reverse draft (its cue names the key) joins its fact, origin page",
  quickDrafts(reply(["Mittelwert"]), quickInput({ factIds: ["F-am"] }), { L1: "L1", F1: "F-am" }, altCtx).drafts[0]?.reasons.length > 0
  && eq(alts(["Mittelwert"]), [{ factId: "F-am", form: { form: "Mittelwert", origin: "page" } }]), alts(["Mittelwert"]));
const built = quickDrafts(reply(["Mittelwert"]), quickInput({ factIds: ["F-am"] }), { L1: "L1", F1: "F-am" }, altCtx).drafts;
const withFact = (f: ItemFact) => persistedAlts(reply(["Mittelwert"]).cues, { L1: "L1", F1: "F-am" }, built, { ...altCtx, facts: new Map([["F-am", f]]) });
check("…an off-page ALT none, a value key's none, a form the fact holds none (any case)",
  !alts(["Durchschnitt"]).length && !withFact({ ...AM, keySlot: "value" }).length && !withFact({ ...AM, accept: [...AM.accept, { form: "mittelwert", origin: "page" }] }).length
  && withFact(AM).length === 1);

// §6 the matcher

console.log("§6 the matcher (run 12's S3: IT12-2 b, c; ACC12-6)");
const nm = (answer: string, key: TermKey, lexicon?: ModuleLexicon, cue?: string) => nearMiss(answer, key, gradeTerm(answer, key, { lexicon, cue }), cue);
const SD_KEY: TermKey = { label: "Standardabweichung", ownerId: "F-sd", slotType: "term", accept: [{ form: "Standardabweichung", origin: "key" }], pending: [] };
const KW_KEY: TermKey = { label: "Kennwert", ownerId: "F-kw", slotType: "term", accept: [{ form: "Kennwert", origin: "key" }], pending: [] };
check("`nearMiss`: „Abweichung“ for „Standardabweichung“ and „Wert“ for „Kennwert“ pending (a compound head of ≥ 4 letters); „Typ“ for „Typ I“ wrong; an echoed head stays wrong",
  nm("Abweichung", SD_KEY).verdict === "pending" && nm("Wert", KW_KEY).verdict === "pending" && nm("Typ", TYP_KEY).verdict === "wrong"
  && nm("Wert", KW_KEY, undefined, "Wie heißt dieser Wert?").verdict === "wrong" && nm("Kenn", KW_KEY).verdict === "wrong");
const Q = ["unteres Quartil", "Median", "oberes Quartil"].map((s, i) => member(`F-qu${i}`, "C-q", "S-q", s, ["25 %", "50 %", "75 %"][i], 20));
const QLEX: ModuleLexicon = { moduleCode: "M2", terms: [term("concept:C-q", "concept", "C-q", "Quartile"), ...Q.map(memberTerm)] };
const MD_KEY: TermKey = { label: "Median", ownerId: "F-qu1", slotType: "term", accept: [{ form: "Median", origin: "key" }], pending: [] };
const md = (a: string) => gradeTerm(a, MD_KEY, { lexicon: QLEX });
check("`codeFinal`: in the list „Quartile“ (unteres Quartil, Median, oberes Quartil) „mittleres Quartil“ for „Median“ goes pending, „oberes Quartil“ stays wrong and final",
  md("mittleres Quartil").closer !== null && !md("mittleres Quartil").closer?.final && nm("mittleres Quartil", MD_KEY, QLEX).verdict === "pending"
  && md("oberes Quartil").closer?.final === true && nm("oberes Quartil", MD_KEY, QLEX).verdict === "wrong", [md("mittleres Quartil"), md("oberes Quartil")]);

// §7 stems

console.log("§7 stems (run 12's S3: IT12-2 a, the finalizer's correction 1)");
const INF = fact("F-inf", { conceptId: "C-inf", subject: "Inferenzstatistik", value: "Schluss von der Stichprobe auf die Population", page: 10,
  accept: [{ form: "Inferenzstatistik", origin: "key" }], anchor: "Inferenzstatistik: Schluss von der Stichprobe auf die Population" });
const stemCtx = (covered: boolean) => ({ ...ctxWith([INF], {}, [], [concept("C-inf", "Inferenzstatistik")]), slides: slides({ 10: "Inferenzstatistik\nSchluss von der Stichprobe auf die Population\n(statistische Hypothesentests)",
  12: "Hypothesentest\nNullhypothese und Alternativhypothese" }), units: [unit("C-inf", "Inferenzstatistik", 10, 12), ...(covered ? [unit("C-sig", "Signifikanztest", 11, 12)] : [])] });
check("`slideForms`: a title of the key's unit on a page another unit covers too („Hypothesentest“, p12) whose stem the fact's page prints is pending, never accepted",
  slideForms(stemCtx(true), INF, "Inferenzstatistik").pending.includes("Hypothesentest") && !slideForms(stemCtx(true), INF, "Inferenzstatistik").forms.length
  && slideForms(stemCtx(false), INF, "Inferenzstatistik").pending.includes("Hypothesentest"), slideForms(stemCtx(true), INF, "Inferenzstatistik"));

// §8 the settle

console.log("§8 the settle (run 12's S4: knowledge-K12-9)");
const rf = (m: ItemFact, unitId: string) => ({ id: m.id, setId: m.setId ?? null, type: m.type, facet: m.facet, figure: false, unitId, sourceId: "S1", page: m.page, anchor: m.anchor,
  slots: { subject: m.subject, relation: m.relation, value: m.value, keySlot: m.keySlot } });
const SF = [...LAGE.map((m) => rf(m, "C-lage")), ...ZT.map((m) => rf(m, "C-zt")), ...BOX.map((m) => rf(m, "C-box"))];
const SU = [{ id: "C-lage", name: "Lagemaße", p: 3 }, { id: "C-zt", name: "Maße der zentralen Tendenz", p: 8 }, { id: "C-box", name: "Boxplot", p: 12 }]
  .map((u) => ({ id: u.id, kern: false, name: u.name, sourceId: "S1", pageFrom: u.p, pageTo: u.p, kind: "Construct" as const }));
const sets = new Map(["S-lage", "S-zt", "S-box"].map((s) => [s, SF.filter((f) => f.setId === s)]));
const tw = readersOf(SF, SU, sets, (s) => (sets.get(s) ?? [])[0]?.unitId ?? "", () => false, () => true).twins;
check("`readersOf`: the twin units' „Median“ facts share one studied slot (and „Modus“, „arithmetisches Mittel“); the Boxplot's „Median“ never",
  eq(tw.get("F-z1"), ["F-l1"]) && eq(tw.get("F-l1"), ["F-z1"]) && eq(tw.get("F-z0"), ["F-l0"]) && !tw.has("F-b0"), Object.fromEntries(tw));
check("…riders aside: a rider is never linked", !readersOf(SF, SU, sets, (s) => (sets.get(s) ?? [])[0]?.unitId ?? "", (f) => f.unitId === "C-zt", () => true).twins.has("F-l1"));

finish("test-team-keys-p9h6.ts");
